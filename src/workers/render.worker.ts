/// <reference lib="webworker" />
import { outputName } from '@/core/output-name'
import type { PhotoMeta, WatermarkTemplate } from '@/core/types'
import {
  ensureResizeKernelReady,
  flushPicaDraws,
  FontBook,
  LogoBook,
  setResizeKernel
} from '@/core/render/canvas-utils'
import { renderPhoto } from '@/core/render'
import { copyExif, type ImageType } from '@/core/exif/writer'
import type { WorkerRequest, WorkerResponse } from './protocol'

const fonts = new FontBook()
const logos = new LogoBook()

function post(response: WorkerResponse, transfer: Transferable[] = []): void {
  ;(self as unknown as Worker).postMessage(response, transfer)
}

async function decode(file: Blob): Promise<ImageBitmap> {
  return createImageBitmap(file, { imageOrientation: 'from-image' })
}

function canvasToBlob(canvas: OffscreenCanvas, format: string, quality?: number): Promise<Blob> {
  return canvas.convertToBlob({ type: `image/${format}`, quality })
}

async function handleThumbnail(id: string, file: File, longEdge: number): Promise<void> {
  const bitmap = await decode(file)
  const scale = Math.min(1, longEdge / Math.max(bitmap.width, bitmap.height))
  const w = Math.max(1, Math.round(bitmap.width * scale))
  const h = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = new OffscreenCanvas(w, h)
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(bitmap, 0, 0, w, h)
  bitmap.close()
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.72 })
  post({ id, ok: true, kind: 'thumbnail', blob, width: w, height: h })
}

async function handlePreview(
  id: string,
  file: File,
  meta: PhotoMeta,
  template: WatermarkTemplate,
  maxLongEdge: number,
  resizeKernel?: 'halving' | 'pica'
): Promise<void> {
  setResizeKernel(resizeKernel ?? 'halving')
  await ensureResizeKernelReady()
  const bitmap = await decode(file)
  const { canvas, photoRect } = await renderPhoto({
    photo: bitmap,
    meta,
    template,
    logoBook: logos,
    fonts,
    options: { maxLongEdge, watermark: true }
  })
  bitmap.close()
  await flushPicaDraws()
  // 预览用无损 PNG：JPEG 4:2:0 色度抽样会让文字边缘发糊/锯齿（对比 semi-utils quality95+4:4:4）
  const blob = await canvasToBlob(canvas, 'png')
  post({ id, ok: true, kind: 'preview', blob, width: canvas.width, height: canvas.height, photoRect })
}

async function handleExport(req: Extract<WorkerRequest, { kind: 'export' }>): Promise<void> {
  const { id, file, meta, template, settings } = req
  setResizeKernel(req.resizeKernel ?? 'halving')
  await ensureResizeKernelReady()
  const bitmap = await decode(file)
  const { canvas } = await renderPhoto({
    photo: bitmap,
    meta,
    template,
    logoBook: logos,
    fonts,
    options: { maxLongEdge: settings.longEdge, watermark: true }
  })
  bitmap.close()
  await flushPicaDraws()

  let blob = await canvasToBlob(canvas, settings.format, settings.quality)
  const filename = outputName(file, meta, settings, req.index)
  let exifFailed = false

  if (settings.keepExif) {
    try {
      const sourceBuf = await file.arrayBuffer()
      const withExif = await copyExif(
        sourceBuf,
        req.sourceType as ImageType,
        await blob.arrayBuffer(),
        settings.format
      )
      blob = new Blob([withExif], { type: blob.type })
    } catch {
      exifFailed = Boolean(meta.make || meta.model || meta.dateTimeOriginal || meta.lens || meta.gps)
    }
  }

  post({ id, ok: true, kind: 'export', blob, filename, exifFailed })
}

self.addEventListener('message', (event: MessageEvent<WorkerRequest>) => {
  const req = event.data
  void (async () => {
    try {
      switch (req.kind) {
        case 'thumbnail':
          await handleThumbnail(req.id, req.file, req.longEdge)
          break
        case 'preview':
          await handlePreview(
            req.id,
            req.file,
            req.meta,
            req.template,
            req.maxLongEdge,
            req.resizeKernel
          )
          break
        case 'export':
          await handleExport(req)
          break
      }
    } catch (err) {
      post({
        id: req.id,
        ok: false,
        error: err instanceof Error ? err.message : String(err)
      })
    }
  })()
})
