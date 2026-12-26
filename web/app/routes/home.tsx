import type Lenis from 'lenis'
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Door } from '~/components/Door'
import { Footer } from '~/components/Footer'
import { Guard } from '~/components/Guard'
import { Nav } from '~/components/Nav'
import { apart } from '~/data/answer'
import { loadQuake, type Quake, type QuakeData } from '~/data/quake'
import { replays } from '~/data/replays'
import { useSmall, useStill } from '~/lib/media'
import { page } from '~/lib/page'
import type { Controls, Projection } from '~/scene/earth'
import { loadRelief, type Relief } from '~/scene/relief'
import { HIGHEST, LOWEST, PLOT, type Shot } from '~/scene/shot'
import { beats, storyAt } from '~/story/beats'
import { Conditions } from '~/story/Conditions'
import { Seismogram } from '~/story/Seismogram'

const scene = () => import('~/scene/EarthScene')
const EarthScene = lazy(scene)

// asked for by the page itself, before its code runs
export const links = () =>
  [
    'vrancea_2026.json',
    'vrancea_2026_travel.json',
    'vrancea_2026.bin',
    'relief_romania.json',
    'relief_romania.bin',
  ].map((file) => ({
    rel: 'preload',
    as: 'fetch',
    href: `${import.meta.env.BASE_URL}data/${file}`,
    crossOrigin: 'anonymous' as const,
    fetchPriority: 'low' as const, // the text comes first
  }))

export const meta = () =>
  page(
    'Foreshake: earthquake early warning, second by second',
    'An early warning model for earthquakes, tested on two countries it was never trained on. Follow one quake from the fault to Bucharest.',
  )

const shownCities = ['București', 'Focșani', 'Iași', 'Brașov', 'Constanța', 'Sibiu']
const inStory = ['București', 'Focșani']
const english: Record<string, string> = { București: 'Bucharest' }
const COLUMNS = beats.findIndex((b) => b.shot.bars)
const ticks = [0.1, 1, 10, 100] // cm/s²
const onAxis = (level: number) => ((level - LOWEST) / (HIGHEST - LOWEST) - 0.5) * PLOT

const clamp = (v: number) => Math.min(Math.max(v, 0), 1)

export default function Home() {
  const [loaded, setLoaded] = useState<{ data: QuakeData; relief?: Relief }>()
  const [failed, setFailed] = useState(false)
  const [ready, setReady] = useState(false)
  const small = useSmall()
  const still = useStill()
  const story = useRef<HTMLDivElement>(null)
  const overlay = useRef<HTMLDivElement>(null)
  const clock = useRef<HTMLParagraphElement>(null)
  const caption = useRef<HTMLParagraphElement>(null)
  const progress = useRef(0)
  const covered = useRef(false)
  const shown = useRef(0)
  const divide = useRef(0.5)
  const controls = useRef<Partial<Controls>>({})
  const beside = useRef(0)
  const rim = useRef(0) // how much of the right side the seismogram takes
  const smooth = useRef<Lenis>(undefined)
  const [station, setStation] = useState<number>()

  useEffect(() => {
    scene().catch(() => {}) // asked for together with the data, not after it; the Guard deals with a failure
    // the title is drawn from the letters of the font, so wait for it; without the mountains the ground is just flat
    Promise.all([
      loadQuake('vrancea_2026'),
      loadRelief('romania').catch(() => undefined),
      document.fonts.load("640 190px 'Geologica Variable'"),
    ])
      .then(([data, relief]) => setLoaded({ data, relief }))
      .catch(() => setFailed(true))
  }, [])

  useEffect(() => {
    const words = story.current!.querySelectorAll<HTMLElement>('[data-words]')
    const read = () => {
      progress.current = (window.scrollY / story.current!.offsetHeight) * beats.length
      covered.current = progress.current >= beats.length
      // a screen's text leaves before the next one arrives, so they never cross the clock or each other
      words.forEach((element, i) => {
        const away = progress.current - i
        const gone = away > 0 ? (away - 0.32) / 0.2 : (-away - 0.3) / 0.3
        const opacity = 1 - clamp(gone)
        element.style.opacity = String(opacity)
        element.style.visibility = opacity ? '' : 'hidden'
      })
    }
    const resize = () => {
      const column = words[1].firstElementChild!
      const wide = parseFloat(getComputedStyle(column).maxWidth)
      const bar = document.querySelector('[data-seismogram]')!
      rim.current = window.innerWidth - bar.getBoundingClientRect().left
      beside.current = column.getBoundingClientRect().left + wide + 28
      read()
    }
    resize()
    window.addEventListener('scroll', read, { passive: true })
    window.addEventListener('resize', resize)
    return () => {
      window.removeEventListener('scroll', read)
      window.removeEventListener('resize', resize)
    }
  }, [])

  useEffect(() => {
    if (small || still) return
    let frame = 0
    let stop = () => {}
    let gone = false
    import('lenis').then(({ default: Lenis }) => {
      if (gone) return
      const lenis = (smooth.current = new Lenis({ lerp: 0.12 }))
      const tick = (t: number) => {
        lenis.raf(t)
        frame = requestAnimationFrame(tick)
      }
      frame = requestAnimationFrame(tick)
      stop = () => {
        smooth.current = undefined
        lenis.destroy()
      }
    })
    return () => {
      gone = true
      cancelAnimationFrame(frame)
      stop()
    }
  }, [small, still])

  const go = useCallback((top: number, gently: boolean) => {
    if (smooth.current) smooth.current.scrollTo(top, { immediate: !gently })
    else window.scrollTo({ top, behavior: 'instant' })
  }, [])

  const shoot = useCallback(
    (delta: number) => {
      const follow = small ? 14 : 7 // under a finger the page itself doesn't wait, so the scene keeps closer
      const wanted = progress.current
      const now =
        shown.current + (wanted - shown.current) * (still ? 1 : 1 - Math.exp(-follow * delta))
      shown.current = Math.abs(now - wanted) < 0.0005 ? wanted : now
      return {
        shot: storyAt(shown.current),
        moving: shown.current !== wanted,
        covered: covered.current,
      }
    },
    [small, still],
  )

  const later = useCallback((shot: Shot) => {
    const passed = clamp((shot.seconds - 47) / 58)
    return 5.35 * (1 - (1 - passed) ** 2.4)
  }, [])

  const cities = loaded?.data.quake.cities.filter((c) => shownCities.includes(c.name)) ?? []

  const onFrame = useCallback(
    (shot: Shot, { onGround, onSheet, width, height }: Projection) => {
      if (!loaded || !overlay.current) return
      const { quake } = loaded.data
      const flat = Math.max(shot.title, shot.cloud)
      const seen = Math.max(0, 1 - flat * 2.5)
      const over = seen * (1 - shot.bars)
      const edge = width - rim.current
      // all the widths first: asking for one after moving a label makes the browser lay the page out again
      const labels = [...overlay.current.querySelectorAll<HTMLElement>('[data-city]')]
      const widths = labels.map((element) => element.offsetWidth)
      labels.forEach((element, i) => {
        const city = quake.cities.find((c) => c.name === element.dataset.city)!
        const [x, y] = onGround(city.lat, city.lon)
        const gap = city.name === 'București' ? 24 : 12 // clear of its lights
        const flip = x + widths[i] + gap + 6 > edge
        element.dataset.flip = flip ? 'yes' : 'no'
        element.style.setProperty('--gap', `${gap + 2}px`)
        element.style.transform = `translate(${(flip ? x - widths[i] - gap : x + gap).toFixed(1)}px, ${(y - 10).toFixed(1)}px)`
        // seen from the side the names would pile up, so only Bucharest stays
        const above = city.name === 'București' ? 1 : clamp((shot.tilt - 0.17) / 0.13)
        element.style.opacity = String(seen * above)
        const left = quake.t0 + city.S - shot.seconds
        const text =
          shot.seconds < 18 || shot.bars > 0.2 ? '' : left > 0 ? `${Math.ceil(left)} s` : 'shaking'
        const counter = element.lastElementChild!
        if (counter.textContent !== text) counter.textContent = text
      })
      overlay.current.querySelectorAll<HTMLElement>('[data-tick]').forEach((element) => {
        const { tick, axis } = element.dataset
        // without a number it is the name of the axis: over the numbers, or under them
        const at = onAxis(tick ? Math.log10(Number(tick)) : axis === 'x' ? 0.5 : 2)
        const [x, y] = axis === 'x' ? onSheet(at, onAxis(-3.1)) : onSheet(onAxis(-2.7), at)
        const down = tick ? 0 : axis === 'x' ? 24 : -26
        element.style.transform = `translate(${x.toFixed(1)}px, ${(y + down).toFixed(1)}px) translate(-50%, -50%)`
        element.style.opacity = String(clamp(shot.cloud * 3 - 2))
      })
      if (clock.current) {
        clock.current.firstElementChild!.textContent = `${shot.seconds.toFixed(1)} s`
        clock.current.style.opacity = String(over)
      }
      if (caption.current && shot.title > 0.9)
        caption.current.style.top = `${Math.min(onSheet(0, -0.62)[1], height * 0.72).toFixed(0)}px`
    },
    [loaded, small],
  )

  return (
    <div className="relative">
      <div className="fixed inset-0 h-lvh overflow-hidden bg-mantle">
        {loaded && (
          <Guard onFail={() => setFailed(true)}>
            <Suspense>
              <EarthScene
                {...loaded}
                {...{ shoot, onFrame, divide, beside, controls, later, small, still }}
                block={replays[0].block}
                onReady={() => setReady(true)}
                word="Foreshake"
                jolt={loaded.data.quake.t0 + bucharest(loaded.data.quake).S}
                onStation={setStation}
                tests
              />
            </Suspense>
          </Guard>
        )}
        <div
          ref={overlay}
          aria-hidden
          className="pointer-events-none absolute inset-0 text-[13px] font-medium"
        >
          {cities.map((c) => (
            <span
              key={c.name}
              data-city={c.name}
              className={`city-label opacity-0 ${inStory.includes(c.name) ? '' : 'max-md:hidden low:hidden'}`}
            >
              {english[c.name] ?? c.name} <b className="font-medium text-[#ff9a66] tabular-nums" />
            </span>
          ))}
          {ready &&
            (['x', 'y'] as const).map((axis) =>
              ['', ...ticks].map((tick) => (
                <span
                  key={axis + tick}
                  data-tick={tick}
                  data-axis={axis}
                  className="absolute top-0 left-0 text-surface/75 tabular-nums opacity-0 will-change-transform"
                >
                  {tick || (axis === 'x' ? 'measured' : 'answered')}
                </span>
              )),
            )}
        </div>
        <p
          ref={clock}
          aria-hidden
          className="beside-notch pointer-events-none absolute top-16 right-5 text-right opacity-0 will-change-[opacity] md:right-12 [@media(min-height:600px)]:md:top-24"
        >
          <span className="block text-3xl font-light tabular-nums [@media(min-height:600px)]:md:text-5xl" />
          <span className="block text-[13px] text-surface/75 md:mt-1 md:text-sm low:hidden">
            since the fault slipped
          </span>
        </p>
      </div>

      <Nav over />

      <main>
        <div ref={story} data-story>
          {beats.map(({ title, text, shot }, i) => (
            <section key={title} className="pointer-events-none relative h-[150svh]">
              <div
                data-words
                className="sticky top-0 flex h-svh flex-col justify-end px-5 pb-8 md:px-12 md:pb-14 beside:justify-center beside:pb-0 low:beside:pt-10"
              >
                {i === 0 ? (
                  <div className="mx-auto flex h-full max-w-xl flex-col items-center justify-end text-center beside:pb-10">
                    {/* as large as the word made of particles, and in the same place, until that one has gathered */}
                    <h1
                      className={`absolute inset-x-0 top-[50lvh] -translate-y-1/2 text-[min(19.74lvh,15.79vw)] leading-none font-[640] transition-opacity duration-500 ${ready ? 'opacity-0 delay-700' : ''}`}
                    >
                      {title}
                    </h1>
                    <p className="text-lg text-pretty md:text-xl">{text}</p>
                    {station !== undefined && ready && (
                      <p
                        ref={caption}
                        className="appear absolute inset-x-5 text-sm text-pretty text-surface/75 [animation-delay:1.6s]"
                      >
                        The letters move like the ground at{' '}
                        {loaded!.data.quake.stations[station].name},{' '}
                        {fromFault(loaded!.data.quake, station)} km from the fault.{' '}
                        <button
                          onClick={() => controls.current.shake?.()}
                          className="underline-link pointer-events-auto cursor-pointer py-2 text-surface"
                        >
                          Try another station
                        </button>
                      </p>
                    )}
                    {failed && (
                      <p className="mt-4 text-[#ff9a66]">
                        The 3D view couldn’t start here. The story is all in the text, or reload the
                        page to try again.
                      </p>
                    )}
                  </div>
                ) : (
                  <div
                    className={`beside:max-w-[min(24rem,32vw)] low:beside:max-w-[38vw] ${shot.cloud ? 'max-w-md' : 'max-w-sm'}`}
                  >
                    <h2 className="sharp text-2xl leading-[1.1] font-semibold text-balance min-[360px]:text-3xl md:text-4xl low:text-2xl">
                      {title}
                    </h2>
                    <p className="mt-2.5 text-[15px] leading-normal text-pretty text-surface/85 min-[360px]:mt-3 min-[360px]:text-base min-[360px]:leading-relaxed md:text-lg low:mt-2 low:text-sm low:leading-normal">
                      {text}
                    </p>
                    {shot.cloud > 0 && (
                      <p
                        className={`mt-3 text-sm text-surface/70 ${shot.better ? 'max-md:hidden' : ''}`}
                      >
                        Shaking in cm/s². Both scales grow ten times with every step.
                      </p>
                    )}
                  </div>
                )}
                {i === COLUMNS && (
                  <Divider
                    onMove={(share) => {
                      divide.current = share
                      controls.current.wake?.()
                    }}
                  />
                )}
              </div>
            </section>
          ))}
        </div>

        <div className="relative bg-mantle">
          <div className="pointer-events-none absolute inset-x-0 bottom-full h-[40svh] bg-linear-to-b from-transparent to-mantle" />
          <section className="px-5 pt-10 pb-20 md:px-12 md:pt-16 md:pb-28">
            <h2 className="sharp max-w-3xl text-3xl leading-[1.1] font-semibold text-balance md:text-5xl">
              Before each test I wrote down what would count as passing. Both times it met two
              conditions out of three.
            </h2>
            <Conditions />
          </section>
          <nav aria-label="Where to go next" className="px-5 md:px-12">
            <Door
              to="/replay"
              name="Replays"
              text="Five real quakes. Scrub through the seconds, listen to one, switch a station off."
              station={13}
            />
            <Door
              to="/seconds"
              name="Your seconds"
              text="Pick a place on the map and how deep the quake starts. The waves leave, and your clock with them."
              station={10}
            />
            <Door
              to="/guess"
              name="Guess"
              text="Ten real quakes, five seconds of each. You say how big they were, then the model does."
              station={3}
            />
            <Door
              to="/research"
              name="Research"
              text="What I tried, what helped and what didn’t, with figures you can move."
              station={11}
            />
            <Door
              to="/about"
              name="About"
              text="How it was made, where the data comes from and where the model falls short."
              station={4}
            />
          </nav>
          <Footer />
        </div>
      </main>

      <Seismogram data={loaded?.data} go={go} />
    </div>
  )
}

const bucharest = (quake: Quake) => quake.cities.find((c) => c.name === 'București')!

/** From a station to where the fault slipped, through the rock, in kilometres. */
const fromFault = (quake: Quake, station: number) =>
  Math.round(Math.hypot(apart(quake, quake.stations[station]), quake.depth))

/** A vertical line dragged over the columns. It is a plain range input, so the arrow keys move it too. */
function Divider({ onMove }: { onMove: (share: number) => void }) {
  const [at, setAt] = useState(66)
  useEffect(() => onMove(at / 100), [at, onMove])
  return (
    <div className="absolute inset-x-0 top-[14svh] h-[42svh] overflow-x-clip beside:top-[16svh] beside:h-[68svh]">
      <input
        type="range"
        min={0}
        max={96} // further on it would hide under the seismogram
        value={at}
        onChange={(e) => setAt(Number(e.target.value))}
        aria-label="Move the line between predicted and measured shaking"
        aria-valuetext={`${at}% of the picture shows the prediction, the rest the measurement`}
        className="divider"
      />
      <span
        aria-hidden
        className="absolute top-0 text-sm font-medium text-wave-p"
        style={{ right: `calc(${100 - at}% + 14px)` }}
      >
        predicted
      </span>
      <span
        aria-hidden
        className="absolute top-0 text-sm font-medium text-[#ff9a66]"
        style={{ left: `calc(${at}% + 14px)` }}
      >
        measured
      </span>
    </div>
  )
}
