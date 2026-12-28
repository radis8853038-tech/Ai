(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const asText = (value) => String(value ?? '');
  const json = (value) => JSON.stringify(value, null, 2);
  const required = (value) => {
    const result = asText(value);
    if (!result.trim()) throw new Error('Поле не может быть пустым');
    return result;
  };
  const input = (label, placeholder = '', value = '') => ({ label, placeholder, value });
  const action = (label, run) => ({ label, run });
  const tool = (id, title, description, fields, actions) => ({ id, title, description, fields, actions });

  function escapeHtml(value) {
    return asText(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  }

  const HTML_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };

  function decodeHtmlEntities(value) {
    return asText(value).replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (match, entity) => {
      const normalized = entity.toLowerCase();
      if (normalized.startsWith('#x')) return String.fromCodePoint(parseInt(normalized.slice(2), 16));
      if (normalized.startsWith('#')) return String.fromCodePoint(parseInt(normalized.slice(1), 10));
      return HTML_ENTITIES[normalized] ?? match;
    });
  }

  function protectQuoted(value, pattern) {
    const tokens = [];
    const source = asText(value).replace(pattern, (match) => {
      tokens.push(match);
      return `\u0001${tokens.length - 1}\u0002`;
    });
    return { source, tokens };
  }

  function restoreProtected(value, tokens) {
    return asText(value).replace(/\u0001(\d+)\u0002/g, (match, index) => tokens[Number(index)] ?? match);
  }

  function transformCss(value, minify) {
    const protectedValue = protectQuoted(value, /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g);
    const source = protectedValue.source.replace(/\/\*[\s\S]*?\*\//g, '');
    let result = source;
    if (minify) {
      result = result.replace(/\s+/g, ' ').replace(/\s*([{}:;,>+~])\s*/g, '$1').replace(/;}/g, '}').trim();
    } else {
      result = result.replace(/\s+/g, ' ').replace(/\s*([{};])\s*/g, '$1\n').replace(/\n\s*/g, '\n').trim();
    }
    return restoreProtected(result, protectedValue.tokens);
  }

  function stripJsComments(value) {
    const protectedValue = protectQuoted(value, /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/g);
    const source = protectedValue.source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    return restoreProtected(source, protectedValue.tokens);
  }

  function parseCsv(value) {
    const source = asText(value);
    const rows = [];
    let row = [];
    let field = '';
    let quoted = false;
    for (let index = 0; index < source.length; index += 1) {
      const char = source[index];
      if (quoted) {
        if (char === '"' && source[index + 1] === '"') {
          field += '"';
          index += 1;
        } else if (char === '"') {
          quoted = false;
        } else {
          field += char;
        }
      } else if (char === '"') {
        quoted = true;
      } else if (char === ',') {
        row.push(field);
        field = '';
      } else if (char === '\n' || char === '\r') {
        if (char === '\r' && source[index + 1] === '\n') index += 1;
        row.push(field);
        rows.push(row);
        row = [];
        field = '';
      } else {
        field += char;
      }
    }
    if (field.length || row.length) {
      row.push(field);
      rows.push(row);
    }
    return rows;
  }

  function csvCell(value) {
    const text = value === null || value === undefined ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }

  function diffLines(beforeValue, afterValue) {
    const before = asText(beforeValue).split('\n');
    const after = asText(afterValue).split('\n');
    if (before.length > 300 || after.length > 300) throw new Error('Для diff ограничение — 300 строк с каждой стороны');
    const table = Array.from({ length: before.length + 1 }, () => new Uint16Array(after.length + 1));
    for (let left = before.length - 1; left >= 0; left -= 1) {
      for (let right = after.length - 1; right >= 0; right -= 1) {
        table[left][right] = before[left] === after[right]
          ? table[left + 1][right + 1] + 1
          : Math.max(table[left + 1][right], table[left][right + 1]);
      }
    }
    const result = [];
    let left = 0;
    let right = 0;
    while (left < before.length && right < after.length) {
      if (before[left] === after[right]) {
        result.push(`  ${before[left]}`);
        left += 1;
        right += 1;
      } else if (table[left + 1][right] >= table[left][right + 1]) {
        result.push(`- ${before[left]}`);
        left += 1;
      } else {
        result.push(`+ ${after[right]}`);
        right += 1;
      }
    }
    while (left < before.length) result.push(`- ${before[left++]}`);
    while (right < after.length) result.push(`+ ${after[right++]}`);
    return result.join('\n');
  }

  async function sha256(value) {
    if (!crypto.subtle) throw new Error('Web Crypto API недоступно');
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(asText(value)));
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  function uuid() {
    if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    if (typeof crypto.getRandomValues !== 'function') throw new Error('Генератор UUID недоступен');
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }

  function decodeJwt(value) {
    const parts = required(value).trim().split('.');
    if (parts.length !== 3) throw new Error('JWT должен содержать три части');
    const payload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = payload.padEnd(Math.ceil(payload.length / 4) * 4, '=');
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return `${json(JSON.parse(new TextDecoder().decode(bytes)))}\n\nPayload decoded; signature not verified.`;
  }

  function normalizeHex(value) {
    let hex = asText(value).trim().replace(/^#/, '');
    if (/^[\da-f]{3}$/i.test(hex)) hex = hex.split('').map((char) => char + char).join('');
    if (!/^[\da-f]{6}$/i.test(hex)) throw new Error('Ожидается HEX цвет в формате #rgb или #rrggbb');
    return hex.toUpperCase();
  }

  function hexToRgb(value) {
    const hex = normalizeHex(value);
    const red = parseInt(hex.slice(0, 2), 16);
    const green = parseInt(hex.slice(2, 4), 16);
    const blue = parseInt(hex.slice(4, 6), 16);
    return `rgb(${red}, ${green}, ${blue})`;
  }

  function rgbToHex(value) {
    const numbers = asText(value).match(/\d{1,3}/g);
    if (!numbers || numbers.length !== 3 || numbers.some((number) => Number(number) > 255)) {
      throw new Error('Ожидается RGB цвет, например rgb(255, 100, 50)');
    }
    return `#${numbers.map((number) => Number(number).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
  }

  function codeStats(value) {
    const source = asText(value);
    return {
      lines: source ? source.split('\n').length : 0,
      characters: source.length,
      words: source.trim() ? source.trim().split(/\s+/).length : 0,
      estimatedTokens: Math.ceil(source.length / 4)
    };
  }

  function sortJsonKeys(value) {
    if (Array.isArray(value)) return value.map(sortJsonKeys);
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortJsonKeys(value[key])]));
    }
    return value;
  }

  function flattenJson(value) {
    const result = {};
    let entries = 0;
    const walk = (current, path) => {
      if (current && typeof current === 'object') {
        const children = Array.isArray(current)
          ? current.map((item, index) => [String(index), item])
          : Object.entries(current);
        if (!children.length && path) result[path] = {};
        children.forEach(([key, item]) => walk(item, path ? `${path}.${key}` : key));
        return;
      }
      entries += 1;
      if (entries > 5000) throw new Error('Слишком большой JSON для flatten');
      result[path] = current;
    };
    walk(value, '');
    return result;
  }

  function detailedCodeStats(value) {
    const source = asText(value);
    const lines = source ? source.split('\n') : [];
    const nonEmptyLines = lines.filter((line) => line.trim()).length;
    const wordsList = words(source);
    return {
      ...codeStats(source),
      nonEmptyLines,
      maxLineLength: lines.reduce((maximum, line) => Math.max(maximum, line.length), 0),
      averageLineLength: lines.length ? Math.round(lines.reduce((sum, line) => sum + line.length, 0) / lines.length) : 0,
      uniqueWords: new Set(wordsList.map((word) => word.toLocaleLowerCase())).size
    };
  }

  function relativeLuminance(value) {
    const hex = normalizeHex(value);
    const channels = [0, 2, 4].map((offset) => {
      const channel = parseInt(hex.slice(offset, offset + 2), 16) / 255;
      return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  }

  function colorContrast(first, second) {
    const firstLuminance = relativeLuminance(first);
    const secondLuminance = relativeLuminance(second);
    const ratio = (Math.max(firstLuminance, secondLuminance) + 0.05) / (Math.min(firstLuminance, secondLuminance) + 0.05);
    return {
      ratio: Number(ratio.toFixed(2)),
      aaNormal: ratio >= 4.5,
      aaLarge: ratio >= 3,
      aaaNormal: ratio >= 7
    };
  }

  function sqlEscape(value) {
    return `'${asText(value).replace(/\\/g, '\\\\').replace(/'/g, "''")}'`;
  }

  function loremIpsum(value) {
    const count = Math.max(1, Math.min(10, Number.parseInt(asText(value), 10) || 1));
    const paragraphs = [
      'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.',
      'Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.',
      'Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.'
    ];
    return Array.from({ length: count }, (_, index) => paragraphs[index % paragraphs.length]).join('\n\n');
  }

  function words(value) {
    return asText(value).replace(/([a-z])([A-Z])/g, '$1 $2').trim().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  }

  const CODE_LAB_TOOLS = [
    tool('json-minify', 'JSON minify', 'Сжать JSON без потери данных.', [input('JSON', '{"a":1}')], [action('Минифицировать', (values) => JSON.stringify(JSON.parse(required(values[0]))))]),
    tool('json-validate', 'JSON validate', 'Проверить, форматировать и отсортировать JSON.', [input('JSON', '{"a":1}')], [
      action('Проверить', (values) => { JSON.parse(required(values[0])); return 'Valid JSON'; }),
      action('Pretty print', (values) => JSON.stringify(JSON.parse(required(values[0])), null, 2)),
      action('Sort keys', (values) => json(sortJsonKeys(JSON.parse(required(values[0])))))
    ]),
    tool('json-query', 'JSON query', 'Найти значение по path a.b.0 или сплющить JSON.', [input('JSON', '{"a":{"b":[1,2]}}'), input('Path', 'a.b.1')], [
      action('Найти', (values) => {
        let current = JSON.parse(required(values[0]));
        const path = asText(values[1]).trim();
        if (path) {
          for (const key of path.split('.')) {
            if (current === null || current === undefined || !(key in Object(current))) throw new Error('Path not found');
            current = current[key];
          }
        }
        return json(current);
      }),
      action('Flatten', (values) => json(flattenJson(JSON.parse(required(values[0])))))
    ]),
    tool('json-to-csv', 'JSON → CSV', 'Преобразовать массив объектов в CSV.', [input('JSON array', '[{"a":1,"b":"x"}]')], [action('В CSV', (values) => {
      const rows = JSON.parse(required(values[0]));
      if (!Array.isArray(rows)) throw new Error('Ожидается массив объектов');
      const headers = [...new Set(rows.flatMap((row) => row && typeof row === 'object' && !Array.isArray(row) ? Object.keys(row) : []))];
      return [headers, ...rows.map((row) => headers.map((header) => row?.[header]))].map((row) => row.map(csvCell).join(',')).join('\n');
    })]),
    tool('csv-to-json', 'CSV → JSON', 'Преобразовать CSV с заголовками в JSON.', [input('CSV', 'a,b\n1,"x,y"')], [action('В JSON', (values) => {
      const rows = parseCsv(required(values[0]));
      if (!rows.length) return '[]';
      const headers = rows[0];
      return json(rows.slice(1).filter((row) => row.some((cell) => cell !== '')).map((row) => Object.fromEntries(headers.map((header, index) => [header, row[index] ?? '']))));
    })]),
    tool('url-encode', 'URL encode', 'Кодировать строку для URL.', [input('Text', 'a b&c')], [action('Encode', (values) => encodeURIComponent(required(values[0])))]),
    tool('url-decode', 'URL decode', 'Декодировать URL строку.', [input('URL encoded', 'a%20b%26c')], [action('Decode', (values) => decodeURIComponent(asText(values[0]).replace(/\+/g, ' ')))]),
    tool('url-parse', 'URL parser', 'Разобрать абсолютный URL на компоненты.', [input('URL', 'https://example.com/a?x=1')], [action('Разобрать', (values) => {
      const url = new URL(required(values[0]));
      return { protocol: url.protocol, host: url.host, hostname: url.hostname, port: url.port, pathname: url.pathname, query: Object.fromEntries(url.searchParams), hash: url.hash };
    })]),
    tool('html-escape', 'HTML escape', 'Экранировать HTML спецсимволы.', [input('Text', '<b>&"')], [action('Экранировать', (values) => escapeHtml(values[0]))]),
    tool('html-unescape', 'HTML unescape', 'Декодировать базовые HTML entities.', [input('HTML entities', '&lt;b&gt;&amp;&#39;')], [action('Декодировать', (values) => decodeHtmlEntities(values[0]))]),
    tool('js-escape', 'JS string escape', 'Преобразовать строку в JS/JSON literal.', [input('Text', 'a\n"b"')], [action('Escape', (values) => JSON.stringify(asText(values[0])))]),
    tool('js-unescape', 'JS string unescape', 'Разобрать JS/JSON string literal.', [input('Literal', '"a\\nb"')], [action('Unescape', (values) => {
      const parsed = JSON.parse(required(values[0]));
      if (typeof parsed !== 'string') throw new Error('Ожидается string literal');
      return parsed;
    })]),
    tool('css-minify', 'CSS minify', 'Базово сжать CSS, сохраняя строки.', [input('CSS', 'body { color: red; }')], [action('Минифицировать', (values) => transformCss(values[0], true))]),
    tool('css-beautify', 'CSS beautify', 'Базово форматировать CSS.', [input('CSS', 'body{color:red;display:block}')], [action('Форматировать', (values) => transformCss(values[0], false))]),
    tool('js-strip-comments', 'JS strip comments', 'Базово удалить JS comments, сохраняя строки.', [input('JavaScript', 'const a = 1; // note\n/* block */')], [action('Удалить comments', (values) => stripJsComments(values[0]))]),
    tool('indent-convert', 'Indent converter', 'Конвертировать отступы tabs ↔ 4 spaces.', [input('Code', '\tconst a = 1;')], [
      action('Tabs → spaces', (values) => asText(values[0]).replace(/^\t+/gm, (tabs) => '    '.repeat(tabs.length))),
      action('Spaces → tabs', (values) => asText(values[0]).replace(/^(?: {4})+/gm, (spaces) => '\t'.repeat(spaces.length / 4)))
    ]),
    tool('case-convert', 'Case converter', 'Конвертировать текст в camelCase, snake_case или kebab-case.', [input('Text', 'Hello world')], [
      action('camelCase', (values) => words(values[0]).map((word, index) => index ? word[0].toUpperCase() + word.slice(1).toLowerCase() : word.toLowerCase()).join('')),
      action('snake_case', (values) => words(values[0]).map((word) => word.toLowerCase()).join('_')),
      action('kebab-case', (values) => words(values[0]).map((word) => word.toLowerCase()).join('-'))
    ]),
    tool('text-diff', 'Text diff', 'Построчный diff до 300 строк с каждой стороны.', [input('Before', 'a\nb'), input('After', 'a\nc')], [
      action('Сравнить', (values) => diffLines(values[0], values[1])),
      action('Reverse diff', (values) => diffLines(values[1], values[0]))
    ]),
    tool('sha256', 'SHA-256 hash', 'Хеш строки через Web Crypto.', [input('Text', 'Quasar')], [action('SHA-256', (values) => sha256(values[0]))]),
    tool('uuid', 'UUID v4 generator', 'Сгенерировать локальный UUID.', [], [action('Сгенерировать', () => uuid())]),
    tool('jwt-decode', 'JWT payload decoder', 'Декодировать payload JWT без проверки подписи.', [input('JWT', 'header.payload.signature')], [action('Декодировать', (values) => decodeJwt(values[0]))]),
    tool('color-convert', 'Color converter', 'HEX ↔ RGB и проверка WCAG contrast.', [input('Color', '#ff6433'), input('Second color', '#000000')], [
      action('HEX → RGB', (values) => hexToRgb(values[0])),
      action('RGB → HEX', (values) => rgbToHex(values[0])),
      action('Contrast ratio', (values) => colorContrast(values[0], values[1]))
    ]),
    tool('code-stats', 'Code statistics', 'Базовая и подробная статистика кода.', [input('Code', 'const a = 1;')], [
      action('Посчитать', (values) => codeStats(values[0])),
      action('Detailed stats', (values) => detailedCodeStats(values[0]))
    ]),
    tool('sql-escape', 'SQL string escape', 'Экранировать строку для SQL literal.', [input('Value', "O'Reilly")], [action('Escape', (values) => sqlEscape(values[0]))]),
    tool('lorem-ipsum', 'Lorem ipsum', 'Сгенерировать 1–10 абзацев.', [input('Paragraphs', '2', '2')], [action('Сгенерировать', (values) => loremIpsum(values[0]))])
  ];

  let activeTool = null;

  function formatResult(result) {
    return typeof result === 'string' ? result : json(result);
  }

  async function runCodeLabTool(toolId, actionIndex, values) {
    const selected = CODE_LAB_TOOLS.find((item) => item.id === toolId);
    const selectedAction = selected?.actions[actionIndex];
    if (!selectedAction) throw new Error('Tool action not found');
    return selectedAction.run(values);
  }

  function renderToolList(filter = '') {
    const list = $('code-lab-list');
    if (!list) return;
    const query = asText(filter).trim().toLocaleLowerCase();
    const filtered = CODE_LAB_TOOLS.filter((item) => `${item.title} ${item.description}`.toLocaleLowerCase().includes(query));
    list.replaceChildren();
    filtered.forEach((item) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `code-lab-tool-button${activeTool?.id === item.id ? ' active' : ''}`;
      button.dataset.codeLabTool = item.id;
      button.textContent = item.title;
      list.append(button);
    });
    if (!filtered.length) {
      const empty = document.createElement('p');
      empty.className = 'code-lab-empty';
      empty.textContent = 'Ничего не найдено';
      list.append(empty);
    }
  }

  function renderTool(selected) {
    activeTool = selected;
    const title = $('code-lab-title');
    const description = $('code-lab-description');
    const fields = $('code-lab-fields');
    const actions = $('code-lab-actions');
    const output = $('code-lab-output');
    if (!title || !description || !fields || !actions || !output) return;
    title.textContent = selected.title;
    description.textContent = selected.description;
    fields.replaceChildren();
    selected.fields.forEach((field, index) => {
      const label = document.createElement('label');
      label.className = 'code-lab-field';
      const caption = document.createElement('span');
      caption.textContent = field.label;
      const area = document.createElement('textarea');
      area.className = 'code-lab-input';
      area.dataset.codeLabValue = String(index);
      area.placeholder = field.placeholder;
      area.value = field.value;
      area.rows = 4;
      area.spellcheck = false;
      label.append(caption, area);
      fields.append(label);
    });
    actions.replaceChildren();
    selected.actions.forEach((item, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'primary-button';
      button.dataset.codeLabAction = String(index);
      button.textContent = item.label;
      actions.append(button);
    });
    output.textContent = '';
    output.classList.remove('code-lab-error');
    renderToolList($('code-lab-search')?.value || '');
  }

  async function runActiveAction(index) {
    if (!activeTool) return;
    const selected = activeTool;
    const modal = $('code-lab-modal');
    const output = $('code-lab-output');
    if (!modal || !output) return;
    const values = Array.from(modal.querySelectorAll('[data-code-lab-value]')).map((field) => field.value);
    output.classList.remove('code-lab-error');
    output.textContent = 'Выполняется…';
    try {
      const result = await runCodeLabTool(selected.id, index, values);
      if (activeTool !== selected) return;
      output.textContent = formatResult(result);
    } catch (error) {
      if (activeTool !== selected) return;
      output.textContent = `Ошибка: ${error.message}`;
      output.classList.add('code-lab-error');
    }
  }

  async function copyCodeLabOutput() {
    const output = $('code-lab-output');
    const button = $('code-lab-copy-output');
    if (!output || !output.textContent) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(output.textContent);
      } else {
        const helper = document.createElement('textarea');
        helper.value = output.textContent;
        document.body.append(helper);
        helper.select();
        document.execCommand('copy');
        helper.remove();
      }
      if (button) {
        const label = button.textContent;
        button.textContent = 'Copied';
        setTimeout(() => { button.textContent = label; }, 1200);
      }
    } catch (error) {
      if (button) button.textContent = 'Copy failed';
    }
  }

  function openCodeLab(toolId) {
    const modal = $('code-lab-modal');
    if (!modal) return;
    const selected = CODE_LAB_TOOLS.find((item) => item.id === toolId) || CODE_LAB_TOOLS[0];
    modal.hidden = false;
    renderTool(selected);
    setTimeout(() => $('code-lab-search')?.focus(), 40);
  }

  function initCodeLab() {
    const modal = $('code-lab-modal');
    if (!modal) return;
    renderTool(CODE_LAB_TOOLS[0]);
    modal.addEventListener('click', (event) => {
      const toolButton = event.target.closest('[data-code-lab-tool]');
      if (toolButton) {
        const selected = CODE_LAB_TOOLS.find((item) => item.id === toolButton.dataset.codeLabTool);
        if (selected) renderTool(selected);
        return;
      }
      const actionButton = event.target.closest('[data-code-lab-action]');
      if (actionButton) runActiveAction(Number(actionButton.dataset.codeLabAction));
    });
    $('code-lab-search')?.addEventListener('input', (event) => renderToolList(event.target.value));
    $('code-lab-copy-output')?.addEventListener('click', copyCodeLabOutput);
    $('code-lab-reset-tool')?.addEventListener('click', () => { if (activeTool) renderTool(activeTool); });
    window.addEventListener('quasar:open-code-lab', (event) => openCodeLab(event.detail?.toolId));
  }

  const root = typeof window !== 'undefined' ? window : globalThis;
  root.QuasarCodeLab = { open: openCodeLab, tools: CODE_LAB_TOOLS, run: runCodeLabTool };
  if (typeof document !== 'undefined') initCodeLab();
})();
