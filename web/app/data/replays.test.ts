import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import type { Quake } from './quake'
import { replays } from './replays'

test.each(replays)('$slug: what the page says at once is what the data says', (replay) => {
  const quake: Quake = JSON.parse(readFileSync(`public/data/${replay.file}.json`, 'utf8'))
  expect(replay.magnitude).toBe(quake.magnitude.toFixed(1))
  expect(replay.depth).toBe(Math.round(quake.depth))
})
