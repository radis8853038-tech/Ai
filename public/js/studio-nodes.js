(() => {
  'use strict';

  const { MODEL_OPTIONS, getModel, modelOptionLabel } = window.QuasarModelRegistry;
  const { BLOCK_LIBRARY, CATEGORY_DEFINITIONS } = window.QuasarStudioBlocks;
  const NODE_TYPES = {
    start: { label: 'Старт', icon: '▶', inputs: [], outputs: ['input'] },
    agent: { label: 'ИИ-Агент', icon: '✦', inputs: ['input'], outputs: ['output', 'search', 'knowledge', 'backup'] },
    search: { label: 'Поиск / Reader', icon: '⌕', inputs: ['input'], outputs: ['text', 'results'] },
    rag: { label: 'База знаний', icon: '▤', inputs: ['input'], outputs: ['text'] },
    condition: { label: 'Условие', icon: '⑂', inputs: ['input'], outputs: ['true', 'false'] },
    switch: { label: 'Switch', icon: '⑂', inputs: ['input'], outputs: ['case_1', 'case_2', 'case_3', 'case_4', 'case_5'] },
    transform: { label: 'Обработка данных', icon: '⌁', inputs: ['input'], outputs: ['text', 'output', 'results'] },
    output: { label: 'Финальный ответ', icon: '✓', inputs: ['input'], outputs: [] }
  };
  const PORT_LABELS = {
    input: 'Вход', output: 'Результат', search: 'Поиск', knowledge: 'База знаний', backup: 'Резерв',
    text: 'Текст', results: 'Результаты', true: 'Да', false: 'Нет',
    case_1: 'Ветка 1', case_2: 'Ветка 2', case_3: 'Ветка 3', case_4: 'Ветка 4', case_5: 'Ветка 5'
  };

  function clone(value) {
    return JSON.parse(JSON.stringify(value || {}));
  }

  function createNode(type, id, x, y, config = {}) {
    if (!NODE_TYPES[type]) throw new Error(`Unknown node type: ${type}`);
    return { id, type, x, y, config: clone(config) };
  }

  function createBlockNode(block, id, x, y) {
    if (!block) throw new Error('Unknown block');
    return createNode(block.type, id, x, y, {
      ...clone(block.config),
      blockId: block.id,
      blockLabel: block.label,
      category: block.category
    });
  }

  function createInitialGraph() {
    return {
      nodes: [
        createBlockNode(BLOCK_LIBRARY.find((block) => block.label === 'Старт диалога'), 'start', 40, 180),
        createBlockNode(BLOCK_LIBRARY.find((block) => block.label === 'Универсальный Агент'), 'agent_1', 300, 150),
        createBlockNode(BLOCK_LIBRARY.find((block) => block.label === 'Ответ в чат'), 'output_1', 580, 180)
      ].map((node) => node.id === 'agent_1' ? {
        ...node,
        config: { ...node.config, model: getModel('deepseek-v4-1-flash').id, prompt: '{{start.input}}' }
      } : node.id === 'output_1' ? { ...node, config: { ...node.config, template: '{{agent_1.output}}' } } : node),
      edges: [
        { id: 'edge_start_agent', source: 'start', sourcePort: 'input', target: 'agent_1', targetPort: 'input' },
        { id: 'edge_agent_output', source: 'agent_1', sourcePort: 'output', target: 'output_1', targetPort: 'input' }
      ]
    };
  }

  function validateGraphDetailed(graph, options = {}) {
    const errors = [];
    const add = (nodeId, code, message, fix) => errors.push({ nodeId: nodeId || null, code, message, fix });
    if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) {
      add(null, 'GRAPH_INVALID', 'Некорректный граф.', 'Проверьте узлы и соединения.');
      return errors;
    }
    if (graph.nodes.length > 20) add(null, 'NODE_LIMIT', 'Можно добавить не более 20 блоков.', 'Удалите лишние блоки.');
    if (graph.edges.length > 40) add(null, 'EDGE_LIMIT', 'Можно добавить не более 40 соединений.', 'Удалите лишние шнуры.');
    const ids = new Set();
    for (const node of graph.nodes) {
      if (!node || !NODE_TYPES[node.type] || !node.id || ids.has(node.id)) {
        add(node && node.id, 'NODE_INVALID', 'Некорректный или повторяющийся блок.', 'Выберите блок из палитры и уникальный идентификатор.');
        continue;
      }
      ids.add(node.id);
    }
    const nodeMap = new Map(graph.nodes.filter((node) => node && node.id).map((node) => [node.id, node]));
    const adjacency = new Map(graph.nodes.map((node) => [node.id, []]));
    const incoming = new Map(graph.nodes.map((node) => [node.id, []]));
    for (const edge of graph.edges) {
      const source = nodeMap.get(edge.source);
      const target = nodeMap.get(edge.target);
      if (!source || !target || source === target) {
        add(edge.target, 'EDGE_INVALID', 'Соединение ссылается на неизвестный или сам на себя блок.', 'Подключите существующие блоки через совместимые порты.');
        continue;
      }
      if (!NODE_TYPES[source.type].outputs.includes(edge.sourcePort) || !NODE_TYPES[target.type].inputs.includes(edge.targetPort)) {
        add(edge.target, 'PORT_INVALID', 'Соединение использует несуществующий порт.', 'Выберите выходной порт источника и входной порт приемника.');
        continue;
      }
      adjacency.get(edge.source).push(edge.target);
      incoming.get(edge.target).push(edge.source);
    }
    const indegree = new Map(graph.nodes.map((node) => [node.id, (incoming.get(node.id) || []).length]));
    const queue = graph.nodes.filter((node) => indegree.get(node.id) === 0).map((node) => node.id);
    const visited = new Set();
    while (queue.length) {
      const id = queue.shift();
      if (visited.has(id)) continue;
      visited.add(id);
      for (const target of adjacency.get(id) || []) {
        indegree.set(target, indegree.get(target) - 1);
        if (indegree.get(target) === 0) queue.push(target);
      }
    }
    if (visited.size !== graph.nodes.length) add(null, 'GRAPH_CYCLE', 'В графе есть цикл или висячие блоки.', 'Удалите замкнутое соединение и подключите каждый блок к Старту.');
    const starts = graph.nodes.filter((node) => node.type === 'start');
    const outputs = graph.nodes.filter((node) => node.type === 'output');
    if (starts.length !== 1) add(null, 'START_REQUIRED', 'Нужен ровно один блок Старт.', 'Добавьте или настройте блок Старт.');
    if (!outputs.length) add(null, 'OUTPUT_REQUIRED', 'Добавьте блок Финальный ответ.', 'Подключите результат цепочки к Финальному ответу.');
    for (const node of graph.nodes) {
      if (node.type !== 'start' && (incoming.get(node.id) || []).length === 0) {
        add(node.id, 'INPUT_REQUIRED', 'Обязательный вход блока не подключен.', 'Соедините блок с Стартом или результатом предыдущего блока.');
      }
    }
    const hasImageInput = (nodeId, seen = new Set()) => {
      if (seen.has(nodeId)) return false;
      seen.add(nodeId);
      const node = nodeMap.get(nodeId);
      if (!node) return false;
      const config = node.config || {};
      if (config.inputMode === 'image' || (Array.isArray(config.images) && config.images.length)) return true;
      return (incoming.get(nodeId) || []).some((source) => hasImageInput(source, new Set(seen)));
    };
    let estimatedCost = 0;
    let estimatedBalance = 0;
    for (const node of graph.nodes) {
      const config = node.config || {};
      if (node.type === 'agent') {
        if (typeof config.systemPrompt === 'string' && !config.systemPrompt.trim()) add(node.id, 'PROMPT_EMPTY', 'Системный промпт агента пуст.', 'Заполните системный промпт или выберите готовый шаблон агента.');
        if (typeof config.prompt === 'string' && !config.prompt.trim()) add(node.id, 'PROMPT_EMPTY', 'Пользовательский промпт агента пуст.', 'Укажите промпт или переменную предыдущего блока.');
        const model = getModel(config.model);
        if (!model) add(node.id, 'MODEL_INVALID', 'Выберите модель из реестра.', 'Откройте список моделей и выберите доступный вариант.');
        else {
          if (hasImageInput(node.id) && !model.vision) {
            add(node.id, 'VISION_UNSUPPORTED', `Модель ${model.label} не поддерживает изображения.`, 'Выберите модель с Фото: Да, например Claude Sonnet 5.5, Haiku 5.5, Qwen 3.8 Flash или Grok 4.20, либо отключите блок изображения.');
          }
          if (model.reviewOnly && !/review|ревью|критик|охотник|фактчекер|проверка/i.test(`${config.specialization || ''} ${config.blockLabel || ''}`)) {
            add(node.id, 'REVIEW_ONLY', `${model.label} доступна только для ревью.`, 'Выберите универсальную модель или включите режим ревью.');
          }
          const estimatedTokens = Math.ceil(`${config.systemPrompt || ''}\n${config.prompt || ''}`.length / 3.5) + (Number(config.maxTokens) || 800);
          estimatedCost += estimatedTokens * model.priceRubPerMillion / 1000000;
          estimatedBalance += estimatedTokens * model.multiplier;
        }
      }
      if (node.type === 'search') {
        if (config.url) {
          try {
            const url = new URL(config.url);
            if (!['http:', 'https:'].includes(url.protocol)) throw new Error('protocol');
          } catch (error) {
            add(node.id, 'URL_INVALID', 'Некорректный URL страницы.', 'Укажите полный HTTP/HTTPS URL.');
          }
        }
        if ((config.mode === 'read' || config.requireReader) && !String(config.url || '').trim()) add(node.id, 'URL_REQUIRED', 'Для Reader не указан URL.', 'Вставьте адрес страницы или отключите режим чтения.');
        if (config.requireDomains && !String(config.domains || '').trim()) add(node.id, 'DOMAINS_REQUIRED', 'Список сайтов пуст.', 'Укажите домены через запятую, например habr.com, github.com.');
      }
      if (node.type === 'transform' && config.operation === 'regex_extract' && !String(config.pattern || '').trim()) {
        add(node.id, 'REGEX_REQUIRED', 'Для Regex-экстрактора не указан pattern.', 'Вставьте regular expression или выберите готовый экстрактор ссылок/email/телефонов.');
      }
      const visit = (value) => {
        if (typeof value === 'string') {
          for (const match of value.matchAll(/\{\{\s*([A-Za-z0-9_-]+)(?:\.([A-Za-z0-9_-]+))?\s*\}\}/g)) {
            const [, nodeId, port] = match;
            if (nodeId === 'input') continue;
            if (node.type === 'transform' && config.operation === 'for_each' && (nodeId === 'item' || nodeId === 'index')) continue;
            const target = nodeMap.get(nodeId);
            if (!target) add(node.id, 'VARIABLE_UNKNOWN', `Переменная ${match[0]} ссылается на отсутствующий блок.`, 'Исправьте ID блока или удалите переменную.');
            else if (port && !NODE_TYPES[target.type].outputs.includes(port)) add(node.id, 'VARIABLE_PORT', `У блока ${nodeId} нет порта ${port}.`, 'Выберите существующий выходной порт.');
          }
        } else if (Array.isArray(value)) value.forEach(visit);
        else if (value && typeof value === 'object') Object.values(value).forEach(visit);
      };
      visit(config);
    }
    if (estimatedCost > 20) add(null, 'COST_LIMIT', `Оценочная стоимость прогона превышает 20 ₽ (${estimatedCost.toFixed(2)} ₽).`, 'Уменьшите max_tokens, число агентов или выберите модель с меньшим множителем.');
    if (Number.isFinite(Number(options.freeTokenPool)) && estimatedBalance > Number(options.freeTokenPool)) {
      add(null, 'FREE_TOKEN_POOL_INSUFFICIENT', 'На Free-балансе недостаточно токенов с учетом иксов.', 'Уменьшите цепочку или пополните баланс.');
    }
    return errors;
  }

  function validateGraph(graph, options = {}) {
    const errors = validateGraphDetailed(graph, options);
    return errors.length ? errors[0].message : '';
  }

  window.QuasarStudioNodes = Object.freeze({
    MODEL_OPTIONS,
    BLOCK_LIBRARY,
    CATEGORY_DEFINITIONS,
    NODE_TYPES,
    PORT_LABELS,
    getModel,
    modelOptionLabel,
    createNode,
    createBlockNode,
    createInitialGraph,
    validateGraph,
    validateGraphDetailed
  });
})();
