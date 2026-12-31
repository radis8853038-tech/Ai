(() => {
  const CATEGORY_DEFINITIONS = [
    { id: 'triggers', label: 'Триггеры' },
    { id: 'agents', label: 'ИИ-Агенты' },
    { id: 'search', label: 'Поиск и сайты' },
    { id: 'rag', label: 'Базы знаний и контекст' },
    { id: 'logic', label: 'Логика и ветвления' },
    { id: 'data', label: 'Текст, код и данные' },
    { id: 'output', label: 'Финальный вывод' }
  ];
  const blocks = [];
  const item = (label, type, config = {}, icon = '•') => ({ label, type, config, icon });
  const agent = (label, specialization = label, model = '') => {
    const review = /Ревьюер|Охотник|Критик|Фактчекер|Проверка качества/i.test(label);
    const selected = model || (review ? 'gpt-6-luna-review' : /Vision|фото|изображ/i.test(specialization) ? 'qwen-3-8-flash' : 'deepseek-v4-1-flash');
    return item(label, 'agent', {
      model: selected,
      specialization,
      systemPrompt: `Вы — ${label}. Специализация: ${specialization}. Отвечайте точно, структурированно и без выдуманных фактов.`,
      prompt: '{{start.input}}',
      reasoningLevel: 'fast',
      maxTokens: 800
    }, '✦');
  };
  const search = (label, config = {}, icon = '⌕') => {
    const patterns = {
      headers: '<h[1-3][^>]*>(.*?)</h[1-3]>',
      tables: '<table[\\s\\S]*?</table>',
      meta: '<meta[^>]+>',
      lists: '<li[^>]*>(.*?)</li>',
      images: '<img[^>]+>',
      video: '<iframe[^>]+>',
      footnotes: '\\[\\^[^\\]]+\\]',
      quotes: '<blockquote[\\s\\S]*?</blockquote>'
    };
    if (config.operation === 'summary') return agent(label, 'Суммаризация найденного');
    if (config.operation === 'links') return transform(label, 'extract_links', config, icon);
    if (config.operation && patterns[config.operation]) {
      return transform(label, 'regex_extract', { ...config, operation: 'regex_extract', pattern: patterns[config.operation], flags: 'g' }, icon);
    }
    return item(label, 'search', { query: '{{start.input}}', mode: 'search', ...config }, icon);
  };
  const rag = (label, config = {}, icon = '▤') => item(label, 'rag', { documents: '', query: '{{start.input}}', ...config }, icon);
  const transform = (label, operation, config = {}, icon = '⌁') => item(label, 'transform', { ...config, operation }, icon);
  const condition = (label, config = {}, icon = '⑂') => item(label, 'condition', { operator: 'contains', value: '', ...config }, icon);
  const switchBlock = (label, cases = [], icon = '⑂') => item(label, 'switch', { cases }, icon);
  const output = (label, action = '', config = {}, icon = '✓') => item(label, 'output', { action, template: '', ...config }, icon);
  const add = (category, entries) => entries.forEach((entry, index) => {
    blocks.push({ id: `${category}-${String(index + 1).padStart(2, '0')}`, category, ...entry });
  });

  add('triggers', [
    item('Старт диалога', 'start', { inputMode: 'text' }, '▶'),
    item('Приём текста', 'start', { inputMode: 'text' }, 'text'),
    item('Приём изображения', 'start', { inputMode: 'image' }, 'image'),
    item('Приём документа', 'start', { inputMode: 'document', accept: '.txt,.md,.csv,.json' }, 'file'),
    item('Пакетный список задач', 'start', { inputMode: 'text', batch: true }, 'list'),
    item('Анкета с переменными', 'start', { inputMode: 'text', form: true, fields: [] }, 'form'),
    item('Входящий контекст', 'start', { inputMode: 'text', context: '' }, 'context'),
    item('Приём JSON', 'start', { inputMode: 'document', accept: '.json' }, 'json'),
    item('Приём кода', 'start', { inputMode: 'document', accept: '.js,.ts,.py,.sql,.html,.css' }, 'code'),
    item('Старт с пустым контекстом', 'start', { inputMode: 'text', context: '' }, 'start')
  ]);

  add('agents', [
    agent('Универсальный Агент'), agent('Промпт-инженер'), agent('Архитектор ПО'), agent('Fullstack-разработчик'),
    agent('Python-разработчик'), agent('SQL-инженер'), agent('Ревьюер кода'), agent('Охотник за багами'),
    agent('SEO-копирайтер'), agent('Сценарист Reels/YouTube'), agent('Пост для Telegram/ВК'), agent('Переводчик RU↔EN/CN'),
    agent('Юридический аналитик (РФ)'), agent('Финансовый аналитик'), agent('Маркетолог'), agent('Критик-верификатор'),
    agent('Суммаризатор'), agent('Экстрактор JSON'), agent('Классификатор'), agent('Генератор ТЗ'), agent('Репетитор'),
    agent('Код-ревьюер безопасности'), agent('DevOps-инженер'), agent('Data-Engineer'), agent('ML-инженер'),
    agent('Frontend-разработчик'), agent('Backend-разработчик'), agent('Мобильный разработчик'),
    agent('Game Developer'), agent('Технический писатель'), agent('Технический редактор'), agent('UX/UI-дизайнер'),
    agent('Продакт-менеджер'), agent('Проектный менеджер'), agent('HR-аналитик'), agent('Рекрутер'), agent('Копирайтер'),
    agent('Редактор новостей'), agent('Аналитик рынка'), agent('Инвестиционный аналитик'), agent('Налоговый консультант РФ'),
    agent('Юрист-договорник'), agent('Медицинский информатор'), agent('Психология общения'), agent('Логист'),
    agent('Снабженец'), agent('Детский педагог'), agent('Научный редактор'), agent('Фактчекер'), agent('Генератор идей')
  ]);

  add('search', [
    search('Поиск по заданным сайтам', { requireDomains: true }), search('Чтение страницы по URL', { mode: 'read', requireReader: true, url: '' }),
    search('Глубокий поиск в интернете', { depth: 'deep' }), search('Извлечение всех ссылок', {}, 'link'),
    search('Парсер заголовков H1–H3', { operation: 'headers' }), search('Парсер таблиц и списков', { operation: 'tables' }),
    search('Чтение README и файлов GitHub', { mode: 'read', requireReader: true, url: '' }), search('Проверка доступности сайта', { mode: 'read', requireReader: true, url: '' }),
    search('Извлечение мета-тегов', { operation: 'meta' }), search('Парсер списка ссылок', { operation: 'links' }),
    search('Поиск по домену', { requireDomains: true }), search('Поиск новостей', { query: 'новости {{start.input}}' }),
    search('Поиск документации', { query: 'документация {{start.input}}' }), search('Поиск GitHub кода', { query: 'github {{start.input}}' }),
    search('Чтение страницы с пагинацией', { mode: 'read', requireReader: true, url: '' }), search('Извлечение заголовков', { operation: 'headers' }),
    search('Извлечение таблиц', { operation: 'tables' }), search('Извлечение списков', { operation: 'lists' }),
    search('Чтение GitHub README', { mode: 'read', requireReader: true, url: '' }), search('Чтение файла из GitHub', { mode: 'read', requireReader: true, url: '' }),
    search('Проверка ссылки', { mode: 'read', requireReader: true, url: '' }), search('Извлечение изображений', { operation: 'images' }),
    search('Извлечение видео', { operation: 'video' }), search('Поиск по ключевым словам', { query: '{{start.input}}' }),
    search('Поиск по сайту с фильтром', { requireDomains: true }), search('Глубокое чтение статьи', { mode: 'read', requireReader: true, url: '' }),
    search('Парсер сносок', { operation: 'footnotes' }), search('Парсер цитат', { operation: 'quotes' }),
    search('Поиск по дате', { query: 'дата {{start.input}}' }), search('Сводка найденного', { operation: 'summary' })
  ]);

  add('rag', [
    rag('Загрузка базы знаний'), rag('Поиск по базе знаний BM25', { query: '{{start.input}}' }),
    transform('Разбиение на чанки', 'split_text', { delimiter: '\n\n' }), item('Системная инструкция', 'transform', { operation: 'template', template: 'Системная инструкция: {{start.input}}' }, 'context'),
    rag('Долговременная память агента', { documents: '' }), transform('Склейка нескольких контекстов', 'merge'),
    transform('Фильтр дубликатов', 'dedupe'), transform('Очистка текста от воды', 'trim'), transform('Сжатие контекста', 'compress', { maxCharacters: 4000 }),
    transform('Добавление системного контекста', 'template', { template: 'Контекст: {{input}}' }), rag('Сохранение факта', { documents: '' }),
    rag('Поиск по метаданным', { query: '{{start.input}}' }), transform('Чанкирование по абзацам', 'split_text', { delimiter: '\n\n' }),
    transform('Чанкирование по размеру', 'compress', { maxCharacters: 900 }), transform('Объединение RAG результатов', 'merge'),
    rag('Фильтр по ключевым словам', { query: '{{start.input}}' }), transform('Удаление стоп-слов', 'stopwords'),
    transform('Нормализация пробелов', 'trim'), agent('Извлечение ключевых фактов'), agent('Контекст для агента'),
    rag('Память о предпочтениях', { documents: '' }), rag('Хранилище инструкций', { documents: '' }), transform('Сравнение контекстов', 'merge'),
    transform('Дедупликация чанков', 'dedupe'), transform('Сжатие до токенов', 'compress', { maxCharacters: 2000 }),
    rag('Загрузка CSV в базу', { documents: '' }), rag('Загрузка JSON в базу', { documents: '' }), rag('Поиск по документам', { query: '{{start.input}}' }),
    transform('Контекстный мост', 'template', { template: '{{input}}' }), transform('Сброс контекста', 'template', { template: 'Контекст очищен' })
  ]);

  add('logic', [
    agent('ИИ-Роутер', 'Маршрутизация запроса'), condition('Условие Если / Иначе'), switchBlock('Переключатель Switch', [{ value: 'a', port: 'case_1' }, { value: 'b', port: 'case_2' }]),
    transform('Слияние веток', 'merge'), transform('Цикл по списку For Each', 'for_each', { delimiter: '\n', itemTemplate: '{{item}}' }),
    agent('Проверка качества'), condition('Условие по длине', { operator: 'lengthGt', value: '500' }),
    condition('Условие по JSON-полю', { operator: 'jsonField', value: 'status=ok' }), condition('Условие по ключевым словам'),
    condition('Условие Не пусто', { operator: 'notEmpty' }), condition('Условие Равно', { operator: 'equals' }),
    condition('Условие Не содержит', { operator: 'notContains' }), switchBlock('Switch по 3 веткам', [{ value: 'a', port: 'case_1' }, { value: 'b', port: 'case_2' }, { value: 'c', port: 'case_3' }]),
    switchBlock('Switch по 5 веткам', [{ value: 'a', port: 'case_1' }, { value: 'b', port: 'case_2' }, { value: 'c', port: 'case_3' }, { value: 'd', port: 'case_4' }, { value: 'e', port: 'case_5' }]),
    transform('Merge текстов и веток', 'merge'), transform('Merge JSON', 'merge'), transform('For Each JSON', 'for_each', { delimiter: '\n' }),
    transform('For Each строки', 'for_each', { delimiter: '\n' }), condition('Quality gate', { operator: 'contains', value: 'одобрено' }),
    agent('Повторная проверка'), condition('Router по ключевым словам'), condition('Router по JSON', { operator: 'jsonField', value: 'route=' }),
    agent('Резервная ветка'), agent('Ветка базы знаний'), agent('Ветка поиска'), agent('Проверка изображения', 'Vision'),
    transform('Проверка JSON', 'json_parse'), condition('Проверка пустого текста', { operator: 'notEmpty' }), switchBlock('Switch со значением по умолчанию', [{ value: 'default', port: 'case_1', default: true }]),
    agent('Merge и суммирование')
  ]);

  add('data', [
    transform('JSON-парсер', 'json_parse'), transform('Сборщик JSON', 'json_build', { fields: {} }), transform('Regex-экстрактор', 'regex_extract', { pattern: '', flags: 'g' }),
    transform('Поиск и замена', 'find_replace', { find: '', replace: '' }), transform('Шаблонизатор текста', 'template', { template: '{{input}}' }),
    transform('Конвертер Markdown в HTML', 'markdown_html'), transform('Конвертер HTML в Markdown', 'html_markdown'),
    transform('Разделитель текста', 'split_text', { delimiter: '\n' }), transform('Подсчёт символов', 'count', { metric: 'characters' }),
    transform('Подсчёт токенов', 'count', { metric: 'tokens' }), transform('Подсчёт слов', 'count', { metric: 'words' }),
    transform('Табличный генератор CSV', 'csv_generate', { rows: [['Результат', 'Статус'], ['Пример', 'Готово']] }), transform('CSV-парсер', 'csv_parse'),
    transform('Извлечение email', 'extract_emails'), transform('Извлечение телефонов', 'extract_phones'), transform('Извлечение ссылок', 'extract_links'),
    transform('Извлечение чисел', 'extract_numbers'), transform('Верхний регистр', 'upper'), transform('Нижний регистр', 'lower'),
    transform('Trim пробелы', 'trim'), transform('Дедупликация строк', 'dedupe'), transform('Сжатие текста', 'compress'),
    transform('Merge текстов', 'merge'), transform('Template variables', 'template', { template: '{{input}}' }), transform('JSON в CSV', 'json_csv'),
    transform('CSV в JSON', 'csv_parse'), transform('Regex validate', 'regex_extract', { pattern: '', flags: 'g' }),
    transform('Split lines', 'split_text', { delimiter: '\n' }), transform('Split paragraphs', 'split_text', { delimiter: '\n\n' }),
    transform('Count lines', 'count', { metric: 'lines' }), transform('Escape HTML', 'escape_html'), transform('Unescape HTML', 'html_markdown'),
    transform('JSON prettify', 'json_parse'), transform('JSON minify', 'json_minify'), transform('Text diff', 'diff')
  ]);

  add('output', [
    output('Ответ в чат'), output('Live Preview HTML/CSS/JS', 'preview', { language: 'html' }), output('Скачивание .md', 'download', { extension: 'md', mime: 'text/markdown;charset=utf-8' }),
    output('Скачивание .txt', 'download', { extension: 'txt', mime: 'text/plain;charset=utf-8' }), output('Скачивание .html', 'download', { extension: 'html', mime: 'text/html;charset=utf-8' }),
    output('Сохранение в Блокнот Quasar', 'notebook'), output('Сравнительная таблица результатов', '', { template: '| Результат | Оценка |\n|---|---|\n| {{input}} | Готово |' }),
    output('HTML Live Preview', 'preview', { language: 'html' }), output('CSS Live Preview', 'preview', { language: 'css' }),
    output('JS Live Preview', 'preview', { language: 'js' }), output('Экспорт JSON', 'download', { extension: 'json', mime: 'application/json;charset=utf-8' }),
    output('Копирование результата', 'copy'), output('Печать результата', 'print'), output('Сохранение в память', 'notebook'),
    output('Финальный ответ с источниками', '', { template: '{{input}}\n\nИсточники: {{start.input}}' })
  ]);

  const api = { CATEGORY_DEFINITIONS, BLOCK_LIBRARY: blocks };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else globalThis.QuasarStudioBlocks = api;
})();
