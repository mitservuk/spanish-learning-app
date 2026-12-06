// Quick add: save a phrase someone has just taught you.

import { state, load } from '../store.js';
import { api } from '../api.js';
import { esc, toast } from '../util.js';

export function add(root, { query }) {
  const preset = query.get('scenario') || '';
  root.innerHTML = `
    <header class="page-head">
      <h1>Add a phrase</h1>
      <p>Something you were taught, or want to be able to say. It goes straight into your feed.</p>
    </header>
    <form class="form" novalidate>
      <label>Spanish
        <textarea name="es" lang="es" rows="2" autocapitalize="sentences" autocomplete="off" spellcheck="false" required
          placeholder="Corto por detrás y por los lados"></textarea>
        <small>Tip: switch your keyboard to Spanish and use its microphone to dictate.</small>
      </label>
      <label><span>English <span class="optional">(optional)</span></span>
        <textarea name="en" rows="2" autocomplete="off" placeholder="Short back and sides"></textarea>
      </label>
      <label>Scenario
        <select name="scenario">
          <option value="">Everyday (no scenario)</option>
          ${state.scenarios.map((s) => `<option value="${s.id}"${s.id === preset ? ' selected' : ''}>${esc(s.title)}</option>`).join('')}
        </select>
      </label>
      <fieldset class="segmented" role="radiogroup" aria-label="Who says it">
        <label><input type="radio" name="who" value="me" checked><span>I say this</span></label>
        <label><input type="radio" name="who" value="them"><span>I hear this</span></label>
      </fieldset>
      <button class="btn primary" type="submit">Save phrase</button>
    </form>`;

  const form = root.querySelector('form');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    if (!data.es.trim()) return toast('Type the Spanish first.');
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    try {
      await api('/api/sentences', { method: 'POST', body: data });
      await load();
      const place = state.scenarios.find((s) => s.id === data.scenario);
      toast(`Saved to ${place ? place.title : 'Everyday'}`);
      form.es.value = '';
      form.en.value = '';
      form.es.focus();
    } catch (err) {
      toast(err.message);
    } finally {
      button.disabled = false;
    }
  });
}
