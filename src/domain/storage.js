const KEYS = {
  subject: 'app_subject',
  theme: 'app_theme',
  sound: 'app_sound',
  fontScale: 'app_font_scale',
  randomQ: 'setting_random_q',
  randomOpts: 'setting_random_opts',
  instantFeedback: 'setting_instant_feedback',
  examTimer: 'setting_exam_timer',
  swipeNav: 'setting_swipe_nav',
  stageScores: 'app_stage_scores_multi',
  mistakesLegacy: 'app_mistakes_multi',
  bookmarksLegacy: 'app_bookmarks_multi',
  mistakesV2: 'app_mistakes_v2',
  bookmarksV2: 'app_bookmarks_v2',
  activeSession: 'app_active_session_v2',
  streak: 'app_streak_v2',
};

function safeParseJson(raw, fallback) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function normalizeLegacyIds(list, defaultSubject = 'arabic') {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  for (const item of list) {
    if (typeof item === 'string' && item.includes(':')) {
      seen.add(item);
    } else if (typeof item === 'number' || /^\d+$/.test(String(item))) {
      seen.add(`${defaultSubject}:${item}`);
    }
  }
  return [...seen];
}

function getPreviousDay(isoDate) {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

/**
 * Deep storage module wrapping a `localStorage`-compatible adapter.
 * Isolates persistence, legacy ID migration, streaks, session resume, and JSON backups.
 */
export function createAppStorage(adapter) {
  const store = adapter || (typeof window !== 'undefined' ? window.localStorage : null);
  if (!store) {
    throw new Error('Storage adapter is required');
  }

  function readUidList(v2Key, legacyKey) {
    const v2Raw = store.getItem(v2Key);
    if (v2Raw !== null) {
      return normalizeLegacyIds(safeParseJson(v2Raw, []));
    }
    const legacyRaw = store.getItem(legacyKey);
    const migrated = normalizeLegacyIds(safeParseJson(legacyRaw, []));
    if (migrated.length > 0) {
      store.setItem(v2Key, JSON.stringify(migrated));
    }
    return migrated;
  }

  function load() {
    return {
      subject: store.getItem(KEYS.subject) || 'arabic',
      theme: store.getItem(KEYS.theme) || 'dark',
      sound: store.getItem(KEYS.sound) !== 'false',
      fontScale: parseFloat(store.getItem(KEYS.fontScale)) || 1.0,
      randomQ: store.getItem(KEYS.randomQ) !== 'false',
      randomOpts: store.getItem(KEYS.randomOpts) !== 'false',
      instantFeedback: store.getItem(KEYS.instantFeedback) !== 'false',
      examTimer: store.getItem(KEYS.examTimer) !== 'false',
      swipeNav: store.getItem(KEYS.swipeNav) !== 'false',
      stageScores: safeParseJson(store.getItem(KEYS.stageScores), {}),
      mistakes: readUidList(KEYS.mistakesV2, KEYS.mistakesLegacy),
      bookmarks: readUidList(KEYS.bookmarksV2, KEYS.bookmarksLegacy),
      activeSession: safeParseJson(store.getItem(KEYS.activeSession), null),
      streak: safeParseJson(store.getItem(KEYS.streak), { count: 0, lastDate: null, totalAnswered: 0 }),
    };
  }

  function setSetting(name, value) {
    const keyMap = {
      subject: KEYS.subject,
      theme: KEYS.theme,
      sound: KEYS.sound,
      fontScale: KEYS.fontScale,
      random_q: KEYS.randomQ,
      random_opts: KEYS.randomOpts,
      instant_feedback: KEYS.instantFeedback,
      exam_timer: KEYS.examTimer,
      swipe_nav: KEYS.swipeNav,
    };
    const key = keyMap[name];
    if (key) store.setItem(key, String(value));
  }

  function saveStageScore(scoreKey, data) {
    const all = safeParseJson(store.getItem(KEYS.stageScores), {});
    all[scoreKey] = data;
    store.setItem(KEYS.stageScores, JSON.stringify(all));
    return all;
  }

  function addMistake(uid) {
    const list = new Set(readUidList(KEYS.mistakesV2, KEYS.mistakesLegacy));
    list.add(uid);
    const out = [...list];
    store.setItem(KEYS.mistakesV2, JSON.stringify(out));
    return out;
  }

  function removeMistake(uid) {
    const list = new Set(readUidList(KEYS.mistakesV2, KEYS.mistakesLegacy));
    const existed = list.delete(uid);
    const out = [...list];
    store.setItem(KEYS.mistakesV2, JSON.stringify(out));
    return { existed, list: out };
  }

  function toggleBookmark(uid) {
    const list = new Set(readUidList(KEYS.bookmarksV2, KEYS.bookmarksLegacy));
    let added = false;
    if (list.has(uid)) {
      list.delete(uid);
    } else {
      list.add(uid);
      added = true;
    }
    const out = [...list];
    store.setItem(KEYS.bookmarksV2, JSON.stringify(out));
    return { added, list: out };
  }

  function saveActiveSession(sessionData) {
    store.setItem(KEYS.activeSession, JSON.stringify(sessionData));
  }

  function clearActiveSession() {
    store.removeItem(KEYS.activeSession);
  }

  function recordStudyActivity(todayIso = new Date().toISOString().slice(0, 10)) {
    const streak = safeParseJson(store.getItem(KEYS.streak), { count: 0, lastDate: null, totalAnswered: 0 });
    streak.totalAnswered = (streak.totalAnswered || 0) + 1;

    if (streak.lastDate !== todayIso) {
      if (streak.lastDate === getPreviousDay(todayIso)) {
        streak.count = (streak.count || 0) + 1;
      } else {
        streak.count = 1;
      }
      streak.lastDate = todayIso;
    }
    store.setItem(KEYS.streak, JSON.stringify(streak));
    return streak;
  }

  function exportBackup() {
    const data = load();
    return JSON.stringify(
      {
        version: 4,
        exportedAt: new Date().toISOString(),
        data,
      },
      null,
      2,
    );
  }

  function importBackup(rawJson) {
    const parsed = safeParseJson(rawJson, null);
    if (!parsed || typeof parsed !== 'object' || !parsed.data || typeof parsed.data !== 'object') {
      return { success: false, error: 'صيغة ملف النسخة الاحتياطية غير صالحة' };
    }
    const d = parsed.data;
    if (d.stageScores && typeof d.stageScores === 'object') {
      store.setItem(KEYS.stageScores, JSON.stringify(d.stageScores));
    }
    if (Array.isArray(d.mistakes)) {
      store.setItem(KEYS.mistakesV2, JSON.stringify(normalizeLegacyIds(d.mistakes)));
    }
    if (Array.isArray(d.bookmarks)) {
      store.setItem(KEYS.bookmarksV2, JSON.stringify(normalizeLegacyIds(d.bookmarks)));
    }
    if (d.streak && typeof d.streak === 'object') {
      store.setItem(KEYS.streak, JSON.stringify(d.streak));
    }
    return { success: true };
  }

  function resetAll() {
    store.clear();
  }

  return {
    load,
    setSetting,
    saveStageScore,
    addMistake,
    removeMistake,
    toggleBookmark,
    saveActiveSession,
    clearActiveSession,
    recordStudyActivity,
    exportBackup,
    importBackup,
    resetAll,
  };
}
