#!/usr/bin/env node
/**
 * 同步演示媒体到 Cloudflare R2 —— 样片 / 水印字体 / 品牌 logo / 放映室影音 / BGM / GLB。
 * 凭据从环境变量或 .env.r2 读取（CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID / R2_BUCKET），
 * 走 Cloudflare REST 对象端点 + API token Bearer 认证（S3 端点需 SigV4 签名，不适用），零外部依赖。
 *
 * 用法：
 *   pnpm sync:media            # dry-run，仅列出将要上传的对象与元数据
 *   pnpm sync:media --apply    # 实际上传（远端 ETag == 本地 MD5 时跳过）
 *   pnpm sync:media --samples-only --apply   # 只发布当前清单引用的成片，最后更新清单备份
 *   pnpm sync:media --prune-samples         # 独立清理步骤，先验证整批远端对象，加 --apply 生效
 *   pnpm sync:media --only assets/photo-case.glb  # 仅匹配指定本地文件，--only 可重复
 *
 * 缓存策略与 docs/media-cdn.md 一致：
 *   媒体文件 immutable 一年；manifest.json / CREDITS.md 走 no-cache 保新鲜。
 *   内容更新必须换文件名（项目既有规则），否则 CDN 与浏览器都不会取新资源。
 */

import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { readFile, readdir, stat } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PUBLIC = join(ROOT, 'public')

/** 纳入同步的目录（桶内 key 与 public/ 下相对路径一一对应） */
const SYNC_DIRS = ['samples', 'fonts', 'brands', 'cinema', 'audio', 'assets']
const SKIP_FILES = new Set(['.DS_Store'])

/** 需要保持新鲜的清单/署名文件：CDN 不缓存，每次回源校验 */
function isNoCache(key) {
  return key === 'samples/manifest.json' || key.endsWith('/CREDITS.md')
}

const CONTENT_TYPES = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.otf': 'font/otf',
  '.ttf': 'font/ttf',
  '.mp4': 'video/mp4',
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.glb': 'model/gltf-binary',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
}

const {
  values: { apply, force, only, 'samples-only': samplesOnly, 'prune-samples': prune }
} = parseArgs({
  options: {
    apply: { type: 'boolean' },
    force: { type: 'boolean' },
    'samples-only': { type: 'boolean' },
    'prune-samples': { type: 'boolean' },
    only: { type: 'string', multiple: true }
  }
})

if ([Boolean(only), samplesOnly, prune].filter(Boolean).length > 1 || (prune && force)) {
  throw new Error('--only, --samples-only and --prune-samples are separate modes. Pruning cannot use --force.')
}

/* ── 凭据：进程 env 优先，其次 .env.r2（本地私密文件，gitignore） ── */
function loadEnvFile(path) {
  const vars = {}
  try {
    for (const line of readFileSync(path, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)
      if (m) vars[m[1]] = m[2]
    }
  } catch {
    /* 文件不存在时仅用进程 env */
  }
  return vars
}

const envFile = loadEnvFile(join(ROOT, '.env.r2'))
const TOKEN = process.env.CLOUDFLARE_API_TOKEN ?? envFile.CLOUDFLARE_API_TOKEN
const ACCOUNT = process.env.CLOUDFLARE_ACCOUNT_ID ?? envFile.CLOUDFLARE_ACCOUNT_ID
const BUCKET = process.env.R2_BUCKET ?? envFile.R2_BUCKET ?? 'picseal-media'

if (!TOKEN || !ACCOUNT) {
  console.error('缺少 CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID（写入 .env.r2 或导出到环境）')
  process.exit(1)
}

const API = 'https://api.cloudflare.com/client/v4'

function objectUrl(key) {
  return `${API}/accounts/${ACCOUNT}/r2/buckets/${BUCKET}/objects/${encodeURIComponent(key)}`
}

/** 拉取桶内对象的 ETag 和 HTTP 元数据（分页遍历；ETag 即单段 PUT 的 MD5） */
async function remoteObjects() {
  const map = new Map()
  let cursor = ''
  for (;;) {
    const url =
      `${API}/accounts/${ACCOUNT}/r2/buckets/${BUCKET}/objects?per_page=1000` +
      (cursor ? `&cursor=${encodeURIComponent(cursor)}` : '')
    const res = await fetch(url, { headers: { Authorization: `Bearer ${TOKEN}` } })
    if (!res.ok) throw new Error(`list objects HTTP ${res.status}`)
    const body = await res.json()
    if (!body.success) throw new Error(`list objects failed: ${JSON.stringify(body.errors)}`)
    for (const obj of body.result ?? []) map.set(obj.key, { etag: obj.etag?.replace(/"/g, ''), ...obj.http_metadata })
    cursor = body.result_info?.cursor ?? ''
    if (!cursor) return map
  }
}

/* ── 收集文件 ── */
async function walk(dir) {
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (SKIP_FILES.has(entry.name)) continue
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...(await walk(full)))
    else if (entry.isFile()) out.push(full)
  }
  return out
}

const MANIFEST = 'samples/manifest.json'
const manifestFile = join(PUBLIC, MANIFEST)
const paths = new Map()
const wantsSamples = !only || only.some(key => key.startsWith('samples/'))

if (!samplesOnly && !prune) {
  for (const dir of SYNC_DIRS) {
    if (dir === 'samples') continue
    for (const file of await walk(join(PUBLIC, dir))) {
      paths.set(relative(PUBLIC, file).replaceAll('\\', '/'), file)
    }
  }
}

if (wantsSamples) {
  const manifest = JSON.parse(await readFile(manifestFile, 'utf8'))
  const required = new Set()
  if (!Array.isArray(manifest) || !manifest.length) throw new Error('Empty sample manifest')
  for (const entry of manifest) {
    if (!/^[\w-]+-[a-f0-9]{8}\.jpg$/.test(entry.file) || entry.id + '.jpg' !== entry.file || required.has(entry.file)) {
      throw new Error('Invalid or duplicate sample in manifest')
    }
    required.add(entry.file)
  }
  const local = new Map()
  for (const dir of [join(ROOT, '.cache/samples'), join(PUBLIC, 'samples')]) {
    const entries = await readdir(dir, { withFileTypes: true }).catch(error => {
      if (error.code === 'ENOENT') return []
      throw error
    })
    for (const entry of entries) {
      if (entry.isFile() && required.has(entry.name)) local.set('samples/' + entry.name, join(dir, entry.name))
    }
  }
  if (local.size === required.size) {
    for (const [key, file] of local) paths.set(key, file)
    paths.set(MANIFEST, manifestFile)
  } else if (samplesOnly || prune || only?.includes(MANIFEST)) {
    throw new Error(`Incomplete sample cache (${local.size}/${required.size}), run pnpm samples:fetch first`)
  } else if (only) {
    for (const [key, file] of local) paths.set(key, file)
  } else {
    console.log(`跳过样片和清单备份（本地 ${local.size}/${required.size}），继续同步其他媒体`)
  }
}
const selected = new Set(only ?? paths.keys())
for (const path of selected) {
  if (!paths.has(path)) throw new Error(`Unknown media path: ${path}`)
}

function extOf(path) {
  const i = path.lastIndexOf('.')
  return i < 0 ? '' : path.slice(i).toLowerCase()
}

function cacheControlFor(key) {
  return isNoCache(key) ? 'no-cache' : 'public, max-age=31536000, immutable'
}

function contentTypeFor(key) {
  return CONTENT_TYPES[extOf(key)] ?? 'application/octet-stream'
}

async function uploadOne(job) {
  let lastErr
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(objectUrl(job.key), {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${TOKEN}`,
          'Content-Type': job.contentType,
          'Cache-Control': job.cacheControl
        },
        body: job.buffer
      })
      if (res.ok) return
      lastErr = new Error(`HTTP ${res.status} ${res.statusText} ${(await res.text()).slice(0, 200)}`)
      // 4xx（除 429）重试无意义，直接失败
      if (res.status >= 400 && res.status < 500 && res.status !== 429) break
    } catch (err) {
      lastErr = err
    }
    await new Promise((r) => setTimeout(r, attempt * 1000))
  }
  throw lastErr
}

/* ── 主流程 ── */
const jobs = []
let totalBytes = 0
for (const path of selected) {
  const file = paths.get(path)
  const buffer = await readFile(file)
  // Preserve the previous production mesh. R2 keys ignore query strings.
  const key =
    path === 'assets/photo-case.glb'
      ? `assets/photo-case.${createHash('sha256').update(buffer).digest('hex').slice(0, 12)}.glb`
      : path
  if (key.startsWith('samples/') && key.endsWith('.jpg')) {
    const hash = createHash('sha256').update(buffer).digest('hex').slice(0, 8)
    if (!key.endsWith('-' + hash + '.jpg')) throw new Error(`Sample hash mismatch: ${key}`)
  }
  const md5 = createHash('md5').update(buffer).digest('hex')
  const info = await stat(file)
  totalBytes += info.size
  jobs.push({
    key,
    file,
    buffer,
    md5,
    size: info.size,
    contentType: contentTypeFor(key),
    cacheControl: cacheControlFor(key)
  })
}

function matches(objects, job) {
  const stored = objects.get(job.key)
  if (stored?.etag !== job.md5) return false
  return !job.key.startsWith('samples/') ||
    (stored.cacheControl === job.cacheControl && stored.contentType === job.contentType)
}

async function runBatch(items, action) {
  const queue = [...items]
  const errors = []
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let item; (item = queue.shift()); ) {
      try {
        await action(item)
        console.log(item.key)
      } catch (error) {
        errors.push(`${item.key}: ${error.message}`)
      }
    }
  }))
  if (errors.length) throw new Error(errors.join('\n'))
}

const remote = force ? new Map() : await remoteObjects()
const pending = jobs.filter(job => !matches(remote, job))
console.log(`桶 ${BUCKET}，检查 ${jobs.length} 个对象，共 ${(totalBytes / 1048576).toFixed(1)} MiB`)

if (prune) {
  if (pending.length) throw new Error(`远端有 ${pending.length} 个样片或清单不匹配，停止清理`)
  const stale = [...remote.keys()]
    .filter(key => /^samples\/[^/]+\.jpg$/i.test(key) && !selected.has(key))
    .map(key => ({ key }))
  console.log(`${apply ? '删除' : '预览删除'} ${stale.length} 个旧样片`)
  if (!apply) for (const { key } of stale) console.log('[dry] ' + key)
  else if (stale.length) {
    await runBatch(stale, async ({ key }) => {
      const response = await fetch(objectUrl(key), {
        method: 'DELETE', headers: { Authorization: `Bearer ${TOKEN}` }
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
    })
    const after = await remoteObjects()
    if (jobs.some(job => !matches(after, job)) || stale.some(({ key }) => after.has(key))) {
      throw new Error('样片清理后的远端复核失败')
    }
  }
} else if (!apply) {
  for (const job of pending) console.log(`[dry] ${job.key}  ${job.contentType}  ${job.cacheControl}`)
  console.log(`待上传 ${pending.length} 个对象。加 --apply 实际执行。`)
} else {
  await runBatch(pending.filter(job => job.key !== MANIFEST), uploadOne)
  const manifest = pending.find(job => job.key === MANIFEST)
  if (manifest) await uploadOne(manifest)
  if (pending.length) {
    const after = await remoteObjects()
    const failed = jobs.filter(job => !matches(after, job))
    if (failed.length) throw new Error('远端复核失败: ' + failed.map(job => job.key).join(', '))
  }
  console.log(`上传 ${pending.length}，已一致 ${jobs.length - pending.length}。`)
}
