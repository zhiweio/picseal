import { describe, expect, it } from 'vitest'
import { DecryptionController } from './decryption'
import { glassRevealAtHeight } from './glass'

describe('glass inspection', () => {
  it('waits for placement and sweeps from top to bottom independent of frame rate', () => {
    for (const fps of [10, 24, 120]) {
      const scan = new DecryptionController()
      scan.enter()
      scan.update(8, false, false)
      expect(scan.clarity).toBe(0)
      let last = 0
      for (let i = 0; i < fps; i++) {
        scan.update(1 / fps, true, false)
        expect(scan.clarity).toBeGreaterThanOrEqual(last)
        last = scan.clarity
      }
      expect(glassRevealAtHeight(scan.clarity, 0.9)).toBe(1)
      expect(glassRevealAtHeight(scan.clarity, 0.1)).toBe(0)
      scan.update(0.7, true, false)
      expect(scan.clear).toBe(true)
      expect(glassRevealAtHeight(scan.clarity, 0)).toBe(1)
    }
  })

  it('skips the sweep in reduced motion and cancels when the plate changes', () => {
    const scan = new DecryptionController()
    scan.enter()
    scan.update(0, true, true)
    expect(scan.clear).toBe(true)
    scan.leave()
    scan.update(0.1, true, false)
    const start = scan.clarity
    expect(start).toBeGreaterThan(0)
    scan.enter()
    scan.update(0.05, true, false)
    expect(scan.clarity).toBe(start)
    scan.select()
    scan.update(5, true, false)
    expect(scan.clear).toBe(false)
    expect(scan.clarity).toBe(0)
  })
})
