import { useEffect, useRef } from 'react'

/** The element leans towards a mouse that comes close, and springs back when it leaves. */
export function useMagnet<T extends HTMLElement>(reach = 0.28) {
  const ref = useRef<T>(null)
  useEffect(() => {
    const element = ref.current
    if (
      !element ||
      !matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches
    )
      return
    let [x, y, toX, toY, frame] = [0, 0, 0, 0, 0]
    const step = () => {
      x += (toX - x) * 0.16
      y += (toY - y) * 0.16
      const settled = Math.abs(toX - x) + Math.abs(toY - y) < 0.05
      if (settled) [x, y] = [toX, toY]
      element.style.translate = `${x.toFixed(2)}px ${y.toFixed(2)}px`
      frame = settled ? 0 : requestAnimationFrame(step)
    }
    const pull = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      const box = element.getBoundingClientRect()
      toX = (e.clientX - box.left + x - box.width / 2) * reach
      toY = (e.clientY - box.top + y - box.height / 2) * reach
      frame ||= requestAnimationFrame(step)
    }
    const release = () => {
      toX = toY = 0
      frame ||= requestAnimationFrame(step)
    }
    element.addEventListener('pointermove', pull)
    element.addEventListener('pointerleave', release)
    return () => {
      cancelAnimationFrame(frame)
      element.removeEventListener('pointermove', pull)
      element.removeEventListener('pointerleave', release)
    }
  }, [reach])
  return ref
}
