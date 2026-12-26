/** The drill core on the research page: one layer per note, drawn by a single small shader. */

const LAYERS = 8
const names = 'Size Sharp Layer Top Bottom Pull Spin Light Dark Grain'.split(' ')

/** Two colours, how many thin beds it has, how coarse it is and how many pebbles sit in it. */
const rocks: [string, string, number, number, number][] = [
  ['#6b5230', '#3e311d', 0, 0.9, 0.25], // topsoil
  ['#c79a4b', '#a87a35', 0.16, 0.5, 0], // sand
  ['#8d8f86', '#6f7269', 0.02, 0.4, 0.85], // gravel
  ['#d9cfae', '#c2b48a', 0.09, 0.25, 0], // limestone
  ['#5f6b4e', '#4a563d', 0.3, 0.3, 0], // mudstone
  ['#a5563a', '#8a4530', 0.12, 0.45, 0.06], // red sandstone
  ['#3a4238', '#2c332b', 0.42, 0.2, 0], // shale
  ['#4f6b45', '#26351f', 0, 0.8, 0.5], // peridotite, what the mantle is made of
]

const vertex = `attribute vec2 at; void main() { gl_Position = vec4(at, 0., 1.); }`

// one layer; what isn't rock is left as it was
const fragment = `
precision highp float;
uniform vec2 uSize;
uniform float uSharp, uLayer, uTop, uBottom, uPull, uSpin;
uniform vec3 uLight, uDark, uGrain;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y);
}
float cloud(vec2 p) { return .55 * noise(p) + .3 * noise(p * 2.1 + 7.) + .15 * noise(p * 4.3 + 19.); }

void main() {
  vec2 p = vec2(gl_FragCoord.x / uSharp, uSize.y - gl_FragCoord.y / uSharp);
  float R = uSize.x * .37, squash = R * .2;
  bool rocky = false;
  vec4 color = vec4(0.);
  float nx = (p.x - R - 6. - uPull * uSize.x * .2) / R;
  if (abs(nx) > 1.) discard;
  float front = sqrt(1. - nx * nx), around = asin(nx) + uSpin;
  float chip = (noise(vec2(around * 5., uLayer * 9.)) - .5) * 7.;
  float from = uTop + 5. + chip, to = uBottom - 4. + (noise(vec2(around * 6., uLayer * 9. + 4.)) - .5) * 7.;

  float lid = (p.y - uTop - 5.) / squash; // the cut end, an ellipse seen from above
  // the chipped edge can sit lower than the ellipse, so the gap between them is rock too
  if ((nx * nx + lid * lid < 1. || lid > 0.) && p.y < from + squash * front) {
    vec2 q = vec2(nx, lid) * R;
    color = vec4(mix(uDark, uLight, .75 + .5 * (cloud(q * .09 + uSpin) - .5)) * 1.12, 1.);
    rocky = true;
  }
  float down = p.y - from - squash * front;
  if (down < 0. || p.y > to + squash * front) {
    if (!rocky) discard;
    gl_FragColor = color;
    return;
  }

  vec2 q = vec2(around * R, down);
  float body = cloud(q * .022 + uLayer * 17.);
  vec3 rock = mix(uDark, uLight, smoothstep(.2, .8, body));
  float beds = sin((down + (cloud(q * vec2(.02, .008)) - .5) * 34.) * uGrain.x * 3.);
  rock = mix(rock, uDark * .82, smoothstep(.35, .95, beds) * .55 * step(.001, uGrain.x));
  rock *= 1. + (noise(q * 1.1) - .5) * .5 * uGrain.y;
  vec2 cell = floor(q / 13.), at = fract(q / 13.) - .5;
  float own = hash(cell + uLayer * 31.);
  vec2 middle = (vec2(hash(cell + 3.), hash(cell + 11.)) - .5) * .4;
  float stone = length((at - middle) * vec2(1., 1.3 + own * .6)) - .14 - .22 * own;
  rock = mix(rock, mix(uLight * 1.2, uDark * 1.3, own) * (1. - .5 * smoothstep(-.2, 0., stone)), step(own, uGrain.z) * (1. - smoothstep(-.03, .02, stone)));

  float sun = max(dot(vec2(nx, front), normalize(vec2(-.55, .83))), 0.);
  color = vec4(rock * (.36 + .86 * sun), 1.);
  color.rgb *= 1. - .35 * smoothstep(10., 0., p.y - from - squash * front) * .6;
  gl_FragColor = color;
}`

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)

/**
 * Starts the drawing. `layout` tells it where each layer begins and ends, in pixels; `pull` slides one out.
 * Returns null where WebGL is missing, and the list next to it is then all there is.
 */
export function drillCore(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext('webgl', {
    antialias: false,
    premultipliedAlpha: false,
    preserveDrawingBuffer: true,
  })
  if (!gl) return null
  const program = gl.createProgram()
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(kind)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.bindAttribLocation(program, 0, 'at')
  gl.linkProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
  const rock = rocks.map(([light, dark, ...grain]) => ({
    light: rgb(light),
    dark: rgb(dark),
    grain,
  }))
  const uniform: Record<string, WebGLUniformLocation | null> = {}
  gl.enable(gl.SCISSOR_TEST)

  let frame = 0
  let before = 0
  let chosen = -1
  let speed = 0
  let held = false
  const pulled = new Float32Array(LAYERS)
  const turned = Array<boolean>(LAYERS).fill(false)
  const spin = Float32Array.from({ length: LAYERS }, (_, i) => i * 1.7)

  let ready = false
  let tops: number[] = []
  let [wide, sharp] = [1, 1]
  let all = true // everything has to be drawn, not only what moves

  /** Draws the part of the core where one layer is. Its neighbours reach into it, so they are drawn there too. */
  const paint = (i: number) => {
    const reach = wide * 0.074 + 12 // the rounded edges and the chips
    const top = canvas.height - Math.round((tops[i] - reach) * sharp)
    const bottom = canvas.height - Math.round((tops[i + 1] + reach) * sharp)
    gl.scissor(0, bottom, canvas.width, top - bottom)
    gl.clear(gl.COLOR_BUFFER_BIT)
    // from the bottom up, because we look a little from above and every layer hides the top of the next one
    for (let k = Math.min(i + 1, LAYERS - 1); k >= Math.max(i - 1, 0); k--) {
      gl.uniform1f(uniform.Layer, k)
      gl.uniform1f(uniform.Top, tops[k])
      gl.uniform1f(uniform.Bottom, tops[k + 1])
      gl.uniform1f(uniform.Pull, pulled[k])
      gl.uniform1f(uniform.Spin, spin[k])
      gl.uniform3fv(uniform.Light, rock[k].light)
      gl.uniform3fv(uniform.Dark, rock[k].dark)
      gl.uniform3fv(uniform.Grain, rock[k].grain)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
  }

  const draw = (now: number) => {
    frame = 0
    if (!ready || !tops.length) return
    const delta = Math.min((now - before) / 1000, 0.05)
    before = now
    let moving = held
    for (let i = 0; i < LAYERS; i++) {
      const wanted = i === chosen ? 1 : 0
      const step = (wanted - pulled[i]) * (1 - Math.exp(-9 * delta))
      if (step || speed) turned[i] = true
      pulled[i] += step
      spin[i] += speed * delta + step * 0.9
      if (Math.abs(wanted - pulled[i]) > 0.002) moving = true
      else pulled[i] = wanted
    }
    if (!held) speed *= Math.exp(-2.4 * delta)
    if (Math.abs(speed) > 0.02) moving = true
    else speed = 0
    gl.uniform2f(uniform.Size, wide, canvas.height / sharp)
    gl.uniform1f(uniform.Sharp, sharp)
    for (let i = 0; i < LAYERS; i++) if (all || turned[i]) paint(i)
    turned.fill(false)
    all = false
    if (moving) ask()
  }
  const ask = () => {
    if (!frame) {
      before = performance.now()
      frame = requestAnimationFrame(draw)
    }
  }

  // the browser prepares the shader on the side; asking for the result too early would freeze the page
  const aside = gl.getExtension('KHR_parallel_shader_compile')
  const prepare = () => {
    frame = 0
    if (aside && !gl.getProgramParameter(program, aside.COMPLETION_STATUS_KHR))
      return void (frame = requestAnimationFrame(prepare))
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return // the list is still there
    gl.useProgram(program)
    for (const name of names) uniform[name] = gl.getUniformLocation(program, `u${name}`)
    ready = true
    draw(performance.now())
  }
  frame = requestAnimationFrame(prepare)

  return {
    layout(edges: number[], width: number, height: number) {
      sharp = Math.min(devicePixelRatio, 2)
      tops = edges
      wide = width
      canvas.width = Math.round(width * sharp)
      canvas.height = Math.round(height * sharp)
      gl.viewport(0, 0, canvas.width, canvas.height)
      all = true
      if (!ready) return
      cancelAnimationFrame(frame)
      draw(performance.now()) // it is empty after its size changes
    },
    pull(layer: number) {
      chosen = layer
      ask()
    },
    /** Turns the core by hand; `across` is in pixels. */
    turn(across: number, radius: number, seconds: number) {
      held = true
      const angle = -across / radius
      for (let i = 0; i < LAYERS; i++) spin[i] += angle
      turned.fill(true)
      speed = seconds > 0 ? angle / seconds : 0
      ask()
    },
    release() {
      held = false
      speed = Math.min(Math.max(speed, -9), 9)
      ask()
    },
    stop() {
      cancelAnimationFrame(frame)
      // a browser keeps only a few of these alive, and a phone has little memory for the ones nobody sees
      setTimeout(() => canvas.isConnected || gl.getExtension('WEBGL_lose_context')?.loseContext())
    },
  }
}
