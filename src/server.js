'use strict';
const crypto = require('node:crypto');
const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');
const { TelegramStorage } = require('./storage');
const { saveLogin } = require('./provision');
const { createSetupApp } = require('./setup-app');
const { createApp } = require('./app');
(async () => {
  if (!config.apiId || !config.apiHash) throw new Error('Set TELEGRAM_API_ID and TELEGRAM_API_HASH in .env');
  const storage = new TelegramStorage(config);
  await storage.client.connect();
  const host = express(); let service = null, setup = null;
  async function startExchange() {
    await storage.connect();
    service = createApp({ ...config, storage });
    await service.cleanup();
  }
  const loggedIn = await storage.client.checkAuthorization();
  const channelFile = path.join(config.dataDir, 'telegram-channel.json');
  if (loggedIn && fs.existsSync(channelFile)) await startExchange();
  else if (loggedIn) { await saveLogin(storage, config.dataDir); await startExchange(); }
  else {
    const token = crypto.randomBytes(32).toString('hex');
    const publicUrl = process.env.PUBLIC_BASE_URL || '';
    const listenHost = process.env.HOST || '127.0.0.1';
    const setupHost = process.env.SETUP_ALLOWED_HOST || (listenHost === '0.0.0.0' ? '' : listenHost);
    setup = createSetupApp({ client: storage.client, apiId: config.apiId, apiHash: config.apiHash, token, publicUrl, setupHost, onSuccess: async () => { await saveLogin(storage, config.dataDir); await startExchange(); } });
    console.log(`Administrator setup: http://${listenHost === '0.0.0.0' ? '127.0.0.1' : listenHost}:${config.port}/admin/login/#${token}`);
    if (publicUrl) console.log(`Administrator setup: ${new URL('/admin/login/', publicUrl).href}#${token}`);
  }
  host.use('/admin/login', (req, res, next) => setup ? setup(req, res, next) : res.status(404).send('Setup is not available'));
  host.use((req, res, next) => service ? service.app(req, res, next) : res.status(503).send('Administrator must complete Telegram setup before the exchange is available.'));
  const server = host.listen(config.port, process.env.HOST || '127.0.0.1', () => console.log(`f1lehub listening on port ${config.port}`));
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close(async () => { if (service) service.close(); await storage.close(); process.exit(0); }));
})().catch(err => { console.error(err.message); process.exitCode = 1; });
