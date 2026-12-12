import { recognizeRegions } from './ocr/equipment/engine.js'
import { affixBonus, meanSsrBase, powerBase } from './characterPower.js'

export async function readComparison(image, assets) {
  if (![480, 640].includes(image.width) || image.height !== image.width) throw Error('对比区域尺寸不正确')
  const scale = image.width / 480
  const px = value => Math.round(value * scale)
  const heading = (y, channel) => {
    let count = 0
    for (let row = px(y); row < px(y + 22); row++) {
      for (let x = px(188); x < px(300); x++) {
        const i = (row * image.width + x) * 4
        if (image.data[i + channel] > 170 && image.data[i + 2 - channel] < 95) count++
      }
    }
    return count > 120 * scale * scale
  }
  if (!heading(16, 0) || !heading(214, 2)) throw Error('未找到「目前效果」和「变更效果」，请使用完整的洗练结果截图')
  const regions = [66, 102, 138, 263, 299, 335].map((y, i) => {
    const box = (x0, x1) => ({ x0: px(x0), x1: px(x1), y0: px(y - 11), y1: px(y + 11) })
    return { position: i % 3 + 1, panelWidth: px(500), full: box(30, 459), label: box(40, 264), value: box(265, 400), lock: box(430, 464) }
  })
  const { rows } = await recognizeRegions(image, regions, assets)
  return [rows.slice(0, 3), rows.slice(3)].map(group => {
    const filled = group.filter(row => !row.empty)
    if (group.some(row => row.needsConfirm) || !filled.length || new Set(filled.map(row => row.functionType)).size !== filled.length) {
      throw Error('词条未能完整确认，暂不显示战力')
    }
    // Unrevealed rows can be blank during the animation.
    for (const row of group.filter(row => row.empty)) {
      const y = regions[rows.indexOf(row)].label.y0
      let ink = 0
      for (let j = y; j < y + px(22); j++) {
        for (let x = px(190); x < px(290); x++) if (image.data[(j * image.width + x) * 4] < 160) ink++
      }
      if (ink < 45 * scale * scale || ink > 1400 * scale * scale) throw Error('等待词条显示完整')
    }
    return { rows: group, bonus: affixBonus(filled.map(row => ({ functionType: row.functionType, level: row.tier }))) }
  })
}

export function comparePower(groups, level, stats) {
  const base = stats ? powerBase(stats) : meanSsrBase(level)
  const [oldBonus, newBonus] = groups.map(group => group.bonus)
  const amount = bonus => base ? Math.round(base * bonus / 1000000) : bonus / 10000
  const delta = amount(newBonus - oldBonus)
  const format = n => base ? '≈ ' + n.toLocaleString('zh-CN') : n.toFixed(4)
  const unit = base ? '战力' : '系数'
  const direction = Math.sign(delta)
  return {
    before: '目前' + unit + '  ' + format(amount(oldBonus)),
    after: '变更' + unit + '  ' + format(amount(newBonus)),
    change: direction ? (direction > 0 ? '▲ 提升' : '▼ 降低') + unit + ' ' + format(Math.abs(delta)) : '— ' + unit + '持平',
    direction,
  }
}
