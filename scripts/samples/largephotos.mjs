import { join } from 'node:path'
import { cache, cached, request } from './http.mjs'
import { clean, knownAuthor, rejectedSubject } from './selection.mjs'

export async function largePhoto(url) {
  const slug = /^https:\/\/largephotos\.net\/p\/([a-z0-9-]+)\/$/.exec(url)?.[1]
  if (!slug) throw new Error('Invalid Largephotos page')
  const page = await cached(join(cache, 'search', slug + '.html'), async () => (await request(url)).text())
  const html = page.toString()
  const schema = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)]
    .map(m => JSON.parse(m[1])).find(s => s['@type'] === 'ImageObject')
  const id = html.match(/data-base="https:\/\/largephotos\.net\/lp-download\/(\d+)\/"/)?.[1]
  const size = html.match(/data-size="original" data-info="(\d+) × (\d+) px/)
  if (!id || !size || !(Math.max(+size[1], +size[2]) >= 2400)) return
  if (!schema || schema.license !== 'https://creativecommons.org/publicdomain/zero/1.0/' || schema.url !== url) return
  const tags = [...html.matchAll(/class="lp-tag[^"]*"[^>]*>([^<]+)/g)].map(m => m[1])
  const artist = clean(schema.creditText)
  if (!knownAuthor(artist) || rejectedSubject(schema.name, schema.description, ...tags)) return
  return {
    id: 'lp' + id, title: clean(schema.name), artist, source: url,
    original: `https://largephotos.net/lp-download/${id}/original/`, thumb: schema.thumbnailUrl,
    width: +size[1], height: +size[2], license: 'CC0 1.0', url: schema.license
  }
}
