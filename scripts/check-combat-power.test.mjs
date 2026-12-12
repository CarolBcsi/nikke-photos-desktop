import test from 'node:test'
import assert from 'node:assert/strict'
import { hardChapters, tower, nextHardStage, summarizePower, parsePower } from '../src/lib/combatPower.js'

test('offline catalog and red calculator progression preserve exact branch labels', () => {
  const stages = hardChapters.flat()
  assert.equal(stages.length, 1875)
  assert.equal(new Set(stages.map(s => s.code)).size, stages.length)
  assert.equal(stages.at(-1).code, '50-36')
  assert.equal(tower.length, 1650)
  assert.ok(tower.every((s, i) => s.name === 'GENERAL FLOOR ' + (i + 1)))
  assert.ok([...stages, ...tower].every(s => Number.isSafeInteger(s.power) && s.power > 0))
  assert.equal(tower.at(-1).power, 6001798)
  assert.equal(nextHardStage('855').stage.code, '27-27B-2')
  assert.equal(nextHardStage('855').stage.power, 1004100)
  assert.equal(nextHardStage('711').stage.code, '24-15A-2')
  assert.equal(nextHardStage('712').stage.code, '24-15B-1')
  for (const [id, code, power] of [['207', '10-16A', 230920], ['208', '10-16B', 230940]]) {
    const stage = nextHardStage(id).stage
    assert.equal(stage?.code, code)
    assert.equal(stage.power, power)
  }
  assert.equal(nextHardStage('1875').stage, undefined)
  assert.equal(nextHardStage('invalid').stage, undefined)
})

test('32-33 HARD BOSS matches the four supplied examples', () => {
  const target = hardChapters[32].find(s => s.code === '32-33').power
  assert.equal(target, 1466720)
  for (const [total, pressure, remaining] of [[892856, 39.13, 33.58], [956768, 34.77, 37.94], [1035215, 29.42, 43.29], [1121480, 23.54, 49.17]]) {
    const r = summarizePower(total, target)
    assert.equal(+(r.pressure * 100).toFixed(2), pressure)
    assert.equal(+(r.remaining * 100).toFixed(2), remaining)
    assert.equal(r.gap, target - total)
  }
})

test('no target, exceeded target, pressure thresholds and invalid input', () => {
  assert.equal(summarizePower(900, null), null)
  for (const total of [1000, 1200]) {
    assert.deepEqual(summarizePower(total, 1000), { gap: 1000 - total, pressure: 0, remaining: 1 })
  }
  assert.equal(summarizePower(5019, 10000).remaining, 0.7271 - 0.4981)
  assert.equal(summarizePower(5018, 10000).remaining, 0.1)
  assert.equal(summarizePower(9000, 10000).remaining, 0.7866 - 1.379 * 0.1)
  assert.equal(summarizePower(9500, 10000).remaining, 21 * 0.05 ** 2 - 5.11 * 0.05 + 0.9505)
  assert.equal(parsePower('1,466,720'), 1466720)
  for (const v of ['','0','-4','1.5','2e5','12,34','9007199254740993']) assert.equal(parsePower(v), null)
})
