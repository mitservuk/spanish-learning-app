// Run the whole app on your own computer, with no Cloudflare account and no
// installs:  node tools/dev-server.mjs   then open http://localhost:8787
// The passphrase is "dev". Data lives in .dev/dev.sqlite (audio is in memory).

import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import worker from '../src/worker.js';
import { makeEnv } from './dev-env.mjs';

const port = Number(process.env.PORT || 8787);
const dir = fileURLToPath(new URL('../.dev', import.meta.url));
mkdirSync(dir, { recursive: true });
const env = makeEnv({ passphrase: process.env.APP_PASSPHRASE || 'dev', database: process.env.DB_FILE || `${dir}/dev.sqlite` });
const workerFirst = ['/api/', '/audio/', '/content/'];

createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  const request = new Request(`http://${req.headers.host}${req.url}`, {
    method: req.method,
    headers: req.headers,
    body: hasBody ? Buffer.concat(chunks) : undefined,
  });
  const path = new URL(request.url).pathname;
  const response = workerFirst.some((p) => path.startsWith(p))
    ? await worker.fetch(request, env, { waitUntil() {} })
    : await env.ASSETS.fetch(request);
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(Buffer.from(await response.arrayBuffer()));
}).listen(port, () => console.log(`Día a día is running at http://localhost:${port} (passphrase: ${env.APP_PASSPHRASE})`));
