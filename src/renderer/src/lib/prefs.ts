import { useCallback, useState } from 'react'

/** Estado que se acuerda entre sesiones (por PC, en localStorage). */
export function usePersisted<T extends string>(key: string, initial: T, allowed?: readonly T[]): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => {
    try {
      const s = localStorage.getItem('nuum-pref-' + key) as T | null
      if (s && (!allowed || allowed.includes(s))) return s
    } catch { /* sin almacenamiento */ }
    return initial
  })
  const set = useCallback((x: T) => {
    setV(x)
    try { localStorage.setItem('nuum-pref-' + key, x) } catch { /* sin almacenamiento */ }
  }, [key])
  return [v, set]
}
