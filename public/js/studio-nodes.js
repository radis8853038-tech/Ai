(() => {
  'use strict';

  const MODEL_OPTIONS = [
    { id: 'gemini-2-5-flash-thinking', label: 'Gemini 2.5 Flash Thinking' },
    { id: 'deepseek-v4-pro', label: 'DeepSeek V4 Pro' },
    { id: 'deepseek-v4-1-flash', label: 'DeepSeek V4.1 Flash' },
    { id: 'deepseek-v4-1-flash-1214-route-2', label: 'DeepSeek V4.1 Flash 1214' },
    { id: 'deepseek-v4-1-flash-1017-route-2', label: 'DeepSeek V4.1 Flash 1017' },
    { id: 'qwen-3-8-flash', label: 'Qwen 3 8 Flash' },
    { id: 'glm-5-3-flash', label: 'GLM 5.3 Flash' }
  ];
  const NODE_TYPES = {
    start: { label: 'Старт', icon: '▶', inputs: [], outputs: ['input'] },
    agent: { label: 'ИИ-Агент', icon: '✦', inputs: ['input'], outputs: ['output', 'search', 'knowledge', 'backup'] },
    search: { label: 'Поиск / Reader', icon: '⌕', inputs: ['input'], outputs: ['text', 'results'] },
    rag: { label: 'База знаний', icon: '▤', inputs: ['input'], outputs: ['text'] },
    condition: { label: 'Условие', icon: '⑂', inputs: ['input'], outputs: ['true', 'false'] },
    output: { label: 'Финальный ответ', icon: '✓', inputs: ['input'], outputs: [] }
  };
  const PORT_LABELS = {
    input: 'Вход', output: 'Результат', search: 'Поиск', knowledge: 'База знаний', backup: 'Резерв',
    text: 'Текст', results: 'Результаты', true: 'Да', false: 'Нет'
  };

  function createNode(type, id, x, y, config = {}) {
    if (!NODE_TYPES[type]) throw new Error(`Unknown node type: ${type}`);
    return { id, type, x, y, config: { ...config } };
  }

  function createInitialGraph() {
    return {
      nodes: [
        createNode('start', 'start', 40, 180),
        createNode('agent', 'agent_1', 300, 150, {
          model: MODEL_OPTIONS[1].id,
          systemPrompt: 'Выполняй задачу пользователя точно и по существу.',
          prompt: '{{start.input}}',
          reasoningLevel: 'fast',
          maxTokens: 800
        }),
        createNode('output', 'output_1', 580, 180, { template: '{{agent_1.output}}' })
      ],
      edges: [
        { id: 'edge_start_agent', source: 'start', sourcePort: 'input', target: 'agent_1', targetPort: 'input' },
        { id: 'edge_agent_output', source: 'agent_1', sourcePort: 'output', target: 'output_1', targetPort: 'input' }
      ]
    };
  }

  function validateGraph(graph) {
    if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) return 'Некорректный граф.';
    if (graph.nodes.length > 20) return 'Можно добавить не более 20 блоков.';
    if (graph.edges.length > 40) return 'Можно добавить не более 40 соединений.';
    const ids = new Set();
    for (const node of graph.nodes) {
      if (!node || !NODE_TYPES[node.type] || !node.id || ids.has(node.id)) return 'Некорректный или повторяющийся блок.';
      ids.add(node.id);
    }
    const nodeMap = new Map(graph.nodes.map((node) => [node.id, node]));
    const adjacency = new Map(graph.nodes.map((node) => [node.id, []]));
    const incoming = new Map(graph.nodes.map((node) => [node.id, 0]));
    for (const edge of graph.edges) {
      const source = nodeMap.get(edge.source);
      const target = nodeMap.get(edge.target);
      if (!source || !target || source === target) return 'Соединение ссылается на неизвестный блок.';
      if (!NODE_TYPES[source.type].outputs.includes(edge.sourcePort) || !NODE_TYPES[target.type].inputs.includes(edge.targetPort)) {
        return 'Соединение использует несуществующий порт.';
      }
      adjacency.get(edge.source).push(edge.target);
      incoming.set(edge.target, incoming.get(edge.target) + 1);
    }
    const queue = graph.nodes.filter((node) => incoming.get(node.id) === 0).map((node) => node.id);
    let visited = 0;
    while (queue.length) {
      const id = queue.shift();
      visited += 1;
      for (const target of adjacency.get(id)) {
        incoming.set(target, incoming.get(target) - 1);
        if (incoming.get(target) === 0) queue.push(target);
      }
    }
    if (visited !== graph.nodes.length) return 'В графе есть цикл.';
    if (graph.nodes.filter((node) => node.type === 'start').length !== 1) return 'Нужен ровно один блок Старт.';
    if (!graph.nodes.some((node) => node.type === 'output')) return 'Добавьте блок Финальный ответ.';
    return '';
  }

  window.QuasarStudioNodes = Object.freeze({
    MODEL_OPTIONS,
    NODE_TYPES,
    PORT_LABELS,
    createNode,
    createInitialGraph,
    validateGraph
  });
})();
