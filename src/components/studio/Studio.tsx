'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { EmptyStage } from './EmptyStage'
import { collectDroppedFiles } from '@/lib/drop'
import { ContactSheet } from './ContactSheet'
import { StatusDot } from '@/components/ui/primitives'
import { TopBar } from './TopBar'
import { FilmStrip } from './FilmStrip'
import { Stage } from './Stage'
import { ControlColumn } from './ControlColumn'
import { RunPanel } from './RunPanel'
import {
  usePhotos,
  photoDisplayOrder,
  removePhotos,
  restorePhotos,
  type RemovedPhoto
} from '@/stores/photos'
import { extractImagesFromZip, isZipFile } from '@/lib/zip-import'
import { purgePhotoCaches } from '@/hooks/usePreview'

/** 工作台：导入 → 调样 → 定稿 → 批量 → 交付 */
export function Studio() {
  const t = useTranslations('studio')
  const [sheet, setSheet] = useState(false)
  const items = usePhotos((s) => s.items)
  const sortMode = usePhotos((s) => s.sortMode)
  const addFiles = usePhotos((s) => s.addFiles)
  const setCurrent = usePhotos((s) => s.setCurrent)
  const [runOpen, setRunOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)

  // 移除撤销桶：窗口期内保留 PhotoItem 与原索引，过期才释放缩略图 URL
  const removals = useRef<RemovedPhoto[]>([])
  const removeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [removalToast, setRemovalToast] = useState<{ count: number; lastName: string } | null>(null)

  const finalizeRemovals = useCallback(() => {
    if (removeTimer.current) clearTimeout(removeTimer.current)
    removeTimer.current = null
    for (const entry of removals.current) {
      if (entry.item.thumbUrl) URL.revokeObjectURL(entry.item.thumbUrl)
    }
    removals.current = []
    setRemovalToast(null)
  }, [])

  const undoRemove = useCallback(() => {
    if (removeTimer.current) clearTimeout(removeTimer.current)
    removeTimer.current = null
    const bin = removals.current
    removals.current = []
    restorePhotos(bin)
    setRemovalToast(null)
  }, [])

  const handleRemove = useCallback(
    (ids: string[]) => {
      const bin = removePhotos(ids)
      const first = bin[0]
      if (!first) return
      for (const { item } of bin) purgePhotoCaches(item.id)
      removals.current.push(...bin)
      setRemovalToast({ count: removals.current.length, lastName: first.item.name })
      if (removeTimer.current) clearTimeout(removeTimer.current)
      removeTimer.current = setTimeout(finalizeRemovals, 6000)
    },
    [finalizeRemovals]
  )

  // 卸载时释放撤销桶内未过期的缩略图 URL
  useEffect(() => {
    return () => {
      if (removeTimer.current) clearTimeout(removeTimer.current)
      for (const entry of removals.current) {
        if (entry.item.thumbUrl) URL.revokeObjectURL(entry.item.thumbUrl)
      }
    }
  }, [])

  // 键盘翻帧与左侧候选栏同序（时间排序开启时跟随显示序）
  const orderedItems = useMemo(() => photoDisplayOrder({ items, sortMode }), [items, sortMode])

  const importFiles = useCallback(
    async (fileList: File[]) => {
      const images: File[] = []
      const zips: File[] = []
      for (const file of fileList) {
        if (isZipFile(file)) zips.push(file)
        else images.push(file)
      }
      for (const zip of zips) {
        if (zip.size > 2 * 1024 ** 3) {
          setNotice(t('import.zipTooLarge'))
          continue
        }
        try {
          const { files } = await extractImagesFromZip(zip)
          images.push(...files)
        } catch {
          setNotice(t('import.zipError', { name: zip.name }))
        }
      }
      if (images.length > 0) {
        const appending = usePhotos.getState().items.length > 0
        const { added } = await addFiles(images)
        // 追加到已有队列时给出反馈；首次导入画面本身切换到工作台，无需提示
        if (!added) setNotice(t('import.noImages'))
        if (appending && added > 0) setNotice(t('import.appended', { count: added }))
      }
    },
    [addFiles, t]
  )

  // 全区域拖放 + 粘贴导入
  useEffect(() => {
    const onDragOver = (e: DragEvent) => {
      e.preventDefault()
      if (e.dataTransfer?.types.includes('Files')) setDragging(true)
    }
    const onDragLeave = (e: DragEvent) => {
      if (e.relatedTarget === null) setDragging(false)
    }
    const onDrop = (e: DragEvent) => {
      e.preventDefault()
      setDragging(false)
      if (e.dataTransfer?.types.includes('Files'))
        void collectDroppedFiles(e.dataTransfer)
          .then(importFiles)
          .catch(() => setNotice(t('import.noImages')))
    }
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? [])
      if (files.length > 0) void importFiles(files)
    }
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('dragleave', onDragLeave)
    window.addEventListener('drop', onDrop)
    window.addEventListener('paste', onPaste)
    return () => {
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('dragleave', onDragLeave)
      window.removeEventListener('drop', onDrop)
      window.removeEventListener('paste', onPaste)
    }
  }, [importFiles])

  // 键盘：←/→ 翻帧；Delete/Backspace 移除当前张（可撤销）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      )
        return
      if (
        e.defaultPrevented ||
        (e.target as HTMLElement)?.closest(
          '[role=listbox],[role=slider],[role=combobox],[contenteditable]'
        )
      )
        return
      if (runOpen) return
      if (!e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'g' && items.length) {
        if (!e.repeat) setSheet((v) => !v)
        return
      }
      if (sheet || e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const index = orderedItems.findIndex((p) => p.id === usePhotos.getState().currentId)
        const next =
          e.key === 'ArrowLeft'
            ? orderedItems[Math.max(0, index - 1)]
            : orderedItems[Math.min(orderedItems.length - 1, index + 1)]
        if (next) setCurrent(next.id)
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        const currentId = usePhotos.getState().currentId
        if (currentId && !e.repeat) {
          e.preventDefault()
          handleRemove([currentId])
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [orderedItems, items.length, sheet, runOpen, setCurrent, handleRemove])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 4000)
    return () => clearTimeout(timer)
  }, [notice])

  const fileInputRef = useRef<HTMLInputElement>(null)
  const folderInputRef = useRef<HTMLInputElement>(null)
  const zipInputRef = useRef<HTMLInputElement>(null)

  const notifications = (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-3 bottom-8 z-50 flex flex-col items-center gap-2"
    >
      {removalToast && (
        <div className="pointer-events-auto flex max-w-full items-center gap-3 border border-line bg-panel px-4 py-2 text-xs">
          <span className="max-w-[300px] truncate">
            {removalToast.count > 1
              ? t('frame.removedMany', { count: removalToast.count })
              : t('frame.removedOne', { name: removalToast.lastName })}
          </span>
          <button
            type="button"
            onClick={undoRemove}
            className="shrink-0 border border-line px-2 py-1 text-[11px] text-accent hover:border-accent"
          >
            {t('frame.undo')}
          </button>
        </div>
      )}
      {notice && <p className="border border-line bg-panel px-4 py-2 text-xs">{notice}</p>}
    </div>
  )

  return (
    <div className="flex h-dvh flex-col">
      <TopBar onSheet={() => setSheet(true)} onOpenBatch={() => setRunOpen(true)} />

      <div className="studio-body flex min-h-0 flex-1">
        {items.length > 0 ? (
          <FilmStrip
            onSheet={() => setSheet(true)}
            onPickFiles={() => fileInputRef.current?.click()}
            onPickFolder={() => folderInputRef.current?.click()}
            onPickZip={() => zipInputRef.current?.click()}
            onRemove={(id) => handleRemove([id])}
          />
        ) : null}
        {items.length > 0 ? (
          <>
            <Stage blocked={sheet || runOpen} />
            <ControlColumn blocked={sheet || runOpen} onOpenBatch={() => setRunOpen(true)} />
          </>
        ) : (
          <EmptyStage
            dragging={dragging}
            onPick={() => fileInputRef.current?.click()}
            onPickFolder={() => folderInputRef.current?.click()}
            onPickZip={() => zipInputRef.current?.click()}
          />
        )}
      </div>

      {sheet && items.length > 0 ? (
        <ContactSheet items={orderedItems} remove={handleRemove} close={() => setSheet(false)}>
          {notifications}
        </ContactSheet>
      ) : (
        notifications
      )}
      <footer className="flex h-7 shrink-0 items-center justify-between border-t border-line px-4 text-[9px] tracking-wider text-muted">
        <span className="flex items-center gap-2">
          <StatusDot state="ok" /> LOCAL WASM EXIF ENGINE // OFFSCREEN WORKER POOL
        </span>
        <span className="hidden whitespace-pre lg:inline">[←/→] {t('keys')}</span>
      </footer>

      {/* 拖放遮罩 */}
      {dragging && items.length > 0 ? (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-veil">
          <div className="border border-dashed border-accent px-10 py-6">
            <span className="hud-label text-[13px] text-accent">{t('import.drop')} / DROP FRAMES</span>
          </div>
        </div>
      ) : null}

      <RunPanel open={runOpen} onClose={() => setRunOpen(false)} />

      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif,.tif,.tiff"
        hidden
        onChange={(e) => {
          void importFiles(Array.from(e.target.files ?? []))
          e.target.value = ''
        }}
      />
      <input
        ref={folderInputRef}
        type="file"
        multiple
        // @ts-expect-error 非标准目录选择属性
        webkitdirectory="true"
        hidden
        onChange={(e) => {
          void importFiles(Array.from(e.target.files ?? []))
          e.target.value = ''
        }}
      />
      <input
        ref={zipInputRef}
        type="file"
        accept=".zip,application/zip"
        hidden
        onChange={(e) => {
          void importFiles(Array.from(e.target.files ?? []))
          e.target.value = ''
        }}
      />
    </div>
  )
}
