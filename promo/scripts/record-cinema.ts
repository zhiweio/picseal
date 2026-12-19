/**
 * 放映室真实录屏：驱动 /zh/cinema 完成装片 → 挑片 → 预览（boot 仪式 + 白日梦想家片头）→
 * 生成并下载（捕获产品真实成片 MP4）。recordVideo 全程录制。
 * 用法：pnpm tsx promo/scripts/record-cinema.ts
 * 输出：promo/out/video/cinema-real-raw.webm + cinema-real-film.mp4（产品导出件）
 */
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync, readdirSync, statSync } from 'node:fs'
import { resolve } from 'node:path'

const BASE = process.env.PROMO_BASE ?? 'http://localhost:3000'
const OUT_DIR = resolve(import.meta.dirname, '../out/video')

const SAMPLES = [
  'nikon-z-8-04', 'nikon-z-8-01', 'nikon-z-6-iii-09', 'nikon-z-6-iii-05',
  'nikon-d850-06', 'nikon-d850-12', 'nikon-d780-03', 'nikon-z-8-15',
  'nikon-d850-03', 'nikon-d850-04', 'nikon-d850-05', 'nikon-d780-04',
  'nikon-z-6-iii-12', 'nikon-d850-07', 'nikon-d850-08', 'nikon-z-8-16',
  'nikon-d850-09', 'nikon-d780-03', 'nikon-z-6-iii-05', 'nikon-z-8-04'
].map((f) => resolve(import.meta.dirname, `../../public/samples/${f}.jpg`))

const timeline: Array<{ step: string; zh: string; en: string; t0: number; t1: number }> = []
const T0 = Date.now()
const mark = (step: string, zh: string, en: string): void => {
  if (timeline.length) timeline[timeline.length - 1]!.t1 = Date.now() - T0
  timeline.push({ step, zh, en, t0: Date.now() - T0, t1: 0 })
}
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

async function installCursor(page: import('playwright').Page): Promise<void> {
  await page.evaluate(() => {
    const el = document.createElement('div')
    el.id = 'promo-cursor'
    el.style.cssText =
      'position:fixed;z-index:99999;width:18px;height:18px;pointer-events:none;' +
      'border:2px solid #e01f26;background:rgba(224,31,38,.35);transform:translate(-50%,-50%);' +
      'transition:left .45s cubic-bezier(.22,1,.36,1),top .45s cubic-bezier(.22,1,.36,1);left:40px;top:40px'
    document.body.appendChild(el)
  })
}

async function glideTo(page: import('playwright').Page, locator: import('playwright').Locator): Promise<void> {
  const box = await locator.boundingBox()
  if (!box) throw new Error('target not visible')
  await page.evaluate(
    ([x, y]) => {
      const el = document.getElementById('promo-cursor')
      if (el) {
        el.style.left = `${x}px`
        el.style.top = `${y}px`
      }
    },
    [box.x + box.width / 2, box.y + box.height / 2]
  )
  await sleep(500)
}

async function main(): Promise<void> {
  mkdirSync(OUT_DIR, { recursive: true })
  const browser = await chromium.launch({ headless: false })
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    recordVideo: { dir: OUT_DIR, size: { width: 1920, height: 1080 } }
  })
  const page = await context.newPage()
  page.on('pageerror', (e) => console.error('[pageerror]', String(e).slice(0, 200)))

  await page.goto(`${BASE}/zh/cinema`, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await installCursor(page)
  await sleep(1500)

  // 1. 空状态装片
  mark('load', '拖入一卷尼康照片', 'Drop a roll of Nikon shots')
  await page.setInputFiles('input[type="file"][accept*="image/jpeg"]', SAMPLES)
  await sleep(5000)

  // 2. 挑片：自动预选 → 确认
  mark('pick', '挑选 16–48 张 / 自动按拍摄时间预选', 'Pick 16–48 frames — auto-preselected by capture time')
  const pickBtn = page.getByRole('button', { name: '挑选照片' })
  await glideTo(page, pickBtn)
  await pickBtn.click()
  await sleep(1800)
  const confirm = page.getByText(/确认 \d+ 张/)
  await glideTo(page, confirm)
  await confirm.click()
  await sleep(1500)

  // 3. 预览放映：boot 仪式 + 片头（白日梦想家）在幕布上开播
  mark('preview', '预览放映 / 放映机开机仪式', 'Preview — projector boot ceremony')
  const previewBtn = page.getByRole('button', { name: '预览放映' })
  await glideTo(page, previewBtn)
  await previewBtn.click()
  // 等进入 busy（停止按钮出现，说明 boot 开始/预渲染完成）
  await page.getByRole('button', { name: '停止' }).waitFor({ state: 'visible', timeout: 60_000 })
  await sleep(6000) // boot 仪式 4.45s + 片头开场
  mark('intro', '《白日梦想家》开场片段 / 尼康作品集同款', 'The Secret Life of Walter Mitty opening')
  await sleep(9000) // 片头继续在幕布上播放
  const stopBtn = page.getByRole('button', { name: '停止' })
  await glideTo(page, stopBtn)
  await stopBtn.click()
  await sleep(1500)

  // 4. 生成并下载：真实成片（片头 + 配乐 + 水印帧 + FIN 红卡）
  mark('export', '生成并下载 / 直出 1080p MP4', 'Render & download — 1080p MP4')
  const downloadPromise = page
    .waitForEvent('download', { timeout: 300_000 })
    .then(async (d) => {
      await d.saveAs(resolve(OUT_DIR, 'cinema-real-film.mp4'))
      console.log('product film captured')
      return true
    })
    .catch(() => {
      console.warn('download event not caught — 将仅用录屏素材')
      return false
    })
  const recordBtn = page.getByRole('button', { name: '生成并下载' })
  await glideTo(page, recordBtn)
  await recordBtn.click()
  await downloadPromise
  await sleep(3000)
  timeline[timeline.length - 1]!.t1 = Date.now() - T0

  writeFileSync(resolve(OUT_DIR, 'cinema-real-timeline.json'), JSON.stringify(timeline, null, 2))
  await context.close()
  await browser.close()
  console.log(`done: timeline(${timeline.length} steps)`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
