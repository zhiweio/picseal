/**
 * 影像档案墙场景 —— 交互与动效完整移植 Rhine-Music-Demo 音乐路径（MIT，© LBEILC / RonaldDeng）：
 * 焦点导航（shoulder/laneFocus/columnCamera/rail 四轨弹簧驱动整面墙滑动跟焦）
 * + 波场位移（进场扫描波 / 静止肩 / 涟漪 / 无交互漂移）+ 玻璃揭示（decryption → clarity）
 * + 59° 斜侧长焦取景 + archiveFraming 响应式 + 倾斜焦平面与光圈采样。
 * 卡片几何来自 art/build_photo_case.py 生成的 GLB（五表面分层玻璃壳）。
 */
import * as THREE from 'three'
import { createRhineEnvironment, rackFloor } from './environment'
import { ArchiveOptics } from './optics'
import {
  archiveWave,
  bell,
  columnStrength,
  damp,
  idleWave,
  musicSelectionWave,
  rippleEnvelope,
  returnStep,
  settlingWave,
  smooth,
  spring,
  type Spring
} from './motion'
import {
  ARRAY_AIM,
  ARCHIVE_DISTANCE,
  ARCHIVE_ELEVATION,
  ARCHIVE_SPAN,
  ARCHIVE_YAW,
  DETAIL_DISTANCE,
  DETAIL_ELEVATION,
  DETAIL_SPAN,
  DETAIL_YAW,
  MUSIC_ALBUM_SWITCH_RATE,
  MusicCameraMotion,
  MusicPlacementMotion,
  MusicPresentation,
  RAIL_REST,
  musicArchiveTracksSettled
} from './camera'
import {
  BASE_Y,
  CARD,
  PRINT,
  printGeometry,
  INSPECTION_LIFT,
  PREVIEW_LIFT,
  loadCaseTemplate,
  type CaseTemplate
} from './card'
import { CardAppearance } from './glass'
import { SelectionLighting } from './lighting'
import { configurePhotoGlass, createHeroPrintMaterial, createPrintMaterial } from './materials'
import { CoverAtlas, ATLAS_PAGE_CAPACITY } from './atlas'
import { DecryptionController } from './decryption'
import { archiveFraming, musicArchiveOffset, swipeDirection, viewportLayout } from './viewport'
import { ThemeTransition } from './theme-transition'

export interface WallProof {
  url: string
  photoRect: import('@/core/render').RenderedGeometry['photoRect']
}

export interface WallItem {
  id: string
  url: string
  model?: string
  params?: string
  date?: string
}

export interface WallSceneOptions {
  container: HTMLElement
  items: WallItem[]
  getProof?: (itemIndex: number) => WallProof | undefined
  reducedMotion: boolean
  theme: 'night' | 'day'
  quality: 'high' | 'performance'
  /** 检视卡可见性（进入 placing / 离开 returning 时触发） */
  onSelect: (index: number | null) => void
  /** 浏览焦点变化（元数据预取用，不驱动 DOM 卡显隐） */
  onSelection?: (index: number, lane: number, row: number) => void
  onSealed?: (index: number) => void
  onSealError?: (index: number) => void
  onUnavailable?: () => void
  /** 悬停卡变化（null = 离开；桌面端用于提前预取详情卡元数据） */
  onHover?: (index: number | null) => void
  onClear?: () => void
}

const POOL_LANES = 9
const DEPTH_ROWS = 48
const LANE_SPACING = 5.2
const ROW_SPACING = 0.62
const LANE_CENTER = (POOL_LANES - 1) / 2
const ROW_CENTER = (DEPTH_ROWS - 1) / 2
const FLOOR_Y = -4.63
const WALL_CAPACITY = POOL_LANES * DEPTH_ROWS

interface Cell {
  lane: number
  row: number
  item: number
}

interface Pulse {
  lane: number
  row: number
  time: number
}

interface OutgoingCopy {
  group: THREE.Group
  cell: Cell
  lift: Spring
  returnY: number | null
  manualYaw: number
  clarity: number
}

const cellKey = (cell: Cell) => cell.lane * 100 + cell.row
const sameCell = (a: Cell, b: Cell) => a.lane === b.lane && a.row === b.row
const ease = smooth

export class ArchiveWallScene {
  /** WebGL 不可用时为 false：场景为空壳，所有方法安全 no-op */
  readonly usable: boolean = true
  private renderer!: THREE.WebGLRenderer
  private optics!: ArchiveOptics
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(34, 16 / 9, 5, 300)
  private cameraAim = new THREE.Vector3()
  private musicCamera = new MusicCameraMotion()
  private musicPlacement = new MusicPlacementMotion()
  private musicPresentation = new MusicPresentation()
  private decryption = new DecryptionController()
  private clock = new THREE.Timer()
  private opts: WallSceneOptions
  private disposed = false
  private loaded = false

  private appearance = new CardAppearance()
  private selectionLighting!: SelectionLighting
  private caseTemplate: CaseTemplate | null = null
  /** 墙面实例：每个 GLB 表面一个 InstancedMesh（固定批次） */
  private shellInstances: THREE.InstancedMesh[] = []
  /** 印刷面实例按图集页拆分（每页独立材质/纹理 + coverTile 实例属性） */
  private coverPages: Array<{
    mesh: THREE.InstancedMesh
    material: THREE.MeshLambertMaterial
    cells: number[]
  }> = []
  private atlas!: CoverAtlas
  private itemUrls!: string[]
  private cells: Cell[] = []

  private model: THREE.Group | null = null
  private modelPrint: THREE.Mesh | null = null
  private heroTexture: THREE.Texture | null = null
  private heroItem: number | null = null
  private heroSource = ''
  private outgoing: OutgoingCopy[] = []

  private selectedCell: Cell = { lane: LANE_CENTER, row: Math.round(ROW_CENTER), item: 0 }
  private selectedItem = 0
  private musicNavigationLift = false
  private pendingPulse: Cell | null = null
  private pulses: Pulse[] = []
  /** 两段式打开的延迟抽出计时器 */
  private pendingOpen: number | null = null

  // 四轨：shoulder=行焦点，laneFocus=列焦点，columnCamera=横向轨道，rail=纵深轨道
  private shoulder: Spring = spring(0)
  private laneFocus: Spring = spring(0)
  private columnCamera: Spring = spring(0)
  private rail: Spring = spring(0)
  private lift: Spring = spring(0)
  private rotation = 0
  private targetRotation = 0
  private returnY: number | null = null
  private targetDetail = 0
  private detail = 0

  private reveal = 0
  private targetReveal = 0
  private scanTime = 22
  private scanBlend = 1
  private idleGain = 0
  private pulseGain = 1
  private lastInteraction = -10
  private musicLevel = 0
  private themeTransition: ThemeTransition | null = null

  private pointer = new THREE.Vector2(0, 0)
  private cursor = new THREE.Vector2(0, 0)
  private raycaster = new THREE.Raycaster()
  private hoveredCell: Cell | null = null
  /** 已上报的悬停卡（去重，onHover 只在变化时触发） */
  private hoverItem: number | null = null
  /** 指针跟随波：波心（格位连续值）与幅度，鼠标悬浮滑动时波浪追随指针 */
  private pointerRow: Spring = spring(0)
  private pointerLane: Spring = spring(0)
  private pointerAmp: Spring = spring(0)
  private pointerRowTarget = 0
  private pointerLaneTarget = 0
  private pointerAmpTarget = 0
  /** 悬浮卡片微抬（cells index → spring） */
  private hoverLifts = new Map<number, Spring>()
  private layoutKind = 'desktop'
  private coarsePointer = false

  private frame = 0
  private visibilityObserver?: IntersectionObserver
  private readonly lifetime = new AbortController()
  private readonly upgraded = new Set<number>()
  private atlasDirty = false
  private resizeObserver: ResizeObserver | null = null
  private listeners: Array<[EventTarget, string, EventListenerOrEventListenerObject]> = []
  private hemi!: THREE.HemisphereLight
  private key!: THREE.DirectionalLight
  private environment!: THREE.WebGLRenderTarget
  private grid!: ReturnType<typeof rackFloor>
  private readonly seal = { texture: { value: null as THREE.Texture | null }, mix: { value: 0 } }
  private sealStart = -1
  private sealGeneration = 0
  private floor!: THREE.Mesh
  private readonly dummy = new THREE.Object3D()
  private readonly tmpV = new THREE.Vector3()
  private cellField = new Float32Array(0)
  private cellSlope = new Float32Array(0)
  private wheelAccum = 0
  private wheelTime = 0

  constructor(opts: WallSceneOptions) {
    this.opts = opts

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: false,
        alpha: false,
        powerPreference: 'high-performance'
      })
    } catch (error) {
      console.warn('[picseal] WebGL 不可用，照片墙降级为静态展示', error)
      this.usable = false
      this.disposed = true
      return
    }
    this.renderer = renderer
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.shadowMap.autoUpdate = false
    this.renderer.toneMapping = THREE.NoToneMapping
    this.renderer.transmissionResolutionScale = 1
    this.renderer.domElement.style.display = 'block'
    this.renderer.domElement.style.position = 'absolute'
    this.renderer.domElement.style.inset = '0'
    this.renderer.domElement.style.width = '100%'
    this.renderer.domElement.style.height = '100%'
    this.renderer.domElement.style.touchAction = 'pan-y'
    opts.container.appendChild(this.renderer.domElement)

    this.scene.background = new THREE.Color('#eae5e1')
    this.scene.fog = new THREE.Fog('#eae5e1', 22, 47)

    // 相机初始即取档案位姿与目标焦距：弹簧从正确值起阻尼，
    // 避免 34°→3° 的长收敛在节流页面上把"铺面"效果拉成微型墙
    const initialDirection = new THREE.Vector3(
      -Math.sin(ARCHIVE_YAW) * Math.cos(ARCHIVE_ELEVATION),
      Math.sin(ARCHIVE_ELEVATION),
      Math.cos(ARCHIVE_YAW) * Math.cos(ARCHIVE_ELEVATION)
    )
    this.camera.position.copy(ARRAY_AIM).addScaledVector(initialDirection, ARCHIVE_DISTANCE)
    this.camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(ARCHIVE_SPAN / (2 * ARCHIVE_DISTANCE)))
    this.camera.lookAt(ARRAY_AIM)
    this.cameraAim.copy(ARRAY_AIM)

    // IBL：transmission 玻璃没有环境贴图就是死玻璃
    this.environment = createRhineEnvironment(this.renderer)
    this.scene.environment = this.environment.texture

    this.itemUrls = opts.items.map((i) => i.url)
    this.atlas = new CoverAtlas(this.renderer.capabilities.maxTextureSize, opts.items.length)
    this.selectionLighting = new SelectionLighting(this.scene)
    this.appearance.selectionLighting = this.selectionLighting

    // 有界静态网格：9 列 × 48 行（行主序，index = row * POOL_LANES + lane），物品循环填充
    for (let row = 0; row < DEPTH_ROWS; row += 1)
      for (let lane = 0; lane < POOL_LANES; lane += 1)
        this.cells.push({ lane, row, item: (row * POOL_LANES + lane) % opts.items.length })

    this.hemi = new THREE.HemisphereLight('#fffaf5', '#b4a18c', 0.65)
    this.scene.add(this.hemi)
    this.key = new THREE.DirectionalLight('#fff7ed', 1.4)
    this.key.position.set(-6, 14, -5)
    this.key.castShadow = true
    this.key.shadow.mapSize.set(2048, 2048)
    this.key.shadow.camera.left = -16
    this.key.shadow.camera.right = 16
    this.key.shadow.camera.top = 15
    this.key.shadow.camera.bottom = -15
    this.key.shadow.camera.near = 0.1
    this.key.shadow.camera.far = 60
    this.key.shadow.normalBias = 0.035
    this.key.shadow.bias = -0.00015
    this.key.shadow.radius = 4
    this.scene.add(this.key)
    const fill = new THREE.DirectionalLight('#ffffff', 0.6)
    fill.position.set(7, 8, -10)
    this.scene.add(fill)

    this.grid = rackFloor(LANE_SPACING, ROW_SPACING, POOL_LANES)
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), this.grid.material)
    this.floor.rotation.x = -Math.PI / 2
    this.floor.position.y = FLOOR_Y
    this.floor.receiveShadow = true
    this.scene.add(this.floor)

    this.optics = new ArchiveOptics(this.renderer, opts.quality === 'high')
    this.key.shadow.intensity = 0.49

    this.coarsePointer = window.matchMedia('(pointer: coarse)').matches
    this.bind(opts.container)
    this.resize()
    void this.init()
  }

  /* ── 初始化 ── */

  private async init(): Promise<void> {
    try {
      this.caseTemplate = await loadCaseTemplate()
      if (this.disposed) {
        this.caseTemplate.dispose()
        return
      }
      this.buildWall()
      this.loaded = true
      this.setTheme(this.opts.theme)
      // 初始焦点：中心格（轨道直接对齐，无开场摆动）
      const centerCell = this.cells[Math.round(ROW_CENTER) * POOL_LANES + Math.round(LANE_CENTER)]!
      this.selectedCell = { ...centerCell }
      this.selectedItem = centerCell.item
      this.shoulder = spring(this.selectedCell.row)
      this.laneFocus = spring(this.selectedCell.lane)
      this.columnCamera = spring(this.cellPosition(this.selectedCell).x)
      this.rail = spring(RAIL_REST - this.cellPosition(this.selectedCell).z)
      this.model!.position.copy(this.cellPosition(this.selectedCell))
      this.loadHeroTexture(centerCell.item)
      this.opts.onSelection?.(centerCell.item, centerCell.lane, centerCell.row)
      this.pendingPulse = { ...centerCell }
      this.targetReveal = 1
      this.musicPresentation.request('archive')
      this.lastInteraction = this.clock.getElapsed()
      this.start()
    } catch (error) {
      if (this.disposed) return
      console.warn('[picseal] 照片墙初始化失败', error)
      this.dispose()
      this.opts.onUnavailable?.()
    }
  }

  private buildWall(): void {
    const count = this.cells.length
    this.cellField = new Float32Array(count)
    this.cellSlope = new Float32Array(count)
    for (const part of this.caseTemplate!.parts) {
      const material = new THREE.MeshPhysicalMaterial()
      configurePhotoGlass(part.surface, material)
      const inst = new THREE.InstancedMesh(part.geometry, material, count)
      inst.userData.photoShell = true
      inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      inst.castShadow = part.surface === 'Optical_Diffuser'
      inst.receiveShadow = true
      inst.frustumCulled = false
      inst.visible = false
      this.shellInstances.push(inst)
      this.scene.add(inst)
      // 选中卡调色板（high 档）：prepare() 为实体卡克隆出带揭示着色器的独立材质
      const high = new THREE.MeshPhysicalMaterial()
      configurePhotoGlass(part.surface, high)
      this.appearance.register(part.surface, high, material)
    }

    // 印刷面：按图集页分组实例化
    const pageCells: number[][] = Array.from({ length: this.atlas.pageCount }, () => [])
    this.cells.forEach((cell, i) => {
      const page = Math.min(this.atlas.pageCount - 1, Math.floor(cell.item / ATLAS_PAGE_CAPACITY))
      pageCells[page]!.push(i)
    })
    const printGeoProto = printGeometry()
    this.coverPages = pageCells.map((cells, page) => {
      const geo = printGeoProto.clone()
      const tiles = new Float32Array(cells.length * 4)
      geo.setAttribute('coverTile', new THREE.InstancedBufferAttribute(tiles, 4))
      const material = createPrintMaterial(this.atlas.textureOf(page)!, (shader) =>
        this.selectionLighting.shadePrint(shader)
      )
      const mesh = new THREE.InstancedMesh(geo, material, Math.max(1, cells.length))
      mesh.frustumCulled = false
      mesh.count = cells.length
      mesh.receiveShadow = true
      mesh.visible = false
      this.scene.add(mesh)
      return { mesh, material, cells }
    })
    printGeoProto.dispose()

    // 选中实体卡（常驻，换选时克隆快照为返回副本）
    this.model = this.caseTemplate!.buildAssembly()
    this.appearance.prepare(this.model)
    this.appearance.apply(this.model, 0)
    this.modelPrint = this.model.children.find((c) => c.userData.print) as THREE.Mesh
    ;(this.modelPrint.material as THREE.Material).dispose()
    this.heroTexture = emptyMount()
    this.modelPrint.material = createHeroPrintMaterial(this.heroTexture, this.seal, (shader) =>
      this.selectionLighting.shadePrint(shader)
    )
    this.model.visible = false
    this.model.position.copy(this.cellPosition(this.selectedCell))
    this.scene.add(this.model)
  }

  /* ── 图集填充 ── */

  private async fillAtlas(): Promise<void> {
    // Resolve the visible shoulder first. The same photo may occupy multiple rack cells.
    const distance = (cell: Cell) => Math.hypot((cell.lane - LANE_CENTER) * 4, cell.row - ROW_CENTER)
    const slots = new Set([...this.cells].sort((a, b) => distance(a) - distance(b)).map((c) => c.item))
    const queue = slots.values()
    const load = async () => {
      for (const index of queue) {
        if (this.disposed) return
        if (!this.upgraded.has(index)) await this.loadTile(index, this.itemUrls[index]!, false)
      }
    }
    await Promise.all(Array.from({ length: 4 }, load))
  }

  private async loadTile(index: number, url: string, sealed: boolean): Promise<void> {
    try {
      const response = await fetch(url, { signal: this.lifetime.signal })
      if (!response.ok || this.disposed) return
      const bitmap = await createImageBitmap(await response.blob())
      try {
        if (this.disposed || (!sealed && this.upgraded.has(index))) return
        this.atlas.set(index, bitmap)
        if (sealed) this.upgraded.add(index)
        this.atlasDirty = true
      } finally {
        bitmap.close()
      }
    } catch {
      // An unavailable original leaves a transparent mount. Preserve any previous tile.
    }
  }

  private syncCoverTiles(): void {
    for (const { mesh, cells } of this.coverPages) {
      const attr = mesh.geometry.getAttribute('coverTile') as THREE.InstancedBufferAttribute
      const array = attr.array as Float32Array
      cells.forEach((cellIndex, local) => {
        const tile = this.atlas.tileOf(this.cells[cellIndex]!.item)
        if (!tile) return
        array[local * 4] = tile.offsetX
        array[local * 4 + 1] = tile.offsetY
        array[local * 4 + 2] = tile.scaleX
        array[local * 4 + 3] = tile.scaleY
      })
      attr.needsUpdate = true
    }
  }

  /** 水印实渲完成后原位重绘图集瓦片（产品自我演示） */
  upgradeItem(itemIndex: number, url: string): void {
    if (this.disposed) return
    void this.loadTile(itemIndex, url, true)
    if (this.opts.getProof && this.heroItem === itemIndex) this.loadHeroTexture(itemIndex)
  }

  /* ── 主题 ── */

  setTheme(theme: 'night' | 'day', animate = false): void {
    if (!this.usable) return
    this.opts.theme = theme
    const targets = new ThemeTransition()
    const background = theme === 'night' ? '#07111f' : '#eae5e1'
    targets.color(this.scene.background as THREE.Color, background)
    targets.color((this.scene.fog as THREE.Fog).color, background)
    targets.color(
      (this.floor.material as THREE.MeshStandardMaterial).color,
      theme === 'night' ? '#0b1828' : '#d8c9b9'
    )
    targets.number(this.optics.night, 'value', theme === 'night' ? 1 : 0)
    targets.number(this.scene, 'environmentIntensity', theme === 'night' ? 0.72 : 0.58)
    targets.color(this.key.color, theme === 'night' ? '#e5f0ff' : '#fff7ed')
    targets.number(this.key, 'intensity', theme === 'night' ? 1.45 : 1.35)
    targets.color(this.hemi.color, theme === 'night' ? '#e2eeff' : '#fffaf5')
    targets.color(this.hemi.groundColor, theme === 'night' ? '#56708c' : '#b4a18c')
    targets.number(this.hemi, 'intensity', theme === 'night' ? 0.78 : 0.68)
    this.appearance.setTheme(theme, targets)
    this.selectionLighting.setTheme(theme, targets)
    this.themeTransition = animate && !this.opts.reducedMotion && this.loaded ? targets : null
    if (!this.themeTransition) targets.finish()
  }

  /* ── 音频律动挂钩 ── */

  setMusicLevel(level: number): void {
    this.musicLevel = level
  }

  beatPulse(strength = 1): void {
    if (this.disposed || this.opts.reducedMotion) return
    this.pulses.push({
      lane: this.selectedCell.lane,
      row: this.selectedCell.row,
      time: this.clock.getElapsed()
    })
    this.pulses = this.pulses.slice(-6)
    this.lift.velocity += 0.5 * strength
  }

  /* ── 选择与导航 ── */

  private cellPosition(cell: Cell): THREE.Vector3 {
    return this.tmpV
      .set((cell.lane - LANE_CENTER) * LANE_SPACING, BASE_Y, (cell.row - ROW_CENTER) * ROW_SPACING)
      .clone()
  }

  private cellAt(lane: number, row: number): Cell | null {
    if (lane < 0 || lane >= POOL_LANES || row < 0 || row >= DEPTH_ROWS) return null
    return this.cells[row * POOL_LANES + lane] ?? null
  }

  setMode(mode: 'hidden' | 'archive' | 'detail'): void {
    if (this.pendingOpen !== null) {
      window.clearTimeout(this.pendingOpen)
      this.pendingOpen = null
    }
    if (mode !== 'detail') this.clearSeal()
    this.musicPresentation.request(mode)
    if (mode === 'detail') this.decryption.enter(this.scanBlend > 0.9 && this.decryption.clarity > 0.999)
    else this.decryption.leave()
    if (mode === 'hidden') this.decryption.select()
    if (mode !== 'archive') this.pendingPulse = null
    if (mode === 'detail') this.opts.onSelect(this.selectedItem)
    else if (mode === 'archive') this.opts.onSelect(null)
    if (mode === 'detail' || mode === 'archive') this.lastInteraction = this.clock.getElapsed()
  }

  /** 检视态直接跳选（detail→detail 9 速快切：轨道移动，不重放 placement） */
  switchAlbum(itemIndex: number, cell: Cell): void {
    if (!this.loaded || !this.musicPresentation.placed) return
    this.musicNavigationLift = true
    this.select(itemIndex, cell)
    this.decryption.enter(this.decryption.clarity > 0.999)
    this.pendingPulse = null
    this.opts.onSelect(itemIndex)
  }

  /** DOM 层关闭检视（关闭按钮 / 面板事件） */
  exitDetail(): void {
    if (this.musicPresentation.holdsDetail) this.setMode('archive')
  }

  private clearSeal() {
    this.sealGeneration++
    this.seal.texture.value?.dispose()
    this.seal.texture.value = null
    this.seal.mix.value = 0
    this.sealStart = -1
  }

  focusLane(lane: number) {
    if (!this.loaded || this.musicPresentation.placed) return
    const cell = this.cellAt(lane, this.selectedCell.row)
    if (cell) this.select(cell.item, cell)
  }

  /** 仅在检视同一张照片时显影，切换会使未完成的加载失效。 */
  presentSeal(itemIndex: number, url: string): void {
    if (this.disposed || !this.loaded) return
    if (this.selectedItem !== itemIndex || !this.musicPresentation.placed) return
    const generation = ++this.sealGeneration
    void new THREE.TextureLoader()
      .loadAsync(url)
      .then((t) => {
        if (
          this.disposed ||
          generation !== this.sealGeneration ||
          this.selectedItem !== itemIndex ||
          !this.musicPresentation.placed
        ) {
          t.dispose()
          return
        }
        this.seal.texture.value?.dispose()
        this.seal.texture.value = this.fitPrintTexture(t)
        this.sealStart = performance.now()
        if (!this.opts.reducedMotion) this.lift.velocity -= 0.16
      })
      .catch(() => {
        if (!this.disposed && generation === this.sealGeneration) this.opts.onSealError?.(itemIndex)
      })
  }

  select(itemIndex: number, cell: Cell): void {
    if (!this.loaded) return
    if (!this.musicPresentation.placed) this.musicNavigationLift = false
    this.lastInteraction = this.clock.getElapsed()
    const changed = !sameCell(cell, this.selectedCell)
    if (changed) this.musicPresentation.selectionChanged()
    if (changed && this.model && this.lift.value > 0.0001) {
      // 抬起中的旧卡克隆为返回副本：带着当前 lift/旋转/清晰度回到槽位
      const group = this.model.clone(true)
      this.appearance.prepare(group, this.appearance.halfPrint.clone())
      this.appearance.apply(group, this.detail)
      this.appearance.setClarity(group, this.decryption.clarity)
      const print = group.children.find((c) => c.userData.print) as THREE.Mesh | undefined
      if (print) this.snapshotPrint(print)
      this.scene.add(group)
      this.outgoing.push({
        group,
        cell: { ...this.selectedCell },
        lift: { ...this.lift },
        returnY: this.rotation !== 0 ? group.position.y : null,
        manualYaw: this.rotation,
        clarity: this.decryption.clarity
      })
      this.lift.value = 0
      this.lift.velocity = 0
    }
    if (changed) this.clearSeal()
    this.selectedCell = cell
    this.selectedItem = cell.item
    if (changed) {
      this.decryption.select()
      this.rotation = 0
      this.targetRotation = 0
      this.returnY = null
      this.opts.onSelection?.(cell.item, cell.lane, cell.row)
    }
    // 选回一张正在返回途中的卡：接管其状态，不重播
    const returning = this.outgoing.findIndex((o) => sameCell(o.cell, cell))
    if (returning >= 0) {
      const o = this.outgoing[returning]!
      this.lift = { ...o.lift }
      this.rotation = o.manualYaw
      this.returnY = o.returnY
      this.decryption.select(o.clarity)
      this.scene.remove(o.group)
      this.appearance.dispose(o.group)
      this.outgoing.splice(returning, 1)
    }
    if (this.musicNavigationLift && this.musicPresentation.placed) {
      // 检视导航移动的是货架本身；浏览涟漪会在固定检视机位下重新引入竖向晃动
      this.pendingPulse = null
    } else {
      this.pendingPulse = { ...cell }
    }
    this.targetRotation = 0
    this.loadHeroTexture(cell.item)
  }

  /** 方向键 / 滑动 / 滚轮导航：邻格步进（边界钳制） */
  navigate(axis: 'lane' | 'row', direction: 1 | -1): void {
    if (!this.loaded) return
    const lane = axis === 'lane' ? this.selectedCell.lane + direction : this.selectedCell.lane
    const row = axis === 'row' ? this.selectedCell.row + direction : this.selectedCell.row
    const next = this.cellAt(lane, row)
    if (!next || sameCell(next, this.selectedCell)) return
    this.lastInteraction = this.clock.getElapsed()
    if (this.musicPresentation.placed) this.switchAlbum(next.item, next)
    else this.select(next.item, next)
  }

  private setHeroTexture(texture: THREE.Texture) {
    this.heroTexture?.dispose()
    this.heroTexture = texture
    const material = this.modelPrint!.material as THREE.MeshLambertMaterial
    material.map = texture
  }

  private loadHeroTexture(itemIndex: number): void {
    // Personal archives persist only small proxies. In a live session we can
    // reuse the untouched photo area of the worker's banner before sealing it.
    const proof = this.opts.getProof?.(itemIndex)
    const url = proof?.url ?? this.itemUrls[itemIndex] ?? ''
    if (this.heroItem === itemIndex && this.heroSource === url) return
    if (this.heroItem !== itemIndex) {
      const preview = this.upgraded.has(itemIndex) ? undefined : this.atlas.previewOf(itemIndex)
      this.setHeroTexture(preview ?? emptyMount())
    }
    this.heroItem = itemIndex
    this.heroSource = url
    void new THREE.TextureLoader()
      .loadAsync(url)
      .then((t) => {
        if (this.disposed || this.heroItem !== itemIndex || this.heroSource !== url) {
          t.dispose()
          return
        }
        this.setHeroTexture(this.fitPrintTexture(t, proof?.photoRect))
      })
      .catch(() => {
        if (
          this.disposed ||
          this.heroItem !== itemIndex ||
          this.heroSource !== url ||
          !(this.heroTexture instanceof THREE.DataTexture)
        )
          return
        const fallback = this.atlas.previewOf(itemIndex)
        if (fallback) this.setHeroTexture(fallback)
      })
  }

  /** contain 装裱：任意比例的照片/水印成品居中放入装裱窗，余量透明露出玻璃 */
  private fitPrintTexture(t: THREE.Texture, crop?: WallProof['photoRect']): THREE.Texture {
    const image = t.image as ImageBitmap | HTMLImageElement | HTMLCanvasElement | undefined
    if (!image || !image.width || !image.height) return t
    const { x, y, w, h } = crop ?? { x: 0, y: 0, w: image.width, h: image.height }
    const ar = w / h
    const windowRatio = PRINT.width / PRINT.height
    const canvas = document.createElement('canvas')
    canvas.width = 1440
    canvas.height = Math.round(1440 / windowRatio)
    const ctx = canvas.getContext('2d')!
    let dw = canvas.width
    let dh = canvas.height
    if (ar > windowRatio) dh = dw / ar
    else dw = dh * ar
    try {
      ctx.drawImage(image, x, y, w, h, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh)
    } catch {
      /* 绘制失败返回原纹理（接受轻微拉伸） */
      return t
    }
    const out = new THREE.CanvasTexture(canvas)
    out.userData.printHalf = new THREE.Vector2(
      (dw * PRINT.width) / (2 * canvas.width),
      (dh * PRINT.height) / (2 * canvas.height)
    )
    out.colorSpace = THREE.SRGBColorSpace
    out.anisotropy = this.renderer.capabilities.getMaxAnisotropy()
    t.dispose()
    return out
  }

  /** The return copy owns its texture but shares the immutable transparent image. */
  private snapshotPrint(print: THREE.Mesh): void {
    const source = print.material as THREE.MeshLambertMaterial
    const current = this.seal.mix.value > 0.5 ? this.seal.texture.value : source.map
    const map = current?.clone() ?? null
    print.visible = print.visible && !!map
    print.material = new THREE.MeshBasicMaterial({ map, alphaTest: 0.05, toneMapped: false })
  }

  private emitPulse(cell: Cell): void {
    this.pulses.push({ ...cell, time: this.clock.getElapsed() })
    this.pulses = this.pulses.slice(-6)
  }

  /**
   * 两段式打开：点击后先跟焦滑动（约 0.35s 过渡），轨道带着新卡对齐检视槽
   * 时再抽出。期间再点其他卡则改道（可连续快速换卡浏览），退出检视/换选取消。
   */
  private scheduleOpen(cell: Cell): void {
    if (this.pendingOpen !== null) window.clearTimeout(this.pendingOpen)
    const target = { ...cell }
    this.pendingOpen = window.setTimeout(
      () => {
        this.pendingOpen = null
        if (
          !this.disposed &&
          this.loaded &&
          !this.musicPresentation.placed &&
          this.musicPresentation.phase !== 'hidden' &&
          sameCell(this.selectedCell, target)
        )
          this.setMode('detail')
      },
      this.opts.reducedMotion ? 0 : 350
    )
  }

  /* ── 交互 ── */

  private bind(container: HTMLElement): void {
    const canvas = this.renderer.domElement
    const on = <E extends Event>(
      target: EventTarget,
      type: string,
      fn: (e: E) => void,
      opts?: AddEventListenerOptions
    ) => {
      target.addEventListener(type, fn as EventListener, opts)
      this.listeners.push([target, type, fn as EventListener])
    }

    let startX = 0
    let startY = 0
    let activePointer: number | null = null
    let previousX = 0
    let started = 0
    let cancelled = false
    let dragging = false
    const pointers = new Set<number>()

    on<PointerEvent>(canvas, 'pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      pointers.add(e.pointerId)
      if (pointers.size > 1) {
        this.targetRotation = 0
        cancelled = true
        dragging = false
        return
      }
      activePointer = e.pointerId
      cancelled = false
      previousX = e.clientX
      started = performance.now()
      startX = e.clientX
      startY = e.clientY
      canvas.setPointerCapture(e.pointerId)
      if (this.musicPresentation.placed) dragging = true
    })

    on<PointerEvent>(canvas, 'pointermove', (e) => {
      if (activePointer !== null && e.pointerId !== activePointer) return
      if (cancelled) return
      const rect = canvas.getBoundingClientRect()
      if (e.pointerType === 'mouse')
        this.pointer.set(
          (e.clientX - rect.left) / rect.width - 0.5,
          (e.clientY - rect.top) / rect.height - 0.5
        )
      if (dragging) {
        if (!this.musicPresentation.placed) {
          dragging = false
          return
        }
        // 检视态：拖拽旋转选中卡（±0.8 rad，松手指数回正）
        this.targetRotation = THREE.MathUtils.clamp(
          this.targetRotation + (e.clientX - previousX) * 0.004,
          -0.8,
          0.8
        )
        previousX = e.clientX
        return
      }
      if (e.pointerType !== 'mouse') return
      if (this.detail > 0.2 || !this.loaded) {
        this.hoveredCell = null
        this.pointerAmpTarget = 0
        canvas.style.cursor = 'default'
        return
      }
      this.cursor.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      )
      this.hoveredCell = this.raycastCell()
      if (this.hoveredCell) {
        // 指针跟随波：波心追踪悬浮命中的格位（spring 平滑，波浪随指针滑动）
        this.pointerRowTarget = this.hoveredCell.row
        this.pointerLaneTarget = this.hoveredCell.lane
        this.pointerAmpTarget = 1
      } else this.pointerAmpTarget = 0
      canvas.style.cursor = this.hoveredCell ? 'pointer' : 'default'
      this.emitHover(this.hoveredCell)
    })

    on<PointerEvent>(canvas, 'pointerup', (e) => {
      pointers.delete(e.pointerId)
      if (e.pointerId !== activePointer) return
      activePointer = null
      this.targetRotation = 0
      dragging = false
      if (cancelled) return
      if (e.pointerType !== 'mouse' && this.detail < 0.2 && this.loaded) {
        const swipe = swipeDirection(e.clientX - startX, e.clientY - startY, performance.now() - started)
        if (swipe) {
          this.navigate(swipe.axis, swipe.direction)
          return
        }
      }
      if (Math.hypot(e.clientX - startX, e.clientY - startY) > 6 || !this.loaded) return
      const rect = canvas.getBoundingClientRect()
      this.cursor.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      )
      const hit = this.raycastCell()
      if (!hit) {
        if (this.musicPresentation.placed) this.setMode('archive')
        return
      }
      if (this.musicPresentation.placed) {
        // 检视态点其他卡：9 速快切到那张；点当前卡无操作（拖拽旋转专属）
        if (!sameCell(hit, this.selectedCell)) this.switchAlbum(hit.item, hit)
        return
      }
      // 浏览态两段式：点击脉冲反馈 → 跟焦滑动过渡 → 抽出打开
      if (!sameCell(hit, this.selectedCell)) {
        this.select(hit.item, hit)
        this.emitPulse(hit)
        this.scheduleOpen(hit)
      } else {
        this.emitPulse(hit)
        this.setMode('detail')
      }
    })

    on<PointerEvent>(canvas, 'pointercancel', (e) => {
      pointers.delete(e.pointerId)
      if (e.pointerId === activePointer) {
        activePointer = null
        this.targetRotation = 0
        cancelled = true
        dragging = false
      }
    })
    on<PointerEvent>(canvas, 'lostpointercapture', (e) => {
      pointers.delete(e.pointerId)
      if (e.pointerId === activePointer) {
        activePointer = null
        dragging = false
      }
    })
    on<Event>(canvas, 'pointerleave', () => {
      this.pointer.set(0, 0)
      this.hoveredCell = null
      this.pointerAmpTarget = 0
      this.emitHover(null)
    })

    on<WheelEvent>(
      canvas,
      'wheel',
      (e) => {
        if (e.ctrlKey || window.scrollY > 0 || !this.loaded) return
        const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
        if (
          !this.musicPresentation.placed &&
          ((this.selectedCell.lane === 8 && delta > 0) || (this.selectedCell.lane === 0 && delta < 0))
        )
          return
        e.preventDefault()
        if (!this.musicPresentation.placed && this.detail > 0.2) return
        if (this.musicPresentation.placed) {
          this.setMode('archive')
          return
        }
        // One mouse detent, or an equivalent trackpad gesture. Discard the
        // tail of an older gesture when the direction changes.
        const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? innerHeight : 1
        if (e.timeStamp - this.wheelTime > 180 || this.wheelAccum * delta < 0) this.wheelAccum = 0
        this.wheelTime = e.timeStamp
        this.wheelAccum += delta * unit
        if (Math.abs(this.wheelAccum) >= 92) {
          this.navigate('lane', this.wheelAccum > 0 ? 1 : -1)
          this.wheelAccum = 0
        }
        this.lastInteraction = this.clock.getElapsed()
      },
      { passive: false }
    )

    on<KeyboardEvent>(window, 'keydown', (e) => {
      const target = e.target as HTMLElement | null
      if (
        e.defaultPrevented ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        window.scrollY > innerHeight * 0.5 ||
        document.querySelector('dialog[open], [role=dialog][aria-modal=true]')
      )
        return
      if (e.key === 'Escape' && this.musicPresentation.holdsDetail) {
        this.setMode('archive')
        return
      }
      if (target?.closest('button,a,[role=dialog]')) return
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      )
        return
      if (e.key === 'Enter' && !this.musicPresentation.placed && this.loaded) {
        this.setMode('detail')
        return
      }
      const arrows: Record<string, ['lane' | 'row', 1 | -1]> = {
        ArrowLeft: ['lane', -1],
        ArrowRight: ['lane', 1],
        ArrowUp: ['row', -1],
        ArrowDown: ['row', 1]
      }
      const nav = arrows[e.key]
      if (nav) {
        e.preventDefault()
        this.navigate(nav[0], nav[1])
      }
    })

    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(container)
  }

  /** 悬停卡变化上报（详情卡元数据预取用） */
  private emitHover(cell: Cell | null): void {
    const index = cell ? cell.item : null
    if (index === this.hoverItem) return
    this.hoverItem = index
    this.opts.onHover?.(index)
  }

  private raycastCell(): Cell | null {
    this.raycaster.setFromCamera(this.cursor, this.camera)
    // 整卡命中：印刷窗 + 五表面玻璃壳都算（点边框/书脊也能选中，不只是照片区域）
    const targets: THREE.Object3D[] = this.coverPages.map((p) => p.mesh)
    targets.push(...this.shellInstances)
    if (this.model?.visible) targets.push(this.model!)
    const hit = this.raycaster.intersectObjects(targets, true)[0]
    if (!hit) return null
    if (hit.object === this.modelPrint || (this.model && hit.object.parent === this.model))
      return this.selectedCell
    const local = hit.instanceId ?? null
    if (local === null) return null
    if (this.shellInstances.includes(hit.object as THREE.InstancedMesh)) return this.cells[local] ?? null
    const page = this.coverPages.findIndex((p) => p.mesh === hit.object)
    if (page < 0) return null
    return this.cells[this.coverPages[page]!.cells[local]!] ?? null
  }

  /* ── 每帧 ── */

  private animate = (): void => {
    if (this.disposed) return
    cancelAnimationFrame(this.frame)
    this.frame = requestAnimationFrame(this.animate)
    if (this.atlasDirty) {
      this.syncCoverTiles()
      this.atlasDirty = false
    }
    this.clock.update()
    const dt = Math.min(this.clock.getDelta(), 0.05)
    const time = this.clock.getElapsed()
    this.update(dt, time)
    if (this.model) this.optics.render(this.renderer, this.scene, this.camera, this.model, this.detail)
    else this.renderer.render(this.scene, this.camera)
  }

  private update(dt: number, time: number): void {
    if (!this.loaded) return
    const reduced = this.opts.reducedMotion
    const items = this.opts.items
    if (this.themeTransition && this.themeTransition.update(performance.now() / 1000))
      this.themeTransition = null

    if (this.sealStart >= 0) {
      const t = reduced ? 1 : Math.min(1, (performance.now() - this.sealStart) / 420)
      this.seal.mix.value = t * t * (3 - 2 * t)
      if (t === 1) {
        this.sealStart = -1
        this.opts.onSealed?.(this.selectedItem)
      }
    }
    const previewLift = PREVIEW_LIFT
    const blend = 1 - Math.exp(-dt * (reduced ? 35 : 2.8))
    this.reveal = reduced
      ? this.targetReveal
      : THREE.MathUtils.lerp(this.reveal, this.targetReveal, blend)
    const inspecting = this.targetDetail !== 0 && this.musicPresentation.placed
    const aligningSelection = this.musicNavigationLift && this.returnY !== null
    this.rotation = reduced
      ? inspecting
        ? this.targetRotation
        : 0
      : inspecting && !aligningSelection
        ? THREE.MathUtils.lerp(this.rotation, this.targetRotation, blend)
        : returnStep(this.rotation, dt, reduced)
    this.musicPresentation.returnWhenAligned(this.rotation === 0)
    this.targetDetail = Number(this.musicPresentation.holdsDetail)
    const presentationProgress = THREE.MathUtils.clamp(
      this.musicPlacement.update(this.targetDetail, dt, reduced),
      0,
      1
    )
    this.scanTime += dt
    this.scanBlend = reduced ? 0 : this.scanBlend * Math.exp(-dt * 3)

    const chosen = this.cellPosition(this.selectedCell)
    const selectedRow = this.selectedCell.row
    const selectedLane = this.selectedCell.lane
    const navigationLift = this.musicNavigationLift
    const detailNavigation = navigationLift && this.musicPresentation.placed
    if (reduced) {
      this.shoulder = spring(selectedRow)
      this.laneFocus = spring(selectedLane)
      this.columnCamera = spring(chosen.x)
      this.rail = spring(RAIL_REST - chosen.z)
    } else {
      const speed = detailNavigation ? MUSIC_ALBUM_SWITCH_RATE : 6.8
      damp(this.shoulder, selectedRow, speed, dt)
      damp(this.laneFocus, selectedLane, speed, dt)
      damp(this.columnCamera, chosen.x, speed, dt)
      damp(this.rail, RAIL_REST - chosen.z, speed, dt)
    }
    const trackX = this.columnCamera.value
    this.grid.origin.value.set(trackX, -this.rail.value)

    this.pulses = this.pulses.filter((p) => time - p.time < 3.2)
    const aligningCopy = this.outgoing.some((o) => o.returnY !== null)
    const idle =
      !reduced &&
      this.targetReveal > 0 &&
      !this.targetDetail &&
      this.detail < 0.01 &&
      this.returnY === null &&
      !aligningCopy &&
      time - this.lastInteraction > 2.5
    this.idleGain = THREE.MathUtils.lerp(
      this.idleGain,
      idle ? 1 + Math.min(0.6, this.musicLevel * 1.4) : 0,
      1 - Math.exp(-dt * (idle ? 0.8 : 4))
    )
    this.pulseGain = THREE.MathUtils.lerp(
      this.pulseGain,
      this.targetDetail || this.returnY !== null || aligningCopy ? 0 : 1,
      1 - Math.exp(-dt * 8)
    )

    // 指针跟随波：波心阻尼追踪悬浮格位，幅度随检视进入而退场
    damp(this.pointerRow, this.pointerRowTarget, 8, dt)
    damp(this.pointerLane, this.pointerLaneTarget, 8, dt)
    const pointerAmpTarget = reduced
      ? 0
      : this.pointerAmpTarget * (1 - this.detail) * (this.reveal > 0.8 ? 1 : 0)
    damp(this.pointerAmp, pointerAmpTarget, 4, dt)

    const boot = reduced ? 1 : Math.min(1, time / 1.4)
    const pointerWaveAmp = this.pointerAmp.value
    const field = (row: number, lane: number): number => {
      let height =
        archiveWave(row, lane, this.scanTime) * this.scanBlend +
        idleWave(row, lane, time) * this.idleGain
      if (!reduced) {
        if (boot < 1) height += 0.52 * bell(boot * 1.6 - 0.25 - row / 72 - lane / 28, 0.103) * (1 - boot)
        let ripple = 0
        for (const p of this.pulses) {
          const distance = Math.hypot(row - p.row, (lane - p.lane) * 2.2)
          const age = time - p.time
          ripple += musicSelectionWave(distance, age) * rippleEnvelope(distance, age)
        }
        height += THREE.MathUtils.clamp(ripple, -0.24, 0.24) * this.pulseGain
      }
      if (pointerWaveAmp > 0.001) {
        // 波浪追随鼠标指针：以悬浮命中格位为中心的呼吸波包
        const breathe = 0.6 + 0.4 * Math.sin((time * Math.PI) / 1.2)
        height +=
          0.1 *
          pointerWaveAmp *
          breathe *
          bell(row - this.pointerRow.value, 1.3) *
          bell(lane - this.pointerLane.value, 0.9)
      }
      const distance = row - this.shoulder.value
      return height + settlingWave(distance, 26.56) * columnStrength(lane, this.laneFocus.value)
    }

    const selectedBase = chosen.y + field(selectedRow, selectedLane)
    const turn = (lift: number) => ease((lift - 3.22) / 0.72) * (1 - presentationProgress)
    const displayYaw = -THREE.MathUtils.degToRad(36) + this.appearance.view.x * 0.19
    const displayPitch = -THREE.MathUtils.degToRad(8) + this.appearance.view.y * 0.145
    if (this.returnY !== null && this.rotation !== 0) {
      // 旋转过的卡保持高度先转正，对齐完成后才开始下落
      this.lift.value = this.returnY - selectedBase
      this.lift.velocity = 0
    } else {
      this.returnY = null
      if (reduced) {
        this.lift = spring(this.targetDetail ? INSPECTION_LIFT : previewLift * this.targetReveal)
      } else if (this.seal.texture.value && presentationProgress === 1 && this.targetDetail) {
        // The placement spline must release its velocity before the stamp hits the stop.
        damp(this.lift, INSPECTION_LIFT, 8, dt)
      } else if (navigationLift) {
        // 换卡持有独立 spring：新卡自槽位升起而前任返回，Esc 打断也保持实际高度
        const aligningNeighbor = this.outgoing.some(
          (o) =>
            o.returnY !== null && o.cell.lane === selectedLane && Math.abs(o.cell.row - selectedRow) < 5
        )
        const liftTarget = this.musicPresentation.placed
          ? !reduced && aligningNeighbor
            ? 0
            : INSPECTION_LIFT
          : previewLift * this.targetReveal
        if (reduced) this.lift = spring(liftTarget)
        else damp(this.lift, liftTarget, detailNavigation ? MUSIC_ALBUM_SWITCH_RATE : 6.4, dt)
      } else if (presentationProgress > 0 || !this.musicPlacement.settled || this.targetDetail) {
        // 同一进度同时驱动下方 yaw/elevation/zoom/pan；浏览保留独立 lift spring 承接涟漪
        const restingLift = previewLift * this.targetReveal
        this.lift.value = THREE.MathUtils.lerp(restingLift, INSPECTION_LIFT, presentationProgress)
        this.lift.velocity =
          this.musicPlacement.velocity * (INSPECTION_LIFT - restingLift) * (1 - presentationProgress)
      } else {
        damp(
          this.lift,
          this.musicPresentation.placed
            ? INSPECTION_LIFT
            : this.outgoing.some(
                  (o) =>
                    o.returnY !== null &&
                    o.cell.lane === selectedLane &&
                    Math.abs(o.cell.row - selectedRow) < 5
                )
              ? 0
              : previewLift * this.targetReveal,
          reduced ? 35 : 6.4,
          dt
        )
      }
    }
    this.detail = presentationProgress

    this.decryption.update(this.clock.getDelta(), this.detail > 0.78 && this.lift.value > 3.3, reduced)
    const model = this.model!
    this.appearance.apply(model, presentationProgress)
    if (reduced) this.appearance.view.set(0, 0)
    else this.appearance.view.lerp(this.pointer, 1 - Math.exp(-dt * 6))
    const before = this.heroTexture?.userData.printHalf
    const after = this.seal.texture.value?.userData.printHalf
    if (before) this.appearance.halfPrint.copy(before)
    if (after) this.appearance.halfPrint.lerp(after, this.seal.mix.value)
    this.appearance.setClarity(model, this.decryption.clarity)

    const entryZ = 0

    // 返回副本：先转正回槽，再下落归位，最后移除
    for (let i = this.outgoing.length - 1; i >= 0; i--) {
      const o = this.outgoing[i]!
      const p = this.cellPosition(o.cell)
      const baseY = p.y + field(o.cell.row, o.cell.lane)
      o.manualYaw = reduced ? 0 : returnStep(o.manualYaw, dt)
      if (reduced) {
        o.returnY = null
        o.lift = spring(0)
      } else if (o.returnY !== null) {
        o.lift.value = o.returnY - baseY
        o.lift.velocity = 0
        if (o.manualYaw === 0) o.returnY = null
      } else damp(o.lift, 0, reduced ? 35 : detailNavigation ? MUSIC_ALBUM_SWITCH_RATE : 6.7, dt)
      o.group.position.set(p.x - trackX, baseY + o.lift.value, p.z + entryZ + this.rail.value)
      const quality = ease(o.lift.value / 0.4)
      this.appearance.apply(o.group, quality * this.detail)
      o.clarity = reduced ? 0 : o.clarity * Math.exp(-dt * 9)
      this.appearance.setClarity(o.group, o.clarity)
      const { row, lane } = o.cell
      const angle = turn(o.lift.value)
      o.group.rotation.set(
        (field(row + 0.5, lane) - field(row - 0.5, lane)) * 0.024 * (1 - this.detail) * (1 - quality) +
          displayPitch * angle,
        o.manualYaw + displayYaw * angle,
        0,
        'YXZ'
      )
      if (o.lift.value < 0.0001 && Math.abs(o.group.rotation.y) < 0.0001) {
        this.scene.remove(o.group)
        this.appearance.dispose(o.group)
        this.outgoing.splice(i, 1)
      }
    }

    // 延迟脉冲：新卡升过大半且邻卡已低于它时才激起外扩波
    if (this.pendingPulse && !this.targetDetail && this.targetReveal) {
      const selectedY = selectedBase + this.lift.value
      const oldCardsLower = this.outgoing.every(
        (old) =>
          old.cell.lane !== selectedLane ||
          Math.abs(old.cell.row - selectedRow) > 4 ||
          old.group.position.y + 0.015 < selectedY
      )
      if (this.lift.value >= 0.35 && this.returnY === null && oldCardsLower) {
        if (!reduced) this.emitPulse(this.pendingPulse)
        this.pendingPulse = null
      }
    }

    // 阵列实例：整个货架在固定检视槽周围滑动（-trackX / rail）
    const hidden = new Set(this.outgoing.map((o) => cellKey(o.cell)))
    hidden.add(cellKey(this.selectedCell))
    // 悬浮微抬：仅浏览态生效（检视进入时随 pointerAmp 一同退场）
    const hoverActive = pointerAmpTarget > 0.5
    for (const [index, lift] of this.hoverLifts) {
      const target = hoverActive && this.hoveredCell === this.cells[index] ? 0.3 : 0
      damp(lift, target, 8, dt)
      if (target === 0 && Math.abs(lift.value) < 0.002 && Math.abs(lift.velocity) < 0.01)
        this.hoverLifts.delete(index)
    }
    const hoverIndex = hoverActive && this.hoveredCell ? this.cells.indexOf(this.hoveredCell) : -1
    if (hoverIndex >= 0 && !this.hoverLifts.has(hoverIndex)) this.hoverLifts.set(hoverIndex, spring(0))
    for (let i = 0; i < this.cells.length; i++) {
      const cell = this.cells[i]!
      const p = this.cellPosition(cell)
      const value = field(cell.row, cell.lane) + (this.hoverLifts.get(i)?.value ?? 0)
      const slope = field(cell.row + 0.5, cell.lane) - field(cell.row - 0.5, cell.lane)
      this.cellField[i] = value
      this.cellSlope[i] = slope
      this.dummy.position.set(p.x - trackX, p.y + value, p.z + entryZ + this.rail.value)
      this.dummy.rotation.set(slope * 0.024 * (1 - this.detail), 0, 0)
      this.dummy.scale.setScalar(hidden.has(cellKey(cell)) ? 0 : 1)
      this.dummy.updateMatrix()
      for (const inst of this.shellInstances) inst.setMatrixAt(i, this.dummy.matrix)
    }
    for (const inst of this.shellInstances) inst.instanceMatrix.needsUpdate = true
    for (const { mesh, cells } of this.coverPages) {
      cells.forEach((cellIndex, local) => {
        const cell = this.cells[cellIndex]!
        const p = this.cellPosition(cell)
        this.dummy.position.set(
          p.x - trackX,
          p.y + this.cellField[cellIndex]!,
          p.z + entryZ + this.rail.value
        )
        this.dummy.rotation.set(this.cellSlope[cellIndex]! * 0.024 * (1 - this.detail), 0, 0)
        this.dummy.scale.setScalar(hidden.has(cellKey(cell)) ? 0 : 1)
        this.dummy.updateMatrix()
        mesh.setMatrixAt(local, this.dummy.matrix)
      })
      mesh.instanceMatrix.needsUpdate = true
    }

    // 选中实体卡
    model.position.set(
      chosen.x - trackX,
      selectedBase + this.lift.value,
      chosen.z + entryZ + this.rail.value
    )
    const angle = turn(this.lift.value)
    model.rotation.set(
      (field(selectedRow + 0.5, selectedLane) - field(selectedRow - 0.5, selectedLane)) *
        0.024 *
        (1 - this.detail) *
        (1 - ease(this.lift.value / 0.4)) +
        displayPitch * angle,
      this.rotation + displayYaw * angle,
      0,
      'YXZ'
    )
    model.visible = items.length > 0
    for (const inst of this.shellInstances) inst.visible = items.length > 0
    for (const { mesh } of this.coverPages) mesh.visible = items.length > 0

    // ── 相机 ──
    const navigationOrbit = this.musicCamera.navigation(
      this.columnCamera.velocity / LANE_SPACING,
      this.rail.velocity / ROW_SPACING,
      this.detail,
      dt,
      reduced
    )
    const yaw = ARCHIVE_YAW + navigationOrbit.yaw
    const elevation = ARCHIVE_ELEVATION + navigationOrbit.elevation
    const inspectionYaw = THREE.MathUtils.lerp(yaw, DETAIL_YAW, this.detail)
    const inspectionElevation = THREE.MathUtils.lerp(elevation, DETAIL_ELEVATION, this.detail)
    const viewDirection = new THREE.Vector3(
      -Math.sin(inspectionYaw) * Math.cos(inspectionElevation),
      Math.sin(inspectionElevation),
      Math.cos(inspectionYaw) * Math.cos(inspectionElevation)
    )
    const span =
      THREE.MathUtils.lerp(ARCHIVE_SPAN, DETAIL_SPAN, this.detail) * (1 + 0.082 * (1 - boot) ** 3)
    const distance = THREE.MathUtils.lerp(ARCHIVE_DISTANCE, DETAIL_DISTANCE, this.detail)
    const width = this.renderer.domElement.clientWidth || 1
    const height = this.renderer.domElement.clientHeight || 1
    const framing = archiveFraming(width, height, span, this.detail, this.layoutKind === 'compact')
    const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), viewDirection).normalize()
    const up = new THREE.Vector3().crossVectors(viewDirection, right).normalize()
    const cameraAim = ARRAY_AIM.clone()
    const previewShift = new THREE.Vector3()
    const offset = musicArchiveOffset(width, height)
    previewShift.addScaledVector(right, offset.x * framing.span * (width / Math.max(1, height)))
    previewShift.addScaledVector(up, offset.y * framing.span)
    const pixelScale = height / framing.span
    // Anchor the camera on the fixed gate, not the travelling extraction carriage.
    cameraAim.set(0, BASE_Y + settlingWave(0, 26.56) + PREVIEW_LIFT + CARD.centerY, RAIL_REST)
    cameraAim.addScaledVector(up, (framing.previewY - 0.5) * framing.span)
    const sidePanel = !framing.portrait && width >= 900
    const opticalCenter = sidePanel ? 0.58 : 0.5
    cameraAim.addScaledVector(
      right,
      (0.5 - opticalCenter) * (width / pixelScale) -
        Math.sin(displayYaw) * Math.sin(displayPitch) * CARD.centerY
    )
    cameraAim.add(previewShift)
    // 检视锚定固定检视槽（不追 model.position：那会先追邻槽再反向）
    const detailAim = new THREE.Vector3(
      0,
      BASE_Y + settlingWave(0, 26.56) + INSPECTION_LIFT + CARD.centerY,
      RAIL_REST
    )
    const detailX = framing.detailX
    detailAim.addScaledVector(right, (0.5 - detailX) * (width / pixelScale))
    detailAim.addScaledVector(up, (framing.detailY - 0.5) * (height / pixelScale))
    cameraAim.lerp(detailAim, this.detail)

    const cameraPosition = cameraAim.clone().addScaledVector(viewDirection, distance)
    if (!reduced && !this.musicPresentation.holdsDetail) {
      cameraPosition.x += this.pointer.x * 0.12
      cameraPosition.y -= this.pointer.y * 0.12
    }
    this.musicCamera.update(
      this.camera,
      this.cameraAim,
      cameraPosition,
      cameraAim,
      framing.span,
      dt,
      reduced
    )
    // fov 每帧随推轨变化，投影矩阵必须同步刷新；只靠 resize 快照会把检视卡放大出画（demo 同规则）
    this.camera.updateProjectionMatrix()
    this.camera.updateMatrixWorld()
    const detailTarget = this.musicPresentation.holdsDetail ? 1 : 0
    const liftTarget = this.musicPresentation.holdsDetail
      ? INSPECTION_LIFT
      : previewLift * this.targetReveal
    const tracksSettled = musicArchiveTracksSettled(
      { rail: this.rail, column: this.columnCamera, shoulder: this.shoulder, lane: this.laneFocus },
      { rail: RAIL_REST - chosen.z, column: chosen.x, shoulder: selectedRow, lane: selectedLane }
    )
    this.musicPresentation.update(
      dt,
      this.musicCamera.isSettled(this.camera, this.cameraAim, cameraPosition, cameraAim, framing.span),
      this.musicPlacement.settled &&
        tracksSettled &&
        Math.abs(this.detail - detailTarget) < 0.001 &&
        Math.abs(this.lift.value - liftTarget) < 0.008 &&
        Math.abs(this.rotation) < 0.001 &&
        Math.abs(this.lift.velocity) < 0.025,
      reduced
    )
    this.targetDetail = Number(this.musicPresentation.holdsDetail)
    if (this.musicPresentation.phase === 'archive') this.musicNavigationLift = false

    // 雾锚定渲染距离（相机位置阻尼滞后于目标距离变化）
    const renderedDistance = this.camera.position.distanceTo(this.cameraAim)
    const fog = this.scene.fog as THREE.Fog
    fog.near = renderedDistance + THREE.MathUtils.lerp(1.7, 0.25, this.detail)
    fog.far = renderedDistance + THREE.MathUtils.lerp(20, 13, this.detail)

    this.selectionLighting.update(model, this.camera, dt, this.reveal > 0 && items.length > 0, reduced)

    // 阴影每帧单次更新（waves 持续改写实例矩阵）
    this.renderer.shadowMap.needsUpdate = true

    if (this.musicPresentation.placed && this.decryption.clear && !this.seal.texture.value)
      this.opts.onClear?.()
  }

  /* ── 尺寸与生命周期 ── */

  resize(): void {
    if (!this.usable) return
    const parent = this.renderer.domElement.parentElement
    if (!parent) return
    const w = parent.clientWidth
    const h = parent.clientHeight
    if (w < 1 || h < 1) return
    // The multisampled colour and depth buffers share one memory budget.
    let ratio = Math.min(
      1.65,
      Math.max(this.opts.quality === 'high' ? 1 : 1.35, window.devicePixelRatio)
    )
    const megapixels = w * h * ratio * ratio
    const MP_BOUND = this.opts.quality === 'high' ? 3.2e6 : 1.85e6
    if (megapixels > MP_BOUND) ratio *= Math.sqrt(MP_BOUND / megapixels)
    this.renderer.setPixelRatio(ratio)
    this.renderer.setSize(w, h)
    this.optics.resize(this.renderer.domElement.width, this.renderer.domElement.height)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
    const layout = viewportLayout(w, h, this.coarsePointer)
    this.layoutKind = layout.kind
    // CSS 与取景共同消费同一三态（始终写入，保证选择器有确定值）
    this.opts.container.dataset.layout = layout.kind
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    cancelAnimationFrame(this.frame)
    if (this.pendingOpen !== null) window.clearTimeout(this.pendingOpen)
    this.hoverLifts.clear()
    this.visibilityObserver?.disconnect()
    this.lifetime.abort()
    this.clock.dispose()
    this.key.shadow.dispose()
    this.resizeObserver?.disconnect()
    for (const [target, type, fn] of this.listeners) target.removeEventListener(type, fn)
    this.listeners = []
    const parent = this.renderer.domElement.parentElement
    this.atlas.dispose()
    this.heroTexture?.dispose()
    for (const o of this.outgoing) {
      this.scene.remove(o.group)
      this.appearance.dispose(o.group)
    }
    this.caseTemplate?.dispose()
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (obj instanceof THREE.InstancedMesh) {
          obj.dispose()
          if (obj.userData.photoShell) return
        }
        if (!obj.userData.photoShell) obj.geometry.dispose()
        const material = obj.material
        if (material instanceof THREE.Material) material.dispose()
      }
    })
    this.clearSeal()
    this.appearance.release()
    this.environment.dispose()
    this.optics.dispose()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    if (parent) parent.removeChild(this.renderer.domElement)
  }

  /** 显式启动（init 资源就绪后调用一次） */
  start(): void {
    if (this.frame !== 0) return
    this.clock.connect(document)
    this.clock.reset()
    this.visibilityObserver = new IntersectionObserver(([entry]) => {
      if (this.disposed) return
      if (!entry?.isIntersecting) {
        cancelAnimationFrame(this.frame)
        this.frame = 0
      } else if (!this.frame) {
        this.clock.reset()
        this.frame = requestAnimationFrame(this.animate)
      }
    })
    this.visibilityObserver.observe(this.opts.container)
    void this.fillAtlas()
  }
}

/** 玻璃下的空槽保持透明。 */
function emptyMount(): THREE.Texture {
  const data = new Uint8Array(4)
  const texture = new THREE.DataTexture(data, 1, 1)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.needsUpdate = true
  return texture
}
