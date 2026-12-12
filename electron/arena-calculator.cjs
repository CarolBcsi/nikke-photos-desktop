'use strict';

const { shell } = require('electron');
const { createEmbeddedWeb, registerEmbeddedWeb, isWebUrl } = require('./embedded-web.cjs');

const ARENA_URL = 'https://nikke.top/';
const ARENA_PARTITION = 'persist:nikke-arena-calculator';
const ARENA_ORIGINS = new Set([new URL(ARENA_URL).origin, 'https://www.nikke.top']);

function createArenaCalculator(options) {
  const service = createEmbeddedWeb({
    ...options, url: ARENA_URL, partition: ARENA_PARTITION,
    allowUrl: url => isWebUrl(url) && ARENA_ORIGINS.has(new URL(url).origin),
    messages: {
      navigation: '此链接指向其他网站，请使用浏览器访问。',
      load: '竞技场充能计算器加载失败，请检查网络后刷新，或用浏览器打开。',
      crash: '网页已停止运行，请点击返回计算器首页重新打开。',
    },
  });
  return { ...service, openExternal: () => shell.openExternal(ARENA_URL) };
}

function registerArenaCalculator(options) {
  registerEmbeddedWeb({ ...options, channel: 'arena-calculator' });
}

module.exports = { ARENA_URL, ARENA_PARTITION, createArenaCalculator, registerArenaCalculator };
