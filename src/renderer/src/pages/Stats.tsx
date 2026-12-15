import React, { useMemo } from 'react'
import { BarChart3, Hourglass, TrendingDown, LineChart } from 'lucide-react'
import { useData } from '../state'
import { useI18n } from '../i18n'
import { ColorSwatch, StatCard } from '../components/bits'
import { monthlyStats, usageBy, spoolLives, forecast, humanDays } from '../../../shared/stats'
import { euro } from '../components/PrintCheck'
import { Donut, CHART_COLORS, EmptyState, useMounted } from '../components/ui'

const MONTHS_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

/** Estadísticas: gasto por mes, material más usado, vida de cada bobina y previsión por color. */
export function Stats(): React.JSX.Element {
  const { data } = useData()
  const { t } = useI18n()
  const months = useMemo(() => monthlyStats(data, 12), [data])
  const byType = useMemo(() => usageBy(data, 'type'), [data])
  const byMaterial = useMemo(() => usageBy(data, 'material').slice(0, 6), [data])
  const lives = useMemo(() => spoolLives(data), [data])
  const fc = useMemo(() => forecast(data), [data])
  const maxG = Math.max(1, ...months.map((m) => m.grams))
  const totalG = months.reduce((a, m) => a + m.grams, 0)
  const totalEur = months.reduce((a, m) => a + m.eur, 0)
  const cur = months[months.length - 1]
  const top = byMaterial[0]
  const mounted = useMounted()
  const totalUsed = byMaterial.reduce((a, r) => a + r.grams, 0)
  if (!data.printLog.length) {
    return <div className="card"><EmptyState icon={LineChart} title={t('empty.statsTitle')} text={t('empty.statsText')} /></div>
  }

  return (
    <div className="space-y-5" data-tour="stats">
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard label={t('stats.thisMonth')} value={`${cur.grams} g`} sub={`${euro(cur.eur)} · ${cur.prints} ${t('stats.prints')}`} />
        <StatCard label={t('stats.last12')} value={`${(totalG / 1000).toLocaleString('es-ES', { maximumFractionDigits: 2 })} kg`} sub={euro(totalEur)} />
        <StatCard label={t('stats.topMaterial')} value={top ? top.label : '—'} sub={top ? `${top.grams} g · ${Math.round(top.share * 100)} %` : t('stats.noData')} />
        <StatCard label={t('stats.spoolsUsed')} value={String(lives.filter((l) => l.status === 'done').length)} sub={t('stats.spoolsActive', { n: lives.filter((l) => l.status === 'active').length })} />
      </div>

      <div className="card p-5">
        <div className="flex items-center gap-2 mb-4">
          <BarChart3 size={18} className="text-bambu" />
          <h2 className="font-semibold">{t('stats.perMonth')}</h2>
        </div>
        <div className="flex items-end gap-2 h-44">
          {months.map((m) => {
            const h = Math.max(m.grams ? 4 : 1, (m.grams / maxG) * 100)
            const mm = Number(m.key.slice(5, 7)) - 1
            return (
              <div key={m.key} className="flex-1 flex flex-col items-center justify-end h-full min-w-0" title={`${m.key}: ${m.grams} g · ${euro(m.eur)}`}>
                <div className="text-[10px] text-gray-500 mb-1">{m.grams ? `${m.grams}` : ''}</div>
                <div className="w-full rounded-t-md bar-grow" style={{ height: `${mounted ? h : 0}%`, opacity: m.grams ? 1 : 0.15, background: m.key === cur.key ? 'rgb(var(--c-coral))' : 'rgb(var(--c-bambu))' }} />
                <div className="text-[10px] text-gray-500 mt-1.5">{MONTHS_ES[mm]}</div>
                <div className="text-[10px] text-gray-400">{m.eur ? euro(m.eur) : ''}</div>
              </div>
            )
          })}
        </div>
      </div>

      <div className="grid xl:grid-cols-2 gap-5">
        <div className="card p-5">
          <h2 className="font-semibold mb-3">{t('stats.usage')}</h2>
          {byMaterial.length === 0 && <p className="text-sm text-gray-500">{t('stats.noData')}</p>}
          {byMaterial.length > 0 && (
            <div className="flex items-center gap-6">
              <Donut parts={byMaterial.map((r) => ({ label: r.label, value: r.grams }))} center={`${(totalUsed / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })} kg`} sub={t('stats.total')} />
              <div className="flex-1 min-w-0 space-y-2">
                {byMaterial.map((r, i) => (
                  <div key={r.label} className="flex items-center gap-2 text-sm">
                    <span className="w-3 h-3 rounded-full shrink-0" style={{ background: CHART_COLORS[i % CHART_COLORS.length] }} />
                    <span className="truncate flex-1">{r.label}</span>
                    <span className="text-gray-500 tabular-nums text-xs">{Math.round(r.share * 100)} %</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {byType.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-4 pt-3 border-t border-ink-700/60">
              {byType.map((r) => (<span key={r.label} className="text-xs px-2.5 py-1 rounded-full bg-ink-800 text-gray-300">{r.label} · {Math.round(r.share * 100)} %</span>))}
            </div>
          )}
        </div>

        <div className="card p-5">
          <div className="flex items-center gap-2 mb-3">
            <TrendingDown size={18} className="text-accent-coral" />
            <h2 className="font-semibold">{t('stats.forecast')}</h2>
          </div>
          {fc.length === 0 && <p className="text-sm text-gray-500">{t('stats.forecastEmpty')}</p>}
          <div className="space-y-2.5">
            {fc.slice(0, 7).map((f) => (
              <div key={f.key} className="flex items-center gap-3">
                <ColorSwatch hex={f.colorHex} size={26} />
                <div className="flex-1 min-w-0 text-sm truncate">{f.brand} {f.material} · <span className="text-gray-400">{f.colorName}</span></div>
                <div className="text-right shrink-0">
                  <div className={`text-sm font-semibold ${f.daysLeft <= 14 ? 'text-accent-coral' : ''}`}>{humanDays(f.daysLeft)}</div>
                  <div className="text-[11px] text-gray-500">{f.remainingG} g · {f.gramsPerDay} g/{t('stats.day')}{f.weak ? ` · ${t('stats.weak')}` : ''}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="card p-5">
        <div className="flex items-center gap-2 mb-3">
          <Hourglass size={18} className="text-bambu" />
          <h2 className="font-semibold">{t('stats.lives')}</h2>
        </div>
        {lives.length === 0 && <p className="text-sm text-gray-500">{t('stats.noData')}</p>}
        <div className="divide-y divide-ink-700/50">
          {lives.slice(0, 12).map((l) => (
            <div key={l.spool.id} className="flex items-center gap-3 py-2">
              <ColorSwatch hex={l.spool.colorHex} size={24} />
              <div className="flex-1 min-w-0 text-sm truncate">{l.spool.brand} {l.spool.material} · <span className="text-gray-400">{l.spool.colorName}</span></div>
              <div className="text-xs text-gray-500 w-28 text-right">{l.usedG} g · {l.prints} {t('stats.prints')}</div>
              <div className="text-sm w-28 text-right">{humanDays(l.days)}</div>
              <span className={`text-[11px] px-2 py-0.5 rounded-full ${l.status === 'done' ? 'bg-ink-800 text-gray-400' : 'bg-bambu/10 text-bambu'}`}>{l.status === 'done' ? t('stats.done') : t('stats.active')}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
