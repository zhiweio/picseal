import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import manifest from '../../public/samples/manifest.json'
import pins from '../../scripts/samples/picks.json'
import { sampleIds, sampleLabels, samplePath, SAMPLE_FILE } from './sample-ids'

describe('published samples', () => {
  it('pins every source and credits every published content hash exactly once', () => {
    const rows = readFileSync('CREDITS.md', 'utf8').split('\n').filter(line => line.startsWith('|')).slice(2)
    expect(manifest.length).toBeGreaterThanOrEqual(120)
    expect(new Set(pins.map(pin => pin.sha256)).size).toBe(manifest.length)
    expect(new Set(pins.map(pin => pin.source)).size).toBe(manifest.length)
    expect(rows).toHaveLength(manifest.length)
    expect(new Set(manifest.map(item => item.id)).size).toBe(manifest.length)
    manifest.forEach(({ file, id }, index) => {
      expect(file).toBe(id + '.jpg')
      expect(file).toMatch(SAMPLE_FILE)
      expect(rows[index]?.split('|')).toHaveLength(7)
      expect(rows[index]?.startsWith('| ' + file + ' | ')).toBe(true)
    })
  })

  it('binds the wall, test roll and promo to 20 reviewed works, including six distinct first brands', () => {
    const featured = Object.values(sampleIds)
    expect(Object.keys(sampleIds)).toEqual(pins.flatMap(pin => pin.role ? [pin.role] : []))
    expect(new Set(featured).size).toBe(20)
    expect(new Set(featured.slice(0, 6).map(id => id.split('-')[0])).size).toBe(6)
    const available = new Set(manifest.map(item => item.id))
    expect(featured.every(id => available.has(id))).toBe(true)
    expect(samplePath('fuji')).toBe('/samples/' + featured[0] + '.jpg')
    expect(sampleLabels.quetzal.model).toMatch(/^NIKON Z/)
    expect(sampleLabels.lakeside.lens).toBeTruthy()
    for (const path of ['../private.jpg', '/samples/name-abcdef12.jpg', 'photo.jpg', 'image-abcdef12.jpg?t']) {
      expect(path).not.toMatch(SAMPLE_FILE)
    }
  })
})
