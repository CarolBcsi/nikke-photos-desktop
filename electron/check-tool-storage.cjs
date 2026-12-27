const assert = require('node:assert/strict')
module.exports = async function checkToolStorage(web, before, ...tools) {
  const expected = JSON.parse(before)
  if (expected['show-recent-tools'] !== 'off') for (const tool of tools) {
    const previous = (expected['nikke-tools-recent'] || '').split(',').filter(id => id && id !== tool)
    expected['nikke-tools-recent'] = [tool, ...previous].slice(0, 4).join(',')
  }
  assert.deepEqual(await web.executeJavaScript('({...localStorage})'), expected);
}
