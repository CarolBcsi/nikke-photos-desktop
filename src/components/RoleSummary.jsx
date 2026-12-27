import { Link } from 'react-router-dom'
import { assetUrl, displayName, labelFor, iconFor } from '../lib/roster.js'
import { isCnCharacter } from '../lib/cnRoster.js'
import { resolveEquipmentDisplays } from '../lib/cardModel.js'
import { isFullyRecorded } from '../lib/statsModel.js'
import UiIcon from './UiIcon.jsx'

export function recordState(record) {
  return !record ? '未录入' : isFullyRecorded(record) ? '已完整' : '待补全'
}

export function QueueLink({character}) {
  if (!character || character.isCustom || !isCnCharacter(character)) return null
  return <Link className="btn" to="/equipment-collection" state={{queueCode:character.nameCode}} title="加入采集队列，不会自动启动"><UiIcon name="scan"/>加入采集队列</Link>
}

export default function RoleSummary({character:c,record:r,level,favorite,toggle,favoritesOnly}) {
  const art=c.artworks?.find(x=>x.id===r?.artwork?.id) || c.artworks?.[0]
  const url=art?.url || (art?.file && assetUrl('ui-assets/nikke/character-artwork/'+art.file)) || (c.avatar && assetUrl(c.avatar))
  const icon=iconFor('element',c.element)
  const code=encodeURIComponent(c.nameCode)
  const gear=resolveEquipmentDisplays(c,r||{})
  const state=recordState(r)
  return <aside className="role-summary sheet" aria-label="角色概览">
    <div className="role-banner">
      <strong>{c.nameEn}</strong>
      {url && <img src={url} alt={displayName(c)} className={art?'':'avatar-only'}/>}
      <button className="role-star" aria-pressed={favorite} onClick={toggle} title={favorite?'取消收藏':'收藏角色'}><UiIcon name="star"/></button>
    </div>
    <div className="role-body">
      <div><div className="ui-row"><h2>{displayName(c)}</h2><span className="type-tag">{icon && <img src={assetUrl(icon)} alt=""/>}{labelFor('element',c.element)}</span></div>
      <small>{labelFor('corporation',c.corporation)}　/　{labelFor('class',c.class)}　/　{c.weapon_type}</small></div>
      <div className="ui-row summary-metric">
        <span>战斗力<b>{r?.combat?.toLocaleString()??'—'}</b></span>
        <span>同步等级<b>{level}</b></span>
        <span>技能等级<b>{['skill1','skill2','burst'].map(k=>r?.skills?.[k]??'—').join(' / ')}</b></span>
      </div>
      <div className="ui-row"><b>装备概览</b><small><i className="ui-dot" data-state={state}/>{state}</small></div>
      <div className="role-gear">{gear.map((g,i)=><div key={i} title={g.label}>{g.icon && (g.tier||g.enhancement||r?.equipments?.[i]?.some(x=>x?.functionType))?<><img src={g.icon} alt={g.label}/><b>{g.enhancement}</b></>:<small>{g.state==='empty'?'未装备':['头部','胸甲','手套','腿部'][i]}</small>}</div>)}</div>
      <div className="ui-row role-levels"><small>突破　{r?.limitBreak?.grade??'—'}</small><small>核心　{r?.limitBreak?.core??'—'}</small><small>好感　{r?.affection??'—'}</small></div>
    </div>
    <div className="role-links"><Link className="btn btn-primary" to={'/data?code='+code} state={{ favoritesOnly }}><UiIcon name="edit"/>编辑角色数据</Link>
    <Link className="btn" to={'/character/'+code}>详情与出图</Link><QueueLink character={c}/></div>
  </aside>
}
