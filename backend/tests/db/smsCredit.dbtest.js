const dns = require('dns').promises;
const { createTenant, db } = require('./fixtures');
const store = require('../../services/integrations/integrationStore');
const emailService = require('../../services/emailService');
const { sendSMS } = require('../../services/smsService');

const json = (status, body) => ({ status, text: async () => JSON.stringify(body), headers: new Map([['content-type', 'application/json']]) });
const accepted = (remainingCredit) => json(200, {
  requestId: 'r', status: 'ACCEPTED', remainingCredit,
  results: [{ phoneNumber: '+237655316232', status: 'ACCEPTED', messageId: 'm' }]
});

let ctx, integrationId;

beforeAll(async () => {
  ctx = await createTenant('Crédit SMS');
  const [ins] = await db.query(
    `INSERT INTO rv_integration (tenant_id, category, provider, name, environment, is_active, is_default, settings, secrets, webhook_token)
     VALUES (?, 'sms', 'mboasms', 'MboaSMS clinique', 'live', 1, 1, ?, ?, ?)`,
    [ctx.tenantId, JSON.stringify({ sender_id: 'CLINIQUE', low_credit_threshold: 50 }), store.encryptSecrets({ api_key: 'mboa_k' }), store.newWebhookToken()]);
  integrationId = ins.insertId;
  store.invalidateCache();
});

afterAll(async () => {
  await db.query('DELETE FROM rv_integration WHERE id = ?', [integrationId]);
  await db.end();
});

beforeEach(() => {
  jest.spyOn(dns, 'lookup').mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
  jest.spyOn(emailService, 'sendEmail').mockResolvedValue(true);
  global.fetch = jest.fn();
});
afterEach(() => jest.restoreAllMocks());

const send = () => sendSMS({ to: '655316232', message: 'Rappel', tenantId: ctx.tenantId });
const row = async () => (await db.query('SELECT balance, balance_at, low_balance_alerted_at, updated_at FROM rv_integration WHERE id = ?', [integrationId]))[0][0];

describe('SMS credit tracking', () => {
  it('keeps the credit reported by each send, without touching the connector version', async () => {
    const before = await row();
    global.fetch.mockResolvedValueOnce(accepted(320));
    expect(await send()).toMatchObject({ sent: true });
    const after = await row();
    expect(Number(after.balance)).toBe(320);
    expect(after.balance_at).not.toBeNull();
    expect(after.low_balance_alerted_at).toBeNull();
    expect(after.updated_at).toEqual(before.updated_at);
    expect(emailService.sendEmail).not.toHaveBeenCalled();
  });

  it('alerts the clinic owner once below the threshold, again only after a top-up', async () => {
    global.fetch
      .mockResolvedValueOnce(accepted(49))
      .mockResolvedValueOnce(accepted(48))
      .mockResolvedValueOnce(accepted(500))
      .mockResolvedValueOnce(json(402, { message: 'Crédits insuffisants' }));

    await send();
    await send();
    expect(emailService.sendEmail).toHaveBeenCalledTimes(1);
    expect(emailService.sendEmail.mock.calls[0][0]).toMatchObject({ to: ctx.email, subject: expect.stringContaining('Crédit SMS bas : 49') });

    await send(); // topped up: alert re-armed
    expect((await row()).low_balance_alerted_at).toBeNull();

    expect(await send()).toMatchObject({ sent: false, reason: 'Crédits insuffisants' });
    expect(Number((await row()).balance)).toBe(0);
    expect(emailService.sendEmail).toHaveBeenCalledTimes(2);
    expect(emailService.sendEmail.mock.calls[1][0].subject).toContain('Crédit SMS épuisé');
  });

  it('shows the credit in the integrations list', async () => {
    const [[r]] = await db.query('SELECT * FROM rv_integration WHERE id = ?', [integrationId]);
    expect(store.toPublic(r)).toMatchObject({ balance: 0, low_balance: true });
  });
});
