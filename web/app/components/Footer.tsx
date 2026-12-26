import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Logo } from './Logo'
import { pages } from './Nav'

export const repo = 'https://github.com/AndrewTechTips/foreshake'

const links = [
  [repo, 'Code on GitHub'],
  ['mailto:condrea.andrey777@gmail.com', 'Email me'],
  ['https://www.linkedin.com/in/andrei-condrea-b32148346', 'LinkedIn'],
  ['https://andrewtechtips.github.io/Portfolio-Website/', 'Other projects'],
]

const link = 'nav-link inline-block py-2 text-surface/80 transition-colors hover:text-surface'

/** The rock under every page. When it comes into view its top breaks along the same fault as the F in the logo. */
export function Footer() {
  const edge = useRef<HTMLDivElement>(null)
  // it is made whole while nobody sees it; on a page so short that it is there from the start it just stays broken
  const [state, setState] = useState<'broken' | 'whole' | 'breaks'>('broken')
  useEffect(() => {
    let first = true
    const near = new IntersectionObserver(([{ isIntersecting }]) => {
      if (first && !isIntersecting) setState('whole')
      first = false
      // a phone lets the page be pulled past its end, and what shows there has to go on from here
      document.documentElement.toggleAttribute('data-end', isIntersecting)
    })
    const seen = new IntersectionObserver(
      ([{ isIntersecting }]) => isIntersecting && setState((s) => (s === 'whole' ? 'breaks' : s)),
      { rootMargin: '0px 0px -20% 0px' },
    )
    near.observe(edge.current!)
    seen.observe(edge.current!)
    return () => {
      near.disconnect()
      seen.disconnect()
      document.documentElement.removeAttribute('data-end')
    }
  }, [])

  return (
    <div className="mt-auto pt-32 md:pt-44">
      <footer className="ground relative bg-deep text-surface">
        <div ref={edge} aria-hidden className="end" />
        <span aria-hidden className={`raised ${state}`} />
        <div className="relative px-5 pt-10 pb-10 md:px-12 md:pt-14 md:pb-14 lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-x-20">
          <div>
            <Link
              to="/"
              viewTransition
              aria-label="Foreshake, the front page"
              className="-my-2 inline-block py-2 text-4xl md:text-5xl"
            >
              <Logo state={state} />
            </Link>
            <p className="mt-5 max-w-md text-pretty text-surface/80">
              A research project by Andrei Condrea. It isn’t connected to a live network, so please
              don’t rely on it for warnings.
            </p>
          </div>
          <div className="mt-10 grid grid-cols-2 gap-x-5 md:max-w-lg lg:mt-0 lg:max-w-none lg:grid-cols-[auto_auto] lg:gap-x-20">
            <nav aria-labelledby="pages">
              <h2 id="pages" className="mb-1.5 font-medium">
                On this site
              </h2>
              <ul>
                {pages.map(([to, name]) => (
                  <li key={to}>
                    <Link to={to} viewTransition prefetch="intent" className={link}>
                      {name}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
            <div>
              <h2 className="mb-1.5 font-medium">Andrei Condrea</h2>
              <ul>
                {links.map(([href, name]) => (
                  <li key={href}>
                    <a href={href} className={link}>
                      {name}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </footer>
    </div>
  )
}
