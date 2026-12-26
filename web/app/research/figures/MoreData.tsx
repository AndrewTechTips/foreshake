import { useRef, useState } from 'react'
import { Figure } from './Figure'

/** Shaking error five seconds in, at a station, on countries left out of training. */
const TENTH = 0.391
const ALL = 0.368
const [W, H, LEFT, RIGHT] = [600, 300, 70, 520]
const [LOW, HIGH] = [0.2, 0.42]
const y = (v: number) => 20 + ((HIGH - v) / (HIGH - LOW)) * (H - 60)
const back = (py: number) => HIGH - ((py - 20) / (H - 60)) * (HIGH - LOW)
const drop = (v: number) => Math.round(100 * (1 - v / TENTH))

export function MoreData() {
  const [guess, setGuess] = useState(0.33)
  const [shown, setShown] = useState(false)
  const picture = useRef<SVGSVGElement>(null)
  const held = useRef(false)
  const set = (v: number) => !shown && setGuess(Math.min(Math.max(v, 0.21), TENTH))
  const follow = (e: React.PointerEvent) => {
    const box = picture.current!.getBoundingClientRect()
    set(back(((e.clientY - box.top) / box.height) * H))
  }

  return (
    <Figure caption="Shaking error in log10 units, five seconds in, at a station. Both models were trained for the same number of steps and tested on the same quakes, always from a country they had not seen.">
      <p className="font-medium">
        {shown
          ? `You said ${drop(guess)}% less error. It was ${drop(ALL)}%.`
          : 'Drag the dot to where you think ten times more data takes the error.'}
      </p>
      <div className="relative mt-3">
        <svg ref={picture} viewBox={`0 0 ${W} ${H}`} className="block w-full select-none">
          {[0.25, 0.3, 0.35, 0.4].map((v) => (
            <g key={v}>
              <line x1={40} x2={W} y1={y(v)} y2={y(v)} className="stroke-mantle/15" />
              <text x={0} y={y(v) + 5} className="fill-bark-deep text-[12px] max-md:text-[22px]">
                {v}
              </text>
            </g>
          ))}
          <text
            x={LEFT}
            y={H - 6}
            textAnchor="middle"
            className="fill-mantle text-[12px] max-md:text-[22px]"
          >
            550 quakes
          </text>
          <text
            x={RIGHT}
            y={H - 6}
            textAnchor="middle"
            className="fill-mantle text-[12px] max-md:text-[22px]"
          >
            5,500 quakes
          </text>
          <line
            x1={LEFT}
            y1={y(TENTH)}
            x2={RIGHT}
            y2={y(guess)}
            className="stroke-orange-deep"
            strokeWidth={2.5}
            strokeDasharray="3 6"
          />
          {shown && (
            <>
              <line
                x1={LEFT}
                y1={y(TENTH)}
                x2={RIGHT}
                y2={y(ALL)}
                pathLength={1}
                className="draw-in stroke-blue-deep"
                strokeWidth={3}
              />
              <circle cx={RIGHT} cy={y(ALL)} r={8} className="fill-blue-deep" />
            </>
          )}
          <circle cx={LEFT} cy={y(TENTH)} r={8} className="fill-mantle" />
          <g
            role="slider"
            tabIndex={shown ? -1 : 0}
            aria-label="Your guess for the error with ten times more data"
            aria-valuemin={0.21}
            aria-valuemax={TENTH}
            aria-valuenow={Number(guess.toFixed(3))}
            aria-valuetext={`${drop(guess)}% less error`}
            aria-disabled={shown}
            onKeyDown={(e) => {
              const step = {
                ArrowUp: 0.005,
                ArrowRight: 0.005,
                ArrowDown: -0.005,
                ArrowLeft: -0.005,
              }[e.key]
              if (!step) return
              e.preventDefault()
              set(guess + step)
            }}
          >
            <circle cx={RIGHT} cy={y(guess)} r={34} fill="transparent" />
            <circle
              cx={RIGHT}
              cy={y(guess)}
              r={shown ? 8 : 13}
              className="fill-paper stroke-orange-deep"
              strokeWidth={3}
            />
          </g>
        </svg>
        {/* only the side with the dot is dragged; a finger anywhere else still scrolls the page */}
        {!shown && (
          <div
            className="absolute inset-y-0 right-0 w-[27%] cursor-ns-resize touch-none"
            onPointerDown={(e) => {
              held.current = true
              e.currentTarget.setPointerCapture(e.pointerId)
              follow(e)
            }}
            onPointerMove={(e) => held.current && follow(e)}
            onPointerUp={() => (held.current = false)}
            onPointerCancel={() => (held.current = false)}
          />
        )}
      </div>
      <button type="button" className="pill mt-4" onClick={() => setShown((s) => !s)}>
        {shown ? 'Guess again' : 'Show what happened'}
      </button>
    </Figure>
  )
}
