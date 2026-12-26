import { expect, test } from 'vitest'
import { createPace } from './pace'

const play = (frame: (level: number) => number, count = 600, start = 0) => {
  const pace = createPace(4, start)
  let level = start
  for (let i = 0; i < count; i++) level = pace(frame(level))
  return level
}

test('a fast device draws everything', () => expect(play(() => 1 / 60)).toBe(0))

test('a slow device draws less, only until it keeps up', () =>
  expect(play((level) => [0.04, 0.028, 0.016, 0.01][level])).toBe(2))

test('a browser capped at 30 frames keeps the full picture', () =>
  expect(play(() => 1 / 30)).toBe(0))

test('idle gaps are not slow frames', () => expect(play(() => 0.8)).toBe(0))

test('a phone that keeps up gets everything, one level at a time', () =>
  expect(play(() => 1 / 60, 600, 2)).toBe(0))

test('a phone that can’t draw more stays where it was', () =>
  expect(play((level) => [0.03, 0.022, 1 / 60, 1 / 60][level], 2000, 2)).toBe(2))
