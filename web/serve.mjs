// The built site on this computer, answering the way GitHub Pages does: npm run build && npm run preview
import { readFile, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, resolve, sep } from 'node:path'
import { gzipSync } from 'node:zlib'

const out = 'build/client'
const base = process.env.SITE_BASE ?? '/'
const port = Number(process.env.PORT ?? 5182)
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml',
}
const packed = ['.html', '.js', '.css', '.json', '.svg', '.bin', '.xml']

createServer(async (request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost')
  const send = async (file, status = 200) => {
    const type = extname(file)
    const headers = { 'content-type': types[type] ?? 'application/octet-stream' }
    let body = await readFile(file)
    if (packed.includes(type)) {
      body = gzipSync(body)
      headers['content-encoding'] = 'gzip'
    }
    response.writeHead(status, headers).end(body)
  }
  try {
    if (!pathname.startsWith(base)) throw new Error('outside the site')
    const file = resolve(out, `./${decodeURIComponent(pathname.slice(base.length))}`)
    if (!`${file}${sep}`.startsWith(resolve(out) + sep)) throw new Error('outside the site')
    if (!(await stat(file)).isDirectory()) return await send(file)
    if (!pathname.endsWith('/')) return response.writeHead(301, { location: `${pathname}/` }).end()
    await send(join(file, 'index.html'))
  } catch {
    await send(join(out, '404.html'), 404)
  }
}).listen(port, () => console.log(`http://localhost:${port}${base}`))
