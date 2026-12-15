// Pruebas de la 0.1.0 sin abrir la app: estadísticas, previsión, precios por material y exportación a Excel.
//   npm run check:stats
import { build } from 'esbuild'
import { mkdtempSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join, dirname } from 'path'
import { fileURLToPath, pathToFileURL } from 'url'
import { inflateRawSync, crc32 } from 'zlib'
import assert from 'assert/strict'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const work = mkdtempSync(join(tmpdir(), 'nuum-stats-'))
const stub = join(work, 'electron-stub.mjs')
writeFileSync(stub, 'export const BrowserWindow = class {}; export const app = {}\n')
async function load(entry) {
  const out = join(work, entry.replace(/[\\/]/g, '_') + '.mjs')
  await build({ entryPoints: [join(root, entry)], bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'silent', alias: { electron: stub }, banner: { js: "import { createRequire as __cr } from 'module'; const require = __cr(import.meta.url);" } })
  return import(pathToFileURL(out).href)
}
let passed = 0
const ok = (t) => { passed++; console.log('  ✓ ' + t) }

const stats = await load('src/shared/stats.ts')
const tables = await load('src/shared/export-tables.ts')
const exp = await load('src/main/export.ts')
const labels = await load('src/main/labels.ts')
const fam = await load('src/shared/color-family.ts')
const match = await load('src/shared/filament-match.ts')

const NOW = new Date('2026-12-15T12:00:00Z')
const daysAgo = (d) => new Date(+NOW - d * 86400_000).toISOString()
const spool = (id, o) => ({ id, brand: 'Bambu Lab', material: 'PLA Basic', type: 'PLA', colorName: 'Negro', colorHex: '#000000', netWeightG: 1000, remainingG: 400, opened: true, createdAt: daysAgo(90), updatedAt: daysAgo(1), ...o })
const entry = (id, d, g, spoolId) => ({ id, date: daysAgo(d), taskName: 'pieza ' + id, grams: g, source: 'cloud', spoolId, deductions: [{ spoolId, grams: g }] })
const data = {
  spools: [
    spool('a', { priceEUR: 20, remainingG: 400 }),
    spool('b', { colorName: 'Blanco', colorHex: '#fff', remainingG: 5, priceEUR: 25 }),
    spool('c', { material: 'PETG HF', type: 'PETG', colorName: 'Rojo', remainingG: 900, priceEUR: 30 })
  ],
  printLog: [
    entry('1', 2, 100, 'a'), entry('2', 10, 150, 'a'), entry('3', 20, 200, 'a'),
    entry('4', 5, 300, 'b'), entry('5', 40, 695, 'b'),
    entry('6', 45, 50, 'c'),
    { ...entry('7', 1, 77, 'a'), counted: false }
  ],
  customCatalog: [],
  settings: { defaultPricePerKg: 20, lowStockThreshold: 150 }
}

// Gasto por mes
const months = stats.monthlyStats(data, 12, NOW)
assert.equal(months.length, 12)
assert.equal(months[11].key, '2026-12')
const dec = months[11], nov = months[10]
assert.equal(months.reduce((a, m) => a + m.prints, 0), 6, 'cuenta 6 impresiones (la cancelada no)')
assert.equal(months.reduce((a, m) => a + m.grams, 0), 100 + 150 + 200 + 300 + 695 + 50)
assert.equal(dec.grams, 100 + 150 + 300) // entradas de hace 2, 10 y 5 días
assert.ok(dec.eur > 0)
ok('gasto por mes: 12 meses, la cancelada no cuenta, gramos y euros')

// Material más usado
const byMat = stats.usageBy(data, 'material')
assert.equal(byMat[0].label, 'Bambu Lab PLA Basic')
assert.ok(Math.abs(byMat.reduce((a, r) => a + r.share, 0) - 1) < 1e-9)
assert.equal(stats.usageBy(data, 'type')[0].label, 'PLA')
ok('material más usado y reparto en % suma 100')

// Vida de bobinas
const lives = stats.spoolLives(data, +NOW)
const lb = lives.find((l) => l.spool.id === 'b')
assert.equal(lb.status, 'done', 'blanco queda con 5 g → terminada')
assert.equal(lb.days, 35)
assert.equal(lb.usedG, 995)
assert.equal(lives.find((l) => l.spool.id === 'a').status, 'active')
ok('duración de cada bobina (terminada/en uso, días y gramos)')

// Previsión
const fc = stats.forecast(data, +NOW)
const negro = fc.find((f) => f.colorName === 'Negro')
assert.ok(negro && negro.remainingG === 400)
// El historial empieza hace 45 días: 450 g / 45 d = 10 g/día → 400 g duran 40 días
assert.ok(Math.abs(negro.daysLeft - 40) <= 1, 'días: ' + negro.daysLeft)
assert.ok(fc[0].daysLeft <= fc[fc.length - 1].daysLeft, 'ordenada por urgencia')
assert.equal(stats.humanDays(12), '12 días')
assert.equal(stats.humanDays(21), '3 semanas')
assert.equal(stats.humanDays(90), '3 meses')
ok('previsión por color: días que quedan y orden por urgencia')

// Precios por material (para la calculadora)
const mp = stats.materialPrices(data)
const basic = mp.find((m) => m.label === 'Bambu Lab PLA Basic')
assert.equal(basic.pricePerKg, 22.5) // (20+25)/2000 g
assert.equal(stats.typePrices(data).find((t) => t.type === 'PETG').pricePerKg, 30)
ok('precio/kg por material y por tipo (media ponderada)')

// Tablas y Excel
const tb = tables.buildTables(data, NOW)
assert.deepEqual(tb.map((t) => t.name), ['Inventario', 'Impresiones', 'Gasto por mes', 'Previsión'])
assert.equal(tb[0].rows.length, 3)
assert.equal(tb[1].rows.length, 7)
const xlsx = exp.makeXlsx(tb)
assert.equal(xlsx.readUInt32LE(0), 0x04034b50)
// Leer el ZIP de vuelta y comprobar CRC de cada entrada
const eocd = xlsx.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
const n = xlsx.readUInt16LE(eocd + 10)
let p = xlsx.readUInt32LE(eocd + 16)
const names = []
for (let i = 0; i < n; i++) {
  const crc = xlsx.readUInt32LE(p + 16), cs = xlsx.readUInt32LE(p + 20), us = xlsx.readUInt32LE(p + 24)
  const nl = xlsx.readUInt16LE(p + 28), off = xlsx.readUInt32LE(p + 42)
  const name = xlsx.toString('utf8', p + 46, p + 46 + nl); names.push(name)
  const ln = xlsx.readUInt16LE(off + 26), le = xlsx.readUInt16LE(off + 28)
  const raw = inflateRawSync(xlsx.subarray(off + 30 + ln + le, off + 30 + ln + le + cs))
  assert.equal(raw.length, us); assert.equal(crc32(raw), crc)
  if (name === 'xl/worksheets/sheet1.xml') assert.ok(raw.toString().includes('Negro'))
  p += 46 + nl
}
assert.ok(names.includes('xl/workbook.xml') && names.includes('xl/worksheets/sheet4.xml'))
writeFileSync(join(work, 'prueba.xlsx'), xlsx)
console.log('    xlsx de prueba: ' + join(work, 'prueba.xlsx'))
ok('Excel: ZIP válido, CRC correcto, 4 hojas')

const html = exp.makeReportHtml(tb, 'Informe <x>', '15 de diciembre')
assert.ok(html.includes('Informe &lt;x&gt;') && html.includes('Bambu Lab'))
ok('informe PDF: HTML con las 4 tablas y texto escapado')

// 0.3.0: familias de color, color exacto del catálogo y etiquetas con QR
assert.equal(fam.colorFamily('#000000'), 'black')
assert.equal(fam.colorFamily('#FFFFFF'), 'white')
assert.equal(fam.colorFamily('#C0392B'), 'red')
assert.equal(fam.colorFamily('#2E6FD8'), 'blue')
assert.equal(fam.colorFamily('#3F9B4B'), 'green')
assert.equal(fam.colorFamily('#8E9089'), 'gray')
assert.equal(fam.colorFamily('#F5E6C8'), 'beige')
assert.equal(fam.colorFamily('#652229'), 'red')
ok('familias de color (negro, blanco, gris, rojo, azul, verde, beige)')

const cat = [{ id: 'b', brand: 'Bambu Lab', region: 'Global', materials: [{ material: 'PLA Basic', type: 'PLA', temp: {}, defaultNetWeight: 1000, colors: [{ name: 'Jade White', hex: '#FFFFFF' }, { name: 'Black', hex: '#101010' }] }] }]
assert.equal(match.catalogColorFor({ brand: 'bambu lab', material: 'PLA Basic', colorName: 'black' }, cat).hex, '#101010')
assert.equal(match.catalogColorFor({ brand: 'Bambu Lab', material: 'PLA Basic', colorName: 'Rosa raro' }, cat), undefined)
ok('color exacto del catálogo: se reconoce por marca, material y nombre (sin importar mayúsculas)')

const labelsHtml = await labels.makeLabelsHtml(data.spools)
assert.equal((labelsHtml.match(/class="l"/g) || []).length, 3)
assert.ok(labelsHtml.includes('<svg') && labelsHtml.includes('NUUM LAB') && labelsHtml.includes('Negro') && labelsHtml.includes('PETG HF'))
ok('etiquetas: una por bobina con QR, logo, marca, material y color')

console.log(`\n${passed} pruebas OK`)
