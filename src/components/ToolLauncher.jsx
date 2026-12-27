import { useEffect, useRef, useState } from 'react'

const groups = [
  ['养成规划', ['core-dust', 'synchro-planner', 'combat-power', 'sr-collection']],
  ['装备洗练', ['live-reroll', 'equipment-simulator', 'equipment-reroll', 'key-strategy']],
  ['战斗模拟', ['damage-simulator', 'arena-calculator']],
  ['其他工具', ['resource-income', 'story-reader', 'official-cdk']],
]

const icons = {
  'core-dust': 'M12 2 21 8 17 20H7L3 8Z M3 8H21M7 8l5 12 5-12-5-6-5 6',
  'synchro-planner': 'M5 18v3h14v-3M12 16V3m-6 6 6-6 6 6M6 15l6-6 6 6',
  'combat-power': 'M12 2 21 6v5q0 7-9 11-9-4-9-11V6ZM7 12h3l2-4 2 7 2-3h2',
  'sr-collection': 'M6 8a3 3 0 1 1 4-4h4a3 3 0 1 1 4 4 8 7 0 1 1-12 0ZM9 11v1m6-1v1m-4 3h2',
  'live-reroll': 'M3 8V4h5m8 0h5v4M3 16v4h5m8 0h5v-4M2 12h6l2-4 4 8 2-4h6',
  'equipment-simulator': 'M20 10a8 8 0 0 0-14-3L3 10m0-5v5h5M4 14a8 8 0 0 0 14 3l3-3m0 5v-5h-5',
  'equipment-reroll': 'M5 2h14v20H5ZM8 6h8v3H8ZM9 13h1m4 0h1m-6 4h1m4 0h1',
  'key-strategy': 'M14 14a6 6 0 1 0-4-4l-7 7v4h4v-3h3v-2ZM16 7h1',
  'damage-simulator': 'M3 20h18M5 16v-3m6 3V9m6 7v-6M4 9l6-5 4 2 5-4',
  'arena-calculator': 'M14 2 4 14h7l-1 8 10-12h-7Z',
  'resource-income': 'M4 4h16v17H4ZM8 2v4m8-4v4M4 9h16M8 13h8m-8 4h5',
  'story-reader': 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  'official-cdk': 'M3 7h18v5H3ZM5 12v9h14v-9M12 7v14M12 7C1 7 6-4 12 7c6-11 11 0 0 0',
  star: 'm12 2 3 6.4 7 1-5 5 1.2 7L12 18l-6.2 3.4 1.2-7-5-5 7-1Z',
  home: 'M3 10.5 12 3l9 7.5V21h-6v-7H9v7H3Z',
  close: 'M6 6l12 12M6 18 18 6',
}

function Icon({ id, filled }) {
  return <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" fill={filled ? 'currentColor' : 'none'}
    stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={icons[id]} /></svg>
}

function Tile({ tool, ...props }) {
  return <button className="tool-tile" type="button" data-tool={tool.id} {...props}>
    <i><Icon id={tool.id} /></i>
    <span>{tool.label || tool.name}{tool.subtitle && <small>{tool.subtitle}</small>}</span>
  </button>
}

export default function ToolLauncher({ tools, selected, select, pinnedIds, setPinnedIds }) {
  const [open, setOpen] = useState(false)
  const trigger = useRef(null)
  const [drag, setDrag] = useState(null)
  const recentKey='nikke-tools-recent'
  const [recent,setRecent]=useState(()=>(localStorage.getItem(recentKey)||'').split(',').filter(id=>tools.has(id)))
  const [showRecent,setShowRecent]=useState(()=>localStorage.getItem('show-recent-tools')!=='off')
  const current = tools.get(selected)
  const pinned = pinnedIds.includes(selected)

  useEffect(() => {
    if (!open) return
    const escape = event => {
      if (event.key === 'Escape') {
        setOpen(false)
        trigger.current.focus()
      }
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [open])

  function go(id) {
    if(id && showRecent){
      const next=[id,...recent.filter(x=>x!==id)].slice(0,4)
      setRecent(next)
      localStorage.setItem(recentKey,next.join(','))
    }
    setOpen(false)
    trigger.current.focus()
    select(id)
  }

  function move(from, to) {
    if (from === to || to < 0 || to >= pinnedIds.length) return
    const next = [...pinnedIds]
    next.splice(to, 0, ...next.splice(from, 1))
    setPinnedIds(next)
  }

  return <>
      <button ref={trigger} className="tool-grid-toggle" aria-label="全部工具" title="全部工具" aria-expanded={open}
        aria-controls="tool-directory" onClick={() => setOpen(!open)}>
        <svg width="18" height="18" viewBox="0 0 18 18" fill="currentColor" aria-hidden="true">
          {[0, 1, 2, 3].map(n => <rect key={n} x={n % 2 * 10 + 1} y={Math.floor(n / 2) * 10 + 1} width="6.5" height="6.5" rx="1.3"/>)}
        </svg>
      </button>
      {!open && current && <button className="tool-home-button" aria-label="返回工具主页" title="返回工具主页" onClick={() => go(null)}>
        <Icon id="home" />
      </button>}
      {!open && current && <button className="tool-favorite" aria-pressed={pinned} aria-label={pinned ? '取消固定' : '固定主页'}
        onClick={() => setPinnedIds(pinned ? pinnedIds.filter(id => id !== selected) : [...pinnedIds, selected])}>
        <Icon id="star" filled={pinned}/><span>{pinned ? '已固定' : '固定主页'}</span>
      </button>}
    <div className="tool-shade" hidden={!open} onClick={() => setOpen(false)}>
      <nav id="tool-directory" className="tools-switcher" aria-label="全部工具" role={open ? 'dialog' : undefined}>
        <header>
          <h1>全部工具</h1>
          {current && <button className="tool-home-link" onClick={() => go(null)}>返回工具主页</button>}
          <button className="tool-close" aria-label="收起全部工具" onClick={() => {setOpen(false); trigger.current.focus()}}><Icon id="close"/></button>
        </header>
        {groups.map(([label, ids], index) => <section key={label} data-category={index}>
          <h2>{label}</h2>
          {ids.map(id => <Tile key={id} id={'tab-' + id} tool={tools.get(id)} aria-current={selected === id ? 'page' : undefined}
            onClick={() => go(id)} />)}
        </section>)}
      </nav>
    </div>
    {!current && <div className="tool-home" inert={open}>
      <section className="tool-home-heading"><h1>妮姬工具</h1>
        <label><input type="checkbox" checked={showRecent} onChange={e=>{setShowRecent(e.target.checked);localStorage.setItem('show-recent-tools',e.target.checked?'on':'off')}}/> 显示最近使用</label>
      </section>
      {pinnedIds.length ? <section>
        <header><h1>我的常用工具</h1>{pinnedIds.length > 1 && <span>拖动卡片调整顺序</span>}</header>
        <div className="tool-shortcuts">
          {pinnedIds.map((id, i) => <Tile key={id} tool={tools.get(id)} draggable
            onClick={() => go(id)} data-category={groups.findIndex(([, ids]) => ids.includes(id))}
            onDragStart={event => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', id); setDrag(i) }}
            onDragOver={event => { if (drag !== null) event.preventDefault() }}
            onDrop={event => { if (drag !== null) { event.preventDefault(); move(drag, i); setDrag(null) } }}
            onDragEnd={() => setDrag(null)} data-dragging={drag === i}
            onKeyDown={event => {
              if (event.altKey && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
                event.preventDefault()
                move(i, i + (event.key === 'ArrowLeft' ? -1 : 1))
              }
            }} />)}
        </div>
      </section> : <section className="pin-hint">打开工具后，点击右上角星标即可固定到这里。</section>}
      {showRecent && recent.length>0 && <section>
        <header><h1>最近使用</h1><button className="btn btn-sm" onClick={()=>{setRecent([]);localStorage.removeItem(recentKey)}}>清空记录</button></header>
        <div className="tool-shortcuts">{recent.map(id=><Tile key={id} data-category={groups.findIndex(([,ids])=>ids.includes(id))} tool={tools.get(id)} onClick={()=>go(id)}/>)}</div>
      </section>}
      {groups.map(([name,ids],index)=><section key={name}>
        <header><h1>{name}</h1></header>
        <div className="tool-shortcuts">{ids.map(id=><div className="pin-card" key={id}>
          <Tile tool={tools.get(id)} data-category={index} onClick={()=>go(id)}/>
          <button aria-label={(pinnedIds.includes(id)?'取消固定':'固定')+tools.get(id).name} aria-pressed={pinnedIds.includes(id)}
            onClick={()=>setPinnedIds(pinnedIds.includes(id)?pinnedIds.filter(x=>x!==id):[...pinnedIds,id])}><Icon id="star" filled={pinnedIds.includes(id)}/></button>
        </div>)}</div>
      </section>)}
    </div>}
  </>
}
