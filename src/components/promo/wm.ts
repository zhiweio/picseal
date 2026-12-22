'use client'

import { readPhotoMeta } from '@/core/exif/reader'
import { getRenderPool } from '@/workers/pool'
import { getBuiltinTemplate } from '@/core/templates/builtin'
import { mediaUrl } from '@/core/media-url'
import { SAMPLE_FILE } from '@/lib/sample-ids'
import type { WatermarkTemplate } from '@/core/types'

export interface WmJob {
  sample: string
  templateId: string
  font?: string
  fontScale?: number
  markColor?: string
  maxLongEdge?: number
}

/**
 * 把一张样片送进渲染 worker 池合成水印图（与 studio 预览/导出同一条路径），
 * 返回 blob URL 供 <img> 展示。仅浏览器环境可运行。
 */
export async function renderWm(job: WmJob): Promise<string> {
  const prefix = '/samples/'
  if (!job.sample.startsWith(prefix) || !SAMPLE_FILE.test(job.sample.slice(prefix.length))) {
    throw new Error('Invalid sample path')
  }
  const res = await fetch(mediaUrl(job.sample))
  if (!res.ok) throw new Error(`sample fetch failed: ${job.sample}`)
  const blob = await res.blob()
  const meta = await readPhotoMeta(blob)

  const base = getBuiltinTemplate(job.templateId)
  if (!base) throw new Error(`unknown template: ${job.templateId}`)
  const template = JSON.parse(JSON.stringify(base)) as WatermarkTemplate
  if (job.font) template.typography.font = job.font
  if (job.fontScale) template.typography.scale = job.fontScale
  if (job.markColor) template.typography.markColor = job.markColor

  const file = new File([blob], job.sample.split('/').pop() ?? 'sample.jpg', { type: blob.type || 'image/jpeg' })
  const out = await getRenderPool().run({
    kind: 'preview',
    file,
    meta,
    template,
    maxLongEdge: job.maxLongEdge ?? 2400
  })
  if (!(out.ok && out.kind === 'preview')) throw new Error('worker preview render failed')
  return URL.createObjectURL(out.blob)
}
