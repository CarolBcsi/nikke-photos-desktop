import { useEffect, useRef, useState } from 'react'
import { captureScreenFrame, imageDataFromBlob, loadOcrAssets } from '../lib/ocr/assets.js'
import { comparePower, readComparison, reviewComparison } from '../lib/liveReroll.js'
import { characterPower } from '../lib/characterPower.js'
import { displayName, findCharacter } from '../lib/roster.js'
import { useProfileData } from '../lib/useProfileData.js'
import '../styles/liveReroll.css'

const bridge = window.nikkeDesktop?.liveReroll
const keyStorage = 'nikke-photos/live-reroll-key'
const reviewStorage = 'nikke-photos/live-reroll-review-key'

async function screenshotCrop(file) {
  const image = file ? await imageDataFromBlob(file) : (await captureScreenFrame()).imageData
  if (file && image.width === image.height && [480, 640].includes(image.width)) return image
  if (!((image.width === 1920 && image.height === 1080) || (image.width === 2560 && image.height === 1440))) {
    throw Error('请提供完整的 1920×1080 或 2560×1440 游戏画面')
  }
  const scale = image.width / 1920
  const size = 480 * scale
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const context = canvas.getContext('2d')
  context.putImageData(image, -720 * scale, -360 * scale)
  return context.getImageData(0, 0, size, size)
}

export default function LiveRerollPage({ active }) {
  const profile = useProfileData()
  const [choice, setChoice] = useState('')
  const [key, setKey] = useState(localStorage.getItem(keyStorage) || 'F10')
  const [reviewKey, setReviewKey] = useState(localStorage.getItem(reviewStorage) || 'Ctrl+Shift+F7')
  const [keyError, setKeyError] = useState('')
  const [fileError, setFileError] = useState('')
  const [status, setStatus] = useState({ message: '尚未开始捕获' })
  const [groups, setGroups] = useState(null)
  const pending = useRef(0)
  const progress = useRef([])
  const fileInput = useRef(null)
  const record = profile.characters[choice]
  const character = findCharacter(choice)
  const level = choice === 'ratio' ? null : record?.unsyncedLevel ?? profile.synchroLevel
  const estimate = character && record ? characterPower(character, record, profile.research, level) : null
  const stats = estimate?.stats
  const comparison = groups && comparePower(groups, level, stats)
  const levelType = record?.unsyncedLevel != null ? '角色' : '同步器'
  const source = stats ? displayName(character) + ' · Lv.' + level : level && level <= 1000 ? levelType + ' Lv.' + level + ' · SSR 基础均值' : '仅显示系数'
  const levelNote = source === '仅显示系数' ? '' : `（基于${levelType}等级 ${level} 进行计算）`
  const basis = useRef()
  basis.current = { level, stats, source }

  async function bindReview(next) {
    if (!bridge) return
    if (!await bridge.control('reviewKey',next)) {
      setKeyError(next + ' 已占用，请选择其他键')
      return
    }
    setKeyError('')
    setReviewKey(next)
    localStorage.setItem(reviewStorage,next)
  }

  async function bind(next) {
    if (!bridge) return
    if (!await bridge.control('bind', next)) {
      setKeyError(next + ' 已占用，请选择其他键')
      return
    }
    setKeyError('')
    setKey(next)
    localStorage.setItem(keyStorage, next)
  }

  async function analyze(input, state) {
    const token = ++pending.current
    if (!state.running || state.resetRows) progress.current = []
    setGroups(null)
    setStatus(state)
    if (!input) return
    try {
      const image = await input
      const assets = await loadOcrAssets()
      if (token !== pending.current) return
      const result = await readComparison(image, assets, progress.current)
      if (token !== pending.current) return
      progress.current = []
      setGroups(result)
      setStatus({ ...state, message: '已识别洗练结果' })
    } catch (error) {
      if (token !== pending.current) return
      if (state.running) {
        progress.current = error.progress || []
        await bridge.control('failed', { revision: state.revision, message: error.message, obscured:error.obscured, voting:error.voting,
          review:error.rows && {rows:error.rows,...basis.current} })
      } else {
        setStatus({ ...state, message: error.name === 'AbortError' ? '已取消截图' : error.message })
      }
    }
  }

  useEffect(() => {
    if (!bridge) return
    const unsubscribe = bridge.subscribe(({ png, correction, ...state }) => {
      if (correction) {
        pending.current++
        progress.current = []
        setGroups(reviewComparison(correction).groups)
        setStatus(state)
        return
      }
      const image = png && imageDataFromBlob(new Blob([Uint8Array.from(atob(png), c => c.charCodeAt(0))], { type: 'image/png' }))
      void analyze(image, state)
    })
    void bind(key)
    void bindReview(reviewKey)
    return () => {
      pending.current++
      progress.current = []
      unsubscribe()
      void bridge.control('dispose')
    }
  }, [])

  useEffect(() => {
    if (status.running && groups) {
      void bridge.control('display', { revision: status.revision, message: (status.corrected?'手动核对 · ':'')+source,
        review:{rows:groups.flatMap(group=>group.rows),...basis.current},
        comparison: { ...comparison, levelNote } })
    }
  }, [groups, status, choice, profile])

  useEffect(() => { setChoice('') }, [profile.profileId])

  function manual(file) {
    if (!status.running) void analyze(screenshotCrop(file), { message: '正在分析截图…' })
  }
  useEffect(() => {
    if (!active || status.running) return
    const paste = event => {
      const file = event.clipboardData.files[0]
      if (file?.type.startsWith('image/')) manual(file)
    }
    window.addEventListener('paste', paste)
    return () => window.removeEventListener('paste', paste)
  }, [active, status.running])

  return <main className="live-roll">
    <header><h1>实时洗练助手</h1><span>{profile.name}　·　{source}</span></header>
    <section>
      <div className="lr-row">
        <button className="lr-start" disabled={!bridge} onClick={() => bridge.control('toggle')}>{status.running ? '停止捕获' : '开始捕获'}</button>
        <label>开始 / 停止　<select value={key} onChange={event => bind(event.target.value)}>
          {Array.from({ length: 12 }, (_, i) => <option key={i}>F{i + 1}</option>)}
        </select></label>
        <label>核对词条　<select value={reviewKey} onChange={event=>bindReview(event.target.value)}>
          {Array.from({length:12},(_,i)=>i+1).filter(n=>n!==8).map(n=><option key={n}>Ctrl+Shift+F{n}</option>)}
        </select></label>
        <label>计算依据　<select value={choice} onChange={event => setChoice(event.target.value)}>
          <option value="">同步器等级估算</option><option value="ratio">仅显示系数</option>
          {Object.keys(profile.characters).filter(code => findCharacter(code)).map(code =>
            <option key={code} value={code}>{displayName(findCharacter(code))}</option>)}
        </select></label>
      </div>
      {keyError && <p role="alert">{keyError}</p>}
      {status.running && status.reviewBound===false && <p role="alert">核对快捷键已占用，请换键或点击游戏旁的核对按钮。</p>}
      {status.running && !status.retryBound && <p role="alert">Ctrl+Shift+F8 已被占用，手动重识别不可用。自动重试仍然有效。</p>}
      <p>打开国服洗练界面，按快捷键或点击开始捕获。切出游戏时暂停显示，离开妮姬工具时停止。仅识别画面，不操作游戏或写入档案。</p>
      <p>识别失败后每隔约 300 毫秒重新抓取画面，最多重试 10 次。停留在洗练结果页时，按 <b>Ctrl+Shift+F8</b> 可重新识别。</p>
      <p>点击「查看词条」或按 <b>{reviewKey}</b> 核对洗练前后截图。编辑时暂停重试，补齐后点击「确认并计算」。修正仅用于本轮，离开结算页后清除。</p>
      <p>{estimate?.issues.length ? '角色资料缺少' + estimate.issues.join('、') + '。' : ''}{stats ? '按所选角色档案属性估算，请确认与游戏角色一致。' : source === '仅显示系数' ? '系数差表示词条对战力公式的影响，不等同于总战力增幅。' : '按同级 SSR 基础属性均值估算，未计入养成加成。选择资料完整的角色可提高准确度。'}</p>
      <div role="status" className="lr-status">{status.running ? '● 捕获中' : '○ 未捕获'}　{status.message}</div>
    </section>
    <div className="lr-grid">
      {['目前效果', '变更效果'].map((title, i) => <section key={title}>
        <h2>{title}</h2>
        {[0, 1, 2].map(index => {
          const row = groups?.[i].rows[index]
          return <div className="lr-line" key={index}><span>{row ? row.name || '未获得效果' : '词条 ' + (index + 1)}</span>
            <b>{row?.tier ? row.value.toFixed(2) + '%　' + row.tier + ' 档' : '—'}</b></div>
        })}
        <strong>{comparison ? i ? comparison.after : comparison.before : '等待结果'}</strong>
      </section>)}
      <div className="lr-delta" data-sign={comparison?.direction}>{comparison?.change || '战力对比'}</div>
    </div>
    <section onDragEnter={event => event.stopPropagation()} onDragOver={event => event.preventDefault()}
      onDrop={event => { event.preventDefault(); event.stopPropagation(); if (event.dataTransfer.files.length) manual(event.dataTransfer.files[0]) }}>
      <div className="lr-row"><h2>单张截图分析</h2>
        <button disabled={status.running} onClick={() => manual()}>截取游戏窗口</button>
        <button disabled={status.running} onClick={() => fileInput.current.click()}>选择图片</button>
        {bridge && <button onClick={async () => {
          const found = await bridge.control('showFailure')
          setFileError(found ? '' : '暂无失败截图')
        }}>定位最近失败截图</button>}
        <input hidden type="file" accept="image/*" ref={fileInput} onChange={event => {
          if (event.target.files.length) manual(event.target.files[0])
          event.target.value = ''
        }}/>
      </div>
      {fileError && <p role="status">{fileError}</p>}
      <p>实时捕获仅在本地保留最近一次失败的词条对比区域。停止捕获后，可拖入或粘贴失败截图或完整结果图（1920×1080 或 2560×1440）。</p>
    </section>
  </main>
}
