import { PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { AuditoriumFraming } from './framing'
import {
  DEFAULT_SEAT,
  HALL_COLS,
  HALL_ROWS,
  SCREEN_BOTTOM_Y,
  SCREEN_CENTER_Y,
  SCREEN_HEIGHT,
  SCREEN_WIDTH,
  SCREEN_Z,
  SEAT_HEADREST_TOP_Y,
  STAGE_HEIGHT,
  rowFloorY,
  rowZ,
  seatEyePosition
} from './hall'

function projectScreenBounds(
  framing: AuditoriumFraming,
  camera: PerspectiveCamera,
  seat = DEFAULT_SEAT,
  zoom = 0
) {
  framing.apply(camera, {
    planMix: 0,
    enterMix: 1,
    eyePos: seatEyePosition(seat),
    yaw: 0,
    pitch: 0,
    parallaxX: 0,
    parallaxY: 0,
    zoom
  })
  const corners = [
    new Vector3(-SCREEN_WIDTH / 2, SCREEN_CENTER_Y - SCREEN_HEIGHT / 2, SCREEN_Z),
    new Vector3(SCREEN_WIDTH / 2, SCREEN_CENTER_Y - SCREEN_HEIGHT / 2, SCREEN_Z),
    new Vector3(-SCREEN_WIDTH / 2, SCREEN_CENTER_Y + SCREEN_HEIGHT / 2, SCREEN_Z),
    new Vector3(SCREEN_WIDTH / 2, SCREEN_CENTER_Y + SCREEN_HEIGHT / 2, SCREEN_Z)
  ].map((p) => p.project(camera))

  return {
    widthNdc: corners[1]!.x - corners[0]!.x,
    maxAbsX: Math.max(...corners.map((c) => Math.abs(c.x))),
    maxAbsY: Math.max(...corners.map((c) => Math.abs(c.y)))
  }
}

describe('Auditorium sightlines and geometry', () => {
  it('guarantees unobstructed sightlines over the row ahead to the stage apron and screen', () => {
    for (let row = 1; row < HALL_ROWS; row++) {
      const eye = seatEyePosition({ row, col: 4 })
      const frontHeadrestY = rowFloorY(row - 1) + SEAT_HEADREST_TOP_Y
      const frontHeadrestZ = rowZ(row - 1)
      const slope = (eye.y - frontHeadrestY) / (eye.z - frontHeadrestZ)
      const rayAtScreenY = eye.y - slope * (eye.z - SCREEN_Z)
      expect(rayAtScreenY).toBeLessThan(STAGE_HEIGHT)
      expect(rayAtScreenY).toBeLessThan(SCREEN_BOTTOM_Y)
    }
  })

  it('dissolves the architectural ceiling cleanly during overhead ascent', () => {
    const framing = new AuditoriumFraming()
    expect(framing.ceilingOpacity(0)).toBe(1)
    expect(framing.ceilingOpacity(0.5)).toBe(0)
    expect(framing.ceilingOpacity(1)).toBe(0)
  })
})

describe.each([390 / 844, 0.72, 1, 1.33, 16 / 9, 21 / 9])(
  'Auditorium framing at aspect %f',
  (aspect) => {
    it('keeps all 80 projected seats and screen arc cleanly inside the viewport in plan mode', () => {
      const framing = new AuditoriumFraming()
      framing.resize(aspect)
      const layout = framing.computePlanOverlayLayout()
      expect(layout.seats).toHaveLength(HALL_ROWS * HALL_COLS)
      for (const s of layout.seats) {
        expect(s.x).toBeGreaterThan(0.05)
        expect(s.x).toBeLessThan(0.95)
        expect(s.y).toBeGreaterThan(0.12)
        expect(s.y).toBeLessThan(0.92)
      }
      expect(layout.screenLeft).toBeGreaterThan(0.02)
      expect(layout.screenRight).toBeLessThan(0.98)
      expect(layout.screenY).toBeGreaterThan(0.04)
      expect(layout.screenY).toBeLessThan(layout.rowYs[0]!)
      expect(layout.legendY).toBeGreaterThan(layout.rowYs[HALL_ROWS - 1]! + layout.seatH * 0.55)
    })

    it('frames the giant cinema screen cleanly from prime seat and enlarges on scroll focus', () => {
      const framing = new AuditoriumFraming()
      framing.resize(aspect)
      const camera = new PerspectiveCamera(50, aspect, 0.12, 140)
      const base = projectScreenBounds(framing, camera, DEFAULT_SEAT, 0)
      const focused = projectScreenBounds(framing, camera, DEFAULT_SEAT, 1)

      expect(base.maxAbsX).toBeLessThan(0.99)
      expect(base.maxAbsY).toBeLessThan(0.95)
      expect(focused.widthNdc / base.widthNdc).toBeGreaterThan(1.12)
    })
  }
)
