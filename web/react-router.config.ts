import type { Config } from '@react-router/dev/config'
import { replays } from './app/data/replays'
import { notes } from './app/research/notes'

// No server: every page is written out as HTML at build time. SITE_BASE is /foreshake/ on GitHub Pages.
export default {
  ssr: false,
  prerender: [
    '/',
    '/replay',
    ...replays.map((r) => `/replay/${r.slug}`),
    '/seconds',
    '/guess',
    '/research',
    ...notes.map((n) => `/research/${n.slug}`),
    '/about',
  ],
  basename: process.env.SITE_BASE ?? '/',
} satisfies Config
