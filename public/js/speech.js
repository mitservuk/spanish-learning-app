// Listening to you speak Spanish, using the browser's built-in recognition.
// On an iPhone this is Safari's own, which needs Siri and Dictation switched on
// and may not be offered to an app opened from the Home Screen. When it is
// missing or refused, the conversation falls back to marking yourself.

import { restorePlayback, stop as stopAudio } from './audio.js';

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
export const canListen = Boolean(Recognition);

let active = null;

export function stopListening() {
  try {
    active?.stop();
  } catch {
    // Already stopped.
  }
}

// Resolves with { guesses: [...] } or { error: 'no-speech' | 'not-allowed' | ... }.
export function listen({ maxMs = 12000 } = {}) {
  return new Promise((resolve) => {
    if (!Recognition) return resolve({ error: 'unsupported' });
    stopAudio();
    const recognition = new Recognition();
    recognition.lang = 'es-ES';
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.maxAlternatives = 4;

    let guesses = [];
    let error = null;
    const timer = setTimeout(() => stopListening(), maxMs);

    recognition.onresult = (event) => {
      const result = event.results[event.results.length - 1];
      guesses = [...result].map((alternative) => alternative.transcript.trim()).filter(Boolean);
    };
    recognition.onerror = (event) => {
      error = event.error || 'failed';
    };
    recognition.onend = () => {
      clearTimeout(timer);
      active = null;
      restorePlayback();
      if (guesses.length) resolve({ guesses });
      else resolve({ error: error || 'no-speech' });
    };

    active = recognition;
    try {
      recognition.start();
    } catch {
      clearTimeout(timer);
      active = null;
      resolve({ error: 'failed' });
    }
  });
}

// Errors that mean "stop offering the microphone", not "try again".
export const isBlocked = (error) => ['unsupported', 'not-allowed', 'service-not-allowed', 'language-not-supported'].includes(error);
