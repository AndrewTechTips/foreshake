import type { Block } from './place'

/** Keeps the block and the plot clear of the text beside them. */

type View = {
  width: number
  height: number
  turn: number
  tilt: number
  /** The height the camera looks at. */
  aim: number
  /** Where the free part of the screen begins, in pixels. */
  from: number
}

type Corner = [number, number, number]
export type Outline = { block: Corner[]; plot: Corner[] }

const FOCAL = 1 / Math.tan((15 * Math.PI) / 180) // the camera sees 30 degrees from top to bottom
const SPILL = 0.07 // how much of the screen's width may be cut off on the right
const BAND = 0.27 // the text stays this close to the middle of the screen, as a share of its height

/** The corners, in pairs one above the other. The names of the axes need some room around the plot. */
export const outlineOf = ({ width, length }: Block, deep: number): Outline => ({
  block: [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].flatMap(([x, z]): Corner[] => [
    [(x * width) / 2, 0.1, (z * length) / 2],
    [(x * width) / 2, -deep, (z * length) / 2],
  ]),
  plot: [
    [-2.55, -2.3, 0],
    [-2.55, 2.1, 0],
    [2.1, -2.3, 0],
    [2.1, 2.1, 0],
  ],
})

/** The leftmost pixel near the middle of the screen, where the text is, and the rightmost one anywhere. */
export function sides(corners: Corner[], away: number, view: Omit<View, 'from'>) {
  const { width, height, turn, tilt, aim } = view
  const [st, ct, si, ci] = [Math.sin(turn), Math.cos(turn), Math.sin(tilt), Math.cos(tilt)]
  const at = corners.map(([x, h, z]) => {
    const y = h - aim
    const depth = away - (x * st * ci + y * si + z * ct * ci)
    const scale = ((height / 2) * FOCAL) / Math.max(depth, 0.5)
    return [(x * ct - z * st) * scale, (y * ci - (x * st + z * ct) * si) * scale]
  })
  const limit = BAND * height
  let left = Infinity
  // every line between two corners lies inside the outline, so taking them all finds the same edge
  for (let i = 0; i < at.length; i++)
    for (let j = 0; j < i; j++) {
      const [a, b] = at[i][1] < at[j][1] ? [at[i], at[j]] : [at[j], at[i]]
      if (a[1] > limit || b[1] < -limit) continue
      const x = (y: number) =>
        b[1] - a[1] < 1e-6
          ? Math.min(a[0], b[0])
          : a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1])
      left = Math.min(left, x(Math.max(a[1], -limit)), x(Math.min(b[1], limit)))
    }
  const all = at.map((p) => p[0])
  return {
    left: width / 2 + (left === Infinity ? Math.min(...all) : left),
    right: width / 2 + Math.max(...all),
  }
}

/** How far to move the picture to the right, in pixels, and from how far away to look at it. */
export function makeRoom(outline: Outline, cloud: number, away: number, aside: number, view: View) {
  const fit = (corners: Corner[]) => {
    let far = away
    for (let k = 0; k < 6; k++) {
      const { left, right } = sides(corners, far, view)
      const over = right + Math.max(aside, view.from - left) - view.width * (1 + SPILL)
      far *= 1 + Math.max(over, 0) / (right - left)
    }
    const { left } = sides(corners, far, view)
    return { away: far, aside: Math.max(aside, view.from - left) }
  }
  const [ground, plot] = [fit(outline.block), fit(outline.plot)]
  return {
    away: ground.away + (plot.away - ground.away) * cloud,
    aside: ground.aside + (plot.aside - ground.aside) * cloud,
  }
}
