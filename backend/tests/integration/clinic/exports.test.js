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
  db.query.mockReset();
});

const tenantRow = [[{ name: 'Clinique Test', default_currency: 'XAF', tax_id: 'M012', tax_id_label: 'NIU' }]];
const animal = { animal_name: 'Rex', animal_code: 'A-1', species_name: 'Chien', owner_name: 'Paul', owner_phone: '699' };

async function pdf(url, ...queries) {
  mockAuthChain();
  db.query.mockResolvedValueOnce(tenantRow);
  for (const q of queries) db.query.mockResolvedValueOnce(q);
  const res = await request(app).get(url).set('Authorization', 'Bearer ' + token)
    .buffer(true).parse((r, cb) => { const c = []; r.on('data', d => c.push(d)); r.on('end', () => cb(null, Buffer.concat(c))); });
  return res;
}

describe('PDF reports', () => {
  it('consultation report', async () => {
    const res = await pdf('/api/v1/clinic/exports/encounters/1/pdf', [[{ id: 1, ...animal, encounter_date: '2026-12-01', visit_reason: 'Toux',
      temperature_c: 39.1, procedures_performed: '["Examen"]', lab_tests_requested: null, signed_at: null }]]);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.body.slice(0, 4).toString()).toBe('%PDF');
  });

  it('lab results, with the results table', async () => {
    const res = await pdf('/api/v1/clinic/exports/lab/2/pdf', [[{ id: 2, ...animal, test_name: 'NFS', test_type: 'Hématologie' }]],
      [[{ parameter_name: 'Hématocrite', result_value: '52', unit: '%', reference_range: '37-55', is_abnormal: 0 }]]);
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toContain('analyses-2.pdf');
  });

  it('hospitalisation report with daily notes', async () => {
    const res = await pdf('/api/v1/clinic/exports/hospitalizations/3/pdf', [[{ id: 3, ...animal, status: 'admitted', reason: 'Gastro',
      admission_date: '2026-12-01T08:00:00Z', daily_notes: '[{"date":"2026-12-02T08:00:00Z","text":"Mange"}]' }]]);
    expect(res.status).toBe(200);
  });

  it('surgery report', async () => {
    const res = await pdf('/api/v1/clinic/exports/surgeries/4/pdf', [[{ id: 4, ...animal, procedure_name: 'Castration', status: 'completed' }]]);
    expect(res.status).toBe(200);
  });

  it('purchase order', async () => {
    const res = await pdf('/api/v1/clinic/exports/purchase-orders/5/pdf', [[{ id: 5, po_number: 'PO-0001', order_date: '2026-12-01', supplier_name: 'Labo' }]],
      [[{ sku: 'AMX', product_name: 'Amoxicilline', quantity_ordered: '10.00', unit_cost: '1500.00', unit: 'box' }]]);
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toContain('bon-de-commande-PO-0001.pdf');
  });

  it('404 for a record of another clinic', async () => {
    const res = await pdf('/api/v1/clinic/exports/surgeries/9/pdf', [[]]);
    expect(res.status).toBe(404);
  });

  it('vaccination certificate reads the breed name in the right column', async () => {
    const res = await pdf('/api/v1/clinic/exports/vaccinations/6/certificate', [[{ id: 6, ...animal, product_name: 'Rabigen' }]]);
    expect(res.status).toBe(200);
    expect(db.query.mock.calls[4][0]).not.toContain('b.name as breed_name');
  });
});
