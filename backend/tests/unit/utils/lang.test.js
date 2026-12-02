const { requestLang, refName } = require('../../../utils/lang');

describe('request language', () => {
  it('reads ?lang, then Accept-Language, French by default', () => {
    expect(requestLang({ query: { lang: 'ar' }, headers: { 'accept-language': 'en' } })).toBe('ar');
    expect(requestLang({ query: {}, headers: { 'accept-language': 'pt-PT,pt;q=0.9,en;q=0.8' } })).toBe('pt');
    expect(requestLang({ query: {}, headers: {} })).toBe('fr');
    expect(requestLang({ query: {}, headers: { 'accept-language': 'de' } })).toBe('fr');
  });

  it('builds the name column with English then French fallback', () => {
    const req = (l) => ({ query: {}, headers: { 'accept-language': l } });
    expect(refName(req('fr'), 's')).toBe('s.name_fr');
    expect(refName(req('en'), 's')).toBe('COALESCE(s.name_en, s.name_fr)');
    expect(refName(req('sw'), 'b')).toBe('COALESCE(b.name_sw, b.name_en, b.name_fr)');
    // anything outside the whitelist never reaches the SQL
    expect(refName({ query: { lang: "x'); DROP" }, headers: {} }, 's')).toBe('s.name_fr');
  });
});
