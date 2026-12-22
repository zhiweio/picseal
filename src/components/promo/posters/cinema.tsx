'use client'

import { samplePath } from '@/lib/sample-ids'
import type { CSSProperties } from 'react'
import { WatermarkRender } from '../WatermarkRender'
import { BottomChrome, FeatureRow, FinCard, Frame, Headline, LandscapeBackdropShell, PhotoSlot, ScreenFrame, StatusDot, TopChrome } from './parts'
import { P34 } from './portrait'
import { V916 } from './vertical'

const NIKON = 'var(--color-nikon)'
const photoFit: CSSProperties = { maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', display: 'block' }

/* 放映厅底图（Blender 渲染，与产品投影仪同源） */
const HALL = { src: '/promo/blender-cinema-3x4.jpg' }
const HALL_LAND = { src: '/promo/blender-cinema-16x9.jpg', grain: true }
const HALL_VERT = { src: '/promo/blender-cinema-9x16.jpg' }

export function CinXhsCover() {
  return (
    <Frame w={P34.w} h={P34.h} accent={NIKON} backdrop={{ ...HALL, tint: 'rgba(5, 10, 18, 0.30)' }}>
      <TopChrome code="NO. PSL-2026-CIN // PROJECTION ROOM" accent={NIKON} />
      <div style={{ padding: '44px 4px 0' }}>
        <div className="hud-label" style={{ color: NIKON, fontSize: 11, display: 'flex', alignItems: 'center', gap: 10 }}>
          <StatusDot tone="rec" size={9} /> 放映室 / PROJECTION ROOM
        </div>
        <h1 style={{ margin: '14px 0 0', fontSize: 64, fontWeight: 700, lineHeight: 1.22, letterSpacing: '0.02em' }}>
          把一卷照片，
          <br />
          剪成一部电影
        </h1>
        <p style={{ margin: '16px 0 0', fontSize: 19, lineHeight: 1.7, color: 'var(--muted)', letterSpacing: '0.05em' }}>
          16–48 张照片 → 开场片段 + 配乐 → 直出 1080p MP4，B 站就绪。
        </p>
      </div>
      <PhotoSlot>
        <ScreenFrame style={{ width: '86%' }}>
          <WatermarkRender
            alt="screen frame"
            job={{ sample: samplePath('concert'), templateId: 'corner-minimal', maxLongEdge: 1600 }}
            style={{ ...photoFit, maxHeight: '92%' }}
          />
          <div style={{ position: 'absolute', left: 16, bottom: 12, display: 'flex', alignItems: 'baseline', gap: 10 }}>
            <span className="hud-label" style={{ color: 'rgba(255,255,255,.6)', fontSize: 10 }}>FRAME</span>
            <span style={{ fontSize: 15, color: '#fff', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>003 / 016</span>
          </div>
        </ScreenFrame>
      </PhotoSlot>
      <div>
        <FeatureRow index="01" zh="装片 16–48 张 / 拖拽定顺序" en="LOAD THE REEL" accent={NIKON} zhSize={19} />
        <FeatureRow index="02" zh="开场片段 / 配乐 / 尼康 Z 特调" en="SCORE & TITLES" accent={NIKON} zhSize={19} />
        <FeatureRow index="03" zh="所见即所录 / 直出 1080p MP4" en="WYSIWYG EXPORT" accent={NIKON} zhSize={19} />
      </div>
      <div style={{ height: 24 }} />
      <BottomChrome accent={NIKON} />
    </Frame>
  )
}

export function CinXhsSteps() {
  const steps: Array<[string, string, string, string]> = [
    ['01', '装片 / LOAD', '拖入或挑选 16–48 张，拖拽缩略图自定义放映顺序', samplePath('balloon')],
    ['02', '配剪 / SCORE', '开场片段与配乐可换可关，红卡片尾自动生成', samplePath('alpine')],
    ['03', '开演 / SCREEN', '放映并录制：1920×1080 / 30fps / MP4 直下', samplePath('lantern')]
  ]
  return (
    <Frame w={P34.w} h={P34.h} accent={NIKON} backdrop={{ src: '/promo/tex-filmgrain.jpg', opacity: 0.85, grain: false, tint: 'rgba(8, 18, 31, 0.55)' }}>
      <TopChrome code="NO. PSL-2026-CIN // THREE STEPS" accent={NIKON} />
      <div style={{ padding: '44px 4px 0' }}>
        <Headline zh="三步，开演" en="THREE STEPS TO THE PREMIERE" accent={NIKON} size={68} />
      </div>
      <div style={{ padding: '34px 4px 0', display: 'flex', flexDirection: 'column', gap: 18 }}>
        {steps.map(([i, title, desc, sample]) => (
          <div key={i} style={{ border: '1px solid var(--line)', background: 'rgba(8, 18, 31, 0.62)', padding: '20px 26px', display: 'grid', gridTemplateColumns: '150px 1fr', gap: 22, alignItems: 'center' }}>
            <ScreenFrame rec={false} spec="">
              <WatermarkRender alt={title} job={{ sample, templateId: 'corner-minimal', maxLongEdge: 900 }} style={{ ...photoFit, maxHeight: '88%' }} />
            </ScreenFrame>
            <div>
              <div style={{ fontSize: 22, fontWeight: 700, letterSpacing: '0.04em' }}>
                <span style={{ color: NIKON, marginRight: 12 }}>{i}</span>
                {title}
              </div>
              <p style={{ margin: '10px 0 0', fontSize: 16, lineHeight: 1.65, color: 'var(--muted)' }}>{desc}</p>
            </div>
          </div>
        ))}
      </div>
      <PhotoSlot flex={0.9}>
        <FinCard style={{ width: '72%' }} />
      </PhotoSlot>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderTop: '1px solid var(--line)', paddingTop: 12 }}>
        <span style={{ fontSize: 15, fontWeight: 600, letterSpacing: '0.06em' }}>picseal.zhiweio.me</span>
        <span className="hud-label" style={{ fontSize: 10, color: NIKON }}>片尾红卡 / 尼康红 / NIKON-RED END CARD</span>
        <span className="hud-label" style={{ fontSize: 10 }}>github.com/zhiweio/picseal</span>
      </div>
    </Frame>
  )
}

export function CinX() {
  return (
    <LandscapeBackdropShell
      w={1600}
      h={900}
      backdrop={HALL_LAND}
      code="NO. PSL-2026-CIN // PROJECTION ROOM"
      accent={NIKON}
      en="TURN A ROLL INTO A FILM"
      headline={
        <>
          把一卷照片，
          <br />
          剪成一部电影
        </>
      }
      sub="16–48 张照片，配开场与配乐，放映并录制——1080p MP4 直出，B 站就绪。"
      features={[
        ['01', '装片 16–48 张 / 顺序可调', 'LOAD THE REEL'],
        ['02', '尼康红 HUD / 片尾红卡', 'NIKON-RED END CARD'],
        ['03', '所见即所录 / MP4 直下', 'WYSIWYG EXPORT']
      ]}
    >
      <ScreenFrame style={{ width: '88%' }}>
        <WatermarkRender
          alt="screen frame"
          job={{ sample: samplePath('concert'), templateId: 'corner-minimal', maxLongEdge: 1500 }}
          style={{ ...photoFit, maxHeight: '92%' }}
        />
      </ScreenFrame>
    </LandscapeBackdropShell>
  )
}

export function CinDouyin() {
  return (
    <Frame w={V916.w} h={V916.h} pad={56} accent={NIKON} backdrop={{ ...HALL_VERT, tint: 'rgba(5, 10, 18, 0.32)' }}>
      <TopChrome code="NO. PSL-2026-CIN // PROJECTION ROOM" accent={NIKON} density={1.3} />
      <div style={{ padding: '56px 4px 0' }}>
        <div className="hud-label" style={{ color: NIKON, fontSize: 13, display: 'flex', alignItems: 'center', gap: 12 }}>
          <StatusDot tone="rec" size={11} /> 放映室 / PROJECTION ROOM
        </div>
        <h1 style={{ margin: '18px 0 0', fontSize: 82, fontWeight: 700, lineHeight: 1.22, letterSpacing: '0.02em' }}>
          把一卷照片，
          <br />
          剪成一部电影
        </h1>
        <p style={{ margin: '20px 0 0', fontSize: 24, lineHeight: 1.7, color: 'var(--muted)', letterSpacing: '0.05em' }}>
          16–48 张照片 / 开场 + 配乐 / 1080p MP4 直出
        </p>
      </div>
      <PhotoSlot>
        <ScreenFrame style={{ width: '90%' }}>
          <WatermarkRender
            alt="screen frame"
            job={{ sample: samplePath('concert'), templateId: 'corner-minimal', maxLongEdge: 1400 }}
            style={{ ...photoFit, maxHeight: '92%' }}
          />
        </ScreenFrame>
      </PhotoSlot>
      <div>
        <FeatureRow index="01" zh="装片 16–48 张 / 顺序可调" en="LOAD THE REEL" accent={NIKON} zhSize={24} density={1.3} />
        <FeatureRow index="02" zh="所见即所录 / B 站就绪" en="WYSIWYG EXPORT" accent={NIKON} zhSize={24} density={1.3} />
      </div>
      <div style={{ height: 32 }} />
      <BottomChrome accent={NIKON} density={1.3} />
    </Frame>
  )
}
