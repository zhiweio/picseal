'use client'

import { useCallback, useEffect, useState } from 'react'
import type { WatermarkTemplate } from '@/core/types'
import type { PhotoItem } from '@/stores/photos'
import { BlobUrlCache } from '@/lib/preview-cache'
import { getRenderPool } from '@/workers/pool'
import { usePreferences } from '@/stores/preferences'

export interface PreviewResult {
  url: string
  width: number
  height: number
  photoRect: { x: number; y: number; w: number; h: number }
  photoId: string
  template: WatermarkTemplate
}

const cache = new BlobUrlCache<PreviewResult>({ max: 12, getUrl: (value) => value.url })
// A mounted strip owns its own URLs. Evicting a blob never invalidates a visible thumbnail.
const minis = new Map<string, Blob>()

function cacheKey(photo: PhotoItem, template: WatermarkTemplate, edge: number, kernel: string) {
  return [photo.id, photo.metaStatus, edge, kernel, JSON.stringify(template)].join('|')
}

export function clearPreviewCache() {
  cache.clear()
  minis.clear()
}

export function purgePhotoCaches(photoId: string) {
  const prefix = photoId + '|'
  cache.deleteByPrefix(prefix)
  for (const key of minis.keys()) if (key.startsWith(prefix)) minis.delete(key)
}

export function usePreview(
  photo: PhotoItem | undefined,
  template: WatermarkTemplate,
  maxLongEdge = 2560
) {
  const [last, setLast] = useState<PreviewResult | null>(null)
  const [rendering, setRendering] = useState(false)
  const [failed, setFailed] = useState(false)
  const [nonce, setNonce] = useState(0)
  const resizeKernel = usePreferences((s) => s.resizeKernel)
  const key = photo ? cacheKey(photo, template, maxLongEdge, resizeKernel) : ''

  useEffect(() => {
    setFailed(false)
    if (!photo || photo.metaStatus === 'pending') {
      setLast(null)
      setRendering(!!photo)
      return
    }
    const cached = cache.get(key)
    if (cached) {
      setLast(cached)
      setRendering(false)
      return
    }
    const controller = new AbortController()
    const { signal } = controller
    setRendering(true)
    const timer = setTimeout(async () => {
      try {
        const res = await getRenderPool().run(
          {
            kind: 'preview',
            file: photo.file,
            meta: photo.meta ?? {},
            template,
            maxLongEdge,
            resizeKernel
          },
          signal
        )
        if (!res.ok || res.kind !== 'preview') throw new Error('Preview unavailable')
        if (signal.aborted) return
        const value = {
          url: URL.createObjectURL(res.blob),
          width: res.width,
          height: res.height,
          photoRect: res.photoRect,
          photoId: photo.id,
          template
        }
        cache.set(key, value)
        setLast(value)
      } catch {
        if (!signal.aborted) {
          setLast(null)
          setFailed(true)
        }
      } finally {
        if (!signal.aborted) setRendering(false)
      }
    }, 70)
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [photo, template, key, maxLongEdge, resizeKernel, nonce])

  const invalidate = useCallback(() => {
    cache.delete(key)
    setLast(null)
    setNonce((n) => n + 1)
  }, [key])

  // Keep a previous proof only for the same photograph, including its matching overlay geometry.
  return { preview: last?.photoId === photo?.id ? last : null, rendering, failed, invalidate }
}

export interface Proof {
  id: string
  photo: PhotoItem
  template: WatermarkTemplate
}

export function useMiniPreviews(requests: Proof[], maxLongEdge = 320) {
  const resizeKernel = usePreferences((s) => s.resizeKernel)
  const [urls, setUrls] = useState<Record<string, string>>({})
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const owned: string[] = []
    const tasks = requests.filter((r) => r.photo.metaStatus !== 'pending')
    let index = 0
    setUrls({})
    async function render() {
      while (!signal.aborted && index < tasks.length) {
        const { id, photo, template } = tasks[index++]!
        const key = cacheKey(photo, template, maxLongEdge, resizeKernel)
        let blob = minis.get(key)
        if (!blob) {
          try {
            const res = await getRenderPool().run(
              {
                kind: 'preview',
                file: photo.file,
                meta: photo.meta ?? {},
                template,
                maxLongEdge,
                resizeKernel
              },
              signal
            )
            if (signal.aborted || !res.ok || res.kind !== 'preview') continue
            blob = res.blob
          } catch {
            if (!signal.aborted) setUrls((prev) => ({ ...prev, [id]: '' }))
            continue
          }
        }
        minis.delete(key)
        minis.set(key, blob)
        if (minis.size > 64) minis.delete(minis.keys().next().value!)
        const url = URL.createObjectURL(blob)
        owned.push(url)
        setUrls((prev) => ({ ...prev, [id]: url }))
      }
    }
    void render()
    void render()
    return () => {
      controller.abort()
      owned.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [requests, maxLongEdge, resizeKernel])
  return urls
}
