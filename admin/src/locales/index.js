// Translations live in locales/<lang>/*.json. translation.json holds the shared keys (nav, auth,
// common...); every other file is a module namespace: locales/en/clinic.json is reachable as
// t('clinic.xxx'). Splitting by module keeps files small and lets modules be edited independently.
const files = import.meta.glob('./*/*.json', { eager: true })

export const LANGUAGES = ['fr', 'en', 'pt', 'ar', 'es', 'sw']

export function buildResources() {
  const resources = {}
  for (const [path, mod] of Object.entries(files)) {
    const [, lang, name] = path.match(/^\.\/([^/]+)\/([^/]+)\.json$/)
    const content = mod.default || mod
    const translation = (resources[lang] ??= { translation: {} }).translation
    if (name === 'translation') {
      for (const key of Object.keys(content)) {
        if (key in translation) throw new Error(`locales/${lang}: "${key}" is both a module file and a key of translation.json`)
      }
      Object.assign(translation, content)
    } else {
      if (name in translation) throw new Error(`locales/${lang}: "${name}" is both a module file and a key of translation.json`)
      translation[name] = content
    }
  }
  return resources
}
