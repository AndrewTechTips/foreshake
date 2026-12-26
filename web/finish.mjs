// Runs after the build: puts the pages where GitHub Pages looks for them, and writes 404.html and the sitemap.
import { cp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'

const out = 'build/client'
const base = (process.env.SITE_BASE ?? '/').replaceAll('/', '')

// with SITE_BASE set, React Router writes the pages into a folder of that name, but the server adds it itself
if (base) {
  await rename(`${out}/index.html`, `${out}/404.html`)
  await cp(`${out}/${base}`, out, { recursive: true })
  await rm(`${out}/${base}`, { recursive: true })
} else await rename(`${out}/__spa-fallback.html`, `${out}/404.html`)

const [, site] = (await readFile('app/lib/page.ts', 'utf8')).match(/site = '(.+)'/)
const pages = (await readdir(out, { recursive: true }))
  .filter((file) => file.endsWith('index.html'))
  .map((file) => `<url><loc>${site}/${file.replace('index.html', '')}</loc></url>`)
await writeFile(
  `${out}/sitemap.xml`,
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.sort().join('\n')}
</urlset>
`,
)
console.log(`${pages.length} pages in ${out}`)
