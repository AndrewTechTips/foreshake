import { useEffect, useRef, useState } from 'react'
import { clean } from '~/lib/canvas'
import { Figure } from './Figure'
import { lost, useData } from './useData'

type Data = { strong: number; places: number; rows: [number, number, number][] }

/** Fills a canvas with one dot per place, row by row. */
function dots(canvas: HTMLCanvasElement, groups: [number, string][], most: number) {
  const sheet = clean(canvas)
  if (!sheet?.w) return
  const { pen, w, h } = sheet
  let pitch = Math.sqrt((w * h) / most)
  while (Math.floor(w / pitch) * Math.floor(h / pitch) < most) pitch *= 0.995
  const rows = Math.floor(h / pitch)
  const size = Math.max(pitch * 0.68, 1.5)
  let k = 0
  for (const [count, colour] of groups) {
    pen.fillStyle = colour
    for (const end = k + count; k < end; k++)
      pen.fillRect(Math.floor(k / rows) * pitch, (k % rows) * pitch, size, size)
  }
}

export function Alarms() {
  const { data, failed } = useData<Data>('note_alarms.json')
  const [threshold, setThreshold] = useState(50)
  const strong = useRef<HTMLCanvasElement>(null)
  const wrong = useRef<HTMLCanvasElement>(null)
  const [, caught, invented] = data?.rows.find((r) => r[0] === threshold) ?? [0, 0, 0]

  useEffect(() => {
    if (!data) return
    const most = data.rows[0][2]
    const paint = () => {
      dots(
        strong.current!,
        [
          [caught, '#1c627c'],
          [data.strong - caught, '#c3cdc5'],
        ],
        data.strong,
      )
      dots(wrong.current!, [[invented, '#ab400c']], most)
    }
    const resized = new ResizeObserver(paint) // it also calls once at the start
    resized.observe(strong.current!)
    return () => resized.disconnect()
  }, [data, caught, invented])

  return (
    <Figure
      caption={
        <>
          Every dot is one station in one quake that shook at 10 cm/s² or more, or was wrongly
          expected to. Answers after five seconds, on 10,087 quakes from countries each model had
          not seen.
        </>
      }
    >
      {failed ? (
        <p>{lost}</p>
      ) : (
        <>
          <label className="block">
            <span className="font-medium">
              Raise the alarm when the chance of strong shaking is at least{' '}
              <span className="inline-block min-w-[3.2ch] tabular-nums">{threshold}%</span>
            </span>
            <input
              type="range"
              className="slider mt-1"
              min={5}
              max={95}
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
            />
          </label>
          <div className="mt-3 grid gap-x-8 gap-y-6 md:grid-cols-[3fr_4fr]">
            <div>
              <p className="leading-snug">
                <span className="text-2xl font-medium text-blue-deep tabular-nums">
                  {data ? Math.round((100 * caught) / data.strong) : 0}% caught
                </span>
                <br />
                <span className="tabular-nums">
                  {caught.toLocaleString('en')} of {data?.strong.toLocaleString('en') ?? '…'} places
                </span>
              </p>
              <canvas ref={strong} aria-hidden className="mt-3 block h-40 w-full md:h-56" />
            </div>
            <div>
              <p className="leading-snug">
                <span className="text-2xl font-medium text-orange-deep tabular-nums">
                  {data ? Math.round((100 * invented) / (caught + invented)) : 0}% false alarms
                </span>
                <br />
                <span className="tabular-nums">
                  {invented.toLocaleString('en')} places warned for nothing
                </span>
              </p>
              <canvas ref={wrong} aria-hidden className="mt-3 block h-40 w-full md:h-56" />
            </div>
          </div>
        </>
      )}
    </Figure>
  )
}
