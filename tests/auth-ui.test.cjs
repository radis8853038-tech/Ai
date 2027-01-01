const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const appSource = fs.readFileSync('app.js', 'utf8');
const workerSource = fs.readFileSync('worker.js', 'utf8');
const swSource = fs.readFileSync('sw.js', 'utf8');
const indexSource = fs.readFileSync('index.html', 'utf8');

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

function element() {
  return {
    hidden: false,
    textContent: '',
    readOnly: false,
    setAttribute() {}
  };
}

function loadAuthRenderer() {
  const classes = {};
  const refs = {
    appShell: { classList: { toggle: (name, force) => { classes[name] = force; } } },
    topbarAuthActions: element(),
    welcomeAuthGate: element(),
    messageInput: element(),
    profileName: element(),
    profileAvatar: element(),
    profileEmail: element(),
    authButtonLabel: element(),
    authButton: element(),
    profileAuthLogin: element(),
    profileAuthRegister: element(),
    profileLogout: element(),
    freeStarterOffer: element()
  };
  const context = {
    refs,
    authStateReady: false,
    getAuthSession: () => null,
    formatDisplayName: (value) => value,
    t: (value) => value
  };
  vm.createContext(context);
  vm.runInContext(`${extractFunction(appSource, 'renderAuthState')}\nthis.renderAuthState = renderAuthState;`, context);
  return { context, refs, classes };
}

test('auth actions stay hidden while the session is unresolved', () => {
  const { context, refs, classes } = loadAuthRenderer();
  context.renderAuthState();
  assert.equal(refs.topbarAuthActions.hidden, true);
  assert.equal(refs.welcomeAuthGate.hidden, true);
  assert.equal(refs.profileAuthLogin.hidden, true);
  assert.equal(refs.profileAuthRegister.hidden, true);
  assert.equal(refs.authButtonLabel.textContent, 'Профиль');
  assert.equal(classes['auth-required'], false);
});

test('auth actions appear only after the logged-out state is known', () => {
  const { context, refs, classes } = loadAuthRenderer();
  context.authStateReady = true;
  context.renderAuthState();
  assert.equal(refs.topbarAuthActions.hidden, false);
  assert.equal(refs.welcomeAuthGate.hidden, false);
  assert.equal(refs.authButtonLabel.textContent, 'Войти');
  assert.equal(classes['auth-required'], true);
});

test('authenticated state hides login and registration actions', () => {
  const { context, refs } = loadAuthRenderer();
  context.authStateReady = true;
  context.getAuthSession = () => ({ email: 'user@example.com', name: 'User' });
  context.renderAuthState();
  assert.equal(refs.topbarAuthActions.hidden, true);
  assert.equal(refs.welcomeAuthGate.hidden, true);
  assert.equal(refs.profileLogout.hidden, false);
  assert.equal(refs.authButtonLabel.textContent, 'Профиль и выход');
});

test('service worker registration and cache use the new version', () => {
  assert.match(appSource, /serviceWorker\.register\('\/sw\.js\?v=47'/);
  assert.match(swSource, /quasar-shell-v47/);
  assert.match(indexSource, /app\.js\?v=164/);
  assert.ok(!workerSource.includes('without fluff, greetings or signatures'));
});
