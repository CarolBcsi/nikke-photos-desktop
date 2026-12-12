import { HOURS, allocateChoices, availableBoxes, openingPlan, parsePlanner, specialPlan, totalCost } from './synchroPlanner.js'

// 三项并行产出。按整分钟反查特殊箱能否补齐剩余缺口，同一箱只分配一次。
function fastestAllocation(wait, monthly, choice) {
  const at = minutes => allocateChoices(wait.map((duration, i) =>
    Math.ceil(Math.max(0, duration - minutes) / (i === 0 ? 180 : 60))), monthly, choice)
  let low = 0, high = Math.max(...wait)
  if (!monthly && !choice) low = high
  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    if (at(middle).feasible) high = middle
    else low = middle + 1
  }
  return { minutes: low, ...at(low) }
}

export function planUpgrade(form, current, target, { special = false, policy = 'large' } = {}) {
  if (current < 200) return { error: '升级消耗表从同步器 200 级开始，暂时无法计算这一段的资源。' }
  const cost = totalCost(current, target)
  if (!form) return { cost }
  const { errors, value } = parsePlanner({ ...form, current: String(current), target: String(target) })
  if (errors.length) return { cost, error: errors.join(' ') }

  const { boxes, cash, rates, reserve } = value
  const monthly = special ? value.monthly : 0
  const choice = special ? value.choice : 0
  const available = boxes.map(row => availableBoxes(row, reserve).reduce((sum, count, j) => sum + HOURS[j] * count, 0))
  const totals = cash.map((amount, i) => amount + available[i] * rates[i])
  const reachable = specialPlan(current, totals, rates, monthly, choice).level
  const cents = rates.map(rate => Math.round(rate * 100))
  const missing = cost.map((amount, i) => Math.max(0, Math.round((amount - totals[i]) * 100)))
  const wait = missing.map((amount, i) => Math.ceil(amount * 60 / cents[i]))
  const allocation = fastestAllocation(wait, monthly, choice)
  const deficits = missing.map((amount, i) => Math.max(0, amount - allocation.hours[i] * cents[i]) / 100)

  // 规划在到达目标时再开箱，扣除等待期间的自然产出，避免提前消耗不紧缺的资源箱。
  const plan = cost.map((amount, i) => {
    const earned = Math.floor(allocation.minutes * cents[i] / 60) / 100
    return openingPlan(boxes[i], cash[i] + allocation.hours[i] * rates[i] + earned, amount,
      rates[i], reserve, i === 2 ? 'fewest' : policy)
  })
  return { cost, cash, rates, reachable, deficits, plan, ...allocation }
}
