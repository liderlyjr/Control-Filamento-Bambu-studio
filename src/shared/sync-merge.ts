// Fusión del inventario entre varios PCs que comparten un archivo (p. ej. en Google Drive).
// Fusión a tres bandas: "base" es lo último que este PC leyó o escribió en el archivo compartido,
// "mine" lo que tiene ahora este PC y "theirs" lo que hay ahora en el archivo (cambios del otro PC).
import type { AppData, AppSettings, CatalogBrand, PrintLogEntry, Spool, SyncConflict } from './types'

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)

/** Ajustes que dependen de cada PC y nunca se comparten. */
/** Cada PC tiene su ruta de Bambu Studio, su impresora y su sesión de Bambu (que decide la carpeta del usuario). */
export const LOCAL_SETTINGS: (keyof AppSettings)[] = ['studioPath', 'printer', 'cloud', 'setupDone']

const withoutStamp = (x: unknown): unknown => {
  if (!x || typeof x !== 'object') return x
  const { updatedAt: _u, openedDate: _o, ...rest } = x as Record<string, unknown>
  return rest
}

function mergeList<T>(
  key: (x: T) => string,
  base: T[] | undefined,
  mine: T[],
  theirs: T[],
  newer: (a: T, b: T) => T,
  onConflict?: (mine: T, theirs: T, kept: T) => void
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
      else {
        // cambió en los dos: gana el más reciente (y se avisa)
        const kept = newer(inM, inT)
        out.push(kept)
        // Si solo difiere la hora (p. ej. los dos PCs descontaron la misma impresión), no es un conflicto real.
        if (!same(withoutStamp(inM), withoutStamp(inT))) onConflict?.(inM, inT, kept)
      }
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

const spoolLabel = (s: Spool): string => `${s.brand} ${s.material} · ${s.colorName}`

function spoolDiff(lost: Spool, kept: Spool): string {
  const parts: string[] = []
  if (lost.remainingG !== kept.remainingG) parts.push(`quedan ${Math.round(lost.remainingG)} g → ${Math.round(kept.remainingG)} g`)
  if (lost.amsSlot !== kept.amsSlot) parts.push('ranura del AMS')
  if (lost.priceEUR !== kept.priceEUR) parts.push('precio')
  if (lost.notes !== kept.notes) parts.push('nota')
  if (lost.archived !== kept.archived) parts.push(kept.archived ? 'archivada' : 'desarchivada')
  return parts.join(' · ') || 'otros datos'
}

/**
 * La misma impresión de Bambu Cloud registrada en los dos PCs (cada uno la vio terminar):
 * se queda una sola, la de id menor, para que el resultado sea igual en los dos PCs.
 */
export function dedupeCloudPrints(log: PrintLogEntry[]): PrintLogEntry[] {
  const keep = new Map<string, PrintLogEntry>()
  for (const e of log) {
    if (!e.cloudId) continue
    const prev = keep.get(e.cloudId)
    if (!prev || e.id < prev.id) keep.set(e.cloudId, e)
  }
  return log.filter((e) => !e.cloudId || keep.get(e.cloudId) === e)
}

/** Une dos versiones del inventario sin perder bobinas ni impresiones de ninguno de los dos PCs. */
export function mergeData(base: AppData | null | undefined, mine: AppData, theirs: AppData, conflicts?: SyncConflict[]): AppData {
  const at = new Date().toISOString()
  const spools = mergeList((s) => s.id, base?.spools, mine.spools, theirs.spools, (a, b) => (stamp(b) > stamp(a) ? b : a), (m, t, kept) => {
    const lost = kept === m ? t : m
    conflicts?.push({ at, kind: 'spool', id: kept.id, label: spoolLabel(kept), kept: kept === m ? 'this-pc' : 'other-pc', detail: spoolDiff(lost, kept) })
  })
  const printLog = dedupeCloudPrints(mergeList((e) => e.id, base?.printLog, mine.printLog, theirs.printLog, (a) => a, (m, _t, kept) => {
    conflicts?.push({ at, kind: 'print', id: kept.id, label: kept.taskName ?? 'Impresión', kept: 'this-pc', detail: `${Math.round(m.grams)} g` })
  }))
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
