jest.mock('../../../config/db', () => {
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
jest.mock('../../../services/auditService', () => ({ logAudit: jest.fn() }));
jest.mock('../../../services/emailService', () => ({
  sendWelcomeEmail: jest.fn().mockResolvedValue(true),
  sendPasswordResetEmail: jest.fn().mockResolvedValue(true),
  sendInvitationEmail: jest.fn().mockResolvedValue(true)
}));

const request = require('supertest');
const app = require('../../../server');
const db = require('../../../config/db');
const { generateTestToken, testUser } = require('../../helpers');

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

describe('Service catalogue', () => {
  it('lists the services', async () => {
    mockAuthChain();
    db.query.mockResolvedValueOnce([[{ total: 1 }]]);
    db.query.mockResolvedValueOnce([[{ id: 1, name: 'Consultation générale', unit_price: '10000.00', tax_rate: '19.25' }]]);
    const res = await request(app).get('/api/v1/clinic/catalog?search=cons').set('Authorization', 'Bearer ' + token);
    expect(res.status).toBe(200);
    expect(res.body.data[0].name).toBe('Consultation générale');
    expect(db.query.mock.calls[3][1]).toEqual([1, '%cons%', '%cons%']);
  });

  it('offers services and products for an invoice line', async () => {
    mockAuthChain();
    db.query.mockResolvedValueOnce([[{ item_type: 'service', id: 1, name: 'Consultation', unit_price: 10000, tax_rate: 19.25 }]]);
    db.query.mockResolvedValueOnce([[{ item_type: 'product', id: 4, name: 'Vaccin rage', unit_price: 5000, tax_rate: 0, total_stock: 12 }]]);
    const res = await request(app).get('/api/v1/clinic/catalog/items?search=va').set('Authorization', 'Bearer ' + token);
    expect(res.status).toBe(200);
    expect(res.body.data.map(i => i.item_type)).toEqual(['service', 'product']);
  });

  it('creates a service with a decimal VAT rate', async () => {
    mockAuthChain();
    db.query.mockResolvedValueOnce([{ insertId: 9 }]);
    const res = await request(app).post('/api/v1/clinic/catalog').set('Authorization', 'Bearer ' + token)
      .send({ name: 'Stérilisation chatte', category: 'surgery', unit_price: 35000, tax_rate: 19.25 });
    expect(res.status).toBe(201);
    expect(res.body.data.id).toBe(9);
    expect(db.query.mock.calls[3][1]).toEqual([1, null, 'Stérilisation chatte', 'surgery', 35000, 19.25, 1]);
  });

  it('refuses a service without a name or with a VAT rate above 100', async () => {
    mockAuthChain();
    const res = await request(app).post('/api/v1/clinic/catalog').set('Authorization', 'Bearer ' + token)
      .send({ unit_price: 1000, tax_rate: 192.5 });
    expect(res.status).toBe(422);
    expect(res.body.errors.map(e => e.field).sort()).toEqual(['name', 'tax_rate']);
  });

  it('explains a duplicate code', async () => {
    mockAuthChain();
    db.query.mockRejectedValueOnce(Object.assign(new Error('dup'), { code: 'ER_DUP_ENTRY' }));
    const res = await request(app).post('/api/v1/clinic/catalog').set('Authorization', 'Bearer ' + token)
      .send({ name: 'Consultation', code: 'CONS' });
    expect(res.status).toBe(409);
  });

  it('deactivates a service instead of deleting it', async () => {
    mockAuthChain();
    db.query.mockResolvedValueOnce([{ affectedRows: 1 }]);
    const res = await request(app).delete('/api/v1/clinic/catalog/3').set('Authorization', 'Bearer ' + token);
    expect(res.status).toBe(200);
    expect(db.query.mock.calls[3][0]).toMatch(/SET is_active = 0/);
  });
});
