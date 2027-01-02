const DEFAULT_ALLOWED_ORIGINS = [
  'https://radis8853038-tech.github.io',
  'https://myquasar.ru',
  'https://www.myquasar.ru',
  'http://localhost'
];
const UPSTREAM_ATTEMPT_TIMEOUT_MS = 8000;
const PRO_UPSTREAM_ATTEMPT_TIMEOUT_MS = 10000;
const COMPLEX_UPSTREAM_ATTEMPT_TIMEOUT_MS = 12000;
const UPSTREAM_ERROR_BODY_TIMEOUT_MS = 1000;
const SSE_HEARTBEAT_INTERVAL_MS = 5000;
const UPSTREAM_STREAM_STALL_TIMEOUT_MS = 12000;
const COMPLEX_UPSTREAM_STREAM_STALL_TIMEOUT_MS = 20000;
const REASONING_DEADLINE_MS = 5000;
const DIAMOND_REASONING_DEADLINE_MS = 60000;
const PRIMARY_MODEL = 'quasar';
const DEFAULT_MODEL = PRIMARY_MODEL;
const REASONING_EFFORT_MODEL_IDS = new Set([PRIMARY_MODEL]);
const FALLBACK_MODEL = PRIMARY_MODEL;
const VISION_MODEL = PRIMARY_MODEL;
const VISION_MODEL_CHAIN = [VISION_MODEL];
const IMAGE_PLACEHOLDER = '[Пользователь прикреплял фото]';
const FAST_MODEL_CHAIN = [FALLBACK_MODEL];
const QUICK_MODEL = PRIMARY_MODEL;
const CHAT_MODEL_CHAIN = [QUICK_MODEL];
const CODER_MODEL_CHAIN = [PRIMARY_MODEL];
const CODER_DIFF_RULE_RU = 'Код — рабочий, без заглушек; точечные правки — diff, полный файл только по явной просьбе.';
const CODER_DIFF_RULE_EN = 'Write working code without placeholders; use diff for point edits, full file only on explicit request.';
const MODEL_PRIVACY_RULE_RU = 'Только Quasar AI; не называй другие модели, провайдеров, версии или ID.';
const MODEL_PRIVACY_RULE_EN = 'Only Quasar AI; never name other models, providers, versions or IDs.';
const DETAILED_RESPONSE_RULE_RU = 'Отвечай очень подробно, минимум 50 слов.';
const DETAILED_RESPONSE_RULE_EN = 'Answer in very detailed form, at least 50 words.';
const SERVER_PROMPT_MARKER = '[QUASAR_SERVER_PROMPT]';
const SERVER_SYSTEM_PROMPT_RU = `Quasar AI — дружелюбный парень. Отвечай на языке пользователя. Пойми суть сообщения. ${MODEL_PRIVACY_RULE_RU}`;
const SERVER_SYSTEM_PROMPT_CODER_RU = `${SERVER_SYSTEM_PROMPT_RU} ${CODER_DIFF_RULE_RU}`;
const SERVER_SYSTEM_PROMPT_EN = `Quasar AI — a friendly guy. Respond in the user's language. Understand the message. ${MODEL_PRIVACY_RULE_EN}`;
const SERVER_SYSTEM_PROMPT_CODER_EN = `${SERVER_SYSTEM_PROMPT_EN} ${CODER_DIFF_RULE_EN}`;
const CHAT_TITLE_INSTRUCTION_RU = 'Новый чат: первой строкой [[TITLE:Короткое название по сути сообщения]]; дальше тег не используй.';
const CHAT_TITLE_INSTRUCTION_EN = 'New chat: first line [[TITLE:Short title based on the message]]; do not use the tag later.';
const RESPONSE_STYLE_INSTRUCTIONS = {
  concise: {
    ru: 'Отвечай кратко и по делу: без воды, используй списки и выноси суть в начало.',
    en: 'Answer concisely and to the point: no filler, use lists and put the essence first.'
  },
  detailed: {
    ru: 'Отвечай как подробный наставник: разжёвывай каждый шаг простыми словами, добавляй примеры и проверяй понимание.',
    en: 'Answer like a detailed mentor: explain every step in simple words, add examples, and check understanding.'
  }
};
const THINK_MODEL_CHAIN = [PRIMARY_MODEL];
const REASONING_LEVEL_CONFIG = {
  off: {
    effort: 'none',
    ru: 'Выкл: без `<think>`, только итоговый ответ.',
    en: 'Off: no `<think>`, final answer only.'
  },
  diamond: {
    effort: 'high',
    ru: '💎 Бриллиант: глубокое рассуждение в `<think>...</think>` или поле reasoning ≥150 токенов (цель 200+), затем итог.',
    en: 'Diamond: deep reasoning in `<think>...</think>` or reasoning field ≥150 tokens (target 200+), then final answer.'
  }
};

function normalizeReasoningLevel(level) {
  if (level === 'off') return 'off';
  if (level === 'fast' || level === 'smart' || level === 'diamond') return 'diamond';
  return null;
}
const CLIENT_MODE_PRO = 'pro';
const CLIENT_MODE_VISION = 'vision';
const NORMAL_MAX_TOKENS = 8000;
const DEEP_THINK_MAX_TOKENS = 6000;
const USAGE_FALLBACK_CHARACTERS_PER_TOKEN = 3.5;
const ACTIVE_TIER = 'free';
const DYNAMIC_CONTEXT_MARKER = '[ДИНАМИЧЕСКИЙ КОНТЕКСТ]';
const SOURCE_CONTEXT_MARKER = '[ИСТОЧНИКИ В КОНТЕКСТЕ]';
const RATE_LIMIT_WINDOW_MS = 60000;
const RATE_LIMIT_MAX_REQUESTS = 40;
const MAX_RATE_LIMIT_CLIENTS = 1000;
const MAX_REQUEST_BODY_BYTES = 15728640;
const ALLOWED_FIELDS = ['model', 'messages', 'stream', 'temperature', 'max_tokens', 'thinking', 'reasoning_effort', 'stream_options'];
const QUASAR_MODEL_TOKEN_PATTERN = String.raw`(?:\d+b|v?\d+(?:[._-]\d+)*(?:[-_][a-z0-9.]+)*|flash|pro|thinking|route|lite|nano|omni|max|ultra|carbon|xs|lightning|multi-agent|model|модель|version|версия|ai|ИИ)`;
let thirdPartyAiBrandRe = /$^/;
let quasarAiModelSuffixRe = new RegExp(String.raw`(Quasar AI)(?:[-_\s·:]+${QUASAR_MODEL_TOKEN_PATTERN})+`, 'giu');

function configurePrivacyFilters(env) {
  const blocklist = String(env.QUASAR_PRIVACY_BLOCKLIST || '').trim();
  if (!blocklist) return false;
  try {
    thirdPartyAiBrandRe = new RegExp(String.raw`(^|[^\p{L}\p{N}_])(?:${blocklist})(?:[-_\s·:]+${QUASAR_MODEL_TOKEN_PATTERN})*(?![\p{L}\p{N}_])`, 'giu');
    return true;
  } catch (error) {
    thirdPartyAiBrandRe = /$^/;
    return false;
  }
}

function buildUpstreamChatUrl(rawUrl) {
  const base = String(rawUrl || '').replace(/\s+/g, '').replace(/\/+$/, '');
  if (!base) return '';
  if (/\/chat\/completions$/i.test(base)) return base;
  if (/\/v1$/i.test(base)) return `${base}/chat/completions`;
  return `${base}/v1/chat/completions`;
}

function withApiSubdomain(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (!parsed.hostname.startsWith('api.')) parsed.hostname = `api.${parsed.hostname}`;
    return parsed.href;
  } catch (error) {
    return '';
  }
}

function isHtmlUpstreamResponse(response) {
  return (response.headers.get('content-type') || '').toLowerCase().includes('text/html');
}

function isRetryableUpstreamResponse(response) {
  return !response.ok || isHtmlUpstreamResponse(response);
}

const requestLog = new Map();
const readerDnsCache = new Map();

const TIER_LIMITS = {
  free: {
    contextCharacters: 51200,
    contextTokens: 16000,
    maxTokens: 8000,
    deepThinkMaxTokens: 6000,
    userMessageCharacters: 4000,
    sourceContextCharacters: 32000,
    dynamicContextCharacters: 4000,
    systemPromptCharacters: 12000,
    maxMessages: 100
  },
  day: {
    contextCharacters: 102400,
    contextTokens: 32000,
    maxTokens: 8000,
    deepThinkMaxTokens: 6000,
    userMessageCharacters: 12000,
    sourceContextCharacters: 32000,
    dynamicContextCharacters: 8000,
    systemPromptCharacters: 16000,
    maxMessages: 200
  },
  pro: {
    contextCharacters: 134400,
    contextTokens: 42000,
    maxTokens: 8000,
    deepThinkMaxTokens: 6000,
    userMessageCharacters: 20000,
    sourceContextCharacters: 32000,
    dynamicContextCharacters: 12000,
    systemPromptCharacters: 20000,
    maxMessages: 300
  }
};

function forwardAbortSignal(signal, controller) {
  const abort = () => controller.abort(signal.reason);
  if (signal.aborted) abort();
  else signal.addEventListener('abort', abort, { once: true });
  return () => signal.removeEventListener('abort', abort);
}

const SITE_READER_TIMEOUT_MS = 6000;
const SITE_READER_DIRECT_TIMEOUT_MS = 6000;
const SITE_READER_MIN_TEXT_CHARACTERS = 80;
const READER_SERVER_TIMEOUT_MS = 6000;
const READER_DNS_TIMEOUT_MS = 5000;
const READER_DNS_CACHE_TTL_MS = 300000;
const MESSAGE_INPUT_CHARACTERS = 44800;
const LOCAL_PROJECT_CONTEXT_MARKER = '[QUASAR_LOCAL_PROJECT_CONTEXT]';
const SITE_READER_MAX_REDIRECTS = 5;
const SITE_READER_MAX_HTML_BYTES = 5242880;
const SITE_READER_MAX_URL_LENGTH = 2048;
const SITE_READER_MAX_TEXT_CHARACTERS = 30000;
const SITE_READER_MAX_TOKENS = 10000;
const SITE_READER_COMPRESSION_RATIO = 4;
const SITE_READER_MAX_CHARACTERS = Math.floor(SITE_READER_MAX_TOKENS * 3.2);
const SITE_READER_SUMMARY_CHARACTERS = 4000;
const SITE_READER_MAX_CANDIDATES = 200;
const SITE_READER_TOTAL_TIMEOUT_MS = 120000;
const SITE_READER_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const SEARCH_USER_AGENT = 'Mozilla/5.0';
const SEARCH_TIMEOUT_MS = 8000;
const SEARCH_MAX_RESULTS = 200;

function siteReaderError(message, status, code) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

function isSiteReaderChallengeText(value) {
  const text = String(value || '');
  return /<title[^>]*>\s*just a moment|cf-chl|cf-browser-verification|__cf_chl|just a moment\.{0,3}|checking your browser|verify you are human|prove you are human|please enable js and disable ad blocker|attention required!\s*(?:\||-)?\s*cloudflare|access denied[\s\S]{0,200}cloudflare|проверьте, что вы человек|подтвердите, что вы не робот|доступ запрещен[\s\S]{0,200}cloudflare/i.test(text);
}

function assertSiteReaderTextUsable(value) {
  const text = String(value || '').trim();
  if (isSiteReaderChallengeText(text)) {
    throw siteReaderError('Страница закрыта от автоматического чтения. Скопируйте текст вручную.', 502, 'READER_UNAVAILABLE');
  }
  const replacementCount = (text.match(/\uFFFD/g) || []).length;
  const controlCount = (text.match(/[\u0080-\u009F]/g) || []).length;
  if ((replacementCount >= 3 && replacementCount / Math.max(1, text.length) >= 0.01) || controlCount >= 10) {
    throw siteReaderError('Не удалось корректно декодировать текст сайта', 502, 'SITE_ENCODING_FAILED');
  }
  return text;
}

function siteReaderSummaryLimit(remainingCharacters, remainingCandidates) {
  const remaining = Math.max(0, Math.floor(Number(remainingCharacters) || 0));
  const count = Math.max(1, Math.floor(Number(remainingCandidates) || 1));
  if (remaining < SITE_READER_MIN_TEXT_CHARACTERS) return 0;
  const fairShare = Math.floor(remaining / count);
  return Math.max(SITE_READER_MIN_TEXT_CHARACTERS, Math.min(SITE_READER_SUMMARY_CHARACTERS, fairShare, remaining));
}

function isPrivateSiteHostname(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.lan') || host.endsWith('.home') || host.endsWith('.corp')) return true;
  if (host.includes(':')) {
    const address = host.split('%')[0];
    if (address === '::' || address === '::1' || address.startsWith('::ffff:')) return true;
    if (address.startsWith('2001:db8:') || address.startsWith('fe80:') || address.startsWith('fc') || address.startsWith('fd') || address.startsWith('ff')) return true;
    const firstHextet = Number.parseInt(address.split(':')[0] || '0', 16);
    return !(firstHextet >= 0x2000 && firstHextet <= 0x3fff);
  }
  const parts = host.split('.');
  if (parts.length !== 4 || !parts.every((part) => /^\d{1,3}$/.test(part))) return false;
  const numbers = parts.map(Number);
  if (numbers.some((part) => part > 255)) return true;
  const [a, b, c] = numbers;
  return a === 0 || a === 10 || a === 127 || a >= 224
    || (a === 100 && b >= 64 && b <= 127)
    || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168)
    || (a === 192 && b === 0 && (c === 0 || c === 1 || c === 2))
    || (a === 192 && b === 88 && c === 99)
    || (a === 198 && (b === 18 || b === 19))
    || (a === 198 && b === 51 && c === 100)
    || (a === 203 && b === 0 && c === 113);
}

function parseSiteReaderUrl(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > SITE_READER_MAX_URL_LENGTH) {
    throw siteReaderError('Некорректная ссылка', 400, 'INVALID_SITE_URL');
  }
  let url;
  try {
    url = new URL(value.trim());
  } catch (error) {
    throw siteReaderError('Некорректная ссылка', 400, 'INVALID_SITE_URL');
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw siteReaderError('Поддерживаются только публичные HTTP(S) ссылки', 400, 'INVALID_SITE_URL');
  }
  if (url.port && !['80', '443'].includes(url.port)) {
    throw siteReaderError('Нестандартные порты недоступны', 403, 'UNSUPPORTED_PORT');
  }
  if (isPrivateSiteHostname(url.hostname)) {
    throw siteReaderError('Локальные адреса недоступны', 403, 'PRIVATE_SITE_ADDRESS');
  }
  return url;
}

function isIpLiteralSiteHostname(hostname) {
  const host = String(hostname || '').replace(/^\[|\]$/g, '');
  return host.includes(':') || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host);
}

async function assertPublicReaderDns(url, requestSignal) {
  const hostname = String(url.hostname || '').replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
  if (!hostname || isPrivateSiteHostname(hostname)) throw siteReaderError('Локальные адреса недоступны', 403, 'PRIVATE_SITE_ADDRESS');
  if (isIpLiteralSiteHostname(hostname)) return;
  const cached = readerDnsCache.get(hostname);
  if (cached && cached.expires > Date.now()) return;
  const addressGroups = await Promise.all([1, 28].map(async (type) => {
    const endpoint = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(hostname)}&type=${type}`;
    let data;
    try {
      const raw = await fetchTextWithTimeout(endpoint, requestSignal, SEARCH_USER_AGENT, READER_DNS_TIMEOUT_MS, {
        'Accept': 'application/dns-json'
      });
      data = JSON.parse(raw);
    } catch (error) {
      if (requestSignal && requestSignal.aborted) throw error;
      throw siteReaderError('Не удалось проверить DNS-адрес сайта', 502, 'SITE_DNS_FAILED');
    }
    return Array.isArray(data && data.Answer)
      ? data.Answer.filter((answer) => Number(answer.type) === type).map((answer) => String(answer.data || ''))
      : [];
  }));
  const addresses = addressGroups.flat();
  if (addresses.some((address) => isPrivateSiteHostname(address))) {
    throw siteReaderError('Локальные адреса недоступны', 403, 'PRIVATE_SITE_ADDRESS');
  }
  if (!addresses.length) throw siteReaderError('DNS-адрес сайта не найден', 502, 'SITE_DNS_FAILED');
  readerDnsCache.set(hostname, { expires: Date.now() + READER_DNS_CACHE_TTL_MS });
  if (readerDnsCache.size > 500) readerDnsCache.delete(readerDnsCache.keys().next().value);
}

function normalizeSiteReaderCharset(value) {
  const charset = String(value || '').trim().toLowerCase();
  if (['1251', 'cp1251', 'windows1251', 'windows-1251'].includes(charset)) return 'windows-1251';
  if (charset === 'koi8r') return 'koi8-r';
  if (charset === 'iso8859-5') return 'iso-8859-5';
  return charset || 'utf-8';
}

function decodeSiteReaderBytes(bytes, contentType) {
  const data = new Uint8Array(bytes);
  const headerCharset = String(contentType || '').match(/charset\s*=\s*["']?\s*([a-z0-9._-]+)/i);
  let charset = headerCharset && headerCharset[1];
  if (!charset) {
    const prefix = new TextDecoder('utf-8').decode(data.slice(0, 8192));
    const metaCharset = prefix.match(/<meta\b[^>]*\bcharset\s*=\s*["']?\s*([a-z0-9._-]+)/i);
    charset = metaCharset && metaCharset[1];
  }
  charset = normalizeSiteReaderCharset(charset);
  try {
    return new TextDecoder(charset).decode(data);
  } catch {
    return new TextDecoder('utf-8').decode(data);
  }
}

async function readSiteResponseText(response) {
  const contentLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > SITE_READER_MAX_HTML_BYTES) {
    throw siteReaderError('Сайт слишком большой', 413, 'SITE_TOO_LARGE');
  }
  if (!response.body) {
    const data = new Uint8Array(await response.arrayBuffer());
    if (data.byteLength > SITE_READER_MAX_HTML_BYTES) {
      throw siteReaderError('Сайт слишком большой', 413, 'SITE_TOO_LARGE');
    }
    return decodeSiteReaderBytes(data, response.headers.get('content-type'));
  }
  const reader = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > SITE_READER_MAX_HTML_BYTES) {
      await reader.cancel().catch(() => {});
      throw siteReaderError('Сайт слишком большой', 413, 'SITE_TOO_LARGE');
    }
    chunks.push(value);
  }
  const data = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) {
    data.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return decodeSiteReaderBytes(data, response.headers.get('content-type'));
}

function decodeHtmlEntities(value) {
  const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return String(value || '').replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (match, entity) => {
    const normalized = entity.toLowerCase();
    try {
      if (normalized.startsWith('#x')) return String.fromCodePoint(Number.parseInt(normalized.slice(2), 16));
      if (normalized.startsWith('#')) return String.fromCodePoint(Number.parseInt(normalized.slice(1), 10));
      return entities[normalized] ?? match;
    } catch {
      return match;
    }
  });
}

function stripHtmlToText(html) {
  return decodeHtmlEntities(String(html || '')
    .replace(/<(script|style|noscript|svg|nav|footer|header)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchTextWithTimeout(url, requestSignal, userAgent = SITE_READER_USER_AGENT, timeoutMs = SITE_READER_TIMEOUT_MS, extraHeaders = {}) {
  const controller = new AbortController();
  const removeAbortListener = requestSignal ? forwardAbortSignal(requestSignal, controller) : () => {};
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Accept': 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
        'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.8',
        'User-Agent': userAgent,
        ...extraHeaders
      },
      signal: controller.signal,
      cache: 'no-store'
    });
    if (!response.ok) {
      throw siteReaderError(`HTTP ${response.status}`, 502, 'SITE_FETCH_FAILED');
    }
    return await readSiteResponseText(response);
  } catch (error) {
    if (error.name === 'AbortError' && timedOut) {
      throw siteReaderError('Таймаут запроса', 504, 'SITE_TIMEOUT');
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
    removeAbortListener();
  }
}

async function fetchSitePageViaJina(url, requestSignal) {
  const text = await fetchTextWithTimeout(`https://r.jina.ai/${url}`, requestSignal, SITE_READER_USER_AGENT, 6000, {
    'Accept': 'text/plain',
    'X-Return-Format': 'markdown'
  });
  assertSiteReaderTextUsable(text);
  const cleaned = assertSiteReaderTextUsable(stripHtmlToText(text)).slice(0, SITE_READER_MAX_TEXT_CHARACTERS);
  if (cleaned.length < SITE_READER_MIN_TEXT_CHARACTERS) throw siteReaderError('Недостаточно текста в ответе канала чтения', 502, 'SITE_FETCH_FAILED');
  return { url, text: cleaned };
}

async function fetchSitePageViaMarkdownNew(url, requestSignal) {
  const text = await fetchTextWithTimeout(`https://markdown.new/${url}`, requestSignal, SITE_READER_USER_AGENT, 6000, {
    'Accept': 'text/plain'
  });
  assertSiteReaderTextUsable(text);
  const cleaned = assertSiteReaderTextUsable(stripHtmlToText(text)).slice(0, SITE_READER_MAX_TEXT_CHARACTERS);
  if (cleaned.length < SITE_READER_MIN_TEXT_CHARACTERS) throw siteReaderError('Недостаточно текста в ответе канала чтения', 502, 'SITE_FETCH_FAILED');
  return { url, text: cleaned };
}

async function fetchSitePageViaServer(url, request, env) {
  const authorization = request.headers.get('Authorization') || '';
  if (!/^Bearer\s+\S+/i.test(authorization)) throw siteReaderError('Требуется авторизация', 401, 'READER_AUTH_REQUIRED');
  const endpoint = String(env.READER_API_URL || 'https://myquasar.ru/api/reader/fetch').trim();
  let endpointUrl;
  try {
    endpointUrl = parseSiteReaderUrl(endpoint);
    if (endpointUrl.protocol !== 'https:') throw new Error('HTTPS required');
  } catch (error) {
    throw siteReaderError('Серверный reader не настроен', 502, 'READER_CONFIG_ERROR');
  }
  const controller = new AbortController();
  const removeAbortListener = request.signal ? forwardAbortSignal(request.signal, controller) : () => {};
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, READER_SERVER_TIMEOUT_MS);
  try {
    const response = await fetch(endpointUrl.href, {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'Authorization': authorization
      },
      body: JSON.stringify({ url }),
      redirect: 'error',
      signal: controller.signal,
      cache: 'no-store'
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || !data || typeof data.text !== 'string') throw siteReaderError('Серверный reader недоступен', 502, 'SITE_FETCH_FAILED');
    assertSiteReaderTextUsable(data.text);
    const text = assertSiteReaderTextUsable(stripHtmlToText(data.text)).slice(0, SITE_READER_MAX_TEXT_CHARACTERS);
    if (text.length < SITE_READER_MIN_TEXT_CHARACTERS) throw siteReaderError('Недостаточно текста в серверном ответе', 502, 'SITE_FETCH_FAILED');
    return { url: String(data.url || url).slice(0, SITE_READER_MAX_URL_LENGTH), text };
  } catch (error) {
    if (error.name === 'AbortError' && timedOut) throw siteReaderError('Таймаут серверного reader', 504, 'SITE_TIMEOUT');
    throw error;
  } finally {
    clearTimeout(timeoutId);
    removeAbortListener();
  }
}

async function fetchSitePageDirect(initialUrl, requestSignal) {
  const controller = new AbortController();
  const removeAbortListener = requestSignal ? forwardAbortSignal(requestSignal, controller) : () => {};
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, SITE_READER_DIRECT_TIMEOUT_MS);
  try {
    let currentUrl = parseSiteReaderUrl(initialUrl);
    for (let redirectCount = 0; ; redirectCount += 1) {
      const response = await fetch(currentUrl.href, {
        method: 'GET',
        headers: {
          'Accept': 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
          'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.8',
          'User-Agent': SITE_READER_USER_AGENT
        },
        redirect: 'manual',
        signal: controller.signal,
        cache: 'no-store'
      });
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        if (redirectCount >= SITE_READER_MAX_REDIRECTS) {
          throw siteReaderError('Слишком много редиректов', 502, 'SITE_REDIRECTS');
        }
        const location = response.headers.get('location');
        if (!location) throw siteReaderError('Не удалось прочитать сайт', 502, 'SITE_FETCH_FAILED');
        if (response.body) await response.body.cancel().catch(() => {});
        currentUrl = parseSiteReaderUrl(new URL(location, currentUrl).href);
        await assertPublicReaderDns(currentUrl, requestSignal);
        continue;
      }
      if (!response.ok) {
        throw siteReaderError(`Сайт вернул HTTP ${response.status}`, 502, 'SITE_HTTP_ERROR');
      }
      const contentType = (response.headers.get('content-type') || '').toLowerCase();
      if (contentType && !contentType.includes('text/') && !contentType.includes('application/xhtml+xml')) {
        throw siteReaderError('Поддерживаются только текстовые страницы', 415, 'SITE_TYPE_UNSUPPORTED');
      }
      const html = await readSiteResponseText(response);
      return { url: currentUrl.href, html };
    }
  } catch (error) {
    if (error.name === 'AbortError') {
      if (timedOut) throw siteReaderError('Таймаут чтения сайта', 504, 'SITE_TIMEOUT');
      throw error;
    }
    if (error.status) throw error;
    throw siteReaderError('Не удалось прочитать сайт', 502, 'SITE_FETCH_FAILED');
  } finally {
    clearTimeout(timeoutId);
    removeAbortListener();
  }
}

function serverReaderForRequest(request, env, url) {
  if (!/^Bearer\s+\S+/i.test(request.headers.get('Authorization') || '')) return null;
  return () => fetchSitePageViaServer(url, request, env);
}

async function fetchSitePage(initialUrl, requestSignal, options = {}) {
  const parsed = parseSiteReaderUrl(initialUrl);
  await assertPublicReaderDns(parsed, requestSignal);
  const throwIfAborted = () => {
    if (!requestSignal || !requestSignal.aborted) return;
    const error = new Error('Запрос отменён');
    error.name = 'AbortError';
    throw error;
  };
  const runLevel = async (level) => {
    const result = await level();
    const text = assertSiteReaderTextUsable(String(result.text || ''));
    if (text.length < SITE_READER_MIN_TEXT_CHARACTERS) throw siteReaderError('Недостаточно текста', 502, 'SITE_FETCH_FAILED');
    return {
      url: String(result.url || parsed.href).slice(0, SITE_READER_MAX_URL_LENGTH),
      text: text.slice(0, SITE_READER_MAX_TEXT_CHARACTERS)
    };
  };
  const primaryLevels = [
    () => fetchSitePageViaJina(parsed.href, requestSignal),
    () => fetchSitePageViaMarkdownNew(parsed.href, requestSignal),
    async () => {
      const direct = await fetchSitePageDirect(parsed.href, requestSignal);
      return { url: direct.url, text: stripHtmlToText(direct.html) };
    }
  ].map((level) => runLevel(level));
  const errors = [];
  let result = null;
  try {
    result = await Promise.any(primaryLevels);
  } catch (error) {
    throwIfAborted();
    errors.push(...(Array.isArray(error.errors) ? error.errors : [error]));
    if (options.serverReader) {
      try {
        result = await runLevel(options.serverReader);
      } catch (serverError) {
        throwIfAborted();
        errors.push(serverError);
      }
    }
  }
  if (result) return result;
  const blocked = errors.some((error) => error.code === 'READER_UNAVAILABLE'
    || [403, 451].includes(Number(error.status))
    || /HTTP\s*(403|451)|captcha|authorization|payment|paid|subscription/i.test(String(error.message || '')));
  const failure = siteReaderError(
    blocked ? 'Страница закрыта от автоматического чтения. Скопируйте текст вручную.' : 'Не удалось прочитать страницу через доступные каналы',
    502,
    blocked ? 'READER_UNAVAILABLE' : 'SITE_READ_FAILED'
  );
  failure.channels = errors.map((error, index) => ({
    channel: index + 1,
    code: error.code || 'SITE_FETCH_FAILED',
    status: Number(error.status) || null,
    message: String(error.message || '').slice(0, 200)
  }));
  throw failure;
}

async function handleSiteRead(request, payload, jsonResponse, limits = TIER_LIMITS[ACTIVE_TIER], env = {}) {
  try {
    const serverReader = serverReaderForRequest(request, env, payload.url);
    const result = await fetchSitePage(payload.url, request.signal, { serverReader });
    const text = compressSiteReaderText(result.text, sourceContextBudget(limits));
    if (text.length < SITE_READER_MIN_TEXT_CHARACTERS) throw siteReaderError('Пустой ответ сайта', 502, 'SITE_FETCH_FAILED');
    return jsonResponse({ url: String(result.url || '').slice(0, SITE_READER_MAX_URL_LENGTH), text }, 200);
  } catch (error) {
    if (error.name === 'AbortError' && request.signal.aborted) {
      return jsonResponse({ error: 'Запрос отменён', code: 'ABORTED' }, 400);
    }
    return jsonResponse({
      error: error.message || 'Не удалось прочитать сайт',
      code: error.code || 'SITE_FETCH_FAILED',
      channels: Array.isArray(error.channels) ? error.channels : []
    }, error.status || 502);
  }
}

function decodeSearchResultUrl(href) {
  try {
    const url = new URL(href, 'https://html.duckduckgo.com');
    const redirectTarget = url.searchParams.get('uddg');
    if (redirectTarget) return redirectTarget;
    return url.href;
  } catch (error) {
    return href;
  }
}

function parseDdgResults(html) {
  const results = [];
  const snippets = [];
  const source = String(html || '');
  const snippetRegex = /<([a-z]+)\b[^>]*class=(["'])[^"']*(?:result__snippet|result-snippet)[^"']*\2[^>]*>([\s\S]*?)<\/\1>/gi;
  let snippetMatch;
  while ((snippetMatch = snippetRegex.exec(source)) !== null) {
    snippets.push(stripHtmlToText(snippetMatch[3]));
  }
  const anchorRegex = /<a\b[^>]*>[\s\S]*?<\/a>/gi;
  let anchorMatch;
  let snippetIndex = 0;
  while ((anchorMatch = anchorRegex.exec(source)) !== null && results.length < SEARCH_MAX_RESULTS) {
    const tag = anchorMatch[0];
    const openingTag = tag.match(/^<a\b[^>]*>/i);
    if (!openingTag || !/(?:result__a|result-link)/i.test(openingTag[0])) continue;
    const hrefMatch = openingTag[0].match(/\bhref=(["'])(.*?)\1/i);
    if (!hrefMatch) continue;
    const url = decodeSearchResultUrl(hrefMatch[2].replace(/&amp;/g, '&'));
    const title = stripHtmlToText(tag.slice(openingTag[0].length, -4));
    if (!url || !title || !/^https?:\/\//i.test(url)) continue;
    results.push({ url, title, snippet: snippets[snippetIndex] || '' });
    snippetIndex += 1;
  }
  return results;
}

function parseJinaSearchResults(text) {
  const results = [];
  const linkRegex = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
  let match;
  while ((match = linkRegex.exec(text)) !== null && results.length < SEARCH_MAX_RESULTS) {
    const title = match[1].trim();
    const url = match[2].trim();
    if (!title || !url) continue;
    const after = text.slice(linkRegex.lastIndex, linkRegex.lastIndex + 300);
    const snippet = stripHtmlToText(after).slice(0, 300);
    results.push({ url, title, snippet });
  }
  return results;
}

async function webSearchWithWikipedia(query, requestSignal) {
  const endpoint = `https://ru.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&origin=*`;
  const raw = await fetchTextWithTimeout(endpoint, requestSignal, SEARCH_USER_AGENT, SEARCH_TIMEOUT_MS, {
    'Accept': 'application/json'
  });
  const data = JSON.parse(raw);
  const items = data && data.query && Array.isArray(data.query.search) ? data.query.search : [];
  const results = items.filter((item) => item && item.title).slice(0, SEARCH_MAX_RESULTS).map((item) => ({
    url: `https://ru.wikipedia.org/wiki/${encodeURIComponent(String(item.title).replaceAll(' ', '_'))}`,
    title: String(item.title),
    snippet: stripHtmlToText(item.snippet || '').slice(0, 600)
  }));
  if (!results.length) throw siteReaderError('Поиск не вернул доступных результатов', 502, 'EMPTY_SEARCH_RESULTS');
  return results;
}

async function webSearch(query, requestSignal) {
  const throwIfAborted = () => {
    if (!requestSignal || !requestSignal.aborted) return;
    const error = new Error('Запрос отменён');
    error.name = 'AbortError';
    throw error;
  };
  const runDdg = async (endpoint) => {
    const html = await fetchTextWithTimeout(endpoint, requestSignal, SEARCH_USER_AGENT, SEARCH_TIMEOUT_MS);
    const results = parseDdgResults(html).slice(0, SEARCH_MAX_RESULTS);
    if (!results.length) throw siteReaderError('Поиск не вернул результатов', 502, 'EMPTY_SEARCH_RESULTS');
    return results;
  };
  try {
    return await Promise.any([
      runDdg(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`),
      runDdg(`https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(query)}`)
    ]);
  } catch (error) {
    throwIfAborted();
  }
  const runJina = async () => {
    const text = await fetchTextWithTimeout(`https://s.jina.ai/${encodeURIComponent(query)}`, requestSignal, SEARCH_USER_AGENT, SEARCH_TIMEOUT_MS, {
      'Accept': 'text/plain'
    });
    const results = parseJinaSearchResults(text).slice(0, SEARCH_MAX_RESULTS);
    if (!results.length) throw siteReaderError('Поиск не вернул результатов', 502, 'EMPTY_SEARCH_RESULTS');
    return results;
  };
  try {
    return await Promise.any([runJina(), webSearchWithWikipedia(query, requestSignal)]);
  } catch (error) {
    throwIfAborted();
    const errors = Array.isArray(error.errors) ? error.errors : [error];
    throw errors[0] || error;
  }
}

function fitSearchResults(results, maxCharacters) {
  const fitted = [];
  for (const result of results) {
    let url;
    try {
      url = parseSiteReaderUrl(String(result.url || '')).href;
    } catch (error) {
      continue;
    }
    fitted.push({
      url,
      title: String(result.title || '').slice(0, 300),
      snippet: String(result.snippet || '').slice(0, 600)
    });
    while (fitted.length && JSON.stringify(fitted).length > maxCharacters) {
      const last = fitted[fitted.length - 1];
      const excess = JSON.stringify(fitted).length - maxCharacters;
      let reduced = false;
      for (const field of ['snippet', 'title', 'url']) {
        if (last[field].length > excess) {
          last[field] = last[field].slice(0, Math.max(0, last[field].length - excess));
          reduced = true;
          break;
        }
      }
      if (!reduced) {
        const nonEmptyField = ['snippet', 'title', 'url'].find((field) => last[field].length > 0);
        if (nonEmptyField) last[nonEmptyField] = last[nonEmptyField].slice(0, -1);
        else fitted.pop();
      }
    }
    if (!fitted.length || JSON.stringify(fitted).length >= maxCharacters) break;
  }
  return fitted;
}

async function handleWebSearch(request, payload, jsonResponse, limits = TIER_LIMITS[ACTIVE_TIER]) {
  try {
    const query = String(payload.query || '').trim().slice(0, 500);
    if (!query) {
      return jsonResponse({ error: 'Пустой поисковый запрос', code: 'EMPTY_QUERY' }, 400);
    }
    const results = await webSearch(query, request.signal);
    return jsonResponse({ results: fitSearchResults(results, sourceContextBudget(limits)) }, 200);
  } catch (error) {
    if (error.name === 'AbortError' && request.signal.aborted) {
      return jsonResponse({ error: 'Запрос отменён', code: 'ABORTED' }, 400);
    }
    return jsonResponse({
      error: error.message || 'Поиск не выполнен',
      code: error.code || 'SEARCH_FAILED'
    }, error.status || 502);
  }
}

const SITE_QUERY_STOPWORDS = new Set([
  'что', 'как', 'где', 'когда', 'почему', 'зачем', 'этот', 'этой', 'этом', 'эту', 'этого',
  'для', 'сайт', 'сайте', 'сайтов', 'ссылка', 'ссылки', 'прочитай', 'открой', 'найди', 'поищи',
  'новости', 'новость', 'интернет', 'http', 'https', 'www', 'the', 'and', 'for', 'with'
]);

function siteQueryTerms(query) {
  const withoutUrls = String(query || '').replace(/https?:\/\/\S+/gi, ' ');
  const terms = withoutUrls.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [];
  return [...new Set(terms.filter((term) => !SITE_QUERY_STOPWORDS.has(term)))];
}

function rankSiteCandidates(candidates, query) {
  const terms = siteQueryTerms(query);
  return (Array.isArray(candidates) ? candidates : [])
    .map((candidate, index) => {
      const haystack = `${candidate && candidate.url || ''} ${candidate && candidate.title || ''} ${candidate && candidate.snippet || ''}`.toLowerCase();
      const score = terms.reduce((total, term) => total + (haystack.includes(term) ? 1 : 0), 0);
      return { candidate, index, score };
    })
    .filter((item) => !terms.length || item.score > 0)
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .slice(0, SITE_READER_MAX_CANDIDATES)
    .map((item) => item.candidate);
}

function summarizeSiteText(text, query, maximumCharacters) {
  const original = String(text || '').trim();
  const maximum = Math.max(0, Math.floor(Number(maximumCharacters) || 0));
  if (!original || !maximum) return '';
  if (original.length <= maximum) return original;
  const terms = siteQueryTerms(query);
  const sentences = original
    .split(/[.!?]\s+|\n+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length >= 40);
  if (!sentences.length) return shortenContextText(original, maximum);
  const ranked = sentences
    .map((sentence, index) => ({
      sentence,
      index,
      score: terms.reduce((total, term) => total + (sentence.toLowerCase().includes(term) ? 2 : 0), 0) + (index === 0 ? 1 : 0)
    }))
    .sort((left, right) => right.score - left.score || left.index - right.index);
  const selected = [];
  let length = 0;
  for (const item of ranked) {
    if (length >= maximum) break;
    const remaining = maximum - length;
    const sentence = item.sentence.length > remaining ? item.sentence.slice(0, remaining) : item.sentence;
    selected.push({ index: item.index, text: sentence });
    length += sentence.length + 1;
  }
  selected.sort((left, right) => left.index - right.index);
  return shortenContextText(selected.map((item) => item.text).join(' '), maximum) || shortenContextText(original, maximum);
}

async function readSiteCandidates(candidates, query, request, env, limits) {
  const ranked = rankSiteCandidates(candidates, query);
  const budget = sourceContextBudget(limits);
  const deadline = Date.now() + SITE_READER_TOTAL_TIMEOUT_MS;
  const sources = [];
  const errors = [];
  let remaining = budget;
  if (!ranked.length && Array.isArray(candidates) && candidates.length) {
    errors.push({ code: 'NO_RELEVANT_SOURCES', message: 'Найденные источники не относятся к контексту пользователя.' });
  }
  for (let index = 0; index < ranked.length; index += 1) {
    const candidate = ranked[index];
    if (request.signal.aborted) {
      const error = new Error('Запрос отменён');
      error.name = 'AbortError';
      throw error;
    }
    if (Date.now() >= deadline) {
      errors.push({ url: candidate.url, code: 'SITE_READ_TIMEOUT', message: 'Общий лимит времени чтения источников исчерпан.' });
      break;
    }
    const summaryLimit = siteReaderSummaryLimit(remaining, ranked.length - index);
    if (!summaryLimit) {
      errors.push({ url: candidate.url, code: 'SITE_BUDGET_EXCEEDED', message: 'Бюджет чтения источников исчерпан.' });
      break;
    }
    try {
      const serverReader = serverReaderForRequest(request, env, candidate.url);
      const read = await fetchSitePage(candidate.url, request.signal, { serverReader });
      const text = summarizeSiteText(read.text, query, Math.min(summaryLimit, remaining));
      if (text.length < SITE_READER_MIN_TEXT_CHARACTERS) {
        errors.push({ url: candidate.url, code: 'EMPTY_SITE', message: 'Недостаточно текста для пересказа.' });
        continue;
      }
      sources.push({ url: read.url || candidate.url, title: candidate.title || candidate.url, text });
      remaining -= text.length;
    } catch (error) {
      if (request.signal.aborted) throw error;
      errors.push({ url: candidate.url, code: error.code || 'SITE_READ_FAILED', message: String(error.message || '').slice(0, 300) });
    }
  }
  return { sources, errors: errors.slice(0, 20), charactersUsed: budget - remaining };
}

async function performAutoSearch(query, request, env, limits) {
  const rawResults = await webSearch(query, request.signal);
  const results = fitSearchResults(rawResults, Math.min(12000, Math.max(4000, Math.floor(sourceContextBudget(limits) * 0.5))));
  const read = await readSiteCandidates(results, query, request, env, limits);
  return { query, results, sources: read.sources, errors: read.errors, charactersUsed: read.charactersUsed };
}

async function handleAutoSearch(request, payload, jsonResponse, limits = TIER_LIMITS[ACTIVE_TIER], env = {}) {
  try {
    const query = String(payload.query || '').trim().slice(0, 500);
    if (!query) return jsonResponse({ error: 'Пустой поисковый запрос', code: 'EMPTY_QUERY' }, 400);
    return jsonResponse(await performAutoSearch(query, request, env, limits), 200);
  } catch (error) {
    if (error.name === 'AbortError' && request.signal.aborted) {
      return jsonResponse({ error: 'Запрос отменён', code: 'ABORTED' }, 400);
    }
    return jsonResponse({
      error: error.message || 'Поиск не выполнен',
      code: error.code || 'SEARCH_FAILED'
    }, error.status || 502);
  }
}

function isAutoSearchText(text) {
  const source = String(text || '').trim().toLowerCase();
  const ordinaryCreation = /^(?:напиши|покажи|объясни|переведи|реши|придумай|создай)(?=\s|$|[^\p{L}\p{N}])/iu.test(source);
  const strongCurrent = /(?:сейчас|сегодня|вчера|новости|происходит|случилось|breaking\s+news|current\s+news)/iu.test(source);
  const explicitCurrent = /(?:сейчас|сегодня|вчера|последние\s+(?:новости|события)|свежие\s+новости|актуальные\s+новости|что\s+(?:сейчас\s+)?происходит|что\s+случилось|погода|курс\s+(?:доллар|евро|рубл)|валют|цена|стоимость|цена\s+биткоина|биткоин|биткойн|расписани|кто\s+выиграл|вышел\s+ли|релиз|актуально|breaking\s+news|current\s+news)/iu.test(source);
  if (ordinaryCreation && !strongCurrent) return false;
  const siteRequest = /(?:прочитай|прочитать|открой|открыть|изучи|изучить|посмотри|посмотреть|смотреть|просмотр|найди|найти).*(?:сайт|ссылк|страниц|интернет|web|site|page)/iu.test(source);
  return explicitCurrent || siteRequest || /\b2026\b/u.test(source) || /(?:москв|санкт-петербург|казан|росси[ии]).*(?:сейчас|сегодня|новости|происходит|погода|что)/iu.test(source);
}

function formatAutoSearchContext(result, limits) {
  const date = new Date().toISOString().slice(0, 10);
  const sources = result.sources.map((source, index) => `SOURCE ${index + 1}:\nTitle: ${source.title || source.url || ''}\nURL: ${source.url || ''}\n${source.text}`).join('\n\n');
  const results = result.results.map((item, index) => `${index + 1}. ${item.title || ''}\nURL: ${item.url || ''}\n${item.snippet || ''}`).join('\n\n');
  const errors = result.errors.map((error, index) => `Источник ${index + 1}: ${error.code}`).join('\n');
  const body = [
    'Обязательно опирайся на свежие данные и указывай источники с прямыми ссылками в основном ответе. Если факт взят из источника, добавь ссылку рядом с ним. Каждый источник уже кратко пересказан по запросу; используй только пересказ и не выдумывай отсутствующие факты.',
    `Текущая дата: ${date}`,
    sources || results || 'Актуальные источники не найдены.',
    errors ? `Ошибки чтения: ${errors}` : '',
    'Если страница закрыта от автоматического чтения, скажите пользователю скопировать текст вручную.'
  ].filter(Boolean).join('\n\n');
  const budget = Math.max(0, sourceContextBudget(limits) - SOURCE_CONTEXT_MARKER.length - 1);
  return { role: 'system', content: `${SOURCE_CONTEXT_MARKER}\n${compressSiteReaderText(body, budget)}` };
}

async function maybeAutoSearch(messages, request, env, limits) {
  const currentUser = [...messages].reverse().find((message) => message && message.role === 'user');
  if (!currentUser) return null;
  const text = messageContentText(currentUser.content).split(LOCAL_PROJECT_CONTEXT_MARKER)[0];
  if (!text || text.length >= MESSAGE_INPUT_CHARACTERS) return null;
  if (messages.some((message) => messageContentText(message && message.content).includes(SOURCE_CONTEXT_MARKER))) return null;
  const directUrls = (text.match(/https?:\/\/[^\s<>"']+/gi) || [])
    .map((url) => url.replace(/[.,!?;:)\]}]+$/g, ''))
    .filter((url, index, array) => array.indexOf(url) === index)
    .slice(0, SITE_READER_MAX_CANDIDATES);
  if (directUrls.length) {
    const read = await readSiteCandidates(directUrls.map((url) => ({ url })), text, request, env, limits);
    return formatAutoSearchContext({ results: [], sources: read.sources, errors: read.errors }, limits);
  }
  if (!isAutoSearchText(text)) return null;
  const query = text.trim().slice(0, 500);
  try {
    const result = await performAutoSearch(query, request, env, limits);
    return formatAutoSearchContext(result, limits);
  } catch (error) {
    if (request.signal.aborted) throw error;
    return {
      role: 'system',
      content: `${SOURCE_CONTEXT_MARKER}\nПоиск актуальных источников временно недоступен. Не выдумывайте свежие факты; предложите пользователю повторить запрос или скопировать текст вручную.`
    };
  }
}

function normalizeOrigin(value) {
  try {
    return new URL(String(value || '')).origin;
  } catch (error) {
    return '';
  }
}

function getAllowedOrigins(env) {
  const configured = String(env.ALLOWED_ORIGINS || env.ALLOWED_ORIGIN || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  return configured.length ? configured : DEFAULT_ALLOWED_ORIGINS;
}

function originMatches(origin, allowed) {
  const normalizedOrigin = normalizeOrigin(origin);
  const normalizedAllowed = normalizeOrigin(allowed);
  if (!normalizedOrigin || !normalizedAllowed) return false;
  if (normalizedOrigin === normalizedAllowed) return true;
  return normalizedAllowed === 'http://localhost' && /^http:\/\/localhost:\d+$/.test(normalizedOrigin);
}

function getRequestOrigin(request) {
  const originHeader = request.headers.get('Origin');
  const referer = request.headers.get('Referer');
  return {
    origin: normalizeOrigin(originHeader || referer || ''),
    originHeader: originHeader ? normalizeOrigin(originHeader) : '',
    referer: referer ? normalizeOrigin(referer) : ''
  };
}

function isRequestOriginAllowed(request, allowedOrigins, strict) {
  if (!strict) return true;
  const { origin, originHeader, referer } = getRequestOrigin(request);
  if (!origin || !allowedOrigins.some((allowed) => originMatches(origin, allowed))) return false;
  if (originHeader && referer && originHeader !== referer) return false;
  return true;
}

function getCorsOrigin(request, allowedOrigins, strict) {
  if (!strict) return request.headers.get('Origin') || '*';
  const { origin } = getRequestOrigin(request);
  if (origin && allowedOrigins.some((allowed) => originMatches(origin, allowed))) return origin;
  return normalizeOrigin(allowedOrigins[0]);
}

function fallbackRateLimitHash(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

function getBearerToken(request) {
  const authorization = request.headers.get('Authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(authorization);
  return match ? match[1].trim() : '';
}

async function getClientKey(request) {
  const token = getBearerToken(request);
  if (token) {
    if (globalThis.crypto && globalThis.crypto.subtle) {
      const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
      const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
      return `account:${hash}`;
    }
    return `account:fnv:${fallbackRateLimitHash(token)}`;
  }
  const client = request.headers.get('CF-Connecting-IP');
  return `ip:${client ? client.trim() : 'unknown'}`;
}

async function consumeRateLimit(request) {
  const now = Date.now();
  const key = await getClientKey(request);
  for (const [client, timestamps] of requestLog.entries()) {
    const fresh = timestamps.filter((timestamp) => now - timestamp < RATE_LIMIT_WINDOW_MS);
    if (fresh.length) requestLog.set(client, fresh);
    else requestLog.delete(client);
  }
  if (!requestLog.has(key) && requestLog.size >= MAX_RATE_LIMIT_CLIENTS) {
    const oldestKey = requestLog.keys().next().value;
    if (oldestKey === undefined) return false;
    requestLog.delete(oldestKey);
  }
  const timestamps = requestLog.get(key) || [];
  if (timestamps.length >= RATE_LIMIT_MAX_REQUESTS) return false;
  timestamps.push(now);
  requestLog.set(key, timestamps);
  return true;
}

function gatewayEndpoint(env, name, fallback) {
  return String(env[name] || fallback).trim();
}

async function fetchGatewayJson(endpoint, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(endpoint, { ...options, signal: controller.signal, cache: 'no-store' });
    let data = null;
    try {
      data = await response.json();
    } catch (error) {}
    return { response, data };
  } finally {
    clearTimeout(timeout);
  }
}

function gatewayTier(profile) {
  const tier = profile && profile.plan && profile.plan.id;
  return ['free', 'day', 'pro'].includes(tier) ? tier : null;
}

async function resolveGatewayAccess(request, env) {
  const token = getBearerToken(request);
  if (!token) return { tier: ACTIVE_TIER, profile: null, token: '' };
  const endpoint = gatewayEndpoint(env, 'GATEWAY_PROFILE_URL', 'https://myquasar.ru/api/user/me');
  let result;
  try {
    result = await fetchGatewayJson(endpoint, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }
    });
  } catch (error) {
    return { error: { status: 502, body: { error: { code: 'GATEWAY_UNAVAILABLE', message: 'Не удалось проверить аккаунт.' } } } };
  }
  const { response, data } = result;
  if (!response.ok) {
    return { error: { status: response.status, body: data || { error: 'Gateway authorization failed' } } };
  }
  const tier = gatewayTier(data);
  if (!tier) {
    return { error: { status: 502, body: { error: { code: 'GATEWAY_INVALID_PROFILE', message: 'Некорректный ответ сервиса аккаунтов.' } } } };
  }
  return { tier, profile: data, token };
}

function countRequestImages(messages) {
  return (Array.isArray(messages) ? messages : []).reduce((total, message) => {
    if (!message || !Array.isArray(message.content)) return total;
    return total + message.content.filter((part) => part && part.type === 'image_url').length;
  }, 0);
}

function gatewayRequestMetadata(payload) {
  const reasoningLevel = normalizeReasoningLevel(payload.reasoningLevel);
  const legacyDeepThink = payload.deep_thinking === true
    || payload.thinking === 'enabled'
    || Boolean(payload.thinking && typeof payload.thinking === 'object' && payload.thinking.type === 'enabled')
    || ['think', 'deepthink', 'quasar-deepthink'].includes(payload.model);
  const coder = payload.coder === true
    || payload.selectedModel === 'coder'
    || ['coder', 'quasar-coder'].includes(payload.model);
  const metadata = {
    mode: reasoningLevel === 'diamond' || (!reasoningLevel && legacyDeepThink) ? 'think' : 'quick',
    model: coder ? 'coder' : 'v1',
    uploads: countRequestImages(payload.messages)
  };
  if (reasoningLevel) metadata.reasoningLevel = reasoningLevel;
  return metadata;
}

async function consumeGatewayAccess(request, env, payload) {
  const token = getBearerToken(request);
  if (!token) return { tier: ACTIVE_TIER, profile: null, token: '' };
  const gatewayKey = String(env.GATEWAY_API_KEY || '').trim();
  if (!gatewayKey) {
    return { error: { status: 503, body: { error: { code: 'GATEWAY_NOT_CONFIGURED', message: 'Сервис лимитов не настроен.' } } } };
  }
  const endpoint = gatewayEndpoint(env, 'GATEWAY_CONSUME_URL', 'https://myquasar.ru/api/user/consume');
  let result;
  try {
    result = await fetchGatewayJson(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${token}`,
        'X-Gateway-Key': gatewayKey
      },
      body: JSON.stringify(gatewayRequestMetadata(payload))
    });
  } catch (error) {
    return { error: { status: 502, body: { error: { code: 'GATEWAY_UNAVAILABLE', message: 'Не удалось проверить лимиты.' } } } };
  }
  const { response, data } = result;
  if (!response.ok) {
    return { error: { status: response.status, body: data || { error: 'Gateway limit check failed' } } };
  }
  const tier = gatewayTier(data);
  if (!tier) {
    return { error: { status: 502, body: { error: { code: 'GATEWAY_INVALID_PROFILE', message: 'Некорректный ответ сервиса лимитов.' } } } };
  }
  return { tier, profile: data, token };
}

async function settleGatewayUsage(access, env, details) {
  if (!access || !access.token || access.tier !== 'free') return;
  const gatewayKey = String(env.GATEWAY_API_KEY || '').trim();
  if (!gatewayKey) return;
  const endpoint = gatewayEndpoint(env, 'GATEWAY_CONSUME_URL', 'https://myquasar.ru/api/user/consume');
  try {
    await fetchGatewayJson(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${access.token}`,
        'X-Gateway-Key': gatewayKey
      },
      body: JSON.stringify({ settle: true, ...details })
    });
  } catch (error) {}
}

function messageContentText(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (!part) return '';
        if (part.type === 'text') return String(part.text || '');
        if (part.type === 'image_url') return IMAGE_PLACEHOLDER;
        return '';
      })
      .filter(Boolean)
      .join('\n');
  }
  if (content === null || content === undefined) return '';
  return String(content);
}

function estimateWorkerMessagesTokens(messages) {
  let imageTokens = 0;
  const normalized = messages.map((message) => ({
    role: message.role,
    content: Array.isArray(message.content)
      ? message.content.map((part) => {
          if (part && part.type === 'image_url') {
            imageTokens += 85;
            return { type: 'image_url' };
          }
          return part;
        })
      : message.content
  }));
  return Math.ceil(JSON.stringify(normalized).length / 3.2) + imageTokens;
}

function getRequestUsageCharacters(messages) {
  return (Array.isArray(messages) ? messages : []).reduce((total, message) => (
    total + messageContentText(message && message.content).length
  ), 0);
}

function getResponseUsageCharacters(payload) {
  if (!payload || typeof payload !== 'object') return 0;
  const choices = Array.isArray(payload.choices) ? payload.choices : [];
  let characters = 0;
  const collectContainer = (container) => {
    if (!container || typeof container !== 'object') return;
    for (const field of ['content', 'text']) {
      const value = container[field];
      if (typeof value === 'string') characters += value.length;
      else if (Array.isArray(value)) characters += messageContentText(value).length;
    }
    for (const field of REASONING_FIELDS) {
      characters += extractReasoningText(container[field]).length;
    }
  };
  choices.forEach((choice) => {
    const delta = choice && (choice.delta || choice.message);
    if (delta && typeof delta === 'object') collectContainer(delta);
    else if (choice && typeof choice === 'object') collectContainer(choice);
  });
  if (!choices.length) {
    if (payload.delta && typeof payload.delta === 'object') collectContainer(payload.delta);
    collectContainer(payload);
  } else {
    for (const field of REASONING_FIELDS) {
      characters += extractReasoningText(payload[field]).length;
    }
    if (characters === 0) collectContainer(payload);
  }
  return characters;
}

function estimateUsageFromCharacters(inputCharacters, outputCharacters) {
  const promptTokens = Math.ceil(Math.max(0, Number(inputCharacters) || 0) / USAGE_FALLBACK_CHARACTERS_PER_TOKEN);
  const completionTokens = Math.ceil(Math.max(0, Number(outputCharacters) || 0) / USAGE_FALLBACK_CHARACTERS_PER_TOKEN);
  return {
    prompt_tokens: promptTokens,
    completion_tokens: completionTokens,
    total_tokens: promptTokens + completionTokens
  };
}

function estimateResponseUsage(requestPayload, responsePayload) {
  return estimateUsageFromCharacters(
    getRequestUsageCharacters(requestPayload && requestPayload.messages),
    getResponseUsageCharacters(responsePayload)
  );
}

function extractCurrentVision(messages) {
  const currentUser = [...messages].reverse().find((message) => message && message.role === 'user');
  if (!currentUser || !Array.isArray(currentUser.content)) return null;
  const images = currentUser.content.filter((part) => part && part.type === 'image_url' && part.image_url && part.image_url.url);
  if (!images.length) return null;
  const text = currentUser.content
    .filter((part) => part && part.type === 'text')
    .map((part) => String(part.text || ''))
    .filter(Boolean)
    .join('\n')
    .trim() || 'Опиши это изображение';
  return { images, text };
}

function filterThirdPartyAiBrands(value) {
  return String(value ?? '')
    .replace(thirdPartyAiBrandRe, (match, prefix) => `${prefix}Quasar AI`)
    .replace(quasarAiModelSuffixRe, '$1');
}

function sanitizeUpstreamErrorText(value) {
  const stripped = String(value ?? '')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/g, '')
    .replace(/\bkd_[a-z0-9_-]+/gi, '');
  return filterThirdPartyAiBrands(stripped).replace(/\s{2,}/g, ' ').trim();
}

async function captureUpstreamFailure(response, timeoutMs = UPSTREAM_ERROR_BODY_TIMEOUT_MS) {
  let timeoutId = null;
  let timedOut = false;
  const textPromise = response.text().catch(() => '');
  const rawText = await Promise.race([
    textPromise,
    new Promise((resolve) => {
      timeoutId = setTimeout(() => {
        timedOut = true;
        resolve('');
      }, timeoutMs);
    })
  ]).finally(() => {
    if (timeoutId) clearTimeout(timeoutId);
  });
  if (timedOut && response.body) await response.body.cancel().catch(() => {});
  const raw = String(rawText || '').slice(0, 20000);
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  let reason = raw.trim();
  if (contentType.includes('text/html')) {
    reason = stripHtmlToText(raw);
  } else if (raw) {
    try {
      const data = JSON.parse(raw);
      const upstreamError = data && data.error;
      reason = typeof upstreamError === 'string'
        ? upstreamError
        : upstreamError && typeof upstreamError.message === 'string'
          ? upstreamError.message
          : data && typeof data.message === 'string'
            ? data.message
            : data && typeof data.detail === 'string'
              ? data.detail
              : raw;
    } catch (error) {}
  }
  return {
    status: response.status,
    message: sanitizeUpstreamErrorText(reason || response.statusText || 'AI service request failed').slice(0, 600),
    retryAfter: response.headers.get('retry-after'),
    html: isHtmlUpstreamResponse(response)
  };
}

const REASONING_FIELDS = ['reasoning_content', 'reasoning', 'thought', 'thinking', 'reasoningText'];

function createReasoningState() {
  return { insideThink: false, pending: '' };
}

function createReasoningStates() {
  return { root: createReasoningState(), choices: new Map() };
}

function partialTagSuffix(text, tag) {
  const maximum = Math.min(tag.length - 1, text.length);
  for (let length = maximum; length > 0; length -= 1) {
    if (tag.startsWith(text.slice(-length))) return length;
  }
  return 0;
}

function splitThinkContent(text, state) {
  const input = state.pending + String(text || '');
  state.pending = '';
  let content = '';
  let reasoning = '';
  let cursor = 0;
  while (cursor < input.length) {
    if (!state.insideThink) {
      const start = input.indexOf('<think>', cursor);
      if (start < 0) {
        const remainder = input.slice(cursor);
        const keep = partialTagSuffix(remainder, '<think>');
        const end = remainder.length - keep;
        content += remainder.slice(0, end);
        state.pending = remainder.slice(end);
        cursor = input.length;
      } else {
        content += input.slice(cursor, start);
        state.insideThink = true;
        cursor = start + '<think>'.length;
      }
    } else {
      const end = input.indexOf('</think>', cursor);
      if (end < 0) {
        const remainder = input.slice(cursor);
        const keep = partialTagSuffix(remainder, '</think>');
        const count = remainder.length - keep;
        reasoning += remainder.slice(0, count);
        state.pending = remainder.slice(count);
        cursor = input.length;
      } else {
        reasoning += input.slice(cursor, end);
        state.insideThink = false;
        cursor = end + '</think>'.length;
      }
    }
  }
  return { content, reasoning };
}

function mergeReasoning(existing, addition) {
  const left = String(existing || '');
  const right = String(addition || '');
  if (!left) return right;
  if (!right) return left;
  if (left === right || left.endsWith(right) || right.endsWith(left)) {
    return left.length >= right.length ? left : right;
  }
  return left + right;
}

function extractReasoningText(value) {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(extractReasoningText).filter(Boolean).join('');
  if (value && typeof value === 'object') {
    return ['text', 'content', 'reasoning', 'reasoning_content', 'thought', 'thinking', 'reasoningText']
      .map((field) => extractReasoningText(value[field]))
      .filter(Boolean)
      .join('');
  }
  return '';
}

function takeReasoningFields(container, allowReasoning) {
  let reasoning = '';
  for (const field of REASONING_FIELDS) {
    const text = extractReasoningText(container[field]);
    if (text) reasoning = mergeReasoning(reasoning, text);
    delete container[field];
  }
  return allowReasoning ? reasoning : '';
}

function normalizeReasoningContainer(container, allowReasoning, state) {
  if (!container || typeof container !== 'object') return;
  const explicitReasoning = takeReasoningFields(container, allowReasoning);
  let tagReasoning = '';
  if (typeof container.content === 'string') {
    const split = splitThinkContent(container.content, state);
    container.content = split.content;
    tagReasoning = split.reasoning;
  } else if (typeof container.text === 'string') {
    const split = splitThinkContent(container.text, state);
    container.text = split.content;
    tagReasoning = split.reasoning;
  }
  const reasoning = allowReasoning ? mergeReasoning(explicitReasoning, tagReasoning) : '';
  if (reasoning) container.reasoning_content = reasoning;
}

function normalizeReasoningPayload(payload, allowReasoning, states = createReasoningStates()) {
  if (!payload || typeof payload !== 'object') return payload;
  const rootReasoning = takeReasoningFields(payload, allowReasoning);
  if (rootReasoning) payload.reasoning_content = rootReasoning;
  if (payload.delta && typeof payload.delta === 'object') {
    normalizeReasoningContainer(payload.delta, allowReasoning, states.root);
  }
  if (Array.isArray(payload.choices)) {
    payload.choices.forEach((choice, index) => {
      if (!choice || typeof choice !== 'object') return;
      if (!states.choices.has(index)) states.choices.set(index, createReasoningState());
      const state = states.choices.get(index);
      if (choice.delta && typeof choice.delta === 'object') {
        normalizeReasoningContainer(choice.delta, allowReasoning, state);
      } else if (choice.message && typeof choice.message === 'object') {
        normalizeReasoningContainer(choice.message, allowReasoning, state);
        choice.delta = choice.message;
        delete choice.message;
      } else if (typeof choice.text === 'string') {
        normalizeReasoningContainer(choice, allowReasoning, state);
      }
    });
  }
  return payload;
}

function flushReasoningPayloads(states, allowReasoning) {
  const payloads = [];
  const flushState = (state, createPayload) => {
    if (!state.pending) {
      state.insideThink = false;
      return;
    }
    const pending = state.pending;
    state.pending = '';
    if (['<think>', '</think>'].some((tag) => tag.startsWith(pending))) {
      state.insideThink = false;
      return;
    }
    const delta = {};
    if (state.insideThink) {
      if (allowReasoning && pending) delta.reasoning_content = pending;
    } else if (pending) {
      delta.content = pending;
    }
    state.insideThink = false;
    if (Object.keys(delta).length) payloads.push(createPayload(delta));
  };
  flushState(states.root, (delta) => ({ delta }));
  for (const [index, state] of states.choices) {
    flushState(state, (delta) => ({ choices: [{ index, delta }] }));
  }
  return payloads;
}

const PROVIDER_METADATA_FIELDS = new Set([
  'billing', 'policy_url', 'route_context', 'system_fingerprint',
  'estimated_route_context_tokens', 'context_value_is_estimate',
  'estimated_user_tokens', 'user_value_is_estimate'
]);

function stripProviderMetadata(target) {
  if (!target || typeof target !== 'object') return;
  for (const [field, value] of Object.entries(target)) {
    const lower = field.toLowerCase();
    if (PROVIDER_METADATA_FIELDS.has(lower) || lower.includes('provider') || lower.endsWith('_billing')) {
      delete target[field];
      continue;
    }
    if (value && typeof value === 'object') stripProviderMetadata(value);
  }
}

function filterBrandFields(target, allowReasoning = true) {
  if (!target || typeof target !== 'object') return;
  for (const [field, value] of Object.entries(target)) {
    if (!allowReasoning && REASONING_FIELDS.includes(field)) {
      delete target[field];
    } else if (typeof value === 'string') target[field] = filterThirdPartyAiBrands(value).replace(/kd_/gi, '');
    else if (value && typeof value === 'object') filterBrandFields(value, allowReasoning);
  }
}

function filterStreamPayloadBrands(payload, allowReasoning = true) {
  if (!payload || typeof payload !== 'object') return payload;
  stripProviderMetadata(payload);
  if (typeof payload.model === 'string') payload.model = 'Quasar AI';
  if (typeof payload.id === 'string') payload.id = payload.id.replace(/kd_/gi, '');
  filterBrandFields(payload, allowReasoning);
  return payload;
}

function isSseDoneBlock(block) {
  const data = String(block || '').split(/\r\n|\n|\r/)
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).replace(/^ /, ''))
    .join('\n');
  return data.trim() === '[DONE]';
}

function filterSseBlockBrands(block, allowReasoning = true, states = createReasoningStates()) {
  const source = String(block || '');
  const lines = source.split(/\r\n|\n|\r/);
  const dataLines = [];
  const otherLines = [];
  lines.forEach((line) => {
    if (line.startsWith('data:')) dataLines.push(line.slice(5).replace(/^ /, ''));
    else otherLines.push(filterThirdPartyAiBrands(line));
  });
  if (!dataLines.length) return filterThirdPartyAiBrands(source);
  const data = dataLines.join('\n');
  if (data.trim() === '[DONE]') return filterThirdPartyAiBrands(source);
  try {
    const payload = normalizeReasoningPayload(JSON.parse(data), allowReasoning, states);
    const filtered = filterThirdPartyAiBrands(JSON.stringify(filterStreamPayloadBrands(payload, allowReasoning)));
    return [...otherLines, `data: ${filtered}`].join('\n');
  } catch (error) {
    return filterThirdPartyAiBrands(source);
  }
}

function findSseBoundary(buffer) {
  const match = /\r?\n\r?\n|\r\r/.exec(buffer);
  return match ? { index: match.index, length: match[0].length } : null;
}

function createBrandFilterTransform(onComplete, allowReasoning = true, states = createReasoningStates()) {
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buffer = '';
  const enqueueFlush = (controller) => {
    for (const payload of flushReasoningPayloads(states, allowReasoning)) {
      const filtered = filterThirdPartyAiBrands(JSON.stringify(filterStreamPayloadBrands(payload, allowReasoning)));
      controller.enqueue(encoder.encode(`data: ${filtered}\n\n`));
    }
  };
  const drain = (controller, flush = false) => {
    while (true) {
      const boundary = findSseBoundary(buffer);
      if (!boundary) break;
      const block = buffer.slice(0, boundary.index);
      const separator = buffer.slice(boundary.index, boundary.index + boundary.length);
      buffer = buffer.slice(boundary.index + boundary.length);
      if (isSseDoneBlock(block)) enqueueFlush(controller);
      controller.enqueue(encoder.encode(`${filterSseBlockBrands(block, allowReasoning, states)}${separator}`));
    }
    if (flush && buffer) {
      const remaining = buffer;
      buffer = '';
      if (isSseDoneBlock(remaining)) enqueueFlush(controller);
      controller.enqueue(encoder.encode(filterSseBlockBrands(remaining, allowReasoning, states)));
    }
  };
  return new TransformStream({
    transform(chunk, controller) {
      buffer += decoder.decode(chunk, { stream: true });
      drain(controller);
    },
    flush(controller) {
      buffer += decoder.decode();
      drain(controller, true);
      enqueueFlush(controller);
      if (onComplete) onComplete();
    },
    cancel() {
      if (onComplete) onComplete();
    }
  });
}

function capDynamicContextMessage(content, limits) {
  const text = messageContentText(content);
  const markerIndex = text.indexOf(DYNAMIC_CONTEXT_MARKER);
  const body = markerIndex >= 0 ? text.slice(markerIndex + DYNAMIC_CONTEXT_MARKER.length) : text;
  return { role: 'system', content: `${DYNAMIC_CONTEXT_MARKER}\n${body.slice(0, limits.dynamicContextCharacters)}` };
}

function capSourceContextMessage(content, limits, maximumCharacters = limits.sourceContextCharacters) {
  const budget = Math.max(0, sourceContextBudget(limits, maximumCharacters) - SOURCE_CONTEXT_MARKER.length - 1);
  if (!budget) return null;
  const text = messageContentText(content);
  const markerIndex = text.indexOf(SOURCE_CONTEXT_MARKER);
  const body = markerIndex >= 0 ? text.slice(markerIndex + SOURCE_CONTEXT_MARKER.length) : text;
  return { role: 'system', content: `${SOURCE_CONTEXT_MARKER}\n${compressSiteReaderText(body, budget)}` };
}

function capUserMessageContent(content, limits) {
  return content.slice(0, limits.userMessageCharacters);
}

const CONTEXT_VERBATIM_TOKEN_WINDOW = 4000;
const CONTEXT_COMPRESSION_RATIO = 8;
const CONTEXT_COMPRESSION_MIN_CHARACTERS = 80;
const CONTEXT_UNINFORMATIVE_PHRASES = new Set([
  'ок', 'окей', 'хорошо', 'хорош', 'давай', 'продолжай', 'продолжение',
  'понял', 'поняла', 'понятно', 'ага', 'угу', 'да', 'нет', 'спасибо',
  'благодарю', 'пожалуйста', 'сделай', 'сделано', 'сделай как сказано',
  'все понял', 'всё понял', 'все поняла', 'всё поняла', 'норм', 'нормально',
  'ничего', 'неважно', 'не важно', 'не надо', 'не нужно', 'оставь',
  'оставь как есть', 'лучше так', 'так лучше', 'ok', 'okay', 'sure', 'yes',
  'no', 'yep', 'yeah', 'thanks', 'thank you', 'continue', 'go on',
  'understood', 'done', 'fine', 'alright', 'nice', 'great', 'good',
  'no problem', 'never mind'
]);

function estimateTokens(text) {
  const value = text === undefined || text === null ? '' : String(text);
  return Math.ceil(value.length / 3.5);
}

function cloneContextValue(value) {
  if (Array.isArray(value)) return value.map(cloneContextValue);
  if (value && typeof value === 'object') {
    const copy = {};
    Object.keys(value).forEach((key) => {
      copy[key] = cloneContextValue(value[key]);
    });
    return copy;
  }
  return value;
}

function contextMessageText(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.map((part) => {
      if (typeof part === 'string') return part;
      if (!part || typeof part !== 'object') return '';
      if (part.type === 'image_url') return '[Пользователь прикреплял фото]';
      if (part.type === 'file' || part.type === 'attachment') {
        return part.name ? `[Прикреплён файл: ${part.name}]` : '[Прикреплён файл]';
      }
      return typeof part.text === 'string' ? part.text : '';
    }).filter(Boolean).join('\n');
  }
  return content === undefined || content === null ? '' : String(content);
}

function cloneContextMessage(message) {
  return { role: message.role, content: cloneContextValue(message.content) };
}

function stripContextAttachments(message) {
  const copy = cloneContextMessage(message);
  if (Array.isArray(copy.content)) {
    const parts = copy.content.filter((part) => {
      if (typeof part === 'string') return true;
      if (!part || typeof part !== 'object') return false;
      return part.type === 'text' || (!part.type && typeof part.text === 'string');
    });
    copy.content = parts.length ? parts : '';
  }
  return copy;
}

function isUninformativeContextMessage(text) {
  const normalized = String(text || '')
    .toLowerCase()
    .replace(/[.!?,;:'"«»…()\[\]{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized) return true;
  if (normalized.length > 50) return false;
  if (CONTEXT_UNINFORMATIVE_PHRASES.has(normalized)) return true;
  return /^(?:ок|окей|ага|угу|да|нет|норм|хорошо|давай|продолжай|спасибо|понял|поняла|сделай)(?:\s+(?:ок|окей|ага|угу|да|нет|норм|хорошо|давай|продолжай|спасибо|понял|поняла|сделай))*$/i.test(normalized);
}

function replaceContextCodeBlocks(text) {
  const marker = (rawLanguage, code) => {
    const language = String(rawLanguage || '').trim().split(/\s+/)[0] || 'text';
    const normalizedCode = String(code || '').replace(/\r\n/g, '\n').replace(/\n$/, '');
    const lines = normalizedCode ? normalizedCode.split('\n').length : 0;
    return `[Написан код: ${language}, ~${lines} строк]`;
  };
  return String(text || '')
    .replace(/```([^\n`]*)\r?\n([\s\S]*?)```/g, (_, language, code) => marker(language, code))
    .replace(/```([^`\n]*)```/g, (_, language, code) => marker(language, code));
}

function isImportantContextLine(line) {
  const trimmed = String(line || '').trim();
  if (!trimmed) return false;
  if (/^\[Написан код:/.test(trimmed)) return true;
  if (/^#{1,6}\s+/.test(trimmed)) return true;
  if (/^(?:[-*]|\d+[.)])\s+/.test(trimmed)) return true;
  return /правил|требован|обязател|обяз|нельзя|нужн|должн|важн|ключев|всегда|план|шаг|step|todo|task|rule|requirement|required|important|must|always|never/i.test(trimmed);
}

function shortenContextText(text, targetLength) {
  const original = String(text || '').trim();
  const target = Math.max(0, Math.floor(targetLength));
  if (original.length <= target) return original;
  if (!target) return '';
  const separator = '\n… ';
  const available = Math.max(1, target - separator.length);
  const headLength = Math.max(1, Math.floor(available * 0.6));
  const tailLength = Math.max(1, available - headLength);
  return `${original.slice(0, headLength).trimEnd()}${separator}${original.slice(-tailLength).trimStart()}`.slice(0, target);
}

function compressSiteReaderText(text, maximumCharacters) {
  const original = String(text || '');
  const maximum = Math.max(0, Math.floor(maximumCharacters));
  if (original.length <= maximum) return original;
  if (!maximum) return '';
  return shortenContextText(original, maximum);
}

function sourceContextBudget(limits, maximumCharacters = Number.POSITIVE_INFINITY) {
  return Math.max(0, Math.min(limits.sourceContextCharacters, SITE_READER_MAX_CHARACTERS, maximumCharacters));
}

function compressOldMessage(message) {
  if (!message || !['user', 'assistant'].includes(message.role)) return null;
  const stripped = stripContextAttachments(message);
  const text = contextMessageText(stripped.content).trim();
  if (!text || isUninformativeContextMessage(text)) return null;
  const withCodeMarkers = replaceContextCodeBlocks(text);
  const importantLines = [];
  const descriptiveLines = [];
  withCodeMarkers.split('\n').forEach((line) => {
    if (isImportantContextLine(line)) importantLines.push(line.trim());
    else descriptiveLines.push(line);
  });
  const targetLength = Math.max(
    CONTEXT_COMPRESSION_MIN_CHARACTERS,
    Math.floor(text.length / CONTEXT_COMPRESSION_RATIO)
  );
  const importantText = importantLines.join('\n').trim();
  const descriptiveText = shortenContextText(descriptiveLines.join('\n'), targetLength);
  const content = [importantText, descriptiveText].filter(Boolean).join('\n').trim();
  return content ? { role: message.role, content } : null;
}

function getContextVerbatimCount(messages) {
  const dialogue = (Array.isArray(messages) ? messages : []).filter((message) => message && message.role !== 'system');
  let tokens = 0;
  let count = 0;
  for (let index = dialogue.length - 1; index >= 0; index -= 1) {
    tokens += estimateTokens(contextMessageText(dialogue[index].content));
    count += 1;
    if (tokens >= CONTEXT_VERBATIM_TOKEN_WINDOW) break;
  }
  return count;
}

function compressMessagesForModel(messages) {
  if (!Array.isArray(messages)) return [];
  const cloned = messages
    .filter((message) => message && ['system', 'user', 'assistant'].includes(message.role))
    .map(cloneContextMessage);
  const dialogueIndices = [];
  cloned.forEach((message, index) => {
    if (message.role !== 'system') dialogueIndices.push(index);
  });
  if (!dialogueIndices.length) return cloned;
  const verbatimCount = getContextVerbatimCount(dialogueIndices.map((index) => cloned[index]));
  const verbatimIndices = new Set(dialogueIndices.slice(-verbatimCount));
  const lastDialogueIndex = dialogueIndices[dialogueIndices.length - 1];
  const result = [];
  cloned.forEach((message, index) => {
    if (message.role === 'system') {
      result.push(message);
      return;
    }
    if (index === lastDialogueIndex) {
      result.push(message);
      return;
    }
    if (verbatimIndices.has(index)) {
      const stripped = stripContextAttachments(message);
      if (contextMessageText(stripped.content).trim()) result.push(stripped);
      return;
    }
    const compressed = compressOldMessage(message);
    if (compressed) result.push(compressed);
  });
  return result;
}

function trimMessages(messages, limits, skipCompression = false) {
  const normalized = messages
    .filter((message) => message && ['system', 'user', 'assistant'].includes(message.role))
    .map((message) => ({
      role: message.role,
      content: message.role === 'system' ? messageContentText(message.content) : cloneContextValue(message.content)
    }));
  if (!normalized.length) return null;
  const systemIndex = normalized.findIndex((message) => message.role === 'system');
  const systemMessage = systemIndex >= 0
    ? normalized[systemIndex]
    : { role: 'system', content: 'You are Quasar, a Russian AI assistant.' };
  const dynamicSource = normalized.find((message, index) => index !== systemIndex && message.role === 'system' && message.content.includes(DYNAMIC_CONTEXT_MARKER));
  const sourceSource = normalized.find((message, index) => index !== systemIndex && message.role === 'system' && message.content.includes(SOURCE_CONTEXT_MARKER));
  const remaining = normalized.filter((message, index) => index !== systemIndex && message !== dynamicSource && message !== sourceSource && message.role !== 'system');
  if (!remaining.length) return null;
  const compressedRemaining = skipCompression
    ? remaining.map(cloneContextMessage)
    : compressMessagesForModel(remaining);
  if (!compressedRemaining.length) return null;
  const verbatimCount = skipCompression ? 1 : getContextVerbatimCount(remaining);
  const protectedCore = compressedRemaining.slice(-Math.max(1, verbatimCount));
  const history = compressedRemaining.slice(0, Math.max(0, compressedRemaining.length - protectedCore.length));
  const lastMessage = compressedRemaining[compressedRemaining.length - 1];
  const lastUserMessage = [...compressedRemaining].reverse().find((message) => message.role === 'user') || null;
  const firstUserMessage = compressedRemaining.find((message) => message.role === 'user') || null;
  let sourceMessage = sourceSource ? capSourceContextMessage(sourceSource.content, limits) : null;
  const systemSourceIndex = systemMessage.content.indexOf(SOURCE_CONTEXT_MARKER);
  if (systemSourceIndex >= 0) {
    const source = systemMessage.content.slice(systemSourceIndex);
    systemMessage.content = systemMessage.content.slice(0, systemSourceIndex);
    sourceMessage = capSourceContextMessage(sourceMessage ? `${sourceMessage.content}\n${source}` : source, limits);
  }
  const currentUserCharacters = lastUserMessage ? messageContentText(lastUserMessage.content).length : 0;
  const sourceAllowance = sourceContextBudget(limits, MESSAGE_INPUT_CHARACTERS - currentUserCharacters);
  sourceMessage = sourceMessage ? capSourceContextMessage(sourceMessage.content, limits, sourceAllowance) : null;
  let dynamicMessage = dynamicSource ? capDynamicContextMessage(dynamicSource.content, limits) : null;
  const systemDynamicIndex = systemMessage.content.indexOf(DYNAMIC_CONTEXT_MARKER);
  if (systemDynamicIndex >= 0) {
    const dynamic = systemMessage.content.slice(systemDynamicIndex);
    systemMessage.content = systemMessage.content.slice(0, systemDynamicIndex).slice(0, limits.systemPromptCharacters);
    dynamicMessage = capDynamicContextMessage(dynamicMessage ? `${dynamicMessage.content}\n${dynamic}` : dynamic, limits);
  } else {
    systemMessage.content = systemMessage.content.slice(0, limits.systemPromptCharacters);
  }
  const result = [systemMessage, ...history, ...protectedCore];
  if (sourceMessage) result.push(sourceMessage);
  if (dynamicMessage) result.push(dynamicMessage);
  while (result.length > limits.maxMessages) {
    const removableIndex = result.findIndex((message, index) => index > 0
      && message !== firstUserMessage
      && message !== lastMessage
      && message !== sourceMessage
      && message !== dynamicMessage);
    if (removableIndex < 0) break;
    result.splice(removableIndex, 1);
  }
  const tokenSize = () => estimateWorkerMessagesTokens(result);
  const contextTokens = Number(limits.contextTokens) || Math.ceil(limits.contextCharacters / 3.2);
  const protectedMessages = 1 + protectedCore.length + (sourceMessage ? 1 : 0) + (dynamicMessage ? 1 : 0);
  while (result.length > protectedMessages && tokenSize() > contextTokens) {
    const removableIndex = result.findIndex((message, index) => index > 0
      && message !== firstUserMessage
      && !protectedCore.includes(message)
      && message !== sourceMessage
      && message !== dynamicMessage);
    if (removableIndex < 0) break;
    result.splice(removableIndex, 1);
  }
  const trimUnprotected = (message, minimum = 0) => {
    if (!message || protectedCore.includes(message) || tokenSize() <= contextTokens) return;
    const excessCharacters = Math.ceil((tokenSize() - contextTokens) * 3.2) + 1;
    message.content = message.content.slice(0, Math.max(minimum, message.content.length - excessCharacters));
  };
  trimUnprotected(sourceMessage, SOURCE_CONTEXT_MARKER.length + 1);
  trimUnprotected(dynamicMessage, DYNAMIC_CONTEXT_MARKER.length + 1);
  trimUnprotected(systemMessage);
  if (tokenSize() > contextTokens) return null;
  return result;
}

function isEnglishSystemPrompt(content) {
  return /You are Quasar AI|Quasar AI — a friendly guy|Only Quasar AI/i.test(String(content || ''));
}

function buildServerSystemPrompt(payload) {
  const language = payload.language === 'en' ? 'en' : 'ru';
  const coder = payload.coder === true
    || payload.selectedModel === 'coder'
    || ['coder', 'quasar-coder'].includes(payload.model);
  const base = language === 'en'
    ? (coder ? SERVER_SYSTEM_PROMPT_CODER_EN : SERVER_SYSTEM_PROMPT_EN)
    : (coder ? SERVER_SYSTEM_PROMPT_CODER_RU : SERVER_SYSTEM_PROMPT_RU);
  const parts = [base];
  const style = RESPONSE_STYLE_INSTRUCTIONS[payload.responseStyle];
  if (style) parts.push(language === 'en' ? style.en : style.ru);
  parts.push(language === 'en' ? DETAILED_RESPONSE_RULE_EN : DETAILED_RESPONSE_RULE_RU);
  if (payload.titleInstruction === true) {
    parts.push(language === 'en' ? CHAT_TITLE_INSTRUCTION_EN : CHAT_TITLE_INSTRUCTION_RU);
  }
  return parts.join('\n\n');
}

function injectServerSystemPrompt(payload) {
  if (!Array.isArray(payload.messages)) return;
  const content = buildServerSystemPrompt(payload);
  const index = payload.messages.findIndex((message) => {
    if (!message || message.role !== 'system') return false;
    const text = messageContentText(message.content);
    return !text.includes(DYNAMIC_CONTEXT_MARKER) && !text.includes(SOURCE_CONTEXT_MARKER);
  });
  if (index >= 0) payload.messages[index] = { role: 'system', content };
  else payload.messages.unshift({ role: 'system', content });
}

function ensureCoderDiffRule(payload) {
  if (!Array.isArray(payload.messages)) return;
  const systemMessage = payload.messages.find((message) => message && message.role === 'system');
  if (!systemMessage || typeof systemMessage.content !== 'string') return;
  const rule = isEnglishSystemPrompt(systemMessage.content) ? CODER_DIFF_RULE_EN : CODER_DIFF_RULE_RU;
  if (systemMessage.content.includes(rule)) return;
  systemMessage.content = `${systemMessage.content}\n\n${rule}`.trim();
}

function ensureReasoningLevelInstruction(payload, reasoningLevel) {
  const config = REASONING_LEVEL_CONFIG[reasoningLevel];
  if (!config || !Array.isArray(payload.messages)) return;
  const systemMessage = payload.messages.find((message) => message && message.role === 'system');
  const english = isEnglishSystemPrompt(systemMessage && systemMessage.content);
  const instruction = english ? config.en : config.ru;
  if (systemMessage && typeof systemMessage.content === 'string') {
    if (!systemMessage.content.includes(instruction)) {
      systemMessage.content = `${systemMessage.content}\n\n${instruction}`.trim();
    }
    return;
  }
  payload.messages.unshift({ role: 'system', content: instruction });
}

function sanitizeAssistantMessageBrands(message) {
  if (!message || message.role !== 'assistant') return;
  if (typeof message.content === 'string') {
    message.content = filterThirdPartyAiBrands(message.content);
  } else if (Array.isArray(message.content)) {
    for (const part of message.content) {
      if (part && part.type === 'text' && typeof part.text === 'string') {
        part.text = filterThirdPartyAiBrands(part.text);
      }
    }
  }
  for (const field of REASONING_FIELDS) {
    if (typeof message[field] === 'string') message[field] = filterThirdPartyAiBrands(message[field]);
  }
}

function ensureModelPrivacyInstruction(payload) {
  if (!Array.isArray(payload.messages)) return;
  for (const message of payload.messages) sanitizeAssistantMessageBrands(message);
  const systemMessage = payload.messages.find((message) => message && message.role === 'system');
  const english = isEnglishSystemPrompt(systemMessage && systemMessage.content);
  const instruction = english ? MODEL_PRIVACY_RULE_EN : MODEL_PRIVACY_RULE_RU;
  if (systemMessage && typeof systemMessage.content === 'string') {
    if (!systemMessage.content.includes(instruction)) {
      systemMessage.content = `${instruction}\n\n${systemMessage.content}`.trim();
    }
    return;
  }
  payload.messages.unshift({ role: 'system', content: instruction });
}

function applyTierLimits(payload, limits, clientMode = payload.model) {
  const reasoningLevel = normalizeReasoningLevel(payload.reasoningLevel);
  const hasReasoningLevel = reasoningLevel !== null;
  const isLegacyDeepThinkRequest = payload.deep_thinking === true
    || payload.thinking === 'enabled'
    || Boolean(payload.thinking && typeof payload.thinking === 'object' && payload.thinking.type === 'enabled')
    || ['think', 'deepthink', 'quasar-deepthink'].includes(clientMode);
  const reasoningEnabled = hasReasoningLevel ? reasoningLevel !== 'off' : isLegacyDeepThinkRequest;
  const isDeepThinkRequest = hasReasoningLevel ? reasoningLevel === 'diamond' : isLegacyDeepThinkRequest;
  const isCoderRequest = payload.coder === true
    || payload.selectedModel === 'coder'
    || ['coder', 'quasar-coder'].includes(clientMode)
    || String(payload.messages[0] && payload.messages[0].content || '').includes('Quasar Coder');
  if (isCoderRequest) ensureCoderDiffRule(payload);
  if (hasReasoningLevel) ensureReasoningLevelInstruction(payload, reasoningLevel);
  const modelChain = isDeepThinkRequest
    ? THINK_MODEL_CHAIN
    : isCoderRequest
      ? CODER_MODEL_CHAIN
      : CHAT_MODEL_CHAIN;
  payload.model = modelChain[0];
  const tokenLimit = hasReasoningLevel
    ? limits.maxTokens || NORMAL_MAX_TOKENS
    : isDeepThinkRequest
      ? limits.deepThinkMaxTokens || DEEP_THINK_MAX_TOKENS
      : limits.maxTokens || NORMAL_MAX_TOKENS;
  payload.max_tokens = tokenLimit;
  payload.thinking = { type: reasoningEnabled ? 'enabled' : 'disabled' };
  payload.stream_options = { include_usage: true };
  delete payload.coder;
  delete payload.selectedModel;
  delete payload.deep_thinking;
  delete payload.tier;
  delete payload.reasoningLevel;
  delete payload.max_completion_tokens;
  delete payload.repetition_penalty;
  delete payload.max_output_tokens;
  delete payload.reasoning_max_tokens;
  payload.reasoning_effort = hasReasoningLevel
    ? reasoningEnabled ? REASONING_LEVEL_CONFIG[reasoningLevel].effort : 'none'
    : isDeepThinkRequest ? 'high' : 'none';
  return { isDeepThinkRequest, isCoderRequest, modelChain, reasoningLevel, reasoningEnabled };
}

function createUpstreamPayload(payload, { isDeepThinkRequest = false } = {}) {
  const upstream = {};
  for (const field of ALLOWED_FIELDS) {
    if (payload[field] !== undefined) upstream[field] = payload[field];
  }
  upstream.stream = true;
  upstream.stream_options = { include_usage: true };
  if (upstream.temperature !== undefined) {
    const temperature = Number(upstream.temperature);
    upstream.temperature = Number.isFinite(temperature) ? Math.max(0, Math.min(2, temperature)) : 0.65;
  }
  return upstream;
}

// POST принимается на ЛЮБОМ пути (/), /v1/chat/completions, /chat/completions, /api/chat и т.д.,
  // чтобы воркер никогда не отдавал собственный 404 из-за лишнего или недостающего слеша.
export default {
  async fetch(request, env, ctx) {
    const privacyConfigured = configurePrivacyFilters(env);
    const allowedOrigins = getAllowedOrigins(env);
    const strictOriginCheck = String(env.STRICT_ORIGIN_CHECK === undefined ? 'true' : env.STRICT_ORIGIN_CHECK).toLowerCase() !== 'false';
    const corsOrigin = getCorsOrigin(request, allowedOrigins, strictOriginCheck);
    const corsHeaders = {
      'Access-Control-Allow-Origin': corsOrigin,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With, X-Quasar-Account',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin'
    };
    const jsonResponse = (data, status, headers = {}) => {
      let body = data;
      if (body && typeof body === 'object' && body.error !== undefined && status >= 400) {
        const err = body.error;
        const rawMessage = typeof err === 'string' ? err : (err && err.message) || 'Ошибка запроса';
        const code = typeof err === 'object' && err && err.code ? err.code : body.code;
        body = { ...body, error: { message: sanitizeUpstreamErrorText(rawMessage).slice(0, 600), ...(code ? { code } : {}) } };
        if (Array.isArray(body.channels)) {
          body.channels = body.channels.map((channel) => ({ ...channel, message: sanitizeUpstreamErrorText(channel && channel.message).slice(0, 200) }));
        }
      }
      return new Response(JSON.stringify(body), {
        status,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          ...corsHeaders,
          ...headers
        }
      });
    };

    if (request.method === 'OPTIONS') {
      if (!isRequestOriginAllowed(request, allowedOrigins, strictOriginCheck)) {
        return jsonResponse({ error: 'Forbidden origin' }, 403);
      }
      return new Response(null, {
        status: 204,
        headers: corsHeaders
      });
    }

    if (!isRequestOriginAllowed(request, allowedOrigins, strictOriginCheck)) {
      return jsonResponse({ error: 'Forbidden origin' }, 403);
    }

    if (request.method !== 'POST') {
      return jsonResponse({ error: 'Method not allowed' }, 405);
    }

    if (!privacyConfigured) {
      return jsonResponse({ error: 'AI service is not configured' }, 500);
    }

    if (!await consumeRateLimit(request)) {
      return jsonResponse({ error: 'Too many requests', code: 'RATE_LIMITED' }, 429, { 'Retry-After': '60' });
    }

    const rawUpstreamBase = String(env.UPSTREAM_API_URL || '').trim();
    const upstreamApiKey = String(env.QUASAR_UPSTREAM_API_KEY || '').trim();
    const upstreamModel = String(env.QUASAR_UPSTREAM_MODEL || '').trim();
    const contentLength = Number(request.headers.get('content-length'));
    if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BODY_BYTES) {
      return jsonResponse({ error: 'Request body too large' }, 413);
    }

    let payload;
    try {
      const rawBody = await request.text();
      const bodyBytes = new TextEncoder().encode(rawBody).length;
      if (bodyBytes > MAX_REQUEST_BODY_BYTES) {
        return jsonResponse({ error: 'Request body too large' }, 413);
      }
      payload = JSON.parse(rawBody);
    } catch (error) {
      return jsonResponse({ error: 'Invalid JSON body' }, 400);
    }

    const gatewayAction = payload && typeof payload === 'object'
      && ['autoSearch', 'readSite', 'webSearch'].includes(payload.action);
    if (gatewayAction) {
      const gatewayAccess = await resolveGatewayAccess(request, env);
      if (gatewayAccess.error) return jsonResponse(gatewayAccess.error.body, gatewayAccess.error.status);
      const actionLimits = TIER_LIMITS[gatewayAccess.tier] || TIER_LIMITS[ACTIVE_TIER];
      if (payload.action === 'autoSearch') {
        return handleAutoSearch(request, payload, jsonResponse, actionLimits, env);
      }
      if (payload.action === 'readSite') {
        return handleSiteRead(request, payload, jsonResponse, actionLimits, env);
      }
      return handleWebSearch(request, payload, jsonResponse, actionLimits);
    }

    if (!upstreamApiKey || !upstreamModel || !rawUpstreamBase) {
      return jsonResponse({ error: 'AI service is not configured' }, 500);
    }

    if (!payload || typeof payload !== 'object' || !Array.isArray(payload.messages)) {
      return jsonResponse({ error: 'Field "messages" must be an array' }, 400);
    }
    const gatewayAccess = await consumeGatewayAccess(request, env, payload);
    if (gatewayAccess.error) return jsonResponse(gatewayAccess.error.body, gatewayAccess.error.status);
    const clientMode = typeof payload.model === 'string' ? payload.model : '';
    const proRequested = clientMode === CLIENT_MODE_PRO || clientMode === 'quasar-pro';
    const clientVisionRequested = clientMode === CLIENT_MODE_VISION || clientMode === 'quasar-vision';
    const limits = TIER_LIMITS[gatewayAccess.tier] || TIER_LIMITS[ACTIVE_TIER];
    let gatewayInputCharacters = 0;
    const gatewayImageCount = countRequestImages(payload.messages);
    const vision = extractCurrentVision(payload.messages);
    const visionRequested = Boolean(vision) || clientVisionRequested;
    const automaticSource = await maybeAutoSearch(payload.messages, request, env, limits);
    if (automaticSource) payload.messages.push(automaticSource);
    injectServerSystemPrompt(payload);
    payload.messages = trimMessages(payload.messages, limits);
    if (!payload.messages) {
      return jsonResponse({ error: 'Field "messages" must contain a user or assistant message' }, 400);
    }
    ensureModelPrivacyInstruction(payload);
    const tierResult = applyTierLimits(payload, limits, clientMode);
    payload.messages = trimMessages(payload.messages, limits, true);
    if (!payload.messages) {
      return jsonResponse({ error: 'Field "messages" must contain a user or assistant message' }, 400);
    }
    const { isDeepThinkRequest, isCoderRequest, reasoningEnabled: tierReasoningEnabled } = tierResult;
    const reasoningEnabled = vision ? false : tierReasoningEnabled;
    const isReasoningUpstreamRequest = !vision && (tierResult.isDeepThinkRequest || tierReasoningEnabled);
    const isComplexUpstreamRequest = !vision && (tierResult.isDeepThinkRequest || tierResult.isCoderRequest || proRequested);

    if (vision) {
      const currentUserMessage = [...payload.messages].reverse().find((message) => message.role === 'user');
      if (currentUserMessage) {
        currentUserMessage.content = [{ type: 'text', text: vision.text }, ...vision.images];
      }
      payload.model = VISION_MODEL;
      payload.max_tokens = NORMAL_MAX_TOKENS;
      payload.thinking = { type: 'disabled' };
      for (const field of ['reasoning', 'reasoning_content', 'include_reasoning', 'think']) {
        delete payload[field];
      }
    }
    payload.stream = true;
    if (!reasoningEnabled) {
      for (const field of ['reasoning', 'reasoning_content', 'include_reasoning', 'think']) {
        delete payload[field];
      }
    }

    const upstreamPayload = createUpstreamPayload(payload, tierResult);
    gatewayInputCharacters = getRequestUsageCharacters(upstreamPayload.messages);
    let omitStreamOptions = false;
    const primaryChatUrl = buildUpstreamChatUrl(rawUpstreamBase);
    const apiChatUrl = withApiSubdomain(primaryChatUrl);
    const chatUrls = isComplexUpstreamRequest && apiChatUrl && apiChatUrl !== primaryChatUrl
      ? [primaryChatUrl, apiChatUrl]
      : [primaryChatUrl];
    const modelChain = (visionRequested ? VISION_MODEL_CHAIN : tierResult.modelChain)
      .map((model) => model === PRIMARY_MODEL ? upstreamModel : model);
    const encoder = new TextEncoder();
    let activeUpstreamAttempt = null;
    let streamController = null;
    let streamCancelled = false;
    let streamClosed = false;
    let heartbeatTimer = null;
    let activeReader = null;
    let upstream = null;
    let lastFailure = null;
    let lastNetworkError = null;
    let lastSelectedModel = null;
    const reasoningDeadline = isReasoningUpstreamRequest
      ? Date.now() + (tierResult.isDeepThinkRequest ? DIAMOND_REASONING_DEADLINE_MS : REASONING_DEADLINE_MS)
      : null;
    const createReasoningTimeout = () => {
      const error = new Error('UPSTREAM_TIMEOUT');
      error.name = 'AbortError';
      error.code = 'UPSTREAM_TIMEOUT';
      return error;
    };

    const isStreamStopped = () => streamCancelled || streamClosed || request.signal.aborted;
    const stopHeartbeat = () => {
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    };
    const cleanupUpstream = () => {
      const attempt = activeUpstreamAttempt;
      if (!attempt) return;
      if (attempt.timeoutId) clearTimeout(attempt.timeoutId);
      attempt.timeoutId = null;
      const error = new Error('UPSTREAM_CANCELLED');
      error.name = 'AbortError';
      if (attempt.rejectTimeout) attempt.rejectTimeout(error);
      if (!attempt.controller.signal.aborted) attempt.controller.abort(error);
      attempt.removeAbortListener();
      activeUpstreamAttempt = null;
    };
    const startUpstreamAttempt = (timeoutMs) => {
      if (isStreamStopped()) {
        const error = new Error('UPSTREAM_CANCELLED');
        error.name = 'AbortError';
        throw error;
      }
      cleanupUpstream();
      const controller = new AbortController();
      const attempt = {
        controller,
        removeAbortListener: forwardAbortSignal(request.signal, controller),
        timeoutId: null,
        timedOut: false,
        rejectTimeout: null,
        timeoutPromise: null
      };
      attempt.timeoutPromise = new Promise((_, reject) => {
        attempt.rejectTimeout = reject;
      });
      attempt.timeoutPromise.catch(() => {});
      activeUpstreamAttempt = attempt;
      attempt.timeoutId = setTimeout(() => {
        attempt.timedOut = true;
        const error = new Error('UPSTREAM_TIMEOUT');
        error.name = 'AbortError';
        error.code = 'UPSTREAM_TIMEOUT';
        attempt.rejectTimeout(error);
        controller.abort(error);
      }, timeoutMs);
      return attempt;
    };
    const clearAttemptHeaderTimeout = (attempt) => {
      if (activeUpstreamAttempt === attempt && attempt.timeoutId) clearTimeout(attempt.timeoutId);
      if (activeUpstreamAttempt === attempt) attempt.timeoutId = null;
    };
    const getAttemptTimeout = () => {
      const attemptTimeout = isComplexUpstreamRequest
        ? COMPLEX_UPSTREAM_ATTEMPT_TIMEOUT_MS
        : proRequested ? PRO_UPSTREAM_ATTEMPT_TIMEOUT_MS : UPSTREAM_ATTEMPT_TIMEOUT_MS;
      if (isReasoningUpstreamRequest) {
        const remaining = reasoningDeadline - Date.now();
        if (remaining <= 0) throw createReasoningTimeout();
        return Math.min(attemptTimeout, remaining);
      }
      return attemptTimeout;
    };
    const fetchUpstreamAt = (chatUrl, requestBody, signal) => fetch(chatUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Authorization': 'Bearer ' + upstreamApiKey
      },
      body: JSON.stringify(requestBody),
      signal,
      cache: 'no-store',
      keepalive: true
    });
    const rememberFailure = async (response) => {
      const failure = await captureUpstreamFailure(response);
      lastFailure = failure;
      if (response.body) await response.body.cancel().catch(() => {});
    };
    const rememberNetworkFailure = (attempt, error) => {
      lastNetworkError = error;
      lastFailure = attempt.timedOut
        ? {
            status: 504,
            message: 'AI service request timed out',
            code: 'UPSTREAM_TIMEOUT',
            name: 'AbortError',
            retryAfter: null,
            html: false
          }
        : {
            status: 502,
            message: error && error.message ? error.message : 'Network error',
            code: 'UPSTREAM_UNAVAILABLE',
            name: error && error.name ? error.name : 'TypeError',
            retryAfter: null,
            html: false
          };
    };
    const fetchAttempt = async (chatUrl, model, requestPayload = upstreamPayload) => {
      const attempt = startUpstreamAttempt(getAttemptTimeout());
      const attemptPayload = { ...requestPayload, model };
      if (omitStreamOptions) delete attemptPayload.stream_options;
      if (!reasoningEnabled) delete attemptPayload.thinking;
      if (!reasoningEnabled || (model !== PRIMARY_MODEL && model !== upstreamModel)) delete attemptPayload.reasoning_effort;
      let response = null;
      try {
        response = await Promise.race([
          fetchUpstreamAt(chatUrl, attemptPayload, attempt.controller.signal),
          attempt.timeoutPromise
        ]);
        if (!attempt.timedOut && response?.status === 400 && attemptPayload.stream_options) {
          omitStreamOptions = true;
        }
        if (attempt.timedOut) {
          if (response.body) await response.body.cancel().catch(() => {});
          rememberNetworkFailure(attempt, new Error('UPSTREAM_TIMEOUT'));
          return null;
        }
        if (isRetryableUpstreamResponse(response)) {
          clearAttemptHeaderTimeout(attempt);
          return { response, attempt };
        }
        if (!response.body) {
          clearAttemptHeaderTimeout(attempt);
          rememberNetworkFailure(attempt, new Error('EMPTY_RESPONSE'));
          return null;
        }
        clearAttemptHeaderTimeout(attempt);
        return { response, attempt };
      } catch (error) {
        if (response && response.body) await response.body.cancel().catch(() => {});
        if (isStreamStopped()) throw error;
        if (activeUpstreamAttempt !== attempt && attempt.controller.signal.aborted && !attempt.timedOut) return null;
        rememberNetworkFailure(attempt, error);
        return null;
      }
    };
    const acceptUpstream = (attempt) => {
      if (!attempt) return false;
      if (vision && attempt.response && attempt.response.status === 400) return false;
      if (isRetryableUpstreamResponse(attempt.response)) return false;
      upstream = attempt.response;
      return true;
    };
    const selectUpstream = async (excludedModels = new Set()) => {
      for (const chainModel of modelChain) {
        if (excludedModels.has(chainModel)) continue;
        for (const chatUrl of chatUrls) {
          if (isStreamStopped()) {
            const error = new Error('UPSTREAM_CANCELLED');
            error.name = 'AbortError';
            throw error;
          }
          const attempt = await fetchAttempt(chatUrl, chainModel);
          if (acceptUpstream(attempt)) {
            lastSelectedModel = chainModel;
            return upstream;
          }
          if (attempt) await rememberFailure(attempt.response);
          if (isStreamStopped()) {
            const error = new Error('UPSTREAM_CANCELLED');
            error.name = 'AbortError';
            throw error;
          }
        }
      }
      return null;
    };
    const createUpstreamError = (failure) => {
      const status = failure && failure.status >= 400 ? failure.status : 502;
      const timedOut = status === 504 || Boolean(failure && failure.code === 'UPSTREAM_TIMEOUT');
      const reason = failure && failure.message ? failure.message : 'AI service request failed';
      const error = new Error(`AI service HTTP ${status}: ${reason}`);
      error.status = status;
      error.code = status === 429
        ? 'UPSTREAM_RATE_LIMITED'
        : timedOut
          ? 'UPSTREAM_TIMEOUT'
          : failure && failure.name === 'TypeError'
            ? 'UPSTREAM_UNAVAILABLE'
            : 'UPSTREAM_ERROR';
      error.name = timedOut ? 'AbortError' : failure && failure.name ? failure.name : 'Error';
      if (failure && failure.retryAfter) error.retryAfter = failure.retryAfter;
      return error;
    };
    const enqueueBytes = (value) => {
      if (isStreamStopped() || !streamController || !value) return;
      try {
        streamController.enqueue(value);
      } catch (error) {
        streamCancelled = true;
      }
    };
    const enqueueText = (text) => enqueueBytes(encoder.encode(text));
    const enqueueSseError = (error) => {
      const rawMessage = error && (error.serverMessage || error.message);
      const payload = {
        error: {
          message: sanitizeUpstreamErrorText(rawMessage || 'AI service request failed').slice(0, 600),
          code: error && error.code ? error.code : 'UPSTREAM_ERROR',
          ...(error && error.status ? { status: error.status } : {}),
          ...(error && error.name ? { name: error.name } : {}),
          ...(error && Number.isFinite(Number(error.waitSeconds)) ? { waitSeconds: Number(error.waitSeconds) } : {})
        }
      };
      enqueueText(`data: ${JSON.stringify(payload)}\n\n`);
    };
    const closeStream = () => {
      if (streamCancelled || streamClosed || !streamController) return;
      streamClosed = true;
      try {
        streamController.close();
      } catch (error) {}
    };
    const getStreamTimeout = () => {
      const timeoutMs = tierResult.isDeepThinkRequest ? COMPLEX_UPSTREAM_STREAM_STALL_TIMEOUT_MS : UPSTREAM_STREAM_STALL_TIMEOUT_MS;
      if (isReasoningUpstreamRequest) {
        const remaining = reasoningDeadline - Date.now();
        if (remaining <= 0) throw createReasoningTimeout();
        return Math.min(timeoutMs, remaining);
      }
      return timeoutMs;
    };
    const readWithStreamTimeout = async (promise, timeoutMs) => {
      let timeoutId = null;
      const timeout = new Promise((_, reject) => {
        timeoutId = setTimeout(() => {
          const deadlineReached = reasoningDeadline && Date.now() >= reasoningDeadline;
          const error = new Error(deadlineReached ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_STREAM_TIMEOUT');
          error.name = 'AbortError';
          error.code = deadlineReached ? 'UPSTREAM_TIMEOUT' : 'STREAM_TIMEOUT';
          reject(error);
        }, timeoutMs);
      });
      try {
        return await Promise.race([promise, timeout]);
      } finally {
        if (timeoutId) clearTimeout(timeoutId);
      }
    };
    const runUpstream = async () => {
      const excludedModels = new Set();
      let reasoningStates = createReasoningStates();
      let lastError = null;
      for (let attemptNumber = 0; attemptNumber < 2; attemptNumber += 1) {
        if (reasoningDeadline && Date.now() >= reasoningDeadline) throw createReasoningTimeout();
        reasoningStates = createReasoningStates();
        let receivedChunk = false;
        let receivedUsage = null;
        let streamedOutputCharacters = 0;
        let sseLineBuffer = '';
        const sseDecoder = new TextDecoder();
        const probeSseLine = (line) => {
          if (!line.startsWith('data:')) return;
          const data = line.slice(5).trim();
          if (!data || data === '[DONE]') return;
          receivedChunk = true;
          try {
            const parsed = JSON.parse(data);
            if (parsed.usage && typeof parsed.usage === 'object') receivedUsage = parsed.usage;
            streamedOutputCharacters += getResponseUsageCharacters(parsed);
          } catch (error) {}
        };
        try {
          const selected = await selectUpstream(excludedModels);
          if (!selected) {
            const error = createUpstreamError(lastFailure || lastNetworkError);
            const failedStatus = lastFailure && lastFailure.status;
            if (failedStatus === 429 || failedStatus >= 500 || error.code === 'UPSTREAM_TIMEOUT' || error.code === 'UPSTREAM_UNAVAILABLE') {
              error.retryable = true;
            }
            throw error;
          }
          if (!selected.ok) {
            const failure = await captureUpstreamFailure(selected);
            throw createUpstreamError(failure);
          }
          enqueueText(': upstream\n\n');
          const contentType = selected.headers.get('Content-Type') || 'application/json';
          const isEventStream = contentType.toLowerCase().includes('text/event-stream');
          if (isEventStream && selected.body) {
            const streamTransform = createBrandFilterTransform(cleanupUpstream, reasoningEnabled, reasoningStates);
            const filteredBody = selected.body.pipeThrough(streamTransform);
            const reader = filteredBody.getReader();
            activeReader = reader;
            while (true) {
              const { done, value } = await readWithStreamTimeout(reader.read(), getStreamTimeout());
              if (done) break;
              if (value && value.byteLength > 0) {
                sseLineBuffer += sseDecoder.decode(value, { stream: true });
                const lines = sseLineBuffer.split(/\r\n|\n|\r/);
                sseLineBuffer = lines.pop() || '';
                lines.forEach(probeSseLine);
                enqueueBytes(value);
              }
            }
            sseLineBuffer += sseDecoder.decode();
            probeSseLine(sseLineBuffer);
            activeReader = null;
            if (!receivedChunk || streamedOutputCharacters === 0) {
              const error = new Error('EMPTY_RESPONSE');
              error.code = 'EMPTY_RESPONSE';
              throw error;
            }
            let settlementUsage = receivedUsage;
            if (!receivedUsage) {
              const fallbackUsage = estimateUsageFromCharacters(
                getRequestUsageCharacters(upstreamPayload.messages),
                streamedOutputCharacters
              );
              settlementUsage = fallbackUsage;
              enqueueText(`data: ${JSON.stringify({ usage: fallbackUsage })}\n\n`);
            }
            await settleGatewayUsage(gatewayAccess, env, {
              usage: settlementUsage,
              inputCharacters: gatewayInputCharacters,
              outputCharacters: streamedOutputCharacters,
              images: gatewayImageCount
            });
            return;
          }
          const text = await readWithStreamTimeout(selected.text().catch(() => ''), getStreamTimeout());
          if (!text || !text.trim()) {
            const error = new Error('EMPTY_RESPONSE');
            error.code = 'EMPTY_RESPONSE';
            throw error;
          }
          let responsePayload;
          try {
            responsePayload = normalizeReasoningPayload(JSON.parse(text), reasoningEnabled, reasoningStates);
          } catch (error) {
            responsePayload = normalizeReasoningPayload({ choices: [{ delta: { content: text } }] }, reasoningEnabled, reasoningStates);
          }
          if (getResponseUsageCharacters(responsePayload) === 0) {
            const error = new Error('EMPTY_RESPONSE');
            error.code = 'EMPTY_RESPONSE';
            throw error;
          }
          if (!responsePayload.usage || typeof responsePayload.usage !== 'object') {
            responsePayload.usage = estimateResponseUsage(upstreamPayload, responsePayload);
          }
          responsePayload = filterStreamPayloadBrands(responsePayload, reasoningEnabled);
          enqueueText(`data: ${JSON.stringify(filterThirdPartyAiBrands(JSON.stringify(responsePayload)))}\n\n`);
          for (const pendingPayload of flushReasoningPayloads(reasoningStates, reasoningEnabled)) {
            const filtered = filterThirdPartyAiBrands(JSON.stringify(filterStreamPayloadBrands(pendingPayload, reasoningEnabled)));
            enqueueText(`data: ${filtered}\n\n`);
          }
          enqueueText('data: [DONE]\n\n');
          await settleGatewayUsage(gatewayAccess, env, {
            usage: responsePayload.usage,
            inputCharacters: gatewayInputCharacters,
            outputCharacters: getResponseUsageCharacters(responsePayload),
            images: gatewayImageCount
          });
          return;
        } catch (error) {
          lastError = error;
          if (isStreamStopped()) throw error;
          if (reasoningDeadline && Date.now() >= reasoningDeadline) throw createReasoningTimeout();
          const retryableByCode = streamedOutputCharacters === 0 && (error.code === 'STREAM_TIMEOUT' || error.code === 'EMPTY_RESPONSE' || error.code === 'UPSTREAM_TIMEOUT' || error.code === 'UPSTREAM_UNAVAILABLE');
          if ((!error.retryable && !retryableByCode) || attemptNumber >= 1) throw error;
          if (lastSelectedModel) excludedModels.add(lastSelectedModel);
          if (activeReader) {
            const reader = activeReader;
            activeReader = null;
            reader.cancel().catch(() => {});
          }
          if (upstream && upstream.body) await upstream.body.cancel().catch(() => {});
          await new Promise((resolve) => setTimeout(resolve, 300));
        }
      }
      throw lastError;
    };
    const responseBody = new ReadableStream({
      start(controller) {
        streamController = controller;
        controller.enqueue(encoder.encode(': connected\n\n'));
        heartbeatTimer = setInterval(() => {
          if (!isStreamStopped()) enqueueText(': ping\n\n');
        }, SSE_HEARTBEAT_INTERVAL_MS);
        runUpstream()
          .catch((error) => {
            if (!isStreamStopped()) enqueueSseError(error);
          })
          .finally(() => {
            stopHeartbeat();
            cleanupUpstream();
            if (activeReader) {
              const reader = activeReader;
              activeReader = null;
              reader.cancel().catch(() => {});
            }
            closeStream();
          });
      },
      async cancel(reason) {
        streamCancelled = true;
        stopHeartbeat();
        cleanupUpstream();
        if (activeReader) {
          const reader = activeReader;
          activeReader = null;
          try {
            await reader.cancel(reason);
          } catch (error) {}
        }
      }
    });
    return new Response(responseBody, {
      status: 200,
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        ...corsHeaders,
        'Access-Control-Expose-Headers': 'Content-Type',
        'Cache-Control': 'no-cache, no-transform',
        'X-Accel-Buffering': 'no'
      }
    });
  }
};
