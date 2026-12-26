import { expect, test } from '@playwright/test'

test('the warning changes with the depth and with the place', async ({ page }) => {
  await page.goto('seconds/')
  const answer = page.getByText(/^\d+ s$/).first()
  await expect(answer).toHaveText('30 s')
  await page.getByLabel(/^Depth/).fill('200')
  await expect(answer).not.toHaveText('30 s')
  await page.getByRole('button', { name: /1977/ }).click()
  await expect(answer).toHaveText('30 s')
  await page.getByLabel(/Where you are/).selectOption('Constanța')
  await expect(page.getByText('of warning in Constanța')).toBeVisible()
  await expect(answer).toHaveText(/^4\d s$/)
})

test('a press on the map puts you there', async ({ page }) => {
  await page.goto('seconds/')
  const map = page.locator('canvas').first()
  await expect(map).toBeVisible({ timeout: 20_000 })
  await expect(page.locator('.city-label', { hasText: 'Craiova' })).toHaveCSS('opacity', '1')
  const { x, y } = (await page.locator('.city-label', { hasText: 'Craiova' }).boundingBox())!
  await page.mouse.click(x - 8, y + 8)
  await expect(page.getByText(/of warning (in|\d+ km from) Craiova/)).toBeVisible()
})

test('ten guesses, then the score', async ({ page }) => {
  await page.goto('guess/')
  for (let i = 1; i <= 10; i++) {
    await expect(page.getByRole('heading', { name: `Recording ${i} of 10` })).toBeVisible()
    await page.getByLabel('Your guess').fill('5')
    await page.getByRole('button', { name: 'That’s my answer' }).click()
    await expect(page.getByText(/You said 5.0, the model/)).toBeVisible()
    await page.keyboard.press('Enter') // the next button has the focus
  }
  // always 5: the mean distance of the ten magnitudes from it
  await expect(page.getByRole('heading', { name: /You were off by 0.67 .* by 0.22/ })).toBeVisible()
  await page.getByRole('button', { name: 'Play again' }).click()
  await expect(page.getByRole('heading', { name: 'Recording 1 of 10' })).toBeVisible()
})

test('a link opens the replay at its second, with the station off', async ({ page }) => {
  await page.goto('replay/vrancea-2026/?t=31.4&off=VRI')
  const time = page.getByRole('slider', { name: 'Seconds after the quake' })
  await expect(time).toHaveValue('31.4')
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'VRI', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await time.fill('40')
  await expect(page).toHaveURL(/\?t=40&off=VRI$/)
  await page.getByRole('link', { name: /Anchorage/ }).click()
  await expect(page).toHaveURL(/anchorage-2018\/?$/)
})

test('the link to a second can be copied', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('replay/?t=25')
  await page.getByRole('button', { name: 'Copy a link to this second' }).click()
  await expect(page.getByRole('button', { name: 'Copied' })).toBeVisible()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(
    /\/foreshake\/replay\/vrancea-2026\/\?t=25$/,
  )
})

test('the sound is loaded only when asked for, and carries the picture with it', async ({
  page,
}) => {
  const sounds: string[] = []
  page.on('request', (r) => r.url().includes('_sound') && sounds.push(r.url()))
  await page.goto('replay/vrancea-2026/', { waitUntil: 'networkidle' })
  expect(sounds).toHaveLength(0)
  await page.getByRole('button', { name: /^Listen to PANC/ }).click()
  await expect(page.getByRole('button', { name: 'Stop the sound' })).toBeVisible()
  const time = page.getByRole('slider', { name: 'Seconds after the quake' })
  await expect.poll(async () => Number(await time.inputValue())).toBeGreaterThan(40)
  await expect(page.getByRole('button', { name: /^Listen to PANC/ })).toBeVisible()
  expect(sounds).toHaveLength(1)
})
