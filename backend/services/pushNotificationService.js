const fs = require('fs');
const jwt = require('jsonwebtoken');
const db = require('../config/db');
const logger = require('./logger');

/**
 * Push notifications for the mobile app via Firebase Cloud Messaging HTTP v1
 * (the legacy fcm/send API with a server key was shut down by Google in 2024).
 *
 * Setup: a Firebase service account with the "Firebase Cloud Messaging API Admin" role, provided as
 *   FIREBASE_SERVICE_ACCOUNT       the service account JSON on one line, or
 *   FIREBASE_SERVICE_ACCOUNT_FILE  a path to the JSON file.
 * Device tokens are stored in rv_device_token.
 */

let serviceAccount;      // parsed credentials (undefined = not loaded yet, null = not configured)
let cachedToken = null;  // { accessToken, expiresAt }

function getServiceAccount() {
  if (serviceAccount !== undefined) return serviceAccount;
  try {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT
      || (process.env.FIREBASE_SERVICE_ACCOUNT_FILE && fs.readFileSync(process.env.FIREBASE_SERVICE_ACCOUNT_FILE, 'utf8'));
    serviceAccount = raw ? JSON.parse(raw) : null;
    if (serviceAccount && serviceAccount.private_key) {
      // Env files often store the key with escaped newlines
      serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, '\n');
    }
  } catch (err) {
    logger.error(`Invalid Firebase service account: ${err.message}`);
    serviceAccount = null;
  }
  return serviceAccount;
}

function isPushConfigured() {
  const sa = getServiceAccount();
  return !!(sa && sa.client_email && sa.private_key && sa.project_id);
}

/** OAuth2 access token for FCM, cached until shortly before it expires. */
async function getAccessToken() {
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60000) return cachedToken.accessToken;
  const sa = getServiceAccount();
  const tokenUri = sa.token_uri || 'https://oauth2.googleapis.com/token';
  const assertion = jwt.sign(
    { scope: 'https://www.googleapis.com/auth/firebase.messaging' },
    sa.private_key,
    { algorithm: 'RS256', issuer: sa.client_email, audience: tokenUri, expiresIn: 3600 }
  );
  const res = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion })
  });
  const body = await res.json();
  if (!res.ok || !body.access_token) throw new Error(`FCM auth failed: ${body.error_description || body.error || res.status}`);
  cachedToken = { accessToken: body.access_token, expiresAt: Date.now() + (body.expires_in || 3600) * 1000 };
  return cachedToken.accessToken;
}

/** FCM data values must be strings. */
const stringifyData = (data) => Object.fromEntries(
  Object.entries(data || {}).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)])
);

/**
 * Send to one device token. Returns 'sent' | 'invalid' (token must be removed) | 'error'.
 */
async function sendToToken(token, { title, body, data }) {
  const accessToken = await getAccessToken();
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${getServiceAccount().project_id}/messages:send`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: {
        token,
        notification: { title, body },
        data: stringifyData(data),
        android: { priority: 'high', notification: { sound: 'default' } },
        apns: { payload: { aps: { sound: 'default', badge: 1 } } }
      }
    })
  });
  if (res.ok) return 'sent';
  const err = await res.json().catch(() => ({}));
  const code = err.error?.details?.find(d => d.errorCode)?.errorCode || err.error?.status;
  if (res.status === 404 || code === 'UNREGISTERED' || code === 'INVALID_ARGUMENT') return 'invalid';
  logger.warn(`FCM send failed (${res.status} ${code || ''}): ${err.error?.message || ''}`);
  return 'error';
}

async function sendToTokens(tokens, payload) {
  let sent = 0;
  for (const token of tokens) {
    try {
      const outcome = await sendToToken(token, payload);
      if (outcome === 'sent') sent++;
      else if (outcome === 'invalid') await db.query('DELETE FROM rv_device_token WHERE token = ?', [token]);
    } catch (e) {
      logger.error(`Push notification failed for token ${token.slice(0, 10)}...: ${e.message}`);
    }
  }
  return sent;
}

/**
 * Register a device token for push notifications.
 */
async function registerDeviceToken(userId, tenantId, { token, platform, device_name }) {
  // Upsert: a token belongs to the last user who logged in on that device
  await db.query(
    `INSERT INTO rv_device_token (user_id, tenant_id, token, platform, device_name, last_used_at)
     VALUES (?, ?, ?, ?, ?, NOW())
     ON DUPLICATE KEY UPDATE user_id = VALUES(user_id), tenant_id = VALUES(tenant_id), last_used_at = NOW(),
       platform = VALUES(platform), device_name = VALUES(device_name)`,
    [userId, tenantId, token, platform || 'android', device_name || null]
  );
}

/**
 * Remove a device token (e.g., on logout).
 */
async function removeDeviceToken(userId, token) {
  await db.query('DELETE FROM rv_device_token WHERE user_id = ? AND token = ?', [userId, token]);
}

/**
 * Send a push notification to all devices of a user.
 */
async function sendPushToUser(userId, { title, body, data = {} }) {
  if (!isPushConfigured()) return 0;
  const [rows] = await db.query('SELECT token FROM rv_device_token WHERE user_id = ?', [userId]);
  return rows.length ? sendToTokens(rows.map(r => r.token), { title, body, data }) : 0;
}

/**
 * Send push to all users in a tenant (e.g., broadcast).
 */
async function sendPushToTenant(tenantId, { title, body, data = {} }) {
  if (!isPushConfigured()) return 0;
  const [rows] = await db.query('SELECT DISTINCT token FROM rv_device_token WHERE tenant_id = ?', [tenantId]);
  return rows.length ? sendToTokens(rows.map(r => r.token), { title, body, data }) : 0;
}

module.exports = {
  isPushConfigured,
  registerDeviceToken,
  removeDeviceToken,
  sendPushToUser,
  sendPushToTenant
};
