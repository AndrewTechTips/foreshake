import type { ComponentProps } from 'react'
import { Link } from 'react-router'

/** What the notes use for the things Markdown writes: links that know where the site lives, tables that can scroll. */
const components = {
  a: ({ href = '', ...rest }: ComponentProps<'a'>) =>
    href.startsWith('/') ? (
      <Link to={href} viewTransition prefetch="intent" {...rest} />
    ) : (
      <a href={href} {...rest} />
    ),
  table: (props: ComponentProps<'table'>) => (
    <div className="scroller">
      <table {...props} />
    </div>
  ),
}

export const useMDXComponents = () => components
