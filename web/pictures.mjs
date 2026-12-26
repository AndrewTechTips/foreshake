// The pictures in the README, photographed from the built site: npm run build && npm run pictures
// Needs img2webp for the moving one. With names after it, only those are taken again: npm run pictures -- phones guess
import { chromium } from '@playwright/test'
import { execFileSync, spawn } from 'node:child_process'
import { mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const site = `http://localhost:5197${process.env.SITE_BASE ?? '/'}`
const out = '../.github/pictures'
const wanted = process.argv.slice(2)
const server = spawn('node', ['serve.mjs'], { env: { ...process.env, PORT: '5197' } })
await new Promise((ready) => server.stdout.once('data', ready))
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-gpu', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])],
})

const open = async (path, width, height, more = {}) => {
  const page = await browser.newPage({ viewport: { width, height }, ...more })
  await page.goto(site + path, { waitUntil: 'networkidle' })
  return page
}
const jpeg = (page, name) =>
  page.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', quality: 82 })
const sharp = { deviceScaleFactor: 1.5 }

/** One figure from a research note, after something was done to it, with nothing behind its round corners. */
const figure =
  (note, { act, wait = 3500, part = 'div', width = 820, hide } = {}) =>
  async (name) => {
    const page = await open(`research/${note}/`, width, 1000, { deviceScaleFactor: 2 })
    const paper = page.locator('figure').first().locator(part).first()
    await paper.scrollIntoViewIfNeeded()
    await act?.(paper)
    // what can be pressed has no place in a picture
    if (hide) await page.addStyleTag({ content: `:is(${hide}) { display: none !important }` })
    await page.evaluate(() => {
      document.activeElement.blur()
      for (let e = document.querySelector('figure'); e; e = e.parentElement)
        e.style.background = 'transparent'
    })
    await page.mouse.move(0, 0)
    await page.waitForTimeout(wait)
    await paper.screenshot({ path: `${out}/${name}.png`, omitBackground: true })
  }

const pictures = {
  /** The story from the slip of the fault to Bucharest, scrolled by itself. */
  async story(name) {
    const [fps, hold, move] = [12, 14, 20]
    const page = await open('', 1120, 630)
    const frames = await mkdtemp(join(tmpdir(), 'story-'))
    const to = (beat) =>
      page.evaluate((beat) => {
        const story = document.querySelector('[data-story]')
        window.scrollTo({ top: (beat * story.offsetHeight) / 11, behavior: 'instant' })
      }, beat)
    await to(1)
    await page.waitForTimeout(3500)
    let k = 0
    for (let beat = 1; beat <= 6; beat++)
      for (let i = 0; i < (beat < 6 ? hold + move : 2 * hold); i++) {
        const t = Math.max(0, i - hold) / move
        await to(beat < 6 ? beat + t * t * (3 - 2 * t) : 6)
        await page.waitForTimeout(60)
        await page.screenshot({ path: `${frames}/${String(k++).padStart(4, '0')}.png` })
      }
    await jpeg(page, name)
    const all = (await readdir(frames)).sort().map((f) => join(frames, f))
    const how = ['-loop', 0, '-lossy', '-q', 55, '-m', 4, '-d', Math.round(1000 / fps)]
    execFileSync('img2webp', [...how, ...all, '-o', `${out}/${name}.webp`].map(String))
    await rm(frames, { recursive: true })
  },
  async replay(name) {
    const page = await open('replay/?t=41', 1440, 900, sharp)
    await page.waitForTimeout(3500)
    await jpeg(page, name)
  },
  async seconds(name) {
    const page = await open('seconds/', 1440, 870, sharp)
    await page.waitForTimeout(3500)
    await jpeg(page, name)
  },
  async guess(name) {
    const page = await open('guess/', 1440, 900, sharp)
    await page.waitForTimeout(6500) // the recordings are drawn as they came
    await page.getByRole('button', { name: 'That’s my answer' }).click()
    await page.waitForTimeout(3000)
    await jpeg(page, name)
  },
  async research(name) {
    const page = await open('research/', 1440, 900, sharp)
    await page.evaluate(() => {
      const list = document.querySelector('main ol').getBoundingClientRect().top + scrollY
      window.scrollTo({ top: list - 48, behavior: 'instant' })
    })
    await page.waitForTimeout(3000)
    await jpeg(page, name)
  },
  /** Three phones next to each other, on nothing. */
  async phones(name) {
    const shots = []
    for (const path of ['', 'replay/?t=33', 'research/station-memory/']) {
      const context = await browser.newContext({
        viewport: { width: 390, height: 800 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      })
      const page = await context.newPage()
      await page.goto(site + path, { waitUntil: 'networkidle' })
      if (!path)
        await page.evaluate(() => {
          const story = document.querySelector('[data-story]')
          window.scrollTo({ top: (5 * story.offsetHeight) / 11, behavior: 'instant' })
        })
      await page.waitForTimeout(3500)
      shots.push((await page.screenshot()).toString('base64'))
      await context.close()
    }
    const page = await browser.newPage({
      viewport: { width: 1290, height: 830 },
      deviceScaleFactor: 1.5,
    })
    await page.setContent(
      `<body style="margin:0;display:flex;gap:44px;justify-content:center;padding-top:8px">${shots
        .map(
          (s) =>
            `<img src="data:image/png;base64,${s}" style="width:390px;border-radius:40px;outline:7px solid #172011">`,
        )
        .join('')}`,
    )
    await page.screenshot({ path: `${out}/${name}.png`, omitBackground: true })
  },
  memory: figure('station-memory', {
    act: (paper) => paper.locator('input[type=range]').fill('119'),
    hide: 'figure label',
  }),
  average: figure('average-of-two', {
    act: async (paper) => {
      for (const country of ['New Zealand', 'Italy', 'Chile'])
        await paper.getByRole('button', { name: `Look at ${country}` }).click()
    },
    hide: 'figure button',
  }),
  twins: figure('big-quakes-start-small', {
    act: (paper) => paper.getByRole('button', { name: 'The first one' }).click(),
    wait: 11_000,
    hide: 'figure button, figure p[aria-live]',
  }),
  model: figure('how-it-works', { wait: 1500, part: 'ol', width: 1200 }),
}

try {
  await mkdir(out, { recursive: true })
  for (const [name, take] of Object.entries(pictures)) {
    if (wanted.length && !wanted.includes(name)) continue
    await take(name)
    for (const type of ['webp', 'jpg', 'png']) {
      const file = await readFile(`${out}/${name}.${type}`).catch(() => null)
      if (file) console.log(`${name}.${type} ${Math.round(file.length / 1024)} KB`)
    }
  }
} finally {
  await browser.close()
  server.kill()
}
