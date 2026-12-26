import { useSyncExternalStore } from 'react'

export function useMedia(query: string) {
  return useSyncExternalStore(
    (changed) => {
      const media = matchMedia(query)
      media.addEventListener('change', changed)
      return () => media.removeEventListener('change', changed)
    },
    () => matchMedia(query).matches,
    () => false,
  )
}

/** Phones and small windows get fewer particles and no smooth scrolling. */
export const useSmall = () => useMedia('(pointer: coarse), (max-width: 767px)')
export const useStill = () => useMedia('(prefers-reduced-motion: reduce)')
