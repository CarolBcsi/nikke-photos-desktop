// 按 NIKKE Photos Plus 的统计表移植。
import { assetUrl } from '../lib/roster.js'
import { overloadIconAsset, standardEquipmentIcon } from '../lib/cardAssets.js'
import { equipmentAt } from '../lib/equipmentRules.js'

const icon = name => assetUrl(`ui-assets/nikke/metadata/breakthrough/${name}.png`)
const skillNames = { skill1: '技能一', skill2: '技能二', burst: '爆裂技能' }

const slots = ['头部', '胸甲', '手部', '腿部']
export function gearScore(record) {
  return slots.reduce((total, _, i) => total + (Number(equipmentAt(record, i)?.tier?.slice(1)) || 0), 0)
}

function GearIcons({ character, record }) {
  return slots.map((name, i) => {
    const { tier, level, matched } = equipmentAt(record, i) || {}
    const src = tier === 'T10' ? overloadIconAsset(character.class, ['head','body','arms','legs'][i])
      : tier && tier !== 'none' ? standardEquipmentIcon(character.class, i, tier) : ''
    const label = tier === 'none' ? '未装备' : tier || '阶级未知'
    const title = [name, label, level != null ? '+' + level : '', matched ? '企业匹配' : ''].join(' ')
    return <span key={name} className="st-gear" title={title}>
      {src ? <img src={src} draggable={false} alt={label} /> : <span>{tier === 'none' ? '无' : name}</span>}
      <small>{tier && tier !== 'none' ? tier : '—'}</small>
      <b>{level != null ? '+' + level : '—'}</b>
    </span>
  })
}

export default function GrowthCells({ record, character, hidden, onInspect }) {
  const { grade, core } = record.limitBreak || {}
  const { rarity, level } = record.favoriteItem || {}
  const rank = level == null ? 0 : rarity === 'SSR' ? level + 1 : Math.floor(level / 5)
  const detail = level == null ? '等级未知' : rarity === 'SSR' ? `珍藏品 ${rank} 阶` : `收藏品 Lv.${level}`
  return <>
    {!hidden.includes('stars') && <td className="st-cell np-growth" title={`突破 ${grade ?? '—'} · 核心 ${core ?? '—'}`}>
      {grade == null ? '—' : <span className="np-stars">
        {[0, 1, 2].map(i => <img key={i} src={icon(i < grade ? 'star-filled' : 'star-empty')} alt={i < grade ? '★' : '☆'} draggable={false} />)}
        {core > 0 && <b style={{ fontSize: core >= 7 ? 8 : 10 }}>
          <img src={icon('core-frame')} alt="" draggable={false} />
          <span>{core >= 7 ? 'MAX' : String(core).padStart(2, '0')}</span>
        </b>}
      </span>}
    </td>}
    {!hidden.includes('fav') && <td className="st-cell np-growth" title={rarity ? `${rarity} ${detail}` : '无收藏品数据'}>
      {rarity ? <span className="np-fav-pill" style={{ background: { SSR: '#e69941', SR: '#9560c8', R: '#568fc7' }[rarity] }}>
        {[0, 1, 2].map(i => <span key={i}>{i < rank ? '★' : '·'}</span>)}
      </span> : '—'}
    </td>}
    {!hidden.includes('skills') && <td className="st-cell np-growth">
      {Object.entries(skillNames).map(([key, name]) => {
        const lv = record.skills?.[key]
        const src = character.skillIcons?.[key]
        return <span key={key} className="np-round-skill" title={`${name} · Lv.${lv ?? '—'}`}
          style={{ background: lv == null ? '#c4cad1' : lv <= 4 ? '#898d92' : '#141619' }}>
          {src && <img src={assetUrl(src)} alt="" draggable={false} />}
          <b style={{ color: lv === 10 ? '#ffdc58' : '#fff' }}>{lv ?? '—'}</b>
        </span>
      })}
    </td>}
    {!hidden.includes('affection') && <td className="st-cell np-growth"><span className="st-affection">{record.affection != null ? '♥ ' + record.affection : '—'}</span></td>}
    {!hidden.includes('gear') && <td className="st-cell np-growth">
      <button type="button" className="st-inspect st-gear-grid" disabled={!onInspect} onClick={() => onInspect(character)} aria-label="查看装备详情">
        <GearIcons character={character} record={record} />
      </button>
    </td>}
  </>
}
