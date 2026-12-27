import test from 'node:test'
import assert from 'node:assert/strict'
import { characterPower } from '../src/lib/characterPower.js'
import { projectSquad, levelSelection, pressureGoal, firstReached } from '../src/lib/powerProjection.js'

const character = { class: 'Attacker', corporation: 'ELYSION', weapon_type: 'AR', original_rare: 'SSR' }
const research = { common: 24, class: { Attacker: 32 }, corporation: { ELYSION: 50 } }
const record = {
  limitBreak: { grade: 3, core: 2 }, affection: 10, skills: { skill1: 8, skill2: 9, burst: 10 },
  equipmentMeta: Array.from({ length: 4 }, () => ({ tier: 'none' })),
}
const at = level => characterPower(character, record, research, level).power
const unit = { character, record }

test('per-member calibration, theoretical fallback and fixed levels combine without mutating the inputs', () => {
  const units = [{ ...unit, actual: 177620 }, unit, { ...unit, fixed: 200, actual: 28000 }]
  const before = structuredClone(units)
  const { rows } = projectSquad(units, research, 406)
  assert.equal(rows.length, 595)
  assert.deepEqual(rows[0].values, [177620, at(406), 28000])
  for (const level of [421, 441, 461, 1000]) {
    const row = rows[level - 406]
    assert.equal(row.level, level)
    assert.deepEqual(row.values, [177620 + at(level) - at(406), at(level), 28000])
    assert.equal(row.total, row.values.reduce((a,b) => a+b))
  }
  assert.deepEqual(units, before)
})

test('incomplete data, invalid temporary values and unsupported levels never give partial teams', () => {
  for (const bad of [{ ...unit, record: { ...record, skills: {} }, actual: 12345 }, { ...unit, actual: 0 }, { ...unit, fixed: null }, { ...unit, fixed: 1001 }, {}]) {
    const result = projectSquad([unit, bad], research, 406)
    assert.ok(result.issues[1].length)
    assert.equal(result.rows.length, 0)
  }
  assert.equal(projectSquad([unit], research, 1001).rows.length, 0)
  assert.equal(projectSquad([unit], research, 1000).rows.length, 1)
})

test('specified levels replace intervals, retain both ends and ignore the inactive step', () => {
  assert.deepEqual(levelSelection(406, '461', '20', '441、421，421 461,480').levels, [406,421,441,461,480])
  assert.deepEqual(levelSelection(414, '461', '10', '421,431,441,451,461').levels, [414,421,431,441,451,461])
  assert.deepEqual(levelSelection(414, '461', '', '431').levels, [414,431,461])
  assert.deepEqual(levelSelection(414, '461', '10', ' ， ').levels, [414,424,434,444,454,461])
  assert.deepEqual(levelSelection(1000, '1000', '10', '').levels, [1000])
  for (const args of [['405','1',''],['461','0',''],['461','1','405'],['461','1','1001'],['461','1','3e2'],['','5','']]) {
    assert.ok(levelSelection(406, ...args).error)
  }
})

test('reverse lookup checks every level, inclusive targets and exact percentage boundaries', () => {
  const { rows } = projectSquad([unit], research, 406)
  assert.equal(firstReached(rows, at(413)).level, 413)
  assert.equal(firstReached(rows, at(413) + 1).level, 414)
  assert.equal(firstReached(rows, 1).level, 406)
  assert.equal(firstReached(rows, at(1000) + 1), undefined)
  assert.equal(pressureGoal(1466720, '35'), 953368)
  assert.equal(pressureGoal(10001, '30.01'), 7000)
  assert.equal(pressureGoal(1466720, '0'), 1466720)
  assert.equal(pressureGoal(100, '100'), 0)
  for (const invalid of ['', '-1', '100.01', '2.001', 'NaN']) assert.equal(pressureGoal(100, invalid), null)
  assert.equal(pressureGoal(null, '20'), null)
  assert.equal(firstReached([{level: 1, total: 699999}, {level: 2, total: 700000}], pressureGoal(1000000, '30')).level, 2)
})
