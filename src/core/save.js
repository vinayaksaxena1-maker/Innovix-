/**
 * Save persistence using idb-keyval (IndexedDB) primary with localStorage fallback.
 * DOM-free & Three-free so Vitest can test migration and fallback directly in Node.
 */

import { get as idbGet, set as idbSet, del as idbDel } from 'idb-keyval';
import { BIKE_SPECS, LEVELS, getLevelById } from './levels.js';

export const SAVE_KEY = 'kanpur_rush_save_v1';

const VALID_TIERS = new Set(['low', 'medium', 'high']);
const VALID_BIKE_IDS = new Set(Object.keys(BIKE_SPECS));
const MAX_LEVEL = LEVELS.length;

export const DEFAULT_SAVE_STATE = Object.freeze({
  schemaVersion: 1,
  coins: 500,
  highScore: 0,
  unlockedLevel: 1,
  selectedLevel: 1,
  levelResults: Object.freeze({}),
  unlockedBikes: Object.freeze(['splendor_desi']),
  selectedBike: 'splendor_desi',
  upgrades: Object.freeze({ engine: 0, nitro: 0, brakes: 0, horn: 0 }),
  soundEnabled: true,
  graphicsTier: 'medium',
  bestStreak: 0,
  totalDeliveries: 0,
  totalChallans: 0,
  updatedAt: 0,
});

function cloneDefault() {
  return {
    schemaVersion: 1,
    coins: DEFAULT_SAVE_STATE.coins,
    highScore: DEFAULT_SAVE_STATE.highScore,
    unlockedLevel: DEFAULT_SAVE_STATE.unlockedLevel,
    selectedLevel: DEFAULT_SAVE_STATE.selectedLevel,
    levelResults: {},
    unlockedBikes: [...DEFAULT_SAVE_STATE.unlockedBikes],
    selectedBike: DEFAULT_SAVE_STATE.selectedBike,
    upgrades: { ...DEFAULT_SAVE_STATE.upgrades },
    soundEnabled: DEFAULT_SAVE_STATE.soundEnabled,
    graphicsTier: DEFAULT_SAVE_STATE.graphicsTier,
    bestStreak: DEFAULT_SAVE_STATE.bestStreak,
    totalDeliveries: DEFAULT_SAVE_STATE.totalDeliveries,
    totalChallans: DEFAULT_SAVE_STATE.totalChallans,
    updatedAt: 0,
  };
}

function toFiniteNonNegativeInt(value, fallback = 0) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.floor(num));
}

function clampInt(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(num)));
}

function migrateLevelResultEntry(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const bestTimeRaw = Number(entry.bestTimeSec);
  const bestChallansRaw = entry.bestChallans == null ? null : Number(entry.bestChallans);
  return {
    completed: Boolean(entry.completed),
    stars: clampInt(entry.stars, 0, 3, 0),
    bestTimeSec: Number.isFinite(bestTimeRaw) && bestTimeRaw > 0 ? bestTimeRaw : null,
    bestScore: toFiniteNonNegativeInt(entry.bestScore, 0),
    bestChallans:
      bestChallansRaw !== null && Number.isFinite(bestChallansRaw) && bestChallansRaw >= 0
        ? Math.floor(bestChallansRaw)
        : null,
  };
}

export function migrateSave(raw) {
  const base = cloneDefault();
  let parsed = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return base;
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return base;
  }

  base.schemaVersion = 1;
  base.coins = toFiniteNonNegativeInt(parsed.coins, DEFAULT_SAVE_STATE.coins);
  base.highScore = toFiniteNonNegativeInt(parsed.highScore, 0);
  base.unlockedLevel = clampInt(parsed.unlockedLevel, 1, MAX_LEVEL, 1);
  base.selectedLevel = clampInt(parsed.selectedLevel, 1, base.unlockedLevel, 1);

  if (parsed.levelResults && typeof parsed.levelResults === 'object' && !Array.isArray(parsed.levelResults)) {
    for (const [key, entry] of Object.entries(parsed.levelResults)) {
      const level = getLevelById(key);
      if (!level) continue;
      const migrated = migrateLevelResultEntry(entry);
      if (migrated) {
        base.levelResults[String(level.id)] = migrated;
      }
    }
  }

  const bikes = new Set(['splendor_desi']);
  if (Array.isArray(parsed.unlockedBikes)) {
    for (const bikeId of parsed.unlockedBikes) {
      if (typeof bikeId === 'string' && VALID_BIKE_IDS.has(bikeId)) {
        bikes.add(bikeId);
      }
    }
  }
  base.unlockedBikes = [...bikes];
  base.selectedBike =
    typeof parsed.selectedBike === 'string' && bikes.has(parsed.selectedBike)
      ? parsed.selectedBike
      : 'splendor_desi';

  if (parsed.upgrades && typeof parsed.upgrades === 'object') {
    base.upgrades = {
      engine: clampInt(parsed.upgrades.engine, 0, 3, 0),
      nitro: clampInt(parsed.upgrades.nitro, 0, 3, 0),
      brakes: clampInt(parsed.upgrades.brakes, 0, 3, 0),
      horn: clampInt(parsed.upgrades.horn, 0, 3, 0),
    };
  }

  base.soundEnabled =
    typeof parsed.soundEnabled === 'boolean'
      ? parsed.soundEnabled
      : DEFAULT_SAVE_STATE.soundEnabled;

  base.graphicsTier = VALID_TIERS.has(parsed.graphicsTier)
    ? parsed.graphicsTier
    : DEFAULT_SAVE_STATE.graphicsTier;

  base.bestStreak = toFiniteNonNegativeInt(parsed.bestStreak, 0);
  base.totalDeliveries = toFiniteNonNegativeInt(parsed.totalDeliveries, 0);
  base.totalChallans = toFiniteNonNegativeInt(parsed.totalChallans, 0);
  base.updatedAt = toFiniteNonNegativeInt(parsed.updatedAt, 0);

  return base;
}

function hasIndexedDB() {
  return typeof globalThis.indexedDB !== 'undefined' && globalThis.indexedDB !== null;
}

function getLocalStorage() {
  try {
    if (typeof globalThis.localStorage !== 'undefined' && globalThis.localStorage !== null) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export async function loadSave() {
  // Primary: IndexedDB via idb-keyval
  if (hasIndexedDB()) {
    try {
      const idbData = await idbGet(SAVE_KEY);
      if (idbData != null) {
        return migrateSave(idbData);
      }
    } catch {
      // Fall through to localStorage
    }
  }

  // Fallback: localStorage
  const ls = getLocalStorage();
  if (ls) {
    try {
      const raw = ls.getItem(SAVE_KEY);
      if (raw != null) {
        return migrateSave(raw);
      }
    } catch {
      // Fall through to default
    }
  }

  return cloneDefault();
}

export async function writeSave(partialOrFull) {
  let base;
  const isFullSave =
    partialOrFull &&
    typeof partialOrFull === 'object' &&
    partialOrFull.schemaVersion === 1 &&
    partialOrFull.levelResults !== undefined &&
    partialOrFull.upgrades !== undefined;

  if (isFullSave) {
    base = migrateSave(partialOrFull);
  } else {
    const current = await loadSave();
    const merged = {
      ...current,
      ...(partialOrFull && typeof partialOrFull === 'object' ? partialOrFull : {}),
      upgrades: {
        ...current.upgrades,
        ...(partialOrFull?.upgrades && typeof partialOrFull.upgrades === 'object'
          ? partialOrFull.upgrades
          : {}),
      },
      levelResults: {
        ...current.levelResults,
        ...(partialOrFull?.levelResults && typeof partialOrFull.levelResults === 'object'
          ? partialOrFull.levelResults
          : {}),
      },
    };
    base = migrateSave(merged);
  }

  base.updatedAt = Date.now();

  if (hasIndexedDB()) {
    try {
      await idbSet(SAVE_KEY, base);
    } catch {
      // Fallback below keeps data safe
    }
  }

  const ls = getLocalStorage();
  if (ls) {
    try {
      ls.setItem(SAVE_KEY, JSON.stringify(base));
    } catch {
      // Storage quota or unavailable
    }
  }

  return base;
}

export function recordLevelResult(save, levelId, result = {}) {
  const level = getLevelById(levelId);
  const next = migrateSave(save);
  if (!level) {
    return next;
  }

  const key = String(level.id);
  const prev = next.levelResults[key] ?? {
    completed: false,
    stars: 0,
    bestTimeSec: null,
    bestScore: 0,
    bestChallans: null,
  };

  const completed = result.completed !== false;
  const runStars = completed ? clampInt(result.stars, 0, 3, 0) : 0;
  const runScore = toFiniteNonNegativeInt(result.score, 0);
  const runTimeRaw = Number(result.timeSec);
  const hasValidTime = completed && Number.isFinite(runTimeRaw) && runTimeRaw > 0;
  const runChallans = toFiniteNonNegativeInt(result.challans, 0);
  const runStreak = toFiniteNonNegativeInt(result.bestStreak, 0);
  const rewardDelta = Number(result.rewardCoins);

  const nextBestTime =
    hasValidTime
      ? prev.bestTimeSec === null
        ? runTimeRaw
        : Math.min(prev.bestTimeSec, runTimeRaw)
      : prev.bestTimeSec;

  const nextBestChallans =
    completed
      ? prev.bestChallans === null
        ? runChallans
        : Math.min(prev.bestChallans, runChallans)
      : prev.bestChallans;

  next.levelResults[key] = {
    completed: prev.completed || completed,
    stars: Math.max(prev.stars, runStars),
    bestTimeSec: nextBestTime,
    bestScore: Math.max(prev.bestScore, runScore),
    bestChallans: nextBestChallans,
  };

  if (Number.isFinite(rewardDelta)) {
    next.coins = Math.max(0, Math.floor(next.coins + rewardDelta));
  }

  next.highScore = Math.max(next.highScore, runScore);
  next.bestStreak = Math.max(next.bestStreak, runStreak);

  if (completed) {
    next.totalDeliveries += 1;
    next.unlockedLevel = Math.max(next.unlockedLevel, Math.min(MAX_LEVEL, level.id + 1));
  }
  next.totalChallans += runChallans;
  next.selectedLevel = clampInt(level.id, 1, next.unlockedLevel, 1);
  next.updatedAt = Date.now();

  return next;
}

export async function resetSave() {
  if (hasIndexedDB()) {
    try {
      await idbDel(SAVE_KEY);
    } catch {
      // Ignore IDB failure
    }
  }

  const ls = getLocalStorage();
  if (ls) {
    try {
      ls.removeItem(SAVE_KEY);
    } catch {
      // Ignore localStorage failure
    }
  }

  return cloneDefault();
}
