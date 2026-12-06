// Makes an audio file for every sentence that does not have one yet, using
// the Spanish voices built into macOS, and uploads them to the app.
// Needs a Mac and Node 18 or newer. Costs nothing.
//
//   APP_PASSPHRASE=your-passphrase node tools/generate-audio.mjs https://your-app.example
//
// Options (environment variables):
//   VOICE    the macOS voice to use. Default "Mónica" (Spain). List the Spanish
//            ones with:  say -v '?' | grep es_ES
//            Better-sounding "Enhanced" and "Premium" voices can be downloaded in
//            System Settings > Accessibility > Spoken Content > System Voice.
//   RATE     words per minute. Default 165 (a touch slower than natural).
//   DRY_RUN  set to 1 to list what would be made without making anything.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const base = (process.argv[2] || '').replace(/\/$/, '');
const passphrase = process.env.APP_PASSPHRASE;
const voice = process.env.VOICE || 'Mónica';
const rate = process.env.RATE || '165';
const dryRun = process.env.DRY_RUN === '1';

if (!base || !passphrase) {
  console.error('Usage: APP_PASSPHRASE=... node tools/generate-audio.mjs https://your-app.example');
  process.exit(1);
}
if (process.platform !== 'darwin' && !dryRun) {
  console.error('This script uses the "say" command, which only exists on a Mac.');
  process.exit(1);
}

const headers = { authorization: `Bearer ${passphrase}` };
const response = await fetch(`${base}/api/audio-missing`, { headers });
if (!response.ok) {
  console.error(`Could not read the sentence list (${response.status}): ${(await response.json().catch(() => ({}))).error || ''}`);
  process.exit(1);
}
const { sentences } = await response.json();
console.log(`${sentences.length} sentence(s) need audio. Voice: ${voice}.`);
if (dryRun) {
  for (const s of sentences) console.log(`  ${s.id}  ${s.es}`);
  process.exit(0);
}

const dir = mkdtempSync(join(tmpdir(), 'dia-a-dia-'));
let made = 0;
try {
  for (const s of sentences) {
    const aiff = join(dir, `${s.id}.aiff`);
    const m4a = join(dir, `${s.id}.m4a`);
    // Arguments are passed as a list, never through a shell, so sentence text cannot run commands.
    execFileSync('say', ['-v', voice, '-r', rate, '-o', aiff, s.es]);
    execFileSync('afconvert', ['-f', 'm4af', '-d', 'aac', '-b', '64000', aiff, m4a]);
    const put = await fetch(`${base}/api/audio/${s.id}`, {
      method: 'PUT',
      headers: { ...headers, 'content-type': 'audio/mp4' },
      body: readFileSync(m4a),
    });
    if (!put.ok) {
      console.error(`  failed (${put.status}): ${s.es}`);
      continue;
    }
    made += 1;
    console.log(`  ${made}/${sentences.length}  ${s.es}`);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log(`Done. ${made} audio file(s) uploaded.`);
