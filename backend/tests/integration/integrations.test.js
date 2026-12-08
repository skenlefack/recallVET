jest.mock('../../config/db', () => {
  const mockConn = { query: jest.fn(), beginTransaction: jest.fn(), commit: jest.fn(), rollback: jest.fn(), release: jest.fn() };
  return { query: jest.fn(), getConnection: jest.fn().mockResolvedValue(mockConn), _conn: mockConn, on: jest.fn() };
});
jest.mock('../../services/auditService', () => ({ logAudit: jest.fn() }));

const request = require('supertest');
const app = require('../../server');
const db = require('../../config/db');
const { generateTestToken, testUser } = require('../helpers');
const { decryptSecrets } = require('../../services/integrations/secretBox');

const token = generateTestToken();

function mockAuthChain(role = 'owner') {
  db.query.mockResolvedValueOnce([[testUser]]);
  db.query.mockResolvedValueOnce([[{
    id: 1, tenant_id: 1, structure_id: 1, site_id: 1, role,
    tenant_name: 'Test', tenant_slug: 'test', default_currency: 'XAF', default_language: 'fr',
    structure_name: 'Test', structure_type: 'mixed', site_name: 'Main'
  }]]);
  db.query.mockResolvedValueOnce([[{
    id: 1, status: 'trialing', plan_id: 1, trial_ends_at: '2099-12-31',
    plan_code: 'professional', plan_name: 'Professional', features: '{}'
  }]]);
}

const storedRow = (overrides = {}) => ({
  id: 12, tenant_id: 1, category: 'payment', provider: 'campay', name: 'Campay', environment: 'sandbox',
  is_active: 1, is_default: 1, settings: '{"environment":"sandbox","app_username":"u"}', secrets: null,
  connector: null, webhook_token: 'f'.repeat(48), ...overrides
});

beforeEach(() => {
  jest.clearAllMocks();
  db.query.mockReset();
});

describe('Integrations (tenant connectors)', () => {
  it('lists the presets of a category', async () => {
    mockAuthChain();
    const res = await request(app).get('/api/v1/integrations/presets?category=payment').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.map(p => p.key)).toEqual(expect.arrayContaining(['campay', 'cinetpay', 'notchpay', 'flutterwave', 'mtn_momo', 'custom_payment']));
    expect(res.body.data.every(p => p.category === 'payment')).toBe(true);
  });

  it('leaves WhatsApp to the platform (one Meta account for every clinic)', async () => {
    mockAuthChain();
    const presets = await request(app).get('/api/v1/integrations/presets').set('Authorization', `Bearer ${token}`);
    expect(presets.body.data.some(p => p.category === 'whatsapp')).toBe(false);

    mockAuthChain();
    const res = await request(app).post('/api/v1/integrations').set('Authorization', `Bearer ${token}`)
      .send({ category: 'whatsapp', provider: 'whatsapp_cloud', settings: { phone_number_id: '1' } });
    expect(res.status).toBe(422);
  });

  it('is reserved to owners and admins', async () => {
    mockAuthChain('assistant');
    const res = await request(app).get('/api/v1/integrations').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
  });

  it('validates required fields of the preset', async () => {
    mockAuthChain();
    const res = await request(app).post('/api/v1/integrations').set('Authorization', `Bearer ${token}`)
      .send({ category: 'payment', provider: 'campay', settings: { environment: 'sandbox' } });
    expect(res.status).toBe(400);
    expect(res.body.errors).toContain('Champ obligatoire : App username');
  });

  it('creates a connector with encrypted secrets and never returns them', async () => {
    mockAuthChain();
    db.query
      .mockResolvedValueOnce([{ insertId: 12 }])          // INSERT
      .mockResolvedValueOnce([[storedRow()]])             // findRow
      .mockResolvedValueOnce([[{ n: 0 }]])                // other defaults
      .mockResolvedValueOnce([{ affectedRows: 0 }]);      // reset other defaults
    db.query.mockImplementationOnce(async () => {
      const insertParams = db.query.mock.calls.find(c => String(c[0]).startsWith('INSERT INTO rv_integration'))[1];
      return [[storedRow({ secrets: insertParams[8] })]];
    });

    const res = await request(app).post('/api/v1/integrations').set('Authorization', `Bearer ${token}`)
      .send({
        category: 'payment', provider: 'campay', is_default: true,
        settings: { environment: 'sandbox', app_username: 'u' }, secrets: { app_password: 'super-secret-pw' }
      });
    expect(res.status).toBe(201);

    const insertParams = db.query.mock.calls.find(c => String(c[0]).startsWith('INSERT INTO rv_integration'))[1];
    expect(insertParams[8]).not.toContain('super-secret-pw');
    expect(decryptSecrets(insertParams[8])).toEqual({ app_password: 'super-secret-pw' });
    expect(JSON.stringify(res.body)).not.toContain('super-secret-pw');
    expect(res.body.data.secrets.app_password).toBe('••••t-pw');
    expect(res.body.data.webhook_url).toMatch(/\/api\/webhooks\/payments\/f{48}$/);
  });

  it('rejects unknown providers', async () => {
    mockAuthChain();
    const res = await request(app).post('/api/v1/integrations').set('Authorization', `Bearer ${token}`)
      .send({ category: 'sms', provider: 'campay' });
    expect(res.status).toBe(400);
  });
});

describe('Payment webhooks', () => {
  it('ignores malformed tokens and unknown connectors', async () => {
    expect((await request(app).post('/api/webhooks/payments/not-a-token').send({})).status).toBe(404);
    db.query.mockResolvedValueOnce([[]]);
    const res = await request(app).post(`/api/webhooks/payments/${'e'.repeat(48)}`).set('Content-Type', 'application/json').send('{"a":1}');
    expect(res.status).toBe(404);
  });
});
