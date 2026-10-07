/**
 * 宣传片帧步进录制：GSAP 时间线逐帧 seek + 截图 → ffmpeg 合成 h264 + CC0 BGM。
 * 前置：pnpm dev 运行中。
 * 用法：pnpm tsx promo/scripts/record-promo.ts --aspect 16x9 [--fps 30]
 * 输出：promo/out/video/promo-<aspect>.mp4（无声，帧缓存 frames-<aspect>/ 成功后清理）
 */
import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'

const BASE = process.env.PROMO_BASE ?? 'http://localhost:3000'
const OUT_DIR = resolve(import.meta.dirname, '../out/video')

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? process.argv[i + 1]! : fallback
}

async function main(): Promise<void> {
  const aspect = arg('aspect', '16x9')
  const scene = arg('scene', 'promo')
  const fps = Number(arg('fps', '30'))
  const size = aspect === '9x16' ? { w: 1080, h: 1920 } : { w: 1920, h: 1080 }
  const framesDir = resolve(OUT_DIR, `frames-${scene}-${aspect}`)
  const silent = resolve(OUT_DIR, `${scene}-${aspect}-silent.mp4`)
  const finalPath = resolve(OUT_DIR, `${scene}-${aspect}.mp4`)
  if (process.argv.includes('--keep-frames') === false && existsSync(framesDir)) {
    rmSync(framesDir, { recursive: true, force: true })
  }
  mkdirSync(framesDir, { recursive: true })

  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: size.w, height: size.h }, deviceScaleFactor: 1 })
  page.on('pageerror', (e) => console.error('[pageerror]', String(e).slice(0, 300)))
  await page.goto(`${BASE}/promo?scene=${scene}&aspect=${aspect}&capture=1`, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForFunction('window.__promoReady === true', null, { timeout: 120_000 })
  const total = await page.evaluate<number>('window.__PROMO_FRAMES ?? 0')
  if (!total) throw new Error('capture protocol missing (__PROMO_FRAMES)')
  console.log(`recording ${scene} ${aspect}: ${total} frames @${fps}fps`)

  await page.evaluate(() => window.__seekFrame?.(0))
  await page.waitForTimeout(600)
  const t0 = Date.now()
  for (let n = 0; n < total; n++) {
    await page.evaluate((f) => window.__seekFrame?.(f), n)
    await page.screenshot({ path: resolve(framesDir, `${String(n).padStart(6, '0')}.png`), clip: { x: 0, y: 0, width: size.w, height: size.h } })
    if (n % 150 === 0) {
      const rate = (n + 1) / ((Date.now() - t0) / 1000)
      console.log(`  frame ${n}/${total} (${rate.toFixed(1)} fps)`)
    }
  }
  await browser.close()

  console.log('encoding video…')
  const dur = (total / fps).toFixed(3)
  // 无声成片：背景音乐由投放方后期自行添加
  execFileSync('ffmpeg', ['-y', '-framerate', String(fps), '-i', resolve(framesDir, '%06d.png'), '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-an', finalPath], { stdio: 'inherit' })
  rmSync(silent, { force: true })
  if (!process.argv.includes('--keep-frames')) rmSync(framesDir, { recursive: true, force: true })
  console.log(`done: ${finalPath} (${dur}s, silent)`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
