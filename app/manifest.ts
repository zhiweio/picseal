import type { MetadataRoute } from 'next'

export const dynamic = 'force-static'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'PICSEAL — 影像档案终端',
    short_name: 'PICSEAL',
    description:
      '相机品牌风格信息水印，在浏览器本地生成。照片不上传，批量处理，EXIF 完整保留。',
    start_url: '/zh/studio',
    display: 'standalone',
    background_color: '#08121f',
    theme_color: '#08121f',
    lang: 'zh',
    icons: [
      { src: '/assets/brand/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/assets/brand/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      {
        src: '/assets/brand/icon-maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable'
      }
    ]
  }
}
