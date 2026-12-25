import * as THREE from 'three'
import { STAGE_HEIGHT } from './hall'

/**
 * Layer mask for objects reflected onto the honed stage apron and front floor
 * (cinema screen, fluted acoustic walls, vertical HDR LED channels, and proscenium).
 */
export const REFLECTED_LAYER = 1

export function markReflected(object: THREE.Object3D): void {
  object.traverse((child) => child.layers.enable(REFLECTED_LAYER))
}

/**
 * Half-resolution HalfFloat mipmapped planar mirror pass about the upper stage
 * apron plane. Preserves HDR LED & screen radiance so the honed basalt stage
 * and front promenade reflect live film frames and warm fluted wall lights with
 * physically realistic frosted-stone sheen.
 */
export class StageReflection {
  readonly target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    generateMipmaps: true
  })
  readonly viewProjection = new THREE.Matrix4()
  private readonly mirrorCam = new THREE.PerspectiveCamera()
  private readonly reflectedTarget = new THREE.Vector3()
  private readonly planeY = STAGE_HEIGHT

  constructor() {
    this.mirrorCam.layers.set(REFLECTED_LAYER)
    this.target.texture.name = 'CinemaStageReflection'
  }

  resize(width: number, height: number): void {
    const scale = Math.min(0.5, 840 / Math.max(1, width))
    this.target.setSize(
      Math.max(1, Math.round(width * scale)),
      Math.max(1, Math.round(height * scale))
    )
  }

  render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    lookTarget: THREE.Vector3
  ): void {
    const m = this.mirrorCam
    m.position.copy(camera.position)
    m.position.y = 2 * this.planeY - camera.position.y
    this.reflectedTarget.copy(lookTarget)
    this.reflectedTarget.y = 2 * this.planeY - lookTarget.y
    m.lookAt(this.reflectedTarget)
    m.updateMatrixWorld()
    m.projectionMatrix.copy(camera.projectionMatrix)
    m.projectionMatrixInverse.copy(camera.projectionMatrixInverse)
    this.viewProjection.multiplyMatrices(m.projectionMatrix, m.matrixWorldInverse)

    const prevBg = scene.background
    const prevTarget = renderer.getRenderTarget()
    scene.background = null
    renderer.setRenderTarget(this.target)
    renderer.clear()
    renderer.render(scene, m)
    renderer.setRenderTarget(prevTarget)
    scene.background = prevBg
  }

  dispose(): void {
    this.target.dispose()
  }
}

/**
 * Lightweight 3-zone (Left / Center / Right) live color & luminance sampler
 * for the cinema screen canvas. Drives realistic colored bounce light across
 * the two-tier stage apron, fluted acoustic walls, and plush velvet seats.
 */
export class ScreenLightSampler {
  readonly left = new THREE.Color('#c8d4de')
  readonly center = new THREE.Color('#d4dde6')
  readonly right = new THREE.Color('#c8d4de')
  readonly average = new THREE.Color('#cfd8e0')
  luminance = 0.25

  private readonly targetL = new THREE.Color('#c8d4de')
  private readonly targetC = new THREE.Color('#d4dde6')
  private readonly targetR = new THREE.Color('#c8d4de')
  private readonly targetAvg = new THREE.Color('#cfd8e0')
  private targetLuma = 0.25
  private sampleCanvas: HTMLCanvasElement | null = null
  private sampleCtx: CanvasRenderingContext2D | null = null
  private lastSampleTime = -1

  sample(source: HTMLCanvasElement, elapsed: number, dt: number): void {
    if (elapsed - this.lastSampleTime >= 0.085 || this.lastSampleTime < 0) {
      this.lastSampleTime = elapsed
      this.readZones(source)
    }
    const alpha = Math.min(1, dt * 4.5)
    this.left.lerp(this.targetL, alpha)
    this.center.lerp(this.targetC, alpha)
    this.right.lerp(this.targetR, alpha)
    this.average.lerp(this.targetAvg, alpha)
    this.luminance += (this.targetLuma - this.luminance) * alpha
  }

  private readZones(source: HTMLCanvasElement): void {
    if (!this.sampleCanvas) {
      this.sampleCanvas = document.createElement('canvas')
      this.sampleCanvas.width = 6
      this.sampleCanvas.height = 4
      this.sampleCtx = this.sampleCanvas.getContext('2d', { willReadFrequently: true })
    }
    const ctx = this.sampleCtx
    if (!ctx) return
    try {
      ctx.drawImage(source, 0, 0, 6, 4)
      const data = ctx.getImageData(0, 0, 6, 4).data
      const acc = [
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [0, 0, 0, 0]
      ] as [number, number, number, number][]

      for (let y = 0; y < 4; y++) {
        for (let x = 0; x < 6; x++) {
          const i = (y * 6 + x) * 4
          const zone = x < 2 ? 0 : x < 4 ? 1 : 2
          const bucket = acc[zone]!
          bucket[0] += data[i]!
          bucket[1] += data[i + 1]!
          bucket[2] += data[i + 2]!
          bucket[3] += 1
        }
      }

      const toColor = (bucket: [number, number, number, number], out: THREE.Color) => {
        const n = Math.max(1, bucket[3])
        const r = bucket[0] / (n * 255)
        const g = bucket[1] / (n * 255)
        const b = bucket[2] / (n * 255)
        // Subtle boost to chromatic saturation so green/amber/cyan scenes bathe the darkroom vividly
        const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b
        const sat = 1.18
        const sr = THREE.MathUtils.clamp(luma + (r - luma) * sat, 0, 1)
        const sg = THREE.MathUtils.clamp(luma + (g - luma) * sat, 0, 1)
        const sb = THREE.MathUtils.clamp(luma + (b - luma) * sat, 0, 1)
        out.setRGB(
          0.08 + sr * 0.92,
          0.082 + sg * 0.918,
          0.09 + sb * 0.91,
          THREE.SRGBColorSpace
        )
        return luma
      }

      const lL = toColor(acc[0]!, this.targetL)
      const lC = toColor(acc[1]!, this.targetC)
      const lR = toColor(acc[2]!, this.targetR)
      this.targetAvg.copy(this.targetL).add(this.targetC).add(this.targetR).multiplyScalar(1 / 3)
      this.targetLuma = THREE.MathUtils.clamp((lL + lC + lR) / 3, 0.1, 1)
    } catch {
      /* retain previous sampled color when canvas is unreadable */
    }
  }

  dispose(): void {
    this.sampleCanvas = null
    this.sampleCtx = null
  }
}
