import { useContext, useMemo, useState } from 'react'
import { HOURS, RESOURCES, readPlannerDraft } from '../lib/synchroPlanner.js'
import { planUpgrade } from '../lib/powerResources.js'
import { UpgradeLink } from '../lib/upgradeLink.js'

const fmt = n => n.toLocaleString('zh-CN', { maximumFractionDigits: 2 })

function duration(minutes) {
  if (!minutes) return '现在即可升级'
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor(minutes / 60) % 24
  const rest = minutes % 60
  return [days && days + ' 天', hours && hours + ' 小时', rest && rest + ' 分钟'].filter(Boolean).join(' ')
}

function opening(result, i) {
  const packs = result.plan[i].used.map((count, k) => count && HOURS[k] + 'h × ' + fmt(count))
  if (result.monthly[i]) packs.push('大月卡 × ' + fmt(result.monthly[i]))
  if (result.choice[i]) packs.push('三选一 × ' + fmt(result.choice[i]))
  return packs.filter(Boolean).join('、') || '无需开箱'
}

function Arrival({ minutes }) {
  if (!minutes) return '库存已足够'
  const date = new Date(Date.now() + minutes * 60000)
  return Number.isFinite(date.getTime())
    ? date.toLocaleString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
    : '超出日期范围'
}

export default function PowerResources({ profile, points, level }) {
  const { selected, select } = useContext(UpgradeLink)
  const active = selected === 'combat-power'
  // 工具切换时页面仍然挂载，返回预测页时重新读取最近一次成功保存的库存。
  const { form, error, independent } = useMemo(() => active ? readPlannerDraft(profile.profileId) : {}, [active, profile.profileId])
  const [special, setSpecial] = useState(false)
  const [policy, setPolicy] = useState('large')
  const start = points[0].level
  const result = useMemo(() => planUpgrade(form, start, level, { special, policy }),
    [form, start, level, special, policy])
  if (!active) return null
  if (level === start) return <div className="cp-resources"><h2>当前已达 Lv.{level} · 无需升级资源</h2></div>
  if (!result.cost) return <p className="needs-input">{result.error}</p>
  const reach = points[result.reachable - start]
  const open = () => select('synchro-planner', { profileId: profile.profileId, current: String(start), target: String(level) })
  return <section className="cp-resources" aria-label="升级资源规划">
    <div className="cp-row">
      <h2>升级资源 <em>Lv.{start} → Lv.{level}</em></h2>
      {!error && <span>{independent ? profile.name + " · 独立库存" : "公共库存"}</span>}
      {reach && <>
        <span>{form.customRates ? '手填产出' : '前哨基地 Lv.' + form.base} · {form.reserve ? '每档留 1 箱' : '不留箱'}</span>
        <label><input type="checkbox" checked={special} onChange={e => setSpecial(e.target.checked)}/>计入特殊箱</label>
        <select aria-label="普通箱优先级" value={policy} onChange={e => setPolicy(e.target.value)}>
          <option value="large">大箱优先</option><option value="small">小箱优先</option>
        </select>
      </>}
      <button className="link-btn" onClick={open}>{form ? '调整库存与产出' : '填写库存与产出'} →</button>
    </div>
    {error || result.error ? <p role="alert">{error || result.error}</p> : !form &&
      <p>尚未保存库存。先在「同步器升级计算」填写基地、资源和箱子，返回后即可查看缺口与预计时间。</p>}
    {reach && <div className="cp-supply-metrics">
      <div>库存可达<b>Lv.{reach.level}　+{reach.level - start} 级</b></div>
      <div>可达战力<b>{fmt(reach.total)}{reach.pressure != null && <small>战压 {(100 * reach.pressure).toFixed(2)}%</small>}</b></div>
      <div>预计还需<b>{duration(result.minutes)}</b></div>
      <div>预计达成<b><Arrival minutes={result.minutes}/></b></div>
    </div>}
    <div className="cp-stock-table"><table>
      <thead><tr><th>资源</th><th>升级总需求</th>{reach && <><th>已有散装</th><th>每小时产出</th><th>当前库存缺口</th><th>达标时开箱</th></>}</tr></thead>
      <tbody>{RESOURCES.map((r, i) => <tr key={r.id}>
        <th><i style={{ background: r.color }}/>{r.name}</th>
        <td>{fmt(result.cost[i])}</td>
        {reach && <><td>{fmt(result.cash[i])}</td><td>{fmt(result.rates[i])}</td>
          <td className={result.deficits[i] ? 'needs-input' : ''}>{fmt(result.deficits[i])}</td>
          <td>{opening(result, i)}</td></>}
      </tr>)}</tbody>
    </table></div>
    {reach && <p>缺口已扣除可用箱子，开箱建议另扣等待期间的自然产出。{special && '特殊箱优先用于缩短等待时间。'}按当前产出估算，不含活动、派遣和基地升级。</p>}
  </section>
}
