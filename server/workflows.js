const WORKFLOW_MODELS = [
  { id: 'gemini-2-5-flash-thinking', label: 'Gemini 2.5 Flash Thinking' },
  { id: 'deepseek-v4-pro', label: 'DeepSeek V4 Pro' },
  { id: 'deepseek-v4-1-flash', label: 'DeepSeek V4.1 Flash' },
  { id: 'deepseek-v4-1-flash-1214-route-2', label: 'DeepSeek V4.1 Flash 1214' },
  { id: 'deepseek-v4-1-flash-1017-route-2', label: 'DeepSeek V4.1 Flash 1017' },
  { id: 'qwen-3-8-flash', label: 'Qwen 3 8 Flash' },
  { id: 'glm-5-3-flash', label: 'GLM 5.3 Flash' }
];

const WORKFLOW_MODEL_IDS = new Set(WORKFLOW_MODELS.map((model) => model.id));
const WORKFLOW_NODE_TYPES = new Set(['start', 'agent', 'search', 'rag', 'condition', 'output']);
const WORKFLOW_PORTS = {
  start: { inputs: [], outputs: ['input'] },
  agent: { inputs: ['input'], outputs: ['output', 'search', 'knowledge', 'backup'] },
  search: { inputs: ['input'], outputs: ['text', 'results'] },
  rag: { inputs: ['input'], outputs: ['text'] },
  condition: { inputs: ['input'], outputs: ['true', 'false'] },
  output: { inputs: ['input'], outputs: [] }
};
const WORKFLOW_LIMITS = Object.freeze({
  maxNodes: 20,
  maxEdges: 40,
  maxSteps: 20,
  maxInputCharacters: 12000,
  maxOutputCharacters: 16000,
  maxAgentTokens: 1600,
  maxTotalTokens: 6400,
  maxSearchResults: 4,
  maxRagCharacters: 24000,
  timeoutMs: 120000
});
const WORKFLOW_REASONING_LEVELS = new Set(['off', 'fast', 'smart', 'diamond']);

class WorkflowError extends Error {
  constructor(code, message, status = 400, details = null) {
    super(message);
    this.name = 'WorkflowError';
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

function workflowObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function workflowText(value, maximum = 100000) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.slice(0, maximum);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value).slice(0, maximum);
  const serialized = JSON.stringify(value);
  return String(serialized || '').slice(0, maximum);
}

function normalizeWorkflowGraph(value) {
  const graph = workflowObject(value);
  const nodes = Array.isArray(graph.nodes) ? graph.nodes : [];
  const edges = Array.isArray(graph.edges) ? graph.edges : [];
  if (!nodes.length || nodes.length > WORKFLOW_LIMITS.maxNodes) {
    throw new WorkflowError('WORKFLOW_GRAPH_INVALID', `Граф должен содержать от 1 до ${WORKFLOW_LIMITS.maxNodes} блоков.`);
  }
  if (edges.length > WORKFLOW_LIMITS.maxEdges) {
    throw new WorkflowError('WORKFLOW_GRAPH_INVALID', `Граф не может содержать более ${WORKFLOW_LIMITS.maxEdges} соединений.`);
  }
  const ids = new Set();
  const normalizedNodes = nodes.map((rawNode, index) => {
    const node = workflowObject(rawNode);
    const id = String(node.id || '').trim();
    const type = String(node.type || '').trim();
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(id) || ids.has(id)) {
      throw new WorkflowError('WORKFLOW_NODE_INVALID', `Некорректный или повторяющийся идентификатор блока: ${id || index + 1}.`);
    }
    if (!WORKFLOW_NODE_TYPES.has(type)) {
      throw new WorkflowError('WORKFLOW_NODE_INVALID', `Неизвестный тип блока: ${type || 'пустой'}.`);
    }
    ids.add(id);
    const x = Number(node.x);
    const y = Number(node.y);
    return {
      id,
      type,
      x: Number.isFinite(x) ? Math.max(-10000, Math.min(10000, x)) : 0,
      y: Number.isFinite(y) ? Math.max(-10000, Math.min(10000, y)) : 0,
      config: workflowObject(node.config)
    };
  });
  const nodeMap = new Map(normalizedNodes.map((node) => [node.id, node]));
  const edgeIds = new Set();
  const normalizedEdges = edges.map((rawEdge, index) => {
    const edge = workflowObject(rawEdge);
    const source = String(edge.source || '').trim();
    const target = String(edge.target || '').trim();
    const sourcePort = String(edge.sourcePort || '').trim();
    const targetPort = String(edge.targetPort || '').trim();
    const sourceNode = nodeMap.get(source);
    const targetNode = nodeMap.get(target);
    if (!sourceNode || !targetNode || source === target) {
      throw new WorkflowError('WORKFLOW_EDGE_INVALID', `Соединение ${index + 1} ссылается на неизвестный или сам на себя блок.`);
    }
    if (!WORKFLOW_PORTS[sourceNode.type].outputs.includes(sourcePort)
      || !WORKFLOW_PORTS[targetNode.type].inputs.includes(targetPort)) {
      throw new WorkflowError('WORKFLOW_EDGE_INVALID', `Соединение ${index + 1} использует несуществующий порт.`);
    }
    const id = String(edge.id || `${source}:${sourcePort}->${target}:${targetPort}`);
    if (edgeIds.has(id)) throw new WorkflowError('WORKFLOW_EDGE_INVALID', 'Идентификаторы соединений должны быть уникальными.');
    edgeIds.add(id);
    return { id: id.slice(0, 120), source, sourcePort, target, targetPort };
  });
  const graphResult = { nodes: normalizedNodes, edges: normalizedEdges };
  validateWorkflowGraph(graphResult);
  return graphResult;
}

function validateWorkflowGraph(value) {
  const graph = workflowObject(value);
  const nodes = Array.isArray(graph.nodes) ? graph.nodes : [];
  const edges = Array.isArray(graph.edges) ? graph.edges : [];
  const nodeMap = new Map(nodes.map((node) => [node.id, node]));
  const adjacency = new Map(nodes.map((node) => [node.id, []]));
  const incoming = new Map(nodes.map((node) => [node.id, 0]));
  for (const edge of edges) {
    if (!nodeMap.has(edge.source) || !nodeMap.has(edge.target)) {
      throw new WorkflowError('WORKFLOW_EDGE_INVALID', 'Соединение ссылается на неизвестный блок.');
    }
    adjacency.get(edge.source).push(edge.target);
    incoming.set(edge.target, incoming.get(edge.target) + 1);
  }
  const queue = nodes.filter((node) => incoming.get(node.id) === 0).map((node) => node.id);
  const order = [];
  while (queue.length) {
    const id = queue.shift();
    order.push(id);
    for (const target of adjacency.get(id) || []) {
      incoming.set(target, incoming.get(target) - 1);
      if (incoming.get(target) === 0) queue.push(target);
    }
  }
  if (order.length !== nodes.length) {
    throw new WorkflowError('WORKFLOW_CYCLE', 'В графе есть цикл. Удалите замкнутое соединение.');
  }
  const starts = nodes.filter((node) => node.type === 'start');
  const outputs = nodes.filter((node) => node.type === 'output');
  if (starts.length !== 1) throw new WorkflowError('WORKFLOW_GRAPH_INVALID', 'В графе должен быть ровно один блок Старт.');
  if (!outputs.length) throw new WorkflowError('WORKFLOW_GRAPH_INVALID', 'Добавьте блок Финальный ответ.');
  for (const node of nodes) {
    if (node.type !== 'start' && !edges.some((edge) => edge.target === node.id)) {
      throw new WorkflowError('WORKFLOW_GRAPH_INVALID', `Блок ${node.id} не подключен ко входу.`);
    }
  }
  const reachable = new Set([starts[0].id]);
  for (const id of order) {
    if (!reachable.has(id)) continue;
    for (const edge of edges.filter((item) => item.source === id)) reachable.add(edge.target);
  }
  if (reachable.size !== nodes.length) {
    throw new WorkflowError('WORKFLOW_GRAPH_INVALID', 'Все блоки должны быть связаны со Стартом.');
  }
  return { order, starts: starts.map((node) => node.id), outputs: outputs.map((node) => node.id) };
}

function substituteWorkflowVariables(value, outputs, input = '') {
  if (typeof value === 'string') {
    return value.replace(/\{\{\s*([A-Za-z0-9_-]+)(?:\.([A-Za-z0-9_-]+))?\s*\}\}/g, (match, nodeId, port) => {
      if (!port && nodeId === 'input') return String(input || '');
      const nodeOutput = outputs.get(nodeId);
      if (!nodeOutput) return '';
      const selected = port ? nodeOutput[port] : nodeOutput.output ?? nodeOutput.text ?? nodeOutput.input ?? '';
      return typeof selected === 'string' ? selected : workflowText(selected);
    });
  }
  if (Array.isArray(value)) return value.map((item) => substituteWorkflowVariables(item, outputs, input));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, substituteWorkflowVariables(item, outputs, input)]));
  }
  return value;
}

function workflowStartInput(node, input) {
  const config = workflowObject(node && node.config);
  const files = Array.isArray(config.files) ? config.files.slice(0, 10) : [];
  const fileContext = files.map((file) => {
    const item = workflowObject(file);
    const name = workflowText(item.name || 'attachment', 255);
    const text = workflowText(item.text || '', 12000);
    return text ? `\n\n[FILE: ${name}]\n${text}` : '';
  }).join('');
  return workflowText(`${workflowText(input, WORKFLOW_LIMITS.maxInputCharacters)}${fileContext}`, WORKFLOW_LIMITS.maxInputCharacters);
}

function workflowTokens(usage, inputText = '', outputText = '') {
  const source = workflowObject(usage);
  const number = (value) => Number.isFinite(Number(value)) && Number(value) >= 0 ? Math.floor(Number(value)) : null;
  const prompt = number(source.prompt_tokens ?? source.promptTokens);
  const completion = number(source.completion_tokens ?? source.completionTokens);
  const reasoning = number(source.reasoning_tokens ?? source.reasoningTokens) || 0;
  const total = number(source.total_tokens ?? source.totalTokens ?? source.tokens);
  if (total !== null) return total;
  if (prompt !== null || completion !== null) return (prompt || 0) + (completion || 0) + reasoning;
  return Math.ceil((String(inputText || '').length + String(outputText || '').length) / 3.5);
}

function workflowCondition(node, inputText, outputs = new Map()) {
  const config = workflowObject(node.config);
  const operator = String(config.operator || 'contains');
  const expected = workflowText(substituteWorkflowVariables(config.value || '', outputs, inputText));
  const actual = String(inputText || '');
  let result = false;
  if (operator === 'notEmpty') result = actual.trim().length > 0;
  else if (operator === 'equals') result = actual.trim() === expected.trim();
  else if (operator === 'notContains') result = !actual.toLowerCase().includes(expected.toLowerCase());
  else result = actual.toLowerCase().includes(expected.toLowerCase());
  return result ? 'true' : 'false';
}

function chunkWorkflowText(text, size = 900) {
  const source = String(text || '').trim();
  if (!source) return [];
  const paragraphs = source.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
  const chunks = [];
  let current = '';
  const pushCurrent = () => {
    if (current) chunks.push(current);
    current = '';
  };
  for (const paragraph of paragraphs) {
    if (paragraph.length > size) {
      pushCurrent();
      for (let start = 0; start < paragraph.length && chunks.length < 30; start += size) {
        chunks.push(paragraph.slice(start, start + size));
      }
      continue;
    }
    pushCurrent();
    current = paragraph;
    if (chunks.length >= 30) break;
  }
  pushCurrent();
  return chunks.slice(0, 30);
}

function rankWorkflowChunks(query, documents) {
  const terms = String(query || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((term) => term.length > 2);
  return chunkWorkflowText(documents).map((text, index) => {
    const lower = text.toLowerCase();
    const score = terms.reduce((total, term) => total + (lower.includes(term) ? 1 : 0), 0);
    return { index, text, score };
  }).filter((chunk) => !terms.length || chunk.score > 0)
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .slice(0, 5)
    .map((chunk) => chunk.text)
    .join('\n\n---\n\n');
}

async function runWorkflow(graphValue, inputValue, options = {}) {
  const graph = normalizeWorkflowGraph(graphValue);
  const input = workflowText(inputValue, WORKFLOW_LIMITS.maxInputCharacters);
  const { order } = validateWorkflowGraph(graph);
  const nodeMap = new Map(graph.nodes.map((node) => [node.id, node]));
  const outputs = new Map();
  const activePorts = new Map();
  const events = [];
  let steps = 0;
  let totalTokens = 0;
  let totalInputCharacters = 0;
  let totalOutputCharacters = 0;
  const startedAt = Date.now();
  const deadline = Number.isFinite(Number(options.deadline)) ? Number(options.deadline) : startedAt + WORKFLOW_LIMITS.timeoutMs;
  const remainingMs = () => Math.max(1, deadline - Date.now());
  const emit = (event) => {
    events.push(event);
    if (typeof options.onEvent === 'function') options.onEvent(event);
  };
  const checkDeadline = () => {
    if (Date.now() > deadline) {
      throw new WorkflowError('WORKFLOW_TIMEOUT', 'Время выполнения агента истекло.', 504);
    }
    if (steps >= WORKFLOW_LIMITS.maxSteps) {
      throw new WorkflowError('WORKFLOW_STEP_LIMIT', `Превышен лимит в ${WORKFLOW_LIMITS.maxSteps} шагов.`, 429);
    }
  };
  const incomingFor = (nodeId) => graph.edges
    .filter((edge) => edge.target === nodeId && activePorts.get(edge.source)?.has(edge.sourcePort))
    .map((edge) => ({
      edge,
      value: outputs.get(edge.source)?.[edge.sourcePort] ?? ''
    }));
  const execute = async (node) => {
    checkDeadline();
    steps += 1;
    const incoming = incomingFor(node.id);
    const incomingText = incoming.map((item) => workflowText(item.value)).filter(Boolean).join('\n\n');
    const contextInput = node.type === 'start' ? workflowStartInput(node, input) : incomingText;
    emit({ type: 'node', nodeId: node.id, status: 'running', input: contextInput.slice(0, 4000) });
    let nodeOutput = {};
    let outputText = '';
    if (node.type === 'start') {
      nodeOutput = { input: contextInput, text: contextInput };
      outputText = contextInput;
      activePorts.set(node.id, new Set(['input']));
    } else if (node.type === 'agent') {
      const config = substituteWorkflowVariables(workflowObject(node.config), outputs, input);
      const model = String(config.model || '');
      if (!WORKFLOW_MODEL_IDS.has(model)) throw new WorkflowError('WORKFLOW_MODEL_INVALID', 'Выберите доступную реальную модель.');
      const reasoningLevel = WORKFLOW_REASONING_LEVELS.has(config.reasoningLevel) ? config.reasoningLevel : 'off';
      const maxTokens = Math.max(1, Math.min(WORKFLOW_LIMITS.maxAgentTokens, Math.floor(Number(config.maxTokens) || 800)));
      const requestedTokens = Math.floor(Number(config.maxTokens) || 800);
      if (requestedTokens > WORKFLOW_LIMITS.maxAgentTokens) {
        throw new WorkflowError('WORKFLOW_TOKEN_LIMIT', `Лимит токенов одного блока — ${WORKFLOW_LIMITS.maxAgentTokens}.`, 429);
      }
      const prompt = workflowText(config.prompt || incomingText, WORKFLOW_LIMITS.maxInputCharacters);
      const systemPrompt = workflowText(config.systemPrompt || 'Выполняй задачу пользователя точно и по существу.', 12000);
      const billingInput = `${systemPrompt}\n${prompt}`;
      const estimated = workflowTokens(null, billingInput, '') + maxTokens;
      if (totalTokens + estimated > WORKFLOW_LIMITS.maxTotalTokens) {
        throw new WorkflowError('WORKFLOW_TOKEN_LIMIT', 'Превышен общий лимит токенов агентного запуска.', 429);
      }
      const reservation = typeof options.reserveTokens === 'function'
        ? await options.reserveTokens(estimated, { nodeId: node.id, model, inputText: prompt })
        : null;
      try {
        if (typeof options.runAgent !== 'function') throw new WorkflowError('WORKFLOW_AGENT_UNAVAILABLE', 'AI-вызов не настроен.', 503);
        const result = await options.runAgent({
          nodeId: node.id,
          model,
          reasoningLevel,
          maxTokens,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: prompt }
          ]
        }, { timeoutMs: remainingMs() });
        checkDeadline();
        outputText = workflowText(result && result.text, WORKFLOW_LIMITS.maxOutputCharacters);
        if (!outputText.trim()) throw new WorkflowError('WORKFLOW_EMPTY_RESPONSE', 'Модель вернула пустой ответ.', 502);
        const usage = workflowTokens(result && result.usage, billingInput, outputText);
        totalTokens += usage;
        totalInputCharacters += billingInput.length;
        totalOutputCharacters += outputText.length;
        if (totalTokens > WORKFLOW_LIMITS.maxTotalTokens) {
          throw new WorkflowError('WORKFLOW_TOKEN_LIMIT', 'Фактическое использование превысило лимит токенов.', 429);
        }
        nodeOutput = { output: outputText, search: outputText, knowledge: outputText, backup: outputText };
        activePorts.set(node.id, new Set(['output', 'search', 'knowledge', 'backup']));
        if (typeof options.settleTokens === 'function') {
          await options.settleTokens(reservation, usage, { nodeId: node.id, model, status: 'success' });
        }
      } catch (error) {
        if (typeof options.settleTokens === 'function') {
          await options.settleTokens(reservation, 0, { nodeId: node.id, model, status: 'error' });
        }
        throw error;
      }
    } else if (node.type === 'search') {
      const config = substituteWorkflowVariables(workflowObject(node.config), outputs, input);
      const mode = config.mode === 'read' || config.url ? 'read' : 'search';
      if (mode === 'read') {
        if (typeof options.readUrl !== 'function') throw new WorkflowError('WORKFLOW_READER_UNAVAILABLE', 'Чтение сайта не настроено.', 503);
        const result = await options.readUrl(workflowText(config.url || incomingText, 2048), { timeoutMs: remainingMs() });
        checkDeadline();
        outputText = workflowText(result && result.text, WORKFLOW_LIMITS.maxOutputCharacters);
        nodeOutput = { text: outputText, results: [{ url: result.url || config.url, title: result.title || '' }] };
      } else {
        if (typeof options.searchWeb !== 'function') throw new WorkflowError('WORKFLOW_SEARCH_UNAVAILABLE', 'Поиск не настроен.', 503);
        const query = workflowText(config.query || incomingText, 500);
        if (!query.trim()) throw new WorkflowError('WORKFLOW_QUERY_REQUIRED', 'Укажите поисковый запрос.');
        const result = await options.searchWeb(query, { timeoutMs: remainingMs() });
        checkDeadline();
        let results = Array.isArray(result && result.results) ? result.results.slice(0, WORKFLOW_LIMITS.maxSearchResults) : [];
        const domains = String(config.domains || '').split(/[\s,]+/).map((item) => item.trim().toLowerCase()).filter(Boolean);
        if (domains.length) results = results.filter((item) => domains.some((domain) => String(item.url || '').toLowerCase().includes(domain)));
        outputText = results.map((item, index) => `${index + 1}. ${item.title || item.url || ''}\n${item.url || ''}\n${item.snippet || item.text || ''}`).join('\n\n');
        nodeOutput = { text: outputText, results };
      }
      activePorts.set(node.id, new Set(['text', 'results']));
    } else if (node.type === 'rag') {
      const config = substituteWorkflowVariables(workflowObject(node.config), outputs, input);
      const documents = workflowText(config.documents || incomingText, WORKFLOW_LIMITS.maxRagCharacters);
      const query = workflowText(config.query || input || incomingText, 1000);
      outputText = rankWorkflowChunks(query, documents);
      if (!outputText) throw new WorkflowError('WORKFLOW_RAG_EMPTY', 'В базе знаний нет подходящего текста.');
      nodeOutput = { text: outputText };
      activePorts.set(node.id, new Set(['text']));
    } else if (node.type === 'condition') {
      const selected = workflowCondition(node, incomingText || input, outputs);
      outputText = incomingText || input;
      nodeOutput = { [selected]: outputText };
      activePorts.set(node.id, new Set([selected]));
    } else if (node.type === 'output') {
      const config = substituteWorkflowVariables(workflowObject(node.config), outputs, input);
      outputText = workflowText(config.template || incomingText || input, WORKFLOW_LIMITS.maxOutputCharacters);
      nodeOutput = { output: outputText, text: outputText };
      activePorts.set(node.id, new Set([]));
    }
    if (totalOutputCharacters + outputText.length > WORKFLOW_LIMITS.maxOutputCharacters * 4) {
      throw new WorkflowError('WORKFLOW_OUTPUT_LIMIT', 'Слишком большой итоговый контекст запуска.', 429);
    }
    totalOutputCharacters += outputText.length;
    outputs.set(node.id, nodeOutput);
    emit({ type: 'node', nodeId: node.id, status: 'success', output: outputText.slice(0, 4000) });
    return nodeOutput;
  };
  for (const nodeId of order) {
    const node = nodeMap.get(nodeId);
    if (node.type !== 'start' && !incomingFor(nodeId).length) {
      emit({ type: 'node', nodeId, status: 'skipped' });
      continue;
    }
    await execute(node);
  }
  const outputNodes = graph.nodes.filter((node) => node.type === 'output' && outputs.has(node.id));
  if (!outputNodes.length) throw new WorkflowError('WORKFLOW_NO_OUTPUT', 'Финальный ответ не был достигнут.', 422);
  const result = {
    output: outputs.get(outputNodes[outputNodes.length - 1].id).output || '',
    outputs: Object.fromEntries(outputs),
    usage: {
      tokens: totalTokens,
      inputCharacters: totalInputCharacters,
      outputCharacters: totalOutputCharacters
    },
    steps,
    limits: WORKFLOW_LIMITS
  };
  emit({ type: 'done', ...result });
  return result;
}

module.exports = {
  WORKFLOW_MODELS,
  WORKFLOW_MODEL_IDS,
  WORKFLOW_LIMITS,
  WorkflowError,
  normalizeWorkflowGraph,
  validateWorkflowGraph,
  substituteWorkflowVariables,
  workflowTokens,
  workflowStartInput,
  rankWorkflowChunks,
  runWorkflow
};
