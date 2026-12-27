import { recognizeRegions } from './ocr/equipment/engine.js'
import { ADJUDICATE_TUNING } from './ocr/equipment/adjudicate.js'
import { VALUE_MATCH_TUNING } from './ocr/equipment/valueTemplate.js'
import { classifyValueStyle, expectedOcrValueStyle, isBlueTextStyle } from './ocr/equipment/valueStyle.js'
import { affixBonus, meanSsrBase, powerBase } from './characterPower.js'
import { AFFIX_TIER_VALUES, FUNCTION_LABELS } from '../data/affixTiers.js'

const reasons = {
  ROW1_EMPTY_SUSPECT: '首行疑似为空',
  VALUE_LOW_CONFIDENCE: '数值未确认',
  NAME_LOW_CONFIDENCE: '名称未确认',
  NAME_VALUE_CONFLICT: '名称与数值不符',
  TIER_STYLE_MISMATCH: '档位与颜色不符',
  ROI_CLIPPED: '画面不完整',
}

// Only a narrow numerical tie with a clear name and matching tier colour
// can be resolved by repeated captures. Multiple crops are still one vote.
export function nextValueVotes(readings, previous) {
  const {functionType, tier} = readings[0]
  for (const row of readings) {
    const {valueCandidate, nameMargin, valueStyle} = row.evidence
    if (row.flags.length !== 1 || row.flags[0] !== 'VALUE_LOW_CONFIDENCE' ||
        !tier || row.functionType !== functionType || row.tier !== tier ||
        nameMargin < ADJUDICATE_TUNING.nameMinMargin || valueStyle !== expectedOcrValueStyle(tier) ||
        valueCandidate?.method !== 'glyph-sequence' ||
        valueCandidate.score > VALUE_MATCH_TUNING.glyphMaxScore / 2 ||
        valueCandidate.margin < VALUE_MATCH_TUNING.fullMinMargin) return 0
  }
  return previous?.functionType === functionType && previous.tier === tier ? previous.votes + 1 : 1
}

export async function readComparison(image, assets, previous = []) {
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
    // Bright blue digits can extend left of x=261. Blue ink filtering
    // excludes the adjacent label, so keep the leading digit in all crops.
    const blue = isBlueTextStyle(classifyValueStyle(image, box(253, 408)))
    return { position: i % 3 + 1, panelWidth: px(500), full: box(30, 459), label: box(36, 264),
      value: box(blue ? 253 : 261, 408), retryStarts: blue ? [251,255] : [257,265], lock: box(430, 464) }
  })
  let obscured = false
  const progress = []
  // Ignore small brightness fluctuations, but check again if the text itself
  // changed during an animation. A newly revealed line can replace a blank.
  function unchanged(prior, {y0,y1}) {
    if (prior.width !== image.width) return false
    let differences = 0
    for (let y=y0; y<y1; y++) {
      for (let x=px(95); x<px(408); x++) {
        const p=(y*image.width+x)*4
        for (let c=p;c<p+3;c++) {
          if (Math.abs(prior.data[c]-image.data[c])>28 && ++differences>25) return false
        }
      }
    }
    return true
  }
  async function readRow(region, i) {
    const cached = previous[i]?.confirmed
    if (cached && unchanged(previous[i].image,region.full)) return cached
    // The unlock notification covers the entire line, including the blank
    // margins on both sides. Its centered caption can look like an empty slot.
    const {y0,y1} = region.full
    const tinted = x => {
      let count = 0
      for (let y=y0; y<y1; y++) {
        const p=(y*image.width+px(x))*4
        const red=image.data[p]
        if (red>150 && red-image.data[p+1]>25 && red-image.data[p+2]>25) count++
      }
      return count > (y1-y0)*0.7
    }
    if (tinted(50) && tinted(415)) {
      if (cached) return cached
      obscured = true
      return {empty:false,issue:'被提示条遮挡'}
    }
    const {rows} = await recognizeRegions(image,[region],assets)
    let row = rows[0]
    if (row.flags.includes('VALUE_LOW_CONFIDENCE')) {
      const alternatives = region.retryStarts.map(x => ({...region,value:{...region.value,x0:px(x)}}))
      const {rows: extra} = await recognizeRegions(image,alternatives,assets)
      const accepted = extra.filter(r => !r.needsConfirm && !r.empty)
      if (accepted.length && accepted.every(r => r.functionType===row.functionType && r.tier===accepted[0].tier)) {
        row = accepted[0]
      } else {
        const votes = nextValueVotes([row,...extra], previous[i])
        if (votes) progress[i] = {functionType:row.functionType,tier:row.tier,votes}
        if (votes >= 3) return {functionType:row.functionType,tier:row.tier,empty:false,issue:''}
      }
    }
    const {functionType,tier,empty,needsConfirm,flags} = row
    let issue = needsConfirm ? reasons[flags[0]] || '词条未确认' : ''
    if (empty && !issue) {
      // Unrevealed rows can be blank during the animation.
      const y = region.label.y0
      let ink = 0
      for (let j = y; j < y + px(22); j++) {
        for (let x = px(190); x < px(290); x++) if (image.data[(j * image.width + x) * 4] < 160) ink++
      }
      if (ink < 45 * scale * scale || ink > 1400 * scale * scale) issue = '尚未显示完整'
    }
    if (cached && issue) return cached
    return { functionType, tier, empty, issue }
  }
  const draft = []
  for (const [i,region] of regions.entries()) draft.push(await readRow(region,i))
  const { groups, errors } = reviewComparison(draft)
  if (!groups) {
    draft.forEach((row,i) => {
      if (!errors[i]) progress[i] = previous[i]?.confirmed === row ? previous[i] : {confirmed:row, image}
      else if (!row.issue) progress[i] = undefined
    })
    const voting = errors.every((error,i) => !error || progress[i]?.votes)
    const message = errors.map((error,i) => error && (i < 3 ? '目前效果' : '变更效果') + '第' + (i%3+1) + '行' + error).filter(Boolean).join('；')
    throw Object.assign(Error(message), { rows: draft, obscured, progress, voting })
  }
  return groups
}

export function reviewComparison(rows) {
  const errors = rows.map((row,i) => {
    if (row.issue) return row.issue
    if (row.empty) return i%3 === 0 ? '首行必须有效' : ''
    const tiers = AFFIX_TIER_VALUES[row.functionType]
    if (!Array.isArray(tiers)) return '请选择词条'
    if (!Number.isInteger(row.tier) || tiers[row.tier-1] == null) return '请选择数值'
    if (rows.some((other,j) => i !== j && Math.floor(i/3) === Math.floor(j/3) &&
        !other.empty && !other.issue && other.functionType === row.functionType)) return '词条重复'
    return ''
  })
  if (rows.length !== 6 || errors.some(Boolean)) return { errors, groups: null }
  const groups = [rows.slice(0,3), rows.slice(3)].map(group => {
    const lines = group.map(({empty,functionType,tier},i) => empty ? {position:i+1,empty:true} : {
      position:i+1, functionType, tier, name:FUNCTION_LABELS[functionType], value:AFFIX_TIER_VALUES[functionType][tier-1],
    })
    return { rows:lines, bonus:affixBonus(lines.filter(row=>!row.empty).map(row=>({functionType:row.functionType,level:row.tier}))) }
  })
  return { groups, errors }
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
