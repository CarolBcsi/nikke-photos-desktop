'use strict';

const {toBlablaAccountExport} = require('./blablalink-export.mjs');

// Field transport follows app/public/nikke-photos-import.user.js in
// Kurumi-cn/nikke-photos at 39859b686428166553773be309e19b1ad659f0ca.
const ENDPOINTS = Object.freeze({
  playerInfo: '/api/ugc/direct/standalonesite/User/GetUserGamePlayerInfo',
  basicInfo: '/api/game/proxy/Game/GetUserProfileBasicInfo',
  outpostInfo: '/api/game/proxy/Game/GetUserProfileOutpostInfo',
  characters: '/api/game/proxy/Game/GetUserCharacters',
  characterDetails: '/api/game/proxy/Game/GetUserCharacterDetails',
});
const WEB_URL = 'https://www.blablalink.com/';
const API_ORIGIN = 'https://api.blablalink.com';
function checkAbort(signal) {
  if (signal?.aborted) throw new Error('读取已取消');
}
function businessCode(payload) {
  return String(payload?.code ?? payload?.retcode ?? payload?.ret_code ?? '');
}
function requireSuccess(payload, label) {
  const code = businessCode(payload);
  if (code !== '0') {
    const suffix = /^-?\d{1,12}$/.test(code) ? '（代码 ' + code + '）' : '';
    throw new Error(label + '失败' + suffix + '。请在官方窗口确认已登录并选中正确的游戏账号，再重试。');
  }
  if (!payload.data || typeof payload.data !== 'object') throw new Error(label + '返回的数据格式发生变化');
  return payload.data;
}
async function delay(ms, signal) {
  checkAbort(signal);
  await new Promise((resolve, reject) => {
    const finish = () => { signal?.removeEventListener('abort', abort); resolve(); };
    const timer = setTimeout(finish, ms);
    const abort = () => { clearTimeout(timer); reject(new Error('读取已取消')); };
    signal?.addEventListener('abort', abort, {once:true});
  });
}
async function readIdentity(request, readOpenId, signal) {
  let payload;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    checkAbort(signal);
    payload = await request('playerInfo', {}, signal);
    if (businessCode(payload) !== '1300015' || attempt === 2) break;
    await delay((attempt + 1) * 1000, signal);
  }
  const data = requireSuccess(payload, '读取账号信息');
  const areaId = String(data.area_id ?? '').trim();
  if (!/^\d{1,9}$/.test(areaId) || Number(areaId) <= 0) throw new Error('官方接口未返回有效区服，请先在 BlaBlaLink 绑定或选择游戏账号。');
  const roleName = typeof data.role_name === 'string' ? data.role_name.slice(0,100) : '';
  const openId = await readOpenId();
  checkAbort(signal);
  return {areaId, roleName, openId};
}
function sameIdentity(left, right) {
  return left.areaId === right.areaId && left.openId === right.openId && left.roleName === right.roleName;
}
async function collectAccountData({request, readOpenId, identity, signal, onProgress = () => {}}) {
  onProgress('核对账号与区服…');
  const current = await readIdentity(request, readOpenId, signal);
  if (!sameIdentity(current, identity)) throw new Error('当前登录账号或区服已改变，请重新读取账号信息后确认。');
  const warnings = [];
  const body = {nikke_area_id:Number(identity.areaId)};
  if (identity.openId) body.intl_open_id = identity.openId;
  const optional = async (endpoint, requestBody, label) => {
    try { return requireSuccess(await request(endpoint, requestBody, signal), label); }
    catch (error) {
      checkAbort(signal);
      warnings.push(label + '未成功，本次预览会标明缺失字段。');
      return {};
    }
  };
  onProgress('读取昵称…');
  const basic = await optional('basicInfo', body, '读取基本资料');
  onProgress('读取同步器与研究等级…');
  const outpostResponse = await optional('outpostInfo', {nikke_area_id:Number(identity.areaId)}, '读取前哨资料');
  onProgress('读取已拥有角色…');
  const owned = requireSuccess(await request('characters', body, signal), '读取角色列表');
  if (!Array.isArray(owned.characters)) throw new Error('官方角色列表格式发生变化');
  const levels = new Map(owned.characters.map(item => [String(item?.name_code ?? '').trim(), item?.lv]));
  const nameCodes = [...levels.keys()].filter(Boolean);
  if (!nameCodes.length) throw new Error('当前账号没有返回角色，请核对游戏账号与区服。');
  onProgress('读取 ' + nameCodes.length + ' 名角色的详情…');
  const details = requireSuccess(await request('characterDetails', {...body, name_codes:nameCodes}, signal), '读取角色详情');
  if (!Array.isArray(details.character_details)) throw new Error('官方角色详情格式发生变化');
  const returned = new Set();
  for (const detail of details.character_details) {
    const code = String(detail?.name_code ?? '').trim();
    if (!nameCodes.includes(code) || returned.has(code)) throw new Error('官方角色详情含重复或不匹配的角色，请重新读取。');
    returned.add(code);
  }
  if (returned.size !== nameCodes.length) throw new Error('角色详情不完整（' + returned.size + '/' + nameCodes.length + '），请重新读取。');
  const nickname = basic.basic_info?.nickname;
  const account = toBlablaAccountExport(details, {
    levels,
    areaId:identity.areaId, profileName:typeof nickname === 'string' ? nickname.slice(0,100) : identity.roleName,
    outpost:outpostResponse.outpost_info, warnings,
  });
  onProgress('核对读取期间的登录账号…');
  const ending = await readIdentity(request, readOpenId, signal);
  if (!sameIdentity(ending, identity)) throw new Error('读取期间账号或区服发生变化，请重新确认账号再读取。');
  checkAbort(signal);
  return {...account, exportedAt:new Date().toISOString()};
}
// NIKKE Photos Plus · 公开主页查询与官方登录使用不同的请求通道。
async function publicRosters(link, signal, fetcher = fetch) {
  let url;
  try { url = new URL(link); }
  catch { throw new Error('请输入完整的 BlaBlaLink 个人主页链接'); }
  const token = url.searchParams.get('openid') || '';
  const raw = Buffer.from(token, 'base64').toString();
  const canonical = Buffer.from(raw).toString('base64');
  if (url.origin !== 'https://www.blablalink.com' || url.username || url.password ||
      !/^\/user\/?$/.test(url.pathname) || !/^29080-\d{1,24}$/.test(raw) ||
      canonical.replace(/=+$/, '') !== token.replace(/={1,2}$/, '')) {
    throw new Error('NIKKE 主页链接格式错误，请使用带 openid 的个人主页链接。');
  }
  const id = raw.slice(6);
  const endpoint = 'https://nikke-api.pages.dev/api/user/' + encodeURIComponent(canonical) + '/roster';
  const timeout = AbortSignal.timeout(75000);
  const combined = AbortSignal.any([timeout, signal]);
  let payload;
  try {
    const response = await fetcher(endpoint, {
      method: 'GET', credentials: 'omit', redirect: 'error', cache: 'no-store',
      headers: { Accept: 'application/json' }, signal: combined,
    });
    if (response.status === 404) throw new Error('未找到角色，请检查个人资料与妮姬列表是否公开。');
    if (response.status === 429) throw new Error('公开服务限流，请稍后再试。');
    if (!response.ok) throw new Error('公开查询失败（HTTP ' + response.status + '）');
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > 32 * 1024 * 1024) throw new Error('公开查询响应过大，已停止读取。');
      chunks.push(chunk);
    }
    // 保留 JSON 中超出安全整数范围的账号标识。
    payload = JSON.parse(Buffer.concat(chunks).toString(), (key, value, context) =>
      key === 'intlOpenId' && typeof value === 'number' ? context.source : value);
  } catch (error) {
    checkAbort(signal);
    if (timeout.aborted) throw new Error('公开查询超时，请稍后重试。');
    if (error instanceof TypeError || error instanceof SyntaxError) throw new Error('无法读取 nikke-api.pages.dev 返回的数据，请稍后重试。');
    throw error;
  }
  checkAbort(signal);
  if (String(payload?.intlOpenId ?? '').replace(/^29080-/, '') !== id) throw new Error('返回的账号与链接不一致，已停止更新。');
  if (!Array.isArray(payload.areas)) throw new Error('公开查询返回格式异常。');
  const areas = payload.areas.filter(area => area?.characters?.length);
  if (!areas.length) throw new Error('没有可读取的公开妮姬，请检查公开设置。');
  const seen = new Set();
  return areas.map(area => {
    const areaId = String(area.area);
    if (!/^\d{1,8}$/.test(areaId) || seen.has(areaId) || !Array.isArray(area.characters) || !Array.isArray(area.details)) {
      throw new Error('区服或角色列表异常。');
    }
    seen.add(areaId);
    const rows = new Map(area.characters.map(c => [String(c.name_code), c]));
    const codes = new Set();
    const details = area.details.map(detail => {
      const code = String(detail.name_code);
      if (!/^\d+$/.test(code) || codes.has(code) || !rows.has(code)) throw new Error('角色详情与列表不一致。');
      codes.add(code);
      const merged = { ...rows.get(code), ...detail };
      if (['skill1_lv', 'skill2_lv', 'ulti_skill_lv'].some(key => !Number.isInteger(Number(merged[key])) || merged[key] < 1 || merged[key] > 10)) {
        throw new Error('技能数据不完整，已停止更新。');
      }
      return merged;
    });
    if (rows.size !== area.characters.length || codes.size !== rows.size) throw new Error('角色详情不完整，已停止更新。');
    const levels = new Map([...rows].map(([code, c]) => [code, c.lv]));
    const account = toBlablaAccountExport({ character_details: details, state_effects: area.stateEffects }, {
      areaId, levels, outpost: area.outpost, profileName: 'BLA ' + areaId + ' · ' + id.slice(-4), warnings: [],
    });
    return { ...account, exportedAt: new Date().toISOString(), sourceUrl: 'https://www.blablalink.com/user?openid=' + encodeURIComponent(canonical) };
  });
}

module.exports = {publicRosters, WEB_URL, API_ORIGIN, ENDPOINTS, checkAbort, readIdentity, collectAccountData};
