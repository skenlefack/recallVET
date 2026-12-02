import { describe, it, expect } from 'vitest'
import fr from '../locales/fr/translation.json'
import en from '../locales/en/translation.json'
import pt from '../locales/pt/translation.json'
import es from '../locales/es/translation.json'
import ar from '../locales/ar/translation.json'
import sw from '../locales/sw/translation.json'

const flatten = (obj, prefix = '') =>
  Object.entries(obj).flatMap(([k, v]) => (v && typeof v === 'object' ? flatten(v, `${prefix}${k}.`) : [[`${prefix}${k}`, v]]))

const reference = Object.fromEntries(flatten(fr))
const placeholders = (s) => (String(s).match(/{{\s*\w+\s*}}/g) || []).sort()

describe('translations', () => {
  it.each([['en', en], ['pt', pt], ['es', es], ['ar', ar], ['sw', sw]])('%s has exactly the French keys, all non-empty', (_, locale) => {
    const entries = Object.fromEntries(flatten(locale))
    expect(Object.keys(entries).sort()).toEqual(Object.keys(reference).sort())
    for (const [key, value] of Object.entries(entries)) {
      expect(String(value).trim(), key).not.toBe('')
      expect(placeholders(value), key).toEqual(placeholders(reference[key]))
    }
  })
})
