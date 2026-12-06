# Plan and decisions

The full brief is in `docs/BRIEF.md`. This page records what was built, the judgement calls, and what comes next.

## Architecture

- **One Cloudflare Worker** (`src/worker.js`) serves a small JSON API, the audio files and the content library.
- **Static assets** (`public/`) are the app itself: plain HTML, CSS and JavaScript modules. No framework, no build step, no npm dependencies.
- **D1** holds scenarios, scripts, sentences, review progress, daily activity and settings.
- **R2** holds audio files and the weekly backups. It is optional: without it the app uses the phone's voice and skips the automatic backup.
- The phone keeps a copy of the last state it saw and a queue of unsent changes, so a patch of bad signal does not lose a review. The server is always the source of truth.

## Data model

| Table | What it holds |
| --- | --- |
| `scenarios` | The situations (hairdresser, neighbours), their order, and when each was last used. |
| `scripts` | Role-plays. `kind` is `main` or `variant`. Lines are stored as JSON. |
| `sentences` | One row per distinct Spanish sentence. The id is a hash of the text, so the same line in three scripts is one card. |
| `progress` | Spaced-repetition state per sentence. |
| `activity` | Seconds, reviews and conversations per day. Drives the dashboard. |
| `settings` | Your choices, so they follow you across devices. |

## Judgement calls

- **Every script line is a feed card**, including the other person's lines ("You will hear"). Not understanding the reply was the problem at the chicken takeaway, so listening is practised as much as speaking.
- **Three levels, not two.** Easy shows your Spanish lines. Normal hides them behind a hint. Hard draws a random variant and hides the other person's text until you tap, so you listen first.
- **Corrections default to the end of the conversation**, with a hint and "hear it" available at any point. The setting switches to stopping on each miss.
- **Replaying a script you know cannot inflate your progress.** A line you get right only moves forward if it was new or due.
- **New sentences are rationed** (8 a day by default) so the feed stays a few minutes long.
- **Streaks without guilt.** The streak is a plain number, today not being done yet does not break it, and nothing nags.
- **Sign-in is one passphrase**, kept as a Worker secret, exchanged for a signed cookie that lasts 180 days. Wrong guesses are limited to 8 per 15 minutes. Cloudflare Access in front of the app would be a stronger alternative and needs no code change.
- **Spanish in a serif, everything else in a sans-serif.** The Spanish is always the largest thing on screen.

## Not yet tested on a real iPhone

These depend on Safari behaviour that cannot be checked from a development machine. Settings > Sound check exists to test the first two.

1. Sound with the ring/silent switch set to silent, for both pre-made audio files and the phone's voice.
2. Speech recognition accuracy with learner Spanish, in Safari and when opened from the Home Screen.
3. Volume after using the microphone (iOS switches to "call" audio while recording; the app switches back).

## Next

In rough order:

1. **Words tab.** The most common everyday words, each linked to your own sentences, with coverage shown.
2. **Verbs tab.** Present tense and "ir a" for the future, with your own sentence for each form.
3. **Quick add by voice**, and recording a local person saying a phrase.
4. **Offline use** through a service worker.
5. Editing a sentence's English from its card.
