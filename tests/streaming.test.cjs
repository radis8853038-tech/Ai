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

function loadRenderer() {
  let now = 0;
  const context = {
    streamMarkdownStates: new WeakMap(),
    activeGeneration: null,
    STREAM_REVEAL_CHARS_PER_SECOND: 1200,
    STREAM_MARKDOWN_RENDER_INTERVAL_MS: 32,
    cleanPublicAssistantText: (value) => String(value || ''),
    Date: { now: () => now },
    document: {
      createElement: () => ({ isConnected: true, textContent: '', className: '' })
    },
    renderMarkdownInto: (element, markdown) => {
      element.rendered = markdown;
      element.tail = null;
    }
  };
  vm.createContext(context);
  vm.runInContext(`${extractFunction(appSource, 'safeStreamLength')}\n${extractFunction(appSource, 'renderStreamingMarkdown')}\nthis.renderStreamingMarkdown = renderStreamingMarkdown;`, context);
  return {
    context,
    setNow(value) { now = value; },
    element() {
      return {
        rendered: '',
        tail: null,
        querySelector: () => null,
        append(tail) { tail.isConnected = true; this.tail = tail; },
        insertBefore(tail) { tail.isConnected = true; this.tail = tail; }
      };
    }
  };
}

test('streaming markdown reveals a large chunk gradually and finishes completely', () => {
  const { context, setNow, element } = loadRenderer();
  const target = element();
  const message = { id: 'message-1', content: 'abcdefghijklmnopqrstuvwxyz' };
  let result = context.renderStreamingMarkdown(target, message);
  assert.equal(target.rendered, message.content.slice(0, 20));
  assert.equal(result.pending, true);
  assert.ok(target.rendered.length < message.content.length);

  setNow(16);
  result = context.renderStreamingMarkdown(target, message);
  assert.equal(target.rendered, message.content.slice(0, 20));
  assert.equal(target.tail.textContent, 'uvwxyz');
  assert.equal(result.pending, true);

  setNow(32);
  result = context.renderStreamingMarkdown(target, message);
  assert.equal(target.rendered, message.content);

  message.content += ' split chunk arrives later';
  setNow(48);
  result = context.renderStreamingMarkdown(target, message);
  assert.ok(target.rendered.length < message.content.length);
  assert.equal(result.pending, true);

  for (let frame = 64; frame < 2000 && result.pending; frame += 16) {
    setNow(frame);
    result = context.renderStreamingMarkdown(target, message);
  }
  assert.equal(result.pending, false);
  assert.equal(target.rendered, message.content);
  assert.ok(!appSource.includes('STREAM_FAST_FORWARD_BACKLOG'));
});

test('continuation keeps the existing answer visible before revealing new text', () => {
  const { context, setNow, element } = loadRenderer();
  const target = element();
  const message = { id: 'message-2', content: 'hello continuation' };
  context.activeGeneration = { messageId: message.id, state: { initialContentLength: 5 } };
  let result = context.renderStreamingMarkdown(target, message);
  assert.equal(target.rendered, 'hello');
  assert.equal(result.pending, true);

  message.content = 'hello continuation answer';
  setNow(16);
  result = context.renderStreamingMarkdown(target, message);
  assert.equal(target.rendered, 'hello');
  assert.equal(target.tail.textContent, ' continuation answer');
  assert.equal(result.pending, true);
});
