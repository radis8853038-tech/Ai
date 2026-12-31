const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const appSource = fs.readFileSync('app.js', 'utf8');
const indexSource = fs.readFileSync('index.html', 'utf8');
const swSource = fs.readFileSync('sw.js', 'utf8');
const nodesSource = fs.readFileSync('public/js/studio-nodes.js', 'utf8');
const registrySource = fs.readFileSync('public/js/model-registry.js', 'utf8');
const blocksSource = fs.readFileSync('public/js/studio-blocks.js', 'utf8');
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

function loadStudioApi() {
  const context = { window: {} };
  vm.createContext(context);
  vm.runInContext(registrySource, context);
  context.window.QuasarModelRegistry = context.QuasarModelRegistry;
  vm.runInContext(blocksSource, context);
  context.window.QuasarStudioBlocks = context.QuasarStudioBlocks;
  vm.runInContext(nodesSource, context);
  return context.window.QuasarStudioNodes;
}

test('builder exposes the approved model registry and a valid initial graph', () => {
  const context = { window: {} };
  vm.createContext(context);
  vm.runInContext(registrySource, context);
  context.window.QuasarModelRegistry = context.QuasarModelRegistry;
  vm.runInContext(blocksSource, context);
  context.window.QuasarStudioBlocks = context.QuasarStudioBlocks;
  vm.runInContext(nodesSource, context);
  const api = context.window.QuasarStudioNodes;
  assert.equal(api.MODEL_OPTIONS.length, 44);
  assert.equal(new Set(api.MODEL_OPTIONS.map((model) => model.id)).size, 44);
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

test('palette contains 200 unique executable presets in seven categories', () => {
  const { BLOCK_LIBRARY, CATEGORY_DEFINITIONS } = require('../public/js/studio-blocks.js');
  assert.equal(BLOCK_LIBRARY.length, 200);
  assert.equal(new Set(BLOCK_LIBRARY.map((block) => block.id)).size, 200);
  assert.equal(new Set(BLOCK_LIBRARY.map((block) => block.label)).size, 200);
  assert.deepEqual(CATEGORY_DEFINITIONS.map((category) => BLOCK_LIBRARY.filter((block) => block.category === category.id).length), [10, 50, 30, 30, 30, 35, 15]);
  const executableTypes = new Set(['start', 'agent', 'search', 'rag', 'condition', 'switch', 'transform', 'output']);
  assert.ok(BLOCK_LIBRARY.every((block) => executableTypes.has(block.type) && block.config && block.label));
  for (const block of BLOCK_LIBRARY) {
    if (block.type === 'switch') assert.ok(block.config.cases.length > 0, `${block.id}: empty switch cases`);
    if (block.type === 'transform' && block.config.operation === 'template') assert.ok(String(block.config.template || '').trim(), `${block.id}: empty template`);
    if (block.type === 'transform' && block.config.operation === 'csv_generate') assert.ok(block.config.rows.length > 0, `${block.id}: empty CSV rows`);
  }
});

test('model registry applies hard multiplier grid and cheapest route deduplication', () => {
  const registry = require('../public/js/model-registry.js');
  assert.equal(registry.MODEL_REGISTRY.length, 44);
  assert.deepEqual(Array.from(new Set(registry.MODEL_REGISTRY.map((model) => model.multiplier))).sort((a, b) => a - b), [1, 2, 5, 10]);
  assert.ok(registry.MODEL_REGISTRY.every((model) => model.priceRubPerMillion > 0 && model.priceRubPerMillion <= 50 && typeof model.vision === 'boolean'));
  const duplicated = registry.dedupeModels([
    { id: 'route-b', routeGroup: 'same', label: 'B', priceRubPerMillion: 20, multiplier: 2 },
    { id: 'route-a', routeGroup: 'same', label: 'A', priceRubPerMillion: 10, multiplier: 1 }
  ]);
  assert.equal(duplicated.length, 1);
  assert.equal(duplicated[0].id, 'route-a');
});

test('model option labels use the clean three-parameter format', () => {
  const registry = require('../public/js/model-registry.js');
  const expected = new Map([
    ['deepseek-v4-pro', 'DeepSeek V4 Pro (x1 · Фото: Нет)'],
    ['glm-4-6v', 'GLM-4.6V (x1 · Фото: Да)'],
    ['haiku-5-5', 'Claude Haiku 5.5 (x2 · Фото: Да)'],
    ['sonnet-5-5', 'Claude Sonnet 5.5 (x5 · Фото: Да)'],
    ['opus-4-8', 'Claude Opus 4.8 (x10 · Фото: Нет)'],
    ['gemini-4-carbon-route-3', 'Gemini 4 Carbon (x10 · Фото: Да)']
  ]);
  for (const [id, label] of expected) assert.equal(registry.modelOptionLabel(registry.getModel(id)), label);
  for (const model of registry.MODEL_OPTIONS) {
    assert.match(model.optionLabel, /^.+\(x(?:1|2|5|10) · Фото: (?:Да|Нет)\)$/);
    assert.doesNotMatch(model.optionLabel, /₽|ID базовый|Только ревью|Аудио\/Видео/);
  }
});

test('detailed validator reports Vision, broken variables, and empty prompts', () => {
  const api = loadStudioApi();
  const graph = api.createInitialGraph();
  graph.nodes.find((node) => node.type === 'start').config.inputMode = 'image';
  const agent = graph.nodes.find((node) => node.type === 'agent');
  agent.config.model = 'opus-4-8';
  agent.config.prompt = '{{node_99.output}}';
  agent.config.systemPrompt = '   ';
  const errors = api.validateGraphDetailed(graph);
  assert.ok(errors.some((error) => error.code === 'VISION_UNSUPPORTED' && error.nodeId === agent.id));
  assert.ok(errors.some((error) => error.code === 'VARIABLE_UNKNOWN' && error.nodeId === agent.id));
  assert.ok(errors.some((error) => error.code === 'PROMPT_EMPTY' && error.nodeId === agent.id));
  assert.ok(errors.find((error) => error.code === 'VISION_UNSUPPORTED').fix.includes('Фото: Да'));
});

test('builder assets are wired in order and cached', () => {
  const nodesIndex = indexSource.indexOf('public/js/studio-nodes.js');
  const engineIndex = indexSource.indexOf('public/js/studio-engine.js');
  assert.ok(nodesIndex >= 0 && engineIndex > nodesIndex);
  assert.match(indexSource, /public\/studio\.css/);
  assert.match(indexSource, /public\/js\/model-registry\.js/);
  assert.match(indexSource, /public\/js\/studio-blocks\.js/);
  assert.match(swSource, /\/public\/js\/model-registry\.js/);
  assert.match(swSource, /\/public\/js\/studio-blocks\.js/);
  assert.match(swSource, /\/public\/js\/studio-nodes\.js/);
  assert.match(swSource, /\/public\/js\/studio-engine\.js/);
  assert.match(swSource, /\/public\/studio\.css/);
  assert.match(indexSource, /model-registry\.js\?v=3/);
  assert.match(indexSource, /studio-engine\.js\?v=3/);
  assert.match(indexSource, /app\.js\?v=162/);
  assert.match(indexSource, /studio\.css\?v=2/);
  assert.match(appSource, /window\.QuasarApp/);
  assert.match(appSource, /requestAgentWorkflow/);
  assert.match(engineSource, /опубликован в ваши чаты/);
});

test('runtime errors distinguish token and plan limits from provider overload', () => {
  const context = {};
  vm.createContext(context);
  vm.runInContext(`${extractFunction(engineSource, 'translateWorkflowError')}\nthis.translateWorkflowError = translateWorkflowError;`, context);
  const translate = context.translateWorkflowError;
  for (const code of ['FREE_TOKEN_POOL_EXHAUSTED', 'FREE_TOKEN_POOL_INSUFFICIENT']) {
    const result = translate({ code, status: 429, message: 'Недостаточно бесплатных токенов.' });
    assert.match(result.message, /токенов|балансе/i);
    assert.doesNotMatch(result.message, /провайдер/i);
    assert.match(result.fix, /множител|иксов|баланса/i);
  }
  const tokenLimit = translate({ code: 'WORKFLOW_TOKEN_LIMIT', status: 429, message: 'Превышен общий лимит токенов.' });
  assert.match(tokenLimit.message, /лимит токенов/i);
  assert.doesNotMatch(tokenLimit.message, /провайдер/i);
  const planLimit = translate({ code: 'WORKFLOW_LIMIT_EXCEEDED', status: 429, message: 'Дневной лимит тарифа недостаточен.' });
  assert.match(planLimit.message, /лимит тарифа/i);
  assert.doesNotMatch(planLimit.message, /провайдер/i);
  const provider = translate({ code: 'WORKFLOW_AGENT_ERROR', status: 429, message: 'Upstream rate limit' });
  assert.match(provider.message, /провайдер/i);
});

test('studio touch UX helpers enforce zoom bounds and wire geometry', () => {
  const context = {};
  vm.createContext(context);
  const source = [
    extractFunction(engineSource, 'clampZoom'),
    extractFunction(engineSource, 'wireGeometry')
  ].join('\n');
  vm.runInContext(`${source}\nthis.clampZoom = clampZoom; this.wireGeometry = wireGeometry;`, context);
  assert.equal(context.clampZoom(0.1), 0.35);
  assert.equal(context.clampZoom(3), 2);
  const geometry = context.wireGeometry({ x: 0, y: 0 }, { x: 100, y: 100 });
  assert.match(geometry.d, /M 0 0/);
  assert.ok(Number.isFinite(geometry.midX));
  assert.ok(Number.isFinite(geometry.midY));
});

test('studio touch UX assets are present and service worker cache is bumped', () => {
  assert.match(engineSource, /pointerCache/);
  assert.match(engineSource, /studio-block-catalog/);
  assert.match(engineSource, /studio-quick-run/);
  assert.match(engineSource, /autoLayout/);
  assert.match(engineSource, /fitGraph/);
  assert.match(engineSource, /temperature/);
  assert.match(swSource, /quasar-shell-v45/);
  assert.doesNotMatch(swSource, /quasar-shell-v44/);
});
