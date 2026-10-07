/**
 * 使用教程录制：Playwright 驱动 studio 真实操作 + 虚拟光标，录 webm 后由 post-usage.ts 后期。
 * 前置：pnpm dev 运行中。用法：pnpm tsx promo/scripts/record-usage.ts
 * 输出：promo/out/video/usage-raw.webm
 */
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const BASE = process.env.PROMO_BASE ?? 'http://localhost:3000'
const OUT_DIR = resolve(import.meta.dirname, '../out/video')

/** 步骤时间线：录制时同步记录，供后期字幕精确对位 */
const timeline: Array<{ step: string; zh: string; en: string; t0: number; t1: number }> = []
const T0 = Date.now()
function mark(step: string, zh: string, en: string): void {
  if (timeline.length) timeline[timeline.length - 1]!.t1 = Date.now() - T0
  timeline.push({ step, zh, en, t0: Date.now() - T0, t1: 0 })
}

const SAMPLES = [
  'nikon-z-8-04', 'nikon-z-8-01', 'nikon-z-6-iii-09', 'nikon-z-6-iii-05',
  'nikon-d850-06', 'nikon-d850-12', 'nikon-d780-03', 'nikon-z-8-15'
].map((f) => resolve(import.meta.dirname, `../../public/samples/${f}.jpg`))

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/** 虚拟光标：注入一个终端方块光标，平滑滑向目标中心，再执行真实鼠标事件 */
async function installCursor(page: import('playwright').Page): Promise<void> {
  await page.evaluate(() => {
    const el = document.createElement('div')
    el.id = 'promo-cursor'
    el.style.cssText =
      'position:fixed;z-index:99999;width:18px;height:18px;pointer-events:none;' +
      'border:2px solid #d9ad7d;background:rgba(217,173,125,.35);transform:translate(-50%,-50%);' +
      'transition:left .45s cubic-bezier(.22,1,.36,1),top .45s cubic-bezier(.22,1,.36,1);left:40px;top:40px'
    document.body.appendChild(el)
  })
}

async function glide(page: import('playwright').Page, x: number, y: number): Promise<void> {
  await page.evaluate(
    ([x, y]) => {
      const el = document.getElementById('promo-cursor')
      if (el) {
        el.style.left = `${x}px`
        el.style.top = `${y}px`
      }
    },
    [x, y]
  )
  await sleep(500)
}

async function glideTo(page: import('playwright').Page, locator: import('playwright').Locator): Promise<void> {
  const box = await locator.boundingBox()
  if (!box) throw new Error('target not visible for cursor glide')
  await glide(page, box.x + box.width / 2, box.y + box.height / 2)
}

async function main(): Promise<void> {
  mkdirSync(OUT_DIR, { recursive: true })
  const browser = await chromium.launch()
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    recordVideo: { dir: OUT_DIR, size: { width: 1920, height: 1080 } }
  })
  const page = await context.newPage()
  page.on('pageerror', (e) => console.error('[pageerror]', String(e).slice(0, 200)))

  await page.goto(`${BASE}/zh/studio`, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await installCursor(page)
  await sleep(1200)

  // 1. 导入一卷尼康样片
  mark('import', '拖入一卷尼康样片', 'Drop a roll of Nikon shots')
  const fileInput = page.locator('input[type="file"][accept*="image/jpeg"]').first()
  await glide(page, 960, 520)
  await fileInput.setInputFiles(SAMPLES)
  await sleep(3500)

  // 2. 选「Z 字红标」模板
  mark('template', '选「Z 字红标」模板 · 官方 Z 字形', 'Pick the "Z Mark" preset — official Z glyph')
  const zTemplate = page.getByText('Z 字红标', { exact: false }).first()
  await glideTo(page, zTemplate)
  const zBox = await zTemplate.boundingBox()
  if (zBox) await page.mouse.click(zBox.x + zBox.width / 2, zBox.y + zBox.height / 2)
  await sleep(2500)

  // 3. 翻两张样片看效果
  mark('flip', '←/→ 翻帧 · 实时预览', 'Flip frames with arrow keys — live preview')
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press('ArrowRight')
    await sleep(1600)
  }

  // 4. A/B 对比 + 拖动分割线
  mark('ab', 'A/B 对比：原片 vs 出片', 'A/B compare: original vs output')
  const abBtn = page.getByRole('button', { name: 'A/B' }).first()
  await glideTo(page, abBtn)
  const abBox = await abBtn.boundingBox()
  if (abBox) await page.mouse.click(abBox.x + abBox.width / 2, abBox.y + abBox.height / 2)
  await sleep(1200)
  const slider = page.locator('input[type="range"][aria-label="compare"]')
  if (await slider.count()) {
    const sb = await slider.boundingBox()
    if (sb) {
      const y = sb.y + sb.height / 2
      await page.mouse.move(sb.x + (sb.width * 55) / 100, y)
      await page.mouse.down()
      for (let i = 0; i <= 12; i++) {
        await page.mouse.move(sb.x + (sb.width * (55 - i * 3.4)) / 100, y)
        await sleep(90)
      }
      await page.mouse.up()
    }
  }
  await sleep(1800)

  // 5. 批量渲染整卷（TopBar「输出 ↵」打开 RunPanel → 点「开始处理」）
  mark('batch', '以此配置处理全部照片 · 流式打包', 'Process all frames · streaming ZIP')
  const batchBtn = page.getByRole('button', { name: /输出|DELIVERY|Process all/ }).first()
  await glideTo(page, batchBtn)
  const bBox = await batchBtn.boundingBox()
  if (bBox) await page.mouse.click(bBox.x + bBox.width / 2, bBox.y + bBox.height / 2)
  await sleep(1400)
  const startBtn = page.getByRole('button', { name: /开始处理|Start/ }).first()
  if (await startBtn.count()) {
    await glideTo(page, startBtn)
    const sBox = await startBtn.boundingBox()
    if (sBox) await page.mouse.click(sBox.x + sBox.width / 2, sBox.y + sBox.height / 2)
  }
  // 等 RunPanel 跑完（8 张并行渲染）出现下载按钮
  const dl = page.getByText('打包下载 ZIP', { exact: false }).first()
  await dl.waitFor({ state: 'visible', timeout: 30_000 }).catch(() => undefined)
  await sleep(1200)
  // 6. 打包下载 ZIP
  mark('download', '打包下载 ZIP · EXIF 完整保留', 'Download ZIP — EXIF fully preserved')
  if (await dl.count()) {
    await glideTo(page, dl)
    const dlBox = await dl.boundingBox()
    if (dlBox) {
      const [download] = await Promise.all([
        page.waitForEvent('download', { timeout: 20_000 }).catch(() => null),
        page.mouse.click(dlBox.x + dlBox.width / 2, dlBox.y + dlBox.height / 2)
      ])
      if (download) await download.saveAs(resolve(OUT_DIR, 'usage-export.zip')).catch(() => undefined)
    }
  }
  await sleep(1500)
  timeline[timeline.length - 1]!.t1 = Date.now() - T0

  writeFileSync(resolve(OUT_DIR, 'usage-timeline.json'), JSON.stringify(timeline, null, 2))
  await context.close() // flush webm
  await browser.close()
  console.log(`done: timeline(${timeline.length} steps) -> ${resolve(OUT_DIR, 'usage-timeline.json')}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
