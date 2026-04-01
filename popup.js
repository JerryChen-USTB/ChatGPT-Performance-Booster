// ============================================
// ChatGPT Performance Booster — Popup Script
// ============================================

document.addEventListener('DOMContentLoaded', () => {
  // DOM 元素
  const mainToggle = document.getElementById('main-toggle');
  const levelBtns = document.querySelectorAll('.level-btn');
  const autoCleanToggle = document.getElementById('auto-clean');
  const showStatsToggle = document.getElementById('show-stats');
  const thresholdValue = document.getElementById('threshold-value');
  const thresholdDec = document.getElementById('threshold-dec');
  const thresholdInc = document.getElementById('threshold-inc');
  const forceCleanBtn = document.getElementById('force-clean-btn');
  const refreshStatsBtn = document.getElementById('refresh-stats-btn');

  // 统计显示元素
  const statMessages = document.getElementById('stat-messages');
  const statDom = document.getElementById('stat-dom');
  const statOptimized = document.getElementById('stat-optimized');
  const statStatus = document.getElementById('stat-status');

  let currentConfig = {};

  // ---- 加载配置 ----
  function loadConfig() {
    chrome.runtime.sendMessage({ type: 'GET_CONFIG' }, (config) => {
      if (!config) return;
      currentConfig = config;

      mainToggle.checked = config.enabled;
      autoCleanToggle.checked = config.autoClean;
      showStatsToggle.checked = config.showStats;
      thresholdValue.textContent = config.cleanThreshold;

      // 更新级别按钮
      levelBtns.forEach(btn => {
        btn.classList.toggle('active', btn.dataset.level === config.level);
      });

      // 更新禁用状态
      document.body.classList.toggle('disabled', !config.enabled);
    });
  }

  // ---- 保存配置 ----
  function saveConfig() {
    chrome.runtime.sendMessage({
      type: 'SET_CONFIG',
      config: currentConfig
    });
  }

  // ---- 刷新统计 ----
  function refreshStats() {
    chrome.runtime.sendMessage({ type: 'GET_STATS' }, (stats) => {
      if (!stats || stats.error) {
        statMessages.textContent = '—';
        statDom.textContent = '—';
        statOptimized.textContent = '—';
        statStatus.textContent = 'N/A';
        statStatus.style.color = '#666';
        return;
      }

      statMessages.textContent = stats.messageCount || 0;
      statDom.textContent = formatNumber(stats.domNodes || 0);
      statOptimized.textContent = stats.simplifiedCount || 0;

      // 状态判断
      const domCount = stats.domNodes || 0;
      if (domCount > 15000) {
        statStatus.textContent = '⚠️ 较重';
        statStatus.style.color = '#f87171';
      } else if (domCount > 8000) {
        statStatus.textContent = '⚡ 中等';
        statStatus.style.color = '#fbbf24';
      } else {
        statStatus.textContent = '✅ 流畅';
        statStatus.style.color = '#34d399';
      }
    });
  }

  function formatNumber(num) {
    if (num >= 10000) {
      return (num / 1000).toFixed(1) + 'k';
    }
    return num.toLocaleString();
  }

  // ---- 事件绑定 ----

  // 主开关
  mainToggle.addEventListener('change', () => {
    currentConfig.enabled = mainToggle.checked;
    document.body.classList.toggle('disabled', !mainToggle.checked);
    saveConfig();
  });

  // 优化级别
  levelBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      levelBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentConfig.level = btn.dataset.level;
      saveConfig();
    });
  });

  // 自动优化
  autoCleanToggle.addEventListener('change', () => {
    currentConfig.autoClean = autoCleanToggle.checked;
    saveConfig();
  });

  // 显示浮标
  showStatsToggle.addEventListener('change', () => {
    currentConfig.showStats = showStatsToggle.checked;
    saveConfig();
  });

  // 阈值调节
  thresholdDec.addEventListener('click', () => {
    const val = Math.max(3, (currentConfig.cleanThreshold || 10) - 1);
    currentConfig.cleanThreshold = val;
    thresholdValue.textContent = val;
    saveConfig();
  });

  thresholdInc.addEventListener('click', () => {
    const val = Math.min(50, (currentConfig.cleanThreshold || 10) + 1);
    currentConfig.cleanThreshold = val;
    thresholdValue.textContent = val;
    saveConfig();
  });

  // 一键清理
  forceCleanBtn.addEventListener('click', () => {
    forceCleanBtn.disabled = true;
    forceCleanBtn.innerHTML = '<span>⏳</span> 清理中...';

    chrome.runtime.sendMessage({ type: 'FORCE_CLEAN' }, (response) => {
      if (response && response.success) {
        forceCleanBtn.innerHTML = `<span>✅</span> 已清理 ${response.cleaned} 条`;
        setTimeout(() => {
          forceCleanBtn.innerHTML = '<span>🧹</span> 一键深度清理';
          forceCleanBtn.disabled = false;
        }, 2000);
        refreshStats();
      } else {
        forceCleanBtn.innerHTML = '<span>❌</span> 清理失败';
        setTimeout(() => {
          forceCleanBtn.innerHTML = '<span>🧹</span> 一键深度清理';
          forceCleanBtn.disabled = false;
        }, 2000);
      }
    });
  });

  // 刷新统计
  refreshStatsBtn.addEventListener('click', refreshStats);

  // ---- 初始化 ----
  loadConfig();
  refreshStats();
});
