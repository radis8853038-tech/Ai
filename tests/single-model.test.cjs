const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const workerSource = fs.readFileSync('worker.js', 'utf8');
const constantNames = [
  'PRIMARY_MODEL',
  'DEFAULT_MODEL',
  'REASONING_EFFORT_MODEL_IDS',
  'FALLBACK_MODEL',
  'VISION_MODEL',
  'VISION_MODEL_CHAIN',
  'FAST_MODEL_CHAIN',
  'QUICK_MODEL',
  'CHAT_MODEL_CHAIN',
  'CODER_MODEL_CHAIN',
  'THINK_MODEL_CHAIN'
];
const declarationPattern = new RegExp(`^const (?:${constantNames.join('|')}) = .*;$`);
const declarations = workerSource.split('\n').filter((line) => declarationPattern.test(line));

test('all upstream routes use the private quasar alias', () => {
  assert.equal(declarations.length, constantNames.length);
  const context = {};
  vm.createContext(context);
  vm.runInContext(`${declarations.join('\n')}\nthis.modelConstants = { ${constantNames.join(', ')} };`, context);
  for (const name of ['PRIMARY_MODEL', 'DEFAULT_MODEL', 'FALLBACK_MODEL', 'VISION_MODEL', 'QUICK_MODEL']) {
    assert.equal(context.modelConstants[name], 'quasar', name);
  }
  assert.deepEqual(Array.from(context.modelConstants.REASONING_EFFORT_MODEL_IDS), ['quasar']);
  for (const name of ['VISION_MODEL_CHAIN', 'FAST_MODEL_CHAIN', 'CHAT_MODEL_CHAIN', 'CODER_MODEL_CHAIN', 'THINK_MODEL_CHAIN']) {
    assert.deepEqual(Array.from(context.modelConstants[name]), ['quasar'], name);
  }
});

test('upstream model, credentials and privacy rules come from environment', () => {
  assert.match(workerSource, /env\.QUASAR_UPSTREAM_MODEL/);
  assert.match(workerSource, /env\.QUASAR_UPSTREAM_API_KEY/);
  assert.match(workerSource, /env\.QUASAR_PRIVACY_BLOCKLIST/);
  assert.match(workerSource, /model === PRIMARY_MODEL \? upstreamModel/);
});

test('timeout selection does not depend on a model alias', () => {
  assert.ok(!workerSource.includes('model === DEFAULT_MODEL'));
  assert.ok(!workerSource.includes('getAttemptTimeout(model)'));
});
