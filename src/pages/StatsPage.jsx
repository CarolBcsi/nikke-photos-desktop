// 词条统计页：页面以统计表为主体；角色的增删收在「编辑表格角色」大弹窗里
//（弹窗照搬「我的妮姬」的筛选与分组网格，点选即时生效）
// 支持按属性排列、拖拽调整行序、表格左上角署名、放大预览与导出高清 PNG
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { toBlob } from 'html-to-image'
import CardPreviewDialog from '../components/CardPreviewDialog.jsx'
import EditTableDialog from '../components/EditTableDialog.jsx'
import IncompleteEquipmentNotice from '../components/IncompleteEquipmentNotice.jsx'
import ShareCodeDialog from '../components/ShareCodeDialog.jsx'
import GrowthCells, { gearScore } from '../components/GrowthCells.jsx'
import StatsDisplay, { growthColumns, loadHiddenColumns } from '../components/StatsDisplay.jsx'
import CharacterCard from '../components/card/CharacterCard.jsx'
import { assetUrl, CHARACTERS, displayName, findCharacter } from '../lib/roster.js'
import { useProfileData } from '../lib/useProfileData.js'
import { encodeTableShareCode } from '../lib/shareCode.js'
import { loadStatsCredit, saveStatsCredit } from '../lib/statsCredit.js'
import { loadStatsSelection, saveStatsSelection, sortCodesByElement } from '../lib/statsSelection.js'
import {
  STATS_COLUMNS,
  buildCharacterStats,
  cellToneOf,
  elementColorOf,
  elementRankOf,
  isFullyRecorded,
} from '../lib/statsModel.js'
import { t } from '../lib/i18n.js'
import '../styles/stats.css'

const pad = (value) => String(value).padStart(2, '0')
const stamp = () => {
  const now = new Date()
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`
}

const columns = [
  { key: 'combat', label: '战斗力' }, ...growthColumns,
  ...STATS_COLUMNS, { key: 'tier', label: '总阶数' },
]
const skills = record => ['skill1', 'skill2', 'burst'].map(key => record.skills?.[key] ?? 0)
function score({ character, record, stats }, key) {
  const { limitBreak, favoriteItem } = record
  switch (key) {
    case 'combat': return record.combat ?? -1
    case 'affection': return record.affection ?? -1
    case 'gear': return gearScore(record)
    case 'element': return elementRankOf(character.element)
    case 'stars': return (limitBreak?.grade ?? -1) + (limitBreak?.core ?? 0)
    case 'fav': return ['R', 'SR', 'SSR'].indexOf(favoriteItem?.rarity) * 100 + (favoriteItem?.level ?? 0)
    case 'skills': return skills(record).reduce((a, b) => a + b, 0)
    case 'tier': return stats.tierScore
    default: return stats.byFunction[key]?.value ?? -1
  }
}

/** 统计表本体（导出目标；预览弹窗内复用，不接拖拽） */
function StatsSheet({ rows, sheetRef, drag, credit = '', sort, onSort, hidden, onInspect }) {
  return (
    <div className="st-sheet plus-sheet" ref={sheetRef}>
      <table className="st-table">
        <thead>
          <tr>
            <th className="st-corner" aria-label={t('署名')}>
              <span className="st-credit">{credit || '妮姬'}</span>
            </th>
            {columns.filter(column => !hidden.includes(column.key)).map(({ key, label }) => (
              <th key={key} className={`st-col-${key}`} aria-sort={sort?.key === key ? (sort.asc ? 'ascending' : 'descending') : undefined}>
                {onSort ? <button type="button" onClick={() => onSort({ key, asc: sort.key === key && !sort.asc })}
                  title={(key === 'gear' ? '按装备阶级合计，' : '') + (sort.key === key && !sort.asc ? '点击升序排列' : '点击降序排列')}>{t(label)}</button> : t(label)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ character, record, stats }, index) => {
            const draggable = Boolean(drag)
            return (
              <tr
                key={character.nameCode}
                className={[
                  'st-row',
                  draggable && drag.index === index ? 'dragging' : '',
                  draggable && drag.overIndex === index && drag.index !== index ? 'drop-target' : '',
                ].filter(Boolean).join(' ')}
                draggable={draggable}
                onDragStart={draggable ? (event) => {
                  drag.onStart(index)
                  event.dataTransfer.effectAllowed = 'move'
                  event.dataTransfer.setData('text/plain', String(index))
                } : undefined}
                onDragOver={draggable ? (event) => {
                  event.preventDefault()
                  event.dataTransfer.dropEffect = 'move'
                  drag.onOver(index)
                } : undefined}
                onDrop={draggable ? (event) => {
                  event.preventDefault()
                  drag.onDrop(index)
                } : undefined}
                onDragEnd={draggable ? () => drag.onEnd() : undefined}
              >
                <td className="st-name" style={{ color: elementColorOf(character.element) || undefined }}>
                  <button type="button" className="st-inspect" disabled={!onInspect} onClick={() => onInspect(character)}>
                    {character.avatar && <img src={assetUrl(character.avatar)} alt="" draggable={false} />}
                    {displayName(character)}
                  </button>
                </td>
                <td className="st-cell st-combat" title="档案中已录入的战斗力">{record.combat?.toLocaleString('zh-CN') ?? '—'}</td>
                <GrowthCells character={character} record={record} hidden={hidden} onInspect={onInspect} />
                {STATS_COLUMNS.map((column) => {
                  const cell = stats.byFunction[column.key]
                  if (!cell) return <td key={column.key} className="st-cell" />
                  return (
                    <td key={column.key} className={`st-cell ${cellToneOf(cell.level)}`}>
                      {`${cell.value.toFixed(2)}%`}
                    </td>
                  )
                })}
                <td className="st-tier">{Object.keys(stats.byFunction).length ? stats.tierScore.toFixed(1) : '—'}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export default function StatsPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const { characters: records, synchroLevel, research } = useProfileData()
  const [hidden, setHidden] = useState(loadHiddenColumns)
  const [inspected, setInspected] = useState(null)
  // 名单存到会话里：BOT 分享页的「表格设置」要读同一份顺序，不能只活在组件状态里
  const [selectedCodes, setSelectedCodes] = useState(() => loadStatsSelection())
  // 署名：全局一份（本机浏览器），与存档、会话无关
  const [credit, setCredit] = useState(() => loadStatsCredit())
  const [editOpen, setEditOpen] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [tableCodeOpen, setTableCodeOpen] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [message, setMessage] = useState('')
  const [dragIndex, setDragIndex] = useState(-1)
  const [overIndex, setOverIndex] = useState(-1)
  const sheetRef = useRef(null)
  const dragIndexRef = useRef(-1)

  useEffect(() => {
    saveStatsSelection(selectedCodes)
  }, [selectedCodes])

  useEffect(() => {
    saveStatsCredit(credit)
  }, [credit])

  // 待选：四件装备都已录入的档案；选中顺序即表格行顺序
  const candidates = useMemo(
    () => CHARACTERS
      .map((character) => ({ character, record: records[character.nameCode] }))
      .filter(({ record }) => isFullyRecorded(record)),
    [CHARACTERS, records],
  )
  const candidateCharacters = useMemo(() => candidates.map(({ character }) => character), [candidates])

  const selectedEntries = useMemo(
    () => selectedCodes
      .map((code) => ({
        character: findCharacter(code),
        record: records[code],
      }))
      .filter((row) => row.character && CHARACTERS.includes(row.character)),
    [selectedCodes, CHARACTERS, records],
  )
  const [all, setAll] = useState(false)
  const [filter, setFilter] = useState('')
  const [sort, setSort] = useState({ key: '', asc: false })
  const rows = useMemo(() => {
    const entries = all
      ? CHARACTERS.filter(c => records[c.nameCode]).map(character => ({ character, record: records[character.nameCode] }))
      : selectedEntries.filter(({ record }) => isFullyRecorded(record))
    const visible = entries.filter(({ record }) => {
      if (filter === 'stars') return record.limitBreak?.grade >= 3
      if (filter === 'fav') return Boolean(record.favoriteItem?.rarity)
      if (filter === 'skills') return skills(record).every(level => level === 10)
      return true
    }).map(row => ({ ...row, stats: buildCharacterStats(row.record) }))
    if (sort.key) visible.sort((a, b) => (score(a, sort.key) - score(b, sort.key)) * (sort.asc ? 1 : -1))
    return visible
  }, [all, filter, sort, selectedEntries, records])
  const suspended = useMemo(() => selectedEntries.filter(({ record }) => !isFullyRecorded(record))
    .map(({ character }) => character), [selectedEntries])

  const toggleCharacter = (code) => {
    setSelectedCodes((prev) => (prev.includes(code) ? prev.filter((item) => item !== code) : [...prev, code]))
  }

  // 从「BOT 分享」的表格设置跳进来才显示返回；从顶部 Tab 直接进入则没有上级
  const fromBotShare = location.state?.from === 'bot-share'
  const goBack = () => {
    if (location.key !== 'default') navigate(-1)
    else navigate('/bot-share')
  }

  const sortByElement = () => {
    if (all) {
      setSort({ key: 'element', asc: true })
      return
    }
    setSort({ key: '', asc: false })
    setSelectedCodes(sortCodesByElement)
  }
  const sortByTier = () => {
    setSort({ key: '', asc: false })
    const ranked = [...rows].sort((a, b) => b.stats.tierScore - a.stats.tierScore)
    const visible = new Set(rows.map(row => row.character.nameCode))
    // 仅重排参与统计的角色，未录齐的角色保留原位置。
    let index = 0
    setSelectedCodes(selectedCodes.map(code => visible.has(code) ? ranked[index++].character.nameCode : code))
  }

  // 表格配置码（NKP2 类型 1）：只带角色号与行序，练度数据由 BOT 从对方自己的存档里取
  const shareableCodes = rows.filter(({ character, record }) => !character.isCustom && isFullyRecorded(record)).map(({ character }) => character.nameCode)
  const { tableCode, tableCodeError } = useMemo(() => {
    if (shareableCodes.length === 0) return { tableCode: '', tableCodeError: rows.length ? t('自定义妮姬仅本机使用，不参与分享') : '' }
    try {
      return { tableCode: encodeTableShareCode({ nameCodes: shareableCodes }), tableCodeError: '' }
    } catch (error) {
      return { tableCode: '', tableCodeError: String(error?.message || error) }
    }
  }, [rows])

  // 拖拽排序（HTML5 DnD）：从 dragIndexRef 拖到目标行位置
  const drag = {
    index: dragIndex,
    overIndex,
    onStart: (index) => {
      dragIndexRef.current = index
      setDragIndex(index)
    },
    onOver: (index) => setOverIndex(index),
    onDrop: (index) => {
      const from = dragIndexRef.current
      setDragIndex(-1)
      setOverIndex(-1)
      dragIndexRef.current = -1
      if (from < 0 || from === index) return
      setSelectedCodes((prev) => {
        const next = [...prev]
        const source = next.indexOf(rows[from]?.character.nameCode)
        const target = next.indexOf(rows[index]?.character.nameCode)
        if (source < 0 || target < 0) return prev
        const [item] = next.splice(source, 1)
        next.splice(target, 0, item)
        return next
      })
    },
    onEnd: () => {
      setDragIndex(-1)
      setOverIndex(-1)
      dragIndexRef.current = -1
    },
  }

  const handleExport = async () => {
    const node = sheetRef.current
    if (!node || rows.length === 0) return
    setExporting(true)
    setMessage('')
    try {
      if (document.fonts?.ready) await document.fonts.ready
      await Promise.all(Array.from(node.querySelectorAll('img'), img => img.decode()))
      const blob = await toBlob(node, {
        pixelRatio: Math.min(3, 15000 / node.scrollHeight, Math.sqrt(32000000 / (node.scrollHeight * node.scrollWidth))),
        backgroundColor: '#ffffff',
        style: { margin: '0' },
      })
      if (!blob) throw new Error(t('导出失败：未生成图片数据'))
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `nikke-${t('词条统计')}-${stamp()}.png`
      link.click()
      URL.revokeObjectURL(url)
    } catch (error) {
      setMessage(String(error?.message || error))
    } finally {
      setExporting(false)
    }
  }

  return (
    <main className="page">
      {fromBotShare ? (
        <button type="button" className="back" onClick={goBack}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M12.5 8h-9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            <path d="M7 4 3 8l4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {t('返回')}
        </button>
      ) : null}

      <div className="page-head">
        <div>
          <h1>养成与词条统计</h1>
          <div className="desc">{t('点击头像或装备查看详情，点击表头排序，拖动行调整自选顺序')}</div>
        </div>
        <button type="button" className="btn stats-edit-btn" onClick={() => { setAll(false); setEditOpen(true) }}>
          {t('编辑表格角色')}
        </button>
        <div className="head-actions">
          <button type="button" className="btn" onClick={sortByElement} disabled={rows.length < 2}>{t('按属性排列')}</button>
          <button type="button" className="btn" onClick={all ? () => setSort({ key: 'tier', asc: false }) : sortByTier} disabled={rows.length < 2}>{t('按总阶数降序')}</button>
          <button type="button" className="btn" onClick={() => setPreviewOpen(true)} disabled={rows.length === 0}>{t('放大预览')}</button>
          <button type="button" className="btn" onClick={() => setTableCodeOpen(true)} disabled={!shareableCodes.length} title="仅导出装备完整的内置角色">{t('导出表格码')}</button>
          <button type="button" className="btn btn-primary" onClick={handleExport} disabled={exporting || rows.length === 0}>
            {exporting ? t('导出中…') : t('导出图片')}
          </button>
        </div>
      </div>

      <section className="stats-main">
        <div className="stats-filters">
          <button type="button" className="btn" onClick={() => setAll(!all)}>{all ? '切回自选表格' : '查看全部已录入'}</button>
          <select className="inp" aria-label="排序方式" value={sort.key} onChange={event => setSort({ key: event.target.value, asc: false })}>
            <option value="">原始顺序</option>
            {sort.key === 'element' && <option value="element">按属性排列</option>}
            {columns.filter(column => !hidden.includes(column.key)).map(({ key, label }) => <option key={key} value={key}>{key === 'skills' ? '技能总等级' : key === 'gear' ? '装备阶级合计' : label}{key === sort.key && sort.asc ? '升序' : '降序'}</option>)}
          </select>
          <select className="inp" aria-label="养成筛选" value={filter} onChange={event => setFilter(event.target.value)}>
            <option value="">全部练度</option><option value="stars">三星及以上</option>
            <option value="fav">已装备收藏品</option><option value="skills">三技能满级</option>
          </select>
          <StatsDisplay hidden={hidden} onError={setMessage} onChange={next => {
            setHidden(next)
            if (next.includes(sort.key)) setSort({ key: '', asc: false })
          }} />
          {all && <span>按已有词条汇总，装备未录齐的角色不参与表格码导出。</span>}
        </div>
        <div className="stats-head">
          <div className="stats-overview">
            <div>装备完整<strong>{candidates.length}</strong></div>
            <div>已选角色<strong>{selectedEntries.length}</strong></div>
            <div>本次统计<strong>{rows.length}</strong></div>
            <div>已选待补齐<strong>{suspended.length}</strong></div>
            <div>本次总阶数<strong>{rows.reduce((total, row) => total + row.stats.tierScore, 0)}</strong></div>
          </div>
          {!all && selectedCodes.length > 0 ? (
            <button type="button" className="btn btn-sm" onClick={() => setSelectedCodes([])}>{t('清空')}</button>
          ) : null}
        </div>

        {!all && suspended.length > 0 ? (
          <div className="stats-paused" role="status">
            <p>{t('以下角色装备未录齐，已保留选择和顺序，暂不参与统计及导出；补齐后自动恢复。')}</p>
            <ul>{suspended.map((character) => (
              <li key={character.nameCode}>
                <span>{displayName(character)}</span>
                <Link to={`/data?code=${character.nameCode}`}>{t('补齐装备')}</Link>
                <button type="button" className="btn btn-sm" onClick={() => toggleCharacter(character.nameCode)}>{t('移出名单')}</button>
              </li>
            ))}</ul>
          </div>
        ) : null}

        {rows.length > 0 ? (
          <div className="st-scroll">
            <StatsSheet rows={rows} hidden={hidden} onInspect={setInspected} sheetRef={sheetRef}
              drag={all || sort.key ? null : drag} credit={credit} sort={sort} onSort={setSort} />
          </div>
        ) : filter || all ? (
          <div className="empty">{filter ? '当前筛选条件下没有角色' : '尚无录入记录'}</div>
        ) : (
          <div className="empty">
            <div className="t">{suspended.length ? t('已选角色暂不符合统计条件') : t('暂无角色')}</div>
            <div>{candidateCharacters.length ? t('可点击上方「编辑表格角色」进行编辑') : t('当前没有四件装备完整的角色')}</div>
            {!candidateCharacters.length && <IncompleteEquipmentNotice records={records} />}
          </div>
        )}

        {message ? <p className="dlg-error">{message}</p> : null}
      </section>

      <CardPreviewDialog open={previewOpen} onClose={() => setPreviewOpen(false)} autoSize>
        <StatsSheet rows={rows} hidden={hidden} credit={credit} />
      </CardPreviewDialog>

      {inspected && <CardPreviewDialog open onClose={() => setInspected(null)}>
        <CharacterCard character={inspected} profile={records[inspected.nameCode]} research={research}
          synchroLevel={records[inspected.nameCode]?.unsyncedLevel ?? synchroLevel} artwork={inspected.artworks?.[0]} />
      </CardPreviewDialog>}

      {editOpen ? (
        <EditTableDialog
          records={records}
          characters={candidateCharacters}
          suspendedCharacters={suspended}
          selectedCodes={selectedCodes}
          credit={credit}
          onToggle={toggleCharacter}
          onAdd={(codes) => setSelectedCodes(prev => [...prev, ...codes])}
          onClear={() => setSelectedCodes([])}
          onCreditChange={setCredit}
          onClose={() => setEditOpen(false)}
        />
      ) : null}

      <ShareCodeDialog
        open={tableCodeOpen}
        onClose={() => setTableCodeOpen(false)}
        code={tableCode}
        count={shareableCodes.length}
        unit={t('行')}
        error={tableCodeError}
        title={t('表格配置码')}
        hint={t('发给 BOT：/妮姬导入 <表格码>，之后 /妮姬练度统计 就按这份名单和顺序出表。') + (shareableCodes.length < rows.length ? t('自定义及装备未录齐的角色不包含在分享码内。') : '') + (suspended.length ? t('装备未录齐的已选角色暂不包含在分享码内。') : '')}
      />
    </main>
  )
}
