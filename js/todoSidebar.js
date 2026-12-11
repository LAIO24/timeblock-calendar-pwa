(function (global) {
  'use strict';

  const App = (global.TimeBlockApp = global.TimeBlockApp || {});
  const Constants = App.Constants;
  const DateUtils = App.DateUtils;

  const completedCollapseState = {
    today: true,
    inbox: true
  };

  function getCategoryInfo(categoryKey, categories) {
    const list = Array.isArray(categories) && categories.length ? categories : Constants.DEFAULT_CATEGORIES;
    return list.find((c) => c.key === categoryKey) || list[0];
  }

  function renderCheckIcon() {
    return '<svg width="11" height="11" viewBox="0 0 12 12" fill="none"><path d="M2.5 6.2L4.8 8.5L9.5 3.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }

  function renderTaskRowHtml(task, categories) {
    const cat = getCategoryInfo(task.category, categories);
    const rolloverBadge = task.isRolledOver
      ? `<span class="rollover-badge" title="${task.rolledOverFrom ? '原定 ' + DateUtils.escapeHtml(task.rolledOverFrom) : '昨日未完成順延'}">順延</span>`
      : '';
    const scheduledBadge = task.startTime
      ? `<span class="task-schedule-badge" title="已排入時間軸">${task.date ? DateUtils.formatShortDate(task.date) + ' ' : ''}${DateUtils.escapeHtml(task.startTime)}</span>`
      : '';

    return `
      <div
        class="todo-item${task.isCompleted ? ' is-completed' : ''}${task.isRolledOver && !task.isCompleted ? ' is-rolled-over' : ''}"
        draggable="true"
        data-todo-id="${DateUtils.escapeHtml(task.id)}"
        style="--cat-color:${cat.color};"
      >
        <button
          type="button"
          class="todo-check-btn${task.isCompleted ? ' checked' : ''}"
          data-action="toggle"
          aria-label="${task.isCompleted ? '標記為未完成' : '標記為已完成'}"
        >${renderCheckIcon()}</button>

        <div class="todo-item-body">
          <div class="todo-title-line">
            <span class="cat-dot" style="background:${cat.color}"></span>
            <span class="todo-title">${DateUtils.escapeHtml(task.title)}</span>
            ${rolloverBadge}
          </div>
          ${
            scheduledBadge || task.notes
              ? `<div class="todo-meta-line">${scheduledBadge}${task.notes ? `<span class="todo-notes-snippet">${DateUtils.escapeHtml(task.notes)}</span>` : ''}</div>`
              : ''
          }
        </div>

        <div class="todo-actions">
          <button
            type="button"
            class="todo-action-btn"
            data-action="schedule"
            title="排入時間軸（時間箱）"
            aria-label="排入時間軸"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none"><rect x="2.2" y="3" width="11.6" height="10.8" rx="2" stroke="currentColor" stroke-width="1.4"/><path d="M2.2 6.5H13.8M5.5 1.8V4.2M10.5 1.8V4.2M8 8.5V11.5M6.5 10H9.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>
          </button>
          <button
            type="button"
            class="todo-action-btn"
            data-action="edit"
            title="編輯"
            aria-label="編輯"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M11.333 2.667a1.886 1.886 0 1 1 2.667 2.666L5.5 13.833 2 14.667l.833-3.5 8.5-8.5Z" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"/></svg>
          </button>
          <button
            type="button"
            class="todo-action-btn danger"
            data-action="delete"
            title="刪除"
            aria-label="刪除"
          >
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M3 4.5H13M6 4.5V3h4v1.5M5 4.5l.5 8.5h5l.5-8.5" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/></svg>
          </button>
        </div>
      </div>
    `;
  }

  function renderZoneHtml(zoneConfig, tasks, activeCategory, categories) {
    const { key, title, badgeText, placeholder, emptyText } = zoneConfig;
    const catList = Array.isArray(categories) && categories.length ? categories : Constants.DEFAULT_CATEGORIES;
    const activeTasks = tasks
      .filter((t) => !t.isCompleted)
      .sort((a, b) => (b.isRolledOver ? 1 : 0) - (a.isRolledOver ? 1 : 0));
    const completedTasks = tasks.filter((t) => t.isCompleted);
    const defaultCat = activeCategory && activeCategory !== '全部' ? activeCategory : catList[0].key;
    const isCollapsed = completedCollapseState[key];

    const categoryOptionsHtml = catList.map(
      (c) => `<option value="${DateUtils.escapeHtml(c.key)}"${c.key === defaultCat ? ' selected' : ''}>${DateUtils.escapeHtml(c.label)}</option>`
    ).join('');

    const activeHtml = activeTasks.length
      ? activeTasks.map((t) => renderTaskRowHtml(t, catList)).join('')
      : `<div class="todo-empty">${emptyText}</div>`;

    const completedHtml = completedTasks.length
      ? `
        <div class="completed-section">
          <button type="button" class="completed-toggle-btn" data-toggle-completed="${key}">
            <svg class="chevron${isCollapsed ? '' : ' is-open'}" width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M4.5 3L7.5 6L4.5 9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
            <span>已完成 (${completedTasks.length})</span>
          </button>
          <div class="completed-list${isCollapsed ? ' hidden' : ''}">
            ${completedTasks.map((t) => renderTaskRowHtml(t, catList)).join('')}
          </div>
        </div>
      `
      : '';

    return `
      <section class="todo-zone" data-zone="${key}">
        <div class="todo-zone-header">
          <div class="todo-zone-title-wrap">
            <h2 class="todo-zone-title">${title}</h2>
            ${badgeText ? `<span class="zone-date-pill">${badgeText}</span>` : ''}
          </div>
          <span class="zone-count-pill">${activeTasks.length}</span>
        </div>

        <form class="quick-add-form" data-zone-form="${key}">
          <input
            type="text"
            class="quick-add-input"
            placeholder="${placeholder}"
            autocomplete="off"
            aria-label="${title}快速新增"
          />
          <select class="quick-add-cat" aria-label="選擇分類">
            ${categoryOptionsHtml}
          </select>
        </form>

        <div class="todo-list-scroll">
          <div class="todo-active-list">${activeHtml}</div>
          ${completedHtml}
        </div>
      </section>
    `;
  }

  function render(container, ctx) {
    if (!container) return;
    const {
      selectedDate,
      activeCategory,
      categories,
      todayTasks,
      inboxTasks,
      onQuickAdd,
      onToggleComplete,
      onQuickSchedule,
      onEditItem,
      onDeleteItem,
      onCloseMobileSidebar
    } = ctx;

    const shortSelected = DateUtils.formatShortDate(selectedDate);

    const todayZoneHtml = renderZoneHtml(
      {
        key: 'today',
        title: '今日待辦',
        badgeText: shortSelected,
        placeholder: '新增今日待辦，按 Enter 建立...',
        emptyText: '這天還沒有待辦事項，可從上方輸入或從收集箱拖曳排程'
      },
      todayTasks,
      activeCategory,
      categories
    );

    const inboxZoneHtml = renderZoneHtml(
      {
        key: 'inbox',
        title: '隨手收集箱',
        badgeText: '未排期',
        placeholder: '捕捉靈感或雜事，按 Enter 收集...',
        emptyText: '收集箱目前空空的，隨時記下想法吧'
      },
      inboxTasks,
      activeCategory,
      categories
    );

    container.innerHTML = `
      <div class="sidebar-mobile-bar">
        <span class="sidebar-mobile-title">待辦清單 · 拖曳至左側時間軸排程</span>
        <button type="button" id="btn-close-sidebar" class="btn-icon" aria-label="關閉待辦清單">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none"><path d="M12 4L4 12M4 4L12 12" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/></svg>
        </button>
      </div>
      <div class="sidebar-hint-banner">
        <span>💡 拖曳任一待辦到日／週時間軸，即可建立 1 小時時間箱</span>
      </div>
      <div class="todo-zones-wrap">
        ${todayZoneHtml}
        <div class="todo-zone-divider"></div>
        ${inboxZoneHtml}
      </div>
    `;

    const closeBtn = container.querySelector('#btn-close-sidebar');
    if (closeBtn && typeof onCloseMobileSidebar === 'function') {
      closeBtn.addEventListener('click', onCloseMobileSidebar);
    }

    // Quick-add forms
    container.querySelectorAll('.quick-add-form').forEach((form) => {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const input = form.querySelector('.quick-add-input');
        const select = form.querySelector('.quick-add-cat');
        const title = input.value.trim();
        if (!title) return;

        const zoneKey = form.dataset.zoneForm;
        const targetDate = zoneKey === 'today' ? selectedDate : null;
        onQuickAdd({
          title,
          category: select.value,
          date: targetDate
        });
        input.value = '';
      });
    });

    // Completed collapse toggles
    container.querySelectorAll('[data-toggle-completed]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.toggleCompleted;
        completedCollapseState[key] = !completedCollapseState[key];
        const list = btn.nextElementSibling;
        const chevron = btn.querySelector('.chevron');
        if (list) list.classList.toggle('hidden', completedCollapseState[key]);
        if (chevron) chevron.classList.toggle('is-open', !completedCollapseState[key]);
      });
    });

    // Task row interactions & drag-and-drop
    const allTasks = todayTasks.concat(inboxTasks);
    container.querySelectorAll('.todo-item').forEach((itemEl) => {
      const todoId = itemEl.dataset.todoId;
      const taskObj = allTasks.find((t) => t.id === todoId);
      if (!taskObj) return;

      itemEl.addEventListener('dragstart', (e) => {
        itemEl.classList.add('is-dragging');
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('application/x-timeblock-todo', todoId);
          e.dataTransfer.setData('text/plain', todoId);
        }
      });

      itemEl.addEventListener('dragend', () => {
        itemEl.classList.remove('is-dragging');
      });

      itemEl.querySelectorAll('[data-action]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const action = btn.dataset.action;
          if (action === 'toggle') {
            onToggleComplete(todoId);
          } else if (action === 'schedule') {
            onQuickSchedule(taskObj);
          } else if (action === 'edit') {
            onEditItem(taskObj);
          } else if (action === 'delete') {
            onDeleteItem(todoId);
          }
        });
      });

      itemEl.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        onEditItem(taskObj);
      });
    });
  }

  App.TodoSidebar = {
    render
  };
})(window);
