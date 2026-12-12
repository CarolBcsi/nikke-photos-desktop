import { useState } from 'react'
import { summarizePower } from '../lib/combatPower.js'
import { growthCategories } from '../lib/powerGrowth.js'

const fmt = n => n.toLocaleString('zh-CN')
const pct = n => n == null ? '—' : (100 * n).toFixed(2) + '%'

export default function PowerGrowth({ result, units, target }) {
  const [category, setCategory] = useState('')
  const [member, setMember] = useState('')
  const [expanded, setExpanded] = useState(null)
  const names = new Map(units.map(u => [u.id, u.name]))
  const { total, rows, warnings } = result
  const current = summarizePower(total, target)
  const filtered = rows.filter(row => (!category || row.category === category) &&
    (!member || row.changes.some(change => change.id === member)))
  return <>
    {warnings.map(message => <p className="needs-input" key={message}>{message}</p>)}
    <div className="cp-row cp-growth-controls">
      <select aria-label="养成项目" value={category} onChange={e => setCategory(e.target.value)}>
        <option value="">全部养成项目</option>
        {Object.entries(growthCategories).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select>
      <select aria-label="受益队员" value={member} onChange={e => setMember(e.target.value)}>
        <option value="">全部队员</option>
        {units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
      </select>
      <span>{filtered.length} 项 · 点击展开个人增量</span>
      <span>基准战力 <strong>{fmt(total)}</strong>{current && <>　战压 {pct(current.pressure)}　属性保留 {pct(current.remaining)}</>}</span>
    </div>
    {filtered.length ? <div className="cp-growth-table">
      <div className="cp-growth-line">
        <span>排名</span><span>受益队员</span><span>养成项目</span><span>变化</span>
        <span>全队战力增量 ↓</span><span>调整后战力</span><span>战压</span><span>属性保留</span>
      </div>
      {filtered.map(({ key, changes, label, from, to, gain, total: after }, i) => {
        const open = expanded === key
        const next = summarizePower(after, target)
        return <div key={key}>
          <button className="cp-growth-line" aria-expanded={open} onClick={() => setExpanded(open ? null : key)}>
            <span>{open ? '▾' : '▸'} {i + 1}</span>
            <span>{changes.length === 1 ? names.get(changes[0].id) : changes.length + ' 名队员'}</span>
            <b>{label}</b><span>{from} → {to}</span>
            <strong><i style={{ width: gain / filtered[0].gain * 100 + '%' }}/>+{fmt(gain)}</strong>
            <span>{fmt(after)}</span><span>{pct(next?.pressure)}</span><span>{pct(next?.remaining)}</span>
          </button>
          {open && <div className="cp-member-gains">
            {changes.map(change => <div key={change.id}>
              <b>{names.get(change.id)}</b>
              <span>{fmt(change.before)} → {fmt(change.before + change.gain)}　<em>+{fmt(change.gain)}</em></span>
            </div>)}
            {next && <div><b>{next.gap > 0 ? '消除战压还差' : '已消除战压'}</b>
              <span>{next.gap > 0 ? fmt(next.gap) : next.gap === 0 ? '正好达标' : '超出目标 ' + fmt(-next.gap)}</span></div>}
          </div>}
        </div>
      })}
    </div> : <p>当前筛选下没有可增加战力的项目。</p>}
    <p>各项均从当前阵容独立试算，默认提升 1 级。筛选队员时，共享项目仍显示全队收益。结果不计材料成本，也不代表实战伤害。</p>
    <p>装备强化计算 T9、T10。换装按同阶同强化获得企业加成估算。词条仅模拟已有词条升一档，实际洗练结果随机。SSR 珍藏品按 SR15 计算。</p>
  </>
}
