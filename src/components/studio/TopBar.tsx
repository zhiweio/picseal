'use client'

import { useTranslations } from 'next-intl'
import clsx from 'clsx'
import { Grid2X2 } from 'lucide-react'
import { Wordmark } from '@/components/ui/Wordmark'
import { BigCount } from '@/components/ui/primitives'
import { LangToggle, ThemeToggle } from '@/components/Toggles'
import { NikonZMark } from '@/components/ui/NikonZMark'
import { Tooltip } from '@/components/ui/Tooltip'
import { CINEMA_MIN_PHOTOS } from '@/core/cinema/timeline'
import { Link, useRouter } from '@/i18n/navigation'
import { usePhotos } from '@/stores/photos'
import { useQueue, queueSummary } from '@/stores/queue'

export function TopBar({ onSheet, onOpenBatch }: { onSheet: () => void; onOpenBatch: () => void }) {
  const t = useTranslations('studio')
  const tr = useTranslations()
  const router = useRouter()
  const items = usePhotos((s) => s.items)
  const frames = useQueue((s) => s.frames)
  const summary = queueSummary(frames)
  const doneBytes = frames.reduce((sum, f) => sum + (f.resultSize ?? 0), 0)

  const cinemaReady = items.length >= CINEMA_MIN_PHOTOS

  return (
    <header className="studio-top instrument-top flex h-14 shrink-0 items-center justify-between border-b border-line px-4">
      <div className="flex items-center gap-4">
        <Link href="/" aria-label="PICSEAL">
          <Wordmark className="text-[15px]" />
        </Link>
        <span className="hud-label hidden border-l border-line pl-4 sm:inline">{t('title')}</span>
      </div>

      <div className="flex items-center gap-5">
        {frames.length > 0 ? (
          <div className="hidden items-baseline gap-4 md:flex">
            <span className="text-[11px] tabular-nums text-muted">
              {t('queue.done', { done: summary.done, failed: summary.failed })}
              {doneBytes > 0 ? ` / ${(doneBytes / 1024 / 1024).toFixed(1)} MB` : ''}
            </span>
          </div>
        ) : (
          items.length > 0 && (
            <div className="hidden lg:block">
              <BigCount value={items.length} label="FRAMES" />
            </div>
          )
        )}

        <div className="flex items-center gap-2">
          {items.length > 0 && (
            <button
              className="flex h-[26px] items-center gap-1.5 border border-line px-2 text-[11px] hover:text-accent"
              aria-label={t('sheet')}
              onClick={onSheet}
            >
              <Grid2X2 size={13} />
              <span className="hidden sm:inline">{t('sheet')}</span>
            </button>
          )}
          <ThemeToggle />
          <LangToggle />
          <Tooltip label={cinemaReady ? tr('cinema.entryHint') : tr('cinema.demoHint')} side="bottom">
            <button
              type="button"
              onClick={() => router.push('/cinema')}
              aria-label={tr('cinema.title')}
              title={cinemaReady ? tr('cinema.entryHint') : tr('cinema.demoHint')}
              className={clsx(
                'flex h-[26px] items-center gap-1.5 border px-2.5 text-[11px] font-medium tracking-[1px] transition-all disabled:cursor-not-allowed disabled:opacity-40',
                cinemaReady
                  ? 'border-nikon/60 text-ink hover:border-nikon'
                  : 'border-nikon/40 text-ink hover:border-nikon'
              )}
            >
              <NikonZMark className="text-[13px]" />
              <span className="hidden sm:inline">{tr('cinema.title')}</span>
            </button>
          </Tooltip>
          {items.length > 0 && (
            <button
              type="button"
              onClick={onOpenBatch}
              disabled={items.length === 0}
              className="hidden sm:block h-[26px] bg-ink px-3 text-[11px] font-medium tracking-[1px] text-page transition-opacity hover:opacity-85 disabled:opacity-40"
            >
              {t('export.label')}
            </button>
          )}
        </div>
      </div>
    </header>
  )
}
