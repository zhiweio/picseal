import { describe, expect, it } from 'vitest'
import zh from '../../messages/zh.json'
import en from '../../messages/en.json'
import { BUILTIN_TEMPLATES } from '@/core/templates/builtin'

function catalog(messages: object, prefix = ''): Record<string, string[]> {
  const keys: Record<string, string[]> = {}
  for (const [name, value] of Object.entries(messages)) {
    const path = prefix + name
    if (typeof value === 'string') {
      expect(value.trim(), path).not.toBe('')
      expect(value, path).not.toMatch(/[\u00b7\u2197]/)
      keys[path] = Array.from(value.matchAll(/{(\w+)[},]/g), (m) => m[1]!).sort()
    } else Object.assign(keys, catalog(value, path + '.'))
  }
  return keys
}

describe('terminal messages', () => {
  it('matches each key and interpolation argument across locales', () => {
    expect(catalog(zh)).toEqual(catalog(en))
  })
  it('lists every preset in the specimen index', () => {
    expect(Object.keys(zh.templates)).toEqual(BUILTIN_TEMPLATES.map((t) => t.id))
  })
})
