import { describe, it, expect } from 'vitest';
import {
  LEVELS,
  BIKE_SPECS,
  UPGRADE_SPECS,
  CHALLAN_FINE,
  CHUNK_LENGTH,
  ROAD_HALF_WIDTH,
  GALI_WIDTH,
  getLevelById,
  getUpgradeCost,
} from '../../src/core/levels.js';

const VALID_CHUNKS = new Set([
  'start_depot',
  'bazaar_wide',
  'tang_gali_split',
  'checkpoint_barricade',
  'chauraha_busy',
  'truck_jam',
  'bridge_span',
  'drop_gate',
]);

describe('levels.js', () => {
  it('exposes locked Kanpur Rush constants', () => {
    expect(CHALLAN_FINE).toBe(500);
    expect(CHUNK_LENGTH).toBe(60);
    expect(ROAD_HALF_WIDTH).toBe(7.5);
    expect(GALI_WIDTH).toBeGreaterThanOrEqual(2.8);
  });

  it('defines exactly 7 missions with unique IDs and slugs', () => {
    expect(LEVELS).toHaveLength(7);
    const ids = new Set(LEVELS.map((l) => l.id));
    const slugs = new Set(LEVELS.map((l) => l.slug));
    expect(ids.size).toBe(7);
    expect(slugs.size).toBe(7);
    expect([...ids]).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('validates every mission chunkSequence, timing, shortcuts, and rewards', () => {
    for (const lvl of LEVELS) {
      expect(lvl.chunkSequence.length).toBeGreaterThanOrEqual(10);
      expect(lvl.chunkSequence[0]).toBe('start_depot');
      expect(lvl.chunkSequence[lvl.chunkSequence.length - 1]).toBe('drop_gate');
      expect(lvl.lengthM).toBe(lvl.chunkSequence.length * CHUNK_LENGTH);

      for (const chunk of lvl.chunkSequence) {
        expect(VALID_CHUNKS.has(chunk)).toBe(true);
      }

      const galiChunks = lvl.chunkSequence.filter((c) => c === 'tang_gali_split').length;
      expect(lvl.shortcuts.length).toBe(galiChunks);
      for (const sc of lvl.shortcuts) {
        expect(lvl.chunkSequence[sc.chunkIndex]).toBe('tang_gali_split');
        expect(['left', 'right']).toContain(sc.side);
      }

      expect(lvl.star3TimeSec).toBeLessThan(lvl.star2TimeSec);
      expect(lvl.star2TimeSec).toBeLessThan(lvl.parTimeSec);

      expect(lvl.baseReward).toBeGreaterThan(0);
      expect(lvl.timeBonus).toBeGreaterThan(0);
      expect(lvl.shortcutBonus).toBeGreaterThan(0);
      expect(lvl.pickupLabel.length).toBeGreaterThan(0);
      expect(lvl.dropLabel.length).toBeGreaterThan(0);
      expect(lvl.policeProfile.wantedDurationSec).toBeGreaterThan(0);
      expect(typeof lvl.routeSeed).toBe('number');
    }
  });

  it('resolves missions by numeric id, string id, or slug', () => {
    expect(getLevelById(1)?.slug).toBe('mall_road_chai');
    expect(getLevelById('7')?.slug).toBe('bithoor_bridge_dash');
    expect(getLevelById('gumti_sabzi_run')?.id).toBe(3);
    expect(getLevelById(99)).toBeNull();
    expect(getLevelById('nonexistent')).toBeNull();
  });

  it('defines garage bikes and upgrade costs matching spec', () => {
    expect(BIKE_SPECS.splendor_desi.price).toBe(0);
    expect(BIKE_SPECS.pulsing_150.price).toBe(1800);
    expect(BIKE_SPECS.ganga_cruiser.price).toBe(4200);
    expect(BIKE_SPECS.ganga_cruiser.discountPrice).toBe(2800);
    expect(BIKE_SPECS.ganga_cruiser.discountAfterLevel).toBe(7);

    expect(Object.keys(UPGRADE_SPECS).sort()).toEqual(['brakes', 'engine', 'horn', 'nitro']);
    expect(getUpgradeCost(0)).toBe(300);
    expect(getUpgradeCost(1)).toBe(700);
    expect(getUpgradeCost(2)).toBe(1300);
    expect(getUpgradeCost(3)).toBeNull();
    expect(getUpgradeCost(-1)).toBeNull();
  });
});
