import * as THREE from 'three'

/** Emit linear radiance into the cube; both venues own and dispose their PMREM target. */
export function createRhineEnvironment(renderer: THREE.WebGLRenderer) {
  const room = new THREE.Scene()
  room.background = new THREE.Color(0.065, 0.085, 0.127)
  const panel = new THREE.PlaneGeometry()
  const materials: THREE.MeshBasicMaterial[] = []
  const strip = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    r: number,
    g: number,
    b: number
  ) => {
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), toneMapped: false })
    materials.push(mat)
    const light = new THREE.Mesh(panel, mat)
    light.scale.set(w, h, 1)
    light.position.set(x, y, z)
    light.lookAt(0, 0, 0)
    room.add(light)
  }
  strip(0, 5, 1, 13, 1.6, 6.5, 7, 8)
  strip(0, 5, -2.2, 11, 0.32, 4, 4.4, 5)
  strip(-4, 0.6, 2, 0.65, 9, 6, 7, 8)
  strip(4, -3.3, 0.8, 3, 0.9, 2.55, 1.86, 1.23)
  strip(5, 1.9, 1.4, 0.19, 8, 3.1, 3.6, 4.2)
  strip(1, 1, -5, 8, 4, 0.32, 0.41, 0.58)
  const generator = new THREE.PMREMGenerator(renderer)
  try {
    return generator.fromScene(room, 0.012, 0.1, 40)
  } finally {
    generator.dispose()
    panel.dispose()
    materials.forEach((m) => m.dispose())
  }
}

/** Floor coordinates follow the moving racks. The numbers share one local atlas. */
export function rackFloor(laneSpacing: number, rowSpacing: number, lanes: number) {
  const labels = document.createElement('canvas')
  labels.width = 128 * lanes
  labels.height = 64
  const ctx = labels.getContext('2d')!
  ctx.fillStyle = 'white'
  ctx.font = '600 42px monospace'
  ctx.textAlign = 'center'
  for (let i = 0; i < lanes; i++) ctx.fillText('0' + (i + 1), 64 + 128 * i, 48)
  const digits = new THREE.CanvasTexture(labels)
  const origin = { value: new THREE.Vector2() }
  const scale = { value: new THREE.Vector2(laneSpacing, rowSpacing) }
  const material = new THREE.MeshStandardMaterial({ color: '#0b1828', roughness: 0.75 })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.rackOrigin = origin
    shader.uniforms.rackSpacing = scale
    shader.uniforms.rackNumbers = { value: digits }
    shader.vertexShader =
      'varying vec2 floorXZ;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nfloorXZ=(modelMatrix*vec4(position,1.)).xz;'
      )
    shader.fragmentShader =
      'uniform vec2 rackOrigin; uniform vec2 rackSpacing; uniform sampler2D rackNumbers; varying vec2 floorXZ;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      vec2 grid=(floorXZ+rackOrigin)/rackSpacing+vec2(0.,.5);
      vec2 line=abs(fract(grid+.5)-.5)/max(fwidth(grid),vec2(.0001));
      float lane=floor(grid.x+.5);
      float light=exp(-abs(floorXZ.x)*.26);
      float tick=1.-smoothstep(.13,.15,abs(fract(grid.x+.5)-.5)*rackSpacing.x);
      tick*=1.-smoothstep(0.,1.,line.y);
      vec2 uv=vec2(fract(grid.x+.5),fract(grid.y/8.)) * vec2(4.,8.)-vec2(1.5,3.5);
      float ink=texture2D(rackNumbers,vec2((lane+4.+uv.x)/9.,1.-uv.y)).a;
      ink*=float(all(lessThan(abs(uv-.5),vec2(.5))) && abs(lane)<=4.);
      outgoingLight+=vec3(.42,.54,.68)*(.05+.17*light)*
        ((1.-smoothstep(.0,1.,min(line.x,line.y)))*.48+ink+tick*.7);
      #include <opaque_fragment>`
      )
  }
  material.addEventListener('dispose', () => digits.dispose())
  return { material, origin }
}
