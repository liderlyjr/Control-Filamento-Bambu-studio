import React, { useMemo, useState } from 'react'
import { Search, Plus, Globe, Check, RefreshCw, Database } from 'lucide-react'
import { useData } from '../state'
import { TempBadges, SwatchLabel } from '../components/bits'
import { useToast } from '../components/Toast'
import { useI18n } from '../i18n'
import { needsBorder } from '../lib/ui'
import type { CatalogColor, CatalogMaterial, CatalogProviderStatus, CatalogSyncStatus } from '../../../shared/types'

function colorTitle(col: CatalogColor): string {
  const parts = [col.name, col.hex]
  if (col.code) parts.push('Ref. ' + col.code)
  if (col.diameters?.length) parts.push(col.diameters.map((d) => d + ' mm').join(' / '))
  const sources = col.sources ?? (col.source ? [col.source] : [])
  if (sources.length) parts.push(sources.join(' + '))
  for (const alt of col.altHexes ?? []) parts.push(alt.source + ': ' + alt.hex)
  return parts.join(' · ')
}

function ProviderCard({ p }: { p: CatalogProviderStatus }): React.JSX.Element {
  const { t } = useI18n()
  const tone = p.state === 'error' ? 'text-red-400' : p.state === 'never' ? 'text-gray-500' : 'text-bambu'
  return (
    <div className="rounded-lg border border-ink-700/50 p-3 text-xs space-y-1">
      <div className="flex items-center justify-between gap-2">
        <a href={p.homepage} target="_blank" rel="noreferrer" className="font-medium text-sm hover:text-bambu underline underline-offset-2">{p.name}</a>
        <span className={'chip ' + tone}>{t('cat.state.' + p.state)}</span>
      </div>
      <div className="text-gray-400">{t('cat.providerStats', { brands: p.brandCount, materials: p.filamentCount, colors: p.colorCount })}</div>
      <div className="text-gray-500">{p.syncedAt ? t('cat.lastSync', { date: new Date(p.syncedAt).toLocaleString() }) : t('cat.neverSynced')}</div>
      {p.error && <div className="text-red-400">{t('cat.error', { msg: p.error })}{p.usingCache ? ' ' + t('cat.usingCache') : ''}</div>}
      <div className="text-[10px] text-gray-500">{t('cat.license', { license: p.license })} · {p.attribution}</div>
    </div>
  )
}

export function Catalog(): React.JSX.Element {
  const { catalog, addSpool, reloadCatalog } = useData()
  const { notify } = useToast()
  const { t } = useI18n()
  const [q, setQ] = useState('')
  const [added, setAdded] = useState<string | null>(null)
  const [syncStatus, setSyncStatus] = useState<CatalogSyncStatus | null>(null)
  const [syncing, setSyncing] = useState(false)

  React.useEffect(() => {
    window.api.getCatalogStatus().then(setSyncStatus)
    const off = window.api.onCatalogUpdated(async () => {
      setSyncStatus(await window.api.getCatalogStatus())
    })
    return off
  }, [])

  const syncCatalog = async (): Promise<void> => {
    setSyncing(true)
    try {
      const status = await window.api.syncCatalog(true)
      setSyncStatus(status)
      reloadCatalog()
      if (status.state === 'updated' || status.state === 'cached') notify(status.message ?? t('cat.done'), '#22c55e')
      else if (status.state === 'partial') notify(status.message ?? t('cat.partial'), '#f59e0b')
      else notify(status.message ?? t('cat.failed'), '#ef4444')
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Error al actualizar el catálogo.', '#ef4444')
    } finally { setSyncing(false) }
  }

  const brands = useMemo(() => catalog, [catalog])

  const quickAdd = (brand: string, m: CatalogMaterial, col: CatalogColor): void => {
    addSpool({
      brand,
      material: m.material,
      type: m.type,
      colorName: col.name,
      colorHex: col.hex,
      netWeightG: m.defaultNetWeight,
      remainingG: m.defaultNetWeight,
      opened: false,
      temp: m.temp,
      amsUnit: null,
      amsSlot: null
    })
    const key = brand + m.material + col.name
    setAdded(key)
    setTimeout(() => setAdded((k) => (k === key ? null : k)), 1200)
    notify(t('cat.added', { brand, material: m.material, color: col.name }), col.hex)
  }

  const matchesQuery = (brandName: string, m: CatalogMaterial): boolean => {
    if (!q) return true
    const t = q.toLowerCase()
    return (
      brandName.toLowerCase().includes(t) ||
      m.material.toLowerCase().includes(t) ||
      m.type.toLowerCase().includes(t) ||
      m.colors.some((c) => (c.name.toLowerCase().includes(t) || c.hex.toLowerCase().includes(t)))
    )
  }

  return (
    <div className="space-y-5">
      <div className="card p-4 space-y-3">
        <div className="flex items-center gap-4 flex-wrap">
          <div className="w-10 h-10 rounded-xl bg-bambu/10 flex items-center justify-center text-bambu"><Database size={20} /></div>
          <div className="flex-1 min-w-48">
            <div className="font-medium text-sm">{t('cat.unified')}</div>
            <div className="text-xs text-gray-500 mt-1">
              {syncStatus ? t('cat.stats', { brands: syncStatus.brandCount, materials: syncStatus.materialCount, colors: syncStatus.colorCount }) : t('cat.source')}
              {syncStatus?.syncedAt ? ' · ' + t('cat.updated', { date: new Date(syncStatus.syncedAt).toLocaleString() }) : ''}
              {syncStatus?.duplicateColors ? ' · ' + t('cat.duplicates', { n: syncStatus.duplicateColors }) : ''}
            </div>
          </div>
          <button className="btn-primary" onClick={syncCatalog} disabled={syncing}>
            <RefreshCw size={15} className={syncing ? 'animate-spin' : ''} />
            {syncing ? t('cat.syncing') : t('cat.sync')}
          </button>
        </div>
        <div className="grid gap-2 md:grid-cols-2">
          {(syncStatus?.providers ?? []).map((p) => <ProviderCard key={p.id} p={p} />)}
        </div>
      </div>

      <p className="text-xs text-gray-500">{t('cat.clickHint')}</p>

      {brands.map((brand) => (
        <div key={brand.id} className="card p-5">
          <div className="flex items-center gap-2 mb-4">
            <h2 className="font-semibold text-lg">{brand.brand}</h2>
            <span className="chip">
              <Globe size={12} />
              {brand.region}
            </span>
          </div>

          <div className="space-y-5">
            {brand.materials
              .filter((m) => matchesQuery(brand.brand, m))
              .map((m) => (
                <div key={m.material} className="border-t border-ink-700/50 pt-4 first:border-0 first:pt-0">
                  <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
                    <div className="font-medium text-sm">
                      {m.material} <span className="text-gray-600">· {m.type}</span>
                    </div>
                    <div className="flex items-center gap-2"><TempBadges temp={m.temp} />{m.tempSource === 'generic' && <span className="text-[10px] text-gray-500">{t('cat.genericTemp')}</span>}</div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {m.colors.map((col) => {
                      const key = brand.brand + m.material + col.name
                      const isAdded = added === key
                      return (
                        <button
                          key={col.name + col.hex}
                          title={colorTitle(col)}
                          onClick={() => quickAdd(brand.brand, m, col)}
                          className={`group relative rounded-lg transition-transform hover:scale-110 hover:z-20 ${
                            isAdded ? 'animate-pop' : ''
                          }`}
                          style={{
                            width: 32,
                            height: 32,
                            background: col.hex,
                            border: needsBorder(col.hex) ? '1px solid #3a4347' : '1px solid rgba(0,0,0,0.25)'
                          }}
                        >
                          <SwatchLabel name={col.name} hex={col.hex} />
                          {isAdded ? (
                            <span className="absolute inset-0 flex items-center justify-center bg-black/50 rounded-lg">
                              <Check size={16} className="text-bambu-light" />
                            </span>
                          ) : (
                            <span className="absolute inset-0 hidden group-hover:flex items-center justify-center bg-black/30 rounded-lg">
                              <Plus size={14} className="text-white" />
                            </span>
                          )}
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
          </div>
        </div>
      ))}
    </div>
  )
}
