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

test('all upstream routes use only deepseek-v4.1-flash-1017', () => {
  assert.equal(declarations.length, constantNames.length);
  const context = {};
  vm.createContext(context);
  vm.runInContext(`${declarations.join('\n')}\nthis.modelConstants = { ${constantNames.join(', ')} };`, context);
  for (const name of ['PRIMARY_MODEL', 'DEFAULT_MODEL', 'FALLBACK_MODEL', 'VISION_MODEL', 'QUICK_MODEL']) {
    assert.equal(context.modelConstants[name], 'deepseek-v4.1-flash-1017', name);
  }
  assert.deepEqual(Array.from(context.modelConstants.REASONING_EFFORT_MODEL_IDS), ['deepseek-v4.1-flash-1017']);
  for (const name of ['VISION_MODEL_CHAIN', 'FAST_MODEL_CHAIN', 'CHAT_MODEL_CHAIN', 'CODER_MODEL_CHAIN', 'THINK_MODEL_CHAIN']) {
    assert.deepEqual(Array.from(context.modelConstants[name]), ['deepseek-v4.1-flash-1017'], name);
  }
});

test('previous upstream model IDs are removed', () => {
  const previousIds = [
    'gpt-6-luna',
    'gemini-2-5-flash-thinking',
    'deepseek-v4-pro',
    'deepseek-v4-1-flash',
    'deepseek-v4-1-flash-1214-route-2',
    'deepseek-v4-1-flash-1017-route-2',
    'glm-5-3-flash',
    'qwen-3-8-flash'
  ];
  for (const id of previousIds) {
    assert.ok(!workerSource.includes(id), `Unexpected upstream model ID: ${id}`);
  }
});

test('timeout selection does not depend on a model alias', () => {
  assert.ok(!workerSource.includes('model === DEFAULT_MODEL'));
  assert.ok(!workerSource.includes('getAttemptTimeout(model)'));
});
