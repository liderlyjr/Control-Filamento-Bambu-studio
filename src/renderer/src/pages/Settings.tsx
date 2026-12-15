import React, { useEffect, useState } from 'react'
import {
  Wifi,
  WifiOff,
  CloudOff,
  FolderOpen,
  FolderSearch,
  Loader2,
  CheckCircle2,
  XCircle,
  Database,
  Radar,
  Printer,
  Cloud,
  LogOut,
  Languages,
  GraduationCap,
  Scale,
  ShieldCheck,
  History,
  AlertTriangle
} from 'lucide-react'
import { useData } from '../state'
import { useTheme, useAccent, ACCENTS } from '../theme'
import { useToast } from '../components/Toast'
import { useI18n, type Lang } from '../i18n'
import type { StudioProfile, DiscoveredPrinter, SyncStatus } from '../../../shared/types'

export function Settings(): React.JSX.Element {
  const { data, ams, updateSettings, startTour } = useData()
  const { t, lang, setLang } = useI18n()
  const { printer } = data.settings

  const [ip, setIp] = useState(printer.ip)
  const [serial, setSerial] = useState(printer.serial)
  const [code, setCode] = useState(printer.accessCode)
  const [connecting, setConnecting] = useState(false)
  const [connResult, setConnResult] = useState<{ ok: boolean; error?: string } | null>(null)

  const [discovering, setDiscovering] = useState(false)
  const [found, setFound] = useState<DiscoveredPrinter[] | null>(null)

  const mode = printer.mode ?? 'lan'
  const setMode = (m: 'lan' | 'cloud'): void => updateSettings({ printer: { ...printer, mode: m } })
  const [devices, setDevices] = useState<import('../../../shared/types').BoundDevice[] | null>(null)
  const [devBusy, setDevBusy] = useState(false)

  const cloud = data.settings.cloud
  const [cAccount, setCAccount] = useState(cloud?.account ?? '')
  const [cPassword, setCPassword] = useState('')
  const [cCode, setCCode] = useState('')
  const [cRegion, setCRegion] = useState<'global' | 'china'>(cloud?.region ?? 'global')
  const [cBusy, setCBusy] = useState(false)
  const [cNeedCode, setCNeedCode] = useState(false)
  const [cMsg, setCMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const [studioPath, setStudioPath] = useState(data.settings.studioPath ?? '')
  const [profiles, setProfiles] = useState<StudioProfile[] | null>(null)
  const [scanning, setScanning] = useState(false)
  const [profQ, setProfQ] = useState('')

  useEffect(() => {
    if (!studioPath) {
      window.api.getStudioAutoPath().then((p) => {
        if (p) {
          setStudioPath(p)
          updateSettings({ studioPath: p })
        }
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const saveAndConnect = async (): Promise<void> => {
    const settings = { ip: ip.trim(), serial: serial.trim(), accessCode: code.trim(), autoConnect: printer.autoConnect }
    updateSettings({ printer: settings })
    setConnecting(true)
    setConnResult(null)
    const res = await window.api.connectPrinter(settings)
    setConnResult(res)
    setConnecting(false)
  }

  const disconnect = async (): Promise<void> => {
    await window.api.disconnectPrinter()
    setConnResult(null)
  }

  const scanNetwork = async (): Promise<void> => {
    setDiscovering(true)
    setFound(null)
    const res = await window.api.scanPrinters()
    setFound(res)
    setDiscovering(false)
  }

  const useFound = (p: DiscoveredPrinter): void => {
    setIp(p.ip)
    if (p.serial) setSerial(p.serial)
    setFound(null)
  }

  const loadDevices = async (): Promise<void> => {
    setDevBusy(true)
    setDevices(null)
    setConnResult(null)
    const res = await window.api.cloudDevices()
    setDevBusy(false)
    if (res.ok && res.devices) setDevices(res.devices)
    else setConnResult({ ok: false, error: res.error ?? t('set.noDevices') })
  }

  const connectCloudDevice = async (serialId: string): Promise<void> => {
    updateSettings({ printer: { ...printer, serial: serialId, mode: 'cloud' } })
    setConnecting(true)
    setConnResult(null)
    const res = await window.api.connectCloud(serialId)
    setConnResult(res)
    setConnecting(false)
  }

  const doCloudLogin = async (): Promise<void> => {
    setCBusy(true)
    setCMsg(null)
    const res = await window.api.cloudLogin(cAccount.trim(), cPassword, cRegion)
    setCBusy(false)
    if (res.ok && res.token) {
      updateSettings({ cloud: { account: cAccount.trim(), token: res.token, region: cRegion } })
      setCPassword('')
      setCNeedCode(false)
      setCMsg({ ok: true, text: t('set.loginOk') })
    } else if (res.needCode) {
      setCNeedCode(true)
      setCMsg({ ok: true, text: t('set.codeSent') })
    } else if (res.needTfa) {
      setCNeedCode(true)
      setCMsg({ ok: true, text: t('set.tfaPrompt') })
    } else {
      setCMsg({ ok: false, text: res.error ?? t('set.loginFail') })
    }
  }

  const doCloudCode = async (): Promise<void> => {
    setCBusy(true)
    setCMsg(null)
    const res = await window.api.cloudLoginCode(cAccount.trim(), cCode.trim(), cRegion)
    setCBusy(false)
    if (res.ok && res.token) {
      updateSettings({ cloud: { account: cAccount.trim(), token: res.token, region: cRegion } })
      setCNeedCode(false)
      setCCode('')
      setCMsg({ ok: true, text: t('set.loginOk') })
    } else {
      setCMsg({ ok: false, text: res.error ?? t('set.codeFail') })
    }
  }

  const cloudLogout = (): void => {
    updateSettings({ cloud: undefined })
    setCMsg(null)
    setCNeedCode(false)
  }

  const scanProfiles = async (): Promise<void> => {
    setScanning(true)
    const res = await window.api.getStudioProfiles(studioPath || undefined)
    setProfiles(res)
    setScanning(false)
  }

  const pickPath = async (): Promise<void> => {
    const p = await window.api.pickStudioPath()
    if (p) {
      setStudioPath(p)
      updateSettings({ studioPath: p })
    }
  }

  const filteredProfiles = (profiles ?? []).filter((p) =>
    !profQ ? true : `${p.name} ${p.vendor ?? ''} ${p.type ?? ''}`.toLowerCase().includes(profQ.toLowerCase())
  )

  return (
    <div className="max-w-3xl space-y-6">
      {/* Printer */}
      <div className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-semibold flex items-center gap-2">
            {ams.connected ? <Wifi size={18} className="text-bambu" /> : <WifiOff size={18} className="text-gray-500" />}
            {t('set.printerTitle')}
          </h2>
          <span className={`text-xs ${ams.connected ? 'text-bambu' : 'text-gray-500'}`}>
            {ams.connected ? t('common.connected') : t('common.notConnected')}
          </span>
        </div>

        {/* Connection mode */}
        <div className="flex items-center gap-3 mb-4">
          <span className="text-sm text-gray-400">{t('set.connMode')}:</span>
          <div className="flex gap-1 bg-ink-800 rounded-xl p-1">
            {(['lan', 'cloud'] as const).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                  mode === m ? 'bg-bambu text-on-bambu' : 'text-gray-400 hover:text-gray-200'
                }`}
              >
                {m === 'lan' ? t('set.modeLan') : t('set.modeCloud')}
              </button>
            ))}
          </div>
        </div>

        {mode === 'cloud' && (
          <div className="mb-4 rounded-xl border border-ink-700/60 bg-ink-900/40 p-3">
            <p className="text-xs text-gray-400 mb-3">{t('set.cloudConnInfo')}</p>
            {!cloud?.token ? (
              <p className="text-sm text-accent-amber">{t('set.noCloudLogin')}</p>
            ) : (
              <>
                <button className="btn-primary py-1.5" onClick={loadDevices} disabled={devBusy}>
                  {devBusy ? <Loader2 size={15} className="animate-spin" /> : <Cloud size={15} />}
                  {t('set.loadDevices')}
                </button>
                {devices && (
                  <div className="mt-3 space-y-1.5">
                    {devices.length === 0 ? (
                      <p className="text-xs text-gray-500">{t('set.noDevices')}</p>
                    ) : (
                      devices.map((d) => (
                        <div key={d.serial} className="w-full flex items-center gap-3 rounded-lg bg-ink-800 px-3 py-2">
                          <Printer size={16} className="text-bambu shrink-0" />
                          <div className="flex-1 min-w-0">
                            <div className="text-sm text-gray-100 truncate">{d.name}</div>
                            <div className="text-xs text-gray-500" data-redact>{d.serial}</div>
                          </div>
                          <span className={`chip py-0.5 shrink-0 ${d.online ? 'text-bambu' : 'text-gray-500'}`}>
                            {d.online ? t('set.online') : t('set.offline')}
                          </span>
                          <button
                            className="btn-primary py-1 px-3"
                            disabled={connecting}
                            onClick={() => connectCloudDevice(d.serial)}
                          >
                            {t('set.connect')}
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {mode === 'lan' && (
          <>
        {/* Network scanner */}
        <div className="mb-4 rounded-xl border border-ink-700/60 bg-ink-900/40 p-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm text-gray-300">
              <Radar size={16} className="text-bambu" />
              {t('set.scanTitle')}
            </div>
            <button className="btn-primary py-1.5" onClick={scanNetwork} disabled={discovering}>
              {discovering ? <Loader2 size={15} className="animate-spin" /> : <Radar size={15} />}
              {discovering ? t('set.scanning') : t('set.scan')}
            </button>
          </div>

          {discovering && <p className="text-xs text-gray-500 mt-2">{t('set.scanInfo')}</p>}

          {found && (
            <div className="mt-3 space-y-1.5">
              {found.length === 0 ? (
                <p className="text-xs text-gray-500">{t('set.noPrinter')}</p>
              ) : (
                found.map((p) => (
                  <button
                    key={p.ip}
                    onClick={() => useFound(p)}
                    className="w-full flex items-center gap-3 rounded-lg bg-ink-800 hover:bg-ink-700 px-3 py-2 text-left transition-colors"
                  >
                    <Printer size={16} className="text-bambu shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm text-gray-100">
                        {p.ip}
                        {p.model && <span className="text-gray-500"> · {p.model}</span>}
                      </div>
                      {(p.serial || p.name) && (
                        <div className="text-xs text-gray-500 truncate">
                          {p.name ? `${p.name} · ` : ''}
                          {p.serial ?? ''}
                        </div>
                      )}
                    </div>
                    <span className="chip py-0.5 shrink-0">{p.via === 'ssdp' ? 'Bambu' : 'port 8883'}</span>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="label">{t('set.ip')}</label>
            <input
              data-redact
              className="input"
              placeholder="192.168.1.50"
              value={ip}
              onChange={(e) => setIp(e.target.value)}
            />
          </div>
          <div>
            <label className="label">{t('set.serial')}</label>
            <input
              data-redact
              className="input"
              placeholder="01P00A..."
              value={serial}
              onChange={(e) => setSerial(e.target.value)}
            />
          </div>
        </div>
        <div className="mt-4">
          <label className="label">{t('set.accessCode')}</label>
          <input data-redact className="input" value={code} onChange={(e) => setCode(e.target.value)} />
          <p className="text-xs text-gray-500 mt-1.5">{t('set.accessHint')}</p>
        </div>
          </>
        )}

        <label className="flex items-center gap-2 mt-4 text-sm text-gray-300 cursor-pointer">
          <input
            type="checkbox"
            className="accent-bambu w-4 h-4"
            checked={printer.autoConnect}
            onChange={(e) => updateSettings({ printer: { ...printer, autoConnect: e.target.checked } })}
          />
          {t('set.autoConnect')}
        </label>

        <label className="flex items-center gap-2 mt-4 text-sm text-gray-300 cursor-pointer">
          <input
            type="checkbox"
            className="accent-bambu w-4 h-4"
            checked={data.settings.rfidEnabled !== false}
            onChange={(e) => updateSettings({ rfidEnabled: e.target.checked })}
          />
          {t('set.rfidEnabled')}
        </label>
        <p className="text-xs text-gray-500 mt-1 ml-6">{t('set.rfidHint')}</p>

        <label
          className={`flex items-center gap-2 mt-2 text-sm cursor-pointer ${
            data.settings.rfidEnabled === false ? 'text-gray-600 cursor-not-allowed' : 'text-gray-300'
          }`}
        >
          <input
            type="checkbox"
            className="accent-bambu w-4 h-4"
            disabled={data.settings.rfidEnabled === false}
            checked={data.settings.amsAutoSync && data.settings.rfidEnabled !== false}
            onChange={(e) => updateSettings({ amsAutoSync: e.target.checked })}
          />
          {t('set.amsAutoSync')}
        </label>

        <div className="flex items-center gap-2 mt-4">
          {mode === 'lan' && (
            <button className="btn-primary" onClick={saveAndConnect} disabled={connecting}>
              {connecting ? <Loader2 size={16} className="animate-spin" /> : <Wifi size={16} />}
              {t('set.saveConnect')}
            </button>
          )}
          {ams.connected && (
            <button className="btn-ghost" onClick={disconnect}>
              {t('set.disconnect')}
            </button>
          )}
          {connResult && (
            <span className={`text-sm flex items-center gap-1.5 ${connResult.ok ? 'text-bambu' : 'text-accent-red'}`}>
              {connResult.ok ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
              {connResult.ok ? t('set.connectedOk') : connResult.error}
            </span>
          )}
        </div>
      </div>

      {/* Bambu Cloud */}
      <div className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-semibold flex items-center gap-2">
            <Cloud size={18} className="text-accent-blue" />
            {t('set.cloudTitle')}
          </h2>
          {cloud?.token && (
            <span className="text-xs text-bambu" data-redact>
              {t('set.loggedInAs')} · {cloud.account}
            </span>
          )}
        </div>

        {cloud?.token ? (
          <div className="flex items-center justify-between">
            <p className="text-sm text-gray-400">{t('set.cloudBound')}</p>
            <button className="btn-ghost" onClick={cloudLogout}>
              <LogOut size={15} /> {t('set.logout')}
            </button>
          </div>
        ) : (
          <>
            <p className="text-xs text-gray-500 mb-3">{t('set.cloudIntro')}</p>
            <div className="rounded-lg border border-ink-700/60 bg-ink-900/50 px-3 py-2 mb-3 text-xs text-gray-400">
              ¿Creaste tu cuenta con Google o Apple? Escribe el correo asociado, deja la contraseña vacía y pulsa <strong className="text-gray-200">Enviar código por correo</strong>. Bambu te enviará un código para iniciar sesión. No uses aquí la contraseña de Google.
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="label">{t('set.email')}</label>
                <input data-redact className="input" value={cAccount} onChange={(e) => setCAccount(e.target.value)} />
              </div>
              <div>
                <label className="label">{t('set.password')} <span className="text-gray-500">(opcional si usas Google/Apple)</span></label>
                <input
                  type="password"
                  className="input"
                  value={cPassword}
                  onChange={(e) => setCPassword(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && doCloudLogin()}
                />
              </div>
            </div>
            <div className="flex items-center gap-3 mt-3">
              <label className="text-xs text-gray-400">{t('set.region')}:</label>
              <div className="flex gap-1 bg-ink-800 rounded-xl p-1">
                {(['global', 'china'] as const).map((r) => (
                  <button
                    key={r}
                    onClick={() => setCRegion(r)}
                    className={`px-3 py-1 rounded-lg text-xs ${
                      cRegion === r ? 'bg-bambu text-on-bambu' : 'text-gray-400 hover:text-gray-200'
                    }`}
                  >
                    {r === 'global' ? t('set.regionGlobal') : t('set.regionChina')}
                  </button>
                ))}
              </div>
              <div className="flex-1" />
              <button className="btn-primary" onClick={doCloudLogin} disabled={cBusy || !cAccount.trim()}>
                {cBusy ? <Loader2 size={16} className="animate-spin" /> : <Cloud size={16} />}
                {cPassword ? t('set.login') : 'Enviar código por correo'}
              </button>
            </div>

            {cNeedCode && (
              <div className="flex items-end gap-3 mt-3">
                <div className="flex-1">
                  <label className="label">{t('set.verifyCode')}</label>
                  <input
                    className="input"
                    value={cCode}
                    onChange={(e) => setCCode(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && doCloudCode()}
                  />
                </div>
                <button className="btn-primary" onClick={doCloudCode} disabled={cBusy || !cCode}>
                  {t('set.verify')}
                </button>
              </div>
            )}
          </>
        )}

        {cMsg && (
          <p className={`text-sm mt-3 flex items-center gap-1.5 ${cMsg.ok ? 'text-bambu' : 'text-accent-red'}`}>
            {cMsg.ok ? <CheckCircle2 size={15} /> : <XCircle size={15} />}
            {cMsg.text}
          </p>
        )}
      </div>

      {/* Bambu Studio */}
      <div className="card p-5">
        <h2 className="font-semibold flex items-center gap-2 mb-4">
          <Database size={18} className="text-accent-blue" />
          {t('set.studioTitle')}
        </h2>
        <label className="label">{t('set.studioFolder')}</label>
        <div className="flex gap-2">
          <input
            className="input flex-1"
            value={studioPath}
            onChange={(e) => setStudioPath(e.target.value)}
            placeholder="%APPDATA%\BambuStudio"
          />
          <button className="btn-ghost" onClick={pickPath}>
            <FolderOpen size={16} /> {t('set.pick')}
          </button>
          <button className="btn-primary" onClick={scanProfiles} disabled={scanning}>
            {scanning ? <Loader2 size={16} className="animate-spin" /> : <FolderSearch size={16} />}
            {t('set.scan')}
          </button>
        </div>

        {profiles && (
          <div className="mt-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm text-gray-400">{t('set.profilesFound', { n: profiles.length })}</span>
              <input
                className="input w-48 py-1.5"
                placeholder={t('set.searchProfiles')}
                value={profQ}
                onChange={(e) => setProfQ(e.target.value)}
              />
            </div>
            <div className="max-h-64 overflow-y-auto rounded-xl border border-ink-700/50 divide-y divide-ink-700/40">
              {filteredProfiles.slice(0, 300).map((p) => (
                <div key={p.name} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <span className="flex-1 truncate">{p.name}</span>
                  {p.type && <span className="chip py-0.5">{p.type}</span>}
                  <span className="text-xs text-gray-500 w-28 text-right">
                    {p.nozzleMin && p.nozzleMax ? `${p.nozzleMin}–${p.nozzleMax}°C` : p.nozzle ? `${p.nozzle}°C` : '—'}
                    {p.bed ? ` · ${p.bed}°` : ''}
                  </span>
                </div>
              ))}
              {filteredProfiles.length === 0 && (
                <div className="px-3 py-6 text-center text-sm text-gray-600">{t('set.noProfileMatch')}</div>
              )}
            </div>
          </div>
        )}
      </div>

      <PrintsCard />
      <AppearanceCard />
      <ExportCard />
      <HelpCard />

      {/* General */}
      <SyncCard />
      <BackupsCard />

      <div className="card p-5">
        <h2 className="font-semibold mb-4">{t('set.general')}</h2>

        <div className="flex items-center gap-3 mb-4">
          <label className="label mb-0 flex items-center gap-1.5">
            <Languages size={14} /> {t('set.language')}
          </label>
          <div className="flex gap-1 bg-ink-800 rounded-xl p-1">
            {(['es', 'en'] as Lang[]).map((l) => (
              <button
                key={l}
                onClick={() => setLang(l)}
                className={`px-3 py-1 rounded-lg text-xs font-medium ${
                  lang === l ? 'bg-bambu text-on-bambu' : 'text-gray-400 hover:text-gray-200'
                }`}
              >
                {l === 'en' ? 'English' : 'Español'}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <label className="label mb-0">{t('set.lowStockThreshold')}</label>
          <input
            type="number"
            className="input w-28"
            value={data.settings.lowStockThreshold}
            onChange={(e) => updateSettings({ lowStockThreshold: Number(e.target.value) })}
          />
        </div>
        <div className="flex items-center gap-2 mt-4">
          <button className="btn-ghost" onClick={() => window.api.openDataFolder()}>
            <FolderOpen size={16} /> {t('set.openDataFolder')}
          </button>
          <button className="btn-ghost" onClick={startTour}>
            <GraduationCap size={16} /> {t('tour.replay')}
          </button>
        </div>
      </div>
    </div>
  )
}

function SyncCard(): React.JSX.Element {
  const { t } = useI18n()
  const [st, setSt] = useState<SyncStatus | null>(null)
  const [busy, setBusy] = useState(false)
  React.useEffect(() => {
    const load = (): void => { void window.api.getSyncStatus().then(setSt) }
    load()
    const timer = setInterval(load, 10000)
    return () => clearInterval(timer)
  }, [])
  const run = async (fn: () => Promise<SyncStatus>): Promise<void> => {
    setBusy(true)
    try { setSt(await fn()) } finally { setBusy(false) }
  }
  const on = Boolean(st?.folder)
  return (
    <div className="card p-5">
      <h2 className="font-semibold flex items-center gap-2 mb-1">
        <Cloud size={18} className="text-bambu" /> {t('sync.title')}
      </h2>
      <p className="text-xs text-gray-500 mb-4">{t('sync.desc')}</p>
      <div className={`rounded-xl border p-3.5 flex items-center gap-3 ${on ? 'border-bambu/30 bg-bambu/5' : 'border-ink-600'}`}>
        <div className={`w-9 h-9 rounded-lg grid place-items-center shrink-0 ${on ? 'bg-bambu text-on-bambu' : 'bg-ink-700 text-gray-500'}`}>
          {on ? <Cloud size={17} /> : <CloudOff size={17} />}
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-sm font-medium">{on ? t('sync.on') : t('sync.off')}</div>
          <div className="text-xs text-gray-500 truncate" title={st?.file}>
            {on ? st?.file : t('sync.offHint')}
          </div>
          {on && (
            <div className={`text-[11px] mt-0.5 ${st?.user ? 'text-gray-500' : 'text-accent-amber'}`}>
              {st?.user ? t('sync.user', { u: st.user }) : t('sync.noUser')}
            </div>
          )}
          {on && (
            <div className="text-[11px] text-gray-500 mt-0.5">
              {st?.lastSync ? t('sync.last', { date: new Date(st.lastSync).toLocaleString('es-ES') }) : t('sync.pending')}
            </div>
          )}
          {st?.error && <div className="text-[11px] text-accent-red mt-0.5">{st.error}</div>}
        </div>
        <div className="flex gap-2 shrink-0">
          <button className="btn-primary py-1.5" disabled={busy} onClick={() => run(window.api.chooseSyncFolder)}>
            <FolderOpen size={15} /> {on ? t('sync.change') : t('sync.choose')}
          </button>
          {on && (
            <button className="btn-ghost py-1.5" disabled={busy} onClick={() => run(window.api.disableSync)}>
              {t('sync.disable')}
            </button>
          )}
        </div>
      </div>
      <p className="text-[11px] text-gray-500 mt-3">{t('sync.howto')}</p>
    </div>
  )
}

function Toggle({ checked, onChange, title, hint }: { checked: boolean; onChange: (v: boolean) => void; title: string; hint: string }): React.JSX.Element {
  return (
    <label className="flex items-start gap-2.5 cursor-pointer py-1.5">
      <input type="checkbox" className="accent-bambu w-4 h-4 mt-0.5" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="text-sm text-gray-200 block">{title}</span>
        <span className="text-xs text-gray-500 block">{hint}</span>
      </span>
    </label>
  )
}

/** Avisos antes de imprimir, descuento al terminar y precio por defecto. */
function PrintsCard(): React.JSX.Element {
  const { data, updateSettings } = useData()
  const { t } = useI18n()
  const s = data.settings
  return (
    <div className="card p-5">
      <h2 className="font-semibold flex items-center gap-2 mb-3">
        <Scale size={18} className="text-bambu" /> {t('set.prints')}
      </h2>
      <Toggle checked={s.warnBeforePrint !== false} onChange={(v) => updateSettings({ warnBeforePrint: v })} title={t('set.warnBeforePrint')} hint={t('set.warnBeforePrintHint')} />
      <Toggle checked={s.autoDeductOnFinish !== false} onChange={(v) => updateSettings({ autoDeductOnFinish: v })} title={t('set.autoDeduct')} hint={s.cloud?.token ? t('set.autoDeductHintCloud') : t('set.autoDeductHintLocal')} />
      <div className="flex items-center gap-3 mt-3">
        <label className="label mb-0">{t('set.defaultPrice')}</label>
        <div className="relative">
          <input
            type="number"
            min={0}
            step={0.5}
            className="input w-28 pr-12"
            value={s.defaultPricePerKg ?? 20}
            onChange={(e) => updateSettings({ defaultPricePerKg: Math.max(0, Number(e.target.value)) })}
          />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-gray-500">€/kg</span>
        </div>
      </div>
      <p className="text-xs text-gray-500 mt-1">{t('set.defaultPriceHint')}</p>
    </div>
  )
}

/** Copias diarias del inventario y cambios que pisaron los dos PCs. */
function BackupsCard(): React.JSX.Element {
  const { data, updateSettings } = useData()
  const { t } = useI18n()
  const [st, setSt] = useState<SyncStatus | null>(null)
  const load = (): void => { void window.api.getSyncStatus().then(setSt) }
  useEffect(() => {
    load()
    const off = window.api.onConflicts(load)
    const timer = setInterval(load, 15000)
    return () => { off(); clearInterval(timer) }
  }, [])
  const backups = st?.backups ?? []
  const conflicts = st?.conflicts ?? []
  const fmt = (d: string): string => new Date(d).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' })
  return (
    <div className="card p-5">
      <h2 className="font-semibold flex items-center gap-2 mb-1">
        <ShieldCheck size={18} className="text-bambu" /> {t('bak.title')}
      </h2>
      <p className="text-xs text-gray-500 mb-3">{st?.folder ? t('bak.descShared') : t('bak.descLocal')}</p>
      <Toggle checked={data.settings.backupsEnabled !== false} onChange={(v) => updateSettings({ backupsEnabled: v })} title={t('bak.enabled')} hint={t('bak.enabledHint')} />

      {conflicts.length > 0 && (
        <div className="rounded-xl border border-accent-coral/30 bg-accent-coral/5 p-3 mt-3">
          <div className="flex items-center justify-between mb-1.5">
            <div className="text-sm font-medium text-accent-coral flex items-center gap-1.5">
              <AlertTriangle size={15} /> {conflicts.length === 1 ? t('bak.conflict1') : t('bak.conflicts', { n: conflicts.length })}
            </div>
            <button className="text-xs text-gray-500 hover:text-gray-300" onClick={() => window.api.clearConflicts().then(setSt)}>
              {t('bak.dismiss')}
            </button>
          </div>
          <div className="space-y-1">
            {conflicts.slice(0, 5).map((c, i) => (
              <div key={i} className="text-xs text-gray-400">
                <span className="text-gray-200">{c.label}</span> · {c.detail} · {c.kept === 'this-pc' ? t('bak.keptHere') : t('bak.keptOther')} · {fmt(c.at)}
              </div>
            ))}
          </div>
          <p className="text-[11px] text-gray-500 mt-1.5">{t('bak.conflictHint')}</p>
        </div>
      )}

      <div className="mt-3">
        <div className="flex items-center justify-between mb-1.5">
          <div className="text-xs text-gray-500 flex items-center gap-1.5"><History size={13} /> {t('bak.list', { n: backups.length })}</div>
          <button className="btn-ghost py-1 text-xs" onClick={() => window.api.openBackupFolder()}>
            <FolderOpen size={14} /> {t('bak.openFolder')}
          </button>
        </div>
        {backups.length === 0 ? (
          <p className="text-xs text-gray-500">{t('bak.none')}</p>
        ) : (
          <div className="rounded-xl border border-ink-700/60 divide-y divide-ink-700/60 max-h-56 overflow-y-auto">
            {backups.slice(0, 12).map((b) => (
              <div key={b.file} className="flex items-center gap-3 px-3 py-2">
                <span className={`chip py-0 text-[10px] ${b.kind === 'conflict' ? 'text-accent-coral' : ''}`}>{b.kind === 'conflict' ? t('bak.kindConflict') : t('bak.kindDaily')}</span>
                <span className="text-xs text-gray-300 flex-1">{fmt(b.date)}</span>
                <span className="text-[11px] text-gray-500">{Math.max(1, Math.round(b.size / 1024))} KB</span>
                <button className="text-xs text-bambu hover:underline" onClick={() => window.api.restoreBackup(b.file).then(load)}>
                  {t('bak.restore')}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

function AppearanceCard(): React.JSX.Element {
  const { t } = useI18n()
  const { choice, setChoice } = useTheme()
  const [accent, setAccent] = useAccent()
  const opts: [typeof choice, string][] = [['auto', 'set.themeAuto'], ['light', 'set.themeLight'], ['dark', 'set.themeDark']]
  return (
    <div className="card p-5">
      <h2 className="font-semibold mb-3">{t('set.appearance')}</h2>
      <div className="inline-flex rounded-xl bg-ink-900/70 p-1 gap-1">
        {opts.map(([v, k]) => (
          <button key={v} onClick={() => setChoice(v)} className={`px-4 py-1.5 rounded-lg text-sm transition-colors ${choice === v ? 'bg-bambu text-on-bambu font-medium' : 'text-gray-400 hover:text-gray-200'}`}>{t(k)}</button>
        ))}
      </div>
      <p className="text-xs text-gray-500 mt-2">{t('set.themeHint')}</p>
      <div className="mt-4">
        <div className="label">{t('set.accent')}</div>
        <div className="flex gap-2.5">
          {ACCENTS.map((x) => (
            <button
              key={x.id}
              title={t('accent.' + x.id)}
              onClick={() => setAccent(x.id)}
              className="w-9 h-9 rounded-full transition-transform hover:scale-110"
              style={{ background: x.hex, boxShadow: accent === x.id ? '0 0 0 2px rgb(var(--c-ink-800)), 0 0 0 4px ' + x.hex : undefined }}
            >
              {accent === x.id && <span className="text-[#fcfbf7] text-sm">✓</span>}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

function HelpCard(): React.JSX.Element {
  const { t } = useI18n()
  return (
    <div className="card p-5">
      <h2 className="font-semibold mb-3">{t('set.help')}</h2>
      <div className="flex gap-2 flex-wrap">
        <button className="btn-ghost" onClick={() => window.dispatchEvent(new Event('nuum:news'))}>{t('new.title')}</button>
        <button className="btn-ghost" onClick={() => window.dispatchEvent(new Event('nuum:wizard'))}>{t('wiz.title')}</button>
      </div>
    </div>
  )
}

function ExportCard(): React.JSX.Element {
  const { t } = useI18n()
  const { notify } = useToast()
  const run = async (kind: 'xlsx' | 'pdf'): Promise<void> => {
    const r = await window.api.exportData(kind)
    if (r.canceled) return
    if (r.ok) notify(t('exp.done', { f: (r.file ?? '').split(/[\\/]/).pop() ?? '' }))
    else notify(t('exp.error', { e: r.error ?? '' }), undefined, 'error')
  }
  return (
    <div className="card p-5">
      <h2 className="font-semibold mb-1">{t('set.export')}</h2>
      <p className="text-xs text-gray-500 mb-3">{t('set.exportHint')}</p>
      <div className="flex gap-2">
        <button className="btn-ghost" onClick={() => void run('xlsx')}>{t('exp.xlsx')}</button>
        <button className="btn-ghost" onClick={() => void run('pdf')}>{t('exp.pdf')}</button>
      </div>
    </div>
  )
}
