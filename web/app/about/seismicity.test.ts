import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { DEEP, dotsOf, type Regions } from './seismicity'

const regions: Regions = JSON.parse(readFileSync('public/data/quakes.json', 'utf8'))
const all = new Uint8Array(readFileSync('public/data/quakes.bin'))

test('every region gets its own quakes and none are left over', () => {
  const dots = dotsOf(regions, all)
  const count = Object.values(dots).reduce((n, d) => n + d.length / 4, 0)
  expect(count * 4).toBe(all.length)
  for (const [name, { drawn, deep, quakes }] of Object.entries(regions)) {
    const depths = Array.from({ length: drawn }, (_, i) => dots[name][4 * i + 2])
    expect(depths.filter((d) => d > DEEP).length / drawn).toBeCloseTo(deep / quakes, 1)
  }
})

test('the numbers in the caption', () => {
  const { romania, alaska, ...learned } = regions
  const sum = (key: 'quakes' | 'deep') => Object.values(learned).reduce((n, r) => n + r[key], 0)
  expect(sum('quakes')).toBe(7058)
  expect(sum('deep') / sum('quakes')).toBeCloseTo(0.095, 2) // about one in ten
  expect(romania.deep / romania.quakes).toBeCloseTo(0.8, 1) // four in five
  expect(alaska.deep / alaska.quakes).toBeCloseTo(0.5, 2) // half
})
