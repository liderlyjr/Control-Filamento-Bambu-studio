import { app } from 'electron'
import { existsSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import type { CatalogBrand, CatalogMaterial, CatalogColor, TempProfile } from '../shared/types'

const API = 'https://api.openfilamentdatabase.org'
const CACHE_FILE = join(app.getPath('userData'), 'open-filament-catalog.json')
const DEFAULT_TEMP: Record<string, TempProfile> = {
  PLA: { nozzleMin: 190, nozzleMax: 230, bedMin: 45, bedMax: 60 },
  PETG: { nozzleMin: 220, nozzleMax: 250, bedMin: 65, bedMax: 85 },
  ABS: { nozzleMin: 240, nozzleMax: 270, bedMin: 90, bedMax: 110, enclosure: true },
  ASA: { nozzleMin: 240, nozzleMax: 270, bedMin: 90, bedMax: 110, enclosure: true },
  TPU: { nozzleMin: 210, nozzleMax: 240, bedMin: 30, bedMax: 60 },
  PA: { nozzleMin: 250, nozzleMax: 290, bedMin: 70, bedMax: 100 },
  PC: { nozzleMin: 260, nozzleMax: 300, bedMin: 90, bedMax: 120, enclosure: true }
}

export interface RemoteCatalogStatus {
  source: string
  version?: string
  syncedAt?: string
  brandCount: number
  materialCount: number
  colorCount: number
  state: 'cached' | 'updated' | 'offline' | 'empty' | 'syncing'
  message?: string
}

interface CacheFile {
  version?: string
  syncedAt: string
  brands: CatalogBrand[]
  status: RemoteCatalogStatus
}

let cache: CacheFile | null = null
let syncing: Promise<RemoteCatalogStatus> | null = null

function record(value: unknown): Record<string, any> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, any> : null
}
function list(value: unknown): any[] {
  if (Array.isArray(value)) return value
  const obj = record(value)
  return obj ? Object.values(obj) : []
}
function firstString(obj: Record<string, any>, keys: string[]): string | undefined {
  for (const key of keys) if (typeof obj[key] === 'string' && obj[key].trim()) return obj[key].trim()
  return undefined
}
function validHex(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const hex = value.trim().startsWith('#') ? value.trim() : '#' + value.trim()
  return /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.toUpperCase() : undefined
}
function materialType(value: unknown): string {
  if (typeof value === 'string') return value.toUpperCase()
  const obj = record(value)
  return obj ? (firstString(obj, ['name', 'type', 'id']) ?? 'OTHER').toUpperCase() : 'OTHER'
}
function tempFor(type: string, filament: Record<string, any>, material: Record<string, any>): { profile: TempProfile; source: 'database' | 'generic' } {
  const settings = record(filament.slicer_settings) ?? {}
  const bambu = record(settings.bambustudio) ?? record(settings.generic) ?? {}
  const defaults = record(material.default_slicer_settings) ?? {}
  const generic = record(defaults.generic) ?? {}
  const nozzle = Number(bambu.nozzle_temp ?? generic.nozzle_temp)
  const bed = Number(bambu.bed_temp ?? generic.bed_temp)
  const hasDatabaseTemps = (Number.isFinite(nozzle) && nozzle > 0) || (Number.isFinite(bed) && bed > 0)
  const base = DEFAULT_TEMP[type] ?? { nozzleMin: 200, nozzleMax: 240, bedMin: 50, bedMax: 80 }
  const profile: TempProfile = {
    ...base,
    ...(Number.isFinite(nozzle) && nozzle > 0 ? { nozzleMin: nozzle - 5, nozzleMax: nozzle + 5 } : {}),
    ...(Number.isFinite(bed) && bed > 0 ? { bedMin: Math.max(0, bed - 5), bedMax: bed + 5 } : {})
  }
  return { profile, source: hasDatabaseTemps ? 'database' : 'generic' }
}
function findFilaments(node: unknown, found: Record<string, any>[] = [], seen = new Set<object>()): Record<string, any>[] {
  const obj = record(node)
  if (!obj || seen.has(obj)) return found
  seen.add(obj)
  // OFD v1 uses the hierarchy brand -> materials -> filaments -> variants.
  // Filament entities are identified by their own variants collection, while
  // material entities may also contain a nested "filaments" collection.
  const variants = obj.variants ?? obj.colors ?? obj.colours
  if (variants && (Array.isArray(variants) || record(variants))) found.push(obj)
  for (const [key, value] of Object.entries(obj)) {
    if (['variants', 'colors', 'colours', 'sizes', 'purchase_links', 'logo', 'stores'].includes(key)) continue
    if (Array.isArray(value)) for (const child of value) findFilaments(child, found, seen)
    else if (record(value)) findFilaments(value, found, seen)
  }
  return found
}
function extractColors(filament: Record<string, any>): CatalogColor[] {
  const colors: CatalogColor[] = []
  const variantSource = filament.variants ?? filament.colors ?? filament.colours
  for (const variantValue of list(variantSource)) {
    const variant = record(variantValue)
    if (!variant) continue
    const name = firstString(variant, ['name', 'color_name', 'colour_name', 'label', 'id']) ?? 'Unnamed color'
    const rawHex = variant.color_hex ?? variant.hex ?? variant.hex_color ?? variant.color ?? variant.colour
    const hexes = Array.isArray(rawHex) ? rawHex : [rawHex]
    const hex = hexes.map(validHex).find(Boolean)
    if (!hex) continue
    const color: CatalogColor = {
      name, hex,
      ...(firstString(variant, ['id', 'code', 'sku']) ? { code: firstString(variant, ['id', 'code', 'sku']) } : {}),
      source: 'Open Filament Database'
    }
    if (!colors.some((item) => item.name.toLowerCase() === name.toLowerCase() && item.hex === hex)) colors.push(color)
  }
  return colors
}
function normalizeDataset(payload: unknown): CatalogBrand[] {
  const root = record(payload)

  // The current OFD /json/all.json export is relational, not nested:
  // brands[], materials[], filaments[] and variants[] are separate tables.
  // Join them by their stable IDs before passing them through the common mapper.
  const hasFlatTables = Boolean(
    root && Array.isArray(root.brands) && Array.isArray(root.materials) &&
    Array.isArray(root.filaments) && Array.isArray(root.variants)
  )
  const joinTables = (brand: Record<string, any>, materialsTable: any[], filamentsTable: any[], variantsTable: any[]): Record<string, any> => {
    const materials = materialsTable.filter((value) => {
      const material = record(value)
      return material && (material.brand_id === brand.id || material.brandId === brand.id)
    }).map((materialValue) => {
      const material = record(materialValue)
      if (!material) return materialValue
      const filaments = filamentsTable.filter((value) => {
        const filament = record(value)
        return filament && (filament.material_id === material.id || filament.materialId === material.id)
      }).map((filamentValue) => {
        const filament = record(filamentValue)
        if (!filament) return filamentValue
        const variants = variantsTable.filter((value) => {
          const variant = record(value)
          return variant && (variant.filament_id === filament.id || variant.filamentId === filament.id)
        })
        return { ...filament, variants }
      })
      return { ...material, filaments }
    })
    return { ...brand, materials }
  }
  const candidates = hasFlatTables
    ? list(root!.brands).map((value) => {
        const brand = record(value)
        return brand ? joinTables(brand, list(root!.materials), list(root!.filaments), list(root!.variants)) : value
      })
    : list(root?.brands ?? (root?.brand ? [payload] : payload)).map((value) => {
        // Per-brand bulk files use { brand, materials[], filaments[], variants[] }.
        const detail = record(value)
        const brand = record(detail?.brand)
        if (!detail || !brand || !Array.isArray(detail.materials) ||
            !Array.isArray(detail.filaments) || !Array.isArray(detail.variants)) return value
        return joinTables(brand, detail.materials, detail.filaments, detail.variants)
      })
  const brands: CatalogBrand[] = []
  const seen = new Set<string>()
  for (const candidateValue of candidates) {
    const candidate = record(candidateValue)
    if (!candidate) continue
    const nestedBrand = record(candidate.brand)
    const source = nestedBrand ?? candidate
    const materialsValue = candidate.materials ?? source.materials ?? record(candidate.data)?.materials
    const brandName = firstString(source, ['name', 'brand', 'title']) ?? firstString(candidate, ['name', 'brand', 'title'])
    if (!brandName || !materialsValue) continue
    const slug = firstString(source, ['slug', 'id', 'uuid']) ?? firstString(candidate, ['slug', 'id', 'uuid']) ?? brandName.toLowerCase().replace(/[^a-z0-9]+/g, '-')
    if (seen.has(slug)) continue
    seen.add(slug)
    const materials: CatalogMaterial[] = []
    for (const materialValue of list(materialsValue)) {
      const materialRecord = record(materialValue)
      if (!materialRecord) continue
      const materialMeta = record(materialRecord.material)
      const type = materialType(materialMeta?.material ?? materialMeta?.name ?? materialRecord.material ?? materialRecord.type ?? materialRecord.material_type ?? materialRecord.name)
      const filamentNodes = findFilaments(materialRecord)
      const usable = filamentNodes.length ? filamentNodes : [materialRecord]
      for (const filament of usable) {
        const colors = extractColors(filament)
        if (!colors.length) continue
        const productName = firstString(filament, ['name', 'product_name', 'line', 'title']) ??
          firstString(materialRecord, ['product_name', 'name']) ?? type
        const temperature = tempFor(type, filament, materialRecord)
        materials.push({ material: productName, type, temp: temperature.profile, tempSource: temperature.source, defaultNetWeight: 1000, colors })
      }
    }
    const uniqueMaterials = materials.filter((item, index, all) =>
      all.findIndex((other) => other.material.toLowerCase() === item.material.toLowerCase() && other.type.toLowerCase() === item.type.toLowerCase()) === index
    )
    if (!uniqueMaterials.length) continue
    brands.push({
      id: 'ofd:' + slug,
      brand: brandName,
      region: 'Global',
      website: firstString(source, ['website', 'url', 'homepage']),
      materials: uniqueMaterials
    })
  }
  return brands.sort((a, b) => a.brand.localeCompare(b.brand))
}
function readCache(): CacheFile | null {
  if (cache) return cache
  try {
    if (existsSync(CACHE_FILE)) {
      const parsed = JSON.parse(readFileSync(CACHE_FILE, 'utf8')) as CacheFile
      if (Array.isArray(parsed.brands) && parsed.brands.length) cache = parsed
    }
  } catch (error) {
    console.warn('[catalog] No se pudo leer la caché:', error)
  }
  return cache
}
export function getRemoteCatalog(): CatalogBrand[] {
  return readCache()?.brands ?? []
}
export function getRemoteCatalogStatus(): RemoteCatalogStatus {
  const current = readCache()
  return current?.status ?? {
    source: 'Open Filament Database',
    brandCount: 0,
    materialCount: 0,
    colorCount: 0,
    state: 'empty'
  }
}
async function fetchJson(url: string): Promise<any> {
  const response = await fetch(url, { signal: AbortSignal.timeout(45000), headers: { Accept: 'application/json' } })
  if (!response.ok) throw new Error(`HTTP ${response.status} al consultar el catálogo`)
  return response.json()
}
export async function syncRemoteCatalog(force = false): Promise<RemoteCatalogStatus> {
  if (syncing) return syncing
  syncing = (async () => {
    const existing = readCache()
    try {
      let manifest: any = null
      try { manifest = await fetchJson(`${API}/manifest.json`) } catch { /* el bulk JSON sigue siendo una alternativa */ }
      const version = firstString(record(manifest) ?? {}, ['version', 'generated_at', 'updated_at', 'date'])
      if (!force && existing?.brands.length && version && existing.version === version) {
        return { ...existing.status, state: 'cached', message: 'El catálogo ya está actualizado.' }
      }
      let brands: CatalogBrand[] = []
      // Primero intentamos la descarga masiva. Si falla por red o tamaño, usamos la API por marcas.
      try {
        const dataset = await fetchJson(`${API}/json/all.json`)
        brands = normalizeDataset(dataset)
      } catch (error) {
        console.warn('[catalog] Falló la descarga masiva; se usará la API por marcas:', error)
      }
      if (!brands.length) {
        const index = await fetchJson(`${API}/api/v1/brands/index.json`)
        const entries = list(record(index)?.brands).map(record).filter((item): item is Record<string, any> => Boolean(item && item.slug))
        const details: any[] = []
        let failedBrands = 0
        for (let offset = 0; offset < entries.length; offset += 8) {
          const batch = entries.slice(offset, offset + 8)
          const loaded = await Promise.all(batch.map(async (entry) => {
            try { return await fetchJson(`${API}/json/brands/${encodeURIComponent(entry.slug)}.json`) }
            catch (error) {
              failedBrands++
              console.warn('[catalog] No se pudo cargar la marca', entry.name, error)
              return null
            }
          }))
          details.push(...loaded.filter(Boolean))
        }
        brands = normalizeDataset({ brands: details })
        if (!brands.length) throw new Error('No se pudo descargar ninguna marca del catálogo. Comprueba la conexión e inténtalo de nuevo.')
        if (failedBrands) console.warn('[catalog] Marcas omitidas por error de conexión: ' + failedBrands)
      }
      if (!brands.length) throw new Error('La fuente respondió, pero no se pudo reconocer su estructura. Se conserva la copia anterior.')
      const materialCount = brands.reduce((sum, brand) => sum + brand.materials.length, 0)
      const colorCount = brands.reduce((sum, brand) => sum + brand.materials.reduce((n, material) => n + material.colors.length, 0), 0)
      const syncedAt = new Date().toISOString()
      const status: RemoteCatalogStatus = {
        source: 'Open Filament Database',
        version,
        syncedAt,
        brandCount: brands.length,
        materialCount,
        colorCount,
        state: 'updated',
        message: 'Catálogo actualizado correctamente.'
      }
      cache = { version, syncedAt, brands, status }
      writeFileSync(CACHE_FILE, JSON.stringify(cache), 'utf8')
      return status
    } catch (error) {
      console.warn('[catalog] Sincronización fallida:', error)
      if (existing?.brands.length) {
        return { ...existing.status, state: 'offline', message: 'No se pudo actualizar. Se está usando la última copia guardada.' }
      }
      return {
        source: 'Open Filament Database',
        brandCount: 0,
        materialCount: 0,
        colorCount: 0,
        state: 'empty',
        message: error instanceof Error ? error.message : 'No se pudo descargar el catálogo.'
      }
    } finally {
      syncing = null
    }
  })()
  return syncing
}
