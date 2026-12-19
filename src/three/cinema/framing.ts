import * as THREE from 'three'
import { CARD } from '../wall/card'
import { smooth } from '../wall/motion'

// The cinema screen sits on the room's optical centreline. The projector stays
// in the left foreground, while the screen remains fully readable beside it.
export const CARD_POS = new THREE.Vector3(0.72, 1.55, -3.8)
export const CARD_SCALE = 1.34
/** 巨幕本体与中央投影窗口的物理比例。中央影像只占巨幕的约 68%。 */
export const CINEMA_SCREEN_WIDTH = 5.62
export const CINEMA_SCREEN_HEIGHT = 3.16
export const CINEMA_PROJECTION_WIDTH = 4.12
export const CINEMA_PROJECTION_HEIGHT = CINEMA_PROJECTION_WIDTH * 9 / 16
export const PROJECTOR_POS = new THREE.Vector3(-3.58, -0.397, -0.895)
export const PROJECTOR_SCALE = 1.145
export const STAGE_POS = new THREE.Vector3(-0.04, -0.08, 1.85)
export const FLOOR_Y = -2.35
const ROOM_TARGET = new THREE.Vector3(-0.13, 1.037, -2.1)
const VERTICAL_SCREEN = new THREE.Vector3(-2.287, 4.85, -4.3)
const VERTICAL_TARGET = new THREE.Vector3(-2.04, 2.88, -2.1)
const SWEEP_END = new THREE.Vector3(0.04, -0.09, 1.91)
const Y = new THREE.Vector3(0, 1, 0)

// Tangent points on the upper flanges are better bounds than a single box.
// Most of that box, especially its two lower corners, contains air.
function silhouette() {
  const result: THREE.Vector3[] = []
  for (const [z, y] of [
    [1.16, 0.661],
    [-1.16, 0.028]
  ] as const) {
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8
      for (const x of [-0.45, -0.29])
        result.push(new THREE.Vector3(x, y + 0.535 * Math.sin(a), z + 0.535 * Math.cos(a)))
    }
  }
  for (let i = 0; i < 8; i++)
    result.push(new THREE.Vector3(i & 1 ? 0.51 : -0.54, i & 2 ? 0.24 : -1.197, i & 4 ? 0.99 : -0.99))
  result.push(new THREE.Vector3(-0.23986, -0.24812, 1.244))
  return result
}
const outlines = silhouette()
const corners = Array.from(
  { length: 4 },
  (_, i) =>
    new THREE.Vector3(
      i & 1 ? CINEMA_SCREEN_WIDTH / 2 : -CINEMA_SCREEN_WIDTH / 2,
      CARD.centerY + (i & 2 ? CINEMA_SCREEN_HEIGHT / 2 : -CINEMA_SCREEN_HEIGHT / 2),
      0
    )
)

export class ProjectorFraming {
  readonly target = new THREE.Vector3()
  readonly screen = CARD_POS.clone()
  portrait = 0
  resize(aspect: number) {
    this.portrait = 1 - THREE.MathUtils.smoothstep(aspect, 0.568, 1.05)
    this.screen.lerpVectors(CARD_POS, VERTICAL_SCREEN, this.portrait)
  }
  private readonly v = new THREE.Vector3()
  private readonly objectToView = new THREE.Matrix4()

  fit(
    camera: THREE.PerspectiveCamera,
    projector: THREE.Object3D | null,
    card: THREE.Object3D | null,
    entered: number,
    boot: number,
    zoom: number,
    pan: number,
    tilt: number
  ) {
    const aspect = camera.aspect
    const mix = smooth(boot)
    const enter = smooth(entered)
    const close = zoom * (1 - mix)
    // Move the screen towards the inspection position as the camera dollies.
    // A camera move alone makes the closer reel grow faster than the print.
    this.screen.lerpVectors(CARD_POS, VERTICAL_SCREEN, this.portrait)
    this.screen.x += close * (0.091 - 0.125 * this.portrait)
    this.screen.y -= close * (0.184 - 0.012 * this.portrait)
    this.screen.z += close * 0.72
    if (card) {
      card.scale.setScalar(CARD_SCALE * (1 + 0.047 * close))
      card.position.copy(this.screen)
      card.position.y -= CARD.centerY * card.scale.y
    }
    const radius = THREE.MathUtils.lerp(17.6 + 3.2 * (1 - enter) - close * 0.42, 7.94, mix)
    const angle = THREE.MathUtils.lerp(0.147 - 0.02 * close, 0.095, mix) + pan
    const elevation = THREE.MathUtils.lerp(1.4 + 0.85 * (1 - enter), 0.63, mix) + tilt
    this.target.lerpVectors(ROOM_TARGET, VERTICAL_TARGET, this.portrait).lerp(SWEEP_END, mix)
    camera.position.set(0, elevation, radius).applyAxisAngle(Y, angle).add(this.target)
    camera.lookAt(this.target)
    camera.updateMatrixWorld()
    const landscape = THREE.MathUtils.smoothstep(aspect, 1.32, 1.92)
    const halfHeight = 4.59 - 0.37 * landscape + 1.52 * this.portrait
    const halfWidth = 5.89 - 2.05 * this.portrait
    let tangent = Math.max(halfHeight, halfWidth / aspect) / 17.6
    tangent = THREE.MathUtils.lerp(tangent, Math.max(1.98, 2.285 / aspect) / 7.94, mix)
    const fit = (obj: THREE.Object3D, points: THREE.Vector3[], safeX: number, safeY: number) => {
      obj.updateMatrixWorld()
      this.objectToView.multiplyMatrices(camera.matrixWorldInverse, obj.matrixWorld)
      let need = 0
      for (const point of points) {
        const v = this.v.copy(point).applyMatrix4(this.objectToView)
        need = Math.max(need, Math.abs(v.x) / (-v.z * aspect * safeX), Math.abs(v.y) / (-v.z * safeY))
      }
      return need
    }
    if (projector)
      tangent = Math.max(tangent, fit(projector, outlines, 0.911 + 0.036 * close, 0.799 + 0.026 * close))
    if (card && mix < 0.5) {
      const limit = fit(card, corners, 0.915 + 0.009 * close, 0.759)
      tangent = Math.max(tangent, limit * (1 - smooth(mix * 2)))
    }
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(tangent))
    camera.updateProjectionMatrix()
  }
}
