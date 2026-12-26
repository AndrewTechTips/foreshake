import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Footer } from '~/components/Footer'
import { Nav } from '~/components/Nav'
import { Lines } from '~/guess/Lines'
import { loadGuesses, miss, score, shuffled, type Guessed } from '~/guess/quakes'
import { HIGHEST, Key, LOWEST, Scale } from '~/guess/Scale'
import { page } from '~/lib/page'

export const meta = () =>
  page(
    'Guess the magnitude | Foreshake',
    'Ten real earthquakes, five seconds of recording from each. Say how big they were, then see what the model said.',
  )

type Loaded = Awaited<ReturnType<typeof loadGuesses>>

const day = new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' })
const when = (quake: Guessed) => day.format(new Date(`${quake.time}Z`))
const country = { romania: 'Romania', alaska: 'Alaska' }

export default function Guess() {
  const [loaded, setLoaded] = useState<Loaded>()
  const [failed, setFailed] = useState(false)
  const load = () => {
    setFailed(false)
    loadGuesses()
      .then(setLoaded)
      .catch(() => setFailed(true))
  }
  useEffect(load, [])

  return (
    <div className="flex min-h-svh flex-col">
      <Nav />
      <main className="mx-auto w-full max-w-[60rem] px-5 pt-6 md:px-12 md:pt-10">
        <h1 className="sharp text-3xl leading-[1.08] font-semibold text-balance md:text-5xl">
          Five seconds. How big was it?
        </h1>
        <p className="mt-3 max-w-2xl text-pretty text-surface/85 md:text-lg">
          You see the first seconds of a real recording, and the model answered from the same ones.
          Strong shaking can mean a large quake or only a near one, so look at the distances too.
        </p>
        {failed ? (
          <p className="mt-10">
            The recordings didn’t load.{' '}
            <button onClick={load} className="underline-link cursor-pointer py-1">
              Try again
            </button>
          </p>
        ) : loaded ? (
          <Game {...loaded} />
        ) : (
          <p className="mt-10 min-h-96 text-surface/70">Loading the recordings…</p>
        )}
      </main>
      <Footer />
    </div>
  )
}

function Game({ set, lines }: Loaded) {
  const [order, setOrder] = useState(() => shuffled(set.quakes.length))
  const [said, setSaid] = useState<number[]>([])
  const [round, setRound] = useState(0)
  const [value, setValue] = useState(5)
  const top = useRef<HTMLDivElement>(null)
  const next = useRef<HTMLButtonElement>(null)
  const open = said.length > round
  const over = round === order.length

  useEffect(() => {
    if (open) next.current?.focus({ preventScroll: true })
  }, [open])

  if (over)
    return (
      <Result
        quakes={order.map((i) => set.quakes[i])}
        said={said}
        again={() => {
          setOrder(shuffled(set.quakes.length))
          setSaid([])
          setRound(0)
          setValue(5)
        }}
      />
    )

  const quake = set.quakes[order[round]]
  const [you, model] = open ? [miss(quake, said[round]), miss(quake, quake.model)] : [0, 0]
  return (
    <div ref={top} className="mt-7 md:mt-10">
      <h2 className="mb-2 font-medium">
        Recording {round + 1} of {order.length}
      </h2>
      <Lines key={round} quake={quake} lines={lines[order[round]]} open={open} />
      <div className="mt-6 min-h-64">
        {open ? (
          <div className="appear">
            <Scale quake={quake} said={said[round]} />
            <Key />
            <p aria-live="polite" className="mt-4 text-lg text-pretty md:text-xl">
              Magnitude {quake.magnitude.toFixed(1)}. You said {said[round].toFixed(1)}, the model{' '}
              {quake.model.toFixed(1)}.{' '}
              {you < model
                ? 'You were closer.'
                : you > model
                  ? 'The model was closer.'
                  : you === 0
                    ? 'Both exactly right.'
                    : 'Equally far off.'}
            </p>
            <p className="mt-1 text-surface/75">
              {country[quake.region]}, {when(quake)}, {quake.depth} km deep.
            </p>
            <button
              ref={next}
              onClick={() => {
                setRound(round + 1)
                setValue(5)
              }}
              className="pill mt-5 border-surface bg-surface text-mantle"
            >
              {round + 1 < order.length ? 'Next recording' : 'See how you did'}
            </button>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              setSaid([...said, value])
            }}
          >
            <div className="flex items-baseline justify-between gap-4">
              <label htmlFor="magnitude" className="font-medium">
                Your guess
              </label>
              <output htmlFor="magnitude" className="text-5xl font-light tabular-nums">
                {value.toFixed(1)}
              </output>
            </div>
            <input
              id="magnitude"
              type="range"
              min={LOWEST}
              max={HIGHEST}
              step={0.1}
              value={value}
              onChange={(e) => setValue(Number(e.target.value))}
              className="slider"
            />
            <div
              aria-hidden
              className="flex justify-between text-[13px] text-surface/70 tabular-nums"
            >
              <span>{LOWEST}, hardly felt</span>
              <span>{HIGHEST}, Vrancea in 1977</span>
            </div>
            <button className="pill mt-5 border-surface bg-surface text-mantle">
              That’s my answer
            </button>
          </form>
        )}
      </div>
    </div>
  )
}

function Result({ quakes, said, again }: { quakes: Guessed[]; said: number[]; again: () => void }) {
  const { you, model, closer, level } = score(quakes, said)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus({ preventScroll: true }), [])
  return (
    <section className="mt-8 md:mt-12">
      <h2
        ref={heading}
        tabIndex={-1}
        className="sharp text-2xl leading-tight font-semibold text-balance outline-none md:text-4xl"
      >
        You were off by {you.toFixed(2)} on average, the model by {model.toFixed(2)}
      </h2>
      <p className="mt-3 max-w-2xl text-pretty text-surface/85">
        You were closer {closer === 1 ? 'once' : `${closer} times`} out of {quakes.length}
        {level ? `, and it was a draw ${level === 1 ? 'once' : `${level} times`}` : ''}.
      </p>
      <div className="mt-6">
        <Key />
        <ul className="mt-2">
          {quakes
            .map((quake, i) => ({ quake, said: said[i] }))
            .sort((a, b) => a.quake.magnitude - b.quake.magnitude)
            .map(({ quake, said }) => (
              <li
                key={quake.time}
                className="grid grid-cols-[6.5rem_1fr] items-center gap-x-4 border-t border-surface/15 py-1.5 md:grid-cols-[15rem_1fr]"
              >
                <span className="text-[13px] leading-tight md:text-[15px]">
                  <b className="font-medium">{quake.magnitude.toFixed(1)}</b>{' '}
                  {country[quake.region]}
                  <span className="text-surface/70 max-md:block">
                    {' '}
                    {quake.time.slice(0, 4)}
                    <span className="sr-only">
                      : you said {said.toFixed(1)}, the model {quake.model.toFixed(1)}
                    </span>
                  </span>
                </span>
                <Scale quake={quake} said={said} />
              </li>
            ))}
        </ul>
      </div>
      <button onClick={again} className="pill mt-6 border-surface bg-surface text-mantle">
        Play again
      </button>
      <p className="mt-8 max-w-2xl text-pretty text-surface/75">
        The ten were drawn at random from the two final tests, two from each half unit of magnitude
        and two from 6 up, out of those that at least four stations felt within five seconds. The
        model did a little better on them than usual: over all the test quakes from magnitude 4 up
        it misses by 0.29. The largest ones it gets wrong by much more, and{' '}
        <Link to="/research/big-quakes-start-small" viewTransition className="underline-link">
          one of the notes
        </Link>{' '}
        is about why.
      </p>
    </section>
  )
}
