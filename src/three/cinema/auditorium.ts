import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import {
  AISLE_WIDTH,
  BACK_WALL_Z,
  FRONT_WALL_Z,
  HALL_COLS,
  HALL_DEPTH,
  HALL_HALF_WIDTH,
  HALL_HEIGHT,
  HALL_ROWS,
  HALL_WIDTH,
  ROW_FIRST_Z,
  ROW_PITCH_Z,
  ROW_STEP_Y,
  SCREEN_CENTER_Y,
  SCREEN_HEIGHT,
  SCREEN_WIDTH,
  SCREEN_Z,
  STAGE_BACK_Z,
  STAGE_DEPTH,
  STAGE_FRONT_Z,
  STAGE_HEIGHT,
  STAGE_LOWER_HEIGHT,
  STAGE_STEP_FRONT_Z,
  STAGE_STEP_WIDTH,
  STAGE_WIDTH,
  WALL_INNER_X,
  WALL_RIB_COUNT,
  WALL_RIB_DEPTH,
  WALL_RIB_PITCH,
  WALL_RIB_START_Z,
  rowFloorY,
  rowZ,
  seatBasePosition,
  seatIndex,
  type SeatCoord
} from './hall'
import { markReflected, StageReflection } from './reflection'
import { createAuditoriumTextures, type AuditoriumTextures } from './textures'

const WARM_LED_CORE = new THREE.Color('#fff6e5')
const WARM_LED_GRAZE = new THREE.Color('#f0c890')
const SEAT_IDLE_COLOR = new THREE.Color('#1c1a18')
const SEAT_PRIME_TINT = new THREE.Color('#211e1b')
const SEAT_SELECT_COLOR = new THREE.Color('#e0b482')

export interface AuditoriumUniforms {
  uTime: { value: number }
  uWallLed: { value: number }
  uHouseLights: { value: number }
  uCeilingOpacity: { value: number }
  uPlanHighlight: { value: number }
  uScreenColorL: { value: THREE.Color }
  uScreenColorC: { value: THREE.Color }
  uScreenColorR: { value: THREE.Color }
  uScreenLuma: { value: number }
  uAspect: { value: number }
  uBeamIntensity: { value: number }
}

export interface AuditoriumRig {
  root: THREE.Group
  screenMesh: THREE.Mesh
  screenTexture: THREE.CanvasTexture
  seatsMesh: THREE.InstancedMesh
  ceilingGroup: THREE.Group
  beamGroup: THREE.Group
  uniforms: AuditoriumUniforms
  lights: {
    screenL: THREE.PointLight
    screenC: THREE.PointLight
    screenR: THREE.PointLight
    houseAmbient: THREE.HemisphereLight
    overheadKey: THREE.DirectionalLight
  }
  updateSelectedSeat: (seat: SeatCoord, hovered: SeatCoord | null) => void
  dispose: () => void
}

/**
 * High-smoothness sculpted luxury cinema club armchair:
 * - Broad 9-segment pillowy dome headrest with tailored horizontal bolster crease
 *   and ergonomic winged side bolsters (completely facet-free at close foreground range)
 * - Plush waterfall-front seat cushion
 * - Softly rounded upholstered armrests nestled cleanly into the chair silhouette
 * - Grounded recessed cast pedestal
 */
function createCinemaSeatUpholsteryGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const push = (g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0) => {
    if (rx !== 0) g.rotateX(rx)
    g.translate(x, y, z)
    parts.push(g.index ? g.toNonIndexed() : g)
  }

  // 1. Broad pillowy high-back winged headrest & lumbar cushion
  const back = new RoundedBoxGeometry(0.72, 0.85, 0.25, 10, 0.118)
  const bPos = back.getAttribute('position')
  for (let i = 0; i < bPos.count; i++) {
    let x = bPos.getX(i)
    let y = bPos.getY(i)
    let z = bPos.getZ(i)
    const nx = x / 0.36 // -1..1
    const ny = (y + 0.425) / 0.85 // 0..1 bottom to top
    // Organic plush pillow dome across headrest crown
    const crownDrop = -0.064 * nx * nx * Math.pow(Math.max(0, (ny - 0.42) / 0.58), 1.32)
    y += crownDrop
    // Subtle winged side bolster wrap toward viewer (-z)
    z -= 0.044 * nx * nx * (0.3 + 0.7 * ny)
    // Gentle luxury shoulder taper at crown
    x *= 1 - 0.055 * Math.pow(Math.max(0, ny - 0.44), 1.55)
    // Subtle tailored horizontal bolster crease separating headrest pillow & lumbar support
    const crease = Math.exp(-Math.pow((ny - 0.66) / 0.05, 2))
    const frontFace = z < 0 ? 1.0 : 0.3
    z += crease * 0.013 * frontFace * (1 - 0.45 * nx * nx)
    // Pillowy softness on upper headrest & lower lumbar pads
    const upperPuff = Math.exp(-Math.pow((ny - 0.83) / 0.15, 2)) * 0.024
    const lowerPuff = Math.exp(-Math.pow((ny - 0.38) / 0.26, 2)) * 0.026
    const puff = Math.cos(nx * Math.PI * 0.5) * (upperPuff + lowerPuff)
    z += z > 0 ? puff * 0.5 : -puff
    bPos.setXYZ(i, x, y, z)
  }
  back.computeVertexNormals()
  // Reclined 9.5 degrees backward (+z)
  push(back, 0, 0.655, 0.165, 0.165)

  // 2. Plush waterfall seat pan cushion
  const cushion = new RoundedBoxGeometry(0.6, 0.155, 0.5, 6, 0.062)
  const cPos = cushion.getAttribute('position')
  for (let i = 0; i < cPos.count; i++) {
    const x = cPos.getX(i)
    let y = cPos.getY(i)
    const z = cPos.getZ(i)
    const nx = x / 0.3
    const nz = (z + 0.25) / 0.5
    y -= 0.012 * (1 - nx * nx) * Math.sin(nz * Math.PI)
    cPos.setXYZ(i, x, y, z)
  }
  cushion.computeVertexNormals()
  push(cushion, 0, 0.33, -0.055, 0.045)

  // 3. Sleek upholstered armrests tucked snugly along each side
  for (const side of [-1, 1]) {
    const arm = new RoundedBoxGeometry(0.092, 0.24, 0.54, 4, 0.04)
    push(arm, side * 0.352, 0.45, -0.01)
    const pad = new RoundedBoxGeometry(0.1, 0.058, 0.5, 4, 0.025)
    push(pad, side * 0.352, 0.568, -0.025)
  }

  // 4. Grounded cast base plinth
  const base = new RoundedBoxGeometry(0.45, 0.26, 0.32, 3, 0.024)
  push(base, 0, 0.135, 0.03)

  const merged = mergeGeometries(parts, false)
  for (const g of parts) g.dispose()
  return merged
}

/**
 * Discrete matte brushed-bronze armrest cup-well collar instanced with all 80 chairs.
 * High roughness keeps glints ultra-subtle and completely free of specular bloom flares.
 */
function createCinemaSeatHardwareGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const push = (g: THREE.BufferGeometry, x: number, y: number, z: number) => {
    g.translate(x, y, z)
    parts.push(g.index ? g.toNonIndexed() : g)
  }
  for (const side of [-1, 1]) {
    const cupRim = new THREE.TorusGeometry(0.03, 0.0045, 8, 20)
    cupRim.rotateX(Math.PI / 2)
    push(cupRim, side * 0.352, 0.598, -0.21)
  }
  const merged = mergeGeometries(parts, false)
  for (const g of parts) g.dispose()
  return merged
}

/**
 * Builds the complete architectural 3D private screening auditorium:
 * - 38 slender chamfered dark-charcoal acoustic felt baffles per side with deep
 *   chiaroscuro cove radiosity, recessed dark-bronze skirting plinth & top shadow cornice,
 *   and 39 razor-crisp recessed HDR linear LED diffuser filaments
 * - 8 matte-anodized surround speaker arrays integrated cleanly into the acoustic wall
 * - Two-tiered floating honed-obsidian stage apron with crisp beveled nosing highlights
 *   and real-time multi-tap frosted-stone planar screen + wall-LED reflection
 * - 8 dark tiered stadium risers with soft indirect under-nosing aisle cove lighting
 * - 80 ultra-smooth sculpted matte plush velvet club armchairs (zero glossy plastic dots)
 * - Monumental gently curved 16:9 cinema screen inside recessed matte velvet proscenium
 * - Velvet-black acoustic ceiling with 3D recessed paired HDR pinhole downlights
 * - Rear smoked-glass projection port & upper volumetric dust shaft during screening
 */
export function createAuditorium(
  screenCanvas: HTMLCanvasElement,
  reflection: StageReflection
): AuditoriumRig {
  const root = new THREE.Group()
  root.name = 'PICSEAL_HALL_01'
  const textures: AuditoriumTextures = createAuditoriumTextures()
  const disposables: Array<{ dispose: () => void }> = []
  const track = <T extends { dispose: () => void }>(obj: T): T => {
    disposables.push(obj)
    return obj
  }

  const uniforms: AuditoriumUniforms = {
    uTime: { value: 0 },
    uWallLed: { value: 1.0 },
    uHouseLights: { value: 1.0 },
    uCeilingOpacity: { value: 1.0 },
    uPlanHighlight: { value: 0.0 },
    uScreenColorL: { value: new THREE.Color('#c8d4de') },
    uScreenColorC: { value: new THREE.Color('#d4dde6') },
    uScreenColorR: { value: new THREE.Color('#c8d4de') },
    uScreenLuma: { value: 0.28 },
    uAspect: { value: 16 / 9 },
    uBeamIntensity: { value: 0.0 }
  }

  const speakerZs = [-4.65, -1.65, 1.35, 4.35]
  const speakerYs = [3.62, 3.92, 4.24, 4.56]

  /* ── 1. Restrained Physical Base Lights (Analytic Shaders Supply Smooth Area-Light Bounce!) ── */
  const houseAmbient = new THREE.HemisphereLight('#edd8bc', '#070709', 0.14)
  root.add(houseAmbient)

  // Gentle overhead architectural fill (never washes out dark obsidian floor or velvet seats)
  const overheadKey = new THREE.DirectionalLight('#ffedd4', 0.14)
  overheadKey.position.set(0, 15, 2.2)
  root.add(overheadKey)

  // Soft restrained 3-zone screen point lights (low intensity prevents sharp GGX specular bloom spikes;
  // custom per-surface area-light shaders handle rich wide-area screen color wash cleanly!)
  const screenL = new THREE.PointLight('#cfd8e0', 2.2, 17, 1.5)
  screenL.position.set(-3.1, SCREEN_CENTER_Y - 0.1, SCREEN_Z + 1.45)
  const screenC = new THREE.PointLight('#d8e0e8', 3.2, 22, 1.45)
  screenC.position.set(0, SCREEN_CENTER_Y, SCREEN_Z + 1.8)
  const screenR = new THREE.PointLight('#cfd8e0', 2.2, 17, 1.5)
  screenR.position.set(3.1, SCREEN_CENTER_Y - 0.1, SCREEN_Z + 1.45)
  root.add(screenL, screenC, screenR)

  /* ── 2. Pitch-Black Velvet Acoustic Proscenium, Side Backing & Rear Booth ── */
  const prosceniumMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#040405',
      roughness: 0.98,
      metalness: 0.0,
      specularIntensity: 0.05,
      envMapIntensity: 0.12,
      bumpMap: textures.feltBump,
      bumpScale: 0.006
    })
  )

  const frontWallGeo = track(new THREE.PlaneGeometry(HALL_WIDTH + 0.5, HALL_HEIGHT + 0.6))
  const frontWall = new THREE.Mesh(frontWallGeo, prosceniumMat)
  frontWall.position.set(0, HALL_HEIGHT * 0.5, FRONT_WALL_Z)
  markReflected(frontWall)
  root.add(frontWall)

  const sideBackGeo = track(new THREE.PlaneGeometry(HALL_DEPTH + 0.6, HALL_HEIGHT + 0.6))
  for (const side of [-1, 1]) {
    const backPlane = new THREE.Mesh(sideBackGeo, prosceniumMat)
    backPlane.position.set(
      side * (HALL_HALF_WIDTH + 0.06),
      HALL_HEIGHT * 0.5,
      (FRONT_WALL_Z + BACK_WALL_Z) * 0.5
    )
    backPlane.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2
    root.add(backPlane)
  }

  const rearWallGeo = track(new THREE.PlaneGeometry(HALL_WIDTH + 0.5, HALL_HEIGHT + 0.6))
  const rearWall = new THREE.Mesh(rearWallGeo, prosceniumMat)
  rearWall.position.set(0, HALL_HEIGHT * 0.5, BACK_WALL_Z)
  rearWall.rotation.y = Math.PI
  root.add(rearWall)

  // Smoked-glass rear projection booth port high above Row H
  const portFrameMat = track(
    new THREE.MeshStandardMaterial({ color: '#111214', roughness: 0.56, metalness: 0.42 })
  )
  const portFrame = new THREE.Mesh(
    track(new RoundedBoxGeometry(1.48, 0.5, 0.14, 2, 0.02)),
    portFrameMat
  )
  portFrame.position.set(0, 5.95, BACK_WALL_Z - 0.05)
  root.add(portFrame)

  const portGlassMat = track(
    new THREE.ShaderMaterial({
      uniforms: { uBeamIntensity: uniforms.uBeamIntensity },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uBeamIntensity;
        varying vec2 vUv;
        void main() {
          float lens = exp(-dot((vUv - 0.5) * vec2(4.8, 2.3), (vUv - 0.5) * vec2(4.8, 2.3)));
          vec3 col = vec3(0.018, 0.02, 0.024) + vec3(1.0, 0.89, 0.72) * lens * (0.14 + 1.5 * uBeamIntensity);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    })
  )
  const portGlass = new THREE.Mesh(track(new THREE.PlaneGeometry(1.3, 0.34)), portGlassMat)
  portGlass.position.set(0, 5.95, BACK_WALL_Z - 0.125)
  portGlass.rotation.y = Math.PI
  root.add(portGlass)

  /* ── 3. Signature High-Contrast Dark Fluted Acoustic Felt Walls & Razor-Crisp HDR LEDs ── */
  const ribWidthZ = WALL_RIB_PITCH - 0.054 // 34.6cm dark charcoal baffle + 5.4cm deep shadow light cove
  const ribHeight = HALL_HEIGHT - 0.12
  const ribGeo = track(new RoundedBoxGeometry(WALL_RIB_DEPTH, ribHeight, ribWidthZ, 4, 0.022))

  // Ultra-matte dark architectural wool-felt: bumpMap avoids RoundedBoxGeometry tangent-UV NaN fireflies!
  const ribMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#0e0d0c',
      roughness: 0.98,
      metalness: 0.0,
      specularIntensity: 0.06,
      envMapIntensity: 0.12,
      bumpMap: textures.feltBump,
      bumpScale: 0.018,
      roughnessMap: textures.feltRoughness
    })
  )
  ribMat.customProgramCacheKey = () => 'cinema-acoustic-rib-v6'
  ribMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWallLed = uniforms.uWallLed
    shader.uniforms.uScreenColorL = uniforms.uScreenColorL
    shader.uniforms.uScreenColorR = uniforms.uScreenColorR
    shader.uniforms.uScreenLuma = uniforms.uScreenLuma
    shader.uniforms.uWarmGraze = { value: WARM_LED_GRAZE }
    shader.uniforms.uWarmCore = { value: WARM_LED_CORE }
    shader.uniforms.uPlanHighlight = uniforms.uPlanHighlight

    shader.vertexShader =
      'varying vec3 vRibLocal;\nvarying vec3 vRibWorld;\nvarying vec3 vRibWorldNormal;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vRibLocal = position;
        vec4 ribWorldPos = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
        vRibWorld = ribWorldPos.xyz;
        vRibWorldNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);`
      )

    shader.fragmentShader =
      `varying vec3 vRibLocal;
      varying vec3 vRibWorld;
      varying vec3 vRibWorldNormal;
      uniform float uWallLed;
      uniform vec3 uScreenColorL;
      uniform vec3 uScreenColorR;
      uniform float uScreenLuma;
      uniform vec3 uWarmGraze;
      uniform vec3 uWarmCore;
      uniform float uPlanHighlight;\n` +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        // High-contrast boutique cinema chiaroscuro across every slender acoustic felt baffle:
        // razor-crisp incandescent ivory glow hugging the recessed vertical light groove,
        // rolling tightly over the 22mm chamfered shoulder into deep velvety dark-espresso felt.
        float halfW = ${(ribWidthZ * 0.5).toFixed(4)};
        float edgeDist = max(0.0, halfW - abs(vRibLocal.z));
        float wallSign = sign(vRibWorld.x);
        float inwardDepth = clamp((abs(vRibWorld.x) - ${WALL_INNER_X.toFixed(3)}) / ${WALL_RIB_DEPTH.toFixed(3)}, 0.0, 1.0);
        float cheekFacing = abs(vRibWorldNormal.z);
        float frontFacing = abs(vRibWorldNormal.x);

        // Clean floor-plinth & ceiling shadow-gap fade
        float hFrac = clamp(vRibWorld.y / ${HALL_HEIGHT.toFixed(2)}, 0.0, 1.0);
        float coveFade = smoothstep(0.006, 0.036, hFrac) * smoothstep(0.994, 0.954, hFrac);

        // Disciplined high-contrast three-lobe cove radiosity (keeps baffle center deep rich charcoal!)
        float coveDeep = exp(-edgeDist * 76.0) * (0.24 + 0.76 * cheekFacing) * mix(0.85, 1.55, inwardDepth);
        float bevelGraze = exp(-edgeDist * 26.0) * (0.14 + 0.62 * cheekFacing + 0.14 * frontFacing);
        float feltWrap = exp(-edgeDist * 9.5) * (0.12 + 0.88 * frontFacing);
        float feltBase = 0.009 * frontFacing * (0.55 + 0.45 * coveFade);

        // Soft cast ambient occlusion shadow beneath & around the 4 surround speakers
        float spkAo = 1.0;
        vec2 pYZ = vRibWorld.zy;
        spkAo *= 1.0 - 0.68 * exp(-dot((pYZ - vec2(-4.65, 3.55)) * vec2(2.0, 1.55), (pYZ - vec2(-4.65, 3.55)) * vec2(2.0, 1.55)));
        spkAo *= 1.0 - 0.68 * exp(-dot((pYZ - vec2(-1.65, 3.85)) * vec2(2.0, 1.55), (pYZ - vec2(-1.65, 3.85)) * vec2(2.0, 1.55)));
        spkAo *= 1.0 - 0.68 * exp(-dot((pYZ - vec2(1.35, 4.17)) * vec2(2.0, 1.55), (pYZ - vec2(1.35, 4.17)) * vec2(2.0, 1.55)));
        spkAo *= 1.0 - 0.68 * exp(-dot((pYZ - vec2(4.35, 4.49)) * vec2(2.0, 1.55), (pYZ - vec2(4.35, 4.49)) * vec2(2.0, 1.55)));

        // Subtle tactile wool-felt surface micro-variation
        float feltGrain = 0.94 + 0.06 * sin(vRibWorld.y * 92.0 + vRibWorld.z * 124.0) * sin(vRibWorld.y * 41.0 - vRibWorld.z * 67.0);

        vec3 ledBounce = (
          uWarmCore * coveDeep * 0.25 +
          uWarmGraze * bevelGraze * 0.072 +
          uWarmGraze * feltWrap * 0.017 +
          uWarmGraze * feltBase
        ) * coveFade * spkAo * feltGrain * uWallLed;

        // Subtle architectural top-cap rim in overhead cutaway view
        float topRim = max(0.0, vRibWorldNormal.y) * uPlanHighlight * 0.032 * uWallLed;
        ledBounce += uWarmGraze * topRim;

        // Live cinema-screen colored bounce grazing the front acoustic flutes
        float distFromScreen = max(0.0, vRibWorld.z - ${SCREEN_Z.toFixed(2)});
        float screenAtten = exp(-distFromScreen * 0.24);
        vec3 sideScreenCol = wallSign < 0.0 ? uScreenColorL : uScreenColorR;
        float facingScreen = max(0.0, -vRibWorldNormal.z) * 0.55 + frontFacing * 0.42;
        vec3 screenWash = sideScreenCol * screenAtten * facingScreen * (0.014 + 0.058 * uScreenLuma) * spkAo;

        // Hard-cap non-emitter felt radiance safely below bloom threshold (zero false bloom on wall!)
        outgoingLight = min(outgoingLight + ledBounce + screenWash, vec3(0.92));
        #include <opaque_fragment>`
      )
  }

  const totalRibs = WALL_RIB_COUNT * 2
  const ribsMesh = new THREE.InstancedMesh(ribGeo, ribMat, totalRibs)
  const dummy = new THREE.Object3D()
  let ribIdx = 0
  for (const side of [-1, 1]) {
    for (let i = 0; i < WALL_RIB_COUNT; i++) {
      const z = WALL_RIB_START_Z + (i + 0.5) * WALL_RIB_PITCH
      dummy.position.set(side * (HALL_HALF_WIDTH - WALL_RIB_DEPTH * 0.5), HALL_HEIGHT * 0.5, z)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      ribsMesh.setMatrixAt(ribIdx++, dummy.matrix)
    }
  }
  ribsMesh.instanceMatrix.needsUpdate = true
  ribsMesh.frustumCulled = false
  markReflected(ribsMesh)
  root.add(ribsMesh)

  // Architectural recessed matte-obsidian base skirting & top shadow cornice
  const trimMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#0a0909',
      roughness: 0.72,
      metalness: 0.16,
      specularIntensity: 0.15,
      envMapIntensity: 0.2
    })
  )
  const trimLen = WALL_RIB_COUNT * WALL_RIB_PITCH + 0.14
  const trimMidZ = WALL_RIB_START_Z + WALL_RIB_COUNT * WALL_RIB_PITCH * 0.5
  const trimGeo = track(new THREE.BoxGeometry(WALL_RIB_DEPTH + 0.02, 0.068, trimLen))
  for (const side of [-1, 1]) {
    const baseSkirt = new THREE.Mesh(trimGeo, trimMat)
    baseSkirt.position.set(side * (HALL_HALF_WIDTH - WALL_RIB_DEPTH * 0.52), 0.032, trimMidZ)
    const topCornice = new THREE.Mesh(trimGeo, trimMat)
    topCornice.position.set(
      side * (HALL_HALF_WIDTH - WALL_RIB_DEPTH * 0.52),
      HALL_HEIGHT - 0.032,
      trimMidZ
    )
    root.add(baseSkirt, topCornice)
  }

  // 39 Razor-Crisp Recessed True-HDR Linear LED Diffuser Filaments per wall
  // Recessed cleanly inside each vertical shadow groove so ribs sculpt the light slits in perspective!
  const stripCount = WALL_RIB_COUNT + 1
  const ledCoreGeo = track(new THREE.BoxGeometry(0.016, HALL_HEIGHT - 0.14, 0.013))
  const ledCoreMat = track(
    new THREE.ShaderMaterial({
      uniforms: {
        uWallLed: uniforms.uWallLed,
        uPlanHighlight: uniforms.uPlanHighlight,
        uColorHot: { value: new THREE.Color('#fff9ee') },
        uColorWarm: { value: new THREE.Color('#f4c786') }
      },
      vertexShader: /* glsl */ `
        varying float vY;
        varying float vUpCap;
        void main() {
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vY = wp.y / ${HALL_HEIGHT.toFixed(2)};
          vec3 wn = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
          vUpCap = abs(wn.y);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uWallLed;
        uniform float uPlanHighlight;
        uniform vec3 uColorHot;
        uniform vec3 uColorWarm;
        varying float vY;
        varying float vUpCap;
        void main() {
          float ends = smoothstep(0.006, 0.036, vY) * smoothstep(0.994, 0.955, vY);
          // Mask top/bottom end caps and balance HDR radiance in steep overhead cutaway so all 39 channels glow evenly
          float capMask = 1.0 - smoothstep(0.35, 0.85, vUpCap);
          float planCalm = mix(1.0, 0.72, uPlanHighlight);
          vec3 col = mix(uColorWarm, uColorHot, clamp(0.38 + 0.62 * uWallLed, 0.0, 1.0));
          float hdrLum = mix(0.75, 2.7, uWallLed) * ends * capMask * planCalm;
          gl_FragColor = vec4(col * hdrLum, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    })
  )

  const ledCores = new THREE.InstancedMesh(ledCoreGeo, ledCoreMat, stripCount * 2)
  let ledIdx = 0
  for (const side of [-1, 1]) {
    for (let i = 0; i < stripCount; i++) {
      const z = WALL_RIB_START_Z + i * WALL_RIB_PITCH
      dummy.position.set(side * (HALL_HALF_WIDTH - 0.068), HALL_HEIGHT * 0.5, z)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      ledCores.setMatrixAt(ledIdx++, dummy.matrix)
    }
  }
  ledCores.instanceMatrix.needsUpdate = true
  ledCores.frustumCulled = false
  markReflected(ledCores)
  root.add(ledCores)

  /* ── 4. Wall-Integrated Matte-Anodized Surround Speakers (Zero Specular Glare!) ── */
  const spkCabinetGeo = track(new RoundedBoxGeometry(0.18, 0.6, 0.4, 3, 0.018))
  const spkBezelGeo = track(new RoundedBoxGeometry(0.028, 0.57, 0.375, 2, 0.009))
  const spkGrillGeo = track(new RoundedBoxGeometry(0.024, 0.52, 0.33, 2, 0.007))
  const spkMountGeo = track(new THREE.BoxGeometry(0.09, 0.42, 0.26))

  const spkCabinetMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#0e0e10',
      roughness: 0.84,
      metalness: 0.08,
      specularIntensity: 0.14,
      envMapIntensity: 0.2
    })
  )
  const spkBezelMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#1b1a1d',
      roughness: 0.64,
      metalness: 0.28,
      specularIntensity: 0.22,
      envMapIntensity: 0.25
    })
  )
  const spkGrillMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#08080a',
      roughness: 0.96,
      metalness: 0.0,
      specularIntensity: 0.05,
      envMapIntensity: 0.1,
      bumpMap: textures.feltBump,
      bumpScale: 0.012
    })
  )

  for (const side of [-1, 1]) {
    for (let i = 0; i < speakerZs.length; i++) {
      const z = speakerZs[i]!
      const y = speakerYs[i]!
      const spk = new THREE.Group()
      const mount = new THREE.Mesh(spkMountGeo, spkCabinetMat)
      mount.position.x = side * 0.085
      const cab = new THREE.Mesh(spkCabinetGeo, spkCabinetMat)
      const bezel = new THREE.Mesh(spkBezelGeo, spkBezelMat)
      bezel.position.x = -side * 0.082
      const grill = new THREE.Mesh(spkGrillGeo, spkGrillMat)
      grill.position.x = -side * 0.089
      spk.add(mount, cab, bezel, grill)
      spk.position.set(side * (WALL_INNER_X - 0.06), y, z)
      spk.rotation.z = side * 0.16
      root.add(spk)
    }
  }

  /* ── 5. Two-Tiered Floating Honed-Obsidian Stage Apron & Dark Architectural Floor ── */
  const createStoneDeckMaterial = (surfaceKind: 'upperStage' | 'lowerStep' | 'floor') =>
    track(
      new THREE.ShaderMaterial({
        uniforms: {
          uReflection: { value: reflection.target.texture },
          uMirrorVP: { value: reflection.viewProjection },
          uRoughnessMap: { value: textures.stoneRoughness },
          uNormalMap: { value: textures.stoneNormal },
          uWallLed: uniforms.uWallLed,
          uScreenColorL: uniforms.uScreenColorL,
          uScreenColorC: uniforms.uScreenColorC,
          uScreenColorR: uniforms.uScreenColorR,
          uScreenLuma: uniforms.uScreenLuma,
          uPlanHighlight: uniforms.uPlanHighlight,
          uSurfaceKind: {
            value: surfaceKind === 'upperStage' ? 2.0 : surfaceKind === 'lowerStep' ? 1.0 : 0.0
          }
        },
        vertexShader: /* glsl */ `
          uniform mat4 uMirrorVP;
          varying vec3 vWorld;
          varying vec3 vNormalW;
          varying vec4 vRefl;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorld = wp.xyz;
            vNormalW = normalize(mat3(modelMatrix) * normal);
            vRefl = uMirrorVP * wp;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform sampler2D uReflection;
          uniform sampler2D uRoughnessMap;
          uniform sampler2D uNormalMap;
          uniform float uWallLed;
          uniform vec3 uScreenColorL;
          uniform vec3 uScreenColorC;
          uniform vec3 uScreenColorR;
          uniform float uScreenLuma;
          uniform float uPlanHighlight;
          uniform float uSurfaceKind;
          varying vec3 vWorld;
          varying vec3 vNormalW;
          varying vec4 vRefl;

          float hash12(vec2 p) {
            return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
          }

          void main() {
            vec2 p = vWorld.xz;
            float rough = texture2D(uRoughnessMap, p * 0.24).r;
            vec3 nTex = texture2D(uNormalMap, p * 0.24).xyz * 2.0 - 1.0;
            float grain = hash12(gl_FragCoord.xy) - 0.5;
            float upMask = smoothstep(0.45, 0.92, vNormalW.y);

            vec3 N = normalize(vNormalW + vec3(nTex.x, 0.0, nTex.y) * 0.075 * upMask);
            vec3 V = normalize(cameraPosition - vWorld);

            // Deep architectural honed obsidian-basalt base (rich dark luxury stone, never pale grey!)
            vec3 base = mix(vec3(0.0068, 0.0064, 0.0062), vec3(0.0135, 0.0128, 0.0122), rough);
            base *= mix(0.42, 1.0, upMask);

            // Live 3-zone screen diffuse illumination across stage apron & front promenade
            float uX = clamp((p.x + 4.4) / 8.8, 0.0, 1.0);
            vec3 zoneCol = uX < 0.5
              ? mix(uScreenColorL, uScreenColorC, uX * 2.0)
              : mix(uScreenColorC, uScreenColorR, (uX - 0.5) * 2.0);
            float distZ = max(0.0, p.y - ${SCREEN_Z.toFixed(2)});
            float screenPool = exp(-distZ * 0.23) * exp(-p.x * p.x * 0.026);
            vec3 light = base + zoneCol * screenPool * (0.02 + 0.068 * uScreenLuma) * (0.32 + 0.68 * upMask);

            // Focused warm champagne skirting pools hugging the flanking walls beneath every vertical LED channel
            float distWall = max(0.0, ${WALL_INNER_X.toFixed(3)} - abs(p.x));
            float zPhase = (p.y - ${WALL_RIB_START_Z.toFixed(3)}) / ${WALL_RIB_PITCH.toFixed(4)};
            float stripRipple = 0.78 + 0.22 * cos(zPhase * 6.2831853);
            float zValid = smoothstep(${(FRONT_WALL_Z - 0.1).toFixed(2)}, ${(WALL_RIB_START_Z + 0.15).toFixed(2)}, p.y);
            float tightSkirt = exp(-distWall * 2.55) * stripRipple * zValid;
            float midSpill = exp(-distWall * 0.92) * zValid;
            float sideScale = uSurfaceKind > 1.5 ? 0.58 : uSurfaceKind > 0.5 ? 0.85 : 1.0;
            float planLift = 1.0 + 0.18 * uPlanHighlight;
            light += vec3(0.98, 0.83, 0.62) * (tightSkirt * 0.125 + midSpill * 0.018) * sideScale * planLift * uWallLed * (0.32 + 0.68 * upMask);

            // Signature crisp beveled nosing specular lines on both floating stage tiers
            if (uSurfaceKind > 1.5) {
              float frontBevel = exp(-abs(p.y - ${STAGE_FRONT_Z.toFixed(2)}) * 28.0);
              float sideBevel = exp(-abs(abs(p.x) - ${(STAGE_WIDTH * 0.5).toFixed(3)}) * 28.0);
              float edgeCatch = max(frontBevel, sideBevel * 0.65);
              light += (zoneCol * (0.038 + 0.055 * uScreenLuma) + vec3(0.044, 0.037, 0.029) * uWallLed) * edgeCatch;
            } else if (uSurfaceKind > 0.5) {
              float frontBevel = exp(-abs(p.y - ${STAGE_STEP_FRONT_Z.toFixed(2)}) * 28.0);
              float sideBevel = exp(-abs(abs(p.x) - ${(STAGE_STEP_WIDTH * 0.5).toFixed(3)}) * 28.0);
              float edgeCatch = max(frontBevel, sideBevel * 0.7);
              light += (zoneCol * (0.032 + 0.042 * uScreenLuma) + vec3(0.04, 0.034, 0.026) * uWallLed) * edgeCatch;
              // Crisp architectural shadow gap directly beneath the floating upper stage platform
              float underUpper = exp(-max(0.0, p.y - ${STAGE_FRONT_Z.toFixed(2)}) * 9.0)
                * (1.0 - smoothstep(${(STAGE_WIDTH * 0.48).toFixed(2)}, ${(STAGE_WIDTH * 0.51).toFixed(2)}, abs(p.x)));
              light *= 1.0 - 0.76 * underUpper;
            }

            // Real-time 9-tap frosted honed-obsidian planar reflection (live cinema screen + fluted LEDs)
            float reflZone = uSurfaceKind > 0.5
              ? upMask
              : upMask * (1.0 - smoothstep(${(STAGE_STEP_FRONT_Z + 0.5).toFixed(2)}, ${(ROW_FIRST_Z + 1.4).toFixed(2)}, p.y));
            if (reflZone > 0.01 && vRefl.w > 0.001) {
              vec2 uv = (vRefl.xy / vRefl.w) * 0.5 + 0.5;
              uv += vec2(nTex.x, nTex.y) * 0.004 * (0.5 + rough);
              vec2 edgeFade = smoothstep(vec2(0.0), vec2(0.07), min(uv, 1.0 - uv));
              float mask = edgeFade.x * edgeFade.y * reflZone;
              if (mask > 0.001) {
                float dist = max(0.25, p.y - ${SCREEN_Z.toFixed(2)});
                float lod = 2.0 + 1.55 * smoothstep(0.6, 5.2, dist) + (rough - 0.5) * 1.1;
                vec2 s = vec2(0.006, 0.019) * (0.8 + lod * 0.34);
                vec3 refl = textureLod(uReflection, uv + grain * s * 0.4, lod).rgb * 0.30;
                refl += textureLod(uReflection, uv + vec2(0.0, s.y), lod).rgb * 0.16;
                refl += textureLod(uReflection, uv - vec2(0.0, s.y), lod).rgb * 0.14;
                refl += textureLod(uReflection, uv + vec2(s.x, 0.0), lod).rgb * 0.10;
                refl += textureLod(uReflection, uv - vec2(s.x, 0.0), lod).rgb * 0.10;
                refl += textureLod(uReflection, uv + vec2(s.x, s.y) * 0.75, lod + 0.4).rgb * 0.05;
                refl += textureLod(uReflection, uv + vec2(-s.x, s.y) * 0.75, lod + 0.4).rgb * 0.05;
                refl += textureLod(uReflection, uv + vec2(s.x, -s.y) * 0.75, lod + 0.4).rgb * 0.05;
                refl += textureLod(uReflection, uv + vec2(-s.x, -s.y) * 0.75, lod + 0.4).rgb * 0.05;

                // Soft-clamp reflection sample so bright LED reflections stay silky satin, never blooming spots
                refl = refl / (vec3(1.0) + refl * 0.45);
                float ndotv = max(dot(N, V), 0.0);
                float fres = mix(0.11, 0.36, pow(1.0 - ndotv, 2.4));
                float gloss = mix(1.24, 0.54, rough);
                float deckGain = uSurfaceKind > 1.5 ? 0.98 : uSurfaceKind > 0.5 ? 0.74 : 0.48;
                light += refl * mask * fres * gloss * deckGain;
              }
            }

            // Grounded contact AO shadow in front of lower stage step & recessed aisle cove wash
            if (uSurfaceKind < 0.5) {
              float stepShadow = exp(-max(0.0, p.y - ${STAGE_STEP_FRONT_Z.toFixed(2)}) * 3.4)
                * (1.0 - smoothstep(${(STAGE_STEP_WIDTH * 0.48).toFixed(2)}, ${(STAGE_STEP_WIDTH * 0.52).toFixed(2)}, abs(p.x)));
              light *= 1.0 - 0.68 * stepShadow;

              float aisleMask = 1.0 - smoothstep(${(AISLE_WIDTH * 0.44).toFixed(2)}, ${(AISLE_WIDTH * 0.6).toFixed(2)}, abs(p.x));
              float inSeating = smoothstep(${(ROW_FIRST_Z - 0.5).toFixed(2)}, ${(ROW_FIRST_Z + 0.2).toFixed(2)}, p.y);
              float rowPhase = fract((p.y - ${(ROW_FIRST_Z - ROW_PITCH_Z * 0.52).toFixed(3)}) / ${ROW_PITCH_Z.toFixed(3)});
              float riserBounce = exp(-rowPhase * 14.0) * aisleMask * inSeating;
              light += vec3(0.95, 0.78, 0.54) * riserBounce * 0.032 * uWallLed * (0.7 + 0.3 * upMask);
            }

            light = min(light + grain * 0.0024, vec3(0.96));
            gl_FragColor = vec4(max(light, vec3(0.0)), 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `
      })
    )

  const upperStageMat = createStoneDeckMaterial('upperStage')
  const lowerStepMat = createStoneDeckMaterial('lowerStep')
  const floorMat = createStoneDeckMaterial('floor')

  // Upper floating honed-obsidian stage platform + recessed shadow plinth
  const upperStageDeck = new THREE.Mesh(
    track(new RoundedBoxGeometry(STAGE_WIDTH, 0.14, STAGE_DEPTH, 4, 0.03)),
    upperStageMat
  )
  upperStageDeck.position.set(0, STAGE_HEIGHT - 0.07, (STAGE_BACK_Z + STAGE_FRONT_Z) * 0.5)
  root.add(upperStageDeck)

  const shadowPlinthMat = track(
    new THREE.MeshPhysicalMaterial({ color: '#040405', roughness: 0.98, specularIntensity: 0.04 })
  )
  const upperPlinth = new THREE.Mesh(
    track(new THREE.BoxGeometry(STAGE_WIDTH - 0.28, STAGE_HEIGHT - STAGE_LOWER_HEIGHT - 0.11, STAGE_DEPTH - 0.22)),
    shadowPlinthMat
  )
  upperPlinth.position.set(
    0,
    STAGE_LOWER_HEIGHT + (STAGE_HEIGHT - STAGE_LOWER_HEIGHT - 0.11) * 0.5,
    (STAGE_BACK_Z + STAGE_FRONT_Z) * 0.5 - 0.05
  )
  root.add(upperPlinth)

  // Lower wide architectural stone tread step
  const lowerStepDepth = STAGE_STEP_FRONT_Z - STAGE_BACK_Z
  const lowerStageStep = new THREE.Mesh(
    track(new RoundedBoxGeometry(STAGE_STEP_WIDTH, STAGE_LOWER_HEIGHT, lowerStepDepth, 4, 0.026)),
    lowerStepMat
  )
  lowerStageStep.position.set(0, STAGE_LOWER_HEIGHT * 0.5, (STAGE_BACK_Z + STAGE_STEP_FRONT_Z) * 0.5)
  root.add(lowerStageStep)

  // Base flat promenade floor
  const baseFloor = new THREE.Mesh(
    track(new THREE.PlaneGeometry(HALL_WIDTH + 0.5, HALL_DEPTH + 0.5)),
    floorMat
  )
  baseFloor.rotation.x = -Math.PI / 2
  baseFloor.position.set(0, 0, (FRONT_WALL_Z + BACK_WALL_Z) * 0.5)
  root.add(baseFloor)

  // 8 Tiered stadium seating risers + subtle indirect under-nosing central aisle cove strips
  const stepCoveMat = track(
    new THREE.ShaderMaterial({
      uniforms: {
        uWallLed: uniforms.uWallLed,
        uColor: { value: new THREE.Color('#f4ca90') }
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uWallLed;
        uniform vec3 uColor;
        varying vec2 vUv;
        void main() {
          float edgeX = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
          float edgeY = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.65, vUv.y);
          float hdr = mix(0.4, 1.12, uWallLed) * edgeX * edgeY;
          gl_FragColor = vec4(uColor * hdr, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    })
  )

  for (let row = 1; row < HALL_ROWS; row++) {
    const riserY = rowFloorY(row)
    const startZ = rowZ(row) - ROW_PITCH_Z * 0.52
    const depthZ = BACK_WALL_Z - startZ
    const riser = new THREE.Mesh(track(new THREE.BoxGeometry(HALL_WIDTH, ROW_STEP_Y, depthZ)), floorMat)
    riser.position.set(0, riserY - ROW_STEP_Y * 0.5, startZ + depthZ * 0.5)
    root.add(riser)

    const stepCove = new THREE.Mesh(
      track(new THREE.PlaneGeometry(AISLE_WIDTH - 0.18, 0.015)),
      stepCoveMat
    )
    stepCove.position.set(0, riserY - 0.022, startZ - 0.002)
    stepCove.rotation.y = Math.PI
    root.add(stepCove)
  }

  /* ── 6. Giant Curved Cinema Screen & Recessed Matte-Velvet Proscenium Reveal ── */
  const screenTexture = track(new THREE.CanvasTexture(screenCanvas))
  screenTexture.colorSpace = THREE.SRGBColorSpace
  screenTexture.minFilter = THREE.LinearMipmapLinearFilter
  screenTexture.magFilter = THREE.LinearFilter
  screenTexture.generateMipmaps = true
  screenTexture.anisotropy = 8

  const prosceniumFrameMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#040406',
      roughness: 0.98,
      metalness: 0.0,
      specularIntensity: 0.04,
      envMapIntensity: 0.08
    })
  )
  const bezelThick = 0.16
  const bezelDepth = 0.22
  const topBezel = new THREE.Mesh(
    track(new THREE.BoxGeometry(SCREEN_WIDTH + bezelThick * 2, bezelThick, bezelDepth)),
    prosceniumFrameMat
  )
  topBezel.position.set(0, SCREEN_CENTER_Y + SCREEN_HEIGHT * 0.5 + bezelThick * 0.5, SCREEN_Z + 0.02)
  const botBezel = new THREE.Mesh(
    track(new THREE.BoxGeometry(SCREEN_WIDTH + bezelThick * 2, bezelThick, bezelDepth)),
    prosceniumFrameMat
  )
  botBezel.position.set(0, SCREEN_CENTER_Y - SCREEN_HEIGHT * 0.5 - bezelThick * 0.5, SCREEN_Z + 0.02)
  const sideBezelGeo = track(new THREE.BoxGeometry(bezelThick, SCREEN_HEIGHT, bezelDepth))
  const leftBezel = new THREE.Mesh(sideBezelGeo, prosceniumFrameMat)
  leftBezel.position.set(-(SCREEN_WIDTH * 0.5 + bezelThick * 0.5), SCREEN_CENTER_Y, SCREEN_Z + 0.02)
  const rightBezel = new THREE.Mesh(sideBezelGeo, prosceniumFrameMat)
  rightBezel.position.set(SCREEN_WIDTH * 0.5 + bezelThick * 0.5, SCREEN_CENTER_Y, SCREEN_Z + 0.02)
  markReflected(topBezel)
  markReflected(botBezel)
  markReflected(leftBezel)
  markReflected(rightBezel)
  root.add(topBezel, botBezel, leftBezel, rightBezel)

  // Gently curved panoramic screen geometry (9cm architectural concave wrap across 8.64m)
  const screenGeo = track(new THREE.PlaneGeometry(SCREEN_WIDTH, SCREEN_HEIGHT, 44, 10))
  const sPos = screenGeo.getAttribute('position')
  for (let i = 0; i < sPos.count; i++) {
    const nx = sPos.getX(i) / (SCREEN_WIDTH * 0.5)
    sPos.setZ(i, 0.09 * nx * nx)
  }
  screenGeo.computeVertexNormals()

  const screenMat = track(
    new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: screenTexture },
        uAspect: uniforms.uAspect,
        uHouseLights: uniforms.uHouseLights
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        uniform float uAspect;
        uniform float uHouseLights;
        varying vec2 vUv;

        void main() {
          const float nativeAspect = ${(SCREEN_WIDTH / SCREEN_HEIGHT).toFixed(6)};
          vec2 uv = vUv;
          if (uAspect < nativeAspect - 0.01) {
            float ratio = nativeAspect / uAspect;
            uv.x = (uv.x - 0.5) * ratio + 0.5;
          } else if (uAspect > nativeAspect + 0.01) {
            float ratio = uAspect / nativeAspect;
            uv.y = (uv.y - 0.5) * ratio + 0.5;
          }

          // Deep matte velvet masking curtain outside active film frame aspect
          if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
            vec3 maskCol = vec3(0.0025, 0.0026, 0.003) + vec3(0.0018, 0.0016, 0.0014) * uHouseLights;
            gl_FragColor = vec4(maskCol, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
            return;
          }

          vec3 col = texture2D(uMap, uv).rgb;
          float r = length((vUv - 0.5) * vec2(1.0, 0.92));
          float vignette = 1.0 - 0.048 * smoothstep(0.32, 0.8, r);
          float weave = 1.0 + 0.0032 * sin(vUv.x * 680.0) * sin(vUv.y * 380.0);
          vec3 ambientLift = vec3(0.0022, 0.002, 0.0018) * uHouseLights;
          // Calibrated cinema projection brightness: crisp luminous whites safely below bloom threshold
          vec3 projected = col * vignette * weave * 1.12 + ambientLift;
          gl_FragColor = vec4(projected, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    })
  )

  const screenMesh = new THREE.Mesh(screenGeo, screenMat)
  screenMesh.position.set(0, SCREEN_CENTER_Y, SCREEN_Z)
  screenMesh.name = 'CinemaScreen'
  markReflected(screenMesh)
  root.add(screenMesh)

  /* ── 7. 80 Ultra-Plush Matte Velvet Cinema Armchairs (Zero Glossy Plastic Specular!) ── */
  const seatGeo = track(createCinemaSeatUpholsteryGeometry())
  const seatMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#ffffff', // Multiplied by per-instance dark-espresso velvet color
      roughness: 0.96,
      metalness: 0.0,
      specularIntensity: 0.06, // Real velvet/mohair has silky fuzzy sheen, NEVER sharp plastic dots!
      envMapIntensity: 0.16,
      sheen: 0.92,
      sheenRoughness: 0.62,
      sheenColor: new THREE.Color('#5a534a'),
      bumpMap: textures.velvetBump,
      bumpScale: 0.014,
      roughnessMap: textures.velvetRoughness
    })
  )
  seatMat.customProgramCacheKey = () => 'cinema-velvet-seat-v5'
  seatMat.onBeforeCompile = (shader) => {
    shader.uniforms.uScreenColorL = uniforms.uScreenColorL
    shader.uniforms.uScreenColorC = uniforms.uScreenColorC
    shader.uniforms.uScreenColorR = uniforms.uScreenColorR
    shader.uniforms.uScreenLuma = uniforms.uScreenLuma
    shader.uniforms.uWallLed = uniforms.uWallLed
    shader.uniforms.uPlanHighlight = uniforms.uPlanHighlight

    shader.vertexShader =
      'varying vec3 vSeatLocal;\nvarying vec3 vSeatWorld;\nvarying vec3 vSeatNormalW;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vSeatLocal = position;
        vec4 swp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
        vSeatWorld = swp.xyz;
        vSeatNormalW = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * objectNormal);`
      )

    shader.fragmentShader =
      `varying vec3 vSeatLocal;
      varying vec3 vSeatWorld;
      varying vec3 vSeatNormalW;
      uniform vec3 uScreenColorL;
      uniform vec3 uScreenColorC;
      uniform vec3 uScreenColorR;
      uniform float uScreenLuma;
      uniform float uWallLed;
      uniform float uPlanHighlight;\n` +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        // Deep floor & inter-cushion shadow occlusion, blooming smoothly into soft velvet headrest crown
        float hMask = smoothstep(0.14, 1.06, vSeatLocal.y);
        outgoingLight *= mix(0.36, 1.08, hMask);

        vec3 N = normalize(vSeatNormalW);
        vec3 V = normalize(cameraPosition - vSeatWorld);
        float ndotv = max(dot(N, V), 0.0);
        // Broad, buttery velvet grazing envelope (never sharp/glossy)
        float velvetRim = pow(1.0 - ndotv, 1.9);
        float softNap = pow(1.0 - ndotv, 1.25);

        // Live 3-zone colored cinema screen grazing rim sheen hugging every pillowy headrest crown
        float uX = clamp((vSeatWorld.x + 4.6) / 9.2, 0.0, 1.0);
        vec3 screenCol = uX < 0.5
          ? mix(uScreenColorL, uScreenColorC, uX * 2.0)
          : mix(uScreenColorC, uScreenColorR, (uX - 0.5) * 2.0);
        vec3 toScreen = normalize(vec3(0.0, ${SCREEN_CENTER_Y.toFixed(2)}, ${SCREEN_Z.toFixed(2)}) - vSeatWorld);
        float screenSide = 0.36 + 0.64 * max(0.0, dot(N, toScreen) * 0.5 + 0.5);
        float crownMask = smoothstep(0.32, 1.04, vSeatLocal.y);
        float distAtten = exp(-max(0.0, vSeatWorld.z - ${ROW_FIRST_Z.toFixed(2)}) * 0.055);
        outgoingLight += screenCol * velvetRim * crownMask * screenSide * distAtten * (0.064 + 0.165 * uScreenLuma);

        // Silky mohair-velvet top-crown softness (replicates reference's touchable foreground headrests!)
        float crownSheen = pow(max(0.0, N.y), 1.35) * smoothstep(0.54, 1.05, vSeatLocal.y);
        outgoingLight += (vec3(0.028, 0.025, 0.022) * (0.5 + 0.5 * uWallLed) + screenCol * 0.036 * uScreenLuma) * crownSheen;

        // Warm champagne grazing light from the flanking fluted LED walls
        float sideProximity = exp(-max(0.0, ${WALL_INNER_X.toFixed(2)} - abs(vSeatWorld.x)) * 0.58);
        float sideFacing = max(0.0, N.x * sign(vSeatWorld.x)) * 0.62 + max(0.0, N.y) * 0.38;
        outgoingLight += vec3(0.96, 0.82, 0.61) * sideProximity * sideFacing * (0.022 + 0.044 * softNap) * uWallLed;

        // Restrained velvet top contour definition in overhead cutaway view
        float planSculpt = max(0.0, N.y) * smoothstep(0.52, 1.05, vSeatLocal.y) * uPlanHighlight;
        outgoingLight += vec3(0.024, 0.022, 0.019) * planSculpt * (0.55 + 0.45 * uWallLed);

        // Luminous warm-champagne highlight on the selected seat during Plan & Crane Dive
        #ifdef USE_INSTANCING_COLOR
          float selSignal = smoothstep(0.45, 0.82, vColor.r - vColor.b * 0.65);
          outgoingLight += vec3(0.96, 0.74, 0.48) * selSignal * uPlanHighlight * (0.16 + 0.28 * crownSheen);
        #endif

        // Clamp velvet safely below bloom threshold so chairs remain 100% tactile matte velvet!
        outgoingLight = min(outgoingLight, vec3(0.92));
        #include <opaque_fragment>`
      )
  }

  const hardwareGeo = track(createCinemaSeatHardwareGeometry())
  const hardwareMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#221f1c',
      roughness: 0.58,
      metalness: 0.45,
      specularIntensity: 0.25,
      envMapIntensity: 0.25
    })
  )

  const totalSeats = HALL_ROWS * HALL_COLS
  const seatsMesh = new THREE.InstancedMesh(seatGeo, seatMat, totalSeats)
  const hardwareMesh = new THREE.InstancedMesh(hardwareGeo, hardwareMat, totalSeats)
  const tmpPos = new THREE.Vector3()
  for (let row = 0; row < HALL_ROWS; row++) {
    for (let col = 0; col < HALL_COLS; col++) {
      seatBasePosition({ row, col }, tmpPos)
      dummy.position.copy(tmpPos)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      const idx = seatIndex({ row, col })
      seatsMesh.setMatrixAt(idx, dummy.matrix)
      hardwareMesh.setMatrixAt(idx, dummy.matrix)
      seatsMesh.setColorAt(idx, SEAT_IDLE_COLOR)
    }
  }
  seatsMesh.instanceMatrix.needsUpdate = true
  hardwareMesh.instanceMatrix.needsUpdate = true
  seatsMesh.frustumCulled = false
  hardwareMesh.frustumCulled = false
  if (seatsMesh.instanceColor) seatsMesh.instanceColor.needsUpdate = true
  root.add(seatsMesh, hardwareMesh)

  /* ── 8. Velvet-Black Acoustic Ceiling & 3D Recessed Paired HDR Pinhole Downlights ── */
  const ceilingGroup = new THREE.Group()
  ceilingGroup.name = 'AcousticCeiling'

  const ceilingSlabMat = track(
    new THREE.ShaderMaterial({
      uniforms: {
        uCeilingOpacity: uniforms.uCeilingOpacity,
        uScreenColorC: uniforms.uScreenColorC,
        uScreenLuma: uniforms.uScreenLuma,
        uWallLed: uniforms.uWallLed
      },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uCeilingOpacity;
        uniform vec3 uScreenColorC;
        uniform float uScreenLuma;
        uniform float uWallLed;
        varying vec3 vWorld;
        void main() {
          if (uCeilingOpacity < 0.005) discard;
          // Deep velvety architectural obsidian ceiling (matches reference video's dark overhead void!)
          float dist = max(0.0, vWorld.z - ${SCREEN_Z.toFixed(2)});
          float screenWash = exp(-dist * 0.36) * exp(-vWorld.x * vWorld.x * 0.048);
          float sideCove = exp(-max(0.0, ${WALL_INNER_X.toFixed(2)} - abs(vWorld.x)) * 2.75);
          vec2 panelGrid = abs(fract(vWorld.xz * vec2(0.5, 0.44)) - 0.5);
          float seam = smoothstep(0.475, 0.495, max(panelGrid.x, panelGrid.y));
          vec3 col = vec3(0.0022, 0.0022, 0.0026) * (1.0 - 0.4 * seam);
          col += uScreenColorC * screenWash * (0.004 + 0.015 * uScreenLuma);
          col += vec3(0.95, 0.78, 0.56) * sideCove * 0.016 * uWallLed;
          gl_FragColor = vec4(col, uCeilingOpacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    })
  )
  const ceilingSlab = new THREE.Mesh(
    track(new THREE.PlaneGeometry(HALL_WIDTH + 0.5, HALL_DEPTH + 0.5)),
    ceilingSlabMat
  )
  ceilingSlab.rotation.x = Math.PI / 2
  ceilingSlab.position.set(0, HALL_HEIGHT, (FRONT_WALL_Z + BACK_WALL_Z) * 0.5)
  ceilingGroup.add(ceilingSlab)

  // 3D Recessed Paired Architectural Pinhole Downlights (4 rows × 5 pairs = 40 fixtures)
  const downlightRowsZ = [-6.65, -4.35, -1.95, 0.55]
  const downlightPairsX = [-3.85, -1.92, 0, 1.92, 3.85]
  const pairOffset = 0.24
  const totalPinholes = downlightRowsZ.length * downlightPairsX.length * 2

  const bezelRingGeo = track(new THREE.RingGeometry(0.036, 0.068, 20))
  const bezelRingMat = track(
    new THREE.ShaderMaterial({
      uniforms: {
        uCeilingOpacity: uniforms.uCeilingOpacity,
        uHouseLights: uniforms.uHouseLights
      },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        void main() {
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uCeilingOpacity;
        uniform float uHouseLights;
        void main() {
          if (uCeilingOpacity < 0.005) discard;
          vec3 col = vec3(0.02, 0.018, 0.016) * (0.35 + 0.65 * uHouseLights);
          gl_FragColor = vec4(col, uCeilingOpacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    })
  )

  const emitterDiscGeo = track(new THREE.CircleGeometry(0.036, 20))
  const emitterDiscMat = track(
    new THREE.ShaderMaterial({
      uniforms: {
        uHouseLights: uniforms.uHouseLights,
        uCeilingOpacity: uniforms.uCeilingOpacity
      },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uHouseLights;
        uniform float uCeilingOpacity;
        varying vec2 vUv;
        void main() {
          if (uCeilingOpacity < 0.005) discard;
          float r = length(vUv - 0.5) * 2.0;
          float core = smoothstep(1.0, 0.14, r);
          vec3 tint = mix(vec3(1.0, 0.85, 0.64), vec3(1.0, 0.96, 0.89), core * (0.45 + 0.55 * uHouseLights));
          float hdr = mix(0.45, 4.3, uHouseLights) * core;
          gl_FragColor = vec4(tint * hdr, uCeilingOpacity);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    })
  )

  const pinholeAuraGeo = track(new THREE.PlaneGeometry(0.22, 0.22))
  const pinholeAuraMat = track(
    new THREE.ShaderMaterial({
      uniforms: {
        uHalo: { value: textures.pinholeHalo },
        uHouseLights: uniforms.uHouseLights,
        uCeilingOpacity: uniforms.uCeilingOpacity
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uHalo;
        uniform float uHouseLights;
        uniform float uCeilingOpacity;
        varying vec2 vUv;
        void main() {
          vec4 tex = texture2D(uHalo, vUv);
          float alpha = tex.a * uCeilingOpacity * mix(0.05, 0.3, uHouseLights);
          gl_FragColor = vec4(tex.rgb * mix(0.22, 0.78, uHouseLights), alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    })
  )

  const bezelRings = new THREE.InstancedMesh(bezelRingGeo, bezelRingMat, totalPinholes)
  const emitterDiscs = new THREE.InstancedMesh(emitterDiscGeo, emitterDiscMat, totalPinholes)
  const pinholeAuras = new THREE.InstancedMesh(pinholeAuraGeo, pinholeAuraMat, totalPinholes)

  let pIdx = 0
  for (const z of downlightRowsZ) {
    for (const cx of downlightPairsX) {
      for (const side of [-1, 1]) {
        const px = cx + side * (pairOffset * 0.5)
        dummy.position.set(px, HALL_HEIGHT - 0.012, z)
        dummy.rotation.set(Math.PI / 2, 0, 0)
        dummy.scale.set(1, 1, 1)
        dummy.updateMatrix()
        bezelRings.setMatrixAt(pIdx, dummy.matrix)

        dummy.position.set(px, HALL_HEIGHT - 0.018, z)
        dummy.updateMatrix()
        emitterDiscs.setMatrixAt(pIdx, dummy.matrix)

        dummy.position.set(px, HALL_HEIGHT - 0.025, z)
        dummy.updateMatrix()
        pinholeAuras.setMatrixAt(pIdx, dummy.matrix)
        pIdx++
      }
    }
  }
  bezelRings.instanceMatrix.needsUpdate = true
  emitterDiscs.instanceMatrix.needsUpdate = true
  pinholeAuras.instanceMatrix.needsUpdate = true
  bezelRings.frustumCulled = false
  emitterDiscs.frustumCulled = false
  pinholeAuras.frustumCulled = false
  emitterDiscs.renderOrder = 2
  pinholeAuras.renderOrder = 3
  ceilingGroup.add(bezelRings, emitterDiscs, pinholeAuras)
  root.add(ceilingGroup)

  /* ── 9. Whisper-Subtle Overhead Projection Beam & Upper Dust Vault (Screening Only) ── */
  const beamGroup = new THREE.Group()
  beamGroup.name = 'ProjectionVaultBeam'
  const beamOrigin = new THREE.Vector3(0, 5.95, BACK_WALL_Z - 0.18)
  const beamTarget = new THREE.Vector3(0, SCREEN_CENTER_Y + 0.52, SCREEN_Z + 0.5)
  const beamVec = beamTarget.clone().sub(beamOrigin)
  const beamLen = beamVec.length()
  const beamDir = beamVec.clone().normalize()

  const beamConeGeo = track(new THREE.CylinderGeometry(3.0, 0.15, beamLen * 0.58, 36, 1, true))
  const beamConeMat = track(
    new THREE.ShaderMaterial({
      uniforms: {
        uBeamIntensity: uniforms.uBeamIntensity,
        uCeilingOpacity: uniforms.uCeilingOpacity,
        uScreenColorC: uniforms.uScreenColorC
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormalW;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vNormalW = normalize(mat3(modelMatrix) * normal);
          vViewDir = normalize(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uBeamIntensity;
        uniform float uCeilingOpacity;
        uniform vec3 uScreenColorC;
        varying vec2 vUv;
        varying vec3 vNormalW;
        varying vec3 vViewDir;
        void main() {
          float t = vUv.y;
          float fres = pow(abs(dot(normalize(vNormalW), normalize(vViewDir))), 1.85);
          float axial = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.28, 1.0, t));
          vec3 col = mix(vec3(1.0, 0.92, 0.8), uScreenColorC, 0.45);
          float alpha = fres * axial * uBeamIntensity * uCeilingOpacity * 0.072;
          gl_FragColor = vec4(col, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    })
  )
  const beamCone = new THREE.Mesh(beamConeGeo, beamConeMat)
  beamCone.position.copy(beamOrigin).addScaledVector(beamDir, beamLen * 0.29)
  beamCone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), beamDir)
  beamGroup.add(beamCone)

  const dustCount = 140
  const dustPos = new Float32Array(dustCount * 3)
  const dustSeeds = new Float32Array(dustCount)
  const perpA = new THREE.Vector3(1, 0, 0)
  const perpB = beamDir.clone().cross(perpA).normalize()
  for (let i = 0; i < dustCount; i++) {
    const t = 0.05 + 0.54 * Math.random()
    const r = THREE.MathUtils.lerp(0.16, 2.2, t) * Math.sqrt(Math.random())
    const a = Math.random() * Math.PI * 2
    const pt = beamOrigin
      .clone()
      .addScaledVector(beamDir, beamLen * t)
      .addScaledVector(perpA, Math.cos(a) * r)
      .addScaledVector(perpB, Math.sin(a) * r * 0.52)
    pt.y = Math.max(pt.y, 4.8)
    dustPos[i * 3] = pt.x
    dustPos[i * 3 + 1] = pt.y
    dustPos[i * 3 + 2] = pt.z
    dustSeeds[i] = Math.random()
  }
  const dustGeo = track(new THREE.BufferGeometry())
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3))
  dustGeo.setAttribute('aSeed', new THREE.BufferAttribute(dustSeeds, 1))
  const dustMat = track(
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: uniforms.uTime,
        uBeamIntensity: uniforms.uBeamIntensity,
        uCeilingOpacity: uniforms.uCeilingOpacity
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
          p.y += sin(uTime * 0.24 + aSeed * 6.283) * 0.14;
          p.x += cos(uTime * 0.17 + aSeed * 12.56) * 0.11;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = (1.1 + 1.9 * fract(aSeed * 9.17)) * (13.5 / max(1.0, -mv.z));
          vTwinkle = 0.4 + 0.6 * sin(uTime * (0.6 + aSeed * 1.4) + aSeed * 30.0);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uBeamIntensity;
        uniform float uCeilingOpacity;
        varying float vTwinkle;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float m = 1.0 - smoothstep(0.08, 0.5, d);
          float alpha = m * vTwinkle * uBeamIntensity * uCeilingOpacity * 0.24;
          gl_FragColor = vec4(1.0, 0.91, 0.76, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `
    })
  )
  const dust = new THREE.Points(dustGeo, dustMat)
  dust.frustumCulled = false
  beamGroup.add(dust)
  root.add(beamGroup)

  /* ── Per-instance seat highlight updater (warm champagne glow in plan/dive) ── */
  const seatColorTmp = new THREE.Color()
  const updateSelectedSeat = (seat: SeatCoord, hovered: SeatCoord | null) => {
    const selIdx = seatIndex(seat)
    const hovIdx = hovered ? seatIndex(hovered) : -1
    const highlight = uniforms.uPlanHighlight.value
    for (let row = 0; row < HALL_ROWS; row++) {
      for (let col = 0; col < HALL_COLS; col++) {
        const idx = row * HALL_COLS + col
        const isPrime = row >= 3 && row <= 5 && col >= 3 && col <= 6
        seatColorTmp.copy(isPrime ? SEAT_PRIME_TINT : SEAT_IDLE_COLOR)
        if (idx === selIdx && highlight > 0.005) {
          seatColorTmp.lerp(SEAT_SELECT_COLOR, highlight * 0.94)
        } else if (idx === hovIdx && highlight > 0.005) {
          seatColorTmp.lerp(SEAT_SELECT_COLOR, highlight * 0.38)
        }
        seatsMesh.setColorAt(idx, seatColorTmp)
      }
    }
    if (seatsMesh.instanceColor) seatsMesh.instanceColor.needsUpdate = true
  }

  return {
    root,
    screenMesh,
    screenTexture,
    seatsMesh,
    ceilingGroup,
    beamGroup,
    uniforms,
    lights: {
      screenL,
      screenC,
      screenR,
      houseAmbient,
      overheadKey
    },
    updateSelectedSeat,
    dispose() {
      textures.dispose()
      for (const item of disposables) item.dispose()
    }
  }
}
