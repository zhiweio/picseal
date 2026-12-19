import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

/**
 * The focus plane follows the tilted gate. Reconstruct the gate-space position
 * from the actual depth attachment, so an entire print stays in focus while
 * foreground rails fall off independently of the background.
 */
export class ArchiveOptics {
  private readonly target: THREE.WebGLRenderTarget
  private readonly quad: FullScreenQuad
  private readonly material: THREE.ShaderMaterial
  private readonly clipToGate = new THREE.Matrix4()
  private readonly gateToClip = new THREE.Matrix4()
  private readonly center = new THREE.Vector3()
  private readonly viewSize = new THREE.Vector2()
  private readonly lens = new THREE.Vector4()
  readonly night = { value: 1 }
  constructor(renderer: THREE.WebGLRenderer, fine: boolean) {
    const hdr = renderer.extensions.has('EXT_color_buffer_float')
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      type: hdr ? THREE.HalfFloatType : THREE.UnsignedByteType,
      samples: fine ? Math.min(renderer.capabilities.maxSamples, 4) : 0,
      depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType)
    })
    this.target.texture.name = 'Rack / colour'
    this.material = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        imagePlate: { value: this.target.texture },
        zPlate: { value: this.target.depthTexture },
        clipToGate: { value: this.clipToGate },
        pixelSize: { value: this.viewSize },
        lens: { value: this.lens },
        night: this.night
      },
      defines: { TAPS: fine ? 22 : 10 },
      vertexShader: `
        varying vec2 vUv;
        void main(){vUv=uv; gl_Position=vec4(position.xy,0.,1.);}
      `,
      fragmentShader: `
        varying vec2 vUv;
        uniform mat4 clipToGate;
        uniform sampler2D imagePlate;
        uniform sampler2D zPlate;
        uniform vec2 pixelSize;
        uniform vec4 lens;
        uniform float night;

        vec3 gateAt(vec2 uv){
          float depth=texture2D(zPlate,uv).r;
          vec4 local=clipToGate*vec4(2.*vec3(uv,depth)-1.,1.);
          return local.xyz/local.w;
        }
        // Test samples against the physical gate, so the out-of-focus background
        // cannot drag a bright reflection off its edge.
        vec2 gatePlane(vec2 uv) {
          vec2 xy=uv*2.-1.;
          vec4 start=clipToGate*vec4(xy,-1.,1.);
          vec4 end=clipToGate*vec4(xy,1.,1.);
          vec4 at=start*end.z-end*start.z;
          return at.xy/at.w-vec2(0.,1.85);
        }
        float noise(vec2 p){
          vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
          q+=dot(q,q.yzx+33.33);
          return fract((q.x+q.y)*q.z);
        }
        void main(){
          vec3 p=gateAt(vUv)-vec3(0.,1.85,0.);
          vec2 extent=abs(p.xy)-vec2(2.24,1.69);
          bool inGate=abs(p.z)<.092&&max(extent.x,extent.y)<0.;
          vec3 c=texture2D(imagePlate,vUv).rgb;
          vec2 plane=gatePlane(vUv);
          vec2 dx=dFdx(plane),dy=dFdy(plane);
          if(!inGate){
            vec2 field=vec2((vUv.x-lens.x)*lens.w,vUv.y-lens.y);
            float radius=min(6.,.8+.37*abs(p.z)+.2*abs(p.y));
            radius*=min(1.5,.0012/pixelSize.y);
            // Golden angle spiral produces an even aperture without axial streaks.
            vec2 stepDir=vec2(.912,.41);
            vec3 sum=c;
            float weight=1.;
            for(int i=0;i<TAPS;++i){
              float amount=sqrt((float(i)+.5)/float(TAPS));
              vec2 offset=radius*amount*stepDir;
              vec2 sampleGate=plane+offset.x*dx+offset.y*dy;
              vec2 uv=vUv+offset*pixelSize;
              stepDir=mat2(-.73737,.67549,-.67549,-.73737)*stepDir;
              float accept=float(any(greaterThan(abs(sampleGate),vec2(2.245,1.695))));
              sum+=texture2D(imagePlate,uv).rgb*accept;
              weight+=accept;
            }
            c=sum/weight;
            float radial=dot(field,field);
            float axis=field.x*.84-field.y*.545;
            float pool=exp(-radial*5.);
            float shaft=exp(-pow(abs(axis-.08)*5.,2.));
            float shutter=exp(-abs(axis-.05)*35.);
            float spill=(.009*pool+.027*shaft+.006*shutter)*(.65+.35*pool);
            float distanceFromCenter=smoothstep(.04,.82,radial);
            float rolloff=mix(.3,.41,night);
            c*=1.-rolloff*distanceFromCenter;
            vec3 navy=vec3(.0035,.007,.014);
            vec3 ivory=vec3(.799,.782,.748);
            c=mix(c,mix(ivory,navy,night),mix(.21,.28,night));
            c+=spill*mix(vec3(.96,.788,.641),vec3(.482,.685,1.),night);
            c+=vec3(1.,.482,.185)*night*.035*exp(-12.*length(field-vec2(.12,-.17)));
            c=mix(c,mix(ivory,navy,night),lens.z*.52);
            c+=mix(.006,.0011,night)*(noise(gl_FragCoord.xy)-.5);
          }
          // Only compress overbright highlights. Never apply a film curve to the sealed print.
          if(!inGate||abs(p.x-.103)>1.86||abs(p.y)>1.44){
            vec3 over=max(vec3(0.),c-.78);
            c=min(c,vec3(.78))+.22*over/(.22+over);
          }
          gl_FragColor=vec4(c,1.);
          #include <colorspace_fragment>
        }
      `
    })
    this.quad = new FullScreenQuad(this.material)
  }

  render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    gate: THREE.Group,
    detail: number
  ) {
    renderer.setRenderTarget(this.target)
    renderer.render(scene, camera)
    this.gateToClip
      .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .multiply(gate.matrixWorld)
    this.clipToGate.copy(this.gateToClip).invert()
    this.center.set(0, 1.85, 0).applyMatrix4(this.gateToClip)
    this.lens.set(this.center.x * 0.5 + 0.5, this.center.y * 0.5 + 0.5, detail, camera.aspect)
    renderer.setRenderTarget(null)
    this.quad.render(renderer)
  }

  resize(width: number, height: number) {
    this.target.setSize(width, height)
    this.viewSize.set(1 / width, 1 / height)
  }

  dispose() {
    this.target.dispose()
    this.material.dispose()
    this.quad.dispose()
  }
}
