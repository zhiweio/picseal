'use client'

import { create } from 'zustand'
import { readPhotoMeta } from '@/core/exif/reader'
import type { PhotoMeta } from '@/core/types'
import { sortByCaptureTime } from '@/core/order'
import { getRenderPool } from '@/workers/pool'

export type MetaStatus = 'pending' | 'ok' | 'none'

/** 候选栏排序模式：import = 上传顺序（默认），captureTime = 拍摄时间正序 */
export type PhotoSortMode = 'import' | 'captureTime'

export interface PhotoItem {
  id: string
  file: File
  name: string
  size: number
  /** 缩略图 objectURL（320px），主线程生成 */
  thumbUrl?: string
  thumbW?: number
  thumbH?: number
  meta?: PhotoMeta
  metaStatus: MetaStatus
  /** 扩展名嗅探的类型（EXIF 拷贝用） */
  sourceType?: string
}

/** 应用支持的输入格式（解码能力见 README 格式矩阵） */
const SUPPORTED_EXT: Record<string, string> = {
  jpg: 'jpeg',
  jpeg: 'jpeg',
  png: 'png',
  webp: 'webp',
  avif: 'heif', // isobmff 家族，EXIF 拷贝按 heif 处理
  heic: 'heif',
  heif: 'heif',
  hif: 'heif',
  tif: 'tiff',
  tiff: 'tiff'
}

export function sourceTypeOf(name: string): string | undefined {
  return SUPPORTED_EXT[name.toLowerCase().split('.').pop() ?? '']
}

interface PhotosState {
  items: PhotoItem[]
  currentId: string | null
  /** 样片（调样基准），默认第一张 */
  sampleId: string | null
  importing: boolean
  importedCount: number
  /** 候选栏排序模式（会话级，默认上传顺序；仅影响显示序，items 物理序由上传/拖拽决定） */
  sortMode: PhotoSortMode
  addFiles: (files: File[]) => Promise<ImportedSummary>
  remove: (id: string) => void
  /** 撤销移除：按原索引插回（clamp 越界），并可恢复当时的 current/sample 指向 */
  restore: (item: PhotoItem, index: number, opts?: { current?: boolean; sample?: boolean }) => void
  clear: () => void
  pin: (id: string) => void
  setCurrent: (id: string | null) => void
  setSortMode: (mode: PhotoSortMode) => void
  /** 以给定 id 全序重排 items（拖拽自定义顺序；id 集合必须与 items 一致） */
  reorderIds: (ids: string[]) => void
  current: () => PhotoItem | undefined
}

/** 候选栏显示序：captureTime 模式按拍摄时间正序（无时间沉底），否则保持物理序 */
export function photoDisplayOrder(state: { items: PhotoItem[]; sortMode: PhotoSortMode }): PhotoItem[] {
  return state.sortMode === 'captureTime' ? sortByCaptureTime(state.items) : state.items
}

export interface ImportedSummary {
  added: number
  skipped: number
}

let seq = 0

export const usePhotos = create<PhotosState>((set, get) => ({
  items: [],
  currentId: null,
  sampleId: null,
  importing: false,
  importedCount: 0,
  sortMode: 'import',

  addFiles: async (files) => {
    const accepted: PhotoItem[] = []
    let skipped = 0

    for (const file of files) {
      const type = sourceTypeOf(file.name)
      if (!type) {
        skipped += 1
        continue
      }
      seq += 1
      accepted.push({
        id: `p${seq}`,
        file,
        name: file.name,
        size: file.size,
        metaStatus: 'pending',
        sourceType: type
      })
    }

    if (accepted.length === 0) {
      return { added: 0, skipped }
    }

    set((state) => {
      const isFirstBatch = state.items.length === 0
      return {
        items: [...state.items, ...accepted],
        importing: true,
        importedCount: state.importedCount + accepted.length,
        currentId: isFirstBatch ? accepted[0]!.id : state.currentId,
        sampleId: isFirstBatch ? accepted[0]!.id : state.sampleId
      }
    })

    hydratePhotos(accepted)
    set({ importing: false })
    return { added: accepted.length, skipped }
  },

  // 注意：remove 不吊销 thumbUrl —— 撤销窗口内缩略图必须存活；
  // 资源释放由调用方在撤销窗口过期后统一执行（见 Studio 的移除编排）
  remove: (id) =>
    set((state) => {
      const items = state.items.filter((p) => p.id !== id)
      const currentId = state.currentId === id ? (items[0]?.id ?? null) : state.currentId
      const sampleId = state.sampleId === id ? (items[0]?.id ?? null) : state.sampleId
      return { items, currentId, sampleId }
    }),

  restore: (item, index, opts) =>
    set((state) => {
      if (state.items.some((p) => p.id === item.id)) return state
      const items = [...state.items]
      items.splice(Math.min(Math.max(index, 0), items.length), 0, item)
      return {
        items,
        currentId: opts?.current ? item.id : state.currentId,
        sampleId: opts?.sample ? item.id : state.sampleId
      }
    }),

  clear: () => {
    for (const p of get().items) {
      if (p.thumbUrl) URL.revokeObjectURL(p.thumbUrl)
    }
    set({ items: [], currentId: null, sampleId: null, importedCount: 0 })
  },

  pin: (id) => set((s) => (s.items.some((p) => p.id === id) ? { sampleId: id, currentId: id } : s)),
  setCurrent: (id) => set({ currentId: id }),

  setSortMode: (mode) => set({ sortMode: mode }),

  reorderIds: (ids) =>
    set((state) => {
      if (ids.length !== state.items.length) return state
      const wanted = new Set(ids)
      if (state.items.some((p) => !wanted.has(p.id))) return state
      const byId = new Map(state.items.map((p) => [p.id, p]))
      return { items: ids.map((id) => byId.get(id)!) }
    }),

  current: () => {
    const state = get()
    return state.items.find((p) => p.id === state.currentId)
  }
}))

const reading = new Map<string, Promise<void>>()
function hydratePhotos(items: PhotoItem[]) {
  const pool = getRenderPool()
  for (const item of items) {
    const previous = reading.get(item.id)
    if (previous) {
      void previous.then(() => {
        const current = usePhotos.getState().items.find((p) => p.id === item.id)
        if (current && (!current.thumbUrl || current.metaStatus === 'pending')) hydratePhotos([current])
      })
      continue
    }
    const patch = (values: () => Partial<PhotoItem>) =>
      usePhotos.setState((state) => {
        const index = state.items.findIndex((p) => p.id === item.id)
        const current = state.items[index]
        if (!current) return state
        const next = state.items.slice()
        next[index] = { ...current, ...values() }
        return { items: next }
      })
    const thumb = item.thumbUrl
      ? undefined
      : pool.run({ kind: 'thumbnail', file: item.file, longEdge: 320 }).then((res) => {
          if (res.ok && res.kind === 'thumbnail')
            patch(() => ({
              thumbUrl: URL.createObjectURL(res.blob),
              thumbW: res.width,
              thumbH: res.height
            }))
        })
    const info =
      item.metaStatus !== 'pending'
        ? undefined
        : readPhotoMeta(item.file)
            .then((meta) =>
              patch(() => ({
                meta,
                metaStatus:
                  meta.model ||
                  meta.make ||
                  meta.lens ||
                  meta.dateTimeOriginal ||
                  meta.focalLength ||
                  meta.iso
                    ? 'ok'
                    : 'none'
              }))
            )
            .catch(() => patch(() => ({ metaStatus: 'none' })))
    reading.set(
      item.id,
      Promise.allSettled([thumb, info]).then(() => {
        reading.delete(item.id)
      })
    )
  }
}

export interface RemovedPhoto {
  item: PhotoItem
  index: number
  wasCurrent: boolean
  wasSample: boolean
}

/** One store update per gesture, even for a whole contact sheet. */
export function removePhotos(ids: string[]): RemovedPhoto[] {
  const state = usePhotos.getState()
  const removed = new Set(ids)
  const bin: RemovedPhoto[] = []
  const items = state.items.filter((item, index) => {
    if (!removed.has(item.id)) return true
    bin.push({
      item,
      index,
      wasCurrent: item.id === state.currentId,
      wasSample: item.id === state.sampleId
    })
    return false
  })
  if (!bin.length) return []
  const order = photoDisplayOrder(state)
  const current = order.findIndex((p) => p.id === state.currentId)
  const next =
    order.slice(current).find((p) => !removed.has(p.id)) ??
    order
      .slice(0, current)
      .reverse()
      .find((p) => !removed.has(p.id))
  usePhotos.setState({
    items,
    currentId: next?.id ?? null,
    sampleId: state.sampleId && !removed.has(state.sampleId) ? state.sampleId : (items[0]?.id ?? null)
  })
  return bin.reverse()
}

export function restorePhotos(bin: RemovedPhoto[]) {
  const state = usePhotos.getState()
  const items = state.items.slice()
  let { currentId, sampleId } = state
  const pending: PhotoItem[] = []
  for (const entry of bin.slice().reverse()) {
    items.splice(entry.index, 0, entry.item)
    if (entry.wasCurrent) currentId = entry.item.id
    if (entry.wasSample) sampleId = entry.item.id
    if (!entry.item.thumbUrl || entry.item.metaStatus === 'pending') pending.push(entry.item)
  }
  usePhotos.setState({ items, currentId, sampleId })
  if (pending.length) hydratePhotos(pending)
}
