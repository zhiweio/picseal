/**
 * 放映室场景 —— 浮空投影仪器 + 顺时针循环队列（与 wall/ArchiveWallScene 同套生命周期骨架）。
 *
 * 深空雾景中一台 Eumig 高精放映机（本地参数化建模）浮空居左，镜头对准一面巨型
 * 吸光影院银幕。银幕外围保留深色布面尺度，中央只开启一块较小的真实投影窗口，
 * 由低频 GLSL 布面扰动模拟轻微空气流动。受映面为自发光幕面（引擎画布直出，所见即所录）。
 * 照片集为顺时针滑盘：队首（右端）逐张出队、
 * 沿弧绕银幕右侧滑入片门；放映中的帧驻留片门，换片时化作光影沿光路散去
 * （永不回队尾）；谢幕时整条作品集波浪式散尽。光锥与尘埃止步于幕面之前。
 */
import * as THREE from 'three'
import { createProjector, type ProjectorRig, LENS_LOCAL, EXIT_PUPIL, EXIT_RAIL } from './projector'
import {
  ProjectorFraming,
  CARD_POS,
  CARD_SCALE,
  PROJECTOR_POS,
  PROJECTOR_SCALE,
  STAGE_POS,
  CINEMA_SCREEN_WIDTH,
  CINEMA_SCREEN_HEIGHT,
  CINEMA_PROJECTION_WIDTH,
  CINEMA_PROJECTION_HEIGHT
} from './framing'
import { Darkroom, reflectedObject } from './darkroom'
import { createRhineEnvironment } from '../wall/environment'
import { configurePhotoGlass, createHeroPrintMaterial } from '../wall/materials'
import { CARD, PRINT, loadCaseTemplate, type CaseTemplate, type CaseSurface } from '../wall/card'
import { CardAppearance } from '../wall/glass'
import { SelectionLighting } from '../wall/lighting'
import { damp, smooth, spring, type Spring } from '../wall/motion'
import { ThemeTransition } from '../wall/theme-transition'
import { CINEMA_HEIGHT, CINEMA_WIDTH } from '../../core/cinema/timeline'

export type CinemaTheme = 'night' | 'day'
export type CinemaQuality = 'performance' | 'high'

export interface CinemaSceneOptions {
  container: HTMLElement
  /** 放映引擎的主画布——中央投影窗口纹理源，支持横幅/方形/竖屏 */
  screenCanvas: HTMLCanvasElement
  /** 胶片队列缩略图（时间轴顺序）；空数组则不建队列 */
  stripThumbs: Array<{ id: string; url: string }>
  theme: CinemaTheme
  quality: CinemaQuality
  reducedMotion: boolean
  onStripClick?: (index: number) => void
}

/* ── 布局常量（three 坐标）：受映卡为主角居中放大，放映机退左下，队列悬于上方深处 ── */
const RETURN_ARC_CTRL = new THREE.Vector3(-1.9, -0.88, 1.13)
const FOV = 29
const ENTER_SECONDS = 2.8
/** 队列出队飞行时长（幻灯片硬切换片瞬间的送片动效） */
const FLIGHT_SECONDS = 0.9
/** 队列 mini 卡基准缩放（photo-case 原生 4.45 宽 → ≈1.07） */
const FRAME_SCALE = 0.24
/** 片门驻留缩放（飞行末态，无缝衔接） */
const TUNGSTEN = new THREE.Color('#ffd78b')
const GATE_SCALE = 0.125
/** 光影消散时长 */
const DISSOLVE_SECONDS = 0.6

/**
 * 队列帧生命周期：queue（弧带槽位）→ flight（送入片门）→ gate（驻留被放映）
 * → dissolving（换片/谢幕时化作光影散去）→ gone。播放过的帧永不回队尾。
 */
type FramePhase = 'queue' | 'flight' | 'gate' | 'dissolving' | 'gone'

interface StripFrame {
  id: string
  group: THREE.Group
  photo: THREE.Mesh
  phase: FramePhase
  /** hover 抬升 */
  lift: Spring
  /** 剔除暗淡（-1）/常态（0） */
  targetLift: number
  /** 队列（重）显影的缩放（0→1） */
  spawn: Spring
  /** 出队飞行：从队首槽位滑入放映机片门 */
  flight: { from: THREE.Vector3; start: number } | null
  /** 光影消散：起点/起始缩放/起始时刻（含级联延迟） */
  dissolve: { from: THREE.Vector3; fromScale: number; start: number } | null
  /** 消散期间的克隆壳材质（共享壳不能逐帧 fade）：[mesh, 共享材质] */
  shellSwaps: Array<[THREE.Mesh, THREE.Material]>
}

export class CinemaScene {
  usable = true
  private disposed = false
  private readonly opts: CinemaSceneOptions
  private readonly renderer!: THREE.WebGLRenderer
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 120)
  private readonly clock = new THREE.Timer()
  private frame = 0
  readonly loaded!: Promise<void>
  private projectorYaw = 0
  private projectorPitch = 0
  private resizeObserver: ResizeObserver | null = null
  private listeners: Array<[EventTarget, string, EventListenerOrEventListenerObject]> = []

  private environment!: THREE.WebGLRenderTarget
  private darkroom!: Darkroom
  private hero!: THREE.SpotLight
  private readonly spill = { value: new THREE.Color('#24394b') }
  private readonly beams = new THREE.Group()
  private readonly beamUp = new THREE.Vector3(0, 1, 0)
  private beamLength = 1
  private stripVersion = 0
  private screenTexture: THREE.CanvasTexture | null = null
  private readonly screenBackdropUniforms = {
    uTime: { value: 0 },
    uMotion: { value: 0.55 }
  }
  /** 落地页同款：磨砂→清澈揭示 + 抬升调色板；光柱散射着色 */
  private readonly appearance = new CardAppearance()
  private projecting = false
  private beamMaterial: THREE.ShaderMaterial | null = null
  private dustMaterial: THREE.ShaderMaterial | null = null
  private hemi!: THREE.HemisphereLight
  private key!: THREE.DirectionalLight
  private selectionLighting: SelectionLighting | null = null

  private card: THREE.Group | null = null
  private cardPrint: THREE.Mesh | null = null
  private screenBounce: THREE.PointLight | null = null
  private gateLight: THREE.PointLight | null = null
  /** 放映光束主光：镜头 → 幕心，玻璃棱边的真实照明来源（放映时淡入） */
  private beamLight: THREE.SpotLight | null = null
  /** SelectionLighting 聚光的主题基准强度（放映时让位压暗） */
  private readonly spotBase = { value: 2200 }
  /** 银幕回波染色：低频采样引擎画布均色（8×8 离屏），让房间被电影"染"色 */
  private frameSampleCanvas: HTMLCanvasElement | null = null
  private frameSampleAt = 0
  private readonly frameSampleColor = new THREE.Color('#fff0e0')
  private projector: ProjectorRig | null = null
  private strips: StripFrame[] = []
  /** 循环队列：当前放映帧不在其中（它在幕上） */
  private queueIds: string[] = []
  private activeId: string | null = null
  private readonly raycaster = new THREE.Raycaster()
  private readonly pointerNdc = new THREE.Vector2(2, 2)
  private hovered = -1
  private activeStrip = -1
  private stripClick: ((index: number) => void) | null = null
  private pointerDownAt: { x: number; y: number; t: number } | null = null
  /** 主画面悬浮：滚轮推近的触发面（悬浮时 cursor = zoom-in） */
  private cardHovered = false
  /** 滚轮推近（0-1 归一化，悬浮时滚动调节，离开即回落） */
  private zoomTarget = 0
  private zoom = 0

  /** 相机轨道：入场 dolly + 轨道漂移 + 指针视差（临界阻尼） */
  private enterT = 0
  private readonly parallaxYaw = spring(0)
  private readonly parallaxElev = spring(0)
  private readonly framing = new ProjectorFraming()
  private readonly lensWorld = new THREE.Vector3()

  /* ── 开机仪式：放映机居中 → 启动（盘起转/片门灯白炽颤亮）→ 丝滑归位 → 开灯投影 ── */
  private bootPhase: 'idle' | 'enter' | 'boot' | 'return' = 'idle'
  private bootT = 0
  /** 开机期间接管双盘转速（电机惯性起步）；null = 常规转速 */
  private bootSpin: number | null = null
  /** 0=常规取景，1=舞台特写取景（对准居中的放映机） */
  private bootCamMix = 0
  private bootResolve: (() => void) | null = null
  private readonly projectorHome = PROJECTOR_POS.clone()
  /** 舞台位：画面中央、受映卡之前（卡退为背景） */
  private readonly projectorStage = STAGE_POS
  /** 片门灯珠（加色光晕）：白炽颤亮/放映常亮的可读光源 */
  private lampGlow: THREE.Sprite | null = null
  private musicLevel = 0
  private themeTransition: ThemeTransition | null = null

  private readonly tmpColor = new THREE.Color()
  private readonly tmpV = new THREE.Vector3()
  private readonly tmpV2 = new THREE.Vector3()

  constructor(opts: CinemaSceneOptions) {
    this.opts = opts
    this.stripClick = opts.onStripClick ?? null

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance'
      })
    } catch (error) {
      console.warn('[picseal] WebGL 不可用，放映室降级为平面展示', error)
      this.usable = false
      this.disposed = true
      return
    }
    this.renderer = renderer
    this.clock.connect(document)
    this.renderer.toneMapping = THREE.NoToneMapping
    this.renderer.transmissionResolutionScale = 1
    this.renderer.domElement.style.display = 'block'
    this.renderer.domElement.style.position = 'absolute'
    this.renderer.domElement.style.inset = '0'
    this.renderer.domElement.style.width = '100%'
    this.renderer.domElement.style.height = '100%'
    this.renderer.domElement.style.touchAction = 'none'
    opts.container.appendChild(this.renderer.domElement)

    // 夜配色与 land 完全一致（#07111f 深海军蓝）：玻璃透射需要背景有底色，
    // 纯黑背景会让磨砂玻璃读成"黑烟色"——land 通透感的一半来自这层夜蓝
    this.scene.background = new THREE.Color('#07111f')
    this.scene.fog = new THREE.Fog('#07111f', 9, 28)

    this.environment = createRhineEnvironment(this.renderer)
    this.scene.environment = this.environment.texture
    this.darkroom = new Darkroom(this.scene, this.spill, this.framing.screen)

    this.buildLights()
    this.scene.traverse((child) => {
      if (child instanceof THREE.Light) reflectedObject(child)
    })
    this.renderer.shadowMap.enabled = opts.quality === 'high'
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.shadowMap.autoUpdate = false

    this.setTheme(opts.theme, false)
    this.bind(opts.container)
    this.resize()
    this.loaded = this.loadScene()
    this.start()
  }

  /* ── 灯光：落地页同款 SelectionLighting（弹簧聚光 + 光柱散射）+ 放映机专属补光 ── */

  private buildLights(): void {
    // hemi 天/地色与 land 一致（地色给卡底那层冷蓝反光，不再是近黑）
    this.hemi = new THREE.HemisphereLight('#e2eeff', '#56708c', 0.3)
    this.scene.add(this.hemi)
    this.key = new THREE.DirectionalLight('#e5f0ff', 0.42)
    this.key.position.set(-6, 9, 5)
    this.scene.add(this.key)
    // 落地页的光影主角：弹簧跟随聚光 + 邻近散射（hemi/key/env 的主题值由其 setTheme 接管）
    this.selectionLighting = new SelectionLighting(this.scene)
    this.appearance.selectionLighting = this.selectionLighting

    // 冷侧逆光：勾出机身右缘高光轮廓。紧贴放映机右前低位（range 12）——
    // 悬于高处的队列弧带在射程外，不再被冷光打出滑动亮边。
    const rim = new THREE.PointLight('#b0d5ff', 13, 9, 2)
    rim.position.set(-3.7, 2.65, -3.2)
    this.scene.add(rim)
    // 机身专属软主光：从左前上方打亮塔身与盘面（半角收窄到 0.68，半影不扫队列）
    const hero = new THREE.SpotLight('#fff0dd', 47, 11, 0.68, 0.79, 2)
    hero.position.set(-4.7, 3.3, 3.7)
    hero.target.position.copy(PROJECTOR_POS).add(new THREE.Vector3(0, 0.4, 0))
    this.hero = hero
    hero.castShadow = true
    hero.shadow.mapSize.set(1024, 1024)
    hero.shadow.camera.near = 0.85
    hero.shadow.camera.far = 11
    hero.shadow.bias = -0.00013
    hero.shadow.normalBias = 0.004
    hero.shadow.radius = 2
    this.scene.add(hero, hero.target)
    // 机身前脸补光（静态点光：不随时间/相机移动，不会产生游走高光）
    const front = new THREE.PointLight('#fff2e4', 5, 7, 2)
    front.position.set(0.3, 2.3, 3.9)
    this.scene.add(front)
    // 片门暖光：帧被光吞没的位置
    const gate = new THREE.PointLight('#ffd9a0', 0, 5, 2)
    this.scene.add(gate)
    this.gateLight = gate
    // 放映光束主光：镜头 → 幕心的真实光路照明。只照玻璃与机身（幕面是
    // 自发光 MeshBasic，画面零干扰）；角度匹配近场锥体，放映时淡入。钨丝暖
    const beam = new THREE.SpotLight('#ffe3b8', 0, 0, 0.32, 0.6, 2)
    beam.castShadow = false
    this.scene.add(beam, beam.target)
    this.beamLight = beam
    // 片门灯珠：径向渐变加色光晕，挂在镜头前——白炽颤亮/放映常亮一眼可读
    const glowCanvas = document.createElement('canvas')
    glowCanvas.width = glowCanvas.height = 64
    const gctx = glowCanvas.getContext('2d')!
    const grad = gctx.createRadialGradient(32, 32, 0, 32, 32, 32)
    grad.addColorStop(0, 'rgba(255,244,216,1)')
    grad.addColorStop(0.35, 'rgba(255,212,148,0.55)')
    grad.addColorStop(1, 'rgba(255,188,116,0)')
    gctx.fillStyle = grad
    gctx.fillRect(0, 0, 64, 64)
    const glowTex = new THREE.CanvasTexture(glowCanvas)
    glowTex.colorSpace = THREE.SRGBColorSpace
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        opacity: 0
      })
    )
    glow.scale.setScalar(0.85)
    this.scene.add(glow)
    this.lampGlow = glow
  }

  /* ── 异步装配：影院银幕 + 放映机 + 光锥尘埃 + 循环队列 ── */

  private caseTemplate: Promise<CaseTemplate> | null = null

  private async loadScene(): Promise<void> {
    this.loadProjector()
    await this.buildCard()
    if (this.disposed) return
    this.buildBeam()
    if (this.opts.stripThumbs.length && !this.stripVersion) await this.buildStrip(this.opts.stripThumbs)
    this.opts.stripThumbs = []
  }

  /** 主银幕。放映状态使用真正的影院幕布，不复用档案墙相框作为主画面容器。 */
  private async buildCard(): Promise<void> {
    if (this.disposed) return
    const card = new THREE.Group()
    card.userData.cinemaScreen = true
    const screenWidth = CINEMA_PROJECTION_WIDTH
    const screenHeight = CINEMA_PROJECTION_HEIGHT
    const maskWidth = screenWidth + .14
    const maskHeight = screenHeight + .14
    const centerY = CARD.centerY
    // One large, dark acoustic screen wall. The projected image is deliberately
    // smaller than the wall, creating the scale of a premium giant-screen room.
    const backdropGeometry = new THREE.PlaneGeometry(CINEMA_SCREEN_WIDTH, CINEMA_SCREEN_HEIGHT, 48, 20)
    const backdropPositions = backdropGeometry.getAttribute('position')
    for (let i = 0; i < backdropPositions.count; i += 1) {
      const x = backdropPositions.getX(i) / (CINEMA_SCREEN_WIDTH / 2)
      backdropPositions.setZ(i, 0.055 * x * x)
    }
    backdropGeometry.computeVertexNormals()
    const backdropMaterial = new THREE.ShaderMaterial({
      uniforms: this.screenBackdropUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      vertexShader: `
        uniform float uTime;
        uniform float uMotion;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 p = position;
          float edge = smoothstep(.08, 1., abs(position.x) / ${CINEMA_SCREEN_WIDTH / 2});
          float waveA = sin(uTime * .48 + position.y * 2.2 + position.x * 1.15);
          float waveB = sin(uTime * .77 + position.y * 4.7 - position.x * 1.8);
          p.z += (waveA * .010 + waveB * .004) * (.25 + edge * .75) * uMotion;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uMotion;
        varying vec2 vUv;
        void main() {
          float edge = min(min(vUv.x, 1. - vUv.x), min(vUv.y, 1. - vUv.y));
          float fade = smoothstep(0., .105, edge);
          float fold = sin(vUv.x * 5.2 + sin(vUv.y * 2.4 + uTime * .12) * .5 + uTime * .06);
          float grain = sin(vUv.x * 71. + vUv.y * 47. + uTime * .04) * .0025;
          float shimmer = .97 + .03 * sin(uTime * .65 + vUv.x * 4.);
          vec3 velvet = vec3(.012, .018, .028) * (1. + .055 * fold) * shimmer;
          velvet += vec3(.0025, .005, .009) * uMotion;
          velvet += grain;
          gl_FragColor = vec4(velvet, fade * .66);
        }
      `
    })
    const backdrop = new THREE.Mesh(backdropGeometry, backdropMaterial)
    backdrop.position.set(0, centerY, -.1)
    backdrop.userData.screenBackdrop = true
    card.add(backdrop)

    const surround = new THREE.Mesh(
      new THREE.PlaneGeometry(maskWidth, maskHeight),
      new THREE.MeshPhysicalMaterial({
        color: '#010207',
        metalness: 0,
        roughness: .98,
        clearcoat: .06,
        clearcoatRoughness: .9
      })
    )
    surround.position.set(0, centerY, -.025)
    surround.userData.screenShell = true
    card.add(surround)

    const screenTexture = new THREE.CanvasTexture(this.opts.screenCanvas)
    screenTexture.colorSpace = THREE.SRGBColorSpace
    screenTexture.minFilter = THREE.LinearMipmapLinearFilter
    screenTexture.generateMipmaps = true
    screenTexture.anisotropy = 4
    this.screenTexture = screenTexture
    const screenMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: screenTexture },
        uAspect: { value: CINEMA_WIDTH / CINEMA_HEIGHT },
        uTime: { value: 0 },
        uMotion: { value: 0.5 }
      },
      vertexShader: `
        uniform float uTime;
        uniform float uMotion;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 p = position;
          float edge = smoothstep(0.08, 1.0, abs(position.x) / ${CINEMA_PROJECTION_WIDTH / 2});
          float waveA = sin(uTime * .54 + position.y * 2.8 + position.x * 1.3);
          float waveB = sin(uTime * .92 + position.y * 5.5 - position.x * 1.7);
          p.z += (waveA * .006 + waveB * .0025) * (.2 + edge * .8) * uMotion;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform float uAspect;
        varying vec2 vUv;
        void main() {
          const float screenAspect = 1.7777778;
          vec2 uv = vUv;
          float scale = uAspect < screenAspect ? uAspect / screenAspect : screenAspect / uAspect;
          if (uAspect < screenAspect) uv.x = (uv.x - .5) * scale + .5;
          else uv.y = (uv.y - .5) * scale + .5;
          if (uv.x < 0. || uv.x > 1. || uv.y < 0. || uv.y > 1.) {
            gl_FragColor = vec4(.006, .007, .011, 1.);
          } else {
            vec3 color = texture2D(uMap, uv).rgb;
            float vignette = 1. - .08 * smoothstep(.25, .8, length(vUv - .5));
            gl_FragColor = vec4(color * vignette, 1.);
          }
        }
      `,
      toneMapped: false
    })
    const screenGeometry = new THREE.PlaneGeometry(screenWidth, screenHeight, 32, 12)
    const screenPositions = screenGeometry.getAttribute('position')
    for (let i = 0; i < screenPositions.count; i += 1) {
      const x = screenPositions.getX(i) / (screenWidth / 2)
      screenPositions.setZ(i, 0.035 * x * x)
    }
    screenGeometry.computeVertexNormals()
    this.cardPrint = new THREE.Mesh(screenGeometry, screenMaterial)
    this.cardPrint.position.set(0, centerY, .035)
    this.cardPrint.userData.print = true
    card.add(this.cardPrint)

    const edge = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(-screenWidth / 2, -screenHeight / 2, .058),
        new THREE.Vector3(screenWidth / 2, -screenHeight / 2, .058),
        new THREE.Vector3(screenWidth / 2, screenHeight / 2, .058),
        new THREE.Vector3(-screenWidth / 2, screenHeight / 2, .058)
      ]),
      new THREE.LineBasicMaterial({ color: '#aeb9c6', transparent: true, opacity: .22, toneMapped: false })
    )
    edge.position.y = centerY
    edge.userData.screenEdge = true
    card.add(edge)
    card.scale.setScalar(CARD_SCALE)
    card.position.copy(CARD_POS)
    card.position.y -= CARD.centerY * CARD_SCALE
    this.scene.add(card)

    const bounce = new THREE.PointLight('#fff0e0', 0, 22, 2)
    bounce.position.copy(CARD_POS).add(new THREE.Vector3(0, 0, 1.4))
    this.scene.add(bounce)
    this.screenBounce = bounce
  }

  private disposeProjector(root: THREE.Group) {
    const maps = new Set<THREE.Texture>()
    root.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return
      node.geometry.dispose()
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
        for (const map of Object.values(material)) if (map instanceof THREE.Texture) maps.add(map)
        material.dispose()
      }
    })
    const decoded = new Set<ImageBitmap>()
    for (const map of maps) {
      if (typeof ImageBitmap !== 'undefined' && map.image instanceof ImageBitmap) decoded.add(map.image)
      map.dispose()
    }
    for (const image of decoded) image.close()
  }

  private loadProjector() {
    const rig = createProjector()
    const { root } = rig
    root.position.copy(PROJECTOR_POS)
    root.scale.setScalar(PROJECTOR_SCALE)
    // Aim around the actual optical centre. Euler YXZ keeps the base free of roll.
    for (let pass = 0; pass < 4; pass++) {
      this.lensWorld
        .copy(LENS_LOCAL)
        .multiplyScalar(PROJECTOR_SCALE)
        .applyQuaternion(root.quaternion)
        .add(PROJECTOR_POS)
      const target = this.tmpV.copy(CARD_POS).sub(this.lensWorld)
      this.projectorYaw = Math.atan2(target.x, target.z)
      this.projectorPitch = -Math.atan2(target.y, Math.hypot(target.x, target.z))
      root.rotation.set(this.projectorPitch, this.projectorYaw, 0, 'YXZ')
    }
    root.updateMatrixWorld()
    this.lensWorld.copy(LENS_LOCAL).applyMatrix4(root.matrixWorld)
    reflectedObject(root)
    this.scene.add(root)
    this.projector = rig
  }

  /* ── 光锥 + 尘埃（镜头 → 幕心，幕前收束） ── */

  private buildBeam(): void {
    // Build both coaxial cones in the optical carriage's local +Y direction.
    // The hinge tracks the screen when portrait layouts lift it above the reels.
    const start = new THREE.Vector3()
    const length = (this.beamLength = this.lensWorld.distanceTo(CARD_POS))
    const dir = this.beamUp
    const end = dir.clone().multiplyScalar(length)
    const mid = start.clone().lerp(end, 0.3)

    const uniforms = {
      uIntensity: { value: 0 },
      uCore: { value: 0 },
      uWarm: { value: new THREE.Color('#ffe8c4') }
    }
    // 收界：投影几何决定了"朝银幕汇聚"的任何元素在后段都会落入卡片的屏幕
    // 投影区 —— 锥体止于全程 60%、后段自 35% 起加速消散，视觉上是"镜头旁
    // 的光轴 + 近场薄雾"，不再斜穿卡片边缘、不再把光洒上画面
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(1.03, 0.097, length * 0.6, 64, 1, true),
      new THREE.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.FrontSide,
        vertexShader: /* glsl */ `
          varying vec2 vUvBeam;
          varying vec3 vNormalW;
          varying vec3 vViewDir;
          void main() {
            vUvBeam = uv;
            vNormalW = normalize(mat3(modelMatrix) * normal);
            vec4 world = modelMatrix * vec4(position, 1.0);
            vViewDir = normalize(cameraPosition - world.xyz);
            gl_Position = projectionMatrix * viewMatrix * world;
          }
        `,
        fragmentShader: /* glsl */ `
          varying vec2 vUvBeam;
          varying vec3 vNormalW;
          varying vec3 vViewDir;
          uniform float uIntensity;
          uniform vec3 uWarm;
          uniform float uCore;
          void main() {
            // 真实投影的薄雾：近镜头可见、后段过半即加速收束淡出（幕不泛光、不越卡面）
            float t=vUvBeam.y;
            float projected=clamp(dot(normalize(vNormalW),normalize(vViewDir)),0.,1.);
            float thickness=smoothstep(0.,.9,projected);
            float scatter=pow(thickness,mix(1.45,.85,uCore));
            float axial=exp(-t*mix(2.3,3.38,uCore));
            float approach=1.-smoothstep(.21,.82,t);
            float caustic=exp(-t*19.)*.72;
            float shaft=1.+.038*sin(48.*vUvBeam.x)+.09*cos(37.*vUvBeam.x);
            float alpha=(axial*approach*shaft+caustic)*scatter*uIntensity;
            gl_FragColor=vec4(uWarm,alpha*mix(.36,.805,uCore));
          }
        `
      })
    )
    beam.position.copy(mid)
    beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone())
    const coreMaterial = beam.material.clone()
    coreMaterial.uniforms.uIntensity = uniforms.uIntensity
    coreMaterial.uniforms.uCore!.value = 1
    coreMaterial.uniforms.uWarm!.value.set('#ffdfae')
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.058, length * 0.56, 48, 1, true),
      coreMaterial
    )
    core.position.copy(start).lerp(end, 0.28)
    core.quaternion.copy(beam.quaternion)
    this.beams.add(beam, core)
    this.scene.add(this.beams)
    this.beamMaterial = beam.material as THREE.ShaderMaterial
    // 放映光束主光锥角：覆盖整卡玻璃框（半对角 ~4.2 + 余量），幕面本体是
    // 自发光不受光——宽锥只照亮玻璃与机身，画面零干扰
    if (this.beamLight) this.beamLight.angle = Math.atan(4.7 / length)

    const count = 300
    const positions = new Float32Array(count * 3)
    const seeds = new Float32Array(count)
    const perpA = new THREE.Vector3(0, 0, 1).cross(dir).normalize()
    const perpB = dir.clone().cross(perpA).normalize()
    for (let i = 0; i < count; i += 1) {
      // 分布止步于光路前段（t ≤ 0.40，投影上完全落在卡片屏幕区外）、扩散半径
      // ≤ 0.55：尘埃只在镜头附近的近场光柱里浮动（真实放映的尘埃也集中在
      // 片门附近），不会飘成"画面上的 bokeh 污点"
      const t = 0.04 + 0.36 * Math.sqrt(Math.random())
      const radius = THREE.MathUtils.lerp(0.06, 0.55, t) * Math.sqrt(Math.random())
      const angle = Math.random() * Math.PI * 2
      const p = start
        .clone()
        .addScaledVector(dir, length * t)
        .addScaledVector(perpA, Math.cos(angle) * radius)
        .addScaledVector(perpB, Math.sin(angle) * radius)
      positions[i * 3] = p.x
      positions[i * 3 + 1] = p.y
      positions[i * 3 + 2] = p.z
      seeds[i] = Math.random()
    }
    const dustGeo = new THREE.BufferGeometry()
    dustGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1))
    const dust = new THREE.Points(
      dustGeo,
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uIntensity: { value: 0.45 },
          uWarm: { value: new THREE.Color('#ffe9c8') }
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: /* glsl */ `
          attribute float aSeed;
          uniform float uTime;
          varying float vTwinkle;
          void main() {
            vec3 p = position;
            p.y += sin(uTime * 0.22 + aSeed * 6.2831) * 0.12;
            p.x += sin(uTime * 0.16 + aSeed * 12.56) * 0.08;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_PointSize = (1.1 + 2.34 * fract(aSeed * 7.31)) * (16.0 / max(1.0, -mv.z));
            vTwinkle = 0.45 + 0.55 * sin(uTime * (0.5 + aSeed * 1.7) + aSeed * 40.0);
            gl_Position = projectionMatrix * mv;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uIntensity;
          uniform vec3 uWarm;
          varying float vTwinkle;
          void main() {
            float d = length(gl_PointCoord - vec2(0.5));
            float mask = 1.-smoothstep(.12,.5,d);
            gl_FragColor = vec4(uWarm, mask * vTwinkle * uIntensity * 0.3);
          }
        `
      })
    )
    dust.frustumCulled = false
    this.beams.add(dust)
    this.dustMaterial = dust.material as THREE.ShaderMaterial
  }

  /* ── 循环队列（顺时针滑盘逻辑）：mini photo-case 玻璃帧悬于幕上方深处 ── */

  /** 光路方向（buildBeam 时定）：光影消散的行进轴 */
  private readonly beamDir = new THREE.Vector3(0, 0, -1)

  /** Shared finishes for the miniature cases. */
  private stripShellMaterials: Map<string, THREE.MeshPhysicalMaterial> = new Map()

  private shellMaterial(surface: CaseSurface): THREE.MeshPhysicalMaterial {
    const hit = this.stripShellMaterials.get(surface)
    if (hit) return hit
    const material = new THREE.MeshPhysicalMaterial()
    configurePhotoGlass(surface, material)
    this.appearance.bindSurface(surface, material)
    this.stripShellMaterials.set(surface, material)
    return material
  }

  /** 队列弧带槽位（t ∈ [0,1]，t=0 左端 / t=1 右端）：悬于银幕上方深处，屏占小不遮幕 */
  private arcSlot(t: number, out: THREE.Vector3) {
    // Resolve the rising arc inside the viewfinder, in the space between the
    // top of the print and the timecode. Its centre recedes behind both ends.
    const z = 22.5 + 4.45 * Math.sin(Math.PI * t)
    const hudHeight = this.renderer.domElement.clientHeight
    const bend = THREE.MathUtils.lerp(0.252, 0.157, this.framing.portrait)
    const rise = THREE.MathUtils.lerp(0.131, 0.105, this.framing.portrait)
    const y = Math.max(rise, 65 / Math.max(310, hudHeight)) + bend * (t - 0.58) ** 2
    const span = z * Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5))
    return out
      .set((t - 0.5) * 1.746 * span * this.camera.aspect, (1 - 2 * y) * span, -z)
      .applyMatrix4(this.camera.matrixWorld)
  }

  private stripScale(t: number) {
    const z = 22.5 + 4.45 * Math.sin(Math.PI * t)
    const height = 2 * z * Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5))
    return (
      height *
      Math.min(
        0.063 / CARD.height,
        (0.78 * this.camera.aspect) / (CARD.width * Math.max(1, this.strips.length - 1))
      )
    )
  }

  /**
   * 顺时针传送带的槽位映射：队首（下一张放映）锚定弧带右端，其余帧向左依次
   * 排开；槽位固定不重铺 —— 帧逐格向右推进、队尾随消耗缩短，播放过的帧
   * 不回队（在片门化作光影散去），整条带子朝一个方向流转。
   */
  private queueSlot(k: number, total: number, out: THREE.Vector3): THREE.Vector3 {
    const t = total > 1 ? 1 - k / (total - 1) : 1
    return this.arcSlot(t, out)
  }

  private frameById(id: string): StripFrame | undefined {
    return this.strips.find((f) => f.id === id)
  }

  private async buildStrip(thumbs: CinemaSceneOptions['stripThumbs']): Promise<void> {
    const version = ++this.stripVersion
    this.clearStrip()
    if (thumbs.length === 0) return
    const template = await (this.caseTemplate ??= loadCaseTemplate())
    if (this.disposed || version !== this.stripVersion) return
    thumbs.forEach((thumb, index) => {
      const group = template.buildAssembly()
      for (const child of group.children) {
        const mesh = child as THREE.Mesh
        const surface = mesh.userData.surface as CaseSurface | undefined
        if (surface) {
          ;(mesh.material as THREE.Material).dispose()
          mesh.material = this.shellMaterial(surface)
        } else if (mesh.userData.print) {
          ;(mesh.material as THREE.Material).dispose()
          mesh.material = createHeroPrintMaterial(new THREE.Texture(), {
            texture: { value: null },
            mix: { value: 0 }
          })
        }
      }
      group.scale.setScalar(FRAME_SCALE)
      for (const mesh of group.children) mesh.position.y -= CARD.centerY
      // 顺时针：index 0（首张放映）在弧带右端（队首），依次向左排开
      this.queueSlot(index, thumbs.length, this.tmpV)
      group.position.add(this.tmpV)
      group.lookAt(0.3, 1.4, 9.6)
      this.scene.add(group)

      const photo = group.children.find((c) => c.userData.print) as THREE.Mesh
      this.strips.push({
        id: thumb.id,
        group,
        photo,
        phase: 'queue',
        lift: spring(0),
        targetLift: 0,
        spawn: spring(1),
        flight: null,
        dissolve: null,
        shellSwaps: []
      })
      this.loadPrint(photo, thumb.url, version)
    })
    this.queueIds = this.strips.map((f) => f.id)
    this.activeId = null
  }

  private loadPrint(photo: THREE.Mesh, url: string, version: number) {
    if (photo.userData.url === url || !url) return
    photo.userData.url = url
    new THREE.TextureLoader().load(url, (texture) => {
      if (this.disposed || version !== this.stripVersion || photo.userData.url !== url) {
        texture.dispose()
        return
      }
      texture.colorSpace = THREE.SRGBColorSpace
      const mat = photo.material as THREE.MeshLambertMaterial
      mat.map?.dispose()
      mat.map = texture
      mat.needsUpdate = true
      const source = texture.image as HTMLImageElement
      const ratio = source.width / source.height / (PRINT.width / PRINT.height)
      photo.scale.set(Math.min(1, ratio), Math.min(1, 1 / ratio), 1)
      photo.position.set(PRINT.x * (1 - photo.scale.x), -PRINT.y * photo.scale.y, 0)
    })
  }

  private clearStrip(): void {
    for (const frame of this.strips) {
      // 先还原共享壳（消散克隆壳随帧销毁）
      this.restoreShells(frame)
      this.scene.remove(frame.group)
      const { photo } = frame
      photo.geometry.dispose()
      const material = photo.material as THREE.MeshLambertMaterial
      material.map?.dispose()
      material.dispose()
    }
    this.strips = []
    this.queueIds = []
    this.activeId = null
  }

  /* ── 对外驱动面 ── */

  setProjecting(value: boolean): void {
    this.projecting = value
    if (!value && this.bootPhase !== 'idle') this.finishBoot(true)
    if (this.screenTexture) this.screenTexture.needsUpdate = true
  }

  /**
   * 开机仪式（预览放映的开场动效）：放映机滑到画面中央 → 电机起步、双盘起转、
   * 片门灯白炽颤亮 → 沿弧线丝滑归位左下角 → 亮灯投影。归位段内部即点亮
   * （beam/反弹光随归位淡入），resolve 时放映机已就位、灯已亮，引擎即刻上片。
   * reduced-motion 直接跳过。
   */
  bootProjector(): Promise<void> {
    if (this.disposed || this.opts.reducedMotion || !this.projector) return Promise.resolve()
    if (this.bootPhase !== 'idle') return Promise.resolve()
    return new Promise((resolve) => {
      this.bootResolve = resolve
      this.bootPhase = 'enter'
      this.bootT = 0
    })
  }

  private finishBoot(snapHome: boolean): void {
    this.bootPhase = 'idle'
    this.bootSpin = null
    this.bootCamMix = 0
    this.bootT = 0
    if (snapHome && this.projector) this.projector.root.position.copy(this.projectorHome)
    const resolve = this.bootResolve
    this.bootResolve = null
    resolve?.()
  }

  /** 开机仪式状态机（update 每帧驱动；时长 ≈ 0.85 + 2.1 + 1.5 = 4.45s） */
  private updateBoot(dt: number): void {
    if (this.bootPhase === 'idle') return
    const root = this.projector!.root
    const BOOT_ENTER = 0.85
    const BOOT_RUN = 2.1
    const BOOT_BACK = 1.5
    this.bootT += dt
    if (this.bootPhase === 'enter') {
      // 居中登台：ease-in-out 滑到画面中央，相机随之拉近
      const p = smooth(Math.min(1, this.bootT / BOOT_ENTER))
      root.position.lerpVectors(this.projectorHome, this.projectorStage, p)
      this.bootCamMix = p
      if (this.bootT >= BOOT_ENTER) {
        this.bootPhase = 'boot'
        this.bootT = 0
      }
      return
    }
    if (this.bootPhase === 'boot') {
      const p = Math.min(1, this.bootT / BOOT_RUN)
      // 电机惯性起步：先窜半拍再稳到巡航转速（轻微过冲回落）
      const spinUp = Math.min(1, p * 1.35)
      this.bootSpin = 2.4 * smooth(spinUp) * (1 + 0.22 * Math.exp(-p * 5) * Math.sin(p * 42))
      root.position.copy(this.projectorStage)
      this.bootCamMix = 1 - 0.06 * smooth(p)
      // 片门灯白炽启动：颤两下再稳住（钨丝升温的意象），灯珠同步明暗
      if (this.gateLight) {
        const warm = smooth(Math.min(1, p / 0.75))
        const flicker = p < 0.82 ? 0.22 + 0.78 * Math.abs(Math.sin(p * 34 + Math.sin(p * 11) * 1.6)) : 1
        this.gateLight.position.copy(this.lensWorldOf(this.tmpV))
        this.gateLight.intensity = 0.165 * warm * flicker
      }
      if (this.lampGlow) {
        const lamp = this.lampGlow.material as THREE.SpriteMaterial
        this.lampGlow.position.copy(this.lensWorldOf(this.tmpV))
        lamp.opacity = Math.min(1, (this.gateLight?.intensity ?? 0) / 0.19)
        this.lampGlow.scale.setScalar(0.75 + 0.55 * lamp.opacity)
      }
      if (this.bootT >= BOOT_RUN) {
        this.bootPhase = 'return'
        this.bootT = 0
        this.setProjecting(true) // 归位段亮灯：beam/反弹光/聚光让位随归位淡入
      }
      return
    }
    // return：沿三点弧线丝滑归位（先沉后升），相机拉回常规取景
    const p = smooth(Math.min(1, this.bootT / BOOT_BACK))
    const q = 1 - p
    this.tmpV
      .copy(this.projectorStage)
      .multiplyScalar(q * q)
      .addScaledVector(RETURN_ARC_CTRL, 2 * q * p)
      .addScaledVector(this.projectorHome, p * p)
    root.position.copy(this.tmpV)
    this.bootCamMix = 0.94 * q
    if (this.bootT >= BOOT_BACK) this.finishBoot(false)
  }

  /** 镜头的当前世界位（开机时放映机会移动，片门灯要跟着走） */
  private lensWorldOf(out: THREE.Vector3): THREE.Vector3 {
    if (!this.projector) return out.copy(this.lensWorld)
    return this.projector.barrel.localToWorld(out.copy(EXIT_PUPIL))
  }

  /** 引擎画布在场景外被更新（如待机海报）后，通知幕面纹理重传 */
  markScreenDirty(): void {
    if (this.screenTexture) this.screenTexture.needsUpdate = true
  }

  /** 引擎画布低频采样：8×8 均色 → 回波染色（与白混 55%，柔和不过饱和） */
  private sampleFrameColor(): void {
    const src = this.opts.screenCanvas
    if (!this.frameSampleCanvas) {
      this.frameSampleCanvas = document.createElement('canvas')
      this.frameSampleCanvas.width = this.frameSampleCanvas.height = 8
    }
    const ctx = this.frameSampleCanvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return
    try {
      ctx.drawImage(src, 0, 0, 8, 8)
      const data = ctx.getImageData(0, 0, 8, 8).data
      let r = 0
      let g = 0
      let b = 0
      const n = data.length / 4
      for (let i = 0; i < data.length; i += 4) {
        r += data[i]!
        g += data[i + 1]!
        b += data[i + 2]!
      }
      this.tmpColor.setRGB(r / n / 255, g / n / 255, b / n / 255, THREE.SRGBColorSpace)
      this.frameSampleColor.set('#dae6ff').lerp(this.tmpColor, 0.85)
    } catch {
      /* 画布不可读时保持上一帧染色 */
    }
  }

  /**
   * 队列驱动（顺时针滑盘）：photoIndex → 队首出队、送入片门；上一帧在片门处
   * 化作光影消散（永不回队尾）；-1 且已有帧上过幕 = 谢幕，整条作品集波浪式散去。
   */
  setActiveStrip(index: number): void {
    this.activeStrip = index
    if (index < 0) {
      if (this.activeId) this.dissolveAll()
      return
    }
    const frame = this.strips[index]
    if (!frame || frame.id === this.activeId) return
    const prev = this.activeId ? this.frameById(this.activeId) : undefined
    if (prev && prev !== frame) this.beginDissolve(prev)
    this.queueIds = this.queueIds.filter((id) => id !== frame.id)
    this.activeId = frame.id
    if (this.opts.reducedMotion) {
      frame.phase = 'gone'
      frame.group.visible = false
      return
    }
    if (frame.phase !== 'queue') {
      // 异常态复位（如重建后立即放映）：从队首槽位重新出队
      this.restoreShells(frame)
      frame.group.visible = true
      this.queueSlot(0, this.strips.length, this.tmpV)
      frame.group.position.copy(this.tmpV)
    }
    frame.phase = 'flight'
    frame.flight = { from: frame.group.position.clone(), start: this.clock.getElapsed() }
  }

  /** 谢幕清场：片门驻留帧即刻散去，剩余队列自队首向队尾波浪式化作光影 */
  private dissolveAll(): void {
    const gate = this.activeId ? this.frameById(this.activeId) : undefined
    if (gate) this.beginDissolve(gate)
    this.queueIds.forEach((id, k) => {
      const frame = this.frameById(id)
      if (frame) this.beginDissolve(frame, 0.12 + k * 0.08)
    })
    this.queueIds = []
    this.activeId = null
  }

  /** 单帧开始消散（delay 用于谢幕级联）；共享壳换克隆壳以支持独立淡出 */
  private beginDissolve(frame: StripFrame, delay = 0): void {
    if (frame.phase === 'gone' || frame.phase === 'dissolving') return
    if (this.opts.reducedMotion) {
      frame.phase = 'gone'
      frame.dissolve = null
      frame.group.visible = false
      return
    }
    frame.flight = null
    frame.phase = 'dissolving'
    frame.dissolve = {
      from: frame.group.position.clone(),
      fromScale: frame.group.scale.x,
      start: this.clock.getElapsed() + delay
    }
    frame.group.visible = true
    for (const child of frame.group.children) {
      const mesh = child as THREE.Mesh
      const surface = mesh.userData.surface as CaseSurface | undefined
      const shared = surface ? this.stripShellMaterials.get(surface) : undefined
      if (shared && mesh.material === shared) {
        const ghost = shared.clone()
        ghost.transparent = true
        ghost.emissive.set('#2a1d0c')
        mesh.material = ghost
        frame.shellSwaps.push([mesh, shared])
      } else if (mesh.userData.print) {
        ;(mesh.material as THREE.MeshLambertMaterial).transparent = true
      }
    }
  }

  /** 还原共享壳材质（销毁消散克隆壳） */
  private restoreShells(frame: StripFrame): void {
    for (const [mesh, shared] of frame.shellSwaps) {
      const ghost = mesh.material as THREE.Material | THREE.Material[] | undefined
      if (ghost && !Array.isArray(ghost) && ghost !== shared) ghost.dispose()
      mesh.material = shared
    }
    frame.shellSwaps = []
  }

  /** 重建整条队列（再次放映 / 中止复位）：全体归位、显影入场 */
  resetQueue(skip = 0): void {
    if (this.disposed) return
    this.queueIds = this.strips.slice(skip).map((f) => f.id)
    this.activeId = null
    this.strips.forEach((frame, k) => {
      this.restoreShells(frame)
      const print = frame.photo.material as THREE.MeshLambertMaterial
      print.transparent = false
      print.opacity = 1
      print.color.set('#ffffff')
      frame.phase = 'queue'
      frame.flight = null
      frame.dissolve = null
      frame.group.visible = k >= skip
      if (k < skip) frame.phase = 'gone'
      frame.spawn = spring(this.opts.reducedMotion ? 1 : 0)
      this.queueSlot(k, this.strips.length, this.tmpV)
      frame.group.position.copy(this.tmpV)
      frame.group.scale.setScalar(FRAME_SCALE * 0.4)
    })
  }

  setStripSelection(ids: Set<string>): void {
    for (const frame of this.strips) frame.targetLift = ids.has(frame.id) ? 0 : -1
  }

  setStripThumbs(thumbs: CinemaSceneOptions['stripThumbs']): void {
    if (this.disposed) return
    if (thumbs.length === this.strips.length && thumbs.every((t, i) => t.id === this.strips[i]?.id)) {
      thumbs.forEach((thumb, i) => this.loadPrint(this.strips[i]!.photo, thumb.url, this.stripVersion))
    } else void this.buildStrip(thumbs)
  }

  setMusicLevel(level: number): void {
    this.musicLevel = level
  }

  setTheme(theme: CinemaTheme, animate: boolean): void {
    if (!this.usable) return
    this.opts.theme = theme
    const night = theme === 'night'
    const targets = new ThemeTransition()
    // 放映室是暗室：昼/夜两档背景统一用 land 夜间底色（#07111f 深海军蓝）——
    // 玻璃透射需要背景有底色，纯黑/深灰黑都会把磨砂玻璃读成"黑烟色"
    targets.color(this.scene.background as THREE.Color, '#07111f')
    targets.color((this.scene.fog as THREE.Fog).color, '#07111f')
    targets.color(this.key.color, night ? '#e5f0ff' : '#dfe9ff')
    targets.number(this.scene, 'environmentIntensity', night ? 0.46 : 0.5)
    targets.number(this.hemi, 'intensity', night ? 0.46 : 0.52)
    targets.number(this.key, 'intensity', night ? 0.65 : 0.74)
    // 落地页同款主题联动：玻璃调色板 + hemi/key/env/弹簧聚光全部由两套系统驱动
    this.appearance.setTheme(theme, targets)
    this.selectionLighting?.setTheme(theme, targets, false)
    targets.number(this.spotBase, 'value', night ? 2200 : 2450)
    this.themeTransition = animate && !this.opts.reducedMotion ? targets : null
    if (!this.themeTransition) {
      targets.finish()
      if (this.card) this.appearance.apply(this.card, 1)
      if (this.selectionLighting) this.selectionLighting.spot.intensity = this.spotBase.value
    }
  }

  /* ── 交互 ── */

  private bind(container: HTMLElement): void {
    const el = this.renderer.domElement
    const point = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect()
      this.pointerNdc.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      )
    }
    this.on(el, 'pointermove', (event) => point(event as PointerEvent))
    this.on(el, 'pointerleave', () => {
      this.pointerNdc.set(2, 2)
      // 离开画布即退出悬浮，推近平滑回落
      this.cardHovered = false
      this.zoomTarget = 0
    })
    // 悬浮主画面 + 滚轮：受限推近（幅度钳制在 [0,1]，不遮放映机）
    this.on(
      el,
      'wheel',
      (event) => {
        if (!this.cardHovered) return
        event.preventDefault()
        const e = event as WheelEvent
        this.zoomTarget = THREE.MathUtils.clamp(this.zoomTarget - e.deltaY * 0.0011, 0, 1)
      },
      { passive: false }
    )
    this.on(el, 'pointerdown', (event) => {
      const e = event as PointerEvent
      this.pointerDownAt = { x: e.clientX, y: e.clientY, t: performance.now() }
    })
    this.on(el, 'pointerup', (event) => {
      const e = event as PointerEvent
      const down = this.pointerDownAt
      this.pointerDownAt = null
      if (!down) return
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y)
      if (moved < 6 && performance.now() - down.t < 600) {
        // Touch and stylus taps need no preceding pointermove or animation frame.
        point(e)
        this.updateHover()
        if (this.hovered >= 0) this.stripClick?.(this.hovered)
      }
    })
    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(container)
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

  private updateHover(): void {
    const candidates = this.strips.filter((f) => f.phase === 'queue')
    let next = -1
    if (candidates.length > 0) {
      this.raycaster.setFromCamera(this.pointerNdc, this.camera)
      const hits = this.raycaster.intersectObjects(
        candidates.map((s) => s.group),
        true
      )
      const hitId = hits.length > 0 ? hits[0]!.object.parent : null
      next = hits.length > 0 ? this.strips.findIndex((s) => s.group === hitId) : -1
    }
    // 主画面悬浮（队列未命中时才检测）：滚轮推近的触发面
    let cardHit = false
    if (next === -1 && this.card && this.bootPhase === 'idle') {
      this.raycaster.setFromCamera(this.pointerNdc, this.camera)
      cardHit = this.raycaster.intersectObject(this.card, true).length > 0
    }
    if (next !== this.hovered || cardHit !== this.cardHovered) {
      this.hovered = next
      this.renderer.domElement.style.cursor = next >= 0 ? 'pointer' : cardHit ? 'zoom-in' : 'default'
    }
    this.renderer.domElement.toggleAttribute('data-inspecting', cardHit)
    this.cardHovered = cardHit
    if (!cardHit) this.zoomTarget = 0
  }

  /* ── 帧循环 ── */

  private update(dt: number, time: number): void {
    const reduced = this.opts.reducedMotion

    // 开机仪式状态机（居中 → 启动 → 归位；相机/转速/片门灯由其接管）
    this.updateBoot(Math.max(dt, this.clock.getDelta()))
    if (this.projector) {
      const mix = smooth(this.bootCamMix)
      const pitch = THREE.MathUtils.lerp(this.projectorPitch, -0.108, this.framing.portrait)
      const yaw = THREE.MathUtils.lerp(this.projectorYaw, 1.828, this.framing.portrait)
      this.projector.root.rotation.set(pitch * (1 - mix), THREE.MathUtils.lerp(yaw, 1.06, mix), 0, 'YXZ')
    }

    // 入场 dolly + 指针视差（临界阻尼）。无永续轨道漂移——land 的相机在静止时
    // 纹丝不动，磨砂玻璃上的反射因此稳定不游走；场景的生命力来自放映本身。
    this.enterT = reduced ? 1 : Math.min(1, this.enterT + dt / ENTER_SECONDS)
    damp(
      this.parallaxYaw,
      reduced || Math.abs(this.pointerNdc.x) > 1 ? 0 : this.pointerNdc.x * 0.024,
      6,
      dt
    )
    damp(
      this.parallaxElev,
      reduced || Math.abs(this.pointerNdc.y) > 1 ? 0 : -this.pointerNdc.y * 0.18,
      6,
      dt
    )
    // 悬浮主画面滚轮推近（临界阻尼跟随；幅度受限——推太近巨卡会遮住放映机）
    this.zoom += (this.zoomTarget - this.zoom) * (reduced ? 1 : Math.min(1, dt * 5))
    const zoomE = smooth(this.zoom)
    this.appearance.view.set(this.parallaxYaw.value * 10, -this.parallaxElev.value * 10)
    this.framing.fit(
      this.camera,
      this.projector?.root ?? null,
      this.card,
      this.enterT,
      this.bootCamMix,
      zoomE,
      this.parallaxYaw.value,
      this.parallaxElev.value
    )
    if (this.screenBounce) {
      this.screenBounce.position.copy(this.framing.screen)
      this.screenBounce.position.z += 1.4
    }

    // Isolate the transport against the unlit backdrop during motor spin-up.
    const depth = -this.tmpV.copy(this.framing.screen).applyMatrix4(this.camera.matrixWorldInverse).z
    const fog = this.scene.fog as THREE.Fog
    const fade = smooth(this.bootCamMix * 1.53)
    fog.near = THREE.MathUtils.lerp(depth + 1.5, depth - 3.34, fade)
    fog.far = THREE.MathUtils.lerp(depth + 18, depth - 1.31, fade)

    // 放映模拟：双盘续转（放映提速）+ 对焦环慢旋 + 机身微振
    // 开机期间转速由 updateBoot 接管（电机惯性起步）；微振随启动而来
    const spin = reduced ? 0 : (this.bootSpin ?? (this.projecting ? 2.1 : 0.55))
    const booting = this.bootPhase === 'boot' || this.bootPhase === 'return'
    const vibe = (this.projecting || booting) && !reduced ? 0.004 * Math.sin(time * 46) : 0
    if (this.projector) {
      // The supply and take-up reels feed the same film at different radii.
      this.projector.reelSupply.rotation.z -= spin * dt * 0.8
      this.projector.reelTakeup.rotation.z += spin * dt
      // 开机时对焦环做一次校准快旋
      const focusSpin = (this.projecting ? 0.5 : 0.14) + (this.bootPhase === 'boot' ? 1.6 : 0)
      if (!reduced) this.projector.focusRing.rotation.z += focusSpin * dt
      this.projector.lens.emissive
        .copy(this.tmpColor.set('#235164'))
        .lerp(TUNGSTEN, 4.6 * (this.gateLight?.intensity ?? 0))
      this.projector.root.rotation.z = vibe
      this.hero.target.position.copy(this.projector.root.position)
      // 待机浮动只在不开机时叠加（开机各阶段的位姿由 updateBoot 驱动）
      if (this.bootPhase === 'idle') {
        this.projector.root.position.y =
          PROJECTOR_POS.y + (reduced ? 0 : 0.03 * Math.sin(time * 0.42 + 0.7))
      }
    }

    // 光锥 / 尘埃 / 聚光（待机克制——光锥经 Bokeh 模糊后极易糊成光斑）
    if (this.projector) {
      const { barrel, rest, relay } = this.projector
      const amount = this.framing.portrait * (1 - smooth(this.bootCamMix))
      relay.visible = amount > 0.008
      relay.scale.z = amount
      barrel.position.x = relay.position.x + amount * EXIT_RAIL
      if (this.framing.portrait > 0 || zoomE > 0.0001) {
        barrel.lookAt(this.framing.screen)
        barrel.quaternion.slerp(rest, smooth(this.bootCamMix))
      } else barrel.quaternion.copy(rest)
      this.lensWorldOf(this.lensWorld)
    }
    this.beams.visible = this.bootPhase === 'idle'
    if (this.beams.visible && this.projector) {
      this.beams.position.copy(this.lensWorld)
      this.beamDir.copy(this.framing.screen).sub(this.lensWorld)
      this.beams.scale.y = this.beamDir.length() / this.beamLength
      this.beams.quaternion.setFromUnitVectors(this.beamUp, this.beamDir.normalize())
    }
    const flicker = reduced ? 1 : 1 + this.musicLevel * 0.22 + Math.sin(time * 19.3) * 0.018
    if (this.beamMaterial) {
      const target = (this.projecting ? 0.97 : 0.32) * flicker
      this.beamMaterial.uniforms.uIntensity!.value +=
        (target - this.beamMaterial.uniforms.uIntensity!.value) * Math.min(1, dt * 4)
    }
    if (this.dustMaterial) {
      this.dustMaterial.uniforms.uTime!.value = reduced ? 0 : time
      const target = (this.projecting ? 0.395 : 0.128) * flicker
      this.dustMaterial.uniforms.uIntensity!.value +=
        (target - this.dustMaterial.uniforms.uIntensity!.value) * Math.min(1, dt * 4)
    }
    // 主卡聚光每帧跟随相机（与 land 墙面同构）：高光在视空间稳定，环绕/视差
    // 时整体平移而不游走。放映让位至 0.78：beamLight 承担事件照明后总玻璃
    // 亮度守恒（大幅让位会让播放态玻璃整卡发灰"黑板化"）
    if (this.card) this.selectionLighting?.update(this.card, this.camera, dt, true, reduced)
    if (this.selectionLighting) {
      const target = this.spotBase.value * (this.projecting ? 0.78 : 1)
      this.selectionLighting.spot.intensity +=
        (target - this.selectionLighting.spot.intensity) * Math.min(1, dt * 3)
    }
    if (this.screenBounce) {
      const screenMaterial = this.cardPrint?.material as THREE.ShaderMaterial | undefined
      if (screenMaterial?.uniforms.uAspect) {
        screenMaterial.uniforms.uAspect.value = this.opts.screenCanvas.width / this.opts.screenCanvas.height
      }
      if (screenMaterial?.uniforms.uTime) screenMaterial.uniforms.uTime.value = time
      if (screenMaterial?.uniforms.uMotion) {
        const target = reduced ? 0 : this.projecting ? 1 : 0.52
        screenMaterial.uniforms.uMotion.value += (target - screenMaterial.uniforms.uMotion.value) * Math.min(1, dt * 2.4)
      }
      this.screenBackdropUniforms.uTime.value = time
      const backdropMotion = reduced ? 0 : this.projecting ? 1 : 0.58
      this.screenBackdropUniforms.uMotion.value +=
        (backdropMotion - this.screenBackdropUniforms.uMotion.value) * Math.min(1, dt * 2.4)
      const target = this.projecting ? 15 : 6
      this.screenBounce.intensity += (target - this.screenBounce.intensity) * Math.min(1, dt * 3)
      // 银幕回波随影片染色：低频采样引擎画布均色（与白混 55% 防过饱和）——
      // 真实放映厅里房间会被银幕"染"成当前画面的颜色，队列相框随之泛微光
      if (time - this.frameSampleAt > 0.6) {
        this.frameSampleAt = time
        this.sampleFrameColor()
      }
      this.spill.value.lerp(this.frameSampleColor, Math.min(1, dt * 2))
      this.screenBounce.color.lerp(this.frameSampleColor, Math.min(1, dt * 2))
    }
    // 片门灯：开机 boot 段由 updateBoot 直接驱动（白炽颤亮），其余走常规淡入；
    // 灯珠（加色光晕）始终跟随镜头，放映时常亮
    if (this.gateLight && this.bootPhase !== 'boot') {
      const target = this.projecting ? 0.19 : 0
      this.gateLight.position.copy(this.lensWorld)
      this.gateLight.intensity += (target - this.gateLight.intensity) * Math.min(1, dt * 5)
    }
    if (this.lampGlow && this.bootPhase !== 'boot') {
      const lamp = this.lampGlow.material as THREE.SpriteMaterial
      this.lampGlow.position.copy(this.lensWorld)
      const target = this.projecting ? 0.5 : 0
      lamp.opacity += (target - lamp.opacity) * Math.min(1, dt * 4)
      this.lampGlow.scale.setScalar(0.75 + 0.25 * lamp.opacity)
    }
    // 放映光束主光：镜头 → 幕心的真实光路（玻璃棱边亮线的来源）；位置永远
    // 跟随镜头（开机归位途中即已点亮），强度随放映淡入。色温偏钨丝暖
    if (this.beamLight) {
      this.beamLight.position.copy(this.lensWorld)
      this.beamLight.target.position.copy(this.framing.screen)
      const target = this.projecting ? 18 : 0
      this.beamLight.intensity += (target - this.beamLight.intensity) * Math.min(1, dt * 4)
    }

    this.updateHover()
    this.updateQueue(dt, time)
    if (this.card) this.card.visible = fade < 0.999
    for (const frame of this.strips) if (frame.phase !== 'gone') frame.group.visible = fade < 0.999

    if (this.themeTransition) {
      if (this.themeTransition.update(performance.now() / 1000)) this.themeTransition = null
      if (this.card) this.appearance.apply(this.card, 1)
    }
  }

  /**
   * 队列动效（顺时针滑盘）：槽位固定、帧逐格向队首（右端）推进；出队帧沿弧线
   * 绕银幕右侧滑入片门；放映中的帧驻留片门（微缩嵌在镜头前，随机身微振）；
   * 换片/谢幕的帧化作光影沿光路散去。无每帧 bob 摆动——队列像 land 的货架
   * 一样平静，只在真正的事件里动。
   */
  private updateQueue(dt: number, time: number): void {
    const reduced = this.opts.reducedMotion
    const total = this.strips.length
    const lerp = 1 - Math.exp(-6 * dt)

    // 队列槽位推进（指数平滑 = 临界阻尼手感）
    this.queueIds.forEach((id, k) => {
      const frame = this.frameById(id)
      if (!frame) return
      this.queueSlot(k, total, this.tmpV)
      frame.group.position.lerp(this.tmpV, reduced || this.bootPhase !== 'idle' ? 1 : lerp)
      if (!reduced) damp(frame.spawn, 1, 5, dt)
      const t = 1 - k / Math.max(1, total - 1)
      frame.group.lookAt(this.camera.position)
      frame.group.rotateY((0.52 - t) * 0.94)
      frame.group.rotateZ((0.66 - t) * 0.21)
      this.styleFrame(frame, this.stripScale(t), reduced, dt)
    })

    // 出队飞行 / 片门驻留（同一时刻至多一帧）
    const active = this.activeId ? this.frameById(this.activeId) : undefined
    if (active) {
      if (active.phase === 'flight' && active.flight) {
        const p = Math.min(1, (time - active.flight.start) / FLIGHT_SECONDS)
        const e = smooth(p)
        // 控制点：槽位与片门之间偏右抬升的弧顶（顺时针 sweep，绕银幕右侧入场）
        this.tmpV.copy(active.flight.from).lerp(this.lensWorld, 0.45)
        this.tmpV.x += 1.9
        this.tmpV.y += 0.9
        const a = this.tmpV2.copy(active.flight.from).lerp(this.tmpV, e)
        active.group.position.copy(a.lerp(this.lensWorld, e))
        active.group.scale.setScalar(FRAME_SCALE * (1 - (1 - GATE_SCALE) * e))
        const mat = active.photo.material as THREE.MeshLambertMaterial
        mat.color.lerp(this.tmpColor.set('#ffe8c8'), Math.min(1, dt * 6 * e))
        if (p >= 1) {
          active.flight = null
          active.phase = 'gate'
        }
      } else if (active.phase === 'gate') {
        // 片门驻留：胶片正被放映——微缩卡紧贴镜头片门（偏移必须极小：
        // 透视下沿光轴走 0.5+ 就会"悬浮"到画面中央喧宾夺主），随机身微振
        this.lensWorldOf(this.tmpV)
        this.tmpV.addScaledVector(this.beamDir, 0.046)
        const jitter = reduced ? 0 : 0.004 * Math.sin(time * 46)
        active.group.position.set(this.tmpV.x, this.tmpV.y + jitter, this.tmpV.z)
        active.group.scale.setScalar(FRAME_SCALE * GATE_SCALE)
        const mat = active.photo.material as THREE.MeshLambertMaterial
        mat.color.lerp(this.tmpColor.set('#ffe8c8'), Math.min(1, dt * 4))
      }
    }

    // 光影消散：暖白化 → 沿光路轻扬 → 透明归零（级联帧到点前保持原位）
    for (const frame of this.strips) {
      if (frame.phase !== 'dissolving' || !frame.dissolve) continue
      if (time < frame.dissolve.start) continue
      const e = smooth(Math.min(1, (time - frame.dissolve.start) / DISSOLVE_SECONDS))
      frame.group.position.copy(frame.dissolve.from).addScaledVector(this.beamDir, 0.9 * e)
      frame.group.position.y += 0.25 * e
      frame.group.scale.setScalar(frame.dissolve.fromScale * (1 + 0.18 * e))
      const mat = frame.photo.material as THREE.MeshLambertMaterial
      mat.color.lerp(this.tmpColor.set('#fff3dc'), Math.min(1, dt * 8))
      mat.opacity = 1 - e
      for (const [mesh] of frame.shellSwaps) {
        ;(mesh.material as THREE.MeshPhysicalMaterial).opacity = 1 - e
      }
      if (e >= 1) {
        frame.phase = 'gone'
        frame.dissolve = null
        frame.group.visible = false
        this.restoreShells(frame)
        mat.transparent = false
        mat.opacity = 1
        mat.color.set('#ffffff')
      }
    }
  }

  /** 队列帧样式：hover 抬升 / 剔除暗淡 / 显影缩放（无呼吸 bob） */
  private styleFrame(frame: StripFrame, scale: number, reduced: boolean, dt: number): void {
    let liftTarget = 0
    let colorTarget = '#ffffff'
    if (frame.targetLift < 0) {
      liftTarget = -0.06
      colorTarget = '#3d4350'
    }
    const stripIndex = this.strips.indexOf(frame)
    if (stripIndex === this.hovered) liftTarget = 0.18
    if (reduced) frame.lift = spring(liftTarget)
    else damp(frame.lift, liftTarget, 9, dt)
    frame.group.position.y += frame.lift.value * Math.min(1, dt * 6)
    const mat = frame.photo.material as THREE.MeshLambertMaterial
    mat.color.lerp(this.tmpColor.set(colorTarget), Math.min(1, dt * 6))
    const spawnScale = 0.4 + 0.6 * frame.spawn.value
    frame.group.scale.setScalar(scale * (1 + Math.max(0, frame.lift.value) * 2.9) * spawnScale)
  }

  private animate = (): void => {
    if (this.disposed) return
    cancelAnimationFrame(this.frame)
    this.frame = requestAnimationFrame(this.animate)
    this.clock.update()
    const dt = Math.min(this.clock.getDelta(), 0.05)
    this.update(dt, this.clock.getElapsed())
    this.renderer.shadowMap.needsUpdate = this.renderer.shadowMap.enabled
    this.darkroom.reflect(
      this.renderer,
      this.scene,
      this.camera,
      this.framing.target,
      this.projector?.root ?? null,
      this.bootCamMix
    )
    this.renderer.render(this.scene, this.camera)
  }

  /* ── 尺寸与生命周期 ── */

  resize(): void {
    if (!this.usable) return
    const parent = this.renderer.domElement.parentElement
    if (!parent) return
    const w = parent.clientWidth
    const h = parent.clientHeight
    if (w < 1 || h < 1) return
    let ratio = Math.min(Math.max(window.devicePixelRatio, this.opts.quality === 'high' ? 1.25 : 1), 1.6)
    const megapixels = w * ratio * h * ratio
    const MP_BOUND = 8.3e6
    if (megapixels > MP_BOUND) ratio *= Math.sqrt(MP_BOUND / megapixels)
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(w, h, false)
    this.darkroom.resize(w, h)
    this.camera.aspect = w / h
    this.framing.resize(this.camera.aspect)
    this.camera.updateProjectionMatrix()
  }

  start(): void {
    if (this.frame !== 0) return
    this.frame = requestAnimationFrame(this.animate)
  }

  dispose(): void {
    if (this.disposed) return
    if (!this.usable) {
      this.disposed = true
      return
    }
    this.disposed = true
    cancelAnimationFrame(this.frame)
    this.finishBoot(false)
    this.clock.dispose()
    this.hero.shadow.dispose()
    if (this.projector) {
      this.scene.remove(this.projector.root)
      this.disposeProjector(this.projector.root)
      this.projector = null
    }
    this.resizeObserver?.disconnect()
    for (const [target, type, fn] of this.listeners) target.removeEventListener(type, fn)
    this.listeners = []
    void this.caseTemplate?.then(
      (template) => template.dispose(),
      () => {}
    )
    this.caseTemplate = null
    this.screenTexture?.dispose()
    this.frameSampleCanvas = null
    if (this.lampGlow) {
      this.lampGlow.material.map?.dispose()
      this.lampGlow.material.dispose()
      this.scene.remove(this.lampGlow)
      this.lampGlow = null
    }
    if (this.card) {
      this.scene.remove(this.card)
      this.cardPrint?.geometry.dispose()
      this.appearance.dispose(this.card)
    }
    this.clearStrip()
    // Once the screen is assembled, CardAppearance owns the shared strip materials.
    if (!this.card) for (const material of this.stripShellMaterials.values()) material.dispose()
    this.stripShellMaterials.clear()
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
        obj.geometry.dispose()
        const material = obj.material
        if (material instanceof THREE.Material) material.dispose()
      }
    })
    this.appearance.release()
    this.darkroom.dispose()
    this.environment.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    const parent = this.renderer.domElement.parentElement
    if (parent) parent.removeChild(this.renderer.domElement)
  }
}
