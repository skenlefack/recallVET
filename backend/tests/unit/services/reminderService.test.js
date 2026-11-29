jest.mock('../../../config/db', () => ({ query: jest.fn() }));
jest.mock('../../../services/messagingService', () => ({ sendMessage: jest.fn() }));
jest.mock('../../../services/notificationService', () => ({ createNotification: jest.fn().mockResolvedValue(1) }));

const db = require('../../../config/db');
const { sendMessage } = require('../../../services/messagingService');
const { createNotification } = require('../../../services/notificationService');
const { pickChannel, sendReminder, handleReply } = require('../../../services/reminderService');

const party = { id: 3, phone_primary: '690 12 34 56', whatsapp_number: null, email: 'owner@example.com', preferred_channel: null };

describe('reminderService', () => {
  const env = { ...process.env };

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.SMS_PROVIDER = 'africas_talking';
    process.env.SMS_API_KEY = 'key';
    process.env.SMS_API_SECRET = 'user';
  });

  afterAll(() => { process.env = env; });

  describe('pickChannel', () => {
    it('uses SMS with a normalized number when SMS is configured', () => {
      expect(pickChannel(party)).toEqual({ channel: 'sms', recipient: '+237690123456' });
    });

    it('falls back to email when SMS is not configured', () => {
      delete process.env.SMS_PROVIDER;
      expect(pickChannel(party)).toEqual({ channel: 'email', recipient: 'owner@example.com' });
    });

    it('ignores WhatsApp without an approved template', () => {
      process.env.WHATSAPP_API_URL = 'https://graph.facebook.com/v20.0';
      process.env.WHATSAPP_API_TOKEN = 't';
      process.env.WHATSAPP_PHONE_NUMBER_ID = '1';
      expect(pickChannel({ ...party, preferred_channel: 'whatsapp' }).channel).toBe('sms');
      expect(pickChannel({ ...party, preferred_channel: 'whatsapp' }, { whatsappTemplate: { name: 'vaccine' } }).channel).toBe('whatsapp');
    });

    it('returns no channel when the client has no contact', () => {
      expect(pickChannel({ id: 1 })).toEqual({ channel: null, recipient: null });
    });
  });

  describe('sendReminder', () => {
    const args = { tenantId: 1, type: 'vaccination', referenceId: 10, stage: 'D-7', party, animalId: 5, message: 'Rappel' };

    it('claims the stage, sends, and records the provider id', async () => {
      db.query
        .mockResolvedValueOnce([{ affectedRows: 1, insertId: 99 }]) // INSERT IGNORE claim
        .mockResolvedValueOnce([{ affectedRows: 1 }]);              // UPDATE status
      sendMessage.mockResolvedValue({ sent: true, messageId: 'ATXid_1' });

      await expect(sendReminder(args)).resolves.toBe('sent');
      expect(sendMessage).toHaveBeenCalledWith(expect.objectContaining({ channel: 'sms', to: '+237690123456', message: 'Rappel' }));
      const [, params] = db.query.mock.calls[1];
      expect(params[0]).toBe('sent');
      expect(params[2]).toBe('ATXid_1');
    });

    it('does not send twice the same stage', async () => {
      db.query.mockResolvedValueOnce([{ affectedRows: 0 }]); // already claimed
      await expect(sendReminder(args)).resolves.toBe('duplicate');
      expect(sendMessage).not.toHaveBeenCalled();
    });

    it('records the failure reason', async () => {
      db.query
        .mockResolvedValueOnce([{ affectedRows: 1, insertId: 99 }])
        .mockResolvedValueOnce([{ affectedRows: 1 }]);
      sendMessage.mockResolvedValue({ sent: false, reason: 'InsufficientBalance' });

      await expect(sendReminder(args)).resolves.toBe('failed');
      const [, params] = db.query.mock.calls[1];
      expect(params[0]).toBe('failed');
      expect(params[3]).toBe('InsufficientBalance');
    });
  });

  describe('handleReply', () => {
    it('confirms an appointment on "OUI" and notifies the team', async () => {
      db.query
        .mockResolvedValueOnce([[{ id: 7, tenant_id: 1, reminder_type: 'appointment', reference_id: 42, animal_id: 5 }]]) // latest reminder
        .mockResolvedValueOnce([{ affectedRows: 1 }])     // update log
        .mockResolvedValueOnce([{ affectedRows: 1 }])     // confirm appointment
        .mockResolvedValueOnce([[{ name: 'Rex' }]])       // animal
        .mockResolvedValueOnce([[{ user_id: 2 }, { user_id: 3 }]]); // staff

      const result = await handleReply('0690123456', 'Oui merci');

      expect(result).toEqual({ matched: true, action: 'confirmed', reminderId: 7 });
      expect(db.query.mock.calls[0][1]).toEqual(['+237690123456']);
      expect(db.query.mock.calls[2][0]).toContain("SET status = 'confirmed'");
      expect(createNotification).toHaveBeenCalledTimes(2);
      expect(createNotification.mock.calls[0][2].title).toContain('Rex');
    });

    it('ignores numbers without a recent reminder', async () => {
      db.query.mockResolvedValueOnce([[]]);
      await expect(handleReply('+237699999999', 'OUI')).resolves.toEqual({ matched: false });
      expect(createNotification).not.toHaveBeenCalled();
    });
  });
});
