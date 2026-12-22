#!/usr/bin/env node
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { cache } from './samples/http.mjs'
import { wordpress } from './samples/wordpress.mjs'
import { largePhoto } from './samples/largephotos.mjs'
import { goodFreePhoto } from './samples/goodfreephotos.mjs'
import { develop } from './samples/jpeg.mjs'
import { checkCollection, credits } from './samples/selection.mjs'

const root = resolve(import.meta.dirname, '..')
const { values } = parseArgs({
  options: {
    min: { type: 'string', default: '120' },
    query: { type: 'string', multiple: true },
    camera: { type: 'string' },
    source: { type: 'string', multiple: true },
    limit: { type: 'string', default: '24' }
  }
})

function count(value) {
  if (!/^[1-9]\d*$/.test(value)) throw new Error(`Expected a positive count, got ${value}`)
  return Number(value)
}

async function fromPage(url) {
  if (url.startsWith('https://largephotos.net/')) return largePhoto(url)
  return goodFreePhoto(url)
}

async function discover() {
  const candidates = new Map()
  for (const url of values.source ?? []) {
    const p = await fromPage(url)
    if (p) candidates.set(p.id, p)
  }
  for (const search of values.query ?? []) {
    for (const p of await wordpress({ search, per_page: 100 })) candidates.set(p.id, p)
  }
  const limit = count(values.limit)
  const review = []
  for (const p of candidates.values()) {
    if (values.camera && p.Model && !p.Model.toLowerCase().includes(values.camera.toLowerCase())) continue
    try {
      const photo = await develop(p)
      if (values.camera && !photo.Model.toLowerCase().includes(values.camera.toLowerCase())) continue
      const source = p.id.startsWith('wp') ? p.id : p.source
      review.push({ source, sha256: photo.sha256, file: photo.file, artist: photo.artist, title: photo.title })
      if (review.length >= limit) break
    } catch (error) {
      console.warn(p.source, error.message)
    }
  }
  const path = join(cache, 'review.json')
  await writeFile(path, JSON.stringify(review, null, 2) + '\n')
  console.log(`候选 ${review.length} 张，供人工审片，未修改正式清单。\n${path}`)
}

// Only reviewed source identities can enter the release. Never silently substitute another photo.
async function rebuild() {
  const picks = JSON.parse(await readFile(join(import.meta.dirname, 'samples/picks.json'), 'utf8'))
  if (!Array.isArray(picks) || picks.length < count(values.min)) throw new Error('Not enough reviewed photos')
  const entries = new Map()
  const ids = []
  const roles = new Map()
  for (const { source, sha256, role } of picks) {
    if (!/^[a-f0-9]{64}$/.test(sha256) || typeof source !== 'string') throw new Error('Invalid source pin')
    if (role) {
      if (!/^[a-z]+$/.test(role) || roles.has(role)) throw new Error('Invalid or duplicate featured role')
      roles.set(role, sha256)
    }
    if (/^wp\d+$/.test(source)) ids.push(source.slice(2))
    else entries.set(source, await fromPage(source))
  }
  if (roles.size !== 20) throw new Error('Expected a 20-photo featured roll')
  while (ids.length) {
    const batch = ids.splice(0, 30)
    const pages = await wordpress({ include: batch.join(','), per_page: batch.length })
    for (const page of pages) entries.set(page.id, page)
  }
  const photos = []
  const queue = [...picks]
  await Promise.all(Array.from({ length: 3 }, async () => {
    while (queue.length) {
      const { source, sha256 } = queue.shift()
      const photo = entries.get(source)
      if (!photo) throw new Error(`Source unavailable or no longer eligible: ${source}`)
      try {
        photos.push(await develop({ ...photo, sha256 }))
      } catch (error) {
        throw new Error(`${source}: ${error.message}`, { cause: error })
      }
    }
  }))
  checkCollection(photos)
  const byHash = new Map(photos.map(p => [p.sha256, p]))
  const featured = { ids: {}, labels: {} }
  for (const [role, hash] of roles) {
    const photo = byHash.get(hash)
    featured.ids[role] = photo.file.slice(0, -4)
    if (role === 'lakeside' || role === 'quetzal') featured.labels[role] = photo.label
  }
  photos.sort((a, b) => a.DateTimeOriginal.localeCompare(b.DateTimeOriginal) || a.file.localeCompare(b.file))
  const manifest = photos.map(({ file }) => ({ id: file.slice(0, -4), file }))
  const listing = join(root, 'public/samples/manifest.json')
  const credit = join(root, 'CREDITS.md')
  const roll = join(root, 'src/lib/featured-samples.json')
  await writeFile(roll + '.tmp', JSON.stringify(featured, null, 2) + '\n')
  await writeFile(credit + '.tmp', credits(photos))
  await writeFile(listing + '.tmp', JSON.stringify(manifest, null, 2) + '\n')
  await rename(roll + '.tmp', roll)
  await rename(credit + '.tmp', credit)
  await rename(listing + '.tmp', listing)
  const total = photos.reduce((n, p) => n + p.bytes, 0)
  console.log(`${photos.length} 张，${(total / 1048576).toFixed(2)} MiB，EXIF 双重校验 100%`)
  console.log('竖幅', photos.filter(p => p.height > p.width).length, '固定镜头补齐', photos.filter(p => p.inferred).length)
  console.log('品牌', Object.fromEntries(Object.entries(Object.groupBy(photos, p => p.brand)).map(([k, v]) => [k, v.length])))
}

await mkdir(cache, { recursive: true })
if (values.query || values.source) await discover()
else if (values.camera) throw new Error('--camera needs --query or --source')
else await rebuild()
