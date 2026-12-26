import { useEffect, useImperativeHandle, useMemo, useRef, type RefObject } from 'react'
import type { QuakeData } from '~/data/quake'

export type RecordingsHandle = { draw: (seconds: number) => void }

type Props = {
  data: QuakeData
  /** The last second shown, counted from the quake. */
  end: number
  off?: number
  /** The one being listened to. */
  loud?: number
  onSeek: (seconds: number) => void
  handle: RefObject<RecordingsHandle | null>
}

/**
 * Every station's recording on its own line, the closest at the top. It is also the timeline of the replay: a plain
 * range input lies over the picture, so dragging, touch and the arrow keys all work.
 */
export function Recordings({ data, end, off, loud, onSeek, handle }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const slider = useRef<HTMLInputElement>(null)
  const drawn = useRef<{ past: HTMLCanvasElement; future: HTMLCanvasElement; sharp: number }>(
    undefined,
  )
  const last = useRef(0)
  const { quake, signals } = data
  const order = useMemo(
    () => quake.stations.map((s, i) => ({ s, i })).sort((a, b) => a.s.P - b.s.P),
    [quake],
  )

  const draw = (seconds: number) => {
    last.current = seconds
    const element = canvas.current
    if (slider.current) slider.current.value = seconds.toFixed(1)
    if (!element || !drawn.current) return
    const pen = element.getContext('2d')!
    const { width: w, height: h } = element
    const at = Math.round((seconds / end) * w)
    pen.clearRect(0, 0, w, h)
    if (at > 0) pen.drawImage(drawn.current.past, 0, 0, at, h, 0, 0, at, h)
    if (at < w) pen.drawImage(drawn.current.future, at, 0, w - at, h, at, 0, w - at, h)
    const { sharp } = drawn.current
    pen.fillStyle = '#e3e8e4'
    pen.fillRect(at - 0.75 * sharp, 0, 1.5 * sharp, h)
  }
  useImperativeHandle(handle, () => ({ draw }))

  useEffect(() => {
    const element = canvas.current!
    const paint = () => {
      const sharp = Math.min(devicePixelRatio, 2)
      const w = (element.width = Math.round(element.clientWidth * sharp))
      const h = (element.height = Math.round(element.clientHeight * sharp))
      if (!w || !h) return
      const length = signals.length / quake.stations.length
      const before = quake.second_zero - quake.t0
      const row = h / order.length
      const x = (seconds: number) => (seconds / end) * w
      const page = (past: boolean) => {
        const sheet = document.createElement('canvas')
        sheet.width = w
        sheet.height = h
        const pen = sheet.getContext('2d')!
        pen.lineWidth = sharp
        pen.lineJoin = 'round'
        order.forEach(({ s, i }, k) => {
          const middle = row * (k + 0.5)
          const quiet = i === off
          pen.strokeStyle = past && !quiet ? 'rgb(227 232 228 / 0.92)' : 'rgb(227 232 228 / 0.2)'
          if (loud !== undefined && !quiet) {
            if (i === loud) pen.strokeStyle = past ? '#ffb27d' : 'rgb(255 178 125 / 0.55)'
            else pen.strokeStyle = 'rgb(227 232 228 / 0.2)'
          }
          pen.beginPath()
          for (let t = 0; t <= end; t += 1 / quake.signal_rate) {
            const j = Math.round((t + before) * quake.signal_rate)
            if (j < 0 || j >= length) continue
            pen.lineTo(x(t), middle - (signals[i * length + j] / 32767) * row * 0.85)
          }
          pen.stroke()
          const marks: [number, string][] = [
            [s.P, '#8fd0e6'],
            [s.S, '#ff7b3a'],
          ]
          for (const [wave, colour] of marks) {
            pen.globalAlpha = quiet ? 0.15 : past ? 1 : 0.45
            pen.fillStyle = colour
            pen.fillRect(x(quake.t0 + wave) - sharp, middle - row * 0.42, 2 * sharp, row * 0.84)
            pen.globalAlpha = 1
          }
        })
        return sheet
      }
      drawn.current = { past: page(true), future: page(false), sharp }
      draw(last.current)
    }
    const resized = new ResizeObserver(paint)
    resized.observe(element)
    return () => resized.disconnect()
  }, [quake, signals, order, end, off, loud])

  return (
    <div className="relative">
      <canvas ref={canvas} aria-hidden className="block h-28 w-full md:h-36" />
      <input
        ref={slider}
        type="range"
        min={0}
        max={end}
        step={0.1}
        defaultValue={0}
        onInput={(e) => onSeek(Number(e.currentTarget.value))}
        aria-label="Seconds after the quake"
        className="scrub"
      />
    </div>
  )
}
