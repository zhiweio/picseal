/**
 * 干净水印帧捕获：bare 模式逐张截图（无海报 chrome），供 Blender 档案墙/幕布贴图。
 * 前置：pnpm dev 运行中。用法：pnpm tsx promo/scripts/capture-wm-frames.ts
 * 输出：art/promo_render/textures/<name>.png
 */
import { samplePath } from '../../src/lib/sample-ids'
import { chromium } from 'playwright'
import { mkdirSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'

const BASE = process.env.PROMO_BASE ?? 'http://localhost:3000'
const OUT = resolve(import.meta.dirname, '../../art/promo_render/textures')

const FRAMES: Array<{ name: string; sample: string; tpl: string }> = [
  { name: 'nikon-z-jellyfish', sample: samplePath('quetzal'), tpl: 'nikon-z' },
  { name: 'leica-nyc-card', sample: samplePath('lakeside'), tpl: 'card-shadow' },
  { name: 'fuji-mountain-blur', sample: samplePath('fuji'), tpl: 'card-blur' },
  { name: 'nikon-marathon-corner', sample: samplePath('balloon'), tpl: 'corner-minimal' },
  { name: 'leica-lake-caption', sample: samplePath('lakeside'), tpl: 'caption' },
  { name: 'fuji-redcar-banner', sample: samplePath('camel'), tpl: 'banner' },
  { name: 'nikon-concert-corner', sample: samplePath('concert'), tpl: 'corner-minimal' },
  { name: 'leica-storm-logo', sample: samplePath('eclipse'), tpl: 'center-logo' },
  { name: 'nikon-bike-z', sample: samplePath('skyline'), tpl: 'nikon-z' },
  { name: 'nikon-skyline-banner', sample: samplePath('lantern'), tpl: 'banner' }
]

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch()
  for (const f of FRAMES) {
    const page = await browser.newPage({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: 2 })
    await page.goto(
      `${BASE}/promo?bare=1&sample=${encodeURIComponent(f.sample)}&tpl=${f.tpl}`,
      { waitUntil: 'networkidle' }
    )
    await page.evaluate(() => document.fonts.ready)
    await page.waitForFunction('window.__promoReady === true', null, { timeout: 60_000 })
    await page.waitForTimeout(300)
    await page.locator('img').screenshot({ path: resolve(OUT, `${f.name}.png`) })
    // PNG → JPEG（Blender 贴图走 jpg，控制入库体积）
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', resolve(OUT, `${f.name}.png`), '-q:v', '2', resolve(OUT, `${f.name}.jpg`)])
    rmSync(resolve(OUT, `${f.name}.png`))
    console.log(`✓ ${f.name}`)
    await page.close()
  }
  await browser.close()
  console.log(`done -> ${OUT}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
