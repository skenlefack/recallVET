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

function mockAuthChain(role = 'owner') {
  db.query.mockResolvedValueOnce([[testUser]]); // auth
  db.query.mockResolvedValueOnce([[{
    id: 1, tenant_id: 1, structure_id: 1, site_id: 1, role,
    tenant_name: 'Test Clinic', tenant_slug: 'test', default_currency: 'XAF', default_language: 'fr',
    structure_name: 'Test', structure_type: 'mixed', site_name: 'Main'
  }]]); // tenant
  db.query.mockResolvedValueOnce([[{
    id: 1, status: 'trialing', plan_id: 1, trial_ends_at: '2099-12-31',
    plan_code: 'professional', plan_name: 'Professional', features: '{}'
  }]]); // subscription
}

beforeEach(() => {
  jest.clearAllMocks();
  db.query.mockReset();
  db._conn.query.mockReset();
  db.getConnection.mockResolvedValue(db._conn);
});

describe('POST /api/v1/clinic/bulk/parties', () => {
  it('imports rows from a semicolon CSV with BOM and reports invalid rows', async () => {
    mockAuthChain();
    db.query.mockResolvedValueOnce([[{ cnt: 4 }]]); // existing party count
    db._conn.query.mockResolvedValue([{ insertId: 10 }]);

    const csv = '﻿display_name;party_type;phone_primary;email;city;country_code\n'
      + '"Dupont; Jean";individual;+237600000000;jean@example.com;Douala;CM\n'
      + ';organization;;;;\n';

    const res = await request(app)
      .post('/api/v1/clinic/bulk/parties')
      .set('Authorization', 'Bearer ' + token)
      .attach('file', Buffer.from(csv, 'utf-8'), 'clients.csv');

    expect(res.status).toBe(200);
    expect(res.body.data.imported).toBe(1);
    expect(res.body.data.skipped).toBe(1);
    expect(res.body.data.errors[0].row).toBe(3);

    const [sql, params] = db._conn.query.mock.calls[0];
    expect(sql).toMatch(/client_code/);
    expect(params[1]).toBe('CLI-CM-00005');
    expect(params[2]).toBe('Dupont; Jean');
  });

  it('rejects users without the bulkImport role', async () => {
    mockAuthChain('assistant');
    const res = await request(app)
      .post('/api/v1/clinic/bulk/parties')
      .set('Authorization', 'Bearer ' + token)
      .attach('file', Buffer.from('display_name\nA\n'), 'clients.csv');
    expect(res.status).toBe(403);
  });
});

describe('POST /api/v1/clinic/bulk/animals', () => {
  it('maps sex values to the DB enum and requires owner/species', async () => {
    mockAuthChain();
    db.query.mockResolvedValueOnce([[{ id: 1, code: 'DOG' }]]); // species
    db.query.mockResolvedValueOnce([[]]); // breeds
    db.query.mockResolvedValueOnce([[{ id: 7, client_code: 'CLI-CM-00001' }]]); // parties
    db.query.mockResolvedValueOnce([[{ cnt: 0 }]]); // animal count
    db._conn.query.mockResolvedValue([{ insertId: 1 }]);

    const csv = 'name,species_code,breed_name,sex,date_of_birth,microchip_number,owner_code\n'
      + 'Rex,dog,,male,2020-01-01,,CLI-CM-00001\n'
      + 'Mimi,dog,,F,,,\n';

    const res = await request(app)
      .post('/api/v1/clinic/bulk/animals')
      .set('Authorization', 'Bearer ' + token)
      .attach('file', Buffer.from(csv), 'animaux.csv');

    expect(res.status).toBe(200);
    expect(res.body.data.imported).toBe(1);
    expect(res.body.data.skipped).toBe(1);
    const params = db._conn.query.mock.calls[0][1];
    expect(params[2]).toBe(7); // owner_party_id
    expect(params[6]).toBe('M'); // sex
  });
});
