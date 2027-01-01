const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const appSource = fs.readFileSync('app.js', 'utf8');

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

test('stream scheduler continues frames while content is pending', () => {
  const callbacks = [];
  let islandRenders = 0;
  const context = {
    renderFrame: null,
    activeGeneration: {},
    isGenerating: true,
    userScrolledUp: false,
    newContentWhileScrolledUp: false,
    renderDynamicIsland: () => { islandRenders += 1; },
    renderActiveStreamMessage: () => true,
    followStreamScroll() {},
    updateScrollControls() {},
    requestAnimationFrame(callback) {
      callbacks.push(callback);
      return callbacks.length;
    },
    cancelAnimationFrame() {}
  };
  vm.createContext(context);
  vm.runInContext(`${extractFunction(appSource, 'scheduleStreamRender')}\nthis.scheduleStreamRender = scheduleStreamRender;`, context);
  context.scheduleStreamRender();
  assert.equal(callbacks.length, 1);
  callbacks.shift()();
  assert.equal(islandRenders, 1);
  assert.equal(callbacks.length, 1);
  assert.notEqual(context.renderFrame, null);
});

test('drainStreamRender waits for the visible text to catch up', async () => {
  const message = { content: 'abc' };
  const state = { visibleLength: 1, renderedContent: 'a' };
  const context = {
    streamMarkdownStates: new WeakMap([[message, state]]),
    cleanPublicAssistantText: (value) => String(value || ''),
    scheduleStreamRender() {
      state.visibleLength = message.content.length;
      state.renderedContent = message.content;
    },
    setTimeout,
    setInterval,
    clearTimeout,
    clearInterval,
    Promise
  };
  vm.createContext(context);
  vm.runInContext(`${extractFunction(appSource, 'streamRenderPending')}\n${extractFunction(appSource, 'drainStreamRender')}\nthis.drainStreamRender = drainStreamRender;`, context);
  await context.drainStreamRender(message, { signal: { aborted: false } });
  assert.equal(state.visibleLength, 3);
  assert.equal(state.renderedContent, 'abc');
});
