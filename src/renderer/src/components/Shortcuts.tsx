import React from 'react'
import { Modal } from './Modal'
import { useI18n } from '../i18n'

const ROWS: [string, string][] = [
  ['Alt + 1 … 7', 'kb.nav'],
  ['Ctrl + K', 'kb.search'],
  ['Ctrl + O', 'kb.open'],
  ['Ctrl + N', 'kb.new'],
  ['Ctrl + Shift + D', 'kb.theme'],
  ['? / F1', 'kb.help']
]

export function Shortcuts({ open, onClose }: { open: boolean; onClose: () => void }): React.JSX.Element | null {
  const { t } = useI18n()
  return (
    <Modal open={open} onClose={onClose} title={t('kb.title')}>
      <div className="divide-y divide-ink-700/50">
        {ROWS.map(([k, d]) => (
          <div key={k} className="flex items-center justify-between py-2.5 text-sm">
            <span>{t(d)}</span>
            <kbd className="px-2 py-1 rounded-lg bg-ink-700/70 text-xs text-gray-300 font-mono">{k}</kbd>
          </div>
        ))}
      </div>
    </Modal>
  )
}
