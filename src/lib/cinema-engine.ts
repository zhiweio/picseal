'use client'

/**
 * 放映室放映/录制引擎（主线程 DOM —— 需 captureStream 与 three CanvasTexture 共享画布）。
 *
 * 时间轴数学在 core/cinema/timeline（纯函数，vitest 直测）；本文件只做"薄绘制"：
 * drawImage(video|bitmap) + fillText，外加 WebAudio 音频图（开场原声 + 配乐
 * 淡入淡出）与 MediaRecorder 封装。1920×1080 主画布同时是 3D 幕面纹理源 ——
 * 所见即所录。
 */
import type { WatermarkTemplate, PhotoMeta } from '@/core/types'
import { formatDate, formatParams } from '@/core/exif/reader'
import { MARK_SYMBOL_FONT } from '@/core/fonts/registry'
import {
  drawInkSegments,
  drawInkText,
  ensureContrastColor,
  FontBook,
  sampleLuminance,
  type Ctx2D
} from '@/core/render/canvas-utils'
import {
  buildTimeline,
  CINEMA_FPS,
  CINEMA_HEIGHT,
  CINEMA_MUSIC_FADE_IN,
  CINEMA_MUSIC_FADE_OUT,
  CINEMA_WIDTH,
  coverCropRect,
  frameAt,
  type CinemaTimeline,
  type CinemaEditProfile,
  type TimelinePhoto
} from '@/core/cinema/timeline'
import { getRenderPool } from '@/workers/pool'
import { getResizeKernel } from '@/lib/resize-kernel'

export { CINEMA_WIDTH, CINEMA_HEIGHT }

/** 与 timeline.CinemaPhoto 对齐的引擎输入（PhotoItem 天然满足） */
export interface EnginePhotoInput {
  id: string
  file: File
  meta?: PhotoMeta
}

export interface CinemaTexts {
  /** 谢幕主字（FIN） */
  outroMain: string
  /** 谢幕日期行（首末拍摄日期跨度，可为空） */
  outroSub: string
  /** 谢幕部署名（PICSEAL PROJECTION ROOM） */
  outroCredit: string
}

export interface CinemaMedia {
  /** 开场视频 URL（缺省跳过开场段） */
  introUrl?: string
  /** 开场视频时长（秒，引擎会以 video.duration 实测校准） */
  introDuration?: number
  /** 配乐 URL（缺省静默放映；调用方已按版权策略与用户开关解析） */
  musicUrl?: string
}

/** 装片选项：传入工作台模板即以"水印幻灯片"放映（完整作品 letterbox 上幕） */
export interface EnginePrepareOptions {
  template?: WatermarkTemplate | null
  edit?: CinemaEditProfile
  signal?: AbortSignal
}

/** 预渲染的水印合成图（渲染池 preview 产物：PNG blob + 画幅） */
interface WatermarkFrame {
  blob: Blob
  width: number
  height: number
}

export type EngineState = 'idle' | 'running' | 'done'

export interface PlaybackStatus {
  t: number
  duration: number
  segmentKind: CinemaTimeline['segments'][number]['kind']
  photoIndex: number
  recording: boolean
}

export interface PlaybackResult {
  blob?: Blob
  mime: string
  ext: 'mp4' | 'webm'
}

/** MediaRecorder 容器探测：优先 H.264 MP4，回退 VP9/Opus WebM */
export function pickRecordingMime(): { mime: string; ext: 'mp4' | 'webm' } {
  const candidates: Array<{ mime: string; ext: 'mp4' | 'webm' }> = [
    { mime: 'video/mp4;codecs="avc1.420028,mp4a.40.2"', ext: 'mp4' },
    { mime: 'video/mp4', ext: 'mp4' },
    { mime: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mime: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mime: 'video/webm', ext: 'webm' }
  ]
  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mime)) return c
  }
  return { mime: 'video/webm', ext: 'webm' }
}

const INK = '#f2efe8'
const MUTED = '#9caabd'
const NIKON_RED = '#e01f26'
const STAGE_BLACK = '#040507'
/** Ken Burns 最大缩放下的源图长边预算（1920×1.16+ 余量） */
const DECODE_LONG_EDGE = 2300
const BITMAP_CACHE = 4

export class CinemaEngine {
  readonly canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private fonts = new FontBook(document.fonts)
  private timeline: CinemaTimeline | null = null
  private photos: EnginePhotoInput[] = []
  private texts: CinemaTexts | null = null
  private video: HTMLVideoElement | null = null
  private audio: AudioContext | null = null
  private musicBuffer: AudioBuffer | null = null
  private bus: GainNode | null = null
  private monitor: GainNode | null = null
  private recordDest: MediaStreamAudioDestinationNode | null = null
  private musicSource: AudioBufferSourceNode | null = null
  private videoSource: MediaElementAudioSourceNode | null = null
  private bitmaps = new Map<string, ImageBitmap>()
  private bitmapOrder: string[] = []
  private decoding = new Map<string, Promise<void>>()
  private unavailable = new Set<string>()
  private lastIndex = -1
  private generation = 0
  private monitorVolume = 1
  private capture: MediaStream | null = null
  private playbackSignal?: AbortSignal
  /** 水印幻灯片模式：照片以完整作品 contain 内接上幕（无 Ken Burns/字幕/转场） */
  private watermarkMode = false
  private edit: CinemaEditProfile = {
    pace: 'standard',
    transition: 'dissolve',
    aspect: 'wide',
    captions: true
  }
  private watermarks = new Map<string, WatermarkFrame>()
  private frame = 0
  private lastFrame = -1
  private status: PlaybackStatus | null = null
  private listeners = new Set<() => void>()
  private t0 = 0
  private recorder: MediaRecorder | null = null
  private chunks: Blob[] = []
  private recording = false
  state: EngineState = 'idle'
  onTick: ((status: PlaybackStatus) => void) | null = null
  onError: (() => void) | null = null
  onDone: ((result: PlaybackResult) => void) | null = null

  getStatus = () => this.status
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private publish(status: PlaybackStatus | null) {
    if (status === this.status) return
    this.status = status
    if (status) this.onTick?.(status)
    for (const notify of this.listeners) notify()
  }

  constructor(canvas?: HTMLCanvasElement) {
    this.canvas = canvas ?? document.createElement('canvas')
    this.canvas.width = CINEMA_WIDTH
    this.canvas.height = CINEMA_HEIGHT
    const ctx = this.canvas.getContext('2d', { alpha: false })
    if (!ctx) throw new Error('2D context unavailable')
    this.ctx = ctx
    this.paintIdle()
  }

  /* ───────────────────────── 装片 ───────────────────────── */

  /**
   * 组装时间轴与字体。开场视频的时长以 <video> 元数据实测为准（探测值可能有出入）。
   * 传入模板时先经渲染池预渲染每张的水印合成图（幻灯片语义：完整作品 letterbox、
   * 硬切换片、无 Ken Burns/字幕）。返回实际使用的开场秒数（0 = 无素材）。
   */
  async prepare(
    photos: EnginePhotoInput[],
    texts: CinemaTexts,
    media: CinemaMedia,
    options?: EnginePrepareOptions
  ): Promise<number> {
    const signal = options?.signal
    signal?.throwIfAborted()
    this.playbackSignal = signal
    this.edit = options?.edit ?? this.edit
    this.resizeCanvasForAspect()
    const generation = ++this.generation
    this.audio ??= new AudioContext()
    if (this.audio.state === 'suspended') await this.audio.resume()
    signal?.throwIfAborted()
    for (const bmp of this.bitmaps.values()) bmp.close()
    this.bitmaps.clear()
    this.decoding.clear()
    this.unavailable.clear()
    this.bitmapOrder = []
    this.lastIndex = -1
    this.watermarks.clear()
    this.watermarkMode = !!options?.template
    this.video?.pause()
    this.video?.removeAttribute('src')
    this.video?.load()
    this.video = null
    this.photos = photos
    this.texts = texts
    const [video, music] = await Promise.all([
      media.introUrl ? this.loadVideo(media.introUrl, signal) : null,
      media.musicUrl ? this.decodeMusic(media.musicUrl, signal) : null,
      this.fonts.ensureFamily('misans', true),
      this.fonts.ensureFamily('archivo', false),
      this.fonts.ensureUrl(MARK_SYMBOL_FONT.cssName, MARK_SYMBOL_FONT.file),
      options?.template ? this.prerenderWatermarks(photos, options.template, signal) : undefined
    ])
    signal?.throwIfAborted()
    if (generation !== this.generation) throw new DOMException('Cancelled', 'AbortError')
    this.video = video
    this.musicBuffer = music
    const introSeconds =
      video && Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0
    const photoSeconds =
      this.edit.pace === 'quiet' ? 5.8 : this.edit.pace === 'pulse' ? 3.2 : 4.5
    const crossfade =
      this.edit.transition === 'cut' ? 0 : this.edit.transition === 'flash' ? 0 : 0.8
    this.timeline = buildTimeline(toTimelinePhotos(photos), {
      introSeconds,
      photoSeconds,
      crossfade,
      transition: this.edit.transition
    })
    await Promise.all(photos.slice(0, 3).map((photo) => this.decodePhoto(photo)))
    signal?.throwIfAborted()
    if (!this.bitmaps.size) throw new Error('No decodable frames')
    return introSeconds
  }

  private resizeCanvasForAspect(): void {
    const size =
      this.edit.aspect === 'portrait'
        ? { width: 1080, height: 1920 }
        : this.edit.aspect === 'square'
          ? { width: 1080, height: 1080 }
          : { width: CINEMA_WIDTH, height: CINEMA_HEIGHT }
    if (this.canvas.width === size.width && this.canvas.height === size.height) return
    this.canvas.width = size.width
    this.canvas.height = size.height
    this.ctx = this.canvas.getContext('2d', { alpha: false })!
    this.paintIdle()
  }

  /** 渲染池按片预渲染水印合成图；单张失败回退原片路径（帧语义不变） */
  private async prerenderWatermarks(
    photos: EnginePhotoInput[],
    template: WatermarkTemplate,
    signal?: AbortSignal
  ): Promise<void> {
    const generation = this.generation
    const pool = getRenderPool()
    const results = await Promise.allSettled(
      photos.map((photo) =>
        pool.run(
          {
            kind: 'preview',
            file: photo.file,
            meta: photo.meta ?? {},
            template,
            maxLongEdge: CINEMA_WIDTH,
            resizeKernel: getResizeKernel()
          },
          signal
        )
      )
    )
    if (signal?.aborted || generation !== this.generation) return
    results.forEach((result, index) => {
      if (result.status === 'fulfilled' && result.value.ok && result.value.kind === 'preview') {
        this.watermarks.set(photos[index]!.id, {
          blob: result.value.blob,
          width: result.value.width,
          height: result.value.height
        })
      }
    })
  }

  private async loadVideo(url: string, signal?: AbortSignal) {
    const video = document.createElement('video')
    video.playsInline = true
    video.crossOrigin = 'anonymous'
    video.preload = 'auto'
    await new Promise<void>((resolve, reject) => {
      const finish = (error?: Error) => {
        video.onloadeddata = null
        video.onerror = null
        signal?.removeEventListener('abort', abort)
        clearTimeout(timer)
        if (error) {
          video.removeAttribute('src')
          video.load()
          reject(error)
        } else resolve()
      }
      const abort = () => finish(new DOMException('Cancelled', 'AbortError'))
      const timer = setTimeout(() => finish(new Error('Opening clip unavailable')), 15000)
      signal?.addEventListener('abort', abort, { once: true })
      video.onloadeddata = () => finish()
      video.onerror = () => finish(new Error('Opening clip unavailable'))
      video.src = url
    })
    return video
  }

  private async decodeMusic(url: string, signal?: AbortSignal): Promise<AudioBuffer | null> {
    try {
      const res = await fetch(url, { signal })
      if (!res.ok || !this.audio) return null
      return await this.audio.decodeAudioData(await res.arrayBuffer())
    } catch {
      signal?.throwIfAborted()
      return null
    }
  }

  /* ───────────────────────── 放映 / 录制 ───────────────────────── */

  get duration(): number {
    return this.timeline?.duration ?? 0
  }

  get timelineSnapshot(): CinemaTimeline | null {
    return this.timeline
  }

  /** 开始放映（record=true 时同时录制）。必须在用户手势里调用（音频策略）。 */
  async play(record: boolean): Promise<void> {
    if (!this.timeline || this.state === 'running') return
    const signal = this.playbackSignal
    await this.stop(false)
    signal?.throwIfAborted()

    this.audio = this.audio ?? new AudioContext()
    const ctx = this.audio
    if (ctx.state === 'suspended') await ctx.resume()

    signal?.throwIfAborted()
    this.bus = ctx.createGain()
    this.monitor = ctx.createGain()
    this.monitor.gain.value = this.monitorVolume
    this.bus.connect(this.monitor).connect(ctx.destination)
    if (record) {
      this.recordDest = ctx.createMediaStreamDestination()
      this.bus.connect(this.recordDest)
    }

    // 开场视频原声入图（经图后扬声器与录制轨共用）
    if (this.video) {
      this.videoSource = ctx.createMediaElementSource(this.video)
      this.videoSource.connect(this.bus)
    }

    // Anchor the score after the browser has started the opening clip.
    this.t0 = ctx.currentTime
    if (this.video) {
      this.video.currentTime = 0
      await this.video.play()
      signal?.throwIfAborted()
      this.t0 = ctx.currentTime - this.video.currentTime
    }

    this.scheduleMusic(0)
    this.draw(frameAt(this.timeline, 0))

    if (record) {
      const { mime } = pickRecordingMime()
      // tick() already draws exactly once per 30 fps sample. Capture every
      // completed draw. A second independent frame limiter drops exposures
      // when the display refresh and capture timers drift out of phase.
      const stream = this.canvas.captureStream()
      const tracks = [...stream.getVideoTracks()]
      if (this.recordDest) tracks.push(...this.recordDest.stream.getAudioTracks())
      this.chunks = []
      this.capture = new MediaStream(tracks)
      this.recorder = new MediaRecorder(this.capture, {
        mimeType: mime,
        videoBitsPerSecond: 12_000_000,
        audioBitsPerSecond: 192_000
      })
      this.recorder.ondataavailable = (e) => {
        if (e.data.size > 0) this.chunks.push(e.data)
      }
      this.recorder.onerror = () => this.onError?.()
      this.recorder.start(1000)
      this.recording = true
    }

    this.state = 'running'
    this.frame = requestAnimationFrame(this.tick)
  }

  /** Preview seeks keep the monitor, score and video on a single AudioContext clock. */
  seek(offset: number) {
    const ctx = this.audio
    if (this.recording || this.state !== 'running' || !this.timeline || !ctx) return false
    const t = Math.max(0, Math.min(offset, this.timeline.duration - 0.01))
    this.t0 = ctx.currentTime - t
    this.lastFrame = -1
    if (this.video) {
      if (t < this.timeline.introSeconds) {
        this.video.currentTime = t
        void this.video.play().catch(() => {})
      } else this.video.pause()
    }
    this.scheduleMusic(t)
    return true
  }

  private scheduleMusic(offset: number) {
    this.musicSource?.stop()
    this.musicSource?.disconnect()
    this.musicSource = null
    const ctx = this.audio
    if (!ctx || !this.bus || !this.timeline || !this.musicBuffer) return
    const { musicStart, musicEnd } = this.timeline
    const start = Math.max(offset, musicStart)
    const shouldLoop = musicEnd - musicStart > this.musicBuffer.duration
    const end = shouldLoop ? musicEnd : Math.min(musicEnd, musicStart + this.musicBuffer.duration)
    if (start >= end) return
    const source = ctx.createBufferSource()
    source.buffer = this.musicBuffer
    source.loop = shouldLoop
    const gain = ctx.createGain()
    source.connect(gain).connect(this.bus)
    const fade = Math.min(CINEMA_MUSIC_FADE_OUT, (end - musicStart) / 2)
    const attack = Math.min(CINEMA_MUSIC_FADE_IN, (end - musicStart) / 2)
    const when = this.t0 + start
    gain.gain.setValueAtTime(Math.min(1, (start - musicStart) / attack, (end - start) / fade), when)
    if (start < musicStart + attack) gain.gain.linearRampToValueAtTime(1, this.t0 + musicStart + attack)
    if (start < end - fade) gain.gain.setValueAtTime(1, this.t0 + end - fade)
    gain.gain.linearRampToValueAtTime(0, this.t0 + end)
    const bufferOffset = (start - musicStart) % this.musicBuffer.duration
    source.start(when, bufferOffset)
    source.stop(this.t0 + end + 0.05)
    this.musicSource = source
  }

  /** 停止放映；录制中则收尾产出 Blob（onDone 回调，save=false 时丢弃半截成片） */
  async stop(save = true): Promise<void> {
    cancelAnimationFrame(this.frame)
    this.frame = 0
    this.lastFrame = -1
    this.musicSource?.stop()
    this.musicSource?.disconnect()
    this.musicSource = null
    if (this.video && !this.video.paused) this.video.pause()
    if (this.recorder && this.recorder.state !== 'inactive') {
      const rec = this.recorder
      await new Promise<void>((resolve) => {
        rec.addEventListener('stop', () => resolve(), { once: true })
        rec.stop()
      })
      if (this.recording && save) {
        const mime = rec.mimeType || pickRecordingMime().mime
        const blob = new Blob(this.chunks, { type: mime })
        if (blob.size) this.onDone?.({ blob, mime, ext: mime.includes('mp4') ? 'mp4' : 'webm' })
        else this.onError?.()
      }
    }
    this.capture?.getTracks().forEach((track) => track.stop())
    this.capture = null
    this.chunks = []
    this.monitor?.disconnect()
    this.bus?.disconnect()
    this.bus = this.monitor = null
    this.recordDest = null
    this.recorder = null
    this.recording = false
    this.publish(null)
    this.videoSource?.disconnect()
    this.videoSource = null
    this.state = this.timeline ? 'done' : 'idle'
  }

  dispose(): void {
    this.generation++
    this.listeners.clear()
    this.decoding.clear()
    this.onTick = this.onDone = this.onError = null
    void this.stop(false)
    for (const bmp of this.bitmaps.values()) bmp.close()
    this.bitmaps.clear()
    this.bitmapOrder = []
    this.watermarks.clear()
    this.photos = []
    this.musicBuffer = null
    this.video?.removeAttribute('src')
    this.video?.load()
    this.video = null
    void this.audio?.close()
    this.audio = null
  }

  setMonitorVolume(v: number): void {
    this.monitorVolume = Math.max(0, Math.min(1, v))
    if (this.monitor) this.monitor.gain.value = this.monitorVolume
  }

  /* ───────────────────────── 帧循环 ───────────────────────── */

  private tick = (): void => {
    if (this.state !== 'running' || !this.timeline) return
    const elapsed = Math.max(0, (this.audio?.currentTime ?? performance.now() / 1000) - this.t0)
    const frame = Math.floor(elapsed * CINEMA_FPS)
    if (frame === this.lastFrame && elapsed < this.timeline.duration) {
      this.frame = requestAnimationFrame(this.tick)
      return
    }
    // One exposure clock for the composite, film transport and timecode. A cut
    // between two 30 fps samples belongs to the next sample, even at 120 Hz.
    const t = elapsed >= this.timeline.duration ? this.timeline.duration : frame / CINEMA_FPS
    const plan = frameAt(this.timeline, t)
    if (!this.draw(plan)) {
      this.frame = requestAnimationFrame(this.tick)
      return
    }
    this.lastFrame = frame
    const top = plan.layers[plan.layers.length - 1]
    this.publish({
      t,
      duration: this.timeline.duration,
      segmentKind: top?.seg.kind ?? 'outro',
      photoIndex: top?.seg.kind === 'photo' ? top.seg.index : -1,
      recording: this.recording
    })
    if (plan.finished) {
      const recording = this.recording
      void this.stop().then(() => {
        if (!recording) this.onDone?.(pickRecordingMime())
      })
      return
    }
    this.frame = requestAnimationFrame(this.tick)
  }

  private draw(plan: ReturnType<typeof frameAt>): boolean {
    const { ctx } = this
    for (const layer of plan.layers) {
      const seg = layer.seg
      if (
        seg.kind === 'photo' &&
        !this.bitmaps.has(seg.photo.id) &&
        !this.unavailable.has(seg.photo.id)
      ) {
        this.bitmapFor(seg.photo.id, seg.index)
        return false
      }
    }
    ctx.globalAlpha = 1
    ctx.fillStyle = STAGE_BLACK
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height)

    for (const layer of plan.layers) {
      const seg = layer.seg
      if (seg.kind === 'intro' && this.video) {
        ctx.globalAlpha = layer.alpha
        ctx.drawImage(this.video, 0, 0, this.canvas.width, this.canvas.height)
      } else if (seg.kind === 'photo') {
        const bmp = this.bitmapFor(seg.photo.id, seg.index)
        if (!bmp) continue
        ctx.globalAlpha = layer.alpha
        if (this.watermarkMode) {
          // 水印幻灯片：完整作品 contain 内接（横幅/装裱完整可见，两侧影院遮幅）
          const scale = Math.min(this.canvas.width / bmp.width, this.canvas.height / bmp.height)
          const w = bmp.width * scale
          const h = bmp.height * scale
          ctx.drawImage(bmp, (this.canvas.width - w) / 2, (this.canvas.height - h) / 2, w, h)
        } else if (layer.kb) {
          const crop = coverCropRect(
            bmp.width,
            bmp.height,
            this.canvas.width,
            this.canvas.height,
            layer.kb.zoom,
            layer.kb.panX,
            layer.kb.panY
          )
          ctx.drawImage(
            bmp,
            crop.sx,
            crop.sy,
            crop.sw,
            crop.sh,
            0,
            0,
            this.canvas.width,
            this.canvas.height
          )
          // 水印模式字幕条停用：横幅已承载型号/参数叙事
          if (
            this.edit.captions &&
            layer.captionAlpha > 0.01 &&
            layer.alpha >= 0.999 &&
            seg.photo.caption
          ) {
            this.drawCaption(seg.photo.caption, layer.captionAlpha)
          }
        }
      } else if (seg.kind === 'outro') {
        ctx.globalAlpha = layer.alpha
        this.drawOutroCard()
      }
    }

    if (plan.fadeToBlack > 0) {
      ctx.globalAlpha = plan.fadeToBlack
      ctx.fillStyle = '#000'
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height)
    }
    if (plan.flash && plan.flash > 0) {
      ctx.globalAlpha = Math.min(0.34, plan.flash * 0.34)
      ctx.fillStyle = '#fff8ed'
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height)
    }
    ctx.globalAlpha = 1
    return true
  }

  /* ───────────────────────── 惰性解码（LRU） ───────────────────────── */

  private bitmapFor(id: string, index: number): ImageBitmap | undefined {
    if (this.lastIndex !== index) {
      this.lastIndex = index
      void this.prefetchAhead(index)
    }
    const hit = this.bitmaps.get(id)
    if (hit) {
      const order = this.bitmapOrder.indexOf(id)
      if (order >= 0) this.bitmapOrder.splice(order, 1)
      this.bitmapOrder.push(id)
      return hit
    }
    const photo = this.photos.find((p) => p.id === id)
    if (photo) void this.decodePhoto(photo)
    return undefined
  }

  private async prefetchAhead(index: number): Promise<void> {
    for (const photo of [this.photos[index + 1], this.photos[index + 2]]) {
      if (photo && !this.bitmaps.has(photo.id)) await this.decodePhoto(photo)
    }
  }

  private decodePhoto(photo: EnginePhotoInput): Promise<void> {
    if (this.bitmaps.has(photo.id) || this.unavailable.has(photo.id)) return Promise.resolve()
    const pending = this.decoding.get(photo.id)
    if (pending) return pending
    const generation = this.generation
    const job = this.decodeOnce(photo, generation).finally(() => {
      if (generation === this.generation) this.decoding.delete(photo.id)
    })
    this.decoding.set(photo.id, job)
    return job
  }

  private async decodeOnce(photo: EnginePhotoInput, generation: number) {
    try {
      // 水印合成图直接解码（PNG 已是正向位；横幅随图完整）
      const wm = this.watermarks.get(photo.id)
      const bmp = wm ? await createImageBitmap(wm.blob) : await this.decodeRawPhoto(photo)
      if (generation !== this.generation || this.playbackSignal?.aborted || this.bitmaps.has(photo.id)) {
        bmp.close()
        return
      }
      this.bitmaps.set(photo.id, bmp)
      this.bitmapOrder.push(photo.id)
      while (this.bitmapOrder.length > BITMAP_CACHE) {
        const evict = this.bitmapOrder.shift()
        if (evict) {
          this.bitmaps.get(evict)?.close()
          this.bitmaps.delete(evict)
        }
      }
    } catch {
      if (generation === this.generation) this.unavailable.add(photo.id)
    }
  }

  /** 原片路径：EXIF 正向解码 + 超长边降采样 */
  private async decodeRawPhoto(photo: EnginePhotoInput): Promise<ImageBitmap> {
    const { width, height } = photo.meta ?? {}
    if (width && height && Math.max(width, height) > DECODE_LONG_EDGE) {
      const scale = DECODE_LONG_EDGE / Math.max(width, height)
      return createImageBitmap(photo.file, {
        imageOrientation: 'from-image',
        resizeWidth: Math.max(1, Math.round(width * scale)),
        resizeHeight: Math.max(1, Math.round(height * scale)),
        resizeQuality: 'high'
      })
    }
    return createImageBitmap(photo.file, { imageOrientation: 'from-image' })
  }

  /* ───────────────────────── 卡片与字幕（薄绘制层） ───────────────────────── */

  paintIdle(): void {
    const { ctx } = this
    const w = this.canvas.width
    const h = this.canvas.height
    ctx.globalAlpha = 1
    // Luminous darkroom optical projection backdrop so even standby casts subtle silver-warm bounce onto the stage
    const grad = ctx.createRadialGradient(w * 0.5, h * 0.48, 24, w * 0.5, h * 0.5, Math.max(w, h) * 0.66)
    grad.addColorStop(0, '#1c242e')
    grad.addColorStop(0.42, '#10151c')
    grad.addColorStop(0.78, '#090c11')
    grad.addColorStop(1, '#050608')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
    ctx.save()
    ctx.translate(w / 2, h / 2)
    const scale = Math.min(w / CINEMA_WIDTH, h / CINEMA_HEIGHT)
    ctx.scale(scale, scale)

    // Calibrated optical gate frame & fine corner ticks
    ctx.strokeStyle = 'rgba(205, 220, 236, 0.16)'
    ctx.lineWidth = 1.5
    ctx.strokeRect(-868, -458, 1736, 916)
    ctx.strokeStyle = 'rgba(217, 173, 125, 0.42)'
    ctx.lineWidth = 2
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const cx = sx * 868
        const cy = sy * 458
        ctx.beginPath()
        ctx.moveTo(cx, cy - sy * 34)
        ctx.lineTo(cx, cy)
        ctx.lineTo(cx - sx * 34, cy)
        ctx.stroke()
      }
    }

    // Concentric projection focus ring & exposure vernier dial
    ctx.strokeStyle = 'rgba(205, 220, 236, 0.22)'
    ctx.lineWidth = 1.5
    for (const r of [286, 314]) {
      ctx.beginPath()
      ctx.arc(0, 0, r, 0, Math.PI * 2)
      ctx.stroke()
    }
    for (let i = 0; i < 120; i++) {
      ctx.rotate(Math.PI / 60)
      ctx.fillStyle = i % 5 ? 'rgba(130, 152, 174, 0.34)' : 'rgba(220, 232, 244, 0.72)'
      ctx.fillRect(-1, 314, 2, i % 5 ? 9 : 22)
    }

    // Precision horizontal alignment reticles
    ctx.fillStyle = 'rgba(200, 214, 228, 0.48)'
    for (const x of [-672, 672]) {
      ctx.fillRect(x - 46, -1, 92, 2)
      ctx.fillRect(x - 1, -46, 2, 92)
    }

    // Center typography & Nikon red optical index bar (generous breathing room inside vernier dial)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#f6f2ea'
    ctx.letterSpacing = '18px'
    ctx.font = '600 82px MiSans, sans-serif'
    ctx.fillText('PICSEAL', 9, -28)
    ctx.letterSpacing = '6px'
    ctx.font = '400 18px MiSans, sans-serif'
    ctx.fillStyle = '#a8b7c8'
    ctx.fillText('SCREENING HALL 01', 3, 56)
    ctx.fillStyle = NIKON_RED
    ctx.fillRect(-44, 114, 88, 4)
    ctx.letterSpacing = '5px'
    ctx.font = '400 16px MiSans, sans-serif'
    ctx.fillStyle = 'rgba(168, 183, 200, 0.55)'
    ctx.fillText('1920 × 1080  /  30 FPS', 2, 388)
    ctx.restore()
  }

  /** 微标签署名行（Archivo 细体大写 + 0.28em 字距），PICSEAL 字样标品牌红 */
  private drawCredit(text: string, x: number, y: number, px: number): void {
    const { ctx } = this
    ctx.save()
    if ('letterSpacing' in ctx)
      (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing =
        `${Math.round(px * 0.28)}px`
    ctx.font = `300 ${px}px "Picseal Archivo", sans-serif`
    ctx.textBaseline = 'alphabetic'
    ctx.textAlign = 'left'
    const upper = text.toUpperCase()
    const marker = 'PICSEAL'
    const idx = upper.indexOf(marker)
    const segments: Array<{ text: string; color: string }> = []
    if (idx >= 0) {
      if (idx > 0) segments.push({ text: upper.slice(0, idx), color: MUTED })
      segments.push({ text: marker, color: NIKON_RED })
      const rest = upper.slice(idx + marker.length)
      if (rest) segments.push({ text: rest, color: MUTED })
    } else {
      segments.push({ text: upper, color: MUTED })
    }
    const total = segments.reduce((sum, seg) => sum + ctx.measureText(seg.text).width, 0)
    let cursor = x - total / 2
    for (const seg of segments) {
      ctx.fillStyle = seg.color
      ctx.fillText(seg.text, cursor, y)
      cursor += ctx.measureText(seg.text).width
    }
    ctx.restore()
  }

  private drawOutroCard(): void {
    const { ctx, texts } = this
    if (!texts) return
    const cx = this.canvas.width / 2
    const cy = this.canvas.height / 2
    // 各行必须基线锚定：drawInkText 默认 anchor='top' 按行盒顶定位，而字体行盒
    // （≈1.22em）高于目标行高，150px 大字的墨迹会下探到 y+136 附近——红杠切进
    // FIN 字身、日期行叠上 FIN 底边。基线锚定后墨迹间距与字体度量解耦，
    // 整块（FIN 顶到署名底）对 cy 光学居中
    drawInkText(
      ctx,
      texts.outroMain,
      cx,
      cy - 28,
      150,
      { family: 'archivo', weight: 300, color: INK },
      'center',
      'baseline'
    )
    ctx.fillStyle = NIKON_RED
    ctx.fillRect(cx - 28, cy + 28, 56, 3)
    if (texts.outroSub) {
      drawInkText(
        ctx,
        texts.outroSub,
        cx,
        cy + 92,
        34,
        { family: 'misans', weight: 400, color: INK },
        'center',
        'baseline'
      )
      this.drawCredit(texts.outroCredit, cx, cy + 150, 22)
    } else {
      // 照片全部无拍摄日期时省去日期行，署名顶入其槽位
      this.drawCredit(texts.outroCredit, cx, cy + 92, 22)
    }
  }

  /** 播放结束的幕面驻留画面：FIN 大字（与谢幕卡同一剧终记号——艺术片传统，
   *  固定英文）+ 多语言署名小字——其中 "PICSEAL" 标品牌红 */
  drawEndCard(credit: string): void {
    const { ctx } = this
    ctx.globalAlpha = 1
    ctx.fillStyle = STAGE_BLACK
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height)
    const cx = this.canvas.width / 2
    drawInkText(
      ctx,
      'FIN',
      cx,
      this.canvas.height / 2 - 150,
      230,
      { family: 'archivo', weight: 300, color: INK },
      'center'
    )
    ctx.fillStyle = NIKON_RED
    ctx.fillRect(cx - 34, this.canvas.height / 2 + 84, 68, 3)
    const segments: Array<{ text: string; color: string }> = []
    const marker = 'PICSEAL'
    const idx = credit.indexOf(marker)
    if (idx >= 0) {
      if (idx > 0) segments.push({ text: credit.slice(0, idx), color: MUTED })
      segments.push({ text: marker, color: NIKON_RED })
      const rest = credit.slice(idx + marker.length)
      if (rest) segments.push({ text: rest, color: MUTED })
    } else {
      segments.push({ text: credit, color: MUTED })
    }
    drawInkSegments(
      ctx,
      segments,
      cx,
      this.canvas.height / 2 + 126,
      26,
      { family: 'misans', weight: 300, color: MUTED },
      'center'
    )
  }

  private drawCaption(caption: { title: string; sub: string }, alpha: number): void {
    const { ctx } = this
    const x = 96
    const blockH = 150
    const topY = this.canvas.height - 96 - blockH

    const gradient = ctx.createLinearGradient(0, this.canvas.height - 320, 0, this.canvas.height)
    gradient.addColorStop(0, 'rgba(5,7,10,0)')
    gradient.addColorStop(1, 'rgba(5,7,10,0.55)')
    ctx.globalAlpha = alpha
    ctx.fillStyle = gradient
    ctx.fillRect(0, this.canvas.height - 320, this.canvas.width, 320)

    const luma = sampleLuminance(ctx, 0, topY, Math.min(1200, CINEMA_WIDTH), blockH)
    const ink = ensureContrastColor(INK, luma)
    ctx.fillStyle = NIKON_RED
    ctx.fillRect(x, topY, 44, 2)
    drawInkText(ctx, caption.title, x, topY + 18, 42, { family: 'misans', weight: 600, color: ink })
    drawInkText(ctx, caption.sub, x, topY + 78, 24, { family: 'archivo', weight: 300, color: ink })
    ctx.globalAlpha = 1
  }
}

/* ───────────────────────── 装配辅助 ───────────────────────── */

function toTimelinePhotos(photos: EnginePhotoInput[]): TimelinePhoto[] {
  return photos.map((photo) => ({
    id: photo.id,
    meta: photo.meta,
    caption: photoCaption(photo)
  }))
}

/** 字幕：机型行 + 参数/日期行（数据缺失显示 '-'，不造假） */
export function photoCaption(photo: EnginePhotoInput): { title: string; sub: string } {
  const meta = photo.meta ?? {}
  const title = meta.modelPretty ?? meta.model ?? meta.make ?? '—'
  const parts = [formatParams(meta)]
  const date = meta.dateTimeOriginal ? formatDate(meta.dateTimeOriginal, 'YYYY.MM.dd') : ''
  const sub = [parts[0] || '-', date].filter(Boolean).join('  /  ')
  return { title, sub }
}

/** 谢幕日期行：首末拍摄日期跨度（不含张数）；照片全无日期时返回空串（谢幕卡省略该行） */
export function summarizeSpan(photos: EnginePhotoInput[]): string {
  const times = photos
    .map((p) => p.meta?.dateTimeOriginal?.getTime())
    .filter((t): t is number => t !== undefined && !Number.isNaN(t))
    .sort((a, b) => a - b)
  if (times.length === 0) return ''
  const from = formatDate(new Date(times[0]!), 'YYYY.MM.dd')
  const to = formatDate(new Date(times[times.length - 1]!), 'YYYY.MM.dd')
  return times.length === 1 || from === to ? from : `${from} - ${to}`
}
