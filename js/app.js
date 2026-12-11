(function (global) {
  'use strict';

  const AppNS = (global.TimeBlockApp = global.TimeBlockApp || {});
  const Constants = AppNS.Constants;
  const DateUtils = AppNS.DateUtils;
  const NlpParser = AppNS.NlpParser;
  const StorageService = AppNS.StorageService;
  const CalendarView = AppNS.CalendarView;
  const TodoSidebar = AppNS.TodoSidebar;
  const Modal = AppNS.Modal;
  const CategoryModal = AppNS.CategoryModal;
  const CloudModal = AppNS.CloudModal;

  const state = {
    items: [],
    categories: Constants.DEFAULT_CATEGORIES.map((c) => Object.assign({}, c)),
    currentView: 'day', // 'day' | 'week' | 'month'
    selectedDate: DateUtils.getTodayStr(),
    activeCategory: '全部',
    theme: 'light',
    isSidebarOpen: false,
    syncState: { status: 'local', message: '僅本機儲存', lastSyncedAt: null }
  };

  let dom = {};

  function showToast(message) {
    if (!dom.toastContainer) return;
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    dom.toastContainer.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('is-visible'));
    setTimeout(() => {
      toast.classList.remove('is-visible');
      setTimeout(() => {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      }, 220);
    }, 2800);
  }

  function applyTheme(theme) {
    state.theme = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', state.theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', state.theme === 'dark' ? '#131416' : '#FFFFFF');
    }
    StorageService.setTheme(state.theme);
  }

  function toggleSidebar(open) {
    state.isSidebarOpen = typeof open === 'boolean' ? open : !state.isSidebarOpen;
    dom.todoSidebar.classList.toggle('is-open', state.isSidebarOpen);
    dom.sidebarBackdrop.classList.toggle('hidden', !state.isSidebarOpen);
  }

  function renderSyncStatusUI(syncState) {
    state.syncState = syncState;
    if (dom.cloudStatusDot && dom.cloudStatusText) {
      let dot = '⚪';
      let text = '本機模式';
      if (syncState.status === 'synced') {
        dot = '🟢';
        text = '已同步';
      } else if (syncState.status === 'syncing') {
        dot = '🔄';
        text = '同步中...';
      } else if (syncState.status === 'error') {
        dot = '🟠';
        text = '離線快取';
      }
      dom.cloudStatusDot.textContent = dot;
      dom.cloudStatusText.textContent = text;
      dom.cloudBtn.title = `${syncState.message || text}（點擊設定 Google Sheets URL）`;
    }
    if (CloudModal && typeof CloudModal.updateStatusDisplay === 'function') {
      CloudModal.updateStatusDisplay(syncState);
    }
  }

  function updatePeriodTitle() {
    const d = DateUtils.parseDate(state.selectedDate);
    const year = d.getFullYear();
    const month = d.getMonth() + 1;
    const day = d.getDate();
    const weekNum = DateUtils.getISOWeekNumber(state.selectedDate);

    if (state.currentView === 'day') {
      dom.periodTitle.textContent = `${year} 年 ${month} 月 ${day} 日 · 第 ${weekNum} 週`;
    } else {
      dom.periodTitle.textContent = `${year} 年 ${month} 月 · 第 ${weekNum} 週`;
    }
  }

  function renderViewSwitcher() {
    dom.viewBtns.forEach((btn) => {
      const isActive = btn.dataset.view === state.currentView;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
    });
  }

  function renderCategoryBar() {
    if (
      state.activeCategory !== '全部' &&
      !state.categories.some((c) => c.key === state.activeCategory)
    ) {
      state.activeCategory = '全部';
    }

    const chips = [{ key: '全部', label: '全部', color: null }].concat(state.categories);
    const chipsHtml = chips
      .map((cat) => {
        const isActive = state.activeCategory === cat.key;
        const dotHtml = cat.color
          ? `<span class="cat-dot" style="background:${DateUtils.escapeHtml(cat.color)}"></span>`
          : '';
        return `
          <button
            type="button"
            class="cat-filter-btn${isActive ? ' active' : ''}"
            data-category="${DateUtils.escapeHtml(cat.key)}"
            ${cat.color ? `style="--cat-color:${DateUtils.escapeHtml(cat.color)};"` : ''}
          >
            ${dotHtml}
            <span>${DateUtils.escapeHtml(cat.label)}</span>
          </button>
        `;
      })
      .join('');

    dom.categoryBar.innerHTML = `
      ${chipsHtml}
      <button type="button" id="btn-manage-categories" class="btn-manage-cats" title="新增、編輯或刪除分類標籤">
        + 管理標籤
      </button>
    `;

    dom.categoryBar.querySelectorAll('.cat-filter-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeCategory = btn.dataset.category;
        renderAll();
      });
    });

    const manageBtn = dom.categoryBar.querySelector('#btn-manage-categories');
    if (manageBtn) {
      manageBtn.addEventListener('click', () => {
        CategoryModal.open(state.categories, state.items);
      });
    }
  }

  function getFilteredItems() {
    if (state.activeCategory === '全部') return state.items;
    return state.items.filter((item) => item.category === state.activeCategory);
  }

  function updateMobileBadge() {
    const remaining = state.items.filter(
      (item) =>
        item.type === 'task' &&
        !item.isCompleted &&
        (item.date === state.selectedDate || item.date === null)
    ).length;
    if (!dom.mobileBadge) return;
    dom.mobileBadge.textContent = String(remaining);
    dom.mobileBadge.classList.toggle('hidden', remaining === 0);
  }

  function getDefaultCategoryKey() {
    if (
      state.activeCategory !== '全部' &&
      state.categories.some((c) => c.key === state.activeCategory)
    ) {
      return state.activeCategory;
    }
    return state.categories[0] ? state.categories[0].key : '工作';
  }

  function renderCalendar() {
    const filtered = getFilteredItems();
    const events = filtered.filter((item) => item.type === 'event');

    CalendarView.render(dom.calendarContainer, {
      view: state.currentView,
      selectedDate: state.selectedDate,
      events,
      categories: state.categories,
      onSelectDate: (dateStr) => {
        state.selectedDate = dateStr;
        checkAndApplyRollover({ silent: true }).then(() => renderAll());
      },
      onJumpToDay: (dateStr) => {
        state.selectedDate = dateStr;
        state.currentView = 'day';
        checkAndApplyRollover({ silent: true }).then(() => renderAll());
      },
      onCreateEvent: (prefill) => {
        Modal.open({
          modalTitle: '新增時間箱行程',
          categories: state.categories,
          defaultDate: prefill.date || state.selectedDate,
          defaultStartTime: prefill.startTime || '09:00',
          defaultDuration: prefill.duration || Constants.DEFAULT_DURATION,
          allDay: prefill.startTime === null,
          defaultCategory: getDefaultCategoryKey()
        });
      },
      onEditItem: (item) => {
        Modal.open({ item, categories: state.categories });
      },
      onToggleComplete: handleToggleComplete,
      onMoveEvent: handleMoveEvent,
      onResizeEvent: handleResizeEvent,
      onDropTodo: handleDropTodoOnCalendar
    });
  }

  function renderSidebar() {
    const filtered = getFilteredItems();
    const tasks = filtered.filter((item) => item.type === 'task');
    const todayTasks = tasks.filter((t) => t.date === state.selectedDate);
    const inboxTasks = tasks.filter((t) => t.date === null);

    TodoSidebar.render(dom.todoSidebar, {
      selectedDate: state.selectedDate,
      activeCategory: state.activeCategory,
      categories: state.categories,
      todayTasks,
      inboxTasks,
      onQuickAdd: handleQuickAddTask,
      onToggleComplete: handleToggleComplete,
      onQuickSchedule: handleQuickScheduleTask,
      onEditItem: (item) => Modal.open({ item, categories: state.categories }),
      onDeleteItem: handleDeleteItem,
      onCloseMobileSidebar: () => toggleSidebar(false)
    });
  }

  function renderAll() {
    updatePeriodTitle();
    renderViewSwitcher();
    renderCategoryBar();
    updateMobileBadge();
    renderCalendar();
    renderSidebar();
    updateNlpPreview();
  }

  /* ==================== AUTO-ROLLOVER ==================== */

  async function checkAndApplyRollover(opts) {
    const todayStr = DateUtils.getTodayStr();
    const { items: nextItems, rolledOverCount } = DateUtils.applyAutoRollover(state.items, todayStr);
    if (rolledOverCount > 0) {
      const saved = await StorageService.saveState(nextItems, state.categories);
      state.items = saved.items;
      if (!opts || !opts.silent) {
        showToast(`已自動順延 ${rolledOverCount} 筆昨日未完成待辦至今天`);
      }
      return rolledOverCount;
    }
    return 0;
  }

  /* ==================== NATURAL LANGUAGE QUICK ADD ==================== */

  function updateNlpPreview() {
    if (!dom.nlpInput || !dom.nlpPreview) return;
    const text = dom.nlpInput.value.trim();
    if (!text) {
      dom.nlpPreview.classList.add('hidden');
      dom.nlpPreview.textContent = '';
      return;
    }
    const parsed = NlpParser.parse(text, {
      todayStr: DateUtils.getTodayStr(),
      categories: state.categories,
      DateUtils
    });
    if (!parsed) {
      dom.nlpPreview.classList.add('hidden');
      return;
    }
    dom.nlpPreview.textContent = parsed.previewText;
    dom.nlpPreview.classList.remove('hidden');
  }

  async function handleNlpSubmit() {
    const raw = dom.nlpInput.value.trim();
    if (!raw) return;

    const parsed = NlpParser.parse(raw, {
      todayStr: DateUtils.getTodayStr(),
      categories: state.categories,
      DateUtils
    });
    if (!parsed) return;

    const created = await StorageService.create({
      title: parsed.title,
      category: parsed.category,
      type: parsed.type,
      date: parsed.date,
      startTime: parsed.startTime,
      duration: parsed.duration,
      isCompleted: false,
      notes: ''
    });

    state.items = state.items.concat([created]);
    if (created.date) {
      state.selectedDate = created.date;
    }
    dom.nlpInput.value = '';
    renderAll();
    showToast(
      created.type === 'event'
        ? `已建立時間箱：${DateUtils.formatShortDate(created.date)} ${created.startTime}`
        : created.date
        ? `已加入 ${DateUtils.formatShortDate(created.date)} 待辦`
        : '已加入隨手收集箱'
    );
  }

  /* ==================== CUSTOM CATEGORIES MANAGEMENT ==================== */

  async function handleAddCategory({ label, color }) {
    const cleanLabel = String(label || '').trim();
    if (!cleanLabel) return;
    if (state.categories.some((c) => c.key === cleanLabel || c.label === cleanLabel)) {
      showToast(`分類「${cleanLabel}」已存在`);
      return;
    }
    const nextCats = state.categories.concat([{ key: cleanLabel, label: cleanLabel, color }]);
    const saved = await StorageService.saveState(state.items, nextCats);
    state.categories = saved.categories;
    CategoryModal.refresh(state.categories, state.items);
    renderAll();
    showToast(`已新增分類「${cleanLabel}」`);
  }

  async function handleUpdateCategory(oldKey, { label, color }) {
    const cleanLabel = String(label || '').trim();
    if (!cleanLabel) return;
    const conflict = state.categories.some((c) => c.key !== oldKey && (c.key === cleanLabel || c.label === cleanLabel));
    if (conflict) {
      showToast(`分類「${cleanLabel}」已存在`);
      return;
    }

    const nextCats = state.categories.map((c) =>
      c.key === oldKey ? { key: cleanLabel, label: cleanLabel, color } : c
    );
    const nextItems =
      cleanLabel !== oldKey
        ? state.items.map((it) => (it.category === oldKey ? Object.assign({}, it, { category: cleanLabel }) : it))
        : state.items;

    if (state.activeCategory === oldKey) {
      state.activeCategory = cleanLabel;
    }

    const saved = await StorageService.saveState(nextItems, nextCats);
    state.items = saved.items;
    state.categories = saved.categories;
    CategoryModal.refresh(state.categories, state.items);
    renderAll();
    showToast(`已更新分類「${cleanLabel}」`);
  }

  async function handleDeleteCategory(targetKey) {
    if (state.categories.length <= 1) {
      showToast('至少需保留一個分類標籤');
      return;
    }
    const nextCats = state.categories.filter((c) => c.key !== targetKey);
    const fallbackKey = nextCats[0].key;
    let migratedCount = 0;
    const nextItems = state.items.map((it) => {
      if (it.category === targetKey) {
        migratedCount += 1;
        return Object.assign({}, it, { category: fallbackKey });
      }
      return it;
    });

    if (state.activeCategory === targetKey) {
      state.activeCategory = '全部';
    }

    const saved = await StorageService.saveState(nextItems, nextCats);
    state.items = saved.items;
    state.categories = saved.categories;
    CategoryModal.refresh(state.categories, state.items);
    renderAll();
    showToast(
      migratedCount > 0
        ? `已刪除「${targetKey}」，${migratedCount} 筆項目已轉移至「${fallbackKey}」`
        : `已刪除分類「${targetKey}」`
    );
  }

  /* ==================== CRUD & LINKED SYNC HANDLERS ==================== */

  async function handleQuickAddTask({ title, category, date }) {
    const created = await StorageService.create({
      title,
      category,
      type: 'task',
      date,
      startTime: null,
      duration: Constants.DEFAULT_DURATION,
      isCompleted: false,
      notes: ''
    });
    state.items = state.items.concat([created]);
    renderAll();
  }

  async function handleToggleComplete(id) {
    const target = state.items.find((it) => it.id === id);
    if (!target) return;
    const nextCompleted = !target.isCompleted;

    const updatedItems = state.items.map((it) => {
      if (it.id === id || (target.linkedId && it.id === target.linkedId)) {
        return Object.assign({}, it, { isCompleted: nextCompleted });
      }
      return it;
    });

    state.items = await StorageService.saveBatch(updatedItems);
    renderAll();
  }

  async function handleMoveEvent(eventId, newDate, newStartTime) {
    const target = state.items.find((it) => it.id === eventId);
    if (!target) return;

    const updatedItems = state.items.map((it) => {
      if (it.id === eventId) {
        return Object.assign({}, it, { date: newDate, startTime: newStartTime });
      }
      if (target.linkedId && it.id === target.linkedId) {
        return Object.assign({}, it, { date: newDate, startTime: newStartTime });
      }
      return it;
    });

    state.items = await StorageService.saveBatch(updatedItems);
    renderAll();
    showToast(`已調整至 ${DateUtils.formatShortDate(newDate)} ${newStartTime}`);
  }

  async function handleResizeEvent(eventId, newDuration) {
    const target = state.items.find((it) => it.id === eventId);
    if (!target) return;

    const updatedItems = state.items.map((it) => {
      if (it.id === eventId) {
        return Object.assign({}, it, { duration: newDuration });
      }
      if (target.linkedId && it.id === target.linkedId) {
        return Object.assign({}, it, { duration: newDuration });
      }
      return it;
    });

    state.items = await StorageService.saveBatch(updatedItems);
    renderAll();
    showToast(`時間長度已調整為 ${DateUtils.formatDurationZh(newDuration)}`);
  }

  async function handleDropTodoOnCalendar(todoId, dateStr, startTime) {
    const todo = state.items.find((it) => it.id === todoId);
    if (!todo) return;

    if (todo.linkedId) {
      const linkedEvent = state.items.find((it) => it.id === todo.linkedId);
      if (linkedEvent) {
        const updatedItems = state.items.map((it) => {
          if (it.id === linkedEvent.id || it.id === todo.id) {
            return Object.assign({}, it, { date: dateStr, startTime });
          }
          return it;
        });
        state.items = await StorageService.saveBatch(updatedItems);
        state.selectedDate = dateStr;
        renderAll();
        showToast(`已更新時間箱：${DateUtils.formatShortDate(dateStr)} ${startTime}`);
        return;
      }
    }

    const duration = todo.duration || Constants.DEFAULT_DURATION;
    const newEvent = await StorageService.create({
      title: todo.title,
      category: todo.category,
      type: 'event',
      date: dateStr,
      startTime,
      duration,
      isCompleted: todo.isCompleted,
      notes: todo.notes || '',
      linkedId: todo.id
    });

    const updatedTodo = await StorageService.update(todo.id, {
      date: dateStr,
      startTime,
      linkedId: newEvent.id
    });

    state.items = state.items
      .map((it) => (it.id === todo.id ? updatedTodo : it))
      .concat([newEvent]);
    state.selectedDate = dateStr;
    renderAll();
    showToast(`已排入時間箱：${DateUtils.formatShortDate(dateStr)} ${startTime}（${DateUtils.formatDurationZh(duration)}）`);
  }

  function suggestNextOpenTime(dateStr) {
    const dayTimed = state.items
      .filter((it) => it.type === 'event' && it.date === dateStr && it.startTime)
      .map((it) => {
        const s = DateUtils.timeToMinutes(it.startTime);
        return { start: s, end: s + (Number(it.duration) || 60) };
      })
      .filter((iv) => iv.start !== null)
      .sort((a, b) => a.start - b.start);

    let candidate = 9 * 60;
    const needed = Constants.DEFAULT_DURATION;
    for (const iv of dayTimed) {
      if (candidate + needed <= iv.start) break;
      if (candidate < iv.end) candidate = DateUtils.snapMinutes(iv.end, 15);
    }
    if (candidate + needed > Constants.TIMELINE_END_HOUR * 60) {
      candidate = 9 * 60;
    }
    return DateUtils.minutesToTime(candidate);
  }

  async function handleQuickScheduleTask(taskObj) {
    const targetDate = taskObj.date || state.selectedDate;
    const startTime = suggestNextOpenTime(targetDate);
    await handleDropTodoOnCalendar(taskObj.id, targetDate, startTime);
    if (state.isSidebarOpen) {
      toggleSidebar(false);
    }
  }

  async function handleSaveModal(payload) {
    if (!payload.id) {
      const created = await StorageService.create(payload);
      state.items = state.items.concat([created]);
      if (created.date) state.selectedDate = created.date;
      renderAll();
      showToast(created.type === 'event' ? '已新增行程' : '已新增待辦事項');
      return;
    }

    const existing = state.items.find((it) => it.id === payload.id);
    if (!existing) return;

    const updatedItems = state.items.map((it) => {
      if (it.id === payload.id) {
        return Object.assign({}, it, payload);
      }
      if (existing.linkedId && it.id === existing.linkedId) {
        const syncPatch = {
          title: payload.title,
          category: payload.category,
          isCompleted: payload.isCompleted,
          notes: payload.notes
        };
        if (payload.type === 'event') {
          syncPatch.date = payload.date;
          syncPatch.startTime = payload.startTime;
          syncPatch.duration = payload.duration;
        }
        return Object.assign({}, it, syncPatch);
      }
      return it;
    });

    state.items = await StorageService.saveBatch(updatedItems);
    renderAll();
    showToast('已儲存變更');
  }

  async function handleDeleteItem(id) {
    const existing = state.items.find((it) => it.id === id);
    if (!existing) return;

    const remaining = state.items
      .filter((it) => it.id !== id)
      .map((it) => {
        if (existing.linkedId && it.id === existing.linkedId) {
          const cleaned = Object.assign({}, it);
          delete cleaned.linkedId;
          if (existing.type === 'event' && cleaned.type === 'task') {
            cleaned.startTime = null;
          }
          return cleaned;
        }
        return it;
      });

    state.items = await StorageService.saveBatch(remaining);
    renderAll();
    showToast('已刪除項目');
  }

  /* ==================== CLOUD SYNC BACKGROUND REVALIDATE ==================== */

  async function syncFromCloudInBackground() {
    if (!StorageService.isCloudConfigured()) return;
    const cloudData = await StorageService.pullFromCloud();
    if (!cloudData) return;

    state.categories = cloudData.categories;
    state.items = cloudData.items;
    await checkAndApplyRollover({ silent: true });
    renderAll();
  }

  /* ==================== NAVIGATION & INIT ==================== */

  async function navigatePeriod(direction) {
    if (state.currentView === 'day') {
      state.selectedDate = DateUtils.addDays(state.selectedDate, direction);
    } else if (state.currentView === 'week') {
      state.selectedDate = DateUtils.addDays(state.selectedDate, direction * 7);
    } else {
      state.selectedDate = DateUtils.addMonths(state.selectedDate, direction);
    }
    await checkAndApplyRollover({ silent: true });
    renderAll();
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    const isSecureOrigin =
      global.location.protocol === 'https:' ||
      global.location.hostname === 'localhost' ||
      global.location.hostname === '127.0.0.1';
    if (!isSecureOrigin) return;

    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('Service worker registration skipped:', err);
    });
  }

  async function init() {
    dom = {
      periodTitle: document.getElementById('period-title'),
      categoryBar: document.getElementById('category-bar'),
      calendarContainer: document.getElementById('calendar-container'),
      todoSidebar: document.getElementById('todo-sidebar'),
      sidebarBackdrop: document.getElementById('sidebar-backdrop'),
      mobileBadge: document.getElementById('mobile-todo-badge'),
      toastContainer: document.getElementById('toast-container'),
      viewBtns: Array.from(document.querySelectorAll('.view-btn')),
      nlpForm: document.getElementById('nlp-form'),
      nlpInput: document.getElementById('nlp-input'),
      nlpPreview: document.getElementById('nlp-preview'),
      cloudBtn: document.getElementById('btn-cloud-settings'),
      cloudStatusDot: document.getElementById('cloud-status-dot'),
      cloudStatusText: document.getElementById('cloud-status-text')
    };

    applyTheme(StorageService.getTheme());
    StorageService.setSyncListener(renderSyncStatusUI);

    Modal.init({
      getSelectedDate: () => state.selectedDate,
      getCategories: () => state.categories,
      onSave: handleSaveModal,
      onDelete: handleDeleteItem
    });

    CategoryModal.init({
      onAddCategory: handleAddCategory,
      onUpdateCategory: handleUpdateCategory,
      onDeleteCategory: handleDeleteCategory
    });

    CloudModal.init({
      onSaveAndPull: async (url) => {
        StorageService.setGasUrl(url);
        if (StorageService.isCloudConfigured(url)) {
          await syncFromCloudInBackground();
          showToast('已儲存雲端設定並完成同步');
        } else {
          showToast('已切換為本機儲存模式');
        }
      },
      onPushNow: async (url) => {
        StorageService.setGasUrl(url);
        if (!StorageService.isCloudConfigured(url)) {
          showToast('請先填入有效的 Google Apps Script Web App URL');
          return;
        }
        const ok = await StorageService.pushToCloudNow();
        showToast(ok ? '已成功上傳本機資料至 Google Sheets' : '上傳失敗，請確認 Web App URL 與權限');
      }
    });

    document.getElementById('btn-today').addEventListener('click', async () => {
      state.selectedDate = DateUtils.getTodayStr();
      await checkAndApplyRollover({ silent: true });
      renderAll();
    });

    document.getElementById('btn-prev').addEventListener('click', () => navigatePeriod(-1));
    document.getElementById('btn-next').addEventListener('click', () => navigatePeriod(1));

    dom.viewBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.currentView = btn.dataset.view;
        renderAll();
      });
    });

    document.getElementById('btn-add-new').addEventListener('click', () => {
      Modal.open({
        modalTitle: '新增行程 / 待辦',
        categories: state.categories,
        defaultDate: state.selectedDate,
        defaultStartTime: '09:00',
        defaultCategory: getDefaultCategoryKey()
      });
    });

    dom.cloudBtn.addEventListener('click', () => {
      CloudModal.open(StorageService.getGasUrl(), state.syncState);
    });

    document.getElementById('btn-theme-toggle').addEventListener('click', () => {
      applyTheme(state.theme === 'dark' ? 'light' : 'dark');
    });

    document.getElementById('btn-toggle-sidebar').addEventListener('click', () => {
      toggleSidebar();
    });

    dom.sidebarBackdrop.addEventListener('click', () => toggleSidebar(false));

    dom.nlpInput.addEventListener('input', updateNlpPreview);
    dom.nlpForm.addEventListener('submit', (e) => {
      e.preventDefault();
      handleNlpSubmit();
    });

    // 1. Stale-While-Revalidate: load localStorage snapshot in 0ms
    const localSnap = StorageService.loadLocalSnapshot(() =>
      Constants.createMockData(DateUtils.getTodayStr(), DateUtils)
    );
    state.items = localSnap.items;
    state.categories = localSnap.categories;

    // 2. Apply Auto-Rollover immediately on local tasks before rendering
    await checkAndApplyRollover({ silent: false });
    renderAll();

    // 3. Background cloud revalidation (no spinner blocking)
    syncFromCloudInBackground();
    registerServiceWorker();

    // Refresh current-time indicator every minute
    setInterval(() => {
      if (state.currentView === 'day' || state.currentView === 'week') {
        renderCalendar();
      }
    }, 60000);
  }

  document.addEventListener('DOMContentLoaded', init);

  AppNS.App = {
    getState: () => state
  };
})(window);
