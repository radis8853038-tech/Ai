const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const workerSource = fs.readFileSync('worker.js', 'utf8');

test('agent system is removed while ordinary API and Code Studio remain available', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'quasar-agent-removal-'));
  const names = ['QUASAR_DATA_DIR', 'QUASAR_DB_PATH', 'EMAIL_AUTH_ENABLED'];
  const previousEnv = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  let server;
  let db;
  try {
    process.env.QUASAR_DATA_DIR = tempDir;
    process.env.QUASAR_DB_PATH = path.join(tempDir, 'quasar.db');
    process.env.EMAIL_AUTH_ENABLED = 'false';
    const serverModule = require('../server/server');
    db = serverModule.db;
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((row) => row.name);
    assert.ok(!tables.includes('agent_workflows'));
    server = serverModule.app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const health = await fetch(`${base}/api/health`);
    assert.equal(health.status, 200);
    assert.equal((await health.json()).status, 'ok');
    for (const route of ['/api/workflows', '/api/workflows/models', '/api/workflows/run']) {
      const response = await fetch(`${base}${route}`, {
        method: route.endsWith('/run') ? 'POST' : 'GET',
        headers: { 'Content-Type': 'application/json' },
        body: route.endsWith('/run') ? '{}' : undefined
      });
      assert.equal(response.status, 404, route);
      const body = await response.json();
      assert.equal(body.error.code, 'NOT_FOUND', route);
    }
    assert.ok(!fs.existsSync('server/workflows.js'));
    assert.ok(!fs.existsSync('server/model-registry.js'));
    assert.ok(!fs.existsSync('public/js/studio-engine.js'));
    assert.ok(!fs.existsSync('public/studio.css'));
    assert.ok(fs.existsSync('code-studio.js'));
    assert.ok(!workerSource.includes('workflowRun'));
    assert.ok(!workerSource.includes('WORKFLOW_MODEL_IDS'));
    assert.ok(!workerSource.includes('AGENT_STUDIO_ENABLED'));
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (db) db.close();
    names.forEach((name) => {
      if (previousEnv[name] === undefined) delete process.env[name];
      else process.env[name] = previousEnv[name];
    });
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
