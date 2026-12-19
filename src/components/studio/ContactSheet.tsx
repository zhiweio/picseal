'use client'

import { useState, useRef, useEffect, type ReactNode } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { useVirtualizer } from '@tanstack/react-virtual'
import { Pin, X, Check, GripVertical } from 'lucide-react'
import { usePhotos, type PhotoItem } from '@/stores/photos'
import { TermButton, StatusDot } from '@/components/ui/primitives'
import { TermDialog } from '@/components/ui/TermDialog'
import { moveRelative } from '@/core/order'

export function ContactSheet({
  items,
  remove,
  close,
  children
}: {
  items: PhotoItem[]
  remove: (ids: string[]) => void
  close: () => void
  children: ReactNode
}) {
  const t = useTranslations('studio')
  const zh = useLocale() === 'zh'
  const { pin, currentId, sampleId, setCurrent, reorderIds, setSortMode } = usePhotos()
  const [selected, setSelected] = useState(new Set<string>())
  const [target, setTarget] = useState('')
  const [width, setWidth] = useState(0)
  const view = useRef<HTMLDivElement>(null)
  const dragged = useRef('')
  const limit = Math.max(2, Math.floor(width / 278))
  const columns =
    items.length <= limit ? limit : Math.ceil(items.length / Math.ceil(items.length / limit))
  const imageHeight = Math.min(236, Math.max(122, Math.round((width / columns - 32) * 0.66)))
  const height = imageHeight + 102
  const rows = useVirtualizer({
    count: Math.ceil(items.length / columns),
    estimateSize: () => height,
    getScrollElement: () => view.current,
    overscan: 2
  })
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(entry.contentRect.width)
    })
    observer.observe(view.current!)
    return () => observer.disconnect()
  }, [])
  useEffect(() => rows.measure(), [rows, height])
  const drop = (ids: string[]) => {
    remove(ids)
    setSelected(new Set())
    if (!usePhotos.getState().items.length) close()
  }
  return (
    <TermDialog
      className="flex h-dvh max-h-none w-screen max-w-none flex-col border-0 p-3 sm:p-7"
      label={t('sheet')}
      onClose={close}
    >
      <header className="rule-heavy mb-4 flex flex-wrap items-center gap-2 pb-4">
        <div className="mr-auto w-full sm:w-auto">
          <h2 className="flex items-center gap-2 text-sm font-semibold tracking-wider">
            {t('sheet')}{' '}
            <span className="hud-label">
              {zh && '/ CONTACT SHEET '}/ {String(items.length).padStart(3, '0')}
            </span>
          </h2>
          <p className="mt-1 text-[11px] text-muted">{t('frame.orderHint')}</p>
        </div>
        <TermButton className="px-2" disabled={!selected.size} onClick={() => drop([...selected])}>
          {t('removeSelected', { n: selected.size })}
        </TermButton>
        <TermButton className="px-2 hover:text-danger" onClick={() => drop(items.map((p) => p.id))}>
          {t('clear')}
        </TermButton>
        <TermButton data-autofocus className="px-2" variant="solid" onClick={close}>
          {t('apply')} <X size={14} />
        </TermButton>
      </header>
      <div ref={view} className="min-h-0 flex-1 overflow-y-auto">
        <div className="relative" style={{ height: rows.getTotalSize() }}>
          {rows.getVirtualItems().map((row) => (
            <div
              className="absolute inset-x-0 top-0 grid gap-3"
              key={row.key}
              style={{
                gridTemplateColumns: 'repeat(' + columns + ',minmax(0,1fr))',
                transform: 'translateY(' + row.start + 'px)'
              }}
            >
              {items.slice(row.index * columns, (row.index + 1) * columns).map((p, col) => {
                const index = row.index * columns + col
                const current = p.id === currentId
                const checked = selected.has(p.id)
                return (
                  <article
                    draggable
                    key={p.id}
                    className="min-w-0 cursor-grab border border-line bg-surface/40 px-2 pb-2 transition-colors hover:border-line-strong data-[current=true]:border-accent data-[selected=true]:bg-surface-hi data-[target=true]:outline data-[target=true]:outline-accent"
                    data-selected={checked}
                    data-current={current}
                    data-target={target === p.id}
                    onDragStart={(e) => {
                      dragged.current = p.id
                      e.dataTransfer.effectAllowed = 'move'
                      e.dataTransfer.setData('text/plain', p.id)
                    }}
                    onDragOver={(e) => {
                      if (dragged.current) {
                        e.preventDefault()
                        e.dataTransfer.dropEffect = 'move'
                        setTarget(p.id)
                      }
                    }}
                    onDragEnd={() => {
                      dragged.current = ''
                      setTarget('')
                    }}
                    onDrop={(e) => {
                      if (!dragged.current) return
                      e.preventDefault()
                      const from = items.findIndex((item) => item.id === dragged.current)
                      reorderIds(
                        moveRelative(
                          items,
                          dragged.current,
                          p.id,
                          from < index ? 'after' : 'before'
                        ).map((item) => item.id)
                      )
                      setSortMode('import')
                      dragged.current = ''
                      setTarget('')
                    }}
                  >
                    <div className="flex h-9 items-center gap-2 text-[11px] tabular-nums">
                      <button
                        role="checkbox"
                        aria-label={p.name}
                        aria-checked={checked}
                        className="grid size-[18px] place-items-center border border-line-strong hover:border-accent aria-checked:bg-accent aria-checked:text-page"
                        onClick={() =>
                          setSelected((old) => {
                            const next = new Set(old)
                            if (checked) next.delete(p.id)
                            else next.add(p.id)
                            return next
                          })
                        }
                      >
                        {checked && <Check size={12} />}
                      </button>
                      <span className={current ? 'text-accent' : ''}>
                        {String(index + 1).padStart(3, '0')}
                      </span>
                      <GripVertical className="hidden text-muted sm:block" size={13} />
                      <button
                        className="ml-auto p-1 hover:text-accent aria-pressed:text-accent"
                        aria-pressed={p.id === sampleId}
                        title={t('pin')}
                        aria-label={t('pin') + ' / ' + p.name}
                        onClick={() => pin(p.id)}
                      >
                        <Pin size={14} />
                      </button>
                      <button
                        className="p-1 hover:text-danger"
                        title={t('frame.remove')}
                        aria-label={t('frame.remove') + ' / ' + p.name}
                        onClick={() => drop([p.id])}
                      >
                        <X size={14} />
                      </button>
                    </div>
                    <button
                      className="block w-full bg-stage"
                      style={{ height: imageHeight }}
                      aria-label={p.name}
                      onClick={() => {
                        setCurrent(p.id)
                        close()
                      }}
                    >
                      {p.thumbUrl ? (
                        <img
                          alt=""
                          src={p.thumbUrl}
                          draggable={false}
                          className="size-full object-contain"
                        />
                      ) : (
                        <StatusDot state={p.metaStatus === 'pending' ? 'work' : 'idle'} />
                      )}
                    </button>
                    <p className="mt-2 truncate text-xs" title={p.name}>
                      {p.name}
                    </p>
                    <p className="mt-1 flex items-center gap-2 text-[10px] text-muted">
                      <StatusDot
                        state={
                          p.metaStatus === 'pending' ? 'work' : p.metaStatus === 'ok' ? 'ok' : 'idle'
                        }
                      />
                      <span className="truncate">
                        {p.meta?.modelPretty ||
                          p.meta?.model ||
                          t(p.metaStatus === 'pending' ? 'frame.exifReading' : 'frame.exifMissing')}
                      </span>
                      {p.id === sampleId && <span className="ml-auto text-accent">REF</span>}
                    </p>
                  </article>
                )
              })}
            </div>
          ))}
        </div>
      </div>
      {children}
    </TermDialog>
  )
}
