jest.mock('../../../services/integrations/integrationStore', () => ({
  resolveIntegration: jest.fn().mockResolvedValue(null),
  cacheGeneration: jest.fn(() => 0)
}));

const store = require('../../../services/integrations/integrationStore');
const {
  sendWhatsApp, isWhatsAppConfigured, templateLanguage, templateParam, refreshConfig, getConfig, checkConnection
} = require('../../../services/whatsappService');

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

  describe('connector configured in the superadmin console', () => {
    const integration = {
      id: 4,
      settings: { phone_number_id: '999', template_vaccine_reminder: 'vaccine_reminder', template_languages: 'en,fr' },
      secrets: { access_token: 'db-token', app_secret: 'db-secret', verify_token: 'db-verify' }
    };
    let generation = 1;

    afterEach(async () => {
      // Back to the env configuration for the other tests
      store.resolveIntegration.mockResolvedValue(null);
      store.cacheGeneration.mockImplementation(() => ++generation);
      await refreshConfig();
    });

    it('replaces the env configuration', async () => {
      store.cacheGeneration.mockImplementation(() => ++generation);
      store.resolveIntegration.mockResolvedValue(integration);
      fetchMock.mockResolvedValue({ ok: true, json: async () => ({ messages: [{ id: 'wamid.DB' }] }) });

      await expect(sendWhatsApp({ to: '690123456', template: { name: 'vaccine_reminder', params: [] } })).resolves.toMatchObject({ sent: true });
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe('https://graph.facebook.com/v26.0/999/messages');
      expect(init.headers.Authorization).toBe('Bearer db-token');
      expect(getConfig()).toMatchObject({ appSecret: 'db-secret', verifyToken: 'db-verify', templates: { vaccine: 'vaccine_reminder' } });
      expect(templateLanguage('sw')).toBe('en');
    });

    it('keeps the loaded connector for a minute unless a connector changes', async () => {
      store.cacheGeneration.mockImplementation(() => 100);
      store.resolveIntegration.mockResolvedValue(integration);
      await refreshConfig();
      store.resolveIntegration.mockResolvedValue(null);
      expect((await refreshConfig()).source).toBe('integration');
      store.cacheGeneration.mockImplementation(() => 101); // a connector was saved
      expect((await refreshConfig()).source).toBe('env');
      expect(getConfig().token).toBe('token');
    });

    it('checks the account with Meta without sending anything', async () => {
      fetchMock.mockResolvedValue({ ok: true, json: async () => ({ display_phone_number: '+237 6 90 00 00 00', verified_name: 'RecallVET', quality_rating: 'GREEN' }) });
      const result = await checkConnection(integration);
      expect(result.ok).toBe(true);
      expect(result.message).toContain('+237 6 90 00 00 00');
      expect(result.message).toContain('appointment');
      expect(fetchMock.mock.calls[0][0]).toContain('/999?fields=');
      expect(fetchMock.mock.calls[0][1].method).toBeUndefined();
    });
  });

  it('returns the Meta error code with the reason', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 404, json: async () => ({ error: { code: 132001, message: 'Template name does not exist in the translation' } }) });
    const result = await sendWhatsApp({ to: '+237690123456', template: { name: 'missing' } });
    expect(result.sent).toBe(false);
    expect(result.reason).toBe('132001 Template name does not exist in the translation');
  });
});
