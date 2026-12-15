// Cambios hechos desde la web móvil. La web no puede reescribir el inventario de Drive, así que
// crea un archivo pequeño por cambio (nuum-movil-*.json) junto a él y la app de escritorio los aplica.
import type { AppData, Spool } from './types'

export const MOBILE_FILE_PREFIX = 'nuum-movil-'

export type MobileOp =
  | { id: string; at: string; type: 'set'; spoolId: string; remainingG: number }
  | { id: string; at: string; type: 'add'; spool: Spool }

export interface MobileFile { version: 1; ops: MobileOp[] }

/** Aplica los cambios que aún no se habían aplicado (idempotente por id de cambio). */
export function applyMobileOps(data: AppData, ops: MobileOp[]): { data: AppData; applied: number } {
  const done = new Set(data.mobileApplied ?? [])
  let spools = data.spools
  let applied = 0
  const ids: string[] = []
  for (const op of [...ops].sort((a, b) => a.at.localeCompare(b.at))) {
    if (!op?.id || done.has(op.id)) continue
    ids.push(op.id)
    if (op.type === 'set') {
      const s = spools.find((x) => x.id === op.spoolId)
      // Si en el PC se tocó esa bobina después del cambio móvil, manda el PC.
      if (!s || +new Date(s.updatedAt) > +new Date(op.at)) continue
      const g = Math.max(0, Math.round(Number(op.remainingG)))
      if (!Number.isFinite(g)) continue
      spools = spools.map((x) => (x.id === s.id ? { ...x, remainingG: g, opened: x.opened || g < x.netWeightG, updatedAt: new Date().toISOString() } : x))
      applied++
    } else if (op.type === 'add' && op.spool && !spools.some((x) => x.id === op.spool.id)) {
      const now = new Date().toISOString()
      spools = [{ ...op.spool, createdAt: now, updatedAt: now, amsUnit: null, amsSlot: null }, ...spools]
      applied++
    }
  }
  if (!ids.length) return { data, applied: 0 }
  return { data: { ...data, spools, mobileApplied: [...(data.mobileApplied ?? []), ...ids].slice(-300) }, applied }
}
