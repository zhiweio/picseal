'use client'

import { useEffect, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { FolderOpen, ImagePlus, FileArchive, ScanLine, LockKeyhole, Plus } from 'lucide-react'
import { addRoll, negatives } from '@/lib/samples'
import { mediaUrl } from '@/core/media-url'
import { CornerBrackets, StatusDot, TermButton } from '@/components/ui/primitives'

/** Registration marks share the orthographic camera coordinates in build_studio_optic.py. */
function OpticalPlate() {
  return (
    <span className="optical-plate block" aria-hidden>
      <svg
        viewBox="0 0 864 648"
        className="absolute inset-0 size-full fill-none stroke-current text-muted"
      >
        <g opacity=".28">
          <circle cx="432" cy="324" r="273" />
          <circle cx="432" cy="324" r="225" strokeDasharray="2 7" />
          <circle cx="432" cy="324" r="293" opacity=".5" />
          <path d="M0 324H864 M432 0V648 M0 150L864 498" strokeDasharray="7 7" />
        </g>
        <g className="optic-scale">
          {Array.from({ length: 180 }, (_, i) => (
            <path
              key={i}
              transform={'rotate(' + i * 2 + ' 432 324)'}
              opacity={i % 5 ? '.38' : '.82'}
              d={'M432 30v' + (i % 15 === 0 ? 18 : i % 5 === 0 ? 11 : 5)}
            />
          ))}
        </g>
        <path
          strokeWidth="2"
          className="stroke-accent"
          d="M122 324h26M716 324h26M432 14v26M432 608v26"
        />
      </svg>
      <img
        className="pointer-events-none relative size-full select-none"
        src={mediaUrl('/assets/objective-50-v2.webp')}
        fetchPriority="high"
        width={1920}
        height={1440}
        draggable={false}
        alt=""
      />
      <svg viewBox="0 0 864 648" className="optic-notes absolute inset-0 size-full text-ink">
        <path
          fill="none"
          stroke="currentColor"
          strokeOpacity=".7"
          d="M466 217L555 128H747M502 468L423 547H234"
        />
        <g className="fill-accent">
          <rect x="462" y="213" width="8" height="8" />
          <rect x="498" y="464" width="8" height="8" />
        </g>
        <g fill="currentColor" letterSpacing="2" fontSize="13" fontWeight="500">
          <text x="570" y="116">
            IRIS / 11 BLADES
          </text>
          <text x="234" y="535">
            AR COATING
          </text>
        </g>
        <g fill="none" stroke="#fbfbfa" strokeWidth="1.5">
          <path d="M432 306v12m0 12v12m-18-18h12m12 0h12" />
          <path d="M406 307v-9h9m34 0h9v9m0 34v9h-9m-34 0h-9v-9" opacity=".6" />
        </g>
      </svg>
    </span>
  )
}

export function EmptyStage({
  dragging,
  onPick,
  onPickFolder,
  onPickZip
}: {
  dragging: boolean
  onPick: () => void
  onPickFolder: () => void
  onPickZip: () => void
}) {
  const t = useTranslations('studio')
  const tr = useTranslations()
  const zh = useLocale() === 'zh'
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])
  const load = async () => {
    if (loading) return
    const request = new AbortController()
    active.current = request
    setLoading(true)
    setFailed(false)
    try {
      const { added } = await addRoll(6, request.signal)
      if (!added) throw new Error()
    } catch {
      if (!request.signal.aborted) {
        setFailed(true)
        setLoading(false)
      }
    }
  }
  return (
    <section className="chamber w-full flex-1 overflow-auto" data-dragging={dragging}>
      <div className="chamber-layout">
        <button onClick={onPick} aria-label={t('import.drop')} className="chamber-plate relative block">
          <CornerBrackets active={dragging} stroke={1} size={21} />
          <span className="hud-label absolute top-4 left-5 flex items-center gap-2">
            <span className="text-accent">FIG 01</span>
            <span className="hidden lg:inline">/ OPTICAL ASSEMBLY</span>
          </span>
          <OpticalPlate />
          <span className="plate-caption absolute bottom-4 left-5 flex items-end gap-3 text-left">
            <span className="text-[24px] leading-none font-light tracking-[-.03em]">
              50<span className="ml-0.5 text-[13px]">mm</span>
            </span>
            <span className="hud-label">F1.4 / ASPH</span>
          </span>
          <span className="plate-serial hud-label absolute right-5 bottom-4">PS / 050</span>
          {dragging && <i className="scan-ingest absolute inset-x-0 h-px bg-accent" />}
        </button>
        <div className="chamber-ingest">
          <p className="hud-label flex items-center gap-3">
            <span className="h-px w-8 bg-accent" />
            {zh ? t('chamber') + ' / ' : ''}OPTICAL DARKROOM
          </p>
          <h1 className="mt-5 mb-3 text-[clamp(32px,3.35vw,54px)] font-semibold leading-tight tracking-[.04em]">
            {t('import.drop')}
          </h1>
          <p className="mb-6 flex items-center gap-2 text-[12px] text-muted">
            <LockKeyhole size={13} strokeWidth={1.5} />
            {t('import.local')}
            <span className="mx-1 h-3 w-px bg-line-strong" />⌘ V {t('import.paste')}
          </p>
          <TermButton
            variant="solid"
            className="h-[48px] w-full gap-3 text-[14px] font-semibold tracking-wider hover:bg-accent"
            onClick={onPick}
          >
            <ImagePlus size={17} strokeWidth={1.7} />
            {t('import.chooseFiles')}
          </TermButton>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <TermButton className="h-10" onClick={onPickFolder}>
              <FolderOpen size={15} />
              {t('import.chooseFolder')}
            </TermButton>
            <TermButton className="h-10" onClick={onPickZip}>
              <FileArchive size={15} />
              {t('import.chooseZip')}
            </TermButton>
          </div>
          <div className="mt-4 flex flex-wrap gap-1.5">
            {['JPEG', 'PNG', 'WEBP', 'AVIF', 'HEIC', 'TIFF', 'ZIP ≤ 2 GB'].map((fmt) => (
              <span className="kbd" key={fmt}>
                {fmt}
              </span>
            ))}
          </div>
          <button
            className="sample-key group mt-9 block w-full border-t border-line pt-5 text-left"
            disabled={loading}
            onClick={() => void load()}
          >
            <span className="flex items-center justify-between gap-1 text-[13px] font-medium">
              <span className="flex items-center gap-2 text-accent">
                {loading ? <StatusDot state="work" /> : <ScanLine size={15} />}
                {loading ? tr('common.loading') : t('roll')}
              </span>
              <span className="text-[10px] tracking-widest text-muted">
                {zh && 'LOAD SAMPLE ROLL / '}06
              </span>
            </span>
            <span className="sample-leader relative mt-3 grid grid-cols-6 gap-1 border-x-4 border-transparent bg-black/55 px-0 py-2.5">
              {negatives.slice(0, 6).map((id) => (
                <img
                  key={id}
                  alt=""
                  loading="lazy"
                  draggable={false}
                  className="aspect-[1.18] w-full object-cover"
                  src={mediaUrl('/samples/' + id + '.jpg')}
                />
              ))}
              <span className="absolute inset-0 grid place-items-center bg-black/40 text-white opacity-0 transition-opacity group-hover:opacity-100">
                <Plus strokeWidth={1.2} />
              </span>
            </span>
          </button>
          {failed && (
            <p className="mt-2 text-danger" role="alert">
              {tr('common.readError')}
            </p>
          )}
        </div>
      </div>
    </section>
  )
}
