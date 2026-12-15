// Pruebas de la 0.0.8 sin abrir la app: lectura de 3MF/G-code, aviso de gramos, descuento al terminar,
// coste por pieza, lista de compra y fusión entre PCs (conflictos y misma impresión en los dos).
//   npm run check:print
import { build } from 'esbuild'
import { mkdtempSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join, dirname } from 'path'
import { fileURLToPath, pathToFileURL } from 'url'
import { deflateRawSync, crc32 } from 'zlib'
import assert from 'assert/strict'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const work = mkdtempSync(join(tmpdir(), 'nuum-print-'))
async function load(entry) {
  const out = join(work, entry.replace(/[\\/]/g, '_') + '.mjs')
  await build({ entryPoints: [join(root, entry)], bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'silent' })
  return import(pathToFileURL(out).href)
}
let passed = 0
const ok = (t) => { passed++; console.log('  ✓ ' + t) }

/** ZIP mínimo (deflate) para fabricar 3MF de prueba. */
function zip(files) {
  const locals = []
  const centrals = []
  let offset = 0
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text)
    const data = deflateRawSync(raw)
    const n = Buffer.from(name)
    const crc = crc32(raw)
    const lh = Buffer.alloc(30)
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8)
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(n.length, 26)
    const ch = Buffer.alloc(46)
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10)
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(offset, 42)
    locals.push(lh, n, data)
    centrals.push(ch, n)
    offset += 30 + n.length + data.length
  }
  const cd = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(centrals.length / 2, 8); end.writeUInt16LE(centrals.length / 2, 10)
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, cd, end])
}

const now = new Date().toISOString()
const spool = (id, colorName, hex, rem, extra = {}) => ({ id, brand: 'Bambu Lab', material: 'PLA Basic', type: 'PLA', colorName, colorHex: hex, netWeightG: 1000, remainingG: rem, opened: true, createdAt: now, updatedAt: now, ...extra })

const job = await load('src/shared/print-job.ts')
const tm = await load('src/main/threemf.ts')
const watch = await load('src/main/print-watch.ts')
const merge = await load('src/shared/sync-merge.ts')
const mobile = await load('src/shared/mobile-ops.ts')

try {
  // --- Lectura de archivos ---
  const slice = `<?xml version="1.0"?><config><plate>
    <metadata key="index" value="1"/><metadata key="prediction" value="5400"/><metadata key="weight" value="57.30"/>
    <filament id="1" tray_info_idx="GFA00" type="PLA" color="#000000" used_m="12.1" used_g="40.10" />
    <filament id="3" type="PLA" color="#FFFFFF" used_m="5.2" used_g="17.20" />
  </plate><plate><metadata key="index" value="2"/><metadata key="weight" value="8"/>
    <filament id="1" type="PLA" color="#000000" used_g="8" /></plate></config>`
  const f1 = join(work, 'Llavero Max.gcode.3mf')
  writeFileSync(f1, zip({ 'Metadata/slice_info.config': slice, '3D/3dmodel.model': '<model/>' }))
  const j1 = tm.readPrintFile(f1)
  assert.equal(j1.source, 'sliced')
  assert.equal(j1.name, 'Llavero Max')
  assert.equal(j1.plates.length, 2)
  assert.deepEqual(j1.plates[0].filaments.map((f) => [f.id, f.color, f.grams]), [[1, '#000000', 40.1], [3, '#FFFFFF', 17.2]])
  assert.equal(j1.plates[0].minutes, 90)
  ok('3MF laminado: gramos exactos por placa y filamento, tiempo y nombre')

  // Cubo de 20 mm sin laminar: 8 cm³ → con 2 paredes y 15 % de relleno pesa bastante menos que macizo (9,9 g).
  const v = [[0,0,0],[20,0,0],[20,20,0],[0,20,0],[0,0,20],[20,0,20],[20,20,20],[0,20,20]]
  const tris = [[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]]
  const mesh = `<model><resources><object id="1" type="model"><mesh><vertices>${v.map((p) => `<vertex x="${p[0]}" y="${p[1]}" z="${p[2]}"/>`).join('')}</vertices><triangles>${tris.map((t) => `<triangle v1="${t[0]}" v2="${t[1]}" v3="${t[2]}"/>`).join('')}</triangles></mesh></object></resources></model>`
  const rootModel = `<model><resources><object id="2" type="model"><components><component p:path="/3D/Objects/object_1.model" objectid="1" transform="1 0 0 0 1 0 0 0 1 0 0 0"/></components></object></resources><build><item objectid="2" transform="1 0 0 0 1 0 0 0 1 100 100 0"/></build></model>`
  const settings = JSON.stringify({ filament_colour: ['#C84B58'], filament_type: ['PLA'], filament_density: ['1.24'], sparse_infill_density: '15%', wall_loops: '2', top_shell_layers: '4', bottom_shell_layers: '4', layer_height: '0.2' })
  const ms = `<config><object id="2"><metadata key="extruder" value="1"/><part id="1" subtype="normal_part"></part></object><plate><metadata key="plater_id" value="1"/><model_instance><metadata key="object_id" value="2"/></model_instance></plate></config>`
  const f2 = join(work, 'Cubo.3mf')
  writeFileSync(f2, zip({ '3D/3dmodel.model': rootModel, '3D/Objects/object_1.model': mesh, 'Metadata/project_settings.config': settings, 'Metadata/model_settings.config': ms, 'Metadata/slice_info.config': '<config><header/></config>' }))
  const j2 = tm.readPrintFile(f2)
  assert.equal(j2.source, 'estimate')
  const g = j2.plates[0].grams
  assert.ok(g > 3 && g < 7, `estimación del cubo fuera de rango: ${g} g`)
  assert.equal(j2.plates[0].filaments[0].color, '#C84B58')
  ok(`3MF sin laminar: estimación del cubo de 20 mm = ${g} g (macizo serían 9,9 g)`)

  const f3 = join(work, 'pieza.gcode')
  writeFileSync(f3, '; HEADER\n; filament used [mm] = 1200.5, 300\n; filament used [g] = 3.58, 0.9\n; filament_colour = #FF0000;#00FF00\n; filament_type = PLA;PETG\n; model printing time: 1h 2m 3s\nG1 X0\n')
  const j3 = tm.readPrintFile(f3)
  assert.deepEqual(j3.plates[0].filaments.map((f) => [f.type, f.color, f.grams]), [['PLA', '#FF0000', 3.58], ['PETG', '#00FF00', 0.9]])
  assert.equal(j3.plates[0].minutes, 62)
  ok('G-code: gramos, colores, tipos y tiempo de la cabecera')

  // --- Aviso de gramos ---
  const spools = [
    spool('negro', 'Negro', '#000000', 30, { amsUnit: 0, amsSlot: 0, priceEUR: 20 }),
    spool('negro2', 'Negro', '#050505', 1000, { opened: false }),
    spool('blanco', 'Blanco', '#FFFFFF', 160, { amsUnit: 0, amsSlot: 1 })
  ]
  const r = job.checkJob(j1.plates[0].filaments, spools, 150, 20)
  assert.equal(r.status, 'short')
  assert.equal(r.rows[0].spool.id, 'negro', 'debe elegir la bobina cargada en el AMS')
  assert.equal(r.rows[0].afterG, -10)
  assert.equal(r.rows[0].alternative?.id, 'negro2')
  assert.equal(r.rows[1].status, 'low')
  assert.equal(r.costEUR, Math.round((40.1 * 0.02 + 17.2 * 0.02) * 100) / 100)
  ok('Aviso: falta en la bobina del AMS (−10 g) y propone la precintada; la blanca quedará baja')

  const mixed = job.checkJob([{ id: 1, type: 'PLA', color: '#000000', grams: 20 }, { id: 2, type: 'PLA', color: '#010101', grams: 20 }], [spool('a', 'Negro', '#000000', 35)], 5)
  assert.equal(mixed.rows[1].status, 'short', 'dos filamentos de la misma bobina se suman')
  ok('Dos filamentos del proyecto que salen de la misma bobina se suman')

  const tray = job.spoolForFilament({ type: 'PLA', color: '#FFFFFF', trayIndex: 0 }, spools)
  assert.equal(tray.id, 'negro', 'si Cloud dice la ranura, manda la ranura')
  ok('Con la ranura del AMS de Bambu Cloud se usa esa bobina aunque el color difiera')

  // --- Coste y lista de compra ---
  const d = job.deductionsForJob(j1.plates[0].filaments, spools)
  assert.deepEqual(d, [{ spoolId: 'negro', grams: 40 }, { spoolId: 'blanco', grams: 17 }])
  const c = job.deductionsCost(d, spools, 25)
  assert.equal(c.costEUR, Math.round((40 * 0.02 + 17 * 0.025) * 100) / 100)
  assert.equal(c.approx, true)
  ok('Coste: precio de cada bobina (20 €/kg) y precio por defecto para la que no tiene (aprox.)')

  const list = job.shoppingList([...spools, spool('rojo', 'Rojo', '#C84B58', 90), spool('viejo', 'Gris', '#888888', 0, { archived: true })], 150)
  assert.deepEqual(list.toBuy.map((i) => i.colorName), ['Rojo'])
  assert.deepEqual(list.covered.map((i) => i.colorName), ['Negro'])
  const list2 = job.shoppingList([spool('n1', 'Negro', '#000000', 30), spool('n2', 'Negro', '#000000', 1000)], 150)
  assert.equal(list2.toBuy.length, 0)
  assert.equal(list2.covered.length, 1)
  ok('Lista de compra: lo que baja de 150 g sin repuesto; con repuesto aparece aparte; archivadas fuera')

  assert.deepEqual(job.newlyLow([spool('x', 'X', '#000', 200)], [spool('x', 'X', '#000', 140)], 150).map((s) => s.id), ['x'])
  assert.equal(job.newlyLow([spool('x', 'X', '#000', 140)], [spool('x', 'X', '#000', 100)], 150).length, 0)
  ok('Aviso de poco stock solo al cruzar el umbral (no se repite)')

  // --- Vigilante de la impresora: aviso al empezar y descuento al terminar ---
  watch.setWatchDelays({ start: [5], end: [5, 5] })
  const base = (sp, cloud) => ({ spools: sp, printLog: [], customCatalog: [], settings: { printer: {}, lowStockThreshold: 150, amsAutoSync: true, warnBeforePrint: true, autoDeductOnFinish: true, defaultPricePerKg: 20, cloud } })
  let data = base(structuredClone(spools), { token: 't', region: 'global', account: 'a' })
  const notes = []
  const warns = []
  const cloudTask = { id: 'task-1', title: 'Llavero Max', grams: 57.3, date: new Date().toISOString(), filaments: [{ type: 'PLA', color: '#000000', grams: 40.1, trayIndex: 0 }, { type: 'PLA', color: '#FFFFFF', grams: 17.2, trayIndex: 1 }] }
  const deps = {
    load: () => data,
    save: (x) => { data = x },
    cloudTasks: async () => [cloudTask],
    importCloud: (dd, tasks, factor) => {
      const fil = tasks[0].filaments.map((f, i) => ({ id: i + 1, ...f }))
      const ded = job.deductionsForJob(fil, dd.spools, factor)
      const by = new Map(ded.map((x) => [x.spoolId, x.grams]))
      return { ...dd, spools: dd.spools.map((s) => (by.has(s.id) ? { ...s, remainingG: Math.max(0, s.remainingG - by.get(s.id)) } : s)), printLog: [{ id: 'e1', cloudId: tasks[0].id, taskName: tasks[0].title, grams: 57, deductions: ded, date: now, source: 'cloud' }, ...dd.printLog] }
    },
    warnShort: (name, res) => warns.push([name, res.status]),
    notify: (title, body) => notes.push(title + ': ' + body)
  }
  const st = (state, percent, task = 'Llavero Max') => ({ connected: true, trays: [], print: { state, percent, taskName: task } })
  watch.handlePrinterState(st('PREPARE', 0), deps)
  await new Promise((r) => setTimeout(r, 60))
  assert.deepEqual(warns, [['Llavero Max', 'short']])
  ok('Al empezar: consulta Bambu Cloud y avisa de que la bobina negra no llega')

  watch.handlePrinterState(st('RUNNING', 50), deps)
  watch.handlePrinterState(st('FINISH', 100), deps)
  await new Promise((r) => setTimeout(r, 80))
  assert.equal(data.printLog.length, 1)
  assert.equal(data.spools.find((s) => s.id === 'negro').remainingG, 0)
  assert.equal(data.spools.find((s) => s.id === 'blanco').remainingG, 143)
  assert.ok(notes.some((n) => n.startsWith('Impresión terminada')))
  ok('Al terminar: importa la impresión de Cloud y descuenta cada bobina por su ranura')

  watch.handlePrinterState(st('RUNNING', 10, 'Otra'), deps)
  watch.handlePrinterState(st('FINISH', 100, 'Otra'), deps)
  await new Promise((r) => setTimeout(r, 80))
  assert.equal(data.printLog.length, 1, 'no se vuelve a importar la misma impresión')
  ok('No descuenta dos veces la misma impresión de Cloud')

  // Sin Bambu Cloud: usa el 3MF comprobado en el Panel; cancelada al 40 % descuenta el 40 %.
  watch.resetWatch()
  data = base([spool('rojo', 'Rojo', '#FF0000', 500, { priceEUR: 25 })])
  notes.length = 0
  watch.rememberCheckedJob('pieza', j3.plates[0].filaments.slice(0, 1).map((f) => ({ ...f, grams: 100 })))
  watch.handlePrinterState(st('RUNNING', 40, 'pieza.gcode.3mf'), deps)
  watch.handlePrinterState(st('FAILED', 40, 'pieza.gcode.3mf'), deps)
  await new Promise((r) => setTimeout(r, 30))
  assert.equal(data.spools[0].remainingG, 460)
  assert.equal(data.printLog[0].costEUR, 1)
  assert.match(data.printLog[0].note, /40 %/)
  ok('Sin Cloud: descuenta con el 3MF comprobado; cancelada al 40 % → 40 g y 1,00 € (25 €/kg)')

  // --- Fusión entre PCs ---
  const A = { spools: [spool('s', 'Negro', '#000', 500)], printLog: [], customCatalog: [], settings: {} }
  const mine = { ...A, spools: [{ ...A.spools[0], remainingG: 430, updatedAt: '2026-12-15T10:00:00Z' }] }
  const theirs = { ...A, spools: [{ ...A.spools[0], remainingG: 380, updatedAt: '2026-12-15T10:05:00Z' }] }
  const conflicts = []
  const m1 = merge.mergeData(A, mine, theirs, conflicts)
  assert.equal(m1.spools[0].remainingG, 380)
  assert.equal(conflicts.length, 1)
  assert.equal(conflicts[0].kept, 'other-pc')
  assert.match(conflicts[0].detail, /430 g → 380 g/)
  ok('Dos PCs cambian la misma bobina: gana la más reciente y se avisa (430 g → 380 g)')

  const same = []
  merge.mergeData(A, { ...A, spools: [{ ...A.spools[0], remainingG: 450, updatedAt: 'x' }] }, { ...A, spools: [{ ...A.spools[0], remainingG: 450, updatedAt: 'y' }] }, same)
  assert.equal(same.length, 0)
  const dup = merge.mergeData(A, { ...A, printLog: [{ id: 'b', cloudId: 'c1', date: now, grams: 5 }] }, { ...A, printLog: [{ id: 'a', cloudId: 'c1', date: now, grams: 5 }] })
  assert.deepEqual(dup.printLog.map((e) => e.id), ['a'])
  ok('Los dos PCs descuentan la misma impresión: sin falso conflicto y queda una sola en el historial')

  // --- Web móvil ---
  const md = { spools: [spool('s1', 'Negro', '#000', 500, { updatedAt: '2026-12-15T08:00:00Z' }), spool('s2', 'Rojo', '#f00', 300, { updatedAt: '2026-12-15T12:00:00Z' })], printLog: [], customCatalog: [], settings: {} }
  const ops = [
    { id: 'o1', at: '2026-12-15T09:00:00Z', type: 'set', spoolId: 's1', remainingG: 420 },
    { id: 'o2', at: '2026-12-15T09:00:00Z', type: 'set', spoolId: 's2', remainingG: 100 },
    { id: 'o3', at: '2026-12-15T09:01:00Z', type: 'add', spool: spool('nueva', 'Azul', '#00f', 1000, { opened: false }) }
  ]
  const mr = mobile.applyMobileOps(md, ops)
  assert.equal(mr.applied, 2)
  assert.equal(mr.data.spools.find((s) => s.id === 's1').remainingG, 420)
  assert.equal(mr.data.spools.find((s) => s.id === 's2').remainingG, 300, 'el PC cambió s2 después: manda el PC')
  assert.ok(mr.data.spools.some((s) => s.id === 'nueva'))
  assert.equal(mobile.applyMobileOps(mr.data, ops).applied, 0)
  ok('Web móvil: aplica ajustes de gramos y bobinas nuevas; no pisa cambios posteriores del PC ni se aplica dos veces')

  console.log(`\n${passed} pruebas correctas`)
} finally {
  rmSync(work, { recursive: true, force: true })
}
