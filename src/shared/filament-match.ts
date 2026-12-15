// Reconoce si un filamento leído de una impresión (tipo + color) ya está en el inventario
// y, si no lo está, propone la bobina que se añadiría tomando los datos del catálogo.
import type { CatalogBrand, CatalogColor, Spool } from './types'

/** Distancia RGB máxima para considerar que una bobina del inventario es ese filamento. */
export const KNOWN_COLOR_DISTANCE = 60
/** Distancia RGB máxima para tomar nombre, marca y temperaturas de un color del catálogo. */
const CATALOG_COLOR_DISTANCE = 30

export type NewSpool = Omit<Spool, 'id' | 'createdAt' | 'updatedAt'>

export function normalizeHex(hex?: string): string | undefined {
  const c = (hex ?? '').replace('#', '').trim()
  if (!/^[0-9a-fA-F]{6}/.test(c)) return undefined
  return '#' + c.slice(0, 6).toUpperCase()
}

function rgb(hex?: string): [number, number, number] | null {
  const h = normalizeHex(hex)
  if (!h) return null
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
}

export function colorDistance(a?: string, b?: string): number {
  const x = rgb(a)
  const y = rgb(b)
  if (!x || !y) return Infinity
  return Math.sqrt((x[0] - y[0]) ** 2 + (x[1] - y[1]) ** 2 + (x[2] - y[2]) ** 2)
}

const sameType = (a?: string, b?: string): boolean => !a || !b || a.trim().toLowerCase() === b.trim().toLowerCase()

/** true si alguna bobina activa del inventario es de ese tipo y de un color parecido. Sin color no se puede saber: se da por conocido. */
export function isKnownFilament(filament: { type?: string; color?: string }, spools: Spool[]): boolean {
  if (!normalizeHex(filament.color)) return true
  return spools.some((s) => !s.archived && s.remainingG > 0 && sameType(s.type, filament.type) && colorDistance(s.colorHex, filament.color) <= KNOWN_COLOR_DISTANCE)
}

/** Clave para no preguntar dos veces por el mismo filamento. */
export function filamentKey(filament: { type?: string; color?: string }): string {
  return `${(filament.type ?? '').toUpperCase()}|${normalizeHex(filament.color) ?? ''}`
}

/** Bobina que se añadiría para un filamento desconocido: datos del catálogo si hay un color muy parecido. */
export function spoolFromCatalog(filament: { type?: string; color?: string }, catalog: CatalogBrand[]): NewSpool {
  const hex = normalizeHex(filament.color) ?? '#999999'
  const type = (filament.type || 'PLA').toUpperCase()
  let best: { brand: string; material: CatalogBrand['materials'][number]; name: string; d: number } | null = null
  for (const b of catalog) {
    // Las impresiones de Bambu Cloud suelen ser con filamento Bambu Lab: se prefiere a igualdad.
    const bias = /bambu/i.test(b.brand) ? -8 : 0
    for (const m of b.materials) {
      if (!sameType(m.type, type)) continue
      for (const c of m.colors) {
        const d = colorDistance(c.hex, hex) + bias
        if (!best || d < best.d) best = { brand: b.brand, material: m, name: c.name, d }
      }
    }
  }
  const fromCatalog = best && best.d <= CATALOG_COLOR_DISTANCE ? best : null
  const net = fromCatalog?.material.defaultNetWeight ?? 1000
  return {
    brand: fromCatalog?.brand ?? 'Sin marca',
    material: fromCatalog?.material.material ?? type,
    type,
    colorName: fromCatalog?.name ?? hex,
    colorHex: hex,
    netWeightG: net,
    remainingG: net,
    opened: true,
    openedDate: new Date().toISOString(),
    amsUnit: null,
    amsSlot: null,
    ...(fromCatalog ? { temp: { ...fromCatalog.material.temp } } : {}),
    notes: 'Añadida desde una impresión'
  }
}

/** Color del catálogo (hex publicado por el fabricante) que corresponde a una bobina, si se reconoce por marca, material y nombre. */
export function catalogColorFor(spool: Pick<Spool, 'brand' | 'material' | 'colorName'>, catalog: CatalogBrand[]): CatalogColor | undefined {
  const n = (x: string): string => x.trim().toLowerCase()
  const brand = catalog.find((b) => n(b.brand) === n(spool.brand))
  const mat = brand?.materials.find((m) => n(m.material) === n(spool.material))
  return mat?.colors.find((c) => n(c.name) === n(spool.colorName))
}
