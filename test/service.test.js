'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const run = promisify(execFile);
const { createApp } = require('../src/app');

async function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'f1lehub-test-'));
  const files = new Map(); let id = 0, now = 1000000;
  const storage = { async upload(p) { const key = String(++id); files.set(key, fs.readFileSync(p)); return key; }, async *read(key, start, length) { yield files.get(key).subarray(start, start + length); }, async delete(key) { files.delete(key); } };
  const service = createApp({ dataDir: dir, maxBytes: 1024, storage, clock: () => now });
  const server = service.app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(async () => { await new Promise(resolve => server.close(resolve)); service.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  return { url: `http://127.0.0.1:${server.address().port}`, service, files, tick: ms => now += ms };
}
test('one-time upload, HEAD, collision and download', async t => {
  const { url, files } = await fixture(t);
  let r = await fetch(`${url}/abc`, { method: 'PUT', body: 'hello', headers: { 'X-F1lehub-Filename': 'hello.txt' } }); assert.equal(r.status, 201);
  r = await fetch(`${url}/abc`, { method: 'PUT', body: 'other' }); assert.equal(r.status, 409);
  r = await fetch(`${url}/abc`, { method: 'HEAD' }); assert.equal(r.status, 200);
  r = await fetch(`${url}/abc`, { headers: { 'User-Agent': 'Wget/1.21' } }); assert.equal(await r.text(), 'hello');
  await new Promise(resolve => setImmediate(resolve));
  r = await fetch(`${url}/abc`, { headers: { 'User-Agent': 'Wget/1.21' } }); assert.equal(r.status, 404);
  assert.equal(files.size, 0);
});
test('timed files support ranges and expire', async t => {
  const { url, service, files, tick } = await fixture(t);
  const put = await fetch(`${url}/timed`, { method: 'PUT', body: 'abcdef', headers: { 'X-F1lehub-Expiry': '1m' } }); assert.equal(put.status, 201);
  const r = await fetch(`${url}/download/timed`, { headers: { Range: 'bytes=2-4' } }); assert.equal(r.status, 206); assert.equal(await r.text(), 'cde');
  tick(60000); await service.cleanup(); assert.equal(files.size, 0);
  assert.equal((await fetch(`${url}/api/timed`).then(x => x.json())).status, 'available');
});
test('validation and file size', async t => {
  const { url } = await fixture(t);
  assert.equal((await fetch(`${url}/invalid.name`, { method: 'PUT', body: 'x' })).status, 400);
  assert.equal((await fetch(`${url}/large`, { method: 'PUT', body: 'x'.repeat(1025) })).status, 413);
  assert.equal((await fetch(`${url}/valid`, { method: 'PUT', body: 'x', headers: { 'X-F1lehub-Expiry': 'bogus' } })).status, 400);
});
test('curl uploads and wget downloads with the documented URL', async t => {
  const { url } = await fixture(t);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'f1lehub-cli-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'report.pdf'), 'command-line file');
  await run('curl', ['--fail', '--silent', '--upload-file', 'report.pdf', `${url}/aabbcc`], { cwd: dir });
  await run('wget', ['-q', '-O', 'downloaded', `${url}/aabbcc`], { cwd: dir });
  assert.equal(fs.readFileSync(path.join(dir, 'downloaded'), 'utf8'), 'command-line file');
});
