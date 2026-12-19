/**
 * 玻璃外观系统 —— 移植自 Rhine-Music-Demo glass-reveal.ts / appearance.ts（MIT，© LBEILC / RonaldDeng）。
 * 三件事：
 * 1) 有界磨砂 LOD：three 的 mipmap 规则让磨砂模糊随视口缩小而变大，这里把磨砂足迹
 *    钳制在投影卡高的 0.85% 内（跨屏尺寸一致的雾感）；
 * 2) 玻璃揭示：一条羽化的"清澈锋面"自卡顶向卡底推进（roughness 0.42 → 0.025），
 *    这就是"完全透明 + 磨砂"共存的核心质感；
 * 3) CardAppearance：墙面副本（quality 0）↔ 抬起卡（quality 1）的连续外观插值，
 *    clarity 驱动揭示进度与检视柔化。
 */
import * as THREE from 'three'
import { CARD, PRINT, type CaseSurface } from './card'
import { liquidFunctions, liquidGlass } from './liquid'
import { spineWordmark, finishHardware } from './engraving'
import { setPhotoGlassTheme } from './materials'
import { ThemeTransition } from './theme-transition'
import type { SelectionLighting } from './lighting'

type Surface = THREE.MeshPhysicalMaterial
type Palette = { high: Surface; low?: Surface }

/** 一条羽化的清澈锋面自顶向底推进；端点分别是全磨砂/全清澈（含边缘） */
const FEATHER = 0.12
export const FROSTED_ROUGHNESS = 0.42
export const CLEAR_ROUGHNESS = 0.025
const FROST_SPAN = 0.0085

export const frostedTransmissionGLSL = `
float archiveTransmissionLod(float roughness, float ior, vec2 samplerSize) {
  float nativeLod = log2(samplerSize.x) * roughness * clamp(ior * 2.0 - 2.0, 0.0, 1.0);
  float strength = clamp((roughness - ${CLEAR_ROUGHNESS}) / ${FROSTED_ROUGHNESS - CLEAR_ROUGHNESS}, 0.0, 1.0);
  float panelPixels = length(vArchiveProjectedAxis * samplerSize);
  float clearLod = log2(samplerSize.x) * ${CLEAR_ROUGHNESS} * clamp(ior * 2.0 - 2.0, 0.0, 1.0);
  float boundedLod = log2(max(exp2(clearLod), panelPixels * ${FROST_SPAN} * pow(strength, 1.15)));
  return min(nativeLod,boundedLod + archiveQuality * strength * .85);
}`

export const glassRevealGLSL = `
float glassRevealAtHeight(float progress, float height) {
  float edge = 1.0 - ${1 + 2 * FEATHER} * clamp(progress, 0.0, 1.0);
  return smoothstep(edge, edge + ${2 * FEATHER}, clamp(height, 0.0, 1.0));
}`

export function glassRevealAtHeight(progress: number, height: number): number {
  const edge = 1 - (1 + 2 * FEATHER) * Math.max(0, Math.min(1, progress))
  const x = Math.max(0, Math.min(1, (Math.max(0, Math.min(1, height)) - edge) / (2 * FEATHER)))
  return x * x * (3 - 2 * x)
}

type Scalar = { value: number }

/** Share the same bounded transmission filter between the instanced rack and the hero. */
function compileGlass(
  shader: THREE.WebGLProgramParametersWithUniforms,
  quality: Scalar,
  clarity: Scalar,
  warmth: Scalar,
  hero: boolean,
  view: THREE.Vector2,
  printHalf: THREE.Vector2
) {
  shader.uniforms.archiveQuality = quality
  shader.uniforms.archiveClarity = clarity
  shader.uniforms.archiveWarmth = warmth
  const varyings = 'varying vec2 vArchiveProjectedAxis;\nvarying vec2 vCover;\n'
  shader.vertexShader =
    varyings +
    shader.vertexShader.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
    vCover = position.xy;
    vec4 axis = vec4(0.,1.,0.,0.);
    #ifdef USE_INSTANCING
      axis = instanceMatrix * axis;
    #endif
    vArchiveProjectedAxis = ${CARD.height / 2} * (projectionMatrix * modelViewMatrix * axis).xy
        / max(.0001,abs(mvPosition.z));`
    )
  shader.fragmentShader =
    varyings +
    'uniform float archiveQuality;\nuniform float archiveClarity;\nuniform float archiveWarmth;\n' +
    glassRevealGLSL +
    shader.fragmentShader
      .replace(
        '#include <transmission_pars_fragment>',
        frostedTransmissionGLSL +
          '\n' +
          THREE.ShaderChunk.transmission_pars_fragment.replace(
            'float lod = log2( transmissionSamplerSize.x ) * applyIorToRoughness( roughness, ior );',
            'float lod = archiveTransmissionLod(roughness, ior, transmissionSamplerSize);'
          )
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float panelY = (vCover.y - ${CARD.centerY - CARD.height / 2}) / ${CARD.height};
        float reveal = glassRevealAtHeight(archiveClarity, panelY);
        vec3 tint = mix(vec3(.85,.91,.99),vec3(1.,.976,.94),archiveWarmth);
        diffuseColor.rgb *= mix(tint,vec3(1.),max(smoothstep(.04,1.,panelY),reveal));`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(mix(roughnessFactor,${FROSTED_ROUGHNESS},archiveQuality),
          ${CLEAR_ROUGHNESS}, reveal);`
      )
  // Keep grazing reflections on the bevel. The central pane uses anti-reflective coating.
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <opaque_fragment>',
    `
    vec2 edgeDistance = abs(vCover - vec2(.103,1.85)) - vec2(2.06,1.61);
    float pane = 1. - smoothstep(-.01,.004,max(edgeDistance.x,edgeDistance.y));
    vec3 through = textureLod(transmissionSamplerMap,gl_FragCoord.xy/transmissionSamplerSize,.55).rgb;
    outgoingLight = mix(outgoingLight,through,.46 * pane * (1. - archiveQuality));
    float cut = max(edgeDistance.x,edgeDistance.y);
    float line = smoothstep(-.013,-.003,cut);
    float flash = pow(.5+.5*sin(vCover.x*2.5+vCover.y*1.9),3.);
    outgoingLight += vec3(.72,.84,1.) * line * (.12+.48*flash) * focused;
    #include <opaque_fragment>`
  )
  if (!hero) return
  shader.uniforms.glassView = { value: view }
  shader.uniforms.printHalfSize = { value: printHalf }
  shader.vertexShader =
    'varying vec3 eyeInGlass;\n' +
    shader.vertexShader.replace(
      '#include <project_vertex>',
      `
    #include <project_vertex>
    eyeInGlass=normalize((vec4(-mvPosition.xyz,0.)*modelViewMatrix).xyz);
  `
    )
  shader.fragmentShader =
    liquidFunctions +
    shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
    { ${liquidGlass} }
    float front = 1. + ${FEATHER} - ${1 + 2 * FEATHER} * archiveClarity;
    float d = abs(front - panelY);
    float width = max(.0015, fwidth(panelY));
    float edge = abs(vCover.x - .103);
    float slot = smoothstep(1.86,1.89,edge) * (1.-smoothstep(2.,2.026,edge));
    float laser = .72 * exp(-d/width) + .138 * exp(-d/.015);
    laser += slot*(1.-smoothstep(.003,.006,d)) + .34*exp(-d/.022)*slot;
    float sweep = smoothstep(0.,.08,archiveClarity) * (1.-smoothstep(.92,1.,archiveClarity));
    outgoingLight += vec3(1.,.51,.125) * laser * sweep * archiveQuality;
    #include <opaque_fragment>`
    )
}

export class CardAppearance {
  selectionLighting?: SelectionLighting
  private palettes = new Map<CaseSurface, Palette>()
  private plate?: THREE.Texture
  readonly view = new THREE.Vector2()
  readonly halfPrint = new THREE.Vector2(PRINT.width * 0.5, PRINT.height * 0.5)
  private warmth = { value: 0 }

  register(name: CaseSurface, high: Surface, low?: Surface): void {
    this.palettes.set(name, { high, low })
    if (low) this.bindSurface(name, low)
  }

  bindSurface(
    name: CaseSurface,
    mat: Surface,
    quality?: Scalar,
    clarity?: Scalar,
    printHalf = this.halfPrint
  ): void {
    mat.onBeforeCompile = (shader) => {
      if (this.selectionLighting) {
        this.selectionLighting.shade(shader, name)
        const brand = quality && name === 'Ivory_Edges' ? (this.plate ??= spineWordmark()) : undefined
        finishHardware(shader, name, brand)
      }
      if (name === 'Frosted_Polymer')
        compileGlass(
          shader,
          quality ?? { value: 0 },
          clarity ?? { value: 0 },
          this.warmth,
          !!quality,
          this.view,
          printHalf
        )
    }
    mat.customProgramCacheKey = () => `photo-surface-v2-${name}-${Boolean(quality)}`
  }

  prepare(group: THREE.Group, printHalf = this.halfPrint): void {
    for (const child of group.children) {
      const mesh = child as THREE.Mesh
      const name = mesh.userData.surface as CaseSurface
      const palette = this.palettes.get(name)
      if (!palette) continue
      if (!mesh.userData.appearance) (mesh.material as Surface).dispose()
      const mat = palette.high.clone()
      const amount = { value: 0 }
      const clarity = { value: 0 }
      mesh.material = mat
      // The front cover reads the untouched opaque background. A transmissive
      // rear cell still contributes its ground bevel when the carrier is rotated.
      if (name === 'Optical_Diffuser') {
        mat.transmission = 0.78
        mesh.renderOrder = 1
      }
      if (name === 'Ivory_Edges') {
        mat.transmission = 0.88
        mesh.renderOrder = 1
      }
      if (name === 'Frosted_Polymer') mesh.renderOrder = 2
      mesh.userData.appearance = amount
      mesh.userData.glassClarity = clarity
      this.bindSurface(name, mat, amount, clarity, printHalf)
    }
  }

  release() {
    this.plate?.dispose()
    for (const { high, low } of this.palettes.values()) {
      high.dispose()
      low?.dispose()
    }
    this.palettes.clear()
  }

  setClarity(group: THREE.Group, value: number): void {
    for (const child of group.children)
      if (child.userData.glassClarity)
        child.userData.glassClarity.value = THREE.MathUtils.clamp(value, 0, 1)
  }

  apply(group: THREE.Group, value: number): void {
    for (const child of group.children) {
      const mesh = child as THREE.Mesh
      const palette = this.palettes.get(mesh.userData.surface)
      if (!palette) continue
      mesh.userData.appearance.value = value
      const { high } = palette
      const mat = mesh.material as Surface
      mat.color.copy(high.color)
      mat.attenuationColor.copy(high.attenuationColor)
      for (const key of [
        'roughness',
        'metalness',
        'envMapIntensity',
        'transmission',
        'thickness',
        'clearcoat',
        'attenuationDistance'
      ] as const)
        mat[key] = high[key]
      if (mesh.userData.surface === 'Optical_Diffuser') mat.transmission = 0.78
      if (mesh.userData.surface === 'Ivory_Edges') mat.transmission = 0.88
    }
  }

  setTheme(theme: 'night' | 'day', transition?: ThemeTransition): void {
    const targets = transition ?? new ThemeTransition()
    targets.number(this.warmth, 'value', theme === 'day' ? 1 : 0)
    for (const [name, palette] of this.palettes) {
      for (const mat of [palette.high, palette.low])
        if (mat) setPhotoGlassTheme(name, mat, theme === 'day', targets)
    }
    if (!transition) targets.finish()
  }

  dispose(group: THREE.Group): void {
    for (const child of group.children) {
      const mesh = child as THREE.Mesh
      const mat = mesh.material as THREE.MeshBasicMaterial
      if (mesh.userData.print) mat.map?.dispose()
      mat.dispose()
    }
  }
}
