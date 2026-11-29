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
const { generateTestToken, testUser } = require('../../helpers');
const db = require('../../../config/db');

const token = generateTestToken();

function mockAuthChain() {
  db.query.mockResolvedValueOnce([[testUser]]);
  db.query.mockResolvedValueOnce([[{
    id: 1, tenant_id: 1, structure_id: 1, site_id: 1, role: 'owner',
    tenant_name: 'Test', tenant_slug: 'test', default_currency: 'XAF', default_language: 'fr',
    structure_name: 'Test', structure_type: 'mixed', site_name: 'Main'
  }]]);
  db.query.mockResolvedValueOnce([[{
    id: 1, status: 'trialing', plan_id: 1, trial_ends_at: '2099-12-31',
    plan_code: 'professional', plan_name: 'Professional', features: '{}'
  }]]);
}

beforeEach(() => {
  jest.clearAllMocks();
  db.query.mockReset();
});

describe('GET /api/v1/pharmacy/goods-receipts', () => {
  it('lists receipts with line totals and applies tenant-scoped filters', async () => {
    mockAuthChain();
    db.query.mockResolvedValueOnce([[{ total: 1 }]]);
    db.query.mockResolvedValueOnce([[{ id: 3, receipt_number: 'GR-0003', supplier_name: 'Pharma Plus', line_count: 2, total_cost: 15000 }]]);

    const res = await request(app)
      .get('/api/v1/pharmacy/goods-receipts?supplier_id=5&date_from=2026-01-01&date_to=2026-12-31&search=GR')
      .set('Authorization', 'Bearer ' + token);

    expect(res.status).toBe(200);
    expect(res.body.data[0].line_count).toBe(2);
    expect(res.body.pagination.total).toBe(1);

    const [sql, params] = db.query.mock.calls[4];
    expect(sql).toMatch(/gr\.tenant_id = \?/);
    expect(sql).toMatch(/gr\.supplier_id = \?/);
    expect(params.slice(0, 6)).toEqual([1, '5', '2026-01-01', '2026-12-31', '%GR%', '%GR%']);
  });
});
