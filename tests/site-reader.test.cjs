const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const appSource = fs.readFileSync('app.js', 'utf8');
const workerSource = fs.readFileSync('worker.js', 'utf8');
const serverSource = fs.readFileSync('server/server.js', 'utf8');

function extractFunction(source, name) {
  const asyncStart = source.indexOf(`async function ${name}(`);
  const start = asyncStart >= 0 ? asyncStart : source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `Missing function ${name}`);
  const paramsEnd = source.indexOf(')', start);
  const brace = source.indexOf('{', paramsEnd);
  let depth = 0;
  for (let index = brace; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1;
    if (source[index] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, index + 1);
    }
  }
  throw new Error(`Unclosed function ${name}`);
}

function loadWorkerFunctions(names, extra = {}) {
  const context = {
    SITE_READER_MAX_CANDIDATES: 200,
    SITE_READER_SUMMARY_CHARACTERS: 4000,
    SITE_READER_MIN_TEXT_CHARACTERS: 80,
    SITE_READER_TOTAL_TIMEOUT_MS: 120000,
    ...extra
  };
  vm.createContext(context);
  const stopwords = workerSource.match(/const SITE_QUERY_STOPWORDS = new Set\(\[[\s\S]*?\]\);/);
  vm.runInContext(`${stopwords ? stopwords[0] : ''}\n${names.map((name) => extractFunction(workerSource, name)).join('\n')}`, context);
  return context;
}

function loadServerFunctions(names, extra = {}) {
  const context = { Buffer, TextDecoder, ...extra };
  vm.createContext(context);
  vm.runInContext(names.map((name) => extractFunction(serverSource, name)).join('\n'), context);
  return context;
}

test('site reader allows 200 candidates and a 10000 token budget', () => {
  assert.match(workerSource, /SITE_READER_MAX_TOKENS = 10000/);
  assert.match(workerSource, /SITE_READER_MAX_CANDIDATES = 200/);
  assert.match(workerSource, /SITE_READER_TOTAL_TIMEOUT_MS = 120000/);
  assert.match(appSource, /SITE_READER_MAX_TOKENS = 10000/);
  assert.match(appSource, /DIRECT_SITE_MAX_SOURCES = 200/);
  assert.match(appSource, /SITE_READ_MAX_SOURCES = 200/);
  assert.match(serverSource, /READER_MAX_TOKENS = 10000/);
  assert.match(serverSource, /READER_BUDGET_CHARACTERS = \{ free: 32000, day: 32000, pro: 32000 \}/);
});

test('site reading requests trigger automatic search without requiring a link', () => {
  const context = loadWorkerFunctions(['isAutoSearchText']);
  assert.equal(context.isAutoSearchText('прочитай сайты про python'), true);
  assert.equal(context.isAutoSearchText('ты умеешь смотреть сайты?'), true);
  assert.equal(context.isAutoSearchText('напиши код на python'), false);
});

test('candidate ranking removes sources unrelated to the user context', () => {
  const context = loadWorkerFunctions(['siteQueryTerms', 'rankSiteCandidates']);
  const ranked = context.rankSiteCandidates([
    { url: 'https://example.com/python', title: 'Python tutorial' },
    { url: 'https://example.com/cooking', title: 'Cooking recipes' }
  ], 'python tutorial');
  assert.equal(ranked.length, 1);
  assert.equal(ranked[0].url, 'https://example.com/python');
});

test('summarization keeps relevant sentences within the character budget', () => {
  const context = loadWorkerFunctions(['siteQueryTerms', 'summarizeSiteText', 'shortenContextText']);
  const text = 'Python is a programming language. This sentence is about cooking pasta. Python supports automation and clear syntax.';
  const summary = context.summarizeSiteText(text, 'python automation', 100);
  assert.ok(summary.length <= 100);
  assert.match(summary, /Python/);
});

test('candidate reading is sequential and stops at the shared budget', async () => {
  let active = 0;
  let maximumActive = 0;
  const context = loadWorkerFunctions(['readSiteCandidates', 'siteReaderSummaryLimit'], {
    sourceContextBudget: (limits) => limits.sourceContextCharacters,
    serverReaderForRequest: () => null,
    rankSiteCandidates: (candidates) => candidates,
    summarizeSiteText: (text, query, maximum) => text.slice(0, maximum),
    fetchSitePage: async (url) => {
      active += 1;
      maximumActive = Math.max(maximumActive, active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active -= 1;
      return { url, text: 'x'.repeat(400) };
    }
  });
  const result = await context.readSiteCandidates(
    [{ url: 'https://example.com/1' }, { url: 'https://example.com/2' }, { url: 'https://example.com/3' }],
    'example',
    { signal: { aborted: false } },
    {},
    { sourceContextCharacters: 200 }
  );
  assert.equal(maximumActive, 1);
  assert.equal(result.sources.length, 2);
  assert.equal(result.charactersUsed, 160);
  assert.ok(result.errors.some((error) => error.code === 'SITE_BUDGET_EXCEEDED'));
});

test('candidate reading shares the budget across all sources when possible', async () => {
  const context = loadWorkerFunctions(['readSiteCandidates', 'siteReaderSummaryLimit'], {
    sourceContextBudget: (limits) => limits.sourceContextCharacters,
    serverReaderForRequest: () => null,
    rankSiteCandidates: (candidates) => candidates,
    summarizeSiteText: (text, query, maximum) => text.slice(0, maximum),
    fetchSitePage: async (url) => ({ url, text: 'x'.repeat(400) })
  });
  const result = await context.readSiteCandidates(
    [{ url: 'https://example.com/1' }, { url: 'https://example.com/2' }, { url: 'https://example.com/3' }],
    'example',
    { signal: { aborted: false } },
    {},
    { sourceContextCharacters: 500 }
  );
  assert.equal(result.sources.length, 3);
  assert.equal(result.charactersUsed, 500);
  assert.equal(result.errors.length, 0);
});

test('frontend source fitting never exceeds 200 sources or the budget', () => {
  const context = {
    SITE_READ_MAX_SOURCES: 200,
    SITE_SUMMARY_CHARACTERS: 4000,
    SITE_READER_MIN_TEXT_CHARACTERS: 80,
    summarizeSiteText: (text, query, maximum) => text.slice(0, maximum)
  };
  vm.createContext(context);
  vm.runInContext(`${extractFunction(appSource, 'siteSummaryCharacterLimit')}\n${extractFunction(appSource, 'fitSourcesToBudget')}\nthis.fitSourcesToBudget = fitSourcesToBudget;`, context);
  const sources = Array.from({ length: 201 }, (_, index) => ({ url: `https://example.com/${index}`, text: 'x'.repeat(100) }));
  const fitted = context.fitSourcesToBudget(sources, 32000, 'example');
  assert.equal(fitted.length, 200);
  assert.ok(fitted.reduce((total, source) => total + source.text.length, 0) <= 32000);
});

test('challenge pages and damaged encodings are rejected', () => {
  const context = loadWorkerFunctions(['siteReaderError', 'isSiteReaderChallengeText', 'assertSiteReaderTextUsable']);
  assert.equal(context.isSiteReaderChallengeText('<title>Just a moment...</title><cf-chl>'), true);
  assert.equal(context.isSiteReaderChallengeText('Python is a programming language.'), false);
  assert.throws(() => context.assertSiteReaderTextUsable('Just a moment... Please enable JS and disable ad blocker'), (error) => error.code === 'READER_UNAVAILABLE');
  assert.throws(() => context.assertSiteReaderTextUsable('�'.repeat(100)), (error) => error.code === 'SITE_ENCODING_FAILED');
});

test('worker and server readers decode windows-1251 text', () => {
  const encoded = Uint8Array.from([0xcf, 0xf0, 0xe8, 0xe2, 0xe5, 0xf2]);
  const worker = loadWorkerFunctions(['normalizeSiteReaderCharset', 'decodeSiteReaderBytes'], { TextDecoder });
  assert.equal(worker.decodeSiteReaderBytes(encoded, 'text/html; charset=cp1251'), 'Привет');
  const server = loadServerFunctions(['normalizeReaderCharset', 'decodeReaderBody']);
  assert.equal(server.decodeReaderBody(Buffer.from(encoded), 'text/html; charset=windows-1251'), 'Привет');
  const withMeta = Buffer.concat([Buffer.from('<html><head><meta charset="windows-1251"></head><body>'), Buffer.from(encoded), Buffer.from('</body></html>')]);
  assert.match(server.decodeReaderBody(withMeta, ''), /Привет/);
});

test('challenge response falls back to a readable channel', async () => {
  const context = loadWorkerFunctions(['siteReaderError', 'isSiteReaderChallengeText', 'assertSiteReaderTextUsable', 'fetchSitePage'], {
    SITE_READER_MAX_TEXT_CHARACTERS: 30000,
    SITE_READER_MAX_URL_LENGTH: 2048,
    parseSiteReaderUrl: (value) => new URL(value),
    assertPublicReaderDns: async () => {},
    stripHtmlToText: (value) => value,
    fetchSitePageViaJina: async (url) => ({ url, text: 'Just a moment... Please enable JS and disable ad blocker' }),
    fetchSitePageViaMarkdownNew: async (url) => ({ url, text: 'Русский текст страницы. '.repeat(10) }),
    fetchSitePageDirect: async () => { throw new Error('direct unavailable'); }
  });
  const result = await context.fetchSitePage('https://example.ru/', { aborted: false }, {});
  assert.match(result.text, /Русский текст страницы/);
});

test('source compression uses the available budget instead of shrinking it four times', () => {
  const context = loadWorkerFunctions(['compressSiteReaderText', 'shortenContextText']);
  const compressed = context.compressSiteReaderText('x'.repeat(1000), 800);
  assert.equal(compressed.length, 800);
});

test('usage characters are calculated after automatic sources enter the upstream payload', () => {
  const automatic = workerSource.indexOf('const automaticSource = await maybeAutoSearch');
  const usage = workerSource.indexOf('gatewayInputCharacters = getRequestUsageCharacters(upstreamPayload.messages)');
  assert.ok(automatic >= 0);
  assert.ok(usage > automatic);
});
