import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyPlanner, parsePlanner, analyzePlanner, totalCost } from '../src/lib/synchroPlanner.js'
import { planUpgrade } from '../src/lib/powerResources.js'

const stock = () => ({
  ...emptyPlanner(), base: '483', customRates: true, rates: ['100','100','100'],
  current: '200', target: '201', cash: ['10715063','118160775','22000'],
})
test('use the forecast levels without changing the draft, match ordinary opening plans and reserve', () => {
  const form = stock()
  form.boxes[2][5] = '10'
  form.monthly = '1'
  const before = structuredClone(form)
  const result = planUpgrade(form, 399, 401)
  assert.deepEqual(result.cost, [10715063,118160775,23000])
  assert.equal(result.reachable, 400)
  assert.equal(result.minutes, 60)
  assert.deepEqual(result.deficits, [0,0,100])
  assert.equal(result.plan[2].used[5], 9)
  assert.deepEqual(form, before)
  form.reserve = false
  const now = planUpgrade(form,399,401)
  assert.equal(now.reachable,401)
  assert.equal(now.minutes,0)
  const original = analyzePlanner(parsePlanner({ ...form, current:'399', target:'401' }).value)
  assert.deepEqual(now.plan,original.plans[0])
})
test('the three resources accrue concurrently, opening at the deadline saves non-limiting boxes', () => {
  const form = stock()
  form.reserve = false
  form.cash[0] = '10714563'
  form.boxes[0][0] = '1'
  form.cash[1] = '118159774'
  const result = planUpgrade(form,399,401)
  assert.equal(result.minutes,601)
  assert.deepEqual(result.deficits,[0,1001,1000])
  assert.equal(result.plan[0].hours,0)
  assert.equal(result.reachable,400)
})
test('special boxes are shared, find earliest minute even if no whole level can be gained yet', () => {
  const form = stock()
  form.monthly = '1'
  form.choice = '2'
  form.cash[0] = '10713063'
  const result = planUpgrade(form,399,401,{ special:true })
  assert.equal(result.minutes,480)
  assert.deepEqual(result.monthly,[1,0,0])
  assert.deepEqual(result.choice,[0,0,2])
  assert.deepEqual(result.deficits,[0,0,800])
  assert.equal(result.reachable,400)
  form.choice = '10'
  const now = planUpgrade(form,399,401,{ special:true })
  assert.equal(now.minutes,0)
  assert.equal(now.reachable,401)
  assert.deepEqual(now.deficits,[0,0,0])
})
test('costs remain available without an inventory, bad inputs are not zero and 200 is the lower bound', () => {
  assert.deepEqual(planUpgrade(null,399,401).cost,totalCost(399,401))
  assert.equal(planUpgrade(null,399,401).minutes,undefined)
  assert.ok(planUpgrade(stock(),199,201).error)
  const form = stock()
  form.cash[2]='-1'
  assert.match(planUpgrade(form,399,401).error,/芯尘/)
  const reached = planUpgrade(stock(),1000,1000,{special:true})
  assert.equal(reached.minutes,0)
  assert.deepEqual(reached.cost,[0,0,0])
  assert.ok(reached.plan.every(row=>row.hours===0))
})
test('both box policies retain the existing tie break for an immediate target', () => {
  const form = stock()
  form.reserve=false
  form.cash[2]='23000'
  form.cash[0]='10712663'
  form.boxes[0]=['1','2','0','0','0','0']
  assert.deepEqual(planUpgrade(form,399,401).plan[0].used, [1,0,0,0,0,0])
  assert.deepEqual(planUpgrade(form,399,401,{policy:'small'}).plan[0].used, [0,2,0,0,0,0])
})
