import type { ReactNode } from 'react'

export function Figure({ children, caption }: { children: ReactNode; caption: ReactNode }) {
  return (
    <figure className="wide">
      <div className="rounded-xl bg-paper px-4 py-5 md:px-8 md:py-7">{children}</div>
      <figcaption className="mt-3 max-w-2xl text-[15px] leading-relaxed text-bark-deep">
        {caption}
      </figcaption>
    </figure>
  )
}

/** Two or three answers to pick from, one at a time. */
export function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: readonly (readonly [T, string])[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map(([key, name]) => (
        <button
          key={key}
          type="button"
          aria-pressed={key === value}
          onClick={() => onChange(key)}
          className="pill"
        >
          {name}
        </button>
      ))}
    </div>
  )
}
