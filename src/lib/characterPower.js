// 公式依据 RADM90/MechaShifty 的 COMBAT_POWER.md (a1d9c31)，属性表沿用项目固定的 nikke-calc。
import levels from '../../tools/damage-simulator/vendor/data/base_stat_tables/level_stats.json' with { type: 'json' }
import gear from '../../tools/damage-simulator/vendor/data/base_stat_tables/equipment_stats.json' with { type: 'json' }
import bonds from '../../tools/damage-simulator/vendor/data/base_stat_tables/affinity.json' with { type: 'json' }
import dolls from '../../tools/damage-simulator/vendor/data/base_stat_tables/collection.json' with { type: 'json' }
import cubes from '../../tools/damage-simulator/vendor/data/base_stat_tables/cube.json' with { type: 'json' }
import { FUNCTION_LABELS } from '../data/affixTiers.js'
import { equipmentIssue, equipmentAt, supportsCompany } from './equipmentRules.js'
import { isInRange } from './fieldRanges.js'
import { SLOT_LABELS } from './cardModel.js'

const classes = { Attacker: '화력형', Defender: '방어형', Supporter: '지원형' }
const parts = ['머리', '몸통', '팔', '다리']
const perBreak = {
  SSR: { hp: 3000, atk: 20, def: 100 },
  SR: { hp: 2300, atk: 18, def: 90 },
  R: { hp: 2300, atk: 16, def: 80 },
}
// 魔方的两项技能分别在 3、7 级与 5、9、10、11、13、15 级成长。
const cubeWeights = [0, 2, 2, 3, 3, 7, 7, 8, 8, 9, 10, 11, 11, 12, 12, 13]
const keys = ['hp', 'atk', 'def']
const zero = { hp: 0, atk: 0, def: 0 }

export function affixBonus(lines) {
  return lines.reduce((sum, line) => sum + (line.functionType === 'IncElementDmg' ? Math.round(line.level * 828 / 10) : line.level * 69), 0)
}

export function powerBase(stats) {
  return Math.floor((stats.hp + 100 * stats.def) * 7 / 10) + Math.floor(stats.atk * 387 / 20)
}

export function meanSsrBase(level) {
  const curves = Object.keys(levels).filter(key => key.startsWith('SSR_'))
  if (!levels[curves[0]][level]) return null
  return curves.reduce((sum, key) => sum + powerBase(levels[key][level]), 0) / curves.length
}

function readGear(record, role, issues) {
  const stats = { ...zero }
  let bonus = 0
  for (const [i, part] of parts.entries()) {
    const meta = equipmentAt(record, i)
    const lines = record.equipments?.[i] ?? []
    const label = SLOT_LABELS[i]
    if (!meta?.tier) {
      issues.push(label + (meta?.level == null ? '阶级和强化' : '阶级'))
      continue
    }
    const { tier, level, matched } = meta
    if (!Array.isArray(lines) || lines.length > 3) {
      issues.push(label + '词条格式')
      continue
    }
    const installed = lines.filter(line => line?.functionType)
    if (tier === 'none') continue
    if (supportsCompany(tier) && matched == null) issues.push(label + '企业加成')
    if (level == null) {
      issues.push(label + '强化')
      continue
    }
    if (tier === 'T10') {
      if (!installed.length || equipmentIssue(lines) ||
        installed.some(line => !Object.hasOwn(FUNCTION_LABELS, line.functionType) || !isInRange('affixTier', line.level))) {
        issues.push(label + '改造词条')
      } else {
        // 逐条按万分位取整，优越代码使用独立系数，不能先累加档位。
        bonus += affixBonus(installed)
      }
    }
    const base = tier === 'T10' ? gear.기업[role][part][0] : gear.일반[tier][role][part]
    const multiplier = 10 + level + (matched ? 3 : 0)
    for (const key of keys) stats[key] += Math.round(base[key] * multiplier / 10)
  }
  return { stats, bonus }
}

export function characterPower(character, record, research, level) {
  const role = classes[character.class]
  const rarity = character.original_rare
  const curve = character.nameCode === '5042' ? levels._exceptions.하란 : [rarity, role, character.weapon_type].join('_')
  if (!levels[curve] || character.isCustom) return { issues: ['暂无该角色的基础属性表'] }
  if (!record) return { issues: ['尚未录入角色资料'] }
  const issues = []
  const base = levels[curve][level]
  if (!base || !Number.isInteger(level)) issues.push('角色等级需为 1～1000')
  const { common } = research
  const job = research.class[character.class]
  const company = research.corporation[character.corporation]
  if (!isInRange('research', common)) issues.push('通用研究')
  if (!isInRange('research', job)) issues.push('职业研究')
  if (!isInRange('research', company)) issues.push('企业研究')
  const { grade, core } = record.limitBreak ?? {}
  if (!isInRange('grade', grade)) issues.push('突破')
  if (!isInRange('core', core)) issues.push('核心')
  const { skill1, skill2, burst } = record.skills ?? {}
  if (![skill1, skill2, burst].every(v => isInRange('skill', v))) issues.push('技能等级')
  const bond = record.affection === 0 ? zero : bonds[role][record.affection]
  if (!bond || !isInRange('affection', record.affection)) issues.push('好感度')
  const equipment = readGear(record, role, issues)
  const cubeLevel = record.cube?.resourceId ? record.cube.level : 0
  if (record.cube?.resourceId && !isInRange('cubeLevel', cubeLevel)) issues.push('魔方等级')
  if (!record.cube?.resourceId && record.cube?.level != null) issues.push('魔方类型')
  const favorite = record.favoriteItem
  let doll = zero
  let dollWeight = 0
  if (!favorite?.rarity && favorite?.level != null) issues.push('收藏品品质')
  if (favorite?.rarity) {
    // 珍藏品各阶段共享 SR15 的面板与战力系数。
    const stage = favorite.rarity === 'SSR' ? 'SR15' : favorite.rarity + favorite.level
    doll = dolls._stat_table[stage]
    if (!doll || (favorite.rarity !== 'SSR' && !isInRange('favoriteLevel', favorite.level))) issues.push('收藏品等级')
    else dollWeight = favorite.rarity === 'R' ? 633 + doll.skill_lv * 100 : 1066 + doll.skill_lv * 200
  }
  if (issues.length) return { issues }

  const lab = { hp: common * 450 + job * 750, atk: company * 25, def: (job + company) * 5 }
  const cube = cubeLevel ? cubes._stats[cubeLevel] : zero
  const stats = {}
  for (const key of keys) {
    const inner = Math.floor(base[key] * (100 + 2 * grade) / 100) + perBreak[rarity][key] * grade + bond[key] + lab[key]
    stats[key] = Math.round(inner * (100 + 2 * core) / 100) + equipment.stats[key] + cube[key] + doll[key]
  }
  const skills = (130 + skill1 + skill2 + 2 * burst) * 100
  const accessories = Math.round((cubeWeights[cubeLevel] * 9200 + dollWeight * 69) / 100)
  const coefficient = skills + equipment.bonus + accessories
  const power = Math.floor(powerBase(stats) * coefficient / 1000000)
  return { power, stats, coefficient: coefficient / 10000, issues }
}
