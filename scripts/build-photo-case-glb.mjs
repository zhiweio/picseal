// Single profile source for both Blender and the standalone node exporter.
// Coordinates are in the final Y-up system. All rings wind CCW viewed from +Z.
import { createHash } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import * as THREE from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'

const palette = {
  Ivory_Edges: [0xdde4e8, 0.15, 0.32],
  Frosted_Polymer: [0xfafcff, 0, 0.24],
  Optical_Diffuser: [0xc2ceda, 0, 0.56],
  Titanium_Fasteners: [0x465361, 0.86, 0.32],
  Champagne_Index: [0xe2bb83, 0.83, 0.23]
}
const parts = []
let faces
function surface(name) {
  faces = []
  parts.push({ name, pbr: palette[name], faces })
}
function ring([l, r, b, t], z, d = 0, c = 0.003) {
  l += d
  r -= d
  b += d
  t -= d
  return [
    [l + c, b, z],
    [r - c, b, z],
    [r, b + c, z],
    [r, t - c, z],
    [r - c, t, z],
    [l + c, t, z],
    [l, t - c, z],
    [l, b + c, z]
  ]
}
function join(a, b, skip = -1) {
  a.forEach((p, i) => {
    const j = (i + 1) % a.length
    if (i !== skip) faces.push([p, a[j], b[j], b[i]])
  })
}
function loft(...sections) {
  for (let i = 1; i < sections.length; i++) join(sections[i - 1], sections[i])
}
function plate(rect, back, front, cut) {
  const a = ring(rect, back, cut),
    b = ring(rect, front, cut)
  loft(a, ring(rect, back + cut), ring(rect, front - cut), b)
  faces.push(a.toReversed(), b)
}
function block(x, y, z, w, h, d) {
  const quad = (z) => [
    [x, y, z],
    [x + w, y, z],
    [x + w, y + h, z],
    [x, y + h, z]
  ]
  const a = quad(z),
    b = quad(z + d)
  join(a, b)
  faces.push(a.toReversed(), b)
}
// Bridge a detailed edge to a single mitre. Keeping the exterior edge unsplit avoids
// T-junctions between the grip flutes and the long 45 degree bevels.
function stitch(a, b, edge) {
  faces.push([a, b, edge.at(-1)])
  for (let i = edge.length - 1; i > 0; i--) faces.push([a, edge[i], edge[i - 1]])
}
const outer = [-2.225, 2.225, 0.175, 3.525],
  opening = [-1.965, 2.171, 0.229, 3.471]
surface('Ivory_Edges')
const low = ring(outer, -0.061, 0, 0.009),
  high = ring(outer, 0.061, 0, 0.009)
// A shallow circumferential split line makes both leaves legible in profile.
const rails = [
  low,
  ring(outer, -0.03, 0, 0.009),
  ring(outer, -0.026, 0.004, 0.009),
  ring(outer, -0.014, 0.004, 0.009),
  ring(outer, -0.01, 0, 0.009),
  ring(outer, 0.021, 0, 0.009),
  ring(outer, 0.025, 0.004, 0.009),
  ring(outer, 0.039, 0.004, 0.009),
  ring(outer, 0.043, 0, 0.009),
  high
]
for (let i = 1; i < rails.length; i++) join(rails[i - 1], rails[i], 6)
const ys = [0.191, 0.288, 0.294, 0.327, 0.333, 3.367, 3.373, 3.406, 3.412, 3.509]
const zs = [-0.058, -0.044, -0.038, -0.031, -0.025, -0.007, -0.001, 0.006, 0.012, 0.059]
const flank = ys.map((y, i) =>
  zs.map((z, j) => {
    const notch = [2, 3, 6, 7].includes(i) ? 0.016 : 0
    const flute = [2, 3, 6, 7].includes(j) ? 0.006 : z >= 0.012 ? 0.0015 : 0
    return [-2.225 + Math.max(notch, flute), y, z]
  })
)
for (let i = 1; i < ys.length; i++)
  for (let j = 1; j < zs.length; j++) {
    faces.push([flank[i][j - 1], flank[i - 1][j - 1], flank[i - 1][j], flank[i][j]])
  }
stitch(low[6], low[7], flank.map((row) => row[0]).reverse())
for (let i = 1; i < rails.length; i++)
  faces.push([rails[i - 1][7], rails[i][7], flank[0][i], flank[0][i - 1]])
stitch(
  high[7],
  high[6],
  flank.map((row) => row.at(-1))
)
for (let i = 1; i < rails.length; i++)
  faces.push([rails[i][6], rails[i - 1][6], flank.at(-1)[i - 1], flank.at(-1)[i]])

const top = ring(outer, 0.07, 0.009, 0.004),
  lip = ring(opening, 0.07, -0.005)
join(high, top)
const shoulder = ring(opening, 0.07, -0.021)
loft(
  shoulder,
  ring(opening, 0.066, -0.017),
  ring(opening, 0.066, -0.013),
  ring(opening, 0.07, -0.009),
  lip
)
join(top, shoulder, 6)
const land = [top[6], top[7], shoulder[7], shoulder[6]]
const collar = (a, b, z) => [
  [-2.216 + a, land[0][1] - b, z],
  [-2.216 + a, land[1][1] + b, z],
  [-1.986 - a, land[2][1] + b, z],
  [-1.986 - a, land[3][1] - b, z]
]
const recessed = collar(0.006, 0.01, 0.067)
loft(land, collar(0.003, 0.005, 0.07), recessed)
faces.push(recessed)
loft(
  lip,
  ring(opening, 0.065),
  ring(opening, 0.028),
  ring(opening, 0.028, 0.024),
  ring(opening, -0.018, 0.024),
  ring(opening, -0.018),
  ring(opening, -0.065),
  ring(opening, -0.07, -0.005),
  ring(outer, -0.07, 0.009, 0.004),
  low
)

surface('Frosted_Polymer')
// A diamond cut on each face followed by a shallow tangent return to the
// central optically flat window. Neither the inscription nor the photo is warped.
const pane = [-1.964, 2.17, 0.23, 3.47]
const underside = ring(pane, 0.028, 0.004)
const opticalFlat = ring(pane, 0.062, 0.176, 0.056)
loft(
  underside,
  ring(pane, 0.032),
  ring(pane, 0.05),
  ring(pane, 0.054, 0.004),
  ring(pane, 0.0565, 0.008, 0.005),
  ring(pane, 0.058, 0.014, 0.009),
  ring(pane, 0.0595, 0.024, 0.014),
  ring(pane, 0.06065, 0.041, 0.024),
  ring(pane, 0.0615, 0.075, 0.038),
  ring(pane, 0.06188, 0.118, 0.047),
  opticalFlat
)
faces.push(underside.toReversed(), opticalFlat)
surface('Optical_Diffuser')
const back = ring(opening, -0.064, 0.002)
const mat = [-1.761, 1.967, 0.406, 3.294]
const seat = ring(mat, 0.002)
loft(
  back,
  ring(opening, -0.061),
  ring(opening, -0.018),
  ring(opening, -0.018, 0.025),
  ring(opening, 0.017, 0.025),
  ring(opening, 0.017, 0.039),
  ring(opening, 0.011, 0.045),
  ring(opening, 0.011, 0.052),
  ring(opening, 0.017, 0.058),
  ring(mat, 0.017, -0.015 / Math.tan(Math.PI / 12)),
  seat
)
faces.push(back.toReversed(), seat)

surface('Titanium_Fasteners')
for (const y of [0.31, 3.39]) {
  const pin = (r, z) =>
    Array.from({ length: 10 }, (_, i) => [
      -2.095 + r * Math.cos((i * Math.PI) / 5),
      y + r * Math.sin((i * Math.PI) / 5),
      z
    ])
  const a = pin(0.038, 0.067),
    b = pin(0.032, 0.07),
    c = pin(0.024, 0.07),
    d = pin(0.021, 0.068)
  loft(a, b, c, d)
  faces.push(a.toReversed(), d)
  block(-2.225, y - 0.014, 0.016, 0.016, 0.028, 0.028)
}

surface('Champagne_Index')
// One registration bar at the front, three sub-millimetre divisions on the flank.
block(-2.145, 2.973, 0.067, 0.1, 0.014, 0.003)
for (let i = 0; i < 3; i++)
  block(-2.225, 2.976 - i * 0.037, 0.016, 0.0015, 0.009, i === 0 ? 0.043 : 0.021)
// Face-area weighted split normals. Keep broad planes flat, blend the chamfers.
const vec = (p) => new THREE.Vector3(...p)
for (const part of parts) {
  const sums = new Map()
  const normals = part.faces.map((f) => {
    const n = new THREE.Vector3()
    f.forEach((p, i) => n.add(vec(p).cross(vec(f[(i + 1) % f.length]))))
    for (const p of f) {
      const key = p.join(',')
      if (!sums.has(key)) sums.set(key, [])
      sums.get(key).push(n)
    }
    return n
  })
  const position = [],
    normal = [],
    indices = []
  part.faces.forEach((f, i) => {
    const unit = normals[i].clone().normalize()
    const base = position.length / 3
    for (const p of f) {
      const sum = new THREE.Vector3()
      for (const n of sums.get(p.join(','))) if (unit.dot(n) > 0.55 * n.length()) sum.add(n)
      position.push(...p)
      normal.push(...sum.normalize().toArray())
    }
    for (let j = 2; j < f.length; j++) indices.push(base, base + j - 1, base + j)
  })
  delete part.faces
  Object.assign(part, { position, normal, indices })
}
if (process.argv.includes('--mesh')) {
  process.stdout.write(JSON.stringify(parts))
} else {
  const scene = new THREE.Scene()
  for (const {
    name,
    pbr: [color, metalness, roughness],
    position,
    normal,
    indices
  } of parts) {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
    geometry.setIndex(indices)
    const material = new THREE.MeshPhysicalMaterial({
      color,
      metalness,
      roughness,
      ior: 1.46,
      transmission: name === 'Frosted_Polymer' ? 0.98 : 0
    })
    material.name = name
    const mesh = new THREE.Mesh(geometry, material)
    mesh.name = 'Photo_Case__' + name
    mesh.userData.photoCaseShell = true
    scene.add(mesh)
  }
  globalThis.FileReader ??= class {
    async readAsArrayBuffer(blob) {
      this.result = await blob.arrayBuffer()
      this.onloadend()
    }
  }
  const glb = Buffer.from(await new GLTFExporter().parseAsync(scene, { binary: true }))
  const digest = createHash('sha256').update(glb).digest('hex').slice(0, 12)
  await writeFile(new URL('../public/assets/photo-case.glb', import.meta.url), glb)
  await writeFile(
    new URL('../src/three/wall/asset.ts', import.meta.url),
    '// Generated by the photo-case pipeline.\nexport const PHOTO_CASE_ASSET = "/assets/photo-case.glb?v=' +
      digest +
      '";\n'
  )
  console.log(
    'photo-case.glb',
    digest,
    parts.map((p) => [p.name, p.indices.length / 3])
  )
}
