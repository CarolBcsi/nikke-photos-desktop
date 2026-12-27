const test = require('node:test')
const assert = require('node:assert/strict')
const { publicRosters } = require('../electron/blablalink-data.cjs')

const id = '9999999999999999999'
const token = Buffer.from('29080-' + id).toString('base64')
const link = 'https://www.blablalink.com/user?openid=' + token
const area = {
  area: 83, characters: [{ name_code: 123, lv: 390, grade: 3 }],
  details: [{ name_code: '123', lv: 1, skill1_lv: 10, skill2_lv: 7, ulti_skill_lv: 9, head_equip_option1_id: 789 }],
  stateEffects: [{ id: 789, function_details: [{ function_type: 'StatAtk', function_value: 1052, level: 10 }] }],
}
const run = (areas, status = 200, intlOpenId = id) => publicRosters(link, new AbortController().signal, async (url, options) => {
  assert.equal(url, 'https://nikke-api.pages.dev/api/user/' + encodeURIComponent(token) + '/roster')
  assert.equal(options.credentials, 'omit')
  assert.equal(options.redirect, 'error')
  assert.deepEqual(options.headers, { Accept: 'application/json' })
  return Response.json({ intlOpenId, areas }, { status })
})

test('公开主页仅传公开标识，分区转换角色和装备', async () => {
  const rows = await run([area, { ...area, area: 81 }])
  assert.deepEqual(rows.map(row => row.areaId), ['83', '81'])
  assert.equal(rows[0].characters[0].effectiveLevel, 390)
  assert.equal(rows[0].characters[0].skills.burst, 9)
  assert.equal(rows[0].characters[0].equipments[0][0].value, 10.52)
})
test('拒绝其他地址、身份冲突和不完整的公开数据', async () => {
  await assert.rejects(publicRosters(link.replace('www.', 'evil.')), /格式/)
  await assert.rejects(run([area], 200, '12'), /不一致/)
  await assert.rejects(run([area, area]), /区服/)
  await assert.rejects(run([{ ...area, details: [] }]), /不完整/)
  await assert.rejects(run([{ ...area, stateEffects: [] }]), /装备词条/)
  await assert.rejects(run([], 429), /限流/)
})
