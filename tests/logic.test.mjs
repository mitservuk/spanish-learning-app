// Tests for the two pieces of pure logic: spaced repetition and speech matching.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { review, buildQueue, confidence, newAllowance, isKnown, DAY } from '../public/js/srs.js';
import { normalise, score, judge } from '../public/js/match.js';

const NOW = new Date('2026-12-06T10:00:00').getTime();
const mid = () => 0.5; // no jitter

test('a new sentence answered "good" comes back in two days', () => {
  const p = review({}, 'good', NOW, mid);
  assert.equal(p.interval_days, 2);
  assert.equal(p.due_at, NOW + 2 * DAY);
  assert.equal(p.reps, 1);
});

test('gaps grow with each good answer and reach "known" within a few reviews', () => {
  let s = {};
  const gaps = [];
  for (let i = 0; i < 5; i++) {
    s = review(s, 'good', NOW, mid);
    gaps.push(s.interval_days);
  }
  for (let i = 1; i < gaps.length; i++) assert.ok(gaps[i] > gaps[i - 1], gaps.join(' '));
  assert.ok(isKnown(s));
  assert.ok(gaps[2] >= 7, 'known after three good answers');
});

test('"again" brings it back in ten minutes and makes it harder', () => {
  const learned = review(review({}, 'good', NOW, mid), 'good', NOW, mid);
  const p = review(learned, 'again', NOW, mid);
  assert.equal(p.due_at, NOW + 10 * 60 * 1000);
  assert.equal(p.interval_days, 0);
  assert.equal(p.lapses, 1);
  assert.ok(p.ease < learned.ease);
});

test('"nearly" grows the gap more slowly than "good"', () => {
  const base = { reps: 3, ease: 2.3, interval_days: 10 };
  assert.ok(review(base, 'nearly', NOW, mid).interval_days < review(base, 'good', NOW, mid).interval_days);
});

test('ease and interval stay within bounds', () => {
  let s = {};
  for (let i = 0; i < 30; i++) s = review(s, 'again', NOW, mid);
  assert.equal(s.ease, 1.3);
  s = {};
  for (let i = 0; i < 30; i++) s = review(s, 'good', NOW, mid);
  assert.ok(s.ease <= 2.8);
  assert.ok(s.interval_days <= 180);
});

test('the queue puts overdue sentences first, then a ration of new ones', () => {
  const sentences = [
    { id: 'new1' }, { id: 'new2' }, { id: 'new3' },
    { id: 'later', due_at: NOW + DAY },
    { id: 'due', due_at: NOW - 1000 },
    { id: 'overdue', due_at: NOW - 5 * DAY },
  ];
  const { queue, due, fresh } = buildQueue(sentences, { now: NOW, newLimit: 2 });
  assert.deepEqual(queue.map((s) => s.id), ['overdue', 'due', 'new1', 'new2']);
  assert.equal(due.length, 2);
  assert.equal(fresh.length, 2);
});

test('new sentences started today count against the daily ration', () => {
  const sentences = [{ reps: 1, last_at: NOW - 3600000 }, { reps: 1, last_at: NOW - 3 * DAY }, { reps: 4, last_at: NOW }];
  assert.equal(newAllowance(sentences, 8, NOW), 7);
  assert.equal(newAllowance(sentences, 0, NOW), 0);
});

test('confidence labels', () => {
  assert.equal(confidence([]).label, 'No sentences yet');
  assert.equal(confidence([{}, {}]).label, 'Not started');
  assert.equal(confidence([{ due_at: 1, interval_days: 2 }, {}]).label, 'Learning');
  assert.equal(confidence([{ due_at: 1, interval_days: 9 }, { due_at: 1, interval_days: 1 }]).label, 'Getting there');
  assert.equal(confidence([{ due_at: 1, interval_days: 9 }, { due_at: 1, interval_days: 30 }]).label, 'Confident');
});

test('matching ignores accents, punctuation and capitals', () => {
  assert.equal(normalise('¿Puedes cortarme el pelo, AHORA?'), 'puedes cortarme el pelo ahora');
  assert.equal(normalise('Está aquí, señor.'), 'esta aqui senor');
  assert.equal(score('No, no tengo cita.', 'no no tengo cita'), 1);
});

test('judging what was heard', () => {
  const line = 'Corto por los lados, arriba con tijera, con textura.';
  assert.equal(judge(line, ['corto por los lados arriba con tijera con textura']).grade, 'good');
  assert.equal(judge(line, ['corto por los lados arriba con tijeras con textura']).grade, 'good'); // one slip
  assert.equal(judge(line, ['arriba con tijera textura']).grade, 'nearly'); // Mike's first attempt
  assert.equal(judge(line, ['hola buenos dias']).grade, 'again');
  assert.equal(judge(line, []).grade, 'again');
  // The kindest of several guesses wins.
  const best = judge('Sí, por favor.', ['si por pavor', 'sí por favor']);
  assert.equal(best.grade, 'good');
  assert.equal(best.heard, 'sí por favor');
});
