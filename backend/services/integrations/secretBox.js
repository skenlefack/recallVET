/**
 * AES-256-GCM encryption for connector secrets stored in rv_integration.secrets.
 *
 * Key: INTEGRATIONS_ENCRYPTION_KEY (any string, hashed to 32 bytes). Falls back to JWT_SECRET so a
 * fresh install works, but a dedicated key should be set in production: changing the key makes the
 * stored secrets unreadable (they must then be re-entered in the admin).
 */
const crypto = require('crypto');
const logger = require('../logger');

let warned = false;

function getKey() {
  const raw = process.env.INTEGRATIONS_ENCRYPTION_KEY || process.env.JWT_SECRET;
  if (!raw) throw new Error('INTEGRATIONS_ENCRYPTION_KEY (or JWT_SECRET) must be set to store connector secrets');
  if (!process.env.INTEGRATIONS_ENCRYPTION_KEY && !warned) {
    warned = true;
    logger.warn('INTEGRATIONS_ENCRYPTION_KEY is not set — connector secrets are encrypted with a key derived from JWT_SECRET');
  }
  return crypto.createHash('sha256').update(raw).digest();
}

/** Encrypt a plain object → "v1:<iv>:<tag>:<data>" (base64 parts). */
function encryptSecrets(obj) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getKey(), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(obj || {}), 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join(':');
}

/** Decrypt; returns {} for empty input and throws when the key changed or the data was tampered with. */
function decryptSecrets(payload) {
  if (!payload) return {};
  const [version, iv, tag, data] = String(payload).split(':');
  if (version !== 'v1' || !iv || !tag || !data) throw new Error('Invalid secrets payload');
  const decipher = crypto.createDecipheriv('aes-256-gcm', getKey(), Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  const plain = Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
  return JSON.parse(plain);
}

/** Mask a secret for display: "sk_live_abcd1234" → "••••1234". */
function maskSecret(value) {
  if (value === undefined || value === null || value === '') return '';
  const s = String(value);
  return s.length <= 4 ? '••••' : `••••${s.slice(-4)}`;
}

module.exports = { encryptSecrets, decryptSecrets, maskSecret };
