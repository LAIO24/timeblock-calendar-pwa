(function (global) {
  'use strict';

  const App = (global.TimeBlockApp = global.TimeBlockApp || {});
  const Constants = App.Constants;

  let overlayEl = null;
  let formEl = null;
  let titleHeadingEl = null;
  let idInput = null;
  let titleInput = null;
  let dateInput = null;
  let clearDateBtn = null;
  let allDayCheckbox = null;
  let startTimeInput = null;
  let durationInput = null;
  let notesInput = null;
  let completedCheckbox = null;
  let eventTimeFieldsEl = null;
  let timeDurationRowEl = null;
  let deleteBtn = null;
  let categoryPillsEl = null;
  let typeTabBtns = [];

  let currentType = 'event';
  let currentCategory = '工作';
  let currentCategories = Constants.DEFAULT_CATEGORIES.slice();
  let callbacks = {};
  let initialized = false;

  function renderCategoryPills() {
    const escapeHtml = App.DateUtils ? App.DateUtils.escapeHtml : (s) => s;
    categoryPillsEl.innerHTML = currentCategories.map(
      (cat) => `
        <button
          type="button"
          class="cat-pill-option${cat.key === currentCategory ? ' is-selected' : ''}"
          data-cat="${escapeHtml(cat.key)}"
          style="--cat-color:${escapeHtml(cat.color)};"
        >
          <span class="cat-dot" style="background:${escapeHtml(cat.color)}"></span>
          <span>${escapeHtml(cat.label)}</span>
        </button>
      `
    ).join('');

    categoryPillsEl.querySelectorAll('.cat-pill-option').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentCategory = btn.dataset.cat;
        renderCategoryPills();
      });
    });
  }

  function syncTypeUI() {
    typeTabBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.type === currentType);
    });

    const isEvent = currentType === 'event';
    eventTimeFieldsEl.classList.toggle('hidden', !isEvent);
    clearDateBtn.classList.toggle('hidden', isEvent);

    if (isEvent) {
      dateInput.required = true;
      timeDurationRowEl.classList.toggle('hidden', allDayCheckbox.checked);
    } else {
      dateInput.required = false;
    }
  }

  function close() {
    if (!overlayEl) return;
    overlayEl.classList.add('hidden');
  }

  function open(options) {
    if (!initialized) init({});
    const opts = options || {};
    const isEdit = Boolean(opts.item && opts.item.id);
    const data = opts.item || {};

    idInput.value = isEdit ? data.id : '';
    titleHeadingEl.textContent = opts.modalTitle || (isEdit ? '編輯項目' : '新增行程 / 待辦');
    titleInput.value = data.title || '';

    currentCategories =
      Array.isArray(opts.categories) && opts.categories.length
        ? opts.categories
        : (callbacks.getCategories ? callbacks.getCategories() : Constants.DEFAULT_CATEGORIES);

    currentType = data.type === 'task' ? 'task' : 'event';
    const hasDataCat = currentCategories.some((c) => c.key === data.category);
    const hasDefaultCat = currentCategories.some((c) => c.key === opts.defaultCategory);
    currentCategory = hasDataCat
      ? data.category
      : (hasDefaultCat ? opts.defaultCategory : currentCategories[0].key);
    renderCategoryPills();

    dateInput.value = data.date !== undefined ? (data.date || '') : (opts.defaultDate || '');
    const isAllDay = currentType === 'event' && data.startTime === null && isEdit ? true : Boolean(opts.allDay || (data.type === 'event' && data.startTime === null));
    allDayCheckbox.checked = isAllDay;
    startTimeInput.value = data.startTime || opts.defaultStartTime || '09:00';
    durationInput.value = Number(data.duration) || opts.defaultDuration || Constants.DEFAULT_DURATION;
    notesInput.value = data.notes || '';
    completedCheckbox.checked = Boolean(data.isCompleted);

    deleteBtn.classList.toggle('hidden', !isEdit);
    syncTypeUI();

    overlayEl.classList.remove('hidden');
    setTimeout(() => titleInput.focus(), 20);
  }

  function init(cbs) {
    callbacks = cbs || {};
    if (initialized) return;
    initialized = true;

    overlayEl = document.getElementById('item-modal');
    formEl = document.getElementById('item-form');
    titleHeadingEl = document.getElementById('modal-title');
    idInput = document.getElementById('field-id');
    titleInput = document.getElementById('field-title');
    dateInput = document.getElementById('field-date');
    clearDateBtn = document.getElementById('btn-clear-date');
    allDayCheckbox = document.getElementById('field-all-day');
    startTimeInput = document.getElementById('field-start-time');
    durationInput = document.getElementById('field-duration');
    notesInput = document.getElementById('field-notes');
    completedCheckbox = document.getElementById('field-completed');
    eventTimeFieldsEl = document.getElementById('event-time-fields');
    timeDurationRowEl = document.getElementById('time-duration-row');
    deleteBtn = document.getElementById('btn-delete-item');
    categoryPillsEl = document.getElementById('field-category-pills');
    typeTabBtns = Array.from(document.querySelectorAll('#field-type-tabs .type-tab'));

    typeTabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        currentType = btn.dataset.type;
        if (currentType === 'event' && !dateInput.value && callbacks.getSelectedDate) {
          dateInput.value = callbacks.getSelectedDate();
        }
        syncTypeUI();
      });
    });

    allDayCheckbox.addEventListener('change', syncTypeUI);

    clearDateBtn.addEventListener('click', () => {
      dateInput.value = '';
    });

    document.querySelectorAll('.preset-chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        durationInput.value = chip.dataset.mins;
      });
    });

    document.getElementById('modal-close-btn').addEventListener('click', close);
    document.getElementById('btn-cancel-modal').addEventListener('click', close);

    overlayEl.addEventListener('click', (e) => {
      if (e.target === overlayEl) close();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !overlayEl.classList.contains('hidden')) {
        close();
      }
    });

    deleteBtn.addEventListener('click', () => {
      const id = idInput.value;
      if (id && typeof callbacks.onDelete === 'function') {
        callbacks.onDelete(id);
      }
      close();
    });

    formEl.addEventListener('submit', (e) => {
      e.preventDefault();
      const title = titleInput.value.trim();
      if (!title) {
        titleInput.focus();
        return;
      }

      const isEvent = currentType === 'event';
      const isAllDay = isEvent && allDayCheckbox.checked;
      const dateVal = dateInput.value ? dateInput.value : null;

      const payload = {
        id: idInput.value || null,
        title,
        category: currentCategory,
        type: currentType,
        date: isEvent ? (dateVal || (callbacks.getSelectedDate ? callbacks.getSelectedDate() : null)) : dateVal,
        startTime: isEvent && !isAllDay ? (startTimeInput.value || '09:00') : null,
        duration: isEvent && !isAllDay ? Math.max(Constants.MIN_DURATION, Number(durationInput.value) || Constants.DEFAULT_DURATION) : Constants.DEFAULT_DURATION,
        isCompleted: completedCheckbox.checked,
        notes: notesInput.value.trim()
      };

      if (typeof callbacks.onSave === 'function') {
        callbacks.onSave(payload);
      }
      close();
    });
  }

  App.Modal = {
    init,
    open,
    close
  };
})(window);
