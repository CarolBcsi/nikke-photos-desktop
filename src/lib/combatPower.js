import campaign from '../data/stages-power.json' with { type: 'json' }
import floors from '../data/tower-general-power.json' with { type: 'json' }
import progress from '../../tools/core-dust/public/json/chapters.json' with { type: 'json' }

// zbxzbx98/zbxzbx98.github.io @ cc630c6 (tables) and NikkeCalc.vue pressureFactorD (MIT, tools/core-dust/LICENSE).
export const hardChapters = campaign.map((group, chapter) => group.map(s => ({
  ...s, chapter, code: s.name.split(' ')[0], boss: s.name.endsWith(' BOSS'),
})))
export const hardByCode = new Map(hardChapters.flat().map(s => [s.code, s]))
export const tower = floors
const sections = progress.Chapters.flatMap(group => group.Sections)

// Follow core-dust order, since the power table lists the 24-15 branches in a different order.
export function nextHardStage(id) {
  if (!id) return { note: '可在红球计算器设置困难进度，自动跟随下一关。' }
  const i = sections.findIndex(s => s.id === String(id))
  if (i < 0) return { note: '无法匹配红球进度，请手动选关。' }
  const current = sections[i].Section.split(' ')[0]
  if (!sections[i + 1]) return { note: '红球进度已达末关 ' + current + '。' }
  const next = sections[i + 1].Section.split(' ')[0]
  const stage = hardByCode.get(next)
  if (!stage) return { note: '红球下一关 ' + next + ' 的支线编号与战力表不同，请手动选关。' }
  return { stage, note: '红球进度 ' + current + ' · 下一关 ' + next }
}

export function parsePower(value) {
  const text = String(value).trim()
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(text)) return null
  const n = Number(text.replaceAll(',', ''))
  return Number.isSafeInteger(n) && n > 0 ? n : null
}

export function summarizePower(total, target) {
  if (!total || !target) return null
  const gap = target - total
  const pressure = Math.max(0, gap / target)
  let remaining
  if (gap <= 0) remaining = 1
  else if (pressure <= 0.0991) remaining = 21 * pressure ** 2 - 5.11 * pressure + 0.9505
  else if (pressure <= 0.1571) remaining = 0.7866 - 1.379 * pressure
  else if (pressure <= 0.4981) remaining = 0.7271 - pressure
  else remaining = 0.1
  return { gap, pressure, remaining }
}
