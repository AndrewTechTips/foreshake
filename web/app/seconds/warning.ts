import { apart } from '~/data/answer'
import type { Quake, QuakeData, Station, Travel } from '~/data/quake'
import { arrival } from '~/scene/place'

// how scripts/export_play.py laid out depths.bin, in km
const steps = (from: number, to: number, step: number) =>
  Array.from({ length: (to - from) / step + 1 }, (_, i) => from + i * step)
export const SHALLOWEST = 60
export const DEEPEST = 200
const sources = steps(SHALLOWEST, DEEPEST, 10)
const depths = steps(0, 230, 10)
const distances = steps(0, 450, 15)
const RATIO = 1.75 // the strong wave takes this much longer, like everywhere else on the site

const CONFIRM = 0.5 // seconds until a detection can be used, as in the replays

export type Place = { lat: number; lon: number }
export type Source = Place & { depth: number; time: string }

/** When the first wave gets everywhere from a quake at any depth, mixed from the two nearest ones in the file. */
export function travelFrom(table: Uint16Array, depth: number): Travel {
  const at = Math.min(Math.max((depth - sources[0]) / 10, 0), sources.length - 1.001)
  const above = Math.floor(at)
  const share = at - above
  const sheet = depths.length * distances.length
  const P = depths.map((_, i) =>
    distances.map((_, j) => {
      const k = i * distances.length + j
      const [a, b] = [table[above * sheet + k], table[(above + 1) * sheet + k]]
      return (a + (b - a) * share) / 100
    }),
  )
  return { depths, distances, ps_ratio: RATIO, P }
}

const first = (travel: Travel, source: Place, place: Place) =>
  arrival(travel, 0, apart(source, place))

/** The second at which the first station and two of its four neighbours have all felt the quake. */
export function confirmedAt(stations: Place[], travel: Travel, source: Place) {
  const felt = stations.map((s) => first(travel, source, s))
  const start = felt.indexOf(Math.min(...felt))
  const neighbours = stations
    .map((s, i) => ({ i, km: apart(stations[start], s) }))
    .filter(({ i }) => i !== start)
    .sort((a, b) => a.km - b.km)
    .slice(0, 4)
    .map(({ i }) => felt[i])
    .sort((a, b) => a - b)
  return { felt: felt[start], confirmed: neighbours[1] + CONFIRM }
}

export type Warning = {
  /** All in seconds after the quake. */
  felt: number
  confirmed: number
  P: number
  S: number
  /** From the confirmation to the strong wave. Negative where the wave gets there first. */
  left: number
}

export function warningFor(
  stations: Place[],
  travel: Travel,
  source: Place,
  place: Place,
): Warning {
  const { felt, confirmed } = confirmedAt(stations, travel, source)
  const P = first(travel, source, place)
  return { felt, confirmed, P, S: P * RATIO, left: P * RATIO - confirmed }
}

/** The same stations over another quake, in the shape the scene draws. Nothing was recorded, so the signals are flat. */
export function imagined(real: Quake, travel: Travel, source: Source): QuakeData {
  const stations: Station[] = real.stations.map((s) => {
    const P = first(travel, source, s)
    return { ...s, P, S: P * RATIO, detected: P, measured: null }
  })
  const quake = { ...real, ...source, stations, t0: 0, second_zero: 0 }
  return { quake, travel, signals: new Int16Array(stations.length * 2) }
}
