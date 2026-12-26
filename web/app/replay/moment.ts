/** A second of a replay, written in its address: ?t=21.5&off=PLOR */
export type Moment = { seconds?: number; off?: string }

export function readMoment(search: string): Moment {
  const all = new URLSearchParams(search)
  const seconds = Number(all.get('t') ?? NaN)
  return {
    seconds: Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined,
    off: all.get('off') ?? undefined,
  }
}

export function writeMoment({ seconds, off }: Moment) {
  const all = new URLSearchParams()
  if (seconds !== undefined) all.set('t', String(Math.round(seconds * 10) / 10))
  if (off) all.set('off', off)
  return all.size ? `?${all}` : ''
}
