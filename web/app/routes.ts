import { index, layout, route, type RouteConfig } from '@react-router/dev/routes'
import { notes } from './research/notes'

export default [
  index('routes/home.tsx'),
  route('replay/:quake?', 'routes/replay.tsx'),
  route('seconds', 'routes/seconds.tsx'),
  route('guess', 'routes/guess.tsx'),
  route('research', 'routes/research.tsx'),
  layout(
    'routes/note.tsx',
    notes.map(({ slug }) => route(`research/${slug}`, `research/notes/${slug}.mdx`)),
  ),
  route('about', 'routes/about.tsx'),
  route('*', 'routes/missing.tsx'),
] satisfies RouteConfig
