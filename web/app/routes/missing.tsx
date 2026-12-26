import { Link } from 'react-router'
import { Nav } from '~/components/Nav'

export const meta = () => [
  { title: 'Page not found | Foreshake' },
  { name: 'robots', content: 'noindex' },
]

export default function Missing() {
  return (
    <div className="flex min-h-svh flex-col">
      <Nav />
      <main className="grid grow place-content-center px-5 pb-24 text-center">
        <svg viewBox="0 0 320 80" className="mx-auto w-72 md:w-96" aria-hidden>
          <path
            d="M0 40h118l6-14 7 30 8-48 9 58 8-40 7 26 6-12h151"
            pathLength={1}
            className="draw-in fill-none stroke-wave-s"
            strokeWidth={2}
            strokeLinejoin="round"
          />
        </svg>
        <h1 className="sharp mt-8 text-4xl font-semibold md:text-5xl">Nothing recorded here</h1>
        <p className="mt-3 text-lg text-surface/80">This page doesn’t exist, or it has moved.</p>
        <p className="mt-6">
          <Link to="/" viewTransition className="underline-link py-1">
            Back to the start
          </Link>
        </p>
      </main>
    </div>
  )
}
