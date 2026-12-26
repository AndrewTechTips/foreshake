const LONG = 3.2 // seconds until everything is still again

/**
 * How far the camera is pushed when the strong wave gets to a place, in scene units.
 * It starts only when the clock passes that second going forward, and then runs in real time, so it ends even if the
 * page is stopped there.
 */
export function createSway() {
  let before = Infinity
  let since = LONG
  return (seconds: number, at: number | undefined, delta: number) => {
    const passed = at !== undefined && before < at && seconds >= at && seconds - before < 4
    since = passed ? 0 : Math.min(since + delta, LONG)
    before = seconds
    if (since >= LONG) return { x: 0, y: 0, moving: false }
    const strength = 0.055 * Math.min(since / 0.25, 1) * Math.exp(-since * 1.3) * (1 - since / LONG)
    // mostly from side to side, like the wave itself
    return {
      x: strength * (Math.sin(since * 13) + 0.5 * Math.sin(since * 21.7)),
      y: strength * 0.3 * Math.sin(since * 17.3),
      moving: true,
    }
  }
}
