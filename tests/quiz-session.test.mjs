import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createQuizSession } from '../src/domain/quiz-session.js';

const sampleQuestions = [
  {
    uid: 'arabic:1',
    id: 1,
    subject: 'arabic',
    question: 'ما الصوت الذي يصدره الفيل؟',
    options: ['نهيق', 'نهيم', 'زئير', 'صراخ'],
    answer: 'نهيم',
    hint: 'معاجم الأصوات',
    explanation: 'صوت الفيل هو النهيم.',
    category: 'النحو والإعراب',
    difficulty: 'سهل',
    stage: 1,
  },
  {
    uid: 'arabic:2',
    id: 2,
    subject: 'arabic',
    question: 'نقول: جاء ... طالباً',
    options: ['اثنا عشر', 'اثنتا عشرة', 'اثنتا عشر', 'اثنا عشرة'],
    answer: 'اثنا عشر',
    hint: 'تذكير العدد',
    explanation: 'العدد 12 يطابق المعدود.',
    category: 'العدد',
    difficulty: 'متوسط',
    stage: 1,
  },
];

describe('QuizSession', () => {
  it('locks answers immediately when instantFeedback is true', () => {
    const session = createQuizSession({
      mode: 'stage',
      subject: 'arabic',
      stage: 1,
      title: 'المرحلة 1',
      questions: sampleQuestions,
      randomOpts: false,
      instantFeedback: true,
    });

    const first = session.answer('نهيم');
    assert.equal(first.isCorrect, true);
    assert.equal(session.isLocked('arabic:1'), true);

    const retry = session.answer('زئير');
    assert.equal(retry.selectedOption, 'نهيم');
  });

  it('allows changing selection before finish when instantFeedback is false (exam mode)', () => {
    const session = createQuizSession({
      mode: 'exam',
      subject: 'arabic',
      title: 'محاكي الامتحان',
      questions: sampleQuestions,
      randomOpts: false,
      instantFeedback: false,
      timerSeconds: 120,
    });

    session.answer('زئير');
    assert.equal(session.isLocked('arabic:1'), false);
    session.answer('نهيم');
    assert.equal(session.getState().answers['arabic:1'].selectedOption, 'نهيم');

    session.toggleFlag('arabic:1');
    assert.equal(session.getState().flagged.includes('arabic:1'), true);

    session.next();
    assert.equal(session.getState().currentIndex, 1);
    session.answer('اثنتا عشرة');

    const result = session.finish();
    assert.equal(result.correctCount, 1);
    assert.equal(result.wrongCount, 1);
    assert.equal(result.score, 50);
    assert.equal(result.stars, 0);
    assert.equal(result.wrongQuestions.length, 1);
    assert.equal(result.wrongQuestions[0].uid, 'arabic:2');
  });

  it('awards 3 stars for score >= 90 and decrements timer safely', () => {
    const session = createQuizSession({
      mode: 'stage',
      subject: 'arabic',
      stage: 1,
      title: 'المرحلة 1',
      questions: sampleQuestions,
      randomOpts: false,
      instantFeedback: true,
      timerSeconds: 2,
    });

    session.markHintUsed();
    session.answer('نهيم');
    session.next();
    session.answer('اثنا عشر');

    assert.equal(session.tick(), 1);
    assert.equal(session.tick(), 0);
    assert.equal(session.tick(), 0);

    const result = session.finish();
    assert.equal(result.score, 100);
    assert.equal(result.stars, 3);
    assert.equal(result.hintsUsedCount, 1);
  });
});
