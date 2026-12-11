(function (global) {
  'use strict';

  const App = (global.TimeBlockApp = global.TimeBlockApp || {});

  const DEFAULT_CATEGORIES = [
    { key: '工作', label: '工作', color: '#3B82F6' },
    { key: '日常', label: '日常', color: '#F59E0B' },
    { key: '健康', label: '健康', color: '#10B981' },
    { key: '學習', label: '學習', color: '#8B5CF6' },
    { key: '社交', label: '社交', color: '#EC4899' }
  ];

  const PRESET_COLORS = [
    '#3B82F6',
    '#F59E0B',
    '#10B981',
    '#8B5CF6',
    '#EC4899',
    '#EF4444',
    '#06B6D4',
    '#6366F1',
    '#84CC16',
    '#64748B'
  ];

  const CATEGORY_MAP = DEFAULT_CATEGORIES.reduce((acc, cat) => {
    acc[cat.key] = cat;
    return acc;
  }, {});

  function createMockData(todayStr, DateUtils) {
    const yesterdayStr = DateUtils.addDays(todayStr, -1);
    const tomorrowStr = DateUtils.addDays(todayStr, 1);

    return [
      {
        id: 'seed-event-1',
        title: '產品週會與 Q4 里程碑對齊',
        category: '工作',
        type: 'event',
        date: todayStr,
        startTime: '09:00',
        duration: 90,
        isCompleted: true,
        notes: '確認設計稿交付時程與開發優先順序'
      },
      {
        id: 'seed-event-2',
        title: '與設計夥伴午餐交流',
        category: '社交',
        type: 'event',
        date: todayStr,
        startTime: '12:00',
        duration: 60,
        isCompleted: false,
        notes: '討論下季介面改版靈感'
      },
      {
        id: 'seed-event-3',
        title: '深入研究時間箱與高效專注法',
        category: '學習',
        type: 'event',
        date: todayStr,
        startTime: '15:00',
        duration: 90,
        isCompleted: false,
        notes: '整理 Pomodoro 與 Time Blocking 的整合筆記'
      },
      {
        id: 'seed-event-4',
        title: '河濱公園慢跑 5 公里',
        category: '健康',
        type: 'event',
        date: todayStr,
        startTime: '18:30',
        duration: 60,
        isCompleted: false,
        notes: '跑後伸展 10 分鐘，記得補水'
      },
      {
        id: 'seed-event-allday-1',
        title: '繳交水電與網路帳單',
        category: '日常',
        type: 'event',
        date: todayStr,
        startTime: null,
        duration: 60,
        isCompleted: false,
        notes: '使用行動支付完成自動扣款設定'
      },
      {
        id: 'seed-event-tomorrow-1',
        title: '整理每週專案進度簡報',
        category: '工作',
        type: 'event',
        date: tomorrowStr,
        startTime: '10:00',
        duration: 60,
        isCompleted: false,
        notes: '彙整本週 KPI 與風險清單'
      },
      {
        id: 'seed-task-rollover-1',
        title: '整理上週專案會議紀錄',
        category: '工作',
        type: 'task',
        date: yesterdayStr,
        startTime: null,
        duration: 60,
        isCompleted: false,
        notes: '將待辦結論同步至團隊文件'
      },
      {
        id: 'seed-task-today-1',
        title: '回覆客戶需求確認信件',
        category: '工作',
        type: 'task',
        date: todayStr,
        startTime: null,
        duration: 60,
        isCompleted: false,
        notes: '附上更新後的報價明細'
      },
      {
        id: 'seed-task-today-2',
        title: '採買本週新鮮蔬果與燕麥奶',
        category: '日常',
        type: 'task',
        date: todayStr,
        startTime: null,
        duration: 60,
        isCompleted: false,
        notes: ''
      },
      {
        id: 'seed-task-inbox-1',
        title: '規劃下個月週末小旅行行程',
        category: '社交',
        type: 'task',
        date: null,
        startTime: null,
        duration: 60,
        isCompleted: false,
        notes: '查詢宜蘭或台南兩天一夜民宿'
      },
      {
        id: 'seed-task-inbox-2',
        title: '閱讀《原子習慣》第 5 章並做摘要',
        category: '學習',
        type: 'task',
        date: null,
        startTime: null,
        duration: 60,
        isCompleted: false,
        notes: ''
      },
      {
        id: 'seed-task-inbox-3',
        title: '預約年度健康檢查',
        category: '健康',
        type: 'task',
        date: null,
        startTime: null,
        duration: 60,
        isCompleted: false,
        notes: '選擇含心血管與視力項目的方案'
      }
    ];
  }

  App.Constants = {
    STORAGE_KEY: 'timeflow_items_v1',
    CATEGORIES_KEY: 'timeflow_categories_v1',
    THEME_KEY: 'timeflow_theme_v1',
    GAS_URL_KEY: 'timeflow_gas_url_v1',
    DEFAULT_GAS_URL: 'https://script.google.com/macros/s/AKfycbwuds7WzwF7L4kz6wm0-Nhm4vGbgefLnkkdwGM_an-aCxCoWANJ0ahxwk95dezkxdekzw/exec',
    SYNC_DEBOUNCE_MS: 800,
    TIMELINE_START_HOUR: 6,
    TIMELINE_END_HOUR: 24,
    WEEK_HOUR_HEIGHT: 60,
    DAY_HOUR_HEIGHT: 76,
    SNAP_MINUTES: 15,
    MIN_DURATION: 15,
    DEFAULT_DURATION: 60,
    FREE_TIME_THRESHOLD: 30,
    DEFAULT_CATEGORIES,
    PRESET_COLORS,
    CATEGORIES: DEFAULT_CATEGORIES,
    CATEGORY_MAP,
    createMockData
  };
})(window);
