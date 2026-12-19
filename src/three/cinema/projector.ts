import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Machining coordinates throughout this file are a front elevation, +X along
// the optical axis, +Z out of the control panel. The rig turns once about Y
// so the theatre can aim +Z at its glass screen.
const TAU = Math.PI * 2
const LENS_Y = -0.24812
const LENS_Z = 0.23986
const LENS_TIP = 1.244
const HINGE = 0.884
export const EXIT_RAIL = 0.81
export const EXIT_PUPIL = new THREE.Vector3(0, 0, LENS_TIP - HINGE)
export const LENS_LOCAL = new THREE.Vector3(-LENS_Z, LENS_Y, LENS_TIP)
export type ProjectorRig = ReturnType<typeof createProjector>

type Finish = THREE.MeshStandardMaterial
type Vector = [number, number, number]
type Profile = [number, number][]

/** Batch stationary parts by finish. Reels and the focusing sleeve have their
 * own local origins, independent of both the camera and transport assembly. */
class Tooling {
  private readonly parts = new Map<Finish, THREE.BufferGeometry[]>()

  add(g: THREE.BufferGeometry, mat: Finish, point: Vector, angle = 0) {
    if (angle) g.rotateZ(angle)
    g.translate(...point)
    const queue = this.parts.get(mat) ?? []
    if (g.index) {
      queue.push(g.toNonIndexed())
      g.dispose()
    } else queue.push(g)
    this.parts.set(mat, queue)
  }
  block(size: Vector, point: Vector, mat: Finish, bevel = 0, angle = 0) {
    const geometry = bevel ? new RoundedBoxGeometry(...size, 2, bevel) : new THREE.BoxGeometry(...size)
    this.add(geometry, mat, point, angle)
  }
  disc(r: number, h: number, point: Vector, mat: Finish, n = 40) {
    this.add(new THREE.CylinderGeometry(r, r, h, n).rotateX(Math.PI / 2), mat, point)
  }
  ring(r: number, t: number, point: Vector, mat: Finish, n = 64) {
    this.add(new THREE.TorusGeometry(r, t, 6, n), mat, point)
  }
  turned(profile: Profile, point: Vector, mat: Finish, n = 64) {
    const g = new THREE.LatheGeometry(
      profile.map(([r, y]) => new THREE.Vector2(r, y)),
      n
    )
    g.rotateX(Math.PI / 2)
    this.add(g, mat, point)
  }
  assemble(name: string) {
    const group = new THREE.Group()
    group.name = name
    for (const [material, parts] of this.parts) {
      const geometry = mergeGeometries(parts)
      const mesh = new THREE.Mesh(geometry, material)
      mesh.castShadow = true
      mesh.receiveShadow = true
      group.add(mesh)
      for (const part of parts) part.dispose()
    }
    this.parts.clear()
    return group
  }
}

function paint(color: string, metalness: number, roughness: number, brushed = false) {
  const material = new THREE.MeshStandardMaterial({
    color,
    metalness,
    roughness,
    envMapIntensity: 0.465
  })
  // Concentric brushing breaks up the specular lobe on the rotary parts.
  // All scene lighting stays linear through the shoulder of the metal.
  material.customProgramCacheKey = () => (brushed ? 'brushed-metal' : 'darkroom-housing')
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 machineLocal;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nmachineLocal=position;'
      )
    shader.fragmentShader =
      'varying vec3 machineLocal;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      vec3 machineP=machineLocal;
      vec3 machineEye=normalize(vViewPosition);
      float machineFresnel=pow(1.-clamp(dot(normal,machineEye),0.,1.),3.);
      vec2 machineUv=gl_FragCoord.xy;
      float noise=fract(52.982*fract(dot(machineUv,vec2(.0671,.00584))))-.5;
      float key=dot(normal,normalize(vec3(-.476,.788,.49)));
      float under=smoothstep(-1.25,.3,machineP.y);
      float edgeShade=.79+.21*key;
      float baseShade=mix(.58,.87,under);
      outgoingLight*=baseShade*edgeShade*(1.+noise*.074);
      outgoingLight+=vec3(.056,.083,.135)*machineFresnel;
      ${
        brushed
          ? `
        vec2 spindle=normalize(machineP.xy+vec2(.00001));
        vec2 d=normalize(vec2(.45,.83)+machineEye.xy*.47);
        float light=dot(spindle,d);
        float grazing=clamp(.43+normal.z*.6,0.,1.);
        float band=exp(-pow(3.*abs(light-.12),2.));
        float hot=exp(-pow(9.*abs(light-.25),2.));
        float brush=.7+.3*sin(1237.*length(machineP.xy));
        float face=smoothstep(0.,.04,abs(machineP.z))*grazing;
        outgoingLight*=mix(1.,.465+.395*band+.04*brush,face);
        outgoingLight+=vec3(.49,.735,1.)*(.13*band+.1*hot)*face*brush;
        outgoingLight+=vec3(1.,.78,.39)*.083*face*pow(max(0.,light),14.);
      `
          : `
        float castShadow=exp(-abs(machineP.y+.52)*18.);
        outgoingLight*=1.-.35*castShadow;
      `
      }
      vec3 peak=max(outgoingLight-.41,vec3(0.));
      outgoingLight=min(outgoingLight,vec3(.41))+.475*peak/(peak+.475);
      #include <opaque_fragment>`
      )
  }
  return material
}

function castEnamel() {
  // A local height field for the fine stippled, powder-coated castings.
  const n = 192
  const data = new Uint8Array(n * n)
  let state = 807
  for (let i = 0; i < data.length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    data[i] = state >>> 24
  }
  const height = new THREE.DataTexture(data, n, n, THREE.RedFormat)
  height.wrapS = height.wrapT = THREE.RepeatWrapping
  height.repeat.set(2.6, 2.6)
  height.generateMipmaps = true
  height.minFilter = THREE.LinearMipmapLinearFilter
  height.magFilter = THREE.LinearFilter
  height.needsUpdate = true
  const enamel = paint('#333841', 0.47, 0.53)
  enamel.bumpMap = height
  enamel.bumpScale = 0.00068
  return enamel
}

function plaque(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#161a20'
  ctx.fillRect(0, 0, width, height)
  ctx.textBaseline = 'middle'
  draw(ctx)
  const material = paint('#ffffff', 0.06, 0.695)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  material.map = map
  return material
}

function panelLabelling() {
  return plaque(1600, 460, (ctx) => {
    ctx.fillStyle = '#e9e3d1'
    ctx.textAlign = 'center'
    ctx.font = '600 22px Arial'
    ctx.letterSpacing = '3px'
    const words = (x: number, y: number, label: string) => ctx.fillText(label, x, y)
    words(320, 49, 'STOP')
    words(1070, 123, 'MIX')
    words(835, 123, 'VOLUME')
    words(1407, 127, 'MIC')
    ctx.fillRect(688, 84, 839, 3)
    ctx.fillRect(654, 51, 3, 351)
    ctx.fillRect(1185, 121, 2, 255)
    ctx.strokeStyle = '#ebe7de'
    ctx.lineWidth = 3
    for (const [cx, cy, r] of [
      [320, 235, 153],
      [838, 274, 96],
      [1062, 274, 96]
    ] as const) {
      ctx.beginPath()
      ctx.arc(cx, cy, r, 0.77 * Math.PI, 2.23 * Math.PI)
      ctx.stroke()
      for (let i = 0; i <= 20; i++) {
        const angle = 0.77 * Math.PI + (i * 1.46 * Math.PI) / 20
        const len = i % 5 === 0 ? 22 : 8
        ctx.save()
        ctx.translate(cx, cy)
        ctx.rotate(angle)
        ctx.fillRect(r, -2, len, 4)
        ctx.restore()
      }
    }
    words(320, 409, 'TRANSPORT')
    ctx.fillStyle = '#ed991e'
    ctx.fillRect(66, 211, 39, 10)
    ctx.fillRect(537, 211, 39, 10)
  })
}

// Two pressed flanges with real through apertures. The wound film is visible
// between them, behind the spokes and beneath the rolled outer rim.
function flange() {
  const shape = new THREE.Shape()
  shape.absarc(0, 0, 0.523, 0, TAU, false)
  for (let i = 0; i < 6; i++) {
    const a = (TAU * i) / 6
    const p = new THREE.Path()
    const at = (r: number, t: number): [number, number] => [r * Math.cos(t + a), r * Math.sin(t + a)]
    p.moveTo(...at(0.168, -0.18))
    p.quadraticCurveTo(...at(0.164, -0.26), ...at(0.19, -0.293))
    p.lineTo(...at(0.416, -0.406))
    p.quadraticCurveTo(...at(0.462, -0.419), ...at(0.465, -0.3))
    p.absarc(0, 0, 0.465, a - 0.3, a + 0.3, false)
    p.quadraticCurveTo(...at(0.462, 0.419), ...at(0.416, 0.406))
    p.lineTo(...at(0.19, 0.293))
    p.quadraticCurveTo(...at(0.164, 0.26), ...at(0.168, 0.18))
    p.absarc(0, 0, 0.168, a + 0.18, a - 0.18, true)
    p.closePath()
    shape.holes.push(p)
  }
  return new THREE.ExtrudeGeometry(shape, {
    depth: 0.008,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 24
  })
}

function finishes() {
  return {
    enamel: castEnamel(),
    chrome: paint('#d2d9db', 0.9, 0.235),
    silver: paint('#949fa8', 0.77, 0.255, true),
    nickel: paint('#747f89', 0.83, 0.274),
    shell: paint('#8e9394', 0.71, 0.307),
    bronze: paint('#d1a165', 0.76, 0.26),
    amber: paint('#eb9322', 0.38, 0.35),
    black: paint('#101419', 0.17, 0.49),
    rubber: paint('#15171c', 0.03, 0.82),
    oxide: paint('#272b34', 0.78, 0.292),
    film: paint('#302a27', 0.46, 0.39)
  }
}
type Finishes = ReturnType<typeof finishes>

function reel(m: Finishes, face: THREE.BufferGeometry, enter: boolean) {
  const part = new Tooling()
  const r = enter ? 0.404 : 0.306
  part.disc(r, 0.064, [0, 0, 0], m.film, 80)
  part.disc(0.166, 0.072, [0, 0, 0], m.black)
  for (const sign of [-1, 1]) {
    const z = 0.043 * sign
    part.add(face.clone(), m.silver, [0, 0, z - 0.004])
    part.ring(0.521, 0.009, [0, 0, z], m.chrome, 96)
    part.ring(0.494, 0.0028, [0, 0, z + 0.006 * sign], m.nickel, 96)
    part.ring(0.157, 0.006, [0, 0, z + 0.006 * sign], m.chrome)
  }
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) * TAU) / 6
    part.block(
      [0.24, 0.026, 0.013],
      [0.334 * Math.cos(a), 0.334 * Math.sin(a), 0.053],
      m.nickel,
      0.005,
      a
    )
    part.disc(0.011, 0.006, [0.126 * Math.cos(a), 0.126 * Math.sin(a), 0.057], m.oxide, 12)
  }
  for (let i = 0; i < 9; i++) part.ring(0.184 + (i * (r - 0.185)) / 8, 0.0014, [0, 0, 0.032], m.oxide)
  part.turned(
    [
      [0.109, 0.047],
      [0.101, 0.064],
      [0.078, 0.072],
      [0.072, 0.073],
      [0.066, 0.077],
      [0.001, 0.077]
    ],
    [0, 0, 0],
    m.chrome
  )
  part.disc(0.071, 0.026, [0, 0, 0.085], m.oxide)
  part.ring(0.057, 0.005, [0, 0, 0.099], m.bronze)
  part.disc(0.039, 0.015, [0, 0, 0.101], m.nickel)
  part.block([0.092, 0.025, 0.023], [0, 0, 0.114], m.black, 0.007)
  part.block([0.04, 0.008, 0.006], [0.014, 0, 0.127], m.amber)
  return part.assemble(enter ? 'ReelSupply' : 'ReelTakeup')
}

function objective(m: Finishes) {
  const fixed = new Tooling()
  const sleeve = new Tooling()
  const origin: Vector = [0, 0, 0]
  fixed.turned(
    [
      [0.172, 0.85],
      [0.172, 0.923],
      [0.164, 0.947],
      [0.144, 0.95],
      [0.144, 1.15],
      [0.137, 1.19],
      [0.129, 1.19],
      [0.127, 1.212],
      [0.112, 1.225],
      [0.08, 1.185]
    ],
    origin,
    m.oxide
  )
  fixed.ring(0.152, 0.009, [0, 0, 0.954], m.chrome)
  fixed.ring(0.141, 0.005, [0, 0, 0.977], m.bronze)
  sleeve.disc(0.151, 0.142, [0, 0, 1.062], m.rubber, 80)
  for (let i = 0; i < 60; i++) {
    const angle = (i * TAU) / 60
    sleeve.block(
      [0.009, 0.009, 0.119],
      [0.152 * Math.cos(angle), 0.152 * Math.sin(angle), 1.061],
      m.oxide,
      0,
      angle
    )
  }
  sleeve.ring(0.151, 0.0065, [0, 0, 1.131], m.chrome)
  sleeve.ring(0.145, 0.004, [0, 0, 1.165], m.bronze)
  sleeve.block([0.012, 0.02, 0.065], [0.006, 0.153, 1.087], m.amber)
  fixed.ring(0.13, 0.007, [0, 0, 1.198], m.nickel)
  fixed.ring(0.113, 0.009, [0, 0, 1.222], m.black)
  const lens = paint('#18374d', 0.62, 0.1)
  lens.emissive.set('#235164')
  lens.emissiveIntensity = 0.49
  const glass = new THREE.SphereGeometry(0.15, 40, 22)
  glass.scale(0.76, 0.76, 0.23)
  fixed.add(glass, lens, [0, 0, LENS_TIP - 0.0345])
  const barrel = fixed.assemble('Anastigmat')
  const focus = sleeve.assemble('FocusRing')
  barrel.add(focus)
  for (const mesh of barrel.children) mesh.position.z -= HINGE
  // Telescoping optical relay. On tall stages the exit pupil must clear
  // the take-up flange before it can turn up towards the elevated screen.
  const tube = new Tooling()
  tube.turned(
    [
      [0.151, 0],
      [0.151, 0.09],
      [0.139, 0.11],
      [0.139, 0.44],
      [0.13, 0.45],
      [0.13, 0.78],
      [0.15, 0.8],
      [0.15, 0.843],
      [0, 0.843]
    ],
    [0, 0, 0],
    m.oxide
  )
  for (const z of [0.075, 0.438, 0.769]) tube.ring(0.14, 0.007, [0, 0, z], m.nickel, 40)
  tube.ring(0.15, 0.005, [0, 0, 0.824], m.bronze, 40)
  const relay = tube.assemble('Portrait relay')
  relay.rotation.y = Math.PI / 2
  relay.position.set(HINGE, LENS_Y, LENS_Z)
  barrel.position.set(HINGE, LENS_Y, LENS_Z)
  barrel.rotation.y = Math.PI / 2
  return { barrel, focus, lens, relay }
}

function dial(part: Tooling, mat: Finishes, x: number, y: number, r: number, angle: number) {
  part.disc(r + 0.017, 0.022, [x, y, 0.453], mat.oxide)
  part.ring(r, 0.007, [x, y, 0.473], mat.chrome)
  part.disc(r, 0.053, [x, y, 0.493], mat.black)
  part.disc(r * 0.87, 0.013, [x, y, 0.52], mat.nickel)
  part.disc(r * 0.77, 0.009, [x, y, 0.531], mat.enamel)
  part.ring(r * 0.71, 0.002, [x, y, 0.538], mat.oxide)
  part.block(
    [r * 0.45, 0.009, 0.007],
    [x + r * 0.57 * Math.cos(angle), y + r * 0.57 * Math.sin(angle), 0.54],
    mat.amber,
    0,
    angle
  )
  for (let i = 0; i < 28; i++) {
    const a = (i * TAU) / 28
    part.block([0.007, 0.006, 0.04], [x + r * Math.cos(a), y + r * Math.sin(a), 0.493], mat.oxide, 0, a)
  }
}

function chassis(m: Finishes) {
  const body = new Tooling()
  body.block([1.88, 1.223, 0.707], [0, -0.498, -0.087], m.enamel, 0.047)
  body.block([1.942, 1.142, 0.13], [0, -0.514, -0.432], m.black, 0.038)
  body.block([1.896, 1.183, 0.016], [0, -0.505, -0.375], m.nickel, 0.006)
  body.block([1.891, 0.039, 0.825], [0, -1.118, -0.034], m.silver, 0.017)
  body.block([1.8, 0.026, 0.783], [0, -1.144, -0.034], m.black, 0.009)
  for (const x of [-0.701, 0.756]) {
    body.block([0.202, 0.046, 0.612], [x, -1.17, -0.037], m.rubber, 0.015)
    body.block([0.08, 0.197, 0.125], [x * 0.776, 0.182, -0.121], m.silver, 0.025)
  }
  body.block([1.207, 0.095, 0.144], [0.022, 0.276, -0.121], m.oxide, 0.033)
  body.block([1.062, 0.026, 0.115], [0.022, 0.317, -0.12], m.enamel, 0.011)
  // Pressed shutter cover, a thin, recessed join and the operator side plate.
  body.block([1.38, 0.649, 0.291], [0.105, -0.203, 0.292], m.oxide, 0.057)
  body.block([1.337, 0.604, 0.348], [0.129, -0.203, 0.294], m.shell, 0.076)
  body.block([1.338, 0.172, 0.024], [0.13, -0.235, 0.46], m.oxide, 0.009)
  body.block([1.255, 0.024, 0.007], [0.128, -0.456, 0.458], m.nickel)
  const modelPlate = plaque(1170, 162, (ctx) => {
    ctx.fillStyle = '#e79c36'
    ctx.fillRect(27, 24, 294, 114)
    ctx.fillStyle = '#121419'
    ctx.font = 'bold 92px Arial'
    ctx.fillText('eumig', 39, 78)
    ctx.fillStyle = '#e2e2de'
    ctx.font = 'bold 57px Arial'
    ctx.letterSpacing = '6px'
    ctx.fillText('MARK S 807', 365, 85)
  })
  body.add(new THREE.PlaneGeometry(1.135, 0.156), modelPlate, [0.067, -0.235, 0.4725])
  body.block([1.828, 0.558, 0.295], [-0.024, -0.809, 0.262], m.black, 0.029)
  body.block([1.783, 0.523, 0.039], [-0.032, -0.81, 0.417], m.nickel, 0.017)
  body.add(new THREE.PlaneGeometry(1.748, 0.499), panelLabelling(), [-0.032, -0.81, 0.437])
  dial(body, m, -0.558, -0.816, 0.124, 1.81)
  dial(body, m, 0.009, -0.86, 0.073, 1.23)
  dial(body, m, 0.256, -0.86, 0.073, 0.63)
  body.disc(0.056, 0.048, [0.681, -0.235, 0.495], m.oxide)
  body.disc(0.04, 0.016, [0.681, -0.235, 0.52], m.nickel)
  body.ring(0.04, 0.003, [0.681, -0.235, 0.529], m.chrome, 36)
  for (const x of [0.462, 0.61, 0.75]) {
    body.disc(0.051, 0.034, [x, -0.86, 0.459], m.nickel)
    body.disc(0.037, 0.016, [x, -0.86, 0.477], m.black)
    body.ring(0.028, 0.005, [x, -0.86, 0.483], m.chrome, 24)
  }
  body.block([0.064, 0.024, 0.026], [0.46, -0.696, 0.456], m.amber, 0.006)
  for (const x of [-0.88, 0.806])
    for (const y of [-1.028, -0.594]) {
      body.disc(0.018, 0.009, [x, y, 0.44], m.nickel, 16)
      body.block([0.022, 0.005, 0.003], [x, y, 0.445], m.black, 0, Math.PI / 4)
    }

  // Side cooling vanes, transport guides and belt arms.
  for (const x of [-0.94, 0.94]) {
    for (let i = 0; i < 12; i++) {
      body.block([0.009, 0.401, 0.016], [x, -0.774, -0.312 + i * 0.0435], m.black)
    }
    body.block([0.038, 0.566, 0.185], [x * 0.991, -0.184, 0.039], m.nickel, 0.012)
  }
  for (let i = 0; i < 22; i++)
    body.block([0.024, 0.012, 0.312], [-0.8 + i * 0.071, 0.114, -0.149], m.black)
  for (const [ax, ay, bx, by] of [
    [0.757, -0.055, 1.16, 0.661],
    [-0.67, -0.063, -1.16, 0.028]
  ] as const) {
    const d = Math.hypot(ax - bx, ay - by),
      a = Math.atan2(by - ay, bx - ax)
    const point: Vector = [(ax + bx) / 2, (ay + by) / 2, 0.199]
    body.block([d + 0.134, 0.156, 0.1], point, m.shell, 0.04, a)
    body.block([d - 0.087, 0.073, 0.021], [point[0], point[1], 0.248], m.nickel, 0.008, a)
    for (const [x, y] of [
      [ax, ay],
      [bx, by]
    ] as const) {
      body.disc(0.085, 0.195, [x, y, 0.237], m.oxide)
      body.disc(0.056, 0.13, [x, y, 0.295], m.chrome)
    }
  }
  for (const [x, y] of [
    [-0.713, -0.293],
    [-0.672, -0.406],
    [0.826, 0.048],
    [0.885, 0.185]
  ] as const) {
    body.disc(0.053, 0.19, [x, y, 0.288], m.oxide)
    body.disc(0.049, 0.052, [x, y, 0.373], m.silver)
    body.disc(0.025, 0.018, [x, y, 0.402], m.oxide)
  }
  const film = (ax: number, ay: number, bx: number, by: number) => {
    const d = Math.hypot(bx - ax, by - ay)
    body.block(
      [d, 0.009, 0.054],
      [(ax + bx) / 2, (ay + by) / 2, 0.376],
      m.film,
      0,
      Math.atan2(by - ay, bx - ax)
    )
  }
  film(-1.08, -0.362, -0.667, -0.455)
  film(-0.667, -0.455, -0.59, -0.32)
  film(0.815, 0.006, 0.925, 0.177)
  film(0.925, 0.177, 1.395, 0.462)
  return body.assemble('Eumig optical transport')
}

export function createProjector() {
  const root = new THREE.Group()
  const m = finishes()
  const carrier = chassis(m)
  const face = flange()
  const reelSupply = reel(m, face, true)
  const reelTakeup = reel(m, face, false)
  face.dispose()
  reelSupply.position.set(-1.16, 0.028, 0.38)
  reelTakeup.position.set(1.16, 0.661, 0.38)
  const { barrel, focus, lens, relay } = objective(m)
  carrier.add(reelSupply, reelTakeup, barrel, relay)
  carrier.rotation.y = -Math.PI / 2
  root.add(carrier)
  root.name = 'Eumig / S 807'
  return {
    root,
    reelSupply,
    reelTakeup,
    focusRing: focus,
    lens,
    barrel,
    relay,
    rest: barrel.quaternion.clone()
  }
}
