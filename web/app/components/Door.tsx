import { Link } from 'react-router'
import { useMagnet } from '~/lib/magnet'
import { Trace } from './Trace'

/** A way out of the story: the name of a page, over a recording that starts shaking when you point at it. */
export function Door({
  to,
  name,
  text,
  station,
}: Record<'to' | 'name' | 'text', string> & { station: number }) {
  const words = useMagnet<HTMLSpanElement>(0.12)
  return (
    <Link
      to={to}
      viewTransition
      prefetch="intent"
      className="group block border-t border-surface/20 py-7 md:py-9"
    >
      <span ref={words} className="block md:flex md:items-baseline md:justify-between md:gap-10">
        <span className="sharp block text-4xl font-semibold md:text-6xl">{name}</span>
        <span className="mt-2 block max-w-sm text-pretty text-surface/80 md:mt-0 md:text-right">
          {text}
        </span>
      </span>
      <Trace station={station} />
    </Link>
  )
}
