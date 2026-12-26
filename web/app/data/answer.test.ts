import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { answerAt, apart, type Off } from './answer'
import type { Quake } from './quake'
import { replays } from './replays'

const read = (file: string) => JSON.parse(readFileSync(`public/data/${file}.json`, 'utf8'))
const quake: Quake = read('vrancea_2026')
const off: Off = read('vrancea_2026_off')

test('nothing is said before the first second of signal', () => {
  expect(answerAt(quake, quake.t0 + 0.9)).toBeUndefined()
  expect(answerAt(quake, quake.t0 + 1)?.after).toBe(1)
})

test('five seconds in, the answer is the one the story tells', () => {
  const answer = answerAt(quake, quake.t0 + 5)!
  expect(answer.after).toBe(5)
  expect(answer.magnitude.toFixed(1)).toBe('5.5')
  expect(answer.cities).toHaveLength(quake.cities.length)
})

test('after the last answer, the last one stays', () => {
  expect(answerAt(quake, 1000)?.after).toBe(quake.times.at(-1))
})

test('without the first station, everything starts later', () => {
  const without = off.PLOR!
  expect(without.t0).toBeGreaterThan(quake.t0)
  expect(without.t0 + without.confirmed!).toBeGreaterThan(quake.t0 + quake.confirmed)
  expect(answerAt(quake, quake.t0 + 1, without)).toBeUndefined()
  expect(answerAt(quake, without.t0 + 1, without)?.after).toBe(1)
})

test.each(replays)('there is an answer without each station: $slug', ({ file }) => {
  const { stations, cities, times }: Quake = read(file)
  const without: Off = read(`${file}_off`)
  expect(Object.keys(without).sort()).toEqual(stations.map((s) => s.name).sort())
  for (const w of Object.values(without)) {
    if (!w) continue
    expect(w.mag_pred).toHaveLength(times.length)
    expect(w.cities[0]).toHaveLength(cities.length)
  }
})

test('too few stations means no answer at all', () => {
  expect(answerAt(quake, 60, null)).toBeUndefined()
})

test('distance on the globe', () => {
  const [bucharest, iasi] = [
    { lat: 44.43, lon: 26.1 },
    { lat: 47.16, lon: 27.58 },
  ]
  expect(apart(bucharest, iasi)).toBeCloseTo(324, -1)
})
