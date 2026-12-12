// Equipment structure only. Empty equipment is valid; no guessing or data repair.
import { characterNameForCode } from './roster.js'
import { isInRange } from './fieldRanges.js'

export const EQUIPMENT_TIERS = Array.from({ length: 10 }, (_, i) => 'T' + (i + 1))

export const supportsCompany = tier => ['T7', 'T8', 'T9'].includes(tier)

export function equipmentMeta(tier, level, matched) {
  if (tier === 'none') return { tier, level: null }
  const validTier = EQUIPMENT_TIERS.includes(tier) ? tier : null
  const validLevel = isInRange('equipmentLevel', level) ? level : null
  if (!validTier && validLevel === null) return null
  const meta = { tier: validTier, level: validLevel }
  if (supportsCompany(validTier) && typeof matched === 'boolean') meta.matched = matched
  return meta
}

// 旧档案和采集记录可能只有改造词条。词条可以确定阶级，不能推断强化等级。
export function equipmentAt(record, slot) {
  const raw = record?.equipmentMeta?.[slot]
  const lines = record?.equipments?.[slot]
  const overloaded = Array.isArray(lines) && lines.some(line => line?.functionType)
  return equipmentMeta(overloaded ? 'T10' : raw?.tier, raw?.level, raw?.matched)
}

export function equipmentIssue(lines) {
  const rows = Array.from({length:3}, (_,i) => lines?.[i]?.functionType || '')
  if (!rows[0] && rows.slice(1).some(Boolean)) return '第一条词条不能为空；请补齐第一条，或清空本件装备'
  const seen = new Map()
  for (const [i,type] of rows.entries()) {
    if (!type) continue
    if (seen.has(type)) return `第${seen.get(type)+1}条与第${i+1}条词条重复；同件装备的非空词条必须不同`
    seen.set(type,i)
  }
  return ''
}

export function assertEquipmentChanges(before = {}, after = {}) {
  for (const [code,record] of Object.entries(after || {})) {
    for (let slot=0;slot<4;slot++) {
      const lines = record?.equipments?.[slot]
      if (JSON.stringify(lines) === JSON.stringify(before?.[code]?.equipments?.[slot])) continue
      const issue = equipmentIssue(lines)
      if (issue) throw Error(`${characterNameForCode(code)} · ${['头部','躯干','臂部','腿部'][slot]}：${issue}`)
    }
  }
}
