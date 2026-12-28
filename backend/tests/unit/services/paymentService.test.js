jest.mock('../../../config/db', () => {
  const mockConn = { query: jest.fn(), beginTransaction: jest.fn(), commit: jest.fn(), rollback: jest.fn(), release: jest.fn() };
  return { query: jest.fn(), getConnection: jest.fn().mockResolvedValue(mockConn), _conn: mockConn };
});
jest.mock('../../../config/socket', () => ({ getIO: () => null }));
jest.mock('../../../services/notificationService', () => ({ createNotification: jest.fn().mockResolvedValue(1) }));
jest.mock('../../../services/integrations/integrationStore', () => ({
  resolveIntegration: jest.fn(),
  hydrate: jest.fn(),
  publicApiUrl: () => 'https://api.test'
}));
jest.mock('../../../services/integrations/httpConnector', () => {
  const actual = jest.requireActual('../../../services/integrations/httpConnector');
  return { ...actual, runOperation: jest.fn() };
});

const db = require('../../../config/db');
const store = require('../../../services/integrations/integrationStore');
const { runOperation } = require('../../../services/integrations/httpConnector');
const { getPreset } = require('../../../services/integrations/presets');
const {
  initiatePayment, finalizeTransaction, handleWebhook, PaymentError, refreshIfDue, refreshTransaction, reconcilePendingTransactions
} = require('../../../services/paymentService');

const integration = {
  id: 4, tenantId: 1, flow: 'push', webhookToken: 'a'.repeat(48),
  connector: getPreset('campay').connector, settings: {}, secrets: {}
};

const invoiceRow = {
  id: 7, invoice_number: 'INV-7', total_amount: '10000.00', status: 'sent', currency: 'XAF',
  display_name: 'Jean Dupont', email: null, phone_primary: '690123456', total_paid: '4000.00'
};

beforeEach(() => {
  jest.clearAllMocks();
  db.query.mockReset();
  db._conn.query.mockReset();
});

describe('paymentService.initiatePayment', () => {
  it('requires an active connector', async () => {
    store.resolveIntegration.mockResolvedValue(null);
    await expect(initiatePayment({ tenantId: 1, invoiceId: 7 })).rejects.toThrow(PaymentError);
  });

  it('asks for the invoice balance and stores the provider reference', async () => {
    store.resolveIntegration.mockResolvedValue(integration);
    db.query
      .mockResolvedValueOnce([[{ name: 'Clinique Étoile', default_currency: 'XAF' }]]) // tenant
      .mockResolvedValueOnce([[invoiceRow]])                                            // invoice + paid
      .mockResolvedValueOnce([[]])                                                      // no pending tx
      .mockResolvedValueOnce([{ insertId: 55 }])                                        // INSERT tx
      .mockResolvedValueOnce([{ affectedRows: 1 }])                                     // UPDATE tx outputs
      .mockResolvedValueOnce([[{ id: 55, tenant_id: 1, status: 'pending', amount: '6000.00', currency: 'XAF', reference: 'RV1TX' }]]);
    runOperation.mockResolvedValue({ ok: true, httpStatus: 200, response: {}, outputs: { provider_reference: 'cp-9', message: 'Validez' } });

    const tx = await initiatePayment({ tenantId: 1, userId: 2, invoiceId: 7 });
    expect(tx).toEqual(expect.objectContaining({ id: 55, status: 'pending', amount: 6000 }));

    const insertParams = db.query.mock.calls[3][1];
    expect(insertParams[7]).toBe(6000);            // amount = balance
    expect(insertParams[9]).toBe('+237690123456'); // client phone normalized
    const vars = runOperation.mock.calls[0][2];
    expect(vars).toEqual(expect.objectContaining({
      amount: 6000, currency: 'XAF', phone: '237690123456', phone_local: '690123456',
      description: 'Facture INV-7 Clinique Etoile',
      callback_url: `https://api.test/api/webhooks/payments/${'a'.repeat(48)}`
    }));
    expect(db.query.mock.calls[4][1][0]).toBe('cp-9');
  });

  it('refuses an amount above the balance and a second pending request', async () => {
    store.resolveIntegration.mockResolvedValue(integration);
    db.query
      .mockResolvedValueOnce([[{ name: 'C', default_currency: 'XAF' }]])
      .mockResolvedValueOnce([[invoiceRow]]);
    await expect(initiatePayment({ tenantId: 1, invoiceId: 7, amount: 7000 })).rejects.toThrow('reste à payer');

    db.query
      .mockResolvedValueOnce([[{ name: 'C', default_currency: 'XAF' }]])
      .mockResolvedValueOnce([[invoiceRow]])
      .mockResolvedValueOnce([[{ id: 50 }]])
      .mockResolvedValueOnce([[{ id: 50, status: 'pending', amount: '6000', currency: 'XAF' }]]);
    const err = await initiatePayment({ tenantId: 1, invoiceId: 7 }).catch(e => e);
    expect(err.statusCode).toBe(409);
    expect(err.data.id).toBe(50);
    expect(runOperation).not.toHaveBeenCalled();
  });
});

describe('paymentService.finalizeTransaction', () => {
  it('records the invoice payment once and marks the invoice paid', async () => {
    db._conn.query
      .mockResolvedValueOnce([[{ id: 55, tenant_id: 1, invoice_id: 7, status: 'pending', amount: '6000.00', reference: 'RV1TX', provider_reference: 'cp-9', created_by: 2, is_test: 0 }]])
      .mockResolvedValueOnce([{ insertId: 300 }])                           // INSERT rv_payment
      .mockResolvedValueOnce([[{ total_amount: '10000.00', status: 'sent' }]])
      .mockResolvedValueOnce([[{ total_paid: '10000.00' }]])
      .mockResolvedValueOnce([{ affectedRows: 1 }])                         // UPDATE invoice
      .mockResolvedValueOnce([{ affectedRows: 1 }]);                        // UPDATE tx
    db.query.mockResolvedValueOnce([[{ id: 55, tenant_id: 1, status: 'success', amount: '6000.00', currency: 'XAF', created_by: 2 }]]);

    const tx = await finalizeTransaction(55, 'success', { providerStatus: 'SUCCESSFUL' });
    expect(tx.status).toBe('success');
    const [insertSql, insertParams] = db._conn.query.mock.calls[1];
    expect(insertSql).toContain('INSERT INTO rv_payment');
    expect(insertParams.slice(0, 4)).toEqual([1, 7, 6000, 'cp-9']);
    expect(db._conn.query.mock.calls[4][1]).toEqual(['paid', 7]);
    expect(db._conn.commit).toHaveBeenCalled();
  });

  it('is a no-op when the transaction is already final (webhook + polling race)', async () => {
    db._conn.query.mockResolvedValueOnce([[{ id: 55, status: 'success' }]]);
    db.query.mockResolvedValueOnce([[{ id: 55, status: 'success' }]]);
    await finalizeTransaction(55, 'success');
    expect(db._conn.query).toHaveBeenCalledTimes(1);
    expect(db._conn.rollback).toHaveBeenCalled();
    expect(db._conn.commit).not.toHaveBeenCalled();
  });
});

describe('paymentService.handleWebhook', () => {
  it('returns 404 for an unknown connector token', async () => {
    db.query.mockResolvedValueOnce([[]]);
    await expect(handleWebhook('b'.repeat(48), { body: {}, query: {}, headers: {} })).resolves.toEqual({ status: 404, body: 'Unknown webhook' });
  });

  it('rejects a badly signed event when the connector cannot confirm by status call', async () => {
    const connector = {
      ...getPreset('custom_payment').connector,
      operations: { initiate: getPreset('custom_payment').connector.operations.initiate },
      webhook: { signature: { type: 'header_equals', header: 'x-secret', secret: '{{secrets.webhook_secret}}' }, reference: ['{{body.reference}}'], status: ['{{body.status}}'] }
    };
    db.query.mockResolvedValueOnce([[{ id: 9, category: 'payment' }]]);
    store.hydrate.mockReturnValue({ id: 9, connector, settings: {}, secrets: { webhook_secret: 's3' } });
    const res = await handleWebhook('c'.repeat(48), { body: { reference: 'RV1', status: 'PAID' }, query: {}, headers: { 'x-secret': 'nope' } });
    expect(res.status).toBe(401);
  });
});

describe('paymentService status checks', () => {
  const pending = (extra = {}) => ({ id: 9, integration_id: 3, status: 'pending', reference: 'RV8TX', provider_reference: 'nk-1', amount: '15000.00', check_count: 0, ...extra });
  const nokash = { id: 3, flow: 'push', connector: getPreset('nokash').connector, settings: {}, secrets: {} };

  it('asks the aggregator 30 s after the request, then at most once a minute', async () => {
    const young = pending({ created_at: new Date(Date.now() - 20000), last_checked_at: null });
    expect(await refreshIfDue(young)).toBe(young);
    const recent = pending({ created_at: new Date(Date.now() - 120000), last_checked_at: new Date(Date.now() - 45000) });
    expect(await refreshIfDue(recent)).toBe(recent);
    expect(runOperation).not.toHaveBeenCalled();
  });

  it('does not expire a payment while the aggregator cannot be reached', async () => {
    const old = pending({ created_at: new Date(Date.now() - 2 * 3600 * 1000) });
    db.query.mockImplementation(async (sql) => {
      if (sql.includes("WHERE status = 'pending'")) return [[old]];
      if (sql.includes('FROM rv_integration')) return [[{ id: 3 }]];
      return [{ affectedRows: 1 }];
    });
    store.hydrate.mockReturnValue(nokash);

    runOperation.mockRejectedValue(new Error('Appel à api.nokash.app impossible : ECONNREFUSED'));
    expect(await reconcilePendingTransactions()).toEqual({ checked: 1, finalized: 0, expired: 0 });

    runOperation.mockResolvedValue({ ok: false, httpStatus: 429, response: 'Too Many Requests', outputs: {} });
    db.query.mockImplementation(async (sql) => {
      if (sql.includes("WHERE status = 'pending'")) return [[old]];
      if (sql.includes('FROM rv_integration')) return [[{ id: 3 }]];
      if (sql.includes('FROM rv_payment_transaction t')) return [[old]];
      return [{ affectedRows: 1 }];
    });
    expect(await reconcilePendingTransactions()).toEqual({ checked: 1, finalized: 0, expired: 0 });
    expect(db.getConnection).not.toHaveBeenCalled(); // finalizeTransaction never ran
  });

  it('stops asking a rate limiting aggregator for every payment for a few minutes', async () => {
    store.hydrate.mockReturnValue({ ...nokash, id: 31 });
    db.query.mockImplementation(async (sql) => {
      if (sql.includes('FROM rv_integration')) return [[{ id: 31 }]];
      if (sql.includes('FROM rv_payment_transaction t')) return [[pending({ integration_id: 31 })]];
      return [{ affectedRows: 1 }];
    });
    runOperation.mockResolvedValue({ ok: false, httpStatus: 429, response: 'Too Many Requests', outputs: {} });
    expect((await refreshTransaction(pending({ integration_id: 31 }))).unreachable).toBe(true);
    expect((await refreshTransaction(pending({ id: 10, integration_id: 31 }))).unreachable).toBe(true);
    expect(runOperation).toHaveBeenCalledTimes(1);
  });
});
