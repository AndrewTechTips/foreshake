import { expect, test, type Locator } from '@playwright/test'
import { beats } from '../app/story/beats'

const to = (beat: number) =>
  `window.scrollTo({ top: (${beat} * document.querySelector('[data-story]').offsetHeight) / ${beats.length}, behavior: 'instant' })`

test('the whole story can be read by scrolling', async ({ page }) => {
  await page.goto('')
  await expect(page.locator('canvas').first()).toBeVisible({ timeout: 20_000 })
  for (const [i, { title }] of beats.entries()) {
    if (i === 0) continue // the title is drawn with particles
    await page.evaluate(to(i))
    const heading = page.getByRole('heading', { name: title })
    await expect(heading).toBeInViewport()
    await expect(heading.locator('xpath=ancestor::*[@data-words]')).toHaveCSS('opacity', '1')
  }
  await page.evaluate('window.scrollTo({ top: document.body.scrollHeight, behavior: "instant" })')
  await expect(page.getByRole('link', { name: /^Research/ }).last()).toBeInViewport()
})

test('the line between predicted and measured moves with the arrow keys', async ({ page }) => {
  await page.goto('')
  const line = page.getByRole('slider', { name: /between predicted and measured/ })
  await page.evaluate(to(beats.findIndex((b) => b.shot.bars)))
  await expect(line).toBeInViewport()
  const before = Number(await line.inputValue())
  await line.focus()
  await page.keyboard.press('ArrowLeft')
  await expect(line).toHaveValue(String(before - 1))
})

test('the seismogram at the edge scrolls the story', async ({ page }, { project }) => {
  await page.goto('')
  const bar = page.locator('[data-seismogram]')
  const pen = bar.locator('[data-pen]')
  await expect(page.locator('canvas').first()).toBeVisible({ timeout: 20_000 })
  if (project.name === 'phone') {
    await expect(bar).toHaveCSS('pointer-events', 'none') // there the finger scrolls the page itself
    const before = (await pen.boundingBox())!.y
    await page.evaluate(to(5))
    await expect.poll(async () => (await pen.boundingBox())!.y).toBeGreaterThan(before + 100)
    return
  }
  const middle = async (part: Locator) => {
    const box = (await part.boundingBox())!
    return [box.x + box.width / 2, box.y + box.height / 2] as const
  }
  // a press near a mark goes to its screen
  const bucharest = beats.findIndex((b) => b.mark === 'Bucharest')
  const mark = bar.locator('[data-mark]').nth(bucharest)
  const [, y] = await middle(mark)
  const [x] = await middle(pen)
  await page.mouse.move(x, y + 5)
  await expect(bar.getByText('Bucharest', { exact: true })).toHaveCSS('opacity', '1')
  await page.mouse.click(x, y + 5)
  await expect(page.locator('[data-words]').nth(bucharest)).toHaveCSS('opacity', '1')
  const apart = async () => Math.abs((await middle(pen))[1] - (await middle(mark))[1])
  await expect.poll(apart).toBeLessThan(1.5)
  // and the pen follows the mouse to the end of the page
  await page.mouse.down()
  await page.mouse.move(x, 700, { steps: 4 })
  await expect.poll(async () => Math.abs((await middle(pen))[1] - 695)).toBeLessThan(8)
  await page.mouse.move(x, 2000, { steps: 4 })
  await page.mouse.up()
  await expect(page.getByRole('link', { name: /^About/ }).last()).toBeInViewport()
})

test('without WebGL the story is still there', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null
  })
  await page.goto('')
  await expect(page.getByText('The 3D view couldn’t start here')).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: 'Foreshake' })).toBeVisible()
  await page.goto('research/')
  await expect(page.getByRole('link', { name: /How the model works/ })).toBeVisible()
})

test('when the data does not arrive the page says so', async ({ page }) => {
  await page.route('**/data/**', (route) => route.abort())
  await page.goto('')
  await expect(page.getByText('The 3D view couldn’t start here')).toBeVisible()
  await page.goto('replay/')
  await expect(page.getByRole('button', { name: 'Load them again' })).toBeVisible()
})

test('the title says which station moves it, and a click brings the next one', async ({ page }) => {
  await page.goto('')
  const caption = page.getByText(/The letters move like the ground at/)
  await expect(caption).toContainText('PLOR', { timeout: 20_000 })
  await page.getByRole('button', { name: 'Try another station' }).click()
  await expect(caption).toContainText('VRI')
  const { width, height } = page.viewportSize()!
  await page.mouse.click(width / 2, height / 2) // on the word itself
  await expect(caption).toContainText('NEHR')
})
