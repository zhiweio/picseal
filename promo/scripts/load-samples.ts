import { mediaUrl } from '../../src/core/media-url'
import { sampleIds } from '../../src/lib/sample-ids'

export async function loadPromoSamples(count: 8 | 20) {
  return Promise.all(Object.values(sampleIds).slice(0, count).map(async (id) => {
    const name = id + '.jpg'
    const res = await fetch(mediaUrl('/samples/' + name), { signal: AbortSignal.timeout(30_000) })
    if (!res.ok || res.headers.get('content-type') !== 'image/jpeg') throw new Error(`Failed to load ${name}`)
    return { name, mimeType: 'image/jpeg', buffer: Buffer.from(await res.arrayBuffer()) }
  }))
}
