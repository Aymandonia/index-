import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ALL_SUBJECTS } from '../src/data/questions.js';
import { createQuestionBank } from '../src/domain/question-bank.js';

describe('QuestionBank', () => {
  const bank = createQuestionBank(ALL_SUBJECTS);

  it('indexes all 1,042 questions with collision-free composite uids', () => {
    assert.equal(bank.getBySubject('all').length, 1042);
    assert.equal(bank.getBySubject('arabic').length, 547);
    assert.equal(bank.getBySubject('computer').length, 364);
    assert.equal(bank.getBySubject('english').length, 131);

    const ar1 = bank.getByUid('arabic:1');
    const comp1 = bank.getByUid('computer:1');
    const en1 = bank.getByUid('english:1');

    assert.equal(ar1.subject, 'arabic');
    assert.equal(comp1.subject, 'computer');
    assert.equal(en1.subject, 'english');
    assert.notEqual(ar1.question, comp1.question);
    assert.notEqual(comp1.question, en1.question);
  });

  it('computes stages and topics per subject accurately', () => {
    const arStages = bank.getStages('arabic');
    assert.equal(arStages.length, 14);
    assert.equal(arStages[0].stage, 1);
    assert.ok(arStages[0].questions.length > 0);

    const compTopics = bank.getTopics('computer');
    assert.equal(compTopics.length, 9);
    assert.ok(compTopics.every((t) => t.count > 0 && typeof t.name === 'string'));
  });

  it('searches across question, answer, hint, explanation, and category with filters', () => {
    const hintMatch = bank.search({ query: 'ثعالبي', subject: 'all' });
    assert.ok(hintMatch.total >= 1);
    assert.ok(hintMatch.items.some((q) => q.uid === 'arabic:1'));

    const diacriticMatch = bank.search({ query: 'النهيم', subject: 'arabic' });
    assert.ok(diacriticMatch.items.some((q) => q.uid === 'arabic:1'));

    const filtered = bank.search({ query: 'grammar', subject: 'arabic' });
    assert.equal(filtered.total, 0);

    const englishHard = bank.search({ query: '', subject: 'english', difficulty: 'صعب' });
    assert.ok(englishHard.total > 0);
    assert.ok(englishHard.items.every((q) => q.subject === 'english' && q.difficulty === 'صعب'));
  });
});
