'use client'

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  Crosshair,
  Eye,
  Grid2X2,
  LampFloor,
  Maximize,
  Minimize,
  Play,
  Square,
  Volume2,
  VolumeX
} from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import clsx from 'clsx'
import { formatTimecode, type CinemaTimeline } from '@/core/cinema/timeline'
import type { PhotoItem } from '@/stores/photos'
import { formatParams } from '@/core/exif/reader'
import type {
  CinemaScene,
  CinemaSceneState,
  CinemaViewMode,
  PlanOverlayLayout,
  SeatCoord
} from '@/three/cinema/scene'
import { DEFAULT_SEAT, ROW_LABELS } from '@/three/cinema/hall'
import type { CinemaEngine } from '@/lib/cinema-engine'
import { HallPlanOverlay, MiniSeatNavigator } from './SeatMapOverlay'

const idle = () => null
const noPlayer = () => () => {}

export function CinemaStage({
  player,
  stripThumbs,
  webglFailed,
  onSceneReady,
  onStripClick,
  preparing,
  theater,
  muted,
  onTheater,
  onMute,
  onStop,
  onSeek,
  timeline,
  photos,
  codec,
  reducedMotion,
  posterIndex,
  finished,
  onPlay
}: {
  player: CinemaEngine | null
  stripThumbs: Array<{ id: string; url: string }>
  webglFailed: boolean
  onSceneReady: (scene: CinemaScene | null) => void
  onStripClick: (index: number) => void
  preparing: boolean
  theater: boolean
  muted: boolean
  onTheater: () => void
  onMute: () => void
  onStop: () => void
  onPlay?: () => void
  onSeek: (t: number) => void
  photos: PhotoItem[]
  timeline: CinemaTimeline | null
  codec: string
  reducedMotion: boolean
  posterIndex: number
  finished: boolean
}) {
  const screenCanvas = player?.canvas
  const status = useSyncExternalStore(player?.subscribe ?? noPlayer, player?.getStatus ?? idle, idle)
  const t = useTranslations('cinema')
  const zh = useLocale() === 'zh'
  const fallback = useRef<HTMLDivElement>(null)
  const container = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<CinemaScene | null>(null)
  const latestThumbs = useRef(stripThumbs)
  const seekFrame = useRef(onStripClick)
  seekFrame.current = onStripClick

  const [sceneState, setSceneState] = useState<CinemaSceneState>({
    mode: 'pov',
    seat: DEFAULT_SEAT,
    gazeOffCenter: false,
    zoomed: false,
    houseDimmed: false
  })
  const [planLayout, setPlanLayout] = useState<PlanOverlayLayout | null>(null)
  const [hasInteracted, setHasInteracted] = useState(false)

  useEffect(() => {
    if (!webglFailed || !screenCanvas || !fallback.current) return
    fallback.current.appendChild(screenCanvas)
    return () => screenCanvas.remove()
  }, [webglFailed, screenCanvas])

  useEffect(() => {
    if (!container.current || !screenCanvas) return
    let cancelled = false
    const theme = () => (document.documentElement.dataset.theme === 'day' ? 'day' : 'night')
    const observer = new MutationObserver(() => sceneRef.current?.setTheme(theme(), true))
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    const start = async () => {
      const { CinemaScene: Scene } = await import('@/three/cinema/scene')
      if (cancelled || !container.current) return
      const scene = new Scene({
        container: container.current,
        screenCanvas,
        stripThumbs: [],
        theme: theme(),
        quality: window.innerWidth < 900 || window.devicePixelRatio > 2.4 ? 'performance' : 'high',
        reducedMotion,
        onStripClick: (i) => seekFrame.current(i),
        onStateChange: (next) => {
          if (!cancelled) setSceneState(next)
        },
        onPlanLayout: (next) => {
          if (!cancelled) setPlanLayout(next)
        },
        onFirstInteract: () => {
          if (!cancelled) setHasInteracted(true)
        }
      })
      if (!scene.usable) {
        onSceneReady(null)
        return
      }
      sceneRef.current = scene
      await scene.loaded
      if (cancelled) return
      scene.setStripThumbs(latestThumbs.current)
      onSceneReady(scene)
    }
    void start().catch(() => {
      if (cancelled) return
      sceneRef.current?.dispose()
      sceneRef.current = null
      onSceneReady(null)
    })
    return () => {
      cancelled = true
      observer.disconnect()
      sceneRef.current?.dispose()
      sceneRef.current = null
    }
  }, [screenCanvas, onSceneReady, reducedMotion])

  useEffect(() => {
    latestThumbs.current = stripThumbs
    const timer = window.setTimeout(() => sceneRef.current?.setStripThumbs(stripThumbs), 80)
    return () => window.clearTimeout(timer)
  }, [stripThumbs])

  // Keyboard ergonomics for hall navigation (M = plan/POV, L = house lights, R = recenter, arrows = glide seats)
  useEffect(() => {
    if (webglFailed) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const target = e.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }
      if (document.querySelector('dialog[open],[role=listbox]')) return
      const scene = sceneRef.current
      if (!scene) return

      const key = e.key.toLowerCase()
      if (key === 'm') {
        e.preventDefault()
        scene.setViewMode(scene.getViewMode() === 'plan' ? 'pov' : 'plan')
        setHasInteracted(true)
      } else if (key === 'l' && scene.getViewMode() === 'pov') {
        e.preventDefault()
        scene.setHouseDimmed(!sceneState.houseDimmed)
      } else if (key === 'r' && scene.getViewMode() === 'pov') {
        e.preventDefault()
        scene.resetLook()
      } else if (
        e.key === 'ArrowUp' ||
        e.key === 'ArrowDown' ||
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowRight'
      ) {
        if (target && target.closest('button')) return
        e.preventDefault()
        const cur = scene.getSeat()
        const next: SeatCoord = {
          row: cur.row + (e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0),
          col: cur.col + (e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0)
        }
        scene.setSeat(next)
        setHasInteracted(true)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [webglFailed, sceneState.houseDimmed])

  const handleToggleMode = useCallback(() => {
    const scene = sceneRef.current
    if (!scene) return
    const next: CinemaViewMode = scene.getViewMode() === 'plan' ? 'pov' : 'plan'
    scene.setViewMode(next)
    setHasInteracted(true)
  }, [])

  const handleSelectSeat = useCallback((next: SeatCoord) => {
    sceneRef.current?.setSeat(next)
    setHasInteracted(true)
  }, [])

  const handleHoverSeat = useCallback((next: SeatCoord | null) => {
    sceneRef.current?.setHoveredSeat(next)
  }, [])

  const handleEnterSeat = useCallback((next: SeatCoord) => {
    const scene = sceneRef.current
    if (!scene) return
    scene.setSeat(next, true)
    scene.setViewMode('pov')
    setHasInteracted(true)
  }, [])

  const handleToggleHouseLights = useCallback(() => {
    const scene = sceneRef.current
    if (!scene) return
    scene.setHouseDimmed(!sceneState.houseDimmed)
  }, [sceneState.houseDimmed])

  const frames = photos.length
  const index = status?.photoIndex ?? (finished ? -1 : posterIndex)
  const ordinal =
    finished || status?.segmentKind === 'outro' ? frames : index >= 0 && frames ? index + 1 : 0
  const meta = photos[index]?.meta
  const caption = meta
    ? [meta.modelPretty ?? meta.model, meta.lens, formatParams(meta)].filter(Boolean).join('  /  ')
    : ''
  const timecode = formatTimecode(finished ? (timeline?.duration ?? 0) : (status?.t ?? 0))
  const progress = finished
    ? 1
    : status && status.duration > 0
      ? Math.min(1, status.t / status.duration)
      : frames > 1
        ? posterIndex / (frames - 1)
        : 0
  const seekablePlayback = !!status && !status.recording
  const seekableStandby = !status && !preparing && frames > 1
  const phase = preparing
    ? 'calibrating'
    : status?.recording
      ? 'recording'
      : status
        ? 'projecting'
        : finished
          ? 'finished'
          : 'standby'
  const english = phase === 'recording' ? 'REC / ' + codec + ' 1080P' : phase.toUpperCase()
  const ticks =
    timeline && (status || finished)
      ? timeline.segments.map((seg) => ({
          at: seg.start / timeline.duration,
          active: seg.kind === 'photo' ? seg.index === index : seg.kind === status?.segmentKind,
          section: seg.kind !== 'photo'
        }))
      : photos.map((_, i) => ({
          at: frames > 1 ? i / (frames - 1) : 0,
          active: i === posterIndex,
          section: false
        }))

  const tool =
    'inline-flex h-8 shrink-0 items-center justify-center gap-1.5 border border-white/14 bg-black/42 px-2.5 text-[10px] tracking-[0.14em] text-white/85 backdrop-blur-md transition-colors hover:border-white/38 hover:bg-black/68 hover:text-white aria-pressed:border-[#d9ad7d]/60 aria-pressed:text-[#f0cb98]'
  const iconTool =
    'inline-grid size-8 shrink-0 place-items-center border border-white/14 bg-black/42 text-white/85 backdrop-blur-md transition-colors hover:border-white/38 hover:bg-black/68 hover:text-white aria-pressed:border-[#d9ad7d]/60 aria-pressed:text-[#f0cb98]'
  const frame = (n: number) => String(n).padStart(3, '0')
  const isScreening = !!status || preparing
  const seatBadge = `ROW ${ROW_LABELS[sceneState.seat.row]} / ${String(sceneState.seat.col + 1).padStart(2, '0')}`

  return (
    <div
      ref={container}
      data-view-mode={sceneState.mode}
      data-screening={isScreening}
      className="cinema-screen relative h-full w-full overflow-hidden bg-[#040405] text-[#f2eee7]"
    >
      {webglFailed && (
        <div
          ref={fallback}
          className="absolute inset-0 grid place-items-center [&>canvas]:max-h-full [&>canvas]:w-full [&>canvas]:object-contain"
        />
      )}

      {/* Pixel-aligned 2D Architectural Hall Plan overlay (visible in 'plan' mode) */}
      {!webglFailed && (
        <HallPlanOverlay
          mode={sceneState.mode}
          layout={planLayout}
          seat={sceneState.seat}
          onSelectSeat={handleSelectSeat}
          onHoverSeat={handleHoverSeat}
          onEnterSeat={handleEnterSeat}
        />
      )}

      {/* Floating optical-bokeh 3-row Mini Seat Navigator (visible in 'pov' mode) */}
      {!webglFailed && (
        <MiniSeatNavigator
          mode={sceneState.mode}
          seat={sceneState.seat}
          quiet={isScreening}
          showHint={!hasInteracted && !isScreening}
          onSelectSeat={handleSelectSeat}
        />
      )}

      {/* Unobstructed architectural darkroom HUD (never collides with ceiling pinhole lights) */}
      <div className="screen-hud pointer-events-none absolute inset-0 z-30 flex flex-col justify-between p-4 sm:p-6">
        {/* Top bar: Hall identity + telemetry + glass instrument rail */}
        <header className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5 text-[11px] font-medium tracking-[0.16em] text-white/95 sm:text-[13px]">
              <i
                className={clsx(
                  'size-1.5 shrink-0',
                  status?.recording
                    ? 'animate-pulse bg-nikon'
                    : preparing
                      ? 'bg-[#d9ad7d]'
                      : status
                        ? 'bg-[#9bb39c]'
                        : 'bg-[#d9ad7d]/85'
                )}
              />
              <span className="truncate">{zh ? '私人放映厅 / HALL 01' : 'SCREENING HALL 01'}</span>
            </div>
            <div
              data-phase={phase}
              role="status"
              className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] tracking-[0.14em] text-white/55 tabular-nums"
            >
              <span>{english}</span>
              {zh && <span className="hidden sm:inline">/ {t('phase.' + phase)}</span>}
              {!webglFailed && (
                <>
                  <span className="text-white/25">/</span>
                  <span className="font-mono text-[#f0cb98]/90">{seatBadge}</span>
                </>
              )}
              {webglFailed && <span>/ 2D</span>}
            </div>
          </div>

          <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
            <time className="mr-1 hidden font-mono text-[13px] tracking-[0.12em] text-white/80 tabular-nums md:inline">
              {timecode}
            </time>

            {!webglFailed && (sceneState.gazeOffCenter || sceneState.zoomed) && sceneState.mode === 'pov' && (
              <button
                type="button"
                className={tool}
                title={t('seats.recenter')}
                aria-label={t('seats.recenter')}
                onClick={() => sceneRef.current?.resetLook()}
              >
                <Crosshair size={13} />
                <span className="hidden lg:inline">{t('seats.recenter')}</span>
              </button>
            )}

            {!webglFailed && (
              <button
                type="button"
                className={clsx(
                  tool,
                  sceneState.mode === 'plan' &&
                    'border-[#d9ad7d]/68 bg-[#d9ad7d]/18 text-[#fae2c0] hover:bg-[#d9ad7d]/28'
                )}
                title={sceneState.mode === 'plan' ? t('seats.enterPov') : t('seats.hallPlan')}
                onClick={handleToggleMode}
              >
                {sceneState.mode === 'plan' ? <Eye size={13} /> : <Grid2X2 size={13} />}
                <span className="hidden sm:inline">
                  {sceneState.mode === 'plan' ? t('seats.enterPov') : t('seats.hallPlan')}
                </span>
              </button>
            )}

            {!webglFailed && !isScreening && sceneState.mode === 'pov' && (
              <button
                type="button"
                className={iconTool}
                aria-pressed={sceneState.houseDimmed}
                title={sceneState.houseDimmed ? t('seats.lightsUp') : t('seats.lightsDim')}
                aria-label={sceneState.houseDimmed ? t('seats.lightsUp') : t('seats.lightsDim')}
                onClick={handleToggleHouseLights}
              >
                <LampFloor size={14} />
              </button>
            )}

            {theater && (status || preparing) && (
              <button
                type="button"
                className={iconTool}
                aria-label={t('stop')}
                title={t('stop')}
                onClick={onStop}
              >
                <Square size={12} className="fill-nikon stroke-nikon" />
              </button>
            )}

            {theater && !status && !preparing && onPlay && (
              <button
                type="button"
                className={iconTool}
                aria-label={t('preview')}
                title={t('preview')}
                onClick={onPlay}
              >
                <Play size={14} />
              </button>
            )}

            <button
              type="button"
              className={iconTool}
              aria-pressed={muted}
              title={t('mute')}
              aria-label={t('mute')}
              onClick={onMute}
            >
              {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
            </button>

            <button
              type="button"
              className={iconTool}
              aria-pressed={theater}
              title={t('theater')}
              aria-label={t('theater')}
              onClick={onTheater}
            >
              {theater ? <Minimize size={14} /> : <Maximize size={14} />}
            </button>
          </div>
        </header>

        {/* Bottom transport metadata & interactive frame scrubber */}
        <footer className="mt-auto text-[10px] leading-5 tabular-nums sm:text-[11px]">
          <div className="mb-1 flex items-center justify-between gap-3">
            <span className="truncate text-white/80">
              {caption ||
                (!frames
                  ? '1920 × 1080 / 30 FPS'
                  : finished
                    ? 'FIN'
                    : status?.segmentKind?.toUpperCase() || t('phase.standby'))}
            </span>
            <span className="shrink-0 font-mono tracking-[0.16em] text-white/75">
              FRAME {frame(ordinal)} / {frame(frames)}
            </span>
          </div>
          <div className="relative flex h-5 items-center focus-within:outline focus-within:outline-white/60">
            <div className="h-px w-full bg-white/22">
              <div
                className="h-[2px] bg-nikon transition-[width] duration-75"
                style={{ width: `${Math.max(0, Math.min(1, progress)) * 100}%` }}
              />
            </div>
            {ticks.map((tick, i) => (
              <i
                key={i}
                style={{ left: `${tick.at * 100}%` }}
                className={clsx(
                  'absolute w-px transition-colors',
                  tick.active
                    ? 'h-3 bg-nikon'
                    : (tick.section ? 'h-2.5 ' : 'h-1.5 ') +
                        (tick.at <= progress ? 'bg-nikon/85' : 'bg-white/45')
                )}
              />
            ))}
            {seekablePlayback && (
              <input
                type="range"
                aria-label={t('seek')}
                aria-valuetext={timecode}
                min={0}
                max={status.duration}
                step={1 / 30}
                value={Math.max(status.t, 0)}
                onChange={(e) => onSeek(Number(e.target.value))}
                className="pointer-events-auto absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
            )}
            {seekableStandby && (
              <input
                type="range"
                aria-label={t('seek')}
                aria-valuetext={`${posterIndex + 1} / ${frames}`}
                min={0}
                max={frames - 1}
                step={1}
                value={posterIndex}
                onChange={(e) => onStripClick(Number(e.target.value))}
                className="pointer-events-auto absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
            )}
          </div>
        </footer>
      </div>
    </div>
  )
}
