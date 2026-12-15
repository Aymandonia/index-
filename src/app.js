import { ALL_SUBJECTS } from './data/questions.js';
import { createQuestionBank } from './domain/question-bank.js';
import { createQuizSession, shuffleArray } from './domain/quiz-session.js';
import { createAppStorage } from './domain/storage.js';
import { Icons } from './ui/icons.js';

const SUBJECT_META = {
  arabic: {
    name: 'اللغة العربية',
    avatar: 'ض',
    title: 'اللغة العربية: مراحل متدرجة',
    desc: 'مراحل تراكمية متدرجة الصعوبة مع شروحات علمية فورية لتثبيت القواعد.',
    badge: 'منهاج العربية المعتمد',
  },
  computer: {
    name: 'الحاسوب والـ IT',
    avatar: 'IT',
    title: 'الحاسوب وتكنولوجيا المعلومات',
    desc: 'بنك أسئلة شامل للأنظمة والشبكات والبرمجة وأساسيات الحاسوب.',
    badge: 'منهاج الحاسوب المعتمد',
  },
  english: {
    name: 'اللغة الإنجليزية',
    avatar: 'En',
    title: 'اللغة الإنجليزية: القواعد والمفردات',
    desc: 'تدريبات متدرجة في التراكيب اللغوية والمفردات والمواقف التواصلية.',
    badge: 'منهاج الإنجليزية المعتمد',
  },
  all: {
    name: 'الامتحان الشامل المدمج',
    avatar: 'ش',
    title: 'المنظومة الشاملة الموحدة',
    desc: 'اختبارات مدمجة تجمع اللغة العربية والحاسوب واللغة الإنجليزية في مسار واحد.',
    badge: 'المسار الشامل المدمج',
  },
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function highlightMatch(text, query) {
  const safe = escapeHtml(text);
  const clean = String(query || '').trim();
  if (clean.length < 2) return safe;
  const escapedQuery = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return safe.replace(new RegExp(`(${escapedQuery})`, 'gi'), '<mark>$1</mark>');
}

function formatSeconds(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const bank = createQuestionBank(ALL_SUBJECTS);
const storage = createAppStorage(window.localStorage);

let prefs = storage.load();
let session = null;
let timerInterval = null;
let snackbarTimer = null;
let confirmResolver = null;
let lastBackTimestamp = 0;
let ignoreNextPopstate = false;

// View filter state
let mistakesFilter = 'all';
let bookmarksFilter = 'all';
let gridFilter = 'all';
let searchState = { query: '', subject: 'all', difficulty: 'all', limit: 40 };

/* ==========================================================================
   AUDIO & HAPTIC FEEDBACK
   ========================================================================== */
const AudioController = {
  ctx: null,
  playTone(freq, type, duration, delay = 0) {
    if (!prefs.sound) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!this.ctx) this.ctx = new AudioCtx();
      if (this.ctx.state === 'suspended') this.ctx.resume();
      setTimeout(() => {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, this.ctx.currentTime);
        gain.gain.setValueAtTime(0.1, this.ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start();
        osc.stop(this.ctx.currentTime + duration);
      }, delay);
    } catch {
      // Ignore audio failures when blocked by autoplay policy
    }
  },
  correct() {
    this.playTone(523.25, 'sine', 0.22, 0);
    this.playTone(659.25, 'sine', 0.3, 85);
  },
  wrong() {
    this.playTone(220, 'triangle', 0.2, 0);
    this.playTone(175, 'triangle', 0.24, 85);
  },
  fanfare() {
    [440, 554.37, 659.25, 880].forEach((f, i) => this.playTone(f, 'sine', 0.28, i * 105));
  },
};

function haptic(type) {
  if (!navigator.vibrate) return;
  if (type === 'correct') navigator.vibrate(25);
  else if (type === 'wrong') navigator.vibrate([45, 35, 45]);
}

/* ==========================================================================
   UI FEEDBACK: SNACKBAR, CONFIRM SHEET, MODALS, CONFETTI
   ========================================================================== */
function showSnackbar(message, actionLabel = null, onAction = null) {
  const bar = document.getElementById('app-snackbar');
  const textEl = document.getElementById('snackbar-text');
  const actionBtn = document.getElementById('snackbar-action-btn');

  textEl.textContent = message;
  if (actionLabel && typeof onAction === 'function') {
    actionBtn.textContent = actionLabel;
    actionBtn.hidden = false;
    actionBtn.onclick = () => {
      bar.classList.remove('active');
      clearTimeout(snackbarTimer);
      onAction();
    };
  } else {
    actionBtn.hidden = true;
    actionBtn.onclick = null;
  }

  bar.classList.add('active');
  clearTimeout(snackbarTimer);
  snackbarTimer = setTimeout(() => bar.classList.remove('active'), actionLabel ? 4200 : 2600);
}

function showConfirm({ title, message, okLabel = 'تأكيد', danger = false }) {
  return new Promise((resolve) => {
    confirmResolver = resolve;
    document.getElementById('confirm-title').textContent = title;
    document.getElementById('confirm-desc').textContent = message;
    const okBtn = document.getElementById('confirm-ok-btn');
    okBtn.textContent = okLabel;
    okBtn.className = danger ? 'm3-btn m3-btn-danger' : 'm3-btn m3-btn-filled';
    openModal('confirm-modal');
  });
}

function resolveConfirm(accepted) {
  closeModal('confirm-modal');
  if (confirmResolver) {
    const fn = confirmResolver;
    confirmResolver = null;
    fn(accepted);
  }
}

function openModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.add('active');
  document.getElementById('mobile-exam-fab').hidden = true;
  try {
    history.pushState({ modal: id, parentView: getActiveViewName() }, '', `#modal-${id}`);
  } catch {
    // Ignore restricted history environments
  }
}

function closeModal(id, syncHistory = true) {
  const el = document.getElementById(id);
  if (el) el.classList.remove('active');
  updateFabVisibility();
  if (syncHistory && window.location.hash === `#modal-${id}`) {
    try {
      ignoreNextPopstate = true;
      history.back();
      setTimeout(() => {
        ignoreNextPopstate = false;
      }, 200);
    } catch {
      ignoreNextPopstate = false;
    }
  }
}

function launchConfetti() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const canvas = document.getElementById('confetti-layer');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  const colors = ['#006B48', '#80D8AE', '#1B5EBD', '#6750A4', '#FFB870'];
  const pieces = Array.from({ length: 80 }, () => ({
    x: Math.random() * canvas.width,
    y: Math.random() * canvas.height - canvas.height,
    size: Math.random() * 7 + 4,
    speedY: Math.random() * 3 + 2.4,
    speedX: Math.random() * 2 - 1,
    color: colors[Math.floor(Math.random() * colors.length)],
  }));

  const start = Date.now();
  const frame = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const p of pieces) {
      p.y += p.speedY;
      p.x += p.speedX;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.size, p.size);
    }
    if (Date.now() - start < 2800) {
      requestAnimationFrame(frame);
    } else {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
  };
  frame();
}

/* ==========================================================================
   THEME, SUBJECT & BADGE SYNC
   ========================================================================== */
function applyTheme() {
  document.documentElement.setAttribute('data-theme', prefs.theme);
  const meta = document.getElementById('meta-theme-color');
  if (meta) {
    meta.setAttribute('content', prefs.theme === 'dark' ? '#111413' : '#F7F9F8');
  }
  const btn = document.getElementById('theme-btn');
  if (btn) btn.innerHTML = prefs.theme === 'dark' ? Icons.sun : Icons.moon;
}

function applySoundIcon() {
  const btn = document.getElementById('sound-btn');
  if (btn) btn.innerHTML = prefs.sound ? Icons.soundOn : Icons.soundOff;
}

function applyFontScale() {
  document.documentElement.style.setProperty('--font-scale', String(prefs.fontScale));
}

function applySubjectTheme() {
  const sub = prefs.subject;
  document.body.setAttribute('data-subject', sub);

  document.querySelectorAll('.m3-segment-btn').forEach((btn) => {
    const active = btn.dataset.subject === sub;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  const meta = SUBJECT_META[sub] || SUBJECT_META.arabic;
  document.getElementById('brand-avatar').textContent = meta.avatar;
  document.getElementById('hero-pill-badge').textContent = meta.badge;
  document.getElementById('hero-banner-title').textContent = meta.title;
  document.getElementById('hero-banner-desc').textContent = meta.desc;
}

function updateNavBadges() {
  prefs = storage.load();
  const mCount = prefs.mistakes.length;
  const bCount = prefs.bookmarks.length;

  document.querySelectorAll('[data-badge="mistakes"]').forEach((el) => {
    el.textContent = mCount > 99 ? '99+' : String(mCount);
    el.hidden = mCount === 0;
  });

  document.querySelectorAll('[data-badge="bookmarks"]').forEach((el) => {
    el.textContent = bCount > 99 ? '99+' : String(bCount);
    el.hidden = bCount === 0;
  });
}

function updateFabVisibility() {
  const fab = document.getElementById('mobile-exam-fab');
  if (!fab) return;
  const view = getActiveViewName();
  const hasModal = Boolean(document.querySelector('.m3-sheet-backdrop.active'));
  fab.hidden = hasModal || view === 'quiz' || view === 'search';
}

/* ==========================================================================
   NAVIGATION & ROUTING
   ========================================================================== */
function getActiveViewName() {
  const active = document.querySelector('.view-stage.active');
  return active ? active.id.replace('view-', '') : 'stages';
}

function showView(viewName, pushHistory = true) {
  const target = document.getElementById(`view-${viewName}`);
  const resolved = target ? viewName : 'stages';

  document.querySelectorAll('.view-stage').forEach((v) => v.classList.remove('active'));
  document.getElementById(`view-${resolved}`).classList.add('active');

  document.body.classList.toggle('is-quiz-mode', resolved === 'quiz');

  document.querySelectorAll('[data-nav]').forEach((item) => {
    item.classList.toggle('active', item.dataset.nav === resolved);
  });

  if (resolved === 'stages') {
    renderStagesList();
    renderResumeBanner();
  } else if (resolved === 'topics') {
    renderTopicsList();
  } else if (resolved === 'mistakes') {
    renderSavedList('mistakes');
  } else if (resolved === 'bookmarks') {
    renderSavedList('bookmarks');
  } else if (resolved === 'search') {
    renderSearchView();
    setTimeout(() => document.getElementById('search-input')?.focus(), 80);
  }

  updateFabVisibility();

  if (pushHistory) {
    const currentHash = window.location.hash.replace('#', '');
    if (currentHash !== resolved) {
      try {
        history.pushState({ view: resolved }, '', `#${resolved}`);
      } catch {
        // Ignore
      }
    }
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ==========================================================================
   STAGES & TOPICS RENDERING
   ========================================================================== */
function renderStarsHtml(count) {
  let out = '';
  for (let i = 1; i <= 3; i += 1) {
    out += i <= count
      ? Icons.starFilled
      : `<span class="star-empty">${Icons.starOutline}</span>`;
  }
  return out;
}

function renderResumeBanner() {
  prefs = storage.load();
  const card = document.getElementById('resume-session-card');
  const saved = prefs.activeSession;
  if (!saved || saved.finished || !Array.isArray(saved.questionUids) || saved.questionUids.length === 0) {
    card.hidden = true;
    return;
  }
  const pos = (saved.currentIndex || 0) + 1;
  const total = saved.questionUids.length;
  document.getElementById('resume-session-meta').textContent =
    `${saved.title || 'جلسة سابقة'} — السؤال ${pos} من ${total}`;
  card.hidden = false;
}

function renderStagesList() {
  prefs = storage.load();
  const stages = bank.getStages(prefs.subject);
  const totalQuestions = bank.getBySubject(prefs.subject).length;

  let completedCount = 0;
  let html = '';

  for (const st of stages) {
    const scoreKey = `${prefs.subject}_stage_${st.stage}`;
    const scoreData = prefs.stageScores[scoreKey] || { score: 0, stars: 0, completed: false };
    if (scoreData.completed) completedCount += 1;

    html += `
      <button class="m3-stage-card" data-start-stage="${st.stage}">
        <div class="m3-stage-head">
          <span class="m3-stage-chip">المرحلة ${st.stage}</span>
          <span class="m3-stars-row" aria-label="${scoreData.stars || 0} من 3 نجوم">${renderStarsHtml(scoreData.stars || 0)}</span>
        </div>
        <div>
          <div class="m3-card-title">المرحلة ${st.stage} (${st.count} سؤالاً)</div>
          <div class="m3-card-sub">سهل: ${st.difficulties.easy} · متوسط: ${st.difficulties.medium} · صعب: ${st.difficulties.hard}</div>
        </div>
        <div class="m3-stage-footer">
          <span class="m3-tag ${scoreData.completed ? 'easy' : ''}">
            ${scoreData.completed ? `أعلى نتيجة: ${scoreData.score}%` : 'جاهزة للتدريب'}
          </span>
          <span style="font-size:0.82rem;font-weight:700;color:var(--md-sys-color-primary);">ابدأ الآن</span>
        </div>
        <div class="m3-linear-track" aria-hidden="true">
          <div class="m3-linear-fill" style="width:${scoreData.score || 0}%;"></div>
        </div>
      </button>
    `;
  }

  document.getElementById('stages-container').innerHTML = html;
  document.getElementById('hero-stat-questions').textContent = String(totalQuestions);
  const masteryPct = stages.length ? Math.round((completedCount / stages.length) * 100) : 0;
  document.getElementById('hero-stat-mastery').textContent = `${masteryPct}%`;
  document.getElementById('hero-streak-badge').innerHTML =
    `${Icons.flame} <span>سلسلة ${prefs.streak?.count || 0} يوم</span>`;
}

function renderTopicsList() {
  const topics = bank.getTopics(prefs.subject);
  let html = '';
  for (const t of topics) {
    html += `
      <button class="m3-stage-card" data-start-topic="${escapeHtml(t.name)}">
        <div class="m3-stage-head">
          <span class="m3-stage-chip">${t.count} سؤالاً</span>
        </div>
        <div>
          <div class="m3-card-title">${escapeHtml(t.name)}</div>
          <div class="m3-card-sub">تدريب تخصصي مركّز على كافة أسئلة هذا المحور</div>
        </div>
        <div class="m3-stage-footer">
          <span style="font-size:0.84rem;font-weight:700;color:var(--md-sys-color-primary);">بدء التدريب</span>
        </div>
      </button>
    `;
  }
  document.getElementById('topics-container').innerHTML = html;
}

/* ==========================================================================
   QUIZ SESSION ENGINE & RENDERING
   ========================================================================== */
function stopTimer() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
}

function startTimerLoop() {
  stopTimer();
  const chip = document.getElementById('quiz-timer-chip');
  if (!session || typeof session.getState().remainingSeconds !== 'number') {
    chip.hidden = true;
    return;
  }

  const updateChip = () => {
    const rem = session.getState().remainingSeconds;
    chip.hidden = false;
    chip.textContent = formatSeconds(rem);
    chip.classList.toggle('urgent', rem <= 120);
  };
  updateChip();

  timerInterval = setInterval(() => {
    if (!session || session.getState().finished) {
      stopTimer();
      return;
    }
    const rem = session.tick();
    updateChip();
    storage.saveActiveSession(session.serialize());
    if (rem === 0) {
      stopTimer();
      showSnackbar('انتهى وقت الامتحان، تم احتساب النتيجة');
      completeSession();
    }
  }, 1000);
}

function launchSession({ mode, title, questions, stage = 1, topic = '', instantFeedback = prefs.instantFeedback, timerSeconds = null, initialState = null }) {
  if (!questions || questions.length === 0) {
    showSnackbar('لا توجد أسئلة متاحة لهذه الجلسة');
    return;
  }
  prefs = storage.load();
  session = createQuizSession({
    mode,
    subject: prefs.subject,
    stage,
    topic,
    title,
    questions,
    randomOpts: prefs.randomOpts,
    instantFeedback,
    timerSeconds,
    initialState,
  });

  document.getElementById('quiz-header-title').textContent = title;
  storage.saveActiveSession(session.serialize());
  showView('quiz');
  renderCurrentQuestion();
  startTimerLoop();
}

function startStage(stageNum) {
  const stageObj = bank.getStages(prefs.subject).find((s) => s.stage === stageNum);
  if (!stageObj) {
    showView('stages');
    return;
  }
  const pool = prefs.randomQ ? shuffleArray(stageObj.questions) : [...stageObj.questions];
  launchSession({
    mode: 'stage',
    stage: stageNum,
    title: `المرحلة ${stageNum}`,
    questions: pool,
  });
}

function startTopic(topicName) {
  let pool = bank.getBySubject(prefs.subject).filter((q) => q.category === topicName);
  if (prefs.randomQ) pool = shuffleArray(pool);
  launchSession({
    mode: 'topic',
    topic: topicName,
    title: topicName,
    questions: pool,
  });
}

function startExamSimulation() {
  const pool = shuffleArray(bank.getBySubject(prefs.subject)).slice(0, 50);
  const timerSeconds = prefs.examTimer ? 30 * 60 : null;
  launchSession({
    mode: 'exam',
    title: 'محاكي الامتحان الوطني',
    questions: pool,
    instantFeedback: prefs.instantFeedback,
    timerSeconds,
  });
}

function startMistakesQuiz() {
  prefs = storage.load();
  let pool = bank.resolveUids(prefs.mistakes);
  if (pool.length === 0) {
    showSnackbar('سجل الأخطاء فارغ حالياً');
    return;
  }
  if (prefs.randomQ) pool = shuffleArray(pool);
  launchSession({ mode: 'mistakes', title: 'مراجعة دفتر الأخطاء', questions: pool });
}

function startBookmarksQuiz() {
  prefs = storage.load();
  let pool = bank.resolveUids(prefs.bookmarks);
  if (pool.length === 0) {
    showSnackbar('لا توجد أسئلة محفوظة في المفضلة');
    return;
  }
  if (prefs.randomQ) pool = shuffleArray(pool);
  launchSession({ mode: 'bookmarks', title: 'اختبار المفضلة', questions: pool });
}

function resumeSavedSession() {
  prefs = storage.load();
  const saved = prefs.activeSession;
  if (!saved) return;
  const questions = bank.resolveUids(saved.questionUids);
  if (questions.length === 0) {
    storage.clearActiveSession();
    renderResumeBanner();
    return;
  }
  launchSession({
    mode: saved.mode,
    stage: saved.stage,
    topic: saved.topic,
    title: saved.title,
    questions,
    instantFeedback: saved.instantFeedback,
    initialState: saved,
  });
}

function renderCurrentQuestion() {
  if (!session) return;
  const st = session.getState();
  const q = st.currentQuestion;
  if (!q) return;

  prefs = storage.load();
  const total = st.questions.length;
  const answeredCount = Object.keys(st.answers).length;
  const progressPct = Math.round(((st.currentIndex + 1) / total) * 100);

  document.getElementById('quiz-progress-fill').style.width = `${progressPct}%`;
  document.getElementById('quiz-progress-bar').setAttribute('aria-valuenow', String(progressPct));

  const live = session.getLiveStats();
  const scoreChip = document.getElementById('quiz-live-score');
  scoreChip.textContent = st.instantFeedback || st.finished
    ? `${live.liveScore} / 100`
    : `${answeredCount} / ${total}`;

  // Toolbar bookmark & flag states
  const bmBtn = document.getElementById('bookmark-current-btn');
  const isBookmarked = prefs.bookmarks.includes(q.uid);
  bmBtn.innerHTML = isBookmarked ? Icons.bookmarkFilled : Icons.bookmarkOutline;
  bmBtn.classList.toggle('tonal', isBookmarked);

  const flagBtn = document.getElementById('flag-current-btn');
  const isFlagged = st.flagged.includes(q.uid);
  flagBtn.innerHTML = isFlagged ? Icons.flagFilled : Icons.flagOutline;
  flagBtn.classList.toggle('tonal', isFlagged);

  // Card direction (LTR for English/Computer questions, keeping header RTL)
  const card = document.getElementById('main-question-card');
  card.classList.toggle('en-layout', Boolean(q.isLtr));

  document.getElementById('q-index-badge').textContent = `${st.currentIndex + 1} / ${total}`;
  document.getElementById('q-category').textContent = q.category;

  const diffEl = document.getElementById('q-difficulty');
  diffEl.textContent = q.difficulty;
  diffEl.className = `m3-tag ${q.difficulty === 'سهل' ? 'easy' : q.difficulty === 'صعب' ? 'hard' : 'medium'}`;

  const extraBadges = document.getElementById('q-extra-badges');
  extraBadges.innerHTML = q.is_corrected
    ? `<span class="m3-tag easy">سؤال موثق</span>`
    : '';

  document.getElementById('q-text').textContent = q.question;

  const letters = q.isLtr ? ['A', 'B', 'C', 'D'] : ['أ', 'ب', 'ج', 'د'];
  const existing = st.answers[q.uid];
  const revealOutcome = Boolean(existing && (st.instantFeedback || st.finished));
  const locked = session.isLocked(q.uid);

  let optsHtml = '';
  q.displayOptions.forEach((opt, idx) => {
    let cls = 'm3-option-btn';
    let statusIcon = '';

    if (locked) cls += ' disabled';

    if (revealOutcome) {
      if (opt === q.answer) {
        cls += ' correct';
        statusIcon = Icons.checkCircle;
      } else if (existing && opt === existing.selectedOption) {
        cls += ' wrong';
        statusIcon = Icons.crossCircle;
      }
    } else if (existing && opt === existing.selectedOption) {
      cls += ' selected';
    }

    optsHtml += `
      <button class="${cls}" role="radio" aria-checked="${existing?.selectedOption === opt ? 'true' : 'false'}" data-opt-index="${idx}">
        <span class="m3-option-letter">${letters[idx] || '•'}</span>
        <span class="m3-option-text">${escapeHtml(opt)}</span>
        <span class="m3-option-status-icon">${statusIcon}</span>
      </button>
    `;
  });

  const optsContainer = document.getElementById('q-options');
  optsContainer.innerHTML = optsHtml;
  optsContainer.querySelectorAll('.m3-option-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.optIndex);
      handleOptionSelect(q.displayOptions[idx]);
    });
  });

  // Hint & Explanation callouts
  const hintCard = document.getElementById('q-hint-card');
  const hintVisible = st.hintsRevealed.includes(q.uid);
  hintCard.hidden = !hintVisible;
  if (hintVisible) {
    document.getElementById('q-hint-icon').innerHTML = Icons.bulb;
    document.getElementById('q-hint-text').textContent = q.hint;
  }

  const expCard = document.getElementById('q-explanation-card');
  const showExplanation = Boolean(revealOutcome && q.explanation);
  expCard.hidden = !showExplanation;
  if (showExplanation) {
    document.getElementById('q-explanation-icon').innerHTML = Icons.bookOpen;
    document.getElementById('q-explanation-text').textContent = q.explanation;
  }

  document.getElementById('prev-btn').disabled = st.currentIndex === 0;
  const nextBtn = document.getElementById('next-btn');
  if (st.currentIndex === total - 1) {
    nextBtn.textContent = st.finished ? 'عرض النتيجة' : 'إنهاء وعرض النتيجة';
  } else {
    nextBtn.textContent = 'السؤال التالي';
  }
}

function handleOptionSelect(selectedOpt) {
  if (!session) return;
  const st = session.getState();
  const q = st.currentQuestion;
  if (!q || session.isLocked(q.uid)) return;

  const rec = session.answer(selectedOpt);
  if (!rec) return;

  storage.recordStudyActivity();
  storage.saveActiveSession(session.serialize());

  if (st.instantFeedback) {
    if (rec.isCorrect) {
      AudioController.correct();
      haptic('correct');
      storage.removeMistake(q.uid);
    } else {
      AudioController.wrong();
      haptic('wrong');
      storage.addMistake(q.uid);
    }
    updateNavBadges();
  }

  renderCurrentQuestion();
}

function completeSession() {
  if (!session) return;
  stopTimer();
  const st = session.getState();
  const result = session.finish();

  // Record mistakes/mastery for deferred exam mode too
  for (const q of st.questions) {
    const rec = st.answers[q.uid];
    if (!rec) continue;
    if (rec.isCorrect) storage.removeMistake(q.uid);
    else storage.addMistake(q.uid);
  }

  if (st.mode === 'stage') {
    const scoreKey = `${st.subject}_stage_${st.stage}`;
    const prev = prefs.stageScores[scoreKey]?.score || 0;
    const prevStars = prefs.stageScores[scoreKey]?.stars || 0;
    if (result.score >= prev) {
      storage.saveStageScore(scoreKey, {
        score: result.score,
        stars: Math.max(result.stars, prevStars),
        completed: true,
      });
    }
  }

  storage.clearActiveSession();
  updateNavBadges();
  renderStagesList();

  document.getElementById('res-score').textContent = `${result.score}%`;
  document.getElementById('res-correct').textContent = String(result.correctCount);
  document.getElementById('res-wrong').textContent = String(result.wrongCount);
  document.getElementById('res-accuracy').textContent = `${result.accuracy}%`;
  document.getElementById('res-hints').textContent = String(result.hintsUsedCount);
  document.getElementById('res-stars').innerHTML = renderStarsHtml(result.stars);

  let ratingText = 'تحتاج إلى مزيد من التدريب';
  if (result.score >= 90) ratingText = 'أداء استثنائي ومتمكن';
  else if (result.score >= 75) ratingText = 'مستوى جيد جداً';
  else if (result.score >= 60) ratingText = 'أداء جيد، واصل التقدم';
  document.getElementById('res-rating').textContent = ratingText;

  const hasNextStage = st.mode === 'stage' && bank.getStages(st.subject).some((s) => s.stage === st.stage + 1);
  const nextStageBtn = document.getElementById('res-next-btn');
  nextStageBtn.textContent = hasNextStage ? `الانتقال للمرحلة ${st.stage + 1}` : 'العودة إلى قائمة المراحل';

  document.getElementById('res-review-mistakes-btn').hidden = result.wrongCount === 0;

  if (result.score >= 80) {
    AudioController.fanfare();
    launchConfetti();
  }

  openModal('results-modal');
}

/* ==========================================================================
   QUESTION GRID SHEET
   ========================================================================== */
function renderGridModal() {
  if (!session) return;
  const st = session.getState();
  const chipsEl = document.getElementById('grid-filter-chips');
  const filters = [
    { id: 'all', label: 'الكل' },
    { id: 'unanswered', label: 'غير مجاب' },
    { id: 'flagged', label: 'معلّم' },
  ];
  if (st.instantFeedback || st.finished) {
    filters.push({ id: 'wrong', label: 'خاطئ' });
  }

  chipsEl.innerHTML = filters
    .map(
      (f) => `<button class="m3-chip ${gridFilter === f.id ? 'selected' : ''}" data-grid-filter="${f.id}">${f.label}</button>`,
    )
    .join('');

  chipsEl.querySelectorAll('[data-grid-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      gridFilter = btn.dataset.gridFilter;
      renderGridModal();
    });
  });

  const gridEl = document.getElementById('modal-grid-container');
  let html = '';
  st.questions.forEach((q, idx) => {
    const ans = st.answers[q.uid];
    const isFlagged = st.flagged.includes(q.uid);
    if (gridFilter === 'unanswered' && ans) return;
    if (gridFilter === 'flagged' && !isFlagged) return;
    if (gridFilter === 'wrong' && (!ans || ans.isCorrect)) return;

    let cls = 'm3-q-grid-btn tabular-nums';
    if (idx === st.currentIndex) cls += ' current';
    if (isFlagged) cls += ' flagged';
    if (ans) {
      if (st.instantFeedback || st.finished) {
        cls += ans.isCorrect ? ' answered-correct' : ' answered-wrong';
      } else {
        cls += ' answered-pending';
      }
    }
    html += `<button class="${cls}" data-jump-idx="${idx}">${idx + 1}</button>`;
  });

  gridEl.innerHTML = html || `<p style="grid-column:1/-1;text-align:center;color:var(--md-sys-color-on-surface-variant);">لا توجد أسئلة مطابقة لهذا التصنيف</p>`;
  gridEl.querySelectorAll('[data-jump-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      session.jumpTo(Number(btn.dataset.jumpIdx));
      closeModal('grid-modal');
      renderCurrentQuestion();
    });
  });
}

/* ==========================================================================
   MISTAKES & BOOKMARKS VIEWS (With Subject Filter & Undo Snackbar)
   ========================================================================== */
function renderSavedList(type) {
  prefs = storage.load();
  const isMistakes = type === 'mistakes';
  const uids = isMistakes ? prefs.mistakes : prefs.bookmarks;
  const activeFilter = isMistakes ? mistakesFilter : bookmarksFilter;
  const chipsContainer = document.getElementById(isMistakes ? 'mistakes-filter-chips' : 'bookmarks-filter-chips');
  const listContainer = document.getElementById(isMistakes ? 'mistakes-list' : 'bookmarks-list');

  const filterOptions = [
    { id: 'all', label: 'الكل' },
    { id: 'arabic', label: 'العربية' },
    { id: 'computer', label: 'الحاسوب' },
    { id: 'english', label: 'الإنكليزية' },
  ];

  chipsContainer.innerHTML = filterOptions
    .map(
      (f) => `<button class="m3-chip ${activeFilter === f.id ? 'selected' : ''}" data-saved-filter="${f.id}">${f.label}</button>`,
    )
    .join('');

  chipsContainer.querySelectorAll('[data-saved-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (isMistakes) mistakesFilter = btn.dataset.savedFilter;
      else bookmarksFilter = btn.dataset.savedFilter;
      renderSavedList(type);
    });
  });

  const allItems = bank.resolveUids(uids);
  const items = activeFilter === 'all' ? allItems : allItems.filter((q) => q.subject === activeFilter);

  if (allItems.length === 0) {
    listContainer.innerHTML = `
      <div class="m3-empty-state" style="grid-column:1/-1;">
        <div class="m3-empty-icon">${isMistakes ? Icons.checkCircle : Icons.bookmarkOutline}</div>
        <h3 class="m3-card-title">${isMistakes ? 'سجل الأخطاء نظيف تماماً' : 'لا توجد أسئلة مفضلة بعد'}</h3>
        <p class="m3-card-sub">${isMistakes ? 'أي سؤال تخطئ فيه أثناء التدريب سيُحفظ هنا تلقائياً لمراجعته.' : 'اضغط على أيقونة الحفظ أثناء الاختبار لإضافة الأسئلة المهمة هنا.'}</p>
        <button class="m3-btn m3-btn-tonal" data-nav-jump="stages">الانتقال إلى المراحل</button>
      </div>
    `;
    listContainer.querySelector('[data-nav-jump]')?.addEventListener('click', () => showView('stages'));
    return;
  }

  if (items.length === 0) {
    listContainer.innerHTML = `
      <div class="m3-empty-state" style="grid-column:1/-1;">
        <h3 class="m3-card-title">لا توجد عناصر في هذه المادة</h3>
        <button class="m3-btn m3-btn-tonal" data-reset-filter="true">عرض جميع المواد</button>
      </div>
    `;
    listContainer.querySelector('[data-reset-filter]')?.addEventListener('click', () => {
      if (isMistakes) mistakesFilter = 'all';
      else bookmarksFilter = 'all';
      renderSavedList(type);
    });
    return;
  }

  listContainer.innerHTML = items
    .map(
      (q) => `
      <article class="m3-item-card" ${q.isLtr ? 'dir="ltr" style="text-align:left;"' : ''}>
        <div class="m3-stage-head" dir="rtl">
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <span class="m3-stage-chip">${escapeHtml(q.subject_name || q.subject)}</span>
            <span class="m3-tag">سؤال #${q.id}</span>
          </div>
          <button class="m3-icon-btn" data-remove-uid="${escapeHtml(q.uid)}" title="إزالة" aria-label="إزالة السؤال">${Icons.trash}</button>
        </div>
        <div style="font-weight:700;font-size:0.98rem;">${escapeHtml(q.question)}</div>
        <div style="color:var(--md-sys-color-success);font-weight:700;font-size:0.9rem;">الإجابة: ${escapeHtml(q.answer)}</div>
        ${q.explanation ? `<div style="font-size:0.84rem;color:var(--md-sys-color-on-surface-variant);">${escapeHtml(q.explanation)}</div>` : ''}
      </article>
    `,
    )
    .join('');

  listContainer.querySelectorAll('[data-remove-uid]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const uid = btn.dataset.removeUid;
      if (isMistakes) {
        storage.removeMistake(uid);
        updateNavBadges();
        renderSavedList('mistakes');
        showSnackbar('تمت إزالة السؤال من دفتر الأخطاء', 'تراجع', () => {
          storage.addMistake(uid);
          updateNavBadges();
          renderSavedList('mistakes');
        });
      } else {
        storage.toggleBookmark(uid);
        updateNavBadges();
        renderSavedList('bookmarks');
        showSnackbar('تمت إزالة السؤال من المفضلة', 'تراجع', () => {
          storage.toggleBookmark(uid);
          updateNavBadges();
          renderSavedList('bookmarks');
        });
      }
    });
  });
}

/* ==========================================================================
   SEARCH VIEW
   ========================================================================== */
function renderSearchView() {
  const input = document.getElementById('search-input');
  const clearBtn = document.getElementById('search-clear-btn');
  clearBtn.hidden = !searchState.query;
  if (input && input.value !== searchState.query) {
    input.value = searchState.query;
  }

  const subjectChips = [
    { id: 'all', label: 'جميع المواد' },
    { id: 'arabic', label: 'العربية' },
    { id: 'computer', label: 'الحاسوب' },
    { id: 'english', label: 'الإنكليزية' },
  ];
  const subRow = document.getElementById('search-subject-chips');
  subRow.innerHTML = subjectChips
    .map((c) => `<button class="m3-chip ${searchState.subject === c.id ? 'selected' : ''}" data-s-sub="${c.id}">${c.label}</button>`)
    .join('');
  subRow.querySelectorAll('[data-s-sub]').forEach((btn) => {
    btn.addEventListener('click', () => {
      searchState.subject = btn.dataset.sSub;
      searchState.limit = 40;
      renderSearchView();
    });
  });

  const diffChips = [
    { id: 'all', label: 'كل المستويات' },
    { id: 'سهل', label: 'سهل' },
    { id: 'متوسط', label: 'متوسط' },
    { id: 'صعب', label: 'صعب' },
  ];
  const diffRow = document.getElementById('search-diff-chips');
  diffRow.innerHTML = diffChips
    .map((c) => `<button class="m3-chip ${searchState.difficulty === c.id ? 'selected' : ''}" data-s-diff="${c.id}">${c.label}</button>`)
    .join('');
  diffRow.querySelectorAll('[data-s-diff]').forEach((btn) => {
    btn.addEventListener('click', () => {
      searchState.difficulty = btn.dataset.sDiff;
      searchState.limit = 40;
      renderSearchView();
    });
  });

  const container = document.getElementById('search-results-container');
  const summaryEl = document.getElementById('search-summary-text');
  const practiceBtn = document.getElementById('practice-search-btn');
  const loadMoreBtn = document.getElementById('search-load-more-btn');

  if (searchState.query.trim().length < 2 && searchState.difficulty === 'all' && searchState.subject === 'all') {
    summaryEl.textContent = '';
    practiceBtn.hidden = true;
    loadMoreBtn.hidden = true;
    container.innerHTML = `
      <div class="m3-empty-state" style="grid-column:1/-1;">
        <h3 class="m3-card-title">ابحث في أكثر من 1,042 سؤالاً</h3>
        <p class="m3-card-sub">اكتب كلمة مفتاحية (حرفين فأكثر) أو اختر تصفية حسب المادة والمستوى.</p>
      </div>
    `;
    return;
  }

  const res = bank.search(searchState);
  summaryEl.textContent = `تم العثور على ${res.total} نتيجة`;
  practiceBtn.hidden = res.total === 0;
  practiceBtn.onclick = () => {
    const pool = prefs.randomQ ? shuffleArray(res.allItems.slice(0, 50)) : res.allItems.slice(0, 50);
    launchSession({ mode: 'search', title: `تدريب نتائج البحث (${pool.length})`, questions: pool });
  };

  loadMoreBtn.hidden = res.items.length >= res.total;
  loadMoreBtn.onclick = () => {
    searchState.limit += 40;
    renderSearchView();
  };

  if (res.total === 0) {
    container.innerHTML = `
      <div class="m3-empty-state" style="grid-column:1/-1;">
        <h3 class="m3-card-title">لا توجد نتائج مطابقة</h3>
        <p class="m3-card-sub">جرّب كلمات أبسط أو قم بتغيير مرشحات المادة والصعوبة.</p>
        <button class="m3-btn m3-btn-tonal" id="reset-search-filters">إعادة ضبط البحث</button>
      </div>
    `;
    document.getElementById('reset-search-filters')?.addEventListener('click', () => {
      searchState = { query: '', subject: 'all', difficulty: 'all', limit: 40 };
      renderSearchView();
    });
    return;
  }

  container.innerHTML = res.items
    .map(
      (q) => `
      <article class="m3-item-card" ${q.isLtr ? 'dir="ltr" style="text-align:left;"' : ''}>
        <div class="m3-stage-head" dir="rtl">
          <span class="m3-stage-chip">${escapeHtml(q.subject_name || q.category)}</span>
          <span class="m3-tag">#${q.id} · ${escapeHtml(q.difficulty)}</span>
        </div>
        <div style="font-weight:700;font-size:0.96rem;">${highlightMatch(q.question, searchState.query)}</div>
        <div style="color:var(--md-sys-color-success);font-weight:700;font-size:0.88rem;">الإجابة: ${highlightMatch(q.answer, searchState.query)}</div>
        ${q.explanation ? `<div style="font-size:0.82rem;color:var(--md-sys-color-on-surface-variant);">${highlightMatch(q.explanation, searchState.query)}</div>` : ''}
      </article>
    `,
    )
    .join('');
}

/* ==========================================================================
   EVENT WIRING & INITIALIZATION
   ========================================================================== */
function wireEvents() {
  // Top bar scroll elevation
  window.addEventListener('scroll', () => {
    document.getElementById('top-app-bar')?.classList.toggle('scrolled', window.scrollY > 8);
  }, { passive: true });

  // Theme, sound, font, settings
  document.getElementById('theme-btn').addEventListener('click', () => {
    prefs.theme = prefs.theme === 'dark' ? 'light' : 'dark';
    storage.setSetting('theme', prefs.theme);
    applyTheme();
  });

  document.getElementById('sound-btn').addEventListener('click', () => {
    prefs.sound = !prefs.sound;
    storage.setSetting('sound', prefs.sound);
    document.getElementById('setting-sound').checked = prefs.sound;
    applySoundIcon();
    showSnackbar(prefs.sound ? 'تم تفعيل المؤثرات الصوتية' : 'تم كتم الصوت');
  });

  document.getElementById('font-btn').addEventListener('click', () => {
    prefs.fontScale = prefs.fontScale === 1.0 ? 1.12 : prefs.fontScale === 1.12 ? 1.24 : 1.0;
    storage.setSetting('fontScale', prefs.fontScale);
    applyFontScale();
    const label = prefs.fontScale === 1.0 ? 'عادي' : prefs.fontScale === 1.12 ? 'كبير' : 'كبير جداً';
    showSnackbar(`حجم الخط: ${label}`);
  });

  document.getElementById('settings-btn').addEventListener('click', () => openModal('settings-modal'));

  // Subject switcher
  document.querySelectorAll('.m3-segment-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sub = btn.dataset.subject;
      prefs.subject = sub;
      storage.setSetting('subject', sub);
      applySubjectTheme();
      const active = getActiveViewName();
      if (active === 'topics') renderTopicsList();
      else renderStagesList();
      showSnackbar(`تم التبديل إلى: ${SUBJECT_META[sub].name}`);
    });
  });

  // Navigation items (Bottom bar & Rail)
  document.querySelectorAll('[data-nav]').forEach((el) => {
    el.addEventListener('click', () => showView(el.dataset.nav));
  });

  // Exam quick start buttons
  document.querySelectorAll('[data-action="start-exam"]').forEach((el) => {
    el.addEventListener('click', startExamSimulation);
  });

  // Stages & Topics delegation
  document.getElementById('stages-container').addEventListener('click', (e) => {
    const card = e.target.closest('[data-start-stage]');
    if (card) startStage(Number(card.dataset.startStage));
  });

  document.getElementById('topics-container').addEventListener('click', (e) => {
    const card = e.target.closest('[data-start-topic]');
    if (card) startTopic(card.dataset.startTopic);
  });

  // Resume Banner
  document.getElementById('continue-resume-btn').addEventListener('click', resumeSavedSession);
  document.getElementById('discard-resume-btn').addEventListener('click', () => {
    storage.clearActiveSession();
    renderResumeBanner();
    showSnackbar('تم تجاهل الجلسة السابقة');
  });

  // Quiz toolbar & actions
  document.getElementById('quiz-exit-btn').addEventListener('click', async () => {
    if (session && !session.getState().finished && Object.keys(session.getState().answers).length > 0) {
      const ok = await showConfirm({
        title: 'مغادرة الاختبار',
        message: 'سيتم حفظ تقدمك الحالي لتتمكن من استكمال الجلسة لاحقاً. هل تريد العودة؟',
        okLabel: 'نعم، العودة',
      });
      if (!ok) return;
    }
    stopTimer();
    showView('stages');
  });

  document.getElementById('bookmark-current-btn').addEventListener('click', () => {
    const q = session?.getCurrentQuestion();
    if (!q) return;
    const res = storage.toggleBookmark(q.uid);
    updateNavBadges();
    renderCurrentQuestion();
    showSnackbar(res.added ? 'تم حفظ السؤال في المفضلة' : 'تمت إزالة السؤال من المفضلة');
  });

  document.getElementById('flag-current-btn').addEventListener('click', () => {
    const q = session?.getCurrentQuestion();
    if (!q) return;
    const flagged = session.toggleFlag(q.uid);
    storage.saveActiveSession(session.serialize());
    renderCurrentQuestion();
    showSnackbar(flagged ? 'تم تعليم السؤال للمراجعة' : 'تم إلغاء تعليم السؤال');
  });

  document.getElementById('grid-open-btn').addEventListener('click', () => {
    renderGridModal();
    openModal('grid-modal');
  });

  document.getElementById('quiz-restart-btn').addEventListener('click', async () => {
    const ok = await showConfirm({
      title: 'إعادة الجلسة',
      message: 'هل تريد إعادة هذه الجلسة من البداية؟ ستفقد إجابات الجلسة الحالية.',
      okLabel: 'إعادة البداية',
    });
    if (!ok || !session) return;
    const st = session.getState();
    if (st.mode === 'stage') startStage(st.stage);
    else if (st.mode === 'topic') startTopic(st.topic);
    else if (st.mode === 'exam') startExamSimulation();
    else if (st.mode === 'mistakes') startMistakesQuiz();
    else if (st.mode === 'bookmarks') startBookmarksQuiz();
  });

  document.getElementById('hint-btn').addEventListener('click', () => {
    if (!session) return;
    session.markHintUsed();
    storage.saveActiveSession(session.serialize());
    renderCurrentQuestion();
  });

  document.getElementById('prev-btn').addEventListener('click', () => {
    if (session?.prev()) {
      storage.saveActiveSession(session.serialize());
      renderCurrentQuestion();
    }
  });

  document.getElementById('next-btn').addEventListener('click', () => {
    if (!session) return;
    if (session.next()) {
      storage.saveActiveSession(session.serialize());
      renderCurrentQuestion();
    } else {
      completeSession();
    }
  });

  // Swipe gestures on Question Card
  let touchStartX = 0;
  let touchStartY = 0;
  const qCard = document.getElementById('main-question-card');
  qCard.addEventListener('touchstart', (e) => {
    touchStartX = e.changedTouches[0].clientX;
    touchStartY = e.changedTouches[0].clientY;
  }, { passive: true });
  qCard.addEventListener('touchend', (e) => {
    if (!prefs.swipeNav || !session) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) < 65 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    // In RTL: swiping right-to-left (dx < 0) advances, left-to-right (dx > 0) goes back
    if (dx < 0 && session.next()) {
      storage.saveActiveSession(session.serialize());
      renderCurrentQuestion();
    } else if (dx > 0 && session.prev()) {
      storage.saveActiveSession(session.serialize());
      renderCurrentQuestion();
    }
  }, { passive: true });

  // Mistakes & Bookmarks Quiz Launchers
  document.getElementById('start-mistakes-quiz-btn').addEventListener('click', startMistakesQuiz);
  document.getElementById('start-bookmarks-quiz-btn').addEventListener('click', startBookmarksQuiz);

  // Search Input
  const searchInput = document.getElementById('search-input');
  searchInput.addEventListener('input', (e) => {
    searchState.query = e.target.value;
    searchState.limit = 40;
    renderSearchView();
  });
  document.getElementById('search-clear-btn').addEventListener('click', () => {
    searchState.query = '';
    searchInput.value = '';
    renderSearchView();
    searchInput.focus();
  });

  // Results Modal Buttons
  document.getElementById('res-next-btn').addEventListener('click', () => {
    closeModal('results-modal');
    const st = session?.getState();
    if (st?.mode === 'stage' && bank.getStages(st.subject).some((s) => s.stage === st.stage + 1)) {
      startStage(st.stage + 1);
    } else {
      showView('stages');
    }
  });

  document.getElementById('res-review-all-btn').addEventListener('click', () => {
    closeModal('results-modal');
    session?.jumpTo(0);
    renderCurrentQuestion();
  });

  document.getElementById('res-review-mistakes-btn').addEventListener('click', () => {
    closeModal('results-modal');
    if (!session) return;
    const st = session.getState();
    const wrongPool = st.questions.filter((q) => !st.answers[q.uid]?.isCorrect);
    launchSession({ mode: 'mistakes', title: 'مراجعة أخطاء الجلسة', questions: wrongPool, instantFeedback: true });
  });

  document.getElementById('res-restart-btn').addEventListener('click', () => {
    closeModal('results-modal');
    const st = session?.getState();
    if (!st) return;
    if (st.mode === 'stage') startStage(st.stage);
    else if (st.mode === 'topic') startTopic(st.topic);
    else if (st.mode === 'exam') startExamSimulation();
    else if (st.mode === 'mistakes') startMistakesQuiz();
    else if (st.mode === 'bookmarks') startBookmarksQuiz();
  });

  // Settings Toggles & Backup
  const settingBindings = [
    ['setting-random-q', 'random_q', 'randomQ'],
    ['setting-random-opts', 'random_opts', 'randomOpts'],
    ['setting-instant-feedback', 'instant_feedback', 'instantFeedback'],
    ['setting-exam-timer', 'exam_timer', 'examTimer'],
    ['setting-swipe-nav', 'swipe_nav', 'swipeNav'],
    ['setting-sound', 'sound', 'sound'],
  ];
  for (const [elId, storeKey, prop] of settingBindings) {
    const el = document.getElementById(elId);
    el.checked = prefs[prop];
    el.addEventListener('change', () => {
      prefs[prop] = el.checked;
      storage.setSetting(storeKey, el.checked);
      if (prop === 'sound') applySoundIcon();
      showSnackbar('تم حفظ الإعداد');
    });
  }

  document.getElementById('export-backup-btn').addEventListener('click', () => {
    const blob = new Blob([storage.exportBackup()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `national-exam-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showSnackbar('تم تصدير النسخة الاحتياطية');
  });

  document.getElementById('import-backup-btn').addEventListener('click', () => {
    document.getElementById('import-backup-input').click();
  });

  document.getElementById('import-backup-input').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = storage.importBackup(text);
    if (res.success) {
      prefs = storage.load();
      updateNavBadges();
      renderStagesList();
      closeModal('settings-modal');
      showSnackbar('تم استيراد التقدم بنجاح');
    } else {
      showSnackbar(res.error || 'تعذر قراءة الملف');
    }
    e.target.value = '';
  });

  document.getElementById('reset-data-btn').addEventListener('click', async () => {
    const ok = await showConfirm({
      title: 'تصفير جميع البيانات',
      message: 'سيتم حذف جميع نتائج المراحل، دفتر الأخطاء، والمفضلة نهائياً. لا يمكن التراجع عن هذا الإجراء.',
      okLabel: 'حذف جميع البيانات',
      danger: true,
    });
    if (!ok) return;
    storage.resetAll();
    prefs = storage.load();
    updateNavBadges();
    renderStagesList();
    renderResumeBanner();
    closeModal('settings-modal');
    showSnackbar('تم تصفير جميع البيانات');
  });

  // Modal scrim & close buttons
  document.querySelectorAll('.m3-sheet-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) {
        if (backdrop.id === 'confirm-modal') resolveConfirm(false);
        else closeModal(backdrop.id);
      }
    });
  });

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
  });

  document.getElementById('confirm-cancel-btn').addEventListener('click', () => resolveConfirm(false));
  document.getElementById('confirm-ok-btn').addEventListener('click', () => resolveConfirm(true));

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const openBackdrop = document.querySelector('.m3-sheet-backdrop.active');
      if (openBackdrop) {
        if (openBackdrop.id === 'confirm-modal') resolveConfirm(false);
        else closeModal(openBackdrop.id);
        return;
      }
    }

    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (getActiveViewName() !== 'quiz' || !session) return;

    if (['1', '2', '3', '4'].includes(e.key)) {
      const opts = document.querySelectorAll('#q-options .m3-option-btn');
      const target = opts[Number(e.key) - 1];
      if (target && !target.classList.contains('disabled')) target.click();
    } else if (e.key === 'Enter') {
      document.getElementById('next-btn')?.click();
    } else if (e.key === ' ' || e.code === 'Space') {
      e.preventDefault();
      document.getElementById('hint-btn')?.click();
    } else if (e.key === 'f' || e.key === 'F') {
      document.getElementById('flag-current-btn')?.click();
    } else if (e.key === 'ArrowRight') {
      document.getElementById('prev-btn')?.click();
    }
  });

  // Browser Back / Android Predictive Back integration
  window.addEventListener('popstate', () => {
    if (ignoreNextPopstate) {
      ignoreNextPopstate = false;
      return;
    }

    const activeModal = document.querySelector('.m3-sheet-backdrop.active');
    if (activeModal) {
      if (activeModal.id === 'confirm-modal') resolveConfirm(false);
      else activeModal.classList.remove('active');
      updateFabVisibility();
      return;
    }

    if (getActiveViewName() === 'quiz') {
      stopTimer();
      showView('stages', false);
      return;
    }

    const hash = window.location.hash.replace('#', '');
    if (['stages', 'topics', 'mistakes', 'bookmarks', 'search'].includes(hash)) {
      showView(hash, false);
    } else if (getActiveViewName() !== 'stages') {
      showView('stages', false);
    } else {
      const now = Date.now();
      if (now - lastBackTimestamp < 2500) {
        history.back();
      } else {
        lastBackTimestamp = now;
        showSnackbar('اضغط زر الرجوع مرة أخرى للخروج');
        try {
          history.pushState({ view: 'stages' }, '', '#stages');
        } catch {
          // Ignore
        }
      }
    }
  });
}

function init() {
  applyTheme();
  applySoundIcon();
  applyFontScale();
  applySubjectTheme();
  updateNavBadges();
  wireEvents();

  const rawHash = window.location.hash.replace('#', '');
  const initialView = ['stages', 'topics', 'mistakes', 'bookmarks', 'search'].includes(rawHash)
    ? rawHash
    : 'stages';

  try {
    if (!history.state) history.replaceState({ view: initialView }, '', `#${initialView}`);
  } catch {
    // Ignore
  }

  showView(initialView, false);
}

window.addEventListener('DOMContentLoaded', init);
