'use client'

import { useEffect, type CSSProperties, type ReactNode } from 'react'
import { promoJobDone, promoJobStart } from '../promo-ready'

/* ───────────────────────── 版式基件 ───────────────────────── */

/** 设计稿坐标 → 目标输出尺寸的等比缩放容器（文字按最终分辨率光栅化，保持锐利） */
export function ScaleBox({
  w,
  h,
  dw,
  dh,
  children
}: {
  w: number
  h: number
  dw: number
  dh: number
  children: ReactNode
}) {
  const s = Math.min(w / dw, h / dh)
  return (
    <div style={{ width: w, height: h, overflow: 'hidden', position: 'relative', background: 'var(--page)' }}>
      <div style={{ width: dw, height: dh, transform: `scale(${s})`, transformOrigin: 'top left' }}>{children}</div>
    </div>
  )
}

const NIKON = 'var(--color-nikon)'
const GOLD = 'var(--accent)'

/** 海报基底：底图（可选）+ 颗粒纹理 + 内缩 1px 规则线框 */
export function Frame({
  w,
  h,
  children,
  pad = 48,
  accent = GOLD,
  backdrop
}: {
  w: number
  h: number
  children: ReactNode
  pad?: number
  accent?: string
  /** 底图层：Blender 渲染 / z-image 纹理，全幅 cover；叠加统一颗粒与暗角 */
  backdrop?: { src: string; opacity?: number; grain?: boolean; tint?: string }
}) {
  useFontsReady()
  return (
    <div
      style={{
        width: w,
        height: h,
        background: 'var(--page)',
        color: 'var(--ink)',
        fontFamily: 'var(--font-sans)',
        position: 'relative',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column'
      }}
    >
      {backdrop ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={backdrop.src}
            alt=""
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              opacity: backdrop.opacity ?? 1
            }}
          />
          {backdrop.grain ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src="/promo/tex-filmgrain.jpg"
              alt=""
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: 0.5, mixBlendMode: 'overlay' }}
            />
          ) : null}
          {backdrop.tint ? (
            <div style={{ position: 'absolute', inset: 0, background: backdrop.tint }} />
          ) : null}
          {/* 暗角：内容可读性 */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'radial-gradient(120% 90% at 50% 40%, transparent 55%, rgba(4, 10, 19, 0.55) 100%)'
            }}
          />
        </>
      ) : null}
      <div
        style={{
          position: 'absolute',
          inset: pad / 2,
          border: '1px solid var(--line)',
          pointerEvents: 'none'
        }}
      />
      {/* 四角定位刻度 */}
      {[
        { top: pad / 2 - 1, left: pad / 2 - 1 },
        { top: pad / 2 - 1, right: pad / 2 - 1 },
        { bottom: pad / 2 - 1, left: pad / 2 - 1 },
        { bottom: pad / 2 - 1, right: pad / 2 - 1 }
      ].map((pos, i) => (
        <div key={i} style={{ position: 'absolute', width: 10, height: 10, ...pos }}>
          <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 1, background: accent }} />
          <div style={{ position: 'absolute', top: 0, left: 0, bottom: 0, width: 1, background: accent }} />
        </div>
      ))}
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          padding: pad,
          minHeight: 0,
          position: 'relative'
        }}
      >
        {children}
      </div>
    </div>
  )
}

/** 确保 chrome 用到的字体族已注册（MiSans 由 globals.css 声明，等待 fonts.ready 即可） */
function useFontsReady(): void {
  useEffect(() => {
    promoJobStart()
    document.fonts.ready.finally(() => promoJobDone())
  }, [])
}

export function StatusDot({ tone = 'ok', size = 8 }: { tone?: 'ok' | 'accent' | 'rec'; size?: number }) {
  const color = tone === 'rec' ? NIKON : tone === 'accent' ? GOLD : 'var(--ok)'
  return <span style={{ width: size, height: size, background: color, display: 'inline-block', flexShrink: 0 }} />
}

/** 顶部 chrome：字标 + 双语微标签 + 档案编号 */
export function TopChrome({
  edition = 'PHOTO ARCHIVE TERMINAL',
  code,
  accent = GOLD,
  density = 1
}: {
  edition?: string
  code: string
  accent?: string
  density?: number
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 * density }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 * density }}>
          <span
            style={{
              fontSize: 30 * density,
              fontWeight: 700,
              letterSpacing: '0.22em',
              lineHeight: 1
            }}
          >
            PICSEAL
          </span>
          <span style={{ display: 'flex', alignItems: 'center', gap: 7 * density, transform: 'translateY(-2px)' }}>
            <StatusDot tone="ok" size={8 * density} />
            <span className="hud-label" style={{ fontSize: 10 * density }}>
              READY
            </span>
          </span>
        </div>
        <span className="hud-label" style={{ fontSize: 10 * density, color: accent, letterSpacing: '0.14em' }}>
          {code}
        </span>
      </div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderTop: '1px solid var(--line)',
          paddingTop: 10 * density
        }}
      >
        <span className="hud-label" style={{ fontSize: 10 * density }}>
          影像档案终端 / {edition}
        </span>
        <span className="hud-label" style={{ fontSize: 10 * density }}>
          完全开源 / 免费 / OPEN SOURCE / FREE
        </span>
      </div>
    </div>
  )
}

/** 底部 chrome：链接行 */
export function BottomChrome({ accent = GOLD, density = 1 }: { accent?: string; density?: number }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 * density }}>
      <div style={{ borderTop: '1px solid var(--line)', paddingTop: 12 * density, display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <span style={{ fontSize: 15 * density, fontWeight: 600, letterSpacing: '0.06em' }}>
          picseal.zhiweio.me
        </span>
        <span className="hud-label" style={{ fontSize: 10 * density, color: accent }}>
          github.com/zhiweio/picseal
        </span>
      </div>
    </div>
  )
}

/** 大标题块：中文主标 + 英文微标 */
export function Headline({
  zh,
  en,
  accent = GOLD,
  size = 64,
  density = 1
}: {
  zh: string
  en: string
  accent?: string
  size?: number
  density?: number
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 * density }}>
      <div className="hud-label" style={{ fontSize: 11 * density, color: accent }}>
        {en}
      </div>
      <h1
        style={{
          margin: 0,
          fontSize: size,
          fontWeight: 700,
          lineHeight: 1.18,
          letterSpacing: '0.02em'
        }}
      >
        {zh}
      </h1>
    </div>
  )
}

/** 特性行：编号 + 中文 + 英文微标 */
export function FeatureRow({
  index,
  zh,
  en,
  accent = GOLD,
  density = 1,
  zhSize = 20
}: {
  index: string
  zh: string
  en: string
  accent?: string
  density?: number
  zhSize?: number
}) {
  return (
    <div
      style={{
        borderTop: '1px solid var(--line)',
        paddingTop: 12 * density,
        paddingBottom: 12 * density,
        display: 'grid',
        gridTemplateColumns: `${44 * density}px 1fr auto`,
        alignItems: 'baseline',
        gap: 10 * density
      }}
    >
      <span style={{ fontSize: 12 * density, color: accent, letterSpacing: '0.1em', fontWeight: 600 }}>{index}</span>
      <span style={{ fontSize: zhSize * density, fontWeight: 600, letterSpacing: '0.04em' }}>{zh}</span>
      <span className="hud-label" style={{ fontSize: 10 * density }}>
        {en}
      </span>
    </div>
  )
}

/** 照片展示位：真实水印渲染图按框 contain 居中 */
export function PhotoSlot({
  children,
  flex = 1,
  style
}: {
  children: ReactNode
  flex?: number
  style?: CSSProperties
}) {
  return (
    <div
      style={{
        flex,
        minHeight: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '8px 0',
        position: 'relative',
        ...style
      }}
    >
      {children}
    </div>
  )
}

/* ───────────────────────── 放映室 / 档案馆共用件 ───────────────────────── */

/** 放映幕布框：16:9 黑场 + 真实水印渲染 + REC/规格角标（放映室语义） */
export function ScreenFrame({
  children,
  accent = NIKON,
  rec = true,
  spec = '1920×1080 / MP4',
  style
}: {
  children: ReactNode
  accent?: string
  rec?: boolean
  spec?: string
  style?: CSSProperties
}) {
  return (
    <div
      style={{
        width: '100%',
        aspectRatio: '16 / 9',
        maxHeight: '100%',
        background: '#05070b',
        border: '1px solid var(--line)',
        position: 'relative',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        ...style
      }}
    >
      {children}
      {rec ? (
        <div style={{ position: 'absolute', left: 16, top: 12, display: 'flex', alignItems: 'center', gap: 7 }}>
          <StatusDot tone="rec" size={8} />
          <span className="hud-label" style={{ color: '#fff', fontSize: 10 }}>REC</span>
        </div>
      ) : null}
      <div style={{ position: 'absolute', right: 16, top: 13 }}>
        <span className="hud-label" style={{ color: 'rgba(255,255,255,.7)', fontSize: 10 }}>{spec}</span>
      </div>
      {/* 对焦角标 */}
      {[
        { top: 8, left: 8, bp: { borderTop: `1px solid ${accent}`, borderLeft: `1px solid ${accent}` } },
        { top: 8, right: 8, bp: { borderTop: `1px solid ${accent}`, borderRight: `1px solid ${accent}` } },
        { bottom: 8, left: 8, bp: { borderBottom: `1px solid ${accent}`, borderLeft: `1px solid ${accent}` } },
        { bottom: 8, right: 8, bp: { borderBottom: `1px solid ${accent}`, borderRight: `1px solid ${accent}` } }
      ].map((c, i) => (
        <div key={i} style={{ position: 'absolute', width: 14, height: 14, ...c.bp, ...(c.top !== undefined ? { top: c.top } : {}), ...(c.bottom !== undefined ? { bottom: c.bottom } : {}), ...(c.left !== undefined ? { left: c.left } : {}), ...(c.right !== undefined ? { right: c.right } : {}) }} />
      ))}
    </div>
  )
}

/** FIN 片尾卡复刻（cinema engine 同款语义）：FIN + 尼康红杠 + 档期 + 署名 */
export function FinCard({ dates = '2025.03.02 - 2025.05.18', style }: { dates?: string; style?: CSSProperties }) {
  return (
    <div
      style={{
        background: '#07090d',
        border: '1px solid var(--line)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 18,
        padding: '44px 24px',
        ...style
      }}
    >
      <span style={{ fontSize: 84, fontWeight: 300, letterSpacing: '0.3em', color: '#f2efe8', transform: 'translateX(0.15em)', lineHeight: 1 }}>
        FIN
      </span>
      <div style={{ width: 56, height: 3, background: 'var(--color-nikon)' }} />
      <span className="hud-label" style={{ fontVariantNumeric: 'tabular-nums' }}>{dates}</span>
      <span className="hud-label" style={{ fontSize: 10 }}>
        <span style={{ color: 'var(--color-nikon)' }}>PICSEAL</span> PROJECTION ROOM
      </span>
    </div>
  )
}

/** 横版底图 shell：全幅背景图 + 左侧文案栏（半透明纱罩）+ 底部链接行 */
export function LandscapeBackdropShell({
  w,
  h,
  backdrop,
  code,
  en,
  accent,
  headline,
  sub,
  features,
  children
}: {
  w: number
  h: number
  backdrop: { src: string; opacity?: number; grain?: boolean }
  code: string
  en: string
  accent?: string
  headline: ReactNode
  sub: string
  features: Array<[string, string, string]>
  children?: ReactNode
}) {
  return (
    <Frame w={w} h={h} accent={accent} pad={44} backdrop={backdrop}>
      <TopChrome code={code} accent={accent} density={1.05} />
      <div style={{ flex: 1, display: 'flex', minHeight: 0, padding: '26px 0 20px' }}>
        <div
          style={{
            width: '42%',
            background: 'rgba(8, 18, 31, 0.78)',
            border: '1px solid var(--line)',
            padding: '34px 36px',
            display: 'flex',
            flexDirection: 'column',
            marginRight: 28
          }}
        >
          <div className="hud-label" style={{ fontSize: 11, color: accent }}>
            {en}
          </div>
          <h1 style={{ margin: '16px 0 0', fontSize: 52, fontWeight: 700, lineHeight: 1.24, letterSpacing: '0.02em' }}>{headline}</h1>
          <p style={{ margin: '16px 0 0', fontSize: 16, lineHeight: 1.75, color: 'var(--muted)', letterSpacing: '0.04em' }}>{sub}</p>
          <div style={{ marginTop: 'auto', paddingTop: 16 }}>
            {features.map(([i, zh, en2]) => (
              <FeatureRow key={i} index={i} zh={zh} en={en2} accent={accent} zhSize={15} />
            ))}
          </div>
        </div>
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', minWidth: 0 }}>{children}</div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderTop: '1px solid var(--line)', paddingTop: 12 }}>
        <span style={{ fontSize: 15, fontWeight: 600, letterSpacing: '0.06em' }}>picseal.zhiweio.me</span>
        <span className="hud-label" style={{ fontSize: 10, color: accent }}>完全开源 / 免费 / OPEN SOURCE / FREE</span>
        <span className="hud-label" style={{ fontSize: 10 }}>github.com/zhiweio/picseal</span>
      </div>
    </Frame>
  )
}
