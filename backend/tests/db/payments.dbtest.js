const request = require('supertest');
const app = require('../../server');
const { createTenant, db } = require('./fixtures');
const { finalizeTransaction } = require('../../services/paymentService');
const { decryptSecrets } = require('../../services/integrations/secretBox');

afterAll(() => db.end());

const uniqueToken = () => `tok${Date.now()}${Math.random().toString(16).slice(2)}`;

async function makeInvoice(ctx, total) {
  const party = await ctx.auth(request(app).post('/api/v1/clinic/parties')).send({ party_type: 'individual', display_name: 'Client facture' });
  const inv = await ctx.auth(request(app).post('/api/v1/clinic/invoices'))
    .send({ party_id: party.body.data.id, lines: [{ description: 'Consultation', quantity: 1, unit_price: total }] });
  expect(inv.status).toBe(201);
  return inv.body.data.id;
}

describe('invoice payments on a real database', () => {
  let ctx;
  beforeAll(async () => { ctx = await createTenant('Clinique paiements'); });

  it('moves an invoice to partially paid then paid, and refuses paying a paid invoice', async () => {
    const id = await makeInvoice(ctx, 10000);
    const p1 = await ctx.auth(request(app).post(`/api/v1/clinic/invoices/${id}/pay`)).send({ amount: 4000, payment_method: 'cash' });
    expect(p1.body.data.status).toBe('partially_paid');
    const p2 = await ctx.auth(request(app).post(`/api/v1/clinic/invoices/${id}/pay`)).send({ amount: 6000, payment_method: 'mobile_money' });
    expect(p2.body.data.status).toBe('paid');
    const p3 = await ctx.auth(request(app).post(`/api/v1/clinic/invoices/${id}/pay`)).send({ amount: 1000 });
    expect(p3.status).toBe(409);
  });

  it('records a Mobile Money success exactly once, even when webhook and polling race', async () => {
    const invoiceId = await makeInvoice(ctx, 7500);
    const [integ] = await db.query(
      `INSERT INTO rv_integration (tenant_id, category, provider, name, environment, settings, webhook_token, created_by)
       VALUES (?, 'payment', 'custom_payment', 'Test', 'sandbox', '{}', ?, ?)`,
      [ctx.tenantId, uniqueToken(), ctx.userId]);
    const [tx] = await db.query(
      `INSERT INTO rv_payment_transaction (tenant_id, integration_id, invoice_id, reference, request_id, amount, currency, status, created_by)
       VALUES (?, ?, ?, ?, UUID(), 7500, 'XAF', 'pending', ?)`,
      [ctx.tenantId, integ.insertId, invoiceId, `RV-TEST-${Date.now()}`, ctx.userId]);

    await Promise.all(Array.from({ length: 5 }, () => finalizeTransaction(tx.insertId, 'success', { providerReference: 'PROV-1' })));

    const [payments] = await db.query('SELECT amount, payment_method FROM rv_payment WHERE invoice_id = ?', [invoiceId]);
    expect(payments).toHaveLength(1);
    expect(Number(payments[0].amount)).toBe(7500);
    expect(payments[0].payment_method).toBe('mobile_money');
    const [[inv]] = await db.query('SELECT status FROM rv_invoice WHERE id = ?', [invoiceId]);
    expect(inv.status).toBe('paid');

    // A late "failed" notification cannot undo a final status
    const after = await finalizeTransaction(tx.insertId, 'failed', { reason: 'late' });
    expect(after.status).toBe('success');
  });

  it('refuses a Mobile Money request above the balance without calling the aggregator', async () => {
    const invoiceId = await makeInvoice(ctx, 5000);
    await db.query(
      `INSERT INTO rv_integration (tenant_id, category, provider, name, environment, settings, webhook_token, created_by, is_default)
       VALUES (?, 'payment', 'campay', 'Campay', 'sandbox', '{"app_username":"u"}', ?, ?, 1)`,
      [ctx.tenantId, uniqueToken(), ctx.userId]);
    const res = await ctx.auth(request(app).post('/api/v1/payments/mobile-money'))
      .send({ invoice_id: invoiceId, amount: 9000, phone: '+237690000002' });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
    const [[{ n }]] = await db.query('SELECT COUNT(*) AS n FROM rv_payment_transaction WHERE invoice_id = ?', [invoiceId]);
    expect(Number(n)).toBe(0);
  });
});

describe('integration secrets on a real database', () => {
  it('stores API secrets encrypted and never returns them', async () => {
    const ctx = await createTenant('Clinique integrations');
    const res = await ctx.auth(request(app).post('/api/v1/integrations')).send({
      category: 'payment', provider: 'campay', name: 'Campay test', environment: 'sandbox',
      settings: { environment: 'sandbox', app_username: 'clinic-user' }, secrets: { app_password: 'S3cr3t-Value-42' }
    });
    expect(res.status).toBe(201);
    const id = res.body.data.id;
    expect(JSON.stringify(res.body)).not.toContain('S3cr3t-Value-42');

    const [[row]] = await db.query('SELECT secrets FROM rv_integration WHERE id = ?', [id]);
    expect(row.secrets).toMatch(/^v1:/);
    expect(row.secrets).not.toContain('S3cr3t');

    const got = await ctx.auth(request(app).get(`/api/v1/integrations/${id}`));
    expect(JSON.stringify(got.body)).not.toContain('S3cr3t-Value-42');

    // Saving the masked value back keeps the stored secret
    const masked = got.body.data.secrets.app_password;
    const put = await ctx.auth(request(app).put(`/api/v1/integrations/${id}`)).send({ secrets: { app_password: masked } });
    expect(put.status).toBe(200);
    const [[after]] = await db.query('SELECT secrets FROM rv_integration WHERE id = ?', [id]);
    expect(decryptSecrets(after.secrets).app_password).toBe('S3cr3t-Value-42');
    // Toggling alone (what the admin switch sends) keeps settings and secrets
    const toggle = await ctx.auth(request(app).put(`/api/v1/integrations/${id}`)).send({ is_active: false });
    expect(toggle.status).toBe(200);
    expect(toggle.body.data.is_active).toBeFalsy();
    expect(toggle.body.data.settings.app_username).toBe('clinic-user');
  });
});
