import type { Quake } from '~/data/quake'
import type { Without } from '~/data/answer'

const [W, H] = [280, 110]
const [LOW, HIGH] = [3.6, 7.4]
const x = (after: number) => (after / 30) * W
const y = (m: number) => H - ((Math.min(Math.max(m, LOW), HIGH) - LOW) / (HIGH - LOW)) * H
const line = (times: number[], values: number[]) =>
  values.map((v, i) => `${i ? 'L' : 'M'}${x(times[i]).toFixed(1)} ${y(v).toFixed(1)}`).join('')

/** How the magnitude estimate changes over the first half minute. */
export function Magnitude({
  quake,
  without,
  after,
}: {
  quake: Quake
  without?: Without | null
  after: number
}) {
  const source = without ?? quake
  const { times } = quake
  const upper = source.mag_pred.map((m, i) => m + 1.645 * source.mag_sigma[i])
  const lower = source.mag_pred.map((m, i) => m - 1.645 * source.mag_sigma[i])
  const band = `${line(times, upper)}${line(times.toReversed(), lower.toReversed()).replace('M', 'L')}Z`
  return (
    <figure className="mt-4">
      <svg viewBox={`0 -4 ${W} ${H + 24}`} className="block w-full overflow-visible" role="img">
        <title>
          Magnitude estimate over the first 30 seconds, from the model and the classical method
        </title>
        {[4, 5, 6, 7].map((m) => (
          <g key={m}>
            <line x1={0} x2={W} y1={y(m)} y2={y(m)} stroke="currentColor" opacity={0.12} />
            <text x={0} y={y(m) - 3} className="fill-surface/60 text-[10px]">
              {m}
            </text>
          </g>
        ))}
        <path d={band} className="fill-wave-p/18" />
        {without && (
          <path
            d={line(times, quake.mag_pred)}
            className="fill-none stroke-wave-p/40"
            strokeWidth={1.5}
          />
        )}
        <path
          d={line(times, quake.mag_classical)}
          className="fill-none stroke-soil"
          strokeWidth={1.75}
        />
        <path
          d={line(times, source.mag_pred)}
          className="fill-none stroke-wave-p"
          strokeWidth={2}
        />
        <line
          x1={0}
          x2={W}
          y1={y(quake.magnitude)}
          y2={y(quake.magnitude)}
          className="stroke-surface"
          strokeDasharray="2 4"
        />
        <line
          x1={x(Math.min(Math.max(after, 0), 30))}
          x2={x(Math.min(Math.max(after, 0), 30))}
          y1={-4}
          y2={H}
          className="stroke-surface"
          strokeWidth={1.25}
        />
        {[0, 10, 20, 30].map((t) => (
          <text
            key={t}
            x={x(t)}
            y={H + 15}
            textAnchor={t === 0 ? 'start' : t === 30 ? 'end' : 'middle'}
            className="fill-surface/70 text-[11px]"
          >
            {t === 30 ? '30 s' : t}
          </text>
        ))}
      </svg>
    </figure>
  )
}
