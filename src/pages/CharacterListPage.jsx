import { useCnRosterRevision } from '../lib/useCnRosterRevision.js'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import CharacterAvatar from '../components/CharacterAvatar.jsx'
import RoleSummary, { recordState } from '../components/RoleSummary.jsx'
import UiIcon from '../components/UiIcon.jsx'
import CharacterSearchBox from '../components/CharacterSearchBox.jsx'
import FilterBar from '../components/FilterBar.jsx'
import { displayName, labelFor, iconFor, assetUrl, CHARACTERS, applyFilters, countActiveFilters } from '../lib/roster.js'
import { ZOOM_PRESETS, loadGridZoom, saveGridZoom } from '../lib/gridZoom.js'
import { countRecords, loadFavoriteCodes, loadStore, saveFavoriteCodes } from '../lib/profileStore.js'

const NO_SELECTION = {}
const DEFAULT_TOGGLES = { cnPublished: false, collectible: false, overSpec: false }

const loadListState = key => {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return {
      group: parsed.group,
      code: parsed.code,
      search: typeof parsed.search === 'string' ? parsed.search : '',
      selected: parsed.selected && typeof parsed.selected === 'object' ? parsed.selected : NO_SELECTION,
      toggles: parsed.toggles && typeof parsed.toggles === 'object'
        ? { ...DEFAULT_TOGGLES, ...parsed.toggles }
        : DEFAULT_TOGGLES,
    }
  } catch {
    return null
  }
}

export default function CharacterListPage() {
  const cnRevision = useCnRosterRevision()
  const store = useMemo(loadStore, [])
  const recorded = useMemo(countRecords, [])
  const listKey = 'nikke-photos:list-filters:' + store.profileId
  const restored = useMemo(() => loadListState(listKey), [listKey])
  const grid = useRef(null)
  const [search, setSearch] = useState(restored?.search ?? '')
  const [selected, setSelected] = useState(restored?.selected ?? NO_SELECTION)
  const [toggles, setToggles] = useState(restored?.toggles ?? DEFAULT_TOGGLES)
  const [zoom, setZoom] = useState(() => loadGridZoom())
  const [stars,setStars] = useState(() => loadFavoriteCodes(store.profileId))
  const [group,setGroup]=useState(restored?.group ?? '全部角色')
  const [code,setCode]=useState(restored?.code ?? '')
  const navigate=useNavigate()
  const state=c=>recordState(store.characters[c.nameCode])

  useEffect(() => {
    localStorage.setItem(listKey, JSON.stringify({ search, selected, toggles, group, code }))
  }, [listKey, search, selected, toggles, group, code])

  const scrollKey = listKey + ':scroll'
  useLayoutEffect(() => {
    grid.current.scrollTop = Number(localStorage.getItem(scrollKey))
  }, [scrollKey])

  // 缩放档位单独存一份，和「我的妮姬」页共用（见 lib/gridZoom.js）
  useEffect(() => { saveGridZoom(zoom) }, [zoom])

  const filtered = useMemo(
    () => applyFilters(CHARACTERS, { search, selected, toggles }),
    [search, selected, toggles, CHARACTERS, cnRevision],
  )
  const activeCount = countActiveFilters(selected, toggles)
  const visible=filtered.filter(c=>group==='全部角色'||(group==='收藏'?stars.has(c.nameCode):group==='已录入'?!!store.characters[c.nameCode]:state(c)===group))
  const active=visible.find(c=>c.nameCode===code) || visible[0]
  function toggleStar() {
    const next=new Set(stars)
    if(next.has(active.nameCode)) next.delete(active.nameCode)
    else next.add(active.nameCode)
    saveFavoriteCodes(store.profileId, next)
    setStars(next)
  }

  const toggleOption = (key, value) => {
    setSelected((prev) => {
      const current = prev[key] || []
      const next = current.includes(value)
        ? current.filter((item) => item !== value)
        : [...current, value]
      return { ...prev, [key]: next }
    })
  }

  const toggleSwitch = (key) => setToggles((prev) => ({ ...prev, [key]: !prev[key] }))

  const clearFilters = () => {
    setSelected(NO_SELECTION)
    setToggles(DEFAULT_TOGGLES)
  }

  return <main className="page roster-page">
    <div className="page-head">
      <div className="ui-row"><h1>角色管理</h1><small>{visible.length === CHARACTERS.length ? '共' : '筛选结果'} {visible.length} 名</small>
        <small className="role-recorded" title="当前存档已录入的角色总数，包含待补全角色">已录入 <strong>{recorded}</strong> 名</small>
        {['已完整','待补全','未录入'].map(s=><small className="role-count" key={s}><i className="ui-dot" data-state={s}/>{s} {CHARACTERS.filter(c=>state(c)===s).length}</small>)}
      </div>
      <div className="ui-row"><CharacterSearchBox value={search} onChange={setSearch}/><Link className="btn" to="/my-nikke"><UiIcon name="people"/>我的妮姬</Link></div>
    </div>
    <div className="roster-layout">
      <section className="role-browser">
        <div className="sheet role-filters">
          <div className="ui-row">
            <div className="role-tabs">{['全部角色','已录入','待补全','未录入','收藏'].map(g=><button key={g} aria-pressed={group===g} onClick={()=>setGroup(g)}>{g==='收藏'&&<UiIcon name="star"/>}{g}</button>)}</div>
            <div className="zoom">{ZOOM_PRESETS.map(z=><button key={z.key} className={zoom===z.key?'active':''} onClick={()=>setZoom(z.key)}>{z.label}</button>)}</div>
          </div>
          <div className="toolbar"><FilterBar selected={selected} toggles={toggles} activeCount={activeCount} onToggleOption={toggleOption} onToggleSwitch={toggleSwitch} onClear={clearFilters}/>
          </div>
        </div>
        <div className="role-grid" data-size={zoom} ref={grid}
          onScroll={event => localStorage.setItem(scrollKey, event.currentTarget.scrollTop)}>
          {visible.map(c=>{
            const id=c.nameCode, element=iconFor('element',c.element)
            return <button key={id} className="role-tile sheet" aria-pressed={c===active} title={displayName(c)+' · '+state(c)+' · 双击查看详情'}
              onClick={()=>setCode(id)} onDoubleClick={()=>navigate('/character/'+encodeURIComponent(id))}>
              <span className="role-photo" data-element={c.element}><CharacterAvatar path={c.avatar} alt={displayName(c)}/>
                <b title={labelFor('use_burst_skill',c.use_burst_skill)}>{{Step1:'Ⅰ',Step2:'Ⅱ',Step3:'Ⅲ',AllStep:'∞'}[c.use_burst_skill]||'–'}</b>
                {c.isCustom && <span className="custom-local-badge">自定义</span>}
                {stars.has(id)&&<UiIcon name="star"/>}
                {element&&<img className="role-element" src={assetUrl(element)} alt={labelFor('element',c.element)}/>}
              </span>
              <span className="role-caption"><strong>{displayName(c)}</strong><i className="ui-dot" data-state={state(c)} title={state(c)}/></span>
            </button>
          })}
          {!visible.length&&<div className="empty"><p>{group==='收藏'?'暂无匹配的收藏角色':'没有匹配的角色'}</p><button className="btn" onClick={()=>{clearFilters();setSearch('');setGroup('全部角色')}}>查看全部角色</button></div>}
        </div>
      </section>
      {active&&<RoleSummary key={active.nameCode} character={active} record={store.characters[active.nameCode]} level={store.synchroLevel} favorite={stars.has(active.nameCode)} toggle={toggleStar} favoritesOnly={group==='收藏'}/>}
    </div>
  </main>
}
