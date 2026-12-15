import React, { createContext, useContext, useState, useCallback, useRef } from 'react'
import { CheckCircle2, AlertTriangle, XCircle, Info, X } from 'lucide-react'
import { needsBorder } from '../lib/ui'

type Kind = 'ok' | 'warn' | 'error' | 'info'

interface Toast {
  id: number
  text: string
  hex?: string
  kind: Kind
  /** Aviso con botones: se queda hasta que se pulsa uno. */
  ask?: { yes: string; no: string; danger?: boolean; done: (v: boolean) => void }
}

interface ToastCtx {
  /** Aviso que se va solo. Con `hex` enseña el color; con `kind` cambia el icono. */
  notify: (text: string, hex?: string, kind?: Kind) => void
  /** Pregunta en un aviso flotante (en vez de una ventana): resuelve true si se acepta. */
  confirm: (text: string, opts?: { yes?: string; no?: string; danger?: boolean }) => Promise<boolean>
}

const Ctx = createContext<ToastCtx | null>(null)

const ICON: Record<Kind, { Icon: React.ElementType; cls: string }> = {
  ok: { Icon: CheckCircle2, cls: 'text-[#3f7d4e]' },
  warn: { Icon: AlertTriangle, cls: 'text-accent-amber' },
  error: { Icon: XCircle, cls: 'text-accent-coral' },
  info: { Icon: Info, cls: 'text-accent-blue' }
}

/** Si el color que llega es de aviso (ámbar/rojo del código antiguo), se traduce al tipo. */
function kindFromHex(hex?: string): Kind | undefined {
  if (!hex) return undefined
  const h = hex.toLowerCase()
  if (h === '#ef4444') return 'error'
  if (h === '#f59e0b') return 'warn'
  return undefined
}

export function ToastProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const [toasts, setToasts] = useState<Toast[]>([])
  const counter = useRef(0)

  const remove = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), [])

  const notify = useCallback((text: string, hex?: string, kind?: Kind) => {
    const id = ++counter.current
    const k = kind ?? kindFromHex(hex) ?? 'ok'
    const shownHex = kindFromHex(hex) ? undefined : hex
    setToasts((t) => [...t.slice(-3), { id, text, hex: shownHex, kind: k }])
    setTimeout(() => remove(id), k === 'error' || k === 'warn' ? 5000 : 2800)
  }, [remove])

  const confirm = useCallback(
    (text: string, opts?: { yes?: string; no?: string; danger?: boolean }) =>
      new Promise<boolean>((resolve) => {
        const id = ++counter.current
        setToasts((t) => [
          ...t,
          {
            id,
            text,
            kind: opts?.danger ? 'warn' : 'info',
            ask: { yes: opts?.yes ?? 'Aceptar', no: opts?.no ?? 'Cancelar', danger: opts?.danger, done: (v) => { remove(id); resolve(v) } }
          }
        ])
      }),
    [remove]
  )

  return (
    <Ctx.Provider value={{ notify, confirm }}>
      {children}
      <div className="fixed bottom-5 right-5 z-[100] flex flex-col gap-2 items-end max-w-[360px]" role="status" aria-live="polite">
        {toasts.map((t) => {
          const { Icon, cls } = ICON[t.kind]
          return (
            <div key={t.id} className="toast-in card flex items-start gap-3 px-4 py-3 border-ink-500/40 bg-ink-800 w-full" style={{ boxShadow: 'var(--shadow-2)' }}>
              {t.hex ? (
                <span
                  className="inline-block w-6 h-6 rounded-md shrink-0 mt-0.5"
                  style={{ background: t.hex, border: needsBorder(t.hex) ? '1px solid rgb(var(--c-ink-500))' : '1px solid rgba(0,0,0,0.25)' }}
                />
              ) : (
                <Icon size={19} className={`${cls} shrink-0 mt-0.5`} />
              )}
              <div className="flex-1 min-w-0">
                <div className="text-sm text-gray-100 leading-snug">{t.text}</div>
                {t.ask && (
                  <div className="flex gap-2 mt-2.5">
                    <button className={t.ask.danger ? 'btn-danger py-1 px-3 text-xs' : 'btn-primary py-1 px-3 text-xs'} onClick={() => t.ask!.done(true)} autoFocus>
                      {t.ask.yes}
                    </button>
                    <button className="btn-ghost py-1 px-3 text-xs" onClick={() => t.ask!.done(false)}>{t.ask.no}</button>
                  </div>
                )}
              </div>
              {!t.ask && (
                <button className="text-gray-500 hover:text-gray-300 shrink-0" onClick={() => remove(t.id)} aria-label="Cerrar">
                  <X size={14} />
                </button>
              )}
            </div>
          )
        })}
      </div>
    </Ctx.Provider>
  )
}

export function useToast(): ToastCtx {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useToast must be used within ToastProvider')
  return ctx
}
