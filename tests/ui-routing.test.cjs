const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const appSource = fs.readFileSync('app.js', 'utf8');
const workerSource = fs.readFileSync('worker.js', 'utf8');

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

test('quick and fast reasoning use fast models and shorter deadlines', () => {
  const chain = workerSource.match(/const FAST_MODEL_CHAIN = \[([^\]]+)\];/);
  assert.ok(chain, 'FAST_MODEL_CHAIN not found');
  assert.ok(chain[1].trim().startsWith('FALLBACK_MODEL'));
  const quickChain = workerSource.match(/const CHAT_MODEL_CHAIN = \[([^\]]+)\];/);
  assert.ok(quickChain, 'CHAT_MODEL_CHAIN not found');
  assert.ok(quickChain[1].trim().startsWith('QUICK_MODEL'));
  assert.ok(!quickChain[1].includes('QUICK_MODEL, FALLBACK_MODEL'));
  assert.match(workerSource, /FAST_REASONING_FIRST_TOKEN_TIMEOUT_MS = 3000/);
  assert.match(workerSource, /REASONING_DEADLINE_MS = 5000/);
});

test('tier limits preserve the intended model chain selection', () => {
  const context = {
    ensureCoderDiffRule() {},
    ensureReasoningLevelInstruction() {},
    REASONING_LEVEL_CONFIG: {
      off: { effort: 'none' },
      fast: { effort: 'low' },
      smart: { effort: 'medium' },
      diamond: { effort: 'high' }
    },
    THINK_MODEL_CHAIN: ['think-first'],
    CODER_MODEL_CHAIN: ['coder-first'],
    FAST_MODEL_CHAIN: ['fast-first', 'primary'],
    CHAT_MODEL_CHAIN: ['chat-first', 'primary'],
    NORMAL_MAX_TOKENS: 8000,
    DEEP_THINK_MAX_TOKENS: 6000
  };
  vm.createContext(context);
  vm.runInContext(`${extractFunction(workerSource, 'applyTierLimits')}\nthis.applyTierLimits = applyTierLimits;`, context);
  const limits = { maxTokens: 8000, deepThinkMaxTokens: 6000 };
  const fast = context.applyTierLimits({ messages: [], reasoningLevel: 'fast' }, limits);
  assert.equal(fast.modelChain[0], 'fast-first');
  const off = context.applyTierLimits({ messages: [], reasoningLevel: 'off' }, limits);
  assert.equal(off.modelChain[0], 'chat-first');
  const diamond = context.applyTierLimits({ messages: [], reasoningLevel: 'diamond' }, limits);
  assert.equal(diamond.modelChain[0], 'think-first');
  const coder = context.applyTierLimits({ messages: [], reasoningLevel: 'off', coder: true }, limits);
  assert.equal(coder.modelChain[0], 'coder-first');
});
