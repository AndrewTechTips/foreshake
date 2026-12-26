import { useState } from 'react'
import { Figure } from './Figure'

/** Change in the shaking error on deep quakes, 20 seconds in, from averaging in the small network. */
const changes = [
  ['New Zealand', -14.5],
  ['Italy', 6.1],
  ['Chile', -0.1],
] as const

export function Average() {
  const [open, setOpen] = useState<string[]>([])
  const seen = changes.filter(([c]) => open.includes(c))
  const verdict =
    seen.length === 0
      ? 'You only have time to check one country. Which one?'
      : seen.length === changes.length
        ? 'With all three in view, there is nothing here to keep.'
        : seen.every(([, v]) => v < -3)
          ? 'Looks like a clear win. Would you stop here?'
          : seen.some(([, v]) => v < -3)
            ? 'It helps in one place and hurts in another. One left.'
            : 'Not worth it, going by this. Another one?'
  return (
    <Figure caption="Change in the shaking error for quakes deeper than 60 km, 20 seconds in, at a station, when the answer is averaged with a small network that has no attention. The rule asked for at least 3% less on average and no country getting worse.">
      <p className="font-medium" aria-live="polite">
        {verdict}
      </p>
      <ul className="mt-4 space-y-2">
        {changes.map(([country, change]) => {
          const shown = open.includes(country)
          return (
            <li
              key={country}
              className="grid min-h-12 grid-cols-[7rem_1fr] items-center gap-3 md:grid-cols-[9rem_1fr]"
            >
              <span>{country}</span>
              {shown ? (
                <span className="relative block h-9">
                  <span className="absolute inset-y-0 left-[60%] w-px bg-mantle/60" />
                  <span
                    className={`absolute inset-y-1 grow ${change < 0 ? 'origin-right bg-blue-deep' : 'origin-left bg-orange-deep'}`}
                    style={{
                      left: `${60 + Math.min(change, 0) * 3.6}%`,
                      width: `${Math.max(Math.abs(change) * 3.6, 0.6)}%`,
                    }}
                  />
                  <span
                    className="absolute top-1/2 -translate-y-1/2 pl-2 whitespace-nowrap tabular-nums"
                    style={{ left: `${60 + Math.max(change, 0) * 3.6}%` }}
                  >
                    {change > 0 ? '+' : '−'}
                    {Math.abs(change)}%
                  </span>
                </span>
              ) : (
                <button
                  type="button"
                  className="pill justify-self-start"
                  onClick={() => setOpen((o) => [...o, country])}
                >
                  Look at {country}
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {open.length > 0 && (
        <button type="button" className="pill mt-4" onClick={() => setOpen([])}>
          Cover them again
        </button>
      )}
    </Figure>
  )
}
