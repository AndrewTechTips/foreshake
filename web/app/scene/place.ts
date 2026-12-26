import type { Travel } from '~/data/quake'

/** One unit in the scene is 100 km, at the same scale down as across. Only the mountains are drawn taller. */
export const KM = 0.01

/** The piece of the Earth that gets cut out: its centre, and its sides in scene units. */
export type Block = { lat: number; lon: number; width: number; length: number }

const EARTH = 6370.7 * KM
const radians = Math.PI / 180

/**
 * Latitude and longitude to scene coordinates: east is +x, north is -z, the surface is y = 0.
 * The map is laid flat around the middle of the block (azimuthal equidistant), so distances stay
 * right to a fraction of a percent. Alaska is too wide and too far north for a plain lat-lon grid.
 */
export function placer(block: Block) {
  const [sin0, cos0] = [Math.sin(block.lat * radians), Math.cos(block.lat * radians)]
  return (lat: number, lon: number, depth = 0): [number, number, number] => {
    const [sin, cos] = [Math.sin(lat * radians), Math.cos(lat * radians)]
    const turn = (lon - block.lon) * radians
    const angle = Math.acos(Math.min(sin0 * sin + cos0 * cos * Math.cos(turn), 1))
    const scale = angle > 1e-9 ? (EARTH * angle) / Math.sin(angle) : EARTH
    return [
      scale * cos * Math.sin(turn),
      -depth * KM,
      -scale * (cos0 * sin - sin0 * cos * Math.cos(turn)),
    ]
  }
}

/** The other way around: the latitude and longitude of a point on the block. */
export function finder(block: Block) {
  const [sin0, cos0] = [Math.sin(block.lat * radians), Math.cos(block.lat * radians)]
  return (x: number, z: number): [number, number] => {
    const far = Math.hypot(x, z) || 1e-9
    const [sin, cos] = [Math.sin(far / EARTH), Math.cos(far / EARTH)]
    return [
      Math.asin(cos * sin0 - (z * sin * cos0) / far) / radians,
      block.lon + Math.atan2(x * sin, far * cos0 * cos + z * sin0 * sin) / radians,
    ]
  }
}

/** When the P wave gets to a point, in seconds after the quake. The shader does the same with a texture. */
export function arrival({ depths, distances, P }: Travel, depth: number, distance: number) {
  const cell = (axis: number[], v: number) => {
    const f = Math.min(Math.max((v - axis[0]) / (axis[1] - axis[0]), 0), axis.length - 1.001)
    return [Math.floor(f), f % 1]
  }
  const [i, a] = cell(depths, depth)
  const [j, b] = cell(distances, distance)
  const row = (k: number) => P[k][j] * (1 - b) + P[k][j + 1] * b
  return row(i) * (1 - a) + row(i + 1) * a
}
