import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Footer } from '~/components/Footer'
import { Guard } from '~/components/Guard'
import { Nav } from '~/components/Nav'
import { apart } from '~/data/answer'
import { loadQuake, once, type Quake } from '~/data/quake'
import { replays } from '~/data/replays'
import { useSmall, useStill } from '~/lib/media'
import { page } from '~/lib/page'
import { placeLabels, type Label } from '~/replay/labels'
import type { Controls, Projection } from '~/scene/earth'
import { KM } from '~/scene/place'
import { loadRelief, type Relief } from '~/scene/relief'
import { still as base, type Shot } from '~/scene/shot'
import {
  DEEPEST,
  imagined,
  SHALLOWEST,
  travelFrom,
  warningFor,
  type Place,
  type Source,
} from '~/seconds/warning'

const scene = () => import('~/scene/EarthScene')
const EarthScene = memo(lazy(scene))

export const meta = () =>
  page(
    'How many seconds would you have? | Foreshake',
    'Pick a place in Romania and how deep the earthquake starts, and see how long the warning before the strong wave would be.',
  )

/** Places, depths and times from the USGS catalogue; the last one from the replay on this site. */
const past: (Source & { year: string; magnitude: string })[] = [
  {
    year: '1977',
    magnitude: '7.5',
    lat: 45.772,
    lon: 26.761,
    depth: 94,
    time: '1977-03-04T19:21:54',
  },
  {
    year: '1986',
    magnitude: '7.2',
    lat: 45.547,
    lon: 26.316,
    depth: 132,
    time: '1986-08-30T21:28:35',
  },
  {
    year: '1990',
    magnitude: '7.0',
    lat: 45.841,
    lon: 26.668,
    depth: 89,
    time: '1990-05-30T10:40:06',
  },
]

const english: Record<string, string> = { București: 'Bucharest' }
const name = (city: string) => english[city] ?? city
const QUICK = 6 // until the warning goes out, the clock runs this many times faster
const { block } = replays[0]
const DEEP = 230 * KM

type Loaded = { real: Quake; table: Uint16Array; relief?: Relief }

export default function SecondsPage() {
  const [loaded, setLoaded] = useState<Loaded>()
  const [failed, setFailed] = useState(false)
  const load = () => {
    setFailed(false)
    scene().catch(() => {}) // the Guard deals with a failure
    Promise.all([
      loadQuake('vrancea_2026'),
      once('depths.bin', (a) => a.arrayBuffer()),
      loadRelief('romania').catch(() => undefined),
    ])
      .then(([{ quake }, bytes, relief]) =>
        setLoaded({ real: quake, table: new Uint16Array(bytes), relief }),
      )
      .catch(() => setFailed(true))
  }
  useEffect(load, [])

  return (
    <div className="flex min-h-svh flex-col">
      <Nav />
      <main className="px-5 pt-3 md:px-12 md:pt-6">
        <h1 className="sharp text-3xl leading-[1.08] font-semibold text-balance md:text-4xl">
          How many seconds would you have?
        </h1>
        {failed ? (
          <p className="mt-8">
            The travel times didn’t load.{' '}
            <button onClick={load} className="underline-link cursor-pointer py-1">
              Try again
            </button>
          </p>
        ) : loaded ? (
          <Try {...loaded} />
        ) : (
          <p className="mt-8 min-h-[80svh] text-surface/70">Loading the travel times…</p>
        )}
      </main>
      <Footer />
    </div>
  )
}

function Try({ real, table, relief }: Loaded) {
  const small = useSmall()
  const still = useStill()
  const quakes = useMemo(
    () => [
      ...past,
      {
        year: '2026',
        magnitude: real.magnitude.toFixed(1),
        lat: real.lat,
        lon: real.lon,
        depth: Math.round(real.depth),
        time: real.time,
      },
    ],
    [real],
  )
  const [chosen, setChosen] = useState(0)
  const [depth, setDepth] = useState(quakes[0].depth)
  const [city, setCity] = useState('București')
  const [spot, setSpot] = useState<Place>() // instead of a city, when the map was pressed
  const place = spot ?? real.cities.find((c) => c.name === city)!

  const travel = useMemo(() => travelFrom(table, depth), [table, depth])
  const data = useMemo(
    () => imagined(real, travel, { ...quakes[chosen], depth }),
    [real, travel, quakes, chosen, depth],
  )
  const { felt, confirmed, P, S, left } = useMemo(
    () => warningFor(real.stations, travel, quakes[chosen], place),
    [real, travel, quakes, chosen, place],
  )

  // ---- the clock starts again with every change ----
  const seconds = useRef(0)
  const [now, setNow] = useState(0)
  const [turn, setTurn] = useState(0)
  const controls = useRef<Partial<Controls>>({})
  const end = Math.max(S, confirmed) + 5
  useEffect(() => {
    let [frame, before] = [0, performance.now()]
    seconds.current = still ? S : 0
    const step = (t: number) => {
      const speed = seconds.current < Math.min(confirmed, S) ? QUICK : 1
      if (!still) seconds.current += Math.min((t - before) / 1000, 0.1) * speed
      before = t
      setNow(Math.round(seconds.current * 10) / 10)
      controls.current.wake?.()
      if (!still && seconds.current < end) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [confirmed, S, end, still, turn])

  // ---- the scene keeps its ground and stations, only the quake moves ----
  const [first] = useState(data)
  const latest = useRef(data)
  latest.current = data
  useEffect(() => controls.current.move?.(data), [data])
  const onReady = useCallback(() => controls.current.move?.(latest.current), [])
  const [view, setView] = useState(true)
  // from low enough to see the glow under the edge of the map, however deep it is
  const wanted = useRef(0)
  wanted.current = Math.min(Math.max(Math.atan((depth * KM - 0.12) / 2.5), 0.2), 0.44)
  const tilt = useRef(wanted.current)
  const shoot = useCallback(
    (delta: number) => {
      const gap = wanted.current - tilt.current
      tilt.current += still ? gap : gap * (1 - Math.exp(-5 * delta))
      return {
        shot: {
          ...base,
          seconds: seconds.current,
          turn: 0.22,
          tilt: tilt.current,
          away: 8.1,
          height: 0.1 - 0.42 * DEEP,
        },
        moving: Math.abs(gap) > 0.001,
      }
    },
    [still],
  )
  const labels = useRef<(HTMLElement | null)[]>([])
  const pin = useRef<HTMLSpanElement>(null)
  const you = useRef(place)
  you.current = place
  const onFrame = useCallback(
    (_: Shot, projection: Projection) => {
      const shown: Label[] = []
      real.cities.forEach((c, i) => {
        const element = labels.current[i]
        if (element) shown.push({ element, lat: c.lat, lon: c.lon })
      })
      const [x, y] = projection.onTop(you.current.lat, you.current.lon)
      placeLabels(shown, projection, [
        [x - 26, y - 46],
        [x + 26, y - 14],
      ])
      pin.current!.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`
    },
    [real],
  )
  const onPlace = useCallback((lat: number, lon: number) => setSpot({ lat, lon }), [])
  useEffect(() => controls.current.wake?.(), [place])

  const nearest = useMemo(() => {
    const all = real.cities.map((c) => ({ name: name(c.name), km: Math.round(apart(c, place)) }))
    return all.sort((a, b) => a.km - b.km)[0]
  }, [real, place])
  const where = spot
    ? nearest.km < 3
      ? `in ${nearest.name}`
      : `${nearest.km} km from ${nearest.name}`
    : `in ${name(city)}`

  const total = Math.max(Math.round(left), 0)
  const remaining = Math.max(Math.ceil(S - now), 0)
  const steps = [
    { at: felt, text: 'The first station feels it' },
    { at: confirmed, text: 'Three stations agree and the warning goes out' },
    { at: P, text: 'The first, weak wave reaches you' },
    { at: S, text: 'The strong wave reaches you' },
  ].sort((a, b) => a.at - b.at)
  const share = (at: number) => `${(Math.min(at / S, 1) * 100).toFixed(2)}%`

  return (
    <div className="mt-4 grid gap-x-10 gap-y-6 lg:mt-6 lg:grid-cols-[minmax(0,1fr)_23rem]">
      <div className="relative -mx-5 h-[44svh] min-h-64 overflow-hidden md:-mx-12 lg:mx-0 lg:h-[calc(100svh-12rem)] lg:min-h-[32rem] lg:rounded-lg">
        {view ? (
          <Guard onFail={() => setView(false)}>
            <Suspense>
              <EarthScene
                {...{ relief, block, shoot, onFrame, onReady, onPlace, controls, small, still }}
                data={first}
                jolt={S}
              />
            </Suspense>
          </Guard>
        ) : (
          <p className="grid h-full place-items-center px-6 text-center text-surface/70">
            The 3D view couldn’t start on this device. The numbers still work.
          </p>
        )}
        <div
          aria-hidden
          className={`pointer-events-none absolute inset-0 overflow-hidden text-[13px] font-medium ${view ? '' : 'hidden'}`}
        >
          {real.cities.map((c, i) => (
            <span
              key={c.name}
              ref={(element) => {
                labels.current[i] = element
              }}
              className="city-label opacity-0"
            >
              {name(c.name)}
            </span>
          ))}
          <span ref={pin} className="absolute top-0 left-0">
            <span className="pin">you</span>
          </span>
        </div>
      </div>

      <div className="lg:row-span-2">
        <p aria-live="polite">
          <span className="block text-6xl leading-none font-light tabular-nums md:text-7xl">
            {total > 0 ? `${total} s` : 'None'}
          </span>
          <span className="mt-2 block text-lg text-pretty">
            {total > 0
              ? `of warning ${where}`
              : `${where}: the strong wave gets there before the warning`}
          </span>
        </p>

        {/* the part of the wait in which you would know */}
        <div aria-hidden className="relative mt-5 h-2 overflow-hidden rounded-full bg-surface/15">
          <span
            className="absolute inset-y-0 left-0 bg-surface/70"
            style={{ width: share(Math.min(now, confirmed)) }}
          />
          <span
            className="absolute inset-y-0 right-0 bg-wave-s/35"
            style={{ left: share(confirmed) }}
          />
          <span
            className="absolute inset-y-0 bg-wave-s"
            style={{
              left: share(confirmed),
              right: `calc(100% - ${share(Math.max(now, confirmed))})`,
            }}
          />
        </div>
        <ol className="mt-3">
          {steps.map(({ at, text }) => (
            <li
              key={text}
              className={`flex justify-between gap-4 py-1 transition-colors ${now >= at ? 'text-surface' : 'text-surface/65'}`}
            >
              <span>{text}</span>
              <span className="whitespace-nowrap tabular-nums">{at.toFixed(1)} s</span>
            </li>
          ))}
        </ol>
        <p className="mt-2 flex min-h-10 items-center justify-between gap-4 text-surface/75">
          <span aria-hidden>
            {now >= S
              ? 'It is here.'
              : now < confirmed
                ? `Nobody knows yet, shown ${QUICK} times faster`
                : `${remaining} s left, in real time`}
          </span>
          <button onClick={() => setTurn((n) => n + 1)} className="pill shrink-0 text-surface">
            Again
          </button>
        </p>

        <h2 className="mt-6 font-medium">The quake</h2>
        <div className="mt-2 flex flex-wrap gap-2">
          {quakes.map((q, i) => (
            <button
              key={q.year}
              aria-pressed={i === chosen && depth === q.depth}
              onClick={() => {
                setChosen(i)
                setDepth(q.depth)
                setTurn((n) => n + 1)
              }}
              className="pill tabular-nums"
            >
              {q.year}
              <span className="sr-only">, magnitude {q.magnitude}</span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-sm text-surface/75">
          {depth === quakes[chosen].depth
            ? `Magnitude ${quakes[chosen].magnitude}, ${depth} km deep.`
            : `Under the same place as in ${quakes[chosen].year}, but at ${depth} km instead of ${quakes[chosen].depth}.`}
        </p>
        <label className="mt-3 block">
          <span className="flex justify-between gap-4">
            Depth <span className="tabular-nums">{depth} km</span>
          </span>
          <input
            type="range"
            min={SHALLOWEST}
            max={DEEPEST}
            value={depth}
            onChange={(e) => setDepth(Number(e.target.value))}
            className="slider"
          />
        </label>

        <label className="mt-3 block">
          <span className="block font-medium">Where you are</span>
          <select
            value={spot ? '' : city}
            onChange={(e) => {
              setSpot(undefined)
              setCity(e.target.value)
            }}
            className="pill choice mt-2 w-full"
          >
            {spot && (
              <option value="" disabled>
                The place you pressed on the map
              </option>
            )}
            {real.cities.map((c) => (
              <option key={c.name} value={c.name}>
                {name(c.name)}
              </option>
            ))}
          </select>
          <span className="mt-1.5 block text-sm text-surface/75">
            Or press anywhere on the map.
          </span>
        </label>
      </div>

      <div className="max-w-2xl text-pretty text-surface/80 max-lg:mt-4">
        <p>
          These are arrival times from the standard Earth model, nothing more. The model I trained
          isn’t used here. The warning starts when three neighbouring stations have felt the quake,
          and I used the 17 stations that recorded the one in November 2026, so for the older ones
          this is what would happen today.
        </p>
        <p className="mt-3">
          The magnitude changes how hard it shakes, not when. A real alert would also lose some
          seconds on its way to your phone.
        </p>
      </div>
    </div>
  )
}
