const DEFAULT_UPSTREAM_API_URL = 'https://api.neuraldeep.ru/v1';
const DEFAULT_ALLOWED_ORIGIN = 'https://radis8853038-tech.github.io';
const UPSTREAM_USER_AGENT = 'QuasarAI-Proxy/1.0';
const UPSTREAM_HEADER_TIMEOUT_MS = 15000;
const FLASH_MODEL = 'qwen4-35b-a3b-noreason';

function forwardAbortSignal(signal, controller) {
  const abort = () => controller.abort(signal.reason);
  if (signal.aborted) abort();
  else signal.addEventListener('abort', abort, { once: true });
  return () => signal.removeEventListener('abort', abort);
}

const MODEL_ALIASES = {
  'qwen4-unlim-noreason': { model: FLASH_MODEL, maxTokens: 2048 },
  'qwen4-unlim': { model: 'qwen4-35b-a3b', maxTokens: 8000 }
};

const MODEL_TOKEN_LIMITS = {
  [FLASH_MODEL]: 2048,
  'qwen4-35b-a3b': 8000
};

const SITE_READER_TIMEOUT_MS = 12000;
const SITE_READER_MAX_REDIRECTS = 5;
const SITE_READER_MAX_HTML_BYTES = 1500000;
const SITE_READER_MAX_URL_LENGTH = 2048;
const SITE_READER_MAX_TEXT_CHARACTERS = 15000;
const SITE_READER_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const SEARCH_TIMEOUT_MS = 12000;
const SEARCH_MAX_RESULTS = 5;

function siteReaderError(message, status, code) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

function isPrivateSiteHostname(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') || host === 'metadata.google.internal') return true;
  if (host.includes(':')) {
    if (host.startsWith('2001:db8:')) return true;
    const firstHextet = Number.parseInt(host.split(':')[0] || '0', 16);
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
    || (a === 192 && b === 0 && (c === 0 || c === 2))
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
  if (isPrivateSiteHostname(url.hostname)) {
    throw siteReaderError('Локальные адреса недоступны', 403, 'PRIVATE_SITE_ADDRESS');
  }
  return url;
}

async function readSiteResponseText(response) {
  const contentLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > SITE_READER_MAX_HTML_BYTES) {
    throw siteReaderError('Сайт слишком большой', 413, 'SITE_TOO_LARGE');
  }
  if (!response.body) {
    const text = await response.text();
    if (text.length > SITE_READER_MAX_HTML_BYTES) {
      throw siteReaderError('Сайт слишком большой', 413, 'SITE_TOO_LARGE');
    }
    return text;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > SITE_READER_MAX_HTML_BYTES) {
      await reader.cancel().catch(() => {});
      throw siteReaderError('Сайт слишком большой', 413, 'SITE_TOO_LARGE');
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

function stripHtmlToText(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchTextWithTimeout(url, requestSignal) {
  const controller = new AbortController();
  const removeAbortListener = forwardAbortSignal(requestSignal, controller);
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, SITE_READER_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'Accept': 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
        'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.8',
        'User-Agent': SITE_READER_USER_AGENT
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
  const text = await fetchTextWithTimeout(`https://r.jina.ai/${url}`, requestSignal);
  const cleaned = stripHtmlToText(text).slice(0, SITE_READER_MAX_TEXT_CHARACTERS);
  if (!cleaned) throw siteReaderError('Пустой ответ r.jina.ai', 502, 'SITE_FETCH_FAILED');
  return { url, text: cleaned };
}

async function fetchSitePageDirect(initialUrl, requestSignal) {
  const controller = new AbortController();
  const removeAbortListener = forwardAbortSignal(requestSignal, controller);
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, SITE_READER_TIMEOUT_MS);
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

async function fetchSitePage(initialUrl, requestSignal) {
  const parsed = parseSiteReaderUrl(initialUrl);
  try {
    const direct = await fetchSitePageDirect(parsed.href, requestSignal);
    const visibleText = stripHtmlToText(direct.html);
    if (visibleText.length >= 200) {
      return direct;
    }
    return await fetchSitePageViaJina(direct.url, requestSignal);
  } catch (error) {
    if (requestSignal.aborted) throw error;
    return await fetchSitePageViaJina(parsed.href, requestSignal);
  }
}

async function handleSiteRead(request, payload, jsonResponse) {
  try {
    const result = await fetchSitePage(payload.url, request.signal);
    return jsonResponse(result, 200);
  } catch (error) {
    if (error.name === 'AbortError' && request.signal.aborted) {
      return jsonResponse({ error: 'Запрос отменён', code: 'ABORTED' }, 400);
    }
    return jsonResponse({
      error: error.message || 'Не удалось прочитать сайт',
      code: error.code || 'SITE_FETCH_FAILED'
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
  const snippetRegex = /<([a-z]+)\b[^>]*class="result__snippet[^"]*"[^>]*>([\s\S]*?)<\/\1>/gi;
  let snippetMatch;
  while ((snippetMatch = snippetRegex.exec(html)) !== null) {
    snippets.push(stripHtmlToText(snippetMatch[2]));
  }
  const anchorRegex = /<a\b[^>]*>[\s\S]*?<\/a>/gi;
  let anchorMatch;
  let snippetIndex = 0;
  while ((anchorMatch = anchorRegex.exec(html)) !== null && results.length < SEARCH_MAX_RESULTS) {
    const tag = anchorMatch[0];
    if (!tag.includes('result__a')) continue;
    const hrefMatch = tag.match(/href="([^"]+)"/i);
    if (!hrefMatch) continue;
    const url = decodeSearchResultUrl(hrefMatch[1].replace(/&amp;/g, '&'));
    const title = stripHtmlToText(tag.replace(/^<a\b[^>]*>/i, '').replace(/<\/a>$/i, ''));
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

async function webSearch(query, requestSignal) {
  try {
    const html = await fetchTextWithTimeout(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`, requestSignal);
    const results = parseDdgResults(html);
    if (results.length) return results;
  } catch (error) {
    if (requestSignal.aborted) throw error;
  }
  const text = await fetchTextWithTimeout(`https://s.jina.ai/${encodeURIComponent(query)}`, requestSignal);
  return parseJinaSearchResults(text);
}

async function handleWebSearch(request, payload, jsonResponse) {
  try {
    const query = String(payload.query || '').trim().slice(0, 500);
    if (!query) {
      return jsonResponse({ error: 'Пустой поисковый запрос', code: 'EMPTY_QUERY' }, 400);
    }
    const results = await webSearch(query, request.signal);
    return jsonResponse({ results }, 200);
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

export default {
  async fetch(request, env, ctx) {
    const allowedOrigin = env.ALLOWED_ORIGIN || DEFAULT_ALLOWED_ORIGIN;
    const origin = request.headers.get('Origin');

    const jsonResponse = (data, status) => new Response(JSON.stringify(data), {
      status,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': allowedOrigin,
        'Vary': 'Origin'
      }
    });

    if (request.method === 'OPTIONS') {
      if (origin !== allowedOrigin) {
        return jsonResponse({ error: 'Forbidden origin' }, 403);
      }
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': allowedOrigin,
          'Access-Control-Allow-Methods': 'POST, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization',
          'Access-Control-Max-Age': '86400',
          'Vary': 'Origin'
        }
      });
    }

    if (origin !== allowedOrigin) {
      return jsonResponse({ error: 'Forbidden origin' }, 403);
    }

    if (request.method !== 'POST') {
      return jsonResponse({ error: 'Method not allowed' }, 405);
    }

    const baseUrl = (env.UPSTREAM_API_URL || DEFAULT_UPSTREAM_API_URL).replace(/\/+$/, '');

    let payload;
    try {
      payload = await request.json();
    } catch (error) {
      return jsonResponse({ error: 'Invalid JSON body' }, 400);
    }

    if (payload && payload.action === 'readSite') {
      return handleSiteRead(request, payload, jsonResponse);
    }

    if (payload && payload.action === 'webSearch') {
      return handleWebSearch(request, payload, jsonResponse);
    }

    if (!env.NEURALDEEP_API_KEY) {
      return new Response('Missing NEURALDEEP_API_KEY', {
        status: 500,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Access-Control-Allow-Origin': allowedOrigin,
          'Vary': 'Origin'
        }
      });
    }

    if (!payload || typeof payload !== 'object' || !Array.isArray(payload.messages)) {
      return jsonResponse({ error: 'Field "messages" must be an array' }, 400);
    }

    const isFlashRequest = payload.model === FLASH_MODEL || payload.model === 'qwen4-unlim-noreason';
    const alias = MODEL_ALIASES[payload.model];
    if (alias) {
      payload.model = alias.model;
      payload.max_tokens = Math.min(Number(payload.max_tokens) || alias.maxTokens, alias.maxTokens);
    }
    const tokenLimit = MODEL_TOKEN_LIMITS[payload.model];
    if (tokenLimit) {
      payload.max_tokens = Math.min(Number(payload.max_tokens) || tokenLimit, tokenLimit);
    }

    payload.stream = true;
    payload.repetition_penalty = 1.08;
    if (isFlashRequest) {
      payload.model = FLASH_MODEL;
      for (const field of ['reasoning', 'reasoning_content', 'include_reasoning', 'think', 'reasoning_effort']) {
        delete payload[field];
      }
    }

    const upstreamController = new AbortController();
    const removeAbortListener = forwardAbortSignal(request.signal, upstreamController);
    let upstreamTimedOut = false;
    const upstreamTimeout = setTimeout(() => {
      upstreamTimedOut = true;
      const error = new Error('UPSTREAM_TIMEOUT');
      error.code = 'UPSTREAM_TIMEOUT';
      upstreamController.abort(error);
    }, UPSTREAM_HEADER_TIMEOUT_MS);

    let upstream;
    try {
      upstream = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'text/event-stream',
          'Authorization': `Bearer ${env.NEURALDEEP_API_KEY}`,
          'User-Agent': UPSTREAM_USER_AGENT
        },
        body: JSON.stringify(payload),
        signal: upstreamController.signal,
        cache: 'no-store'
      });
    } catch (error) {
      clearTimeout(upstreamTimeout);
      removeAbortListener();
      if (upstreamTimedOut) return jsonResponse({ error: 'Upstream request timed out' }, 504);
      return jsonResponse({ error: 'Upstream request failed' }, 502);
    }
    clearTimeout(upstreamTimeout);

    const contentType = upstream.headers.get('Content-Type') || 'application/json';
    const isEventStream = contentType.toLowerCase().includes('text/event-stream');
    const responseHeaders = new Headers({
      'Content-Type': isEventStream ? 'text/event-stream; charset=utf-8' : contentType,
      'Access-Control-Allow-Origin': allowedOrigin,
      'Access-Control-Expose-Headers': 'Content-Type',
      'Cache-Control': 'no-cache, no-transform',
      'Vary': 'Origin',
      'X-Accel-Buffering': 'no'
    });
    let responseBody = upstream.body;
    if (responseBody) {
      responseBody = responseBody.pipeThrough(new TransformStream({
        transform(chunk, controller) {
          controller.enqueue(chunk);
        },
        flush() {
          removeAbortListener();
        },
        cancel() {
          removeAbortListener();
        }
      }));
    } else {
      removeAbortListener();
    }
    return new Response(responseBody, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders
    });
  }
};
