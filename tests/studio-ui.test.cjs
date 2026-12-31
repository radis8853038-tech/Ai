const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const appSource = fs.readFileSync('app.js', 'utf8');
const indexSource = fs.readFileSync('index.html', 'utf8');
const swSource = fs.readFileSync('sw.js', 'utf8');
const nodesSource = fs.readFileSync('public/js/studio-nodes.js', 'utf8');
const engineSource = fs.readFileSync('public/js/studio-engine.js', 'utf8');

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

function loadChatNormalization() {
  const context = {
    createId: () => 'generated-id',
    normalizeAttachment: () => null,
    normalizeAttachments: () => [],
    normalizeMessageVariants: () => [],
    syncActiveVariant: (message) => message,
    REASONING_LEVEL_CONFIG: { off: true, fast: true, smart: true, diamond: true },
    normalizeMessageSiteState: () => ({ siteStatus: 'idle', siteRequested: [], siteSources: [], siteErrors: [], connectionError: null })
  };
  vm.createContext(context);
  const source = [
    'normalizeAgentWorkflowId',
    'normalizeAgentWorkflow',
    'normalizeChats'
  ].map((name) => extractFunction(appSource, name)).join('\n');
  vm.runInContext(`${source}\nthis.normalizeChats = normalizeChats;`, context);
  return context;
}

test('builder exposes only the configured models and a valid initial graph', () => {
  const context = { window: {} };
  vm.createContext(context);
  vm.runInContext(nodesSource, context);
  const api = context.window.QuasarStudioNodes;
  assert.equal(api.MODEL_OPTIONS.length, 7);
  assert.equal(new Set(api.MODEL_OPTIONS.map((model) => model.id)).size, 7);
  assert.equal(api.validateGraph(api.createInitialGraph()), '');
  assert.ok(api.NODE_TYPES.agent.outputs.includes('search'));
  assert.ok(api.NODE_TYPES.agent.outputs.includes('knowledge'));
});

test('chat normalization preserves published workflow id and graph', () => {
  const context = loadChatNormalization();
  const graph = { nodes: [{ id: 'start', type: 'start', config: {} }], edges: [] };
  const [chat] = context.normalizeChats([{
    id: 'agent-7',
    title: 'Agent',
    messages: [],
    agentWorkflowId: '7',
    agentWorkflow: graph
  }]);
  assert.equal(chat.agentWorkflowId, 7);
  assert.equal(chat.agentWorkflow.nodes[0].id, 'start');
  const [invalid] = context.normalizeChats([{
    id: 'agent-8',
    messages: [],
    agentWorkflowId: 'not-a-number',
    agentWorkflow: { nodes: 'bad', edges: [] }
  }]);
  assert.equal(invalid.agentWorkflowId, null);
  assert.equal(invalid.agentWorkflow, null);
});

test('workflow SSE parser handles split events and errors', () => {
  const context = {};
  vm.createContext(context);
  vm.runInContext(`${extractFunction(appSource, 'createWorkflowEventParser')}\nthis.createWorkflowEventParser = createWorkflowEventParser;`, context);
  const events = [];
  const parser = context.createWorkflowEventParser((name, payload) => events.push({ name, payload }));
  parser.push('event: no');
  parser.push('de\ndata: {"type":"node","nodeId":"agent_1"}\n\nevent: done\nda');
  parser.push('ta: {"type":"done","output":"ok"}\n\n');
  parser.flush();
  assert.equal(events.length, 2);
  assert.equal(events[0].name, 'node');
  assert.equal(events[1].payload.output, 'ok');
});

test('builder reads the JSON-encoded server token', () => {
  const context = { localStorage: { getItem: () => JSON.stringify('integration-token') } };
  vm.createContext(context);
  vm.runInContext(`${extractFunction(engineSource, 'token')}\nthis.token = token;`, context);
  assert.equal(context.token(), 'integration-token');
});

test('builder assets are wired in order and cached', () => {
  const nodesIndex = indexSource.indexOf('public/js/studio-nodes.js');
  const engineIndex = indexSource.indexOf('public/js/studio-engine.js');
  assert.ok(nodesIndex >= 0 && engineIndex > nodesIndex);
  assert.match(indexSource, /public\/studio\.css/);
  assert.match(swSource, /\/public\/js\/studio-nodes\.js/);
  assert.match(swSource, /\/public\/js\/studio-engine\.js/);
  assert.match(swSource, /\/public\/studio\.css/);
  assert.match(appSource, /window\.QuasarApp/);
  assert.match(appSource, /requestAgentWorkflow/);
  assert.match(engineSource, /опубликован в ваши чаты/);
});
