// Settings: how the app sounds and behaves, your content, and your data.

import { state, setSetting, load, syncLibrary } from '../store.js';
import { api } from '../api.js';
import { speak, audioInfo } from '../audio.js';
import { canListen } from '../speech.js';
import { VERSION } from '../version.js';
import { esc, plural, toast, confirmTap } from '../util.js';

const SAMPLE = { id: 'sample', es: 'Hola, ¿qué tal? Esto es una prueba de sonido.', has_audio: 0 };

const toggle = (key, label, detail) => `
  <div class="setting">
    <span><b>${label}</b><small>${detail}</small></span>
    <button class="switch" role="switch" data-toggle="${key}" aria-checked="${Boolean(state.settings[key])}" aria-label="${label}"></button>
  </div>`;

const stepper = (key, label, detail, { min, max, step, unit }) => `
  <div class="setting">
    <span><b>${label}</b><small>${detail}</small></span>
    <span class="stepper" data-step="${key}" data-min="${min}" data-max="${max}" data-by="${step}">
      <button aria-label="Less">−</button><output>${state.settings[key]}${unit}</output><button aria-label="More">+</button>
    </span>
  </div>`;

const choice = (key, label, options) => `
  <div class="setting wrap">
    <span><b>${label}</b></span>
    <div class="segmented" role="radiogroup" aria-label="${label}">
      ${Object.entries(options).map(([value, text]) =>
        `<button role="radio" data-choice="${key}" data-value="${value}" aria-checked="${state.settings[key] === value}">${text}</button>`).join('')}
    </div>
  </div>`;

export function settings(root) {
  const withAudio = state.sentences.filter((s) => s.has_audio).length;
  const info = audioInfo();

  root.innerHTML = `
    <header class="page-head"><h1>Settings</h1></header>

    <section class="panel">
      <h2>Listening</h2>
      ${toggle('slowAudio', 'Slower speech', 'Play Spanish at about three-quarter speed.')}
      ${toggle('autoplay', 'Play cards automatically', 'Say each feed card as it arrives.')}
      ${toggle('showEnglish', 'Always show English', 'Otherwise it stays hidden until you tap.')}
      <div class="setting wrap">
        <span><b>Sound check</b>
          <small>Flick the phone to silent, then try both. ${withAudio} of ${plural(state.sentences.length, 'sentence')} ${withAudio === 1 ? 'has' : 'have'} an audio file; the rest use the phone's voice.</small>
          <small>Voice: ${esc(info.voice || 'no Spanish voice found')}. Audio mode: ${esc(info.session || 'not offered by this browser')}. Microphone: ${canListen ? 'available' : 'not available here'}.</small>
        </span>
        <div class="button-row">
          <button class="btn" data-act="test-voice">Phone voice</button>
          <button class="btn" data-act="test-file" ${withAudio ? '' : 'disabled'}>Audio file</button>
        </div>
      </div>
    </section>

    <section class="panel">
      <h2>Practice</h2>
      ${stepper('dailyGoal', 'Daily goal', 'Minutes a day, shown on Home.', { min: 5, max: 60, step: 5, unit: ' min' })}
      ${stepper('newPerDay', 'New sentences a day', 'How many new cards the feed introduces.', { min: 0, max: 30, step: 2, unit: '' })}
      ${choice('difficulty', 'Conversation level', { easy: 'Easy', normal: 'Normal', hard: 'Hard' })}
      ${choice('corrections', 'Corrections in conversations', { end: 'At the end', now: 'Straight away' })}
    </section>

    <section class="panel">
      <h2>Scripts and sentences</h2>
      <p>Paste what Claude gives you (the prompt is in docs/SCRIPT_PROMPT.md), or choose a file.</p>
      <textarea id="import-text" rows="5" spellcheck="false" placeholder='{ "format": "spanish-app/v1", … }'></textarea>
      <div class="button-row">
        <button class="btn primary" data-act="import">Import</button>
        <label class="btn">Choose a file<input type="file" id="import-file" accept=".json,application/json" hidden></label>
      </div>
      <div class="setting">
        <span><b>Library</b><small>Re-read the scripts that ship with the app. Safe to repeat.</small></span>
        <button class="btn" data-act="sync">Update</button>
      </div>
    </section>

    <section class="panel">
      <h2>Your data</h2>
      <p>${state.hasFileStorage
        ? 'A full copy is saved automatically every Monday, and the last twelve are kept.'
        : 'Automatic weekly backups are off because file storage is not set up yet.'}</p>
      <div class="button-row">
        <button class="btn" data-act="export">Download a backup</button>
        <label class="btn">Restore from a backup<input type="file" id="restore-file" accept=".json,application/json" hidden></label>
      </div>
      <div class="setting">
        <span><b>Reset progress</b><small>Forget all reviews, minutes and streaks. Your sentences stay.</small></span>
        <button class="btn danger" data-act="reset">Reset</button>
      </div>
    </section>

    <section class="panel">
      <h2>About</h2>
      <div class="setting">
        <span><b>Version ${VERSION}</b><small id="update-note">Tap to see whether a newer one is live.</small></span>
        <button class="btn" data-act="update">Check for updates</button>
      </div>
      <div class="setting">
        <span><b>Signed in on this device</b></span>
        <button class="btn" data-act="signout">Sign out</button>
      </div>
    </section>`;

  const act = (name) => root.querySelector(`[data-act="${name}"]`);
  const guarded = (fn) => async (...args) => {
    try {
      await fn(...args);
    } catch (err) {
      toast(err.message);
    }
  };

  root.querySelectorAll('[data-toggle]').forEach((button) => {
    button.addEventListener('click', () => {
      const on = button.getAttribute('aria-checked') !== 'true';
      button.setAttribute('aria-checked', String(on));
      setSetting(button.dataset.toggle, on);
    });
  });

  root.querySelectorAll('[data-step]').forEach((el) => {
    const { step: key, min, max, by } = el.dataset;
    const [less, more] = el.querySelectorAll('button');
    const output = el.querySelector('output');
    const unit = output.textContent.replace(/^[\d.]+/, '');
    const change = (delta) => {
      const value = Math.min(Number(max), Math.max(Number(min), state.settings[key] + delta));
      setSetting(key, value);
      output.textContent = value + unit;
    };
    less.addEventListener('click', () => change(-Number(by)));
    more.addEventListener('click', () => change(Number(by)));
  });

  root.querySelectorAll('[data-choice]').forEach((button) => {
    button.addEventListener('click', () => {
      setSetting(button.dataset.choice, button.dataset.value);
      root.querySelectorAll(`[data-choice="${button.dataset.choice}"]`).forEach((b) => b.setAttribute('aria-checked', String(b === button)));
    });
  });

  act('test-voice').addEventListener('click', () => speak(SAMPLE, { source: 'voice', slow: state.settings.slowAudio }));
  act('test-file').addEventListener('click', guarded(async () => {
    const sample = state.sentences.find((s) => s.has_audio);
    await speak(sample, { source: 'file', slow: state.settings.slowAudio }).catch(() => {
      throw new Error('The audio file would not play.');
    });
  }));

  const importJson = guarded(async (text) => {
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error('That is not valid JSON. Copy the whole block, from the first { to the last }.');
    }
    const result = await api('/api/import', { method: 'POST', body: data });
    await load();
    root.querySelector('#import-text').value = '';
    toast(`Imported ${plural(result.scripts, 'conversation')} and ${plural(result.sentences, 'sentence')}`);
  });
  act('import').addEventListener('click', () => {
    const text = root.querySelector('#import-text').value.trim();
    // Claude often wraps JSON in a code fence; accept it either way.
    importJson(text.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, ''));
  });
  root.querySelector('#import-file').addEventListener('change', async (event) => {
    const file = event.target.files[0];
    if (file) importJson(await file.text());
    event.target.value = '';
  });

  act('sync').addEventListener('click', guarded(async () => {
    const totals = await syncLibrary();
    toast(`Library up to date: ${plural(totals.scripts, 'conversation')}, ${plural(totals.sentences, 'sentence')}`);
  }));

  act('export').addEventListener('click', guarded(async () => {
    const response = await fetch('/api/export', { credentials: 'same-origin' });
    if (!response.ok) throw new Error('The backup could not be made.');
    const name = /filename="([^"]+)"/.exec(response.headers.get('content-disposition') || '')?.[1] || 'dia-a-dia-backup.json';
    const link = document.createElement('a');
    link.href = URL.createObjectURL(await response.blob());
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  }));

  // Restoring replaces everything, so it asks twice: choose the file, then confirm.
  root.querySelector('#restore-file').addEventListener('change', async (event) => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    const label = event.target.closest('label');
    const button = document.createElement('button');
    button.className = 'btn danger';
    button.textContent = `Replace everything with ${file.name}`;
    label.replaceWith(button);
    button.addEventListener('click', guarded(async () => {
      await api('/api/restore', { method: 'POST', body: JSON.parse(await file.text()) });
      await load();
      toast('Restored from the backup');
      settings(root);
    }));
  });

  confirmTap(act('reset'), guarded(async () => {
    await api('/api/reset-progress', { method: 'POST', body: {} });
    await load();
    toast('Progress reset');
  }), 'Tap again to reset');

  act('update').addEventListener('click', guarded(async () => {
    const note = root.querySelector('#update-note');
    const live = (await api('/api/version')).version;
    if (live === VERSION) {
      note.textContent = 'You are on the latest version.';
      return;
    }
    note.textContent = `Version ${live} is available. Loading it now…`;
    setTimeout(() => location.reload(), 900);
  }));

  act('signout').addEventListener('click', guarded(async () => {
    await api('/api/logout', { method: 'POST', body: {} });
    location.reload();
  }));
}
