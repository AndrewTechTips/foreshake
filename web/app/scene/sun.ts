const radians = Math.PI / 180

/**
 * Where the sun is at a moment, seen from a place: a unit vector with east +x, up +y, south +z.
 * Low precision formulas of the Astronomical Almanac, good to a few hundredths of a degree.
 */
export function sunAt(time: number, lat: number, lon: number): [number, number, number] {
  const days = time / 86_400_000 - 10957.5 // since noon on 1 January 2000
  const g = (357.529 + 0.98560028 * days) * radians
  const along =
    (280.459 + 0.98564736 * days + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * radians
  const tilt = 23.439 * radians
  const ascension = Math.atan2(Math.cos(tilt) * Math.sin(along), Math.cos(along))
  const [sin, cos] = [
    Math.sin(tilt) * Math.sin(along),
    Math.cos(Math.asin(Math.sin(tilt) * Math.sin(along))),
  ]
  const hour = (280.46062 + 360.98564737 * days + lon) * radians - ascension
  const [sin0, cos0] = [Math.sin(lat * radians), Math.cos(lat * radians)]
  return [
    -cos * Math.sin(hour),
    sin0 * sin + cos0 * cos * Math.cos(hour),
    -(cos0 * sin - sin0 * cos * Math.cos(hour)),
  ]
}
