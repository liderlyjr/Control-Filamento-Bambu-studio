import { app } from 'electron'
import { existsSync, readFileSync, writeFileSync, mkdirSync, renameSync, statSync, watchFile, unwatchFile, readdirSync, copyFileSync, unlinkSync } from 'fs'
import { join, dirname } from 'path'
import type { AppData, SyncConflict, SyncStatus } from '../shared/types'
import { mergeData, sharedView, LOCAL_SETTINGS } from '../shared/sync-merge'
import { materialPrices, typePrices } from '../shared/stats'

const DATA_FILE = join(app.getPath('userData'), 'filament-data.json')
const SYNC_CONFIG = join(app.getPath('userData'), 'sync-config.json')
/** Nombre del archivo del inventario dentro de la carpeta compartida (Google Drive, OneDrive…). */
export const SHARED_FILE_NAME = 'nuum-filamento.json'

const DEFAULT_DATA: AppData = {
  spools: [],
  printLog: [],
  customCatalog: [],
  settings: {
    printer: { ip: '', serial: '', accessCode: '', autoConnect: false },
    studioPath: '',
    lowStockThreshold: 150,
    amsAutoSync: true,
    rfidEnabled: true,
    warnBeforePrint: true,
    autoDeductOnFinish: true,
    defaultPricePerKg: 20,
    backupsEnabled: true,
    settingsVersion: 8
  }
}

let cache: AppData | null = null
/** Último contenido leído o escrito en el archivo compartido (base de la fusión). */
let base: AppData | null = null
let lastMtime = 0
let lastSync: string | undefined
let lastError: string | undefined
let watching: string | null = null
let changeListener: ((data: AppData) => void) | null = null

function normalize(raw: Partial<AppData>): AppData {
  const settings = { ...DEFAULT_DATA.settings, ...(raw.settings ?? {}) }
  // 0.0.8: el aviso de poco stock pasa de 100 g a 150 g (solo si seguía el valor de fábrica).
  if ((raw.settings?.settingsVersion ?? 0) < 8) {
    if (raw.settings?.lowStockThreshold === 100) settings.lowStockThreshold = 150
    settings.settingsVersion = 8
  }
  return { ...DEFAULT_DATA, ...raw, settings } as AppData
}

// --- Copias de seguridad y conflictos entre PCs ------------------------------------------

const BACKUP_DIR_NAME = 'copias-seguridad'
const KEEP_DAILY = 30
const KEEP_CONFLICT = 20
let conflicts: SyncConflict[] = []
let conflictListener: ((c: SyncConflict[]) => void) | null = null
const CONFLICTS_FILE = join(app.getPath('userData'), 'sync-conflicts.json')
try { if (existsSync(CONFLICTS_FILE)) conflicts = JSON.parse(readFileSync(CONFLICTS_FILE, 'utf-8')) } catch { conflicts = [] }

/** Carpeta de copias: junto al inventario compartido (en Drive) o, sin carpeta compartida, en este PC. */
export function backupFolder(): string {
  const file = getSharedFile()
  return join(file ? dirname(file) : app.getPath('userData'), BACKUP_DIR_NAME)
}

const day = (d = new Date()): string => d.toISOString().slice(0, 10)
const stampName = (d = new Date()): string => d.toISOString().slice(0, 16).replace('T', '_').replace(':', '-')

function prune(dir: string, prefix: string, keep: number): void {
  const files = readdirSync(dir).filter((f) => f.startsWith(prefix) && f.endsWith('.json')).sort()
  for (const f of files.slice(0, Math.max(0, files.length - keep))) {
    try { unlinkSync(join(dir, f)) } catch { /* en uso: se borrará la próxima vez */ }
  }
}

/** Una copia al día del inventario tal como estaba antes del primer cambio del día. */
function dailyBackup(source: string): void {
  if (cache?.settings.backupsEnabled === false || !existsSync(source)) return
  try {
    const dir = backupFolder()
    const target = join(dir, `nuum-filamento-${day()}.json`)
    if (existsSync(target)) return
    mkdirSync(dir, { recursive: true })
    copyFileSync(source, target)
    prune(dir, 'nuum-filamento-', KEEP_DAILY)
  } catch (e) { console.warn('[backup] No se pudo hacer la copia diaria:', e) }
}

/** Guarda las dos versiones cuando los dos PCs cambiaron lo mismo, para poder recuperar la descartada. */
function conflictBackup(mine: AppData, theirs: AppData, found: SyncConflict[]): string | undefined {
  try {
    const dir = backupFolder()
    mkdirSync(dir, { recursive: true })
    const file = join(dir, `conflicto-${stampName()}.json`)
    atomicWrite(file, JSON.stringify({ conflicts: found, esteEquipo: sharedView(mine), otroEquipo: sharedView(theirs) }, null, 2))
    prune(dir, 'conflicto-', KEEP_CONFLICT)
    return file
  } catch (e) { console.warn('[backup] No se pudo guardar el conflicto:', e); return undefined }
}

function recordConflicts(found: SyncConflict[], mine: AppData, theirs: AppData): void {
  if (!found.length) return
  const file = conflictBackup(mine, theirs, found)
  conflicts = [...found.map((c) => ({ ...c, backupFile: file })), ...conflicts].slice(0, 30)
  try { atomicWrite(CONFLICTS_FILE, JSON.stringify(conflicts, null, 2)) } catch { /* no crítico */ }
  conflictListener?.(found)
}

/** Avisa cuando dos PCs cambiaron a la vez la misma bobina o impresión. */
export function onConflicts(cb: (c: SyncConflict[]) => void): void {
  conflictListener = cb
}

export function clearConflicts(): void {
  conflicts = []
  try { atomicWrite(CONFLICTS_FILE, '[]') } catch { /* no crítico */ }
}

export function listBackups(): NonNullable<SyncStatus['backups']> {
  const dir = backupFolder()
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json') && (f.startsWith('nuum-filamento-') || f.startsWith('conflicto-')))
    .map((f) => {
      const st = statSync(join(dir, f))
      return { file: join(dir, f), date: st.mtime.toISOString(), size: st.size, kind: (f.startsWith('conflicto-') ? 'conflict' : 'daily') as 'daily' | 'conflict' }
    })
    .sort((a, b) => b.date.localeCompare(a.date))
}

/** Lee una copia (diaria o de conflicto; de un conflicto se toma la versión del otro equipo). */
export function readBackup(file: string, side: 'otroEquipo' | 'esteEquipo' = 'otroEquipo'): AppData {
  const raw = JSON.parse(readFileSync(file, 'utf-8'))
  return normalize(raw && raw[side] ? raw[side] : raw)
}

/** Escritura segura: primero a un temporal y luego se renombra (nunca queda un archivo a medias). */
function atomicWrite(file: string, text: string): void {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.tmp`
  writeFileSync(tmp, text, 'utf-8')
  renameSync(tmp, file)
}

function readSyncFolder(): string | null {
  try {
    if (!existsSync(SYNC_CONFIG)) return null
    const folder = JSON.parse(readFileSync(SYNC_CONFIG, 'utf-8'))?.folder
    return typeof folder === 'string' && folder ? folder : null
  } catch { return null }
}

/** Usuario de Bambu de este PC (cada usuario tiene su propia subcarpeta en la carpeta compartida). */
function currentUser(): string | null {
  const account = (cache ?? localOnly()).settings.cloud?.account?.trim()
  return account ? account : null
}

/** Nombre de carpeta válido en Windows a partir del usuario de Bambu. */
export function userFolderName(account: string): string {
  return account.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/, '') || 'usuario'
}

function fileFor(folder: string, user: string | null): string {
  return user ? join(folder, userFolderName(user), SHARED_FILE_NAME) : join(folder, SHARED_FILE_NAME)
}

/** Archivo que usaría este PC dentro de una carpeta compartida (según su usuario de Bambu). */
export function sharedFileIn(folder: string): string {
  return fileFor(folder, currentUser())
}

export function getSharedFile(): string | null {
  const folder = readSyncFolder()
  return folder ? fileFor(folder, currentUser()) : null
}

/** Los ajustes de este PC se conservan siempre al cargar un inventario del archivo compartido. */
function keepLocal(fromFile: AppData, local: AppData): AppData {
  const settings = { ...fromFile.settings }
  for (const k of LOCAL_SETTINGS) (settings as unknown as Record<string, unknown>)[k] = local.settings[k]
  return { ...fromFile, settings }
}

export function readSharedFile(file: string): { data: AppData; mtime: number } | null {
  if (!existsSync(file)) return null
  const mtime = statSync(file).mtimeMs
  return { data: normalize(JSON.parse(readFileSync(file, 'utf-8'))), mtime }
}

function writeLocal(data: AppData): void {
  if (!getSharedFile()) dailyBackup(DATA_FILE)
  try { atomicWrite(DATA_FILE, JSON.stringify(data, null, 2)) } catch (e) { console.error('No se pudo guardar la copia local:', e) }
}

function writeShared(file: string, data: AppData): void {
  dailyBackup(file)
  atomicWrite(file, JSON.stringify(sharedView(data), null, 2))
  base = data
  lastMtime = statSync(file).mtimeMs
  lastSync = new Date().toISOString()
  lastError = undefined
}

function localOnly(): AppData {
  try {
    if (existsSync(DATA_FILE)) return normalize(JSON.parse(readFileSync(DATA_FILE, 'utf-8')))
  } catch (e) { console.error('No se pudo leer el inventario local:', e) }
  return structuredClone(DEFAULT_DATA)
}

/** Combina lo que llega del archivo compartido con lo que hay en este PC. */
function absorbShared(file: string): boolean {
  let disk: { data: AppData; mtime: number } | null
  try { disk = readSharedFile(file) } catch (e) {
    // Drive puede estar escribiendo el archivo: se vuelve a intentar en la siguiente comprobación.
    lastError = 'No se pudo leer el archivo compartido (se reintentará).'
    console.warn('[sync]', e)
    return false
  }
  if (!disk || disk.mtime === lastMtime) return false
  const mine = cache ?? localOnly()
  const found: SyncConflict[] = []
  const merged = mergeData(base, mine, disk.data, found)
  recordConflicts(found, mine, disk.data)
  const changedHere = JSON.stringify(sharedView(merged)) !== JSON.stringify(sharedView(disk.data))
  cache = merged
  base = disk.data
  lastMtime = disk.mtime
  lastSync = new Date().toISOString()
  lastError = undefined
  writeLocal(merged)
  if (changedHere) writeShared(file, merged)
  return JSON.stringify(merged) !== JSON.stringify(mine)
}

function startWatching(file: string | null): void {
  if (watching && watching !== file) { unwatchFile(watching); watching = null }
  if (!file || watching === file) return
  watching = file
  watchFile(file, { interval: 3000 }, () => {
    if (absorbShared(file) && cache) changeListener?.(cache)
  })
}

/** Avisa cuando el inventario cambia desde otro PC. */
export function onExternalChange(cb: (data: AppData) => void): void {
  changeListener = cb
}

/**
 * Empieza a usar el archivo de un usuario. Si aún no existe, se crea:
 * - la primera vez (migración), con el inventario de este PC combinado con el de la 0.0.6 en la raíz;
 * - si este PC venía de otro usuario, con un inventario vacío (no se mezclan inventarios de usuarios distintos).
 */
function openUserFile(file: string, local: AppData, firstTime: boolean): void {
  const disk = readSharedFile(file)
  if (disk) {
    cache = keepLocal(disk.data, local)
    base = disk.data
    lastMtime = disk.mtime
    lastSync = new Date().toISOString()
    writeLocal(cache)
    return
  }
  let initial = local
  const folder = readSyncFolder()
  const legacy = folder ? join(folder, SHARED_FILE_NAME) : null
  if (legacy && legacy !== file && firstTime) {
    try {
      const old = readSharedFile(legacy)
      const owner = old?.data.settings.cloud?.account
      if (old && (!owner || owner === local.settings.cloud?.account)) initial = mergeData(null, local, keepLocal(old.data, local))
    } catch { /* archivo antiguo ilegible: se ignora */ }
  }
  if (!firstTime) initial = { ...local, spools: [], printLog: [], customCatalog: [] }
  cache = initial
  writeLocal(initial)
  writeShared(file, initial)
}

export function loadData(): AppData {
  if (cache) return cache
  cache = localOnly()
  const file = getSharedFile()
  if (file) {
    try {
      openUserFile(file, cache, true)
    } catch (e) {
      lastError = 'No se pudo leer el archivo compartido; se usa la copia de este PC.'
      console.error('[sync]', e)
    }
    startWatching(file)
  }
  return cache!
}

/** Precio por kilo de cada material junto al inventario: lo lee la calculadora de pedidos. */
export const MATERIALS_FILE_NAME = 'nuum-materiales.json'
function writeMaterials(sharedFile: string, data: AppData): void {
  try {
    const out = join(dirname(sharedFile), MATERIALS_FILE_NAME)
    const body = JSON.stringify({ version: 1, defaultPricePerKg: data.settings.defaultPricePerKg ?? 0, types: typePrices(data), materials: materialPrices(data) }, null, 1)
    if (existsSync(out) && readFileSync(out, 'utf-8') === body) return
    writeFileSync(out, body, 'utf-8')
  } catch (e) {
    console.error('[materiales]', e)
  }
}

export function saveData(data: AppData): void {
  const prev = cache
  cache = data
  if (prev && JSON.stringify(prev) === JSON.stringify(data)) return
  writeLocal(data)
  const file = getSharedFile()
  if (!file) return
  if (watching && watching !== file) {
    // Cambió el usuario de Bambu en este PC: se pasa a su carpeta.
    const prevUser = prev?.settings.cloud?.account
    try {
      base = null
      lastMtime = 0
      openUserFile(file, data, !prevUser)
      startWatching(file)
      if (cache) changeListener?.(cache)
    } catch (e) {
      lastError = 'No se pudo abrir la carpeta de este usuario; los cambios están a salvo en este PC.'
      console.error('[sync]', e)
    }
    return
  }
  try {
    // Si el otro PC guardó mientras tanto, primero se combina para no pisar sus cambios.
    const changedOutside = existsSync(file) && statSync(file).mtimeMs !== lastMtime
    if (changedOutside && absorbShared(file)) { if (cache) changeListener?.(cache); return }
    writeShared(file, cache)
    writeMaterials(file, cache)
  } catch (e) {
    lastError = 'No se pudo guardar en la carpeta compartida; los cambios están a salvo en este PC.'
    console.error('[sync]', e)
  }
}

export function getDataFilePath(): string {
  return getSharedFile() ?? DATA_FILE
}

export function getSyncStatus(): SyncStatus {
  const folder = readSyncFolder()
  const user = currentUser()
  let backups: SyncStatus['backups'] = []
  try { backups = listBackups() } catch { backups = [] }
  return { folder: folder ?? undefined, file: folder ? fileFor(folder, user) : undefined, user: user ?? undefined, lastSync, error: lastError, backupFolder: backupFolder(), backups, conflicts }
}

/** Activa (o desactiva, con null) la carpeta compartida usando "data" como inventario inicial. */
export function setSyncFolder(folder: string | null, data: AppData): void {
  if (folder) atomicWrite(SYNC_CONFIG, JSON.stringify({ folder }, null, 2))
  else atomicWrite(SYNC_CONFIG, JSON.stringify({}, null, 2))
  cache = data
  base = null
  lastMtime = 0
  lastSync = undefined
  lastError = undefined
  writeLocal(data)
  const file = getSharedFile()
  if (file) writeShared(file, data)
  startWatching(file)
}

/** Vuelve a una copia: la versión actual se guarda antes como copia del día por si acaso. */
export function restoreBackup(file: string): AppData {
  const current = cache ?? loadData()
  const restored = keepLocal(readBackup(file), current)
  const dir = backupFolder()
  mkdirSync(dir, { recursive: true })
  atomicWrite(join(dir, `nuum-filamento-${day()}-antes-de-restaurar-${stampName().slice(11)}.json`), JSON.stringify(sharedView(current), null, 2))
  cache = restored
  writeLocal(restored)
  const shared = getSharedFile()
  if (shared) writeShared(shared, restored)
  return restored
}
