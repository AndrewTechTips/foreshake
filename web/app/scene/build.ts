import * as THREE from 'three'
import { type QuakeData } from '~/data/quake'
import { finder, KM, placer, type Block } from './place'
import { heightAt, type Relief } from './relief'

export const TALLER = 8 // the mountains are drawn this many times taller than they are
export const FASTER = 4 // how much faster than real the recording runs through the title

/** Points spread through the block. Each also has a place in a word, and later one in the plot of the final tests. */
export function particles(count: number, block: Block, depth: number, word?: string) {
  const ground = new Float32Array(count * 3)
  const seed = new Float32Array(count * 2)
  for (let i = 0; i < count; i++) {
    let x = Math.random() - 0.5
    let z = Math.random() - 0.5
    if (i % 5 < 2) {
      // two in five sit on the cut faces, so the block has clear sides
      const side = (Math.random() < 0.5 ? -0.5 : 0.5) * (1 - 0.012 * Math.random())
      if (Math.random() < block.width / (block.width + block.length)) z = side
      else x = side
    }
    ground[3 * i] = x * block.width
    ground[3 * i + 1] = -0.02 - Math.random() ** 1.25 * (depth - 0.02)
    ground[3 * i + 2] = z * block.length
    seed[2 * i] = Math.random()
    seed[2 * i + 1] = Math.random()
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(ground, 3))
  geometry.setAttribute('seed', new THREE.BufferAttribute(seed, 2))
  const at = word ? letters(word, count) : new Float32Array(count * 3)
  geometry.setAttribute('letter', new THREE.BufferAttribute(at, 3))
  for (const region of ['romania', 'alaska'])
    geometry.setAttribute(
      region,
      new THREE.BufferAttribute(new Uint8Array(count * 4), 4, /* as 0 to 1 */ true),
    )
  return geometry
}

/** Gives every particle one station of one quake from a final test. There are more particles than stations. */
export function plot(geometry: THREE.BufferGeometry, region: string, answers: Uint8Array) {
  const at = geometry.getAttribute(region) as THREE.BufferAttribute
  const places = answers.length / 3
  for (let i = 0; i < at.count; i++) {
    const j = 3 * (i % places)
    at.array.set(answers.subarray(j, j + 3), 4 * i)
  }
  at.needsUpdate = true
}

/** Random points inside the drawn letters. The font has to be loaded by now. */
function letters(word: string, count: number) {
  const [w, h, width] = [1100, 260, 4.9]
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const pen = canvas.getContext('2d', { willReadFrequently: true })!
  pen.font = "640 190px 'Geologica Variable', sans-serif"
  pen.textAlign = 'center'
  pen.textBaseline = 'middle'
  pen.fillText(word, w / 2, h / 2)
  const ink = pen.getImageData(0, 0, w, h).data
  const inside: number[] = []
  for (let y = 0; y < h; y += 2)
    for (let x = 0; x < w; x += 2) if (ink[(y * w + x) * 4 + 3] > 128) inside.push(x, y)
  const out = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    const j = 2 * Math.floor((Math.random() * inside.length) / 2)
    out[3 * i] = ((inside[j] + Math.random() * 2 - w / 2) / w) * width
    out[3 * i + 1] = (-(inside[j + 1] + Math.random() * 2 - h / 2) / w) * width
    out[3 * i + 2] = (Math.random() - 0.5) * 0.16
  }
  return out
}

export function surface(block: Block, relief: Relief | undefined, columns: number, rows: number) {
  const geometry = new THREE.PlaneGeometry(block.width, block.length, columns, rows)
  geometry.rotateX(-Math.PI / 2)
  const at = geometry.attributes.position
  const find = finder(block)
  const height = new Float32Array(at.count)
  for (let i = 0; i < at.count; i++) height[i] = heightAt(relief, ...find(at.getX(i), at.getZ(i)))
  geometry.setAttribute('height', new THREE.BufferAttribute(height, 1))
  if (relief) {
    const [north, south, west, east] = relief.picture
    const uv = geometry.attributes.uv
    for (let i = 0; i < at.count; i++) {
      const [lat, lon] = find(at.getX(i), at.getZ(i))
      uv.setXY(i, (lon - west) / (east - west), (lat - south) / (north - south))
    }
  }
  return geometry
}

/** Where a thing standing on the ground starts, in scene coordinates. */
export function standing(block: Block, relief: Relief | undefined, lat: number, lon: number) {
  const [x, , z] = placer(block)(lat, lon)
  return [x, Math.max(heightAt(relief, lat, lon), 0) * KM * TALLER + 0.02, z] as const
}

/** A pole for each station: two points, the second one moves with the recording. */
export function stations({ quake }: QuakeData, block: Block, relief?: Relief) {
  const at: number[] = []
  const top: number[] = []
  for (const s of quake.stations) {
    const foot = standing(block, relief, s.lat, s.lon)
    at.push(...foot, ...foot)
    top.push(0, 1)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(at, 3))
  geometry.setAttribute('top', new THREE.Float32BufferAttribute(top, 1))
  for (const name of ['felt', 'sway', 'off']) {
    const moving = new THREE.BufferAttribute(new Float32Array(top.length), 1)
    geometry.setAttribute(name, moving.setUsage(THREE.DynamicDrawUsage))
  }
  return geometry
}

/** A column for each station, as tall as the shaking: what was predicted `at` this many seconds, and what was measured. */
export function columns(
  { quake }: QuakeData,
  block: Block,
  relief: Relief | undefined,
  at: number,
) {
  const answer = quake.shaking[quake.times.indexOf(at)]
  const box = new THREE.BoxGeometry(2, 1, 2).translate(0, 0.5, 0)
  const corners = box.attributes.position
  const [foot, corner, levels, index]: number[][] = [[], [], [], []]
  quake.stations.forEach((s, i) => {
    if (!s.measured) return
    const first = foot.length / 3
    for (let k = 0; k < corners.count; k++) {
      foot.push(...standing(block, relief, s.lat, s.lon))
      corner.push(corners.getX(k), corners.getY(k), corners.getZ(k))
      levels.push(answer[i], Math.log10(s.measured))
    }
    for (const k of box.index!.array) index.push(first + k)
  })
  box.dispose()
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(foot, 3))
  geometry.setAttribute('corner', new THREE.Float32BufferAttribute(corner, 3))
  geometry.setAttribute('levels', new THREE.Float32BufferAttribute(levels, 2))
  geometry.setIndex(index)
  return geometry
}

/** Arcs between the stations that listened to each other the most, `at` this many seconds. */
export function beams(
  { quake }: QuakeData,
  block: Block,
  relief: Relief | undefined,
  at: number,
  most = 44,
) {
  const listened = quake.attention_pairs[quake.pair_times.indexOf(at)]
  const pairs = listened
    .flatMap((row, i) => row.map((weight, j) => ({ i, j, weight })))
    .filter(({ i, j }) => i !== j)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, most)
  const feet = quake.stations.map((s) => {
    const [x, y, z] = standing(block, relief, s.lat, s.lon)
    return new THREE.Vector3(x, y + (s.P < at ? 0.36 : 0.2), z)
  })
  const [at3, along, strength]: number[][] = [[], [], []]
  const STEPS = 22
  for (const { i, j, weight } of pairs) {
    const [from, to] = [feet[j], feet[i]] // the light runs from the station that is listened to
    const top = from.clone().add(to).multiplyScalar(0.5)
    top.y += 0.12 + from.distanceTo(to) * 0.34
    const curve = new THREE.QuadraticBezierCurve3(from, top, to)
    for (let k = 0; k < STEPS; k++)
      for (const t of [k / STEPS, (k + 1) / STEPS]) {
        at3.push(...curve.getPoint(t))
        along.push(t)
        strength.push(weight / pairs[0].weight)
      }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(at3, 3))
  geometry.setAttribute('along', new THREE.Float32BufferAttribute(along, 1))
  geometry.setAttribute('strength', new THREE.Float32BufferAttribute(strength, 1))
  return geometry
}

const texture = (values: Float32Array, columns: number, rows: number) => {
  const half = Uint16Array.from(values, (v) => THREE.DataUtils.toHalfFloat(v))
  const t = new THREE.DataTexture(half, columns, rows, THREE.RedFormat, THREE.HalfFloatType)
  t.minFilter = t.magFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}

export const travelTexture = ({ travel }: QuakeData) =>
  texture(new Float32Array(travel.P.flat()), travel.distances.length, travel.depths.length)

/** Every station on a row of its own. */
export const signalTexture = ({ quake, signals }: QuakeData) => {
  const rows = quake.stations.length
  return texture(
    Float32Array.from(signals, (v) => v / 32767),
    signals.length / rows,
    rows,
  )
}

function painted(size: number, light: (pen: CanvasRenderingContext2D) => CanvasGradient) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const pen = canvas.getContext('2d')!
  pen.fillStyle = light(pen)
  pen.fillRect(0, 0, size, size)
  return new THREE.CanvasTexture(canvas)
}

const stops = (gradient: CanvasGradient, colours: [number, string][]) => {
  for (const [at, colour] of colours) gradient.addColorStop(at, colour)
  return gradient
}

/** The point where the fault slipped. */
export const glow = () =>
  painted(64, (pen) =>
    stops(pen.createRadialGradient(32, 32, 0, 32, 32, 32), [
      [0, 'rgb(255,238,214)'],
      [0.1, 'rgb(255,170,104)'],
      [0.3, 'rgb(150,62,24)'],
      [0.62, 'rgb(40,15,5)'],
      [1, 'rgb(0,0,0)'],
    ]),
  )

/** Where the model thinks it is: a ring, so the two can be seen on top of each other. */
export const ring = () =>
  painted(96, (pen) =>
    stops(pen.createRadialGradient(48, 48, 0, 48, 48, 48), [
      [0, 'rgb(0,0,0)'],
      [0.62, 'rgb(0,0,0)'],
      [0.7, 'rgb(207,233,242)'],
      [0.78, 'rgb(207,233,242)'],
      [0.88, 'rgb(0,0,0)'],
      [1, 'rgb(0,0,0)'],
    ]),
  )

/** The rock behind everything. It is part of the scene because light can only be added to an opaque picture. */
export const backdrop = () =>
  painted(256, (pen) =>
    stops(pen.createRadialGradient(128, 190, 0, 128, 170, 240), [
      [0, '#35452a'],
      [0.45, '#26351f'],
      [1, '#172011'],
    ]),
  )
