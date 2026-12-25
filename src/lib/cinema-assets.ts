'use client'

import { createStore, get, set, type UseStore } from 'idb-keyval'
import { mediaUrl } from '@/core/media-url'

/**
 * 放映室媒体解析 —— 三级来源：
 * ① 浏览器 IndexedDB 的用户导入（「载入本地素材」，仅存本地）
 * ② 仓库/CDN 演示素材 public/cinema/（默认优先 Welcome Home；HEAD 探测）
 * ③ 本地原创配乐：开场跳过、配乐使用 PICSEAL — Silver Horizon（picseal-cinema-v3.mp3）
 * 详见 public/cinema/CREDITS.md。
 */

const DB_NAME = 'picseal-cinema'
const STORE = 'media'

export const CINEMA_MEDIA_KEYS = {
  intro: 'intro',
  music: 'music'
} as const

let mediaStore: UseStore | undefined
/** 懒创建：client 模块在 SSR 也会求值，避免服务端触碰 indexedDB；DB/Store 名沿用旧版，老数据免迁移 */
function userMediaStore(): UseStore {
  mediaStore ??= createStore(DB_NAME, STORE)
  return mediaStore
}

export async function loadUserMedia(key: string): Promise<Blob | undefined> {
  try {
    const blob = await get(key, userMediaStore())
    return blob instanceof Blob ? blob : undefined
  } catch {
    return undefined
  }
}

export async function saveUserMedia(key: string, blob: Blob): Promise<void> {
  await set(key, blob, userMediaStore())
}

async function urlExists(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { method: 'HEAD' })
    return res.ok
  } catch {
    return false
  }
}

export interface ResolvedCinemaMedia {
  introUrl?: string
  musicUrl: string
  /** 当前实际生效的配乐源 */
  activeScore: 'welcome' | 'original' | 'custom'
  /** 仓库/CDN 是否存在 Welcome Home 音源 */
  hasWelcomeHome: boolean
  /** IndexedDB 是否已导入用户自定义配乐 */
  hasCustomMusic: boolean
  /** 配乐是否因缺少 Welcome Home 而自动回退到本地原创配乐 */
  musicFallback: boolean
  /** 用户导入与本地文件的 objectURL（组件卸载时统一 revoke） */
  objectUrls: string[]
}

const INTRO_BUNDLED = mediaUrl('/cinema/intro.mp4')
export const CINEMA_WELCOME_HOME_URL = mediaUrl('/cinema/welcome-home.m4a')
export const CINEMA_ORIGINAL_SCORE_URL = mediaUrl('/audio/picseal-cinema-v3.mp3')

export async function resolveCinemaMedia(
  preferredScore: 'welcome' | 'original' | 'custom' = 'welcome'
): Promise<ResolvedCinemaMedia> {
  const objectUrls: string[] = []
  let introUrl: string | undefined

  const [userIntro, userMusic, hasWelcomeHome] = await Promise.all([
    loadUserMedia(CINEMA_MEDIA_KEYS.intro),
    loadUserMedia(CINEMA_MEDIA_KEYS.music),
    urlExists(CINEMA_WELCOME_HOME_URL)
  ])
  if (userIntro) {
    introUrl = URL.createObjectURL(userIntro)
    objectUrls.push(introUrl)
  } else if (await urlExists(INTRO_BUNDLED)) {
    introUrl = INTRO_BUNDLED
  }

  const hasCustomMusic = Boolean(userMusic)
  let musicUrl = CINEMA_ORIGINAL_SCORE_URL
  let activeScore: 'welcome' | 'original' | 'custom' = 'original'
  let musicFallback = false

  if (preferredScore === 'custom' && userMusic) {
    musicUrl = URL.createObjectURL(userMusic)
    objectUrls.push(musicUrl)
    activeScore = 'custom'
  } else if (preferredScore === 'original') {
    musicUrl = CINEMA_ORIGINAL_SCORE_URL
    activeScore = 'original'
  } else if (hasWelcomeHome) {
    musicUrl = CINEMA_WELCOME_HOME_URL
    activeScore = 'welcome'
  } else {
    musicUrl = CINEMA_ORIGINAL_SCORE_URL
    activeScore = 'original'
    musicFallback = true
  }

  return {
    introUrl,
    musicUrl,
    activeScore,
    hasWelcomeHome,
    hasCustomMusic,
    musicFallback,
    objectUrls
  }
}
