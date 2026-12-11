(function (global) {
  'use strict';

  const App = (global.TimeBlockApp = global.TimeBlockApp || {});
  const Constants = App.Constants;
  const DateUtils = App.DateUtils;

  const START_MIN = Constants.TIMELINE_START_HOUR * 60;
  const END_MIN = Constants.TIMELINE_END_HOUR * 60;
  const TOTAL_HOURS = Constants.TIMELINE_END_HOUR - Constants.TIMELINE_START_HOUR;

  let savedTimelineScrollTop = null;

  function getCategoryInfo(categoryKey, categories) {
    const list = Array.isArray(categories) && categories.length ? categories : Constants.DEFAULT_CATEGORIES;
    return list.find((c) => c.key === categoryKey) || list[0];
  }

  /**
   * Sweep-line overlap layout for concurrent timed events.
   * Returns array of { event, startMins, endMins, col, totalCols }.
   */
  function layoutOverlappingEvents(events) {
    const items = (events || [])
      .map((ev) => {
        const start = DateUtils.timeToMinutes(ev.startTime);
        if (start === null) return null;
        const dur = Math.max(Constants.MIN_DURATION, Number(ev.duration) || Constants.DEFAULT_DURATION);
        const clampedStart = Math.max(START_MIN, Math.min(END_MIN - Constants.MIN_DURATION, start));
        const clampedEnd = Math.min(END_MIN, Math.max(clampedStart + Constants.MIN_DURATION, start + dur));
        return { event: ev, startMins: clampedStart, endMins: clampedEnd, col: 0, totalCols: 1 };
      })
      .filter(Boolean)
      .sort((a, b) => a.startMins - b.startMins || b.endMins - a.endMins);

    if (!items.length) return [];

    // Partition into connected overlap clusters
    let cluster = [];
    let clusterEnd = -1;
    const clusters = [];

    for (const item of items) {
      if (!cluster.length || item.startMins < clusterEnd) {
        cluster.push(item);
        clusterEnd = Math.max(clusterEnd, item.endMins);
      } else {
        clusters.push(cluster);
        cluster = [item];
        clusterEnd = item.endMins;
      }
    }
    if (cluster.length) clusters.push(cluster);

    for (const group of clusters) {
      const colEnds = [];
      for (const item of group) {
        let placedCol = colEnds.findIndex((endTime) => endTime <= item.startMins);
        if (placedCol === -1) {
          placedCol = colEnds.length;
          colEnds.push(item.endMins);
        } else {
          colEnds[placedCol] = item.endMins;
        }
        item.col = placedCol;
      }
      const totalCols = colEnds.length;
      for (const item of group) {
        item.totalCols = totalCols;
      }
    }

    return items;
  }

  function minsToPx(mins, hourHeight) {
    return ((mins - START_MIN) / 60) * hourHeight;
  }

  function offsetYToMins(offsetY, hourHeight, snapStep) {
    const rawMins = START_MIN + (offsetY / hourHeight) * 60;
    const snapped = DateUtils.snapMinutes(rawMins, snapStep || Constants.SNAP_MINUTES);
    return Math.max(START_MIN, Math.min(END_MIN - Constants.DEFAULT_DURATION, snapped));
  }

  function renderCheckIcon() {
    return '<svg width="11" height="11" viewBox="0 0 12 12" fill="none"><path d="M2.5 6.2L4.8 8.5L9.5 3.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }

  function renderHourGutterHtml(hourHeight) {
    let html = '';
    for (let h = Constants.TIMELINE_START_HOUR; h < Constants.TIMELINE_END_HOUR; h++) {
      const label = `${String(h).padStart(2, '0')}:00`;
      html += `<div class="hour-label" style="height:${hourHeight}px"><span>${label}</span></div>`;
    }
    return html;
  }

  function renderHourGridLinesHtml(hourHeight) {
    let html = '';
    for (let h = Constants.TIMELINE_START_HOUR; h < Constants.TIMELINE_END_HOUR; h++) {
      html += `<div class="hour-slot-line" style="height:${hourHeight}px"></div>`;
    }
    return html;
  }

  function renderNowIndicatorHtml(hourHeight) {
    const now = new Date();
    const nowMins = now.getHours() * 60 + now.getMinutes();
    if (nowMins < START_MIN || nowMins > END_MIN) return '';
    const topPx = minsToPx(nowMins, hourHeight);
    return `<div class="now-line" style="top:${topPx}px"><span class="now-dot"></span></div>`;
  }

  /**
   * Attach HTML5 drag-over & drop handlers for To-Do items onto a timeline day column.
   */
  function attachTimelineDropHandlers(colEl, dateStr, hourHeight, onDropTodo) {
    let previewEl = null;

    function ensurePreview() {
      if (!previewEl) {
        previewEl = document.createElement('div');
        previewEl.className = 'drop-preview-block';
        colEl.appendChild(previewEl);
      }
      return previewEl;
    }

    function clearPreview() {
      if (previewEl && previewEl.parentNode) {
        previewEl.parentNode.removeChild(previewEl);
      }
      previewEl = null;
      colEl.classList.remove('is-drop-target');
    }

    colEl.addEventListener('dragover', (e) => {
      const types = Array.from(e.dataTransfer ? e.dataTransfer.types : []);
      if (!types.includes('application/x-timeblock-todo') && !types.includes('text/plain')) {
        return;
      }
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      colEl.classList.add('is-drop-target');

      const rect = colEl.getBoundingClientRect();
      const relY = Math.max(0, Math.min(rect.height - 1, e.clientY - rect.top));
      const startMins = offsetYToMins(relY, hourHeight, Constants.SNAP_MINUTES);
      const topPx = minsToPx(startMins, hourHeight);
      const heightPx = (Constants.DEFAULT_DURATION / 60) * hourHeight;
      const startTime = DateUtils.minutesToTime(startMins);
      const rangeText = DateUtils.formatTimeRange(startTime, Constants.DEFAULT_DURATION);

      const preview = ensurePreview();
      preview.style.top = `${topPx}px`;
      preview.style.height = `${Math.max(28, heightPx)}px`;
      preview.innerHTML = `<span class="drop-preview-label">${rangeText} · 放開以排入時間箱</span>`;
    });

    colEl.addEventListener('dragleave', (e) => {
      if (!colEl.contains(e.relatedTarget)) {
        clearPreview();
      }
    });

    colEl.addEventListener('drop', (e) => {
      e.preventDefault();
      const todoId =
        (e.dataTransfer && e.dataTransfer.getData('application/x-timeblock-todo')) ||
        (e.dataTransfer && e.dataTransfer.getData('text/plain'));
      const rect = colEl.getBoundingClientRect();
      const relY = Math.max(0, Math.min(rect.height - 1, e.clientY - rect.top));
      const startMins = offsetYToMins(relY, hourHeight, Constants.SNAP_MINUTES);
      const startTime = DateUtils.minutesToTime(startMins);
      clearPreview();

      if (todoId && typeof onDropTodo === 'function') {
        onDropTodo(todoId, dateStr, startTime);
      }
    });
  }

  /**
   * Attach pointer drag-to-move and bottom-handle drag-to-resize on a timed event card.
   */
  function attachCardPointerHandlers(cardEl, eventItem, opts) {
    const {
      hourHeight,
      weekColumnEls,
      weekDates,
      onMoveEvent,
      onResizeEvent,
      onEditItem,
      onToggleComplete
    } = opts;

    const checkBtn = cardEl.querySelector('.event-check-btn');
    if (checkBtn) {
      checkBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
      checkBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        onToggleComplete(eventItem.id);
      });
    }

    const resizeHandle = cardEl.querySelector('.event-resize-handle');
    const origStartMins = DateUtils.timeToMinutes(eventItem.startTime) || START_MIN;
    const origDuration = Math.max(Constants.MIN_DURATION, Number(eventItem.duration) || Constants.DEFAULT_DURATION);
    const origTop = minsToPx(origStartMins, hourHeight);
    const origHeight = (origDuration / 60) * hourHeight;

    // Resize interaction
    if (resizeHandle) {
      resizeHandle.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        e.preventDefault();

        const startY = e.clientY;
        let currentDuration = origDuration;
        let moved = false;
        cardEl.classList.add('is-resizing');

        function onMove(ev) {
          const dy = ev.clientY - startY;
          if (Math.abs(dy) > 3) moved = true;
          const deltaMins = (dy / hourHeight) * 60;
          const snapped = DateUtils.snapMinutes(origDuration + deltaMins, Constants.SNAP_MINUTES);
          const maxDuration = END_MIN - origStartMins;
          currentDuration = Math.max(Constants.MIN_DURATION, Math.min(maxDuration, snapped));
          cardEl.style.height = `${Math.max(22, (currentDuration / 60) * hourHeight - 2)}px`;

          const timeEl = cardEl.querySelector('.event-time-text');
          if (timeEl) {
            timeEl.textContent = DateUtils.formatTimeRange(eventItem.startTime, currentDuration);
          }
        }

        function onUp() {
          document.removeEventListener('pointermove', onMove);
          document.removeEventListener('pointerup', onUp);
          cardEl.classList.remove('is-resizing');
          if (moved && currentDuration !== origDuration) {
            onResizeEvent(eventItem.id, currentDuration);
          }
        }

        document.addEventListener('pointermove', onMove);
        document.addEventListener('pointerup', onUp);
      });
    }

    // Move or click interaction
    cardEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      if (e.target.closest('.event-check-btn') || e.target.closest('.event-resize-handle')) return;

      const startX = e.clientX;
      const startY = e.clientY;
      let isDragging = false;
      let targetDate = eventItem.date;
      let targetStartMins = origStartMins;

      function onMove(ev) {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (!isDragging && Math.hypot(dx, dy) < 5) return;

        if (!isDragging) {
          isDragging = true;
          cardEl.classList.add('is-dragging-card');
        }

        const deltaMins = (dy / hourHeight) * 60;
        const rawStart = origStartMins + deltaMins;
        const maxStart = END_MIN - origDuration;
        targetStartMins = Math.max(
          START_MIN,
          Math.min(maxStart, DateUtils.snapMinutes(rawStart, Constants.SNAP_MINUTES))
        );

        const newTop = minsToPx(targetStartMins, hourHeight);
        cardEl.style.top = `${newTop}px`;
        cardEl.style.height = `${Math.max(22, origHeight - 2)}px`;

        // Horizontal column detection for Week View
        if (weekColumnEls && weekColumnEls.length && weekDates) {
          for (let i = 0; i < weekColumnEls.length; i++) {
            const rect = weekColumnEls[i].getBoundingClientRect();
            if (ev.clientX >= rect.left && ev.clientX <= rect.right) {
              targetDate = weekDates[i];
              if (weekColumnEls[i] !== cardEl.parentNode) {
                weekColumnEls[i].appendChild(cardEl);
              }
              break;
            }
          }
        }

        const timeEl = cardEl.querySelector('.event-time-text');
        if (timeEl) {
          timeEl.textContent = DateUtils.formatTimeRange(
            DateUtils.minutesToTime(targetStartMins),
            origDuration
          );
        }
      }

      function onUp() {
        document.removeEventListener('pointermove', onMove);
        document.removeEventListener('pointerup', onUp);
        cardEl.classList.remove('is-dragging-card');

        if (!isDragging) {
          onEditItem(eventItem);
          return;
        }

        const newStartTime = DateUtils.minutesToTime(targetStartMins);
        if (targetDate !== eventItem.date || newStartTime !== eventItem.startTime) {
          onMoveEvent(eventItem.id, targetDate, newStartTime);
        } else {
          cardEl.style.top = `${origTop}px`;
        }
      }

      document.addEventListener('pointermove', onMove);
      document.addEventListener('pointerup', onUp);
    });
  }

  function createTimelineEventCardHtml(layoutItem, hourHeight, isDayView, categories) {
    const { event, startMins, endMins, col, totalCols } = layoutItem;
    const cat = getCategoryInfo(event.category, categories);
    const topPx = minsToPx(startMins, hourHeight);
    const durationMins = endMins - startMins;
    const heightPx = Math.max(24, (durationMins / 60) * hourHeight - 3);
    const widthPct = 100 / totalCols;
    const leftPct = col * widthPct;
    const timeRange = DateUtils.formatTimeRange(event.startTime, durationMins);
    const durationLabel = DateUtils.formatDurationZh(durationMins);
    const completedCls = event.isCompleted ? ' is-completed' : '';
    const compactCls = durationMins <= 35 && !isDayView ? ' is-compact' : '';
    const linkedBadge = event.linkedId
      ? '<span class="linked-pill" title="與待辦清單連動">🔗</span>'
      : '';

    const notesHtml =
      isDayView && event.notes && durationMins >= 60
        ? `<div class="event-notes">${DateUtils.escapeHtml(event.notes)}</div>`
        : '';

    const timeLine = isDayView
      ? `<span class="event-time-text">${timeRange}</span><span class="event-duration-tag">· ${durationLabel}</span>${linkedBadge}`
      : `<span class="event-time-text">${timeRange}</span>${linkedBadge}`;

    return `
      <div
        class="timeline-event-card${isDayView ? ' day-card' : ' week-card'}${completedCls}${compactCls}"
        data-id="${DateUtils.escapeHtml(event.id)}"
        style="top:${topPx}px; height:${heightPx}px; left:calc(${leftPct}% + 2px); width:calc(${widthPct}% - 4px); --event-color:${cat.color};"
      >
        <div class="event-card-inner">
          <div class="event-card-main">
            <div class="event-meta-row">${timeLine}</div>
            <div class="event-title-text">${DateUtils.escapeHtml(event.title)}</div>
            ${notesHtml}
          </div>
          <button
            type="button"
            class="event-check-btn${event.isCompleted ? ' checked' : ''}"
            aria-label="${event.isCompleted ? '標記為未完成' : '標記為已完成'}"
            title="切換完成狀態"
          >${renderCheckIcon()}</button>
        </div>
        <div class="event-resize-handle" title="拖曳調整時間長度"></div>
      </div>
    `;
  }

  function saveScrollTop(container) {
    const scrollEl = container.querySelector('.timeline-scroll-area');
    if (scrollEl) {
      savedTimelineScrollTop = scrollEl.scrollTop;
    }
  }

  function restoreOrDefaultScroll(container, hourHeight) {
    const scrollEl = container.querySelector('.timeline-scroll-area');
    if (!scrollEl) return;
    if (savedTimelineScrollTop !== null) {
      scrollEl.scrollTop = savedTimelineScrollTop;
    } else {
      // Scroll nicely to 08:00 (2 hours after 06:00 start)
      scrollEl.scrollTop = Math.max(0, 2 * hourHeight - 16);
    }
    scrollEl.addEventListener('scroll', () => {
      savedTimelineScrollTop = scrollEl.scrollTop;
    }, { passive: true });
  }

  /* ==================== MONTH VIEW ==================== */
  function renderMonthView(container, ctx) {
    const { selectedDate, events, categories, onSelectDate, onJumpToDay, onCreateEvent, onEditItem, onDropTodo } = ctx;
    const grid = DateUtils.getMonthGrid(selectedDate);
    const weekdays = ['週一', '週二', '週三', '週四', '週五', '週六', '週日'];
    const rowCount = grid.cells.length / 7;

    const eventsByDate = {};
    for (const ev of events) {
      if (!ev.date) continue;
      if (!eventsByDate[ev.date]) eventsByDate[ev.date] = [];
      eventsByDate[ev.date].push(ev);
    }

    let html = `
      <div class="month-view">
        <div class="month-weekdays">
          ${weekdays.map((d) => `<div class="month-weekday-cell">${d}</div>`).join('')}
        </div>
        <div class="month-grid" style="grid-template-rows: repeat(${rowCount}, minmax(105px, 1fr));">
    `;

    for (const cell of grid.cells) {
      const dayEvents = (eventsByDate[cell.dateStr] || []).slice().sort((a, b) => {
        if (!a.startTime && b.startTime) return -1;
        if (a.startTime && !b.startTime) return 1;
        return (a.startTime || '').localeCompare(b.startTime || '');
      });
      const maxVisible = 3;
      const visible = dayEvents.slice(0, maxVisible);
      const overflow = dayEvents.length - maxVisible;

      const cellClasses = [
        'month-cell',
        cell.isCurrentMonth ? '' : 'is-other-month',
        cell.isToday ? 'is-today' : '',
        cell.dateStr === selectedDate ? 'is-selected' : ''
      ].join(' ');

      html += `
        <div class="${cellClasses}" data-date="${cell.dateStr}">
          <div class="month-cell-header">
            <button type="button" class="month-day-num" data-jump-day="${cell.dateStr}" title="切換至此日視圖">${cell.day}</button>
            <button type="button" class="month-add-btn" data-add-date="${cell.dateStr}" title="新增行程">+</button>
          </div>
          <div class="month-cell-events">
            ${visible
              .map((ev) => {
                const cat = getCategoryInfo(ev.category, categories);
                const timePrefix = ev.startTime ? `<span class="chip-time">${ev.startTime}</span>` : '';
                return `
                  <button
                    type="button"
                    class="month-event-chip${ev.isCompleted ? ' is-completed' : ''}"
                    data-event-id="${DateUtils.escapeHtml(ev.id)}"
                    style="--event-color:${cat.color};"
                    title="${DateUtils.escapeHtml(ev.title)}"
                  >
                    <span class="chip-dot"></span>
                    ${timePrefix}
                    <span class="chip-title">${DateUtils.escapeHtml(ev.title)}</span>
                  </button>
                `;
              })
              .join('')}
            ${
              overflow > 0
                ? `<button type="button" class="month-more-btn" data-jump-day="${cell.dateStr}">+ 還有 ${overflow} 筆</button>`
                : ''
            }
          </div>
        </div>
      `;
    }

    html += '</div></div>';
    container.innerHTML = html;

    // Bind events
    container.querySelectorAll('[data-jump-day]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        onJumpToDay(btn.dataset.jumpDay);
      });
    });

    container.querySelectorAll('[data-add-date]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        onCreateEvent({ date: btn.dataset.addDate, startTime: '09:00' });
      });
    });

    container.querySelectorAll('.month-event-chip').forEach((chip) => {
      chip.addEventListener('click', (e) => {
        e.stopPropagation();
        const found = events.find((ev) => ev.id === chip.dataset.eventId);
        if (found) onEditItem(found);
      });
    });

    container.querySelectorAll('.month-cell').forEach((cellEl) => {
      const dateStr = cellEl.dataset.date;
      cellEl.addEventListener('click', () => {
        onSelectDate(dateStr);
        onCreateEvent({ date: dateStr, startTime: '09:00' });
      });

      cellEl.addEventListener('dragover', (e) => {
        const types = Array.from(e.dataTransfer ? e.dataTransfer.types : []);
        if (!types.includes('application/x-timeblock-todo') && !types.includes('text/plain')) return;
        e.preventDefault();
        cellEl.classList.add('is-drop-target');
      });
      cellEl.addEventListener('dragleave', () => {
        cellEl.classList.remove('is-drop-target');
      });
      cellEl.addEventListener('drop', (e) => {
        e.preventDefault();
        cellEl.classList.remove('is-drop-target');
        const todoId =
          (e.dataTransfer && e.dataTransfer.getData('application/x-timeblock-todo')) ||
          (e.dataTransfer && e.dataTransfer.getData('text/plain'));
        if (todoId && typeof onDropTodo === 'function') {
          onDropTodo(todoId, dateStr, '09:00');
        }
      });
    });
  }

  /* ==================== WEEK VIEW ==================== */
  function renderWeekView(container, ctx) {
    saveScrollTop(container);
    const {
      selectedDate,
      events,
      categories,
      onJumpToDay,
      onCreateEvent,
      onEditItem,
      onToggleComplete,
      onMoveEvent,
      onResizeEvent,
      onDropTodo
    } = ctx;

    const hourHeight = Constants.WEEK_HOUR_HEIGHT;
    const totalHeight = TOTAL_HOURS * hourHeight;
    const weekDates = DateUtils.getWeekDates(selectedDate);
    const todayStr = DateUtils.getTodayStr();

    const allDayByDate = {};
    const timedByDate = {};
    for (const d of weekDates) {
      allDayByDate[d] = [];
      timedByDate[d] = [];
    }

    for (const ev of events) {
      if (!ev.date || !allDayByDate[ev.date]) continue;
      if (!ev.startTime) {
        allDayByDate[ev.date].push(ev);
      } else {
        timedByDate[ev.date].push(ev);
      }
    }

    const headerCellsHtml = weekDates
      .map((dateStr) => {
        const d = DateUtils.parseDate(dateStr);
        const weekday = DateUtils.getWeekdayLabel(dateStr);
        const isToday = dateStr === todayStr;
        const isSelected = dateStr === selectedDate;
        return `
          <button
            type="button"
            class="week-day-header${isToday ? ' is-today' : ''}${isSelected ? ' is-selected' : ''}"
            data-jump-day="${dateStr}"
            title="切換至 ${dateStr} 日視圖"
          >
            <span class="week-header-weekday">${weekday}</span>
            <span class="week-header-num">${d.getDate()}</span>
          </button>
        `;
      })
      .join('');

    const allDayCellsHtml = weekDates
      .map((dateStr) => {
        const chips = allDayByDate[dateStr]
          .map((ev) => {
            const cat = getCategoryInfo(ev.category, categories);
            return `
              <button
                type="button"
                class="allday-chip${ev.isCompleted ? ' is-completed' : ''}"
                data-event-id="${DateUtils.escapeHtml(ev.id)}"
                style="--event-color:${cat.color};"
              >${DateUtils.escapeHtml(ev.title)}</button>
            `;
          })
          .join('');
        return `<div class="week-allday-cell" data-allday-date="${dateStr}">${chips}</div>`;
      })
      .join('');

    const columnsHtml = weekDates
      .map((dateStr) => {
        const isToday = dateStr === todayStr;
        const laidOut = layoutOverlappingEvents(timedByDate[dateStr]);
        const cardsHtml = laidOut.map((item) => createTimelineEventCardHtml(item, hourHeight, false, categories)).join('');
        return `
          <div class="week-day-col${isToday ? ' is-today' : ''}" data-date="${dateStr}" style="height:${totalHeight}px">
            <div class="col-grid-lines">${renderHourGridLinesHtml(hourHeight)}</div>
            ${isToday ? renderNowIndicatorHtml(hourHeight) : ''}
            <div class="col-events-layer">${cardsHtml}</div>
          </div>
        `;
      })
      .join('');

    container.innerHTML = `
      <div class="week-view">
        <div class="week-scroll-x">
          <div class="week-sticky-top">
            <div class="week-header-row">
              <div class="week-gutter-head">GMT+8</div>
              ${headerCellsHtml}
            </div>
            <div class="week-allday-row">
              <div class="week-allday-label">全天</div>
              ${allDayCellsHtml}
            </div>
          </div>
          <div class="timeline-scroll-area">
            <div class="week-timeline-body">
              <div class="time-gutter" style="height:${totalHeight}px">${renderHourGutterHtml(hourHeight)}</div>
              <div class="week-columns-wrap">${columnsHtml}</div>
            </div>
          </div>
        </div>
      </div>
    `;

    restoreOrDefaultScroll(container, hourHeight);

    container.querySelectorAll('.week-day-header').forEach((btn) => {
      btn.addEventListener('click', () => onJumpToDay(btn.dataset.jumpDay));
    });

    container.querySelectorAll('.allday-chip').forEach((chip) => {
      chip.addEventListener('click', (e) => {
        e.stopPropagation();
        const found = events.find((ev) => ev.id === chip.dataset.eventId);
        if (found) onEditItem(found);
      });
    });

    container.querySelectorAll('.week-allday-cell').forEach((cell) => {
      cell.addEventListener('click', () => {
        onCreateEvent({ date: cell.dataset.alldayDate, startTime: null });
      });
    });

    const weekColumnEls = Array.from(container.querySelectorAll('.week-day-col'));

    weekColumnEls.forEach((colEl) => {
      const dateStr = colEl.dataset.date;
      attachTimelineDropHandlers(colEl, dateStr, hourHeight, onDropTodo);

      colEl.addEventListener('click', (e) => {
        if (e.target.closest('.timeline-event-card')) return;
        const rect = colEl.getBoundingClientRect();
        const relY = Math.max(0, e.clientY - rect.top);
        const mins = offsetYToMins(relY, hourHeight, 30);
        onCreateEvent({ date: dateStr, startTime: DateUtils.minutesToTime(mins) });
      });
    });

    container.querySelectorAll('.timeline-event-card').forEach((cardEl) => {
      const evItem = events.find((ev) => ev.id === cardEl.dataset.id);
      if (!evItem) return;
      attachCardPointerHandlers(cardEl, evItem, {
        hourHeight,
        weekColumnEls,
        weekDates,
        onMoveEvent,
        onResizeEvent,
        onEditItem,
        onToggleComplete
      });
    });
  }

  /* ==================== DAY VIEW (STRUCTURED STYLE) ==================== */
  function renderDayView(container, ctx) {
    saveScrollTop(container);
    const {
      selectedDate,
      events,
      categories,
      onCreateEvent,
      onEditItem,
      onToggleComplete,
      onMoveEvent,
      onResizeEvent,
      onDropTodo
    } = ctx;

    const hourHeight = Constants.DAY_HOUR_HEIGHT;
    const totalHeight = TOTAL_HOURS * hourHeight;
    const todayStr = DateUtils.getTodayStr();
    const isToday = selectedDate === todayStr;
    const parsed = DateUtils.parseDate(selectedDate);
    const weekday = DateUtils.getWeekdayLabel(selectedDate);

    const dayEvents = events.filter((ev) => ev.date === selectedDate);
    const allDayEvents = dayEvents.filter((ev) => !ev.startTime);
    const timedEvents = dayEvents.filter((ev) => Boolean(ev.startTime));

    const completedCount = dayEvents.filter((ev) => ev.isCompleted).length;
    const laidOut = layoutOverlappingEvents(timedEvents);
    const freeGaps = DateUtils.computeFreeTimeGaps(timedEvents, Constants.FREE_TIME_THRESHOLD);

    const allDaySectionHtml = allDayEvents.length
      ? `
        <div class="day-allday-bar">
          <span class="day-allday-tag">全天</span>
          <div class="day-allday-list">
            ${allDayEvents
              .map((ev) => {
                const cat = getCategoryInfo(ev.category, categories);
                return `
                  <div class="day-allday-item${ev.isCompleted ? ' is-completed' : ''}" data-event-id="${DateUtils.escapeHtml(ev.id)}" style="--event-color:${cat.color};">
                    <button type="button" class="event-check-btn${ev.isCompleted ? ' checked' : ''}" data-toggle-id="${DateUtils.escapeHtml(ev.id)}" aria-label="切換完成狀態">${renderCheckIcon()}</button>
                    <span class="allday-title">${DateUtils.escapeHtml(ev.title)}</span>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>
      `
      : '';

    const freeGapsHtml = freeGaps
      .map((gap) => {
        const topPx = minsToPx(gap.startMins, hourHeight);
        const heightPx = ((gap.endMins - gap.startMins) / 60) * hourHeight;
        const startTimeStr = DateUtils.minutesToTime(gap.startMins);
        return `
          <div
            class="free-time-gap"
            data-gap-start="${startTimeStr}"
            data-gap-duration="${gap.durationMins}"
            style="top:${topPx}px; height:${heightPx}px;"
            title="點擊在 ${startTimeStr} 安排行程"
          >
            <div class="free-time-line"></div>
            <button type="button" class="free-time-pill">${DateUtils.escapeHtml(gap.label)}</button>
            <div class="free-time-line"></div>
          </div>
        `;
      })
      .join('');

    const cardsHtml = laidOut.map((item) => createTimelineEventCardHtml(item, hourHeight, true, categories)).join('');

    container.innerHTML = `
      <div class="day-view">
        <div class="day-summary-header">
          <div class="day-summary-left">
            <div class="day-date-badge${isToday ? ' is-today' : ''}">
              <span class="day-badge-month">${parsed.getMonth() + 1}月</span>
              <span class="day-badge-num">${parsed.getDate()}</span>
            </div>
            <div>
              <h2 class="day-heading">
                ${parsed.getFullYear()} 年 ${parsed.getMonth() + 1} 月 ${parsed.getDate()} 日 ${weekday}
                ${isToday ? '<span class="today-pill">今天</span>' : ''}
              </h2>
              <p class="day-subheading">
                共 ${dayEvents.length} 個行程 · 已完成 ${completedCount} 個${freeGaps.length ? ` · 偵測到 ${freeGaps.length} 段空檔時間` : ''}
              </p>
            </div>
          </div>
          <button type="button" id="btn-day-quick-add" class="btn btn-ghost btn-sm">+ 安排時間箱</button>
        </div>

        ${allDaySectionHtml}

        <div class="timeline-scroll-area">
          <div class="day-timeline-body">
            <div class="time-gutter" style="height:${totalHeight}px">${renderHourGutterHtml(hourHeight)}</div>
            <div class="day-timeline-col" data-date="${selectedDate}" style="height:${totalHeight}px">
              <div class="col-grid-lines">${renderHourGridLinesHtml(hourHeight)}</div>
              ${isToday ? renderNowIndicatorHtml(hourHeight) : ''}
              <div class="free-gaps-layer">${freeGapsHtml}</div>
              <div class="col-events-layer">${cardsHtml}</div>
            </div>
          </div>
        </div>
      </div>
    `;

    restoreOrDefaultScroll(container, hourHeight);

    const quickAddBtn = container.querySelector('#btn-day-quick-add');
    if (quickAddBtn) {
      quickAddBtn.addEventListener('click', () => {
        onCreateEvent({ date: selectedDate, startTime: '09:00' });
      });
    }

    // All-day items interactions
    container.querySelectorAll('.day-allday-item').forEach((itemEl) => {
      itemEl.addEventListener('click', (e) => {
        if (e.target.closest('.event-check-btn')) return;
        const found = events.find((ev) => ev.id === itemEl.dataset.eventId);
        if (found) onEditItem(found);
      });
    });

    container.querySelectorAll('[data-toggle-id]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        onToggleComplete(btn.dataset.toggleId);
      });
    });

    // Free time click to schedule
    container.querySelectorAll('.free-time-gap').forEach((gapEl) => {
      gapEl.addEventListener('click', (e) => {
        e.stopPropagation();
        const startTime = gapEl.dataset.gapStart;
        const gapDur = Number(gapEl.dataset.gapDuration) || 60;
        onCreateEvent({
          date: selectedDate,
          startTime,
          duration: Math.min(60, gapDur)
        });
      });
    });

    const dayColEl = container.querySelector('.day-timeline-col');
    if (dayColEl) {
      attachTimelineDropHandlers(dayColEl, selectedDate, hourHeight, onDropTodo);
      dayColEl.addEventListener('click', (e) => {
        if (e.target.closest('.timeline-event-card') || e.target.closest('.free-time-gap')) return;
        const rect = dayColEl.getBoundingClientRect();
        const relY = Math.max(0, e.clientY - rect.top);
        const mins = offsetYToMins(relY, hourHeight, 30);
        onCreateEvent({ date: selectedDate, startTime: DateUtils.minutesToTime(mins) });
      });
    }

    container.querySelectorAll('.timeline-event-card').forEach((cardEl) => {
      const evItem = events.find((ev) => ev.id === cardEl.dataset.id);
      if (!evItem) return;
      attachCardPointerHandlers(cardEl, evItem, {
        hourHeight,
        weekColumnEls: null,
        weekDates: null,
        onMoveEvent,
        onResizeEvent,
        onEditItem,
        onToggleComplete
      });
    });
  }

  function render(container, ctx) {
    if (!container) return;
    if (ctx.view === 'month') {
      renderMonthView(container, ctx);
    } else if (ctx.view === 'week') {
      renderWeekView(container, ctx);
    } else {
      renderDayView(container, ctx);
    }
  }

  App.CalendarView = {
    render,
    layoutOverlappingEvents
  };
})(window);
