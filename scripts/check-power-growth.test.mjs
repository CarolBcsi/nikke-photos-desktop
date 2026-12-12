import test from 'node:test'
import assert from 'node:assert/strict'
import { characterPower } from '../src/lib/characterPower.js'
import { rankPowerGrowth } from '../src/lib/powerGrowth.js'

const character = { class: 'Attacker', corporation: 'ELYSION', weapon_type: 'AR', original_rare: 'SSR' }
const research = { common: 28, class: { Attacker: 10, Defender: 20 }, corporation: { ELYSION: 30, PILGRIM: 45 } }
const record = {
  limitBreak: { grade: 3, core: 1 }, affection: 30, skills: { skill1: 9, skill2: 10, burst: 8 },
  equipmentMeta: [{ tier: 'T10', level: 4 }, { tier: 'T9', level: 5, matched: false }, { tier: 'none' }, { tier: 'none' }],
  equipments: [[{ functionType: 'StatAtk', level: 15 }, null, { functionType: 'IncElementDmg', level: 7 }]],
  cube: { resourceId: 10001, level: 4 }, favoriteItem: { rarity: 'SR', level: 14 },
}
const a = { id: 'a', character, record, actual: 160000 }
const b = { ...a, id: 'b', fixed: 200, actual: 38000, character: { ...character, corporation: 'PILGRIM' } }
const c = { ...a, id: 'c', character: { ...character, class: 'Defender' }, record: { ...record, cube: null } }
const power = (u, patch = {}, lab = research, level = u.fixed ?? 406) => characterPower(u.character, { ...u.record, ...patch }, lab, level).power

test('single changes use calibrated or theoretical baselines and leave all inputs unchanged', () => {
  const team = [a, { ...b, actual: null }]
  const before = structuredClone({ team, research })
  const { rows, total } = rankPowerGrowth(team, research, 406)
  assert.equal(total, a.actual + power(b))
  assert.ok(rows.length > 0 && rows.every((r, i) => r.gain > 0 && (!i || rows[i-1].gain >= r.gain)))
  const burst = rows.find(r => r.key === 'a:burst')
  assert.equal(burst.gain, power(a, { skills: { ...record.skills, burst: 9 } }) - power(a))
  assert.equal(burst.total, total + burst.gain)
  assert.equal(burst.changes[0].before, a.actual)
  const sync = rows.find(r => r.key === 'synchro')
  assert.deepEqual(sync.changes.map(x => x.id), ['a'])
  assert.equal(sync.gain, power(a, {}, research, 407) - power(a))
  assert.deepEqual({ team, research }, before)
})

test('shared research and cube upgrades appear once and include exactly the affected members', () => {
  const team = [a, b, c]
  const { rows } = rankPowerGrowth(team, research, 406)
  for (const [key, ids] of [['common', ['a','b','c']], ['class:Attacker',['a','b']], ['corporation:ELYSION',['a','c']], ['cube:10001',['a','b']]]) {
    const matches = rows.filter(r => r.key === key)
    assert.equal(matches.length, 1)
    assert.deepEqual(matches[0].changes.map(x => x.id), ids)
  }
  assert.equal(rows.find(r => r.key === 'cube:10001').gain,
    [a,b].reduce((sum, u) => sum + power(u, { cube: { ...record.cube, level: 5 } }) - power(u), 0))
  assert.equal(rows.find(r => r.key === 'common').gain,
    team.reduce((sum, u) => sum + power(u, {}, { ...research, common: 29 }) - power(u), 0))
})

test('existing equipment lines, matching, collection and character caps only offer valid increases', () => {
  const { rows } = rankPowerGrowth([a, b], research, 406)
  const keys = rows.map(r => r.key)
  for (const key of ['a:core','a:skill1','a:gear:0','a:match:1','a:favorite','b:affection']) assert.ok(keys.includes(key),key)
  for (const key of ['a:grade','a:skill2','a:gear:1','a:gear:2','a:affection']) assert.ok(!keys.includes(key),key)
  const lines = rows.filter(r => r.category === 'affix' && r.changes[0].id === 'a')
  assert.equal(lines.length, 1)
  assert.equal(lines[0].gain, power(a, { equipments: [[record.equipments[0][0], null, { functionType: 'IncElementDmg', level: 8 }]] }) - power(a))
  const low = { ...record, limitBreak: { grade: 0, core: 0 }, affection: 10, favoriteItem: { rarity: 'SSR', level: 0 } }
  const capped = rankPowerGrowth([{ ...a, record: low }], research, 1000).rows.map(r => r.key)
  assert.ok(capped.includes('a:grade'))
  assert.ok(!capped.some(k => ['synchro','a:core','a:affection','a:favorite'].includes(k)))
})

test('R15 collection transfers to SR5, SR15 and treasure do not gain another panel level', () => {
  const favorite = (rarity, level) => ({ ...record, favoriteItem: { rarity, level } })
  const options = (rarity, level) => rankPowerGrowth([{ ...a, record: favorite(rarity, level) }], research, 406)
    .rows.filter(row => row.category === 'favorite')
  const [transfer] = options('R', 15)
  assert.equal(transfer.gain, power(a, favorite('SR', 5)) - power(a, favorite('R', 15)))
  assert.deepEqual(options('SR', 15), [])
  assert.deepEqual(options('SSR', 1), [])
})

test('missing inputs block partial results, inconsistent shared cube levels block only that cube', () => {
  for (const bad of [{ ...b, actual: 0 }, { ...b, record: null }, { ...b, fixed: null }]) {
    const result = rankPowerGrowth([a,bad],research,406)
    assert.ok(result.issues[1].length)
    assert.deepEqual(result.rows, [])
  }
  const mixed = rankPowerGrowth([a,{ ...b, record: { ...record, cube: { resourceId: 10001, level: 5 } } }],research,406)
  assert.ok(mixed.warnings.length)
  assert.ok(!mixed.rows.some(r => r.category === 'cube'))
  assert.ok(mixed.rows.some(r => r.key === 'common'))
})
