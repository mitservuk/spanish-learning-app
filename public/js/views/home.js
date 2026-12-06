// Home: where things stand today, and the one thing to do next.

import { state, todayStats, weekStats, streak, sentencesFor, scriptsFor, syncLibrary } from '../store.js';
import { buildQueue, newAllowance, isKnown, isNew, confidence } from '../srs.js';
import { esc, plural, toast, icon, untilText } from '../util.js';

function greeting() {
  const hour = new Date().getHours();
  if (hour < 13) return 'Buenos días';
  if (hour < 21) return 'Buenas tardes';
  return 'Buenas noches';
}

function nextAction() {
  const allowance = newAllowance(state.sentences, state.settings.newPerDay);
  const { due, fresh } = buildQueue(state.sentences, { newLimit: allowance });
  if (due.length) {
    const extra = fresh.length ? ` and ${fresh.length} new` : '';
    return { href: '#/feed', title: `${plural(due.length, 'sentence')} to review`, detail: `Open the feed${extra ? `. ${plural(due.length, 'review')}${extra}.` : '.'}` };
  }
  if (fresh.length) {
    return { href: '#/feed', title: `${plural(fresh.length, 'new sentence')} for today`, detail: 'Nothing to review yet. Start with these.' };
  }
  const upcoming = state.sentences.filter((s) => s.due_at).sort((a, b) => a.due_at - b.due_at)[0];
  return {
    href: '#/feed?extra=1',
    title: 'All caught up',
    detail: upcoming ? `Next review ${untilText(upcoming.due_at)}. Practise anyway?` : 'Practise anyway?',
  };
}

export function home(root) {
  if (!state.sentences.length && !state.scenarios.length) return empty(root);

  const today = todayStats();
  const goal = state.settings.dailyGoal;
  const week = weekStats();
  const weekMinutes = week.reduce((sum, d) => sum + d.minutes, 0);
  const tallest = Math.max(goal, ...week.map((d) => d.minutes));
  const days = streak();
  const next = nextAction();
  const started = state.sentences.filter((s) => !isNew(s)).length;
  const known = state.sentences.filter(isKnown).length;

  const recent = state.scenarios
    .filter((s) => s.last_used_at)
    .sort((a, b) => b.last_used_at - a.last_used_at)
    .slice(0, 3);
  const suggested = recent.length ? recent : state.scenarios.filter((s) => scriptsFor(s.id).length).slice(0, 3);

  const date = new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });

  root.innerHTML = `
    <div class="tiles" aria-hidden="true"></div>
    <header class="home-head">
      <h1 class="es" lang="es">${greeting()}</h1>
      <p class="es-sub" lang="es">${esc(date)}</p>
    </header>
    ${state.offline ? '<p class="banner">No connection. Showing the last saved copy; your reviews will be sent when you are back online.</p>' : ''}

    <a class="next" href="${next.href}">
      <span class="next-title">${esc(next.title)}</span>
      <span class="next-detail">${esc(next.detail)}</span>
      ${icon.chevron}
    </a>

    <section class="panel" aria-label="This week">
      <div class="week">
        ${week.map((d) => `
          <div class="day${d.today ? ' today' : ''}${d.practised ? ' done' : ''}">
            <div class="bar"><i style="height:${Math.max(d.minutes ? 8 : 0, Math.round((d.minutes / tallest) * 100))}%"></i></div>
            <span>${d.date.toLocaleDateString('en-GB', { weekday: 'narrow' })}</span>
          </div>`).join('')}
      </div>
      <dl class="stats">
        <div><dt>Today</dt><dd>${today.minutes} <small>of ${goal} min</small></dd></div>
        <div><dt>This week</dt><dd>${weekMinutes} <small>min</small></dd></div>
        <div><dt>Streak</dt><dd>${days} <small>${days === 1 ? 'day' : 'days'}</small></dd></div>
      </dl>
    </section>

    <section>
      <div class="section-head">
        <h2>${recent.length ? 'Recent scenarios' : 'Start a conversation'}</h2>
        <a href="#/scenarios">All scenarios</a>
      </div>
      <ul class="rows">
        ${suggested.map((s) => {
          const c = confidence(sentencesFor(s.id));
          return `<li><a class="row" href="#/scenario/${s.id}">
            <span class="row-main"><b>${esc(s.title)}</b><span class="es" lang="es">${esc(s.title_es)}</span></span>
            <span class="level level-${c.level}">${c.label}</span>
          </a></li>`;
        }).join('')}
      </ul>
    </section>

    <section class="panel progress-panel" aria-label="Progress">
      <div class="meter"><i style="width:${state.sentences.length ? (known / state.sentences.length) * 100 : 0}%"></i></div>
      <p><b>${known}</b> of ${state.sentences.length} sentences known. ${started - known > 0 ? `${started - known} more under way.` : ''}</p>
    </section>
  `;
}

// First run: nothing in the database yet.
function empty(root) {
  root.innerHTML = `
    <div class="tiles" aria-hidden="true"></div>
    <header class="home-head">
      <h1 class="es" lang="es">Bienvenido</h1>
      <p class="es-sub">Everyday Spanish, built around your own life.</p>
    </header>
    <section class="panel">
      <p>There is nothing to learn yet. Load the starter library to get your scenarios and the first three conversations: neighbours, the chicken takeaway and the hairdresser.</p>
      <button class="btn primary" id="load-library">Load the starter library</button>
    </section>`;
  root.querySelector('#load-library').addEventListener('click', async (event) => {
    event.target.disabled = true;
    event.target.textContent = 'Loading…';
    try {
      const totals = await syncLibrary();
      toast(`Loaded ${plural(totals.scripts, 'conversation')} and ${plural(totals.sentences, 'sentence')}`);
      home(root);
    } catch (err) {
      toast(err.message);
      event.target.disabled = false;
      event.target.textContent = 'Load the starter library';
    }
  });
}
