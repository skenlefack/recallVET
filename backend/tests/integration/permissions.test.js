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
const { getOverrides, saveOverrides } = require('../../services/rolePermissionService');

const token = generateTestToken();

// Signed-in member of clinic 1 with the given role
function mockAuthChain(role) {
  db.query.mockResolvedValueOnce([[testUser]]);
  db.query.mockResolvedValueOnce([[{
    id: 1, tenant_id: 1, structure_id: 1, site_id: 1, role,
    tenant_name: 'Test Clinic', tenant_slug: 'test', default_currency: 'XAF', default_language: 'fr',
    structure_name: 'Test', structure_type: 'mixed', site_name: 'Main'
  }]]);
  db.query.mockResolvedValueOnce([[{
    id: 1, status: 'trialing', plan_id: 1, trial_ends_at: '2099-12-31',
    plan_code: 'professional', plan_name: 'Professional', features: '{}'
  }]]);
}

const as = (role, method, url, body = {}) => {
  mockAuthChain(role);
  return request(app)[method](url).set('Authorization', 'Bearer ' + token).send(body);
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe('role checks', () => {
  it.each([
    ['receptionist', 'post', '/api/v1/clinic/encounters'],
    ['pharmacist', 'post', '/api/v1/clinic/vaccinations'],
    ['receptionist', 'post', '/api/v1/clinic/surgeries/1/complete'],
    ['receptionist', 'post', '/api/v1/clinic/lab/requests/1/results'],
    ['pharmacist', 'post', '/api/v1/clinic/animals'],
    ['farm_tech', 'post', '/api/v1/clinic/appointments'],
    ['pharmacist', 'post', '/api/v1/clinic/invoices'],
    ['receptionist', 'post', '/api/v1/farm/visits'],
    ['receptionist', 'post', '/api/v1/clinic/catalog']
  ])('%s cannot %s %s', async (role, method, url) => {
    const res = await as(role, method, url, {});
    expect(res.status).toBe(403);
  });

  it('a receptionist can book an appointment (the request then goes through validation)', async () => {
    const res = await as('receptionist', 'post', '/api/v1/clinic/appointments', {});
    expect(res.status).toBe(422);
  });

  it('a farm technician can record a farm visit (validation next)', async () => {
    const res = await as('farm_tech', 'post', '/api/v1/farm/visits', {});
    expect(res.status).toBe(422);
  });

  it('an assistant can bill but not cancel an invoice', async () => {
    db._conn.query.mockResolvedValueOnce([[{ id: 1, status: 'sent', currency: 'XAF', discount_amount: 0 }]]);
    const res = await as('assistant', 'put', '/api/v1/clinic/invoices/1', { status: 'cancelled' });
    expect(res.status).toBe(403);
    expect(db._conn.rollback).toHaveBeenCalled();
  });

  it('an administrator can cancel an invoice', async () => {
    db._conn.query.mockResolvedValueOnce([[{ id: 1, status: 'sent', currency: 'XAF', discount_amount: 0 }]]);
    db._conn.query.mockResolvedValueOnce([{ affectedRows: 1 }]);
    const res = await as('admin', 'put', '/api/v1/clinic/invoices/1', { status: 'cancelled' });
    expect(res.status).toBe(200);
  });
});

describe('GET /api/v1/tenant/permissions', () => {
  it("tells the interfaces what the member's role allows", async () => {
    const res = await as('receptionist', 'get', '/api/v1/tenant/permissions');
    expect(res.status).toBe(200);
    expect(res.body.data.role).toBe('receptionist');
    expect(res.body.data.permissions).toMatchObject({ frontDesk: true, billing: true, clinicalCare: false, cancelInvoice: false, prescribe: false });
  });
});

describe("a clinic's own role matrix", () => {
  afterEach(() => getOverrides.mockResolvedValue({}));

  it('lets a receptionist record a consultation when the clinic allows it', async () => {
    getOverrides.mockResolvedValue({ receptionist: { clinicalCare: true } });
    const res = await as('receptionist', 'post', '/api/v1/clinic/encounters', {});
    expect(res.status).toBe(422);
  });

  it('stops an assistant from billing when the clinic withdraws it', async () => {
    getOverrides.mockResolvedValue({ assistant: { billing: false } });
    const res = await as('assistant', 'post', '/api/v1/clinic/invoices', {});
    expect(res.status).toBe(403);
  });

  it('shows the matrix to the managers only', async () => {
    const res = await as('admin', 'get', '/api/v1/tenant/role-permissions');
    expect(res.status).toBe(200);
    expect(res.body.data.grid.receptionist.clinicalCare).toBe(false);
    expect(res.body.data.permissions.find(p => p.name === 'manageTenant').editable).toBe(false);
    expect((await as('vet', 'get', '/api/v1/tenant/role-permissions')).status).toBe(403);
  });

  it('stores only what differs from the defaults', async () => {
    const res = await as('owner', 'put', '/api/v1/tenant/role-permissions', {
      grid: { receptionist: { clinicalCare: true, billing: true }, vet: { prescribe: true } }
    });
    expect(res.status).toBe(200);
    expect(saveOverrides).toHaveBeenCalledWith(1, [{ role: 'receptionist', permission: 'clinicalCare', allowed: true }]);
  });

  it("refuses to change the owner or who manages the settings", async () => {
    expect((await as('owner', 'put', '/api/v1/tenant/role-permissions', { grid: { owner: { billing: false } } })).status).toBe(422);
    expect((await as('owner', 'put', '/api/v1/tenant/role-permissions', { grid: { vet: { manageTenant: true } } })).status).toBe(422);
    expect(saveOverrides).not.toHaveBeenCalled();
  });
});
