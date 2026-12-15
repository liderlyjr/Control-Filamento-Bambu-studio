// Tablas para exportar a Excel y PDF: inventario, impresiones, gasto por mes y previsión.
import type { AppData } from './types'
import { entryCost } from './print-job'
import { monthlyStats, forecast, humanDays } from './stats'

export type Cell = string | number
export interface Table {
  name: string
  header: string[]
  rows: Cell[][]
  /** Columnas con euros (formato moneda en Excel). */
  money?: number[]
}

const day = (iso: string): string => iso.slice(0, 10)

export function buildTables(data: AppData, now = new Date()): Table[] {
  const price = data.settings.defaultPricePerKg ?? 0
  const spools = data.spools.filter((s) => !s.archived).sort((a, b) => `${a.brand}${a.material}${a.colorName}`.localeCompare(`${b.brand}${b.material}${b.colorName}`, 'es'))
  const inventario: Table = {
    name: 'Inventario',
    header: ['Marca', 'Material', 'Tipo', 'Color', 'Peso neto (g)', 'Restante (g)', 'Restante (%)', 'Precio bobina (€)', 'Valor restante (€)', 'Abierta', 'AMS'],
    rows: spools.map((s) => {
      const pct = s.netWeightG ? Math.round((s.remainingG / s.netWeightG) * 100) : 0
      const value = s.priceEUR && s.netWeightG ? Math.round((s.priceEUR * s.remainingG) / s.netWeightG * 100) / 100 : ''
      return [s.brand, s.material, s.type, s.colorName, s.netWeightG, Math.round(s.remainingG), pct, s.priceEUR ?? '', value, s.opened ? 'Sí' : 'No', s.amsUnit != null && s.amsSlot != null ? `AMS ${s.amsUnit + 1} · ${s.amsSlot + 1}` : '']
    }),
    money: [7, 8]
  }
  const log = [...data.printLog].sort((a, b) => +new Date(b.date) - +new Date(a.date))
  const impresiones: Table = {
    name: 'Impresiones',
    header: ['Fecha', 'Pieza', 'Gramos', 'Coste (€)', 'Aprox.', 'Bobinas', 'Origen', 'Cuenta'],
    rows: log.map((e) => {
      const c = entryCost(e, data.spools, price)
      const names = (e.deductions?.length ? e.deductions : e.spoolId ? [{ spoolId: e.spoolId, grams: e.grams }] : [])
        .map((d) => { const s = data.spools.find((x) => x.id === d.spoolId); return s ? `${s.brand} ${s.material} ${s.colorName} (${Math.round(d.grams)} g)` : '' })
        .filter(Boolean).join(' + ')
      return [day(e.date), e.taskName ?? '', Math.round(e.grams * 10) / 10, c ? Math.round(c.costEUR * 100) / 100 : '', c?.approx ? 'Sí' : '', names, e.source, e.counted === false ? 'No (cancelada)' : 'Sí']
    }),
    money: [3]
  }
  const meses: Table = {
    name: 'Gasto por mes',
    header: ['Mes', 'Gramos', 'Gasto (€)', 'Impresiones'],
    rows: monthlyStats(data, 12, now).map((m) => [m.key, m.grams, m.eur, m.prints]),
    money: [2]
  }
  const prevision: Table = {
    name: 'Previsión',
    header: ['Filamento', 'Color', 'Queda (g)', 'Gasto (g/día)', 'Aguanta', 'Se acaba sobre'],
    rows: forecast(data, +now).map((f) => [`${f.brand} ${f.material}`, f.colorName, f.remainingG, f.gramsPerDay, humanDays(f.daysLeft), day(f.runOutDate)])
  }
  return [inventario, impresiones, meses, prevision]
}
