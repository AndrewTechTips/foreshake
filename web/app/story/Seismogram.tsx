import { useEffect, useRef } from 'react'
import { signalAt, type QuakeData } from '~/data/quake'
import { beats, momentAt } from './beats'

const BUCHAREST = 'BAPR' // the station there
const REACH = 14 // px; closer than this to a mark, a press goes to the mark

const over = Math.max(...beats.map((b) => b.shot.seconds)) // from here on the story is about the tests

const colours = { quiet: '#e3e8e4', first: '#8fd0e6', strong: '#ff9a66' }

/**
 * The scrollbar of the story: what the ground did in Bucharest, at the moments the screens show. With a mouse it is
 * dragged or pressed. On a phone it only shows the place, because a finger there already scrolls the page. The
 * keyboard scrolls the page as always, so it is hidden from screen readers.
 */
export function Seismogram({
  data,
  go,
}: {
  data?: QuakeData
  go: (top: number, smooth: boolean) => void
}) {
  const bar = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const element = bar.current!
    const [ahead, passed] = element.querySelectorAll('canvas')
    const pen = element.querySelector<HTMLElement>('[data-pen]')!
    const label = element.querySelector<HTMLElement>('[data-label]')!
    const marks = [...element.querySelectorAll<HTMLElement>('[data-mark]')]
    const story = document.querySelector<HTMLElement>('[data-story]')!
    const page = document.documentElement
    let [height, longest, screen, frame] = [1, 1, 1, 0]

    const at = () => Math.min(Math.max(window.scrollY / longest, 0), 1) * height
    const place = () => {
      const y = at()
      pen.style.translate = `0 ${y.toFixed(1)}px`
      passed.style.clipPath = `inset(0 0 ${(height - y).toFixed(1)}px 0)`
    }
    const measure = () => {
      height = ahead.clientHeight
      longest = Math.max(page.scrollHeight - page.clientHeight, 1)
      screen = story.offsetHeight / beats.length
      marks.forEach((mark, i) => {
        mark.style.top = `${((i * screen) / longest) * height}px`
      })
      trace(ahead, false)
      trace(passed, true)
      place()
    }

    /** One row of pixels at a time, from the lowest to the highest value the ground had in it. */
    const trace = (canvas: HTMLCanvasElement, coloured: boolean) => {
      const sharp = Math.min(devicePixelRatio, 2)
      const width = canvas.clientWidth
      canvas.width = width * sharp
      canvas.height = height * sharp
      const draw = canvas.getContext('2d')
      if (!draw) return
      draw.scale(sharp, sharp)
      draw.lineWidth = 1.2
      draw.lineJoin = 'round'
      const station = data?.quake.stations.findIndex((s) => s.name === BUCHAREST) ?? -1
      const { t0 = 0, stations = [] } = data?.quake ?? {}
      const { P = Infinity, S = Infinity } = stations[station] ?? {}
      const swing = width * 0.4
      const second = (y: number) => momentAt(((y / height) * longest) / screen)
      let colour = ''
      let last = width / 2
      draw.beginPath()
      draw.moveTo(last, 0)
      for (let y = 0; y < height; y += 0.5) {
        const [from, to] = [second(y), second(y + 0.5)]
        const quiet = !coloured || from < t0 + P || from >= over
        const now = quiet ? 'quiet' : from < t0 + S ? 'first' : 'strong'
        if (now !== colour) {
          draw.stroke()
          draw.beginPath()
          draw.moveTo(last, y)
          draw.strokeStyle = colours[(colour = now)]
        }
        let [low, high] = [0, 0]
        if (data && station >= 0 && to > from) {
          low = high = signalAt(data, station, to)
          for (let s = from; s < to; s += 0.1) {
            const value = signalAt(data, station, s)
            low = Math.min(low, value)
            high = Math.max(high, value)
          }
        }
        if (high - low > 0.01) draw.lineTo(width / 2 + low * swing, y)
        draw.lineTo((last = width / 2 + high * swing), y)
      }
      draw.stroke()
    }

    const near = (y: number) => {
      const away = marks.map((mark) => Math.abs(parseFloat(mark.style.top) - y))
      return away.indexOf(Math.min(...away))
    }
    const name = (y: number) => {
      const i = near(y)
      label.textContent = beats[i].mark
      label.style.top = `${Math.max(parseFloat(marks[i].style.top), 60)}px` // not over the menu
      marks.forEach((mark, k) => mark.toggleAttribute('data-near', k === i))
    }

    const hold = { on: false, moved: false, from: 0, grip: 0 }
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return
      e.preventDefault() // it would start selecting the text
      element.setPointerCapture(e.pointerId)
      const y = e.clientY - ahead.getBoundingClientRect().top
      const gripped = Math.abs(y - at()) < REACH
      Object.assign(hold, { on: true, moved: false, from: y, grip: gripped ? y - at() : 0 })
      element.toggleAttribute('data-held', true)
      if (gripped) return
      const mark = parseFloat(marks[near(y)].style.top)
      const to = Math.abs(mark - y) < REACH ? mark : y
      go((to / height) * longest, true)
    }
    const move = (e: PointerEvent) => {
      const y = e.clientY - ahead.getBoundingClientRect().top
      if (hold.on && (hold.moved ||= Math.abs(y - hold.from) > 3)) {
        go(Math.min(Math.max((y - hold.grip) / height, 0), 1) * longest, false)
        name(y - hold.grip)
      } else name(y)
    }
    const up = () => {
      hold.on = false
      element.toggleAttribute('data-held', false)
    }

    const later = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(measure)
    }
    measure()
    const resized = new ResizeObserver(later)
    resized.observe(document.body)
    resized.observe(element)
    window.addEventListener('scroll', place, { passive: true })
    element.addEventListener('pointerdown', down)
    element.addEventListener('pointermove', move)
    element.addEventListener('pointerup', up)
    element.addEventListener('pointercancel', up)
    return () => {
      cancelAnimationFrame(frame)
      resized.disconnect()
      window.removeEventListener('scroll', place)
      element.removeEventListener('pointerdown', down)
      element.removeEventListener('pointermove', move)
      element.removeEventListener('pointerup', up)
      element.removeEventListener('pointercancel', up)
    }
  }, [data, go])

  return (
    <div ref={bar} data-seismogram aria-hidden className="seismogram">
      <canvas className="opacity-35" />
      <canvas />
      {beats.map(({ mark }) => (
        <i key={mark} data-mark />
      ))}
      <b data-pen />
      <span data-label />
    </div>
  )
}
