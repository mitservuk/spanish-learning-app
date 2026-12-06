// Spaced repetition. A small, readable cousin of the SM-2 algorithm.
//
// Each sentence carries: reps, lapses, ease, interval_days, due_at, last_at.
// Three answers:
//   'again'  - didn't know it. Comes back in ten minutes, and the ease drops.
//   'nearly' - got there with effort. The gap grows slowly.
//   'good'   - knew it. The gap is multiplied by the ease (about 2.3 to start).

export const DAY = 86400000;
const TEN_MINUTES = 10 * 60 * 1000;
const START_EASE = 2.3;
const MIN_EASE = 1.3;
const MAX_EASE = 2.8;
const MAX_INTERVAL = 180;

export const KNOWN_AFTER_DAYS = 7; // a sentence counts as "known" once its gap reaches a week

export function isNew(sentence) {
  return sentence.due_at == null;
}

export function isDue(sentence, now = Date.now()) {
  return sentence.due_at != null && sentence.due_at <= now;
}

export function isKnown(sentence) {
  return (sentence.interval_days || 0) >= KNOWN_AFTER_DAYS;
}

// Returns the new progress for a sentence. `random` is injectable for tests.
export function review(sentence, grade, now = Date.now(), random = Math.random) {
  const reps = sentence.reps || 0;
  const interval = sentence.interval_days || 0;
  let ease = sentence.ease || START_EASE;
  let lapses = sentence.lapses || 0;
  let next;

  if (grade === 'again') {
    ease = Math.max(MIN_EASE, ease - 0.2);
    if (reps > 0) lapses += 1;
    return { reps: reps + 1, lapses, ease, interval_days: 0, due_at: now + TEN_MINUTES, last_at: now };
  }
  if (grade === 'nearly') {
    ease = Math.max(MIN_EASE, ease - 0.05);
    next = interval < 1 ? 1 : interval * 1.3;
  } else {
    ease = Math.min(MAX_EASE, ease + 0.05);
    next = interval < 1 ? 2 : interval * ease;
  }
  // A little jitter stops sentences learned together from always returning together.
  if (next > 2) next *= 0.92 + random() * 0.16;
  next = Math.min(MAX_INTERVAL, Math.round(next * 10) / 10);
  return { reps: reps + 1, lapses, ease, interval_days: next, due_at: now + next * DAY, last_at: now };
}

// What to show in the feed right now: everything due (most overdue first),
// then a ration of new sentences, in the order they were added.
export function buildQueue(sentences, { now = Date.now(), newLimit = 8, scenario = null } = {}) {
  const pool = scenario ? sentences.filter((s) => s.scenario_id === scenario) : sentences;
  const due = pool.filter((s) => isDue(s, now)).sort((a, b) => a.due_at - b.due_at);
  const fresh = pool.filter(isNew).slice(0, Math.max(0, newLimit));
  return { due, fresh, queue: [...due, ...fresh] };
}

// How many new sentences are still allowed today, given how many were started today.
export function newAllowance(sentences, perDay, now = Date.now()) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const startedToday = sentences.filter((s) => s.reps === 1 && s.last_at >= start.getTime()).length;
  return Math.max(0, perDay - startedToday);
}

// A plain-English confidence label for a group of sentences.
export function confidence(sentences) {
  if (!sentences.length) return { label: 'No sentences yet', level: 0, share: 0 };
  const started = sentences.filter((s) => !isNew(s)).length;
  const known = sentences.filter(isKnown).length;
  const share = known / sentences.length;
  if (!started) return { label: 'Not started', level: 0, share };
  if (share >= 0.8) return { label: 'Confident', level: 3, share };
  if (share >= 0.4) return { label: 'Getting there', level: 2, share };
  return { label: 'Learning', level: 1, share };
}
