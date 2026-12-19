import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { Box3, Mesh, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { PHOTO_CASE_ASSET } from './asset'
import { CARD, PRINT } from './card'

const bytes = await readFile('public/assets/photo-case.glb')
const glb = await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer, '')
const meshes = new Map<string, Mesh>()
glb.scene.traverse((node) => {
  if (node instanceof Mesh) meshes.set(node.material.name, node)
})

describe('photo-case v2', () => {
  it('matches the shipped asset signature and the rack envelope', () => {
    const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 12)
    expect(PHOTO_CASE_ASSET).toBe('/assets/photo-case.glb?v=' + hash)
    expect([...meshes.keys()].sort()).toEqual([
      'Champagne_Index',
      'Frosted_Polymer',
      'Ivory_Edges',
      'Optical_Diffuser',
      'Titanium_Fasteners'
    ])
    const bounds = new Box3().setFromObject(glb.scene)
    expect(bounds.getCenter(new Vector3()).distanceTo(new Vector3(0, 1.85, 0))).toBeLessThan(1e-5)
    expect(bounds.getSize(new Vector3()).distanceTo(new Vector3(4.45, 3.35, 0.14))).toBeLessThan(1e-5)
    expect(meshes.get('Titanium_Fasteners')!.geometry.index!.count / 3).toBeLessThan(200)
  })

  it('seats the print under the glass with a protected edge', () => {
    const glass = new Box3().setFromObject(meshes.get('Frosted_Polymer')!)
    const back = new Box3().setFromObject(meshes.get('Optical_Diffuser')!)
    expect(PRINT.z).toBe(0.006)
    expect(glass.min.z - PRINT.z).toBeCloseTo(0.022, 5)
    expect(CARD.depth / 2 - glass.max.z).toBeCloseTo(0.008, 5)
    expect(back.min.z).toBeCloseTo(-0.064, 5)
    const pos = meshes.get('Optical_Diffuser')!.geometry.getAttribute('position')
    const seat = new Box3()
    for (let i = 0; i < pos.count; i++) {
      const point = new Vector3().fromBufferAttribute(pos, i)
      if (Math.abs(point.z - 0.002) < 1e-6) seat.expandByPoint(point)
    }
    expect(PRINT.z - seat.max.z).toBeCloseTo(0.004, 5)
    expect(seat.min.x).toBeLessThan(PRINT.x - PRINT.width / 2)
    expect(seat.max.x).toBeGreaterThan(PRINT.x + PRINT.width / 2)
    expect(seat.min.y).toBeLessThan(PRINT.y - PRINT.height / 2)
    expect(seat.max.y).toBeGreaterThan(PRINT.y + PRINT.height / 2)
  })

  for (const [name, mesh] of meshes) {
    it(name + ' has closed, consistently wound edges and unit normals', () => {
      const { geometry } = mesh
      const index = geometry.index!
      const points = geometry.getAttribute('position')
      const normals = geometry.getAttribute('normal')
      const edges = new Set<string>()
      for (let i = 0; i < index.count; i += 3) {
        const triangle = [0, 1, 2].map((j) =>
          new Vector3().fromBufferAttribute(points, index.getX(i + j))
        )
        const [a, b, c] = triangle as [Vector3, Vector3, Vector3]
        const normal = b.clone().sub(a).cross(c.clone().sub(a))
        expect(normal.lengthSq()).toBeGreaterThan(1e-15)
        for (let j = 0; j < 3; j++) {
          const n = new Vector3().fromBufferAttribute(normals, index.getX(i + j))
          expect(n.length()).toBeCloseTo(1, 4)
          expect(n.dot(normal)).toBeGreaterThan(0)
          const from = triangle[j]!.toArray().join(',')
          const to = triangle[(j + 1) % 3]!.toArray().join(',')
          if (!edges.delete(to + '>' + from)) {
            expect(edges.has(from + '>' + to)).toBe(false)
            edges.add(from + '>' + to)
          }
        }
      }
      expect([...edges]).toEqual([])
    })
  }
})
