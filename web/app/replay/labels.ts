import type { Point, Projection } from '~/scene/earth'

export type Label = { element: HTMLElement; lat: number; lon: number }

/** Puts the names over their places. Where two would touch, the one that comes later in the list is left out. */
export function placeLabels(
  labels: Label[],
  { onGround, width, height }: Projection,
  ...taken: [Point, Point][] // corners of what is already there
) {
  // all the sizes first: asking for one after moving a label makes the browser lay the page out again
  const sizes = labels.map(({ element }) => [element.offsetWidth, element.offsetHeight])
  labels.forEach(({ element, lat, lon }, i) => {
    const [x, y] = onGround(lat, lon)
    const [w, h] = sizes[i]
    const flip = x + w + 16 > width
    const left = flip ? x - w - 10 : x + 10
    const box: [Point, Point] = [
      [left - 12, y - h / 2 - 1],
      [left + w + 4, y + h / 2 + 1],
    ]
    const hidden =
      box[0][0] < -8 ||
      box[1][1] > height ||
      taken.some(
        ([a, b]) => a[0] < box[1][0] && b[0] > box[0][0] && a[1] < box[1][1] && b[1] > box[0][1],
      )
    if (!hidden) taken.push(box)
    element.dataset.flip = flip ? 'yes' : 'no'
    element.style.opacity = hidden ? '0' : '1'
    element.style.transform = `translate(${left.toFixed(1)}px, ${(y - h / 2).toFixed(1)}px)`
  })
}
