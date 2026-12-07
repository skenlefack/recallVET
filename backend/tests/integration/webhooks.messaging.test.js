jest.mock('../../config/db', () => {
  const mockConn = { query: jest.fn(), beginTransaction: jest.fn(), commit: jest.fn(), rollback: jest.fn(), release: jest.fn() };
  return { query: jest.fn(), getConnection: jest.fn().mockResolvedValue(mockConn), _conn: mockConn };
});
jest.mock('../../services/reminderService', () => ({
  handleReply: jest.fn().mockResolvedValue({ matched: true, action: 'confirmed', reminderId: 7 }),
  handleWhatsAppStatus: jest.fn().mockResolvedValue('fallback_sent'),
  runVaccinationReminders: jest.fn(),
  runAppointmentReminders: jest.fn()
}));

const crypto = require('crypto');
const request = require('supertest');
const app = require('../../server');
const { handleReply, handleWhatsAppStatus } = require('../../services/reminderService');

const signed = (body) => 'sha256=' + crypto.createHmac('sha256', 'wa-secret').update(body).digest('hex');

describe('Messaging webhooks', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.SMS_WEBHOOK_SECRET = 'sms-secret';
    process.env.WHATSAPP_APP_SECRET = 'wa-secret';
  });

  it('rejects SMS callbacks without the shared token', async () => {
    const res = await request(app).post('/api/webhooks/messaging/sms').type('form').send({ from: '+237690123456', text: 'OUI' });
    expect(res.status).toBe(403);
    expect(handleReply).not.toHaveBeenCalled();
  });

  it('handles an Africa\'s Talking reply', async () => {
    const res = await request(app)
      .post('/api/webhooks/messaging/sms?token=sms-secret')
      .type('form')
      .send({ from: '+237690123456', text: 'OUI', to: '12345' });
    expect(res.status).toBe(200);
    expect(handleReply).toHaveBeenCalledWith('+237690123456', 'OUI');
  });

  it('answers Twilio with TwiML', async () => {
    const res = await request(app)
      .post('/api/webhooks/messaging/sms?token=sms-secret')
      .type('form')
      .send({ From: '+237690123456', Body: 'oui' });
    expect(res.status).toBe(200);
    expect(res.text).toContain('<Response>');
    expect(handleReply).toHaveBeenCalledWith('+237690123456', 'oui');
  });

  it('rejects unsigned WhatsApp events and accepts signed ones', async () => {
    const body = JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ from: '237690123456', text: { body: 'OUI' } }] } }] }] });

    const unsigned = await request(app).post('/api/webhooks/messaging/whatsapp').set('Content-Type', 'application/json').send(body);
    expect(unsigned.status).toBe(403);

    const signature = 'sha256=' + crypto.createHmac('sha256', 'wa-secret').update(body).digest('hex');
    const signed = await request(app)
      .post('/api/webhooks/messaging/whatsapp')
      .set('Content-Type', 'application/json')
      .set('X-Hub-Signature-256', signature)
      .send(body);
    expect(signed.status).toBe(200);
    await new Promise(r => setImmediate(r));
    expect(handleReply).toHaveBeenCalledWith('+237690123456', 'OUI');
  });

  it('passes WhatsApp delivery statuses to the reminder service', async () => {
    const status = { id: 'wamid.1', status: 'failed', recipient_id: '237690123456', errors: [{ code: 131026, title: 'Message undeliverable' }] };
    const body = JSON.stringify({ entry: [{ changes: [{ value: { statuses: [status] } }] }] });
    const res = await request(app)
      .post('/api/webhooks/messaging/whatsapp')
      .set('Content-Type', 'application/json')
      .set('X-Hub-Signature-256', signed(body))
      .send(body);
    expect(res.status).toBe(200);
    await new Promise(r => setImmediate(r));
    expect(handleWhatsAppStatus).toHaveBeenCalledWith(status);
    expect(handleReply).not.toHaveBeenCalled();
  });
});
