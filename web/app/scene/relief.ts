import { once } from '~/data/quake'

/** Heights in km on a regular grid, first row in the north. Written by scripts/land.py. */
export type Relief = {
  columns: number
  rows: number
  north: number
  south: number
  west: number
  east: number
  heights: Float32Array
  region: string
  /** What the pictures of the region cover: north, south, west, east. */
  picture: [number, number, number, number]
}

export async function loadRelief(region: string): Promise<Relief> {
  const [edges, metres] = await Promise.all([
    once(`relief_${region}.json`, (a) => a.json() as Promise<Omit<Relief, 'heights' | 'region'>>),
    once(`relief_${region}.bin`, (a) => a.arrayBuffer()),
  ])
  return { ...edges, region, heights: Float32Array.from(new Int16Array(metres), (m) => m / 1000) }
}

/** Height in km. With no relief for the region the ground is flat, at sea level. */
export function heightAt(relief: Relief | undefined, lat: number, lon: number) {
  if (!relief) return 0
  const { columns, rows, north, south, west, east, heights } = relief
  const x = Math.min(Math.max((lon - west) / (east - west), 0), 1) * (columns - 1)
  const y = Math.min(Math.max((north - lat) / (north - south), 0), 1) * (rows - 1)
  const i = Math.min(Math.floor(x), columns - 2)
  const j = Math.min(Math.floor(y), rows - 2)
  const row = (k: number) =>
    heights[k * columns + i] * (1 - (x - i)) + heights[k * columns + i + 1] * (x - i)
  return row(j) * (1 - (y - j)) + row(j + 1) * (y - j)
}
