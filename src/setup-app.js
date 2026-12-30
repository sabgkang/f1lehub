'use strict';
const express = require('express');
const crypto = require('node:crypto');
const path = require('node:path');
const { Api } = require('teleproto');
const { computeCheck } = require('teleproto/Password');

function createSetupApp({ client, apiId, apiHash, token, onSuccess, publicUrl, setupHost }) {
  const app = express(); let phone, codeHash, stage = 'phone', busy = false, attempts = 0;
  const configured = publicUrl ? new URL(publicUrl) : null;
  if (configured && configured.protocol !== 'https:') throw new Error('PUBLIC_BASE_URL must use HTTPS');
  const validToken = req => { const a = Buffer.from(req.get('x-setup-token') || ''); const b = Buffer.from(token); return a.length === b.length && crypto.timingSafeEqual(a, b); };
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'" });
    const host = req.get('host') || '';
    const hostname = host.replace(/:\d+$/, '').toLowerCase();
    const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host) || (setupHost && hostname === setupHost.toLowerCase());
    const external = configured && host.toLowerCase() === configured.host.toLowerCase() && req.get('x-forwarded-proto') === 'https';
    if (!local && !external) return res.status(403).end();
    const origin = req.get('origin');
    if (origin && origin !== `${external ? 'https' : 'http'}://${host}`) return res.status(403).end();
    next();
  });
  app.get('/', (req, res) => res.sendFile(path.join(__dirname, '..', 'setup', 'index.html')));
  app.get('/setup.js', (req, res) => res.sendFile(path.join(__dirname, '..', 'setup', 'setup.js')));
  app.use('/api', (req, res, next) => validToken(req) ? next() : res.status(403).json({ error: 'Invalid setup token' }));
  app.use('/api', express.json({ limit: '4kb' }));
  app.post('/api/:action', async (req, res) => {
    if (busy) return res.status(409).json({ error: 'Another request is in progress' });
    if (++attempts > 20) return res.status(429).json({ error: 'Too many attempts; restart setup' });
    busy = true;
    try {
      const value = String(req.body?.value || '').trim();
      if (req.params.action === 'phone' && stage === 'phone') {
        if (!/^\+[1-9]\d{6,14}$/.test(value)) return res.status(400).json({ error: 'Use an international phone number, e.g. +886...' });
        const result = await client.sendCode({ apiId, apiHash }, value);
        if (result.emailRequired || result.emailCodeSent) return res.status(400).json({ error: 'Telegram requires email verification. Use the terminal login instead.' });
        phone = value; codeHash = result.phoneCodeHash; stage = 'code';
        return res.json({ stage, delivery: result.isCodeViaApp ? 'app' : 'other' });
      }
      if (req.params.action === 'code' && stage === 'code') {
        if (!/^\d{3,12}$/.test(value)) return res.status(400).json({ error: 'Invalid code format' });
        try {
          const result = await client.invoke(new Api.auth.SignIn({ phoneNumber: phone, phoneCodeHash: codeHash, phoneCode: value }));
          if (!(result instanceof Api.auth.Authorization)) throw new Error('Telegram requires a different login flow');
        } catch (err) {
          if ((err.errorMessage || err.message || '').includes('SESSION_PASSWORD_NEEDED')) { stage = 'password'; return res.json({ stage }); }
          throw err;
        }
      } else if (req.params.action === 'password' && stage === 'password') {
        const password = await client.invoke(new Api.account.GetPassword());
        await client.invoke(new Api.auth.CheckPassword({ password: await computeCheck(password, value) }));
      } else return res.status(409).json({ error: 'Unexpected setup step' });
      await onSuccess(); stage = 'done'; phone = undefined; codeHash = undefined;
      res.json({ stage });
    } catch (err) {
      const code = err.errorMessage || err.message || '';
      let message = 'Telegram login failed. Try again or use terminal login.';
      if (/PHONE_CODE_INVALID/.test(code)) message = 'Incorrect verification code.';
      else if (/PHONE_CODE_EXPIRED/.test(code)) { stage = 'phone'; message = 'Code expired. Request a new code.'; }
      else if (/PASSWORD_HASH_INVALID/.test(code)) message = 'Incorrect two-step verification password.';
      else if (/FLOOD_WAIT/.test(code)) message = 'Telegram is limiting login attempts. Wait before trying again.';
      res.status(400).json({ error: message, stage });
    } finally { busy = false; }
  });
  return app;
}
module.exports = { createSetupApp };
