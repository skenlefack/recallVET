const request = require('supertest');
const crypto = require('crypto');
const app = require('../../server');
const { createTenant, db } = require('./fixtures');
const { generateTestToken } = require('../helpers');

afterAll(() => db.end());

describe('superadmin lists search the whole table', () => {
  let token, uid;

  beforeAll(async () => {
    uid = crypto.randomBytes(4).toString('hex');
    const [u] = await db.query(
      `INSERT INTO rv_users (email, password_hash, first_name, last_name, role, status) VALUES (?, 'x', 'Super', 'Admin', 'superadmin', 'active')`,
      [`sa-${uid}@test.local`]);
    token = generateTestToken({ id: u.insertId, email: `sa-${uid}@test.local`, role: 'superadmin' });
    // More rows than one page, the match is the oldest one
    await db.query(`INSERT INTO rv_contact_message (name, email, subject, message, created_at) VALUES (?, 'old@test.local', 'Question', 'x', '2020-01-01')`, [`Needle ${uid}`]);
    for (let i = 0; i < 3; i++) {
      await db.query(`INSERT INTO rv_contact_message (name, email, subject, message) VALUES (?, 'new@test.local', 'Autre', 'x')`, [`Other ${uid} ${i}`]);
    }
    await createTenant(`Recherche ${uid}`);
  });

  const get = (url) => request(app).get(url).set('Authorization', `Bearer ${token}`);

  it('finds a contact message that is not on the first page', async () => {
    const res = await get(`/api/admin/contacts?page=1&limit=2&search=Needle ${uid}`);
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.data[0].name).toBe(`Needle ${uid}`);
  });

  it('paginates with a total', async () => {
    const res = await get(`/api/admin/contacts?page=2&limit=2&search=${uid}`);
    expect(res.body.total).toBe(4);
    expect(res.body.data).toHaveLength(2);
  });

  it('searches tenants, users, subscriptions and demo requests', async () => {
    const tenants = await get(`/api/admin/tenants?search=Recherche ${uid}`);
    expect(tenants.body.total).toBe(1);
    const users = await get(`/api/admin/users?search=sa-${uid}`);
    expect(users.body.data.map(u => u.email)).toEqual([`sa-${uid}@test.local`]);
    const subs = await get(`/api/admin/subscriptions?search=Recherche ${uid}`);
    expect(subs.body.total).toBe(1);
    const demos = await get(`/api/admin/demo-requests?search=nobody-${uid}`);
    expect(demos.body).toMatchObject({ total: 0, data: [] });
  });
});

describe('product list and appointment scheduling', () => {
  let ctx, categoryId;

  beforeAll(async () => {
    ctx = await createTenant('Clinique listes');
    const [c] = await db.query(`INSERT INTO rv_product_category (tenant_id, name_fr, name_en) VALUES (?, 'Vaccins', 'Vaccines')`, [ctx.tenantId]);
    categoryId = c.insertId;
    await db.query(`INSERT INTO rv_product (tenant_id, category_id, name, unit_price) VALUES (?, ?, 'Vaccin rage', 5000)`, [ctx.tenantId, categoryId]);
    await db.query(`INSERT INTO rv_product (tenant_id, name, unit_price) VALUES (?, 'Seringue', 100)`, [ctx.tenantId]);
  });

  it('filters products by category_id, category name in the user language', async () => {
    const res = await ctx.auth(request(app).get(`/api/v1/pharmacy/products?category_id=${categoryId}`));
    expect(res.status).toBe(200);
    expect(res.body.data.map(p => p.name)).toEqual(['Vaccin rage']);
    expect(res.body.data[0].category_name).toBe('Vaccins');
    const en = await ctx.auth(request(app).get(`/api/v1/pharmacy/products?category_id=${categoryId}`).set('Accept-Language', 'en'));
    expect(en.body.data[0].category_name).toBe('Vaccines');
  });

  it('keeps the time when an appointment is moved in the calendar', async () => {
    const [p] = await db.query(`INSERT INTO rv_party (tenant_id, client_code, party_type, display_name) VALUES (?, ?, 'individual', 'Client agenda')`,
      [ctx.tenantId, `CAL-${Date.now()}`]);
    const [[species]] = await db.query('SELECT id FROM rv_species LIMIT 1');
    const [a] = await db.query(`INSERT INTO rv_animal (tenant_id, owner_party_id, species_id, name, animal_code) VALUES (?, ?, ?, 'Rex', ?)`,
      [ctx.tenantId, p.insertId, species.id, `A-${Date.now()}`]);
    const [ap] = await db.query(
      `INSERT INTO rv_appointment (tenant_id, animal_id, party_id, vet_user_id, scheduled_date, start_time, end_time) VALUES (?, ?, ?, ?, '2026-12-01', '09:00:00', '09:30:00')`,
      [ctx.tenantId, a.insertId, p.insertId, ctx.userId]);

    const res = await ctx.auth(request(app).put(`/api/v1/clinic/appointments/${ap.insertId}`)
      .send({ scheduled_date: '2026-12-03', start_time: '14:15:00', end_time: '14:45:00' }));
    expect(res.status).toBe(200);
    const [[row]] = await db.query(`SELECT DATE_FORMAT(scheduled_date, '%Y-%m-%d') d, start_time, end_time FROM rv_appointment WHERE id = ?`, [ap.insertId]);
    expect(row).toEqual({ d: '2026-12-03', start_time: '14:15:00', end_time: '14:45:00' });

    const bad = await ctx.auth(request(app).put(`/api/v1/clinic/appointments/${ap.insertId}`).send({ start_time: '2pm' }));
    expect(bad.status).toBe(422);

    const list = await ctx.auth(request(app).get(`/api/v1/clinic/appointments?date_from=2026-12-01&date_to=2026-12-31&vet_user_id=${ctx.userId}&limit=500`));
    expect(list.body.data.map(r => r.id)).toEqual([ap.insertId]);
    expect(list.body.pagination.limit).toBe(500);
  });
});

describe('reference names follow the user language', () => {
  let ctx;
  beforeAll(async () => { ctx = await createTenant('Clinique langues'); });

  const species = (lang) => ctx.auth(request(app).get('/api/v1/reference/species').set('Accept-Language', lang));

  it('returns name in the requested language with fallbacks', async () => {
    const fr = await species('fr');
    expect(fr.body.data.find(s => s.code === 'CAN').name).toBe('Chien');
    const ar = await species('ar');
    expect(ar.body.data.find(s => s.code === 'CAN').name).toBe('كلب');
    const sw = await species('sw');
    expect(sw.body.data.find(s => s.code === 'CAN').name).toBe('Mbwa');
    // a clinic's own species with only French and English names falls back to English
    await ctx.auth(request(app).post('/api/v1/reference/species').send({ code: `Z${Date.now() % 100000}`, name_fr: 'Hérisson', name_en: 'Hedgehog', category: 'exotic' }));
    const pt = await species('pt');
    expect(pt.body.data.find(s => s.name_fr === 'Hérisson').name).toBe('Hedgehog');
  });

  it('localizes joined names in lists', async () => {
    const [p] = await db.query(`INSERT INTO rv_party (tenant_id, client_code, party_type, display_name) VALUES (?, ?, 'individual', 'Client langue')`,
      [ctx.tenantId, `LG-${Date.now()}`]);
    const [[cat]] = await db.query("SELECT id FROM rv_species WHERE code = 'FEL' AND tenant_id IS NULL");
    await db.query(`INSERT INTO rv_animal (tenant_id, owner_party_id, species_id, name, animal_code) VALUES (?, ?, ?, 'Minou', ?)`,
      [ctx.tenantId, p.insertId, cat.id, `LG-${Date.now()}`]);
    const res = await ctx.auth(request(app).get('/api/v1/clinic/animals').set('Accept-Language', 'es'));
    expect(res.body.data.find(a => a.name === 'Minou').species_name).toBe('Gato');
  });
});
