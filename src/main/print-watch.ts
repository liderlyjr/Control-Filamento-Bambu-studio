// Sigue el estado de la impresora (MQTT) para:
//  1) al empezar una impresión, comprobar si las bobinas tienen gramos suficientes y avisar;
//  2) al terminar, descontar solos los gramos gastados (Bambu Cloud o, sin Cloud, el 3MF comprobado).
import type { AmsState, AppData, CloudTask, PrintLogEntry } from '../shared/types'
import { checkJob, deductionsCost, deductionsForJob, jobKey, type CheckResult, type JobFilament } from '../shared/print-job'

const ACTIVE = new Set(['PREPARE', 'RUNNING', 'PAUSE', 'SLICING'])
const ENDED = new Set(['FINISH', 'FAILED'])

export interface WatchDeps {
  load: () => AppData
  save: (data: AppData) => void
  /** Impresiones de Bambu Cloud (null si no hay sesión o falla la red). */
  cloudTasks: () => Promise<CloudTask[] | null>
  /** Convierte impresiones de Cloud en entradas del historial con sus descuentos. */
  importCloud: (data: AppData, tasks: CloudTask[], factor: number) => AppData
  /** Aviso antes de imprimir: alguna bobina no llega. */
  warnShort: (name: string, result: CheckResult, source: string) => void
  /** Aviso informativo (notificación del sistema). */
  notify: (title: string, body: string) => void
}

/** Placas comprobadas desde la app (arrastrando el 3MF), por nombre de impresión. */
const checked = new Map<string, { name: string; filaments: JobFilament[]; at: number }>()

export function rememberCheckedJob(name: string, filaments: JobFilament[]): void {
  checked.set(jobKey(name), { name, filaments, at: Date.now() })
}

/** Para la vista de impresión en curso: gramos previstos del 3MF que se comprobó con ese nombre. */
export function plannedFor(task?: string): { plannedG: number; plannedFilaments: { id: number; grams: number; trayIndex?: number }[] } | undefined {
  const c = checkedFor(task)
  if (!c) return undefined
  return { plannedG: Math.round(c.filaments.reduce((a, f) => a + f.grams, 0) * 10) / 10, plannedFilaments: c.filaments.map((f) => ({ id: f.id, grams: f.grams, trayIndex: f.trayIndex })) }
}

function checkedFor(task?: string): { name: string; filaments: JobFilament[] } | undefined {
  const key = jobKey(task)
  if (!key) return undefined
  const hit = checked.get(key) ?? [...checked.entries()].find(([k]) => key.startsWith(k) || k.startsWith(key))?.[1]
  // Una comprobación de hace más de 2 días ya no se usa.
  return hit && Date.now() - hit.at < 2 * 86400_000 ? hit : undefined
}

let prevState: string | undefined
let prevTask: string | undefined
let lastPercent = 0
let busy = false
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))
/** Esperas antes de preguntar a Bambu Cloud (tarda en registrar la impresión). Las pruebas las acortan. */
const delays = { start: [12_000, 30_000], end: [20_000, 60_000, 120_000] }
export function setWatchDelays(d: Partial<typeof delays>): void {
  Object.assign(delays, d)
}
/** Para las pruebas: olvida el estado anterior de la impresora. */
export function resetWatch(): void {
  prevState = undefined
  prevTask = undefined
  lastPercent = 0
  busy = false
  checked.clear()
}

/** La impresión de Cloud que corresponde a la que informa la impresora (por nombre; si no, la más reciente sin importar). */
function findTask(tasks: CloudTask[], taskName: string | undefined, imported: Set<string>, sinceMs: number): CloudTask | undefined {
  const key = jobKey(taskName)
  const fresh = tasks.filter((t) => !imported.has(t.id) && +new Date(t.date) >= sinceMs)
  return (
    fresh.find((t) => key && jobKey(t.title) === key) ??
    fresh.find((t) => key && (jobKey(t.title).includes(key) || key.includes(jobKey(t.title)))) ??
    (fresh.length === 1 ? fresh[0] : undefined)
  )
}

const filamentsOf = (task: CloudTask): JobFilament[] =>
  (task.filaments?.length ? task.filaments : [{ grams: task.grams }]).map((f, i) => ({
    id: i + 1,
    type: f.type,
    color: f.color,
    grams: f.grams && f.grams > 0 ? f.grams : (task.filaments?.length ?? 0) <= 1 ? task.grams : 0,
    trayIndex: f.trayIndex
  }))

async function onStart(taskName: string | undefined, percent: number, deps: WatchDeps): Promise<void> {
  const data = deps.load()
  if (data.settings.warnBeforePrint === false) return
  // Si la app se abre con la impresión ya avanzada, no tiene sentido avisar.
  if (percent > 10) return
  let filaments = checkedFor(taskName)?.filaments
  let source = 'el 3MF que comprobaste'
  if (!filaments) {
    // Bambu Cloud tarda unos segundos en registrar la impresión nueva.
    for (const delay of delays.start) {
      await wait(delay)
      const tasks = await deps.cloudTasks()
      if (!tasks) return
      const imported = new Set(deps.load().printLog.map((e) => e.cloudId).filter(Boolean) as string[])
      const task = findTask(tasks, taskName, imported, Date.now() - 6 * 3600_000)
      if (task) { filaments = filamentsOf(task); source = 'Bambu Cloud'; break }
    }
  }
  if (!filaments) return
  const now = deps.load()
  const result = checkJob(filaments, now.spools, now.settings.lowStockThreshold, now.settings.defaultPricePerKg ?? 0)
  if (result.status === 'short') deps.warnShort(taskName ?? 'Impresión', result, source)
}

async function onEnd(state: string, taskName: string | undefined, percent: number, deps: WatchDeps): Promise<void> {
  const data = deps.load()
  if (data.settings.autoDeductOnFinish === false) return
  // Cancelada o fallida: se descuenta la parte impresa.
  const factor = state === 'FINISH' ? 1 : Math.max(0, Math.min(1, percent / 100))
  if (factor === 0) return
  const name = taskName ?? 'Impresión'
  if (data.settings.cloud?.token) {
    for (const delay of delays.end) {
      await wait(delay)
      const tasks = await deps.cloudTasks()
      if (!tasks) continue
      const current = deps.load()
      const imported = new Set(current.printLog.map((e) => e.cloudId).filter(Boolean) as string[])
      const task = findTask(tasks, taskName, imported, Date.now() - 4 * 86400_000)
      if (!task) {
        // ¿Ya la registró el otro PC?
        if (tasks.some((t) => imported.has(t.id) && jobKey(t.title) === jobKey(taskName))) return
        continue
      }
      const next = deps.importCloud(current, [task], factor)
      deps.save(next)
      announce(next.printLog.find((e) => e.cloudId === task.id), next, deps, factor)
      return
    }
    deps.notify('Impresión terminada', `«${name}» aún no aparece en Bambu Cloud. Se descontará sola la próxima vez que abras la app.`)
    return
  }
  const local = checkedFor(taskName)
  if (!local) {
    deps.notify('Impresión terminada', `No sé cuántos gramos gastó «${name}». Comprueba su 3MF antes de imprimir o inicia sesión en Bambu Cloud para que se descuente solo.`)
    return
  }
  const deductions = deductionsForJob(local.filaments, data.spools, factor)
  const grams = Math.round(local.filaments.reduce((a, f) => a + f.grams, 0) * factor)
  const cost = deductionsCost(deductions, data.spools, data.settings.defaultPricePerKg ?? 0)
  const now = new Date().toISOString()
  const byId = new Map(deductions.map((d) => [d.spoolId, d.grams]))
  const entry: PrintLogEntry = {
    id: Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4),
    date: now,
    taskName: name,
    grams,
    source: 'studio',
    counted: true,
    deductions: deductions.length ? deductions : undefined,
    spoolId: deductions.length === 1 ? deductions[0].spoolId : undefined,
    costEUR: cost.costEUR,
    costApprox: cost.approx,
    note: factor < 1 ? `Cancelada al ${Math.round(factor * 100)} %` : undefined
  }
  const next: AppData = {
    ...data,
    spools: data.spools.map((s) => (byId.has(s.id) ? { ...s, remainingG: Math.max(0, Math.round(s.remainingG - byId.get(s.id)!)), opened: true, updatedAt: now } : s)),
    printLog: [entry, ...data.printLog]
  }
  deps.save(next)
  announce(entry, next, deps, factor)
}

function announce(entry: PrintLogEntry | undefined, data: AppData, deps: WatchDeps, factor: number): void {
  if (!entry) return
  const lines = (entry.deductions ?? []).map((d) => {
    const s = data.spools.find((x) => x.id === d.spoolId)
    return s ? `${d.grams} g de ${s.brand} ${s.colorName} (quedan ${Math.round(s.remainingG)} g)` : `${d.grams} g`
  })
  const cost = typeof entry.costEUR === 'number' && entry.costEUR > 0 ? ` · ${entry.costEUR.toFixed(2).replace('.', ',')} €` : ''
  const title = factor < 1 ? `Impresión cancelada al ${Math.round(factor * 100)} %` : 'Impresión terminada'
  deps.notify(title, lines.length ? `Descontado: ${lines.join(', ')}${cost}` : `«${entry.taskName}»: no había bobina del inventario para descontar.`)
}

/** Llamar con cada estado nuevo de la impresora. */
export function handlePrinterState(state: AmsState, deps: WatchDeps): void {
  const ps = state.print
  const st = ps?.state
  if (!st) return
  const task = ps?.taskName
  const wasActive = prevState !== undefined && ACTIVE.has(prevState)
  if (ACTIVE.has(st) && typeof ps?.percent === 'number') lastPercent = ps.percent
  if (ACTIVE.has(st) && (!wasActive || (task && prevTask && task !== prevTask))) {
    void onStart(task, ps?.percent ?? 0, deps).catch((e) => console.warn('[print-watch] start', e))
  }
  if (ENDED.has(st) && wasActive && !busy) {
    busy = true
    const percent = st === 'FINISH' ? 100 : lastPercent
    void onEnd(st, task ?? prevTask, percent, deps)
      .catch((e) => console.warn('[print-watch] end', e))
      .finally(() => { busy = false })
  }
  prevState = st
  if (task) prevTask = task
}
