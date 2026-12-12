import assert from 'node:assert/strict'
import { readResearchLevels } from '../src/lib/ocr/research.js'

const line = (text, x, y) => ({ text, box: [x, y, 100, 30] })
assert.deepEqual(readResearchLevels([
  line('通用研究 Lv.123', 0, 0), line('辅助型研究', 320, 0), line('Lv.0', 320, 45),
  line('朝圣者研究', 0, 200), line('Lv.1000', 0, 245), line('反常研究', 320, 200),
]), { common: 123, Supporter: 0 })
assert.deepEqual(readResearchLevels([
  line('泰特拉研究', 0, 0), line('Lv.80', 130, 0), line('朝圣者研究', 260, 0),
]), {})
assert.deepEqual(readResearchLevels([line('火力型', 0, 0), line('Lv.200', 0, 40)]), {})
