import { useState } from 'react'
import { Choice, Figure } from './Figure'

/** Mean shaking error (log10) of two trainings together, from the second round of the comparison. */
const errors = {
  at: {
    3: [0.569, 0.474, 0.46, 0.452],
    5: [0.559, 0.414, 0.392, 0.375],
    10: [0.564, 0.374, 0.337, 0.311],
  },
  none: {
    3: [0.559, 0.488, 0.495, 0.501],
    5: [0.548, 0.431, 0.43, 0.436],
    10: [0.553, 0.39, 0.385, 0.388],
  },
}
const kinds = [
  ['Classical method', '#7d560f'],
  ['Plain attention', '#7b8872'],
  ['With physics', '#ab400c'],
  ['Learns by itself', '#1c627c'],
] as const
const [LOW, HIGH] = [0.3, 0.58]
const share = (v: number) => ((v - LOW) / (HIGH - LOW)) * 100

export function Attention() {
  const [where, setWhere] = useState<'at' | 'none'>('at')
  return (
    <Figure caption="Mean error of the predicted shaking, in log10 units, on 1,130 quakes from regions left out of training. Further left is better. These are early versions, trained on a small set.">
      <Choice
        label="Where the shaking is predicted"
        options={[
          ['at', 'At a station'],
          ['none', 'Where there is no station'],
        ]}
        value={where}
        onChange={setWhere}
      />
      <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-1 text-[15px]">
        {kinds.map(([name, colour]) => (
          <li key={name} className="flex items-center gap-2">
            <span className="size-3 rounded-full" style={{ background: colour }} />
            {name}
          </li>
        ))}
      </ul>
      <div className="mt-6 mr-3">
        {([3, 5, 10] as const).map((t) => (
          <div key={t} className="mt-7 first:mt-0">
            <p className="text-[15px]">after {t} seconds</p>
            <div className="relative mt-2 h-9">
              <div className="absolute inset-x-0 top-1/2 h-px bg-mantle/25" />
              {errors[where][t].map((v, i) => (
                <span
                  key={kinds[i][0]}
                  className="absolute top-1/2 -mt-[9px] -ml-[9px] size-[18px] rounded-full ring-2 ring-paper transition-[left] duration-500 ease-out"
                  style={{ left: `${share(v)}%`, background: kinds[i][1] }}
                >
                  <span className="sr-only">
                    {kinds[i][0]}: {v}
                  </span>
                </span>
              ))}
            </div>
          </div>
        ))}
        <div aria-hidden className="relative mt-1 h-6 text-sm tabular-nums">
          {[0.3, 0.4, 0.5].map((v) => (
            <span key={v} className="absolute -translate-x-1/2" style={{ left: `${share(v)}%` }}>
              {v}
            </span>
          ))}
        </div>
      </div>
    </Figure>
  )
}
