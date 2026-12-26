import { expect, test } from '@playwright/test'
import { notes } from '../app/research/notes'

test('a note opens from the list and leads to the next one', async ({ page }) => {
  await page.goto('research/')
  await page.getByRole('link', { name: new RegExp(notes[1].title) }).click()
  await expect(page.getByRole('heading', { level: 1, name: notes[1].title })).toBeVisible()
  await page.getByRole('link', { name: /^Next note/ }).click()
  await expect(page.getByRole('heading', { level: 1, name: notes[2].title })).toBeVisible()
})

test('a lower threshold catches more and invents more', async ({ page }) => {
  await page.goto('research/missed-shaking/')
  await expect(page.getByText('48% caught')).toBeVisible()
  await expect(page.getByText('21% false alarms')).toBeVisible()
  await page.getByRole('slider').fill('30')
  await expect(page.getByText('60% caught')).toBeVisible()
  await expect(page.getByText('35% false alarms')).toBeVisible()
})

test('the two recordings are revealed after a guess', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('research/big-quakes-start-small/')
  await page.getByRole('button', { name: 'The first one' }).click()
  await expect(page.getByText('It was the other one.')).toBeVisible()
  await expect(page.getByText('Magnitude 7.1', { exact: true })).toBeVisible()
  await expect(page.getByText(/the model says 6\.4/)).toBeVisible()
})

test('a guess can be made with the keyboard, then compared', async ({ page }) => {
  await page.goto('research/more-data/')
  const guess = page.getByRole('slider', { name: /Your guess/ })
  const before = Number(await guess.getAttribute('aria-valuenow'))
  await guess.focus()
  await page.keyboard.press('ArrowDown')
  expect(Number(await guess.getAttribute('aria-valuenow'))).toBeLessThan(before)
  await page.getByRole('button', { name: 'Show what happened' }).click()
  await expect(page.getByText(/It was 6%/)).toBeVisible()
})

test('the memory figure follows its slider', async ({ page }) => {
  await page.goto('research/station-memory/')
  await page.getByRole('slider').fill('0')
  await expect(page.getByText(/After 0 quakes.*by 1\.\d/)).toBeVisible()
  await page.getByRole('slider').fill('119')
  await expect(page.getByText(/After 119 quakes/)).toBeVisible()
})

test('the average looks good until the last country', async ({ page }) => {
  await page.goto('research/average-of-two/')
  for (const country of ['New Zealand', 'Italy', 'Chile'])
    await page.getByRole('button', { name: `Look at ${country}` }).click()
  await expect(page.getByText('there is nothing here to keep')).toBeVisible()
})
