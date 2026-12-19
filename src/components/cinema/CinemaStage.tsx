'use client'

import { useEffect, useRef, useSyncExternalStore } from 'react'
import { Maximize, Minimize, Volume2, VolumeX, Square, Play } from 'lucide-react'
import { useTranslations, useLocale } from 'next-intl'
import { CornerBrackets } from '@/components/ui/primitives'
import { formatTimecode, type CinemaTimeline } from '@/core/cinema/timeline'
import type { PhotoItem } from '@/stores/photos'
import { formatParams } from '@/core/exif/reader'
import type { CinemaScene } from '@/three/cinema/scene'
import type { CinemaEngine } from '@/lib/cinema-engine'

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
        onStripClick: (i) => seekFrame.current(i)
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
      : 0
  const seekable = !!status && !status.recording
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
      : photos.map((_, i) => ({ at: i / frames, active: i === posterIndex, section: false }))
  const tool =
    'inline-grid size-8 shrink-0 place-items-center border border-white/25 bg-[#07111f]/75 hover:border-white aria-pressed:text-[#eac18a]'
  const frame = (n: number) => String(n).padStart(3, '0')
  return (
    <div
      ref={container}
      className="cinema-screen relative h-full w-full overflow-hidden bg-[#07111f] text-[#e9eef2]"
    >
      <div className="iris-shutter pointer-events-none absolute inset-0 z-10" aria-hidden />
      {webglFailed && (
        <div
          ref={fallback}
          className="absolute inset-0 grid place-items-center [&>canvas]:max-h-full [&>canvas]:w-full [&>canvas]:object-contain"
        />
      )}
      <div className="pointer-events-none absolute inset-3 z-20 sm:inset-5 screen-hud">
        <CornerBrackets size={20} className="!text-white/45" />
        <header className="absolute inset-x-3 top-1 flex items-center justify-between gap-1 text-[9px] font-medium tabular-nums tracking-widest sm:inset-x-6 sm:text-[11px]">
          <div data-phase={phase} role="status" className="flex min-w-0 items-center gap-2">
            <i
              className={
                'size-1.5 shrink-0 ' +
                (status?.recording
                  ? 'bg-nikon animate-pulse'
                  : preparing
                    ? 'bg-[#d9b38a]'
                    : status
                      ? 'bg-[#b7cfbd]'
                      : 'bg-white/60')
              }
            />
            <span className="truncate">SCREEN / {english}</span>
            {zh && <span className="hidden text-white/65 md:inline">/ {t('phase.' + phase)}</span>}
            {webglFailed && <span> / 2D</span>}
          </div>
          <div className="pointer-events-auto flex items-center gap-1.5">
            <time className="mr-1 font-mono text-[12px] tracking-[.12em] sm:mr-3 sm:text-[15px]">
              {timecode}
            </time>
            {theater && (status || preparing) && (
              <button className={tool} aria-label={t('stop')} title={t('stop')} onClick={onStop}>
                <Square size={12} />
              </button>
            )}
            {theater && !status && !preparing && onPlay && (
              <button className={tool} aria-label={t('preview')} title={t('preview')} onClick={onPlay}>
                <Play size={14} />
              </button>
            )}
            <button
              className={tool}
              aria-pressed={muted}
              title={t('mute')}
              aria-label={t('mute')}
              onClick={onMute}
            >
              {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
            </button>
            <button
              className={tool}
              aria-pressed={theater}
              title={t('theater')}
              aria-label={t('theater')}
              onClick={onTheater}
            >
              {theater ? <Minimize size={14} /> : <Maximize size={14} />}
            </button>
          </div>
        </header>
        <div className="absolute left-4 top-14 hidden text-[9px] uppercase tracking-[.25em] text-white/60 sm:block">
          <span className="text-[#eac18a]">CUE 01</span>
          <span className="mx-2 text-white/25">/</span>
          {frames ? `${String(frames).padStart(2, '0')} FRAME REEL` : 'EMPTY REEL'}
        </div>
        <div className="absolute right-4 top-14 hidden text-right text-[9px] uppercase tracking-[.25em] text-white/45 sm:block">
          <div>LOCAL LIGHT / 24FPS FEEL</div>
          <div className="mt-1 text-[#eac18a]">{finished ? 'HOUSE LIGHTS' : 'PROJECTOR LOCK'}</div>
        </div>
        <span className="inspect-hint absolute bottom-[74px] left-1/2 -translate-x-1/2 border border-white/25 bg-[#07111f]/85 px-3 py-1.5 text-[10px] tracking-[.12em] opacity-0 transition-opacity">
          {t('zoom')}
          {zh && ' / SCROLL TO INSPECT'}
        </span>
        <div className="absolute inset-x-4 bottom-1 text-[10px] leading-5 tabular-nums sm:inset-x-6 sm:text-[11px]">
          <div className="mb-1 flex items-center justify-between gap-3">
            <span className="truncate text-white/85">
              {caption ||
                (!frames
                  ? '1920 × 1080 / 30 FPS'
                  : finished
                    ? 'FIN'
                    : status?.segmentKind?.toUpperCase())}
            </span>
            <span className="shrink-0 tracking-widest">
              FRAME {frame(ordinal)} / {frame(frames)}
            </span>
          </div>
          <div className="relative flex h-5 items-center focus-within:outline focus-within:outline-white/60">
            <div className="h-px w-full bg-white/25">
              <div className="h-0.5 bg-nikon" style={{ width: progress * 100 + '%' }} />
            </div>
            {ticks.map((tick, i) => (
              <i
                key={i}
                style={{ left: tick.at * 100 + '%' }}
                className={
                  'absolute w-px ' +
                  (tick.active
                    ? 'h-3 bg-nikon'
                    : (tick.section ? 'h-2.5 ' : 'h-1.5 ') +
                      (tick.at < progress ? 'bg-nikon' : 'bg-white/55'))
                }
              />
            ))}
            {seekable && (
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
          </div>
        </div>
      </div>
    </div>
  )
}
