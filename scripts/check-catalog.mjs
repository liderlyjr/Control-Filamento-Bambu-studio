// Comprobación del catálogo multifuente, sin abrir la aplicación.
//   npm run check:catalog            → pruebas simuladas + consulta real a las dos fuentes
//   npm run check:catalog -- --offline → solo pruebas simuladas (sin Internet)
import { build } from 'esbuild'
import { mkdtempSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join, dirname } from 'path'
import { fileURLToPath, pathToFileURL } from 'url'
import assert from 'assert/strict'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dir = mkdtempSync(join(tmpdir(), 'nuum-catalog-'))
const out = join(dir, 'catalog-sync.mjs')
await build({ entryPoints: [join(root, 'src/main/catalog-sync.ts')], bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'silent' })
const NC = await import(pathToFileURL(out).href)
rmSync(dir, { recursive: true, force: true })

const mem = (text = null) => ({ read: () => text, write: (t) => { text = t }, get: () => text })
const json = (data, init = {}) => new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json', ...(init.headers ?? {}) } })
const HEX = /^#[0-9A-F]{6}$/
const hexesOk = (brands) => brands.every((b) => b.materials.every((m) => m.colors.every((c) => HEX.test(c.hex) && (c.hexes ?? []).every((h) => HEX.test(h)))))
let passed = 0
const ok = (name) => { passed++; console.log('  ✓ ' + name) }

// ── Datos de ejemplo con la estructura REAL de cada fuente (recortados) ──
const ofd = {
  version: '2026.12.13',
  brands: [{ id: 'b1', name: 'Bambu Lab', slug: 'bambu_lab', website: 'https://bambulab.com' }],
  materials: [{ id: 'm1', brand_id: 'b1', material: 'PLA' }],
  filaments: [
    { id: 'f1', brand_id: 'b1', material_id: 'm1', material: 'PLA', name: 'PLA Basic', min_print_temperature: 190, max_print_temperature: 230, min_bed_temperature: 35, max_bed_temperature: 45 },
    { id: 'f2', brand_id: 'b1', material_id: 'm1', material: 'PLA', name: 'PLA Basic Gradient' }
  ],
  variants: [
    { id: 'v1', filament_id: 'f1', name: 'Black', color_hex: '#000000' },
    { id: 'v2', filament_id: 'f1', name: 'Jade White', color_hex: '#ffffff' },
    { id: 'v3', filament_id: 'f1', name: 'Bambu Green', color_hex: '#00AE42' },
    { id: 'v4', filament_id: 'f1', name: 'Red', color_hex: '#C12E1F' },
    { id: 'v5', filament_id: 'f2', name: 'Arctic Whisper', color_hex: '#A8D8E8', color_hexes: ['#A8D8E8', '#FFFFFF'] },
    { id: 'v6', filament_id: 'f2', name: 'Black', color_hex: '#000000' }
  ],
  sizes: [{ id: 's1', variant_id: 'v1', filament_weight: 1000, diameter: 1.75, article_number: '10101' }]
}
const spoolman = [
  { id: 'a', manufacturer: 'Bambu Lab', name: 'Black', material: 'PLA', weight: 1000, diameter: 1.75, color_hex: '000000', extruder_temp: 220, bed_temp: 55 },
  { id: 'b', manufacturer: 'Bambu Lab', name: 'Black', material: 'PLA', weight: 1000, diameter: 2.85, color_hex: '000000', extruder_temp: 220, bed_temp: 55 },
  { id: 'c', manufacturer: 'Bambu Lab', name: 'Jade White', material: 'PLA', weight: 1000, diameter: 1.75, color_hex: 'FFFFFF' },
  { id: 'd', manufacturer: 'Bambu Lab', name: 'Bambu Green', material: 'PLA', weight: 1000, diameter: 1.75, color_hex: '00AE42' },
  { id: 'e', manufacturer: 'Bambu Lab', name: 'Red', material: 'PLA', weight: 1000, diameter: 1.75, color_hex: 'C12E1F' },
  { id: 'f', manufacturer: 'Bambu Lab', name: 'Cyan', material: 'PLA', weight: 1000, diameter: 1.75, color_hex: '0086D6' },
  { id: 'g', manufacturer: 'Polymaker', name: 'Galaxy', material: 'PLA', weight: 1000, diameter: 1.75, color_hex: null, color_hexes: ['112233', '445566FF'] }
]
function mockFetch({ ofdDown = false, spoolDown = false, offline = false } = {}) {
  const calls = []
  const fn = async (url, init) => {
    calls.push({ url: String(url), headers: init?.headers ?? {} })
    if (offline) throw new TypeError('fetch failed')
    if (String(url).includes('openfilamentdatabase')) {
      if (ofdDown) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } })
      if (String(url).endsWith('/api/v1/index.json')) return json({ version: ofd.version })
      if (String(url).endsWith('/json/all.json')) return json(ofd)
      return new Response('no', { status: 404 })
    }
    if (spoolDown) return new Response('caído', { status: 503 })
    if (init?.headers?.['If-None-Match'] === '"v1"') return new Response(null, { status: 304 })
    return json(spoolman, { headers: { etag: '"v1"', 'last-modified': 'Wed, 18 Nov 2026 16:06:42 GMT' } })
  }
  fn.calls = calls
  return fn
}

console.log('Pruebas simuladas')
{
  const brands = NC.normalizeOfd(ofd)
  const pla = brands[0].materials.find((m) => m.material === 'PLA Basic')
  assert.equal(brands[0].materials.length, 2, 'PLA Basic y PLA Basic Gradient siguen separadas')
  assert.deepEqual([pla.temp.nozzleMin, pla.temp.nozzleMax, pla.temp.bedMin, pla.temp.bedMax, pla.tempSource], [190, 230, 35, 45, 'database'])
  assert.equal(pla.colors.find((c) => c.name === 'Black').code, '10101')
  assert.ok(hexesOk(brands))
  ok('Open Filament Database: tablas brands/materials/filaments/variants/sizes unidas por id, temperaturas y SKU reales')
}
{
  const brands = NC.normalizeSpoolman(spoolman)
  const black = brands.find((b) => b.brand === 'Bambu Lab').materials[0].colors.find((c) => c.name === 'Black')
  assert.deepEqual(black.diameters, [1.75, 2.85])
  assert.equal(black.hex, '#000000')
  const galaxy = brands.find((b) => b.brand === 'Polymaker').materials[0].colors[0]
  assert.deepEqual(galaxy.hexes, ['#112233', '#445566'])
  ok('SpoolmanDB: lista plana agrupada por marca y gama, HEX sin "#" y con alfa normalizados')
}
{
  const s = NC.createCatalogService({ fetch: mockFetch(), storage: mem() })
  const st = await s.sync(true)
  const bambu = s.getBrands().find((b) => b.brand === 'Bambu Lab')
  const basic = bambu.materials.find((m) => m.material === 'PLA Basic')
  assert.equal(st.state, 'updated')
  assert.deepEqual(basic.sources, ['Open Filament Database', 'SpoolmanDB'], '"PLA" de SpoolmanDB se reconoce como PLA Basic')
  assert.equal(basic.colors.length, 5, 'los 4 colores comunes no se duplican y "Cyan" se añade')
  assert.equal(basic.temp.nozzleMin, 190, 'la temperatura de la primera fuente no se sobrescribe')
  assert.deepEqual(basic.colors.find((c) => c.name === 'Black').diameters, [1.75, 2.85])
  assert.equal(bambu.materials.length, 2)
  assert.ok(hexesOk(s.getBrands()))
  ok('Actualización conjunta: se unifican marcas y gamas, sin duplicados ni sobrescrituras, se conserva el origen')
}
{
  const s = NC.createCatalogService({ fetch: mockFetch({ spoolDown: true }), storage: mem() })
  const st = await s.sync(true)
  assert.equal(st.state, 'partial')
  assert.equal(st.providers[0].state, 'updated')
  assert.equal(st.providers[1].state, 'error')
  assert.match(st.providers[1].error, /HTTP 503/)
  assert.ok(st.brandCount > 0)
  ok('SpoolmanDB caída: Open Filament Database se actualiza igualmente y el error es concreto')
}
{
  const s = NC.createCatalogService({ fetch: mockFetch({ ofdDown: true }), storage: mem() })
  const st = await s.sync(true)
  assert.equal(st.state, 'partial')
  assert.equal(st.providers[0].state, 'error')
  assert.equal(st.providers[1].state, 'updated')
  ok('Open Filament Database caída: SpoolmanDB se actualiza igualmente')
}
{
  const store = mem()
  await NC.createCatalogService({ fetch: mockFetch(), storage: store }).sync(true)
  const s = NC.createCatalogService({ fetch: mockFetch({ offline: true }), storage: store })
  const before = s.getBrands().length
  const st = await s.sync(true)
  assert.equal(st.state, 'offline')
  assert.ok(st.providers.every((p) => p.state === 'error' && p.usingCache))
  assert.equal(s.getBrands().length, before)
  const reopened = NC.createCatalogService({ fetch: mockFetch({ offline: true }), storage: store })
  assert.equal(reopened.getBrands().length, before)
  ok('Sin Internet: el catálogo guardado se conserva (también tras reiniciar)')
}
{
  const store = mem()
  await NC.createCatalogService({ fetch: mockFetch(), storage: store }).sync(true)
  const f = mockFetch()
  const st = await NC.createCatalogService({ fetch: f, storage: store }).sync(false)
  assert.ok(st.providers.every((p) => p.state === 'unchanged'))
  assert.ok(!f.calls.some((c) => c.url.endsWith('/json/all.json')), 'no se vuelve a descargar all.json si la versión no cambió')
  ok('Sin cambios: se detecta por versión (OFD) y ETag (SpoolmanDB) sin descargar de nuevo')
}
{
  const legacy = mem(JSON.stringify({ syncedAt: '2026-12-01T00:00:00Z', brands: NC.normalizeOfd(ofd) }))
  const s = NC.createCatalogService({ fetch: mockFetch({ offline: true }), storage: mem(), legacyStorage: legacy })
  assert.ok(s.getBrands().length > 0)
  ok('La caché de versiones anteriores se migra y no se pierde')
}
{
  const bad = async (url) => String(url).includes('openfilamentdatabase') ? json({ hola: 1 }) : mockFetch()(url, {})
  const st = await NC.createCatalogService({ fetch: bad, storage: mem() }).sync(true)
  assert.equal(st.providers[0].state, 'error')
  assert.match(st.providers[0].error, /estructura no reconocida/)
  assert.equal(st.providers[1].state, 'updated')
  ok('Estructura desconocida: error concreto solo en esa fuente, sin error general')
}

if (!process.argv.includes('--offline')) {
  console.log('\nConsulta real a las dos fuentes')
  for (const [name, endpoints] of [
    ['Solo Open Filament Database', { spoolmanFilaments: 'https://donkie.github.io/SpoolmanDB/no-existe.json' }],
    ['Solo SpoolmanDB', { ofdBase: 'https://nonexistent.invalid' }],
    ['Las dos fuentes', {}]
  ]) {
    const s = NC.createCatalogService({ fetch, storage: mem(), endpoints })
    const st = await s.sync(true)
    console.log(`  ${name}: ${st.state} · ${st.brandCount} marcas · ${st.materialCount} filamentos · ${st.colorCount} colores · HEX válidos: ${hexesOk(s.getBrands()) ? 'sí' : 'NO'}`)
    for (const p of st.providers) console.log(`    - ${p.name}: ${p.state}${p.error ? ' · ' + p.error : ''} (${p.brandCount}/${p.filamentCount}/${p.colorCount})`)
  }
}
console.log(`\n${passed} pruebas simuladas correctas.`)
