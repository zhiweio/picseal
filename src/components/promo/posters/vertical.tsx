'use client'

import { samplePath } from '@/lib/sample-ids'
import type { CSSProperties } from 'react'
import { WatermarkRender } from '../WatermarkRender'
import { BottomChrome, FeatureRow, Frame, Headline, PhotoSlot, StatusDot, TopChrome } from './parts'

/* 抖音竖版设计稿基准 1080×1920 */
export const V916 = { w: 1080, h: 1920 }

const photoFit: CSSProperties = { maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', display: 'block' }
const NIKON = 'var(--color-nikon)'

export function GenDouyin() {
  return (
    <Frame w={V916.w} h={V916.h} pad={56} backdrop={{ src: '/promo/tex-lightleak.jpg', grain: true, tint: 'rgba(8, 18, 31, 0.6)' }}>
      <TopChrome code="NO. PSL-2026-GEN // BROWSER LOCAL" density={1.3} />
      <div style={{ padding: '60px 4px 0' }}>
        <Headline zh="你的照片，配上它的出处" en="PHOTO ARCHIVE TERMINAL" size={78} />
        <p style={{ margin: '22px 0 0', fontSize: 24, lineHeight: 1.7, color: 'var(--muted)', letterSpacing: '0.05em' }}>
          相机品牌风格信息水印 / 浏览器本地生成 / 照片永不上传
        </p>
      </div>
      <PhotoSlot>
        <WatermarkRender
          alt="banner render"
          job={{ sample: samplePath('camel'), templateId: 'banner' }}
          style={{ ...photoFit, maxHeight: '90%' }}
        />
      </PhotoSlot>
      <div>
        <FeatureRow index="01" zh="17 品牌模板 / 官方排版美学" en="OFFICIAL-STYLE LAYOUT" zhSize={24} density={1.3} />
        <FeatureRow index="02" zh="批量流水线 / EXIF 完整保留" en="BATCH / EXIF PRESERVED" zhSize={24} density={1.3} />
      </div>
      <div style={{ height: 34 }} />
      <BottomChrome density={1.3} />
    </Frame>
  )
}

export function NikDouyin() {
  return (
    <Frame w={V916.w} h={V916.h} pad={56} accent={NIKON} backdrop={{ src: '/promo/tex-redstage.jpg', grain: true, tint: 'rgba(8, 18, 31, 0.62)' }}>
      <TopChrome code="NO. PSL-2026-Z8 // NIKON Z EDITION" accent={NIKON} density={1.3} />
      <div style={{ padding: '60px 4px 0' }}>
        <div className="hud-label" style={{ color: NIKON, fontSize: 13, display: 'flex', alignItems: 'center', gap: 12 }}>
          <StatusDot tone="rec" size={11} /> FOR NIKON SHOOTERS / 尼康用户专刊
        </div>
        <h1 style={{ margin: '18px 0 0', fontSize: 84, fontWeight: 700, lineHeight: 1.2, letterSpacing: '0.02em' }}>
          尼康 Z 的
          <br />
          红色仪式感
        </h1>
        <p style={{ margin: '22px 0 0', fontSize: 24, lineHeight: 1.7, color: 'var(--muted)', letterSpacing: '0.05em' }}>
          官方字形复刻 Z 字红标 / 机身铭牌字标 / 放映室尼康 Z 特调
        </p>
      </div>
      <PhotoSlot>
        <WatermarkRender
          alt="nikon-z render"
          job={{ sample: samplePath('quetzal'), templateId: 'nikon-z' }}
          style={{ ...photoFit, maxHeight: '90%' }}
        />
      </PhotoSlot>
      <div>
        <FeatureRow index="01" zh="Z 字红标 / 官方双笔画 Z 字形" en="Z MARK / OFFICIAL GLYPH" accent={NIKON} zhSize={24} density={1.3} />
        <FeatureRow index="02" zh="开源免费 / 在线即用" en="OPEN SOURCE / FREE" accent={NIKON} zhSize={24} density={1.3} />
      </div>
      <div style={{ height: 34 }} />
      <BottomChrome accent={NIKON} density={1.3} />
    </Frame>
  )
}
