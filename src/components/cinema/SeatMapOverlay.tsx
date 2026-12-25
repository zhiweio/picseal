'use client'

import { useCallback, useMemo, useRef, useState } from 'react'
import { Eye } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import clsx from 'clsx'
import {
  BLOCK_COLS,
  HALL_COLS,
  HALL_ROWS,
  ROW_LABELS,
  isPrimeSeat,
  seatZone,
  type SeatCoord
} from '@/three/cinema/hall'
import type { CinemaViewMode, PlanOverlayLayout } from '@/three/cinema/framing'

/* ── 1. Pixel-aligned 2D Architectural Seat Plan Overlay (Overhead Cutaway Mode) ── */

export function HallPlanOverlay({
  mode,
  layout,
  seat,
  onSelectSeat,
  onHoverSeat,
  onEnterSeat
}: {
  mode: CinemaViewMode
  layout: PlanOverlayLayout | null
  seat: SeatCoord
  onSelectSeat: (next: SeatCoord) => void
  onHoverSeat: (next: SeatCoord | null) => void
  onEnterSeat: (next: SeatCoord) => void
}) {
  const t = useTranslations('cinema')
  const zh = useLocale() === 'zh'
  const surfaceRef = useRef<HTMLDivElement>(null)
  const [draggingSeat, setDraggingSeat] = useState<SeatCoord | null>(null)
  const [hoveredSeat, setHoveredSeat] = useState<SeatCoord | null>(null)
  const draggingRef = useRef(false)
  const movedRef = useRef(false)
  const wasSelectedOnDownRef = useRef(false)

  const nearestSeat = useCallback(
    (clientX: number, clientY: number): SeatCoord | null => {
      if (!layout || !surfaceRef.current) return null
      const rect = surfaceRef.current.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return null
      const nx = (clientX - rect.left) / rect.width
      const ny = (clientY - rect.top) / rect.height
      let best: SeatCoord | null = null
      let bestD2 = Infinity
      for (const pt of layout.seats) {
        const dx = pt.x - nx
        const dy = pt.y - ny
        const d2 = dx * dx + dy * dy
        if (d2 < bestD2) {
          bestD2 = d2
          best = { row: pt.row, col: pt.col }
        }
      }
      const threshold = Math.max(layout.seatW, layout.seatH) * 2.2
      return best && Math.sqrt(bestD2) <= threshold ? best : null
    },
    [layout]
  )

  const focusSeat = draggingSeat ?? hoveredSeat ?? seat
  const tooltipSeat = draggingSeat ?? hoveredSeat
  const tooltipAnchor = useMemo(() => {
    if (!layout || !tooltipSeat) return null
    return (
      layout.seats.find((s) => s.row === tooltipSeat.row && s.col === tooltipSeat.col) ?? null
    )
  }, [layout, tooltipSeat])

  const zone = seatZone(focusSeat)
  const active = mode === 'plan'

  if (!layout) return null

  return (
    <div
      ref={surfaceRef}
      data-active={active}
      aria-hidden={!active}
      className="cinema-plan-overlay absolute inset-0 z-20 select-none"
      onPointerMove={(e) => {
        if (!active || !draggingRef.current) return
        const hit = nearestSeat(e.clientX, e.clientY)
        if (hit && (hit.row !== draggingSeat?.row || hit.col !== draggingSeat?.col)) {
          movedRef.current = true
          setDraggingSeat(hit)
          onSelectSeat(hit)
          onHoverSeat(hit)
        }
      }}
      onPointerUp={(e) => {
        if (!draggingRef.current) return
        draggingRef.current = false
        try {
          e.currentTarget.releasePointerCapture(e.pointerId)
        } catch {
          /* ignore */
        }
        const landed = draggingSeat
        setDraggingSeat(null)
        onHoverSeat(null)
        // Clicking an already-selected seat without dragging dives immediately into POV
        if (!movedRef.current && wasSelectedOnDownRef.current && landed) {
          onEnterSeat(landed)
        }
      }}
      onPointerCancel={() => {
        draggingRef.current = false
        setDraggingSeat(null)
        setHoveredSeat(null)
        onHoverSeat(null)
      }}
    >
      {/* Calibrated architectural darkroom veil (lets flanking fluted light whisper at edges) */}
      <div className="cinema-plan-veil pointer-events-none absolute inset-0" />

      {/* Luminous curved screen horizon & soft projection spill directly above Row A */}
      <div
        className="pointer-events-none absolute"
        style={{
          left: `${layout.screenLeft * 100}%`,
          width: `${Math.max(0.26, layout.screenRight - layout.screenLeft) * 100}%`,
          top: `${Math.max(0.085, layout.screenY - 0.022) * 100}%`
        }}
      >
        <svg viewBox="0 0 420 42" className="w-full overflow-visible" aria-hidden>
          <defs>
            <linearGradient id="picseal-plan-screen-arc" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="rgba(255,244,226,0.06)" />
              <stop offset="18%" stopColor="rgba(255,245,228,0.58)" />
              <stop offset="50%" stopColor="rgba(255,250,240,0.96)" />
              <stop offset="82%" stopColor="rgba(255,245,228,0.58)" />
              <stop offset="100%" stopColor="rgba(255,244,226,0.06)" />
            </linearGradient>
            <radialGradient id="picseal-plan-screen-wash" cx="50%" cy="6%" r="74%">
              <stop offset="0%" stopColor="rgba(232,196,148,0.24)" />
              <stop offset="52%" stopColor="rgba(217,173,125,0.06)" />
              <stop offset="100%" stopColor="rgba(217,173,125,0)" />
            </radialGradient>
          </defs>
          <path d="M 12 15 Q 210 -3 408 15 L 386 48 L 34 48 Z" fill="url(#picseal-plan-screen-wash)" />
          <path
            d="M 12 15 Q 210 -3 408 15"
            fill="none"
            stroke="url(#picseal-plan-screen-arc)"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
        <div className="-mt-3.5 text-center text-[9px] tracking-[0.36em] text-white/45 uppercase">
          {zh ? '银幕 / SCREEN' : 'SCREEN'}
        </div>
      </div>

      {/* Left & right perspective-aligned row indicators (A–H) */}
      {layout.rowYs.map((ry, row) => {
        const isRowActive = row === focusSeat.row
        const lx = layout.rowLeftXs[row] ?? 0.1
        const rx = layout.rowRightXs[row] ?? 0.9
        return (
          <div key={ROW_LABELS[row]} className="pointer-events-none">
            <span
              className={clsx(
                'absolute -translate-x-1/2 -translate-y-1/2 font-mono text-[10px] tracking-widest transition-colors duration-200',
                isRowActive ? 'text-[#f0cb98]' : 'text-white/28'
              )}
              style={{ left: `${lx * 100}%`, top: `${ry * 100}%` }}
            >
              {ROW_LABELS[row]}
            </span>
            <span
              className={clsx(
                'absolute -translate-x-1/2 -translate-y-1/2 font-mono text-[10px] tracking-widest transition-colors duration-200',
                isRowActive ? 'text-[#f0cb98]' : 'text-white/28'
              )}
              style={{ left: `${rx * 100}%`, top: `${ry * 100}%` }}
            >
              {ROW_LABELS[row]}
            </span>
          </div>
        )
      })}

      {/* 80 Interactive pixel-aligned architectural seat glyphs */}
      {layout.seats.map((pt) => {
        const selected = pt.row === seat.row && pt.col === seat.col
        const prime = isPrimeSeat(pt)
        const label = `${ROW_LABELS[pt.row]}${pt.col + 1}`
        return (
          <button
            key={label}
            type="button"
            tabIndex={active ? 0 : -1}
            aria-label={t('seats.seatAria', { row: ROW_LABELS[pt.row]!, seat: pt.col + 1 })}
            aria-pressed={selected}
            onPointerDown={(e) => {
              if (!active) return
              e.stopPropagation()
              draggingRef.current = true
              movedRef.current = false
              wasSelectedOnDownRef.current = selected
              surfaceRef.current?.setPointerCapture?.(e.pointerId)
              const target = { row: pt.row, col: pt.col }
              setDraggingSeat(target)
              setHoveredSeat(target)
              onSelectSeat(target)
              onHoverSeat(target)
            }}
            onPointerEnter={() => {
              if (!active || draggingRef.current) return
              const target = { row: pt.row, col: pt.col }
              setHoveredSeat(target)
              onHoverSeat(target)
            }}
            onPointerLeave={() => {
              if (!active || draggingRef.current) return
              setHoveredSeat(null)
              onHoverSeat(null)
            }}
            onDoubleClick={(e) => {
              if (!active) return
              e.stopPropagation()
              onEnterSeat({ row: pt.row, col: pt.col })
            }}
            onKeyDown={(e) => {
              if (!active) return
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onSelectSeat({ row: pt.row, col: pt.col })
                if (e.key === 'Enter') onEnterSeat({ row: pt.row, col: pt.col })
              }
            }}
            className={clsx(
              'cinema-plan-seat group absolute -translate-x-1/2 -translate-y-1/2',
              selected ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
            )}
            data-selected={selected}
            data-prime={prime}
            style={{
              left: `${pt.x * 100}%`,
              top: `${pt.y * 100}%`,
              width: `clamp(21px, ${layout.seatW * 100}%, 42px)`,
              height: `clamp(21px, ${layout.seatH * 100}%, 40px)`
            }}
          >
            <span className="cinema-seat-back flex h-[76%] w-full items-center justify-center font-mono text-[10px] font-semibold leading-none tabular-nums">
              {selected ? pt.col + 1 : ''}
            </span>
            <span className="cinema-seat-bolster mx-auto mt-[2.5px] block h-[11%] w-[74%]" />
          </button>
        )
      })}

      {/* Floating high-contrast architectural tooltip tracking hovered/dragged seat */}
      {tooltipAnchor && tooltipSeat && (
        <div
          className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-[148%] border border-white/25 bg-[#f5efe6] px-2.5 py-1 text-[10px] font-semibold tracking-[0.14em] text-[#090a0d] shadow-[0_10px_30px_rgba(0,0,0,0.62)] whitespace-nowrap"
          style={{
            left: `${tooltipAnchor.x * 100}%`,
            top: `${tooltipAnchor.y * 100}%`
          }}
        >
          ROW {ROW_LABELS[tooltipSeat.row]} / {String(tooltipSeat.col + 1).padStart(2, '0')}
        </div>
      )}

      {/* Legend, selected seat summary & direct dive-in CTA */}
      <div
        className="pointer-events-none absolute inset-x-4 flex flex-col items-center gap-2.5"
        style={{ top: `${Math.min(0.835, layout.legendY) * 100}%` }}
      >
        <div className="flex flex-wrap items-center justify-center gap-5 text-[10px] tracking-[0.14em] text-white/55">
          <span className="flex items-center gap-1.5">
            <i className="inline-block size-2.5 rounded-[2px] border border-white/30 bg-white/[0.04]" />
            {t('seats.standard')}
          </span>
          <span className="flex items-center gap-1.5">
            <i className="inline-block size-2.5 rounded-[2px] border border-[#d9ad7d]/55 bg-[#d9ad7d]/12" />
            {t('seats.prime')}
          </span>
          <span className="flex items-center gap-1.5 text-white/90">
            <i className="inline-block size-2.5 rounded-[2px] border border-[#f5dab3] bg-[#d9ad7d]" />
            {t('seats.yours')}
          </span>
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-3 text-[11px] tracking-[0.12em] text-white/75 tabular-nums">
          <span className="font-mono text-[#f0cb98]">
            ROW {ROW_LABELS[focusSeat.row]} / SEAT {String(focusSeat.col + 1).padStart(2, '0')}
          </span>
          <span className="text-white/25">/</span>
          <span className="text-white/60">{t('seats.zone.' + zone)}</span>
          <button
            type="button"
            tabIndex={active ? 0 : -1}
            onClick={() => onEnterSeat(seat)}
            className="ml-1 inline-flex h-7 items-center gap-1.5 border border-[#d9ad7d]/70 bg-[#d9ad7d]/16 px-3 text-[10px] font-medium tracking-[0.14em] text-[#fae3c2] backdrop-blur-md transition-colors hover:border-[#f3d4a5] hover:bg-[#d9ad7d]/28 hover:text-white"
          >
            <Eye size={12} />
            <span>{t('seats.enterPov')}</span>
          </button>
        </div>
      </div>
    </div>
  )
}

/* ── 2. Floating Optical Bokeh Mini Seat Navigator (Seated POV Mode) ── */

export function MiniSeatNavigator({
  mode,
  seat,
  quiet,
  showHint,
  onSelectSeat
}: {
  mode: CinemaViewMode
  seat: SeatCoord
  quiet: boolean
  showHint: boolean
  onSelectSeat: (next: SeatCoord) => void
}) {
  const t = useTranslations('cinema')
  const active = mode === 'pov'
  const zone = seatZone(seat)
  const rows = [seat.row - 1, seat.row, seat.row + 1]

  const renderSeatButton = (r: number, col: number, valid: boolean, isCurrent: boolean) => {
    const selected = valid && r === seat.row && col === seat.col
    const prime = valid && isPrimeSeat({ row: r, col })
    return (
      <button
        key={col}
        type="button"
        tabIndex={active && valid ? 0 : -1}
        disabled={!valid}
        aria-label={
          valid ? t('seats.seatAria', { row: ROW_LABELS[r]!, seat: col + 1 }) : undefined
        }
        onClick={() => valid && onSelectSeat({ row: r, col })}
        data-selected={selected}
        data-prime={prime}
        data-current-row={isCurrent}
        className="cinema-mini-seat group flex flex-col items-center justify-between"
      >
        <span className="cinema-mini-cushion flex h-[78%] w-full items-center justify-center font-mono text-[8px] font-semibold leading-none tabular-nums">
          {selected ? col + 1 : ''}
        </span>
        <span className="cinema-mini-bolster block h-[11%] w-[72%]" />
      </button>
    )
  }

  return (
    <div
      data-active={active}
      data-quiet={quiet}
      aria-hidden={!active}
      className="cinema-mini-map pointer-events-auto absolute bottom-[62px] left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-1.5 px-3 py-1 select-none sm:bottom-[68px]"
    >
      <div className="cinema-mini-rows flex flex-col items-center gap-[5px]">
        {rows.map((r, idx) => {
          const isAhead = idx === 0
          const isCurrent = idx === 1
          const isBehind = idx === 2
          const valid = r >= 0 && r < HALL_ROWS
          return (
            <div
              key={idx}
              className={clsx(
                'cinema-mini-row flex items-center justify-center gap-2',
                isAhead && 'cinema-mini-row-ahead',
                isBehind && 'cinema-mini-row-behind',
                !valid && 'pointer-events-none opacity-0'
              )}
            >
              <span
                className={clsx(
                  'w-3 text-right font-mono text-[8px] tracking-widest',
                  isCurrent ? 'text-white/60' : 'text-white/25'
                )}
              >
                {valid ? ROW_LABELS[r] : ''}
              </span>

              {/* Left block (Seats 1–5) */}
              <div className="flex items-center gap-[4px]">
                {Array.from({ length: BLOCK_COLS }, (_, col) =>
                  renderSeatButton(r, col, valid, isCurrent)
                )}
              </div>

              {/* Center stepped aisle gap */}
              <span className="w-3 sm:w-4" aria-hidden />

              {/* Right block (Seats 6–10) */}
              <div className="flex items-center gap-[4px]">
                {Array.from({ length: HALL_COLS - BLOCK_COLS }, (_, offset) =>
                  renderSeatButton(r, BLOCK_COLS + offset, valid, isCurrent)
                )}
              </div>

              <span
                className={clsx(
                  'w-3 text-left font-mono text-[8px] tracking-widest',
                  isCurrent ? 'text-white/60' : 'text-white/25'
                )}
              >
                {valid ? ROW_LABELS[r] : ''}
              </span>
            </div>
          )
        })}
      </div>

      {/* Subtle architectural seat coordinate readout & quiet first-visit gesture hint */}
      <div className="flex items-center gap-2 text-[9px] tracking-[0.16em] text-white/62 uppercase tabular-nums">
        <span className="font-mono text-[#f0cb98]">
          ROW {ROW_LABELS[seat.row]} / {String(seat.col + 1).padStart(2, '0')}
        </span>
        <span className="text-white/25">/</span>
        <span>{t('seats.zone.' + zone)}</span>
        {showHint && (
          <>
            <span className="hidden text-white/25 sm:inline">/</span>
            <span className="cinema-hint-inline hidden text-white/45 sm:inline">
              {t('seats.lookHint')}
            </span>
          </>
        )}
      </div>
    </div>
  )
}
