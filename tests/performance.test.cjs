const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const appSource = fs.readFileSync('app.js', 'utf8');
const indexSource = fs.readFileSync('index.html', 'utf8');
const swSource = fs.readFileSync('sw.js', 'utf8');
const lazyLoadSource = fs.readFileSync('public/js/lazy-load.js', 'utf8');
const engineSource = fs.readFileSync('public/js/studio-engine.js', 'utf8');
const codeStudioSource = fs.readFileSync('code-studio.js', 'utf8');

function extractFunction(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `Missing function ${name}`);
  const paramsEnd = source.indexOf(')', start);
  const brace = source.indexOf('{', paramsEnd);
  let depth = 0;
  for (let index = brace; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1;
    if (source[index] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, index + 1);
    }
  }
  throw new Error(`Unclosed function ${name}`);
}

test('heavy optional libraries load on demand with versioned local assets', () => {
  assert.doesNotMatch(indexSource, /<script[^>]+jszip\.min\.js/);
  assert.doesNotMatch(indexSource, /<script[^>]+mermaid\.min\.js/);
  assert.ok(indexSource.indexOf('public/js/lazy-load.js?v=1') < indexSource.indexOf('app.js?v=163'));
  assert.match(indexSource, /app\.js\?v=163/);
  assert.match(indexSource, /studio-engine\.js\?v=4/);
  assert.match(indexSource, /code-studio\.js\?v=6/);
  assert.match(appSource, /QuasarLazyLoad\.load\('jszip'\)/);
  assert.match(appSource, /QuasarLazyLoad\.load\('mermaid'\)/);
  assert.match(codeStudioSource, /QuasarLazyLoad\.load\('jszip'\)/);
  assert.match(swSource, /\/public\/js\/lazy-load\.js/);
});

test('lazy loader reuses pending requests and loaded globals', async () => {
  const scripts = [];
  const context = {
    window: {},
    document: {
      createElement: () => ({ dataset: {}, remove() {} }),
      head: { append: (script) => scripts.push(script) }
    },
    Promise,
    Map,
    Object,
    Error
  };
  vm.createContext(context);
  vm.runInContext(lazyLoadSource, context);
  const first = context.window.QuasarLazyLoad.load('jszip');
  const second = context.window.QuasarLazyLoad.load('jszip');
  assert.equal(first, second);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(scripts.length, 1);
  context.window.JSZip = function JSZip() {};
  scripts[0].onload();
  assert.equal(await first, context.window.JSZip);
  assert.equal(await context.window.QuasarLazyLoad.load('jszip'), context.window.JSZip);
  assert.equal(scripts.length, 1);
});

test('lazy loader removes an unusable script and tries the fallback CDN', async () => {
  const scripts = [];
  const context = {
    window: {},
    document: {
      createElement: () => ({
        dataset: {},
        removed: false,
        remove() { this.removed = true; }
      }),
      head: { append: (script) => scripts.push(script) }
    },
    Promise,
    Map,
    Object,
    Error
  };
  vm.createContext(context);
  vm.runInContext(lazyLoadSource, context);
  const loading = context.window.QuasarLazyLoad.load('jszip');
  assert.equal(scripts.length, 1);
  scripts[0].onload();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(scripts.length, 2);
  assert.equal(scripts[0].removed, true);
  context.window.JSZip = function JSZip() {};
  scripts[1].onload();
  assert.equal(await loading, context.window.JSZip);
});

test('service worker uses exact versioned asset keys and network-first HTML', () => {
  const context = {};
  vm.createContext(context);
  vm.runInContext(`${extractFunction(swSource, 'assetCacheKey')}\nthis.assetCacheKey = assetCacheKey;`, context);
  assert.equal(context.assetCacheKey({ pathname: '/app.js', search: '?v=163' }), '/app.js?v=163');
  assert.match(swSource, /quasar-shell-v46/);
  assert.match(swSource, /HTML_PATHS\.has\(url\.pathname\)/);
  assert.match(swSource, /staleWhileRevalidate\(request, url, event\)/);
  assert.match(appSource, /serviceWorker\.register\('\/sw\.js\?v=46'/);
});

test('studio rendering batches DOM work and drag updates only the moved card', () => {
  assert.match(engineSource, /list\.replaceChildren\(fragment\)/);
  assert.match(engineSource, /world\.replaceChildren\(fragment\)/);
  assert.match(engineSource, /wires\.replaceChildren\(fragment\)/);
  assert.match(engineSource, /const canvasRect = canvas\.getBoundingClientRect\(\);/);
  const dragStart = engineSource.indexOf('function startDrag(');
  const dragEnd = engineSource.indexOf('function portPosition(', dragStart);
  const dragSource = engineSource.slice(dragStart, dragEnd);
  assert.doesNotMatch(dragSource, /renderWorld\(\);\s*scheduleWires\(\)/);
  assert.match(dragSource, /card\.style\.left/);
  assert.match(engineSource, /scheduleBlockOptionsRender\(\)/);
});
