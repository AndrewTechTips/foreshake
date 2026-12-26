import { expect, test } from '@playwright/test'

test('plays, stops and jumps with the keyboard', async ({ page }) => {
  await page.goto('replay/vrancea-2026/')
  const time = page.getByRole('slider', { name: 'Seconds after the quake' })
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible({ timeout: 20_000 })
  await page.getByRole('button', { name: 'Pause' }).click()
  await expect(page.getByRole('button', { name: 'Play' })).toBeVisible()
  const now = async () => Number(await time.inputValue())
  const stopped = await now()
  await page.waitForTimeout(400)
  expect(await now()).toBe(stopped)
  await time.focus()
  await page.keyboard.press('ArrowRight')
  expect(await now()).toBeGreaterThan(stopped)
  await page.keyboard.press('End')
  await expect(page.getByRole('button', { name: 'Play again' })).toBeVisible()
})

test('switching off the nearest station delays the answer', async ({ page }) => {
  await page.goto('replay/vrancea-2026/')
  const time = page.getByRole('slider', { name: 'Seconds after the quake' })
  await time.focus()
  await page.keyboard.press('End')
  const station = page.getByRole('button', { name: /PLOR/ }).first()
  await station.scrollIntoViewIfNeeded()
  await expect(station).toBeEnabled()
  await station.click()
  await expect(station).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText(/later/)).toBeVisible()
})

test('another quake can be picked without losing the page', async ({ page }) => {
  await page.goto('replay/')
  await page.getByRole('link', { name: /Anchorage/ }).click()
  await expect(page).toHaveURL(/anchorage-2018/)
  await expect(page.getByRole('heading', { level: 1, name: 'Anchorage, 7.1' })).toBeVisible()
  await expect(page).toHaveTitle(/Anchorage/)
})

test('the map gets its pictures, in Alaska too', async ({ page }) => {
  for (const [slug, region] of [
    ['vrancea-2018', 'romania'],
    ['anchorage-2018', 'alaska'],
  ]) {
    const pictures = ['shape', 'colour', 'lights'].map((name) =>
      page.waitForResponse((r) => r.url().includes(`${region}_${name}_`)),
    )
    await page.goto(`replay/${slug}/`)
    for (const picture of await Promise.all(pictures)) expect(picture.status()).toBe(200)
  }
})

test('nothing on the map moves for someone who asked for less motion', async ({ page }) => {
  await page.addInitScript(() => {
    const all = WebGL2RenderingContext.prototype
    const draw = all.drawElements
    Object.assign(window, { drawn: 0 })
    all.drawElements = function (...how) {
      ;(window as unknown as { drawn: number }).drawn++
      return draw.apply(this, how)
    }
  })
  const drawn = () => page.evaluate(() => (window as unknown as { drawn: number }).drawn)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('replay/vrancea-2026/', { waitUntil: 'networkidle' })
  await expect.poll(drawn, { timeout: 20_000 }).toBeGreaterThan(0)
  await page.waitForTimeout(1500)
  const before = await drawn()
  await page.waitForTimeout(700)
  expect(await drawn()).toBe(before)
})

test('a measured value appears only when the ground there has shaken', async ({ page }) => {
  await page.goto('replay/vrancea-2026/')
  const time = page.getByRole('slider', { name: 'Seconds after the quake' })
  const cities = page.getByRole('region', { name: 'Cities' })
  await expect(cities).toContainText('km from the epicentre')
  await page.getByRole('button', { name: 'Pause' }).click()
  await time.fill('30')
  await expect(cities).not.toContainText('24 cm/s² measured')
  await time.fill('34')
  await expect(cities).toContainText('24 cm/s² measured')
})
