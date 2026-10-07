import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import '../globals.css'

/** 宣传物料工具路由：海报 / 视频场景的录制底板，不进索引、不进 sitemap */
export const metadata: Metadata = {
  title: 'PICSEAL PROMO — 宣传物料（内部工具）',
  robots: { index: false, follow: false }
}

export const viewport: Viewport = { width: 'device-width', initialScale: 1 }

export default function PromoLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh" data-theme="night" suppressHydrationWarning>
      <body>
        {/* 录制底板：隐藏 dev 模式的 Next.js 徽标，避免截图/录屏穿帮 */}
        <style>{'nextjs-portal{display:none!important}'}</style>
        {children}
      </body>
    </html>
  )
}
