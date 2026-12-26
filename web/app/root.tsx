import '@fontsource-variable/geologica/shrp.css'
import latin from '@fontsource-variable/geologica/files/geologica-latin-shrp-normal.woff2?url'
import './styles/app.css'
import { Links, Meta, Outlet, Scripts, ScrollRestoration, useLocation } from 'react-router'
import { Nav } from '~/components/Nav'
import { site } from '~/lib/page'

const base = import.meta.env.BASE_URL

export function Layout({ children }: { children: React.ReactNode }) {
  const path = useLocation().pathname.replace(/\/*$/, '/')
  const light = /^\/(research|about)\//.test(path)
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="theme-color" content={light ? '#e3e8e4' : '#26351f'} />
        <Meta />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="Foreshake" />
        <meta property="og:url" content={site + path} />
        <meta name="twitter:card" content="summary_large_image" />
        <link rel="preload" as="font" type="font/woff2" href={latin} crossOrigin="anonymous" />
        <link rel="canonical" href={site + path} />
        <link rel="icon" href={`${base}favicon-32.png`} sizes="32x32" />
        <link rel="icon" href={`${base}favicon.svg`} type="image/svg+xml" />
        <link rel="apple-touch-icon" href={`${base}touch-icon.png`} />
        <link rel="manifest" href={`${base}site.webmanifest`} />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  )
}

export default function Root() {
  return <Outlet />
}

/** Anything that goes wrong while a page is drawn ends up here. */
export function ErrorBoundary() {
  return (
    <div className="flex min-h-svh flex-col">
      <Nav />
      <main className="grid grow place-content-center px-5 pb-24 text-center">
        <h1 className="sharp text-4xl font-semibold md:text-5xl">This page broke</h1>
        <p className="mt-3 text-lg text-surface/80">
          Reload it to try again. If it happens every time, please write to me.
        </p>
        <p className="mt-6 flex justify-center gap-7">
          <button className="underline-link py-1" onClick={() => window.location.reload()}>
            Reload
          </button>
          <a href="mailto:condrea.andrey777@gmail.com" className="underline-link py-1">
            Write to me
          </a>
        </p>
      </main>
    </div>
  )
}
