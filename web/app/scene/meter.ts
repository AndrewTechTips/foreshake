import type { WebGLRenderer } from 'three'

/** Shows how fast the scene is drawn, for trying the site on a new phone. It is there when the address ends in ?fps. */
export function createMeter(host: HTMLElement, renderer: WebGLRenderer) {
  const gl = renderer.getContext()
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  const card = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : ''
  const box = document.createElement('pre')
  box.style.cssText =
    'position:absolute;left:8px;top:72px;margin:0;padding:6px 9px;font:12px/1.5 ui-monospace,monospace;' +
    'background:rgb(0 0 0/.65);color:#e3e8e4;pointer-events:none;white-space:pre-wrap;max-width:calc(100% - 34px)'
  host.append(box)
  let [frames, since, last, longest] = [0, performance.now(), performance.now(), 0]
  let [busy, late] = [0, 0]
  return (report: string, finished: number) => {
    const now = performance.now()
    frames++
    longest = Math.max(longest, now - last)
    last = now
    busy += finished
    if (finished > 0.025) late++
    if (now - since < 500) return
    const rate = Math.round((frames * 1000) / (now - since))
    box.textContent =
      `${rate} frames a second, longest ${Math.round(longest)} ms\n` +
      `card: ${Math.round((busy / frames) * 1000)} ms a frame, ${Math.round((late / frames) * 100)}% late\n${report}\n${card}`
    ;[frames, since, longest, busy, late] = [0, now, 0, 0, 0]
  }
}
