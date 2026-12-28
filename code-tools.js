(() => {
  'use strict';

  const LOCAL_PROJECT_CONTEXT_MARKER = '[QUASAR_LOCAL_PROJECT_CONTEXT]';
  const MAX_PROJECT_FILES = 120;
  const MAX_PROJECT_FILE_BYTES = 1024 * 1024;
  const MAX_PROJECT_ARCHIVE_BYTES = 50 * 1024 * 1024;
  const JUNK_PROJECT_DIRECTORIES = new Set(['node_modules', '.git', 'dist', 'build', '.venv', '__pycache__', '.hg', '.svn']);
  const BINARY_PROJECT_EXTENSIONS = new Set([
    'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'ico', 'bmp', 'tif', 'tiff', 'avif',
    'woff', 'woff2', 'ttf', 'otf', 'eot', 'mp3', 'mp4', 'webm', 'ogg', 'wav', 'pdf',
    'zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz', 'exe', 'dll', 'so', 'dylib', 'bin',
    'class', 'jar', 'pyc', 'pyo', 'map'
  ]);
  const SECRET_PROJECT_FILES = new Set(['.env', '.env.local', '.env.production', 'id_rsa', 'id_dsa', 'id_ecdsa', 'id_ed25519', 'credentials.json', 'secrets.json']);

  function previewErrorHook(context) {
    if (window.__quasarPreviewErrorHookActive) return;
    window.__quasarPreviewErrorHookActive = true;
    const normalize = (value) => {
      if (value && typeof value === 'object') {
        if (typeof value.stack === 'string' && value.stack) return value.stack;
        if (typeof value.message === 'string' && value.message) return value.message;
        try {
          return JSON.stringify(value);
        } catch (error) {}
      }
      return String(value == null ? '' : value);
    };
    const report = (value, kind, details) => {
      try {
        const message = normalize(value).slice(0, 4000);
        if (!message) return;
        parent.postMessage({
          source: 'quasar-preview-error',
          messageId: String(context.messageId || ''),
          runId: Number(context.runId) || 0,
          error: { message, kind: String(kind || 'error'), ...(details || {}) }
        }, '*');
      } catch (error) {}
    };
    const originalError = console.error.bind(console);
    console.error = (...args) => {
      report(args.map(normalize).join(' '), 'console.error');
      originalError(...args);
    };
    window.onerror = (message, source, lineno, colno, error) => {
      report(error || message, 'window.onerror', {
        source: String(source || ''),
        line: Number(lineno) || 0,
        column: Number(colno) || 0
      });
      return false;
    };
    window.addEventListener('unhandledrejection', (event) => {
      report(event.reason, 'unhandledrejection');
    });
  }

  function injectPreviewErrorHook(documentHtml, context) {
    const source = String(documentHtml || '');
    if (!source) return '';
    const doc = new DOMParser().parseFromString(source, 'text/html');
    if (!doc.head) {
      const head = doc.createElement('head');
      doc.documentElement.prepend(head);
    }
    const script = doc.createElement('script');
    const safeContext = { messageId: String(context && context.messageId || ''), runId: Number(context && context.runId) || 0 };
    script.textContent = `(${previewErrorHook.toString()})(${JSON.stringify(safeContext)});`;
    doc.head.prepend(script);
    return `<!doctype html>\n${doc.documentElement.outerHTML}`;
  }

  function normalizeProjectPath(value) {
    return String(value || '')
      .replace(/\\/g, '/')
      .replace(/^\.\//, '')
      .replace(/^\/+/, '')
      .replace(/\/{2,}/g, '/');
  }

  function isIgnoredProjectPath(value) {
    const path = normalizeProjectPath(value);
    if (!path || path.split('/').some((part) => part === '..')) return true;
    const parts = path.split('/').filter(Boolean);
    if (parts.some((part) => JUNK_PROJECT_DIRECTORIES.has(part.toLowerCase()))) return true;
    const baseName = parts[parts.length - 1] || '';
    const lowerName = baseName.toLowerCase();
    if (SECRET_PROJECT_FILES.has(lowerName) || lowerName.startsWith('.env.')) return true;
    const extension = lowerName.includes('.') ? lowerName.split('.').pop() : '';
    return BINARY_PROJECT_EXTENSIONS.has(extension);
  }

  function isBinaryProjectBytes(bytes) {
    if (!bytes || !bytes.length) return true;
    const length = Math.min(bytes.length, 8192);
    let suspicious = 0;
    for (let index = 0; index < length; index += 1) {
      const value = bytes[index];
      if (value === 0) return true;
      if (value < 7 || (value > 13 && value < 32)) suspicious += 1;
    }
    return suspicious / length > 0.05;
  }

  function readFileBuffer(file) {
    if (file && typeof file.arrayBuffer === 'function') return file.arrayBuffer();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('FILE_READ_FAILED'));
      reader.readAsArrayBuffer(file);
    });
  }

  async function readProjectArchive(file, JSZip) {
    if (!JSZip || typeof JSZip.loadAsync !== 'function') throw new Error('JSZIP_UNAVAILABLE');
    if (!file) throw new Error('FILE_REQUIRED');
    if (Number(file.size) > MAX_PROJECT_ARCHIVE_BYTES) throw new Error('ARCHIVE_TOO_LARGE');
    const zip = await JSZip.loadAsync(await readFileBuffer(file));
    const entries = Object.values(zip.files || {}).filter((entry) => entry && !entry.dir);
    const files = [];
    let skipped = 0;
    for (const entry of entries) {
      if (files.length >= MAX_PROJECT_FILES) {
        skipped += 1;
        continue;
      }
      const name = normalizeProjectPath(entry.name);
      if (isIgnoredProjectPath(name)) {
        skipped += 1;
        continue;
      }
      const declaredSize = Number(entry._data && entry._data.uncompressedSize) || 0;
      if (declaredSize > MAX_PROJECT_FILE_BYTES) {
        skipped += 1;
        continue;
      }
      let bytes;
      try {
        bytes = await entry.async('uint8array');
      } catch (error) {
        skipped += 1;
        continue;
      }
      if (bytes.length > MAX_PROJECT_FILE_BYTES || isBinaryProjectBytes(bytes)) {
        skipped += 1;
        continue;
      }
      const text = new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '');
      if (!text.trim()) {
        skipped += 1;
        continue;
      }
      files.push({ name, text });
    }
    files.sort((left, right) => left.name.localeCompare(right.name));
    const tree = files.map((file) => file.name).join('\n');
    const context = [
      `${LOCAL_PROJECT_CONTEXT_MARKER}\nЛокальный текстовый контекст проекта. Не сохраняй файлы на сервере.`,
      `Дерево файлов:\n${tree}`,
      ...files.map((file) => `--- ${file.name} ---\n${file.text}`)
    ].join('\n\n');
    return { files, tree, context, skipped };
  }

  function sanitizeProjectFileName(value, fallback = 'file.txt') {
    const parts = normalizeProjectPath(value).split('/').filter((part) => part && part !== '.' && part !== '..');
    const name = parts.join('/').slice(0, 180);
    return name || fallback;
  }

  function defaultProjectFileName(language, index) {
    const normalized = String(language || 'code').toLowerCase();
    const names = {
      html: 'index.html', htm: 'index.html', xml: 'index.xml', svg: 'index.svg',
      css: 'style.css', js: 'script.js', javascript: 'script.js', jsx: 'app.jsx',
      ts: 'main.ts', typescript: 'main.ts', tsx: 'app.tsx', python: 'main.py', py: 'main.py',
      json: 'data.json', bash: 'main.sh', shell: 'main.sh', sql: 'query.sql',
      yaml: 'config.yaml', yml: 'config.yml', md: 'README.md', markdown: 'README.md'
    };
    const base = names[normalized] || `snippet-${index + 1}.txt`;
    if (index === 0) return base;
    const dot = base.lastIndexOf('.');
    return dot > 0 ? `${base.slice(0, dot)}-${index + 1}${base.slice(dot)}` : `${base}-${index + 1}`;
  }

  window.QuasarCodeTools = Object.freeze({
    LOCAL_PROJECT_CONTEXT_MARKER,
    MAX_PROJECT_FILES,
    MAX_PROJECT_FILE_BYTES,
    MAX_PROJECT_ARCHIVE_BYTES,
    previewErrorHook,
    injectPreviewErrorHook,
    normalizeProjectPath,
    isIgnoredProjectPath,
    isBinaryProjectBytes,
    readProjectArchive,
    sanitizeProjectFileName,
    defaultProjectFileName
  });
})();
