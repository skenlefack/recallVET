import { describe, it, expect } from 'vitest'
import { buildResources, LANGUAGES } from '../locales'

const flatten = (obj, prefix = '') =>
  Object.entries(obj).flatMap(([k, v]) => (v && typeof v === 'object' ? flatten(v, `${prefix}${k}.`) : [[`${prefix}${k}`, v]]))

const resources = buildResources()
const reference = Object.fromEntries(flatten(resources.fr.translation))
const placeholders = (s) => (String(s).match(/{{\s*\w+\s*}}/g) || []).sort()

describe('translations', () => {
  it('every language has its files', () => {
    expect(Object.keys(resources).sort()).toEqual([...LANGUAGES].sort())
  })

  it.each(LANGUAGES.filter(l => l !== 'fr'))('%s has exactly the French keys, all non-empty, same placeholders', (lang) => {
    const entries = Object.fromEntries(flatten(resources[lang].translation))
    const missing = Object.keys(reference).filter(k => !(k in entries))
    const extra = Object.keys(entries).filter(k => !(k in reference))
    expect({ missing, extra }).toEqual({ missing: [], extra: [] })
    for (const [key, value] of Object.entries(entries)) {
      expect(String(value).trim(), key).not.toBe('')
      expect(placeholders(value), key).toEqual(placeholders(reference[key]))
    }
  })
})
