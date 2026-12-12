// 数据录入表单：字段与角色卡数据模型一一对应，改动即时反映到卡片预览
import { useEffect, useState } from 'react'
import { CUBES } from '../lib/cubes.js'
import { loadOcrAssets } from '../lib/ocr/assets.js'
import { t, tData } from '../lib/i18n.js'
import NumField, { parseNumber } from './NumField.jsx'
import EquipmentFields from './EquipmentFields.jsx'

// 收藏品品质：SSR（专属珍藏品）只对该角色是珍藏品版本时可选（见 favoriteCharacter）
const BASE_RARITIES = ['R', 'SR']

export default function CharacterForm({ character, value, onChange, synchroLevel, onSynchroLevelChange, commonLevel, classLevel, corporationLevel, classLabel, corporationLabel, onSyncSkills, hasStored, hasSample, favoriteCharacter, onClearStored, onRestoreSample, onValidityChange }) {
  const [invalidFields, setInvalidFields] = useState({})
  const reportValidity = (field, valid) => setInvalidFields(current => {
    if (Boolean(current[field]) === !valid) return current
    return { ...current, [field]: !valid }
  })
  const fieldsValid = !Object.values(invalidFields).some(Boolean)
  useEffect(() => { onValidityChange?.(fieldsValid) }, [fieldsValid, onValidityChange])
  const limit = value.limitBreak || {}
  const skills = value.skills || {}
  const cube = value.cube || {}
  const favorite = value.favoriteItem || {}
  const isFavoriteSsr = favorite.rarity === 'SSR'
  // 三个技能都填齐（1~10）才允许同步给其他角色
  const skillsReady = [skills.skill1, skills.skill2, skills.burst]
    .every((raw) => { const n = Number(raw); return Number.isInteger(n) && n >= 1 && n <= 10 })
  // 收藏品等级：SSR 珍藏品界面按 1~3 显示（内部存储保持 0~2，界面 1 对应原 0）
  const favoriteLevelValue = isFavoriteSsr
    ? (favorite.level === null || favorite.level === undefined || favorite.level === '' ? null : Number(favorite.level) + 1)
    : favorite.level

  // 空闲时预热 OCR 字模（首次打开识别弹窗时不再等待模板加载）
  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadOcrAssets().catch(() => {})
    }, 1500)
    return () => window.clearTimeout(timer)
  }, [])

  const set = (patch) => onChange({ ...value, ...patch })
  const setLimit = (patch) => set({ limitBreak: { ...limit, ...patch } })
  const setSkills = (patch) => set({ skills: { ...skills, ...patch } })
  const setCube = (patch) => set({ cube: { ...cube, ...patch } })
  const setFavorite = (patch) => set({ favoriteItem: { ...favorite, ...patch } })

  return (
    <div className="form">
      <div className="form-toolbar">
        <span className="form-note">{t('改动即时生效并自动保存到本机；留空表示暂无该项数据')}</span>
        <span className="form-toolbar-actions">
          {hasStored ? (
            <button type="button" className="btn btn-sm" onClick={onClearStored}>{t('清空该角色数据')}</button>
          ) : null}
          {hasSample ? (
            <button type="button" className="btn btn-sm" onClick={onRestoreSample}>{t('恢复示例数据')}</button>
          ) : null}
        </span>
      </div>

      <div className="form-grid">
        <section className="form-block">
          <h3>{t('基础')}</h3>
          <NumField
            onValidityChange={valid => reportValidity('等级（同步器）', valid)} label="等级（同步器）"
            value={synchroLevel}
            onChange={(next) => onSynchroLevelChange?.(next)}
            rangeKey="synchro"
            hint="全体妮姬共用，改动即同步"
          />
          <NumField onValidityChange={valid => reportValidity('突破（星）', valid)} label="突破（星）" value={limit.grade} onChange={(v) => setLimit({ grade: v })} rangeKey="grade" />
          <NumField onValidityChange={valid => reportValidity('核心', valid)} label="核心" value={limit.core} onChange={(v) => setLimit({ core: v })} rangeKey="core" />
          <NumField onValidityChange={valid => reportValidity('好感度', valid)} label="好感度" value={value.affection} onChange={(v) => set({ affection: v })} rangeKey="affection" />
          <NumField onValidityChange={valid => reportValidity('战斗力', valid)} label="战斗力" value={value.combat} onChange={(v) => set({ combat: v })} rangeKey="combat" />
        </section>

        <section className="form-block">
          <div className="form-block-head">
            <h3>{t('研究所与技能')}</h3>
            <button
              type="button"
              className="btn btn-sm"
              disabled={!skillsReady || !fieldsValid}
              title={skillsReady ? t('把当前技能等级同步给已完善的角色') : t('先把技能 1 / 技能 2 / 爆裂技能 都填好')}
              onClick={() => onSyncSkills?.({
                skill1: Number(skills.skill1),
                skill2: Number(skills.skill2),
                burst: Number(skills.burst),
              })}
            >
              {t('同步技能等级')}
            </button>
          </div>
          <div className="form-row">
            <span className="form-label">通用研究</span>
            <span className="form-static">{commonLevel ?? '—'}</span>
            <span className="form-hint">选填 · 在存档编辑中修改</span>
          </div>
          <div className="form-row">
            <span className="form-label">{t('职业等级')}</span>
            <span className="form-static">{classLevel ?? '—'}</span>
            <span className="form-hint">{t('{label} · 在存档编辑中修改', { label: classLabel || t('职业') })}</span>
          </div>
          <div className="form-row">
            <span className="form-label">{t('企业等级')}</span>
            <span className="form-static">{corporationLevel ?? '—'}</span>
            <span className="form-hint">{t('{label} · 在存档编辑中修改', { label: corporationLabel || t('企业') })}</span>
          </div>
          <NumField onValidityChange={valid => reportValidity('技能 1', valid)} label="技能 1" value={skills.skill1} onChange={(v) => setSkills({ skill1: v })} rangeKey="skill" />
          <NumField onValidityChange={valid => reportValidity('技能 2', valid)} label="技能 2" value={skills.skill2} onChange={(v) => setSkills({ skill2: v })} rangeKey="skill" />
          <NumField onValidityChange={valid => reportValidity('爆裂技能', valid)} label="爆裂技能" value={skills.burst} onChange={(v) => setSkills({ burst: v })} rangeKey="skill" />
        </section>

        <section className="form-block">
          <h3>{t('魔方与收藏品')}</h3>
          <label className="form-row">
            <span className="form-label">{t('魔方')}</span>
            <select
              className="inp"
              value={cube.resourceId ?? ''}
              onChange={(event) => {
                const resourceId = parseNumber(event.target.value)
                const found = CUBES.find((item) => item.resourceId === resourceId) || null
                setCube({ resourceId, nameCn: found?.nameCn || '', nameEn: found?.nameEn || '' })
              }}
            >
              <option value="">{t('未设置')}</option>
              {CUBES.map((item) => (
                <option key={item.resourceId} value={item.resourceId}>{tData(item.nameCn)}</option>
              ))}
            </select>
          </label>
          <NumField onValidityChange={valid => reportValidity('魔方等级', valid)} label="魔方等级" value={cube.level} onChange={(v) => setCube({ level: v })} rangeKey="cubeLevel" />
          <label className="form-row">
            <span className="form-label">{t('收藏品')}</span>
            <select
              className="inp"
              value={favorite.rarity || ''}
              onChange={(event) => setFavorite({ rarity: event.target.value })}
            >
              <option value="">{t('未设置')}</option>
              {BASE_RARITIES.map((rarity) => (
                <option key={rarity} value={rarity}>{rarity}</option>
              ))}
              {favoriteCharacter ? <option value="SSR">{t('SSR（专属珍藏品）')}</option> : null}
            </select>
          </label>
          <NumField
            onValidityChange={valid => reportValidity('收藏品等级', valid)} label="收藏品等级"
            value={favoriteLevelValue}
            onChange={(v) => setFavorite({ level: isFavoriteSsr ? (v === null ? null : v - 1) : v })}
            rangeKey={isFavoriteSsr ? 'favoriteLevelSsr' : 'favoriteLevel'}
          />
          <p className="form-hint">
            {isFavoriteSsr ? t('将使用该角色专属的珍藏品图标') : t('将按武器类型显示该角色的收藏品玩偶')}
            {hasSample ? t('（示例档案含收藏品数据）') : ''}
          </p>
        </section>

        <section className="form-block form-block-wide">
          <h3>{t('四件装备与词条')}</h3>
          <p className="hint">有词条的装备自动按 T10 计算，强化等级需单独填写。同件装备的词条不能重复，有词条时第一条必填。</p>
          <EquipmentFields character={character} value={value} onPatch={set}/>
        </section>
      </div>
    </div>
  )
}
