import * as THREE from 'three'

/**
 * Architectural metric layout of PICSEAL Screening Hall 01 (1 unit = 1 meter).
 *
 * Calibrated boutique screening-hall proportions shared across the 3D
 * auditorium builder, camera framing rig, unit tests, and 2D/3D overlays.
 */
export const HALL_ROWS = 8
export const HALL_COLS = 10
export const BLOCK_COLS = 5
export const ROW_LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const

export interface SeatCoord {
  /** 0 = Row A (front), 7 = Row H (back) */
  row: number
  /** 0..4 = left block (Seats 1–5), 5..9 = right block (Seats 6–10) */
  col: number
}

export const DEFAULT_SEAT: SeatCoord = { row: 4, col: 4 } // Row E · Seat 5 (prime sweet spot)

/* ── Room envelope (intimate boutique theater proportions) ── */
export const HALL_WIDTH = 10.6
export const HALL_HALF_WIDTH = HALL_WIDTH / 2 // 5.30m
export const HALL_HEIGHT = 7.15
export const FRONT_WALL_Z = -8.6
export const SCREEN_Z = -8.38
export const BACK_WALL_Z = 7.35
export const HALL_DEPTH = BACK_WALL_Z - FRONT_WALL_Z

/* ── Monumental 16:9 panoramic cinema screen inside acoustic velvet proscenium ── */
export const SCREEN_WIDTH = 8.64
export const SCREEN_HEIGHT = (SCREEN_WIDTH * 9) / 16 // 4.86m
export const SCREEN_CENTER_Y = 3.61
export const SCREEN_BOTTOM_Y = SCREEN_CENTER_Y - SCREEN_HEIGHT / 2 // 1.18m
export const SCREEN_TOP_Y = SCREEN_CENTER_Y + SCREEN_HEIGHT / 2 // 6.04m

/* ── Two-tiered floating honed-basalt stage apron ── */
export const STAGE_WIDTH = 9.36
export const STAGE_STEP_WIDTH = 9.68
export const STAGE_HEIGHT = 0.44
export const STAGE_LOWER_HEIGHT = 0.2
export const STAGE_BACK_Z = -8.52
export const STAGE_FRONT_Z = -5.74
export const STAGE_STEP_FRONT_Z = -5.46
export const STAGE_DEPTH = STAGE_FRONT_Z - STAGE_BACK_Z

/* ── Slender fluted acoustic baffle walls & recessed linear LED channels ── */
export const WALL_RIB_COUNT = 38
export const WALL_RIB_START_Z = -8.28
export const WALL_RIB_END_Z = 6.92
export const WALL_RIB_PITCH = (WALL_RIB_END_Z - WALL_RIB_START_Z) / WALL_RIB_COUNT // 0.40m
export const WALL_RIB_DEPTH = 0.28
export const WALL_INNER_X = HALL_HALF_WIDTH - WALL_RIB_DEPTH // 5.02m

/* ── Tiered stadium seating geometry ── */
export const AISLE_WIDTH = 1.08
export const SEAT_PITCH_X = 0.8
export const ROW_FIRST_Z = -2.85
export const ROW_PITCH_Z = 1.12
export const ROW_STEP_Y = 0.36
export const SEAT_EYE_OFFSET_Y = 1.16
export const SEAT_HEADREST_TOP_Y = 1.05
export const SEAT_EYE_OFFSET_Z = 0.14

export function clampSeat(seat: SeatCoord): SeatCoord {
  return {
    row: Math.max(0, Math.min(HALL_ROWS - 1, Math.round(seat.row))),
    col: Math.max(0, Math.min(HALL_COLS - 1, Math.round(seat.col)))
  }
}

export function seatId(seat: SeatCoord): string {
  const s = clampSeat(seat)
  return `${ROW_LABELS[s.row]}${s.col + 1}`
}

export function rowFloorY(row: number): number {
  return Math.max(0, row) * ROW_STEP_Y
}

export function rowZ(row: number): number {
  return ROW_FIRST_Z + row * ROW_PITCH_Z
}

export function colX(col: number): number {
  if (col < BLOCK_COLS) {
    return -(AISLE_WIDTH / 2 + SEAT_PITCH_X / 2 + (BLOCK_COLS - 1 - col) * SEAT_PITCH_X)
  }
  return AISLE_WIDTH / 2 + SEAT_PITCH_X / 2 + (col - BLOCK_COLS) * SEAT_PITCH_X
}

/** Floor anchor position at the base of a seat pedestal. */
export function seatBasePosition(seat: SeatCoord, out = new THREE.Vector3()): THREE.Vector3 {
  const s = clampSeat(seat)
  return out.set(colX(s.col), rowFloorY(s.row), rowZ(s.row))
}

/** Seated viewer's eye position inside the hall. */
export function seatEyePosition(seat: SeatCoord, out = new THREE.Vector3()): THREE.Vector3 {
  const s = clampSeat(seat)
  return out.set(colX(s.col), rowFloorY(s.row) + SEAT_EYE_OFFSET_Y, rowZ(s.row) + SEAT_EYE_OFFSET_Z)
}

/** Center of the seat backrest crown (used to align 2D overhead schematic cells). */
export function seatPlanAnchor(seat: SeatCoord, out = new THREE.Vector3()): THREE.Vector3 {
  const s = clampSeat(seat)
  return out.set(colX(s.col), rowFloorY(s.row) + 0.56, rowZ(s.row))
}

export function isPrimeSeat(seat: SeatCoord): boolean {
  return seat.row >= 3 && seat.row <= 5 && seat.col >= 3 && seat.col <= 6
}

export type SeatZone = 'front' | 'prime' | 'rear' | 'wing'

export function seatZone(seat: SeatCoord): SeatZone {
  if (isPrimeSeat(seat)) return 'prime'
  if (seat.row <= 1) return 'front'
  if (seat.col <= 1 || seat.col >= 8) return 'wing'
  return 'rear'
}

export function seatIndex(seat: SeatCoord): number {
  const s = clampSeat(seat)
  return s.row * HALL_COLS + s.col
}
