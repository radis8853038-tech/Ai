'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');

const PORT = Number.parseInt(process.env.PORT || '3000', 10);
const HOST = process.env.HOST || '127.0.0.1';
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
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const UPLOAD_WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const UPLOAD_MONTH_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_CHATS_PER_SYNC = 500;
const MAX_CHAT_JSON_BYTES = 2 * 1024 * 1024;
const USAGE_KEYS = ['general', 'coder', 'think', 'uploads'];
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
    consent_text TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE IF NOT EXISTS consent_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    consent_date TEXT NOT NULL,
    consent_ip TEXT NOT NULL,
    consent_user_agent TEXT NOT NULL DEFAULT '',
    consent_type TEXT NOT NULL DEFAULT 'registration',
    consent_offer_version TEXT NOT NULL,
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
`);

const userColumns = new Set(db.prepare('PRAGMA table_info(users)').all().map((column) => column.name));
const addUserColumn = (name, definition) => {
  if (!userColumns.has(name)) db.exec(`ALTER TABLE users ADD COLUMN ${name} ${definition}`);
};
addUserColumn('consent_user_agent', "TEXT NOT NULL DEFAULT ''");
addUserColumn('consent_type', "TEXT NOT NULL DEFAULT 'registration'");
addUserColumn('consent_text', "TEXT NOT NULL DEFAULT ''");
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

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function httpError(status, code, message) {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
}

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function validEmail(value) {
  return value.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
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
  return { user, plan: PLANS[planId] };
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
  return { user: resolved.user, plan, usage };
}

function getProfileData(user) {
  const context = ensureUsage(user);
  const { plan, usage } = context;
  const used = Object.fromEntries(USAGE_KEYS.map((key) => [key, Math.max(0, Number(usage[key]) || 0)]));
  const remaining = Object.fromEntries(USAGE_KEYS.map((key) => [key, Math.max(0, plan.limits[key] - used[key])]));
  const limits = { ...plan.limits, photo: plan.limits.uploads };
  const remainingWithPhoto = { ...remaining, photo: remaining.uploads };
  const profile = {
    id: context.user.id,
    email: context.user.email,
    name: context.user.name,
    plan: plan.id,
    planId: plan.id,
    planName: plan.name,
    subscriptionExpiresAt: Number(context.user.subscription_expires_at) || null,
    createdAt: context.user.created_at,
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
    subscriptionExpiresAt: profile.subscriptionExpiresAt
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
           s.expires_at AS session_expires_at
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?
  `).get(tokenHash);
  if (!user || Number(user.session_expires_at) <= Date.now()) {
    if (user) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Сессия истекла. Войдите снова.' } });
  }
  req.user = user;
  req.sessionTokenHash = tokenHash;
  next();
}

function listChats(userId) {
  return db.prepare('SELECT payload FROM chats WHERE user_id = ? ORDER BY updated_at DESC').all(userId)
    .map((row) => JSON.parse(row.payload));
}

function getMemoryState(userId) {
  const rows = db.prepare(`
    SELECT id, category, value, created_at, updated_at, deleted_at
    FROM memory WHERE user_id = ? ORDER BY updated_at DESC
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

app.get('/api/health', (req, res) => {
  db.prepare('SELECT 1 AS ok').get();
  res.json({ status: 'ok', db: 'connected' });
});

app.post('/api/auth/register', asyncRoute(async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const email = normalizeEmail(body.email);
  const name = String(body.name || '').replace(/\s+/g, ' ').trim();
  const password = String(body.password || '');
  const consentAccepted = body.consent === true || body.consentAccepted === true;
  if (!validEmail(email)) throw httpError(400, 'VALIDATION_ERROR', 'Введите корректный email.');
  if (!name || name.length > 40) throw httpError(400, 'VALIDATION_ERROR', 'Введите имя длиной от 1 до 40 символов.');
  if (password.length < 8 || password.length > 256) {
    throw httpError(400, 'VALIDATION_ERROR', 'Пароль должен содержать от 8 до 256 символов.');
  }
  if (!consentAccepted) {
    throw httpError(400, 'CONSENT_REQUIRED', 'Подтвердите согласие на обработку персональных данных.');
  }
  if (db.prepare('SELECT id FROM users WHERE email = ?').get(email)) {
    throw httpError(409, 'EMAIL_EXISTS', 'Аккаунт с этой почтой уже существует.');
  }
  const passwordHash = await bcrypt.hash(password, 12);
  const now = new Date().toISOString();
  const ip = String(req.ip || req.socket.remoteAddress || 'unknown').slice(0, 255);
  const userAgent = String(req.get('user-agent') || '').slice(0, 500);
  const consentType = body.consentType === 'payment' ? 'payment' : 'registration';
  const consentText = String(body.consentText || 'Согласие на обработку персональных данных при регистрации.')
    .replace(/\s+/g, ' ').trim().slice(0, 5000);
  const user = db.transaction(() => {
    const result = db.prepare(`
      INSERT INTO users (
        email, name, password_hash, plan, subscription_expires_at, created_at, updated_at,
        consent_date, consent_ip, consent_offer_version, consent_user_agent, consent_type, consent_text
      ) VALUES (?, ?, ?, 'free', NULL, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(email, name, passwordHash, now, now, now, ip, OFFER_VERSION, userAgent, consentType, consentText);
    const userId = Number(result.lastInsertRowid);
    db.prepare(`
      INSERT INTO usage (user_id, plan, general, coder, think, uploads, usage_date, reset_at)
      VALUES (?, 'free', 0, 0, 0, 0, ?, NULL)
    `).run(userId, todayKey());
    db.prepare(`
      INSERT INTO consent_logs (
        user_id, consent_date, consent_ip, consent_user_agent, consent_type,
        consent_offer_version, consent_text, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(userId, now, ip, userAgent, consentType, OFFER_VERSION, consentText, now);
    return db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  })();
  sendProfile(res, user, createSession(user.id), 201);
}));

app.post('/api/auth/login', asyncRoute(async (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const email = normalizeEmail(body.email);
  const password = String(body.password || '');
  if (!validEmail(email) || !password) {
    throw httpError(400, 'VALIDATION_ERROR', 'Введите email и пароль.');
  }
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  const passwordMatches = user ? await bcrypt.compare(password, user.password_hash) : false;
  if (!passwordMatches) {
    throw httpError(401, 'INVALID_CREDENTIALS', 'Неверная почта или пароль.');
  }
  sendProfile(res, user, createSession(user.id));
}));

app.get('/api/user/me', requireAuth, (req, res) => {
  sendProfile(res, req.user);
});

app.post('/api/user/consume', requireAuth, (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  if (body.mode !== undefined && !['quick', 'think'].includes(body.mode)) {
    throw httpError(400, 'VALIDATION_ERROR', 'Неизвестный режим запроса.');
  }
  if (body.model !== undefined && !['v1', 'coder'].includes(body.model)) {
    throw httpError(400, 'VALIDATION_ERROR', 'Неизвестная модель запроса.');
  }
  const mode = body.mode || 'quick';
  const model = body.model || 'v1';
  const rawUploads = Array.isArray(body.attachments) ? body.attachments.length : body.uploads ?? body.attachments ?? 0;
  const uploads = Number(rawUploads) || 0;
  if (!Number.isInteger(uploads) || uploads < 0 || uploads > 10) {
    throw httpError(400, 'VALIDATION_ERROR', 'Некорректное количество вложений.');
  }
  const increments = { general: 0, coder: 0, think: 0, uploads };
  if (model === 'coder') increments.coder += 1;
  if (mode === 'think') increments.think += 1;
  if (model !== 'coder' && mode !== 'think') increments.general += 1;
  const result = db.transaction(() => {
    const context = ensureUsage(req.user);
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
    if (uploads > 0) {
      const now = Date.now();
      const insertEvent = db.prepare('INSERT INTO upload_events (user_id, created_at, event_key) VALUES (?, ?, ?)');
      for (let index = 0; index < uploads; index += 1) insertEvent.run(req.user.id, now, crypto.randomUUID());
      db.prepare('DELETE FROM upload_events WHERE user_id = ? AND created_at < ?').run(req.user.id, now - UPLOAD_MONTH_MS);
    }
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
      const id = chat.id.trim();
      const payload = JSON.stringify({ ...chat, id });
      if (Buffer.byteLength(payload, 'utf8') > MAX_CHAT_JSON_BYTES) {
        throw httpError(413, 'CHAT_TOO_LARGE', 'Размер чата превышает допустимый лимит.');
      }
      const updatedAt = Number(chat.updatedAt) || now;
      const createdAt = Number(chat.createdAt) || now;
      const existing = db.prepare('SELECT created_at, updated_at FROM chats WHERE user_id = ? AND id = ?')
        .get(req.user.id, id);
      if (existing && updatedAt < Number(existing.updated_at)) continue;
      db.prepare(`
        INSERT INTO chats (user_id, id, payload, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(user_id, id) DO UPDATE SET
          payload = excluded.payload,
          created_at = excluded.created_at,
          updated_at = excluded.updated_at
      `).run(req.user.id, id, payload, existing ? Number(existing.created_at) || createdAt : createdAt, updatedAt);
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
      const existing = db.prepare('SELECT created_at, updated_at, deleted_at FROM memory WHERE user_id = ? AND id = ?')
        .get(req.user.id, id);
      if (existing && existing.deleted_at && updatedAt <= Number(existing.deleted_at)) continue;
      if (existing && updatedAt < Number(existing.updated_at)) continue;
      db.prepare(`
        INSERT INTO memory (user_id, id, category, value, created_at, updated_at, deleted_at)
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
      const existing = db.prepare('SELECT updated_at, deleted_at FROM memory WHERE user_id = ? AND id = ?')
        .get(req.user.id, id);
      const deletedAt = Math.max(now, Number(existing && existing.updated_at) || 0, Number(existing && existing.deleted_at) || 0);
      if (existing) {
        db.prepare('UPDATE memory SET deleted_at = ?, updated_at = ? WHERE user_id = ? AND id = ?')
          .run(deletedAt, deletedAt, req.user.id, id);
      } else {
        db.prepare(`
          INSERT INTO memory (user_id, id, category, value, created_at, updated_at, deleted_at)
          VALUES (?, ?, '', '', ?, ?, ?)
        `).run(req.user.id, id, deletedAt, deletedAt, deletedAt);
      }
    }
  })();
  res.json(getMemoryState(req.user.id));
});

app.use('/api', (req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'API-эндпоинт не найден.' } });
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = Number(error.status || error.statusCode) || 500;
  const message = status >= 500 ? 'Внутренняя ошибка сервера.' : error.message;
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

module.exports = { app, db, DATA_DIR, DB_PATH };
