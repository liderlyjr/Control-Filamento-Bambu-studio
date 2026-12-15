import React, { useEffect, useState } from 'react'
import nuumLogo from './assets/nuum-logo.svg'
import { LayoutDashboard, Boxes, Palette, Compass, History, BarChart3, Search, Plus, FileUp, Sun, FileSpreadsheet, FileText, Sparkles, Keyboard, QrCode, Wand2, Settings as SettingsIcon, Wifi, WifiOff } from 'lucide-react'
import { useData } from './state'
import { useI18n } from './i18n'
import { Dashboard } from './pages/Dashboard'
import { Inventory } from './pages/Inventory'
import { Catalog } from './pages/Catalog'
import { PrintLog } from './pages/PrintLog'
import { Settings } from './pages/Settings'
import { Stats } from './pages/Stats'
import { MakerWorld } from './pages/MakerWorld'
import { useTheme } from './theme'
import { Splash } from './components/Splash'
import { Skeleton } from './components/ui'
import { Palette as CommandPalette, type PaletteItem } from './components/Palette'
import { WhatsNew } from './components/WhatsNew'
import { SetupWizard } from './components/SetupWizard'
import { Shortcuts } from './components/Shortcuts'
import { Tour } from './components/Tour'
import { queueJobFile } from './components/PrintCheck'

type Page = 'panel' | 'envanter' | 'katalog' | 'makerworld' | 'gecmis' | 'stats' | 'ayarlar'

const NAV: { id: Page; key: string; titleKey: string; icon: React.ElementType }[] = [
  { id: 'panel', key: 'nav.dashboard', titleKey: 'title.dashboard', icon: LayoutDashboard },
  { id: 'envanter', key: 'nav.inventory', titleKey: 'title.inventory', icon: Boxes },
  { id: 'katalog', key: 'nav.catalog', titleKey: 'title.catalog', icon: Palette },
  { id: 'makerworld', key: 'nav.makerworld', titleKey: 'title.makerworld', icon: Compass },
  { id: 'gecmis', key: 'nav.history', titleKey: 'title.history', icon: History },
  { id: 'stats', key: 'nav.stats', titleKey: 'title.stats', icon: BarChart3 },
  { id: 'ayarlar', key: 'nav.settings', titleKey: 'title.settings', icon: SettingsIcon }
]

export default function App(): React.JSX.Element {
  const [page, setPage] = useState<Page>('panel')
  const { ams, loaded, data, tourOpen, endTour } = useData()
  const { t } = useI18n()
  const { toggle } = useTheme()
  const [help, setHelp] = useState(false)
  const [pal, setPal] = useState(false)
  const [news, setNews] = useState(false)
  const [wizard, setWizard] = useState(false)

  useEffect(() => {
    const go = (p: Page, ev?: string): void => {
      setPage(p)
      if (ev) setTimeout(() => window.dispatchEvent(new Event(ev)), 80)
    }
    const onKey = (e: KeyboardEvent): void => {
      const el = e.target as HTMLElement | null
      const typing = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')
      const mod = e.ctrlKey || e.metaKey
      if (e.altKey && /^[1-7]$/.test(e.key)) { const n = NAV[Number(e.key) - 1]; if (n) { e.preventDefault(); go(n.id) } }
      else if (mod && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); setPal((p) => !p) }
      else if (mod && !e.shiftKey && e.key.toLowerCase() === 'o') { e.preventDefault(); go('panel', 'nuum:pick-job') }
      else if (mod && !e.shiftKey && e.key.toLowerCase() === 'n') { e.preventDefault(); go('envanter', 'nuum:new-spool') }
      else if (mod && e.shiftKey && e.key.toLowerCase() === 'd') { e.preventDefault(); toggle() }
      else if (!typing && !mod && !e.altKey && (e.key === '?' || e.key === 'F1')) { e.preventDefault(); setHelp((h) => !h) }
      else if (e.key === 'Escape') { setHelp(false); setPal(false) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggle])

  useEffect(() => {
    if (loaded && !data.settings.setupDone && !data.settings.tourDone) setWizard(true)
  }, [loaded, data.settings.setupDone, data.settings.tourDone])
  useEffect(() => {
    const on = (): void => setWizard(true)
    window.addEventListener('nuum:wizard', on)
    return () => window.removeEventListener('nuum:wizard', on)
  }, [])
  useEffect(() => {
    const on = (): void => setNews(true)
    window.addEventListener('nuum:news', on)
    return () => window.removeEventListener('nuum:news', on)
  }, [])

  const goInv = (q: string): void => {
    setPage('envanter')
    setTimeout(() => window.dispatchEvent(new CustomEvent('nuum:search', { detail: q })), 80)
  }
  const paletteBase: PaletteItem[] = [
    ...NAV.map((n) => ({ id: 'n' + n.id, group: t('pal.pages'), label: t(n.titleKey), icon: n.icon, run: () => setPage(n.id) })),
    { id: 'a-new', group: t('pal.actions'), label: t('kb.new'), icon: Plus, run: () => { setPage('envanter'); setTimeout(() => window.dispatchEvent(new Event('nuum:new-spool')), 80) } },
    { id: 'a-3mf', group: t('pal.actions'), label: t('kb.open'), icon: FileUp, run: () => { setPage('panel'); setTimeout(() => window.dispatchEvent(new Event('nuum:pick-job')), 80) } },
    { id: 'a-theme', group: t('pal.actions'), label: t('kb.theme'), icon: Sun, run: toggle },
    { id: 'a-xlsx', group: t('pal.actions'), label: t('exp.xlsx'), icon: FileSpreadsheet, run: () => { void window.api.exportData('xlsx') } },
    { id: 'a-pdf', group: t('pal.actions'), label: t('exp.pdf'), icon: FileText, run: () => { void window.api.exportData('pdf') } },
    { id: 'a-lab', group: t('pal.actions'), label: t('lab.button'), icon: QrCode, run: () => { void window.api.printLabels(data.spools.filter((x) => !x.archived).map((x) => x.id)) } },
    { id: 'a-news', group: t('pal.actions'), label: t('new.title'), icon: Sparkles, run: () => setNews(true) },
    { id: 'a-keys', group: t('pal.actions'), label: t('kb.title'), icon: Keyboard, run: () => setHelp(true) },
    { id: 'a-wiz', group: t('pal.actions'), label: t('wiz.title'), icon: Wand2, run: () => setWizard(true) }
  ]

  if (!loaded) {
    return (
      <>
        <div className="h-full flex">
          <aside className="w-60 shrink-0 border-r border-ink-700/60 p-5 space-y-3">
            <Skeleton className="h-9 w-40" />
            {[0, 1, 2, 3, 4, 5, 6].map((i) => <Skeleton key={i} className="h-10 w-full" />)}
          </aside>
          <main className="flex-1 p-8 space-y-4">
            <Skeleton className="h-8 w-56" />
            <div className="grid grid-cols-4 gap-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" />)}</div>
            <Skeleton className="h-56" />
          </main>
        </div>
        <Splash ready={false} />
      </>
    )
  }

  const currentTitle = NAV.find((n) => n.id === page)?.titleKey ?? 'title.dashboard'

  // Un 3MF o G-code soltado en cualquier parte de la ventana se comprueba en el Panel.
  const onDrop = (e: React.DragEvent): void => {
    e.preventDefault()
    const f = e.dataTransfer.files[0]
    if (f && /\.(3mf|gcode)$/i.test(f.name)) {
      setPage('panel')
      queueJobFile(f)
    }
  }

  return (
    <div className="h-full flex" onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
      {/* Sidebar */}
      <aside className="w-60 shrink-0 bg-ink-850/80 border-r border-ink-700/60 flex flex-col">
        <div className="px-5 py-5 flex items-center gap-2.5">
          <img src={nuumLogo} alt="Nuum Lab" className="w-9 h-9 rounded-xl object-cover" />
          <div>
            <div className="font-semibold text-sm leading-tight">{t('app.title')}</div>
            <div className="text-[11px] text-gray-500 leading-tight">{t('app.subtitle')}</div>
          </div>
        </div>

        <nav className="flex-1 px-3 space-y-1">
          {NAV.map((n) => {
            const Icon = n.icon
            const active = page === n.id
            return (
              <button
                key={n.id}
                data-tour={`nav-${n.id}`}
                onClick={() => setPage(n.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-colors ${
                  active
                    ? 'bg-bambu text-on-bambu font-medium'
                    : 'text-gray-400 hover:bg-ink-700/50 hover:text-gray-200'
                }`}
              >
                <Icon size={18} />
                {t(n.key)}
              </button>
            )
          })}
        </nav>

        <div className="p-3 space-y-2">
          <div
            className={`flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs ${
              ams.connected ? 'bg-bambu/10 text-bambu' : 'bg-ink-800 text-gray-500'
            }`}
          >
            {ams.connected ? <Wifi size={14} /> : <WifiOff size={14} />}
            {ams.connected ? t('common.printerConnected') : t('common.printerNotConnected')}
          </div>
          <div className="text-center text-[10px] text-gray-600">{t('app.poweredBy')}</div>
        </div>
      </aside>

      {/* Main */}
      <main className="flex-1 flex flex-col min-w-0">
        <header className="px-8 py-5 border-b border-ink-700/50 flex items-center justify-between">
          <div>
            <h1 className="text-[22px] font-bold leading-tight">{t(currentTitle)}</h1>
            <div className="text-xs text-gray-500 mt-0.5">
              {t('inv.headerSub', {
                n: data.spools.filter((s) => !s.archived && s.remainingG > 0).length,
                kg: (data.spools.reduce((a, s) => a + s.remainingG, 0) / 1000).toLocaleString('es-ES', { maximumFractionDigits: 2 }) + ' kg'
              })}
            </div>
          </div>
          <button onClick={() => setPal(true)} className="flex items-center gap-2 rounded-xl border border-ink-600 bg-ink-800 px-3 py-2 text-sm text-gray-500 hover:text-gray-300 hover:border-ink-500 transition-colors w-64">
            <Search size={15} /> <span className="flex-1 text-left">{t('pal.button')}</span>
            <kbd className="px-1.5 py-0.5 rounded bg-ink-700/70 text-[10px] font-mono">Ctrl K</kbd>
          </button>
        </header>
        <div key={page} className="flex-1 overflow-y-auto px-8 py-6 fade-in">
          {page === 'panel' && <Dashboard />}
          {page === 'envanter' && <Inventory />}
          {page === 'katalog' && <Catalog />}
          {page === 'makerworld' && <MakerWorld />}
          {page === 'gecmis' && <PrintLog />}
          {page === 'stats' && <Stats />}
          {page === 'ayarlar' && <Settings />}
        </div>
      </main>
      <Shortcuts open={help} onClose={() => setHelp(false)} />
      <CommandPalette open={pal} onClose={() => setPal(false)} base={paletteBase} openSpool={goInv} />
      <WhatsNew open={news} onClose={() => setNews(false)} />
      {wizard && <SetupWizard onClose={() => setWizard(false)} goSettings={() => setPage('ayarlar')} />}
      <Splash ready />

      {tourOpen && !wizard && <Tour onNavigate={(p) => setPage(p as Page)} onClose={endTour} />}
    </div>
  )
}
