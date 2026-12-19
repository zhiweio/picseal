import { Group, MathUtils, PerspectiveCamera, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { CARD } from '../wall/card'
import { smooth } from '../wall/motion'
import { PROJECTOR_POS, PROJECTOR_SCALE, ProjectorFraming, STAGE_POS } from './framing'

// Physical extremes of both Ø1.06 flanges, the cabinet feet and carry handle.
// Sample at a finer angle than the production fit to catch clipping between tangents.
const testPoints: Vector3[] = []
for (const [z, y] of [
  [1.16, 0.661],
  [-1.16, 0.028]
] as const) {
  for (let i = 0; i < 64; i++) {
    const a = (i * Math.PI) / 32
    for (const x of [-0.43, -0.33])
      testPoints.push(new Vector3(x, y + 0.53 * Math.sin(a), z + 0.53 * Math.cos(a)))
  }
}
for (const z of [-0.81, 0.86]) for (const x of [-0.27, 0.34]) testPoints.push(new Vector3(x, -1.193, z))
testPoints.push(new Vector3(0.12, 0.33, 0.55))

function view(aspect: number, boot: number, zoom: number, pan: number, tilt: number) {
  const framing = new ProjectorFraming()
  framing.resize(aspect)
  const camera = new PerspectiveCamera(45, aspect, 0.1, 120)
  const rig = new Group()
  rig.position.lerpVectors(PROJECTOR_POS, STAGE_POS, boot)
  rig.scale.setScalar(PROJECTOR_SCALE)
  const yaw = MathUtils.lerp(2.114, 1.828, framing.portrait)
  const pitch = MathUtils.lerp(-0.253, -0.108, framing.portrait)
  rig.rotation.set(pitch * (1 - smooth(boot)), MathUtils.lerp(yaw, 1.06, smooth(boot)), 0, 'YXZ')
  const card = new Group()
  card.rotation.set(-0.02, -0.068, 0)
  framing.fit(camera, rig, card, 1, boot, zoom, pan, tilt)
  const project = (object: Group, v: Vector3) =>
    v.clone().applyMatrix4(object.matrixWorld).project(camera)
  const points = testPoints.map((v) => project(rig, v))
  const corners = Array.from({ length: 4 }, (_, i) =>
    project(
      card,
      new Vector3(
        ((i & 1 ? 1 : -1) * CARD.width) / 2,
        CARD.centerY + ((i & 2 ? 1 : -1) * CARD.height) / 2,
        CARD.depth / 2
      )
    )
  )
  return {
    machineX: Math.max(...points.map((v) => Math.abs(v.x))),
    machineY: Math.max(...points.map((v) => Math.abs(v.y))),
    glassX: Math.max(...corners.map((v) => Math.abs(v.x))),
    glassY: Math.max(...corners.map((v) => Math.abs(v.y))),
    glassWidth: corners[1]!.x - corners[0]!.x
  }
}

describe.each([390 / 844, 0.64, 0.82, 1, 1.28, 1.45, 1.6, 16 / 9, 21 / 9, 3])(
  'projection at aspect %f',
  (aspect) => {
    it('keeps both reels and feet inside the finder throughout the boot sequence', () => {
      for (const t of [0, 0.25, 0.5, 0.75, 0.94, 1]) {
        const result = view(aspect, t, 0, -0.024, 0.18)
        expect(result.machineX).toBeLessThan(0.92)
        expect(result.machineY).toBeLessThan(0.81)
      }
    })
    it('actually enlarges the print on wheel-in without losing the case or projector', () => {
      for (const direction of [-1, 1]) {
        const pan = direction * 0.024,
          tilt = direction * 0.18
        const base = view(aspect, 0, 0, pan, tilt)
        const close = view(aspect, 0, 1, pan, tilt)
        expect(close.glassWidth / base.glassWidth).toBeGreaterThan(1.04)
        expect(close.machineX).toBeLessThan(0.96)
        expect(close.machineY).toBeLessThan(0.84)
        expect(close.glassX).toBeLessThan(0.96)
        expect(close.glassY).toBeLessThan(0.77)
      }
    })
  }
)
