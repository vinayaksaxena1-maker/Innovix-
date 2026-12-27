/**
 * Core gameplay simulation & rules engine for KANPUR RUSH (v1.0 — Fixed Mission Levels).
 *
 * 100% DOM-free, Three.js-free, and Rapier-free so Vitest runs cleanly in Node.
 *
 * Coordinate convention (matches src/core/map_gen.js):
 *   - Player starts near pickupPos.z = -4 and rides forward along -Z
 *     to dropPos.z = -(lengthM - 8).
 *   - Wrong-side lane is x < -1.2 (when outside a tang gali shortcut).
 *   - Tang gali shortcuts lie outside the main road at x = ±(ROAD_HALF_WIDTH + GALI_WIDTH / 2)
 *     spanning zExit <= z <= zEntry.
 */

import {
  CHALLAN_FINE,
  CHUNK_LENGTH,
  GALI_WIDTH,
  LEVELS,
  UPGRADE_SPECS,
} from '../core/levels.js';
import { STATES } from '../core/fsm.js';

export const COUNTDOWN_SEC = 3.0;
export const IMMUNITY_SEC = 4.0;
export const BASE_HORN_RADIUS = 18; // Matches DEFAULT_HORN_RADIUS in src/world/people.js
export const COIN_PICKUP_VALUE = 50;
export const NEAR_MISS_BASE_BONUS = 25;
export const NEAR_MISS_MAX_STACK = 5;
export const NEAR_MISS_LATERAL_M = 2.4;
export const NEAR_MISS_LONGITUDINAL_M = 2.2;
export const NEAR_MISS_MIN_SPEED_MPS = 10;
export const WRONG_SIDE_X_THRESHOLD = -1.2;
export const DROP_ZONE_PADDING_M = 6;
export const ARREST_RADIUS_M = 6.5;
export const ARREST_SLOW_SPEED_MPS = 6.0;
export const ARREST_STOPPED_SPEED_MPS = 0.5;
export const ARREST_TIME_SLOW_SEC = 1.8;
export const ARREST_TIME_STOPPED_SEC = 0.8;
export const SHORTCUT_LOS_BREAK_SEC = 2.0;
export const HARD_CRASH_SPEED_MPS = 8.0;
export const LOW_TIME_WARNING_SEC = 15.0;

const CRASH_TYPES = new Set([
  'obstacle',
  'vehicle',
  'animal',
  'barricade',
  'pothole',
  'speed_breaker',
]);

function round2(value) {
  return Math.round(value * 100) / 100;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function toFinite(value, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function sanitizeCash(value, fallback = 500) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.floor(num));
}

function normalizeUpgrades(raw) {
  return {
    engine: clamp(Math.floor(toFinite(raw?.engine, 0)), 0, 3),
    nitro: clamp(Math.floor(toFinite(raw?.nitro, 0)), 0, 3),
    brakes: clamp(Math.floor(toFinite(raw?.brakes, 0)), 0, 3),
    horn: clamp(Math.floor(toFinite(raw?.horn, 0)), 0, 3),
  };
}

function getShortcutBounds(sc) {
  const width = toFinite(sc?.width, GALI_WIDTH);
  const halfW = width / 2;
  const cx = toFinite(sc?.x, 0);
  const zA = toFinite(sc?.zEntry ?? sc?.zStart ?? sc?.zMax, 0);
  const zB = toFinite(sc?.zExit ?? sc?.zEnd ?? sc?.zMin, 0);
  return {
    xMin: cx - halfW,
    xMax: cx + halfW,
    zMin: Math.min(zA, zB),
    zMax: Math.max(zA, zB),
  };
}

function findMatchingShortcut(layout, x, z) {
  const list = layout?.shortcuts;
  if (!Array.isArray(list) || list.length === 0) return null;
  for (let i = 0; i < list.length; i += 1) {
    const sc = list[i];
    if (!sc) continue;
    const b = getShortcutBounds(sc);
    if (x >= b.xMin && x <= b.xMax && z >= b.zMin && z <= b.zMax) {
      return sc;
    }
  }
  return null;
}

function getWrongSideThreshold(level) {
  const profile = level?.policeProfile;
  if (typeof profile?.triggerWrongSideSec === 'number' && Number.isFinite(profile.triggerWrongSideSec)) {
    return profile.triggerWrongSideSec;
  }
  return (profile?.level ?? 0) === 0 ? 3.0 : 2.2;
}

function getSpeedWatchThreshold(level) {
  const profile = level?.policeProfile;
  const raw = profile?.triggerSpeedMps ?? profile?.speedWatchMps ?? null;
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw : null;
}

function isInSpeedCheckpoint(layout, z) {
  const checkpoints = layout?.checkpoints;
  if (!Array.isArray(checkpoints) || checkpoints.length === 0) {
    return true;
  }
  for (let i = 0; i < checkpoints.length; i += 1) {
    const cp = checkpoints[i];
    if (!cp || !Number.isFinite(cp.z)) continue;
    const radius = toFinite(cp.triggerRadius, 16);
    if (Math.abs(z - cp.z) <= radius) {
      return true;
    }
  }
  return false;
}

/**
 * Where pursuit bike `index` rides relative to the player. It trails outside ARREST_RADIUS_M while
 * the player keeps moving and closes inside it once the player is slow enough to be arrested.
 */
export function getPursuitSlot(index, playerSpeed) {
  const side = index % 2 === 0 ? -1.9 : 1.9;
  const closingIn = playerSpeed < ARREST_SLOW_SPEED_MPS;
  return { x: side, z: closingIn ? 3.4 + index * 1.4 : 6.5 + index * 2.8 };
}

export function createGameplaySystem({ fsm, level, save, onEvent } = {}) {
  let activeLevel = level ?? LEVELS[0];
  let activeSave = save ?? null;
  let activeLayout = null;
  let upgrades = normalizeUpgrades(activeSave?.upgrades);

  // Mission timing & state flags
  let countdownSec = COUNTDOWN_SEC;
  let timerSec = toFinite(activeLevel.parTimeSec, 75);
  let elapsedSec = 0;
  let runEnded = false;
  let completed = false;
  let isShiftOver = false;
  let endResult = null;

  // Economy & scoring
  let cash = sanitizeCash(activeSave?.coins, 500);
  let startCash = cash;
  let runBonusCash = 0;
  let shortcutBonusEarned = 0;
  let coinBonusEarned = 0;
  let nearMissBonusEarned = 0;
  let challanFinesPaid = 0;
  let score = 0;
  let streak = 0;
  let bestStreak = 0;
  let shortcutsTaken = 0;
  let hornPulseCount = 0;
  let furthestZ = -4;

  // Police & arrest loop
  let policeChase = false;
  let wantedTimer = 0;
  let arrestProgress = 0;
  let challansThisRun = 0;
  let immunityTimer = 0;
  let wrongSideTimer = 0;
  let shortcutEscapeTimer = 0;
  let inShortcut = false;
  let activeShortcutId = null;

  // Feedback / motion state
  let hitstopTimer = 0;
  let wobbleTimer = 0;
  let crashCooldownTimer = 0;
  let lastSpeedMps = 0;
  let lastBikePos = { x: 0, y: 0, z: -4 };

  // Deduplication sets
  let takenShortcutIds = new Set();
  let collectedCoinIds = new Set();
  let nearMissIds = new Set();
  let triggeredArmedChunks = new Set();
  let ephemeralCoinSeq = 0;

  function emit(type, payload) {
    if (typeof onEvent === 'function') {
      onEvent(type, payload);
    }
  }

  function getPickupZ() {
    return toFinite(activeLayout?.pickupPos?.z, -4);
  }

  function getDropZ() {
    if (Number.isFinite(activeLayout?.dropPos?.z)) {
      return activeLayout.dropPos.z;
    }
    const len = toFinite(activeLevel.lengthM, (activeLevel.chunkSequence?.length ?? 10) * CHUNK_LENGTH);
    return -(len - 8);
  }

  function getProgressMetrics() {
    const pickupZ = getPickupZ();
    const dropZ = getDropZ();
    const totalDist = Math.max(1, pickupZ - dropZ);
    const covered = pickupZ - lastBikePos.z;
    const progressRatio = clamp(covered / totalDist, 0, 1);
    const distanceRemainingM = Math.max(0, round2(lastBikePos.z - dropZ));
    return { progressRatio, distanceRemainingM };
  }

  function getHornRadius() {
    const bonusPerLvl = UPGRADE_SPECS.horn.perLevelBonus.hornRadius;
    return BASE_HORN_RADIUS + upgrades.horn * bonusPerLvl;
  }

  function getActiveWarning() {
    if (arrestProgress > 0.05) return 'arrest';
    if (policeChase) return 'police_chase';
    if (wrongSideTimer > 0.35 && !inShortcut) return 'wrong_side';
    if (immunityTimer > 0) return 'immunity';
    if (timerSec <= LOW_TIME_WARNING_SEC && !runEnded) return 'low_time';
    return null;
  }

  function activatePoliceChase(reason) {
    if (immunityTimer > 0 || runEnded) return false;
    const wantedDuration = toFinite(activeLevel.policeProfile?.wantedDurationSec, 12);
    const wasChasing = policeChase;
    policeChase = true;
    wantedTimer = Math.max(wantedTimer, wantedDuration);
    shortcutEscapeTimer = 0;
    if (!wasChasing) {
      emit('police_chase', {
        reason,
        wantedTimer,
        levelId: activeLevel.id,
      });
    }
    return true;
  }

  function clearPoliceChase(via) {
    if (!policeChase && wantedTimer <= 0 && arrestProgress <= 0) return;
    policeChase = false;
    wantedTimer = 0;
    arrestProgress = 0;
    shortcutEscapeTimer = 0;
    emit('police_escaped', { via });
  }

  function awardNearMiss(id, meta = {}) {
    if (id != null && nearMissIds.has(id)) return false;
    if (id != null) nearMissIds.add(id);

    streak += 1;
    bestStreak = Math.max(bestStreak, streak);
    const multiplier = Math.min(streak, NEAR_MISS_MAX_STACK);
    const bonus = NEAR_MISS_BASE_BONUS * multiplier;
    nearMissBonusEarned += bonus;
    runBonusCash += bonus;
    cash += bonus;
    score += 100 * multiplier;

    emit('near_miss', {
      id: id ?? null,
      streak,
      bestStreak,
      multiplier,
      bonus,
      cash,
      ...meta,
    });
    return true;
  }

  function meetsStar3Req(req) {
    const rules = req ?? activeLevel.star3Req ?? {};
    if (typeof rules.maxChallans === 'number' && challansThisRun > rules.maxChallans) {
      return false;
    }
    if (typeof rules.minShortcuts === 'number' && shortcutsTaken < rules.minShortcuts) {
      return false;
    }
    if (typeof rules.minStreak === 'number' && bestStreak < rules.minStreak) {
      return false;
    }
    return true;
  }

  function enterShortcut(id, matchedShortcut) {
    if (takenShortcutIds.has(id)) return false;
    takenShortcutIds.add(id);

    const bonus = sanitizeCash(
      matchedShortcut?.bonus ?? activeLevel.shortcutBonus,
      100,
    );
    shortcutsTaken += 1;
    shortcutBonusEarned += bonus;
    runBonusCash += bonus;
    cash += bonus;
    score += Math.round(250 + bonus * 2);

    // Entering a tang gali immediately degrades police line-of-sight
    if (policeChase) {
      const wantedDuration = toFinite(activeLevel.policeProfile?.wantedDurationSec, 12);
      const drop = Math.max(6, wantedDuration * 0.45);
      wantedTimer = Math.max(0, wantedTimer - drop);
      if (wantedTimer <= 0) {
        clearPoliceChase('shortcut');
      }
    }

    emit('shortcut', {
      id,
      bonus,
      shortcutsTaken,
      cash,
      labelHi: matchedShortcut?.labelHi ?? 'तंग गली कट',
    });
    return true;
  }

  function checkNearbyNearMisses(bikeState) {
    const entities = bikeState?.nearbyEntities;
    if (!Array.isArray(entities) || entities.length === 0) return;
    if (crashCooldownTimer > 0) return;
    const speed = toFinite(bikeState?.speed, 0);
    if (speed <= NEAR_MISS_MIN_SPEED_MPS) return;

    const bx = toFinite(bikeState?.x, 0);
    const bz = toFinite(bikeState?.z, 0);

    for (let i = 0; i < entities.length; i += 1) {
      const ent = entities[i];
      if (!ent || ent.id == null) continue;
      if (nearMissIds.has(ent.id)) continue;
      if (ent.type === 'coin_pickup' || ent.type === 'pothole' || ent.type === 'speed_breaker') {
        continue;
      }

      const dz = Math.abs(bz - toFinite(ent.z, Infinity));
      if (dz > NEAR_MISS_LONGITUDINAL_M) continue;

      const dx = Math.abs(bx - toFinite(ent.x, Infinity));
      const minHit = toFinite(ent.minHitDist, 0.55);
      if (dx > minHit && dx <= NEAR_MISS_LATERAL_M) {
        awardNearMiss(ent.id, { entityType: ent.type ?? 'vehicle', lateralDist: round2(dx) });
      }
    }
  }

  function reset(nextLevel = activeLevel, nextSave = undefined) {
    if (nextLevel) {
      activeLevel = nextLevel;
      if (activeLayout && activeLayout.levelId != null && activeLayout.levelId !== activeLevel.id) {
        activeLayout = null;
      }
    }
    if (nextSave !== undefined) {
      activeSave = nextSave;
    }
    upgrades = normalizeUpgrades(activeSave?.upgrades);

    countdownSec = COUNTDOWN_SEC;
    timerSec = toFinite(activeLevel.parTimeSec, 75);
    elapsedSec = 0;
    runEnded = false;
    completed = false;
    isShiftOver = false;
    endResult = null;

    cash = sanitizeCash(activeSave?.coins, 500);
    startCash = cash;
    runBonusCash = 0;
    shortcutBonusEarned = 0;
    coinBonusEarned = 0;
    nearMissBonusEarned = 0;
    challanFinesPaid = 0;
    score = 0;
    streak = 0;
    bestStreak = 0;
    shortcutsTaken = 0;
    hornPulseCount = 0;

    const pickupZ = getPickupZ();
    furthestZ = pickupZ;
    lastBikePos = { x: toFinite(activeLayout?.pickupPos?.x, 0), y: 0, z: pickupZ };
    lastSpeedMps = 0;

    policeChase = false;
    wantedTimer = 0;
    arrestProgress = 0;
    challansThisRun = 0;
    immunityTimer = 0;
    wrongSideTimer = 0;
    shortcutEscapeTimer = 0;
    inShortcut = false;
    activeShortcutId = null;

    hitstopTimer = 0;
    wobbleTimer = 0;
    crashCooldownTimer = 0;

    takenShortcutIds = new Set();
    collectedCoinIds = new Set();
    nearMissIds = new Set();
    triggeredArmedChunks = new Set();
    ephemeralCoinSeq = 0;
  }

  function setActiveLayout(layout) {
    activeLayout = layout ?? null;
    if (activeLayout?.pickupPos && elapsedSec === 0 && !runEnded) {
      furthestZ = toFinite(activeLayout.pickupPos.z, -4);
      lastBikePos = {
        x: toFinite(activeLayout.pickupPos.x, 0),
        y: toFinite(activeLayout.pickupPos.y, 0),
        z: furthestZ,
      };
    }
  }

  function triggerChallan() {
    if (runEnded || immunityTimer > 0) return null;
    const currentState = fsm?.getState?.();
    if (
      currentState === STATES.CHALLAN_CAUGHT
      || currentState === STATES.DELIVERY_DONE
      || currentState === STATES.SHIFT_OVER
    ) {
      return null;
    }

    const fine = Math.min(cash, CHALLAN_FINE);
    cash = Math.max(0, cash - fine);
    challanFinesPaid += fine;
    challansThisRun += 1;

    arrestProgress = 0;
    policeChase = false;
    wantedTimer = 0;
    wrongSideTimer = 0;
    shortcutEscapeTimer = 0;
    streak = 0;
    immunityTimer = IMMUNITY_SEC;

    const payload = {
      fine,
      cash,
      challansThisRun,
      immunityTimer,
    };
    emit('challan', payload);
    fsm?.transition?.(STATES.CHALLAN_CAUGHT, payload);
    return payload;
  }

  function triggerDelivery() {
    if (runEnded) return endResult;

    runEnded = true;
    completed = true;
    isShiftOver = false;
    policeChase = false;
    wantedTimer = 0;
    arrestProgress = 0;
    wrongSideTimer = 0;
    shortcutEscapeTimer = 0;

    const parTime = Math.max(1, toFinite(activeLevel.parTimeSec, 75));
    elapsedSec = Math.max(0.1, parTime - timerSec);

    let stars = 1;
    if (elapsedSec <= toFinite(activeLevel.star3TimeSec, 0) && meetsStar3Req(activeLevel.star3Req)) {
      stars = 3;
    } else if (elapsedSec <= toFinite(activeLevel.star2TimeSec, 0)) {
      stars = 2;
    }

    const baseReward = Math.max(0, Math.round(toFinite(activeLevel.baseReward, 0)));
    const remainingRatio = clamp(timerSec / parTime, 0, 1);
    const timeBonusEarned = Math.round(Math.max(0, toFinite(activeLevel.timeBonus, 0)) * remainingRatio);

    // Shortcut bonuses were credited live on entry; credit only remaining delivery rewards here.
    const deliveryPayout = baseReward + timeBonusEarned;
    cash = Math.max(0, cash + deliveryPayout);
    const rewardCash = baseReward + timeBonusEarned + shortcutBonusEarned;

    score += stars * 500 + Math.round(timerSec * 20);
    const firstClear = !Boolean(activeSave?.levelResults?.[String(activeLevel.id)]?.completed);

    endResult = {
      levelId: activeLevel.id,
      completed: true,
      stars,
      elapsedSec: round2(elapsedSec),
      score: Math.round(score),
      challans: challansThisRun,
      shortcutsTaken,
      bestStreak,
      rewardCash,
      baseReward,
      timeBonusEarned,
      shortcutBonusEarned,
      totalCash: Math.max(0, Math.floor(cash)),
      isShiftOver: false,
      firstClear,
    };

    emit('delivery_done', endResult);
    fsm?.transition?.(STATES.DELIVERY_DONE, endResult);
    return endResult;
  }

  function expireTimer() {
    if (runEnded) return endResult;

    timerSec = 0;
    elapsedSec = toFinite(activeLevel.parTimeSec, 75);
    runEnded = true;
    completed = false;
    isShiftOver = true;
    policeChase = false;
    wantedTimer = 0;
    arrestProgress = 0;

    endResult = {
      levelId: activeLevel.id,
      completed: false,
      stars: 0,
      elapsedSec: round2(elapsedSec),
      score: Math.round(score),
      challans: challansThisRun,
      shortcutsTaken,
      bestStreak,
      rewardCash: 0,
      baseReward: Math.max(0, Math.round(toFinite(activeLevel.baseReward, 0))),
      timeBonusEarned: 0,
      shortcutBonusEarned,
      totalCash: Math.max(0, Math.floor(cash)),
      isShiftOver: true,
    };

    emit('shift_over', endResult);
    fsm?.transition?.(STATES.SHIFT_OVER, endResult);
    return endResult;
  }

  function handleCollision(event) {
    if (!event || typeof event !== 'object') return false;
    if (runEnded) return false;
    const state = fsm?.getState?.();
    if (state !== STATES.PLAYING) return false;

    const type = event.type;
    if (type === 'coin_pickup') {
      const coinKey = event.id != null ? String(event.id) : `__coin_${(ephemeralCoinSeq += 1)}`;
      if (collectedCoinIds.has(coinKey)) return false;
      collectedCoinIds.add(coinKey);

      cash += COIN_PICKUP_VALUE;
      runBonusCash += COIN_PICKUP_VALUE;
      coinBonusEarned += COIN_PICKUP_VALUE;
      score += COIN_PICKUP_VALUE;
      emit('coin_pickup', {
        id: event.id ?? coinKey,
        value: COIN_PICKUP_VALUE,
        cash,
      });
      return true;
    }

    if (type === 'near_miss') {
      if (event.speed !== undefined && toFinite(event.speed, 0) <= NEAR_MISS_MIN_SPEED_MPS) {
        return false;
      }
      if (event.lateralDist !== undefined && toFinite(event.lateralDist, Infinity) > NEAR_MISS_LATERAL_M) {
        return false;
      }
      return awardNearMiss(event.id ?? null, {
        entityType: event.entityType ?? event.kind ?? 'vehicle',
      });
    }

    if (CRASH_TYPES.has(type)) {
      const impactSpeed = Math.max(0, toFinite(event.impactSpeed, 0));
      const hard = impactSpeed > HARD_CRASH_SPEED_MPS;
      const kind = event.kind ?? type;

      if (event.id != null) {
        nearMissIds.add(event.id);
      }

      wobbleTimer = Math.max(wobbleTimer, hard ? 0.6 : 0.35);
      if (hard) {
        hitstopTimer = Math.max(hitstopTimer, 0.08);
        crashCooldownTimer = Math.max(crashCooldownTimer, 0.5);
        streak = 0;
      }

      if (type === 'barricade' && activeLevel.policeProfile?.triggerOnBarricade !== false) {
        activatePoliceChase('barricade');
      }

      emit('crash', {
        type,
        kind,
        impactSpeed: round2(impactSpeed),
        hard,
        streak,
      });
      return true;
    }

    return false;
  }

  function handleHorn(bikePos) {
    hornPulseCount += 1;
    const pos = {
      x: toFinite(bikePos?.x, lastBikePos.x),
      y: toFinite(bikePos?.y, lastBikePos.y),
      z: toFinite(bikePos?.z, lastBikePos.z),
    };
    const radius = getHornRadius();
    const payload = {
      bikePos: pos,
      radius,
      count: hornPulseCount,
      hornLevel: upgrades.horn,
    };
    emit('horn', payload);
    return payload;
  }

  function step(dt, bikeState = {}, input = null) {
    if (!Number.isFinite(dt) || dt <= 0) return;

    const fsmState = fsm?.getState?.();
    if (fsmState === STATES.COUNTDOWN) {
      countdownSec = Math.max(0, countdownSec - dt);
      if (countdownSec <= 0) {
        fsm?.transition?.(STATES.PLAYING);
      }
      return;
    }

    if (fsmState !== STATES.PLAYING || runEnded) {
      return;
    }

    // Update timers
    if (hitstopTimer > 0) hitstopTimer = Math.max(0, hitstopTimer - dt);
    if (wobbleTimer > 0) wobbleTimer = Math.max(0, wobbleTimer - dt);
    if (crashCooldownTimer > 0) crashCooldownTimer = Math.max(0, crashCooldownTimer - dt);
    if (immunityTimer > 0) immunityTimer = Math.max(0, immunityTimer - dt);

    // Handle bike kinematics
    const bx = toFinite(bikeState?.x, lastBikePos.x);
    const by = toFinite(bikeState?.y, lastBikePos.y);
    const bz = toFinite(bikeState?.z, lastBikePos.z);
    const speed = Math.max(0, toFinite(bikeState?.speed, 0));
    lastBikePos = { x: bx, y: by, z: bz };
    lastSpeedMps = speed;

    // Forward distance score (player travels toward -Z)
    if (bz < furthestZ) {
      const gainedM = furthestZ - bz;
      score += gainedM;
      furthestZ = bz;
    }

    // Mission countdown timer
    timerSec = Math.max(0, timerSec - dt);
    elapsedSec = Math.max(0, toFinite(activeLevel.parTimeSec, 75) - timerSec);
    if (timerSec <= 0) {
      expireTimer();
      return;
    }

    // Handle horn input flag if passed directly
    if (input?.horn) {
      handleHorn(lastBikePos);
    }

    // Tang gali shortcut detection
    const matchedShortcut = findMatchingShortcut(activeLayout, bx, bz);
    if (matchedShortcut) {
      inShortcut = true;
      activeShortcutId = matchedShortcut.id;
      enterShortcut(matchedShortcut.id, matchedShortcut);
    } else if (bikeState?.inShortcut === true) {
      inShortcut = true;
      const scId = bikeState.shortcutId ?? 'manual_shortcut';
      activeShortcutId = scId;
      enterShortcut(scId, null);
    } else {
      inShortcut = false;
      activeShortcutId = null;
      shortcutEscapeTimer = 0;
    }

    // Near-miss proximity check
    checkNearbyNearMisses(bikeState);

    // Police trigger: wrong-side driving (ignored in tang gali shortcut & during immunity)
    if (bx < WRONG_SIDE_X_THRESHOLD && !inShortcut) {
      wrongSideTimer += dt;
      const wrongSideLimit = getWrongSideThreshold(activeLevel);
      if (wrongSideTimer >= wrongSideLimit) {
        activatePoliceChase('wrong_side');
      }
    } else {
      wrongSideTimer = inShortcut
        ? 0
        : Math.max(0, wrongSideTimer - dt * 1.5);
    }

    // Police trigger: high-speed watch / checkpoint pass
    const speedWatchMps = getSpeedWatchThreshold(activeLevel);
    if (
      speedWatchMps !== null
      && speed > speedWatchMps
      && (bikeState?.inSpeedTrap === true || isInSpeedCheckpoint(activeLayout, bz))
    ) {
      activatePoliceChase('speed_watch');
    }

    // Police trigger: armed checkpoint chunk crossing
    const armedChunk = activeLevel.policeProfile?.triggerAtChunk;
    if (Number.isInteger(armedChunk) && !triggeredArmedChunks.has(armedChunk)) {
      const armedChunkStartZ = -(armedChunk * CHUNK_LENGTH);
      if (bz <= armedChunkStartZ) {
        triggeredArmedChunks.add(armedChunk);
        activatePoliceChase('armed_checkpoint');
      }
    }

    // Wanted timer & arrest meter update
    const policeDistance = toFinite(bikeState?.policeDistance, Infinity);
    const policeCloseAndSlow = (
      policeChase
      && !inShortcut
      && immunityTimer <= 0
      && policeDistance <= ARREST_RADIUS_M
      && speed < ARREST_SLOW_SPEED_MPS
    );

    if (policeChase) {
      if (inShortcut) {
        shortcutEscapeTimer += dt;
        wantedTimer = Math.max(0, wantedTimer - dt * 4.0);
        if (shortcutEscapeTimer >= SHORTCUT_LOS_BREAK_SEC || wantedTimer <= 0) {
          clearPoliceChase('shortcut');
        }
      } else {
        shortcutEscapeTimer = 0;
        if (!policeCloseAndSlow) {
          wantedTimer = Math.max(0, wantedTimer - dt);
          if (wantedTimer <= 0) {
            clearPoliceChase('timeout');
          }
        }
      }
    }

    if (policeCloseAndSlow) {
      const fillSec = speed <= ARREST_STOPPED_SPEED_MPS
        ? ARREST_TIME_STOPPED_SEC
        : ARREST_TIME_SLOW_SEC;
      arrestProgress = Math.min(1, arrestProgress + dt / fillSec);
      if (arrestProgress >= 1) {
        triggerChallan();
        return;
      }
    } else {
      const decayRate = inShortcut ? 0.6 : policeChase ? 0.35 : 0.5;
      arrestProgress = Math.max(0, arrestProgress - dt * decayRate);
    }

    // Drop zone completion check
    const dropZ = getDropZ();
    if (bz <= dropZ + DROP_ZONE_PADDING_M) {
      triggerDelivery();
    }
  }

  function getHudSnapshot() {
    const { progressRatio, distanceRemainingM } = getProgressMetrics();
    return {
      fsmState: fsm?.getState?.() ?? STATES.MENU,
      levelId: activeLevel.id,
      levelSlug: activeLevel.slug,
      countdownSec: round2(countdownSec),
      timerSec: round2(timerSec),
      elapsedSec: round2(elapsedSec),
      cash: Math.max(0, Math.floor(cash)),
      runBonusCash: Math.round(runBonusCash),
      score: Math.round(score),
      streak,
      bestStreak,
      shortcutsTaken,
      inShortcut,
      policeChase,
      wantedTimer: round2(wantedTimer),
      arrestProgress: round2(arrestProgress),
      challansThisRun,
      immunityTimer: round2(immunityTimer),
      hornPulseCount,
      speedKmh: Math.round(lastSpeedMps * 3.6),
      progressRatio: round2(progressRatio),
      distanceRemainingM,
      pickupLabel: activeLayout?.pickupPos?.label ?? activeLevel.pickupLabel ?? 'Pickup',
      dropLabel: activeLayout?.dropPos?.label ?? activeLevel.dropLabel ?? 'Drop',
      activeWarning: getActiveWarning(),
    };
  }

  function getEndResult() {
    if (endResult) {
      return { ...endResult };
    }
    return {
      levelId: activeLevel.id,
      completed: false,
      stars: 0,
      elapsedSec: round2(elapsedSec),
      score: Math.round(score),
      challans: challansThisRun,
      shortcutsTaken,
      bestStreak,
      rewardCash: 0,
      baseReward: Math.max(0, Math.round(toFinite(activeLevel.baseReward, 0))),
      timeBonusEarned: 0,
      shortcutBonusEarned,
      totalCash: Math.max(0, Math.floor(cash)),
      isShiftOver,
    };
  }

  function getState() {
    return {
      fsmState: fsm?.getState?.() ?? STATES.MENU,
      levelId: activeLevel.id,
      levelSlug: activeLevel.slug,
      countdownSec: round2(countdownSec),
      timerSec: round2(timerSec),
      elapsedSec: round2(elapsedSec),
      runEnded,
      completed,
      isShiftOver,
      cash: Math.max(0, Math.floor(cash)),
      startCash,
      runBonusCash: Math.round(runBonusCash),
      shortcutBonusEarned,
      coinBonusEarned,
      nearMissBonusEarned,
      challanFinesPaid,
      score: Math.round(score),
      streak,
      bestStreak,
      shortcutsTaken,
      takenShortcutIds: [...takenShortcutIds],
      collectedCoinIds: [...collectedCoinIds],
      inShortcut,
      activeShortcutId,
      policeChase,
      wantedTimer: round2(wantedTimer),
      arrestProgress: round2(arrestProgress),
      challansThisRun,
      immunityTimer: round2(immunityTimer),
      wrongSideTimer: round2(wrongSideTimer),
      shortcutEscapeTimer: round2(shortcutEscapeTimer),
      hornPulseCount,
      hornRadius: getHornRadius(),
      hitstopTimer: round2(hitstopTimer),
      wobbleTimer: round2(wobbleTimer),
      crashCooldownTimer: round2(crashCooldownTimer),
      lastBikePos: { ...lastBikePos },
      speedMps: round2(lastSpeedMps),
      upgrades: { ...upgrades },
    };
  }

  return {
    reset,
    step,
    handleCollision,
    handleHorn,
    triggerChallan,
    triggerDelivery,
    expireTimer,
    setActiveLayout,
    getHudSnapshot,
    getEndResult,
    getState,
  };
}
