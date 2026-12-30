'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { Api } = require('teleproto');
async function saveLogin(storage, dataDir) {
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  fs.writeFileSync(storage.sessionPath, storage.client.session.save(), { mode: 0o600 });
  const channelFile = path.join(dataDir, 'telegram-channel.json');
  if (fs.existsSync(channelFile)) return;
  const result = await storage.client.invoke(new Api.channels.CreateChannel({ title: 'f1lehub storage', about: 'Private file exchange storage for f1lehub', broadcast: true }));
  const channel = result.chats.find(chat => chat instanceof Api.Channel);
  if (!channel?.accessHash) throw new Error('Unable to create storage channel');
  fs.writeFileSync(channelFile, JSON.stringify({ id: String(channel.id), accessHash: String(channel.accessHash) }), { mode: 0o600 });
}
module.exports = { saveLogin };
