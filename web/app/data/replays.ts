import type { Block } from '~/scene/place'

export type Replay = {
  /** The name of its files in public/data. */
  file: string
  slug: string
  place: string
  date: string
  /** Known before its files arrive, so the page can say it at once. A test checks both against the data. */
  magnitude: string
  depth: number
  block: Block
  relief?: string
  /** The station that can be listened to. */
  sound: string
  /** What to look for. */
  note: string
}

const romania: Block = { lat: 45.8, lon: 26.15, width: 6.1, length: 5 }

export const replays: Replay[] = [
  {
    file: 'vrancea_2026',
    sound: 'PANC',
    slug: 'vrancea-2026',
    magnitude: '5.3',
    depth: 127,
    place: 'Vrancea',
    date: '18 November 2026',
    block: romania,
    relief: 'romania',
    note: 'The one from the front page. The magnitude is close from the first second. Vaslui shook six times harder than the model expected after five.',
  },
  {
    file: 'vrancea_2024',
    sound: 'PLOR',
    slug: 'vrancea-2024',
    magnitude: '5.4',
    depth: 128,
    place: 'Vrancea',
    date: '16 September 2024',
    block: romania,
    relief: 'romania',
    note: 'The magnitude was 5.4. Between three and ten seconds the model says 5.3 or 5.4, while the classical method stays between 5.6 and 5.8.',
  },
  {
    file: 'vrancea_2018',
    sound: 'PLOR6',
    slug: 'vrancea-2018',
    magnitude: '5.8',
    depth: 151,
    place: 'Vrancea',
    date: '28 October 2018',
    block: romania,
    relief: 'romania',
    note: 'The strongest of the three from Vrancea. For the first six seconds the model puts it about 60 km down, then drops it to 120. It was at 151.',
  },
  {
    file: 'anchorage_2018',
    sound: 'K203',
    slug: 'anchorage-2018',
    magnitude: '7.1',
    depth: 47,
    place: 'Anchorage',
    date: '30 November 2018',
    block: { lat: 61.5, lon: -149.6, width: 4.5, length: 4.6 },
    relief: 'alaska',
    note: 'Magnitude 7.1, 14 km from the city. The model says 6.0 after five seconds and 6.4 after twenty, which is far too low. One of the research notes is about why.',
  },
  {
    file: 'iniskin_2016',
    sound: 'BRLK',
    slug: 'iniskin-2016',
    magnitude: '7.1',
    depth: 126,
    place: 'Iniskin',
    date: '24 January 2016',
    block: { lat: 60.4, lon: -151.2, width: 4.7, length: 3.6 },
    relief: 'alaska',
    note: 'Also a 7.1, with only five stations, all on the same side of it. After five seconds the model has it 100 km away from where it was and expects far too little shaking.',
  },
]

export const replayOf = (slug?: string) => replays.find((r) => r.slug === slug) ?? replays[0]
