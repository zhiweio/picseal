'use client'

import { create } from 'zustand'
import type { OutputSettings, WatermarkTemplate } from '@/core/types'
import { getRenderPool } from '@/workers/pool'
import { getResizeKernel } from '@/lib/resize-kernel'
import { sourceTypeOf, type PhotoItem } from '@/stores/photos'

export type FrameStatus = 'pending' | 'rendering' | 'done' | 'failed' | 'cancelled'

export interface QueueFrame {
  photoId: string
  name: string
  status: FrameStatus
  filename?: string
  blob?: Blob
  resultSize?: number
  exifFailed?: boolean
  error?: string
}

interface QueueState {
  frames: QueueFrame[]
  running: boolean
  paused: boolean
  /** 冻结的配置快照 —— 批次运行期间 UI 锁定依据 */
  snapshot: { template: WatermarkTemplate; settings: OutputSettings; label: string } | null
  startedAt: number | null
  finishedAt: number | null
  pausedAt: number | null
  /** 打包下载进度 */
  packing: boolean
  packedCount: number

  start: (
    photos: PhotoItem[],
    template: WatermarkTemplate,
    settings: OutputSettings,
    label: string
  ) => void
  pause: () => void
  resume: () => void
  cancel: () => void
  retryFailed: () => void
  reset: () => void
  setPacking: (packing: boolean, count?: number) => void
}

export function queueSummary(frames: QueueFrame[]) {
  let done = 0,
    failed = 0,
    cancelled = 0
  for (const frame of frames) {
    if (frame.status === 'done') done++
    if (frame.status === 'failed') failed++
    if (frame.status === 'cancelled') cancelled++
  }
  const settled = done + failed + cancelled
  return { done, failed, cancelled, pending: frames.length - settled, total: frames.length, settled }
}

const emptyBatch = {
  frames: [] as QueueFrame[],
  running: false,
  paused: false,
  pausedAt: null,
  snapshot: null,
  startedAt: null,
  finishedAt: null,
  packing: false,
  packedCount: 0
}

export const useQueue = create<QueueState>((set, get) => {
  // Keep the list, order and resize kernel stable across pauses and retries.
  let originals: PhotoItem[] = []
  let kernel: ReturnType<typeof getResizeKernel>
  let controller = new AbortController()
  let cursor = 0
  let active = 0

  const updateFrame = (index: number, patch: Partial<QueueFrame>) =>
    set((state) => {
      const frame = state.frames[index]
      if (!frame) return state
      const frames = state.frames.slice()
      frames[index] = { ...frame, ...patch }
      return { frames }
    })

  const pump = () => {
    const { running, paused, snapshot } = get()
    if (!running || paused || !snapshot) return
    const { signal } = controller
    const pool = getRenderPool()
    while (active < pool.size && cursor < originals.length) {
      const index = cursor++
      const photo = originals[index]
      if (!photo || get().frames[index]?.status !== 'pending') continue
      active++
      updateFrame(index, { status: 'rendering' })
      void pool
        .run(
          {
            kind: 'export',
            photoId: photo.id,
            file: photo.file,
            meta: photo.meta ?? {},
            template: snapshot.template,
            settings: snapshot.settings,
            sourceType: photo.sourceType ?? sourceTypeOf(photo.name) ?? 'jpeg',
            resizeKernel: kernel,
            index
          },
          signal
        )
        .then((res) => {
          if (signal.aborted) return
          if (!res.ok || res.kind !== 'export') throw new Error('Export unavailable')
          updateFrame(index, {
            status: 'done',
            blob: res.blob,
            resultSize: res.blob.size,
            filename: res.filename,
            exifFailed: res.exifFailed
          })
        })
        .catch((error: Error) => {
          if (!signal.aborted) updateFrame(index, { status: 'failed', error: error.message })
        })
        .finally(() => {
          if (signal.aborted) return
          active--
          if (active === 0 && !queueSummary(get().frames).pending) {
            set({ running: false, paused: false, pausedAt: null, finishedAt: Date.now() })
          } else pump()
        })
    }
  }

  const reset = () => {
    controller.abort()
    controller = new AbortController()
    cursor = active = 0
    originals = []
    set(emptyBatch)
  }

  return {
    ...emptyBatch,
    start: (photos, template, settings, label) => {
      if (!photos.length || get().running || get().packing) return
      reset()
      originals = photos.slice()
      kernel = getResizeKernel()
      set({
        frames: photos.map((p) => ({ photoId: p.id, name: p.name, status: 'pending' })),
        running: true,
        startedAt: Date.now(),
        snapshot: { template, settings, label }
      })
      pump()
    },
    pause: () => {
      if (get().running && !get().paused) set({ paused: true, pausedAt: Date.now() })
    },
    resume: () => {
      const { pausedAt, startedAt } = get()
      if (pausedAt === null || startedAt === null) return
      set({ paused: false, pausedAt: null, startedAt: startedAt + Date.now() - pausedAt })
      pump()
    },
    cancel: () => {
      if (!get().running) return
      controller.abort()
      controller = new AbortController()
      active = 0
      set((state) => ({
        running: false,
        paused: false,
        pausedAt: null,
        finishedAt: state.pausedAt ?? Date.now(),
        frames: state.frames.map((f) =>
          f.status === 'rendering' || f.status === 'pending' ? { ...f, status: 'cancelled' } : f
        )
      }))
    },
    retryFailed: () => {
      const state = get()
      if (state.running || state.packing || !queueSummary(state.frames).failed) return
      cursor = 0
      set({
        running: true,
        startedAt: Date.now() - ((state.finishedAt ?? 0) - (state.startedAt ?? 0)),
        finishedAt: null,
        frames: state.frames.map((f) =>
          f.status === 'failed' ? { ...f, status: 'pending', error: undefined } : f
        )
      })
      pump()
    },
    reset,
    setPacking: (packing, count) =>
      set((state) => ({ packing, packedCount: count ?? state.packedCount }))
  }
})
