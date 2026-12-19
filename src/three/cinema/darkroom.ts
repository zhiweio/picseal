import * as THREE from 'three'
import { FLOOR_Y } from './framing'

// Only the brass, castings and moving picture enter the mirrored view. Excluding
// glass avoids recursive transmissions and keeps the print optically ungraded.
const MIRROR_LAYER = 1
export function reflectedObject(object: THREE.Object3D) {
  object.traverse((child) => child.layers.enable(MIRROR_LAYER))
}

const noise = /* glsl */ `
float dither(vec2 p) {
  vec3 s=fract(vec3(p.xyx)*vec3(.108,.103,.091));
  s+=dot(s,s.yzx+33.31);
  return fract((s.x+s.y)*s.z)-.5;
}
float field(vec2 p,vec2 center,vec2 extent){
  vec2 q=(p-center)/extent;
  return exp(-dot(q,q));
}`

export class Darkroom {
  private readonly mirror = new THREE.WebGLRenderTarget(1, 1, {
    minFilter: THREE.LinearMipmapLinearFilter,
    generateMipmaps: true
  })
  private readonly camera = new THREE.PerspectiveCamera()
  private readonly target = new THREE.Vector3()
  private readonly viewProjection = new THREE.Matrix4()
  private readonly source = new THREE.Vector2()
  private readonly boot = { value: 0 }

  constructor(scene: THREE.Scene, spill: { value: THREE.Color }, screen: THREE.Vector3) {
    this.camera.layers.set(MIRROR_LAYER)
    this.mirror.texture.name = 'Obsidian / reflected light'
    const backdrop = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: { spill, boot: this.boot },
        depthWrite: false,
        depthTest: false,
        vertexShader: `
        varying vec2 vSt;
        void main() { vSt=uv; gl_Position=vec4(position.xy,.99,1.); }
      `,
        fragmentShader: `
        uniform vec3 spill;
        uniform float boot;
        varying vec2 vSt;
        ${noise}
        void main() {
          vec2 p=vSt;
          vec3 base=vec3(.0017,.0031,.0071);
          vec2 center=mix(vec2(.25,.42),vec2(.48,.48),boot);
          float key=field(p,center,vec2(.305,.31));
          float wash=field(p,vec2(.7,.47),vec2(.35,.32));
          vec2 slit=vec2(p.x-p.y*.45,p.y);
          float shaft=field(slit,vec2(.114,.745),vec2(.084,.46));
          shaft+=.45*field(slit,vec2(.145,.81),vec2(.164,.41));
          vec3 c=base+vec3(.015,.031,.054)*(key+.174*shaft);
          c+=(spill*.027+vec3(.003,.005,.012))*wash;
          c=mix(c,vec3(.0021247,.0056054,.0137021),smoothstep(.05,.85,boot));
          c+=.00049*dither(gl_FragCoord.xy);
          gl_FragColor=vec4(max(c,vec3(0.)),1.);
          #include <colorspace_fragment>
        }
      `
      })
    )
    backdrop.renderOrder = -100
    backdrop.frustumCulled = false
    scene.add(backdrop)

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(120, 120),
      new THREE.ShaderMaterial({
        uniforms: {
          spill,
          boot: this.boot,
          printLight: { value: this.mirror.texture },
          mirrorCamera: { value: this.viewProjection },
          screen: { value: screen },
          transport: { value: this.source }
        },
        transparent: true,
        depthWrite: false,
        vertexShader: `
        varying vec3 vWorld;
        varying vec4 vReflection;
        uniform mat4 mirrorCamera;
        void main(){
          vec4 p=modelMatrix*vec4(position,1.);
          vWorld=p.xyz;
          vReflection=mirrorCamera*p;
          gl_Position=projectionMatrix*viewMatrix*p;
        }
      `,
        fragmentShader: `
        varying vec3 vWorld;
        varying vec4 vReflection;
        uniform sampler2D printLight;
        uniform vec3 spill;
        uniform vec3 screen;
        uniform vec2 transport;
        uniform float boot;
        ${noise}
        void main(){
          vec2 p=vWorld.xz;
          vec2 delta=p-screen.xz;
          float r=length(delta);
          float aa=max(.001,fwidth(r));
          float ring=abs(fract(r/1.67+.5)-.5)*1.67;
          float mark=(1.-smoothstep(0.,.66,ring/aa))*exp(-r*.186);
          float angle=atan(delta.y,delta.x);
          float dial=abs(fract(angle*28.64789+.5)-.5);
          float calibration=(1.-smoothstep(.025,.12,dial))*(1.-smoothstep(.04,.085,abs(r-5.01)));
          float arc=mark*(.165+.835*pow(abs(cos(angle-.62)),3.));
          float radial=field(delta,vec2(0.,1.36),vec2(5.6,3.7));
          float pool=field(delta,vec2(0.,.24),vec2(3.66,1.98));
          float contact=field(p,transport,vec2(1.745,.82));
          float under=field(p,transport,vec2(2.62,1.54));
          float glow=field(p,transport+vec2(1.44,0.),vec2(1.5,1.3));
          float grain=dither(gl_FragCoord.xy);
          vec3 base=vec3(.00152,.00365,.0079);
          vec3 light=base+radial*vec3(.005,.011,.021)+spill*(.008*radial+.035*pool);
          light+=vec3(.011,.019,.032)*under+vec3(.019,.012,.007)*glow;
          light*=1.-.9*contact;
          light+=vec3(.063,.106,.16)*(arc*.63+.058*calibration)*(1.-boot);
          vec2 uv=vReflection.xy/vReflection.w*.5+.5;
          float distanceFromSubject=min(length(delta),length(p-transport));
          float lod=1.05+2.35*smoothstep(.45,5.3,distanceFromSubject);
          vec2 streak=vec2(.0006,.0033)*max(1.,lod*lod*.45);
          vec3 reflection=textureLod(printLight,uv+grain*streak,lod).rgb*.5;
          reflection+=textureLod(printLight,uv+streak,lod).rgb*.25;
          reflection+=textureLod(printLight,uv-streak,lod).rgb*.25;
          vec2 fade=smoothstep(vec2(0.),vec2(.08),min(uv,1.-uv));
          float glass=mix(.27,.078,smoothstep(1.,5.4,distanceFromSubject));
          light+=reflection*fade.x*fade.y*glass*vec3(.74,.87,1.);
          light+=grain*.0013;
          float width=1.-smoothstep(7.,16.,r);
          light*=.53+.47*width;
          gl_FragColor=vec4(light,1.-smoothstep(4.,12.,-delta.y));
          #include <colorspace_fragment>
        }
      `
      })
    )
    floor.rotation.x = -Math.PI / 2
    floor.position.y = FLOOR_Y
    floor.renderOrder = -10
    scene.add(floor)
  }

  resize(width: number, height: number) {
    const ratio = Math.min(0.5, 832 / width)
    this.mirror.setSize(Math.max(1, Math.round(width * ratio)), Math.max(1, Math.round(height * ratio)))
  }

  reflect(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    aim: THREE.Vector3,
    rig: THREE.Group | null,
    boot: number
  ) {
    this.boot.value = boot
    if (rig) this.source.set(rig.position.x, rig.position.z)
    const mirror = this.camera
    mirror.position.copy(camera.position)
    mirror.position.y = 2 * FLOOR_Y - camera.position.y
    this.target.copy(aim)
    this.target.y = 2 * FLOOR_Y - aim.y
    mirror.lookAt(this.target)
    mirror.updateMatrixWorld()
    mirror.projectionMatrix.copy(camera.projectionMatrix)
    mirror.projectionMatrixInverse.copy(camera.projectionMatrixInverse)
    this.viewProjection.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse)
    renderer.setRenderTarget(this.mirror)
    renderer.render(scene, mirror)
    renderer.setRenderTarget(null)
  }

  dispose() {
    this.mirror.dispose()
  }
}
