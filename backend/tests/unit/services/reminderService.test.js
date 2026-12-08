jest.mock('../../../config/db', () => ({ query: jest.fn() }));
jest.mock('../../../services/messagingService', () => ({ sendMessage: jest.fn() }));
jest.mock('../../../services/notificationService', () => ({ createNotification: jest.fn().mockResolvedValue(1) }));
jest.mock('../../../services/integrations/integrationStore', () => ({
  resolveIntegration: jest.fn().mockResolvedValue(null),
  hasActiveIntegration: jest.fn().mockResolvedValue(false),
  cacheGeneration: jest.fn(() => 0)
}));

const db = require('../../../config/db');
const { sendMessage } = require('../../../services/messagingService');
const { createNotification } = require('../../../services/notificationService');
const {
  pickChannel, channelCandidates, sendReminder, handleReply, handleWhatsAppStatus, handleEmailBounce, vaccinationMessage, confirmByLink, confirmUrl
} = require('../../../services/reminderService');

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

    it('skips an address the mail server rejected', () => {
      expect(pickChannel({ ...party, email_bounced_at: '2026-12-08' })).toEqual({ channel: 'sms', recipient: '+237690123456' });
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

    it('sends e-mails with a confirmation button instead of "reply YES"', async () => {
      db.query
        .mockResolvedValueOnce([{ affectedRows: 1, insertId: 99 }])
        .mockResolvedValueOnce([{ affectedRows: 1 }]);
      sendMessage.mockResolvedValue(true);

      await expect(sendReminder({ ...args, party, emailMessage: 'Rappel par e-mail' })).resolves.toBe('sent');
      const call = sendMessage.mock.calls[0][0];
      expect(call).toMatchObject({ channel: 'email', to: 'owner@example.com' });
      expect(call.message).toContain('Rappel par e-mail');
      expect(call.message).toContain(confirmUrl(99));
      expect(call.html).toContain(`href="${confirmUrl(99)}"`);
      expect(call.html).toContain('Je souhaite prendre rendez-vous');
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

  describe('handleEmailBounce', () => {
    const log = { id: 12, tenant_id: 1, party_id: 3, reminder_type: 'vaccination', channel: 'email', status: 'sent', recipient: 'owner@example.com', message: 'Rappel SMS', sent_at: '2026-12-08' };

    it('flags the address and resends the reminder by SMS', async () => {
      db.query
        .mockResolvedValueOnce([{ affectedRows: 1 }])                          // flag the address
        .mockResolvedValueOnce([[log]])                                        // reminder by Message-ID
        .mockResolvedValueOnce([{ affectedRows: 1 }])                          // claim
        .mockResolvedValueOnce([[{ ...party, email_bounced_at: new Date() }]]) // client, address now flagged
        .mockResolvedValueOnce([{ affectedRows: 1 }]);                         // record the resend
      sendMessage.mockResolvedValue({ sent: true, messageId: 'ATXid_9' });

      const outcome = await handleEmailBounce({ recipient: 'Owner@Example.com', messageIds: ['<abc@recallvet.com>'], reason: '5.1.1 User unknown' });

      expect(outcome).toBe('fallback_sent');
      expect(db.query.mock.calls[0][1]).toEqual(['5.1.1 User unknown', 'owner@example.com']);
      expect(db.query.mock.calls[1][1][0]).toContain('<abc@recallvet.com>');
      expect(sendMessage).toHaveBeenCalledTimes(1);
      expect(sendMessage.mock.calls[0][0]).toMatchObject({ channel: 'sms', message: 'Rappel SMS' });
      const [, params] = db.query.mock.calls[4];
      expect(params.slice(0, 3)).toEqual(['sent', 'sms', '+237690123456']);
      expect(params[5]).toBe('email: 5.1.1 User unknown');
    });

    it('only flags the address when no reminder matches', async () => {
      db.query.mockResolvedValueOnce([{ affectedRows: 1 }]).mockResolvedValueOnce([[]]);
      await expect(handleEmailBounce({ recipient: 'x@example.com', messageIds: ['<other@x>'] })).resolves.toBe('flagged');
      expect(sendMessage).not.toHaveBeenCalled();
    });

    it('does not resend twice when the bounce is read again', async () => {
      db.query
        .mockResolvedValueOnce([{ affectedRows: 0 }])
        .mockResolvedValueOnce([[{ ...log, status: 'failed' }]])
        .mockResolvedValueOnce([{ affectedRows: 0 }]);
      await expect(handleEmailBounce({ recipient: 'owner@example.com', messageIds: ['<abc@recallvet.com>'] })).resolves.toBe('ignored');
      expect(sendMessage).not.toHaveBeenCalled();
    });
  });

  describe('vaccinationMessage', () => {
    const row = { clinic_name: 'Clinique A', animal_name: 'Rex', product_name: 'Rage', next_due_date: '2026-12-15', clinic_phone: '699000000' };

    it('asks for a reply by SMS and points to the button by e-mail', () => {
      expect(vaccinationMessage(row, 'D-7', 'fr')).toContain('Répondez OUI pour prendre RDV ou appelez le 699000000.');
      const email = vaccinationMessage(row, 'D-7', 'fr', { email: true });
      expect(email).not.toContain('OUI');
      expect(email).toContain('utilisez le bouton ci-dessous ou appelez le 699000000.');
      expect(vaccinationMessage(row, 'OVERDUE-7', 'en', { email: true })).toContain('is overdue');
    });
  });

  describe('confirmByLink', () => {
    const token = (id) => new URL(confirmUrl(id)).searchParams.get('t');
    const log = { id: 7, tenant_id: 1, reminder_type: 'appointment', reference_id: 42, animal_id: 5, status: 'sent', recipient: 'owner@example.com' };

    it('rejects a wrong signature without reading the database', async () => {
      await expect(confirmByLink(7, token(8))).resolves.toBe('invalid');
      await expect(confirmByLink(7, undefined)).resolves.toBe('invalid');
      expect(db.query).not.toHaveBeenCalled();
    });

    it('confirms the appointment and notifies the team once', async () => {
      db.query
        .mockResolvedValueOnce([[log]])                   // reminder
        .mockResolvedValueOnce([{ affectedRows: 1 }])     // claim
        .mockResolvedValueOnce([{ affectedRows: 1 }])     // confirm appointment
        .mockResolvedValueOnce([[{ name: 'Rex' }]])       // animal
        .mockResolvedValueOnce([[{ user_id: 2 }]]);       // staff

      await expect(confirmByLink(7, token(7))).resolves.toBe('confirmed');
      expect(db.query.mock.calls[1][0]).toContain("AND status = 'sent'");
      expect(db.query.mock.calls[2][0]).toContain("SET status = 'confirmed'");
      expect(createNotification).toHaveBeenCalledTimes(1);
      expect(createNotification.mock.calls[0][2].body).toContain('owner@example.com');
    });

    it('does nothing more on a second click', async () => {
      db.query.mockResolvedValueOnce([[{ ...log, status: 'confirmed' }]]);
      await expect(confirmByLink(7, token(7))).resolves.toBe('already');

      db.query
        .mockResolvedValueOnce([[log]])
        .mockResolvedValueOnce([{ affectedRows: 0 }]); // older than 30 days
      await expect(confirmByLink(7, token(7))).resolves.toBe('expired');
      expect(createNotification).not.toHaveBeenCalled();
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
