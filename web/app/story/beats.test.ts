import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import type { Quake } from '~/data/quake'
import { HIGHEST, LOWEST } from '~/scene/shot'
import { beats, momentAt, storyAt } from './beats'

const quake: Quake = JSON.parse(readFileSync('public/data/vrancea_2026.json', 'utf8'))
const cityAt = (name: string) => quake.t0 + quake.cities.find((c) => c.name === name)!.S
const five = quake.times.indexOf(5)
const said = (text: string) => beats.find((b) => b.title.startsWith(text))!

test('the seconds in the story are the ones in the data', () => {
  const at = beats.map((b) => b.shot.seconds)
  expect(at[2]).toBeCloseTo(quake.t0, 0)
  expect(at[3]).toBeCloseTo(quake.t0 + quake.confirmed, 1)
  expect(at[4]).toBeCloseTo(quake.t0 + 5, 0)
  expect(at[5]).toBeCloseTo(cityAt('Focșani'), 0)
  expect(at[6]).toBeCloseTo(cityAt('București'), 0)
  expect(Math.round(cityAt('București') - quake.t0 - quake.confirmed)).toBe(27)
})

test('the seismogram stops on the same seconds as the screens, and never goes back', () => {
  beats.forEach((b, i) => expect(momentAt(i)).toBeCloseTo(b.shot.seconds, 6))
  for (let p = -1; p < beats.length + 2; p += 0.05)
    expect(momentAt(p + 0.05)).toBeGreaterThanOrEqual(momentAt(p))
})

test('the magnitude in the story is the predicted one', () => {
  expect(quake.mag_pred[five].toFixed(1)).toBe('5.5')
  expect(quake.mag_sigma[five].toFixed(1)).toBe('0.2')
  expect(quake.magnitude).toBe(5.3)
})

test('typical and largest miss, as written under the columns', () => {
  const off = quake.stations
    .map((s, i) => s.measured && Math.abs(quake.shaking[five][i] - Math.log10(s.measured)))
    .filter((v): v is number => v !== null)
  const typical = 10 ** (off.reduce((a, b) => a + b) / off.length)
  expect(typical.toFixed(0)).toBe('2')
  expect(Math.round(10 ** Math.max(...off))).toBe(6)
})

test.each([
  ['romania', '824 quakes', '3.2'],
  ['romania', 'The same places', '1.9'],
  ['alaska', 'Then Alaska', '2.2'],
])('the plot of %s says how far off the answers are: %s', (region, title, factor) => {
  const places = readFileSync(`public/data/test_${region}.bin`)
  const answer = title.startsWith('824') ? 1 : 2
  let sum = 0
  for (let i = 0; i < places.length; i += 3) sum += Math.abs(places[i + answer] - places[i])
  const error = ((sum / (places.length / 3)) * (HIGHEST - LOWEST)) / 255
  expect((10 ** error).toFixed(1)).toBe(factor)
  expect(said(title).text).toContain(`${factor}`)
})

test('scrolling only moves time forward, and stops on every screen', () => {
  let last = -1
  for (let p = 0; p <= beats.length - 1; p += 0.01) {
    const { seconds } = storyAt(p)
    expect(seconds).toBeGreaterThanOrEqual(last)
    last = seconds
  }
  beats.forEach((b, i) => expect(storyAt(i).seconds).toBeCloseTo(b.shot.seconds))
})
