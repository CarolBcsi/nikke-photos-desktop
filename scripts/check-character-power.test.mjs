import test from 'node:test'
import assert from 'node:assert/strict'
import { characterPower } from '../src/lib/characterPower.js'
import { BUILTIN_CHARACTERS } from '../src/lib/roster.js'
import { equipmentAt } from '../src/lib/equipmentRules.js'
import { rankPowerGrowth } from '../src/lib/powerGrowth.js'

const attacker = { class: 'Attacker', corporation: 'ELYSION', weapon_type: 'AR', original_rare: 'SSR' }
const research = { common: 0, class: { Attacker: 0, Supporter: 0, Defender: 0 }, corporation: { ELYSION: 0, MISSILIS: 0, TETRA: 0, PILGRIM: 0, ABNORMAL: 0 } }
const bare = {
  limitBreak: { grade: 0, core: 0 }, affection: 1,
  skills: { skill1: 1, skill2: 1, burst: 1 },
  equipmentMeta: Array.from({ length: 4 }, () => ({ tier: 'none' })),
}
const calc = (patch, level = 200) => characterPower(attacker, { ...bare, ...patch }, research, level)

test('unmodified stats, no dependency on recorded combat, Harran exception and level bounds', () => {
  const r = calc({ combat: 999999 })
  assert.deepEqual(r.stats, { hp: 474573, atk: 21091, def: 3164 })
  assert.equal(r.power, 12887) // 12887.9994
  for (const c of BUILTIN_CHARACTERS) {
    const result = characterPower(c, bare, research, 200)
    assert.ok(result.power > 0, c.nameCn)
    if (c.nameCode === '5042') assert.equal(result.stats.def, 3164)
  }
  assert.ok(calc({}, 1000).power)
  assert.ok(!calc({}, 1001).power)
})

test('missing inputs and conflicting gear block only the estimate', () => {
  const noGear = calc({ equipmentMeta: [], affection: null })
  assert.equal(noGear.power, undefined)
  assert.ok(noGear.issues.includes('好感度'))
  assert.ok(!calc({ equipments: [[{ functionType: 'StatAtk', level: 1 }]] }).power)
  assert.ok(!calc({ equipmentMeta: bare.equipmentMeta.with(0, { tier: 'T10', level: 0 }) }).power)
  assert.ok(!calc({ equipmentMeta: bare.equipmentMeta.with(1, { tier: 'T9', level: 5 }) }).power)
  assert.ok(!characterPower(attacker, bare, { ...research, common: undefined }, 200).power)
})

test('affixes determine T10 per slot without inventing enhancement or rewriting old records', () => {
  const equipments = [[{ functionType: 'StatAtk', level: 3 }]]
  const slot = meta => ({ equipments, equipmentMeta: bare.equipmentMeta.with(0, meta) })
  const expected = calc(slot({ tier: 'T10', level: 0 }))
  assert.ok(expected.power > 0)
  assert.deepEqual(calc(slot(null)).issues, ['头部强化'])
  assert.deepEqual(calc(slot({ level: 0 })), expected)
  const record = { ...bare, ...slot({ tier: 'T9', matched: true, level: 0 }) }
  const before = structuredClone(record)
  assert.deepEqual(calc(record), expected)
  assert.deepEqual(equipmentAt(record, 0), { tier: 'T10', level: 0 })
  assert.equal(equipmentAt(record, 1).tier, 'none')
  const { rows } = rankPowerGrowth([{ id: 'a', character: attacker, record }], research, 200)
  assert.ok(rows.some(row => row.category === 'affix'))
  assert.ok(rows.some(row => row.label.includes('T10 强化')))
  assert.deepEqual(record, before)
  assert.deepEqual(calc({ equipments: [[null, null, null]], equipmentMeta: bare.equipmentMeta.with(0, null) }).issues, ['头部阶级和强化'])
})

test('equipment matching adds 30% of base, collection 0 is equipped, treasure equals SR15', () => {
  const gear = matched => calc({ equipmentMeta: bare.equipmentMeta.with(1, { tier: 'T9', level: 5, matched }) })
  assert.equal(gear(true).stats.hp, 474573 + 154687)
  assert.equal(gear(false).stats.hp, 474573 + 128906)
  assert.equal(calc({ favoriteItem: { rarity: 'R', level: 0 } }).stats.hp, 474573 + 19400)
  assert.equal(calc({ favoriteItem: { rarity: 'SSR', level: 0 } }).power, calc({ favoriteItem: { rarity: 'SR', level: 15 } }).power)
})

test('core scales research and affection before gear, cube, collection and per-line bonuses', () => {
  const result = characterPower(attacker, {
    limitBreak: { grade: 3, core: 2 }, affection: 10, skills: { skill1: 10, skill2: 10, burst: 10 },
    equipmentMeta: bare.equipmentMeta.with(0, { tier: 'T10', level: 5 }),
    equipments: [[{ functionType: 'IncElementDmg', level: 7 }, null, { functionType: 'StatAtk', level: 10 }]],
    cube: { resourceId: 10001, level: 9 }, favoriteItem: { rarity: 'SR', level: 15 },
  }, { common: 10, class: { Attacker: 20 }, corporation: { ELYSION: 30 } }, 200)
  assert.deepEqual(result.stats, { hp: 973905, atk: 44421, def: 6419 })
  assert.equal(result.coefficient, 2.0386)
  assert.equal(result.power, 40580) // 40580.555074
})
