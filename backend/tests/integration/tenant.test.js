jest.mock('../../config/db', () => {
  const mockConn = {
    query: jest.fn(),
    beginTransaction: jest.fn(),
    commit: jest.fn(),
    rollback: jest.fn(),
    release: jest.fn()
  };
  return {
    query: jest.fn(),
    getConnection: jest.fn().mockResolvedValue(mockConn),
    _conn: mockConn,
    on: jest.fn()
  };
});
jest.mock('../../services/auditService', () => ({ logAudit: jest.fn() }));
jest.mock('../../services/emailService', () => ({
  sendWelcomeEmail: jest.fn().mockResolvedValue(true),
  sendPasswordResetEmail: jest.fn().mockResolvedValue(true),
  sendInvitationEmail: jest.fn().mockResolvedValue(true)
}));

const request = require('supertest');
const app = require('../../server');
const db = require('../../config/db');
const { generateTestToken, testUser } = require('../helpers');

const token = generateTestToken();

function mockAuthChain() {
  db.query.mockResolvedValueOnce([[testUser]]);
  db.query.mockResolvedValueOnce([[{
    id: 1, tenant_id: 1, structure_id: 1, site_id: 1, role: 'owner',
    tenant_name: 'Test Clinic', tenant_slug: 'test', default_currency: 'XAF', default_language: 'fr',
    structure_name: 'Test', structure_type: 'mixed', site_name: 'Main'
  }]]);
  db.query.mockResolvedValueOnce([[{
    id: 1, status: 'trialing', plan_id: 1, trial_ends_at: '2099-12-31',
    plan_code: 'professional', plan_name: 'Professional', features: null
  }]]);
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('GET /api/v1/tenant', () => {
  it('applies the country VAT rate when the clinic has none', async () => {
    mockAuthChain();
    db.query.mockResolvedValueOnce([[{ id: 1, country_code: 'CM', default_tax_rate: null, country_tax_rate: '19.25', tax_label: 'TVA' }]]);
    const res = await request(app).get('/api/v1/tenant').set('Authorization', 'Bearer ' + token);
    expect(res.status).toBe(200);
    expect(res.body.data.effective_tax_rate).toBe(19.25);
  });

  it("prefers the clinic's own rate, even 0", async () => {
    mockAuthChain();
    db.query.mockResolvedValueOnce([[{ id: 1, country_code: 'CM', default_tax_rate: '0.00', country_tax_rate: '19.25', tax_label: null }]]);
    const res = await request(app).get('/api/v1/tenant').set('Authorization', 'Bearer ' + token);
    expect(res.body.data.effective_tax_rate).toBe(0);
    expect(res.body.data.tax_label).toBe('TVA');
  });
});

describe('GET /api/v1/tenant/countries', () => {
  it('lists the active countries with their VAT and currency', async () => {
    mockAuthChain();
    db.query.mockResolvedValueOnce([[{ code: 'CM', currency: 'XAF', default_tax_rate: '19.25' }]]);
    const res = await request(app).get('/api/v1/tenant/countries').set('Authorization', 'Bearer ' + token);
    expect(res.status).toBe(200);
    expect(res.body.data[0].currency).toBe('XAF');
  });
});

describe('PUT /api/v1/tenant', () => {
  it('takes the currency of a new country', async () => {
    mockAuthChain();
    db.query.mockResolvedValueOnce([[{ code: 'SN', currency: 'XOF' }]]);
    db.query.mockResolvedValueOnce([{ affectedRows: 1 }]);
    const res = await request(app).put('/api/v1/tenant').set('Authorization', 'Bearer ' + token)
      .send({ country_code: 'sn', default_tax_rate: 18, tax_id: 'M0123' });
    expect(res.status).toBe(200);
    const [sql, values] = db.query.mock.calls[4];
    expect(sql).toMatch(/country_code = \?.*default_tax_rate = \?.*tax_id = \?.*default_currency = \?/);
    expect(values.slice(0, 4)).toEqual(['SN', 18, 'M0123', 'XOF']);
  });

  it('refuses an unknown country and a VAT rate above 100', async () => {
    mockAuthChain();
    const bad = await request(app).put('/api/v1/tenant').set('Authorization', 'Bearer ' + token).send({ default_tax_rate: 192.5 });
    expect(bad.status).toBe(422);

    mockAuthChain();
    db.query.mockResolvedValueOnce([[]]);
    const unknown = await request(app).put('/api/v1/tenant').set('Authorization', 'Bearer ' + token).send({ country_code: 'XX' });
    expect(unknown.status).toBe(422);
  });

  it('clears the clinic rate to fall back on the country', async () => {
    mockAuthChain();
    db.query.mockResolvedValueOnce([{ affectedRows: 1 }]);
    const res = await request(app).put('/api/v1/tenant').set('Authorization', 'Bearer ' + token).send({ default_tax_rate: null });
    expect(res.status).toBe(200);
    expect(db.query.mock.calls[3][1][0]).toBeNull();
  });
});
