import * as THREE from 'three'

const SMALLER = 4 // the light is spread on a picture this many times smaller, which costs little and hides the steps

const flat = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }
`

/** Keeps the fault and the fronts of the two waves, by their colours. The lamps are yellower, and turn white if lit more. */
const bright = /* glsl */ `
uniform sampler2D uPicture;
uniform vec2 uStep;
varying vec2 vUv;
vec3 shine(vec2 at) {
  vec3 c = texture2D(uPicture, at).rgb;
  float strong = smoothstep(.16, .34, c.r - c.g) * smoothstep(.45, .3, c.b);
  float first = smoothstep(.05, .16, c.b - c.r);
  return c * (strong + first) * smoothstep(.22, .6, max(c.r, c.b));
}
void main() {
  vec3 sum = shine(vUv + uStep * vec2(-1., -1.)) + shine(vUv + uStep * vec2(1., -1.));
  sum += shine(vUv + uStep * vec2(-1., 1.)) + shine(vUv + uStep);
  gl_FragColor = vec4(sum * .25, 1.);
}
`

/** One direction of a wide blur. Every sample sits between two pixels, so it reads both. */
const spread = /* glsl */ `
uniform sampler2D uPicture;
uniform vec2 uStep;
varying vec2 vUv;
void main() {
  vec3 sum = texture2D(uPicture, vUv).rgb * .1964;
  sum += (texture2D(uPicture, vUv + uStep * 1.4118).rgb + texture2D(uPicture, vUv - uStep * 1.4118).rgb) * .2969;
  sum += (texture2D(uPicture, vUv + uStep * 3.2941).rgb + texture2D(uPicture, vUv - uStep * 3.2941).rgb) * .0945;
  sum += (texture2D(uPicture, vUv + uStep * 5.1765).rgb + texture2D(uPicture, vUv - uStep * 5.1765).rgb) * .0104;
  gl_FragColor = vec4(sum, 1.);
}
`

const lay = /* glsl */ `
uniform sampler2D uPicture;
uniform float uStrength;
varying vec2 vUv;
void main() { gl_FragColor = vec4(texture2D(uPicture, vUv).rgb * uStrength, 1.); }
`

/** Light that spills over around the fault and the waves, added to the finished picture. */
export function createGlow(renderer: THREE.WebGLRenderer) {
  const uniforms = {
    uPicture: { value: null as THREE.Texture | null },
    uStep: { value: new THREE.Vector2() },
    uStrength: { value: 0 },
  }
  const pass = (fragmentShader: string, more = {}) =>
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: flat,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
      ...more,
    })
  const passes = {
    bright: pass(bright),
    spread: pass(spread),
    lay: pass(lay, { transparent: true, blending: THREE.AdditiveBlending }),
  }
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), passes.bright)
  sheet.frustumCulled = false
  const scene = new THREE.Scene().add(sheet)
  const camera = new THREE.Camera()
  const targets = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false }))
  const size = new THREE.Vector2()
  let picture: THREE.FramebufferTexture | undefined

  const draw = (
    material: THREE.Material,
    from: THREE.Texture,
    to: THREE.WebGLRenderTarget | null,
  ) => {
    sheet.material = material as THREE.ShaderMaterial
    uniforms.uPicture.value = from
    renderer.setRenderTarget(to)
    renderer.render(scene, camera)
  }

  return {
    /** Called right after the scene was drawn on the screen. */
    add(strength: number) {
      renderer.getDrawingBufferSize(size)
      if (picture?.image.width !== size.x || picture.image.height !== size.y) {
        picture?.dispose()
        picture = new THREE.FramebufferTexture(size.x, size.y)
        picture.minFilter = picture.magFilter = THREE.LinearFilter
        for (const t of targets) t.setSize(Math.ceil(size.x / SMALLER), Math.ceil(size.y / SMALLER))
      }
      renderer.copyFramebufferToTexture(picture)
      const [a, b] = targets
      const [x, y] = [1 / a.width, 1 / a.height]
      const { uStep, uStrength } = uniforms
      const clear = renderer.autoClear
      renderer.autoClear = false
      draw(passes.bright, picture, (uStep.value.set(1 / size.x, 1 / size.y), a))
      for (const wide of [1, 2.2]) {
        draw(passes.spread, a.texture, (uStep.value.set(x * wide, 0), b))
        draw(passes.spread, b.texture, (uStep.value.set(0, y * wide), a))
      }
      uStrength.value = strength
      draw(passes.lay, a.texture, null)
      renderer.autoClear = clear
    },
    dispose() {
      picture?.dispose()
      for (const t of targets) t.dispose()
      for (const m of Object.values(passes)) m.dispose()
      sheet.geometry.dispose()
    },
  }
}
