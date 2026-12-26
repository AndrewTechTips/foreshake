import { once } from '~/data/quake'

/** One region of quakes.json, written by scripts/export_notes.py. */
export type Region = {
  quakes: number
  /** Without the few that would make the map much larger. */
  drawn: number
  deep: number
  /** Width over height of the map. */
  shape: number
  /** South, north, west, east. */
  bounds: [number, number, number, number]
}
export type Regions = Record<string, Region>

export const DEEP = 60 // km; about as far down as most of the quakes it learned from
export const DEEPEST = 250

export async function loadSeismicity() {
  const [regions, bytes] = await Promise.all([
    once('quakes.json', (a) => a.json() as Promise<Regions>),
    once('quakes.bin', (a) => a.arrayBuffer()),
  ])
  return { regions, dots: dotsOf(regions, new Uint8Array(bytes)) }
}

/** The part of the file that belongs to each region: four bytes for a quake (across, down, km deep, magnitude × 10). */
export function dotsOf(regions: Regions, all: Uint8Array) {
  let from = 0
  return Object.fromEntries(
    Object.entries(regions).map(([name, { drawn }]) => {
      const part = all.subarray(from, (from += drawn * 4))
      return [name, part]
    }),
  )
}
