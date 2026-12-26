import { page } from '../lib/page'

export type Note = {
  slug: string
  title: string
  /** The finding in one sentence. It is what the list shows, so nobody has to open a note to learn how it ended. */
  answer: string
}

export const notes: Note[] = [
  {
    slug: 'how-it-works',
    title: 'How the model works',
    answer:
      'The whole method in one place, from ten thousand downloads to the two tests on countries it had never seen.',
  },
  {
    slug: 'missed-shaking',
    title: 'Half of the strong shaking gets missed',
    answer:
      'The model catches 48% of it. A formula that is handed the true magnitude and location catches even less.',
  },
  {
    slug: 'big-quakes-start-small',
    title: 'A magnitude 7 starts like a 5',
    answer: 'Three seconds in, two very different quakes can look the same. The model says so too.',
  },
  {
    slug: 'station-memory',
    title: 'Letting stations remember',
    answer:
      'Keeping track of past mistakes at each station cut the error by 15%, without any retraining.',
  },
  {
    slug: 'more-data',
    title: 'Ten times more data',
    answer: 'I expected a lot from it. On countries the model had not seen, it gave 6%.',
  },
  {
    slug: 'physics-in-attention',
    title: 'Teaching the network some physics',
    answer:
      'It beat plain attention, then lost to a version that worked the geometry out by itself.',
  },
  {
    slug: 'average-of-two',
    title: 'An average that worked in one country',
    answer:
      'Mixing in a simpler network helped with deep quakes in New Zealand and hurt in Italy, so it stayed out.',
  },
  {
    slug: 'soil-map',
    title: 'The soil map that didn’t help',
    answer: 'Soft ground does shake harder. The global map just doesn’t show it where I needed it.',
  },
]

export const noteAt = (path: string) => {
  const slug = path.replace(/\/$/, '').split('/').at(-1)
  return notes.findIndex((n) => n.slug === slug)
}

export const noteMeta = (slug: string) => () => {
  const note = notes.find((n) => n.slug === slug)!
  return page(`${note.title} | Foreshake`, note.answer)
}
