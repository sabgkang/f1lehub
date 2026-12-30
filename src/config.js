'use strict';
require('dotenv').config({ quiet: true });
const path = require('node:path');
const dataDir = path.resolve(process.env.DATA_DIR || './data');
const maxBytes = Number(process.env.MAX_FILE_BYTES || 1900 * 1024 * 1024);
if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes >= 2 * 1024 ** 3) throw new Error('MAX_FILE_BYTES must be a positive integer below 2 GiB');
module.exports = { dataDir, maxBytes, apiId: Number(process.env.TELEGRAM_API_ID), apiHash: process.env.TELEGRAM_API_HASH, port: Number(process.env.PORT || 9000) };
