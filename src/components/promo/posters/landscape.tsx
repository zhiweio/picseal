'use client'

import { samplePath } from '@/lib/sample-ids'
import type { CSSProperties, ReactNode } from 'react'
import { WatermarkRender } from '../WatermarkRender'
import { BottomChrome, FeatureRow, Frame, StatusDot, TopChrome } from './parts'

/* 横版设计稿基准 1600×900：X（1600×900 原尺寸）、bilibili 1920×1080 与 YouTube 1280×720 由 ScaleBox 等比缩放 */
export const L169 = { w: 1600, h: 900 }

const photoFit: CSSProperties = { maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', display: 'block' }
const NIKON = 'var(--color-nikon)'

function LandscapeShell({
  code,
  accent,
  headline,
  sub,
  en,
  features,
  photo,
  footerNote,
  backdrop
}: {
  code: string
  accent?: string
  headline: ReactNode
  sub: string
  en: string
  features: Array<[string, string, string]>
  photo: ReactNode
  footerNote: ReactNode
  backdrop?: Parameters<typeof Frame>[0]['backdrop']
}) {
  return (
    <Frame w={L169.w} h={L169.h} accent={accent} pad={44} backdrop={backdrop}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <TopChrome code={code} accent={accent} density={1.05} />
        <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '0.92fr 1.08fr', gap: 44, padding: '30px 4px 22px', minHeight: 0 }}>
          {/* 左栏：文案 */}
          <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
            <div className="hud-label" style={{ fontSize: 11, color: accent }}>
              {en}
            </div>
            <h1 style={{ margin: '16px 0 0', fontSize: 58, fontWeight: 700, lineHeight: 1.22, letterSpacing: '0.02em' }}>{headline}</h1>
            <p style={{ margin: '18px 0 0', fontSize: 17, lineHeight: 1.75, color: 'var(--muted)', letterSpacing: '0.04em' }}>{sub}</p>
            <div style={{ marginTop: 'auto', paddingTop: 18 }}>
              {features.map(([i, zh, en2]) => (
                <FeatureRow key={i} index={i} zh={zh} en={en2} accent={accent} zhSize={16} density={1} />
              ))}
            </div>
          </div>
          {/* 右栏：真实渲染图 */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 0 }}>{photo}</div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderTop: '1px solid var(--line)', paddingTop: 12 }}>
          <span style={{ fontSize: 16, fontWeight: 600, letterSpacing: '0.06em' }}>picseal.zhiweio.me</span>
          <span className="hud-label" style={{ fontSize: 10, color: accent }}>{footerNote}</span>
          <span className="hud-label" style={{ fontSize: 10 }}>github.com/zhiweio/picseal</span>
        </div>
      </div>
    </Frame>
  )
}

export function GenX() {
  return (
    <LandscapeShell
      code="NO. PSL-2026-GEN // BROWSER LOCAL"
      en="GIVE EVERY PHOTO ITS PROVENANCE"
      headline={
        <>
          你的照片，
          <br />
          配上它的出处
        </>
      }
      sub="相机品牌风格信息水印，解码 / 合成 / 导出全部在浏览器本地完成。照片永不上传，批量流水线出片。"
      backdrop={{ src: '/promo/tex-lightleak.jpg', grain: true, tint: 'rgba(8, 18, 31, 0.6)' }}
      features={[
        ['01', '17 品牌模板 / 官方排版美学', 'OFFICIAL-STYLE LAYOUT'],
        ['02', '照片永不上传 / 离线可用', 'LOCAL ONLY'],
        ['03', 'EXIF 完整保留', 'METADATA PRESERVED']
      ]}
      photo={
        <WatermarkRender
          alt="banner render"
          job={{ sample: samplePath('camel'), templateId: 'banner' }}
          style={{ ...photoFit, maxHeight: '94%' }}
        />
      }
      footerNote="完全开源 / 免费 / OPEN SOURCE / FREE"
    />
  )
}

export function NikX() {
  return (
    <LandscapeShell
      code="NO. PSL-2026-Z8 // NIKON Z EDITION"
      accent={NIKON}
      en="FOR NIKON SHOOTERS"
      headline={
        <>
          尼康 Z 的
          <br />
          红色仪式感
        </>
      }
      sub="官方字形复刻的 Z 字红标水印——机身、镜头、参数、时间，按尼康官方排版落在每一张照片上。"
      backdrop={{ src: '/promo/tex-redstage.jpg', grain: true, tint: 'rgba(8, 18, 31, 0.62)' }}
      features={[
        ['01', 'Z 字红标 / 官方双笔画 Z 字形', 'Z MARK / OFFICIAL GLYPH'],
        ['02', '机身铭牌 NIKON 字标复刻', 'BODY-PLATE WORDMARK'],
        ['03', '放映室 / 尼康 Z 特调模式', 'CINEMA / NIKON Z MODE']
      ]}
      photo={
        <WatermarkRender
          alt="nikon-z render"
          job={{ sample: samplePath('quetzal'), templateId: 'nikon-z' }}
          style={{ ...photoFit, maxHeight: '94%' }}
        />
      }
      footerNote={
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <StatusDot tone="rec" size={8} /> 尼康用户专刊 / NIKON EDITION
        </span>
      }
    />
  )
}

/* YouTube 缩略图可加大字号，但复用横版设计稿即可保证一致性 */
export { GenX as GenBili, GenX as GenYt, NikX as NikBili, NikX as NikYt }
