import { expect, test } from 'vitest'
import { readMoment, writeMoment } from './moment'

test('a moment comes back from its address the way it went in', () => {
  const moment = { seconds: 21.5, off: 'PLOR' }
  expect(writeMoment(moment)).toBe('?t=21.5&off=PLOR')
  expect(readMoment(writeMoment(moment))).toEqual(moment)
  expect(writeMoment({})).toBe('')
})

test('an address with nonsense in it is only an address', () => {
  for (const search of ['', '?t=', '?t=soon', '?t=-4', '?fps'])
    expect(readMoment(search).seconds || undefined).toBeUndefined()
})
