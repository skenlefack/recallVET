/**
 * Mobile Money / online payments through configurable aggregators (rv_integration, category 'payment').
 *
 * Lifecycle of a rv_payment_transaction:
 *   initiate → pending → (webhook | status polling | reconcile job) → success | failed | cancelled | expired
 *
 * The final status is written exactly once, under SELECT … FOR UPDATE: a webhook and the polling job
 * racing on the same transaction cannot record the invoice payment twice.
 */
const crypto = require('crypto');
const db = require('../config/db');
const logger = require('./logger');
const { getIO } = require('../config/socket');
const { createNotification } = require('./notificationService');
const { normalizePhone } = require('./smsService');
const { resolveIntegration, hydrate, publicApiUrl } = require('./integrations/integrationStore');
const {
  runOperation, normalizeStatus, verifyWebhookSignature, extractWebhookFields, ConnectorError
} = require('./integrations/httpConnector');

const FINAL = ['success', 'failed', 'cancelled', 'expired'];
const EXPIRE_MINUTES = () => parseInt(process.env.PAYMENT_TX_EXPIRE_MINUTES, 10) || 60;
const adminUrl = () => (process.env.ADMIN_URL || 'https://app.recallvet.com').replace(/\/+$/, '');

class PaymentError extends Error {
  constructor(message, statusCode = 422, data = undefined) {
    super(message);
    this.name = 'PaymentError';
    this.statusCode = statusCode;
    this.data = data;
  }
}

// Aggregators reject special characters in descriptions (CinetPay: no # / & …)
const asciiText = (s, max = 100) => String(s || '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^A-Za-z0-9 .,_-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

const newReference = (tenantId) =>
  `RV${tenantId}T${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`.toUpperCase();

const truncateJson = (v, max = 4000) => {
  try {
    const s = typeof v === 'string' ? v : JSON.stringify(v);
    return s && s.length > max ? `${s.slice(0, max)}…` : s || null;
  } catch { return null; }
};

// Cameroon mobile prefixes (9-digit numbers): aggregators that need the operator get it as {{phone_operator}}
const CM_OPERATORS = [
  [/^6(5[0-4]|7\d|8[0-3])/, 'mtn'],
  [/^6(5[5-9]|9\d|8[6-9])/, 'orange']
];

function phoneOperator(digits) {
  if (!/^237\d{9}$/.test(digits)) return '';
  const local = digits.slice(3);
  return (CM_OPERATORS.find(([re]) => re.test(local)) || [])[1] || '';
}

function phoneVariants(phone) {
  const e164 = normalizePhone(phone);
  if (!e164) return {};
  const digits = e164.slice(1);
  const cc = process.env.SMS_DEFAULT_COUNTRY_CODE || '237';
  return {
    phone: digits, phone_e164: e164, phone_local: digits.startsWith(cc) ? digits.slice(cc.length) : digits,
    phone_operator: phoneOperator(digits)
  };
}

/** Transaction row → API shape (no raw provider payloads). */
function toView(tx) {
  if (!tx) return null;
  return {
    id: tx.id,
    reference: tx.reference,
    provider_reference: tx.provider_reference,
    integration_id: tx.integration_id,
    integration_name: tx.integration_name,
    provider: tx.provider,
    invoice_id: tx.invoice_id,
    invoice_number: tx.invoice_number,
    saas_invoice_id: tx.saas_invoice_id || null,
    saas_invoice_number: tx.saas_invoice_number || null,
    is_test: !!tx.is_test,
    amount: Number(tx.amount),
    currency: tx.currency,
    phone: tx.phone,
    status: tx.status,
    provider_status: tx.provider_status,
    payment_url: tx.status === 'pending' ? tx.payment_url : null,
    message: tx.message,
    failure_reason: tx.failure_reason,
    payment_id: tx.payment_id,
    created_by_name: tx.created_by_name,
    created_at: tx.created_at,
    completed_at: tx.completed_at
  };
}

async function loadTransaction(id, tenantId) {
  const [rows] = await db.query(
    `SELECT t.*, i.name AS integration_name, i.provider, inv.invoice_number, si.invoice_number AS saas_invoice_number,
            CONCAT_WS(' ', u.first_name, u.last_name) AS created_by_name
     FROM rv_payment_transaction t
     LEFT JOIN rv_integration i ON i.id = t.integration_id
     LEFT JOIN rv_invoice inv ON inv.id = t.invoice_id
     LEFT JOIN rv_saas_invoice si ON si.id = t.saas_invoice_id
     LEFT JOIN rv_users u ON u.id = t.created_by
     WHERE t.id = ? ${tenantId ? 'AND t.tenant_id = ?' : ''}`,
    tenantId ? [id, tenantId] : [id]
  );
  return rows[0] || null;
}

async function loadIntegrationById(id) {
  if (!id) return null;
  const [rows] = await db.query('SELECT * FROM rv_integration WHERE id = ?', [id]);
  return rows.length ? hydrate(rows[0]) : null;
}

function buildVars(tx, extra = {}) {
  return {
    reference: tx.reference,
    request_id: tx.request_id,
    provider_reference: tx.provider_reference || '',
    amount: Number(tx.amount),
    currency: tx.currency,
    ...phoneVariants(tx.phone),
    ...extra
  };
}

function emitUpdate(tx) {
  const io = getIO();
  if (io && tx) io.to(`tenant_${tx.tenant_id}`).emit('payment:update', toView(tx));
}

/**
 * Write the final status once. On success, record the invoice payment in the same DB transaction.
 * Returns the (re)loaded transaction.
 */
async function finalizeTransaction(txId, status, { providerStatus = null, reason = null, providerReference = null, providerAmount = null } = {}) {
  if (!FINAL.includes(status)) throw new Error(`Not a final status: ${status}`);
  const conn = await db.getConnection();
  let changed = false;
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query('SELECT * FROM rv_payment_transaction WHERE id = ? FOR UPDATE', [txId]);
    const tx = rows[0];
    if (!tx || tx.status !== 'pending') {
      await conn.rollback();
      return tx ? loadTransaction(txId) : null;
    }

    let paymentId = null;
    if (status === 'success' && tx.invoice_id && !tx.is_test) {
      // Record what the aggregator says was paid when it reports an amount (partial payments are possible)
      const reported = Number(providerAmount);
      const amount = Number.isFinite(reported) && reported > 0 ? Math.min(reported, Number(tx.amount)) : Number(tx.amount);
      const [ins] = await conn.query(
        `INSERT INTO rv_payment (tenant_id, invoice_id, amount, payment_method, payment_reference, payment_date, received_by, notes)
         VALUES (?, ?, ?, 'mobile_money', ?, NOW(), ?, ?)`,
        [tx.tenant_id, tx.invoice_id, amount, (providerReference || tx.provider_reference || tx.reference).slice(0, 100),
          tx.created_by, `Paiement en ligne ${tx.reference}${tx.phone ? ` (${tx.phone})` : ''}`]
      );
      paymentId = ins.insertId;

      const [[inv]] = await conn.query('SELECT total_amount, status FROM rv_invoice WHERE id = ? FOR UPDATE', [tx.invoice_id]);
      if (inv && !['cancelled', 'refunded'].includes(inv.status)) {
        const [[{ total_paid }]] = await conn.query('SELECT COALESCE(SUM(amount), 0) AS total_paid FROM rv_payment WHERE invoice_id = ?', [tx.invoice_id]);
        await conn.query('UPDATE rv_invoice SET status = ? WHERE id = ?',
          [Number(total_paid) >= Number(inv.total_amount) ? 'paid' : 'partially_paid', tx.invoice_id]);
      }
    }

    if (tx.saas_invoice_id && !tx.is_test) {
      // Subscription payment: activate the plan, or drop the unpaid invoice (lazy require: circular dependency)
      await require('./saasBillingService').settleSaasInvoice(conn, tx, status, providerReference || tx.provider_reference);
    }

    await conn.query(
      `UPDATE rv_payment_transaction
       SET status = ?, provider_status = COALESCE(?, provider_status), failure_reason = ?,
           provider_reference = COALESCE(provider_reference, ?), payment_id = ?, completed_at = NOW()
       WHERE id = ?`,
      [status, providerStatus ? String(providerStatus).slice(0, 100) : null,
        status === 'success' ? null : (reason ? String(reason).slice(0, 500) : null),
        providerReference ? String(providerReference).slice(0, 191) : null, paymentId, txId]
    );
    await conn.commit();
    changed = true;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }

  const tx = await loadTransaction(txId);
  if (changed && tx) {
    emitUpdate(tx);
    if (tx.created_by) {
      const ok = status === 'success';
      createNotification(tx.tenant_id, tx.created_by, {
        type: ok ? 'success' : 'warning',
        title: tx.saas_invoice_id
          ? (ok ? 'Abonnement RecallVET payé' : 'Paiement de l\'abonnement non abouti')
          : (ok ? 'Paiement Mobile Money reçu' : 'Paiement Mobile Money non abouti'),
        body: `${Number(tx.amount).toLocaleString('fr-FR')} ${tx.currency}${tx.invoice_number ? ` — facture ${tx.invoice_number}` : ''}${ok ? '' : ` (${tx.failure_reason || status})`}`,
        data: { transaction_id: tx.id, invoice_id: tx.invoice_id },
        event_type: 'payment_received'
      }).catch(() => {});
    }
    logger.info(`[payments] transaction ${tx.reference} → ${status}`);
  }
  return tx;
}

/**
 * Start a payment. Returns the transaction view; throws PaymentError for business errors.
 */
async function initiatePayment({
  tenantId, userId, invoiceId = null, amount = null, phone = null, integrationId = null, isTest = false,
  integration: given = null, saas = null
}) {
  // `given` + `saas`: subscription payment to the platform through its own connector (see saasBillingService)
  const integration = given || await resolveIntegration('payment', tenantId, integrationId);
  if (!integration) {
    throw new PaymentError('Aucun agrégateur de paiement actif. Configurez-en un dans Paramètres → Intégrations.', 422);
  }

  const [[tenant]] = await db.query('SELECT name, default_currency FROM rv_tenant WHERE id = ?', [tenantId]);
  let invoice = null;
  let payAmount = Number(amount);

  if (invoiceId) {
    const [rows] = await db.query(
      `SELECT i.id, i.invoice_number, i.total_amount, i.status, i.currency, p.display_name, p.email, p.phone_primary,
              (SELECT COALESCE(SUM(amount), 0) FROM rv_payment WHERE invoice_id = i.id) AS total_paid
       FROM rv_invoice i LEFT JOIN rv_party p ON p.id = i.party_id
       WHERE i.id = ? AND i.tenant_id = ?`,
      [invoiceId, tenantId]
    );
    invoice = rows[0];
    if (!invoice) throw new PaymentError('Facture introuvable', 404);
    if (['paid', 'cancelled', 'refunded'].includes(invoice.status)) {
      throw new PaymentError(`Impossible d'encaisser une facture ${invoice.status === 'paid' ? 'déjà payée' : 'annulée ou remboursée'}.`, 409);
    }
    const balance = Math.round((Number(invoice.total_amount) - Number(invoice.total_paid)) * 100) / 100;
    if (!amount) payAmount = balance;
    if (payAmount > balance + 0.001) throw new PaymentError(`Le montant dépasse le reste à payer (${balance}).`, 422);

    // One pending request per invoice at a time: avoids asking the client to pay twice
    const [pending] = await db.query(
      `SELECT id FROM rv_payment_transaction
       WHERE invoice_id = ? AND status = 'pending' AND created_at > NOW() - INTERVAL 15 MINUTE ORDER BY id DESC LIMIT 1`,
      [invoiceId]
    );
    if (pending.length) {
      throw new PaymentError('Une demande de paiement est déjà en cours pour cette facture.', 409, toView(await loadTransaction(pending[0].id)));
    }
  }

  if (!Number.isFinite(payAmount) || payAmount <= 0) throw new PaymentError('Montant invalide', 422);

  const phoneSource = phone || invoice?.phone_primary;
  const phones = phoneVariants(phoneSource);
  if (integration.flow === 'push' && !phones.phone) {
    throw new PaymentError('Numéro Mobile Money du client invalide ou manquant.', 422);
  }
  if (!phones.phone_operator && JSON.stringify(integration.connector.operations?.initiate || {}).includes('phone_operator')) {
    throw new PaymentError('Ce numéro n\'est ni MTN ni Orange Cameroun : impossible de choisir l\'opérateur Mobile Money.', 422);
  }

  const currency = String(invoice?.currency || tenant?.default_currency || 'XAF').toUpperCase().slice(0, 3);
  const reference = newReference(tenantId);
  const requestId = crypto.randomUUID();

  const [ins] = await db.query(
    `INSERT INTO rv_payment_transaction
       (tenant_id, integration_id, invoice_id, saas_invoice_id, is_test, reference, request_id, amount, currency, phone, status, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
    [tenantId, integration.id, invoice?.id || null, saas?.id || null, isTest ? 1 : 0, reference, requestId, payAmount,
      saas?.currency || currency, phones.phone_e164 || null, userId || null]
  );
  const txId = ins.insertId;
  const tx = { id: txId, tenant_id: tenantId, reference, request_id: requestId, amount: payAmount, currency, phone: phones.phone_e164 };

  if (saas?.currency) tx.currency = saas.currency;
  const vars = buildVars(tx, saas ? {
    description: asciiText(`Abonnement RecallVET ${saas.invoice_number}`),
    customer_name: asciiText(saas.customer_name || tenant?.name || 'Client', 80),
    customer_email: saas.customer_email || null,
    merchant_name: 'RecallVET',
    callback_url: `${publicApiUrl()}/api/webhooks/payments/${integration.webhookToken}`,
    return_url: `${adminUrl()}/settings/billing?payment=${reference}`
  } : {
    description: asciiText(invoice ? `Facture ${invoice.invoice_number} ${tenant?.name || ''}` : `Paiement test ${tenant?.name || ''}`),
    customer_name: asciiText(invoice?.display_name || 'Client', 80),
    customer_email: invoice?.email || null,
    merchant_name: asciiText(tenant?.name || 'RecallVET', 50),
    callback_url: `${publicApiUrl()}/api/webhooks/payments/${integration.webhookToken}`,
    return_url: invoice
      ? `${adminUrl()}/clinic/invoices/${invoice.id}?payment=${reference}`
      : `${adminUrl()}/settings/integrations?payment=${reference}`
  });

  let result;
  try {
    result = await runOperation(integration, 'initiate', vars);
  } catch (err) {
    const reason = err instanceof ConnectorError ? err.message : `Erreur interne : ${err.message}`;
    if (!(err instanceof ConnectorError)) logger.error(`[payments] initiate ${reference} failed: ${err.stack || err.message}`);
    await db.query('UPDATE rv_payment_transaction SET last_response = ? WHERE id = ?', [truncateJson({ error: reason }), txId]);
    await finalizeTransaction(txId, 'failed', { reason });
    throw new PaymentError(`L'agrégateur n'a pas pu être contacté : ${reason}`, 502, toView(await loadTransaction(txId)));
  }

  const { outputs } = result;
  await db.query(
    `UPDATE rv_payment_transaction SET provider_reference = ?, payment_url = ?, message = ?, provider_status = ?, last_response = ? WHERE id = ?`,
    [outputs.provider_reference ? outputs.provider_reference.slice(0, 191) : null,
      outputs.payment_url ? outputs.payment_url.slice(0, 1000) : null,
      outputs.message ? outputs.message.slice(0, 500) : null,
      outputs.status ? outputs.status.slice(0, 100) : null,
      truncateJson({ http_status: result.httpStatus, body: result.response }), txId]
  );

  if (!result.ok) {
    await finalizeTransaction(txId, 'failed', { reason: outputs.error || `HTTP ${result.httpStatus}`, providerStatus: outputs.status });
    throw new PaymentError(`Paiement refusé par l'agrégateur : ${outputs.error || `HTTP ${result.httpStatus}`}`, 502, toView(await loadTransaction(txId)));
  }

  // Some aggregators answer synchronously with a final status
  const immediate = normalizeStatus(outputs.status, integration.connector.status_map);
  if (FINAL.includes(immediate)) {
    return toView(await finalizeTransaction(txId, immediate, { providerStatus: outputs.status, reason: outputs.error, providerAmount: outputs.amount }));
  }
  const view = await loadTransaction(txId);
  emitUpdate(view);
  return toView(view);
}

/**
 * Ask the aggregator for the current status of a pending transaction (no-op when final or when the
 * connector has no status operation). Returns the transaction row.
 */
// NOKASH blocks the server IP for every payment when called too often: once an aggregator rate limits
// us or stops answering, no status call goes to it for a few minutes
const PAUSE_MS = 5 * 60 * 1000;
const pausedUntil = new Map();
const pauseIntegration = (id) => pausedUntil.set(id, Date.now() + PAUSE_MS);

async function refreshTransaction(txOrId, { tenantId = null } = {}) {
  const tx = typeof txOrId === 'object' ? txOrId : await loadTransaction(txOrId, tenantId);
  if (!tx || tx.status !== 'pending') return tx;
  const integration = await loadIntegrationById(tx.integration_id);
  if (!integration || !integration.connector.operations?.status) return tx;
  if ((pausedUntil.get(integration.id) || 0) > Date.now()) return { ...tx, unreachable: true };

  let result;
  try {
    result = await runOperation(integration, 'status', buildVars(tx));
  } catch (err) {
    logger.warn(`[payments] status check of ${tx.reference} failed: ${err.message}`);
    pauseIntegration(integration.id);
    await db.query('UPDATE rv_payment_transaction SET check_count = check_count + 1, last_checked_at = NOW() WHERE id = ?', [tx.id]);
    return { ...tx, unreachable: true };
  }

  const { outputs } = result;
  await db.query(
    `UPDATE rv_payment_transaction SET check_count = check_count + 1, last_checked_at = NOW(),
       provider_status = COALESCE(?, provider_status), last_response = ? WHERE id = ?`,
    [outputs.status ? outputs.status.slice(0, 100) : null, truncateJson({ http_status: result.httpStatus, body: result.response }), tx.id]
  );

  const status = result.ok || outputs.status ? normalizeStatus(outputs.status, integration.connector.status_map) : 'pending';
  if (FINAL.includes(status)) {
    return finalizeTransaction(tx.id, status, {
      providerStatus: outputs.status, reason: outputs.error || outputs.status,
      providerReference: outputs.provider_reference, providerAmount: outputs.amount
    });
  }
  // Rate limited or down: the aggregator did not say anything about the payment
  const unreachable = !outputs.status && (result.httpStatus === 429 || result.httpStatus >= 500);
  if (unreachable) {
    logger.warn(`[payments] status check of ${tx.reference}: HTTP ${result.httpStatus}, connector #${integration.id} paused`);
    pauseIntegration(integration.id);
  }
  const after = await loadTransaction(tx.id);
  return unreachable ? { ...after, unreachable: true } : after;
}

/**
 * Screens poll a pending payment every few seconds; the aggregator is asked 30 s after the request,
 * then at most once a minute. The webhook usually confirms sooner.
 */
async function refreshIfDue(tx) {
  if (!tx || tx.status !== 'pending') return tx;
  const last = new Date(tx.last_checked_at || tx.created_at || 0).getTime();
  const interval = tx.last_checked_at ? 60000 : 30000;
  return Date.now() - last > interval ? refreshTransaction(tx) : tx;
}

/** Mark a pending transaction as cancelled on our side (the client never validated it). */
async function cancelTransaction(txId, tenantId) {
  const tx = await loadTransaction(txId, tenantId);
  if (!tx) throw new PaymentError('Transaction introuvable', 404);
  if (tx.status !== 'pending') throw new PaymentError('Seule une transaction en attente peut être annulée.', 409);
  // Last check first: the client may have paid a second ago
  const refreshed = await refreshTransaction(tx);
  if (refreshed.status !== 'pending') return refreshed;
  return finalizeTransaction(tx.id, 'cancelled', { reason: 'Annulée par l\'utilisateur' });
}

/**
 * Incoming aggregator notification. Returns the HTTP answer { status, body } — always 200 once the
 * event is authenticated, so aggregators do not retry forever on events we cannot match.
 */
async function handleWebhook(token, event) {
  const [rows] = await db.query("SELECT * FROM rv_integration WHERE webhook_token = ? AND category = 'payment'", [token]);
  if (!rows.length) return { status: 404, body: 'Unknown webhook' };
  const integration = hydrate(rows[0]);
  const wh = integration.connector.webhook || {};
  const canConfirm = wh.confirm_with_status !== false && !!integration.connector.operations?.status;

  const signature = verifyWebhookSignature(integration, event, { allowUnsigned: canConfirm });
  if (!signature.valid) {
    logger.warn(`[payments] webhook rejected for connector #${integration.id}: ${signature.reason}`);
    return { status: 401, body: 'Invalid signature' };
  }

  const fields = extractWebhookFields(integration, event);
  if (!fields.reference && !fields.providerReference) return { status: 200, body: 'OK' }; // ping / unrelated event

  const [txs] = await db.query(
    `SELECT * FROM rv_payment_transaction
     WHERE integration_id = ? AND (reference = ? OR (provider_reference IS NOT NULL AND provider_reference = ?))
     ORDER BY id DESC LIMIT 1`,
    [integration.id, fields.reference || '', fields.providerReference || '']
  );
  if (!txs.length) {
    logger.warn(`[payments] webhook for unknown transaction ${fields.reference || fields.providerReference} (connector #${integration.id})`);
    return { status: 200, body: 'OK' };
  }
  const tx = txs[0];
  if (tx.status !== 'pending') return { status: 200, body: 'OK' };

  if (canConfirm) {
    // Never trust the notification body alone: ask the aggregator
    await refreshTransaction(tx);
  } else {
    const status = normalizeStatus(fields.status, integration.connector.status_map);
    if (FINAL.includes(status)) {
      await finalizeTransaction(tx.id, status, { providerStatus: fields.status, reason: fields.status, providerReference: fields.providerReference });
    }
  }
  return { status: 200, body: 'OK' };
}

/**
 * Cron: poll pending transactions (backoff on check_count) and expire the stale ones.
 */
async function reconcilePendingTransactions({ limit = 50 } = {}) {
  const stats = { checked: 0, finalized: 0, expired: 0 };
  const [rows] = await db.query(
    `SELECT * FROM rv_payment_transaction
     WHERE status = 'pending' AND created_at < NOW() - INTERVAL 1 MINUTE
       AND (last_checked_at IS NULL OR last_checked_at < NOW() - INTERVAL LEAST(1 + check_count, 30) MINUTE
            OR created_at < NOW() - INTERVAL ? MINUTE)
     ORDER BY last_checked_at IS NOT NULL, last_checked_at ASC
     LIMIT ?`,
    [EXPIRE_MINUTES(), limit]
  );
  for (const tx of rows) {
    try {
      stats.checked++;
      const after = await refreshTransaction(tx);
      if (after && after.status !== 'pending') { stats.finalized++; continue; }
      // Never expire a payment the client may have validated while we could not reach the aggregator
      if (after?.unreachable) continue;
      const ageMinutes = (Date.now() - new Date(tx.created_at).getTime()) / 60000;
      if (ageMinutes >= EXPIRE_MINUTES()) {
        await finalizeTransaction(tx.id, 'expired', { reason: 'Aucune confirmation de l\'agrégateur dans le délai imparti' });
        stats.expired++;
      }
    } catch (err) {
      logger.error(`[payments] reconcile ${tx.reference} failed: ${err.message}`);
    }
  }
  return stats;
}

module.exports = {
  PaymentError,
  initiatePayment,
  refreshTransaction,
  refreshIfDue,
  cancelTransaction,
  finalizeTransaction,
  handleWebhook,
  reconcilePendingTransactions,
  loadTransaction,
  toView,
  phoneVariants,
  asciiText
};
