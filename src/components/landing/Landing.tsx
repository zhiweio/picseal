'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { motion, useReducedMotion } from 'motion/react'
import { Maximize, Plus, X } from 'lucide-react'
import { TermDialog } from '@/components/ui/TermDialog'
import { HeroWall } from './HeroWall'
import { Link, useRouter } from '@/i18n/navigation'
import { readPhotoMeta } from '@/core/exif/reader'
import { BUILTIN_TEMPLATES } from '@/core/templates/builtin'
import { getRenderPool } from '@/workers/pool'
import { useSettings } from '@/stores/settings'
import { collectDroppedFiles } from '@/lib/drop'
import { sampleFile, ingest } from '@/lib/samples'
import { sampleIds } from '@/lib/sample-ids'
import { CornerBrackets, StatusDot, TermButton } from '@/components/ui/primitives'
import { LangToggle, ThemeToggle } from '@/components/Toggles'

const specimens = [
  { name: 'Leica', id: sampleIds.lakeside },
  { name: 'Nikon', id: sampleIds.quetzal },
  { name: 'Fujifilm', id: sampleIds.bridge },
  { name: 'Sony', id: sampleIds.fuji }
] as const

export function Landing() {
  const t = useTranslations()
  const router = useRouter()
  const [selected, setSelected] = useState(0)
  const [specimen, setSpecimen] = useState<(typeof specimens)[number]>(specimens[0])
  const template = BUILTIN_TEMPLATES[selected]!
  const [preview, setPreview] = useState<{
    file: File
    url: string
    size: string
    camera: string
    key: string
    inset: string
  } | null>(null)
  const key = template.id + ':' + specimen.id
  const [attempt, retry] = useState(0)
  const [large, setLarge] = useState(false)
  const [opening, setOpening] = useState(false)
  const ready = preview?.key === key
  const metric =
    template.layout === 'corner'
      ? 'INK ' + Math.round(template.corner.sizeRatio * 100) + '%'
      : template.layout === 'center-logo'
        ? 'LOGO ' + Math.round(template.center.logoRatio * 100) + '%'
        : template.canvas.mount === 'blur'
          ? 'FROST'
          : 'BAND ' + Math.round(100 * template.banner.heightRatio) + '%'
  const title = t('templates.' + template.id + '.name')
  const [failed, setFailed] = useState(false)
  const [dropError, setDropError] = useState(false)
  const [drag, setDrag] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const reduced = useReducedMotion()
  const marker = useId()
  const zh = useLocale() === 'zh'
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    setFailed(false)
    void (async () => {
      const file = await sampleFile(specimen.id + '.jpg', signal)
      const meta = await readPhotoMeta(file)
      if (signal.aborted) return
      const result = await getRenderPool().run(
        { kind: 'preview', file, meta, template, maxLongEdge: 1600 },
        signal
      )
      if (signal.aborted) return
      if (!result.ok || result.kind !== 'preview') throw new Error('preview')
      const img = new Image()
      const url = URL.createObjectURL(result.blob)
      img.src = url
      try {
        await img.decode()
      } catch (e) {
        URL.revokeObjectURL(url)
        throw e
      }
      if (signal.aborted) {
        URL.revokeObjectURL(url)
        return
      }
      const { width, height, photoRect: r } = result
      setPreview({
        file,
        url,
        key,
        size: width + ' × ' + height,
        camera: meta.modelPretty ?? meta.model ?? '',
        inset: Math.round(r.w) + ' × ' + Math.round(r.h)
      })
    })().catch(() => {
      if (!signal.aborted) setFailed(true)
    })
    return () => controller.abort()
  }, [specimen, template, key, attempt])
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview.url)
    },
    [preview]
  )
  const open = async (files: File[] | Promise<File[]>, preset?: string) => {
    if (opening) return
    setDropError(false)
    setOpening(true)
    try {
      await ingest(await files)
      if (preset) useSettings.getState().useTemplate(preset)
      router.push('/studio')
    } catch {
      setDropError(true)
      setOpening(false)
    }
  }
  const heading = (n: string, label: string, title: string) => (
    <h2 className="rule-heavy mb-5 flex flex-wrap items-baseline gap-x-4 pb-3 text-[15px] font-semibold tracking-wider">
      <span className="text-xs tabular-nums text-accent">{n} //</span>
      {title}
      {zh && <span className="hud-label">{label}</span>}
    </h2>
  )
  return (
    <main className="min-h-screen">
      <HeroWall />
      <div id="specimens" className="mx-auto max-w-[1260px] space-y-16 px-5 py-14 md:px-12 md:py-20">
        <section>
          {heading('01', 'Output specimens', t('landing.templatesTitle'))}
          <div className="grid gap-6 md:grid-cols-[minmax(226px,27%)_1fr]">
            <div className="grid grid-cols-2 content-start border-t border-line md:grid-cols-1">
              {BUILTIN_TEMPLATES.map((item, i) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={i === selected}
                  onClick={() => setSelected(i)}
                  className="relative isolate flex h-11 items-center gap-3 border-b border-line px-3 text-xs transition-colors hover:bg-surface-hi aria-pressed:text-page md:h-[54px]"
                >
                  {selected === i && (
                    <motion.span
                      layoutId={marker}
                      initial={false}
                      transition={
                        reduced ? { duration: 0 } : { type: 'spring', stiffness: 600, damping: 49 }
                      }
                      className="absolute inset-0 -z-10 bg-ink"
                    />
                  )}
                  <span className="text-[10px] opacity-70">0{i + 1}</span>
                  {t('templates.' + item.id + '.name')}
                  {zh && (
                    <span className="ml-auto hidden text-[9px] tracking-wider opacity-70 lg:block">
                      {t('templates.' + item.id + '.nameEn')}
                    </span>
                  )}
                </button>
              ))}
              <div className="hidden pt-4 md:block">
                <div className="flex items-center gap-2 text-[12px] font-medium tracking-wide">
                  <StatusDot state={failed ? 'fail' : ready ? 'ok' : 'work'} />
                  {ready ? preview.camera : t(failed ? 'common.error' : 'common.loading')}
                </div>
                <div className="hud-label mt-2">{ready && 'PRINT ' + preview.inset + ' PX'}</div>
              </div>
            </div>
            <div>
              <div className="relative grid h-[min(58vw,432px)] place-items-center border border-line bg-stage p-5 md:p-8">
                <CornerBrackets offset={-10} size={10} />
                {failed ? (
                  <div role="alert" className="flex flex-col items-center gap-3 text-xs">
                    {t('common.readError')}
                    <TermButton onClick={() => retry((n) => n + 1)}>{t('landing.retry')}</TermButton>
                  </div>
                ) : preview ? (
                  <button
                    aria-label={t('landing.enlarge')}
                    aria-busy={!ready}
                    disabled={!ready}
                    onClick={() => setLarge(true)}
                    className="group absolute inset-0 cursor-zoom-in p-5 md:p-8"
                  >
                    <img src={preview.url} className="h-full w-full object-contain" alt={title} />
                    <span className="absolute bottom-5 right-5 grid size-8 place-items-center border border-line bg-panel text-muted group-hover:text-accent">
                      {ready ? <Maximize strokeWidth={1.5} size={14} /> : <StatusDot state="work" />}
                    </span>
                  </button>
                ) : (
                  <StatusDot state="work" />
                )}
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex divide-x divide-line border border-line">
                  {specimens.map((item) => (
                    <button
                      key={item.id}
                      aria-pressed={specimen.id === item.id}
                      className="h-8 px-3 text-[11px] uppercase tracking-wider text-muted hover:text-ink aria-pressed:bg-surface-hi aria-pressed:text-accent"
                      onClick={() => setSpecimen(item)}
                    >
                      {item.name}
                    </button>
                  ))}
                </div>
                <TermButton
                  variant="solid"
                  disabled={!ready || opening || failed}
                  onClick={() => ready && void open([preview.file], template.id)}
                >
                  {t('landing.using')}
                </TermButton>
              </div>
              <p className="hud-label mt-3 min-h-[15px]" aria-live="polite">
                {ready &&
                  [
                    preview.size + ' PX',
                    template.layout,
                    template.canvas.mount === 'none' ? null : template.canvas.mount,
                    'TYPE ' + Math.round(100 * template.typography.scale) + '%',
                    metric
                  ]
                    .filter(Boolean)
                    .join(' / ')}
              </p>
              {large && ready && (
                <TermDialog label={title} onClose={() => setLarge(false)} className="w-fit bg-stage p-3">
                  <div className="rule-heavy mb-3 flex items-center justify-between gap-4 pb-2 text-xs">
                    <span>
                      {title} / {preview.camera}
                    </span>
                    <span className="hud-label ml-auto">{preview.size} PX</span>
                    <TermButton aria-label={t('common.close')} onClick={() => setLarge(false)}>
                      <X size={14} />
                    </TermButton>
                  </div>
                  <img
                    src={preview.url}
                    className="max-h-[calc(94dvh-84px)] max-w-[calc(95vw-26px)] object-contain"
                    alt={title}
                  />
                </TermDialog>
              )}
            </div>
          </div>
        </section>
        <section>
          {heading('02', 'Pipeline & architecture', t('landing.architecture'))}
          <div className="grid grid-cols-2 border-l border-t border-line md:grid-cols-4">
            {[
              ['00B', 'UPLOAD', 'localDesc'],
              ['WASM', 'EXIF', 'exifDesc'],
              ['WORKER', 'POOL', 'batchDesc'],
              ['18+', 'BRANDS', 'brandDesc']
            ].map(([value, unit, key]) => (
              <article key={key} className="border-r border-b border-line p-4 lg:p-6">
                <p className="mb-3 flex flex-wrap items-baseline gap-x-2 text-[20px] font-light tracking-wide lg:text-[26px]">
                  {value}
                  <span className="hud-label text-accent">{unit}</span>
                </p>
                <p className="text-xs leading-relaxed text-muted">{t('landing.' + key)}</p>
              </article>
            ))}
          </div>
        </section>
        <section>
          {heading('03', 'Direct ingest', t('landing.ingest'))}
          <button
            className="relative flex w-full flex-col items-center gap-3 border border-line bg-surface/50 px-4 py-14 text-[14px] tracking-wider hover:bg-surface-hi data-[drag=true]:bg-surface-hi"
            disabled={opening}
            data-drag={drag}
            onClick={() => input.current?.click()}
            onDragOver={(e) => {
              e.preventDefault()
              setDrag(true)
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrag(false)
            }}
            onDrop={(e) => {
              e.preventDefault()
              setDrag(false)
              void open(collectDroppedFiles(e.dataTransfer))
            }}
          >
            <CornerBrackets active={drag} offset={-9} />
            <Plus size={24} strokeWidth={1} className="text-accent" />
            {t(opening ? 'common.loading' : 'landing.ingestHint')}
            <span className="hud-label">JPEG / PNG / WEBP / AVIF / HEIC / TIFF</span>
          </button>
          {dropError && <p role="alert">{t('common.readError')}</p>}
          <input
            ref={input}
            type="file"
            hidden
            multiple
            accept="image/*,.heic,.tif,.tiff"
            onChange={(e) => {
              void open(Array.from(e.target.files ?? []))
              e.target.value = ''
            }}
          />
        </section>
      </div>
      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-[1260px] flex-wrap items-center justify-between gap-4 px-5 py-8 md:px-12">
          <div className="flex items-baseline gap-3">
            <span className="text-[13px] font-bold tracking-[3px]">PICSEAL</span>
            <span className="hud-label">PHOTO ARCHIVE TERMINAL</span>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-[11px] text-muted">
            <Link href="/about" className="hover:text-ink">
              {t('nav.about')}
            </Link>
            <a
              href="https://github.com/zhiweio/picseal"
              target="_blank"
              rel="noreferrer"
              className="transition-colors hover:text-ink"
            >
              {t('landing.footerRepo')}
            </a>
            <a
              href="https://github.com/zhiweio/picseal#self-hosting"
              target="_blank"
              rel="noreferrer"
              className="transition-colors hover:text-ink"
            >
              {t('landing.footerDeploy')}
            </a>
            <ThemeToggle />
            <LangToggle />
          </div>
        </div>
      </footer>
    </main>
  )
}
