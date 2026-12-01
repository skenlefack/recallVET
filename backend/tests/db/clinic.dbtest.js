const request = require('supertest');
const app = require('../../server');
const { createTenant, db } = require('./fixtures');

afterAll(() => db.end());

describe('clinic flow on a real database', () => {
  let ctx, partyId, animalId, speciesId;

  beforeAll(async () => {
    ctx = await createTenant('Clinique A');
    const [[sp]] = await db.query('SELECT id FROM rv_species ORDER BY id LIMIT 1');
    speciesId = sp.id;
  });

  it('creates a client and an animal, and reads them back', async () => {
    const party = await ctx.auth(request(app).post('/api/v1/clinic/parties'))
      .send({ party_type: 'individual', display_name: 'Jean Mbarga', first_name: 'Jean', last_name: 'Mbarga', phone_primary: '+237690000001', preferred_channel: 'sms' });
    expect(party.status).toBe(201);
    partyId = party.body.data.id;
    expect(party.body.data.client_code).toMatch(/^CLI-CM-\d{5}$/);

    const animal = await ctx.auth(request(app).post('/api/v1/clinic/animals'))
      .send({ owner_party_id: partyId, species_id: speciesId, name: 'Rex', sex: 'M', date_of_birth: '2022-05-01', weight_kg: '12.5' });
    expect(animal.status).toBe(201);
    animalId = animal.body.data.id;

    const file = await ctx.auth(request(app).get(`/api/v1/clinic/parties/${partyId}`));
    expect(file.status).toBe(200);
    expect(file.body.data.animals.map(a => a.id)).toContain(animalId);
  });

  it('rejects enum values the database cannot store', async () => {
    const res = await ctx.auth(request(app).post('/api/v1/clinic/animals'))
      .send({ owner_party_id: partyId, species_id: speciesId, sex: 'male' });
    expect(res.status).toBe(422);
  });

  it('books, filters and transitions appointments', async () => {
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const created = await ctx.auth(request(app).post('/api/v1/clinic/appointments'))
      .send({ animal_id: animalId, party_id: partyId, vet_user_id: ctx.userId, scheduled_date: tomorrow, start_time: '09:30', reason: 'Vaccin' });
    expect(created.status).toBe(201);
    const id = created.body.data.id;

    const bad = await ctx.auth(request(app).post('/api/v1/clinic/appointments'))
      .send({ animal_id: animalId, party_id: partyId, vet_user_id: ctx.userId, scheduled_date: tomorrow, booking_channel: 'mobile_app' });
    expect(bad.status).toBe(422);

    const list = await ctx.auth(request(app).get(`/api/v1/clinic/appointments?animal_id=${animalId}&date_from=${tomorrow}&status=scheduled,confirmed&order=asc`));
    expect(list.status).toBe(200);
    expect(list.body.data.map(a => a.id)).toEqual([id]);

    expect((await ctx.auth(request(app).post(`/api/v1/clinic/appointments/${id}/check-in`))).status).toBe(200);
    expect((await ctx.auth(request(app).post(`/api/v1/clinic/appointments/${id}/check-in`))).status).toBe(400);
    expect((await ctx.auth(request(app).post(`/api/v1/clinic/appointments/${id}/cancel`))).status).toBe(200);
    expect((await ctx.auth(request(app).post(`/api/v1/clinic/appointments/${id}/cancel`))).status).toBe(400);
  });

  it('records a vaccination with its next due date', async () => {
    const res = await ctx.auth(request(app).post('/api/v1/clinic/vaccinations'))
      .send({ animal_id: animalId, product_name: 'Rage', vaccination_date: '2026-01-10', next_due_date: '2027-01-10', route: 'SC' });
    expect(res.status).toBe(201);
    const list = await ctx.auth(request(app).get(`/api/v1/clinic/vaccinations?animal_id=${animalId}`));
    expect(list.body.data[0].product_name).toBe('Rage');
  });

  it('isolates tenants: another clinic cannot see this data', async () => {
    const other = await createTenant('Clinique B');
    expect((await other.auth(request(app).get(`/api/v1/clinic/parties/${partyId}`))).status).toBe(404);
    expect((await other.auth(request(app).get(`/api/v1/clinic/animals/${animalId}`))).status).toBe(404);
    const list = await other.auth(request(app).get('/api/v1/clinic/parties'));
    expect(list.body.data).toEqual([]);
    // A user cannot select a tenant they do not belong to
    const forged = await request(app).get('/api/v1/clinic/parties')
      .set('Authorization', `Bearer ${other.token}`).set('X-Tenant-Id', String(ctx.tenantId));
    expect(forged.status).toBe(403);
  });
});
