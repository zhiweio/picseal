'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { useLocale, useTranslations } from 'next-intl'
import { useReducedMotion } from 'motion/react'
import clsx from 'clsx'
import {
  Clapperboard,
  Download,
  Film,
  Grid2X2,
  Music4,
  Play,
  Square,
  Upload,
  X,
  Plus,
  PanelsTopLeft,
  Disc
} from 'lucide-react'
import { Link } from '@/i18n/navigation'
import type { CinemaScene } from '@/three/cinema/scene'
import { CinemaEngine, pickRecordingMime, summarizeSpan } from '@/lib/cinema-engine'
import {
  CINEMA_MIN_PHOTOS,
  CINEMA_MAX_PHOTOS,
  CINEMA_WIDTH,
  formatTimecode,
  selectPhotos
} from '@/core/cinema/timeline'
import type { CinemaEditProfile } from '@/core/cinema/timeline'
import { saveBlob } from '@/lib/delivery'
import { collectDroppedFiles } from '@/lib/drop'
import { addRoll } from '@/lib/samples'
import {
  resolveCinemaMedia,
  saveUserMedia,
  CINEMA_MEDIA_KEYS,
  type ResolvedCinemaMedia
} from '@/lib/cinema-assets'
import { usePhotos, type PhotoItem } from '@/stores/photos'
import { useSettings } from '@/stores/settings'
import { usePreferences, type CinemaScoreChoice } from '@/stores/preferences'
import { BUILTIN_TEMPLATES } from '@/core/templates/builtin'
import { useMiniPreviews } from '@/hooks/usePreview'
import { getRenderPool } from '@/workers/pool'
import { StatusDot, TermButton, TermSelect, TermSwitch } from '@/components/ui/primitives'
import { RemoteMediaDialog } from '@/components/ui/RemoteMediaDialog'
import { TermDialog } from '@/components/ui/TermDialog'
import { Wordmark } from '@/components/ui/Wordmark'
import { NikonZMark } from '@/components/ui/NikonZMark'
import { CreditsDialog } from './CreditsDialog'
import { LangToggle, ThemeToggle } from '@/components/Toggles'
import { PhotoPicker } from './PhotoPicker'

const CinemaStage = dynamic(() => import('./CinemaStage').then((m) => m.CinemaStage), { ssr: false })

type Phase = 'idle' | 'preparing' | 'running' | 'recording' | 'done'
type Recording = { blob: Blob; name: string; duration: number }
type MediaSlot = keyof typeof CINEMA_MEDIA_KEYS

function recordingLabel(result: Recording) {
  return [
    result.name.split('.').at(-1)?.toUpperCase(),
    formatTimecode(result.duration),
    (result.blob.size / 1048576).toFixed(1) + ' MB'
  ].join(' / ')
}
function releaseMedia(media: ResolvedCinemaMedia | null) {
  media?.objectUrls.forEach((url) => URL.revokeObjectURL(url))
}

function Screening({ result, onClose }: { result: Recording; onClose: () => void }) {
  const t = useTranslations('cinema')
  const player = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const video = player.current!
    const url = URL.createObjectURL(result.blob)
    video.src = url
    return () => {
      video.pause()
      video.removeAttribute('src')
      video.load()
      URL.revokeObjectURL(url)
    }
  }, [result])
  return (
    <TermDialog onClose={onClose} label={t('replay')} className="w-[min(1120px,94vw)]">
      <header className="flex items-center justify-between border-b border-line px-4 py-3">
        <span className="hud-label text-ink">
          {t('replay')} / {result.name}
        </span>
        <button onClick={onClose} aria-label={t('picker.close')}>
          <X size={18} />
        </button>
      </header>
      <video ref={player} controls autoPlay playsInline className="max-h-[73dvh] w-full bg-black" />
      <footer className="flex items-center justify-between gap-3 px-4 py-3">
        <span className="hud-label">{recordingLabel(result)}</span>
        <TermButton onClick={() => saveBlob(result.blob, result.name)}>
          <Download size={13} />
          {t('downloadAgain')}
        </TermButton>
      </footer>
    </TermDialog>
  )
}

export function Cinema() {
  const t = useTranslations('cinema')
  const tr = useTranslations()
  const zh = useLocale() === 'zh'
  const reducedMotion = useReducedMotion()
  const items = usePhotos((s) => s.items)
  const importing = usePhotos((s) => s.importing)
  const template = useSettings((s) => s.template)
  const templateId = useSettings((s) => s.templateId)
  const chooseTemplate = useSettings((s) => s.useTemplate)
  const mediaToggles = usePreferences((s) => s.cinemaMedia)
  const toggleMedia = usePreferences((s) => s.toggleCinemaMedia)
  const cinemaScore = usePreferences((s) => s.cinemaScore)
  const setCinemaScore = usePreferences((s) => s.setCinemaScore)
  const [phase, setPhase] = useState<Phase>('idle')
  const [result, setResult] = useState<Recording | null>(null)
  const [media, setMedia] = useState<ResolvedCinemaMedia | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [picked, setPicked] = useState<string[] | null>(null)
  const [sortByTime, setSortByTime] = useState(
    () => usePhotos.getState().items.length === 0 || usePhotos.getState().sortMode === 'captureTime'
  )
  const [mediaSlot, setMediaSlot] = useState<MediaSlot | null>(null)
  const [creditsOpen, setCreditsOpen] = useState(false)
  const [notice, setNotice] = useState('')
  const [webglFailed, setWebglFailed] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [theater, setTheater] = useState(false)
  const [muted, setMuted] = useState(false)
  const [edit, setEdit] = useState<CinemaEditProfile>({
    pace: 'standard',
    transition: 'dissolve',
    aspect: 'wide',
    captions: true
  })
  const [replay, setReplay] = useState(false)
  const [posterIndex, setPosterIndex] = useState(0)
  const [player, setPlayer] = useState<CinemaEngine | null>(null)
  const canvas = player?.canvas
  const [loaded, setLoaded] = useState(false)
  const [loadingReel, setLoadingReel] = useState(false)
  const [codec, setCodec] = useState('')
  const engineRef = useRef<CinemaEngine | null>(null)
  const sceneRef = useRef<CinemaScene | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const mediaRef = useRef<ResolvedCinemaMedia | null>(null)
  const playback = useRef<AbortController | null>(null)
  const reel = useRef<AbortController | null>(null)
  const endCredit = useRef('')
  endCredit.current = t('film.endCredit')

  const onSceneReady = useCallback((scene: CinemaScene | null) => {
    sceneRef.current = scene
    setWebglFailed(!scene)
    setLoaded(true)
  }, [])
  const stop = useCallback(async () => {
    const session = playback.current
    if (!session || session.signal.aborted) return
    session.abort()
    sceneRef.current?.setProjecting(false)
    sceneRef.current?.resetQueue()
    await engineRef.current?.stop(false)
    if (playback.current !== session) return
    playback.current = null
    setPhase('idle')
  }, [])

  const loadMedia = useCallback(async (choice?: CinemaScoreChoice) => {
    const engine = engineRef.current
    const preferred = choice ?? usePreferences.getState().cinemaScore
    const next = await resolveCinemaMedia(preferred)
    if (!engine || engine !== engineRef.current) {
      releaseMedia(next)
      return
    }
    releaseMedia(mediaRef.current)
    mediaRef.current = next
    setMedia(next)
  }, [])

  useEffect(() => {
    const engine = new CinemaEngine()
    engineRef.current = engine
    setPlayer(engine)
    setCodec(
      typeof MediaRecorder === 'undefined' ? '' : pickRecordingMime().ext === 'mp4' ? 'H.264' : 'WEBM'
    )
    engine.onTick = (s) => {
      if (playback.current?.signal.aborted) return
      const scene = sceneRef.current
      scene?.markScreenDirty()
      if (s.photoIndex >= 0) scene?.setActiveStrip(s.photoIndex)
    }
    engine.onError = () => {
      void stop()
      setNotice('failed')
    }
    engine.onDone = (res) => {
      if (!playback.current || playback.current.signal.aborted) return
      playback.current = null
      sceneRef.current?.setProjecting(false)
      sceneRef.current?.setActiveStrip(-1)
      engine.drawEndCard(endCredit.current)
      sceneRef.current?.markScreenDirty()
      setPhase('done')
      if (res.blob) {
        const stamp = new Date().toISOString().slice(0, 10).replaceAll('-', '')
        const name = 'picseal-projection-' + stamp + '.' + res.ext
        setResult({ blob: res.blob, name, duration: engine.duration })
        saveBlob(res.blob, name)
        setTheater(false)
      }
    }
    void loadMedia()
    return () => {
      playback.current?.abort()
      playback.current = null
      reel.current?.abort()
      engine.dispose()
      engineRef.current = null
      releaseMedia(mediaRef.current)
      mediaRef.current = null
    }
  }, [loadMedia, stop])

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('dialog[open],[role=listbox]')) return
      if (theater) setTheater(false)
      else if (phase !== 'recording') void stop()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [theater, phase, stop])

  const selection = useMemo(
    () => selectPhotos(items, { order: sortByTime ? 'captureTime' : 'import' }),
    [items, sortByTime]
  )
  const activeItems = useMemo(() => {
    if (!picked) return selection.status === 'insufficient' ? selection.sorted : selection.selected
    const byId = new Map(items.map((p) => [p.id, p]))
    return picked.map((id) => byId.get(id)).filter((p): p is PhotoItem => !!p)
  }, [items, picked, selection])
  const insufficient = activeItems.length < CINEMA_MIN_PHOTOS
  const busy = phase === 'preparing' || phase === 'running' || phase === 'recording'
  // Capture-time ordering is only stable after the whole roll's EXIF is known.
  const loading = loadingReel || importing || items.some((photo) => photo.metaStatus === 'pending')
  const ready = !insufficient && !loading && !!media && loaded && !busy

  const proofs = useMemo(
    () => (loading ? [] : activeItems.map((photo) => ({ id: photo.id, photo, template }))),
    [activeItems, template, loading]
  )
  const thumbnails = useMiniPreviews(proofs)
  const stripThumbs = useMemo(
    () =>
      activeItems.map((p) => ({
        id: p.id,
        url: thumbnails[p.id] || p.thumbUrl || ''
      })),
    [activeItems, thumbnails]
  )

  const poster = activeItems[posterIndex]
  useEffect(() => {
    if (!poster || !canvas || phase !== 'idle' || poster.metaStatus === 'pending') return
    const controller = new AbortController()
    const { signal } = controller
    const render = async () => {
      const res = await getRenderPool().run(
        {
          kind: 'preview',
          file: poster.file,
          meta: poster.meta ?? {},
          template,
          maxLongEdge: CINEMA_WIDTH
        },
        signal
      )
      signal.throwIfAborted()
      const bmp = await createImageBitmap(res.ok && res.kind === 'preview' ? res.blob : poster.file)
      try {
        if (signal.aborted) return
        const ctx = canvas.getContext('2d')!
        ctx.fillStyle = '#040507'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        const scale = Math.min(canvas.width / bmp.width, canvas.height / bmp.height)
        const w = bmp.width * scale,
          h = bmp.height * scale
        ctx.drawImage(bmp, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h)
        sceneRef.current?.markScreenDirty()
      } finally {
        bmp.close()
      }
    }
    void render().catch(() => {
      if (!signal.aborted) setNotice('readFailed')
    })
    return () => controller.abort()
  }, [poster, canvas, phase, template])

  const run = async (record: boolean) => {
    const engine = engineRef.current
    if (!engine || !media || !ready || playback.current) return
    if (selection.status === 'over' && !picked) {
      setPickerOpen(true)
      return
    }
    const session = new AbortController()
    playback.current = session
    const scene = sceneRef.current
    setNotice('')
    setPhase('preparing')
    setPosterIndex(0)
    try {
      scene?.resetQueue()
      await Promise.all([
        engine.prepare(
          activeItems,
          {
            outroMain: t('film.outroMain'),
            outroSub: summarizeSpan(activeItems),
            outroCredit: 'PICSEAL PROJECTION ROOM'
          },
          {
            introUrl: mediaToggles.intro ? media.introUrl : undefined,
            musicUrl: mediaToggles.music ? media.musicUrl : undefined
          },
          { template, signal: session.signal, edit }
        ),
        scene?.bootProjector()
      ])
      if (session.signal.aborted) return
      scene?.setProjecting(true)
      await engine.play(record)
      if (!session.signal.aborted) setPhase(record ? 'recording' : 'running')
    } catch {
      if (!session.signal.aborted) {
        void stop()
        setNotice('failed')
      }
    }
  }

  const seek = (offset: number) => {
    const engine = engineRef.current
    if (!engine?.seek(offset)) return
    const seg = engine.timelineSnapshot?.segments.findLast((s) => s.start <= offset)
    sceneRef.current?.resetQueue(
      seg?.kind === 'photo' ? seg.index : seg?.kind === 'outro' ? activeItems.length : 0
    )
  }

  const jumpFrame = (index: number) => {
    if (phase === 'idle') {
      setPosterIndex(index)
      return
    }
    if (phase !== 'running') return
    const seg = engineRef.current?.timelineSnapshot?.segments.find(
      (s) => s.kind === 'photo' && s.index === index
    )
    if (seg) seek(seg.start + 0.01)
  }

  const reset = () => {
    setPhase('idle')
    setPosterIndex(0)
    setNotice('')
    sceneRef.current?.resetQueue()
  }

  const ingest = async (files?: File[]) => {
    if (loading || busy || reel.current || files?.length === 0) return
    const source = new AbortController()
    reel.current = source
    setLoadingReel(true)
    try {
      const { added } = files
        ? await usePhotos.getState().addFiles(files)
        : await addRoll(20, source.signal)
      if (source.signal.aborted) return
      if (!added) throw new Error()
      reset()
      // A demo alongside a short personal roll screens only the 20 bundled frames.
      setPicked(
        files
          ? null
          : usePhotos
              .getState()
              .items.slice(-added)
              .map((p) => p.id)
      )
      if (!files) setSortByTime(false)
    } catch {
      if (!source.signal.aborted) setNotice('readFailed')
    } finally {
      reel.current = null
      if (!source.signal.aborted) setLoadingReel(false)
    }
  }
  const importMediaStrict = async (key: string, blob: Blob) => {
    await saveUserMedia(key, blob)
    if (key === CINEMA_MEDIA_KEYS.music) {
      setCinemaScore('custom')
      await loadMedia('custom')
    } else {
      await loadMedia()
    }
    setNotice('media.loaded')
  }
  const chooseScore = async (choice: CinemaScoreChoice) => {
    setCinemaScore(choice)
    await loadMedia(choice)
  }
  const builtin = BUILTIN_TEMPLATES.some((b) => b.id === templateId)
  const count = String(activeItems.length).padStart(2, '0')
  const sectionLabel = (cn: string, en: string) => (zh ? cn + ' / ' + en : en)
  const controlsDisabled = loading || busy

  return (
    <div
      className="flex h-dvh flex-col overflow-hidden bg-page text-ink"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        if (!controlsDisabled) setDragOver(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDragOver(false)
        if (!controlsDisabled) void collectDroppedFiles(e.dataTransfer).then((files) => ingest(files))
      }}
    >
      {!theater && (
        <header className="instrument-top flex h-14 shrink-0 items-center gap-4 border-b border-line px-4 lg:px-6">
          <Link href="/" aria-label="PICSEAL">
            <Wordmark className="text-[15px]" />
          </Link>
          <span className="hidden items-center gap-3 border-l border-line pl-4 sm:flex">
            <NikonZMark className="text-[16px]" />
            <span className="hud-label">{sectionLabel(t('title'), t('titleEn'))}</span>
          </span>
          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            <LangToggle />
            <Link
              href="/studio"
              className="flex h-8 items-center gap-2 border border-line px-3 text-xs hover:border-line-strong"
              aria-label={t('back')}
            >
              <PanelsTopLeft size={14} />
              <span className="hidden md:inline">{t('back')}</span>
            </Link>
          </div>
        </header>
      )}

      <main data-theater={theater} className="projection-room min-h-0 flex-1">
        <section aria-label={t('title')} className="relative min-h-0 min-w-0 bg-[#050506]">
          <CinemaStage
            player={player}
            stripThumbs={stripThumbs}
            webglFailed={webglFailed}
            onSceneReady={onSceneReady}
            onStripClick={jumpFrame}
            preparing={phase === 'preparing'}
            theater={theater}
            muted={muted}
            onTheater={() => setTheater((v) => !v)}
            onMute={() => {
              engineRef.current?.setMonitorVolume(muted ? 1 : 0)
              setMuted(!muted)
            }}
            onStop={() => void stop()}
            onSeek={seek}
            timeline={engineRef.current?.timelineSnapshot ?? null}
            photos={activeItems}
            codec={codec}
            reducedMotion={!!reducedMotion}
            posterIndex={posterIndex}
            finished={phase === 'done'}
            onPlay={ready ? () => void run(false) : undefined}
          />
          {notice && (
            <button
              role="alert"
              onClick={() => setNotice('')}
              className="absolute inset-x-8 bottom-24 z-30 mx-auto flex w-fit items-center gap-3 border border-line bg-panel px-4 py-3 text-[12px]"
            >
              {t(notice)}
              <X size={14} />
            </button>
          )}
        </section>
        {!theater && (
          <aside className="projection-console flex min-h-0 min-w-0 flex-col border-line bg-page">
            <div className="projection-scroll min-h-0 flex-1 overflow-y-auto">
              <section className="px-5 pt-5 pb-4">
                <div className="rule-heavy flex items-center justify-between pb-3">
                  <h2 className="hud-label flex items-center gap-2">
                    <span className="text-accent">01</span> {sectionLabel(t('reel.label'), 'REEL')}
                  </h2>
                  <span className="text-[11px] tabular-nums text-muted">
                    {t('reel.count', { count: items.length })}
                  </span>
                </div>
                <div className="flex items-center gap-4 py-4">
                  <span className="text-[42px] leading-none font-light tabular-nums tracking-tight">
                    {count}
                    <small className="ml-1.5 text-[15px] text-muted">/ 48</small>
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="mb-2 flex justify-between text-[10px] tracking-[.12em] text-muted">
                      <span>
                        {insufficient
                          ? t('needMore', { count: CINEMA_MIN_PHOTOS - activeItems.length })
                          : 'FRAMES'}
                      </span>
                      <span className="text-accent">MIN 16</span>
                    </div>
                    <div aria-hidden className="flex h-3 gap-[2px]">
                      {Array.from({ length: 48 }, (_, i) => (
                        <i
                          key={i}
                          className={clsx(
                            'flex-1',
                            i === 15 && 'h-[16px]',
                            i < activeItems.length ? 'bg-accent' : i === 15 ? 'bg-muted' : 'bg-line'
                          )}
                        />
                      ))}
                    </div>
                  </div>
                </div>
                {insufficient ? (
                  <div className="grid gap-3">
                    <button
                      disabled={controlsDisabled}
                      onClick={() => void ingest()}
                      className="flex min-h-[68px] items-center gap-3.5 border border-accent bg-accent/10 px-4 text-left text-accent hover:bg-accent/20 disabled:opacity-50"
                    >
                      <Film size={24} strokeWidth={1.25} />
                      <span className="flex flex-col gap-1">
                        <strong className="text-[14px] font-semibold">
                          {loading ? tr('common.loading') : t('roll')}
                        </strong>
                        <small className="text-[11px] tracking-wider text-ink">{t('demoHint')}</small>
                      </span>
                    </button>
                    <TermButton
                      disabled={controlsDisabled}
                      onClick={() => fileInputRef.current?.click()}
                      className="h-10"
                    >
                      <Plus size={15} />
                      {t('empty.pick')}
                    </TermButton>
                    <p className="text-center text-[11px] text-muted">{t('empty.drop')}</p>
                  </div>
                ) : (
                  <>
                    <button
                      className="mb-3 grid w-full grid-cols-5 border-y border-line py-1.5"
                      onClick={() => setPickerOpen(true)}
                      aria-label={t('picker.label')}
                      disabled={controlsDisabled}
                    >
                      {activeItems.slice(0, 5).map((p, i) => (
                        <span
                          key={p.id}
                          className="relative aspect-[.92] min-w-0 overflow-hidden border-r-2 border-page bg-stage"
                        >
                          {p.thumbUrl && (
                            <img alt="" className="size-full object-cover" src={p.thumbUrl} />
                          )}
                          {i === 4 && (
                            <span className="absolute inset-0 grid place-items-center bg-black/60 text-[12px] font-medium text-white">
                              + {activeItems.length - 4}
                            </span>
                          )}
                        </span>
                      ))}
                    </button>
                    <div className="flex gap-2">
                      <TermButton
                        className="h-9 flex-1"
                        onClick={() => setPickerOpen(true)}
                        disabled={controlsDisabled}
                      >
                        <Grid2X2 size={13} />
                        {t('pick')}
                      </TermButton>
                      <TermButton
                        className="size-9 px-0"
                        aria-label={t('empty.pick')}
                        title={t('empty.pick')}
                        onClick={() => fileInputRef.current?.click()}
                        disabled={controlsDisabled}
                      >
                        <Plus size={16} />
                      </TermButton>
                    </div>
                    {selection.status === 'over' && !picked && (
                      <p className="mt-2 text-[11px] text-muted">
                        {t('overLimit', { max: CINEMA_MAX_PHOTOS })}
                      </p>
                    )}
                    {picked && (
                      <button
                        className="mt-2 block text-[10px] text-muted hover:text-ink"
                        disabled={busy}
                        onClick={() => {
                          reset()
                          setPicked(null)
                        }}
                      >
                        {t('reel.reset')}
                      </button>
                    )}
                  </>
                )}
              </section>

              <section className="px-5 pt-2 pb-5">
                <h2 className="hud-label rule-heavy mb-3 flex items-center gap-2 pb-3">
                  <span className="text-accent">02</span>
                  {sectionLabel(t('style'), 'FRAME STYLE')}
                </h2>
                <TermSelect
                  className="h-10 w-full text-[12px]"
                  value={templateId}
                  label={t('style')}
                  disabled={busy}
                  onChange={(v) => {
                    if (v !== templateId) {
                      chooseTemplate(v)
                      setPhase('idle')
                      if (phase === 'done') sceneRef.current?.resetQueue()
                    }
                  }}
                  options={[
                    ...(!builtin ? [{ value: templateId, label: t('custom') }] : []),
                    ...BUILTIN_TEMPLATES.map((b, i) => ({
                      value: b.id,
                      label: '0' + (i + 1) + '  /  ' + tr('templates.' + b.id + '.name')
                    }))
                  ]}
                />
              </section>
              <section className="px-5 pt-2 pb-5">
                <h2 className="hud-label rule-heavy mb-3 flex items-center gap-2 pb-3">
                  <span className="text-accent">03</span>
                  {sectionLabel(t('edit.label'), 'EDIT BAY')}
                </h2>
                <div className="grid gap-2">
                  <TermSelect
                    label={t('edit.pace')}
                    value={edit.pace}
                    disabled={busy}
                    onChange={(value) =>
                      setEdit((current) => ({ ...current, pace: value as CinemaEditProfile['pace'] }))
                    }
                    options={[
                      { value: 'quiet', label: '01  /  ' + t('edit.quiet') },
                      { value: 'standard', label: '02  /  ' + t('edit.standard') },
                      { value: 'pulse', label: '03  /  ' + t('edit.pulse') }
                    ]}
                  />
                  <TermSelect
                    label={t('edit.transition')}
                    value={edit.transition}
                    disabled={busy}
                    onChange={(value) =>
                      setEdit((current) => ({
                        ...current,
                        transition: value as CinemaEditProfile['transition']
                      }))
                    }
                    options={[
                      { value: 'cut', label: 'CUT  /  ' + t('edit.cut') },
                      { value: 'dissolve', label: 'DISSOLVE  /  ' + t('edit.dissolve') },
                      { value: 'flash', label: 'FLASH  /  ' + t('edit.flash') }
                    ]}
                  />
                  <TermSelect
                    label={t('edit.aspect')}
                    value={edit.aspect}
                    disabled={busy}
                    onChange={(value) =>
                      setEdit((current) => ({ ...current, aspect: value as CinemaEditProfile['aspect'] }))
                    }
                    options={[
                      { value: 'wide', label: '16:9  /  ' + t('edit.wide') },
                      { value: 'square', label: '1:1  /  ' + t('edit.square') },
                      { value: 'portrait', label: '9:16  /  ' + t('edit.portrait') }
                    ]}
                  />
                  <button
                    type="button"
                    disabled={busy}
                    aria-pressed={edit.captions}
                    onClick={() => setEdit((current) => ({ ...current, captions: !current.captions }))}
                    className="flex h-9 items-center justify-between border border-line px-2 text-[11px] hover:border-line-strong aria-pressed:border-accent aria-pressed:text-accent"
                  >
                    <span>{t('edit.captions')}</span>
                    <span className="hud-label">{edit.captions ? 'ON' : 'OFF'}</span>
                  </button>
                </div>
                <p className="mt-3 text-[10px] leading-relaxed text-muted">{t('edit.hint')}</p>
              </section>
              <section className="px-5 pt-2 pb-4">
                <h2 className="hud-label rule-heavy mb-1 flex items-center gap-2 pb-3">
                  <span className="text-accent">04</span>
                  {sectionLabel(t('media.label'), 'MEDIA')}
                  <button
                    type="button"
                    className="ml-auto text-[10px] tracking-normal text-muted hover:text-accent"
                    onClick={() => setCreditsOpen(true)}
                  >
                    {t('media.credit')}
                  </button>
                </h2>
                {(['intro', 'music'] as const).map((slot) => {
                  const intro = slot === 'intro'
                  const title = t(intro ? 'media.loadIntro' : 'media.loadMusic')
                  const source = media ? (intro ? media.introUrl : media.musicUrl) : null
                  const subtitle = source?.startsWith('blob:')
                    ? t('media.local')
                    : intro
                      ? source
                        ? t('media.introName')
                        : t('media.introMissing')
                      : media?.activeScore === 'original'
                        ? t(media.musicFallback ? 'media.musicFallback' : 'media.musicOriginal')
                        : t('media.musicMain')
                  const rawScoreOptions: Array<{ value: CinemaScoreChoice; label: string }> = [
                    ...(media?.hasWelcomeHome !== false
                      ? [{ value: 'welcome' as const, label: t('media.scoreWelcome') }]
                      : []),
                    { value: 'original' as const, label: t('media.scoreOriginal') },
                    ...(media?.hasCustomMusic
                      ? [{ value: 'custom' as const, label: t('media.local') }]
                      : [])
                  ]
                  const scoreOptions = rawScoreOptions.map((item, idx) => ({
                    value: item.value,
                    label: String(idx + 1).padStart(2, '0') + '  /  ' + item.label
                  }))
                  return (
                    <div key={slot} className="border-b border-line py-2.5">
                      <div className="flex min-h-[44px] items-center gap-3">
                        {intro ? (
                          <Clapperboard size={16} strokeWidth={1.5} />
                        ) : (
                          <Music4 size={16} strokeWidth={1.5} />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-[12px]">{t('media.' + slot)}</div>
                          <p
                            className="mt-1 truncate text-[10px] tracking-wide text-muted"
                            title={subtitle}
                          >
                            {subtitle}
                          </p>
                        </div>
                        <button
                          className="grid size-7 place-items-center text-muted hover:text-ink"
                          title={title}
                          aria-label={title}
                          disabled={busy}
                          onClick={() => setMediaSlot(slot)}
                        >
                          <Upload size={14} />
                        </button>
                        <TermSwitch
                          aria-label={t('media.' + slot)}
                          checked={mediaToggles[slot] && !!source}
                          onCheckedChange={() => toggleMedia(slot)}
                          disabled={!source || busy}
                        />
                      </div>
                      {!intro && scoreOptions.length > 1 && (
                        <div className="mt-2 pl-7">
                          <TermSelect
                            className="h-8 w-full text-[11px]"
                            value={media?.activeScore ?? cinemaScore}
                            label={t('media.scoreTrack')}
                            disabled={busy || !mediaToggles.music}
                            onChange={(v) => void chooseScore(v as CinemaScoreChoice)}
                            options={scoreOptions}
                          />
                        </div>
                      )}
                    </div>
                  )
                })}
                <p className="mt-3 text-[10px] leading-relaxed text-muted">{t('media.creditNote')}</p>
              </section>
            </div>
            <footer className="grid shrink-0 gap-2 border-t border-line bg-panel px-5 py-4">
              <div className="flex items-center gap-2 pb-1 text-[10px] tabular-nums tracking-wider text-muted">
                <StatusDot state={busy || loading ? 'work' : ready ? 'ok' : 'idle'} />
                {loading ? tr('common.loading') : codec || 'PREVIEW'} / 1920 × 1080
                <span className="ml-auto">30 FPS</span>
              </div>
              {busy ? (
                <>
                  {phase === 'recording' && <p className="text-[11px]">{t('recording')}</p>}
                  <TermButton className="h-11" onClick={() => void stop()}>
                    <Square size={14} className="fill-nikon stroke-nikon" />
                    {t('stop')}
                  </TermButton>
                </>
              ) : (
                <>
                  {result && (
                    <>
                      <div className="border-t border-line pt-2 text-[11px] tracking-wider tabular-nums">
                        {recordingLabel(result)}
                      </div>
                      <div className="flex gap-2">
                        <TermButton className="flex-1 text-accent" onClick={() => setReplay(true)}>
                          <Film size={14} />
                          {t('replay')}
                        </TermButton>
                        <TermButton
                          onClick={() => saveBlob(result.blob, result.name)}
                          title={t('downloadAgain')}
                          aria-label={t('downloadAgain')}
                        >
                          <Download size={14} />
                        </TermButton>
                      </div>
                    </>
                  )}
                  <div className="grid grid-cols-[1fr_1.2fr] gap-2">
                    <TermButton disabled={!ready} className="h-11" onClick={() => void run(false)}>
                      <Play size={14} />
                      {t('preview')}
                    </TermButton>
                    <TermButton
                      variant="solid"
                      className="h-11 font-semibold"
                      disabled={!ready || !codec}
                      onClick={() => void run(true)}
                    >
                      <Disc size={16} className="text-nikon" />
                      {t('record')}
                    </TermButton>
                  </div>
                  {codec === 'WEBM' && <p className="text-[11px] text-muted">{t('formatNote')}</p>}
                </>
              )}
            </footer>
          </aside>
        )}
      </main>
      {dragOver && (
        <div className="pointer-events-none fixed inset-0 z-40 grid place-items-center bg-veil">
          <span className="border border-dashed border-accent bg-panel px-12 py-6 text-sm">
            {t('empty.drop')}
          </span>
        </div>
      )}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,.heic,.heif,.tif,.tiff"
        multiple
        hidden
        onChange={(e) => {
          void ingest(Array.from(e.target.files ?? []))
          e.target.value = ''
        }}
      />
      {replay && result && <Screening result={result} onClose={() => setReplay(false)} />}
      {pickerOpen && (
        <PhotoPicker
          items={items}
          initial={activeItems.map((p) => p.id)}
          custom={!!picked && !sortByTime}
          sortByTime={sortByTime}
          onClose={() => setPickerOpen(false)}
          onConfirm={(ids, byTime) => {
            reset()
            setPicked(ids)
            setSortByTime(byTime)
            setPickerOpen(false)
          }}
        />
      )}

      <RemoteMediaDialog
        key={mediaSlot ?? 'media-closed'}
        open={mediaSlot !== null}
        kind={mediaSlot === 'music' ? 'audio' : 'video'}
        title={mediaSlot === 'music' ? t('media.dialogMusicTitle') : t('media.dialogIntroTitle')}
        titleEn={mediaSlot === 'music' ? t('media.dialogMusicTitleEn') : t('media.dialogIntroTitleEn')}
        onClose={() => setMediaSlot(null)}
        onImported={(blob) =>
          importMediaStrict(
            mediaSlot === 'music' ? CINEMA_MEDIA_KEYS.music : CINEMA_MEDIA_KEYS.intro,
            blob
          )
        }
        localFile={{
          accept: mediaSlot === 'music' ? 'audio/*' : 'video/mp4,video/quicktime',
          label: mediaSlot === 'music' ? t('media.localMusicPick') : t('media.localIntroPick'),
          onPick: (file) =>
            importMediaStrict(
              mediaSlot === 'music' ? CINEMA_MEDIA_KEYS.music : CINEMA_MEDIA_KEYS.intro,
              file
            )
        }}
      />

      {/* 版权说明预览（站内渲染 markdown，取代新开裸链接） */}
      <CreditsDialog open={creditsOpen} onClose={() => setCreditsOpen(false)} />
    </div>
  )
}
