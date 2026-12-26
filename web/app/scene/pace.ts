const FRAMES = 45

/**
 * Decides how much to draw from how long frames take. Level 0 is everything.
 * It starts at `start` and tries the richer levels one by one while there is time left.
 * Some browsers cap the page at 30 frames whatever is on it (an iPhone saving battery does), and there drawing less
 * only makes the picture worse. So if a lower level isn't clearly faster, it goes back and stays there.
 */
export function createPace(levels: number, start = 0) {
  let [frames, spent, level, before, settled] = [0, 0, start, 0, false]
  let richest = 0
  let climbed = false
  return (seconds: number) => {
    if (settled || seconds > 0.1) return level // a long gap means the page was idle, not slow
    frames++
    spent += seconds
    if (frames < FRAMES) return level
    const average = spent / frames
    frames = spent = 0
    if (climbed && average > 0.0185) {
      level++
      richest = level
      climbed = false
    } else if (before && average > before * 0.85) {
      level--
      settled = true
    } else if (average > 0.0205 && level < levels - 1) {
      before = average
      level++
      richest = level
      climbed = false
    } else {
      before = 0
      climbed = average < 0.0178 && level > richest
      if (climbed) level--
    }
    return level
  }
}
