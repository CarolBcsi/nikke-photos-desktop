// 文件导入分流器，根据格式标识或 BlaBlaLink 原始详情结构选择解析器。
//
//   本工具导出的档案       → profileStore.parseProfile + profileStore.importIntoProfile/importAsNewProfile
//   BlaBlaLink 账号数据    → accountImport.parseAccountData + 同一对写入函数
//   Workshop 导出的图鉴    → workshopImport.parseWorkshopExcel（二进制 xlsx，按扩展名分流）
//
// 旧版无 format 的档案仅在存档管理的文件导入弹窗中接受。
import { isAccountExport, parseAccountData } from './accountImport.js'
import { PROFILE_FORMAT, parseProfile } from './profileStore.js'
import { parseWorkshopExcel } from './workshopImport.js'

export const IMPORT_KIND = { account: 'account', profile: 'profile', workshop: 'workshop' }

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

/** 是不是 Excel 工作簿：按扩展名 / MIME 判断（xlsx 是二进制，不能按内容嗅探） */
export const isWorkbookFile = (file) => /\.xlsx$/i.test(file?.name || '') || file?.type === XLSX_MIME

/**
 * 拖放进来的文件 → 解析结果（与 sniffImport 同形状，供拖放层直接调用）。
 * xlsx 走 Workshop 图鉴解析：产物同样是「档案」形状，但 `synchroLevel` 为 null
 * （文件里没有这个值，覆盖存档时保留原值、新建时由用户填写）。
 */
export async function sniffImportFile(file, options) {
  if (isWorkbookFile(file)) {
    const { parsed } = await parseWorkshopExcel(await file.arrayBuffer())
    return { kind: IMPORT_KIND.workshop, parsed }
  }
  return sniffImport(await file.text(), options)
}

/**
 * @returns {{kind: 'account', result: object} | {kind: 'profile', parsed: object}}
 * @throws {Error} 文件不是 JSON、不是对象、或 format 不认识
 */
export function sniffImport(text, { allowLegacyProfile = false } = {}) {
  let raw
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error('不是有效的 JSON 文件')
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('文件内容不是一个对象')
  }

  if (isAccountExport(raw)) {
    const result = parseAccountData(raw)
    if (!result.ok) throw new Error(result.errors.join('；'))
    return { kind: IMPORT_KIND.account, result }
  }

  if (raw.format === PROFILE_FORMAT || (allowLegacyProfile && raw.format == null)) {
    const parsed = parseProfile(text)
    if (!parsed.count) throw new Error('档案里没有角色记录')
    return { kind: IMPORT_KIND.profile, parsed }
  }

  throw new Error(
    `认不出这个文件（format=${raw.format ?? '缺失'}）。支持本工具的档案、BlaBlaLink 账号 JSON 或 NIKKE Workshop 图鉴 xlsx`,
  )
}
