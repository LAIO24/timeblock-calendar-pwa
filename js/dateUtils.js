(function (global) {
  'use strict';

  const App = (global.TimeBlockApp = global.TimeBlockApp || {});
  const WEEKDAY_LABELS = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  /** Format Date instance to local YYYY-MM-DD (never UTC toISOString). */
  function formatDate(date) {
    const y = date.getFullYear();
    const m = pad2(date.getMonth() + 1);
    const d = pad2(date.getDate());
    return `${y}-${m}-${d}`;
  }

  /** Parse local YYYY-MM-DD string into a Date at local midnight. */
  function parseDate(dateStr) {
    const parts = String(dateStr).split('-').map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function getTodayStr() {
    return formatDate(new Date());
  }

  function addDays(dateStr, delta) {
    const d = parseDate(dateStr);
    d.setDate(d.getDate() + delta);
    return formatDate(d);
  }

  function addMonths(dateStr, delta) {
    const d = parseDate(dateStr);
    const targetDay = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + delta);
    const daysInMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
    d.setDate(Math.min(targetDay, daysInMonth));
    return formatDate(d);
  }

  /** Monday-based start of the week for the given YYYY-MM-DD. */
  function getWeekStart(dateStr) {
    const d = parseDate(dateStr);
    const day = d.getDay(); // 0=Sun..6=Sat
    const diff = day === 0 ? -6 : 1 - day;
    d.setDate(d.getDate() + diff);
    return formatDate(d);
  }

  function getWeekDates(dateStr) {
    const monday = getWeekStart(dateStr);
    const dates = [];
    for (let i = 0; i < 7; i++) {
      dates.push(addDays(monday, i));
    }
    return dates;
  }

  /** Compute ISO-8601 week number (1..53). */
  function getISOWeekNumber(dateStr) {
    const d = parseDate(dateStr);
    const utc = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const dayNum = utc.getUTCDay() || 7;
    utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
    return Math.ceil(((utc - yearStart) / 86400000 + 1) / 7);
  }

  /** Build a 7x5 or 7x6 Monday-first month grid. */
  function getMonthGrid(dateStr) {
    const ref = parseDate(dateStr);
    const year = ref.getFullYear();
    const month = ref.getMonth(); // 0-indexed
    const firstOfMonth = new Date(year, month, 1);
    const firstWeekday = firstOfMonth.getDay(); // 0=Sun..6=Sat
    const leadingDays = firstWeekday === 0 ? 6 : firstWeekday - 1;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const totalCells = leadingDays + daysInMonth > 35 ? 42 : 35;

    const startDateStr = addDays(formatDate(firstOfMonth), -leadingDays);
    const todayStr = getTodayStr();
    const cells = [];

    for (let i = 0; i < totalCells; i++) {
      const cellStr = addDays(startDateStr, i);
      const cellDate = parseDate(cellStr);
      cells.push({
        dateStr: cellStr,
        day: cellDate.getDate(),
        isCurrentMonth: cellDate.getMonth() === month && cellDate.getFullYear() === year,
        isToday: cellStr === todayStr
      });
    }

    return { year, month: month + 1, cells };
  }

  function getWeekdayLabel(dateStr) {
    const d = parseDate(dateStr);
    return WEEKDAY_LABELS[d.getDay()];
  }

  function formatShortDate(dateStr) {
    if (!dateStr) return '';
    const d = parseDate(dateStr);
    return `${d.getMonth() + 1}/${d.getDate()}`;
  }

  function timeToMinutes(hhmm) {
    if (!hhmm || typeof hhmm !== 'string') return null;
    const match = hhmm.match(/^(\d{1,2}):(\d{2})$/);
    if (!match) return null;
    const h = Number(match[1]);
    const m = Number(match[2]);
    if (Number.isNaN(h) || Number.isNaN(m)) return null;
    return h * 60 + m;
  }

  function minutesToTime(totalMins) {
    const clamped = Math.max(0, Math.min(24 * 60, Math.round(totalMins)));
    const h = Math.floor(clamped / 60);
    const m = clamped % 60;
    return `${pad2(h)}:${pad2(m)}`;
  }

  function snapMinutes(mins, step) {
    const s = step || 15;
    return Math.round(mins / s) * s;
  }

  function formatDurationZh(mins) {
    const total = Math.max(0, Math.round(mins));
    const hours = Math.floor(total / 60);
    const rem = total % 60;
    if (hours > 0 && rem > 0) return `${hours} 小時 ${rem} 分`;
    if (hours > 0) return `${hours} 小時`;
    return `${rem} 分鐘`;
  }

  function formatTimeRange(startTime, duration) {
    const startMins = timeToMinutes(startTime);
    if (startMins === null) return '';
    const endMins = Math.min(24 * 60, startMins + (Number(duration) || 60));
    return `${minutesToTime(startMins)} – ${minutesToTime(endMins)}`;
  }

  /**
   * Compute free-time gaps strictly greater than thresholdMins between timed events.
   * Overlapping or contiguous events are merged into busy intervals first.
   */
  function computeFreeTimeGaps(events, thresholdMins) {
    const threshold = typeof thresholdMins === 'number' ? thresholdMins : 30;
    const intervals = (events || [])
      .filter((ev) => ev && ev.startTime)
      .map((ev) => {
        const start = timeToMinutes(ev.startTime);
        const dur = Number(ev.duration) || 60;
        return start === null ? null : { start, end: Math.min(24 * 60, start + dur) };
      })
      .filter((iv) => iv && iv.end > iv.start)
      .sort((a, b) => a.start - b.start);

    if (intervals.length < 2) return [];

    const merged = [Object.assign({}, intervals[0])];
    for (let i = 1; i < intervals.length; i++) {
      const prev = merged[merged.length - 1];
      const curr = intervals[i];
      if (curr.start <= prev.end) {
        prev.end = Math.max(prev.end, curr.end);
      } else {
        merged.push(Object.assign({}, curr));
      }
    }

    const gaps = [];
    for (let i = 0; i < merged.length - 1; i++) {
      const gapStart = merged[i].end;
      const gapEnd = merged[i + 1].start;
      const durationMins = gapEnd - gapStart;
      if (durationMins > threshold) {
        gaps.push({
          startMins: gapStart,
          endMins: gapEnd,
          durationMins,
          label: `✨ 空閒時間：${formatDurationZh(durationMins)}`
        });
      }
    }
    return gaps;
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Auto-rollover uncompleted tasks whose date is earlier than todayStr to todayStr.
   * Returns a new array (never mutates input items) and rolledOverCount.
   */
  function applyAutoRollover(items, todayStr) {
    let rolledOverCount = 0;
    const nextItems = (items || []).map((item) => {
      if (
        item &&
        item.type === 'task' &&
        !item.isCompleted &&
        item.date &&
        item.date < todayStr
      ) {
        rolledOverCount += 1;
        const next = Object.assign({}, item, {
          date: todayStr,
          startTime: null,
          isRolledOver: true,
          rolledOverFrom: item.rolledOverFrom || item.date
        });
        delete next.linkedId;
        return next;
      }
      return item;
    });

    return { items: nextItems, rolledOverCount };
  }

  App.DateUtils = {
    formatDate,
    parseDate,
    getTodayStr,
    addDays,
    addMonths,
    getWeekStart,
    getWeekDates,
    getISOWeekNumber,
    getMonthGrid,
    getWeekdayLabel,
    formatShortDate,
    timeToMinutes,
    minutesToTime,
    snapMinutes,
    formatDurationZh,
    formatTimeRange,
    computeFreeTimeGaps,
    applyAutoRollover,
    escapeHtml
  };
})(window);
