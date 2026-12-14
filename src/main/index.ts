import { app, shell, BrowserWindow, ipcMain, dialog, Menu } from 'electron'
import { autoUpdater } from 'electron-updater'
import { join } from 'path'
import { writeFileSync, mkdirSync, existsSync } from 'fs'
import { loadData, saveData, getDataFilePath, getSyncStatus, setSyncFolder, readSharedFile, onExternalChange, SHARED_FILE_NAME } from './store'
import { mergeData } from '../shared/sync-merge'
import { readStudioProfiles, findStudioPath } from './studio'
import { connectPrinter, connectCloud, disconnectPrinter, getAmsState, onAmsState, refreshPrinter } from './printer'
import { discoverPrinters } from './discover'
import { cloudLogin, cloudLoginCode, cloudTasks, cloudUid, cloudDevices } from './cloud'
import { mwSearch, mwColors, mwSearchBrowser } from './makerworld'
import { SEED_CATALOG } from '../shared/catalog'
import { getRemoteCatalog, getRemoteCatalogStatus, syncRemoteCatalog } from './remote-catalog'
import { isKnownFilament, filamentKey, spoolFromCatalog, normalizeHex } from '../shared/filament-match'
import type { AppData, CatalogBrand, CloudTask, PrintLogEntry, PrinterSettings, Spool } from '../shared/types'

let mainWindow: BrowserWindow | null = null
let updateCheckInProgress = false

async function checkForAppUpdates(manual = false): Promise<void> {
  if (!app.isPackaged || updateCheckInProgress) return
  updateCheckInProgress = true
  try {
    const result = await autoUpdater.checkForUpdates()
    if (!result || result.isUpdateAvailable === false) {
      if (manual && mainWindow) {
        await dialog.showMessageBox(mainWindow, { type: 'info', title: 'Actualizaciones', message: 'Ya tienes la última versión de Nuum Lab · Control de Filamento.' })
      }
    }
  } catch (error) {
    console.error('[updater] No se pudo comprobar si hay actualizaciones:', error)
    if (manual && mainWindow) {
      await dialog.showMessageBox(mainWindow, { type: 'warning', title: 'Actualizaciones', message: 'No se pudo comprobar si hay actualizaciones. Revisa tu conexión a Internet.' })
    }
  } finally {
    updateCheckInProgress = false
  }
}

autoUpdater.autoDownload = false
autoUpdater.autoInstallOnAppQuit = true
autoUpdater.on('update-available', async (info) => {
  if (!mainWindow) return
  const answer = await dialog.showMessageBox(mainWindow, {
    type: 'info',
    title: 'Actualización disponible',
    message: `Hay una nueva versión (${info.version}) de Nuum Lab · Control de Filamento.`,
    detail: '¿Quieres descargarla ahora? Tus datos, inventario y ajustes se conservarán.',
    buttons: ['Descargar', 'Más tarde'],
    defaultId: 0,
    cancelId: 1
  })
  if (answer.response === 0) {
    try { await autoUpdater.downloadUpdate() }
    catch (error) { console.error('[updater] Error descargando actualización:', error) }
  }
})
autoUpdater.on('update-downloaded', async (info) => {
  if (!mainWindow) return
  const answer = await dialog.showMessageBox(mainWindow, {
    type: 'info',
    title: 'Actualización lista',
    message: `La versión ${info.version} ya está descargada.`,
    detail: 'Reinicia la aplicación para completar la instalación.',
    buttons: ['Reiniciar ahora', 'Después'],
    defaultId: 0,
    cancelId: 1
  })
  if (answer.response === 0) autoUpdater.quitAndInstall()
})
autoUpdater.on('error', (error) => console.error('[updater] Error:', error))


/** Empareja el color/tipo de una impresión Cloud con la bobina más probable del inventario. */
function matchCloudSpool(filament: { type?: string; color?: string }, spools: Spool[]): Spool | null {
  const active = spools.filter((s) => !s.archived && s.remainingG > 0)
  if (!active.length) return null
  const typed = filament.type
    ? active.filter((s) => s.type.toLowerCase() === filament.type!.toLowerCase())
    : active
  const candidates = typed.length ? typed : active
  // Un filamento que no está en el inventario no se descuenta de otra bobina.
  if (!isKnownFilament(filament, spools)) return null
  const rgb = (hex?: string): [number, number, number] | null => {
    if (!hex) return null
    const c = hex.replace('#', '')
    if (c.length < 6) return null
    return [parseInt(c.slice(0, 2), 16), parseInt(c.slice(2, 4), 16), parseInt(c.slice(4, 6), 16)]
  }
  const target = rgb(filament.color)
  if (!target) return candidates[0]
  let best: Spool | null = null
  let distance = Infinity
  for (const spool of candidates) {
    const color = rgb(spool.colorHex)
    if (!color) continue
    const d = Math.sqrt((color[0] - target[0]) ** 2 + (color[1] - target[1]) ** 2 + (color[2] - target[2]) ** 2)
    if (d < distance) { distance = d; best = spool }
  }
  return best ?? candidates[0]
}

function buildCatalog(): CatalogBrand[] {
  const data = loadData()
  // El catálogo comunitario amplía el catálogo semilla; los colores propios siempre se conservan.
  const merged = new Map<string, CatalogBrand>()
  const addBrand = (brand: CatalogBrand): void => {
    const key = brand.id || brand.brand.trim().toLowerCase()
    const nameKey = brand.brand.trim().toLowerCase()
    const existingEntry = [...merged.entries()].find(([id, value]) => id === key || value.brand.trim().toLowerCase() === nameKey)
    if (!existingEntry) {
      merged.set(key, { ...brand, materials: brand.materials.map((material) => ({ ...material, colors: [...material.colors] })) })
      return
    }
    const existing = existingEntry[1]
    for (const incoming of brand.materials) {
      const material = existing.materials.find((item) => item.material.trim().toLowerCase() === incoming.material.trim().toLowerCase() && item.type.trim().toLowerCase() === incoming.type.trim().toLowerCase())
      if (!material) { existing.materials.push({ ...incoming, colors: [...incoming.colors] }); continue }
      for (const color of incoming.colors) {
        if (!material.colors.some((item) => item.name.toLowerCase() === color.name.toLowerCase() && item.hex.toLowerCase() === color.hex.toLowerCase())) material.colors.push(color)
      }
    }
  }
  for (const brand of SEED_CATALOG) addBrand(brand)
  for (const brand of getRemoteCatalog()) addBrand(brand)
  for (const brand of data.customCatalog ?? []) addBrand(brand)
  return [...merged.values()].sort((a, b) => a.brand.localeCompare(b.brand))
}

/** Pregunta si añadir al inventario los filamentos de las impresiones nuevas que no están en él. */
async function addUnknownFilaments(data: AppData, tasks: CloudTask[]): Promise<AppData> {
  const unknown = new Map<string, { type?: string; color?: string; task: string }>()
  for (const task of tasks) {
    for (const f of task.filaments ?? []) {
      if (!isKnownFilament(f, data.spools) && !unknown.has(filamentKey(f))) unknown.set(filamentKey(f), { ...f, task: task.title })
    }
  }
  if (!unknown.size || !mainWindow || mainWindow.isDestroyed()) return data
  const catalog = buildCatalog()
  const proposals = [...unknown.values()].map((u) => ({ u, spool: spoolFromCatalog(u, catalog) }))
  const lines = proposals.map(({ u, spool }) => `• ${spool.brand} ${spool.material} · ${spool.colorName} (${spool.type} ${normalizeHex(u.color)}) — «${u.task}»`)
  const one = proposals.length === 1
  const answer = await dialog.showMessageBox(mainWindow, {
    type: 'question',
    title: one ? 'Filamento nuevo detectado' : 'Filamentos nuevos detectados',
    message: one
      ? 'La impresión usó un filamento que no está en tu inventario.'
      : `Las impresiones usaron ${proposals.length} filamentos que no están en tu inventario.`,
    detail: `${lines.join('\n')}\n\n¿Deseas agregar${one ? 'lo' : 'los'} al inventario? Se descontará de la bobina nueva lo que gastó la impresión.`,
    buttons: [one ? 'Sí, agregarlo' : 'Sí, agregarlos', 'No'],
    defaultId: 0,
    cancelId: 1,
    noLink: true
  })
  if (answer.response !== 0) return data
  const now = new Date().toISOString()
  const added: Spool[] = proposals.map(({ spool }) => ({
    ...spool,
    id: Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4),
    createdAt: now,
    updatedAt: now
  }))
  return { ...data, spools: [...added, ...data.spools] }
}

function importStartupCloudTasks(data: AppData, tasks: CloudTask[]): AppData {
  const spools = [...data.spools]
  const printLog = [...data.printLog]
  const imported = new Set(printLog.map((entry) => entry.cloudId).filter(Boolean))
  const now = new Date().toISOString()
  for (const task of tasks) {
    if (imported.has(task.id)) continue
    const filaments: CloudTask['filaments'] = task.filaments?.length ? task.filaments : [{ grams: task.grams }]
    const deductions: { spoolId: string; grams: number }[] = []
    const details: string[] = []
    let totalGrams = 0
    for (const filament of filaments) {
      const grams = Math.max(0, Math.round(
        typeof filament.grams === 'number' && filament.grams > 0
          ? filament.grams
          : filaments.length === 1 ? task.grams : 0
      ))
      totalGrams += grams
      if (filament.type || filament.color) details.push([filament.type, filament.color].filter(Boolean).join(' '))
      const spool = matchCloudSpool({ type: filament.type, color: filament.color }, spools)
      if (spool && grams > 0) {
        deductions.push({ spoolId: spool.id, grams })
        const index = spools.findIndex((s) => s.id === spool.id)
        if (index >= 0) {
          spools[index] = {
            ...spools[index],
            remainingG: Math.max(0, Math.round(spools[index].remainingG - grams)),
            opened: true,
            updatedAt: now
          }
        }
      }
    }
    const entry: PrintLogEntry = {
      id: Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4),
      cloudId: task.id,
      date: task.date || now,
      taskName: task.title,
      grams: totalGrams,
      source: 'cloud',
      counted: true,
      deductions: deductions.length ? deductions : undefined,
      spoolId: deductions.length === 1 ? deductions[0].spoolId : undefined,
      detail: details.length ? details.join(', ') : undefined,
      device: task.device,
      imageUrl: task.imageUrl
    }
    printLog.push(entry)
    imported.add(task.id)
  }
  printLog.sort((a, b) => +new Date(b.date) - +new Date(a.date))
  return { ...data, spools, printLog }
}

/** Consulta Bambu Cloud al iniciar y pregunta qué hacer con las impresiones nuevas. */
async function syncCloudHistoryOnStartup(): Promise<void> {
  const data = loadData()
  const cloud = data.settings.cloud
  if (!cloud?.token) return
  try {
    const result = await cloudTasks(cloud.token, cloud.region)
    if (!result.ok || !result.tasks?.length) {
      if (!result.ok) console.warn('[cloud-history] No se pudo actualizar el historial:', result.error)
      return
    }
    const importedIds = new Set(data.printLog.map((entry) => entry.cloudId).filter(Boolean))
    const ignoredIds = new Set(data.settings.cloudHistoryIgnoredIds ?? [])
    const fresh = result.tasks.filter((task) => !importedIds.has(task.id) && !ignoredIds.has(task.id))
    if (!fresh.length) return

    if (data.settings.cloudHistoryAutoImport) {
      saveData(importStartupCloudTasks(await addUnknownFilaments(data, fresh), fresh))
      return
    }
    if (!mainWindow || mainWindow.isDestroyed()) return
    const preview = fresh.slice(0, 4).map((task) => `• ${task.title}`).join('\n')
    const more = fresh.length > 4 ? `\n…y ${fresh.length - 4} más` : ''
    const answer = await dialog.showMessageBox(mainWindow, {
      type: 'info',
      title: fresh.length === 1 ? 'Nueva impresión detectada' : 'Nuevas impresiones detectadas',
      message: fresh.length === 1
        ? 'Bambu Cloud ha detectado una impresión nueva.'
        : `Bambu Cloud ha detectado ${fresh.length} impresiones nuevas.`,
      detail: `${preview}${more}\n\n¿Quieres agregarlas al historial y actualizar el consumo de tus bobinas?`,
      buttons: ['Agregar ahora', 'No agregar', 'Siempre automáticamente'],
      defaultId: 0,
      cancelId: 1,
      noLink: true
    })
    if (answer.response === 0) {
      saveData(importStartupCloudTasks(await addUnknownFilaments(data, fresh), fresh))
    } else if (answer.response === 1) {
      const nextIgnored = [...(data.settings.cloudHistoryIgnoredIds ?? []), ...fresh.map((task) => task.id)]
      saveData({ ...data, settings: { ...data.settings, cloudHistoryIgnoredIds: [...new Set(nextIgnored)].slice(-300) } })
    } else if (answer.response === 2) {
      const updated = importStartupCloudTasks(await addUnknownFilaments({
        ...data,
        settings: { ...data.settings, cloudHistoryAutoImport: true }
      }, fresh), fresh)
      saveData(updated)
    }
  } catch (error) {
    console.error('[cloud-history] Error al actualizar el historial:', error)
  }
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 1000,
    minHeight: 680,
    show: false,
    backgroundColor: '#f4efe6',
    autoHideMenuBar: true,
    title: 'Nuum Lab · Control de Filamento',
    // In dev, point the taskbar/window icon at the generated PNG (packaged builds use the embedded exe icon)
    icon: app.isPackaged ? undefined : join(__dirname, '../../build/icon.png'),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false
    }
  })

  mainWindow.on('ready-to-show', () => mainWindow?.show())
  mainWindow.on('closed', () => {
    mainWindow = null
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

// AMS durumunu renderer'a aktif olarak ilet (pencere yıkıldıysa gönderme — kapanışta crash olmasın)
onAmsState((state) => {
  if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isDestroyed()) {
    mainWindow.webContents.send('ams:state', state)
  }
})

function registerIpc(): void {
  ipcMain.handle('app:checkUpdates', () => checkForAppUpdates(true))
  ipcMain.handle('data:get', () => loadData())

  ipcMain.handle('data:save', (_e, data: AppData) => {
    saveData(data)
    return true
  })

  ipcMain.handle('catalog:get', () => buildCatalog())
  ipcMain.handle('catalog:getStatus', () => getRemoteCatalogStatus())
  ipcMain.handle('catalog:sync', (_e, force = false) => syncRemoteCatalog(Boolean(force)))

  ipcMain.handle('studio:getProfiles', (_e, path?: string) => {
    return readStudioProfiles(path)
  })

  ipcMain.handle('studio:autoPath', () => findStudioPath())

  ipcMain.handle('studio:pickPath', async () => {
    if (!mainWindow) return null
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Bambu Studio klasörünü seç',
      properties: ['openDirectory']
    })
    return res.canceled ? null : res.filePaths[0]
  })

  ipcMain.handle('printer:scan', () => discoverPrinters())
  ipcMain.handle('printer:connect', (_e, settings: PrinterSettings) => connectPrinter(settings))

  // Bambu Cloud üzerinden bağlan (herhangi bir ağdan; LAN gerekmez)
  ipcMain.handle('printer:connectCloud', async (_e, serial: string) => {
    const { cloud } = loadData().settings
    if (!cloud?.token) return { ok: false, error: 'Önce Bambu Cloud girişi yapın' }
    if (!serial) return { ok: false, error: 'Yazıcı seçilmedi' }
    const uidRes = await cloudUid(cloud.token, cloud.region)
    if (!uidRes.ok || !uidRes.uid) return { ok: false, error: uidRes.error ?? 'Kullanıcı kimliği alınamadı' }
    return connectCloud({ serial, uid: uidRes.uid, token: cloud.token, region: cloud.region })
  })

  // Bambu Cloud'a bağlı yazıcıları listele
  ipcMain.handle('printer:cloudDevices', () => {
    const { cloud } = loadData().settings
    if (!cloud?.token) return { ok: false, error: 'Önce Bambu Cloud girişi yapın' }
    return cloudDevices(cloud.token, cloud.region)
  })
  ipcMain.handle('printer:disconnect', () => {
    disconnectPrinter()
    return true
  })
  ipcMain.handle('printer:state', () => getAmsState())
  ipcMain.handle('printer:refresh', () => {
    refreshPrinter()
    return true
  })

  ipcMain.handle('cloud:login', (_e, account: string, password: string, region: 'global' | 'china') =>
    cloudLogin(account, password, region)
  )
  ipcMain.handle('cloud:loginCode', (_e, account: string, code: string, region: 'global' | 'china') =>
    cloudLoginCode(account, code, region)
  )
  ipcMain.handle('cloud:tasks', (_e, token: string, region: 'global' | 'china') => cloudTasks(token, region))

  // MakerWorld (renk uyumlu proje bulucu) — stored cloud token kullanır
  ipcMain.handle('mw:search', (_e, opts: { q?: string; navKey?: string; offset?: number; limit?: number }) => {
    const { cloud } = loadData().settings
    if (!cloud?.token) return { ok: false, error: 'Önce Bambu Cloud girişi yapın' }
    return mwSearch(cloud.token, opts)
  })
  ipcMain.handle('mw:colors', (_e, id: number) => {
    const { cloud } = loadData().settings
    if (!cloud?.token) return { ok: false, error: 'Önce Bambu Cloud girişi yapın' }
    return mwColors(cloud.token, id)
  })
  ipcMain.handle('mw:searchBrowser', (_e, keyword: string, scrolls?: number) => mwSearchBrowser(keyword, scrolls))

  onExternalChange((data) => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('data:changed', data)
  })
  ipcMain.handle('sync:status', () => getSyncStatus())
  ipcMain.handle('sync:disable', () => {
    setSyncFolder(null, loadData())
    return getSyncStatus()
  })
  ipcMain.handle('sync:choose', async () => {
    if (!mainWindow) return getSyncStatus()
    const suggestions = ['G:\\Mi unidad\\@NUUMLAB\\@INVENTARIO FILAMENTO', 'G:\\Mi unidad\\@NUUMLAB', 'G:\\My Drive\\@NUUMLAB', join(app.getPath('home'), 'Google Drive')]
    const picked = await dialog.showOpenDialog(mainWindow, {
      title: 'Carpeta compartida para el inventario (Google Drive, OneDrive…)',
      defaultPath: suggestions.find((p) => existsSync(p)),
      properties: ['openDirectory', 'createDirectory']
    })
    if (picked.canceled || !picked.filePaths[0]) return getSyncStatus()
    const folder = picked.filePaths[0]
    const mine = loadData()
    let initial = mine
    let other: ReturnType<typeof readSharedFile> = null
    try { other = readSharedFile(join(folder, SHARED_FILE_NAME)) } catch { other = null }
    if (other) {
      const when = new Date(other.mtime).toLocaleString('es-ES')
      const answer = await dialog.showMessageBox(mainWindow, {
        type: 'question',
        title: 'Ya hay un inventario en esa carpeta',
        message: 'Esa carpeta ya tiene un inventario de Nuum Lab.',
        detail: `En la carpeta: ${other.data.spools.length} bobinas y ${other.data.printLog.length} impresiones (guardado el ${when}).\nEn este PC: ${mine.spools.length} bobinas y ${mine.printLog.length} impresiones.\n\n«Combinar» junta los dos sin perder nada; si una bobina está en los dos, se queda la versión más reciente.`,
        buttons: ['Combinar los dos', 'Usar el de la carpeta', 'Usar el de este PC', 'Cancelar'],
        defaultId: 0,
        cancelId: 3,
        noLink: true
      })
      if (answer.response === 3) return getSyncStatus()
      if (answer.response === 0) initial = mergeData(null, mine, other.data)
      if (answer.response === 1) initial = { ...other.data, settings: { ...other.data.settings, studioPath: mine.settings.studioPath } }
    }
    setSyncFolder(folder, initial)
    mainWindow.webContents.send('data:changed', initial)
    return getSyncStatus()
  })

  ipcMain.handle('app:openDataFolder', () => {
    shell.showItemInFolder(getDataFilePath())
    return true
  })
}

// --- Screenshot mode (npm run shots): captures each page to docs/screenshots ---
const delay = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
const SHOT_PAGES: [string, string][] = [
  ['nav-panel', 'dashboard'],
  ['nav-envanter', 'inventory'],
  ['nav-katalog', 'catalog'],
  ['nav-gecmis', 'history'],
  ['nav-ayarlar', 'settings']
]
const REMOVE_TOUR = `document.querySelector('[data-tour-overlay]')?.remove(); true`
const REDACT = `(function(){
  document.querySelectorAll('.__redact').forEach(e=>e.remove());
  document.querySelectorAll('[data-redact]').forEach(el=>{
    const r=el.getBoundingClientRect(); if(r.width<2) return;
    const d=document.createElement('div'); d.className='__redact';
    d.style.cssText='position:fixed;z-index:99999;background:#070809;border-radius:8px;top:'+r.top+'px;left:'+r.left+'px;width:'+r.width+'px;height:'+r.height+'px';
    document.body.appendChild(d);
  }); return true })()`

async function captureScreens(win: BrowserWindow): Promise<void> {
  const dir = join(__dirname, '../../docs/screenshots')
  mkdirSync(dir, { recursive: true })
  await win.webContents.executeJavaScript(REMOVE_TOUR).catch(() => {})
  await delay(500)
  for (const [navId, name] of SHOT_PAGES) {
    await win.webContents
      .executeJavaScript(`(function(){const b=document.querySelector('[data-tour="${navId}"]'); if(b) b.click(); return !!b})()`)
      .catch(() => {})
    await delay(900)
    await win.webContents.executeJavaScript(REMOVE_TOUR).catch(() => {})
    if (name === 'settings') {
      await win.webContents.executeJavaScript(REDACT).catch(() => {})
      await delay(250)
    }
    const img = await win.webContents.capturePage()
    writeFileSync(join(dir, `${name}.png`), img.toPNG())
    console.log('captured', name)
  }
  app.quit()
}

app.whenReady().then(() => {
  registerIpc()
  const appMenu = Menu.buildFromTemplate([{ label: 'Ayuda', submenu: [{ label: 'Buscar actualizaciones…', click: () => { void checkForAppUpdates(true) } }, { type: 'separator' }, { label: 'Acerca de Nuum Lab · Control de Filamento', click: () => { if (mainWindow) void dialog.showMessageBox(mainWindow, { title: 'Nuum Lab · Control de Filamento', message: `Nuum Lab · Control de Filamento ${app.getVersion()}`, buttons: ['Aceptar'] }) } }] }])
  Menu.setApplicationMenu(appMenu)
  createWindow()

  // Actualiza el historial de Bambu Cloud en cada inicio, sin bloquear la apertura.
  setTimeout(() => { void syncCloudHistoryOnStartup() }, 1800)

  // Sincroniza el catálogo global en segundo plano; si no hay red se conserva la caché local.
  setTimeout(() => { void syncRemoteCatalog().then((status) => {
    // Avisa a la interfaz si al menos una fuente trajo datos nuevos (aunque la otra haya fallado).
    if (status.providers?.some((p) => p.state === 'updated') && mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('catalog:updated')
  }) }, 900)

  // Busca nuevas versiones automáticamente al iniciar, sin bloquear la apertura.
  setTimeout(() => { void checkForAppUpdates() }, 5000)

  if (process.env.SHOTS && mainWindow) {
    mainWindow.webContents.once('did-finish-load', async () => {
      await delay(1600)
      if (mainWindow) await captureScreens(mainWindow)
    })
  }

  // ayarlarda otomatik bağlan açıksa yazıcıya bağlan (LAN veya Cloud)
  const data = loadData()
  const pr = data.settings.printer
  if (pr.autoConnect) {
    if (pr.mode === 'cloud' && data.settings.cloud?.token && pr.serial) {
      cloudUid(data.settings.cloud.token, data.settings.cloud.region).then((u) => {
        if (u.ok && u.uid) connectCloud({ serial: pr.serial, uid: u.uid, token: data.settings.cloud!.token, region: data.settings.cloud!.region })
      })
    } else if (pr.ip) {
      connectPrinter(pr)
    }
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  disconnectPrinter()
  if (process.platform !== 'darwin') app.quit()
})
