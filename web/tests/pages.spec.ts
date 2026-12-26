import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { replays } from '../app/data/replays'
import { notes } from '../app/research/notes'

const pages = [
  '',
  'replay/',
  `replay/${replays[3].slug}/`,
  'seconds/',
  'guess/',
  'research/',
  ...notes.map((n) => `research/${n.slug}/`),
  'about/',
]

/** Collects everything the browser complains about while a page is open. */
function complaints(page: Page) {
  const all: string[] = []
  page.on('pageerror', (e) => all.push(e.message))
  page.on('console', (m) => m.type() === 'error' && all.push(m.text()))
  page.on('requestfailed', (r) => all.push(`${r.url()} ${r.failure()?.errorText}`))
  return all
}

for (const path of pages)
  test(`/${path} opens without errors, fits the screen and can be read by everyone`, async ({
    page,
  }) => {
    const errors = complaints(page)
    await page.goto(path, { waitUntil: 'networkidle' })
    await expect(page.locator('h1')).toHaveCount(1)
    await expect(page).toHaveTitle(/Foreshake/)
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
      'wider than the screen',
    ).toBeLessThanOrEqual(0)
    // the title turns into particles, and halfway there it would count as too pale
    if (path === '') await expect(page.locator('h1')).toHaveCSS('opacity', '0')
    const { violations } = await new AxeBuilder({ page }).analyze()
    expect(
      violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.html.slice(0, 120)).join(' | ')}`),
    ).toEqual([])
    expect(errors).toEqual([])
  })

test('the icons and what a phone reads about the site are there', async ({ page, request }) => {
  await page.goto('about/')
  const read = (rel: string) => page.locator(`link[rel="${rel}"]`).first().getAttribute('href')
  const manifest = await request.get((await read('manifest'))!)
  const { icons } = (await manifest.json()) as { icons: { src: string }[] }
  const files = [
    (await read('icon'))!,
    (await read('apple-touch-icon'))!,
    ...icons.map(({ src }) => new URL(src, manifest.url()).href),
  ]
  for (const file of files) expect((await request.get(file)).status(), file).toBe(200)
})

test('a shared link has its own title and a picture that exists', async ({ page, request }) => {
  const pictures = new Set<string>()
  for (const path of ['', 'about/', ...replays.map((r) => `replay/${r.slug}/`)]) {
    await page.goto(path)
    const read = (name: string) =>
      page.locator(`meta[property="og:${name}"]`).getAttribute('content')
    expect(await read('title')).toBe(await page.title())
    const picture = (await read('image'))!.split('/foreshake/')[1]
    const answer = await request.get(picture)
    expect(answer.status(), picture).toBe(200)
    expect((await answer.body()).length / 1024, picture).toBeLessThan(300) // some apps skip larger ones
    pictures.add(picture)
  }
  expect(pictures.size).toBe(replays.length + 1)
})

test('the quakes in About can be seen from the side', async ({ page }) => {
  await page.goto('about/')
  const map = page.getByRole('img', { name: 'Where the quakes in Romania were, on a map' })
  await map.scrollIntoViewIfNeeded()
  await expect(page.getByText('tested on 824')).toBeVisible()
  await page.getByRole('button', { name: 'From the side' }).click()
  const side = page.getByRole('img', { name: 'How deep the quakes in Romania were' })
  await expect(side).toBeVisible()
  // the city goes up to the ground, so the middle of the picture ends with the quakes under Vrancea
  const orange = () =>
    side.evaluate((element: HTMLCanvasElement) => {
      const { width, height } = element
      const { data } = element.getContext('2d')!.getImageData(0, 0, width, height)
      let [sum, count] = [0, 0]
      for (let i = 0; i < data.length; i += 4)
        if (data[i] > 150 && data[i + 2] < 60 && data[i + 3] > 100) {
          sum += Math.floor(i / 4 / width) / height
          count++
        }
      return count ? sum / count : 0
    })
  await expect.poll(orange).toBeGreaterThan(0.5)
})

test('an address that does not exist says so', async ({ page }) => {
  const answer = await page.goto('research/nothing/')
  expect(answer!.status()).toBe(404)
  await expect(page.getByRole('heading', { name: 'Nothing recorded here' })).toBeVisible()
  await page.getByRole('link', { name: 'Back to the start' }).click()
  await expect(page).toHaveURL(/\/foreshake\/?$/)
})

test('every link inside the site leads somewhere', async ({ page, request }) => {
  const links = new Set<string>()
  for (const path of pages) {
    await page.goto(path)
    // all at once: one question at a time takes too long while the 3D view is drawn without a graphics card
    const here = await page
      .locator('a[href^="/"]')
      .evaluateAll((all) => all.map((a) => a.getAttribute('href')!))
    expect(here.length, path).toBeGreaterThan(5)
    for (const link of here) links.add(link)
  }
  for (const link of links) expect((await request.get(link)).status(), link).toBe(200)
})

test('the end of a page leads to every other page', async ({ page }) => {
  await page.goto('about/')
  const end = page.locator('footer')
  await end.scrollIntoViewIfNeeded()
  await expect(end.getByRole('link')).toHaveCount(10)
  const width = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  expect(width).toBeLessThanOrEqual(0)
  await end.getByRole('link', { name: 'Guess' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('How big was it?')
})
