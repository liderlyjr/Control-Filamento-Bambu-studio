import React, { useEffect, useMemo, useRef, useState } from 'react'
import { FileUp, CheckCircle2, AlertTriangle, XCircle, HelpCircle, Loader2, Clock3 } from 'lucide-react'
import { useData } from '../state'
import { useI18n } from '../i18n'
import { ColorSwatch } from './bits'
import { checkJob, type CheckStatus, type PrintJob } from '../../../shared/print-job'

/** Archivo soltado en cualquier parte de la ventana antes de que el panel estuviera abierto. */
let pendingFile: File | null = null
export function queueJobFile(f: File): void {
  pendingFile = f
  window.dispatchEvent(new Event('nuum:job-file'))
}

const STATUS: Record<CheckStatus, { color: string; bg: string; Icon: React.ElementType }> = {
  ok: { color: '#3f7d4e', bg: '#3f7d4e14', Icon: CheckCircle2 },
  low: { color: '#c9822b', bg: '#c9822b17', Icon: AlertTriangle },
  short: { color: '#c84b58', bg: '#c84b5817', Icon: XCircle },
  unknown: { color: '#7d706a', bg: '#7d706a14', Icon: HelpCircle }
}

export const euro = (v: number): string => v.toLocaleString('es-ES', { style: 'currency', currency: 'EUR' })

export function PrintCheck(): React.JSX.Element {
  const { data } = useData()
  const { t } = useI18n()
  const [job, setJob] = useState<PrintJob | null>(null)
  const [plate, setPlate] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [drag, setDrag] = useState(false)
  const [recent, setRecent] = useState<{ file: string; name: string; modified: string }[]>([])
  const dragDepth = useRef(0)

  useEffect(() => {
    const onPick = (): void => { void load(window.api.pickJob()) }
    window.addEventListener('nuum:pick-job', onPick)
    return () => window.removeEventListener('nuum:pick-job', onPick)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    void window.api.recentJobs().then(setRecent).catch(() => setRecent([]))
  }, [])

  const load = async (p: Promise<{ ok: boolean; job?: PrintJob; error?: string } | null>): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      const r = await p
      if (!r) return
      if (!r.ok || !r.job) { setError(r.error ?? t('check.readFail')); return }
      setJob(r.job)
      setPlate(0)
    } finally {
      setBusy(false)
    }
  }

  // Archivos soltados en la ventana (App los manda aquí).
  useEffect(() => {
    const take = (): void => {
      if (!pendingFile) return
      const f = pendingFile
      pendingFile = null
      void load(window.api.readJobFile(f))
    }
    take()
    window.addEventListener('nuum:job-file', take)
    return () => window.removeEventListener('nuum:job-file', take)
  }, [])

  const current = job?.plates[plate]
  const result = useMemo(
    () => (current ? checkJob(current.filaments, data.spools, data.settings.lowStockThreshold, data.settings.defaultPricePerKg ?? 0) : null),
    [current, data.spools, data.settings.lowStockThreshold, data.settings.defaultPricePerKg]
  )

  // La impresora usará esta comprobación al empezar y, sin Bambu Cloud, para descontar al terminar.
  useEffect(() => {
    if (job && current) void window.api.rememberJob(job.name, current.filaments)
  }, [job, current])

  const onDrop = (e: React.DragEvent): void => {
    e.preventDefault()
    e.stopPropagation()
    dragDepth.current = 0
    setDrag(false)
    const f = e.dataTransfer.files[0]
    if (f) void load(window.api.readJobFile(f))
  }

  const headline = result ? t(`check.head.${result.status}`) : ''
  const S = result ? STATUS[result.status] : STATUS.ok

  return (
    <div
      className="card p-5"
      data-tour="print-check"
      onDragEnter={(e) => { e.preventDefault(); dragDepth.current++; setDrag(true) }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={() => { dragDepth.current = Math.max(0, dragDepth.current - 1); if (!dragDepth.current) setDrag(false) }}
      onDrop={onDrop}
    >
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <FileUp size={18} className="text-bambu" />
          <h2 className="font-semibold">{t('check.title')}</h2>
        </div>
        <button className="btn-ghost py-1.5 text-xs" onClick={() => load(window.api.pickJob())} disabled={busy}>
          {busy ? <Loader2 size={14} className="animate-spin" /> : <FileUp size={14} />} {t('check.open')}
        </button>
      </div>

      {!job && (
        <div
          className={`rounded-xl border-2 border-dashed px-4 py-5 text-center transition-colors ${drag ? 'border-bambu bg-bambu/5' : 'border-ink-600'}`}
        >
          <div className="text-sm text-gray-300">{busy ? t('check.reading') : t('check.drop')}</div>
          <div className="text-xs text-gray-500 mt-1">{t('check.dropHint')}</div>
        </div>
      )}

      {!job && recent.length > 0 && (
        <div className="mt-3">
          <div className="text-[11px] text-gray-500 mb-1.5">{t('check.recent')}</div>
          <div className="flex flex-wrap gap-1.5">
            {recent.slice(0, 6).map((r) => (
              <button key={r.file} className="chip hover:border-bambu/50" title={r.file} onClick={() => load(window.api.readJobPath(r.file))}>
                {r.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {error && <p className="text-xs text-accent-red mt-3">{error}</p>}

      {job && current && result && (
        <div className={`${drag ? 'opacity-60' : ''}`}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-medium truncate">{job.name}</div>
              <div className="text-[11px] text-gray-500 mt-0.5 flex items-center gap-2 flex-wrap">
                <span>{t(`check.src.${job.source}`)}</span>
                <span>· {Math.round(current.grams)} g</span>
                {current.minutes ? (
                  <span className="flex items-center gap-1">· <Clock3 size={11} /> {Math.floor(current.minutes / 60)} h {current.minutes % 60} min</span>
                ) : null}
                {result.costEUR > 0 && (
                  <span className="flex items-center gap-1">
                    · {t('check.cost')} {euro(result.costEUR)}{result.costApprox ? ` (${t('check.approx')})` : ''}
                  </span>
                )}
              </div>
            </div>
            <button className="text-xs text-gray-500 hover:text-gray-300 shrink-0" onClick={() => { setJob(null); setError(null) }}>
              {t('check.other')}
            </button>
          </div>

          {job.plates.length > 1 && (
            <div className="flex gap-1 mt-3 flex-wrap">
              {job.plates.map((p, i) => (
                <button
                  key={p.index}
                  onClick={() => setPlate(i)}
                  className={`px-2.5 py-1 rounded-lg text-xs ${i === plate ? 'bg-bambu text-on-bambu' : 'bg-ink-750 text-gray-400 hover:text-gray-200'}`}
                >
                  {t('check.plate')} {p.index} · {Math.round(p.grams)} g
                </button>
              ))}
            </div>
          )}

          <div className="rounded-xl px-3 py-2 mt-3 flex items-center gap-2 text-sm font-medium" style={{ background: S.bg, color: S.color }}>
            <S.Icon size={16} /> {headline}
          </div>

          <div className="mt-3 divide-y divide-ink-700/60">
            {result.rows.map((r, i) => {
              const st = STATUS[r.status]
              const pct = r.spool ? Math.min(100, Math.max(0, (r.filament.grams / Math.max(1, r.haveG)) * 100)) : 0
              return (
                <div key={i} className="py-2.5 flex items-center gap-3">
                  <ColorSwatch hex={r.spool?.colorHex ?? r.filament.color ?? '#ebe3d6'} size={26} />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm truncate">
                      {r.spool ? `${r.spool.brand} ${r.spool.material} · ${r.spool.colorName}` : `${r.filament.type ?? ''} ${r.filament.color ?? ''} · ${t('check.notInInventory')}`}
                      {r.spool?.amsSlot != null && <span className="text-gray-500 text-xs"> · AMS {r.spool.amsSlot + 1}</span>}
                    </div>
                    {r.spool && (
                      <div className="h-1.5 w-full rounded-full bg-ink-900 mt-1 overflow-hidden">
                        <div className="h-full rounded-full" style={{ width: `${pct}%`, background: st.color }} />
                      </div>
                    )}
                    {r.status === 'short' && (
                      <div className="text-[11px] mt-1" style={{ color: st.color }}>
                        {t('check.missing', { g: -r.afterG })}
                        {r.alternative ? ` ${t('check.alternative', { name: `${r.alternative.brand} ${r.alternative.colorName}`, g: Math.round(r.alternative.remainingG) })}` : ''}
                      </div>
                    )}
                    {r.status === 'low' && <div className="text-[11px] mt-1" style={{ color: st.color }}>{t('check.willBeLow', { g: r.afterG })}</div>}
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-semibold" style={{ color: st.color }}>{Math.round(r.filament.grams)} g</div>
                    <div className="text-[11px] text-gray-500">{r.spool ? t('check.have', { g: r.haveG }) : '—'}</div>
                  </div>
                </div>
              )
            })}
          </div>
          {job.source === 'estimate' && <p className="text-[11px] text-gray-500 mt-2">{t('check.estimateNote')}</p>}
        </div>
      )}
    </div>
  )
}
