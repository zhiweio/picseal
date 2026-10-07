'use client'

import type { ReactNode } from 'react'
import type gsap from 'gsap'

export type Aspect = '16x9' | '9x16'
export type SceneGroup = 'promo' | 'cinema' | 'archive'

export const STAGE: Record<Aspect, { w: number; h: number }> = {
  '16x9': { w: 1920, h: 1080 },
  '9x16': { w: 1080, h: 1920 }
}

export interface SceneCtx {
  /** 场景根 section 元素（选择器都应限定在它内部） */
  root: HTMLElement
  tl: gsap.core.Timeline
  aspect: Aspect
}

export interface SceneDef {
  id: string
  /** 秒 */
  dur: number
  build: (ctx: SceneCtx) => void
  render: (aspect: Aspect) => ReactNode
}

/* ── 布局小工具 ── */

export function full(inline: React.CSSProperties = {}): React.CSSProperties {
  return { position: 'absolute', inset: 0, visibility: 'hidden', ...inline }
}

export const hudStyle = (size = 15): React.CSSProperties => ({
  fontSize: size,
  letterSpacing: '0.18em',
  color: 'var(--muted)',
  textTransform: 'uppercase',
  fontWeight: 400
})

export const nikonRed = '#e01f26'
export const gold = '#d9ad7d'
export const inkDim = 'rgba(233, 238, 242, 0.72)'
