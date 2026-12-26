import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import type { Quake, Travel } from '~/data/quake'
import { replays } from '~/data/replays'
import { arrival, finder, KM, placer } from './place'

const read = (file: string) => JSON.parse(readFileSync(`public/data/${file}.json`, 'utf8'))

test.each(replays)('the drawn wave gets to every city when the data says it does: $slug', (r) => {
  const quake: Quake = read(r.file)
  const travel: Travel = read(`${r.file}_travel`)
  const place = placer(r.block)
  const source = place(quake.lat, quake.lon, quake.depth)
  for (const city of quake.cities) {
    const [x, , z] = place(city.lat, city.lon)
    const P = arrival(travel, 0, Math.hypot(x - source[0], z - source[2]) / KM)
    // the exported times come from a flat grid around the quake, up to 2% too long across Alaska
    const slack = 0.1 + 0.02 * P
    expect(Math.abs(P - (quake.t0 + city.P)), city.name).toBeLessThan(slack)
    expect(Math.abs(P * travel.ps_ratio - (quake.t0 + city.S)), city.name).toBeLessThan(
      slack * travel.ps_ratio,
    )
  }
  expect(arrival(travel, quake.depth, 0)).toBeLessThan(1)
})

test.each(replays)('the stations and the quake are inside the block: $slug', (r) => {
  const quake: Quake = read(r.file)
  const place = placer(r.block)
  for (const p of [quake, ...quake.stations]) {
    const [x, , z] = place(p.lat, p.lon)
    expect(Math.abs(x)).toBeLessThan(r.block.width / 2)
    expect(Math.abs(z)).toBeLessThan(r.block.length / 2)
  }
})

test('a point on the block and its latitude and longitude are the same place', () => {
  const { block } = replays[4]
  const [x, , z] = placer(block)(62.1, -148.3)
  const [lat, lon] = finder(block)(x, z)
  expect(lat).toBeCloseTo(62.1, 6)
  expect(lon).toBeCloseTo(-148.3, 6)
})
