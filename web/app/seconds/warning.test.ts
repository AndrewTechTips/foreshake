import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import type { Quake } from '~/data/quake'
import { travelFrom, warningFor } from './warning'

const bytes = readFileSync('public/data/depths.bin')
const table = new Uint16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2)
const real: Quake = JSON.parse(readFileSync('public/data/vrancea_2026.json', 'utf8'))
const at = (name: string, depth = real.depth) =>
  warningFor(
    real.stations,
    travelFrom(table, depth),
    real,
    real.cities.find((c) => c.name === name)!,
  )

test('for the November quake it says what the replay says', () => {
  for (const city of real.cities) {
    const { P, S } = at(city.name)
    expect(P).toBeCloseTo(real.t0 + city.P, 0)
    expect(Math.abs(S - real.t0 - city.S)).toBeLessThan(0.5)
  }
  // the first station really felt it a little earlier than the Earth model says
  const { confirmed, left } = at('București')
  expect(Math.abs(confirmed - real.t0 - real.confirmed)).toBeLessThan(0.7)
  expect(Math.abs(left - 27)).toBeLessThan(1)
})

test('a place further away has more time', () => {
  expect(at('Constanța').left).toBeGreaterThan(at('București').left)
  expect(at('București').left).toBeGreaterThan(at('Focșani').left)
})

test('between two depths of the file the times change evenly', () => {
  const [a, b, c] = [100, 105, 110].map((depth) => at('București', depth).S)
  expect(b).toBeCloseTo((a + c) / 2, 3)
  expect(travelFrom(table, 200).P[0].every(Number.isFinite)).toBe(true)
})
