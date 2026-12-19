import { describe, it, expect } from 'vitest'
import { outputName, distinctNames } from './output-name'
import type { OutputSettings } from './types'

describe('delivery names', () => {
  const file = { name: 'DSC0123.JPG' }
  const meta = { dateTimeOriginal: new Date(2026, 6, 27, 1, 23, 45) }
  const output: OutputSettings = {
    format: 'jpeg',
    longEdge: 0,
    naming: 'sequence',
    quality: 1,
    keepExif: true
  }
  it('uses local EXIF time consistently in previews and delivery', () => {
    expect(outputName(file, meta, output, 0)).toBe('20260727_001_DSC0123.jpg')
    expect(outputName(file, meta, { ...output, naming: 'datetime' }, 0)).toBe('20260727_012345.jpg')
    expect(outputName(file, {}, output, 119)).toBe('120_DSC0123.jpg')
    expect(outputName(file, meta, { ...output, naming: 'index', format: 'webp' }, 7)).toBe('0008.webp')
  })
  it('keeps repeated filenames including collisions with numbered copies', () => {
    expect(distinctNames(['A.jpg', '0003_a.jpg', 'a.jpg', 'a.jpg'])).toEqual([
      'A.jpg',
      '0003_a.jpg',
      '0004_a.jpg',
      '0005_a.jpg'
    ])
  })
})
