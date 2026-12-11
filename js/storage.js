(function (global) {
  'use strict';

  const App = (global.TimeBlockApp = global.TimeBlockApp || {});
  const Constants = App.Constants;

  let itemsCache = [];
  let categoriesCache = Constants.DEFAULT_CATEGORIES.map((c) => Object.assign({}, c));
  let syncDebounceTimer = null;
  let syncListener = null;
  let syncState = {
    status: 'local', // 'local' | 'syncing' | 'synced' | 'error'
    message: '僅本機儲存',
    lastSyncedAt: null
  };

  function generateId() {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return global.crypto.randomUUID();
    }
    return `id_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function normalizeCategories(list) {
    if (!Array.isArray(list) || list.length === 0) {
      return Constants.DEFAULT_CATEGORIES.map((c) => Object.assign({}, c));
    }
    const seen = new Set();
    const out = [];
    for (const raw of list) {
      if (!raw) continue;
      const label = String(raw.label || raw.key || '').trim();
      if (!label) continue;
      const key = String(raw.key || label).trim();
      if (seen.has(key)) continue;
      seen.add(key);
      const color = /^#[0-9A-Fa-f]{6}$/.test(String(raw.color || ''))
        ? raw.color
        : Constants.PRESET_COLORS[out.length % Constants.PRESET_COLORS.length];
      out.push({ key, label, color });
    }
    return out.length ? out : Constants.DEFAULT_CATEGORIES.map((c) => Object.assign({}, c));
  }

  function normalizeItem(input, existingId, validCategories) {
    const cats = Array.isArray(validCategories) && validCategories.length ? validCategories : categoriesCache;
    const catKeys = new Set(cats.map((c) => c.key));
    const fallbackKey = cats[0] ? cats[0].key : '工作';
    const validCategory = catKeys.has(input.category) ? input.category : fallbackKey;

    const type = input.type === 'event' ? 'event' : 'task';
    const date = input.date ? String(input.date) : null;
    const startTime = input.startTime ? String(input.startTime) : null;
    const durationNum = Number(input.duration);
    const duration = !Number.isNaN(durationNum) && durationNum > 0 ? durationNum : Constants.DEFAULT_DURATION;

    const normalized = {
      id: existingId || input.id || generateId(),
      title: String(input.title || '').trim(),
      category: validCategory,
      type,
      date,
      startTime,
      duration,
      isCompleted: Boolean(input.isCompleted),
      notes: input.notes !== undefined && input.notes !== null ? String(input.notes) : ''
    };

    if (input.linkedId) {
      normalized.linkedId = String(input.linkedId);
    }
    if (input.isRolledOver) {
      normalized.isRolledOver = true;
    }
    if (input.rolledOverFrom) {
      normalized.rolledOverFrom = String(input.rolledOverFrom);
    }

    return normalized;
  }

  function emitSync(status, message) {
    syncState = {
      status,
      message,
      lastSyncedAt: status === 'synced' ? new Date().toISOString() : syncState.lastSyncedAt
    };
    if (typeof syncListener === 'function') {
      syncListener(Object.assign({}, syncState));
    }
  }

  function getGasUrl() {
    try {
      const saved = global.localStorage.getItem(Constants.GAS_URL_KEY);
      if (saved && saved.trim() && !saved.includes('YOUR_GAS_WEB_APP_URL')) {
        return saved.trim();
      }
    } catch (e) {
      // Ignore storage restrictions
    }
    return Constants.DEFAULT_GAS_URL;
  }

  function setGasUrl(url) {
    const cleaned = String(url || '').trim() || Constants.DEFAULT_GAS_URL;
    try {
      global.localStorage.setItem(Constants.GAS_URL_KEY, cleaned);
    } catch (e) {
      // Ignore storage restrictions
    }
    if (!isCloudConfigured(cleaned)) {
      emitSync('local', '僅本機儲存');
    }
    return cleaned;
  }

  function isCloudConfigured(url) {
    const target = url !== undefined ? url : getGasUrl();
    const trimmed = typeof target === 'string' ? target.trim() : '';
    return (
      /^https?:\/\//i.test(trimmed) &&
      !trimmed.includes('YOUR_GAS_WEB_APP_URL')
    );
  }

  function writeLocalCache(items, categories) {
    try {
      global.localStorage.setItem(Constants.STORAGE_KEY, JSON.stringify(items));
      global.localStorage.setItem(Constants.CATEGORIES_KEY, JSON.stringify(categories));
    } catch (e) {
      console.warn('localStorage write warning:', e);
    }
  }

  async function executeCloudPost(items, categories) {
    const url = getGasUrl();
    if (!isCloudConfigured(url) || typeof global.fetch !== 'function') {
      emitSync('local', '僅本機儲存');
      return false;
    }

    emitSync('syncing', '同步中...');
    try {
      const res = await global.fetch(url, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'syncAll',
          items,
          categories
        })
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      emitSync('synced', '已與 Google Sheets 同步');
      return true;
    } catch (err) {
      console.warn('Cloud POST sync failed:', err);
      emitSync('error', '同步失敗（已暫存本機）');
      return false;
    }
  }

  function scheduleCloudSync(immediate) {
    if (syncDebounceTimer) {
      global.clearTimeout(syncDebounceTimer);
      syncDebounceTimer = null;
    }

    if (!isCloudConfigured()) {
      emitSync('local', '僅本機儲存');
      return Promise.resolve(false);
    }

    if (immediate) {
      return executeCloudPost(itemsCache.slice(), categoriesCache.slice());
    }

    emitSync('syncing', '準備同步...');
    return new Promise((resolve) => {
      syncDebounceTimer = global.setTimeout(async () => {
        syncDebounceTimer = null;
        const ok = await executeCloudPost(itemsCache.slice(), categoriesCache.slice());
        resolve(ok);
      }, Constants.SYNC_DEBOUNCE_MS);
    });
  }

  /**
   * Synchronously read localStorage snapshot for 0ms initial render (Stale-While-Revalidate).
   */
  function loadLocalSnapshot(seedItemsFactory) {
    let rawCats = null;
    let rawItems = null;
    try {
      rawCats = global.localStorage.getItem(Constants.CATEGORIES_KEY);
      rawItems = global.localStorage.getItem(Constants.STORAGE_KEY);
    } catch (e) {
      // Ignore
    }

    if (rawCats === null) {
      categoriesCache = Constants.DEFAULT_CATEGORIES.map((c) => Object.assign({}, c));
    } else {
      try {
        categoriesCache = normalizeCategories(JSON.parse(rawCats));
      } catch (e) {
        categoriesCache = Constants.DEFAULT_CATEGORIES.map((c) => Object.assign({}, c));
      }
    }

    if (rawItems === null && typeof seedItemsFactory === 'function') {
      itemsCache = seedItemsFactory().map((item) => normalizeItem(item, item.id, categoriesCache));
    } else if (rawItems) {
      try {
        const parsed = JSON.parse(rawItems);
        itemsCache = Array.isArray(parsed)
          ? parsed.map((item) => normalizeItem(item, item.id, categoriesCache))
          : [];
      } catch (e) {
        itemsCache = [];
      }
    } else {
      itemsCache = [];
    }

    writeLocalCache(itemsCache, categoriesCache);
    emitSync(isCloudConfigured() ? 'syncing' : 'local', isCloudConfigured() ? '背景同步中...' : '僅本機儲存');

    return {
      items: itemsCache.slice(),
      categories: categoriesCache.slice()
    };
  }

  /**
   * Fetch latest items & categories from Google Apps Script (?action=getAll).
   */
  async function pullFromCloud() {
    const url = getGasUrl();
    if (!isCloudConfigured(url) || typeof global.fetch !== 'function') {
      emitSync('local', '僅本機儲存');
      return null;
    }

    emitSync('syncing', '同步中...');
    try {
      const separator = url.includes('?') ? '&' : '?';
      const res = await global.fetch(`${url}${separator}action=getAll`, {
        method: 'GET',
        redirect: 'follow'
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const json = await res.json();
      const payload = json && json.data && typeof json.data === 'object' ? json.data : json;

      let nextCats = categoriesCache.slice();
      if (payload && Array.isArray(payload.categories) && payload.categories.length > 0) {
        nextCats = normalizeCategories(payload.categories);
      }

      let rawCloudItems = null;
      if (Array.isArray(payload)) {
        rawCloudItems = payload;
      } else if (payload && Array.isArray(payload.items)) {
        rawCloudItems = payload.items;
      }

      if (rawCloudItems !== null) {
        categoriesCache = nextCats;
        itemsCache = rawCloudItems.map((it) => normalizeItem(it, it.id, categoriesCache));
        writeLocalCache(itemsCache, categoriesCache);
      }

      emitSync('synced', '已與 Google Sheets 同步');
      return {
        items: itemsCache.slice(),
        categories: categoriesCache.slice()
      };
    } catch (err) {
      console.warn('Cloud GET failed:', err);
      emitSync('error', '連線失敗（使用本機快取）');
      return null;
    }
  }

  const StorageService = {
    loadLocalSnapshot,
    pullFromCloud,

    setSyncListener(fn) {
      syncListener = fn;
      if (typeof fn === 'function') {
        fn(Object.assign({}, syncState));
      }
    },

    getSyncState() {
      return Object.assign({}, syncState);
    },

    getGasUrl,
    setGasUrl,
    isCloudConfigured,

    async pushToCloudNow() {
      return scheduleCloudSync(true);
    },

    async init(seedItemsFactory) {
      const snap = loadLocalSnapshot(seedItemsFactory);
      return snap.items;
    },

    async getAll() {
      return itemsCache.slice();
    },

    async getCategories() {
      return categoriesCache.slice();
    },

    async getById(id) {
      return itemsCache.find((item) => item.id === id) || null;
    },

    async saveState(items, categories, opts) {
      if (Array.isArray(categories)) {
        categoriesCache = normalizeCategories(categories);
      }
      if (Array.isArray(items)) {
        itemsCache = items.map((item) => normalizeItem(item, item.id, categoriesCache));
      }
      writeLocalCache(itemsCache, categoriesCache);
      scheduleCloudSync(Boolean(opts && opts.immediate));
      return {
        items: itemsCache.slice(),
        categories: categoriesCache.slice()
      };
    },

    async saveBatch(items, opts) {
      const res = await this.saveState(items, categoriesCache, opts);
      return res.items;
    },

    async saveCategories(categories, opts) {
      const res = await this.saveState(itemsCache, categories, opts);
      return res.categories;
    },

    async create(itemData) {
      const item = normalizeItem(itemData, null, categoriesCache);
      itemsCache = itemsCache.concat([item]);
      writeLocalCache(itemsCache, categoriesCache);
      scheduleCloudSync(false);
      return item;
    },

    async update(id, patch) {
      const index = itemsCache.findIndex((item) => item.id === id);
      if (index === -1) return null;
      const merged = Object.assign({}, itemsCache[index], patch);
      if (patch && patch.linkedId === null) {
        delete merged.linkedId;
      }
      const updated = normalizeItem(merged, id, categoriesCache);
      itemsCache = itemsCache.slice();
      itemsCache[index] = updated;
      writeLocalCache(itemsCache, categoriesCache);
      scheduleCloudSync(false);
      return updated;
    },

    async remove(id) {
      const prevLen = itemsCache.length;
      itemsCache = itemsCache.filter((item) => item.id !== id);
      if (itemsCache.length === prevLen) return false;
      writeLocalCache(itemsCache, categoriesCache);
      scheduleCloudSync(false);
      return true;
    },

    getTheme() {
      try {
        const saved = global.localStorage.getItem(Constants.THEME_KEY);
        if (saved === 'light' || saved === 'dark') return saved;
        if (global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches) {
          return 'dark';
        }
      } catch (e) {
        // Ignore storage restrictions
      }
      return 'light';
    },

    setTheme(theme) {
      const value = theme === 'dark' ? 'dark' : 'light';
      try {
        global.localStorage.setItem(Constants.THEME_KEY, value);
      } catch (e) {
        // Ignore storage restrictions
      }
      return value;
    }
  };

  App.StorageService = StorageService;
  global.StorageService = StorageService;
})(window);
