// The feed: one sentence per screen, swipe up for the next.
// Due sentences come first, then today's ration of new ones.

import { state, scenario as findScenario, grade, startTracking, stopTracking } from '../store.js';
import { buildQueue, newAllowance, isNew } from '../srs.js';
import { speak, stop, isUnlocked } from '../audio.js';
import { esc, untilText, icon } from '../util.js';

const PRACTICE_SIZE = 15;

function pick(scenarioId, extra) {
  const pool = scenarioId ? state.sentences.filter((s) => s.scenario_id === scenarioId) : state.sentences;
  if (!extra) {
    const newLimit = scenarioId ? 30 : newAllowance(state.sentences, state.settings.newPerDay);
    const { queue } = buildQueue(state.sentences, { newLimit, scenario: scenarioId });
    if (queue.length) return { queue, practice: false };
    if (!scenarioId) return { queue: [], practice: false };
  }
  // Practising anyway: the least well-known first.
  const queue = [...pool].sort((a, b) => (a.interval_days || 0) - (b.interval_days || 0)).slice(0, PRACTICE_SIZE);
  return { queue, practice: true };
}

function card(s, index, total) {
  const place = findScenario(s.scenario_id);
  const showEnglish = state.settings.showEnglish;
  return `
    <article class="card" data-id="${s.id}" data-index="${index}">
      <header class="card-top">
        <span class="chip">${esc(place ? place.title : 'Everyday')}</span>
        <span class="count">${index + 1} of ${total}</span>
      </header>
      <div class="card-body">
        <p class="who">${s.speaker === 'them' ? 'You will hear' : 'You say'}${isNew(s) ? ' <span class="new">new</span>' : ''}</p>
        <p class="sentence es" lang="es">${esc(s.es)}</p>
        <button class="english${showEnglish ? ' shown' : ''}" data-act="reveal" aria-live="polite">
          <span class="english-text">${esc(s.en || 'No English saved for this one.')}</span>
          <span class="english-prompt">Show English</span>
        </button>
        ${s.note ? `<p class="note">${esc(s.note)}</p>` : ''}
      </div>
      <div class="card-actions">
        <div class="listen">
          <button class="btn round" data-act="play" aria-label="Listen">${icon.play}</button>
          <button class="btn quiet" data-act="slow">Slower</button>
        </div>
        <div class="grades" role="group" aria-label="How well did you know it?">
          <button class="grade again" data-grade="again">Again</button>
          <button class="grade nearly" data-grade="nearly">Nearly</button>
          <button class="grade good" data-grade="good">Got it</button>
        </div>
        <p class="outcome" aria-live="polite"></p>
      </div>
    </article>`;
}

function endCard(queue, practice, scenarioId) {
  const upcoming = state.sentences.filter((s) => s.due_at && s.due_at > Date.now()).sort((a, b) => a.due_at - b.due_at)[0];
  const back = scenarioId ? `#/scenario/${scenarioId}` : '#/home';
  const more = `#/feed?extra=1${scenarioId ? `&scenario=${scenarioId}` : ''}&t=${Date.now()}`;
  let title = 'That is everything for now';
  let detail = upcoming ? `Your next review is ${untilText(upcoming.due_at)}.` : '';
  if (!queue.length) {
    title = state.sentences.length ? 'Nothing is due' : 'No sentences yet';
    if (!state.sentences.length) detail = 'Load the starter library from Home, or add a phrase with the + button.';
  } else if (practice) {
    title = 'Extra practice done';
  }
  return `
    <article class="card card-end">
      <div class="card-body">
        <p class="sentence es" lang="es">${queue.length ? '¡Muy bien!' : 'Todo al día'}</p>
        <h2>${title}</h2>
        <p>${esc(detail)}</p>
      </div>
      <div class="card-actions stack">
        ${state.sentences.length ? `<a class="btn primary" href="${more}">Practise ${queue.length ? 'more' : 'anyway'}</a>` : ''}
        <a class="btn" href="${back}">${scenarioId ? 'Back to the scenario' : 'Back to Home'}</a>
      </div>
    </article>`;
}

export function feed(root, { query }) {
  const scenarioId = query.get('scenario');
  const { queue, practice } = pick(scenarioId, query.get('extra'));
  const cards = [...queue];

  root.innerHTML = `
    <div class="feed-progress" aria-hidden="true"><i></i></div>
    ${cards.map((s, i) => card(s, i, cards.length)).join('')}
    ${endCard(queue, practice, scenarioId)}`;

  const bar = root.querySelector('.feed-progress i');
  const byId = new Map(state.sentences.map((s) => [s.id, s]));
  let currentCard = null;
  startTracking();

  const say = (el, slow) => {
    const s = byId.get(el.dataset.id);
    el.classList.add('speaking');
    speak(s, { slow: slow || state.settings.slowAudio }).finally(() => el.classList.remove('speaking'));
  };

  // Notice which card is on screen: move the progress bar and play it.
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting || entry.target === currentCard) continue;
      currentCard = entry.target;
      const index = [...root.querySelectorAll('.card')].indexOf(currentCard);
      bar.style.width = `${(index / Math.max(1, cards.length)) * 100}%`;
      stop();
      if (currentCard.dataset.id && state.settings.autoplay && isUnlocked() && !currentCard.classList.contains('done')) {
        say(currentCard);
      }
    }
  }, { root, threshold: 0.6 });
  root.querySelectorAll('.card').forEach((el) => observer.observe(el));

  const onClick = (event) => {
    const el = event.target.closest('.card');
    if (!el) return;
    const act = event.target.closest('[data-act]')?.dataset.act;
    const answer = event.target.closest('[data-grade]')?.dataset.grade;
    if (act === 'play') say(el);
    if (act === 'slow') say(el, true);
    if (act === 'reveal') event.target.closest('.english').classList.add('shown');
    if (!answer || el.classList.contains('done')) return;

    const s = byId.get(el.dataset.id);
    const next = grade(s, answer);
    el.classList.add('done', `was-${answer}`);
    el.querySelector('.english').classList.add('shown');
    el.querySelector('.outcome').textContent =
      answer === 'again' ? 'It will come round again shortly.' : `Back ${untilText(next.due_at)}.`;

    // Missed it? See it once more before the end of this session.
    if (answer === 'again' && !el.dataset.repeat) {
      const copy = document.createElement('template');
      copy.innerHTML = card(s, cards.length, cards.length + 1);
      const again = copy.content.firstElementChild;
      again.dataset.repeat = '1';
      again.querySelector('.count').textContent = 'Once more';
      root.querySelector('.card-end').before(again);
      observer.observe(again);
    }
    setTimeout(() => el.nextElementSibling?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 650);
  };
  root.addEventListener('click', onClick);

  return () => {
    observer.disconnect();
    root.removeEventListener('click', onClick);
    stop();
    stopTracking();
  };
}
