import test from 'node:test'
import assert from 'node:assert/strict'
import { affixBonus } from '../src/lib/characterPower.js'
import { comparePower, nextValueVotes, readComparison, reviewComparison } from '../src/lib/liveReroll.js'

test('洗练数值每帧只计一票，候选变化重新计数，冲突或缺失不投票', () => {
  const row = {
    functionType:'StatAtk', tier:7, flags:['VALUE_LOW_CONFIDENCE'],
    evidence:{nameMargin:0.052,valueStyle:'light-black-text',
      valueCandidate:{method:'glyph-sequence',score:0.02534,margin:0.01249}},
  }
  const views = [row,row,row]
  const previous = {functionType:row.functionType,tier:row.tier,votes:2}
  assert.equal(nextValueVotes(views),1)
  assert.equal(nextValueVotes(views,previous),3)
  assert.equal(nextValueVotes(views,{...previous,tier:6}),1)
  assert.equal(nextValueVotes([row,row,{...row,tier:6}],previous),0)
  for (const change of [
    {nameMargin:0.01}, {valueStyle:'light-blue-text'}, {valueCandidate:null},
    {valueCandidate:{...row.evidence.valueCandidate,score:0.16}},
    {valueCandidate:{...row.evidence.valueCandidate,margin:0.002}},
  ]) {
    assert.equal(nextValueVotes([row,row,{...row,evidence:{...row.evidence,...change}}],previous),0)
  }
})

test('洗练解锁提示覆盖整行时不能把居中的提示文字当成未获得效果', async () => {
  for (const width of [480,640]) {
    const image={width,height:width,data:new Uint8ClampedArray(width*width*4)}
    const px=n=>Math.round(n*width/480)
    function rect(x,y,w,h,rgb) {
      for(let j=px(y);j<px(y+h);j++) for(let i=px(x);i<px(x+w);i++)
        image.data.set(rgb,(j*width+i)*4)
    }
    rect(188,16,112,22,[255,135,0])
    rect(188,214,112,22,[0,160,255])
    for (const y of [66,102,138,263,299,335]) {
      rect(18,y-14,450,28,y===102 || y===299 ? [211,137,116] : [232,232,232])
      rect(207,y-4,68,8,[42,42,42])
    }
    await assert.rejects(readComparison(image,{nameTemplates:[]}),error=>{
      assert.equal(error.obscured,true)
      for (const i of [1,4]) {
        assert.equal(error.rows[i].empty,false)
        assert.equal(error.rows[i].issue,'被提示条遮挡')
        assert.equal(error.rows[i+1].empty,true)
        assert.equal(error.rows[i+1].issue,'')
      }
      return true
    })
  }
})

test('核对时不计算未确认、首条空白、重复及非法档位，修正后沿用正常战力算法', () => {
  const rows = [14,5,3,14,5,6].map((tier,i) => ({
    functionType: ['StatAmmoLoad','IncElementDmg','StatCriticalDamage'][i%3], tier,
  }))
  rows[5].issue='数值未确认'
  const incomplete=reviewComparison(rows)
  assert.equal(incomplete.groups,null)
  assert.equal(incomplete.errors[5],'数值未确认')
  delete rows[5].issue
  const result=reviewComparison(rows)
  assert.deepEqual(comparePower(result.groups,526),comparePower([roll(3),roll(6)],526))
  assert.equal(result.groups[1].rows[2].value,11.54)
  rows[5]={empty:true}
  assert.ok(reviewComparison(rows).groups)
  rows[3]={empty:true}
  assert.equal(reviewComparison(rows).groups,null)
  rows[3]=rows[4]
  assert.equal(reviewComparison(rows).groups,null)
  rows[3]={functionType:'StatAtk',tier:16}
  assert.equal(reviewComparison(rows).groups,null)
})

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
