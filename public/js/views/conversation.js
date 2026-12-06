// Conversation mode: play a scenario from the first line to the last.
// They speak (audio), you answer out loud, and the phone checks what it heard.
//
// Levels
//   easy    the main script, with your Spanish lines shown
//   normal  the main script, your lines hidden until you ask for a hint
//   hard    a random variant script; their lines are heard before they are read
//
// Corrections (a setting)
//   end     keep the conversation flowing; go over the misses afterwards
//   now     stop on each miss and offer another go

import { state, scenario as findScenario, scriptsFor, sentence, grade, addActivity, markScenarioUsed, startTracking, stopTracking } from '../store.js';
import { isNew, isDue } from '../srs.js';
import { speak, stop } from '../audio.js';
import { listen, stopListening, canListen, isBlocked } from '../speech.js';
import { judge } from '../match.js';
import { esc, toast, icon } from '../util.js';

const WORST = { again: 0, nearly: 1, good: 2 };

function chooseScript(scenarioId, level) {
  const scripts = scriptsFor(scenarioId);
  const mains = scripts.filter((s) => s.kind === 'main');
  const variants = scripts.filter((s) => s.kind === 'variant');
  if (level === 'hard' && variants.length) return variants[Math.floor(Math.random() * variants.length)];
  return mains[0] || variants[0] || null;
}

export function conversation(root, { args, query }) {
  const place = findScenario(args[0]);
  const level = ['easy', 'normal', 'hard'].includes(query.get('level')) ? query.get('level') : state.settings.difficulty;
  const script = place && chooseScript(place.id, level);
  if (!script) {
    root.innerHTML = `<header class="page-head"><h1>No conversation here yet</h1><p><a href="#/scenarios">Back to all scenarios</a></p></header>`;
    return;
  }

  const lines = script.lines;
  const immediate = state.settings.corrections === 'now';
  const results = new Map(); // sentence id -> { line, grade, heard }
  let index = 0;
  let alive = true;
  let selfMark = !canListen;

  document.body.classList.add('focus');
  root.innerHTML = `
    <header class="talk-head">
      <a class="icon-btn" href="#/scenario/${place.id}" aria-label="Leave the conversation">${icon.close}</a>
      <div><b>${esc(place.title)}</b><small>${esc(script.title)}</small></div>
      <span class="talk-count"></span>
    </header>
    <div class="talk-progress" aria-hidden="true"><i></i></div>
    <ol class="transcript" aria-live="polite"></ol>
    <div class="dock"></div>`;

  const transcript = root.querySelector('.transcript');
  const dock = root.querySelector('.dock');
  const myLines = lines.filter((l) => l.who === 'me').length;
  const slow = () => state.settings.slowAudio;
  const audioFor = (line) => sentence(line.sid) || { id: line.sid, es: line.es };

  function progress() {
    const done = lines.slice(0, index).filter((l) => l.who === 'me').length;
    root.querySelector('.talk-count').textContent = `${done} of ${myLines}`;
    root.querySelector('.talk-progress i').style.width = `${(index / lines.length) * 100}%`;
  }

  function bubble(line, extraClass = '') {
    const li = document.createElement('li');
    li.className = `bubble ${line.who} ${extraClass}`;
    const veiled = line.who === 'them' && level === 'hard';
    li.innerHTML = `
      <button class="bubble-body${veiled ? ' veiled' : ''}">
        <span class="es" lang="es">${esc(line.es)}</span>
        <span class="veil">Tap to read it</span>
        <small class="${state.settings.showEnglish && !veiled ? 'shown' : ''}">${esc(line.en)}</small>
      </button>`;
    // First tap lifts the veil (hard mode); the next shows the English.
    li.firstElementChild.addEventListener('click', (event) => {
      const body = event.currentTarget;
      if (body.classList.contains('veiled')) body.classList.remove('veiled');
      else body.querySelector('small').classList.toggle('shown');
    });
    transcript.append(li);
    li.scrollIntoView({ behavior: 'smooth', block: 'end' });
    return li;
  }

  // ---------------------------------------------------------- the flow

  function intro() {
    progress();
    const first = lines[0].who === 'them' ? 'They speak first.' : 'You speak first.';
    dock.innerHTML = `
      <p class="dock-label">${esc(place.title_es || place.title)}</p>
      <p class="dock-say">${esc(script.title)}</p>
      <p class="hint">${first} ${selfMark ? 'Say each line out loud, then mark yourself.' : 'Tap the microphone and answer out loud.'}</p>
      <button class="btn primary" data-act="start">Start</button>`;
    dock.querySelector('[data-act="start"]').addEventListener('click', step);
  }

  async function step() {
    if (!alive) return;
    progress();
    if (index >= lines.length) return finish();
    const line = lines[index];
    if (line.who === 'me') return myTurn(line);

    const li = bubble(line);
    dock.innerHTML = `<p class="dock-label">Listen</p>
      <button class="btn quiet" data-act="skip">Skip ahead</button>`;
    dock.querySelector('[data-act="skip"]').addEventListener('click', stop);
    li.classList.add('speaking');
    await speak(audioFor(line), { slow: slow() });
    li.classList.remove('speaking');
    index += 1;
    step();
  }

  function myTurn(line, attempt = 1, feedback = '') {
    let hinted = false;
    const showSpanish = level === 'easy';
    dock.innerHTML = `
      <p class="dock-label">Your turn. Say:</p>
      <p class="dock-say">${esc(line.en || 'Your line')}</p>
      <p class="dock-answer es${showSpanish ? ' shown' : ''}" lang="es">${esc(line.es)}</p>
      <p class="dock-feedback" aria-live="polite">${esc(feedback)}</p>
      ${selfMark ? `
        <div class="dock-help">
          <button class="btn quiet" data-act="hint" ${showSpanish ? 'hidden' : ''}>Hint</button>
          <button class="btn quiet" data-act="hear">Hear it</button>
        </div>
        <div class="dock-actions pair">
          <button class="btn" data-act="missed">I struggled</button>
          <button class="btn primary" data-act="said">I said it</button>
        </div>` : `
        <div class="dock-actions">
          <button class="btn quiet" data-act="hint" ${showSpanish ? 'hidden' : ''}>Hint</button>
          <button class="mic" data-act="mic" aria-label="Speak">${icon.mic}</button>
          <button class="btn quiet" data-act="hear">Hear it</button>
        </div>
        <button class="link" data-act="self">Mark it myself instead</button>`}`;

    const answer = dock.querySelector('.dock-answer');
    const say = (text) => (dock.querySelector('.dock-feedback').textContent = text);
    const on = (act, handler) => dock.querySelector(`[data-act="${act}"]`)?.addEventListener('click', handler);

    on('hint', () => {
      hinted = true;
      answer.classList.add('shown');
    });
    on('hear', () => {
      hinted = true;
      answer.classList.add('shown');
      speak(audioFor(line), { slow: slow() });
    });
    on('self', () => {
      selfMark = true;
      myTurn(line, attempt);
    });
    on('said', () => record(line, hinted ? 'nearly' : 'good', '', attempt));
    on('missed', () => record(line, 'again', '', attempt));
    on('mic', async (event) => {
      const mic = event.currentTarget;
      if (mic.classList.contains('listening')) return stopListening();
      mic.classList.add('listening');
      say('Listening…');
      const heard = await listen();
      if (!alive) return;
      mic.classList.remove('listening');
      if (heard.error) {
        if (isBlocked(heard.error)) {
          selfMark = true;
          toast('The microphone is not available here, so mark yourself instead.');
          return myTurn(line, attempt);
        }
        return say('I did not catch that. Tap the microphone and try again.');
      }
      const verdict = judge(line.es, heard.guesses);
      const result = hinted && verdict.grade === 'good' ? 'nearly' : verdict.grade;
      record(line, result, verdict.heard, attempt);
    });
  }

  function record(line, result, heard, attempt) {
    // In "correct straight away" mode a miss gets one more go before moving on.
    if (immediate && result !== 'good' && attempt === 1) {
      remember(line, result, heard);
      dock.innerHTML = `
        <p class="dock-label">${result === 'nearly' ? 'Nearly. It should be:' : 'Not quite. It should be:'}</p>
        <p class="dock-answer es shown" lang="es">${esc(line.es)}</p>
        ${heard ? `<p class="dock-feedback">I heard: “${esc(heard)}”</p>` : ''}
        <div class="dock-actions">
          <button class="btn quiet" data-act="hear">Hear it</button>
          <button class="btn" data-act="on">Carry on</button>
          <button class="btn primary" data-act="retry">Try again</button>
        </div>`;
      dock.querySelector('[data-act="hear"]').addEventListener('click', () => speak(audioFor(line), { slow: slow() }));
      dock.querySelector('[data-act="retry"]').addEventListener('click', () => myTurn(line, 2));
      dock.querySelector('[data-act="on"]').addEventListener('click', () => advance(line, result));
      return;
    }
    remember(line, result, heard);
    advance(line, results.get(line.sid).grade);
  }

  // A line said twice (or a retry) keeps its worst result.
  function remember(line, result, heard) {
    const before = results.get(line.sid);
    if (!before || WORST[result] < WORST[before.grade]) results.set(line.sid, { line, grade: result, heard });
  }

  function advance(line, result) {
    bubble(line, immediate ? `was-${result}` : '');
    index += 1;
    step();
  }

  // ---------------------------------------------------------- the end

  function finish() {
    stopTracking();
    const all = [...results.values()];
    const missed = all.filter((r) => r.grade !== 'good');

    // Feed the results into spaced repetition. Misses come back soon; lines
    // you knew only move on if they were new or due, so replaying a script
    // you know well cannot inflate their gaps.
    for (const r of all) {
      const s = sentence(r.line.sid);
      if (!s) continue;
      if (r.grade !== 'good') grade(s, r.grade);
      else if (isNew(s) || isDue(s)) grade(s, 'good');
    }
    addActivity({ conversations: 1 });
    markScenarioUsed(place.id);

    transcript.hidden = true;
    root.querySelector('.talk-progress i').style.width = '100%';
    dock.className = 'dock dock-end';
    dock.innerHTML = `
      <p class="sentence es" lang="es">${missed.length ? '¡Bien hecho!' : '¡Perfecto!'}</p>
      <h2>${all.length - missed.length} of ${all.length} lines right first time</h2>
      ${missed.length ? `
        <p>Say these once more. They are in your feed for review.</p>
        <ul class="lines">
          ${missed.map((r, i) => `
            <li class="line" data-i="${i}">
              <button class="line-play" data-act="hear" aria-label="Listen">${icon.play}</button>
              <span class="line-text"><span class="es" lang="es">${esc(r.line.es)}</span><small>${esc(r.line.en)}</small>
                ${r.heard ? `<small class="heard">I heard: “${esc(r.heard)}”</small>` : ''}</span>
              ${selfMark ? '' : `<button class="line-mic" data-act="say" aria-label="Say it">${icon.mic}</button>`}
            </li>`).join('')}
        </ul>` : '<p>Every line landed. Try a harder level next time.</p>'}
      <div class="dock-actions stack">
        <button class="btn primary" data-act="again">Go again</button>
        <a class="btn" href="#/scenario/${place.id}">Done</a>
      </div>`;

    dock.querySelectorAll('.line').forEach((row) => {
      const r = missed[Number(row.dataset.i)];
      row.querySelector('[data-act="hear"]').addEventListener('click', () => speak(audioFor(r.line), { slow: slow() }));
      row.querySelector('[data-act="say"]')?.addEventListener('click', async (event) => {
        const mic = event.currentTarget;
        mic.classList.add('listening');
        const heard = await listen();
        mic.classList.remove('listening');
        if (heard.error) return toast('I did not catch that. Try again.');
        const verdict = judge(r.line.es, heard.guesses);
        row.classList.toggle('fixed', verdict.grade === 'good');
        if (verdict.grade !== 'good') toast(`I heard: “${verdict.heard}”`);
      });
    });
    // A fresh address makes the router start the conversation again cleanly
    // (and, on hard, draw a new variant).
    dock.querySelector('[data-act="again"]').addEventListener('click', () => {
      location.hash = `#/play/${place.id}?level=${level}&t=${Date.now()}`;
    });
  }

  function cleanup() {
    alive = false;
    stop();
    stopListening();
    stopTracking();
    document.body.classList.remove('focus');
  }

  startTracking();
  intro();
  return cleanup;
}
