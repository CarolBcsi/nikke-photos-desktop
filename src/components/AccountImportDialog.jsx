// BlaBlaLink 账号数据在本弹窗确认，档案和 Workshop 图鉴交给 ProfileImportFlow。
//
// 入口放在「存档管理」页而不是「数据录入」页：导入会新建存档并切换当前存档，
// 这是存档级操作；而数据录入页的状态是挂载时读一次的、没订阅存档变更，
// 在那里做导入会让页面状态与当前存档错位（改一格就会把旧存档的记录写进新存档）。
import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import BlablaAccountImport from './BlablaAccountImport.jsx'
import ConfirmDialog from './ConfirmDialog.jsx'
import NumField from './NumField.jsx'
import { parseAccountData } from '../lib/accountImport.js'
import { t } from '../lib/i18n.js'
import { IMPORT_KIND, sniffImportFile } from '../lib/importSniff.js'
import {
  NAME_MAX,
  fullyRecordedCodes,
  importAsNewProfile,
  importIntoProfile,
  savePublicRoster,
  listProfiles,
  nextProfileName,
  setCurrentProfile,
} from '../lib/profileStore.js'
import { assetUrl } from '../lib/roster.js'
import '../styles/accountImport.css'

const SCRIPT_FILE = 'nikke-photos-import.user.js'

/** 重名时依次避让：`名字 (2)`、`名字 (3)`… */
const uniqueProfileName = (base, taken) => {
  if (!taken.includes(base)) return base
  const stem = base.slice(0, NAME_MAX - 6)
  let index = 2
  let candidate = `${stem} (${index})`
  while (taken.includes(candidate)) {
    index += 1
    candidate = `${stem} (${index})`
  }
  return candidate
}

/**
 * @param initial          拖放场景下已解析好的账号数据，非空时直接进确认态
 * @param onProfileParsed  读到档案类文件时交出 parseProfile 产物，由调用方打开 ProfileImportFlow
 */
export default function AccountImportDialog({ onClose, initial = null, onProfileParsed }) {
  const fileRef = useRef(null)
  const [dragActive, setDragActive] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(initial)
  const [name, setName] = useState(() => (initial ? initial.parsed.name || nextProfileName() : ''))
  const [synchro, setSynchro] = useState(() => initial?.parsed?.synchroLevel ?? null)
  const [pending, setPending] = useState(null)
  const [done, setDone] = useState(null)

  const directImport = Boolean(window.nikkeDesktop?.blablalink)
  const showAccountPreview = parsed => {
    if (!parsed.ok) throw new Error(parsed.errors.join('；'))
    setError('')
    setResult(parsed)
    setName(parsed.bound?.name || parsed.parsed.name || nextProfileName())
    setSynchro(parsed.parsed.synchroLevel)
  }

  const profiles = listProfiles()
  const trimmedName = name.trim()
  const sameNameProfile = trimmedName ? profiles.find((item) => item.name === trimmedName) : null
  // 「新建」分支下重名要避让，先算出来给用户看，别悄悄改名
  const newName = result ? uniqueProfileName(trimmedName || nextProfileName(), profiles.map((item) => item.name)) : ''

  const readFile = async (file) => {
    if (!file) return
    setError('')
    try {
      const fileImport = await sniffImportFile(file, { allowLegacyProfile: true })
      if (fileImport.kind === IMPORT_KIND.account) showAccountPreview(fileImport.result)
      else onProfileParsed(fileImport.parsed)
    } catch (problem) {
      setResult(null)
      setError(t('读取失败：{message}', { message: problem.message }))
    }
  }

  /** 落库：两个分支都要保证「导入完就是当前存档」 */
  const commit = () => {
    const parsed = { ...result.parsed, name: trimmedName, synchroLevel: synchro }
    try {
      if (result.sourceUrl) {
        const applied = savePublicRoster({ ...parsed, name: result.bound ? trimmedName : newName }, {
          url: result.sourceUrl, area: result.meta.areaId, id: result.bound?.id,
        })
        setDone({ profileName: applied.profile.name, imported: applied.imported, unknown: applied.unknown,
          fully: fullyRecordedCodes(applied.profile.id).length, overwritten: Boolean(result.bound) })
      } else if (pending.mode === 'overwrite') {
        const applied = importIntoProfile(pending.id, parsed)
        // importIntoProfile 只替换角色数据，不会把那个存档切为当前存档
        setCurrentProfile(pending.id)
        setDone({ profileName: pending.name, imported: applied.imported, unknown: applied.unknown, fully: fullyRecordedCodes(pending.id).length, overwritten: true })
      } else {
        const applied = importAsNewProfile(parsed, { name: newName, synchroLevel: synchro })
        setDone({ profileName: applied.profile.name, imported: applied.imported, unknown: applied.unknown, fully: fullyRecordedCodes(applied.profile.id).length, overwritten: false })
      }
      setPending(null)
    } catch (problem) {
      setPending(null)
      setError(String(problem?.message || problem))
    }
  }

  const notices = result?.report?.notices ?? []
  const unmatched = result?.parsed?.unknown ?? []

  return (
    <div
      className="dlg-mask"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="dlg dlg-wide" role="dialog" aria-label={t('导入账号/档案数据')}>
        <div className="dlg-head">
          <h2>{t('导入账号/档案数据')}</h2>
          <button type="button" className="dlg-x" onClick={onClose} aria-label={t('关闭')}>×</button>
        </div>

        <div className="dlg-body dlg-body-scroll">
          {done ? (
            <>
              <p className="dlg-text">
                {done.overwritten ? t('已更新') : t('已创建')}{t('存档「')}<strong>{done.profileName}</strong>{t('」并切换为当前存档，写入 ')}<strong>{done.imported}</strong>{t(' 个角色')}{done.unknown.length ? t('，跳过 {count} 个图鉴未收录的角色', { count: done.unknown.length }) : ''}{t('。')}
              </p>
              {notices.length > 0 ? (
                <>
                  <p className="dlg-text">{t('导入时的处理说明：')}</p>
                  <ul className="acc-notices">
                    {notices.map((item) => <li key={item}>{item}</li>)}
                  </ul>
                </>
              ) : null}
              <p className="import-hint">
                {t('其中 {count} 名角色的四件装备均有词条，计入「已完善」。在「数据录入」可查看所有已写入的角色。', { count: done.fully })}
              </p>
            </>
          ) : result ? (
            <>
              <div className="dlg-row">
                <span className="dlg-label">{t('存档名')}</span>
                <input
                  className="dlg-input"
                  value={name}
                  readOnly={Boolean(result.bound)}
                  maxLength={NAME_MAX}
                  placeholder={t('存档名称')}
                  onChange={(event) => setName(event.target.value)}
                />
              </div>
              <NumField
                label="同步器等级"
                rangeKey="synchro"
                value={synchro}
                onChange={setSynchro}
                hint="存档级：全体妮姬共用"
              />

              <div className="acc-stats">
                <div><span>{t('来源')}</span><b>BlaBlaLink{result.meta.rawDetails ? ` · ${t('角色详情 JSON')}` : result.meta.areaId ? ` · area ${result.meta.areaId}` : ''}</b></div>
                <div><span>{t('导出时间')}</span><b>{result.meta.stamp || t('未知')}</b></div>
                <div><span>{t('将写入角色')}</span><b>{t('{count} 个', { count: result.parsed.count })}</b></div>
                <div><span>{t('图鉴未收录')}</span><b>{t('{count} 个', { count: unmatched.length })}</b></div>
              </div>

              {notices.length > 0 ? (
                <ul className="acc-notices">
                  {notices.map((item) => <li key={item}>{item}</li>)}
                </ul>
              ) : (
                <p className="import-hint">{t('没有需要特别说明的处理，数据都能直接对上。')}</p>
              )}

              <p className="import-hint">
                {result.bound ? '确认后更新绑定存档并保留一份更新前备份。' : result.sourceUrl ? '首次导入会新建独立存档并绑定此区服，以后仅在手动更新时查询。' : t('请选择新建档案，或输入已有档案名称后选择覆盖。确认保存后会切换至导入的档案。')}
              </p>
            </>
          ) : (
            <>
              {directImport && <BlablaAccountImport onReady={(raw, bound) => showAccountPreview({ ...parseAccountData(raw, bound), sourceUrl: raw.sourceUrl, bound })}/>}
              {!directImport && <p className="dlg-text">
                {t('BlaBlaLink 账号数据需要先在浏览器里装一个油猴脚本：脚本在你的浏览器内直接向官方接口取数，数据只留在本机，不会上传到任何服务器。')}
              </p>}
              <div
                className={dragActive ? 'ocr-drop active' : 'ocr-drop'}
                onDragOver={(event) => {
                  event.preventDefault()
                  setDragActive(true)
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(event) => {
                  event.preventDefault()
                  setDragActive(false)
                  readFile([...(event.dataTransfer?.files || [])][0])
                }}
              >
                <p className="ocr-drop-text">
                  {t('拖入或选择 BlaBlaLink 账号 JSON（原始角色详情或油猴导出）、本工具档案或 NIKKE Workshop 图鉴 xlsx')}
                </p>
                <div className="ocr-drop-actions">
                  <button type="button" className="btn btn-sm" onClick={() => fileRef.current?.click()}>{t('选择文件')}</button>
                </div>
              </div>
              <input
                ref={fileRef}
                type="file"
                accept=".json,application/json,.xlsx"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  event.target.value = ''
                  readFile(file)
                }}
              />
              {!directImport && <p className="import-hint">
                {t('还没装脚本？')}
                <a href={assetUrl(SCRIPT_FILE)} target="_blank" rel="noreferrer">{t('下载油猴脚本')}</a>
                {t('（需要浏览器先装 Tampermonkey；脚本装好后在 BlaBlaLink 页面点「导出到 NIKKE Photos」）。')}
              </p>}
            </>
          )}

          {error ? <p className="dlg-error">{error}</p> : null}
        </div>

        <div className="dlg-foot">
          {done ? (
            <>
              <Link className="btn" to="/data" onClick={onClose}>{t('前往数据录入')}</Link>
              <button type="button" className="btn btn-primary" onClick={onClose}>{t('完成')}</button>
            </>
          ) : result ? (
            <>
              <button type="button" className="btn" onClick={() => { setResult(null); setError('') }}>{directImport ? '重新读取或选择文件' : t('重新选择文件')}</button>
              {sameNameProfile && !result.sourceUrl ? (
                <button
                  type="button"
                  className="btn"
                  onClick={() => setPending({ mode: 'overwrite', id: sameNameProfile.id, name: sameNameProfile.name })}
                >
                  {t('覆盖「{name}」存档', { name: sameNameProfile.name })}
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn-primary"
                disabled={!trimmedName}
                title={trimmedName ? '' : t('存档名不能为空')}
                onClick={() => setPending({ mode: result.bound ? 'update' : 'new' })}
              >
                {result.bound ? '更新绑定存档' : t('新建存档')}
              </button>
            </>
          ) : (
            <button type="button" className="btn" onClick={onClose}>{t('取消')}</button>
          )}
        </div>
      </div>

      {pending ? (
        <ConfirmDialog
          title={result.bound ? '更新绑定存档？' : pending.mode === 'overwrite' ? '覆盖这个存档？' : '新建存档并导入？'}
          danger={pending.mode === 'overwrite'}
          confirmText={result.bound ? '确认更新' : pending.mode === 'overwrite' ? '覆盖' : '新建并导入'}
          message={result.bound ? (
            <p className="dlg-text">将用区服 {result.meta.areaId} 的公开数据替换「{result.bound.name}」中 {result.parsed.count} 名角色的记录，含手动录入的内容。保留自定义角色和模板，更新前自动备份一次。</p>
          ) : pending.mode === 'overwrite' ? (
            <p className="dlg-text">
              {t('将用导入的数据替换存档「')}<strong>{pending.name}</strong>{t('」的角色数据：该存档里')}<b>{t('其他角色的记录会被清掉')}</b>{t('，只保留这次导入的 {count} 个角色；存档名与备注不变。此操作无法撤销。', { count: result?.parsed.count })}
            </p>
          ) : (
            <p className="dlg-text">
              {t('将新建存档「')}<strong>{newName}</strong>{t('」（同步器等级 {level}）并切换为当前存档，写入 {count} 个角色。原有存档不受影响。', { level: synchro, count: result?.parsed.count })}
              {newName !== trimmedName ? t('（该名称已被占用，已自动加上序号）') : ''}
            </p>
          )}
          onConfirm={commit}
          onClose={() => setPending(null)}
        />
      ) : null}
    </div>
  )
}
