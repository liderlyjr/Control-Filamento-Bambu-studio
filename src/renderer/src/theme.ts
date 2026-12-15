import { useEffect, useState, useCallback } from 'react'

export type ThemeChoice = 'auto' | 'light' | 'dark'
const KEY = 'nuum-theme'

function stored(): ThemeChoice {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'light' || v === 'dark' ? v : 'auto'
  } catch { return 'auto' }
}

function resolve(c: ThemeChoice): 'light' | 'dark' {
  if (c !== 'auto') return c
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function applyTheme(c: ThemeChoice): void {
  document.documentElement.dataset.theme = resolve(c)
}

// Se aplica antes del primer pintado para que no parpadee.
applyTheme(stored())

/** Tema claro/oscuro/automático. Es por PC (no se sincroniza por Drive). */
export function useTheme(): { choice: ThemeChoice; setChoice: (c: ThemeChoice) => void; toggle: () => void } {
  const [choice, setC] = useState<ThemeChoice>(stored)
  const setChoice = useCallback((c: ThemeChoice) => {
    try { localStorage.setItem(KEY, c) } catch { /* sin almacenamiento */ }
    window.dispatchEvent(new CustomEvent('nuum-theme', { detail: c }))
  }, [])
  useEffect(() => {
    const on = (e: Event): void => { const c = (e as CustomEvent<ThemeChoice>).detail; setC(c); applyTheme(c) }
    window.addEventListener('nuum-theme', on)
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
    const onMq = (): void => applyTheme(stored())
    mq?.addEventListener('change', onMq)
    return () => { window.removeEventListener('nuum-theme', on); mq?.removeEventListener('change', onMq) }
  }, [])
  const toggle = useCallback(() => setChoice(resolve(stored()) === 'dark' ? 'light' : 'dark'), [setChoice])
  return { choice, setChoice, toggle }
}
