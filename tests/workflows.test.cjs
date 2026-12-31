const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {
  WORKFLOW_MODELS,
  WORKFLOW_MODEL_IDS,
  WORKFLOW_LIMITS,
  WORKFLOW_NODE_TYPES,
  WORKFLOW_TRANSFORM_OPERATIONS,
  WorkflowError,
  normalizeWorkflowGraph,
  validateWorkflowGraph,
  validateWorkflowSemantics,
  substituteWorkflowVariables,
  workflowTokens,
  workflowTokenUsage,
  workflowCost,
  workflowImages,
  workflowStartInput,
  rankWorkflowChunks,
  runWorkflow
} = require('../server/workflows');

function graph(overrides = {}) {
  return {
    nodes: [
      { id: 'start', type: 'start', x: 0, y: 0, config: {} },
      { id: 'agent', type: 'agent', x: 200, y: 0, config: { model: WORKFLOW_MODELS[1].id, prompt: '{{start.input}}', maxTokens: 100 } },
      { id: 'search', type: 'search', x: 400, y: 0, config: { query: '{{agent.output}}' } },
      { id: 'output', type: 'output', x: 600, y: 0, config: { template: '{{search.text}}' } }
    ],
    edges: [
      { source: 'start', sourcePort: 'input', target: 'agent', targetPort: 'input' },
      { source: 'agent', sourcePort: 'search', target: 'search', targetPort: 'input' },
      { source: 'search', sourcePort: 'text', target: 'output', targetPort: 'input' }
    ],
    ...overrides
  };
}

test('only the approved real model registry is exposed to the builder', () => {
  assert.equal(WORKFLOW_MODELS.length, 44);
  assert.equal(new Set(WORKFLOW_MODELS.map((model) => model.id)).size, 44);
  assert.ok(WORKFLOW_MODELS.every((model) => model.id && model.label));
});

test('graph validation accepts a DAG and rejects cycles and disconnected nodes', () => {
  const normalized = normalizeWorkflowGraph(graph());
  assert.equal(validateWorkflowGraph(normalized).order.length, 4);
  const cyclic = graph();
  cyclic.edges.push({ source: 'output', sourcePort: 'input', target: 'start', targetPort: 'input' });
  assert.throws(() => normalizeWorkflowGraph(cyclic), (error) => error instanceof WorkflowError && error.code === 'WORKFLOW_EDGE_INVALID');
  const disconnected = graph();
  disconnected.nodes.push({ id: 'extra', type: 'rag', config: {} });
  assert.throws(() => normalizeWorkflowGraph(disconnected), (error) => error.code === 'WORKFLOW_GRAPH_INVALID');
});

test('a real cycle is rejected', () => {
  const value = graph();
  value.nodes = value.nodes.filter((node) => node.type !== 'output');
  value.edges = value.edges.filter((edge) => edge.target !== 'output');
  value.edges.push({ source: 'search', sourcePort: 'text', target: 'agent', targetPort: 'input' });
  assert.throws(() => normalizeWorkflowGraph(value), (error) => error.code === 'WORKFLOW_CYCLE');
});

test('variable substitution supports start input and node ports', () => {
  const outputs = new Map([
    ['start', { input: 'вопрос' }],
    ['agent', { output: 'ответ', search: 'поиск' }]
  ]);
  assert.equal(
    substituteWorkflowVariables('{{start.input}} / {{agent.output}} / {{agent.search}} / {{input}}', outputs, 'исходный'),
    'вопрос / ответ / поиск / исходный'
  );
  assert.equal(substituteWorkflowVariables('{{missing.output}}', outputs), '');
});

test('usage accounting prefers actual tokens and falls back to characters', () => {
  assert.equal(workflowTokens({ prompt_tokens: 10, completion_tokens: 20, reasoning_tokens: 2 }), 32);
  assert.equal(workflowTokens({ total_tokens: 99, prompt_tokens: 10 }), 99);
  assert.equal(workflowTokens(null, '1234', '56789'), 3);
});

test('RAG ranks relevant chunks without executing code', () => {
  const result = rankWorkflowChunks('кошки', 'собаки и птицы\n\nкошки спят');
  assert.match(result, /кошки спят/);
  assert.ok(!result.includes('собаки и птицы'));
});

test('workflow runs a three-block Agent to Search chain and emits inspector events', async () => {
  const events = [];
  const calls = [];
  const result = await runWorkflow(graph(), 'найди новости', {
    onEvent: (event) => events.push(event),
    runAgent: async (request) => {
      calls.push(request);
      return { text: 'свежие новости', usage: { total_tokens: 25 } };
    },
    searchWeb: async (query) => {
      calls.push({ query });
      return { results: [{ title: 'Новость', url: 'https://example.com/news', snippet: 'Текст' }] };
    }
  });
  assert.equal(calls[0].model, WORKFLOW_MODELS[1].id);
  assert.equal(calls[0].messages[1].content, 'найди новости');
  assert.equal(calls[1].query, 'свежие новости');
  assert.match(result.output, /Новость/);
  assert.equal(result.usage.tokens, 25);
  assert.ok(events.some((event) => event.type === 'node' && event.nodeId === 'agent' && event.status === 'running'));
  assert.ok(events.some((event) => event.type === 'done'));
});

test('workflow enforces model and token limits', async () => {
  const invalid = graph();
  invalid.nodes[1].config.model = 'invented-model';
  await assert.rejects(() => runWorkflow(invalid, 'test', { runAgent: async () => ({ text: 'x' }) }), (error) => error.code === 'WORKFLOW_MODEL_INVALID');
  const expensive = graph();
  expensive.nodes[1].config.maxTokens = WORKFLOW_LIMITS.maxTotalTokens + 1;
  await assert.rejects(() => runWorkflow(expensive, 'test', { runAgent: async () => ({ text: 'x' }) }), (error) => error.code === 'WORKFLOW_TOKEN_LIMIT');
});

test('Start includes bounded text files in the input passed to the next block', async () => {
  const value = graph();
  value.nodes[0].config.files = [
    { name: 'notes.txt', text: 'полезный контекст' },
    { name: 'empty.txt', text: '' }
  ];
  assert.match(workflowStartInput(value.nodes[0], 'вопрос'), /\[FILE: notes\.txt\]/);
  let agentInput = '';
  const result = await runWorkflow(value, 'вопрос', {
    runAgent: async (request) => {
      agentInput = request.messages[1].content;
      return { text: 'ответ', usage: { total_tokens: 10 } };
    },
    searchWeb: async () => ({ results: [] })
  });
  assert.match(agentInput, /полезный контекст/);
  assert.ok(result.usage.tokens > 0);
});

test('workflow deadline is enforced around upstream calls', async () => {
  await assert.rejects(() => runWorkflow(graph(), 'test', {
    deadline: Date.now() - 1,
    runAgent: async () => ({ text: 'unexpected' })
  }), (error) => error.code === 'WORKFLOW_TIMEOUT');
  await assert.rejects(() => runWorkflow(graph(), 'test', {
    deadline: Date.now() + 5,
    runAgent: async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      return { text: 'late', usage: { total_tokens: 5 } };
    }
  }), (error) => error.code === 'WORKFLOW_TIMEOUT');
});

test('all 200 presets map to implemented node types and transform operations', () => {
  const { BLOCK_LIBRARY } = require('../public/js/studio-blocks.js');
  const outputActions = new Set(['', 'download', 'preview', 'notebook', 'copy', 'print']);
  for (const block of BLOCK_LIBRARY) {
    assert.ok(WORKFLOW_NODE_TYPES.has(block.type), `${block.id}: ${block.type}`);
    if (block.type === 'transform') assert.ok(WORKFLOW_TRANSFORM_OPERATIONS.has(block.config.operation), `${block.id}: ${block.config.operation}`);
    if (block.type === 'agent') assert.ok(WORKFLOW_MODEL_IDS.has(block.config.model), `${block.id}: ${block.config.model}`);
    if (block.type === 'output') assert.ok(outputActions.has(block.config.action || ''), `${block.id}: ${block.config.action}`);
  }
});

test('worker workflow allowlist contains every approved model ID', () => {
  const source = fs.readFileSync('worker.js', 'utf8');
  for (const model of WORKFLOW_MODELS) assert.ok(source.includes(`'${model.id}'`), model.id);
});

test('registry prices, multipliers, and unverified base IDs are explicit', () => {
  assert.equal(WORKFLOW_LIMITS.maxCostRub, 20);
  assert.equal(WORKFLOW_MODELS.find((model) => model.id === 'haiku-5-5').multiplier, 2);
  assert.equal(WORKFLOW_MODELS.find((model) => model.id === 'sonnet-5-5').multiplier, 5);
  assert.equal(WORKFLOW_MODELS.find((model) => model.id === 'opus-4-8').multiplier, 10);
  assert.equal(WORKFLOW_MODELS.find((model) => model.id === 'gemini-4-carbon-route-3').idVerified, false);
  assert.ok(WORKFLOW_MODELS.every((model) => model.priceRubPerMillion <= 50));
});

test('token usage feeds multiplier billing and ruble cost accounting', async () => {
  const usage = workflowTokenUsage({ prompt_tokens: 100, completion_tokens: 50, reasoning_tokens: 25 });
  assert.equal(usage.totalTokens, 175);
  assert.equal(workflowCost(175, 'haiku-5-5'), 175 * 11 / 1000000);
  const value = graph();
  value.nodes[1].config.model = 'haiku-5-5';
  const reservations = [];
  const settlements = [];
  const result = await runWorkflow(value, 'test', {
    runAgent: async () => ({ text: 'answer', usage: { prompt_tokens: 100, completion_tokens: 50, reasoning_tokens: 25 } }),
    searchWeb: async () => ({ results: [{ title: 'result', url: 'https://example.com' }] }),
    reserveTokens: async (amount) => {
      reservations.push(amount);
      return { userId: 1, amount };
    },
    settleTokens: async (reservation, amount) => settlements.push(amount)
  });
  assert.equal(result.usage.tokens, 175);
  assert.equal(result.usage.balanceTokens, 350);
  assert.equal(result.usage.costRub, Number((175 * 11 / 1000000).toFixed(6)));
  assert.ok(reservations.every((amount) => amount % 2 === 0));
  assert.deepEqual(settlements, [350]);
});

test('Vision validation and image payload normalization are enforced', async () => {
  const value = graph();
  value.nodes[0].config.inputMode = 'image';
  value.nodes[1].config.model = 'opus-4-8';
  assert.throws(() => normalizeWorkflowGraph(value), (error) => error.code === 'WORKFLOW_VISION_UNSUPPORTED');
  const images = workflowImages([{ name: 'pixel.png', dataUrl: 'data:image/png;base64,iVBORw0KGgo=' }]);
  assert.equal(images.length, 1);
  assert.equal(images[0].mime, 'image/png');
  assert.equal(workflowImages([{ dataUrl: 'https://example.com/image.png' }]).length, 0);
});

test('semantic validator rejects bad Reader URLs and missing domains', () => {
  const badUrl = graph();
  badUrl.nodes[2].config = { mode: 'read', url: 'not-a-url' };
  assert.throws(() => normalizeWorkflowGraph(badUrl), (error) => error.code === 'WORKFLOW_URL_INVALID');
  const noDomains = graph();
  noDomains.nodes[2].config = { query: 'test', requireDomains: true, domains: '' };
  assert.throws(() => normalizeWorkflowGraph(noDomains), (error) => error.code === 'WORKFLOW_DOMAINS_REQUIRED');
});

test('deterministic transform and switch nodes execute without code sandbox', async () => {
  const value = {
    nodes: [
      { id: 'start', type: 'start', config: {} },
      { id: 'transform', type: 'transform', config: { operation: 'json_parse' } },
      { id: 'switch', type: 'switch', config: { cases: [{ value: 'default', port: 'case_2', default: true }] } },
      { id: 'output', type: 'output', config: { template: '{{switch.case_2}}' } }
    ],
    edges: [
      { source: 'start', sourcePort: 'input', target: 'transform', targetPort: 'input' },
      { source: 'transform', sourcePort: 'text', target: 'switch', targetPort: 'input' },
      { source: 'switch', sourcePort: 'case_2', target: 'output', targetPort: 'input' }
    ]
  };
  const result = await runWorkflow(value, '{"a":1}');
  assert.match(result.output, /"a": 1/);
});

test('For Each preserves item and index variables and caps iterations at ten', async () => {
  const value = {
    nodes: [
      { id: 'start', type: 'start', config: {} },
      { id: 'loop', type: 'transform', config: { operation: 'for_each', delimiter: ',', itemTemplate: '{{index}}:{{item}}' } },
      { id: 'output', type: 'output', config: { template: '{{loop.text}}' } }
    ],
    edges: [
      { source: 'start', sourcePort: 'input', target: 'loop', targetPort: 'input' },
      { source: 'loop', sourcePort: 'text', target: 'output', targetPort: 'input' }
    ]
  };
  const input = Array.from({ length: 12 }, (_, index) => `item${index + 1}`).join(',');
  const result = await runWorkflow(value, input);
  assert.match(result.output, /1:item1/);
  assert.match(result.output, /10:item10/);
  assert.ok(!result.output.includes('item11'));
});

test('condition blocks execute only the selected branch', async () => {
  const value = {
    nodes: [
      { id: 'start', type: 'start', config: {} },
      { id: 'condition', type: 'condition', config: { operator: 'contains', value: 'да' } },
      { id: 'yes', type: 'output', config: { template: 'yes {{condition.true}}' } },
      { id: 'no', type: 'output', config: { template: 'no {{condition.false}}' } }
    ],
    edges: [
      { source: 'start', sourcePort: 'input', target: 'condition', targetPort: 'input' },
      { source: 'condition', sourcePort: 'true', target: 'yes', targetPort: 'input' },
      { source: 'condition', sourcePort: 'false', target: 'no', targetPort: 'input' }
    ]
  };
  const events = [];
  const result = await runWorkflow(value, 'да', { onEvent: (event) => events.push(event) });
  assert.equal(result.output, 'yes да');
  assert.ok(events.some((event) => event.nodeId === 'no' && event.status === 'skipped'));
});

test('agent temperature is forwarded to the upstream request', async () => {
  const value = graph();
  value.nodes[1].config.temperature = 0.2;
  let captured;
  await runWorkflow(value, 'test', {
    runAgent: async (request) => {
      captured = request;
      return { text: 'answer', usage: { total_tokens: 10 } };
    },
    searchWeb: async () => ({ results: [] })
  });
  assert.equal(captured.temperature, 0.2);
});
