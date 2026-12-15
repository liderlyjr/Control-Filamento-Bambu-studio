import React, { useMemo } from 'react'
import { ShoppingCart, CheckCircle2 } from 'lucide-react'
import { useData } from '../state'
import { useI18n } from '../i18n'
import { ColorSwatch } from './bits'
import { shoppingList } from '../../../shared/print-job'
import { euro } from './PrintCheck'
import { forecast, humanDays } from '../../../shared/stats'

/** Lista de compra: filamentos que se acaban (umbral de Ajustes) y si tienes repuesto. */
export function ShoppingList(): React.JSX.Element {
  const { data } = useData()
  const { t } = useI18n()
  const threshold = data.settings.lowStockThreshold ?? 150
  const { toBuy, covered } = useMemo(() => shoppingList(data.spools, threshold), [data.spools, threshold])
  const fc = useMemo(() => new Map(forecast(data).map((f) => [f.key, f])), [data])
  const total = toBuy.reduce((a, i) => a + (i.lastPriceEUR ?? 0), 0)

  return (
    <div className="card p-5" data-tour="shopping-list">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <ShoppingCart size={18} className="text-accent-coral" />
          <h2 className="font-semibold">{t('shop.title')}</h2>
        </div>
        <span className="text-[11px] text-gray-500">{t('shop.rule', { g: threshold })}</span>
      </div>

      {toBuy.length === 0 && covered.length === 0 && (
        <p className="text-sm text-gray-500 flex items-center gap-2"><CheckCircle2 size={16} className="text-[#3f7d4e]" /> {t('shop.empty')}</p>
      )}

      {toBuy.length > 0 && (
        <div className="space-y-2.5">
          {toBuy.map((i) => {
            const pct = Math.max(0, Math.min(100, (i.remainingG / threshold) * 100))
            return (
              <div key={i.key} className="flex items-center gap-3">
                <ColorSwatch hex={i.colorHex} size={28} />
                <div className="flex-1 min-w-0">
                  <div className="text-sm truncate">
                    {i.brand} {i.material} · <span className="text-gray-400">{i.colorName}</span>
                  </div>
                  {(() => {
                    const f = fc.get([i.brand, i.material, i.colorName].join('|').toLowerCase())
                    return f ? <div className="text-[11px] text-gray-500">{t('shop.runsOut', { d: humanDays(f.daysLeft) })}</div> : null
                  })()}
                  <div className="h-1.5 w-full rounded-full bg-ink-900 mt-1 overflow-hidden">
                    <div className="h-full rounded-full" style={{ width: `${pct}%`, background: '#c84b58' }} />
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-sm font-semibold text-accent-coral">{i.remainingG} g</div>
                  {i.lastPriceEUR ? <div className="text-[11px] text-gray-500">{t('shop.lastPrice', { p: euro(i.lastPriceEUR) })}</div> : null}
                </div>
              </div>
            )
          })}
          {total > 0 && (
            <div className="text-xs text-gray-500 pt-2 border-t border-ink-700/60 flex justify-between">
              <span>{t('shop.count', { n: toBuy.length })}</span>
              <span>{t('shop.approxTotal', { p: euro(total) })}</span>
            </div>
          )}
        </div>
      )}

      {covered.length > 0 && (
        <div className={toBuy.length ? 'mt-4' : ''}>
          <div className="text-[11px] text-gray-500 mb-1.5">{t('shop.covered')}</div>
          <div className="flex flex-wrap gap-1.5">
            {covered.map((i) => (
              <span key={i.key} className="chip">
                <ColorSwatch hex={i.colorHex} size={12} /> {i.brand} {i.colorName} · {t('shop.spare', { g: Math.round(i.lowSpools.reduce((a, s) => a + Math.max(0, s.remainingG), 0)), s: Math.round(i.spare.reduce((a, s) => a + s.remainingG, 0)) })}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
