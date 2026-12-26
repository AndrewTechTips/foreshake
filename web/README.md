# The site

React, TypeScript and three.js, built into plain HTML files. The data in `public/data` comes from the scripts in
[`../scripts`](../scripts).

```bash
npm ci
npm run dev                             # http://localhost:5181
npm test                                # the clock, the map, the sun, the wave times
# every page in Chrome, on a computer and on a phone screen
SITE_BASE=/foreshake/ npm run build && npm run test:pages
```

Two scripts photograph the built site:

```bash
SITE_BASE=/foreshake/ npm run cards     # the pictures shown when a link is shared
SITE_BASE=/foreshake/ npm run pictures  # the ones in the main README, needs img2webp
```

Every push to `main` that changes this folder is checked and then published by
[`site.yml`](../.github/workflows/site.yml).
