import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { linesOf, LAST, score, shuffled, type Set } from './quakes'

const set: Set = JSON.parse(readFileSync('public/data/guess.json', 'utf8'))
const bytes = readFileSync('public/data/guess.bin')
const all = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2)

test('the file has exactly the recordings the list promises', () => {
  const each = (set.before + set.at) * set.fine + (LAST - set.at) * set.coarse
  const lines = set.quakes.reduce((n, q) => n + q.stations.length, 0)
  expect(set.quakes).toHaveLength(10)
  expect(all.length).toBe(lines * each)
  for (const [i, quake] of linesOf(set, all).entries())
    for (const [k, { values }] of quake.entries()) {
      const { early, late } = set.quakes[i].stations[k]
      expect(Math.max(...values.map(Math.abs))).toBeCloseTo(Math.max(early, late), 2)
    }
})

test('the numbers written on the page about the model', () => {
  const right = score(
    set.quakes,
    set.quakes.map((q) => q.magnitude),
  )
  expect(right.you).toBe(0)
  expect(right.model.toFixed(2)).toBe('0.22')
})

test('every quake comes up once', () => {
  expect(shuffled(10).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
})
