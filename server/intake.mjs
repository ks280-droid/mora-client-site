// Run behind an HTTPS proxy with a request size limit and per-client rate limits.
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, realpathSync } from 'node:fs';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const origin = process.env.SITE_ORIGIN || 'https://ks280-droid.github.io';
const field = (s, max) => typeof s === 'string' && s.trim().length && s.length <= max && !/[\x00-\x1f\x7f]/.test(s);
function validate(x) {
  if (!x || x.version !== 1 || x.requestType !== 'smt_assisted_retrieval' ||
      typeof x.requestId !== 'string' || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(x.requestId) ||
      x.website !== '' || x.consent !== true || !field(x.consentText, 1000) ||
      !field(x.fullName, 120) || !field(x.email, 254) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x.email) ||
      !(x.company === '' || field(x.company, 160)) || !field(x.retailProvider, 120) ||
      !Array.isArray(x.meters) || !x.meters.length || x.meters.length > 50) return;
  const ids = new Set(), meters = [];
  for (const m of x.meters) {
    if (!m || typeof m.esiId !== 'string' || !/^\d{17}(?:\d{5})?$/.test(m.esiId) ||
        ids.has(m.esiId) || typeof m.meterNumber !== 'string' || !/^[A-Za-z0-9-]{1,40}$/.test(m.meterNumber)) return;
    ids.add(m.esiId);
    meters.push({ esiId: m.esiId, meterNumber: m.meterNumber });
  }
  const { fullName, email, company, retailProvider, consent, consentText } = x;
  return JSON.stringify({ fullName, email, company, retailProvider, meters, consent, consentText });
}

export function intake(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS requests (
    id TEXT PRIMARY KEY, received_utc TEXT DEFAULT CURRENT_TIMESTAMP,
    status TEXT NOT NULL DEFAULT 'new', details TEXT NOT NULL)`);
  const insert = db.prepare('INSERT INTO requests(id, details) VALUES (?, ?) ON CONFLICT(id) DO NOTHING');
  const find = db.prepare('SELECT details FROM requests WHERE id = ?');
  return createServer({ requestTimeout: 15000 }, async (req, res) => {
    const reply = code => {
      res.writeHead(code, {'Content-Type':'application/json', 'Cache-Control':'no-store'});
      res.end(JSON.stringify({ ok: code === 200 }));
    };
    if (req.url !== '/smt') return reply(404);
    if (req.headers.origin !== origin) return reply(403);
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'POST');
    if (req.method === 'OPTIONS') return reply(204);
    if (req.method !== 'POST') return reply(405);
    if (req.headers['content-type']?.split(';')[0] !== 'application/json') return reply(415);
    let x;
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 16384) return reply(413);
        chunks.push(chunk);
      }
      x = JSON.parse(Buffer.concat(chunks).toString());
    } catch { return reply(400); }
    const data = validate(x);
    if (!data) return reply(400);
    try {
      const saved = insert.run(x.requestId, data);
      if (!saved.changes && find.get(x.requestId)?.details !== data) return reply(409);
      reply(200);
    } catch { reply(503); }
  });
}

if (import.meta.main) {
  process.umask(0o077);
  const dir = process.env.SMT_DATA_DIR;
  if (!dir) throw new Error('Set SMT_DATA_DIR to a private directory outside the website');
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
  if ((realpathSync(dir) + sep).startsWith(root + sep)) throw new Error('Use storage outside the website');
  intake(new DatabaseSync(join(dir, 'requests.sqlite'))).listen(Number(process.env.PORT || 8787), '127.0.0.1');
}
