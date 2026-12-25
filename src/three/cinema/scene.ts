/**
 * PICSEAL Screening Hall 01 — Interactive 3D Luxury Cinema Scene.
 *
 * Architectural screening room featuring 38 slender fluted acoustic felt baffles
 * per side with true-HDR warm champagne vertical linear LEDs, wall-integrated
 * anodized surround speakers, high-smoothness sculpted plush velvet armchairs,
 * a two-tiered honed-basalt stage apron with real-time blurred planar reflection,
 * 3D recessed paired ceiling pinhole downlights, HDR selective UnrealBloom + AgX
 * filmic tone mapping, seamless 2D-to-3D crane dive/ascent transitions, and
 * critically-damped first-person head look-around.
 */
import * as THREE from 'three'
import { damp, smooth, spring } from '../wall/motion'
import { createAuditorium, type AuditoriumRig } from './auditorium'
import {
  AuditoriumFraming,
  type CinemaViewMode,
  type PlanOverlayLayout
} from './framing'
import {
  DEFAULT_SEAT,
  clampSeat,
  seatEyePosition,
  type SeatCoord
} from './hall'
import { createCinemaPostPipeline, type CinemaPostPipeline } from './post'
import { ScreenLightSampler, StageReflection } from './reflection'

export type CinemaTheme = 'night' | 'day'
export type CinemaQuality = 'performance' | 'high'
export type { CinemaViewMode, PlanOverlayLayout, SeatCoord }

export interface CinemaSceneState {
  mode: CinemaViewMode
  seat: SeatCoord
  gazeOffCenter: boolean
  zoomed: boolean
  houseDimmed: boolean
}

export interface CinemaSceneOptions {
  container: HTMLElement
  /** Live 1920x1080 (or square/portrait) CinemaEngine canvas projected on the giant screen */
  screenCanvas: HTMLCanvasElement
  /** Retained for API compatibility with CinemaStage */
  stripThumbs: Array<{ id: string; url: string }>
  theme: CinemaTheme
  quality: CinemaQuality
  reducedMotion: boolean
  initialMode?: CinemaViewMode
  initialSeat?: SeatCoord
  onStripClick?: (index: number) => void
  onStateChange?: (state: CinemaSceneState) => void
  onPlanLayout?: (layout: PlanOverlayLayout) => void
  onFirstInteract?: () => void
}

const PLAN_TRANSITION_SECONDS = 1.52
const ENTER_GLIDE_SECONDS = 1.55
const SEAT_GLIDE_SECONDS = 0.68
const MAX_YAW = 1.06 // ~60.7 deg left/right to sweep across both luminous fluted acoustic walls
const MIN_PITCH = -0.17 // ~-9.7 deg down toward foreground velvet headrests
const MAX_PITCH = 0.34 // ~+19.5 deg up toward paired recessed ceiling pinholes

function createCinemaEnvironment(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const envScene = new THREE.Scene()
  envScene.background = new THREE.Color(0.012, 0.011, 0.011)
  const panelGeo = new THREE.PlaneGeometry()
  const mats: THREE.MeshBasicMaterial[] = []
  const addLight = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    r: number,
    g: number,
    b: number
  ) => {
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), toneMapped: false })
    mats.push(mat)
    const mesh = new THREE.Mesh(panelGeo, mat)
    mesh.scale.set(w, h, 1)
    mesh.position.set(x, y, z)
    mesh.lookAt(0, 0, 0)
    envScene.add(mesh)
  }
  // Warm flanking champagne vertical light corridors + soft neutral cinema screen ahead
  addLight(-5.5, 1.4, 0, 2.4, 7.6, 2.6, 2.08, 1.46)
  addLight(5.5, 1.4, 0, 2.4, 7.6, 2.6, 2.08, 1.46)
  addLight(0, 1.8, -7, 8.6, 4.4, 1.15, 1.2, 1.28)
  addLight(0, 6.2, 0.8, 5.8, 3.2, 0.42, 0.35, 0.27)

  const pmrem = new THREE.PMREMGenerator(renderer)
  try {
    return pmrem.fromScene(envScene, 0.03, 0.1, 40)
  } finally {
    pmrem.dispose()
    panelGeo.dispose()
    mats.forEach((m) => m.dispose())
  }
}

export class CinemaScene {
  usable = true
  readonly loaded: Promise<void>
  private disposed = false
  private readonly opts: CinemaSceneOptions
  private readonly renderer!: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.12, 140)
  private readonly timer = new THREE.Timer()
  private raf = 0

  private readonly framing = new AuditoriumFraming()
  private readonly reflection = new StageReflection()
  private readonly sampler = new ScreenLightSampler()
  private environment!: THREE.WebGLRenderTarget
  private auditorium!: AuditoriumRig
  private post: CinemaPostPipeline | null = null

  private resizeObserver: ResizeObserver | null = null
  private listeners: Array<[EventTarget, string, EventListenerOrEventListenerObject]> = []

  /* ── Camera & View Mode State ── */
  private mode: CinemaViewMode = 'pov'
  private planTarget = 0
  private planProgress = 0
  private enterProgress = 0
  private seat: SeatCoord = DEFAULT_SEAT
  private hoveredSeat: SeatCoord | null = null

  private readonly currentEye = new THREE.Vector3()
  private readonly seatFromEye = new THREE.Vector3()
  private readonly seatToEye = new THREE.Vector3()
  private seatGlide = 1

  /* ── First-person head look-around & screen focus zoom ── */
  private readonly yawSpring = spring(0)
  private readonly pitchSpring = spring(0)
  private readonly parallaxX = spring(0)
  private readonly parallaxY = spring(0)
  private yawTarget = 0
  private pitchTarget = 0
  private zoomTarget = 0
  private zoom = 0
  private pointerNdc = new THREE.Vector2(2, 2)
  private dragging = false
  private dragPointerId: number | null = null
  private dragLastX = 0
  private dragLastY = 0
  private interacted = false

  /* ── House lights & screening ceremony ── */
  private projecting = false
  private manualDim = false
  private houseLights = 1
  private wallLed = 1
  private beamIntensity = 0
  private bootTimer: number | null = null
  private bootResolve: (() => void) | null = null

  private lastNotifiedKey = ''
  private lastSeatHighlight = -1

  constructor(opts: CinemaSceneOptions) {
    this.opts = opts
    this.mode = opts.initialMode ?? 'pov'
    this.planTarget = this.mode === 'plan' ? 1 : 0
    this.planProgress = this.planTarget
    this.enterProgress = opts.reducedMotion ? 1 : 0
    this.seat = clampSeat(opts.initialSeat ?? DEFAULT_SEAT)
    seatEyePosition(this.seat, this.currentEye)
    this.seatFromEye.copy(this.currentEye)
    this.seatToEye.copy(this.currentEye)

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance'
      })
    } catch (error) {
      console.warn('[picseal] WebGL unavailable, falling back to 2D screening view', error)
      this.usable = false
      this.disposed = true
      this.loaded = Promise.resolve()
      return
    }

    this.renderer = renderer
    this.timer.connect(document)
    // AgX filmic tone mapping yields velvety darks and creamy incandescent champagne highlights
    this.renderer.toneMapping = THREE.AgXToneMapping
    this.renderer.toneMappingExposure = 1.06
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.domElement.style.display = 'block'
    this.renderer.domElement.style.position = 'absolute'
    this.renderer.domElement.style.inset = '0'
    this.renderer.domElement.style.width = '100%'
    this.renderer.domElement.style.height = '100%'
    this.renderer.domElement.style.touchAction = 'none'
    opts.container.appendChild(this.renderer.domElement)

    this.scene.background = new THREE.Color('#040405')
    this.scene.fog = new THREE.Fog('#040405', 22, 58)

    this.environment = createCinemaEnvironment(this.renderer)
    this.scene.environment = this.environment.texture
    this.scene.environmentIntensity = 0.48

    this.auditorium = createAuditorium(opts.screenCanvas, this.reflection)
    this.scene.add(this.auditorium.root)

    try {
      this.post = createCinemaPostPipeline(
        this.renderer,
        this.scene,
        this.camera,
        opts.quality === 'high',
        opts.reducedMotion
      )
    } catch {
      this.post = null
    }

    this.bindEvents(opts.container)
    this.resize()
    this.syncCssMix()
    this.emitState(true)
    this.loaded = Promise.resolve()
    this.start()
  }

  /* ── Public Controls ── */

  getViewMode(): CinemaViewMode {
    return this.mode
  }

  getSeat(): SeatCoord {
    return { ...this.seat }
  }

  setViewMode(mode: CinemaViewMode): void {
    if (this.disposed || this.mode === mode) return
    this.mode = mode
    this.planTarget = mode === 'plan' ? 1 : 0
    if (this.opts.reducedMotion) {
      this.planProgress = this.planTarget
      this.syncCssMix()
    }
    if (mode === 'plan') {
      this.dragging = false
      this.zoomTarget = 0
    } else {
      this.hoveredSeat = null
      this.yawTarget = 0
      this.pitchTarget = 0
    }
    this.updateCursor()
    this.emitState(true)
  }

  setSeat(next: SeatCoord, immediate = false): void {
    if (this.disposed) return
    const clamped = clampSeat(next)
    if (clamped.row === this.seat.row && clamped.col === this.seat.col && !immediate) return
    this.seat = clamped
    this.seatFromEye.copy(this.currentEye)
    seatEyePosition(this.seat, this.seatToEye)
    if (immediate || this.opts.reducedMotion || this.mode === 'plan') {
      this.currentEye.copy(this.seatToEye)
      this.seatGlide = 1
    } else {
      this.seatGlide = 0
      this.yawTarget *= 0.22
      this.pitchTarget *= 0.22
    }
    this.auditorium.updateSelectedSeat(this.seat, this.hoveredSeat)
    this.emitState(true)
  }

  setHoveredSeat(seat: SeatCoord | null): void {
    if (this.disposed) return
    const clamped = seat ? clampSeat(seat) : null
    if (
      clamped?.row === this.hoveredSeat?.row &&
      clamped?.col === this.hoveredSeat?.col
    ) {
      return
    }
    this.hoveredSeat = clamped
    this.auditorium.updateSelectedSeat(this.seat, this.hoveredSeat)
  }

  resetLook(): void {
    if (this.disposed) return
    this.yawTarget = 0
    this.pitchTarget = 0
    this.zoomTarget = 0
    this.emitState(true)
  }

  setHouseDimmed(dimmed: boolean): void {
    if (this.disposed) return
    this.manualDim = dimmed
    this.emitState(true)
  }

  /**
   * Screening ceremony triggered when pressing Preview or Render:
   * dives into Seat POV if currently in overhead Plan view, recenters gaze,
   * and dims the house lights smoothly before playback starts.
   */
  bootProjector(): Promise<void> {
    if (this.disposed) return Promise.resolve()
    this.cancelBoot()
    const needsDive = this.mode === 'plan' || this.planProgress > 0.1
    if (needsDive) this.setViewMode('pov')
    this.yawTarget = 0
    this.pitchTarget = 0
    this.zoomTarget = 0
    if (this.opts.reducedMotion) {
      this.planProgress = 0
      this.syncCssMix()
      this.houseLights = 0.12
      this.wallLed = 0.3
      return Promise.resolve()
    }
    this.projecting = true
    this.emitState(true)
    const durationMs = needsDive ? 1380 : 680
    return new Promise((resolve) => {
      this.bootResolve = resolve
      this.bootTimer = window.setTimeout(() => {
        this.bootTimer = null
        const done = this.bootResolve
        this.bootResolve = null
        done?.()
      }, durationMs)
    })
  }

  private cancelBoot(): void {
    if (this.bootTimer !== null) {
      window.clearTimeout(this.bootTimer)
      this.bootTimer = null
    }
    if (this.bootResolve) {
      const done = this.bootResolve
      this.bootResolve = null
      done()
    }
  }

  setProjecting(value: boolean): void {
    if (this.disposed) return
    this.projecting = value
    if (!value) this.cancelBoot()
    this.markScreenDirty()
    this.emitState(true)
  }

  markScreenDirty(): void {
    if (this.disposed || !this.auditorium) return
    this.auditorium.screenTexture.needsUpdate = true
  }

  /** Retained for API compatibility with CinemaStage / Cinema lifecycle */
  setStripThumbs(_thumbs: CinemaSceneOptions['stripThumbs']): void {}
  setActiveStrip(_index: number): void {}
  resetQueue(_skip = 0): void {}
  setTheme(_theme: CinemaTheme, _animate: boolean): void {
    // Screening auditorium always maintains calibrated darkroom lighting.
  }

  /* ── Input Handling ── */

  private bindEvents(container: HTMLElement): void {
    const el = this.renderer.domElement

    const markInteracted = () => {
      if (this.interacted) return
      this.interacted = true
      this.opts.onFirstInteract?.()
    }

    this.on(el, 'pointerdown', (event) => {
      const e = event as PointerEvent
      if (this.mode !== 'pov' || this.planProgress > 0.25) return
      if (e.button !== 0) return
      this.dragging = true
      this.dragPointerId = e.pointerId
      this.dragLastX = e.clientX
      this.dragLastY = e.clientY
      el.setPointerCapture?.(e.pointerId)
      this.updateCursor()
      markInteracted()
    })

    this.on(el, 'pointermove', (event) => {
      const e = event as PointerEvent
      const rect = el.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        this.pointerNdc.set(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          -((e.clientY - rect.top) / rect.height) * 2 + 1
        )
      }
      if (!this.dragging || e.pointerId !== this.dragPointerId) return
      const dx = e.clientX - this.dragLastX
      const dy = e.clientY - this.dragLastY
      this.dragLastX = e.clientX
      this.dragLastY = e.clientY
      const sensitivity = 2.45 / Math.max(360, Math.min(rect.width, rect.height))
      this.yawTarget = THREE.MathUtils.clamp(this.yawTarget + dx * sensitivity, -MAX_YAW, MAX_YAW)
      this.pitchTarget = THREE.MathUtils.clamp(
        this.pitchTarget + dy * sensitivity * 0.65,
        MIN_PITCH,
        MAX_PITCH
      )
      this.emitState(false)
    })

    const endDrag = (event: Event) => {
      const e = event as PointerEvent
      if (!this.dragging || (this.dragPointerId !== null && e.pointerId !== this.dragPointerId)) return
      this.dragging = false
      if (this.dragPointerId !== null) {
        try {
          el.releasePointerCapture?.(this.dragPointerId)
        } catch {
          /* ignore */
        }
      }
      this.dragPointerId = null
      this.updateCursor()
    }

    this.on(el, 'pointerup', endDrag)
    this.on(el, 'pointercancel', endDrag)
    this.on(el, 'pointerleave', () => {
      this.pointerNdc.set(2, 2)
    })

    this.on(el, 'dblclick', () => {
      if (this.mode !== 'pov') return
      this.resetLook()
    })

    this.on(
      el,
      'wheel',
      (event) => {
        if (this.mode !== 'pov' || this.planProgress > 0.25) return
        event.preventDefault()
        const e = event as WheelEvent
        this.zoomTarget = THREE.MathUtils.clamp(this.zoomTarget - e.deltaY * 0.0012, 0, 1)
        markInteracted()
        this.emitState(false)
      },
      { passive: false }
    )

    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(container)
    this.updateCursor()
  }

  private on(
    target: EventTarget,
    type: string,
    fn: EventListenerOrEventListenerObject,
    options?: AddEventListenerOptions
  ): void {
    target.addEventListener(type, fn, options)
    this.listeners.push([target, type, fn])
  }

  private updateCursor(): void {
    if (!this.usable) return
    const el = this.renderer.domElement
    el.style.cursor = this.mode === 'plan' ? 'default' : this.dragging ? 'grabbing' : 'grab'
  }

  /* ── Per-Frame Simulation & Rendering ── */

  private update(dt: number, elapsed: number): void {
    const reduced = this.opts.reducedMotion

    // 1. Entrance settle glide
    if (this.enterProgress < 1) {
      this.enterProgress = reduced ? 1 : Math.min(1, this.enterProgress + dt / ENTER_GLIDE_SECONDS)
    }

    // 2. Overhead Plan <-> Seated POV crane spline progress
    if (this.planProgress !== this.planTarget) {
      if (reduced) {
        this.planProgress = this.planTarget
      } else {
        const dir = this.planTarget > this.planProgress ? 1 : -1
        this.planProgress = THREE.MathUtils.clamp(
          this.planProgress + (dir * dt) / PLAN_TRANSITION_SECONDS,
          0,
          1
        )
      }
      this.syncCssMix()
    }

    // 3. Seat-to-seat parabolic aisle glide in POV
    if (this.seatGlide < 1) {
      this.seatGlide = reduced ? 1 : Math.min(1, this.seatGlide + dt / SEAT_GLIDE_SECONDS)
      const e = smooth(this.seatGlide)
      this.currentEye.lerpVectors(this.seatFromEye, this.seatToEye, e)
      this.currentEye.y += Math.sin(e * Math.PI) * 0.15
    }

    // 4. Critically-damped head look-around & subtle idle parallax
    if (reduced) {
      this.yawSpring.value = this.yawTarget
      this.pitchSpring.value = this.pitchTarget
      this.parallaxX.value = 0
      this.parallaxY.value = 0
      this.zoom = this.zoomTarget
    } else {
      damp(this.yawSpring, this.yawTarget, 8.6, dt)
      damp(this.pitchSpring, this.pitchTarget, 8.6, dt)
      const hoverActive = !this.dragging && this.mode === 'pov' && Math.abs(this.pointerNdc.x) <= 1
      damp(this.parallaxX, hoverActive ? -this.pointerNdc.x * 0.02 : 0, 4.5, dt)
      damp(this.parallaxY, hoverActive ? this.pointerNdc.y * 0.013 : 0, 4.5, dt)
      this.zoom += (this.zoomTarget - this.zoom) * Math.min(1, dt * 6.5)
    }

    // 5. Apply curved camera framing
    this.framing.apply(this.camera, {
      planMix: this.planProgress,
      enterMix: this.enterProgress,
      eyePos: this.currentEye,
      yaw: this.yawSpring.value,
      pitch: this.pitchSpring.value,
      parallaxX: this.parallaxX.value,
      parallaxY: this.parallaxY.value,
      zoom: this.zoom
    })

    // 6. Real-time 3-zone screen color & luminance sampling
    this.sampler.sample(this.opts.screenCanvas, elapsed, dt)

    // 7. House-lights cinema dimming ceremony (lounge <-> dimmed screening)
    const dimmed = this.projecting || this.manualDim
    const targetHouse = this.mode === 'plan' ? 1.0 : dimmed ? 0.12 : 1.0
    const targetWall = this.mode === 'plan' ? 1.08 : dimmed ? 0.34 : 0.98
    const targetBeam = this.projecting && this.mode === 'pov' ? 1.0 : 0.0
    const lightRate = reduced ? 1 : Math.min(1, dt * 2.2)
    this.houseLights += (targetHouse - this.houseLights) * lightRate
    this.wallLed += (targetWall - this.wallLed) * lightRate
    this.beamIntensity += (targetBeam - this.beamIntensity) * lightRate

    // Subtle dark-adaptation exposure shift so dimmed screenings stay velvety & crisp
    const targetExposure = THREE.MathUtils.lerp(1.02, 1.09, this.houseLights)
    this.renderer.toneMappingExposure += (targetExposure - this.renderer.toneMappingExposure) * lightRate

    // 8. Push uniforms & dynamic lighting to the 3D auditorium
    const u = this.auditorium.uniforms
    u.uTime.value = reduced ? 0 : elapsed
    u.uHouseLights.value = this.houseLights
    u.uWallLed.value = this.wallLed
    u.uBeamIntensity.value = this.beamIntensity
    u.uScreenColorL.value.copy(this.sampler.left)
    u.uScreenColorC.value.copy(this.sampler.center)
    u.uScreenColorR.value.copy(this.sampler.right)
    u.uScreenLuma.value = this.sampler.luminance
    u.uAspect.value = this.opts.screenCanvas.width / Math.max(1, this.opts.screenCanvas.height)

    const ceilAlpha = this.framing.ceilingOpacity(this.planProgress)
    u.uCeilingOpacity.value = ceilAlpha
    this.auditorium.ceilingGroup.visible = ceilAlpha > 0.008
    this.auditorium.beamGroup.visible = this.beamIntensity > 0.008 && ceilAlpha > 0.25

    // Selected 3D seat highlight smoothly emerges in overhead plan & during dive/ascent
    const seatHighlight = smooth(THREE.MathUtils.clamp((this.planProgress - 0.05) / 0.32, 0, 1))
    u.uPlanHighlight.value = seatHighlight
    if (Math.abs(seatHighlight - this.lastSeatHighlight) > 0.004) {
      this.lastSeatHighlight = seatHighlight
      this.auditorium.updateSelectedSeat(this.seat, this.hoveredSeat)
    }

    // Calibrated dynamic 3-zone screen bounce lighting (true matte roughness keeps bounce silky & hotspot-free!)
    const lumaBoost = 0.56 + this.sampler.luminance * 1.25
    const bounceGain = this.projecting ? 1.3 : 0.96
    this.auditorium.lights.screenL.color.copy(this.sampler.left)
    this.auditorium.lights.screenC.color.copy(this.sampler.center)
    this.auditorium.lights.screenR.color.copy(this.sampler.right)
    this.auditorium.lights.screenL.intensity = 4.5 * lumaBoost * bounceGain
    this.auditorium.lights.screenC.intensity = 6.8 * lumaBoost * bounceGain
    this.auditorium.lights.screenR.intensity = 4.5 * lumaBoost * bounceGain
    this.auditorium.lights.houseAmbient.intensity = THREE.MathUtils.lerp(0.1, 0.2, this.houseLights)
    this.auditorium.lights.overheadKey.intensity = THREE.MathUtils.lerp(0.1, 0.22, this.planProgress)
    this.scene.environmentIntensity = THREE.MathUtils.lerp(0.22, 0.38, this.houseLights)

    this.renderer.domElement.toggleAttribute('data-zoomed', this.zoom > 0.08)
  }

  /**
   * Drives high-frequency 60fps overlay cross-dissolve directly via CSS custom
   * properties on the stage container, keeping the 2D/3D morph completely free
   * of React per-frame reconciliation overhead.
   */
  private syncCssMix(): void {
    const style = this.opts.container.style
    const p = this.planProgress
    // Reference-faithful choreography: 2D darkroom veil dissolves smoothly over the top 22%
    // of the dive, immediately revealing the glowing 3D flutes & 80 velvet chairs right underneath!
    const planOverlay = smooth(THREE.MathUtils.clamp((p - 0.78) / 0.22, 0, 1))
    const miniMap = 1 - smooth(THREE.MathUtils.clamp(p / 0.16, 0, 1))
    style.setProperty('--plan-mix', p.toFixed(4))
    style.setProperty('--plan-overlay', planOverlay.toFixed(4))
    style.setProperty('--mini-map', miniMap.toFixed(4))
  }

  private emitState(force: boolean): void {
    const gazeOffCenter = Math.abs(this.yawTarget) > 0.06 || Math.abs(this.pitchTarget) > 0.05
    const zoomed = this.zoomTarget > 0.06
    const houseDimmed = this.projecting || this.manualDim
    const key = `${this.mode}:${this.seat.row}:${this.seat.col}:${gazeOffCenter}:${zoomed}:${houseDimmed}`
    if (!force && key === this.lastNotifiedKey) return
    this.lastNotifiedKey = key
    this.opts.onStateChange?.({
      mode: this.mode,
      seat: { ...this.seat },
      gazeOffCenter,
      zoomed,
      houseDimmed
    })
  }

  private animate = (): void => {
    if (this.disposed) return
    this.raf = requestAnimationFrame(this.animate)
    this.timer.update()
    const dt = Math.min(this.timer.getDelta(), 0.05)
    const elapsed = this.timer.getElapsed()
    this.update(dt, elapsed)
    this.reflection.render(this.renderer, this.scene, this.camera, this.framing.currentTarget)
    if (this.post) {
      this.post.render(elapsed, this.planProgress, this.houseLights)
    } else {
      this.renderer.render(this.scene, this.camera)
    }
  }

  resize(): void {
    if (!this.usable) return
    const parent = this.renderer.domElement.parentElement
    if (!parent) return
    const w = parent.clientWidth
    const h = parent.clientHeight
    if (w < 1 || h < 1) return

    let dpr = Math.min(
      Math.max(window.devicePixelRatio, this.opts.quality === 'high' ? 1.25 : 1),
      this.opts.quality === 'high' ? 2.0 : 1.4
    )
    const maxPixels = 7.5e6
    if (w * dpr * h * dpr > maxPixels) dpr *= Math.sqrt(maxPixels / (w * dpr * h * dpr))

    this.renderer.setPixelRatio(dpr)
    this.renderer.setSize(w, h, false)
    this.post?.resize(w, h, dpr)
    this.reflection.resize(w, h)
    this.framing.resize(w / h)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    this.opts.onPlanLayout?.(this.framing.computePlanOverlayLayout())
  }

  start(): void {
    if (this.raf !== 0) return
    this.raf = requestAnimationFrame(this.animate)
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    if (!this.usable) return
    cancelAnimationFrame(this.raf)
    this.cancelBoot()
    this.timer.dispose()
    this.resizeObserver?.disconnect()
    for (const [target, type, fn] of this.listeners) target.removeEventListener(type, fn)
    this.listeners = []
    this.post?.dispose()
    this.post = null
    this.auditorium.dispose()
    this.reflection.dispose()
    this.sampler.dispose()
    this.environment.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    const parent = this.renderer.domElement.parentElement
    if (parent) parent.removeChild(this.renderer.domElement)
  }
}
