/**
 * 海报批量渲染：逐张打开 /promo?poster=<id>，等待真实水印渲染与字体就绪后截图。
 * 前置：pnpm dev 已在 localhost:3000 运行。
 * 用法：pnpm tsx promo/scripts/render-posters.ts [--only id1,id2]
 * 输出：promo/out/posters/<id>.png（deviceScaleFactor=2，2 倍图）
 */
import { chromium, type Browser } from 'playwright'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const BASE = process.env.PROMO_BASE ?? 'http://localhost:3000'
const OUT = resolve(import.meta.dirname, '../out/posters')

interface Def {
  id: string
  w: number
  h: number
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch()
  const probe = await browser.newPage()
  await probe.goto(`${BASE}/promo`, { waitUntil: 'networkidle' })
  const defs = await probe.evaluate<Def[]>(() => window.__PROMO_POSTERS ?? [])
  await probe.close()
  if (defs.length === 0) throw new Error(`注册表为空——检查 ${BASE}/promo 是否正常渲染`)

  const only = process.argv.includes('--only')
    ? process.argv[process.argv.indexOf('--only') + 1]!.split(',')
    : null
  const targets = only ? defs.filter((d) => only.includes(d.id)) : defs
  if (targets.length === 0) throw new Error('no posters matched --only')

  for (const { id, w, h } of targets) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        await captureOne(browser, id, w, h)
        break
      } catch (err) {
        if (attempt === 3) throw err
        console.warn(`retry ${id} (attempt ${attempt} failed: ${(err as Error).message.split('\n')[0]})`)
      }
    }
    console.log(`✓ ${id} (${w}×${h} @2x)`)
  }
  await browser.close()
  console.log(`done: ${targets.length} posters -> ${OUT}`)
}

async function captureOne(browser: Browser, id: string, w: number, h: number): Promise<void> {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 })
  await page.goto(`${BASE}/promo?poster=${id}`, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  // 真实渲染管线（样片拉取 + 水印合成）就绪信号
  await page.waitForFunction('window.__promoReady === true', null, { timeout: 60_000 })
  await page.waitForTimeout(400)
  await page.screenshot({ path: resolve(OUT, `${id}.png`), clip: { x: 0, y: 0, width: w, height: h } })
  await page.close()
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
