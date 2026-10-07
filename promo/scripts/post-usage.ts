/**
 * 使用教程后期：webm → 变速 → 烧录字幕（zh/en 两版）→ CC0 BGM 混音 → h264 mp4。
 * 前置：record-usage.ts 已产出 usage-raw webm 与 usage-timeline.json。
 * 用法：pnpm tsx promo/scripts/post-usage.ts
 * 输出：promo/out/video/usage-zh.mp4 / usage-en.mp4（无声——背景音乐由投放方后期添加）
 */
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, writeFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'

const OUT_DIR = resolve(import.meta.dirname, '../out/video')
const SPEED = 1.12 // 轻微加速，去掉操作间的迟滞感

interface Step {
  step: string
  zh: string
  en: string
  t0: number
  t1: number
}

function assTime(ms: number): string {
  const total = ms / 1000
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return `${h}:${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`
}

function buildAss(steps: Step[], key: 'zh' | 'en', videoMs: number): string {
  const header = [
    '[Script Info]',
    'ScriptType: v4.00+',
    'PlayResX: 1920',
    'PlayResY: 1080',
    '',
    '[V4+ Styles]',
    'Format: Name,Fontname,Fontsize,PrimaryColour,OutlineColour,BackColour,Bold,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding',
    // BorderStyle=3 不透明底带；外描边 + 阴影兜底
    'Style: Term,PingFang SC,40,&H00F2F6FA,&H0008121F,&HB408121F,1,3,10,0,2,80,80,58,1',
    '',
    '[Events]',
    'Format: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text'
  ].join('\n')
  const events = steps.map((st, i) => {
    const start = st.t0 / SPEED
    const end = Math.min(videoMs / SPEED - 200, (st.t1 > 0 ? st.t1 : st.t0 + 3200) / SPEED)
    const text = key === 'zh' ? st.zh : st.en
    const label = `${String(i + 1).padStart(2, '0')}  ${text}`
    return `Dialogue: 0,${assTime(start)},${assTime(Math.max(start + 1200, end))},Term,,0,0,0,,${label}`
  })
  return header + '\n' + events.join('\n') + '\n'
}

function main(): void {
  // 找到 playwright 落下的 raw webm（随机文件名，取最新）
  const webms = readdirSync(OUT_DIR).filter((f) => f.endsWith('.webm'))
  if (webms.length === 0) throw new Error('no raw webm found in promo/out/video — 先跑 record-usage.ts')
  const raw = resolve(OUT_DIR, webms.sort((a, b) => statSync(resolve(OUT_DIR, b)).mtimeMs - statSync(resolve(OUT_DIR, a)).mtimeMs)[0]!)
  const timeline = JSON.parse(readFileSync(resolve(OUT_DIR, 'usage-timeline.json'), 'utf8')) as Step[]

  // 探测时长
  const probe = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', raw]).toString().trim()
  const dur = Number(probe)
  // 尾段裁剪：下载步的等待/超时是死画面，保留光标悬停 + 点击后 ~6s 即收尾
  const dlStep = timeline.find((s) => s.step === 'download')
  const cutAt = dlStep ? Math.min(dur, dlStep.t0 / 1000 + 6) : dur
  const durMs = cutAt * 1000
  console.log(`raw: ${webms[0]} (${dur.toFixed(2)}s, cut at ${cutAt.toFixed(2)}s), ${timeline.length} steps`)

  for (const key of ['zh', 'en'] as const) {
    const ass = resolve(OUT_DIR, `usage-${key}.ass`)
    writeFileSync(ass, buildAss(timeline, key, durMs))
    const out = resolve(OUT_DIR, `usage-${key}.mp4`)
    execFileSync(
      'ffmpeg',
      [
        '-y', '-i', raw,
        '-filter_complex', `[0:v]setpts=PTS/${SPEED},fps=30,ass=${ass}[v]`,
        '-map', '[v]', '-an',
        '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p',
        '-t', (cutAt / SPEED).toFixed(3),
        out
      ],
      { stdio: 'inherit' }
    )
    console.log(`done: ${out} (silent)`)
  }
}

main()
