import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { cache, cached, request } from './http.mjs'
import { clean, knownAuthor, publicDomain, rejectedSubject } from './selection.mjs'

export async function goodFreePhoto(source) {
  if (!/^https:\/\/www\.goodfreephotos\.com\/[\w/-]+\.jpg\.php$/.test(source)) throw new Error('Invalid photo page')
  const key = createHash('sha256').update(source).digest('hex')
  const page = await cached(join(cache, 'search', key + '.html'), async () => (await request(source)).text())
  const html = page.toString()
  const title = clean(html.match(/<title>(.*?) image - Free stock photo/i)?.[1])
  const description = clean(html.match(/not pixelated\)\.(.*?)All free photos on this site are public domain/is)?.[1])
  const categories = clean(html.match(/<ul class="taglist">(.*?)<\/ul>/is)?.[1])
  const artist = clean(description.match(/Photo by (.*?)(?:\s*\. (?:A |An |The )|\.? Credit:|$)/i)?.[1]).replace(/\s+,/g, ',')
  if (!title || !knownAuthor(artist) || artist.length > 100 || rejectedSubject(title, description, categories, source)) return
  const original = html.match(/rel='license' about="(https:\/\/www\.goodfreephotos\.com\/albums\/[\w/-]+\.jpg)" href='https?:\/\/creativecommons\.org\/licenses\/publicdomain\/'><small>CC0 \/ Public Domain<\/small>/)?.[1]
  if (!original || !html.includes(`href="${original}"`)) return
  return { id: 'gfp' + key.slice(0, 8), title, artist, source, original, license: 'Public Domain', url: publicDomain }
}
