import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

export const cache = join(import.meta.dirname, '../../.cache/samples')
const agent = 'picseal-samples/2.0 (https://github.com/zhiweio/picseal)'
const next = new Map()
export async function request(url, headers = {}) {
  for (let attempt = 0; ; attempt++) {
    const host = new URL(url).hostname
    const start = Math.max(Date.now(), next.get(host) ?? 0)
    next.set(host, start + (host === 'pd.w.org' ? 350 : 1100))
    await sleep(Math.max(0, start - Date.now()))
    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': agent, ...headers },
        signal: AbortSignal.timeout(120_000)
      })
      if (response.ok) return response
      await response.body?.cancel()
      if (response.status < 500 && response.status !== 429) throw new RangeError(`HTTP ${response.status}`)
      const retry = Number(response.headers.get('Retry-After')) || 0
      next.set(host, Math.max(next.get(host), Date.now() + 1000 * retry))
      throw new Error(`HTTP ${response.status}`)
    } catch (error) {
      if (attempt >= 3 || error instanceof RangeError) throw error
      console.warn(`${error.message}, retrying`)
      await sleep(3000 * 2 ** attempt)
    }
  }
}

export async function cached(file, produce) {
  try {
    return await readFile(file)
  } catch (err) {
    if (err.code !== 'ENOENT') throw err
  }
  await mkdir(dirname(file), { recursive: true })
  const data = await produce()
  await writeFile(file, data)
  return data
}
