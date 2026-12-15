import React, { useEffect, useState } from 'react'

/** Colores de gráficos: la paleta de la marca (siguen al modo claro/oscuro). */
export const CHART_COLORS = [
  'rgb(var(--c-bambu))',
  'rgb(var(--c-amber))',
  'rgb(var(--c-blue))',
  '#6f8f5e',
  'rgb(var(--c-coral))',
  '#b09a7a'
]

/** Bloque gris que late mientras carga algo. */
export function Skeleton({ className = '', style }: { className?: string; style?: React.CSSProperties }): React.JSX.Element {
  return <div className={`skeleton ${className}`} style={style} aria-hidden="true" />
}

/** Estado vacío cuidado: icono, título, explicación y, si hace falta, una acción. */
export function EmptyState({
  icon: Icon,
  title,
  text,
  action
}: {
  icon: React.ElementType
  title: string
  text?: string
  action?: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="flex flex-col items-center text-center py-10 px-6 fade-in">
      <div className="w-14 h-14 rounded-2xl bg-bambu/10 text-bambu flex items-center justify-center mb-3">
        <Icon size={26} />
      </div>
      <div className="font-semibold">{title}</div>
      {text && <p className="text-sm text-gray-500 mt-1 max-w-sm">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

/** true un instante después de montar: sirve para animar de 0 al valor real. */
export function useMounted(): boolean {
  const [m, setM] = useState(false)
  useEffect(() => {
    const id = requestAnimationFrame(() => setM(true))
    return () => cancelAnimationFrame(id)
  }, [])
  return m
}

/** Anillo con un segmento por material; el centro enseña el total. */
export function Donut({
  parts,
  center,
  sub,
  size = 168
}: {
  parts: { label: string; value: number }[]
  center: string
  sub?: string
  size?: number
}): React.JSX.Element {
  const mounted = useMounted()
  const total = parts.reduce((a, p) => a + p.value, 0) || 1
  const r = 38
  const C = 2 * Math.PI * r
  let acc = 0
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" className="shrink-0">
      <circle cx="50" cy="50" r={r} fill="none" stroke="rgb(var(--c-ink-700))" strokeWidth="12" />
      {parts.map((p, i) => {
        const len = (p.value / total) * C
        const gap = parts.length > 1 ? 0.8 : 0
        const el = (
          <circle
            key={p.label}
            cx="50"
            cy="50"
            r={r}
            fill="none"
            stroke={CHART_COLORS[i % CHART_COLORS.length]}
            strokeWidth="12"
            strokeDasharray={`${mounted ? Math.max(0, len - gap) : 0} ${C}`}
            strokeDashoffset={-acc}
            transform="rotate(-90 50 50)"
            style={{ transition: `stroke-dasharray .8s cubic-bezier(.2,.8,.2,1) ${i * 80}ms` }}
          >
            <title>{`${p.label}: ${Math.round(p.value)} g`}</title>
          </circle>
        )
        acc += len
        return el
      })}
      <text x="50" y={sub ? 49 : 53} textAnchor="middle" fontSize="12" fontWeight="700" fill="rgb(var(--c-gray-100))">{center}</text>
      {sub && <text x="50" y="60" textAnchor="middle" fontSize="5.5" fill="rgb(var(--c-gray-500))">{sub}</text>}
    </svg>
  )
}

/** Cifra grande del Panel. */
export function BigStat({
  icon: Icon,
  label,
  value,
  sub,
  tone
}: {
  icon: React.ElementType
  label: string
  value: string
  sub?: string
  tone?: 'warn'
}): React.JSX.Element {
  return (
    <div className="card card-hover p-5">
      <div className="flex items-center gap-2 text-xs text-gray-500 mb-2">
        <span className={`w-7 h-7 rounded-lg flex items-center justify-center ${tone === 'warn' ? 'bg-accent-coral/15 text-accent-coral' : 'bg-bambu/10 text-bambu'}`}>
          <Icon size={15} />
        </span>
        {label}
      </div>
      <div className={`text-[34px] leading-none font-bold tracking-tight tabular-nums ${tone === 'warn' ? 'text-accent-coral' : ''}`}>{value}</div>
      {sub && <div className="text-xs text-gray-500 mt-2">{sub}</div>}
    </div>
  )
}
