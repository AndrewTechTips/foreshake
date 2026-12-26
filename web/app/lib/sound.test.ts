import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { replays } from '~/data/replays'
import { speedUp } from './sound'

test('a slow wave stays the same wave, only with more values', () => {
  const slow = Int16Array.from({ length: 200 }, (_, i) => 20_000 * Math.sin(i / 3))
  const fast = speedUp(slow, 16)
  expect(fast).toHaveLength(3200)
  for (let i = 400; i < 2800; i += 7)
    expect(fast[i]).toBeCloseTo((20_000 / 32768) * Math.sin(i / 16 / 3), 2)
})

test('every replay has a minute of one of its own stations to listen to', () => {
  for (const { file, sound } of replays) {
    const { stations } = JSON.parse(readFileSync(`public/data/${file}.json`, 'utf8'))
    expect(stations.map((s: { name: string }) => s.name)).toContain(sound)
    expect(readFileSync(`public/data/${file}_sound.bin`).length).toBe(62 * 50 * 2)
  }
})
