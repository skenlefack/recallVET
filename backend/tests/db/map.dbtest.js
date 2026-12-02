const request = require('supertest');
const app = require('../../server');
const { createTenant, db } = require('./fixtures');

afterAll(() => db.end());

let seq = 0;
const code = () => `MAP-${Date.now()}-${seq++}`;

describe('map points on a real database', () => {
  let ctx, located, farmId;

  beforeAll(async () => {
    ctx = await createTenant('Clinique carte');
    const [a] = await db.query(
      `INSERT INTO rv_party (tenant_id, client_code, party_type, display_name, city, geo_lat, geo_lng) VALUES (?, ?, 'individual', 'Client Douala', 'Douala', 4.0511000, 9.7679000)`,
      [ctx.tenantId, code()]);
    located = a.insertId;
    await db.query(`INSERT INTO rv_party (tenant_id, client_code, party_type, display_name) VALUES (?, ?, 'individual', 'Client sans GPS')`, [ctx.tenantId, code()]);
    await db.query(
      `INSERT INTO rv_party (tenant_id, client_code, party_type, display_name, geo_lat, geo_lng, status) VALUES (?, ?, 'individual', 'Client archivé', 3.8, 11.5, 'archived')`,
      [ctx.tenantId, code()]);
    const [f] = await db.query(
      `INSERT INTO rv_farm (tenant_id, owner_party_id, name, gps_lat, gps_lng) VALUES (?, ?, 'Ferme Bafoussam', 5.4777000, 10.4176000)`,
      [ctx.tenantId, located]);
    farmId = f.insertId;
  });

  it('returns only active, geolocated clients and farms, with numeric coordinates', async () => {
    const res = await ctx.auth(request(app).get('/api/v1/map/points'));
    expect(res.status).toBe(200);
    expect(res.body.data.parties.map(p => p.id)).toEqual([located]);
    expect(res.body.data.parties[0].lat).toBe(4.0511);
    expect(res.body.data.farms.map(f => f.id)).toEqual([farmId]);
    expect(res.body.data.farms[0]).toMatchObject({ lng: 10.4176, owner_name: 'Client Douala' });
    expect(res.body.truncated).toBe(false);
  });

  it('filters by layer and search text', async () => {
    const onlyFarms = await ctx.auth(request(app).get('/api/v1/map/points?layers=farms'));
    expect(onlyFarms.body.data.parties).toEqual([]);
    expect(onlyFarms.body.data.farms).toHaveLength(1);
    const searched = await ctx.auth(request(app).get('/api/v1/map/points?search=Bafoussam'));
    expect(searched.body.data.parties).toEqual([]);
    expect(searched.body.data.farms).toHaveLength(1);
  });

  it('sets, validates and clears a client location through the API', async () => {
    const created = await ctx.auth(request(app).post('/api/v1/clinic/parties'))
      .send({ party_type: 'individual', display_name: 'Client Yaoundé', geo_lat: '3.8480', geo_lng: '11.5021' });
    expect(created.status).toBe(201);
    const id = created.body.data.id;
    const bad = await ctx.auth(request(app).put(`/api/v1/clinic/parties/${id}`)).send({ geo_lat: 120 });
    expect(bad.status).toBe(422);
    // Updating another field keeps the location
    await ctx.auth(request(app).put(`/api/v1/clinic/parties/${id}`)).send({ city: 'Yaoundé' });
    let points = await ctx.auth(request(app).get('/api/v1/map/points?search=Yaound'));
    expect(points.body.data.parties.map(p => p.id)).toContain(id);
    const cleared = await ctx.auth(request(app).put(`/api/v1/clinic/parties/${id}`)).send({ geo_lat: null, geo_lng: null });
    expect(cleared.status).toBe(200);
    points = await ctx.auth(request(app).get('/api/v1/map/points?search=Yaound'));
    expect(points.body.data.parties.map(p => p.id)).not.toContain(id);
  });

  it('never shows another clinic’s points', async () => {
    const other = await createTenant('Autre clinique carte');
    const res = await other.auth(request(app).get('/api/v1/map/points'));
    expect(res.body.data).toEqual({ parties: [], farms: [] });
  });
});
