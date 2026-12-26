import { useEffect, useRef, useState } from 'react'

type Condition = {
  asked: string
  got: string
  met: boolean
  /** The ends of the scale, and the part of it that counts as passing. To the right is always better or higher. */
  scale: [number, number]
  passes: [number, number]
  /** Where a result would be that changes nothing; the dots come from there. */
  from: number
  /** The result, with how far it could move with other quakes. */
  results: { at: number; range?: [number, number] }[]
  ticks: [number, string][]
}

const error = {
  scale: [0, 50],
  passes: [10, 50],
  from: 0,
  ticks: [
    [0, '0'],
    [10, '10% less'],
    [50, 'half the error'],
  ],
} satisfies Partial<Condition>

const intervals = {
  asked: '90% intervals that hold the truth 85 to 95% of the time',
  scale: [80, 100],
  passes: [85, 95],
  from: 80,
  ticks: [
    [80, '80%'],
    [85, '85%'],
    [95, '95%'],
    [100, 'always'],
  ],
} satisfies Partial<Condition>

const tests: { country: string; conditions: Condition[] }[] = [
  {
    country: 'Romania',
    conditions: [
      {
        ...error,
        asked: 'Shaking error at least 10% below the classical method’s',
        got: '43% below',
        met: true,
        results: [{ at: 43, range: [41, 46] }],
      },
      {
        ...error,
        asked: 'The same for each of the five networks on its own',
        got: '39 to 44% below',
        met: true,
        results: [42.2, 41.2, 43.6, 38.5, 42].map((at) => ({ at })),
      },
      { ...intervals, got: '97%, too cautious', met: false, results: [{ at: 97 }] },
    ],
  },
  {
    country: 'Alaska, quakes deeper than 60 km',
    conditions: [
      {
        ...error,
        asked: 'Shaking error at least 10% below the classical method’s',
        got: '37% below at 5 s, 24% at 10 s',
        met: true,
        results: [
          { at: 36.5, range: [34, 39] },
          { at: 24, range: [21, 26] },
        ],
      },
      {
        asked: 'Less error than a small network that sees one station at a time',
        got: 'a tie',
        met: false,
        scale: [-5, 5],
        passes: [0, 5],
        from: -5,
        results: [{ at: -0.7, range: [-3, 1] }],
        ticks: [
          [-5, '5% more'],
          [0, 'the same'],
          [5, '5% less'],
        ],
      },
      { ...intervals, got: '93%', met: true, results: [{ at: 93 }] },
    ],
  },
]

/** What was asked of the model before each test, and where it ended up. */
export function Conditions() {
  return (
    <div>
      <div className="mt-10 grid gap-12 md:mt-14 md:grid-cols-2 md:gap-16">
        {tests.map(({ country, conditions }) => (
          <div key={country}>
            <h3 className="text-xl font-medium">{country}</h3>
            <ul className="mt-1">
              {conditions.map((c) => (
                <Row key={c.asked} {...c} />
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="mt-6 max-w-2xl text-sm text-pretty text-surface/75">
        The lighter part of each scale is what would have passed. A line through a dot shows how far
        the result could move with other quakes, nineteen times out of twenty.
      </p>
    </div>
  )
}

function Row({ asked, got, met, scale, passes, from, results, ticks }: Condition) {
  const row = useRef<HTMLLIElement>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        setSeen(true)
        watch.disconnect()
      },
      { rootMargin: '0px 0px -12% 0px' },
    )
    watch.observe(row.current!)
    return () => watch.disconnect()
  }, [])
  const on = (value: number) => ((value - scale[0]) / (scale[1] - scale[0])) * 100
  const colour = met ? 'bg-wave-p' : 'bg-wave-s'
  return (
    <li ref={row} className="pt-6">
      <p className="text-pretty text-surface/80">{asked}</p>
      <p className={`mt-0.5 text-lg ${met ? 'text-wave-p' : 'text-[#ff9a66]'}`}>
        {met ? 'Met' : 'Not met'}: {got}
      </p>
      <div aria-hidden className="mt-3">
        <div className="relative h-8 overflow-x-clip">
          <span className="absolute inset-x-0 top-1/2 h-px bg-surface/35" />
          <span
            className="absolute inset-y-0 border-x border-surface/50 bg-surface/15"
            style={{ left: `${on(passes[0])}%`, right: `${100 - on(passes[1])}%` }}
          />
          {results.map(({ at, range }, i) => (
            // as wide as the scale, so moving it by a share of itself is moving along the scale
            <span
              key={at}
              className={`absolute inset-0 ${seen ? 'lands' : ''}`}
              style={
                {
                  transform: `translateX(${on(at)}%)`,
                  '--from': `${on(from)}%`,
                  animationDelay: `${i * 90}ms`,
                } as React.CSSProperties
              }
            >
              {range && (
                <span
                  className={`absolute top-1/2 h-0.5 -translate-y-1/2 ${colour}`}
                  style={{
                    left: `${on(range[0]) - on(at)}%`,
                    width: `${on(range[1]) - on(range[0])}%`,
                  }}
                />
              )}
              <span
                className={`absolute top-1/2 left-0 size-3 -translate-1/2 rounded-full ring-2 ring-mantle ${colour}`}
              />
            </span>
          ))}
        </div>
        <div className="relative mt-1.5 h-5 text-[13px] text-surface/75 tabular-nums">
          {ticks.map(([value, text], i) => (
            <span
              key={text}
              className={`absolute whitespace-nowrap ${i === 0 ? '' : i === ticks.length - 1 ? '-translate-x-full' : '-translate-x-1/2'}`}
              style={{ left: `${on(value)}%` }}
            >
              {text}
            </span>
          ))}
        </div>
      </div>
    </li>
  )
}
