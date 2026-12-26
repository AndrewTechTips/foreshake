import { useCallback, useEffect, useRef, useState } from 'react'
import { clean } from '~/lib/canvas'
import { Figure } from './Figure'
import { lost, useData } from './useData'

type Twin = {
  time: string
  magnitude: number
  depth: number
  distance: number
  predicted: Record<string, number>
  signal: number[]
}
type Data = { rate: number; before: number; quakes: [Twin, Twin] }
const CURTAIN = 3
const END = 28
const LEAD = 1 // seconds of quiet drawn before the wave

/** Where the wave starts in the recording, in seconds after the first detection. */
const onset = (twin: Twin, { rate, before }: Data) =>
  twin.signal.findIndex((v) => Math.abs(v) > 1) / rate - before

const said = (twin: Twin, seconds: number) => {
  const last = [20, 10, 5, 3, 1].find((t) => t <= seconds + 0.01)
  return last ? twin.predicted[last].toFixed(1) : '–'
}

/** Two recordings with the same scale, covered after three seconds. Pick the big one, then watch. */
export function Twins() {
  const { data, failed } = useData<Data>('note_twins.json')
  const [picked, setPicked] = useState<number>()
  const [seconds, setSeconds] = useState(CURTAIN)
  const canvases = [useRef<HTMLCanvasElement>(null), useRef<HTMLCanvasElement>(null)]
  // the smaller one first
  const quakes = data && [data.quakes[1], data.quakes[0]]
  const done = picked !== undefined && seconds >= END

  const draw = useCallback(
    (until: number) => {
      if (!data) return
      ;[data.quakes[1], data.quakes[0]].forEach((q, i) => {
        const element = canvases[i].current
        const sheet = element && clean(element)
        if (!sheet) return
        const { pen, w, h } = sheet
        const x = (s: number) => ((s + LEAD) / (END + LEAD)) * w
        const start = onset(q, data)
        pen.fillStyle = 'rgb(38 53 31 / 0.07)'
        pen.fillRect(x(until), 0, w, h)
        pen.strokeStyle = '#26351f'
        pen.lineWidth = 1.2
        pen.lineJoin = 'round'
        pen.beginPath()
        const step = Math.max(1, Math.floor((END * data.rate) / w / 3))
        for (let k = 0; k < q.signal.length; k += step) {
          const s = k / data.rate - data.before - start
          if (s > until) break
          pen.lineTo(x(Math.max(s, -LEAD)), h / 2 - (q.signal[k] / 135) * (h / 2))
        }
        pen.stroke()
      })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data],
  )

  const shown = useRef(seconds)
  useEffect(() => {
    shown.current = seconds
    draw(seconds)
  }, [draw, seconds])
  useEffect(() => {
    const resized = new ResizeObserver(() => draw(shown.current))
    canvases.forEach((c) => c.current && resized.observe(c.current))
    return () => resized.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draw])

  const frame = useRef(0)
  useEffect(() => () => cancelAnimationFrame(frame.current), [])
  const reveal = (choice: number) => {
    setPicked(choice)
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setSeconds(END)
    const start = performance.now()
    const step = (now: number) => {
      const s = Math.min(CURTAIN + ((now - start) / 1000) * 5, END)
      setSeconds(s)
      if (s < END) frame.current = requestAnimationFrame(step)
    }
    frame.current = requestAnimationFrame(step)
  }

  return (
    <Figure caption="Ground acceleration at the closest station, both drawn to the same scale. Two Alaskan quakes: Anchorage, 30 November 2018, 13 km from the station and 47 km deep, and one from 19 March 2023, 15 km from the station and 65 km deep.">
      {failed ? (
        <p>{lost}</p>
      ) : (
        <>
          <p className="font-medium" aria-live="polite">
            {picked === undefined
              ? 'Three seconds of each. One is a magnitude 7.1, the other a 5.4. Which is the 7.1?'
              : !done
                ? 'Here is the rest.'
                : picked === 1
                  ? 'Right. The model could not have told you at that point.'
                  : 'It was the other one. After three seconds the model could not tell either.'}
          </p>
          {[0, 1].map((i) => (
            <div key={i} className="mt-5">
              <canvas ref={canvases[i]} aria-hidden className="block h-24 w-full md:h-32" />
              <div className="mt-2 flex min-h-11 flex-wrap items-center gap-x-6 gap-y-1">
                {picked === undefined ? (
                  <button type="button" className="pill" disabled={!data} onClick={() => reveal(i)}>
                    {i ? 'The second one' : 'The first one'}
                  </button>
                ) : (
                  <>
                    <span className="font-medium">Magnitude {quakes![i].magnitude.toFixed(1)}</span>
                    <span className="tabular-nums">
                      {done ? 'after twenty seconds' : 'right now'} the model says{' '}
                      {said(quakes![i], seconds + onset(quakes![i], data!))}
                    </span>
                  </>
                )}
              </div>
            </div>
          ))}
          {done && (
            <button
              type="button"
              className="pill mt-3"
              onClick={() => {
                setPicked(undefined)
                setSeconds(CURTAIN)
              }}
            >
              Cover them again
            </button>
          )}
        </>
      )}
    </Figure>
  )
}
