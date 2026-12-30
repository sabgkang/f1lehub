'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { Api } = require('teleproto');
const { createSetupApp } = require('../src/setup-app');

test('phone sign-in requires token and runs setup once', async t => {
  let saved = 0;
  const client = {
    async sendCode(credentials, phone) { assert.equal(phone, '+886912345678'); return { phoneCodeHash: 'hash', isCodeViaApp: true }; },
    async invoke(request) { assert.ok(request instanceof Api.auth.SignIn); assert.equal(request.phoneCode, '12345'); return new Api.auth.Authorization({ user: new Api.User({ id: 1 }) }); }
  };
  const app = createSetupApp({ client, apiId: 123, apiHash: 'hash', token: 'secret', onSuccess: async () => { saved++; } });
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}`;
  const post = (action, value, token = 'secret', extra = {}) => fetch(`${url}/api/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Setup-Token': token, ...extra }, body: JSON.stringify({ value }) });
  assert.equal((await post('phone', '+886912345678', 'wrong')).status, 403);
  assert.equal((await post('phone', '+886912345678', 'secret', { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await post('phone', '+886912345678')).status, 200);
  assert.equal((await post('code', '12345').then(r => r.json())).stage, 'done');
  assert.equal(saved, 1);
  assert.equal((await post('code', '12345')).status, 409);
});

test('setup accepts the configured local address and rejects other hosts', async t => {
  const app = createSetupApp({ client: {}, apiId: 1, apiHash: 'hash', token: 'secret', setupHost: '10.3.36.39', onSuccess: async () => {} });
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const status = host => new Promise((resolve, reject) => {
    http.get({ hostname: '127.0.0.1', port: server.address().port, headers: { Host: host }, agent: false }, res => { res.resume(); resolve(res.statusCode); }).on('error', reject);
  });
  assert.equal(await status('10.3.36.39:9000'), 200);
  assert.equal(await status('other.example:9000'), 403);
});
