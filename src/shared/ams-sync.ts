// Relaciona lo que la impresora informa del AMS (ranura, tipo, color, RFID, % restante)
// con las bobinas del inventario, para que la app refleje solo qué hay cargado en cada ranura.
import type { AmsTray, Spool } from './types'
import { colorDistance, KNOWN_COLOR_DISTANCE } from './filament-match'

const sameType = (a?: string, b?: string): boolean => !a || !b || a.trim().toLowerCase() === b.trim().toLowerCase()
const fits = (s: Spool, t: AmsTray): boolean =>
  sameType(s.type, t.type) && (!t.colorHex || colorDistance(s.colorHex, t.colorHex) <= KNOWN_COLOR_DISTANCE)

/** ¿Es esta bobina del inventario la que lee el AMS por RFID? (serie de bobina o cualquiera de sus dos chips) */
export function sameRfid(s: Spool, t: AmsTray): boolean {
  if (t.spoolUuid && s.rfidSpool) return s.rfidSpool === t.spoolUuid
  return Boolean(t.rfidUid && (s.rfidUid === t.rfidUid || s.rfidTags?.includes(t.rfidUid)))
}

/** Solo se descarta una bobina cuando ambas tienen número de serie Bambu y es distinto. */
const otherRfidSpool = (s: Spool, t: AmsTray): boolean => Boolean(s.rfidSpool && t.spoolUuid && s.rfidSpool !== t.spoolUuid)

/**
 * Gramos que dice el AMS, solo si es una medida útil. El 100 % (o 0 %) suele significar
 * "no lo sé" (bobina recién leída o la impresora no estima el restante), así que se ignora,
 * y nunca se suben gramos: el inventario (descontado impresión a impresión) manda.
 */
export function rfidGrams(s: Pick<Spool, 'netWeightG' | 'remainingG'>, pct?: number): number | null {
  if (pct === undefined || !(pct > 0 && pct < 100)) return null
  const g = Math.round((s.netWeightG * pct) / 100)
  return g < s.remainingG - 2 ? g : null
}

export interface AmsSyncResult {
  spools: Spool[]
  changed: boolean
  /** Ranuras con filamento que no está en el inventario. */
  unknown: AmsTray[]
}

/**
 * useRfid: además de la ranura, usa el RFID de las bobinas Bambu para reconocerlas
 * y actualizar los gramos con el % que mide el AMS.
 */
export function syncAmsSpools(spools: Spool[], trays: AmsTray[], useRfid: boolean, now = new Date().toISOString()): AmsSyncResult {
  const loaded = trays.filter((t) => !t.empty)
  const units = new Set(trays.map((t) => t.unit))
  const claimed = new Map<string, AmsTray>()
  const unknown: AmsTray[] = []
  const active = spools.filter((s) => !s.archived && s.remainingG > 0)
  // 1º las ranuras con RFID, luego las que ya estaban asignadas y por último el resto.
  for (const t of loaded) {
    let sp = useRfid && (t.rfidUid || t.spoolUuid) ? spools.find((s) => !claimed.has(s.id) && sameRfid(s, t)) : undefined
    if (!sp) sp = active.find((s) => !claimed.has(s.id) && s.amsSlot === t.slot && (s.amsUnit ?? 0) === t.unit && fits(s, t))
    if (sp) claimed.set(sp.id, t)
  }
  for (const t of loaded) {
    if ([...claimed.values()].includes(t)) continue
    const candidates = active
      .filter((s) => !claimed.has(s.id) && fits(s, t) && !(useRfid && otherRfidSpool(s, t)))
      .sort((a, b) =>
        Number(b.opened) - Number(a.opened) ||
        Number(Boolean(t.brand && b.brand.toLowerCase().includes('bambu'))) - Number(Boolean(t.brand && a.brand.toLowerCase().includes('bambu'))) ||
        colorDistance(a.colorHex, t.colorHex) - colorDistance(b.colorHex, t.colorHex) ||
        a.remainingG - b.remainingG)
    if (candidates[0]) claimed.set(candidates[0].id, t)
    else unknown.push(t)
  }

  let changed = false
  const out = spools.map((s) => {
    const t = claimed.get(s.id)
    if (t) {
      const patch: Partial<Spool> = {}
      if (s.amsUnit !== t.unit || s.amsSlot !== t.slot) { patch.amsUnit = t.unit; patch.amsSlot = t.slot }
      if (!s.opened) { patch.opened = true; patch.openedDate = now }
      if (useRfid && t.rfidUid) {
        if (!s.rfidUid) patch.rfidUid = t.rfidUid
        else if (s.rfidUid !== t.rfidUid && !s.rfidTags?.includes(t.rfidUid)) patch.rfidTags = [...(s.rfidTags ?? []), t.rfidUid]
      }
      if (useRfid && t.spoolUuid && !s.rfidSpool) patch.rfidSpool = t.spoolUuid
      if (useRfid && (t.rfidUid || t.spoolUuid)) {
        const g = rfidGrams(s, t.remainPercent)
        if (g !== null) patch.remainingG = g
      }
      if (!Object.keys(patch).length) return s
      changed = true
      return { ...s, ...patch, updatedAt: now }
    }
    // Estaba en una ranura de un AMS que la impresora informa, pero ya no está ahí: vuelve a la estantería.
    if (s.amsSlot != null && units.has(s.amsUnit ?? 0)) {
      changed = true
      return { ...s, amsUnit: null, amsSlot: null, updatedAt: now }
    }
    return s
  })
  return { spools: changed ? out : spools, changed, unknown }
}
