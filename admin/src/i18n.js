import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import { buildResources, LANGUAGES } from './locales'
import bootstrapLtr from 'bootstrap/dist/css/bootstrap.min.css?url'
import bootstrapRtl from 'bootstrap/dist/css/bootstrap.rtl.min.css?url'

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: buildResources(),
    // Strings missing in a language fall back to English, then French (the reference)
    fallbackLng: { fr: ['en'], default: ['en', 'fr'] },
    supportedLngs: LANGUAGES,
    nonExplicitSupportedLngs: true,
    interpolation: { escapeValue: false },
    detection: {
      order: ['localStorage', 'navigator'],
      caches: ['localStorage']
    }
  })

export const RTL_LANGUAGES = ['ar']

// <html lang/dir> follow the language; Bootstrap is loaded first in <head> (before the app styles) in its LTR or RTL build
const syncDocument = (lng) => {
  const lang = (lng || 'fr').slice(0, 2)
  const dir = RTL_LANGUAGES.includes(lang) ? 'rtl' : 'ltr'
  document.documentElement.lang = lang
  document.documentElement.dir = dir
  let link = document.getElementById('bootstrap-css')
  if (!link) {
    link = document.createElement('link')
    link.id = 'bootstrap-css'
    link.rel = 'stylesheet'
    document.head.prepend(link)
  }
  const href = dir === 'rtl' ? bootstrapRtl : bootstrapLtr
  if (link.getAttribute('href') !== href) link.setAttribute('href', href)
}
syncDocument(i18n.resolvedLanguage)
i18n.on('languageChanged', syncDocument)

export default i18n
