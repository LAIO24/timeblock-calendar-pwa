(function (global) {
  'use strict';

  const App = (global.TimeBlockApp = global.TimeBlockApp || {});
  const Constants = App.Constants;

  let overlayEl = null;
  let urlInput = null;
  let statusBadgeEl = null;
  let lastSyncEl = null;
  let initialized = false;
  let callbacks = {};

  function formatStatusLabel(syncState) {
    const s = syncState || {};
    if (s.status === 'synced') return '🟢 已與 Google Sheets 同步';
    if (s.status === 'syncing') return '🔄 同步中...';
    if (s.status === 'error') return '🟠 同步失敗（目前使用本機快取）';
    return '⚪ 本機儲存模式（尚未設定 GAS URL）';
  }

  function updateStatusDisplay(syncState) {
    if (!statusBadgeEl) return;
    statusBadgeEl.textContent = formatStatusLabel(syncState);
    if (lastSyncEl) {
      if (syncState && syncState.lastSyncedAt) {
        const d = new Date(syncState.lastSyncedAt);
        lastSyncEl.textContent = `上次同步：${d.toLocaleTimeString('zh-TW', { hour12: false })}`;
      } else {
        lastSyncEl.textContent = '開啟網頁會先以 localStorage 秒開，再背景向雲端更新';
      }
    }
  }

  function close() {
    if (overlayEl) overlayEl.classList.add('hidden');
  }

  function open(currentUrl, syncState) {
    if (!initialized) init({});
    urlInput.value = currentUrl || Constants.DEFAULT_GAS_URL;
    updateStatusDisplay(syncState);
    overlayEl.classList.remove('hidden');
    setTimeout(() => urlInput.focus(), 20);
  }

  function init(cbs) {
    callbacks = cbs || {};
    if (initialized) return;
    initialized = true;

    overlayEl = document.getElementById('cloud-modal');
    urlInput = document.getElementById('field-gas-url');
    statusBadgeEl = document.getElementById('cloud-modal-status');
    lastSyncEl = document.getElementById('cloud-modal-last-sync');

    document.getElementById('cloud-modal-close').addEventListener('click', close);
    document.getElementById('btn-cloud-cancel').addEventListener('click', close);

    overlayEl.addEventListener('click', (e) => {
      if (e.target === overlayEl) close();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && overlayEl && !overlayEl.classList.contains('hidden')) {
        close();
      }
    });

    document.getElementById('cloud-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const nextUrl = urlInput.value.trim() || Constants.DEFAULT_GAS_URL;
      if (typeof callbacks.onSaveAndPull === 'function') {
        callbacks.onSaveAndPull(nextUrl);
      }
      close();
    });

    document.getElementById('btn-cloud-push').addEventListener('click', () => {
      const nextUrl = urlInput.value.trim() || Constants.DEFAULT_GAS_URL;
      if (typeof callbacks.onPushNow === 'function') {
        callbacks.onPushNow(nextUrl);
      }
    });
  }

  App.CloudModal = {
    init,
    open,
    close,
    updateStatusDisplay
  };
})(window);
