import { describe, expect, it, vi } from 'vitest';
import { createGameFSM, STATES } from '../../src/core/fsm.js';
import { CHALLAN_FINE, CHUNK_LENGTH, getLevelById } from '../../src/core/levels.js';
import { generateLevelLayout } from '../../src/core/map_gen.js';
import {
  ARREST_RADIUS_M,
  BASE_HORN_RADIUS,
  COIN_PICKUP_VALUE,
  COUNTDOWN_SEC,
  IMMUNITY_SEC,
  createGameplaySystem,
  getPursuitSlot,
} from '../../src/systems/gameplay.js';

function createPlayingHarness(levelId = 1, saveOverrides = {}, withLayout = false) {
  const level = getLevelById(levelId);
  const fsm = createGameFSM(STATES.COUNTDOWN);
  const events = [];
  const onEvent = vi.fn((type, payload) => events.push({ type, payload }));
  const save = {
    coins: 1000,
    upgrades: { engine: 0, nitro: 0, brakes: 0, horn: 0 },
    levelResults: {},
    ...saveOverrides,
  };
  const system = createGameplaySystem({ fsm, level, save, onEvent });
  const layout = withLayout ? generateLevelLayout(level) : null;
  if (layout) {
    system.setActiveLayout(layout);
  }
  fsm.transition(STATES.PLAYING);
  return { level, fsm, events, onEvent, save, system, layout };
}

describe('createGameplaySystem — mission loop & timer', () => {
  it('counts down from 3.0s in COUNTDOWN and transitions to PLAYING', () => {
    const level = getLevelById(1);
    const fsm = createGameFSM(STATES.COUNTDOWN);
    const system = createGameplaySystem({ fsm, level, save: { coins: 500 } });

    expect(system.getHudSnapshot().countdownSec).toBe(COUNTDOWN_SEC);
    system.step(1.5, { x: 0, z: -4, speed: 0 });
    expect(fsm.getState()).toBe(STATES.COUNTDOWN);
    expect(system.getHudSnapshot().timerSec).toBe(level.parTimeSec);

    system.step(1.5, { x: 0, z: -4, speed: 0 });
    expect(fsm.getState()).toBe(STATES.PLAYING);
    expect(system.getHudSnapshot().countdownSec).toBe(0);
  });

  it('ticks timer in PLAYING, freezes in PAUSED, and emits SHIFT_OVER once at 0', () => {
    const { level, fsm, events, system } = createPlayingHarness(1);

    system.step(10, { x: 0, z: -50, speed: 12 });
    expect(system.getHudSnapshot().timerSec).toBe(level.parTimeSec - 10);
    expect(system.getHudSnapshot().elapsedSec).toBe(10);

    // Pause freezes mission timer
    fsm.transition(STATES.PAUSED);
    system.step(20, { x: 0, z: -50, speed: 0 });
    expect(system.getHudSnapshot().timerSec).toBe(level.parTimeSec - 10);

    // Resume and expire timer
    fsm.transition(STATES.PLAYING);
    system.step(level.parTimeSec, { x: 0, z: -100, speed: 10 });
    expect(fsm.getState()).toBe(STATES.SHIFT_OVER);
    expect(system.getHudSnapshot().timerSec).toBe(0);
    expect(system.getEndResult().isShiftOver).toBe(true);
    expect(system.getEndResult().completed).toBe(false);
    expect(system.getEndResult().stars).toBe(0);

    // Extra ticks / explicit expireTimer do not duplicate shift_over
    system.step(5, { x: 0, z: -100, speed: 0 });
    system.expireTimer();
    const shiftOverEvents = events.filter((e) => e.type === 'shift_over');
    expect(shiftOverEvents).toHaveLength(1);
  });
});

describe('createGameplaySystem — police chase, arrest & anti-soft-lock challan', () => {
  it('triggers police chase on barricade collision', () => {
    const { events, system } = createPlayingHarness(1);

    system.handleCollision({ type: 'barricade', impactSpeed: 10 });
    const hud = system.getHudSnapshot();
    expect(hud.policeChase).toBe(true);
    expect(hud.wantedTimer).toBeGreaterThan(0);
    expect(hud.activeWarning).toBe('police_chase');
    expect(events.some((e) => e.type === 'police_chase' && e.payload.reason === 'barricade')).toBe(true);
  });

  it('triggers police chase on sustained wrong-side driving (and decays on right side)', () => {
    const { level, system } = createPlayingHarness(1);
    const threshold = level.policeProfile.triggerWrongSideSec; // 3.0s on L1

    system.step(threshold - 0.5, { x: -3.0, z: -30, speed: 14 });
    expect(system.getHudSnapshot().policeChase).toBe(false);

    // Recover slightly on legal right lane
    system.step(0.5, { x: 2.0, z: -40, speed: 14 });
    expect(system.getHudSnapshot().policeChase).toBe(false);

    // Stay wrong-side long enough to trigger
    system.step(threshold, { x: -3.0, z: -60, speed: 14 });
    expect(system.getHudSnapshot().policeChase).toBe(true);
  });

  it('triggers police chase faster on higher level wrong-side driving (L5 = 2.0s)', () => {
    const { system } = createPlayingHarness(5);
    system.step(2.0, { x: -2.5, z: -30, speed: 14 });
    expect(system.getHudSnapshot().policeChase).toBe(true);
  });

  it('triggers police chase on high-speed watch (triggerSpeedMps on L4) and armed checkpoint (L5 chunk 3)', () => {
    const l4 = createPlayingHarness(4, {}, true);
    const cp = l4.layout.checkpoints[0];
    l4.system.step(0.2, { x: 1.5, z: cp.z, speed: 28 });
    expect(l4.system.getHudSnapshot().policeChase).toBe(true);

    const l5 = createPlayingHarness(5);
    l5.system.step(0.2, { x: 1.5, z: -(3 * CHUNK_LENGTH), speed: 14 });
    expect(l5.system.getHudSnapshot().policeChase).toBe(true);
  });

  it('fills arrest meter in 1.8s moving slowly and 0.8s stopped, then deducts exact ₹500', () => {
    // Slow-moving arrest (1.8s)
    const slow = createPlayingHarness(2, { coins: 1200 });
    slow.system.handleCollision({ type: 'barricade', impactSpeed: 10 });
    slow.system.step(0.9, { x: 1, z: -50, speed: 3.0, policeDistance: 4.0 });
    expect(slow.system.getHudSnapshot().arrestProgress).toBeCloseTo(0.5, 2);
    expect(slow.fsm.getState()).toBe(STATES.PLAYING);
    slow.system.step(0.95, { x: 1, z: -52, speed: 3.0, policeDistance: 4.0 });
    expect(slow.fsm.getState()).toBe(STATES.CHALLAN_CAUGHT);
    expect(slow.system.getHudSnapshot().cash).toBe(1200 - CHALLAN_FINE);
    expect(slow.system.getHudSnapshot().challansThisRun).toBe(1);
    expect(slow.system.getHudSnapshot().immunityTimer).toBe(IMMUNITY_SEC);

    // Stopped arrest (0.8s)
    const stopped = createPlayingHarness(2, { coins: 800 });
    stopped.system.handleCollision({ type: 'barricade', impactSpeed: 9 });
    stopped.system.step(0.4, { x: 1, z: -50, speed: 0, policeDistance: 3.5 });
    expect(stopped.system.getHudSnapshot().arrestProgress).toBeCloseTo(0.5, 2);
    stopped.system.step(0.45, { x: 1, z: -50, speed: 0, policeDistance: 3.5 });
    expect(stopped.fsm.getState()).toBe(STATES.CHALLAN_CAUGHT);
    expect(stopped.system.getHudSnapshot().cash).toBe(300);

    // Decays when escaping/speeding away
    const escape = createPlayingHarness(2, { coins: 800 });
    escape.system.handleCollision({ type: 'barricade', impactSpeed: 9 });
    escape.system.step(0.4, { x: 1, z: -50, speed: 0, policeDistance: 3.5 });
    const peakArrest = escape.system.getHudSnapshot().arrestProgress;
    escape.system.step(0.5, { x: 1, z: -65, speed: 20, policeDistance: 12 });
    expect(escape.system.getHudSnapshot().arrestProgress).toBeLessThan(peakArrest);
  });

  it('clamps low/zero cash challan strictly >= 0 (cash = 120 -> 0)', () => {
    const low = createPlayingHarness(1, { coins: 120 });
    const res1 = low.system.triggerChallan();
    expect(res1.fine).toBe(120);
    expect(res1.cash).toBe(0);
    expect(low.system.getHudSnapshot().cash).toBe(0);

    // Second challan after immunity expires at zero cash deducts 0 and never goes negative
    low.fsm.transition(STATES.PLAYING);
    low.system.step(IMMUNITY_SEC, { x: 1, z: -20, speed: 10 });
    const res2 = low.system.triggerChallan();
    expect(res2.fine).toBe(0);
    expect(res2.cash).toBe(0);
    expect(low.system.getHudSnapshot().cash).toBe(0);
    expect(low.system.getEndResult().totalCash).toBe(0);
  });

  it('rejects triggerChallan() inside the 4.0s anti-soft-lock immunity window (T3-05)', () => {
    const { fsm, events, system } = createPlayingHarness(1, { coins: 1500 });
    const first = system.triggerChallan();
    expect(first).not.toBeNull();
    expect(first.fine).toBe(CHALLAN_FINE);
    expect(fsm.getState()).toBe(STATES.CHALLAN_CAUGHT);
    expect(system.getHudSnapshot().cash).toBe(1000);
    expect(system.getHudSnapshot().challansThisRun).toBe(1);

    // Dismiss back to PLAYING and immediately attempt a second challan inside immunity
    fsm.transition(STATES.PLAYING);
    expect(system.triggerChallan()).toBeNull();
    expect(fsm.getState()).toBe(STATES.PLAYING);
    expect(system.getHudSnapshot().cash).toBe(1000);
    expect(system.getHudSnapshot().challansThisRun).toBe(1);

    // Still blocked near the end of the 4.0s immunity window
    system.step(IMMUNITY_SEC - 0.5, { x: 1.0, z: -40, speed: 10 });
    expect(system.getHudSnapshot().immunityTimer).toBeCloseTo(0.5, 2);
    expect(system.triggerChallan()).toBeNull();
    expect(system.getHudSnapshot().cash).toBe(1000);
    expect(system.getHudSnapshot().challansThisRun).toBe(1);
    expect(events.filter((e) => e.type === 'challan')).toHaveLength(1);

    // Allowed again once immunity expires
    system.step(0.6, { x: 1.0, z: -46, speed: 10 });
    expect(system.getHudSnapshot().immunityTimer).toBe(0);
    const second = system.triggerChallan();
    expect(second).not.toBeNull();
    expect(second.fine).toBe(CHALLAN_FINE);
    expect(system.getHudSnapshot().cash).toBe(500);
    expect(system.getHudSnapshot().challansThisRun).toBe(2);
    expect(events.filter((e) => e.type === 'challan')).toHaveLength(2);
  });

  it('enforces 4.0s anti-soft-lock immunity after challan', () => {
    const { fsm, system } = createPlayingHarness(5, { coins: 1500 });
    system.triggerChallan();
    expect(fsm.getState()).toBe(STATES.CHALLAN_CAUGHT);

    fsm.transition(STATES.PLAYING);
    expect(system.getHudSnapshot().immunityTimer).toBe(4.0);

    // During immunity, barricade & wrong-side & armed checkpoint do NOT trigger chase
    system.handleCollision({ type: 'barricade', impactSpeed: 12 });
    system.step(3.5, { x: -4.0, z: -(3 * CHUNK_LENGTH), speed: 0, policeDistance: 2.0 });
    expect(system.getHudSnapshot().policeChase).toBe(false);
    expect(system.getHudSnapshot().arrestProgress).toBe(0);
    expect(fsm.getState()).toBe(STATES.PLAYING);
    expect(system.getHudSnapshot().immunityTimer).toBeCloseTo(0.5, 2);

    // After immunity expires, chase triggers again normally
    system.step(0.6, { x: 1.0, z: -200, speed: 10 });
    expect(system.getHudSnapshot().immunityTimer).toBe(0);
    system.handleCollision({ type: 'barricade', impactSpeed: 10 });
    expect(system.getHudSnapshot().policeChase).toBe(true);
  });
});

describe('createGameplaySystem — tang gali shortcuts & police LOS break', () => {
  it('awards shortcut bonus once per unique ID using layout bounds and breaks police LOS', () => {
    const { level, events, system, layout } = createPlayingHarness(1, { coins: 500 }, true);
    const sc = layout.shortcuts[0];
    const midZ = (sc.zEntry + sc.zExit) / 2;

    // Trigger police chase first
    system.handleCollision({ type: 'barricade', impactSpeed: 10 });
    const initialWanted = system.getHudSnapshot().wantedTimer;
    expect(system.getHudSnapshot().policeChase).toBe(true);

    // Enter shortcut corridor
    system.step(0.2, { x: sc.x, z: midZ, speed: 15 });
    expect(system.getHudSnapshot().inShortcut).toBe(true);
    expect(system.getHudSnapshot().shortcutsTaken).toBe(1);
    expect(system.getHudSnapshot().cash).toBe(500 + level.shortcutBonus);
    expect(system.getHudSnapshot().wantedTimer).toBeLessThan(initialWanted - 4);
    expect(events.filter((e) => e.type === 'shortcut')).toHaveLength(1);

    // Staying inside does NOT double-award shortcut bonus
    system.step(0.5, { x: sc.x, z: midZ - 5, speed: 15 });
    expect(system.getHudSnapshot().shortcutsTaken).toBe(1);
    expect(system.getHudSnapshot().cash).toBe(500 + level.shortcutBonus);

    // Wrong-side driving inside a left-side tang gali does NOT trigger wrong-side timer
    expect(system.getState().wrongSideTimer).toBe(0);

    // Remaining >= 2.0s breaks police chase completely
    system.step(1.6, { x: sc.x, z: midZ - 10, speed: 15 });
    expect(system.getHudSnapshot().policeChase).toBe(false);
    expect(system.getHudSnapshot().wantedTimer).toBe(0);
    expect(events.some((e) => e.type === 'police_escaped' && e.payload.via === 'shortcut')).toBe(true);
  });
});

describe('createGameplaySystem — delivery completion & star rules', () => {
  it('awards 3★ when fast with 0 challans, 2★ if challan occurred (maxChallans: 0), 1★ if slow', () => {
    // 3★ on Level 1 (par 75, 2★ 58, 3★ 42, maxChallans: 0)
    const run3 = createPlayingHarness(1, { coins: 500 }, true);
    run3.system.step(30, { x: 1, z: -300, speed: 20 });
    // Enter drop zone (dropPos.z + 6)
    run3.system.step(0.1, { x: 0, z: run3.layout.dropPos.z + 4, speed: 15 });
    expect(run3.fsm.getState()).toBe(STATES.DELIVERY_DONE);
    const res3 = run3.system.getEndResult();
    expect(res3.completed).toBe(true);
    expect(res3.stars).toBe(3);
    expect(res3.firstClear).toBe(true);
    expect(res3.baseReward).toBe(run3.level.baseReward);
    expect(res3.timeBonusEarned).toBeGreaterThan(0);
    expect(res3.totalCash).toBe(500 + res3.rewardCash);

    // 2★ when fast enough for 3★ but got 1 challan (violates maxChallans: 0)
    const runChallan = createPlayingHarness(1, { coins: 1000 });
    runChallan.system.step(25, { x: 1, z: -300, speed: 20 });
    runChallan.system.triggerChallan();
    runChallan.fsm.transition(STATES.PLAYING);
    const resChallan = runChallan.system.triggerDelivery();
    expect(resChallan.stars).toBe(2);
    expect(resChallan.challans).toBe(1);
    expect(resChallan.totalCash).toBe(1000 - CHALLAN_FINE + resChallan.rewardCash);

    // 1★ when slower than star2TimeSec
    const run1 = createPlayingHarness(1, { coins: 500 });
    run1.system.step(65, { x: 1, z: -500, speed: 10 });
    const res1 = run1.system.triggerDelivery();
    expect(res1.stars).toBe(1);
  });

  it('enforces minShortcuts on Level 3 for 3★ and avoids double-counting shortcut cash', () => {
    const noCut = createPlayingHarness(3, { coins: 200 });
    noCut.system.step(40, { x: 1, z: -500, speed: 20 });
    const rNoCut = noCut.system.triggerDelivery();
    expect(rNoCut.stars).toBe(2);

    const withCut = createPlayingHarness(3, { coins: 200 }, true);
    const sc = withCut.layout.shortcuts[0];
    withCut.system.step(40, { x: sc.x, z: (sc.zEntry + sc.zExit) / 2, speed: 20 });
    const rWithCut = withCut.system.triggerDelivery();
    expect(rWithCut.stars).toBe(3);
    expect(rWithCut.shortcutBonusEarned).toBe(sc.bonus);
    expect(rWithCut.totalCash).toBe(200 + rWithCut.rewardCash);
  });

  it('enforces minStreak on Level 4 for 3★', () => {
    const noStreak = createPlayingHarness(4, { coins: 200 });
    noStreak.system.step(45, { x: 1, z: -500, speed: 20 });
    expect(noStreak.system.triggerDelivery().stars).toBe(2);

    const withStreak = createPlayingHarness(4, { coins: 200 });
    withStreak.system.handleCollision({ type: 'near_miss', id: 'v1', speed: 18, lateralDist: 1.5 });
    withStreak.system.handleCollision({ type: 'near_miss', id: 'v2', speed: 18, lateralDist: 1.8 });
    withStreak.system.handleCollision({ type: 'near_miss', id: 'v3', speed: 18, lateralDist: 2.0 });
    withStreak.system.step(45, { x: 1, z: -500, speed: 20 });
    expect(withStreak.system.triggerDelivery().stars).toBe(3);
  });

  it('clears active police chase state on DELIVERY_DONE (T3-12)', () => {
    const { fsm, system } = createPlayingHarness(1, { coins: 900 });
    system.handleCollision({ type: 'barricade', impactSpeed: 14 });
    // Build partial arrest progress and wrong-side timer before delivery completes
    system.step(0.35, { x: -2.5, z: -100, speed: 2.0, policeDistance: 3.0 });
    const during = system.getState();
    expect(during.policeChase).toBe(true);
    expect(during.wantedTimer).toBeGreaterThan(0);
    expect(during.arrestProgress).toBeGreaterThan(0);
    expect(during.wrongSideTimer).toBeGreaterThan(0);

    system.triggerDelivery();
    expect(fsm.getState()).toBe(STATES.DELIVERY_DONE);

    const after = system.getState();
    expect(after.policeChase).toBe(false);
    expect(after.wantedTimer).toBe(0);
    expect(after.arrestProgress).toBe(0);
    expect(after.wrongSideTimer).toBe(0);
    expect(after.shortcutEscapeTimer).toBe(0);

    const hud = system.getHudSnapshot();
    expect(hud.policeChase).toBe(false);
    expect(hud.wantedTimer).toBe(0);
    expect(hud.arrestProgress).toBe(0);
  });
});

describe('createGameplaySystem — coins, horn upgrades, near-miss combo & crash reset', () => {
  it('awards +₹50 once per unique coin ID', () => {
    const { system } = createPlayingHarness(1, { coins: 100 });
    expect(system.handleCollision({ type: 'coin_pickup', id: 'c1' })).toBe(true);
    expect(system.handleCollision({ type: 'coin_pickup', id: 'c1' })).toBe(false);
    expect(system.handleCollision({ type: 'coin_pickup', id: 'c2' })).toBe(true);
    expect(system.getHudSnapshot().cash).toBe(100 + COIN_PICKUP_VALUE * 2);
  });

  it('increments hornPulseCount and scales horn radius with upgrades.horn', () => {
    const base = createPlayingHarness(1, { upgrades: { engine: 0, nitro: 0, brakes: 0, horn: 0 } });
    const h0 = base.system.handleHorn({ x: 1, y: 0, z: -10 });
    expect(h0.radius).toBe(BASE_HORN_RADIUS);
    expect(base.system.getHudSnapshot().hornPulseCount).toBe(1);

    const maxed = createPlayingHarness(1, { upgrades: { engine: 0, nitro: 0, brakes: 0, horn: 3 } });
    const h3 = maxed.system.handleHorn({ x: 2, y: 0, z: -20 });
    expect(h3.radius).toBe(BASE_HORN_RADIUS + 3 * 4.5);
    maxed.system.handleHorn({ x: 2, y: 0, z: -25 });
    expect(maxed.system.getHudSnapshot().hornPulseCount).toBe(2);
    expect(maxed.events.filter((e) => e.type === 'horn')).toHaveLength(2);
  });

  it('stacks near-miss combo up to 5x (+₹25 * min(streak,5)) and resets on hard crash', () => {
    const { events, system } = createPlayingHarness(1, { coins: 0 });

    // Too slow -> ignored
    expect(system.handleCollision({ type: 'near_miss', id: 'slow', speed: 8, lateralDist: 1.5 })).toBe(false);

    // 6 consecutive near-misses via proximity scan
    for (let i = 1; i <= 6; i += 1) {
      system.step(0.1, {
        x: 0,
        z: -20 * i,
        speed: 16,
        nearbyEntities: [{ id: `auto_${i}`, x: 2.0, z: -20 * i, type: 'auto' }],
      });
    }

    // Bonus sum: 25 + 50 + 75 + 100 + 125 + 125 = 500
    expect(system.getHudSnapshot().streak).toBe(6);
    expect(system.getHudSnapshot().bestStreak).toBe(6);
    expect(system.getHudSnapshot().cash).toBe(500);
    expect(events.filter((e) => e.type === 'near_miss')).toHaveLength(6);

    // Soft bump (< 8 m/s) preserves streak
    system.handleCollision({ type: 'pothole', impactSpeed: 5 });
    expect(system.getHudSnapshot().streak).toBe(6);

    // Hard crash (> 8 m/s) resets streak while keeping bestStreak
    system.handleCollision({ type: 'vehicle', impactSpeed: 12 });
    expect(system.getHudSnapshot().streak).toBe(0);
    expect(system.getHudSnapshot().bestStreak).toBe(6);
    expect(system.getState().hitstopTimer).toBeGreaterThan(0);
  });

  it('returns cleanly serializable HUD, end result, and full state objects and supports reset()', () => {
    const { system } = createPlayingHarness(1, { coins: 400 }, true);
    system.step(2, { x: 1, z: -40, speed: 15 });

    const hud = system.getHudSnapshot();
    const res = system.getEndResult();
    const full = system.getState();

    expect(() => JSON.stringify(hud)).not.toThrow();
    expect(() => JSON.stringify(res)).not.toThrow();
    expect(() => JSON.stringify(full)).not.toThrow();
    expect(hud.progressRatio).toBeGreaterThan(0);
    expect(hud.distanceRemainingM).toBeGreaterThan(0);
    expect(hud.speedKmh).toBe(54);

    // Reset switches level & save cleanly and clears stale L1 layout
    const l2 = getLevelById(2);
    system.reset(l2, { coins: 900, upgrades: { horn: 2 } });
    expect(system.getHudSnapshot().levelId).toBe(2);
    expect(system.getHudSnapshot().cash).toBe(900);
    expect(system.getHudSnapshot().timerSec).toBe(l2.parTimeSec);
    expect(system.getHudSnapshot().dropLabel).toBe(l2.dropLabel);
    expect(system.getState().hornRadius).toBe(BASE_HORN_RADIUS + 2 * 4.5);
  });
});

describe('getPursuitSlot — police can actually reach the player', () => {
  const distance = (index, speed) => {
    const slot = getPursuitSlot(index, speed);
    return Math.hypot(slot.x, slot.z);
  };

  it('closes inside the arrest radius when the player is slow, and trails outside it at speed', () => {
    for (const index of [0, 1]) {
      expect(distance(index, 2)).toBeLessThan(ARREST_RADIUS_M);
      expect(distance(index, 20)).toBeGreaterThan(ARREST_RADIUS_M);
    }
  });
});
