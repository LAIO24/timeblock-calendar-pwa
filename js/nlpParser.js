(function (global) {
  'use strict';

  const App = (global.TimeBlockApp = global.TimeBlockApp || {});

  const CN_NUMERALS = {
    '零': 0, '〇': 0, '一': 1, '二': 2, '兩': 2, '三': 3, '四': 4,
    '五': 5, '六': 6, '七': 7, '八': 8, '九': 9, '十': 10,
    '十一': 11, '十二': 12
  };

  // Monday = 0 ... Sunday = 6
  const WEEKDAY_OFFSET = {
    '一': 0, '二': 1, '三': 2, '四': 3, '五': 4, '六': 5, '日': 6, '天': 6
  };

  function parseChineseOrArabicHour(token) {
    if (!token) return null;
    if (/^\d{1,2}$/.test(token)) {
      const n = Number(token);
      return n >= 0 && n <= 23 ? n : null;
    }
    if (Object.prototype.hasOwnProperty.call(CN_NUMERALS, token)) {
      return CN_NUMERALS[token];
    }
    if (token.startsWith('十') && token.length === 2 && CN_NUMERALS[token[1]] !== undefined) {
      return 10 + CN_NUMERALS[token[1]];
    }
    if (token.startsWith('二十') && token.length === 3 && CN_NUMERALS[token[2]] !== undefined) {
      return 20 + CN_NUMERALS[token[2]];
    }
    return null;
  }

  function parseMinuteToken(token) {
    if (!token) return 0;
    if (token === '半') return 30;
    const digits = token.replace(/[^\d]/g, '');
    if (!digits) return 0;
    const m = Number(digits);
    return m >= 0 && m <= 59 ? m : 0;
  }

  function applyPeriodToHour(hour, period) {
    if (hour === null) return null;
    if (!period) return hour;
    if (/^(下午|傍晚|晚間|晚上|今晚|明晚)$/.test(period)) {
      if (hour >= 1 && hour <= 11) return hour + 12;
      return hour;
    }
    if (period === '中午') {
      if (hour >= 1 && hour <= 5) return hour + 12;
      return hour;
    }
    if (/^(凌晨|清晨|早上|上午)$/.test(period)) {
      if (hour === 12) return 0;
      return hour;
    }
    return hour;
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function resolveMonthDay(month, day, todayStr, DateUtils) {
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    const today = DateUtils.parseDate(todayStr);
    let year = today.getFullYear();
    const candidate = new Date(year, month - 1, day);
    if (candidate.getMonth() + 1 !== month || candidate.getDate() !== day) return null;

    // Roll into next year if the specified date is more than 180 days in the past
    const diffDays = (candidate - today) / 86400000;
    if (diffDays < -180) {
      year += 1;
    }
    return `${year}-${pad2(month)}-${pad2(day)}`;
  }

  function matchCategory(tagText, categories) {
    const list = Array.isArray(categories) && categories.length ? categories : [{ key: '工作', label: '工作' }];
    if (!tagText) return list[0].key;
    const lower = tagText.toLowerCase();
    const exact = list.find((c) => c.key === tagText || c.label === tagText);
    if (exact) return exact.key;
    const caseInsensitive = list.find(
      (c) => c.key.toLowerCase() === lower || c.label.toLowerCase() === lower
    );
    if (caseInsensitive) return caseInsensitive.key;
    const partial = list.find(
      (c) => c.label.toLowerCase().includes(lower) || lower.includes(c.label.toLowerCase())
    );
    return partial ? partial.key : list[0].key;
  }

  function parse(rawText, options) {
    const opts = options || {};
    const DateUtils = opts.DateUtils || App.DateUtils;
    const todayStr = opts.todayStr || DateUtils.getTodayStr();
    const categories = opts.categories || App.Constants.DEFAULT_CATEGORIES;

    const trimmedOriginal = String(rawText || '').trim();
    if (!trimmedOriginal) return null;

    let working = trimmedOriginal;

    // 1. Category Hashtags (#標籤)
    let matchedTag = null;
    working = working.replace(/#([^\s#]+)/g, (_, tag) => {
      if (!matchedTag) matchedTag = tag;
      return ' ';
    });
    const category = matchCategory(matchedTag, categories);

    // 2. Explicit Inbox / Task keywords
    let isInbox = false;
    let forceTask = false;
    working = working.replace(/(?:^|\s)(收集箱|待辦箱|未排期)(?=\s|$)/g, () => {
      isInbox = true;
      forceTask = true;
      return ' ';
    });
    working = working.replace(/(?:^|\s)待辦(?=\s|$)/g, () => {
      forceTask = true;
      return ' ';
    });

    // 3. Date Parsing
    let parsedDate = null;
    let implicitPeriod = null;

    // Shorthand: 今晚 / 明晚 / 後天晚上
    working = working.replace(/(今天|今日|明天|明日|後天|大後天)?\s*(今晚|明晚)/g, (_, _prefix, combo) => {
      if (combo === '今晚') {
        parsedDate = todayStr;
        implicitPeriod = '晚上';
      } else if (combo === '明晚') {
        parsedDate = DateUtils.addDays(todayStr, 1);
        implicitPeriod = '晚上';
      }
      return ' ';
    });

    if (!parsedDate) {
      working = working.replace(/(大後天|後天|明天|明日|今天|今日)/, (match) => {
        if (match === '今天' || match === '今日') parsedDate = todayStr;
        else if (match === '明天' || match === '明日') parsedDate = DateUtils.addDays(todayStr, 1);
        else if (match === '後天') parsedDate = DateUtils.addDays(todayStr, 2);
        else if (match === '大後天') parsedDate = DateUtils.addDays(todayStr, 3);
        return ' ';
      });
    }

    if (!parsedDate) {
      working = working.replace(/(下週|下星期|這週|本週|這星期|本星期)([一二三四五六日天])/, (_, prefix, wd) => {
        const weekStart = DateUtils.getWeekStart(todayStr);
        const offset = WEEKDAY_OFFSET[wd];
        const addWeeks = prefix.startsWith('下') ? 7 : 0;
        parsedDate = DateUtils.addDays(weekStart, addWeeks + offset);
        return ' ';
      });
    }

    if (!parsedDate) {
      working = working.replace(/(?:^|\s)(?:週|星期)([一二三四五六日天])(?=\s|$|早|上|中|下|晚|凌|清|\d)/, (_, wd) => {
        const weekStart = DateUtils.getWeekStart(todayStr);
        const offset = WEEKDAY_OFFSET[wd];
        let candidate = DateUtils.addDays(weekStart, offset);
        if (candidate < todayStr) {
          candidate = DateUtils.addDays(candidate, 7);
        }
        parsedDate = candidate;
        return ' ';
      });
    }

    if (!parsedDate) {
      working = working.replace(/(\d{1,2})\s*月\s*(\d{1,2})\s*[日號]?/, (full, mStr, dStr) => {
        const resolved = resolveMonthDay(Number(mStr), Number(dStr), todayStr, DateUtils);
        if (resolved) {
          parsedDate = resolved;
          return ' ';
        }
        return full;
      });
    }

    if (!parsedDate) {
      working = working.replace(/(?:^|\s)(\d{1,2})\/(\d{1,2})(?=\s|$|[^\d])/, (full, mStr, dStr) => {
        const resolved = resolveMonthDay(Number(mStr), Number(dStr), todayStr, DateUtils);
        if (resolved) {
          parsedDate = resolved;
          return ' ';
        }
        return full;
      });
    }

    // 4. Optional Duration Parsing (e.g. 1.5小時 / 90分鐘)
    let parsedDuration = 60;
    working = working.replace(/(\d+(?:\.\d+)?)\s*(?:個?小時|hr|h)(?=\s|$|[^\w])/i, (full, numStr) => {
      const mins = Math.round(Number(numStr) * 60);
      if (mins >= 15 && mins <= 720) {
        parsedDuration = mins;
        return ' ';
      }
      return full;
    });
    working = working.replace(/(\d+)\s*分鐘/, (full, numStr) => {
      const mins = Number(numStr);
      if (mins >= 15 && mins <= 720) {
        parsedDuration = mins;
        return ' ';
      }
      return full;
    });

    // 5. Time & Period Parsing
    let startTime = null;
    const cnHourPattern = '(?:二十[一二三]?|十[一二]?|[零〇一二兩三四五六七八九]|\\d{1,2})';
    const periodPattern = '(凌晨|清晨|早上|上午|中午|下午|傍晚|晚間|晚上)';

    // Pattern A: HH:mm (with optional period prefix)
    const colonRegex = new RegExp(`(?:${periodPattern}\\s*)?(\\d{1,2}):(\\d{2})`);
    const colonMatch = working.match(colonRegex);
    if (colonMatch) {
      const period = colonMatch[1] || implicitPeriod;
      let hour = Number(colonMatch[2]);
      const minute = Number(colonMatch[3]);
      if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
        hour = applyPeriodToHour(hour, period);
        if (hour >= 0 && hour <= 23) {
          startTime = `${pad2(hour)}:${pad2(minute)}`;
          working = working.replace(colonMatch[0], ' ');
        }
      }
    }

    // Pattern B: Chinese X點 / X點半 / X點Y分
    if (!startTime) {
      const dianRegex = new RegExp(
        `(?:${periodPattern}\\s*)?(${cnHourPattern})\\s*(?:點|時)(半|\\d{1,2}\\s*分?)?`
      );
      const dianMatch = working.match(dianRegex);
      if (dianMatch) {
        const period = dianMatch[1] || implicitPeriod;
        const rawHour = parseChineseOrArabicHour(dianMatch[2]);
        const minute = parseMinuteToken(dianMatch[3]);
        const hour24 = applyPeriodToHour(rawHour, period);
        if (hour24 !== null && hour24 >= 0 && hour24 <= 23) {
          startTime = `${pad2(hour24)}:${pad2(minute)}`;
          working = working.replace(dianMatch[0], ' ');
        }
      }
    }

    // Clean title
    const cleanedTitle = working.replace(/\s+/g, ' ').replace(/^[\s,，、\-]+|[\s,，、\-]+$/g, '').trim();
    const title = cleanedTitle || trimmedOriginal;

    // 6. Determine final type & date
    const type = startTime && !forceTask ? 'event' : 'task';
    let finalDate = parsedDate;
    if (type === 'event') {
      finalDate = parsedDate || todayStr;
    } else if (isInbox || (forceTask && !parsedDate)) {
      finalDate = null;
    } else {
      finalDate = parsedDate || todayStr;
    }

    let previewText = '';
    if (type === 'event') {
      previewText = `📅 ${finalDate} ${startTime} | ${title} | 分類：${category}`;
    } else if (finalDate === null) {
      previewText = `📥 收集箱 | ${title} | 分類：${category}`;
    } else {
      previewText = `✅ ${finalDate} 待辦 | ${title} | 分類：${category}`;
    }

    return {
      title,
      category,
      type,
      date: finalDate,
      startTime: type === 'event' ? startTime : null,
      duration: parsedDuration,
      isCompleted: false,
      notes: '',
      previewText
    };
  }

  App.NlpParser = {
    parse
  };
})(window);
