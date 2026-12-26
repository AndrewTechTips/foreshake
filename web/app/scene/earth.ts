import * as THREE from 'three'
import { once, signalAt, type QuakeData } from '~/data/quake'
import { createBehind } from './behind'
import * as build from './build'
import { createGlow } from './glow'
import { createPace } from './pace'
import { finder, KM, placer, type Block } from './place'
import { heightAt, type Relief } from './relief'
import { makeRoom, outlineOf } from './room'
import * as shaders from './shaders'
import { PLOT, type Shot } from './shot'
import { sunAt } from './sun'
import { createSway } from './sway'

export type Point = [x: number, y: number]

/** Turns places into pixels, for the HTML that sits on top of the scene. */
export type Projection = {
  onGround: (lat: number, lon: number) => Point
  /** The same, but on top of the mountain that is drawn there. */
  onTop: (lat: number, lon: number) => Point
  /** On the upright sheet that holds the word and the plot, in scene units from its middle. */
  onSheet: (x: number, y: number) => Point
  width: number
  height: number
}

export type SceneProps = {
  data: QuakeData
  block: Block
  relief?: Relief
  /** Called before every frame. Says what to draw, whether something still moves, and whether the page covers it all. */
  shoot: (delta: number) => { shot: Shot; moving: boolean; covered?: boolean }
  /** Called after every frame. */
  onFrame?: (shot: Shot, projection: Projection) => void
  onReady?: () => void
  /** Drawn with particles when shot.title is 1. */
  word?: string
  /** The station whose recording shakes the word. */
  onStation?: (station: number) => void
  /** The final tests are only loaded where they are shown. */
  tests?: boolean
  /** Where the predicted and measured columns meet, from 0 to 1 across the screen. */
  divide?: { current: number }
  /** Where the text on the left ends, in pixels. The scene stays to the right of it. */
  beside?: { current: number }
  /** The station that was switched off, by index. */
  off?: number
  /** Where the model puts the quake at this second: latitude, longitude, km down. */
  guess?: (seconds: number) => number[] | undefined
  onPick?: (station: number) => void
  /** A press on the ground. */
  onPlace?: (lat: number, lon: number) => void
  /** Filled in by the scene, for the page to call. */
  controls?: { current: Partial<Controls> }
  /** The second at which the strong wave gets somewhere that matters. The camera is pushed a little then. */
  jolt?: number
  /** Hours to add to the clock of the sky at this shot. */
  later?: (shot: Shot) => number
  small: boolean
  still: boolean
}

export type Controls = {
  /** Asks for a new frame. */
  wake: () => void
  /** Shakes the word again, with the recording of the next station. */
  shake: () => void
  /** Puts another quake under the same ground, with the same stations. */
  move: (data: QuakeData) => void
}

const { damp, smoothstep } = THREE.MathUtils

const FOV = 30
const UNDER = -3 // the order things are drawn in; most of them are at 0
const REST = 20 // milliseconds to wait when only the water and the lamps move: about 30 frames a second
const pictures = ['shape', 'colour', 'lights'] as const

/** What is drawn at each level, the richest first: how many points, how much sharpness is given up, and the glow. */
const LEVELS = {
  small: [
    [30_000, 0],
    [20_000, 0],
    [12_000, 0],
    [12_000, 0.35],
    [6_000, 0.5],
  ],
  big: [
    [70_000, 0, 1],
    [70_000, 0],
    [70_000, 0.35],
    [35_000, 0.7],
    [23_000, 1.05],
  ],
}
const START = { small: 2, big: 1 } // both start without the best level and get it if they keep up

// the title, in seconds: the particles gather, hold still, then the recording runs through them
const GATHER = 1.4
const HOLD = 1.5
const AFTER = 3 // how long it still shakes once the strong wave is there

/** Lets the page breathe between two pieces of work. */
const pause = () => new Promise((done) => setTimeout(done))

async function buildParts(props: SceneProps) {
  const { data, block, relief, word, tests, small } = props
  const { quake, travel } = data
  const deepest = travel.depths.at(-1)!
  const source = new THREE.Vector3(...placer(block)(quake.lat, quake.lon, quake.depth))
  const uniforms = {
    uSeconds: { value: 0 },
    uDeepest: { value: deepest },
    uFarthest: { value: travel.distances.at(-1)! },
    uRatio: { value: travel.ps_ratio },
    uCells: { value: new THREE.Vector2(travel.distances.length, travel.depths.length) },
    uSource: { value: source },
    uTravel: { value: build.travelTexture(data) },
    uSignal: { value: build.signalTexture(data) },
    uTitle: { value: 0 },
    uCloud: { value: 0 },
    uRegion: { value: 0 },
    uBetter: { value: 0 },
    uPlot: { value: PLOT },
    uPointer: { value: new THREE.Vector2(9, 9) },
    uPush: { value: 0 },
    uBeams: { value: 0 },
    uBars: { value: 0 },
    uDivide: { value: 0 },
    uRun: { value: new THREE.Vector4() },
    uFacing: { value: new THREE.Matrix4() },
    uSize: { value: 1 },
    uInk: { value: 1 },
    uShown: { value: 0 },
    uTaller: { value: build.TALLER },
    uGrid: { value: relief ? 0 : 1 },
    uPictures: { value: 0 },
    uTime: { value: 0 },
    uSun: { value: new THREE.Vector3(0, 1, 0) },
    uShape: { value: null as THREE.Texture | null },
    uColour: { value: null as THREE.Texture | null },
    uLights: { value: null as THREE.Texture | null },
    uHalf: { value: new THREE.Vector2(block.width / 2, block.length / 2) },
  }
  const material = (vertexShader: string, fragmentShader: string, more = {}) =>
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      ...more,
    })
  const light = { blending: THREE.AdditiveBlending }
  const sprite = (map: THREE.Texture) =>
    new THREE.Sprite(
      new THREE.SpriteMaterial({ map, ...light, depthWrite: false, depthTest: false }),
    )

  const most = LEVELS[small ? 'small' : 'big'][0][0]
  const dust = new THREE.Points(
    build.particles(most, block, deepest * KM, word),
    material(shaders.particleVertex, shaders.particleFragment, {
      ...light,
      defines: {
        FASTER: build.FASTER.toFixed(1),
        LONG: (data.signals.length / quake.stations.length / quake.signal_rate).toFixed(1),
      },
    }),
  )
  await pause()
  const land = new THREE.Mesh(
    build.surface(block, relief, ...((small ? [230, 170] : [290, 220]) as [number, number])),
    material(shaders.surfaceVertex, shaders.surfaceFragment, {
      side: THREE.DoubleSide,
      depthWrite: true,
    }),
  )
  await pause()
  const poles = build.stations(data, block, relief)
  const lines = new THREE.LineSegments(
    poles,
    material(shaders.stationVertex, shaders.stationFragment),
  )
  const heads = new THREE.Points(
    poles,
    material(shaders.stationVertex, shaders.stationFragment, { defines: { HEAD: '' } }),
  )
  const spark = sprite(build.glow())
  spark.position.copy(source)
  const ring = sprite(build.ring())
  ring.visible = false

  const solid = [land, lines, heads] as THREE.Object3D[]
  // the land and the columns write depth, so they would hide what is behind them even when faded out
  const fading: [THREE.Object3D, 'uShown' | 'uBars' | 'uBeams' | 'uCloud'][] = [
    [land, 'uShown'],
    [lines, 'uShown'],
    [heads, 'uShown'],
  ]
  if (tests) {
    const columns = new THREE.Mesh(
      build.columns(data, block, relief, 5),
      material(shaders.columnVertex, shaders.columnFragment, { depthWrite: true }),
    )
    const beams = new THREE.LineSegments(
      build.beams(data, block, relief, 5),
      material(shaders.beamVertex, shaders.beamFragment, light),
    )
    const [low, high] = [-0.36 * PLOT, 0.4 * PLOT] // stops short of the menu
    const rule = new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(low, low, 0),
        new THREE.Vector3(high, high, 0),
      ]),
      material(shaders.ruleVertex, shaders.ruleFragment),
    )
    solid.push(columns, beams, rule)
    fading.push([columns, 'uBars'], [beams, 'uBeams'], [rule, 'uCloud'])
  }
  return { uniforms, poles, spark, ring, dust, solid, fading }
}

/** The scene, drawn only when something changed. */
export function createEarth(host: HTMLElement, latest: { current: SceneProps }) {
  const { block, relief, word, tests, small, still } = latest.current
  let { data } = latest.current
  let { quake } = data
  const renderer = new THREE.WebGLRenderer({
    antialias: !small, // a phone has enough pixels to go without
    alpha: false,
    stencil: false,
    powerPreference: 'high-performance',
  })
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace // every colour here is already the one for the screen
  const element = renderer.domElement
  element.setAttribute('aria-hidden', 'true')
  Object.assign(element.style, { display: 'block', touchAction: 'pan-y', cursor: 'grab' })
  element.style.visibility = 'hidden' // black until something is drawn
  host.append(element)

  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 60)
  const scene = new THREE.Scene()
  const rock = build.backdrop()
  scene.background = rock

  let parts: Awaited<ReturnType<typeof buildParts>> | undefined
  let gone = false
  let frame = 0
  let resting = 0
  let before = 0
  let hurried = false // the last frame asked for this one, so the time between them says how fast the device is
  let seen = true
  let ready = false
  const size = { width: 1, height: 1 }
  const point = new THREE.Vector3()

  const invalidate = () => {
    if (!frame && !gone && parts && seen) frame = requestAnimationFrame(draw)
  }

  // ---- quality ----
  const levels = LEVELS[small ? 'small' : 'big']
  const pace = createPace(levels.length, START[small ? 'small' : 'big'])
  let level = START[small ? 'small' : 'big']
  let points = levels[level][0]
  let blurred = false // the sharpness has to change; done right before drawing, because it empties the canvas
  const sharpen = () => {
    const full = Math.min(window.devicePixelRatio, small ? 1.5 : 2)
    const sharp = Math.max(1, full - levels[level][1])
    blurred = false
    renderer.setPixelRatio(sharp)
    renderer.setSize(size.width, size.height)
  }
  const measure = () => {
    size.width = Math.max(host.clientWidth, 1)
    size.height = Math.max(host.clientHeight, 1)
    sharpen()
    // a canvas is empty after its size changes, and waiting for the next frame would show that
    if (ready && seen) {
      cancelAnimationFrame(frame)
      hurried = false
      draw(performance.now())
    }
  }

  // ---- the title ----
  const closest = quake.stations
    .map((_, i) => i)
    .sort((a, b) => quake.stations[a].P - quake.stations[b].P)
  const run = { turn: 0, seconds: -HOLD, end: 0, gathered: 1 }
  const play = (turn: number, wait: number) => {
    run.turn = turn % closest.length
    run.seconds = -wait
    const s = quake.stations[closest[run.turn]]
    const lead = 0.25
    run.end = lead + (s.S - s.P) / build.FASTER + AFTER
    const row = (closest[run.turn] + 0.5) / quake.stations.length
    parts!.uniforms.uRun.value.set(0, quake.second_zero + s.P - lead * build.FASTER, row, run.end)
    latest.current.onStation?.(closest[run.turn])
    invalidate()
  }
  const shake = () => {
    if (parts && word && !still) play(run.turn + 1, 0.15)
  }

  const replace = (next: QuakeData) => {
    data = next
    quake = next.quake
    began = Date.parse(`${quake.time}Z`)
    if (!parts) return
    const { uniforms, spark } = parts
    uniforms.uSource.value.set(...put(quake.lat, quake.lon, quake.depth))
    spark.position.copy(uniforms.uSource.value)
    uniforms.uTravel.value.dispose()
    uniforms.uTravel.value = build.travelTexture(data)
    invalidate()
  }

  // ---- dragging turns the block; let go and it slows down, then drifts back to where the page wants it ----
  const drag = { held: false, x: 0, moved: 0, turn: 0, speed: 0 }
  const pointer = { x: 9, y: 9, push: 0, near: false }
  let heads: Point[] = []
  let front = 0 // which way the upright sheet with the word and the plot faces
  let inTitle = false

  /** Where the line of sight through the pointer meets that sheet, in its own coordinates. */
  const onSheet = (): Point => {
    const [nx, nz] = [Math.sin(front), Math.cos(front)]
    const { x, y, z } = camera.position
    const ray = point.set(pointer.x, pointer.y, 0.5).unproject(camera).sub(camera.position)
    const far = -(x * nx + z * nz) / (ray.x * nx + ray.z * nz)
    return [(x + ray.x * far) * nz - (z + ray.z * far) * nx, y + ray.y * far]
  }
  /** The place under the pointer. The mountains are tall, so it walks along the line of sight until it meets one. */
  const onLand = (): Point | undefined => {
    const ray = point.set(pointer.x, pointer.y, 0.5).unproject(camera).sub(camera.position)
    if (ray.y >= 0) return
    const { x, y, z } = camera.position
    const find = finder(block)
    const tallest = 0.24
    for (let k = 0; k <= 60; k++) {
      const high = tallest * (1 - k / 60)
      const far = (high - y) / ray.y
      const at: Point = [x + ray.x * far, z + ray.z * far]
      if (Math.abs(at[0]) > block.width / 2 || Math.abs(at[1]) > block.length / 2) continue
      const [lat, lon] = find(...at)
      if (Math.max(heightAt(relief, lat, lon), 0) * KM * build.TALLER >= high) return [lat, lon]
    }
  }
  const overWord = () => {
    if (!inTitle || still || !pointer.near) return false
    const [x, y] = onSheet()
    return Math.abs(x) < 2.45 && Math.abs(y) < 0.55
  }
  const follow = (e: PointerEvent) => {
    const box = element.getBoundingClientRect()
    pointer.x = ((e.clientX - box.left) / box.width) * 2 - 1
    pointer.y = 1 - ((e.clientY - box.top) / box.height) * 2
    pointer.near = true
  }
  const down = (e: PointerEvent) => {
    Object.assign(drag, { held: true, x: e.clientX, moved: 0 })
    element.setPointerCapture(e.pointerId)
    element.style.cursor = 'grabbing'
    follow(e)
  }
  const move = (e: PointerEvent) => {
    follow(e)
    if (drag.held) {
      drag.speed = -(e.clientX - drag.x) * 0.0055
      drag.moved += Math.abs(e.clientX - drag.x)
      drag.turn += drag.speed
      drag.x = e.clientX
    }
    invalidate()
  }
  const up = (e: PointerEvent) => {
    if (drag.held && drag.moved < 6 && e.type === 'pointerup') {
      const { onPick, onPlace } = latest.current
      const land = onPlace && onLand()
      if (land) onPlace(...land)
      if (onPick) {
        const box = element.getBoundingClientRect()
        const [x, y] = [e.clientX - box.left, e.clientY - box.top]
        const far = heads.map((h) => Math.hypot(h[0] - x, h[1] - y))
        const nearest = far.indexOf(Math.min(...far))
        if (far[nearest] < 26) onPick(nearest)
      } else if (overWord()) shake()
    }
    drag.held = false
    element.style.cursor = 'grab'
    if (e.pointerType !== 'mouse') pointer.near = false
    invalidate()
  }
  const leave = () => {
    pointer.near = false
    invalidate()
  }
  element.addEventListener('pointerdown', down)
  element.addEventListener('pointermove', move)
  element.addEventListener('pointerup', up)
  element.addEventListener('pointercancel', up)
  element.addEventListener('pointerleave', leave)
  element.addEventListener('webglcontextrestored', () => {
    behind.forget()
    invalidate()
  })
  window.addEventListener('scroll', invalidate, { passive: true })

  const resized = new ResizeObserver(measure)
  resized.observe(host)
  // nothing is drawn for a scene that was scrolled away
  const watch = new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting
    invalidate()
  })
  watch.observe(host)

  // ---- one frame ----
  let began = Date.parse(`${quake.time}Z`)
  const put = placer(block)
  const place = new THREE.Vector3()
  const outline = outlineOf(block, data.travel.depths.at(-1)! * KM)
  let meter: ((report: string, finished: number) => void) | undefined
  let glow: ReturnType<typeof createGlow> | undefined
  let glowing = 0
  const jolted = createSway()
  const behind = createBehind(renderer.getContext() as WebGL2RenderingContext)

  function draw(now: number) {
    frame = 0
    if (!parts || gone) return
    const sinceLast = (now - before) / 1000
    before = now
    const delta = Math.min(Math.max(sinceLast, 0), 0.05)
    const finished = behind.look(now)
    const { uniforms, poles, spark, ring, dust, fading } = parts
    const { shoot, onFrame, onReady, onPick, divide, beside, guess, later } = latest.current
    const { shot, moving, covered } = shoot(delta)
    if (covered && ready) return void (hurried = false)
    const { seconds, title, cloud } = shot

    inTitle = !!word && title > 0.98
    if (inTitle) {
      if (run.gathered < 1) run.gathered = Math.min(run.gathered + delta / GATHER, 1)
      else if (run.seconds < run.end) run.seconds = Math.min(run.seconds + delta, run.end)
    } else if (word) {
      // left in the middle of it: the word waits quietly, it doesn't carry on from there
      run.gathered = 1
      if (title < 0.02) run.seconds = run.end
    }
    const shaking = inTitle && (run.gathered < 1 || run.seconds < run.end)

    if (!drag.held) {
      drag.turn += drag.speed
      drag.speed *= Math.exp(-delta * 4)
      if (Math.abs(drag.speed) < 0.0002) drag.turn = damp(drag.turn, 0, still ? 1000 : 1.2, delta)
    }

    // the word and the plot are as wide as the screen allows, so a phone looks at them from further away
    const facing = Math.max(title, cloud)
    const narrow = Math.max(1, 1.25 / (size.width / size.height))
    const tall = size.width < size.height * 1.1 // the text is under the scene, not beside it
    const low = size.height < 480 ? cloud : 0 // a phone on its side: the plot stays under the menu
    const aim =
      shot.height + 0.15 * low + (tall && shot.aside ? -0.55 * (1 - title) - 0.85 * cloud : 0)
    let away =
      shot.away * (1.22 - 0.22 * facing) * narrow ** (0.35 + 0.65 * facing) * (1 + 0.2 * low)
    let aside = tall ? 0 : shot.aside * size.width
    if (!tall && beside && title < 1) {
      const view = { ...size, turn: shot.turn, tilt: shot.tilt, aim, from: beside.current }
      const room = makeRoom(outline, cloud, away, aside, view)
      away += (room.away - away) * (1 - title)
      aside += (room.aside - aside) * (1 - title)
    }
    const turn = shot.turn + drag.turn
    const near = Math.cos(shot.tilt) * away
    camera.position.set(
      Math.sin(turn) * near,
      Math.sin(shot.tilt) * away + aim,
      Math.cos(turn) * near,
    )
    camera.lookAt(0, aim, 0)
    const pushed = jolted(seconds, still || facing > 0.02 ? undefined : latest.current.jolt, delta)
    camera.translateX(pushed.x)
    camera.translateY(pushed.y)
    camera.setViewOffset(size.width, size.height, -aside, 0, size.width, size.height)
    camera.updateMatrixWorld()

    const ground = shot.ground * (1 - title) ** 2.2 * (1 - cloud) ** 2.2
    front = turn - drag.turn * 0.3 // the flat things lean a little when dragged
    uniforms.uSeconds.value = seconds
    uniforms.uTitle.value = title * run.gathered
    uniforms.uCloud.value = cloud
    uniforms.uRegion.value = shot.region
    uniforms.uBetter.value = shot.better
    uniforms.uBeams.value = shot.beams
    uniforms.uBars.value = shot.bars
    uniforms.uDivide.value = (divide?.current ?? 0.5) * 2 - 1
    uniforms.uShown.value = ground
    for (const [object, share] of fading) object.visible = uniforms[share].value > 0.004
    uniforms.uRun.value.x = Math.max(run.seconds, 0)
    uniforms.uTime.value += delta
    const pictured = !!uniforms.uShape.value
    uniforms.uPictures.value = pictured
      ? Math.min(1, uniforms.uPictures.value + (still ? 1 : delta * 1.6))
      : 0
    const hours = seconds / 3600 + (later?.(shot) ?? 0)
    uniforms.uSun.value.set(...sunAt(began + hours * 3_600_000, block.lat, block.lon))
    uniforms.uFacing.value.makeRotationY(front)
    spark.scale.setScalar(
      title > 0.5 || cloud > 0.5
        ? 0
        : (1 - 2 * title) * (1 - 2 * cloud) * (0.3 + 0.9 * Math.exp(-seconds * 0.5)),
    )
    const guessed = ground > 0.5 && guess?.(seconds)
    ring.visible = !!guessed
    if (guessed) {
      place.set(...put(guessed[0], guessed[1], guessed[2]))
      const jump = ring.scale.x === 0.34 ? 6 : 1000
      ring.position.lerp(place, 1 - Math.exp(-jump * delta))
      ring.scale.setScalar(0.34)
      ring.renderOrder = guessed[2] > 35 ? UNDER : 1 // a shallow answer shows through the ground
    }

    // the pointer pushes the letters and the plotted dots aside
    const wanted = pointer.near && !still && facing > 0.6 ? 1 : 0
    pointer.push = damp(pointer.push, wanted, 5, delta)
    if (Math.abs(pointer.push - wanted) < 0.004) pointer.push = wanted
    uniforms.uPush.value = pointer.push
    if (wanted) uniforms.uPointer.value.set(...onSheet())
    if (word && !drag.held) element.style.cursor = overWord() ? 'pointer' : 'grab'

    const felt = poles.getAttribute('felt') as THREE.BufferAttribute
    const sway = poles.getAttribute('sway') as THREE.BufferAttribute
    quake.stations.forEach((s, i) => {
      felt.setX(2 * i + 1, smoothstep(seconds - quake.t0 - s.P, 0, 0.8))
      sway.setX(2 * i + 1, signalAt(data, i, seconds))
    })
    felt.needsUpdate = sway.needsUpdate = true

    if (blurred) sharpen()
    // more or fewer points come and go a few at a time, so nobody sees it happen
    const most = levels[level][0]
    points += Math.min(Math.max(most - points, -900), 300)
    dust.geometry.setDrawRange(0, points)
    const sparse = small ? smoothstep(points, 32_000, 6_000) : 0
    uniforms.uSize.value =
      renderer.getPixelRatio() * (size.height / 640) * (small ? 1.25 + 0.4 * sparse : 1)
    uniforms.uInk.value = small ? 1.35 + 0.5 * sparse : 1

    renderer.render(scene, camera)

    // only in the dark, and only on a computer that has shown it has time for it
    const shine = levels[level][2] ? 1 : 0
    glowing =
      shine > glowing ? Math.min(glowing + delta * 1.2, 1) : Math.max(glowing - delta * 3, 0)
    const strength = glowing * ground * (1 - smoothstep(uniforms.uSun.value.y, -0.12, 0.02))
    if (strength > 0.01) (glow ??= createGlow(renderer)).add(strength * 1.1)
    behind.mark(now)

    const pixels = (): Point => {
      point.project(camera)
      return [((point.x + 1) / 2) * size.width, ((1 - point.y) / 2) * size.height]
    }
    if (onPick) {
      const feet = poles.getAttribute('position')
      heads = quake.stations.map((_, i) => {
        point.set(feet.getX(2 * i), feet.getY(2 * i) + 0.24, feet.getZ(2 * i))
        return pixels()
      })
    }
    onFrame?.(shot, {
      ...size,
      onGround(lat, lon) {
        point.set(...put(lat, lon))
        return pixels()
      },
      onTop(lat, lon) {
        point.set(...build.standing(block, relief, lat, lon))
        return pixels()
      },
      onSheet(x: number, y: number) {
        point.set(x * Math.cos(front), y, -x * Math.sin(front))
        return pixels()
      },
    })
    if (!ready) {
      ready = true
      element.style.visibility = ''
      onReady?.()
      decorate()
    }

    if (hurried) {
      const next = pace(sinceLast > 0.1 ? sinceLast : Math.min(Math.max(sinceLast, finished), 0.1))
      if (next !== level) {
        blurred = levels[next][1] !== levels[level][1]
        level = next
        invalidate()
      }
    }
    meter?.(
      `${points} points, ${renderer.getPixelRatio()}×, level ${level}, ${size.width}×${size.height}`,
      finished,
    )

    hurried =
      moving ||
      shaking ||
      pushed.moving ||
      glowing !== shine ||
      drag.held ||
      (pictured && uniforms.uPictures.value < 1) ||
      pointer.push !== wanted ||
      Math.abs(drag.speed) > 0.0002 ||
      Math.abs(drag.turn) > 0.001 ||
      (!!guessed && ring.position.distanceTo(place) > 0.002)
    if (hurried) invalidate()
    else if (points !== most) invalidate()
    else if (pictured && !still && seen && ground > 0.01 && !resting)
      resting = window.setTimeout(() => {
        resting = 0
        invalidate()
      }, REST)
  }

  // ---- what comes after the first frame, so it never holds the scene back ----
  function decorate() {
    if (relief) {
      const loader = new THREE.TextureLoader()
      const from = (name: string) =>
        `${import.meta.env.BASE_URL}data/${relief.region}_${name}_${small ? 'small' : 'big'}.webp`
      Promise.all(pictures.map((name) => loader.loadAsync(from(name))))
        .then((loaded) => {
          if (gone || !parts) return loaded.forEach((t) => t.dispose())
          for (const t of loaded) {
            t.anisotropy = small ? 2 : 4
            renderer.initTexture(t)
          }
          const { uShape, uColour, uLights } = parts.uniforms
          ;[uShape.value, uColour.value, uLights.value] = loaded
          invalidate()
        })
        .catch(() => {}) // the ground stays plain
    }
    if (tests)
      for (const region of ['romania', 'alaska'])
        once(`test_${region}.bin`, (a) => a.arrayBuffer())
          .then((bytes) => {
            if (gone || !parts) return
            build.plot(parts.dust.geometry, region, new Uint8Array(bytes))
            invalidate()
          })
          .catch(() => {}) // the numbers are in the text too
    if (/[?&]fps\b/.test(window.location.search))
      import('./meter').then(({ createMeter }) => {
        if (!gone) meter = createMeter(host, renderer)
      })
  }

  const switchOff = () => {
    if (!parts) return
    const switched = parts.poles.getAttribute('off') as THREE.BufferAttribute
    for (let i = 0; i < switched.count; i++) switched.setX(i, i >> 1 === latest.current.off ? 1 : 0)
    switched.needsUpdate = true
    invalidate()
  }

  // ---- built in pieces, with the shaders compiled in the background, so the page never freezes ----
  const start = async () => {
    await pause()
    if (gone) return
    const built = await buildParts(latest.current)
    if (gone) return discard(built)
    const { dust, solid, spark, ring } = built
    for (const o of [dust, ...solid, spark, ring]) o.frustumCulled = false
    scene.add(dust, spark, ring, ...solid)
    // deep things first, then the ground over them; the dust needs the depth of the ground
    spark.renderOrder = UNDER
    solid[0].renderOrder = UNDER + 1
    dust.renderOrder = UNDER + 2
    measure()
    await renderer.compileAsync(scene, camera)
    if (gone) return discard(built)
    parts = built
    inTitle = !!word && latest.current.shoot(0).shot.title > 0.98
    if (inTitle && !still) {
      run.gathered = 0
      play(0, HOLD)
    }
    switchOff()
    invalidate()
  }

  const discard = ({ uniforms, dust, solid, spark, ring }: NonNullable<typeof parts>) => {
    for (const o of [dust, ...solid, spark, ring]) {
      const { geometry, material } = o as THREE.Mesh
      geometry.dispose()
      const m = material as THREE.SpriteMaterial
      m.map?.dispose()
      m.dispose()
    }
    for (const u of Object.values(uniforms)) if (u.value instanceof THREE.Texture) u.value.dispose()
  }

  const controls = latest.current.controls
  if (controls) controls.current = { wake: invalidate, shake, move: replace }

  return {
    start,
    switchOff,
    dispose() {
      gone = true
      cancelAnimationFrame(frame)
      clearTimeout(resting)
      resized.disconnect()
      watch.disconnect()
      window.removeEventListener('scroll', invalidate)
      if (controls) controls.current = {}
      if (parts) discard(parts)
      glow?.dispose()
      rock.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      host.replaceChildren()
    },
  }
}
