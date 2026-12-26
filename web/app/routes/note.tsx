import { Link, Outlet, useLocation, useViewTransitionState } from 'react-router'
import { Footer } from '~/components/Footer'
import { Nav } from '~/components/Nav'
import { noteAt, notes } from '~/research/notes'

/** A title that goes from one page to the other keeps its name on both. */
const travels = (moving: boolean, slug: string) =>
  moving ? { viewTransitionName: slug, viewTransitionClass: 'title' } : undefined

/** The page around every note: title, the short answer, and the next one to read. */
export default function NotePage() {
  const at = noteAt(useLocation().pathname)
  const note = notes[at]
  const next = notes[(at + 1) % notes.length]
  const moving = useViewTransitionState(`/research/${note.slug}`)
  const nextMoves = useViewTransitionState(`/research/${next.slug}`)
  return (
    <div className="daylight flex min-h-svh flex-col bg-surface text-mantle">
      <Nav />
      <main className="px-5 pt-6 md:px-12 md:pt-12">
        <article className="mx-auto max-w-[54rem]">
          <h1
            className="sharp w-fit max-w-[42rem] text-4xl leading-[1.08] font-semibold text-balance md:text-5xl"
            style={travels(moving, note.slug)}
          >
            {note.title}
          </h1>
          <p className="mt-4 max-w-[42rem] text-xl leading-relaxed text-pretty text-bark-deep">
            {note.answer}
          </p>
          <div className="prose mt-9">
            <Outlet />
          </div>
          <nav
            aria-label="More notes"
            className="mt-20 flex flex-wrap items-baseline justify-between gap-x-10 gap-y-4 border-t border-mantle/25 pt-6"
          >
            <Link to={`/research/${next.slug}`} viewTransition prefetch="intent" className="group">
              <span className="block text-bark-deep">Next note</span>
              <span
                className="sharp mt-1 block w-fit text-2xl font-semibold text-balance"
                style={travels(nextMoves, next.slug)}
              >
                <span className="note-title">{next.title}</span>
              </span>
            </Link>
            <Link to="/research" viewTransition className="underline-link py-1">
              All notes
            </Link>
          </nav>
        </article>
      </main>
      <Footer />
    </div>
  )
}
