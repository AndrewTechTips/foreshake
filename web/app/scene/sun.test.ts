import { expect, test } from 'vitest'
import { sunAt } from './sun'

const high = (time: string, lat: number, lon: number) =>
  (Math.asin(sunAt(Date.parse(time), lat, lon)[1]) * 180) / Math.PI

test('the sun is up and down when it should be', () => {
  // noon in Greenwich at an equinox and at the June solstice
  expect(high('2026-03-20T12:07:00Z', 0, 0)).toBeGreaterThan(89)
  expect(high('2026-06-21T12:02:00Z', 51.4779, 0)).toBeCloseTo(90 - 51.4779 + 23.44, 1)
  // the front page quake was at night, the one of 2024 in the afternoon
  expect(high('2026-11-18T00:48:55Z', 45.7, 26.5)).toBeLessThan(-40)
  expect(high('2024-09-16T14:40:22Z', 45.5, 26.3)).toBeGreaterThan(15)
})

test('it comes up in the east', () => {
  const [east, up, south] = sunAt(Date.parse('2026-11-18T05:25:00Z'), 45.7, 26.5)
  expect(Math.abs(up)).toBeLessThan(0.02)
  expect(east).toBeGreaterThan(0.8)
  expect(south).toBeGreaterThan(0)
})
