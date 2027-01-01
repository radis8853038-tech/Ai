const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('workflow API is disabled by default without exposing Studio routes', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'quasar-studio-disabled-'));
  const names = ['QUASAR_DATA_DIR', 'QUASAR_DB_PATH', 'EMAIL_AUTH_ENABLED', 'AGENT_STUDIO_ENABLED'];
  const previousEnv = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  let server;
  let db;
  try {
    process.env.QUASAR_DATA_DIR = tempDir;
    process.env.QUASAR_DB_PATH = path.join(tempDir, 'quasar.db');
    process.env.EMAIL_AUTH_ENABLED = 'false';
    delete process.env.AGENT_STUDIO_ENABLED;
    const serverModule = require('../server/server');
    db = serverModule.db;
    server = serverModule.app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const response = await fetch(`${base}/api/workflows/models`);
    assert.equal(response.status, 404);
    const body = await response.json();
    assert.equal(body.error.code, 'STUDIO_DISABLED');
    assert.equal(body.error.message, 'Конструктор агентов временно отключён.');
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
