// Uygulama genelinde paylaşılan tip tanımları (main + renderer)

export interface TempProfile {
  nozzleMin: number
  nozzleMax: number
  bedMin: number
  bedMax: number
  /** Kapalı kabin (enclosure) gerektiriyor mu */
  enclosure?: boolean
  /** Kurutma önerisi, ör. "55°C / 8 saat" */
  drying?: string
  /** Soğutma fanı önerisi yüzdesi */
  fan?: string
}

export interface CatalogColor {
  name: string
  hex: string
  /** Üretici renk/ürün kodu varsa */
  code?: string
  /** İndirilmiş örnek görsel (resources/swatches altında) */
  image?: string
  /** Procedencia del color: catálogo comunitario o entrada manual. */
  source?: string
  /** Todas las fuentes que aportan este color (catálogo unificado). */
  sources?: string[]
  /** Colores adicionales de un filamento multicolor (#RRGGBB). */
  hexes?: string[]
  /** Diámetros disponibles en mm (1.75, 2.85…). */
  diameters?: number[]
  /** URL del registro en la fuente de origen. */
  url?: string
  /** HEX distinto publicado por otra fuente para el mismo color (no se descarta). */
  altHexes?: { source: string; hex: string }[]
}

export interface CatalogMaterial {
  /** Tam ürün adı, ör. "PLA Basic" */
  material: string
  /** Genel tür: PLA / PETG / ABS / ASA / TPU / PA / PC / Support */
  type: string
  temp: TempProfile
  /** Si los rangos proceden de datos de perfil o de valores genéricos por material. */
  tempSource?: 'database' | 'generic'
  /** Genelde dolu net ağırlık (g) */
  defaultNetWeight: number
  colors: CatalogColor[]
  /** Fuentes que aportan esta gama (catálogo unificado). */
  sources?: string[]
  /** Fuente de la que procede la temperatura mostrada. */
  tempFrom?: string
}

export type CatalogProviderId = 'ofd' | 'spoolmandb'

/** Estado de un proveedor del catálogo unificado. */
export interface CatalogProviderStatus {
  id: CatalogProviderId
  name: string
  homepage: string
  license: string
  attribution: string
  /** updated = conectado y con datos nuevos · unchanged = conectado sin cambios · error = falló · never = nunca sincronizado */
  state: 'updated' | 'unchanged' | 'error' | 'never'
  /** Última sincronización correcta. */
  syncedAt?: string
  /** Último intento (correcto o no). */
  checkedAt?: string
  version?: string
  brandCount: number
  filamentCount: number
  colorCount: number
  /** Error concreto del último intento. */
  error?: string
  /** true si se muestran datos guardados de una sincronización anterior. */
  usingCache?: boolean
}

export interface CatalogSyncStatus {
  source: string
  version?: string
  syncedAt?: string
  brandCount: number
  materialCount: number
  colorCount: number
  state: 'cached' | 'updated' | 'offline' | 'empty' | 'syncing' | 'partial'
  message?: string
  /** Estado de cada proveedor (catálogo multifuente). */
  providers?: CatalogProviderStatus[]
  /** Registros de una fuente que coincidieron con otra y se fusionaron. */
  duplicateColors?: number
}

export interface CatalogBrand {
  id: string
  brand: string
  /** "Global" | "Türkiye" */
  region: 'Global' | 'Türkiye'
  website?: string
  materials: CatalogMaterial[]
  /** Fuentes que aportan esta marca (catálogo unificado). */
  sources?: string[]
}

export interface Spool {
  id: string
  brand: string
  material: string
  type: string
  colorName: string
  colorHex: string
  /** Dolu net ağırlık (g) */
  netWeightG: number
  /** Kalan miktar (g) */
  remainingG: number
  /** Boş makara ağırlığı (g) — tartı ile ölçüm için */
  spoolWeightG?: number
  opened: boolean
  openedDate?: string
  /** AMS yuvası (varsa) */
  amsUnit?: number | null
  amsSlot?: number | null
  /** Bambu RFID etiket kimliği — AMS ile otomatik eşleştirme için */
  rfidUid?: string
  /** Otros chips RFID vistos de la misma bobina (las Bambu llevan uno en cada cara). */
  rfidTags?: string[]
  /** Número de serie de la bobina Bambu (tray_uuid): es el mismo lea el AMS la cara que lea. */
  rfidSpool?: string
  temp?: TempProfile
  notes?: string
  /** Precio pagado por la bobina (€), para el coste real de cada pieza. */
  priceEUR?: number
  /** Kuru saklama / kullanım uyarısı */
  archived?: boolean
  createdAt: string
  updatedAt: string
}

export interface PrintLogEntry {
  id: string
  date: string
  taskName?: string
  spoolId?: string
  /** Kullanılan miktar (g) */
  grams: number
  source: 'manual' | 'ams' | 'studio' | 'cloud'
  note?: string
  /** Bambu Cloud görev kimliği — tekrar içe aktarmayı önlemek için */
  cloudId?: string
  /** Kullanılan filament özeti, ör. "PLA · #FF6A13" */
  detail?: string
  /** Yazıcı adı */
  device?: string
  /** Kapak görseli URL */
  imageUrl?: string
  /** Toplam tüketime sayılsın mı (iptal baskılar için false) */
  counted?: boolean
  /** Hangi spool'dan ne kadar düşüldü — silince iade için */
  deductions?: { spoolId: string; grams: number }[]
  /** Coste del filamento gastado (€), calculado al descontar con el precio de cada bobina. */
  costEUR?: number
  /** El coste usa el precio por defecto porque alguna bobina no tenía precio. */
  costApprox?: boolean
  /** Placa del proyecto (si se sabe). */
  plate?: number
}

export interface CloudTask {
  id: string
  title: string
  grams: number
  date: string
  device?: string
  imageUrl?: string
  /** Bambu cloud ham durum kodu (resmi enum belgelenmemiş) */
  status?: number
  /** Baskı süresi (dk) */
  costTime?: number
  filaments: { type?: string; color?: string; grams?: number; trayIndex?: number }[]
}

export interface CloudSettings {
  account: string
  token: string
  region: 'global' | 'china'
}

export interface PrinterSettings {
  ip: string
  serial: string
  accessCode: string
  autoConnect: boolean
  /** Bağlantı modu: yerel ağ (LAN) veya Bambu Cloud (her yerden) */
  mode?: 'lan' | 'cloud'
}

/** MakerWorld model arama sonucu */
export interface MwModel {
  id: number
  title: string
  cover: string
  creator: string
  likes: number
  downloads: number
  url: string
  printable: boolean
}

/** Bir modelin gerektirdiği filament rengi */
export interface MwColor {
  color: string
  type?: string
}

/** Bambu Cloud'a bağlı cihaz (yazıcı) */
export interface BoundDevice {
  serial: string
  name: string
  online: boolean
}

export interface AppSettings {
  printer: PrinterSettings
  studioPath?: string
  /** Düşük stok uyarı eşiği (g) */
  lowStockThreshold: number
  /** AMS'ten otomatik kalan miktar güncelleme */
  amsAutoSync: boolean
  /** AMS RFID etiketlerini kullan (yalnızca RFID'li Bambu makaralar) */
  rfidEnabled?: boolean
  /** Bambu Cloud (geçmiş baskılar için) */
  cloud?: CloudSettings
  /** Al iniciar, importar automáticamente las nuevas impresiones Cloud sin preguntar */
  cloudHistoryAutoImport?: boolean
  /** IDs descartados desde el aviso de inicio para no volver a preguntar por ellos */
  cloudHistoryIgnoredIds?: string[]
  /** Arayüz dili */
  lang?: 'tr' | 'en' | 'es'
  /** İlk açılış turu tamamlandı/atlandı mı */
  tourDone?: boolean
  /** Asistente de configuración inicial hecho o saltado en este PC. */
  setupDone?: boolean
  /** Avisar al empezar una impresión si alguna bobina no tiene gramos suficientes. */
  warnBeforePrint?: boolean
  /** Descontar solo los gramos de la bobina al terminar cada impresión. */
  autoDeductOnFinish?: boolean
  /** Precio por defecto (€/kg) para bobinas sin precio. */
  defaultPricePerKg?: number
  /** Copias de seguridad diarias del inventario compartido. */
  backupsEnabled?: boolean
  /** Versión de los ajustes (para migraciones). */
  settingsVersion?: number
}

export interface AmsTray {
  unit: number
  slot: number
  empty: boolean
  type?: string
  brand?: string
  colorHex?: string
  /** RFID kalan yüzde (-1 = bilinmiyor) */
  remainPercent?: number
  rfidUid?: string
  /** tray_uuid: número de serie de la bobina Bambu (igual en sus dos chips). */
  spoolUuid?: string
  nozzleMin?: number
  nozzleMax?: number
  /** Eşleşen envanter spool id'si */
  matchedSpoolId?: string
}

export interface PrintStatus {
  /** gcode_state: IDLE | PREPARE | RUNNING | PAUSE | FINISH | FAILED */
  state?: string
  /** İlerleme yüzdesi 0-100 */
  percent?: number
  /** Kalan süre (dk) */
  remainingMin?: number
  layer?: number
  totalLayers?: number
  nozzleTemp?: number
  nozzleTarget?: number
  bedTemp?: number
  bedTarget?: number
  chamberTemp?: number
  /** Aktif baskı/görev adı */
  taskName?: string
  /** O an kullanılan AMS yuvası (global id) */
  activeTray?: number
  /** Hız seviyesi: 1 sessiz, 2 standart, 3 spor, 4 çılgın */
  speedLevel?: number
  /** Gramos del proyecto (del 3MF comprobado), si se conocen. */
  plannedG?: number
  /** Filamentos del proyecto con sus gramos y la ranura global del AMS, si se sabe. */
  plannedFilaments?: { id: number; grams: number; trayIndex?: number }[]
}

export interface AmsState {
  connected: boolean
  trays: AmsTray[]
  /** Canlı baskı durumu */
  print?: PrintStatus
  lastUpdate?: string
  error?: string
}

export interface DiscoveredPrinter {
  ip: string
  serial?: string
  model?: string
  name?: string
  signal?: string
  via: 'ssdp' | 'scan'
}

export interface StudioProfile {
  name: string
  vendor?: string
  type?: string
  nozzle?: number
  nozzleMin?: number
  nozzleMax?: number
  bed?: number
  source: 'system' | 'user'
}

export interface AppData {
  spools: Spool[]
  printLog: PrintLogEntry[]
  settings: AppSettings
  /** Kullanıcının eklediği özel katalog markaları */
  customCatalog: CatalogBrand[]
  /** Ids de cambios de la web móvil ya aplicados. */
  mobileApplied?: string[]
}

/** Estado de la sincronización del inventario entre PCs (carpeta compartida). */
export interface SyncStatus {
  folder?: string
  file?: string
  /** Usuario de Bambu cuya subcarpeta se usa (sin sesión: archivo en la raíz). */
  user?: string
  lastSync?: string
  error?: string
  /** Carpeta de copias de seguridad. */
  backupFolder?: string
  backups?: { file: string; date: string; size: number; kind: 'daily' | 'conflict' }[]
  /** Cambios hechos a la vez en dos PCs (se quedó la versión más reciente). */
  conflicts?: SyncConflict[]
}

/** Un mismo dato cambiado a la vez en dos PCs. */
export interface SyncConflict {
  at: string
  kind: 'spool' | 'print'
  id: string
  label: string
  /** Qué versión se quedó. */
  kept: 'this-pc' | 'other-pc'
  /** Detalle de lo que se descartó, p. ej. «quedan 430 g → 380 g». */
  detail: string
  /** Copia con la versión descartada. */
  backupFile?: string
}
