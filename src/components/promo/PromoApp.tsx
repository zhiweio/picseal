'use client'

import { useEffect } from 'react'
import { POSTERS, findPoster, PosterSheet } from './posters/registry'
import { SceneStage } from './scenes/SceneStage'
import { WatermarkRender } from './WatermarkRender'
import type { Aspect, SceneGroup } from './scenes/scene-kit'

const SCENE_GROUPS = new Set(['promo', 'cinema', 'archive'])

/**
 * 宣传物料录制底板：?poster=<id> 渲染单张海报；?scene=promo&aspect=16x9&capture=1
 * 渲染宣传片舞台（capture 模式暴露逐帧 seek 供录制脚本）。
 * 无参数时列出全部物料入口，便于人工预览。
 */
export function PromoApp({
  posterId,
  sceneId,
  aspect = '16x9',
  capture = false,
  bare = false,
  wmSample,
  wmTemplate
}: {
  posterId?: string
  sceneId?: string
  aspect?: Aspect
  capture?: boolean
  /** bare 模式：整页只渲染一张水印图（promo/scripts/capture-wm-frames.ts 的贴图捕获底板） */
  bare?: boolean
  wmSample?: string
  wmTemplate?: string
}) {
  useEffect(() => {
    ;(window as unknown as { __PROMO_POSTERS?: Array<{ id: string; w: number; h: number }> }).__PROMO_POSTERS =
      POSTERS.map(({ id, w, h }) => ({ id, w, h }))
  }, [])

  if (bare && wmSample) {
    return (
      <div style={{ background: '#000', minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <WatermarkRender
          alt="bare render"
          job={{ sample: wmSample, templateId: wmTemplate ?? 'nikon-z', maxLongEdge: 2400 }}
          style={{ maxWidth: '100%', maxHeight: '92vh', objectFit: 'contain' }}
        />
      </div>
    )
  }

  const sceneGroup = (sceneId && SCENE_GROUPS.has(sceneId) ? sceneId : 'promo') as SceneGroup
  if (sceneId) {
    return (
      <div style={{ background: '#000', minHeight: '100vh' }}>
        <SceneStage aspect={aspect} capture={capture} group={sceneGroup} />
      </div>
    )
  }

  const def = findPoster(posterId)
  if (def) {
    return (
      <div style={{ background: '#000', minHeight: '100vh', display: 'flex', alignItems: 'flex-start' }}>
        <PosterSheet def={def} />
      </div>
    )
  }

  return (
    <div style={{ padding: 40, fontFamily: 'var(--font-sans)', color: 'var(--ink)', background: 'var(--page)', minHeight: '100vh' }}>
      <div style={{ fontSize: 22, fontWeight: 700, letterSpacing: '0.2em' }}>PICSEAL PROMO</div>
      <p className="hud-label" style={{ marginTop: 12 }}>宣传物料内部工具 / ?poster=&lt;id&gt; 海报 / ?scene=promo 宣传片</p>
      <ul style={{ marginTop: 20, lineHeight: 2 }}>
        {POSTERS.map(({ id }) => (
          <li key={id}>
            <a href={`/promo?poster=${id}`} style={{ color: 'var(--accent)' }}>{`/promo?poster=${id}`}</a>
          </li>
        ))}
        <li>
          <a href="/promo?scene=promo&aspect=16x9" style={{ color: 'var(--accent)' }}>宣传片预览 16:9</a>
        </li>
        <li>
          <a href="/promo?scene=promo&aspect=9x16" style={{ color: 'var(--accent)' }}>宣传片预览 9:16</a>
        </li>
        <li>
          <a href="/promo?scene=cinema&aspect=16x9" style={{ color: 'var(--accent)' }}>放映室宣传片预览</a>
        </li>
        <li>
          <a href="/promo?scene=archive&aspect=16x9" style={{ color: 'var(--accent)' }}>档案馆宣传片预览</a>
        </li>
      </ul>
    </div>
  )
}
