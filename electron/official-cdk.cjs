'use strict';

const { createEmbeddedWeb, registerEmbeddedWeb } = require('./embedded-web.cjs');
const OFFICIAL_CDK_URL = 'https://nikke.qq.com/act/a20251103cdk/index.html?darkmode=0';

function createOfficialCdk(options) {
  return createEmbeddedWeb({
    ...options, url: OFFICIAL_CDK_URL, partition: 'persist:nikke-official-cdk',
    messages: {
      navigation: '此跳转需要外部应用，请使用官方页面的网页登录。',
      load: '官方兑换页面加载失败，请检查网络后刷新。',
      crash: '网页已停止运行，请点击返回兑换首页重新打开。',
    },
  });
}

function registerOfficialCdk(options) {
  registerEmbeddedWeb({ ...options, channel: 'official-cdk' });
}

module.exports = { OFFICIAL_CDK_URL, createOfficialCdk, registerOfficialCdk };
