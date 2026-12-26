import { expect, test } from 'vitest'
import { replays } from '~/data/replays'
import { beats, storyAt } from '~/story/beats'
import { makeRoom, outlineOf, sides } from './room'

const outline = outlineOf(replays[0].block, 1.6)
const screens = [
  [1024, 768],
  [1280, 720],
  [1440, 900],
  [1920, 1080],
  [2560, 1080],
]

test.each(screens)('on a %i by %i screen nothing comes under the text', (width, height) => {
  const from = 48 + Math.min(384, 0.32 * width) + 28
  for (let p = 1; p <= beats.length - 1; p += 0.05) {
    const shot = storyAt(p)
    const flat = shot.cloud === 1
    if (shot.cloud && !flat) continue // between the two the text is gone
    const view = { width, height, turn: shot.turn, tilt: shot.tilt, aim: shot.height, from }
    const { away, aside } = makeRoom(outline, shot.cloud, shot.away, shot.aside * width, view)
    const edges = sides(flat ? outline.plot : outline.block, away, view)
    expect(edges.left + aside).toBeGreaterThan(from - 1)
    expect(edges.right + aside).toBeLessThan(width * 1.09)
    // it only steps back as far as it has to, so it still fills the free part of the screen
    if (away > shot.away * 1.001) expect(edges.right + aside).toBeGreaterThan(width)
  }
})
