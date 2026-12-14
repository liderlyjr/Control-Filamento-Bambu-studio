// Relaciona lo que la impresora informa del AMS (ranura, tipo, color, RFID, % restante)
// con las bobinas del inventario, para que la app refleje solo qué hay cargado en cada ranura.
import type { AmsTray, Spool } from './types'
import { colorDistance, KNOWN_COLOR_DISTANCE } from './filament-match'

const sameType = (a?: string, b?: string): boolean => !a || !b || a.trim().toLowerCase() === b.trim().toLowerCase()
const fits = (s: Spool, t: AmsTray): boolean =>
  sameType(s.type, t.type) && (!t.colorHex || colorDistance(s.colorHex, t.colorHex) <= KNOWN_COLOR_DISTANCE)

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
    let sp = useRfid && t.rfidUid ? spools.find((s) => s.rfidUid === t.rfidUid && !claimed.has(s.id)) : undefined
    if (!sp) sp = active.find((s) => !claimed.has(s.id) && s.amsSlot === t.slot && (s.amsUnit ?? 0) === t.unit && fits(s, t))
    if (sp) claimed.set(sp.id, t)
  }
  for (const t of loaded) {
    if ([...claimed.values()].includes(t)) continue
    const candidates = active
      .filter((s) => !claimed.has(s.id) && fits(s, t) && !(useRfid && s.rfidUid && t.rfidUid && s.rfidUid !== t.rfidUid))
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
      if (useRfid && t.rfidUid && !s.rfidUid) patch.rfidUid = t.rfidUid
      if (useRfid && t.remainPercent !== undefined && t.remainPercent >= 0 && (s.rfidUid || t.rfidUid)) {
        const g = Math.round((s.netWeightG * t.remainPercent) / 100)
        if (Math.abs(g - s.remainingG) > 2) patch.remainingG = g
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
