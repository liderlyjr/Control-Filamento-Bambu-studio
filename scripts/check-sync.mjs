// Prueba del inventario compartido entre dos PCs (carpeta sincronizada), sin abrir la app.
//   npm run check:sync
import { build } from 'esbuild'
import { mkdtempSync, rmSync, readFileSync, readdirSync, writeFileSync, existsSync } from 'fs'
import { tmpdir } from 'os'
import { join, dirname } from 'path'
import { fileURLToPath, pathToFileURL } from 'url'
import assert from 'assert/strict'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const work = mkdtempSync(join(tmpdir(), 'nuum-sync-'))
const stub = join(work, 'electron-stub.mjs')
writeFileSync(stub, 'export const app = { getPath: () => globalThis.__USERDATA__ }\n')
async function pc(name) {
  const out = join(work, `store-${name}.mjs`)
  await build({ entryPoints: [join(root, 'src/main/store.ts')], bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'silent', alias: { electron: stub } })
  globalThis.__USERDATA__ = join(work, name)
  return import(pathToFileURL(out).href)
}
const now = (min) => new Date(Date.UTC(2026, 11, 14, 18, min)).toISOString()
const spool = (id, color, rem, min = 0) => ({ id, brand: 'Bambu Lab', material: 'PLA Basic', type: 'PLA', colorName: color, colorHex: '#000000', netWeightG: 1000, remainingG: rem, opened: true, createdAt: now(0), updatedAt: now(min) })
const empty = (spools = [], studioPath = '') => ({ spools, printLog: [], customCatalog: [], settings: { printer: { ip: '', serial: '', accessCode: '', autoConnect: false }, studioPath, lowStockThreshold: 100, amsAutoSync: true, rfidEnabled: true } })
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
let passed = 0
const ok = (t) => { passed++; console.log('  ✓ ' + t) }

const folder = join(work, 'Drive', '@INVENTARIO FILAMENTO')
const file = join(folder, 'nuum-filamento.json')
const A = await pc('pcA')
const B = await pc('pcB')

try {
  A.saveData(empty([spool('s1', 'Black', 820), spool('s2', 'Jade White', 430)], 'C:\\\\StudioA'))
  A.setSyncFolder(folder, A.loadData())
  const shared = JSON.parse(readFileSync(file, 'utf-8'))
  assert.equal(shared.spools.length, 2)
  assert.equal(shared.settings.studioPath, undefined)
  assert.ok(!readdirSync(folder).some((f) => f.endsWith('.tmp')))
  ok('PC 1 activa la carpeta: se crea el archivo compartido, sin temporales y sin sus ajustes locales')

  B.saveData(empty([], 'D:\\\\StudioB'))
  const fromFolder = B.readSharedFile(file).data
  B.setSyncFolder(folder, { ...fromFolder, settings: { ...fromFolder.settings, studioPath: 'D:\\\\StudioB' } })
  assert.deepEqual(B.loadData().spools.map((s) => s.id), ['s1', 's2'])
  assert.equal(B.loadData().settings.studioPath, 'D:\\\\StudioB')
  ok('PC 2 elige la misma carpeta y ve las mismas bobinas, conservando su ruta de Bambu Studio')

  let notified = null
  B.onExternalChange((d) => { notified = d })
  await wait(50)
  A.saveData({ ...A.loadData(), spools: [...A.loadData().spools, spool('s3', 'Red', 1000, 5)] })
  for (let i = 0; i < 30 && !notified; i++) await wait(200)
  assert.ok(notified, 'el PC 2 no recibió el cambio')
  assert.deepEqual(notified.spools.map((s) => s.id).sort(), ['s1', 's2', 's3'])
  ok('Lo que se añade en el PC 1 aparece solo en el PC 2 (vigilancia del archivo)')

  // Cambios a la vez en los dos PCs, antes de que el otro los lea.
  const a = A.loadData()
  const b = B.loadData()
  A.saveData({ ...a, spools: a.spools.filter((s) => s.id !== 's1') })
  await wait(20)
  B.saveData({ ...b, spools: b.spools.map((s) => s.id === 's2' ? { ...s, remainingG: 400, updatedAt: now(10) } : s) })
  const merged = JSON.parse(readFileSync(file, 'utf-8'))
  assert.deepEqual(merged.spools.map((s) => s.id).sort(), ['s2', 's3'])
  assert.equal(merged.spools.find((s) => s.id === 's2').remainingG, 400)
  ok('Borrar en un PC y editar en el otro a la vez: se respetan los dos cambios')

  const a2 = A.loadData()
  for (let i = 0; i < 30 && a2 === A.loadData(); i++) await wait(200)
  const a3 = A.loadData()
  A.saveData({ ...a3, spools: a3.spools.map((s) => s.id === 's3' ? { ...s, remainingG: 900, updatedAt: now(20) } : s) })
  const b3 = B.loadData()
  B.saveData({ ...b3, spools: b3.spools.map((s) => s.id === 's3' ? { ...s, remainingG: 950, updatedAt: now(15) } : s) })
  assert.equal(JSON.parse(readFileSync(file, 'utf-8')).spools.find((s) => s.id === 's3').remainingG, 900)
  ok('La misma bobina editada en los dos PCs: gana el cambio más reciente')

  const stB = B.getSyncStatus()
  assert.ok(stB.conflicts.some((c) => c.id === 's3' && c.kept === 'other-pc' && /950 g → 900 g/.test(c.detail)), 'falta el aviso de conflicto')
  const conflictCopy = stB.backups.find((b) => b.kind === 'conflict')
  assert.ok(conflictCopy, 'falta la copia del conflicto')
  const saved = JSON.parse(readFileSync(conflictCopy.file, 'utf-8'))
  assert.equal(saved.esteEquipo.spools.find((s) => s.id === 's3').remainingG, 950)
  assert.ok(stB.backups.some((b) => b.kind === 'daily'), 'falta la copia diaria')
  assert.equal(stB.backupFolder, join(folder, 'copias-seguridad'))
  ok('Conflicto: el PC 2 recibe el aviso y su versión descartada (950 g) queda guardada; hay copia diaria en Drive')

  const ids = (d) => d.spools.map((s) => s.id).sort().join(',')
  const before = ids(A.loadData())
  const daily = A.getSyncStatus().backups.find((b) => b.kind === 'daily')
  const restored = A.restoreBackup(daily.file)
  assert.notEqual(ids(restored), before)
  assert.ok(A.getSyncStatus().backups.some((b) => /antes-de-restaurar/.test(b.file)))
  assert.equal(ids(JSON.parse(readFileSync(file, 'utf-8'))), ids(restored))
  A.restoreBackup(A.getSyncStatus().backups.find((b) => /antes-de-restaurar/.test(b.file)).file)
  assert.equal(ids(A.loadData()), before)
  ok('Restaurar una copia: se aplica al archivo compartido y se puede deshacer con la copia «antes de restaurar»')

  writeFileSync(file, '{"spools": [')
  const b4 = B.loadData()
  B.saveData({ ...b4, spools: [...b4.spools, spool('s4', 'Cyan', 1000, 30)] })
  assert.ok(B.loadData().spools.some((s) => s.id === 's4'))
  assert.ok(existsSync(join(work, 'pcB', 'filament-data.json')))
  ok('Archivo compartido a medio escribir: no se rompe nada y el cambio queda guardado en el PC')

  B.setSyncFolder(null, B.loadData())
  assert.equal(B.getSyncStatus().folder, undefined)
  ok('Dejar de sincronizar vuelve a "solo este PC" con los datos intactos')

  // Una carpeta por usuario de Bambu
  const users = join(work, 'Drive2')
  const withUser = (d, account) => ({ ...d, settings: { ...d.settings, cloud: account ? { account, token: 't', region: 'global' } : undefined } })
  const C = await pc('pcC')
  const D = await pc('pcD')
  const E = await pc('pcE')
  // 0.0.6: archivo común en la raíz, sin usuario
  writeFileSync(join(work, 'legacy.json'), '')
  C.saveData(empty([spool('ana1', 'Black', 500)]))
  C.setSyncFolder(users, C.loadData())
  assert.ok(existsSync(join(users, 'nuum-filamento.json')))
  C.saveData(withUser(C.loadData(), 'ana@correo.com'))
  const anaFile = join(users, 'ana@correo.com', 'nuum-filamento.json')
  assert.ok(existsSync(anaFile))
  assert.deepEqual(JSON.parse(readFileSync(anaFile, 'utf-8')).spools.map((s) => s.id), ['ana1'])
  assert.equal(JSON.parse(readFileSync(anaFile, 'utf-8')).settings.cloud, undefined)
  ok('Usuarios: al iniciar sesión se crea su subcarpeta con su inventario (y la sesión no se copia al archivo)')

  D.saveData(withUser(empty([spool('luis1', 'Teal', 800)]), 'luis'))
  D.setSyncFolder(users, D.loadData())
  assert.ok(existsSync(join(users, 'luis', 'nuum-filamento.json')))
  assert.deepEqual(JSON.parse(readFileSync(anaFile, 'utf-8')).spools.map((s) => s.id), ['ana1'])
  ok('Usuarios: otro usuario en la misma carpeta tiene su propio archivo y no toca el de Ana')

  E.saveData(withUser(empty([]), 'ana@correo.com'))
  const fromAna = E.readSharedFile(E.sharedFileIn(users)).data
  E.setSyncFolder(users, { ...fromAna, settings: E.loadData().settings })
  assert.deepEqual(E.loadData().spools.map((s) => s.id), ['ana1'])
  ok('Usuarios: Ana en otro PC ve su mismo inventario')

  let seen = null
  E.onExternalChange((d) => { seen = d })
  E.saveData(withUser(E.loadData(), 'luis'))
  assert.deepEqual(E.loadData().spools.map((s) => s.id), ['luis1'])
  E.saveData(withUser(E.loadData(), 'ana@correo.com'))
  assert.deepEqual(E.loadData().spools.map((s) => s.id), ['ana1'])
  assert.ok(seen)
  ok('Usuarios: cambiar de usuario en un PC carga el inventario de ese usuario, sin mezclarlos')

  // AMS automático
  const amsOut = join(work, 'ams.mjs')
  await build({ entryPoints: [join(root, 'src/shared/ams-sync.ts')], bundle: true, platform: 'node', format: 'esm', outfile: amsOut, logLevel: 'silent' })
  const { syncAmsSpools } = await import(pathToFileURL(amsOut).href)
  const sp = (id, type, hex, extra = {}) => ({ ...spool(id, id, 1000), type, colorHex: hex, amsUnit: null, amsSlot: null, opened: false, ...extra })
  const inv = [sp('negro', 'PLA', '#000000', { opened: true, remainingG: 700 }), sp('blanco', 'PLA', '#FFFFFF'), sp('rojo', 'PETG', '#C12E1F', { amsUnit: 0, amsSlot: 3 }), sp('rfid', 'PLA', '#00AE42', { rfidUid: 'ABC' })]
  const trays = [
    { unit: 0, slot: 0, empty: false, type: 'PLA', colorHex: '#050505', remainPercent: -1 },
    { unit: 0, slot: 1, empty: false, type: 'PLA', colorHex: '#00AE42', rfidUid: 'ABC', remainPercent: 40 },
    { unit: 0, slot: 2, empty: false, type: 'PLA', colorHex: '#FF6A13', remainPercent: -1 },
    { unit: 0, slot: 3, empty: true }
  ]
  const r = syncAmsSpools(inv, trays, true, now(40))
  const by = Object.fromEntries(r.spools.map((s) => [s.id, s]))
  assert.equal(by.negro.amsSlot, 0)
  assert.equal(by.rfid.amsSlot, 1)
  assert.equal(by.rfid.remainingG, 400)
  assert.equal(by.rojo.amsSlot, null)
  assert.equal(by.blanco.amsSlot, null)
  assert.deepEqual(r.unknown.map((t) => t.slot), [2])
  ok('AMS: reconoce cada ranura por RFID o por tipo y color, actualiza gramos con RFID y saca la bobina retirada')
  assert.equal(syncAmsSpools(r.spools, trays, true, now(41)).changed, false)
  ok('AMS: sin cambios en la impresora no se reescribe el inventario')

  // El AMS dice 100 % (no sabe cuánto queda): manda el inventario, no se vuelve a 1000 g.
  const usada = [sp('verde', 'PLA', '#00AE42', { opened: true, remainingG: 620, rfidUid: 'CARA-A' })]
  const r100 = syncAmsSpools(usada, [{ unit: 0, slot: 0, empty: false, type: 'PLA', colorHex: '#00AE42', rfidUid: 'CARA-A', remainPercent: 100 }], true, now(42))
  assert.equal(r100.spools[0].remainingG, 620)
  assert.equal(r100.spools[0].amsSlot, 0)
  // Un % útil pero mayor que lo que queda en el inventario tampoco sube los gramos.
  assert.equal(syncAmsSpools(usada, [{ unit: 0, slot: 0, empty: false, type: 'PLA', colorHex: '#00AE42', rfidUid: 'CARA-A', remainPercent: 80 }], true, now(42)).spools[0].remainingG, 620)
  ok('AMS: un 100 % (o más de lo que queda) no pisa los gramos del inventario')

  // Bobina Bambu girada: el AMS lee el chip de la otra cara. Se reconoce la misma bobina (no sale como nueva).
  const rGiro = syncAmsSpools(usada, [{ unit: 0, slot: 2, empty: false, type: 'PLA', colorHex: '#00AE42', rfidUid: 'CARA-B', spoolUuid: 'SERIE1', remainPercent: 100 }], true, now(43))
  assert.equal(rGiro.unknown.length, 0)
  assert.equal(rGiro.spools[0].amsSlot, 2)
  assert.equal(rGiro.spools[0].remainingG, 620)
  assert.equal(rGiro.spools[0].rfidSpool, 'SERIE1')
  assert.deepEqual(rGiro.spools[0].rfidTags, ['CARA-B'])
  const fuera = rGiro.spools.map((s) => ({ ...s, amsUnit: null, amsSlot: null }))
  const rOtraCara = syncAmsSpools(fuera, [{ unit: 0, slot: 1, empty: false, type: 'PLA', colorHex: '#00AE42', rfidUid: 'CARA-A', spoolUuid: 'SERIE1', remainPercent: 55 }], true, now(44))
  assert.equal(rOtraCara.spools[0].amsSlot, 1)
  assert.equal(rOtraCara.spools[0].remainingG, 550)
  ok('AMS: reconoce la bobina Bambu lea la cara que lea (tray_uuid) y conserva los gramos')

  // Entre una precintada y una abierta del mismo color, se asigna la abierta.
  const dos = [sp('nueva', 'PLA', '#FFFFFF'), sp('abierta', 'PLA', '#FFFFFF', { opened: true, remainingG: 300 })]
  const rDos = syncAmsSpools(dos, [{ unit: 0, slot: 0, empty: false, type: 'PLA', colorHex: '#FAFAFA', rfidUid: 'X', remainPercent: 100 }], true, now(45))
  assert.equal(rDos.spools.find((s) => s.id === 'abierta').amsSlot, 0)
  assert.equal(rDos.spools.find((s) => s.id === 'abierta').remainingG, 300)
  ok('AMS: con dos bobinas iguales usa la abierta, no la nueva de 1000 g')
} finally {
  rmSync(work, { recursive: true, force: true })
}
console.log(`\n${passed} pruebas de sincronización y AMS correctas.`)
process.exit(0)
