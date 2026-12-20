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

    const baseUrl = (env.UPSTREAM_API_URL || DEFAULT_UPSTREAM_API_URL).replace(/\/+$/, '');

    let payload;
    try {
      payload = await request.json();
    } catch (error) {
      return jsonResponse({ error: 'Invalid JSON body' }, 400);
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
