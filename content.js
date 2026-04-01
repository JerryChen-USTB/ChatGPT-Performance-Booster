// ============================================
// ChatGPT Performance Booster — Content Script
// 核心优化引擎
// ============================================

(function () {
  'use strict';

  // 防止重复注入
  if (window.__CPB_INITIALIZED__) return;
  window.__CPB_INITIALIZED__ = true;

  // ==========================================
  // 配置
  // ==========================================
  let config = {
    enabled: true,
    level: 'medium',
    autoClean: true,
    cleanThreshold: 10,
    showStats: true
  };

  // ==========================================
  // 状态
  // ==========================================
  const state = {
    messageCount: 0,
    simplifiedCount: 0,
    optimizedCount: 0,
    originalContents: new Map(),  // 保存被简化消息的原始内容
    visibleMessages: new Set(),
    observer: null,
    intersectionObserver: null,
    mutationObserver: null,
    statsBadge: null,
    statsInterval: null,
    initialized: false
  };

  // ==========================================
  // 选择器 — 自适应检测（适应 ChatGPT 频繁的 DOM 变更）
  // ==========================================
  const SELECTOR_CANDIDATES = {
    messageTurn: [
      '[data-testid^="conversation-turn-"]',
      'article[data-testid]',
      '[class*="ConversationItem"]',
      'main [class*="group"]',
      'main > div > div > div > div[class]'
    ],
    conversationContainer: [
      '[class*="react-scroll-to-bottom"]',
      '[class*="overflow-y-auto"]',
      'main [role="presentation"]',
      'main > div > div'
    ],
    inputArea: [
      '#prompt-textarea',
      '[id*="prompt"]',
      'textarea[placeholder]',
      '[contenteditable="true"]'
    ],
    inputForm: ['form'],
    codeBlock: ['pre code', 'pre[class*="code"]'],
    thinkingBlock: [
      '[class*="thinking"]',
      '[class*="thought"]',
      'details summary',
      '[class*="reasoning"]'
    ],
    markdownContent: [
      '.markdown',
      '[class*="markdown"]',
      '[class*="prose"]',
      '.text-message'
    ],
  };

  // 运行时检测到的选择器
  const SELECTORS = {};

  /**
   * 自适应选择器检测
   * 对每个选择器类别，尝试所有候选选择器，使用第一个匹配到元素的
   */
  function detectSelectors() {
    for (const [key, candidates] of Object.entries(SELECTOR_CANDIDATES)) {
      SELECTORS[key] = candidates[0]; // 默认使用第一个
      for (const selector of candidates) {
        try {
          if (document.querySelector(selector)) {
            SELECTORS[key] = selector;
            break;
          }
        } catch (e) {
          // 选择器语法无效，跳过
        }
      }
    }
    log('选择器检测完成:', SELECTORS);
  }

  // ==========================================
  // 工具函数
  // ==========================================
  function log(...args) {
    console.log('%c[CPB]', 'color: #34d399; font-weight: bold;', ...args);
  }

  function debounce(fn, delay) {
    let timer;
    return function (...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), delay);
    };
  }

  function throttle(fn, limit) {
    let inThrottle;
    return function (...args) {
      if (!inThrottle) {
        fn.apply(this, args);
        inThrottle = true;
        setTimeout(() => inThrottle = false, limit);
      }
    };
  }

  function countDOMNodes(root = document.body) {
    return root.getElementsByTagName('*').length;
  }

  // ==========================================
  // 核心优化器
  // ==========================================

  /**
   * 初始化 IntersectionObserver
   * 追踪哪些消息当前在视口内/外
   */
  function initIntersectionObserver() {
    if (state.intersectionObserver) {
      state.intersectionObserver.disconnect();
    }

    state.intersectionObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach(entry => {
          const el = entry.target;
          if (entry.isIntersecting) {
            el.classList.add('cpb-visible');
            state.visibleMessages.add(el);
            // 如果这条消息之前被简化了，恢复它
            restoreMessage(el);
          } else {
            el.classList.remove('cpb-visible');
            state.visibleMessages.delete(el);
          }
        });

        // 在视口变化后进行延迟优化
        if (config.autoClean && config.level !== 'light') {
          debouncedOptimize();
        }
      },
      {
        // 视口上下各扩展 200px 的缓冲区
        rootMargin: '200px 0px 200px 0px',
        threshold: 0
      }
    );

    // 观察所有已有消息
    observeAllMessages();
  }

  /**
   * 观察所有消息元素
   */
  function observeAllMessages() {
    const messages = document.querySelectorAll(SELECTORS.messageTurn);
    state.messageCount = messages.length;

    messages.forEach(msg => {
      if (state.intersectionObserver) {
        state.intersectionObserver.observe(msg);
      }
    });
  }

  /**
   * 初始化 MutationObserver
   * 监听新消息的添加
   */
  function initMutationObserver() {
    if (state.mutationObserver) {
      state.mutationObserver.disconnect();
    }

    const targetNode = document.querySelector(SELECTORS.conversationContainer)
      || document.querySelector('main')
      || document.body;

    state.mutationObserver = new MutationObserver(
      throttle((mutations) => {
        let hasNewMessages = false;

        for (const mutation of mutations) {
          if (mutation.type === 'childList' && mutation.addedNodes.length > 0) {
            for (const node of mutation.addedNodes) {
              if (node.nodeType === Node.ELEMENT_NODE) {
                // 检查是否是新消息或包含新消息
                const newMessages = node.matches?.(SELECTORS.messageTurn)
                  ? [node]
                  : node.querySelectorAll?.(SELECTORS.messageTurn) || [];

                if (newMessages.length > 0) {
                  hasNewMessages = true;
                  newMessages.forEach(msg => {
                    if (state.intersectionObserver) {
                      state.intersectionObserver.observe(msg);
                    }
                  });
                }
              }
            }
          }
        }

        if (hasNewMessages) {
          state.messageCount = document.querySelectorAll(SELECTORS.messageTurn).length;
          log(`检测到新消息，当前共 ${state.messageCount} 条`);

          // 如果消息数超过阈值，触发优化
          if (config.autoClean && state.messageCount > config.cleanThreshold) {
            debouncedOptimize();
          }

          updateStatsBadge();
        }
      }, 500)
    );

    state.mutationObserver.observe(targetNode, {
      childList: true,
      subtree: true
    });
  }

  /**
   * 执行离屏消息优化
   */
  function optimizeOffscreenMessages() {
    if (!config.enabled) return;

    const messages = document.querySelectorAll(SELECTORS.messageTurn);
    const totalMessages = messages.length;

    if (totalMessages <= config.cleanThreshold) return;

    let optimizedCount = 0;

    messages.forEach((msg, index) => {
      // 跳过最后几条消息（当前对话上下文）
      const isRecent = index >= totalMessages - 3;
      // 跳过当前可见的消息
      const isVisible = state.visibleMessages.has(msg);

      if (!isRecent && !isVisible && !msg.classList.contains('cpb-simplified')) {
        if (config.level === 'aggressive') {
          simplifyMessage(msg);
        }
        optimizedCount++;
      }
    });

    state.optimizedCount = optimizedCount;
    log(`已优化 ${optimizedCount} 条离屏消息`);
    updateStatsBadge();
  }

  const debouncedOptimize = debounce(optimizeOffscreenMessages, 1000);

  /**
   * 简化消息 — 将消息的重度 DOM 替换为纯文本
   * （仅在 aggressive 模式下启用）
   */
  function simplifyMessage(msgElement) {
    // 如果已经简化过，跳过
    if (state.originalContents.has(msgElement)) return;

    // 找到消息内部的 markdown 内容区域
    const markdownEl = msgElement.querySelector(SELECTORS.markdownContent);
    if (!markdownEl) return;

    // 保存原始 HTML
    state.originalContents.set(msgElement, {
      html: markdownEl.innerHTML,
      parent: markdownEl
    });

    // 获取纯文本摘要（最多 100 字符）
    const textContent = markdownEl.textContent || '';
    const summary = textContent.substring(0, 100).trim();

    // 替换为轻量占位符
    markdownEl.innerHTML = `<div class="cpb-placeholder" title="点击恢复完整内容">📄 ${summary}${textContent.length > 100 ? '...' : ''}</div>`;

    // 添加点击恢复事件
    const placeholder = markdownEl.querySelector('.cpb-placeholder');
    if (placeholder) {
      placeholder.addEventListener('click', () => restoreMessage(msgElement), { once: true });
    }

    msgElement.classList.add('cpb-simplified');
    state.simplifiedCount++;
  }

  /**
   * 恢复被简化的消息
   */
  function restoreMessage(msgElement) {
    const saved = state.originalContents.get(msgElement);
    if (!saved) return;

    saved.parent.innerHTML = saved.html;
    msgElement.classList.remove('cpb-simplified');
    state.originalContents.delete(msgElement);
    state.simplifiedCount--;
  }

  /**
   * 优化输入区域
   */
  function optimizeInputArea() {
    const inputEl = document.querySelector(SELECTORS.inputArea);
    if (!inputEl) return;

    // 找到输入框的表单容器
    const formEl = inputEl.closest(SELECTORS.inputForm);
    if (formEl && !formEl.classList.contains('cpb-input-isolated')) {
      formEl.classList.add('cpb-input-isolated');
      log('输入区域已隔离');
    }

    // 对对话容器应用 containment
    const conversationEl = document.querySelector(SELECTORS.conversationContainer);
    if (conversationEl && !conversationEl.classList.contains('cpb-conversation-contained')) {
      conversationEl.classList.add('cpb-conversation-contained');
      log('对话容器已应用 containment');
    }
  }

  /**
   * 一键深度清理
   */
  function forceClean() {
    const messages = document.querySelectorAll(SELECTORS.messageTurn);
    const totalMessages = messages.length;
    let cleaned = 0;

    messages.forEach((msg, index) => {
      const isRecent = index >= totalMessages - 3;
      const isVisible = state.visibleMessages.has(msg);

      if (!isRecent && !isVisible) {
        simplifyMessage(msg);
        cleaned++;
      }
    });

    log(`深度清理完成：简化了 ${cleaned} 条消息`);
    updateStatsBadge();
    return cleaned;
  }

  // ==========================================
  // 性能统计浮标
  // ==========================================

  function createStatsBadge() {
    if (state.statsBadge) return;

    const badge = document.createElement('div');
    badge.className = 'cpb-stats-badge';
    badge.id = 'cpb-stats-badge';
    badge.innerHTML = `
      <div class="cpb-stats-line">
        <span class="cpb-dot cpb-dot-green"></span>
        <span id="cpb-stats-text">CPB: 初始化中...</span>
      </div>
    `;
    document.body.appendChild(badge);
    state.statsBadge = badge;
  }

  function updateStatsBadge() {
    if (!config.showStats || !state.statsBadge) return;

    const totalNodes = countDOMNodes();
    const messages = document.querySelectorAll(SELECTORS.messageTurn).length;

    // 根据 DOM 节点数决定颜色
    let dotClass = 'cpb-dot-green';
    let statusText = '流畅';
    if (totalNodes > 15000) {
      dotClass = 'cpb-dot-red';
      statusText = '较重';
    } else if (totalNodes > 8000) {
      dotClass = 'cpb-dot-yellow';
      statusText = '中等';
    }

    const textEl = state.statsBadge.querySelector('#cpb-stats-text');
    const dotEl = state.statsBadge.querySelector('.cpb-dot');

    if (textEl) {
      textEl.textContent = `${statusText} | 消息: ${messages} | DOM: ${totalNodes.toLocaleString()}`;
    }
    if (dotEl) {
      dotEl.className = `cpb-dot ${dotClass}`;
    }
  }

  function removeStatsBadge() {
    if (state.statsBadge) {
      state.statsBadge.remove();
      state.statsBadge = null;
    }
  }

  // ==========================================
  // 消息监听
  // ==========================================

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    switch (message.type) {
      case 'CONFIG_UPDATED':
        config = { ...config, ...message.config };
        applyConfig();
        sendResponse({ success: true });
        break;

      case 'GET_STATS':
        sendResponse({
          messageCount: document.querySelectorAll(SELECTORS.messageTurn).length,
          domNodes: countDOMNodes(),
          simplifiedCount: state.simplifiedCount,
          optimizedCount: state.optimizedCount,
          enabled: config.enabled,
          level: config.level
        });
        break;

      case 'FORCE_CLEAN':
        const cleaned = forceClean();
        sendResponse({
          success: true,
          cleaned,
          domNodes: countDOMNodes()
        });
        break;
    }
    return true;
  });

  // ==========================================
  // 配置应用
  // ==========================================

  function applyConfig() {
    if (config.enabled) {
      initIntersectionObserver();
      initMutationObserver();
      optimizeInputArea();

      if (config.showStats) {
        createStatsBadge();
        updateStatsBadge();
      } else {
        removeStatsBadge();
      }
    } else {
      // 禁用时清理所有优化
      if (state.intersectionObserver) {
        state.intersectionObserver.disconnect();
      }
      if (state.mutationObserver) {
        state.mutationObserver.disconnect();
      }
      // 恢复所有被简化的消息
      state.originalContents.forEach((saved, msgEl) => {
        restoreMessage(msgEl);
      });
      removeStatsBadge();

      // 移除所有 CPB 相关的 class
      document.querySelectorAll('.cpb-visible, .cpb-simplified, .cpb-input-isolated, .cpb-conversation-contained').forEach(el => {
        el.classList.remove('cpb-visible', 'cpb-simplified', 'cpb-input-isolated', 'cpb-conversation-contained');
      });
    }
  }

  // ==========================================
  // 初始化
  // ==========================================

  function init() {
    if (state.initialized) return;

    log('ChatGPT Performance Booster 正在初始化...');

    // 自适应检测 DOM 选择器
    detectSelectors();

    // 加载配置
    chrome.runtime.sendMessage({ type: 'GET_CONFIG' }, (response) => {
      if (response) {
        config = { ...config, ...response };
      }
      applyConfig();
      state.initialized = true;
      log('初始化完成', config);
    });

    // 定期更新统计信息
    state.statsInterval = setInterval(() => {
      if (config.showStats && config.enabled) {
        updateStatsBadge();
      }
    }, 5000);
  }

  // 等待页面加载完成
  function waitForChatGPT() {
    // 检查 ChatGPT 主界面是否已加载
    const checkInterval = setInterval(() => {
      const mainEl = document.querySelector('main');
      if (mainEl) {
        clearInterval(checkInterval);
        // 再等一会让 React 完成渲染
        setTimeout(init, 1000);
      }
    }, 500);

    // 超时保护：最多等 15 秒
    setTimeout(() => {
      clearInterval(checkInterval);
      if (!state.initialized) {
        init();
      }
    }, 15000);
  }

  // ChatGPT 是 SPA，需要监听路由变化
  // 当用户切换对话时重新初始化
  let lastUrl = location.href;
  const urlObserver = new MutationObserver(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      log('检测到路由变化，重新初始化...');

      // 清理旧状态
      state.originalContents.clear();
      state.visibleMessages.clear();
      state.simplifiedCount = 0;
      state.optimizedCount = 0;
      state.messageCount = 0;
      state.initialized = false;

      // 重新初始化
      setTimeout(init, 1500);
    }
  });
  urlObserver.observe(document.body, { childList: true, subtree: true });

  // 启动
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', waitForChatGPT);
  } else {
    waitForChatGPT();
  }

})();
