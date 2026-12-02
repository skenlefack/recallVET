import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { buildResources } from '../locales'

const SRC = path.resolve(__dirname, '..')

function sourceFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === 'tests' || entry.name === 'locales' ? [] : sourceFiles(full)
    return /\.(jsx?|tsx?)$/.test(entry.name) ? [full] : []
  })
}

const fr = buildResources().fr.translation
const lookup = (key) => key.split('.').reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), fr)

describe('translation keys used in the code', () => {
  it('all exist in the French reference', () => {
    const missing = []
    for (const file of sourceFiles(SRC)) {
      const code = fs.readFileSync(file, 'utf8')
      // t('ns.key') calls, and 'nav.x' / 'navSection.x' labels stored in menu definitions
      const keys = [
        ...[...code.matchAll(/\bt\(\s*'([a-zA-Z]+(?:\.[a-zA-Z_]+)+)'/g)].map(m => m[1]),
        ...[...code.matchAll(/'((?:nav|navSection)\.[a-zA-Z_]+)'/g)].map(m => m[1])
      ]
      for (const key of keys) {
        if (typeof lookup(key) !== 'string') missing.push(`${path.relative(SRC, file)}: ${key}`)
      }
    }
    expect(missing).toEqual([])
  })
})
