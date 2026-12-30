import { pathToFileURL } from 'node:url';

const ENDPOINT = 'https://anymodel.org/v1/chat/completions';
const MODEL = 'gpt-6.2-sol';
const TIMEOUT_MS = 30000;

function errorResult(status, latencyMs, code) {
  return { status, latencyMs, error: { code } };
}

function usageSummary(usage) {
  if (!usage || typeof usage !== 'object') return null;
  const result = {};
  for (const key of ['prompt_tokens', 'completion_tokens', 'total_tokens']) {
    const value = usage[key];
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) result[key] = value;
  }
  return Object.keys(result).length ? result : null;
}

export async function runAnyModelSmoke({ fetchImpl = globalThis.fetch, env = process.env, now = () => performance.now() } = {}) {
  const apiKey = typeof env.ANYMODEL_API_KEY === 'string' ? env.ANYMODEL_API_KEY.trim() : '';
  if (!apiKey) {
    return { exitCode: 1, result: { status: null, latencyMs: null, error: { code: 'MISSING_API_KEY' } } };
  }

  const started = now();
  let response;
  try {
    response = await fetchImpl(ENDPOINT, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      'body': JSON.stringify({
        model: MODEL,
        messages: [{ role: 'user', content: 'Reply with OK' }],
        stream: false,
        max_tokens: 8,
        temperature: 0
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
  } catch (error) {
    const code = error && (error.name === 'AbortError' || error.name === 'TimeoutError') ? 'TIMEOUT' : 'FETCH_FAILED';
    return { exitCode: 3, result: errorResult(null, Math.round(now() - started), code) };
  }

  const latencyMs = Math.round(now() - started);
  const status = Number(response && response.status);
  if (!Number.isFinite(status)) return { exitCode: 3, result: errorResult(null, latencyMs, 'INVALID_RESPONSE') };
  if (!response.ok) return { exitCode: 2, result: errorResult(status, latencyMs, `HTTP_${status}`) };

  let data;
  try {
    data = await response.json();
  } catch {
    return { exitCode: 3, result: errorResult(status, latencyMs, 'INVALID_JSON') };
  }

  const answer = data && Array.isArray(data.choices) && data.choices[0]
    ? data.choices[0].message && data.choices[0].message.content
    : null;
  if (typeof answer !== 'string' || !answer.trim()) {
    return { exitCode: 3, result: errorResult(status, latencyMs, 'EMPTY_RESPONSE') };
  }

  return {
    exitCode: 0,
    result: {
      status,
      latencyMs,
      model: typeof data.model === 'string' ? data.model.slice(0, 200) : null,
      usage: usageSummary(data.usage),
      answerReceived: true
    }
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { exitCode, result } = await runAnyModelSmoke();
  console.log(JSON.stringify(result));
  process.exitCode = exitCode;
}
