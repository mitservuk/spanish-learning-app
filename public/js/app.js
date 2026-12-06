// Starts the app, handles signing in, and swaps screens as the address changes.

import { api } from './api.js';
import { load } from './store.js';
import { initAudio } from './audio.js';
import { toast, esc } from './util.js';
import { home } from './views/home.js';
import { feed } from './views/feed.js';
import { scenarios, scenarioPage } from './views/scenarios.js';
import { conversation } from './views/conversation.js';
import { add } from './views/add.js';
import { settings } from './views/settings.js';

// Address -> screen, and which tab to light up.
const routes = {
  home: { view: home, tab: 'home' },
  feed: { view: feed, tab: 'feed' },
  scenarios: { view: scenarios, tab: 'scenarios' },
  scenario: { view: scenarioPage, tab: 'scenarios' },
  play: { view: conversation, tab: 'scenarios' },
  add: { view: add, tab: 'add' },
  settings: { view: settings, tab: 'settings' },
};

const main = document.getElementById('view');
const tabs = document.getElementById('tabs');
let leave = null; // tidy-up function returned by the current screen
let signedIn = false;

function render() {
  if (!signedIn) return;
  leave?.();
  leave = null;
  const [path, queryText = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const [name, ...args] = path.split('/');
  const route = routes[name] || routes.home;
  const key = routes[name] ? name : 'home';
  main.className = `view view-${key}`;
  main.scrollTop = 0;
  tabs.querySelectorAll('a').forEach((a) => a.toggleAttribute('aria-current', a.dataset.tab === route.tab));
  leave = route.view(main, { args, query: new URLSearchParams(queryText) }) || null;
}

function showLogin(message = '') {
  signedIn = false;
  leave?.();
  leave = null;
  tabs.hidden = true;
  document.body.classList.remove('focus');
  main.className = 'view view-login';
  main.innerHTML = `
    <div class="tiles" aria-hidden="true"></div>
    <form class="login">
      <h1 class="es" lang="es">Día a día</h1>
      <p>Everyday Spanish, built around your own life.</p>
      <label>Passphrase
        <input type="password" name="passphrase" autocomplete="current-password" required>
      </label>
      <p class="error" role="alert">${esc(message)}</p>
      <button class="btn primary" type="submit">Sign in</button>
    </form>`;
  const form = main.querySelector('form');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button');
    button.disabled = true;
    try {
      await api('/api/login', { method: 'POST', body: { passphrase: form.passphrase.value } });
      await start();
    } catch (err) {
      form.querySelector('.error').textContent = err.message;
      button.disabled = false;
    }
  });
}

async function start() {
  try {
    await load();
  } catch (err) {
    if (err.status === 401) return showLogin();
    main.className = 'view';
    main.innerHTML = `<header class="page-head"><h1>The app could not start</h1><p>${esc(err.message)}</p>
      <p><button class="btn primary">Try again</button></p></header>`;
    main.querySelector('button').addEventListener('click', () => location.reload());
    return;
  }
  signedIn = true;
  tabs.hidden = false;
  render();
}

window.addEventListener('hashchange', render);
window.addEventListener('signed-out', () => {
  if (signedIn) showLogin('You have been signed out. Sign in again to carry on.');
});
window.addEventListener('unhandledrejection', (event) => {
  console.error(event.reason);
  toast('Something went wrong. Try that again.');
});

initAudio();
start();
