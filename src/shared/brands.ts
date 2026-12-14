import type { CatalogBrand } from './types'

/** Las 5 marcas más conocidas, fijadas arriba en las listas (por este orden). */
export const PINNED_BRANDS = ['Bambu Lab', 'Polymaker', 'eSun', 'Sunlu', 'Elegoo']

const key = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/3d$/, '')

/** Marcas de las bobinas añadidas o usadas más recientemente (sin repetir), de más a menos reciente. */
export function recentBrandNames(spools: { brand: string; createdAt?: string; updatedAt?: string }[], max = 5): string[] {
  const out: string[] = []
  const sorted = [...spools].sort((a, b) => +new Date(b.updatedAt ?? b.createdAt ?? 0) - +new Date(a.updatedAt ?? a.createdAt ?? 0))
  for (const s of sorted) if (!out.some((n) => key(n) === key(s.brand))) out.push(s.brand)
  return out.slice(0, max)
}

/** Separa las marcas en fijadas (orden de PINNED_BRANDS), usadas recientemente y el resto (alfabético). */
export function splitPinned(brands: CatalogBrand[], recentNames: string[] = []): { pinned: CatalogBrand[]; recent: CatalogBrand[]; rest: CatalogBrand[] } {
  const pinned: CatalogBrand[] = []
  for (const name of PINNED_BRANDS) {
    const b = brands.find((x) => key(x.brand) === key(name))
    if (b) pinned.push(b)
  }
  const recent: CatalogBrand[] = []
  for (const name of recentNames) {
    const b = brands.find((x) => key(x.brand) === key(name))
    if (b && !pinned.includes(b) && !recent.includes(b)) recent.push(b)
  }
  const rest = brands.filter((b) => !pinned.includes(b) && !recent.includes(b)).sort((a, b) => a.brand.localeCompare(b.brand))
  return { pinned, recent, rest }
}
