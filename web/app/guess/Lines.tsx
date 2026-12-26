import { useEffect, useRef } from 'react'
import { clean } from '~/lib/canvas'
import { LAST, type Guessed, type Line } from './quakes'

const ROW = 46 // px

/** The recordings under each other. First only what the model had seen, and after the answer the rest of them. */
export function Lines({ quake, lines, open }: { quake: Guessed; lines: Line[]; open: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const share = useRef(0) // 0: five seconds fill the picture, 1: all of them

  useEffect(() => {
    const element = canvas.current!
    let frame = 0
    const draw = () => {
      const sheet = clean(element)
      if (!sheet) return
      const { pen, w, h } = sheet
      pen.lineJoin = 'round'
      pen.lineWidth = 1.3
      const eased = share.current ** 2 * (3 - 2 * share.current)
      const last = 5 + (LAST - 5) * eased
      const x = (seconds: number) => ((seconds + 1) / (last + 1)) * w
      const border = x(5)
      if (eased > 0) {
        pen.fillStyle = 'rgb(227 232 228 / 0.06)'
        pen.fillRect(0, 0, border, h)
      }
      lines.forEach(({ seconds, values }, k) => {
        const { early, late } = quake.stations[k]
        const most = early + (Math.max(early, late) - early) * eased
        const middle = ROW * (k + 0.5)
        const trace = (from: number, to: number, colour: string) => {
          pen.strokeStyle = colour
          pen.beginPath()
          for (let i = 0; i < seconds.length; i++) {
            if (seconds[i] < from || seconds[i] > to) continue
            pen.lineTo(x(seconds[i]), middle - (values[i] / most) * ROW * 0.44)
          }
          pen.stroke()
        }
        if (eased > 0) trace(4.96, last, '#ff9a66')
        trace(-1, 5, '#cfe9f2')
      })
    }
    const start = performance.now()
    const from = share.current
    const to = open ? 1 : 0
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const step = (now: number) => {
      const passed = still || !open ? 1 : Math.min((now - start) / 1100, 1)
      share.current = from + (to - from) * passed
      draw()
      if (passed < 1) frame = requestAnimationFrame(step)
    }
    step(start)
    const resized = new ResizeObserver(draw)
    resized.observe(element)
    return () => {
      cancelAnimationFrame(frame)
      resized.disconnect()
    }
  }, [quake, lines, open])

  return (
    <div className="grid grid-cols-[4.5rem_1fr_4.75rem] gap-x-3 text-[13px] text-surface/75 tabular-nums md:grid-cols-[6rem_1fr_5rem]">
      <ul aria-label="How far the stations are from the first one">
        {quake.stations.map(({ km }, k) => (
          <li key={k} className="flex items-center leading-tight" style={{ height: ROW }}>
            {k === 0 ? 'first station' : km < 1 ? 'next to it' : `${km} km away`}
          </li>
        ))}
      </ul>
      <canvas
        ref={canvas}
        role="img"
        aria-label={
          open
            ? 'Thirty seconds from every station'
            : 'The first five seconds from every station that had felt it'
        }
        className="h-full w-full"
      />
      <ul aria-label="The strongest shaking at each station" className="text-right">
        {quake.stations.map(({ early, late }, k) => {
          const most = open ? Math.max(early, late) : early
          return (
            <li key={k} className="flex items-center justify-end" style={{ height: ROW }}>
              {most < 0.1 ? most.toFixed(2) : most < 10 ? most.toFixed(1) : Math.round(most)} cm/s²
            </li>
          )
        })}
      </ul>
    </div>
  )
}
