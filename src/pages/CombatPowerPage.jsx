import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import CharacterAvatar from '../components/CharacterAvatar.jsx'
import CharacterSearchBox from '../components/CharacterSearchBox.jsx'
import FilterBar from '../components/FilterBar.jsx'
import PowerForecast from '../components/PowerForecast.jsx'
import PowerEquipmentEntry from '../components/PowerEquipmentEntry.jsx'
import { CHARACTERS, applyFilters, countActiveFilters, displayName, findCharacter } from '../lib/roster.js'
import { useProfileData } from '../lib/useProfileData.js'
import { useCnRosterRevision } from '../lib/useCnRosterRevision.js'
import { isInRange } from '../lib/fieldRanges.js'
import { SLOT_LABELS } from '../lib/cardModel.js'
import { equipmentAt, supportsCompany } from '../lib/equipmentRules.js'
import { characterPower } from '../lib/characterPower.js'
import { hardByCode, hardChapters, tower, nextHardStage, parsePower, summarizePower } from '../lib/combatPower.js'
import '../styles/combatPower.css'

const fmt = n => n == null ? '—' : n.toLocaleString('zh-CN')
const pct = n => n == null ? '—' : (100 * n).toFixed(2) + '%'
const types = { Campaign: '歼灭战', Defense: '防御战', BaseDefense: '据点防御战' }
const floorGroup = 50
const progressUrl = location.protocol === 'nikke:' ? 'nikke://tools/core-dust/hard-progress.html'
  : new URL(import.meta.env.BASE_URL + 'tools/core-dust/hard-progress.html', location.href).href

function useHardProgress() {
  const frame = useRef(null)
  const [progress, setProgress] = useState({ note: '正在读取红球进度…' })
  useEffect(() => {
    const receive = event => {
      if (event.source !== frame.current.contentWindow || event.origin !== new URL(progressUrl).origin) return
      if (event.data?.type !== 'core-dust:hard-progress') return
      setProgress(event.data.error ? { note: '红球进度读取失败，请手动选关。' } : nextHardStage(event.data.id))
    }
    window.addEventListener('message', receive)
    frame.current.src = progressUrl
    return () => window.removeEventListener('message', receive)
  }, [])
  return [frame, progress]
}

function TargetPanel({ target, update, progress, stage, power }) {
  const { mode, floor, manual, code } = target
  const group = Math.floor((floor - 1) / floorGroup)
  const chapter = stage?.chapter ?? 0
  const manualMode = mode === 'manual'
  const change = patch => update({ target: { ...target, ...patch } })
  return <section className="cp-box cp-target">
    <div className="cp-row">
      <h2>目标战力</h2>
      <div className="cp-modes">
        {Object.entries({ hard: '困难主线', tower: '无限之塔', manual: '手动输入' }).map(([id, label]) =>
          <button key={id} aria-pressed={mode === id} onClick={() => change({ mode: id })}>{label}</button>)}
      </div>
      <button className="link-btn" onClick={() => change({ mode: 'manual', manual: '' })}>清除目标</button>
    </div>
    <div className="cp-fields">
      {mode === 'hard' && <>
        <select aria-label="困难章节" value={stage ? chapter : ''} onChange={e => change({ code: hardChapters[e.target.value][0].code })}>
          <option value="" disabled>选择章节</option>
          {hardChapters.map((_, i) => <option key={i} value={i}>第 {i} 章</option>)}
        </select>
        <select aria-label="困难关卡" value={stage?.code ?? ''} onChange={e => change({ code: e.target.value })}>
          <option value="" disabled>选择关卡</option>
          {hardChapters[chapter].map(s => <option key={s.code} value={s.code}>{s.code}{s.boss ? ' BOSS' : ''} · {types[s.type]}</option>)}
        </select>
      </>}
      {mode === 'tower' && <>
        <select aria-label="楼层范围" value={group} onChange={e => change({ floor: Number(e.target.value) * floorGroup + 1 })}>
          {Array.from({ length: Math.ceil(tower.length / floorGroup) }, (_, i) =>
            <option value={i} key={i}>{i * floorGroup + 1} – {Math.min((i + 1) * floorGroup, tower.length)} 层</option>)}
        </select>
        <select aria-label="无限之塔楼层" value={floor} onChange={e => change({ floor: Number(e.target.value) })}>
          {tower.slice(group * floorGroup, (group + 1) * floorGroup).map((s, i) => {
            const n = group * floorGroup + i + 1
            return <option value={n} key={n}>第 {n} 层 · {types[s.type]}</option>
          })}
        </select>
      </>}
      {manualMode ? <input className="cp-input" aria-label="手动目标战力" inputMode="numeric" placeholder="输入目标战力" maxLength={21}
        value={manual} aria-invalid={!!manual && !power} onChange={e => change({ manual: e.target.value })}/>
        : <strong>{fmt(power)}</strong>}
    </div>
    <div className="cp-hint">
      {mode === 'hard' ? <>{progress.note}
        {code && <button className="link-btn" onClick={() => change({ code: '' })}>{progress.stage ? '跟随下一关' : '跟随红球进度'}</button>}
        {!code && progress.stage && <span> · 自动跟随</span>}
      </> : manualMode ? (manual && !power ? <span role="alert">目标战力须为正整数</span> : '留空时仅统计队伍战力。')
        : '无限之塔 · 第 1 – ' + tower.length + ' 层'}
    </div>
  </section>
}

function Summary({ total, target, size, missing, theory }) {
  const result = summarizePower(total, target)
  return <section className="cp-box cp-summary" aria-live="polite">
    <div className="cp-row"><h2>{theory ? '队伍理论战力' : '队伍总战力'}</h2><strong>{fmt(total)}</strong>
      <span>{missing ? (theory ? '请补齐下方养成资料' : '请补全队员战力') : !size ? '请从下方选择角色' : size < 5 ? size + ' 人试算' : '五人编队'}</span>
    </div>
    <div className="cp-meter"><div style={{ width: result ? Math.min(total / target * 100, 100) + '%' : '0%' }}/></div>
    <div className="cp-metrics">
      <div>{result?.gap < 0 ? '超出目标' : '消除战压还差'}<b>{result ? fmt(Math.abs(result.gap)) : '—'}</b></div>
      <div>战压<b>{pct(result?.pressure)}</b></div>
      <div>属性保留<b>{pct(result?.remaining)}</b></div>
    </div>
  </section>
}

function PowerInputs({ profile, members }) {
  const common = profile.research.common
  return <details className="cp-inputs">
    <summary>检查战力计算资料 <span>选填 · 不影响当前战压试算</span></summary>
    <div>通用研究等级　{common ?? <Link to="/profiles">请在当前存档的「详情」中填写</Link>}</div>
    {members.filter(m => m.character).map(({ id, character }) => {
      const record = profile.characters[id]
      return <div key={id} className="cp-inputs-row">
        <b>{displayName(character)}</b>
        {SLOT_LABELS.map((label, i) => {
          const meta = equipmentAt(record, i)
          const needsCompany = supportsCompany(meta?.tier) && meta.matched == null
          const missing = !meta?.tier || (meta.tier !== 'none' && meta.level == null)
          return <span key={label} className={missing || needsCompany ? 'needs-input' : ''}>
            {label}　{meta?.tier === 'none' ? '未装备'
              : !meta ? '待填阶级和强化' : (meta.tier ?? '待填阶级') + ' ' + (meta.level == null ? '待填强化' : '+' + meta.level)}
            {needsCompany && ' · 待填企业加成'}
          </span>
        })}
        <PowerEquipmentEntry character={character} record={record}/>
      </div>
    })}
  </details>
}

function TheoryPanel({ profile, members, levels, onLevel }) {
  return <section className="cp-theory">
    <div className="cp-row">
      <h2>角色战力对照</h2>
      <span>差值为理论战力减去档案战力</span>
      <Link to="/profiles">通用研究 {profile.research.common ?? '待填写'} · 存档详情</Link>
    </div>
    {members.filter(m => m.character).map(({ id, character, estimate, defaultLevel }) => {
      const record = profile.characters[id]
      const name = displayName(character)
      const { power, stats, coefficient, issues } = estimate
      const delta = power && isInRange('combat', record?.combat) ? power - record.combat : null
      const personal = record?.personalLevel
      return <div key={id} className="cp-theory-row">
        <b>{name}</b>
        <div>
          <label>{levels[id] ? '临时' : record?.unsyncedLevel ? '导入' : '同步'} Lv. <input className="cp-input"
            aria-label={name + '计算等级'} inputMode="numeric" maxLength={4} value={levels[id] ?? ''}
            placeholder={String(defaultLevel)} onChange={e => onLevel(id, e.target.value)}/></label>
          {levels[id] ? <button className="link-btn" onClick={() => onLevel(id, '')}>恢复</button>
            : personal && <button className="link-btn" onClick={() => onLevel(id, String(personal))}>用个人 Lv.{personal}</button>}
        </div>
        <div>档案 <b>{fmt(record?.combat)}</b></div>
        <div>理论 <b>{fmt(power)}</b></div>
        <div>差值 <b>{delta > 0 ? '+' : ''}{fmt(delta)}</b></div>
        <PowerEquipmentEntry character={character} record={record}/>
        {stats ? <div className="cp-breakdown">
          生命 {fmt(stats.hp)}　攻击 {fmt(stats.atk)}　防御 {fmt(stats.def)}　综合系数 ×{coefficient.toFixed(4)}
        </div> : <div className="cp-breakdown needs-input">请核对 · {issues.join('、')}</div>}
      </div>
    })}
    <p>按社区公式估算，可能与游戏有取整差异。魔方、收藏品未设置时按未装备计算。请核对词条是否录全，未同步角色可临时修改等级（1～1000）。</p>
  </section>
}

function TeamPicker({ codes, toggle, records }) {
  useCnRosterRevision()
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState({})
  const [toggles, setToggles] = useState({})
  const [onlyRecorded, setOnlyRecorded] = useState(() => CHARACTERS.some(c => records[c.nameCode]))
  const available = CHARACTERS.filter(c => !onlyRecorded || records[c.nameCode])
  const list = applyFilters(available, { search, selected, toggles })
    .sort((a, b) => (records[b.nameCode]?.combat || 0) - (records[a.nameCode]?.combat || 0))
  function toggleOption(key, value) {
    const values = selected[key] || []
    setSelected({ ...selected, [key]: values.includes(value) ? values.filter(v => v !== value) : [...values, value] })
  }
  return <section className="cp-box">
    <div className="cp-row">
      <h2>选择角色</h2><span>{list.length} 名 · 按档案战力排序</span>
      <label><input type="checkbox" checked={onlyRecorded} onChange={e => setOnlyRecorded(e.target.checked)}/> 仅看已录入</label>
      <span>{codes.length === 5 ? '已满员，点击已选角色移出' : '未录入战力可在上方临时填写'}</span>
    </div>
    <div className="toolbar">
      <CharacterSearchBox value={search} onChange={setSearch} ariaLabel="战力模拟搜索角色"/>
      <FilterBar selected={selected} toggles={toggles} activeCount={countActiveFilters(selected, toggles)}
        onToggleOption={toggleOption} onToggleSwitch={key => setToggles({ ...toggles, [key]: !toggles[key] })}
        onClear={() => { setSelected({}); setToggles({}) }}/>
    </div>
    <div className="cp-roster">
      {list.map(c => {
        const id = c.nameCode, index = codes.indexOf(id)
        const power = records[id]?.combat
        return <button key={id} className="cp-pick" aria-label={displayName(c)} aria-pressed={index >= 0}
          disabled={index < 0 && codes.length === 5} onClick={() => toggle(id)}>
          <CharacterAvatar path={c.avatar}/>
          <span><b>{displayName(c)}</b><small>{isInRange('combat', power) ? fmt(power) : '待填写'}</small></span>
          {index >= 0 && <i>{index + 1}</i>}
        </button>
      })}
    </div>
    {!list.length && <p>没有匹配的角色，请调整筛选或搜索条件。</p>}
  </section>
}

function loadSettings(key) {
  const empty = { target: { mode: 'hard', code: '', floor: 1, manual: '' }, codes: [], teams: [] }
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return empty
    const { target, codes, teams } = JSON.parse(raw)
    // Keep targets saved before the two branches adopted the core-dust labels.
    if (target.code === '10-16A-1') target.code = '10-16A'
    if (target.code === '10-16A-2') target.code = '10-16B'
    const valid = ids => Array.isArray(ids) && ids.length <= 5 && new Set(ids).size === ids.length && ids.every(id => typeof id === 'string')
    if (!valid(codes) || !Array.isArray(teams) || !teams.every(t => typeof t.name === 'string' && valid(t.codes))
      || !['hard', 'tower', 'manual'].includes(target.mode) || !Number.isInteger(target.floor) || !tower[target.floor - 1]
      || (target.code !== '' && !hardByCode.has(target.code)) || typeof target.manual !== 'string') {
      throw Error('本机战力模拟数据格式异常')
    }
    return { target, codes, teams }
  } catch (error) {
    return { ...empty, error: '无法恢复战力模拟设置：' + error.message + '。修改后将保存新设置。' }
  }
}

function Simulation({ profile }) {
  const storageKey = 'nikke-photos/combat-power/v1/' + profile.profileId
  const [settings, setSettings] = useState(() => loadSettings(storageKey))
  const [message, setMessage] = useState(settings.error || '')
  const [edits, setEdits] = useState({})
  const [theory, setTheory] = useState(false)
  const [levels, setLevels] = useState({})
  const [name, setName] = useState('')
  const [frame, progress] = useHardProgress()
  const { target, teams, codes } = settings
  const stage = target.code ? hardByCode.get(target.code) : progress.stage
  const power = target.mode === 'hard' ? stage?.power : target.mode === 'tower' ? tower[target.floor - 1].power : parsePower(target.manual)
  const members = codes.map(id => {
    const character = findCharacter(id)
    if (theory && character) {
      const record = profile.characters[id]
      const defaultLevel = record?.unsyncedLevel ?? profile.synchroLevel
      const level = levels[id] ? parsePower(levels[id]) : defaultLevel
      const estimate = characterPower(character, record, profile.research, level)
      return { id, character, estimate, level, defaultLevel, parsed: estimate.power, valid: !!estimate.power }
    }
    const value = edits[id] ?? profile.characters[id]?.combat ?? ''
    const parsed = parsePower(value)
    return { id, character, value, valid: !!character && isInRange('combat', parsed), parsed }
  })
  const missing = members.some(m => !m.valid)
  const total = missing || !members.length ? null : members.reduce((sum, m) => sum + m.parsed, 0)
  const saved = teams.find(t => t.name === name.trim())
  function update(patch, note = '') {
    const next = { target, teams, codes, ...patch }
    setSettings(next)
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
      setMessage(note)
    } catch (error) {
      setMessage('未能保存战力模拟设置：' + error.message)
    }
  }
  function toggle(id) {
    const included = codes.includes(id)
    if (included) {
      const next = { ...edits }
      delete next[id]
      setEdits(next)
      setLevels(current => ({ ...current, [id]: '' }))
    }
    update({ codes: included ? codes.filter(c => c !== id) : [...codes, id] })
  }
  function saveTeam() {
    if (saved && !window.confirm('覆盖常用阵容「' + saved.name + '」？')) return
    const team = { name: name.trim(), codes }
    update({ teams: saved ? teams.map(t => t === saved ? team : t) : [...teams, team] }, '已保存阵容「' + team.name + '」')
    setName(team.name)
  }
  function removeTeam() {
    if (!window.confirm('删除常用阵容「' + saved.name + '」？当前编队保留。')) return
    update({ teams: teams.filter(t => t !== saved) }, '已删除常用阵容')
    setName('')
  }
  function loadTeam(team) {
    setName(team.name)
    setEdits({})
    setLevels({})
    update({ codes: team.codes })
  }
  return <div className="cp-page">
    <iframe hidden ref={frame} title="读取红球困难进度" sandbox="allow-scripts allow-same-origin"/>
    <header className="cp-row"><h1>战力模拟</h1><span>{profile.name}　同步器 Lv.{profile.synchroLevel}</span>
      <span>临时调整不写入档案</span>
      <div className="cp-modes cp-source">
        <button aria-pressed={!theory} onClick={() => setTheory(false)}>档案战力</button>
        <button aria-pressed={theory} onClick={() => setTheory(true)}>理论战力</button>
      </div>
    </header>
    <div className="cp-overview">
      <TargetPanel target={target} update={update} progress={progress} stage={stage} power={power}/>
      <Summary total={total} target={power} size={members.length} missing={missing} theory={theory}/>
    </div>
    <section className="cp-box">
      <div className="cp-row">
        <h2>出战阵容 <em>{codes.length} / 5</em></h2>
        {!theory && <button className="link-btn" disabled={!Object.keys(edits).length} onClick={() => setEdits({})}>恢复档案战力</button>}
        <button className="link-btn" disabled={!codes.length} onClick={() => loadTeam({ name: '', codes: [] })}>清空编队</button>
        <span>{theory ? '按角色养成计算 · 资料不全时不合计' : missing ? '请补齐战力（1 ～ 400 万）或移出不可用的角色' : '点击战力数值可临时修改'}</span>
      </div>
      <div className="cp-squad">
        {Array.from({ length: 5 }, (_, i) => {
          const member = members[i]
          if (!member) return <div key={i} className="cp-empty">＋　位置 {i + 1}</div>
          const { character, value, id, valid } = member
          const label = character ? displayName(character) : '角色不可用'
          return <div key={id} className="cp-slot">
            <button onClick={() => toggle(id)} aria-label={'移出' + label} title="移出阵容">
              <CharacterAvatar path={character?.avatar}/><b>{label}</b><span>×</span>
            </button>
            {theory ? <div className="cp-estimate">{valid ? fmt(member.parsed) : character ? '待补资料' : '角色不可用'}</div>
            : <label>{edits[id] != null ? '临时' : '战力'}
              <input inputMode="numeric" className="cp-input" aria-label={label + '战力'} aria-invalid={!valid}
                value={value} maxLength={10} placeholder="待填写" disabled={!character}
                onChange={e => setEdits({ ...edits, [id]: e.target.value })}/>
            </label>}
          </div>
        })}
      </div>
      <div className="cp-row cp-library">
        <select aria-label="载入常用阵容" value="" disabled={!teams.length} onChange={e => loadTeam(teams[Number(e.target.value)])}>
          <option disabled value="">常用阵容（{teams.length}）</option>
          {teams.map((team, i) => <option key={team.name} value={i}>{team.name}</option>)}
        </select>
        <input className="cp-input" aria-label="阵容名称" placeholder="输入阵容名称" value={name} maxLength={30} onChange={e => setName(e.target.value)}/>
        <button className="btn btn-primary" disabled={!name.trim() || codes.length !== 5 || members.some(m => !m.character)} onClick={saveTeam}>{saved ? '更新阵容' : '保存阵容'}</button>
        {saved && <button className="btn" onClick={removeTeam}>删除阵容</button>}
        <span>选满 5 人后可保存阵容，临时数值不保存。</span>
      </div>
      {message && <p role="status">{message}</p>}
      {members.length > 0 && (theory
        ? <TheoryPanel profile={profile} members={members} levels={levels} onLevel={(id, value) => setLevels({ ...levels, [id]: value })}/>
        : <PowerInputs profile={profile} members={members}/>)}
    </section>
    <PowerForecast profile={profile} members={members} theory={theory} edits={edits} target={power}/>
    <TeamPicker codes={codes} toggle={toggle} records={profile.characters}/>
  </div>
}

export default function CombatPowerPage() {
  const profile = useProfileData()
  return <Simulation key={profile.profileId} profile={profile}/>
}
