function normalizeSearchText(input) {
  return String(input || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي');
}

/**
 * Deep module for querying, grouping, and searching the normalized question bank.
 * Assigns each question a collision-free composite `uid` (`${subject}:${id}`).
 */
export function createQuestionBank(rawSubjects) {
  const bySubject = {};
  const byUid = new Map();
  const allQuestions = [];

  for (const [subjectKey, list] of Object.entries(rawSubjects || {})) {
    const normalized = (list || []).map((item) => {
      const subject = item.subject || subjectKey;
      const uid = `${subject}:${item.id}`;
      const record = {
        ...item,
        subject,
        uid,
        isLtr: subject === 'english' || subject === 'computer',
      };
      byUid.set(uid, record);
      allQuestions.push(record);
      return record;
    });
    bySubject[subjectKey] = normalized;
  }

  function getBySubject(subject = 'arabic') {
    if (subject === 'all') return allQuestions;
    return bySubject[subject] || [];
  }

  function getByUid(uid) {
    return byUid.get(uid) || null;
  }

  function resolveUids(uids) {
    const out = [];
    for (const uid of uids || []) {
      const q = byUid.get(uid);
      if (q) out.push(q);
    }
    return out;
  }

  function getStages(subject = 'arabic') {
    const pool = getBySubject(subject);
    const stageMap = new Map();
    for (const q of pool) {
      const st = Number(q.stage) || 1;
      if (!stageMap.has(st)) stageMap.set(st, []);
      stageMap.get(st).push(q);
    }
    return [...stageMap.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([stage, questions]) => ({
        stage,
        questions,
        count: questions.length,
        difficulties: {
          easy: questions.filter((x) => x.difficulty === 'سهل').length,
          medium: questions.filter((x) => x.difficulty === 'متوسط').length,
          hard: questions.filter((x) => x.difficulty === 'صعب').length,
        },
      }));
  }

  function getTopics(subject = 'arabic') {
    const pool = getBySubject(subject);
    const topicMap = new Map();
    for (const q of pool) {
      const name = q.category || 'عام';
      if (!topicMap.has(name)) {
        topicMap.set(name, { name, count: 0, subjects: new Set() });
      }
      const entry = topicMap.get(name);
      entry.count += 1;
      entry.subjects.add(q.subject);
    }
    return [...topicMap.values()].map((entry) => ({
      name: entry.name,
      count: entry.count,
      subjects: [...entry.subjects],
    }));
  }

  function search({ query = '', subject = 'all', difficulty = 'all', limit = 60 } = {}) {
    const clean = normalizeSearchText(query).trim();
    const pool = getBySubject(subject);

    const matched = pool.filter((q) => {
      if (difficulty !== 'all' && q.difficulty !== difficulty) return false;
      if (!clean) return true;
      return (
        normalizeSearchText(q.question).includes(clean) ||
        normalizeSearchText(q.answer).includes(clean) ||
        normalizeSearchText(q.category).includes(clean) ||
        normalizeSearchText(q.hint).includes(clean) ||
        normalizeSearchText(q.explanation).includes(clean) ||
        (Array.isArray(q.options) && q.options.some((opt) => normalizeSearchText(opt).includes(clean)))
      );
    });

    return {
      total: matched.length,
      items: matched.slice(0, limit),
      allItems: matched,
    };
  }

  return {
    getBySubject,
    getByUid,
    resolveUids,
    getStages,
    getTopics,
    search,
  };
}
