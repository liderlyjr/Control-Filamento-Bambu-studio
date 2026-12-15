import React, { useEffect, useState } from 'react'
import { Sparkles } from 'lucide-react'
import { Modal } from './Modal'
import { useI18n } from '../i18n'
import { RELEASES } from '../changelog'

const KEY = 'nuum-seen-version'

/** Novedades de cada versión: se abre sola una vez tras actualizar y también a mano. */
export function WhatsNew({ open: forced, onClose }: { open?: boolean; onClose?: () => void }): React.JSX.Element | null {
  const { t } = useI18n()
  const [auto, setAuto] = useState(false)
  const [version, setVersion] = useState('')
  useEffect(() => {
    void window.api.appVersion().then((v) => {
      setVersion(v)
      let seen: string | null = null
      try { seen = localStorage.getItem(KEY) } catch { /* sin almacenamiento */ }
      // Primera instalación: no se enseña (ya sale el asistente).
      if (seen && seen !== v && RELEASES.some((r) => r.version === v)) setAuto(true)
      try { localStorage.setItem(KEY, v) } catch { /* sin almacenamiento */ }
    })
  }, [])
  const open = !!forced || auto
  const close = (): void => { setAuto(false); onClose?.() }
  const shown = RELEASES.slice(0, 3)
  return (
    <Modal open={open} onClose={close} title={t('new.title')} footer={<button className="btn-primary" onClick={close}>{t('new.ok')}</button>}>
      <div className="space-y-5">
        {shown.map((r, i) => (
          <div key={r.version}>
            <div className="flex items-center gap-2 mb-1.5">
              {i === 0 && <Sparkles size={16} className="text-bambu" />}
              <span className="font-semibold">{r.version}</span>
              <span className="text-xs text-gray-500">{r.title}</span>
              {r.version === version && <span className="chip text-bambu">{t('new.current')}</span>}
            </div>
            <ul className="list-disc pl-5 space-y-1 text-sm text-gray-300">
              {r.items.map((x) => <li key={x}>{x}</li>)}
            </ul>
          </div>
        ))}
      </div>
    </Modal>
  )
}
