import React, { useMemo, useState } from 'react'
import { Search, Plus, Globe, Check, RefreshCw, Database, X, ChevronDown } from 'lucide-react'
import { useData } from '../state'
import { splitPinned, recentBrandNames } from '../../../shared/brands'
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
  const { catalog, addSpool, reloadCatalog, data } = useData()
  const { notify } = useToast()
  const { t } = useI18n()
  const [q, setQ] = useState('')
  const [brandSel, setBrandSel] = useState('__all__')
  const [typeSel, setTypeSel] = useState('__all__')
  const [limit, setLimit] = useState(12)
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

  const brandGroups = useMemo(() => splitPinned(catalog, recentBrandNames(data.spools)), [catalog, data.spools])
  // Las 5 marcas más conocidas primero; luego el resto por orden alfabético.
  const brands = useMemo(() => [...brandGroups.pinned, ...brandGroups.recent, ...brandGroups.rest], [brandGroups])
  const types = useMemo(() => {
    const m = new Map<string, number>()
    for (const b of catalog) for (const mat of b.materials) m.set(mat.type, (m.get(mat.type) ?? 0) + 1)
    return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([ty]) => ty)
  }, [catalog])
  React.useEffect(() => setLimit(12), [q, brandSel, typeSel])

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
    if (typeSel !== '__all__' && m.type !== typeSel) return false
    if (!q) return true
    const t = q.trim().toLowerCase()
    return (
      brandName.toLowerCase().includes(t) ||
      m.material.toLowerCase().includes(t) ||
      m.type.toLowerCase().includes(t) ||
      m.colors.some((c) => (c.name.toLowerCase().includes(t) || c.hex.toLowerCase().includes(t)))
    )
  }

  const visible = brands
    .filter((b) => brandSel === '__all__' || b.id === brandSel)
    .map((brand) => ({ brand, mats: brand.materials.filter((m) => matchesQuery(brand.brand, m)) }))
    .filter((v) => v.mats.length > 0)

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

      <div className="card p-3 flex items-center gap-2 flex-wrap sticky top-0 z-20">
        <div className="relative w-64">
          <select
            className="input appearance-none pr-8 py-2 font-medium"
            value={brandSel}
            onChange={(e) => setBrandSel(e.target.value)}
            title={t('cat.brand')}
          >
            <option value="__all__">{t('cat.allBrands', { n: brands.length })}</option>
            <optgroup label={t('spool.pinnedBrands')}>
              {brandGroups.pinned.map((b) => <option key={b.id} value={b.id}>★ {b.brand} ({b.materials.length})</option>)}
            </optgroup>
            {brandGroups.recent.length > 0 && (
              <optgroup label={t('spool.recentBrands')}>
                {brandGroups.recent.map((b) => <option key={b.id} value={b.id}>↻ {b.brand} ({b.materials.length})</option>)}
              </optgroup>
            )}
            <optgroup label={t('spool.allBrands')}>
              {brandGroups.rest.map((b) => <option key={b.id} value={b.id}>{b.brand} ({b.materials.length})</option>)}
            </optgroup>
          </select>
          <ChevronDown size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none" />
        </div>
        <div className="relative flex-1 min-w-56">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
          <input
            className="input pl-9 pr-8 py-2"
            placeholder={t('cat.searchPh')}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            list="cat-brand-names"
          />
          <datalist id="cat-brand-names">
            {brands.map((b) => <option key={b.id} value={b.brand} />)}
          </datalist>
          {q && (
            <button className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-200" onClick={() => setQ('')} title={t('common.clear')}>
              <X size={15} />
            </button>
          )}
        </div>
        <div className="relative w-52">
          <select className="input appearance-none pr-8 py-2" value={typeSel} onChange={(e) => setTypeSel(e.target.value)}>
            <option value="__all__">{t('cat.allTypes')}</option>
            {types.map((ty) => <option key={ty} value={ty}>{ty}</option>)}
          </select>
          <ChevronDown size={15} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none" />
        </div>
        <div className="w-full flex items-center justify-between text-[11px] text-gray-500 px-1">
          <span>{t('cat.results', { b: visible.length, m: visible.reduce((n, v) => n + v.mats.length, 0), c: visible.reduce((n, v) => n + v.mats.reduce((k, m) => k + m.colors.length, 0), 0) })}</span>
          <span>{t('cat.clickHint')}</span>
        </div>
      </div>

      {visible.length === 0 && <div className="card p-10 text-center text-sm text-gray-500">{t('cat.noResults')}</div>}

      {visible.slice(0, limit).map(({ brand, mats }) => (
        <div key={brand.id} className="card p-5">
          <div className="flex items-center gap-2 mb-4">
            <h2 className="font-semibold text-lg">{brand.brand}</h2>
            <span className="chip">
              <Globe size={12} />
              {brand.region}
            </span>
            <span className="text-xs text-gray-500">{t('cat.brandCount', { m: mats.length, c: mats.reduce((n, m) => n + m.colors.length, 0) })}</span>
            {(brand.sources ?? []).map((src) => <span key={src} className="chip text-[10px] py-0.5">{src}</span>)}
          </div>

          <div className="space-y-5">
            {mats.map((m) => (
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
                            border: needsBorder(col.hex) ? '1px solid #c7b9a3' : '1px solid rgba(0,0,0,0.25)'
                          }}
                        >
                          <SwatchLabel name={col.name} hex={col.hex} />
                          {isAdded ? (
                            <span className="absolute inset-0 flex items-center justify-center bg-black/50 rounded-lg">
                              <Check size={16} className="text-white" />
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

      {visible.length > limit && (
        <div className="flex justify-center">
          <button className="btn-ghost" onClick={() => setLimit((l) => l + 12)}>{t('cat.showMore', { n: visible.length - limit })}</button>
        </div>
      )}
    </div>
  )
}
