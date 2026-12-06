// Everything the app knows, in memory, plus the code that keeps the server in step.
// The server is the source of truth. Changes made here are applied straight
// away and queued, so a patch of bad signal never loses a review.

import { api } from './api.js';
import { review } from './srs.js';
import { dayKey } from './util.js';

export const DEFAULTS = {
  slowAudio: false,      // play Spanish at a slower speed
  autoplay: true,        // play each feed card as it arrives
  showEnglish: false,    // show the English without tapping
  dailyGoal: 10,         // minutes
  newPerDay: 8,          // new sentences introduced per day
  difficulty: 'easy',    // easy | normal | hard
  corrections: 'end',    // end | now
};

export const state = {
  version: null,
  hasFileStorage: false,
  offline: false,
  scenarios: [],
  scripts: [],
  sentences: [],
  activity: [],
  settings: { ...DEFAULTS },
};

const CACHE = 'dad.state';
const PENDING = 'dad.pending';
let sentenceIndex = new Map();

function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: the server still has everything.
  }
}

function apply(data) {
  Object.assign(state, data, { settings: { ...DEFAULTS, ...data.settings } });
  sentenceIndex = new Map(state.sentences.map((s) => [s.id, s]));
}

// Loads from the server. If there is no signal, falls back to the last copy
// this phone saw, so the feed still opens.
export async function load() {
  await flush();
  try {
    const data = await api('/api/state');
    apply(data);
    state.offline = false;
    write(CACHE, data);
  } catch (err) {
    const cached = read(CACHE, null);
    if (err.status !== 0 || !cached) throw err;
    apply(cached);
    state.offline = true;
  }
}

export const sentence = (id) => sentenceIndex.get(id);
export const scenario = (id) => state.scenarios.find((s) => s.id === id);
export const sentencesFor = (scenarioId) => state.sentences.filter((s) => s.scenario_id === scenarioId);
export const scriptsFor = (scenarioId) => state.scripts.filter((s) => s.scenario_id === scenarioId);

// ------------------------------------------------------------ write queue

let pending = read(PENDING, []);
let flushing = false;

function enqueue(path, body, method = 'POST') {
  pending.push({ path, body, method });
  write(PENDING, pending);
  flush();
}

export async function flush() {
  if (flushing) return;
  flushing = true;
  while (pending.length) {
    const { path, body, method } = pending[0];
    try {
      await api(path, { method, body });
    } catch (err) {
      // Keep it for later if the problem is the connection or the server;
      // drop it if the server says the request itself is wrong.
      const retry = err.status === 0 || err.status === 401 || err.status === 429 || err.status >= 500;
      if (retry) break;
    }
    pending.shift();
    write(PENDING, pending);
  }
  flushing = false;
}
window.addEventListener('online', flush);

// ------------------------------------------------------------ changes

export function grade(s, answer) {
  const next = review(s, answer);
  Object.assign(s, next);
  enqueue('/api/progress', { rows: [{ sentence_id: s.id, ...next }] });
  addActivity({ reviews: 1 });
  return next;
}

export function addActivity({ seconds = 0, reviews = 0, conversations = 0 }) {
  const day = dayKey();
  let row = state.activity.find((a) => a.day === day);
  if (!row) {
    row = { day, seconds: 0, reviews: 0, conversations: 0 };
    state.activity.unshift(row);
  }
  row.seconds += seconds;
  row.reviews += reviews;
  row.conversations += conversations;
  enqueue('/api/activity', { day, seconds, reviews, conversations });
}

export function setSetting(key, value) {
  state.settings[key] = value;
  enqueue('/api/settings', { [key]: value }, 'PUT');
}

export function markScenarioUsed(id) {
  const found = scenario(id);
  if (found) {
    found.last_used_at = Date.now();
    found.plays = (found.plays || 0) + 1;
  }
  enqueue(`/api/scenarios/${id}/used`, {});
}

// Imports every file listed in /content/index.json. Safe to run repeatedly.
export async function syncLibrary() {
  const index = await api('/content/index.json');
  const totals = { scenarios: 0, scripts: 0, sentences: 0 };
  for (const file of index.files) {
    const result = await api('/api/import', { method: 'POST', body: await api(`/content/${file}`) });
    for (const key of Object.keys(totals)) totals[key] += result[key] || 0;
  }
  await load();
  return totals;
}

// ------------------------------------------------------------ summaries

export function todayStats() {
  const row = state.activity.find((a) => a.day === dayKey());
  return { minutes: Math.floor((row?.seconds || 0) / 60), reviews: row?.reviews || 0 };
}

const practised = (row) => row && (row.seconds >= 60 || row.reviews > 0 || row.conversations > 0);

// The last seven days, oldest first, for the week strip.
export function weekStats() {
  const byDay = new Map(state.activity.map((a) => [a.day, a]));
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const date = new Date();
    date.setDate(date.getDate() - i);
    const row = byDay.get(dayKey(date));
    days.push({ date, minutes: Math.round((row?.seconds || 0) / 60), practised: Boolean(practised(row)), today: i === 0 });
  }
  return days;
}

// Days in a row with some practice. Today not being done yet does not break it.
export function streak() {
  const byDay = new Map(state.activity.map((a) => [a.day, a]));
  const date = new Date();
  if (!practised(byDay.get(dayKey(date)))) date.setDate(date.getDate() - 1);
  let count = 0;
  while (practised(byDay.get(dayKey(date)))) {
    count += 1;
    date.setDate(date.getDate() - 1);
  }
  return count;
}

// ------------------------------------------------------------ time spent

// Counts time only while a practice screen is open, the app is visible and
// you have touched it (or heard audio) in the last minute and a half.
let tracking = false;
let lastTick = 0;
let lastTouch = 0;
let unsent = 0;

export function touch() {
  lastTouch = Date.now();
}
['pointerdown', 'keydown', 'scroll'].forEach((type) => document.addEventListener(type, touch, { capture: true, passive: true }));

function tick() {
  const now = Date.now();
  if (tracking && !document.hidden && now - lastTouch < 90000) {
    unsent += Math.min(now - lastTick, 6000) / 1000;
  }
  lastTick = now;
  if (unsent >= 30) sendTime();
}
function sendTime() {
  const seconds = Math.round(unsent);
  if (seconds > 0) addActivity({ seconds });
  unsent = 0;
}
setInterval(tick, 5000);
document.addEventListener('visibilitychange', () => {
  tick();
  if (document.hidden) sendTime();
});

export function startTracking() {
  tracking = true;
  lastTick = lastTouch = Date.now();
}
export function stopTracking() {
  tick();
  sendTime();
  tracking = false;
}
