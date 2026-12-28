(() => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const asText = (value) => String(value ?? '');
  const STORAGE_KEY = 'quasar_code_studio_draft_v1';
  const LANGUAGE_EXTENSIONS = {
    javascript: 'js', typescript: 'ts', python: 'py', html: 'html', css: 'css', json: 'json', sql: 'sql', bash: 'sh', markdown: 'md'
  };
  const LANGUAGE_COMMENTS = {
    javascript: { line: '//' }, typescript: { line: '//' }, python: { line: '#' }, sql: { line: '--' }, bash: { line: '#' },
    css: { block: ['/*', '*/'] }, html: { block: ['<!--', '-->'] }
  };
  const snippet = (id, title, language, lines) => ({ id, title, language, code: lines.join('\n') });
  const SNIPPETS = [
    snippet('fetch', 'Fetch API', 'javascript', [
      'async function loadData() {',
      "  const response = await fetch('/api/data');",
      "  if (!response.ok) throw new Error(response.status);",
      '  const data = await response.json();',
      '  console.log(data);',
      '}',
      'loadData().catch(console.error);'
    ]),
    snippet('debounce', 'Debounce', 'javascript', [
      'function debounce(callback, delay = 300) {',
      '  let timer;',
      '  return (...args) => {',
      '    clearTimeout(timer);',
      '    timer = setTimeout(() => callback(...args), delay);',
      '  };',
      '}'
    ]),
    snippet('promise-all', 'Promise.all', 'javascript', [
      'const [users, posts] = await Promise.all([',
      "  fetch('/api/users').then((response) => response.json()),",
      "  fetch('/api/posts').then((response) => response.json())",
      ']);',
      'console.log({ users, posts });'
    ]),
    snippet('array', 'Array pipeline', 'javascript', [
      'const result = items',
      '  .filter((item) => item.active)',
      '  .map((item) => item.name)',
      '  .sort();'
    ]),
    snippet('class', 'Class example', 'javascript', [
      'class Counter {',
      '  constructor(value = 0) { this.value = value; }',
      '  increment(step = 1) {',
      '    this.value += step;',
      '    return this.value;',
      '  }',
      '}'
    ]),
    snippet('storage', 'Storage helper', 'javascript', [
      'const storage = {',
      '  get(key, fallback = null) {',
      '    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }',
      '    catch { return fallback; }',
      '  },',
      '  set(key, value) {',
      '    localStorage.setItem(key, JSON.stringify(value));',
      '  }',
      '};'
    ]),
    snippet('python-request', 'HTTP request', 'python', [
      'import requests',
      '',
      "response = requests.get('https://example.com', timeout=10)",
      'response.raise_for_status()',
      'data = response.json()'
    ]),
    snippet('python-comprehension', 'List comprehension', 'python', [
      'numbers = [1, 2, 3, 4]',
      'squares = [number ** 2 for number in numbers if number % 2 == 0]'
    ]),
    snippet('python-function', 'Function with type hints', 'python', [
      'def greet(name: str) -> str:',
      "    return f'Hello, {name}!'"
    ]),
    snippet('html-page', 'Semantic page', 'html', [
      '<!doctype html>',
      '<html lang="ru">',
      '<head><meta charset="utf-8"><title>Page</title></head>',
      '<body>',
      '  <main>',
      '    <h1>Hello</h1>',
      '    <p>Content</p>',
      '  </main>',
      '</body>',
      '</html>'
    ]),
    snippet('css-flex', 'Flex center', 'css', [
      '.center {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: center;',
      '  min-height: 100vh;',
      '}'
    ]),
    snippet('css-grid', 'Responsive grid', 'css', [
      '.cards {',
      '  display: grid;',
      '  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));',
      '  gap: 16px;',
      '}'
    ]),
    snippet('css-button', 'Button states', 'css', [
      '.button {',
      '  padding: 10px 16px;',
      '  border: 0;',
      '  border-radius: 10px;',
      '  cursor: pointer;',
      '}',
      '.button:hover { opacity: 0.85; }',
      '.button:focus-visible { outline: 2px solid #38bdf8; }'
    ]),
    snippet('sql-select', 'SQL join', 'sql', [
      'SELECT u.id, u.name, COUNT(p.id) AS posts',
      'FROM users u',
      'LEFT JOIN posts p ON p.user_id = u.id',
      'GROUP BY u.id, u.name;'
    ]),
    snippet('sql-insert', 'SQL insert', 'sql', [
      'INSERT INTO users (name, email)',
      "VALUES ('Ada', 'ada@example.com');"
    ]),
    snippet('bash-backup', 'Backup command', 'bash', [
      'mkdir -p backups',
      'tar -czf "backups/site-$(date +%F).tar.gz" /var/www/site'
    ]),
    snippet('regex-email', 'Email RegExp', 'javascript', [
      "const emailPattern = /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/;",
      "console.log(emailPattern.test('user@example.com'));"
    ]),
    snippet('json-config', 'JSON config', 'json', [
      '{',
      '  "app": "Quasar",',
      '  "features": {',
      '    "playground": true,',
      '    "snippets": true',
      '  }',
      '}'
    ]),
    snippet('try-catch', 'Try / catch', 'javascript', [
      'try {',
      '  const result = await riskyOperation();',
      '  console.log(result);',
      '} catch (error) {',
      '  console.error(error.message);',
      '}'
    ]),
    snippet('css-variables', 'CSS variables', 'css', [
      ':root {',
      '  --accent: #38bdf8;',
      '  --radius: 12px;',
      '}',
      '.card {',
      '  border-radius: var(--radius);',
      '  color: var(--accent);',
      '}'
    ])
  ];

  const state = { language: 'javascript', indent: 4, wrap: false, fontSize: 14, theme: 'dark', autoSave: true, showLineNumbers: true };
  let elements = {};
  let initialized = false;
  let autoSaveTimer = null;
  let benchmarkWorker = null;
  let pyodidePromise = null;

  function protectQuoted(value, pattern = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/g) {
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

  function indentLines(source, indentSize) {
    let depth = 0;
    return source.split('\n').map((line) => {
      const trimmed = line.trim();
      if (trimmed.startsWith('}') || trimmed.startsWith(')') || trimmed.startsWith(']')) depth = Math.max(0, depth - 1);
      const result = trimmed ? `${' '.repeat(depth * indentSize)}${trimmed}` : '';
      if (/[{([]$/.test(trimmed)) depth += 1;
      return result;
    }).join('\n');
  }

  function formatBraceSource(source) {
    return source.replace(/}\s*;|[{};]/g, (match) => {
      if (match[0] === '}' && match.includes(';')) return '\n};\n';
      if (match === '}') return '\n}\n';
      if (match === '{') return '{\n';
      return ';\n';
    }).split('\n').map((line) => line.trim()).filter(Boolean).join('\n');
  }

  function formatCss(source, indentSize) {
    const protectedValue = protectQuoted(source, /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\*[\s\S]*?\*\//g);
    const result = formatBraceSource(protectedValue.source.replace(/[ \t]+/g, ' '));
    return restoreProtected(indentLines(result, indentSize), protectedValue.tokens);
  }

  function formatJs(source, indentSize) {
    const protectedValue = protectQuoted(source, /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\/\*[\s\S]*?\*\/|\/\/.*$|for\s*\([^)]*\)/gm);
    const result = formatBraceSource(protectedValue.source.replace(/[ \t]+/g, ' '));
    return restoreProtected(indentLines(result, indentSize), protectedValue.tokens);
  }

  function formatSource(value, language = state.language, indentSize = state.indent) {
    const source = asText(value);
    if (language === 'json') return JSON.stringify(JSON.parse(source), null, indentSize);
    if (language === 'css') return formatCss(source, indentSize);
    if (language === 'javascript' || language === 'typescript') return formatJs(source, indentSize);
    if (language === 'html') return source.replace(/>\s*</g, '>\n<').split('\n').map((line) => line.trim()).filter(Boolean).join('\n');
    return source.split('\n').map((line) => line.replace(/[ \t]+$/g, '')).join('\n').trim();
  }

  function minifySource(value, language = state.language) {
    const source = asText(value);
    if (language === 'json') return JSON.stringify(JSON.parse(source));
    if (language === 'css') {
      const protectedValue = protectQuoted(source);
      const result = protectedValue.source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ')
        .replace(/\s*([{}:;,>+~])\s*/g, '$1').replace(/;}/g, '}').trim();
      return restoreProtected(result, protectedValue.tokens);
    }
    if (language === 'javascript' || language === 'typescript') {
      const protectedValue = protectQuoted(source);
      const result = protectedValue.source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
        .replace(/\s+/g, ' ').replace(/\s*([{}();,])\s*/g, '$1').trim();
      return restoreProtected(result, protectedValue.tokens);
    }
    if (language === 'html') return source.replace(/<!--[\s\S]*?-->/g, '').replace(/>\s+</g, '><').trim();
    return source.split('\n').map((line) => line.trim()).filter(Boolean).join('\n');
  }

  function lintSource(value, language = state.language) {
    const source = asText(value);
    const messages = [];
    const lines = source.split('\n');
    lines.forEach((line, index) => {
      if (/[ \t]+$/.test(line)) messages.push(`Строка ${index + 1}: trailing whitespace`);
      if (line.includes('\t')) messages.push(`Строка ${index + 1}: табуляция`);
      if (line.length > 120) messages.push(`Строка ${index + 1}: длинная строка (${line.length})`);
      if (/\b(TODO|FIXME)\b/.test(line)) messages.push(`Строка ${index + 1}: ${line.match(/\b(TODO|FIXME)\b/)[1]}`);
    });
    if (['javascript', 'typescript', 'json', 'css'].includes(language)) {
      const protectedValue = protectQuoted(source);
      const cleaned = protectedValue.source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      const stack = [];
      const pairs = { ')': '(', ']': '[', '}': '{' };
      for (const char of cleaned) {
        if (['(', '[', '{'].includes(char)) stack.push(char);
        if (pairs[char]) {
          if (stack.pop() !== pairs[char]) {
            messages.push(`Несбалансированный символ: ${char}`);
            break;
          }
        }
      }
      if (stack.length) messages.push(`Не закрыты скобки: ${stack.join('')}`);
    }
    return messages.length ? messages : ['Ошибок не найдено'];
  }

  function commentSource(value, language = state.language) {
    const source = asText(value);
    const config = LANGUAGE_COMMENTS[language];
    if (!config) return source;
    if (config.block) {
      const [start, end] = config.block;
      const trimmed = source.trim();
      if (trimmed.startsWith(start) && trimmed.endsWith(end)) return trimmed.slice(start.length, -end.length).trim();
      return `${start}${source}${end}`;
    }
    const lines = source.split('\n');
    const nonEmpty = lines.filter((line) => line.trim());
    const shouldRemove = nonEmpty.length > 0 && nonEmpty.every((line) => line.trimStart().startsWith(config.line));
    return lines.map((line) => {
      if (!line.trim()) return line;
      if (shouldRemove) return line.replace(new RegExp(`^(\\s*)${config.line.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s?`), '$1');
      return `${line.slice(0, line.length - line.trimStart().length)}${config.line} ${line.trimStart()}`;
    }).join('\n');
  }

  function setStatus(message, error = false) {
    if (!elements.status) return;
    elements.status.textContent = message;
    elements.status.classList.toggle('code-studio-error', error);
  }

  function setSaveStatus(message) {
    if (elements.saveStatus) elements.saveStatus.textContent = message;
  }

  function updateMetrics() {
    if (!elements.editor) return;
    const value = elements.editor.value;
    const lines = value.split('\n');
    if (elements.lineNumbers) {
      elements.lineNumbers.textContent = lines.map((_, index) => index + 1).join('\n');
      elements.lineNumbers.scrollTop = elements.editor.scrollTop;
    }
    const cursor = elements.editor.selectionStart || 0;
    const before = value.slice(0, cursor);
    const line = before.split('\n').length;
    const column = cursor - before.lastIndexOf('\n');
    setStatus(`${state.language} · строка ${line}, кол. ${column} · ${lines.length} строк · ${value.length} симв.`);
  }

  function renderSnippets() {
    if (!elements.snippets) return;
    const query = (elements.snippetSearch?.value || '').trim().toLocaleLowerCase();
    const matches = SNIPPETS.filter((item) => `${item.title} ${item.language} ${item.code}`.toLocaleLowerCase().includes(query));
    elements.snippets.replaceChildren();
    if (!matches.length) {
      const empty = document.createElement('div');
      empty.className = 'code-studio-empty';
      empty.textContent = 'Ничего не найдено';
      elements.snippets.append(empty);
      return;
    }
    matches.forEach((item) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'code-studio-snippet';
      button.dataset.snippetId = item.id;
      const title = document.createElement('strong');
      title.textContent = item.title;
      const meta = document.createElement('small');
      meta.textContent = item.language;
      button.append(title, meta);
      elements.snippets.append(button);
    });
  }

  function replaceEditor(text, start = elements.editor.selectionStart, end = elements.editor.selectionEnd, cursor = null) {
    elements.editor.setRangeText(text, start, end, 'end');
    if (cursor !== null) elements.editor.setSelectionRange(cursor, cursor);
    elements.editor.dispatchEvent(new Event('input', { bubbles: true }));
    elements.editor.focus();
  }

  function indentSelection(outdent = false) {
    const editor = elements.editor;
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    const value = editor.value;
    const lineStart = value.lastIndexOf('\n', start - 1) + 1;
    let lineEnd = value.indexOf('\n', end);
    if (lineEnd === -1) lineEnd = value.length;
    const selected = value.slice(lineStart, lineEnd);
    const unit = ' '.repeat(state.indent);
    const transformed = outdent
      ? selected.split('\n').map((line) => line.startsWith(unit) ? line.slice(state.indent) : line.replace(/^ {1,4}/, '')).join('\n')
      : selected.split('\n').map((line) => line ? unit + line : line).join('\n');
    editor.setRangeText(transformed, lineStart, lineEnd, 'end');
    const delta = transformed.length - selected.length;
    editor.setSelectionRange(start + (outdent ? Math.min(0, delta) : 0), end + delta);
    editor.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function autoIndent() {
    const editor = elements.editor;
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    const value = editor.value;
    const before = value.slice(0, start);
    const after = value.slice(end);
    const currentLine = before.split('\n').pop();
    const baseIndent = currentLine.match(/^\s*/)[0];
    const unit = ' '.repeat(state.indent);
    const opens = /[{([]\s*$/.test(currentLine);
    const nextChar = after.trimStart()[0];
    const closes = opens && ((currentLine.trimEnd().endsWith('{') && nextChar === '}') || (currentLine.trimEnd().endsWith('(') && nextChar === ')') || (currentLine.trimEnd().endsWith('[') && nextChar === ']'));
    if (closes) {
      const close = nextChar;
      const insertion = `\n${baseIndent}${unit}\n${baseIndent}`;
      editor.setRangeText(insertion, start, end + after.length - after.trimStart().length, 'end');
      const cursor = start + insertion.length - baseIndent.length - 1;
      editor.setSelectionRange(cursor, cursor);
    } else {
      const insertion = `\n${baseIndent}${opens ? unit : ''}`;
      editor.setRangeText(insertion, start, end, 'end');
      editor.setSelectionRange(start + insertion.length, start + insertion.length);
    }
    editor.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function autoClose(char) {
    const pairs = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'", '`': '`' };
    const editor = elements.editor;
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    if (end !== start) return false;
    if (Object.values(pairs).includes(char) && editor.value[start] === char) {
      editor.setSelectionRange(start + 1, start + 1);
      return true;
    }
    if (!pairs[char]) return false;
    const insertion = char + pairs[char];
    editor.setRangeText(insertion, start, end, 'end');
    editor.setSelectionRange(start + 1, start + 1);
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }

  function toggleComment() {
    const editor = elements.editor;
    const start = editor.selectionStart;
    const end = editor.selectionEnd;
    const value = editor.value;
    const lineStart = value.lastIndexOf('\n', start - 1) + 1;
    let lineEnd = value.indexOf('\n', end);
    if (lineEnd === -1) lineEnd = value.length;
    const selected = value.slice(lineStart, lineEnd) || value;
    const transformed = commentSource(selected, state.language);
    if (transformed === selected && !LANGUAGE_COMMENTS[state.language]) {
      setStatus('Для этого языка комментарии не поддерживаются', true);
      return;
    }
    editor.setRangeText(transformed, lineStart, lineEnd, 'end');
    editor.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function findNext() {
    const query = elements.findInput?.value || '';
    if (!query) {
      setStatus('Введите текст для поиска', true);
      return;
    }
    const value = elements.editor.value;
    const from = elements.editor.selectionEnd || 0;
    let index = value.indexOf(query, from);
    if (index === -1) index = value.indexOf(query, 0);
    if (index === -1) {
      setStatus('Совпадений не найдено', true);
      return;
    }
    elements.editor.focus();
    elements.editor.setSelectionRange(index, index + query.length);
    setStatus(`Найдено совпадение на позиции ${index + 1}`);
  }

  function replaceFind(all = false) {
    const query = elements.findInput?.value || '';
    const replacement = elements.replaceInput?.value || '';
    if (!query) {
      setStatus('Введите текст для поиска', true);
      return;
    }
    const editor = elements.editor;
    if (all) {
      const count = editor.value.split(query).length - 1;
      editor.value = editor.value.split(query).join(replacement);
      editor.dispatchEvent(new Event('input', { bubbles: true }));
      setStatus(`Заменено совпадений: ${count}`);
      return;
    }
    const index = editor.value.indexOf(query, editor.selectionStart);
    if (index === -1) {
      setStatus('Совпадений не найдено', true);
      return;
    }
    replaceEditor(replacement, index, index + query.length);
    setStatus('Замена выполнена');
  }

  function saveDraft(manual = true) {
    if (!elements.editor) return;
    try {
      const draft = {
        code: elements.editor.value,
        language: state.language,
        indent: state.indent,
        wrap: state.wrap,
        fontSize: state.fontSize,
        theme: state.theme,
        showLineNumbers: state.showLineNumbers,
        updatedAt: new Date().toISOString()
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
      setSaveStatus(`Сохранено ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
      if (manual) setStatus('Черновик сохранён в браузере');
    } catch (error) {
      setSaveStatus('localStorage недоступен');
      if (manual) setStatus('Не удалось сохранить черновик', true);
    }
  }

  function scheduleAutoSave() {
    if (!state.autoSave) return;
    clearTimeout(autoSaveTimer);
    autoSaveTimer = setTimeout(() => saveDraft(false), 700);
  }

  function applySettings() {
    if (!elements.editor) return;
    elements.language.value = state.language;
    elements.indent.value = String(state.indent);
    elements.editor.classList.toggle('code-studio-wrap', state.wrap);
    elements.editor.wrap = state.wrap ? 'soft' : 'off';
    elements.editor.style.fontSize = `${state.fontSize}px`;
    if (elements.lineNumbers) elements.lineNumbers.style.fontSize = `${state.fontSize}px`;
    elements.editorShell.dataset.theme = state.theme;
    elements.wrap.setAttribute('aria-pressed', String(state.wrap));
    elements.autoSave.checked = state.autoSave;
    const showLineNumbers = state.showLineNumbers !== false;
    if (elements.lineNumbers) elements.lineNumbers.hidden = !showLineNumbers;
    elements.editorShell.classList.toggle('code-studio-no-line-numbers', !showLineNumbers);
    if (elements.lineNumbersToggle) elements.lineNumbersToggle.setAttribute('aria-pressed', String(showLineNumbers));
    updateRuntimeButtons();
    updateMetrics();
  }

  function loadDraft() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        setStatus('Сохранённого черновика нет', true);
        return;
      }
      const draft = JSON.parse(raw);
      if (typeof draft.code !== 'string') throw new Error('invalid draft');
      elements.editor.value = draft.code;
      state.language = LANGUAGE_EXTENSIONS[draft.language] ? draft.language : 'javascript';
      state.indent = [2, 4, 8].includes(Number(draft.indent)) ? Number(draft.indent) : 4;
      state.wrap = Boolean(draft.wrap);
      state.fontSize = Math.min(22, Math.max(11, Number(draft.fontSize) || 14));
      state.theme = draft.theme === 'light' ? 'light' : 'dark';
      state.showLineNumbers = draft.showLineNumbers !== false;
      applySettings();
      renderSnippets();
      setStatus('Черновик загружен');
    } catch (error) {
      setStatus('Не удалось прочитать черновик', true);
    }
  }

  function newDocument() {
    const hasContent = Boolean(elements.editor.value.trim());
    if (hasContent && !window.confirm('Очистить редактор? Сохранённый черновик останется в браузере.')) return;
    clearTimeout(autoSaveTimer);
    if (hasContent) saveDraft(false);
    elements.editor.value = '';
    elements.diagnostics.hidden = true;
    closePreview();
    updateMetrics();
    elements.editor.focus();
  }

  function exportCode() {
    const extension = LANGUAGE_EXTENSIONS[state.language] || 'txt';
    const blob = new Blob([elements.editor.value], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `quasar-studio.${extension}`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus(`Файл quasar-studio.${extension} подготовлен`);
  }

  async function copyCode() {
    try {
      if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(elements.editor.value);
      else {
        const helper = document.createElement('textarea');
        helper.value = elements.editor.value;
        document.body.append(helper);
        helper.select();
        document.execCommand('copy');
        helper.remove();
      }
      setStatus('Код скопирован');
    } catch (error) {
      setStatus('Браузер не разрешил копирование', true);
    }
  }

  function showDiagnostics(messages) {
    elements.diagnostics.hidden = false;
    elements.diagnostics.textContent = messages.join('\n');
    setStatus(messages.length === 1 && messages[0] === 'Ошибок не найдено' ? 'Проверка завершена: ошибок не найдено' : `Найдено проблем: ${messages.length}`);
  }

  function convertLineEndings() {
    const value = elements.editor.value;
    elements.editor.value = value.includes('\r\n') ? value.replace(/\r\n/g, '\n') : value.replace(/\n/g, '\r\n');
    elements.editor.dispatchEvent(new Event('input', { bubbles: true }));
    setStatus(value.includes('\r\n') ? 'Переводы строк: LF' : 'Переводы строк: CRLF');
  }

  function extractFencedBlocks(value) {
    return Array.from(String(value || '').matchAll(/```[^\n]*\n([\s\S]*?)```/g)).map((match) => match[1].trim());
  }

  function applyBeforeAfterPatch(current, patch) {
    const lines = String(patch || '').split('\n');
    const beforeIndex = lines.findIndex((line) => /^\s*(Было|Was)\s*[:.]?\s*$/i.test(line));
    const afterIndex = lines.findIndex((line) => /^\s*(Стало|After)\s*[:.]?\s*$/i.test(line));
    if (beforeIndex < 0 || afterIndex <= beforeIndex) return { ok: false, error: 'Не найден блок «Было / Стало»' };
    const before = extractFencedBlocks(lines.slice(beforeIndex, afterIndex).join('\n'))[0] || lines.slice(beforeIndex + 1, afterIndex).join('\n').trim();
    const after = extractFencedBlocks(lines.slice(afterIndex + 1).join('\n'))[0] || lines.slice(afterIndex + 1).join('\n').trim();
    if (!before || !current.includes(before)) return { ok: false, error: 'Фрагмент «Было» не найден в текущем черновике' };
    return { ok: true, text: current.replace(before, after) };
  }

  function applyUnifiedDiff(current, patch) {
    const currentLines = current.split('\n');
    const patchLines = String(patch || '').split('\n');
    const result = [];
    let cursor = 0;
    let index = 0;
    let applied = 0;
    while (index < patchLines.length) {
      if (!/^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@/.test(patchLines[index])) {
        index += 1;
        continue;
      }
      const oldStartMatch = patchLines[index].match(/^@@ -(\d+)/);
      const oldStart = oldStartMatch ? Math.max(0, Number(oldStartMatch[1]) - 1) : cursor;
      index += 1;
      const hunk = [];
      while (index < patchLines.length && !patchLines[index].startsWith('@@')) {
        const line = patchLines[index];
        if (line.startsWith('---') || line.startsWith('+++') || line.startsWith('\\ No newline')) {
          index += 1;
          continue;
        }
        hunk.push(line);
        index += 1;
      }
      const oldLines = hunk.filter((line) => line.startsWith(' ') || line.startsWith('-')).map((line) => line.slice(1));
      const newLines = hunk.filter((line) => line.startsWith(' ') || line.startsWith('+')).map((line) => line.slice(1));
      let start = -1;
      for (let position = cursor; position <= currentLines.length - oldLines.length; position += 1) {
        if (oldLines.every((line, offset) => currentLines[position + offset] === line)) {
          start = position;
          break;
        }
      }
      if (start < 0 && oldStart <= currentLines.length - oldLines.length && oldLines.every((line, offset) => currentLines[oldStart + offset] === line)) start = oldStart;
      if (start < 0) return { ok: false, error: 'Контекст diff не найден в текущем черновике' };
      result.push(...currentLines.slice(cursor, start), ...newLines);
      cursor = start + oldLines.length;
      applied += 1;
    }
    if (!applied) return { ok: false, error: 'Diff не содержит изменений' };
    result.push(...currentLines.slice(cursor));
    return { ok: true, text: result.join('\n') };
  }

  function applySimplePatch(current, patch) {
    const lines = String(patch || '').split('\n');
    const oldLines = lines.filter((line) => line.startsWith('-') && !line.startsWith('---')).map((line) => line.slice(1));
    const newLines = lines.filter((line) => line.startsWith('+') && !line.startsWith('+++')).map((line) => line.slice(1));
    const before = oldLines.join('\n');
    if (!before || !current.includes(before)) return { ok: false, error: 'Исходный фрагмент не найден в текущем черновике' };
    return { ok: true, text: current.replace(before, newLines.join('\n')) };
  }

  function applyDiff(patch) {
    if (!elements.editor) return { ok: false, error: 'Code Studio не инициализирован' };
    const current = elements.editor.value;
    const source = String(patch || '');
    let result;
    if (/^@@/m.test(source)) result = applyUnifiedDiff(current, source);
    else if (/(Было|Was)\s*[:.]?/i.test(source) && /(Стало|After)\s*[:.]?/i.test(source)) result = applyBeforeAfterPatch(current, source);
    else result = applySimplePatch(current, source);
    if (!result.ok) return result;
    elements.editor.value = result.text;
    elements.editor.dispatchEvent(new Event('input', { bubbles: true }));
    saveDraft(false);
    return { ok: true };
  }

  function runCode() {
    if (!['javascript', 'typescript'].includes(state.language)) {
      setStatus('Локальный запуск доступен для JavaScript', true);
      return;
    }
    saveDraft(false);
    elements.modal.hidden = true;
    window.dispatchEvent(new CustomEvent('quasar:open-playground', { detail: { code: elements.editor.value } }));
  }

  function updateRuntimeButtons() {
    if (elements.pythonRun) elements.pythonRun.hidden = state.language !== 'python';
  }

  function benchmarkCode() {
    if (state.language !== 'javascript') {
      setStatus('Benchmark доступен для JavaScript', true);
      return;
    }
    const code = elements.editor.value;
    if (!code.trim()) {
      setStatus('Введите JavaScript для замера', true);
      return;
    }
    if (benchmarkWorker) {
      benchmarkWorker.terminate();
      benchmarkWorker = null;
    }
    elements.benchmarkOutput.hidden = false;
    elements.benchmarkOutput.textContent = 'Запуск в Web Worker…';
    const source = `
      self.onmessage = async (event) => {
        const { code, iterations } = event.data;
        const start = performance.now();
        try {
          for (let index = 0; index < iterations; index += 1) {
            const result = (0, eval)(code);
            if (result && typeof result.then === 'function') await result;
          }
          const end = performance.now();
          self.postMessage({ ok: true, totalMs: end - start, averageMs: (end - start) / iterations });
        } catch (error) {
          self.postMessage({ ok: false, error: String(error && error.message || error) });
        }
      };
    `;
    const blob = new Blob([source], { type: 'text/javascript' });
    const url = URL.createObjectURL(blob);
    let worker;
    try {
      worker = new Worker(url);
    } catch (error) {
      URL.revokeObjectURL(url);
      elements.benchmarkOutput.textContent = String(error && error.message || error);
      return;
    }
    benchmarkWorker = worker;
    const timeout = setTimeout(() => {
      worker.terminate();
      URL.revokeObjectURL(url);
      if (benchmarkWorker === worker) benchmarkWorker = null;
      elements.benchmarkOutput.textContent = 'Превышено 5 секунд: возможно бесконечный цикл.';
      setStatus('Benchmark остановлен по таймауту', true);
    }, 5000);
    worker.onmessage = (event) => {
      clearTimeout(timeout);
      worker.terminate();
      URL.revokeObjectURL(url);
      if (benchmarkWorker === worker) benchmarkWorker = null;
      const data = event.data || {};
      if (data.ok) {
        elements.benchmarkOutput.textContent = `Всего: ${Number(data.totalMs).toFixed(2)} мс\nВ среднем: ${Number(data.averageMs).toFixed(3)} мс / запуск`;
        setStatus('Benchmark завершён локально');
      } else {
        elements.benchmarkOutput.textContent = String(data.error || 'Ошибка выполнения');
        setStatus('Benchmark завершился с ошибкой', true);
      }
    };
    worker.onerror = (event) => {
      clearTimeout(timeout);
      worker.terminate();
      URL.revokeObjectURL(url);
      if (benchmarkWorker === worker) benchmarkWorker = null;
      elements.benchmarkOutput.textContent = String(event.message || 'Ошибка Web Worker');
      setStatus('Benchmark завершился с ошибкой', true);
    };
    worker.postMessage({ code, iterations: 50 });
  }

  function loadPyodide() {
    if (pyodidePromise) return pyodidePromise;
    pyodidePromise = (async () => {
      if (typeof window.loadPyodide !== 'function') {
        await new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = 'https://cdn.jsdelivr.net/pyodide@0.26.4/full/pyodide.js';
          script.onload = resolve;
          script.onerror = () => reject(new Error('Не удалось загрузить Pyodide с CDN'));
          document.head.append(script);
        });
      }
      return window.loadPyodide({ indexURL: 'https://cdn.jsdelivr.net/pyodide@0.26.4/full/' });
    })().catch((error) => {
      pyodidePromise = null;
      throw error;
    });
    return pyodidePromise;
  }

  async function runPython() {
    if (state.language !== 'python') {
      setStatus('Выберите язык Python', true);
      return;
    }
    elements.pythonOutput.hidden = false;
    elements.pythonOutput.textContent = 'Загрузка Pyodide…';
    try {
      const pyodide = await loadPyodide();
      elements.pythonOutput.textContent = 'Выполнение Python…';
      let output = '';
      const append = (text) => {
        output += `${text}\n`;
        elements.pythonOutput.textContent = output;
      };
      pyodide.setStdout({ batched: append });
      pyodide.setStderr({ batched: append });
      const result = await pyodide.runPythonAsync(elements.editor.value);
      if (result !== undefined) append(String(result));
      if (!output) append('Выполнение завершено без вывода');
      setStatus('Python выполнен локально в браузере');
    } catch (error) {
      elements.pythonOutput.textContent = String(error && error.message || error);
      setStatus('Ошибка Python', true);
    }
  }

  function pushToGitHub() {
    if (!elements.editor) return;
    window.dispatchEvent(new CustomEvent('quasar:github-push-studio', { detail: { code: elements.editor.value, language: state.language } }));
  }

  function closePreview() {
    if (!elements.previewFrame) return;
    elements.previewFrame.hidden = true;
    elements.previewFrame.srcdoc = '';
    elements.previewClose.hidden = true;
  }

  function previewCode() {
    if (!['html', 'css', 'javascript', 'typescript'].includes(state.language)) {
      setStatus('Предпросмотр доступен для HTML, CSS и JavaScript', true);
      return;
    }
    let documentHtml;
    if (state.language === 'html') documentHtml = elements.editor.value;
    if (state.language === 'css') documentHtml = `<!doctype html><html><head><meta charset="utf-8"><style>${elements.editor.value}</style></head><body><div class="cards"><div class="card">CSS preview</div><div class="card">Quasar</div></div></body></html>`;
    if (['javascript', 'typescript'].includes(state.language)) {
      const code = elements.editor.value.replace(/<\/script/gi, '<\\/script');
      documentHtml = `<!doctype html><html><body><pre id="output"></pre><script>try{${code}}catch(error){document.getElementById('output').textContent=String(error)}<\/script></body></html>`;
    }
    elements.previewFrame.hidden = false;
    elements.previewClose.hidden = false;
    elements.previewFrame.setAttribute('sandbox', 'allow-scripts');
    elements.previewFrame.srcdoc = documentHtml;
    setStatus('Предпросмотр открыт в изолированной области');
  }

  function selectedLineRange() {
    const editor = elements.editor;
    const value = editor.value;
    const startLine = value.slice(0, editor.selectionStart).split('\n').length - 1;
    let endLine = value.slice(0, editor.selectionEnd).split('\n').length - 1;
    if (editor.selectionEnd > editor.selectionStart && value[editor.selectionEnd - 1] === '\n') endLine -= 1;
    return { startLine, endLine: Math.max(startLine, endLine) };
  }

  function commitLineEdit(lines, startLine, endLine) {
    const editor = elements.editor;
    editor.value = lines.join('\n');
    const start = lines.slice(0, startLine).reduce((sum, line) => sum + line.length + 1, 0);
    const end = start + lines.slice(startLine, endLine + 1).join('\n').length;
    editor.setSelectionRange(start, end);
    editor.dispatchEvent(new Event('input', { bubbles: true }));
    editor.focus();
  }

  function duplicateSelection() {
    const editor = elements.editor;
    const lines = editor.value.split('\n');
    const { startLine, endLine } = selectedLineRange();
    const block = lines.slice(startLine, endLine + 1);
    lines.splice(endLine + 1, 0, ...block);
    commitLineEdit(lines, endLine + 1, endLine + block.length);
  }

  function moveSelection(direction) {
    const editor = elements.editor;
    const lines = editor.value.split('\n');
    const { startLine, endLine } = selectedLineRange();
    const block = lines.slice(startLine, endLine + 1);
    if (direction < 0 && startLine === 0) return;
    if (direction > 0 && endLine >= lines.length - 1) return;
    if (direction < 0) {
      const previous = lines[startLine - 1];
      lines.splice(startLine - 1, block.length + 1, ...block, previous);
      commitLineEdit(lines, startLine - 1, startLine + block.length - 2);
    } else {
      const next = lines[endLine + 1];
      lines.splice(startLine, block.length + 1, next, ...block);
      commitLineEdit(lines, startLine + 1, startLine + block.length);
    }
  }

  function toggleLineNumbers() {
    state.showLineNumbers = state.showLineNumbers === false;
    applySettings();
    scheduleAutoSave();
  }

  async function importCodeFile(event) {
    const input = event.target;
    const file = input.files && input.files[0];
    if (!file) return;
    try {
      if (file.size > 1024 * 1024) {
        setStatus('Файл слишком большой: максимум 1 МБ', true);
        return;
      }
      const code = await file.text();
      elements.editor.value = code;
      const extension = file.name.split('.').pop().toLowerCase();
      const language = Object.keys(LANGUAGE_EXTENSIONS).find((key) => LANGUAGE_EXTENSIONS[key] === extension);
      if (language) {
        state.language = language;
        elements.language.value = language;
      }
      elements.editor.dispatchEvent(new Event('input', { bubbles: true }));
      setStatus(`Импортирован ${file.name}`);
    } catch (error) {
      setStatus(`Не удалось импортировать файл: ${error.message}`, true);
    } finally {
      input.value = '';
    }
  }

  function handleEditorKeydown(event) {
    const modifier = event.ctrlKey || event.metaKey;
    const key = event.key;
    if (modifier && key.toLowerCase() === 's') {
      event.preventDefault(); event.stopPropagation(); saveDraft(); return;
    }
    if (modifier && key.toLowerCase() === 'f') {
      event.preventDefault(); event.stopPropagation(); elements.findPanel.hidden = false; elements.findInput.focus(); return;
    }
    if (modifier && key === '/') {
      event.preventDefault(); event.stopPropagation(); toggleComment(); return;
    }
    if (modifier && key === 'Enter') {
      event.preventDefault(); event.stopPropagation(); runCode(); return;
    }
    if (event.altKey && event.shiftKey && key.toLowerCase() === 'd') {
      event.preventDefault(); event.stopPropagation(); duplicateSelection(); return;
    }
    if (event.altKey && key === 'ArrowUp') {
      event.preventDefault(); event.stopPropagation(); moveSelection(-1); return;
    }
    if (event.altKey && key === 'ArrowDown') {
      event.preventDefault(); event.stopPropagation(); moveSelection(1); return;
    }
    if (key === 'Tab') {
      event.preventDefault(); event.stopPropagation(); indentSelection(event.shiftKey); return;
    }
    if (key === 'Enter' && !event.shiftKey) {
      event.preventDefault(); event.stopPropagation(); autoIndent(); return;
    }
    if (['(', '[', '{', ')', ']', '}', '"', "'", '`'].includes(key) && !modifier && !event.altKey) {
      if (autoClose(key)) { event.preventDefault(); event.stopPropagation(); }
    }
  }

  function bindEvents() {
    elements.editor.addEventListener('input', () => { updateMetrics(); scheduleAutoSave(); });
    elements.editor.addEventListener('scroll', () => { if (elements.lineNumbers) elements.lineNumbers.scrollTop = elements.editor.scrollTop; });
    ['click', 'keyup', 'select'].forEach((name) => elements.editor.addEventListener(name, updateMetrics));
    elements.editor.addEventListener('keydown', handleEditorKeydown);
    elements.language.addEventListener('change', () => { state.language = elements.language.value; updateRuntimeButtons(); updateMetrics(); renderSnippets(); scheduleAutoSave(); });
    elements.indent.addEventListener('change', () => { state.indent = Number(elements.indent.value) || 4; applySettings(); scheduleAutoSave(); });
    elements.format.addEventListener('click', () => {
      try { elements.editor.value = formatSource(elements.editor.value); elements.editor.dispatchEvent(new Event('input', { bubbles: true })); setStatus('Форматирование выполнено'); }
      catch (error) { setStatus(`Форматирование не выполнено: ${error.message}`, true); }
    });
    elements.minify.addEventListener('click', () => {
      try { elements.editor.value = minifySource(elements.editor.value); elements.editor.dispatchEvent(new Event('input', { bubbles: true })); setStatus('Минификация выполнена'); }
      catch (error) { setStatus(`Минификация не выполнена: ${error.message}`, true); }
    });
    elements.lint.addEventListener('click', () => showDiagnostics(lintSource(elements.editor.value)));
    elements.comment.addEventListener('click', toggleComment);
    elements.wrap.addEventListener('click', () => { state.wrap = !state.wrap; applySettings(); scheduleAutoSave(); });
    elements.fontDown.addEventListener('click', () => { state.fontSize = Math.max(11, state.fontSize - 1); applySettings(); scheduleAutoSave(); });
    elements.fontUp.addEventListener('click', () => { state.fontSize = Math.min(22, state.fontSize + 1); applySettings(); scheduleAutoSave(); });
    elements.theme.addEventListener('click', () => { state.theme = state.theme === 'dark' ? 'light' : 'dark'; applySettings(); scheduleAutoSave(); });
    elements.copy.addEventListener('click', copyCode);
    elements.export.addEventListener('click', exportCode);
    elements.run.addEventListener('click', runCode);
    elements.benchmark?.addEventListener('click', benchmarkCode);
    elements.github?.addEventListener('click', pushToGitHub);
    elements.pythonRun?.addEventListener('click', runPython);
    elements.preview.addEventListener('click', previewCode);
    elements.previewClose.addEventListener('click', closePreview);
    elements.new.addEventListener('click', newDocument);
    elements.save.addEventListener('click', () => saveDraft());
    elements.load.addEventListener('click', loadDraft);
    elements.lineEndings.addEventListener('click', convertLineEndings);
    elements.duplicate?.addEventListener('click', duplicateSelection);
    elements.moveUp?.addEventListener('click', () => moveSelection(-1));
    elements.moveDown?.addEventListener('click', () => moveSelection(1));
    elements.lineNumbersToggle?.addEventListener('click', toggleLineNumbers);
    elements.import?.addEventListener('click', () => elements.importFile?.click());
    elements.importFile?.addEventListener('change', importCodeFile);
    elements.shortcuts.addEventListener('click', () => { elements.shortcutsPanel.hidden = !elements.shortcutsPanel.hidden; });
    elements.autoSave.addEventListener('change', () => { state.autoSave = elements.autoSave.checked; if (state.autoSave) scheduleAutoSave(); });
    elements.snippetSearch.addEventListener('input', renderSnippets);
    elements.snippets.addEventListener('click', (event) => {
      const button = event.target.closest('[data-snippet-id]');
      if (!button) return;
      const item = SNIPPETS.find((entry) => entry.id === button.dataset.snippetId);
      if (item) replaceEditor(item.code);
    });
    elements.findNext.addEventListener('click', findNext);
    elements.replace.addEventListener('click', () => replaceFind(false));
    elements.replaceAll.addEventListener('click', () => replaceFind(true));
    elements.findClose.addEventListener('click', () => { elements.findPanel.hidden = true; elements.editor.focus(); });
    elements.findInput.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); findNext(); } });
    window.addEventListener('quasar:open-code-studio', openStudio);
  }

  function init() {
    if (initialized) return;
    elements = {
      modal: $('code-studio-modal'), editor: $('code-studio-editor'), editorShell: $('code-studio-editor-shell'), lineNumbers: $('code-studio-line-numbers'),
      language: $('code-studio-language'), indent: $('code-studio-indent'), format: $('code-studio-format'), minify: $('code-studio-minify'), lint: $('code-studio-lint'), comment: $('code-studio-comment'),
      wrap: $('code-studio-wrap'), fontDown: $('code-studio-font-down'), fontUp: $('code-studio-font-up'), theme: $('code-studio-theme'), copy: $('code-studio-copy'), export: $('code-studio-export'),
      run: $('code-studio-run'), benchmark: $('code-studio-benchmark'), github: $('code-studio-github'), pythonRun: $('code-studio-python-run'), preview: $('code-studio-preview'), previewFrame: $('code-studio-preview-frame'), previewClose: $('code-studio-preview-close'),
      diagnostics: $('code-studio-diagnostics'), benchmarkOutput: $('code-studio-benchmark-output'), pythonOutput: $('code-studio-python-output'), status: $('code-studio-status'), saveStatus: $('code-studio-save-status'),
      snippetSearch: $('code-studio-snippet-search'), snippets: $('code-studio-snippets'),
      findPanel: $('code-studio-find'), findInput: $('code-studio-find-input'), replaceInput: $('code-studio-replace-input'), findNext: $('code-studio-find-next'),
      replace: $('code-studio-replace'), replaceAll: $('code-studio-replace-all'), findClose: $('code-studio-find-close'),
      new: $('code-studio-new'), save: $('code-studio-save'), load: $('code-studio-load'), lineEndings: $('code-studio-line-endings'), shortcuts: $('code-studio-shortcuts'),
      shortcutsPanel: $('code-studio-shortcuts-panel'), autoSave: $('code-studio-autosave'),
      duplicate: $('code-studio-duplicate'), moveUp: $('code-studio-move-up'), moveDown: $('code-studio-move-down'),
      lineNumbersToggle: $('code-studio-line-numbers-toggle'), import: $('code-studio-import'), importFile: $('code-studio-import-file')
    };
    if (!elements.modal || !elements.editor) return;
    initialized = true;
    bindEvents();
    applySettings();
    renderSnippets();
  }

  function openStudio() {
    init();
    if (!elements.modal) return;
    elements.modal.hidden = false;
    setTimeout(() => elements.editor.focus(), 50);
  }

  function close() {
    clearTimeout(autoSaveTimer);
    closePreview();
  }

  window.QuasarCodeStudio = { open: openStudio, close, formatSource, minifySource, lintSource, commentSource, duplicateSelection, moveSelection, toggleLineNumbers, applyDiff, benchmarkCode, runPython, snippets: SNIPPETS };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

(() => {
  'use strict';

  const PROJECT_STORAGE_KEY = 'quasar_code_studio_pro_v1';
  const TEMPLATES_STORAGE_KEY = 'quasar_code_templates_pro_v1';
  const $ = (id) => document.getElementById(id);
  const asText = (value) => String(value ?? '');
  const LANGUAGE_BY_EXTENSION = { js: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript', py: 'python', html: 'html', htm: 'html', css: 'css', json: 'json', sql: 'sql', sh: 'bash', md: 'markdown', txt: 'markdown' };
  const LANGUAGE_EXTENSION = { javascript: 'js', typescript: 'ts', python: 'py', html: 'html', css: 'css', json: 'json', sql: 'sql', bash: 'sh', markdown: 'md' };
  const DEFAULT_FILES = [
    { id: 'index', name: 'index.html', language: 'html', content: '<!doctype html>\n<html lang="ru">\n<head>\n  <meta charset="UTF-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n  <title>Quasar Pro</title>\n  <link rel="stylesheet" href="style.css">\n</head>\n<body>\n  <main class="card">\n    <h1>Hello Pro</h1>\n    <p>Local multi-file project.</p>\n    <button id="hello" type="button">Run</button>\n  </main>\n  <script src="app.js"><\/script>\n</body>\n</html>' },
    { id: 'styles', name: 'style.css', language: 'css', content: '.card {\n  max-width: 520px;\n  margin: 48px auto;\n  padding: 28px;\n  border: 1px solid #293039;\n  border-radius: 20px;\n  background: #171a20;\n  color: #f3f4f6;\n  font-family: system-ui, sans-serif;\n}\n\nbutton {\n  padding: 10px 16px;\n  border: 0;\n  border-radius: 10px;\n  background: #f3f4f6;\n  color: #111827;\n  cursor: pointer;\n}' },
    { id: 'script', name: 'app.js', language: 'javascript', content: 'document.getElementById("hello")?.addEventListener("click", () => {\n  console.log("Hello from Code Studio Pro");\n});' }
  ];
  const template = (id, title, language, description, lines, name) => ({ id, title, language, description, code: lines.join('\n'), name: name || `${id}.${LANGUAGE_EXTENSION[language] || 'txt'}` });
  const DEFAULT_TEMPLATES = [
    template('react-card', 'React card component', 'javascript', 'Компонент с состоянием и доступной кнопкой.', [
      'function Card({ title, children }) {',
      '  const [open, setOpen] = React.useState(false);',
      '  return (',
      '    <section className="card">',
      '      <h2>{title}</h2>',
      '      <button onClick={() => setOpen(!open)} aria-expanded={open}>',
      '        {open ? "Скрыть" : "Показать"}',
      '      </button>',
      '      {open && <div>{children}</div>}',
      '    </section>',
      '  );',
      '}'
    ], 'Card.jsx'),
    template('rest-api', 'REST API route', 'javascript', 'Express-маршрут с обработкой ошибок.', [
      "app.get('/api/items', async (req, res) => {",
      '  try {',
      "    const items = await Item.find();",
      '    res.json(items);',
      '  } catch (error) {',
      '    res.status(500).json({ error: error.message });',
      '  }',
      '});'
    ], 'api.js'),
    template('css-dashboard', 'Responsive dashboard', 'css', 'Адаптивная сетка карточек без фреймворков.', [
      '.dashboard {',
      '  display: grid;',
      '  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));',
      '  gap: 16px;',
      '}',
      '.dashboard > * {',
      '  padding: 20px;',
      '  border-radius: 16px;',
      '}'
    ], 'dashboard.css'),
    template('python-fastapi', 'FastAPI endpoint', 'python', 'Python API с проверкой входных данных.', [
      'from fastapi import FastAPI',
      'from pydantic import BaseModel',
      '',
      'app = FastAPI()',
      '',
      'class Item(BaseModel):',
      '    name: str',
      '    price: float',
      '',
      '@app.post("/items")',
      'def create_item(item: Item):',
      '    return {"ok": True, "item": item}'
    ], 'main.py'),
    template('sql-report', 'SQL sales report', 'sql', 'Агрегированный отчёт по продажам.', [
      'SELECT',
      '  customer_id,',
      '  COUNT(*) AS orders,',
      '  SUM(total) AS revenue',
      'FROM orders',
      'WHERE created_at >= CURRENT_DATE - INTERVAL \'30 days\'',
      'GROUP BY customer_id',
      'ORDER BY revenue DESC;'
    ], 'report.sql'),
    template('regex-validator', 'Email and URL validator', 'javascript', 'Проверка строк с понятными примерами.', [
      'const email = /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/;',
      'const url = /^https?:\\/\\/[^\\s]+$/i;',
      '',
      'console.log(email.test("user@example.com"));',
      'console.log(url.test("https://example.com"));'
    ], 'validators.js')
  ];
  let elements = {};
  let initialized = false;
  let saveTimer = null;
  let previewTimer = null;
  let reviewBusy = false;
  let previewLogs = [];
  let state = createDefaultState();
  let customTemplates = [];

  function uid(prefix) {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function createDefaultState() {
    return {
      files: DEFAULT_FILES.map((file) => ({ ...file })),
      activeFileId: 'index',
      history: {},
      favorites: [],
      activeTab: 'editor',
      device: 'desktop'
    };
  }

  function languageFromName(name) {
    const extension = asText(name).split('.').pop()?.toLowerCase();
    return LANGUAGE_BY_EXTENSION[extension] || 'markdown';
  }

  function normalizeFile(file, index) {
    const name = asText(file && file.name || `file-${index + 1}.txt`).replace(/[\\/:*?"<>|]/g, '_');
    return {
      id: asText(file && file.id || uid('file')),
      name,
      language: asText(file && file.language || languageFromName(name)),
      content: asText(file && file.content).slice(0, 200000)
    };
  }

  function loadProject() {
    try {
      const saved = JSON.parse(localStorage.getItem(PROJECT_STORAGE_KEY) || 'null');
      if (saved && Array.isArray(saved.files) && saved.files.length) {
        state.files = saved.files.map(normalizeFile);
        state.activeFileId = state.files.some((file) => file.id === saved.activeFileId) ? saved.activeFileId : state.files[0].id;
        state.history = saved.history && typeof saved.history === 'object' ? saved.history : {};
        state.favorites = Array.isArray(saved.favorites) ? saved.favorites.map(asText) : [];
        state.device = ['desktop', 'tablet', 'mobile'].includes(saved.device) ? saved.device : 'desktop';
      }
    } catch (error) {}
  }

  function persistProject() {
    try {
      localStorage.setItem(PROJECT_STORAGE_KEY, JSON.stringify({
        files: state.files,
        activeFileId: state.activeFileId,
        history: state.history,
        favorites: state.favorites,
        device: state.device
      }));
    } catch (error) {}
  }

  function loadTemplates() {
    try {
      const saved = JSON.parse(localStorage.getItem(TEMPLATES_STORAGE_KEY) || '[]');
      if (Array.isArray(saved)) {
        customTemplates = saved.map((item, index) => ({
          id: asText(item.id || uid('template')),
          title: asText(item.title || `Template ${index + 1}`),
          language: asText(item.language || 'javascript'),
          description: asText(item.description || 'Local template'),
          code: asText(item.code).slice(0, 100000),
          name: asText(item.name || `template-${index + 1}.txt`)
        }));
      }
    } catch (error) {}
  }

  function persistTemplates() {
    try {
      localStorage.setItem(TEMPLATES_STORAGE_KEY, JSON.stringify(customTemplates));
    } catch (error) {}
  }

  function activeFile() {
    return state.files.find((file) => file.id === state.activeFileId) || state.files[0];
  }

  function syncEditor() {
    const file = activeFile();
    if (file && elements.editor) file.content = elements.editor.value;
  }

  function setStatus(message, error = false) {
    if (!elements.status) return;
    elements.status.textContent = message;
    elements.status.classList.toggle('error', error);
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.hidden = true;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function renderFileTree() {
    if (!elements.fileTree || !elements.fileTabs) return;
    elements.fileTree.replaceChildren();
    elements.fileTabs.replaceChildren();
    state.files.forEach((file) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `pro-file-item${file.id === state.activeFileId ? ' active' : ''}`;
      button.dataset.fileId = file.id;
      button.textContent = file.name;
      button.title = file.name;
      button.addEventListener('click', () => selectFile(file.id));
      elements.fileTree.append(button);
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = `pro-file-tab${file.id === state.activeFileId ? ' active' : ''}`;
      tab.dataset.fileId = file.id;
      tab.textContent = file.name;
      tab.addEventListener('click', () => selectFile(file.id));
      elements.fileTabs.append(tab);
    });
  }

  function renderEditor() {
    const file = activeFile();
    if (!file || !elements.editor) return;
    elements.editor.value = file.content;
    elements.fileName.value = file.name;
    elements.language.value = file.language;
    elements.diffPanel.hidden = true;
    setStatus(`${state.files.length} файлов · локальное автосохранение`);
  }

  function selectFile(id) {
    if (!state.files.some((file) => file.id === id)) return;
    syncEditor();
    state.activeFileId = id;
    persistProject();
    renderFileTree();
    renderEditor();
    renderHistory();
  }

  function schedulePersist() {
    syncEditor();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      persistProject();
      setStatus('Сохранено локально');
      if (state.activeTab === 'preview') schedulePreview();
    }, 250);
  }

  function newFile() {
    syncEditor();
    let index = state.files.length + 1;
    let name = `untitled-${index}.txt`;
    while (state.files.some((file) => file.name === name)) {
      index += 1;
      name = `untitled-${index}.txt`;
    }
    const file = { id: uid('file'), name, language: 'markdown', content: '' };
    state.files.push(file);
    state.activeFileId = file.id;
    persistProject();
    renderFileTree();
    renderEditor();
    renderHistory();
    elements.editor.focus();
  }

  function renameActiveFile() {
    const file = activeFile();
    if (!file) return;
    const name = asText(elements.fileName.value).trim().replace(/[\\/:*?"<>|]/g, '_');
    if (!name) {
      elements.fileName.value = file.name;
      return;
    }
    file.name = name;
    file.language = languageFromName(name);
    elements.language.value = file.language;
    persistProject();
    renderFileTree();
    setStatus('Имя файла обновлено');
  }

  function changeLanguage() {
    const file = activeFile();
    if (!file) return;
    file.language = elements.language.value;
    persistProject();
    setStatus(`Язык: ${file.language}`);
  }

  function saveVersion() {
    syncEditor();
    const file = activeFile();
    if (!file) return;
    if (!Array.isArray(state.history[file.id])) state.history[file.id] = [];
    state.history[file.id].push({ id: uid('version'), createdAt: Date.now(), name: file.name, content: file.content });
    state.history[file.id] = state.history[file.id].slice(-20);
    persistProject();
    renderHistory();
    setStatus('Локальная версия сохранена');
  }

  function renderHistory() {
    if (!elements.historyList) return;
    const file = activeFile();
    const versions = file && Array.isArray(state.history[file.id]) ? state.history[file.id] : [];
    elements.historyList.replaceChildren();
    if (!versions.length) {
      const empty = document.createElement('p');
      empty.className = 'pro-empty';
      empty.textContent = 'Пока нет версий';
      elements.historyList.append(empty);
      return;
    }
    versions.slice().reverse().forEach((version) => {
      const row = document.createElement('div');
      row.className = 'pro-history-item';
      const label = document.createElement('span');
      label.textContent = new Date(version.createdAt).toLocaleString();
      const diff = document.createElement('button');
      diff.type = 'button';
      diff.textContent = 'Diff';
      diff.addEventListener('click', () => showDiff(version));
      const restore = document.createElement('button');
      restore.type = 'button';
      restore.textContent = 'Restore';
      restore.addEventListener('click', () => {
        const current = activeFile();
        if (!current) return;
        current.content = version.content;
        current.name = version.name || current.name;
        persistProject();
        renderEditor();
        renderFileTree();
        setStatus('Версия восстановлена');
      });
      row.append(label, diff, restore);
      elements.historyList.append(row);
    });
  }

  function diffLines(beforeValue, afterValue) {
    const before = asText(beforeValue).split('\n');
    const after = asText(afterValue).split('\n');
    if (before.length > 160 || after.length > 160) return 'Diff доступен для файлов до 160 строк.';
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

  function showDiff(version) {
    const file = activeFile();
    if (!file) return;
    syncEditor();
    elements.diffOutput.textContent = diffLines(version.content, file.content);
    elements.diffPanel.hidden = false;
  }

  function searchProject() {
    const query = asText(elements.globalSearch.value).trim().toLocaleLowerCase();
    elements.searchResults.replaceChildren();
    elements.searchResults.hidden = false;
    if (!query) {
      setStatus('Введите поисковый запрос', true);
      return;
    }
    const matches = [];
    state.files.forEach((file) => {
      file.content.split('\n').forEach((line, index) => {
        if (line.toLocaleLowerCase().includes(query) && matches.length < 50) matches.push({ file, line: index + 1, text: line });
      });
    });
    if (!matches.length) {
      const empty = document.createElement('p');
      empty.className = 'pro-empty';
      empty.textContent = 'Ничего не найдено';
      elements.searchResults.append(empty);
      return;
    }
    matches.forEach((match) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'pro-search-result';
      button.textContent = `${match.file.name}:${match.line} · ${match.text.trim().slice(0, 140)}`;
      button.addEventListener('click', () => {
        selectFile(match.file.id);
        const lines = match.file.content.split('\n');
        const offset = lines.slice(0, match.line - 1).reduce((sum, line) => sum + line.length + 1, 0);
        elements.editor.focus();
        elements.editor.setSelectionRange(offset, offset + (lines[match.line - 1] || '').length);
      });
      elements.searchResults.append(button);
    });
    setStatus(`Найдено: ${matches.length}`);
  }

  function importDraft() {
    const source = $('code-studio-editor')?.value || '';
    if (!source.trim()) {
      setStatus('Черновик пуст', true);
      return;
    }
    const language = $('code-studio-language')?.value || 'javascript';
    const file = { id: uid('file'), name: `draft-${state.files.length + 1}.${LANGUAGE_EXTENSION[language] || 'txt'}`, language, content: source };
    state.files.push(file);
    state.activeFileId = file.id;
    persistProject();
    renderFileTree();
    renderEditor();
    renderHistory();
    setStatus('Черновик импортирован в проект');
  }

  function exportProject() {
    syncEditor();
    if (window.JSZip) {
      const zip = new window.JSZip();
      state.files.forEach((file) => zip.file(file.name, file.content));
      zip.generateAsync({ type: 'blob', compression: 'DEFLATE' }).then((blob) => {
        downloadBlob(blob, 'quasar-pro-project.zip');
        setStatus('Проект упакован локально');
      }).catch(() => setStatus('Не удалось собрать ZIP', true));
      return;
    }
    downloadBlob(new Blob([JSON.stringify({ files: state.files }, null, 2)], { type: 'application/json' }), 'quasar-pro-project.json');
    setStatus('Проект экспортирован в JSON');
  }

  const previewBridge = `
(() => {
  const send = (type, args) => parent.postMessage({ source: 'quasar-pro-preview', type, args }, '*');
  const format = (value) => {
    try { return typeof value === 'string' ? value : JSON.stringify(value); }
    catch (error) { return String(value); }
  };
  ['log', 'info', 'warn', 'error'].forEach((level) => {
    console[level] = (...args) => send(level, args.map(format));
  });
  window.addEventListener('error', (event) => send('error', [event.message || String(event.error || 'Error')]));
  window.addEventListener('unhandledrejection', (event) => send('error', [String(event.reason && event.reason.message || event.reason || 'Unhandled rejection')]));
})();
`;

  function buildStandaloneHtml() {
    const htmlFile = state.files.find((file) => file.language === 'html') || state.files[0];
    let html = htmlFile ? htmlFile.content : '<!doctype html><html><head><meta charset="UTF-8"></head><body></body></html>';
    const css = state.files.filter((file) => file.language === 'css').map((file) => file.content).join('\n');
    const js = state.files.filter((file) => ['javascript', 'typescript'].includes(file.language)).map((file) => file.content).join('\n');
    html = html.replace(/<link\b[^>]*\bhref=["'][^"']+\.css(?:\?[^"']*)?["'][^>]*>/gi, '');
    html = html.replace(/<script\b[^>]*\bsrc=["'][^"']+\.js(?:\?[^"']*)?["'][^>]*>\s*<\/script>/gi, '');
    const style = `<style>${css}</style>`;
    const safeJs = js.replace(/<\/script/gi, '<\\/script');
    const scripts = `<script>${previewBridge}<\/script><script>${safeJs}<\/script>`;
    if (/<\/head>/i.test(html)) html = html.replace(/<\/head>/i, `${style}</head>`);
    else html = `${style}${html}`;
    if (/<\/body>/i.test(html)) html = html.replace(/<\/body>/i, `${scripts}</body>`);
    else html += scripts;
    return html;
  }

  function renderPreviewLogs() {
    if (!elements.previewConsole) return;
    elements.previewConsole.textContent = previewLogs.map((entry) => `[${entry.type}] ${entry.args.join(' ')}`).join('\n');
  }

  function appendPreviewLog(type, args) {
    previewLogs.push({ type, args: Array.isArray(args) ? args.map(asText) : [asText(args)] });
    previewLogs = previewLogs.slice(-100);
    renderPreviewLogs();
  }

  function renderPreview() {
    if (!elements.previewFrame) return;
    syncEditor();
    previewLogs = [];
    renderPreviewLogs();
    elements.previewFrame.srcdoc = buildStandaloneHtml();
    appendPreviewLog('info', ['Preview updated']);
  }

  function schedulePreview() {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(renderPreview, 450);
  }

  function setDevice(device) {
    if (!['desktop', 'tablet', 'mobile'].includes(device)) return;
    state.device = device;
    elements.previewStage.dataset.device = device;
    elements.device.value = device;
    persistProject();
  }

  function downloadPreview() {
    downloadBlob(new Blob([buildStandaloneHtml()], { type: 'text/html;charset=utf-8' }), 'quasar-pro-preview.html');
    setStatus('Standalone HTML скачан');
  }

  function stopPreview() {
    clearTimeout(previewTimer);
    if (elements.previewFrame) elements.previewFrame.srcdoc = 'about:blank';
    appendPreviewLog('info', ['Preview stopped']);
  }

  function switchTab(tab) {
    if (!['editor', 'preview', 'review', 'templates'].includes(tab)) return;
    state.activeTab = tab;
    document.querySelectorAll('[data-pro-tab]').forEach((button) => {
      const active = button.dataset.proTab === tab;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('[data-pro-panel]').forEach((panel) => {
      panel.hidden = panel.dataset.proPanel !== tab;
    });
    if (tab === 'preview') renderPreview();
    if (tab === 'templates') renderTemplates();
  }

  const REVIEW_INSTRUCTIONS = {
    bugs: 'Найди баги и логические ошибки в коде. Верни конкретные места и исправления.',
    security: 'Проверь код на уязвимости, утечки секретов и небезопасные практики. Не выводи сами секреты.',
    performance: 'Проанализируй производительность и предложи оптимизации без изменения логики.',
    tests: 'Напиши юнит-тесты с граничными случаями для этого кода.',
    docs: 'Составь краткую документацию: назначение, API, пример использования и ограничения.',
    explain: 'Объясни код простым языком построчно или по логическим блокам.'
  };

  function setReviewBusy(busy) {
    reviewBusy = busy;
    document.querySelectorAll('[data-review]').forEach((button) => { button.disabled = busy; });
  }

  function runReview(type) {
    if (reviewBusy) return;
    const file = activeFile();
    if (!file || !file.content.trim()) {
      elements.reviewOutput.textContent = 'Сначала добавьте код в редактор.';
      return;
    }
    if (typeof window.QuasarCodeReview !== 'function') {
      elements.reviewOutput.textContent = 'ИИ review временно недоступен.';
      return;
    }
    syncEditor();
    const instruction = REVIEW_INSTRUCTIONS[type] || REVIEW_INSTRUCTIONS.explain;
    const fence = file.content.includes('```') ? '````' : '```';
    const prompt = `${instruction}\n\nФайл: ${file.name}\nЯзык: ${file.language}\n\n${fence}${file.language}\n${file.content}\n${fence}`;
    elements.reviewOutput.textContent = 'ИИ разбирает код…';
    setReviewBusy(true);
    Promise.resolve(window.QuasarCodeReview(prompt)).then((result) => {
      if (!result) {
        elements.reviewOutput.textContent = 'Не удалось получить ответ. Проверьте авторизацию, лимит или завершите текущую генерацию.';
        return;
      }
      const content = result.state && result.state.content || result.assistantMessage && result.assistantMessage.content || '';
      elements.reviewOutput.textContent = content || 'Ответ пуст.';
      if (result.error) elements.reviewOutput.textContent += `\n\nОшибка: ${result.error.message || result.error}`;
    }).catch((error) => {
      elements.reviewOutput.textContent = `Ошибка review: ${error && error.message || error}`;
    }).finally(() => setReviewBusy(false));
  }

  function allTemplates() {
    return DEFAULT_TEMPLATES.concat(customTemplates);
  }

  function renderTemplates() {
    if (!elements.templateList) return;
    const query = asText(elements.templateSearch.value).trim().toLocaleLowerCase();
    const templates = allTemplates().filter((item) => `${item.title} ${item.description} ${item.code}`.toLocaleLowerCase().includes(query));
    elements.templateList.replaceChildren();
    if (!templates.length) {
      const empty = document.createElement('p');
      empty.className = 'pro-empty';
      empty.textContent = 'Шаблоны не найдены';
      elements.templateList.append(empty);
      return;
    }
    templates.forEach((item) => {
      const card = document.createElement('article');
      card.className = 'pro-template-card';
      const title = document.createElement('h3');
      title.textContent = item.title;
      const meta = document.createElement('span');
      meta.className = 'pro-template-meta';
      meta.textContent = item.language;
      const description = document.createElement('p');
      description.textContent = item.description;
      const preview = document.createElement('pre');
      preview.textContent = item.code.slice(0, 220);
      const actions = document.createElement('div');
      actions.className = 'pro-template-actions';
      const insert = document.createElement('button');
      insert.type = 'button';
      insert.dataset.templateId = item.id;
      insert.textContent = 'Insert';
      insert.addEventListener('click', () => insertTemplate(item.id));
      const favorite = document.createElement('button');
      favorite.type = 'button';
      favorite.textContent = state.favorites.includes(item.id) ? '★ Favorite' : '☆ Favorite';
      favorite.addEventListener('click', () => toggleFavorite(item.id));
      const copy = document.createElement('button');
      copy.type = 'button';
      copy.textContent = 'Copy';
      copy.addEventListener('click', () => copyTemplate(item));
      actions.append(insert, favorite, copy);
      card.append(title, meta, description, preview, actions);
      elements.templateList.append(card);
    });
  }

  function insertTemplate(id) {
    const item = allTemplates().find((templateItem) => templateItem.id === id);
    if (!item) return;
    const file = activeFile();
    if (!file) return;
    file.name = item.name || `snippet-${item.id}.txt`;
    file.language = item.language;
    file.content = item.code;
    elements.language.value = file.language;
    persistProject();
    renderFileTree();
    renderEditor();
    switchTab('editor');
    setStatus(`Шаблон «${item.title}» вставлен`);
  }

  function toggleFavorite(id) {
    state.favorites = state.favorites.includes(id) ? state.favorites.filter((item) => item !== id) : state.favorites.concat(id);
    persistProject();
    renderTemplates();
  }

  function copyTemplate(item) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(item.code).then(() => setStatus('Код скопирован')).catch(() => setStatus('Не удалось скопировать', true));
      return;
    }
    setStatus('Копирование недоступно в этом браузере', true);
  }

  function exportTemplates() {
    const selected = allTemplates().filter((item) => !state.favorites.length || state.favorites.includes(item.id));
    downloadBlob(new Blob([JSON.stringify({ templates: selected }, null, 2)], { type: 'application/json' }), 'quasar-pro-templates.json');
    setStatus('Коллекция шаблонов экспортирована');
  }

  function importTemplates(file) {
    if (!file) return;
    file.text().then((text) => {
      const parsed = JSON.parse(text);
      const source = Array.isArray(parsed) ? parsed : parsed && Array.isArray(parsed.templates) ? parsed.templates : null;
      if (!source) throw new Error('FORMAT');
      const incoming = source.map((item, index) => ({
        id: asText(item.id || uid('template')),
        title: asText(item.title || `Template ${index + 1}`),
        language: asText(item.language || 'javascript'),
        description: asText(item.description || 'Imported template'),
        code: asText(item.code).slice(0, 100000),
        name: asText(item.name || `template-${index + 1}.txt`)
      }));
      incoming.forEach((item) => {
        const index = customTemplates.findIndex((templateItem) => templateItem.id === item.id);
        if (index >= 0) customTemplates[index] = item;
        else customTemplates.push(item);
      });
      persistTemplates();
      renderTemplates();
      setStatus(`Импортировано шаблонов: ${incoming.length}`);
    }).catch(() => setStatus('Некорректный JSON коллекции', true));
  }

  function createModal() {
    let modal = $('code-studio-pro-modal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'code-studio-pro-modal';
      modal.className = 'modal';
      modal.hidden = true;
      modal.innerHTML = `
        <div class="modal-backdrop" data-close-modal="code-studio-pro-modal"></div>
        <section class="modal-card code-studio-pro-card" role="dialog" aria-modal="true" aria-labelledby="code-studio-pro-title">
          <div class="modal-head">
            <div><span class="modal-eyebrow">Quasar · Local Pro</span><h2 id="code-studio-pro-title">🚀 Code Studio Pro</h2></div>
            <div class="pro-header-actions">
              <button class="secondary-button" id="pro-import-draft" type="button">Import draft</button>
              <button class="icon-button" type="button" data-close-modal="code-studio-pro-modal" aria-label="Закрыть">×</button>
            </div>
          </div>
          <p class="modal-subtitle">Мультифайловый проект, live preview, AI review и шаблоны. Всё хранится локально в браузере.</p>
          <div class="pro-tabs" role="tablist" aria-label="Code Studio Pro sections">
            <button type="button" role="tab" data-pro-tab="editor" aria-selected="true">Editor</button>
            <button type="button" role="tab" data-pro-tab="preview" aria-selected="false">Live Preview</button>
            <button type="button" role="tab" data-pro-tab="review" aria-selected="false">AI Review</button>
            <button type="button" role="tab" data-pro-tab="templates" aria-selected="false">Templates</button>
          </div>
          <div class="pro-workspace">
            <aside class="pro-sidebar">
              <div class="pro-sidebar-title"><span>Project files</span><button id="pro-new-file" type="button" aria-label="Новый файл">+</button></div>
              <div id="pro-file-tree" class="pro-file-tree"></div>
              <div class="pro-history-title">Local versions</div>
              <div id="pro-history-list" class="pro-history-list"></div>
            </aside>
            <main class="pro-main">
              <section data-pro-panel="editor">
                <div id="pro-file-tabs" class="pro-file-tabs"></div>
                <div class="pro-editor-toolbar">
                  <input id="pro-file-name" class="text-input" aria-label="File name">
                  <select id="pro-language" class="text-input" aria-label="Language">
                    <option value="javascript">JavaScript</option><option value="typescript">TypeScript</option><option value="python">Python</option><option value="html">HTML</option><option value="css">CSS</option><option value="json">JSON</option><option value="sql">SQL</option><option value="bash">Bash</option><option value="markdown">Markdown</option>
                  </select>
                  <button class="secondary-button" id="pro-save-version" type="button">Save version</button>
                  <button class="secondary-button" id="pro-export-project" type="button">Export project</button>
                </div>
                <div class="pro-search-row">
                  <input id="pro-global-search" class="text-input" type="search" placeholder="Search across project..." aria-label="Search across project">
                  <button class="secondary-button" id="pro-search" type="button">Search</button>
                </div>
                <div id="pro-search-results" class="pro-search-results" hidden></div>
                <textarea id="pro-editor" class="pro-editor" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="Project file editor" placeholder="Start typing code..."></textarea>
                <div id="pro-diff-panel" class="pro-diff-panel" hidden>
                  <strong>Diff with selected version</strong><pre id="pro-diff-output"></pre><button class="secondary-button" id="pro-diff-close" type="button">Close diff</button>
                </div>
                <div id="pro-status" class="pro-status" aria-live="polite"></div>
              </section>
              <section data-pro-panel="preview" hidden>
                <div class="pro-preview-toolbar">
                  <select id="pro-device" class="text-input" aria-label="Preview device"><option value="desktop">Desktop</option><option value="tablet">Tablet</option><option value="mobile">Mobile</option></select>
                  <button class="secondary-button" id="pro-preview-refresh" type="button">Refresh</button>
                  <button class="secondary-button" id="pro-preview-clear" type="button">Clear console</button>
                  <button class="secondary-button" id="pro-preview-download" type="button">Download HTML</button>
                  <button class="secondary-button" id="pro-preview-stop" type="button">Stop</button>
                </div>
                <div id="pro-preview-stage" class="pro-preview-stage" data-device="desktop"><iframe id="pro-preview-frame" title="Live code preview" sandbox="allow-scripts" referrerpolicy="no-referrer"></iframe></div>
                <pre id="pro-preview-console" class="pro-preview-console" aria-live="polite"></pre>
              </section>
              <section data-pro-panel="review" hidden>
                <div class="pro-review-toolbar">
                  <button type="button" data-review="bugs">Баги</button><button type="button" data-review="security">Безопасность</button><button type="button" data-review="performance">Производительность</button><button type="button" data-review="tests">Тесты</button><button type="button" data-review="docs">Документация</button><button type="button" data-review="explain">Объяснить</button>
                </div>
                <p class="pro-review-hint">Разбор выполняется через существующий ИИ-чат и биллинг. Код не сохраняется на сервере как файл.</p>
                <pre id="pro-review-output" class="pro-review-output" aria-live="polite">Выберите тип разбора.</pre>
              </section>
              <section data-pro-panel="templates" hidden>
                <div class="pro-template-toolbar">
                  <input id="pro-template-search" class="text-input" type="search" placeholder="Search templates..." aria-label="Search templates">
                  <button class="secondary-button" id="pro-template-export" type="button">Export collection</button>
                  <button class="secondary-button" id="pro-template-import" type="button">Import collection</button>
                  <input id="pro-template-file" type="file" accept=".json,application/json" hidden>
                </div>
                <div id="pro-template-list" class="pro-template-list"></div>
              </section>
            </main>
          </div>
        </section>`;
      document.body.append(modal);
    }
    elements = {
      modal,
      fileTree: $('pro-file-tree'), fileTabs: $('pro-file-tabs'), historyList: $('pro-history-list'),
      editor: $('pro-editor'), fileName: $('pro-file-name'), language: $('pro-language'), status: $('pro-status'),
      globalSearch: $('pro-global-search'), searchResults: $('pro-search-results'), diffPanel: $('pro-diff-panel'), diffOutput: $('pro-diff-output'),
      previewFrame: $('pro-preview-frame'), previewStage: $('pro-preview-stage'), previewConsole: $('pro-preview-console'), device: $('pro-device'),
      reviewOutput: $('pro-review-output'), templateList: $('pro-template-list'), templateSearch: $('pro-template-search'), templateFile: $('pro-template-file')
    };
  }

  function injectProButton() {
    const header = document.querySelector('#code-studio-modal .modal-head');
    if (!header || header.querySelector('.pro-open-button')) return;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'secondary-button pro-open-button';
    button.textContent = 'Open Pro';
    button.addEventListener('click', open);
    const close = header.querySelector('[data-close-modal]');
    header.insertBefore(button, close || null);
  }

  function bindEvents() {
    document.querySelectorAll('[data-pro-tab]').forEach((button) => button.addEventListener('click', () => switchTab(button.dataset.proTab)));
    $('pro-new-file')?.addEventListener('click', newFile);
    elements.fileName.addEventListener('change', renameActiveFile);
    elements.language.addEventListener('change', changeLanguage);
    elements.editor.addEventListener('input', schedulePersist);
    $('pro-save-version')?.addEventListener('click', saveVersion);
    $('pro-export-project')?.addEventListener('click', exportProject);
    $('pro-import-draft')?.addEventListener('click', importDraft);
    $('pro-search')?.addEventListener('click', searchProject);
    elements.globalSearch.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); searchProject(); } });
    $('pro-diff-close')?.addEventListener('click', () => { elements.diffPanel.hidden = true; });
    elements.device.addEventListener('change', () => setDevice(elements.device.value));
    $('pro-preview-refresh')?.addEventListener('click', renderPreview);
    $('pro-preview-clear')?.addEventListener('click', () => { previewLogs = []; renderPreviewLogs(); });
    $('pro-preview-download')?.addEventListener('click', downloadPreview);
    $('pro-preview-stop')?.addEventListener('click', stopPreview);
    document.querySelectorAll('[data-review]').forEach((button) => button.addEventListener('click', () => runReview(button.dataset.review)));
    elements.templateSearch.addEventListener('input', renderTemplates);
    $('pro-template-export')?.addEventListener('click', exportTemplates);
    $('pro-template-import')?.addEventListener('click', () => elements.templateFile.click());
    elements.templateFile.addEventListener('change', () => importTemplates(elements.templateFile.files[0]));
    window.addEventListener('message', (event) => {
      if (event.source !== elements.previewFrame.contentWindow || !event.data || event.data.source !== 'quasar-pro-preview') return;
      appendPreviewLog(event.data.type || 'log', event.data.args || []);
    });
    window.addEventListener('quasar:open-code-studio-pro', open);
  }

  function init() {
    if (initialized) return;
    createModal();
    if (!elements.modal || !elements.editor) return;
    initialized = true;
    loadProject();
    loadTemplates();
    bindEvents();
    elements.device.value = state.device;
    elements.previewStage.dataset.device = state.device;
    renderFileTree();
    renderEditor();
    renderHistory();
    renderTemplates();
    switchTab(state.activeTab || 'editor');
    injectProButton();
  }

  function open() {
    init();
    if (!elements.modal) return;
    elements.modal.hidden = false;
    switchTab(state.activeTab || 'editor');
    setTimeout(() => elements.editor.focus(), 50);
  }

  function close() {
    clearTimeout(saveTimer);
    clearTimeout(previewTimer);
    if (elements.previewFrame) elements.previewFrame.srcdoc = 'about:blank';
  }

  window.QuasarCodeStudioPro = { open, close, buildStandaloneHtml, diffLines };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();