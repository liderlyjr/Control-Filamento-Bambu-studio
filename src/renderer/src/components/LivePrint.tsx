import React from 'react'
import { Activity, Clock, Flag, Thermometer, Bed, Layers, Weight } from 'lucide-react'
import { useI18n } from '../i18n'
import { ColorSwatch } from './bits'
import { useMounted } from './ui'
import type { PrintStatus, Spool, AmsTray } from '../../../shared/types'

function fmtMin(min: number): string {
  if (min <= 0) return '0 min'
  const h = Math.floor(min / 60)
  const m = Math.round(min % 60)
  return h > 0 ? `${h} h ${m} min` : `${m} min`
}

/** Impresión en curso: progreso, tiempo que falta y a qué hora acaba, gramos gastados y bobina que se está usando. */
export function LivePrint({
  ps,
  tray,
  spool
}: {
  ps: PrintStatus
  tray?: AmsTray
  spool?: Spool
}): React.JSX.Element {
  const { t } = useI18n()
  const mounted = useMounted()
  const pct = Math.max(0, Math.min(100, ps.percent ?? 0))
  const R = 44
  const C = 2 * Math.PI * R
  const paused = ps.state === 'PAUSE'
  const prep = ps.state === 'PREPARE'
  const eta = ps.remainingMin != null ? new Date(Date.now() + ps.remainingMin * 60000) : null
  const usedG = ps.plannedG != null ? Math.round((ps.plannedG * pct) / 100 * 10) / 10 : null
  // Gramos que este proyecto saca de la bobina activa (si el 3MF lo dice) o, si solo hay un filamento, todos.
  const activeIdx = ps.activeTray
  const mine = ps.plannedFilaments?.find((f) => f.trayIndex === activeIdx) ?? (ps.plannedFilaments?.length === 1 ? ps.plannedFilaments[0] : undefined)
  const afterG = spool && mine ? Math.max(0, Math.round(spool.remainingG - mine.grams)) : null
  const color = paused ? 'rgb(var(--c-amber))' : 'rgb(var(--c-bambu))'
  const hex = spool?.colorHex ?? tray?.colorHex ?? '#ebe3d6'

  return (
    <div className="card p-5 fade-in">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Activity size={18} className={paused ? 'text-accent-amber' : 'text-bambu'} />
          <h2 className="font-semibold">{t('dash.livePrint')}</h2>
          <span className="relative flex h-2 w-2 ml-1">
            {!paused && <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-bambu opacity-60" />}
            <span className={`relative inline-flex rounded-full h-2 w-2 ${paused ? 'bg-accent-amber' : 'bg-bambu'}`} />
          </span>
        </div>
        <span className={`chip ${paused ? 'text-accent-amber' : 'text-bambu'}`}>{ps.state ? t(`state.${ps.state}`) : ''}</span>
      </div>

      <div className="flex gap-6 items-center">
        <div className="relative shrink-0" style={{ width: 132, height: 132 }}>
          <svg viewBox="0 0 100 100" width="132" height="132">
            <circle cx="50" cy="50" r={R} fill="none" stroke="rgb(var(--c-ink-700))" strokeWidth="8" />
            <circle
              cx="50" cy="50" r={R} fill="none" stroke={color} strokeWidth="8" strokeLinecap="round"
              strokeDasharray={`${mounted ? (pct / 100) * C : 0} ${C}`} transform="rotate(-90 50 50)"
              style={{ transition: 'stroke-dasharray 1s cubic-bezier(.2,.8,.2,1)' }}
            />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-3xl font-bold tabular-nums leading-none">{Math.round(pct)}<span className="text-base">%</span></span>
            {ps.layer != null && ps.totalLayers != null && (
              <span className="text-[10px] text-gray-500 mt-1 flex items-center gap-1"><Layers size={10} />{ps.layer}/{ps.totalLayers}</span>
            )}
          </div>
        </div>

        <div className="flex-1 min-w-0">
          {ps.taskName && <div className="font-semibold truncate text-[15px]" title={ps.taskName}>{ps.taskName}</div>}
          {prep && <div className="text-xs text-gray-500 mt-0.5">{t('live.preparing')}</div>}
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 mt-3">
            <Metric icon={<Clock size={14} className="text-accent-blue" />} label={t('live.remaining')} value={ps.remainingMin != null ? fmtMin(ps.remainingMin) : '—'} />
            <Metric icon={<Flag size={14} className="text-accent-amber" />} label={t('live.finishes')} value={eta ? eta.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : '—'} />
            <Metric icon={<Weight size={14} className="text-bambu" />} label={t('live.gramsUsed')} value={usedG != null ? `${usedG} g` : '—'} hint={ps.plannedG != null ? t('live.ofTotal', { g: ps.plannedG }) : t('live.checkHint')} />
            <Metric icon={<Thermometer size={14} className="text-accent-amber" />} label={t('live.temps')} value={`${Math.round(ps.nozzleTemp ?? 0)}° · ${Math.round(ps.bedTemp ?? 0)}°`} hint={`${t('inv.nozzle')} · ${t('inv.bed')}`} />
          </div>
        </div>
      </div>

      {(spool || tray) && (
        <div className="flex items-center gap-3 mt-4 pt-3 border-t border-ink-700/50">
          <span className="text-xs text-gray-500">{t('dash.activeFilament')}</span>
          <ColorSwatch hex={hex} size={26} ring />
          <div className="min-w-0 flex-1">
            <div className="text-sm truncate">
              {spool ? `${spool.brand} ${spool.material} · ${spool.colorName}` : (tray?.brand ?? tray?.type)}
              {tray && <span className="text-gray-500"> · {t('dash.slot')} {tray.slot + 1}</span>}
            </div>
            {spool && (
              <div className="text-[11px] text-gray-500">
                {Math.round(spool.remainingG)} g {t('live.leftNow')}{afterG != null ? ` · ${t('live.leftAfter', { g: afterG })}` : ''}
              </div>
            )}
          </div>
          {afterG != null && afterG <= 0 && <span className="chip text-accent-coral">{t('live.wontReach')}</span>}
        </div>
      )}
    </div>
  )
}

function Metric({ icon, label, value, hint }: { icon: React.ReactNode; label: string; value: string; hint?: string }): React.JSX.Element {
  return (
    <div className="rounded-xl bg-ink-750 px-3 py-2 min-w-0">
      <div className="flex items-center gap-1.5 text-[10.5px] uppercase tracking-wide text-gray-500">{icon}{label}</div>
      <div className="text-[15px] font-semibold tabular-nums mt-0.5 truncate">{value}</div>
      {hint && <div className="text-[10px] text-gray-500 truncate">{hint}</div>}
    </div>
  )
}
