import React, { useEffect, useState } from 'react'
import nuumLogo from '../assets/nuum-logo.svg'

const START = Date.now()
const MIN_MS = 1100

/** Bienvenida corta con el logo de Nuum al abrir la app (y mientras cargan los datos). */
export function Splash({ ready }: { ready: boolean }): React.JSX.Element | null {
  const [minDone, setMinDone] = useState(Date.now() - START >= MIN_MS)
  const [gone, setGone] = useState(false)
  useEffect(() => {
    const a = setTimeout(() => setMinDone(true), Math.max(0, MIN_MS - (Date.now() - START)))
    return () => clearTimeout(a)
  }, [])
  const leaving = ready && minDone
  useEffect(() => {
    if (!leaving) return
    const b = setTimeout(() => setGone(true), 450)
    return () => clearTimeout(b)
  }, [leaving])
  if (gone) return null
  return (
    <div
      className={`fixed inset-0 z-[200] flex flex-col items-center justify-center bg-[#4a1220] transition-opacity duration-500 ${leaving ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}
    >
      <img src={nuumLogo} alt="Nuum Lab" className="splash-logo w-28 h-28 rounded-3xl shadow-2xl" />
      <div className="splash-text mt-6 text-[#efddbf] text-lg font-semibold tracking-wide">Nuum Lab</div>
      <div className="splash-text mt-1 text-[#efddbf]/70 text-sm">Entre dos, capa a capa.</div>
    </div>
  )
}
