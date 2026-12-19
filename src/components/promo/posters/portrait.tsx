'use client'

import type { CSSProperties, ReactNode } from 'react'
import { useEffect } from 'react'
import { FontBook } from '@/core/render/canvas-utils'
import { WatermarkRender } from '../WatermarkRender'
import { promoJobDone, promoJobStart } from '../promo-ready'
import { BottomChrome, FeatureRow, Frame, Headline, PhotoSlot, StatusDot, TopChrome } from './parts'

/* 设计稿基准 1242×1656（小红书 3:4），所有竖版海报共用此坐标 */
export const P34 = { w: 1242, h: 1656 }

function Sub({ children, accent }: { children: ReactNode; accent?: string }) {
  return (
    <p
      style={{
        margin: '18px 0 0',
        fontSize: 19,
        lineHeight: 1.7,
        color: 'var(--muted)',
        letterSpacing: '0.05em',
        maxWidth: 940,
        ...(accent ? { color: accent } : {})
      }}
    >
      {children}
    </p>
  )
}

function Features({ items, accent }: { items: Array<[string, string, string]>; accent?: string }) {
  return (
    <div>
      {items.map(([i, zh, en]) => (
        <FeatureRow key={i} index={i} zh={zh} en={en} accent={accent} zhSize={19} />
      ))}
    </div>
  )
}

const photoFit: CSSProperties = { maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', display: 'block' }

/* ─────────── 通用线 ─────────── */

export function GenXhsCover() {
  return (
    <Frame w={P34.w} h={P34.h} backdrop={{ src: '/promo/tex-lightleak.jpg', grain: true, tint: 'rgba(8, 18, 31, 0.58)' }}>
      <TopChrome code="NO. PSL-2026-GEN // BROWSER LOCAL" />
      <div style={{ padding: '46px 4px 0' }}>
        <Headline zh="你的照片，配上它的出处" en="GIVE EVERY PHOTO ITS PROVENANCE" size={66} />
        <Sub>相机品牌风格信息水印 / 解码 / 合成 / 导出，全程在你的浏览器本地完成。</Sub>
      </div>
      <PhotoSlot>
        <WatermarkRender
          alt="banner template render"
          job={{ sample: '/samples/fujifilm-x100v-04.jpg', templateId: 'banner' }}
          style={{ ...photoFit, maxHeight: '88%' }}
        />
      </PhotoSlot>
      <Features
        items={[
          ['01', '照片永不上传', 'LOCAL ONLY'],
          ['02', '官方排版美学 / 17 品牌模板', 'OFFICIAL-STYLE LAYOUT'],
          ['03', '批量流水线 / EXIF 完整保留', 'BATCH / EXIF PRESERVED']
        ]}
      />
      <div style={{ height: 26 }} />
      <BottomChrome />
    </Frame>
  )
}

export function GenXhsLocal() {
  return (
    <Frame w={P34.w} h={P34.h} backdrop={{ src: '/promo/tex-filmgrain.jpg', grain: true, tint: 'rgba(8, 18, 31, 0.6)' }}>
      <TopChrome code="NO. PSL-2026-PRIVACY // ZERO UPLOAD" />
      <div style={{ padding: '46px 4px 0' }}>
        <Headline zh="照片，永不上传" en="PHOTOS NEVER LEAVE YOUR BROWSER" size={72} />
        <Sub>没有账号，没有云端，没有队列。EXIF 解码、水印合成、打包导出，全部发生在这台设备的浏览器里——关掉网页，一切照旧。</Sub>
      </div>
      {/* 隐私示意：浏览器 ↔ 云端 断开的规则线 */}
      <div style={{ padding: '34px 4px 6px' }}>
        <div style={{ border: '1px solid var(--line)', padding: '30px 34px', display: 'flex', flexDirection: 'column', gap: 22 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 18, fontWeight: 600 }}>
              <StatusDot tone="ok" /> 你的浏览器 / THIS BROWSER
            </span>
            <span className="hud-label">解码 / 合成 / 导出</span>
          </div>
          <div style={{ position: 'relative', height: 1, background: 'var(--line)' }}>
            <div style={{ position: 'absolute', left: '50%', top: -1, transform: 'translateX(-50%) rotate(-45deg)', transformOrigin: 'center', width: 22, height: 3, background: 'var(--color-nikon)' }} />
            <span className="hud-label" style={{ position: 'absolute', left: '50%', top: 10, transform: 'translateX(-50%)', color: 'var(--color-nikon)' }}>
              NO UPLOAD / 不经网络
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--muted)' }}>
            <span className="hud-label">云端 / CLOUD</span>
            <span className="hud-label">无 / NULL</span>
          </div>
        </div>
      </div>
      <PhotoSlot flex={0.9}>
        <WatermarkRender
          alt="corner template render"
          job={{ sample: '/samples/fujifilm-x-t4-12.jpg', templateId: 'corner-minimal' }}
          style={{ ...photoFit, maxHeight: '86%' }}
        />
      </PhotoSlot>
      <Features
        items={[
          ['01', '离线可用 / PWA', 'WORKS OFFLINE'],
          ['02', '无账号 / 无水印费用', 'NO ACCOUNT / FREE'],
          ['03', '开源可查证', 'OPEN SOURCE, AUDITABLE']
        ]}
      />
      <div style={{ height: 26 }} />
      <BottomChrome />
    </Frame>
  )
}

export function GenXhsBatch() {
  const rows: Array<[string, string, string]> = [
    ['W-01', 'RENDERING', '62%'],
    ['W-02', 'RENDERING', '48%'],
    ['W-03', 'DONE', '100%'],
    ['W-04', 'DONE', '100%']
  ]
  return (
    <Frame w={P34.w} h={P34.h} backdrop={{ src: '/promo/tex-filmgrain.jpg', grain: true, tint: 'rgba(8, 18, 31, 0.6)' }}>
      <TopChrome code="NO. PSL-2026-BATCH // PRODUCTION LINE" />
      <div style={{ padding: '46px 4px 0' }}>
        <Headline zh="一卷照片，一次出片" en="ONE ROLL, ONE RUN" size={72} />
        <Sub>锁定一张样张的调法，整卷批量执行。拖放 / 粘贴 / 文件夹 / ZIP 五路导入，多线程渲染，边跑边打包成 ZIP。</Sub>
      </div>
      {/* 批量流水线面板：FRAME 计数 + worker 状态 */}
      <div style={{ padding: '34px 4px 6px' }}>
        <div style={{ border: '1px solid var(--line)', padding: '28px 34px', display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
            <span style={{ fontSize: 64, fontWeight: 700, letterSpacing: '0.04em', fontVariantNumeric: 'tabular-nums' }}>
              042<span style={{ fontSize: 26, color: 'var(--muted)', fontWeight: 400 }}> / 128</span>
            </span>
            <span className="hud-label">FRAMES / 批量进度</span>
          </div>
          <div style={{ height: 3, background: 'var(--line)', position: 'relative' }}>
            <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: '33%', background: 'var(--accent)' }} />
          </div>
          {rows.map(([id, st, pct]) => (
            <div key={id} style={{ display: 'grid', gridTemplateColumns: '70px 1fr auto', alignItems: 'center', gap: 14 }}>
              <span className="hud-label" style={{ color: 'var(--ink)' }}>{id}</span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 15 }}>
                <StatusDot tone={st === 'DONE' ? 'ok' : 'accent'} size={7} />
                <span style={{ color: st === 'DONE' ? 'var(--muted)' : 'var(--ink)' }}>{st}</span>
              </span>
              <span className="hud-label" style={{ fontVariantNumeric: 'tabular-nums' }}>{pct}</span>
            </div>
          ))}
        </div>
      </div>
      <PhotoSlot flex={0.85}>
        <WatermarkRender
          alt="banner render"
          job={{ sample: '/samples/leica-m10-08.jpg', templateId: 'banner' }}
          style={{ ...photoFit, maxHeight: '86%' }}
        />
      </PhotoSlot>
      <Features
        items={[
          ['01', '五通道导入：拖放 / 粘贴 / 文件夹 / ZIP', '5-CHANNEL IMPORT'],
          ['02', '多线程渲染 / 内存峰值≈单张', 'WORKER POOL'],
          ['03', '边渲染边打包 / 流式 ZIP', 'STREAMING ZIP']
        ]}
      />
      <div style={{ height: 26 }} />
      <BottomChrome />
    </Frame>
  )
}

export function GenXhsExif() {
  const fields: Array<[string, string, string]> = [
    ['$model', '机型', 'NIKON Z 8'],
    ['$lens', '镜头', 'NIKKOR Z 70-200mm f/2.8'],
    ['$param', '参数', '70mm / f/2.8 / 1/500s / ISO 64'],
    ['$datetime', '时间', '2025:05:01 18:42:07'],
    ['$gps', '定位', '39.9042° N, 116.4074° E']
  ]
  return (
    <Frame w={P34.w} h={P34.h} backdrop={{ src: '/promo/tex-filmgrain.jpg', grain: true, tint: 'rgba(8, 18, 31, 0.6)' }}>
      <TopChrome code="NO. PSL-2026-EXIF // METADATA PRESERVED" />
      <div style={{ padding: '46px 4px 0' }}>
        <Headline zh="EXIF，完整保留" en="METADATA IN, METADATA OUT" size={72} />
        <Sub>机身、镜头、参数、时间、定位——从原片读出，写进导出文件。HEIC 转 JPEG 也不丢，出处跟着照片走。</Sub>
      </div>
      <div style={{ padding: '34px 4px 6px' }}>
        <div style={{ border: '1px solid var(--line)' }}>
          {fields.map(([token, zh, sample], i) => (
            <div
              key={token}
              style={{
                display: 'grid',
                gridTemplateColumns: '150px 90px 1fr',
                gap: 16,
                padding: '14px 26px',
                borderTop: i === 0 ? 'none' : '1px solid var(--line)',
                alignItems: 'baseline'
              }}
            >
              <span style={{ fontSize: 18, fontWeight: 600, color: 'var(--accent)', letterSpacing: '0.04em' }}>{token}</span>
              <span className="hud-label">{zh}</span>
              <span style={{ fontSize: 16, color: 'var(--muted)', fontVariantNumeric: 'tabular-nums' }}>{sample}</span>
            </div>
          ))}
        </div>
      </div>
      <PhotoSlot flex={0.9}>
        <WatermarkRender
          alt="caption render"
          job={{ sample: '/samples/leica-m11-16.jpg', templateId: 'caption' }}
          style={{ ...photoFit, maxHeight: '86%' }}
        />
      </PhotoSlot>
      <Features
        items={[
          ['01', 'EXIF 从原片带到导出件', 'WRITE-BACK VIA WASM'],
          ['02', 'JPEG / PNG / WebP 全支持', 'CROSS-FORMAT'],
          ['03', '11 款可选排版字体', '11 TYPOGRAPHY FONTS']
        ]}
      />
      <div style={{ height: 26 }} />
      <BottomChrome />
    </Frame>
  )
}

/* ─────────── 尼康线 ─────────── */

const NIKON_ACCENT = 'var(--color-nikon)'

const Z8_META = {
  brandId: 'nikon',
  make: 'NIKON CORPORATION',
  model: 'NIKON Z 8',
  modelPretty: 'NIKON Z 8',
  lens: 'NIKKOR Z 70-200mm f/2.8 VR S',
  focal35: 180,
  fNumber: 2.8,
  exposureTime: 1 / 640,
  iso: 2500
}

export function NikXhsCover() {
  return (
    <Frame w={P34.w} h={P34.h} accent={NIKON_ACCENT} backdrop={{ src: '/promo/tex-redstage.jpg', grain: true, tint: 'rgba(8, 18, 31, 0.6)' }}>
      <TopChrome code="NO. PSL-2026-Z8 // NIKON Z EDITION" accent={NIKON_ACCENT} edition="PHOTO ARCHIVE TERMINAL" />
      <div style={{ padding: '46px 4px 0' }}>
        <div className="hud-label" style={{ color: NIKON_ACCENT, fontSize: 11 }}>
          FOR NIKON SHOOTERS / 尼康用户专刊
        </div>
        <h1 style={{ margin: '14px 0 0', fontSize: 66, fontWeight: 700, lineHeight: 1.18, letterSpacing: '0.02em' }}>
          尼康 Z 的
          <br />
          红色仪式感
        </h1>
        <Sub>官方字形复刻的 Z 字红标水印——机身、镜头、参数、时间，按尼康官方排版，落在每一张照片上。</Sub>
      </div>
      <PhotoSlot>
        <WatermarkRender
          alt="nikon-z template render"
          job={{ sample: '/samples/nikon-z-8-04.jpg', templateId: 'nikon-z' }}
          style={{ ...photoFit, maxHeight: '88%' }}
        />
      </PhotoSlot>
      <Features
        accent={NIKON_ACCENT}
        items={[
          ['01', 'Z 字红标 / 官方双笔画 Z 字形', 'Z MARK / OFFICIAL GLYPH'],
          ['02', '机身铭牌 NIKON 字标复刻', 'BODY-PLATE WORDMARK'],
          ['03', '放映室 / 尼康 Z 特调模式', 'CINEMA / NIKON Z MODE']
        ]}
      />
      <div style={{ height: 26 }} />
      <BottomChrome accent={NIKON_ACCENT} />
    </Frame>
  )
}

/** 字形规格页：尼康三段锁定字形的活字样张 */
export function NikXhsGlyph() {
  return (
    <Frame w={P34.w} h={P34.h} accent={NIKON_ACCENT} backdrop={{ src: '/promo/tex-filmgrain.jpg', grain: true, tint: 'rgba(8, 18, 31, 0.6)' }}>
      <TopChrome code="NO. PSL-2026-TYPE // GLYPH SPECIMEN" accent={NIKON_ACCENT} />
      <div style={{ padding: '46px 4px 0' }}>
        <Headline zh="把官方字形，搬进浏览器" en="OFFICIAL GLYPHS, REPLICA IN BROWSER" accent={NIKON_ACCENT} size={62} />
        <Sub>三段品牌锁定字形：仅字号颜色可变，字体任何情况下不被替换——导出的每一行，都是机身铭牌的写法。</Sub>
      </div>
      <GlyphSpecimens />
      <PhotoSlot flex={0.72}>
        <WatermarkRender
          alt="nikon-z template render"
          job={{ sample: '/samples/nikon-z-6-iii-09.jpg', templateId: 'nikon-z' }}
          style={{ ...photoFit, maxHeight: '84%' }}
        />
      </PhotoSlot>
      <Features
        accent={NIKON_ACCENT}
        items={[
          ['01', 'Z 6II / Z 6III 代际数字：Archivo 700', 'GENERATION NUMERALS'],
          ['02', 'NIKKOR 不误匹配 / 只认 Z 系机型', 'NO FALSE MATCH'],
          ['03', '16 张尼康官方样片随附', '16 NIKON SAMPLES BUNDLED']
        ]}
      />
      <div style={{ height: 26 }} />
      <BottomChrome accent={NIKON_ACCENT} />
    </Frame>
  )
}

function GlyphSpecimens() {
  return (
    <GlyphLoader>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
        {/* Z 符号 */}
        <div style={{ borderTop: '1px solid var(--line)', borderBottom: '1px solid var(--line)', padding: '30px 8px', display: 'flex', alignItems: 'center', gap: 30 }}>
          <span style={{ fontFamily: "'Picseal NikonZSymbol'", fontSize: 120, lineHeight: 1, color: NIKON_ACCENT }}>Z</span>
          <div>
            <div style={{ fontSize: 21, fontWeight: 600 }}>Z 符号字形 / 红标</div>
            <div className="hud-label" style={{ marginTop: 8 }}>SPECIAL ALPHABETS P04 / 双笔画斜切 / 仅 Z 系机型启用</div>
          </div>
        </div>
        {/* NIKON 字标 */}
        <div style={{ borderBottom: '1px solid var(--line)', padding: '30px 8px', display: 'flex', alignItems: 'center', gap: 30 }}>
          <span style={{ fontFamily: "'Picseal Nikon Wordmark'", fontStyle: 'italic', fontSize: 64, lineHeight: 1, letterSpacing: '0.02em' }}>NIKON</span>
          <div>
            <div style={{ fontSize: 21, fontWeight: 600 }}>机身铭牌字标</div>
            <div className="hud-label" style={{ marginTop: 8 }}>NEXA BOLD / 合成斜体 / 恒随行色</div>
          </div>
        </div>
        {/* 代际数字 */}
        <div style={{ borderBottom: '1px solid var(--line)', padding: '30px 8px', display: 'flex', alignItems: 'center', gap: 30 }}>
          <span style={{ fontFamily: "'Picseal Archivo'", fontWeight: 700, fontSize: 64, lineHeight: 1, letterSpacing: '0.08em' }}>
            6<span style={{ marginLeft: 10 }}>II</span>
          </span>
          <div>
            <div style={{ fontSize: 21, fontWeight: 600 }}>代际罗马数字</div>
            <div className="hud-label" style={{ marginTop: 8 }}>ARCHIVO 700 / 宽字距 / Z 6II / Z 6III</div>
          </div>
        </div>
      </div>
    </GlyphLoader>
  )
}

/** 规格页字体经渲染字体管线预载，完成后才置 ready */
function GlyphLoader({ children }: { children: ReactNode }) {
  useBrandFonts(['brand-nikon', 'nikon-z-symbol', 'archivo'])
  return <div style={{ padding: '30px 4px 0' }}>{children}</div>
}

function useBrandFonts(families: string[]): void {
  useEffect(() => {
    promoJobStart()
    const book = new FontBook(document.fonts)
    Promise.all(families.map((f) => book.ensureFamily(f as never, false)))
      .catch((err) => console.warn('[promo] specimen font load failed:', err))
      .finally(() => promoJobDone())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}

export function NikXhsCinema() {
  return (
    <Frame w={P34.w} h={P34.h} accent={NIKON_ACCENT} backdrop={{ src: '/promo/tex-filmgrain.jpg', grain: true, tint: 'rgba(8, 18, 31, 0.6)' }}>
      <TopChrome code="NO. PSL-2026-CINEMA // NIKON Z MODE" accent={NIKON_ACCENT} />
      <div style={{ padding: '46px 4px 0' }}>
        <div className="hud-label" style={{ color: NIKON_ACCENT, fontSize: 11, display: 'flex', alignItems: 'center', gap: 10 }}>
          <StatusDot tone="rec" size={9} /> REC / 放映室放映中
        </div>
        <h1 style={{ margin: '14px 0 0', fontSize: 66, fontWeight: 700, lineHeight: 1.18, letterSpacing: '0.02em' }}>
          你的整卷，
          <br />
          一次放映
        </h1>
        <Sub>特调尼康 Z 模式：16–48 张照片，配一段尼康赞歌，真投影光路直出 1080p MP4——B 站就绪。</Sub>
      </div>
      <PhotoSlot>
        {/* 放映室画幅示意：16:9 黑场 + 尼康红 END 卡 */}
        <div
          style={{
            width: '100%',
            aspectRatio: '16 / 9',
            maxHeight: '86%',
            background: '#000',
            border: '1px solid var(--line)',
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <WatermarkRender
            alt="cinema frame"
            job={{ sample: '/samples/nikon-z-6-iii-05.jpg', templateId: 'corner-minimal' }}
            style={{ ...photoFit, maxHeight: '92%', maxWidth: '92%' }}
          />
          <div style={{ position: 'absolute', left: 18, top: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
            <StatusDot tone="rec" size={9} />
            <span className="hud-label" style={{ color: '#fff', fontSize: 11 }}>REC</span>
          </div>
          <div style={{ position: 'absolute', right: 18, top: 14 }}>
            <span className="hud-label" style={{ color: 'rgba(255,255,255,.72)', fontSize: 11 }}>1920×1080 / MP4</span>
          </div>
        </div>
      </PhotoSlot>
      <Features
        accent={NIKON_ACCENT}
        items={[
          ['01', '尼康红 HUD / 片尾红卡', 'NIKON-RED HUD & END CARD'],
          ['02', '节拍响应的背景乐轨', 'BEAT-REACTIVE SCORE'],
          ['03', '所见即所得的画布录制', 'WYSIWYG CANVAS REC']
        ]}
      />
      <div style={{ height: 26 }} />
      <BottomChrome accent={NIKON_ACCENT} />
    </Frame>
  )
}
