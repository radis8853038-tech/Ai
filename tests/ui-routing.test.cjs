const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const appSource = fs.readFileSync('app.js', 'utf8');
const workerSource = fs.readFileSync('worker.js', 'utf8');
const indexSource = fs.readFileSync('index.html', 'utf8');

function extractFunction(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `Missing function ${name}`);
  const paramsEnd = source.indexOf(')', start);
  const brace = source.indexOf('{', paramsEnd);
  let depth = 0;
  for (let index = brace; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1;
    if (source[index] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, index + 1);
    }
  }
  throw new Error(`Unclosed function ${name}`);
}

test('follow-up chips are never rendered and their setting is removed', () => {
  assert.ok(!appSource.includes('content.append(createFollowUpChips(message))'));
  assert.ok(!appSource.includes("settingToggle('followUpChips'"));
  assert.ok(!appSource.includes('followUpChips: true'));
  assert.ok(!appSource.includes("'autoMemory', 'followUpChips'"));
});

test('composer has only reasoning and search toggles', () => {
  assert.ok(indexSource.includes('id="reasoning-toggle-button"'));
  assert.ok(indexSource.includes('id="site-reader-toggle"'));
  assert.ok(!indexSource.includes('reasoning-level-picker'));
  assert.ok(!indexSource.includes('data-reasoning-level'));
  assert.ok(!appSource.includes('reasoningMenu'));
  assert.ok(!appSource.includes('data-reasoning-level'));
});

test('legacy reasoning levels normalize to the single diamond level', () => {
  const context = {};
  vm.createContext(context);
  vm.runInContext(`${extractFunction(appSource, 'normalizeReasoningLevel')}\nthis.normalizeReasoningLevel = normalizeReasoningLevel;`, context);
  assert.equal(context.normalizeReasoningLevel('off'), 'off');
  for (const level of ['fast', 'smart', 'diamond']) {
    assert.equal(context.normalizeReasoningLevel(level), 'diamond');
  }
  assert.equal(context.normalizeReasoningLevel('unknown'), null);
});

test('reasoning requests use one model chain and no fast timeout', () => {
  const quickChain = workerSource.match(/const CHAT_MODEL_CHAIN = \[([^\]]+)\];/);
  assert.ok(quickChain, 'CHAT_MODEL_CHAIN not found');
  assert.ok(quickChain[1].trim().startsWith('QUICK_MODEL'));
  assert.ok(!quickChain[1].includes('QUICK_MODEL, FALLBACK_MODEL'));
  assert.match(workerSource, /REASONING_DEADLINE_MS = 5000/);
  assert.ok(!workerSource.includes('FAST_REASONING_FIRST_TOKEN_TIMEOUT_MS'));
  assert.ok(!workerSource.includes("reasoningLevel === 'fast'"));
  assert.ok(!workerSource.includes("reasoningLevel === 'smart'"));
});

test('tier limits preserve the intended model chain selection', () => {
  const context = {
    ensureCoderDiffRule() {},
    ensureReasoningLevelInstruction() {},
    REASONING_LEVEL_CONFIG: {
      off: { effort: 'none' },
      diamond: { effort: 'high' }
    },
    THINK_MODEL_CHAIN: ['think-first'],
    CODER_MODEL_CHAIN: ['coder-first'],
    CHAT_MODEL_CHAIN: ['chat-first', 'primary'],
    NORMAL_MAX_TOKENS: 8000,
    DEEP_THINK_MAX_TOKENS: 6000
  };
  vm.createContext(context);
  vm.runInContext(`${extractFunction(workerSource, 'normalizeReasoningLevel')}\n${extractFunction(workerSource, 'applyTierLimits')}\nthis.applyTierLimits = applyTierLimits;`, context);
  const limits = { maxTokens: 8000, deepThinkMaxTokens: 6000 };
  for (const level of ['fast', 'smart', 'diamond']) {
    const reasoning = context.applyTierLimits({ messages: [], reasoningLevel: level }, limits);
    assert.equal(reasoning.reasoningLevel, 'diamond');
    assert.equal(reasoning.modelChain[0], 'think-first');
    assert.equal(reasoning.reasoningEnabled, true);
  }
  const off = context.applyTierLimits({ messages: [], reasoningLevel: 'off' }, limits);
  assert.equal(off.modelChain[0], 'chat-first');
  const diamond = context.applyTierLimits({ messages: [], reasoningLevel: 'diamond' }, limits);
  assert.equal(diamond.modelChain[0], 'think-first');
  const coder = context.applyTierLimits({ messages: [], reasoningLevel: 'off', coder: true }, limits);
  assert.equal(coder.modelChain[0], 'coder-first');
});
