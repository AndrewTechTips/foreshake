import { expect, test } from 'vitest'
import { createBehind } from './behind'

/** A card that needs `busy` milliseconds for a frame, asked for one every 16. */
const card = (busy: number) => {
  let now = 0
  const gl = {
    SIGNALED: 1,
    fenceSync: () => ({ done: now + busy }),
    getSyncParameter: (fence: { done: number }) => (now >= fence.done ? 1 : 0),
    deleteSync: () => {},
    flush: () => {},
  } as unknown as WebGL2RenderingContext
  const behind = createBehind(gl)
  let seconds = 0
  for (let i = 0; i < 40; i++) {
    seconds = behind.look(now)
    behind.mark(now)
    now += 16
  }
  return seconds
}

test('a card that keeps up takes one frame', () => expect(card(5)).toBeCloseTo(0.016))

test('a slow card shows, even if the browser still asks for 60 frames', () =>
  expect(card(50)).toBeCloseTo(0.064))
