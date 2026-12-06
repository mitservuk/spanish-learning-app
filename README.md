# Día a día

A personal Spanish-learning web app, built around real situations from one person's life in Málaga. Scroll a feed of your own sentences, rehearse whole conversations out loud, and save phrases people teach you.

- No dependencies and no build step. Plain HTML, CSS and JavaScript on Cloudflare Workers, D1 and R2.
- No running AI costs. Scripts are written in chat with Claude and imported.
- One user, behind a passphrase.

| Read this | For |
| --- | --- |
| `docs/BRIEF.md` | The original brief and every decision in it. |
| `docs/PLAN.md` | What was built, the judgement calls, what is untested, what is next. |
| `docs/IMPORT_FORMAT.md` | The JSON format for scripts and sentences. |
| `docs/SCRIPT_PROMPT.md` | A prompt to paste into Claude to get new scripts in that format. |

## Try it on your computer

Needs Node 22.5 or newer. Nothing to install.

```sh
node tools/dev-server.mjs
```

Open http://localhost:8787 and sign in with the passphrase `dev`. Tap **Load the starter library**. Data is kept in `.dev/dev.sqlite`.

Run the tests with `node --test`.

## Put it on Cloudflare

You need a Cloudflare account and Node. `npx wrangler` downloads Cloudflare's command-line tool the first time you use it.

1. Sign in.
   ```sh
   npx wrangler login
   ```
2. Create the database. Copy the `database_id` it prints into `wrangler.toml`.
   ```sh
   npx wrangler d1 create spanish-learning-app
   ```
3. Create the tables.
   ```sh
   npx wrangler d1 migrations apply spanish-learning-app --remote
   ```
4. Create the file storage for audio and backups. R2 has a free allowance, but Cloudflare may ask you to add a payment card before you can switch it on. To skip it for now, delete the `[[r2_buckets]]` block from `wrangler.toml`; the app still works.
   ```sh
   npx wrangler r2 bucket create spanish-learning-app
   ```
5. Choose a passphrase. Make it long: it is the only thing protecting the app.
   ```sh
   npx wrangler secret put APP_PASSPHRASE
   ```
6. Deploy.
   ```sh
   npx wrangler deploy
   ```

Wrangler prints the address. Open it on your iPhone in Safari, sign in, and tap **Load the starter library**.

To deploy automatically on every push, connect this GitHub repository to the Worker in the Cloudflare dashboard (Workers & Pages > your Worker > Settings > Builds).

### Add it to your Home Screen

In Safari, tap Share, then **Add to Home Screen**. Test the microphone both ways: Safari's speech recognition has not always been available to Home Screen apps. If it is not, the app notices and lets you mark yourself.

## First things to test on the iPhone

Open **Settings > Sound check**.

1. Flick the ring/silent switch to silent.
2. Tap **Phone voice**. You should hear Spanish. The line underneath shows the voice in use and whether Safari offered "playback" audio mode.
3. After generating audio files (below), tap **Audio file** as well.
4. Start a conversation and try the microphone. If it mishears you often, use "Mark it myself instead" and make a note of it. There are other free options to try.

For a better built-in voice, download an Enhanced Spanish (Spain) voice on the phone: Settings > Accessibility > Spoken Content > Voices > Spanish.

## Adding scripts

1. Open `docs/SCRIPT_PROMPT.md`, paste the prompt into a chat with Claude and describe the scenario.
2. Copy the JSON it returns.
3. In the app: **Settings > Scripts and sentences**, paste, **Import**.

To keep a script in this repository as well, save it in `public/content/`, add its file name to `public/content/index.json`, deploy, then tap **Settings > Library > Update**.

## Audio files (optional, needs a Mac)

Pre-made audio plays through an ordinary audio element, which iPhones play even on silent. It also sounds the same every time. On a Mac:

```sh
APP_PASSPHRASE=your-passphrase node tools/generate-audio.mjs https://your-app-address
```

It finds every sentence without audio, speaks it with a macOS Spanish voice, and uploads the file. Run it again whenever you add sentences. Options are at the top of the script. Sentences without a file use the phone's built-in voice.

## Backups

Three layers:

1. **Cloudflare Time Travel.** D1 can be rolled back to any minute in the last 7 days on the free plan (30 on the paid plan).
   ```sh
   npx wrangler d1 time-travel restore spanish-learning-app --timestamp=2026-12-06T09:00:00Z
   ```
2. **Weekly snapshot.** Every Monday the Worker saves a full copy to R2 under `backups/`, keeping the newest twelve.
3. **Manual export.** Settings > Your data > Download a backup. Restore it from the same place.

Audio is not in the backups, because it can be regenerated.

## Releasing a new version

1. Change the number in `public/js/version.js`.
2. Deploy.
3. In the app: **Settings > About > Check for updates**. It reloads if the live version is newer.

## Where things are

```
src/worker.js            The API, sign-in, import, backups, audio
migrations/              Database tables
public/index.html        The page
public/styles.css        All styling
public/js/app.js         Start-up, sign-in screen, routing
public/js/store.js       Data, the offline queue, time tracking
public/js/srs.js         Spaced repetition
public/js/match.js       Comparing what was heard with the line
public/js/audio.js       Playing Spanish (audio files, then the phone's voice)
public/js/speech.js      Listening (speech recognition)
public/js/views/         One file per screen
public/content/          The starter scenarios and scripts
tools/                   Local server, audio generator
tests/                   API and logic tests
```
