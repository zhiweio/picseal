'use client'

import { mediaUrl } from '@/core/media-url'
import { WatermarkRender } from '../WatermarkRender'
import { full, gold, hudStyle, nikonRed, type Aspect, type SceneDef } from './scene-kit'
import { cta } from './scenes'

const sel = <T extends HTMLElement>(root: HTMLElement, name: string): T => {
  const el = root.querySelector(`[data-anim="${name}"]`) as T | null
  if (!el) throw new Error(`scene element missing: ${name}`)
  return el
}

const imgCover: React.CSSProperties = { width: '100%', height: '100%', objectFit: 'cover', display: 'block' }
const photoFit: React.CSSProperties = { maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', display: 'block' }

const bg = (aspect: Aspect, name: string): string => mediaUrl(`/promo/blender-${name}-${aspect === '9x16' ? '9x16' : '16x9'}.jpg`)

/* ───────────────────────── 放映室 ───────────────────────── */

/** S1 放映厅：Blender 底图缓推 + 片名 */
const cinBeam: SceneDef = {
  id: 'cin-beam',
  dur: 5,
  render: (aspect: Aspect) => {
    const v = aspect === '9x16'
    return (
      <div style={full({ background: '#000' })}>
        <div data-anim="photo" style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={bg(aspect, 'cinema')} alt="" style={imgCover} loading="eager" />
        </div>
        <div data-anim="hud" style={{ position: 'absolute', left: v ? 44 : 72, top: v ? 52 : 60, display: 'flex', alignItems: 'center', gap: 14 }}>
          <span data-anim="dot" style={{ width: 11, height: 11, background: nikonRed, display: 'inline-block' }} />
          <span style={{ ...hudStyle(15), color: nikonRed }}>放映室 / PROJECTION ROOM</span>
        </div>
        <div data-anim="title" style={{ position: 'absolute', left: v ? 44 : 72, bottom: v ? '20%' : '16%', textAlign: 'left' }}>
          <div style={{ fontSize: v ? 64 : 58, fontWeight: 700, lineHeight: 1.25, letterSpacing: '0.03em', color: '#fff', textShadow: '0 2px 40px rgba(0,0,0,.7)' }}>
            把一卷照片，
            <br />
            剪成一部电影
          </div>
          <div style={{ ...hudStyle(14), color: 'rgba(255,255,255,.65)', marginTop: 14 }}>TURN A ROLL INTO A FILM</div>
        </div>
      </div>
    )
  },
  build: ({ root, tl }) => {
    tl.fromTo(root, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.4 }, 0)
    tl.fromTo(sel(root, 'photo'), { scale: 1.12 }, { scale: 1.0, duration: 5, ease: 'none' }, 0)
    tl.fromTo(sel(root, 'hud'), { autoAlpha: 0, y: -12 }, { autoAlpha: 1, y: 0, duration: 0.5 }, 0.4)
    tl.to(sel(root, 'dot'), { autoAlpha: 0.2, duration: 0.4, repeat: 5, yoyo: true }, 0.7)
    tl.fromTo(sel(root, 'title'), { autoAlpha: 0, y: 28 }, { autoAlpha: 1, y: 0, duration: 0.7 }, 1.1)
    tl.to(root, { autoAlpha: 0, duration: 0.4 }, 4.6)
  }
}

/** S2 装片：胶片帧带滑入 + 计数 000→016 */
const cinLoad: SceneDef = {
  id: 'cin-load',
  dur: 5,
  render: (aspect: Aspect) => {
    const v = aspect === '9x16'
    const thumbs = ['/samples/nikon-z-8-01.jpg', '/samples/nikon-z-8-04.jpg', '/samples/leica-m10-08.jpg', '/samples/nikon-z-6-iii-05.jpg', '/samples/nikon-d850-06.jpg', '/samples/nikon-z-6-iii-09.jpg']
    return (
      <div style={full({ background: 'var(--stage)', overflow: 'hidden' })}>
        <div data-anim="hud" style={{ position: 'absolute', left: v ? 44 : 72, top: v ? 52 : 60, ...hudStyle(15) }}>
          装片 16–48 张 / 拖拽定顺序 / LOAD THE REEL
        </div>
        <div data-anim="strip" style={{ position: 'absolute', top: v ? '26%' : '30%', left: 0, display: 'flex', gap: 12, width: 'max-content' }}>
          {thumbs.map((f) => (
            <div key={f} style={{ height: v ? 380 : 300, width: v ? 560 : 480, overflow: 'hidden', flexShrink: 0, border: '1px solid var(--line)' }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={f} alt="" style={imgCover} loading="eager" />
            </div>
          ))}
        </div>
        <div style={{ position: 'absolute', left: v ? 44 : 72, right: 72, bottom: v ? 64 : 72, display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 20 }}>
            <span style={hudStyle(15)}>FRAMES</span>
            <span data-anim="count" style={{ fontSize: v ? 96 : 84, fontWeight: 700, lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>
              000
            </span>
            <span style={{ fontSize: 30, color: 'var(--muted)' }}>/ 016</span>
          </div>
          <span data-anim="hint" style={hudStyle(14)}>
            已装片 / FRAMES LOADED
          </span>
        </div>
      </div>
    )
  },
  build: ({ root, tl }) => {
    const count = sel(root, 'count')
    tl.fromTo(root, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.25 }, 0)
    tl.fromTo(sel(root, 'strip'), { x: 200, autoAlpha: 0 }, { x: -320, autoAlpha: 1, duration: 4.4, ease: 'power1.inOut' }, 0.2)
    const o = { v: 0 }
    tl.to(
      o,
      {
        v: 16,
        duration: 3.6,
        ease: 'power1.in',
        onUpdate: () => {
          count.textContent = String(Math.min(16, Math.round(o.v))).padStart(3, '0')
        }
      },
      0.5
    )
    tl.fromTo(sel(root, 'hud'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.4 }, 0.2)
    tl.to(root, { autoAlpha: 0, duration: 0.4 }, 4.6)
  }
}

/** S3 放映：幕布帧轮换 + REC + FRAME 计数 + 红色进度线 */
const PLAY_FRAMES = [
  { file: '/samples/nikon-z-8-04.jpg', tpl: 'nikon-z' },
  { file: '/samples/leica-m10-08.jpg', tpl: 'card-shadow' },
  { file: '/samples/nikon-z-8-01.jpg', tpl: 'corner-minimal' },
  { file: '/samples/leica-m11-16.jpg', tpl: 'caption' }
] as const

const cinPlay: SceneDef = {
  id: 'cin-play',
  dur: 7,
  render: (aspect: Aspect) => {
    const v = aspect === '9x16'
    return (
      <div style={full({ background: '#05070b', display: 'flex', alignItems: 'center', justifyContent: 'center' })}>
        <div
          data-anim="screen"
          style={{ position: 'relative', width: v ? '92%' : '70%', aspectRatio: '16 / 9', background: '#000', border: '1px solid rgba(255,255,255,0.25)', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
        >
          {PLAY_FRAMES.map((f, i) => (
            <div key={i} data-anim={`f${i}`} style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <WatermarkRender alt={`frame ${i}`} job={{ sample: f.file, templateId: f.tpl, maxLongEdge: 1400 }} style={{ ...photoFit, maxWidth: '94%', maxHeight: '94%' }} />
            </div>
          ))}
          <div data-anim="rec" style={{ position: 'absolute', left: 20, top: 16, display: 'flex', alignItems: 'center', gap: 9 }}>
            <span style={{ width: 11, height: 11, background: nikonRed, display: 'inline-block' }} />
            <span style={{ ...hudStyle(14), color: '#fff' }}>REC</span>
          </div>
          <div style={{ position: 'absolute', right: 20, top: 18, ...hudStyle(13), color: 'rgba(255,255,255,.7)' }}>
            1920×1080 / MP4
          </div>
        </div>
        <div style={{ position: 'absolute', left: v ? 44 : 72, right: v ? 44 : 72, bottom: v ? 56 : 64 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 16 }}>
              <span style={hudStyle(14)}>FRAME</span>
              <span data-anim="count" style={{ fontSize: 44, fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: '#fff' }}>
                001
              </span>
              <span style={{ fontSize: 22, color: 'rgba(255,255,255,.5)' }}>/ 016</span>
            </div>
            <span data-anim="hud" style={{ ...hudStyle(14), color: 'rgba(255,255,255,.65)' }}>
              放映并录制中 / SCREENING & RECORDING
            </span>
          </div>
          <div style={{ height: 3, background: 'rgba(255,255,255,0.14)', position: 'relative' }}>
            <div data-anim="bar" style={{ position: 'absolute', inset: 0, background: nikonRed, transform: 'scaleX(0)', transformOrigin: 'left center' }} />
          </div>
        </div>
      </div>
    )
  },
  build: ({ root, tl }) => {
    const frames = [0, 1, 2, 3].map((i) => sel<HTMLDivElement>(root, `f${i}`))
    const count = sel(root, 'count')
    const cut = 7 / PLAY_FRAMES.length
    tl.fromTo(root, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.25 }, 0)
    frames.forEach((f, i) => {
      const t0 = i * cut
      tl.fromTo(f, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.2 }, t0)
      if (i < frames.length - 1) tl.to(f, { autoAlpha: 0, duration: 0.2 }, t0 + cut - 0.2)
    })
    const o = { v: 1 }
    tl.to(
      o,
      {
        v: 16,
        duration: 6.4,
        ease: 'none',
        onUpdate: () => {
          count.textContent = String(Math.min(16, Math.round(o.v))).padStart(3, '0')
        }
      },
      0.3
    )
    tl.to(sel(root, 'bar'), { scaleX: 1, duration: 6.4, ease: 'none' }, 0.3)
    tl.to(sel(root, 'rec'), { autoAlpha: 0.25, duration: 0.4, repeat: 9, yoyo: true }, 0.4)
    tl.to(root, { autoAlpha: 0, duration: 0.35 }, 6.6)
  }
}

/** S4 FIN 片尾卡 */
const cinFin: SceneDef = {
  id: 'cin-fin',
  dur: 5,
  render: (aspect: Aspect) => {
    const v = aspect === '9x16'
    return (
      <div style={full({ background: '#07090d', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 26 })}>
        <div data-anim="fin" style={{ fontSize: v ? 200 : 170, fontWeight: 300, letterSpacing: '0.3em', color: '#f2efe8', transform: 'translateX(0.15em)', lineHeight: 1 }}>
          FIN
        </div>
        <div data-anim="bar" style={{ width: 64, height: 4, background: nikonRed }} />
        <div data-anim="dates" className="hud-label" style={{ fontSize: 15, fontVariantNumeric: 'tabular-nums' }}>
          2025.03.02 - 2025.05.18
        </div>
        <div data-anim="credit" className="hud-label" style={{ fontSize: 13 }}>
          <span style={{ color: nikonRed }}>PICSEAL</span> PROJECTION ROOM
        </div>
      </div>
    )
  },
  build: ({ root, tl }) => {
    tl.fromTo(root, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.4 }, 0)
    tl.fromTo(sel(root, 'fin'), { autoAlpha: 0, letterSpacing: '0.6em' }, { autoAlpha: 1, letterSpacing: '0.3em', duration: 1.1, ease: 'power2.out' }, 0.4)
    tl.fromTo(sel(root, 'bar'), { scaleX: 0 }, { scaleX: 1, duration: 0.6 }, 1.2)
    tl.fromTo(sel(root, 'dates'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.5 }, 1.6)
    tl.fromTo(sel(root, 'credit'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.5 }, 2.0)
    tl.to({}, { duration: 2.2 })
    tl.to(root, { autoAlpha: 0, duration: 0.4 }, 4.6)
  }
}

/** S5 卖点行 */
const cinSpecs: SceneDef = {
  id: 'cin-specs',
  dur: 5,
  render: (aspect: Aspect) => {
    const v = aspect === '9x16'
    const rows: Array<[string, string]> = [
      ['装片 16–48 张 / 拖拽定顺序', 'LOAD THE REEL'],
      ['开场片段 / 配乐 / 可换可关', 'OPENING & SCORE'],
      ['尼康红 HUD / 片尾红卡', 'NIKON-RED END CARD'],
      ['所见即所录 / 直出 1080p MP4', 'WYSIWYG EXPORT']
    ]
    return (
      <div style={full({ background: 'var(--page)', display: 'flex', alignItems: 'center', justifyContent: 'center' })}>
        <div data-anim="hud" style={{ position: 'absolute', left: v ? 44 : 72, top: v ? 52 : 64, ...hudStyle(15), color: nikonRed }}>
          放映室 / 尼康 Z 特调 / NIKON Z MODE
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 0, width: v ? '82%' : '62%' }}>
          {rows.map(([zh, en], i) => (
            <div key={i} data-anim={`r${i}`} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderTop: '1px solid var(--line)', padding: '20px 4px' }}>
              <span style={{ fontSize: v ? 30 : 24, fontWeight: 600, letterSpacing: '0.04em' }}>{zh}</span>
              <span style={hudStyle(13)}>{en}</span>
            </div>
          ))}
        </div>
      </div>
    )
  },
  build: ({ root, tl }) => {
    tl.fromTo(root, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3 }, 0)
    for (let i = 0; i < 4; i++) {
      tl.fromTo(sel(root, `r${i}`), { autoAlpha: 0, y: 18 }, { autoAlpha: 1, y: 0, duration: 0.45 }, 0.3 + i * 0.35)
    }
    tl.to({}, { duration: 2.6 })
    tl.to(root, { autoAlpha: 0, duration: 0.4 }, 4.6)
  }
}

/* ───────────────────────── 个人档案馆 ───────────────────────── */

/** S1 档案墙：Blender 底图缓推 + 片名 */
const arcWall: SceneDef = {
  id: 'arc-wall',
  dur: 6,
  render: (aspect: Aspect) => {
    const v = aspect === '9x16'
    return (
      <div style={full({ background: '#000' })}>
        <div data-anim="photo" style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={bg(aspect, 'archive')} alt="" style={imgCover} loading="eager" />
        </div>
        <div data-anim="hud" style={{ position: 'absolute', left: v ? 44 : 72, top: v ? 52 : 60, ...hudStyle(15), color: gold }}>
          个人档案馆 / MY ARCHIVE
        </div>
        <div data-anim="title" style={{ position: 'absolute', left: v ? 44 : 72, bottom: v ? '18%' : '14%' }}>
          <div style={{ fontSize: v ? 64 : 58, fontWeight: 700, lineHeight: 1.25, letterSpacing: '0.03em', color: '#fff', textShadow: '0 2px 40px rgba(0,0,0,.7)' }}>
            把你的作品，
            <br />
            砌上档案墙
          </div>
          <div style={{ ...hudStyle(14), color: 'rgba(255,255,255,.65)', marginTop: 14 }}>HANG YOUR WALL</div>
        </div>
      </div>
    )
  },
  build: ({ root, tl }) => {
    tl.fromTo(root, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.4 }, 0)
    tl.fromTo(sel(root, 'photo'), { scale: 1.0 }, { scale: 1.07, duration: 6, ease: 'none' }, 0)
    tl.fromTo(sel(root, 'hud'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.5 }, 0.4)
    tl.fromTo(sel(root, 'title'), { autoAlpha: 0, y: 26 }, { autoAlpha: 1, y: 0, duration: 0.7 }, 1.0)
    tl.to(root, { autoAlpha: 0, duration: 0.4 }, 5.6)
  }
}

/** S2 征集：格位逐格点亮 + 计数 000→118 */
const INTAKE_FRAMES = [
  '/samples/nikon-z-8-04.jpg', '/samples/leica-m10-08.jpg', '/samples/fujifilm-x100v-04.jpg',
  '/samples/nikon-z-8-01.jpg', '/samples/leica-m11-16.jpg', '/samples/fujifilm-x-t5-10.jpg',
  '/samples/nikon-z-6-iii-09.jpg', '/samples/nikon-d850-06.jpg', '/samples/leica-m11-13.jpg',
  '/samples/nikon-z-8-15.jpg', '/samples/leica-m11-16.jpg', '/samples/nikon-z-6-iii-05.jpg'
]

const arcIntake: SceneDef = {
  id: 'arc-intake',
  dur: 6,
  render: (aspect: Aspect) => {
    const v = aspect === '9x16'
    return (
      <div style={full({ background: 'var(--stage)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 30 })}>
        <div data-anim="hud" style={{ position: 'absolute', left: v ? 44 : 72, top: v ? 52 : 60, ...hudStyle(15) }}>
          档案征集 / 本地解析 / ARCHIVE INTAKE
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, width: v ? '82%' : '62%' }}>
          {INTAKE_FRAMES.map((f, i) => (
            <div key={i} data-anim={`s${i}`} style={{ aspectRatio: '4.45 / 3.35', border: '1px solid var(--line)', background: 'rgba(10,20,34,.6)', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', visibility: 'hidden' }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={f} alt="" style={{ ...imgCover, objectFit: 'cover' }} loading="eager" />
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 18 }}>
          <span data-anim="count" style={{ fontSize: 62, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
            000
          </span>
          <span style={{ fontSize: 24, color: 'var(--muted)' }}>/ 120 入馆</span>
        </div>
      </div>
    )
  },
  build: ({ root, tl }) => {
    const count = sel(root, 'count')
    tl.fromTo(root, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3 }, 0)
    for (let i = 0; i < 12; i++) {
      const el = sel<HTMLElement>(root, `s${i}`)
      tl.set(el, { visibility: 'visible' }, 0.4 + i * 0.34)
      tl.fromTo(el, { autoAlpha: 0, y: 14 }, { autoAlpha: 1, y: 0, duration: 0.3 }, 0.4 + i * 0.34)
    }
    const o = { v: 0 }
    tl.to(
      o,
      {
        v: 118,
        duration: 4.6,
        ease: 'power1.in',
        onUpdate: () => {
          count.textContent = String(Math.min(118, Math.round(o.v))).padStart(3, '0')
        }
      },
      0.5
    )
    tl.to(root, { autoAlpha: 0, duration: 0.4 }, 5.6)
  }
}

/** S3 解密检视：单帧 + 扫描线 + 详情面板 */
const arcDecrypt: SceneDef = {
  id: 'arc-decrypt',
  dur: 6,
  render: (aspect: Aspect) => {
    const v = aspect === '9x16'
    return (
      <div style={full({ background: 'var(--stage)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: v ? 40 : 70, flexDirection: v ? 'column' : 'row', padding: v ? '120px 40px 60px' : '0' })}>
        <div data-anim="hud" style={{ position: 'absolute', left: v ? 44 : 72, top: v ? 52 : 64, display: 'flex', alignItems: 'center', gap: 12 }}>
          <span data-anim="dot" style={{ width: 10, height: 10, background: gold, display: 'inline-block' }} />
          <span style={{ ...hudStyle(15), color: gold }}>PICSEAL // DECRYPT</span>
        </div>
        <div data-anim="frame" style={{ position: 'relative', width: v ? '86%' : '44%', overflow: 'hidden', border: '1px solid var(--line)' }}>
          <WatermarkRender
            alt="decrypt frame"
            job={{ sample: '/samples/nikon-z-8-04.jpg', templateId: 'nikon-z', maxLongEdge: 1500 }}
            style={{ ...photoFit, maxHeight: v ? 620 : 520 }}
          />
          <div data-anim="scan" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 2, background: `linear-gradient(90deg, transparent, ${gold}, transparent)`, opacity: 0.95 }} />
        </div>
        <div data-anim="panel" style={{ border: '1px solid var(--line)', background: 'rgba(8,18,31,.72)', padding: '26px 34px', width: v ? '82%' : 380, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', gap: 14, alignItems: 'baseline' }}>
            <span className="hud-label">FRAME</span>
            <span style={{ fontSize: 26, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>001</span>
          </div>
          {[['机型', 'NIKON Z 8'], ['镜头', 'NIKKOR Z 24-70mm f/2.8 S'], ['参数', '24mm / f/2.8 / 1/250s / ISO 400'], ['时间', '2025-04-18 19:22:47']].map(([zh, val], i) => (
            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderTop: '1px solid var(--line)', paddingTop: 10 }}>
              <span className="hud-label">{zh}</span>
              <span style={{ fontSize: 15, fontVariantNumeric: 'tabular-nums' }}>{val}</span>
            </div>
          ))}
          <div style={{ marginTop: 6, fontSize: 14, color: 'var(--accent)' }}>打开工作台 →</div>
        </div>
      </div>
    )
  },
  build: ({ root, tl }) => {
    tl.fromTo(root, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3 }, 0)
    tl.fromTo(sel(root, 'frame'), { autoAlpha: 0, scale: 1.04 }, { autoAlpha: 1, scale: 1, duration: 0.7 }, 0.2)
    tl.fromTo(sel(root, 'scan'), { top: '0%' }, { top: '100%', duration: 1.6, ease: 'power1.inOut', repeat: 2 }, 0.6)
    tl.fromTo(sel(root, 'panel'), { autoAlpha: 0, x: 30 }, { autoAlpha: 1, x: 0, duration: 0.6 }, 1.6)
    tl.to(sel(root, 'dot'), { autoAlpha: 0.25, duration: 0.35, repeat: 7, yoyo: true }, 0.5)
    tl.to(root, { autoAlpha: 0, duration: 0.4 }, 5.6)
  }
}

/** S4 入馆仪式：118 → 120 + 入馆印章 */
const arcAdmit: SceneDef = {
  id: 'arc-admit',
  dur: 5,
  render: (aspect: Aspect) => {
    const v = aspect === '9x16'
    return (
      <div style={full({ background: 'var(--page)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 30 })}>
        <div data-anim="hud" style={{ position: 'absolute', left: v ? 44 : 72, top: v ? 52 : 64, ...hudStyle(15) }}>
          入馆仪式 / ADMISSION
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 16 }}>
          <span data-anim="count" style={{ fontSize: v ? 150 : 120, fontWeight: 700, lineHeight: 1, fontVariantNumeric: 'tabular-nums', color: 'var(--accent)' }}>
            118
          </span>
          <span style={{ fontSize: 34, color: 'var(--muted)' }}>/ 120</span>
        </div>
        <div data-anim="stamp" style={{ border: `3px solid ${gold}`, padding: '18px 46px', fontSize: 46, fontWeight: 700, letterSpacing: '0.3em', color: gold, transform: 'rotate(-4deg) scale(1)', opacity: 0, transformOrigin: 'center' }}>
          入 馆
        </div>
        <div data-anim="quote" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, marginTop: 8 }}>
          <span style={{ fontSize: 20, fontWeight: 600, letterSpacing: '0.08em' }}>快门继续，光影在路上</span>
          <span className="hud-label" style={{ fontSize: 11 }}>KEEP SHOOTING, LIGHT IS COMING</span>
        </div>
      </div>
    )
  },
  build: ({ root, tl }) => {
    const count = sel(root, 'count')
    tl.fromTo(root, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3 }, 0)
    const o = { v: 118 }
    tl.to(
      o,
      {
        v: 120,
        duration: 1.2,
        ease: 'power1.in',
        onUpdate: () => {
          count.textContent = String(Math.min(120, Math.round(o.v)))
        }
      },
      0.6
    )
    tl.fromTo(sel(root, 'stamp'), { autoAlpha: 0, scale: 2.2 }, { autoAlpha: 1, scale: 1, duration: 0.4, ease: 'power4.in' }, 2.2)
    tl.fromTo(sel(root, 'quote'), { autoAlpha: 0, y: 16 }, { autoAlpha: 1, y: 0, duration: 0.5 }, 2.9)
    tl.to({}, { duration: 1.5 })
    tl.to(root, { autoAlpha: 0, duration: 0.4 }, 4.6)
  }
}

/** S5 卖点行 */
const arcSpecs: SceneDef = {
  id: 'arc-specs',
  dur: 5,
  render: (aspect: Aspect) => {
    const v = aspect === '9x16'
    const rows: Array<[string, string]> = [
      ['全程本地收录 / 不经网络', 'LOCAL INTAKE'],
      ['120 张入馆 / 至多 432 格位', 'THE WALL AWAITS'],
      ['按拍摄时间排布 / 点击解密', 'SORTED BY EXIF TIME'],
      ['夜昼双主题 / 节拍涟漪', 'NIGHT & DAY']
    ]
    return (
      <div style={full({ background: 'var(--page)', display: 'flex', alignItems: 'center', justifyContent: 'center' })}>
        <div data-anim="hud" style={{ position: 'absolute', left: v ? 44 : 72, top: v ? 52 : 64, ...hudStyle(15), color: gold }}>
          个人档案馆 / MY ARCHIVE
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', width: v ? '82%' : '62%' }}>
          {rows.map(([zh, en], i) => (
            <div key={i} data-anim={`r${i}`} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderTop: '1px solid var(--line)', padding: '20px 4px' }}>
              <span style={{ fontSize: v ? 30 : 24, fontWeight: 600, letterSpacing: '0.04em' }}>{zh}</span>
              <span style={hudStyle(13)}>{en}</span>
            </div>
          ))}
        </div>
      </div>
    )
  },
  build: ({ root, tl }) => {
    tl.fromTo(root, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3 }, 0)
    for (let i = 0; i < 4; i++) {
      tl.fromTo(sel(root, `r${i}`), { autoAlpha: 0, y: 18 }, { autoAlpha: 1, y: 0, duration: 0.45 }, 0.3 + i * 0.35)
    }
    tl.to({}, { duration: 2.6 })
    tl.to(root, { autoAlpha: 0, duration: 0.4 }, 4.6)
  }
}

/* ───────────────────────── 场景清单 ───────────────────────── */

export const SCENES_CINEMA: SceneDef[] = [cinBeam, cinLoad, cinPlay, cinFin, cinSpecs, cta]
export const SCENES_ARCHIVE: SceneDef[] = [arcWall, arcIntake, arcDecrypt, arcAdmit, arcSpecs, cta]
export const SCENES_CINEMA_916: SceneDef[] = [cinBeam, cinLoad, cinPlay, cinFin, cta]
export const SCENES_ARCHIVE_916: SceneDef[] = [arcWall, arcIntake, arcDecrypt, arcAdmit, cta]

export const DUR = (scenes: SceneDef[]): number => scenes.reduce((a, s) => a + s.dur, 0)
