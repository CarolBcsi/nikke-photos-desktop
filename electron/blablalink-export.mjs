// Shared conversion for the BlaBlaLink response and JSON exports of that response.
export const ACCOUNT_FORMAT = 'nikke-photos-account';
export const ACCOUNT_VERSION = 1;

const SLOTS = ['head', 'torso', 'arm', 'leg'];
const RESEARCH_IDS = [1101, 1102, 1103, 1201, 1202, 1203, 1204, 1205];

function number(value) {
  if (value == null || typeof value === 'boolean' || String(value).trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
function characterEntry(detail, effects, missing) {
  const take = (label, value) => {
    const parsed = number(value);
    if (parsed === null) missing.set(label, (missing.get(label) || 0) + 1);
    return parsed;
  };
  const equipments = SLOTS.map(slot => {
    const lines = [];
    let hasFields = false;
    for (let position = 1; position <= 3; position += 1) {
      const key = slot + '_equip_option' + position + '_id';
      hasFields ||= Object.hasOwn(detail, key);
      const optionId = detail[key];
      if (optionId == null || optionId === '' || String(optionId) === '0') continue;
      const effect = effects.get(String(optionId));
      if (!Array.isArray(effect?.function_details) || !effect.function_details.length) {
        throw new Error('官方返回的装备词条缺少对应效果数据，请稍后重新读取。');
      }
      for (const effectPart of effect.function_details) {
        if (typeof effectPart?.function_type !== 'string' || !effectPart.function_type) throw new Error('官方装备词条格式发生变化，请稍后重试。');
        const amount = number(effectPart.function_value);
        lines.push({
          position, functionType:effectPart.function_type,
          level:number(effectPart.level), value:amount === null ? null : Math.abs(amount) / 100,
        });
      }
    }
    if (!hasFields) missing.set('装备词条字段', (missing.get('装备词条字段') || 0) + 1);
    return lines;
  });
  return {
    nameCode:String(detail.name_code).trim(),
    level:take('角色等级', detail.lv), grade:take('突破', detail.grade),
    core:take('核心', detail.core), combat:take('战斗力', detail.combat),
    affection:take('好感度', detail.attractive_lv),
    skills:{skill1:take('技能一', detail.skill1_lv), skill2:take('技能二', detail.skill2_lv), burst:take('爆裂技能', detail.ulti_skill_lv)},
    cube:{cubeId:number(detail.harmony_cube_tid), level:number(detail.harmony_cube_lv)},
    favoriteItem:{tid:number(detail.favorite_item_tid), level:number(detail.favorite_item_lv)},
    equipmentMeta:SLOTS.map(slot => ({
      tier:number(detail[slot + '_equip_tier']), level:number(detail[slot + '_equip_lv']),
      corporationType:number(detail[slot + '_equip_corporation_type']),
    })),
    equipments,
  };
}
// The raw export has this named array and no NIKKE Photos format marker.
export function isBlablaDetailsExport(raw) {
  return raw?.format == null && Object.hasOwn(raw?.data ?? {}, 'character_details');
}

export function toBlablaAccountExport(data, {
  profileName = '', areaId, outpost = data.outpost_info, warnings = [], levels,
} = {}) {
  if (!Array.isArray(data.character_details)) throw new Error('BlaBlaLink 角色详情格式有误');
  if (!data.character_details.length) throw new Error('BlaBlaLink 文件里没有角色详情');
  if (data.character_details.some(detail => !/^\d+$/.test(String(detail?.name_code ?? '').trim()))) {
    throw new Error('BlaBlaLink 角色详情缺少有效的角色编号');
  }

  const notices = [...warnings];
  const researches = (Array.isArray(outpost?.recycle_room_researches) ? outpost.recycle_room_researches : [])
    .map(item => ({tid:number(item?.tid), lv:number(item?.lv)}))
    .filter(item => item.tid !== null);
  const missingResearch = RESEARCH_IDS.filter(id => !researches.some(item => item.tid === id && Number.isInteger(item.lv) && item.lv >= 0 && item.lv <= 999));
  if (missingResearch.length) notices.push('有 ' + missingResearch.length + ' 项研究等级未返回或无效，按现有导入规则预填为1，请导入后核对。');

  const effects = new Map((Array.isArray(data.state_effects) ? data.state_effects : []).map(effect => [String(effect.id), effect]));
  const missing = new Map();
  const characters = data.character_details.map(detail => characterEntry(detail, effects, missing));
  // 角色列表给出同步后的实际等级，详情里的 lv 可能仍然是 1。
  if (levels) for (const item of characters) item.effectiveLevel = number(levels.get(item.nameCode));
  for (const [label, count] of missing) notices.push(label + '有 ' + count + ' 处缺失，请在导入预览中核对。');

  return {
    format:ACCOUNT_FORMAT, version:ACCOUNT_VERSION, source:'blablalink', areaId, profileName,
    synchroLevel:number(outpost?.synchro_level), outpostLevel:number(outpost?.outpost_battle_level),
    researches, characters, warnings:notices,
  };
}
