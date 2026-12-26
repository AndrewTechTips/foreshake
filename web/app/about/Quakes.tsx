import { useEffect, useRef, useState } from 'react'
import { clean } from '~/lib/canvas'
import { Choice } from '~/research/figures/Figure'
import { lost } from '~/research/figures/useData'
import { DEEP, DEEPEST, loadSeismicity, type Region } from './seismicity'

const places = [
  { region: 'new_zealand', name: 'New Zealand', city: ['Wellington', -41.29, 174.78] },
  { region: 'california', name: 'California', city: ['Los Angeles', 34.05, -118.24] },
  { region: 'italy', name: 'Italy', city: ['Rome', 41.9, 12.5] },
  { region: 'chile', name: 'Chile', city: ['Santiago', -33.45, -70.67] },
  { region: 'romania', name: 'Romania', city: ['Bucharest', 44.43, 26.1], tested: true },
  { region: 'alaska', name: 'Alaska', city: ['Anchorage', 61.22, -149.9], tested: true },
] as const

type View = 'above' | 'side'
type Loaded = Awaited<ReturnType<typeof loadSeismicity>>

/** Every quake the model learned from and was tested on, from above or from the side. */
export function Quakes() {
  const figure = useRef<HTMLElement>(null)
  const [loaded, setLoaded] = useState<Loaded>()
  const [failed, setFailed] = useState(false)
  const [view, setView] = useState<View>('above')
  useEffect(() => {
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        watch.disconnect()
        loadSeismicity()
          .then(setLoaded)
          .catch(() => setFailed(true))
      },
      { rootMargin: '400px' },
    )
    watch.observe(figure.current!)
    return () => watch.disconnect()
  }, [])

  return (
    <figure ref={figure} className="mt-14 md:mt-20">
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
        <h2 className="sharp max-w-xl text-2xl font-semibold text-balance md:text-3xl">
          It learned mostly from shallow quakes, and the ones in Romania are deep
        </h2>
        <Choice
          label="Where to look from"
          options={[
            ['above', 'From above'],
            ['side', 'From the side'],
          ]}
          value={view}
          onChange={setView}
        />
      </div>
      {failed ? (
        <p className="mt-8">{lost}</p>
      ) : (
        <ul className="mt-7 grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-3 md:gap-x-6 xl:grid-cols-6">
          {places.map(({ region, name, city, ...rest }) => (
            <li key={region}>
              <h3 className="font-medium">{name}</h3>
              <p className="text-sm text-bark-deep tabular-nums">
                {'tested' in rest ? 'tested on' : 'learned from'}{' '}
                {loaded?.regions[region].quakes.toLocaleString('en') ?? '…'}
              </p>
              <Ground
                region={loaded?.regions[region]}
                dots={loaded?.dots[region]}
                city={city}
                view={view}
                name={name}
              />
            </li>
          ))}
        </ul>
      )}
      <figcaption className="mt-5 max-w-2xl text-[15px] leading-relaxed text-pretty text-bark-deep">
        One dot for each quake, larger if it was stronger.{' '}
        <span className="text-blue-deep">Blue</span> ones started less than {DEEP} km down,{' '}
        <span className="text-orange-deep">orange</span> ones deeper. In the four regions the model
        learned from, one in ten is deep. In Romania it is four in five, and in Alaska half. Every
        map has its own scale; from the side, the depth is the same in all of them.
      </figcaption>
    </figure>
  )
}

const ease = (x: number) => x * x * (3 - 2 * x)

function Ground({
  region,
  dots,
  city: [city, lat, lon],
  view,
  name,
}: {
  region?: Region
  dots?: Uint8Array
  city: readonly [string, number, number]
  view: View
  name: string
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const turned = useRef(0) // 0: seen from above, 1: from the side

  useEffect(() => {
    if (!region || !dots) return
    const element = canvas.current!
    let frame = 0
    const draw = () => {
      const sheet = clean(element)
      if (!sheet) return
      const { pen, w, h } = sheet
      pen.font = "13px 'Geologica Variable', sans-serif"
      const t = turned.current
      const [top, low] = [20, h - 6] // the ground and the deepest line, from the side
      const room = low - top
      const high = Math.min(room, (w - 6) / region.shape)
      const wide = high * region.shape
      const left = 3 + (w - 6 - wide) / 2
      const up = top + (room - high) / 2
      const down = (km: number) => top + (km / DEEPEST) * room

      if (t > 0) {
        pen.globalAlpha = t
        pen.fillStyle = 'rgb(38 53 31 / 0.18)'
        for (const km of [0, 100, 200]) pen.fillRect(0, Math.round(down(km)), w, 1)
      }
      // two passes, so the colour of the pen changes only once
      pen.globalAlpha = 0.62
      for (const deep of [false, true]) {
        pen.fillStyle = deep ? '#ab400c' : '#1c627c'
        for (let i = 0; i < dots.length; i += 4) {
          const km = dots[i + 2]
          if (km > DEEP !== deep) continue
          const own = ease(Math.min(Math.max(t * 1.6 - ((i * 0.618034) % 1) * 0.6, 0), 1))
          const above = up + (dots[i + 1] / 255) * high
          const size = 1.3 + Math.max(dots[i + 3] - 35, 0) * 0.11
          const y = above + (down(km) - above) * own
          pen.fillRect(left + (dots[i] / 255) * wide - size / 2, y - size / 2, size, size)
        }
      }
      pen.lineWidth = 4
      pen.lineJoin = 'round'
      pen.strokeStyle = '#e3e8e4' // the page, so the words stay readable over the dots
      pen.fillStyle = '#4a5540'
      pen.globalAlpha = t
      for (const km of t > 0 ? [100, 200] : []) {
        pen.strokeText(`${km} km`, 0, down(km) - 5)
        pen.fillText(`${km} km`, 0, down(km) - 5)
      }
      // a city, to know where you are
      const [south, north, west, east] = region.bounds
      const x = left + ((lon - west) / (east - west)) * wide
      const above = up + ((north - lat) / (north - south)) * high
      const y = above + (top - above) * ease(t)
      pen.globalAlpha = 1
      pen.fillStyle = '#26351f'
      pen.beginPath()
      pen.arc(x, y, 3.5, 0, 7)
      pen.fill()
      const width = pen.measureText(city).width
      const beside = x + 9 + width > w ? x - 9 - width : x + 9
      const written = Math.max(beside, 0)
      const line = y - 7 * ease(t) + 4 * (1 - ease(t))
      pen.strokeText(city, written, line)
      pen.fillText(city, written, line)
    }
    const to = view === 'side' ? 1 : 0
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    let before = performance.now()
    const step = (now: number) => {
      const move = still ? 1 : (now - before) / 1300
      before = now
      const { current } = turned
      turned.current = to > current ? Math.min(current + move, to) : Math.max(current - move, to)
      draw()
      if (turned.current !== to) frame = requestAnimationFrame(step)
    }
    step(before)
    const resized = new ResizeObserver(draw)
    resized.observe(element)
    return () => {
      cancelAnimationFrame(frame)
      resized.disconnect()
    }
  }, [region, dots, city, lat, lon, view])

  return (
    <canvas
      ref={canvas}
      role="img"
      aria-label={
        view === 'side'
          ? `How deep the quakes in ${name} were`
          : `Where the quakes in ${name} were, on a map`
      }
      className="mt-2 block h-64 w-full md:h-72"
    />
  )
}
