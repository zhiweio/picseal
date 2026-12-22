import type { MetadataRoute } from 'next'

export const dynamic = 'force-static'

const BASE = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://picseal.zhiweio.me'

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date()
  return ['zh', 'en'].flatMap((locale) =>
    ['', '/studio', '/cinema'].map((route) => ({
      url: `${BASE}/${locale}${route}`,
      lastModified: now,
      changeFrequency: 'monthly' as const,
      priority: route ? 0.9 : 1
    }))
  )
}
