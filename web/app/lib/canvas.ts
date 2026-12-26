/**
 * A clean canvas to draw on, in CSS pixels. Its real size is only touched when it changed: setting it makes the browser
 * throw the picture away and get new memory for it, which is too much to ask on every frame of an animation.
 */
export function clean(canvas: HTMLCanvasElement) {
  const sharp = Math.min(devicePixelRatio, 2)
  const [w, h] = [canvas.clientWidth, canvas.clientHeight]
  const [wide, tall] = [Math.round(w * sharp), Math.round(h * sharp)]
  if (canvas.width !== wide) canvas.width = wide
  if (canvas.height !== tall) canvas.height = tall
  const pen = canvas.getContext('2d')
  if (!pen) return
  pen.setTransform(sharp, 0, 0, sharp, 0, 0)
  pen.clearRect(0, 0, w, h)
  return { pen, w, h }
}
