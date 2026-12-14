// Fusión del inventario entre varios PCs que comparten un archivo (p. ej. en Google Drive).
// Fusión a tres bandas: "base" es lo último que este PC leyó o escribió en el archivo compartido,
// "mine" lo que tiene ahora este PC y "theirs" lo que hay ahora en el archivo (cambios del otro PC).
import type { AppData, AppSettings, CatalogBrand } from './types'

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)

/** Ajustes que dependen de cada PC y nunca se comparten. */
/** Cada PC tiene su ruta de Bambu Studio, su impresora y su sesión de Bambu (que decide la carpeta del usuario). */
export const LOCAL_SETTINGS: (keyof AppSettings)[] = ['studioPath', 'printer', 'cloud']

function mergeList<T>(
  key: (x: T) => string,
  base: T[] | undefined,
  mine: T[],
  theirs: T[],
  newer: (a: T, b: T) => T
): T[] {
  const b = new Map((base ?? []).map((x) => [key(x), x]))
  const m = new Map(mine.map((x) => [key(x), x]))
  const t = new Map(theirs.map((x) => [key(x), x]))
  const out: T[] = []
  const ids = [...new Set([...m.keys(), ...t.keys()])]
  for (const id of ids) {
    const inM = m.get(id)
    const inT = t.get(id)
    const inB = b.get(id)
    if (inM && inT) {
      if (same(inM, inT)) out.push(inM)
      else if (inB && same(inM, inB)) out.push(inT) // solo cambió en el otro PC
      else if (inB && same(inT, inB)) out.push(inM) // solo cambió en este PC
      else out.push(newer(inM, inT)) // cambió en los dos: gana el más reciente
    } else if (inM) {
      // Si estaba en la base y ya no está en el archivo, el otro PC lo borró (salvo que aquí se editara después).
      if (!inB || !same(inM, inB)) out.push(inM)
    } else if (inT) {
      if (!inB || !same(inT, inB)) out.push(inT)
    }
  }
  return out
}

const stamp = (x: { updatedAt?: string; date?: string }): number => +new Date(x.updatedAt ?? x.date ?? 0) || 0

/** Une dos versiones del inventario sin perder bobinas ni impresiones de ninguno de los dos PCs. */
export function mergeData(base: AppData | null | undefined, mine: AppData, theirs: AppData): AppData {
  const spools = mergeList((s) => s.id, base?.spools, mine.spools, theirs.spools, (a, b) => (stamp(b) > stamp(a) ? b : a))
  const printLog = mergeList((e) => e.id, base?.printLog, mine.printLog, theirs.printLog, (a) => a)
    .sort((a, b) => +new Date(b.date) - +new Date(a.date))
  const customCatalog = mergeList<CatalogBrand>((c) => c.id || c.brand, base?.customCatalog, mine.customCatalog ?? [], theirs.customCatalog ?? [], (a) => a)
  const settings = { ...theirs.settings } as AppSettings
  for (const k of Object.keys({ ...theirs.settings, ...mine.settings }) as (keyof AppSettings)[]) {
    const changedHere = !base || !same(mine.settings[k], base.settings?.[k])
    if (changedHere || LOCAL_SETTINGS.includes(k)) (settings as unknown as Record<string, unknown>)[k] = mine.settings[k]
  }
  return { ...theirs, ...mine, spools, printLog, customCatalog, settings }
}

/** Quita del archivo compartido los ajustes propios de cada PC. */
export function sharedView(data: AppData): AppData {
  const settings = { ...data.settings }
  for (const k of LOCAL_SETTINGS) delete settings[k]
  return { ...data, settings }
}
