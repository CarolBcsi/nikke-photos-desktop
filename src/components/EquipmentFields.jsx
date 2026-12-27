import { useCnRosterRevision } from '../lib/useCnRosterRevision.js'
import { useEffect, useRef, useState } from 'react'
import { FUNCTION_LABELS, SLOT_LABELS } from '../lib/cardModel.js'
import { AFFIX_TIER_VALUES, affixTierText } from '../data/affixTiers.js'
import { t, tData } from '../lib/i18n.js'
import { isCnCharacter } from '../lib/cnRoster.js'
import { equipmentAt, equipmentIssue, equipmentMeta, EQUIPMENT_TIERS, supportsCompany } from '../lib/equipmentRules.js'
import { FIELD_RANGES } from '../lib/fieldRanges.js'
import EquipmentOcrDialog from './EquipmentOcrDialog.jsx'
import { parseNumber } from './NumField.jsx'

const FUNCTION_OPTIONS = Object.entries(FUNCTION_LABELS)

export default function EquipmentFields({ character, value, displays, onPatch: set }) {
  useCnRosterRevision()
  const equipments = value.equipments || []
  // 图像识别弹窗：记录正在识别的部位（null 表示关闭）
  const [ocrSlot, setOcrSlot] = useState(null)
  const [equipmentNotice, setEquipmentNotice] = useState('')
  useEffect(() => setEquipmentNotice(''), [character?.nameCode])
  const ocrAllowed = isCnCharacter(character)
  // 档位下拉的 ref（选中词条后自动跳过去）
  const tierSelectRefs = useRef(new Map())

  const setEquipment = (slot, meta, patch = {}) => {
    const next = Array.from({ length: 4 }, (_, i) => i === slot ? meta : value.equipmentMeta?.[i] ?? null)
    set({ ...patch, equipmentMeta: next })
  }

  /** 选中词条后把交互推进到档位下拉：优先尝试展开（showPicker），被浏览器拦截时退化为聚焦 */
  const focusTierSelect = (key) => {
    const element = tierSelectRefs.current.get(key)
    if (!element) return
    element.focus()
    try {
      if (typeof element.showPicker === 'function') element.showPicker()
    } catch {
      // 部分环境要求更强的用户手势才能展开，忽略即可（已聚焦，可直接键盘选择）
    }
  }

  const setAffix = (slot, lineIndex, patch) => {
    const current = equipments[slot] || []
    const type = patch?.functionType
    if (type && type !== current[lineIndex]?.functionType && current.some((line,i) => i !== lineIndex && line?.functionType === type)) {
      setEquipmentNotice('同件装备的非空词条不能重复。'); return
    }
    if (patch === null && lineIndex === 0 && current.slice(1).some(line => line?.functionType)) {
      setEquipmentNotice('后两条已有词条，不能单独清空第一条；可使用“清空本件”。'); return
    }
    if (lineIndex > 0 && type && !current[0]?.functionType && !current[lineIndex]?.functionType) {
      setEquipmentNotice('请先录入第一条词条。'); return
    }
    setEquipmentNotice('')
    const next = Array.from({ length: 4 }, (_, index) => {
      const lines = equipments[index]
      return Array.isArray(lines) ? [...lines] : [null, null, null]
    })
    if (patch === null) {
      next[slot][lineIndex] = null
    } else {
      next[slot][lineIndex] = {
        functionType: '',
        level: null,
        value: null,
        ...(next[slot][lineIndex] || {}),
        ...patch,
      }
      if (!next[slot][lineIndex].functionType) next[slot][lineIndex] = null
    }
    set({ equipments: next })
  }

  /** 识别结果写回：整块覆盖该部位 3 行（未获得行 → null 空行） */
  const applyOcr = (lines) => {
    if (ocrSlot === null || !ocrAllowed) return
    const issue = equipmentIssue(lines)
    if (issue) { setEquipmentNotice(issue); return }
    const next = Array.from({ length: 4 }, (_, index) => {
      const current = equipments[index]
      return Array.isArray(current) ? [...current] : [null, null, null]
    })
    next[ocrSlot] = Array.from({ length: 3 }, (_, index) => lines[index] || null)
    set({ equipments: next })
    setOcrSlot(null)
  }

  return <>
    {equipmentNotice && <p className="dlg-error" role="alert">{equipmentNotice}</p>}
    <div className="equip-grid">
      {SLOT_LABELS.map((slotLabel, slot) => {
        const lines = Array.isArray(equipments[slot]) ? equipments[slot] : [null, null, null]
        const meta = equipmentAt(value, slot)
        const hasAffix = lines.some(line => line?.functionType)
        const display = displays?.[slot]
        return (
          <div className="equip-block" key={slotLabel}>
            <div className="equip-head">
              <span className="equip-title">
                {display?.tier && display.icon && <img src={display.icon} alt=""/>}
                <strong>{tData(slotLabel)}</strong>
                  {hasAffix&&<small className="gear-score">{lines.reduce((n,line)=>n+Number(line?.level||0),0)} 阶</small>}
                <button
                  type="button"
                  className="mini-btn"
                  disabled={!ocrAllowed}
                  onClick={() => { if (ocrAllowed) setOcrSlot(slot) }}
                  title={t(ocrAllowed ? '从装备面板截图识别词条' : '该妮姬未加入国服名单，无法使用装备识别')}
                >
                  {t('图像识别')}
                </button>
                <button type="button" className="mini-btn" disabled={!meta} onClick={() => {
                  const next = Array.from({length:4},(_,i) => Array.isArray(equipments[i]) ? [...equipments[i]] : [null,null,null])
                  next[slot] = [null,null,null]; setEquipmentNotice(''); setEquipment(slot, null, { equipments: next })
                }}>清空本件</button>
              </span>
            </div>
            <div className="equip-meta">
              <label>阶级
                <select className="inp inp-sm" aria-label={slotLabel + '装备阶级'} value={meta?.tier ?? ''}
                  disabled={hasAffix} title={hasAffix ? '有词条时自动设为 T10，清空词条后可手选阶级' : undefined}
                  onChange={e => setEquipment(slot, equipmentMeta(e.target.value, meta?.level))}>
                  <option value="">选填</option>
                  <option value="none">未装备</option>
                  {EQUIPMENT_TIERS.map(tier => <option key={tier} value={tier}>{tier}</option>)}
                </select>
              </label>
              <label>强化
                <select className="inp inp-sm" aria-label={slotLabel + '强化等级'} value={meta?.level ?? ''}
                  data-missing={display?.tier && meta.level == null ? true : undefined}
                  disabled={meta?.tier === 'none'} onChange={e => setEquipment(slot, equipmentMeta(meta?.tier, parseNumber(e.target.value), meta?.matched))}>
                  <option value="">{meta?.tier === 'none' ? '—' : display?.tier ? '待填强化' : '选填'}</option>
                  {Array.from({length: FIELD_RANGES.equipmentLevel.max + 1}, (_, i) => <option key={i} value={i}>+{i}</option>)}
                </select>
              </label>
              {supportsCompany(meta?.tier) && <label style={{ gridColumn: '1 / -1' }}>企业加成
                <select className="inp inp-sm" aria-label={slotLabel + '企业加成'} value={meta.matched ?? ''}
                  onChange={e => setEquipment(slot, equipmentMeta(meta.tier, meta.level, e.target.value === '' ? null : e.target.value === 'true'))}>
                  <option value="">选填</option>
                  <option value="true">同企业（+30%）</option>
                  <option value="false">普通或不同企业</option>
                </select>
              </label>}
            </div>
            {[0, 1, 2].map((lineIndex) => {
              const lineValue = lines[lineIndex]
              const tiers = lineValue?.functionType ? AFFIX_TIER_VALUES[lineValue.functionType] : null
              // 数值只可能落在档位上：level 有效且与档位表一致（或缺值）时才回显选中，非法旧值显示为空
              const selectedLevel = lineValue && tiers && Number.isFinite(lineValue.level)
                && lineValue.level >= 1 && lineValue.level <= tiers.length
                && (lineValue.value === null || lineValue.value === undefined
                  || Math.abs(lineValue.value - tiers[lineValue.level - 1]) < 1e-9)
                ? lineValue.level
                : ''
              return (
                <div className="affix-row" data-rank={lineValue?.level>=15?"max":lineValue?.level>=11?"high":""} key={lineIndex}>
                  <select
                    className="inp inp-sm"
                    aria-label={`${slotLabel}第${lineIndex + 1}条词条`}
                    disabled={lineIndex > 0 && !lines[0]?.functionType && !lineValue?.functionType}
                    value={lineValue?.functionType || ''}
                    onChange={(event) => {
                      const functionType = event.target.value
                      if (!functionType) {
                        setAffix(slot, lineIndex, null)
                        return
                      }
                      const level = lineValue?.level ?? null
                      const nextTiers = AFFIX_TIER_VALUES[functionType]
                      setAffix(slot, lineIndex, {
                        functionType,
                        level,
                        value: level && nextTiers ? nextTiers[level - 1] : null,
                      })
                      // 选中词条后自动把交互推进到档位下拉（展开或聚焦）
                      window.setTimeout(() => focusTierSelect(`${slot}-${lineIndex}`), 0)
                    }}
                  >
                    <option value="" disabled={lineIndex === 0 && lines.slice(1).some(line => line?.functionType)}>{t('未获得')}</option>
                    {FUNCTION_OPTIONS.map(([code, label]) => (
                      <option key={code} value={code} disabled={code !== lineValue?.functionType && lines.some((line,i) => i !== lineIndex && line?.functionType === code)}>{tData(label)}</option>
                    ))}
                  </select>
                  <select
                    className="inp inp-sm"
                    ref={(element) => {
                      const key = `${slot}-${lineIndex}`
                      if (element) tierSelectRefs.current.set(key, element)
                      else tierSelectRefs.current.delete(key)
                    }}
                    value={selectedLevel}
                    disabled={!lineValue}
                    onChange={(event) => {
                      const level = event.target.value ? Number(event.target.value) : null
                      const nextTiers = lineValue?.functionType ? AFFIX_TIER_VALUES[lineValue.functionType] : null
                      setAffix(slot, lineIndex, {
                        level,
                        value: level && nextTiers ? nextTiers[level - 1] : null,
                      })
                    }}
                  >
                    <option value="">{lineValue ? t('请选择档位') : '—'}</option>
                    {tiers
                      ? tiers.map((_, index) => (
                        <option key={index} value={index + 1}>{t('第 {tier} 档 · {text}', { tier: index + 1, text: affixTierText(lineValue.functionType, index + 1) })}</option>
                      ))
                      : null}
                  </select>
                  <button
                    type="button"
                    className="mini"
                    title={t('清空该行')}
                    disabled={!lineValue || (lineIndex === 0 && lines.slice(1).some(line => line?.functionType))}
                    onClick={() => setAffix(slot, lineIndex, null)}
                  >
                    ×
                  </button>
                </div>
              )
            })}
            {equipmentIssue(lines) && <p className="dlg-error" role="alert">{equipmentIssue(lines)}；历史记录保持原样，请核对后修改。</p>}
          </div>
        )
      })}
    </div>
    <EquipmentOcrDialog
      character={character}
      open={ocrAllowed && ocrSlot !== null}
      slotLabel={ocrSlot !== null ? tData(SLOT_LABELS[ocrSlot]) : ''}
      onClose={() => setOcrSlot(null)}
      onApply={applyOcr}
    />
  </>
}
