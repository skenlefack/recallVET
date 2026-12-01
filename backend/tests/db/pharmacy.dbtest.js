const request = require('supertest');
const app = require('../../server');
const { createTenant, db } = require('./fixtures');

afterAll(() => db.end());

describe('stock checks on a real database', () => {
  let ctx, productId, lotId;

  beforeAll(async () => {
    ctx = await createTenant('Pharmacie');
    const [p] = await db.query('INSERT INTO rv_product (tenant_id, name) VALUES (?, ?)', [ctx.tenantId, 'Amoxicilline']);
    const [l] = await db.query('INSERT INTO rv_stock_location (tenant_id, name) VALUES (?, ?)', [ctx.tenantId, 'Magasin']);
    const [lot] = await db.query(
      'INSERT INTO rv_stock_lot (tenant_id, product_id, location_id, quantity_on_hand) VALUES (?, ?, ?, 10)',
      [ctx.tenantId, p.insertId, l.insertId]);
    productId = p.insertId;
    lotId = lot.insertId;
  });

  const lotQty = async () => Number((await db.query('SELECT quantity_on_hand FROM rv_stock_lot WHERE id = ?', [lotId]))[0][0].quantity_on_hand);

  // quantity_on_hand is DECIMAL (a string in JS): "10.00" < "5" is true as strings
  it('allows taking 5 units out of a lot of 10 (numeric, not string, comparison)', async () => {
    const res = await ctx.auth(request(app).post('/api/v1/pharmacy/stock/movements'))
      .send({ movement_type: 'adjustment_out', product_id: productId, lot_id: lotId, quantity: '5', reason: 'Casse' });
    expect(res.status).toBe(201);
    expect(await lotQty()).toBe(5);
  });

  it('refuses taking more than what is on hand', async () => {
    const res = await ctx.auth(request(app).post('/api/v1/pharmacy/stock/movements'))
      .send({ movement_type: 'adjustment_out', product_id: productId, lot_id: lotId, quantity: 6 });
    expect(res.status).toBe(400);
    expect(await lotQty()).toBe(5);
  });
});
