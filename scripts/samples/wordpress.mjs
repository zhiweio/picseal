import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { cache, cached, request } from './http.mjs'
import { clean, knownAuthor, rejectedSubject } from './selection.mjs'

export async function wordpress(params) {
  const api = new URL('https://wordpress.org/photos/wp-json/wp/v2/photos/')
  api.search = new URLSearchParams({ _embed: 'author,wp:featuredmedia', ...params })
  const key = createHash('sha256').update(api.search).digest('hex')
  const json = await cached(join(cache, 'search', key + '.json'), async () => {
    const response = await request(api)
    return JSON.stringify(await response.json())
  })
  const results = []
  for (const entry of JSON.parse(json)) {
    const image = entry._embedded?.['wp:featuredmedia']?.[0]
    const author = entry._embedded?.author?.[0]
    const details = image?.media_details
    if (!author || image?.mime_type !== 'image/jpeg' || !details?.image_meta) continue
    const title = clean(entry.content.rendered || entry.title.rendered).replace(/^Gemini said\s+/i, '')
    if (rejectedSubject(title, entry.title.rendered, ...entry.class_list, image.alt_text, image.caption?.rendered, image.description?.rendered)) continue
    const { width, height, image_meta: meta } = details
    if (Math.max(width, height) < 2400 || Math.max(width, height) / Math.min(width, height) > 2.5) continue
    const original = details.original_image ? new URL(details.original_image, image.source_url).href : image.source_url
    if (!/^https:\/\/pd\.w\.org\/\d{4}\/\d\d\/[\w.-]+\.jpe?g$/i.test(original)) continue
    const artist = clean(author.name || author.slug)
    if (!knownAuthor(artist) || !title || !meta.camera || ![meta.aperture, meta.focal_length, meta.iso, meta.shutter_speed, meta.created_timestamp].every(v => Number(v) > 0)) continue
    results.push({
      id: 'wp' + entry.id, title, artist, source: entry.link, Model: clean(meta.camera),
      original, thumb: details.sizes?.medium?.source_url || entry['photo-thumbnail-url'], width, height,
      license: 'CC0 1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/'
    })
  }
  return results
}
