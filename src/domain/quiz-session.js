/**
 * Fisher-Yates shuffle returning a new array without mutating the input.
 */
export function shuffleArray(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Deep module managing an active quiz/exam session behind a clean interface.
 * Supports immediate feedback mode and deferred exam mode with flags & timer.
 */
export function createQuizSession({
  mode = 'stage',
  subject = 'arabic',
  stage = 1,
  topic = '',
  title = '',
  questions = [],
  randomOpts = true,
  instantFeedback = true,
  timerSeconds = null,
  initialState = null,
}) {
  const normalizedQuestions = questions.map((q) => {
    const uid = q.uid || `${q.subject || subject}:${q.id}`;
    const savedOrder = initialState?.optionOrders?.[uid];
    const displayOptions = savedOrder
      ? savedOrder
      : randomOpts
        ? shuffleArray(q.options)
        : [...q.options];

    return {
      ...q,
      uid,
      displayOptions,
    };
  });

  const state = {
    mode,
    subject,
    stage,
    topic,
    title,
    instantFeedback,
    questions: normalizedQuestions,
    currentIndex: Math.min(Math.max(0, initialState?.currentIndex || 0), Math.max(0, normalizedQuestions.length - 1)),
    answers: initialState?.answers ? { ...initialState.answers } : {},
    flagged: new Set(initialState?.flagged || []),
    hintsRevealed: new Set(initialState?.hintsRevealed || []),
    hintsUsedCount: initialState?.hintsUsedCount || 0,
    remainingSeconds:
      typeof initialState?.remainingSeconds === 'number'
        ? initialState.remainingSeconds
        : timerSeconds,
    finished: Boolean(initialState?.finished),
  };

  function getCurrentQuestion() {
    return state.questions[state.currentIndex] || null;
  }

  function isLocked(uid) {
    if (state.finished) return true;
    if (!state.instantFeedback) return false;
    return Boolean(state.answers[uid]);
  }

  function answer(selectedOption) {
    const q = getCurrentQuestion();
    if (!q) return null;
    if (isLocked(q.uid)) return state.answers[q.uid];

    const record = {
      selectedOption,
      isCorrect: selectedOption === q.answer,
      usedHint: state.hintsRevealed.has(q.uid),
    };
    state.answers[q.uid] = record;
    return record;
  }

  function markHintUsed() {
    const q = getCurrentQuestion();
    if (!q) return false;
    if (!state.hintsRevealed.has(q.uid)) {
      state.hintsRevealed.add(q.uid);
      state.hintsUsedCount += 1;
    }
    return true;
  }

  function toggleFlag(uid) {
    const targetUid = uid || getCurrentQuestion()?.uid;
    if (!targetUid) return false;
    if (state.flagged.has(targetUid)) {
      state.flagged.delete(targetUid);
      return false;
    }
    state.flagged.add(targetUid);
    return true;
  }

  function jumpTo(index) {
    if (index < 0 || index >= state.questions.length) return false;
    state.currentIndex = index;
    return true;
  }

  function next() {
    if (state.currentIndex < state.questions.length - 1) {
      state.currentIndex += 1;
      return true;
    }
    return false;
  }

  function prev() {
    if (state.currentIndex > 0) {
      state.currentIndex -= 1;
      return true;
    }
    return false;
  }

  function tick() {
    if (typeof state.remainingSeconds !== 'number') return null;
    if (state.remainingSeconds > 0) {
      state.remainingSeconds -= 1;
    }
    return state.remainingSeconds;
  }

  function finish() {
    state.finished = true;
    const total = state.questions.length || 1;
    const answeredEntries = Object.values(state.answers);
    const correctCount = answeredEntries.filter((a) => a.isCorrect).length;
    const wrongQuestions = state.questions.filter((q) => {
      const rec = state.answers[q.uid];
      return !rec || !rec.isCorrect;
    });
    const wrongCount = state.questions.length - correctCount;
    const score = Math.round((correctCount / total) * 100);
    const accuracy = Math.round((correctCount / (answeredEntries.length || 1)) * 100);

    let stars = 0;
    if (score >= 90) stars = 3;
    else if (score >= 75) stars = 2;
    else if (score >= 60) stars = 1;

    return {
      total: state.questions.length,
      answeredCount: answeredEntries.length,
      correctCount,
      wrongCount,
      score,
      accuracy,
      stars,
      hintsUsedCount: state.hintsUsedCount,
      wrongQuestions,
    };
  }

  function getLiveStats() {
    const answered = Object.values(state.answers);
    const correctCount = answered.filter((a) => a.isCorrect).length;
    const liveScore = answered.length === 0 ? 100 : Math.round((correctCount / answered.length) * 100);
    return {
      answeredCount: answered.length,
      correctCount,
      liveScore,
      total: state.questions.length,
    };
  }

  function serialize() {
    const optionOrders = {};
    for (const q of state.questions) {
      optionOrders[q.uid] = q.displayOptions;
    }
    return {
      mode: state.mode,
      subject: state.subject,
      stage: state.stage,
      topic: state.topic,
      title: state.title,
      instantFeedback: state.instantFeedback,
      questionUids: state.questions.map((q) => q.uid),
      optionOrders,
      currentIndex: state.currentIndex,
      answers: state.answers,
      flagged: [...state.flagged],
      hintsRevealed: [...state.hintsRevealed],
      hintsUsedCount: state.hintsUsedCount,
      remainingSeconds: state.remainingSeconds,
      finished: state.finished,
      savedAt: Date.now(),
    };
  }

  function getState() {
    return {
      ...state,
      flagged: [...state.flagged],
      hintsRevealed: [...state.hintsRevealed],
      currentQuestion: getCurrentQuestion(),
    };
  }

  return {
    getCurrentQuestion,
    isLocked,
    answer,
    markHintUsed,
    toggleFlag,
    jumpTo,
    next,
    prev,
    tick,
    finish,
    getLiveStats,
    serialize,
    getState,
  };
}
