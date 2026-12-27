import { characterPower } from './characterPower.js'
import { isInRange } from './fieldRanges.js'

export const MAX_LEVEL = 1000

export function squadBaseline(units, research, start) {
  const base = units.map(({ character, record, actual, fixed = start }) => {
    if (!character) return { issues: ['角色不可用，请移出阵容'] }
    const result = characterPower(character, record, research, fixed)
    if (actual != null && !isInRange('combat', actual)) result.issues.push('请修正或恢复当前战力')
    return result
  })
  const issues = base.map(result => result.issues)
  if (!units.length || issues.some(list => list.length) || start > MAX_LEVEL) return { issues }
  return { issues, base, values: units.map((unit, i) => unit.actual ?? base[i].power) }
}

export function projectSquad(units, research, start) {
  const { issues, base, values: initial } = squadBaseline(units, research, start)
  if (!base) return { issues, rows: [] }

  // 每名角色只校准一次。未同步的成员保持当前战力，不能套用同步器的等级增量。
  const rows = []
  for (let level = start; level <= MAX_LEVEL; level++) {
    const values = units.map(({ character, record, fixed }, i) => {
      const current = initial[i]
      if (fixed != null || level === start) return current
      return current + characterPower(character, record, research, level).power - base[i].power
    })
    rows.push({ level, values, total: values.reduce((sum, value) => sum + value, 0) })
  }
  return { issues, rows }
}

export function levelSelection(start, end, step, extra) {
  const inRange = value => /^\d+$/.test(value) && Number(value) >= start && Number(value) <= MAX_LEVEL
  const manual = extra.split(/[\s,，、;；]+/).filter(Boolean)
  const specified = manual.length > 0
  if (!inRange(end)) return { specified, error: '目标等级须为 ' + start + '～1000 的整数' }
  if (!manual.every(inRange)) return { specified, error: '指定等级须为 ' + start + '～1000 的整数，多个等级用逗号或空格分隔' }
  const levels = new Set([start, Number(end), ...manual.map(Number)])
  if (!specified) {
    if (!/^\d+$/.test(step) || Number(step) < 1 || Number(step) > MAX_LEVEL) return { error: '等级间隔须为 1～1000 的整数' }
    for (let level = start + Number(step); level < Number(end); level += Number(step)) levels.add(level)
  }
  return { specified, levels: [...levels].sort((a, b) => a - b) }
}

export function pressureGoal(target, percent) {
  if (!target || !/^\d{1,3}(\.\d{1,2})?$/.test(percent) || Number(percent) > 100) return null
  // 战力是整数。以万分位向上取整，避免按显示出来的两位小数提前判定达标。
  const basisPoints = Math.round(Number(percent) * 100)
  return Math.ceil(target * (10000 - basisPoints) / 10000)
}

export function firstReached(rows, required) {
  return rows.find(row => row.total >= required)
}
