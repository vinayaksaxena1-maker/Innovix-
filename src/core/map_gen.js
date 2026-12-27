/**
 * Deterministic procedural/WFC map generator & lane-clearance placement validator
 * for KANPUR RUSH (v1.0 — Fixed Mission Levels).
 *
 * 100% DOM-free, Three.js-free, and Rapier-free so Vitest runs cleanly in Node.
 *
 * Coordinate convention:
 *   - Player starts near z = -4 (pickupPos) and rides forward along -Z to dropPos
 *     near z = -(lengthM - 8).
 *   - Chunk i spans zStart = -i * CHUNK_LENGTH down to zEnd = -(i + 1) * CHUNK_LENGTH.
 *   - Main road spans x in [-ROAD_HALF_WIDTH, +ROAD_HALF_WIDTH] (15m total width).
 *   - Tang gali shortcut on side (-1 left, +1 right) centers at
 *     x = side * (ROAD_HALF_WIDTH + GALI_WIDTH / 2) with width GALI_WIDTH (3.2m).
 */

import {
  CHUNK_LENGTH,
  ROAD_HALF_WIDTH,
  GALI_WIDTH,
  MIN_LANE_CLEARANCE,
  SPAWN_APRON_LENGTH,
  DROP_APRON_LENGTH,
} from './levels.js';

export const FACADE_STYLES = Object.freeze([
  'mustard',
  'terracotta',
  'rose',
  'mint',
  'sky',
  'cream',
  'brick',
]);

const HERITAGE_STYLES = Object.freeze(['cream', 'brick', 'terracotta', 'mustard']);

const SHOP_THEMES = Object.freeze([
  { id: 'chai_stall', titleHi: 'गुप्ता चाय', subtitleEn: 'GUPTA CHAI', bg: '#b91c1c', accent: '#ffd166' },
  { id: 'sweets', titleHi: 'शर्मा स्वीट्स', subtitleEn: 'SHARMA SWEETS', bg: '#c2410c', accent: '#fef08a' },
  { id: 'hardware', titleHi: 'कानपुर हार्डवेयर', subtitleEn: 'KANPUR HARDWARE', bg: '#1e3a8a', accent: '#fbbf24' },
  { id: 'kirana', titleHi: 'तिवारी किराना', subtitleEn: 'TIWARI KIRANA', bg: '#166534', accent: '#fde047' },
  { id: 'kapda', titleHi: 'अग्रवाल वस्त्र', subtitleEn: 'AGARWAL TEXTILES', bg: '#9f1239', accent: '#fde68a' },
  { id: 'dairy', titleHi: 'केसर डेयरी', subtitleEn: 'KESAR DAIRY', bg: '#0f766e', accent: '#fef3c7' },
  { id: 'paan', titleHi: 'बनारसी पान', subtitleEn: 'KANPUR PAAN', bg: '#15803d', accent: '#facc15' },
  { id: 'pharmacy', titleHi: 'जनता मेडिकल', subtitleEn: 'JANTA MEDICAL', bg: '#1d4ed8', accent: '#ffffff' },
  { id: 'bakery', titleHi: 'ठग्गू के लड्डू', subtitleEn: 'FAMOUS LADDU', bg: '#9a3412', accent: '#fde047' },
  { id: 'cycle_repair', titleHi: 'पप्पू साइकिल', subtitleEn: 'CYCLE REPAIR', bg: '#374151', accent: '#fb923c' },
  { id: 'electronics', titleHi: 'मिश्रा बिजली घर', subtitleEn: 'MISHRA ELECTRIC', bg: '#4338ca', accent: '#fde047' },
  { id: 'stationery', titleHi: 'वर्मा बुक डिपो', subtitleEn: 'VERMA BOOKS', bg: '#0e7490', accent: '#fef08a' },
]);

const HERITAGE_THEMES = Object.freeze([
  { id: 'heritage_wall', titleHi: 'सिविल लाइन्स कोठी', subtitleEn: 'HERITAGE ESTATE', bg: '#7c2d12', accent: '#fde68a' },
  { id: 'heritage_club', titleHi: 'कानपुर क्लब रोड', subtitleEn: 'KANPUR CLUB', bg: '#3f6212', accent: '#fef3c7' },
  { id: 'heritage_court', titleHi: 'सदर बाज़ार', subtitleEn: 'SADAR BAZAAR', bg: '#7f1d1d', accent: '#fbbf24' },
]);

const SHORTCUT_LABELS_HI = Object.freeze({
  gali_chai_cut: 'चाय गली कट',
  gali_kapda_lane: 'कपड़ा गली',
  gali_sweet_back: 'हलवाई गली',
  gali_mandi_west: 'सब्ज़ी मंडी कट',
  gali_gurudwara_cut: 'गुरुद्वारा गली',
  gali_moti_service: 'मोती झील कट',
  gali_park_bypass: 'पार्क बाईपास',
  gali_club_back: 'क्लब बैक गली',
  gali_bungalow_cut: 'बंगला लेन',
  gali_ghat_lane: 'घाट गली कट',
  gali_station_cut: 'स्टेशन शॉर्टकट',
  gali_clock_alley: 'घंटा घर गली',
  gali_ganj_bypass: 'गंज बाईपास',
  gali_atal_service: 'अटल घाट कट',
  gali_bazaar_ramp: 'बज़ार रैंप गली',
  gali_ghat_approach: 'ब्रह्मावर्त कट',
});

const TRUCK_PALETTES = Object.freeze(['saffron', 'teal', 'royal']);

const BAND_STEP = 6;
const SLOTS_PER_CHUNK = 3; // 3 x 20m facades along each 60m chunk
const GALI_SPAN = 46; // 46m navigable shortcut inside 60m chunk (7m entry + 7m exit)
const GALI_RAMP_MARGIN = (CHUNK_LENGTH - GALI_SPAN) / 2; // 7m
const GAP_EPS = 1e-6;
const REPAIR_TARGET_GAP = MIN_LANE_CLEARANCE + 0.25; // slight safety cushion over 2.8m
const LANE_CENTERS = Object.freeze([-5.5, -3.3, -1.2, 1.2, 3.3, 5.5]);
const DROP_PRIORITY = Object.freeze([
  'cone',
  'kutta',
  'sabzi_thela',
  'gaay',
  'traffic_cop',
  'barricade',
]);

function hashSeed(input) {
  if (typeof input === 'number' && Number.isFinite(input)) {
    return (Math.imul(input | 0, 0x9e3779b1) ^ (input >>> 0)) >>> 0 || 0x6d2b79f5;
  }
  const str = String(input ?? 'kanpur_rush');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0 || 0x6d2b79f5;
}

/**
 * Deterministic mulberry32 PRNG returning a callable `() => number` in [0, 1).
 * Convenience helpers are attached directly onto the function object.
 */
export function createSeededRng(seed) {
  let state = typeof seed === 'number' && Number.isFinite(seed)
    ? (seed >>> 0)
    : hashSeed(seed);

  if (typeof seed === 'number' && Number.isFinite(seed) && state === 0) {
    state = 0x6d2b79f5;
  }
  const initialSeed = state;

  function rng() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  rng.range = (min, max) => min + (max - min) * rng();
  rng.int = (min, maxInclusive) => {
    const lo = Math.ceil(min);
    const hi = Math.floor(maxInclusive);
    return lo + Math.floor(rng() * (hi - lo + 1));
  };
  rng.pick = (arr) => {
    if (!arr || arr.length === 0) return undefined;
    return arr[Math.floor(rng() * arr.length)];
  };
  rng.chance = (p) => rng() < p;
  rng.shuffle = (arr) => {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  };
  rng.getSeed = () => initialSeed;

  return rng;
}

function isFiniteNum(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function normalizeSide(side) {
  if (side === 1 || side === 'right') return 1;
  return -1;
}

function round2(v) {
  return Math.round(v * 100) / 100;
}

/**
 * Compute maximum continuous clear X gap across [-ROAD_HALF_WIDTH, +ROAD_HALF_WIDTH]
 * given a list of blocking items overlapping a Z-band.
 */
function computeMaxFreeGap(items, bandZMin, bandZMax) {
  const intervals = [];
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (item.blocking === false) continue;
    const halfW = (item.width ?? 1.0) / 2;
    const halfL = (item.length ?? 1.0) / 2;
    const zMin = item.z - halfL;
    const zMax = item.z + halfL;
    if (zMax <= bandZMin + GAP_EPS || zMin >= bandZMax - GAP_EPS) continue;

    const xMin = Math.max(-ROAD_HALF_WIDTH, item.x - halfW);
    const xMax = Math.min(ROAD_HALF_WIDTH, item.x + halfW);
    if (xMax > xMin + GAP_EPS) {
      intervals.push([xMin, xMax]);
    }
  }

  if (intervals.length === 0) {
    return {
      maxGap: ROAD_HALF_WIDTH * 2,
      gapStart: -ROAD_HALF_WIDTH,
      gapEnd: ROAD_HALF_WIDTH,
      overlappingCount: 0,
    };
  }

  intervals.sort((a, b) => a[0] - b[0]);
  const merged = [intervals[0].slice()];
  for (let i = 1; i < intervals.length; i += 1) {
    const cur = intervals[i];
    const prev = merged[merged.length - 1];
    if (cur[0] <= prev[1] + GAP_EPS) {
      if (cur[1] > prev[1]) prev[1] = cur[1];
    } else {
      merged.push(cur.slice());
    }
  }

  let maxGap = 0;
  let gapStart = -ROAD_HALF_WIDTH;
  let gapEnd = -ROAD_HALF_WIDTH;
  let cursor = -ROAD_HALF_WIDTH;

  for (let i = 0; i < merged.length; i += 1) {
    const [a, b] = merged[i];
    const g = a - cursor;
    if (g > maxGap) {
      maxGap = g;
      gapStart = cursor;
      gapEnd = a;
    }
    if (b > cursor) cursor = b;
  }

  const tailGap = ROAD_HALF_WIDTH - cursor;
  if (tailGap > maxGap) {
    maxGap = tailGap;
    gapStart = cursor;
    gapEnd = ROAD_HALF_WIDTH;
  }

  return { maxGap, gapStart, gapEnd, overlappingCount: intervals.length };
}

function insideApron(z, halfLen, lengthM) {
  const zMax = z + halfLen;
  const zMin = z - halfLen;
  if (zMax > -SPAWN_APRON_LENGTH) return true;
  if (zMin < -(lengthM - DROP_APRON_LENGTH)) return true;
  return false;
}

function overlapsShortcut(x, z, halfW, halfL, shortcuts, margin = 0) {
  for (let i = 0; i < shortcuts.length; i += 1) {
    const sc = shortcuts[i];
    const scHalfW = sc.width / 2;
    const xOverlap = (x + halfW) > (sc.x - scHalfW - margin)
      && (x - halfW) < (sc.x + scHalfW + margin);
    const zOverlap = (z + halfL) > (sc.zExit - margin)
      && (z - halfL) < (sc.zEntry + margin);
    if (xOverlap && zOverlap) return true;
  }
  return false;
}

function overlapsPlaced(x, z, halfW, halfL, placed, padX = 0.6, padZ = 2.2) {
  for (let i = 0; i < placed.length; i += 1) {
    const p = placed[i];
    const pw = (p.width ?? 1.0) / 2;
    const pl = (p.length ?? 1.0) / 2;
    if (Math.abs(x - p.x) < (halfW + pw + padX) && Math.abs(z - p.z) < (halfL + pl + padZ)) {
      return true;
    }
  }
  return false;
}

function preservesBandClearance(candidate, existingBlockers, lengthM, minGap = REPAIR_TARGET_GAP) {
  if (candidate.blocking === false) return true;
  const halfL = (candidate.length ?? 1.0) / 2;
  const zMin = candidate.z - halfL;
  const zMax = candidate.z + halfL;

  const firstBand = Math.max(0, Math.floor(-zMax / BAND_STEP));
  const lastBand = Math.min(
    Math.ceil(lengthM / BAND_STEP) - 1,
    Math.floor(-zMin / BAND_STEP),
  );

  const combined = existingBlockers.concat([candidate]);
  for (let b = firstBand; b <= lastBand; b += 1) {
    const bandZMax = -b * BAND_STEP;
    const bandZMin = Math.max(-lengthM, -(b + 1) * BAND_STEP);
    const { maxGap } = computeMaxFreeGap(combined, bandZMin, bandZMax);
    if (maxGap < minGap - GAP_EPS) {
      return false;
    }
  }
  return true;
}

/**
 * WFC-style constraint propagation solver for left/right building facades.
 *
 * Hard constraints:
 *   - No two adjacent building slots on the same side share the same facade color style.
 *   - No 3 consecutive building slots on the same side share the same floor height,
 *     and adjacent floor counts differ by at most 2.
 *   - `bridge_span` chunks remain open riverfront (no enclosing facades).
 *   - `civil_lines_blockade` guarantees heritage wall accents on non-bridge buildings.
 */
function solveWfcFacades(chunks, shortcuts, levelConfig, rng) {
  const isCivilLines = levelConfig.slug === 'civil_lines_blockade';
  const profile = levelConfig.streetProfile ?? {};
  const profileStyles = (profile.facadeStyles ?? FACADE_STYLES)
    .filter((style) => FACADE_STYLES.includes(style));
  const profileThemes = (profile.shopThemeIds ?? [])
    .map((id) => SHOP_THEMES.find((theme) => theme.id === id))
    .filter(Boolean);
  const streetThemes = profileThemes.length > 0 ? profileThemes : SHOP_THEMES;
  const slotWidth = CHUNK_LENGTH / SLOTS_PER_CHUNK; // 20m
  const shortcutByChunk = new Map();
  for (const sc of shortcuts) {
    shortcutByChunk.set(sc.chunkIndex, sc);
  }

  // Build ordered slot grids for left (-1) and right (+1)
  const sideNodes = { [-1]: [], [1]: [] };
  const buildingChains = { [-1]: [], [1]: [] };

  for (const side of [-1, 1]) {
    for (let c = 0; c < chunks.length; c += 1) {
      const chunk = chunks[c];
      const sc = shortcutByChunk.get(c);
      const hasGaliOnSide = sc && sc.side === side;

      for (let s = 0; s < SLOTS_PER_CHUNK; s += 1) {
        const z = round2(chunk.zStart - (s + 0.5) * slotWidth);
        const isRiverfront = chunk.type === 'bridge_span';
        const isGaliCorner = Boolean(hasGaliOnSide && (s === 0 || s === 2));
        const isGaliOpening = Boolean(hasGaliOnSide && s === 1);

        const baseX = side * (ROAD_HALF_WIDTH + 4.8 + (isGaliCorner || isGaliOpening ? GALI_WIDTH + 0.8 : 0));

        const node = {
          id: `facade_${c}_${side === -1 ? 'L' : 'R'}_${s}`,
          chunkIndex: c,
          chunkType: chunk.type,
          slotIndex: s,
          side,
          x: round2(baseX),
          z,
          width: slotWidth,
          openRiverfront: isRiverfront,
          isGaliCorner,
          isGaliOpening,
          styleDomain: isRiverfront
            ? []
            : isCivilLines
              ? HERITAGE_STYLES.slice()
              : profileStyles.slice(),
          floorDomain: isRiverfront
            ? [0]
            : chunk.type === 'start_depot' || chunk.type === 'drop_gate'
              ? [2, 3]
              : isCivilLines
                ? [1, 2, 3]
                : [2, 3, 4],
          style: null,
          floors: 0,
          shopTheme: null,
          board: null,
        };

        sideNodes[side].push(node);
        if (!isRiverfront) {
          buildingChains[side].push(node);
        }
      }
    }
  }

  // Propagate color constraints along each building chain using minimum-entropy collapse
  function propagateColorRemoval(chain, index, chosenColor) {
    const neighbors = [index - 1, index + 1];
    for (const ni of neighbors) {
      if (ni < 0 || ni >= chain.length) continue;
      const nb = chain[ni];
      if (nb.style !== null) continue;
      const filtered = nb.styleDomain.filter((st) => st !== chosenColor);
      if (filtered.length > 0) {
        nb.styleDomain = filtered;
      }
    }
  }

  function solveSideStyleChain(chain, oppositeSideNodes) {
    const uncollapsed = new Set(chain.map((_, idx) => idx));
    let guard = 0;

    while (uncollapsed.size > 0 && guard < chain.length * 4) {
      guard += 1;
      // Pick minimum-entropy uncollapsed cell (with deterministic RNG tie-breaking)
      let bestIdx = -1;
      let bestEntropy = Infinity;
      for (const idx of uncollapsed) {
        const entropy = chain[idx].styleDomain.length + rng() * 0.25;
        if (entropy < bestEntropy) {
          bestEntropy = entropy;
          bestIdx = idx;
        }
      }

      if (bestIdx === -1) break;
      const node = chain[bestIdx];

      const prevColor = bestIdx > 0 ? chain[bestIdx - 1].style : null;
      const nextColor = bestIdx < chain.length - 1 ? chain[bestIdx + 1].style : null;

      // Enforce hard rule: exclude already-collapsed adjacent colors
      let candidates = node.styleDomain.filter((st) => st !== prevColor && st !== nextColor);
      if (candidates.length === 0) {
        candidates = FACADE_STYLES.filter((st) => st !== prevColor && st !== nextColor);
      }

      // Soft preference: avoid mirroring exact opposite side facade at same z
      const opposite = oppositeSideNodes.find((o) => o.chunkIndex === node.chunkIndex && o.slotIndex === node.slotIndex);
      if (opposite && opposite.style && candidates.length > 1) {
        const contrasted = candidates.filter((st) => st !== opposite.style);
        if (contrasted.length > 0) {
          candidates = contrasted;
        }
      }

      const chosen = rng.pick(candidates) ?? FACADE_STYLES[0];
      node.style = chosen;
      node.styleDomain = [chosen];
      uncollapsed.delete(bestIdx);
      propagateColorRemoval(chain, bestIdx, chosen);
    }

    // Final deterministic verification pass along the chain (guarantees zero adjacent duplicates)
    for (let i = 1; i < chain.length; i += 1) {
      if (chain[i].style === chain[i - 1].style) {
        const nextStyle = i + 1 < chain.length ? chain[i + 1].style : null;
        const pool = isCivilLines ? HERITAGE_STYLES : FACADE_STYLES;
        const alt = pool.find((st) => st !== chain[i - 1].style && st !== nextStyle)
          ?? FACADE_STYLES.find((st) => st !== chain[i - 1].style && st !== nextStyle);
        chain[i].style = alt;
      }
    }
  }

  // Solve left side first, then right side (enabling cross-street contrast)
  solveSideStyleChain(buildingChains[-1], sideNodes[1]);
  solveSideStyleChain(buildingChains[1], sideNodes[-1]);

  // Solve floor heights & shop themes with balanced height cadence
  const allSlots = [];
  for (const side of [-1, 1]) {
    const chain = buildingChains[side];
    let prevTheme = null;
    for (let i = 0; i < chain.length; i += 1) {
      const node = chain[i];
      const prevF = i > 0 ? chain[i - 1].floors : null;
      const prev2F = i > 1 ? chain[i - 2].floors : null;

      let floorOpts = node.floorDomain.slice();
      if (prevF !== null) {
        const smooth = floorOpts.filter((f) => Math.abs(f - prevF) <= 2);
        if (smooth.length > 0) floorOpts = smooth;
      }
      if (prevF !== null && prev2F !== null && prevF === prev2F) {
        const varied = floorOpts.filter((f) => f !== prevF);
        if (varied.length > 0) floorOpts = varied;
      }

      node.floors = rng.pick(floorOpts) ?? 2;

      const themePool = isCivilLines && (i % 2 === 0 || node.chunkType === 'checkpoint_barricade')
        ? HERITAGE_THEMES
        : streetThemes;
      const themeOpts = themePool.filter((t) => t.id !== prevTheme);
      const chosenTheme = rng.pick(themeOpts.length > 0 ? themeOpts : themePool);
      node.shopTheme = chosenTheme.id;
      node.board = {
        titleHi: chosenTheme.titleHi,
        subtitleEn: chosenTheme.subtitleEn,
        bg: chosenTheme.bg,
        accent: chosenTheme.accent,
      };
      prevTheme = chosenTheme.id;
    }

    // Build final public facade slot records
    for (const node of sideNodes[side]) {
      const hasHeritageWall = !node.openRiverfront
        && (isCivilLines || (node.chunkType === 'checkpoint_barricade' && rng.chance(0.45)));

      allSlots.push({
        id: node.id,
        chunkIndex: node.chunkIndex,
        slotIndex: node.slotIndex,
        side: node.side,
        x: node.x,
        z: node.z,
        width: node.width,
        style: node.openRiverfront ? null : node.style,
        floors: node.openRiverfront ? 0 : node.floors,
        height: node.openRiverfront ? 0 : round2(node.floors * 3.4 + 1.0),
        shopTheme: node.openRiverfront ? 'river_railing' : node.shopTheme,
        hasBalcony: !node.openRiverfront && node.floors >= 2 && rng.chance(0.72),
        hasAwning: !node.openRiverfront && rng.chance(0.68),
        hasHeritageWall,
        openRiverfront: node.openRiverfront,
        isGaliCorner: node.isGaliCorner,
        isGaliOpening: node.isGaliOpening,
        board: node.openRiverfront ? null : node.board,
      });
    }
  }

  return allSlots;
}

function makeObstacleItem({ id, type, chunkIndex, x, z, width, length, height, rotation = 0, knockable, blocking, lane }) {
  return {
    id,
    type,
    chunkIndex,
    x: round2(x),
    y: 0,
    z: round2(z),
    width,
    length,
    height,
    rotation: round2(rotation),
    knockable,
    blocking,
    lane,
  };
}

function tryPlaceBlockingItem({
  spec,
  preferredChunks,
  fallbackChunks,
  shortcuts,
  lengthM,
  placedBlockers,
  placedAll,
  rng,
  allowCenter = true,
  preferredXPool = null,
}) {
  const halfW = spec.width / 2;
  const halfL = spec.length / 2;
  const chunkPool = preferredChunks.concat(fallbackChunks);
  const baseXChoices = preferredXPool ?? (allowCenter
    ? LANE_CENTERS
    : [-5.5, -3.6, 3.6, 5.5]);

  for (let ci = 0; ci < chunkPool.length; ci += 1) {
    const chunk = chunkPool[ci];
    const zOffsets = rng.shuffle([-20, -12, -4, 4, 12, 20]);
    const xChoices = rng.shuffle(baseXChoices);

    for (let zi = 0; zi < zOffsets.length; zi += 1) {
      const z = chunk.zMid + zOffsets[zi];
      if (insideApron(z, halfL + 0.5, lengthM)) continue;

      for (let xi = 0; xi < xChoices.length; xi += 1) {
        const rawX = xChoices[xi] + rng.range(-0.35, 0.35);
        const maxAbsX = ROAD_HALF_WIDTH - halfW - 0.35;
        const x = Math.max(-maxAbsX, Math.min(maxAbsX, rawX));

        if (overlapsShortcut(x, z, halfW, halfL, shortcuts, 0.4)) continue;
        if (overlapsPlaced(x, z, halfW, halfL, placedAll, 0.45, 2.0)) continue;

        const candidate = { ...spec, chunkIndex: chunk.index, x: round2(x), z: round2(z) };
        if (!preservesBandClearance(candidate, placedBlockers, lengthM, REPAIR_TARGET_GAP)) {
          continue;
        }
        return candidate;
      }
    }
  }

  return null;
}

/**
 * Global post-placement validator + auto-repair sweep.
 * Inspects every 6m Z-band on the main road and shifts or drops blockers
 * until every single band guarantees >= MIN_LANE_CLEARANCE continuous width.
 */
function repairRoadClearance(obstacles, animals, lengthM, rng) {
  const numBands = Math.ceil(lengthM / BAND_STEP);

  for (let b = 0; b < numBands; b += 1) {
    const bandZMax = -b * BAND_STEP;
    const bandZMin = Math.max(-lengthM, -(b + 1) * BAND_STEP);

    let safety = 0;
    while (safety < 16) {
      safety += 1;
      const blockers = obstacles.concat(animals).filter((it) => it.blocking !== false);
      const report = computeMaxFreeGap(blockers, bandZMin, bandZMax);
      if (report.maxGap >= MIN_LANE_CLEARANCE - GAP_EPS) {
        break;
      }

      // Find items overlapping this blocked band
      const offending = blockers.filter((it) => {
        const halfL = (it.length ?? 1.0) / 2;
        return (it.z + halfL > bandZMin + GAP_EPS) && (it.z - halfL < bandZMax - GAP_EPS);
      });

      if (offending.length === 0) break;

      // Attempt lateral shift on one offending item first
      let repaired = false;
      const shiftOrder = offending.slice().sort((a, c) => (c.width ?? 1) - (a.width ?? 1));
      const candidateXs = rng.shuffle(LANE_CENTERS);

      for (const item of shiftOrder) {
        const others = blockers.filter((x) => x !== item);
        const halfW = (item.width ?? 1.0) / 2;
        const maxAbsX = ROAD_HALF_WIDTH - halfW - 0.25;
        for (const cx of candidateXs) {
          const testX = Math.max(-maxAbsX, Math.min(maxAbsX, cx));
          const moved = { ...item, x: round2(testX) };
          if (preservesBandClearance(moved, others, lengthM, MIN_LANE_CLEARANCE)) {
            item.x = moved.x;
            item.lane = moved.x < 0 ? 'left' : 'right';
            repaired = true;
            break;
          }
        }
        if (repaired) break;
      }

      if (repaired) continue;

      // Otherwise drop lowest-value offending item deterministically
      offending.sort((a, c) => {
        const pa = DROP_PRIORITY.indexOf(a.type);
        const pc = DROP_PRIORITY.indexOf(c.type);
        return (pa === -1 ? 99 : pa) - (pc === -1 ? 99 : pc);
      });

      const dropItem = offending[0];
      const obsIdx = obstacles.indexOf(dropItem);
      if (obsIdx !== -1) {
        obstacles.splice(obsIdx, 1);
      } else {
        const aniIdx = animals.indexOf(dropItem);
        if (aniIdx !== -1) animals.splice(aniIdx, 1);
      }
    }
  }
}

/**
 * Generate a complete, deterministic LevelLayout from a mission config in `levels.js`.
 */
export function generateLevelLayout(levelConfig) {
  if (!levelConfig || !Array.isArray(levelConfig.chunkSequence) || levelConfig.chunkSequence.length === 0) {
    throw new Error('generateLevelLayout requires a levelConfig with a non-empty chunkSequence');
  }

  const seed = levelConfig.routeSeed ?? levelConfig.seed ?? hashSeed(levelConfig.slug ?? levelConfig.id ?? 1);
  const rng = createSeededRng(seed);
  const chunkSequence = levelConfig.chunkSequence;
  const lengthM = chunkSequence.length * CHUNK_LENGTH;
  const hurdles = levelConfig.hurdles ?? {};
  const policeProfile = levelConfig.policeProfile ?? { level: 0, patrolBikes: 0, wantedDurationSec: 12 };

  // 1. Build tang gali shortcuts aligned with tang_gali_split chunks
  const configuredShortcuts = Array.isArray(levelConfig.shortcuts) ? levelConfig.shortcuts : [];
  const shortcutByChunk = new Map();
  const shortcuts = [];

  for (const sc of configuredShortcuts) {
    const chunkIndex = sc.chunkIndex;
    if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= chunkSequence.length) continue;
    const side = normalizeSide(sc.side);
    const zStart = -chunkIndex * CHUNK_LENGTH;
    const zEnd = -(chunkIndex + 1) * CHUNK_LENGTH;
    const zEntry = round2(zStart - GALI_RAMP_MARGIN);
    const zExit = round2(zEnd + GALI_RAMP_MARGIN);
    const savesM = sc.savesM ?? 80;
    const entry = {
      id: sc.id ?? `gali_${levelConfig.id ?? 1}_${chunkIndex}`,
      chunkIndex,
      side,
      sideName: side === -1 ? 'left' : 'right',
      x: round2(side * (ROAD_HALF_WIDTH + GALI_WIDTH / 2)),
      zEntry,
      zExit,
      zStart,
      zEnd,
      length: round2(zEntry - zExit),
      rampLength: GALI_RAMP_MARGIN,
      width: GALI_WIDTH,
      timeBonusHint: round2(savesM / 18),
      savesM,
      bonus: sc.bonus ?? levelConfig.shortcutBonus ?? 100,
      labelHi: SHORTCUT_LABELS_HI[sc.id] ?? 'तंग गली कट',
    };
    shortcutByChunk.set(chunkIndex, entry);
    shortcuts.push(entry);
  }

  // Ensure any tang_gali_split chunk lacking an explicit config entry still gets a shortcut
  for (let i = 0; i < chunkSequence.length; i += 1) {
    if (chunkSequence[i] === 'tang_gali_split' && !shortcutByChunk.has(i)) {
      const side = shortcuts.length % 2 === 0 ? -1 : 1;
      const zStart = -i * CHUNK_LENGTH;
      const zEnd = -(i + 1) * CHUNK_LENGTH;
      const zEntry = round2(zStart - GALI_RAMP_MARGIN);
      const zExit = round2(zEnd + GALI_RAMP_MARGIN);
      const entry = {
        id: `gali_${levelConfig.id ?? 1}_auto_${i}`,
        chunkIndex: i,
        side,
        sideName: side === -1 ? 'left' : 'right',
        x: round2(side * (ROAD_HALF_WIDTH + GALI_WIDTH / 2)),
        zEntry,
        zExit,
        zStart,
        zEnd,
        length: round2(zEntry - zExit),
        rampLength: GALI_RAMP_MARGIN,
        width: GALI_WIDTH,
        timeBonusHint: 4.5,
        savesM: 80,
        bonus: levelConfig.shortcutBonus ?? 100,
        labelHi: 'तंग गली कट',
      };
      shortcutByChunk.set(i, entry);
      shortcuts.push(entry);
    }
  }
  shortcuts.sort((a, b) => a.chunkIndex - b.chunkIndex);

  // 2. Build ordered chunk descriptors
  const chunks = chunkSequence.map((type, index) => {
    const zStart = -index * CHUNK_LENGTH;
    const zEnd = -(index + 1) * CHUNK_LENGTH;
    const sc = shortcutByChunk.get(index) ?? null;
    return {
      index,
      type,
      zStart,
      zEnd,
      zMid: (zStart + zEnd) / 2,
      length: CHUNK_LENGTH,
      roadHalfWidth: ROAD_HALF_WIDTH,
      isSpawnChunk: index === 0,
      isDropChunk: index === chunkSequence.length - 1,
      isBridge: type === 'bridge_span',
      isGaliSplit: type === 'tang_gali_split',
      isCheckpoint: type === 'checkpoint_barricade',
      isHeritage: levelConfig.slug === 'civil_lines_blockade',
      surfaceVariant: type === 'bridge_span' ? 'bridge' : 'main',
      shortcutId: sc ? sc.id : null,
      shortcutSide: sc ? sc.side : 0,
      spawnApronClearM: index === 0 ? SPAWN_APRON_LENGTH : 0,
      dropApronClearM: index === chunkSequence.length - 1 ? DROP_APRON_LENGTH : 0,
    };
  });

  // 3. Solve WFC building facades with neighbor-constraint propagation
  const facadeSlots = solveWfcFacades(chunks, shortcuts, levelConfig, rng);

  // Group candidate chunks by role (excluding spawn/drop aprons handled per-coordinate)
  const middleChunks = chunks.slice(1, Math.max(1, chunks.length - 1));
  const usableChunks = middleChunks.length > 0 ? middleChunks : chunks;
  const checkpointChunks = usableChunks.filter((c) => c.type === 'checkpoint_barricade');
  const bazaarChunks = usableChunks.filter((c) => c.type === 'bazaar_wide' || c.type === 'chauraha_busy');
  const chaurahaChunks = usableChunks.filter((c) => c.type === 'chauraha_busy');
  const truckJamChunks = usableChunks.filter((c) => c.type === 'truck_jam');
  const bridgeChunks = usableChunks.filter((c) => c.type === 'bridge_span');

  const obstacles = [];
  const animals = [];
  const placedBlockers = [];
  const placedAll = [];
  const checkpoints = [];
  const barricadeByChunk = new Map();

  // 4. Place barricades & cones
  const barricadeCount = Math.max(0, hurdles.barricades ?? 0);
  for (let i = 0; i < barricadeCount; i += 1) {
    // Rotate evenly across checkpoint_barricade chunks first
    const pref = checkpointChunks.length > 0
      ? [checkpointChunks[i % checkpointChunks.length]].concat(
          rng.shuffle(checkpointChunks.filter((_, idx) => idx !== i % checkpointChunks.length)),
        )
      : rng.shuffle(usableChunks);
    const fallback = rng.shuffle(usableChunks.filter((c) => !pref.includes(c)));

    const placed = tryPlaceBlockingItem({
      spec: {
        id: `barricade_${i}`,
        type: 'barricade',
        width: 2.6,
        length: 0.9,
        height: 1.05,
        rotation: 0,
        knockable: false,
        blocking: true,
        lane: 'center',
      },
      preferredChunks: pref,
      fallbackChunks: fallback,
      shortcuts,
      lengthM,
      placedBlockers,
      placedAll,
      rng,
      preferredXPool: [-4.2, -1.6, 1.6, 4.2],
    });

    if (placed) {
      placed.lane = placed.x < -1 ? 'left' : placed.x > 1 ? 'right' : 'center';
      const item = makeObstacleItem(placed);
      obstacles.push(item);
      placedBlockers.push(item);
      placedAll.push(item);
      if (!barricadeByChunk.has(item.chunkIndex)) barricadeByChunk.set(item.chunkIndex, []);
      barricadeByChunk.get(item.chunkIndex).push(item.id);

      // Add a flanking warning cone on the outer edge if clearance remains generous
      const coneSide = item.x >= 0 ? 1 : -1;
      const coneX = Math.max(
        -(ROAD_HALF_WIDTH - 0.6),
        Math.min(ROAD_HALF_WIDTH - 0.6, item.x + coneSide * (item.width / 2 + 0.65)),
      );
      const coneZ = item.z + rng.range(1.2, 2.0);
      const coneCandidate = makeObstacleItem({
        id: `cone_${i}`,
        type: 'cone',
        chunkIndex: item.chunkIndex,
        x: coneX,
        z: coneZ,
        width: 0.55,
        length: 0.55,
        height: 0.72,
        rotation: 0,
        knockable: true,
        blocking: true,
        lane: coneX < 0 ? 'left' : 'right',
      });
      if (
        !insideApron(coneCandidate.z, coneCandidate.length / 2 + 0.5, lengthM)
        && !overlapsShortcut(coneCandidate.x, coneCandidate.z, coneCandidate.width / 2, coneCandidate.length / 2, shortcuts, 0.4)
        && preservesBandClearance(coneCandidate, placedBlockers, lengthM, REPAIR_TARGET_GAP + 0.2)
      ) {
        obstacles.push(coneCandidate);
        placedBlockers.push(coneCandidate);
        placedAll.push(coneCandidate);
      }
    }
  }

  // 5. Place sabzi thele (parked along market shoulders)
  const thelaCount = Math.max(0, hurdles.sabziThela ?? 0);
  for (let i = 0; i < thelaCount; i += 1) {
    const pref = rng.shuffle(bazaarChunks.length > 0 ? bazaarChunks : usableChunks);
    const fallback = rng.shuffle(usableChunks.filter((c) => !pref.includes(c)));
    const placed = tryPlaceBlockingItem({
      spec: {
        id: `thela_${i}`,
        type: 'sabzi_thela',
        width: 1.9,
        length: 2.8,
        height: 1.65,
        rotation: rng.range(-0.12, 0.12),
        knockable: true,
        blocking: true,
        lane: 'left',
      },
      preferredChunks: pref,
      fallbackChunks: fallback,
      shortcuts,
      lengthM,
      placedBlockers,
      placedAll,
      rng,
      preferredXPool: [-5.6, -4.6, 4.6, 5.6],
    });
    if (placed) {
      placed.lane = placed.x < 0 ? 'left' : 'right';
      const item = makeObstacleItem(placed);
      obstacles.push(item);
      placedBlockers.push(item);
      placedAll.push(item);
    }
  }

  // 6. Place potholes (ground hazard, non-blocking for lane clearance)
  const potholeCount = Math.max(0, hurdles.potholes ?? 0);
  for (let i = 0; i < potholeCount; i += 1) {
    const chunk = rng.pick(usableChunks);
    let placed = null;
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const z = round2(chunk.zMid + rng.range(-22, 22));
      // Keep the pit clear of the center dash and the painted outer edge lines.
      const side = rng.chance(0.5) ? -1 : 1;
      const x = round2(side * rng.range(1.7, ROAD_HALF_WIDTH - 2.2));
      if (insideApron(z, 1.2, lengthM)) continue;
      if (overlapsShortcut(x, z, 0.9, 0.8, shortcuts, 0.3)) continue;
      if (overlapsPlaced(x, z, 0.9, 0.8, placedAll, 0.4, 2.0)) continue;
      placed = makeObstacleItem({
        id: `pothole_${i}`,
        type: 'pothole',
        chunkIndex: chunk.index,
        x,
        z,
        width: 1.8,
        length: 1.6,
        height: 0.05,
        rotation: rng.range(0, Math.PI),
        knockable: false,
        blocking: false,
        lane: x < -1 ? 'left' : x > 1 ? 'right' : 'center',
      });
      break;
    }
    if (placed) {
      obstacles.push(placed);
      placedAll.push(placed);
    }
  }

  // 7. Place speed breakers (road-wide bump, non-blocking for clearance)
  const breakerCount = Math.max(0, hurdles.speedBreakers ?? 0);
  const breakerUsedZ = [];
  for (let i = 0; i < breakerCount; i += 1) {
    const chunkPool = rng.shuffle(usableChunks);
    for (const chunk of chunkPool) {
      const z = round2(chunk.zMid + rng.range(-16, 16));
      if (insideApron(z, 1.2, lengthM)) continue;
      if (breakerUsedZ.some((bz) => Math.abs(bz - z) < 28)) continue;
      const item = makeObstacleItem({
        id: `speed_breaker_${i}`,
        type: 'speed_breaker',
        chunkIndex: chunk.index,
        x: 0,
        z,
        width: 13.8,
        length: 1.1,
        height: 0.14,
        rotation: 0,
        knockable: false,
        blocking: false,
        lane: 'full',
      });
      obstacles.push(item);
      breakerUsedZ.push(z);
      break;
    }
  }

  // 8. Place horn-reactive animals (gaay, kutta) & traffic cops
  const gaayCount = Math.max(0, hurdles.gaay ?? 0);
  for (let i = 0; i < gaayCount; i += 1) {
    const pref = rng.shuffle(bazaarChunks.concat(bridgeChunks).length > 0 ? bazaarChunks.concat(bridgeChunks) : usableChunks);
    const fallback = rng.shuffle(usableChunks.filter((c) => !pref.includes(c)));
    const placed = tryPlaceBlockingItem({
      spec: {
        id: `gaay_${i}`,
        type: 'gaay',
        category: 'animal',
        width: 1.15,
        length: 2.3,
        height: 1.45,
        facing: rng.chance(0.5) ? 1 : -1,
        hornRadius: 14,
        speed: round2(rng.range(0.6, 1.3)),
        sidestepDir: rng.chance(0.5) ? 1 : -1,
        blocking: true,
        lane: 'center',
      },
      preferredChunks: pref,
      fallbackChunks: fallback,
      shortcuts,
      lengthM,
      placedBlockers,
      placedAll,
      rng,
      preferredXPool: [-4.0, -2.0, 2.0, 4.0],
    });
    if (placed) {
      const entity = {
        ...placed,
        y: 0,
        lane: placed.x < -1 ? 'left' : placed.x > 1 ? 'right' : 'center',
        sidestepDir: placed.x >= 0 ? -1 : 1,
      };
      animals.push(entity);
      placedBlockers.push(entity);
      placedAll.push(entity);
    }
  }

  const kuttaCount = Math.max(0, hurdles.kutta ?? 0);
  for (let i = 0; i < kuttaCount; i += 1) {
    const pref = rng.shuffle(bazaarChunks.length > 0 ? bazaarChunks : usableChunks);
    const fallback = rng.shuffle(usableChunks.filter((c) => !pref.includes(c)));
    const placed = tryPlaceBlockingItem({
      spec: {
        id: `kutta_${i}`,
        type: 'kutta',
        category: 'animal',
        width: 0.55,
        length: 1.15,
        height: 0.65,
        facing: rng.chance(0.5) ? 1 : -1,
        hornRadius: 12,
        speed: round2(rng.range(2.2, 3.6)),
        sidestepDir: rng.chance(0.5) ? 1 : -1,
        blocking: true,
        lane: 'left',
      },
      preferredChunks: pref,
      fallbackChunks: fallback,
      shortcuts,
      lengthM,
      placedBlockers,
      placedAll,
      rng,
      preferredXPool: [-5.2, -2.8, 2.8, 5.2],
    });
    if (placed) {
      const entity = {
        ...placed,
        y: 0,
        lane: placed.x < 0 ? 'left' : 'right',
        sidestepDir: placed.x >= 0 ? -1 : 1,
      };
      animals.push(entity);
      placedBlockers.push(entity);
      placedAll.push(entity);
    }
  }

  const copCount = Math.max(0, hurdles.trafficCops ?? 0);
  const copByChunk = new Map();
  for (let i = 0; i < copCount; i += 1) {
    const prefSource = chaurahaChunks.concat(checkpointChunks);
    const pref = prefSource.length > 0
      ? [prefSource[i % prefSource.length]].concat(rng.shuffle(prefSource))
      : rng.shuffle(usableChunks);
    const fallback = rng.shuffle(usableChunks.filter((c) => !pref.includes(c)));
    const placed = tryPlaceBlockingItem({
      spec: {
        id: `traffic_cop_${i}`,
        type: 'traffic_cop',
        category: 'npc',
        width: 0.75,
        length: 0.75,
        height: 1.75,
        facing: 1,
        hornRadius: 0,
        speed: 0,
        sidestepDir: 0,
        blocking: true,
        lane: 'center',
      },
      preferredChunks: pref,
      fallbackChunks: fallback,
      shortcuts,
      lengthM,
      placedBlockers,
      placedAll,
      rng,
      preferredXPool: [-0.8, 0.8, -3.2, 3.2],
    });
    if (placed) {
      const entity = {
        ...placed,
        y: 0,
        lane: placed.x < -1 ? 'left' : placed.x > 1 ? 'right' : 'center',
      };
      animals.push(entity);
      placedBlockers.push(entity);
      placedAll.push(entity);
      if (!copByChunk.has(entity.chunkIndex)) copByChunk.set(entity.chunkIndex, entity.id);
    }
  }

  // 9. Run global post-placement clearance repair pass across all 6m Z-bands
  repairRoadClearance(obstacles, animals, lengthM, rng);

  // 10. Build police checkpoints
  const cpChunkSet = new Set(checkpointChunks.map((c) => c.index));
  if (Number.isInteger(policeProfile.triggerAtChunk) && policeProfile.triggerAtChunk > 0 && policeProfile.triggerAtChunk < chunks.length - 1) {
    cpChunkSet.add(policeProfile.triggerAtChunk);
  }
  const sortedCpIndices = [...cpChunkSet].sort((a, b) => a - b);
  for (let i = 0; i < sortedCpIndices.length; i += 1) {
    const ci = sortedCpIndices[i];
    const ch = chunks[ci];
    const isPursuitGate = policeProfile.triggerAtChunk === ci;
    checkpoints.push({
      id: `checkpoint_${i}`,
      chunkIndex: ci,
      type: isPursuitGate ? 'pursuit_gate' : 'barricade',
      x: 0,
      z: round2(ch.zMid),
      width: ROAD_HALF_WIDTH * 2,
      triggerRadius: 16,
      triggersWanted: Boolean(policeProfile.triggerOnBarricade || isPursuitGate),
      copId: copByChunk.get(ci) ?? null,
      barricadeIds: barricadeByChunk.get(ci) ?? [],
    });
  }

  // 11. Build trafficSpawns (trucks, buses, shohde, police patrol bikes, ambient auto/e-rickshaw)
  const trafficSpawns = [];
  const placedTraffic = [];

  function spawnVehicle(type, chunkPool, opts) {
    const pool = chunkPool.length > 0 ? chunkPool : usableChunks;
    const width = opts.width;
    const length = opts.length;
    const direction = opts.direction;
    const laneXChoices = direction === -1 ? [-4.6, -2.4] : [2.4, 4.6];

    for (let attempt = 0; attempt < 24; attempt += 1) {
      const ch = pool[attempt % pool.length];
      const z = round2(ch.zMid + rng.range(-22, 22));
      if (insideApron(z, length / 2 + 2, lengthM)) continue;
      const x = round2(rng.pick(opts.xChoices ?? laneXChoices) + rng.range(-0.25, 0.25));
      if (overlapsShortcut(x, z, width / 2, length / 2, shortcuts, 0.5)) continue;
      if (overlapsPlaced(x, z, width / 2, length / 2, placedTraffic, 0.5, 4.5)) continue;

      const spawn = {
        id: opts.id,
        type,
        chunkIndex: ch.index,
        x,
        y: 0,
        z,
        lane: x < 0 ? 'left' : 'right',
        direction, // -1 rides forward along -Z (same direction as player), +1 oncoming along +Z
        speed: round2(opts.speed),
        width,
        length,
        height: opts.height,
        ...(opts.extra ?? {}),
      };
      trafficSpawns.push(spawn);
      placedTraffic.push(spawn);
      return spawn;
    }

    // Fallback guaranteeing exact mission count on long/dense routes
    const ch = pool[0];
    const z = round2(Math.max(-(lengthM - DROP_APRON_LENGTH - length), Math.min(-(SPAWN_APRON_LENGTH + length), ch.zMid)));
    const x = round2((opts.xChoices ?? laneXChoices)[0]);
    const spawn = {
      id: opts.id,
      type,
      chunkIndex: ch.index,
      x,
      y: 0,
      z,
      lane: x < 0 ? 'left' : 'right',
      direction,
      speed: round2(opts.speed),
      width,
      length,
      height: opts.height,
      ...(opts.extra ?? {}),
    };
    trafficSpawns.push(spawn);
    placedTraffic.push(spawn);
    return spawn;
  }

  // Trucks
  const truckCount = Math.max(0, hurdles.trucks ?? 0);
  for (let i = 0; i < truckCount; i += 1) {
    const pool = rng.shuffle(truckJamChunks.length > 0 ? truckJamChunks : usableChunks);
    const direction = i % 2 === 0 ? -1 : 1;
    spawnVehicle('truck', pool, {
      id: `truck_${i}`,
      width: 2.45,
      length: 6.8,
      height: 3.1,
      direction,
      speed: direction === -1 ? rng.range(7.5, 11.0) : rng.range(8.5, 12.0),
      extra: { palette: TRUCK_PALETTES[i % TRUCK_PALETTES.length] },
    });
  }

  // Buses
  const busCount = Math.max(0, hurdles.buses ?? 0);
  for (let i = 0; i < busCount; i += 1) {
    const pool = rng.shuffle(truckJamChunks.concat(bridgeChunks).length > 0 ? truckJamChunks.concat(bridgeChunks) : usableChunks);
    const direction = i % 2 === 0 ? 1 : -1;
    spawnVehicle('bus', pool, {
      id: `bus_${i}`,
      width: 2.55,
      length: 8.2,
      height: 3.05,
      direction,
      speed: direction === -1 ? rng.range(8.5, 12.5) : rng.range(9.5, 13.5),
    });
  }

  // Wrong-side zig-zag shohda bikes
  const shohdaCount = Math.max(0, hurdles.shohda ?? 0);
  for (let i = 0; i < shohdaCount; i += 1) {
    const pool = rng.shuffle(usableChunks);
    spawnVehicle('shohda', pool, {
      id: `shohda_${i}`,
      width: 0.95,
      length: 2.1,
      height: 1.45,
      direction: 1, // oncoming wrong-side riders
      speed: rng.range(14.5, 20.5),
      xChoices: [-4.2, -1.8, 1.8, 4.2],
      extra: { zigZag: true, zigZagAmp: round2(rng.range(1.2, 2.4)), zigZagFreq: round2(rng.range(1.2, 2.1)) },
    });
  }

  // Police patrol bikes matching policeProfile.patrolBikes
  const patrolCount = Math.max(0, policeProfile.patrolBikes ?? 0);
  for (let i = 0; i < patrolCount; i += 1) {
    let pool = usableChunks;
    if (Number.isInteger(policeProfile.triggerAtChunk) && i === 0 && chunks[policeProfile.triggerAtChunk]) {
      pool = [chunks[policeProfile.triggerAtChunk]];
    } else if (checkpointChunks.length > 0) {
      pool = [checkpointChunks[i % checkpointChunks.length]];
    } else {
      pool = [usableChunks[Math.min(usableChunks.length - 1, Math.floor((usableChunks.length * (i + 1)) / (patrolCount + 1)))]];
    }
    const ch = pool[0];
    spawnVehicle('police', pool, {
      id: `police_${i}`,
      width: 1.0,
      length: 2.2,
      height: 1.55,
      direction: -1,
      speed: rng.range(20, 24),
      xChoices: [i % 2 === 0 ? 4.8 : -4.8],
      extra: {
        sirenActive: false,
        wantedDurationSec: policeProfile.wantedDurationSec ?? 15,
        patrolZone: { zStart: ch.zStart, zEnd: ch.zEnd },
      },
    });
  }

  // Ambient autos & e-rickshaws scaled by trafficDensity
  const trafficDensity = Math.max(0, Math.min(1, hurdles.trafficDensity ?? 0.3));
  const ambientCount = Math.max(2, Math.round(usableChunks.length * trafficDensity * 0.75));
  for (let i = 0; i < ambientCount; i += 1) {
    const isAuto = i % 2 === 0;
    const direction = rng.chance(0.52) ? -1 : 1;
    const ch = usableChunks[(i * 2 + Math.floor(rng() * 2)) % usableChunks.length];
    spawnVehicle(isAuto ? 'auto' : 'erickshaw', [ch], {
      id: `${isAuto ? 'auto' : 'erickshaw'}_${i}`,
      width: isAuto ? 1.45 : 1.25,
      length: isAuto ? 2.75 : 2.6,
      height: isAuto ? 1.75 : 1.8,
      direction,
      speed: isAuto ? rng.range(9.5, 13.5) : rng.range(6.5, 9.5),
    });
  }

  // Sort collections deterministically along forward travel direction (-Z descending from 0)
  obstacles.sort((a, b) => b.z - a.z || a.id.localeCompare(b.id));
  animals.sort((a, b) => b.z - a.z || a.id.localeCompare(b.id));
  trafficSpawns.sort((a, b) => b.z - a.z || a.id.localeCompare(b.id));
  checkpoints.sort((a, b) => b.z - a.z || a.id.localeCompare(b.id));

  const pickupPos = {
    x: 0,
    y: 0,
    z: -4,
    label: levelConfig.pickupLabel ?? 'Pickup',
  };
  const dropPos = {
    x: 0,
    y: 0,
    z: -(lengthM - 8),
    label: levelConfig.dropLabel ?? 'Drop',
  };

  return {
    levelId: levelConfig.id,
    slug: levelConfig.slug,
    seed,
    lengthM,
    chunks,
    obstacles,
    shortcuts,
    animals,
    trafficSpawns,
    checkpoints,
    pickupPos,
    dropPos,
    facadeSlots,
  };
}

/**
 * Validate structural integrity, clear aprons, shortcut lanes, finite coordinates,
 * and guaranteed >= MIN_LANE_CLEARANCE navigable width in every 6m Z-band.
 */
export function validateLevelLayout(layout) {
  const issues = [];

  if (!layout || typeof layout !== 'object') {
    return { valid: false, issues: ['layout must be a non-null object'] };
  }

  const requiredArrays = ['chunks', 'obstacles', 'shortcuts', 'animals', 'trafficSpawns', 'checkpoints', 'facadeSlots'];
  for (const key of requiredArrays) {
    if (!Array.isArray(layout[key])) {
      issues.push(`layout.${key} must be an array`);
    }
  }
  if (issues.length > 0) {
    return { valid: false, issues };
  }

  const { chunks, obstacles, shortcuts, animals, trafficSpawns, checkpoints, facadeSlots, lengthM, pickupPos, dropPos } = layout;

  if (!isFiniteNum(lengthM) || lengthM <= 0) {
    issues.push(`lengthM must be a positive finite number (got ${lengthM})`);
  }

  // 1. Chunks validity
  if (chunks.length === 0) {
    issues.push('chunks must not be empty');
  } else {
    if (chunks[0].type !== 'start_depot') {
      issues.push(`first chunk must be "start_depot" (got "${chunks[0].type}")`);
    }
    if (chunks[chunks.length - 1].type !== 'drop_gate') {
      issues.push(`last chunk must be "drop_gate" (got "${chunks[chunks.length - 1].type}")`);
    }
    for (let i = 0; i < chunks.length; i += 1) {
      const ch = chunks[i];
      if (!isFiniteNum(ch.zStart) || !isFiniteNum(ch.zEnd)) {
        issues.push(`chunk[${i}] has non-finite zStart/zEnd`);
      } else if (ch.zStart <= ch.zEnd) {
        issues.push(`chunk[${i}] must have zStart > zEnd (${ch.zStart} <= ${ch.zEnd})`);
      }
    }
  }

  // 2. Finite coordinate checks across pickupPos, dropPos, obstacles, shortcuts, animals, traffic, checkpoints, facades
  if (!pickupPos || !isFiniteNum(pickupPos.x) || !isFiniteNum(pickupPos.y) || !isFiniteNum(pickupPos.z)) {
    issues.push('pickupPos has missing or non-finite coordinates');
  }
  if (!dropPos || !isFiniteNum(dropPos.x) || !isFiniteNum(dropPos.y) || !isFiniteNum(dropPos.z)) {
    issues.push('dropPos has missing or non-finite coordinates');
  }

  for (let i = 0; i < obstacles.length; i += 1) {
    const ob = obstacles[i];
    if (!isFiniteNum(ob.x) || !isFiniteNum(ob.y) || !isFiniteNum(ob.z) || !isFiniteNum(ob.width) || !isFiniteNum(ob.length)) {
      issues.push(`obstacle "${ob.id ?? i}" has non-finite coordinate or dimension`);
    }
  }
  for (let i = 0; i < animals.length; i += 1) {
    const an = animals[i];
    if (!isFiniteNum(an.x) || !isFiniteNum(an.y) || !isFiniteNum(an.z) || !isFiniteNum(an.width) || !isFiniteNum(an.length)) {
      issues.push(`animal "${an.id ?? i}" has non-finite coordinate or dimension`);
    }
  }
  for (let i = 0; i < trafficSpawns.length; i += 1) {
    const tr = trafficSpawns[i];
    if (!isFiniteNum(tr.x) || !isFiniteNum(tr.y) || !isFiniteNum(tr.z) || !isFiniteNum(tr.speed)) {
      issues.push(`trafficSpawn "${tr.id ?? i}" has non-finite coordinate or speed`);
    }
  }
  for (let i = 0; i < checkpoints.length; i += 1) {
    const cp = checkpoints[i];
    if (!isFiniteNum(cp.x) || !isFiniteNum(cp.z)) {
      issues.push(`checkpoint "${cp.id ?? i}" has non-finite coordinate`);
    }
  }
  for (let i = 0; i < facadeSlots.length; i += 1) {
    const fs = facadeSlots[i];
    if (!isFiniteNum(fs.x) || !isFiniteNum(fs.z) || !isFiniteNum(fs.height)) {
      issues.push(`facadeSlot "${fs.id ?? i}" has non-finite coordinate or height`);
    }
  }

  // 3. Shortcut integrity checks
  for (let i = 0; i < shortcuts.length; i += 1) {
    const sc = shortcuts[i];
    if (!isFiniteNum(sc.x) || !isFiniteNum(sc.zEntry) || !isFiniteNum(sc.zExit) || !isFiniteNum(sc.width)) {
      issues.push(`shortcut "${sc.id ?? i}" has non-finite coordinate or width`);
      continue;
    }
    if (sc.width < MIN_LANE_CLEARANCE - GAP_EPS) {
      issues.push(`shortcut "${sc.id ?? i}" width ${sc.width}m < MIN_LANE_CLEARANCE (${MIN_LANE_CLEARANCE}m)`);
    }
    if (!(sc.zEntry > sc.zExit)) {
      issues.push(`shortcut "${sc.id ?? i}" must satisfy zEntry > zExit (${sc.zEntry} vs ${sc.zExit})`);
    }
  }

  // 4. Clear spawn apron (first 18m) and drop apron (last 18m)
  const spawnCutoff = -SPAWN_APRON_LENGTH;
  const dropCutoff = isFiniteNum(lengthM) ? -(lengthM - DROP_APRON_LENGTH) : -Infinity;

  const checkApronAndShortcut = (items, kind) => {
    for (let i = 0; i < items.length; i += 1) {
      const it = items[i];
      if (!isFiniteNum(it.x) || !isFiniteNum(it.z) || !isFiniteNum(it.width) || !isFiniteNum(it.length)) {
        continue;
      }
      const halfW = it.width / 2;
      const halfL = it.length / 2;

      if (it.z + halfL > spawnCutoff + GAP_EPS) {
        issues.push(`${kind} "${it.id ?? i}" (${it.type}) intrudes into spawn apron (z=${it.z}, cutoff=${spawnCutoff})`);
      }
      if (it.z - halfL < dropCutoff - GAP_EPS) {
        issues.push(`${kind} "${it.id ?? i}" (${it.type}) intrudes into drop apron (z=${it.z}, cutoff=${dropCutoff})`);
      }

      if (overlapsShortcut(it.x, it.z, halfW, halfL, shortcuts, 0)) {
        issues.push(`${kind} "${it.id ?? i}" (${it.type}) overlaps a tang gali shortcut lane at x=${it.x}, z=${it.z}`);
      }
    }
  };

  checkApronAndShortcut(obstacles, 'obstacle');
  checkApronAndShortcut(animals, 'animal');

  // 5. 6m Z-band navigable lane clearance guarantee across entire main road
  if (isFiniteNum(lengthM) && lengthM > 0) {
    const blockers = obstacles.concat(animals).filter(
      (it) => it.blocking !== false && isFiniteNum(it.x) && isFiniteNum(it.z) && isFiniteNum(it.width) && isFiniteNum(it.length),
    );
    const numBands = Math.ceil(lengthM / BAND_STEP);
    for (let b = 0; b < numBands; b += 1) {
      const bandZMax = -b * BAND_STEP;
      const bandZMin = Math.max(-lengthM, -(b + 1) * BAND_STEP);
      const report = computeMaxFreeGap(blockers, bandZMin, bandZMax);
      if (report.maxGap < MIN_LANE_CLEARANCE - GAP_EPS) {
        issues.push(
          `blocked main road band [${bandZMin}, ${bandZMax}]: max free gap ${round2(report.maxGap)}m < ${MIN_LANE_CLEARANCE}m`,
        );
      }
    }
  }

  return {
    valid: issues.length === 0,
    issues,
  };
}
