#!/usr/bin/env node
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { require } from 'tsx/cjs/api'
import { digest, verify } from './samples/jpeg.mjs'
import { cache } from './samples/http.mjs'

const { mediaUrl } = require('../src/core/media-url.ts', import.meta.url)
const list = JSON.parse(await readFile(join(import.meta.dirname, '../public/samples/manifest.json')))
const queue = [...list]
const results = []

async function download(file) {
  const url = mediaUrl('/samples/' + file)
  const res = await fetch(url, {
    headers: { Origin: 'https://picseal.zhiweio.me' },
    signal: AbortSignal.timeout(30000)
  })
  const policy = res.headers.get('cache-control')?.toLowerCase().split(/,\s*/) ?? []
  if (res.status !== 200 || res.headers.get('access-control-allow-origin') !== '*' ||
      res.headers.get('content-type') !== 'image/jpeg' ||
      !['public', 'max-age=31536000', 'immutable'].every(p => policy.includes(p))) {
    await res.body?.cancel()
    throw new Error(`${url} HTTP ${res.status} ${policy} CORS ${res.headers.get('access-control-allow-origin')}`)
  }
  const bytes = Buffer.from(await res.arrayBuffer())
  const local = await readFile(join(cache, file)).catch(error => {
    if (error.code !== 'ENOENT') throw error
  })
  if ((local && !local.equals(bytes)) || !file.endsWith(`-${digest(bytes).slice(0, 8)}.jpg`)) {
    throw new Error(`Unexpected bytes at ${url}`)
  }
  const meta = await verify(bytes)
  return { file, ...meta, sha256: digest(bytes), bytes: bytes.length }
}

await Promise.all(Array.from({ length: 5 }, async () => {
  while (queue.length) {
    const { file } = queue.shift()
    if (!/^[\w-]+-[a-f0-9]{8}\.jpg$/.test(file)) throw new Error('Invalid sample key')
    for (let attempt = 0; ; attempt++) {
      try {
        const result = await download(file)
        results.push(result)
        console.log(file, result.Model, result.LensModel, result.DateTimeOriginal, result.sha256)
        break
      } catch (error) {
        if (attempt >= 2) throw error
        await wait(1000 * 2 ** attempt)
      }
    }
  }
}))
if (!results.length) throw new Error('Empty manifest')
console.log(`${results.length}/${list.length} HTTP 200, image/jpeg, CORS *, immutable 1y, SHA-256, 1600px, EXIF OK`)
