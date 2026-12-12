import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { resolveEquipmentDisplays, SLOT_KEYS } from '../lib/cardModel.js'
import { equipmentAt, equipmentMeta } from '../lib/equipmentRules.js'
import { FIELD_RANGES } from '../lib/fieldRanges.js'
import { loadRecord, saveRecord } from '../lib/profileStore.js'
import { displayName } from '../lib/roster.js'
import CharacterAvatar from './CharacterAvatar.jsx'
import EquipmentFields from './EquipmentFields.jsx'

const maxLevel = FIELD_RANGES.equipmentLevel.max

function EquipmentDialog({ character, record, onClose }) {
  const dialog = useRef(null)
  const navigate = useNavigate()
  const [patch, setPatch] = useState(null)
  const [fillLevel, setFillLevel] = useState(maxLevel)
  const [error, setError] = useState('')
  const value = { ...record, ...patch }
  const code = character.nameCode
  const displays = resolveEquipmentDisplays(character, value)
  const gear = SLOT_KEYS.map((_, slot) => equipmentAt(value, slot))
  const missing = gear.map(item => item?.tier === 'T10' && item.level == null)
  const firstThree = gear.map((item, i) => SLOT_KEYS[i] !== 'legs' && item?.tier === 'T10' && item.level !== maxLevel)

  useEffect(() => {
    const el = dialog.current
    el.showModal()
    return () => el.close()
  }, [])

  function update(fields) {
    setPatch(previous => ({ ...previous, ...fields }))
    setError('')
  }

  function setLevels(slots, level) {
    update({ equipmentMeta: slots.map((fill, i) => fill ? equipmentMeta('T10', level) : value.equipmentMeta?.[i] ?? null) })
  }

  function finish(full) {
    if (patch) {
      try {
        saveRecord(code, { ...loadRecord(code), ...patch })
      } catch (e) {
        setError('未保存：' + e.message)
        return
      }
    }
    onClose()
    if (full) navigate('/data?code=' + encodeURIComponent(code), { state: { from: 'combat-power' } })
  }

  return createPortal(
    <dialog ref={dialog} className="dlg cp-equipment" aria-labelledby="cp-equipment-title"
      onCancel={e => { e.preventDefault(); onClose() }}
      onKeyDown={e => {
        // 识别窗口自行处理 Esc，避免同时丢弃底层装备草稿。
        if (e.key === 'Escape' && dialog.current.querySelector('.dlg-mask')) e.preventDefault()
      }}>
      <div className="dlg-head">
        <CharacterAvatar path={character.avatar}/>
        <div>
          <h2 id="cp-equipment-title">{displayName(character)} · 装备录入</h2>
          <span>有词条自动识别为 T10，保存后更新当前档案。</span>
        </div>
        <button type="button" className="dlg-x" aria-label="关闭装备录入" onClick={onClose}>×</button>
      </div>
      <div className="cp-equipment-body">
        <EquipmentFields character={character} value={value} displays={displays} onPatch={update}/>
      </div>
      {error && <p className="dlg-error" role="alert">{error}</p>}
      <div className="dlg-foot">
        <button type="button" className="link-btn cp-full" onClick={() => finish(true)}>{patch ? '保存并前往完整录入' : '完整录入'} →</button>
        <div className="cp-batch">
          <label>T10 强化
            <select className="inp inp-sm" aria-label="批量强化等级" value={fillLevel} onChange={e => setFillLevel(Number(e.target.value))}>
              {Array.from({ length: maxLevel + 1 }, (_, i) => <option key={i} value={i}>+{i}</option>)}
            </select>
          </label>
          <button type="button" className="btn cp-fill" disabled={!missing.some(Boolean)}
            onClick={() => setLevels(missing, fillLevel)}>补齐空白</button>
          <button type="button" className="btn cp-three" disabled={!firstThree.some(Boolean)}
            title="覆盖头部、身躯、臂部的 T10 强化，腿部不变"
            onClick={() => setLevels(firstThree, maxLevel)}>仅头、甲、手设为 +{maxLevel}</button>
        </div>
        <button type="button" className="btn cp-cancel" onClick={onClose}>取消</button>
        <button type="button" className="btn btn-primary" disabled={!patch} onClick={() => finish(false)}>保存装备</button>
      </div>
    </dialog>, document.body)
}

export default function PowerEquipmentEntry({ character, record }) {
  const [open, setOpen] = useState(false)
  return <>
    <button type="button" className="link-btn cp-edit" aria-haspopup="dialog"
      aria-label={displayName(character) + '去录入装备'} onClick={() => setOpen(true)}>去录入</button>
    {open && <EquipmentDialog character={character} record={record} onClose={() => setOpen(false)}/>}
  </>
}
