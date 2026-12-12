import test from 'node:test'
import assert from 'node:assert/strict'
import { affixBonus } from '../src/lib/characterPower.js'
import { comparePower } from '../src/lib/liveReroll.js'

const roll = level => ({ bonus: affixBonus([
  { functionType: 'StatAmmoLoad', level: 14 },
  { functionType: 'IncElementDmg', level: 5 },
  { functionType: 'StatCriticalDamage', level },
]) })

test('锁定行计入双方，缺等级时只报系数，反向及持平有独立提示', () => {
  const old = roll(3), next = roll(6)
  const result = comparePower([old, next], null)
  assert.equal(result.before, '目前系数  0.1587')
  assert.equal(result.after, '变更系数  0.1794')
  assert.equal(result.change, '▲ 提升系数 0.0207')
  assert.equal(comparePower([next, old], null).change, '▼ 降低系数 0.0207')
  assert.equal(comparePower([old, old], 526).change, '— 战力持平')
})

test('角色属性优先，增量使用未取整的差值', () => {
  const stats = { hp: 2000000, def: 10000, atk: 100000 }
  const result = comparePower([roll(3), roll(6)], 526, stats)
  assert.equal(result.change, '▲ 提升战力 ≈ 835')
  assert.notEqual(comparePower([roll(3), roll(6)], 526).change, result.change)
})
