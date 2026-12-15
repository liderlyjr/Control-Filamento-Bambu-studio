import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Search, CornerDownLeft } from 'lucide-react'
import { useData } from '../state'
import { useI18n } from '../i18n'
import { ColorSwatch } from './bits'

export interface PaletteItem {
  id: string
  group: string
  label: string
  hint?: string
  hex?: string
  icon?: React.ElementType
  run: () => void
}

const norm = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

/** Buscador global (Ctrl+K): páginas, acciones, bobinas e impresiones. */
export function Palette({ open, onClose, base, openSpool }: { open: boolean; onClose: () => void; base: PaletteItem[]; openSpool: (query: string) => void }): React.JSX.Element | null {
  const { data } = useData()
  const { t } = useI18n()
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) { setQ(''); setSel(0); setTimeout(() => input.current?.focus(), 30) }
  }, [open])

  const items = useMemo<PaletteItem[]>(() => {
    const spools: PaletteItem[] = data.spools.filter((s) => !s.archived).map((s) => ({
      id: 's' + s.id, group: t('pal.spools'), label: `${s.brand} ${s.material} · ${s.colorName}`,
      hint: `${Math.round(s.remainingG)} g`, hex: s.colorHex, run: () => openSpool(`${s.brand} ${s.colorName}`)
    }))
    const prints: PaletteItem[] = [...data.printLog].sort((a, b) => +new Date(b.date) - +new Date(a.date)).slice(0, 60).map((e) => ({
      id: 'p' + e.id, group: t('pal.prints'), label: e.taskName ?? t('pal.print'),
      hint: `${Math.round(e.grams)} g · ${e.date.slice(0, 10)}`, run: () => openSpool('')
    }))
    return [...base, ...spools, ...prints]
  }, [base, data.spools, data.printLog, openSpool, t])

  const results = useMemo(() => {
    const needle = norm(q.trim())
    if (!needle) return items.filter((i) => i.group === t('pal.actions') || i.group === t('pal.pages')).slice(0, 12)
    const words = needle.split(/\s+/)
    return items.filter((i) => { const h = norm(i.label + ' ' + (i.hint ?? '')); return words.every((w) => h.includes(w)) }).slice(0, 12)
  }, [items, q, t])

  useEffect(() => { setSel(0) }, [q])
  if (!open) return null

  const run = (i?: PaletteItem): void => { if (!i) return; onClose(); i.run() }
  const onKey = (e: React.KeyboardEvent): void => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(results.length - 1, s + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)) }
    else if (e.key === 'Enter') { e.preventDefault(); run(results[sel]) }
    else if (e.key === 'Escape') onClose()
  }

  let last = ''
  return (
    <div className="fixed inset-0 z-[120] flex items-start justify-center pt-[14vh] bg-black/50 backdrop-blur-sm fade-in" onMouseDown={onClose}>
      <div className="card w-full max-w-xl overflow-hidden" style={{ boxShadow: 'var(--shadow-2)' }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 px-4 py-3 border-b border-ink-600/60">
          <Search size={18} className="text-gray-500" />
          <input ref={input} className="flex-1 bg-transparent outline-none text-[15px] placeholder:text-gray-600" placeholder={t('pal.placeholder')} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} />
          <kbd className="px-1.5 py-0.5 rounded bg-ink-700/70 text-[10px] text-gray-400 font-mono">Esc</kbd>
        </div>
        <div className="max-h-[48vh] overflow-y-auto py-1.5">
          {results.length === 0 && <div className="px-4 py-8 text-center text-sm text-gray-500">{t('pal.none')}</div>}
          {results.map((r, i) => {
            const head = r.group !== last ? <div className="px-4 pt-2 pb-1 text-[10.5px] uppercase tracking-wider text-gray-500">{r.group}</div> : null
            last = r.group
            const Icon = r.icon
            return (
              <React.Fragment key={r.id}>
                {head}
                <button onMouseEnter={() => setSel(i)} onClick={() => run(r)} className={`w-full flex items-center gap-3 px-4 py-2 text-left text-sm ${i === sel ? 'bg-bambu/10' : ''}`}>
                  {r.hex ? <ColorSwatch hex={r.hex} size={20} /> : Icon ? <Icon size={18} className="text-bambu" /> : <span className="w-[18px]" />}
                  <span className="flex-1 truncate">{r.label}</span>
                  {r.hint && <span className="text-xs text-gray-500 tabular-nums">{r.hint}</span>}
                  {i === sel && <CornerDownLeft size={13} className="text-gray-500" />}
                </button>
              </React.Fragment>
            )
          })}
        </div>
      </div>
    </div>
  )
}
