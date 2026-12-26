import type { Quake } from './quake'

/** The model's answer without one station. Null when too few stations are left to detect the quake at all. */
export type Without = {
  /** The first detection, in seconds after the quake. It moves when the first station is the one switched off. */
  t0: number
  confirmed: number | null
  mag_pred: number[]
  mag_sigma: number[]
  loc_pred: number[][]
  /** log10 cm/s², for every moment, the cities. */
  cities: number[][]
}
export type Off = Record<string, Without | null>

export type Answer = {
  /** Seconds since the first detection. */
  after: number
  magnitude: number
  sigma: number
  place: number[]
  /** cm/s² at each city, in the order of quake.cities. */
  cities: number[]
}

/** What the model was saying at a moment counted from the quake: nothing before the first second of signal. */
export function answerAt(
  quake: Quake,
  seconds: number,
  without?: Without | null,
): Answer | undefined {
  if (without === null) return
  const t0 = without?.t0 ?? quake.t0
  const { times } = quake
  if (seconds - t0 < times[0] - 1e-6) return
  const step = times[1] - times[0]
  const i = Math.min(Math.floor((seconds - t0 - times[0]) / step + 1e-6), times.length - 1)
  const source = without ?? quake
  const cities = without ? without.cities[i] : quake.shaking[i].slice(quake.stations.length)
  return {
    after: times[i],
    magnitude: source.mag_pred[i],
    sigma: source.mag_sigma[i],
    place: source.loc_pred[i],
    cities: cities.map((v) => 10 ** v),
  }
}

/** Kilometres between two places on the surface. */
export function apart(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const rad = Math.PI / 180
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2
  return 2 * 6371 * Math.asin(Math.sqrt(h))
}
