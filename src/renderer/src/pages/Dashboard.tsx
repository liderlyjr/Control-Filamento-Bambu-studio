import React from 'react'
import {
  PackageOpen,
  Layers,
  Wifi,
  WifiOff,
  RefreshCw,
  Activity,
  Thermometer,
  Bed,
  Box,
  Clock,
  Gauge,
  Scale,
  Wallet,
  AlertTriangle,
  TrendingDown
} from 'lucide-react'
import { useData } from '../state'
import { PrintCheck } from '../components/PrintCheck'
import { ShoppingList } from '../components/ShoppingList'
import { useI18n } from '../i18n'
import { ColorSwatch } from '../components/bits'
import { BigStat } from '../components/ui'
import { LivePrint } from '../components/LivePrint'
import { monthlyStats } from '../../../shared/stats'
import { euro } from '../components/PrintCheck'
import { textColorFor, clampPct, barColor, isOpened, fmtGrams } from '../lib/ui'
import type { AmsTray, Spool } from '../../../shared/types'
import { sameRfid } from '../../../shared/ams-sync'

function AmsSlotCard({
  tray,
  spool,
  active,
  rfidOn,
  t
}: {
  tray: AmsTray
  spool?: Spool
  active?: boolean
  rfidOn: boolean
  t: (k: string, p?: Record<string, string | number>) => string
}): React.JSX.Element {
  const hex = spool?.colorHex ?? tray.colorHex ?? '#ebe3d6'
  // Yüzde önceliği: envanterdeki eşleşen spool → yoksa (RFID açıksa) RFID'den gelen değer
  const invPct = spool ? clampPct(spool.remainingG, spool.netWeightG) : null
  const rfidPct = rfidOn && tray.remainPercent !== undefined && tray.remainPercent >= 0 ? tray.remainPercent : null
  const pct = invPct ?? rfidPct
  const label = spool ? `${spool.brand} ${spool.colorName}` : (tray.brand ?? tray.type)
  return (
    <div className={`card p-3 ${active ? 'ring-2 ring-bambu' : ''}`}>
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs text-gray-500">
          {t('dash.slot')} {tray.slot + 1}
          {active && <span className="text-bambu"> ●</span>}
        </span>
        {tray.empty ? (
          <span className="text-xs text-gray-600">{t('dash.empty')}</span>
        ) : (
          <span className="text-xs text-gray-400">{spool?.type ?? tray.type}</span>
        )}
      </div>
      {tray.empty ? (
        <div className="h-16 rounded-xl border border-dashed border-ink-600 flex items-center justify-center text-gray-700 text-xs">
          —
        </div>
      ) : (
        <>
          <div
            className="h-16 rounded-xl flex items-center justify-center text-xs font-medium px-2 text-center"
            style={{ background: hex, color: textColorFor(hex) }}
          >
            {label}
          </div>
          {pct !== null && (
            <div className="mt-2">
              <div className="h-2 w-full rounded-full bg-ink-900 overflow-hidden">
                <div className="h-full rounded-full" style={{ width: `${pct}%`, background: barColor(pct) }} />
              </div>
              <div className="flex justify-between text-xs text-gray-500 mt-1">
                {spool ? <span>{fmtGrams(spool.remainingG)}</span> : <span />}
                <span>%{Math.round(pct)}</span>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function fmtMin(min: number, lang: string): string {
  if (min <= 0) return '0' + (lang === 'tr' ? 'dk' : 'm')
  const h = Math.floor(min / 60)
  const m = min % 60
  if (lang === 'tr') return h > 0 ? `${h}sa ${m}dk` : `${m}dk`
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

export function Dashboard(): React.JSX.Element {
  const { data, ams } = useData()
  const { t, lang } = useI18n()
  const spools = data.spools.filter((s) => !s.archived)

  const totalRemaining = spools.reduce((a, s) => a + s.remainingG, 0)
  const opened = spools.filter((s) => isOpened(s)).length
  const low = spools.filter((s) => s.remainingG <= data.settings.lowStockThreshold)
  const defPrice = data.settings.defaultPricePerKg ?? 0
  const inv = spools.reduce(
    (a, s) => {
      const priced = !!s.priceEUR && s.netWeightG > 0
      const v = priced ? (s.priceEUR! * s.remainingG) / s.netWeightG : (defPrice * s.remainingG) / 1000
      return { value: a.value + v, approx: a.approx || !priced }
    },
    { value: 0, approx: false }
  )
  const cur = React.useMemo(() => monthlyStats(data, 1)[0], [data])

  // AMS yuvalarını 0-3 olarak göster (unit 0)
  const unit0 = ams.trays.filter((t) => t.unit === 0).sort((a, b) => a.slot - b.slot)
  const slots: AmsTray[] = []
  for (let i = 0; i < 4; i++) {
    slots.push(unit0.find((t) => t.slot === i) ?? { unit: 0, slot: i, empty: true })
  }

  // AMS yuvasını envanterdeki spool ile eşle: RFID → AMS yuva ataması → renk+tür yakınlığı
  const hexRgb = (h?: string): [number, number, number] | null => {
    if (!h) return null
    const c = h.replace('#', '')
    if (c.length < 6) return null
    return [parseInt(c.slice(0, 2), 16), parseInt(c.slice(2, 4), 16), parseInt(c.slice(4, 6), 16)]
  }
  const colorDist = (a?: string, b?: string): number => {
    const x = hexRgb(a)
    const y = hexRgb(b)
    if (!x || !y) return Infinity
    return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2])
  }
  const rfidOn = data.settings.rfidEnabled !== false
  const matchSpool = (tr: AmsTray): Spool | undefined => {
    if (tr.empty) return undefined
    if (rfidOn && (tr.rfidUid || tr.spoolUuid)) {
      const s = spools.find((sp) => sameRfid(sp, tr))
      if (s) return s
    }
    const slot = spools.find((sp) => sp.amsUnit === tr.unit && sp.amsSlot === tr.slot)
    if (slot) return slot
    if (tr.type && tr.colorHex) {
      // Mismo tipo y color parecido: primero la bobina ya abierta (la que se está gastando), no una precintada de 1000 g.
      return spools
        .filter((sp) => sp.remainingG > 0 && sp.type.toLowerCase() === tr.type!.toLowerCase() && colorDist(sp.colorHex, tr.colorHex) < 60)
        .sort((a, b) => Number(isOpened(b)) - Number(isOpened(a)) || colorDist(a.colorHex, tr.colorHex) - colorDist(b.colorHex, tr.colorHex))[0]
    }
    return undefined
  }

  const ps = ams.print
  const activeTray = ps?.activeTray
  const isActive = (tr: AmsTray): boolean => activeTray !== undefined && tr.unit * 4 + tr.slot === activeTray
  const activeTrayObj = ams.trays.find(isActive)
  const printing = ps?.state === 'RUNNING' || ps?.state === 'PAUSE' || ps?.state === 'PREPARE'
  const stateLabel = ps?.state ? t(`state.${ps.state}`) : ''

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4 fade-in">
        <BigStat icon={Scale} label={t('dash.totalGrams')} value={`${Math.round(totalRemaining).toLocaleString('es-ES')} g`} sub={`${(totalRemaining / 1000).toLocaleString('es-ES', { maximumFractionDigits: 2 })} kg · ${spools.length} ${t('dash.spoolsWord')}`} />
        <BigStat icon={Wallet} label={t('dash.invValue')} value={euro(inv.value)} sub={inv.approx ? t('dash.invApprox') : t('dash.invExact')} />
        <BigStat icon={AlertTriangle} label={t('dash.lowStock')} value={String(low.length)} sub={`≤ ${data.settings.lowStockThreshold} g`} tone={low.length ? 'warn' : undefined} />
        <BigStat icon={TrendingDown} label={t('dash.monthSpend')} value={euro(cur.eur)} sub={`${cur.grams} g · ${cur.prints} ${t('stats.prints')}`} />
      </div>

      {/* Impresión en curso */}
      {ams.connected && printing && ps && (
        <LivePrint ps={ps} tray={activeTrayObj} spool={activeTrayObj ? matchSpool(activeTrayObj) : undefined} />
      )}
      {ams.connected && !printing && (
        <div className="card p-4 flex items-center gap-3 text-sm text-gray-500 fade-in">
          <Activity size={18} /> {stateLabel ? `${stateLabel} · ` : ''}{t('dash.idleMsg')}
        </div>
      )}

      {/* AMS */}
      <div className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Layers size={18} className="text-bambu" />
            <h2 className="font-semibold">{t('dash.amsLive')}</h2>
          </div>
          <div className="flex items-center gap-2 text-xs">
            {ams.connected ? (
              <span className="flex items-center gap-1.5 text-bambu">
                <Wifi size={14} /> {t('common.connected')}
              </span>
            ) : (
              <span className="flex items-center gap-1.5 text-gray-500">
                <WifiOff size={14} /> {t('common.notConnected')}
              </span>
            )}
            {ams.connected && (
              <button className="text-gray-500 hover:text-gray-300" onClick={() => window.api.refreshPrinter()}>
                <RefreshCw size={14} />
              </button>
            )}
          </div>
        </div>
        {!ams.connected && <p className="text-sm text-gray-500 mb-4">{t('dash.amsHint')}</p>}
        <div className="grid grid-cols-4 gap-3">
          {slots.map((tray) => (
            <AmsSlotCard
              key={tray.slot}
              tray={tray}
              spool={matchSpool(tray)}
              active={isActive(tray)}
              rfidOn={rfidOn}
              t={t}
            />
          ))}
        </div>
        {ams.error && <p className="text-xs text-accent-red mt-3">{ams.error}</p>}
      </div>


      <div className="grid grid-cols-2 gap-4 items-start">
        <PrintCheck />
        <ShoppingList />
      </div>
    </div>
  )
}
