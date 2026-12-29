(() => {
  const STORAGE_KEY = 'quasar_model_sandbox_v1';
  const ENDPOINT = 'https://myquasar.ru/v1/chat/completions';
  const DEFAULT_MODEL_ID = 'gpt-6-luna-route-2';
  const FORMER_DEFAULT_MODEL_ID = 'gpt-5-6-luna';
  const MODELS = Object.freeze([
    { id: 'gpt-5-6-luna', label: 'GPT-5.6 Luna', priceIn: 10, priceOut: 10, vision: true },
    { id: 'gpt-6-luna-route-2', label: 'GPT-6 Luna · Route 2', priceIn: 8, priceOut: 8, vision: true },
    { id: 'gemini-4-carbon-route-3', label: 'Gemini 4 Carbon · Route 3', priceIn: 30, priceOut: 40, vision: true },
    { id: 'gemini-3-5-flash-lite', label: 'Gemini 3.5 Flash Lite', priceIn: 8, priceOut: 8, vision: true },
    { id: 'qwen-4-max', label: 'Qwen 4 Max', priceIn: 13, priceOut: 13, vision: true },
    { id: 'qwen-3-8-27b', label: 'Qwen 3.8 27B', priceIn: 5, priceOut: 5, vision: true },
    { id: 'haiku-5-5-route-2', label: 'Haiku 5.5 · Route 2', priceIn: 18, priceOut: 18, vision: true },
    { id: 'grok-4-20', label: 'Grok 4.20', priceIn: 10, priceOut: 10, vision: true },
    { id: 'grok-4-20-multi-agent', label: 'Grok 4.20 Multi-Agent', priceIn: 20, priceOut: 20, vision: false },
    { id: 'nemotron-3-5-lightning', label: 'Nemotron 3.5 Lightning', priceIn: 0, priceOut: 0, vision: false },
    { id: 'nemotron-3-nano-omni', label: 'Nemotron 3 Nano Omni', priceIn: 0, priceOut: 0, vision: true },
    { id: 'laguna-xs-2-1', label: 'Laguna XS 2.1', priceIn: 0, priceOut: 0, vision: false }
  ].map((model) => Object.freeze(model)));
  const modelById = new Map(MODELS.map((model) => [model.id, model]));
  const state = {
    selectedModelId: DEFAULT_MODEL_ID,
    messages: [],
    totalCost: 0,
    pendingImage: null,
    busy: false,
    status: { text: '', type: '' }
  };
  let elements = {};
  let initialized = false;
  let isOpen = false;
  let activeController = null;
  let requestSerial = 0;
  let renderFrame = null;
  let previousFocus = null;

  function getModel(id) {
    return modelById.get(id) || null;
  }

  function selectedModel() {
    return getModel(state.selectedModelId) || getModel(DEFAULT_MODEL_ID);
  }

  function estimateTokens(value) {
    return Math.ceil(String(value ?? '').length / 3.5);
  }

  function nonNegativeNumber(value) {
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? number : null;
  }

  function calculateCost(model, usage, inputCharacters, outputCharacters) {
    const promptApi = usage ? nonNegativeNumber(usage.prompt_tokens ?? usage.promptTokens) : null;
    const completionApi = usage ? nonNegativeNumber(usage.completion_tokens ?? usage.completionTokens) : null;
    const promptTokens = promptApi === null ? Math.ceil(Math.max(0, Number(inputCharacters) || 0) / 3.5) : promptApi;
    const completionTokens = completionApi === null ? Math.ceil(Math.max(0, Number(outputCharacters) || 0) / 3.5) : completionApi;
    const inputCost = promptTokens / 1000000 * model.priceIn;
    const outputCost = completionTokens / 1000000 * model.priceOut;
    return {
      promptTokens,
      completionTokens,
      inputCost,
      outputCost,
      totalCost: inputCost + outputCost,
      estimated: promptApi === null || completionApi === null
    };
  }

  function formatRub(value) {
    return `${(Number(value) || 0).toFixed(5)} ₽`;
  }

  function formatTokens(value) {
    return String(Math.max(0, Number(value) || 0));
  }

  function makeId() {
    if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') return globalThis.crypto.randomUUID();
    return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  }

  function normalizeCost(cost) {
    if (!cost || typeof cost !== 'object' || !modelById.has(cost.modelId)) return null;
    const fields = ['promptTokens', 'completionTokens', 'inputCost', 'outputCost', 'totalCost'];
    if (fields.some((field) => !Number.isFinite(Number(cost[field])))) return null;
    return {
      modelId: cost.modelId,
      promptTokens: Math.max(0, Number(cost.promptTokens)),
      completionTokens: Math.max(0, Number(cost.completionTokens)),
      inputCost: Math.max(0, Number(cost.inputCost)),
      outputCost: Math.max(0, Number(cost.outputCost)),
      totalCost: Math.max(0, Number(cost.totalCost)),
      estimated: cost.estimated === true
    };
  }

  function normalizeMessage(entry) {
    if (!entry || typeof entry !== 'object' || !['user', 'assistant'].includes(entry.role) || entry.pending) return null;
    return {
      id: String(entry.id || makeId()),
      role: entry.role,
      content: String(entry.content || ''),
      reasoning: String(entry.reasoning || ''),
      modelId: modelById.has(entry.modelId) ? entry.modelId : null,
      imageName: String(entry.imageName || ''),
      error: String(entry.error || ''),
      cost: normalizeCost(entry.cost)
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved && Array.isArray(saved.messages)) {
        state.messages = saved.messages.map(normalizeMessage).filter(Boolean);
      }
      let migratedFormerDefault = false;
      if (saved && modelById.has(saved.selectedModelId)) {
        const savedModelId = saved.selectedModelId;
        const hasSuccessfulResponse = state.messages.some((entry) =>
          entry.role === 'assistant' &&
          entry.modelId === savedModelId &&
          !entry.error &&
          Boolean(entry.content || entry.reasoning)
        );
        if (savedModelId === FORMER_DEFAULT_MODEL_ID && !hasSuccessfulResponse) {
          state.selectedModelId = DEFAULT_MODEL_ID;
          migratedFormerDefault = true;
        } else {
          state.selectedModelId = savedModelId;
        }
      }
      if (saved && Number.isFinite(Number(saved.totalCost)) && Number(saved.totalCost) >= 0) state.totalCost = Number(saved.totalCost);
      if (migratedFormerDefault) {
        setStatus('Предыдущий выбор модели был недоступен. Выбрана Quasar AI.', 'info');
        saveState();
      }
    } catch (error) {}
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        selectedModelId: state.selectedModelId,
        totalCost: state.totalCost,
        messages: state.messages.filter((entry) => !entry.pending).map((entry) => ({
          id: entry.id,
          role: entry.role,
          content: entry.content,
          reasoning: entry.reasoning,
          modelId: entry.modelId,
          imageName: entry.imageName,
          error: entry.error,
          cost: entry.cost
        }))
      }));
    } catch (error) {}
  }

  function setStatus(text, type = '') {
    state.status = { text: String(text || ''), type };
    if (elements.status) {
      elements.status.textContent = state.status.text;
      elements.status.className = `model-sandbox-status${type ? ` model-sandbox-status-${type}` : ''}`;
    }
  }

  function clearPendingImage() {
    state.pendingImage = null;
    if (elements.file) elements.file.value = '';
  }

  function renderModelOptions() {
    if (!elements.modelSelect) return;
    elements.modelSelect.replaceChildren(...MODELS.map((model, index) => {
      const option = document.createElement('option');
      option.value = String(index);
      option.textContent = `Quasar AI · вариант ${index + 1} | Вход ${model.priceIn} ₽ / Выход ${model.priceOut} ₽ за 1 млн${model.vision ? ' 📷' : ''}`;
      return option;
    }));
  }

  function createCostPlate(cost) {
    const model = getModel(cost.modelId);
    const plate = document.createElement('div');
    plate.className = 'model-sandbox-cost';
    const title = document.createElement('div');
    title.className = 'model-sandbox-cost-title';
    title.textContent = model
      ? `Quasar AI · тариф: ${model.priceIn} ₽ вход / ${model.priceOut} ₽ выход за 1 млн`
      : 'Quasar AI';
    const tokens = document.createElement('div');
    tokens.textContent = `Вход: ${formatTokens(cost.promptTokens)} ток. · Выход: ${formatTokens(cost.completionTokens)} ток.${cost.estimated ? ' · оценка символов' : ''}`;
    const price = document.createElement('div');
    price.className = 'model-sandbox-cost-price';
    price.textContent = `Стоимость запроса: ~${formatRub(cost.totalCost)} (Вход: ${formatRub(cost.inputCost)} + Выход: ${formatRub(cost.outputCost)})`;
    plate.append(title, tokens, price);
    return plate;
  }

  function createMessageElement(entry) {
    const article = document.createElement('article');
    article.className = `model-sandbox-message model-sandbox-message-${entry.role}`;
    const meta = document.createElement('div');
    meta.className = 'model-sandbox-message-meta';
    meta.textContent = entry.role === 'user' ? 'Вы' : 'Quasar AI';
    const body = document.createElement('div');
    body.className = 'model-sandbox-message-body';
    if (entry.imageName) {
      const photo = document.createElement('div');
      photo.className = 'model-sandbox-photo-label';
      photo.textContent = `📷 ${entry.imageName}`;
      body.append(photo);
    }
    const text = document.createElement('div');
    text.className = 'model-sandbox-message-text';
    text.textContent = entry.content || (entry.pending ? 'Ожидаю ответ…' : '');
    body.append(text);
    if (entry.reasoning) {
      const details = document.createElement('details');
      details.className = 'model-sandbox-reasoning';
      const summary = document.createElement('summary');
      summary.textContent = 'Мысли модели';
      const reasoning = document.createElement('div');
      reasoning.textContent = entry.reasoning;
      details.append(summary, reasoning);
      body.append(details);
    }
    if (entry.error) {
      const error = document.createElement('div');
      error.className = 'model-sandbox-message-error';
      error.textContent = entry.error;
      body.append(error);
    }
    if (entry.cost) body.append(createCostPlate(entry.cost));
    article.append(meta, body);
    return article;
  }

  function renderMessages() {
    if (!elements.messages) return;
    const shouldScroll = elements.messages.scrollHeight - elements.messages.scrollTop - elements.messages.clientHeight < 80;
    elements.messages.replaceChildren();
    if (!state.messages.length) {
      const empty = document.createElement('div');
      empty.className = 'model-sandbox-empty';
      empty.textContent = 'Выберите модель, напишите сообщение и при необходимости прикрепите фото. История песочницы не связана с основными чатами.';
      elements.messages.append(empty);
    } else {
      state.messages.forEach((entry) => elements.messages.append(createMessageElement(entry)));
    }
    if (shouldScroll) elements.messages.scrollTop = elements.messages.scrollHeight;
  }

  function renderControls() {
    if (!elements.overlay) return;
    const model = selectedModel();
    if (!model.vision && state.pendingImage) clearPendingImage();
    elements.modelSelect.value = String(MODELS.indexOf(model));
    elements.modelSelect.disabled = state.busy;
    elements.total.textContent = formatRub(state.totalCost);
    elements.attach.hidden = !model.vision;
    elements.attach.disabled = state.busy;
    elements.file.disabled = !model.vision || state.busy;
    elements.input.disabled = state.busy;
    elements.send.disabled = state.busy || (!elements.input.value.trim() && !state.pendingImage);
    elements.send.textContent = state.busy ? 'Отправка…' : 'Отправить';
    elements.hint.textContent = model.vision ? '' : 'Эта модель работает только с текстом (без фото)';
    elements.attachmentPreview.hidden = !state.pendingImage;
    elements.attachmentName.textContent = state.pendingImage ? state.pendingImage.name : '';
    elements.removeAttachment.hidden = !state.pendingImage;
    setStatus(state.status.text, state.status.type);
  }

  function renderNow() {
    if (renderFrame !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(renderFrame);
    renderFrame = null;
    renderMessages();
    renderControls();
  }

  function scheduleRender() {
    if (renderFrame !== null) return;
    if (typeof requestAnimationFrame !== 'function') {
      renderNow();
      return;
    }
    renderFrame = requestAnimationFrame(() => {
      renderFrame = null;
      renderMessages();
      renderControls();
    });
  }

  function buildApiMessages(messages) {
    return messages
      .filter((entry) => !entry.pending && !entry.error)
      .map((entry) => {
        if (entry.role === 'user' && entry.imageData) {
          return {
            role: 'user',
            content: [
              { type: 'text', text: entry.content || '' },
              { type: 'image_url', image_url: { url: entry.imageData } }
            ]
          };
        }
        return { role: entry.role, content: entry.content || '' };
      })
      .filter((message) => message.role === 'user' || Boolean(message.content));
  }

  function responseError(response) {
    return response.json().catch(() => null).then((data) => {
      const raw = data && data.error;
      const message = typeof raw === 'string' ? raw : raw && raw.message ? raw.message : `HTTP ${response.status}`;
      const error = new Error(message);
      error.status = response.status;
      if (raw && typeof raw === 'object' && raw.code) error.code = raw.code;
      return error;
    });
  }

  function normalizeReasoningValue(value) {
    if (typeof value === 'string') return value;
    if (Array.isArray(value)) return value.map(normalizeReasoningValue).filter(Boolean).join('');
    if (value && typeof value === 'object') {
      return ['text', 'content', 'reasoning', 'reasoning_content', 'thought', 'thinking', 'reasoningText']
        .map((field) => normalizeReasoningValue(value[field]))
        .filter(Boolean)
        .join('');
    }
    return '';
  }

  function processPayload(payload, result, onPatch) {
    if (typeof payload === 'string') {
      try {
        payload = JSON.parse(payload);
      } catch (error) {
        return;
      }
    }
    if (!payload || typeof payload !== 'object') return;
    if (payload.error) {
      const raw = payload.error;
      const error = new Error(typeof raw === 'string' ? raw : raw.message || 'Ошибка upstream');
      if (raw && typeof raw === 'object') {
        if (raw.code) error.code = raw.code;
        if (raw.status) error.status = raw.status;
      }
      throw error;
    }
    const usage = payload.usage && typeof payload.usage === 'object' ? payload.usage : null;
    if (usage) result.usage = usage;
    const choice = Array.isArray(payload.choices) ? payload.choices[0] : null;
    const delta = choice && (choice.delta || choice.message) ? choice.delta || choice.message : payload.delta || {};
    const reasoningValue = delta.reasoning_content ?? delta.reasoning ?? delta.thought ?? delta.thinking ?? delta.reasoningText
      ?? choice?.reasoning_content ?? choice?.reasoning ?? choice?.thought ?? choice?.thinking ?? choice?.reasoningText
      ?? payload.reasoning_content ?? payload.reasoning ?? payload.thought ?? payload.thinking ?? payload.reasoningText;
    const content = delta.content ?? delta.text ?? choice?.text ?? payload.content;
    const reasoningText = reasoningValue === undefined || reasoningValue === null ? '' : normalizeReasoningValue(reasoningValue);
    const contentText = content === undefined || content === null ? '' : String(content);
    if (reasoningText) result.reasoning += reasoningText;
    if (contentText) result.content += contentText;
    onPatch({ content: contentText, reasoning: reasoningText, usage });
  }

  function processSseBlock(block, result, onPatch) {
    const data = block.split('\n')
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).replace(/^ /, ''))
      .join('\n');
    if (!data) return false;
    if (data.trim() === '[DONE]') return true;
    let payload;
    try {
      payload = JSON.parse(data);
    } catch (error) {
      throw new Error('Сервер вернул повреждённый SSE-поток');
    }
    processPayload(payload, result, onPatch);
    return false;
  }

  async function consumeResponse(response, onPatch) {
    const result = { content: '', reasoning: '', usage: null };
    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('application/json')) {
      processPayload(await response.json(), result, onPatch);
    } else {
      if (!response.body) throw new Error('Браузер не получил поток ответа');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let done = false;
      while (!done) {
        const { done: readerDone, value } = await reader.read();
        if (readerDone) break;
        if (!value || !value.byteLength) continue;
        buffer += decoder.decode(value, { stream: true }).replaceAll('\r\n', '\n').replaceAll('\r', '\n');
        let boundary = buffer.indexOf('\n\n');
        while (boundary !== -1 && !done) {
          const block = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          done = processSseBlock(block, result, onPatch);
          boundary = buffer.indexOf('\n\n');
        }
        if (done) {
          await reader.cancel().catch(() => {});
          break;
        }
      }
      buffer += decoder.decode();
      if (!done && buffer.trim()) processSseBlock(buffer, result, onPatch);
    }
    if (!result.content && !result.reasoning) throw new Error('EMPTY_RESPONSE');
    return result;
  }

  function getSandboxAttemptModels(model, hasImage) {
    const candidates = [model, getModel(DEFAULT_MODEL_ID), ...MODELS];
    const seen = new Set();
    return candidates.filter((candidate) => {
      if (!candidate || seen.has(candidate.id)) return false;
      seen.add(candidate.id);
      return !hasImage || candidate.vision;
    }).slice(0, 3);
  }

  function isRetryableSandboxError(error) {
    if (!error || error.name === 'AbortError') return false;
    const status = Number(error.status) || 0;
    if (['SANDBOX_MODEL_NOT_ALLOWED', 'SANDBOX_ACTION_NOT_ALLOWED', 'SANDBOX_VISION_UNSUPPORTED', 'RATE_LIMITED'].includes(error.code)) return false;
    if ([401, 403, 429].includes(status)) return false;
    if (status === 400 && error.code !== 'UPSTREAM_ERROR') return false;
    return !status || status >= 500 || status === 404 || error.code === 'UPSTREAM_ERROR' || error.code === 'UPSTREAM_TIMEOUT' || error.code === 'UPSTREAM_UNAVAILABLE';
  }

  async function sendSandboxMessage(event) {
    event.preventDefault();
    if (state.busy) return;
    const model = selectedModel();
    const text = elements.input.value.trim();
    const image = state.pendingImage;
    if (!text && !image) {
      setStatus('Введите сообщение или прикрепите фото.', 'warning');
      renderControls();
      return;
    }
    if (image && !model.vision) {
      clearPendingImage();
      setStatus('Эта модель работает только с текстом (без фото)', 'warning');
      renderNow();
      return;
    }
    const serial = ++requestSerial;
    const userEntry = {
      id: makeId(),
      role: 'user',
      content: text,
      imageData: image ? image.dataUrl : null,
      imageName: image ? image.name : ''
    };
    const assistantEntry = {
      id: makeId(),
      role: 'assistant',
      modelId: model.id,
      content: '',
      reasoning: '',
      pending: true,
      error: '',
      cost: null,
      usage: null
    };
    state.messages.push(userEntry, assistantEntry);
    state.pendingImage = null;
    elements.input.value = '';
    if (elements.file) elements.file.value = '';
    state.busy = true;
    setStatus('', '');
    saveState();
    renderNow();
    const controller = new AbortController();
    activeController = controller;
    const attemptModels = getSandboxAttemptModels(model, Boolean(image));
    const apiMessages = buildApiMessages(state.messages);
    const inputCharacters = JSON.stringify(apiMessages).length;
    try {
      for (let attemptIndex = 0; attemptIndex < attemptModels.length; attemptIndex += 1) {
        const attemptModel = attemptModels[attemptIndex];
        assistantEntry.modelId = attemptModel.id;
        assistantEntry.content = '';
        assistantEntry.reasoning = '';
        assistantEntry.usage = null;
        assistantEntry.cost = null;
        let receivedOutput = false;
        try {
          const response = await fetch(ENDPOINT, {
            method: 'POST',
            mode: 'cors',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              model: 'sandbox',
              sandboxModelId: attemptModel.id,
              messages: apiMessages,
              stream: true,
              max_tokens: 1000,
              temperature: 0.2
            }),
            signal: controller.signal,
            credentials: 'omit',
            referrerPolicy: 'no-referrer',
            cache: 'no-store'
          });
          if (!response.ok) throw await responseError(response);
          const result = await consumeResponse(response, (patch) => {
            if (serial !== requestSerial) return;
            if (patch.content || patch.reasoning) receivedOutput = true;
            assistantEntry.content += patch.content || '';
            assistantEntry.reasoning += patch.reasoning || '';
            if (patch.usage) assistantEntry.usage = patch.usage;
            scheduleRender();
          });
          if (serial !== requestSerial) return;
          assistantEntry.content = result.content;
          assistantEntry.reasoning = result.reasoning;
          assistantEntry.usage = result.usage;
          const cost = calculateCost(attemptModel, result.usage, inputCharacters, result.content.length + result.reasoning.length);
          assistantEntry.cost = { modelId: attemptModel.id, ...cost };
          assistantEntry.pending = false;
          state.totalCost += cost.totalCost;
          setStatus('', '');
          saveState();
          renderNow();
          return;
        } catch (error) {
          if (serial !== requestSerial) return;
          if (error.name === 'AbortError' || receivedOutput || !isRetryableSandboxError(error) || attemptIndex >= attemptModels.length - 1) {
            throw error;
          }
          setStatus('Quasar AI временно недоступен. Пробуем другой вариант…', 'info');
        }
      }
    } catch (error) {
      if (serial !== requestSerial) return;
      assistantEntry.pending = false;
      if (error.name === 'AbortError') {
        assistantEntry.error = 'Запрос отменён';
        setStatus(assistantEntry.error, 'info');
        saveState();
        renderNow();
        return;
      }
      assistantEntry.error = error.status === 503
        ? 'Модель временно недоступна. Выберите другую модель или повторите позже.'
        : error.message || 'Не удалось получить ответ';
      setStatus('', '');
      saveState();
      renderNow();
    } finally {
      if (serial === requestSerial) {
        state.busy = false;
        activeController = null;
        renderControls();
      }
    }
  }

  function handleModelChange() {
    const model = MODELS[Number(elements.modelSelect.value)] || getModel(elements.modelSelect.value);
    if (!model) return;
    state.selectedModelId = model.id;
    if (!model.vision) clearPendingImage();
    setStatus('', '');
    saveState();
    renderNow();
  }

  function handleFileChange(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    const model = selectedModel();
    if (!model.vision) {
      clearPendingImage();
      setStatus('Эта модель работает только с текстом (без фото)', 'warning');
      renderNow();
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      clearPendingImage();
      setStatus('Размер фото не должен превышать 5 МБ.', 'error');
      renderNow();
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const current = selectedModel();
      if (!current.vision) return;
      state.pendingImage = { dataUrl: String(reader.result || ''), name: file.name };
      setStatus('', '');
      renderNow();
    };
    reader.onerror = () => setStatus('Не удалось прочитать фото.', 'error');
    reader.readAsDataURL(file);
  }

  function clearSandbox() {
    requestSerial += 1;
    if (activeController) activeController.abort();
    activeController = null;
    state.busy = false;
    state.messages = [];
    state.totalCost = 0;
    clearPendingImage();
    if (elements.input) elements.input.value = '';
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (error) {}
    setStatus('Чат песочницы очищен.', 'success');
    renderNow();
  }

  function openSandbox() {
    if (!initialized) init();
    if (!elements.overlay) return;
    previousFocus = document.activeElement;
    isOpen = true;
    elements.overlay.hidden = false;
    document.body.classList.add('model-sandbox-open');
    renderNow();
    setTimeout(() => elements.modelSelect.focus(), 40);
  }

  function closeSandbox() {
    if (!elements.overlay) return;
    requestSerial += 1;
    if (activeController) activeController.abort();
    activeController = null;
    state.busy = false;
    state.messages = state.messages.filter((entry) => !entry.pending);
    isOpen = false;
    elements.overlay.hidden = true;
    document.body.classList.remove('model-sandbox-open');
    saveState();
    if (previousFocus && previousFocus.isConnected) previousFocus.focus();
  }

  function trapFocus(event) {
    if (!isOpen || event.key !== 'Tab' || !elements.overlay) return;
    const focusable = [...elements.overlay.querySelectorAll('button:not([disabled]), select:not([disabled]), textarea:not([disabled]), input:not([disabled])')]
      .filter((element) => !element.hidden && element.offsetParent !== null);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function bindEvents() {
    elements.close.addEventListener('click', closeSandbox);
    elements.clear.addEventListener('click', clearSandbox);
    elements.modelSelect.addEventListener('change', handleModelChange);
    elements.form.addEventListener('submit', sendSandboxMessage);
    elements.input.addEventListener('input', renderControls);
    elements.attach.addEventListener('click', () => {
      if (selectedModel().vision && !state.busy) elements.file.click();
    });
    elements.file.addEventListener('change', handleFileChange);
    elements.removeAttachment.addEventListener('click', () => {
      clearPendingImage();
      renderNow();
    });
    elements.overlay.addEventListener('keydown', (event) => {
      trapFocus(event);
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeSandbox();
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        event.stopPropagation();
      }
    });
  }

  function init() {
    if (initialized || typeof document === 'undefined') return;
    initialized = true;
    elements = {
      overlay: document.getElementById('model-sandbox'),
      close: document.getElementById('model-sandbox-close'),
      clear: document.getElementById('model-sandbox-clear'),
      modelSelect: document.getElementById('model-sandbox-model'),
      total: document.getElementById('model-sandbox-total'),
      messages: document.getElementById('model-sandbox-messages'),
      form: document.getElementById('model-sandbox-form'),
      input: document.getElementById('model-sandbox-input'),
      send: document.getElementById('model-sandbox-send'),
      attach: document.getElementById('model-sandbox-attach'),
      file: document.getElementById('model-sandbox-file'),
      attachmentPreview: document.getElementById('model-sandbox-attachment-preview'),
      attachmentName: document.getElementById('model-sandbox-attachment-name'),
      removeAttachment: document.getElementById('model-sandbox-remove-attachment'),
      hint: document.getElementById('model-sandbox-hint'),
      status: document.getElementById('model-sandbox-status')
    };
    if (!elements.overlay) return;
    loadState();
    renderModelOptions();
    bindEvents();
    renderNow();
  }

  const api = {
    open: openSandbox,
    close: closeSandbox,
    clear: clearSandbox,
    models: MODELS,
    getModel,
    calculateCost,
    estimateTokens,
    consumeResponse
  };
  const root = typeof window !== 'undefined' ? window : globalThis;
  root.QuasarModelSandbox = api;
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
    else init();
  }
})();
