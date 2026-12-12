import { useEffect, useRef, useState } from 'react'
import { labelFor } from '../lib/roster.js'
import { t } from '../lib/i18n.js'
import { captureScreenFrame } from '../lib/ocr/assets.js'
import { readResearchLevels } from '../lib/ocr/research.js'
import {
  NAME_MAX,
  REMARK_MAX,
  RESEARCH_CORPORATIONS,
  RESEARCH_MAX,
  RESEARCH_MIN,
  SYNCHRO_MAX,
  SYNCHRO_MIN,
  defaultResearch,
} from '../lib/profileStore.js'

// 企业研究按两行排布（行内顺序与规模由这里决定，不跟随筛选栏顺序）
const CORPORATION_ROWS = [
  ['ELYSION', 'MISSILIS'],
  ['TETRA', 'PILGRIM', 'ABNORMAL'],
]

async function screenshotLevels(file) {
  let url
  if (file) {
    const bitmap = await createImageBitmap(file)
    try {
      if (bitmap.width * bitmap.height > 3840 * 2160) throw new Error('请使用不超过 4K 的截图')
      const canvas = document.createElement('canvas')
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      canvas.getContext('2d').drawImage(bitmap, 0, 0)
      url = canvas.toDataURL()
    } finally {
      bitmap.close()
    }
  } else {
    url = (await captureScreenFrame()).dataUrl
  }
  const lines = await window.nikkeDesktop.maanikke.request('researchOcr', { png: url.split(',')[1] })
  return { levels: lines.levels ?? readResearchLevels(lines), image: url }
}

function ResearchPreview({ image }) {
  const viewer = useRef(null)
  return (
    <aside className="research-preview">
      <button type="button" onClick={() => viewer.current.showModal()} aria-label="放大查看研究截图">
        <span>研究截图 <small>点击放大</small></span>
        <img src={image} alt="本次识别的研究等级" />
      </button>
      <dialog ref={viewer} aria-label="研究截图原图" onKeyDown={event => event.stopPropagation()}
        onClick={() => viewer.current.close()}>
        <img src={image} alt="研究截图原图" />
        <button type="button" className="btn">关闭大图</button>
      </dialog>
    </aside>
  )
}

/**
 * 新建 / 编辑存档弹窗（同一组件，标题不同）。
 * 由父组件用 key 控制挂载——打开时即为最新初值，避免编辑中途被重置。
 * mode: 'create' | 'edit'
 */
export default function ProfileDialog({ mode = 'create', initial, onClose, onSubmit, submitError = '' }) {
  const [name, setName] = useState(() => initial?.name ?? '')
  const [level, setLevel] = useState(() => (initial?.synchroLevel == null ? '' : String(initial.synchroLevel)))
  const [research, setResearch] = useState(() => initial?.research ?? defaultResearch())
  const [remark, setRemark] = useState(() => initial?.remark ?? '')
  const [error, setError] = useState('')
  const nameRef = useRef(null)
  const fileRef = useRef(null)
  const [reading, setReading] = useState(false)
  const [recognized, setRecognized] = useState({})
  const [notice, setNotice] = useState('')
  const [preview, setPreview] = useState('')

  const navigating = useRef(false)
  useEffect(() => () => {
    if (navigating.current) window.nikkeDesktop.maanikke.request('cancelResearch')
  }, [])

  const recognize = async (file, auto = false) => {
    if (reading) return
    setReading(true)
    setPreview('')
    navigating.current = auto
    setNotice(auto ? '请确认 Windows 授权，保持游戏未最小化。将从当前页面前往循环室，读取后返回大厅。关闭弹窗可停止。' : '正在本机识别研究等级…')
    try {
      const result = auto ? await window.nikkeDesktop.maanikke.request('adminResearch') : await screenshotLevels(file)
      if (auto) {
        if (result.canceled) {
          setNotice('已取消自动采集')
          return
        }
        if (!result.passed) throw new Error(result.error || '循环室采集未完成')
      }
      const values = result.levels
      const returnStatus = auto ? (result.returnWarning || '已返回大厅。') : ''
      const count = Object.keys(values).length
      if (!count) {
        setNotice('未读出研究等级。请使用显示研究名称和图标的完整循环室截图。')
        return
      }
      setResearch(prev => {
        const next = { ...prev, class: { ...prev.class }, corporation: { ...prev.corporation } }
        for (const [key, value] of Object.entries(values)) {
          if (key === 'common') next.common = value
          else if (RESEARCH_CORPORATIONS.includes(key)) next.corporation[key] = value
          else next.class[key] = value
        }
        return next
      })
      setRecognized(values)
      setPreview(result.image)
      setNotice(`${returnStatus}${result.image ? '' : '截图预览不可用。'}已填入 ${count} 项，其他值未改动。请核对高亮项后再${mode === 'create' ? '创建' : '保存'}。`)
    } catch (err) {
      setNotice(['AbortError', 'NotAllowedError'].includes(err.name) ? '已取消截图' : '识别失败：' + err.message)
    } finally {
      navigating.current = false
      setReading(false)
    }
  }

  useEffect(() => {
    // 名称默认全选，方便直接改写
    const timer = window.setTimeout(() => {
      nameRef.current?.focus()
      nameRef.current?.select()
    }, 0)
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [onClose])

  const setResearchValue = (group, key, value) =>
    setResearch((prev) => ({ ...prev, [group]: { ...prev[group], [key]: value } }))

  /** 单个研究等级：留空视为未填；超范围或非整数视为非法 */
  const readResearch = (raw) => {
    if (raw === '' || raw === null || raw === undefined) return null
    const value = Number(raw)
    return Number.isInteger(value) && value >= RESEARCH_MIN && value <= RESEARCH_MAX ? value : null
  }

  /** 校验并把研究等级整理成完整表；不合法返回 null */
  const collectResearch = () => {
    const table = { class: {}, corporation: {} }
    if (research.common != null && research.common !== '') {
      if (!/^\d+$/.test(research.common)) return null
      table.common = readResearch(research.common)
      if (table.common === null) return null
    }
    for (const key of Object.keys(research.class || {})) {
      const value = readResearch(research.class[key])
      if (value === null) return null
      table.class[key] = value
    }
    for (const key of RESEARCH_CORPORATIONS) {
      const value = readResearch(research.corporation?.[key])
      if (value === null) return null
      table.corporation[key] = value
    }
    return Object.keys(table.class).length === 3 ? table : null
  }

  const submit = () => {
    if (reading) return
    const trimmed = name.trim()
    if (!trimmed) {
      setError(t('请输入存档名称（不能为空白）'))
      nameRef.current?.focus()
      return
    }
    const value = Number(level)
    if (!Number.isInteger(value) || value < SYNCHRO_MIN || value > SYNCHRO_MAX) {
      setError(t('同步器等级需为 {min}–{max} 的整数', { min: SYNCHRO_MIN, max: SYNCHRO_MAX }))
      return
    }
    const researchTable = collectResearch()
    if (!researchTable) {
      setError(t('研究等级需为 {min}–{max} 的整数，通用研究可留空', { min: RESEARCH_MIN, max: RESEARCH_MAX }))
      return
    }
    setError('')
    onSubmit({ name: trimmed, synchroLevel: value, research: researchTable, remark })
  }

  return (
    <div
      className="dlg-mask"
      onPaste={event => {
        const file = event.clipboardData.files[0]
        if (window.nikkeDesktop?.maanikke && file?.type.startsWith('image/')) {
          event.preventDefault()
          recognize(file)
        }
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className={preview ? 'dlg research-compare' : 'dlg'} role="dialog" aria-label={mode === 'create' ? t('新建存档') : t('编辑存档')}>
        <div className="dlg-head">
          <h2>{mode === 'create' ? t('新建存档') : t('编辑存档')}</h2>
          <button type="button" className="dlg-x" onClick={onClose} aria-label={t('关闭')}>×</button>
        </div>

        <div className="dlg-body dlg-body-scroll">
          <div className="dlg-row">
            <span className="dlg-label">{t('名称')}</span>
            <input
              ref={nameRef}
              className="dlg-input"
              value={name}
              maxLength={NAME_MAX}
              placeholder={t('例如：主号')}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') submit()
              }}
            />
          </div>

          <div className="dlg-row">
            <span className="dlg-label">{t('同步器等级')}</span>
            <input
              className="dlg-input dlg-input-sm"
              type="number"
              min={SYNCHRO_MIN}
              max={SYNCHRO_MAX}
              value={level}
              placeholder={t('{min}-{max}，必填', { min: SYNCHRO_MIN, max: SYNCHRO_MAX })}
              onChange={(event) => setLevel(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') submit()
              }}
            />
            <span className="dlg-hint">{t('全体妮姬共用')}</span>
          </div>

          <div className="dlg-block" onDragOver={event => event.preventDefault()} onDrop={event => {
            event.preventDefault()
            const file = event.dataTransfer.files[0]
            if (window.nikkeDesktop?.maanikke && file) recognize(file)
          }}>
            <div className="dlg-block-head research-tools">
              {t('研究所等级')}
              {window.nikkeDesktop?.maanikke && <>
                <input hidden ref={fileRef} type="file" accept="image/*" onChange={event => {
                  const file = event.target.files[0]
                  event.target.value = ''
                  if (file) recognize(file)
                }}/>
                <button type="button" className="btn btn-sm" disabled={reading} onClick={() => fileRef.current.click()}>选择截图</button>
                <button type="button" className="btn btn-sm" disabled={reading} onClick={() => recognize()}>读取当前窗口</button>
                <button type="button" className="btn btn-sm" disabled={reading} onClick={() => recognize(null, true)}>自动采集</button>
              </>}
            </div>
            {window.nikkeDesktop?.maanikke && <p className="research-note" role="status">{notice || '可读取窗口或粘贴、拖入截图。国服自动采集可从前哨基地或循环室接续，其他页面会尝试先回大厅。需确认 UAC，完成后自动返回大厅。'}</p>}
            <div className="research-row">
              {['Attacker', 'Defender', 'Supporter'].map((key) => (
                <label className="research-cell" key={key}>
                  <span>{labelFor('class', key)}</span>
                  <input
                    className="inp"
                    disabled={reading} data-read={key in recognized}
                    type="number"
                    min={RESEARCH_MIN}
                    max={RESEARCH_MAX}
                    value={research.class?.[key] ?? ''}
                    onChange={(event) => setResearchValue('class', key, event.target.value)}
                  />
                </label>
              ))}
            </div>
            {CORPORATION_ROWS.map((row) => (
              <div className="research-row" key={row.join('-')}>
                {row.map((key) => (
                  <label className="research-cell" key={key}>
                    <span>{labelFor('corporation', key)}</span>
                    <input
                      className="inp"
                      disabled={reading} data-read={key in recognized}
                      type="number"
                      min={RESEARCH_MIN}
                      max={RESEARCH_MAX}
                      value={research.corporation?.[key] ?? ''}
                      onChange={(event) => setResearchValue('corporation', key, event.target.value)}
                    />
                  </label>
                ))}
              </div>
            ))}
            <label className="dlg-row">
              <span className="dlg-label">通用研究</span>
              <input className="dlg-input dlg-input-sm" aria-label="通用研究等级" inputMode="numeric"
                disabled={reading} data-read={'common' in recognized}
                value={research.common ?? ''} placeholder="选填"
                onChange={event => setResearch({ ...research, common: event.target.value.trim() })}/>
              <span className="dlg-hint">全体共用，{RESEARCH_MIN}–{RESEARCH_MAX} 级</span>
            </label>
          </div>

          {preview && <ResearchPreview image={preview} />}
          <div className="dlg-row dlg-row-top">
            <span className="dlg-label">{t('备注')}</span>
            <textarea
              className="dlg-input dlg-textarea"
              rows={3}
              maxLength={REMARK_MAX}
              value={remark}
              placeholder={t('选填，最多 {max} 字', { max: REMARK_MAX })}
              onChange={(event) => setRemark(event.target.value)}
            />
          </div>

          {error || submitError ? <p className="dlg-error" role="alert">{error || submitError}</p> : null}
        </div>

        <div className="dlg-foot">
          <button type="button" className="btn" onClick={onClose}>{t('取消')}</button>
          <button type="button" className="btn btn-primary" disabled={reading} onClick={submit}>
            {mode === 'create' ? t('创建') : t('保存')}
          </button>
        </div>
      </div>
    </div>
  )
}
