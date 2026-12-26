import { mix, still, type Shot } from '~/scene/shot'

/** One screen of the story. The shot's `seconds` is the moment the screen stops on. */
export type Beat = {
  title: string
  text: string
  /** Its name on the seismogram at the edge of the page. */
  mark: string
  shot: Shot
}

const shot = (from: Partial<Shot>): Shot => ({ ...still, aside: 0.11, ...from })
const plot = (from: Partial<Shot>) =>
  shot({ seconds: 105, turn: 0, tilt: 0, away: 9.4, height: 0, aside: 0.17, cloud: 1, ...from })

export const beats: Beat[] = [
  {
    title: 'Foreshake',
    text: 'An early warning model for earthquakes, followed through a single one: Vrancea, Romania, 18 November 2026.',
    mark: 'The start',
    shot: shot({ title: 1, tilt: 0.02, height: 0, aside: 0 }),
  },
  {
    title: 'A fault slips 127 km down',
    text: 'Nobody has felt anything yet. Two waves leave the same point, and one of them is faster.',
    mark: 'The fault slips',
    shot: shot({ seconds: 0.6, turn: -0.35, tilt: 0.12, away: 8.6, height: -0.75 }),
  },
  {
    title: 'The fast wave reaches a station',
    text: 'It pushes the rock back and forth. It is weak, but it gets there first, and its first seconds already say something about what follows.',
    mark: 'First station',
    shot: shot({ seconds: 16.8, turn: -0.15, tilt: 0.2, away: 8.4, height: -0.6 }),
  },
  {
    title: 'Three stations agree',
    text: 'One station on its own could be a passing lorry. The warning clock starts here.',
    mark: 'Three stations agree',
    shot: shot({ seconds: 18, turn: 0.1, tilt: 0.34, away: 7.4, height: -0.35 }),
  },
  {
    title: 'Magnitude 5.5, give or take 0.2',
    text: 'That is the answer after five seconds of signal. The arcs run between the stations that paid the most attention to each other. The catalogue settled on 5.3.',
    mark: 'The first answer',
    shot: shot({ seconds: 21.8, turn: 0.3, tilt: 0.62, away: 7.6, height: -0.2, beams: 1 }),
  },
  {
    title: 'The strong wave reaches Focșani',
    text: 'The second wave shakes the ground from side to side. This is the one that does the damage.',
    mark: 'Focșani',
    shot: shot({ seconds: 32.7, turn: 0.05, tilt: 0.36, away: 8 }),
  },
  {
    title: 'Then Bucharest, 27 seconds after the warning clock started',
    text: 'The shaking there was weak this time. In a real system, sending the alert would use up some of those seconds.',
    mark: 'Bucharest',
    shot: shot({ seconds: 44.7, turn: -0.25, tilt: 0.42, away: 8.2, height: -0.25 }),
  },
  {
    title: 'What it said, and what came',
    text: 'Drag the line. Left of it, the shaking the model expected at each station after five seconds. Right of it, what the instruments recorded. A typical station here is off by a factor of two, and one by six.',
    mark: 'Predicted and measured',
    shot: shot({ seconds: 105, turn: 0.12, tilt: 0.5, away: 7.3, height: 0, bars: 1 }),
  },
  {
    title: '824 quakes it had never seen',
    text: 'One quake proves nothing. Romania was left out of the training, and these are all its quakes with enough good recordings, 2012 to 2026. Each dot is one station in one of them. On the line, the answer is right. This is the classical method, off by 3.2 times on average.',
    mark: 'Romania, the classical method',
    shot: plot({}),
  },
  {
    title: 'The same places, answered by the model',
    text: 'Now off by 1.9 times. The strongest shaking still comes out too weak more often than too strong.',
    mark: 'Romania, the model',
    shot: plot({ better: 1 }),
  },
  {
    title: 'Then Alaska, 1,334 more',
    text: 'A second country the model had not seen, tested once, with nothing changed. The classical method is off by 3.4 times here and the model by 2.2.',
    mark: 'Alaska',
    shot: plot({ better: 1, region: 1 }),
  },
]

const ease = (x: number) => x * x * (3 - 2 * x)

/** What to draw at a scroll position measured in screens. */
export function storyAt(progress: number) {
  const p = Math.min(Math.max(progress, 0), beats.length - 1)
  const i = Math.min(Math.floor(p), beats.length - 2)
  const share = ease(Math.min(Math.max((p - i - 0.15) / 0.7, 0), 1)) // each screen holds still for a moment
  return mix(beats[i].shot, beats[i + 1].shot, share)
}

/** The second of the quake that belongs to a place on the seismogram. Between two screens it runs evenly. */
export function momentAt(progress: number) {
  const p = Math.min(Math.max(progress, 0), beats.length - 1)
  const i = Math.min(Math.floor(p), beats.length - 2)
  const [from, to] = [beats[i].shot.seconds, beats[i + 1].shot.seconds]
  return from + (to - from) * (p - i)
}
