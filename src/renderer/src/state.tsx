import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react'
import { syncAmsSpools } from '../../shared/ams-sync'
import { deductionsCost } from '../../shared/print-job'
import type {
  AppData,
  CatalogBrand,
  CatalogColor,
  CatalogMaterial,
  AmsState,
  Spool,
  PrintLogEntry,
  AppSettings,
  CloudTask
} from '../../shared/types'

interface DataContextValue {
  loaded: boolean
  data: AppData
  catalog: CatalogBrand[]
  ams: AmsState
  addSpool: (s: Omit<Spool, 'id' | 'createdAt' | 'updatedAt'>) => string
  updateSpool: (id: string, patch: Partial<Spool>) => void
  deleteSpool: (id: string) => void
  addPrintLog: (e: Omit<PrintLogEntry, 'id'>) => void
  updatePrintLog: (
    id: string,
    patch: { taskName?: string; counted: boolean; rows: { spoolId: string; grams: number }[] }
  ) => void
  deletePrintLog: (id: string) => void
  applyCloudImport: (rows: CloudImportRow[]) => number
  clearCloudLog: () => void
  importedCloudIds: Set<string>
  updateSettings: (patch: Partial<AppSettings>) => void
  addCustomBrand: (b: CatalogBrand) => void
  addCatalogColor: (brand: CatalogBrand, material: CatalogMaterial, color: CatalogColor) => void
  reloadCatalog: () => void
  tourOpen: boolean
  startTour: () => void
  endTour: () => void
}

const DataContext = createContext<DataContextValue | null>(null)

const EMPTY: AppData = {
  spools: [],
  printLog: [],
  customCatalog: [],
  settings: {
    printer: { ip: '', serial: '', accessCode: '', autoConnect: false },
    studioPath: '',
    lowStockThreshold: 150,
    amsAutoSync: true,
    rfidEnabled: true,
    warnBeforePrint: true,
    autoDeductOnFinish: true,
    defaultPricePerKg: 20,
    backupsEnabled: true
  }
}

function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
}

export interface CloudImportItem {
  color?: string
  type?: string
  grams: number
  spoolId: string
  /** El filamento no está en el inventario: se pregunta si añadirlo. */
  unknown?: boolean
}

export interface CloudImportRow {
  task: CloudTask
  include: boolean
  /** Baskıdaki her filament için ayrı düşüm (multi-color destekli) */
  items: CloudImportItem[]
}

/** Düşümleri uygula (refund=true ise iade et). */
function applyDeductions(
  spools: Spool[],
  deductions: { spoolId: string; grams: number }[],
  refund = false
): Spool[] {
  const byId = new Map<string, number>()
  for (const d of deductions) byId.set(d.spoolId, (byId.get(d.spoolId) ?? 0) + d.grams)
  const now = new Date().toISOString()
  return spools.map((s) => {
    const g = byId.get(s.id)
    if (!g) return s
    const next = refund
      ? Math.min(s.netWeightG, Math.round(s.remainingG + g))
      : Math.max(0, Math.round(s.remainingG - g))
    // kullanım olduysa otomatik "açık" işaretle
    const opened = refund ? s.opened : true
    return { ...s, remainingG: next, opened, updatedAt: now }
  })
}

function hexToRgb(hex?: string): [number, number, number] | null {
  if (!hex) return null
  const c = hex.replace('#', '')
  if (c.length < 6) return null
  return [parseInt(c.slice(0, 2), 16), parseInt(c.slice(2, 4), 16), parseInt(c.slice(4, 6), 16)]
}

function colorDistance(a?: string, b?: string): number {
  const ra = hexToRgb(a)
  const rb = hexToRgb(b)
  if (!ra || !rb) return Infinity
  return Math.sqrt((ra[0] - rb[0]) ** 2 + (ra[1] - rb[1]) ** 2 + (ra[2] - rb[2]) ** 2)
}

/** Bulut baskısındaki filamente en uygun spool'u tahmin et (tür + en yakın renk). */
export function bestSpoolMatch(
  filament: { type?: string; color?: string } | undefined,
  spools: Spool[]
): Spool | null {
  const active = spools.filter((s) => !s.archived && s.remainingG > 0)
  if (active.length === 0) return null
  let candidates = active
  if (filament?.type) {
    const sameType = active.filter((s) => s.type.toLowerCase() === filament.type!.toLowerCase())
    if (sameType.length) candidates = sameType
  }
  let best: Spool | null = null
  let bestDist = Infinity
  for (const s of candidates) {
    const d = colorDistance(s.colorHex, filament?.color)
    if (d < bestDist) {
      bestDist = d
      best = s
    }
  }
  return best
}

export function DataProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const [data, setData] = useState<AppData>(EMPTY)
  const [catalog, setCatalog] = useState<CatalogBrand[]>([])
  const [ams, setAms] = useState<AmsState>({ connected: false, trays: [] })
  const [loaded, setLoaded] = useState(false)
  const [tourOpen, setTourOpen] = useState(false)
  const skipSave = useRef(true)

  const reloadCatalog = useCallback(() => {
    window.api.getCatalog().then(setCatalog)
  }, [])

  // ilk yükleme
  useEffect(() => {
    ;(async () => {
      const d = await window.api.getData()
      setData({ ...EMPTY, ...d, settings: { ...EMPTY.settings, ...d.settings } })
      const cat = await window.api.getCatalog()
      setCatalog(cat)
      const st = await window.api.getPrinterState()
      setAms(st)
      setLoaded(true)
      // Actualiza el catálogo sin retrasar la apertura de la aplicación.
      void window.api.syncCatalog(false).then(async () => setCatalog(await window.api.getCatalog())).catch((error) => console.warn('No se pudo sincronizar el catálogo:', error))
      if (!d.settings?.tourDone) setTourOpen(true)
    })()
    const offAms = window.api.onAmsState(setAms)
    const offCatalog = window.api.onCatalogUpdated(reloadCatalog)
    // Cambios hechos en el otro PC (carpeta compartida): se cargan sin recargar la app.
    const offData = window.api.onDataChanged((d) => setData({ ...EMPTY, ...d, settings: { ...EMPTY.settings, ...d.settings } }))
    return () => { offAms(); offCatalog(); offData() }
  }, [])

  // veri değişince main'e kaydet (ilk yüklemeyi atla)
  useEffect(() => {
    if (skipSave.current) {
      if (loaded) skipSave.current = false
      return
    }
    window.api.saveData(data)
  }, [data, loaded])

  // AMS automático: qué bobina hay en cada ranura (por RFID, o por tipo y color) y, con RFID, los gramos que quedan.
  useEffect(() => {
    if (!loaded || !data.settings.amsAutoSync || !ams.connected || !ams.trays.length) return
    setData((prev) => {
      const r = syncAmsSpools(prev.spools, ams.trays, prev.settings.rfidEnabled !== false)
      return r.changed ? { ...prev, spools: r.spools } : prev
    })
  }, [ams, loaded, data.settings.amsAutoSync, data.settings.rfidEnabled])

  const addSpool: DataContextValue['addSpool'] = (s) => {
    const now = new Date().toISOString()
    // kısmen kullanılmış (kalan < dolu) eklenirse otomatik açık say
    const opened = s.opened || s.remainingG < s.netWeightG - 0.5
    const id = uid()
    setData((p) => ({ ...p, spools: [{ ...s, opened, id, createdAt: now, updatedAt: now }, ...p.spools] }))
    return id
  }

  const updateSpool: DataContextValue['updateSpool'] = (id, patch) => {
    setData((p) => ({
      ...p,
      spools: p.spools.map((s) => (s.id === id ? { ...s, ...patch, updatedAt: new Date().toISOString() } : s))
    }))
  }

  const deleteSpool: DataContextValue['deleteSpool'] = (id) => {
    setData((p) => ({ ...p, spools: p.spools.filter((s) => s.id !== id) }))
  }

  const addPrintLog: DataContextValue['addPrintLog'] = (e) => {
    setData((p) => {
      const deductions = e.spoolId && e.grams > 0 ? [{ spoolId: e.spoolId, grams: e.grams }] : e.deductions
      const cost = deductions?.length ? deductionsCost(deductions, p.spools, p.settings.defaultPricePerKg ?? 0) : null
      const entry: PrintLogEntry = { ...e, id: uid(), counted: e.counted ?? true, deductions, costEUR: cost?.costEUR, costApprox: cost?.approx }
      let spools = p.spools
      if (deductions?.length) {
        spools = applyDeductions(p.spools, deductions)
      }
      return { ...p, printLog: [entry, ...p.printLog], spools }
    })
  }

  const updatePrintLog: DataContextValue['updatePrintLog'] = (id, { taskName, counted, rows }) => {
    setData((p) => {
      const entry = p.printLog.find((e) => e.id === id)
      if (!entry) return p
      // önce eski düşümleri iade et
      let spools = entry.deductions?.length ? applyDeductions(p.spools, entry.deductions, true) : p.spools
      const newDeductions = counted
        ? rows.filter((r) => r.spoolId && r.grams > 0).map((r) => ({ spoolId: r.spoolId, grams: Math.round(r.grams) }))
        : []
      if (newDeductions.length) spools = applyDeductions(spools, newDeductions)
      const grams = Math.round(rows.reduce((a, r) => a + (r.grams || 0), 0))
      const cost = newDeductions.length ? deductionsCost(newDeductions, p.spools, p.settings.defaultPricePerKg ?? 0) : null
      const printLog = p.printLog.map((e) =>
        e.id === id
          ? {
              ...e,
              taskName: taskName ?? e.taskName,
              counted,
              grams,
              deductions: newDeductions.length ? newDeductions : undefined,
              costEUR: cost?.costEUR,
              costApprox: cost?.approx
            }
          : e
      )
      return { ...p, spools, printLog }
    })
  }

  const deletePrintLog: DataContextValue['deletePrintLog'] = (id) => {
    setData((p) => {
      const entry = p.printLog.find((e) => e.id === id)
      let spools = p.spools
      if (entry?.deductions?.length) {
        spools = applyDeductions(p.spools, entry.deductions, true) // iade
      }
      return { ...p, printLog: p.printLog.filter((e) => e.id !== id), spools }
    })
  }

  const applyCloudImport: DataContextValue['applyCloudImport'] = (rows) => {
    let added = 0
    setData((p) => {
      const existing = new Set(p.printLog.filter((e) => e.cloudId).map((e) => e.cloudId))
      const fresh: PrintLogEntry[] = []
      let spools = p.spools
      for (const r of rows) {
        const t = r.task
        if (existing.has(t.id)) continue
        added++
        const totalGrams = r.items.reduce((a, it) => a + (it.grams || 0), 0)
        const detail = r.items.length
          ? r.items.map((x) => [x.type, x.color].filter(Boolean).join(' ')).join(', ')
          : undefined
        const deductions = r.include
          ? r.items
              .filter((it) => it.spoolId && it.grams > 0)
              .map((it) => ({ spoolId: it.spoolId, grams: it.grams }))
          : []
        const cost = deductions.length ? deductionsCost(deductions, spools, p.settings.defaultPricePerKg ?? 0) : null
        if (deductions.length) spools = applyDeductions(spools, deductions)
        fresh.push({
          costEUR: cost?.costEUR,
          costApprox: cost?.approx,
          id: uid(),
          cloudId: t.id,
          date: t.date,
          taskName: t.title,
          grams: totalGrams,
          source: 'cloud',
          counted: r.include,
          deductions: deductions.length ? deductions : undefined,
          detail,
          device: t.device,
          imageUrl: t.imageUrl
        })
      }
      if (fresh.length === 0) return p
      const printLog = [...fresh, ...p.printLog].sort((a, b) => +new Date(b.date) - +new Date(a.date))
      return { ...p, spools, printLog }
    })
    return added
  }

  const clearCloudLog: DataContextValue['clearCloudLog'] = () => {
    setData((p) => {
      const cloudEntries = p.printLog.filter((e) => e.source === 'cloud')
      const refunds = cloudEntries.flatMap((e) => e.deductions ?? [])
      const spools = refunds.length ? applyDeductions(p.spools, refunds, true) : p.spools
      return { ...p, spools, printLog: p.printLog.filter((e) => e.source !== 'cloud') }
    })
  }

  const updateSettings: DataContextValue['updateSettings'] = (patch) => {
    setData((p) => ({ ...p, settings: { ...p.settings, ...patch } }))
  }

  const addCustomBrand: DataContextValue['addCustomBrand'] = (b) => {
    setData((p) => ({ ...p, customCatalog: [...p.customCatalog, b] }))
    setTimeout(reloadCatalog, 50)
  }

  const addCatalogColor: DataContextValue['addCatalogColor'] = (brand, material, color) => {
    setData((p) => {
      const customCatalog = (p.customCatalog ?? []).map((item) => ({
        ...item,
        materials: item.materials.map((entry) => ({ ...entry, colors: [...entry.colors] }))
      }))
      let customBrand = customCatalog.find((item) => item.id === brand.id)
      if (!customBrand) {
        customBrand = { id: brand.id, brand: brand.brand, region: brand.region, website: brand.website, materials: [] }
        customCatalog.push(customBrand)
      }
      let customMaterial = customBrand.materials.find((item) => item.material === material.material)
      if (!customMaterial) {
        customMaterial = { ...material, colors: [] }
        customBrand.materials.push(customMaterial)
      }
      if (!customMaterial.colors.some((item) => item.name.toLowerCase() === color.name.toLowerCase() && item.hex.toLowerCase() === color.hex.toLowerCase())) {
        customMaterial.colors.push(color)
      }
      return { ...p, customCatalog }
    })
    setTimeout(reloadCatalog, 50)
  }

  const startTour = (): void => setTourOpen(true)
  const endTour = (): void => {
    setTourOpen(false)
    setData((p) => ({ ...p, settings: { ...p.settings, tourDone: true } }))
  }

  const value: DataContextValue = {
    loaded,
    data,
    catalog,
    ams,
    addSpool,
    updateSpool,
    deleteSpool,
    addPrintLog,
    updatePrintLog,
    deletePrintLog,
    applyCloudImport,
    clearCloudLog,
    importedCloudIds: new Set(data.printLog.filter((e) => e.cloudId).map((e) => e.cloudId!)),
    updateSettings,
    addCustomBrand,
    addCatalogColor,
    reloadCatalog,
    tourOpen,
    startTour,
    endTour
  }

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>
}

export function useData(): DataContextValue {
  const ctx = useContext(DataContext)
  if (!ctx) throw new Error('useData must be used within DataProvider')
  return ctx
}
