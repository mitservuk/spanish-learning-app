// Playing Spanish out loud.
//
// Two sources, best first:
//   1. A pre-made audio file for the sentence (see tools/generate-audio.mjs),
//      played through an ordinary <audio> element. iPhones play these even
//      with the ring/silent switch set to silent.
//   2. The phone's built-in Spanish voice (speech synthesis). On its own this
//      follows the silent switch, so we also ask Safari to treat the page as
//      "playback" audio, like a music app, which is the documented way to be
//      heard on silent (Safari 16.4 and later).
//
// Settings > Sound check plays both, so each can be tested on a real phone.

import { touch } from './store.js';

const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
const SLOW_RATE = 0.72;

let player;
let unlocked = false;
let current = null; // { cancel } for whatever is playing now

function askForPlayback() {
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'playback';
  } catch {
    // Not supported here; nothing to do.
  }
}

// Browsers only allow sound after a tap. On the first tap anywhere we play a
// moment of silence through our audio element, which unlocks it for later.
function unlock() {
  if (unlocked) return;
  unlocked = true;
  askForPlayback();
  player.src = SILENCE;
  player.play().catch(() => {});
  if ('speechSynthesis' in window) {
    speechSynthesis.getVoices();
    const blank = new SpeechSynthesisUtterance(' ');
    blank.volume = 0;
    speechSynthesis.speak(blank);
  }
}

export function initAudio() {
  player = new Audio();
  player.preload = 'auto';
  player.setAttribute('playsinline', '');
  askForPlayback();
  document.addEventListener('pointerdown', unlock, { capture: true, once: true });
  if ('speechSynthesis' in window) speechSynthesis.addEventListener?.('voiceschanged', () => {});
}

export const isUnlocked = () => unlocked;

// Call after using the microphone: recording switches the phone to "call"
// audio, which is quieter, and this switches it back.
export function restorePlayback() {
  askForPlayback();
}

export function stop() {
  current?.cancel();
  current = null;
}

function spanishVoice() {
  const voices = speechSynthesis.getVoices().filter((v) => v.lang?.replace('_', '-').toLowerCase().startsWith('es'));
  const spain = voices.filter((v) => v.lang.replace('_', '-').toLowerCase() === 'es-es');
  const preferred = ['Mónica', 'Monica', 'Marisol', 'Jorge'];
  return (
    spain.find((v) => /enhanced|premium/i.test(v.name)) ||
    spain.find((v) => preferred.some((name) => v.name.includes(name))) ||
    spain[0] ||
    voices[0] ||
    null
  );
}

function playFile(id, slow) {
  return new Promise((resolve, reject) => {
    const done = () => {
      player.onended = player.onerror = null;
      resolve();
    };
    player.onended = done;
    player.onerror = () => {
      player.onended = player.onerror = null;
      reject(new Error('audio file failed'));
    };
    current = {
      cancel() {
        player.pause();
        done();
      },
    };
    player.src = `/audio/${id}`;
    player.playbackRate = slow ? SLOW_RATE : 1;
    player.play().catch(reject);
  });
}

function playVoice(text, slow) {
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window)) return resolve();
    speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const voice = spanishVoice();
    if (voice) utterance.voice = voice;
    utterance.lang = 'es-ES';
    utterance.rate = slow ? SLOW_RATE : 0.95;
    // Some browsers never fire "end"; never leave a conversation waiting on it.
    const timer = setTimeout(finish, 2500 + text.length * 140);
    function finish() {
      clearTimeout(timer);
      utterance.onend = utterance.onerror = null;
      resolve();
    }
    utterance.onend = utterance.onerror = finish;
    current = {
      cancel() {
        speechSynthesis.cancel();
        finish();
      },
    };
    speechSynthesis.speak(utterance);
  });
}

// Says a sentence. Resolves when it has finished (or been stopped).
// `source` can force 'file' or 'voice' for the sound check.
export async function speak(sentence, { slow = false, source } = {}) {
  if (!sentence?.es) return;
  stop();
  touch();
  const useFile = source ? source === 'file' : Boolean(sentence.has_audio);
  if (useFile) {
    try {
      await playFile(sentence.id, slow);
      return;
    } catch (err) {
      if (source === 'file') throw err;
    }
  }
  await playVoice(sentence.es, slow);
}

export function audioInfo() {
  const hasVoices = 'speechSynthesis' in window;
  const voice = hasVoices ? spanishVoice() : null;
  return {
    session: navigator.audioSession ? navigator.audioSession.type : null,
    voice: voice ? `${voice.name} (${voice.lang})` : null,
    hasVoices,
  };
}
