const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const appSource = fs.readFileSync('app.js', 'utf8');
const workerSource = fs.readFileSync('worker.js', 'utf8');

function extractFunction(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `Missing function ${name}`);
  const paramsEnd = source.indexOf(')', start);
  assert.notEqual(paramsEnd, -1, `Missing parameters for ${name}`);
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

function loadWorkerPromptBuilder() {
  const context = {
    SERVER_SYSTEM_PROMPT_RU: 'BASE_RU',
    SERVER_SYSTEM_PROMPT_CODER_RU: 'BASE_CODER_RU',
    SERVER_SYSTEM_PROMPT_EN: 'BASE_EN',
    SERVER_SYSTEM_PROMPT_CODER_EN: 'BASE_CODER_EN',
    RESPONSE_STYLE_INSTRUCTIONS: {
      concise: { ru: 'CONCISE_RU', en: 'CONCISE_EN' },
      detailed: { ru: 'DETAILED_RU', en: 'DETAILED_EN' }
    },
    CHAT_TITLE_INSTRUCTION_RU: 'TITLE_RU',
    CHAT_TITLE_INSTRUCTION_EN: 'TITLE_EN',
    MAX_CUSTOM_PROMPT_CHARACTERS: 5000
  };
  vm.createContext(context);
  vm.runInContext(`${extractFunction(workerSource, 'buildServerSystemPrompt')}\nthis.buildServerSystemPrompt = buildServerSystemPrompt;`, context);
  return context;
}

function loadAppPromptFunctions() {
  const context = {
    appSettings: {
      customPromptEnabled: true,
      customPrompt: '  Мой системный промпт  ',
      personality: 'standard',
      responseStyle: 'balanced',
      answerLength: 'balanced',
      creativity: 'balanced',
      autoStructure: false
    },
    getPlan: () => ({ customPromptLimit: 1000 }),
    PERSONALITY_PRESETS: { standard: { instruction: null } },
    MODEL_CONFIG: {
      v1: { systemPrompt: 'BASE_RU', systemPromptEn: 'BASE_EN' },
      coder: { systemPrompt: 'BASE_CODER_RU', systemPromptEn: 'BASE_CODER_EN' }
    },
    RESPONSE_STYLE_PRESETS: { balanced: { instruction: null } },
    currentLanguage: 'ru',
    selectedModel: 'v1'
  };
  vm.createContext(context);
  vm.runInContext([
    extractFunction(appSource, 'getCustomPrompt'),
    extractFunction(appSource, 'getCustomSettingsInstruction'),
    extractFunction(appSource, 'getSystemPrompt'),
    'this.getCustomPrompt = getCustomPrompt;',
    'this.getCustomSettingsInstruction = getCustomSettingsInstruction;',
    'this.getSystemPrompt = getSystemPrompt;'
  ].join('\n'), context);
  return context;
}

test('custom prompt replaces the base system prompt in the Worker', () => {
  const context = loadWorkerPromptBuilder();
  const result = context.buildServerSystemPrompt({ language: 'ru', customPrompt: '  Мой системный промпт  ' });
  assert.equal(result, 'Мой системный промпт');
  assert.ok(!result.includes('BASE_RU'));
});

test('custom prompt keeps style and title blocks without duplicating the base prompt', () => {
  const context = loadWorkerPromptBuilder();
  const result = context.buildServerSystemPrompt({
    language: 'ru',
    customPrompt: 'Мой системный промпт',
    responseStyle: 'concise',
    titleInstruction: true
  });
  assert.equal(result, 'Мой системный промпт\n\nCONCISE_RU\n\nTITLE_RU');
});

test('empty custom prompt falls back to the built-in prompt', () => {
  const context = loadWorkerPromptBuilder();
  assert.equal(context.buildServerSystemPrompt({ language: 'ru', customPrompt: '   ' }), 'BASE_RU');
  assert.equal(context.buildServerSystemPrompt({ language: 'ru', coder: true }), 'BASE_CODER_RU');
});

test('frontend uses custom prompt once and removes it from dynamic settings', () => {
  const context = loadAppPromptFunctions();
  assert.equal(context.getCustomPrompt(), 'Мой системный промпт');
  assert.equal(context.getSystemPrompt({ model: 'v1', language: 'ru' }), 'Мой системный промпт');
  assert.equal(context.getCustomSettingsInstruction('ru', 'simple'), '');
  context.appSettings.customPromptEnabled = false;
  assert.equal(context.getCustomPrompt(), '');
  assert.equal(context.getSystemPrompt({ model: 'v1', language: 'ru' }), 'BASE_RU');
});

test('removed phrase is absent from both base prompt languages', () => {
  assert.ok(!appSource.includes('без воды, приветствий и подписей'));
  assert.ok(!appSource.includes('without fluff, greetings or signatures'));
  assert.ok(!workerSource.includes('без воды, приветствий и подписей'));
  assert.ok(!workerSource.includes('without fluff, greetings or signatures'));
});
