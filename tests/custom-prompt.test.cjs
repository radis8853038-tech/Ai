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
    DETAILED_RESPONSE_RULE_RU: 'DETAILED_RU',
    DETAILED_RESPONSE_RULE_EN: 'DETAILED_EN',
    RESPONSE_STYLE_INSTRUCTIONS: {
      concise: { ru: 'CONCISE_RU', en: 'CONCISE_EN' },
      detailed: { ru: 'DETAILED_STYLE_RU', en: 'DETAILED_STYLE_EN' }
    },
    CHAT_TITLE_INSTRUCTION_RU: 'TITLE_RU',
    CHAT_TITLE_INSTRUCTION_EN: 'TITLE_EN'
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
    DETAILED_RESPONSE_RULE_RU: 'DETAILED_RU',
    DETAILED_RESPONSE_RULE_EN: 'DETAILED_EN',
    currentLanguage: 'ru',
    selectedModel: 'v1'
  };
  vm.createContext(context);
  vm.runInContext([
    extractFunction(appSource, 'getCustomSettingsInstruction'),
    extractFunction(appSource, 'getSystemPrompt'),
    'this.getCustomSettingsInstruction = getCustomSettingsInstruction;',
    'this.getSystemPrompt = getSystemPrompt;'
  ].join('\n'), context);
  return context;
}

test('Worker sends the Quasar base prompt with the detailed rule', () => {
  const context = loadWorkerPromptBuilder();
  assert.equal(context.buildServerSystemPrompt({ language: 'ru' }), 'BASE_RU\n\nDETAILED_RU');
  assert.equal(context.buildServerSystemPrompt({ language: 'ru', coder: true }), 'BASE_CODER_RU\n\nDETAILED_RU');
});

test('detailed rule follows the response style and precedes the title block', () => {
  const context = loadWorkerPromptBuilder();
  const result = context.buildServerSystemPrompt({
    language: 'ru',
    responseStyle: 'concise',
    titleInstruction: true
  });
  assert.equal(result, 'BASE_RU\n\nCONCISE_RU\n\nDETAILED_RU\n\nTITLE_RU');
});

test('frontend sends the custom prompt in dynamic context in addition to the base prompt', () => {
  const context = loadAppPromptFunctions();
  assert.equal(context.getCustomSettingsInstruction('ru', 'simple'), '\n\nМой системный промпт');
  assert.equal(context.getSystemPrompt({ model: 'v1', language: 'ru' }), 'BASE_RU\n\nDETAILED_RU');
  context.appSettings.customPromptEnabled = false;
  assert.equal(context.getCustomSettingsInstruction('ru', 'simple'), '');
  assert.equal(context.getSystemPrompt({ model: 'v1', language: 'ru' }), 'BASE_RU\n\nDETAILED_RU');
});

test('removed phrase and contradictory concise base wording are absent', () => {
  for (const source of [appSource, workerSource]) {
    assert.ok(!source.includes('без воды, приветствий и подписей'));
    assert.ok(!source.includes('without fluff, greetings or signatures'));
    assert.ok(!source.includes('Коротко, по делу, на языке пользователя'));
    assert.ok(!source.includes("Be concise and to the point, in the user's language"));
  }
});

test('detailed minimum of 50 words is present in both prompt implementations', () => {
  assert.match(appSource, /Отвечай очень подробно, минимум 50 слов/);
  assert.match(appSource, /Answer in very detailed form, at least 50 words/);
  assert.match(workerSource, /Отвечай очень подробно, минимум 50 слов/);
  assert.match(workerSource, /Answer in very detailed form, at least 50 words/);
});
