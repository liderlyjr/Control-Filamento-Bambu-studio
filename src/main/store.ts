import { app } from 'electron'
import { existsSync, readFileSync, writeFileSync, mkdirSync, renameSync, statSync, watchFile, unwatchFile } from 'fs'
import { join, dirname } from 'path'
import type { AppData, SyncStatus } from '../shared/types'
import { mergeData, sharedView } from '../shared/sync-merge'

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
    lowStockThreshold: 100,
    amsAutoSync: true,
    rfidEnabled: true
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
  return { ...DEFAULT_DATA, ...raw, settings: { ...DEFAULT_DATA.settings, ...(raw.settings ?? {}) } } as AppData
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

export function getSharedFile(): string | null {
  const folder = readSyncFolder()
  return folder ? join(folder, SHARED_FILE_NAME) : null
}

export function readSharedFile(file: string): { data: AppData; mtime: number } | null {
  if (!existsSync(file)) return null
  const mtime = statSync(file).mtimeMs
  return { data: normalize(JSON.parse(readFileSync(file, 'utf-8'))), mtime }
}

function writeLocal(data: AppData): void {
  try { atomicWrite(DATA_FILE, JSON.stringify(data, null, 2)) } catch (e) { console.error('No se pudo guardar la copia local:', e) }
}

function writeShared(file: string, data: AppData): void {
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
  const merged = mergeData(base, mine, disk.data)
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

export function loadData(): AppData {
  if (cache) return cache
  cache = localOnly()
  const file = getSharedFile()
  if (file) {
    try {
      const disk = readSharedFile(file)
      if (disk) {
        // El archivo compartido manda; los ajustes propios de este PC se conservan.
        cache = { ...disk.data, settings: { ...disk.data.settings, studioPath: cache.settings.studioPath } }
        base = disk.data
        lastMtime = disk.mtime
        lastSync = new Date().toISOString()
        writeLocal(cache)
      } else {
        writeShared(file, cache)
      }
    } catch (e) {
      lastError = 'No se pudo leer el archivo compartido; se usa la copia de este PC.'
      console.error('[sync]', e)
    }
    startWatching(file)
  }
  return cache!
}

export function saveData(data: AppData): void {
  const prev = cache
  cache = data
  if (prev && JSON.stringify(prev) === JSON.stringify(data)) return
  writeLocal(data)
  const file = getSharedFile()
  if (!file) return
  try {
    // Si el otro PC guardó mientras tanto, primero se combina para no pisar sus cambios.
    const changedOutside = existsSync(file) && statSync(file).mtimeMs !== lastMtime
    if (changedOutside && absorbShared(file)) { if (cache) changeListener?.(cache); return }
    writeShared(file, cache)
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
  return { folder: folder ?? undefined, file: folder ? join(folder, SHARED_FILE_NAME) : undefined, lastSync, error: lastError }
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
