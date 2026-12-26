import { useState } from 'react'
import { Choice, Figure } from './Figure'

/** Change in the shaking error where there is no station, after correcting for soil: [slope from elsewhere, own slope]. */
const changes = [
  ['New Zealand', -0.34, -1.56],
  ['California', 0.11, -0.02],
  ['Italy', -0.26, -0.39],
  ['Chile', 0.65, -0.46],
] as const
const SCALE = 22 // percent of the width for one percent of change

export function Soil() {
  const [slope, setSlope] = useState<'elsewhere' | 'own'>('elsewhere')
  return (
    <Figure caption="Change in the shaking error five seconds in, where there is no station, after correcting the model’s answer for soil type. The dashed line is what I had asked for: 1% less on average.">
      <Choice
        label="Where the soil correction was learned"
        options={[
          ['elsewhere', 'Learned in the other three'],
          ['own', 'Fitted to the region itself'],
        ]}
        value={slope}
        onChange={setSlope}
      />
      <ul className="relative mt-6 space-y-3">
        {changes.map(([region, elsewhere, own]) => {
          const v = slope === 'own' ? own : elsewhere
          return (
            <li
              key={region}
              className="grid grid-cols-[5.75rem_1fr] items-center gap-3 md:grid-cols-[9rem_1fr]"
            >
              <span className="text-[15px] whitespace-nowrap md:text-base">{region}</span>
              <span className="relative block h-8">
                <span className="absolute -inset-y-1.5 left-[46%] w-px bg-mantle/60" />
                <span
                  className="absolute -inset-y-1.5 border-l-2 border-dashed border-orange-deep"
                  style={{ left: `${46 - SCALE}%` }}
                />
                <span
                  className="absolute inset-y-1 bg-blue-deep transition-all duration-500 ease-out"
                  style={{
                    left: `${46 + Math.min(v, 0) * SCALE}%`,
                    width: `${Math.max(Math.abs(v) * SCALE, 0.5)}%`,
                  }}
                />
                <span className="absolute top-1/2 right-0 -translate-y-1/2 tabular-nums">
                  {v > 0 ? '+' : '−'}
                  {Math.abs(v).toFixed(2)}%
                </span>
              </span>
            </li>
          )
        })}
      </ul>
    </Figure>
  )
}
