const request = require('supertest');
const app = require('../../server');
const { createTenant, db } = require('./fixtures');

afterAll(() => db.end());

describe('multi-clinic analytics', () => {
  let ctx, north, south, northSite;

  beforeAll(async () => {
    ctx = await createTenant('Groupe');
    const t = ctx.tenantId;
    const [n] = await db.query(`INSERT INTO rv_structure (tenant_id, name, type) VALUES (?, 'Nord', 'clinic')`, [t]);
    const [s] = await db.query(`INSERT INTO rv_structure (tenant_id, name, type) VALUES (?, 'Sud', 'clinic')`, [t]);
    north = n.insertId; south = s.insertId;
    const [ns] = await db.query(`INSERT INTO rv_site (structure_id, name) VALUES (?, 'Nord centre')`, [north]);
    northSite = ns.insertId;

    const [p] = await db.query(`INSERT INTO rv_party (tenant_id, client_code, party_type, display_name) VALUES (?, ?, 'individual', 'Client groupe')`, [t, `GR-${t}`]);
    const [[species]] = await db.query('SELECT id FROM rv_species LIMIT 1');
    const [a] = await db.query(`INSERT INTO rv_animal (tenant_id, owner_party_id, species_id, name, animal_code) VALUES (?, ?, ?, 'Rex', ?)`, [t, p.insertId, species.id, `GR-${t}`]);
    const today = new Date().toISOString().slice(0, 10);

    // One appointment and one paid invoice at the north site, one appointment and a draft invoice without a site
    await db.query(`INSERT INTO rv_appointment (tenant_id, site_id, animal_id, party_id, vet_user_id, scheduled_date, status) VALUES (?, ?, ?, ?, ?, ?, 'completed')`,
      [t, northSite, a.insertId, p.insertId, ctx.userId, today]);
    await db.query(`INSERT INTO rv_appointment (tenant_id, animal_id, party_id, vet_user_id, scheduled_date) VALUES (?, ?, ?, ?, ?)`,
      [t, a.insertId, p.insertId, ctx.userId, today]);
    await db.query(`INSERT INTO rv_invoice (tenant_id, site_id, party_id, invoice_number, invoice_date, total_amount, status) VALUES (?, ?, ?, 'F-1', ?, 12000, 'paid')`,
      [t, northSite, p.insertId, today]);
    await db.query(`INSERT INTO rv_invoice (tenant_id, party_id, invoice_number, invoice_date, total_amount, status) VALUES (?, ?, 'F-2', ?, 99999, 'draft')`,
      [t, p.insertId, today]);
    const [e] = await db.query(`INSERT INTO rv_encounter (tenant_id, site_id, animal_id, party_id, vet_user_id, encounter_date) VALUES (?, ?, ?, ?, ?, NOW())`,
      [t, northSite, a.insertId, p.insertId, ctx.userId]);
    await db.query(`INSERT INTO rv_vaccination_event (tenant_id, encounter_id, animal_id, product_name, vaccination_date) VALUES (?, ?, ?, 'Rage', NOW())`,
      [t, e.insertId, a.insertId]);

    // A product stocked at the north site below its reorder level
    const [pr] = await db.query(`INSERT INTO rv_product (tenant_id, name, unit_price, reorder_level) VALUES (?, 'Vermifuge', 100, 10)`, [t]);
    const [loc] = await db.query(`INSERT INTO rv_stock_location (tenant_id, site_id, name) VALUES (?, ?, 'Réserve')`, [t, northSite]);
    await db.query(`INSERT INTO rv_stock_lot (tenant_id, product_id, location_id, quantity_on_hand) VALUES (?, ?, ?, 3)`, [t, pr.insertId, loc.insertId]);
    const [sale] = await db.query(`INSERT INTO rv_retail_sale (tenant_id, site_id, sale_number, sale_date, total_amount) VALUES (?, ?, 'V-1', NOW(), 200)`, [t, northSite]);
    await db.query(`INSERT INTO rv_retail_sale_line (sale_id, product_id, quantity, unit_price, line_total) VALUES (?, ?, 2, 100, 200)`, [sale.insertId, pr.insertId]);
  });

  const get = (url) => ctx.auth(request(app).get(url));

  it('summarizes each structure through its sites, with tenant-wide totals', async () => {
    const res = await get('/api/v1/analytics/multi-clinic-summary');
    expect(res.status).toBe(200);
    const d = res.body.data;
    expect(d.structures.map(s => s.name)).toEqual(['Nord', 'Sud']);
    expect(d.structures[0].site_count).toBe(1);
    expect(d.totals).toEqual({ appointments: 2, revenue: 12000, activeAnimals: 1, stockAlerts: 1 });
    const forNorth = (rows) => rows.find(r => r.structure_id === north);
    expect(Number(forNorth(d.appointments).total)).toBe(1);
    expect(Number(forNorth(d.appointments).completed)).toBe(1);
    expect(Number(forNorth(d.revenue).revenue)).toBe(12000);
    expect(forNorth(d.animals).count).toBe(1);
    expect(forNorth(d.stockAlerts).alert_count).toBe(1);
    expect(d.appointments.find(r => r.structure_id === south)).toBeUndefined();
  });

  it('filters every dashboard query by structure', async () => {
    for (const path of ['revenue', 'encounters-by-vet', 'appointments-stats', 'top-products', 'vaccination-stats', 'stock-alerts']) {
      const n = await get(`/api/v1/analytics/${path}?structure_id=${north}`);
      expect([path, n.status]).toEqual([path, 200]);
    }
    const rev = (id) => get(`/api/v1/analytics/revenue?structure_id=${id}`).then(r => r.body.data);
    expect(Number((await rev(north))[0].total_revenue)).toBe(12000);
    expect(await rev(south)).toEqual([]);
    const vets = await get(`/api/v1/analytics/encounters-by-vet?structure_id=${north}`);
    expect(vets.body.data).toEqual([{ vet_name: 'Test Groupe', count: 1 }]);
    const top = (id) => get(`/api/v1/analytics/top-products?structure_id=${id}`).then(r => r.body.data);
    expect((await top(north)).map(p => [p.product_name, Number(p.total_revenue)])).toEqual([['Vermifuge', 200]]);
    expect(await top(south)).toEqual([]);
    const vacc = (id) => get(`/api/v1/analytics/vaccination-stats?structure_id=${id}`).then(r => r.body.data.length);
    expect([await vacc(north), await vacc(south)]).toEqual([1, 0]);
    const stock = (id) => get(`/api/v1/analytics/stock-alerts?structure_id=${id}`).then(r => r.body.data.below_reorder.length);
    expect([await stock(north), await stock(south)]).toEqual([1, 0]);
  });
});

describe('subscription details', () => {
  it('include the plan currency', async () => {
    const ctx = await createTenant('Abonnement');
    const own = await ctx.auth(request(app).get('/api/account/subscription'));
    expect(own.body.data).toMatchObject({ plan_code: 'enterprise', currency: 'XAF', max_users: -1 });
  });
});
