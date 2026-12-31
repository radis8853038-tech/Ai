const { MODEL_REGISTRY, dedupeModels, getModel } = require('../public/js/model-registry.js');

const WORKFLOW_MODELS = dedupeModels(MODEL_REGISTRY);

const WORKFLOW_MODEL_IDS = new Set(WORKFLOW_MODELS.map((model) => model.id));
const WORKFLOW_NODE_TYPES = new Set(['start', 'agent', 'search', 'rag', 'condition', 'switch', 'transform', 'output']);
const WORKFLOW_PORTS = {
  start: { inputs: [], outputs: ['input'] },
  agent: { inputs: ['input'], outputs: ['output', 'search', 'knowledge', 'backup'] },
  search: { inputs: ['input'], outputs: ['text', 'results'] },
  rag: { inputs: ['input'], outputs: ['text'] },
  condition: { inputs: ['input'], outputs: ['true', 'false'] },
  switch: { inputs: ['input'], outputs: ['case_1', 'case_2', 'case_3', 'case_4', 'case_5'] },
  transform: { inputs: ['input'], outputs: ['text', 'output', 'results'] },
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
  maxCostRub: 20,
  maxSearchResults: 4,
  maxRagCharacters: 24000,
  timeoutMs: 120000
});
const WORKFLOW_REASONING_LEVELS = new Set(['off', 'fast', 'smart', 'diamond']);
const WORKFLOW_TRANSFORM_OPERATIONS = new Set([
  'template', 'merge', 'json_parse', 'json_build', 'json_minify', 'json_csv', 'regex_extract', 'find_replace',
  'markdown_html', 'html_markdown', 'escape_html', 'split_text', 'count', 'csv_parse', 'csv_generate',
  'extract_links', 'extract_emails', 'extract_phones', 'extract_numbers', 'upper', 'lower', 'trim', 'stopwords',
  'dedupe', 'compress', 'for_each', 'diff'
]);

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

function workflowSemanticError(code, message, nodeId) {
  const error = new WorkflowError(code, message, 400);
  error.nodeId = nodeId;
  return error;
}

function workflowConfigStrings(value, visit) {
  if (typeof value === 'string') visit(value);
  else if (Array.isArray(value)) value.forEach((item) => workflowConfigStrings(item, visit));
  else if (value && typeof value === 'object') Object.values(value).forEach((item) => workflowConfigStrings(item, visit));
}

function validateWorkflowSemantics(graph) {
  const nodeMap = new Map(graph.nodes.map((node) => [node.id, node]));
  const incoming = new Map(graph.nodes.map((node) => [node.id, []]));
  for (const edge of graph.edges) incoming.get(edge.target).push(edge.source);
  const hasImageInput = (nodeId, seen = new Set()) => {
    if (seen.has(nodeId)) return false;
    seen.add(nodeId);
    const node = nodeMap.get(nodeId);
    if (!node) return false;
    const config = workflowObject(node.config);
    if ((node.type === 'start' && config.inputMode === 'image') || config.inputMode === 'image'
      || (Array.isArray(config.images) && config.images.length)) return true;
    return incoming.get(nodeId).some((source) => hasImageInput(source, new Set(seen)));
  };
  for (const node of graph.nodes) {
    const config = workflowObject(node.config);
    if (node.type === 'agent') {
      if ((typeof config.systemPrompt === 'string' && !config.systemPrompt.trim())
        || (typeof config.prompt === 'string' && !config.prompt.trim())) {
        throw workflowSemanticError('WORKFLOW_PROMPT_EMPTY', 'Системный и пользовательский промпт агента не должны быть пустыми.', node.id);
      }
      const model = getModel(config.model);
      if (!model) throw workflowSemanticError('WORKFLOW_MODEL_INVALID', 'Выберите доступную реальную модель.', node.id);
      if (model.reviewOnly && !/review|ревью|критик|охотник|фактчекер|проверка/i.test(`${config.specialization || ''} ${config.blockLabel || ''}`)) {
        throw workflowSemanticError('WORKFLOW_REVIEW_ONLY', `${model.label} доступна только для ревью.`, node.id);
      }
      if (hasImageInput(node.id) && !model.vision) {
        throw workflowSemanticError('WORKFLOW_VISION_UNSUPPORTED', `${model.label} не поддерживает изображения. Выберите модель с Фото: Да или отключите вход изображения.`, node.id);
      }
    }
    if (node.type === 'search') {
      if (config.url) {
        try {
          const url = new URL(String(config.url));
          if (!['http:', 'https:'].includes(url.protocol)) throw new Error('protocol');
        } catch (error) {
          throw workflowSemanticError('WORKFLOW_URL_INVALID', 'Укажите корректный HTTP/HTTPS URL страницы.', node.id);
        }
      }
      if ((config.mode === 'read' || config.requireReader) && !String(config.url || '').trim()) {
        throw workflowSemanticError('WORKFLOW_URL_REQUIRED', 'Для чтения страницы укажите URL.', node.id);
      }
      if (config.requireDomains && !String(config.domains || '').trim()) {
        throw workflowSemanticError('WORKFLOW_DOMAINS_REQUIRED', 'Укажите хотя бы один домен через запятую.', node.id);
      }
    }
    if (node.type === 'transform' && config.operation === 'regex_extract' && !String(config.pattern || '').trim()) {
      throw workflowSemanticError('WORKFLOW_REGEX_REQUIRED', 'Для Regex-экстрактора укажите pattern.', node.id);
    }
    workflowConfigStrings(config, (text) => {
      for (const match of text.matchAll(/\{\{\s*([A-Za-z0-9_-]+)(?:\.([A-Za-z0-9_-]+))?\s*\}\}/g)) {
        const [, nodeId, port] = match;
        if (nodeId === 'input') continue;
        if (node.type === 'transform' && config.operation === 'for_each' && (nodeId === 'item' || nodeId === 'index')) continue;
        const target = nodeMap.get(nodeId);
        if (!target) throw workflowSemanticError('WORKFLOW_VARIABLE_UNKNOWN', `Переменная ${match[0]} ссылается на отсутствующий блок ${nodeId}.`, node.id);
        if (port && !WORKFLOW_PORTS[target.type].outputs.includes(port)) {
          throw workflowSemanticError('WORKFLOW_VARIABLE_PORT', `У блока ${nodeId} нет порта ${port}.`, node.id);
        }
      }
    });
  }
  return true;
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
  validateWorkflowSemantics(graphResult);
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
      if (!port && (nodeId === 'item' || nodeId === 'index')) return match;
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

function workflowTokenUsage(usage, inputText = '', outputText = '') {
  const source = workflowObject(usage);
  const number = (value) => Number.isFinite(Number(value)) && Number(value) >= 0 ? Math.floor(Number(value)) : null;
  const inputTokens = number(source.prompt_tokens ?? source.promptTokens);
  const outputTokens = number(source.completion_tokens ?? source.completionTokens);
  const reasoningTokens = number(source.reasoning_tokens ?? source.reasoningTokens) || 0;
  const reportedTotal = number(source.total_tokens ?? source.totalTokens ?? source.tokens);
  const fallbackInput = Math.ceil(String(inputText || '').length / 3.5);
  const fallbackOutput = Math.ceil(String(outputText || '').length / 3.5);
  const totalTokens = reportedTotal !== null
    ? reportedTotal
    : inputTokens !== null || outputTokens !== null
      ? (inputTokens || 0) + (outputTokens || 0) + reasoningTokens
      : Math.ceil((String(inputText || '').length + String(outputText || '').length) / 3.5);
  return {
    inputTokens: inputTokens === null ? fallbackInput : inputTokens,
    outputTokens: outputTokens === null ? fallbackOutput : outputTokens,
    reasoningTokens,
    totalTokens
  };
}

function workflowTokens(usage, inputText = '', outputText = '') {
  return workflowTokenUsage(usage, inputText, outputText).totalTokens;
}

function workflowCost(tokens, model) {
  const registryModel = getModel(model);
  if (!registryModel) throw new WorkflowError('WORKFLOW_MODEL_INVALID', 'Выберите доступную реальную модель.');
  return Math.max(0, Number(tokens) || 0) * Number(registryModel.priceRubPerMillion) / 1000000;
}

function workflowCondition(node, inputText, outputs = new Map()) {
  const config = workflowObject(node.config);
  const operator = String(config.operator || 'contains');
  const expected = workflowText(substituteWorkflowVariables(config.value || '', outputs, inputText));
  const actual = String(inputText || '');
  let result = false;
  if (operator === 'notEmpty') result = actual.trim().length > 0;
  else if (operator === 'lengthGt') result = actual.length > (Number(expected) || 0);
  else if (operator === 'lengthLt') result = actual.length < (Number(expected) || 0);
  else if (operator === 'jsonField') {
    try {
      const parsed = JSON.parse(actual);
      const [field, ...rest] = String(expected || '').split('=');
      const value = field ? parsed && parsed[field] : undefined;
      result = rest.length ? String(value ?? '') === rest.join('=') : Boolean(value);
    } catch (error) { result = false; }
  }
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

function workflowImages(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 4).map((image) => {
    const item = workflowObject(image);
    const dataUrl = String(item.dataUrl || item.url || '');
    const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(dataUrl);
    if (!match || dataUrl.length > 4 * 1024 * 1024) return null;
    return {
      name: workflowText(item.name || 'image', 255),
      mime: match[1].toLowerCase(),
      dataUrl
    };
  }).filter(Boolean);
}

function workflowTransform(node, inputText, outputs, input) {
  const config = substituteWorkflowVariables(workflowObject(node.config), outputs, input);
  const operation = String(config.operation || 'template');
  if (!WORKFLOW_TRANSFORM_OPERATIONS.has(operation)) throw new WorkflowError('WORKFLOW_TRANSFORM_CONFIG', `Неизвестная операция ${operation}.`);
  const source = String(inputText || '');
  const jsonText = (value) => typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  if (operation === 'json_parse') {
    try {
      const parsed = JSON.parse(source);
      return { text: jsonText(parsed), output: jsonText(parsed), results: [parsed] };
    } catch (error) {
      throw new WorkflowError('WORKFLOW_JSON_INVALID', 'Вход не является корректным JSON.');
    }
  }
  if (operation === 'json_build') {
    const fields = workflowObject(config.fields);
    const value = Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, substituteWorkflowVariables(field, outputs, input)]));
    return { text: jsonText(value), output: jsonText(value), results: [value] };
  }
  if (operation === 'regex_extract' || operation === 'extract_links' || operation === 'extract_emails' || operation === 'extract_phones' || operation === 'extract_numbers') {
    const patterns = {
      extract_links: /https?:\/\/[^\s<>"']+/gi,
      extract_emails: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
      extract_phones: /\+?\d[\d\s()-]{7,}\d/g,
      extract_numbers: /-?\d+(?:[.,]\d+)?/g
    };
    let regex;
    try { regex = patterns[operation] || new RegExp(String(config.pattern || ''), String(config.flags || 'g')); } catch (error) {
      throw new WorkflowError('WORKFLOW_REGEX_INVALID', 'Некорректное regular expression.');
    }
    const matches = Array.from(source.matchAll(regex)).map((match) => match[1] || match[0]).filter(Boolean).slice(0, 100);
    return { text: matches.join('\n'), output: matches.join('\n'), results: matches };
  }
  if (operation === 'find_replace') {
    const find = String(config.find || '');
    const replacement = String(config.replace || '');
    if (!find) throw new WorkflowError('WORKFLOW_TRANSFORM_CONFIG', 'Укажите строку поиска.');
    let output;
    if (config.regex === true) {
      try { output = source.replace(new RegExp(find, String(config.flags || 'g')), replacement); } catch (error) {
        throw new WorkflowError('WORKFLOW_REGEX_INVALID', 'Некорректное regular expression.');
      }
    } else output = source.split(find).join(replacement);
    return { text: output, output, results: [output] };
  }
  if (operation === 'markdown_html') {
    const escape = (value) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const html = source.split(/\n{2,}/).map((paragraph) => {
      const text = escape(paragraph).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>');
      return `<p>${text}</p>`;
    }).join('\n');
    return { text: html, output: html, results: [html] };
  }
  if (operation === 'html_markdown') {
    const output = source.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n\n').replace(/<[^>]+>/g, '')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim();
    return { text: output, output, results: [output] };
  }
  if (operation === 'split_text') {
    const parts = source.split(String(config.delimiter || '\n')).map((part) => part.trim()).filter(Boolean).slice(0, 100);
    const index = Math.max(0, Math.floor(Number(config.index) || 0));
    const output = parts[index] || '';
    return { text: output, output, results: parts };
  }
  if (operation === 'count') {
    const metric = String(config.metric || 'characters');
    const value = metric === 'tokens' ? workflowTokens(null, source, '') : metric === 'words' ? source.trim().split(/\s+/).filter(Boolean).length : metric === 'lines' ? source.split('\n').length : source.length;
    return { text: String(value), output: String(value), results: [{ metric, value }] };
  }
  if (operation === 'csv_parse' || operation === 'csv_generate') {
    if (operation === 'csv_generate') {
      const rows = Array.isArray(config.rows) ? config.rows.slice(0, 100) : [];
      const output = rows.map((row) => (Array.isArray(row) ? row : [row]).map((cell) => `"${String(cell ?? '').replaceAll('"', '""')}"`).join(',')).join('\n');
      return { text: output, output, results: rows };
    }
    const rows = source.split(/\r?\n/).filter(Boolean).slice(0, 100).map((line) => line.split(',').map((cell) => cell.trim().replace(/^"|"$/g, '')));
    return { text: jsonText(rows), output: jsonText(rows), results: rows };
  }
  if (operation === 'for_each') {
    let items;
    try { items = Array.isArray(JSON.parse(source)) ? JSON.parse(source) : source.split(String(config.delimiter || '\n')); } catch (error) { items = source.split(String(config.delimiter || '\n')); }
    items = items.map((item) => String(item).trim()).filter(Boolean).slice(0, 10);
    const results = items.map((item, index) => String(config.itemTemplate || '{{item}}').replaceAll('{{item}}', item).replaceAll('{{index}}', String(index + 1)));
    return { text: results.join('\n'), output: results.join('\n'), results };
  }
  if (operation === 'dedupe') {
    const output = Array.from(new Set(source.split('\n').map((line) => line.trim()).filter(Boolean))).join('\n');
    return { text: output, output, results: [output] };
  }
  if (operation === 'compress') {
    const maximum = Math.max(1, Math.min(24000, Math.floor(Number(config.maxCharacters) || 4000)));
    const output = source.slice(0, maximum);
    return { text: output, output, results: [output] };
  }
  if (operation === 'upper' || operation === 'lower' || operation === 'trim') {
    const output = operation === 'upper' ? source.toUpperCase() : operation === 'lower' ? source.toLowerCase() : source.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    return { text: output, output, results: [output] };
  }
  if (operation === 'stopwords') {
    const stopwords = new Set(['и', 'в', 'во', 'не', 'что', 'он', 'на', 'с', 'по', 'для', 'the', 'and', 'of', 'to', 'in', 'is']);
    const output = source.split(/\s+/).filter((word) => word && !stopwords.has(word.toLowerCase())).join(' ');
    return { text: output, output, results: [output] };
  }
  if (operation === 'json_csv') {
    let rows;
    try { rows = JSON.parse(source); } catch (error) { throw new WorkflowError('WORKFLOW_JSON_INVALID', 'Вход не является корректным JSON.'); }
    if (!Array.isArray(rows)) throw new WorkflowError('WORKFLOW_JSON_INVALID', 'Для CSV нужен JSON-массив объектов.');
    const columns = Array.from(new Set(rows.flatMap((row) => row && typeof row === 'object' ? Object.keys(row) : []))).slice(0, 50);
    const quote = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`;
    const output = [columns.map(quote).join(','), ...rows.map((row) => columns.map((column) => quote(row && row[column])).join(','))].join('\n');
    return { text: output, output, results: rows.slice(0, 100) };
  }
  if (operation === 'escape_html') {
    const output = source.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    return { text: output, output, results: [output] };
  }
  if (operation === 'json_minify') {
    let output;
    try { output = JSON.stringify(JSON.parse(source)); } catch (error) { throw new WorkflowError('WORKFLOW_JSON_INVALID', 'Вход не является корректным JSON.'); }
    return { text: output, output, results: [output] };
  }
  if (operation === 'diff') {
    const left = source.split('\n');
    const right = String(config.other || '').split('\n');
    const output = [...left.map((line) => `− ${line}`), ...right.map((line) => `+ ${line}`)].join('\n');
    return { text: output, output, results: [output] };
  }
  if (operation === 'merge' || operation === 'template') {
    const output = operation === 'merge' ? source : workflowText(substituteWorkflowVariables(config.template || '{{input}}', outputs, input), WORKFLOW_LIMITS.maxOutputCharacters);
    return { text: output, output, results: [output] };
  }
  throw new WorkflowError('WORKFLOW_TRANSFORM_CONFIG', `Неизвестная операция ${operation}.`);
}

function workflowSwitch(node, inputText, outputs, input) {
  const config = substituteWorkflowVariables(workflowObject(node.config), outputs, input);
  const cases = Array.isArray(config.cases) ? config.cases.slice(0, 5) : [];
  const actual = String(inputText || '').trim();
  const selected = cases.find((item, index) => String(item && (item.value ?? item.key) || `case_${index + 1}`) === actual);
  const fallback = cases.find((item) => item && item.default === true);
  const chosen = selected || fallback || cases[0];
  const index = Math.max(0, cases.indexOf(chosen));
  const port = chosen && /^case_[1-5]$/.test(String(chosen.port || '')) ? String(chosen.port) : `case_${Math.min(5, index + 1)}`;
  return { port, text: String(inputText || '') };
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
  let totalBalanceTokens = 0;
  let totalCostRub = 0;
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalReasoningTokens = 0;
  let totalInputCharacters = 0;
  let totalOutputCharacters = 0;
  const inputImages = workflowImages(options.inputImages);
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
  const incomingImagesFor = (nodeId) => graph.edges
    .filter((edge) => edge.target === nodeId && activePorts.get(edge.source)?.has(edge.sourcePort))
    .flatMap((edge) => outputs.get(edge.source)?.images || []);
  const execute = async (node) => {
    checkDeadline();
    steps += 1;
    const incoming = incomingFor(node.id);
    const incomingText = incoming.map((item) => workflowText(item.value)).filter(Boolean).join('\n\n');
    const contextImages = node.type === 'start' ? inputImages : incomingImagesFor(node.id);
    const imageText = contextImages.map((image) => `\n[IMAGE: ${image.name}]`).join('');
    const contextInput = node.type === 'start'
      ? workflowText(`${workflowStartInput(node, input)}${imageText}`, WORKFLOW_LIMITS.maxInputCharacters)
      : incomingText;
    emit({ type: 'node', nodeId: node.id, status: 'running', input: contextInput.slice(0, 4000) });
    let nodeOutput = {};
    let outputText = '';
    if (node.type === 'start') {
      nodeOutput = { input: contextInput, text: contextInput, images: contextImages };
      outputText = contextInput;
      activePorts.set(node.id, new Set(['input']));
    } else if (node.type === 'agent') {
      const config = substituteWorkflowVariables(workflowObject(node.config), outputs, input);
      const model = String(config.model || '');
      if (!WORKFLOW_MODEL_IDS.has(model)) throw new WorkflowError('WORKFLOW_MODEL_INVALID', 'Выберите доступную реальную модель.');
      const modelConfig = getModel(model);
      if (contextImages.length && !modelConfig.vision) {
        throw new WorkflowError('WORKFLOW_VISION_UNSUPPORTED', `${modelConfig.label} не поддерживает изображения. Выберите модель с Фото: Да или отключите вход изображения.`, 400, { nodeId: node.id, model });
      }
      const reasoningLevel = WORKFLOW_REASONING_LEVELS.has(config.reasoningLevel) ? config.reasoningLevel : 'off';
      const parsedTemperature = Number(config.temperature ?? 0.65);
      const temperature = Number.isFinite(parsedTemperature) ? Math.max(0, Math.min(2, parsedTemperature)) : 0.65;
      const maxTokens = Math.max(1, Math.min(WORKFLOW_LIMITS.maxAgentTokens, Math.floor(Number(config.maxTokens) || 800)));
      const requestedTokens = Math.floor(Number(config.maxTokens) || 800);
      if (requestedTokens > WORKFLOW_LIMITS.maxAgentTokens) {
        throw new WorkflowError('WORKFLOW_TOKEN_LIMIT', `Лимит токенов одного блока — ${WORKFLOW_LIMITS.maxAgentTokens}.`, 429);
      }
      const prompt = workflowText(config.prompt || incomingText, WORKFLOW_LIMITS.maxInputCharacters);
      const systemPrompt = workflowText(config.systemPrompt || 'Выполняй задачу пользователя точно и по существу.', 12000);
      const billingInput = `${systemPrompt}\n${prompt}`;
      const estimated = workflowTokens(null, billingInput, '') + maxTokens + contextImages.length * 85;
      const estimatedCost = workflowCost(estimated, model);
      if (totalTokens + estimated > WORKFLOW_LIMITS.maxTotalTokens) {
        throw new WorkflowError('WORKFLOW_TOKEN_LIMIT', 'Превышен общий лимит токенов агентного запуска.', 429);
      }
      if (totalCostRub + estimatedCost > WORKFLOW_LIMITS.maxCostRub) {
        throw new WorkflowError('WORKFLOW_COST_LIMIT', `Превышен бюджет запуска ${WORKFLOW_LIMITS.maxCostRub} ₽.`, 429, { nodeId: node.id, costRub: totalCostRub });
      }
      const reservation = typeof options.reserveTokens === 'function'
        ? await options.reserveTokens(estimated * modelConfig.multiplier, { nodeId: node.id, model, inputText: prompt, multiplier: modelConfig.multiplier })
        : null;
      let reservationSettled = false;
      try {
        if (typeof options.runAgent !== 'function') throw new WorkflowError('WORKFLOW_AGENT_UNAVAILABLE', 'AI-вызов не настроен.', 503);
        const result = await options.runAgent({
          nodeId: node.id,
          model,
          reasoningLevel,
          temperature,
          maxTokens,
          messages: [
            { role: 'system', content: systemPrompt },
            {
              role: 'user',
              content: contextImages.length ? [
                { type: 'text', text: prompt || '[Изображение]' },
                ...contextImages.map((image) => ({ type: 'image_url', image_url: { url: image.dataUrl } }))
              ] : prompt
            }
          ]
        }, { timeoutMs: remainingMs() });
        checkDeadline();
        outputText = workflowText(result && result.text, WORKFLOW_LIMITS.maxOutputCharacters);
        const tokenUsage = workflowTokenUsage(result && result.usage, billingInput, outputText);
        const balanceTokens = tokenUsage.totalTokens * modelConfig.multiplier;
        const stepCost = workflowCost(tokenUsage.totalTokens, model);
        totalTokens += tokenUsage.totalTokens;
        totalBalanceTokens += balanceTokens;
        totalCostRub += stepCost;
        totalInputTokens += tokenUsage.inputTokens;
        totalOutputTokens += tokenUsage.outputTokens;
        totalReasoningTokens += tokenUsage.reasoningTokens;
        totalInputCharacters += billingInput.length;
        totalOutputCharacters += outputText.length;
        nodeOutput = { output: outputText, search: outputText, knowledge: outputText, backup: outputText, images: contextImages };
        if (!outputText.trim()) throw new WorkflowError('WORKFLOW_EMPTY_RESPONSE', 'Модель вернула пустой ответ.', 502);
        if (typeof options.settleTokens === 'function') {
          await options.settleTokens(reservation, balanceTokens, { nodeId: node.id, model, status: 'success' });
          reservationSettled = true;
        }
        if (totalTokens > WORKFLOW_LIMITS.maxTotalTokens) {
          throw new WorkflowError('WORKFLOW_TOKEN_LIMIT', 'Фактическое использование превысило лимит токенов.', 429);
        }
        if (totalCostRub > WORKFLOW_LIMITS.maxCostRub) {
          throw new WorkflowError('WORKFLOW_COST_LIMIT', `Превышен бюджет запуска ${WORKFLOW_LIMITS.maxCostRub} ₽.`, 429);
        }
        activePorts.set(node.id, new Set(['output', 'search', 'knowledge', 'backup']));
      } catch (error) {
        if (!reservationSettled && typeof options.settleTokens === 'function') {
          await options.settleTokens(reservation, 0, { nodeId: node.id, model, status: 'error' });
        }
        error.nodeId = node.id;
        error.partialOutput = outputText;
        error.usage = totalTokens;
        error.costRub = totalCostRub;
        emit({
          type: 'node',
          nodeId: node.id,
          status: 'error',
          output: outputText.slice(0, 4000),
          usage: { tokens: totalTokens, balanceTokens: totalBalanceTokens, costRub: Number(totalCostRub.toFixed(6)) },
          error: { code: error.code || 'WORKFLOW_AGENT_ERROR', message: String(error.message || 'Ошибка модели.').slice(0, 300) }
        });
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
    } else if (node.type === 'switch') {
      const selected = workflowSwitch(node, incomingText || input, outputs, input);
      outputText = selected.text;
      nodeOutput = { [selected.port]: outputText, text: outputText };
      activePorts.set(node.id, new Set([selected.port]));
    } else if (node.type === 'transform') {
      const transformed = workflowTransform(node, incomingText || input, outputs, input);
      outputText = transformed.text || transformed.output || '';
      nodeOutput = { text: transformed.text || '', output: transformed.output || transformed.text || '', results: transformed.results || [] };
      activePorts.set(node.id, new Set(['text', 'output', 'results']));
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
    if (contextImages.length && !nodeOutput.images) nodeOutput.images = contextImages;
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
    try {
      await execute(node);
    } catch (error) {
      const needsEvent = !error.nodeId;
      error.nodeId = node.id;
      if (needsEvent) {
        emit({
          type: 'node',
          nodeId: node.id,
          status: 'error',
          error: { code: error.code || 'WORKFLOW_FAILED', message: String(error.message || 'Ошибка блока.').slice(0, 300) }
        });
      }
      throw error;
    }
  }
  const outputNodes = graph.nodes.filter((node) => node.type === 'output' && outputs.has(node.id));
  if (!outputNodes.length) throw new WorkflowError('WORKFLOW_NO_OUTPUT', 'Финальный ответ не был достигнут.', 422);
  const result = {
    output: outputs.get(outputNodes[outputNodes.length - 1].id).output || '',
    outputs: Object.fromEntries(outputs),
    usage: {
      tokens: totalTokens,
      balanceTokens: totalBalanceTokens,
      costRub: Number(totalCostRub.toFixed(6)),
      inputTokens: totalInputTokens,
      outputTokens: totalOutputTokens,
      reasoningTokens: totalReasoningTokens,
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
};
