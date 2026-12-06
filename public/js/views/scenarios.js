// Scenarios: the list, and the page for one scenario.

import { state, scenario as findScenario, sentencesFor, scriptsFor, setSetting, load } from '../store.js';
import { api } from '../api.js';
import { confidence, isKnown, isNew } from '../srs.js';
import { speak } from '../audio.js';
import { esc, plural, toast, icon, confirmTap } from '../util.js';

const LEVELS = {
  easy: 'The same conversation every time, with your lines shown.',
  normal: 'The same conversation. Your lines are hidden until you ask.',
  hard: 'A surprise version. They ask different things, and you listen before you read.',
};

export function scenarios(root) {
  root.innerHTML = `
    <header class="page-head">
      <h1>Scenarios</h1>
      <p>Real situations from your week. Pick one to rehearse the conversation.</p>
    </header>
    <ul class="rows">
      ${state.scenarios.map((s) => {
        const lines = sentencesFor(s.id);
        const c = confidence(lines);
        const scripts = scriptsFor(s.id);
        const detail = scripts.length
          ? `${plural(scripts.length, 'conversation')}, ${plural(lines.length, 'sentence')}`
          : lines.length ? plural(lines.length, 'sentence') : 'No conversation yet';
        return `<li><a class="row${scripts.length || lines.length ? '' : ' muted'}" href="#/scenario/${s.id}">
          <span class="row-main">
            <b>${esc(s.title)}</b>
            <span class="es" lang="es">${esc(s.title_es)}</span>
            <small>${detail}</small>
          </span>
          ${lines.length ? `<span class="level level-${c.level}">${c.label}</span>` : ''}
        </a></li>`;
      }).join('') || '<li class="empty">No scenarios yet. Load the starter library from Home.</li>'}
    </ul>`;
}

function sentenceRow(s) {
  const status = isNew(s) ? 'new' : isKnown(s) ? 'known' : 'learning';
  return `<li class="line" data-id="${s.id}">
    <button class="line-play" data-act="play" aria-label="Listen">${icon.play}</button>
    <span class="line-text"><span class="es" lang="es">${esc(s.es)}</span><small>${esc(s.en)}</small></span>
    <span class="dot dot-${status}" title="${status}"></span>
    ${s.source === 'quick' ? `<button class="line-remove" data-act="remove" aria-label="Remove this phrase">${icon.close}</button>` : ''}
  </li>`;
}

export function scenarioPage(root, { args }) {
  const place = findScenario(args[0]);
  if (!place) {
    root.innerHTML = '<header class="page-head"><h1>Not found</h1><p><a href="#/scenarios">Back to all scenarios</a></p></header>';
    return;
  }
  const lines = sentencesFor(place.id);
  const scripts = scriptsFor(place.id);
  const hasVariants = scripts.some((s) => s.kind === 'variant');
  const hasMain = scripts.some((s) => s.kind === 'main');
  let level = state.settings.difficulty;
  if (level === 'hard' && !hasVariants) level = 'normal';
  const c = confidence(lines);
  const mine = lines.filter((s) => s.speaker === 'me');
  const theirs = lines.filter((s) => s.speaker === 'them');

  root.innerHTML = `
    <a class="back" href="#/scenarios">${icon.back} Scenarios</a>
    <header class="page-head">
      <h1 class="es" lang="es">${esc(place.title_es || place.title)}</h1>
      <p><b>${esc(place.title)}.</b> ${esc(place.summary)}</p>
      ${lines.length ? `<p><span class="level level-${c.level}">${c.label}</span></p>` : ''}
    </header>

    ${scripts.length ? `
    <section class="panel">
      <h2>Rehearse the conversation</h2>
      <div class="segmented" role="radiogroup" aria-label="Level">
        ${Object.keys(LEVELS).map((key) => `
          <button role="radio" data-level="${key}" aria-checked="${key === level}"
            ${(key === 'hard' && !hasVariants) || (key !== 'hard' && !hasMain) ? 'disabled' : ''}>${key[0].toUpperCase() + key.slice(1)}</button>`).join('')}
      </div>
      <p class="hint" id="level-hint">${LEVELS[level]}</p>
      <a class="btn primary" id="start" href="#/play/${place.id}?level=${level}">Start the conversation</a>
    </section>` : `
    <section class="panel">
      <h2>No conversation yet</h2>
      <p>Ask Claude for a script using the prompt in the repo (docs/SCRIPT_PROMPT.md), then paste it into Settings, Import.</p>
    </section>`}

    ${lines.length ? `
    <section>
      <div class="section-head"><h2>Sentences</h2><a href="#/feed?scenario=${place.id}">Practise in the feed</a></div>
      ${mine.length ? `<h3>You say</h3><ul class="lines">${mine.map(sentenceRow).join('')}</ul>` : ''}
      ${theirs.length ? `<h3>You will hear</h3><ul class="lines">${theirs.map(sentenceRow).join('')}</ul>` : ''}
    </section>` : ''}

    <p class="foot"><a class="btn" href="#/add?scenario=${place.id}">Add a phrase to this scenario</a></p>`;

  root.querySelectorAll('[data-level]').forEach((button) => {
    button.addEventListener('click', () => {
      level = button.dataset.level;
      setSetting('difficulty', level);
      root.querySelectorAll('[data-level]').forEach((b) => b.setAttribute('aria-checked', String(b === button)));
      root.querySelector('#level-hint').textContent = LEVELS[level];
      root.querySelector('#start').href = `#/play/${place.id}?level=${level}`;
    });
  });

  root.querySelectorAll('.line').forEach((row) => {
    const s = lines.find((x) => x.id === row.dataset.id);
    row.querySelector('[data-act="play"]').addEventListener('click', () => speak(s, { slow: state.settings.slowAudio }));
    const remove = row.querySelector('[data-act="remove"]');
    if (remove) {
      confirmTap(remove, async () => {
        try {
          await api(`/api/sentences/${s.id}`, { method: 'DELETE' });
          await load();
          toast('Removed');
          scenarioPage(root, { args });
        } catch (err) {
          toast(err.message);
        }
      }, 'Sure?');
    }
  });
}
