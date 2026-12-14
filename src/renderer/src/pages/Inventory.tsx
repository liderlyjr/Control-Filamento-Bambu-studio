import React, { useMemo, useState } from 'react'
import { Plus, Pencil, Trash2, Minus, Search, PackageOpen, Package, Lock, History, MoreHorizontal, LayoutGrid, List } from 'lucide-react'
import { useData } from '../state'
import { useI18n } from '../i18n'
import { ColorSwatch } from '../components/bits'
import { isOpened, needsBorder, clampPct } from '../lib/ui'
import { SpoolModal } from '../components/SpoolModal'
import { Modal } from '../components/Modal'
import type { Spool, PrintLogEntry } from '../../../shared/types'

function UsageModal({ spool, onClose }: { spool: Spool | null; onClose: () => void }): React.JSX.Element {
  const { addPrintLog } = useData()
  const { t } = useI18n()
  const [grams, setGrams] = useState(0)
  const [task, setTask] = useState('')
  return (
    <Modal
      open={!!spool}
      onClose={onClose}
      title={t('inv.useFilament')}
      footer={
        <>
          <button className="btn-ghost" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            className="btn-primary"
            disabled={grams <= 0}
            onClick={() => {
              if (spool)
                addPrintLog({
                  date: new Date().toISOString(),
                  taskName: task.trim() || undefined,
                  spoolId: spool.id,
                  grams,
                  source: 'manual'
                })
              onClose()
            }}
          >
            {t('inv.deduct')}
          </button>
        </>
      }
    >
      {spool && (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <ColorSwatch hex={spool.colorHex} />
            <div>
              <div className="text-sm">
                {spool.brand} {spool.material}
              </div>
              <div className="text-xs text-gray-500">
                {spool.colorName} · {t('inv.remaining')} {Math.round(spool.remainingG)} g
              </div>
            </div>
          </div>
          <div>
            <label className="label">{t('inv.amountUsed')}</label>
            <input
              type="number"
              className="input"
              value={grams || ''}
              autoFocus
              onChange={(e) => setGrams(Number(e.target.value))}
            />
          </div>
          <div>
            <label className="label">{t('inv.printName')}</label>
            <input className="input" value={task} onChange={(e) => setTask(e.target.value)} />
          </div>
        </div>
      )}
    </Modal>
  )
}


function SpoolHistoryModal({
  spool,
  entries,
  onClose
}: {
  spool: Spool | null
  entries: PrintLogEntry[]
  onClose: () => void
}): React.JSX.Element {
  const { lang } = useI18n()
  const es = lang === 'es'
  const labels = {
    title: es ? 'Consumo de este color' : 'Color usage',
    total: es ? 'Total gastado' : 'Total used',
    pieces: es ? 'Piezas / trabajos' : 'Prints / jobs',
    empty: es ? 'Todavía no hay piezas registradas con esta bobina.' : 'No prints recorded for this spool yet.',
    unnamed: es ? 'Pieza sin nombre' : 'Unnamed print'
  }
  const rows = spool
    ? entries.flatMap((entry) => {
        if (entry.counted === false) return []
        const deductions = entry.deductions?.filter((d) => d.spoolId === spool.id) ?? []
        const grams = deductions.length
          ? deductions.reduce((sum, d) => sum + d.grams, 0)
          : entry.spoolId === spool.id ? entry.grams : 0
        return grams > 0 ? [{ entry, grams }] : []
      }).sort((a, b) => +new Date(b.entry.date) - +new Date(a.entry.date))
    : []
  const total = rows.reduce((sum, row) => sum + row.grams, 0)

  return (
    <Modal open={!!spool} onClose={onClose} title={labels.title}>
      {spool && (
        <div className="space-y-4">
          <div className="flex items-center gap-3 rounded-xl bg-ink-900/60 p-3">
            <ColorSwatch hex={spool.colorHex} size={38} />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold">{spool.brand} {spool.material}</div>
              <div className="text-xs text-gray-500">{spool.colorName} · {spool.type}</div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-lg font-semibold text-bambu">{Math.round(total)} g</div>
              <div className="text-[11px] text-gray-500">{labels.total}</div>
            </div>
          </div>
          <div className="flex items-center justify-between text-xs text-gray-500">
            <span>{labels.pieces}</span>
            <span>{rows.length}</span>
          </div>
          {rows.length === 0 ? (
            <p className="py-6 text-center text-sm text-gray-500">{labels.empty}</p>
          ) : (
            <div className="max-h-[48vh] overflow-y-auto divide-y divide-ink-700/50">
              {rows.map(({ entry, grams }) => (
                <div key={entry.id} className="flex items-center gap-3 py-3">
                  {entry.imageUrl ? (
                    <img src={entry.imageUrl} alt="" className="w-10 h-10 rounded-lg object-cover bg-ink-700 shrink-0" />
                  ) : (
                    <div className="w-10 h-10 rounded-lg bg-ink-800 flex items-center justify-center shrink-0">
                      <Package size={17} className="text-gray-600" />
                    </div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="text-sm truncate">{entry.taskName || labels.unnamed}</div>
                    <div className="text-xs text-gray-500">{new Date(entry.date).toLocaleDateString(es ? 'es-ES' : 'en-US')}</div>
                  </div>
                  <div className="text-sm font-semibold tabular-nums shrink-0">{Math.round(grams)} g</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}

/** Carrete visto de frente: el anillo exterior muestra lo que queda. */
function SpoolRing({ spool, size = 58, low = false }: { spool: Spool; size?: number; low?: boolean }): React.JSX.Element {
  const opened = isOpened(spool)
  const pct = clampPct(spool.remainingG, spool.netWeightG)
  const ring = !opened ? '#b9a07c' : low ? '#b3261e' : '#4a1220'
  const core = Math.round(size * 0.69)
  return (
    <div
      className="rounded-full grid place-items-center shrink-0"
      style={{ width: size, height: size, background: `conic-gradient(${ring} ${pct}%, #ead9bb 0)` }}
      title={`${Math.round(pct)}%`}
    >
      <div
        className="rounded-full grid place-items-center"
        style={{
          width: core,
          height: core,
          background: spool.colorHex,
          border: '3px solid #fbf6ec',
          boxShadow: needsBorder(spool.colorHex) ? 'inset 0 0 0 1px #c0a47b' : undefined
        }}
      >
        <div className="rounded-full bg-[#fbf6ec]" style={{ width: size * 0.2, height: size * 0.2 }} />
      </div>
    </div>
  )
}

function tempLine(spool: Spool): string {
  if (!spool.temp) return ''
  return `${spool.temp.nozzleMin}–${spool.temp.nozzleMax} °C · cama ${spool.temp.bedMin}–${spool.temp.bedMax} °C`
}

interface SpoolActions {
  onEdit: () => void
  onUse: () => void
  onOpen: () => void
  onHistory: () => void
}

/** Menú "⋯" con las acciones secundarias de una bobina. */
function SpoolMenu({ spool, onEdit, onHistory }: { spool: Spool; onEdit: () => void; onHistory: () => void }): React.JSX.Element {
  const { deleteSpool, updateSpool } = useData()
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const ref = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent): void => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])
  const item = 'w-full flex items-center gap-2 px-3 py-2 text-sm text-left rounded-lg hover:bg-ink-700/60'
  return (
    <div ref={ref} className="relative" onClick={(e) => e.stopPropagation()}>
      <button className="p-1.5 rounded-lg text-gray-500 hover:bg-ink-700/60 hover:text-gray-200" title={t('inv.more')} onClick={() => setOpen((v) => !v)}>
        <MoreHorizontal size={16} />
      </button>
      {open && (
        <div className="absolute right-0 top-8 z-30 w-52 card p-1.5 shadow-xl bg-ink-800">
          <button className={item} onClick={() => { setOpen(false); onHistory() }}><History size={14} /> {t('inv.history')}</button>
          <button className={item} onClick={() => { setOpen(false); onEdit() }}><Pencil size={14} /> {t('inv.edit')}</button>
          {isOpened(spool) && (
            <button className={item} onClick={() => { setOpen(false); updateSpool(spool.id, { opened: false }) }}><Lock size={14} /> {t('inv.reseal')}</button>
          )}
          <button
            className={item + ' text-accent-red'}
            onClick={() => {
              setOpen(false)
              if (confirm(t('inv.confirmDelete', { name: `${spool.brand} ${spool.colorName}` }))) deleteSpool(spool.id)
            }}
          >
            <Trash2 size={14} /> {t('inv.delete')}
          </button>
        </div>
      )}
    </div>
  )
}

function SpoolCard({ spool, low, ams, ...a }: { spool: Spool; low: boolean; ams?: boolean } & SpoolActions): React.JSX.Element {
  const { t } = useI18n()
  const opened = isOpened(spool)
  const pct = clampPct(spool.remainingG, spool.netWeightG)
  const stop = (e: React.MouseEvent): void => e.stopPropagation()
  return (
    <div
      className={`card relative p-4 flex gap-3.5 items-center ${opened ? '' : 'sealed-card cursor-pointer'}`}
      onClick={opened ? undefined : a.onOpen}
      title={opened ? undefined : t('inv.clickToOpen')}
    >
      <SpoolRing spool={spool} low={low} />
      <div className="flex-1 min-w-0 pr-5">
        {ams && spool.amsSlot != null && (
          <div className="text-[11px] text-gray-500 flex items-center gap-1.5">
            {t('inv.slot', { n: spool.amsSlot + 1 })}{(spool.amsUnit ?? 0) > 0 ? ` · AMS ${(spool.amsUnit ?? 0) + 1}` : ''}
            {low && <span className="rounded-md px-1.5 py-px bg-[#f6d4d0] text-[#b3261e]">{t('inv.lowStock')}</span>}
          </div>
        )}
        <div className="font-semibold text-sm truncate">{spool.brand} {spool.material}</div>
        <div className="text-xs text-gray-500 truncate">
          {spool.colorName}{opened ? '' : ' · ' + t('inv.sealed').toLowerCase()}
        </div>
        <div className="flex items-baseline gap-1.5 mt-0.5">
          <span className="text-xl font-bold tabular-nums">{Math.round(spool.remainingG)} g</span>
          <span className="text-[11px] text-gray-500">· {opened ? `${Math.round(pct)}%` : t('inv.full')}</span>
          {!ams && low && <span className="text-[10px] rounded-md px-1.5 py-px bg-[#f6d4d0] text-[#b3261e]">{t('inv.lowStock')}</span>}
        </div>
        {spool.temp && <div className="text-[11px] text-gray-500 truncate">{tempLine(spool)}</div>}
        {spool.notes && <div className="text-[11px] text-gray-500 italic truncate">{spool.notes}</div>}
        <div className="flex gap-1.5 mt-2">
          {opened ? (
            <button className="btn-ghost py-1 px-2.5 text-xs" onClick={(e) => { stop(e); a.onUse() }}><Minus size={12} /> {t('inv.use')}</button>
          ) : (
            <button className="btn-primary py-1 px-2.5 text-xs" onClick={(e) => { stop(e); a.onOpen() }}><PackageOpen size={12} /> {t('inv.open')}</button>
          )}
        </div>
      </div>
      <div className="absolute right-2.5 top-2.5"><SpoolMenu spool={spool} onEdit={a.onEdit} onHistory={a.onHistory} /></div>
    </div>
  )
}

function SpoolRow({ spool, low, ...a }: { spool: Spool; low: boolean } & SpoolActions): React.JSX.Element {
  const { t } = useI18n()
  const opened = isOpened(spool)
  const pct = clampPct(spool.remainingG, spool.netWeightG)
  return (
    <div className={`flex items-center gap-3 px-4 py-2.5 ${opened ? '' : 'sealed-card'}`}>
      <SpoolRing spool={spool} size={34} low={low} />
      <div className="w-56 min-w-0">
        <div className="text-sm font-medium truncate">{spool.brand} {spool.material}</div>
        <div className="text-xs text-gray-500 truncate">{spool.colorName}</div>
      </div>
      <span className="chip py-0.5 w-16 justify-center">{spool.type}</span>
      <span className="text-xs text-gray-500 w-28">{opened ? t('inv.opened') : t('inv.sealed')}{spool.amsSlot != null ? ` · ${t('inv.slot', { n: spool.amsSlot + 1 })}` : ''}</span>
      <div className="flex-1">
        <div className="h-1.5 rounded-full bg-ink-700 overflow-hidden">
          <div className="h-full rounded-full" style={{ width: `${pct}%`, background: !opened ? '#b9a07c' : low ? '#b3261e' : '#4a1220' }} />
        </div>
      </div>
      <span className={`w-20 text-right text-sm font-semibold tabular-nums ${low ? 'text-[#b3261e]' : ''}`}>{Math.round(spool.remainingG)} g</span>
      <div className="w-24 flex justify-end gap-1">
        {opened ? (
          <button className="btn-ghost py-1 px-2 text-xs" onClick={a.onUse}><Minus size={12} /> {t('inv.use')}</button>
        ) : (
          <button className="btn-primary py-1 px-2 text-xs" onClick={a.onOpen}>{t('inv.open')}</button>
        )}
      </div>
      <SpoolMenu spool={spool} onEdit={a.onEdit} onHistory={a.onHistory} />
    </div>
  )
}

type StateFilter = 'all' | 'opened' | 'sealed' | 'low'

export function Inventory(): React.JSX.Element {
  const { data, updateSpool } = useData()
  const { t } = useI18n()
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Spool | null>(null)
  const [usingSpool, setUsingSpool] = useState<Spool | null>(null)
  const [historySpool, setHistorySpool] = useState<Spool | null>(null)
  const [openConfirm, setOpenConfirm] = useState<Spool | null>(null)
  const [q, setQ] = useState('')
  const [typeFilter, setTypeFilter] = useState('__all__')
  const [stateFilter, setStateFilter] = useState<StateFilter>('all')
  const [view, setView] = useState<'cards' | 'list'>('cards')
  const [sort, setSort] = useState<'remaining-asc' | 'remaining-desc' | 'name' | 'recent'>('remaining-asc')

  const threshold = data.settings.lowStockThreshold ?? 100
  const isLow = (s: Spool): boolean => isOpened(s) && s.remainingG <= threshold
  const types = useMemo(() => {
    const m = new Map<string, number>()
    for (const s of data.spools) m.set(s.type, (m.get(s.type) ?? 0) + 1)
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }, [data.spools])

  // Resumen
  const totalG = data.spools.reduce((n, s) => n + s.remainingG, 0)
  const byType = types.map(([ty]) => ({ ty, g: data.spools.filter((s) => s.type === ty).reduce((n, s) => n + s.remainingG, 0) }))
    .sort((a, b) => b.g - a.g)
  const openedCount = data.spools.filter(isOpened).length
  const inAms = data.spools.filter((s) => s.amsSlot != null)
  const amsUnits = inAms.length ? Math.max(...inAms.map((s) => s.amsUnit ?? 0)) + 1 : 1
  const lowList = data.spools.filter(isLow)
  const kg = (g: number): string => (g / 1000).toLocaleString('es-ES', { maximumFractionDigits: 2 }) + ' kg'
  const shades = ['#4a1220', '#9a5a68', '#c9a7ad', '#d6bf98', '#b39a80']

  const filtered = data.spools
    .filter((s) => {
      if (typeFilter !== '__all__' && s.type !== typeFilter) return false
      if (stateFilter === 'opened' && !isOpened(s)) return false
      if (stateFilter === 'sealed' && isOpened(s)) return false
      if (stateFilter === 'low' && !isLow(s)) return false
      if (!q) return true
      const hay = `${s.brand} ${s.material} ${s.colorName} ${s.type}`.toLowerCase()
      return hay.includes(q.toLowerCase())
    })
    .sort((a, b) => {
      switch (sort) {
        case 'remaining-asc':
          return a.remainingG - b.remainingG
        case 'remaining-desc':
          return b.remainingG - a.remainingG
        case 'name':
          return `${a.brand} ${a.material}`.localeCompare(`${b.brand} ${b.material}`)
        case 'recent':
          return +new Date(b.updatedAt) - +new Date(a.updatedAt)
        default:
          return 0
      }
    })
  const amsSpools = filtered.filter((s) => s.amsSlot != null)
    .sort((a, b) => (a.amsUnit ?? 0) - (b.amsUnit ?? 0) || (a.amsSlot ?? 0) - (b.amsSlot ?? 0))
  const shelf = filtered.filter((s) => s.amsSlot == null)
  const freeSlots: { unit: number; slot: number }[] = []
  if (typeFilter === '__all__' && stateFilter === 'all' && !q && inAms.length) {
    for (let u = 0; u < amsUnits; u++) for (let sl = 0; sl < 4; sl++) {
      if (!inAms.some((s) => (s.amsUnit ?? 0) === u && s.amsSlot === sl)) freeSlots.push({ unit: u, slot: sl })
    }
  }
  const actions = (s: Spool): SpoolActions => ({
    onEdit: () => { setEditing(s); setModalOpen(true) },
    onUse: () => setUsingSpool(s),
    onOpen: () => setOpenConfirm(s),
    onHistory: () => setHistorySpool(s)
  })
  const chip = (on: boolean): string =>
    `whitespace-nowrap rounded-full border px-3 py-1.5 text-xs transition-colors ${on ? 'bg-bambu border-bambu text-[#efddbf]' : 'border-ink-600 text-gray-400 hover:text-gray-200'}`
  const section = (label: string): React.JSX.Element => (
    <div className="text-[11px] uppercase tracking-[0.08em] text-gray-500 mb-2">{label}</div>
  )

  return (
    <div className="space-y-5">
      <div className="grid gap-3" style={{ gridTemplateColumns: '1.4fr 1fr 1fr 1fr' }}>
        <div className="card p-4">
          <div className="text-xs text-gray-500">{t('inv.available')}</div>
          <div className="text-2xl font-bold mt-0.5">{kg(totalG)}</div>
          <div className="h-1.5 rounded-full bg-ink-700 overflow-hidden flex mt-2">
            {byType.map((b, i) => <i key={b.ty} style={{ width: `${totalG ? (b.g / totalG) * 100 : 0}%`, background: shades[i % shades.length] }} />)}
          </div>
          <div className="text-[11px] text-gray-500 mt-1.5 truncate">{byType.map((b) => `${b.ty} ${kg(b.g)}`).join(' · ') || '—'}</div>
        </div>
        <div className="card p-4">
          <div className="text-xs text-gray-500">{t('inv.spools')}</div>
          <div className="text-2xl font-bold mt-0.5">{data.spools.length}</div>
          <div className="text-[11px] text-gray-500 mt-1">{t('inv.openedSealed', { o: openedCount, s: data.spools.length - openedCount })}</div>
        </div>
        <div className="card p-4">
          <div className="text-xs text-gray-500">{t('inv.inAms')}</div>
          <div className="text-2xl font-bold mt-0.5">{inAms.length} / {amsUnits * 4}</div>
          <div className="text-[11px] text-gray-500 mt-1">{t('inv.freeSlots', { n: amsUnits * 4 - inAms.length })}</div>
        </div>
        <button className="card p-4 text-left" onClick={() => setStateFilter(stateFilter === 'low' ? 'all' : 'low')}>
          <div className="text-xs text-gray-500">{t('inv.lowStock')}</div>
          <div className={`text-2xl font-bold mt-0.5 ${lowList.length ? 'text-[#b3261e]' : ''}`}>{lowList.length}</div>
          <div className="text-[11px] text-gray-500 mt-1 truncate">
            {lowList.length ? lowList.map((s) => `${s.colorName} · ${Math.round(s.remainingG)} g`).join(' · ') : t('inv.noLow', { n: threshold })}
          </div>
        </button>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <div className="relative w-60">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-600" />
          <input className="input pl-9 py-1.5" placeholder={t('inv.search')} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <button className={chip(typeFilter === '__all__')} onClick={() => setTypeFilter('__all__')}>{t('common.all')} <span className="opacity-60">{data.spools.length}</span></button>
        {types.map(([ty, n]) => (
          <button key={ty} className={chip(typeFilter === ty)} onClick={() => setTypeFilter(typeFilter === ty ? '__all__' : ty)}>{ty} <span className="opacity-60">{n}</span></button>
        ))}
        <span className="w-px h-5 bg-ink-600 mx-1" />
        {(['opened', 'sealed', 'low'] as StateFilter[]).map((f) => (
          <button key={f} className={chip(stateFilter === f)} onClick={() => setStateFilter(stateFilter === f ? 'all' : f)}>
            {f === 'opened' ? t('inv.openedPl') : f === 'sealed' ? t('inv.sealedPl') : t('inv.lowStock')}
          </button>
        ))}
        <div className="flex-1" />
        <select className="input w-auto py-1.5 text-xs" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
          <option value="remaining-asc">{t('inv.sortRemainingAsc')}</option>
          <option value="remaining-desc">{t('inv.sortRemainingDesc')}</option>
          <option value="name">{t('inv.sortName')}</option>
          <option value="recent">{t('inv.sortRecent')}</option>
        </select>
        <div className="flex rounded-xl border border-ink-600 overflow-hidden">
          <button className={`px-2.5 py-1.5 ${view === 'cards' ? 'bg-bambu text-[#efddbf]' : 'text-gray-500'}`} title={t('inv.viewCards')} onClick={() => setView('cards')}><LayoutGrid size={15} /></button>
          <button className={`px-2.5 py-1.5 ${view === 'list' ? 'bg-bambu text-[#efddbf]' : 'text-gray-500'}`} title={t('inv.viewList')} onClick={() => setView('list')}><List size={15} /></button>
        </div>
        <button className="btn-primary py-1.5" onClick={() => { setEditing(null); setModalOpen(true) }}>
          <Plus size={16} /> {t('inv.addSpool')}
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="card p-12 flex flex-col items-center text-center text-gray-500">
          <PackageOpen size={40} className="mb-3 text-gray-700" />
          <p className="mb-1">{data.spools.length ? t('inv.noMatch') : t('inv.emptyTitle')}</p>
          <p className="text-xs">{data.spools.length ? '' : t('inv.emptyHint')}</p>
        </div>
      ) : view === 'list' ? (
        <div className="card divide-y divide-ink-700/60 overflow-visible">
          {filtered.map((s) => <SpoolRow key={s.id} spool={s} low={isLow(s)} {...actions(s)} />)}
        </div>
      ) : (
        <>
          {(amsSpools.length > 0 || freeSlots.length > 0) && (
            <div>
              {section(t('inv.amsNow'))}
              <div className="grid grid-cols-4 gap-3">
                {amsSpools.map((s) => <SpoolCard key={s.id} spool={s} low={isLow(s)} ams {...actions(s)} />)}
                {freeSlots.map((f) => (
                  <div key={`${f.unit}-${f.slot}`} className="rounded-2xl border border-dashed border-ink-600 p-4 flex items-center text-xs text-gray-500">
                    {t('inv.freeSlot', { n: f.slot + 1 })}{amsUnits > 1 ? ` · AMS ${f.unit + 1}` : ''}
                  </div>
                ))}
              </div>
            </div>
          )}
          {shelf.length > 0 && (
            <div>
              {section(t('inv.shelf', { n: shelf.length }))}
              <div className="grid grid-cols-4 gap-3">
                {shelf.map((s) => <SpoolCard key={s.id} spool={s} low={isLow(s)} {...actions(s)} />)}
              </div>
            </div>
          )}
        </>
      )}

      <SpoolModal open={modalOpen} onClose={() => setModalOpen(false)} editing={editing} />
      <UsageModal spool={usingSpool} onClose={() => setUsingSpool(null)} />
      <SpoolHistoryModal spool={historySpool} entries={data.printLog} onClose={() => setHistorySpool(null)} />

      {/* Açma onayı */}
      <Modal
        open={!!openConfirm}
        onClose={() => setOpenConfirm(null)}
        title={t('inv.confirmOpenTitle')}
        footer={
          <>
            <button className="btn-ghost" onClick={() => setOpenConfirm(null)}>
              {t('common.cancel')}
            </button>
            <button
              className="btn-primary"
              onClick={() => {
                if (openConfirm) updateSpool(openConfirm.id, { opened: true })
                setOpenConfirm(null)
              }}
            >
              <PackageOpen size={15} /> {t('inv.open')}
            </button>
          </>
        }
      >
        {openConfirm && (
          <div className="flex items-center gap-3">
            <ColorSwatch hex={openConfirm.colorHex} size={40} />
            <div>
              <div className="text-sm">
                {openConfirm.brand} {openConfirm.material} · {openConfirm.colorName}
              </div>
              <p className="text-xs text-gray-500 mt-1">{t('inv.confirmOpenBody')}</p>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}
