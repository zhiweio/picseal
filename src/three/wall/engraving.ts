import * as THREE from 'three'
import type { CaseSurface } from './card'

/** A single small laser etch on the spine. Nothing is printed on the cover. */
export function spineWordmark() {
  const plate = document.createElement('canvas')
  plate.width = 512
  plate.height = 128
  const ctx = plate.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.font = '600 57px Arial, sans-serif'
  ctx.letterSpacing = '12px'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('PICSEAL', 256, 64)
  const texture = new THREE.CanvasTexture(plate)
  texture.flipY = false
  texture.anisotropy = 4
  return texture
}

const polishedSpine = /* glsl */ `
  vec3 p=vPhotoLocal;
  vec2 aperture=abs(p.xy-vec2(.103,1.85))-vec2(2.068,1.621);
  float inner=max(aperture.x,aperture.y);
  vec2 outer=vec2(2.225,1.675)-abs(p.xy-vec2(0.,1.85));
  float wall=min(outer.x,outer.y);
  float pixel=clamp(fwidth(wall),.001,.018);
  float glint=.5+.5*cos(p.y*1.87-p.x*1.05+normal.x);
  float cnc=1.-smoothstep(.003,.01+pixel,min(wall,inner));
  float flank=1.-smoothstep(.045,.061,p.z);
  float edge=1.-smoothstep(.045,.070,inner);
  vec3 cool=mix(vec3(.847,.85,.832),vec3(.41,.578,.76),photoNight);
  vec3 through=textureLod(transmissionSamplerMap,gl_FragCoord.xy/transmissionSamplerSize,1.35).rgb;
  vec3 satin=mix(through,cool,.026+.044*glint+.026*flank);
  outgoingLight=mix(satin,min(outgoingLight,vec3(1.)),.049+.13*flank+.065*edge);
  outgoingLight*=1.-.16*cnc-.36*flank;
  outgoingLight+=cool*cnc*(.025+.39*glint*glint)*focused;
  vec2 uv=vec2((p.y-1.85)/.705+.5,(p.x+2.095)/.167+.5);
  float word=texture2D(psMark,uv).a*step(.066,p.z);
  vec3 ink=mix(vec3(.067,.077,.081),vec3(.867,.911,.95),photoNight);
  outgoingLight=mix(outgoingLight,ink,.49*word);
`

export function finishHardware(
  shader: THREE.WebGLProgramParametersWithUniforms,
  surface: CaseSurface,
  wordmark?: THREE.Texture
) {
  if (surface === 'Frosted_Polymer' || surface === 'Optical_Diffuser') return
  let finish: string
  if (wordmark) {
    shader.uniforms.psMark = { value: wordmark }
    shader.fragmentShader = 'uniform sampler2D psMark;\n' + shader.fragmentShader
    finish = polishedSpine
  } else if (surface === 'Ivory_Edges') {
    finish = 'outgoingLight *= mix(.6,.225,photoNight);'
  } else if (surface === 'Titanium_Fasteners') {
    finish = `
      vec2 pin=vec2(vPhotoLocal.x+2.095,abs(vPhotoLocal.y-1.85)-1.54);
      float rim=smoothstep(.023,.03,length(pin));
      outgoingLight=min(outgoingLight*.43,vec3(.16)) + vec3(.095,.119,.156)*rim*focused;
    `
  } else {
    finish = 'outgoingLight += vec3(.6,.31,.073)*focused;'
  }
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <opaque_fragment>',
    finish + '\n#include <opaque_fragment>'
  )
}
