'use client'

import { useEffect, useRef, useState } from 'react'
import { useTheme } from 'next-themes'
import { useLocale, useTranslations } from 'next-intl'
import { usePathname, useRouter } from '@/i18n/navigation'
import { SegmentedControl } from './ui/primitives'

export function ThemeToggle() {
  const { theme, setTheme } = useTheme()
  const t = useTranslations()
  const [mounted, setMounted] = useState(false)
  const timer = useRef<number>(undefined)
  useEffect(() => {
    setMounted(true)
    return () => {
      window.clearTimeout(timer.current)
      document.documentElement.classList.remove('theme-anim')
    }
  }, [])

  return (
    <SegmentedControl
      label={t('nav.theme')}
      value={mounted && theme === 'day' ? 'day' : 'night'}
      options={(['night', 'day'] as const).map((value) => ({
        value,
        label: t('studio.theme.' + value)
      }))}
      onChange={(next) => {
        if (next === theme) return
        const root = document.documentElement
        window.clearTimeout(timer.current)
        root.classList.add('theme-anim')
        setTheme(next)
        timer.current = window.setTimeout(() => root.classList.remove('theme-anim'), 700)
      }}
    />
  )
}

export function LangToggle() {
  const locale = useLocale()
  const pathname = usePathname()
  const router = useRouter()
  const next = locale === 'zh' ? 'en' : 'zh'

  return (
    <button
      type="button"
      lang={next}
      aria-label={next === 'en' ? 'English' : '中文'}
      onClick={() => router.replace(pathname, { locale: next })}
      className="border border-line px-2.5 py-1 text-[11px] text-muted transition-colors hover:border-line-strong hover:text-ink"
    >
      {next === 'en' ? 'EN' : '中文'}
    </button>
  )
}
