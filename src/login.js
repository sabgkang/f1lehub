'use strict';
const fs = require('node:fs');
const readline = require('node:readline/promises');
const { stdin, stdout } = require('node:process');
const { saveLogin } = require('./provision');
const config = require('./config');
const { TelegramStorage } = require('./storage');
(async () => {
  if (!config.apiId || !config.apiHash) throw new Error('Set TELEGRAM_API_ID and TELEGRAM_API_HASH in .env');
  fs.mkdirSync(config.dataDir, { recursive: true, mode: 0o700 });
  const storage = new TelegramStorage(config);
  const prompt = readline.createInterface({ input: stdin, output: stdout });
  try {
    await storage.client.start({ phoneNumber: () => prompt.question('Telegram phone number: '), phoneCode: () => prompt.question('Telegram login code: '), password: () => prompt.question('Telegram 2FA password: '), onError: e => console.error(e.message) });
    await saveLogin(storage, config.dataDir);
    console.log('Telegram login ready. Keep the data directory private and backed up.');
  } finally { prompt.close(); await storage.close(); }
})().catch(e => { console.error(e.message); process.exitCode = 1; });
