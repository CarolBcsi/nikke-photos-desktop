import { characterPower } from './characterPower.js'
import { MAX_LEVEL, squadBaseline } from './powerProjection.js'
import { FIELD_RANGES } from './fieldRanges.js'
import { SLOT_LABELS, FUNCTION_LABELS } from './cardModel.js'
import { AFFIX_TIER_VALUES } from '../data/affixTiers.js'
import { equipmentAt, supportsCompany } from './equipmentRules.js'
import { labelFor } from './roster.js'
import { findCube } from './cubes.js'

export const growthCategories = {
  synchro: '同步器', skill: '技能', break: '突破与核心', affection: '好感度',
  gear: '装备强化', match: '企业匹配', affix: '词条档位', favorite: '收藏品', cube: '魔方', research: '研究所',
}

const skills = { skill1: '技能 1', skill2: '技能 2', burst: '爆裂技能' }

export function rankPowerGrowth(units, research, start) {
  const { base, values, issues } = squadBaseline(units, research, start)
  if (!base) return { issues, rows: [] }
  const total = values.reduce((sum, n) => sum + n, 0)
  const projects = new Map()
  const warnings = new Set()
  for (const [i, { id, record, character, fixed }] of units.entries()) {
    const level = fixed ?? start
    // 一次只改一项。相同研究、魔方和同步器按项目合并，逐人取整后再合计。
    function add(key, category, label, from, to, next = record, lab = research, lv = level) {
      const after = characterPower(character, next, lab, lv).power
      const gain = after - base[i].power
      if (!projects.has(key)) projects.set(key, { key, category, label, from, to, gain: 0, changes: [] })
      const row = projects.get(key)
      row.gain += gain
      row.changes.push({ id, before: values[i], gain })
    }
    if (fixed == null && start < MAX_LEVEL) add('synchro', 'synchro', '同步器', start, start + 1, record, research, start + 1)
    if (research.common < FIELD_RANGES.research.max) {
      const common = research.common + 1
      add('common', 'research', '通用研究', research.common, common, record, { ...research, common })
    }
    for (const type of ['class', 'corporation']) {
      const group = character[type]
      const n = research[type][group]
      if (n < FIELD_RANGES.research.max) add(type + ':' + group, 'research', labelFor(type, group) + '研究', n, n + 1,
        record, { ...research, [type]: { ...research[type], [group]: n + 1 } })
    }
    const { cube, favoriteItem, limitBreak, affection } = record
    if (cube?.resourceId) {
      const name = findCube(cube.resourceId)?.nameCn || cube.nameCn || '魔方'
      const key = 'cube:' + cube.resourceId
      if (units.some(u => String(u.record.cube?.resourceId) === String(cube.resourceId) && u.record.cube.level !== cube.level)) {
        warnings.add(name + '在队员档案中的等级不一致，已跳过该魔方，请核对。')
      } else if (cube.level < FIELD_RANGES.cubeLevel.max) {
        add(key, 'cube', name, cube.level, cube.level + 1, { ...record, cube: { ...cube, level: cube.level + 1 } })
      }
    }
    function single(key, category, label, from, to, patch) {
      add(id + ':' + key, category, label, from, to, { ...record, ...patch })
    }
    for (const [key, label] of Object.entries(skills)) {
      const n = record.skills[key]
      if (n < FIELD_RANGES.skill.max) single(key, 'skill', label, n, n + 1, { skills: { ...record.skills, [key]: n + 1 } })
    }
    const { grade, core } = limitBreak
    const ssr = character.original_rare === 'SSR'
    const stars = ssr ? FIELD_RANGES.grade.max : character.original_rare === 'SR' ? 2 : 0
    if (grade < stars && !core) {
      single('grade', 'break', '突破', grade + ' 星', (grade + 1) + ' 星', { limitBreak: { grade: grade + 1, core } })
    } else if (ssr && grade === stars && core < FIELD_RANGES.core.max) {
      single('core', 'break', '核心强化', core, core + 1, { limitBreak: { grade, core: core + 1 } })
    }
    const cap = character.corporation === 'PILGRIM' || character.overSpec ? 40 : 30
    if (stars && affection < Math.min(cap, (grade + 1) * 10)) {
      single('affection', 'affection', '好感度', affection, affection + 1, { affection: affection + 1 })
    }
    if (favoriteItem?.rarity === 'R' || favoriteItem?.rarity === 'SR') {
      const { rarity, level: n } = favoriteItem
      if (n < FIELD_RANGES.favoriteLevel.max) {
        single('favorite', 'favorite', rarity + ' 收藏品', n, n + 1, { favoriteItem: { ...favoriteItem, level: n + 1 } })
      } else if (rarity === 'R') {
        single('favorite', 'favorite', '收藏品转移', 'R15', 'SR5', { favoriteItem: { rarity: 'SR', level: 5 } })
      }
    } else if (ssr && !favoriteItem?.rarity) {
      for (const rarity of ['R', 'SR']) single('equip:' + rarity, 'favorite', '装备收藏品', '未装备', rarity + '0',
        { favoriteItem: { rarity, level: 0 } })
    }
    for (const [slot, part] of SLOT_LABELS.entries()) {
      const meta = equipmentAt(record, slot)
      const { tier, level: n, matched } = meta
      if (['T9', 'T10'].includes(tier) && n < FIELD_RANGES.equipmentLevel.max) {
        single('gear:' + slot, 'gear', part + ' ' + tier + ' 强化', '+' + n, '+' + (n + 1),
          { equipmentMeta: record.equipmentMeta.with(slot, { ...meta, level: n + 1 }) })
      }
      if (supportsCompany(tier) && !matched) single('match:' + slot, 'match', part + ' ' + tier + ' 同强化换装', '无加成', '同企',
        { equipmentMeta: record.equipmentMeta.with(slot, { ...meta, matched: true }) })
      if (tier !== 'T10') continue
      const lines = record.equipments[slot]
      for (const [index, line] of lines.entries()) {
        if (!line?.functionType || line.level >= FIELD_RANGES.affixTier.max) continue
        const next = { ...line, level: line.level + 1, value: AFFIX_TIER_VALUES[line.functionType][line.level] }
        single('line:' + slot + ':' + index, 'affix', part + ' · ' + FUNCTION_LABELS[line.functionType],
          line.level + ' 档', next.level + ' 档', { equipments: record.equipments.with(slot, lines.with(index, next)) })
      }
    }
  }
  const rows = [...projects.values()].filter(row => row.gain > 0).sort((a, b) => b.gain - a.gain)
  for (const row of rows) row.total = total + row.gain
  return { total, issues, rows, warnings: [...warnings] }
}
