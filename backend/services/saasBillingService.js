/**
 * RecallVET subscription billing through the platform payment connectors (NOKASH Mobile Money / card).
 *
 * The aggregators have no recurring billing: each period is paid on its own.
 *   pay      → rv_saas_invoice (sent) + rv_payment_transaction → success: invoice paid, subscription active
 *              for the invoice period / failure: invoice cancelled (see settleSaasInvoice, called by paymentService)
 *   daily    → renewal reminder before the period end, past_due once it ends, expired after the grace period
 */
const crypto = require('crypto');
const db = require('../config/db');
const logger = require('./logger');
const { hydrate } = require('./integrations/integrationStore');
const { initiatePayment, PaymentError, loadTransaction, refreshTransaction, toView } = require('./paymentService');
const { sendEmail } = require('./emailService');
const { sendAlert } = require('./alertService');

const METHODS = { mobile_money: 'push', card: 'redirect' };
const GRACE_DAYS = () => parseInt(process.env.SUBSCRIPTION_GRACE_DAYS, 10) || 7;
const REMINDER_DAYS = () => parseInt(process.env.SUBSCRIPTION_REMINDER_DAYS, 10) || 5;
const adminUrl = () => (process.env.ADMIN_URL || 'https://app.recallvet.com').replace(/\/+$/, '');

/** Active platform payment connectors, one per method (the default first). */
async function platformIntegrations() {
  const [rows] = await db.query(
    "SELECT * FROM rv_integration WHERE tenant_id IS NULL AND category = 'payment' AND is_active = 1 ORDER BY is_default DESC, id ASC");
  const byMethod = {};
  for (const row of rows) {
    const integration = hydrate(row);
    const method = Object.keys(METHODS).find(m => METHODS[m] === integration.flow);
    if (method && !byMethod[method]) byMethod[method] = integration;
  }
  return byMethod;
}

const UNAVAILABLE = 'Le paiement en ligne est momentanément indisponible. Notre équipe a été prévenue : réessayez plus tard ou contactez-nous.';
const ALERT_INTERVAL_MS = 60 * 60 * 1000;
const lastAlertAt = new Map();

/**
 * The aggregator refused or could not be reached: the clinic cannot act on its message
 * (e.g. NOKASH "clé non existante"), so the platform is alerted instead, at most once an hour per connector.
 */
function alertPlatformPaymentFailure(integration, tenantId, reason) {
  const now = Date.now();
  if (now - (lastAlertAt.get(integration.id) || 0) < ALERT_INTERVAL_MS) return;
  lastAlertAt.set(integration.id, now);
  sendAlert({
    subject: `RecallVET - Paiement des abonnements en échec (${integration.name})`,
    lines: [
      `Un paiement d'abonnement de la clinique n° ${tenantId} a échoué au lancement : ${reason}`,
      `Vérifiez le connecteur « ${integration.name} » dans la console superadmin › Intégrations, et les clés chez l'agrégateur. La clinique a vu un message lui demandant de réessayer plus tard. Cette alerte n'est renvoyée qu'une fois par heure.`,
      `A subscription payment failed to start on the "${integration.name}" connector: check the connector and its keys.`
    ]
  });
}

async function availableMethods() {
  return Object.keys(await platformIntegrations());
}

// ── Periods (YYYY-MM-DD strings, calendar arithmetic in UTC) ──
const pad = (n) => String(n).padStart(2, '0');
// mysql2 returns DATE columns as local midnight: read them with local components
const toDay = (d) => (d instanceof Date ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : String(d).slice(0, 10));
const utcDay = (d) => d.toISOString().slice(0, 10);
function addDays(day, n) {
  const d = new Date(`${toDay(day)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return utcDay(d);
}
/** Last day of a period starting on `start`: one month (or year) later, minus a day; 31 Jan → 28/29 Feb. */
function periodEnd(start, cycle) {
  const d = new Date(`${toDay(start)}T00:00:00Z`);
  const months = cycle === 'yearly' ? 12 : 1;
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d.getUTCDate(), lastDay));
  return addDays(utcDay(target), -1);
}

/**
 * Period paid by a new invoice: renewing the same plan and cycle continues right after the current
 * period (even when it is overdue); a first payment, a trial or a plan change starts today.
 */
function nextPeriod(sub, planId, cycle, today) {
  const renewing = sub && ['active', 'past_due'].includes(sub.status)
    && Number(sub.plan_id) === Number(planId) && sub.billing_cycle === cycle && sub.current_period_end;
  const start = renewing ? addDays(sub.current_period_end, 1) : toDay(today);
  return { start, end: periodEnd(start, cycle), renewing: !!renewing };
}

async function latestSubscription(tenantId, conn = db) {
  const [[sub]] = await conn.query('SELECT * FROM rv_subscription WHERE tenant_id = ? ORDER BY created_at DESC, id DESC LIMIT 1', [tenantId]);
  return sub || null;
}

/**
 * Pay a plan for one period. Returns { transaction, invoice }; throws PaymentError.
 */
async function startSubscriptionPayment({ tenantId, userId, planCode, billingCycle, method, phone }) {
  if (!['monthly', 'yearly'].includes(billingCycle)) throw new PaymentError('Cycle de facturation invalide.', 422);
  if (!METHODS[method]) throw new PaymentError('Moyen de paiement invalide.', 422);

  const [[plan]] = await db.query('SELECT * FROM rv_plan WHERE code = ? AND is_active = 1', [planCode]);
  if (!plan) throw new PaymentError('Plan introuvable.', 404);
  const amount = Number(billingCycle === 'yearly' ? plan.price_yearly : plan.price_monthly);
  if (!(amount > 0)) throw new PaymentError('Ce plan n\'est pas payant pour ce cycle de facturation.', 422);

  const integration = (await platformIntegrations())[method];
  if (!integration) {
    throw new PaymentError(method === 'card'
      ? 'Le paiement par carte n\'est pas encore disponible. Choisissez Mobile Money ou contactez-nous.'
      : 'Le paiement Mobile Money n\'est pas encore disponible. Contactez-nous pour changer de plan.', 503);
  }

  // One request at a time per clinic: avoids paying the same period twice
  const [pending] = await db.query(
    `SELECT id FROM rv_payment_transaction
     WHERE tenant_id = ? AND saas_invoice_id IS NOT NULL AND status = 'pending' AND created_at > NOW() - INTERVAL 15 MINUTE
     ORDER BY id DESC LIMIT 1`, [tenantId]);
  if (pending.length) {
    throw new PaymentError('Un paiement d\'abonnement est déjà en cours.', 409, toView(await loadTransaction(pending[0].id)));
  }

  let sub = await latestSubscription(tenantId);
  if (!sub) {
    await db.query(
      "INSERT INTO rv_subscription (tenant_id, plan_id, status, billing_cycle) VALUES (?, ?, 'expired', ?)", [tenantId, plan.id, billingCycle]);
    sub = await latestSubscription(tenantId);
  }
  const today = utcDay(new Date()); // same calendar as CURDATE() on the UTC database
  const period = nextPeriod(sub, plan.id, billingCycle, today);
  const currency = String(plan.currency || 'XAF').toUpperCase();
  const invoiceNumber = `RV-${today.slice(0, 7).replace('-', '')}-${tenantId}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
  const [inv] = await db.query(
    `INSERT INTO rv_saas_invoice
       (subscription_id, plan_id, billing_cycle, tenant_id, invoice_number, amount, currency, period_start, period_end, status, due_date, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'sent', ?, ?)`,
    [sub.id, plan.id, billingCycle, tenantId, invoiceNumber, amount, currency, period.start, period.end, today,
      `${plan.name_fr} — ${billingCycle === 'yearly' ? 'annuel' : 'mensuel'}`]);

  const [[payer]] = await db.query(
    `SELECT u.email, CONCAT_WS(' ', u.first_name, u.last_name) AS name, t.name AS tenant_name
     FROM rv_users u JOIN rv_tenant t ON t.id = ? WHERE u.id = ?`, [tenantId, userId]);

  let transaction;
  try {
    transaction = await initiatePayment({
      tenantId, userId, amount, phone: method === 'mobile_money' ? phone : null, integration,
      saas: { id: inv.insertId, invoice_number: invoiceNumber, currency, customer_name: payer?.tenant_name || payer?.name, customer_email: payer?.email }
    });
  } catch (err) {
    // The request never reached the aggregator or was refused: the invoice will not be paid
    await db.query("UPDATE rv_saas_invoice SET status = 'cancelled' WHERE id = ? AND status <> 'paid'", [inv.insertId]);
    if (err instanceof PaymentError && err.statusCode === 502) {
      logger.warn(`[billing] subscription payment of tenant ${tenantId} failed: ${err.message}`);
      alertPlatformPaymentFailure(integration, tenantId, err.message);
      throw new PaymentError(UNAVAILABLE, 503, err.data);
    }
    throw err;
  }
  return { transaction, invoice: { id: inv.insertId, invoice_number: invoiceNumber, amount, currency, period_start: period.start, period_end: period.end } };
}

/** Called by paymentService.finalizeTransaction inside its DB transaction. */
async function settleSaasInvoice(conn, tx, status, providerReference) {
  const [[inv]] = await conn.query('SELECT * FROM rv_saas_invoice WHERE id = ? FOR UPDATE', [tx.saas_invoice_id]);
  if (!inv || inv.status === 'paid') return;
  if (status !== 'success') {
    await conn.query("UPDATE rv_saas_invoice SET status = 'cancelled' WHERE id = ?", [inv.id]);
    return;
  }
  await conn.query("UPDATE rv_saas_invoice SET status = 'paid', paid_at = NOW() WHERE id = ?", [inv.id]);
  await conn.query(
    `INSERT INTO rv_saas_payment (invoice_id, amount, payment_method, payment_reference, payment_date, notes)
     VALUES (?, ?, ?, ?, NOW(), ?)`,
    [inv.id, inv.amount, tx.phone ? 'mobile_money' : 'card', String(providerReference || tx.reference).slice(0, 255),
      `Transaction ${tx.reference}${tx.phone ? ` (${tx.phone})` : ''}`]);
  await conn.query(
    `UPDATE rv_subscription
     SET plan_id = COALESCE(?, plan_id), billing_cycle = COALESCE(?, billing_cycle), status = 'active',
         current_period_start = ?, current_period_end = ?, cancel_at_period_end = 0,
         start_date = COALESCE(start_date, CURDATE()), end_date = NULL, renewal_reminded_for = NULL
     WHERE id = ?`,
    [inv.plan_id, inv.billing_cycle, toDay(inv.period_start), toDay(inv.period_end), inv.subscription_id]);
  logger.info(`[billing] tenant ${inv.tenant_id} paid ${inv.invoice_number} (${toDay(inv.period_start)} → ${toDay(inv.period_end)})`);
}

/** Subscription payment of the clinic, refreshed from the aggregator when asked. */
async function getSubscriptionPayment(id, tenantId, { refresh = false } = {}) {
  let tx = await loadTransaction(id, tenantId);
  if (!tx || !tx.saas_invoice_id) return null;
  if (refresh && tx.status === 'pending') {
    const last = tx.last_checked_at ? new Date(tx.last_checked_at).getTime() : 0;
    if (Date.now() - last > 4000) tx = await refreshTransaction(tx);
  }
  return toView(tx);
}

async function ownerEmails(tenantId) {
  const [rows] = await db.query(
    `SELECT u.email FROM rv_user_tenant ut JOIN rv_users u ON u.id = ut.user_id
     WHERE ut.tenant_id = ? AND ut.is_active = 1 AND ut.role IN ('owner', 'admin') AND u.email IS NOT NULL`, [tenantId]);
  return rows.map(r => r.email);
}

/**
 * Daily job. Returns counts.
 */
async function runDailyBilling() {
  const stats = { reminded: 0, cancelled: 0, pastDue: 0, expired: 0 };

  // Ended with a scheduled cancellation
  const [cancelled] = await db.query(
    `UPDATE rv_subscription SET status = 'cancelled', end_date = current_period_end
     WHERE status IN ('active', 'past_due') AND cancel_at_period_end = 1
       AND current_period_end < CURDATE()`);
  stats.cancelled = cancelled.affectedRows;

  const [pastDue] = await db.query(
    `UPDATE rv_subscription SET status = 'past_due'
     WHERE status = 'active' AND current_period_end < CURDATE()`);
  stats.pastDue = pastDue.affectedRows;

  const [expired] = await db.query(
    `UPDATE rv_subscription SET status = 'expired', end_date = current_period_end
     WHERE status = 'past_due' AND current_period_end < CURDATE() - INTERVAL ? DAY`,
    [GRACE_DAYS()]);
  stats.expired = expired.affectedRows;

  // Renewal reminder, once per period
  const [due] = await db.query(
    `SELECT s.id, s.tenant_id, s.current_period_end, p.name_fr AS plan_name, t.name AS tenant_name
     FROM rv_subscription s JOIN rv_plan p ON p.id = s.plan_id JOIN rv_tenant t ON t.id = s.tenant_id
     WHERE s.status = 'active' AND s.cancel_at_period_end = 0
       AND s.current_period_end BETWEEN CURDATE() AND CURDATE() + INTERVAL ? DAY
       AND (s.renewal_reminded_for IS NULL OR s.renewal_reminded_for <> s.current_period_end)`,
    [REMINDER_DAYS()]);
  for (const sub of due) {
    const end = new Date(`${toDay(sub.current_period_end)}T00:00:00Z`).toLocaleDateString('fr-FR', { timeZone: 'UTC' });
    const link = `${adminUrl()}/settings/billing`;
    for (const to of await ownerEmails(sub.tenant_id)) {
      await sendEmail({
        to,
        subject: `Votre abonnement RecallVET se termine le ${end}`,
        text: `Bonjour,\n\nL'abonnement ${sub.plan_name} de ${sub.tenant_name} se termine le ${end}. `
          + `Renouvelez-le par Mobile Money ou carte depuis Paramètres → Facturation : ${link}\n\n`
          + `Sans renouvellement, l'accès passe en retard de paiement puis est suspendu ${GRACE_DAYS()} jours après cette date.\n\nL'équipe RecallVET`,
        html: `<p>Bonjour,</p><p>L'abonnement <strong>${sub.plan_name}</strong> de ${sub.tenant_name} se termine le <strong>${end}</strong>.</p>`
          + `<p><a href="${link}">Renouveler mon abonnement</a> (Mobile Money ou carte).</p>`
          + `<p>Sans renouvellement, l'accès passe en retard de paiement puis est suspendu ${GRACE_DAYS()} jours après cette date.</p><p>L'équipe RecallVET</p>`
      }).catch(err => logger.warn(`[billing] reminder to ${to} failed: ${err.message}`));
    }
    await db.query('UPDATE rv_subscription SET renewal_reminded_for = current_period_end WHERE id = ?', [sub.id]);
    stats.reminded++;
  }
  return stats;
}

module.exports = {
  METHODS,
  availableMethods,
  startSubscriptionPayment,
  settleSaasInvoice,
  getSubscriptionPayment,
  runDailyBilling,
  periodEnd,
  nextPeriod
};
