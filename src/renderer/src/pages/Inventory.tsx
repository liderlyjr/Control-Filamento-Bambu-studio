import React, { useEffect, useMemo, useState } from 'react'
import { Plus, Pencil, Trash2, Minus, Search, PackageOpen, Package, Lock, History, LayoutGrid, List, ArrowRight, Thermometer, Bed, Wind, Droplets, Box, QrCode, BadgeCheck } from 'lucide-react'
import { useData } from '../state'
import { useToast } from '../components/Toast'
import { usePersisted } from '../lib/prefs'
import { catalogColorFor } from '../../../shared/filament-match'
import { colorFamily } from '../../../shared/color-family'
import { EmptyState } from '../components/ui'
import { useI18n } from '../i18n'
import { ColorSwatch } from '../components/bits'
import { isOpened, needsBorder, clampPct } from '../lib/ui'
import { SpoolModal } from '../components/SpoolModal'
import { Modal } from '../components/Modal'
import type { Spool, PrintLogEntry, AmsTray } from '../../../shared/types'
import { syncAmsSpools } from '../../../shared/ams-sync'
import { spoolFromCatalog } from '../../../shared/filament-match'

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

/** Carrete visto de frente: bridas gris claro y el filamento que queda, en su color. */
function SpoolVisual({ spool, size = 92 }: { spool: Spool; size?: number }): React.JSX.Element {
  const opened = isOpened(spool)
  const pct = opened ? clampPct(spool.remainingG, spool.netWeightG) / 100 : 1
  const id = React.useId().replace(/:/g, '')
  const hex = spool.colorHex || '#999999'
  const light = needsBorder(hex)
  const hub = 12
  const outer = 44
  // El hueco gastado se exagera un poco (curva) para que se note desde los primeros gramos.
  const shown = Math.pow(pct, 1.3)
  const rf = pct > 0 ? hub + 1.5 + (outer - hub - 1.5) * shown : 0
  const rings: number[] = []
  for (let r = hub + 3; r < rf - 0.5; r += 2.4) rings.push(r)
  const svg = (
    <svg width={size} height={size} viewBox="0 0 100 100" className="block">
      <defs>
        <radialGradient id={`fl${id}`} cx="45%" cy="40%" r="65%">
          <stop offset="0%" stopColor="#f4f4f2" />
          <stop offset="75%" stopColor="#e6e6e3" />
          <stop offset="100%" stopColor="#d6d6d2" />
        </radialGradient>
        <radialGradient id={`fi${id}`} cx="40%" cy="35%" r="70%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.28" />
          <stop offset="60%" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="100%" stopColor="#000000" stopOpacity="0.16" />
        </radialGradient>
        <pattern id={`gr${id}`} width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="3" height="3" fill="#d3d3ce" />
          <line x1="0" y1="0" x2="0" y2="3" stroke="#bfbfb9" strokeWidth="1.3" />
        </pattern>
      </defs>
      <circle cx="50" cy="50" r="48" fill={`url(#fl${id})`} stroke="#c4c4bf" strokeWidth="0.9" />
      {/* Hueco gastado: canal rayado gris donde ya no hay filamento */}
      <circle cx="50" cy="50" r={outer} fill={`url(#gr${id})`} stroke="#c9c9c4" strokeWidth="0.6" />
      {rf > 0 && (
        <>
          <circle cx="50" cy="50" r={rf} fill={hex} stroke={light ? '#b8b0a4' : 'rgba(0,0,0,0.25)'} strokeWidth="0.9" />
          {rings.map((r) => (
            <circle key={r} cx="50" cy="50" r={r} fill="none" stroke={light ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.13)'} strokeWidth="0.6" />
          ))}
          <circle cx="50" cy="50" r={rf} fill={`url(#fi${id})`} />
          <circle cx="50" cy="50" r={rf + 0.9} fill="none" stroke="#ffffff" strokeOpacity="0.9" strokeWidth="1" />
        </>
      )}
      {/* Agujeros de la brida y brillo */}
      {[0, 120, 240].map((a) => (
        <ellipse key={a} cx="50" cy="50" rx="1.8" ry="3.4" fill="#c9c9c4" stroke="#b4b4af" strokeWidth="0.5" transform={`rotate(${a} 50 50) translate(0 -${(outer + 48) / 2 + 0.5})`} opacity={rf > outer - 3 ? 0 : 0.9} />
      ))}
      <path d="M14 36 A40 40 0 0 1 40 12" fill="none" stroke="#ffffff" strokeOpacity="0.55" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="50" cy="50" r={hub} fill="#e2e2df" stroke="#c4c4bf" strokeWidth="0.8" />
      <circle cx="50" cy="50" r={hub - 4} fill="none" stroke="#cfcfca" strokeWidth="0.6" />
      <circle cx="50" cy="50" r="6.5" fill="#f4efe6" stroke="#bdbdb8" strokeWidth="0.8" />
    </svg>
  )
  if (opened) return svg
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      {svg}
      <div className="vac-bag absolute -inset-1.5 rounded-[16px]" />
    </div>
  )
}

function TempChips({ spool }: { spool: Spool }): React.JSX.Element {
  const { t } = useI18n()
  const tp = spool.temp
  if (!tp) return <div className="text-[11px] text-gray-500 rounded-lg bg-ink-750 px-2.5 py-1.5">{t('inv.noTemp')}</div>
  const cell = (icon: React.ReactNode, label: string, value?: string): React.JSX.Element => (
    <div className="flex items-center gap-1.5 rounded-lg bg-ink-750 px-2 py-1.5 min-w-0" title={label}>
      <span className="shrink-0 text-gray-500">{icon}</span>
      <span className="min-w-0">
        <span className="block text-[9.5px] uppercase tracking-wide text-gray-500 leading-none">{label}</span>
        <span className="block text-[12px] font-semibold tabular-nums truncate leading-tight mt-0.5">{value || '—'}</span>
      </span>
    </div>
  )
  return (
    <div className="grid grid-cols-2 gap-1.5">
      {cell(<Thermometer size={13} className="text-accent-amber" />, t('inv.nozzle'), `${tp.nozzleMin}–${tp.nozzleMax} °C`)}
      {cell(<Bed size={13} className="text-accent-blue" />, t('inv.bed'), `${tp.bedMin}–${tp.bedMax} °C`)}
      {cell(<Wind size={13} />, t('inv.fan'), tp.fan)}
      {cell(<Droplets size={13} className="text-accent-blue" />, t('inv.drying'), tp.drying)}
    </div>
  )
}

interface SpoolActions {
  onEdit: () => void
  onUse: () => void
  onOpen: () => void
  onHistory: () => void
}

/** Botón "AMS": elige ranura (o quita la bobina del AMS). */
function AmsPicker({ spool, units, all }: { spool: Spool; units: number; all: Spool[] }): React.JSX.Element {
  const { updateSpool } = useData()
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const ref = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent): void => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])
  const put = (u: number, sl: number): void => {
    const other = all.find((s) => s.id !== spool.id && s.amsSlot === sl && (s.amsUnit ?? 0) === u)
    if (other) updateSpool(other.id, { amsUnit: null, amsSlot: null })
    updateSpool(spool.id, { amsUnit: u, amsSlot: sl })
    setOpen(false)
  }
  return (
    <div ref={ref} className="relative" onClick={(e) => e.stopPropagation()}>
      <button className="btn-ghost py-1 px-2 text-xs" title={t('inv.pickSlot')} onClick={() => setOpen((v) => !v)}>
        <ArrowRight size={12} /> {t('inv.toAms')}
      </button>
      {open && (
        <div className="absolute left-0 bottom-9 z-30 w-56 card p-2.5 shadow-xl">
          <div className="text-[11px] text-gray-500 mb-2">{t('inv.pickSlot')}</div>
          {Array.from({ length: units }, (_, u) => (
            <div key={u} className="mb-1.5">
              {units > 1 && <div className="text-[10px] text-gray-500 mb-1">AMS {u + 1}</div>}
              <div className="grid grid-cols-4 gap-1.5">
                {[0, 1, 2, 3].map((sl) => {
                  const occ = all.find((s) => s.amsSlot === sl && (s.amsUnit ?? 0) === u)
                  const here = occ?.id === spool.id
                  return (
                    <button
                      key={sl}
                      onClick={() => put(u, sl)}
                      title={occ ? `${occ.brand} ${occ.colorName}` : t('inv.freeSlot', { n: sl + 1 })}
                      className={`h-12 rounded-lg border flex flex-col items-center justify-center gap-1 text-[11px] ${here ? 'border-bambu bg-bambu/10' : 'border-ink-600 hover:border-bambu/60'}`}
                    >
                      <span className="w-3.5 h-3.5 rounded-full" style={{ background: occ ? occ.colorHex : 'transparent', border: occ ? (needsBorder(occ.colorHex) ? '1px solid #c7b9a3' : 'none') : '1px dashed #b8aca2' }} />
                      {sl + 1}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
          {spool.amsSlot != null && (
            <button className="w-full mt-1 text-xs text-gray-500 hover:text-gray-200 py-1" onClick={() => { updateSpool(spool.id, { amsUnit: null, amsSlot: null }); setOpen(false) }}>
              {t('inv.removeAms')}
            </button>
          )}
        </div>
      )}
    </div>
  )
}

function IconBtn({ title, onClick, danger, children }: { title: string; onClick: () => void; danger?: boolean; children: React.ReactNode }): React.JSX.Element {
  return (
    <button
      title={title}
      onClick={(e) => { e.stopPropagation(); onClick() }}
      className={`p-1 rounded-lg text-gray-500 hover:bg-ink-700 ${danger ? 'hover:text-accent-red' : 'hover:text-gray-200'}`}
    >
      {children}
    </button>
  )
}

function SpoolCard({ spool, low, ams, units, all, ...a }: { spool: Spool; low: boolean; ams?: boolean; units: number; all: Spool[] } & SpoolActions): React.JSX.Element {
  const { t } = useI18n()
  const { deleteSpool, updateSpool, catalog } = useData()
  const { confirm } = useToast()
  const opened = isOpened(spool)
  const pct = clampPct(spool.remainingG, spool.netWeightG)
  // Si la bobina está en el catálogo, se pinta con el color exacto que publica el fabricante.
  const exact = React.useMemo(() => catalogColorFor(spool, catalog), [spool, catalog])
  const shownHex = exact?.hex ?? spool.colorHex
  const light = needsBorder(shownHex)
  const badge = 'rounded-md px-1.5 py-0.5 text-[10.5px] font-medium'
  return (
    <div
      className="card card-hover relative p-4 flex flex-col gap-3"
      draggable
      onDragStart={(e) => e.dataTransfer.setData('text/x-spool', spool.id)}
    >
      {ams && spool.amsSlot != null && (
        <div className="flex items-center gap-1.5 -mb-1">
          <span className="rounded-full bg-bambu text-on-bambu px-2.5 py-0.5 text-[11px] font-medium">
            {t('inv.slot', { n: spool.amsSlot + 1 })}{units > 1 ? ` · AMS ${(spool.amsUnit ?? 0) + 1}` : ''}
          </span>
        </div>
      )}
      <div className="flex gap-3.5 items-start">
        <div className="shrink-0" style={{ width: 96 }}>
          <SpoolVisual spool={{ ...spool, colorHex: shownHex }} size={96} />
          <div className="mt-2 rounded-md px-1.5 py-1 text-center shadow-sm border" style={{ background: 'rgb(var(--c-ink-750))', borderColor: 'rgb(var(--c-ink-600))' }} title={`${spool.brand} · ${spool.colorName}`}>
            <div className="text-[9.5px] font-bold uppercase tracking-wide truncate leading-tight">{spool.brand}</div>
            <div className="text-[10px] text-gray-500 truncate leading-tight flex items-center justify-center gap-1">
              <span className="w-2 h-2 rounded-full shrink-0" style={{ background: shownHex, boxShadow: light ? 'inset 0 0 0 1px #c7b9a3' : undefined }} />
              {spool.colorName}
              {exact && <BadgeCheck size={10} className="text-[#3f7d4e] shrink-0" aria-label={t('inv.exactColor')} />}
            </div>
          </div>
        </div>
        <div className="min-w-0 flex-1 pt-0.5">
          <div className="font-semibold text-[15px] leading-snug truncate" title={spool.material}>{spool.material}</div>
          <div className="flex flex-wrap gap-1 mt-2">
            <span className={`${badge} border border-bambu/30 text-bambu`}>{spool.type}</span>
            {low ? (
              <span className={`${badge} bg-accent-coral/15 text-accent-coral`}>{t('inv.lowBadge')}</span>
            ) : opened ? (
              <span className={`${badge} bg-[#3f7d4e]/15 text-[#3f7d4e]`}>{t('inv.opened')}</span>
            ) : (
              <span className={`${badge} bg-ink-700 text-gray-400`}><Lock size={9} className="inline -mt-px mr-0.5" />{t('inv.sealed')}</span>
            )}
          </div>
          {spool.priceEUR ? <div className="text-[11px] text-gray-500 mt-2">{spool.priceEUR.toLocaleString('es-ES', { style: 'currency', currency: 'EUR' })}</div> : null}
        </div>
      </div>

      <div>
        <div className="flex items-baseline justify-between text-xs">
          <span>
            <b className={`text-[15px] tabular-nums ${low ? 'text-accent-red' : ''}`}>{Math.round(spool.remainingG)} g</b>
            <span className="text-gray-500"> / {Math.round(spool.netWeightG)} g</span>
          </span>
          <span className="text-gray-500 tabular-nums">{Math.round(pct)}%</span>
        </div>
        <div className="h-2 rounded-full bg-ink-700 overflow-hidden mt-1.5">
          <div
            className="h-full rounded-full bar-grow"
            style={{ width: `${pct}%`, background: low ? '#c84b58' : spool.colorHex, boxShadow: light ? 'inset 0 0 0 1px #c7b9a3' : undefined }}
          />
        </div>
      </div>

      <TempChips spool={spool} />
      {spool.temp?.enclosure && <div className="text-[11px] text-accent-amber -mt-1.5 flex items-center gap-1"><Box size={12} /> {t('temp.enclosure')}</div>}
      {spool.notes && <div className="text-[11px] text-gray-500 italic truncate -mt-1">{spool.notes}</div>}

      <div className="flex items-center gap-0.5 mt-auto pt-1 -mx-1">
        {opened ? (
          <button className="btn-primary py-1 px-2.5 text-xs" onClick={a.onUse}><Minus size={12} /> {t('inv.use')}</button>
        ) : (
          <button className="btn-primary py-1 px-2.5 text-xs" onClick={a.onOpen}><PackageOpen size={12} /> {t('inv.open')}</button>
        )}
        <AmsPicker spool={spool} units={units} all={all} />
        <div className="flex-1" />
        {opened && <IconBtn title={t('inv.reseal')} onClick={() => updateSpool(spool.id, { opened: false })}><Lock size={14} /></IconBtn>}
        <IconBtn title={t('inv.history')} onClick={a.onHistory}><History size={14} /></IconBtn>
        <IconBtn title={t('inv.edit')} onClick={a.onEdit}><Pencil size={14} /></IconBtn>
        <IconBtn
          title={t('inv.delete')}
          danger
          onClick={() => { void confirm(t('inv.confirmDelete', { name: `${spool.brand} ${spool.colorName}` }), { danger: true, yes: t('inv.delete') }).then((ok) => { if (ok) deleteSpool(spool.id) }) }}
        >
          <Trash2 size={14} />
        </IconBtn>
      </div>
    </div>
  )
}

function SpoolRow({ spool, low, units, all, ...a }: { spool: Spool; low: boolean; units: number; all: Spool[] } & SpoolActions): React.JSX.Element {
  const { t } = useI18n()
  const { deleteSpool } = useData()
  const { confirm } = useToast()
  const opened = isOpened(spool)
  const pct = clampPct(spool.remainingG, spool.netWeightG)
  const tp = spool.temp
  return (
    <div className="flex items-center gap-3 px-4 py-2.5">
      <SpoolVisual spool={spool} size={38} />
      <div className="w-52 min-w-0">
        <div className="text-sm font-medium truncate">{spool.brand} {spool.material}</div>
        <div className="text-xs text-gray-500 truncate">{spool.colorName}</div>
      </div>
      <span className="chip py-0.5 w-16 justify-center">{spool.type}</span>
      <span className="text-xs text-gray-500 w-28">{opened ? t('inv.opened') : t('inv.sealed')}{spool.amsSlot != null ? ` · ${t('inv.slot', { n: spool.amsSlot + 1 })}` : ''}</span>
      <span className="text-[11px] text-gray-500 w-44 truncate tabular-nums">
        {tp ? `${tp.nozzleMin}–${tp.nozzleMax} °C · ${t('inv.bed').toLowerCase()} ${tp.bedMin}–${tp.bedMax} °C` : t('inv.noTemp')}
      </span>
      <div className="flex-1">
        <div className="h-1.5 rounded-full bg-ink-700 overflow-hidden">
          <div className="h-full rounded-full" style={{ width: `${pct}%`, background: low ? '#c84b58' : spool.colorHex, boxShadow: needsBorder(spool.colorHex) ? 'inset 0 0 0 1px #c7b9a3' : undefined }} />
        </div>
      </div>
      <span className={`w-24 text-right text-sm font-semibold tabular-nums ${low ? 'text-accent-red' : ''}`}>{Math.round(spool.remainingG)} g</span>
      <div className="flex items-center gap-1">
        {opened ? (
          <button className="btn-ghost py-1 px-2 text-xs" onClick={a.onUse}><Minus size={12} /> {t('inv.use')}</button>
        ) : (
          <button className="btn-primary py-1 px-2 text-xs" onClick={a.onOpen}>{t('inv.open')}</button>
        )}
        <AmsPicker spool={spool} units={units} all={all} />
        <IconBtn title={t('inv.history')} onClick={a.onHistory}><History size={14} /></IconBtn>
        <IconBtn title={t('inv.edit')} onClick={a.onEdit}><Pencil size={14} /></IconBtn>
        <IconBtn title={t('inv.delete')} danger onClick={() => { void confirm(t('inv.confirmDelete', { name: `${spool.brand} ${spool.colorName}` }), { danger: true, yes: t('inv.delete') }).then((ok) => { if (ok) deleteSpool(spool.id) }) }}><Trash2 size={14} /></IconBtn>
      </div>
    </div>
  )
}

type StateFilter = 'all' | 'opened' | 'sealed' | 'low'

export function Inventory(): React.JSX.Element {
  const { data, updateSpool, addSpool, catalog, ams } = useData()
  const { t } = useI18n()
  const [modalOpen, setModalOpen] = useState(false)
  useEffect(() => {
    const onSearch = (e: Event): void => {
      setQ(String((e as CustomEvent<string>).detail ?? ''))
      setTypeFilter('__all__'); setColorFilter('__all__'); setStateFilter('all')
    }
    window.addEventListener('nuum:search', onSearch)
    return () => window.removeEventListener('nuum:search', onSearch)
  }, [])
  useEffect(() => {
    const onNew = (): void => { setEditing(null); setModalOpen(true) }
    window.addEventListener('nuum:new-spool', onNew)
    return () => window.removeEventListener('nuum:new-spool', onNew)
  }, [])
  const [editing, setEditing] = useState<Spool | null>(null)
  const [usingSpool, setUsingSpool] = useState<Spool | null>(null)
  const [historySpool, setHistorySpool] = useState<Spool | null>(null)
  const [openConfirm, setOpenConfirm] = useState<Spool | null>(null)
  const [q, setQ] = useState('')
  const [typeFilter, setTypeFilter] = usePersisted<string>('inv-type', '__all__')
  const [stateFilter, setStateFilter] = usePersisted<StateFilter>('inv-state', 'all', ['all', 'opened', 'sealed', 'low'])
  const [colorFilter, setColorFilter] = usePersisted<string>('inv-color', '__all__')
  const [view, setView] = usePersisted<'cards' | 'list'>('inv-view', 'cards', ['cards', 'list'])
  const [dropOver, setDropOver] = useState<string | null>(null)
  const [sort, setSort] = usePersisted<'remaining-asc' | 'remaining-desc' | 'name' | 'recent'>('inv-sort', 'remaining-asc', ['remaining-asc', 'remaining-desc', 'name', 'recent'])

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
  const liveTrays = ams.connected ? ams.trays : []
  const amsUnits = Math.max(1, ...inAms.map((s) => (s.amsUnit ?? 0) + 1), ...liveTrays.map((tr) => tr.unit + 1))
  // Ranuras del AMS con un filamento que no está en el inventario (según lo que informa la impresora).
  const unknownTrays = liveTrays.length && data.settings.amsAutoSync
    ? syncAmsSpools(data.spools, liveTrays, data.settings.rfidEnabled !== false).unknown
    : []
  const addFromTray = (tr: AmsTray): void => {
    const base = spoolFromCatalog({ type: tr.type, color: tr.colorHex }, catalog)
    const remaining = tr.remainPercent !== undefined && tr.remainPercent >= 0 ? Math.round((base.netWeightG * tr.remainPercent) / 100) : base.remainingG
    addSpool({ ...base, remainingG: remaining, amsUnit: tr.unit, amsSlot: tr.slot, rfidUid: tr.rfidUid, notes: 'Añadida desde el AMS' })
  }
  const colorFamilies = useMemo(() => {
    const m = new Map<string, number>()
    for (const s of data.spools) { const f = colorFamily(s.colorHex); m.set(f, (m.get(f) ?? 0) + 1) }
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }, [data.spools])
  const { notify } = useToast()
  const printLabels = async (ids: string[]): Promise<void> => {
    if (!ids.length) return
    const r = await window.api.printLabels(ids)
    if (r.canceled) return
    if (r.ok) notify(t('lab.done', { n: ids.length, f: (r.file ?? '').split(/[\\/]/).pop() ?? '' }))
    else notify(t('exp.error', { e: r.error ?? '' }), undefined, 'error')
  }
  const lowList = data.spools.filter(isLow)
  const kg = (g: number): string => (g / 1000).toLocaleString('es-ES', { maximumFractionDigits: 2 }) + ' kg'
  const shades = ['rgb(var(--c-bambu))', '#8c4a5c', '#c48a95', '#ddd2c1', '#b8aca2']

  const filtered = data.spools
    .filter((s) => {
      if (typeFilter !== '__all__' && s.type !== typeFilter) return false
      if (colorFilter !== '__all__' && colorFamily(s.colorHex) !== colorFilter) return false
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
  if (typeFilter === '__all__' && colorFilter === '__all__' && stateFilter === 'all' && !q && (inAms.length || liveTrays.length)) {
    for (let u = 0; u < amsUnits; u++) for (let sl = 0; sl < 4; sl++) {
      if (inAms.some((s) => (s.amsUnit ?? 0) === u && s.amsSlot === sl)) continue
      if (unknownTrays.some((tr) => tr.unit === u && tr.slot === sl)) continue
      freeSlots.push({ unit: u, slot: sl })
    }
  }
  const actions = (s: Spool): SpoolActions => ({
    onEdit: () => { setEditing(s); setModalOpen(true) },
    onUse: () => setUsingSpool(s),
    onOpen: () => setOpenConfirm(s),
    onHistory: () => setHistorySpool(s)
  })
  const chip = (on: boolean): string =>
    `whitespace-nowrap rounded-full border px-3 py-1.5 text-xs transition-colors ${on ? 'bg-bambu border-bambu text-on-bambu' : 'border-ink-600 text-gray-400 hover:text-gray-200'}`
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
          <div className="text-[11px] text-gray-500 mt-1">{t('inv.freeSlots', { n: amsUnits * 4 - inAms.length - unknownTrays.length })}</div>
        </div>
        <button className="card p-4 text-left" onClick={() => setStateFilter(stateFilter === 'low' ? 'all' : 'low')}>
          <div className="text-xs text-gray-500">{t('inv.lowStock')}</div>
          <div className={`text-2xl font-bold mt-0.5 ${lowList.length ? 'text-accent-coral' : ''}`}>{lowList.length}</div>
          <div className="text-[11px] text-gray-500 mt-1 truncate">
            {lowList.length ? lowList.map((s) => `${s.colorName} · ${Math.round(s.remainingG)} g`).join(' · ') : t('inv.noLow', { n: threshold })}
          </div>
        </button>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <div className="relative w-52">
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
        <select className="input w-auto py-1.5 text-xs" value={colorFilter} onChange={(e) => setColorFilter(e.target.value)} title={t('inv.colorFilter')}>
          <option value="__all__">{t('inv.allColors')}</option>
          {colorFamilies.map(([f, n]) => <option key={f} value={f}>{t('color.' + f)} ({n})</option>)}
        </select>
        <div className="flex-1" />
        <select className="input w-auto py-1.5 text-xs" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
          <option value="remaining-asc">{t('inv.sortRemainingAsc')}</option>
          <option value="remaining-desc">{t('inv.sortRemainingDesc')}</option>
          <option value="name">{t('inv.sortName')}</option>
          <option value="recent">{t('inv.sortRecent')}</option>
        </select>
        <div className="flex rounded-xl border border-ink-600 overflow-hidden">
          <button className={`px-2.5 py-1.5 ${view === 'cards' ? 'bg-bambu text-on-bambu' : 'text-gray-500'}`} title={t('inv.viewCards')} onClick={() => setView('cards')}><LayoutGrid size={15} /></button>
          <button className={`px-2.5 py-1.5 ${view === 'list' ? 'bg-bambu text-on-bambu' : 'text-gray-500'}`} title={t('inv.viewList')} onClick={() => setView('list')}><List size={15} /></button>
        </div>
        <button className="btn-ghost py-1.5" title={t('lab.hint')} onClick={() => void printLabels(filtered.map((x) => x.id))}><QrCode size={15} /> {t('lab.button')}</button>
        <button className="btn-primary py-1.5" onClick={() => { setEditing(null); setModalOpen(true) }}>
          <Plus size={16} /> {t('inv.addSpool')}
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={PackageOpen}
            title={data.spools.length ? t('inv.noMatch') : t('empty.invTitle')}
            text={data.spools.length ? undefined : t('empty.invText')}
            action={data.spools.length ? undefined : <button className="btn-primary" onClick={() => { setEditing(null); setModalOpen(true) }}><Plus size={16} /> {t('inv.addSpool')}</button>}
          />
        </div>
      ) : view === 'list' ? (
        <div className="card divide-y divide-ink-700/60 overflow-visible">
          {filtered.map((s) => <SpoolRow key={s.id} spool={s} low={isLow(s)} units={amsUnits} all={data.spools} {...actions(s)} />)}
        </div>
      ) : (
        <>
          {(amsSpools.length > 0 || freeSlots.length > 0 || unknownTrays.length > 0) && (
            <div>
              {section(t('inv.amsNow') + (liveTrays.length ? ' · ' + t('inv.amsLive') : ''))}
              <div className="grid grid-cols-4 gap-3">
                {amsSpools.map((s) => <SpoolCard key={s.id} spool={s} low={isLow(s)} ams units={amsUnits} all={data.spools} {...actions(s)} />)}
                {unknownTrays.map((tr) => (
                  <div key={`u-${tr.unit}-${tr.slot}`} className="rounded-2xl border-2 border-dashed border-bambu/40 bg-bambu/5 p-4 flex flex-col items-center justify-center text-center gap-2 min-h-[260px]">
                    <span className="rounded-full bg-bambu text-on-bambu px-2.5 py-0.5 text-[11px] font-medium">
                      {t('inv.slot', { n: tr.slot + 1 })}{amsUnits > 1 ? ` · AMS ${tr.unit + 1}` : ''}
                    </span>
                    <span className="w-12 h-12 rounded-full border-4 border-[#e2e2df]" style={{ background: tr.colorHex ?? '#999' }} />
                    <span className="text-sm font-medium">{tr.type ?? '?'} · {tr.colorHex ?? ''}</span>
                    <span className="text-[11px] text-gray-500 px-2">{t('inv.amsUnknown')}</span>
                    <button className="btn-primary py-1 px-3 text-xs" onClick={() => addFromTray(tr)}><Plus size={12} /> {t('inv.amsAdd')}</button>
                  </div>
                ))}
                {freeSlots.map((f) => (
                  <div
                    key={`${f.unit}-${f.slot}`}
                    onDragOver={(e) => { e.preventDefault(); setDropOver(`${f.unit}-${f.slot}`) }}
                    onDragLeave={() => setDropOver(null)}
                    onDrop={(e) => {
                      e.preventDefault(); setDropOver(null)
                      const id = e.dataTransfer.getData('text/x-spool')
                      if (id) updateSpool(id, { amsUnit: f.unit, amsSlot: f.slot })
                    }}
                    className={`rounded-2xl border-2 border-dashed p-4 flex flex-col items-center justify-center text-center gap-1.5 min-h-[260px] transition-colors ${dropOver === `${f.unit}-${f.slot}` ? 'border-bambu bg-bambu/5' : 'border-ink-600'}`}
                  >
                    <span className="w-10 h-10 rounded-full border-2 border-dashed border-ink-500 grid place-items-center text-gray-500"><Plus size={18} /></span>
                    <span className="text-sm font-medium text-gray-400">{t('inv.freeSlot', { n: f.slot + 1 })}{amsUnits > 1 ? ` · AMS ${f.unit + 1}` : ''}</span>
                    <span className="text-[11px] text-gray-500">{t('inv.dropHere')}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {shelf.length > 0 && (
            <div>
              {section(t('inv.shelf', { n: shelf.length }))}
              <div className="grid grid-cols-4 gap-3">
                {shelf.map((s) => <SpoolCard key={s.id} spool={s} low={isLow(s)} units={amsUnits} all={data.spools} {...actions(s)} />)}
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
