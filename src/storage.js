'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { TelegramClient, Api } = require('teleproto');
const { StringSession } = require('teleproto/sessions');
const { CustomFile } = require('teleproto/client/uploads');

class TelegramStorage {
  constructor(config) {
    this.config = config;
    this.sessionPath = path.join(config.dataDir, 'telegram.session');
    const session = fs.existsSync(this.sessionPath) ? fs.readFileSync(this.sessionPath, 'utf8').trim() : '';
    this.client = new TelegramClient(new StringSession(session), config.apiId, config.apiHash, { connectionRetries: 5, deviceModel: 'f1lehub' });
    this.client.setLogLevel('error');
  }
  async connect() {
    await this.client.connect();
    if (!(await this.client.checkAuthorization())) throw new Error('Telegram 尚未登入；請先執行 npm run telegram:login。');
    const channelFile = path.join(this.config.dataDir, 'telegram-channel.json');
    if (!fs.existsSync(channelFile)) throw new Error('找不到 Telegram 頻道設定；請先執行 npm run telegram:login。');
    const channel = JSON.parse(fs.readFileSync(channelFile, 'utf8'));
    const bigInt = require('big-integer');
    this.peer = new Api.InputPeerChannel({ channelId: bigInt(channel.id), accessHash: bigInt(channel.accessHash) });
  }
  async upload(file, filename, size, uploadId) {
    const message = await this.client.sendFile(this.peer, { file: new CustomFile(filename, size, file), forceDocument: true, caption: `f1lehub:${uploadId}`, workers: 3 });
    return String(message.id);
  }
  async *read(messageId, start, length) {
    const [message] = await this.client.getMessages(this.peer, { ids: [Number(messageId)] });
    if (!message || !message.media) throw new Error('Telegram file is unavailable');
    let remaining = length;
    for await (const chunk of this.client.iterDownload(message, { offset: start, requestSize: 512 * 1024 })) {
      if (!remaining) break;
      const part = chunk.subarray(0, remaining);
      remaining -= part.length;
      yield part;
      if (!remaining) break;
    }
    if (remaining) throw new Error('Telegram download ended early');
  }
  async delete(messageId) { await this.client.deleteMessages(this.peer, [Number(messageId)], { revoke: true }); }
  async close() { await this.client.disconnect(); }
}
module.exports = { TelegramStorage };
