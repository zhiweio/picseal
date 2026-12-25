import * as THREE from 'three'
import { smooth } from '../wall/motion'
import {
  DEFAULT_SEAT,
  HALL_COLS,
  HALL_HALF_WIDTH,
  HALL_ROWS,
  SCREEN_CENTER_Y,
  SCREEN_HEIGHT,
  SCREEN_WIDTH,
  SCREEN_Z,
  STAGE_FRONT_Z,
  clampSeat,
  seatEyePosition,
  seatPlanAnchor,
  type SeatCoord
} from './hall'

export type CinemaViewMode = 'pov' | 'plan'

export interface ProjectedSeatPoint {
  row: number
  col: number
  /** Normalized viewport coordinates [0..1] from top-left */
  x: number
  y: number
}

export interface PlanOverlayLayout {
  seats: ProjectedSeatPoint[]
  /** Projected seat width / height in normalized viewport units */
  seatW: number
  seatH: number
  /** Projected left/right/y of the curved screen arc indicator */
  screenLeft: number
  screenRight: number
  screenY: number
  /** Projected left/right edge per row for perspective-accurate row labels */
  rowLeftXs: number[]
  rowRightXs: number[]
  rowYs: number[]
  /** Projected bottom Y below row H for the legend strip */
  legendY: number
}

export interface CameraPoseInput {
  /** Normalized 0 = seated POV, 1 = overhead cutaway plan */
  planMix: number
  /** Entrance glide progress 0..1 */
  enterMix: number
  /** Smoothly interpolated current seated eye position (supports seat-to-seat glides) */
  eyePos: THREE.Vector3
  /** Head look yaw in radians (+ left, - right) */
  yaw: number
  /** Head look pitch in radians (+ up, - down) */
  pitch: number
  /** Subtle pointer hover parallax when idle */
  parallaxX: number
  parallaxY: number
  /** Screen focus zoom 0..1 (scroll wheel in POV) */
  zoom: number
}

const PLAN_FOV = 33
const PLAN_TARGET = new THREE.Vector3(0, 1.25, 0.92)
const SCREEN_TARGET = new THREE.Vector3(0, SCREEN_CENTER_Y - 0.34, SCREEN_Z)
// Cubic Bezier crane control points for a cinema-grade overhead-to-seat swoop:
// p=1 (Plan) -> C2 (high rear architectural pitch) -> C1 (forward swoop above seats) -> p=0 (Seated POV)
const DIVE_C1 = new THREE.Vector3(0, 5.15, 2.85)
const DIVE_C2 = new THREE.Vector3(0, 11.4, 5.1)
const LOOK_C1 = new THREE.Vector3(0, 2.25, -6.3)
const LOOK_C2 = new THREE.Vector3(0, 1.45, -2.55)

function cubicBezier(
  p0: THREE.Vector3,
  c1: THREE.Vector3,
  c2: THREE.Vector3,
  p3: THREE.Vector3,
  t: number,
  out: THREE.Vector3
): THREE.Vector3 {
  const u = 1 - t
  const u2 = u * u
  const t2 = t * t
  return out
    .copy(p0)
    .multiplyScalar(u2 * u)
    .addScaledVector(c1, 3 * u2 * t)
    .addScaledVector(c2, 3 * u * t2)
    .addScaledVector(p3, t2 * t)
}

export class AuditoriumFraming {
  aspect = 16 / 9
  readonly currentTarget = new THREE.Vector3()
  private readonly povPos = new THREE.Vector3()
  private readonly povLook = new THREE.Vector3()
  private readonly planPos = new THREE.Vector3()
  private readonly divePos = new THREE.Vector3()
  private readonly diveLook = new THREE.Vector3()
  private readonly c1Pos = new THREE.Vector3()
  private readonly c2Pos = new THREE.Vector3()
  private readonly c1Look = new THREE.Vector3()
  private readonly c2Look = new THREE.Vector3()
  private readonly tmpA = new THREE.Vector3()
  private readonly tmpB = new THREE.Vector3()
  private readonly dir = new THREE.Vector3()
  private readonly planCam = new THREE.PerspectiveCamera(PLAN_FOV, 16 / 9, 0.2, 120)

  resize(aspect: number): void {
    this.aspect = Math.max(0.35, aspect)
    this.planCam.aspect = this.aspect
    this.computePlanPosition(this.planPos)
    this.planCam.position.copy(this.planPos)
    this.planCam.fov = PLAN_FOV
    this.planCam.lookAt(PLAN_TARGET)
    this.planCam.updateMatrixWorld()
    this.planCam.updateProjectionMatrix()
  }

  /**
   * Computes overhead architectural plan camera position so both luminous
   * fluted acoustic walls, the tiered stage apron, and all 8 rows remain
   * cleanly framed at every viewport aspect ratio without clipping.
   */
  private computePlanPosition(out: THREE.Vector3): THREE.Vector3 {
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(PLAN_FOV * 0.5))
    const neededHalfHeight = 8.9
    const neededHalfWidth = HALL_HALF_WIDTH + 0.95
    const dist = Math.max(neededHalfHeight, neededHalfWidth / this.aspect) / tanHalf
    // Gentle ~9.5deg architectural rake reveals vertical glowing wall flutes & front stage depth
    const tiltZ = dist * 0.165
    const heightY = PLAN_TARGET.y + dist * 0.986
    return out.set(0, heightY, PLAN_TARGET.z + tiltZ)
  }

  /**
   * Aspect-adaptive vertical FOV for seated POV:
   * - On 1:1 square: reveals 5–6 glowing vertical LED flutes on BOTH left and right flanks
   *   framing the giant screen symmetrically, paired ceiling pinholes above, velvet headrests below.
   * - On 16:9 widescreen: opens into a panoramic architectural corridor with 7–9 ribs per side.
   */
  povFov(eyePos: THREE.Vector3, zoom: number): number {
    const dist = Math.max(4.4, Math.abs(SCREEN_Z - eyePos.z))
    const narrow = 1 - THREE.MathUtils.smoothstep(this.aspect, 0.45, 0.95)
    // Calibrated half-width/height spans at screen plane
    const baseHalfW = THREE.MathUtils.lerp(6.48, SCREEN_WIDTH * 0.57, narrow)
    const desiredHalfW = THREE.MathUtils.lerp(baseHalfW, SCREEN_WIDTH * 0.465, zoom)
    const desiredHalfH = THREE.MathUtils.lerp(4.92, SCREEN_HEIGHT * 0.53, zoom)
    const minTanVFromH = desiredHalfH / dist
    const minTanVFromW = desiredHalfW / (dist * this.aspect)
    const tanV = Math.max(minTanVFromH, minTanVFromW)
    const rawFov = THREE.MathUtils.radToDeg(2 * Math.atan(tanV))
    const maxFov = THREE.MathUtils.lerp(66, 86, narrow)
    const minFov = THREE.MathUtils.lerp(50, 26, zoom)
    return THREE.MathUtils.clamp(rawFov, minFov, maxFov)
  }

  apply(camera: THREE.PerspectiveCamera, input: CameraPoseInput): void {
    const rawP = THREE.MathUtils.clamp(input.planMix, 0, 1)
    const p = smooth(rawP)
    const enter = smooth(THREE.MathUtils.clamp(input.enterMix, 0, 1))
    const zoom = smooth(THREE.MathUtils.clamp(input.zoom, 0, 1)) * (1 - p)
    const narrow = 1 - THREE.MathUtils.smoothstep(this.aspect, 0.45, 0.95)

    // 1. Seated POV eye position (with delicate arrival settle from slightly higher/further)
    this.povPos.copy(input.eyePos)
    if (enter < 1) {
      const lift = (1 - enter) * (1 - p)
      this.povPos.y += lift * 1.15
      this.povPos.z += lift * 0.95
    }
    // Gentle pullback on tall portrait screens so full 16:9 frame stays unclipped
    if (narrow > 0.001) {
      const pull = narrow * (1 - zoom * 0.45)
      this.povPos.z += pull * 2.25
      this.povPos.y += pull * 0.48
    }
    // Gentle forward dolly on scroll-focus while clearing the row ahead
    this.povPos.z -= zoom * 0.36

    // 2. Seated POV gaze vector toward screen center + head-look yaw/pitch + idle hover parallax
    const frontFactor = THREE.MathUtils.clamp((-1.2 - this.povPos.z) / 2.2, 0, 1)
    this.tmpA.copy(SCREEN_TARGET)
    this.tmpA.y += frontFactor * 0.36
    this.dir.copy(this.tmpA).sub(this.povPos)
    const baseDist = this.dir.length()
    const baseYaw = Math.atan2(-this.dir.x, -this.dir.z)
    const basePitch = Math.atan2(this.dir.y, Math.hypot(this.dir.x, this.dir.z))

    const lookWeight = (1 - p) * (1 - zoom * 0.65)
    const finalYaw = baseYaw + (input.yaw + input.parallaxX) * lookWeight
    const finalPitch = THREE.MathUtils.clamp(
      basePitch + (input.pitch + input.parallaxY) * lookWeight + (1 - enter) * -0.06 * (1 - p),
      -0.45,
      0.55
    )

    const cosP = Math.cos(finalPitch)
    this.povLook.set(
      this.povPos.x - Math.sin(finalYaw) * cosP * baseDist,
      this.povPos.y + Math.sin(finalPitch) * baseDist,
      this.povPos.z - Math.cos(finalYaw) * cosP * baseDist
    )

    // 3. Overhead architectural plan position
    this.computePlanPosition(this.planPos)

    // 4. Sculpted cubic Bezier crane-shot dive/ascent spline (p: 0 = POV, 1 = Plan)
    this.c1Pos.copy(DIVE_C1).setX(this.povPos.x * 0.52)
    this.c2Pos.copy(DIVE_C2).setX(this.povPos.x * 0.14)
    this.c2Pos.y = Math.min(this.planPos.y * 0.72, Math.max(9.8, this.planPos.y * 0.58))
    cubicBezier(this.povPos, this.c1Pos, this.c2Pos, this.planPos, p, this.divePos)

    this.c1Look.copy(LOOK_C1).setX(this.povPos.x * 0.18)
    this.c2Look.copy(LOOK_C2).setX(this.povPos.x * 0.06)
    cubicBezier(this.povLook, this.c1Look, this.c2Look, PLAN_TARGET, p, this.diveLook)

    camera.position.copy(this.divePos)
    this.currentTarget.copy(this.diveLook)
    camera.lookAt(this.diveLook)

    const povFov = this.povFov(this.povPos, zoom)
    // Slight mid-dive FOV breath adds cinematic crane parallax without distortion
    const fovCurve = THREE.MathUtils.lerp(povFov, PLAN_FOV, p) - Math.sin(p * Math.PI) * 2.2
    camera.fov = fovCurve
    camera.aspect = this.aspect
    camera.updateMatrixWorld()
    camera.updateProjectionMatrix()
  }

  /**
   * Ceiling cutaway visibility: completely solid when seated inside the hall,
   * dissolves cleanly away as the camera rises into the overhead cutaway view.
   */
  ceilingOpacity(planMix: number): number {
    return 1 - smooth((planMix - 0.1) / 0.24)
  }

  /**
   * Projects all 80 3D seats and the front screen arc through the exact overhead
   * plan camera so the 2D schematic overlay locks pixel-for-pixel onto the 3D hall.
   */
  computePlanOverlayLayout(): PlanOverlayLayout {
    const cam = this.planCam
    const p = this.tmpA
    const seats: ProjectedSeatPoint[] = []
    const rowYs: number[] = []
    const rowLeftXs: number[] = []
    const rowRightXs: number[] = []

    const project = (world: THREE.Vector3) => {
      p.copy(world).project(cam)
      return {
        x: (p.x + 1) * 0.5,
        y: (1 - p.y) * 0.5
      }
    }

    for (let row = 0; row < HALL_ROWS; row++) {
      let ySum = 0
      let minX = 1
      let maxX = 0
      for (let col = 0; col < HALL_COLS; col++) {
        const pt = project(seatPlanAnchor({ row, col }, this.tmpB))
        seats.push({ row, col, x: pt.x, y: pt.y })
        ySum += pt.y
        if (pt.x < minX) minX = pt.x
        if (pt.x > maxX) maxX = pt.x
      }
      rowYs.push(ySum / HALL_COLS)
      rowLeftXs.push(minX)
      rowRightXs.push(maxX)
    }

    // Measure projected cell size from middle row adjacent seats
    const midA = seats[4 * HALL_COLS + 1]!
    const midB = seats[4 * HALL_COLS + 2]!
    const nextRow = seats[5 * HALL_COLS + 1]!
    const seatW = Math.abs(midB.x - midA.x) * 0.8
    const seatH = Math.abs(nextRow.y - midA.y) * 0.76

    const padX = seatW * 0.94
    for (let row = 0; row < HALL_ROWS; row++) {
      rowLeftXs[row] = rowLeftXs[row]! - padX
      rowRightXs[row] = rowRightXs[row]! + padX
    }

    const screenL = project(this.tmpB.set(-SCREEN_WIDTH * 0.49, 0.5, STAGE_FRONT_Z + 0.75))
    const screenR = project(this.tmpB.set(SCREEN_WIDTH * 0.49, 0.5, STAGE_FRONT_Z + 0.75))
    const rowH = seats[(HALL_ROWS - 1) * HALL_COLS]!

    return {
      seats,
      seatW,
      seatH,
      screenLeft: screenL.x,
      screenRight: screenR.x,
      screenY: (screenL.y + screenR.y) * 0.5,
      rowLeftXs,
      rowRightXs,
      rowYs,
      legendY: Math.min(0.84, rowH.y + seatH * 0.98)
    }
  }
}

export function defaultEyePosition(seat: SeatCoord = DEFAULT_SEAT): THREE.Vector3 {
  return seatEyePosition(clampSeat(seat))
}
