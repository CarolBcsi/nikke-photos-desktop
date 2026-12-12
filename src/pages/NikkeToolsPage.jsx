import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { currentLocale, t } from '../lib/i18n.js'
import ToolLauncher from '../components/ToolLauncher.jsx'
import { NIKKE_TOOLS } from '../lib/nikkeTools.js'
import { UpgradeLink } from '../lib/upgradeLink.js'
import '../styles/nikkeTools.css'
import ResourceIncomePage from './ResourceIncomePage.jsx'
import { playUiSound } from '../lib/uiSound.js'
import { effectEnabled, subscribeMotionPreference } from '../lib/motionPreference.js'
import EmbeddedWebToolPage from './EmbeddedWebToolPage.jsx'
const StoryReaderPage = lazy(() => import('./StoryReaderPage.jsx'))
const DamageSimulatorPage = lazy(() => import('./DamageSimulatorPage.jsx'))
const SynchroPlannerPage = lazy(() => import('./SynchroPlannerPage.jsx'))
const LiveRerollPage = lazy(() => import('./LiveRerollPage.jsx'))
const CombatPowerPage = lazy(() => import('./CombatPowerPage.jsx'))
import RerollEquipmentImportDialog from '../components/RerollEquipmentImportDialog.jsx'

const READY_TOOLS = NIKKE_TOOLS.filter(tool => tool.status === 'ready')
const TOOLS_BY_ID = new Map(READY_TOOLS.map(tool => [tool.id, tool]))
const PINNED_TOOLS_KEY = 'nikke-photos/pinned-tools'

function loadPinnedToolIds() {
  try {
    const ids = JSON.parse(localStorage.getItem(PINNED_TOOLS_KEY))
    return Array.isArray(ids) ? [...new Set(ids.filter(id => TOOLS_BY_ID.has(id)))] : []
  } catch {
    return []
  }
}

function toolMotionPreferences() {
  return { reduceMotion: !effectEnabled('interface'), clickEffect: effectEnabled('click'), washEffect: effectEnabled('wash') }
}

function ToolFrame({ tool, active }) {
  const frame = useRef(null)
  const activeRef = useRef(active)
  activeRef.current = active
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || 'light')
  const [failed, setFailed] = useState(false)
  const [retry, setRetry] = useState(0)
  const [loaded, setLoaded] = useState(false)
  const [importRequest, setImportRequest] = useState(null)
  const [initialMotion] = useState(() => new URLSearchParams(toolMotionPreferences()).toString())
  const locale = currentLocale()
  // Separate Electron origin: calculators cannot read the host's character localStorage.
  const entry = location.protocol === 'nikke:'
    ? `nikke://${tool.origin}/${tool.entry.replace('tools/', '')}`
    : `${import.meta.env.BASE_URL}${tool.entry}`
  const src = `${entry}?theme=${theme}&locale=${locale}&${initialMotion}`

  useEffect(() => {
    if (active && tool.id === 'equipment-simulator') return () => playUiSound('endReveal')
  }, [active, tool.id])

  useEffect(() => {
    const observer = new MutationObserver(() => setTheme(document.documentElement.dataset.theme || 'light'))
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    setLoaded(false)
    setFailed(false)
    const expectedOrigin = new URL(src, location.href).origin
    const syncMotion = () => frame.current?.contentWindow?.postMessage({
      type: 'nikke-tools:motion', ...toolMotionPreferences(),
    }, expectedOrigin)
    const unsubscribeMotion = subscribeMotionPreference(syncMotion)
    const receive = (event) => {
      if (event.source !== frame.current?.contentWindow) return
      if (event.origin !== expectedOrigin) return
      if (activeRef.current && event.data?.type === 'nikke-tools:ui-sound') playUiSound(event.data.cue)
      if (activeRef.current && ['nikke-tools:file-drop', 'nikke-tools:file-drag'].includes(event.data?.type)) {
        window.dispatchEvent(new CustomEvent('nikke:tool-file-drop', { detail:event.data }))
      }
      const simulatorRequest=tool.id==='equipment-simulator' && event.data?.type==='nikke-simulator:request-import' && ['single','character'].includes(event.data.scope)
      const calculatorRequest=['equipment-reroll','key-strategy'].includes(tool.id) && event.data?.type==='nikke-reroll:request-import' && (!event.data.purpose || event.data.purpose==='expectation')
      if ((simulatorRequest || calculatorRequest) && activeRef.current && typeof event.data.requestId === 'string' && event.data.requestId.length <= 80) {
        const purpose=simulatorRequest ? 'simulator-'+event.data.scope : 'expectation'
        const resultType=simulatorRequest ? 'nikke-simulator:import-result' : 'nikke-reroll:import-result'
        setImportRequest({ requestId: event.data.requestId, target: event.source, origin: event.origin, purpose, resultType })
      }
      if (event.data?.type === (tool.id==='equipment-simulator' ? 'nikke-simulator:cancel-import' : 'nikke-reroll:cancel-import'))setImportRequest(current => current?.requestId===event.data.requestId ? null : current)
      if (event.data?.type === 'nikke-tools:ready') { syncMotion(); window.clearTimeout(timer); setLoaded(true); setFailed(false) }
      if (event.data?.type === 'nikke-tools:error') setFailed(true)
    }
    window.addEventListener('message', receive)
    const timer = window.setTimeout(() => setFailed(true), 20000)
    return () => { unsubscribeMotion(); window.removeEventListener('message', receive); window.clearTimeout(timer) }
  }, [src, retry])
  useEffect(() => { setImportRequest(current => {
    if(current)current.target.postMessage({type:current.resultType,requestId:current.requestId,canceled:true},current.origin)
    return null
  }) }, [src, retry, active])
  const finishImport = payload => {
    importRequest?.target.postMessage({ type: importRequest.resultType, requestId: importRequest.requestId, ...(payload ? { payload } : { canceled: true }) }, importRequest.origin)
    setImportRequest(null)
  }

  // Stop the timeout after a successful ready message.
  useEffect(() => { if (loaded) setFailed(false) }, [loaded])

  return (
    <section className="nikke-tool-panel" hidden={!active} aria-label={tool.name} id={`panel-${tool.id}`}>
      {!loaded && !failed && <div className="tools-status" role="status">{t('正在加载{tool}…', { tool:t(tool.name) })}</div>}
      {failed && <div className="tools-status tools-error" role="alert">
        {t('计算器未能正常加载，请重试。')}
        <button type="button" onClick={() => setRetry(value => value + 1)}>{t('重新加载')}</button>
      </div>}
      <iframe key={retry} ref={frame} src={src} title={t(tool.name)} className="nikke-tool-frame"
        sandbox={`allow-scripts allow-same-origin${tool.id === 'sr-collection' ? ' allow-modals' : ''}`} onError={() => setFailed(true)} />
      {importRequest ? <RerollEquipmentImportDialog key={importRequest.requestId} purpose={importRequest.purpose} onClose={() => finishImport(null)} onImport={finishImport} /> : null}
    </section>
  )
}


export default function NikkeToolsPage() {
  const [selected, setSelected] = useState(null)
  const [visited, setVisited] = useState([])
  const [linkedLevels, setLinkedLevels] = useState(null)
  const [pinnedIds, setPinnedIds] = useState(loadPinnedToolIds)
  useEffect(() => {
    if (pinnedIds.length) localStorage.setItem(PINNED_TOOLS_KEY, JSON.stringify(pinnedIds))
    else localStorage.removeItem(PINNED_TOOLS_KEY)
  }, [pinnedIds])

  const select = (id, levels = null) => {
    setLinkedLevels(levels)
    if (id) setVisited(value => value.includes(id) ? value : [...value, id])
    setSelected(id)
  }
  return <main className="nikke-tools-page" aria-label={t('妮姬工具')}>
    <ToolLauncher tools={TOOLS_BY_ID} selected={selected} select={select} pinnedIds={pinnedIds} setPinnedIds={setPinnedIds} />
    <UpgradeLink.Provider value={{ selected, select, linkedLevels }}>
      {NIKKE_TOOLS.filter(tool => visited.includes(tool.id)).map(tool => {
        const active = selected === tool.id
        if (tool.entry) return <ToolFrame key={tool.id} tool={tool} active={active} />
        return <section key={tool.id} hidden={!active} className="nikke-tool-panel" aria-label={tool.name} id={`panel-${tool.id}`}>
          <Suspense fallback={<div className="tools-status">正在加载{tool.name}…</div>}>
            {tool.kind === 'live-reroll' && <LiveRerollPage active={active} />}
            {tool.kind === 'power' && <CombatPowerPage />}
            {tool.kind === 'synchro' && <SynchroPlannerPage />}
            {tool.kind === 'web' && <EmbeddedWebToolPage active={active} tool={tool} />}
            {tool.kind === 'story' && <StoryReaderPage active={active} />}
            {tool.kind === 'damage' && <DamageSimulatorPage />}
            {tool.kind === 'native' && <ResourceIncomePage />}
          </Suspense>
        </section>
      })}
    </UpgradeLink.Provider>
  </main>
}
