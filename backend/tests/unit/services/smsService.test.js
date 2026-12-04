const { normalizePhone } = require('../../../services/smsService');

describe('normalizePhone', () => {
  it('always adds the country code, whatever the input format', () => {
    expect(normalizePhone('690 12 34 56')).toBe('+237690123456');
    expect(normalizePhone('0690123456')).toBe('+237690123456');
    expect(normalizePhone('237690123456')).toBe('+237690123456');
    expect(normalizePhone('+237 6 55 31 62 32')).toBe('+237655316232');
    expect(normalizePhone('00237690123456')).toBe('+237690123456');
    expect(normalizePhone('222 23 45 67')).toBe('+237222234567');
  });

  it('rejects Cameroon numbers that are not 9 digits, so no SMS is billed for nothing', () => {
    expect(normalizePhone('69012345')).toBeNull();
    expect(normalizePhone('6901234567')).toBeNull();
    expect(normalizePhone('+237790123456')).toBeNull();
    // A foreign number typed without "+" would otherwise become an invalid +237 number
    expect(normalizePhone('33612345678')).toBeNull();
    expect(normalizePhone('')).toBeNull();
  });

  it('keeps foreign numbers written in international format', () => {
    expect(normalizePhone('+33 6 12 34 56 78')).toBe('+33612345678');
    expect(normalizePhone('0033612345678')).toBe('+33612345678');
  });
});
