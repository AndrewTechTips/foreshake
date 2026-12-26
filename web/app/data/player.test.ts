import { expect, test } from 'vitest'
import { seek, tick, toggle, type Player } from './player'

const player = (over: Partial<Player> = {}): Player => ({
  seconds: 0,
  playing: true,
  speed: 1,
  end: 60,
  ...over,
})

test('runs at the chosen speed and stops at the end', () => {
  const p = player({ speed: 4 })
  tick(p, 10)
  expect(p.seconds).toBe(40)
  tick(p, 10)
  expect(p).toMatchObject({ seconds: 60, playing: false })
})

test('a stopped clock does not move', () => {
  const p = player({ playing: false, seconds: 12 })
  tick(p, 1)
  expect(p.seconds).toBe(12)
})

test('playing again from the end starts over', () => {
  const p = player({ playing: false, seconds: 60 })
  toggle(p)
  expect(p).toMatchObject({ seconds: 0, playing: true })
})

test('a jump stays inside the recording', () => {
  const p = player()
  seek(p, -3)
  expect(p.seconds).toBe(0)
  seek(p, 900)
  expect(p.seconds).toBe(60)
})
