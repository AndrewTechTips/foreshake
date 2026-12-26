import { expect, test } from '@playwright/test'

// What a page may ask a phone to download, in KB after compression. If a limit is passed on purpose, change it here.
const limits = [
  { path: '', code: 300, all: 650 },
  { path: 'replay/', code: 300, all: 600 },
  { path: 'seconds/', code: 300, all: 580 },
  { path: 'guess/', code: 130, all: 230 },
  { path: 'research/', code: 140, all: 190 },
  { path: 'about/', code: 130, all: 230 },
]

for (const { path, code, all } of limits)
  test(`/${path} stays light`, async ({ page }, { project }) => {
    test.skip(project.name !== 'phone', 'a phone is where it matters')
    await page.goto(path, { waitUntil: 'networkidle' })
    if (!['research/', 'guess/', 'about/'].includes(path))
      await expect(page.locator('canvas').first()).toBeVisible()
    await page.waitForLoadState('networkidle')
    const files = await page.evaluate(() =>
      (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).map((e) => ({
        name: e.name,
        size: e.encodedBodySize / 1024,
      })),
    )
    const sum = (of: typeof files) => Math.round(of.reduce((total, f) => total + f.size, 0))
    const scripts = sum(files.filter((f) => f.name.endsWith('.js')))
    console.log(`/${path}: ${scripts} KB of code, ${sum(files)} KB in all`)
    expect(scripts).toBeLessThan(code)
    expect(sum(files)).toBeLessThan(all)
    // the same recording is needed in several places, but it is downloaded once
    const data = files.filter((f) => f.name.includes('/data/')).map((f) => f.name)
    expect(new Set(data).size).toBe(data.length)
  })
