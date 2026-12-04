const request = require('supertest');
const crypto = require('crypto');
const dns = require('dns').promises;
const app = require('../../server');
const { createTenant, db } = require('./fixtures');
const store = require('../../services/integrations/integrationStore');
const { runDailyBilling, periodEnd } = require('../../services/saasBillingService');

const day = (offset = 0) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + offset); return d.toISOString().slice(0, 10); };
const json = (body) => ({ ok: true, status: 200, text: async () => JSON.stringify(body), headers: new Map([['content-type', 'application/json']]) });

let integration, ctx, nkCounter = 0;

beforeAll(async () => {
  // Platform NOKASH connector (RecallVET's own account)
  await db.query("DELETE FROM rv_integration WHERE tenant_id IS NULL AND category = 'payment'");
  const token = store.newWebhookToken();
  const [ins] = await db.query(
    `INSERT INTO rv_integration (tenant_id, category, provider, name, environment, is_active, is_default, settings, secrets, webhook_token)
     VALUES (NULL, 'payment', 'nokash', 'NOKASH (Mobile Money)', 'live', 1, 1, '{}', ?, ?)`,
    [store.encryptSecrets({ i_space_key: 'isk', app_space_key: 'ask' }), token]);
  integration = { id: ins.insertId, token };
  store.invalidateCache();

  ctx = await createTenant('Abonnement NOKASH');
  await db.query(`UPDATE rv_subscription SET status = 'trialing', trial_ends_at = ? WHERE tenant_id = ?`, [day(3), ctx.tenantId]);
});

afterAll(async () => {
  await db.query('DELETE FROM rv_integration WHERE id = ?', [integration.id]);
  await db.end();
});

beforeEach(() => {
  jest.spyOn(dns, 'lookup').mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
  global.fetch = jest.fn();
});
afterEach(() => jest.restoreAllMocks());

const pay = (body) => ctx.auth(request(app).post('/api/account/billing/pay')).send(body);
const sub = async () => (await db.query(
  `SELECT s.status, p.code AS plan, s.billing_cycle, DATE_FORMAT(s.current_period_start, '%Y-%m-%d') AS start,
          DATE_FORMAT(s.current_period_end, '%Y-%m-%d') AS end, s.cancel_at_period_end
   FROM rv_subscription s JOIN rv_plan p ON p.id = s.plan_id WHERE s.tenant_id = ? ORDER BY s.id DESC LIMIT 1`, [ctx.tenantId]))[0][0];

// NOKASH accepts the payin, then signs a callback with the final status; we confirm it with Check Status 611
async function payAndSettle(finalStatus, body = { plan_code: 'starter', billing_cycle: 'monthly', method: 'mobile_money', phone: '677 12 34 56' }) {
  const id = `nk-${++nkCounter}`;
  global.fetch.mockResolvedValueOnce(json({ status: 'REQUEST_OK', data: { id, status: 'PENDING' } }));
  const res = await pay(body);
  expect(res.status).toBe(201);
  const { transaction, invoice } = res.body.data;
  expect(transaction).toMatchObject({ status: 'pending', provider_reference: id, saas_invoice_id: invoice.id });
  const sent = JSON.parse(global.fetch.mock.calls[0][1].body);
  expect(sent).toMatchObject({ payment_method: 'MTN_MOMO', amount: '15000', user_data: { user_phone: '237677123456' } });

  global.fetch.mockResolvedValueOnce(json({ status: 'REQUEST_OK', data: { id, status: finalStatus, amount: '15000' } }));
  const cb = { id, orderId: transaction.reference, amount: '15000', status: finalStatus, statusReason: null, phone: '237677123456' };
  const s = crypto.createHmac('sha256', 'isk').update(`${id}:15000:${transaction.reference}:${finalStatus}:237677123456`).digest('hex');
  const hook = await request(app).post(`/api/webhooks/payments/${integration.token}`)
    .set('Content-Type', 'application/json').set('hmac-signature', `t=1,s=${s}`).send(JSON.stringify(cb));
  expect(hook.status).toBe(200);
  return { transaction, invoice };
}

describe('subscription payments through NOKASH', () => {
  it('lists the platform methods and refuses a method that is not configured', async () => {
    const methods = await ctx.auth(request(app).get('/api/account/billing/methods'));
    expect(methods.body.data.methods).toEqual(['mobile_money']);
    const card = await pay({ plan_code: 'starter', billing_cycle: 'monthly', method: 'card' });
    expect(card.status).toBe(503);
  });

  it('activates the plan for one period once NOKASH confirms the payment', async () => {
    const { invoice } = await payAndSettle('SUCCESS');
    expect(invoice).toMatchObject({ amount: 15000, currency: 'XAF', period_start: day(0), period_end: periodEnd(day(0), 'monthly') });
    expect(await sub()).toEqual({ status: 'active', plan: 'starter', billing_cycle: 'monthly', start: day(0), end: periodEnd(day(0), 'monthly'), cancel_at_period_end: 0 });

    const [[inv]] = await db.query('SELECT status, paid_at FROM rv_saas_invoice WHERE id = ?', [invoice.id]);
    expect(inv.status).toBe('paid');
    const [[payment]] = await db.query('SELECT amount, payment_method FROM rv_saas_payment WHERE invoice_id = ?', [invoice.id]);
    expect(payment).toEqual({ amount: '15000.00', payment_method: 'mobile_money' });

    // Shown in the clinic billing history, not in the clinic's own collections
    const invoices = await ctx.auth(request(app).get('/api/account/invoices'));
    expect(invoices.body.data.map(i => i.invoice_number)).toContain(invoice.invoice_number);
    const collections = await ctx.auth(request(app).get('/api/v1/payments/transactions'));
    expect(collections.body.data).toEqual([]);
  });

  it('continues right after the current period on renewal, and drops the invoice of a failed payment', async () => {
    const before = await sub();
    const { invoice } = await payAndSettle('SUCCESS');
    const nextDay = new Date(`${before.end}T00:00:00Z`);
    nextDay.setUTCDate(nextDay.getUTCDate() + 1);
    expect(invoice.period_start).toBe(nextDay.toISOString().slice(0, 10));
    expect((await sub()).end).toBe(invoice.period_end);

    const failed = await payAndSettle('FAILED');
    const [[inv]] = await db.query('SELECT status FROM rv_saas_invoice WHERE id = ?', [failed.invoice.id]);
    expect(inv.status).toBe('cancelled');
    expect((await sub()).end).toBe(invoice.period_end);
  });

  it('refuses a second request while one is pending', async () => {
    global.fetch.mockResolvedValueOnce(json({ status: 'REQUEST_OK', data: { id: 'nk-pending', status: 'PENDING' } }));
    expect((await pay({ plan_code: 'starter', billing_cycle: 'monthly', method: 'mobile_money', phone: '690000000' })).status).toBe(201);
    const again = await pay({ plan_code: 'starter', billing_cycle: 'monthly', method: 'mobile_money', phone: '690000000' });
    expect(again.status).toBe(409);
    expect(global.fetch).toHaveBeenCalledTimes(1);
    await db.query("UPDATE rv_payment_transaction SET status = 'expired' WHERE provider_reference = 'nk-pending'");
  });

  it('reminds, then marks past due and finally expires an unpaid period', async () => {
    await db.query('UPDATE rv_subscription SET current_period_end = ?, renewal_reminded_for = NULL WHERE tenant_id = ?', [day(2), ctx.tenantId]);
    expect((await runDailyBilling()).reminded).toBeGreaterThanOrEqual(1);
    const [[reminded]] = await db.query("SELECT DATE_FORMAT(renewal_reminded_for, '%Y-%m-%d') AS d FROM rv_subscription WHERE tenant_id = ?", [ctx.tenantId]);
    expect(reminded.d).toBe(day(2));

    await db.query('UPDATE rv_subscription SET current_period_end = ? WHERE tenant_id = ?', [day(-1), ctx.tenantId]);
    await runDailyBilling();
    expect((await sub()).status).toBe('past_due');
    // Still usable during the grace period
    expect((await ctx.auth(request(app).get('/api/v1/clinic/animals'))).status).toBe(200);

    await db.query('UPDATE rv_subscription SET current_period_end = ? WHERE tenant_id = ?', [day(-10), ctx.tenantId]);
    await runDailyBilling();
    expect((await sub()).status).toBe('expired');
  });

  it('cancels at the end of the period when asked', async () => {
    await db.query("UPDATE rv_subscription SET status = 'active', current_period_end = ? WHERE tenant_id = ?", [day(5), ctx.tenantId]);
    const res = await ctx.auth(request(app).post('/api/account/cancel-subscription'));
    expect(res.status).toBe(200);
    expect((await sub()).cancel_at_period_end).toBe(1);
    await db.query('UPDATE rv_subscription SET current_period_end = ? WHERE tenant_id = ?', [day(-1), ctx.tenantId]);
    await runDailyBilling();
    expect((await sub()).status).toBe('cancelled');
  });
});
