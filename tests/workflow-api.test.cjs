const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

function graph() {
  return {
    nodes: [
      { id: 'start', type: 'start', x: 0, y: 0, config: {} },
      { id: 'agent', type: 'agent', x: 200, y: 0, config: { model: 'deepseek-v4-pro', systemPrompt: 'Test system', prompt: '{{start.input}}', maxTokens: 100 } },
      { id: 'search', type: 'search', x: 400, y: 0, config: { query: '{{agent.output}}' } },
      { id: 'output', type: 'output', x: 600, y: 0, config: { template: '{{search.text}}' } }
    ],
    edges: [
      { source: 'start', sourcePort: 'input', target: 'agent', targetPort: 'input' },
      { source: 'agent', sourcePort: 'search', target: 'search', targetPort: 'input' },
      { source: 'search', sourcePort: 'text', target: 'output', targetPort: 'input' }
    ]
  };
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

test('workflow HTTP API covers CRUD, publish, Agent to Search SSE, and billing', async (t) => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'quasar-workflow-api-'));
  const names = ['QUASAR_DATA_DIR', 'QUASAR_DB_PATH', 'EMAIL_AUTH_ENABLED', 'AGENT_STUDIO_ENABLED', 'GATEWAY_API_KEY', 'WORKFLOW_WORKER_URL'];
  const previousEnv = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  const originalFetch = global.fetch;
  let server;
  let db;
  try {
    process.env.QUASAR_DATA_DIR = tempDir;
    process.env.QUASAR_DB_PATH = path.join(tempDir, 'quasar.db');
    process.env.EMAIL_AUTH_ENABLED = 'false';
    process.env.AGENT_STUDIO_ENABLED = 'true';
    process.env.GATEWAY_API_KEY = 'integration-only-key';
    process.env.WORKFLOW_WORKER_URL = 'https://worker.test/v1/chat/completions';
    global.fetch = async (url, options = {}) => {
      if (String(url) === 'https://worker.test/v1/chat/completions') {
        const payload = JSON.parse(options.body || '{}');
        if (payload.action === 'webSearch') {
          return jsonResponse({ results: [{ title: 'Example result', url: 'https://example.com/result', snippet: 'search snippet' }] });
        }
        if (payload.messages && String(payload.messages.at(-1).content).includes('fail')) {
          return jsonResponse({ error: { message: 'mock failure' } }, 500);
        }
        return new Response([
          `data: ${JSON.stringify({ choices: [{ delta: { content: 'agent result' } }] })}`,
          `data: ${JSON.stringify({ usage: { total_tokens: 25 } })}`,
          'data: [DONE]',
          ''
        ].join('\n\n'), { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
      }
      return originalFetch(url, options);
    };
    const serverModule = require('../server/server');
    db = serverModule.db;
    server = serverModule.app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const register = await originalFetch(`${base}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `workflow-${Date.now()}@gmail.com`,
        name: 'Workflow Test',
        password: 'integration-password',
        consent: true
      })
    });
    assert.equal(register.status, 201);
    const registration = await register.json();
    const token = registration.token;
    assert.ok(token);
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
    const modelsResponse = await originalFetch(`${base}/api/workflows/models`, { headers });
    assert.equal(modelsResponse.status, 200);
    const models = await modelsResponse.json();
    assert.equal(models.models.length, 44);
    assert.equal(models.models.find((model) => model.id === 'haiku-5-5').multiplier, 2);
    assert.equal(models.limits.maxCostRub, 20);
    const create = await originalFetch(`${base}/api/workflows`, {
      method: 'POST', headers, body: JSON.stringify({ title: 'Integration agent', graph: graph() })
    });
    assert.equal(create.status, 200);
    const created = await create.json();
    const workflowId = created.workflow.id;
    assert.ok(workflowId > 0);

    const publish = await originalFetch(`${base}/api/workflows/${workflowId}/publish`, { method: 'POST', headers, body: '{}' });
    assert.equal(publish.status, 200);
    const published = await publish.json();
    assert.equal(published.chat.agentWorkflowId, workflowId);
    assert.equal(published.chat.agentWorkflow.nodes.length, 4);

    const update = await originalFetch(`${base}/api/workflows`, {
      method: 'POST', headers, body: JSON.stringify({ id: workflowId, title: 'Integration agent updated', graph: graph() })
    });
    assert.equal(update.status, 200);
    assert.equal((await update.json()).workflow.isPublished, true);

    const profileBefore = await (await originalFetch(`${base}/api/user/me`, { headers })).json();
    const run = await originalFetch(`${base}/api/workflows/run`, {
      method: 'POST', headers: { ...headers, Accept: 'text/event-stream' },
      body: JSON.stringify({ workflowId, input: 'find news' })
    });
    assert.equal(run.status, 200);
    const stream = await run.text();
    assert.match(stream, /event: node/);
    assert.match(stream, /"nodeId":"agent"/);
    assert.match(stream, /"nodeId":"search"/);
    assert.match(stream, /event: done/);
    assert.match(stream, /Example result/);
    const profileAfter = await (await originalFetch(`${base}/api/user/me`, { headers })).json();
    assert.equal(profileAfter.profile.freeTokenPoolExhausted, false);
    assert.equal(profileAfter.profile.usage.general, 0);
    const poolRow = db.prepare('SELECT free_token_pool FROM subscriptions_and_limits WHERE user_id = ?').get(registration.user.id);
    assert.equal(poolRow.free_token_pool, 200000 - 25);

    db.prepare("UPDATE users SET plan = 'pro', subscription_expires_at = ? WHERE id = ?").run(Date.now() + 86400000, registration.user.id);
    const paidRun = await originalFetch(`${base}/api/workflows/run`, {
      method: 'POST', headers: { ...headers, Accept: 'text/event-stream' },
      body: JSON.stringify({ workflowId, input: 'paid run' })
    });
    assert.equal(paidRun.status, 200);
    await paidRun.text();
    const paidProfile = await (await originalFetch(`${base}/api/user/me`, { headers })).json();
    assert.equal(paidProfile.profile.usage.general, 2);

    const failedRun = await originalFetch(`${base}/api/workflows/run`, {
      method: 'POST', headers: { ...headers, Accept: 'text/event-stream' },
      body: JSON.stringify({ workflowId, input: 'fail' })
    });
    assert.equal(failedRun.status, 200);
    assert.match(await failedRun.text(), /event: error/);
    const refundedProfile = await (await originalFetch(`${base}/api/user/me`, { headers })).json();
    assert.equal(refundedProfile.profile.usage.general, 2);

    const unauthorized = await originalFetch(`${base}/api/workflows`);
    assert.equal(unauthorized.status, 401);
  } finally {
    global.fetch = originalFetch;
    if (server) {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    }
    if (db) db.close();
    for (const name of names) {
      if (previousEnv[name] === undefined) delete process.env[name];
      else process.env[name] = previousEnv[name];
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
