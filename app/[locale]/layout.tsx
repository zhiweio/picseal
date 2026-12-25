import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import { notFound } from 'next/navigation'
import { NextIntlClientProvider } from 'next-intl'
import { setRequestLocale, getMessages } from 'next-intl/server'
import { ThemeProvider } from 'next-themes'
import { routing } from '@/i18n/routing'
import '../globals.css'

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#08121f' },
    { media: '(prefers-color-scheme: light)', color: '#e8e5e1' }
  ]
}

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }))
}

export default async function LocaleLayout({
  children,
  params
}: {
  children: ReactNode
  params: Promise<{ locale: string }>
}) {
  const { locale } = await params
  if (!routing.locales.includes(locale as never)) notFound()
  setRequestLocale(locale)
  const messages = await getMessages()

  return (
    <html lang={locale} data-theme="night" suppressHydrationWarning>
      <head>
        <link
          rel="preload"
          href="/fonts/MiSans-Regular-latin.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
        <link
          rel="preload"
          href="/fonts/MiSans-Demibold-latin.woff2"
          as="font"
          type="font/woff2"
          crossOrigin="anonymous"
        />
      </head>
      <body>
        <ThemeProvider
          attribute="data-theme"
          themes={['night', 'day']}
          defaultTheme="night"
          enableSystem={false}
          storageKey="picseal-theme"
        >
          <NextIntlClientProvider messages={messages}>{children}</NextIntlClientProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}

export async function generateMetadata({
  params
}: {
  params: Promise<{ locale: string }>
}): Promise<Metadata> {
  const { locale } = await params
  return {
    metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'https://picseal.zhiweio.me'),
    openGraph: {
      type: 'website',
      locale: locale === 'zh' ? 'zh_CN' : 'en_US',
      siteName: 'PICSEAL',
      images: [{ url: '/api/og', width: 1200, height: 630, alt: 'PICSEAL / Photo Archive' }]
    },
    icons: {
      icon: [
        { url: '/assets/brand/favicon.ico', sizes: 'any' },
        { url: '/assets/brand/favicon.svg', type: 'image/svg+xml' },
        { url: '/assets/brand/favicon-32x32.png', sizes: '32x32', type: 'image/png' }
      ],
      apple: [
        { url: '/assets/brand/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }
      ],
      shortcut: '/assets/brand/favicon.ico'
    },
    title: {
      default: locale === 'zh' ? 'PICSEAL / 影像档案终端' : 'PICSEAL / Photo Archive',
      template: '%s / PICSEAL'
    },
    description:
      locale === 'zh'
        ? '相机品牌风格信息水印，在浏览器本地生成。照片不上传，批量处理，EXIF 完整保留。'
        : 'Camera-style info watermarks, generated entirely in your browser. No uploads, batch processing, EXIF preserved.',
    applicationName: 'PICSEAL',
    appleWebApp: { capable: true, title: 'PICSEAL' }
  }
}
