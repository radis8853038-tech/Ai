(() => {
  'use strict';

  const { MODEL_OPTIONS, NODE_TYPES, PORT_LABELS, BLOCK_LIBRARY, CATEGORY_DEFINITIONS, createNode, createBlockNode, createInitialGraph, validateGraph, validateGraphDetailed, getModel, modelOptionLabel } = window.QuasarStudioNodes;
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const state = {
    graph: createInitialGraph(),
    selectedId: 'agent_1',
    workflowId: null,
    title: 'Мой агент',
    zoom: 1,
    panX: 0,
    panY: 0,
    running: false,
    connection: null,
    events: new Map(),
    runtimeErrors: new Map(),
    errors: new Map(),
    graphErrors: [],
    finalOutput: '',
    profile: null,
    runImages: [],
    blockQuery: '',
    blockCategory: 'all',
    savedWorkflows: []
  };
  let root = null;
  let canvas = null;
  let wires = null;
  let world = null;
  let inspector = null;
  let toastTimer = null;

  function el(tag, className = '', text = '') {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function button(label, className, onClick) {
    const node = el('button', className, label);
    node.type = 'button';
    node.addEventListener('click', onClick);
    return node;
  }

  function notify(message, kind = 'info') {
    if (!root) return;
    let node = root.querySelector('.studio-toast');
    if (!node) {
      node = el('div', 'studio-toast');
      root.append(node);
    }
    node.textContent = message;
    node.dataset.kind = kind;
    node.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { node.hidden = true; }, 4500);
  }

  function token() {
    try {
      const raw = localStorage.getItem('quasar_server_token_v1') || '';
      if (!raw) return '';
      try {
        const parsed = JSON.parse(raw);
        return typeof parsed === 'string' ? parsed : raw;
      } catch (error) {
        return raw;
      }
    } catch (error) {
      return '';
    }
  }

  function api(path, options = {}) {
    const headers = { Accept: 'application/json', ...(options.headers || {}) };
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    const auth = token();
    if (auth) headers.Authorization = `Bearer ${auth}`;
    return fetch(`/api${path}`, { ...options, headers, credentials: 'same-origin' }).then(async (response) => {
      let data = null;
      try { data = await response.json(); } catch (error) {}
      if (!response.ok) {
        const error = new Error(data && data.error && data.error.message ? data.error.message : `HTTP ${response.status}`);
        error.status = response.status;
        error.code = data && data.error && data.error.code;
        throw error;
      }
      return data;
    });
  }

  function renderBlockOptions() {
    if (!root) return;
    const select = root.querySelector('.studio-add-select');
    if (!select) return;
    const query = state.blockQuery.trim().toLowerCase();
    const filtered = BLOCK_LIBRARY.filter((block) =>
      (state.blockCategory === 'all' || block.category === state.blockCategory)
      && (!query || `${block.label} ${block.category}`.toLowerCase().includes(query)));
    select.replaceChildren();
    CATEGORY_DEFINITIONS.forEach((category) => {
      const items = filtered.filter((block) => block.category === category.id);
      if (!items.length) return;
      const group = el('optgroup');
      group.label = `${category.label} (${items.length})`;
      items.forEach((block) => {
        const option = el('option', '', `${block.icon} ${block.label}`);
        option.value = block.id;
        group.append(option);
      });
      select.append(group);
    });
    if (!filtered.length) {
      const option = el('option', '', 'Ничего не найдено');
      option.value = '';
      select.append(option);
    }
  }

  function buildShell() {
    root = el('section', 'agent-studio');
    root.id = 'agent-studio';
    root.hidden = true;
    root.setAttribute('aria-label', 'Конструктор ИИ-агентов');
    const header = el('header', 'studio-header');
    const titleWrap = el('div', 'studio-title-wrap');
    titleWrap.append(el('span', 'studio-eyebrow', 'Quasar Studio'));
    const titleInput = el('input', 'studio-title-input');
    titleInput.value = state.title;
    titleInput.maxLength = 200;
    titleInput.setAttribute('aria-label', 'Название агента');
    titleInput.addEventListener('input', () => { state.title = titleInput.value; });
    titleWrap.append(titleInput);
    header.append(titleWrap);
    const actions = el('div', 'studio-header-actions');
    actions.append(
      button('Сохранить', 'studio-button secondary', saveWorkflow),
      button('▶ Запустить', 'studio-button primary', runWorkflow),
      button('Опубликовать в чаты', 'studio-button accent', publishWorkflow),
      button('×', 'studio-button icon', closeStudio)
    );
    header.append(actions);
    root.append(header);

    const toolbar = el('div', 'studio-toolbar');
    const blockSearch = el('input', 'studio-block-search');
    blockSearch.type = 'search';
    blockSearch.placeholder = 'Поиск из 200 блоков…';
    blockSearch.setAttribute('aria-label', 'Поиск блоков');
    blockSearch.addEventListener('input', () => { state.blockQuery = blockSearch.value; renderBlockOptions(); });
    const categorySelect = el('select', 'studio-category-select');
    categorySelect.setAttribute('aria-label', 'Категория блоков');
    CATEGORY_DEFINITIONS.forEach((category) => {
      const option = el('option', '', category.label);
      option.value = category.id;
      categorySelect.append(option);
    });
    const allCategory = el('option', '', 'Все категории');
    allCategory.value = 'all';
    categorySelect.prepend(allCategory);
    categorySelect.addEventListener('change', () => { state.blockCategory = categorySelect.value; renderBlockOptions(); });
    const addSelect = el('select', 'studio-add-select');
    addSelect.setAttribute('aria-label', 'Добавить блок');
    toolbar.append(blockSearch, categorySelect, addSelect, button('Добавить блок', 'studio-button secondary', () => addNode(addSelect.value)));
    const loadSelect = el('select', 'studio-load-select');
    loadSelect.setAttribute('aria-label', 'Сохранённые агенты');
    toolbar.append(loadSelect, button('Открыть', 'studio-button secondary', openSelectedWorkflow));
    toolbar.append(button('−', 'studio-button icon', () => setZoom(state.zoom - 0.1)), button('100%', 'studio-button zoom-value', () => setZoom(1)), button('+', 'studio-button icon', () => setZoom(state.zoom + 0.1)));
    const hint = el('span', 'studio-toolbar-hint', 'Тяните блоки за заголовок. Нажмите на выходной порт, затем на входной, чтобы соединить.');
    toolbar.append(hint);
    root.append(toolbar);
    renderBlockOptions();

    const body = el('div', 'studio-body');
    canvas = el('div', 'studio-canvas');
    canvas.tabIndex = 0;
    wires = document.createElementNS(SVG_NS, 'svg');
    wires.setAttribute('class', 'studio-wires');
    world = el('div', 'studio-world');
    canvas.append(wires, world);
    canvas.addEventListener('wheel', (event) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      setZoom(state.zoom + (event.deltaY < 0 ? 0.1 : -0.1));
    }, { passive: false });
    canvas.addEventListener('pointerdown', (event) => {
      if (event.target === canvas || event.target === wires || event.target === world) {
        state.connection = null;
        render();
      }
    });
    inspector = el('aside', 'studio-inspector');
    inspector.setAttribute('aria-label', 'Инспектор блока');
    body.append(canvas, inspector);
    root.append(body);
    const status = el('footer', 'studio-status');
    status.innerHTML = '<span>Free: реальные токены ×1/×2/×5/×10</span><span>Day / Pro: 2 запроса за запуск</span><span>Лимит: 20 шагов, 6 400 токенов, 20 ₽</span>';
    root.append(status);
    document.body.append(root);
    bindSidebarButton();
    render();
  }

  function bindSidebarButton() {
    let sidebarButton = document.getElementById('sidebar-agents-button');
    if (!sidebarButton) {
      const navigation = document.querySelector('.sidebar-navigation');
      if (!navigation) return;
      sidebarButton = button('⚡ Конструктор агентов', 'sidebar-nav-button', openStudio);
      sidebarButton.id = 'sidebar-agents-button';
      const icon = el('span', 'sidebar-nav-emoji', '⚡');
      sidebarButton.replaceChildren(icon, el('span', '', 'Конструктор агентов'));
      navigation.insertBefore(sidebarButton, navigation.querySelector('.pwa-install-button') || null);
    }
    sidebarButton.addEventListener('click', openStudio);
  }

  function openStudio() {
    if (!root) buildShell();
    root.hidden = false;
    document.body.classList.add('studio-open');
    render();
    loadWorkflows();
    loadProfile();
  }

  function closeStudio() {
    if (!root) return;
    if (state.running) {
      notify('Дождитесь завершения запуска.', 'warning');
      return;
    }
    root.hidden = true;
    document.body.classList.remove('studio-open');
  }

  function setZoom(value) {
    state.zoom = Math.max(0.45, Math.min(1.8, Math.round(value * 100) / 100));
    render();
  }

  function addNode(blockId) {
    const block = BLOCK_LIBRARY.find((item) => item.id === blockId);
    if (!block) {
      notify('Выберите блок из палитры.', 'warning');
      return;
    }
    if (block.type === 'start') {
      const start = state.graph.nodes.find((node) => node.type === 'start');
      if (!start) {
        notify('Сначала добавьте блок Старт.', 'warning');
        return;
      }
      start.config = { ...start.config, ...JSON.parse(JSON.stringify(block.config)), blockId: block.id, blockLabel: block.label, category: block.category };
      state.selectedId = start.id;
      state.runImages = [];
      notify(`Триггер «${block.label}» применён к блоку Старт.`, 'success');
      render();
      return;
    }
    if (state.graph.nodes.length >= 20) {
      notify('Можно добавить не более 20 блоков.', 'warning');
      return;
    }
    const index = state.graph.nodes.length;
    const id = `${block.type}_${Date.now().toString(36)}`;
    const node = createBlockNode(block, id, 100 + (index % 4) * 230, 80 + Math.floor(index / 4) * 190);
    state.graph.nodes.push(node);
    state.selectedId = id;
    render();
  }

  function defaultConfig(type) {
    if (type === 'agent') return { model: getModel('deepseek-v4-1-flash').id, systemPrompt: 'Выполняй задачу пользователя точно и по существу.', prompt: '{{start.input}}', reasoningLevel: 'fast', maxTokens: 800 };
    if (type === 'search') return { mode: 'search', query: '{{start.input}}', url: '', domains: '' };
    if (type === 'rag') return { documents: '', query: '{{start.input}}' };
    if (type === 'condition') return { operator: 'contains', value: '' };
    if (type === 'output') return { template: '{{start.input}}' };
    return {};
  }

  function selectedNode() {
    return state.graph.nodes.find((node) => node.id === state.selectedId) || null;
  }

  function render() {
    if (!root || root.hidden) return;
    const validationErrors = validateGraphDetailed(state.graph, { freeTokenPool: state.profile && state.profile.freeTokenPool });
    state.graphErrors = validationErrors.filter((error) => !error.nodeId);
    state.errors = new Map(validationErrors.filter((error) => error.nodeId).map((error) => [error.nodeId, error]));
    renderWorld();
    renderWires();
    renderInspector();
    root.querySelector('.studio-title-input').value = state.title;
    root.querySelector('.studio-zoom-value').textContent = `${Math.round(state.zoom * 100)}%`;
  }

  function renderWorld() {
    world.replaceChildren();
    world.style.transform = `translate(${state.panX}px, ${state.panY}px) scale(${state.zoom})`;
    wires.style.transform = world.style.transform;
    for (const node of state.graph.nodes) {
      const config = NODE_TYPES[node.type];
      const event = state.events.get(node.id);
      const hasError = state.errors.has(node.id) || state.runtimeErrors.has(node.id) || event?.status === 'error';
      const card = el('article', `studio-node type-${node.type}${node.id === state.selectedId ? ' selected' : ''}${event?.status ? ` ${event.status}` : ''}${hasError ? ' error' : ''}`);
      card.dataset.nodeId = node.id;
      card.style.left = `${node.x}px`;
      card.style.top = `${node.y}px`;
      const head = el('header', 'studio-node-head');
      head.append(el('span', 'studio-node-icon', config.icon), el('strong', '', node.config.blockLabel || config.label), el('span', 'studio-node-id', node.id));
      head.addEventListener('pointerdown', (event) => startDrag(event, node));
      card.append(head);
      const ports = el('div', 'studio-node-ports');
      const inputs = el('div', 'studio-ports inputs');
      const outputs = el('div', 'studio-ports outputs');
      config.inputs.forEach((port) => inputs.append(portButton(node, port, 'input')));
      config.outputs.forEach((port) => outputs.append(portButton(node, port, 'output')));
      ports.append(inputs, outputs);
      card.append(ports);
      const summary = el('div', 'studio-node-summary');
      if (node.type === 'agent') summary.textContent = modelOptionLabel(MODEL_OPTIONS.find((model) => model.id === node.config.model) || getModel(node.config.model) || { label: node.config.model || 'Модель не выбрана', multiplier: 1, vision: false });
      else if (node.type === 'search') summary.textContent = node.config.mode === 'read' ? node.config.url || 'URL страницы' : node.config.query || 'Поисковый запрос';
      else if (node.type === 'output') summary.textContent = node.config.template || 'Итоговый шаблон';
      else if (node.type === 'rag') summary.textContent = `${String(node.config.documents || '').length} симв. в базе`;
      else if (node.type === 'condition') summary.textContent = `${node.config.operator || 'contains'}: ${node.config.value || ''}`;
      else if (node.type === 'switch') summary.textContent = `${(node.config.cases || []).length} веток`;
      else if (node.type === 'transform') summary.textContent = node.config.blockLabel || node.config.operation || 'Обработка данных';
      else summary.textContent = node.config.blockLabel || 'Вход пользователя и файлы';
      card.append(summary);
      if (event) card.append(el('div', 'studio-node-event', event.status === 'success' ? 'Готово' : event.status === 'running' ? 'Выполняется…' : event.status === 'skipped' ? 'Пропущен' : 'Ошибка'));
      card.addEventListener('click', (event) => {
        if (event.target.closest('.studio-port')) return;
        state.selectedId = node.id;
        render();
      });
      world.append(card);
    }
  }

  function portButton(node, port, direction) {
    const item = el('div', `studio-port-row ${direction}`);
    const portNode = el('button', `studio-port ${direction}`, PORT_LABELS[port] || port);
    portNode.type = 'button';
    portNode.dataset.nodeId = node.id;
    portNode.dataset.port = port;
    portNode.dataset.direction = direction;
    portNode.title = `${PORT_LABELS[port] || port}: {{${node.id}.${port}}}`;
    if (direction === 'output') {
      portNode.addEventListener('click', (event) => {
        event.stopPropagation();
        state.connection = { nodeId: node.id, port };
        notify(`Выбран порт ${node.id}.${port}. Теперь нажмите входной порт.`);
        render();
      });
    } else {
      portNode.addEventListener('click', (event) => {
        event.stopPropagation();
        connectPort(node.id, port);
      });
    }
    item.append(direction === 'output' ? portNode : el('span', 'studio-port-dot'), portNode);
    return item;
  }

  function connectPort(targetId, targetPort) {
    if (!state.connection) {
      notify('Сначала выберите выходной порт.', 'warning');
      return;
    }
    const source = state.graph.nodes.find((node) => node.id === state.connection.nodeId);
    const target = state.graph.nodes.find((node) => node.id === targetId);
    if (!source || !target || source === target) {
      notify('Нельзя соединить блок сам с собой.', 'warning');
      return;
    }
    if (!NODE_TYPES[source.type].outputs.includes(state.connection.port) || !NODE_TYPES[target.type].inputs.includes(targetPort)) {
      notify('Эти порты несовместимы.', 'warning');
      return;
    }
    if (state.graph.edges.some((edge) => edge.source === source.id && edge.sourcePort === state.connection.port && edge.target === target.id && edge.targetPort === targetPort)) {
      state.connection = null;
      render();
      return;
    }
    state.graph.edges.push({ id: `edge_${Date.now().toString(36)}`, source: source.id, sourcePort: state.connection.port, target: target.id, targetPort });
    state.connection = null;
    const fatal = validateGraphDetailed(state.graph).find((error) => ['GRAPH_CYCLE', 'EDGE_INVALID', 'PORT_INVALID'].includes(error.code));
    if (fatal) {
      state.graph.edges.pop();
      notify(`${fatal.message} ${fatal.fix}`, 'error');
    }
    render();
  }

  function startDrag(event, node) {
    if (event.button !== 0 || state.running) return;
    event.preventDefault();
    state.selectedId = node.id;
    const startX = event.clientX;
    const startY = event.clientY;
    const originX = node.x;
    const originY = node.y;
    const move = (moveEvent) => {
      node.x = Math.max(0, Math.min(1600, originX + (moveEvent.clientX - startX) / state.zoom));
      node.y = Math.max(0, Math.min(1200, originY + (moveEvent.clientY - startY) / state.zoom));
      renderWorld();
      renderWires();
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      renderInspector();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up, { once: true });
    render();
  }

  function portPosition(nodeId, port, direction) {
    const card = world.querySelector(`[data-node-id="${CSS.escape(nodeId)}"]`);
    const portNode = card && card.querySelector(`.studio-port.${direction}[data-port="${CSS.escape(port)}"]`);
    if (!card || !portNode) return { x: 0, y: 0 };
    const cardRect = card.getBoundingClientRect();
    const portRect = portNode.getBoundingClientRect();
    const canvasRect = canvas.getBoundingClientRect();
    return {
      x: (portRect.left - canvasRect.left) / state.zoom - state.panX / state.zoom + portRect.width / (2 * state.zoom),
      y: (portRect.top - canvasRect.top) / state.zoom - state.panY / state.zoom + portRect.height / (2 * state.zoom),
      cardX: (cardRect.left - canvasRect.left) / state.zoom,
      cardY: (cardRect.top - canvasRect.top) / state.zoom
    };
  }

  function renderWires() {
    wires.replaceChildren();
    wires.setAttribute('width', '100%');
    wires.setAttribute('height', '100%');
    for (const edge of state.graph.edges) {
      const sourceNode = state.graph.nodes.find((node) => node.id === edge.source);
      const targetNode = state.graph.nodes.find((node) => node.id === edge.target);
      if (!sourceNode || !targetNode) continue;
      const source = portPosition(edge.source, edge.sourcePort, 'output');
      const target = portPosition(edge.target, edge.targetPort, 'input');
      const path = document.createElementNS(SVG_NS, 'path');
      const dx = Math.max(60, Math.abs(target.x - source.x) * 0.45);
      path.setAttribute('d', `M ${source.x} ${source.y} C ${source.x + dx} ${source.y}, ${target.x - dx} ${target.y}, ${target.x} ${target.y}`);
      path.setAttribute('class', `studio-wire${state.events.has(edge.source) && state.events.get(edge.source)?.status === 'success' ? ' active' : ''}`);
      wires.append(path);
    }
    if (state.connection) {
      const sourceNode = state.graph.nodes.find((node) => node.id === state.connection.nodeId);
      if (sourceNode) {
        const source = portPosition(sourceNode.id, state.connection.port, 'output');
        const path = document.createElementNS(SVG_NS, 'path');
        path.setAttribute('d', `M ${source.x} ${source.y} L ${source.x + 80} ${source.y}`);
        path.setAttribute('class', 'studio-wire pending');
        wires.append(path);
      }
    }
  }

  function renderInspector() {
    inspector.replaceChildren();
    inspector.append(el('h2', '', 'Настройки блока'));
    if (state.graphErrors.length) inspector.append(errorCard(state.graphErrors[0]));
    const node = selectedNode();
    if (!node) {
      inspector.append(el('p', 'studio-muted', 'Выберите блок на холсте.'));
      return;
    }
    inspector.append(el('div', 'studio-inspector-id', node.id));
    const error = state.errors.get(node.id) || state.runtimeErrors.get(node.id);
    if (error) inspector.append(errorCard(error));
    const config = el('div', 'studio-config');
    if (node.type === 'agent') {
      config.append(field('Реальная модель', selectField(node.config, 'model', MODEL_OPTIONS.map((model) => ({ value: model.id, label: modelOptionLabel(model) })))));
      const selectedModel = getModel(node.config.model);
      if (selectedModel && selectedModel.idVerified === false) config.append(el('p', 'studio-muted', `ID: ${selectedModel.id} — базовый, точное значение не проверено.`));
      config.append(field('Специализация', inputField(node.config, 'specialization')));
      config.append(field('Системный промпт', textareaField(node.config, 'systemPrompt', 5)));
      config.append(field('Пользовательский промпт', textareaField(node.config, 'prompt', 5)));
      config.append(field('Уровень рассуждений', selectField(node.config, 'reasoningLevel', [
        { value: 'off', label: 'Выкл' }, { value: 'fast', label: 'Быстрый' }, { value: 'smart', label: 'Умный' }, { value: 'diamond', label: 'Бриллиант' }
      ])));
      config.append(field('Максимум токенов (до 1 600)', numberField(node.config, 'maxTokens', 1, 1600)));
    } else if (node.type === 'search') {
      config.append(field('Режим', selectField(node.config, 'mode', [{ value: 'search', label: 'Поиск в интернете' }, { value: 'read', label: 'Читать страницу по URL' }])));
      config.append(field('Запрос или {{node.output}}', textareaField(node.config, 'query', 3)));
      config.append(field('URL страницы (для Reader)', inputField(node.config, 'url')));
      config.append(field('Фильтр доменов через запятую', inputField(node.config, 'domains')));
    } else if (node.type === 'rag') {
      config.append(field('Документы для базы знаний', textareaField(node.config, 'documents', 10)));
      config.append(field('Поисковый запрос', textareaField(node.config, 'query', 3)));
    } else if (node.type === 'condition') {
      config.append(field('Оператор', selectField(node.config, 'operator', [
        { value: 'contains', label: 'Содержит' }, { value: 'notContains', label: 'Не содержит' },
        { value: 'equals', label: 'Равно' }, { value: 'notEmpty', label: 'Не пусто' },
        { value: 'lengthGt', label: 'Длина больше' }, { value: 'lengthLt', label: 'Длина меньше' },
        { value: 'jsonField', label: 'JSON-поле' }
      ])));
      config.append(field('Значение', inputField(node.config, 'value')));
    } else if (node.type === 'switch') {
      config.append(field('Ветки в JSON (до 5)', jsonField(node.config, 'cases', 7)));
    } else if (node.type === 'transform') {
      config.append(field('Операция', selectField(node.config, 'operation', [
        'template', 'merge', 'json_parse', 'json_build', 'json_minify', 'json_csv', 'regex_extract',
        'find_replace', 'markdown_html', 'html_markdown', 'escape_html', 'split_text', 'count',
        'csv_parse', 'csv_generate', 'extract_links', 'extract_emails', 'extract_phones', 'extract_numbers',
        'upper', 'lower', 'trim', 'stopwords', 'dedupe', 'compress', 'for_each', 'diff'
      ].map((value) => ({ value, label: value })))));
      ['pattern', 'flags', 'find', 'replace', 'template', 'delimiter', 'itemTemplate', 'metric', 'other'].forEach((key) => {
        config.append(field(key, inputField(node.config, key)));
      });
      config.append(field('maxCharacters', numberField(node.config, 'maxCharacters', 1, 24000)));
      if (node.config.operation === 'json_build') config.append(field('Поля JSON', jsonField(node.config, 'fields', 5)));
      if (node.config.operation === 'csv_generate') config.append(field('Строки CSV', jsonField(node.config, 'rows', 5)));
    } else if (node.type === 'output') {
      config.append(field('Шаблон финального ответа', textareaField(node.config, 'template', 8)));
      config.append(field('Действие после запуска', selectField(node.config, 'action', [
        { value: '', label: 'Только показать в чате' }, { value: 'download', label: 'Скачать файл' },
        { value: 'preview', label: 'Live Preview' }, { value: 'notebook', label: 'Сохранить в Блокнот' },
        { value: 'copy', label: 'Скопировать' }, { value: 'print', label: 'Печать' }
      ])));
      config.append(field('Расширение файла', inputField(node.config, 'extension')));
      config.append(field('MIME-тип', inputField(node.config, 'mime')));
      config.append(field('Язык preview', selectField(node.config, 'language', [
        { value: 'html', label: 'HTML/CSS/JS' }, { value: 'css', label: 'CSS' }, { value: 'js', label: 'JavaScript' }
      ])));
      if (node.config.action) config.append(button('Выполнить действие', 'studio-button secondary', () => runOutputAction(node)));
    } else {
      config.append(field('Тип входа', selectField(node.config, 'inputMode', [
        { value: 'text', label: 'Текст' }, { value: 'image', label: 'Изображение' }, { value: 'document', label: 'Документ' }
      ])));
      if (node.config.inputMode === 'image') {
        config.append(field('Изображения для запуска (до 4)', imageField()));
        config.append(el('p', 'studio-muted', `Выбрано изображений: ${state.runImages.length}`));
      } else {
        config.append(field('Текстовые файлы (до 10)', fileField(node.config)));
        const files = Array.isArray(node.config.files) ? node.config.files : [];
        if (files.length) config.append(el('p', 'studio-muted', files.map((file) => file.name || 'файл').join(', ')));
      }
    }
    inspector.append(config);
    const event = state.events.get(node.id);
    const details = el('details', 'studio-node-details');
    details.append(el('summary', '', 'Инспектор входа и выхода'));
    details.append(el('h3', '', 'Вход'), el('pre', '', event && event.input ? event.input : 'Пока не выполнен'));
    details.append(el('h3', '', 'Выход'), el('pre', '', event && event.output ? event.output : 'Пока не выполнен'));
    inspector.append(details);
    inspector.append(button('Удалить блок', 'studio-button danger', () => deleteNode(node.id)));
  }

  function errorCard(error) {
    const card = el('section', 'studio-error-card');
    card.append(el('strong', '', 'Что не так'), el('p', '', error.message || 'Ошибка блока.'));
    card.append(el('strong', '', 'Как исправить'), el('p', '', error.fix || 'Проверьте настройки блока и повторите запуск.'));
    return card;
  }

  function field(label, control) {
    const wrapper = el('label', 'studio-field');
    wrapper.append(el('span', '', label), control);
    return wrapper;
  }

  function inputField(config, key) {
    const input = el('input');
    input.value = config[key] || '';
    input.addEventListener('input', () => { config[key] = input.value; });
    return input;
  }

  function textareaField(config, key, rows) {
    const input = el('textarea');
    input.rows = rows;
    input.value = config[key] || '';
    input.addEventListener('input', () => { config[key] = input.value; });
    return input;
  }

  function numberField(config, key, min, max) {
    const input = el('input');
    input.type = 'number';
    input.min = min;
    input.max = max;
    input.value = config[key] || min;
    input.addEventListener('input', () => { config[key] = Number(input.value); });
    return input;
  }

  function jsonField(config, key, rows) {
    const input = el('textarea');
    input.rows = rows;
    input.value = JSON.stringify(config[key] === undefined ? (key === 'cases' || key === 'rows' ? [] : {}) : config[key], null, 2);
    input.addEventListener('change', () => {
      try {
        const value = JSON.parse(input.value);
        if (key === 'cases' && (!Array.isArray(value) || value.length > 5)) throw new Error('cases');
        config[key] = value;
        notify('JSON сохранён.', 'success');
        render();
      } catch (error) {
        notify(key === 'cases' ? 'Нужен JSON-массив не более чем из 5 веток.' : 'Некорректный JSON.', 'error');
      }
    });
    return input;
  }

  function imageField() {
    const input = el('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = 'image/jpeg,image/png,image/webp';
    input.addEventListener('change', async () => {
      const additions = [];
      for (const file of Array.from(input.files || [])) {
        if (!/^image\/(jpeg|png|webp)$/i.test(file.type) || file.size > 4 * 1024 * 1024) {
          notify(`Файл ${file.name} не является JPEG/PNG/WebP до 4 МБ.`, 'warning');
          continue;
        }
        try {
          const dataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('read failed'));
            reader.readAsDataURL(file);
          });
          additions.push({ name: file.name, mime: file.type, dataUrl });
        } catch (error) {
          notify(`Не удалось прочитать ${file.name}.`, 'error');
        }
      }
      state.runImages = [...state.runImages, ...additions].slice(0, 4);
      input.value = '';
      renderInspector();
      if (additions.length) notify(`Добавлено изображений: ${additions.length}.`, 'success');
    });
    return input;
  }

  function renderOutputPreview(text, language = 'html', print = false) {
    const safeText = String(text || '');
    let html = safeText;
    if (language === 'css') html = `<style>${safeText}</style><main>Live Preview</main>`;
    if (language === 'js') {
      const escapedClosingScript = `<${String.fromCharCode(92)}/script`;
      html = `<main>Live Preview</main><script>${safeText.split('</script').join(escapedClosingScript)}<\/script>`;
    }
    const frame = el('iframe', 'studio-output-preview');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('title', 'Изолированный Live Preview');
    frame.srcdoc = `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: https:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"></head><body>${html}</body></html>`;
    if (print) frame.addEventListener('load', () => frame.contentWindow?.print(), { once: true });
    inspector.append(frame);
    notify('Live Preview открыт в изолированном iframe.', 'success');
  }

  async function runOutputAction(node) {
    const text = String((node.type === 'output' && state.finalOutput) || state.events.get(node.id)?.output || '');
    if (!text.trim()) {
      notify('Сначала запустите цепочку, чтобы получить результат.', 'warning');
      return;
    }
    const action = node.config.action;
    try {
      if (action === 'download') {
        const blob = new Blob([text], { type: node.config.mime || 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `quasar-agent.${node.config.extension || 'txt'}`;
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else if (action === 'preview') {
        renderOutputPreview(text, node.config.language || 'html');
      } else if (action === 'notebook') {
        if (!window.QuasarApp || typeof window.QuasarApp.saveToScratchpad !== 'function') throw new Error('Блокнот недоступен.');
        window.QuasarApp.saveToScratchpad(text, node.config.blockLabel || 'Quasar Studio');
      } else if (action === 'copy') {
        await navigator.clipboard.writeText(text);
      } else if (action === 'print') {
        renderOutputPreview(text, 'html', true);
      }
      notify('Действие выполнено.', 'success');
    } catch (error) {
      notify(error.message || 'Не удалось выполнить действие.', 'error');
    }
  }

  function fileField(config) {
    const input = el('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = '.txt,.md,.csv,.json,.js,.ts,.html,.css,text/plain,text/markdown,text/csv,application/json';
    input.addEventListener('change', async () => {
      const additions = [];
      for (const file of Array.from(input.files || [])) {
        if (file.size > 200000) {
          notify(`Файл ${file.name} больше 200 КБ и не будет добавлен.`, 'warning');
          continue;
        }
        try {
          const text = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('read failed'));
            reader.readAsText(file);
          });
          additions.push({ name: String(file.name || 'файл').slice(0, 255), text: text.slice(0, 12000) });
        } catch (error) {
          notify(`Не удалось прочитать ${file.name}.`, 'error');
        }
      }
      const existing = Array.isArray(config.files) ? config.files : [];
      config.files = [...existing, ...additions].slice(0, 10);
      input.value = '';
      renderInspector();
      if (additions.length) notify(`Добавлено файлов: ${additions.length}.`, 'success');
    });
    return input;
  }

  function selectField(config, key, options) {
    const select = el('select');
    options.forEach((option) => {
      const node = el('option', '', option.label);
      node.value = option.value;
      select.append(node);
    });
    select.value = config[key] || options[0].value;
    select.addEventListener('change', () => { config[key] = select.value; });
    return select;
  }

  function deleteNode(id) {
    if (id === 'start') {
      notify('Блок Старт нельзя удалить.', 'warning');
      return;
    }
    state.graph.nodes = state.graph.nodes.filter((node) => node.id !== id);
    state.graph.edges = state.graph.edges.filter((edge) => edge.source !== id && edge.target !== id);
    state.selectedId = state.graph.nodes[0].id;
    state.events.delete(id);
    render();
  }

  function graphPayload() {
    return { nodes: state.graph.nodes, edges: state.graph.edges };
  }

  async function saveWorkflow() {
    const errors = validateGraphDetailed(state.graph, { freeTokenPool: state.profile && state.profile.freeTokenPool });
    if (errors.length) {
      const first = errors[0];
      if (first.nodeId) state.selectedId = first.nodeId;
      render();
      notify(`${first.message} ${first.fix}`, 'error');
      return null;
    }
    try {
      const data = await api('/workflows', {
        method: 'POST',
        body: JSON.stringify({ id: state.workflowId, title: state.title || 'Мой агент', graph: graphPayload() })
      });
      state.workflowId = data.workflow.id;
      state.title = data.workflow.title;
      state.savedWorkflows = [data.workflow, ...state.savedWorkflows.filter((workflow) => workflow.id !== data.workflow.id)];
      renderWorkflowOptions();
      notify('Агент сохранён.', 'success');
      return data.workflow;
    } catch (error) {
      notify(error.message, 'error');
      return null;
    }
  }

  function renderWorkflowOptions() {
    if (!root) return;
    const select = root.querySelector('.studio-load-select');
    if (!select) return;
    select.replaceChildren();
    const placeholder = el('option', '', 'Сохранённые агенты');
    placeholder.value = '';
    select.append(placeholder);
    state.savedWorkflows.forEach((workflow) => {
      const option = el('option', '', workflow.title || `Агент ${workflow.id}`);
      option.value = String(workflow.id);
      select.append(option);
    });
    select.value = state.workflowId ? String(state.workflowId) : '';
  }

  async function loadProfile() {
    if (!token()) return;
    try {
      const data = await api('/user/me');
      state.profile = data && data.profile ? data.profile : data;
      render();
    } catch (error) {}
  }

  function translateWorkflowError(details = {}) {
    const code = String(details.code || '');
    const status = Number(details.status) || 0;
    if (code === 'WORKFLOW_VISION_UNSUPPORTED' || code === 'VISION_UNSUPPORTED') {
      return { message: details.message || 'Выбранная модель не поддерживает изображения.', fix: 'Выберите модель с Фото: Да или отключите вход изображения.' };
    }
    if (code === 'WORKFLOW_COST_LIMIT' || code === 'COST_LIMIT') {
      return { message: 'Превышен бюджет прогона 20 ₽.', fix: 'Уменьшите токены или число агентов и сохраните уже полученные результаты.' };
    }
    if (code === 'FREE_TOKEN_POOL_EXHAUSTED' || code === 'FREE_TOKEN_POOL_INSUFFICIENT') {
      return { message: details.message || 'Недостаточно токенов на балансе с учётом множителя модели.', fix: 'Уменьшите max_tokens или число блоков с учётом иксов либо пополните баланс.' };
    }
    if (code === 'WORKFLOW_TOKEN_LIMIT') {
      return { message: details.message || 'Превышен лимит токенов агентного запуска.', fix: 'Уменьшите max_tokens или разбейте цепочку на меньшие шаги.' };
    }
    if (code === 'WORKFLOW_LIMIT_EXCEEDED') {
      return { message: details.message || 'Дневной лимит тарифа недостаточен для агентного запуска.', fix: 'Дождитесь обновления лимита или выберите тариф с большим количеством запросов.' };
    }
    if (status === 429 || code === 'RATE_LIMITED') {
      return { message: 'Модель временно перегружена со стороны провайдера.', fix: 'Переключите блок Agent на Qwen 3.8 Flash или DeepSeek V4.1 Flash либо повторите запуск через 10 секунд.' };
    }
    if (status === 500 || status >= 502 || code === 'WORKFLOW_AGENT_ERROR') {
      return { message: 'Провайдер вернул ошибку при генерации.', fix: 'Повторите запуск или выберите другую модель; результаты предыдущих узлов сохранены.' };
    }
    if (status === 504 || code === 'WORKFLOW_TIMEOUT') {
      return { message: 'Превышено время выполнения агента.', fix: 'Уменьшите цепочку или max_tokens и повторите запуск.' };
    }
    return { message: details.message || 'Ошибка выполнения агента.', fix: 'Исправьте выделенный блок и повторите запуск.' };
  }

  async function loadWorkflows() {
    if (!token()) {
      state.savedWorkflows = [];
      renderWorkflowOptions();
      return [];
    }
    try {
      const data = await api('/workflows');
      state.savedWorkflows = data.workflows || [];
      renderWorkflowOptions();
      return state.savedWorkflows;
    } catch (error) {
      notify(error.message, 'error');
      return [];
    }
  }

  function openSelectedWorkflow() {
    if (!root) return;
    const select = root.querySelector('.studio-load-select');
    const workflow = state.savedWorkflows.find((item) => String(item.id) === select.value);
    if (!workflow) {
      notify('Выберите сохранённого агента.', 'warning');
      return;
    }
    const error = validateGraph(workflow.graph);
    if (error) {
      notify(error, 'error');
      return;
    }
    state.workflowId = workflow.id;
    state.title = workflow.title || 'Мой агент';
    state.graph = JSON.parse(JSON.stringify(workflow.graph));
    state.selectedId = state.graph.nodes[0].id;
    state.events = new Map();
    state.runtimeErrors = new Map();
    state.finalOutput = '';
    state.runImages = [];
    renderWorkflowOptions();
    render();
    notify('Агент загружен.', 'success');
  }

  async function runWorkflow() {
    if (state.running) return;
    const errors = validateGraphDetailed(state.graph, { freeTokenPool: state.profile && state.profile.freeTokenPool });
    if (errors.length) {
      const first = errors[0];
      if (first.nodeId) state.selectedId = first.nodeId;
      render();
      notify(`${first.message} ${first.fix}`, 'error');
      return;
    }
    if (!token()) {
      notify('Войдите в аккаунт, чтобы запустить агента.', 'warning');
      return;
    }
    const start = state.graph.nodes.find((node) => node.type === 'start');
    if (start && start.config.inputMode === 'image' && !state.runImages.length) {
      notify('Добавьте хотя бы одно изображение в блоке Старт.', 'warning');
      state.selectedId = start.id;
      render();
      return;
    }
    const input = window.prompt('Введите данные для {{start.input}}:', 'Проверь, пожалуйста, эту задачу');
    if (input === null) return;
    state.running = true;
    state.events = new Map();
    state.runtimeErrors = new Map();
    state.finalOutput = '';
    render();
    const controller = new AbortController();
    try {
      const response = await fetch('/api/workflows/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', Authorization: `Bearer ${token()}` },
        body: JSON.stringify({ graph: graphPayload(), input, images: state.runImages }),
        signal: controller.signal,
        credentials: 'same-origin'
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        const details = data && data.error && typeof data.error === 'object' ? data.error : {};
        const translated = translateWorkflowError({ ...details, status: details.status || response.status });
        const nodeId = data && data.nodeId;
        if (nodeId) {
          state.runtimeErrors.set(nodeId, translated);
          state.selectedId = nodeId;
        }
        render();
        throw new Error(`${translated.message} ${translated.fix}`);
      }
      if (!response.body) throw new Error('Браузер не получил поток ответа');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let finalOutput = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split(/\r?\n\r?\n|\r\r/);
        buffer = blocks.pop() || '';
        for (const block of blocks) finalOutput = handleStudioEvent(block, finalOutput) || finalOutput;
      }
      buffer += decoder.decode();
      if (buffer.trim()) finalOutput = handleStudioEvent(buffer, finalOutput) || finalOutput;
      notify(finalOutput ? 'Запуск завершён.' : 'Запуск завершён без финального ответа.', finalOutput ? 'success' : 'warning');
      if (window.QuasarApp && window.QuasarApp.refreshProfile) window.QuasarApp.refreshProfile().catch(() => {});
    } catch (error) {
      notify(error.message || 'Не удалось запустить агента.', 'error');
    } finally {
      state.running = false;
      render();
    }
  }

  function handleStudioEvent(block, finalOutput) {
    const eventName = (block.match(/^event:\s*(.+)$/m) || [])[1] || 'message';
    const dataText = block.split(/\r?\n|\r/).filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trim()).join('\n');
    if (!dataText) return finalOutput;
    let data;
    try { data = JSON.parse(dataText); } catch (error) { return finalOutput; }
    if (!data || typeof data !== 'object') return finalOutput;
    if (eventName === 'node' && data.nodeId) {
      const previous = state.events.get(data.nodeId) || {};
      state.events.set(data.nodeId, { ...previous, ...data });
      if (data.status === 'error' && data.error) {
        state.runtimeErrors.set(data.nodeId, translateWorkflowError(data.error));
      }
      renderWorld();
      renderWires();
      if (data.nodeId === state.selectedId) renderInspector();
    }
    if (eventName === 'done') {
      finalOutput = data.output || finalOutput;
      state.finalOutput = finalOutput;
      notify(`Готово: ${data.steps} шагов, ${data.usage && data.usage.tokens ? data.usage.tokens : 0} токенов, ${data.usage && data.usage.costRub !== undefined ? data.usage.costRub : 0} ₽.`, 'success');
    }
    if (eventName === 'error') {
      const details = data.error && typeof data.error === 'object' ? data.error : {};
      const translated = translateWorkflowError(details);
      const nodeId = data.nodeId || details.nodeId;
      if (nodeId) {
        state.runtimeErrors.set(nodeId, translated);
        state.selectedId = nodeId;
      }
      render();
      throw new Error(`${translated.message} ${translated.fix}`);
    }
    return finalOutput;
  }

  async function publishWorkflow() {
    const saved = await saveWorkflow();
    if (!saved) return;
    try {
      const data = await api(`/workflows/${saved.id}/publish`, { method: 'POST', body: '{}' });
      notify('Агент опубликован в ваши чаты.', 'success');
      if (window.QuasarApp && window.QuasarApp.publishAgentChat) {
        window.QuasarApp.publishAgentChat(data.chat);
      } else if (window.QuasarApp && window.QuasarApp.reloadServerData) {
        await window.QuasarApp.reloadServerData();
      }
      closeStudio();
    } catch (error) {
      notify(error.message, 'error');
    }
  }

  function init() {
    if (!window.QuasarStudioNodes) return;
    buildShell();
  }

  window.QuasarStudio = Object.freeze({
    open: openStudio,
    close: closeStudio,
    getGraph: () => JSON.parse(JSON.stringify(graphPayload())),
    setGraph: (graph) => {
      const error = validateGraph(graph);
      if (error) throw new Error(error);
      state.graph = JSON.parse(JSON.stringify(graph));
      state.selectedId = state.graph.nodes[0].id;
      state.events = new Map();
      state.runtimeErrors = new Map();
      state.finalOutput = '';
      render();
    },
    run: runWorkflow,
    save: saveWorkflow,
    publish: publishWorkflow,
    loadWorkflows
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
