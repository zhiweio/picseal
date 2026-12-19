'use client'

import { useMemo, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Check, GripVertical, RotateCcw, X } from 'lucide-react'
import clsx from 'clsx'
import type { PhotoItem } from '@/stores/photos'
import { moveRelative, orderByIds, sortByCaptureTime } from '@/core/order'
import { CINEMA_MAX_PHOTOS, CINEMA_MIN_PHOTOS, sampleEvenly } from '@/core/cinema/timeline'
import { TermButton, TermSwitch } from '@/components/ui/primitives'
import { TermDialog } from '@/components/ui/TermDialog'

/** Selection and ordering are both drafts until the operator confirms the reel. */
export function PhotoPicker({
  items,
  initial,
  custom,
  sortByTime,
  onClose,
  onConfirm
}: {
  items: PhotoItem[]
  initial: string[]
  custom: boolean
  sortByTime: boolean
  onClose: () => void
  onConfirm: (ids: string[], byTime: boolean) => void
}) {
  const t = useTranslations('cinema.picker')
  const zh = useLocale() === 'zh'
  const [selected, setSelected] = useState(() => new Set(initial))
  const [chronological, setChronological] = useState(sortByTime)
  const [order, setOrder] = useState<string[] | null>(custom ? initial : null)
  const [drag, setDrag] = useState<string | null>(null)
  const [target, setTarget] = useState<{ id: string; side: 'before' | 'after' } | null>(null)
  const grid = useMemo(() => {
    const base = chronological ? sortByCaptureTime(items) : items
    return order ? orderByIds(base, order) : base
  }, [items, chronological, order])
  const ids = grid.filter((p) => selected.has(p.id)).map((p) => p.id)
  const sequence = new Map(ids.map((id, i) => [id, i + 1]))
  const count = ids.length
  const valid = count >= CINEMA_MIN_PHOTOS && count <= CINEMA_MAX_PHOTOS
  const sample = (n: number) => setSelected(new Set(sampleEvenly(grid, n).map((p) => p.id)))
  const toggle = (id: string) => {
    const next = new Set(selected)
    if (!next.delete(id) && next.size < CINEMA_MAX_PHOTOS) next.add(id)
    setSelected(next)
  }
  function reorder(from: string, to: string, side: 'before' | 'after') {
    if (from !== to) {
      setOrder(moveRelative(grid, from, to, side).map((p) => p.id))
      setChronological(false)
    }
    setDrag(null)
    setTarget(null)
  }
  return (
    <TermDialog
      label={t('label')}
      onClose={onClose}
      className="flex max-h-[90dvh] w-[min(1040px,95vw)] flex-col"
    >
      <header className="rule-heavy flex shrink-0 items-center gap-3 px-3 py-3 sm:px-5">
        <h2 className="mr-auto text-sm font-semibold tracking-wider">
          {t('label')} {zh && <span className="hud-label hidden sm:inline">/ LIGHT TABLE</span>}
        </h2>
        <span className="hud-label hidden sm:block">{t('sortByTime')}</span>
        <TermSwitch
          checked={chronological}
          aria-label={t('sortByTime')}
          onCheckedChange={(v) => {
            setOrder(null)
            setChronological(v)
          }}
        />
        <span
          aria-live="polite"
          className={clsx('text-xs tabular-nums', valid ? 'text-accent' : 'text-muted')}
        >
          {t('count', { count, max: CINEMA_MAX_PHOTOS })}
        </span>
        <TermButton variant="line" className="px-1" aria-label={t('close')} onClick={onClose}>
          <X size={16} />
        </TermButton>
      </header>
      <div className="grid shrink-0 grid-cols-2 gap-1.5 border-b border-line p-3 sm:flex sm:px-5">
        <TermButton onClick={() => sample(24)}>{t('every')}</TermButton>
        <TermButton onClick={() => sample(CINEMA_MAX_PHOTOS)}>{t('fill')}</TermButton>
        <TermButton disabled={items.length > CINEMA_MAX_PHOTOS} onClick={() => sample(items.length)}>
          {t('all')}
        </TermButton>
        <TermButton className="sm:ml-auto" onClick={() => setOrder(null)}>
          <RotateCcw size={12} />
          {t('reset')}
        </TermButton>
      </div>
      <div className="light-table grid min-h-0 grid-cols-3 gap-2 overflow-y-auto bg-stage p-3 sm:grid-cols-4 sm:gap-3 sm:p-5 lg:grid-cols-5">
        {grid.map((photo, index) => {
          const number = sequence.get(photo.id)
          const checked = !!number
          return (
            <button
              key={photo.id}
              type="button"
              draggable
              data-picked={checked}
              aria-pressed={checked}
              aria-label={photo.name}
              title={photo.name}
              onClick={() => toggle(photo.id)}
              onKeyDown={(event) => {
                const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
                const next = grid[index + step]
                if (!event.altKey || !step || !next) return
                event.preventDefault()
                reorder(photo.id, next.id, step < 0 ? 'before' : 'after')
              }}
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = 'move'
                event.dataTransfer.setData('text/plain', photo.id)
                setDrag(photo.id)
              }}
              onDragOver={(event) => {
                if (!drag || drag === photo.id) return
                event.preventDefault()
                event.dataTransfer.dropEffect = 'move'
                const r = event.currentTarget.getBoundingClientRect()
                const side = event.clientX < r.left + r.width / 2 ? 'before' : 'after'
                if (photo.id !== target?.id || side !== target.side) setTarget({ id: photo.id, side })
              }}
              onDrop={(event) => {
                event.preventDefault()
                if (drag && target) reorder(drag, photo.id, target.side)
              }}
              onDragEnd={() => {
                setDrag(null)
                setTarget(null)
              }}
              className={clsx(
                'group relative min-w-0 cursor-grab border p-1.5 text-left transition-colors sm:p-2',
                checked ? 'border-accent bg-surface-hi' : 'border-line hover:border-line-strong',
                drag === photo.id && 'opacity-40'
              )}
            >
              {target?.id === photo.id && (
                <i
                  className={clsx(
                    'absolute inset-y-0 w-[2px] bg-accent',
                    target.side === 'after' ? '-right-1.5' : '-left-1.5'
                  )}
                />
              )}
              <span className="relative block aspect-[4/3] bg-[#060c13]">
                {photo.thumbUrl && (
                  <img
                    alt=""
                    src={photo.thumbUrl}
                    draggable={false}
                    loading="lazy"
                    className={clsx(
                      'absolute size-full object-contain transition-opacity',
                      !checked && 'opacity-40 group-hover:opacity-80'
                    )}
                  />
                )}
                <span
                  className={clsx(
                    'absolute -top-px -left-px grid h-5 min-w-6 place-items-center text-[10px] font-semibold tabular-nums',
                    checked ? 'bg-accent text-page' : 'border border-line bg-panel text-muted'
                  )}
                >
                  {checked ? String(number).padStart(2, '0') : '+'}
                </span>
              </span>
              <span className="mt-1.5 flex items-center gap-1.5 text-[10px] text-muted">
                {checked ? (
                  <Check size={12} className="shrink-0 text-accent" />
                ) : (
                  <GripVertical size={12} className="shrink-0" />
                )}
                <span className="truncate">
                  {photo.meta?.modelPretty || photo.meta?.model || photo.name}
                </span>
              </span>
            </button>
          )
        })}
      </div>
      <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line p-3 sm:px-5">
        <div className="mr-auto text-[11px] leading-relaxed text-muted">
          <p>{t('hint', { min: CINEMA_MIN_PHOTOS, max: CINEMA_MAX_PHOTOS })}</p>
          <p className="hidden sm:block">
            {t(order ? 'orderNoteCustom' : chronological ? 'orderNote' : 'importOrder')}
          </p>
        </div>
        <TermButton variant="line" onClick={onClose}>
          {t('cancel')}
        </TermButton>
        <TermButton variant="solid" disabled={!valid} onClick={() => onConfirm(ids, chronological)}>
          {t('confirm', { count })}
        </TermButton>
      </footer>
    </TermDialog>
  )
}
