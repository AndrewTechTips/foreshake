import type { Guessed } from './quakes'

export const LOWEST = 3
export const HIGHEST = 7.5
const at = (magnitude: number) => ((magnitude - LOWEST) / (HIGHEST - LOWEST)) * 100

/** Where you, the model and the catalogue put the quake, on one line. */
export function Scale({ quake, said }: { quake: Guessed; said: number }) {
  const { magnitude, model } = quake
  const left = Math.min(said, model, magnitude)
  const right = Math.max(said, model, magnitude)
  return (
    <div aria-hidden className="relative h-9">
      <span className="absolute inset-x-0 top-1/2 h-px bg-surface/25" />
      <span
        className="absolute top-1/2 h-0.5 grow origin-left -translate-y-1/2 bg-surface/50"
        style={{ left: `${at(left)}%`, width: `${at(right) - at(left)}%` }}
      />
      <span
        className="absolute inset-y-1 w-0.5 -translate-x-1/2 bg-wave-s"
        style={{ left: `${at(magnitude)}%` }}
      />
      <span
        className="absolute top-1/2 size-3.5 -translate-1/2 rounded-full border-2 border-wave-p bg-mantle"
        style={{ left: `${at(model)}%` }}
      />
      <span
        className="absolute top-1/2 size-2 -translate-1/2 rounded-full bg-surface"
        style={{ left: `${at(said)}%` }}
      />
    </div>
  )
}

/** What the signs on that line mean. */
export function Key() {
  return (
    <p aria-hidden className="flex flex-wrap gap-x-5 gap-y-1 text-[13px] text-surface/75">
      <span className="flex items-center gap-2">
        <i className="size-2 rounded-full bg-surface" /> you
      </span>
      <span className="flex items-center gap-2">
        <i className="size-3.5 rounded-full border-2 border-wave-p" /> the model
      </span>
      <span className="flex items-center gap-2">
        <i className="h-4 w-0.5 bg-wave-s" /> the catalogue
      </span>
    </p>
  )
}
