'use client'

import type { ComponentType } from 'react'
import { ScaleBox } from './parts'
import { P34, GenXhsCover, GenXhsLocal, GenXhsBatch, GenXhsExif, NikXhsCover, NikXhsGlyph, NikXhsCinema } from './portrait'
import { L169, GenX, NikX } from './landscape'
import { V916, GenDouyin, NikDouyin } from './vertical'
import { CinXhsCover, CinXhsSteps, CinX, CinDouyin } from './cinema'
import { ArcXhsCover, ArcXhsIntake, ArcX, ArcDouyin } from './archive'

export interface PosterDef {
  /** 输出文件名（不含扩展名） */
  id: string
  /** 输出像素尺寸（CSS px；截图按 dsf=2 输出 2 倍图） */
  w: number
  h: number
  design: { w: number; h: number }
  Comp: ComponentType
}

const p = (id: string, Comp: ComponentType): PosterDef => ({ id, w: P34.w, h: P34.h, design: P34, Comp })
const l = (id: string, w: number, Comp: ComponentType): PosterDef => ({ id, w, h: Math.round((w * L169.h) / L169.w), design: L169, Comp })
const v = (id: string, Comp: ComponentType): PosterDef => ({ id, w: V916.w, h: V916.h, design: V916, Comp })

export const POSTERS: PosterDef[] = [
  // 通用线 / 小红书 3:4 轮播
  p('gen-xhs-cover', GenXhsCover),
  p('gen-xhs-local', GenXhsLocal),
  p('gen-xhs-batch', GenXhsBatch),
  p('gen-xhs-exif', GenXhsExif),
  // 尼康线 / 小红书 3:4 轮播
  p('nik-xhs-cover', NikXhsCover),
  p('nik-xhs-glyph', NikXhsGlyph),
  p('nik-xhs-cinema', NikXhsCinema),
  // 横版：X / bilibili / YouTube
  l('gen-x', 1600, GenX),
  l('gen-bili', 1920, GenX),
  l('gen-yt', 1280, GenX),
  l('nik-x', 1600, NikX),
  l('nik-bili', 1920, NikX),
  l('nik-yt', 1280, NikX),
  // 抖音 9:16
  v('gen-douyin', GenDouyin),
  v('nik-douyin', NikDouyin),
  // 放映室套
  p('cin-xhs-cover', CinXhsCover),
  p('cin-xhs-steps', CinXhsSteps),
  l('cin-x', 1600, CinX),
  l('cin-bili', 1920, CinX),
  l('cin-yt', 1280, CinX),
  v('cin-douyin', CinDouyin),
  // 个人档案馆套
  p('arc-xhs-cover', ArcXhsCover),
  p('arc-xhs-intake', ArcXhsIntake),
  l('arc-x', 1600, ArcX),
  l('arc-bili', 1920, ArcX),
  l('arc-yt', 1280, ArcX),
  v('arc-douyin', ArcDouyin)
]

export function findPoster(id: string | undefined): PosterDef | undefined {
  return POSTERS.find((p) => p.id === id)
}

export function PosterSheet({ def }: { def: PosterDef }) {
  const { w, h, design, Comp } = def
  const scaled = w !== design.w || h !== design.h
  return (
    <div style={{ width: w, height: h, overflow: 'hidden' }}>
      {scaled ? (
        <ScaleBox w={w} h={h} dw={design.w} dh={design.h}>
          <Comp />
        </ScaleBox>
      ) : (
        <Comp />
      )}
    </div>
  )
}
