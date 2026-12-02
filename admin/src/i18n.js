import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import { buildResources, LANGUAGES } from './locales'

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

const syncHtmlLang = (lng) => { document.documentElement.lang = (lng || 'fr').slice(0, 2) }
syncHtmlLang(i18n.resolvedLanguage)
i18n.on('languageChanged', syncHtmlLang)

export default i18n
