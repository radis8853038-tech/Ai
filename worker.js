const DEFAULT_UPSTREAM_API_URL = 'https://api.neuraldeep.ru/v1';
const DEFAULT_ALLOWED_ORIGIN = 'https://radis8853038-tech.github.io';
const UPSTREAM_USER_AGENT = 'QuasarAI-Proxy/1.0';

const MODEL_ALIASES = {
  'qwen4-unlim-noreason': { model: 'qwen4-35b-a3b-noreason', maxTokens: 2048 },
  'qwen4-unlim': { model: 'qwen4-35b-a3b', maxTokens: 8000 }
};

const MODEL_TOKEN_LIMITS = {
  'qwen4-35b-a3b-noreason': 2048,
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

    const apiKey = env.NEURALDEEP_API_KEY;
    if (!apiKey) {
      return jsonResponse({ error: 'NEURALDEEP_API_KEY is not configured' }, 500);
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

    const alias = MODEL_ALIASES[payload.model];
    if (alias) {
      payload.model = alias.model;
      payload.max_tokens = Math.min(Number(payload.max_tokens) || alias.maxTokens, alias.maxTokens);
    }
    const tokenLimit = MODEL_TOKEN_LIMITS[payload.model];
    if (tokenLimit) {
      payload.max_tokens = Math.min(Number(payload.max_tokens) || tokenLimit, tokenLimit);
    }

    let upstream;
    try {
      upstream = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
          'User-Agent': UPSTREAM_USER_AGENT
        },
        body: JSON.stringify(payload),
        signal: request.signal
      });
    } catch (error) {
      return jsonResponse({
        error: 'Upstream request failed',
        details: String((error && error.message) || error)
      }, 502);
    }

    const responseHeaders = new Headers({
      'Content-Type': upstream.headers.get('Content-Type') || 'application/json',
      'Access-Control-Allow-Origin': allowedOrigin,
      'Vary': 'Origin'
    });
    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders
    });
  }
};
