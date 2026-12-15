import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createAppStorage } from '../src/domain/storage.js';

function createMemoryAdapter(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
  };
}

describe('AppStorage', () => {
  it('migrates legacy numeric mistakes and bookmarks cleanly without throwing', () => {
    const adapter = createMemoryAdapter({
      app_mistakes_multi: JSON.stringify([1, 5]),
      app_bookmarks_multi: JSON.stringify([2]),
    });

    const storage = createAppStorage(adapter);
    const snapshot = storage.load();

    assert.ok(snapshot.mistakes.includes('arabic:1'));
    assert.ok(snapshot.mistakes.includes('arabic:5'));
    assert.ok(snapshot.bookmarks.includes('arabic:2'));
  });

  it('tracks mistakes, bookmarks, daily streak, and active session persistence', () => {
    const adapter = createMemoryAdapter();
    const storage = createAppStorage(adapter);

    storage.addMistake('computer:10');
    storage.toggleBookmark('english:3');
    assert.deepEqual(storage.load().mistakes, ['computer:10']);
    assert.deepEqual(storage.load().bookmarks, ['english:3']);

    storage.removeMistake('computer:10');
    assert.deepEqual(storage.load().mistakes, []);

    storage.recordStudyActivity('2026-12-14');
    storage.recordStudyActivity('2026-12-15');
    assert.equal(storage.load().streak.count, 2);

    storage.saveActiveSession({ mode: 'stage', subject: 'arabic', stage: 2, currentIndex: 4 });
    assert.equal(storage.load().activeSession.currentIndex, 4);
    storage.clearActiveSession();
    assert.equal(storage.load().activeSession, null);
  });

  it('exports and imports JSON backups safely', () => {
    const storageA = createAppStorage(createMemoryAdapter());
    storageA.saveStageScore('arabic_stage_1', { score: 95, stars: 3, completed: true });
    storageA.toggleBookmark('arabic:7');
    const json = storageA.exportBackup();

    const storageB = createAppStorage(createMemoryAdapter());
    const ok = storageB.importBackup(json);
    assert.equal(ok.success, true);
    assert.equal(storageB.load().stageScores['arabic_stage_1'].score, 95);
    assert.deepEqual(storageB.load().bookmarks, ['arabic:7']);

    const bad = storageB.importBackup('{invalid');
    assert.equal(bad.success, false);
  });
});
