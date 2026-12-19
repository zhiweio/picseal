'use client'

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { ChevronLeft, ChevronRight, ChevronsLeftRight, Minus, Plus } from 'lucide-react'
import { usePhotos, photoDisplayOrder } from '@/stores/photos'
import { useSettings } from '@/stores/settings'
import { usePreview } from '@/hooks/usePreview'
import { abOverlayStyle } from '@/lib/ab-overlay'
import { formatDate, formatParams } from '@/core/exif/reader'
import { matchBrand } from '@/core/brands'
import { CornerBrackets, StatusDot, TermButton } from '@/components/ui/primitives'

const grounds = ['#080c12', '#767676', '#f1eee7']
const clamp = (x: number, min: number, max: number) => Math.max(min, Math.min(x, max))
const frameNo = (n: number) => String(n).padStart(3, '0')

export function Stage({ blocked }: { blocked: boolean }) {
  const t = useTranslations()
  const { items, currentId, sortMode, setCurrent } = usePhotos()
  const order = useMemo(() => photoDisplayOrder({ items, sortMode }), [items, sortMode])
  const index = order.findIndex((p) => p.id === currentId)
  const photo = order[index]
  const template = useSettings((s) => s.template)
  const format = useSettings((s) => s.output.format)
  const { preview, rendering, failed, invalidate } = usePreview(photo, template)
  const [split, setSplit] = useState(50)
  const [ab, setAB] = useState(false)
  const [raw, setRaw] = useState(false)
  const [ground, setGround] = useState(0)
  const [scale, setScale] = useState<number | null>(null)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const drag = useRef<{ x: number; y: number; pointer: number } | null>(null)
  const view = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const image = useRef<HTMLImageElement>(null)
  const [drawnWidth, setDrawnWidth] = useState(0)
  const [room, setRoom] = useState({ width: 0, height: 0 })
  const [source, setSource] = useState<{ file: File; url: string }>()
  useEffect(() => {
    if (!photo?.file) return
    const url = URL.createObjectURL(photo.file)
    setSource({ file: photo.file, url })
    return () => URL.revokeObjectURL(url)
  }, [photo?.file])
  function fit() {
    setScale(null)
    setPan({ x: 0, y: 0 })
  }
  useLayoutEffect(() => {
    fit()
    setDrawnWidth(0)
  }, [currentId])
  useLayoutEffect(() => {
    const el = view.current
    if (!el) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setRoom({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    const img = image.current
    if (!img) return
    const observer = new ResizeObserver(([size]) => {
      if (size) setDrawnWidth(size.contentRect.width)
    })
    observer.observe(img)
    return () => observer.disconnect()
  }, [preview?.url])
  useEffect(() => {
    const reset = () => setRaw(false)
    reset()
    if (blocked) return
    const down = (e: KeyboardEvent) => {
      if (
        e.code !== 'Space' ||
        e.altKey ||
        e.metaKey ||
        e.ctrlKey ||
        e.defaultPrevented ||
        (e.target as HTMLElement)?.closest(
          'input,textarea,select,[contenteditable],[role=slider]:not([data-compare]),[role=combobox],[role=listbox],dialog,[role=dialog]'
        )
      )
        return
      e.preventDefault()
      setRaw(true)
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') reset()
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', reset)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', reset)
    }
  }, [blocked])
  const fitted = preview
    ? Math.max(0.01, Math.min((room.width - 56) / preview.width, (room.height - 52) / preview.height))
    : 1
  const z = scale ?? fitted
  const width = (preview?.width ?? 0) * z
  const height = (preview?.height ?? 0) * z
  const dx = Math.max(0, (width - room.width) / 2 + 24)
  const dy = Math.max(0, (height - room.height) / 2 + 24)
  const x = clamp(pan.x, -dx, dx)
  const y = clamp(pan.y, -dy, dy)
  const zoom = (factor: number, cx = 0, cy = 0) => {
    const next = clamp(z * factor, Math.min(0.1, fitted), Math.max(6, fitted))
    const ratio = next / z
    setScale(next)
    setPan({ x: cx + (x - cx) * ratio, y: cy + (y - cy) * ratio })
  }
  // The divider lives inside the visible crop, even at 600% with the print panned.
  const cropLeft = Math.max(0, (width - room.width) / 2 - x)
  const cropTop = Math.max(0, (height - room.height) / 2 - y)
  const cropWidth = width - cropLeft - Math.max(0, (width - room.width) / 2 + x)
  const cropHeight = height - cropTop - Math.max(0, (height - room.height) / 2 + y)
  const percent = width ? (cropLeft * 100 + cropWidth * split) / width : split
  const actual = preview && drawnWidth ? drawnWidth / preview.width : z
  const meta = photo?.meta
  const metadata = meta
    ? [
        meta.modelPretty ?? meta.model,
        meta.lens,
        formatParams(meta),
        meta.dateTimeOriginal && formatDate(meta.dateTimeOriginal)
      ]
        .filter(Boolean)
        .join('  /  ')
    : ''
  const overlay = preview ? abOverlayStyle(preview, raw ? 0 : percent, preview.template) : null
  const move = (x: number) => {
    const rect = frame.current?.getBoundingClientRect()
    if (rect && cropWidth > 0) setSplit(clamp((100 * (x - rect.left - cropLeft)) / cropWidth, 2, 98))
  }
  return (
    <section
      className="stage relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden transition-colors"
      style={{ backgroundColor: grounds[ground] }}
    >
      <div className="stage-tools mx-auto mt-3 flex shrink-0 items-center divide-x divide-line border border-line bg-panel text-[10px] tabular-nums text-ink">
        <div className="flex" role="group" aria-label={t('studio.backdrop')}>
          {['DARK', '18% GRAY', 'PAPER LIGHT'].map((name, i) => (
            <button
              key={name}
              title={name}
              aria-label={name}
              aria-pressed={i === ground}
              onClick={() => setGround(i)}
            >
              <i className="block size-3 border border-line-strong" style={{ background: grounds[i] }} />
            </button>
          ))}
        </div>
        <div className="flex">
          <button aria-label={t('studio.zoomOut')} disabled={!preview} onClick={() => zoom(0.8)}>
            <Minus size={12} />
          </button>
          <button
            title="1:1"
            disabled={!preview}
            className="min-w-12"
            aria-pressed={scale === 1}
            onClick={() => {
              setScale(1)
              setPan({ x: 0, y: 0 })
            }}
          >
            100%
          </button>
          <button aria-label={t('studio.zoomIn')} disabled={!preview} onClick={() => zoom(1.25)}>
            <Plus size={12} />
          </button>
        </div>
        <button aria-pressed={scale === null} onClick={fit}>
          FIT
        </button>
        <button disabled={!preview} aria-pressed={ab} onClick={() => setAB((v) => !v)}>
          A/B
        </button>
      </div>
      <div
        ref={view}
        className="relative flex min-h-0 flex-1 touch-none items-center justify-center overflow-hidden select-none"
        onWheel={(e) => {
          if (!preview || e.ctrlKey || !e.deltaY) return
          const rect = e.currentTarget.getBoundingClientRect()
          zoom(
            e.deltaY > 0 ? 0.92 : 1.08,
            e.clientX - rect.left - rect.width / 2,
            e.clientY - rect.top - rect.height / 2
          )
        }}
        onDoubleClick={fit}
        onPointerDown={(e) => {
          if (e.button !== 0 || !e.isPrimary || (!dx && !dy)) return
          drag.current = { x: e.clientX - x, y: e.clientY - y, pointer: e.pointerId }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          if (drag.current?.pointer === e.pointerId)
            setPan({
              x: clamp(e.clientX - drag.current.x, -dx, dx),
              y: clamp(e.clientY - drag.current.y, -dy, dy)
            })
        }}
        onLostPointerCapture={() => {
          drag.current = null
        }}
      >
        {preview && photo ? (
          <div
            ref={frame}
            className={
              'stage-print relative shrink-0 ' + (dx || dy ? 'cursor-grab active:cursor-grabbing' : '')
            }
            style={{ width, height, transform: 'translate(' + x + 'px,' + y + 'px)' }}
          >
            <img
              ref={image}
              draggable={false}
              src={preview.url}
              alt={photo.name}
              onError={invalidate}
              className="h-full w-full"
            />
            {source?.file === photo.file && overlay && (
              <>
                {(ab || raw) && (
                  <div
                    className="absolute inset-0"
                    style={{
                      backgroundColor: preview.template.canvas.mountColor,
                      clipPath: 'inset(0 0 0 ' + (raw ? 0 : percent) + '%)'
                    }}
                  />
                )}
                <img
                  draggable={false}
                  src={source.url}
                  alt=""
                  aria-hidden
                  className="absolute max-w-none"
                  style={{
                    ...overlay,
                    borderRadius: parseFloat(overlay.borderRadius) * actual,
                    visibility: ab || raw ? 'visible' : 'hidden'
                  }}
                />
              </>
            )}
            {(ab || raw) && (
              <div
                className="pointer-events-none absolute overflow-hidden"
                style={{ left: cropLeft, top: cropTop, width: cropWidth, height: cropHeight }}
              >
                {!raw && (cropWidth * split) / 100 > 120 && (
                  <span className="absolute left-2 top-2 bg-black/75 px-2 py-1 text-[9px] tracking-wider text-white">
                    AFTER // SEALED
                  </span>
                )}
                {(raw || cropWidth * (1 - split / 100) > 115) && (
                  <span className="absolute right-2 top-2 bg-black/75 px-2 py-1 text-[9px] tracking-wider text-white">
                    BEFORE // RAW
                  </span>
                )}
                {ab && !raw && (
                  <div
                    data-compare
                    role="slider"
                    aria-label="A/B"
                    aria-valuemin={2}
                    aria-valuemax={98}
                    aria-valuenow={Math.round(split)}
                    tabIndex={0}
                    className="pointer-events-auto absolute inset-y-0 z-10 flex w-8 -translate-x-1/2 cursor-ew-resize touch-none items-center justify-center"
                    style={{ left: split + '%' }}
                    onDoubleClick={(e) => {
                      e.stopPropagation()
                      setSplit(50)
                    }}
                    onPointerDown={(e) => {
                      e.stopPropagation()
                      if (e.button !== 0) return
                      e.currentTarget.setPointerCapture(e.pointerId)
                      move(e.clientX)
                    }}
                    onPointerMove={(e) => {
                      if (e.currentTarget.hasPointerCapture(e.pointerId)) move(e.clientX)
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Home' || e.key === 'End') {
                        e.preventDefault()
                        setSplit(e.key === 'Home' ? 2 : 98)
                      } else if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
                        e.preventDefault()
                        e.stopPropagation()
                        setSplit((v) => clamp(v + (e.key === 'ArrowRight' ? 1 : -1), 2, 98))
                      }
                    }}
                  >
                    <i className="absolute inset-y-0 w-px bg-[#eac18a]" />
                    <ChevronsLeftRight className="relative bg-[#eac18a] p-1 text-black" size={26} />
                  </div>
                )}
              </div>
            )}
            <CornerBrackets
              offset={10}
              active={ab}
              className={ground === 2 ? '!text-black/70' : '!text-white/70'}
            />
          </div>
        ) : failed ? (
          <div
            role="alert"
            className="flex flex-col items-center gap-3 border border-line bg-panel p-5 text-xs"
          >
            {t('studio.previewFailed')}
            <TermButton onClick={invalidate}>{t('landing.retry')}</TermButton>
          </div>
        ) : (
          <StatusDot state={rendering ? 'work' : 'idle'} />
        )}
      </div>
      <div className="flex shrink-0 items-center gap-3 border-t border-line bg-panel px-3 py-2 text-[11px] tabular-nums">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 whitespace-nowrap">
            <StatusDot state={failed ? 'fail' : rendering ? 'work' : 'ok'} />
            {meta?.make && (
              <strong className="border border-line-strong px-1.5 text-[10px] tracking-wide text-accent">
                {matchBrand(meta.make, meta.model)?.name ?? meta.make}
              </strong>
            )}
            <span>
              FRAME {frameNo(index + 1)} / {frameNo(order.length)}
            </span>
            <span className="truncate text-muted">{photo?.name}</span>
          </div>
          <div className="mt-1 truncate text-muted" title={metadata}>
            {metadata || t('studio.frame.noExif')}
          </div>
        </div>
        <span className="hidden border border-line px-2 py-1 text-[10px] uppercase text-muted lg:block">
          {format} / {Math.round(actual * 100)}%
        </span>
        <div className="flex divide-x divide-line border border-line">
          {[-1, 1].map((d) => (
            <button
              key={d}
              className="p-2 hover:text-accent disabled:opacity-30"
              aria-label={t(d < 0 ? 'studio.frame.prev' : 'studio.frame.next')}
              disabled={!order[index + d]}
              onClick={() => setCurrent(order[index + d]!.id)}
            >
              {d < 0 ? <ChevronLeft size={14} /> : <ChevronRight size={14} />}
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
