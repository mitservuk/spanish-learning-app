// Stand-ins for Cloudflare's D1, R2 and static assets, so the Worker can run
// under plain Node for local development and tests. Needs Node 22.5 or newer
// (for the built-in SQLite). Nothing here is used in production.

import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

class Statement {
  constructor(db, sql, args = []) {
    this.db = db;
    this.sql = sql;
    this.args = args;
  }
  bind(...args) {
    return new Statement(this.db, this.sql, args.map((a) => (a === undefined ? null : a)));
  }
  async all() {
    const results = this.db.prepare(this.sql).all(...this.args).map((row) => ({ ...row }));
    return { results, success: true, meta: {} };
  }
  async first(column) {
    const row = this.db.prepare(this.sql).get(...this.args);
    if (row == null) return null;
    return column ? row[column] : { ...row };
  }
  async run() {
    const info = this.db.prepare(this.sql).run(...this.args);
    return { results: [], success: true, meta: { changes: Number(info.changes) } };
  }
}

export function makeDatabase(file = ':memory:') {
  const db = new DatabaseSync(file);
  for (const name of readdirSync(join(root, 'migrations')).sort()) {
    db.exec(readFileSync(join(root, 'migrations', name), 'utf8'));
  }
  return {
    prepare: (sql) => new Statement(db, sql),
    async batch(statements) {
      db.exec('BEGIN');
      try {
        const out = [];
        for (const s of statements) out.push(await s.all());
        db.exec('COMMIT');
        return out;
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },
    async exec(sql) {
      db.exec(sql);
    },
  };
}

export function makeBucket() {
  const files = new Map();
  return {
    files,
    async put(key, value, options = {}) {
      const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : new Uint8Array(value);
      files.set(key, { bytes, httpMetadata: options.httpMetadata || {} });
    },
    async get(key, options = {}) {
      const file = files.get(key);
      if (!file) return null;
      const size = file.bytes.length;
      let bytes = file.bytes;
      let range;
      const header = options.range?.get?.('range');
      const m = header && header.match(/^bytes=(\d*)-(\d*)$/);
      if (m && (m[1] || m[2])) {
        const offset = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
        const end = m[1] && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1;
        range = { offset, length: end - offset + 1 };
        bytes = file.bytes.slice(offset, end + 1);
      }
      return { body: bytes, size, range, httpMetadata: file.httpMetadata, httpEtag: `"${key}-${size}"` };
    },
    async delete(keys) {
      for (const key of [].concat(keys)) files.delete(key);
    },
    async list({ prefix = '' } = {}) {
      return { objects: [...files.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) };
    },
  };
}

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json', '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

export function makeAssets() {
  const base = join(root, 'public');
  return {
    async fetch(request) {
      let path = normalize(decodeURIComponent(new URL(request.url).pathname));
      if (path.endsWith('/')) path += 'index.html';
      const file = join(base, path);
      if (!file.startsWith(base)) return new Response('Not found', { status: 404 });
      try {
        return new Response(await readFile(file), {
          headers: { 'content-type': TYPES[extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' },
        });
      } catch {
        return new Response('Not found', { status: 404 });
      }
    },
  };
}

export function makeEnv({ passphrase = 'dev', database } = {}) {
  return { APP_PASSPHRASE: passphrase, DB: makeDatabase(database), FILES: makeBucket(), ASSETS: makeAssets() };
}
