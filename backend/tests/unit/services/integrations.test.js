const crypto = require('crypto');
const dns = require('dns').promises;
const { render, renderFirst } = require('../../../services/integrations/template');
const { encryptSecrets, decryptSecrets, maskSecret } = require('../../../services/integrations/secretBox');
const {
  runOperation, normalizeStatus, verifyWebhookSignature, extractWebhookFields, assertPublicUrl, clearTokenCache
} = require('../../../services/integrations/httpConnector');
const { validateConnector, validateFields, mergeSecrets } = require('../../../services/integrations/integrationStore');
const { PRESETS, getPreset } = require('../../../services/integrations/presets');

const jsonResponse = (status, body) => ({
  status,
  text: async () => JSON.stringify(body),
  headers: new Map([['content-type', 'application/json']])
});

describe('integration template engine', () => {
  const ctx = { amount: 1500, reference: 'RV1', settings: { site: 'S1' }, response: { data: [{ id: 'abc' }] }, empty: '' };

  it('keeps the type of whole expressions and interpolates partial ones', () => {
    expect(render('{{amount}}', ctx)).toBe(1500);
    expect(render('{{amount | string}}', ctx)).toBe('1500');
    expect(render('Ref {{reference}} / {{settings.site}}', ctx)).toBe('Ref RV1 / S1');
    expect(render('{{response.data[0].id}}', ctx)).toBe('abc');
  });

  it('drops object keys whose single expression is empty', () => {
    expect(render({ a: '{{reference}}', b: '{{missing}}', c: '{{empty}}', d: 'x{{missing}}' }, ctx))
      .toEqual({ a: 'RV1', d: 'x' });
  });

  it('supports default values, including from another variable', () => {
    expect(render('{{missing | default:fallback}}', ctx)).toBe('fallback');
    expect(render('{{missing | default:$reference}}', ctx)).toBe('RV1');
    expect(renderFirst(['{{missing}}', '{{reference}}'], ctx)).toBe('RV1');
  });

  it('refuses prototype paths and unknown filters', () => {
    expect(render('{{constructor.name}}', ctx)).toBeUndefined();
    expect(() => render('{{amount | nope}}', ctx)).toThrow('Unknown template filter');
  });
});

describe('secretBox', () => {
  it('round-trips and detects tampering', () => {
    const payload = encryptSecrets({ api_key: 'sk_live_123456' });
    expect(payload).not.toContain('sk_live');
    expect(decryptSecrets(payload)).toEqual({ api_key: 'sk_live_123456' });
    const parts = payload.split(':');
    parts[3] = Buffer.from('tampered').toString('base64');
    expect(() => decryptSecrets(parts.join(':'))).toThrow();
    expect(maskSecret('sk_live_123456')).toBe('••••3456');
  });

  it('keeps stored secrets when the form sends blanks or masked values', () => {
    expect(mergeSecrets({ a: '1', b: '2', c: '3' }, { a: '', b: '••••2', c: null, d: 'new' })).toEqual({ a: '1', b: '2', d: 'new' });
  });
});

describe('connector validation', () => {
  it('accepts every built-in preset', () => {
    // Native presets (WhatsApp) are sent by their own service, without an HTTP connector
    for (const preset of PRESETS.filter(p => !p.native)) {
      expect({ key: preset.key, errors: validateConnector(preset.connector, preset.category) }).toEqual({ key: preset.key, errors: [] });
    }
  });

  it('rejects incomplete connectors', () => {
    expect(validateConnector({ operations: {} }, 'payment')).toEqual(expect.arrayContaining(['Opération "initiate" obligatoire']));
    expect(validateConnector({ operations: { send: { url: 'x', method: 'TRACE' } } }, 'sms')[0]).toMatch(/TRACE/);
    expect(validateConnector({ operations: { send: { url: '{{a | bad}}' } } }, 'sms')[0]).toMatch(/Unknown template filter/);
  });

  it('checks required preset fields, counting already stored secrets', () => {
    const campay = getPreset('campay');
    expect(validateFields(campay, { environment: 'sandbox' }, {})).toEqual([
      'Champ obligatoire : App username', 'Champ obligatoire : App password'
    ]);
    expect(validateFields(campay, { environment: 'sandbox', app_username: 'u' }, {}, { app_password: 'p' })).toEqual([]);
  });
});

describe('httpConnector', () => {
  beforeEach(() => {
    clearTokenCache(1);
    global.fetch = jest.fn();
    jest.spyOn(dns, 'lookup').mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
  });
  afterEach(() => jest.restoreAllMocks());

  const campay = () => {
    const preset = getPreset('campay');
    return {
      id: 1, version: 1, connector: preset.connector, baseUrl: preset.base_urls.sandbox,
      settings: { app_username: 'user' }, secrets: { app_password: 'pass' }
    };
  };

  it('authenticates with a cached token, renders the request and maps outputs (Campay)', async () => {
    global.fetch
      .mockResolvedValueOnce(jsonResponse(200, { token: 'tok123' }))
      .mockResolvedValueOnce(jsonResponse(200, { reference: 'cp-1', ussd_code: '*126#', operator: 'MTN' }))
      .mockResolvedValueOnce(jsonResponse(200, { reference: 'cp-1', status: 'SUCCESSFUL', amount: 1500 }));

    const integration = campay();
    const vars = { reference: 'RV1', amount: 1500, currency: 'XAF', phone: '237690123456', description: 'Facture 1' };
    const init = await runOperation(integration, 'initiate', vars);
    expect(init.ok).toBe(true);
    expect(init.outputs.provider_reference).toBe('cp-1');
    expect(init.outputs.message).toContain('*126#');

    const [tokenUrl, tokenReq] = global.fetch.mock.calls[0];
    expect(String(tokenUrl)).toBe('https://demo.campay.net/api/token/');
    expect(JSON.parse(tokenReq.body)).toEqual({ username: 'user', password: 'pass' });
    const [, collectReq] = global.fetch.mock.calls[1];
    expect(collectReq.headers.Authorization).toBe('Token tok123');
    expect(JSON.parse(collectReq.body)).toEqual({
      amount: '1500', currency: 'XAF', from: '237690123456', description: 'Facture 1', external_reference: 'RV1'
    });

    // Token reused (no second token call), status mapped
    const status = await runOperation(integration, 'status', { ...vars, provider_reference: 'cp-1' });
    expect(global.fetch).toHaveBeenCalledTimes(3);
    expect(String(global.fetch.mock.calls[2][0])).toBe('https://demo.campay.net/api/transaction/cp-1/');
    expect(normalizeStatus(status.outputs.status, integration.connector.status_map)).toBe('success');
  });

  it('reports provider refusals without throwing', async () => {
    const preset = getPreset('cinetpay');
    global.fetch.mockResolvedValueOnce(jsonResponse(200, { code: '608', message: 'MINIMUM_REQUIRED_FIELDS', description: 'amount manquant' }));
    const result = await runOperation(
      { id: 2, version: 1, connector: preset.connector, baseUrl: preset.base_urls.live, settings: { site_id: '1' }, secrets: { api_key: 'k' } },
      'initiate', { reference: 'RV2', amount: 100, currency: 'XAF' }
    );
    expect(result.ok).toBe(false);
    expect(result.outputs.error).toBe('amount manquant');
  });

  it('blocks private network targets (SSRF)', async () => {
    await expect(assertPublicUrl('http://127.0.0.1:3306')).rejects.toThrow('réseau privé');
    await expect(assertPublicUrl('http://169.254.169.254/latest')).rejects.toThrow('réseau privé');
    await expect(assertPublicUrl('file:///etc/passwd')).rejects.toThrow('Protocole');
    dns.lookup.mockResolvedValueOnce([{ address: '10.0.0.5', family: 4 }]);
    await expect(assertPublicUrl('https://internal.example.com')).rejects.toThrow('réseau privé');
  });

  it('verifies HMAC and shared-secret webhook signatures', () => {
    const notch = { connector: getPreset('notchpay').connector, settings: {}, secrets: { webhook_hash: 'whsec' } };
    const raw = JSON.stringify({ event: 'payment.complete', data: { reference: 'trx.1', merchant_reference: 'RV9' } });
    const sig = crypto.createHmac('sha256', 'whsec').update(raw).digest('hex');
    expect(verifyWebhookSignature(notch, { rawBody: raw, headers: { 'x-notch-signature': sig } }).valid).toBe(true);
    expect(verifyWebhookSignature(notch, { rawBody: raw, headers: { 'x-notch-signature': 'bad' } }).valid).toBe(false);
    expect(extractWebhookFields(notch, { body: JSON.parse(raw) })).toEqual({ reference: 'RV9', providerReference: 'trx.1', status: null });

    const flw = { connector: getPreset('flutterwave').connector, settings: {}, secrets: { secret_hash: 'h1' } };
    expect(verifyWebhookSignature(flw, { headers: { 'verif-hash': 'h1' } }).valid).toBe(true);
    expect(verifyWebhookSignature(flw, { headers: { 'verif-hash': 'h2' } }).valid).toBe(false);

    // No secret configured: only accepted when the event is confirmed by a status call
    const unsigned = { connector: getPreset('notchpay').connector, settings: {}, secrets: {} };
    expect(verifyWebhookSignature(unsigned, { rawBody: raw, headers: {} }).valid).toBe(false);
    expect(verifyWebhookSignature(unsigned, { rawBody: raw, headers: {} }, { allowUnsigned: true }).valid).toBe(true);
  });

  it('sends SMS with the Africa\'s Talking preset (form encoded, apiKey header)', async () => {
    const preset = getPreset('africas_talking');
    global.fetch.mockResolvedValueOnce(jsonResponse(201, {
      SMSMessageData: { Message: 'Sent to 1/1', Recipients: [{ statusCode: 101, messageId: 'ATXid_1', status: 'Success' }] }
    }));
    const result = await runOperation(
      { id: 3, version: 1, connector: preset.connector, baseUrl: preset.base_urls.sandbox, settings: { username: 'sandbox' }, secrets: { api_key: 'atkey' } },
      'send', { to_e164: '+237690123456', message: 'Bonjour', sender_id: '' }
    );
    expect(result.ok).toBe(true);
    expect(result.outputs.message_id).toBe('ATXid_1');
    const [url, req] = global.fetch.mock.calls[0];
    expect(String(url)).toBe('https://api.sandbox.africastalking.com/version1/messaging');
    expect(req.headers.apiKey).toBe('atkey');
    expect(req.body.toString()).toBe('username=sandbox&to=%2B237690123456&message=Bonjour');
  });
});

describe('NOKASH connectors', () => {
  beforeEach(() => {
    global.fetch = jest.fn();
    jest.spyOn(dns, 'lookup').mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
  });
  afterEach(() => jest.restoreAllMocks());

  const nokash = (key = 'nokash', secrets = { i_space_key: 'isk', app_space_key: 'ask', integration_header: 'nkh' }) => {
    const preset = getPreset(key);
    return { id: 9, version: 1, connector: preset.connector, baseUrl: preset.base_urls.live, settings: {}, secrets };
  };

  it('maps operators and keeps payer names to letters, digits and spaces', () => {
    expect(render('{{op | map:mtn=MTN_MOMO;orange=ORANGE_MONEY}}', { op: 'orange' })).toBe('ORANGE_MONEY');
    expect(render('{{op | map:mtn=MTN_MOMO;orange=ORANGE_MONEY}}', { op: 'nexttel' })).toBe('');
    expect(render('{{n | alnum}}', { n: "M. Jean-Paul N'Diaye (Élevage)" })).toBe('M Jean Paul N Diaye Élevage');
    const { phoneVariants } = require('../../../services/paymentService');
    expect(['677123456', '650123456', '683123456', '690123456', '655123456', '687123456', '662123456']
      .map(n => phoneVariants(n).phone_operator)).toEqual(['mtn', 'mtn', 'mtn', 'orange', 'orange', 'orange', '']);
  });

  it('sends a signed Mobile Money payin and reads the status (guide example)', async () => {
    global.fetch
      .mockResolvedValueOnce(jsonResponse(200, { status: 'REQUEST_OK', message: 'ok', data: { id: 'nk-1', status: 'PENDING', amount: '500', orderId: 'CMD-1' } }))
      .mockResolvedValueOnce(jsonResponse(200, { status: 'REQUEST_OK', data: { id: 'nk-1', status: 'SUCCESS', amount: '500', statusReason: null } }));
    const integration = nokash();
    const vars = { reference: 'CMD-1', amount: 500, currency: 'XAF', phone: '237670000000', phone_operator: 'mtn', callback_url: 'https://api.example/cb' };

    const init = await runOperation(integration, 'initiate', vars);
    expect(init).toMatchObject({ ok: true, outputs: { provider_reference: 'nk-1', status: 'PENDING' } });
    const [url, req] = global.fetch.mock.calls[0];
    expect(String(url)).toBe('https://api.nokash.app/lapas-on-trans/trans/api-payin-request/407');
    expect(JSON.parse(req.body)).toEqual({
      i_space_key: 'isk', app_space_key: 'ask', payment_type: 'CM_MOBILEMONEY', country: 'CM', payment_method: 'MTN_MOMO',
      order_id: 'CMD-1', amount: '500', callback_url: 'https://api.example/cb', user_data: { user_phone: '237670000000' }
    });
    expect(req.headers['X-NK-Integration']).toBe('nkh');
    const expected = crypto.createHmac('sha256', 'isk').update('CMD-1:500:237670000000:ask').digest('hex');
    const [t, sig] = req.headers['hmac-signature'].split(',');
    expect(t).toMatch(/^t=[0-9]{10}$/);
    expect(sig).toBe(`s=${expected}`);

    const status = await runOperation(integration, 'status', { ...vars, provider_reference: 'nk-1' });
    expect(String(global.fetch.mock.calls[1][0])).toBe('https://api.nokash.app/lapas-on-trans/trans/611/status-request?i_space_key=isk&transaction_id=nk-1');
    expect(normalizeStatus(status.outputs.status, integration.connector.status_map)).toBe('success');
  });

  it('reports a refusal and leaves the integration header out after go-live', async () => {
    global.fetch.mockResolvedValueOnce(jsonResponse(200, { status: 'REQUEST_BAD_INFOS', message: 'Integration mode: amount limited to 1000 per transaction', data: null }));
    const result = await runOperation(nokash('nokash', { i_space_key: 'isk', app_space_key: 'ask' }), 'initiate',
      { reference: 'CMD-2', amount: 5000, currency: 'XAF', phone: '237690000000', phone_operator: 'orange' });
    expect(result.ok).toBe(false);
    expect(result.outputs.error).toContain('limited to 1000');
    expect(global.fetch.mock.calls[0][1].headers['X-NK-Integration']).toBeUndefined();
  });

  it('opens the card payment page with the payer name and e-mail', async () => {
    global.fetch.mockResolvedValueOnce(jsonResponse(200, { status: 'REQUEST_OK', data: { id: 'nk-2', status: 'PENDING', payment_url: 'https://checkout.nokash.co/pay?x' } }));
    const init = await runOperation(nokash('nokash_card'), 'initiate',
      { reference: 'ORD-1', amount: 5000, currency: 'XAF', customer_name: 'Jean-Paul Kamga', customer_email: 'jp@example.com' });
    expect(init.outputs).toMatchObject({ provider_reference: 'nk-2', payment_url: 'https://checkout.nokash.co/pay?x' });
    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toMatchObject({
      payment_method: 'I_CARD', payment_type: 'CM_I_CARD', amount: '5000', user_data: { user_name: 'Jean Paul Kamga', user_email: 'jp@example.com' }
    });
  });

  it('verifies callback signatures built from the body fields', () => {
    const integration = nokash();
    const body = { id: '9fd1', orderId: 'CMD-2026-000123', amount: '500', status: 'SUCCESS', statusReason: null, phone: '237670000000' };
    const s = crypto.createHmac('sha256', 'isk').update('9fd1:500:CMD-2026-000123:SUCCESS:237670000000').digest('hex');
    const raw = JSON.stringify(body);
    expect(verifyWebhookSignature(integration, { rawBody: raw, body, headers: { 'hmac-signature': `t=1763634062,s=${s}` } }).valid).toBe(true);
    expect(verifyWebhookSignature(integration, { rawBody: raw, body: { ...body, amount: '5000' }, headers: { 'hmac-signature': `t=1,s=${s}` } }).valid).toBe(false);
    expect(verifyWebhookSignature(integration, { rawBody: raw, body, headers: {} }).valid).toBe(false);
    expect(extractWebhookFields(integration, { body })).toEqual({ reference: 'CMD-2026-000123', providerReference: '9fd1', status: 'SUCCESS' });

    // Card: the payer name replaces the phone, a missing value is signed as "null"
    const card = nokash('nokash_card');
    const cardBody = { id: 'c1', orderId: 'ORD-1', amount: 5000, status: 'FAILED' };
    const cs = crypto.createHmac('sha256', 'isk').update('c1:5000:ORD-1:FAILED:null').digest('hex');
    expect(verifyWebhookSignature(card, { body: cardBody, headers: { 'hmac-signature': `t=1,s=${cs}` } }).valid).toBe(true);
  });
});

describe('MboaSMS connector', () => {
  beforeEach(() => {
    global.fetch = jest.fn();
    jest.spyOn(dns, 'lookup').mockResolvedValue([{ address: '93.184.216.34', family: 4 }]);
  });
  afterEach(() => jest.restoreAllMocks());

  const mboa = (settings = {}) => {
    const preset = getPreset('mboasms');
    return { id: 11, version: 1, connector: preset.connector, baseUrl: preset.base_urls.live, settings, secrets: { api_key: 'mboa_k' } };
  };
  const vars = (sender_id = '') => ({ to: '237655316232', to_e164: '+237655316232', to_local: '655316232', message: 'Rappel : vaccin de Rex', sender_id });

  it('sends to the number with its country code, using the X-API-Key header', async () => {
    global.fetch.mockResolvedValueOnce(jsonResponse(200, {
      requestId: 'r-1', status: 'ACCEPTED', success: true, remainingCredit: 0,
      results: [{ phoneNumber: '+237655316232', status: 'ACCEPTED', messageId: 'msg_1', smsCount: 1, errorMessage: null }], errorMessage: null
    }));
    const r = await runOperation(mboa(), 'send', vars('RecallVET'));
    expect(r).toMatchObject({ ok: true, outputs: { message_id: 'msg_1', remaining_credit: '0' } });
    const [url, req] = global.fetch.mock.calls[0];
    expect(String(url)).toBe('https://api.mboasms.com/api/v1/developer/sms/send');
    expect(req.headers['X-API-Key']).toBe('mboa_k');
    expect(JSON.parse(req.body)).toEqual({ phoneNumbers: ['+237655316232'], message: 'Rappel : vaccin de Rex', senderId: 'RecallVET' });
  });

  it('omits an empty sender and accepts a 202 still being verified', async () => {
    global.fetch.mockResolvedValueOnce(jsonResponse(202, {
      requestId: 'r-2', status: 'PENDING', success: false,
      results: [{ phoneNumber: '+237655316232', status: 'PENDING', messageId: 'r-2-0', errorMessage: null }], errorMessage: 'Message status is being verified'
    }));
    const r = await runOperation(mboa(), 'send', vars());
    expect(r).toMatchObject({ ok: true, outputs: { message_id: 'r-2-0' } });
    expect(JSON.parse(global.fetch.mock.calls[0][1].body)).not.toHaveProperty('senderId');
  });

  it('reports refusals: rejected number, no credit', async () => {
    global.fetch
      .mockResolvedValueOnce(jsonResponse(200, {
        requestId: 'r-3', status: 'FAILED', success: false,
        results: [{ phoneNumber: '+237655316232', status: 'FAILED', messageId: null, errorMessage: 'Numéro invalide' }]
      }))
      .mockResolvedValueOnce(jsonResponse(402, { message: 'Crédits insuffisants' }));
    expect(await runOperation(mboa(), 'send', vars())).toMatchObject({ ok: false, outputs: { error: 'Numéro invalide' } });
    expect(await runOperation(mboa(), 'send', vars())).toMatchObject({ ok: false, outputs: { error: 'Crédits insuffisants' } });
  });
});
