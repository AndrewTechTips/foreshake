import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useViewTransitionState } from 'react-router'
import { Footer } from '~/components/Footer'
import { Nav } from '~/components/Nav'
import { page } from '~/lib/page'
import { drillCore } from '~/research/core'
import { notes } from '~/research/notes'

export const meta = () =>
  page(
    'Research notes | Foreshake',
    'What I tried while building an earthquake early warning model, what helped and what didn’t, with interactive figures.',
  )

export default function Research() {
  return (
    <div className="daylight flex min-h-svh flex-col bg-surface text-mantle">
      <Nav />
      <main className="px-5 md:px-12">
        <div className="max-w-3xl pt-8 pb-10 md:pt-16 md:pb-14">
          <h1 className="sharp text-4xl leading-[1.05] font-semibold text-balance md:text-6xl">
            What I tried, including what didn’t work
          </h1>
          <p className="mt-5 max-w-2xl text-lg leading-relaxed text-pretty">
            The model went through more than twenty experiments. These are the ones I learned the
            most from. For the later ones I wrote down in advance what would count as an
            improvement, and most ideas didn’t get there.
          </p>
          <p className="mt-3 max-w-2xl text-pretty text-bark-deep">
            Nobody has reviewed these notes except me.
          </p>
        </div>
        <Core />
      </main>
      <Footer />
    </div>
  )
}

/** On the way to its note and back, the title travels on its own; note.tsx has the other end. */
function Title({ slug, title }: { slug: string; title: string }) {
  const moving = useViewTransitionState(`/research/${slug}`)
  return (
    <span
      className="sharp block w-fit text-2xl leading-tight font-semibold text-balance md:text-[2rem]"
      style={moving ? { viewTransitionName: slug, viewTransitionClass: 'title' } : undefined}
    >
      <span className="note-title">{title}</span>
    </span>
  )
}

/** The list of notes is the real thing; the core beside it follows the height of its rows. */
function Core() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const list = useRef<HTMLOListElement>(null)
  const go = useNavigate()
  const [life, setLife] = useState(0)

  // a phone may take the graphics away while the page is in the background; when it gives them back, start over
  useEffect(() => {
    const element = canvas.current!
    const lost = (e: Event) => element.isConnected && e.preventDefault()
    const back = () => setLife((n) => n + 1)
    element.addEventListener('webglcontextlost', lost)
    element.addEventListener('webglcontextrestored', back)
    return () => element.removeEventListener('webglcontextrestored', back)
  }, [])

  useEffect(() => {
    const element = canvas.current!
    const rows = [...list.current!.children] as HTMLElement[]
    const core = drillCore(element)
    if (!core) return
    const measure = () => {
      const start = list.current!.getBoundingClientRect().top
      const edges = rows.map((r) => r.getBoundingClientRect().top - start)
      core.layout(
        [...edges, list.current!.offsetHeight - 12],
        element.clientWidth,
        element.clientHeight,
      )
    }
    const resized = new ResizeObserver(measure)
    resized.observe(list.current!)
    resized.observe(element)

    const layerAt = (y: number) =>
      rows.findIndex((r) => {
        const box = r.getBoundingClientRect()
        return y >= box.top && y < box.bottom
      })
    const hold = { on: false, x: 0, moved: 0, when: 0 }
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const over = (e: Event) => {
      const row = (e.target as HTMLElement).closest('li')
      core.pull(row ? rows.indexOf(row) : -1)
    }
    const away = () => core.pull(-1)
    const down = (e: PointerEvent) => {
      Object.assign(hold, { on: true, x: e.clientX, moved: 0, when: e.timeStamp })
      element.setPointerCapture(e.pointerId)
    }
    const move = (e: PointerEvent) => {
      if (!hold.on) return core.pull(layerAt(e.clientY))
      core.turn(e.clientX - hold.x, element.clientWidth * 0.37, (e.timeStamp - hold.when) / 1000)
      hold.moved += Math.abs(e.clientX - hold.x)
      hold.x = e.clientX
      hold.when = e.timeStamp
    }
    const up = (e: PointerEvent) => {
      if (hold.on && hold.moved < 5 && e.type === 'pointerup') {
        const layer = layerAt(e.clientY)
        if (layer >= 0) go(`/research/${notes[layer].slug}`, { viewTransition: true })
      }
      if (still) core.turn(0, 1, 0)
      hold.on = false
      core.release()
    }
    const all = list.current!
    all.addEventListener('pointerover', over)
    all.addEventListener('pointerleave', away)
    all.addEventListener('focusin', over)
    all.addEventListener('focusout', away)
    element.addEventListener('pointerdown', down)
    element.addEventListener('pointermove', move)
    element.addEventListener('pointerup', up)
    element.addEventListener('pointercancel', up)
    element.addEventListener('pointerleave', away)
    return () => {
      resized.disconnect()
      core.stop()
      all.removeEventListener('pointerover', over)
      all.removeEventListener('pointerleave', away)
      all.removeEventListener('focusin', over)
      all.removeEventListener('focusout', away)
      element.removeEventListener('pointerdown', down)
      element.removeEventListener('pointermove', move)
      element.removeEventListener('pointerup', up)
      element.removeEventListener('pointercancel', up)
      element.removeEventListener('pointerleave', away)
    }
  }, [go, life])

  return (
    <div className="grid grid-cols-[5.25rem_1fr] gap-x-4 md:grid-cols-[15rem_1fr] md:gap-x-10 xl:grid-cols-[20rem_1fr] xl:gap-x-14">
      {/* out of the flow, or its own size would push the list down before it is drawn */}
      <div className="relative">
        <canvas
          ref={canvas}
          aria-hidden
          className="absolute inset-0 h-full w-full cursor-grab touch-pan-y active:cursor-grabbing"
        />
      </div>
      <ol ref={list} className="max-w-3xl">
        {notes.map(({ slug, title, answer }) => (
          <li key={slug}>
            <Link
              to={`/research/${slug}`}
              viewTransition
              prefetch="intent"
              className="group block py-5 md:py-7"
            >
              <Title slug={slug} title={title} />
              <span className="mt-1.5 block max-w-xl text-pretty text-bark-deep md:text-lg">
                {answer}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </div>
  )
}
