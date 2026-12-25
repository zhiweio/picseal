import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'

/**
 * Final cinema optical finishing pass:
 * - Organic 35mm sub-pixel temporal film grain (eliminates 8-bit dark shadow banding!)
 * - Soft architectural lens peripheral vignette (natural falloff, never heavy)
 * - Whisper-subtle warm shadow harmony preserving pure cinema blacks
 */
const CinemaOpticsShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uGrain: { value: 0.014 },
    uVignette: { value: 0.28 },
    uPlanMix: { value: 0 }
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uGrain;
    uniform float uVignette;
    uniform float uPlanMix;
    varying vec2 vUv;

    float ign(vec2 p) {
      vec3 magic = vec3(0.06711056, 0.00583715, 52.9829189);
      return fract(magic.z * fract(dot(p, magic.xy)));
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = texel.rgb;

      // Natural cinema optical lens falloff (eases back in overhead plan mode)
      vec2 centered = (vUv - 0.5) * vec2(1.06, 1.0);
      float r2 = dot(centered, centered);
      float vigStrength = uVignette * (1.0 - 0.45 * uPlanMix);
      float vig = 1.0 - vigStrength * smoothstep(0.18, 0.78, r2);
      col *= vig;

      // Fine organic 35mm film grain (stronger in mid-dark tones, restrained in highlights)
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec2 seed = gl_FragCoord.xy + vec2(fract(uTime * 17.31) * 97.0, fract(uTime * 29.73) * 113.0);
      float n = (ign(seed) + ign(seed + 19.37) - 1.0) * 0.707;
      float grainWeight = mix(1.0, 0.35, smoothstep(0.05, 0.7, luma));
      col += n * uGrain * grainWeight;

      gl_FragColor = vec4(max(col, vec3(0.0)), texel.a);
    }
  `
}

export interface CinemaPostPipeline {
  render: (time: number, planMix: number, houseLights: number) => void
  resize: (width: number, height: number, dpr: number) => void
  dispose: () => void
}

/**
 * HDR HalfFloat MSAA post-processing stack:
 * RenderPass (linear HDR) -> UnrealBloomPass (selective optical halation on LEDs & pinholes)
 * -> OutputPass (AgX filmic tone mapping + sRGB encoding) -> CinemaOpticsShader (35mm grain + lens vignette).
 */
export function createCinemaPostPipeline(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  highQuality: boolean,
  reducedMotion: boolean
): CinemaPostPipeline {
  const samples = renderer.capabilities.isWebGL2 ? (highQuality ? 4 : 2) : 0
  const renderTarget = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    samples
  })
  renderTarget.texture.name = 'CinemaHdrBuffer'

  const composer = new EffectComposer(renderer, renderTarget)
  const renderPass = new RenderPass(scene, camera)
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.36, 0.58, 1.18)
  const outputPass = new OutputPass()
  const opticsPass = new ShaderPass(CinemaOpticsShader)

  composer.addPass(renderPass)
  composer.addPass(bloomPass)
  composer.addPass(outputPass)
  composer.addPass(opticsPass)

  return {
    render(time: number, planMix: number, houseLights: number) {
      // Gently amplify optical halation during the architectural cathedral overhead dive,
      // and keep it disciplined and whisper-clean when seated and screening
      const baseBloom = THREE.MathUtils.lerp(0.28, 0.4, houseLights)
      bloomPass.strength = THREE.MathUtils.lerp(baseBloom, 0.46, planMix)
      bloomPass.radius = THREE.MathUtils.lerp(0.56, 0.68, planMix)
      opticsPass.uniforms.uTime!.value = reducedMotion ? 0 : time
      opticsPass.uniforms.uPlanMix!.value = planMix
      composer.render()
    },
    resize(width: number, height: number, dpr: number) {
      composer.setPixelRatio(dpr)
      composer.setSize(width, height)
      bloomPass.resolution.set(Math.max(1, Math.round(width * 0.5)), Math.max(1, Math.round(height * 0.5)))
    },
    dispose() {
      bloomPass.dispose()
      outputPass.dispose()
      opticsPass.dispose()
      renderTarget.dispose()
      composer.dispose()
    }
  }
}
