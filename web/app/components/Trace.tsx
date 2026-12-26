import { useEffect, useRef } from 'react'
import { once } from '~/data/quake'
import { clean } from '~/lib/canvas'

const STATIONS = 17

/** One station's recording of the Vrancea quake as a thin line. Pointing at its link plays it from the start. */
export function Trace({ station }: { station: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const element = canvas.current!
    const link = element.closest('a')!
    let [frame, gone] = [0, false]
    let signal: Int16Array = new Int16Array()
    const draw = (share: number) => {
      const sheet = clean(element)
      if (!sheet) return
      const { pen, w, h } = sheet
      pen.lineWidth = 1.25
      pen.lineJoin = 'round'
      const [from, count] = [150, 750]
      const x = (i: number) => ((i - from) / count) * w
      const y = (i: number) => h / 2 - ((signal[i] ?? 0) / 32767) * h * 0.46
      const stop = Math.round(from + count * share)
      const line = (a: number, b: number, colour: string) => {
        pen.strokeStyle = colour
        pen.beginPath()
        for (let i = a; i <= b; i++) pen.lineTo(x(i), y(i))
        pen.stroke()
      }
      line(stop, from + count, 'rgb(227 232 228 / 0.28)')
      if (share > 0) line(from, stop, '#ff9a66')
    }
    const play = () => {
      cancelAnimationFrame(frame)
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return draw(1)
      const start = performance.now()
      const step = (now: number) => {
        const share = Math.min((now - start) / 1600, 1)
        draw(share)
        if (share < 1) frame = requestAnimationFrame(step)
      }
      frame = requestAnimationFrame(step)
    }
    const point = (e: PointerEvent) => e.pointerType === 'mouse' && play() // not a finger scrolling past
    const rest = () => {
      cancelAnimationFrame(frame)
      draw(0)
    }
    once('vrancea_2026.bin', (a) => a.arrayBuffer())
      .then((bytes) => {
        if (gone) return
        const all = new Int16Array(bytes)
        const length = all.length / STATIONS
        signal = all.subarray(station * length, (station + 1) * length)
        draw(0)
      })
      .catch(() => {}) // decoration: the link works without it
    link.addEventListener('pointerenter', point)
    link.addEventListener('focus', play)
    link.addEventListener('pointerleave', rest)
    link.addEventListener('blur', rest)
    const resized = new ResizeObserver(() => draw(0))
    resized.observe(element)
    return () => {
      gone = true
      cancelAnimationFrame(frame)
      resized.disconnect()
      link.removeEventListener('pointerenter', point)
      link.removeEventListener('focus', play)
      link.removeEventListener('pointerleave', rest)
      link.removeEventListener('blur', rest)
    }
  }, [station])
  return <canvas ref={canvas} aria-hidden className="mt-3 block h-12 w-full" />
}
