'use client'

import type { CSSProperties, ReactNode } from 'react'
import { WatermarkRender } from '../WatermarkRender'
import { BottomChrome, FeatureRow, Frame, Headline, LandscapeBackdropShell, PhotoSlot, StatusDot, TopChrome } from './parts'
import { P34 } from './portrait'
import { V916 } from './vertical'

const GOLD = 'var(--accent)'
const photoFit: CSSProperties = { maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', display: 'block' }

/* 档案墙底图（Blender 渲染，与产品 photo-case 同源） */
const WALL = { src: '/promo/blender-archive-3x4.jpg' }
const WALL_LAND = { src: '/promo/blender-archive-16x9.jpg', grain: true }
const WALL_VERT = { src: '/promo/blender-archive-9x16.jpg' }

/** 毛玻璃档案格位：真实水印渲染 + 玻璃边（产品 photo-case 语义） */
function GlassSlot({ children, empty, style }: { children?: ReactNode; empty?: boolean; style?: CSSProperties }) {
  return (
    <div
      style={{
        position: 'relative',
        aspectRatio: '4.45 / 3.35',
        border: '1px solid var(--line)',
        background: empty ? 'transparent' : 'rgba(10, 20, 34, 0.55)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        boxShadow: empty ? 'none' : '0 8px 30px rgba(0,0,0,0.4)',
        ...style
      }}
    >
      {empty ? (
        <div style={{ position: 'absolute', inset: 6, border: '1px dashed rgba(208, 226, 243, 0.28)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <span className="hud-label" style={{ fontSize: 9 }}>虚位以待 / AWAITS</span>
        </div>
      ) : (
        children
      )}
      {/* 玻璃高光斜切 */}
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(115deg, rgba(255,255,255,0.10) 0%, transparent 28%)', pointerEvents: 'none' }} />
    </div>
  )
}

export function ArcXhsCover() {
  return (
    <Frame w={P34.w} h={P34.h} backdrop={{ ...WALL, tint: 'rgba(6, 13, 24, 0.35)' }}>
      <TopChrome code="NO. PSL-2026-ARC // MY ARCHIVE" />
      <div style={{ padding: '44px 4px 0' }}>
        <div className="hud-label" style={{ color: GOLD, fontSize: 11 }}>个人档案馆 / MY ARCHIVE</div>
        <h1 style={{ margin: '14px 0 0', fontSize: 64, fontWeight: 700, lineHeight: 1.22, letterSpacing: '0.02em' }}>
          把你的作品，
          <br />
          砌上档案墙
        </h1>
        <p style={{ margin: '16px 0 0', fontSize: 19, lineHeight: 1.7, color: 'var(--muted)', letterSpacing: '0.05em' }}>
          整卷拖进来，本地收录成你的个人档案馆——120 张入馆，按拍摄时间上墙。
        </p>
      </div>
      <PhotoSlot>
        <div style={{ width: '88%', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
          <GlassSlot>
            <WatermarkRender alt="frame 1" job={{ sample: '/samples/nikon-z-8-04.jpg', templateId: 'nikon-z', maxLongEdge: 800 }} style={{ ...photoFit, maxHeight: '94%' }} />
          </GlassSlot>
          <GlassSlot>
            <WatermarkRender alt="frame 2" job={{ sample: '/samples/leica-m10-08.jpg', templateId: 'card-shadow', maxLongEdge: 800 }} style={{ ...photoFit, maxHeight: '94%' }} />
          </GlassSlot>
          <GlassSlot>
            <WatermarkRender alt="frame 3" job={{ sample: '/samples/fujifilm-x100v-04.jpg', templateId: 'banner', maxLongEdge: 800 }} style={{ ...photoFit, maxHeight: '94%' }} />
          </GlassSlot>
          <GlassSlot>
            <WatermarkRender alt="frame 4" job={{ sample: '/samples/nikon-z-8-01.jpg', templateId: 'corner-minimal', maxLongEdge: 800 }} style={{ ...photoFit, maxHeight: '94%' }} />
          </GlassSlot>
          <GlassSlot>
            <WatermarkRender alt="frame 5" job={{ sample: '/samples/leica-m11-16.jpg', templateId: 'caption', maxLongEdge: 800 }} style={{ ...photoFit, maxHeight: '94%' }} />
          </GlassSlot>
          <GlassSlot empty />
        </div>
      </PhotoSlot>
      <div>
        <FeatureRow index="01" zh="全程本地收录 · 不经网络" en="LOCAL INTAKE" zhSize={19} />
        <FeatureRow index="02" zh="120 张入馆 · 至多 432 格位" en="ADMISSION AT 120" zhSize={19} />
        <FeatureRow index="03" zh="按拍摄时间排布 · 点击解密" en="SORTED BY EXIF TIME" zhSize={19} />
      </div>
      <div style={{ height: 24 }} />
      <BottomChrome />
    </Frame>
  )
}

export function ArcXhsIntake() {
  const collected = 118
  const slots = Array.from({ length: 36 }, (_, i) => i < 31)
  return (
    <Frame w={P34.w} h={P34.h} backdrop={{ src: '/promo/tex-filmgrain.jpg', opacity: 0.85, grain: false, tint: 'rgba(8, 18, 31, 0.55)' }}>
      <TopChrome code="NO. PSL-2026-ARC // ARCHIVE INTAKE" />
      <div style={{ padding: '44px 4px 0' }}>
        <Headline zh="档案征集" en="ARCHIVE INTAKE" size={68} />
        <p style={{ margin: '16px 0 0', fontSize: 19, lineHeight: 1.7, color: 'var(--muted)', letterSpacing: '0.05em' }}>
          整个文件夹或一批照片拖进来：本地解析、去重、跳过非图片——征集满 120 张即可入馆。
        </p>
      </div>
      {/* 征集面板 */}
      <div style={{ padding: '32px 4px 0' }}>
        <div style={{ border: '1px solid var(--line)', background: 'rgba(8, 18, 31, 0.6)', padding: '26px 32px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <span style={{ fontSize: 52, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
              {collected}
              <span style={{ fontSize: 22, color: 'var(--muted)', fontWeight: 400 }}> / 120</span>
            </span>
            <span className="hud-label">已收录 / COLLECTED</span>
          </div>
          {/* mini 墙 9×4 */}
          <div style={{ marginTop: 20, display: 'grid', gridTemplateColumns: 'repeat(9, 1fr)', gap: 6 }}>
            {slots.map((filled, i) => (
              <div key={i} style={{ aspectRatio: '4 / 3', background: filled ? 'var(--accent)' : 'transparent', border: filled ? 'none' : '1px dashed var(--line)', opacity: filled ? 0.85 : 1 }} />
            ))}
          </div>
          <div style={{ marginTop: 22, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="hud-label">解析中 2 · 还差 2 张</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 10, border: '1px solid var(--line)', padding: '10px 26px', fontSize: 15, fontWeight: 600, color: 'var(--muted)' }}>
              <StatusDot tone="accent" size={7} /> 入馆 · 待达标
            </span>
          </div>
        </div>
      </div>
      <PhotoSlot flex={0.72}>
        <WatermarkRender
          alt="archive frame"
          job={{ sample: '/samples/fujifilm-x-t5-10.jpg', templateId: 'card-blur', maxLongEdge: 1200 }}
          style={{ ...photoFit, maxHeight: '84%' }}
        />
      </PhotoSlot>
      <div style={{ borderTop: '1px solid var(--line)', padding: '14px 4px 0', display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <span style={{ fontSize: 17, fontWeight: 600, letterSpacing: '0.06em' }}>快门继续，光影在路上</span>
        <span className="hud-label" style={{ fontSize: 10 }}>KEEP SHOOTING, LIGHT IS COMING</span>
      </div>
      <div style={{ height: 20 }} />
      <BottomChrome />
    </Frame>
  )
}

export function ArcX() {
  return (
    <LandscapeBackdropShell
      w={1600}
      h={900}
      backdrop={WALL_LAND}
      code="NO. PSL-2026-ARC // MY ARCHIVE"
      en="HANG YOUR WALL"
      headline={
        <>
          把你的作品，
          <br />
          砌上档案墙
        </>
      }
      sub="整卷拖进来，本地收录成个人档案馆。120 张入馆，按拍摄时间排布，点击单帧解密查看。"
      features={[
        ['01', '全程本地 · IndexedDB 收录', 'LOCAL INTAKE'],
        ['02', '120 张入馆 · 432 格位', 'THE WALL AWAITS'],
        ['03', 'PICSEAL // DECRYPT 检视', 'DECRYPT & INSPECT']
      ]}
    />
  )
}

export function ArcDouyin() {
  return (
    <Frame w={V916.w} h={V916.h} pad={56} backdrop={{ ...WALL_VERT, tint: 'rgba(6, 13, 24, 0.35)' }}>
      <TopChrome code="NO. PSL-2026-ARC // MY ARCHIVE" density={1.3} />
      <div style={{ padding: '56px 4px 0' }}>
        <div className="hud-label" style={{ color: GOLD, fontSize: 13 }}>个人档案馆 / MY ARCHIVE</div>
        <h1 style={{ margin: '18px 0 0', fontSize: 82, fontWeight: 700, lineHeight: 1.22, letterSpacing: '0.02em' }}>
          把你的作品，
          <br />
          砌上档案墙
        </h1>
        <p style={{ margin: '20px 0 0', fontSize: 24, lineHeight: 1.7, color: 'var(--muted)', letterSpacing: '0.05em' }}>
          整卷拖进来 · 120 张入馆 · 按拍摄时间上墙
        </p>
      </div>
      <PhotoSlot>
        <div style={{ width: '88%', display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
          <GlassSlot>
            <WatermarkRender alt="frame 1" job={{ sample: '/samples/nikon-z-8-04.jpg', templateId: 'nikon-z', maxLongEdge: 800 }} style={{ ...photoFit, maxHeight: '94%' }} />
          </GlassSlot>
          <GlassSlot>
            <WatermarkRender alt="frame 2" job={{ sample: '/samples/fujifilm-x100v-04.jpg', templateId: 'banner', maxLongEdge: 800 }} style={{ ...photoFit, maxHeight: '94%' }} />
          </GlassSlot>
          <GlassSlot>
            <WatermarkRender alt="frame 3" job={{ sample: '/samples/nikon-z-8-01.jpg', templateId: 'corner-minimal', maxLongEdge: 800 }} style={{ ...photoFit, maxHeight: '94%' }} />
          </GlassSlot>
          <GlassSlot empty />
        </div>
      </PhotoSlot>
      <div>
        <FeatureRow index="01" zh="全程本地收录 · 不经网络" en="LOCAL INTAKE" zhSize={24} density={1.3} />
        <FeatureRow index="02" zh="档案墙虚位以待" en="THE WALL AWAITS" zhSize={24} density={1.3} />
      </div>
      <div style={{ height: 32 }} />
      <BottomChrome density={1.3} />
    </Frame>
  )
}
