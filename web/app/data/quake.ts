export type Station = {
  name: string
  lat: number
  lon: number
  P: number
  S: number
  detected: number | null
  measured: number | null
  peak_at: number
}

export type City = {
  name: string
  lat: number
  lon: number
  distance: number
  P: number
  S: number
  alarm: number | null
  near_station: string | null
  measured_near: number | null
}

/** A replayed quake, written by scripts/export_web.py. P, S, detected and times count from the first detection. */
export type Quake = {
  name: string
  lat: number
  lon: number
  depth: number
  magnitude: number
  t0: number
  confirmed: number
  second_zero: number
  stations: Station[]
  cities: City[]
  times: number[]
  time: string
  mag_pred: number[]
  mag_sigma: number[]
  mag_classical: number[]
  loc_pred: number[][]
  loc_classical: number[][]
  /** log10 cm/s², for every moment: the stations first, then the cities. */
  shaking: number[][]
  shaking_sigma: number[][]
  shaking_classical: number[][]
  signal_scale: number[]
  signal_rate: number
  attention: number[][]
  pair_times: number[]
  attention_pairs: number[][][]
}

/** P wave arrival, in seconds after the quake, for each depth (rows) and distance (columns). */
export type Travel = { depths: number[]; distances: number[]; ps_ratio: number; P: number[][] }

export type QuakeData = { quake: Quake; travel: Travel; signals: Int16Array }

async function get(file: string) {
  const answer = await fetch(`${import.meta.env.BASE_URL}data/${file}`)
  if (!answer.ok) throw new Error(`${file}: ${answer.status}`)
  return answer
}

const kept = new Map<string, Promise<unknown>>()

/** Reads a file the first time it is needed and keeps it, however many parts of the page ask for it. */
export function once<T>(file: string, read: (answer: Response) => Promise<T>) {
  const known = kept.get(file) as Promise<T> | undefined
  if (known) return known
  const reading = get(file).then(read)
  kept.set(file, reading)
  reading.catch(() => kept.delete(file)) // so it can be tried again
  return reading
}

export async function loadQuake(name: string): Promise<QuakeData> {
  const [quake, travel, signals] = await Promise.all([
    once(`${name}.json`, (a) => a.json() as Promise<Quake>),
    once(`${name}_travel.json`, (a) => a.json() as Promise<Travel>),
    once(`${name}.bin`, (a) => a.arrayBuffer()),
  ])
  return { quake, travel, signals: new Int16Array(signals) }
}

/** One station's signal at a moment counted from the quake, between -1 and 1. */
export function signalAt({ quake, signals }: QuakeData, station: number, seconds: number) {
  const length = signals.length / quake.stations.length
  const before = quake.second_zero - quake.t0 // the recording starts this long before the quake
  const at = (seconds + before) * quake.signal_rate
  const i = Math.floor(at)
  if (i < 0 || i >= length - 1) return 0
  const a = signals[station * length + i]
  const b = signals[station * length + i + 1]
  return (a + (b - a) * (at - i)) / 32767
}
