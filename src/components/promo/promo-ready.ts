/** 录制脚本就绪协议：所有异步渲染（水印图 / 字体）完成后置 window.__promoReady = true */
declare global {
  interface Window {
    __promoReady?: boolean
    __promoPending?: number
    /** 海报注册表快照，供 promo/scripts 录制脚本读取 */
    __PROMO_POSTERS?: Array<{ id: string; w: number; h: number }>
  }
}

export function promoJobStart(): void {
  if (typeof window === 'undefined') return
  window.__promoPending = (window.__promoPending ?? 0) + 1
  window.__promoReady = false
}

export function promoJobDone(): void {
  if (typeof window === 'undefined') return
  window.__promoPending = Math.max(0, (window.__promoPending ?? 0) - 1)
  if (window.__promoPending === 0) window.__promoReady = true
}
