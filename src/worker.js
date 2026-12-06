// Día a día: the Cloudflare Worker.
// Serves the API, the audio files and the content library. The app's own
// HTML, CSS and JS are static assets served by Cloudflare directly.

import { VERSION } from '../public/js/version.js';

const SESSION_DAYS = 180;
const MAX_LOGIN_FAILS = 8;          // per IP, per 15 minutes
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const BACKUPS_TO_KEEP = 12;
const MAX_AUDIO_BYTES = 2 * 1024 * 1024;
const MAX_BODY_BYTES = 5 * 1024 * 1024;

// Every table that holds your data, and its columns. Used by export, restore
// and the weekly backup, so a new column only needs adding here.
const TABLES = {
  scenarios: ['id', 'title', 'title_es', 'summary', 'position', 'last_used_at', 'plays', 'created_at'],
  scripts: ['id', 'scenario_id', 'title', 'kind', 'lines', 'created_at'],
  sentences: ['id', 'es', 'en', 'scenario_id', 'speaker', 'source', 'note', 'has_audio', 'created_at'],
  progress: ['sentence_id', 'reps', 'lapses', 'ease', 'interval_days', 'due_at', 'last_at'],
  activity: ['day', 'seconds', 'reviews', 'conversations'],
  settings: ['key', 'value'],
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });

export default {
  async fetch(request, env, ctx) {
    try {
      return await route(request, env, ctx);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      console.error(err);
      return json({ error: 'Something went wrong on the server.' }, 500);
    }
  },

  // Weekly backup (see [triggers] in wrangler.toml).
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runBackup(env));
  },
};

// ---------------------------------------------------------------- routing

async function route(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  if (path === '/api/version') return json({ version: VERSION });

  if (!env.APP_PASSPHRASE) {
    throw new HttpError(503, 'The app has no passphrase yet. Set the APP_PASSPHRASE secret, then reload.');
  }

  if (path === '/api/login' && method === 'POST') return login(request, env, url);
  if (path === '/api/logout' && method === 'POST') {
    return json({ ok: true }, 200, { 'set-cookie': sessionCookie('', 0, url) });
  }

  if (!(await isAuthed(request, env))) throw new HttpError(401, 'Sign in first.');
  if (method !== 'GET' && method !== 'HEAD') checkOrigin(request, url);

  // Signed-in static content: the script library kept in the repo.
  if (path.startsWith('/content/')) return env.ASSETS.fetch(request);

  if (path.startsWith('/audio/') && method === 'GET') return getAudio(request, env, path.slice(7));

  if (path === '/api/state' && method === 'GET') return json(await getState(env));
  if (path === '/api/import' && method === 'POST') return json(await importContent(env, await body(request)));
  if (path === '/api/sentences' && method === 'POST') return json(await addSentence(env, await body(request)));
  if (path === '/api/progress' && method === 'POST') return json(await saveProgress(env, await body(request)));
  if (path === '/api/activity' && method === 'POST') return json(await addActivity(env, await body(request)));
  if (path === '/api/settings' && method === 'PUT') return json(await saveSettings(env, await body(request)));
  if (path === '/api/export' && method === 'GET') return exportAll(env);
  if (path === '/api/restore' && method === 'POST') return json(await restoreAll(env, await body(request)));
  if (path === '/api/reset-progress' && method === 'POST') return json(await resetProgress(env));
  if (path === '/api/backup' && method === 'POST') return json(await runBackup(env));
  if (path === '/api/audio-missing' && method === 'GET') return json(await audioMissing(env));

  let m;
  if ((m = path.match(/^\/api\/sentences\/([a-f0-9]{6,32})$/))) {
    if (method === 'PATCH') return json(await editSentence(env, m[1], await body(request)));
    if (method === 'DELETE') return json(await deleteSentence(env, m[1]));
  }
  if ((m = path.match(/^\/api\/scenarios\/([a-z0-9-]{1,60})\/used$/)) && method === 'POST') {
    await env.DB.prepare('UPDATE scenarios SET last_used_at = ?, plays = plays + 1 WHERE id = ?')
      .bind(Date.now(), m[1]).run();
    return json({ ok: true });
  }
  if ((m = path.match(/^\/api\/audio\/([a-f0-9]{6,32})$/)) && method === 'PUT') return putAudio(request, env, m[1]);

  throw new HttpError(404, 'Not found.');
}

async function body(request) {
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) throw new HttpError(413, 'That is too large to send in one go.');
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'That is not valid JSON. Check for a missing comma, quote or bracket.');
  }
}

// ---------------------------------------------------------------- sign-in

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');

// The signing key is derived from the passphrase, so changing the passphrase
// signs every device out.
async function sign(env, message) {
  const raw = await crypto.subtle.digest('SHA-256', enc.encode('dia-a-dia/session/v1:' + env.APP_PASSPHRASE));
  const key = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(message)));
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Compare signatures of both values, so neither length nor content leaks through timing.
async function passphraseMatches(env, given) {
  if (typeof given !== 'string' || !given) return false;
  const [a, b] = await Promise.all([sign(env, 'pw:' + given), sign(env, 'pw:' + env.APP_PASSPHRASE)]);
  return safeEqual(a, b);
}

function sessionCookie(value, maxAgeSeconds, url) {
  const secure = url.protocol === 'https:' ? ' Secure;' : '';
  return `sid=${value}; Path=/; HttpOnly;${secure} SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

async function isAuthed(request, env) {
  // Scripts (for example the audio generator) send the passphrase as a bearer token.
  const auth = request.headers.get('authorization') || '';
  if (auth.startsWith('Bearer ')) return passphraseMatches(env, auth.slice(7));

  const cookie = (request.headers.get('cookie') || '').match(/(?:^|;\s*)sid=([^;]+)/);
  if (!cookie) return false;
  const [expires, signature] = cookie[1].split('.');
  if (!expires || !signature || !(Number(expires) > Date.now())) return false;
  return safeEqual(signature, await sign(env, 'session:' + expires));
}

// A signed-in browser only ever calls the API from the app's own pages.
function checkOrigin(request, url) {
  const origin = request.headers.get('origin');
  if (origin && origin !== url.origin) throw new HttpError(403, 'Request came from another site.');
}

async function login(request, env, url) {
  checkOrigin(request, url);
  const ip = request.headers.get('cf-connecting-ip') || 'unknown';
  const now = Date.now();
  const recent = await env.DB.prepare('SELECT COUNT(*) AS n FROM login_attempts WHERE ip = ? AND at > ?')
    .bind(ip, now - LOGIN_WINDOW_MS).first('n');
  if (recent >= MAX_LOGIN_FAILS) throw new HttpError(429, 'Too many wrong attempts. Wait 15 minutes and try again.');

  const { passphrase } = await body(request);
  if (!(await passphraseMatches(env, passphrase))) {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO login_attempts (ip, at) VALUES (?, ?)').bind(ip, now),
      env.DB.prepare('DELETE FROM login_attempts WHERE at < ?').bind(now - 24 * 60 * 60 * 1000),
    ]);
    throw new HttpError(401, 'That passphrase is not right.');
  }
  const expires = now + SESSION_DAYS * 86400000;
  const token = `${expires}.${await sign(env, 'session:' + expires)}`;
  return json({ ok: true }, 200, { 'set-cookie': sessionCookie(token, SESSION_DAYS * 86400, url) });
}

// ---------------------------------------------------------------- reading

async function getState(env) {
  const [scenarios, scripts, sentences, activity, settings] = await env.DB.batch([
    env.DB.prepare('SELECT * FROM scenarios ORDER BY position, title'),
    env.DB.prepare('SELECT * FROM scripts ORDER BY kind, title'),
    env.DB.prepare(
      `SELECT s.*, p.reps, p.lapses, p.ease, p.interval_days, p.due_at, p.last_at
         FROM sentences s LEFT JOIN progress p ON p.sentence_id = s.id
        ORDER BY s.created_at, s.rowid`
    ),
    env.DB.prepare('SELECT * FROM activity ORDER BY day DESC LIMIT 400'),
    env.DB.prepare('SELECT * FROM settings'),
  ]);
  return {
    version: VERSION,
    hasFileStorage: Boolean(env.FILES),
    scenarios: scenarios.results,
    scripts: scripts.results.map((s) => ({ ...s, lines: JSON.parse(s.lines) })),
    sentences: sentences.results,
    activity: activity.results,
    settings: Object.fromEntries(settings.results.map((r) => [r.key, safeParse(r.value)])),
  };
}

function safeParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

// ---------------------------------------------------------------- content

const clean = (value, max = 600) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const isSlug = (value) => typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,59}$/.test(value);

// Same Spanish text, same id. Case and spacing differences do not count.
export async function sentenceId(es) {
  const normal = es.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
  return hex(await crypto.subtle.digest('SHA-256', enc.encode(normal))).slice(0, 12);
}

// Rows travel to SQLite as one JSON parameter and are unpacked with json_each,
// so an import is a handful of queries however many rows it holds.
function fromJson(columns) {
  return columns.map((c) => `json_extract(j.value, '$.${c}')`).join(', ');
}

// Import format "spanish-app/v1". Documented in docs/IMPORT_FORMAT.md.
async function importContent(env, data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new HttpError(400, 'The import should be one JSON object with scenarios, scripts or sentences.');
  }
  if (data.format && data.format !== 'spanish-app/v1') {
    throw new HttpError(400, `Unknown format "${data.format}". This app reads "spanish-app/v1".`);
  }
  const list = (name) => {
    const value = data[name] ?? [];
    if (!Array.isArray(value)) throw new HttpError(400, `"${name}" should be a list.`);
    return value;
  };
  const now = Date.now();
  const known = new Set(
    (await env.DB.prepare('SELECT id FROM scenarios').all()).results.map((r) => r.id)
  );

  const scenarios = list('scenarios').map((s, i) => {
    if (!isSlug(s?.id)) throw new HttpError(400, `Scenario ${i + 1} needs an "id" in lower-case letters, numbers and hyphens.`);
    if (!clean(s.title)) throw new HttpError(400, `Scenario "${s.id}" needs a "title".`);
    known.add(s.id);
    return {
      id: s.id,
      title: clean(s.title, 80),
      title_es: clean(s.title_es, 80),
      summary: clean(s.summary, 300),
      position: Number.isFinite(s.position) ? Math.round(s.position) : null,
      created_at: now,
    };
  });

  const needScenario = (id, what) => {
    if (!known.has(id)) {
      throw new HttpError(400, `${what} refers to scenario "${id}", which does not exist. Add it under "scenarios" first.`);
    }
  };

  const sentences = new Map();
  const addRow = async (line, scenario, speaker, source, what) => {
    const es = clean(line?.es);
    if (!es) throw new HttpError(400, `${what} is missing its Spanish text ("es").`);
    const id = await sentenceId(es);
    if (!sentences.has(id)) {
      sentences.set(id, {
        id, es, en: clean(line.en), scenario_id: scenario, speaker, source, note: clean(line.note, 300), created_at: now,
      });
    }
    return id;
  };

  const scripts = [];
  for (const [i, script] of list('scripts').entries()) {
    if (!isSlug(script?.id)) throw new HttpError(400, `Script ${i + 1} needs an "id" in lower-case letters, numbers and hyphens.`);
    const what = `Script "${script.id}"`;
    needScenario(script.scenario, what);
    if (!clean(script.title)) throw new HttpError(400, `${what} needs a "title".`);
    const kind = script.kind ?? 'main';
    if (kind !== 'main' && kind !== 'variant') throw new HttpError(400, `${what}: "kind" should be "main" or "variant".`);
    if (!Array.isArray(script.lines) || script.lines.length < 2) throw new HttpError(400, `${what} needs at least two lines.`);
    const lines = [];
    for (const [n, line] of script.lines.entries()) {
      if (line?.who !== 'them' && line?.who !== 'me') {
        throw new HttpError(400, `${what}, line ${n + 1}: "who" should be "them" or "me".`);
      }
      const sid = await addRow(line, script.scenario, line.who, 'script', `${what}, line ${n + 1}`);
      lines.push({ who: line.who, es: clean(line.es), en: clean(line.en), sid });
    }
    if (!lines.some((l) => l.who === 'me')) throw new HttpError(400, `${what} has no lines for you to say ("who": "me").`);
    scripts.push({
      id: script.id, scenario_id: script.scenario, title: clean(script.title, 100), kind,
      lines: JSON.stringify(lines), created_at: now,
    });
  }

  for (const [i, s] of list('sentences').entries()) {
    const what = `Sentence ${i + 1}`;
    const scenario = s?.scenario ?? null;
    if (scenario !== null) needScenario(scenario, what);
    await addRow(s, scenario, s.who === 'them' ? 'them' : 'me', 'import', what);
  }

  const statements = [];
  if (scenarios.length) {
    statements.push(env.DB.prepare(
      `INSERT INTO scenarios (id, title, title_es, summary, position, created_at)
       SELECT json_extract(j.value, '$.id'), json_extract(j.value, '$.title'),
              json_extract(j.value, '$.title_es'), json_extract(j.value, '$.summary'),
              COALESCE(json_extract(j.value, '$.position'),
                       (SELECT position FROM scenarios x WHERE x.id = json_extract(j.value, '$.id')), 100),
              json_extract(j.value, '$.created_at')
         FROM json_each(?) j WHERE true
       ON CONFLICT (id) DO UPDATE SET title = excluded.title, title_es = excluded.title_es,
              summary = excluded.summary, position = excluded.position`
    ).bind(JSON.stringify(scenarios)));
  }
  if (scripts.length) {
    const cols = ['id', 'scenario_id', 'title', 'kind', 'lines', 'created_at'];
    statements.push(env.DB.prepare(
      `INSERT INTO scripts (${cols.join(', ')}) SELECT ${fromJson(cols)} FROM json_each(?) j WHERE true
       ON CONFLICT (id) DO UPDATE SET scenario_id = excluded.scenario_id, title = excluded.title,
              kind = excluded.kind, lines = excluded.lines`
    ).bind(JSON.stringify(scripts)));
  }
  if (sentences.size) {
    const cols = ['id', 'es', 'en', 'scenario_id', 'speaker', 'source', 'note', 'created_at'];
    statements.push(env.DB.prepare(
      `INSERT INTO sentences (${cols.join(', ')}) SELECT ${fromJson(cols)} FROM json_each(?) j WHERE true
       ON CONFLICT (id) DO UPDATE SET
              en = CASE WHEN excluded.en <> '' THEN excluded.en ELSE sentences.en END,
              note = CASE WHEN excluded.note <> '' THEN excluded.note ELSE sentences.note END,
              scenario_id = COALESCE(sentences.scenario_id, excluded.scenario_id)`
    ).bind(JSON.stringify([...sentences.values()])));
  }
  if (!statements.length) throw new HttpError(400, 'There was nothing to import. Expected "scenarios", "scripts" or "sentences".');
  await env.DB.batch(statements);
  return { ok: true, scenarios: scenarios.length, scripts: scripts.length, sentences: sentences.size };
}

async function addSentence(env, data) {
  const es = clean(data?.es);
  if (!es) throw new HttpError(400, 'Type the Spanish first.');
  const scenario = data.scenario || null;
  if (scenario) {
    const found = await env.DB.prepare('SELECT id FROM scenarios WHERE id = ?').bind(scenario).first();
    if (!found) throw new HttpError(400, 'That scenario no longer exists.');
  }
  const id = await sentenceId(es);
  const existing = await env.DB.prepare('SELECT id FROM sentences WHERE id = ?').bind(id).first();
  if (existing) throw new HttpError(409, 'You have already saved that sentence.');
  const row = {
    id, es, en: clean(data.en), scenario_id: scenario, speaker: data.who === 'them' ? 'them' : 'me',
    source: 'quick', note: clean(data.note, 300), has_audio: 0, created_at: Date.now(),
  };
  await env.DB.prepare(
    `INSERT INTO sentences (id, es, en, scenario_id, speaker, source, note, has_audio, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
  ).bind(row.id, row.es, row.en, row.scenario_id, row.speaker, row.source, row.note, row.created_at).run();
  return { ok: true, sentence: row };
}

async function editSentence(env, id, data) {
  await env.DB.prepare('UPDATE sentences SET en = ?, note = ? WHERE id = ?')
    .bind(clean(data?.en), clean(data?.note, 300), id).run();
  return { ok: true };
}

async function deleteSentence(env, id) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sentences WHERE id = ?').bind(id),
    env.DB.prepare('DELETE FROM progress WHERE sentence_id = ?').bind(id),
  ]);
  if (env.FILES) await env.FILES.delete(`audio/${id}`);
  return { ok: true };
}

// ---------------------------------------------------------------- progress

async function saveProgress(env, data) {
  const rows = (Array.isArray(data?.rows) ? data.rows : []).slice(0, 500).map((r) => ({
    sentence_id: String(r.sentence_id || ''),
    reps: Math.max(0, Math.round(Number(r.reps) || 0)),
    lapses: Math.max(0, Math.round(Number(r.lapses) || 0)),
    ease: Math.min(3, Math.max(1.3, Number(r.ease) || 2.3)),
    interval_days: Math.max(0, Number(r.interval_days) || 0),
    due_at: Math.round(Number(r.due_at) || Date.now()),
    last_at: Math.round(Number(r.last_at) || Date.now()),
  })).filter((r) => r.sentence_id);
  if (!rows.length) return { ok: true, saved: 0 };
  const cols = TABLES.progress;
  await env.DB.prepare(
    `INSERT INTO progress (${cols.join(', ')}) SELECT ${fromJson(cols)} FROM json_each(?) j WHERE true
     ON CONFLICT (sentence_id) DO UPDATE SET reps = excluded.reps, lapses = excluded.lapses, ease = excluded.ease,
            interval_days = excluded.interval_days, due_at = excluded.due_at, last_at = excluded.last_at`
  ).bind(JSON.stringify(rows)).run();
  return { ok: true, saved: rows.length };
}

async function addActivity(env, data) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data?.day || '')) throw new HttpError(400, 'Activity needs a day like 2026-12-06.');
  const amount = (value, max) => Math.min(max, Math.max(0, Math.round(Number(value) || 0)));
  await env.DB.prepare(
    `INSERT INTO activity (day, seconds, reviews, conversations) VALUES (?, ?, ?, ?)
     ON CONFLICT (day) DO UPDATE SET seconds = seconds + excluded.seconds,
            reviews = reviews + excluded.reviews, conversations = conversations + excluded.conversations`
  ).bind(data.day, amount(data.seconds, 3600), amount(data.reviews, 1000), amount(data.conversations, 100)).run();
  return { ok: true };
}

async function saveSettings(env, data) {
  const rows = Object.entries(data || {}).slice(0, 40)
    .filter(([key]) => /^[a-zA-Z]{1,40}$/.test(key))
    .map(([key, value]) => ({ key, value: JSON.stringify(value).slice(0, 2000) }));
  if (rows.length) {
    await env.DB.prepare(
      `INSERT INTO settings (key, value) SELECT ${fromJson(['key', 'value'])} FROM json_each(?) j WHERE true
       ON CONFLICT (key) DO UPDATE SET value = excluded.value`
    ).bind(JSON.stringify(rows)).run();
  }
  return { ok: true };
}

async function resetProgress(env) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM progress'),
    env.DB.prepare('DELETE FROM activity'),
    env.DB.prepare('UPDATE scenarios SET last_used_at = NULL, plays = 0'),
  ]);
  return { ok: true };
}

// ---------------------------------------------------------------- backups

async function dump(env) {
  const names = Object.keys(TABLES);
  const results = await env.DB.batch(names.map((n) => env.DB.prepare(`SELECT ${TABLES[n].join(', ')} FROM ${n}`)));
  return {
    format: 'spanish-app-backup/v1',
    version: VERSION,
    exported_at: new Date().toISOString(),
    tables: Object.fromEntries(names.map((n, i) => [n, results[i].results])),
  };
}

async function exportAll(env) {
  const data = await dump(env);
  return new Response(JSON.stringify(data, null, 1), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': `attachment; filename="dia-a-dia-backup-${data.exported_at.slice(0, 10)}.json"`,
      'cache-control': 'no-store',
    },
  });
}

// Replaces everything with the contents of a backup file.
async function restoreAll(env, data) {
  if (data?.format !== 'spanish-app-backup/v1' || typeof data.tables !== 'object') {
    throw new HttpError(400, 'That is not a backup file from this app.');
  }
  const statements = [];
  for (const [name, cols] of Object.entries(TABLES)) {
    const rows = Array.isArray(data.tables[name]) ? data.tables[name] : [];
    statements.push(env.DB.prepare(`DELETE FROM ${name}`));
    for (let i = 0; i < rows.length; i += 400) {
      statements.push(env.DB.prepare(
        `INSERT INTO ${name} (${cols.join(', ')}) SELECT ${fromJson(cols)} FROM json_each(?) j`
      ).bind(JSON.stringify(rows.slice(i, i + 400))));
    }
  }
  await env.DB.batch(statements);
  return { ok: true };
}

async function runBackup(env) {
  if (!env.FILES) return { ok: false, reason: 'File storage is not set up, so there is nowhere to keep backups.' };
  const data = await dump(env);
  const key = `backups/backup-${data.exported_at.slice(0, 10)}.json`;
  await env.FILES.put(key, JSON.stringify(data), { httpMetadata: { contentType: 'application/json' } });
  const all = (await env.FILES.list({ prefix: 'backups/' })).objects.map((o) => o.key).sort();
  const old = all.slice(0, Math.max(0, all.length - BACKUPS_TO_KEEP));
  if (old.length) await env.FILES.delete(old);
  return { ok: true, key, kept: all.length - old.length };
}

// ---------------------------------------------------------------- audio

async function audioMissing(env) {
  const rows = await env.DB.prepare('SELECT id, es FROM sentences WHERE has_audio = 0 ORDER BY created_at').all();
  return { sentences: rows.results };
}

async function putAudio(request, env, id) {
  if (!env.FILES) throw new HttpError(503, 'File storage is not set up.');
  const found = await env.DB.prepare('SELECT id FROM sentences WHERE id = ?').bind(id).first();
  if (!found) throw new HttpError(404, 'No sentence with that id.');
  const bytes = await request.arrayBuffer();
  if (!bytes.byteLength || bytes.byteLength > MAX_AUDIO_BYTES) throw new HttpError(413, 'Audio should be under 2 MB.');
  const type = request.headers.get('content-type') || 'audio/mp4';
  if (!type.startsWith('audio/')) throw new HttpError(415, 'Send an audio file.');
  await env.FILES.put(`audio/${id}`, bytes, { httpMetadata: { contentType: type } });
  await env.DB.prepare('UPDATE sentences SET has_audio = 1 WHERE id = ?').bind(id).run();
  return json({ ok: true });
}

// Safari will only play audio from a server that honours byte-range requests.
async function getAudio(request, env, id) {
  if (!env.FILES || !/^[a-f0-9]{6,32}$/.test(id)) throw new HttpError(404, 'No audio.');
  const object = await env.FILES.get(`audio/${id}`, { range: request.headers });
  if (!object) throw new HttpError(404, 'No audio.');
  const headers = new Headers({
    'content-type': object.httpMetadata?.contentType || 'audio/mp4',
    'accept-ranges': 'bytes',
    'cache-control': 'private, max-age=31536000, immutable',
    etag: object.httpEtag,
  });
  const wantsRange = request.headers.has('range') && object.range;
  if (wantsRange) {
    const offset = object.range.offset ?? Math.max(0, object.size - (object.range.suffix ?? 0));
    const length = object.range.length ?? object.size - offset;
    headers.set('content-range', `bytes ${offset}-${offset + length - 1}/${object.size}`);
    headers.set('content-length', String(length));
    return new Response(object.body, { status: 206, headers });
  }
  headers.set('content-length', String(object.size));
  return new Response(object.body, { headers });
}
