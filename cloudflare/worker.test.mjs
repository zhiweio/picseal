import { describe, expect, it } from 'vitest'
import worker from './worker.mjs'

describe('Workers entry points', () => {
  it.each([
    ['/', {}, '/zh'],
    ['/studio?tab=preview', { 'Accept-Language': 'en-US,zh;q=0.8' }, '/en/studio?tab=preview'],
    ['/about/', { 'Accept-Language': 'zh;q=0.2, en;q=0.9' }, '/en/about'],
    ['/cinema', { Cookie: 'v=1; NEXT_LOCALE=zh', 'Accept-Language': 'en' }, '/zh/cinema']
  ])('redirects %s without caching a language preference', async (path, headers, expected) => {
    const origin = 'https://example.org'
    const response = await worker.fetch(new Request(origin + path, { headers }))
    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toBe(origin + expected)
    expect(response.headers.get('cache-control')).toContain('no-store')
  })
  it('accepts no uploads and never redirects missing assets into a locale', async () => {
    expect((await worker.fetch(new Request('https://example.org/', { method: 'POST' }))).status).toBe(405)
    expect((await worker.fetch(new Request('https://example.org/missing.jpg'))).status).toBe(404)
  })
})
