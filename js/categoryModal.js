(function (global) {
  'use strict';

  const App = (global.TimeBlockApp = global.TimeBlockApp || {});
  const Constants = App.Constants;
  const DateUtils = App.DateUtils;

  let overlayEl = null;
  let listEl = null;
  let newNameInput = null;
  let newColorInput = null;
  let swatchesEl = null;
  let addFormEl = null;

  let initialized = false;
  let callbacks = {};
  let currentCategories = [];
  let currentItems = [];
  let selectedPresetColor = Constants.PRESET_COLORS[0];

  function close() {
    if (overlayEl) overlayEl.classList.add('hidden');
  }

  function renderSwatches() {
    if (!swatchesEl) return;
    swatchesEl.innerHTML = Constants.PRESET_COLORS.map(
      (color) => `
        <button
          type="button"
          class="color-swatch${color.toLowerCase() === selectedPresetColor.toLowerCase() ? ' is-selected' : ''}"
          data-color="${color}"
          style="background:${color};"
          title="${color}"
          aria-label="選擇顏色 ${color}"
        ></button>
      `
    ).join('');

    swatchesEl.querySelectorAll('.color-swatch').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedPresetColor = btn.dataset.color;
        if (newColorInput) newColorInput.value = selectedPresetColor;
        renderSwatches();
      });
    });
  }

  function renderCategoryList() {
    if (!listEl) return;
    const counts = {};
    for (const item of currentItems) {
      counts[item.category] = (counts[item.category] || 0) + 1;
    }

    const disableDelete = currentCategories.length <= 1;

    listEl.innerHTML = currentCategories
      .map((cat) => {
        const count = counts[cat.key] || 0;
        return `
          <div class="cat-manager-row" data-cat-key="${DateUtils.escapeHtml(cat.key)}">
            <input
              type="color"
              class="cat-color-picker"
              value="${DateUtils.escapeHtml(cat.color)}"
              aria-label="${DateUtils.escapeHtml(cat.label)} 顏色"
            />
            <input
              type="text"
              class="input cat-name-input"
              value="${DateUtils.escapeHtml(cat.label)}"
              maxlength="16"
              aria-label="標籤名稱"
            />
            <span class="cat-count-badge" title="此分類下的項目數">${count} 筆</span>
            <button type="button" class="btn btn-ghost btn-sm cat-save-btn">儲存</button>
            <button
              type="button"
              class="btn btn-danger btn-sm cat-del-btn"
              ${disableDelete ? 'disabled title="至少需保留一個分類"' : 'title="刪除分類（行程將自動轉移至第一個分類）"'}
            >刪除</button>
          </div>
        `;
      })
      .join('');

    listEl.querySelectorAll('.cat-manager-row').forEach((row) => {
      const oldKey = row.dataset.catKey;
      const colorPicker = row.querySelector('.cat-color-picker');
      const nameInput = row.querySelector('.cat-name-input');
      const saveBtn = row.querySelector('.cat-save-btn');
      const delBtn = row.querySelector('.cat-del-btn');

      saveBtn.addEventListener('click', () => {
        const nextLabel = nameInput.value.trim();
        if (!nextLabel) {
          nameInput.focus();
          return;
        }
        if (typeof callbacks.onUpdateCategory === 'function') {
          callbacks.onUpdateCategory(oldKey, {
            label: nextLabel,
            color: colorPicker.value
          });
        }
      });

      nameInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          saveBtn.click();
        }
      });

      delBtn.addEventListener('click', () => {
        if (disableDelete) return;
        if (typeof callbacks.onDeleteCategory === 'function') {
          callbacks.onDeleteCategory(oldKey);
        }
      });
    });
  }

  function refresh(categories, items) {
    currentCategories = (categories || []).slice();
    currentItems = (items || []).slice();
    renderCategoryList();
  }

  function open(categories, items) {
    if (!initialized) init({});
    refresh(categories, items);
    renderSwatches();
    if (newColorInput) newColorInput.value = selectedPresetColor;
    if (newNameInput) newNameInput.value = '';
    overlayEl.classList.remove('hidden');
  }

  function init(cbs) {
    callbacks = cbs || {};
    if (initialized) return;
    initialized = true;

    overlayEl = document.getElementById('category-modal');
    listEl = document.getElementById('cat-manager-list');
    newNameInput = document.getElementById('new-cat-name');
    newColorInput = document.getElementById('new-cat-color');
    swatchesEl = document.getElementById('new-cat-swatches');
    addFormEl = document.getElementById('new-cat-form');

    document.getElementById('cat-modal-close').addEventListener('click', close);
    document.getElementById('cat-modal-done').addEventListener('click', close);

    overlayEl.addEventListener('click', (e) => {
      if (e.target === overlayEl) close();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && overlayEl && !overlayEl.classList.contains('hidden')) {
        close();
      }
    });

    newColorInput.addEventListener('input', () => {
      selectedPresetColor = newColorInput.value;
      renderSwatches();
    });

    addFormEl.addEventListener('submit', (e) => {
      e.preventDefault();
      const label = newNameInput.value.trim();
      if (!label) {
        newNameInput.focus();
        return;
      }
      if (typeof callbacks.onAddCategory === 'function') {
        callbacks.onAddCategory({
          label,
          color: newColorInput.value || selectedPresetColor
        });
      }
      newNameInput.value = '';
    });
  }

  App.CategoryModal = {
    init,
    open,
    refresh,
    close
  };
})(window);
