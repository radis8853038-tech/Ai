const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const installSource = fs.readFileSync('server/install.sh', 'utf8');

function hookBlock() {
  const start = installSource.indexOf('HOOK_DIR=');
  const end = installSource.indexOf('\nif command -v crontab', start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  return installSource.slice(start, end);
}

test('post-merge installation disables a recursive backup hook', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'quasar-hook-'));
  try {
    const appDir = path.join(root, 'app');
    const serverDir = path.join(appDir, 'server');
    const hookDir = path.join(appDir, '.git', 'hooks');
    fs.mkdirSync(serverDir, { recursive: true });
    fs.mkdirSync(hookDir, { recursive: true });
    const deploy = path.join(serverDir, 'deploy.sh');
    const marker = path.join(root, 'deployed');
    fs.writeFileSync(deploy, `#!/usr/bin/env bash\nprintf deployed > '${marker}'\n`);
    fs.chmodSync(deploy, 0o755);
    const hook = path.join(hookDir, 'post-merge');
    const backup = `${hook}.quasar-api-backup`;
    fs.writeFileSync(hook, '#!/usr/bin/env bash\nexit 0\n');
    fs.writeFileSync(backup, `#!/usr/bin/env bash\nif [[ -f '${backup}' ]]; then\n    bash '${backup}' "$@"\nfi\n`);
    execFileSync('bash', ['-c', hookBlock()], {
      env: { ...process.env, APP_DIR: appDir, SERVER_DIR: serverDir },
      stdio: 'pipe'
    });
    const disabled = fs.readdirSync(hookDir).filter((name) => name.startsWith('post-merge.quasar-api-backup.recursive-disabled-'));
    assert.equal(disabled.length, 1);
    assert.ok(!fs.existsSync(backup));
    execFileSync('bash', [hook], { stdio: 'pipe' });
    assert.equal(fs.readFileSync(marker, 'utf8'), 'deployed');
    const generated = fs.readFileSync(hook, 'utf8');
    assert.ok(generated.includes("! grep -qF"));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
