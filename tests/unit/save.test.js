import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  SAVE_KEY,
  DEFAULT_SAVE_STATE,
  migrateSave,
  loadSave,
  writeSave,
  recordLevelResult,
  resetSave,
} from '../../src/core/save.js';

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => {
      store.set(k, String(v));
    },
    removeItem: (k) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };
}

describe('save.js', () => {
  const originalLocalStorage = globalThis.localStorage;
  const originalIndexedDBDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');

  beforeEach(() => {
    globalThis.localStorage = createMemoryStorage();
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      writable: true,
      value: undefined,
    });
  });

  afterEach(() => {
    globalThis.localStorage = originalLocalStorage;
    if (originalIndexedDBDescriptor) {
      Object.defineProperty(globalThis, 'indexedDB', originalIndexedDBDescriptor);
    } else {
      delete globalThis.indexedDB;
    }
    vi.restoreAllMocks();
  });

  it('migrates null, corrupt JSON, negative coins, and invalid fields safely', () => {
    expect(migrateSave(null)).toEqual(DEFAULT_SAVE_STATE);
    expect(migrateSave('{bad-json')).toEqual(DEFAULT_SAVE_STATE);

    const migrated = migrateSave({
      coins: -999,
      highScore: 'NaN',
      unlockedLevel: 99,
      selectedLevel: 12,
      selectedBike: 'nonexistent_bike',
      unlockedBikes: ['pulsing_150', 'fake_bike'],
      upgrades: { engine: 9, nitro: -2, brakes: 2, horn: 'x' },
      graphicsTier: 'ultra_8k',
      soundEnabled: 'nope',
      levelResults: {
        '1': { completed: true, stars: 5, bestTimeSec: -3, bestScore: 1200, bestChallans: -1 },
        '99': { completed: true, stars: 3 },
      },
    });

    expect(migrated.coins).toBe(0);
    expect(migrated.highScore).toBe(0);
    expect(migrated.unlockedLevel).toBe(7);
    expect(migrated.selectedLevel).toBe(7);
    expect(migrated.unlockedBikes).toContain('splendor_desi');
    expect(migrated.unlockedBikes).toContain('pulsing_150');
    expect(migrated.unlockedBikes).not.toContain('fake_bike');
    expect(migrated.selectedBike).toBe('splendor_desi');
    expect(migrated.upgrades).toEqual({ engine: 3, nitro: 0, brakes: 2, horn: 0 });
    expect(migrated.graphicsTier).toBe('medium');
    expect(migrated.soundEnabled).toBe(true);
    expect(migrated.levelResults['1']).toEqual({
      completed: true,
      stars: 3,
      bestTimeSec: null,
      bestScore: 1200,
      bestChallans: null,
    });
    expect(migrated.levelResults['99']).toBeUndefined();
  });

  it('falls back cleanly to localStorage when indexedDB is missing or throws', async () => {
    const saved = await writeSave({ coins: 850, graphicsTier: 'high' });
    expect(saved.coins).toBe(850);
    expect(globalThis.localStorage.getItem(SAVE_KEY)).toBeTruthy();

    // Simulate broken indexedDB throwing synchronously on access
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      get: () => ({}), // Present object without working open() causes idb-keyval to reject
    });

    const loaded = await loadSave();
    expect(loaded.coins).toBe(850);
    expect(loaded.graphicsTier).toBe('high');

    const cleared = await resetSave();
    expect(cleared.coins).toBe(DEFAULT_SAVE_STATE.coins);
    expect(globalThis.localStorage.getItem(SAVE_KEY)).toBeNull();
  });

  it('recordLevelResult preserves best stats, clamps coins >= 0, and caps unlock at 7', () => {
    const start = migrateSave({ coins: 300, unlockedLevel: 1 });

    // First clear of level 1 with 2 stars
    const after1 = recordLevelResult(start, 1, {
      completed: true,
      stars: 2,
      timeSec: 55.2,
      score: 1400,
      challans: 1,
      rewardCoins: 400,
      bestStreak: 2,
    });
    expect(after1.unlockedLevel).toBe(2);
    expect(after1.coins).toBe(700);
    expect(after1.totalDeliveries).toBe(1);
    expect(after1.totalChallans).toBe(1);
    expect(after1.levelResults['1']).toEqual({
      completed: true,
      stars: 2,
      bestTimeSec: 55.2,
      bestScore: 1400,
      bestChallans: 1,
    });

    // Worse retry should NOT downgrade best stats
    const afterRetry = recordLevelResult(after1, 1, {
      completed: true,
      stars: 1,
      timeSec: 69.0,
      score: 900,
      challans: 2,
      rewardCoins: -5000,
      bestStreak: 1,
    });
    expect(afterRetry.coins).toBe(0); // Clamped >= 0
    expect(afterRetry.levelResults['1'].stars).toBe(2);
    expect(afterRetry.levelResults['1'].bestTimeSec).toBe(55.2);
    expect(afterRetry.levelResults['1'].bestScore).toBe(1400);
    expect(afterRetry.levelResults['1'].bestChallans).toBe(1);
    expect(afterRetry.bestStreak).toBe(2);

    // Clearing level 7 keeps unlockedLevel capped at 7
    const after7 = recordLevelResult(afterRetry, 7, {
      completed: true,
      stars: 3,
      timeSec: 70.5,
      score: 4800,
      challans: 0,
      rewardCoins: 2000,
    });
    expect(after7.unlockedLevel).toBe(7);
    expect(after7.coins).toBe(2000);
  });
});
