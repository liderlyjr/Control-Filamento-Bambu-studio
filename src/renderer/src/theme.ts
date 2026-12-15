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

export type Accent = 'wine' | 'blue' | 'green' | 'orange' | 'graphite'
export const ACCENTS: { id: Accent; hex: string }[] = [
  { id: 'wine', hex: '#4e1a2a' },
  { id: 'blue', hex: '#1f4e79' },
  { id: 'green', hex: '#2f5d43' },
  { id: 'orange', hex: '#9a4a1c' },
  { id: 'graphite', hex: '#2e2e33' }
]
const AKEY = 'nuum-accent'
function storedAccent(): Accent {
  try {
    const v = localStorage.getItem(AKEY) as Accent | null
    if (v && ACCENTS.some((a) => a.id === v)) return v
  } catch { /* sin almacenamiento */ }
  return 'wine'
}
export function applyAccent(a: Accent): void {
  if (a === 'wine') delete document.documentElement.dataset.accent
  else document.documentElement.dataset.accent = a
}

/** Color de acento elegido (por PC). */
export function useAccent(): [Accent, (a: Accent) => void] {
  const [a, setA] = useState<Accent>(storedAccent)
  const set = useCallback((x: Accent) => {
    try { localStorage.setItem(AKEY, x) } catch { /* sin almacenamiento */ }
    applyAccent(x)
    setA(x)
  }, [])
  return [a, set]
}

// Se aplica antes del primer pintado para que no parpadee.
applyTheme(stored())
applyAccent(storedAccent())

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
