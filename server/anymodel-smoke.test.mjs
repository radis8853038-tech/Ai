import test from 'node:test';
import assert from 'node:assert/strict';
import { runAnyModelSmoke } from './anymodel-smoke.mjs';

const fakeKey = 'fake-test-key-not-a-real-secret';

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body
  };
}

function clock(values) {
  let index = 0;
  return () => values[Math.min(index++, values.length - 1)];
}

test('successful request returns metadata without leaking the key', async () => {
  let request;
  const { exitCode, result } = await runAnyModelSmoke({
    env: { ANYMODEL_API_KEY: fakeKey },
    now: clock([0, 125]),
    fetchImpl: async (url, options) => {
      request = { url, options };
      return jsonResponse(200, {
        model: 'gpt-6.2-sol',
        choices: [{ message: { content: 'OK' } }],
        usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 }
      });
    }
  });
  assert.equal(exitCode, 0);
  assert.equal(result.status, 200);
  assert.equal(result.latencyMs, 125);
  assert.equal(result.answerReceived, true);
  assert.equal(result.usage.total_tokens, 5);
  assert.equal(request.url, 'https://anymodel.org/v1/chat/completions');
  assert.equal(request.options.headers.Authorization, `Bearer ${fakeKey}`);
  assert.equal(JSON.parse(request.options.body).model, 'gpt-6.2-sol');
  const serialized = JSON.stringify(result);
  assert.ok(!serialized.includes(fakeKey));
  assert.ok(!serialized.includes('Authorization'));
  assert.ok(!serialized.includes('OK'));
});

test('missing key fails closed without making a request', async () => {
  let called = false;
  const { exitCode, result } = await runAnyModelSmoke({
    env: {},
    fetchImpl: async () => {
      called = true;
      return jsonResponse(200, {});
    }
  });
  assert.equal(called, false);
  assert.equal(exitCode, 1);
  assert.equal(result.error.code, 'MISSING_API_KEY');
});

test('HTTP errors return status codes without upstream details', async () => {
  for (const status of [401, 429]) {
    const { exitCode, result } = await runAnyModelSmoke({
      env: { ANYMODEL_API_KEY: fakeKey },
      now: clock([0, 10]),
      fetchImpl: async () => jsonResponse(status, { error: { message: 'sensitive upstream detail' } })
    });
    assert.equal(exitCode, 2);
    assert.equal(result.error.code, `HTTP_${status}`);
    assert.ok(!JSON.stringify(result).includes('sensitive upstream detail'));
    assert.ok(!JSON.stringify(result).includes(fakeKey));
  }
});

test('timeout and network failures are sanitized', async () => {
  const timeout = await runAnyModelSmoke({
    env: { ANYMODEL_API_KEY: fakeKey },
    now: clock([0, 30000]),
    fetchImpl: async () => {
      const error = new Error('aborted');
      error.name = 'AbortError';
      throw error;
    }
  });
  assert.equal(timeout.exitCode, 3);
  assert.equal(timeout.result.error.code, 'TIMEOUT');

  const network = await runAnyModelSmoke({
    env: { ANYMODEL_API_KEY: fakeKey },
    now: clock([0, 10]),
    fetchImpl: async () => {
      throw new TypeError('fetch failed');
    }
  });
  assert.equal(network.exitCode, 3);
  assert.equal(network.result.error.code, 'FETCH_FAILED');
  assert.ok(!JSON.stringify(network.result).includes(fakeKey));
});

test('invalid and empty successful responses are rejected', async () => {
  const invalid = await runAnyModelSmoke({
    env: { ANYMODEL_API_KEY: fakeKey },
    now: clock([0, 10]),
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new Error('invalid json');
      }
    })
  });
  assert.equal(invalid.exitCode, 3);
  assert.equal(invalid.result.error.code, 'INVALID_JSON');

  const empty = await runAnyModelSmoke({
    env: { ANYMODEL_API_KEY: fakeKey },
    now: clock([0, 10]),
    fetchImpl: async () => jsonResponse(200, { choices: [] })
  });
  assert.equal(empty.exitCode, 3);
  assert.equal(empty.result.error.code, 'EMPTY_RESPONSE');
});
