// Catálogo multifuente de Nuum Lab.
//
// Este módulo no depende de Electron: recibe `fetch` y un almacenamiento por
// inyección, de modo que se puede probar fuera de la aplicación.
//
// Proveedores:
//  1. Open Filament Database (SimplyPrint) · https://openfilamentdatabase.org · MIT
//     Exportación relacional /json/all.json: tablas brands, materials, filaments,
//     variants y sizes unidas por id. Alternativa por marca: /json/brands/{slug}.json
//     (mismas tablas, una marca), con el índice /api/v1/brands/index.json.
//  2. SpoolmanDB (Donkie) · https://github.com/Donkie/SpoolmanDB · MIT
//     Lista plana /filaments.json: un registro por combinación de color, peso y diámetro.
//
// Ambos se normalizan a CatalogBrand[], se guardan por separado en caché y se
// combinan en un catálogo único. Si un proveedor falla, se conservan sus últimos
// datos guardados y el otro sigue actualizándose.

import type {
  CatalogBrand, CatalogColor, CatalogMaterial, CatalogProviderId,
  CatalogProviderStatus, CatalogSyncStatus, TempProfile
} from '../shared/types'

export const PARSER_VERSION = 2
/** Si una fuente devuelve menos del 60 % de los colores guardados, se mantiene la copia anterior. */
export const MIN_KEEP_RATIO = 0.6

export const DEFAULT_ENDPOINTS = {
  ofdBase: 'https://api.openfilamentdatabase.org',
  spoolmanFilaments: 'https://donkie.github.io/SpoolmanDB/filaments.json'
}
export type Endpoints = typeof DEFAULT_ENDPOINTS

export const PROVIDERS: Record<CatalogProviderId, Pick<CatalogProviderStatus, 'id' | 'name' | 'homepage' | 'license' | 'attribution'>> = {
  ofd: {
    id: 'ofd',
    name: 'Open Filament Database',
    homepage: 'https://openfilamentdatabase.org',
    license: 'MIT',
    attribution: 'Datos de filamentos de Open Filament Database (https://openfilamentdatabase.org), mantenida por SimplyPrint. ¿Falta un filamento o hay un error? Añádelo en openfilamentdatabase.org.'
  },
  spoolmandb: {
    id: 'spoolmandb',
    name: 'SpoolmanDB',
    homepage: 'https://github.com/Donkie/SpoolmanDB',
    license: 'MIT',
    attribution: 'Datos de filamentos de SpoolmanDB (https://github.com/Donkie/SpoolmanDB), © 2024 Donkie, licencia MIT.'
  }
}
const PROVIDER_ORDER: CatalogProviderId[] = ['ofd', 'spoolmandb']

const DEFAULT_TEMP: Record<string, TempProfile> = {
  PLA: { nozzleMin: 190, nozzleMax: 230, bedMin: 45, bedMax: 60 },
  PETG: { nozzleMin: 220, nozzleMax: 250, bedMin: 65, bedMax: 85 },
  ABS: { nozzleMin: 240, nozzleMax: 270, bedMin: 90, bedMax: 110, enclosure: true },
  ASA: { nozzleMin: 240, nozzleMax: 270, bedMin: 90, bedMax: 110, enclosure: true },
  TPU: { nozzleMin: 210, nozzleMax: 240, bedMin: 30, bedMax: 60 },
  PA: { nozzleMin: 250, nozzleMax: 290, bedMin: 70, bedMax: 100 },
  PC: { nozzleMin: 260, nozzleMax: 300, bedMin: 90, bedMax: 120, enclosure: true }
}

// ───────────────────────── utilidades ─────────────────────────

type Rec = Record<string, any>
function rec(value: unknown): Rec | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Rec : null
}
function str(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}
function num(value: unknown): number | undefined {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN
  return Number.isFinite(n) ? n : undefined
}
/** Normaliza un HEX a #RRGGBB. Acepta "#abc", "AABBCC" y "RRGGBBAA" (se descarta el canal alfa). */
export function normalizeHex(value: unknown): string | undefined {
  const raw = str(value)?.replace(/^#/, '')
  if (!raw) return undefined
  if (/^[0-9a-f]{3}$/i.test(raw)) return ('#' + raw.split('').map((c) => c + c).join('')).toUpperCase()
  if (/^[0-9a-f]{6}([0-9a-f]{2})?$/i.test(raw)) return ('#' + raw.slice(0, 6)).toUpperCase()
  return undefined
}
/** Clave para comparar nombres entre fuentes: minúsculas, sin acentos ni signos. */
export function keyOf(value: string): string {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '')
}
function mostCommon(values: number[]): number | undefined {
  const counts = new Map<number, number>()
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1)
  let best: number | undefined
  let bestCount = 0
  for (const [v, c] of counts) if (c > bestCount) { best = v; bestCount = c }
  return best
}
function uniqNums(values: (number | undefined)[]): number[] {
  return [...new Set(values.filter((v): v is number => typeof v === 'number' && v > 0))].sort((a, b) => a - b)
}
function genericTemp(type: string): TempProfile {
  const base = type.toUpperCase().match(/^(PLA|PETG|ABS|ASA|TPU|PA|PC)/)?.[1]
  return { ...(DEFAULT_TEMP[base ?? ''] ?? { nozzleMin: 200, nozzleMax: 240, bedMin: 50, bedMax: 80 }) }
}
function range(min?: number, max?: number, single?: number): [number, number] | undefined {
  if (min !== undefined && max !== undefined && max > 0 && max >= min) return [min, max]
  if (single !== undefined && single > 0) return [single - 5, single + 5]
  if (max !== undefined && max > 0) return [max - 10, max]
  if (min !== undefined && min > 0) return [min, min + 10]
  return undefined
}
function buildTemp(type: string, nozzle?: [number, number], bed?: [number, number], enclosure?: boolean): { temp: TempProfile; tempSource: 'database' | 'generic' } {
  const temp = genericTemp(type)
  if (nozzle) { temp.nozzleMin = nozzle[0]; temp.nozzleMax = nozzle[1] }
  if (bed) { temp.bedMin = Math.max(0, bed[0]); temp.bedMax = bed[1] }
  if (enclosure === true) temp.enclosure = true
  return { temp, tempSource: nozzle || bed ? 'database' : 'generic' }
}

export class CatalogStructureError extends Error {}

// ───────────────────────── Open Filament Database ─────────────────────────

function slicerTemps(settings: unknown): { nozzle?: number; bed?: number } {
  const all = rec(settings)
  if (!all) return {}
  for (const key of ['bambustudio', 'generic', 'orcaslicer', 'prusaslicer', 'cura']) {
    const s = rec(all[key])
    const nozzle = num(s?.nozzle_temp)
    const bed = num(s?.bed_temp)
    if (nozzle || bed) return { nozzle, bed }
  }
  return {}
}

/**
 * Convierte la exportación relacional de Open Filament Database en marcas del catálogo.
 * Sirve tanto para /json/all.json como para /json/brands/{slug}.json (que trae
 * `brand` en lugar de `brands`).
 */
export function normalizeOfd(payload: unknown, base = DEFAULT_ENDPOINTS.ofdBase): CatalogBrand[] {
  const root = rec(payload)
  const brandsTable = Array.isArray(root?.brands) ? root!.brands : rec(root?.brand) ? [root!.brand] : null
  const missing = ['materials', 'filaments', 'variants'].filter((k) => !Array.isArray(root?.[k]))
  if (!root || !brandsTable || missing.length) {
    const found = root ? Object.keys(root).slice(0, 12).join(', ') : typeof payload
    throw new CatalogStructureError(`Open Filament Database respondió con una estructura no reconocida (faltan: ${[...(brandsTable ? [] : ['brands']), ...missing].join(', ')}; recibido: ${found}).`)
  }
  const brandsById = new Map<string, Rec>()
  for (const b of brandsTable) { const r = rec(b); if (r && str(r.id) && str(r.name)) brandsById.set(r.id, r) }
  const materialsById = new Map<string, Rec>()
  for (const m of root.materials) { const r = rec(m); if (r && str(r.id)) materialsById.set(r.id, r) }
  const variantsByFilament = new Map<string, Rec[]>()
  for (const v of root.variants) {
    const r = rec(v); const fid = str(r?.filament_id)
    if (r && fid) { const arr = variantsByFilament.get(fid) ?? []; arr.push(r); variantsByFilament.set(fid, arr) }
  }
  const sizesByVariant = new Map<string, Rec[]>()
  for (const s of Array.isArray(root.sizes) ? root.sizes : []) {
    const r = rec(s); const vid = str(r?.variant_id)
    if (r && vid) { const arr = sizesByVariant.get(vid) ?? []; arr.push(r); sizesByVariant.set(vid, arr) }
  }

  const source = PROVIDERS.ofd.name
  const out = new Map<string, CatalogBrand>()
  for (const fValue of root.filaments) {
    const filament = rec(fValue)
    if (!filament) continue
    const material = materialsById.get(filament.material_id) ?? {}
    const brand = brandsById.get(filament.brand_id) ?? brandsById.get(material.brand_id)
    if (!brand) continue
    const type = (str(filament.material) ?? str(material.material) ?? 'OTHER').toUpperCase()
    const productName = str(filament.name) ?? type
    const slicer = slicerTemps(filament.slicer_settings)
    const matSlicer = slicerTemps(material.default_slicer_settings)
    const nozzle = range(num(filament.min_print_temperature), num(filament.max_print_temperature), slicer.nozzle ?? matSlicer.nozzle)
    const bed = range(num(filament.min_bed_temperature), num(filament.max_bed_temperature), slicer.bed ?? matSlicer.bed)
    const { temp, tempSource } = buildTemp(type, nozzle, bed, filament.enclosure === true)
    const dry = num(filament.dry_temperature)
    if (dry) temp.drying = `${dry}°C`

    const slug = str(brand.slug)
    const url = slug ? `${base}/json/brands/${encodeURIComponent(slug)}.json` : str(brand.website)
    const weights: number[] = []
    const colors: CatalogColor[] = []
    for (const variant of variantsByFilament.get(filament.id) ?? []) {
      const hexes = (Array.isArray(variant.color_hexes) ? variant.color_hexes : []).map(normalizeHex).filter((h: string | undefined): h is string => Boolean(h))
      const hex = normalizeHex(variant.color_hex) ?? hexes[0]
      if (!hex) continue
      const sizes = sizesByVariant.get(variant.id) ?? []
      for (const s of sizes) { const w = num(s.filament_weight); if (w) weights.push(w) }
      const sku = sizes.map((s) => str(s.article_number) ?? str(s.gtin) ?? str(s.ean)).find(Boolean)
      const diameters = uniqNums(sizes.map((s) => num(s.diameter)))
      colors.push({
        name: str(variant.name) ?? hex,
        hex,
        ...(hexes.length > 1 ? { hexes } : {}),
        ...(sku ? { code: sku } : {}),
        ...(diameters.length ? { diameters } : {}),
        ...(url ? { url } : {}),
        source,
        sources: [source]
      })
    }
    if (!colors.length) continue
    const entry: CatalogMaterial = {
      material: productName, type, temp, tempSource, tempFrom: source,
      defaultNetWeight: mostCommon(weights) ?? 1000, colors, sources: [source]
    }
    const brandKey = keyOf(brand.name)
    let target = out.get(brandKey)
    if (!target) {
      target = { id: 'ofd:' + (slug ?? brandKey), brand: brand.name.trim(), region: 'Global', website: str(brand.website), materials: [], sources: [source] }
      out.set(brandKey, target)
    }
    mergeMaterialInto(target, entry, source)
  }
  return [...out.values()].sort((a, b) => a.brand.localeCompare(b.brand))
}

// ───────────────────────── SpoolmanDB ─────────────────────────

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1)

/** Convierte filaments.json de SpoolmanDB (lista plana) en marcas del catálogo. */
export function normalizeSpoolman(payload: unknown): CatalogBrand[] {
  if (!Array.isArray(payload)) {
    const found = rec(payload) ? Object.keys(payload as Rec).slice(0, 12).join(', ') : typeof payload
    throw new CatalogStructureError(`SpoolmanDB respondió con una estructura no reconocida (se esperaba una lista de filamentos; recibido: ${found}).`)
  }
  const source = PROVIDERS.spoolmandb.name
  const homepage = PROVIDERS.spoolmandb.homepage
  type Group = { brand: string; type: string; name: string; weights: number[]; nozzle?: [number, number]; bed?: [number, number]; colors: Map<string, CatalogColor> }
  const groups = new Map<string, Group>()
  let recognised = 0
  for (const value of payload) {
    const item = rec(value)
    const brand = str(item?.manufacturer)
    const material = str(item?.material)
    const colorName = str(item?.name)
    if (!item || !brand || !material || !colorName) continue
    const hexes = (Array.isArray(item.color_hexes) ? item.color_hexes : []).map(normalizeHex).filter((h: string | undefined): h is string => Boolean(h))
    const hex = normalizeHex(item.color_hex) ?? hexes[0]
    if (!hex) continue
    recognised++
    const type = material.toUpperCase()
    // Gama = material + acabado/efecto (p. ej. "PLA Matte", "PLA Silk", "PETG Translucent").
    const qualifiers = [item.finish, item.pattern].map(str).filter(Boolean).map((q) => cap(q!))
    if (item.translucent === true) qualifiers.push('Translucent')
    if (item.glow === true) qualifiers.push('Glow')
    const name = [type, ...qualifiers].join(' ')
    const gKey = keyOf(brand) + '|' + keyOf(type) + '|' + keyOf(name)
    let g = groups.get(gKey)
    if (!g) { g = { brand, type, name, weights: [], colors: new Map() }; groups.set(gKey, g) }
    const w = num(item.weight); if (w) g.weights.push(w)
    const er = Array.isArray(item.extruder_temp_range) ? item.extruder_temp_range.map(num) : []
    const br = Array.isArray(item.bed_temp_range) ? item.bed_temp_range.map(num) : []
    g.nozzle ??= range(er[0], er[1], num(item.extruder_temp))
    g.bed ??= range(br[0], br[1], num(item.bed_temp))
    const cKey = keyOf(colorName) + '|' + hex
    const existing = g.colors.get(cKey)
    const diameter = num(item.diameter)
    if (existing) {
      // Mismo color en otro peso/diámetro: se fusiona, no es otra variante.
      if (diameter) existing.diameters = uniqNums([...(existing.diameters ?? []), diameter])
      continue
    }
    g.colors.set(cKey, {
      name: colorName, hex,
      ...(hexes.length > 1 ? { hexes } : {}),
      ...(diameter ? { diameters: [diameter] } : {}),
      url: homepage, source, sources: [source]
    })
  }
  if (payload.length && !recognised) {
    throw new CatalogStructureError('SpoolmanDB respondió, pero ningún registro tiene fabricante, material, nombre y color reconocibles.')
  }
  const out = new Map<string, CatalogBrand>()
  for (const g of groups.values()) {
    const { temp, tempSource } = buildTemp(g.type, g.nozzle, g.bed)
    const brandKey = keyOf(g.brand)
    let target = out.get(brandKey)
    if (!target) {
      target = { id: 'spoolmandb:' + brandKey, brand: g.brand, region: 'Global', materials: [], sources: [source] }
      out.set(brandKey, target)
    }
    mergeMaterialInto(target, {
      material: g.name, type: g.type, temp, tempSource, tempFrom: source,
      defaultNetWeight: mostCommon(g.weights) ?? 1000, colors: [...g.colors.values()], sources: [source]
    }, source)
  }
  return [...out.values()].sort((a, b) => a.brand.localeCompare(b.brand))
}

// ───────────────────────── unificación ─────────────────────────

function addUnique<T>(list: T[] | undefined, value: T): T[] {
  const arr = list ? [...list] : []
  if (!arr.includes(value)) arr.push(value)
  return arr
}
const colorKey = (c: CatalogColor): string => keyOf(c.name)
const words = (s: string): string[] => s.toLowerCase().split(/[^a-z0-9+]+/).filter(Boolean)
/** Nombre de color sin las palabras iniciales que repiten la gama ("Matte Almond Yellow" en "PLA Matte" → "almondyellow"). */
function bareColorKey(name: string, drop: Set<string>): string {
  const w = words(name)
  while (w.length > 1 && drop.has(w[0])) w.shift()
  return keyOf(w.join(' '))
}
/** Calificativos que distinguen una gama de otra del mismo material (Silk, Glow, Sparkle…). */
const QUALIFIERS = new Set(['silk', 'matte', 'glow', 'sparkle', 'galaxy', 'marble', 'translucent', 'transparent', 'metallic', 'rainbow', 'dual', 'tri', 'wood', 'cf', 'gf', 'carbon', 'glitter', 'pearl', 'satin', 'neon', 'fluorescent'])

/** Fusiona un color en una lista: mismo nombre = mismo color; nunca se pisan datos ya presentes. Devuelve true si era un duplicado. */
function mergeColorInto(colors: CatalogColor[], incoming: CatalogColor, source: string, drop: Set<string> = new Set()): boolean {
  // Entre fuentes distintas se ignoran las palabras que solo repiten el nombre de la gama.
  const same = colors.find((c) => colorKey(c) === colorKey(incoming)) ??
    (drop.size ? colors.find((c) => !c.sources?.includes(source) && bareColorKey(c.name, drop) === bareColorKey(incoming.name, drop)) : undefined)
  if (!same) { colors.push({ ...incoming }); return false }
  if (same.sources?.includes(source) && same.hex !== incoming.hex) {
    // Dentro de la misma fuente, mismo nombre con distinto HEX = variantes distintas.
    colors.push({ ...incoming }); return false
  }
  same.sources = [...new Set([...(same.sources ?? (same.source ? [same.source] : [])), ...(incoming.sources ?? [source])])]
  if (same.hex !== incoming.hex && !same.altHexes?.some((a) => a.hex === incoming.hex)) {
    same.altHexes = [...(same.altHexes ?? []), { source, hex: incoming.hex }]
  }
  // Solo se rellenan huecos: los datos válidos de la primera fuente se conservan.
  if (!same.code && incoming.code) same.code = incoming.code
  if (!same.hexes && incoming.hexes) same.hexes = incoming.hexes
  if (!same.url && incoming.url) same.url = incoming.url
  if (incoming.diameters?.length) same.diameters = uniqNums([...(same.diameters ?? []), ...incoming.diameters])
  return true
}

function findMatchingMaterial(brand: CatalogBrand, incoming: CatalogMaterial): CatalogMaterial | undefined {
  const exact = brand.materials.find((m) => keyOf(m.type) === keyOf(incoming.type) && keyOf(m.material) === keyOf(incoming.material))
  if (exact) return exact
  // Las fuentes nombran las gamas de forma distinta ("PLA" frente a "PLA Basic").
  // Se considera la misma gama si comparten tipo y al menos la mitad de los colores
  // (y mínimo 3) coinciden por nombre y HEX.
  const incomingKeys = new Set(incoming.colors.map((c) => colorKey(c) + c.hex))
  let best: CatalogMaterial | undefined
  let bestOverlap = 0
  const incomingSources = incoming.sources ?? []
  for (const m of brand.materials) {
    if (keyOf(m.type) !== keyOf(incoming.type)) continue
    // Solo entre fuentes distintas: dentro de una misma fuente, nombres distintos son gamas distintas.
    if (incomingSources.some((s) => m.sources?.includes(s))) continue
    // Una gama con calificativo (Silk, Glow, Matte…) solo se une a otra con el mismo calificativo.
    const targetWords = new Set(words(m.material))
    const incomingWords = new Set(words(incoming.material))
    if ([...incomingWords].some((w) => QUALIFIERS.has(w) && !targetWords.has(w))) continue
    if ([...targetWords].some((w) => QUALIFIERS.has(w) && !incomingWords.has(w))) continue
    const overlap = m.colors.filter((c) => incomingKeys.has(colorKey(c) + c.hex)).length
    if (overlap > bestOverlap) { best = m; bestOverlap = overlap }
  }
  const needed = Math.max(3, Math.ceil(Math.min(incomingKeys.size, best?.colors.length ?? 0) / 2))
  return best && bestOverlap >= needed ? best : undefined
}

/** Fusiona una gama en una marca. Devuelve cuántos colores eran duplicados. */
function mergeMaterialInto(brand: CatalogBrand, incoming: CatalogMaterial, source: string): number {
  const target = findMatchingMaterial(brand, incoming)
  if (!target) {
    brand.materials.push({ ...incoming, temp: { ...incoming.temp }, colors: incoming.colors.map((c) => ({ ...c })) })
    return 0
  }
  target.sources = [...new Set([...(target.sources ?? []), ...(incoming.sources ?? [source])])]
  // Temperaturas: se mantienen las de la primera fuente salvo que fueran genéricas.
  if (target.tempSource !== 'database' && incoming.tempSource === 'database') {
    target.temp = { ...incoming.temp }; target.tempSource = 'database'; target.tempFrom = incoming.tempFrom
  }
  const drop = new Set([...words(target.material), ...words(incoming.material)])
  let duplicates = 0
  for (const c of incoming.colors) if (mergeColorInto(target.colors, c, source, drop)) duplicates++
  return duplicates
}

/** Clave de marca: "eSUN 3D" y "eSun" son la misma marca. */
function brandKey(name: string): string {
  const k = keyOf(name)
  return k.length > 4 && k.endsWith('3d') ? k.slice(0, -2) : k
}

/** Une los catálogos de varios proveedores en uno solo (el orden marca la prioridad). */
export function mergeCatalogs(lists: { source: string; brands: CatalogBrand[] }[]): { brands: CatalogBrand[]; duplicateColors: number } {
  const out = new Map<string, CatalogBrand>()
  let duplicateColors = 0
  for (const { source, brands } of lists) {
    for (const b of brands) {
      const key = brandKey(b.brand)
      let target = out.get(key)
      if (!target) {
        target = { ...b, id: 'nuum:' + key, materials: [], sources: [source] }
        out.set(key, target)
      } else {
        target.sources = addUnique(target.sources, source)
        if (!target.website && b.website) target.website = b.website
      }
      for (const m of b.materials) duplicateColors += mergeMaterialInto(target, m, source)
    }
  }
  return { brands: [...out.values()].sort((a, b) => a.brand.localeCompare(b.brand)), duplicateColors }
}

export function countCatalog(brands: CatalogBrand[]): { brands: number; filaments: number; colors: number } {
  let filaments = 0
  let colors = 0
  for (const b of brands) { filaments += b.materials.length; for (const m of b.materials) colors += m.colors.length }
  return { brands: brands.length, filaments, colors }
}

// ───────────────────────── sincronización ─────────────────────────

export interface CatalogStorage {
  read(): string | null
  write(text: string): void
}

interface ProviderCache {
  brands: CatalogBrand[]
  version?: string
  etag?: string
  parser?: number
  status: CatalogProviderStatus
}
interface CacheFileV2 {
  schema: 2
  providers: Partial<Record<CatalogProviderId, ProviderCache>>
}

export interface CatalogServiceOptions {
  fetch: typeof fetch
  storage: CatalogStorage
  /** Caché antigua (solo Open Filament Database) para migrarla la primera vez. */
  legacyStorage?: CatalogStorage
  endpoints?: Partial<Endpoints>
  now?: () => Date
  log?: (...args: unknown[]) => void
  timeoutMs?: { small: number; large: number }
}

function errorText(error: unknown): string {
  if (error instanceof CatalogStructureError) return error.message
  const e = error as { name?: string; message?: string; cause?: { code?: string; message?: string } }
  if (e?.name === 'TimeoutError' || e?.name === 'AbortError') return 'Tiempo de espera agotado: la fuente no respondió a tiempo.'
  const code = e?.cause?.code
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'Sin conexión: no se pudo resolver el servidor (¿hay Internet?).'
  if (code === 'ECONNREFUSED' || code === 'ECONNRESET') return 'La conexión con el servidor se rechazó o se cortó.'
  if (e?.message === 'fetch failed' || e?.message === 'Failed to fetch') return 'Sin conexión con el servidor de la fuente.'
  if (e?.message?.startsWith('Unexpected token') || e?.name === 'SyntaxError') return 'La fuente respondió con datos que no son JSON válido.'
  return e?.message ?? String(error)
}

export function createCatalogService(options: CatalogServiceOptions) {
  const endpoints: Endpoints = { ...DEFAULT_ENDPOINTS, ...(options.endpoints ?? {}) }
  const now = options.now ?? (() => new Date())
  const log = options.log ?? (() => undefined)
  const timeouts = options.timeoutMs ?? { small: 30000, large: 180000 }
  let cache: CacheFileV2 | null = null
  let merged: { brands: CatalogBrand[]; duplicateColors: number } | null = null
  let syncing: Promise<CatalogSyncStatus> | null = null

  function emptyStatus(id: CatalogProviderId): CatalogProviderStatus {
    return { ...PROVIDERS[id], state: 'never', brandCount: 0, filamentCount: 0, colorCount: 0 }
  }

  function load(): CacheFileV2 {
    if (cache) return cache
    cache = { schema: 2, providers: {} }
    try {
      const text = options.storage.read()
      const parsed = text ? JSON.parse(text) : null
      if (parsed?.schema === 2 && rec(parsed.providers)) cache = parsed as CacheFileV2
    } catch (error) { log('[catálogo] No se pudo leer la caché:', error) }
    if (!cache.providers.ofd && options.legacyStorage) {
      // Migración desde la caché antigua (solo OFD): se conservan sus datos.
      try {
        const text = options.legacyStorage.read()
        const old = text ? JSON.parse(text) : null
        if (old && Array.isArray(old.brands) && old.brands.length) {
          const counts = countCatalog(old.brands)
          cache.providers.ofd = {
            brands: old.brands, parser: 1,
            status: { ...emptyStatus('ofd'), state: 'unchanged', syncedAt: old.syncedAt, usingCache: true, brandCount: counts.brands, filamentCount: counts.filaments, colorCount: counts.colors }
          }
        }
      } catch (error) { log('[catálogo] No se pudo migrar la caché antigua:', error) }
    }
    return cache
  }

  function getMerged(): { brands: CatalogBrand[]; duplicateColors: number } {
    if (merged) return merged
    const c = load()
    merged = mergeCatalogs(PROVIDER_ORDER.filter((id) => c.providers[id]?.brands.length).map((id) => ({ source: PROVIDERS[id].name, brands: c.providers[id]!.brands })))
    return merged
  }

  async function fetchJson(url: string, timeout: number, headers: Record<string, string> = {}): Promise<{ status: number; data: any; headers: Headers }> {
    const response = await options.fetch(url, { signal: AbortSignal.timeout(timeout), headers: { Accept: 'application/json', ...headers } })
    if (response.status === 304) return { status: 304, data: null, headers: response.headers }
    if (!response.ok) throw new Error(`HTTP ${response.status} al consultar ${url}`)
    return { status: response.status, data: await response.json(), headers: response.headers }
  }

  async function syncOfd(prev: ProviderCache | undefined, force: boolean): Promise<ProviderCache> {
    const base = endpoints.ofdBase.replace(/\/$/, '')
    let version: string | undefined
    try {
      const index = await fetchJson(`${base}/api/v1/index.json`, timeouts.small)
      version = str(index.data?.version) ?? str(index.data?.generated_at)
    } catch (error) { log('[catálogo] OFD: no se pudo leer la versión:', error) }
    const upToDate = Boolean(version && prev?.version === version && prev.parser === PARSER_VERSION && prev.brands.length)
    if (upToDate && !force) return { ...prev!, status: { ...prev!.status, state: 'unchanged', checkedAt: now().toISOString(), error: undefined, usingCache: false } }

    let brands: CatalogBrand[] = []
    let bulkError: unknown
    try {
      const all = await fetchJson(`${base}/json/all.json`, timeouts.large)
      brands = normalizeOfd(all.data, base)
      version ??= str(all.data?.version)
    } catch (error) {
      bulkError = error
      log('[catálogo] OFD: falló all.json, se usa la descarga por marcas:', error)
    }
    let skipped = 0
    if (!brands.length) {
      const index = await fetchJson(`${base}/api/v1/brands/index.json`, timeouts.small)
      const entries = (Array.isArray(index.data?.brands) ? index.data.brands : []).map(rec).filter((b: Rec | null): b is Rec => Boolean(b && str(b.slug)))
      if (!entries.length) throw bulkError ?? new CatalogStructureError('Open Filament Database: el índice de marcas está vacío o tiene una estructura no reconocida.')
      version ??= str(index.data?.version)
      const lists: CatalogBrand[][] = []
      for (let i = 0; i < entries.length; i += 8) {
        const loaded = await Promise.all(entries.slice(i, i + 8).map(async (entry: Rec) => {
          try { return normalizeOfd((await fetchJson(`${base}/json/brands/${encodeURIComponent(entry.slug)}.json`, timeouts.small)).data, base) }
          catch (error) { skipped++; log('[catálogo] OFD: marca omitida', entry.slug, error); return [] }
        }))
        lists.push(...loaded)
      }
      brands = mergeCatalogs([{ source: PROVIDERS.ofd.name, brands: lists.flat() }]).brands.map((b) => ({ ...b, id: b.id.replace(/^nuum:/, 'ofd:') }))
      if (!brands.length) throw bulkError ?? new Error('Open Filament Database: no se pudo descargar ninguna marca.')
    }
    const counts = countCatalog(brands)
    const at = now().toISOString()
    return {
      brands, version, parser: PARSER_VERSION,
      status: {
        ...emptyStatus('ofd'),
        state: upToDate ? 'unchanged' : 'updated',
        syncedAt: at, checkedAt: at, version,
        brandCount: counts.brands, filamentCount: counts.filaments, colorCount: counts.colors,
        ...(skipped ? { error: `${skipped} marcas no se pudieron descargar y se omitieron.` } : {})
      }
    }
  }

  async function syncSpoolman(prev: ProviderCache | undefined, force: boolean): Promise<ProviderCache> {
    const canReuse = Boolean(prev?.brands.length && prev.parser === PARSER_VERSION)
    const headers: Record<string, string> = !force && canReuse && prev?.etag ? { 'If-None-Match': prev.etag } : {}
    const res = await fetchJson(endpoints.spoolmanFilaments, timeouts.large, headers)
    const at = now().toISOString()
    if (res.status === 304 && canReuse) return { ...prev!, status: { ...prev!.status, state: 'unchanged', checkedAt: at, error: undefined, usingCache: false } }
    const brands = normalizeSpoolman(res.data)
    if (!brands.length) throw new CatalogStructureError('SpoolmanDB respondió con una lista vacía.')
    const version = res.headers.get('last-modified') ?? undefined
    const etag = res.headers.get('etag') ?? undefined
    const unchanged = canReuse && Boolean(version && version === prev?.version)
    const counts = countCatalog(brands)
    return {
      brands, version, etag, parser: PARSER_VERSION,
      status: { ...emptyStatus('spoolmandb'), state: unchanged ? 'unchanged' : 'updated', syncedAt: at, checkedAt: at, version, brandCount: counts.brands, filamentCount: counts.filaments, colorCount: counts.colors }
    }
  }

  function providerStatuses(): CatalogProviderStatus[] {
    const c = load()
    return PROVIDER_ORDER.map((id) => c.providers[id]?.status ?? emptyStatus(id))
  }

  function summary(): CatalogSyncStatus {
    const { brands, duplicateColors } = getMerged()
    const counts = countCatalog(brands)
    const providers = providerStatuses()
    const ok = providers.filter((p) => p.state === 'updated' || p.state === 'unchanged')
    const failed = providers.filter((p) => p.state === 'error')
    const syncedAt = providers.map((p) => p.syncedAt).filter(Boolean).sort().pop()
    let state: CatalogSyncStatus['state']
    if (!counts.brands) state = 'empty'
    else if (failed.length && ok.length) state = 'partial'
    else if (failed.length) state = 'offline'
    else if (providers.some((p) => p.state === 'updated')) state = 'updated'
    else state = 'cached'
    const parts = providers.map((p) => {
      if (p.state === 'updated') return `${p.name}: actualizado`
      if (p.state === 'unchanged') return `${p.name}: sin cambios`
      if (p.state === 'error') return `${p.name}: error${p.usingCache ? ' (se usa la copia guardada)' : ''}`
      return `${p.name}: sin sincronizar`
    })
    return {
      source: providers.map((p) => p.name).join(' + '),
      version: providers.map((p) => p.version).filter(Boolean).join(' · ') || undefined,
      syncedAt,
      brandCount: counts.brands,
      materialCount: counts.filaments,
      colorCount: counts.colors,
      state,
      message: parts.join(' · '),
      providers,
      duplicateColors
    }
  }

  async function sync(force = false): Promise<CatalogSyncStatus> {
    if (syncing) return syncing
    syncing = (async () => {
      const c = load()
      const runners: Record<CatalogProviderId, (p: ProviderCache | undefined, f: boolean) => Promise<ProviderCache>> = { ofd: syncOfd, spoolmandb: syncSpoolman }
      const results = await Promise.allSettled(PROVIDER_ORDER.map((id) => runners[id](c.providers[id], force)))
      PROVIDER_ORDER.forEach((id, i) => {
        const result = results[i]
        const prev = c.providers[id]
        if (result.status === 'fulfilled') {
          // Una respuesta con muchos menos datos que la copia guardada se considera incompleta.
          const before = prev?.brands.length ? countCatalog(prev.brands).colors : 0
          const after = result.value.status.colorCount
          if (!before || after >= before * MIN_KEEP_RATIO) { c.providers[id] = result.value; return }
          const message = `${PROVIDERS[id].name} devolvió datos incompletos (${after} colores frente a ${before} guardados); se conserva la copia anterior.`
          log(`[catálogo] ${message}`)
          c.providers[id] = { ...prev!, status: { ...prev!.status, state: 'error', checkedAt: now().toISOString(), error: message, usingCache: true } }
          return
        }
        const message = errorText(result.reason)
        log(`[catálogo] ${PROVIDERS[id].name}: ${message}`, result.reason)
        // Una fuente caída no borra sus datos anteriores ni afecta a la otra.
        c.providers[id] = {
          brands: prev?.brands ?? [], version: prev?.version, etag: prev?.etag, parser: prev?.parser,
          status: { ...(prev?.status ?? emptyStatus(id)), state: 'error', checkedAt: now().toISOString(), error: message, usingCache: Boolean(prev?.brands.length) }
        }
      })
      merged = null
      try { options.storage.write(JSON.stringify(c)) } catch (error) { log('[catálogo] No se pudo guardar la caché:', error) }
      return summary()
    })()
    try { return await syncing } finally { syncing = null }
  }

  return {
    getBrands: (): CatalogBrand[] => getMerged().brands,
    getStatus: (): CatalogSyncStatus => summary(),
    sync
  }
}
