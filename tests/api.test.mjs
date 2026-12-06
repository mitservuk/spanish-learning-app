// End-to-end tests of the Worker's API, run against local stand-ins for
// Cloudflare's database and file storage.  Run with: node --test tests/

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import worker from '../src/worker.js';
import { makeEnv } from '../tools/dev-env.mjs';
import { VERSION } from '../public/js/version.js';

const content = (name) => JSON.parse(readFileSync(new URL(`../public/content/${name}`, import.meta.url), 'utf8'));
const ctx = { waitUntil() {} };

function client(env) {
  let cookie = '';
  return async function call(path, { method = 'GET', body, headers = {}, raw = false } = {}) {
    const init = { method, headers: { ...headers } };
    if (cookie) init.headers.cookie = cookie;
    if (body !== undefined) init.body = raw ? body : JSON.stringify(body);
    const response = await worker.fetch(new Request('https://app.test' + path, init), env, ctx);
    const set = response.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return response;
  };
}

async function signedIn() {
  const env = makeEnv({ passphrase: 'correct horse' });
  const call = client(env);
  const res = await call('/api/login', { method: 'POST', body: { passphrase: 'correct horse' } });
  assert.equal(res.status, 200);
  return { env, call };
}

async function loadLibrary(call) {
  for (const file of content('index.json').files) {
    const res = await call('/api/import', { method: 'POST', body: content(file) });
    assert.equal(res.status, 200, `${file}: ${await res.clone().text()}`);
  }
}

test('version is public, everything else needs signing in', async () => {
  const env = makeEnv();
  const call = client(env);
  assert.deepEqual(await (await call('/api/version')).json(), { version: VERSION });
  assert.equal((await call('/api/state')).status, 401);
  assert.equal((await call('/content/scenarios.json')).status, 401);
  assert.equal((await call('/api/export')).status, 401);
});

test('wrong passphrases are refused, then locked out', async () => {
  const env = makeEnv({ passphrase: 'right' });
  const call = client(env);
  for (let i = 0; i < 8; i++) {
    assert.equal((await call('/api/login', { method: 'POST', body: { passphrase: 'wrong' + i } })).status, 401);
  }
  assert.equal((await call('/api/login', { method: 'POST', body: { passphrase: 'right' } })).status, 429);
});

test('a forged or expired session cookie is refused', async () => {
  const env = makeEnv();
  const forged = `${Date.now() + 1e9}.${'0'.repeat(64)}`;
  const res = await worker.fetch(new Request('https://app.test/api/state', { headers: { cookie: `sid=${forged}` } }), env, ctx);
  assert.equal(res.status, 401);
});

test('requests from another site are refused', async () => {
  const { call } = await signedIn();
  const res = await call('/api/reset-progress', { method: 'POST', body: {}, headers: { origin: 'https://evil.test' } });
  assert.equal(res.status, 403);
});

test('the starter library imports, and importing twice changes nothing', async () => {
  const { call } = await signedIn();
  await loadLibrary(call);
  const first = await (await call('/api/state')).json();
  assert.equal(first.scenarios.length, 10);
  assert.equal(first.scenarios[0].id, 'neighbours');
  assert.equal(first.scripts.length, 9);
  assert.ok(first.sentences.length > 80);

  await loadLibrary(call);
  const second = await (await call('/api/state')).json();
  assert.equal(second.sentences.length, first.sentences.length);
  assert.equal(second.scripts.length, 9);

  // Every script line points at a real sentence, and repeated lines share one card.
  const ids = new Set(second.sentences.map((s) => s.id));
  for (const script of second.scripts) for (const line of script.lines) assert.ok(ids.has(line.sid));
  assert.equal(second.sentences.filter((s) => s.es === 'Sí, por favor.').length, 1);
});

test('import errors say what to fix', async () => {
  const { call } = await signedIn();
  const bad = async (body) => {
    const res = await call('/api/import', { method: 'POST', body });
    assert.equal(res.status, 400);
    return (await res.json()).error;
  };
  assert.match(await bad({ scripts: [{ id: 'x', scenario: 'nowhere', title: 'T', lines: [] }] }), /scenario "nowhere"/);
  assert.match(await bad({ scenarios: [{ id: 'Bad Id', title: 'T' }] }), /lower-case/);
  assert.match(
    await bad({ scenarios: [{ id: 'a', title: 'A' }], scripts: [{ id: 's', scenario: 'a', title: 'T', lines: [{ who: 'you', es: 'Hola' }, { who: 'me', es: 'Hola' }] }] }),
    /line 1: "who"/
  );
  assert.match(await bad({}), /nothing to import/);
  const res = await call('/api/import', { method: 'POST', body: '{not json', raw: true });
  assert.match((await res.json()).error, /not valid JSON/);
});

test('quick add saves a sentence once', async () => {
  const { call } = await signedIn();
  await loadLibrary(call);
  const add = () => call('/api/sentences', { method: 'POST', body: { es: 'Corto por detrás y por los lados.', en: 'Short back and sides.', scenario: 'hairdresser' } });
  const res = await add();
  assert.equal(res.status, 200);
  const { sentence } = await res.json();
  assert.equal(sentence.source, 'quick');
  assert.equal((await add()).status, 409);
  assert.equal((await call(`/api/sentences/${sentence.id}`, { method: 'DELETE' })).status, 200);
  assert.equal((await add()).status, 200);
});

test('progress, activity and settings are stored and returned', async () => {
  const { call } = await signedIn();
  await loadLibrary(call);
  const { sentences } = await (await call('/api/state')).json();
  const id = sentences[0].id;
  const row = { sentence_id: id, reps: 2, lapses: 0, ease: 2.35, interval_days: 4.6, due_at: 1900000000000, last_at: 1800000000000 };
  assert.equal((await call('/api/progress', { method: 'POST', body: { rows: [row] } })).status, 200);
  await call('/api/activity', { method: 'POST', body: { day: '2026-12-06', seconds: 120, reviews: 5 } });
  await call('/api/activity', { method: 'POST', body: { day: '2026-12-06', seconds: 60, conversations: 1 } });
  await call('/api/settings', { method: 'PUT', body: { dailyGoal: 15, slowAudio: true } });
  await call('/api/scenarios/hairdresser/used', { method: 'POST', body: {} });

  const state = await (await call('/api/state')).json();
  const saved = state.sentences.find((s) => s.id === id);
  assert.equal(saved.interval_days, 4.6);
  assert.equal(saved.due_at, 1900000000000);
  assert.deepEqual(state.activity[0], { day: '2026-12-06', seconds: 180, reviews: 5, conversations: 1 });
  assert.deepEqual(state.settings, { dailyGoal: 15, slowAudio: true });
  assert.equal(state.scenarios.find((s) => s.id === 'hairdresser').plays, 1);
});

test('a backup restores everything, and reset clears only progress', async () => {
  const { call, env } = await signedIn();
  await loadLibrary(call);
  const { sentences } = await (await call('/api/state')).json();
  await call('/api/progress', { method: 'POST', body: { rows: [{ sentence_id: sentences[3].id, reps: 1, ease: 2.3, interval_days: 2, due_at: 5, last_at: 4 }] } });

  const exported = await call('/api/export');
  assert.match(exported.headers.get('content-disposition'), /dia-a-dia-backup-\d{4}-\d{2}-\d{2}\.json/);
  const backup = await exported.json();
  assert.equal(backup.format, 'spanish-app-backup/v1');

  assert.equal((await call('/api/reset-progress', { method: 'POST', body: {} })).status, 200);
  let state = await (await call('/api/state')).json();
  assert.equal(state.sentences.length, sentences.length);
  assert.ok(state.sentences.every((s) => s.due_at === null));

  assert.equal((await call('/api/restore', { method: 'POST', body: backup })).status, 200);
  state = await (await call('/api/state')).json();
  assert.equal(state.sentences.find((s) => s.id === sentences[3].id).interval_days, 2);
  assert.equal(state.scripts.length, 9);
  assert.equal((await call('/api/restore', { method: 'POST', body: { format: 'nope' } })).status, 400);

  // The scheduled backup writes a dated file and keeps only the newest twelve.
  for (let i = 10; i < 25; i++) await env.FILES.put(`backups/backup-2026-01-${i}.json`, '{}');
  await worker.scheduled({}, env, { waitUntil: (p) => p });
  const weekly = await (await call('/api/backup', { method: 'POST', body: {} })).json();
  assert.equal(weekly.kept, 12);
  assert.ok(env.FILES.files.has(weekly.key));
});

test('audio uploads, plays back and honours byte ranges', async () => {
  const { call, env } = await signedIn();
  await loadLibrary(call);
  const missing = await (await call('/api/audio-missing')).json();
  const id = missing.sentences[0].id;
  const bytes = new Uint8Array(1000).map((_, i) => i % 251);

  const put = await call(`/api/audio/${id}`, { method: 'PUT', body: bytes, raw: true, headers: { 'content-type': 'audio/mp4' } });
  assert.equal(put.status, 200);
  assert.equal((await call(`/api/audio/${id}`, { method: 'PUT', body: 'x', raw: true, headers: { 'content-type': 'text/plain' } })).status, 415);

  const whole = await call(`/audio/${id}`);
  assert.equal(whole.status, 200);
  assert.equal(whole.headers.get('content-type'), 'audio/mp4');
  assert.equal((await whole.arrayBuffer()).byteLength, 1000);

  const part = await call(`/audio/${id}`, { headers: { range: 'bytes=0-1' } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), 'bytes 0-1/1000');
  assert.equal((await part.arrayBuffer()).byteLength, 2);

  const after = await (await call('/api/audio-missing')).json();
  assert.equal(after.sentences.length, missing.sentences.length - 1);
  assert.equal((await call('/audio/ffffffffffff')).status, 404);

  // Scripts can sign in with the passphrase as a bearer token.
  const bearer = await worker.fetch(new Request('https://app.test/api/audio-missing', { headers: { authorization: 'Bearer correct horse' } }), env, ctx);
  assert.equal(bearer.status, 200);
  const wrong = await worker.fetch(new Request('https://app.test/api/audio-missing', { headers: { authorization: 'Bearer nope' } }), env, ctx);
  assert.equal(wrong.status, 401);
});
