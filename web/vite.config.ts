import mdx from '@mdx-js/rollup'
import { reactRouter } from '@react-router/dev/vite'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'
import remarkGfm from 'remark-gfm'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  base: process.env.SITE_BASE ?? '/',
  plugins: process.env.VITEST
    ? []
    : [
        {
          enforce: 'pre',
          ...mdx({ remarkPlugins: [remarkGfm], providerImportSource: '~/research/mdx' }),
        },
        tailwindcss(),
        reactRouter(),
      ],
  server: { watch: { ignored: ['**/build/**', '**/test-results/**'] } },
  test: { include: ['app/**/*.test.ts'] },
  resolve: { alias: { '~': fileURLToPath(new URL('./app', import.meta.url)) } },
})
