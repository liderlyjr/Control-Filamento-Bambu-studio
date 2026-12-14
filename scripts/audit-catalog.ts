// Auditoría del catálogo multifuente con datos REALES de Open Filament Database y SpoolmanDB.
// Se ejecuta con `npm run audit:catalog` (necesita Internet). No modifica la caché de la app.
import { normalizeOfd, normalizeSpoolman, mergeCatalogs, countCatalog, keyOf, createCatalogService, DEFAULT_ENDPOINTS } from '../src/main/catalog-sync'

let RAW: any = null
const HEX6 = /^#?[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const dist = (a: string, b: string) => { const x = rgb(a), y = rgb(b); return Math.round(Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2])) }
const keys = (rows: any[]) => { const s: Record<string, number> = {}; for (const r of rows) for (const [k, v] of Object.entries(r ?? {})) if (v !== null && v !== undefined && v !== '') s[k] = (s[k] ?? 0) + 1; return s }

async function getJson(url: string) { const r = await fetch(url); if (!r.ok) throw new Error(url + ' ' + r.status); return { data: await r.json(), etag: r.headers.get('etag'), lm: r.headers.get('last-modified') } }

export async function audit(): Promise<any> {
  const t0 = performance.now()
  const base = DEFAULT_ENDPOINTS.ofdBase
  const [idx, all, sp] = await Promise.all([getJson(base + '/api/v1/index.json'), getJson(base + '/json/all.json'), getJson(DEFAULT_ENDPOINTS.spoolmanFilaments)])
  RAW = { all: all.data, sp: sp.data }
  const A = all.data, S = sp.data as any[]
  const R: any = { fetchedMs: Math.round(performance.now() - t0) }
  // 1. fuentes por separado (datos crudos)
  const ofdHexRaw = A.variants.map((v: any) => v.color_hex).filter((h: any) => h != null)
  R.ofdRaw = {
    version: idx.data.version, license: idx.data.license ?? idx.data.licence,
    tables: Object.fromEntries(['brands', 'materials', 'filaments', 'variants', 'sizes', 'stores', 'purchase_links'].map((k) => [k, Array.isArray(A[k]) ? A[k].length : null])),
    hexPresent: ofdHexRaw.length, hexInvalid: ofdHexRaw.filter((h: string) => !HEX6.test(h)).slice(0, 10), hexInvalidCount: ofdHexRaw.filter((h: string) => !HEX6.test(h)).length,
    variantsNoHex: A.variants.filter((v: any) => !v.color_hex && !(v.color_hexes?.length)).length,
    fields: { filaments: keys(A.filaments), variants: keys(A.variants), sizes: keys(A.sizes) },
    sample: (() => { const f = A.filaments.find((f: any) => /PLA Basic/i.test(f.name) && f.min_print_temperature); const v = A.variants.filter((v: any) => v.filament_id === f?.id).slice(0, 2); const s = A.sizes.filter((s: any) => v.some((x: any) => x.id === s.variant_id)).slice(0, 2); return { filament: f, variants: v, sizes: s, brand: A.brands.find((b: any) => b.id === f?.brand_id)?.name } })()
  }
  const spHex = S.map((e) => e.color_hex).filter((h) => h != null)
  R.spRaw = {
    etag: sp.etag, lastModified: sp.lm, entries: S.length, manufacturers: new Set(S.map((e) => e.manufacturer)).size,
    hexPresent: spHex.length, hexInvalidCount: spHex.filter((h) => !HEX6.test(h)).length, hexInvalid: spHex.filter((h) => !HEX6.test(h)).slice(0, 10),
    hex8: spHex.filter((h) => /^#?[0-9a-fA-F]{8}$/.test(h)).length,
    noHex: S.filter((e) => !e.color_hex && !(e.color_hexes?.length)).length,
    fields: keys(S), sample: S.filter((e) => e.manufacturer === 'Bambu Lab' && e.material === 'PLA').slice(0, 2)
  }
  // normalizados
  const ofd = normalizeOfd(A), spm = normalizeSpoolman(S)
  R.ofdNorm = countCatalog(ofd); R.spNorm = countCatalog(spm)
  const HEX = /^#[0-9A-F]{6}$/
  const badHex = (bs: any[]) => bs.flatMap((b) => b.materials.flatMap((m: any) => m.colors.filter((c: any) => !HEX.test(c.hex) || (c.hexes ?? []).some((h: string) => !HEX.test(h))))).length
  R.normBadHex = { ofd: badHex(ofd), sp: badHex(spm) }
  // 2. marcas exclusivas
  const ok = new Map(ofd.map((b) => [keyOf(b.brand), b])), sk = new Map(spm.map((b) => [keyOf(b.brand), b]))
  const onlyO = [...ok.keys()].filter((k) => !sk.has(k)), onlyS = [...sk.keys()].filter((k) => !ok.has(k)), both = [...ok.keys()].filter((k) => sk.has(k))
  R.brands = { onlyOfd: onlyO.length, onlySp: onlyS.length, both: both.length,
    exOnlyOfd: onlyO.slice(0, 12).map((k) => ok.get(k)!.brand), exOnlySp: onlyS.slice(0, 12).map((k) => sk.get(k)!.brand), exBoth: both.slice(0, 12).map((k) => ok.get(k)!.brand) }
  // posibles marcas iguales con nombre distinto (no unidas)
  const strip = (s: string) => keyOf(s).replace(/(3d|filament|filaments|printing|lab|inc|gmbh|ltd)/g, '')
  const near: string[] = []
  for (const a of onlyO) for (const b of onlyS) { const x = strip(ok.get(a)!.brand), y = strip(sk.get(b)!.brand); if (x.length > 2 && x === y) near.push(ok.get(a)!.brand + ' ⇄ ' + sk.get(b)!.brand) }
  R.brandsNearMiss = near.slice(0, 20); R.brandsNearMissCount = near.length
  // 4. fusión
  const t1 = performance.now()
  const M = mergeCatalogs([{ source: 'Open Filament Database', brands: ofd }, { source: 'SpoolmanDB', brands: spm }])
  R.mergeMs = Math.round(performance.now() - t1)
  R.merged = { ...countCatalog(M.brands), duplicateColors: M.duplicateColors }
  let lO = 0, lS = 0, lB = 0, cO = 0, cS = 0, cB = 0
  const exLineO: string[] = [], exLineS: string[] = [], exLineB: string[] = [], exColO: string[] = [], exColS: string[] = [], exColB: string[] = []
  const fuzzy: string[] = []; const hexFar: any[] = []; let hexDiff = 0, hexFarCount = 0, multiDiam = 0
  const sameNameDiffHexWithin: string[] = []
  for (const b of M.brands) for (const m of b.materials) {
    const ms = m.sources ?? []
    if (ms.length > 1) { lB++; if (exLineB.length < 8) exLineB.push(`${b.brand} · ${m.material}`) }
    else if (ms[0] === 'SpoolmanDB') { lS++; if (exLineS.length < 8 && b.sources?.length === 2) exLineS.push(`${b.brand} · ${m.material}`) }
    else { lO++; if (exLineO.length < 8 && b.sources?.length === 2) exLineO.push(`${b.brand} · ${m.material}`) }
    const seen = new Map<string, number>()
    for (const c of m.colors) {
      const cs = c.sources ?? []
      if (cs.length > 1) { cB++; if (exColB.length < 8) exColB.push(`${b.brand} ${m.material} ${c.name} ${c.hex}${c.altHexes?.length ? ' / ' + c.altHexes.map((a) => a.hex).join(',') : ''}`) }
      else if (cs[0] === 'SpoolmanDB') { cS++; if (exColS.length < 8 && ms.length > 1) exColS.push(`${b.brand} ${m.material} ${c.name} ${c.hex}`) }
      else { cO++; if (exColO.length < 8 && ms.length > 1) exColO.push(`${b.brand} ${m.material} ${c.name} ${c.hex}`) }
      for (const a of c.altHexes ?? []) { hexDiff++; const d = dist(c.hex, a.hex); if (d > 120) { hexFarCount++; if (hexFar.length < 15) hexFar.push(`${b.brand} · ${m.material} · ${c.name}: ${c.hex} vs ${a.hex} (Δ${d})`) } }
      if ((c.diameters ?? []).length > 1) multiDiam++
      const k = keyOf(c.name); seen.set(k, (seen.get(k) ?? 0) + 1)
    }
    for (const [k, n] of seen) if (n > 1 && sameNameDiffHexWithin.length < 6) sameNameDiffHexWithin.push(`${b.brand} · ${m.material} · ${k} ×${n}`)
  }
  // gamas emparejadas por coincidencia de colores (nombres distintos)
  for (const sb of spm) { const mb = M.brands.find((x) => keyOf(x.brand) === keyOf(sb.brand)); if (!mb) continue
    for (const sm of sb.materials) { const target = mb.materials.find((m) => (m.sources ?? []).length > 1 && m.colors.some((c) => (c.sources ?? []).includes('SpoolmanDB') && sm.colors.some((x) => keyOf(x.name) === keyOf(c.name))) && keyOf(m.material) !== keyOf(sm.material) && keyOf(m.type) === keyOf(sm.type))
      if (target) fuzzy.push(`${sb.brand}: SpoolmanDB «${sm.material}» → OFD «${target.material}»`) } }
  R.lines = { onlyOfd: lO, onlySp: lS, both: lB, exOnlyOfd: exLineO, exOnlySp: exLineS, exBoth: exLineB }
  R.colors = { onlyOfd: cO, onlySp: cS, both: cB, exOnlyOfd: exColO, exOnlySp: exColS, exBoth: exColB }
  R.math = { ofdColors: R.ofdNorm.colors, spColors: R.spNorm.colors, dup: M.duplicateColors, expected: R.ofdNorm.colors + R.spNorm.colors - M.duplicateColors, got: R.merged.colors, linesExpected: R.ofdNorm.filaments + R.spNorm.filaments - lB, linesGot: R.merged.filaments, brandsExpected: R.ofdNorm.brands + R.spNorm.brands - both.length, brandsGot: R.merged.brands, colorsBothSources: cB }
  R.dupAudit = { altHexCount: hexDiff, hexFarCount, hexFar, multiDiameterColors: multiDiam, fuzzyLineMatches: fuzzy.length, fuzzyExamples: fuzzy.slice(0, 25), sameNameKeptSeparate: sameNameDiffHexWithin }
  // mismo material y marca, colores distintos NO fusionados
  const bl = M.brands.find((b) => keyOf(b.brand) === keyOf('Bambu Lab'))
  const basic = bl?.materials.find((m) => keyOf(m.material) === keyOf('PLA Basic'))
  R.bambuPlaBasic = basic ? { sources: basic.sources, colors: basic.colors.length, names: basic.colors.slice(0, 40).map((c) => `${c.name}${c.sources?.length === 2 ? '*' : ''}`) } : null
  return R
}

// 5. errores y recuperación con los datos reales ya descargados
export async function failures(): Promise<any> {
  const { all, sp } = RAW
  const mem = () => { let t: string | null = null; return { read: () => t, write: (x: string) => { t = x } } }
  const resp = (d: any) => new Response(JSON.stringify(d), { status: 200, headers: { 'content-type': 'application/json', etag: '"x"' } })
  const mk = (mode: Record<string, string>) => async (url: string) => {
    const u = String(url)
    const which = u.includes('openfilamentdatabase') ? 'ofd' : 'sp'
    const m = mode[which]
    if (m === 'down') throw new TypeError('Failed to fetch')
    if (u.endsWith('/api/v1/index.json')) return resp({ version: m === 'v2' ? 'v2' : 'v1' })
    if (u.includes('/api/v1/brands/index.json')) return m === 'weird' ? resp({ hola: 1 }) : resp({ brands: [] })
    if (which === 'ofd') {
      if (m === 'weird') return resp({ data: [1, 2, 3] })
      if (m === 'partial') return resp({ ...all, variants: all.variants.slice(0, Math.floor(all.variants.length / 3)), sizes: [] })
      return resp(all)
    }
    if (m === 'weird') return resp({ filaments: 'no' })
    if (m === 'partial') return resp(sp.map((e: any, i: number) => (i % 2 ? { ...e, color_hex: null, color_hexes: null } : e)))
    return resp(sp)
  }
  const out: any[] = []
  const storage = mem()
  let mode: Record<string, string> = { ofd: 'ok', sp: 'ok' }
  const svc = () => createCatalogService({ fetch: ((u: string) => mk(mode)(u)) as any, storage, timeoutMs: { small: 20000, large: 60000 } })
  const row = (name: string, st: any) => out.push({ caso: name, estado: st.state, marcas: st.brandCount, gamas: st.materialCount, colores: st.colorCount, fuentes: st.providers.map((p: any) => `${p.name}: ${p.state}${p.usingCache ? ' (caché)' : ''}${p.error ? ' — ' + p.error : ''} [${p.colorCount}]`) })
  row('1 Las dos responden', await svc().sync(true))
  mode = { ofd: 'down', sp: 'ok' }; row('2 OFD no responde', await svc().sync(true))
  mode = { ofd: 'ok', sp: 'down' }; row('3 SpoolmanDB no responde', await svc().sync(true))
  mode = { ofd: 'down', sp: 'down' }; row('4 Ninguna responde (offline)', await svc().sync(true))
  mode = { ofd: 'weird', sp: 'ok' }; row('5 OFD formato inesperado', await svc().sync(true))
  mode = { ofd: 'ok', sp: 'weird' }; row('6 SpoolmanDB formato inesperado', await svc().sync(true))
  mode = { ofd: 'partial', sp: 'ok' }; row('7 OFD datos incompletos (1/3 variantes)', await svc().sync(true))
  mode = { ofd: 'ok', sp: 'partial' }; row('8 SpoolmanDB datos incompletos (½ sin color)', await svc().sync(true))
  mode = { ofd: 'down', sp: 'down' }; const restart = createCatalogService({ fetch: ((u: string) => mk(mode)(u)) as any, storage }); row('9 Reinicio sin conexión (lee caché)', restart.getStatus())
  // Con caché vacía y fuente caída
  const fresh = mem(); mode = { ofd: 'down', sp: 'ok' }
  row('10 Primera vez, OFD caída', await createCatalogService({ fetch: ((u: string) => mk(mode)(u)) as any, storage: fresh }).sync(true))
  return out
}
