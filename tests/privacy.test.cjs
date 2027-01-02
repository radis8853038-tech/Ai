const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const appSource = fs.readFileSync('app.js', 'utf8');
const workerSource = fs.readFileSync('worker.js', 'utf8');

function extractFunction(source, name) {
  const start = source.indexOf(`function ${name}(`);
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

function loadPrivacyFilter(blocklist) {
  const declarations = workerSource.split('\n').filter((line) => (
    line.startsWith('const QUASAR_MODEL_TOKEN_PATTERN')
    || line.startsWith('let thirdPartyAiBrandRe')
    || line.startsWith('let quasarAiModelSuffixRe')
  ));
  const context = { env: { QUASAR_PRIVACY_BLOCKLIST: blocklist } };
  vm.createContext(context);
  vm.runInContext(`${declarations.join('\n')}\n${extractFunction(workerSource, 'configurePrivacyFilters')}\n${extractFunction(workerSource, 'filterThirdPartyAiBrands')}\nthis.configurePrivacyFilters = configurePrivacyFilters;\nthis.filterThirdPartyAiBrands = filterThirdPartyAiBrands;`, context);
  return context;
}

test('privacy blocklist is configured at runtime and replaces brands with Quasar', () => {
  const context = loadPrivacyFilter('example-provider');
  assert.equal(context.configurePrivacyFilters(context.env), true);
  assert.equal(context.filterThirdPartyAiBrands('example-provider v2'), 'Quasar AI');
});

test('privacy filtering fails closed when configuration is missing', () => {
  const context = loadPrivacyFilter('');
  assert.equal(context.configurePrivacyFilters(context.env), false);
});

test('public frontend does not contain a hardcoded provider blocklist', () => {
  assert.ok(!appSource.includes('THIRD_PARTY_AI_BRAND_PATTERN'));
  assert.ok(!workerSource.includes('THIRD_PARTY_AI_BRAND_PATTERN'));
});
