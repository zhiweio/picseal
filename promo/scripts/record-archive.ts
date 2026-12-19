/**
 * 个人档案馆真实录屏：landing 档案墙巡览 → 解密检视 → 主题切换 → 档案征集 160 张 → 入馆 → 墙重建。
 * 用法：pnpm tsx promo/scripts/record-archive.ts
 * 输出：promo/out/video/archive-real-raw.webm + archive-real-timeline.json
 */
import { chromium } from 'playwright'
import { mkdirSync, writeFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'

const BASE = process.env.PROMO_BASE ?? 'http://localhost:3000'
const OUT_DIR = resolve(import.meta.dirname, '../out/video')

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
  await sleep(520)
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

  await page.goto(`${BASE}/zh`, { waitUntil: 'networkidle' })
  await page.evaluate(() => document.fonts.ready)
  await installCursor(page)
  await sleep(6500) // 档案墙入场 reveal（导航解锁前不交互）

  // 1. 巡览：方向键滑墙
  mark('browse', '滚动巡览档案墙', 'Browse the archive wall')
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('ArrowRight')
    await sleep(1500)
  }
  await page.keyboard.press('ArrowDown')
  await sleep(1500)

  // 2. 解密检视：点击聚焦帧（居中）
  mark('decrypt', '点击单帧 / 毛玻璃解密', 'Click a frame — glass decryption')
  await glide(page, 960, 540)
  await page.mouse.click(960, 540)
  await sleep(6500) // 解密 3.63s + 详情面板呈现
  await page.keyboard.press('Escape')
  await sleep(1400)

  // 3. 再巡览 + 再解密一帧
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('ArrowUp')
  await sleep(1600)
  mark('decrypt2', '每一帧都带着完整出处', 'Every frame carries its provenance')
  await glide(page, 960, 540)
  await page.mouse.click(960, 540)
  await sleep(6500)
  await page.keyboard.press('Escape')
  await sleep(1200)

  // 4. 夜→昼→夜 主题切换
  mark('theme', '夜 / 昼双主题', 'Night & day themes')
  const themeGroup = page.getByRole('group', { name: 'theme' })
  await themeGroup.getByRole('button', { name: '昼' }).click()
  await sleep(2000)
  await themeGroup.getByRole('button', { name: '夜' }).click()
  await sleep(1800)

  // 5. 档案征集：多选 160 张样片
  mark('intake', '档案征集 / 整卷拖入 / 本地解析', 'Archive intake — drop a whole folder')
  const entry = page.getByRole('button', { name: /个人档案馆/ }).first()
  await glide(page, 1780, 60)
  await entry.click()
  await sleep(1800)
  await page.setInputFiles('#archive-photos-input', readdirSync(resolve(import.meta.dirname, '../../public/samples')).filter((f) => f.endsWith('.jpg')).map((f) => resolve(import.meta.dirname, '../../public/samples', f)))
  // 等解析达标（已达标 / 160/120）
  await page.getByText('已达标').waitFor({ state: 'visible', timeout: 180_000 })
  await sleep(3500) // 收集计数与 mini 墙点亮动效

  // 6. 入馆：墙按拍摄时间重建
  mark('admit', '120 张，入馆', '120 frames — hang the wall')
  const admit = page.getByRole('button', { name: /入馆|整理档案中/ }).first()
  const admitBox = await admit.boundingBox()
  if (admitBox) {
    await glide(page, admitBox.x + admitBox.width / 2, admitBox.y + admitBox.height / 2)
  }
  await admit.click()
  // 弹窗自动关闭 + 墙重建（entrance reveal 重放）
  await page.getByRole('button', { name: /个人档案馆/ }).first().waitFor({ state: 'visible', timeout: 180_000 })
  await sleep(6000)
  mark('rebuilt', '你的档案墙 / 按拍摄时间排布', 'Your wall, sorted by capture time')
  await sleep(4000)
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press('ArrowRight')
    await sleep(1500)
  }
  await glide(page, 960, 540)
  await page.mouse.click(960, 540)
  await sleep(6000)
  await page.keyboard.press('Escape')
  await sleep(1200)
  timeline[timeline.length - 1]!.t1 = Date.now() - T0

  writeFileSync(resolve(OUT_DIR, 'archive-real-timeline.json'), JSON.stringify(timeline, null, 2))
  await context.close()
  await browser.close()
  console.log(`done: timeline(${timeline.length} steps)`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
