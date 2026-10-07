'use client'

import { mediaUrl } from '@/core/media-url'
import { WatermarkRender } from '../WatermarkRender'
import { full, gold, hudStyle, inkDim, nikonRed, type Aspect, type SceneDef } from './scene-kit'

const imgCover: React.CSSProperties = { width: '100%', height: '100%', objectFit: 'cover', display: 'block' }

const sel = <T extends HTMLElement>(root: HTMLElement, name: string): T => {
  const el = root.querySelector(`[data-anim="${name}"]`) as T | null
  if (!el) throw new Error(`scene element missing: ${name}`)
  return el
}

/* ───────────────────────── S1 冷开场 ───────────────────────── */

const cold: SceneDef = {
  id: 'cold',
  dur: 5,
  render: (aspect: Aspect) => {
    const v = aspect === '9x16'
    return (
      <div style={full({ background: '#000' })}>
        <div data-anim="photo" style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={mediaUrl('/samples/nikon-d850-06.jpg')} alt="" style={imgCover} loading="eager" />
        </div>
        <div
          data-anim="l1"
          style={{
            position: 'absolute',
            left: '50%',
            bottom: v ? '30%' : '24%',
            transform: 'translateX(-50%)',
            fontSize: v ? 52 : 44,
            fontWeight: 600,
            letterSpacing: '0.08em',
            color: '#fff',
            textShadow: '0 2px 30px rgba(0,0,0,.6)',
            whiteSpace: 'nowrap'
          }}
        >
          每一张照片，都值得署上出处
        </div>
        <div
          data-anim="l2"
          style={{
            position: 'absolute',
            left: '50%',
            bottom: v ? '30%' : '24%',
            transform: 'translateX(-50%)',
            fontSize: v ? 52 : 44,
            fontWeight: 600,
            letterSpacing: '0.08em',
            color: '#fff',
            textShadow: '0 2px 30px rgba(0,0,0,.6)',
            whiteSpace: 'nowrap'
          }}
        >
          可转发出去之后，就没了
        </div>
        <div data-anim="hud" style={{ position: 'absolute', left: 48, bottom: 40, display: 'flex', gap: 18, alignItems: 'baseline' }}>
          <span style={{ ...hudStyle(14), color: inkDim }}>FRAME 001 · EXIF STRIPPED</span>
        </div>
        <div data-anim="brandmark" style={{ position: 'absolute', right: 48, bottom: 40, ...hudStyle(14), color: inkDim }}>
          PICSEAL
        </div>
      </div>
    )
  },
  build: ({ root, tl }) => {
    const photo = sel<HTMLDivElement>(root, 'photo')
    const l1 = sel(root, 'l1')
    const l2 = sel(root, 'l2')
    tl.fromTo(photo, { autoAlpha: 0, scale: 1.1 }, { autoAlpha: 1, scale: 1.04, duration: 1.4, ease: 'power2.out' }, 0)
    tl.to(photo, { scale: 1.0, duration: 3.4, ease: 'none' }, 1.4)
    tl.fromTo(l1, { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: 0.5 }, 1.5)
    tl.to(l1, { autoAlpha: 0, duration: 0.35 }, 3.0)
    tl.fromTo(l2, { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: 0.5 }, 3.4)
    tl.to([l2, sel(root, 'hud'), sel(root, 'brandmark')], { autoAlpha: 0, duration: 0.4 }, 4.6)
    tl.to(photo, { filter: 'brightness(0.35)', duration: 0.5, ease: 'power2.in' }, 4.5)
  }
}

/* ───────────────────────── S2 品牌揭示 ───────────────────────── */

const STATUS = [
  ['EXIF 解码', 'READY'],
  ['水印合成', 'WORKING'],
  ['本地导出', 'DONE']
] as const

const brand: SceneDef = {
  id: 'brand',
  dur: 5,
  render: (aspect: Aspect) => {
    const v = aspect === '9x16'
    return (
      <div style={full({ background: 'var(--page)', display: 'flex', alignItems: 'center', justifyContent: 'center' })}>
        <div
          data-anim="panel"
          style={{
            position: 'relative',
            border: '1px solid var(--line)',
            background: 'var(--surface)',
            padding: v ? '56px 64px' : '48px 88px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 22,
            overflow: 'hidden'
          }}
        >
          <div data-anim="scan" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 2, background: `linear-gradient(90deg, transparent, ${gold}, transparent)`, opacity: 0.9 }} />
          <div data-anim="word" style={{ fontSize: v ? 96 : 110, fontWeight: 700, letterSpacing: '0.24em', lineHeight: 1, display: 'flex' }}>
            {'PICSEAL'.split('').map((ch, i) => (
              <span key={i} data-anim="ch" style={{ display: 'inline-block' }}>
                {ch}
              </span>
            ))}
          </div>
          <div data-anim="tagline" style={hudStyle(15)}>
            影像档案终端 / PHOTO ARCHIVE TERMINAL
          </div>
          <div data-anim="statuses" style={{ display: 'flex', gap: v ? 20 : 44, marginTop: 8 }}>
            {STATUS.map(([zh, en], i) => (
              <span key={i} data-anim={`st${i}`} style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                <span data-anim={`std${i}`} style={{ width: 9, height: 9, background: 'var(--ok)', display: 'inline-block' }} />
                <span style={{ fontSize: 14, color: 'var(--ink)' }}>{zh}</span>
                <span style={{ ...hudStyle(12), color: 'var(--ok)' }}>{en}</span>
              </span>
            ))}
          </div>
        </div>
        <div
          data-anim="tag"
          style={{ position: 'absolute', left: '50%', bottom: v ? '14%' : '12%', transform: 'translateX(-50%)', fontSize: v ? 46 : 38, fontWeight: 600, letterSpacing: '0.12em', color: 'var(--ink)', whiteSpace: 'nowrap' }}
        >
          你的照片，配上它的出处
        </div>
      </div>
    )
  },
  build: ({ root, tl, aspect }) => {
    const panel = sel(root, 'panel')
    tl.fromTo(root, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3 }, 0)
    tl.fromTo(panel, { autoAlpha: 0, scale: 0.96 }, { autoAlpha: 1, scale: 1, duration: 0.7, ease: 'power3.out' }, 0.1)
    tl.fromTo(sel(root, 'scan'), { top: '0%' }, { top: '100%', duration: 1.1, ease: 'power1.inOut', repeat: 2 }, 0.3)
    tl.fromTo(root.querySelectorAll('[data-anim="ch"]'), { autoAlpha: 0, y: 18 }, { autoAlpha: 1, y: 0, duration: 0.4, stagger: 0.07, ease: 'power2.out' }, 0.5)
    tl.fromTo(sel(root, 'tagline'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.5 }, 1.3)
    const statuses = aspect === '9x16' ? [0, 1, 2] : [0, 1, 2]
    statuses.forEach((i) => {
      tl.fromTo(sel(root, `st${i}`), { autoAlpha: 0, y: 10 }, { autoAlpha: 1, y: 0, duration: 0.35 }, 1.7 + i * 0.35)
      tl.to(sel(root, `std${i}`), { backgroundColor: i === 1 ? gold : 'var(--ok)', duration: 0.2 }, 2.05 + i * 0.35)
    })
    tl.fromTo(sel(root, 'tag'), { autoAlpha: 0, letterSpacing: '0.3em' }, { autoAlpha: 1, letterSpacing: '0.12em', duration: 0.9, ease: 'power2.out' }, 3.1)
    tl.to(root, { autoAlpha: 0, duration: 0.4 }, 4.6)
  }
}

/* ───────────────────────── S3 尼康 Z 特写 ───────────────────────── */

const nikon: SceneDef = {
  id: 'nikon',
  dur: 8,
  render: (aspect: Aspect) => {
    const v = aspect === '9x16'
    return (
      <div style={full({ background: 'var(--page)' })}>
        <div data-anim="hud" style={{ position: 'absolute', left: v ? 44 : 72, top: v ? 52 : 64, display: 'flex', alignItems: 'center', gap: 14 }}>
          <span data-anim="reddot" style={{ width: 11, height: 11, background: nikonRed, display: 'inline-block' }} />
          <span style={{ ...hudStyle(15), color: nikonRed }}>尼康 Z 特辑 / NIKON Z EDITION</span>
        </div>
        <div data-anim="rule" style={{ position: 'absolute', left: v ? 44 : 72, right: v ? 44 : 72, top: v ? 96 : 108, height: 1, background: nikonRed, transform: 'scaleX(0)', transformOrigin: 'left center' }} />
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: v ? 'column' : 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: v ? 40 : 90,
            padding: v ? '140px 60px 80px' : '0 100px'
          }}
        >
          <div data-anim="photo" style={{ flex: v ? '0 1 auto' : '0 0 44%', width: v ? '82%' : 'auto', maxHeight: v ? '52%' : '72%', display: 'flex', overflow: 'hidden' }}>
            <WatermarkRender
              alt="nikon-z render"
              job={{ sample: '/samples/nikon-z-8-04.jpg', templateId: 'nikon-z', maxLongEdge: 1600 }}
              style={{ maxWidth: '100%', maxHeight: v ? 700 : 640, objectFit: 'contain' }}
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: v ? 'center' : 'flex-start', gap: 26 }}>
            <div data-anim="z" style={{ fontFamily: "'Picseal NikonZSymbol'", fontSize: v ? 260 : 300, lineHeight: 1, color: nikonRed }}>
              Z
            </div>
            <div data-anim="a1" style={{ borderTop: '1px solid var(--line)', paddingTop: 14, display: 'flex', alignItems: 'baseline', gap: 18 }}>
              <span style={{ fontFamily: "'Picseal Nikon Wordmark'", fontStyle: 'italic', fontSize: 40, lineHeight: 1 }}>NIKON</span>
              <span style={{ fontSize: 17, color: 'var(--muted)' }}>机身铭牌字标 · 官方复刻</span>
            </div>
            <div data-anim="a2" style={{ borderTop: '1px solid var(--line)', paddingTop: 14, display: 'flex', alignItems: 'baseline', gap: 18 }}>
              <span style={{ fontFamily: "'Picseal Archivo'", fontWeight: 700, fontSize: 40, lineHeight: 1, letterSpacing: '0.06em' }}>
                6<span style={{ marginLeft: 8 }}>II</span>
              </span>
              <span style={{ fontSize: 17, color: 'var(--muted)' }}>代际数字 · Archivo 700 宽字距</span>
            </div>
            <div data-anim="a3" style={{ borderTop: '1px solid var(--line)', paddingTop: 14, display: 'flex', alignItems: 'baseline', gap: 18 }}>
              <span style={{ fontSize: 26, fontWeight: 700, color: nikonRed }}>Z MARK</span>
              <span style={{ fontSize: 17, color: 'var(--muted)' }}>Z 字红标模板 · 仅 Z 系机型点亮</span>
            </div>
          </div>
        </div>
      </div>
    )
  },
  build: ({ root, tl }) => {
    const photo = sel(root, 'photo')
    tl.fromTo(photo, { autoAlpha: 0, x: -70 }, { autoAlpha: 1, x: 0, duration: 0.9, ease: 'power3.out' }, 0.2)
    tl.fromTo(photo, { scale: 1.03 }, { scale: 1, duration: 7, ease: 'none' }, 0.2)
    tl.fromTo(sel(root, 'z'), { autoAlpha: 0, scale: 0.55 }, { autoAlpha: 1, scale: 1, duration: 0.8, ease: 'back.out(1.6)' }, 0.9)
    ;['a1', 'a2', 'a3'].forEach((k, i) => {
      tl.fromTo(sel(root, k), { autoAlpha: 0, y: 22 }, { autoAlpha: 1, y: 0, duration: 0.5 }, 2.1 + i * 0.55)
    })
    tl.fromTo(sel(root, 'hud'), { autoAlpha: 0, y: -14 }, { autoAlpha: 1, y: 0, duration: 0.5 }, 0.2)
    tl.to(sel(root, 'rule'), { scaleX: 1, duration: 1.1, ease: 'power2.inOut' }, 0.5)
    tl.to(sel(root, 'reddot'), { autoAlpha: 0.25, duration: 0.4, repeat: 7, yoyo: true }, 0.6)
    tl.to(root, { autoAlpha: 0, duration: 0.45 }, 7.5)
  }
}

/* ───────────────────────── S4 七款模板快剪 ───────────────────────── */

const TEMPLATE_CUTS: Array<{ file: string; template: string; zh: string; en: string }> = [
  { file: '/samples/fujifilm-x100v-04.jpg', template: 'banner', zh: '横幅', en: 'BANNER' },
  { file: '/samples/leica-m10-08.jpg', template: 'card-shadow', zh: '装裱卡片', en: 'MOUNTED CARD' },
  { file: '/samples/fujifilm-x-t5-10.jpg', template: 'card-blur', zh: '雾面卡片', en: 'FROSTED CARD' },
  { file: '/samples/nikon-z-8-04.jpg', template: 'nikon-z', zh: 'Z 字红标', en: 'Z MARK' },
  { file: '/samples/nikon-z-8-01.jpg', template: 'corner-minimal', zh: '角标参数', en: 'CORNER DATA' },
  { file: '/samples/leica-m11-16.jpg', template: 'caption', zh: '图注', en: 'CAPTION' },
  { file: '/samples/leica-m11-13.jpg', template: 'center-logo', zh: '居中标识', en: 'CENTER MARK' }
]

const templates: SceneDef = {
  id: 'templates',
  dur: 9,
  render: (aspect: Aspect) => {
    const v = aspect === '9x16'
    return (
      <div style={full({ background: 'var(--stage)' })}>
        <div data-anim="hud" style={{ position: 'absolute', left: v ? 44 : 72, top: v ? 52 : 60, ...hudStyle(15) }}>
          七款模板 · 官方排版度量 / 7 TEMPLATES
        </div>
        <div
          data-anim="framebox"
          style={{
            position: 'absolute',
            left: '50%',
            top: '46%',
            transform: 'translate(-50%, -50%)',
            width: v ? '86%' : '58%',
            height: v ? '58%' : '74%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          {TEMPLATE_CUTS.map((c, i) => (
            <div key={i} data-anim={`t${i}`} style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <WatermarkRender
                alt={c.zh}
                job={{ sample: c.file, templateId: c.template, maxLongEdge: 1500 }}
                style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
              />
            </div>
          ))}
        </div>
        <div style={{ position: 'absolute', left: v ? 44 : 72, right: v ? 44 : 72, bottom: v ? 56 : 64, display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 20 }}>
            <span data-anim="count" style={{ fontSize: 54, fontWeight: 700, fontVariantNumeric: 'tabular-nums', letterSpacing: '0.06em' }}>
              001
            </span>
            <span data-anim="tname-zh" style={{ fontSize: 30, fontWeight: 600 }}>
              横幅
            </span>
            <span data-anim="tname-en" style={hudStyle(14)}>
              BANNER
            </span>
          </div>
          <span data-anim="hint" style={hudStyle(14)}>
            一次调样 · 整卷通用
          </span>
        </div>
      </div>
    )
  },
  build: ({ root, tl }) => {
    const frames = TEMPLATE_CUTS.map((_, i) => sel<HTMLDivElement>(root, `t${i}`))
    const count = sel(root, 'count')
    const zh = sel(root, 'tname-zh')
    const en = sel(root, 'tname-en')
    const cut = 9 / TEMPLATE_CUTS.length
    const o = { v: 0 }
    tl.fromTo(root, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.25 }, 0)
    frames.forEach((f, i) => {
      const t0 = i * cut
      tl.fromTo(f, { autoAlpha: 0, scale: 0.985 }, { autoAlpha: 1, scale: 1, duration: 0.3, ease: 'power2.out' }, t0)
      if (i < frames.length - 1) tl.to(f, { autoAlpha: 0, duration: 0.22 }, t0 + cut - 0.22)
    })
    tl.to(
      o,
      {
        v: TEMPLATE_CUTS.length,
        duration: 9,
        ease: 'none',
        onUpdate: () => {
          const idx = Math.min(TEMPLATE_CUTS.length - 1, Math.floor(o.v))
          count.textContent = String(idx + 1).padStart(3, '0')
          zh.textContent = TEMPLATE_CUTS[idx]!.zh
          en.textContent = TEMPLATE_CUTS[idx]!.en
        }
      },
      0
    )
    tl.to(root, { autoAlpha: 0, duration: 0.4 }, 8.6)
  }
}

/* ───────────────────────── S5 本地处理 ───────────────────────── */

const TERM_LINES: Array<{ text: string; ok: string; red?: boolean }> = [
  { text: '> exif decode --from-original', ok: 'OK' },
  { text: '> compose watermark --template nikon-z', ok: 'OK' },
  { text: '> export --batch 128 --zip', ok: 'OK' },
  { text: '> network upload', ok: 'BLOCKED', red: true }
]

const local: SceneDef = {
  id: 'local',
  dur: 6,
  render: (aspect: Aspect) => {
    const v = aspect === '9x16'
    return (
      <div style={full({ background: 'var(--page)', display: 'flex', alignItems: 'center', justifyContent: 'center' })}>
        <div data-anim="hud" style={{ position: 'absolute', left: v ? 44 : 72, top: v ? 52 : 64, ...hudStyle(15) }}>
          隐私红线 / PRIVACY BY DEFAULT
        </div>
        <div style={{ display: 'flex', flexDirection: v ? 'column' : 'row', gap: v ? 56 : 110, alignItems: 'center' }}>
          <div
            data-anim="panel"
            style={{
              border: '1px solid var(--line)',
              background: 'var(--surface)',
              width: v ? '82%' : 700,
              padding: '34px 40px',
              display: 'flex',
              flexDirection: 'column',
              gap: 16
            }}
          >
            {TERM_LINES.map((l, i) => (
              <div key={i} data-anim={`l${i}`} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 21, fontVariantNumeric: 'tabular-nums' }}>
                <span style={{ color: 'var(--ink)' }}>{l.text}</span>
                <span style={{ color: l.red ? nikonRed : 'var(--ok)', fontWeight: 600 }}>{l.ok}</span>
              </div>
            ))}
            <div data-anim="cursor" style={{ width: 12, height: 24, background: gold, marginTop: 4 }} />
          </div>
          <div style={{ display: 'flex', flexDirection: v ? 'row' : 'column', gap: v ? 70 : 54, alignItems: v ? 'flex-end' : 'flex-start' }}>
            <div data-anim="zero">
              <div style={{ fontSize: v ? 120 : 96, fontWeight: 700, lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>
                0
              </div>
              <div style={{ ...hudStyle(15), marginTop: 10 }}>次上传 / UPLOADS</div>
            </div>
            <div data-anim="hundred">
              <div style={{ fontSize: v ? 120 : 96, fontWeight: 700, lineHeight: 1, color: gold, fontVariantNumeric: 'tabular-nums' }}>
                100<span style={{ fontSize: 54 }}>%</span>
              </div>
              <div style={{ ...hudStyle(15), marginTop: 10 }}>本地完成 / LOCAL</div>
            </div>
          </div>
        </div>
      </div>
    )
  },
  build: ({ root, tl }) => {
    tl.fromTo(root, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3 }, 0)
    tl.fromTo(sel(root, 'panel'), { autoAlpha: 0, y: 26 }, { autoAlpha: 1, y: 0, duration: 0.6, ease: 'power3.out' }, 0.2)
    TERM_LINES.forEach((l, i) => {
      const el = sel(root, `l${i}`)
      tl.fromTo(el, { autoAlpha: 0, clipPath: 'inset(0 100% 0 0)' }, { autoAlpha: 1, clipPath: 'inset(0 0% 0 0)', duration: 0.55, ease: 'none' }, 0.7 + i * 0.75)
      if (l.red) tl.fromTo(el.lastElementChild as HTMLElement, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.18, repeat: 5, yoyo: true }, 0.7 + i * 0.75 + 0.6)
    })
    tl.fromTo(sel(root, 'cursor'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.2, repeat: 5, yoyo: true }, 3.9)
    tl.fromTo(sel(root, 'zero'), { autoAlpha: 0, scale: 0.85 }, { autoAlpha: 1, scale: 1, duration: 0.5, ease: 'back.out(1.5)' }, 3.6)
    tl.fromTo(sel(root, 'hundred'), { autoAlpha: 0, scale: 0.85 }, { autoAlpha: 1, scale: 1, duration: 0.5, ease: 'back.out(1.5)' }, 4.0)
    tl.to(root, { autoAlpha: 0, duration: 0.4 }, 5.6)
  }
}

/* ───────────────────────── S6 批量流水线 ───────────────────────── */

const STRIP_FILES = [
  'nikon-z-8-01', 'nikon-z-8-04', 'nikon-d850-06', 'leica-m11-16', 'fujifilm-x100v-04',
  'leica-m10-08', 'nikon-z-6-iii-09', 'nikon-d850-12', 'fujifilm-x-t5-10', 'nikon-z-6-iii-05',
  'leica-m11-13', 'fujifilm-x100v-13', 'nikon-d780-03', 'nikon-z-8-15'
]

const batch: SceneDef = {
  id: 'batch',
  dur: 5,
  render: (aspect: Aspect) => {
    const v = aspect === '9x16'
    const thumbH = v ? 300 : 240
    return (
      <div style={full({ background: 'var(--stage)', overflow: 'hidden' })}>
        <div data-anim="strip" style={{ position: 'absolute', top: v ? '16%' : '10%', left: 0, display: 'flex', gap: 10, width: 'max-content' }}>
          {STRIP_FILES.map((f) => (
            <div key={f} style={{ height: thumbH, width: thumbH * 1.4, overflow: 'hidden', flexShrink: 0 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={mediaUrl(`/samples/${f}.jpg`)} alt="" style={{ ...imgCover, height: thumbH }} loading="eager" />
            </div>
          ))}
        </div>
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            top: v ? '42%' : '48%',
            background: 'var(--page)',
            borderTop: '1px solid var(--line)',
            padding: v ? '52px 60px' : '44px 96px',
            display: 'flex',
            flexDirection: 'column',
            gap: 26
          }}
        >
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 22 }}>
              <span style={hudStyle(15)}>FRAME</span>
              <span data-anim="count" style={{ fontSize: v ? 110 : 92, fontWeight: 700, lineHeight: 1, fontVariantNumeric: 'tabular-nums' }}>
                000
              </span>
              <span style={{ fontSize: v ? 40 : 32, color: 'var(--muted)' }}>/ 128</span>
            </div>
            <span data-anim="hud" style={hudStyle(15)}>
              批量流水线 / BATCH PRODUCTION LINE
            </span>
          </div>
          <div style={{ height: 4, background: 'var(--line)', position: 'relative' }}>
            <div data-anim="bar" style={{ position: 'absolute', inset: 0, background: gold, transform: 'scaleX(0)', transformOrigin: 'left center' }} />
          </div>
          <div style={{ display: 'flex', gap: 40 }}>
            {['W-01', 'W-02', 'W-03', 'W-04'].map((id, i) => (
              <span key={id} data-anim={`w${i}`} style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 15 }}>
                <span data-anim={`wd${i}`} style={{ width: 8, height: 8, background: gold, display: 'inline-block' }} />
                <span style={{ color: 'var(--muted)' }}>{id}</span>
                <span style={{ color: 'var(--ink)' }}>RENDERING</span>
              </span>
            ))}
          </div>
        </div>
      </div>
    )
  },
  build: ({ root, tl }) => {
    const strip = sel(root, 'strip')
    const count = sel(root, 'count')
    tl.fromTo(root, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.25 }, 0)
    tl.fromTo(strip, { x: 0 }, { x: -900, duration: 5, ease: 'none' }, 0)
    const o = { v: 0 }
    tl.to(
      o,
      {
        v: 128,
        duration: 4.2,
        ease: 'power1.in',
        onUpdate: () => {
          count.textContent = String(Math.min(128, Math.round(o.v))).padStart(3, '0')
        }
      },
      0.5
    )
    tl.to(sel(root, 'bar'), { scaleX: 1, duration: 4.2, ease: 'power1.in' }, 0.5)
    ;[0, 1, 2, 3].forEach((i) => {
      tl.fromTo(sel(root, `w${i}`), { autoAlpha: 0, y: 12 }, { autoAlpha: 1, y: 0, duration: 0.3 }, 0.6 + i * 0.18)
      tl.to(sel(root, `wd${i}`), { autoAlpha: 0.3, duration: 0.35, repeat: 6, yoyo: true }, 0.8 + i * 0.18)
    })
    tl.to(root, { autoAlpha: 0, duration: 0.4 }, 4.6)
  }
}

/* ───────────────────────── S7 放映室 ───────────────────────── */

const cinema: SceneDef = {
  id: 'cinema',
  dur: 4.5,
  render: (aspect: Aspect) => {
    const v = aspect === '9x16'
    return (
      <div style={full({ background: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center' })}>
        <div data-anim="frame" style={{ position: 'relative', width: v ? '92%' : '72%', aspectRatio: '16 / 9', background: '#000', border: '1px solid rgba(255,255,255,0.28)', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <WatermarkRender
            alt="cinema frame"
            job={{ sample: '/samples/nikon-z-6-iii-05.jpg', templateId: 'corner-minimal', maxLongEdge: 1600 }}
            style={{ maxWidth: '96%', maxHeight: '94%', objectFit: 'contain' }}
          />
          <div data-anim="rec" style={{ position: 'absolute', left: 22, top: 18, display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ width: 12, height: 12, background: nikonRed, display: 'inline-block' }} />
            <span style={{ ...hudStyle(15), color: '#fff' }}>REC</span>
          </div>
          <div style={{ position: 'absolute', right: 22, top: 20, ...hudStyle(14), color: 'rgba(255,255,255,.75)' }}>
            1920×1080 · MP4
          </div>
        </div>
        <div data-anim="title" style={{ position: 'absolute', left: '50%', bottom: v ? '16%' : '12%', transform: 'translateX(-50%)', textAlign: 'center', whiteSpace: 'nowrap' }}>
          <div style={{ fontSize: v ? 52 : 42, fontWeight: 700, color: '#fff', letterSpacing: '0.1em' }}>放映室 · 尼康 Z 特调</div>
          <div style={{ ...hudStyle(14), color: 'rgba(255,255,255,.65)', marginTop: 10 }}>PROJECTOR ROOM · NIKON Z MODE</div>
        </div>
        <div data-anim="end" style={{ position: 'absolute', inset: 0, background: nikonRed, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <span style={{ fontSize: v ? 150 : 130, fontWeight: 700, color: '#fff', letterSpacing: '0.3em', transform: 'translateX(0.15em)' }}>END</span>
        </div>
      </div>
    )
  },
  build: ({ root, tl }) => {
    const frame = sel(root, 'frame')
    tl.fromTo(root, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.25 }, 0)
    tl.fromTo(frame, { autoAlpha: 0, scale: 1.05 }, { autoAlpha: 1, scale: 1, duration: 0.9, ease: 'power2.out' }, 0.2)
    tl.fromTo(sel(root, 'rec'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.2, repeat: 7, yoyo: true }, 0.6)
    tl.fromTo(sel(root, 'title'), { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: 0.6 }, 1.6)
    tl.to(frame, { scale: 1.015, duration: 2.4, ease: 'none' }, 1.2)
    tl.fromTo(sel(root, 'end'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.4 }, 3.8)
    tl.to(sel(root, 'title'), { autoAlpha: 0, duration: 0.3 }, 3.7)
    tl.to(root, { autoAlpha: 0, duration: 0.25 }, 4.25)
  }
}

/* ───────────────────────── S8 CTA ───────────────────────── */

export const cta: SceneDef = {
  id: 'cta',
  dur: 5,
  render: (aspect: Aspect) => {
    const v = aspect === '9x16'
    return (
      <div style={full({ background: 'var(--page)', display: 'flex', alignItems: 'center', justifyContent: 'center' })}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: v ? 34 : 28 }}>
          <div data-anim="word" style={{ fontSize: v ? 150 : 132, fontWeight: 700, letterSpacing: '0.22em', lineHeight: 1, display: 'flex' }}>
            {'PICSEAL'.split('').map((ch, i) => (
              <span key={i} data-anim="ch" style={{ display: 'inline-block' }}>
                {ch}
              </span>
            ))}
          </div>
          <div data-anim="tag" style={{ fontSize: v ? 34 : 27, fontWeight: 600, letterSpacing: '0.14em' }}>
            完全开源 · 免费 / OPEN SOURCE · FREE
          </div>
          <div style={{ display: 'flex', flexDirection: v ? 'column' : 'row', gap: 18, marginTop: 8 }}>
            <div data-anim="u1" style={{ border: '1px solid var(--line)', padding: '16px 30px', fontSize: 21, fontWeight: 600, letterSpacing: '0.05em' }}>
              picseal.zhiweio.me
            </div>
            <div data-anim="u2" style={{ border: '1px solid var(--line)', padding: '16px 30px', fontSize: 21, fontWeight: 600, letterSpacing: '0.02em' }}>
              github.com/zhiweio/picseal
            </div>
          </div>
          <div data-anim="st" style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 6 }}>
            <span style={{ width: 9, height: 9, background: 'var(--ok)', display: 'inline-block' }} />
            <span style={hudStyle(14)}>本地生成 · 无需注册 / RUNS LOCALLY</span>
          </div>
          <div data-anim="nik" style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 4 }}>
            <span style={{ width: 9, height: 9, background: nikonRed, display: 'inline-block' }} />
            <span style={{ fontSize: 16, color: 'var(--muted)', letterSpacing: '0.06em' }}>尼康用户 · 试试「Z 字红标」模板</span>
          </div>
        </div>
      </div>
    )
  },
  build: ({ root, tl }) => {
    tl.fromTo(root, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.3 }, 0)
    tl.fromTo(root.querySelectorAll('[data-anim="ch"]'), { autoAlpha: 0, y: 30 }, { autoAlpha: 1, y: 0, duration: 0.5, stagger: 0.06, ease: 'power2.out' }, 0.2)
    tl.fromTo(sel(root, 'tag'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.5 }, 1.0)
    ;['u1', 'u2'].forEach((k, i) => {
      tl.fromTo(sel(root, k), { autoAlpha: 0, y: 20 }, { autoAlpha: 1, y: 0, duration: 0.45 }, 1.5 + i * 0.25)
    })
    tl.fromTo(sel(root, 'st'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.4 }, 2.1)
    tl.fromTo(sel(root, 'nik'), { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.4 }, 2.5)
    tl.to(sel(root, 'nik').firstElementChild as HTMLElement, { autoAlpha: 0.25, duration: 0.4, repeat: 3, yoyo: true }, 2.7)
    tl.to({}, { duration: 2.2 }) // 收尾持停
  }
}

/* ───────────────────────── 场景清单 ───────────────────────── */

export const SCENES_169: SceneDef[] = [cold, brand, nikon, templates, local, batch, cinema, cta]
export const SCENES_916: SceneDef[] = [cold, brand, nikon, templates, batch, cta]

export const SCENE_DUR_169 = SCENES_169.reduce((a, s) => a + s.dur, 0) // 47.5s
export const SCENE_DUR_916 = SCENES_916.reduce((a, s) => a + s.dur, 0) // 29.5s
