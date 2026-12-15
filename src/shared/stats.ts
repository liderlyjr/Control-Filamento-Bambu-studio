// Estadísticas del historial: gasto por mes, material más usado, vida de cada bobina y previsión de stock.
import type { AppData, PrintLogEntry, Spool } from './types'
import { entryCost } from './print-job'

const DAY = 86400_000

/** De qué bobinas salió una impresión y cuántos gramos de cada una. */
export function entryDeductions(e: PrintLogEntry): { spoolId: string; grams: number }[] {
  if (e.counted === false) return []
  if (e.deductions?.length) return e.deductions
  return e.spoolId && e.grams > 0 ? [{ spoolId: e.spoolId, grams: e.grams }] : []
}

export interface MonthStat {
  /** AAAA-MM */
  key: string
  grams: number
  eur: number
  prints: number
}

/** Últimos `n` meses (el actual incluido), también los que no tienen impresiones. */
export function monthlyStats(data: AppData, n = 12, now = new Date()): MonthStat[] {
  const months: MonthStat[] = []
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    months.push({ key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, grams: 0, eur: 0, prints: 0 })
  }
  const byKey = new Map(months.map((m) => [m.key, m]))
  const price = data.settings.defaultPricePerKg ?? 0
  for (const e of data.printLog) {
    if (e.counted === false) continue
    const d = new Date(e.date)
    const m = byKey.get(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`)
    if (!m) continue
    m.grams += e.grams
    m.eur += entryCost(e, data.spools, price)?.costEUR ?? 0
    m.prints++
  }
  for (const m of months) { m.grams = Math.round(m.grams); m.eur = Math.round(m.eur * 100) / 100 }
  return months
}

export interface UsageRow { label: string; grams: number; share: number }

/** Gramos gastados por tipo (PLA, PETG…) o por material (PLA Basic, PLA Matte…). */
export function usageBy(data: AppData, by: 'type' | 'material'): UsageRow[] {
  const spools = new Map(data.spools.map((s) => [s.id, s]))
  const totals = new Map<string, number>()
  for (const e of data.printLog) {
    for (const d of entryDeductions(e)) {
      const s = spools.get(d.spoolId)
      if (!s) continue
      const label = by === 'type' ? s.type || '—' : `${s.brand} ${s.material}`
      totals.set(label, (totals.get(label) ?? 0) + d.grams)
    }
  }
  const sum = [...totals.values()].reduce((a, b) => a + b, 0)
  return [...totals].map(([label, g]) => ({ label, grams: Math.round(g), share: sum ? g / sum : 0 })).sort((a, b) => b.grams - a.grams)
}

export interface SpoolLife {
  spool: Spool
  usedG: number
  prints: number
  firstUse: string
  lastUse: string
  /** Días entre el primer y el último uso (mínimo 1). */
  days: number
  /** done = ya se gastó; active = sigue en uso. */
  status: 'done' | 'active'
  gramsPerDay: number
}

/** Cuánto tardó (o lleva) cada bobina: primer uso, último uso, gramos y ritmo. */
export function spoolLives(data: AppData, now = Date.now()): SpoolLife[] {
  const per = new Map<string, { g: number; n: number; first: number; last: number }>()
  for (const e of data.printLog) {
    const t = +new Date(e.date)
    for (const d of entryDeductions(e)) {
      const p = per.get(d.spoolId) ?? { g: 0, n: 0, first: Infinity, last: 0 }
      p.g += d.grams; p.n++; p.first = Math.min(p.first, t); p.last = Math.max(p.last, t)
      per.set(d.spoolId, p)
    }
  }
  const out: SpoolLife[] = []
  for (const s of data.spools) {
    const p = per.get(s.id)
    if (!p) continue
    const done = s.remainingG <= Math.max(10, s.netWeightG * 0.03)
    const end = done ? p.last : now
    const days = Math.max(1, Math.round((end - p.first) / DAY))
    out.push({
      spool: s,
      usedG: Math.round(p.g),
      prints: p.n,
      firstUse: new Date(p.first).toISOString(),
      lastUse: new Date(p.last).toISOString(),
      days,
      status: done ? 'done' : 'active',
      gramsPerDay: Math.round((p.g / days) * 10) / 10
    })
  }
  return out.sort((a, b) => (a.status === b.status ? +new Date(b.lastUse) - +new Date(a.lastUse) : a.status === 'active' ? -1 : 1))
}

export interface ForecastRow {
  key: string
  brand: string
  material: string
  colorName: string
  colorHex: string
  remainingG: number
  /** Gramos por día en la ventana de cálculo. */
  gramsPerDay: number
  /** Días que aguanta a este ritmo. */
  daysLeft: number
  /** Fecha estimada en que se acaba. */
  runOutDate: string
  /** Pocas impresiones: la estimación es poco fiable. */
  weak: boolean
}

/**
 * Previsión por filamento (marca, material y color): lo que queda entre todas sus bobinas
 * dividido por lo que gastas al día en los últimos `windowDays` días.
 */
export function forecast(data: AppData, now = Date.now(), windowDays = 60): ForecastRow[] {
  const spools = new Map(data.spools.map((s) => [s.id, s]))
  const keyOf = (s: Spool): string => [s.brand, s.material, s.colorName].join('|').toLowerCase()
  const since = now - windowDays * DAY
  let firstEver = now
  for (const e of data.printLog) firstEver = Math.min(firstEver, +new Date(e.date))
  // Si el historial es corto, no se divide entre 60 días sino entre los que hay (mínimo 14).
  const span = Math.max(14, Math.min(windowDays, (now - Math.max(since, firstEver)) / DAY))
  const used = new Map<string, { g: number; n: number }>()
  for (const e of data.printLog) {
    if (+new Date(e.date) < since) continue
    for (const d of entryDeductions(e)) {
      const s = spools.get(d.spoolId)
      if (!s) continue
      const u = used.get(keyOf(s)) ?? { g: 0, n: 0 }
      u.g += d.grams; u.n++
      used.set(keyOf(s), u)
    }
  }
  const groups = new Map<string, Spool[]>()
  for (const s of data.spools.filter((x) => !x.archived)) groups.set(keyOf(s), [...(groups.get(keyOf(s)) ?? []), s])
  const rows: ForecastRow[] = []
  for (const [key, list] of groups) {
    const u = used.get(key)
    if (!u || u.g <= 0) continue
    const remaining = list.reduce((a, s) => a + Math.max(0, s.remainingG), 0)
    const perDay = u.g / span
    const daysLeft = remaining / perDay
    const first = list[0]
    rows.push({
      key, brand: first.brand, material: first.material, colorName: first.colorName, colorHex: first.colorHex,
      remainingG: Math.round(remaining),
      gramsPerDay: Math.round(perDay * 10) / 10,
      daysLeft: Math.round(daysLeft),
      runOutDate: new Date(now + daysLeft * DAY).toISOString(),
      weak: u.n < 3
    })
  }
  return rows.sort((a, b) => a.daysLeft - b.daysLeft)
}

/** «12 días», «3 semanas», «5 meses». */
export function humanDays(days: number): string {
  if (days < 1) return 'menos de un día'
  if (days === 1) return '1 día'
  if (days < 14) return `${days} días`
  if (days < 60) return `${Math.round(days / 7)} semanas`
  if (days < 730) return `${Math.round(days / 30)} meses`
  return 'más de un año'
}

export interface MaterialPrice {
  /** «Bambu Lab PLA Basic» */
  label: string
  type: string
  /** €/kg ponderado por los gramos de cada bobina con precio. */
  pricePerKg: number
  spools: number
}

/**
 * Precio por kilo de cada material según las bobinas con precio (media ponderada por peso neto).
 * Lo usa la calculadora de pedidos para no teclear el precio a mano.
 */
export function materialPrices(data: AppData): MaterialPrice[] {
  const acc = new Map<string, { label: string; type: string; eur: number; g: number; n: number }>()
  for (const s of data.spools) {
    if (!s.priceEUR || !s.netWeightG) continue
    const label = `${s.brand} ${s.material}`.trim()
    const a = acc.get(label) ?? { label, type: s.type, eur: 0, g: 0, n: 0 }
    a.eur += s.priceEUR; a.g += s.netWeightG; a.n++
    acc.set(label, a)
  }
  return [...acc.values()]
    .map((a) => ({ label: a.label, type: a.type, pricePerKg: Math.round((a.eur / a.g) * 1000 * 100) / 100, spools: a.n }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es'))
}

/** Precio medio por kilo de cada tipo (PLA, PETG…), para elegir uno rápido en la calculadora. */
export function typePrices(data: AppData): { type: string; pricePerKg: number }[] {
  const acc = new Map<string, { eur: number; g: number }>()
  for (const s of data.spools) {
    if (!s.priceEUR || !s.netWeightG) continue
    const a = acc.get(s.type || '—') ?? { eur: 0, g: 0 }
    a.eur += s.priceEUR; a.g += s.netWeightG
    acc.set(s.type || '—', a)
  }
  return [...acc].map(([type, a]) => ({ type, pricePerKg: Math.round((a.eur / a.g) * 1000 * 100) / 100 })).sort((a, b) => a.type.localeCompare(b.type))
}
