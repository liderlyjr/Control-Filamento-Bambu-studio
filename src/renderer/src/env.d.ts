/// <reference types="vite/client" />
import type {
  AppData,
  SyncStatus,
  CatalogBrand,
  CatalogSyncStatus,
  AmsState,
  PrinterSettings,
  StudioProfile,
  DiscoveredPrinter,
  CloudTask,
  BoundDevice,
  MwModel,
  MwColor,
  SyncConflict
} from '../../shared/types'
import type { PrintJob, JobFilament, CheckResult } from '../../shared/print-job'

type JobResult = { ok: boolean; job?: PrintJob; error?: string } | null

interface CloudLoginResult {
  ok: boolean
  token?: string
  needCode?: boolean
  needTfa?: boolean
  error?: string
}
interface CloudTasksResult {
  ok: boolean
  tasks?: CloudTask[]
  expired?: boolean
  error?: string
}

export interface RendererApi {
  getData: () => Promise<AppData>
  saveData: (data: AppData) => Promise<boolean>
  getCatalog: () => Promise<CatalogBrand[]>
  getCatalogStatus: () => Promise<CatalogSyncStatus>
  syncCatalog: (force?: boolean) => Promise<CatalogSyncStatus>
  onCatalogUpdated: (cb: () => void) => () => void
  onDataChanged: (cb: (data: AppData) => void) => () => void
  getSyncStatus: () => Promise<SyncStatus>
  chooseSyncFolder: () => Promise<SyncStatus>
  disableSync: () => Promise<SyncStatus>
  getStudioProfiles: (path?: string) => Promise<StudioProfile[]>
  getStudioAutoPath: () => Promise<string | null>
  pickStudioPath: () => Promise<string | null>
  scanPrinters: () => Promise<DiscoveredPrinter[]>
  connectPrinter: (settings: PrinterSettings) => Promise<{ ok: boolean; error?: string }>
  connectCloud: (serial: string) => Promise<{ ok: boolean; error?: string }>
  cloudDevices: () => Promise<{ ok: boolean; devices?: BoundDevice[]; expired?: boolean; error?: string }>

  disconnectPrinter: () => Promise<boolean>
  getPrinterState: () => Promise<AmsState>
  refreshPrinter: () => Promise<boolean>
  cloudLogin: (account: string, password: string, region: 'global' | 'china') => Promise<CloudLoginResult>
  cloudLoginCode: (account: string, code: string, region: 'global' | 'china') => Promise<CloudLoginResult>
  cloudTasks: (token: string, region: 'global' | 'china') => Promise<CloudTasksResult>
  mwSearch: (opts: {
    q?: string
    navKey?: string
    offset?: number
    limit?: number
  }) => Promise<{ ok: boolean; models?: MwModel[]; total?: number; expired?: boolean; error?: string }>
  mwColors: (id: number) => Promise<{ ok: boolean; colors?: MwColor[]; error?: string }>
  mwSearchBrowser: (
    keyword: string,
    scrolls?: number
  ) => Promise<{ ok: boolean; models?: MwModel[]; error?: string }>
  openDataFolder: () => Promise<boolean>
  checkForUpdates: () => Promise<void>
  exportData: (kind: 'xlsx' | 'pdf') => Promise<{ ok: boolean; canceled?: boolean; file?: string; error?: string }>
  printLabels: (ids: string[]) => Promise<{ ok: boolean; canceled?: boolean; file?: string; error?: string }>
  appVersion: () => Promise<string>
  pickJob: () => Promise<JobResult>
  readJobFile: (file: File) => Promise<JobResult>
  readJobPath: (path: string) => Promise<JobResult>
  recentJobs: () => Promise<{ file: string; name: string; modified: string }[]>
  rememberJob: (name: string, filaments: JobFilament[]) => Promise<boolean>
  onPrintShort: (cb: (p: { name: string; result: CheckResult }) => void) => () => void
  openBackupFolder: () => Promise<boolean>
  restoreBackup: (file: string) => Promise<{ ok: boolean; error?: string } | null>
  clearConflicts: () => Promise<SyncStatus>
  onConflicts: (cb: (c: SyncConflict[]) => void) => () => void
  onAmsState: (cb: (state: AmsState) => void) => () => void
}

declare global {
  interface Window {
    api: RendererApi
  }
}

export {}
