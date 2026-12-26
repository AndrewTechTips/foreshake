// The pictures people see when a link is shared, photographed from the built site: npm run build && npm run cards
import { chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { replays } from './app/data/replays.ts'

const site = `http://localhost:5196${process.env.SITE_BASE ?? '/'}`
const server = spawn('node', ['serve.mjs'], { env: { ...process.env, PORT: '5196' } })
await new Promise((ready) => server.stdout.once('data', ready))

// the second of each quake with both waves on the map
const moments = {
  'vrancea-2026': 41,
  'vrancea-2024': 41,
  'vrancea-2018': 44,
  'anchorage-2018': 17,
  'iniskin-2016': 48,
}

const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-gpu', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])],
})
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })

/** Leaves only the scene on the page, with the logo and two lines of text over it. */
const dress = (lines) =>
  page.evaluate((lines) => {
    const logo = document.querySelector('header svg').cloneNode(true)
    for (let e = document.querySelector('canvas'); e !== document.body; e = e.parentElement) {
      for (const other of e.parentElement.children)
        if (other !== e && !other.querySelector('.city-label')) other.style.display = 'none'
      e.parentElement.style.cssText +=
        ';position:fixed;inset:0;width:auto;height:auto;margin:0;padding:0;border-radius:0;display:block;max-width:none'
    }
    document.querySelectorAll('.city-label b').forEach((e) => (e.style.display = 'none'))
    // a shadow in the corner, so the text doesn't fight with what is behind it
    const shadow = document.createElement('div')
    shadow.style.cssText =
      'position:fixed;inset:0;z-index:8;background:radial-gradient(ellipse 62% 78% at 8% 100%, #1b2715 45%, transparent)'
    document.body.append(shadow)
    const text = document.createElement('div')
    text.style.cssText =
      'position:fixed;left:56px;bottom:50px;z-index:9;color:#e3e8e4;font-size:30px;line-height:1.35'
    logo.style.cssText = 'height:64px;width:auto;display:block;margin-bottom:20px'
    text.append(logo)
    for (const line of lines) {
      const row = document.createElement('div')
      row.textContent = line
      text.append(row)
    }
    document.body.append(text)
  }, lines)

const shoot = async (file) => {
  await page.waitForTimeout(2500) // the ground arrives after the first picture, and the glow a little later
  await page.screenshot({ path: `public/${file}`, type: 'jpeg', quality: 80 })
  console.log(file)
}

try {
  await mkdir('public/cards', { recursive: true })
  await page.goto(site, { waitUntil: 'networkidle' })
  await page.evaluate(() => {
    const story = document.querySelector('[data-story]')
    window.scrollTo({ top: (4.02 * story.offsetHeight) / 11, behavior: 'instant' })
  })
  await page.waitForTimeout(2500)
  await dress(['Earthquake early warning,', 'second by second'])
  await shoot('card.jpg')
  for (const { slug, place, date, magnitude, depth } of replays) {
    await page.goto(`${site}replay/${slug}/?t=${moments[slug]}`, { waitUntil: 'networkidle' })
    await dress([`${place}, magnitude ${magnitude}`, `${date}, ${depth} km deep`])
    await shoot(`cards/${slug}.jpg`)
  }
} finally {
  await browser.close()
  server.kill()
}
