const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const appSource = fs.readFileSync('app.js', 'utf8');
const workerSource = fs.readFileSync('worker.js', 'utf8');

function extractFunction(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `Missing function ${name}`);
  const brace = source.indexOf('{', start);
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

function loadTitleFunctions() {
  const context = {
    CHAT_TITLE_TAG: '[[TITLE:',
    applyModelChatTitle(chat, title) { chat.title = title; },
    appendReasoning(state, text) { state.reasoning = (state.reasoning || '') + text; },
    appendContent(state, text) {
      state.content = (state.content || '') + text;
      state.message.content = state.content;
    },
    finishReasoning() {},
    deduplicateRepeatedContent: (text) => text,
    finalizeMessageStats() {}
  };
  vm.createContext(context);
  vm.runInContext([
    extractFunction(appSource, 'checkTitleTag'),
    extractFunction(appSource, 'finalizeStream'),
    'this.checkTitleTag = checkTitleTag;',
    'this.finalizeStream = finalizeStream;'
  ].join('\n'), context);
  return context;
}

function makeState(pending) {
  return {
    pending,
    titleTagPending: true,
    inThink: false,
    content: '',
    reasoning: '',
    chat: {},
    message: {},
    allowReasoning: true,
    continuation: false
  };
}

test('extracts the title and removes the tag from pending content', () => {
  const context = loadTitleFunctions();
  const state = makeState('[[TITLE:Test chat]]\nHello');
  assert.equal(context.checkTitleTag(state), 'continue');
  assert.equal(state.chat.title, 'Test chat');
  assert.equal(state.pending, 'Hello');
  assert.equal(state.titleTagPending, false);
});

test('extracts the title after leading whitespace', () => {
  const context = loadTitleFunctions();
  const state = makeState('\n  [[TITLE:Test chat]]\nHello');
  assert.equal(context.checkTitleTag(state), 'continue');
  assert.equal(state.chat.title, 'Test chat');
  assert.equal(state.pending, 'Hello');
});

test('finalize removes the title tag from the visible message', () => {
  const context = loadTitleFunctions();
  const state = makeState('\n[[TITLE:Test chat]]\nHello');
  context.finalizeStream(state);
  assert.equal(state.chat.title, 'Test chat');
  assert.equal(state.content, 'Hello');
  assert.equal(state.message.content, 'Hello');
  assert.ok(!state.message.content.includes('[[TITLE:'));
});

test('title instructions require a title based on the message', () => {
  assert.match(appSource, /Короткое название по сути сообщения/);
  assert.match(workerSource, /Короткое название по сути сообщения/);
  assert.match(workerSource, /Short title based on the message/);
});
