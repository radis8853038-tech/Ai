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
    blockOptionsFrame: 0,
    savedWorkflows: [],
    pointerCache: new Map(),
    gesture: null,
    panGesture: null,
    dragCleanup: null,
    spacePan: false,
    catalogOpen: false,
    inspectorOpen: true,
    inspectorTab: 'settings',
    modelQuery: '',
    quickRunOpen: false,
    quickRunInput: '',
    quickRunError: '',
    wireFrame: 0
  };
  let root = null;
  let canvas = null;
  let wires = null;
  let world = null;
  let inspector = null;
  let quickPanel = null;
  let quickForm = null;
  let quickInput = null;
  let quickProgress = null;
  let quickResult = null;
  let quickActions = null;
  let quickAttach = null;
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
    const list = root.querySelector('.studio-block-catalog-list');
    if (!list) return;
    const fragment = document.createDocumentFragment();
    const query = state.blockQuery.trim().toLowerCase();
    const filtered = BLOCK_LIBRARY.filter((block) =>
      (state.blockCategory === 'all' || block.category === state.blockCategory)
      && (!query || `${block.label} ${block.category} ${block.type}`.toLowerCase().includes(query)));
    let total = 0;
    CATEGORY_DEFINITIONS.forEach((category) => {
      const items = filtered.filter((block) => block.category === category.id);
      if (!items.length) return;
      const section = el('section', 'studio-catalog-category');
      section.append(el('h3', '', `${category.label} (${items.length})`));
      items.forEach((block) => {
        const card = button('', 'studio-block-card', () => {
          addNode(block.id);
          setCatalogOpen(false);
        });
        card.append(
          el('span', 'studio-block-card-icon', block.icon),
          el('span', 'studio-block-card-label', block.label),
          el('span', 'studio-block-card-type', block.type)
        );
        section.append(card);
        total += 1;
      });
      fragment.append(section);
    });
    if (!total) fragment.append(el('p', 'studio-muted', 'Ничего не найдено'));
    list.replaceChildren(fragment);
    const count = root.querySelector('.studio-catalog-count');
    if (count) count.textContent = `${total} блоков`;
  }

  function scheduleBlockOptionsRender() {
    if (state.blockOptionsFrame) return;
    state.blockOptionsFrame = requestAnimationFrame(() => {
      state.blockOptionsFrame = 0;
      renderBlockOptions();
    });
  }

  function setCatalogOpen(open) {
    state.catalogOpen = Boolean(open);
    const catalog = root && root.querySelector('.studio-block-catalog');
    if (catalog) catalog.hidden = !state.catalogOpen;
    if (state.catalogOpen) {
      renderBlockOptions();
      const search = root.querySelector('.studio-block-search');
      if (search) setTimeout(() => search.focus(), 0);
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
      button('▶ Запустить', 'studio-button primary studio-run-button', openQuickRun),
      button('Опубликовать в чаты', 'studio-button accent', publishWorkflow),
      button('×', 'studio-button icon', closeStudio)
    );
    header.append(actions);
    root.append(header);

    const toolbar = el('div', 'studio-toolbar');
    toolbar.append(
      button('+ Блоки', 'studio-button secondary studio-blocks-button', () => setCatalogOpen(true)),
      button('Выровнять схему', 'studio-button secondary', autoLayout)
    );
    const loadSelect = el('select', 'studio-load-select');
    loadSelect.setAttribute('aria-label', 'Сохранённые агенты');
    toolbar.append(loadSelect, button('Открыть', 'studio-button secondary', openSelectedWorkflow));
    toolbar.append(el('span', 'studio-toolbar-hint', 'Пальцы: один палец — пан, два пальца — зум. Ctrl+Enter — запуск.'));
    root.append(toolbar);

    const catalog = el('aside', 'studio-block-catalog');
    catalog.hidden = true;
    catalog.setAttribute('aria-label', 'Каталог блоков');
    const catalogHead = el('div', 'studio-catalog-head');
    catalogHead.append(el('strong', '', 'Блоки'), el('span', 'studio-catalog-count', ''), button('×', 'studio-button icon', () => setCatalogOpen(false)));
    const blockSearch = el('input', 'studio-block-search');
    blockSearch.type = 'search';
    blockSearch.placeholder = 'Поиск из 200 блоков…';
    blockSearch.setAttribute('aria-label', 'Поиск блоков');
    blockSearch.addEventListener('input', () => { state.blockQuery = blockSearch.value; scheduleBlockOptionsRender(); });
    const categorySelect = el('select', 'studio-category-select');
    categorySelect.setAttribute('aria-label', 'Категория блоков');
    const allCategory = el('option', '', 'Все категории');
    allCategory.value = 'all';
    categorySelect.append(allCategory);
    CATEGORY_DEFINITIONS.forEach((category) => {
      const option = el('option', '', category.label);
      option.value = category.id;
      categorySelect.append(option);
    });
    categorySelect.value = state.blockCategory;
    categorySelect.addEventListener('change', () => { state.blockCategory = categorySelect.value; scheduleBlockOptionsRender(); });
    const catalogList = el('div', 'studio-block-catalog-list');
    catalog.append(catalogHead, blockSearch, categorySelect, catalogList);
    root.append(catalog);

    const body = el('div', 'studio-body');
    canvas = el('div', 'studio-canvas');
    canvas.tabIndex = 0;
    wires = document.createElementNS(SVG_NS, 'svg');
    wires.setAttribute('class', 'studio-wires');
    world = el('div', 'studio-world');
    const camera = el('div', 'studio-camera-controls');
    camera.append(
      button('+', 'studio-button icon', () => setZoom(state.zoom + 0.1)),
      button('−', 'studio-button icon', () => setZoom(state.zoom - 0.1)),
      button('100%', 'studio-button zoom-value studio-zoom-value', () => setZoom(1)),
      button('⛶ Вместить всё', 'studio-button secondary', fitGraph)
    );
    camera.addEventListener('pointerdown', (event) => event.stopPropagation());
    canvas.append(wires, world, camera);
    bindCanvasGestures();

    quickPanel = el('section', 'studio-quick-run');
    quickPanel.hidden = true;
    quickPanel.setAttribute('aria-label', 'Быстрый запуск агента');
    quickForm = el('form', 'studio-quick-form');
    quickInput = el('input', 'studio-quick-input');
    quickInput.type = 'text';
    quickInput.placeholder = 'Напишите запрос для проверки агента...';
    quickInput.setAttribute('aria-label', 'Запрос для проверки агента');
    quickAttach = button('📎', 'studio-button icon', () => {
      const input = quickPanel.querySelector('.studio-quick-file-input');
      if (input) input.click();
    });
    const quickFileInput = el('input', 'studio-quick-file-input');
    quickFileInput.type = 'file';
    quickFileInput.multiple = true;
    quickFileInput.accept = 'image/jpeg,image/png,image/webp,.txt,.md,.csv,.json';
    quickFileInput.hidden = true;
    quickFileInput.addEventListener('change', quickAttachmentChange);
    const send = el('button', 'studio-button primary', '▶');
    send.type = 'submit';
    quickForm.append(quickAttach, quickFileInput, quickInput, send);
    quickForm.addEventListener('submit', (event) => {
      event.preventDefault();
      submitQuickRun();
    });
    quickProgress = el('div', 'studio-quick-progress', 'Выполняется…');
    quickProgress.hidden = true;
    quickResult = el('pre', 'studio-quick-result');
    quickResult.hidden = true;
    quickActions = el('div', 'studio-quick-actions');
    quickActions.hidden = true;
    quickPanel.append(quickForm, quickProgress, quickResult, quickActions);
    canvas.append(quickPanel);

    inspector = el('aside', 'studio-inspector');
    inspector.setAttribute('aria-label', 'Инспектор блока');
    body.append(canvas, inspector);
    root.append(body);
    const status = el('footer', 'studio-status');
    status.innerHTML = '<span>Free: реальные токены ×1/×2/×5/×10</span><span>Day / Pro: 2 запроса за запуск</span><span>Лимит: 20 шагов, 6 400 токенов, 20 ₽</span>';
    root.append(status);
    document.body.append(root);
    bindSidebarButton();
    bindGlobalShortcuts();
    renderBlockOptions();
    render();
    renderQuickRun();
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

  function clampZoom(value) {
    return Math.max(0.35, Math.min(2, Number(value) || 1));
  }

  function setZoom(value, anchor = null) {
    const next = clampZoom(Math.round(value * 100) / 100);
    if (anchor && canvas) {
      const rect = canvas.getBoundingClientRect();
      const x = anchor.x - rect.left;
      const y = anchor.y - rect.top;
      const worldX = (x - state.panX) / state.zoom;
      const worldY = (y - state.panY) / state.zoom;
      state.zoom = next;
      state.panX = x - worldX * next;
      state.panY = y - worldY * next;
    } else {
      state.zoom = next;
    }
    renderCamera();
  }

  function renderCamera() {
    if (!world || !wires) return;
    const transform = `translate(${state.panX}px, ${state.panY}px) scale(${state.zoom})`;
    world.style.transform = transform;
    wires.style.transform = transform;
    const zoomValue = root && root.querySelector('.studio-zoom-value');
    if (zoomValue) zoomValue.textContent = `${Math.round(state.zoom * 100)}%`;
    scheduleWires();
  }

  function scheduleWires() {
    if (state.wireFrame) return;
    state.wireFrame = requestAnimationFrame(() => {
      state.wireFrame = 0;
      renderWires();
    });
  }

  function bindCanvasGestures() {
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      setZoom(state.zoom + (event.deltaY < 0 ? 0.1 : -0.1), { x: event.clientX, y: event.clientY });
    }, { passive: false });

    const startPinch = () => {
      if (state.pointerCache.size < 2) return;
      if (state.dragCleanup) {
        state.dragCleanup();
        state.dragCleanup = null;
      }
      const [first, second] = [...state.pointerCache.values()].slice(0, 2);
      const rect = canvas.getBoundingClientRect();
      state.gesture = {
        distance: Math.hypot(first.x - second.x, first.y - second.y) || 1,
        zoom: state.zoom,
        panX: state.panX,
        panY: state.panY,
        midX: (first.x + second.x) / 2,
        midY: (first.y + second.y) / 2,
        rectLeft: rect.left,
        rectTop: rect.top
      };
      state.panGesture = null;
    };

    canvas.addEventListener('pointerdown', (event) => {
      if (event.target.closest('.studio-camera-controls,.studio-quick-run,.studio-port')) return;
      const background = event.target === canvas || event.target === wires || event.target === world;
      const panRequested = event.button === 1 || state.spacePan;
      if (background || panRequested) event.preventDefault();
      state.pointerCache.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (state.pointerCache.size === 1) {
        state.gesture = null;
        state.panGesture = background || panRequested
          ? { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, panX: state.panX, panY: state.panY }
          : null;
      } else if (state.pointerCache.size === 2) {
        startPinch();
      }
      const hadConnection = Boolean(state.connection);
      state.connection = null;
      if (hadConnection) render();
    }, true);

    const move = (event) => {
      if (!state.pointerCache.has(event.pointerId)) return;
      state.pointerCache.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (state.pointerCache.size >= 2) {
        if (!state.gesture) startPinch();
        if (!state.gesture) return;
        const [first, second] = [...state.pointerCache.values()].slice(0, 2);
        const distance = Math.hypot(first.x - second.x, first.y - second.y) || 1;
        const midX = (first.x + second.x) / 2;
        const midY = (first.y + second.y) / 2;
        const next = clampZoom(state.gesture.zoom * distance / state.gesture.distance);
        const worldX = (state.gesture.midX - state.gesture.rectLeft - state.gesture.panX) / state.gesture.zoom;
        const worldY = (state.gesture.midY - state.gesture.rectTop - state.gesture.panY) / state.gesture.zoom;
        state.zoom = next;
        state.panX = midX - state.gesture.rectLeft - worldX * next;
        state.panY = midY - state.gesture.rectTop - worldY * next;
        renderCamera();
      } else if (state.panGesture && state.panGesture.pointerId === event.pointerId) {
        state.panX = state.panGesture.panX + event.clientX - state.panGesture.startX;
        state.panY = state.panGesture.panY + event.clientY - state.panGesture.startY;
        renderCamera();
      }
    };
    const up = (event) => {
      state.pointerCache.delete(event.pointerId);
      if (state.panGesture && state.panGesture.pointerId === event.pointerId) state.panGesture = null;
      if (state.pointerCache.size < 2) state.gesture = null;
      if (!state.pointerCache.size) {
        state.panGesture = null;
        state.gesture = null;
      }
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('blur', () => {
      state.pointerCache.clear();
      state.gesture = null;
      state.panGesture = null;
    });
  }

  function bindGlobalShortcuts() {
    window.addEventListener('keydown', (event) => {
      const tag = event.target && event.target.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if (event.code === 'Space' && !typing) {
        state.spacePan = true;
        canvas.classList.add('space-pan');
        event.preventDefault();
      }
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && root && !root.hidden) {
        event.preventDefault();
        openQuickRun();
      }
    });
    window.addEventListener('keyup', (event) => {
      if (event.code === 'Space') {
        state.spacePan = false;
        canvas.classList.remove('space-pan');
      }
    });
    window.addEventListener('resize', scheduleWires);
    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(scheduleWires);
      observer.observe(canvas);
    }
  }

  function fitGraph() {
    if (!canvas || !state.graph.nodes.length) return;
    const rect = canvas.getBoundingClientRect();
    const nodeWidth = 220;
    const nodeHeight = 180;
    const minX = Math.min(...state.graph.nodes.map((node) => node.x));
    const minY = Math.min(...state.graph.nodes.map((node) => node.y));
    const maxX = Math.max(...state.graph.nodes.map((node) => node.x + nodeWidth));
    const maxY = Math.max(...state.graph.nodes.map((node) => node.y + nodeHeight));
    const graphWidth = Math.max(1, maxX - minX);
    const graphHeight = Math.max(1, maxY - minY);
    const zoom = clampZoom(Math.min((rect.width - 80) / graphWidth, (rect.height - 80) / graphHeight, 1));
    state.zoom = zoom;
    state.panX = (rect.width - graphWidth * zoom) / 2 - minX * zoom;
    state.panY = (rect.height - graphHeight * zoom) / 2 - minY * zoom;
    render();
  }

  function autoLayout() {
    const start = state.graph.nodes.find((node) => node.type === 'start') || state.graph.nodes[0];
    const ordered = [];
    const visited = new Set();
    const visit = (node) => {
      if (!node || visited.has(node.id)) return;
      visited.add(node.id);
      ordered.push(node);
      state.graph.edges.filter((edge) => edge.source === node.id).forEach((edge) => {
        visit(state.graph.nodes.find((item) => item.id === edge.target));
      });
    };
    visit(start);
    state.graph.nodes.forEach(visit);
    ordered.forEach((node, index) => {
      node.x = 60 + index * 260;
      node.y = 120;
    });
    fitGraph();
    notify('Схема выровнена.', 'success');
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
    const rect = canvas.getBoundingClientRect();
    const centerX = (rect.width / 2 - state.panX) / state.zoom;
    const centerY = (rect.height / 2 - state.panY) / state.zoom;
    const offset = (index % 5) * 24;
    const node = createBlockNode(block, id, centerX - 110 + offset, centerY - 90 + offset);
    state.graph.nodes.push(node);
    state.selectedId = id;
    render();
  }

  function defaultConfig(type) {
    if (type === 'agent') return { model: getModel('deepseek-v4-1-flash').id, systemPrompt: 'Выполняй задачу пользователя точно и по существу.', prompt: '{{start.input}}', reasoningLevel: 'fast', temperature: 0.65, maxTokens: 800 };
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
    scheduleWires();
    renderInspector();
    root.querySelector('.studio-title-input').value = state.title;
    root.querySelector('.studio-zoom-value').textContent = `${Math.round(state.zoom * 100)}%`;
  }

  function renderWorld() {
    const fragment = document.createDocumentFragment();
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
      head.addEventListener('pointerdown', (event) => {
        event.stopPropagation();
        startDrag(event, node);
      });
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
        state.inspectorOpen = true;
        render();
      });
      fragment.append(card);
    }
    world.replaceChildren(fragment);
  }

  function portButton(node, port, direction) {
    const item = el('div', `studio-port-row ${direction}`);
    const portNode = el('button', `studio-port ${direction}`, PORT_LABELS[port] || port);
    portNode.type = 'button';
    portNode.dataset.nodeId = node.id;
    portNode.dataset.port = port;
    portNode.dataset.direction = direction;
    portNode.title = `${PORT_LABELS[port] || port}: {{${node.id}.${port}}}`;
    portNode.addEventListener('pointerdown', (event) => event.stopPropagation());
    if (state.connection) {
      const source = state.graph.nodes.find((item) => item.id === state.connection.nodeId);
      if (direction === 'input') {
        const compatible = source && source.id !== node.id
          && NODE_TYPES[source.type].outputs.includes(state.connection.port)
          && NODE_TYPES[node.type].inputs.includes(port);
        portNode.classList.toggle('available', Boolean(compatible));
      } else if (state.connection.nodeId === node.id && state.connection.port === port) {
        portNode.classList.add('active');
      }
    }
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
    state.inspectorOpen = true;
    const startX = event.clientX;
    const startY = event.clientY;
    const originX = node.x;
    const originY = node.y;
    const move = (moveEvent) => {
      node.x = Math.max(0, Math.min(1600, originX + (moveEvent.clientX - startX) / state.zoom));
      node.y = Math.max(0, Math.min(1200, originY + (moveEvent.clientY - startY) / state.zoom));
      const card = world.querySelector(`[data-node-id="${CSS.escape(node.id)}"]`);
      if (card) {
        card.style.left = `${node.x}px`;
        card.style.top = `${node.y}px`;
      }
      scheduleWires();
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      if (state.dragCleanup === up) state.dragCleanup = null;
      renderInspector();
      scheduleWires();
    };
    state.dragCleanup = up;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up, { once: true });
    window.addEventListener('pointercancel', up, { once: true });
    render();
  }

  function portPosition(nodeId, port, direction, canvasRect = null) {
    const card = world.querySelector(`[data-node-id="${CSS.escape(nodeId)}"]`);
    const portNode = card && card.querySelector(`.studio-port.${direction}[data-port="${CSS.escape(port)}"]`);
    if (!card || !portNode) return { x: 0, y: 0 };
    const portRect = portNode.getBoundingClientRect();
    const bounds = canvasRect || canvas.getBoundingClientRect();
    return {
      x: (portRect.left - bounds.left - state.panX) / state.zoom + portRect.width / (2 * state.zoom),
      y: (portRect.top - bounds.top - state.panY) / state.zoom + portRect.height / (2 * state.zoom)
    };
  }

  function wireGeometry(source, target) {
    const dx = Math.max(60, Math.abs(target.x - source.x) * 0.45);
    const control1 = { x: source.x + dx, y: source.y };
    const control2 = { x: target.x - dx, y: target.y };
    return {
      d: `M ${source.x} ${source.y} C ${control1.x} ${control1.y}, ${control2.x} ${control2.y}, ${target.x} ${target.y}`,
      midX: 0.125 * source.x + 0.375 * control1.x + 0.375 * control2.x + 0.125 * target.x,
      midY: 0.125 * source.y + 0.375 * control1.y + 0.375 * control2.y + 0.125 * target.y
    };
  }

  function renderWires() {
    if (!wires) return;
    const fragment = document.createDocumentFragment();
    const nodeMap = new Map(state.graph.nodes.map((node) => [node.id, node]));
    const canvasRect = canvas.getBoundingClientRect();
    for (const edge of state.graph.edges) {
      const sourceNode = nodeMap.get(edge.source);
      const targetNode = nodeMap.get(edge.target);
      if (!sourceNode || !targetNode) continue;
      const source = portPosition(edge.source, edge.sourcePort, 'output', canvasRect);
      const target = portPosition(edge.target, edge.targetPort, 'input', canvasRect);
      const geometry = wireGeometry(source, target);
      const event = state.events.get(edge.source);
      const group = document.createElementNS(SVG_NS, 'g');
      group.setAttribute('class', 'studio-wire-group');
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', geometry.d);
      path.setAttribute('class', `studio-wire${event?.status === 'success' ? ' active' : ''}${event?.status === 'running' ? ' running' : ''}`);
      group.append(path);
      if (event?.status === 'running') {
        const pulse = document.createElementNS(SVG_NS, 'path');
        pulse.setAttribute('d', geometry.d);
        pulse.setAttribute('class', 'studio-wire-pulse');
        group.append(pulse);
      }
      const remove = document.createElementNS(SVG_NS, 'g');
      remove.setAttribute('class', 'studio-wire-delete');
      remove.setAttribute('transform', `translate(${geometry.midX} ${geometry.midY})`);
      remove.setAttribute('role', 'button');
      remove.setAttribute('tabindex', '0');
      remove.setAttribute('aria-label', 'Удалить провод');
      const circle = document.createElementNS(SVG_NS, 'circle');
      circle.setAttribute('r', '12');
      const cross = document.createElementNS(SVG_NS, 'text');
      cross.setAttribute('text-anchor', 'middle');
      cross.setAttribute('y', '4');
      cross.textContent = '×';
      remove.append(circle, cross);
      const removeEdge = (event) => {
        event.preventDefault();
        event.stopPropagation();
        state.graph.edges = state.graph.edges.filter((item) => item !== edge);
        render();
      };
      remove.addEventListener('click', removeEdge);
      remove.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') removeEdge(event);
      });
      group.append(remove);
      fragment.append(group);
    }
    if (state.connection) {
      const sourceNode = nodeMap.get(state.connection.nodeId);
      if (sourceNode) {
        const source = portPosition(sourceNode.id, state.connection.port, 'output', canvasRect);
        const path = document.createElementNS(SVG_NS, 'path');
        path.setAttribute('d', `M ${source.x} ${source.y} L ${source.x + 80} ${source.y}`);
        path.setAttribute('class', 'studio-wire pending');
        fragment.append(path);
      }
    }
    wires.setAttribute('width', '100%');
    wires.setAttribute('height', '100%');
    wires.replaceChildren(fragment);
  }

  function modelSearchField(config) {
    const wrapper = el('div', 'studio-model-search');
    const input = el('input');
    input.type = 'search';
    input.placeholder = 'Поиск модели, цены или Photo…';
    input.value = state.modelQuery;
    const select = el('select', 'studio-model-select');
    const renderOptions = () => {
      const query = state.modelQuery.trim().toLowerCase();
      const models = MODEL_OPTIONS.filter((model) => !query || `${model.id} ${modelOptionLabel(model)}`.toLowerCase().includes(query));
      select.replaceChildren();
      models.forEach((model) => {
        const option = el('option', '', modelOptionLabel(model));
        option.value = model.id;
        select.append(option);
      });
      if (!models.length) {
        const option = el('option', '', 'Модель не найдена');
        option.value = '';
        select.append(option);
      }
      if (models.some((model) => model.id === config.model)) select.value = config.model;
    };
    input.addEventListener('input', () => { state.modelQuery = input.value; renderOptions(); });
    select.addEventListener('change', () => { config.model = select.value; });
    renderOptions();
    wrapper.append(input, select);
    return wrapper;
  }

  function promptField(config, key, rows) {
    const wrapper = el('div', 'studio-prompt-field');
    const input = textareaField(config, key, rows);
    const chips = el('div', 'studio-variable-chips');
    const addChip = (label, value) => {
      chips.append(button(label, 'studio-chip', () => {
        const start = input.selectionStart ?? input.value.length;
        const end = input.selectionEnd ?? start;
        input.value = `${input.value.slice(0, start)}${value}${input.value.slice(end)}`;
        config[key] = input.value;
        input.focus();
      }));
    };
    addChip('{{start.input}}', '{{start.input}}');
    state.graph.nodes.filter((node) => node.id !== state.selectedId).slice(0, 8).forEach((node) => {
      const port = NODE_TYPES[node.type].outputs[0];
      if (port) addChip(`{{${node.id}.${port}}}`, `{{${node.id}.${port}}}`);
    });
    wrapper.append(input, chips);
    return wrapper;
  }

  function tagsField(config, key) {
    const wrapper = el('div', 'studio-tags-field');
    const list = el('div', 'studio-tag-list');
    const input = el('input');
    input.placeholder = 'домен и Enter';
    const values = () => String(config[key] || '').split(/[\s,]+/).map((value) => value.trim()).filter(Boolean);
    const render = () => {
      list.replaceChildren();
      values().forEach((value) => {
        list.append(button(value, 'studio-tag', () => {
          config[key] = values().filter((item) => item !== value).join(',');
          render();
        }));
      });
    };
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ',') return;
      event.preventDefault();
      const value = input.value.trim().replace(/,$/, '');
      if (value && !values().includes(value)) {
        config[key] = [...values(), value].join(',');
        input.value = '';
        render();
      }
    });
    render();
    wrapper.append(list, input);
    return wrapper;
  }

  function ragDocumentsField(config) {
    const wrapper = el('div', 'studio-rag-documents');
    wrapper.append(textareaField(config, 'documents', 8));
    const input = el('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = '.txt,.md,.csv,.json,text/plain,text/markdown,text/csv,application/json';
    input.addEventListener('change', async () => {
      const additions = [];
      for (const file of Array.from(input.files || [])) {
        if (file.size > 200000) continue;
        try {
          const text = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('read failed'));
            reader.readAsText(file);
          });
          if (text) additions.push(`[FILE: ${file.name}]\n${text.slice(0, 12000)}`);
        } catch (error) {}
      }
      if (additions.length) {
        config.documents = `${config.documents || ''}\n\n${additions.join('\n\n')}`.trim().slice(0, 24000);
        renderInspector();
        notify('Документы добавлены в базу знаний.', 'success');
      }
      input.value = '';
    });
    wrapper.append(input);
    return wrapper;
  }

  function conditionPreview(node) {
    const preview = el('div', 'studio-condition-preview');
    preview.append(
      el('span', '', 'Если'),
      el('strong', '', `${node.config.operator || 'contains'}: ${node.config.value || ''}`),
      el('span', '', 'Иначе — противоположный порт')
    );
    return preview;
  }

  function renderNodeResult(node) {
    const event = state.events.get(node.id);
    const wrapper = el('div', 'studio-node-result');
    wrapper.append(el('h3', '', 'Вход'), el('pre', '', event && event.input ? event.input : 'Пока не выполнен'));
    wrapper.append(el('h3', '', 'Выход'), el('pre', '', event && event.output ? event.output : 'Пока не выполнен'));
    if (node.type === 'output' && state.finalOutput) {
      wrapper.append(el('h3', '', 'Финальный ответ'), el('pre', '', state.finalOutput));
    }
    return wrapper;
  }

  function renderInspector() {
    inspector.replaceChildren();
    if (!state.inspectorOpen) {
      inspector.hidden = true;
      return;
    }
    inspector.hidden = false;
    const head = el('div', 'studio-inspector-head');
    head.append(el('h2', '', 'Настройки блока'), button('×', 'studio-button icon', () => {
      state.inspectorOpen = false;
      renderInspector();
    }));
    inspector.append(head);
    if (state.graphErrors.length) inspector.append(errorCard(state.graphErrors[0]));
    const tabs = el('div', 'studio-inspector-tabs');
    tabs.append(
      button('Настройки', 'studio-button secondary', () => { state.inspectorTab = 'settings'; renderInspector(); }),
      button('Результат узла', 'studio-button secondary', () => { state.inspectorTab = 'result'; renderInspector(); })
    );
    tabs.querySelectorAll('button').forEach((tab, index) => {
      tab.classList.toggle('active', (index === 0 && state.inspectorTab === 'settings') || (index === 1 && state.inspectorTab === 'result'));
    });
    inspector.append(tabs);
    const node = selectedNode();
    if (!node) {
      inspector.append(el('p', 'studio-muted', 'Выберите блок на холсте.'));
      return;
    }
    inspector.append(el('div', 'studio-inspector-id', node.id));
    const error = state.errors.get(node.id) || state.runtimeErrors.get(node.id);
    if (error) inspector.append(errorCard(error));
    if (state.inspectorTab === 'result') {
      inspector.append(renderNodeResult(node));
      inspector.append(button('Удалить блок', 'studio-button danger', () => deleteNode(node.id)));
      return;
    }
    const config = el('div', 'studio-config');
    if (node.type === 'agent') {
      config.append(field('Реальная модель', modelSearchField(node.config)));
      const selectedModel = getModel(node.config.model);
      if (selectedModel && selectedModel.idVerified === false) config.append(el('p', 'studio-muted', `ID: ${selectedModel.id} — базовый, точное значение не проверено.`));
      config.append(field('Специализация', inputField(node.config, 'specialization')));
      config.append(field('Системный промпт', promptField(node.config, 'systemPrompt', 6)));
      config.append(field('Пользовательский промпт', promptField(node.config, 'prompt', 6)));
      config.append(field('Уровень рассуждений', selectField(node.config, 'reasoningLevel', [
        { value: 'off', label: 'Выкл' }, { value: 'fast', label: 'Быстрый' }, { value: 'smart', label: 'Умный' }, { value: 'diamond', label: 'Бриллиант' }
      ])));
      config.append(field('Температура', numberField(node.config, 'temperature', 0, 2)));
      config.append(field('Максимум токенов (до 1 600)', numberField(node.config, 'maxTokens', 1, 1600)));
    } else if (node.type === 'search') {
      config.append(field('Режим', selectField(node.config, 'mode', [{ value: 'search', label: 'Поиск в интернете' }, { value: 'read', label: 'Читать страницу по URL' }])));
      config.append(field('Запрос или {{node.output}}', textareaField(node.config, 'query', 3)));
      config.append(field('URL страницы (для Reader)', inputField(node.config, 'url')));
      config.append(field('Сайты через теги', tagsField(node.config, 'domains')));
    } else if (node.type === 'rag') {
      config.append(field('Документы для базы знаний', ragDocumentsField(node.config)));
      config.append(field('Поисковый запрос', textareaField(node.config, 'query', 3)));
    } else if (node.type === 'condition') {
      config.append(field('Оператор', selectField(node.config, 'operator', [
        { value: 'contains', label: 'Содержит' }, { value: 'notContains', label: 'Не содержит' },
        { value: 'equals', label: 'Равно' }, { value: 'notEmpty', label: 'Не пусто' },
        { value: 'lengthGt', label: 'Длина больше' }, { value: 'lengthLt', label: 'Длина меньше' },
        { value: 'jsonField', label: 'JSON-поле' }
      ])));
      config.append(field('Значение', inputField(node.config, 'value')));
      config.append(conditionPreview(node));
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

  function hasQuickAttachments() {
    return state.graph.nodes.some((node) => node.type === 'start' && ['image', 'document'].includes(node.config.inputMode));
  }

  function openQuickRun() {
    if (!root || root.hidden) return;
    state.quickRunOpen = true;
    state.quickRunError = '';
    renderQuickRun();
    if (!state.running && !state.finalOutput) setTimeout(() => quickInput.focus(), 0);
  }

  function renderQuickRun() {
    if (!quickPanel) return;
    if (!quickPanel.querySelector('.studio-quick-close')) {
      quickPanel.prepend(button('×', 'studio-button icon studio-quick-close', () => {
        state.quickRunOpen = false;
        renderQuickRun();
      }));
    }
    quickPanel.hidden = !state.quickRunOpen;
    if (!state.quickRunOpen) return;
    quickAttach.hidden = !hasQuickAttachments();
    quickForm.hidden = state.running || Boolean(state.finalOutput) || Boolean(state.quickRunError);
    quickProgress.hidden = !state.running;
    quickResult.hidden = !state.finalOutput && !state.quickRunError;
    quickActions.hidden = !state.finalOutput && !state.quickRunError;
    if (state.quickRunError) {
      quickResult.textContent = state.quickRunError;
      quickActions.replaceChildren(button('Повторить тест', 'studio-button secondary', openQuickRun));
    } else if (state.finalOutput) {
      quickResult.textContent = state.finalOutput;
      quickActions.replaceChildren(
        button('Копировать', 'studio-button secondary', async () => {
          try {
            await navigator.clipboard.writeText(state.finalOutput);
            notify('Скопировано.', 'success');
          } catch (error) {
            notify('Не удалось скопировать.', 'error');
          }
        }),
        button('Повторить тест', 'studio-button secondary', () => {
          state.finalOutput = '';
          state.quickRunError = '';
          openQuickRun();
        }),
        button('Опубликовать в мои чаты', 'studio-button accent', publishWorkflow)
      );
    } else if (state.running) {
      quickProgress.textContent = 'Выполняется… блоки и провода подсвечиваются.';
    } else if (state.quickRunInput) {
      quickInput.value = state.quickRunInput;
    }
  }

  async function quickAttachmentChange(event) {
    const input = event.target;
    const start = state.graph.nodes.find((node) => node.type === 'start');
    for (const file of Array.from(input.files || [])) {
      if (/^image\//i.test(file.type)) {
        if (state.runImages.length >= 4) continue;
        try {
          const dataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('read failed'));
            reader.readAsDataURL(file);
          });
          state.runImages = [...state.runImages, { name: file.name, mime: file.type, dataUrl }].slice(0, 4);
        } catch (error) {}
      } else if (start) {
        try {
          const text = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('read failed'));
            reader.readAsText(file);
          });
          const files = Array.isArray(start.config.files) ? start.config.files : [];
          start.config.files = [...files, { name: file.name, text: text.slice(0, 12000) }].slice(0, 10);
        } catch (error) {}
      }
    }
    input.value = '';
    renderQuickRun();
    notify('Вложения добавлены.', 'success');
  }

  function submitQuickRun() {
    const input = quickInput.value.trim();
    if (!input) {
      notify('Введите запрос для проверки.', 'warning');
      quickInput.focus();
      return;
    }
    state.quickRunInput = input;
    state.quickRunError = '';
    state.finalOutput = '';
    runWorkflow(input);
  }

  async function runWorkflow(input) {
    if (state.running) return;
    if (input === undefined) {
      openQuickRun();
      return;
    }
    const errors = validateGraphDetailed(state.graph, { freeTokenPool: state.profile && state.profile.freeTokenPool });
    if (errors.length) {
      const first = errors[0];
      if (first.nodeId) state.selectedId = first.nodeId;
      state.quickRunOpen = true;
      state.quickRunError = `${first.message} ${first.fix}`;
      render();
      renderQuickRun();
      return;
    }
    if (!token()) {
      state.quickRunOpen = true;
      state.quickRunError = 'Войдите в аккаунт, чтобы запустить агента.';
      renderQuickRun();
      return;
    }
    const start = state.graph.nodes.find((node) => node.type === 'start');
    if (start && start.config.inputMode === 'image' && !state.runImages.length) {
      state.selectedId = start.id;
      state.quickRunOpen = true;
      state.quickRunError = 'Добавьте хотя бы одно изображение в блоке Старт.';
      render();
      renderQuickRun();
      return;
    }
    state.running = true;
    state.quickRunOpen = true;
    state.quickRunError = '';
    state.events = new Map();
    state.runtimeErrors = new Map();
    state.finalOutput = '';
    render();
    renderQuickRun();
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
        state.quickRunError = `${translated.message} ${translated.fix}`;
        render();
        throw new Error(state.quickRunError);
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
      state.quickRunError = error.message || 'Не удалось запустить агента.';
    } finally {
      state.running = false;
      render();
      renderQuickRun();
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
      scheduleWires();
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
