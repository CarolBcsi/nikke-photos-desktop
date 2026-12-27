import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { displayName } from '../lib/roster.js'
import { parsePower, summarizePower } from '../lib/combatPower.js'
import { firstReached, levelSelection, MAX_LEVEL, pressureGoal, projectSquad } from '../lib/powerProjection.js'
import PowerResources from './PowerResources.jsx'
import PowerEquipmentEntry from './PowerEquipmentEntry.jsx'
import PowerGrowth from './PowerGrowth.jsx'
import { rankPowerGrowth } from '../lib/powerGrowth.js'

const fmt = n => n.toLocaleString('zh-CN')
const pct = n => n == null ? '—' : (n * 100).toFixed(2) + '%'
const gain = n => (n > 0 ? '+' : '') + fmt(n)
const metrics = { total: '队伍战力', pressure: '战压', remaining: '属性保留' }
const presets = ['35', '30', '25', '20', '10', '0']

function Trend({ rows, target }) {
  const [metric, setMetric] = useState('total')
  const [hover, setHover] = useState(null)
  const key = target ? metric : 'total'
  const format = key === 'total' ? fmt : pct
  const values = rows.map(row => row[key])
  const low = Math.min(...values), high = Math.max(...values)
  const last = rows.length - 1
  const x = i => 98 + 472 * i / (last || 1)
  const y = value => high === low ? 87 : 154 - 134 * (value - low) / (high - low)
  const index = Math.min(hover ?? last, last)
  const curve = values.map((v, i) => x(i) + ',' + y(v)).join(' ')
  const ticks = last < 4 ? [0, last] : [0, Math.round(last / 2), last]
  return <div className="cp-trend">
    <div className="cp-row">
      <div className="cp-modes">{Object.entries(metrics).map(([id, label]) =>
        <button key={id} disabled={id !== 'total' && !target} aria-pressed={key === id} onClick={() => setMetric(id)}>{label}</button>)}</div>
      <strong>Lv.{rows[index].level}　{format(values[index])}</strong>
    </div>
    <svg viewBox="0 0 610 190" role="slider" tabIndex={0} aria-label={metrics[key] + '趋势，左右键逐级查看'}
      aria-valuemin={rows[0].level} aria-valuemax={rows[last].level} aria-valuenow={rows[index].level}
      aria-valuetext={'等级 ' + rows[index].level + '，' + metrics[key] + ' ' + format(values[index])}
      onPointerMove={e => {
        const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(e.currentTarget.getScreenCTM().inverse())
        setHover(Math.max(0, Math.min(last, Math.round((point.x - 98) * last / 472))))
      }}
      onPointerLeave={() => setHover(null)}
      onKeyDown={e => {
        if (e.key === 'ArrowLeft') setHover(Math.max(0, index - 1))
        if (e.key === 'ArrowRight') setHover(Math.min(last, index + 1))
      }}>
      {(high === low ? [high] : [high, (high + low) / 2, low]).map(v => <g key={v}>
        <line x1="98" x2="570" y1={y(v)} y2={y(v)} stroke="var(--border)" strokeDasharray="4 4"/>
        <text x="86" y={y(v) + 5} textAnchor="end">{format(key === 'total' ? Math.round(v) : v)}</text>
      </g>)}
      {ticks.map(i => <text key={i} x={x(i)} y="183" textAnchor="middle">Lv.{rows[i].level}</text>)}
      <polygon fill="var(--primary-soft)" points={'98,154 ' + curve + ' 570,154'}/>
      <polyline points={curve} fill="none" stroke="var(--primary)" strokeWidth="2.5" strokeLinejoin="round"/>
      <line x1={x(index)} x2={x(index)} y1={y(values[index])} y2="154" stroke="var(--primary)" strokeDasharray="3 3"/>
      <circle cx={x(index)} cy={y(values[index])} r="5" fill="var(--primary)" stroke="var(--bg-2)" strokeWidth="2"/>
    </svg>
  </div>
}

function Goals({ rows, target, inspect }) {
  const [percent, setPercent] = useState('15')
  const [desired, setDesired] = useState('')
  const pressure = pressureGoal(target, percent)
  const power = parsePower(desired)
  const start = rows[0].level
  function result(required) {
    if (required == null) return <span>—</span>
    const hit = firstReached(rows, required)
    if (!hit) return <span className="needs-input">1000 级内未达标</span>
    return <button className="link-btn" disabled={!inspect} onClick={() => inspect(hit.level)} title={'查看 Lv.' + hit.level + ' 明细'}>
      {hit.level === start ? '已达标' : 'Lv.' + hit.level + '（+' + (hit.level - start) + '）'}
    </button>
  }
  return <div className="cp-goals">
    <div className="cp-row"><h2>目标等级反推</h2><span>逐级查找至 Lv.1000</span></div>
    <div className="cp-goal"><span>目标战压</span><span>所需战力</span><span>最低等级</span></div>
    {target ? <>
      {presets.map(p => {
        const required = pressureGoal(target, p)
        return <div key={p} className="cp-goal">
          <span>{p === '0' ? '消除战压' : '≤ ' + p + '%'}</span><b>{fmt(required)}</b>{result(required)}
        </div>
      })}
      <div className="cp-goal">
        <label>≤ <input className="cp-input" inputMode="decimal" aria-label="自定义目标战压" value={percent}
          onChange={e => setPercent(e.target.value)} aria-invalid={pressure == null}/> %</label>
        <b>{pressure == null ? '—' : fmt(pressure)}</b>{result(pressure)}
      </div>
      {pressure == null && <p role="alert">战压请输入 0～100，最多两位小数。</p>}
    </> : <p>请先在上方选择关卡或输入目标战力，即可反推战压。</p>}
    <div className="cp-goal cp-goal-power">
      <label>指定战力 <input className="cp-input" aria-label="反推指定战力" inputMode="numeric" placeholder="输入队伍战力"
        aria-invalid={!!desired && !power} value={desired} onChange={e => setDesired(e.target.value)}/></label>
      {result(power)}
    </div>
    {desired && !power && <p role="alert">指定战力须为正整数。</p>}
  </div>
}

function ForecastTable({ rows, levels, units, expanded, onExpand }) {
  const start = rows[0]
  return <div className="cp-forecast-table">
    <div className="cp-forecast-line"><span>同步器等级</span><span>队伍战力</span><span>较当前提升</span><span>战压</span><span>属性保留</span></div>
    {levels.map(level => {
      const row = rows[level - start.level]
      const open = expanded === level
      return <div key={level} data-forecast-level={level}>
        <button className="cp-forecast-line" aria-expanded={open} onClick={() => onExpand(open ? null : level)}>
          <span>{open ? '▾' : '▸'}　Lv.{level}{row === start && ' · 当前'}</span>
          <b>{fmt(row.total)}</b><span>{gain(row.total - start.total)}</span>
          <span>{pct(row.pressure)}</span><span>{pct(row.remaining)}</span>
        </button>
        {open && <div className="cp-member-gains">{units.map((unit, i) => <div key={unit.id}>
          <b>{unit.name}</b>
          <span>{fmt(row.values[i])}　<em>{gain(row.values[i] - start.values[i])}</em></span>
          <small>{unit.source} · {unit.fixed != null ? '固定 Lv.' + unit.fixed : '随同步器'}</small>
        </div>)}</div>}
      </div>
    })}
  </div>
}

function ForecastResults({ profile, units, rows, target }) {
  const start = rows[0].level
  const [end, setEnd] = useState(String(Math.min(MAX_LEVEL, start + 60)))
  const [step, setStep] = useState('10')
  const [extra, setExtra] = useState('')
  const [picked, setPicked] = useState(null)
  const [expanded, setExpanded] = useState(null)
  const { levels, error, specified } = levelSelection(start, end, step, extra)
  const points = useMemo(() => rows.map(row => ({ ...row, ...summarizePower(row.total, target) })), [rows, target])
  const visible = levels && picked ? [...new Set([...levels, picked])].sort((a, b) => a - b) : levels
  function inspect(level) {
    setPicked(level)
    setExpanded(level)
    requestAnimationFrame(() => {
      document.querySelector('[data-forecast-level="' + level + '"]')?.scrollIntoView({ block: 'nearest' })
      document.querySelector('.cp-resources')?.scrollIntoView({ block: 'nearest' })
    })
  }
  return <>
    <div className="cp-forecast-grid">
      <div>
        <div className="cp-fields cp-forecast-controls">
          <label>目标等级 <input aria-label="预测目标等级" className="cp-input" inputMode="numeric" value={end}
            onChange={e => { setEnd(e.target.value); setPicked(null); setExpanded(null) }}/></label>
          <label>间隔 <input aria-label="预测等级间隔" className="cp-input" inputMode="numeric" value={step} disabled={specified}
            onChange={e => { setStep(e.target.value); setPicked(null); setExpanded(null) }}/></label>
          <label>指定等级 <input aria-label="指定等级" className="cp-input" value={extra} placeholder="多个等级用逗号分隔"
            onChange={e => { setExtra(e.target.value); setPicked(null); setExpanded(null) }}/></label>
        </div>
        {error ? <p role="alert">{error}</p> : <>
          {visible.length > 1 ? <Trend rows={points.slice(0, visible.at(-1) - start + 1)} target={target}/>
            : <p>{start === MAX_LEVEL ? '当前已达预测上限 1000 级。' : '提高目标等级可查看趋势。'}</p>}
          <p>{specified ? "表格按指定等级显示，清空后恢复间隔。" : "间隔只影响表格，填写指定等级可替代间隔。"}点击反推等级或展开表格行，可查看该级的升级资源和队员明细。收起行后恢复目标等级。</p>
        </>}
      </div>
      <Goals rows={points} target={target} inspect={error ? null : inspect}/>
    </div>
    {!error && <>
      <PowerResources profile={profile} points={points} level={expanded ?? Number(end)}/>
      <ForecastTable rows={points} levels={visible} units={units} expanded={expanded} onExpand={setExpanded}/>
    </>}
  </>
}

export default function PowerForecast({ profile, members, theory, edits, target }) {
  const [personal, setPersonal] = useState({})
  const start = profile.synchroLevel
  const units = useMemo(() => members.map(({ id, character, level, parsed, value }) => {
    const record = profile.characters[id]
    const personalLevel = theory ? undefined : record?.personalLevel
    const current = theory ? level : (personal[id] && personalLevel) || record?.unsyncedLevel || start
    const actual = theory || value === '' ? null : parsed ?? value
    const source = actual == null ? '理论值' : edits[id] != null ? '临时战力校准' : '档案校准'
    return { id, character, name: character ? displayName(character) : '角色不可用', record,
      fixed: current === start ? undefined : current, actual, source, personalLevel }
  }), [members, profile, theory, edits, personal, start])
  const shared = { profile, units, research: profile.research, start, target, theory, personal, setPersonal }
  return <>
    <PowerPanel {...shared}/>
    <PowerPanel {...shared} growth/>
  </>
}

function PowerPanel({ profile, units, research, start, target, theory, personal, setPersonal, growth }) {
  const [open, setOpen] = useState(false)
  const calculate = growth ? rankPowerGrowth : projectSquad
  const result = useMemo(() => open && calculate(units, research, start), [open, units, research, start, calculate])
  return <section className={'cp-box cp-forecast' + (growth ? ' cp-growth' : '')}>
    <button className="cp-forecast-title" aria-expanded={open} onClick={() => setOpen(!open)}>
      <strong>{growth ? '养成战力收益排序' : '同步器升级预测与目标反推'}</strong>
      <span>{growth ? '一次只改一项 · 按全队战力增量排序' : 'Lv.' + start + ' 起 · 保持其他养成不变'}</span>
      <b>{open ? '收起 ▴' : '展开 ▾'}</b>
    </button>
    {open && (!units.length ? <p>请先在下方选择角色。</p>
      : start > MAX_LEVEL ? <p role="alert">当前同步器等级超过属性表上限 1000 级，暂时无法预测。</p>
      : <>
        <p>{theory ? '按理论战力预测。计算等级与同步器不同的队员保持固定。'
          : '按当前战力加理论增量预测，缺少实际战力的队员使用理论值。未同步角色等级保持固定。'}</p>
        <div className="cp-sources">
          {units.map((u, i) => <div key={u.id}>
            <b>{u.name}</b>
            <div>{u.source}{u.fixed != null && !u.personalLevel && ' · 固定 Lv.' + u.fixed}</div>
            {u.personalLevel ? <label><input type="checkbox" checked={!!personal[u.id]}
              onChange={e => setPersonal({ ...personal, [u.id]: e.target.checked })}/>固定 Lv.{u.personalLevel}</label>
              : null}
            {result.issues[i].length > 0 && <div className="needs-input">{result.issues[i].join('、')} {u.character && <PowerEquipmentEntry character={u.character} record={u.record}/>}</div>}
          </div>)}
        </div>
        {result.issues.some(list => list.length)
          ? <p>请先补齐或修正上述资料，再计算升级收益。<Link to="/profiles">查看存档研究等级</Link></p>
          : growth ? <PowerGrowth key={units.map(u => u.id).join('-')} units={units} result={result} target={target}/>
            : <ForecastResults profile={profile} key={start} units={units} rows={result.rows} target={target}/>}
      </>)}
  </section>
}
