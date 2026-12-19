/**
 * 卡片材质 —— 移植自 Rhine-Music-Demo music-model.ts（MIT，© LBEILC / RonaldDeng）。
 * 五表面光学配方（baseline/昼间双列）+ 哑光印刷面（图集实例 UV + 防漂白钳制）。
 * 关键：透明全部走 MeshPhysicalMaterial 的 transmission 通道（transparent:false），
 * 印刷面用 alphaTest 而非 transparent —— 否则会从透射缓冲中消失。
 */
import * as THREE from 'three'
import type { CaseSurface } from './card'
import type { ThemeTransition } from './theme-transition'

type Finish = {
  color: string
  roughness: number
  metalness: number
  envMapIntensity: number
  clearcoat: number
  thickness: number
  transmission: number
  attenuationDistance: number
}

const base = (color: string, roughness: number, metalness = 0, envMapIntensity = 0.65): Finish => ({
  color,
  roughness,
  metalness,
  envMapIntensity,
  clearcoat: metalness > 0 ? 0.05 : 0.14,
  transmission: 0,
  thickness: 0,
  attenuationDistance: 4
})

// All five surfaces interpolate from their current values on interrupted theme changes.
const finishes: Record<CaseSurface, Record<'night' | 'day', Finish>> = {
  Frosted_Polymer: {
    night: { ...base('#f6fbff', 0.19), transmission: 0.985, thickness: 0.018, attenuationDistance: 8 },
    day: { ...base('#fffefa', 0.215), transmission: 0.98, thickness: 0.021, attenuationDistance: 7 }
  },
  Ivory_Edges: {
    night: base('#acb6bd', 0.25, 0.37, 0.94),
    day: base('#dbd9d3', 0.29, 0.25, 0.88)
  },
  Optical_Diffuser: {
    night: { ...base('#3d4956', 0.51), clearcoat: 0 },
    day: { ...base('#ece9e2', 0.64), clearcoat: 0 }
  },
  Titanium_Fasteners: {
    night: base('#677687', 0.32, 0.87, 1.12),
    day: base('#4c5965', 0.36, 0.83, 1.03)
  },
  Champagne_Index: {
    night: base('#edc48a', 0.22, 0.82, 1.12),
    day: base('#c2945d', 0.25, 0.8, 1.04)
  }
}

export function configurePhotoGlass(surface: CaseSurface, material: THREE.MeshPhysicalMaterial): void {
  const { color, ...properties } = finishes[surface].night
  Object.assign(material, properties)
  material.color.set(color)
  material.ior = 1.46
  material.attenuationColor.set('#dceafd')
  material.clearcoatRoughness = 0.2
  material.specularIntensity = 0.7
  if (surface === 'Champagne_Index') {
    material.emissive.set('#99622a')
    material.emissiveIntensity = 0.17
  }
  material.userData.photoShell = true
}

export function setPhotoGlassTheme(
  surface: CaseSurface,
  material: THREE.MeshPhysicalMaterial,
  day: boolean,
  transition: ThemeTransition
): void {
  const { color, ...properties } = finishes[surface][day ? 'day' : 'night']
  transition.color(material.color, color)
  transition.color(material.attenuationColor, day ? '#fffaf5' : '#dceafd')
  for (const key of Object.keys(properties) as (keyof typeof properties)[])
    transition.number(material, key, properties[key])
}

/**
 * 印刷材质（图集 + 实例 UV）：哑光受光，但强光不漂白印刷色
 * （`outgoingLight = min(outgoingLight, diffuseColor.rgb)` 原式）；
 * coverTile 实例属性逐实例取样图集瓦片。
 */
export function createPrintMaterial(
  map: THREE.Texture,
  shadePrint?: (shader: THREE.WebGLProgramParametersWithUniforms) => void
): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({
    map,
    alphaTest: 0.025,
    toneMapped: false,
    fog: true
  })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', 'attribute vec4 coverTile;\n#include <common>')
      .replace(
        '#include <uv_vertex>',
        '#include <uv_vertex>\nvMapUv = coverTile.xy + uv * coverTile.zw;'
      )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      'outgoingLight = min(outgoingLight, diffuseColor.rgb);\n#include <opaque_fragment>'
    )
    shadePrint?.(shader)
  }
  material.customProgramCacheKey = () => 'picseal-photo-print-v1'
  return material
}

/**
 * 选中卡的高清印刷面：与实例版同样的防漂白 + 光柱衰减，但无 coverTile
 * 实例属性（非实例网格不应声明未提供的 attribute）。
 */
export function createHeroPrintMaterial(
  map: THREE.Texture,
  seal: { texture: { value: THREE.Texture | null }; mix: { value: number } },
  shadePrint?: (shader: THREE.WebGLProgramParametersWithUniforms) => void
): THREE.MeshLambertMaterial {
  const material = new THREE.MeshLambertMaterial({
    map,
    // contain 装裱的透明边由此剔除，玻璃从照片四周透出（与墙面瓦片同观感）
    alphaTest: 0.05,
    toneMapped: false,
    fog: true
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSealMap = seal.texture
    shader.uniforms.uSealMix = seal.mix
    shader.fragmentShader =
      'uniform sampler2D uSealMap; uniform float uSealMix;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
      if (uSealMix > 0.) {
        vec4 sealed = texture2D(uSealMap, vMapUv);
        // Both prints are contain-fitted. Fade the changing outer margins against the mount.
        vec3 paper = vec3(.72,.76,.80);
        vec3 before = mix(paper, diffuseColor.rgb, diffuseColor.a);
        vec3 after = mix(paper, sealed.rgb, sealed.a);
        diffuseColor = vec4(mix(before, after, uSealMix), mix(diffuseColor.a, sealed.a, uSealMix));
      }`
      )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      'outgoingLight = mix(min(outgoingLight, diffuseColor.rgb),diffuseColor.rgb,.98);\n#include <opaque_fragment>'
    )
    shadePrint?.(shader)
  }
  material.customProgramCacheKey = () => 'picseal-photo-print-hero-v2'
  return material
}
