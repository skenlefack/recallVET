jest.mock('../../../config/db', () => ({ query: jest.fn() }));
jest.mock('../../../services/alertService', () => ({ sendAlert: jest.fn() }));
jest.mock('../../../services/integrations/integrationStore', () => ({ hydrate: (row) => row }));
jest.mock('../../../services/paymentService', () => {
  class PaymentError extends Error {
    constructor(message, statusCode = 422, data) { super(message); this.statusCode = statusCode; this.data = data; }
  }
  return { PaymentError, initiatePayment: jest.fn(), loadTransaction: jest.fn(), refreshTransaction: jest.fn(), toView: (t) => t };
});
const db = require('../../../config/db');
const { sendAlert } = require('../../../services/alertService');
const { initiatePayment, PaymentError } = require('../../../services/paymentService');
const { periodEnd, nextPeriod, startSubscriptionPayment } = require('../../../services/saasBillingService');

describe('subscription periods', () => {
  it('ends one month or one year later, the day before', () => {
    expect(periodEnd('2026-12-04', 'monthly')).toBe('2027-01-03');
    expect(periodEnd('2026-12-04', 'yearly')).toBe('2027-12-03');
    // No 31 February: the period ends on the last day that exists, minus one
    expect(periodEnd('2027-01-31', 'monthly')).toBe('2027-02-27');
    expect(periodEnd('2028-01-31', 'monthly')).toBe('2028-02-28');
  });

  it('continues after the current period only when renewing the same plan and cycle', () => {
    const sub = { status: 'active', plan_id: 1, billing_cycle: 'monthly', current_period_end: '2026-12-20' };
    expect(nextPeriod(sub, 1, 'monthly', '2026-12-04')).toEqual({ start: '2026-12-21', end: '2027-01-20', renewing: true });
    expect(nextPeriod({ ...sub, status: 'past_due', current_period_end: '2026-12-01' }, 1, 'monthly', '2026-12-04').start).toBe('2026-12-02');
    expect(nextPeriod(sub, 2, 'monthly', '2026-12-04').start).toBe('2026-12-04');
    expect(nextPeriod(sub, 1, 'yearly', '2026-12-04')).toEqual({ start: '2026-12-04', end: '2027-12-03', renewing: false });
    expect(nextPeriod({ ...sub, status: 'trialing' }, 1, 'monthly', '2026-12-04').start).toBe('2026-12-04');
    expect(nextPeriod(null, 1, 'monthly', '2026-12-04').start).toBe('2026-12-04');
  });
});

describe('subscription payment refused by the aggregator', () => {
  const connector = { id: 3, name: 'NOKASH Mobile Money', flow: 'push' };
  beforeEach(() => {
    jest.clearAllMocks();
    db.query.mockImplementation(async (sql) => {
      if (sql.includes('FROM rv_plan')) return [[{ id: 1, price_monthly: 15000, currency: 'XAF', name_fr: 'Starter' }]];
      if (sql.includes('FROM rv_integration')) return [[connector]];
      if (sql.includes('FROM rv_payment_transaction')) return [[]];
      if (sql.includes('FROM rv_subscription')) return [[{ id: 9, status: 'trialing', plan_id: 1, billing_cycle: 'monthly' }]];
      if (sql.includes('INSERT INTO rv_saas_invoice')) return [{ insertId: 42 }];
      if (sql.includes('FROM rv_users')) return [[{ email: 'owner@example.com', name: 'Owner', tenant_name: 'Clinique' }]];
      return [{ affectedRows: 1 }];
    });
  });
  const pay = () => startSubscriptionPayment({ tenantId: 13, userId: 5, planCode: 'starter', billingCycle: 'monthly', method: 'mobile_money', phone: '690000000' });

  it('shows the clinic a neutral message, cancels the invoice and alerts the platform once an hour', async () => {
    initiatePayment.mockRejectedValue(new PaymentError("Paiement refusé par l'agrégateur : clé non existante, veuillez contactez le propriétaire", 502, { id: 7 }));

    const err = await pay().catch(e => e);
    expect(err.statusCode).toBe(503);
    expect(err.message).toMatch(/momentanément indisponible/);
    expect(err.message).not.toMatch(/clé/);
    expect(err.data).toEqual({ id: 7 });
    expect(db.query).toHaveBeenCalledWith(expect.stringContaining("SET status = 'cancelled'"), [42]);
    expect(sendAlert).toHaveBeenCalledTimes(1);
    expect(sendAlert.mock.calls[0][0].lines[0]).toMatch(/clé non existante/);

    await pay().catch(() => {});
    expect(sendAlert).toHaveBeenCalledTimes(1);
  });

  it('keeps messages the clinic can act on', async () => {
    initiatePayment.mockRejectedValue(new PaymentError('Numéro Mobile Money du client invalide ou manquant.', 422));
    const err = await pay().catch(e => e);
    expect(err.statusCode).toBe(422);
    expect(err.message).toMatch(/Numéro Mobile Money/);
    expect(sendAlert).not.toHaveBeenCalled();
  });
});
