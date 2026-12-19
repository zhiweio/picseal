'use client'

import { useEffect, useLayoutEffect, useRef } from 'react'
import gsap from 'gsap'
import { STAGE, type Aspect, type SceneDef, type SceneGroup } from './scene-kit'
import { SCENES_169, SCENES_916 } from './scenes'
import { SCENES_CINEMA, SCENES_ARCHIVE, SCENES_CINEMA_916, SCENES_ARCHIVE_916, DUR } from './cinema-archive-scenes'
import { promoJobDone, promoJobStart } from '../promo-ready'
import { FontBook } from '@/core/render/canvas-utils'

declare global {
  interface Window {
    /** 帧步进录制协议：总帧数与逐帧 seek（capture 模式） */
    __PROMO_FPS?: number
    __PROMO_FRAMES?: number
    __seekFrame?: (n: number) => void
  }
}

const GROUPS: Record<SceneGroup, { h: SceneDef[]; v: SceneDef[] }> = {
  promo: { h: SCENES_169, v: SCENES_916 },
  cinema: { h: SCENES_CINEMA, v: SCENES_CINEMA_916 },
  archive: { h: SCENES_ARCHIVE, v: SCENES_ARCHIVE_916 }
}

/**
 * 宣传片场景舞台：固定像素舞台 + GSAP 主时间线。
 * capture=1 时暂停自动播放，暴露 window.__seekFrame(n) 供录制脚本逐帧截图；
 * 否则直接播放供人工预览。
 */
export function SceneStage({ aspect, capture, fps = 30, group = 'promo' }: { aspect: Aspect; capture: boolean; fps?: number; group?: SceneGroup }) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const { w, h } = STAGE[aspect]

  useLayoutEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) return
    const scenes = GROUPS[group][aspect === '16x9' ? 'h' : 'v']
    const totalDur = scenes.reduce((a, s) => a + s.dur, 0)

    gsap.defaults({ ease: 'power2.out' })
    const master = gsap.timeline({ paused: true })
    let acc = 0
    const locals: Array<gsap.core.Timeline> = []
    for (const def of scenes) {
      const section = wrap.querySelector(`[data-scene="${def.id}"]`) as HTMLElement | null
      if (!section) throw new Error(`scene section missing: ${def.id}`)
      // 场景根与内层 full() 容器都要显形（full() 内联 visibility:hidden 防剧透）
      const inner = section.firstElementChild as HTMLElement | null
      const local = gsap.timeline()
      local.set(inner ? [section, inner] : section, { visibility: 'visible' }, 0)
      def.build({ root: section, tl: local, aspect })
      local.set(inner ? [section, inner] : section, { visibility: 'hidden' }, def.dur)
      master.add(local, acc)
      locals.push(local)
      acc += def.dur
    }

    if (capture) {
      master.pause(0)
      window.__PROMO_FPS = fps
      window.__PROMO_FRAMES = Math.round(totalDur * fps)
      window.__seekFrame = (n: number) => {
        const t = Math.min(totalDur, Math.max(0, n / fps))
        // 第二参数 suppressEvents=false：逐帧录制依赖 onUpdate（计数器等）在 seek 时触发
        master.pause(t, false)
      }
    } else {
      master.play(0)
    }

    return () => {
      window.__seekFrame = undefined
      master.kill()
      locals.forEach((l) => l.kill())
    }
  }, [aspect, capture, fps, group])

  // 就绪协议：字体 + 品牌字体 + 全部图片解码完成后置 ready
  useEffect(() => {
    promoJobStart()
    const book = new FontBook(document.fonts)
    Promise.all([
      document.fonts.ready,
      book.ensureFamily('nikon-z-symbol', false).catch(() => undefined),
      book.ensureFamily('brand-nikon', false).catch(() => undefined),
      book.ensureFamily('archivo', false).catch(() => undefined)
    ])
      .then(async () => {
        const imgs = Array.from(document.querySelectorAll('img'))
        await Promise.all(imgs.map((im) => (im.complete ? Promise.resolve() : new Promise<void>((r) => { im.onload = () => r(); im.onerror = () => r() }))))
      })
      .catch(() => undefined)
      .finally(() => promoJobDone())
  }, [aspect, group])

  return (
    <div
      ref={wrapRef}
      style={{ position: 'relative', width: w, height: h, overflow: 'hidden', background: '#000' }}
    >
      {GROUPS[group][aspect === '16x9' ? 'h' : 'v'].map((def) => (
        <section key={def.id} data-scene={def.id} style={{ position: 'absolute', inset: 0, visibility: 'hidden' }}>
          {def.render(aspect)}
        </section>
      ))}
    </div>
  )
}
