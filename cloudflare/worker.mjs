function language(request) {
  const saved = request.headers.get('Cookie')?.match(/(?:^|;\s*)NEXT_LOCALE=(en|zh)(?:;|$)/)?.[1]
  if (saved) return saved
  let best = 'zh'
  let score = 0
  for (const item of (request.headers.get('Accept-Language') ?? '').toLowerCase().split(',')) {
    const match = /^(en|zh)(?:-[a-z0-9-]+)?(?:\s*;\s*q=([\d.]+))?$/.exec(item.trim())
    if (!match) continue
    const weight = Number(match[2] ?? 1)
    if (weight <= 1 && weight > score) {
      best = match[1]
      score = weight
    }
  }
  return best
}

// Workers serves the exported pages and assets directly. Only bare locale entry points need a redirect.
export default {
  async fetch(request) {
    if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 405 })
    const url = new URL(request.url)
    const path = url.pathname.replace(/\/$/, '')
    if (!['', '/studio', '/about', '/cinema'].includes(path)) return new Response(null, { status: 404 })
    url.pathname = '/' + language(request) + path
    return new Response(null, {
      status: 307,
      headers: { Location: url.href, 'Cache-Control': 'private, no-store', Vary: 'Accept-Language, Cookie' }
    })
  }
}
