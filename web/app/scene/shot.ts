/** Everything the scene needs to know to draw one moment. All plain numbers, so two shots can be mixed. */
export const still = {
  /** Seconds after the quake. */
  seconds: 0,
  turn: 0,
  tilt: 0.3,
  away: 8,
  height: -0.3,
  /** How far the block moves aside on a wide screen, as a share of its width. */
  aside: 0,
  /** 1: the particles spell the word. */
  title: 0,
  /** 1: the ground is there. */
  ground: 1,
  /** 1: the particles are the plot of a final test; region goes from Romania to Alaska, better from the classical method to the model. */
  cloud: 0,
  region: 0,
  better: 0,
  /** The arcs between stations. */
  beams: 0,
  /** Columns with the predicted and the measured shaking. */
  bars: 0,
}

export type Shot = typeof still

export function mix(from: Shot, to: Shot, share: number) {
  const out = { ...from }
  for (const k in out) out[k as keyof Shot] += (to[k as keyof Shot] - from[k as keyof Shot]) * share
  return out
}

/** The plotted range of the final tests, log10 cm/s². The same as in scripts/export_notes.py. */
export const LOWEST = -3.3
export const HIGHEST = 3
export const PLOT = 4.7 // scene units
