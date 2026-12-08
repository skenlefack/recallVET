jest.mock('../../../config/db', () => ({ query: jest.fn() }));
jest.mock('../../../services/messagingService', () => ({ sendMessage: jest.fn() }));
jest.mock('../../../services/notificationService', () => ({ createNotification: jest.fn().mockResolvedValue(1) }));

const db = require('../../../config/db');
const { sendMessage } = require('../../../services/messagingService');
const { createNotification } = require('../../../services/notificationService');
const { pickChannel, channelCandidates, sendReminder, handleReply, handleWhatsAppStatus } = require('../../../services/reminderService');

const party = { id: 3, phone_primary: '690 12 34 56', whatsapp_number: null, email: 'owner@example.com', preferred_channel: null };
const phoneOnly = { ...party, email: null };

describe('reminderService', () => {
  const env = { ...process.env };

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.SMS_PROVIDER = 'africas_talking';
    process.env.SMS_API_KEY = 'key';
    process.env.SMS_API_SECRET = 'user';
    delete process.env.WHATSAPP_API_TOKEN;
    delete process.env.WHATSAPP_PHONE_NUMBER_ID;
    delete process.env.REMINDER_CHANNEL_ORDER;
  });

  const enableWhatsApp = () => {
    process.env.WHATSAPP_API_TOKEN = 't';
    process.env.WHATSAPP_PHONE_NUMBER_ID = '1';
  };
  const template = { name: 'vaccine_reminder', language: 'fr', params: [] };

  afterAll(() => { process.env = env; });

  describe('pickChannel', () => {
    it('uses e-mail first when the client has an address', () => {
      expect(pickChannel(party)).toEqual({ channel: 'email', recipient: 'owner@example.com' });
    });

    it('uses SMS with a normalized number for clients without e-mail', () => {
      expect(pickChannel(phoneOnly)).toEqual({ channel: 'sms', recipient: '+237690123456' });
      delete process.env.SMS_PROVIDER;
      expect(pickChannel(phoneOnly)).toEqual({ channel: null, recipient: null });
    });

    it('ignores WhatsApp without an approved template', () => {
      enableWhatsApp();
      expect(pickChannel({ ...phoneOnly, preferred_channel: 'whatsapp' }).channel).toBe('sms');
      expect(pickChannel({ ...phoneOnly, preferred_channel: 'whatsapp' }, { whatsappTemplate: template }).channel).toBe('whatsapp');
    });

    it('prefers e-mail by default, then WhatsApp, then SMS', () => {
      enableWhatsApp();
      expect(channelCandidates(party, { whatsappTemplate: template })).toEqual([
        { channel: 'email', recipient: 'owner@example.com' },
        { channel: 'whatsapp', recipient: '+237690123456' },
        { channel: 'sms', recipient: '+237690123456' }
      ]);
    });

    it('keeps the client preference and REMINDER_CHANNEL_ORDER first', () => {
      enableWhatsApp();
      expect(pickChannel({ ...party, preferred_channel: 'sms' }, { whatsappTemplate: template }).channel).toBe('sms');
      process.env.REMINDER_CHANNEL_ORDER = 'sms,whatsapp';
      expect(channelCandidates(party, { whatsappTemplate: template }).map(c => c.channel)).toEqual(['sms', 'whatsapp', 'email']);
    });

    it('sends WhatsApp to the WhatsApp number and SMS to the main phone', () => {
      enableWhatsApp();
      const candidates = channelCandidates({ ...phoneOnly, whatsapp_number: '677 00 11 22' }, { whatsappTemplate: template });
      expect(candidates[0]).toEqual({ channel: 'whatsapp', recipient: '+237677001122' });
      expect(candidates[1]).toEqual({ channel: 'sms', recipient: '+237690123456' });
    });

    it('returns no channel when the client has no contact', () => {
      expect(pickChannel({ id: 1 })).toEqual({ channel: null, recipient: null });
    });
  });

  describe('sendReminder', () => {
    const args = { tenantId: 1, type: 'vaccination', referenceId: 10, stage: 'D-7', party: phoneOnly, animalId: 5, message: 'Rappel' };

    it('claims the stage, sends, and records the provider id', async () => {
      db.query
        .mockResolvedValueOnce([{ affectedRows: 1, insertId: 99 }]) // INSERT IGNORE claim
        .mockResolvedValueOnce([{ affectedRows: 1 }]);              // UPDATE status
      sendMessage.mockResolvedValue({ sent: true, messageId: 'ATXid_1' });

      await expect(sendReminder(args)).resolves.toBe('sent');
      expect(sendMessage).toHaveBeenCalledWith(expect.objectContaining({ channel: 'sms', to: '+237690123456', message: 'Rappel' }));
      const [, params] = db.query.mock.calls[1];
      expect(params[0]).toBe('sent');
      expect(params[1]).toBe('sms');
      expect(params[4]).toBe('ATXid_1');
      expect(params[5]).toBeNull();
    });

    it('falls back to SMS when WhatsApp refuses the message', async () => {
      enableWhatsApp();
      db.query
        .mockResolvedValueOnce([{ affectedRows: 1, insertId: 99 }])
        .mockResolvedValueOnce([{ affectedRows: 1 }]);
      sendMessage
        .mockResolvedValueOnce({ sent: false, reason: '132001 Template name does not exist in the translation' })
        .mockResolvedValueOnce({ sent: true, messageId: 'ATXid_2' });

      await expect(sendReminder({ ...args, whatsappTemplate: template })).resolves.toBe('sent');
      expect(sendMessage.mock.calls[0][0]).toMatchObject({ channel: 'whatsapp', template });
      expect(sendMessage.mock.calls[1][0]).toMatchObject({ channel: 'sms', to: '+237690123456' });
      expect(db.query.mock.calls[0][1][6]).toBe('whatsapp'); // claimed on the first channel
      const [, params] = db.query.mock.calls[1];
      expect(params.slice(0, 3)).toEqual(['sent', 'sms', '+237690123456']);
      expect(params[4]).toBe('ATXid_2');
      expect(params[5]).toContain('whatsapp: 132001');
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

      await expect(sendReminder({ ...args, party })).resolves.toBe('failed');
      expect(sendMessage).toHaveBeenCalledTimes(2); // e-mail, then SMS
      const [, params] = db.query.mock.calls[1];
      expect(params[0]).toBe('failed');
      expect(params[5]).toBe('email: InsufficientBalance | sms: InsufficientBalance');
    });
  });

  describe('handleWhatsAppStatus', () => {
    const log = { id: 7, tenant_id: 1, party_id: 3, reminder_type: 'vaccination', message: 'Rappel', status: 'sent', sent_at: new Date() };

    it('records delivery and read receipts', async () => {
      db.query.mockResolvedValue([{ affectedRows: 1 }]);
      await expect(handleWhatsAppStatus({ id: 'wamid.1', status: 'read' })).resolves.toBe('updated');
      expect(db.query.mock.calls[0][0]).toContain('read_at');
      expect(db.query.mock.calls[0][1]).toEqual(['wamid.1']);
    });

    it('resends by SMS when the number has no WhatsApp', async () => {
      db.query
        .mockResolvedValueOnce([[log]])                     // reminder from the message id
        .mockResolvedValueOnce([{ affectedRows: 1 }])       // claim the fallback
        .mockResolvedValueOnce([[{ id: 3, phone_primary: '690123456', email: null }]]) // client
        .mockResolvedValueOnce([{ affectedRows: 1 }]);      // record the SMS
      sendMessage.mockResolvedValue({ sent: true, messageId: 'ATXid_3' });

      await expect(handleWhatsAppStatus({
        id: 'wamid.2', status: 'failed', errors: [{ code: 131026, title: 'Message undeliverable' }]
      })).resolves.toBe('fallback_sent');

      expect(sendMessage).toHaveBeenCalledWith(expect.objectContaining({ channel: 'sms', to: '+237690123456', message: 'Rappel', tenantId: 1 }));
      const [, params] = db.query.mock.calls[3];
      expect(params.slice(0, 3)).toEqual(['sent', 'sms', '+237690123456']);
      expect(params[5]).toBe('whatsapp: 131026 Message undeliverable');
    });

    it('does not resend twice when Meta repeats the failure', async () => {
      db.query
        .mockResolvedValueOnce([[log]])
        .mockResolvedValueOnce([{ affectedRows: 0 }]); // already claimed
      await expect(handleWhatsAppStatus({ id: 'wamid.2', status: 'failed', errors: [] })).resolves.toBe('ignored');
      expect(sendMessage).not.toHaveBeenCalled();
    });

    it('ignores statuses of messages that are not reminders', async () => {
      db.query.mockResolvedValueOnce([[]]);
      await expect(handleWhatsAppStatus({ id: 'wamid.3', status: 'failed' })).resolves.toBe('ignored');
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
