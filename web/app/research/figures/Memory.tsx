import { useState } from 'react'
import { Figure } from './Figure'
import { lost, useData } from './useData'

type Data = { station: { lat: number; lon: number; quakes: [number, number][] } }
const [W, H, LEFT] = [640, 300, 52]
const [LOW, HIGH] = [-0.35, 1.75] // log10 of how many times harder the station shook than predicted
const y = (v: number) => 10 + ((HIGH - Math.min(Math.max(v, LOW), HIGH)) / (HIGH - LOW)) * (H - 20)
const times = (v: number) => (10 ** v).toFixed(1)

export function Memory() {
  const { data, failed } = useData<Data>('note_memory.json')
  const [seen, setSeen] = useState(30)
  const quakes = data?.station.quakes ?? []
  const x = (i: number) => LEFT + ((i + 0.5) / Math.max(quakes.length, 1)) * (W - LEFT)
  const learned = quakes[Math.min(seen, quakes.length - 1)]?.[1] ?? 0
  return (
    <Figure caption="One station in the hills north of Santiago, Chile, and the first 120 quakes it recorded. The dots show how many times harder it shook than the model had predicted. The line is the correction the memory would have applied before each quake, using only the ones before it.">
      {failed ? (
        <p>{lost}</p>
      ) : (
        <>
          <p className="font-medium">
            After {seen} {seen === 1 ? 'quake' : 'quakes'}, the memory multiplies the answer here by{' '}
            <span className="text-blue-deep tabular-nums">{times(learned)}</span>
          </p>
          <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 block w-full" aria-hidden>
            {[1, 2, 5, 10, 20, 50].map((k) => (
              <g key={k}>
                <line
                  x1={LEFT}
                  x2={W}
                  y1={y(Math.log10(k))}
                  y2={y(Math.log10(k))}
                  className={k === 1 ? 'stroke-mantle/60' : 'stroke-mantle/15'}
                />
                <text
                  x={0}
                  y={y(Math.log10(k)) + 5}
                  className="fill-bark-deep text-[12px] max-md:text-[22px]"
                >
                  {k}×
                </text>
              </g>
            ))}
            {quakes.map(([before], i) => (
              <circle
                key={i}
                cx={x(i)}
                cy={y(before)}
                r={4.5}
                className={i < seen ? 'fill-orange-deep' : 'fill-mantle/12'}
              />
            ))}
            <polyline
              points={quakes
                .slice(0, seen + 1)
                .map(([, c], i) => `${x(i).toFixed(1)},${y(c).toFixed(1)}`)
                .join(' ')}
              className="fill-none stroke-blue-deep"
              strokeWidth={3.5}
              strokeLinejoin="round"
            />
          </svg>
          <label className="mt-1 block">
            <span className="text-[15px]">Quakes recorded so far</span>
            <input
              type="range"
              className="slider"
              min={0}
              max={119}
              value={seen}
              onChange={(e) => setSeen(Number(e.target.value))}
            />
          </label>
        </>
      )}
    </Figure>
  )
}
