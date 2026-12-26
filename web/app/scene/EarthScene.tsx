import { useEffect, useRef, useState } from 'react'
import { createEarth, type SceneProps } from './earth'

export default function EarthScene(props: SceneProps) {
  const { data, block, relief, word, tests, small, still, off } = props
  const host = useRef<HTMLDivElement>(null)
  const latest = useRef(props)
  latest.current = props
  const earth = useRef<ReturnType<typeof createEarth>>(undefined)
  const [failure, setFailure] = useState<{ reason: unknown }>()
  if (failure) throw failure.reason // for the Guard around it

  useEffect(() => {
    const made = createEarth(host.current!, latest)
    earth.current = made
    made.start().catch((reason: unknown) => setFailure({ reason }))
    return made.dispose
  }, [data, block, relief, word, tests, small, still])

  useEffect(() => earth.current?.switchOff(), [off])

  return <div ref={host} className="absolute inset-0 overflow-hidden" />
}
