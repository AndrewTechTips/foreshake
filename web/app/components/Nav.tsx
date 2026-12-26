import { Link, NavLink } from 'react-router'
import { Logo } from './Logo'

// a phone has room for three; the other two are at the end of every page
export const pages = [
  ['/replay', 'Replays'],
  ['/seconds', 'Your seconds', 'max-md:hidden'],
  ['/guess', 'Guess', 'max-md:hidden'],
  ['/research', 'Research'],
  ['/about', 'About'],
]

export function Nav({ over }: { over?: boolean }) {
  return (
    <header
      className={`flex items-center justify-between gap-4 px-5 py-4 md:px-12 md:py-6 ${over ? 'beside-notch fixed inset-x-0 top-0' : 'relative'}`}
    >
      <Link
        to="/"
        viewTransition
        aria-label="Foreshake"
        className="-my-2 py-2 text-[13px] min-[360px]:text-base md:text-lg"
      >
        <Logo />
      </Link>
      <nav
        aria-label="Pages"
        className="flex gap-3 text-sm min-[360px]:gap-4 min-[360px]:text-[15px] md:gap-8 md:text-base"
      >
        {pages.map(([to, name, where = '']) => (
          <NavLink
            key={to}
            to={to}
            viewTransition
            prefetch="intent"
            className={`nav-link -my-2 py-2 aria-[current=page]:font-medium ${where}`}
          >
            {name}
          </NavLink>
        ))}
      </nav>
    </header>
  )
}
