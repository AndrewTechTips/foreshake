import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { Footer } from '~/components/Footer'
import { Guard } from '~/components/Guard'
import { Nav } from '~/components/Nav'
import { answerAt, apart, type Off } from '~/data/answer'
import { seek, speeds, tick, toggle, type Player } from '~/data/player'
import { loadQuake, once, type QuakeData } from '~/data/quake'
import { replayOf, replays, type Replay } from '~/data/replays'
import { useMagnet } from '~/lib/magnet'
import { useSmall, useStill } from '~/lib/media'
import { page } from '~/lib/page'
import { FASTER, listen, type Sound } from '~/lib/sound'
import { placeLabels, type Label } from '~/replay/labels'
import { readMoment, writeMoment } from '~/replay/moment'
import { Magnitude } from '~/replay/Magnitude'
import { Recordings, type RecordingsHandle } from '~/replay/Recordings'
import type { Controls, Projection } from '~/scene/earth'
import { KM } from '~/scene/place'
import { loadRelief, type Relief } from '~/scene/relief'
import { still as base, type Shot } from '~/scene/shot'
import type { Route } from './+types/replay'

const scene = () => import('~/scene/EarthScene')
const EarthScene = memo(lazy(scene))

export const meta = ({ params }: Route.MetaArgs) => {
  const { slug, place, date } = replayOf(params.quake)
  return page(
    `${place}, ${date}, replayed | Foreshake`,
    `The ${place} earthquake of ${date}, second by second: what the stations recorded and what the model said at every moment.`,
    {
      file: `cards/${slug}.jpg`,
      alt: `The waves of the ${place} earthquake of ${date} crossing the map`,
    },
  )
}

const english: Record<string, string> = { București: 'Bucharest' }
const name = (city: string) => english[city] ?? city

type Loaded = { replay: Replay; data: QuakeData; relief?: Relief }

export default function ReplayPage() {
  const replay = replayOf(useParams().quake)
  const [loaded, setLoaded] = useState<Loaded>()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let gone = false
    setFailed(false)
    scene().catch(() => {}) // asked for together with the data, not after it; the Guard deals with a failure
    Promise.all([
      loadQuake(replay.file),
      replay.relief ? loadRelief(replay.relief).catch(() => undefined) : undefined,
    ])
      .then(([data, relief]) => !gone && setLoaded({ replay, data, relief }))
      .catch(() => !gone && setFailed(true))
    return () => {
      gone = true
    }
  }, [replay, attempt])

  return (
    <div className="flex min-h-svh flex-col">
      <Nav />
      <main>
        <Chooser />
        {failed ? (
          <div className="px-5 py-24 text-center">
            <p className="text-lg">The recordings of this quake didn’t load.</p>
            <button className="pill mt-5" onClick={() => setAttempt((n) => n + 1)}>
              Load them again
            </button>
          </div>
        ) : loaded ? (
          <Stage key={loaded.replay.slug} {...loaded} />
        ) : (
          <Waiting replay={replay} />
        )}
      </main>
      <Footer />
    </div>
  )
}

function Chooser() {
  const current = replayOf(useParams().quake)
  const bar = useRef<HTMLElement>(null)
  const before = useRef<[left: number, width: number]>(undefined)
  // on a phone the list is wider than the screen
  useEffect(() => {
    const chosen = bar.current!.querySelector<HTMLElement>('[aria-current]')!
    bar.current!.scrollTo({
      left: chosen.offsetLeft - parseFloat(getComputedStyle(bar.current!).paddingLeft),
      behavior: 'smooth',
    })
    // the line under the quake slides over from the one before
    const line = chosen.lastElementChild as HTMLElement
    const [left, width] = [chosen.offsetLeft, chosen.offsetWidth]
    const from = before.current
    before.current = [left, width]
    if (from && !matchMedia('(prefers-reduced-motion: reduce)').matches)
      line.animate(
        [{ transform: `translateX(${from[0] - left}px) scaleX(${from[1] / width})` }, {}],
        { duration: 450, easing: 'cubic-bezier(0.5, 0, 0.2, 1)' },
      )
  }, [current])
  return (
    <nav ref={bar} aria-label="Quakes" className="no-bar relative overflow-x-auto px-5 md:px-12">
      <ul className="flex w-max gap-6 md:gap-9">
        {replays.map((r) => (
          <li key={r.slug}>
            <Link
              to={`/replay/${r.slug}`}
              preventScrollReset
              replace
              aria-current={r === current ? 'page' : undefined}
              className={`block pt-2 transition-colors ${r === current ? '' : 'text-surface/70 hover:text-surface'}`}
            >
              <span className="block font-medium">{r.place}</span>
              <span className="block text-sm whitespace-nowrap">{r.date}</span>
              <span
                className={`mt-2 block h-0.5 origin-left ${r === current ? 'bg-wave-p' : ''}`}
              />
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

const grid = 'mt-4 lg:grid lg:grid-cols-[17rem_minmax(0,1fr)_19rem] lg:gap-x-8 lg:px-12'
const picture =
  'relative h-[36svh] min-h-56 overflow-hidden lg:h-[calc(100svh-25rem)] lg:min-h-72 lg:rounded-lg'

/** The page before the recordings arrive. Everything already stands where it will stay. */
function Waiting({ replay }: { replay: Replay }) {
  return (
    <div className={grid}>
      <div className="max-lg:contents lg:order-2">
        <div>
          <p className={`${picture} grid place-items-center text-surface/70`}>
            Loading the recordings…
          </p>
          <div className="h-18" />
        </div>
        <div className="h-45 md:h-52" />
      </div>
      <section className="px-5 pt-4 md:px-12 lg:order-1 lg:px-0 lg:pt-0">
        <About replay={replay} />
      </section>
      <section className="min-h-svh px-5 pt-9 md:px-12 lg:order-3 lg:px-0 lg:pt-0">
        <h2 className="font-medium">Seconds until the strong wave</h2>
      </section>
    </div>
  )
}

function About({ replay }: { replay: Replay }) {
  return (
    <>
      <h1 className="sharp text-3xl leading-tight font-semibold">
        {replay.place}, {replay.magnitude}
      </h1>
      <p className="mt-1 text-surface/80">
        {replay.date}, {replay.depth} km deep
      </p>
      <p className="mt-3 text-[15px] leading-relaxed text-pretty text-surface/85">{replay.note}</p>
    </>
  )
}

function Stage({ replay, data, relief }: Loaded) {
  const { quake } = data
  const small = useSmall()
  const still = useStill()
  const cities = useMemo(() => {
    const { block } = replay
    const inside = (c: { lat: number; lon: number }) =>
      Math.abs(c.lat - block.lat) * 1.1119 < block.length / 2 &&
      Math.abs(c.lon - block.lon) * 1.1119 * Math.cos((block.lat * Math.PI) / 180) < block.width / 2
    return quake.cities
      .map((c, i) => ({ ...c, i }))
      .filter(inside)
      .sort((a, b) => a.S - b.S)
  }, [quake, replay])
  const end = Math.ceil(quake.t0 + Math.max(...cities.map((c) => c.S)) + 6)

  // an address can name a second and a switched off station; then the replay waits there
  const [asked] = useState(() => readMoment(window.location.search))
  const player = useRef<Player>({
    seconds: Math.min(asked.seconds ?? quake.t0 + (still ? 5 : -2), end),
    playing: !still && asked.seconds === undefined,
    speed: 1,
    end,
  })
  const [now, setNow] = useState(player.current.seconds)
  const [playing, setPlaying] = useState(player.current.playing)
  const [speed, setSpeed] = useState(1)
  const [off, setOff] = useState<number | undefined>(() => {
    const found = quake.stations.findIndex((s) => s.name === asked.off)
    return found < 0 ? undefined : found
  })
  const [listening, setListening] = useState(false)
  const [copied, setCopied] = useState(false)
  const sound = useRef<Sound>(undefined)
  const loud = quake.stations.findIndex((s) => s.name === replay.sound)
  const [answers, setAnswers] = useState<Off>()
  const [view, setView] = useState(true)
  const recordings = useRef<RecordingsHandle>(null)
  const controls = useRef<Partial<Controls>>({})
  const labels = useRef<(HTMLElement | null)[]>([])
  const play = useMagnet<HTMLButtonElement>()

  useEffect(() => {
    once(`${replay.file}_off.json`, (a) => a.json() as Promise<Off>)
      .then(setAnswers)
      .catch(() => {}) // the buttons stay disabled
  }, [replay.file])

  const heardFrom = quake.t0 + quake.stations[loud].P - 2 // where the sound file starts

  const show = useCallback(() => {
    const { seconds } = player.current
    recordings.current?.draw(seconds)
    controls.current.wake?.()
    setNow(Math.round(seconds * 10) / 10)
  }, [])

  useEffect(() => {
    show()
    if (!playing) return
    let [frame, before] = [0, performance.now()]
    const step = (t: number) => {
      const { current: p } = player
      // while it is listened to, the picture follows the sound
      if (sound.current) p.seconds = Math.min(heardFrom + sound.current.heard(), end)
      else tick(p, Math.min((t - before) / 1000, 0.1))
      before = t
      show()
      if (player.current.playing) frame = requestAnimationFrame(step)
      else setPlaying(false)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [playing, show, end, heardFrom])

  const press = useCallback(() => {
    if (sound.current) return sound.current.stop()
    toggle(player.current)
    setPlaying(player.current.playing)
  }, [])

  const hear = async () => {
    if (listening) {
      left.current = true // in case it is still loading
      return sound.current?.stop()
    }
    left.current = false
    setListening(true)
    player.current.playing = false
    setPlaying(false)
    const over = () => {
      sound.current = undefined
      player.current.playing = false
      setListening(false)
      setPlaying(false)
    }
    try {
      const file = once(`${replay.file}_sound.bin`, (a) => a.arrayBuffer())
      sound.current = await listen(file, over)
      if (left.current) return sound.current.stop()
      player.current.playing = true
      setPlaying(true)
    } catch {
      over()
    }
  }
  const left = useRef(false)
  useEffect(() => {
    left.current = false
    return () => {
      left.current = true
      sound.current?.stop()
    }
  }, [])

  // when it stands still, the address in the browser is the address of that second
  const station = off === undefined ? undefined : quake.stations[off].name
  const here = (seconds?: number) => writeMoment({ seconds, off: station })
  const kept = here(playing || listening || now >= end ? undefined : now)
  useEffect(() => {
    const later = setTimeout(() => {
      if (window.location.search !== kept)
        window.history.replaceState(window.history.state, '', window.location.pathname + kept)
    }, 300)
    return () => clearTimeout(later)
  }, [kept])
  const copy = async () => {
    const page = `${import.meta.env.BASE_URL}replay/${replay.slug}/${here(player.current.seconds)}`
    try {
      await navigator.clipboard.writeText(new URL(page, window.location.origin).href)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      window.prompt('The address of this second:', new URL(page, window.location.origin).href)
    }
  }

  // space plays and pauses from anywhere, unless a control has it
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || (e.target as HTMLElement).closest('button, a, summary')) return
      e.preventDefault()
      press()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [press])

  const without = off === undefined ? undefined : answers?.[quake.stations[off].name]
  const answer = answerAt(quake, now, without)
  const start = without ?? quake
  const confirmed = start.confirmed === null ? Infinity : start.t0 + start.confirmed
  const believed = without !== null && now >= confirmed

  const deep = data.travel.depths.at(-1)! * KM
  const wide = Math.max(replay.block.width, replay.block.length) / 6.1
  const shoot = useCallback(
    () => ({
      shot: {
        ...base,
        seconds: player.current.seconds,
        turn: 0.28,
        tilt: 0.46,
        away: 6.7 * wide,
        height: 0.12 - 0.5 * deep,
      },
      moving: false,
    }),
    [wide, deep],
  )
  const guess = useCallback(
    (seconds: number) => answerAt(quake, seconds, without)?.place,
    [quake, without],
  )
  const onFrame = useCallback(
    (_: Shot, projection: Projection) => {
      const shown: Label[] = []
      // the big ones first, so they win when two names would touch
      for (const c of [...cities].sort((a, b) => a.i - b.i)) {
        const element = labels.current[c.i]
        if (element) shown.push({ element, lat: c.lat, lon: c.lon })
      }
      placeLabels(shown, projection)
    },
    [cities],
  )
  const pick = useCallback(
    (station: number) => answers && setOff((o) => (o === station ? undefined : station)),
    [answers],
  )

  return (
    <div className={grid}>
      {/* on a phone the view and the clock stay on top while the rest scrolls under them */}
      <div className="max-lg:contents lg:order-2">
        <div className="top-0 z-10 bg-mantle [@media(min-height:600px)]:max-lg:sticky">
          <div className={picture}>
            {view ? (
              <Guard onFail={() => setView(false)}>
                <Suspense>
                  <EarthScene
                    {...{ data, relief, shoot, onFrame, controls, off, guess, small, still }}
                    block={replay.block}
                    onPick={pick}
                    jolt={quake.t0 + quake.cities[0].S} // Bucharest or Anchorage
                  />
                </Suspense>
              </Guard>
            ) : (
              <p className="grid h-full place-items-center px-6 text-center text-surface/70">
                The 3D view couldn’t start on this device. The recordings and the answers below
                still play.
              </p>
            )}
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 overflow-hidden text-[13px] font-medium"
            >
              {cities.map((c) => (
                <span
                  key={c.name}
                  ref={(element) => {
                    labels.current[c.i] = element
                  }}
                  className="city-label opacity-0"
                >
                  {name(c.name)}
                </span>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-4 px-5 pt-3 pb-3 md:px-12 lg:px-0">
            <button
              ref={play}
              onClick={press}
              aria-label={playing ? 'Pause' : now >= end ? 'Play again' : 'Play'}
              className="grid size-12 shrink-0 place-items-center rounded-full bg-surface text-mantle"
            >
              <svg viewBox="0 0 20 20" className="size-5 fill-current" aria-hidden>
                {playing ? (
                  <path d="M4 3h4v14H4zM12 3h4v14h-4z" />
                ) : (
                  <path d="M5 2.6v14.8a.6.6 0 0 0 .92.5l11.3-7.4a.6.6 0 0 0 0-1L5.92 2.1A.6.6 0 0 0 5 2.6z" />
                )}
              </svg>
            </button>
            <p className="text-3xl font-light whitespace-nowrap tabular-nums" aria-hidden>
              {now.toFixed(1)} s
            </p>
            <p className="text-sm leading-tight">
              <span aria-hidden className="block text-surface/70">
                after the quake
              </span>
              {stateOf()}
            </p>
            <button
              onClick={() => {
                const next = speeds[(speeds.indexOf(speed) + 1) % speeds.length]
                player.current.speed = next
                setSpeed(next)
              }}
              aria-label={`Speed: ${speed} times. Change it`}
              className="pill ml-auto shrink-0 tabular-nums"
            >
              {speed}×
            </button>
          </div>
        </div>
        <div className="px-5 pb-4 md:px-12 lg:px-0">
          <div>
            <Recordings
              {...{ data, end, off }}
              loud={listening ? loud : undefined}
              handle={recordings}
              onSeek={(seconds) => {
                sound.current?.stop()
                sound.current = undefined
                seek(player.current, seconds)
                show()
              }}
            />
          </div>
          <p className="mt-2 text-[13px] text-surface/70">
            One line per station, the closest on top. <span className="text-[#8fd0e6]">Blue</span>{' '}
            marks the first wave, <span className="text-[#ff9a66]">orange</span> the strong one.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button onClick={hear} className="pill">
              {listening ? 'Stop the sound' : `Listen to ${replay.sound}, ${FASTER} times faster`}
            </button>
            <button onClick={copy} className="pill" aria-live="polite">
              {copied ? 'Copied' : 'Copy a link to this second'}
            </button>
          </div>
        </div>
      </div>

      <section aria-label="The answer" className="px-5 pt-4 md:px-12 lg:order-1 lg:px-0 lg:pt-0">
        <About replay={replay} />

        <h2 className="mt-7 font-medium">Magnitude</h2>
        <dl className="mt-1 grid grid-cols-[auto_1fr] items-baseline gap-x-4">
          <dt className="text-wave-p">Model</dt>
          <dd className="text-4xl font-light tabular-nums">
            {answer ? (
              <>
                {answer.magnitude.toFixed(1)}{' '}
                <span className="text-lg text-surface/70">± {answer.sigma.toFixed(1)}</span>
              </>
            ) : (
              <span className="text-lg text-surface/70">
                {without === null ? 'no answer' : 'listening'}
              </span>
            )}
          </dd>
          <dt className="text-[#ddb468]">Classical</dt>
          <dd className="text-xl font-light tabular-nums">
            {answer && !without ? (
              quake.mag_classical[quake.times.indexOf(answer.after)].toFixed(1)
            ) : (
              <span className="text-base text-surface/70">
                {off === undefined ? 'listening' : 'only with all stations on'}
              </span>
            )}
          </dd>
        </dl>
        <Magnitude {...{ quake, without }} after={now - start.t0 || 0} />
        <p className="mt-1 text-[13px] text-pretty text-surface/70">
          Seconds since the first detection. The dotted line is the final magnitude, the pale band
          should hold it nine times out of ten.
        </p>

        <h2 className="mt-7 font-medium">Place</h2>
        <p className="mt-1 text-surface/85">
          {answer
            ? `${Math.round(apart({ lat: answer.place[0], lon: answer.place[1] }, quake))} km from the true epicentre, ${Math.round(answer.place[2])} km deep. The ring shows it, the glow is where it really was.`
            : 'The model needs one second of signal before it says anything.'}
        </p>
      </section>

      <section aria-label="Cities" className="px-5 pt-9 md:px-12 lg:order-3 lg:px-0 lg:pt-0">
        <h2 className="font-medium">Seconds until the strong wave</h2>
        <ul className="mt-2">
          {cities.map((c) => {
            const arrives = quake.t0 + c.S
            const left = arrives - now
            const late = confirmed >= arrives
            const share = believed ? Math.min(Math.max(left / (arrives - confirmed), 0), 1) : 0
            const expected = answer?.cities[c.i]
            // the measured value appears when the ground there shook the most
            const near = quake.stations.find((s) => s.name === c.near_station)
            const measured = near && c.measured_near !== null && now >= quake.t0 + near.peak_at
            return (
              <li key={c.name} className="relative border-t border-surface/15 py-2">
                <span
                  aria-hidden
                  className="absolute -top-px left-0 h-px w-full origin-left bg-[#ff9a66]"
                  style={{ transform: `scaleX(${late ? 0 : share})` }}
                />
                <span className="flex items-baseline justify-between gap-3">
                  <span className="font-medium">{name(c.name)}</span>
                  <span className={`tabular-nums ${left > 0 ? '' : 'text-[#ff9a66]'}`}>
                    {left <= 0
                      ? 'arrived'
                      : late && believed
                        ? 'too close'
                        : believed
                          ? Math.ceil(left)
                          : ''}
                  </span>
                </span>
                <span className="flex justify-between gap-3 text-[13px] text-surface/70 tabular-nums">
                  <span>
                    {expected === undefined
                      ? `${Math.round(c.distance)} km from the epicentre`
                      : `expects ${cm(expected)}`}
                  </span>
                  {measured && <span className="appear">{cm(c.measured_near!)} measured</span>}
                </span>
              </li>
            )
          })}
        </ul>
        <p className="mt-2 border-t border-surface/15 pt-2 text-[13px] text-pretty text-surface/70">
          The countdown starts when three stations agree. Shaking is the peak ground acceleration.
          The measured value comes from the nearest station, if there is one within 15 km, and
          appears at the moment it was recorded.
        </p>
      </section>

      <section
        aria-label="Stations"
        className="px-5 pt-9 md:px-12 lg:order-4 lg:col-span-3 lg:px-0 lg:pt-10"
      >
        <h2 className="sharp text-2xl font-semibold">Switch a station off</h2>
        <p className="mt-2 max-w-2xl text-pretty text-surface/85">
          I ran the model again without each of them, one at a time. Pick one here or tap it on the
          map, and everything above changes to what it would have said.
        </p>
        <ul className="mt-4 flex flex-wrap gap-2">
          {quake.stations.map((s, i) => (
            <li key={s.name}>
              <button
                aria-pressed={off === i}
                disabled={!answers}
                onClick={() => pick(i)}
                className="pill"
              >
                {s.name}
              </button>
            </li>
          ))}
        </ul>
        <p aria-live="polite" className="mt-4 min-h-14 max-w-2xl text-pretty">
          {difference()}
        </p>
      </section>
    </div>
  )

  function stateOf() {
    if (without === null) return 'not enough stations left'
    if (now < start.t0) return 'the wave is still underground'
    if (!believed) return 'first station, not confirmed yet'
    return now < quake.t0 + cities[0].S ? 'confirmed by three stations' : 'the strong wave is out'
  }

  function difference() {
    if (off === undefined) return ''
    const station = quake.stations[off].name
    if (without === null)
      return `Without ${station} there are only ${quake.stations.length - 1} stations left and the quake goes undetected.`
    if (!without) return ''
    const five = quake.times.indexOf(5)
    const later = without.t0 + (without.confirmed ?? Infinity) - quake.t0 - quake.confirmed
    const delay =
      without.confirmed === null
        ? 'Three stations never agree, so there is no warning at all.'
        : later > 0.05
          ? `The confirmation comes ${later.toFixed(1)} seconds later.`
          : 'The confirmation comes at the same moment.'
    return `Without ${station}: magnitude ${without.mag_pred[five].toFixed(1)} after five seconds instead of ${quake.mag_pred[five].toFixed(1)}. ${delay}`
  }
}

const cm = (v: number) => `${v < 10 ? v.toFixed(1) : Math.round(v)} cm/s²`
