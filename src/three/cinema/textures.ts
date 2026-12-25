import * as THREE from 'three'

/** Deterministic PRNG for repeatable architectural micro-textures. */
function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Tileable value noise helper for organic multi-octave architectural surfaces. */
function buildTileNoise(size: number, seed: number): Float32Array {
  const rand = mulberry32(seed)
  const grid = new Float32Array(size * size)
  for (let i = 0; i < grid.length; i++) grid[i] = rand()
  return grid
}

function sampleTile(grid: Float32Array, gridSize: number, u: number, v: number): number {
  const x = ((u % 1) + 1) % 1 * gridSize
  const y = ((v % 1) + 1) % 1 * gridSize
  const x0 = Math.floor(x) % gridSize
  const y0 = Math.floor(y) % gridSize
  const x1 = (x0 + 1) % gridSize
  const y1 = (y0 + 1) % gridSize
  const fx = x - Math.floor(x)
  const fy = y - Math.floor(y)
  const sx = fx * fx * (3 - 2 * fx)
  const sy = fy * fy * (3 - 2 * fy)
  const a = grid[y0 * gridSize + x0]!
  const b = grid[y0 * gridSize + x1]!
  const c = grid[y1 * gridSize + x0]!
  const d = grid[y1 * gridSize + x1]!
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy
}

/** Converts a tileable scalar heightfield [0..1] into a crisp tangent-space RGBA normal map. */
function heightToNormalTexture(
  height: Float32Array,
  size: number,
  strength: number,
  repeatX: number,
  repeatY: number
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size
    const yp = (y + 1) % size
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size
      const xp = (x + 1) % size
      const hL = height[y * size + xm]!
      const hR = height[y * size + xp]!
      const hD = height[ym * size + x]!
      const hU = height[yp * size + x]!
      const dx = (hL - hR) * strength
      const dy = (hD - hU) * strength
      const dz = 1.0
      const invLen = 1 / Math.hypot(dx, dy, dz)
      const o = (y * size + x) * 4
      data[o] = Math.round((dx * invLen * 0.5 + 0.5) * 255)
      data[o + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255)
      data[o + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255)
      data[o + 3] = 255
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.colorSpace = THREE.NoColorSpace
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeatX, repeatY)
  tex.generateMipmaps = true
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

/**
 * Writes scalar map into RGBAFormat so .r, .g, and .b all carry the exact value.
 * Built-in Three.js roughnessMap reads .g (which is 0.0 in RedFormat!).
 */
function makeScalarTexture(
  height: Float32Array,
  size: number,
  repeatX: number,
  repeatY: number
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4)
  for (let i = 0; i < height.length; i++) {
    const v = Math.max(0, Math.min(255, Math.round(height[i]! * 255)))
    const o = i * 4
    data[o] = v
    data[o + 1] = v
    data[o + 2] = v
    data[o + 3] = 255
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  tex.colorSpace = THREE.NoColorSpace
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeatX, repeatY)
  tex.generateMipmaps = true
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

export interface AuditoriumTextures {
  feltBump: THREE.DataTexture
  feltRoughness: THREE.DataTexture
  velvetBump: THREE.DataTexture
  velvetRoughness: THREE.DataTexture
  stoneRoughness: THREE.DataTexture
  stoneNormal: THREE.DataTexture
  pinholeHalo: THREE.CanvasTexture
  dispose: () => void
}

/**
 * Generates high-resolution, seamless procedural PBR surface maps:
 * - Acoustic micro-ribbed architectural felt (normal + roughness)
 * - Plush luxury mohair/velvet nap with organic pile clouding (normal + roughness)
 * - Honed dark basalt / micro-cement architectural stone with mineral veining (roughness + normal)
 * - Soft optical pinhole halo for subtle recessed ceiling bezel aura
 */
export function createAuditoriumTextures(): AuditoriumTextures {
  /* ── 1. Acoustic Architectural Felt / Micro-Woven Wool Baffles ── */
  const feltSize = 256
  const feltH = new Float32Array(feltSize * feltSize)
  const feltR = new Float32Array(feltSize * feltSize)
  const feltCoarse = buildTileNoise(32, 104729)
  const feltFine = buildTileNoise(128, 104743)
  const feltRand = mulberry32(104759)
  for (let y = 0; y < feltSize; y++) {
    const v = y / feltSize
    for (let x = 0; x < feltSize; x++) {
      const u = x / feltSize
      // Subtle vertical wool slub + tight acoustic cross-weave
      const slub = sampleTile(feltCoarse, 32, u * 2.0, v * 0.45)
      const fiber = sampleTile(feltFine, 128, u, v)
      const micro = feltRand()
      const weave = ((x + (y >> 1)) & 1 ? 0.06 : -0.06) + Math.sin(u * Math.PI * 64) * 0.04
      const h = Math.max(0, Math.min(1, 0.5 + (slub - 0.5) * 0.26 + (fiber - 0.5) * 0.34 + (micro - 0.5) * 0.24 + weave))
      feltH[y * feltSize + x] = h
      feltR[y * feltSize + x] = 0.86 + (h - 0.5) * 0.16
    }
  }
  const feltBump = makeScalarTexture(feltH, feltSize, 1.4, 16)
  const feltRoughness = makeScalarTexture(feltR, feltSize, 1.4, 16)

  /* ── 2. Sculpted Luxury Velvet / Suede Upholstery Nap ── */
  const velvetSize = 256
  const velvetH = new Float32Array(velvetSize * velvetSize)
  const velvetR = new Float32Array(velvetSize * velvetSize)
  const vCloud = buildTileNoise(16, 7919)
  const vNap = buildTileNoise(64, 7927)
  const vRand = mulberry32(7933)
  for (let y = 0; y < velvetSize; y++) {
    const v = y / velvetSize
    for (let x = 0; x < velvetSize; x++) {
      const u = x / velvetSize
      // Soft directional velvet pile brush marks + micro-tufting grain
      const cloud = sampleTile(vCloud, 16, u, v * 0.7)
      const nap = sampleTile(vNap, 64, u * 1.5, v)
      const grain = vRand()
      const h = Math.max(0, Math.min(1, 0.5 + (cloud - 0.5) * 0.28 + (nap - 0.5) * 0.36 + (grain - 0.5) * 0.22))
      velvetH[y * velvetSize + x] = h
      // Subtle suede/velvet sheen variation so headrests never look plasticky
      velvetR[y * velvetSize + x] = 0.78 + (cloud - 0.5) * 0.16 + (nap - 0.5) * 0.1
    }
  }
  const velvetBump = makeScalarTexture(velvetH, velvetSize, 4.5, 4.5)
  const velvetRoughness = makeScalarTexture(velvetR, velvetSize, 4.5, 4.5)

  /* ── 3. Honed Charcoal Basalt / Micro-Cement Stage & Floor ── */
  const stoneSize = 256
  const stoneH = new Float32Array(stoneSize * stoneSize)
  const stoneR = new Float32Array(stoneSize * stoneSize)
  const sMacro = buildTileNoise(12, 31337)
  const sMid = buildTileNoise(32, 31357)
  const sFine = buildTileNoise(128, 31379)
  const sRand = mulberry32(31387)
  for (let y = 0; y < stoneSize; y++) {
    const v = y / stoneSize
    for (let x = 0; x < stoneSize; x++) {
      const u = x / stoneSize
      const macro = sampleTile(sMacro, 12, u, v)
      const mid = sampleTile(sMid, 32, u + macro * 0.08, v - macro * 0.06)
      const fine = sampleTile(sFine, 128, u, v)
      // Organic troweled micro-cement clouds + subtle architectural mineral grain
      const mineral = (sRand() - 0.5) * 0.14
      const h = Math.max(0, Math.min(1, macro * 0.45 + mid * 0.35 + fine * 0.2 + mineral))
      stoneH[y * stoneSize + x] = h
      // Honed satin stone roughness range: velvety matte zones blended with subtle polished mineral sheen
      stoneR[y * stoneSize + x] = Math.max(0.32, Math.min(0.92, 0.58 + (macro - 0.5) * 0.34 + (mid - 0.5) * 0.22 + (fine - 0.5) * 0.12))
    }
  }
  const stoneRoughness = makeScalarTexture(stoneR, stoneSize, 2.5, 2.5)
  const stoneNormal = heightToNormalTexture(stoneH, stoneSize, 0.68, 2.5, 2.5)

  /* ── 4. Calibrated Soft Bezel Aura for Recessed Ceiling Pinhole Downlights ── */
  const haloCanvas = document.createElement('canvas')
  haloCanvas.width = haloCanvas.height = 128
  const ctx = haloCanvas.getContext('2d')!
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  grad.addColorStop(0, 'rgba(255, 250, 238, 1)')
  grad.addColorStop(0.14, 'rgba(255, 240, 212, 0.88)')
  grad.addColorStop(0.34, 'rgba(242, 208, 158, 0.24)')
  grad.addColorStop(0.65, 'rgba(218, 178, 124, 0.05)')
  grad.addColorStop(1, 'rgba(210, 166, 110, 0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 128, 128)
  const pinholeHalo = new THREE.CanvasTexture(haloCanvas)
  pinholeHalo.colorSpace = THREE.SRGBColorSpace
  pinholeHalo.needsUpdate = true

  return {
    feltBump,
    feltRoughness,
    velvetBump,
    velvetRoughness,
    stoneRoughness,
    stoneNormal,
    pinholeHalo,
    dispose() {
      feltBump.dispose()
      feltRoughness.dispose()
      velvetBump.dispose()
      velvetRoughness.dispose()
      stoneRoughness.dispose()
      stoneNormal.dispose()
      pinholeHalo.dispose()
    }
  }
}
