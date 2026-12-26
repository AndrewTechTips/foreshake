import { useEffect, useState } from 'react'
import { once } from '~/data/quake'

/** A figure's numbers, loaded when the figure is. `failed` lets it say so instead of staying empty. */
export function useData<T>(file: string) {
  const [data, setData] = useState<T>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let gone = false
    once(file, (a) => a.json() as Promise<T>)
      .then((v) => !gone && setData(v))
      .catch(() => !gone && setFailed(true))
    return () => {
      gone = true
    }
  }, [file])
  return { data, failed }
}

export const lost = 'The numbers behind this figure didn’t load. Reload the page to try again.'
