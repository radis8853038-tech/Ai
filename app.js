const APP_NAME = 'NeuroPulse AI';

(() => {
  'use strict';

  const API_URL = 'https://yellow-disk-0bcc.radis8853038.workers.dev';
  const SYSTEM_PROMPT = `Ты — вежливый и точный ассистент платформы ${APP_NAME}. Отвечай на русском языке, структурированно и по существу. Если задача требует рассуждений, сначала подумай, а затем дай понятный итоговый ответ. Не выдумывай факты и честно обозначай неопределённость.`;
  const STORAGE = {
    chats: 'neuropulse_chats_v1',
    activeChat: 'neuropulse_active_chat_v1',
    theme: 'neuropulse_theme_v1',
    usage: 'neuropulse_usage_v1',
    subscription: 'neuropulse_subscription_v1',
    mode: 'neuropulse_mode_v1'
  };
  const MODE_CONFIG = {
    quick: {
      label: '⚡ Быстрый',
      model: 'qwen4-unlim-noreason',
      maxTokens: 2048
    },
    think: {
      label: '🧠 Думать (Deep Think)',
      model: 'qwen4-unlim',
      maxTokens: 8000
    }
  };
  const PLAN_CONFIG = {
    free: {
      name: 'Free',
      quickLimit: 15,
      thinkLimit: 2,
      price: '0 ₽'
    },
    lite: {
      name: 'Лайт',
      quickLimit: 9999,
      thinkLimit: 15,
      price: '149 ₽'
    },
    pro: {
      name: 'Профи',
      quickLimit: 9999,
      thinkLimit: 9999,
      price: '299 ₽'
    }
  };
  const LEGAL_DOCS = {
    terms: {
      title: 'Пользовательское соглашение',
      html: `
        <p>Данное соглашение регулирует использование сервиса ${APP_NAME}. Начиная работать с сервисом, вы подтверждаете, что прочитали и приняли его условия.</p>
        <h3>1. Предмет соглашения</h3>
        <p>${APP_NAME} предоставляет доступ к генеративным моделям искусственного интеллекта через веб-интерфейс. Результат работы модели является помощником и не заменяет профессиональную юридическую, медицинскую, финансовую или иную консультацию.</p>
        <h3>2. Допустимое использование</h3>
        <ul>
          <li>Не используйте сервис для незаконной деятельности, нарушения прав третьих лиц или распространения вредоносного кода.</li>
          <li>Не пытайтесь обойти технические ограничения, получить доступ к служебным данным или нарушить работу сервиса.</li>
          <li>Не загружайте материалы, на использование которых у вас нет прав.</li>
        </ul>
        <h3>3. Лимиты и доступность</h3>
        <p>На бесплатном тарифе действуют дневные лимиты сообщений. Доступность моделей и скорость ответа могут зависеть от загруженности инфраструктуры. Мы можем изменять функциональность сервиса в интересах его стабильной работы.</p>
        <h3>4. Демонстрационная оплата</h3>
        <p>В настоящей презентационной версии оформление подписки имитируется. Реальное списание не происходит, банковские реквизиты не запрашиваются и не передаются. Промокод STARTPRO активирует демо-тариф «Профи» на 30 дней.</p>
        <h3>5. Ответственность</h3>
        <p>Вы самостоятельно проверяете важную информацию, сгенерированную моделью. Сервис предоставляется «как есть» в объёме, допустимом применимым законодательством.</p>
        <h3>6. Контакты</h3>
        <p>Вопросы по соглашению можно направить через <a href="https://github.com/radis8853038-tech/Ai" target="_blank" rel="noopener noreferrer">репозиторий проекта</a>.</p>
      `
    },
    privacy: {
      title: 'Политика конфиденциальности',
      html: `
        <p>Мы стремимся минимизировать данные и не хранить ключи доступа в браузере. Эта политика описывает, как используются данные в ${APP_NAME}.</p>
        <h3>Данные в браузере</h3>
        <p>История диалогов, выбранная тема, режим генерации, счётчики лимитов и демо-подписка сохраняются в localStorage вашего браузера. Эти данные остаются на вашем устройстве, пока вы не очистите хранилище сайта.</p>
        <h3>Передача сообщений</h3>
        <p>Для получения ответа текст сообщения и необходимый контекст отправляются на закрытый сервер-посредник Cloudflare Worker. В frontend-коде отсутствуют API-ключи и секреты; авторизация выполняется на серверной стороне.</p>
        <h3>Файлы cookie и аналитика</h3>
        <p>Приложение не использует собственные рекламные cookie и не добавляет аналитические трекеры. Подключённые CDN могут обрабатывать технические данные при загрузке статических ресурсов в соответствии со своими политиками.</p>
        <h3>Удаление данных</h3>
        <p>Вы можете удалить отдельный диалог в боковой панели или очистить данные сайта в настройках браузера. Это удалит локальную историю и настройки.</p>
        <h3>Контакты</h3>
        <p>По вопросам конфиденциальности обращайтесь через <a href="https://github.com/radis8853038-tech/Ai" target="_blank" rel="noopener noreferrer">репозиторий проекта</a>.</p>
      `
    },
    about: {
      title: 'О сервисе и контакты',
      html: `
        <p>${APP_NAME} — быстрый веб-ассистент для повседневных задач: программирования, математики, текстов, бизнес-планирования и редактуры.</p>
        <h3>Возможности</h3>
        <ul>
          <li>Потоковый вывод ответа в реальном времени.</li>
          <li>Режим глубокого размышления с сворачиваемым блоком рассуждений.</li>
          <li>Подсветка кода, копирование ответов и экспорт истории.</li>
          <li>Тёмная и светлая темы, адаптация под телефон и планшет.</li>
        </ul>
        <h3>Технологии</h3>
        <p>Статический интерфейс на HTML5, CSS3 и JavaScript ES6+. Запросы отправляются через Cloudflare Worker без публикации секретных ключей во фронтенде.</p>
        <h3>Контакты проекта</h3>
        <p>Репозиторий и обратная связь: <a href="https://github.com/radis8853038-tech/Ai" target="_blank" rel="noopener noreferrer">github.com/radis8853038-tech/Ai</a>.</p>
        <p>Это демонстрационная версия сервиса. Оплата в интерфейсе имитируется.</p>
      `
    }
  };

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
    topModelPill: $('top-model-pill'),
    conversation: $('conversation'),
    welcomeScreen: $('welcome-screen'),
    messageList: $('message-list'),
    chatForm: $('chat-form'),
    messageInput: $('message-input'),
    sendButton: $('send-button'),
    quickUsageLabel: $('quick-usage-label'),
    quickUsageValue: $('quick-usage-value'),
    quickUsageBar: $('quick-usage-bar'),
    thinkUsageLabel: $('think-usage-label'),
    thinkUsageValue: $('think-usage-value'),
    thinkUsageBar: $('think-usage-bar'),
    planBadge: $('plan-badge'),
    proBadge: $('pro-badge'),
    planExpiry: $('plan-expiry'),
    profileCard: $('profile-card'),
    upgradeButton: $('upgrade-button'),
    settingsButton: $('settings-button'),
    currentYear: $('current-year'),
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
    exportChatName: $('export-chat-name'),
    legalModal: $('legal-modal'),
    legalTitle: $('legal-title'),
    legalContent: $('legal-content')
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
            thinkingOpen: false
          }))
      }));
  }

  let chats = normalizeChats(readStorage(STORAGE.chats, []));
  let activeChatId = readStorage(STORAGE.activeChat, null);
  if (typeof activeChatId !== 'string' || !chats.some((chat) => chat.id === activeChatId)) {
    activeChatId = null;
  }
  let currentMode = readStorage(STORAGE.mode, 'quick') === 'think' ? 'think' : 'quick';
  let usage = readStorage(STORAGE.usage, { date: getDayKey(), quick: 0, think: 0 });
  if (!usage || typeof usage !== 'object') usage = { date: getDayKey(), quick: 0, think: 0 };
  usage.quick = Number(usage.quick) || 0;
  usage.think = Number(usage.think) || 0;
  let subscription = readStorage(STORAGE.subscription, { tier: 'free', expiresAt: null });
  if (!subscription || typeof subscription !== 'object' || !PLAN_CONFIG[subscription.tier]) {
    subscription = { tier: 'free', expiresAt: null };
  }
  let isGenerating = false;
  let activeController = null;
  let activeGeneration = null;
  let renderFrame = null;
  let thinkingTimer = null;
  let paymentTimer = null;
  let renameChatId = null;
  let exportChatId = null;
  let selectedPlan = 'lite';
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
      usage = { date: today, quick: 0, think: 0 };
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
    const limits = { quick: plan.quickLimit, think: plan.thinkLimit };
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
    renderUsage('quick', refs.quickUsageLabel, refs.quickUsageValue, refs.quickUsageBar, 'Быстрые ответы');
    renderUsage('think', refs.thinkUsageLabel, refs.thinkUsageValue, refs.thinkUsageBar, 'Думающий режим');
    refs.upgradeButton.querySelector('span').textContent = planKey === 'pro' ? 'Управление тарифом' : 'Улучшить тариф (Pro)';
    if (expired) {
      showToast('Срок демо-подписки истёк. Тариф Free активирован снова.', 'info');
    }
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
      button.disabled = !refs.messageInput.value.trim();
      button.innerHTML = '<i data-lucide="send"></i><span>Отправить</span>';
    }
    document.querySelectorAll('[data-mode]').forEach((modeButton) => {
      modeButton.disabled = isGenerating;
    });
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
    toggle.querySelector('.thinking-title').textContent = isThinking ? 'Нейросеть размышляет...' : 'Процесс размышления (нажмите, чтобы развернуть)';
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
      bubble.textContent = message.content;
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
    refs.welcomeScreen.hidden = hasMessages;
    refs.messageList.hidden = !hasMessages;
    if (hasMessages) {
      renderMessages(true);
    }
  }

  function renderAll() {
    renderChatList();
    renderProfile();
    renderMode();
    renderConversation();
    renderComposerState();
    refreshIcons();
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
    const label = mode === 'think' ? 'глубокого размышления' : 'быстрых ответов';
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
      .slice(-12)
      .map((message) => ({ role: message.role, content: message.content }));
    const requestMessages = [{ role: 'system', content: SYSTEM_PROMPT }, ...history];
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
      const response = await fetch(API_URL, {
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
      });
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
        saveChats();
        renderAll();
        scrollConversation(true);
      }
    }
  }

  async function sendMessage(textOverride) {
    if (isGenerating) {
      stopGeneration();
      return;
    }
    const hasOverride = typeof textOverride === 'string';
    const text = (hasOverride ? textOverride : refs.messageInput.value).trim();
    if (!text) {
      if (!hasOverride) showToast('Введите сообщение, чтобы начать диалог.', 'warning');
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
    let chat = getActiveChat();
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
      createdAt: Date.now()
    };
    chat.messages.push(userMessage);
    if (firstUserMessage) chat.title = makeTitle(text);
    chat.updatedAt = Date.now();
    if (!hasOverride) {
      refs.messageInput.value = '';
      autoResizeInput();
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
    const text = chat.messages[userIndex].content;
    chat.messages.splice(userIndex, assistantIndex - userIndex + 1);
    chat.updatedAt = Date.now();
    saveChats();
    renderAll();
    await sendMessage(text);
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
        parts.push(message.content || '—', '');
      });
      content = parts.join('\n');
      downloadFile(`${safeName}.md`, content, 'text/markdown;charset=utf-8');
    } else {
      const parts = [chat.title, `Экспортирован: ${new Date().toLocaleString('ru-RU')}`, ''];
      chat.messages.forEach((message) => {
        parts.push(`${message.role === 'user' ? 'Вы' : APP_NAME}:`, message.content || '—', '');
      });
      content = parts.join('\n');
      downloadFile(`${safeName}.txt`, content, 'text/plain;charset=utf-8');
    }
    closeModal('export-modal');
    showToast('Диалог подготовлен к скачиванию.', 'success');
  }

  function renderPricing() {
    const current = getPlanKey();
    document.querySelectorAll('[data-plan-card]').forEach((card) => {
      card.classList.toggle('current', card.dataset.planCard === current);
    });
    document.querySelectorAll('[data-select-plan]').forEach((button) => {
      const planKey = button.dataset.selectPlan;
      const isCurrent = planKey === current;
      button.disabled = isCurrent;
      button.textContent = isCurrent ? 'Текущий тариф' : planKey === 'free' ? 'Перейти на Free' : planKey === 'lite' ? 'Оформить Лайт' : 'Оформить Профи';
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
    name.textContent = `Тариф ${plan.name} · 30 дней`;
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
    subscription = tier === 'free'
      ? { tier: 'free', expiresAt: null }
      : { tier, expiresAt: Date.now() + 30 * 24 * 60 * 60 * 1000 };
    saveSubscription();
    renderProfile();
    renderPricing();
    closeModal('pricing-modal');
    showToast(tier === 'free' ? 'Тариф Free активирован.' : `Тариф ${PLAN_CONFIG[tier].name} активирован на 30 дней (демо).`, 'success');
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

  function openLegal(key) {
    const documentData = LEGAL_DOCS[key];
    if (!documentData) return;
    refs.legalTitle.textContent = documentData.title;
    refs.legalContent.innerHTML = documentData.html;
    openModal('legal-modal');
  }

  function switchChat(chatId) {
    if (isGenerating) {
      showToast('Сначала остановите генерацию или дождитесь ответа.', 'warning');
      return;
    }
    if (!chats.some((chat) => chat.id === chatId)) return;
    activeChatId = chatId;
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
    if (meta) meta.setAttribute('content', next === 'light' ? '#f5f7fb' : '#0d0f14');
    refs.themeToggle.innerHTML = `<i data-lucide="${next === 'light' ? 'moon' : 'sun'}"></i>`;
    refs.themeToggle.setAttribute('aria-label', next === 'light' ? 'Включить тёмную тему' : 'Включить светлую тему');
    refreshIcons();
  }

  function syncViewportHeight() {
    if (window.visualViewport) {
      document.documentElement.style.setProperty('--app-height', `${Math.round(window.visualViewport.height)}px`);
    }
  }

  function bindEvents() {
    refs.newChatButton.addEventListener('click', newChat);
    refs.sidebarToggle.addEventListener('click', toggleSidebar);
    refs.sidebarClose.addEventListener('click', closeMobileSidebar);
    refs.sidebarOverlay.addEventListener('click', closeMobileSidebar);
    refs.themeToggle.addEventListener('click', toggleTheme);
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
    document.querySelectorAll('[data-legal]').forEach((button) => {
      button.addEventListener('click', () => openLegal(button.dataset.legal));
    });
    document.addEventListener('click', (event) => {
      const closer = event.target.closest('[data-close-modal]');
      if (closer) closeModal(closer.dataset.closeModal);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        closeVisibleModals();
        closeMobileSidebar();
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
    document.querySelectorAll('.footer-brand').forEach((element) => {
      element.textContent = APP_NAME;
    });
    refs.currentYear.textContent = String(new Date().getFullYear());
    const savedTheme = (() => {
      try {
        return localStorage.getItem(STORAGE.theme) === 'light' ? 'light' : 'dark';
      } catch (error) {
        return 'dark';
      }
    })();
    document.documentElement.dataset.theme = savedTheme;
    refs.themeToggle.innerHTML = `<i data-lucide="${savedTheme === 'light' ? 'moon' : 'sun'}"></i>`;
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
