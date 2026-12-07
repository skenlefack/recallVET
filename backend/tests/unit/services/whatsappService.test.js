const { sendWhatsApp, isWhatsAppConfigured, templateLanguage, templateParam } = require('../../../services/whatsappService');

describe('whatsappService', () => {
  const env = { ...process.env };
  let fetchMock;

  beforeEach(() => {
    process.env.WHATSAPP_API_TOKEN = 'token';
    process.env.WHATSAPP_PHONE_NUMBER_ID = '12345';
    delete process.env.WHATSAPP_API_URL;
    delete process.env.WHATSAPP_TEMPLATE_LANGUAGES;
    fetchMock = jest.spyOn(global, 'fetch');
  });

  afterEach(() => fetchMock.mockRestore());
  afterAll(() => { process.env = env; });

  it('needs a token and a phone number id, not the API URL', () => {
    expect(isWhatsAppConfigured()).toBe(true);
    delete process.env.WHATSAPP_PHONE_NUMBER_ID;
    expect(isWhatsAppConfigured()).toBe(false);
  });

  it('falls back to the first approved template language', () => {
    expect(templateLanguage('en')).toBe('en');
    expect(templateLanguage('sw')).toBe('fr');
    process.env.WHATSAPP_TEMPLATE_LANGUAGES = 'en';
    expect(templateLanguage('fr')).toBe('en');
  });

  it('cleans template parameters Meta would reject', () => {
    expect(templateParam('Clinique\n du  Centre')).toBe('Clinique du Centre');
    expect(templateParam('')).toBe('-');
    expect(templateParam(null)).toBe('-');
  });

  it('sends an approved template on the current Graph API version', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ messages: [{ id: 'wamid.1' }] }) });

    const result = await sendWhatsApp({ to: '690 12 34 56', template: { name: 'vaccine_reminder', language: 'fr', params: ['Clinique', '', 'Rage'] } });

    expect(result).toEqual({ sent: true, provider: 'whatsapp', messageId: 'wamid.1', to: '+237690123456' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://graph.facebook.com/v26.0/12345/messages');
    const payload = JSON.parse(init.body);
    expect(payload.to).toBe('237690123456');
    expect(payload.template.language).toEqual({ code: 'fr' });
    expect(payload.template.components[0].parameters.map(p => p.text)).toEqual(['Clinique', '-', 'Rage']);
  });

  it('returns the Meta error code with the reason', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 404, json: async () => ({ error: { code: 132001, message: 'Template name does not exist in the translation' } }) });
    const result = await sendWhatsApp({ to: '+237690123456', template: { name: 'missing' } });
    expect(result.sent).toBe(false);
    expect(result.reason).toBe('132001 Template name does not exist in the translation');
  });
});
