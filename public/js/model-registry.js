(() => {
  const MODEL_REGISTRY = [
    { id: 'glm-4-6v', label: 'GLM-4.6V', priceRubPerMillion: 3, multiplier: 1, vision: true, specialization: 'Vision' },
    { id: 'qwen-3-8-27b', label: 'Qwen 3.8 27B', priceRubPerMillion: 5, multiplier: 1, vision: true, specialization: 'Универсальная' },
    { id: 'deepseek-v4-1-flash', label: 'DeepSeek V4.1 Flash', priceRubPerMillion: 6, multiplier: 1, vision: false, specialization: 'Быстрый текст' },
    { id: 'deepseek-v4-pro', label: 'DeepSeek V4 Pro', priceRubPerMillion: 7, multiplier: 1, vision: false, specialization: 'Универсальная' },
    { id: 'qwen-3-8-flash', label: 'Qwen 3.8 Flash', priceRubPerMillion: 7, multiplier: 1, vision: true, specialization: 'Vision' },
    { id: 'gpt-6-luna-review', priceRubPerMillion: 8, multiplier: 1, vision: false, specialization: 'Ревью', reviewOnly: true, label: 'GPT-6 Luna Review' },
    { id: 'deepseek-v4-1-flash-1214-route-2', label: 'DeepSeek V4.1 Flash Vision', priceRubPerMillion: 8, multiplier: 1, vision: true, specialization: 'Vision', idVerified: false, routeGroup: 'deepseek-v4-1-flash-vision' },
    { id: 'deepseek-v4-flash', label: 'DeepSeek V4 Flash', priceRubPerMillion: 9, multiplier: 1, vision: false, specialization: 'Быстрый текст' },
    { id: 'gpt-5-6-luna', label: 'GPT-5.6 Luna', priceRubPerMillion: 10, multiplier: 1, vision: true, specialization: 'Vision' },
    { id: 'grok-4-20', label: 'Grok 4.20', priceRubPerMillion: 10, multiplier: 1, vision: true, specialization: 'Универсальная' },
    { id: 'grok-4-20-non-reasoning', label: 'Grok 4.20 Fast', priceRubPerMillion: 10, multiplier: 1, vision: true, specialization: 'Быстрый', idVerified: false, routeGroup: 'grok-4-20-fast' },
    { id: 'grok-4-3', label: 'Grok 4.3', priceRubPerMillion: 10, multiplier: 1, vision: true, specialization: 'Универсальная' },
    { id: 'haiku-5-5', label: 'Claude Haiku 5.5', priceRubPerMillion: 11, multiplier: 2, vision: true, specialization: 'Быстрый Vision' },
    { id: 'qwen-4-max', label: 'Qwen4-Max', priceRubPerMillion: 13, multiplier: 2, vision: true, specialization: 'Универсальная' },
    { id: 'glm-5-3', label: 'GLM-5.3', priceRubPerMillion: 15, multiplier: 2, vision: false, specialization: 'Универсальная' },
    { id: 'haiku-4-5', label: 'Claude Haiku 4.5', priceRubPerMillion: 16, multiplier: 2, vision: true, specialization: 'Vision' },
    { id: 'qwen-3-7-plus', label: 'Qwen 3.7 Plus', priceRubPerMillion: 17, multiplier: 2, vision: true, specialization: 'Универсальная' },
    { id: 'gpt-6-1-terra', label: 'GPT-6.1 Terra', priceRubPerMillion: 20, multiplier: 2, vision: true, specialization: 'Универсальная' },
    { id: 'gpt-6-1-terra-review', label: 'GPT-6.1 Terra Review', priceRubPerMillion: 20, multiplier: 2, vision: false, specialization: 'Ревью', reviewOnly: true },
    { id: 'gemini-3-8-flash', label: 'Gemini 3.8 Flash', priceRubPerMillion: 20, multiplier: 2, vision: false, specialization: 'Текст' },
    { id: 'grok-4-20-multi-agent', label: 'Grok 4.20 Multi-Agent', priceRubPerMillion: 20, multiplier: 2, vision: false, specialization: 'Мультиагентный', routeGroup: 'grok-4-20-multi-agent' },
    { id: 'grok-4-5', label: 'Grok 4.5', priceRubPerMillion: 20, multiplier: 2, vision: true, specialization: 'Универсальная' },
    { id: 'grok-4-6', label: 'Grok 4.6', priceRubPerMillion: 20, multiplier: 2, vision: true, specialization: 'Универсальная' },
    { id: 'grok-4-7', label: 'Grok 4.7', priceRubPerMillion: 20, multiplier: 2, vision: true, specialization: 'Универсальная' },
    { id: 'kimi-k3-2-flash-route-3', label: 'Kimi K3.2 Flash', priceRubPerMillion: 20, priceLabel: '15/20 ₽', multiplier: 2, vision: true, specialization: 'Vision', idVerified: false, routeGroup: 'kimi-k3-2-flash' },
    { id: 'kimi-k2-7-code', label: 'Kimi K2.7 Code', priceRubPerMillion: 20, multiplier: 2, vision: false, specialization: 'Код' },
    { id: 'kimi-k2-6', label: 'Kimi K2.6', priceRubPerMillion: 20, multiplier: 2, vision: true, specialization: 'Универсальная' },
    { id: 'gpt-5-6-terra', label: 'GPT-5.6 Terra', priceRubPerMillion: 21, multiplier: 5, vision: true, specialization: 'Универсальная' },
    { id: 'sonnet-4-6', label: 'Claude Sonnet 4.6', priceRubPerMillion: 24, multiplier: 5, vision: false, specialization: 'Универсальная' },
    { id: 'minimax-m4', label: 'MiniMax M4', priceRubPerMillion: 26, multiplier: 5, vision: true, specialization: 'Универсальная' },
    { id: 'minimax-m3-1-flash-preview', label: 'MiniMax M3.1 Flash', priceRubPerMillion: 26, multiplier: 5, vision: false, specialization: 'Быстрый текст', idVerified: false, routeGroup: 'minimax-m3-1-flash' },
    { id: 'gpt-6-sol-review', label: 'GPT-6 Sol Review', priceRubPerMillion: 28, multiplier: 5, vision: false, specialization: 'Ревью', reviewOnly: true },
    { id: 'gpt-6-1-sol-route-2', label: 'GPT-6.1 Sol', priceRubPerMillion: 28, multiplier: 5, vision: true, specialization: 'Vision', routeGroup: 'gpt-6-1-sol' },
    { id: 'sonnet-5', label: 'Claude Sonnet 5', priceRubPerMillion: 30, multiplier: 5, vision: false, specialization: 'Текст' },
    { id: 'sonnet-5-5', label: 'Claude Sonnet 5.5', priceRubPerMillion: 30, multiplier: 5, vision: true, specialization: 'Vision' },
    { id: 'sonnet-5-6-route-2', label: 'Claude Sonnet 5.6', priceRubPerMillion: 30, multiplier: 5, vision: true, specialization: 'Vision', routeGroup: 'sonnet-5-6' },
    { id: 'kimi-k3', label: 'Kimi K3', priceRubPerMillion: 30, multiplier: 5, vision: false, specialization: 'Универсальная' },
    { id: 'gpt-6-2-sol-route-2', label: 'GPT-6.2 Sol', priceRubPerMillion: 30, multiplier: 5, vision: true, specialization: 'Vision', routeGroup: 'gpt-6-2-sol' },
    { id: 'gpt-5-6-sol-review', label: 'GPT-5.6 Sol Review', priceRubPerMillion: 35, multiplier: 10, vision: false, specialization: 'Ревью', reviewOnly: true },
    { id: 'opus-4-6', label: 'Claude Opus 4.6', priceRubPerMillion: 40, multiplier: 10, vision: false, specialization: 'Текст' },
    { id: 'opus-4-7', label: 'Claude Opus 4.7', priceRubPerMillion: 40, multiplier: 10, vision: false, specialization: 'Текст' },
    { id: 'opus-4-8', label: 'Claude Opus 4.8', priceRubPerMillion: 40, multiplier: 10, vision: false, specialization: 'Текст' },
    { id: 'gemini-4-carbon-route-3', label: 'Gemini 4 Carbon', priceRubPerMillion: 40, priceLabel: '30/40 ₽', multiplier: 10, vision: true, audio: true, video: true, specialization: 'Фото/Аудио/Видео', idVerified: false, routeGroup: 'gemini-4-carbon' },
    { id: 'gpt-6-3-astra', label: 'GPT-6.3 Astra', priceRubPerMillion: 50, multiplier: 10, vision: true, specialization: 'Vision' }
  ];

  const normalized = MODEL_REGISTRY.map((model) => ({
    idVerified: true,
    reviewOnly: false,
    audio: false,
    video: false,
    priceLabel: `${model.priceRubPerMillion} ₽`,
    ...model
  }));
  const byId = new Map(normalized.map((model) => [model.id, model]));

  function getModel(id) {
    return byId.get(String(id || '')) || null;
  }

  function dedupeModels(models = normalized) {
    const selected = new Map();
    for (const model of models) {
      const key = model.routeGroup || model.id;
      const current = selected.get(key);
      if (!current || Number(model.priceRubPerMillion) < Number(current.priceRubPerMillion)
        || (Number(model.priceRubPerMillion) === Number(current.priceRubPerMillion) && model.id < current.id)) {
        selected.set(key, model);
      }
    }
    return Array.from(selected.values()).sort((left, right) =>
      Number(left.priceRubPerMillion) - Number(right.priceRubPerMillion) || left.label.localeCompare(right.label));
  }

  function modelOptionLabel(model) {
    const media = model.audio || model.video ? 'Фото/Аудио/Видео' : `Фото: ${model.vision ? 'Да' : 'Нет'}`;
    const price = model.priceLabel || (Number.isFinite(Number(model.priceRubPerMillion)) ? `${model.priceRubPerMillion} ₽` : '');
    const verification = model.idVerified === false ? ' · ID базовый' : '';
    return `${model.label} (x${model.multiplier} · ${media}${price ? ` · ${price}` : ''}${model.reviewOnly ? ' · Только ревью' : ''}${verification})`;
  }

  const MODEL_OPTIONS = dedupeModels().map((model) => ({ ...model, optionLabel: modelOptionLabel(model) }));
  const api = { MODEL_REGISTRY: normalized, MODEL_OPTIONS, getModel, dedupeModels, modelOptionLabel };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.QuasarModelRegistry = api;
})();
