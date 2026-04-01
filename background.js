// ChatGPT Performance Booster — Background Service Worker

const DEFAULT_CONFIG = {
  enabled: true,
  level: 'medium',        // 'light' | 'medium' | 'aggressive'
  autoClean: true,
  cleanThreshold: 10,     // 超过多少条消息开始优化
  showStats: true
};

// 初始化默认配置
chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get('config', (result) => {
    if (!result.config) {
      chrome.storage.local.set({ config: DEFAULT_CONFIG });
    }
  });
});

// 监听来自 content script 和 popup 的消息
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  switch (message.type) {
    case 'GET_CONFIG':
      chrome.storage.local.get('config', (result) => {
        sendResponse(result.config || DEFAULT_CONFIG);
      });
      return true; // 异步响应

    case 'SET_CONFIG':
      chrome.storage.local.set({ config: message.config }, () => {
        // 通知所有 ChatGPT 标签页配置已更新
        chrome.tabs.query({ url: ['https://chatgpt.com/*', 'https://chat.openai.com/*'] }, (tabs) => {
          tabs.forEach(tab => {
            chrome.tabs.sendMessage(tab.id, { type: 'CONFIG_UPDATED', config: message.config });
          });
        });
        sendResponse({ success: true });
      });
      return true;

    case 'GET_STATS':
      // 转发给 content script
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (tabs[0]) {
          chrome.tabs.sendMessage(tabs[0].id, { type: 'GET_STATS' }, (response) => {
            sendResponse(response || { error: 'No response from content script' });
          });
        } else {
          sendResponse({ error: 'No active tab' });
        }
      });
      return true;

    case 'FORCE_CLEAN':
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (tabs[0]) {
          chrome.tabs.sendMessage(tabs[0].id, { type: 'FORCE_CLEAN' }, (response) => {
            sendResponse(response || { error: 'No response' });
          });
        }
      });
      return true;
  }
});
