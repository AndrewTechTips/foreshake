import { expect, test } from 'vitest'
import { createSway } from './sway'

const run = (from: number, to: number, step: number, at?: number) => {
  const sway = createSway()
  const all = []
  for (let s = from; step > 0 ? s <= to : s >= to; s += step) all.push(sway(s, at, 1 / 60))
  return all
}

test('the camera moves once, when the wave gets there, and ends where it was', () => {
  const all = run(40, 50, 1 / 60, 44.7)
  expect(all.slice(0, 280).every((s) => !s.moving && s.x === 0)).toBe(true)
  const most = Math.max(...all.map((s) => Math.abs(s.x)))
  expect(most).toBeGreaterThan(0.015)
  expect(most).toBeLessThan(0.08)
  expect(all.at(-1)).toEqual({ x: 0, y: 0, moving: false })
})

test('it still ends when the clock is stopped right there', () => {
  const sway = createSway()
  sway(44, 44.7, 1 / 60)
  expect(sway(44.8, 44.7, 1 / 60).moving).toBe(true)
  let last
  for (let i = 0; i < 200; i++) last = sway(44.8, 44.7, 1 / 60)
  expect(last!.moving).toBe(false)
})

test('not going backwards, not after a jump, and not without a place', () => {
  for (const all of [run(50, 40, -1 / 60, 44.7), run(0, 100, 50, 44.7), run(40, 50, 1 / 60)])
    expect(all.some((s) => s.moving)).toBe(false)
})
