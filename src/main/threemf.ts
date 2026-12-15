// Lee un proyecto de Bambu Studio (.3mf / .gcode.3mf) o un .gcode y devuelve cuánto filamento pide.
// - Laminado: gramos exactos de Metadata/slice_info.config (o de la cabecera del G-code).
// - Sin laminar: estimación a partir de la malla (volumen, superficie, paredes y relleno del proyecto).
import { existsSync, readFileSync, statSync } from 'fs'
import { inflateRawSync } from 'zlib'
import { basename, join } from 'path'
import { findStudioPath } from './studio'
import { parseGcodeHeader, parseSliceInfo, type JobFilament, type JobPlate, type PrintJob } from '../shared/print-job'
import { normalizeHex } from '../shared/filament-match'

// --- ZIP mínimo (un 3MF es un ZIP) -------------------------------------------------------

type ZipEntries = Map<string, () => Buffer>

export function readZip(buf: Buffer): ZipEntries {
  let eocd = -1
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw new Error('No es un archivo 3MF válido (ZIP sin directorio).')
  const count = buf.readUInt16LE(eocd + 10)
  let p = buf.readUInt32LE(eocd + 16)
  const out: ZipEntries = new Map()
  for (let n = 0; n < count && buf.readUInt32LE(p) === 0x02014b50; n++) {
    const method = buf.readUInt16LE(p + 10)
    const compSize = buf.readUInt32LE(p + 20)
    const nameLen = buf.readUInt16LE(p + 28)
    const extraLen = buf.readUInt16LE(p + 30)
    const commentLen = buf.readUInt16LE(p + 32)
    const local = buf.readUInt32LE(p + 42)
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen)
    out.set(name.replace(/^\//, ''), () => {
      const lNameLen = buf.readUInt16LE(local + 26)
      const lExtraLen = buf.readUInt16LE(local + 28)
      const start = local + 30 + lNameLen + lExtraLen
      const data = buf.subarray(start, start + compSize)
      if (method === 0) return Buffer.from(data)
      if (method === 8) return inflateRawSync(data)
      throw new Error(`Compresión ${method} no soportada`)
    })
    p += 46 + nameLen + extraLen + commentLen
  }
  return out
}

const text = (zip: ZipEntries, name: string): string | undefined => {
  const get = zip.get(name) ?? [...zip.entries()].find(([k]) => k.toLowerCase() === name.toLowerCase())?.[1]
  return get ? get().toString('utf8') : undefined
}

// --- Estimación sin laminar --------------------------------------------------------------

type Mat = number[] // 3x4 en orden 3MF: m00 m01 m02 m10 m11 m12 m20 m21 m22 m30 m31 m32
const IDENTITY: Mat = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]
const parseMat = (v?: string): Mat => {
  const n = (v ?? '').trim().split(/\s+/).map(Number)
  return n.length === 12 && n.every(Number.isFinite) ? n : IDENTITY
}
const mul = (a: Mat, b: Mat): Mat => {
  // Aplica primero a y luego b (convenio de 3MF: vector fila × matriz).
  const r: Mat = new Array(12).fill(0)
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 3; j++) {
      r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j] + (i === 3 ? b[9 + j] : 0)
    }
  }
  return r
}
const attr = (tag: string, name: string): string | undefined => tag.match(new RegExp(`\\b${name}="([^"]*)"`))?.[1]

/** Volumen (mm³) y superficie (mm²) de las mallas de un archivo .model, por id de objeto. */
function meshStats(xml: string, transform: (id: string) => Mat | undefined): Map<string, { volume: number; area: number }> {
  const out = new Map<string, { volume: number; area: number }>()
  const objRe = /<object\b([^>]*)>([\s\S]*?)<\/object>/g
  let m: RegExpExecArray | null
  while ((m = objRe.exec(xml))) {
    const id = attr(m[1], 'id') ?? ''
    const body = m[2]
    if (!body.includes('<mesh')) continue
    const M = transform(id) ?? IDENTITY
    const vs: number[] = []
    const vRe = /<vertex\s+x="([^"]+)"\s+y="([^"]+)"\s+z="([^"]+)"/g
    let v: RegExpExecArray | null
    while ((v = vRe.exec(body))) {
      const x = +v[1], y = +v[2], z = +v[3]
      vs.push(x * M[0] + y * M[3] + z * M[6] + M[9], x * M[1] + y * M[4] + z * M[7] + M[10], x * M[2] + y * M[5] + z * M[8] + M[11])
    }
    let volume = 0
    let area = 0
    const tRe = /<triangle\s+v1="(\d+)"\s+v2="(\d+)"\s+v3="(\d+)"/g
    let t: RegExpExecArray | null
    while ((t = tRe.exec(body))) {
      const a = +t[1] * 3, b = +t[2] * 3, c = +t[3] * 3
      const ax = vs[a], ay = vs[a + 1], az = vs[a + 2]
      const bx = vs[b], by = vs[b + 1], bz = vs[b + 2]
      const cx = vs[c], cy = vs[c + 1], cz = vs[c + 2]
      volume += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6
      const ux = bx - ax, uy = by - ay, uz = bz - az, wx = cx - ax, wy = cy - ay, wz = cz - az
      area += Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) / 2
    }
    out.set(id, { volume: Math.abs(volume), area })
  }
  return out
}

const pct = (v: unknown, dflt: number): number => {
  const s = Array.isArray(v) ? v[0] : v
  const n = parseFloat(String(s ?? ''))
  return Number.isFinite(n) ? n / 100 : dflt
}
const first = (v: unknown, dflt: number): number => {
  const n = parseFloat(String(Array.isArray(v) ? v[0] : (v ?? '')))
  return Number.isFinite(n) ? n : dflt
}

/**
 * Gramos aproximados de un proyecto sin laminar: por cada pieza, paredes macizas
 * (superficie × grosor de pared) más el interior al % de relleno. No cuenta soportes ni purga.
 */
function estimateProject(zip: ZipEntries): JobPlate[] {
  const root = text(zip, '3D/3dmodel.model')
  if (!root) return []
  let settings: Record<string, unknown> = {}
  try { settings = JSON.parse(text(zip, 'Metadata/project_settings.config') ?? '{}') } catch { settings = {} }
  const colours = (settings.filament_colour as string[] | undefined) ?? []
  const types = (settings.filament_type as string[] | undefined) ?? []
  const densities = ((settings.filament_density as string[] | undefined) ?? []).map(Number)
  const layerH = first(settings.layer_height, 0.2)
  const lineW = first(settings.outer_wall_line_width ?? settings.line_width, 0.42)

  // Ajustes por objeto / pieza (extrusor, paredes, relleno) y qué objetos hay en cada placa.
  const ms = text(zip, 'Metadata/model_settings.config') ?? ''
  const objCfg = new Map<string, { extruder: number; walls?: number; infill?: number; parts: Map<string, { subtype: string; extruder?: number }> }>()
  for (const ob of ms.match(/<object\b[^>]*>[\s\S]*?<\/object>/g) ?? []) {
    const id = attr(ob.slice(0, ob.indexOf('>') + 1), 'id') ?? ''
    const head = ob.split('<part')[0]
    const meta = (src: string, key: string): string | undefined => src.match(new RegExp(`key="${key}"\\s+value="([^"]*)"`))?.[1]
    const parts = new Map<string, { subtype: string; extruder?: number }>()
    for (const p of ob.match(/<part\b[^>]*>[\s\S]*?<\/part>/g) ?? []) {
      const ptag = p.slice(0, p.indexOf('>') + 1)
      const ext = meta(p, 'extruder')
      parts.set(attr(ptag, 'id') ?? '', { subtype: attr(ptag, 'subtype') ?? 'normal_part', extruder: ext ? Number(ext) : undefined })
    }
    const walls = meta(head, 'wall_loops')
    const infill = meta(head, 'sparse_infill_density')
    objCfg.set(id, { extruder: Number(meta(head, 'extruder') ?? 1) || 1, walls: walls ? Number(walls) : undefined, infill: infill ? pct(infill, 0.15) : undefined, parts })
  }
  const plateOf = new Map<string, number>()
  for (const pl of ms.match(/<plate>[\s\S]*?<\/plate>/g) ?? []) {
    const idx = Number(pl.match(/key="plater_id"\s+value="(\d+)"/)?.[1] ?? 1)
    for (const oid of pl.matchAll(/<model_instance>[\s\S]*?key="object_id"\s+value="(\d+)"/g)) plateOf.set(oid[1], idx)
  }

  // Objetos del modelo raíz: piezas (components) con su archivo y transformación, colocados por <build>.
  const buildT = new Map<string, Mat>()
  for (const it of root.match(/<item\b[^>]*>/g) ?? []) buildT.set(attr(it, 'objectid') ?? '', parseMat(attr(it, 'transform')))
  type Piece = { object: string; part: string; path: string; T: Mat }
  const pieces: Piece[] = []
  const localMeshes: { object: string; T: Mat }[] = []
  for (const ob of root.match(/<object\b[^>]*>[\s\S]*?<\/object>/g) ?? []) {
    const id = attr(ob, 'id') ?? ''
    const T = buildT.get(id)
    if (!T) continue
    for (const c of ob.match(/<component\b[^>]*>/g) ?? []) {
      const path = (attr(c, 'p:path') ?? attr(c, 'path') ?? '/3D/3dmodel.model').replace(/^\//, '')
      pieces.push({ object: id, part: attr(c, 'objectid') ?? '', path, T: mul(parseMat(attr(c, 'transform')), T) })
    }
    if (ob.includes('<mesh')) localMeshes.push({ object: id, T })
  }

  const byPlate = new Map<number, Map<number, number>>()
  const add = (object: string, extruder: number, volume: number, area: number): void => {
    const cfg = objCfg.get(object)
    const walls = cfg?.walls ?? first(settings.wall_loops, 2)
    const infill = cfg?.infill ?? pct(settings.sparse_infill_density, 0.15)
    const tb = (first(settings.top_shell_layers, 4) + first(settings.bottom_shell_layers, 4)) / 2
    // Grosor medio de la cáscara: paredes laterales y capas superiores/inferiores.
    const shell = (walls * lineW + tb * layerH) / 2
    const solid = Math.min(volume, area * shell)
    const mm3 = solid + (volume - solid) * infill
    const density = densities[extruder - 1] || densities[0] || 1.24
    const plate = plateOf.get(object) ?? 1
    const m = byPlate.get(plate) ?? new Map<number, number>()
    m.set(extruder, (m.get(extruder) ?? 0) + (mm3 / 1000) * density)
    byPlate.set(plate, m)
  }

  const files = new Map<string, Piece[]>()
  for (const p of pieces) files.set(p.path, [...(files.get(p.path) ?? []), p])
  for (const [path, list] of files) {
    const xml = text(zip, path)
    if (!xml) continue
    // Una misma malla puede aparecer en varias piezas: se calcula una vez por pieza.
    for (const p of list) {
      const cfg = objCfg.get(p.object)
      const part = cfg?.parts.get(p.part)
      if (part && part.subtype !== 'normal_part') continue
      const stats = meshStats(xml, (id) => (id === p.part ? p.T : undefined)).get(p.part)
      if (stats) add(p.object, part?.extruder ?? cfg?.extruder ?? 1, stats.volume, stats.area)
    }
  }
  for (const lm of localMeshes) {
    const stats = meshStats(root, (id) => (id === lm.object ? lm.T : undefined)).get(lm.object)
    if (stats) add(lm.object, objCfg.get(lm.object)?.extruder ?? 1, stats.volume, stats.area)
  }

  return [...byPlate.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([index, m]) => {
      const filaments: JobFilament[] = [...m.entries()].sort((a, b) => a[0] - b[0]).map(([ext, g]) => ({
        id: ext,
        type: types[ext - 1] ?? types[0],
        color: normalizeHex(colours[ext - 1] ?? colours[0]),
        grams: Math.round(g * 10) / 10
      }))
      return { index, grams: Math.round(filaments.reduce((a, f) => a + f.grams, 0) * 10) / 10, filaments }
    })
}

/** Lee un archivo de impresión y devuelve lo que pide cada placa. */
export function readPrintFile(file: string): PrintJob {
  const name = basename(file).replace(/(\.gcode)?\.3mf$|\.gcode$/i, '')
  if (/\.gcode$/i.test(file)) {
    // La cabecera con los gramos está al principio o al final según el laminador.
    const buf = readFileSync(file)
    const head = buf.subarray(0, 200_000).toString('utf8') + '\n' + buf.subarray(Math.max(0, buf.length - 200_000)).toString('utf8')
    const plate = parseGcodeHeader(head)
    if (!plate) throw new Error('El G-code no trae los gramos de filamento en la cabecera.')
    return { name, file, source: 'gcode', plates: [plate] }
  }
  const zip = readZip(readFileSync(file))
  const sliced = parseSliceInfo(text(zip, 'Metadata/slice_info.config') ?? '')
  if (sliced.length) return { name, file, source: 'sliced', plates: sliced }
  // Algunos .gcode.3mf solo traen el G-code de cada placa.
  const gplates: JobPlate[] = []
  for (const [entry, get] of zip) {
    const m = entry.match(/^Metadata\/plate_(\d+)\.gcode$/i)
    if (!m) continue
    const g = parseGcodeHeader(get().subarray(0, 200_000).toString('utf8'))
    if (g) gplates.push({ ...g, index: Number(m[1]) })
  }
  if (gplates.length) return { name, file, source: 'sliced', plates: gplates.sort((a, b) => a.index - b.index) }
  const est = estimateProject(zip)
  if (!est.length) throw new Error('No se encontraron piezas en el 3MF.')
  return { name, file, source: 'estimate', plates: est }
}

/** Proyectos recientes de Bambu Studio (para comprobarlos con un clic, sin buscar el archivo). */
export function recentStudioProjects(studioPath?: string): { file: string; name: string; modified: string }[] {
  const base = studioPath && existsSync(studioPath) ? studioPath : findStudioPath()
  if (!base) return []
  const conf = ['BambuStudio.conf', 'OrcaSlicer.conf'].map((f) => join(base, f)).find((f) => existsSync(f))
  if (!conf) return []
  let raw = ''
  try { raw = readFileSync(conf, 'utf-8') } catch { return [] }
  const seen = new Set<string>()
  const out: { file: string; name: string; modified: string }[] = []
  for (const m of raw.matchAll(/"((?:[A-Za-z]:|\/|\\\\)(?:[^"\\]|\\.)*?\.(?:gcode\.)?3mf)"/gi)) {
    const file = m[1].replace(/\\\\/g, '\\').replace(/\\\//g, '/')
    if (seen.has(file.toLowerCase())) continue
    seen.add(file.toLowerCase())
    try {
      if (!existsSync(file)) continue
      out.push({ file, name: basename(file).replace(/(\.gcode)?\.3mf$/i, ''), modified: statSync(file).mtime.toISOString() })
    } catch { /* ruta inaccesible */ }
  }
  return out.sort((a, b) => b.modified.localeCompare(a.modified)).slice(0, 8)
}
