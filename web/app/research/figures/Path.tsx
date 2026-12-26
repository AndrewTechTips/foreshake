/** The way from recordings to answers, as one picture. On a phone it runs from top to bottom. */
const steps = [
  ['Recordings', 'three components per station, up to the moment of the question'],
  ['One small network', 'turns every station into 128 numbers'],
  [
    'Attention, four layers',
    'stations listen to each other, knowing where each one is and when the wave came',
  ],
  ['Any point on the map', 'asks the stations how hard it will shake there'],
] as const

const waves = [
  'M0 10h26l3-5 4 11 4-14 4 13 4-9 3 5h52',
  'M0 10h42l3-4 4 9 4-12 4 11 4-7 3 3h36',
  'M0 10h60l3-6 4 11 4-13 4 12 4-8 3 4h18',
]

// made up, only to look like a row of different numbers; rounded so the server and the browser agree
const value = (n: number, k: number) =>
  (0.18 + 0.82 * Math.abs(Math.sin(n * 2.3 + k * 1.7) * Math.cos(n * 0.9 + k))).toFixed(2)

export function Path() {
  return (
    <figure className="wide">
      <ol className="grid gap-px overflow-hidden rounded-xl bg-mantle/20 md:grid-cols-4">
        {steps.map(([name, text], i) => (
          <li key={name} className="bg-paper px-5 py-5">
            <svg viewBox="0 0 100 64" className="h-16 w-25 overflow-visible" aria-hidden>
              {i === 0 &&
                waves.map((d, k) => (
                  <path
                    key={d}
                    d={d}
                    transform={`translate(0 ${k * 21})`}
                    className="fill-none stroke-mantle"
                    strokeWidth={1.6}
                    strokeLinejoin="round"
                  />
                ))}
              {i === 1 &&
                [0, 1, 2].map((k) => (
                  <g key={k} transform={`translate(0 ${k * 21 + 4})`}>
                    {Array.from({ length: 16 }, (_, n) => (
                      <rect
                        key={n}
                        x={n * 6.2}
                        width={5}
                        height={12}
                        className="fill-blue-deep"
                        opacity={value(n, k)}
                      />
                    ))}
                  </g>
                ))}
              {i === 2 && (
                <>
                  <path
                    d="M12 50Q30 6 52 20M52 20Q74 0 88 40M12 50Q50 74 88 40M12 50Q24 30 34 14M34 14Q42 10 52 20M34 14Q70 -6 88 40"
                    className="fill-none stroke-blue-deep"
                    strokeWidth={1.6}
                  />
                  {[
                    [12, 50],
                    [34, 14],
                    [52, 20],
                    [88, 40],
                  ].map(([cx, cy]) => (
                    <circle key={cx} cx={cx} cy={cy} r={5} className="fill-mantle" />
                  ))}
                </>
              )}
              {i === 3 && (
                <>
                  <path
                    d="M12 50L58 38M34 14L58 38M88 40L58 38"
                    className="fill-none stroke-orange-deep"
                    strokeWidth={1.6}
                    strokeDasharray="3 3"
                  />
                  {[
                    [12, 50],
                    [34, 14],
                    [88, 40],
                  ].map(([cx, cy]) => (
                    <circle key={cx} cx={cx} cy={cy} r={5} className="fill-mantle" />
                  ))}
                  <circle
                    cx={58}
                    cy={38}
                    r={6.5}
                    className="fill-paper stroke-orange-deep"
                    strokeWidth={2.5}
                  />
                </>
              )}
            </svg>
            <p className="mt-3 leading-snug font-medium">{name}</p>
            <p className="mt-1 text-[15px] leading-snug text-bark-deep">{text}</p>
          </li>
        ))}
      </ol>
    </figure>
  )
}
