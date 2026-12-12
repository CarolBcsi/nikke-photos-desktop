import { useEffect, useRef, useState } from 'react'
import { captureScreenFrame, imageDataFromBlob, loadOcrAssets } from '../lib/ocr/assets.js'
import { comparePower, readComparison } from '../lib/liveReroll.js'
import { characterPower } from '../lib/characterPower.js'
import { displayName, findCharacter } from '../lib/roster.js'
import { useProfileData } from '../lib/useProfileData.js'
import '../styles/liveReroll.css'

const bridge = window.nikkeDesktop?.liveReroll
const keyStorage = 'nikke-photos/live-reroll-key'

async function screenshotCrop(file) {
  const image = file ? await imageDataFromBlob(file) : (await captureScreenFrame()).imageData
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
  const [keyError, setKeyError] = useState('')
  const [status, setStatus] = useState({ message: '尚未开始捕获' })
  const [groups, setGroups] = useState(null)
  const pending = useRef(0)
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
    setGroups(null)
    setStatus(state)
    if (!input) return
    try {
      const image = await input
      const result = await readComparison(image, await loadOcrAssets())
      if (token !== pending.current) return
      setGroups(result)
      setStatus({ ...state, message: '已识别洗练结果' })
    } catch (error) {
      if (token !== pending.current) return
      setStatus({ ...state, message: error.name === 'AbortError' ? '已取消截图' : error.message, failed: true })
    }
  }

  useEffect(() => {
    if (!bridge) return
    const unsubscribe = bridge.subscribe(({ png, ...state }) => {
      const image = png && imageDataFromBlob(new Blob([Uint8Array.from(atob(png), c => c.charCodeAt(0))], { type: 'image/png' }))
      void analyze(image, state)
    })
    void bind(key)
    return () => {
      pending.current++
      unsubscribe()
      void bridge.control('dispose')
    }
  }, [])

  useEffect(() => {
    if (status.running && (groups || status.failed)) {
      void bridge.control('display', { revision: status.revision, message: groups ? source : status.message,
        comparison: comparison && { ...comparison, levelNote } })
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
        <label>计算依据　<select value={choice} onChange={event => setChoice(event.target.value)}>
          <option value="">同步器等级估算</option><option value="ratio">仅显示系数</option>
          {Object.keys(profile.characters).filter(code => findCharacter(code)).map(code =>
            <option key={code} value={code}>{displayName(findCharacter(code))}</option>)}
        </select></label>
      </div>
      {keyError && <p role="alert">{keyError}</p>}
      <p>打开国服洗练界面，按快捷键或点击开始捕获。切出游戏时暂停显示，离开妮姬工具时停止。仅识别画面，不操作游戏或写入档案。</p>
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
        <input hidden type="file" accept="image/*" ref={fileInput} onChange={event => {
          if (event.target.files.length) manual(event.target.files[0])
          event.target.value = ''
        }}/>
      </div>
      <p>停止捕获后，可在此拖入或粘贴完整结果图。支持 1920×1080 和 2560×1440，请保留上下两组效果。</p>
    </section>
  </main>
}
