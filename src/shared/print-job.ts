// Lo que necesita una impresión (leído del 3MF, del G-code o de Bambu Cloud) frente a lo que hay
// en las bobinas: aviso antes de imprimir, descuento al terminar, coste por pieza y lista de compra.
import type { AmsTray, PrintLogEntry, Spool } from './types'
import { colorDistance, KNOWN_COLOR_DISTANCE, normalizeHex } from './filament-match'

/** Un filamento de una impresión. */
export interface JobFilament {
  /** Número de filamento en el proyecto (1, 2, 3…). */
  id: number
  type?: string
  color?: string
  grams: number
  meters?: number
  /** Ranura global del AMS que usó la impresora (unidad × 4 + ranura), si se sabe. */
  trayIndex?: number
}

export interface JobPlate {
  index: number
  name?: string
  grams: number
  minutes?: number
  filaments: JobFilament[]
}

/** Una impresión antes de lanzarla (o la que la impresora está haciendo). */
export interface PrintJob {
  name: string
  file?: string
  /** sliced = gramos exactos de Bambu Studio · estimate = calculado del modelo sin laminar (aprox.) · cloud = Bambu Cloud */
  source: 'sliced' | 'estimate' | 'gcode' | 'cloud'
  plates: JobPlate[]
}

export type CheckStatus = 'ok' | 'low' | 'short' | 'unknown'

export interface CheckRow {
  filament: JobFilament
  spool?: Spool
  /** Gramos que tiene la bobina antes de imprimir. */
  haveG: number
  /** Gramos que quedarán (puede ser negativo). */
  afterG: number
  status: CheckStatus
  /** Si falta en esta bobina pero hay otra del mismo filamento con suficiente. */
  alternative?: Spool
  costEUR?: number
}

export interface CheckResult {
  rows: CheckRow[]
  /** Peor estado de todas las filas. */
  status: CheckStatus
  costEUR: number
  /** true si algún coste usa el precio por defecto (bobina sin precio). */
  costApprox: boolean
}

const sameType = (a?: string, b?: string): boolean => !a || !b || a.trim().toLowerCase() === b.trim().toLowerCase()

const fits = (s: Spool, f: { type?: string; color?: string }): boolean =>
  sameType(s.type, f.type) && (!normalizeHex(f.color) || colorDistance(s.colorHex, f.color) <= KNOWN_COLOR_DISTANCE)

export const trayIndexOf = (s: Spool): number | undefined =>
  s.amsSlot != null ? (s.amsUnit ?? 0) * 4 + s.amsSlot : undefined

/**
 * Bobina de la que saldrá un filamento: la de la ranura del AMS que indica la impresora;
 * si no, la cargada en el AMS de ese tipo y color; si no, la abierta más parecida.
 */
export function spoolForFilament(f: { type?: string; color?: string; trayIndex?: number }, spools: Spool[]): Spool | undefined {
  const active = spools.filter((s) => !s.archived)
  if (f.trayIndex !== undefined) {
    const inTray = active.find((s) => trayIndexOf(s) === f.trayIndex)
    if (inTray && sameType(inTray.type, f.type)) return inTray
  }
  const candidates = active.filter((s) => fits(s, f))
  if (!candidates.length) return undefined
  return [...candidates].sort((a, b) =>
    Number(trayIndexOf(b) !== undefined) - Number(trayIndexOf(a) !== undefined) ||
    Number(b.remainingG > 0) - Number(a.remainingG > 0) ||
    Number(b.opened) - Number(a.opened) ||
    colorDistance(a.colorHex, f.color) - colorDistance(b.colorHex, f.color) ||
    a.remainingG - b.remainingG
  )[0]
}

/** Precio por gramo de una bobina (o el precio por defecto si no tiene). */
export function pricePerGram(spool: Spool | undefined, defaultPricePerKg = 0): { perG: number; approx: boolean } {
  if (spool?.priceEUR && spool.priceEUR > 0 && spool.netWeightG > 0) return { perG: spool.priceEUR / spool.netWeightG, approx: false }
  return { perG: defaultPricePerKg / 1000, approx: true }
}

/** Coste de lo que se descontó en una impresión. */
export function deductionsCost(
  deductions: { spoolId: string; grams: number }[] | undefined,
  spools: Spool[],
  defaultPricePerKg = 0
): { costEUR: number; approx: boolean } {
  let costEUR = 0
  let approx = false
  for (const d of deductions ?? []) {
    const p = pricePerGram(spools.find((s) => s.id === d.spoolId), defaultPricePerKg)
    costEUR += d.grams * p.perG
    if (p.approx) approx = true
  }
  return { costEUR: Math.round(costEUR * 100) / 100, approx }
}

/** Coste de una impresión del historial: el guardado al descontar o, si es antigua, calculado ahora. */
export function entryCost(e: PrintLogEntry, spools: Spool[], defaultPricePerKg = 0): { costEUR: number; approx: boolean } | null {
  if (e.counted === false) return null
  if (typeof e.costEUR === 'number') return { costEUR: e.costEUR, approx: !!e.costApprox }
  const deductions = e.deductions?.length ? e.deductions : e.spoolId ? [{ spoolId: e.spoolId, grams: e.grams }] : []
  if (!deductions.length) {
    if (!defaultPricePerKg || !e.grams) return null
    return { costEUR: Math.round(e.grams * defaultPricePerKg) / 1000, approx: true }
  }
  return deductionsCost(deductions, spools, defaultPricePerKg)
}

const RANK: Record<CheckStatus, number> = { ok: 0, low: 1, unknown: 2, short: 3 }

/** Compara lo que pide una placa con lo que queda en cada bobina. */
export function checkJob(filaments: JobFilament[], spools: Spool[], lowStockThreshold = 150, defaultPricePerKg = 0): CheckResult {
  const used = new Map<string, number>()
  const rows: CheckRow[] = []
  let costEUR = 0
  let costApprox = false
  for (const f of filaments.filter((x) => x.grams > 0)) {
    const spool = spoolForFilament(f, spools)
    if (!spool) {
      rows.push({ filament: f, haveG: 0, afterG: -f.grams, status: 'unknown' })
      continue
    }
    // Dos filamentos del proyecto pueden salir de la misma bobina: se suman.
    const before = spool.remainingG - (used.get(spool.id) ?? 0)
    used.set(spool.id, (used.get(spool.id) ?? 0) + f.grams)
    const afterG = Math.round(before - f.grams)
    let status: CheckStatus = afterG < 0 ? 'short' : afterG <= lowStockThreshold ? 'low' : 'ok'
    let alternative: Spool | undefined
    if (status === 'short') {
      alternative = spools
        .filter((s) => !s.archived && s.id !== spool.id && fits(s, f) && s.remainingG - (used.get(s.id) ?? 0) >= f.grams)
        .sort((a, b) => b.remainingG - a.remainingG)[0]
    }
    const p = pricePerGram(spool, defaultPricePerKg)
    const cost = Math.round(f.grams * p.perG * 100) / 100
    costEUR += f.grams * p.perG
    if (p.approx) costApprox = true
    rows.push({ filament: f, spool, haveG: Math.round(before), afterG, status, alternative, costEUR: cost })
  }
  const status = rows.reduce<CheckStatus>((w, r) => (RANK[r.status] > RANK[w] ? r.status : w), 'ok')
  return { rows, status, costEUR: Math.round(costEUR * 100) / 100, costApprox }
}

/** Descuentos al terminar: de qué bobina sale cada filamento (factor < 1 para impresiones canceladas a medias). */
export function deductionsForJob(filaments: JobFilament[], spools: Spool[], factor = 1): { spoolId: string; grams: number }[] {
  const out = new Map<string, number>()
  for (const f of filaments) {
    const g = Math.round(f.grams * factor)
    if (g <= 0) continue
    const s = spoolForFilament(f, spools)
    if (s) out.set(s.id, (out.get(s.id) ?? 0) + g)
  }
  return [...out].map(([spoolId, grams]) => ({ spoolId, grams }))
}

/** Bobinas que cruzan el umbral de poco stock entre dos versiones del inventario. */
export function newlyLow(before: Spool[], after: Spool[], threshold: number): Spool[] {
  const prev = new Map(before.map((s) => [s.id, s]))
  return after.filter((s) => {
    const p = prev.get(s.id)
    return !s.archived && p && p.remainingG > threshold && s.remainingG <= threshold
  })
}

export interface ShoppingItem {
  key: string
  brand: string
  material: string
  type: string
  colorName: string
  colorHex: string
  /** Gramos que quedan entre todas las bobinas de ese filamento. */
  remainingG: number
  /** Bobinas de ese filamento que se están acabando. */
  lowSpools: Spool[]
  /** Bobinas de repuesto (precintadas o con más del umbral). */
  spare: Spool[]
  /** Último precio pagado, para orientarse. */
  lastPriceEUR?: number
}

/**
 * Lista de compra: filamentos con alguna bobina por debajo del umbral.
 * toBuy = no queda repuesto; covered = se acaba una pero tienes otra.
 */
export function shoppingList(spools: Spool[], threshold: number): { toBuy: ShoppingItem[]; covered: ShoppingItem[] } {
  const groups = new Map<string, Spool[]>()
  for (const s of spools.filter((x) => !x.archived)) {
    const key = [s.brand, s.material, s.type, s.colorName].map((v) => (v ?? '').toLowerCase()).join('|')
    groups.set(key, [...(groups.get(key) ?? []), s])
  }
  const toBuy: ShoppingItem[] = []
  const covered: ShoppingItem[] = []
  for (const [key, list] of groups) {
    const lowSpools = list.filter((s) => s.remainingG <= threshold)
    if (!lowSpools.length) continue
    const spare = list.filter((s) => s.remainingG > threshold)
    const priced = [...list].filter((s) => s.priceEUR).sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
    const first = list[0]
    const item: ShoppingItem = {
      key,
      brand: first.brand,
      material: first.material,
      type: first.type,
      colorName: first.colorName,
      colorHex: first.colorHex,
      remainingG: Math.round(list.reduce((a, s) => a + Math.max(0, s.remainingG), 0)),
      lowSpools,
      spare,
      lastPriceEUR: priced[0]?.priceEUR
    }
    if (spare.length) covered.push(item)
    else toBuy.push(item)
  }
  toBuy.sort((a, b) => a.remainingG - b.remainingG)
  return { toBuy, covered }
}

// ---------------------------------------------------------------------------
// Lectura de archivos de Bambu Studio (sin dependencias: lo usan main y las pruebas)

const attr = (tag: string, name: string): string | undefined => {
  const m = tag.match(new RegExp(`\\b${name}="([^"]*)"`))
  return m ? m[1] : undefined
}
const num = (v?: string): number | undefined => {
  if (v === undefined || v === '') return undefined
  const n = Number(v)
  return Number.isFinite(n) ? n : undefined
}

/** Metadata/slice_info.config de un 3MF laminado: gramos exactos por placa y filamento. */
export function parseSliceInfo(xml: string): JobPlate[] {
  const plates: JobPlate[] = []
  for (const block of xml.match(/<plate>[\s\S]*?<\/plate>/g) ?? []) {
    const meta = (key: string): string | undefined => {
      const m = block.match(new RegExp(`<metadata\\s+key="${key}"\\s+value="([^"]*)"`))
      return m ? m[1] : undefined
    }
    const filaments: JobFilament[] = []
    for (const tag of block.match(/<filament\b[^>]*\/?>/g) ?? []) {
      const grams = num(attr(tag, 'used_g')) ?? 0
      filaments.push({
        id: num(attr(tag, 'id')) ?? filaments.length + 1,
        type: attr(tag, 'type'),
        color: normalizeHex(attr(tag, 'color')),
        grams: Math.round(grams * 100) / 100,
        meters: num(attr(tag, 'used_m'))
      })
    }
    if (!filaments.length) continue
    const total = filaments.reduce((a, f) => a + f.grams, 0)
    const seconds = num(meta('prediction'))
    plates.push({
      index: num(meta('index')) ?? plates.length + 1,
      grams: Math.round((num(meta('weight')) ?? total) * 100) / 100,
      minutes: seconds ? Math.round(seconds / 60) : undefined,
      filaments
    })
  }
  return plates
}

/** Cabecera de un G-code de Bambu Studio / Orca: «; filament used [g] = 3.21, 0.80». */
export function parseGcodeHeader(text: string): JobPlate | null {
  const line = (re: RegExp): string | undefined => text.match(re)?.[1]?.trim()
  const list = (v?: string): string[] => (v ? v.split(/[,;]/).map((x) => x.trim()) : [])
  const grams = list(line(/;\s*(?:total\s+)?filament (?:used|weight) \[g\]\s*[:=]\s*([^\n\r]+)/i)).map(Number)
  if (!grams.length || grams.every((g) => !Number.isFinite(g))) return null
  const colours = list(line(/;\s*filament_colou?r\s*=\s*([^\n\r]+)/i))
  const types = list(line(/;\s*filament_type\s*=\s*([^\n\r]+)/i))
  const meters = list(line(/;\s*filament used \[mm\]\s*[:=]\s*([^\n\r]+)/i)).map((mm) => Number(mm) / 1000)
  const filaments: JobFilament[] = grams.map((g, i) => ({
    id: i + 1,
    type: types[i] || types[0] || undefined,
    color: normalizeHex(colours[i]),
    grams: Number.isFinite(g) ? Math.round(g * 100) / 100 : 0,
    meters: Number.isFinite(meters[i]) ? meters[i] : undefined
  }))
  const time = line(/;\s*(?:model printing time|estimated printing time \(normal mode\))\s*[:=]\s*([^;\n\r]+)/i)
  let minutes: number | undefined
  if (time) {
    const d = Number(time.match(/(\d+)d/)?.[1] ?? 0)
    const h = Number(time.match(/(\d+)h/)?.[1] ?? 0)
    const m = Number(time.match(/(\d+)m/)?.[1] ?? 0)
    minutes = d * 1440 + h * 60 + m || undefined
  }
  return { index: 1, grams: Math.round(filaments.reduce((a, f) => a + f.grams, 0) * 100) / 100, minutes, filaments }
}

/** Nombre de la impresión sin extensiones (para casar el 3MF con lo que informa la impresora). */
export function jobKey(name?: string): string {
  return (name ?? '')
    .replace(/\\/g, '/')
    .split('/')
    .pop()!
    .replace(/(\.gcode)?(\.3mf)?$/i, '')
    .replace(/_plate_\d+$/i, '')
    .trim()
    .toLowerCase()
}
