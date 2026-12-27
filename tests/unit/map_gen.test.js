import { describe, it, expect } from 'vitest';
import {
  LEVELS,
  CHUNK_LENGTH,
  ROAD_HALF_WIDTH,
  GALI_WIDTH,
  MIN_LANE_CLEARANCE,
  SPAWN_APRON_LENGTH,
  DROP_APRON_LENGTH,
  getLevelById,
} from '../../src/core/levels.js';
import {
  FACADE_STYLES,
  createSeededRng,
  generateLevelLayout,
  validateLevelLayout,
} from '../../src/core/map_gen.js';

describe('createSeededRng', () => {
  it('produces deterministic sequence in [0, 1) for the same seed', () => {
    const a = createSeededRng(104729);
    const b = createSeededRng(104729);
    const seqA = Array.from({ length: 20 }, () => a());
    const seqB = Array.from({ length: 20 }, () => b());

    expect(seqA).toEqual(seqB);
    for (const v of seqA) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('produces divergent sequences for different seeds and handles 0/string seeds', () => {
    const a = createSeededRng(111);
    const b = createSeededRng(222);
    const z = createSeededRng(0);
    const s1 = createSeededRng('kanpur-rush');
    const s2 = createSeededRng('kanpur-rush');

    expect(Array.from({ length: 8 }, () => a())).not.toEqual(
      Array.from({ length: 8 }, () => b()),
    );
    expect(z()).toBeGreaterThanOrEqual(0);
    expect(Array.from({ length: 6 }, () => s1())).toEqual(
      Array.from({ length: 6 }, () => s2()),
    );
  });

  it('exposes deterministic helper methods', () => {
    const rng = createSeededRng(42);
    const r = rng.range(10, 20);
    expect(r).toBeGreaterThanOrEqual(10);
    expect(r).toBeLessThan(20);

    const n = rng.int(1, 5);
    expect(Number.isInteger(n)).toBe(true);
    expect(n).toBeGreaterThanOrEqual(1);
    expect(n).toBeLessThanOrEqual(5);

    const items = ['a', 'b', 'c', 'd'];
    expect(items).toContain(rng.pick(items));
    const shuffled = rng.shuffle(items);
    expect(shuffled.slice().sort()).toEqual(items);
    expect(typeof rng.chance(0.5)).toBe('boolean');
    expect(typeof rng.getSeed()).toBe('number');
  });
});

describe('generateLevelLayout — determinism & structure', () => {
  it('produces byte-identical layouts for identical routeSeed', () => {
    const level = getLevelById(4);
    const layoutA = generateLevelLayout(level);
    const layoutB = generateLevelLayout(level);

    expect(JSON.stringify(layoutA)).toBe(JSON.stringify(layoutB));
  });

  it('produces distinct obstacle placements for different seeds', () => {
    const base = getLevelById(2);
    const layoutA = generateLevelLayout({ ...base, routeSeed: 1001 });
    const layoutB = generateLevelLayout({ ...base, routeSeed: 9009 });

    const coordsA = layoutA.obstacles.map((o) => `${o.type}:${o.x},${o.z}`);
    const coordsB = layoutB.obstacles.map((o) => `${o.type}:${o.x},${o.z}`);
    expect(coordsA).not.toEqual(coordsB);
  });

  it('passes validateLevelLayout for all 7 fixed Kanpur missions', () => {
    for (const level of LEVELS) {
      const layout = generateLevelLayout(level);
      const report = validateLevelLayout(layout);

      expect(report.issues, `Mission ${level.id} (${level.slug}) issues`).toEqual([]);
      expect(report.valid).toBe(true);

      // Required contract keys
      expect(layout.levelId).toBe(level.id);
      expect(layout.slug).toBe(level.slug);
      expect(layout.seed).toBe(level.routeSeed);
      expect(layout.lengthM).toBe(level.lengthM);
      expect(layout.pickupPos.z).toBe(-4);
      expect(layout.dropPos.z).toBe(-(level.lengthM - 8));

      // Chunk coordinate convention along -Z
      expect(layout.chunks.length).toBe(level.chunkSequence.length);
      layout.chunks.forEach((chunk, idx) => {
        expect(chunk.zStart).toBe(-idx * CHUNK_LENGTH);
        expect(chunk.zEnd).toBe(-(idx + 1) * CHUNK_LENGTH);
      });

      // Apron checks (explicit verification)
      for (const ob of layout.obstacles) {
        expect(ob.z + ob.length / 2).toBeLessThanOrEqual(-SPAWN_APRON_LENGTH);
        expect(ob.z - ob.length / 2).toBeGreaterThanOrEqual(-(layout.lengthM - DROP_APRON_LENGTH));
      }
      for (const an of layout.animals) {
        expect(an.z + an.length / 2).toBeLessThanOrEqual(-SPAWN_APRON_LENGTH);
        expect(an.z - an.length / 2).toBeGreaterThanOrEqual(-(layout.lengthM - DROP_APRON_LENGTH));
      }
    }
  });

  it('matches shortcut counts, geometry, and clear lane widths across all 7 missions', () => {
    for (const level of LEVELS) {
      const layout = generateLevelLayout(level);
      expect(layout.shortcuts.length).toBeGreaterThanOrEqual(level.shortcuts.length);
      expect(layout.shortcuts.length).toBe(level.shortcuts.length);

      for (const sc of layout.shortcuts) {
        expect([-1, 1]).toContain(sc.side);
        expect(sc.x).toBeCloseTo(sc.side * (ROAD_HALF_WIDTH + GALI_WIDTH / 2), 2);
        expect(sc.width).toBe(GALI_WIDTH);
        expect(sc.width).toBeGreaterThanOrEqual(MIN_LANE_CLEARANCE);
        expect(sc.zEntry).toBeGreaterThan(sc.zExit);
        expect(sc.zEntry - sc.zExit).toBeCloseTo(46, 0);
        expect(sc.labelHi.length).toBeGreaterThan(0);
        expect(sc.timeBonusHint).toBeGreaterThan(0);
      }
    }
  });

  it('scales obstacles, animals, traffic, and police counts authentically per mission config', () => {
    for (const level of LEVELS) {
      const layout = generateLevelLayout(level);
      const countObs = (type) => layout.obstacles.filter((o) => o.type === type).length;
      const countAni = (type) => layout.animals.filter((a) => a.type === type).length;
      const countVeh = (type) => layout.trafficSpawns.filter((v) => v.type === type).length;

      expect(countObs('barricade')).toBe(level.hurdles.barricades);
      expect(countObs('sabzi_thela')).toBe(level.hurdles.sabziThela);
      expect(countObs('pothole')).toBe(level.hurdles.potholes);
      expect(countObs('speed_breaker')).toBe(level.hurdles.speedBreakers);

      expect(countAni('gaay')).toBe(level.hurdles.gaay);
      expect(countAni('kutta')).toBe(level.hurdles.kutta);
      expect(countAni('traffic_cop')).toBe(level.hurdles.trafficCops);

      expect(countVeh('truck')).toBe(level.hurdles.trucks);
      expect(countVeh('bus')).toBe(level.hurdles.buses);
      expect(countVeh('shohda')).toBe(level.hurdles.shohda);
      expect(countVeh('police')).toBe(level.policeProfile.patrolBikes);

      // Ambient autos + e-rickshaws always present
      expect(countVeh('auto') + countVeh('erickshaw')).toBeGreaterThanOrEqual(2);
    }
  });

  it('guarantees passability across many arbitrary seeds on heaviest missions (L6 & L7)', () => {
    for (const levelId of [6, 7]) {
      const base = getLevelById(levelId);
      for (let seed = 1; seed <= 20; seed += 1) {
        const layout = generateLevelLayout({ ...base, routeSeed: seed * 7919 });
        const report = validateLevelLayout(layout);
        expect(report.valid, `L${levelId} seed=${seed * 7919}: ${report.issues.join('; ')}`).toBe(true);
      }
    }
  });
});

describe('WFC facade adjacency solver', () => {
  it('never places identical adjacent facade colors on the same side across all 7 missions', () => {
    const validSet = new Set(FACADE_STYLES);

    for (const level of LEVELS) {
      const layout = generateLevelLayout(level);
      expect(layout.facadeSlots.length).toBeGreaterThan(0);

      for (const side of [-1, 1]) {
        const sideBuildings = layout.facadeSlots
          .filter((slot) => slot.side === side && !slot.openRiverfront)
          .sort((a, b) => b.z - a.z);

        expect(sideBuildings.length).toBeGreaterThan(0);

        for (let i = 0; i < sideBuildings.length; i += 1) {
          const cur = sideBuildings[i];
          expect(validSet.has(cur.style)).toBe(true);
          if (i > 0) {
            expect(cur.style, `L${level.id} side=${side} idx=${i}`).not.toBe(sideBuildings[i - 1].style);
          }
          if (i >= 2) {
            const threeSameFloors = cur.floors === sideBuildings[i - 1].floors
              && cur.floors === sideBuildings[i - 2].floors;
            expect(threeSameFloors, `L${level.id} side=${side} triple same height`).toBe(false);
          }
        }
      }
    }
  });

  it('guarantees heritage wall accents in civil_lines_blockade', () => {
    const civilLines = getLevelById('civil_lines_blockade');
    const layout = generateLevelLayout(civilLines);
    const buildings = layout.facadeSlots.filter((s) => !s.openRiverfront);
    const heritageCount = buildings.filter((s) => s.hasHeritageWall).length;

    expect(buildings.length).toBeGreaterThan(0);
    expect(heritageCount).toBe(buildings.length);
  });

  it('keeps bridge_span chunks open riverfront in bithoor_bridge_dash', () => {
    const bithoor = getLevelById('bithoor_bridge_dash');
    const layout = generateLevelLayout(bithoor);
    const bridgeChunkIndices = new Set(
      layout.chunks.filter((c) => c.type === 'bridge_span').map((c) => c.index),
    );
    expect(bridgeChunkIndices.size).toBeGreaterThan(0);

    const bridgeSlots = layout.facadeSlots.filter((s) => bridgeChunkIndices.has(s.chunkIndex));
    expect(bridgeSlots.length).toBeGreaterThan(0);
    for (const slot of bridgeSlots) {
      expect(slot.openRiverfront).toBe(true);
      expect(slot.style).toBeNull();
      expect(slot.floors).toBe(0);
      expect(slot.height).toBe(0);
    }
  });
});

describe('validateLevelLayout — fault injection', () => {
  it('catches road completely blocked across all lanes in a 6m band', () => {
    const layout = structuredClone(generateLevelLayout(getLevelById(1)));
    layout.obstacles.push(
      { id: 'block_L', type: 'barricade', chunkIndex: 2, x: -5, y: 0, z: -150, width: 5.5, length: 1.0, height: 1, blocking: true },
      { id: 'block_C', type: 'barricade', chunkIndex: 2, x: 0, y: 0, z: -150, width: 5.5, length: 1.0, height: 1, blocking: true },
      { id: 'block_R', type: 'barricade', chunkIndex: 2, x: 5, y: 0, z: -150, width: 5.5, length: 1.0, height: 1, blocking: true },
    );

    const report = validateLevelLayout(layout);
    expect(report.valid).toBe(false);
    expect(report.issues.some((m) => m.includes('blocked main road band'))).toBe(true);
  });

  it('catches obstacle placed inside spawn apron (first 18m)', () => {
    const layout = structuredClone(generateLevelLayout(getLevelById(1)));
    layout.obstacles.push({
      id: 'bad_spawn_obs',
      type: 'sabzi_thela',
      chunkIndex: 0,
      x: 4,
      y: 0,
      z: -10,
      width: 1.9,
      length: 2.8,
      height: 1.65,
      blocking: true,
    });

    const report = validateLevelLayout(layout);
    expect(report.valid).toBe(false);
    expect(report.issues.some((m) => m.includes('spawn apron'))).toBe(true);
  });

  it('catches obstacle placed inside drop apron (last 18m)', () => {
    const layout = structuredClone(generateLevelLayout(getLevelById(1)));
    layout.obstacles.push({
      id: 'bad_drop_obs',
      type: 'barricade',
      chunkIndex: layout.chunks.length - 1,
      x: -2,
      y: 0,
      z: -(layout.lengthM - 8),
      width: 2.6,
      length: 0.9,
      height: 1.05,
      blocking: true,
    });

    const report = validateLevelLayout(layout);
    expect(report.valid).toBe(false);
    expect(report.issues.some((m) => m.includes('drop apron'))).toBe(true);
  });

  it('catches obstacle placed inside a tang gali shortcut lane', () => {
    const layout = structuredClone(generateLevelLayout(getLevelById(1)));
    const sc = layout.shortcuts[0];
    layout.obstacles.push({
      id: 'bad_gali_obs',
      type: 'sabzi_thela',
      chunkIndex: sc.chunkIndex,
      x: sc.x,
      y: 0,
      z: (sc.zEntry + sc.zExit) / 2,
      width: 1.8,
      length: 2.4,
      height: 1.6,
      blocking: true,
    });

    const report = validateLevelLayout(layout);
    expect(report.valid).toBe(false);
    expect(report.issues.some((m) => m.includes('shortcut lane'))).toBe(true);
  });

  it('catches NaN coordinates and invalid chunk/shortcut bounds', () => {
    const layout = structuredClone(generateLevelLayout(getLevelById(1)));
    layout.obstacles[0].x = Number.NaN;
    layout.chunks[0].type = 'bazaar_wide';
    layout.shortcuts[0].width = 1.5;
    layout.shortcuts[0].zEntry = -300;
    layout.shortcuts[0].zExit = -100;

    const report = validateLevelLayout(layout);
    expect(report.valid).toBe(false);
    expect(report.issues.some((m) => m.includes('non-finite'))).toBe(true);
    expect(report.issues.some((m) => m.includes('start_depot'))).toBe(true);
    expect(report.issues.some((m) => m.includes('MIN_LANE_CLEARANCE'))).toBe(true);
    expect(report.issues.some((m) => m.includes('zEntry > zExit'))).toBe(true);
  });
});
