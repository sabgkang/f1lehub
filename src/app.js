'use strict';
const express = require('express');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { Transform, Readable } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const { DatabaseSync } = require('node:sqlite');

const TTL = { download: 7 * 86400000, '1m': 60000, '1h': 3600000, '24h': 86400000 };
const nameOK = s => /^[a-zA-Z0-9_-]{1,64}$/.test(s) && !['api', 'health', 'favicon'].includes(s.toLowerCase());
function createApp({ dataDir, maxBytes, storage, clock = Date.now }) {
  fs.mkdirSync(path.join(dataDir, 'tmp'), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path.join(dataDir, 'index.sqlite'));
  db.exec(`PRAGMA journal_mode = WAL; CREATE TABLE IF NOT EXISTS boxes (
    name TEXT PRIMARY KEY, upload_id TEXT NOT NULL, status TEXT NOT NULL, filename TEXT NOT NULL,
    size INTEGER NOT NULL DEFAULT 0, message_id TEXT, policy TEXT NOT NULL,
    created_at INTEGER NOT NULL, expires_at INTEGER, downloading INTEGER NOT NULL DEFAULT 0
  );`);
  db.prepare("DELETE FROM boxes WHERE status = 'uploading'").run();
  db.prepare('UPDATE boxes SET downloading = 0').run();
  for (const f of fs.readdirSync(path.join(dataDir, 'tmp'))) { try { fs.unlinkSync(path.join(dataDir, 'tmp', f)); } catch {} }
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => { res.set('X-Content-Type-Options', 'nosniff'); res.set('Cache-Control', 'no-store'); res.set('Referrer-Policy', 'no-referrer'); next(); });
  app.use('/assets', express.static(path.join(__dirname, '..', 'public'), { index: false }));
  const get = name => db.prepare('SELECT * FROM boxes WHERE name = ?').get(name);
  const visible = row => row && row.status === 'ready' && row.expires_at > clock();
  const safeFilename = value => {
    const name = String(value || 'download').replace(/[\\/\x00-\x1f\x7f]/g, '_').slice(0, 200);
    return name === '.' || name === '..' ? 'download' : name;
  };
  async function cleanup() {
    db.prepare("UPDATE boxes SET status = 'deleting' WHERE status = 'ready' AND expires_at <= ? AND downloading = 0").run(clock());
    const pending = db.prepare("SELECT * FROM boxes WHERE status = 'deleting'").all();
    for (const row of pending) {
      try { if (row.message_id) await storage.delete(row.message_id); db.prepare("DELETE FROM boxes WHERE name = ? AND status = 'deleting'").run(row.name); }
      catch (err) { console.error('Cleanup failed:', err.message); }
    }
  }
  app.get('/health', (req, res) => res.json({ status: 'ok' }));
  app.get('/api/:box', (req, res) => {
    if (!nameOK(req.params.box)) return res.status(400).json({ error: 'Invalid exchange name' });
    const row = get(req.params.box);
    if (!row) return res.json({ status: 'available', maxBytes });
    if (!visible(row)) return res.json({ status: row.status === 'uploading' ? 'uploading' : 'unavailable' });
    res.json({ status: 'ready', filename: row.filename, size: row.size, policy: row.policy, expiresAt: row.expires_at });
  });
  app.put('/:box', async (req, res) => {
    const name = req.params.box;
    if (!nameOK(name)) return res.status(400).json({ error: 'Invalid exchange name' });
    const policy = req.get('X-F1lehub-Expiry') || 'download';
    if (!Object.hasOwn(TTL, policy)) return res.status(400).json({ error: 'Invalid expiry: use download, 1m, 1h or 24h' });
    const length = req.get('content-length');
    if (length && (!/^\d+$/.test(length) || Number(length) > maxBytes)) return res.status(413).json({ error: 'File too large' });
    let filename;
    try { filename = safeFilename(decodeURIComponent(req.get('X-F1lehub-Filename') || name)); } catch { return res.status(400).json({ error: 'Invalid filename encoding' }); }
    const id = crypto.randomUUID();
    try { db.prepare("INSERT INTO boxes (name, upload_id, status, filename, policy, created_at) VALUES (?, ?, 'uploading', ?, ?, ?)").run(name, id, filename, policy, clock()); }
    catch (e) { if (e.message.includes('UNIQUE')) return res.status(409).json({ error: 'Exchange name already in use' }); throw e; }
    const tmp = path.join(dataDir, 'tmp', id);
    let size = 0, messageId;
    try {
      const limit = new Transform({ transform(chunk, enc, cb) { size += chunk.length; cb(size > maxBytes ? Object.assign(new Error('File too large'), { status: 413 }) : null, chunk); } });
      await pipeline(req, limit, fs.createWriteStream(tmp, { flags: 'wx', mode: 0o600 }));
      if (!size) throw Object.assign(new Error('Empty files are not supported'), { status: 400 });
      messageId = await storage.upload(tmp, filename, size, id);
      db.prepare("UPDATE boxes SET status='ready', size=?, message_id=?, expires_at=? WHERE name=? AND upload_id=?").run(size, messageId, clock() + TTL[policy], name, id);
      res.status(201).json({ name, filename, size, policy, url: `/${name}` });
    } catch (err) {
      if (messageId) { try { await storage.delete(messageId); } catch (e) { console.error('Failed to clean Telegram upload:', e.message); } }
      db.prepare('DELETE FROM boxes WHERE name = ? AND upload_id = ?').run(name, id);
      if (!res.destroyed && !res.headersSent) res.status(err.status || 500).json({ error: err.status ? err.message : 'Upload failed' });
      if (!err.status) console.error('Upload failed:', err.message);
    } finally { await fsp.rm(tmp, { force: true }).catch(() => {}); }
  });
  async function download(req, res) {
    const name = req.params.box, row = get(name);
    if (!nameOK(name)) return res.status(400).send('Invalid exchange name');
    if (!visible(row)) return res.status(404).send('File not found or expired');
    let start = 0, end = row.size - 1;
    if (req.headers.range && row.policy !== 'download') {
      const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
      if (!match || (!match[1] && !match[2])) return res.status(416).set('Content-Range', `bytes */${row.size}`).end();
      if (!match[1]) start = Math.max(0, row.size - Number(match[2]));
      else { start = Number(match[1]); if (match[2]) end = Math.min(end, Number(match[2])); }
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= row.size) return res.status(416).set('Content-Range', `bytes */${row.size}`).end();
      res.status(206).set('Content-Range', `bytes ${start}-${end}/${row.size}`);
    }
    if (row.policy === 'download') {
      const result = db.prepare("UPDATE boxes SET downloading=1 WHERE name=? AND status='ready' AND downloading=0 AND expires_at > ?").run(name, clock());
      if (!result.changes) return res.status(409).send('Download already in progress');
    }
    res.set({ 'Content-Type': 'application/octet-stream', 'Content-Length': String(end - start + 1), 'Content-Disposition': `attachment; filename="download"; filename*=UTF-8''${encodeURIComponent(row.filename).replace(/['()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase())}`, 'Accept-Ranges': row.policy === 'download' ? 'none' : 'bytes' });
    let complete = false;
    try {
      await pipeline(Readable.from(storage.read(row.message_id, start, end - start + 1)), res);
      complete = true;
    } catch (err) { console.error('Download interrupted:', err.message); if (!res.headersSent && !res.destroyed) res.status(502).end(); }
    finally {
      if (row.policy === 'download') {
        db.prepare("UPDATE boxes SET downloading=0, status=? WHERE name=? AND upload_id=?").run(complete ? 'deleting' : 'ready', name, row.upload_id);
        if (complete) cleanup().catch(err => console.error(err.message));
      }
    }
  }
  // HEAD is metadata-only and must never consume a one-time download.
  app.head(['/download/:box', '/:box'], (req, res) => {
    const row = get(req.params.box);
    if (!visible(row)) return res.status(404).end();
    res.set('Content-Length', String(row.size));
    res.set('Accept-Ranges', row.policy === 'download' ? 'none' : 'bytes');
    res.end();
  });
  app.get('/download/:box', download);
  app.get('/:box', (req, res, next) => {
    if (!nameOK(req.params.box)) return res.status(400).send('Invalid exchange name');
    if (/\bWget\//i.test(req.get('user-agent') || '')) return download(req, res).catch(next);
    res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
  });
  app.get('/', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));
  const timer = setInterval(() => cleanup().catch(err => console.error(err.message)), 30000); timer.unref();
  return { app, cleanup, close() { clearInterval(timer); db.close(); } };
}
module.exports = { createApp };
