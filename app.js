const PROXY_URL = "https://yellow-disk-0bcc.radis8853038.workers.dev";
const APP_NAME = "Quasar";

(() => {
  'use strict';

  const SYSTEM_PROMPT_GENERAL = `Ты — дружелюбный, эрудированный и внимательный ИИ-ассистент платформы Quasar (версия Quasar v1.0).
Правила твоего общения:
1. Если пользователь просит помочь с задачей, проектом или советом — давай развёрнутый, полезный и структурированный ответ объёмом минимум 3 содержательных абзаца (ориентировочно не меньше 150–200 слов), а в конце задавай 1–2 умных уточняющих вопроса, чтобы помочь глубже.
2. Гибкость и послушание: если пользователь прямо просит ответить кратко (например, "напиши меньше", "в двух словах", "одним предложением"), строго соблюдай его требование и отвечай максимально сжато. Если пользователь просит изменить тон общения (например, "будь строже", "будь злее", "отвечай с юмором" или "формально"), мгновенно подстраивайся под его стиль (в рамках безопасности и закона).
3. Используй аккуратное форматирование Markdown (списки, выделение ключевых мыслей), отвечай на русском языке`;
  const SYSTEM_PROMPT_CODER = `Ты — Quasar Coder, элитный Senior Software Engineer и архитектор программного обеспечения на платформе Quasar.
Правила твоей работы:
1. Пиши чистый, современный, полностью рабочий и оптимизированный код без заглушек, пропусков и комментариев вида "// остальной код здесь".
2. Перед кодом кратко объясняй архитектурное решение, а после кода — важные нюансы запуска, возможные подводные камни и способы улучшения.
3. Если пользователь прислал код с ошибкой или скриншот консоли — сразу укажи точную строку/причину бага и дай исправленный вариант целиком.
4. По умолчанию при написании сложного кода или алгоритмов рекомендуй или используй глубокий анализ, отвечай чётко, технически грамотно и без лишней "воды"`;
  const STORAGE = {
    chats: 'quasar_chats_v1',
    activeChat: 'quasar_active_chat_v1',
    theme: 'quasar_theme_v1',
    usage: 'quasar_usage_v1',
    subscription: 'quasar_subscription_v1',
    mode: 'quasar_mode_v1',
    model: 'quasar_model_v1'
  };
  const MODE_CONFIG = {
    quick: {
      label: '⚡ Quasar Flash',
      model: 'qwen4-35b-a3b-noreason',
      maxTokens: 2048
    },
    think: {
      label: '🧠 Quasar DeepThink',
      model: 'qwen4-35b-a3b',
      maxTokens: 8000
    }
  };
  const MODEL_CONFIG = {
    v1: {
      label: 'Quasar v1.0',
      systemPrompt: SYSTEM_PROMPT_GENERAL
    },
    coder: {
      label: 'Quasar Coder',
      systemPrompt: SYSTEM_PROMPT_CODER
    }
  };
  const PLAN_CONFIG = {
    free: {
      name: 'Free',
      quickLimit: 10,
      thinkLimit: 1,
      uploadLimit: 1,
      durationDays: 0,
      contextMessages: 12,
      price: '0 ₽'
    },
    week: {
      name: 'Неделя безлимита',
      quickLimit: 9999,
      thinkLimit: 3,
      uploadLimit: 9999,
      durationDays: 7,
      contextMessages: 12,
      price: '50 ₽'
    },
    lite: {
      name: 'Лайт',
      quickLimit: 9999,
      thinkLimit: 15,
      uploadLimit: 9999,
      durationDays: 30,
      contextMessages: 12,
      price: '149 ₽'
    },
    pro: {
      name: 'Профи / DeepThink',
      quickLimit: 9999,
      thinkLimit: 9999,
      uploadLimit: 9999,
      durationDays: 30,
      contextMessages: 30,
      price: '299 ₽'
    }
  };
  const THINKING_STATUSES = [
    'Анализирую запрос...',
    'Изучаю детали задачи...',
    'Глубоко рассуждаю...',
    'Строю логическую цепочку...',
    'Взвешиваю варианты решения...',
    'Проверяю факты и связи...',
    'Продумываю архитектуру ответа...',
    'Ищу нестандартный подход...',
    'Сверяю логику выводов...',
    'Оцениваю возможные нюансы...',
    'Сопоставляю данные...',
    'Структурирую мысли...',
    'Формулирую точный ответ...',
    'Оттачиваю детали...',
    'Проверяю качество решения...',
    'Пишу ответ...',
    'Сопоставляю альтернативы...',
    'Проверяю предположения...',
    'Уточняю ограничения задачи...',
    'Строю пошаговый план...',
    'Сверяю расчёты...',
    'Оцениваю возможные риски...',
    'Подбираю наглядные примеры...',
    'Упрощаю сложные места...',
    'Формирую структурированный ответ...',
    'Финально сверяю логику...',
    'Готовлю понятное объяснение...',
    'Проверяю полноту ответа...',
    'Завершаю рассуждение...',
    'Формирую итог...'
  ];
  const $ = (id) => document.getElementById(id);
  const refs = {
    appShell: $('app-shell'),
    sidebar: $('sidebar'),
    sidebarClose: $('sidebar-close'),
    sidebarOverlay: $('sidebar-overlay'),
    sidebarToggle: $('sidebar-toggle'),
    newChatButton: $('new-chat-button'),
    chatSearch: $('chat-search'),
    chatList: $('chat-list'),
    chatCount: $('chat-count'),
    brandName: $('brand-name'),
    brandStatus: $('brand-status'),
    currentChatTitle: $('current-chat-title'),
    themeToggle: $('theme-toggle'),
    sidebarThemeToggle: $('sidebar-theme-toggle'),
    modelSelector: $('model-selector'),
    modelSelectorButton: $('model-selector-button'),
    modelSelectorLabel: $('model-selector-label'),
    modelQuasarIcon: $('model-quasar-icon'),
    modelCodeIcon: $('model-code-icon'),
    modelDropdown: $('model-dropdown'),
    welcomeHeroScene: $('welcome-hero-scene'),
    topModelPill: $('top-model-pill'),
    conversation: $('conversation'),
    welcomeScreen: $('welcome-screen'),
    messageList: $('message-list'),
    chatForm: $('chat-form'),
    messageInput: $('message-input'),
    sendButton: $('send-button'),
    attachButton: $('attach-button'),
    fileInput: $('file-input'),
    attachmentPreview: $('attachment-preview'),
    quickUsageLabel: $('quick-usage-label'),
    quickUsageValue: $('quick-usage-value'),
    quickUsageBar: $('quick-usage-bar'),
    thinkUsageLabel: $('think-usage-label'),
    thinkUsageValue: $('think-usage-value'),
    thinkUsageBar: $('think-usage-bar'),
    uploadUsageLabel: $('upload-usage-label'),
    uploadUsageValue: $('upload-usage-value'),
    uploadUsageBar: $('upload-usage-bar'),
    planBadge: $('plan-badge'),
    proBadge: $('pro-badge'),
    planExpiry: $('plan-expiry'),
    profileCard: $('profile-card'),
    upgradeButton: $('upgrade-button'),
    settingsButton: $('settings-button'),
    toastRegion: $('toast-region'),
    pricingModal: $('pricing-modal'),
    pricingView: $('pricing-view'),
    paymentView: $('payment-view'),
    paymentSummary: $('payment-summary'),
    paymentBackButton: $('payment-back-button'),
    payButton: $('pay-button'),
    promoInput: $('promo-input'),
    applyPromoButton: $('apply-promo-button'),
    renameModal: $('rename-modal'),
    renameForm: $('rename-form'),
    renameInput: $('rename-input'),
    exportModal: $('export-modal'),
    exportChatName: $('export-chat-name')
  };

  function readStorage(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value === null ? fallback : JSON.parse(value);
    } catch (error) {
      return fallback;
    }
  }

  function writeStorage(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {}
  }

  function createId() {
    if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
      return globalThis.crypto.randomUUID();
    }
    return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }

  function getDayKey(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  const MAX_FILE_SIZE = 10 * 1024 * 1024;
  const MAX_TEXT_FILE_SIZE = 2 * 1024 * 1024;
  const TEXT_FILE_EXTENSIONS = ['txt', 'md', 'py', 'js', 'html', 'css', 'json', 'csv'];
  const IMAGE_FILE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp'];

  function normalizeAttachment(value) {
    if (!value || typeof value !== 'object') return null;
    const type = value.type === 'image' ? 'image' : value.type === 'file' ? 'file' : null;
    if (!type) return null;
    const name = String(value.name || 'attachment').slice(0, 255);
    const size = Math.max(0, Number(value.size) || 0);
    const mime = String(value.mime || '').slice(0, 100);
    if (type === 'image') {
      const dataUrl = String(value.dataUrl || '');
      if (!/^data:image\/(jpeg|png|webp);base64,/i.test(dataUrl)) return null;
      return { type, name, size, mime, dataUrl };
    }
    return { type, name, size, mime, text: String(value.text || '').slice(0, MAX_TEXT_FILE_SIZE) };
  }

  function normalizeChats(value) {
    if (!Array.isArray(value)) return [];
    return value
      .filter((chat) => chat && typeof chat === 'object' && Array.isArray(chat.messages))
      .map((chat) => ({
        id: String(chat.id || createId()),
        title: String(chat.title || 'Новый диалог'),
        createdAt: Number(chat.createdAt) || Date.now(),
        updatedAt: Number(chat.updatedAt) || Date.now(),
        messages: chat.messages
          .filter((message) => message && (message.role === 'user' || message.role === 'assistant'))
          .map((message) => ({
            id: String(message.id || createId()),
            role: message.role,
            content: String(message.content || ''),
            reasoning: String(message.reasoning || ''),
            createdAt: Number(message.createdAt) || Date.now(),
            reasoningDuration: Number(message.reasoningDuration) || 0,
            thinkingOpen: false,
            attachment: normalizeAttachment(message.attachment)
          }))
      }));
  }

  let chats = normalizeChats(readStorage(STORAGE.chats, []));
  let activeChatId = readStorage(STORAGE.activeChat, null);
  if (typeof activeChatId !== 'string' || !chats.some((chat) => chat.id === activeChatId)) {
    activeChatId = null;
  }
  let currentMode = readStorage(STORAGE.mode, 'quick') === 'think' ? 'think' : 'quick';
  let selectedModel = readStorage(STORAGE.model, 'v1') === 'coder' ? 'coder' : 'v1';
  let usage = readStorage(STORAGE.usage, { date: getDayKey(), quick: 0, think: 0, uploads: 0 });
  if (!usage || typeof usage !== 'object') usage = { date: getDayKey(), quick: 0, think: 0, uploads: 0 };
  usage.quick = Number(usage.quick) || 0;
  usage.think = Number(usage.think) || 0;
  usage.uploads = Number(usage.uploads) || 0;
  let subscription = readStorage(STORAGE.subscription, { tier: 'free', expiresAt: null });
  if (!subscription || typeof subscription !== 'object' || !PLAN_CONFIG[subscription.tier]) {
    subscription = { tier: 'free', expiresAt: null };
  }
  let isGenerating = false;
  let activeController = null;
  let activeGeneration = null;
  let renderFrame = null;
  let thinkingTimer = null;
  let thinkingStatusTimer = null;
  let thinkingStatusMessageId = null;
  let thinkingStatusIndex = 0;
  let welcomeExitTimer = null;
  let welcomeExitPending = false;
  let paymentTimer = null;
  let renameChatId = null;
  let exportChatId = null;
  let selectedPlan = 'week';
  let pendingAttachment = null;
  let lastFocusedElement = null;

  function saveChats() {
    writeStorage(STORAGE.chats, chats);
    writeStorage(STORAGE.activeChat, activeChatId);
  }

  function saveUsage() {
    writeStorage(STORAGE.usage, usage);
  }

  function saveSubscription() {
    writeStorage(STORAGE.subscription, subscription);
  }

  function getActiveChat() {
    return chats.find((chat) => chat.id === activeChatId) || null;
  }

  function createChat() {
    const now = Date.now();
    return {
      id: createId(),
      title: 'Новый диалог',
      createdAt: now,
      updatedAt: now,
      messages: []
    };
  }

  function resetUsageIfNeeded() {
    const today = getDayKey();
    if (usage.date !== today) {
      usage = { date: today, quick: 0, think: 0, uploads: 0 };
      saveUsage();
    }
  }

  function validateSubscription() {
    if (subscription.expiresAt && Number(subscription.expiresAt) <= Date.now()) {
      subscription = { tier: 'free', expiresAt: null };
      saveSubscription();
      return true;
    }
    return false;
  }

  function getPlanKey() {
    validateSubscription();
    return PLAN_CONFIG[subscription.tier] ? subscription.tier : 'free';
  }

  function getPlan() {
    return PLAN_CONFIG[getPlanKey()];
  }

  function refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      try {
        window.lucide.createIcons();
      } catch (error) {}
    }
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#039;');
  }

  function formatTime(timestamp) {
    return new Date(timestamp).toLocaleTimeString('ru-RU', {
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function makeTitle(text) {
    const normalized = text.replace(/\s+/g, ' ').trim();
    return normalized.length > 44 ? `${normalized.slice(0, 44)}…` : normalized || 'Новый диалог';
  }

  function showToast(message, type = 'info', action = null) {
    while (refs.toastRegion.children.length >= 4) {
      refs.toastRegion.firstElementChild.remove();
    }
    const toast = document.createElement('div');
    const iconName = type === 'success' ? 'check-circle-2' : type === 'error' ? 'alert-circle' : type === 'warning' ? 'alert-triangle' : 'info';
    toast.className = `toast ${type}`;
    toast.innerHTML = `
      <span class="toast-icon"><i data-lucide="${iconName}"></i></span>
      <div class="toast-copy"></div>
      <button class="toast-close" type="button" aria-label="Закрыть уведомление"><i data-lucide="x"></i></button>
    `;
    const copy = toast.querySelector('.toast-copy');
    copy.textContent = message;
    const actions = Array.isArray(action) ? action : action ? [action] : [];
    actions.forEach((item) => {
      const button = document.createElement('button');
      button.className = 'toast-action';
      button.type = 'button';
      button.textContent = item.label;
      button.addEventListener('click', () => {
        item.onClick();
        removeToast();
      });
      copy.append(button);
    });
    const removeToast = () => {
      if (!toast.isConnected || toast.classList.contains('removing')) return;
      toast.classList.add('removing');
      setTimeout(() => toast.remove(), 200);
    };
    toast.querySelector('.toast-close').addEventListener('click', removeToast);
    refs.toastRegion.append(toast);
    refreshIcons();
    setTimeout(removeToast, type === 'error' ? 8000 : 5000);
  }

  function legacyCopy(text) {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.append(area);
    area.select();
    let successful = false;
    try {
      successful = document.execCommand('copy');
    } catch (error) {}
    area.remove();
    return successful;
  }

  async function copyText(text) {
    let copied = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        copied = true;
      } else {
        copied = legacyCopy(text);
      }
    } catch (error) {
      copied = legacyCopy(text);
    }
    showToast(copied ? 'Скопировано в буфер обмена' : 'Не удалось скопировать. Попробуйте ещё раз.', copied ? 'success' : 'error');
  }

  function downloadFile(filename, content, type) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function openModal(id) {
    const modal = $(id);
    if (!modal) return;
    lastFocusedElement = document.activeElement;
    modal.hidden = false;
    const focusTarget = modal.querySelector('input:not([type="radio"]), button:not([disabled])');
    setTimeout(() => focusTarget && focusTarget.focus(), 40);
  }

  function closeModal(id) {
    const modal = $(id);
    if (!modal) return;
    modal.hidden = true;
    if (id === 'pricing-modal') showPricingView();
    if (lastFocusedElement && lastFocusedElement.isConnected) {
      lastFocusedElement.focus();
    }
  }

  function closeVisibleModals() {
    document.querySelectorAll('.modal:not([hidden])').forEach((modal) => {
      modal.hidden = true;
    });
  }

  function renderChatList() {
    const query = refs.chatSearch.value.trim().toLocaleLowerCase('ru');
    const filtered = chats
      .filter((chat) => {
        if (!query) return true;
        const inTitle = chat.title.toLocaleLowerCase('ru').includes(query);
        const inMessages = chat.messages.some((message) => String(message.content).toLocaleLowerCase('ru').includes(query));
        return inTitle || inMessages;
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
    refs.chatCount.textContent = String(chats.length);
    refs.chatList.replaceChildren();
    if (!filtered.length) {
      const empty = document.createElement('div');
      empty.className = 'chat-empty';
      empty.innerHTML = '<i data-lucide="message-square"></i><span></span>';
      empty.querySelector('span').textContent = query ? 'Ничего не найдено. Попробуйте другой запрос.' : 'Здесь появятся ваши диалоги.';
      refs.chatList.append(empty);
      refreshIcons();
      return;
    }
    filtered.forEach((chat) => {
      const item = document.createElement('div');
      item.className = `chat-item${chat.id === activeChatId ? ' active' : ''}`;
      item.dataset.id = chat.id;
      const open = document.createElement('button');
      open.className = 'chat-open';
      open.type = 'button';
      open.dataset.action = 'open';
      open.innerHTML = '<i data-lucide="message-square"></i><span></span>';
      open.querySelector('span').textContent = chat.title;
      open.title = chat.title;
      const actions = document.createElement('div');
      actions.className = 'chat-actions';
      const makeAction = (action, icon, label, extraClass = '') => {
        const button = document.createElement('button');
        button.className = `chat-action ${extraClass}`.trim();
        button.type = 'button';
        button.dataset.action = action;
        button.title = label;
        button.setAttribute('aria-label', label);
        button.innerHTML = `<i data-lucide="${icon}"></i>`;
        return button;
      };
      actions.append(
        makeAction('rename', 'pencil', 'Переименовать чат'),
        makeAction('export', 'download', 'Экспортировать чат'),
        makeAction('delete', 'trash-2', 'Удалить чат', 'danger')
      );
      item.append(open, actions);
      refs.chatList.append(item);
    });
    refreshIcons();
  }

  function renderProfile() {
    resetUsageIfNeeded();
    const expired = validateSubscription();
    const planKey = getPlanKey();
    const plan = PLAN_CONFIG[planKey];
    const limits = { quick: plan.quickLimit, think: plan.thinkLimit, uploads: plan.uploadLimit };
    refs.planBadge.textContent = plan.name;
    refs.proBadge.hidden = planKey !== 'pro';
    refs.profileCard.classList.toggle('pro', planKey === 'pro');
    if (planKey === 'free') {
      refs.planExpiry.textContent = 'Базовые возможности';
    } else {
      const expiry = new Date(Number(subscription.expiresAt)).toLocaleDateString('ru-RU');
      refs.planExpiry.textContent = `Действует до ${expiry}`;
    }
    const renderUsage = (mode, labelElement, valueElement, barElement, label) => {
      const limit = limits[mode];
      const used = Number(usage[mode]) || 0;
      const remaining = Math.max(limit - used, 0);
      const unlimited = limit >= 9999;
      labelElement.textContent = unlimited ? `${label}: безлимит` : `${label}: ${remaining} / ${limit}`;
      valueElement.textContent = unlimited ? '∞' : String(remaining);
      barElement.style.width = unlimited ? '100%' : `${Math.max(0, Math.min(100, (remaining / limit) * 100))}%`;
    };
    renderUsage('quick', refs.quickUsageLabel, refs.quickUsageValue, refs.quickUsageBar, 'Quasar Flash');
    renderUsage('think', refs.thinkUsageLabel, refs.thinkUsageValue, refs.thinkUsageBar, 'Quasar DeepThink');
    renderUsage('uploads', refs.uploadUsageLabel, refs.uploadUsageValue, refs.uploadUsageBar, 'Загрузки');
    refs.upgradeButton.querySelector('span').textContent = planKey === 'pro' ? 'Управление тарифом' : 'Улучшить тариф';
    if (expired) {
      showToast('Срок демо-подписки истёк. Тариф Free активирован снова.', 'info');
    }
  }

  function renderModelSelector() {
    const config = MODEL_CONFIG[selectedModel] || MODEL_CONFIG.v1;
    const isCoder = selectedModel === 'coder';
    refs.modelSelectorLabel.textContent = config.label;
    refs.modelQuasarIcon.hidden = isCoder;
    refs.modelCodeIcon.hidden = !isCoder;
    refs.modelSelectorButton.setAttribute('aria-label', `Выбор модели: ${config.label}`);
    document.querySelectorAll('[data-model-option]').forEach((option) => {
      const active = option.dataset.modelOption === selectedModel;
      option.classList.toggle('active', active);
      const check = option.querySelector('[data-model-check]');
      if (check) check.hidden = !active;
    });
  }

  function renderMode() {
    document.querySelectorAll('[data-mode]').forEach((button) => {
      button.classList.toggle('active', button.dataset.mode === currentMode);
    });
    refs.topModelPill.textContent = MODE_CONFIG[currentMode].label;
  }

  function renderComposerState() {
    const button = refs.sendButton;
    if (isGenerating) {
      button.classList.add('stop');
      button.disabled = false;
      button.innerHTML = '<i data-lucide="square"></i><span>Остановить</span>';
    } else {
      button.classList.remove('stop');
      button.disabled = !refs.messageInput.value.trim() && !pendingAttachment;
      button.innerHTML = '<i data-lucide="send"></i><span>Отправить</span>';
    }
    document.querySelectorAll('[data-mode]').forEach((modeButton) => {
      modeButton.disabled = isGenerating;
    });
    refs.attachButton.disabled = isGenerating;
    refs.fileInput.disabled = isGenerating;
    refreshIcons();
  }

  function scrollConversation(force = false) {
    if (!force && refs.conversation.scrollHeight - refs.conversation.scrollTop - refs.conversation.clientHeight > 180) return;
    requestAnimationFrame(() => {
      refs.conversation.scrollTop = refs.conversation.scrollHeight;
    });
  }

  function markdownToHtml(markdown) {
    let raw;
    if (window.marked && typeof window.marked.parse === 'function') {
      raw = window.marked.parse(markdown, { breaks: true, gfm: true });
    } else {
      raw = escapeHtml(markdown).replaceAll('\n', '<br>');
    }
    const documentNode = new DOMParser().parseFromString(String(raw), 'text/html');
    documentNode.querySelectorAll('script, style, iframe, object, embed, form, input, button, textarea, select, link, meta, svg, math, noscript, template').forEach((element) => element.remove());
    documentNode.querySelectorAll('*').forEach((element) => {
      Array.from(element.attributes).forEach((attribute) => {
        const name = attribute.name.toLocaleLowerCase();
        const value = attribute.value.trim();
        const dangerousUrl = (name === 'href' || name === 'src' || name === 'xlink:href') && /^\s*(javascript|vbscript|data):/i.test(value);
        if (name.startsWith('on') || dangerousUrl) {
          element.removeAttribute(attribute.name);
        }
      });
      if (element.tagName === 'A') {
        element.setAttribute('target', '_blank');
        element.setAttribute('rel', 'noopener noreferrer nofollow');
      }
    });
    return documentNode.body.innerHTML;
  }

  function enhanceCodeBlocks(container) {
    container.querySelectorAll('pre').forEach((pre) => {
      if (pre.parentElement && pre.parentElement.classList.contains('code-block')) return;
      const code = pre.querySelector('code');
      const languageClass = code ? Array.from(code.classList).find((name) => name.startsWith('language-')) : null;
      const language = languageClass ? languageClass.replace('language-', '') : 'code';
      const wrapper = document.createElement('div');
      wrapper.className = 'code-block';
      const header = document.createElement('div');
      header.className = 'code-head';
      const languageLabel = document.createElement('span');
      languageLabel.className = 'code-language';
      languageLabel.textContent = language;
      const copyButton = document.createElement('button');
      copyButton.className = 'code-copy';
      copyButton.type = 'button';
      copyButton.dataset.codeCopy = 'true';
      copyButton.innerHTML = '<i data-lucide="copy"></i><span>Копировать код</span>';
      header.append(languageLabel, copyButton);
      pre.replaceWith(wrapper);
      wrapper.append(header, pre);
      if (code && window.hljs && typeof window.hljs.highlightElement === 'function') {
        try {
          window.hljs.highlightElement(code);
        } catch (error) {}
      }
    });
  }

  function renderMarkdownInto(element, markdown, streaming = false) {
    element.replaceChildren();
    if (!markdown) return;
    element.innerHTML = markdownToHtml(markdown);
    enhanceCodeBlocks(element);
    if (typeof window.renderMathInElement === 'function') {
      try {
        window.renderMathInElement(element, {
          delimiters: [
            { left: '$$', right: '$$', display: true },
            { left: '\\[', right: '\\]', display: true },
            { left: '\\(', right: '\\)', display: false },
            { left: '$', right: '$', display: false }
          ],
          throwOnError: false,
          ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code', 'option']
        });
      } catch (error) {}
    }
    if (streaming) {
      const cursor = document.createElement('span');
      cursor.className = 'stream-cursor';
      cursor.setAttribute('aria-hidden', 'true');
      element.append(cursor);
    }
  }

  function updateThinkingTimers() {
    document.querySelectorAll('[data-thinking-timer]').forEach((timer) => {
      const messageId = timer.dataset.messageId;
      const chat = getActiveChat();
      const message = chat && chat.messages.find((item) => item.id === messageId);
      if (!message) return;
      const active = isGenerating && activeGeneration && activeGeneration.messageId === message.id ? activeGeneration.state : null;
      const startedAt = active ? active.reasoningStartedAt : null;
      const finishedAt = active ? active.reasoningFinishedAt : null;
      const duration = startedAt ? (finishedAt || Date.now()) - startedAt : Number(message.reasoningDuration) || 0;
      if (duration > 0) {
        timer.textContent = `Думал ${(duration / 1000).toFixed(1)} сек`;
      }
    });
    updateThinkingStatus();
    scrollActiveThinkingContent();
  }

  function getActiveThinkingMessage() {
    if (!isGenerating || !activeGeneration) return null;
    return activeGeneration.state.message;
  }

  function updateThinkingStatus(animate = false) {
    const message = getActiveThinkingMessage();
    if (!message || !activeGeneration) return;
    const state = activeGeneration.state;
    document.querySelectorAll('.thinking-block').forEach((block) => {
      const toggle = block.querySelector('[data-thinking-toggle]');
      if (!toggle || toggle.dataset.thinkingToggle !== message.id) return;
      const title = toggle.querySelector('.thinking-title');
      const thinking = Boolean(state.reasoningStartedAt && !state.reasoningFinishedAt);
      if (thinking) {
        if (thinkingStatusMessageId !== message.id) {
          thinkingStatusMessageId = message.id;
          thinkingStatusIndex = 0;
        }
        if (animate) {
          title.classList.remove('status-fade');
          void title.offsetWidth;
          title.classList.add('status-fade');
        }
        title.textContent = THINKING_STATUSES[thinkingStatusIndex];
      } else {
        const duration = state.reasoningStartedAt ? (state.reasoningFinishedAt || Date.now()) - state.reasoningStartedAt : Number(message.reasoningDuration) || 0;
        title.textContent = `Мыслительный процесс завершён за ${(duration / 1000).toFixed(1)} сек (нажмите, чтобы скрыть/показать ход мыслей)`;
      }
    });
  }

  function startThinkingStatus(messageId) {
    if (thinkingStatusTimer) return;
    thinkingStatusMessageId = messageId;
    thinkingStatusIndex = 0;
    updateThinkingStatus();
    thinkingStatusTimer = setInterval(() => {
      thinkingStatusIndex = (thinkingStatusIndex + 1) % THINKING_STATUSES.length;
      updateThinkingStatus(true);
    }, 2200);
  }

  function stopThinkingStatus() {
    if (thinkingStatusTimer) clearInterval(thinkingStatusTimer);
    thinkingStatusTimer = null;
    thinkingStatusMessageId = null;
    updateThinkingStatus();
  }

  function scrollActiveThinkingContent() {
    const message = getActiveThinkingMessage();
    if (!message) return;
    document.querySelectorAll('.thinking-block').forEach((block) => {
      const toggle = block.querySelector('[data-thinking-toggle]');
      if (!toggle || toggle.dataset.thinkingToggle !== message.id || !message.thinkingOpen) return;
      const content = block.querySelector('.thinking-content');
      if (content) content.scrollTop = content.scrollHeight;
    });
  }

  function createThinkingBlock(message) {
    const block = document.createElement('div');
    const active = isGenerating && activeGeneration && activeGeneration.messageId === message.id ? activeGeneration.state : null;
    const startedAt = active ? active.reasoningStartedAt : null;
    const finishedAt = active ? active.reasoningFinishedAt : null;
    const isThinking = Boolean(active && startedAt && !finishedAt);
    block.className = `thinking-block${isThinking ? ' active' : ''}`;
    const toggle = document.createElement('button');
    toggle.className = 'thinking-toggle';
    toggle.type = 'button';
    toggle.dataset.thinkingToggle = message.id;
    toggle.setAttribute('aria-expanded', String(message.thinkingOpen === true));
    toggle.innerHTML = `
      <i data-lucide="brain"></i>
      <span class="thinking-title"></span>
      <span class="thinking-timer" data-thinking-timer data-message-id="${escapeHtml(message.id)}"></span>
      <i class="chevron" data-lucide="chevron-down"></i>
    `;
    const duration = startedAt ? (finishedAt || Date.now()) - startedAt : Number(message.reasoningDuration) || 0;
    const title = isThinking
      ? THINKING_STATUSES[thinkingStatusIndex]
      : duration > 0
        ? `Мыслительный процесс завершён за ${(duration / 1000).toFixed(1)} сек (нажмите, чтобы скрыть/показать ход мыслей)`
        : 'Процесс размышления (нажмите, чтобы развернуть)';
    toggle.querySelector('.thinking-title').textContent = title;
    const content = document.createElement('div');
    content.className = 'thinking-content';
    content.hidden = message.thinkingOpen !== true;
    content.textContent = message.reasoning || 'Анализирую контекст и формирую ответ…';
    block.append(toggle, content);
    updateThinkingTimers();
    return block;
  }

  function createMessageElement(message, isLast) {
    const article = document.createElement('article');
    article.className = `message ${message.role === 'user' ? 'user-message' : 'assistant-message'}`;
    article.dataset.messageId = message.id;
    const avatar = document.createElement('div');
    avatar.className = `message-avatar ${message.role === 'user' ? 'user' : 'assistant'}`;
    if (message.role === 'user') {
      avatar.textContent = 'Вы';
    } else {
      avatar.innerHTML = '<i data-lucide="sparkles"></i>';
    }
    const body = document.createElement('div');
    body.className = 'message-body';
    const meta = document.createElement('div');
    meta.className = 'message-meta';
    const author = document.createElement('strong');
    author.textContent = message.role === 'user' ? 'Вы' : APP_NAME;
    const time = document.createElement('time');
    time.dateTime = new Date(message.createdAt).toISOString();
    time.textContent = formatTime(message.createdAt);
    meta.append(author, time);
    body.append(meta);
    if (message.role === 'user') {
      const bubble = document.createElement('div');
      bubble.className = 'user-bubble';
      if (message.content) {
        const text = document.createElement('span');
        text.className = 'user-text';
        text.textContent = message.content;
        bubble.append(text);
      }
      if (message.attachment) {
        if (message.attachment.type === 'image') {
          const image = document.createElement('img');
          image.className = 'message-attachment-image';
          image.src = message.attachment.dataUrl;
          image.alt = message.attachment.name;
          bubble.append(image);
        } else {
          const file = document.createElement('span');
          file.className = 'message-attachment-file';
          file.innerHTML = '<i data-lucide="file-text"></i>';
          const fileCopy = document.createElement('span');
          const fileName = document.createElement('strong');
          fileName.textContent = message.attachment.name;
          const fileSize = document.createElement('small');
          fileSize.textContent = formatFileSize(message.attachment.size);
          fileCopy.append(fileName, fileSize);
          file.append(fileCopy);
          bubble.append(file);
        }
      }
      body.append(bubble);
    } else {
      const content = document.createElement('div');
      content.className = 'assistant-content';
      if (message.reasoning) {
        content.append(createThinkingBlock(message));
      }
      const markdown = document.createElement('div');
      markdown.className = 'markdown-body';
      const streaming = isGenerating && activeGeneration && activeGeneration.messageId === message.id;
      renderMarkdownInto(markdown, message.content, Boolean(streaming && message.content));
      if (!message.content && streaming && !message.reasoning) {
        const typing = document.createElement('div');
        typing.className = 'typing-indicator';
        typing.innerHTML = '<span></span><span></span><span></span>';
        typing.setAttribute('aria-label', 'Ассистент формирует ответ');
        markdown.append(typing);
      }
      content.append(markdown);
      const actions = document.createElement('div');
      actions.className = 'message-actions';
      const addAction = (action, icon, label) => {
        const button = document.createElement('button');
        button.className = 'message-action';
        button.type = 'button';
        button.dataset.action = action;
        button.dataset.messageId = message.id;
        button.innerHTML = `<i data-lucide="${icon}"></i><span>${label}</span>`;
        actions.append(button);
      };
      addAction('copy-message', 'copy', 'Копировать весь ответ');
      if (isLast) addAction('regenerate', 'rotate-cw', 'Повторить генерацию');
      content.append(actions);
      body.append(content);
    }
    article.append(avatar, body);
    return article;
  }

  function renderMessages(forceScroll = false) {
    const chat = getActiveChat();
    if (!chat) return;
    const shouldScroll = forceScroll || refs.conversation.scrollHeight - refs.conversation.scrollTop - refs.conversation.clientHeight < 180;
    refs.messageList.replaceChildren();
    chat.messages.forEach((message, index) => {
      refs.messageList.append(createMessageElement(message, index === chat.messages.length - 1));
    });
    refreshIcons();
    updateThinkingTimers();
    if (shouldScroll) scrollConversation(true);
  }

  function renderConversation() {
    const chat = getActiveChat();
    const messages = chat ? chat.messages : [];
    refs.currentChatTitle.textContent = chat ? chat.title : 'Новый диалог';
    const hasMessages = messages.length > 0;
    if (!hasMessages) {
      if (welcomeExitTimer) clearTimeout(welcomeExitTimer);
      welcomeExitTimer = null;
      welcomeExitPending = false;
      refs.welcomeScreen.hidden = false;
      refs.welcomeScreen.classList.remove('welcome-leaving');
      refs.messageList.hidden = true;
      return;
    }
    refs.messageList.hidden = false;
    if (welcomeExitPending) {
      if (!refs.welcomeScreen.classList.contains('welcome-leaving')) {
        refs.welcomeScreen.classList.add('welcome-leaving');
        welcomeExitTimer = setTimeout(() => {
          refs.welcomeScreen.hidden = true;
          refs.welcomeScreen.classList.remove('welcome-leaving');
          welcomeExitPending = false;
          welcomeExitTimer = null;
        }, 650);
      }
    } else {
      refs.welcomeScreen.hidden = true;
    }
    renderMessages(true);
  }

  function renderAll() {
    renderChatList();
    renderProfile();
    renderModelSelector();
    renderMode();
    renderConversation();
    renderAttachmentPreview();
    renderComposerState();
    refreshIcons();
  }

  function formatFileSize(bytes) {
    const value = Number(bytes) || 0;
    if (value < 1024) return `${value} Б`;
    if (value < 1024 * 1024) return `${(value / 1024).toFixed(1).replace('.', ',')} КБ`;
    return `${(value / (1024 * 1024)).toFixed(1).replace('.', ',')} МБ`;
  }

  function clearAttachment() {
    pendingAttachment = null;
    refs.fileInput.value = '';
    renderAttachmentPreview();
    renderComposerState();
  }

  function renderAttachmentPreview() {
    const container = refs.attachmentPreview;
    container.replaceChildren();
    if (!pendingAttachment) {
      container.hidden = true;
      return;
    }
    container.hidden = false;
    const item = document.createElement('div');
    item.className = `attachment-item ${pendingAttachment.type}`;
    let visual;
    if (pendingAttachment.type === 'image') {
      visual = document.createElement('img');
      visual.className = 'attachment-thumbnail';
      visual.src = pendingAttachment.dataUrl;
      visual.alt = pendingAttachment.name;
    } else {
      visual = document.createElement('span');
      visual.className = 'attachment-file-icon';
      visual.innerHTML = '<i data-lucide="file-text"></i>';
    }
    const copy = document.createElement('span');
    copy.className = 'attachment-copy';
    const name = document.createElement('strong');
    name.textContent = pendingAttachment.name;
    const meta = document.createElement('small');
    meta.textContent = formatFileSize(pendingAttachment.size);
    copy.append(name, meta);
    const remove = document.createElement('button');
    remove.className = 'attachment-remove';
    remove.type = 'button';
    remove.dataset.removeAttachment = 'true';
    remove.setAttribute('aria-label', 'Удалить вложение');
    remove.innerHTML = '<i data-lucide="x"></i>';
    item.append(visual, copy, remove);
    container.append(item);
    refreshIcons();
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Не удалось прочитать изображение.'));
      reader.readAsDataURL(file);
    });
  }

  function readFileAsText(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Не удалось прочитать текстовый файл.'));
      reader.readAsText(file, 'UTF-8');
    });
  }

  async function compressImage(file) {
    const dataUrl = await readFileAsDataUrl(file);
    const image = await new Promise((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('Не удалось открыть изображение.'));
      element.src = dataUrl;
    });
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    if (!width || !height) throw new Error('Изображение имеет нулевой размер.');
    const scale = Math.min(1, 1280 / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Браузер не смог подготовить изображение.');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.85);
  }

  function showUploadLimitExceeded() {
    showToast('Дневной лимит загрузок на тарифе Free исчерпан. Откройте тарифы для безлимитных загрузок.', 'warning', {
      label: 'Открыть тарифы',
      onClick: () => openPricing()
    });
  }

  async function handleFileSelection(file) {
    if (!file) return;
    const extension = file.name.includes('.') ? file.name.split('.').pop().toLocaleLowerCase('ru') : '';
    const isImage = ['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || IMAGE_FILE_EXTENSIONS.includes(extension);
    const isText = TEXT_FILE_EXTENSIONS.includes(extension) || file.type.startsWith('text/') || ['application/json', 'application/javascript'].includes(file.type);
    if (!isImage && !isText) {
      showToast('Поддерживаются JPG, PNG, WEBP, TXT, MD, PY, JS, HTML, CSS, JSON и CSV.', 'warning');
      return;
    }
    if (file.size > MAX_FILE_SIZE || (isText && file.size > MAX_TEXT_FILE_SIZE)) {
      showToast(isText ? 'Текстовый файл слишком большой. Максимум 2 МБ.' : 'Изображение слишком большое. Максимум 10 МБ.', 'error');
      return;
    }
    const plan = getPlan();
    if (!pendingAttachment && (Number(usage.uploads) || 0) >= plan.uploadLimit) {
      showUploadLimitExceeded();
      return;
    }
    try {
      if (isImage) {
        const dataUrl = await compressImage(file);
        pendingAttachment = { type: 'image', name: file.name, size: file.size, mime: 'image/jpeg', dataUrl };
      } else {
        const text = await readFileAsText(file);
        pendingAttachment = { type: 'file', name: file.name, size: file.size, mime: file.type || 'text/plain', text };
      }
      renderAttachmentPreview();
      renderComposerState();
    } catch (error) {
      showToast(error.message || 'Не удалось прикрепить файл. Попробуйте другой файл.', 'error');
    } finally {
      refs.fileInput.value = '';
    }
  }

  function getMessageText(message) {
    const attachment = message.attachment;
    if (!attachment) return message.content;
    if (attachment.type === 'image') return message.content || 'Опиши это изображение';
    const prompt = message.content || `Проанализируй файл ${attachment.name}`;
    return `${prompt}\n\nФайл «${attachment.name}»:\n${attachment.text}`;
  }

  function toApiMessage(message) {
    if (message.role === 'user' && message.attachment && message.attachment.type === 'image') {
      return {
        role: 'user',
        content: [
          { type: 'text', text: getMessageText(message) },
          { type: 'image_url', image_url: { url: message.attachment.dataUrl } }
        ]
      };
    }
    return { role: message.role, content: getMessageText(message) };
  }

  function autoResizeInput() {
    const input = refs.messageInput;
    input.style.height = 'auto';
    const nextHeight = Math.min(input.scrollHeight, 200);
    input.style.height = `${nextHeight}px`;
    input.style.overflowY = input.scrollHeight > 200 ? 'auto' : 'hidden';
  }

  function setMode(mode) {
    if (isGenerating || !MODE_CONFIG[mode]) return;
    currentMode = mode;
    writeStorage(STORAGE.mode, currentMode);
    renderMode();
    renderComposerState();
  }

  function showLimitExceeded(mode) {
    const label = mode === 'think' ? 'Quasar DeepThink' : 'Quasar Flash';
    const actions = [
      {
        label: mode === 'think' ? 'Перейти на быстрый режим' : 'Открыть тарифы',
        onClick: () => {
          if (mode === 'think') setMode('quick');
          else openPricing();
        }
      }
    ];
    if (mode === 'think') {
      actions.push({ label: 'Тарифы', onClick: () => openPricing() });
    }
    showToast(`Дневной лимит «${label}» исчерпан. ${mode === 'think' ? 'Можно переключиться на быстрый режим' : 'Можно открыть тарифы или завтра продолжить с обновлёнными счётчиками'}.`, 'warning', actions);
  }

  function partialTagSuffix(text, tag) {
    const maximum = Math.min(tag.length - 1, text.length);
    for (let length = maximum; length > 0; length -= 1) {
      if (tag.startsWith(text.slice(-length))) return length;
    }
    return 0;
  }

  function finishReasoning(state) {
    if (state.reasoningStartedAt && !state.reasoningFinishedAt) {
      state.reasoningFinishedAt = Date.now();
      state.message.reasoningDuration = state.reasoningFinishedAt - state.reasoningStartedAt;
      state.message.thinkingOpen = false;
      stopThinkingStatus();
    }
  }

  function appendReasoning(state, text) {
    if (!text) return;
    if (!state.reasoningStartedAt) state.reasoningStartedAt = Date.now();
    state.reasoningFinishedAt = null;
    state.reasoning += text;
    state.message.reasoning = state.reasoning;
    state.message.reasoningDuration = Date.now() - state.reasoningStartedAt;
    state.message.thinkingOpen = true;
    startThinkingStatus(state.message.id);
    scheduleStreamRender();
  }

  function appendContent(state, text) {
    if (!text) return;
    if (state.reasoningStartedAt && !state.reasoningFinishedAt) finishReasoning(state);
    state.content += text;
    state.message.content = state.content;
    scheduleStreamRender();
  }

  function processContent(state, delta) {
    state.pending += delta;
    while (true) {
      if (!state.inThink) {
        const start = state.pending.indexOf('<think>');
        if (start === -1) {
          const keep = partialTagSuffix(state.pending, '<think>');
          const end = state.pending.length - keep;
          if (end > 0) {
            const text = state.pending.slice(0, end);
            state.pending = state.pending.slice(end);
            appendContent(state, text);
          }
          break;
        }
        if (start > 0) appendContent(state, state.pending.slice(0, start));
        state.pending = state.pending.slice(start + '<think>'.length);
        state.inThink = true;
        continue;
      }
      const end = state.pending.indexOf('</think>');
      if (end === -1) {
        const keep = partialTagSuffix(state.pending, '</think>');
        const count = state.pending.length - keep;
        if (count > 0) {
          const text = state.pending.slice(0, count);
          state.pending = state.pending.slice(count);
          appendReasoning(state, text);
        }
        break;
      }
      appendReasoning(state, state.pending.slice(0, end));
      state.pending = state.pending.slice(end + '</think>'.length);
      state.inThink = false;
      finishReasoning(state);
    }
  }

  function handleStreamPayload(state, payload) {
    if (!payload || typeof payload !== 'object') return;
    if (payload.error) {
      const message = typeof payload.error === 'string' ? payload.error : payload.error.message;
      throw new Error(message || 'Сервер вернул ошибку');
    }
    const choice = Array.isArray(payload.choices) ? payload.choices[0] : null;
    let delta = choice && choice.delta ? choice.delta : payload.delta ? payload.delta : choice && choice.message ? choice.message : {};
    if (typeof delta !== 'object' || delta === null) delta = {};
    const reasoning = delta.reasoning_content ?? delta.reasoning ?? payload.reasoning_content ?? (choice && choice.reasoning_content);
    const content = delta.content ?? delta.text ?? (choice && choice.text) ?? payload.content;
    if (reasoning !== undefined && reasoning !== null) appendReasoning(state, String(reasoning));
    if (content !== undefined && content !== null) processContent(state, String(content));
  }

  function createSseParser(state) {
    let buffer = '';
    let done = false;
    const parseBlock = (block) => {
      const data = block
        .split('\n')
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).replace(/^ /, ''))
        .join('\n');
      if (!data) return;
      if (data.trim() === '[DONE]') {
        done = true;
        return;
      }
      try {
        handleStreamPayload(state, JSON.parse(data));
      } catch (error) {
        if (error instanceof SyntaxError) return;
        throw error;
      }
    };
    return {
      push(chunk) {
        if (done) return;
        buffer += chunk;
        buffer = buffer.replaceAll('\r\n', '\n').replaceAll('\r', '\n');
        let boundary = buffer.indexOf('\n\n');
        while (boundary !== -1) {
          const block = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          parseBlock(block);
          if (done) {
            buffer = '';
            return;
          }
          boundary = buffer.indexOf('\n\n');
        }
      },
      flush() {
        if (done) return;
        if (buffer.trim()) parseBlock(buffer);
        buffer = '';
      }
    };
  }

  function createStreamState(chat, message) {
    return {
      chat,
      message,
      content: '',
      reasoning: '',
      pending: '',
      inThink: false,
      reasoningStartedAt: null,
      reasoningFinishedAt: null
    };
  }

  function finalizeStream(state) {
    if (state.pending) {
      if (state.inThink) appendReasoning(state, state.pending);
      else appendContent(state, state.pending);
      state.pending = '';
    }
    state.inThink = false;
    finishReasoning(state);
    state.message.content = state.content;
    state.message.reasoning = state.reasoning;
    state.message.thinkingOpen = false;
  }

  function scheduleStreamRender() {
    if (renderFrame !== null) return;
    renderFrame = requestAnimationFrame(() => {
      renderFrame = null;
      if (!activeGeneration) return;
      renderMessages(true);
      updateThinkingTimers();
    });
  }

  async function consumeResponse(response, state) {
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const payload = await response.json();
      handleStreamPayload(state, payload);
      finalizeStream(state);
      return;
    }
    if (!response.body) throw new Error('Браузер не получил поток ответа');
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const parser = createSseParser(state);
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      parser.push(decoder.decode(value, { stream: true }));
    }
    parser.push(decoder.decode());
    parser.flush();
    finalizeStream(state);
  }

  async function createHttpError(response) {
    let data = null;
    try {
      data = await response.json();
    } catch (error) {}
    const serverError = data && (data.error || data.details || data.detail || data.raw);
    const serverMessage = typeof serverError === 'string' ? serverError : serverError ? JSON.stringify(serverError) : '';
    const error = new Error(`HTTP ${response.status}`);
    error.status = response.status;
    error.serverMessage = serverMessage;
    return error;
  }

  function showRequestError(error) {
    if (error.status) {
      const fallbackMessage = error.status === 403
        ? 'Доступ по этому домену запрещён сервером. Проверьте адрес Worker или настройки доступа.'
        : error.status === 429
          ? 'Все потоки сейчас заняты. Повторите запрос через 3 секунды.'
          : 'Не удалось получить ответ. Попробуйте ещё раз немного позже.';
      showToast(`HTTP ${error.status}: ${error.serverMessage || fallbackMessage}`, error.status === 429 ? 'warning' : 'error');
      return;
    }
    if (!navigator.onLine || error instanceof TypeError) {
      showToast('Похоже, пропало интернет-соединение. Проверьте сеть и попробуйте снова.', 'error');
      return;
    }
    if (error.message === 'EMPTY_RESPONSE') {
      showToast('Сервер вернул пустой ответ. Попробуйте отправить сообщение ещё раз.', 'error');
      return;
    }
    if (error.message === 'Браузер не получил поток ответа') {
      showToast('Сервер не передал поток ответа. Попробуйте ещё раз немного позже.', 'error');
      return;
    }
    showToast('Не удалось получить ответ. Попробуйте ещё раз немного позже.', 'error');
  }

  function delayWithAbort(milliseconds, signal) {
    return new Promise((resolve, reject) => {
      if (signal.aborted) {
        const error = new Error('Запрос отменён');
        error.name = 'AbortError';
        reject(error);
        return;
      }
      const timer = setTimeout(() => {
        signal.removeEventListener('abort', onAbort);
        resolve();
      }, milliseconds);
      const onAbort = () => {
        clearTimeout(timer);
        const error = new Error('Запрос отменён');
        error.name = 'AbortError';
        reject(error);
      };
      signal.addEventListener('abort', onAbort, { once: true });
    });
  }

  async function fetchWithRetry(url, options, signal, attempt = 0) {
    try {
      return await fetch(url, options);
    } catch (error) {
      const transient = error instanceof TypeError || /failed to fetch|networkerror|load failed/i.test(error.message || '');
      if (signal.aborted || error.name === 'AbortError' || !transient || attempt >= 2) throw error;
      await delayWithAbort(1000, signal);
      return fetchWithRetry(url, options, signal, attempt + 1);
    }
  }

  async function requestAssistant(chat) {
    const assistantMessage = {
      id: createId(),
      role: 'assistant',
      content: '',
      reasoning: '',
      createdAt: Date.now(),
      reasoningDuration: 0,
      thinkingOpen: false
    };
    chat.messages.push(assistantMessage);
    chat.updatedAt = Date.now();
    const state = createStreamState(chat, assistantMessage);
    const controller = new AbortController();
    const mode = MODE_CONFIG[currentMode];
    const history = chat.messages
      .filter((message) => message.id !== assistantMessage.id)
      .slice(-(getPlan().contextMessages || 12))
      .map((message) => toApiMessage(message));
    const systemPrompt = MODEL_CONFIG[selectedModel].systemPrompt;
    const requestMessages = [{ role: 'system', content: systemPrompt }, ...history];
    usage[currentMode] = (Number(usage[currentMode]) || 0) + 1;
    saveUsage();
    isGenerating = true;
    activeController = controller;
    activeGeneration = { chatId: chat.id, messageId: assistantMessage.id, controller, state };
    saveChats();
    renderAll();
    scrollConversation(true);
    thinkingTimer = setInterval(updateThinkingTimers, 100);
    try {
      const response = await fetchWithRetry(PROXY_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: mode.model,
          messages: requestMessages,
          stream: true,
          max_tokens: mode.maxTokens,
          temperature: 0.7
        }),
        signal: controller.signal,
        credentials: 'omit',
        referrerPolicy: 'no-referrer'
      }, controller.signal);
      if (!response.ok) throw await createHttpError(response);
      await consumeResponse(response, state);
      if (!state.content && !state.reasoning) {
        const error = new Error('EMPTY_RESPONSE');
        throw error;
      }
      chat.updatedAt = Date.now();
      saveChats();
    } catch (error) {
      finalizeStream(state);
      if (error.name === 'AbortError') {
        if (!state.content && !state.reasoning) {
          chat.messages = chat.messages.filter((message) => message.id !== assistantMessage.id);
        }
        showToast('Генерация остановлена. Можно повторить запрос когда будет удобно.', 'info');
      } else {
        if (!state.content && !state.reasoning) {
          chat.messages = chat.messages.filter((message) => message.id !== assistantMessage.id);
        }
        showRequestError(error);
      }
      chat.updatedAt = Date.now();
      saveChats();
    } finally {
      if (activeGeneration && activeGeneration.controller === controller) {
        isGenerating = false;
        activeController = null;
        activeGeneration = null;
        if (thinkingTimer) clearInterval(thinkingTimer);
        thinkingTimer = null;
        stopThinkingStatus();
        saveChats();
        renderAll();
        scrollConversation(true);
      }
    }
  }

  async function sendMessage(textOverride, options = {}) {
    if (isGenerating) {
      stopGeneration();
      return;
    }
    const hasOverride = typeof textOverride === 'string';
    const text = (hasOverride ? textOverride : refs.messageInput.value).trim();
    const attachment = normalizeAttachment(options.attachment !== undefined ? options.attachment : pendingAttachment);
    const isRegeneration = Boolean(options.regeneration);
    if (!text && !attachment) {
      if (!hasOverride) showToast('Введите сообщение или прикрепите файл.', 'warning');
      return;
    }
    resetUsageIfNeeded();
    if (validateSubscription()) {
      showToast('Демо-подписка истекла, поэтому применены лимиты Free.', 'info');
    }
    const plan = getPlan();
    const limit = currentMode === 'quick' ? plan.quickLimit : plan.thinkLimit;
    if ((Number(usage[currentMode]) || 0) >= limit) {
      showLimitExceeded(currentMode);
      return;
    }
    if (attachment && !isRegeneration) {
      if ((Number(usage.uploads) || 0) >= plan.uploadLimit) {
        showUploadLimitExceeded();
        return;
      }
      usage.uploads = (Number(usage.uploads) || 0) + 1;
      saveUsage();
    }
    const previousChat = getActiveChat();
    if (!hasOverride && (!previousChat || previousChat.messages.length === 0) && !refs.welcomeScreen.hidden) {
      welcomeExitPending = true;
    }
    let chat = previousChat;
    if (!chat) {
      chat = createChat();
      chats.unshift(chat);
      activeChatId = chat.id;
    }
    const firstUserMessage = !chat.messages.some((message) => message.role === 'user');
    const userMessage = {
      id: createId(),
      role: 'user',
      content: text,
      createdAt: Date.now(),
      attachment
    };
    chat.messages.push(userMessage);
    if (firstUserMessage) chat.title = makeTitle(text || (attachment ? attachment.name : 'Новый диалог'));
    chat.updatedAt = Date.now();
    if (!hasOverride) {
      refs.messageInput.value = '';
      autoResizeInput();
      clearAttachment();
    }
    saveChats();
    renderAll();
    scrollConversation(true);
    await requestAssistant(chat);
  }

  function stopGeneration() {
    if (activeController) activeController.abort();
  }

  async function regenerateLast() {
    if (isGenerating) return;
    const chat = getActiveChat();
    if (!chat || !chat.messages.length) return;
    const assistantIndex = chat.messages.length - 1;
    if (chat.messages[assistantIndex].role !== 'assistant') return;
    let userIndex = assistantIndex - 1;
    while (userIndex >= 0 && chat.messages[userIndex].role !== 'user') userIndex -= 1;
    if (userIndex < 0) return;
    const userMessage = chat.messages[userIndex];
    const text = userMessage.content;
    const attachment = userMessage.attachment || null;
    chat.messages.splice(userIndex, assistantIndex - userIndex + 1);
    chat.updatedAt = Date.now();
    saveChats();
    renderAll();
    await sendMessage(text, { attachment, regeneration: true });
  }

  function openRename(chatId) {
    const chat = chats.find((item) => item.id === chatId);
    if (!chat) return;
    renameChatId = chatId;
    refs.renameInput.value = chat.title;
    openModal('rename-modal');
    setTimeout(() => {
      refs.renameInput.focus();
      refs.renameInput.select();
    }, 60);
  }

  function openExport(chatId) {
    const chat = chats.find((item) => item.id === chatId);
    if (!chat) return;
    exportChatId = chatId;
    refs.exportChatName.textContent = chat.title;
    openModal('export-modal');
  }

  function exportChat(format) {
    const chat = chats.find((item) => item.id === exportChatId);
    if (!chat) return;
    const safeName = chat.title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 80) || 'dialog';
    let content;
    if (format === 'md') {
      const parts = [`# ${chat.title}`, '', `Экспортирован: ${new Date().toLocaleString('ru-RU')}`, ''];
      chat.messages.forEach((message) => {
        parts.push(`## ${message.role === 'user' ? 'Вы' : APP_NAME}`, '');
        if (message.reasoning) {
          parts.push('### Процесс размышления', '', message.reasoning, '');
        }
        if (message.attachment) {
          parts.push(`Приложение: ${message.attachment.name}`, message.attachment.type === 'file' ? message.attachment.text : '[Изображение]', '');
        }
        parts.push(message.content || '—', '');
      });
      content = parts.join('\n');
      downloadFile(`${safeName}.md`, content, 'text/markdown;charset=utf-8');
    } else {
      const parts = [chat.title, `Экспортирован: ${new Date().toLocaleString('ru-RU')}`, ''];
      chat.messages.forEach((message) => {
        parts.push(`${message.role === 'user' ? 'Вы' : APP_NAME}:`, message.content || '—', '');
        if (message.attachment) {
          parts.push(`Приложение: ${message.attachment.name}`, message.attachment.type === 'file' ? message.attachment.text : '[Изображение]', '');
        }
      });
      content = parts.join('\n');
      downloadFile(`${safeName}.txt`, content, 'text/plain;charset=utf-8');
    }
    closeModal('export-modal');
    showToast('Диалог подготовлен к скачиванию.', 'success');
  }

  function renderPricing() {
    const current = getPlanKey();
    const labels = { free: 'Перейти на Free', week: 'Попробовать', lite: 'Оформить Лайт', pro: 'Оформить Профи' };
    document.querySelectorAll('[data-plan-card]').forEach((card) => {
      card.classList.toggle('current', card.dataset.planCard === current);
    });
    document.querySelectorAll('[data-select-plan]').forEach((button) => {
      const planKey = button.dataset.selectPlan;
      const isCurrent = planKey === current;
      button.disabled = isCurrent;
      button.textContent = isCurrent ? 'Текущий тариф' : labels[planKey] || 'Выбрать тариф';
    });
  }

  function showPricingView() {
    refs.pricingView.hidden = false;
    refs.paymentView.hidden = true;
    renderPricing();
  }

  function showPaymentView(planKey) {
    selectedPlan = planKey;
    const plan = PLAN_CONFIG[planKey];
    refs.pricingView.hidden = true;
    refs.paymentView.hidden = false;
    refs.paymentSummary.replaceChildren();
    const name = document.createElement('strong');
    name.textContent = `Тариф ${plan.name} · ${plan.durationDays} дней`;
    const price = document.createElement('span');
    price.textContent = plan.price;
    refs.paymentSummary.append(name, price);
    refs.payButton.disabled = false;
    refs.payButton.innerHTML = '<i data-lucide="lock"></i><span>Оплатить (Демо-режим для презентации)</span>';
    refreshIcons();
  }

  function openPricing(focusPromo = false) {
    showPricingView();
    openModal('pricing-modal');
    if (focusPromo) {
      setTimeout(() => refs.promoInput.focus(), 80);
    }
  }

  function activateTier(tier) {
    if (!PLAN_CONFIG[tier]) return;
    const durationDays = PLAN_CONFIG[tier].durationDays;
    subscription = tier === 'free'
      ? { tier: 'free', expiresAt: null }
      : { tier, expiresAt: Date.now() + durationDays * 24 * 60 * 60 * 1000 };
    saveSubscription();
    renderProfile();
    renderPricing();
    closeModal('pricing-modal');
    showToast(tier === 'free' ? 'Тариф Free активирован.' : `Тариф ${PLAN_CONFIG[tier].name} активирован на ${durationDays} дней (демо).`, 'success');
  }

  function applyPromo() {
    const code = refs.promoInput.value.trim().toLocaleUpperCase('ru');
    if (code === 'STARTPRO') {
      refs.promoInput.value = '';
      activateTier('pro');
    } else {
      showToast('Промокод не найден. Проверьте написание и попробуйте ещё раз.', 'error');
    }
  }

  function switchChat(chatId) {
    if (isGenerating) {
      showToast('Сначала остановите генерацию или дождитесь ответа.', 'warning');
      return;
    }
    if (!chats.some((chat) => chat.id === chatId)) return;
    activeChatId = chatId;
    clearAttachment();
    saveChats();
    renderAll();
    closeMobileSidebar();
  }

  function newChat() {
    if (isGenerating) {
      showToast('Сначала остановите текущую генерацию.', 'warning');
      return;
    }
    activeChatId = null;
    clearAttachment();
    saveChats();
    refs.messageInput.value = '';
    autoResizeInput();
    renderAll();
    closeMobileSidebar();
    refs.messageInput.focus();
  }

  function deleteChat(chatId) {
    if (isGenerating && activeChatId === chatId) {
      showToast('Нельзя удалить диалог во время генерации.', 'warning');
      return;
    }
    const chat = chats.find((item) => item.id === chatId);
    if (!chat) return;
    if (!window.confirm(`Удалить диалог «${chat.title}»? Это действие нельзя отменить.`)) return;
    chats = chats.filter((item) => item.id !== chatId);
    if (activeChatId === chatId) activeChatId = null;
    saveChats();
    renderAll();
    showToast('Диалог удалён.', 'success');
  }

  function openMobileSidebar() {
    refs.appShell.classList.add('sidebar-open');
    refs.sidebarOverlay.hidden = false;
  }

  function closeMobileSidebar() {
    refs.appShell.classList.remove('sidebar-open');
    refs.sidebarOverlay.hidden = true;
  }

  function toggleSidebar() {
    if (window.matchMedia('(max-width: 900px)').matches) {
      if (refs.appShell.classList.contains('sidebar-open')) closeMobileSidebar();
      else openMobileSidebar();
    } else {
      refs.appShell.classList.toggle('sidebar-collapsed');
    }
  }

  function toggleTheme() {
    const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(STORAGE.theme, next);
    } catch (error) {}
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', next === 'light' ? '#f5f7fb' : '#07080c');
    refs.themeToggle.innerHTML = `<i data-lucide="${next === 'light' ? 'moon' : 'sun'}"></i>`;
    refs.themeToggle.setAttribute('aria-label', next === 'light' ? 'Включить тёмную тему' : 'Включить светлую тему');
    refs.sidebarThemeToggle.innerHTML = `<i data-lucide="${next === 'light' ? 'moon' : 'sun'}"></i><span>${next === 'light' ? 'Тёмная тема' : 'Светлая тема'}</span>`;
    refs.sidebarThemeToggle.setAttribute('aria-label', next === 'light' ? 'Включить тёмную тему' : 'Включить светлую тему');
    refreshIcons();
  }

  function syncViewportHeight() {
    if (window.visualViewport) {
      document.documentElement.style.setProperty('--app-height', `${Math.round(window.visualViewport.height)}px`);
    }
  }

  function closeModelDropdown() {
    refs.modelDropdown.hidden = true;
    refs.modelSelectorButton.setAttribute('aria-expanded', 'false');
  }

  function toggleModelDropdown() {
    const willOpen = refs.modelDropdown.hidden;
    refs.modelDropdown.hidden = !willOpen;
    refs.modelSelectorButton.setAttribute('aria-expanded', String(willOpen));
  }

  function handleHeroPointer(event) {
    const scene = refs.welcomeHeroScene;
    const rect = scene.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = (event.clientX - rect.left) / rect.width - 0.5;
    const y = (event.clientY - rect.top) / rect.height - 0.5;
    scene.style.setProperty('--hero-ry', `${(x * 18).toFixed(2)}deg`);
    scene.style.setProperty('--hero-rx', `${(-y * 14).toFixed(2)}deg`);
  }

  function resetHeroPointer() {
    refs.welcomeHeroScene.style.setProperty('--hero-ry', '0deg');
    refs.welcomeHeroScene.style.setProperty('--hero-rx', '0deg');
  }

  function bindEvents() {
    refs.newChatButton.addEventListener('click', newChat);
    refs.sidebarToggle.addEventListener('click', toggleSidebar);
    refs.sidebarClose.addEventListener('click', closeMobileSidebar);
    refs.sidebarOverlay.addEventListener('click', closeMobileSidebar);
    refs.modelSelectorButton.addEventListener('click', toggleModelDropdown);
    document.querySelectorAll('[data-model-option]').forEach((option) => {
      option.addEventListener('click', () => {
        const model = option.dataset.modelOption;
        if (model === 'v2') {
          showToast('Модель Quasar v2.0 Ultra сейчас проходит закрытое тестирование и скоро станет доступна пользователям!', 'info');
          return;
        }
        if (MODEL_CONFIG[model]) {
          selectedModel = model;
          writeStorage(STORAGE.model, selectedModel);
          renderModelSelector();
        }
        closeModelDropdown();
      });
    });
    document.addEventListener('click', (event) => {
      if (!event.target.closest('#model-selector')) closeModelDropdown();
    });
    refs.welcomeHeroScene.addEventListener('pointermove', handleHeroPointer);
    refs.welcomeHeroScene.addEventListener('pointerleave', resetHeroPointer);
    refs.themeToggle.addEventListener('click', toggleTheme);
    refs.sidebarThemeToggle.addEventListener('click', toggleTheme);
    refs.attachButton.addEventListener('click', () => refs.fileInput.click());
    refs.fileInput.addEventListener('change', () => handleFileSelection(refs.fileInput.files[0]));
    refs.attachmentPreview.addEventListener('click', (event) => {
      if (event.target.closest('[data-remove-attachment]')) clearAttachment();
    });
    refs.chatSearch.addEventListener('input', renderChatList);
    refs.chatList.addEventListener('click', (event) => {
      const item = event.target.closest('.chat-item');
      if (!item) return;
      const chatId = item.dataset.id;
      const actionButton = event.target.closest('[data-action]');
      const action = actionButton ? actionButton.dataset.action : 'open';
      if (action === 'open') switchChat(chatId);
      if (action === 'rename') openRename(chatId);
      if (action === 'export') openExport(chatId);
      if (action === 'delete') deleteChat(chatId);
    });
    document.querySelectorAll('[data-prompt]').forEach((card) => {
      card.addEventListener('click', () => {
        refs.messageInput.value = card.dataset.prompt;
        autoResizeInput();
        renderComposerState();
        refs.messageInput.focus();
      });
    });
    refs.chatForm.addEventListener('submit', (event) => {
      event.preventDefault();
      sendMessage();
    });
    refs.messageInput.addEventListener('input', () => {
      autoResizeInput();
      renderComposerState();
    });
    refs.messageInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        refs.chatForm.requestSubmit();
      }
    });
    document.querySelectorAll('[data-mode]').forEach((button) => {
      button.addEventListener('click', () => setMode(button.dataset.mode));
    });
    refs.messageList.addEventListener('click', (event) => {
      const thinkingButton = event.target.closest('[data-thinking-toggle]');
      if (thinkingButton) {
        const chat = getActiveChat();
        const message = chat && chat.messages.find((item) => item.id === thinkingButton.dataset.thinkingToggle);
        if (message) {
          message.thinkingOpen = message.thinkingOpen !== true;
          renderMessages();
        }
        return;
      }
      const codeButton = event.target.closest('[data-code-copy]');
      if (codeButton) {
        const block = codeButton.closest('.code-block');
        const code = block && block.querySelector('code');
        if (code) {
          copyText(code.textContent);
          const label = codeButton.querySelector('span');
          codeButton.classList.add('copied');
          label.textContent = 'Скопировано ✓';
          setTimeout(() => {
            if (codeButton.isConnected) {
              codeButton.classList.remove('copied');
              label.textContent = 'Копировать код';
            }
          }, 2000);
        }
        return;
      }
      const actionButton = event.target.closest('[data-action]');
      if (!actionButton) return;
      const chat = getActiveChat();
      const message = chat && chat.messages.find((item) => item.id === actionButton.dataset.messageId);
      if (!message) return;
      if (actionButton.dataset.action === 'copy-message') copyText(message.content || message.reasoning || '');
      if (actionButton.dataset.action === 'regenerate') regenerateLast();
    });
    refs.upgradeButton.addEventListener('click', () => openPricing());
    refs.settingsButton.addEventListener('click', () => openPricing(true));
    document.querySelectorAll('[data-select-plan]').forEach((button) => {
      button.addEventListener('click', () => {
        const planKey = button.dataset.selectPlan;
        if (planKey === getPlanKey()) return;
        if (planKey === 'free') activateTier('free');
        else showPaymentView(planKey);
      });
    });
    refs.paymentBackButton.addEventListener('click', showPricingView);
    refs.payButton.addEventListener('click', () => {
      if (paymentTimer) return;
      refs.payButton.disabled = true;
      refs.payButton.innerHTML = '<span class="spinner"></span><span>Обрабатываем платёж…</span>';
      paymentTimer = setTimeout(() => {
        paymentTimer = null;
        activateTier(selectedPlan);
      }, 1500);
    });
    document.querySelectorAll('input[name="payment-method"]').forEach((input) => {
      input.addEventListener('change', () => {
        if (input.checked) input.dataset.selected = 'true';
      });
    });
    refs.applyPromoButton.addEventListener('click', applyPromo);
    refs.promoInput.addEventListener('input', () => {
      if (refs.promoInput.value.trim().toLocaleUpperCase('ru') === 'STARTPRO') applyPromo();
    });
    refs.promoInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        applyPromo();
      }
    });
    refs.renameForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const chat = chats.find((item) => item.id === renameChatId);
      const title = refs.renameInput.value.trim();
      if (!chat || !title) return;
      chat.title = title.slice(0, 80);
      chat.updatedAt = Date.now();
      renameChatId = null;
      saveChats();
      closeModal('rename-modal');
      renderAll();
      showToast('Название чата обновлено.', 'success');
    });
    document.querySelectorAll('[data-export-format]').forEach((button) => {
      button.addEventListener('click', () => exportChat(button.dataset.exportFormat));
    });
    document.addEventListener('click', (event) => {
      const closer = event.target.closest('[data-close-modal]');
      if (closer) closeModal(closer.dataset.closeModal);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        closeVisibleModals();
        closeMobileSidebar();
        closeModelDropdown();
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLocaleLowerCase() === 'k') {
        event.preventDefault();
        newChat();
      }
    });
    window.addEventListener('online', () => showToast('Интернет-соединение восстановлено.', 'success'));
    window.addEventListener('offline', () => showToast('Интернет-соединение потеряно. Ответы будут доступны после восстановления сети.', 'warning'));
    window.addEventListener('beforeunload', saveChats);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', syncViewportHeight);
  }

  function init() {
    refs.brandName.textContent = APP_NAME;
    refs.brandStatus.textContent = `${APP_NAME} · онлайн`;
    const savedTheme = (() => {
      try {
        return localStorage.getItem(STORAGE.theme) === 'light' ? 'light' : 'dark';
      } catch (error) {
        return 'dark';
      }
    })();
    document.documentElement.dataset.theme = savedTheme;
    refs.themeToggle.innerHTML = `<i data-lucide="${savedTheme === 'light' ? 'moon' : 'sun'}"></i>`;
    refs.sidebarThemeToggle.innerHTML = `<i data-lucide="${savedTheme === 'light' ? 'moon' : 'sun'}"></i><span>${savedTheme === 'light' ? 'Тёмная тема' : 'Светлая тема'}</span>`;
    resetUsageIfNeeded();
    validateSubscription();
    bindEvents();
    autoResizeInput();
    syncViewportHeight();
    renderAll();
    refreshIcons();
  }

  init();
})();
