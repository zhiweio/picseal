'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import {
  Volume2,
  VolumeX,
  Music4,
  Upload,
  ChevronUp,
  ChevronDown,
  Scan,
  Crosshair,
  CalendarDays,
  X
} from 'lucide-react'
import { ThemeToggle, LangToggle } from '@/components/Toggles'
import { Wordmark } from '@/components/ui/Wordmark'
import { StatusDot } from '@/components/ui/primitives'
import { sampleIds } from '@/lib/sample-ids'
import { ingest, sampleFile, loadSampleList } from '@/lib/samples'
import { BlobUrlCache } from '@/lib/preview-cache'
import { useSettings } from '@/stores/settings'
import { Link, useRouter } from '@/i18n/navigation'
import { NikonZMark } from '@/components/ui/NikonZMark'
import { Tooltip } from '@/components/ui/Tooltip'
import type { ArchiveWallScene, WallProof } from '@/three/wall/scene'
import { SurfaceTransition } from '@/three/wall/surface-transition'
import { DocumentDecryption } from '@/three/wall/document-decryption'
import { BeatEngine, clearUserTrack, loadUserTrack, saveUserTrack } from '@/three/audio/beat'
import { RemoteMediaDialog } from '@/components/ui/RemoteMediaDialog'
import { usePreferences } from '@/stores/preferences'
import { readPhotoMeta, formatShutter, formatDate, formatParams } from '@/core/exif/reader'
import { BUILTIN_TEMPLATES } from '@/core/templates/builtin'
import { matchBrand } from '@/core/brands'
import { sortByCaptureTime } from '@/core/order'
import { mediaUrl } from '@/core/media-url'
import { ArchiveEntry } from '@/components/landing/ArchiveEntry'
import { ArchiveIntakeModal } from '@/components/landing/ArchiveIntakeModal'
import { getRenderPool } from '@/workers/pool'
import type { PhotoMeta } from '@/core/types'
import { PORTFOLIO_WALL_CAP } from '@/lib/portfolio'
import { usePortfolio, type PortfolioItem } from '@/stores/portfolio'

/** 墙面格位上限（9 lanes × 48 rows） */
const WALL_CAPACITY = 432

/** 详情卡等待元数据的上限：超时后允许占位内容上屏（弱网/解析失败兜底） */
const PANEL_META_GRACE_MS = 450

interface SampleEntry {
  id: string
  file: string
}

/** 墙面显示项：样片走 URL，作品集走缩略图 blob URL（file 仅会话内存在） */
interface WallItem {
  id: string
  name: string
  url: string
  file?: File
  meta?: PhotoMeta
  kind: 'sample' | 'portfolio'
}

export function HeroWall() {
  const t = useTranslations()
  const zh = useLocale() === 'zh'
  const [Scene, setScene] = useState<typeof ArchiveWallScene>()
  useEffect(() => {
    let cancelled = false
    void import('@/three/wall/scene')
      .then(({ ArchiveWallScene }) => {
        if (!cancelled) setScene(() => ArchiveWallScene)
      })
      .catch(() => {
        if (!cancelled) setWebglFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [])
  const router = useRouter()
  const [sealed, setSealed] = useState(false)
  const [unavailable, setUnavailable] = useState<Set<number>>(new Set())
  const [rack, setRack] = useState({ lane: 4, row: 24 })
  const [online, setOnline] = useState(false)
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState(false)
  const send = async (entry: WallItem) => {
    setSending(true)
    setSendError(false)
    try {
      const file = entry.kind === 'sample' ? await sampleFile(entry.name) : entry.file
      if (!file) throw new Error('Original unavailable')
      await ingest([file])
      useSettings.getState().useTemplate('banner')
      router.push('/studio')
    } catch {
      setSending(false)
      setSendError(true)
    }
  }
  const containerRef = useRef<HTMLDivElement>(null)
  const calloutRef = useRef<HTMLDivElement>(null)
  const transitionRef = useRef<SurfaceTransition | null>(null)
  const docDecryptRef = useRef<DocumentDecryption | null>(null)
  const sceneRef = useRef<ArchiveWallScene | null>(null)
  const engineRef = useRef<BeatEngine | null>(null)

  const [sampleList, setSampleList] = useState<SampleEntry[]>([])
  /** 档案征集弹窗开关（个人档案馆入口） */
  const [archiveOpen, setArchiveOpen] = useState(false)
  /** 入馆版本号：>0 表示档案墙以用户作品为源（store 内保证满门槛才会递增） */
  const portfolioCommitted = usePortfolio((s) => s.committedVersion)
  const [metaMap, setMetaMap] = useState<Map<string, PhotoMeta>>(new Map())
  const [selected, setSelected] = useState<number | null>(null)
  /** 悬停卡（桌面端提前预取详情卡元数据，让面板打开即完整） */
  const [hovered, setHovered] = useState<number | null>(null)
  /** 自选中起是否已过元数据宽限期（定时器只随 selected 重启，metaMap 高频更新不打断） */
  const [metaGraceElapsed, setMetaGraceElapsed] = useState(false)
  /** 详情卡已放行上屏；一旦打开保持到退出检视（快切不回退成空面板） */
  const [panelOpen, setPanelOpen] = useState(false)
  const [browsed, setBrowsed] = useState(0)
  const [musicOn, setMusicOn] = useState(false)
  const [hasUserTrack, setHasUserTrack] = useState(false)
  const [bgmOpen, setBgmOpen] = useState(false)
  const [webglFailed, setWebglFailed] = useState(false)

  // The atlas retains the small prints. Only keep a few full-resolution proofs for backtracking.
  const [sealUrls] = useState(
    () => new BlobUrlCache<WallProof>({ max: 10, getUrl: (proof) => proof.url })
  )
  /** 当前检视会话是否已盖章（玻璃揭示完成时置位） */
  const sealedRef = useRef(false)
  const selectedRef = useRef<number | null>(null)
  /** 最近一次元数据就绪的检视内容（快切时暂留上屏，防占位闪跳） */
  const lastReadyRef = useRef<{ index: number; entry: WallItem; meta: PhotoMeta } | null>(null)

  /* ── 样片清单（仅 manifest，秒级） ── */
  useEffect(() => {
    const controller = new AbortController()
    void loadSampleList(controller.signal)
      .then((list) => {
        if (controller.signal.aborted) return
        const samples = list.slice(0, WALL_CAPACITY)
        // Centre the Mount Fuji reflection on the initial wall.
        const start = samples.findIndex((item) => item.id === sampleIds.fuji)
        const offset = (Math.max(0, start) - (220 % samples.length) + samples.length) % samples.length
        setSampleList([...samples.slice(offset), ...samples.slice(0, offset)])
      })
      .catch(() => {})
    return () => controller.abort()
  }, [])

  /* ── 档案馆恢复：IndexedDB 缩略图（与样片清单并行；已入馆则晚到后重建墙面） ── */
  useEffect(() => {
    void usePortfolio.getState().hydrate()
    let cancelled = false
    void loadUserTrack()
      .then((track) => {
        if (!cancelled && track) setHasUserTrack(true)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  const openArchive = useCallback(() => setArchiveOpen(true), [])
  const closeArchive = useCallback(() => setArchiveOpen(false), [])

  /* ── 盖章：玻璃揭示完成后把印刷面替换为水印横幅成品 ── */
  const trySeal = useCallback((): void => {
    if (sealedRef.current) return
    const index = selectedRef.current
    if (index === null) return
    const url = sealUrls.get(String(index))?.url
    if (!url) return
    sealedRef.current = true
    sceneRef.current?.presentSeal(index, url)
  }, [sealUrls])

  /* ── 已入馆判定与墙面显示清单：入馆后取作品集缩略图，否则样片。
     档案墙按 EXIF 拍摄时间正序陈列（无时间者按收录序沉底）；入馆提交等
     元数据流水线清零才落版本号，排序时 meta 已就绪。
     依赖刻意收窄：录入中的 items 变化不重建，重新入馆（版本号递增）才生效 ── */
  const admitted = portfolioCommitted > 0
  const wallItems: WallItem[] = useMemo(() => {
    if (admitted) {
      return sortByCaptureTime(usePortfolio.getState().items)
        .slice(0, PORTFOLIO_WALL_CAP)
        .filter((i): i is PortfolioItem & { thumbUrl: string } => Boolean(i.thumbUrl))
        .map((i) => ({
          id: i.id,
          name: i.name,
          url: i.thumbUrl,
          file: i.file,
          meta: i.meta,
          kind: 'portfolio'
        }))
    }
    return sampleList.map((e) => ({
      id: e.id,
      name: e.file,
      url: mediaUrl(`/samples/${e.file}`),
      kind: 'sample'
    }))
  }, [admitted, portfolioCommitted, sampleList]) // eslint-disable-line react-hooks/exhaustive-deps
  const hasWall = wallItems.length > 0

  /* ── 详情卡过渡 + 文字墨条：mount 一次，不随墙面换源重建 ── */
  useEffect(() => {
    transitionRef.current = new SurfaceTransition(calloutRef.current, {
      enterMs: 360,
      exitMs: 240,
      direction: 'right'
    })
    transitionRef.current.hide()
    docDecryptRef.current = new DocumentDecryption()
    return () => {
      docDecryptRef.current?.dispose()
      docDecryptRef.current = null
      engineRef.current?.destroy()
      engineRef.current = null
      transitionRef.current = null
    }
  }, [])

  /* ── 场景构建（换源重建：样片 ↔ 用户作品，入场揭示随重建重放） ── */
  useEffect(() => {
    const container = containerRef.current
    if (!container || !hasWall || !Scene) return
    // 旧场景先退场：撤销未消费的盖章成品、释放 WebGL 资源
    setSelected(null)
    selectedRef.current = null
    sealedRef.current = false
    setPanelOpen(false)
    setOnline(false)
    setUnavailable(new Set())
    lastReadyRef.current = null
    setMetaMap(new Map())

    const scene = new Scene({
      container,
      items: wallItems.map((w) => ({ id: w.id, url: w.url })),
      getProof: admitted ? (index) => sealUrls.get(String(index)) : undefined,
      reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      theme: (document.documentElement.dataset.theme as 'night' | 'day') ?? 'night',
      quality:
        window.innerWidth < 900 || window.innerWidth * window.devicePixelRatio > 3200
          ? 'performance'
          : 'high',
      onSelect: (index) => {
        setSealed(false)
        setSendError(false)
        setSelected(index)
        selectedRef.current = index
        if (index !== null) sealedRef.current = false
      },
      onSelection: (index, lane, row) => {
        setOnline(true)
        setRack({ lane, row })
        setBrowsed(index)
      },
      onUnavailable: () => {
        setWebglFailed(true)
        setOnline(false)
      },
      onSealError: (index) => setUnavailable((prev) => new Set(prev).add(index)),
      onSealed: (index) => {
        if (index === selectedRef.current) setSealed(true)
      },
      onHover: (index) => setHovered(index),
      onClear: trySeal
    })
    // WebGL 上下文创建失败（无 GPU/被禁用）时优雅降级为静态 hero，不炸整页
    if (!scene.usable) {
      scene.dispose()
      setWebglFailed(true)
      return
    }
    setWebglFailed(false)
    sceneRef.current = scene

    return () => {
      scene.dispose()
      sealUrls.clear()
      if (sceneRef.current === scene) sceneRef.current = null
    }
  }, [wallItems, hasWall, trySeal, Scene, sealUrls, admitted])

  /* ── 元数据宽限：自选中起计时，只随 selected 重启（水印循环的高频 metaMap
     更新不得清掉重排定时器，否则慢加载卡的面板永远等不到放行）；
     退出检视同步清零，避免下次打开吃到上一次的残留宽限 ── */
  useEffect(() => {
    if (selected === null) {
      setMetaGraceElapsed(false)
      return
    }
    setMetaGraceElapsed(false)
    const id = window.setTimeout(() => setMetaGraceElapsed(true), PANEL_META_GRACE_MS)
    return () => window.clearTimeout(id)
  }, [selected])

  /* ── 面板闸：元数据就绪或宽限过后才放行上屏（占位文本不再先跳出来）；
     打开后保持到退出检视，检视间快切不回退成空面板 ── */
  useEffect(() => {
    if (selected === null) {
      setPanelOpen(false)
      return
    }
    if (panelOpen) return
    const item = wallItems[selected]
    if (!item) return
    if (metaMap.has(item.id) || metaGraceElapsed) setPanelOpen(true)
  }, [selected, wallItems, metaMap, metaGraceElapsed, panelOpen])

  /* ── 面板入场/退场跟随闸：show 推迟到内容完整时，空面板不再滑入 ── */
  useEffect(() => {
    if (selected === null) transitionRef.current?.hide()
    else if (panelOpen) transitionRef.current?.show()
  }, [selected, panelOpen])

  /* ── 详情卡文字：面板入场即快速擦除墨条（不等玻璃揭示，文字几乎立即可读） ── */
  useEffect(() => {
    if (
      selected === null ||
      !panelOpen ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      docDecryptRef.current?.reset(null)
      return
    }
    const id = window.setTimeout(() => {
      docDecryptRef.current?.reset(calloutRef.current)
      docDecryptRef.current?.begin()
    }, 40)
    return () => window.clearTimeout(id)
  }, [selected, panelOpen])

  // The live selection can jump ahead of background renders. Share the job per frame
  // so repeated pointer movement never fills the worker queue with the same original.
  const requestPrint = useRef<(index: number) => void>(() => {})
  useEffect(() => {
    const scene = sceneRef.current
    if (!scene || !hasWall || !online) return
    const controller = new AbortController()
    const { signal } = controller
    const jobs = new Set<number>()
    const pool = getRenderPool()
    const render = async (index: number) => {
      const item = wallItems[index]
      if (!item || signal.aborted) return
      try {
        const file = item.kind === 'sample' ? await sampleFile(item.name, signal) : item.file
        const meta = item.meta ?? (file ? await readPhotoMeta(file) : undefined)
        if (signal.aborted) return
        if (meta) setMetaMap((previous) => new Map(previous).set(item.id, meta))
        if (!file || !meta) return
        const result = await pool.run(
          {
            kind: 'preview',
            file,
            meta,
            template: BUILTIN_TEMPLATES[0]!,
            maxLongEdge: 1440
          },
          signal
        )
        if (signal.aborted) return
        if (!result.ok || result.kind !== 'preview') throw new Error('Print unavailable')
        const url = URL.createObjectURL(result.blob)
        sealUrls.set(String(index), { url, photoRect: result.photoRect })
        setUnavailable((previous) => {
          if (!previous.has(index)) return previous
          const next = new Set(previous)
          next.delete(index)
          return next
        })
        scene.upgradeItem(index, url)
      } catch {
        if (!signal.aborted) setUnavailable((prev) => new Set(prev).add(index))
      }
    }
    requestPrint.current = (index: number) => {
      if (jobs.has(index) || sealUrls.get(String(index))) return
      jobs.add(index)
      void render(index).finally(() => jobs.delete(index))
    }
    return () => {
      controller.abort()
      requestPrint.current = () => {}
    }
  }, [hasWall, wallItems, online, sealUrls])

  useEffect(() => {
    if (hasWall && online) requestPrint.current(selected ?? browsed)
  }, [selected, browsed, hasWall, wallItems, online])
  useEffect(() => {
    if (hovered === null) return
    const id = window.setTimeout(() => requestPrint.current(hovered), 120)
    return () => window.clearTimeout(id)
  }, [hovered])

  /* ── 主题联动：昼夜切换时同步墙面氛围 ── */
  useEffect(() => {
    const el = document.documentElement
    const apply = () => {
      const theme = (el.dataset.theme as 'night' | 'day') ?? 'night'
      sceneRef.current?.setTheme(theme, true)
    }
    const observer = new MutationObserver(apply)
    observer.observe(el, { attributes: true, attributeFilter: ['data-theme'] })
    return () => observer.disconnect()
  }, [])

  /* ── 背景音乐 + 节拍律动 ── */
  const startMusic = useCallback(async (): Promise<boolean> => {
    if (!engineRef.current) {
      const engine = new BeatEngine({
        onBeat: (strength) => sceneRef.current?.beatPulse(strength),
        onLevel: (level) => sceneRef.current?.setMusicLevel(level)
      })
      engineRef.current = engine
      // 用户自备音源优先
      const userTrack = await loadUserTrack().catch(() => null)
      if (engineRef.current !== engine) return false
      if (userTrack) {
        await engine.setTrack(userTrack)
        setHasUserTrack(true)
      }
    }
    try {
      const playing = await engineRef.current.toggle()
      setMusicOn(playing)
      usePreferences.getState().setMusicPref(playing)
      return playing
    } catch {
      return false
    }
  }, [])

  // 默认开启：首个手势（滚轮/点击/按键）自动起播（浏览器自动播放策略）
  useEffect(() => {
    let armed = true
    if (!usePreferences.getState().musicPref) {
      setMusicOn(false)
      return
    }
    const gesture = (event: Event): void => {
      if (!armed) return
      armed = false
      if (!(event.target as HTMLElement)?.closest?.('[data-audio]')) void startMusic()
      window.removeEventListener('pointerdown', gesture)
      window.removeEventListener('wheel', gesture)
      window.removeEventListener('keydown', gesture)
    }
    window.addEventListener('pointerdown', gesture, { once: true })
    window.addEventListener('wheel', gesture, { once: true, passive: true })
    window.addEventListener('keydown', gesture, { once: true })
    return () => {
      armed = false
      window.removeEventListener('pointerdown', gesture)
      window.removeEventListener('wheel', gesture)
      window.removeEventListener('keydown', gesture)
    }
  }, [startMusic])

  /** 本地文件 / 网络链接共用：落盘 IndexedDB + 立即接管播放；落盘失败上抛给弹窗内联提示 */
  const applyUserTrack = async (blob: Blob): Promise<void> => {
    await saveUserTrack(blob).catch(() => {
      throw new Error(t('mediaUrl.error.saveFailed'))
    })
    setHasUserTrack(true)
    if (engineRef.current) {
      await engineRef.current.setTrack(blob)
      if (!engineRef.current.playing) await startMusic()
    } else await startMusic()
  }

  const resetDefaultTrack = async (): Promise<void> => {
    await clearUserTrack().catch(() => undefined)
    setHasUserTrack(false)
    await engineRef.current?.resetTrack()
  }

  const selectedItem = selected !== null ? wallItems[selected] : undefined
  const selectedMeta = selectedItem ? metaMap.get(selectedItem.id) : undefined

  /* ── 检视间快切保持：新卡元数据未到（且未过宽限）时沿用上一张就绪内容，
     避免占位文本闪现与高度跳变；元数据到达后随墨条重扫一次性换新 ── */
  useEffect(() => {
    if (selected === null) {
      lastReadyRef.current = null
      return
    }
    if (selectedItem && selectedMeta)
      lastReadyRef.current = { index: selected, entry: selectedItem, meta: selectedMeta }
  }, [selected, selectedItem, selectedMeta])

  const holdReady = selectedItem && !selectedMeta && !metaGraceElapsed ? lastReadyRef.current : null
  const shownEntry = (selectedMeta ? selectedItem : holdReady?.entry) ?? selectedItem
  const shownMeta = selectedMeta ?? holdReady?.meta
  const shownIndex = selectedMeta ? selected : (holdReady?.index ?? selected)
  const noPrint = shownIndex !== null && unavailable.has(shownIndex)
  const brand = shownMeta ? matchBrand(shownMeta.make, shownMeta.model) : undefined
  const activeEntry = wallItems[browsed]
  const liveMeta = activeEntry ? metaMap.get(activeEntry.id) : undefined
  const liveMake = liveMeta && (matchBrand(liveMeta.make, liveMeta.model)?.name || liveMeta.make)
  const cameraName = (liveMeta?.modelPretty || liveMeta?.model || '').toUpperCase()
  const cameraLabel = [
    liveMake && !cameraName.includes(liveMake.toUpperCase()) ? liveMake.toUpperCase() : '',
    cameraName
  ]
    .filter(Boolean)
    .join(' ')
  const ordinal = String(rack.row * 9 + rack.lane + 1).padStart(3, '0')
  const fileLabel = shownMeta?.lens || shownEntry?.name
  const frameTitle = shownMeta?.modelPretty || shownMeta?.model || shownEntry?.name

  return (
    <div
      ref={containerRef}
      data-inspection={selected !== null}
      className="archive-hero relative isolate h-[100svh] min-h-[490px] w-full overflow-hidden border-b border-line"
    >
      {/* 3D 画布由场景插入此处（data-layout 由场景按视口三态维护） */}
      {webglFailed && (
        <div className="absolute inset-0 z-10 grid place-content-center justify-items-center gap-5 bg-page px-6">
          {wallItems[0] && (
            <img
              src={wallItems[0].url}
              alt={t('landing.sample')}
              className="max-h-[45svh] max-w-[75vw] object-contain"
            />
          )}
          <p className="max-w-sm text-center text-xs text-muted">{t('landing.fallback')}</p>
          <a href="#specimens" className="border border-line px-4 py-2 text-xs">
            {t('landing.browse')}
          </a>
        </div>
      )}

      <div aria-hidden className="hood-fade pointer-events-none absolute inset-0 z-10" />
      {selected === null && online && (
        <div className="row-rail boot-hud absolute top-1/2 right-8 z-20 hidden -translate-y-1/2 flex-col items-center gap-2 md:flex">
          <button
            aria-label={t('landing.prevRow')}
            disabled={rack.row === 0}
            onClick={() => sceneRef.current?.navigate('row', -1)}
          >
            <ChevronUp size={13} />
          </button>
          <div
            className="my-1 flex h-[min(34svh,360px)] w-5 flex-col items-end justify-between"
            aria-hidden
          >
            {Array.from({ length: 48 }, (_, i) => (
              <i
                key={i}
                className={
                  i === rack.row
                    ? 'relative h-0.5 w-5 bg-accent'
                    : i % 6 === 0
                      ? 'h-px w-3 bg-ink/80'
                      : 'h-px w-1.5 bg-ink/40'
                }
              >
                {i === rack.row && (
                  <span className="absolute top-1/2 right-[calc(100%+8px)] -translate-y-1/2 text-[11px] font-semibold not-italic tracking-widest text-accent">
                    R{String(i + 1).padStart(2, '0')}
                  </span>
                )}
              </i>
            ))}
          </div>
          <button
            aria-label={t('landing.nextRow')}
            disabled={rack.row === 47}
            onClick={() => sceneRef.current?.navigate('row', 1)}
          >
            <ChevronDown size={13} />
          </button>
        </div>
      )}
      {/* 品牌角标 */}
      <div className="boot-hud pointer-events-none absolute left-4 top-5 z-20 sm:left-8 sm:top-8">
        <h1 className="leading-none">
          <Wordmark className="text-[18px] sm:text-[24px]" />
        </h1>
        <p className="hud-label mt-3 text-ink">
          {t('brand.tagline')}
          {zh && <span className="hidden sm:inline"> / {t('brand.taglineEn')}</span>}
        </p>
        <p className="mt-2 flex items-center gap-2 text-[9px] tracking-[1px] sm:text-[10px] sm:tracking-[1.6px]">
          <StatusDot state={online ? 'ok' : webglFailed ? 'fail' : 'work'} />
          {online ? 'ONLINE' : webglFailed ? '2D' : 'INIT'} // LOCAL ENGINE
        </p>
      </div>
      {selected === null && online && activeEntry && (
        <section className="rack-caption boot-hud absolute z-20" aria-label={t('landing.sample')}>
          <div className="rack-caption-title">
            <div className="flex items-center gap-3">
              <span className="h-[2px] w-7 bg-accent" />
              <span className="text-[10px] font-semibold tracking-[.21em] text-accent">
                {admitted ? 'MY ARCHIVE' : 'SAMPLE ROLL'} / {ordinal}
              </span>
            </div>
            <h2 className="rack-camera" key={activeEntry.id} data-long={cameraLabel.length > 15}>
              {cameraLabel || t('brand.taglineEn')}
            </h2>
            <p className="rack-params" key={'reading' + browsed}>
              {liveMeta && formatParams(liveMeta)
                ? formatParams(liveMeta)
                    .split(' ')
                    .map((part) => <span key={part}>{part}</span>)
                : activeEntry.name}
            </p>
          </div>
          <button
            type="button"
            onClick={() => sceneRef.current?.setMode('detail')}
            className="rack-inspect"
          >
            <Scan size={17} strokeWidth={1.5} />
            {t('landing.stamp')}
            {zh && (
              <span className="text-[10px] font-normal tracking-[.15em] text-muted">/ INSPECT</span>
            )}
          </button>
        </section>
      )}
      <div className="wall-controls boot-hud absolute right-4 top-4 z-20 flex items-center gap-1.5 sm:right-8 sm:top-8">
        <ThemeToggle />
        <LangToggle />
        {/* 个人档案馆入口：作品集批量上传，满门槛入馆换墙（镜像放映室入口形态，accent 暖金） */}
        <ArchiveEntry onOpen={openArchive} />
        {/* 放映室入口：尼康 Z 红标，悬浮 tooltip + 红晕 */}
        <Tooltip label={t('cinema.entryHint')} side="bottom">
          <Link
            aria-label={t('cinema.title')}
            href="/cinema"
            title={t('cinema.entryHint')}
            className="group flex h-9 items-center gap-1.5 border border-nikon/50 bg-panel/80 px-2.5 text-[11px] tracking-[1px] text-ink transition-all hover:border-nikon"
          >
            <NikonZMark className="text-[13px] transition-transform duration-300 group-hover:rotate-[8deg] group-hover:scale-110" />
            <span className="hidden text-ink transition-colors group-hover:text-nikon sm:inline">
              {t('cinema.title')}
            </span>
          </Link>
        </Tooltip>
        <button
          type="button"
          data-audio
          aria-pressed={musicOn}
          aria-label="BGM"
          onClick={() => void startMusic()}
          className="flex h-9 items-center gap-1.5 border border-line bg-panel/80 px-2.5 text-[10px] tracking-[1px] text-muted transition-colors hover:border-ink hover:text-ink"
          title={t(hasUserTrack ? 'landing.bgm.sourceUser' : 'landing.bgm.sourceDefault')}
        >
          {musicOn ? <Volume2 size={12} className="text-accent" /> : <VolumeX size={12} />}
          <span className="hidden text-[10px] text-ink lg:inline">BGM</span>
          <span className="spectrum" data-live={musicOn}>
            <i />
            <i />
            <i />
            <i />
          </span>
        </button>
        {/* 更换音源：合并弹窗（本地文件 / https 网络直链，校验失败内联提示） */}
        <button
          type="button"
          onClick={() => setBgmOpen(true)}
          className="flex h-9 items-center gap-1.5 border border-line bg-panel/80 px-2.5 text-[10px] tracking-[1px] text-muted transition-colors hover:border-ink hover:text-ink"
          aria-label={t('landing.bgm.title')}
          title={t('landing.bgm.buttonHint')}
        >
          <Music4 size={12} />
          <Upload className="hidden sm:block" size={10} />
        </button>
      </div>

      {/* 详情档案卡：桌面右侧竖排，竖屏/紧凑为底部面板（跟随 data-layout）。
          面板闸放行（panelOpen）才上屏：元数据未到时面板整体延后，而非占位先跳 */}
      <div className="wall-detail-anchor pointer-events-none z-20">
        <div ref={calloutRef} className="pointer-events-auto" style={{ visibility: 'hidden' }}>
          {shownEntry && panelOpen ? (
            <div
              className="detail-panel relative border border-line-strong bg-panel p-4 sm:p-6"
              role="region"
              aria-label={t('landing.dossier')}
            >
              <div className="dossier-title mb-5 flex items-center gap-2.5">
                <Crosshair size={15} strokeWidth={1.5} className="text-accent" />
                <span className="hud-label text-ink">
                  {zh ? t('landing.dossier') + ' / ' : ''}SPECIMEN DOSSIER
                </span>
                <button
                  className="ml-auto grid size-7 place-items-center border border-line text-muted hover:text-ink"
                  onClick={() => sceneRef.current?.exitDetail()}
                  aria-label={t('common.close')}
                >
                  <X size={14} />
                </button>
              </div>
              <div className="rule-heavy flex items-center justify-between pb-3">
                <span className="hud-label">
                  FRAME {ordinal} / {brand?.name ?? shownMeta?.make ?? 'RAW'}
                </span>
                <span role="status" className="flex items-center gap-1.5 text-[10px] tracking-[1.5px]">
                  <StatusDot
                    state={
                      noPrint ? 'fail' : sealed ? 'ok' : admitted && !shownEntry.file ? 'idle' : 'work'
                    }
                  />
                  {noPrint
                    ? 'ORIGINAL'
                    : sealed
                      ? 'SEALED'
                      : admitted && !shownEntry.file
                        ? 'PROXY'
                        : 'DECRYPTING'}
                </span>
              </div>
              <h2 data-doc className="mt-5 break-words text-[26px] font-semibold tracking-tight">
                {frameTitle}
              </h2>
              {fileLabel !== frameTitle && (
                <p data-doc className="mt-1 truncate text-xs text-muted" title={fileLabel}>
                  {fileLabel}
                </p>
              )}
              <dl className="my-5 grid grid-cols-2 border-l border-t border-line">
                {[
                  ['FOCAL', shownMeta?.focalLength ? shownMeta.focalLength + ' mm' : null],
                  ['APERTURE', shownMeta?.fNumber ? 'f/' + shownMeta.fNumber : null],
                  ['SHUTTER', shownMeta?.exposureTime ? formatShutter(shownMeta.exposureTime) : null],
                  ['ISO', shownMeta?.iso]
                ].map(([label, value]) => (
                  <div key={label} className="border-b border-r border-line px-3 py-2">
                    <dt className="hud-label">{label}</dt>
                    <dd data-doc className="text-[16px] tabular-nums">
                      {value ?? '–'}
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="hud-label flex items-center gap-2">
                {shownMeta?.dateTimeOriginal && (
                  <>
                    <CalendarDays size={13} />
                    {formatDate(shownMeta.dateTimeOriginal)}
                  </>
                )}
                {!!shownMeta?.width && !!shownMeta.height && (
                  <span className="ml-auto">
                    {shownMeta.width} × {shownMeta.height}
                  </span>
                )}
              </p>
              {noPrint && <p className="mt-2 text-xs text-muted">{t('landing.noSeal')}</p>}
              {admitted && !shownEntry.file && (
                <p className="mt-2 text-xs text-muted">{t('landing.noOriginal')}</p>
              )}
              {sendError && <span role="alert">{t('common.readError')}</span>}
              <div className="mt-4 flex gap-2">
                <button
                  disabled={sending || (admitted && !shownEntry.file) || shownIndex !== selected}
                  className="h-11 flex-1 bg-ink text-xs font-semibold tracking-wider text-page disabled:opacity-50"
                  onClick={() => void send(shownEntry)}
                >
                  {sending ? t('common.loading') : t('landing.send')}
                </button>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      {selected === null && (
        <div className="wall-dock boot-hud absolute inset-x-4 bottom-[max(20px,env(safe-area-inset-bottom))] z-20 grid grid-cols-2 items-end gap-5 sm:inset-x-8 sm:bottom-8 md:grid-cols-[1fr_auto_1fr]">
          <button
            type="button"
            aria-label={t('landing.inspect')}
            onClick={() => sceneRef.current?.setMode('detail')}
            disabled={!online}
            className="rack-telemetry flex flex-col items-start gap-1.5 tabular-nums enabled:hover:text-accent"
          >
            <span className="hud-label">
              RACK [ L{String(rack.lane + 1).padStart(2, '0')} / R{String(rack.row + 1).padStart(2, '0')}{' '}
              ]
            </span>
            <strong className="text-[13px] tracking-[2px]">
              FRAME {ordinal} <span className="text-muted">/ 432</span>
            </strong>
          </button>
          <div className="col-span-2 row-start-1 text-center md:col-span-1 md:col-start-2">
            <nav className="rack-selector flex justify-center" aria-label="Rack">
              {Array.from({ length: 9 }, (_, i) => (
                <button
                  key={i}
                  disabled={!online}
                  aria-pressed={i === rack.lane}
                  aria-label={t('landing.rail', { n: i + 1 })}
                  onClick={() => sceneRef.current?.focusLane(i)}
                  className="group flex h-10 w-8 sm:w-10 flex-col items-center justify-end gap-1 pb-1 text-[9px] tabular-nums text-muted hover:text-ink aria-pressed:text-accent"
                >
                  <span className="h-2 w-px bg-current transition-all group-aria-pressed:h-4 group-aria-pressed:w-[3px]" />
                  0{i + 1}
                </button>
              ))}
            </nav>
            <span className="hidden text-[11px] tracking-[1px] text-muted sm:inline">
              {t('landing.browsableHint')}
            </span>
            <span className="text-[11px] tracking-[1px] text-muted sm:hidden">
              {t('landing.touchHint')}
            </span>
          </div>
          <div className="flex items-center justify-end gap-5">
            <a className="hud-label hidden hover:text-ink min-[1110px]:block" href="#specimens">
              01 / {t('landing.browse')}
            </a>
            <Link
              href="/studio"
              className="rack-studio flex h-12 shrink-0 items-center gap-4 bg-ink px-4 sm:px-5 text-[13px] font-semibold tracking-wider text-page hover:bg-accent"
            >
              {t('landing.entry')}
              <span
                className="hidden border-l border-page/30 pl-4 text-[10px] tracking-[1.5px] xl:inline"
                lang="en"
              >
                OPEN STUDIO
              </span>
            </Link>
          </div>
        </div>
      )}

      {/* 档案征集弹窗：作品集批量上传（文件夹 / 多选 / 拖拽），满 120 张入馆换墙 */}
      <ArchiveIntakeModal open={archiveOpen} onClose={closeArchive} />

      {/* 更换背景音乐弹窗：本地文件 + https 网络音源（校验失败在弹窗内联提示） */}
      <RemoteMediaDialog
        key={bgmOpen ? 'bgm-open' : 'bgm-closed'}
        open={bgmOpen}
        kind="audio"
        title={t('landing.bgm.title')}
        titleEn={t('landing.bgm.titleEn')}
        onClose={() => setBgmOpen(false)}
        onImported={applyUserTrack}
        localFile={{
          accept: 'audio/*',
          label: t('landing.bgm.localPick'),
          onPick: (file) => applyUserTrack(file)
        }}
        resetDefault={
          hasUserTrack
            ? {
                label: t('landing.bgm.resetDefault'),
                onReset: resetDefaultTrack
              }
            : undefined
        }
      />
    </div>
  )
}
