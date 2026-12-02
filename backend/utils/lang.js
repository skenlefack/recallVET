// Languages of the admin; reference tables carry one name_<lang> column per language
const LANGUAGES = ['fr', 'en', 'pt', 'es', 'ar', 'sw'];

// Language of the request: ?lang, then the first Accept-Language tag, French by default
function requestLang(req) {
  const tag = String(req.query?.lang || req.headers?.['accept-language'] || '').split(',')[0].trim().slice(0, 2).toLowerCase();
  return LANGUAGES.includes(tag) ? tag : 'fr';
}

// SQL expression for a reference row name in the request language, falling back to English then French.
// `alias` is always a table name or alias from our own queries, never user input.
function refName(req, alias) {
  const lang = requestLang(req);
  if (lang === 'fr') return `${alias}.name_fr`;
  if (lang === 'en') return `COALESCE(${alias}.name_en, ${alias}.name_fr)`;
  return `COALESCE(${alias}.name_${lang}, ${alias}.name_en, ${alias}.name_fr)`;
}

module.exports = { LANGUAGES, requestLang, refName };
