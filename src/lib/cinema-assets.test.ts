import { afterEach, describe, expect, it, vi } from 'vitest'

const idbMap = new Map<string, unknown>()

vi.mock('idb-keyval', () => ({
  createStore: () => 'mock-store',
  get: vi.fn(async (key: string) => idbMap.get(key)),
  set: vi.fn(async (key: string, val: unknown) => {
    idbMap.set(key, val)
  })
}))

afterEach(() => {
  idbMap.clear()
  vi.restoreAllMocks()
})

describe('resolveCinemaMedia', () => {
  it('defaults to Welcome Home when welcome-home.m4a is available, even if IndexedDB has an old upload unless custom is chosen', async () => {
    idbMap.set('music', new Blob(['custom'], { type: 'audio/mpeg' }))
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input)
      return new Response(null, { status: url.includes('welcome-home.m4a') || url.includes('intro.mp4') ? 200 : 404 })
    })
    const { resolveCinemaMedia, CINEMA_WELCOME_HOME_URL } = await import('./cinema-assets')
    const res = await resolveCinemaMedia('welcome')
    expect(res.musicUrl).toBe(CINEMA_WELCOME_HOME_URL)
    expect(res.activeScore).toBe('welcome')
    expect(res.hasWelcomeHome).toBe(true)
    expect(res.hasCustomMusic).toBe(true)
    expect(res.musicFallback).toBe(false)
  })

  it('falls back to original Silver Horizon score when welcome-home.m4a is missing', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(null, { status: 404 }))
    const { resolveCinemaMedia, CINEMA_ORIGINAL_SCORE_URL } = await import('./cinema-assets')
    const res = await resolveCinemaMedia('welcome')
    expect(res.musicUrl).toBe(CINEMA_ORIGINAL_SCORE_URL)
    expect(res.activeScore).toBe('original')
    expect(res.hasWelcomeHome).toBe(false)
    expect(res.musicFallback).toBe(true)
  })

  it('switches to original Silver Horizon score when explicitly selected', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(null, { status: 200 }))
    const { resolveCinemaMedia, CINEMA_ORIGINAL_SCORE_URL } = await import('./cinema-assets')
    const res = await resolveCinemaMedia('original')
    expect(res.musicUrl).toBe(CINEMA_ORIGINAL_SCORE_URL)
    expect(res.activeScore).toBe('original')
    expect(res.musicFallback).toBe(false)
  })

  it('uses custom IndexedDB music blob when custom is selected', async () => {
    idbMap.set('music', new Blob(['custom'], { type: 'audio/mpeg' }))
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(null, { status: 200 }))
    const { resolveCinemaMedia } = await import('./cinema-assets')
    const res = await resolveCinemaMedia('custom')
    expect(res.musicUrl.startsWith('blob:')).toBe(true)
    expect(res.activeScore).toBe('custom')
    expect(res.objectUrls).toContain(res.musicUrl)
  })

  it('falls back cleanly to Welcome Home if custom is preferred but IndexedDB has no music blob', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(null, { status: 200 }))
    const { resolveCinemaMedia, CINEMA_WELCOME_HOME_URL } = await import('./cinema-assets')
    const res = await resolveCinemaMedia('custom')
    expect(res.musicUrl).toBe(CINEMA_WELCOME_HOME_URL)
    expect(res.activeScore).toBe('welcome')
    expect(res.hasCustomMusic).toBe(false)
    expect(res.musicFallback).toBe(false)
  })
})
