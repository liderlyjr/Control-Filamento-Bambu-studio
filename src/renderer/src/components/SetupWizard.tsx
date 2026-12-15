import React, { useEffect, useState } from 'react'
import { FolderOpen, UserRound, PartyPopper, Check } from 'lucide-react'
import nuumLogo from '../assets/nuum-logo.svg'
import { useData } from '../state'
import { useI18n } from '../i18n'
import type { SyncStatus } from '../../../shared/types'

/** Asistente de configuración en 3 pasos: carpeta compartida, sesión de Bambu y listo. */
export function SetupWizard({ onClose, goSettings }: { onClose: () => void; goSettings: () => void }): React.JSX.Element {
  const { data, updateSettings } = useData()
  const { t } = useI18n()
  const [step, setStep] = useState(0)
  const [sync, setSync] = useState<SyncStatus>({})
  useEffect(() => { void window.api.getSyncStatus().then(setSync) }, [])
  const account = data.settings.cloud?.account
  const finish = (): void => { updateSettings({ setupDone: true }); onClose() }

  const steps = [
    { icon: FolderOpen, title: t('wiz.s1') },
    { icon: UserRound, title: t('wiz.s2') },
    { icon: PartyPopper, title: t('wiz.s3') }
  ]

  return (
    <div className="fixed inset-0 z-[150] flex items-center justify-center bg-black/55 backdrop-blur-sm p-4 fade-in">
      <div className="card w-full max-w-xl p-7" style={{ boxShadow: 'var(--shadow-2)' }}>
        <div className="flex items-center gap-3 mb-5">
          <img src={nuumLogo} alt="" className="w-11 h-11 rounded-xl" />
          <div>
            <div className="font-semibold text-lg leading-tight">{t('wiz.title')}</div>
            <div className="text-xs text-gray-500">{t('wiz.sub')}</div>
          </div>
        </div>

        <div className="flex items-center gap-2 mb-6">
          {steps.map((s, i) => (
            <React.Fragment key={s.title}>
              <div className={`flex items-center gap-2 text-xs font-medium ${i <= step ? 'text-bambu' : 'text-gray-500'}`}>
                <span className={`w-6 h-6 rounded-full flex items-center justify-center ${i < step ? 'bg-bambu text-on-bambu' : i === step ? 'bg-bambu/15 text-bambu' : 'bg-ink-700 text-gray-500'}`}>
                  {i < step ? <Check size={13} /> : i + 1}
                </span>
                {s.title}
              </div>
              {i < steps.length - 1 && <div className="flex-1 h-px bg-ink-600" />}
            </React.Fragment>
          ))}
        </div>

        {step === 0 && (
          <div className="space-y-3 fade-in">
            <p className="text-sm text-gray-300">{t('wiz.folderText')}</p>
            {sync.folder ? (
              <div className="rounded-xl bg-[#3f7d4e]/10 text-[#3f7d4e] px-3 py-2 text-sm break-all">{t('wiz.folderOk')}: {sync.folder}</div>
            ) : (
              <button className="btn-primary" onClick={() => void window.api.chooseSyncFolder().then(setSync)}><FolderOpen size={16} /> {t('wiz.chooseFolder')}</button>
            )}
            <p className="text-xs text-gray-500">{t('wiz.folderHint')}</p>
          </div>
        )}
        {step === 1 && (
          <div className="space-y-3 fade-in">
            <p className="text-sm text-gray-300">{t('wiz.bambuText')}</p>
            {account ? (
              <div className="rounded-xl bg-[#3f7d4e]/10 text-[#3f7d4e] px-3 py-2 text-sm">{t('wiz.bambuOk')}: {account}</div>
            ) : (
              <button className="btn-primary" onClick={() => { updateSettings({ setupDone: true }); onClose(); goSettings() }}><UserRound size={16} /> {t('wiz.openBambu')}</button>
            )}
            <p className="text-xs text-gray-500">{t('wiz.bambuHint')}</p>
          </div>
        )}
        {step === 2 && (
          <div className="space-y-3 fade-in">
            <p className="text-sm text-gray-300">{t('wiz.doneText')}</p>
            <ul className="text-sm space-y-1.5">
              <li className="flex items-center gap-2"><Check size={15} className={sync.folder ? 'text-[#3f7d4e]' : 'text-gray-600'} /> {sync.folder ? t('wiz.sumFolder') : t('wiz.sumNoFolder')}</li>
              <li className="flex items-center gap-2"><Check size={15} className={account ? 'text-[#3f7d4e]' : 'text-gray-600'} /> {account ? t('wiz.sumBambu') : t('wiz.sumNoBambu')}</li>
            </ul>
            <p className="text-xs text-gray-500">{t('wiz.doneHint')}</p>
          </div>
        )}

        <div className="flex items-center justify-between mt-7">
          <button className="text-sm text-gray-500 hover:text-gray-300" onClick={finish}>{t('wiz.skip')}</button>
          <div className="flex gap-2">
            {step > 0 && <button className="btn-ghost" onClick={() => setStep(step - 1)}>{t('wiz.back')}</button>}
            {step < 2 ? (
              <button className="btn-primary" onClick={() => setStep(step + 1)}>{(step === 0 && !sync.folder) || (step === 1 && !account) ? t('wiz.later') : t('wiz.next')}</button>
            ) : (
              <button className="btn-primary" onClick={finish}>{t('wiz.start')}</button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
