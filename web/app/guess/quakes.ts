import { once } from '~/data/quake'

/** One of the ten quakes, written by scripts/export_play.py. */
export type Guessed = {
  region: 'romania' | 'alaska'
  time: string
  depth: number
  magnitude: number
  /** What the model said after five seconds. */
  model: number
  /** The closest first; km from the first one. The largest shaking, cm/s²: in the first seconds, and in the rest. */
  stations: { km: number; early: number; late: number }[]
}

export type Set = {
  /** Values per second in the first seconds, and in the rest. */
  fine: number
  coarse: number
  before: number
  at: number
  quakes: Guessed[]
}

/** The signal of one station in cm/s², with the second of every value. */
export type Line = { seconds: Float32Array; values: Float32Array }

export const LAST = 30 // seconds after the first detection, where the recordings end

export async function loadGuesses() {
  const [set, bytes] = await Promise.all([
    once('guess.json', (a) => a.json() as Promise<Set>),
    once('guess.bin', (a) => a.arrayBuffer()),
  ])
  return { set, lines: linesOf(set, new Int16Array(bytes)) }
}

/** Cuts the file into quakes and stations. */
export function linesOf(set: Set, all: Int16Array): Line[][] {
  const early = (set.before + set.at) * set.fine
  const late = (LAST - set.at) * set.coarse
  let from = 0
  return set.quakes.map((q) =>
    q.stations.map((s) => {
      const seconds = new Float32Array(early + late)
      const values = new Float32Array(early + late)
      for (let i = 0; i < early + late; i++) {
        const first = i < early
        seconds[i] = first ? i / set.fine - set.before : set.at + (i - early) / set.coarse
        values[i] = (all[from + i] / 32767) * (first ? s.early : s.late)
      }
      from += early + late
      return { seconds, values }
    }),
  )
}

/** In a new order every time, so a second try isn't the same list. */
export function shuffled(count: number, random = Math.random) {
  const order = Array.from({ length: count }, (_, i) => i)
  for (let i = count - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }
  return order
}

export const miss = (quake: Guessed, said: number) =>
  Math.round(Math.abs(said - quake.magnitude) * 10) / 10

export function score(quakes: Guessed[], said: number[]) {
  const you = said.map((m, i) => miss(quakes[i], m))
  const model = said.map((_, i) => miss(quakes[i], quakes[i].model))
  const mean = (all: number[]) => all.reduce((a, b) => a + b, 0) / Math.max(all.length, 1)
  return {
    you: mean(you),
    model: mean(model),
    closer: you.filter((m, i) => m < model[i]).length,
    level: you.filter((m, i) => m === model[i]).length,
  }
}
