import { app } from 'electron'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'fs'
import { join } from 'path'
import type { CatalogBrand, CatalogSyncStatus } from '../shared/types'
import { createCatalogService, type CatalogStorage } from './catalog-sync'

// Catálogo multifuente (Open Filament Database + SpoolmanDB).
// La lógica vive en catalog-sync.ts; aquí solo se conecta con Electron y el disco.

const CACHE_FILE = join(app.getPath('userData'), 'catalog-cache.json')
/** Caché de versiones anteriores (solo Open Filament Database); se migra la primera vez. */
const LEGACY_CACHE_FILE = join(app.getPath('userData'), 'open-filament-catalog.json')

function fileStorage(path: string): CatalogStorage {
  return {
    read: () => (existsSync(path) ? readFileSync(path, 'utf8') : null),
    write: (text) => {
      // Escritura atómica: si se corta a mitad, la copia anterior sigue intacta.
      const tmp = path + '.tmp'
      writeFileSync(tmp, text, 'utf8')
      renameSync(tmp, path)
    }
  }
}

const service = createCatalogService({
  fetch: (input, init) => fetch(input, init),
  storage: fileStorage(CACHE_FILE),
  legacyStorage: fileStorage(LEGACY_CACHE_FILE),
  log: (...args) => console.warn(...args)
})

export function getRemoteCatalog(): CatalogBrand[] {
  return service.getBrands()
}

export function getRemoteCatalogStatus(): CatalogSyncStatus {
  return service.getStatus()
}

export function syncRemoteCatalog(force = false): Promise<CatalogSyncStatus> {
  return service.sync(force)
}
