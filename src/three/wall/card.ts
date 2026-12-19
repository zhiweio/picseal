/**
 * 卡片装配 —— GLB 模板加载与实体构建（几何由 art/build_photo_case.py 程序化生成，
 * 管线参照 Rhine-Music-Demo build_music_cd.py）。GLB 几何已烘焙在 three.js 最终坐标
 * （中心高度 1.85），前端零归一化；材质名即 surface 名。
 */
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { PHOTO_CASE_ASSET } from './asset'
import { mediaUrl } from '@/core/media-url'
import { configurePhotoGlass } from './materials'

export const CARD = {
  width: 4.45,
  height: 3.35,
  depth: 0.14,
  centerX: 0,
  centerY: 1.85,
  centerZ: 0
} as const

/** 照片装裱窗：嵌入扩散板与前盖板之间，四周留玻璃边 */
export const PRINT = {
  width: 3.72,
  height: 2.88,
  x: 0.103,
  y: CARD.centerY,
  z: 0.006
} as const

/** The spindle is clear of the next slot before its yaw bearing engages. */
export const PREVIEW_LIFT = CARD.height + 0.62
export const INSPECTION_LIFT = CARD.height + 1.04
/** 墙面基线：实例原点的静止 y（卡片几何自带 +1.85 中心高度） */
export const BASE_Y = -4.6

export const CASE_SURFACES = [
  'Ivory_Edges',
  'Frosted_Polymer',
  'Optical_Diffuser',
  'Titanium_Fasteners',
  'Champagne_Index'
] as const

export type CaseSurface = (typeof CASE_SURFACES)[number]

export interface CasePart {
  surface: CaseSurface
  geometry: THREE.BufferGeometry
}

export interface CaseTemplate {
  parts: CasePart[]
  /** 构建一张可独立驱动材质的选中卡实体（含印刷面占位 mesh，userData.print） */
  buildAssembly(): THREE.Group
  dispose(): void
}

/** Each scene owns a single copy. Its rack and hero share immutable shell buffers. */
export async function loadCaseTemplate(): Promise<CaseTemplate> {
  const gltf = await new GLTFLoader().loadAsync(mediaUrl(PHOTO_CASE_ASSET))
  gltf.scene.updateMatrixWorld(true)
  const geometry = new Map<string, THREE.BufferGeometry>()
  gltf.scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return
    const material = object.material as THREE.Material
    const name = material.name.replace(/\.\d+$/, '')
    geometry.set(name, object.geometry.applyMatrix4(object.matrixWorld))
    material.dispose()
  })
  const box = new THREE.Box3()
  const parts = CASE_SURFACES.map((surface) => {
    const part = geometry.get(surface)
    if (!part) throw new Error('photo-case.glb 缺少 ' + surface)
    part.computeBoundingBox()
    box.union(part.boundingBox!)
    return { surface, geometry: part }
  })
  const size = box.getSize(new THREE.Vector3())
  const center = box.getCenter(new THREE.Vector3())
  if (
    size.distanceTo(new THREE.Vector3(CARD.width, CARD.height, CARD.depth)) > 0.0001 ||
    center.distanceTo(new THREE.Vector3(CARD.centerX, CARD.centerY, CARD.centerZ)) > 0.0001
  )
    throw new Error('photo-case.glb 尺寸异常 ' + size.toArray())

  return {
    parts,
    buildAssembly() {
      const group = new THREE.Group()
      for (const part of parts) {
        const material = new THREE.MeshPhysicalMaterial()
        configurePhotoGlass(part.surface, material)
        const mesh = new THREE.Mesh(part.geometry, material)
        mesh.userData.surface = part.surface
        mesh.userData.photoShell = true
        mesh.castShadow = part.surface === 'Optical_Diffuser'
        mesh.receiveShadow = true
        group.add(mesh)
      }
      const print = new THREE.Mesh(
        printGeometry(),
        new THREE.MeshLambertMaterial({ color: '#ffffff', toneMapped: false })
      )
      print.userData.print = true
      print.receiveShadow = true
      group.add(print)
      return group
    },
    dispose() {
      for (const part of parts) part.geometry.dispose()
    }
  }
}

export function printGeometry() {
  return new THREE.PlaneGeometry(PRINT.width, PRINT.height).translate(PRINT.x, PRINT.y, PRINT.z)
}
