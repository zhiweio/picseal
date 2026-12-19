/**
 * 真实录屏主成片拼装：分段变速剪取 → 拼接 → ASS 字幕（zh/en）→ 音频（产品成片原声 + CC0 BGM）。
 * 用法：pnpm tsx promo/scripts/post-real.ts
 * 输出：promo/out/video/cinema-real-16x9.mp4 / archive-real-16x9.mp4（zh/en 两版，无声——背景音乐由投放方后期添加）
 */
import { execFileSync } from 'node:child_process'
import { writeFileSync, rmSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { resolve } from 'node:path'

const OUT_DIR = resolve(import.meta.dirname, '../out/video')
const ROOT = resolve(import.meta.dirname, '../../')
const WORK = resolve(OUT_DIR, 'real-tmp')

interface Seg {
  /** 源文件（绝对路径） */
  src: string
  start: number
  end: number
  speed?: number
  zh: string
  en: string
}

function assTime(sec: number): string {
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  return `${h}:${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`
}

function buildAss(segs: Seg[], key: 'zh' | 'en', total: number): string {
  let t = 0
  const lines: string[] = []
  for (const s of segs) {
    const dur = (s.end - s.start) / (s.speed ?? 1)
    const start = t + 0.35
    const end = Math.min(t + dur - 0.15, total)
    const label = `${key === 'zh' ? s.zh : s.en}`
    lines.push(`Dialogue: 0,${assTime(start)},${assTime(end)},Term,,0,0,0,,${label}`)
    t += dur
  }
  return [
    '[Script Info]',
    'ScriptType: v4.00+',
    'PlayResX: 1920',
    'PlayResY: 1080',
    '',
    '[V4+ Styles]',
    'Format: Name,Fontname,Fontsize,PrimaryColour,OutlineColour,BackColour,Bold,BorderStyle,Outline,Shadow,Alignment,MarginL,MarginR,MarginV,Encoding',
    'Style: Term,PingFang SC,42,&H00F2F6FA,&H0008121F,&HB408121F,1,3,10,0,2,80,80,56,1',
    '',
    '[Events]',
    'Format: Layer,Start,End,Style,Name,MarginL,MarginR,MarginV,Effect,Text',
    ...lines
  ].join('\n')
}

/** 单段抽取（变速 + 去音频），返回中间文件路径；同时返回段落时长 */
function cutSegment(src: string, seg: Seg, idx: number): { file: string; dur: number } {
  const speed = seg.speed ?? 1
  const file = resolve(WORK, `seg-${String(idx).padStart(2, '0')}.mp4`)
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error',
    '-ss', String(seg.start), '-to', String(seg.end), '-i', src,
    '-filter_complex', `[0:v]setpts=PTS/${speed},fps=30[v]`,
    '-map', '[v]', '-an', '-c:v', 'libx264', '-preset', 'fast', '-crf', '18', '-pix_fmt', 'yuv420p',
    file
  ])
  return { file, dur: (seg.end - seg.start) / speed }
}

function assemble(name: string, segs: Seg[]): void {
  // 1. 视频段
  const parts: string[] = []
  let total = 0
  segs.forEach((seg, i) => {
    const { file, dur } = cutSegment(seg.src, seg, i)
    parts.push(`file '${file}'`)
    total += dur
  })
  const listFile = resolve(WORK, `${name}-list.txt`)
  writeFileSync(listFile, parts.join('\n'))
  const base = resolve(WORK, `${name}-base.mp4`)
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', listFile, '-c', 'copy', base])

  // 2. 字幕烧录（无声成片：背景音乐由投放方后期自行添加）
  for (const key of ['zh', 'en'] as const) {
    const ass = resolve(WORK, `${name}-${key}.ass`)
    writeFileSync(ass, buildAss(segs, key, total))
    const out = resolve(OUT_DIR, `${name}-${key}.mp4`)
    execFileSync('ffmpeg', [
      '-y', '-loglevel', 'error',
      '-i', base,
      '-filter_complex', `[0:v]ass=${ass},fade=t=in:d=0.5,fade=t=out:st=${(total - 0.8).toFixed(2)}:d=0.8[v]`,
      '-map', '[v]', '-an',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p',
      '-t', total.toFixed(3),
      out
    ])
    console.log(`done: ${out} (${total.toFixed(1)}s, ${key}, silent)`)
  }
}

function main(): void {
  mkdirSyncSafe()
  const session = resolve(OUT_DIR, findWebm('cinema'))
  const film = resolve(OUT_DIR, 'cinema-real-film.mp4')
  const archive = resolve(OUT_DIR, findWebm('archive'))

  // ── 放映室：装片 → 挑片 → boot+片头 → 真实成片（原声）→ FIN → CTA ──
  const cinemaSegs: Seg[] = [
    { src: session, start: 3.2, end: 9.2, speed: 1.7, zh: '拖入一卷尼康照片', en: 'Drop a roll of Nikon shots' },
    { src: session, start: 9.2, end: 13.4, speed: 1.4, zh: '挑选 16–48 张 / 自动预选', en: 'Pick 16–48 frames, auto-preselected' },
    { src: session, start: 14.5, end: 23.0, speed: 1.0, zh: '放映机开机仪式', en: 'Projector boot ceremony' },
    { src: session, start: 23.0, end: 30.3, speed: 1.0, zh: '《白日梦想家》开场 / 尼康作品集同款', en: 'Walter Mitty opening — the Nikon-reel ritual' },
    { src: film, start: 39.5, end: 50.5, speed: 1.0, zh: '整卷水印照片 / 自动配乐', en: 'The whole roll, watermarked & scored' },
    { src: film, start: 128.8, end: 134.9, speed: 1.0, zh: '尼康红片尾卡', en: 'Nikon-red END card' },
    { src: resolve(OUT_DIR, 'cinema-16x9.mp4'), start: 26.6, end: 31.8, speed: 1.0, zh: '完全开源 / 免费', en: 'Free & open source' }
  ]

  // ── 档案馆：入场 → 巡览 → 解密 → 主题 → 征集 → 入馆 → 重建 ──
  const archiveSegs: Seg[] = [
    { src: archive, start: 2.0, end: 10.0, speed: 2.0, zh: '把你的作品，砌上档案墙', en: 'Hang your work on the wall' },
    { src: archive, start: 12.0, end: 18.2, speed: 1.3, zh: '滚动巡览 / 玻璃展框阵列', en: 'Browse the glass-case wall' },
    { src: archive, start: 18.6, end: 27.5, speed: 1.0, zh: '点击单帧 / 毛玻璃解密 / 出处浮现', en: 'Click a frame — decrypt its provenance' },
    { src: archive, start: 36.5, end: 40.5, speed: 1.6, zh: '夜 / 昼双主题', en: 'Night & day themes' },
    { src: archive, start: 40.5, end: 46.4, speed: 1.2, zh: '档案征集 / 整卷拖入 / 本地解析', en: 'Archive intake — local, folder at once' },
    { src: archive, start: 46.4, end: 55.0, speed: 1.6, zh: '120 张，入馆', en: '120 frames — hang the wall' },
    { src: archive, start: 57.0, end: 66.0, speed: 1.0, zh: '你的档案墙 / 按拍摄时间排布', en: 'Your wall, sorted by capture time' },
    { src: resolve(OUT_DIR, 'archive-16x9.mp4'), start: 27.0, end: 32.2, speed: 1.0, zh: '完全开源 / 免费', en: 'Free & open source' }
  ]

  assemble('cinema-real-16x9', cinemaSegs)
  assemble('archive-real-16x9', archiveSegs)
  rmSync(WORK, { recursive: true, force: true })
}

function mkdirSyncSafe(): void {
  mkdirSync(WORK, { recursive: true })
}

/** 找最近的会话 webm（按前缀过滤，取最新） */
function findWebm(prefix: 'cinema' | 'archive'): string {
  const files = readdirSync(OUT_DIR).filter((f) => f.endsWith('.webm'))
  const stats = files
    .map((f) => ({ f, m: statSync(resolve(OUT_DIR, f)).mtimeMs }))
    .sort((a, b) => b.m - a.m)
  // cinema 会话（176s）与 archive 会话（70s）按时长区分：>120s 视为 cinema 会话
  const wantLong = prefix === 'cinema'
  const hit = stats.find(({ f }) => {
    const dur = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', resolve(OUT_DIR, f)]).toString().trim())
    return wantLong ? dur > 120 : dur <= 120
  })
  if (!hit) throw new Error(`session webm for ${prefix} not found`)
  return hit.f
}

main()
