'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const dns = require('node:dns');
const http = require('node:http');
const https = require('node:https');
const express = require('express');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const nodemailer = require('nodemailer');
const {
  WORKFLOW_MODELS,
  WORKFLOW_LIMITS,
  WorkflowError,
  normalizeWorkflowGraph,
  runWorkflow,
  workflowImages
} = require('./workflows');

const PORT = Number.parseInt(process.env.PORT || '3000', 10);
const HOST = process.env.HOST || '127.0.0.1';
const GATEWAY_API_KEY = String(process.env.GATEWAY_API_KEY || '').trim();
const DEFAULT_DB_PATH = '/var/lib/myquasar-data/quasar.db';
const DATA_DIR = process.env.QUASAR_DATA_DIR || path.dirname(DEFAULT_DB_PATH);
const DB_PATH = path.resolve(process.env.QUASAR_DB_PATH || (DATA_DIR === path.dirname(DEFAULT_DB_PATH)
  ? DEFAULT_DB_PATH
  : path.join(DATA_DIR, 'quasar.db')));
const WEB_ROOT = path.resolve(process.env.WEB_ROOT || '/var/www/myquasar.ru');
if (DB_PATH === WEB_ROOT || DB_PATH.startsWith(`${WEB_ROOT}/`)) {
  throw new Error('Database path must be outside the web root');
}
const OFFER_VERSION = process.env.OFFER_VERSION || 'v1.0';
const POLICY_VERSION = process.env.POLICY_VERSION || 'v1.0';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const EMAIL_CODE_TTL_MS = 10 * 60 * 1000;
const EMAIL_CODE_RESEND_MS = 60 * 1000;
const EMAIL_CODE_MAX_ATTEMPTS = 5;
const EMAIL_CODE_CLEANUP_MS = 24 * 60 * 60 * 1000;
const EMAIL_AUTH_ENABLED = !['0', 'false', 'no', 'off'].includes(String(process.env.EMAIL_AUTH_ENABLED || 'true').trim().toLowerCase());
const AGENT_STUDIO_ENABLED = ['1', 'true', 'yes', 'on'].includes(String(process.env.AGENT_STUDIO_ENABLED || 'false').trim().toLowerCase());
const UPLOAD_WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const UPLOAD_MONTH_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_CHATS_PER_SYNC = 500;
const MAX_CHAT_JSON_BYTES = 10 * 1024 * 1024;
const USAGE_KEYS = ['general', 'coder', 'think', 'uploads'];
const ALLOWED_EMAIL_DOMAINS = [
  'yandex.ru', 'ya.ru', 'yandex.by', 'yandex.kz', 'yandex.ua', 'yandex.com',
  'mail.ru', 'bk.ru', 'inbox.ru', 'list.ru', 'internet.ru', 'vk.com',
  'rambler.ru', 'lenta.ru', 'autorambler.ru', 'myrambler.ru', 'ro.ru', 'ukr.net',
  'gmail.com', 'googlemail.com', 'icloud.com', 'me.com', 'mac.com',
  'outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'yahoo.com',
  'proton.me', 'protonmail.com', 'tuta.com', 'tutanota.com', 'gmx.com', 'gmx.de'
];
const ALLOWED_EMAIL_DOMAIN_SET = new Set(ALLOWED_EMAIL_DOMAINS);
const GMAIL_EMAIL_DOMAINS = new Set(['gmail.com', 'googlemail.com']);
const YANDEX_EMAIL_DOMAINS = new Set(['yandex.ru', 'ya.ru', 'yandex.by', 'yandex.kz', 'yandex.ua', 'yandex.com']);
const ICLOUD_EMAIL_DOMAINS = new Set(['icloud.com', 'me.com', 'mac.com']);
const READER_TIMEOUT_MS = 10000;
const READER_MAX_REDIRECTS = 5;
const READER_MAX_HTML_BYTES = 5242880;
const READER_MAX_URL_LENGTH = 2048;
const READER_MIN_TEXT_CHARACTERS = 80;
const READER_RATE_WINDOW_MS = 60000;
const READER_RATE_MAX_REQUESTS = 10;
const READER_MAX_TOKENS = 8000;
const READER_COMPRESSION_RATIO = 4;
const READER_MAX_CHARACTERS = Math.floor(READER_MAX_TOKENS * 3.2);
const READER_BUDGET_CHARACTERS = { free: 6000, day: 12000, pro: 16000 };
const FREE_TOKEN_POOL_INITIAL = 200000;
const FREE_TOKEN_POOL_LOW_THRESHOLD = 30000;
const FREE_IMAGE_TOKEN_COST = 1500;
const FREE_TOKEN_FALLBACK_CHARACTERS_PER_TOKEN = 3.5;
const WORKFLOW_WORKER_URL = String(process.env.WORKFLOW_WORKER_URL || 'https://myquasar.ru/v1/chat/completions').trim();
const WORKFLOW_MAX_GRAPH_BYTES = 1024 * 1024;
const EMAIL_EXISTS_MESSAGE = 'Аккаунт с этой почтой уже зарегистрирован. Пожалуйста, войдите в свой аккаунт.';
const readerRequestLog = new Map();
const PLANS = {
  free: {
    id: 'free',
    name: 'Free',
    label: 'Free',
    durationMs: null,
    dailyReset: false,
    limits: { general: 100, coder: 15, think: 8, uploads: 20 }
  },
  day: {
    id: 'day',
    name: 'Day',
    label: 'Доступ на 48 часов',
    durationMs: 48 * 60 * 60 * 1000,
    dailyReset: false,
    limits: { general: 60, coder: 15, think: 10, uploads: 40 }
  },
  pro: {
    id: 'pro',
    name: 'Quasar Pro',
    label: 'Quasar Pro',
    durationMs: 30 * 24 * 60 * 60 * 1000,
    dailyReset: true,
    limits: { general: 40, coder: 12, think: 7, uploads: 50 }
  }
};

fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    plan TEXT NOT NULL DEFAULT 'free',
    subscription_expires_at INTEGER,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    consent_date TEXT NOT NULL,
    consent_ip TEXT NOT NULL,
    consent_offer_version TEXT NOT NULL,
    consent_user_agent TEXT NOT NULL DEFAULT '',
    consent_type TEXT NOT NULL DEFAULT 'registration',
    consent_text TEXT NOT NULL DEFAULT '',
    normalized_email TEXT,
    device_hash TEXT,
    registration_ip TEXT,
    registration_ip_subnet TEXT,
    free_limit_blocked INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    plan TEXT NOT NULL,
    amount TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    paid_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_payments_user_created ON payments(user_id, created_at);
  CREATE TABLE IF NOT EXISTS consent_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    guest_id TEXT,
    consent_date TEXT NOT NULL,
    consent_ip TEXT NOT NULL,
    consent_user_agent TEXT NOT NULL DEFAULT '',
    consent_type TEXT NOT NULL DEFAULT 'registration',
    consent_offer_version TEXT NOT NULL,
    policy_version TEXT NOT NULL DEFAULT '',
    consent_text TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    UNIQUE(user_id, consent_date, consent_offer_version, consent_type)
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
  CREATE TABLE IF NOT EXISTS usage (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    plan TEXT NOT NULL DEFAULT 'free',
    general INTEGER NOT NULL DEFAULT 0,
    coder INTEGER NOT NULL DEFAULT 0,
    think INTEGER NOT NULL DEFAULT 0,
    uploads INTEGER NOT NULL DEFAULT 0,
    usage_date TEXT NOT NULL,
    reset_at INTEGER
  );
  CREATE TABLE IF NOT EXISTS chats (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    id TEXT NOT NULL,
    payload TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, id)
  );
  CREATE INDEX IF NOT EXISTS idx_chats_user_updated ON chats(user_id, updated_at);
  CREATE TABLE IF NOT EXISTS memory (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    id TEXT NOT NULL,
    category TEXT NOT NULL,
    value TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    deleted_at INTEGER,
    PRIMARY KEY (user_id, id)
  );
  CREATE INDEX IF NOT EXISTS idx_memory_user_updated ON memory(user_id, updated_at);
  CREATE TABLE IF NOT EXISTS upload_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    event_key TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_upload_events_user_created ON upload_events(user_id, created_at);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_upload_events_user_key ON upload_events(user_id, event_key);
  CREATE TABLE IF NOT EXISTS email_codes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL,
    normalized_email TEXT NOT NULL,
    purpose TEXT NOT NULL CHECK(purpose IN ('register', 'login')),
    code_hash TEXT NOT NULL,
    payload_json TEXT NOT NULL DEFAULT '{}',
    attempts INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    last_sent_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_email_codes_lookup ON email_codes(normalized_email, purpose, expires_at);
  CREATE TABLE IF NOT EXISTS email_send_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    normalized_email TEXT NOT NULL,
    purpose TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_email_send_log_lookup ON email_send_log(normalized_email, created_at);
`);

db.exec(`
  CREATE TABLE IF NOT EXISTS subscriptions_and_limits (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    plan TEXT NOT NULL DEFAULT 'free',
    plan_label TEXT NOT NULL DEFAULT 'Free',
    subscription_expires_at INTEGER,
    general_limit INTEGER NOT NULL,
    coder_limit INTEGER NOT NULL,
    think_limit INTEGER NOT NULL,
    photo_limit INTEGER NOT NULL,
    general_used INTEGER NOT NULL DEFAULT 0,
    coder_used INTEGER NOT NULL DEFAULT 0,
    think_used INTEGER NOT NULL DEFAULT 0,
    photo_used INTEGER NOT NULL DEFAULT 0,
    general_remaining INTEGER NOT NULL,
    coder_remaining INTEGER NOT NULL,
    think_remaining INTEGER NOT NULL,
    photo_remaining INTEGER NOT NULL,
    free_token_pool INTEGER NOT NULL DEFAULT 200000,
    usage_date TEXT NOT NULL,
    reset_at INTEGER,
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS messages (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    chat_id TEXT NOT NULL,
    id TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    role TEXT NOT NULL,
    content TEXT NOT NULL DEFAULT '',
    payload TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, chat_id, id),
    FOREIGN KEY (user_id, chat_id) REFERENCES chats(user_id, id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_messages_user_chat_position ON messages(user_id, chat_id, position);
  CREATE TABLE IF NOT EXISTS user_memory (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    id TEXT NOT NULL,
    category TEXT NOT NULL,
    value TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    deleted_at INTEGER,
    PRIMARY KEY (user_id, id)
  );
  CREATE INDEX IF NOT EXISTS idx_user_memory_user_updated ON user_memory(user_id, updated_at);
  CREATE TABLE IF NOT EXISTS user_settings (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    settings_json TEXT NOT NULL DEFAULT '{}',
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS user_workspace (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    projects_json TEXT NOT NULL DEFAULT '[]',
    scratchpad_json TEXT NOT NULL DEFAULT '[]',
    drafts_json TEXT NOT NULL DEFAULT '{}',
    reminders_json TEXT NOT NULL DEFAULT '[]',
    preferences_json TEXT NOT NULL DEFAULT '{}',
    updated_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS agent_workflows (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    graph_json TEXT NOT NULL,
    is_published INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_agent_workflows_user_updated ON agent_workflows(user_id, updated_at);
`);

const userColumns = new Set(db.prepare('PRAGMA table_info(users)').all().map((column) => column.name));
const addUserColumn = (name, definition) => {
  if (!userColumns.has(name)) db.exec(`ALTER TABLE users ADD COLUMN ${name} ${definition}`);
};
addUserColumn('consent_user_agent', "TEXT NOT NULL DEFAULT ''");
addUserColumn('consent_type', "TEXT NOT NULL DEFAULT 'registration'");
addUserColumn('consent_text', "TEXT NOT NULL DEFAULT ''");
addUserColumn('last_login_at', 'INTEGER');
addUserColumn('is_banned', 'INTEGER NOT NULL DEFAULT 0');
addUserColumn('normalized_email', 'TEXT');
addUserColumn('device_hash', 'TEXT');
addUserColumn('registration_ip', 'TEXT');
addUserColumn('registration_ip_subnet', 'TEXT');
addUserColumn('free_limit_blocked', 'INTEGER NOT NULL DEFAULT 0');

const normalizedEmailRows = db.prepare('SELECT id, email, normalized_email, lower(email) AS email_key FROM users ORDER BY id').all();
const emailKeepers = new Map();
const normalizedKeepers = new Map();
const duplicateUsers = [];
const normalizedEmailUpdates = [];
normalizedEmailRows.forEach((row) => {
  const candidate = normalizeEmail(row.email) || `legacy_${row.id}`;
  const emailKey = String(row.email_key || '').toLowerCase();
  const storedNormalized = row.normalized_email ? String(row.normalized_email).toLowerCase() : '';
  const normalizedKeys = [...new Set([candidate, storedNormalized].filter(Boolean))];
  const normalizedKeeper = normalizedKeys.map((key) => normalizedKeepers.get(key)).find(Boolean);
  const keeperId = emailKeepers.get(emailKey) || normalizedKeeper;
  if (keeperId) {
    duplicateUsers.push({ id: row.id, keeperId });
    return;
  }
  emailKeepers.set(emailKey, row.id);
  normalizedKeys.forEach((key) => normalizedKeepers.set(key, row.id));
  if (row.normalized_email !== candidate) normalizedEmailUpdates.push({ id: row.id, candidate });
});
const userIndexNames = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'users'").all().map((row) => row.name));
const emailUniquenessMigrationNeeded = duplicateUsers.length > 0
  || normalizedEmailUpdates.length > 0
  || !userIndexNames.has('idx_users_email_unique')
  || !userIndexNames.has('idx_users_normalized_email_unique')
  || userIndexNames.has('idx_users_normalized_email');
if (emailUniquenessMigrationNeeded) {
  db.transaction(() => {
    db.exec(`
      DROP INDEX IF EXISTS idx_users_normalized_email;
      DROP INDEX IF EXISTS idx_users_normalized_email_unique;
    `);
    duplicateUsers.forEach(({ id, keeperId }) => {
      db.prepare('UPDATE payments SET user_id = ? WHERE user_id = ?').run(keeperId, id);
      db.prepare('DELETE FROM users WHERE id = ?').run(id);
    });
    normalizedEmailUpdates.forEach((update) => {
      db.prepare('UPDATE users SET normalized_email = ? WHERE id = ?').run(update.candidate, update.id);
    });
    db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_unique ON users(lower(email));
      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_normalized_email_unique ON users(normalized_email);
    `);
  })();
}
for (const row of db.prepare('SELECT id, consent_ip, registration_ip FROM users').all()) {
  if (row.registration_ip || !row.consent_ip || row.consent_ip === 'unknown') continue;
  const registrationIp = normalizeRegistrationIp(row.consent_ip);
  db.prepare('UPDATE users SET registration_ip = ?, registration_ip_subnet = ? WHERE id = ?')
    .run(registrationIp, getRegistrationIpSubnet(registrationIp), row.id);
}
db.exec(`
  CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_unique ON users(lower(email));
  CREATE UNIQUE INDEX IF NOT EXISTS idx_users_normalized_email_unique ON users(normalized_email);
  CREATE INDEX IF NOT EXISTS idx_users_device_hash ON users(device_hash);
  CREATE INDEX IF NOT EXISTS idx_users_registration_ip ON users(registration_ip);
  CREATE INDEX IF NOT EXISTS idx_users_registration_ip_subnet ON users(registration_ip_subnet);
  CREATE INDEX IF NOT EXISTS idx_users_created_at ON users(created_at);
`);

const addColumn = (table, name, definition) => {
  const columns = new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((column) => column.name));
  if (!columns.has(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition}`);
};
addColumn('chats', 'title', "TEXT NOT NULL DEFAULT ''");
addColumn('chats', 'title_manual', 'INTEGER NOT NULL DEFAULT 0');
addColumn('chats', 'pinned', 'INTEGER NOT NULL DEFAULT 0');
addColumn('chats', 'favorite', 'INTEGER NOT NULL DEFAULT 0');
addColumn('chats', 'project_id', 'TEXT');
addColumn('chats', 'mode', "TEXT NOT NULL DEFAULT 'quick'");
addColumn('chats', 'selected_model', "TEXT NOT NULL DEFAULT 'v1'");

const subscriptionLimitColumns = new Set(db.prepare('PRAGMA table_info(subscriptions_and_limits)').all().map((column) => column.name));
const freeTokenPoolMigrationNeeded = !subscriptionLimitColumns.has('free_token_pool');
addColumn('subscriptions_and_limits', 'free_token_pool', 'INTEGER NOT NULL DEFAULT 200000');
if (freeTokenPoolMigrationNeeded) {
  db.prepare("UPDATE subscriptions_and_limits SET free_token_pool = ? WHERE plan = 'free'").run(FREE_TOKEN_POOL_INITIAL);
  db.prepare(`
    UPDATE subscriptions_and_limits SET free_token_pool = 0
    WHERE plan = 'free' AND user_id IN (SELECT id FROM users WHERE free_limit_blocked = 1)
  `).run();
}

const consentColumns = db.prepare('PRAGMA table_info(consent_logs)').all();
const consentColumnNames = new Set(consentColumns.map((column) => column.name));
const consentUserId = consentColumns.find((column) => column.name === 'user_id');
if (!consentColumnNames.has('guest_id') || !consentColumnNames.has('policy_version') || (consentUserId && consentUserId.notnull)) {
  const legacyColumns = new Set(consentColumnNames);
  const value = (name, fallback) => legacyColumns.has(name) ? name : fallback;
  const migrateConsentLogs = db.transaction(() => {
    db.exec('ALTER TABLE consent_logs RENAME TO consent_logs_legacy');
    db.exec(`
      CREATE TABLE consent_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
        guest_id TEXT,
        consent_date TEXT NOT NULL,
        consent_ip TEXT NOT NULL,
        consent_user_agent TEXT NOT NULL DEFAULT '',
        consent_type TEXT NOT NULL DEFAULT 'registration',
        consent_offer_version TEXT NOT NULL,
        policy_version TEXT NOT NULL DEFAULT '',
        consent_text TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        UNIQUE(user_id, consent_date, consent_offer_version, consent_type)
      )
    `);
    db.exec(`
      INSERT OR IGNORE INTO consent_logs (
        user_id, guest_id, consent_date, consent_ip, consent_user_agent, consent_type,
        consent_offer_version, policy_version, consent_text, created_at
      )
      SELECT user_id, NULL, consent_date, consent_ip, ${value('consent_user_agent', "''")},
             ${value('consent_type', "'registration'")}, consent_offer_version, ${value('policy_version', "''")},
             ${value('consent_text', "''")}, created_at
      FROM consent_logs_legacy
    `);
    db.exec('DROP TABLE consent_logs_legacy');
  });
  db.pragma('foreign_keys = OFF');
  try {
    migrateConsentLogs();
  } finally {
    db.pragma('foreign_keys = ON');
  }
}
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_consent_guest_unique ON consent_logs(guest_id, consent_date, consent_offer_version, consent_type) WHERE guest_id IS NOT NULL');

db.prepare(`
  INSERT OR IGNORE INTO consent_logs (
    user_id, consent_date, consent_ip, consent_user_agent, consent_type,
    consent_offer_version, consent_text, created_at
  )
  SELECT id, consent_date, consent_ip, consent_user_agent, consent_type,
         consent_offer_version, consent_text, created_at
  FROM users
`).run();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? 1 : false);
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: false, limit: '15mb' }));

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function httpError(status, code, message) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

function sendEmailExists(res) {
  return res.status(409).json({ error: EMAIL_EXISTS_MESSAGE });
}

function isUniqueConstraintError(error) {
  return String(error && error.code || '').includes('SQLITE_CONSTRAINT_UNIQUE')
    || String(error && error.message || '').includes('UNIQUE constraint failed');
}

function isPrivateReaderIp(address) {
  const value = String(address || '').toLowerCase().split('%')[0];
  if (value.includes(':')) {
    if (value === '::' || value === '::1' || value.startsWith('::ffff:')) return true;
    const firstHextet = Number.parseInt(value.split(':')[0] || '0', 16);
    return !(firstHextet >= 0x2000 && firstHextet <= 0x3fff);
  }
  const parts = value.split('.');
  if (parts.length !== 4 || !parts.every((part) => /^\d{1,3}$/.test(part))) return true;
  const numbers = parts.map(Number);
  if (numbers.some((part) => part > 255)) return true;
  const [a, b, c] = numbers;
  return a === 0 || a === 10 || a === 127 || a >= 224
    || (a === 100 && b >= 64 && b <= 127)
    || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168)
    || (a === 192 && b === 0 && (c === 0 || c === 2))
    || (a === 192 && b === 88 && c === 99)
    || (a === 198 && (b === 18 || b === 19))
    || (a === 198 && b === 51 && c === 100)
    || (a === 203 && b === 0 && c === 113);
}

function isPrivateReaderHostname(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal') || host.endsWith('.lan') || host.endsWith('.home') || host.endsWith('.corp')) return true;
  if (host.includes(':') || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return isPrivateReaderIp(host);
  return false;
}

function parseReaderUrl(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > READER_MAX_URL_LENGTH) {
    throw httpError(400, 'INVALID_READER_URL', 'Некорректная ссылка.');
  }
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    throw httpError(400, 'INVALID_READER_URL', 'Некорректная ссылка.');
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw httpError(400, 'INVALID_READER_URL', 'Поддерживаются только публичные HTTP(S) ссылки.');
  }
  if (url.port && !['80', '443'].includes(url.port)) {
    throw httpError(403, 'UNSUPPORTED_READER_PORT', 'Нестандартные порты недоступны.');
  }
  if (isPrivateReaderHostname(url.hostname)) {
    throw httpError(403, 'PRIVATE_SITE_ADDRESS', 'Локальные и приватные адреса недоступны.');
  }
  return url;
}

function decodeReaderEntities(value) {
  const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return String(value || '').replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (match, entity) => {
    const normalized = entity.toLowerCase();
    try {
      if (normalized.startsWith('#x')) return String.fromCodePoint(Number.parseInt(normalized.slice(2), 16));
      if (normalized.startsWith('#')) return String.fromCodePoint(Number.parseInt(normalized.slice(1), 10));
      return entities[normalized] ?? match;
    } catch {
      return match;
    }
  });
}

function cleanReaderHtml(html) {
  return decodeReaderEntities(String(html || '')
    .replace(/<(script|style|noscript|svg|nav|footer|header)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function extractReaderTitle(html) {
  const match = String(html || '').match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  if (!match) return '';
  return decodeReaderEntities(match[1].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, 500);
}

function requestReaderUrl(url) {
  return new Promise((resolve, reject) => {
    const transport = url.protocol === 'https:' ? https : http;
    const request = transport.request(url, {
      method: 'GET',
      headers: {
        'Accept': 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
        'Accept-Language': 'ru-RU,ru;q=0.9,en;q=0.8',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36'
      },
      lookup: (hostname, options, callback) => {
        dns.lookup(hostname, { all: true, verbatim: true }, (error, addresses) => {
          if (error) return callback(error);
          const list = Array.isArray(addresses) ? addresses : [{ address: addresses.address, family: addresses.family }];
          if (!list.length || list.some((item) => isPrivateReaderIp(item.address))) {
            const privateError = new Error('Private reader address');
            privateError.code = 'PRIVATE_READER_ADDRESS';
            return callback(privateError);
          }
          if (options && options.all) return callback(null, list);
          callback(null, list[0].address, list[0].family);
        });
      }
    }, (response) => {
      const chunks = [];
      let bytes = 0;
      response.on('data', (chunk) => {
        bytes += chunk.length;
        if (bytes > READER_MAX_HTML_BYTES) {
          response.destroy();
          reject(httpError(413, 'READER_TOO_LARGE', 'Страница слишком большая.'));
          return;
        }
        chunks.push(chunk);
      });
      response.on('end', () => resolve({
        status: response.statusCode,
        headers: response.headers,
        body: Buffer.concat(chunks).toString('utf8')
      }));
      response.on('error', reject);
    });
    request.setTimeout(READER_TIMEOUT_MS, () => request.destroy(httpError(504, 'READER_TIMEOUT', 'Таймаут чтения страницы.')));
    request.on('error', (error) => {
      if (error.status) return reject(error);
      if (error.code === 'PRIVATE_READER_ADDRESS') return reject(httpError(403, 'PRIVATE_SITE_ADDRESS', 'Локальные и приватные адреса недоступны.'));
      reject(httpError(502, 'READER_FETCH_FAILED', 'Не удалось получить страницу.'));
    });
    request.end();
  });
}

function compressReaderText(text, maximumCharacters) {
  const original = String(text || '');
  const maximum = Math.max(0, Math.floor(maximumCharacters));
  if (original.length <= maximum) return original;
  if (!maximum) return '';
  const target = Math.max(1, Math.min(maximum, Math.floor(original.length / READER_COMPRESSION_RATIO)));
  if (target < 80) return original.slice(0, target);
  const separator = '\n… ';
  const available = Math.max(1, target - separator.length);
  const headLength = Math.max(1, Math.floor(available * 0.6));
  const tailLength = Math.max(1, available - headLength);
  return `${original.slice(0, headLength).trimEnd()}${separator}${original.slice(-tailLength).trimStart()}`.slice(0, target);
}

async function fetchReaderPage(initialUrl, budget) {
  const maximumCharacters = Math.min(READER_MAX_CHARACTERS, Math.max(0, Math.floor(Number(budget) || 0)));
  let currentUrl = parseReaderUrl(initialUrl);
  for (let redirectCount = 0; ; redirectCount += 1) {
    const response = await requestReaderUrl(currentUrl);
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      if (redirectCount >= READER_MAX_REDIRECTS) throw httpError(502, 'READER_REDIRECTS', 'Слишком много редиректов.');
      const location = response.headers.location;
      if (!location) throw httpError(502, 'READER_FETCH_FAILED', 'Не удалось прочитать страницу.');
      currentUrl = parseReaderUrl(new URL(location, currentUrl).href);
      continue;
    }
    if (response.status !== 200) {
      const blocked = [403, 451].includes(response.status);
      throw httpError(502, blocked ? 'READER_UNAVAILABLE' : 'READER_FETCH_FAILED', blocked
        ? 'Страница закрыта от автоматического чтения. Скопируйте текст вручную.'
        : 'Не удалось прочитать страницу.');
    }
    const contentType = String(response.headers['content-type'] || '').toLowerCase();
    if (contentType && !contentType.includes('text/') && !contentType.includes('application/xhtml+xml')) {
      throw httpError(415, 'READER_TYPE_UNSUPPORTED', 'Поддерживаются только текстовые страницы.');
    }
    const title = extractReaderTitle(response.body);
    const text = compressReaderText(cleanReaderHtml(response.body), maximumCharacters);
    if (text.length < READER_MIN_TEXT_CHARACTERS) {
      throw httpError(502, 'READER_UNAVAILABLE', 'Страница не содержит достаточно текста для автоматического чтения.');
    }
    return { url: currentUrl.href, text, title };
  }
}

function consumeReaderRateLimit(userId) {
  const now = Date.now();
  for (const [key, timestamps] of readerRequestLog.entries()) {
    const fresh = timestamps.filter((timestamp) => now - timestamp < READER_RATE_WINDOW_MS);
    if (fresh.length) readerRequestLog.set(key, fresh);
    else readerRequestLog.delete(key);
  }
  const key = String(userId);
  const timestamps = readerRequestLog.get(key) || [];
  if (timestamps.length >= READER_RATE_MAX_REQUESTS) throw httpError(429, 'READER_RATE_LIMITED', 'Слишком много запросов чтения. Попробуйте позже.');
  timestamps.push(now);
  readerRequestLog.set(key, timestamps);
  if (readerRequestLog.size > 1000) readerRequestLog.delete(readerRequestLog.keys().next().value);
}

function normalizeEmailInput(value) {
  return String(value || '').trim().toLowerCase();
}

function normalizeEmail(value) {
  const email = normalizeEmailInput(value);
  const at = email.lastIndexOf('@');
  if (at <= 0) return email;
  const domain = email.slice(at + 1);
  let localPart = email.slice(0, at).split('+')[0];
  let normalizedDomain = domain;
  if (GMAIL_EMAIL_DOMAINS.has(domain)) {
    localPart = localPart.replace(/\./g, '');
    normalizedDomain = 'gmail.com';
  } else if (YANDEX_EMAIL_DOMAINS.has(domain)) {
    localPart = localPart.replace(/\./g, '-');
    normalizedDomain = 'yandex.ru';
  } else if (ICLOUD_EMAIL_DOMAINS.has(domain)) {
    normalizedDomain = 'icloud.com';
  } else if (domain === 'protonmail.com') {
    normalizedDomain = 'proton.me';
  }
  return `${localPart}@${normalizedDomain}`;
}

function emailDomain(value) {
  const email = normalizeEmailInput(value);
  const at = email.lastIndexOf('@');
  return at > 0 ? email.slice(at + 1) : '';
}

function validEmail(value) {
  return value.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function normalizeRegistrationIp(value) {
  const raw = String(value || '').trim();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(raw);
  return (mapped ? mapped[1] : raw).slice(0, 255) || 'unknown';
}

function getRegistrationIpSubnet(ip) {
  const parts = String(ip || '').split('.');
  if (parts.length === 4 && parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255)) {
    return `${parts[0]}.${parts[1]}.${parts[2]}.0`;
  }
  return ip || 'unknown';
}

function todayKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function nextUtcMidnight() {
  const date = new Date();
  date.setUTCHours(24, 0, 0, 0);
  return date.getTime();
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function createSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
  db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .run(hashToken(token), userId, now, now + SESSION_TTL_MS);
  return token;
}

function resolveUserPlan(user) {
  let planId = PLANS[user.plan] ? user.plan : 'free';
  let expiresAt = Number(user.subscription_expires_at) || null;
  if (planId !== 'free' && expiresAt && expiresAt <= Date.now()) {
    planId = 'free';
    expiresAt = null;
    db.prepare('UPDATE users SET plan = ?, subscription_expires_at = ?, updated_at = ? WHERE id = ?')
      .run(planId, null, new Date().toISOString(), user.id);
    user = { ...user, plan: planId, subscription_expires_at: null };
  }
  const plan = PLANS[planId];
  if (planId === 'free' && Number(user.free_limit_blocked)) {
    return { user, plan: { ...plan, limits: { general: 0, coder: 0, think: 0, uploads: 0 } } };
  }
  return { user, plan };
}

function getFreeTokenPool(userId) {
  const row = db.prepare('SELECT free_token_pool FROM subscriptions_and_limits WHERE user_id = ?').get(userId);
  return Math.max(0, Math.floor(Number(row && row.free_token_pool) || 0));
}

function getFreeTokenPoolStatus(userId, planId, freeLimitBlocked = false) {
  if (planId !== 'free') return { freeTokenPoolLow: false, freeTokenPoolExhausted: false };
  const pool = getFreeTokenPool(userId);
  const exhausted = Boolean(freeLimitBlocked) || pool <= 0;
  return {
    freeTokenPoolLow: !exhausted && pool < FREE_TOKEN_POOL_LOW_THRESHOLD,
    freeTokenPoolExhausted: exhausted
  };
}

function nonNegativeNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

function calculateFreeTokenPoolSpent(body) {
  const usage = body.usage && typeof body.usage === 'object' ? body.usage : body;
  const prompt = nonNegativeNumber(usage.promptTokens ?? usage.prompt_tokens);
  const completion = nonNegativeNumber(usage.completionTokens ?? usage.completion_tokens);
  const total = nonNegativeNumber(usage.totalTokens ?? usage.total_tokens);
  const reasoning = nonNegativeNumber(usage.reasoningTokens ?? usage.reasoning_tokens);
  const explicit = nonNegativeNumber(usage.tokens ?? usage.spentTokens ?? usage.spent_tokens);
  const inputCharacters = nonNegativeNumber(body.inputCharacters ?? body.input_characters ?? usage.inputCharacters);
  const outputCharacters = nonNegativeNumber(body.outputCharacters ?? body.output_characters ?? usage.outputCharacters);
  let tokens = null;
  if (total !== null) tokens = total;
  else if (prompt !== null && completion !== null) tokens = prompt + completion + (reasoning || 0);
  else if (explicit !== null) tokens = explicit;
  else if (prompt !== null || completion !== null) {
    tokens = (prompt || 0) + (completion || 0) + (reasoning || 0);
    if (prompt === null && inputCharacters !== null) tokens += Math.ceil(inputCharacters / FREE_TOKEN_FALLBACK_CHARACTERS_PER_TOKEN);
    if (completion === null && outputCharacters !== null) tokens += Math.ceil(outputCharacters / FREE_TOKEN_FALLBACK_CHARACTERS_PER_TOKEN);
  } else if (inputCharacters !== null || outputCharacters !== null) {
    tokens = Math.ceil((inputCharacters || 0) / FREE_TOKEN_FALLBACK_CHARACTERS_PER_TOKEN)
      + Math.ceil((outputCharacters || 0) / FREE_TOKEN_FALLBACK_CHARACTERS_PER_TOKEN);
  }
  const rawImages = body.images ?? body.imageCount ?? body.image_count ?? 0;
  const images = Number(rawImages);
  const imageCost = Number.isInteger(images) && images >= 0 ? Math.min(images, 10) * FREE_IMAGE_TOKEN_COST : 0;
  return Math.max(0, Math.floor(tokens || 0)) + imageCost;
}

function syncSubscriptionLimit(context) {
  const used = Object.fromEntries(USAGE_KEYS.map((key) => [key, Math.max(0, Number(context.usage[key]) || 0)]));
  const remaining = Object.fromEntries(USAGE_KEYS.map((key) => [key, Math.max(0, context.plan.limits[key] - used[key])]));
  db.prepare(`
    INSERT INTO subscriptions_and_limits (
      user_id, plan, plan_label, subscription_expires_at,
      general_limit, coder_limit, think_limit, photo_limit,
      general_used, coder_used, think_used, photo_used,
      general_remaining, coder_remaining, think_remaining, photo_remaining,
      free_token_pool, usage_date, reset_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      plan = excluded.plan,
      plan_label = excluded.plan_label,
      subscription_expires_at = excluded.subscription_expires_at,
      general_limit = excluded.general_limit,
      coder_limit = excluded.coder_limit,
      think_limit = excluded.think_limit,
      photo_limit = excluded.photo_limit,
      general_used = excluded.general_used,
      coder_used = excluded.coder_used,
      think_used = excluded.think_used,
      photo_used = excluded.photo_used,
      general_remaining = excluded.general_remaining,
      coder_remaining = excluded.coder_remaining,
      think_remaining = excluded.think_remaining,
      photo_remaining = excluded.photo_remaining,
      usage_date = excluded.usage_date,
      reset_at = excluded.reset_at,
      updated_at = excluded.updated_at
  `).run(
    context.user.id,
    context.plan.id,
    context.plan.label,
    Number(context.user.subscription_expires_at) || null,
    context.plan.limits.general,
    context.plan.limits.coder,
    context.plan.limits.think,
    context.plan.limits.uploads,
    used.general,
    used.coder,
    used.think,
    used.uploads,
    remaining.general,
    remaining.coder,
    remaining.think,
    remaining.uploads,
    Number(context.user.free_limit_blocked) ? 0 : FREE_TOKEN_POOL_INITIAL,
    context.usage.usage_date,
    context.usage.reset_at || null,
    Date.now()
  );
}

function ensureUsage(user) {
  const resolved = resolveUserPlan(user);
  const plan = resolved.plan;
  const today = todayKey();
  let usage = db.prepare('SELECT * FROM usage WHERE user_id = ?').get(resolved.user.id);
  if (!usage || usage.plan !== plan.id) {
    db.prepare(`
      INSERT INTO usage (user_id, plan, general, coder, think, uploads, usage_date, reset_at)
      VALUES (?, ?, 0, 0, 0, 0, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        plan = excluded.plan,
        general = 0,
        coder = 0,
        think = 0,
        uploads = 0,
        usage_date = excluded.usage_date,
        reset_at = excluded.reset_at
    `).run(resolved.user.id, plan.id, today, plan.dailyReset ? nextUtcMidnight() : null);
    usage = db.prepare('SELECT * FROM usage WHERE user_id = ?').get(resolved.user.id);
  } else if (usage.usage_date !== today) {
    db.prepare(`
      UPDATE usage SET
        general = CASE WHEN ? THEN 0 ELSE general END,
        coder = CASE WHEN ? THEN 0 ELSE coder END,
        think = CASE WHEN ? THEN 0 ELSE think END,
        uploads = 0,
        usage_date = ?,
        reset_at = ?
      WHERE user_id = ?
    `).run(plan.dailyReset ? 1 : 0, plan.dailyReset ? 1 : 0, plan.dailyReset ? 1 : 0,
    today, plan.dailyReset ? nextUtcMidnight() : null, resolved.user.id);
    usage = db.prepare('SELECT * FROM usage WHERE user_id = ?').get(resolved.user.id);
  }
  const context = { user: resolved.user, plan, usage };
  syncSubscriptionLimit(context);
  return context;
}

for (const user of db.prepare('SELECT * FROM users').all()) ensureUsage(user);

function getProfileData(user) {
  const context = ensureUsage(user);
  const { plan, usage } = context;
  const used = Object.fromEntries(USAGE_KEYS.map((key) => [key, Math.max(0, Number(usage[key]) || 0)]));
  const remaining = Object.fromEntries(USAGE_KEYS.map((key) => [key, Math.max(0, plan.limits[key] - used[key])]));
  const limits = { ...plan.limits, photo: plan.limits.uploads };
  const remainingWithPhoto = { ...remaining, photo: remaining.uploads };
  const freeLimitBlocked = Boolean(Number(context.user.free_limit_blocked));
  const freeTokenPoolStatus = getFreeTokenPoolStatus(context.user.id, plan.id, freeLimitBlocked);
  const profile = {
    id: context.user.id,
    email: context.user.email,
    name: context.user.name,
    plan: plan.id,
    planId: plan.id,
    planName: plan.name,
    subscriptionExpiresAt: Number(context.user.subscription_expires_at) || null,
    createdAt: context.user.created_at,
    freeLimitBlocked,
    freeTokenPool: context.plan.id === 'free' ? getFreeTokenPool(context.user.id) : null,
    ...freeTokenPoolStatus,
    limits,
    usage: { ...used, date: usage.usage_date, resetAt: usage.reset_at || null },
    remaining: remainingWithPhoto,
    resetAt: usage.reset_at || null,
    expiresAt: Number(context.user.subscription_expires_at) || null
  };
  return { ...context, profile };
}

function profilePayload(data, token) {
  const profile = data.profile;
  const payload = {
    user: { id: profile.id, email: profile.email, name: profile.name },
    profile,
    plan: {
      id: profile.planId,
      name: data.plan.name,
      label: data.plan.label,
      limits: profile.limits,
      subscriptionExpiresAt: profile.subscriptionExpiresAt
    },
    usage: profile.usage,
    limits: profile.remaining,
    remaining: profile.remaining,
    subscriptionExpiresAt: profile.subscriptionExpiresAt,
    freeLimitBlocked: profile.freeLimitBlocked,
    freeTokenPoolLow: profile.freeTokenPoolLow,
    freeTokenPoolExhausted: profile.freeTokenPoolExhausted
  };
  if (token) payload.token = token;
  return payload;
}

function sendProfile(res, user, token = null, status = 200) {
  res.status(status).json(profilePayload(getProfileData(user), token));
}

function requireAuth(req, res, next) {
  const header = req.get('authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) {
    return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Требуется авторизация.' } });
  }
  const tokenHash = hashToken(match[1].trim());
  const user = db.prepare(`
    SELECT u.id, u.email, u.name, u.plan, u.subscription_expires_at, u.created_at, u.updated_at,
           u.last_login_at, u.is_banned, u.free_limit_blocked, s.expires_at AS session_expires_at
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?
  `).get(tokenHash);
  if (!user || Number(user.session_expires_at) <= Date.now()) {
    if (user) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Сессия истекла. Войдите снова.' } });
  }
  if (Number(user.is_banned)) {
    return res.status(403).json({ error: { code: 'ACCOUNT_BANNED', message: 'Аккаунт заблокирован.' } });
  }
  req.user = user;
  req.sessionToken = match[1].trim();
  req.sessionTokenHash = tokenHash;
  next();
}

function requireGatewayKey(req, res, next) {
  if (!GATEWAY_API_KEY) {
    return res.status(503).json({ error: { code: 'GATEWAY_NOT_CONFIGURED', message: 'Сервис лимитов не настроен.' } });
  }
  const provided = String(req.get('x-gateway-key') || '').trim();
  const expectedBuffer = Buffer.from(GATEWAY_API_KEY);
  const providedBuffer = Buffer.from(provided);
  if (providedBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(expectedBuffer, providedBuffer)) {
    return res.status(403).json({ error: { code: 'GATEWAY_FORBIDDEN', message: 'Доступ запрещён.' } });
  }
  next();
}

const AUTH_RATE_WINDOW_MS = 60 * 1000;
const AUTH_RATE_MAX_REQUESTS = 10;
const authRequestLog = new Map();

function authRateLimit(scope) {
  return (req, res, next) => {
    const now = Date.now();
    for (const [key, timestamps] of authRequestLog.entries()) {
      const fresh = timestamps.filter((timestamp) => now - timestamp < AUTH_RATE_WINDOW_MS);
      if (fresh.length) authRequestLog.set(key, fresh);
      else authRequestLog.delete(key);
    }
    const ip = String(req.ip || req.socket.remoteAddress || 'unknown').slice(0, 255);
    const key = `${scope}:${ip}`;
    if (!authRequestLog.has(key) && authRequestLog.size >= 10000) {
      const oldestKey = authRequestLog.keys().next().value;
      if (oldestKey !== undefined) authRequestLog.delete(oldestKey);
    }
    const timestamps = authRequestLog.get(key) || [];
    if (timestamps.length >= AUTH_RATE_MAX_REQUESTS) {
      res.set('Retry-After', '60');
      return res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Слишком много запросов. Попробуйте позже.' } });
    }
    timestamps.push(now);
    authRequestLog.set(key, timestamps);
    next();
  };
}

function recordUploadEvents(userId, uploads) {
  if (!uploads) return;
  const now = Date.now();
  const insertEvent = db.prepare('INSERT INTO upload_events (user_id, created_at, event_key) VALUES (?, ?, ?)');
  for (let index = 0; index < uploads; index += 1) insertEvent.run(userId, now, crypto.randomUUID());
  db.prepare('DELETE FROM upload_events WHERE user_id = ? AND created_at < ?').run(userId, now - UPLOAD_MONTH_MS);
}

const ROBOKASSA_PAYMENT_URL = 'https://auth.robokassa.ru/Merchant/Index.aspx';
const ROBOKASSA_PLANS = {
  day: { amount: '99.00', description: 'Quasar AI — доступ на 48 часов' },
  pro: { amount: '349.00', description: 'Quasar AI — Quasar Pro на 30 дней' }
};

function cleanEnv(value) {
  let cleaned = String(value ?? '').trim();
  for (let i = 0; i < 4; i += 1) {
    const next = cleaned.replace(/^["'\[]+/, '').replace(/["'\]]+$/, '').trim();
    if (next === cleaned) break;
    cleaned = next;
  }
  return cleaned;
}

function robokassaConfig() {
  const login = cleanEnv(process.env.ROBOKASSA_MERCHANT_LOGIN || process.env.ROBOKASSA_LOGIN);
  const pass1 = cleanEnv(process.env.ROBOKASSA_PASS1);
  const pass2 = cleanEnv(process.env.ROBOKASSA_PASS2);
  const algo = (cleanEnv(process.env.ROBOKASSA_HASH_ALGO) || 'md5').toLowerCase();
  const isTest = cleanEnv(process.env.ROBOKASSA_IS_TEST) === '1';
  if (!login || !pass1 || !pass2 || !algo) return null;
  try {
    crypto.createHash(algo);
  } catch {
    return null;
  }
  return { merchantLogin: login, pass1, pass2, algo, isTest };
}

function robokassaSignature(value, algo = 'md5') {
  const hashAlgorithm = String(algo || 'md5').toLowerCase();
  const hash = hashAlgorithm === 'md5' ? crypto.createHash('md5') : crypto.createHash(hashAlgorithm);
  return hash.update(value).digest('hex').toLowerCase();
}

function robokassaClean(value) {
  return cleanEnv(value);
}

function robokassaShpEntries(params) {
  return Object.keys(params)
    .filter((key) => key.startsWith('Shp_'))
    .sort()
    .map((key) => [key, robokassaClean(params[key])]);
}

function robokassaParams(req) {
  const query = req.query && typeof req.query === 'object' ? req.query : {};
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  return { ...query, ...body };
}

function robokassaText(res, status, text) {
  return res.status(status).type('text/plain').send(text);
}

function robokassaAmountEquals(left, right) {
  const amount = String(right ?? '');
  return /^\d+\.\d{2}$/.test(amount) && String(left ?? '') === amount;
}

function activateRobokassaPayment(payment) {
  const plan = PLANS[payment.plan];
  if (!plan || !plan.durationMs) throw new Error('INVALID_PAYMENT_PLAN');
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(payment.user_id);
  if (!user) throw new Error('PAYMENT_USER_NOT_FOUND');
  const now = new Date();
  const expiresAt = now.getTime() + plan.durationMs;
  db.prepare('UPDATE users SET plan = ?, subscription_expires_at = ?, updated_at = ? WHERE id = ?')
    .run(plan.id, expiresAt, now.toISOString(), user.id);
  const resetAt = plan.dailyReset ? nextUtcMidnight() : null;
  db.prepare(`
    INSERT INTO usage (user_id, plan, general, coder, think, uploads, usage_date, reset_at)
    VALUES (?, ?, 0, 0, 0, 0, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      plan = excluded.plan,
      general = 0,
      coder = 0,
      think = 0,
      uploads = 0,
      usage_date = excluded.usage_date,
      reset_at = excluded.reset_at
  `).run(user.id, plan.id, todayKey(), resetAt);
  ensureUsage(db.prepare('SELECT * FROM users WHERE id = ?').get(user.id));
}

function parseJson(value, fallback) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function messageId(message, chatId, index) {
  return String(message.id || `${chatId}:message:${index}`).slice(0, 200);
}

function replaceChatMessages(userId, chatId, messages) {
  db.prepare('DELETE FROM messages WHERE user_id = ? AND chat_id = ?').run(userId, chatId);
  const insert = db.prepare(`
    INSERT INTO messages (user_id, chat_id, id, position, role, content, payload, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  messages.forEach((message, index) => {
    const id = messageId(message, chatId, index);
    insert.run(
      userId,
      chatId,
      id,
      index,
      message.role,
      String(message.content || ''),
      JSON.stringify({ ...message, id }),
      Number(message.createdAt) || Date.now(),
      Number(message.updatedAt) || Number(message.createdAt) || Date.now()
    );
  });
}

function backfillChatData() {
  const rows = db.prepare('SELECT * FROM chats').all();
  for (const row of rows) {
    const chat = parseJson(row.payload, {});
    const messages = Array.isArray(chat.messages) ? chat.messages : [];
    const title = String(chat.title || row.title || 'Новый диалог').slice(0, 200);
    const pinned = chat.pinned === true || Boolean(row.pinned);
    const favorite = chat.favorite === true || Boolean(row.favorite) || messages.some((message) => message && message.favorite === true);
    db.prepare(`
      UPDATE chats SET title = ?, title_manual = ?, pinned = ?, favorite = ?, project_id = ?, mode = ?, selected_model = ?
      WHERE user_id = ? AND id = ?
    `).run(
      title,
      chat.titleManual === true || Boolean(row.title_manual) ? 1 : 0,
      pinned ? 1 : 0,
      favorite ? 1 : 0,
      typeof chat.projectId === 'string' && chat.projectId ? chat.projectId : row.project_id,
      chat.mode === 'think' || row.mode === 'think' ? 'think' : 'quick',
      chat.selectedModel === 'coder' || row.selected_model === 'coder' ? 'coder' : 'v1',
      row.user_id,
      row.id
    );
    const insert = db.prepare(`
      INSERT OR IGNORE INTO messages (user_id, chat_id, id, position, role, content, payload, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const usedMessageIds = new Set();
    messages.forEach((message, index) => {
      if (!message || typeof message !== 'object' || !['user', 'assistant'].includes(message.role)) return;
      let id = messageId(message, row.id, index);
      if (usedMessageIds.has(id)) id = `${id}:${index}`.slice(0, 200);
      usedMessageIds.add(id);
      const payload = JSON.stringify({ ...message, id });
      insert.run(
        row.user_id,
        row.id,
        id,
        index,
        message.role,
        String(message.content || ''),
        payload,
        Number(message.createdAt) || Number(row.created_at) || Date.now(),
        Number(message.updatedAt) || Number(message.createdAt) || Number(row.updated_at) || Date.now()
      );
    });
  }
}

function listChats(userId) {
  return db.prepare('SELECT * FROM chats WHERE user_id = ? ORDER BY updated_at DESC').all(userId).map((row) => {
    const chat = parseJson(row.payload, {});
    const messages = db.prepare(`
      SELECT payload FROM messages WHERE user_id = ? AND chat_id = ? ORDER BY position, created_at
    `).all(row.user_id, row.id).map((message) => parseJson(message.payload, null)).filter(Boolean);
    return {
      ...chat,
      id: row.id,
      title: row.title || chat.title || 'Новый диалог',
      titleManual: Boolean(row.title_manual),
      pinned: Boolean(row.pinned),
      favorite: Boolean(row.favorite),
      projectId: row.project_id || chat.projectId || null,
      mode: row.mode || chat.mode || 'quick',
      selectedModel: row.selected_model || chat.selectedModel || 'v1',
      messages: messages.length ? messages : Array.isArray(chat.messages) ? chat.messages : []
    };
  });
}

backfillChatData();

function mirrorMemoryToLegacy(userId) {
  db.prepare(`
    INSERT OR REPLACE INTO memory (user_id, id, category, value, created_at, updated_at, deleted_at)
    SELECT user_id, id, category, value, created_at, updated_at, deleted_at FROM user_memory WHERE user_id = ?
  `).run(userId);
  db.prepare('DELETE FROM memory WHERE user_id = ? AND id NOT IN (SELECT id FROM user_memory WHERE user_id = ?)')
    .run(userId, userId);
}

for (const row of db.prepare('SELECT user_id FROM memory UNION SELECT user_id FROM user_memory').all()) {
  db.prepare(`
    INSERT OR IGNORE INTO user_memory (user_id, id, category, value, created_at, updated_at, deleted_at)
    SELECT user_id, id, category, value, created_at, updated_at, deleted_at FROM memory WHERE user_id = ?
  `).run(row.user_id);
  mirrorMemoryToLegacy(row.user_id);
}

function getMemoryState(userId) {
  const rows = db.prepare(`
    SELECT id, category, value, created_at, updated_at, deleted_at
    FROM user_memory WHERE user_id = ? ORDER BY updated_at DESC
  `).all(userId);
  return {
    memory: rows.filter((row) => !row.deleted_at).map((row) => ({
      id: row.id,
      category: row.category,
      value: row.value,
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at)
    })),
    deletedIds: rows.filter((row) => row.deleted_at).map((row) => row.id)
  };
}

app.post('/api/pay/robokassa/create', authRateLimit('payment'), requireAuth, (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const plan = robokassaClean(body.plan);
  if (!Object.hasOwn(ROBOKASSA_PLANS, plan)) {
    throw httpError(400, 'VALIDATION_ERROR', 'Неизвестный тариф.');
  }
  if (body.consent_accepted !== true) {
    throw httpError(400, 'CONSENT_REQUIRED', 'Подтвердите согласие с Офертой и Политикой конфиденциальности.');
  }
  const config = robokassaConfig();
  if (!config) throw httpError(503, 'PAYMENT_NOT_CONFIGURED', 'Платёжный сервис не настроен.');
  const planConfig = ROBOKASSA_PLANS[plan];
  const now = new Date().toISOString();
  const ip = String(req.ip || req.socket.remoteAddress || 'unknown').slice(0, 255);
  const userAgent = String(req.get('user-agent') || '').slice(0, 500);
  const consentText = 'Принятие Публичной оферты и Политики конфиденциальности при оплате тарифа.';
  const paymentId = db.transaction(() => {
    db.prepare(`
      INSERT OR IGNORE INTO consent_logs (
        user_id, consent_date, consent_ip, consent_user_agent, consent_type,
        consent_offer_version, policy_version, consent_text, created_at
      ) VALUES (?, ?, ?, ?, 'payment', ?, ?, ?, ?)
    `).run(req.user.id, now, ip, userAgent, OFFER_VERSION, POLICY_VERSION, consentText, now);
    const result = db.prepare(`
      INSERT INTO payments (user_id, plan, amount, status, created_at)
      VALUES (?, ?, ?, 'pending', ?)
    `).run(req.user.id, plan, planConfig.amount, now);
    return Number(result.lastInsertRowid);
  })();
  const invId = String(paymentId);
  const outSum = planConfig.amount;
  const shpEntries = robokassaShpEntries({ Shp_plan: plan, Shp_user: String(req.user.id) });
  const signatureSource = [
    config.merchantLogin,
    outSum,
    invId,
    config.pass1,
    ...shpEntries.map(([key, value]) => `${key}=${value}`)
  ].join(':');
  const params = new URLSearchParams({
    MerchantLogin: config.merchantLogin,
    OutSum: outSum,
    InvId: invId,
    Description: planConfig.description,
    SignatureValue: robokassaSignature(signatureSource, config.algo),
    Culture: 'ru'
  });
  for (const [key, value] of shpEntries) params.append(key, value);
  if (config.isTest) params.set('IsTest', '1');
  res.json({
    paymentUrl: `${ROBOKASSA_PAYMENT_URL}?${params.toString()}`,
    paymentId,
    plan,
    amount: planConfig.amount,
    status: 'pending'
  });
});

function handleRobokassaResult(req, res) {
  const config = robokassaConfig();
  if (!config) return robokassaText(res, 503, 'error');
  const params = robokassaParams(req);
  const outSum = robokassaClean(params.OutSum);
  const invId = robokassaClean(params.InvId);
  const signature = robokassaClean(params.SignatureValue);
  const shpEntries = robokassaShpEntries(params);
  const shpValues = Object.fromEntries(shpEntries);
  const plan = shpValues.Shp_plan || '';
  const userId = shpValues.Shp_user || '';
  if (!outSum || !/^\d+$/.test(invId) || !signature || !Object.hasOwn(ROBOKASSA_PLANS, plan) || !/^\d+$/.test(userId)) {
    return robokassaText(res, 400, 'bad request');
  }
  const numericInvId = Number(invId);
  const numericUserId = Number(userId);
  if (!Number.isSafeInteger(numericInvId) || !Number.isSafeInteger(numericUserId)) {
    return robokassaText(res, 400, 'bad request');
  }
  const expected = robokassaSignature([
    outSum,
    invId,
    config.pass2,
    ...shpEntries.map(([key, value]) => `${key}=${value}`)
  ].join(':'), config.algo);
  const expectedBuffer = Buffer.from(expected.toLowerCase());
  const providedBuffer = Buffer.from(signature.toLowerCase());
  if (expectedBuffer.length !== providedBuffer.length || !crypto.timingSafeEqual(expectedBuffer, providedBuffer)) {
    return robokassaText(res, 400, 'bad sign');
  }
  try {
    const result = db.transaction(() => {
      const payment = db.prepare('SELECT * FROM payments WHERE id = ?').get(numericInvId);
      if (!payment) return { error: 'unknown' };
      if (payment.plan !== plan || Number(payment.user_id) !== numericUserId || !robokassaAmountEquals(payment.amount, outSum)) {
        return { error: 'mismatch' };
      }
      if (payment.status === 'paid') return { payment };
      activateRobokassaPayment(payment);
      const paidAt = new Date().toISOString();
      db.prepare('UPDATE payments SET status = ?, paid_at = ? WHERE id = ?').run('paid', paidAt, numericInvId);
      return { payment: db.prepare('SELECT * FROM payments WHERE id = ?').get(numericInvId) };
    })();
    if (result.error === 'unknown') return robokassaText(res, 404, 'unknown payment');
    if (result.error) return robokassaText(res, 400, 'bad request');
    return robokassaText(res, 200, `OK${invId}`);
  } catch {
    return robokassaText(res, 500, 'error');
  }
}

app.post('/api/pay/robokassa/result', handleRobokassaResult);
app.get('/api/pay/robokassa/result', handleRobokassaResult);
app.get('/payment-success', (req, res) => res.redirect(302, '/?payment=success'));
app.get('/payment-fail', (req, res) => res.redirect(302, '/?payment=fail'));

app.get('/api/health', (req, res) => {
  db.prepare('SELECT 1 AS ok').get();
  res.json({ status: 'ok', db: 'connected' });
});

let mailTransporter = null;

function smtpConfig() {
  const host = cleanEnv(process.env.SMTP_HOST);
  const port = Number.parseInt(cleanEnv(process.env.SMTP_PORT) || '587', 10);
  const user = cleanEnv(process.env.SMTP_USER);
  const pass = cleanEnv(process.env.SMTP_PASS);
  const from = cleanEnv(process.env.SMTP_FROM) || user;
  const secureValue = cleanEnv(process.env.SMTP_SECURE).toLowerCase();
  const secure = secureValue ? ['1', 'true', 'yes'].includes(secureValue) : port === 465;
  if (!host || !Number.isInteger(port) || port < 1 || port > 65535 || !user || !pass || !from) return null;
  return { host, port, user, pass, from, secure };
}

function getMailTransporter() {
  const config = smtpConfig();
  if (!config) {
    throw httpError(503, 'EMAIL_NOT_CONFIGURED', 'Почтовый сервис временно недоступен. Попробуйте ещё раз.');
  }
  if (!mailTransporter) {
    mailTransporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      requireTLS: !config.secure,
      auth: { user: config.user, pass: config.pass },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000
    });
  }
  return { transporter: mailTransporter, config };
}

function useUnisenderWebApi() {
  const transport = cleanEnv(process.env.EMAIL_TRANSPORT).toLowerCase();
  if (transport === 'smtp') return false;
  if (['unisender-api', 'webapi', 'web-api'].includes(transport)) return true;
  return cleanEnv(process.env.SMTP_HOST).toLowerCase().includes('unisender.ru');
}

function sendUnisenderWebApiEmail({ email, subject, text }) {
  const apiKey = cleanEnv(process.env.UNISENDER_API_KEY || process.env.SMTP_PASS);
  const from = cleanEnv(process.env.SMTP_FROM);
  const angle = /<([^>]+)>/.exec(from);
  const fromEmail = cleanEnv(angle ? angle[1] : from);
  const fromName = angle ? cleanEnv(from.slice(0, angle.index)).replace(/^["']|["']$/g, '') : '';
  if (!apiKey || !validEmail(fromEmail)) {
    throw httpError(503, 'EMAIL_NOT_CONFIGURED', 'Почтовый сервис временно недоступен. Попробуйте ещё раз.');
  }
  const endpoint = cleanEnv(process.env.UNISENDER_API_URL)
    || 'https://goapi.unisender.ru/ru/transactional/api/v1/email/send.json';
  let url;
  try {
    url = new URL(endpoint);
  } catch {
    throw httpError(503, 'EMAIL_NOT_CONFIGURED', 'Почтовый сервис временно недоступен. Попробуйте ещё раз.');
  }
  const allowedHosts = new Set(['goapi.unisender.ru', 'go1.unisender.ru', 'go2.unisender.ru']);
  if (url.protocol !== 'https:' || !allowedHosts.has(url.hostname)) {
    throw httpError(503, 'EMAIL_NOT_CONFIGURED', 'Почтовый сервис временно недоступен. Попробуйте ещё раз.');
  }
  const payload = JSON.stringify({
    message: {
      recipients: [{ email }],
      body: { plaintext: text },
      subject,
      from_email: fromEmail,
      ...(fromName ? { from_name: fromName } : {})
    }
  });
  return new Promise((resolve, reject) => {
    const request = https.request(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-API-KEY': apiKey,
        'Content-Length': Buffer.byteLength(payload)
      }
    }, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => {
        if (body.length < 65536) body += chunk;
      });
      response.on('error', reject);
      response.on('end', () => {
        let result = {};
        try {
          result = JSON.parse(body);
        } catch {}
        if (response.statusCode >= 200 && response.statusCode < 300 && result.status === 'success') {
          resolve(result);
        } else {
          reject(new Error('UNISENDER_API_ERROR'));
        }
      });
    });
    request.setTimeout(15000, () => request.destroy(new Error('TIMEOUT')));
    request.on('error', reject);
    request.end(payload);
  });
}

function emailCodeHash(normalizedEmail, purpose, code) {
  return crypto.createHash('sha256').update(`${purpose}:${normalizedEmail}:${code}`).digest('hex');
}

function cleanupEmailCodes(now = Date.now()) {
  const cutoff = now - EMAIL_CODE_CLEANUP_MS;
  db.prepare('DELETE FROM email_codes WHERE expires_at < ?').run(cutoff);
  db.prepare('DELETE FROM email_send_log WHERE created_at < ?').run(cutoff);
}

async function deliverEmailCode({ email, normalizedEmail, purpose, payload }) {
  const webApi = useUnisenderWebApi();
  const mail = webApi ? null : getMailTransporter();
  const code = String(crypto.randomInt(100000, 1000000));
  const now = Date.now();
  const normalized = normalizeEmail(normalizedEmail || email);
  const canonicalEmail = normalizeEmailInput(email);
  let codeId = null;
  let logId = null;
  db.transaction(() => {
    cleanupEmailCodes(now);
    const lastSend = db.prepare(`
      SELECT created_at FROM email_send_log
      WHERE normalized_email = ?
      ORDER BY created_at DESC LIMIT 1
    `).get(normalized);
    if (lastSend && now - Number(lastSend.created_at) < EMAIL_CODE_RESEND_MS) {
      throw httpError(429, 'EMAIL_RATE_LIMITED', 'Письмо уже отправлено. Подождите 60 секунд.');
    }
    db.prepare('DELETE FROM email_codes WHERE normalized_email = ? AND purpose = ?').run(normalized, purpose);
    const result = db.prepare(`
      INSERT INTO email_codes (
        email, normalized_email, purpose, code_hash, payload_json,
        attempts, created_at, expires_at, last_sent_at
      ) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)
    `).run(
      canonicalEmail,
      normalized,
      purpose,
      emailCodeHash(normalized, purpose, code),
      JSON.stringify(payload || {}),
      now,
      now + EMAIL_CODE_TTL_MS,
      now
    );
    codeId = Number(result.lastInsertRowid);
    const logResult = db.prepare(`
      INSERT INTO email_send_log (normalized_email, purpose, created_at) VALUES (?, ?, ?)
    `).run(normalized, purpose, now);
    logId = Number(logResult.lastInsertRowid);
  })();
  try {
    const login = purpose === 'login';
    const subject = login ? `Код для входа в Quasar AI: ${code}` : `Код для регистрации в Quasar AI: ${code}`;
    const text = `${code}\n\n${login ? 'Используйте этот код для входа в Quasar AI.' : 'Используйте этот код для подтверждения регистрации в Quasar AI.'}\nКод действует 10 минут.`;
    if (webApi) {
      await sendUnisenderWebApiEmail({ email: canonicalEmail, subject, text });
    } else {
      await mail.transporter.sendMail({
        from: mail.config.from,
        to: canonicalEmail,
        subject,
        text
      });
    }
  } catch (error) {
    if (codeId !== null) db.prepare('DELETE FROM email_codes WHERE id = ?').run(codeId);
    if (logId !== null) db.prepare('DELETE FROM email_send_log WHERE id = ?').run(logId);
    if (error && error.status) throw error;
    throw httpError(502, 'EMAIL_SEND_FAILED', 'Не удалось отправить письмо. Попробуйте ещё раз.');
  }
}

function parseEmailCodePayload(row) {
  let payload;
  try {
    payload = JSON.parse(row.payload_json || '{}');
  } catch {
    throw httpError(400, 'INVALID_EMAIL_REQUEST', 'Запрос истёк. Начните заново.');
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw httpError(400, 'INVALID_EMAIL_REQUEST', 'Запрос истёк. Начните заново.');
  }
  return payload;
}

function verifyEmailCode(email, purpose, code) {
  const normalizedEmail = normalizeEmail(email);
  const row = db.prepare(`
    SELECT * FROM email_codes
    WHERE normalized_email = ? AND purpose = ?
    ORDER BY id DESC LIMIT 1
  `).get(normalizedEmail, purpose);
  if (!row) throw httpError(400, 'INVALID_CODE', 'Неверный или истёкший код.');
  if (Number(row.expires_at) <= Date.now()) {
    db.prepare('DELETE FROM email_codes WHERE id = ?').run(row.id);
    throw httpError(410, 'CODE_EXPIRED', 'Срок действия кода истёк. Запросите новый код.');
  }
  const expected = Buffer.from(String(row.code_hash), 'hex');
  const actual = Buffer.from(emailCodeHash(normalizedEmail, purpose, code), 'hex');
  const matches = expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  if (!matches) {
    const attempts = Number(row.attempts || 0) + 1;
    if (attempts >= EMAIL_CODE_MAX_ATTEMPTS) {
      db.prepare('DELETE FROM email_codes WHERE id = ?').run(row.id);
      throw httpError(429, 'CODE_ATTEMPTS_EXCEEDED', 'Слишком много неверных попыток. Запросите новый код.');
    }
    db.prepare('UPDATE email_codes SET attempts = ? WHERE id = ?').run(attempts, row.id);
    throw httpError(400, 'INVALID_CODE', 'Неверный код. Попробуйте ещё раз.');
  }
  const deleted = db.prepare('DELETE FROM email_codes WHERE id = ? AND code_hash = ?').run(row.id, row.code_hash);
  if (!deleted.changes) throw httpError(400, 'INVALID_CODE', 'Код уже использован. Запросите новый код.');
  return row;
}

function registrationFromRequest(req) {
  const body = objectValue(req.body) || {};
  const ip = String(req.ip || req.socket.remoteAddress || 'unknown').slice(0, 255);
  const registrationIp = normalizeRegistrationIp(ip);
  const website = String(body.website || body.company_name || '').trim();
  if (website) throw httpError(400, 'SPAM_DETECTED', 'Не удалось создать аккаунт. Попробуйте ещё раз.');
  const email = normalizeEmailInput(body.email);
  const normalizedEmail = normalizeEmail(body.email);
  const name = String(body.name || '').replace(/\s+/g, ' ').trim();
  const password = String(body.password || '');
  const consentAccepted = body.consent === true || body.consentAccepted === true;
  if (!validEmail(email) || !validEmail(normalizedEmail)) {
    throw httpError(400, 'VALIDATION_ERROR', 'Введите корректный email.');
  }
  if (!ALLOWED_EMAIL_DOMAIN_SET.has(emailDomain(email))) {
    throw httpError(400, 'EMAIL_DOMAIN_NOT_ALLOWED', 'Пожалуйста, используйте основной почтовый ящик (Яндекс, Mail.ru, Gmail, VK, Rambler, iCloud, Outlook и др.). Временные почты не поддерживаются.');
  }
  if (!name || name.length > 40) throw httpError(400, 'VALIDATION_ERROR', 'Введите имя длиной от 1 до 40 символов.');
  if (password.length < 8 || password.length > 256) {
    throw httpError(400, 'VALIDATION_ERROR', 'Пароль должен содержать от 8 до 256 символов.');
  }
  if (!consentAccepted) {
    throw httpError(400, 'CONSENT_REQUIRED', 'Подтвердите согласие на обработку персональных данных.');
  }
  if (db.prepare('SELECT id FROM users WHERE lower(email) = ? OR normalized_email = ? LIMIT 1').get(email, normalizedEmail)) {
    throw httpError(409, 'EMAIL_EXISTS', EMAIL_EXISTS_MESSAGE);
  }
  const userAgent = String(req.get('user-agent') || '').slice(0, 500);
  const deviceHash = String(body.device_hash || '').trim().slice(0, 128) || null;
  const consentType = body.consentType === 'payment' ? 'payment' : 'registration';
  const policyVersion = String(body.policyVersion || POLICY_VERSION).replace(/\s+/g, ' ').trim().slice(0, 80) || POLICY_VERSION;
  const consentText = String(body.consentText || 'Согласие на обработку персональных данных при регистрации.')
    .replace(/\s+/g, ' ').trim().slice(0, 5000);
  return {
    email,
    normalizedEmail,
    name,
    password,
    ip,
    userAgent,
    deviceHash,
    registrationIp,
    registrationIpSubnet: getRegistrationIpSubnet(registrationIp),
    consentType,
    policyVersion,
    consentText
  };
}

function createUserFromRegistration(data) {
  const passwordHash = String(data.passwordHash || '');
  if (!passwordHash) throw httpError(400, 'INVALID_EMAIL_REQUEST', 'Запрос истёк. Начните заново.');
  const now = new Date().toISOString();
  const email = normalizeEmailInput(data.email);
  const normalizedEmail = normalizeEmail(data.normalizedEmail || data.email);
  const registrationIp = normalizeRegistrationIp(data.registrationIp || data.ip || 'unknown');
  try {
    return db.transaction(() => {
      const result = db.prepare(`
        INSERT INTO users (
          email, normalized_email, name, password_hash, plan, subscription_expires_at,
          created_at, updated_at, consent_date, consent_ip, consent_offer_version,
          consent_user_agent, consent_type, consent_text, device_hash, registration_ip,
          registration_ip_subnet, free_limit_blocked
        ) VALUES (
          $email, $normalizedEmail, $name, $passwordHash, 'free', NULL,
          $now, $now, $now, $ip, $offerVersion, $userAgent, $consentType, $consentText,
          $deviceHash, $registrationIp, $registrationIpSubnet, 0
        )
      `).run({
        email,
        normalizedEmail,
        name: String(data.name || '').replace(/\s+/g, ' ').trim(),
        passwordHash,
        now,
        ip: String(data.ip || registrationIp).slice(0, 255),
        offerVersion: OFFER_VERSION,
        userAgent: String(data.userAgent || '').slice(0, 500),
        consentType: data.consentType === 'payment' ? 'payment' : 'registration',
        consentText: String(data.consentText || '').slice(0, 5000),
        deviceHash: data.deviceHash ? String(data.deviceHash).slice(0, 128) : null,
        registrationIp,
        registrationIpSubnet: getRegistrationIpSubnet(registrationIp)
      });
      const userId = Number(result.lastInsertRowid);
      db.prepare(`
        INSERT INTO usage (user_id, plan, general, coder, think, uploads, usage_date, reset_at)
        VALUES (?, 'free', 0, 0, 0, 0, ?, NULL)
      `).run(userId, todayKey());
      ensureUsage(db.prepare('SELECT * FROM users WHERE id = ?').get(userId));
      db.prepare(`
        INSERT INTO consent_logs (
          user_id, consent_date, consent_ip, consent_user_agent, consent_type,
          consent_offer_version, policy_version, consent_text, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        userId,
        now,
        String(data.ip || registrationIp).slice(0, 255),
        String(data.userAgent || '').slice(0, 500),
        data.consentType === 'payment' ? 'payment' : 'registration',
        OFFER_VERSION,
        String(data.policyVersion || POLICY_VERSION).slice(0, 80),
        String(data.consentText || '').slice(0, 5000),
        now
      );
      return db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    })();
  } catch (error) {
    if (isUniqueConstraintError(error)) throw httpError(409, 'EMAIL_EXISTS', EMAIL_EXISTS_MESSAGE);
    throw error;
  }
}

async function handleRegisterInit(req, res) {
  const data = registrationFromRequest(req);
  const passwordHash = await bcrypt.hash(data.password, 12);
  if (!EMAIL_AUTH_ENABLED) {
    const user = createUserFromRegistration({ ...data, passwordHash });
    sendProfile(res, user, createSession(user.id), 201);
    return;
  }
  const { password, ...payload } = data;
  payload.passwordHash = passwordHash;
  await deliverEmailCode({
    email: data.email,
    normalizedEmail: data.normalizedEmail,
    purpose: 'register',
    payload
  });
  res.json({ step: 'verify_code', email: data.email, purpose: 'register', retryAfter: 60 });
}

async function handleRegisterConfirm(req, res) {
  if (!EMAIL_AUTH_ENABLED) throw httpError(403, 'EMAIL_AUTH_DISABLED', 'Подтверждение по email временно отключено.');
  const body = objectValue(req.body) || {};
  const email = normalizeEmailInput(body.email);
  const code = String(body.code || '').trim();
  if (!validEmail(email) || !/^\d{6}$/.test(code)) {
    throw httpError(400, 'INVALID_CODE', 'Введите 6-значный код.');
  }
  const row = verifyEmailCode(email, 'register', code);
  const payload = parseEmailCodePayload(row);
  const data = { ...payload, email: row.email, normalizedEmail: row.normalized_email };
  if (db.prepare('SELECT id FROM users WHERE lower(email) = ? OR normalized_email = ? LIMIT 1').get(data.email, data.normalizedEmail)) {
    throw httpError(409, 'EMAIL_EXISTS', EMAIL_EXISTS_MESSAGE);
  }
  const user = createUserFromRegistration(data);
  sendProfile(res, user, createSession(user.id), 201);
}

function findUserByEmail(email) {
  const normalizedEmail = normalizeEmail(email);
  return db.prepare(`
    SELECT * FROM users WHERE lower(email) = ? OR normalized_email = ?
    ORDER BY CASE WHEN lower(email) = ? THEN 0 ELSE 1 END LIMIT 1
  `).get(normalizeEmailInput(email), normalizedEmail, normalizeEmailInput(email));
}

async function handleLoginInit(req, res) {
  const body = objectValue(req.body) || {};
  const email = normalizeEmailInput(body.email);
  const password = String(body.password || '');
  if (!validEmail(email) || !password) {
    throw httpError(400, 'VALIDATION_ERROR', 'Введите email и пароль.');
  }
  const user = findUserByEmail(email);
  const passwordMatches = user ? await bcrypt.compare(password, user.password_hash) : false;
  if (!passwordMatches) {
    throw httpError(401, 'INVALID_CREDENTIALS', 'Неверный email или пароль.');
  }
  if (Number(user.is_banned)) throw httpError(403, 'ACCOUNT_BANNED', 'Аккаунт заблокирован.');
  if (!EMAIL_AUTH_ENABLED) {
    db.prepare('UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?')
      .run(Date.now(), new Date().toISOString(), user.id);
    sendProfile(res, user, createSession(user.id));
    return;
  }
  await deliverEmailCode({
    email: user.email,
    normalizedEmail: normalizeEmail(user.email),
    purpose: 'login',
    payload: { userId: user.id }
  });
  res.json({ step: 'verify_code', email: user.email, purpose: 'login', retryAfter: 60 });
}

async function handleLoginConfirm(req, res) {
  if (!EMAIL_AUTH_ENABLED) throw httpError(403, 'EMAIL_AUTH_DISABLED', 'Подтверждение по email временно отключено.');
  const body = objectValue(req.body) || {};
  const email = normalizeEmailInput(body.email);
  const code = String(body.code || '').trim();
  if (!validEmail(email) || !/^\d{6}$/.test(code)) {
    throw httpError(400, 'INVALID_CODE', 'Введите 6-значный код.');
  }
  const row = verifyEmailCode(email, 'login', code);
  const payload = parseEmailCodePayload(row);
  const userId = Number(payload.userId);
  const user = Number.isSafeInteger(userId) ? db.prepare('SELECT * FROM users WHERE id = ?').get(userId) : null;
  if (!user || normalizeEmail(user.email) !== normalizeEmail(row.email)) {
    throw httpError(401, 'INVALID_CREDENTIALS', 'Неверный email или пароль.');
  }
  if (Number(user.is_banned)) throw httpError(403, 'ACCOUNT_BANNED', 'Аккаунт заблокирован.');
  db.prepare('UPDATE users SET last_login_at = ?, updated_at = ? WHERE id = ?')
    .run(Date.now(), new Date().toISOString(), user.id);
  sendProfile(res, user, createSession(user.id));
}

const registerInitHandler = asyncRoute(handleRegisterInit);
const registerConfirmHandler = asyncRoute(handleRegisterConfirm);
const loginInitHandler = asyncRoute(handleLoginInit);
const loginConfirmHandler = asyncRoute(handleLoginConfirm);

app.post('/api/auth/register-init', authRateLimit('register'), registerInitHandler);
app.post('/api/auth/register-confirm', authRateLimit('register'), registerConfirmHandler);
app.post('/api/auth/register', authRateLimit('register'), registerInitHandler);
app.post('/api/auth/login-init', authRateLimit('login'), loginInitHandler);
app.post('/api/auth/login-confirm', authRateLimit('login'), loginConfirmHandler);
app.post('/api/auth/login', authRateLimit('login'), loginInitHandler);

app.get('/api/user/me', requireAuth, (req, res) => {
  sendProfile(res, req.user);
});

app.post('/api/user/consume', requireGatewayKey, requireAuth, (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  if (body.mode !== undefined && !['quick', 'think'].includes(body.mode)) {
    throw httpError(400, 'VALIDATION_ERROR', 'Неизвестный режим запроса.');
  }
  if (body.model !== undefined && !['v1', 'coder'].includes(body.model)) {
    throw httpError(400, 'VALIDATION_ERROR', 'Неизвестная модель запроса.');
  }
  if (body.reasoningLevel !== undefined && !['off', 'fast', 'smart', 'diamond'].includes(body.reasoningLevel)) {
    throw httpError(400, 'VALIDATION_ERROR', 'Неизвестный уровень интеллекта.');
  }
  const mode = body.mode || 'quick';
  const model = body.model || 'v1';
  const reasoningLevel = body.reasoningLevel || null;
  const rawUploads = Array.isArray(body.attachments) ? body.attachments.length : body.uploads ?? body.attachments ?? 0;
  const uploads = Number(rawUploads) || 0;
  if (!Number.isInteger(uploads) || uploads < 0 || uploads > 10) {
    throw httpError(400, 'VALIDATION_ERROR', 'Некорректное количество вложений.');
  }
  const increments = { general: 0, coder: 0, think: 0, uploads };
  const deepThink = reasoningLevel === 'diamond' || (!reasoningLevel && mode === 'think');
  if (model === 'coder') increments.coder += 1;
  if (deepThink) increments.think += 1;
  if (model !== 'coder' && !deepThink) increments.general += 1;
  const result = db.transaction(() => {
    const context = ensureUsage(req.user);
    if (context.plan.id === 'free') {
      const pool = getFreeTokenPool(req.user.id);
      const blocked = Boolean(Number(context.user.free_limit_blocked));
      const settlement = body.settle === true || body.tokenUsage === true
        || body.usage !== undefined || body.tokens !== undefined || body.spentTokens !== undefined
        || body.promptTokens !== undefined || body.prompt_tokens !== undefined
        || body.completionTokens !== undefined || body.completion_tokens !== undefined
        || body.totalTokens !== undefined || body.total_tokens !== undefined
        || body.inputCharacters !== undefined || body.outputCharacters !== undefined
        || body.images !== undefined || body.imageCount !== undefined;
      if (settlement) {
        const spent = calculateFreeTokenPoolSpent(body);
        const nextPool = Math.max(0, pool - spent);
        db.prepare('UPDATE subscriptions_and_limits SET free_token_pool = ?, updated_at = ? WHERE user_id = ?')
          .run(nextPool, Date.now(), req.user.id);
        return { context: ensureUsage(context.user), freeTokenSpent: spent };
      }
      if (blocked || pool <= 0) {
        return { limitError: { code: 'FREE_TOKEN_POOL_EXHAUSTED', key: 'free_token_pool' } };
      }
      recordUploadEvents(req.user.id, uploads);
      return { context };
    }
    for (const key of USAGE_KEYS) {
      const amount = increments[key];
      if (!amount) continue;
      const used = Math.max(0, Number(context.usage[key]) || 0);
      if (used + amount > context.plan.limits[key]) {
        return {
          limitError: {
            key,
            limit: context.plan.limits[key],
            used,
            requested: amount
          }
        };
      }
    }
    if (uploads > 0 && context.plan.id === 'free') {
      const now = Date.now();
      const weekUsed = db.prepare('SELECT COUNT(*) AS count FROM upload_events WHERE user_id = ? AND created_at >= ?')
        .get(req.user.id, now - UPLOAD_WEEK_MS).count;
      const monthUsed = db.prepare('SELECT COUNT(*) AS count FROM upload_events WHERE user_id = ? AND created_at >= ?')
        .get(req.user.id, now - UPLOAD_MONTH_MS).count;
      const weekLimit = context.plan.limits.uploads * 3;
      const monthLimit = context.plan.limits.uploads * 10;
      if (weekUsed + uploads > weekLimit || monthUsed + uploads > monthLimit) {
        return {
          limitError: {
            key: 'uploads',
            code: 'UPLOAD_CAP_EXCEEDED',
            limit: weekUsed + uploads > weekLimit ? weekLimit : monthLimit,
            used: weekUsed + uploads > weekLimit ? weekUsed : monthUsed,
            requested: uploads
          }
        };
      }
    }
    const next = Object.fromEntries(USAGE_KEYS.map((key) => [key, Math.max(0, Number(context.usage[key]) || 0) + increments[key]]));
    db.prepare(`
      UPDATE usage SET general = ?, coder = ?, think = ?, uploads = ?, usage_date = ?, reset_at = ?
      WHERE user_id = ?
    `).run(next.general, next.coder, next.think, next.uploads, todayKey(),
    context.plan.dailyReset ? nextUtcMidnight() : null, req.user.id);
    recordUploadEvents(req.user.id, uploads);
    return { context: ensureUsage(context.user) };
  })();
  if (result.limitError) {
    const data = getProfileData(req.user);
    return res.status(429).json({
      ...profilePayload(data),
      error: {
        code: result.limitError.code || 'LIMIT_EXCEEDED',
        message: result.limitError.code === 'UPLOAD_CAP_EXCEEDED'
          ? 'Недельный или месячный лимит загрузок исчерпан.'
          : result.limitError.code === 'FREE_TOKEN_POOL_EXHAUSTED'
            ? 'Бесплатный стартовый пакет исчерпан.'
            : 'Дневной лимит тарифа исчерпан.',
        details: result.limitError
      }
    });
  }
  res.json(profilePayload(result.context ? getProfileData(result.context.user) : getProfileData(req.user)));
});

app.post('/api/user/upload-events/sync', requireAuth, (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const events = Array.isArray(body.events) ? body.events : [];
  if (events.length > 10000) throw httpError(413, 'TOO_MANY_EVENTS', 'Слишком много событий загрузок.');
  const occurrences = new Map();
  const now = Date.now();
  db.transaction(() => {
    for (const rawTimestamp of events) {
      const timestamp = Number(rawTimestamp);
      if (!Number.isFinite(timestamp) || timestamp <= 0 || timestamp > now + 300000 || timestamp < now - UPLOAD_MONTH_MS) continue;
      const occurrence = occurrences.get(timestamp) || 0;
      occurrences.set(timestamp, occurrence + 1);
      const eventKey = crypto.createHash('sha256').update(`${timestamp}:${occurrence}`).digest('hex');
      db.prepare('INSERT OR IGNORE INTO upload_events (user_id, created_at, event_key) VALUES (?, ?, ?)')
        .run(req.user.id, timestamp, eventKey);
    }
  })();
  res.json({ status: 'ok' });
});

app.get('/api/chats', requireAuth, (req, res) => {
  res.json({ chats: listChats(req.user.id) });
});

app.post('/api/chats/sync', requireAuth, (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const incoming = Array.isArray(body) ? body : Array.isArray(body.chats) ? body.chats : body.chat ? [body.chat] : null;
  if (!incoming) throw httpError(400, 'VALIDATION_ERROR', 'Передайте список чатов.');
  if (incoming.length > MAX_CHATS_PER_SYNC) {
    throw httpError(413, 'TOO_MANY_CHATS', 'Слишком много чатов за один запрос.');
  }
  db.transaction(() => {
    const now = Date.now();
    for (const chat of incoming) {
      if (!chat || typeof chat !== 'object' || Array.isArray(chat) || typeof chat.id !== 'string'
        || !chat.id.trim() || chat.id.length > 200 || !Array.isArray(chat.messages)) {
        throw httpError(400, 'VALIDATION_ERROR', 'Некорректные данные чата.');
      }
      if (chat.messages.length > 5000 || chat.messages.some((message) => !message || typeof message !== 'object'
        || !['user', 'assistant'].includes(message.role))) {
        throw httpError(400, 'VALIDATION_ERROR', 'Некорректные сообщения чата.');
      }
      const id = chat.id.trim();
      const messageIds = chat.messages.map((message, index) => messageId(message, id, index));
      if (new Set(messageIds).size !== messageIds.length) {
        throw httpError(400, 'VALIDATION_ERROR', 'Идентификаторы сообщений должны быть уникальными.');
      }
      const payload = JSON.stringify({ ...chat, id });
      if (Buffer.byteLength(payload, 'utf8') > MAX_CHAT_JSON_BYTES) {
        throw httpError(413, 'CHAT_TOO_LARGE', 'Размер чата превышает допустимый лимит.');
      }
      const updatedAt = Number(chat.updatedAt) || now;
      const createdAt = Number(chat.createdAt) || now;
      const existing = db.prepare('SELECT created_at, updated_at FROM chats WHERE user_id = ? AND id = ?')
        .get(req.user.id, id);
      if (existing && updatedAt < Number(existing.updated_at)) continue;
      const title = String(chat.title || 'Новый диалог').replace(/\s+/g, ' ').trim().slice(0, 200) || 'Новый диалог';
      const favorite = chat.favorite === true || chat.messages.some((message) => message.favorite === true);
      db.prepare(`
        INSERT INTO chats (
          user_id, id, payload, created_at, updated_at, title, title_manual, pinned, favorite,
          project_id, mode, selected_model
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, id) DO UPDATE SET
          payload = excluded.payload,
          created_at = excluded.created_at,
          updated_at = excluded.updated_at,
          title = excluded.title,
          title_manual = excluded.title_manual,
          pinned = excluded.pinned,
          favorite = excluded.favorite,
          project_id = excluded.project_id,
          mode = excluded.mode,
          selected_model = excluded.selected_model
      `).run(
        req.user.id,
        id,
        payload,
        existing ? Number(existing.created_at) || createdAt : createdAt,
        updatedAt,
        title,
        chat.titleManual === true ? 1 : 0,
        chat.pinned === true ? 1 : 0,
        favorite ? 1 : 0,
        typeof chat.projectId === 'string' && chat.projectId ? chat.projectId.slice(0, 200) : null,
        chat.mode === 'think' ? 'think' : 'quick',
        chat.selectedModel === 'coder' ? 'coder' : 'v1'
      );
      replaceChatMessages(req.user.id, id, chat.messages);
    }
  })();
  res.json({ chats: listChats(req.user.id) });
});

app.get('/api/memory', requireAuth, (req, res) => {
  res.json(getMemoryState(req.user.id));
});

app.post('/api/memory/sync', requireAuth, (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const hasMemory = Array.isArray(body) || Array.isArray(body.memory) || Array.isArray(body.facts);
  const deletedIds = !Array.isArray(body) && Array.isArray(body.deletedIds) ? body.deletedIds : [];
  if (!hasMemory && !Array.isArray(body.deletedIds)) {
    throw httpError(400, 'VALIDATION_ERROR', 'Передайте память пользователя.');
  }
  const incoming = Array.isArray(body) ? body : Array.isArray(body.memory) ? body.memory : Array.isArray(body.facts) ? body.facts : [];
  if (incoming.length > MAX_CHATS_PER_SYNC || deletedIds.length > MAX_CHATS_PER_SYNC) {
    throw httpError(413, 'TOO_MANY_MEMORY_FACTS', 'Слишком много записей памяти за один запрос.');
  }
  db.transaction(() => {
    const now = Date.now();
    for (const fact of incoming) {
      if (!fact || typeof fact !== 'object' || Array.isArray(fact) || typeof fact.id !== 'string'
        || !fact.id.trim() || fact.id.length > 200 || typeof fact.category !== 'string'
        || !fact.category.trim() || fact.category.length > 40 || typeof fact.value !== 'string'
        || !fact.value.trim() || fact.value.length > 2000) {
        throw httpError(400, 'VALIDATION_ERROR', 'Некорректные данные факта памяти.');
      }
      const id = fact.id.trim();
      const category = fact.category.trim();
      const value = fact.value.replace(/\s+/g, ' ').trim();
      const createdAt = Number(fact.createdAt) || now;
      const updatedAt = Number(fact.updatedAt) || now;
      const existing = db.prepare('SELECT created_at, updated_at, deleted_at FROM user_memory WHERE user_id = ? AND id = ?')
        .get(req.user.id, id);
      if (existing && existing.deleted_at && updatedAt <= Number(existing.deleted_at)) continue;
      if (existing && updatedAt < Number(existing.updated_at)) continue;
      db.prepare(`
        INSERT INTO user_memory (user_id, id, category, value, created_at, updated_at, deleted_at)
        VALUES (?, ?, ?, ?, ?, ?, NULL)
        ON CONFLICT(user_id, id) DO UPDATE SET
          category = excluded.category,
          value = excluded.value,
          created_at = excluded.created_at,
          updated_at = excluded.updated_at,
          deleted_at = NULL
      `).run(req.user.id, id, category, value, existing ? Number(existing.created_at) || createdAt : createdAt, updatedAt);
    }
    for (const rawId of deletedIds) {
      if (typeof rawId !== 'string' || !rawId.trim() || rawId.length > 200) {
        throw httpError(400, 'VALIDATION_ERROR', 'Некорректный идентификатор факта памяти.');
      }
      const id = rawId.trim();
      const existing = db.prepare('SELECT updated_at, deleted_at FROM user_memory WHERE user_id = ? AND id = ?')
        .get(req.user.id, id);
      const deletedAt = Math.max(now, Number(existing && existing.updated_at) || 0, Number(existing && existing.deleted_at) || 0);
      if (existing) {
        db.prepare('UPDATE user_memory SET deleted_at = ?, updated_at = ? WHERE user_id = ? AND id = ?')
          .run(deletedAt, deletedAt, req.user.id, id);
      } else {
        db.prepare(`
          INSERT INTO user_memory (user_id, id, category, value, created_at, updated_at, deleted_at)
          VALUES (?, ?, '', '', ?, ?, ?)
        `).run(req.user.id, id, deletedAt, deletedAt, deletedAt);
      }
    }
  })();
  mirrorMemoryToLegacy(req.user.id);
  res.json(getMemoryState(req.user.id));
});

const MAX_WORKSPACE_JSON_BYTES = 5 * 1024 * 1024;
const FORBIDDEN_WORKSPACE_KEY = /(password|token|secret|apikey|apiurl|baseurl|authorization|cookie|session)/i;

function sanitizeWorkspaceJson(value, depth = 0) {
  if (depth > 6) throw httpError(413, 'WORKSPACE_TOO_DEEP', 'Слишком глубокая структура данных.');
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (Array.isArray(value)) {
    if (value.length > 10000) throw httpError(413, 'WORKSPACE_TOO_LARGE', 'Слишком много элементов.');
    return value.map((item) => sanitizeWorkspaceJson(item, depth + 1));
  }
  if (typeof value === 'object') {
    const result = {};
    let count = 0;
    for (const [key, nested] of Object.entries(value)) {
      if (count >= 1000) break;
      count += 1;
      if (key === '__proto__' || key === 'constructor' || key === 'prototype' || FORBIDDEN_WORKSPACE_KEY.test(key)) continue;
      result[key] = sanitizeWorkspaceJson(nested, depth + 1);
    }
    return result;
  }
  return null;
}

function workspaceJson(value, fallback) {
  const sanitized = sanitizeWorkspaceJson(value === undefined ? fallback : value);
  const json = JSON.stringify(sanitized === undefined ? fallback : sanitized);
  if (Buffer.byteLength(json, 'utf8') > MAX_WORKSPACE_JSON_BYTES) {
    throw httpError(413, 'WORKSPACE_TOO_LARGE', 'Размер данных превышает допустимый лимит.');
  }
  return json;
}

function objectValue(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
}

function workspaceState(userId) {
  const row = db.prepare('SELECT * FROM user_workspace WHERE user_id = ?').get(userId);
  return {
    exists: Boolean(row),
    projects: row ? parseJson(row.projects_json, []) : [],
    scratchpad: row ? parseJson(row.scratchpad_json, []) : [],
    drafts: row ? parseJson(row.drafts_json, {}) : {},
    reminders: row ? parseJson(row.reminders_json, []) : [],
    preferences: row ? parseJson(row.preferences_json, {}) : {},
    updatedAt: row ? Number(row.updated_at) || 0 : 0
  };
}

app.get('/api/user/settings', requireAuth, (req, res) => {
  const row = db.prepare('SELECT settings_json, updated_at FROM user_settings WHERE user_id = ?').get(req.user.id);
  res.json({
    exists: Boolean(row),
    settings: row ? parseJson(row.settings_json, {}) : null,
    updatedAt: row ? Number(row.updated_at) || 0 : 0
  });
});

app.post('/api/user/settings/sync', requireAuth, (req, res) => {
  const body = objectValue(req.body) || {};
  const source = Object.prototype.hasOwnProperty.call(body, 'settings') ? body.settings : body;
  if (!objectValue(source)) throw httpError(400, 'VALIDATION_ERROR', 'Передайте настройки пользователя.');
  const settings = sanitizeWorkspaceJson(source);
  const updatedAt = Date.now();
  db.prepare(`
    INSERT INTO user_settings (user_id, settings_json, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET settings_json = excluded.settings_json, updated_at = excluded.updated_at
  `).run(req.user.id, workspaceJson(settings, {}), updatedAt);
  res.json({ status: 'ok', settings, updatedAt });
});

app.get('/api/workspace', requireAuth, (req, res) => {
  res.json(workspaceState(req.user.id));
});

app.post('/api/workspace/sync', requireAuth, (req, res) => {
  const body = objectValue(req.body) || {};
  const fields = ['projects', 'scratchpad', 'drafts', 'reminders', 'preferences'];
  const supplied = fields.filter((field) => Object.prototype.hasOwnProperty.call(body, field));
  if (!supplied.length) throw httpError(400, 'VALIDATION_ERROR', 'Передайте данные workspace.');
  const current = workspaceState(req.user.id);
  const next = { ...current };
  for (const field of supplied) {
    const value = body[field];
    const valid = ['drafts', 'preferences'].includes(field) ? objectValue(value) : Array.isArray(value);
    if (!valid) throw httpError(400, 'VALIDATION_ERROR', 'Некорректные данные workspace.');
    next[field] = sanitizeWorkspaceJson(value);
  }
  const updatedAt = Date.now();
  db.prepare(`
    INSERT INTO user_workspace (
      user_id, projects_json, scratchpad_json, drafts_json, reminders_json, preferences_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      projects_json = excluded.projects_json,
      scratchpad_json = excluded.scratchpad_json,
      drafts_json = excluded.drafts_json,
      reminders_json = excluded.reminders_json,
      preferences_json = excluded.preferences_json,
      updated_at = excluded.updated_at
  `).run(
    req.user.id,
    workspaceJson(next.projects, []),
    workspaceJson(next.scratchpad, []),
    workspaceJson(next.drafts, {}),
    workspaceJson(next.reminders, []),
    workspaceJson(next.preferences, {}),
    updatedAt
  );
  res.json({ status: 'ok', ...next, updatedAt });
});

function workflowHasAgent(graph) {
  return Boolean(graph && Array.isArray(graph.nodes) && graph.nodes.some((node) => node && node.type === 'agent'));
}

function beginWorkflowBilling(user, graph) {
  const initialContext = ensureUsage(user);
  if (!workflowHasAgent(graph)) return { plan: initialContext.plan.id, chargedRequests: 0 };
  if (initialContext.plan.id === 'free') {
    if (Number(initialContext.user.free_limit_blocked) || getFreeTokenPool(initialContext.user.id) <= 0) {
      throw new WorkflowError('FREE_TOKEN_POOL_EXHAUSTED', 'Бесплатный пакет токенов исчерпан.', 429);
    }
    return { plan: 'free', chargedRequests: 0 };
  }
  return db.transaction(() => {
    const context = ensureUsage(user);
    const used = Math.max(0, Number(context.usage.general) || 0);
    if (used + 2 > context.plan.limits.general) {
      throw new WorkflowError('WORKFLOW_LIMIT_EXCEEDED', 'Дневной лимит тарифа недостаточен для агентного запуска.', 429, {
        key: 'general', limit: context.plan.limits.general, used, requested: 2
      });
    }
    const nextUsage = { ...context.usage, general: used + 2 };
    db.prepare(`
      UPDATE usage SET general = ?, usage_date = ?, reset_at = ? WHERE user_id = ?
    `).run(nextUsage.general, nextUsage.usage_date, nextUsage.reset_at || null, context.user.id);
    syncSubscriptionLimit({ user: context.user, plan: context.plan, usage: nextUsage });
    return { plan: context.plan.id, chargedRequests: 2, userId: context.user.id, usageDate: context.usage.usage_date };
  })();
}

function refundWorkflowBilling(billing) {
  if (!billing || billing.plan === 'free' || !billing.chargedRequests) return;
  db.transaction(() => {
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(billing.userId);
    if (!user) return;
    const context = ensureUsage(user);
    if (context.plan.id !== billing.plan || context.usage.usage_date !== billing.usageDate) return;
    const general = Math.max(0, (Number(context.usage.general) || 0) - billing.chargedRequests);
    const nextUsage = { ...context.usage, general };
    db.prepare(`
      UPDATE usage SET general = ?, usage_date = ?, reset_at = ? WHERE user_id = ?
    `).run(general, nextUsage.usage_date, nextUsage.reset_at || null, user.id);
    syncSubscriptionLimit({ user, plan: context.plan, usage: nextUsage });
  })();
}

function reserveWorkflowTokens(userId, amount) {
  return db.transaction(() => {
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    if (!user) throw new WorkflowError('UNAUTHORIZED', 'Аккаунт не найден.', 401);
    const context = ensureUsage(user);
    if (context.plan.id !== 'free') return null;
    const pool = getFreeTokenPool(userId);
    if (Number(user.free_limit_blocked) || pool < amount) {
      throw new WorkflowError('FREE_TOKEN_POOL_EXHAUSTED', 'Недостаточно бесплатных токенов для этого шага.', 429, {
        key: 'free_token_pool', limit: pool, requested: amount
      });
    }
    db.prepare('UPDATE subscriptions_and_limits SET free_token_pool = ?, updated_at = ? WHERE user_id = ?')
      .run(pool - amount, Date.now(), userId);
    return { userId, amount };
  })();
}

function settleWorkflowTokens(reservation, actualTokens, meta = {}) {
  if (!reservation) return;
  const actual = Math.max(0, Math.floor(Number(actualTokens) || 0));
  db.transaction(() => {
    const pool = getFreeTokenPool(reservation.userId);
    if (meta.status === 'error' || actual <= 0) {
      db.prepare('UPDATE subscriptions_and_limits SET free_token_pool = ?, updated_at = ? WHERE user_id = ?')
        .run(pool + reservation.amount, Date.now(), reservation.userId);
      return;
    }
    if (actual <= reservation.amount) {
      db.prepare('UPDATE subscriptions_and_limits SET free_token_pool = ?, updated_at = ? WHERE user_id = ?')
        .run(pool + reservation.amount - actual, Date.now(), reservation.userId);
      return;
    }
    const extra = actual - reservation.amount;
    if (pool < extra) {
      throw new WorkflowError('FREE_TOKEN_POOL_EXHAUSTED', 'Недостаточно бесплатных токенов для фактического использования.', 429, {
        key: 'free_token_pool', limit: pool, requested: extra
      });
    }
    db.prepare('UPDATE subscriptions_and_limits SET free_token_pool = ?, updated_at = ? WHERE user_id = ?')
      .run(pool - extra, Date.now(), reservation.userId);
  })();
}

function workflowRowPayload(row) {
  return {
    id: Number(row.id),
    title: row.title,
    graph: parseJson(row.graph_json, { nodes: [], edges: [] }),
    isPublished: Boolean(row.is_published),
    createdAt: Number(row.created_at) || Date.now(),
    updatedAt: Number(row.updated_at) || Date.now()
  };
}

function getOwnedWorkflow(userId, id) {
  const workflowId = Number(id);
  if (!Number.isSafeInteger(workflowId) || workflowId <= 0) return null;
  return db.prepare('SELECT * FROM agent_workflows WHERE id = ? AND user_id = ?').get(workflowId, userId) || null;
}

function workflowGraphFromRequest(body) {
  const graph = body && body.graph !== undefined ? body.graph : body && body.workflow && body.workflow.graph;
  const normalized = normalizeWorkflowGraph(graph);
  const serialized = JSON.stringify(normalized);
  if (Buffer.byteLength(serialized, 'utf8') > WORKFLOW_MAX_GRAPH_BYTES) {
    throw new WorkflowError('WORKFLOW_GRAPH_TOO_LARGE', 'Граф слишком большой.', 413);
  }
  return { graph: normalized, serialized };
}

function parseWorkflowAgentResponse(raw) {
  let text = '';
  let usage = null;
  const source = String(raw || '');
  const blocks = source.split(/\r?\n\r?\n|\r\r/);
  for (const block of blocks) {
    const data = block.split(/\r?\n|\r/).filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trim()).join('\n');
    if (!data || data === '[DONE]') continue;
    let payload;
    try { payload = JSON.parse(data); } catch { continue; }
    if (payload && payload.usage && typeof payload.usage === 'object') usage = payload.usage;
    const choices = payload && Array.isArray(payload.choices) ? payload.choices : [];
    for (const choice of choices) {
      const delta = choice && (choice.delta || choice.message);
      if (!delta) continue;
      if (typeof delta.content === 'string') text += delta.content;
      else if (Array.isArray(delta.content)) {
        text += delta.content.map((part) => part && typeof part.text === 'string' ? part.text : '').join('');
      }
    }
  }
  if (!text) {
    try {
      const payload = JSON.parse(source);
      const content = payload && payload.choices && payload.choices[0] && payload.choices[0].message && payload.choices[0].message.content;
      if (typeof content === 'string') text = content;
      if (payload && payload.usage && typeof payload.usage === 'object') usage = payload.usage;
    } catch {}
  }
  return { text, usage };
}

async function fetchWorkflowWorker(url, options, timeoutMs = 60000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1, timeoutMs));
  try {
    const response = await fetch(url, { ...options, signal: controller.signal });
    const raw = await response.text();
    return { response, raw };
  } finally {
    clearTimeout(timer);
  }
}

async function requestWorkflowAgent({ model, reasoningLevel, temperature, maxTokens, messages }, req, { timeoutMs = 60000 } = {}) {
  if (!GATEWAY_API_KEY) throw new WorkflowError('WORKFLOW_AGENT_UNAVAILABLE', 'Сервис агентных моделей не настроен.', 503);
  let url;
  try { url = new URL(WORKFLOW_WORKER_URL); } catch {
    throw new WorkflowError('WORKFLOW_AGENT_UNAVAILABLE', 'Сервис агентных моделей не настроен.', 503);
  }
  if (url.protocol !== 'https:') throw new WorkflowError('WORKFLOW_AGENT_UNAVAILABLE', 'Сервис агентных моделей не настроен.', 503);
  const { response, raw } = await fetchWorkflowWorker(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      Authorization: `Bearer ${req.sessionToken}`,
      'X-Gateway-Key': GATEWAY_API_KEY,
      'X-Quasar-Workflow': '1',
      Origin: 'https://myquasar.ru'
    },
    body: JSON.stringify({
      workflowRun: true,
      workflowModel: model,
      model,
      messages,
      reasoningLevel,
      temperature,
      max_tokens: maxTokens,
      stream: true
    })
  }, timeoutMs);
  if (!response.ok) {
    let message = 'Не удалось получить ответ модели.';
    try {
      const data = JSON.parse(raw);
      if (data && data.error && typeof data.error.message === 'string') message = data.error.message.slice(0, 300);
    } catch {}
    throw new WorkflowError('WORKFLOW_AGENT_ERROR', message, response.status || 502);
  }
  return parseWorkflowAgentResponse(raw);
}

async function requestWorkflowSearch(query, req, timeoutMs = 15000) {
  let url;
  try { url = new URL(WORKFLOW_WORKER_URL); } catch {
    throw new WorkflowError('WORKFLOW_SEARCH_UNAVAILABLE', 'Поиск не настроен.', 503);
  }
  if (url.protocol !== 'https:') throw new WorkflowError('WORKFLOW_SEARCH_UNAVAILABLE', 'Поиск не настроен.', 503);
  const { response, raw } = await fetchWorkflowWorker(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${req.sessionToken}`,
      Origin: 'https://myquasar.ru'
    },
    body: JSON.stringify({ action: 'webSearch', query })
  }, timeoutMs);
  let data = null;
  try { data = JSON.parse(raw); } catch {}
  if (!response.ok || !data || !Array.isArray(data.results)) {
    throw new WorkflowError('WORKFLOW_SEARCH_FAILED', 'Поиск не выполнен.', response.status || 502);
  }
  return data;
}

app.use('/api/workflows', (req, res, next) => {
  if (AGENT_STUDIO_ENABLED) return next();
  res.status(404).json({ error: { code: 'STUDIO_DISABLED', message: 'Конструктор агентов временно отключён.' } });
});

app.post('/api/workflows/run', requireAuth, asyncRoute(async (req, res) => {
  const body = objectValue(req.body) || {};
  let graph;
  if (body.workflowId !== undefined) {
    const row = getOwnedWorkflow(req.user.id, body.workflowId);
    if (!row) throw new WorkflowError('WORKFLOW_NOT_FOUND', 'Агентный workflow не найден.', 404);
    graph = parseJson(row.graph_json, null);
  } else {
    graph = body.graph;
  }
  const normalized = normalizeWorkflowGraph(graph);
  const input = String(body.input ?? body.text ?? '').slice(0, WORKFLOW_LIMITS.maxInputCharacters);
  if (body.images !== undefined && !Array.isArray(body.images)) {
    throw new WorkflowError('WORKFLOW_IMAGE_INVALID', 'Некорректный список изображений.', 400);
  }
  const inputImages = workflowImages(body.images);
  if (Array.isArray(body.images) && inputImages.length !== body.images.length) {
    throw new WorkflowError('WORKFLOW_IMAGE_INVALID', 'Можно передать до 4 изображений JPEG, PNG или WebP.', 400);
  }
  const billing = beginWorkflowBilling(req.user, normalized);
  let billingCompleted = false;
  const deadline = Date.now() + WORKFLOW_LIMITS.timeoutMs;
  res.status(200);
  res.set({
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no'
  });
  res.flushHeaders();
  let closed = false;
  res.on('close', () => { closed = true; });
  const send = (event) => {
    if (closed || res.writableEnded) return;
    const safeEvent = event.type === 'done'
      ? { type: 'done', output: event.output, usage: event.usage, steps: event.steps }
      : event;
    res.write(`event: ${safeEvent.type}\ndata: ${JSON.stringify(safeEvent)}\n\n`);
  };
  try {
    const plan = resolveUserPlan(req.user).plan.id;
    const readerBudget = Math.min(READER_MAX_CHARACTERS, READER_BUDGET_CHARACTERS[plan] || READER_BUDGET_CHARACTERS.free);
    const result = await runWorkflow(normalized, input, {
      onEvent: send,
      deadline,
      inputImages,
      runAgent: (agent) => requestWorkflowAgent(agent, req, { timeoutMs: Math.max(1, deadline - Date.now()) }),
      searchWeb: (query) => requestWorkflowSearch(query, req, Math.min(15000, Math.max(1, deadline - Date.now()))),
      readUrl: async (url) => fetchReaderPage(url, readerBudget),
      reserveTokens: (amount) => reserveWorkflowTokens(req.user.id, amount),
      settleTokens: (reservation, tokens, meta) => settleWorkflowTokens(reservation, tokens, meta)
    });
    if (!String(result.output || '').trim()) {
      throw new WorkflowError('WORKFLOW_EMPTY_RESPONSE', 'Агент вернул пустой финальный ответ.', 502);
    }
    billingCompleted = true;
  } catch (error) {
    if (!billingCompleted) {
      try { refundWorkflowBilling(billing); } catch (refundError) {}
    }
    const status = Number(error.status || error.statusCode) || 500;
    send({
      type: 'error',
      nodeId: error.nodeId || null,
      error: {
        code: error.code || 'WORKFLOW_FAILED',
        message: status >= 500 ? 'Внутренняя ошибка агентного запуска.' : String(error.message || 'Ошибка запуска.').slice(0, 500),
        status
      }
    });
  } finally {
    if (!res.writableEnded) res.end();
  }
}));

app.get('/api/workflows/models', requireAuth, (req, res) => {
  res.json({ models: WORKFLOW_MODELS, limits: WORKFLOW_LIMITS });
});

app.get('/api/workflows', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM agent_workflows WHERE user_id = ? ORDER BY updated_at DESC').all(req.user.id);
  res.json({ workflows: rows.map(workflowRowPayload) });
});

app.post('/api/workflows', requireAuth, (req, res) => {
  const body = objectValue(req.body) || {};
  const title = String(body.title || 'Мой агент').replace(/\s+/g, ' ').trim().slice(0, 200) || 'Мой агент';
  const { graph, serialized } = workflowGraphFromRequest(body);
  const now = Date.now();
  let id = body.id === undefined || body.id === null ? null : Number(body.id);
  let isPublished = body.isPublished === true ? 1 : 0;
  if (id !== null) {
    const existing = getOwnedWorkflow(req.user.id, id);
    if (!existing) throw new WorkflowError('WORKFLOW_NOT_FOUND', 'Агентный workflow не найден.', 404);
    if (body.isPublished === undefined) isPublished = existing.is_published ? 1 : 0;
    db.prepare(`
      UPDATE agent_workflows SET title = ?, graph_json = ?, is_published = ?, updated_at = ? WHERE id = ? AND user_id = ?
    `).run(title, serialized, isPublished, now, id, req.user.id);
  } else {
    const result = db.prepare(`
      INSERT INTO agent_workflows (user_id, title, graph_json, is_published, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(req.user.id, title, serialized, isPublished, now, now);
    id = Number(result.lastInsertRowid);
  }
  res.status(200).json({ workflow: workflowRowPayload(getOwnedWorkflow(req.user.id, id)) });
});

app.get('/api/workflows/:id', requireAuth, (req, res) => {
  const row = getOwnedWorkflow(req.user.id, req.params.id);
  if (!row) throw new WorkflowError('WORKFLOW_NOT_FOUND', 'Агентный workflow не найден.', 404);
  res.json({ workflow: workflowRowPayload(row) });
});

app.put('/api/workflows/:id', requireAuth, (req, res) => {
  const row = getOwnedWorkflow(req.user.id, req.params.id);
  if (!row) throw new WorkflowError('WORKFLOW_NOT_FOUND', 'Агентный workflow не найден.', 404);
  const body = objectValue(req.body) || {};
  const title = String(body.title || row.title).replace(/\s+/g, ' ').trim().slice(0, 200) || row.title;
  const { serialized } = workflowGraphFromRequest(body);
  const isPublished = body.isPublished === undefined ? Boolean(row.is_published) : body.isPublished === true;
  db.prepare(`
    UPDATE agent_workflows SET title = ?, graph_json = ?, is_published = ?, updated_at = ? WHERE id = ? AND user_id = ?
  `).run(title, serialized, isPublished ? 1 : 0, Date.now(), row.id, req.user.id);
  res.json({ workflow: workflowRowPayload(getOwnedWorkflow(req.user.id, row.id)) });
});

app.delete('/api/workflows/:id', requireAuth, (req, res) => {
  const row = getOwnedWorkflow(req.user.id, req.params.id);
  if (!row) throw new WorkflowError('WORKFLOW_NOT_FOUND', 'Агентный workflow не найден.', 404);
  db.prepare('DELETE FROM agent_workflows WHERE id = ? AND user_id = ?').run(row.id, req.user.id);
  res.json({ status: 'ok' });
});

app.post('/api/workflows/:id/publish', requireAuth, (req, res) => {
  const row = getOwnedWorkflow(req.user.id, req.params.id);
  if (!row) throw new WorkflowError('WORKFLOW_NOT_FOUND', 'Агентный workflow не найден.', 404);
  const graph = normalizeWorkflowGraph(parseJson(row.graph_json, null));
  const now = Date.now();
  const chatId = `agent-${row.id}`;
  const existing = db.prepare('SELECT * FROM chats WHERE user_id = ? AND id = ?').get(req.user.id, chatId);
  const previous = existing ? parseJson(existing.payload, {}) : {};
  const title = row.title || 'Мой агент';
  const payload = {
    ...previous,
    id: chatId,
    title,
    titleManual: true,
    createdAt: existing ? Number(existing.created_at) || now : now,
    updatedAt: now,
    pinned: false,
    favorite: false,
    projectId: null,
    messages: previous.messages || [],
    agentWorkflowId: row.id,
    agentWorkflow: graph
  };
  db.transaction(() => {
    db.prepare('UPDATE agent_workflows SET is_published = 1, updated_at = ? WHERE id = ? AND user_id = ?').run(now, row.id, req.user.id);
    db.prepare(`
      INSERT INTO chats (
        user_id, id, payload, created_at, updated_at, title, title_manual, pinned, favorite,
        project_id, mode, selected_model
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, id) DO UPDATE SET
        payload = excluded.payload, updated_at = excluded.updated_at, title = excluded.title,
        title_manual = excluded.title_manual, project_id = excluded.project_id
    `).run(
      req.user.id, chatId, JSON.stringify(payload), payload.createdAt, now, title, 1, 0, 0, null, 'quick', 'v1'
    );
  })();
  const chat = listChats(req.user.id).find((item) => item.id === chatId);
  res.json({ workflow: workflowRowPayload(getOwnedWorkflow(req.user.id, row.id)), chat });
});

app.post('/api/reader/fetch', requireAuth, asyncRoute(async (req, res) => {
  consumeReaderRateLimit(req.user.id);
  const body = objectValue(req.body) || {};
  const plan = resolveUserPlan(req.user).plan.id;
  const budget = Math.min(READER_MAX_CHARACTERS, READER_BUDGET_CHARACTERS[plan] || READER_BUDGET_CHARACTERS.free);
  const result = await fetchReaderPage(body.url, budget);
  res.json({ url: result.url, title: result.title || '', text: result.text });
}));

app.post('/api/consent', (req, res) => {
  const body = objectValue(req.body) || {};
  if (body.consent !== true && body.consentAccepted !== true) {
    throw httpError(400, 'CONSENT_REQUIRED', 'Подтвердите согласие на обработку персональных данных.');
  }
  const guestId = String(body.guestId || '').trim();
  if (guestId.length < 8 || guestId.length > 200 || /[\x00-\x20\x7f]/.test(guestId)) {
    throw httpError(400, 'VALIDATION_ERROR', 'Некорректный идентификатор гостя.');
  }
  const consentType = ['registration', 'payment', 'policy', 'other'].includes(body.consentType)
    ? body.consentType
    : 'registration';
  const offerVersion = String(body.offerVersion || OFFER_VERSION).replace(/\s+/g, ' ').trim().slice(0, 80) || OFFER_VERSION;
  const policyVersion = String(body.policyVersion || POLICY_VERSION).replace(/\s+/g, ' ').trim().slice(0, 80) || POLICY_VERSION;
  const consentText = String(body.consentText || 'Согласие гостя на обработку персональных данных.')
    .replace(/\s+/g, ' ').trim().slice(0, 5000);
  const now = new Date().toISOString();
  const requestedConsentDate = Date.parse(body.consentDate);
  const consentDate = Number.isFinite(requestedConsentDate) ? new Date(requestedConsentDate).toISOString() : now;
  const ip = String(req.ip || req.socket.remoteAddress || 'unknown').slice(0, 255);
  const userAgent = String(req.get('user-agent') || '').slice(0, 500);
  db.prepare(`
    INSERT OR IGNORE INTO consent_logs (
      user_id, guest_id, consent_date, consent_ip, consent_user_agent, consent_type,
      consent_offer_version, policy_version, consent_text, created_at
    ) VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(guestId, consentDate, ip, userAgent, consentType, offerVersion, policyVersion, consentText, now);
  res.status(201).json({ status: 'ok' });
});

app.use('/api', (req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'API-эндпоинт не найден.' } });
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = Number(error.status || error.statusCode) || 500;
  const publicReaderError = typeof error.code === 'string' && /^(?:READER_|PRIVATE_SITE_ADDRESS|UNSUPPORTED_READER_PORT|INVALID_READER_URL)/.test(error.code);
  const message = status >= 500 && !publicReaderError ? 'Внутренняя ошибка сервера.' : error.message;
  res.status(status).json({ error: { code: error.code || (status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_ERROR'), message } });
});

if (require.main === module) {
  const server = app.listen(PORT, HOST, () => {
    console.log(`Quasar API listening on http://${HOST}:${PORT}`);
  });
  const shutdown = () => server.close(() => {
    db.close();
    process.exit(0);
  });
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

const CONTEXT_VERBATIM_TOKEN_WINDOW = 4000;
const CONTEXT_COMPRESSION_RATIO = 8;
const CONTEXT_COMPRESSION_MIN_CHARACTERS = 80;
const CONTEXT_UNINFORMATIVE_PHRASES = new Set([
  'ок', 'окей', 'хорошо', 'хорош', 'давай', 'продолжай', 'продолжение',
  'понял', 'поняла', 'понятно', 'ага', 'угу', 'да', 'нет', 'спасибо',
  'благодарю', 'пожалуйста', 'сделай', 'сделано', 'сделай как сказано',
  'все понял', 'всё понял', 'все поняла', 'всё поняла', 'норм', 'нормально',
  'ничего', 'неважно', 'не важно', 'не надо', 'не нужно', 'оставь',
  'оставь как есть', 'лучше так', 'так лучше', 'ok', 'okay', 'sure', 'yes',
  'no', 'yep', 'yeah', 'thanks', 'thank you', 'continue', 'go on',
  'understood', 'done', 'fine', 'alright', 'nice', 'great', 'good',
  'no problem', 'never mind'
]);

function estimateTokens(text) {
  const value = text === undefined || text === null ? '' : String(text);
  return Math.ceil(value.length / 3.5);
}

function cloneContextValue(value) {
  if (Array.isArray(value)) return value.map(cloneContextValue);
  if (value && typeof value === 'object') {
    const copy = {};
    Object.keys(value).forEach((key) => {
      copy[key] = cloneContextValue(value[key]);
    });
    return copy;
  }
  return value;
}

function contextMessageText(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.map((part) => {
      if (typeof part === 'string') return part;
      if (!part || typeof part !== 'object') return '';
      if (part.type === 'image_url') return '[Пользователь прикреплял фото]';
      if (part.type === 'file' || part.type === 'attachment') {
        return part.name ? `[Прикреплён файл: ${part.name}]` : '[Прикреплён файл]';
      }
      return typeof part.text === 'string' ? part.text : '';
    }).filter(Boolean).join('\n');
  }
  return content === undefined || content === null ? '' : String(content);
}

function cloneContextMessage(message) {
  return { role: message.role, content: cloneContextValue(message.content) };
}

function stripContextAttachments(message) {
  const copy = cloneContextMessage(message);
  if (Array.isArray(copy.content)) {
    const parts = copy.content.filter((part) => {
      if (typeof part === 'string') return true;
      if (!part || typeof part !== 'object') return false;
      return part.type === 'text' || (!part.type && typeof part.text === 'string');
    });
    copy.content = parts.length ? parts : '';
  }
  return copy;
}

function isUninformativeContextMessage(text) {
  const normalized = String(text || '')
    .toLowerCase()
    .replace(/[.!?,;:'"«»…()\[\]{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized) return true;
  if (normalized.length > 50) return false;
  if (CONTEXT_UNINFORMATIVE_PHRASES.has(normalized)) return true;
  return /^(?:ок|окей|ага|угу|да|нет|норм|хорошо|давай|продолжай|спасибо|понял|поняла|сделай)(?:\s+(?:ок|окей|ага|угу|да|нет|норм|хорошо|давай|продолжай|спасибо|понял|поняла|сделай))*$/i.test(normalized);
}

function replaceContextCodeBlocks(text) {
  const marker = (rawLanguage, code) => {
    const language = String(rawLanguage || '').trim().split(/\s+/)[0] || 'text';
    const normalizedCode = String(code || '').replace(/\r\n/g, '\n').replace(/\n$/, '');
    const lines = normalizedCode ? normalizedCode.split('\n').length : 0;
    return `[Написан код: ${language}, ~${lines} строк]`;
  };
  return String(text || '')
    .replace(/```([^\n`]*)\r?\n([\s\S]*?)```/g, (_, language, code) => marker(language, code))
    .replace(/```([^`\n]*)```/g, (_, language, code) => marker(language, code));
}

function isImportantContextLine(line) {
  const trimmed = String(line || '').trim();
  if (!trimmed) return false;
  if (/^\[Написан код:/.test(trimmed)) return true;
  if (/^#{1,6}\s+/.test(trimmed)) return true;
  if (/^(?:[-*]|\d+[.)])\s+/.test(trimmed)) return true;
  return /правил|требован|обязател|обяз|нельзя|нужн|должн|важн|ключев|всегда|план|шаг|step|todo|task|rule|requirement|required|important|must|always|never/i.test(trimmed);
}

function shortenContextText(text, targetLength) {
  const original = String(text || '').trim();
  const target = Math.max(0, Math.floor(targetLength));
  if (original.length <= target) return original;
  if (!target) return '';
  const separator = '\n… ';
  const available = Math.max(1, target - separator.length);
  const headLength = Math.max(1, Math.floor(available * 0.6));
  const tailLength = Math.max(1, available - headLength);
  return `${original.slice(0, headLength).trimEnd()}${separator}${original.slice(-tailLength).trimStart()}`.slice(0, target);
}

function compressOldMessage(message) {
  if (!message || !['user', 'assistant'].includes(message.role)) return null;
  const stripped = stripContextAttachments(message);
  const text = contextMessageText(stripped.content).trim();
  if (!text || isUninformativeContextMessage(text)) return null;
  const withCodeMarkers = replaceContextCodeBlocks(text);
  const importantLines = [];
  const descriptiveLines = [];
  withCodeMarkers.split('\n').forEach((line) => {
    if (isImportantContextLine(line)) importantLines.push(line.trim());
    else descriptiveLines.push(line);
  });
  const targetLength = Math.max(
    CONTEXT_COMPRESSION_MIN_CHARACTERS,
    Math.floor(text.length / CONTEXT_COMPRESSION_RATIO)
  );
  const importantText = importantLines.join('\n').trim();
  const descriptiveText = shortenContextText(descriptiveLines.join('\n'), targetLength);
  const content = [importantText, descriptiveText].filter(Boolean).join('\n').trim();
  return content ? { role: message.role, content } : null;
}

function getContextVerbatimCount(messages) {
  const dialogue = (Array.isArray(messages) ? messages : []).filter((message) => message && message.role !== 'system');
  let tokens = 0;
  let count = 0;
  for (let index = dialogue.length - 1; index >= 0; index -= 1) {
    tokens += estimateTokens(contextMessageText(dialogue[index].content));
    count += 1;
    if (tokens >= CONTEXT_VERBATIM_TOKEN_WINDOW) break;
  }
  return count;
}

function compressMessagesForModel(messages) {
  if (!Array.isArray(messages)) return [];
  const cloned = messages
    .filter((message) => message && ['system', 'user', 'assistant'].includes(message.role))
    .map(cloneContextMessage);
  const dialogueIndices = [];
  cloned.forEach((message, index) => {
    if (message.role !== 'system') dialogueIndices.push(index);
  });
  if (!dialogueIndices.length) return cloned;
  const verbatimCount = getContextVerbatimCount(dialogueIndices.map((index) => cloned[index]));
  const verbatimIndices = new Set(dialogueIndices.slice(-verbatimCount));
  const lastDialogueIndex = dialogueIndices[dialogueIndices.length - 1];
  const result = [];
  cloned.forEach((message, index) => {
    if (message.role === 'system') {
      result.push(message);
      return;
    }
    if (index === lastDialogueIndex) {
      result.push(message);
      return;
    }
    if (verbatimIndices.has(index)) {
      const stripped = stripContextAttachments(message);
      if (contextMessageText(stripped.content).trim()) result.push(stripped);
      return;
    }
    const compressed = compressOldMessage(message);
    if (compressed) result.push(compressed);
  });
  return result;
}

module.exports = {
  app,
  db,
  DATA_DIR,
  DB_PATH,
  isPrivateReaderIp,
  parseReaderUrl,
  cleanReaderHtml,
  extractReaderTitle,
  compressReaderText,
  fetchReaderPage,
  READER_MAX_TOKENS,
  READER_COMPRESSION_RATIO,
  READER_MAX_CHARACTERS,
  READER_BUDGET_CHARACTERS,
  estimateTokens,
  compressOldMessage,
  compressMessagesForModel
};
