const names = {
  通用: 'common', 共同: 'common', 共用: 'common', 共通: 'common', 火力型: 'Attacker', 防御型: 'Defender', 辅助型: 'Supporter',
  极乐净土: 'ELYSION', 米西利斯: 'MISSILIS', 泰特拉: 'TETRA', 朝圣者: 'PILGRIM', 反常: 'ABNORMAL',
}
const labelPattern = new RegExp(`^(${Object.keys(names).join('|')})(研究)?(.*)$`)
const levelPattern = /^(?:lv[.:]?|等级:?)(\d{1,3})$/i

// OCR 可能将名称和 Lv 拆成两行。只接受互相唯一的邻近配对，避免把相邻卡片的等级补进空位。
export function readResearchLevels(lines) {
  const labels = [], levels = []
  for (const { text, box: [x, y, w, h] } of lines) {
    const line = text.normalize('NFKC').replace(/\s/g, '')
    const match = line.match(labelPattern)
    const rect = { x, y, w, h }
    if (match) {
      const [, name, research, rest] = match
      const inline = rest.match(levelPattern)
      if (rest && !inline) continue
      labels.push({ ...rect, key: names[name], research, value: inline ? Number(inline[1]) : null })
    } else {
      const level = line.match(levelPattern)
      if (level) levels.push({ ...rect, value: Number(level[1]) })
    }
  }
  if (!labels.some(label => label.research)) return {}
  const nearby = (a, b) => {
    const dx = Math.max(a.x - b.x - b.w, b.x - a.x - a.w, 0)
    const dy = Math.abs(a.y + a.h / 2 - b.y - b.h / 2)
    return (dy < a.h && dx < 4 * a.h) || (dx === 0 && dy < 3 * a.h)
  }
  const result = {}
  for (const label of labels) {
    if (labels.filter(other => other.key === label.key).length !== 1) continue
    if (label.value !== null) {
      result[label.key] = label.value
      continue
    }
    const matches = levels.filter(level => nearby(label, level))
    if (matches.length === 1 && labels.filter(other => nearby(other, matches[0])).length === 1) {
      result[label.key] = matches[0].value
    }
  }
  return result
}
