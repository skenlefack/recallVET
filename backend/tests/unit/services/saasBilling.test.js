jest.mock('../../../config/db', () => ({ query: jest.fn() }));
const { periodEnd, nextPeriod } = require('../../../services/saasBillingService');

describe('subscription periods', () => {
  it('ends one month or one year later, the day before', () => {
    expect(periodEnd('2026-12-04', 'monthly')).toBe('2027-01-03');
    expect(periodEnd('2026-12-04', 'yearly')).toBe('2027-12-03');
    // No 31 February: the period ends on the last day that exists, minus one
    expect(periodEnd('2027-01-31', 'monthly')).toBe('2027-02-27');
    expect(periodEnd('2028-01-31', 'monthly')).toBe('2028-02-28');
  });

  it('continues after the current period only when renewing the same plan and cycle', () => {
    const sub = { status: 'active', plan_id: 1, billing_cycle: 'monthly', current_period_end: '2026-12-20', stripe_subscription_id: null };
    expect(nextPeriod(sub, 1, 'monthly', '2026-12-04')).toEqual({ start: '2026-12-21', end: '2027-01-20', renewing: true });
    expect(nextPeriod({ ...sub, status: 'past_due', current_period_end: '2026-12-01' }, 1, 'monthly', '2026-12-04').start).toBe('2026-12-02');
    expect(nextPeriod(sub, 2, 'monthly', '2026-12-04').start).toBe('2026-12-04');
    expect(nextPeriod(sub, 1, 'yearly', '2026-12-04')).toEqual({ start: '2026-12-04', end: '2027-12-03', renewing: false });
    expect(nextPeriod({ ...sub, status: 'trialing' }, 1, 'monthly', '2026-12-04').start).toBe('2026-12-04');
    expect(nextPeriod(null, 1, 'monthly', '2026-12-04').start).toBe('2026-12-04');
  });
});
