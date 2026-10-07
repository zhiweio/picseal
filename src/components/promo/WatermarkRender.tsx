'use client'

import { useEffect, useState } from 'react'
import { promoJobDone, promoJobStart } from './promo-ready'
import { renderWm, type WmJob } from './wm'

interface Props {
  job: WmJob
  alt: string
  className?: string
  style?: React.CSSProperties
}

/** 异步渲染一张真实水印输出图，完成前保持占位（录制脚本经 __promoReady 等待） */
export function WatermarkRender({ job, alt, className, style }: Props) {
  const [url, setUrl] = useState<string | null>(null)
  const key = JSON.stringify(job)

  useEffect(() => {
    let alive = true
    const parsed = JSON.parse(key) as WmJob
    promoJobStart()
    renderWm(parsed)
      .then((u) => {
        if (alive) setUrl(u)
      })
      .catch((err) => console.warn('[promo] watermark render failed:', err))
      .finally(() => promoJobDone())
    return () => {
      alive = false
    }
  }, [key])

  if (!url) {
    return (
      <div className={className} style={{ ...style, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span className="hud-label">LOADING…</span>
      </div>
    )
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={alt} className={className} style={style} draggable={false} />
}
