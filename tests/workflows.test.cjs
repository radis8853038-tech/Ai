const test = require('node:test');
const assert = require('node:assert/strict');
const {
  WORKFLOW_MODELS,
  WORKFLOW_LIMITS,
  WorkflowError,
  normalizeWorkflowGraph,
  validateWorkflowGraph,
  substituteWorkflowVariables,
  workflowTokens,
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

test('only the seven configured real model IDs are exposed to the builder', () => {
  assert.equal(WORKFLOW_MODELS.length, 7);
  assert.equal(new Set(WORKFLOW_MODELS.map((model) => model.id)).size, 7);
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
