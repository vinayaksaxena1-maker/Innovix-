/**
 * Kanpur Street Architecture (`src/world/buildings.js`).
 *
 * Exports `createBuildingBlock(chunk, side, assets, rng, tier = 'medium')`
 * returning `{ group, dispose() }`.
 *
 * Coordinate convention:
 * - Chunk runs along z in [-CHUNK_LENGTH, 0] (-60..0).
 * - `side` is -1 (left, front facades face +X) or +1 (right, front facades face -X).
 * - Front facades sit just behind the sidewalk edge at |x| = ROAD_HALF_WIDTH + 3.0 (10.5m).
 * - Ground plane is at y = 0.
 * - Overhead city atmosphere (utility poles, bijli taar catenary wires, jhandiyan bunting,
 *   and bridge portal arches) is emitted ONLY when `side === 1` so it is never duplicated.
 *
 * Self-contained world module: MUST NOT import other `src/world/*` modules.
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CHUNK_LENGTH, ROAD_HALF_WIDTH, GALI_WIDTH } from '../core/levels.js';

const FRONT_X = ROAD_HALF_WIDTH + 3.0; // 10.5m from road center
const POLE_X = ROAD_HALF_WIDTH + 0.95; // 8.45m from road center (on sidewalk behind curb)
const GALI_RECESS_X = 0.48; // push shortcut-side facades behind physics outer wall (10.75m inner face)
const GALI_RAMP_MARGIN = 7.0; // matches map_gen.js ramp margin for tang_gali_split lanes

const FACADE_STYLES = [
  { key: 'ochre', wall: '#d6a44e', trim: '#faf0d7', shutter: '#1e4d6b', parapet: '#c48f3d' },
  { key: 'terracotta', wall: '#c76d4a', trim: '#f2dfd0', shutter: '#2e5945', parapet: '#b05a3a' },
  { key: 'rose', wall: '#c97b84', trim: '#fceff0', shutter: '#2c4c5c', parapet: '#b56671' },
  { key: 'mint', wall: '#6fa695', trim: '#f3f7f4', shutter: '#5c3b28', parapet: '#598d7d' },
  { key: 'skyblue', wall: '#5e96ba', trim: '#edf6fc', shutter: '#7a4b2b', parapet: '#4b7fa1' },
  { key: 'cream', wall: '#dfd0b8', trim: '#fffaf0', shutter: '#355c4b', parapet: '#cbb99e' },
];

// interiorType: 0 = chai/dairy/pan, 1 = mithai/sweets, 2 = cloth/garments, 3 = general/medical/hardware
const KANPUR_SHOPS = [
  { titleHi: 'गुप्ता चाय स्टॉल', subtitleEn: 'Gupta Chai', bg: '#b91c1c', accent: '#ffd166', style: 'ornate', interiorType: 0 },
  { titleHi: 'शर्मा स्वीट्स', subtitleEn: 'Sharma Sweets', bg: '#9a3412', accent: '#fde047', style: 'ornate', interiorType: 1 },
  { titleHi: 'कानपुर हार्डवेयर', subtitleEn: 'Kanpur Hardware', bg: '#1e3a8a', accent: '#facc15', style: 'classic', interiorType: 3 },
  { titleHi: 'त्रिवेदी मेडिकल', subtitleEn: 'Trivedi Medical', bg: '#065f46', accent: '#ecfdf5', style: 'classic', interiorType: 3 },
  { titleHi: 'बजाज क्लॉथ हाउस', subtitleEn: 'Bajaj Cloth House', bg: '#701a75', accent: '#fde68a', style: 'ornate', interiorType: 2 },
  { titleHi: 'पंडित जी पान भंडार', subtitleEn: 'Pandit Pan', bg: '#14532d', accent: '#fed7aa', style: 'classic', interiorType: 0 },
  { titleHi: 'नवीन इलेक्ट्रॉनिक्स', subtitleEn: 'Naveen Electronics', bg: '#0f172a', accent: '#38bdf8', style: 'classic', interiorType: 3 },
  { titleHi: 'केसर डेयरी', subtitleEn: 'Kesar Dairy', bg: '#92400e', accent: '#fef08a', style: 'ornate', interiorType: 0 },
  { titleHi: 'आर्यन ऑटो पार्ट्स', subtitleEn: 'Aryan Auto Parts', bg: '#7f1d1d', accent: '#fbbf24', style: 'classic', interiorType: 3 },
  { titleHi: 'शुक्ला बुक डिपो', subtitleEn: 'Shukla Book Depot', bg: '#1e40af', accent: '#fde047', style: 'classic', interiorType: 3 },
];

const AWNING_PALETTES = [
  { kind: 'striped', a: '#c2410c', b: '#fef3c7' }, // saffron-cream
  { kind: 'striped', a: '#b91c1c', b: '#f8fafc' }, // red-white
  { kind: 'striped', a: '#047857', b: '#fef08a' }, // green-yellow
  { kind: 'striped', a: '#1d4ed8', b: '#f1f5f9' }, // royal-white
  { kind: 'tin', base: '#6f7e8a', rust: '#8c5338' }, // weathered galvanized tin
  { kind: 'tin', base: '#5f7a72', rust: '#7d4f38' }, // painted teal tin
  { kind: 'tin', base: '#85584a', rust: '#5e3d33' }, // faded terracotta tin
];

const AWNING_ATLAS_SLOTS = 8;
const AWNING_SLOT_H = 64;
const AWNING_ATLAS_H = AWNING_ATLAS_SLOTS * AWNING_SLOT_H; // 512px

const BOARD_ATLAS_COLS = 2;
const BOARD_SLOT_W = 512;
const BOARD_SLOT_H = 192;
const BOARD_SLOT_PAD = 4;

// Sun-faded dusty cotton/linen tones for authentic Kanpur balcony laundry
const CLOTH_COLORS = [
  0xb57b42, // muted saffron cotton
  0x4b5a70, // faded indigo kurta
  0xcbc1ad, // off-white sun-bleached cream linen
  0x51716c, // dusty teal dupatta
  0x9b5a49, // faded terracotta cotton
  0x9e9072, // dusty khaki towel
  0x7e5a63, // sun-faded dusty rose
  0xb09866, // muted ochre linen
];
const BUNTING_COLORS = [0xff7a00, 0xe11d74, 0x06b6d4, 0xfacc15, 0x10b981, 0xef4444];

// Module-level cache for static procedural CanvasTextures shared safely across chunks.
// Individual chunk dispose() frees per-chunk merged geometries, InstancedMeshes, and materials,
// leaving these shared GPU textures intact for active/future chunks.
const _texCache = {
  shutter: undefined,
  awningAtlas: undefined,
  brick: undefined,
  distantTower: undefined,
  shopInteriors: undefined,
  cloth: undefined,
  galiArch: new Map(),
  shopBoardAtlases: new WeakMap(),
  shopBoardAtlasNull: new Map(),
};

const _scratchMat = new THREE.Matrix4();
const _scratchPos = new THREE.Vector3();
const _scratchQuat = new THREE.Quaternion();
const _scratchEuler = new THREE.Euler();
const _scratchScale = new THREE.Vector3();
const _scratchColor = new THREE.Color();

function composeMat(x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
  _scratchPos.set(x, y, z);
  _scratchEuler.set(rx, ry, rz);
  _scratchQuat.setFromEuler(_scratchEuler);
  _scratchScale.set(sx, sy, sz);
  return _scratchMat.compose(_scratchPos, _scratchQuat, _scratchScale);
}

function createFallbackRng(seed = 1337) {
  let s = (Math.floor(seed) >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function makeCanvas(w, h) {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  return null;
}

function createTracker() {
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  const instanced = new Set();

  return {
    geo(g) {
      if (g) geometries.add(g);
      return g;
    },
    mat(m) {
      if (m) materials.add(m);
      return m;
    },
    tex(t) {
      if (t) textures.add(t);
      return t;
    },
    inst(im) {
      if (im) instanced.add(im);
      return im;
    },
    dispose() {
      for (const im of instanced) {
        try {
          if (typeof im.dispose === 'function') im.dispose();
        } catch {
          // Ignore already disposed instanced mesh
        }
      }
      instanced.clear();
      for (const g of geometries) {
        try {
          g.dispose();
        } catch {
          // Ignore already disposed geometry
        }
      }
      geometries.clear();
      for (const m of materials) {
        try {
          m.dispose();
        } catch {
          // Ignore already disposed material
        }
      }
      materials.clear();
      for (const t of textures) {
        try {
          t.dispose();
        } catch {
          // Ignore already disposed texture
        }
      }
      textures.clear();
    },
  };
}

/**
 * Collects static chunk geometries by material/shadow bucket and merges each bucket
 * into a single BufferGeometry draw call via `mergeGeometries`.
 */
function createBatchCollector() {
  const buckets = new Map();

  function ensureBucket(key, mat, castShadow, receiveShadow, vertexColors) {
    let b = buckets.get(key);
    if (!b) {
      b = { key, mat, castShadow: !!castShadow, receiveShadow: !!receiveShadow, vertexColors: !!vertexColors, geoms: [] };
      buckets.set(key, b);
    }
    return b;
  }

  function normalizeAndClone(baseGeo, matrix, options) {
    const g = baseGeo.index ? baseGeo.toNonIndexed() : baseGeo.clone();
    const pos = g.getAttribute('position');
    if (!pos) {
      g.dispose();
      return null;
    }
    const vertCount = pos.count;

    if (!g.getAttribute('normal')) {
      g.computeVertexNormals();
    }
    let uv = g.getAttribute('uv');
    if (!uv) {
      uv = new THREE.Float32BufferAttribute(new Float32Array(vertCount * 2), 2);
      g.setAttribute('uv', uv);
    }

    // Apply optional UV remapping (atlas slots, repeats, story crops)
    if (options.uvRemap) {
      const { uScale = 1, uOffset = 0, vScale = 1, vOffset = 0 } = options.uvRemap;
      for (let i = 0; i < vertCount; i += 1) {
        uv.setXY(i, uv.getX(i) * uScale + uOffset, uv.getY(i) * vScale + vOffset);
      }
      uv.needsUpdate = true;
    }

    // Strip any extra non-standard attributes so mergeGeometries never mismatches
    for (const attrName of Object.keys(g.attributes)) {
      if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
        g.deleteAttribute(attrName);
      }
    }

    if (options.vertexColors) {
      const colors = new Float32Array(vertCount * 3);
      if (options.color != null) {
        if (typeof options.color === 'string' || typeof options.color === 'number') {
          _scratchColor.set(options.color);
        } else {
          _scratchColor.copy(options.color);
        }
      } else {
        _scratchColor.setRGB(1, 1, 1);
      }
      for (let i = 0; i < vertCount; i += 1) {
        const idx = i * 3;
        colors[idx] = _scratchColor.r;
        colors[idx + 1] = _scratchColor.g;
        colors[idx + 2] = _scratchColor.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    }

    if (matrix) {
      g.applyMatrix4(matrix);
    }
    return g;
  }

  return {
    add(key, baseGeo, matrix, opts) {
      if (!baseGeo || !opts?.mat) return;
      const b = ensureBucket(key, opts.mat, opts.castShadow, opts.receiveShadow, opts.vertexColors);
      const g = normalizeAndClone(baseGeo, matrix, b.vertexColors ? { ...opts, vertexColors: true } : opts);
      if (g) b.geoms.push(g);
    },
    flush(parent, tracker) {
      for (const b of buckets.values()) {
        if (b.geoms.length === 0) continue;
        let merged = null;
        if (b.geoms.length === 1) {
          merged = b.geoms[0];
        } else {
          merged = mergeGeometries(b.geoms, false);
          for (const g of b.geoms) {
            g.dispose();
          }
        }
        b.geoms.length = 0;
        if (!merged) continue;
        merged.computeBoundingSphere();
        tracker.geo(merged);
        const mesh = new THREE.Mesh(merged, b.mat);
        mesh.name = `batch_${b.key}`;
        mesh.castShadow = b.castShadow;
        mesh.receiveShadow = b.receiveShadow;
        parent.add(mesh);
      }
      buckets.clear();
    },
  };
}

function createLocalColorTexture(canvas, { repeatX = 1, repeatY = 1, clampY = false } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = repeatX > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = clampY ? THREE.ClampToEdgeWrapping : repeatY > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function getShutterTexture() {
  if (_texCache.shutter !== undefined) return _texCache.shutter;
  const c = makeCanvas(128, 128);
  if (!c) {
    _texCache.shutter = null;
    return null;
  }
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#626b73';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 8) {
    ctx.fillStyle = y % 16 === 0 ? '#79848d' : '#4d555c';
    ctx.fillRect(0, y, 128, 4);
    ctx.fillStyle = '#2f353a';
    ctx.fillRect(0, y + 6, 128, 2);
  }
  const g = ctx.createLinearGradient(0, 72, 0, 128);
  g.addColorStop(0, 'rgba(165, 132, 92, 0)');
  g.addColorStop(1, 'rgba(130, 96, 62, 0.36)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 72, 128, 56);
  ctx.fillStyle = 'rgba(24, 28, 32, 0.25)';
  ctx.fillRect(58, 108, 12, 8);
  _texCache.shutter = createLocalColorTexture(c);
  return _texCache.shutter;
}

function getBrickTexture() {
  if (_texCache.brick !== undefined) return _texCache.brick;
  const c = makeCanvas(128, 128);
  if (!c) {
    _texCache.brick = null;
    return null;
  }
  const ctx = c.getContext('2d');
  // Warm dusty lime mortar base
  ctx.fillStyle = '#b99f84';
  ctx.fillRect(0, 0, 128, 128);
  const brickH = 14;
  const brickW = 30;
  const tones = ['#9d5139', '#8e452f', '#a85a40', '#84402c', '#984e36'];
  let row = 0;
  for (let y = 0; y < 128; y += brickH + 2) {
    const xOff = row % 2 === 0 ? 0 : -16;
    for (let x = xOff; x < 128; x += brickW + 2) {
      const idx = Math.abs(row * 7 + Math.floor((x + 32) / 11)) % tones.length;
      ctx.fillStyle = tones[idx];
      ctx.fillRect(x, y, brickW, brickH);
      ctx.fillStyle = 'rgba(255, 224, 185, 0.12)';
      ctx.fillRect(x, y, brickW, 2);
      ctx.fillStyle = 'rgba(40, 18, 10, 0.16)';
      ctx.fillRect(x, y + brickH - 2, brickW, 2);
    }
    row += 1;
  }
  // Subtle lower street-dust grime
  const dust = ctx.createLinearGradient(0, 76, 0, 128);
  dust.addColorStop(0, 'rgba(130, 104, 78, 0)');
  dust.addColorStop(1, 'rgba(92, 68, 48, 0.28)');
  ctx.fillStyle = dust;
  ctx.fillRect(0, 76, 128, 52);

  _texCache.brick = createLocalColorTexture(c, { repeatX: 2, repeatY: 1 });
  return _texCache.brick;
}

function getAwningAtlasTexture() {
  if (_texCache.awningAtlas !== undefined) return _texCache.awningAtlas;
  const c = makeCanvas(128, AWNING_ATLAS_H);
  if (!c) {
    _texCache.awningAtlas = null;
    return null;
  }
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#8b5e3c';
  ctx.fillRect(0, 0, 128, AWNING_ATLAS_H);

  for (let i = 0; i < AWNING_PALETTES.length; i += 1) {
    const pal = AWNING_PALETTES[i];
    const y0 = i * AWNING_SLOT_H;
    if (pal.kind === 'striped') {
      const stripeW = 16;
      for (let x = 0; x < 128; x += stripeW) {
        ctx.fillStyle = (x / stripeW) % 2 === 0 ? pal.a : pal.b;
        ctx.fillRect(x, y0, stripeW, AWNING_SLOT_H);
      }
      const g = ctx.createLinearGradient(0, y0, 0, y0 + AWNING_SLOT_H);
      g.addColorStop(0, 'rgba(255,245,220,0.16)');
      g.addColorStop(0.78, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(30,18,12,0.28)');
      ctx.fillStyle = g;
      ctx.fillRect(0, y0, 128, AWNING_SLOT_H);
    } else {
      ctx.fillStyle = pal.base;
      ctx.fillRect(0, y0, 128, AWNING_SLOT_H);
      for (let x = 0; x < 128; x += 8) {
        ctx.fillStyle = 'rgba(255,255,255,0.13)';
        ctx.fillRect(x, y0, 3, AWNING_SLOT_H);
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.fillRect(x + 4, y0, 3, AWNING_SLOT_H);
      }
      ctx.fillStyle = pal.rust;
      ctx.globalAlpha = 0.42;
      ctx.fillRect(10, y0 + 42, 24, 22);
      ctx.fillRect(68, y0 + 36, 30, 28);
      ctx.fillRect(104, y0 + 18, 12, 46);
      ctx.globalAlpha = 1;
    }
  }
  const tex = createLocalColorTexture(c, { repeatX: 2, repeatY: 1, clampY: true });
  // Set repeat back to 1,1 so manual atlas UV remapping works cleanly while wrapS wraps stripes
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(1, 1);
  _texCache.awningAtlas = tex;
  return _texCache.awningAtlas;
}

function paintOrganicNoise(ctx, rng, count, alpha = 0.06) {
  for (let i = 0; i < count; i += 1) {
    const nx = rng() * 256;
    const ny = rng() * 256;
    const nw = 1 + rng() * 3;
    const nh = 1 + rng() * 2.5;
    ctx.fillStyle = rng() > 0.5 ? `rgba(255, 224, 178, ${(alpha * 0.55).toFixed(3)})` : `rgba(18, 10, 6, ${alpha.toFixed(3)})`;
    ctx.fillRect(nx, ny, nw, nh);
  }
}

function drawHangingSachetStrip(ctx, x, yStart, colors, count = 5, rng = createFallbackRng(41)) {
  let sy = yStart;
  for (let i = 0; i < count; i += 1) {
    const pw = 10 + Math.floor(rng() * 5);
    const ph = 13 + Math.floor(rng() * 7);
    const xJit = Math.round((rng() - 0.5) * 4);
    const px = x + xJit;
    // Soft cast shadow behind overlapping packet
    ctx.fillStyle = 'rgba(14, 8, 4, 0.52)';
    ctx.fillRect(px + 2, sy + 4, pw, ph);
    // Hanging twine
    ctx.fillStyle = '#241812';
    ctx.fillRect(x + 5, sy, 1.5, ph + 6);
    // Muted crinkled packet body
    ctx.fillStyle = colors[(i + Math.floor(rng() * colors.length)) % colors.length];
    ctx.fillRect(px, sy + 2, pw, ph);
    // Subtle top foil highlight & bottom crimp shadow
    ctx.fillStyle = 'rgba(255, 232, 194, 0.14)';
    ctx.fillRect(px + 1, sy + 3, pw - 2, 3);
    ctx.fillStyle = 'rgba(16, 10, 6, 0.34)';
    ctx.fillRect(px, sy + ph - 1, pw, 3);
    sy += ph + 3 + Math.floor(rng() * 5);
  }
}

/**
 * Paints deep recessed interior backdrop positioned for the VISIBLE opening below the
 * half-raised rolling shutter (canvas y=0..50 is hidden behind the shutter; y=50..256 is visible).
 */
function paintShopBackdrop(ctx, wallTop, wallMid, wallDeep, bulbX = 128, bulbY = 82) {
  // Base recessed plaster gradient
  const bg = ctx.createLinearGradient(0, 0, 0, 256);
  bg.addColorStop(0, '#140d09');
  bg.addColorStop(0.24, '#1c140f');
  bg.addColorStop(0.46, wallTop);
  bg.addColorStop(0.76, wallMid);
  bg.addColorStop(1, wallDeep);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 256);

  // Perspective recessed side wall bevels for genuine box depth
  ctx.fillStyle = 'rgba(16, 10, 6, 0.42)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(36, 56);
  ctx.lineTo(36, 256);
  ctx.lineTo(0, 256);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(256, 0);
  ctx.lineTo(220, 56);
  ctx.lineTo(220, 256);
  ctx.lineTo(256, 256);
  ctx.closePath();
  ctx.fill();

  // Warm tungsten bulb pool just BELOW the shutter lip (visible at y=72..170)
  const pool = ctx.createRadialGradient(bulbX, bulbY + 18, 6, bulbX, bulbY + 34, 118);
  pool.addColorStop(0, 'rgba(255, 207, 134, 0.42)');
  pool.addColorStop(0.35, 'rgba(218, 152, 76, 0.22)');
  pool.addColorStop(0.7, 'rgba(110, 66, 30, 0.08)');
  pool.addColorStop(1, 'rgba(20, 12, 8, 0)');
  ctx.fillStyle = pool;
  ctx.fillRect(0, 40, 256, 200);
}

/**
 * Heavy ambient-occlusion shadow overlay under the awning & shutter lip (top 28-35% of visible
 * shop opening), dark side jamb vignettes, hanging tungsten bulb filament, and lower grime.
 * Drawn LAST over all merchandise so interiors read genuinely recessed inside a brick wall.
 */
function paintShopRecessAO(ctx, bulbX = 128, bulbY = 82) {
  // Subtle hanging bulb cord + soft amber bulb positioned visibly below shutter bottom (y=50)
  ctx.fillStyle = '#18110c';
  ctx.fillRect(bulbX - 1, 44, 2, Math.max(8, bulbY - 46));
  const halo = ctx.createRadialGradient(bulbX, bulbY, 1, bulbX, bulbY, 26);
  halo.addColorStop(0, 'rgba(255, 232, 180, 0.82)');
  halo.addColorStop(0.35, 'rgba(255, 198, 110, 0.34)');
  halo.addColorStop(1, 'rgba(255, 170, 76, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(bulbX - 30, bulbY - 30, 60, 60);
  ctx.fillStyle = '#ffe9bd';
  ctx.beginPath();
  ctx.arc(bulbX, bulbY, 3.2, 0, Math.PI * 2);
  ctx.fill();

  // Deep awning + rolling shutter overhang shadow (covers visible top band y=50..118)
  const topAO = ctx.createLinearGradient(0, 0, 0, 124);
  topAO.addColorStop(0, 'rgba(18, 11, 7, 0.96)');
  topAO.addColorStop(0.42, 'rgba(24, 15, 10, 0.88)');
  topAO.addColorStop(0.68, 'rgba(28, 20, 15, 0.56)');
  topAO.addColorStop(0.88, 'rgba(28, 20, 15, 0.16)');
  topAO.addColorStop(1, 'rgba(28, 20, 15, 0)');
  ctx.fillStyle = topAO;
  ctx.fillRect(0, 0, 256, 124);

  // Heavy side jamb vignettes framing recessed brick depth
  const leftAO = ctx.createLinearGradient(0, 0, 52, 0);
  leftAO.addColorStop(0, 'rgba(16, 10, 6, 0.86)');
  leftAO.addColorStop(0.45, 'rgba(20, 13, 8, 0.44)');
  leftAO.addColorStop(1, 'rgba(20, 13, 8, 0)');
  ctx.fillStyle = leftAO;
  ctx.fillRect(0, 0, 52, 256);

  const rightAO = ctx.createLinearGradient(256, 0, 204, 0);
  rightAO.addColorStop(0, 'rgba(16, 10, 6, 0.86)');
  rightAO.addColorStop(0.45, 'rgba(20, 13, 8, 0.44)');
  rightAO.addColorStop(1, 'rgba(20, 13, 8, 0)');
  ctx.fillStyle = rightAO;
  ctx.fillRect(204, 0, 52, 256);

  // Bottom plinth/floor occlusion shadow
  const botAO = ctx.createLinearGradient(0, 206, 0, 256);
  botAO.addColorStop(0, 'rgba(18, 11, 7, 0)');
  botAO.addColorStop(0.55, 'rgba(18, 11, 7, 0.42)');
  botAO.addColorStop(1, 'rgba(14, 8, 5, 0.78)');
  ctx.fillStyle = botAO;
  ctx.fillRect(0, 206, 256, 50);
}

/**
 * Generates and caches 4 distinct moody, deeply recessed Indian shop interior CanvasTextures:
 * 0: Chai / Dairy / Kirana (brass kettle counter, slumped jute sacks, amber glass jars, uneven sachets)
 * 1: Mithai / Sweets (dim warm glass case, steel/brass parats, stacked maroon/gold sweet boxes)
 * 2: Cloth / Garment House (draped vertical sarees with folds, shadowed wooden cubbies of muted cloth)
 * 3: General / Medical / Hardware (dark steel racks, cartons, tins, coiled hose, recessed doorway)
 */
function getShopInteriorTextures() {
  if (_texCache.shopInteriors !== undefined) return _texCache.shopInteriors;
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    _texCache.shopInteriors = null;
    return null;
  }

  const textures = [];

  // 0: Chai / Dairy / Kirana — warm smoky timber, brass kettle, jute sacks, amber jars
  {
    const rng = createFallbackRng(101);
    const c = makeCanvas(256, 256);
    const ctx = c.getContext('2d');
    paintShopBackdrop(ctx, '#4f3522', '#3d2819', '#21150e', 138, 86);

    // Asymmetric dark teak wall shelf (left-center recess, NOT a full neon grid)
    ctx.fillStyle = '#2c1c12';
    ctx.fillRect(42, 116, 136, 5);
    ctx.fillRect(42, 152, 136, 5);
    // Vertical shelf brackets
    ctx.fillStyle = '#22150d';
    ctx.fillRect(44, 92, 4, 88);
    ctx.fillRect(172, 92, 4, 88);

    // Muted glass/tin jars with irregular spacing & dark gaps
    const jarTones = ['#7a5a32', '#64452b', '#877048', '#52493e', '#6f422b', '#8c693a'];
    const jarXs = [50, 68, 94, 118, 134, 152];
    for (let i = 0; i < jarXs.length; i += 1) {
      if (i !== 2) {
        const jh = 16 + (i % 3) * 5;
        ctx.fillStyle = jarTones[i % jarTones.length];
        ctx.fillRect(jarXs[i], 116 - jh, 11 + (i % 2) * 3, jh);
        ctx.fillStyle = 'rgba(255, 224, 168, 0.22)';
        ctx.fillRect(jarXs[i] + 2, 118 - jh, 2, jh - 4);
        ctx.fillStyle = '#332a23';
        ctx.fillRect(jarXs[i] - 1, 113 - jh, 13 + (i % 2) * 3, 4);
      }
      if (i !== 4) {
        const jh2 = 14 + ((i * 3) % 8);
        ctx.fillStyle = jarTones[(i + 2) % jarTones.length];
        ctx.fillRect(jarXs[i] + 2, 152 - jh2, 12, jh2);
        ctx.fillStyle = '#403830';
        ctx.fillRect(jarXs[i] + 1, 149 - jh2, 14, 4);
      }
    }

    // Small dark framed wall menu/poster on upper right
    ctx.fillStyle = '#241811';
    ctx.fillRect(190, 92, 34, 46);
    ctx.fillStyle = '#5c4632';
    ctx.fillRect(194, 96, 26, 38);
    ctx.fillStyle = '#8b6f47';
    ctx.fillRect(198, 102, 18, 4);
    ctx.fillRect(198, 110, 14, 3);

    // Uneven hanging sachet strips tucked along side jambs
    drawHangingSachetStrip(ctx, 18, 62, ['#6e3226', '#8a622a', '#485a3a', '#594235'], 5, rng);
    drawHangingSachetStrip(ctx, 224, 68, ['#73532a', '#5b2b27', '#3f4f52', '#7a5d36'], 4, rng);

    // Slumped jute gunny sacks resting at lower left
    for (const [sx, sy, sw, sh, tone] of [
      [28, 198, 38, 48, '#6e563b'],
      [56, 206, 32, 42, '#5e4931'],
    ]) {
      ctx.fillStyle = tone;
      ctx.beginPath();
      ctx.ellipse(sx + sw * 0.5, sy + sh * 0.55, sw * 0.52, sh * 0.48, -0.06, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(20, 12, 6, 0.36)';
      ctx.beginPath();
      ctx.ellipse(sx + sw * 0.62, sy + sh * 0.62, sw * 0.36, sh * 0.4, 0, 0, Math.PI * 2);
      ctx.fill();
      // Folded sack tie
      ctx.fillStyle = '#3b2b1d';
      ctx.fillRect(sx + sw * 0.34, sy + 6, sw * 0.32, 4);
    }

    // Weathered teak chai counter (offset right so silhouettes read asymmetrically)
    ctx.fillStyle = '#3a2214';
    ctx.fillRect(88, 188, 146, 68);
    ctx.fillStyle = '#634128';
    ctx.fillRect(82, 182, 154, 9);
    // Vertical plank grooves on counter front
    ctx.fillStyle = 'rgba(18, 10, 6, 0.42)';
    for (let px = 104; px < 230; px += 18) {
      ctx.fillRect(px, 191, 2, 65);
    }

    // Aged brass chai kettle silhouette lit softly by the overhead bulb pool
    ctx.fillStyle = '#8b6830';
    ctx.beginPath();
    ctx.ellipse(134, 168, 16, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#b48a42';
    ctx.beginPath();
    ctx.ellipse(129, 164, 5, 8, -0.2, 0, Math.PI * 2);
    ctx.fill();
    // Kettle spout & handle
    ctx.strokeStyle = '#6e4f22';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(118, 168);
    ctx.lineTo(108, 158);
    ctx.moveTo(148, 162);
    ctx.arc(148, 168, 7, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.stroke();
    ctx.fillStyle = '#40342b';
    ctx.fillRect(126, 152, 16, 4);
    // Faint warm steam wisp above kettle
    ctx.fillStyle = 'rgba(255, 232, 196, 0.14)';
    ctx.beginPath();
    ctx.ellipse(110, 142, 6, 12, 0.3, 0, Math.PI * 2);
    ctx.fill();

    // Terracotta kulhad tumblers & steel tray on counter
    ctx.fillStyle = '#6e6a64';
    ctx.fillRect(166, 178, 46, 4);
    for (let k = 0; k < 4; k += 1) {
      ctx.fillStyle = k < 2 ? '#8f4f32' : '#7b8085';
      ctx.fillRect(170 + k * 10, 167, 7, 11);
    }

    paintOrganicNoise(ctx, rng, 180, 0.08);
    paintShopRecessAO(ctx, 138, 86);
    textures.push(createLocalColorTexture(c));
  }

  // 1: Mithai / Sweets Shop — deep warm wood, steel parats, dimmed glass mithai counter
  {
    const rng = createFallbackRng(202);
    const c = makeCanvas(256, 256);
    const ctx = c.getContext('2d');
    paintShopBackdrop(ctx, '#583823', '#422819', '#24140d', 124, 82);

    // Tall rear wooden & stainless rack with large brass/steel parats (round platters)
    ctx.fillStyle = '#331f13';
    ctx.fillRect(34, 108, 188, 5);
    ctx.fillRect(34, 144, 188, 5);
    // Stacked muted maroon/gold sweet boxes on left shelf (uneven heights, some empty space)
    const boxTones = ['#6b2323', '#7a4b21', '#5a2026', '#8a652d'];
    const boxSpots = [42, 68, 96, 146, 176];
    for (let i = 0; i < boxSpots.length; i += 1) {
      const bx = boxSpots[i];
      const stacks = 1 + (i % 3);
      for (let st = 0; st < stacks; st += 1) {
        const bw = 20 + (i % 2) * 3;
        const bh = 9;
        const by = 108 - (st + 1) * bh;
        ctx.fillStyle = boxTones[(i + st) % boxTones.length];
        ctx.fillRect(bx + (st % 2), by, bw, bh - 1);
        ctx.fillStyle = 'rgba(218, 178, 96, 0.45)';
        ctx.fillRect(bx + (st % 2), by + 3, bw, 1.5);
      }
    }
    // Round gleaming-dull steel/brass parats on lower rear shelf
    for (const [px, col] of [
      [78, '#7d7a72'],
      [126, '#8f7240'],
      [172, '#6d6e6e'],
    ]) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(px, 134, 18, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 224, 172, 0.22)';
      ctx.beginPath();
      ctx.ellipse(px - 4, 132, 9, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Dark mahogany base beneath glass display case
    ctx.fillStyle = '#381e12';
    ctx.fillRect(22, 198, 212, 58);
    ctx.fillStyle = '#6d4b2b';
    ctx.fillRect(20, 194, 216, 6);

    // Dim warm glass mithai showcase (muted saffron, terracotta, cream — NO neon!)
    ctx.fillStyle = '#2d1e14';
    ctx.fillRect(26, 152, 204, 42);
    // Warm subtle inner pool illuminating mithai trays
    const caseGlow = ctx.createRadialGradient(128, 170, 8, 128, 174, 92);
    caseGlow.addColorStop(0, 'rgba(232, 180, 102, 0.36)');
    caseGlow.addColorStop(1, 'rgba(40, 24, 14, 0)');
    ctx.fillStyle = caseGlow;
    ctx.fillRect(26, 152, 204, 42);

    const sweetTones = ['#b07b2e', '#9c5627', '#b5a387', '#6c7548', '#a36b2c'];
    for (let t = 0; t < 5; t += 1) {
      const tx = 34 + t * 38;
      // Steel tray lip
      ctx.fillStyle = '#6c6862';
      ctx.fillRect(tx, 184, 30, 6);
      // Soft mounded laddoo / barfi silhouettes
      ctx.fillStyle = sweetTones[t];
      for (let m = 0; m < 3; m += 1) {
        ctx.beginPath();
        ctx.arc(tx + 7 + m * 8, 180, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(tx + 11, 173, 4.5, 0, Math.PI * 2);
      ctx.arc(tx + 19, 173, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Diagonal glass reflection streaks + thin tarnished brass frame
    ctx.fillStyle = 'rgba(255, 232, 194, 0.11)';
    ctx.beginPath();
    ctx.moveTo(52, 152);
    ctx.lineTo(74, 152);
    ctx.lineTo(48, 194);
    ctx.lineTo(28, 194);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(156, 152);
    ctx.lineTo(166, 152);
    ctx.lineTo(142, 194);
    ctx.lineTo(132, 194);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#755c37';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(26, 152, 204, 42);

    paintOrganicNoise(ctx, rng, 170, 0.07);
    paintShopRecessAO(ctx, 124, 82);
    textures.push(createLocalColorTexture(c));
  }

  // 2: Cloth / Garment House — draped hanging sarees & shadowed wooden cubbies of muted fabrics
  {
    const rng = createFallbackRng(303);
    const c = makeCanvas(256, 256);
    const ctx = c.getContext('2d');
    paintShopBackdrop(ctx, '#47362b', '#33251d', '#1c140f', 128, 80);

    // Dark rear wooden cubby shelving with harmonious earthy cloth stacks (some empty bays)
    const clothPal = ['#6e3538', '#39465c', '#8a6b3d', '#3e5e57', '#9c8e78', '#5e443b', '#754d39'];
    for (let r = 0; r < 2; r += 1) {
      const sy = 96 + r * 42;
      ctx.fillStyle = '#291a12';
      ctx.fillRect(46, sy + 30, 164, 5);
      for (let col = 0; col < 4; col += 1) {
        const cx = 50 + col * 40;
        ctx.fillStyle = '#241710';
        ctx.fillRect(cx - 2, sy - 2, 3, 34);
        if (r === 0 && col === 2) continue; // natural empty recess
        const stackCount = 3 + ((col + r) % 2);
        for (let st = 0; st < stackCount; st += 1) {
          ctx.fillStyle = clothPal[(r * 4 + col * 2 + st) % clothPal.length];
          ctx.fillRect(cx + 2, sy + 23 - st * 6, 32, 5.5);
          ctx.fillStyle = 'rgba(20, 12, 8, 0.32)';
          ctx.fillRect(cx + 2, sy + 27 - st * 6, 32, 1.5);
        }
      }
    }

    // Draped vertical sarees/dupattas hanging on left & right sides with soft vertical fold shading
    const drawDrapedBolts = (x, w, h, baseHex, borderHex) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(x, 56, w, h);
      const folds = 3;
      for (let f = 0; f < folds; f += 1) {
        const fx = x + (w / folds) * f;
        const fg = ctx.createLinearGradient(fx, 0, fx + w / folds, 0);
        fg.addColorStop(0, 'rgba(18, 10, 6, 0.38)');
        fg.addColorStop(0.5, 'rgba(255, 224, 180, 0.10)');
        fg.addColorStop(1, 'rgba(18, 10, 6, 0.32)');
        ctx.fillStyle = fg;
        ctx.fillRect(fx, 56, w / folds, h);
      }
      ctx.fillStyle = borderHex;
      ctx.fillRect(x + w - 5, 56, 3, h);
      ctx.fillRect(x, 56 + h - 8, w, 4);
    };
    drawDrapedBolts(12, 28, 128, '#662b33', '#9d7c41');
    drawDrapedBolts(214, 28, 124, '#2c4c48', '#a08c63');

    // Broad dark-wood inspection counter with soft draped cream/indigo fabric roll
    ctx.fillStyle = '#361f14';
    ctx.fillRect(16, 186, 224, 70);
    ctx.fillStyle = '#5c3c27';
    ctx.fillRect(12, 180, 232, 8);
    // Unfolded muted saffron-maroon cloth draped organically across counter edge
    ctx.fillStyle = '#733834';
    ctx.beginPath();
    ctx.moveTo(86, 180);
    ctx.lineTo(148, 180);
    ctx.lineTo(144, 218);
    ctx.quadraticCurveTo(116, 226, 90, 216);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#997a46';
    ctx.fillRect(90, 208, 54, 4);
    // Rolled khadi bolt resting beside it
    ctx.fillStyle = '#a3957f';
    ctx.fillRect(164, 169, 36, 11);
    ctx.fillStyle = '#6d6253';
    ctx.beginPath();
    ctx.ellipse(164, 174.5, 4, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();

    paintOrganicNoise(ctx, rng, 190, 0.08);
    paintShopRecessAO(ctx, 128, 80);
    textures.push(createLocalColorTexture(c));
  }

  // 3: General / Medical / Hardware — dark slotted-angle racks, cartons, tins, coiled hose, doorway
  {
    const rng = createFallbackRng(404);
    const c = makeCanvas(256, 256);
    const ctx = c.getContext('2d');
    paintShopBackdrop(ctx, '#413b35', '#2e2925', '#1a1613', 148, 84);

    // Dark recessed back-room doorway on left third for dramatic depth contrast
    ctx.fillStyle = '#15100d';
    ctx.fillRect(28, 82, 48, 118);
    ctx.strokeStyle = '#3d332a';
    ctx.lineWidth = 3;
    ctx.strokeRect(28, 82, 48, 118);

    // Slotted-angle dark steel shelving on center-right
    ctx.fillStyle = '#2d3133';
    ctx.fillRect(92, 76, 4, 114);
    ctx.fillRect(162, 76, 4, 114);
    ctx.fillRect(222, 76, 4, 114);
    for (const sy of [112, 146, 178]) {
      ctx.fillStyle = '#34393b';
      ctx.fillRect(92, sy, 134, 4);
    }

    // Muted corrugated cartons & paint tins (earthy browns, slate, olive, aged rust)
    const cartonPal = ['#6e563e', '#5d4a37', '#7d664d', '#495247', '#61463a', '#4f5761'];
    for (let r = 0; r < 3; r += 1) {
      const sy = 112 + r * 34;
      let cx = 98;
      while (cx < 212) {
        const bw = 18 + Math.floor(rng() * 14);
        const bh = 16 + Math.floor(rng() * 11);
        if (rng() > 0.22) {
          ctx.fillStyle = cartonPal[Math.floor(rng() * cartonPal.length)];
          ctx.fillRect(cx, sy - bh, Math.min(bw, 218 - cx), bh);
          ctx.fillStyle = 'rgba(255, 232, 198, 0.12)';
          ctx.fillRect(cx, sy - bh, Math.min(bw, 218 - cx), 2);
          ctx.fillStyle = 'rgba(14, 10, 8, 0.34)';
          ctx.fillRect(cx + 2, sy - bh + 5, Math.min(bw - 4, 212 - cx), 2);
        }
        cx += bw + 4 + Math.floor(rng() * 5);
      }
    }

    // Hanging coiled dark hose / cable silhouette on far left wall strip
    ctx.strokeStyle = '#2a2623';
    ctx.lineWidth = 4;
    for (let ring = 0; ring < 3; ring += 1) {
      ctx.beginPath();
      ctx.ellipse(52, 118 + ring * 2, 14 - ring * 2, 18 - ring * 2, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Service counter silhouette across right-center with muted ledger & weighing scale
    ctx.fillStyle = '#2b2d30';
    ctx.fillRect(58, 190, 178, 66);
    ctx.fillStyle = '#605a52';
    ctx.fillRect(54, 184, 186, 8);
    // Cardboard shipping box + small muted register book
    ctx.fillStyle = '#755c42';
    ctx.fillRect(104, 166, 30, 18);
    ctx.fillStyle = '#4e5948';
    ctx.fillRect(172, 172, 24, 12);
    ctx.fillStyle = '#999284';
    ctx.fillRect(176, 175, 16, 2);

    paintOrganicNoise(ctx, rng, 200, 0.08);
    paintShopRecessAO(ctx, 148, 84);
    textures.push(createLocalColorTexture(c));
  }

  _texCache.shopInteriors = textures;
  return textures;
}

/**
 * Generates a subtle cotton-weave texture with vertical draped fabric folds and a softly
 * rounded/scalloped bottom hem alpha mask so balcony laundry reads like hung linen, not blocks.
 */
function getClothTexture() {
  if (_texCache.cloth !== undefined) return _texCache.cloth;
  const c = makeCanvas(64, 128);
  if (!c) {
    _texCache.cloth = null;
    return null;
  }
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 64, 128);

  // Draw slightly tapered cloth silhouette with soft rounded lower hem
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(4, 0);
  ctx.lineTo(60, 0);
  ctx.quadraticCurveTo(62, 68, 57, 118);
  ctx.quadraticCurveTo(44, 126, 32, 120);
  ctx.quadraticCurveTo(20, 127, 7, 117);
  ctx.quadraticCurveTo(2, 66, 4, 0);
  ctx.closePath();
  ctx.clip();

  // Warm neutral cotton base (tinted by vertexColors)
  ctx.fillStyle = '#ede8de';
  ctx.fillRect(0, 0, 64, 128);

  // Vertical fabric fold shadows (3 soft creases)
  const folds = ctx.createLinearGradient(0, 0, 64, 0);
  folds.addColorStop(0.0, 'rgba(32, 24, 18, 0.28)');
  folds.addColorStop(0.18, 'rgba(255, 250, 240, 0.14)');
  folds.addColorStop(0.36, 'rgba(28, 22, 18, 0.26)');
  folds.addColorStop(0.55, 'rgba(255, 250, 240, 0.16)');
  folds.addColorStop(0.74, 'rgba(28, 22, 18, 0.24)');
  folds.addColorStop(0.9, 'rgba(255, 250, 240, 0.10)');
  folds.addColorStop(1.0, 'rgba(32, 24, 18, 0.30)');
  ctx.fillStyle = folds;
  ctx.fillRect(0, 0, 64, 128);

  // Top rail-fold crease darkening + subtle damp/gravity shadow near lower hem
  const vShade = ctx.createLinearGradient(0, 0, 0, 128);
  vShade.addColorStop(0.0, 'rgba(24, 18, 14, 0.32)');
  vShade.addColorStop(0.12, 'rgba(24, 18, 14, 0.0)');
  vShade.addColorStop(0.76, 'rgba(24, 18, 14, 0.04)');
  vShade.addColorStop(1.0, 'rgba(24, 18, 14, 0.28)');
  ctx.fillStyle = vShade;
  ctx.fillRect(0, 0, 64, 128);

  // Subtle woven linen grain
  ctx.fillStyle = 'rgba(40, 32, 24, 0.06)';
  for (let y = 0; y < 128; y += 4) {
    ctx.fillRect(0, y, 64, 1);
  }
  ctx.restore();

  _texCache.cloth = createLocalColorTexture(c, { clampY: true });
  return _texCache.cloth;
}

/**
 * Draws a crisp fallback Hindi dukaan board directly onto a target rect of an atlas canvas
 * when `assets.createShopBoardTexture` is unavailable or returns a non-canvas texture.
 */
function paintFallbackShopBoardSlot(ctx, shop, dx, dy, w, h) {
  ctx.fillStyle = shop.bg || '#7f1d1d';
  ctx.fillRect(dx, dy, w, h);

  const grad = ctx.createLinearGradient(dx, dy, dx, dy + h);
  grad.addColorStop(0, 'rgba(255,255,255,0.12)');
  grad.addColorStop(0.5, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(25,14,8,0.28)');
  ctx.fillStyle = grad;
  ctx.fillRect(dx, dy, w, h);

  ctx.strokeStyle = shop.accent || '#fde047';
  ctx.lineWidth = shop.style === 'ornate' ? 8 : 6;
  ctx.strokeRect(dx + 10, dy + 10, w - 20, h - 20);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255, 250, 235, 0.72)';
  ctx.strokeRect(dx + 20, dy + 20, w - 40, h - 40);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 62px "Noto Sans Devanagari", sans-serif';
  ctx.fillStyle = 'rgba(20, 8, 4, 0.55)';
  ctx.fillText(shop.titleHi || '', dx + w * 0.5 + 3, dy + 86);
  ctx.fillStyle = shop.accent || '#fde047';
  ctx.fillText(shop.titleHi || '', dx + w * 0.5, dy + 82);

  ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
  ctx.fillRect(dx + 58, dy + 124, w - 116, 36);
  ctx.font = '600 22px "Noto Sans Devanagari", sans-serif';
  ctx.fillStyle = '#fff8ea';
  ctx.fillText(String(shop.subtitleEn || '').toUpperCase(), dx + w * 0.5, dy + 143);
}

/**
 * Packs a list of shop signboards into 1 shared dynamic CanvasTexture atlas (2×N grid at full
 * native 512×192 resolution per board with 4px bleed-clamp padding), cached safely by `assets`
 * object + shop key signature so all chunk signboards share 1 single draw call per chunk side
 * without duplicating VRAM across chunks.
 */
function getShopBoardAtlas(shops, assets) {
  const sig = shops.map((s) => s.subtitleEn || s.titleHi).join('|');
  const cacheMap =
    assets && typeof assets === 'object'
      ? (_texCache.shopBoardAtlases.get(assets) || (() => {
          const m = new Map();
          _texCache.shopBoardAtlases.set(assets, m);
          return m;
        })())
      : _texCache.shopBoardAtlasNull;

  if (cacheMap.has(sig)) return cacheMap.get(sig);

  const cols = BOARD_ATLAS_COLS;
  const rows = Math.max(1, Math.ceil(shops.length / cols));
  const cellW = BOARD_SLOT_W + BOARD_SLOT_PAD * 2;
  const cellH = BOARD_SLOT_H + BOARD_SLOT_PAD * 2;
  const atlasW = cols * cellW;
  const atlasH = rows * cellH;
  const slots = new Map();

  for (let i = 0; i < shops.length; i += 1) {
    const shop = shops[i];
    const key = shop.subtitleEn || shop.titleHi;
    const col = i % cols;
    const row = Math.floor(i / cols);
    const px0 = col * cellW + BOARD_SLOT_PAD;
    const py0 = row * cellH + BOARD_SLOT_PAD;
    const uOffset = px0 / atlasW;
    const uScale = BOARD_SLOT_W / atlasW;
    const vTop = 1 - py0 / atlasH;
    const vBottom = 1 - (py0 + BOARD_SLOT_H) / atlasH;
    slots.set(key, { uScale, uOffset, vScale: vTop - vBottom, vOffset: vBottom, px0, py0, shop });
  }

  let texture = null;
  const c = makeCanvas(atlasW, atlasH);
  if (c) {
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#221c18';
    ctx.fillRect(0, 0, atlasW, atlasH);

    for (const slot of slots.values()) {
      const { shop, px0, py0 } = slot;
      // Fill cell gutter with matching bg color to eliminate mipmap seam bleed
      ctx.fillStyle = shop.bg || '#7f1d1d';
      ctx.fillRect(px0 - BOARD_SLOT_PAD, py0 - BOARD_SLOT_PAD, cellW, cellH);

      let boardTex = null;
      if (assets && typeof assets.createShopBoardTexture === 'function') {
        boardTex = assets.createShopBoardTexture({
          titleHi: shop.titleHi,
          subtitleEn: shop.subtitleEn,
          bg: shop.bg,
          accent: shop.accent,
          style: shop.style,
        });
      }

      const img = boardTex?.image;
      const isDrawable =
        img &&
        typeof img.width === 'number' &&
        img.width > 16 &&
        typeof img.height === 'number' &&
        img.height > 16 &&
        typeof ctx.drawImage === 'function';

      if (isDrawable) {
        ctx.drawImage(img, px0, py0, BOARD_SLOT_W, BOARD_SLOT_H);
      } else {
        paintFallbackShopBoardSlot(ctx, shop, px0, py0, BOARD_SLOT_W, BOARD_SLOT_H);
      }
    }

    texture = createLocalColorTexture(c, { clampY: true });
    texture.anisotropy = 8;
    texture.needsUpdate = true;
  }

  const atlas = { texture, slots, atlasW, atlasH };
  cacheMap.set(sig, atlas);
  return atlas;
}

function getGaliArchTexture(dirArrow) {
  if (_texCache.galiArch.has(dirArrow)) return _texCache.galiArch.get(dirArrow);
  const c = makeCanvas(512, 160);
  if (!c) return null;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#065f46';
  ctx.fillRect(0, 0, 512, 160);

  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 144);
  ctx.strokeStyle = '#fef3c7';
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, 476, 124);

  ctx.fillStyle = '#b45309';
  ctx.fillRect(24, 22, 464, 24);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 18px "Noto Sans Devanagari", sans-serif';
  ctx.fillStyle = '#fef08a';
  ctx.fillText('तंग गली • SHORTCUT LANE', 256, 34);

  ctx.font = '700 44px "Noto Sans Devanagari", sans-serif';
  ctx.fillStyle = 'rgba(12, 8, 4, 0.55)';
  ctx.fillText('छोटा रास्ता • शॉर्टकट', 259, 92);
  ctx.fillStyle = '#fde047';
  ctx.fillText('छोटा रास्ता • शॉर्टकट', 256, 89);

  ctx.font = '600 20px "Noto Sans Devanagari", sans-serif';
  ctx.fillStyle = '#ecfdf5';
  ctx.fillText(`${dirArrow}  पुलिस से बचें  •  BONUS +₹  ${dirArrow}`, 256, 128);

  const tex = createLocalColorTexture(c);
  _texCache.galiArch.set(dirArrow, tex);
  return tex;
}

function getDistantTowerTexture() {
  if (_texCache.distantTower !== undefined) return _texCache.distantTower;
  const c = makeCanvas(64, 128);
  if (!c) {
    _texCache.distantTower = null;
    return null;
  }
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#e5d6c0';
  ctx.fillRect(0, 0, 64, 128);
  ctx.fillStyle = 'rgba(72, 66, 62, 0.24)';
  for (let y = 10; y < 118; y += 14) {
    for (let x = 8; x < 56; x += 14) {
      ctx.fillRect(x, y, 8, 8);
    }
  }
  _texCache.distantTower = createLocalColorTexture(c);
  return _texCache.distantTower;
}

function pickFacadeStyle(index, preferredStyle, rng) {
  if (typeof preferredStyle === 'string') {
    const found = FACADE_STYLES.find((f) => f.key === preferredStyle);
    if (found) return found;
  }
  if (typeof preferredStyle === 'number') {
    return FACADE_STYLES[Math.abs(preferredStyle) % FACADE_STYLES.length];
  }
  return FACADE_STYLES[(index + Math.floor(rng() * FACADE_STYLES.length)) % FACADE_STYLES.length];
}

function sideMatches(scSide, side) {
  return (
    scSide === side ||
    (side === -1 && (scSide === 'left' || scSide === 'L')) ||
    (side === 1 && (scSide === 'right' || scSide === 'R'))
  );
}

/**
 * Resolves a longitudinal *tang gali* shortcut lane running parallel to the road along `side`
 * (matching `map_gen.js`: `x = side * (ROAD_HALF_WIDTH + GALI_WIDTH/2)` = ±9.1m,
 * `zEntry` ≈ -6, `zExit` ≈ -54 in chunk-local Z).
 */
function resolveShortcutLane(chunk, side) {
  const sc = chunk?.shortcut;
  const scSide = sc?.side ?? chunk?.shortcutSide;
  if (!scSide || !sideMatches(scSide, side)) return null;

  const toLocalZ = (zVal) => {
    if (typeof zVal !== 'number' || !Number.isFinite(zVal)) return null;
    if (zVal >= -CHUNK_LENGTH && zVal <= 0) return zVal;
    if (typeof chunk?.zStart === 'number' && Number.isFinite(chunk.zStart)) {
      const local = zVal - chunk.zStart;
      if (local >= -CHUNK_LENGTH - 1 && local <= 1) return local;
    }
    return null;
  };

  let zMin = null;
  let zMax = null;

  if (typeof sc?.zEntry === 'number' && typeof sc?.zExit === 'number') {
    const lEntry = toLocalZ(sc.zEntry);
    const lExit = toLocalZ(sc.zExit);
    if (lEntry !== null && lExit !== null) {
      zMin = Math.min(lEntry, lExit);
      zMax = Math.max(lEntry, lExit);
    }
  } else if (typeof sc?.localZStart === 'number' && typeof sc?.localZEnd === 'number') {
    const span = Math.abs(sc.localZEnd - sc.localZStart);
    if (span > 12.0) {
      zMin = Math.min(sc.localZStart, sc.localZEnd);
      zMax = Math.max(sc.localZStart, sc.localZEnd);
    } else {
      // Explicit narrow perpendicular opening — handled by resolveGaliOpening instead
      return null;
    }
  }

  if (zMin === null || zMax === null) {
    if (chunk?.type === 'tang_gali_split' || chunk?.isGaliSplit || sc) {
      zMin = -CHUNK_LENGTH + GALI_RAMP_MARGIN;
      zMax = -GALI_RAMP_MARGIN;
    } else {
      return null;
    }
  }

  zMin = Math.max(-CHUNK_LENGTH + 2.0, zMin);
  zMax = Math.min(-2.0, zMax);
  const width = typeof sc?.width === 'number' && Number.isFinite(sc.width) ? sc.width : GALI_WIDTH;
  return { zMin, zMax, width, centerZ: (zMin + zMax) * 0.5 };
}

/**
 * Resolves a narrow perpendicular *tang gali* building cutout (used only when an explicit
 * narrow `localZStart`/`localZEnd` opening is supplied rather than a full parallel alley).
 */
function resolveGaliOpening(chunk, side) {
  if (resolveShortcutLane(chunk, side)) return null;
  const sc = chunk?.shortcut;
  if (!sc || !sideMatches(sc.side, side)) return null;

  const minWidth = GALI_WIDTH + 0.8;
  const requestedWidth = typeof sc.width === 'number' && Number.isFinite(sc.width) ? sc.width + 0.8 : minWidth;
  const width = Math.max(minWidth, Math.min(requestedWidth, 12.0));

  let zStart;
  let zEnd;
  if (
    typeof sc.localZStart === 'number' &&
    typeof sc.localZEnd === 'number' &&
    Number.isFinite(sc.localZStart) &&
    Number.isFinite(sc.localZEnd)
  ) {
    zStart = Math.min(sc.localZStart, sc.localZEnd);
    zEnd = Math.max(sc.localZStart, sc.localZEnd);
    if (zEnd - zStart < width) {
      const mid = (zStart + zEnd) * 0.5;
      zStart = mid - width * 0.5;
      zEnd = mid + width * 0.5;
    }
  } else {
    return null;
  }

  const margin = 4.5;
  if (zStart < -CHUNK_LENGTH + margin) {
    zStart = -CHUNK_LENGTH + margin;
    zEnd = zStart + width;
  }
  if (zEnd > -margin) {
    zEnd = -margin;
    zStart = zEnd - width;
  }

  return { zStart, zEnd, width: zEnd - zStart, centerZ: (zStart + zEnd) * 0.5 };
}

function getSolidSpans(opening) {
  if (!opening) {
    return [{ zStart: -CHUNK_LENGTH, zEnd: 0 }];
  }
  const spans = [];
  if (opening.zStart > -CHUNK_LENGTH + 1.5) {
    spans.push({ zStart: -CHUNK_LENGTH, zEnd: opening.zStart });
  }
  if (opening.zEnd < -1.5) {
    spans.push({ zStart: opening.zEnd, zEnd: 0 });
  }
  return spans;
}

function subdivideSpan(span, rng) {
  const segments = [];
  let cursor = span.zStart;

  while (cursor < span.zEnd - 0.1) {
    const remaining = span.zEnd - cursor;
    let width;
    if (remaining <= 13.5) {
      width = remaining;
    } else if (remaining <= 19.0) {
      width = remaining * (0.44 + rng() * 0.12);
    } else {
      width = 7.4 + rng() * 5.0;
    }
    segments.push({ zStart: cursor, zEnd: cursor + width, width });
    cursor += width;
  }
  return segments;
}

function createSharedResources(tracker, tier, assets, chunkMood = '') {
  const isLow = tier === 'low';
  const isHigh = tier === 'high';
  const warmMood =
    chunkMood === 'sunset_saffron' || chunkMood === 'golden_dusk_river' || chunkMood === 'amber_heritage';

  // Primary vertex-colored shell material (casts shadows on medium/high ONLY)
  const matWallCastVC = tracker.mat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.02,
    }),
  );

  // Unified matte vertex-colored architectural material (trim, parapets, concrete, poles, ropes, distant towers)
  const matMatteVC = tracker.mat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.89,
      metalness: 0.03,
    }),
  );

  // Unified semi-metallic vertex-colored material (iron, white iron, balcony rails, AC bodies, Sintex tanks, dishes)
  const matMetalVC = tracker.mat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.50,
      metalness: 0.44,
    }),
  );

  // Drying clothes vertex-colored DoubleSide material with subtle fold shading & scalloped hem
  const clothTex = getClothTexture();
  const matClothVC = tracker.mat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: clothTex || null,
      vertexColors: true,
      alphaTest: clothTex ? 0.45 : 0.0,
      roughness: 0.94,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );

  const brickTex = getBrickTexture();
  const matBrick = tracker.mat(
    new THREE.MeshStandardMaterial({
      color: brickTex ? 0xffffff : 0x944e36,
      map: brickTex || null,
      roughness: 0.92,
      metalness: 0.02,
    }),
  );

  const matWire = tracker.mat(
    new THREE.MeshStandardMaterial({ color: 0x16171a, roughness: 0.85, metalness: 0.25 }),
  );
  const matWindowDark = tracker.mat(
    new THREE.MeshStandardMaterial({
      color: 0x24282e,
      roughness: isHigh ? 0.16 : 0.32,
      metalness: isHigh ? 0.55 : 0.25,
    }),
  );
  const matWindowWarm = tracker.mat(
    new THREE.MeshStandardMaterial({
      color: 0xffe2a8,
      emissive: 0xffb347,
      emissiveIntensity: isHigh ? 0.72 : 0.42,
      roughness: 0.3,
      metalness: 0.1,
    }),
  );
  const matLantern = tracker.mat(
    new THREE.MeshStandardMaterial({
      color: 0xfff3cc,
      emissive: 0xffb340,
      emissiveIntensity: isHigh ? 0.65 : 0.45,
      roughness: 0.2,
    }),
  );

  const shutterTex = getShutterTexture();
  const matShutter = tracker.mat(
    new THREE.MeshStandardMaterial({
      color: shutterTex ? 0xffffff : 0x5c646b,
      map: shutterTex || null,
      roughness: 0.62,
      metalness: 0.52,
    }),
  );

  const awningAtlasTex = getAwningAtlasTexture();
  const matAwningAtlas = tracker.mat(
    new THREE.MeshStandardMaterial({
      color: awningAtlasTex ? 0xffffff : 0xb45309,
      map: awningAtlasTex || null,
      roughness: 0.78,
      metalness: 0.14,
      side: THREE.DoubleSide,
    }),
  );

  // Single shared dynamic signboard atlas material for ALL shops on this chunk side (cuts ~100-140 draw calls!)
  const boardAtlas = getShopBoardAtlas(KANPUR_SHOPS, assets);
  const matShopBoardAtlas = tracker.mat(
    new THREE.MeshStandardMaterial({
      color: boardAtlas.texture ? 0xffffff : 0x8b2e23,
      map: boardAtlas.texture || null,
      roughness: 0.60,
      metalness: 0.12,
    }),
  );

  const distantTowerTex = getDistantTowerTexture();
  const matDistantTower = tracker.mat(
    new THREE.MeshStandardMaterial({
      color: distantTowerTex ? 0xeadcc7 : 0xd5c4ab,
      map: distantTowerTex || null,
      roughness: 0.94,
      metalness: 0.0,
    }),
  );

  const shopInteriorTexs = getShopInteriorTextures();
  const shopEmissive = warmMood
    ? (isHigh ? 0.30 : isLow ? 0.20 : 0.25)
    : (isHigh ? 0.20 : isLow ? 0.14 : 0.17);
  const matShopGlowFallback = tracker.mat(
    new THREE.MeshStandardMaterial({
      color: 0x3f2b1d,
      emissive: 0xffb866,
      emissiveIntensity: shopEmissive,
      roughness: 0.88,
      metalness: 0.0,
    }),
  );
  const shopInteriorMats = shopInteriorTexs
    ? shopInteriorTexs.map((tex) =>
        tracker.mat(
          new THREE.MeshStandardMaterial({
            color: 0xffffff,
            map: tex,
            emissive: 0xffb866,
            emissiveMap: tex,
            emissiveIntensity: shopEmissive,
            roughness: 0.88,
            metalness: 0.0,
          }),
        ),
      )
    : [matShopGlowFallback, matShopGlowFallback, matShopGlowFallback, matShopGlowFallback];

  // Facade materials (do NOT track cached textures from assets.js for disposal!)
  const facadeDetail = !isLow ? assets?.createSurfaceDetailMaps?.('plaster') ?? null : null;
  const facadeMats = new Map();
  for (const style of FACADE_STYLES) {
    let tex = null;
    if (assets && typeof assets.createBuildingFacadeTexture === 'function') {
      tex = assets.createBuildingFacadeTexture(style.key);
    }
    facadeMats.set(
      style.key,
      tracker.mat(
        new THREE.MeshStandardMaterial({
          color: tex ? 0xffffff : style.wall,
          map: tex || null,
          ...(facadeDetail
            ? {
                roughnessMap: facadeDetail.roughnessMap,
                ...(facadeDetail.normalMap
                  ? {
                      normalMap: facadeDetail.normalMap,
                      normalScale: new THREE.Vector2(0.62, 0.62),
                    }
                  : {
                      bumpMap: facadeDetail.bumpMap,
                      bumpScale: 0.022,
                    }),
              }
            : {}),
          roughness: facadeDetail ? 1.0 : 0.88,
          metalness: 0.03,
        }),
      ),
    );
  }

  // Reusable unit prototype geometries (cloned per-batch & disposed on flush)
  const geoUnitBox = tracker.geo(new THREE.BoxGeometry(1, 1, 1));
  const geoUnitPlane = tracker.geo(new THREE.PlaneGeometry(1, 1));
  const geoCylTank = tracker.geo(new THREE.CylinderGeometry(0.68, 0.68, 1.38, isLow ? 8 : 12));
  const geoTankLid = tracker.geo(new THREE.CylinderGeometry(0.32, 0.36, 0.14, isLow ? 8 : 10));
  const geoDish = tracker.geo(new THREE.SphereGeometry(0.42, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.45));
  const geoFan = tracker.geo(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 8));
  geoFan.rotateX(Math.PI / 2);
  const geoLantern = tracker.geo(new THREE.SphereGeometry(0.085, 7, 5));

  // Curved draped balcony cloth geometry anchored at top fold edge (wraps snugly over railing bar!)
  const clothCols = 4;
  const clothProfile = [
    { y: -0.02, z: -0.045, w: 1.0, v: 1.0 },
    { y: 0.032, z: -0.005, w: 1.0, v: 0.94 },
    { y: 0.0, z: 0.038, w: 0.99, v: 0.86 },
    { y: -0.34, z: 0.052, w: 0.97, v: 0.56 },
    { y: -0.68, z: 0.042, w: 0.95, v: 0.28 },
    { y: -1.0, z: 0.058, w: 0.92, v: 0.0 },
  ];
  const clothPos = [];
  const clothUvs = [];
  const clothIdx = [];
  for (let r = 0; r < clothProfile.length; r += 1) {
    const p = clothProfile[r];
    for (let c = 0; c <= clothCols; c += 1) {
      const u = c / clothCols;
      const x = (u - 0.5) * p.w;
      const ripple = r >= 2 ? Math.sin(u * Math.PI * 2.5) * 0.014 * (r / clothProfile.length) : 0;
      clothPos.push(x, p.y, p.z + ripple);
      clothUvs.push(u, p.v);
    }
  }
  const stride = clothCols + 1;
  for (let r = 0; r < clothProfile.length - 1; r += 1) {
    for (let c = 0; c < clothCols; c += 1) {
      const a = r * stride + c;
      const b = a + 1;
      const d = (r + 1) * stride + c;
      const e = d + 1;
      clothIdx.push(a, d, b, b, d, e);
    }
  }
  const geoClothDrape = tracker.geo(new THREE.BufferGeometry());
  geoClothDrape.setAttribute('position', new THREE.Float32BufferAttribute(clothPos, 3));
  geoClothDrape.setAttribute('uv', new THREE.Float32BufferAttribute(clothUvs, 2));
  geoClothDrape.setIndex(clothIdx);
  geoClothDrape.computeVertexNormals();

  const geoFlag = tracker.geo(new THREE.BufferGeometry());
  geoFlag.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(
      [
        -0.19, 0, 0,
        0.19, 0, 0,
        0, -0.44, 0,
      ],
      3,
    ),
  );
  geoFlag.computeVertexNormals();

  return {
    isLow,
    isHigh,
    matWallCastVC,
    matMatteVC,
    matMetalVC,
    matClothVC,
    matBrick,
    matWire,
    matWindowDark,
    matWindowWarm,
    matLantern,
    matShutter,
    matAwningAtlas,
    boardAtlas,
    matShopBoardAtlas,
    matDistantTower,
    matShopGlow: matShopGlowFallback,
    shopInteriorMats,
    facadeMats,
    geoUnitBox,
    geoUnitPlane,
    geoCylTank,
    geoTankLid,
    geoDish,
    geoFan,
    geoLantern,
    geoClothDrape,
    geoFlag,
  };
}

const _tmpLocalMat = new THREE.Matrix4();
const _tmpWorldMat = new THREE.Matrix4();
const _tmpEuler = new THREE.Euler();
const _tmpPos = new THREE.Vector3();
const _tmpQuat = new THREE.Quaternion();
const _tmpScale = new THREE.Vector3();

function localToBatchMat(parentMat, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
  _tmpPos.set(x, y, z);
  _tmpEuler.set(rx, ry, rz);
  _tmpQuat.setFromEuler(_tmpEuler);
  _tmpScale.set(sx, sy, sz);
  _tmpLocalMat.compose(_tmpPos, _tmpQuat, _tmpScale);
  if (parentMat) {
    return _tmpWorldMat.multiplyMatrices(parentMat, _tmpLocalMat);
  }
  return _tmpLocalMat;
}

function addLocalBox(batch, key, geo, parentMat, x, y, z, sx, sy, sz, opts) {
  batch.add(key, geo, localToBatchMat(parentMat, x, y, z, sx, sy, sz), opts);
}

function addLocalGeom(batch, key, geo, parentMat, x, y, z, sx, sy, sz, rx, ry, rz, opts) {
  batch.add(key, geo, localToBatchMat(parentMat, x, y, z, sx, sy, sz, rx, ry, rz), opts);
}

function getBoardUvRemap(boardAtlas, shop) {
  const key = shop.subtitleEn || shop.titleHi;
  const slot = boardAtlas?.slots?.get(key);
  if (!slot) return null;
  return {
    uScale: slot.uScale,
    uOffset: slot.uOffset,
    vScale: slot.vScale,
    vOffset: slot.vOffset,
  };
}

function getAwningUvRemap(paletteIndex, awningDepth, openingW) {
  const pal = AWNING_PALETTES[paletteIndex];
  const y0 = paletteIndex * AWNING_SLOT_H;
  const pad = 3; // 3px vertical gutter inset avoids mipmap bleed across adjacent awning palettes
  const vTop = 1 - (y0 + pad) / AWNING_ATLAS_H;
  const vBottom = 1 - (y0 + AWNING_SLOT_H - pad) / AWNING_ATLAS_H;
  const uScale = pal.kind === 'striped' ? Math.max(1.5, Math.min(3.0, openingW / 2.2)) : 1.5;
  return { uScale, uOffset: 0, vScale: vTop - vBottom, vOffset: vBottom };
}

/**
 * Builds a single Kanpur building into the shared `BatchCollector` using `houseMat`
 * to place local coords:
 * - Front facade sits at local z = 0, facing +Z.
 * - Body extends into local z in [-depth, 0].
 * - Width spans local x in [-width/2, +width/2].
 * - Base sits at local y = 0.
 */
function buildKanpurHouse(opts, houseMat, batch, res, assets, tracker, rng) {
  const { width, depth, stories, style, setback, shopStartIndex, tier, chunkMood, trimEdges, inShortcutCorridor } = opts;
  const isLow = tier === 'low';
  const isHigh = tier === 'high';
  const warmMood =
    chunkMood === 'sunset_saffron' || chunkMood === 'golden_dusk_river' || chunkMood === 'amber_heritage';

  const groundH = 4.05;
  const floorH = 3.15;
  const upperH = stories * floorH;
  const totalH = groundH + upperH;

  const zBack = -setback;
  const wallCastKey = isLow ? 'matte_vc' : 'wall_cast_vc';
  const wallCastMat = isLow ? res.matMatteVC : res.matWallCastVC;
  const wallCastShadow = !isLow;

  // Primary structural shell (the ONLY mesh bucket that casts shadows on medium/high!)
  addLocalBox(batch, wallCastKey, res.geoUnitBox, houseMat, 0, totalH * 0.5, zBack - depth * 0.5, width, totalH, depth, {
    mat: wallCastMat,
    vertexColors: true,
    color: style.wall,
    castShadow: wallCastShadow,
    receiveShadow: true,
  });

  // Side cornice bands so taller neighbors look finished (castShadow OFF)
  for (const sSide of [-1, 1]) {
    addLocalBox(
      batch,
      'matte_vc',
      res.geoUnitBox,
      houseMat,
      sSide * (width * 0.5 + 0.03),
      totalH - 0.14,
      zBack - depth * 0.5,
      0.08,
      0.22,
      depth,
      { mat: res.matMatteVC, vertexColors: true, color: style.trim, castShadow: false, receiveShadow: true },
    );
  }

  // Textured front face with windows/grills/rain-stains cropped by UV to exact story count
  const vBottom = 0.205;
  const vTop = Math.min(0.955, vBottom + Math.min(3, stories) * 0.25);
  addLocalBox(batch, `facade_${style.key}`, res.geoUnitPlane, houseMat, 0, groundH + upperH * 0.5, zBack + 0.02, width - 0.04, upperH, 1, {
    mat: res.facadeMats.get(style.key),
    castShadow: false,
    receiveShadow: true,
    uvRemap: { uScale: 1, uOffset: 0, vScale: vTop - vBottom, vOffset: vBottom },
  });

  // Ground-floor brick plinth (flush inside shortcut corridor so nothing catches the bike)
  const plinthDepth = inShortcutCorridor ? 0.14 : 0.24;
  addLocalBox(
    batch,
    'brick',
    res.geoUnitBox,
    houseMat,
    0,
    0.16,
    zBack + plinthDepth * 0.25,
    trimEdges || inShortcutCorridor ? width : width + 0.02,
    0.32,
    plinthDepth,
    { mat: res.matBrick, castShadow: false, receiveShadow: true },
  );

  // Ground-floor shop bays (1 or 2 shops depending on building width)
  const shopCount = width >= 9.4 ? 2 : 1;
  const bayW = width / shopCount;
  const pillarW = inShortcutCorridor ? 0.46 : 0.42;
  const pillarDepth = inShortcutCorridor ? 0.14 : 0.22;

  for (let b = 0; b <= shopCount; b += 1) {
    const px = -width * 0.5 + b * bayW + (b === 0 ? pillarW * 0.5 : b === shopCount ? -pillarW * 0.5 : 0);
    if (inShortcutCorridor) {
      // Exposed warm brick alley pilasters flanking recessed shops
      addLocalBox(batch, 'brick', res.geoUnitBox, houseMat, px, groundH * 0.5, zBack + pillarDepth * 0.35, pillarW, groundH, pillarDepth, {
        mat: res.matBrick,
        castShadow: false,
        receiveShadow: true,
      });
    } else {
      addLocalBox(batch, 'matte_vc', res.geoUnitBox, houseMat, px, groundH * 0.5, zBack + 0.06, pillarW, groundH, pillarDepth, {
        mat: res.matMatteVC,
        vertexColors: true,
        color: style.trim,
        castShadow: false,
        receiveShadow: true,
      });
    }
  }

  // Shop header beam / fascia band (shallow flush lintel inside shortcut corridor)
  const fasciaDepth = inShortcutCorridor ? 0.16 : 0.32;
  addLocalBox(
    batch,
    inShortcutCorridor ? 'brick' : 'matte_vc',
    res.geoUnitBox,
    houseMat,
    0,
    groundH - 0.14,
    zBack + fasciaDepth * 0.42,
    trimEdges || inShortcutCorridor ? width : width + 0.06,
    0.28,
    fasciaDepth,
    inShortcutCorridor
      ? { mat: res.matBrick, castShadow: false, receiveShadow: true }
      : { mat: res.matMatteVC, vertexColors: true, color: style.trim, castShadow: false, receiveShadow: true },
  );

  // Daytime/morning markets burst with life (~86% open); dusk ~80%; inside tang gali ~90%
  const openThreshold = inShortcutCorridor ? 0.10 : warmMood ? 0.20 : 0.14;

  for (let i = 0; i < shopCount; i += 1) {
    const bayCx = -width * 0.5 + bayW * (i + 0.5);
    const openingW = Math.max(2.2, bayW - 0.72);
    const shop = KANPUR_SHOPS[(shopStartIndex + i) % KANPUR_SHOPS.length];

    // Warm brick dado bands inside shortcut corridor on either side of opening
    if (inShortcutCorridor) {
      addLocalBox(batch, 'brick', res.geoUnitBox, houseMat, bayCx, 2.74, zBack + 0.04, openingW + 0.2, 0.22, 0.1, {
        mat: res.matBrick,
        castShadow: false,
        receiveShadow: true,
      });
    }

    const halfOpen = rng() > openThreshold;
    if (halfOpen) {
      // Un-occluded lively open-shop interior quad at zBack + 0.015 (in front of solid wall at zBack!)
      const intIdx = typeof shop.interiorType === 'number' ? shop.interiorType % res.shopInteriorMats.length : 0;
      addLocalBox(batch, `shop_int_${intIdx}`, res.geoUnitPlane, houseMat, bayCx, 1.44, zBack + 0.015, openingW - 0.04, 2.36, 1, {
        mat: res.shopInteriorMats[intIdx],
        castShadow: false,
        receiveShadow: false,
      });
      // Half-raised rolling shutter tucked neatly at top (leaves 1.84m of open shop visible!)
      addLocalBox(batch, 'shutter', res.geoUnitBox, houseMat, bayCx, 2.40, zBack + 0.048, openingW, 0.48, 0.04, {
        mat: res.matShutter,
        castShadow: false,
        receiveShadow: true,
        uvRemap: { uScale: 1, uOffset: 0, vScale: 0.28, vOffset: 0.72 },
      });
    } else {
      // Closed rolling shutter
      addLocalBox(batch, 'shutter', res.geoUnitBox, houseMat, bayCx, 1.44, zBack + 0.04, openingW, 2.36, 0.05, {
        mat: res.matShutter,
        castShadow: false,
        receiveShadow: true,
      });
    }

    // Angled shop awning (striped canvas or corrugated tin) — SKIPPED inside tang gali shortcut corridor!
    if (!inShortcutCorridor) {
      const palIdx = Math.floor(rng() * AWNING_PALETTES.length);
      const awningDepth = trimEdges ? 0.88 : 1.08 + rng() * 0.24;
      const slope = 0.34; // ~19.5 deg downward
      const sheetW = openingW + 0.24;
      const halfD = awningDepth * 0.5;
      const aY = 2.66 - Math.sin(slope) * halfD;
      const aZ = zBack + 0.08 + Math.cos(slope) * halfD;
      addLocalGeom(batch, 'awning_atlas', res.geoUnitBox, houseMat, bayCx, aY, aZ, sheetW, 0.05, awningDepth, slope, 0, 0, {
        mat: res.matAwningAtlas,
        castShadow: false,
        receiveShadow: true,
        uvRemap: getAwningUvRemap(palIdx, awningDepth, sheetW),
      });

      // Side iron awning support struts on medium/high
      if (!isLow) {
        const sD = awningDepth * 0.82;
        const sHalf = sD * 0.5;
        const sY = 2.60 - Math.sin(slope) * sHalf;
        const sZ = zBack + 0.08 + Math.cos(slope) * sHalf;
        for (const sSide of [-1, 1]) {
          addLocalGeom(batch, 'metal_vc', res.geoUnitBox, houseMat, bayCx + sSide * (openingW * 0.48), sY, sZ, 0.045, 0.045, sD, slope, 0, 0, {
            mat: res.matMetalVC,
            vertexColors: true,
            color: 0x222529,
            castShadow: false,
            receiveShadow: false,
          });
        }
      }
    }

    // Hindi dukaan signboard mounted cleanly between awning (2.66m) and first balcony (4.00m)
    const boardW = Math.min(openingW + 0.15, 3.6);
    const boardH = Math.min(1.06, Math.max(0.92, boardW / 2.95));
    const boardY = 3.31;
    const boardZOff = inShortcutCorridor ? 0.08 : 0.15;
    const boardUvRemap = getBoardUvRemap(res.boardAtlas, shop);

    // Dark metal frame
    addLocalBox(batch, 'metal_vc', res.geoUnitBox, houseMat, bayCx, boardY, zBack + boardZOff, boardW + 0.12, boardH + 0.1, 0.08, {
      mat: res.matMetalVC,
      vertexColors: true,
      color: 0x222529,
      castShadow: false,
      receiveShadow: true,
    });
    // Crisp SRGB shop board face batched into 1 shared atlas draw call per chunk side
    addLocalBox(batch, 'shop_boards', res.geoUnitPlane, houseMat, bayCx, boardY, zBack + boardZOff + 0.05, boardW, boardH, 1, {
      mat: res.matShopBoardAtlas,
      castShadow: false,
      receiveShadow: false,
      uvRemap: boardUvRemap,
    });

    // Projecting perpendicular mini shop blade sign on high tier (skipped in shortcut corridor for clean sightline!)
    if (isHigh && !inShortcutCorridor && i === 0 && rng() > 0.38) {
      const bladeW = 0.98;
      const bladeH = 0.48;
      const bladeX = Math.max(-width * 0.5 + 0.15, bayCx - openingW * 0.5);
      addLocalBox(batch, 'metal_vc', res.geoUnitBox, houseMat, bladeX, 4.42, zBack + 0.55, 0.05, bladeH + 0.08, bladeW + 0.08, {
        mat: res.matMetalVC,
        vertexColors: true,
        color: 0x222529,
        castShadow: false,
        receiveShadow: true,
      });
      addLocalGeom(batch, 'shop_boards', res.geoUnitPlane, houseMat, bladeX - 0.035, 4.42, zBack + 0.55, bladeW, bladeH, 1, 0, -Math.PI / 2, 0, {
        mat: res.matShopBoardAtlas,
        castShadow: false,
        receiveShadow: false,
        uvRemap: boardUvRemap,
      });
      addLocalGeom(batch, 'shop_boards', res.geoUnitPlane, houseMat, bladeX + 0.035, 4.42, zBack + 0.55, bladeW, bladeH, 1, 0, Math.PI / 2, 0, {
        mat: res.matShopBoardAtlas,
        castShadow: false,
        receiveShadow: false,
        uvRemap: boardUvRemap,
      });
    }

    // Hanging shop bulb / warm lantern on high tier with attached dark iron drop-rod
    if (isHigh && halfOpen && rng() > 0.35) {
      const bulbZ = inShortcutCorridor ? zBack + 0.11 : zBack + 0.58;
      const bulbScale = inShortcutCorridor ? 0.78 : 1;
      const bulbY = 2.24; // rod spans 2.24..2.48, meeting awning soffit (~2.46..2.51 at dz=0.50) with no poke-through
      addLocalBox(batch, 'metal_vc', res.geoUnitBox, houseMat, bayCx, bulbY + 0.12, bulbZ, 0.025, 0.24, 0.025, {
        mat: res.matMetalVC,
        vertexColors: true,
        color: 0x222529,
        castShadow: false,
        receiveShadow: false,
      });
      if (inShortcutCorridor) {
        // No awning inside tang gali corridor — anchor top of drop-rod directly into shutter hood/wall masonry
        addLocalBox(batch, 'metal_vc', res.geoUnitBox, houseMat, bayCx, bulbY + 0.24, zBack + 0.06, 0.032, 0.032, 0.14, {
          mat: res.matMetalVC,
          vertexColors: true,
          color: 0x222529,
          castShadow: false,
          receiveShadow: false,
        });
      }
      addLocalBox(batch, 'lantern', res.geoLantern, houseMat, bayCx, bulbY, bulbZ, bulbScale, bulbScale, bulbScale, {
        mat: res.matLantern,
        castShadow: false,
        receiveShadow: false,
      });
    }
  }

  // Upper floor cornices, balconies, railings, drying clothes, AC units, windows
  for (let f = 0; f < stories; f += 1) {
    const floorY = groundH + f * floorH;
    const corniceDepth = inShortcutCorridor ? 0.16 : 0.34;
    addLocalBox(
      batch,
      'matte_vc',
      res.geoUnitBox,
      houseMat,
      0,
      floorY + 0.06,
      zBack + corniceDepth * 0.42,
      trimEdges || inShortcutCorridor ? width : width + 0.1,
      0.22,
      corniceDepth,
      { mat: res.matMatteVC, vertexColors: true, color: style.trim, castShadow: false, receiveShadow: true },
    );

    const hasBalcony = rng() > (f === 0 ? 0.18 : 0.28);
    if (hasBalcony) {
      const bMaxW = Math.max(2.6, width - (trimEdges || inShortcutCorridor ? 1.8 : 0.9));
      const bW = Math.min(bMaxW, width * (0.48 + rng() * 0.36));
      // Keep balconies shallow inside tang gali corridor so sightline & sky sliver stay wide open!
      const bD = inShortcutCorridor ? 0.42 : trimEdges ? 0.85 : 0.96 + rng() * 0.3;
      const maxOffset = Math.max(0, (width - bW) * 0.5 - 0.35);
      const bX = maxOffset > 0 ? (rng() - 0.5) * maxOffset * 1.4 : 0;

      // Balcony floor slab & under-lip trim
      addLocalBox(batch, 'matte_vc', res.geoUnitBox, houseMat, bX, floorY + 0.06, zBack + bD * 0.5, bW, 0.22, bD, {
        mat: res.matMatteVC,
        vertexColors: true,
        color: style.trim,
        castShadow: false,
        receiveShadow: true,
      });
      addLocalBox(batch, 'matte_vc', res.geoUnitBox, houseMat, bX, floorY - 0.04, zBack + bD - 0.08, bW - 0.1, 0.08, 0.16, {
        mat: res.matMatteVC,
        vertexColors: true,
        color: 0x6f685f,
        castShadow: false,
        receiveShadow: true,
      });

      const railColor = rng() > 0.42 ? 0x222529 : 0xe6e2d8;
      const railH = 0.98;

      if (isLow) {
        addLocalBox(batch, 'matte_vc', res.geoUnitBox, houseMat, bX, floorY + 0.48, zBack + bD - 0.06, bW, 0.64, 0.1, {
          mat: res.matMatteVC,
          vertexColors: true,
          color: style.parapet,
          castShadow: false,
          receiveShadow: true,
        });
        addLocalBox(batch, 'metal_vc', res.geoUnitBox, houseMat, bX, floorY + railH, zBack + bD - 0.06, bW + 0.04, 0.06, 0.08, {
          mat: res.matMetalVC,
          vertexColors: true,
          color: railColor,
          castShadow: false,
          receiveShadow: true,
        });
      } else {
        addLocalBox(batch, 'matte_vc', res.geoUnitBox, houseMat, bX, floorY + 0.24, zBack + bD - 0.06, bW, 0.18, 0.12, {
          mat: res.matMatteVC,
          vertexColors: true,
          color: style.parapet,
          castShadow: false,
          receiveShadow: true,
        });
        addLocalBox(batch, 'metal_vc', res.geoUnitBox, houseMat, bX, floorY + railH, zBack + bD - 0.06, bW + 0.04, 0.065, 0.07, {
          mat: res.matMetalVC,
          vertexColors: true,
          color: railColor,
          castShadow: false,
          receiveShadow: true,
        });
        addLocalBox(batch, 'metal_vc', res.geoUnitBox, houseMat, bX, floorY + 0.62, zBack + bD - 0.06, bW, 0.035, 0.04, {
          mat: res.matMetalVC,
          vertexColors: true,
          color: railColor,
          castShadow: false,
          receiveShadow: true,
        });
        for (const sSide of [-1, 1]) {
          const sx = bX + sSide * (bW * 0.5 - 0.04);
          addLocalBox(batch, 'metal_vc', res.geoUnitBox, houseMat, sx, floorY + railH, zBack + bD * 0.5, 0.06, 0.06, bD, {
            mat: res.matMetalVC,
            vertexColors: true,
            color: railColor,
            castShadow: false,
            receiveShadow: true,
          });
          addLocalBox(batch, 'metal_vc', res.geoUnitBox, houseMat, sx, floorY + railH * 0.5, zBack + bD - 0.06, 0.06, railH, 0.06, {
            mat: res.matMetalVC,
            vertexColors: true,
            color: railColor,
            castShadow: false,
            receiveShadow: true,
          });
          if (!inShortcutCorridor && rng() > 0.56) {
            // Grounded low masonry wing-wall matching railing height with crisp trim cap
            addLocalBox(batch, 'matte_vc', res.geoUnitBox, houseMat, sx, floorY + 0.54, zBack + bD * 0.48, 0.14, 0.84, bD * 0.88, {
              mat: res.matMatteVC,
              vertexColors: true,
              color: style.parapet,
              castShadow: false,
              receiveShadow: true,
            });
            addLocalBox(batch, 'matte_vc', res.geoUnitBox, houseMat, sx, floorY + 0.98, zBack + bD * 0.48, 0.18, 0.06, bD * 0.92, {
              mat: res.matMatteVC,
              vertexColors: true,
              color: style.trim,
              castShadow: false,
              receiveShadow: true,
            });
          }
        }
        // Vertical iron pickets merged directly into `metal_vc` (0 extra draw calls per balcony!)
        const barSpacing = isHigh ? 0.36 : 0.52;
        const barCount = Math.max(3, Math.floor((bW - 0.2) / barSpacing));
        for (let k = 0; k <= barCount; k += 1) {
          const kx = bX - bW * 0.5 + 0.12 + ((bW - 0.24) * k) / barCount;
          addLocalBox(batch, 'metal_vc', res.geoUnitBox, houseMat, kx, floorY + 0.63, zBack + bD - 0.06, 0.035, 0.68, 0.035, {
            mat: res.matMetalVC,
            vertexColors: true,
            color: railColor,
            castShadow: false,
            receiveShadow: false,
          });
        }
      }

      // Balcony doorway behind railing
      const doorWarm = warmMood ? rng() > 0.35 : rng() > 0.78;
      addLocalBox(
        batch,
        doorWarm ? 'win_warm' : 'win_dark',
        res.geoUnitBox,
        houseMat,
        bX + (rng() - 0.5) * bW * 0.25,
        floorY + 1.18,
        zBack + 0.05,
        1.05,
        1.98,
        0.06,
        { mat: doorWarm ? res.matWindowWarm : res.matWindowDark, castShadow: false, receiveShadow: false },
      );

      // Hanging drying clothes draped flush over balcony railing top bar (1 single cloth_vc draw!)
      if (!isLow && rng() > 0.48) {
        const clothCount = 1 + (isHigh && rng() > 0.45 ? 1 : 0);
        for (let c = 0; c < clothCount; c += 1) {
          const cColor = CLOTH_COLORS[Math.floor(rng() * CLOTH_COLORS.length)];
          const cW = 0.44 + rng() * 0.38;
          const cH = 0.54 + rng() * 0.36;
          const cX = bX + (rng() - 0.5) * Math.max(0.2, bW - cW - 0.52);
          addLocalGeom(
            batch,
            'cloth_vc',
            res.geoClothDrape,
            houseMat,
            cX,
            floorY + railH + 0.012,
            zBack + bD - 0.06,
            cW,
            cH,
            1,
            0,
            (rng() - 0.5) * 0.06,
            (rng() - 0.5) * 0.04,
            { mat: res.matClothVC, vertexColors: true, color: cColor, castShadow: false, receiveShadow: false },
          );
        }
      }

      // Balcony overhead chhajja canopy
      if (f === stories - 1 || rng() > 0.55) {
        addLocalBox(batch, 'matte_vc', res.geoUnitBox, houseMat, bX, floorY + floorH - 0.22, zBack + bD * 0.42, bW + 0.14, 0.14, bD * 0.85, {
          mat: res.matMatteVC,
          vertexColors: true,
          color: style.trim,
          castShadow: false,
          receiveShadow: true,
        });
      }
    } else {
      const hoodCount = width >= 9.5 ? 2 : 1;
      for (let h = 0; h < hoodCount; h += 1) {
        const hx = hoodCount === 1 ? 0 : h === 0 ? -width * 0.24 : width * 0.24;
        addLocalBox(batch, 'matte_vc', res.geoUnitBox, houseMat, hx, floorY + 2.15, zBack + (inShortcutCorridor ? 0.18 : 0.28), 1.55, 0.11, inShortcutCorridor ? 0.3 : 0.52, {
          mat: res.matMatteVC,
          vertexColors: true,
          color: style.trim,
          castShadow: false,
          receiveShadow: true,
        });
        if (warmMood && rng() > 0.42) {
          addLocalBox(batch, 'win_warm', res.geoUnitBox, houseMat, hx, floorY + 1.48, zBack + 0.04, 0.92, 1.12, 0.04, {
            mat: res.matWindowWarm,
            castShadow: false,
            receiveShadow: false,
          });
        }
      }
    }

    // Split AC outdoor unit mounted on facade (medium & high, castShadow OFF)
    if (!isLow && rng() > 0.38) {
      const acSide = rng() > 0.5 ? 1 : -1;
      const acX = acSide * (width * 0.5 - 0.72);
      const acY = floorY + 2.02;
      addLocalBox(batch, 'matte_vc', res.geoUnitBox, houseMat, acX, acY, zBack + 0.22, 0.82, 0.56, 0.36, {
        mat: res.matMatteVC,
        vertexColors: true,
        color: 0xd8d3c8,
        castShadow: false,
        receiveShadow: true,
      });
      addLocalBox(batch, 'metal_vc', res.geoFan, houseMat, acX - 0.12, acY, zBack + 0.405, 1, 1, 1, {
        mat: res.matMetalVC,
        vertexColors: true,
        color: 0x222529,
        castShadow: false,
        receiveShadow: false,
      });
    }
  }

  // Rooftop concrete parapet walls (castShadow OFF)
  const paraH = 0.78;
  addLocalBox(batch, 'matte_vc', res.geoUnitBox, houseMat, 0, totalH + paraH * 0.5, zBack - 0.12, width, paraH, 0.24, {
    mat: res.matMatteVC,
    vertexColors: true,
    color: style.parapet,
    castShadow: false,
    receiveShadow: true,
  });
  addLocalBox(batch, 'matte_vc', res.geoUnitBox, houseMat, 0, totalH + paraH + 0.04, zBack - 0.12, width + 0.08, 0.1, 0.3, {
    mat: res.matMatteVC,
    vertexColors: true,
    color: style.trim,
    castShadow: false,
    receiveShadow: true,
  });
  addLocalBox(batch, 'matte_vc', res.geoUnitBox, houseMat, -width * 0.5 + 0.12, totalH + paraH * 0.5, zBack - depth * 0.5, 0.24, paraH, depth, {
    mat: res.matMatteVC,
    vertexColors: true,
    color: style.parapet,
    castShadow: false,
    receiveShadow: true,
  });
  addLocalBox(batch, 'matte_vc', res.geoUnitBox, houseMat, width * 0.5 - 0.12, totalH + paraH * 0.5, zBack - depth * 0.5, 0.24, paraH, depth, {
    mat: res.matMatteVC,
    vertexColors: true,
    color: style.parapet,
    castShadow: false,
    receiveShadow: true,
  });

  // Rooftop staircase mumty tower on select buildings
  if (rng() > 0.55) {
    const mW = 2.6 + rng() * 1.1;
    const mD = 2.8 + rng() * 1.2;
    const mH = 2.4 + rng() * 0.6;
    const mX = (rng() - 0.5) * Math.max(0.5, width - mW - 1.2);
    addLocalBox(batch, 'matte_vc', res.geoUnitBox, houseMat, mX, totalH + mH * 0.5, zBack - depth * 0.58, mW, mH, mD, {
      mat: res.matMatteVC,
      vertexColors: true,
      color: style.wall,
      castShadow: false,
      receiveShadow: true,
    });
    addLocalBox(batch, 'matte_vc', res.geoUnitBox, houseMat, mX, totalH + mH + 0.08, zBack - depth * 0.58, mW + 0.32, 0.16, mD + 0.32, {
      mat: res.matMatteVC,
      vertexColors: true,
      color: style.trim,
      castShadow: false,
      receiveShadow: true,
    });
  }

  // Rooftop black ribbed Sintex-style water tanks (medium & high, castShadow OFF)
  if (!isLow && rng() > 0.2) {
    const tankCount = isHigh && rng() > 0.45 ? 2 : 1;
    for (let t = 0; t < tankCount; t += 1) {
      const tx = tankCount === 1 ? (rng() - 0.5) * (width - 2.6) : t === 0 ? -1.4 : 1.4;
      const tz = zBack - 1.65 - rng() * 1.4;
      addLocalBox(batch, 'brick', res.geoUnitBox, houseMat, tx, totalH + 0.25, tz, 1.35, 0.5, 1.35, {
        mat: res.matBrick,
        castShadow: false,
        receiveShadow: true,
      });
      addLocalBox(batch, 'metal_vc', res.geoCylTank, houseMat, tx, totalH + 1.19, tz, 1, 1, 1, {
        mat: res.matMetalVC,
        vertexColors: true,
        color: 0x1d1f23,
        castShadow: false,
        receiveShadow: true,
      });
      addLocalBox(batch, 'metal_vc', res.geoTankLid, houseMat, tx, totalH + 1.92, tz, 1, 1, 1, {
        mat: res.matMetalVC,
        vertexColors: true,
        color: 0x1d1f23,
        castShadow: false,
        receiveShadow: false,
      });
    }
  }

  // Satellite TV dish antenna on rooftop parapet corner (medium & high, castShadow OFF)
  if (!isLow && rng() > 0.4) {
    const dx = (rng() > 0.5 ? 1 : -1) * (width * 0.36);
    const dz = zBack - 0.55;
    addLocalBox(batch, 'metal_vc', res.geoUnitBox, houseMat, dx, totalH + paraH + 0.38, dz, 0.06, 0.78, 0.06, {
      mat: res.matMetalVC,
      vertexColors: true,
      color: 0x222529,
      castShadow: false,
      receiveShadow: false,
    });
    addLocalGeom(batch, 'metal_vc', res.geoDish, houseMat, dx, totalH + paraH + 0.78, dz + 0.08, 1, 1, 1, Math.PI * 0.38, rng() * 0.6 - 0.3, 0, {
      mat: res.matMetalVC,
      vertexColors: true,
      color: 0xbfc6cc,
      castShadow: false,
      receiveShadow: false,
    });
  }

  return { totalH };
}

/**
 * Adds a catenary TubeGeometry wire between two 3D points directly into the BatchCollector.
 */
function addCatenaryWire(batch, key, mat, pStart, pEnd, sag, radius, tubularSegments, radialSegments, opts = {}) {
  const mid = new THREE.Vector3().lerpVectors(pStart, pEnd, 0.5);
  mid.y -= sag;
  const q1 = new THREE.Vector3().lerpVectors(pStart, pEnd, 0.25);
  q1.y -= sag * 0.72;
  const q3 = new THREE.Vector3().lerpVectors(pStart, pEnd, 0.75);
  q3.y -= sag * 0.72;

  const curve = new THREE.CatmullRomCurve3([pStart, q1, mid, q3, pEnd]);
  const geo = new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, false);
  batch.add(key, geo, null, { mat, castShadow: false, receiveShadow: false, ...opts });
  geo.dispose();
  return curve;
}

/**
 * Frames a longitudinal *tang gali* shortcut lane (`x = side * 9.1m`) with clean warm brick
 * entry/exit jambs, overhead Hindi archway signs (`छोटा रास्ता • शॉर्टकट`), overhead *jhandiyan*
 * bunting garlands, and warm lanterns — leaving 100% clear sightline down the alley!
 */
function buildTangGaliCorridorFrame(lane, side, batch, res, tracker, rng, tier) {
  const isLow = tier === 'low';
  const isHigh = tier === 'high';
  const dirArrow = side < 0 ? '◀' : '▶';
  const innerWallX = side * (FRONT_X + GALI_RECESS_X - 0.08); // ~±10.90m (flush against recessed brick wall)
  const outerPierX = side * (ROAD_HALF_WIDTH + 0.14); // ~±7.64m (slim pier hugging road curb, clear of 3.2m lane!)
  const archCenterX = (innerWallX + outerPierX) * 0.5;
  const archSpanW = Math.abs(innerWallX - outerPierX); // ~3.26m
  const archBottomY = 4.78; // cleanly above chase camera y=2.7..3.3m!
  const signH = 0.98;

  const archTex = getGaliArchTexture(dirArrow);
  const archMat = tracker.mat(
    new THREE.MeshStandardMaterial({
      color: archTex ? 0xffffff : 0x065f46,
      map: archTex || null,
      emissive: 0x0a3d2e,
      emissiveIntensity: isHigh ? 0.34 : 0.2,
      roughness: 0.48,
      metalness: 0.12,
      side: THREE.DoubleSide,
    }),
  );

  // Entry (lane.zMax ≈ -7) and Exit (lane.zMin ≈ -53) brick portal arches facing oncoming traffic
  for (const [label, zPos] of [
    ['entry', lane.zMax],
    ['exit', lane.zMin],
  ]) {
    // Outer wall brick pilaster jamb + dark stone plinth base
    batch.add('brick', res.geoUnitBox, localToBatchMat(null, innerWallX, (archBottomY + signH + 0.25) * 0.5, zPos, 0.46, archBottomY + signH + 0.25, 0.58), {
      mat: res.matBrick,
      castShadow: false,
      receiveShadow: true,
    });
    batch.add('matte_vc', res.geoUnitBox, localToBatchMat(null, innerWallX, 0.24, zPos, 0.54, 0.48, 0.66), {
      mat: res.matMatteVC,
      vertexColors: true,
      color: 0x5c534a,
      castShadow: false,
      receiveShadow: true,
    });
    // Outer cap trim
    batch.add('matte_vc', res.geoUnitBox, localToBatchMat(null, innerWallX, archBottomY + signH + 0.3, zPos, 0.56, 0.16, 0.68), {
      mat: res.matMatteVC,
      vertexColors: true,
      color: 0xfaf0d7,
      castShadow: false,
      receiveShadow: true,
    });

    // Slim road-side brick pier hugging curb edge + stone plinth base
    batch.add('brick', res.geoUnitBox, localToBatchMat(null, outerPierX, (archBottomY + signH) * 0.5, zPos, 0.28, archBottomY + signH, 0.34), {
      mat: res.matBrick,
      castShadow: false,
      receiveShadow: true,
    });
    batch.add('matte_vc', res.geoUnitBox, localToBatchMat(null, outerPierX, 0.24, zPos, 0.36, 0.48, 0.42), {
      mat: res.matMatteVC,
      vertexColors: true,
      color: 0x5c534a,
      castShadow: false,
      receiveShadow: true,
    });
    batch.add('matte_vc', res.geoUnitBox, localToBatchMat(null, outerPierX, archBottomY + signH + 0.08, zPos, 0.36, 0.14, 0.42), {
      mat: res.matMatteVC,
      vertexColors: true,
      color: 0xfaf0d7,
      castShadow: false,
      receiveShadow: true,
    });

    // Overhead dark iron/brick lintel beam spanning the alley mouth
    batch.add('metal_vc', res.geoUnitBox, localToBatchMat(null, archCenterX, archBottomY + signH * 0.5, zPos, archSpanW + 0.26, signH + 0.12, 0.24), {
      mat: res.matMetalVC,
      vertexColors: true,
      color: 0x222529,
      castShadow: false,
      receiveShadow: true,
    });

    // Double-sided crisp Hindi archway sign facing +Z (approach from road!) and -Z (inside alley)
    const signW = Math.max(2.6, archSpanW - 0.16);
    const archKey = `gali_arch_${side < 0 ? 'L' : 'R'}`;
    batch.add(archKey, res.geoUnitPlane, localToBatchMat(null, archCenterX, archBottomY + signH * 0.5, zPos + 0.135, signW, signH, 1), {
      mat: archMat,
      castShadow: false,
      receiveShadow: false,
    });
    batch.add(archKey, res.geoUnitPlane, localToBatchMat(null, archCenterX, archBottomY + signH * 0.5, zPos - 0.135, signW, signH, 1, 0, Math.PI, 0), {
      mat: archMat,
      castShadow: false,
      receiveShadow: false,
    });

    // Warm brick lantern pair under BOTH entry and exit arches
    if (!isLow) {
      const lScale = label === 'entry' ? 1.0 : 0.88;
      for (const lx of [outerPierX + side * 0.45, innerWallX - side * 0.45]) {
        batch.add('metal_vc', res.geoUnitBox, localToBatchMat(null, lx, archBottomY - 0.08, zPos, 0.03, 0.18, 0.03), {
          mat: res.matMetalVC,
          vertexColors: true,
          color: 0x222529,
          castShadow: false,
          receiveShadow: false,
        });
        batch.add('lantern', res.geoLantern, localToBatchMat(null, lx, archBottomY - 0.2, zPos, lScale, lScale, lScale), {
          mat: res.matLantern,
          castShadow: false,
          receiveShadow: false,
        });
      }
    }
  }

  // Subtle warm brick-mounted corridor lanterns along the recessed inner wall (0 extra draw calls)
  if (!isLow) {
    const sconceStep = isHigh ? 10 : 14;
    for (let sz = lane.zMax - 8; sz > lane.zMin + 6; sz -= sconceStep) {
      const sx = innerWallX - side * 0.22;
      batch.add('metal_vc', res.geoUnitBox, localToBatchMat(null, sx + side * 0.12, 3.22, sz, 0.24, 0.05, 0.05), {
        mat: res.matMetalVC,
        vertexColors: true,
        color: 0x222529,
        castShadow: false,
        receiveShadow: false,
      });
      batch.add('lantern', res.geoLantern, localToBatchMat(null, sx, 3.15, sz, 0.68, 0.68, 0.68), {
        mat: res.matLantern,
        castShadow: false,
        receiveShadow: false,
      });
    }
  }

  // Low brick kerb shoulder + cream stone coping cap outside entry & exit ONLY (never blocks alley!)
  for (const [zStart, zEnd] of [
    [-CHUNK_LENGTH, lane.zMin - 0.25],
    [lane.zMax + 0.25, 0],
  ]) {
    const segLen = zEnd - zStart;
    if (segLen > 0.6) {
      const segCenterZ = (zStart + zEnd) * 0.5;
      batch.add('brick', res.geoUnitBox, localToBatchMat(null, outerPierX, 0.34, segCenterZ, 0.26, 0.68, segLen), {
        mat: res.matBrick,
        castShadow: false,
        receiveShadow: true,
      });
      batch.add('matte_vc', res.geoUnitBox, localToBatchMat(null, outerPierX, 0.72, segCenterZ, 0.34, 0.09, segLen + 0.06), {
        mat: res.matMatteVC,
        vertexColors: true,
        color: 0xe6dac4,
        castShadow: false,
        receiveShadow: true,
      });
    }
  }

  // Overhead *jhandiyan* bunting garlands spanning across the narrow brick alley
  const alleyBuntingZs = [];
  const step = isLow ? 18 : isHigh ? 10 : 14;
  for (let bz = lane.zMax - 7; bz > lane.zMin + 5; bz -= step) {
    alleyBuntingZs.push(bz);
  }
  const flagTransforms = [];
  const flagColors = [];
  const dummy = new THREE.Object3D();
  for (let si = 0; si < alleyBuntingZs.length; si += 1) {
    const bz = alleyBuntingZs[si];
    const pA = new THREE.Vector3(outerPierX, 5.55 + (si % 2) * 0.22, bz);
    const pB = new THREE.Vector3(innerWallX, 5.65 + ((si + 1) % 2) * 0.2, bz + (rng() - 0.5) * 0.9);
    const curve = addCatenaryWire(batch, 'matte_vc', res.matMatteVC, pA, pB, 0.36, 0.018, isLow ? 6 : 10, 4, {
      vertexColors: true,
      color: 0x4b433a,
    });
    const flagCount = isLow ? 8 : 12;
    const angleY = Math.atan2(pB.z - pA.z, pB.x - pA.x);
    for (let f = 1; f < flagCount; f += 1) {
      const pos = curve.getPoint(f / flagCount);
      dummy.position.set(pos.x, pos.y - 0.01, pos.z);
      dummy.rotation.set(0.05 * Math.sin(f + si), -angleY, 0.04 * Math.cos(f * 2));
      const sc = 0.85 + (f % 2) * 0.1;
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      flagTransforms.push(dummy.matrix.clone());
      flagColors.push(BUNTING_COLORS[(f + si * 2) % BUNTING_COLORS.length]);
    }
  }

  // Emit alley bunting as 1 single tracked InstancedMesh
  if (flagTransforms.length > 0) {
    const flagMat = tracker.mat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.72,
        metalness: 0.0,
        side: THREE.DoubleSide,
      }),
    );
    const instFlags = tracker.inst(new THREE.InstancedMesh(res.geoFlag, flagMat, flagTransforms.length));
    const colorObj = new THREE.Color();
    for (let i = 0; i < flagTransforms.length; i += 1) {
      instFlags.setMatrixAt(i, flagTransforms[i]);
      colorObj.setHex(flagColors[i]);
      instFlags.setColorAt(i, colorObj);
    }
    instFlags.instanceMatrix.needsUpdate = true;
    if (instFlags.instanceColor) instFlags.instanceColor.needsUpdate = true;
    return instFlags;
  }
  return null;
}

/**
 * Builds a narrow perpendicular *tang gali* carved opening with side brick alley walls,
 * overhanging upper balconies, warm alley lanterns, and overhead Hindi archway sign.
 */
function buildTangGaliPortal(opening, side, batch, res, tracker, rng, tier) {
  const isLow = tier === 'low';
  const isHigh = tier === 'high';
  const galiDepth = 16.5;
  const wallH = 10.6;
  const halfGap = opening.width * 0.5;
  const dirArrow = side < 0 ? '◀' : '▶';

  for (const edge of [-1, 1]) {
    const faceZ = opening.centerZ + edge * (halfGap + 0.18);
    const wallZ = faceZ + edge * 0.45;
    const styleA = FACADE_STYLES[(edge < 0 ? 1 : 2 + Math.floor(rng() * 3)) % FACADE_STYLES.length];
    const styleB = FACADE_STYLES[(edge < 0 ? 3 : 0 + Math.floor(rng() * 3)) % FACADE_STYLES.length];

    batch.add(isLow ? 'matte_vc' : 'wall_cast_vc', res.geoUnitBox, localToBatchMat(null, side * (FRONT_X + 4.0), wallH * 0.5, wallZ, 8.0, wallH, 0.9), {
      mat: isLow ? res.matMatteVC : res.matWallCastVC,
      vertexColors: true,
      color: styleA.wall,
      castShadow: !isLow,
      receiveShadow: true,
    });
    batch.add('matte_vc', res.geoUnitBox, localToBatchMat(null, side * (FRONT_X + 12.2), (wallH - 1.2) * 0.5, wallZ, 8.4, wallH - 1.2, 0.9), {
      mat: res.matMatteVC,
      vertexColors: true,
      color: styleB.wall,
      castShadow: false,
      receiveShadow: true,
    });
    batch.add('brick', res.geoUnitBox, localToBatchMat(null, side * (FRONT_X + 8.0), 0.14, faceZ - edge * 0.06, 16.0, 0.28, 0.12), {
      mat: res.matBrick,
      castShadow: false,
      receiveShadow: true,
    });
    batch.add('matte_vc', res.geoUnitBox, localToBatchMat(null, side * (FRONT_X + 4.0), 3.6, faceZ - edge * 0.08, 8.0, 0.2, 0.16), {
      mat: res.matMatteVC,
      vertexColors: true,
      color: styleA.trim,
      castShadow: false,
      receiveShadow: true,
    });
    batch.add('matte_vc', res.geoUnitBox, localToBatchMat(null, side * (FRONT_X + 3.2), 1.05, faceZ - edge * 0.04, 1.05, 2.1, 0.08), {
      mat: res.matMatteVC,
      vertexColors: true,
      color: 0x6f685f,
      castShadow: false,
      receiveShadow: true,
    });
    batch.add(isHigh ? 'win_warm' : 'win_dark', res.geoUnitBox, localToBatchMat(null, side * (FRONT_X + 6.4), 5.1, faceZ - edge * 0.04, 0.95, 1.25, 0.06), {
      mat: isHigh ? res.matWindowWarm : res.matWindowDark,
      castShadow: false,
      receiveShadow: false,
    });
    if (!isLow) {
      const balcX = side * (FRONT_X + 3.8);
      batch.add('matte_vc', res.geoUnitBox, localToBatchMat(null, balcX, 4.95, faceZ - edge * 0.34, 4.2, 0.18, 0.68), {
        mat: res.matMatteVC,
        vertexColors: true,
        color: styleA.trim,
        castShadow: false,
        receiveShadow: true,
      });
      batch.add('metal_vc', res.geoUnitBox, localToBatchMat(null, balcX, 5.55, faceZ - edge * 0.64, 4.2, 0.05, 0.05), {
        mat: res.matMetalVC,
        vertexColors: true,
        color: 0x222529,
        castShadow: false,
        receiveShadow: true,
      });
      batch.add('metal_vc', res.geoUnitBox, localToBatchMat(null, balcX, 5.25, faceZ - edge * 0.64, 4.2, 0.55, 0.04), {
        mat: res.matMetalVC,
        vertexColors: true,
        color: 0x222529,
        castShadow: false,
        receiveShadow: false,
      });
    }
    if (isHigh) {
      for (const lx of [2.5, 7.5, 12.0]) {
        batch.add('metal_vc', res.geoUnitBox, localToBatchMat(null, side * (FRONT_X + lx), 4.54, faceZ - edge * 0.07, 0.04, 0.04, 0.16), {
          mat: res.matMetalVC,
          vertexColors: true,
          color: 0x222529,
          castShadow: false,
          receiveShadow: false,
        });
        batch.add('lantern', res.geoLantern, localToBatchMat(null, side * (FRONT_X + lx), 4.45, faceZ - edge * 0.14), {
          mat: res.matLantern,
          castShadow: false,
          receiveShadow: false,
        });
      }
    }
  }

  // Alley back-turn wall + warm glow doorway
  batch.add('matte_vc', res.geoUnitBox, localToBatchMat(null, side * (FRONT_X + galiDepth), 4.6, opening.centerZ, 1.2, 9.2, opening.width + 2.4), {
    mat: res.matMatteVC,
    vertexColors: true,
    color: FACADE_STYLES[0].wall,
    castShadow: false,
    receiveShadow: true,
  });
  batch.add('shop_int_0', res.geoUnitBox, localToBatchMat(null, side * (FRONT_X + galiDepth - side * 0.65), 1.7, opening.centerZ, 0.08, 2.4, opening.width * 0.5), {
    mat: res.shopInteriorMats[0],
    castShadow: false,
    receiveShadow: false,
  });

  // Overhead archway lintel & crisp Hindi sign
  const archX = side * (FRONT_X + 0.15);
  const archBottomY = 4.35;
  const signH = 1.15;
  const signW = opening.width + 0.9;
  for (const edge of [-1, 1]) {
    batch.add('brick', res.geoUnitBox, localToBatchMat(null, archX, (archBottomY + signH) * 0.5, opening.centerZ + edge * (halfGap + 0.16), 0.42, archBottomY + signH, 0.32), {
      mat: res.matBrick,
      castShadow: false,
      receiveShadow: true,
    });
  }
  batch.add('metal_vc', res.geoUnitBox, localToBatchMat(null, archX, archBottomY + signH * 0.5, opening.centerZ, 0.28, signH + 0.14, signW + 0.22), {
    mat: res.matMetalVC,
    vertexColors: true,
    color: 0x222529,
    castShadow: false,
    receiveShadow: true,
  });

  const archTex = getGaliArchTexture(dirArrow);
  const archMat = tracker.mat(
    new THREE.MeshStandardMaterial({
      color: archTex ? 0xffffff : 0x065f46,
      map: archTex || null,
      emissive: 0x0a3d2e,
      emissiveIntensity: isHigh ? 0.35 : 0.18,
      roughness: 0.48,
      metalness: 0.12,
      side: THREE.DoubleSide,
    }),
  );
  const archKey = `gali_portal_${side < 0 ? 'L' : 'R'}`;
  batch.add(archKey, res.geoUnitPlane, localToBatchMat(null, archX - side * 0.16, archBottomY + signH * 0.5, opening.centerZ, signW, signH, 1, 0, side < 0 ? Math.PI / 2 : -Math.PI / 2, 0), {
    mat: archMat,
    castShadow: false,
    receiveShadow: false,
  });
  const bracketY = archBottomY + signH * 0.5 + 0.48;
  batch.add('metal_vc', res.geoUnitBox, localToBatchMat(null, side * (FRONT_X - 1.1), bracketY, opening.zEnd + 0.08, 2.55, 0.08, 0.08), {
    mat: res.matMetalVC,
    vertexColors: true,
    color: 0x222529,
    castShadow: false,
    receiveShadow: true,
  });
  batch.add(archKey, res.geoUnitPlane, localToBatchMat(null, side * (FRONT_X - 1.15), archBottomY + signH * 0.5, opening.zEnd + 0.08, 2.4, 0.85, 1), {
    mat: archMat,
    castShadow: false,
    receiveShadow: false,
  });

  if (!isLow) {
    batch.add('wire', res.geoUnitBox, localToBatchMat(null, side * (FRONT_X + 2.8), 6.2, opening.centerZ, 0.03, 0.03, opening.width), {
      mat: res.matWire,
      castShadow: false,
      receiveShadow: false,
    });
  }
}

/**
 * Emits sidewalk utility poles, crisscrossed black bijli taar power wires (batched into 1 draw!),
 * and colorful triangular jhandiyan bunting garlands (1 InstancedMesh draw!).
 * Skips any utility pole or sightline wire inside a shortcut lane `[sc.zExit - 3, sc.zEntry + 3]`.
 * Called only when side === 1.
 */
function buildOverheadAtmosphere(chunk, batch, res, tracker, rng, tier, rightOpening) {
  const isLow = tier === 'low';
  const isHigh = tier === 'high';

  const leftCut = resolveShortcutLane(chunk, -1);
  const rightCut = resolveShortcutLane(chunk, 1);
  const leftOpening = resolveGaliOpening(chunk, -1);

  const isPoleBlocked = (z, cut, opening) => {
    if (cut && z >= cut.zMin - 3.0 && z <= cut.zMax + 3.0) return true;
    if (opening && z >= opening.zStart - 3.0 && z <= opening.zEnd + 3.0) return true;
    return false;
  };

  const chunkType = chunk?.type || 'bazaar_wide';
  const chunkLen = chunk?.length ?? CHUNK_LENGTH;
  const archZBay =
    chunkType === 'start_depot'
      ? -Math.min(12, chunkLen * 0.25)
      : chunkType === 'drop_gate'
        ? -Math.max(12, chunkLen - 14)
        : null;
  const isNearArch = (z) => archZBay !== null && Math.abs(z - archZBay) <= 8.0;

  // Pole Z anchors along chunk — SKIP poles inside any shortcut span [sc.zExit - 3, sc.zEntry + 3] on sc.side
  // and keep start_depot poles clear of the DELIVERY START arch & flanking signboards (zBay ± 8m)
  const rawPoleZs =
    chunkType === 'start_depot'
      ? isLow
        ? [-26, -46]
        : [-22, -30, -50]
      : isLow
        ? [-14, -46]
        : [-10, -30, -50];
  const basePoleZs = chunkType === 'start_depot' ? rawPoleZs.filter((z) => !isNearArch(z)) : rawPoleZs;
  const leftPoles = [];
  const rightPoles = [];

  for (const bz of basePoleZs) {
    if (!isPoleBlocked(bz, leftCut, leftOpening)) {
      leftPoles.push(new THREE.Vector3(-POLE_X, 0, bz));
    }
    if (!isPoleBlocked(bz, rightCut, rightOpening)) {
      rightPoles.push(new THREE.Vector3(POLE_X, 0, bz));
    }
  }

  // Render remaining utility poles with cross-arms & ceramic insulators (castShadow OFF)
  const poleH = 8.9;
  const allPoles = [...leftPoles, ...rightPoles];
  for (const p of allPoles) {
    batch.add('matte_vc', res.geoUnitBox, localToBatchMat(null, p.x, poleH * 0.5, p.z, 0.2, poleH, 0.2), {
      mat: res.matMatteVC,
      vertexColors: true,
      color: 0x8b867d,
      castShadow: false,
      receiveShadow: true,
    });
    const armY1 = poleH - 0.65;
    const armY2 = poleH - 1.45;
    const armSide = p.x < 0 ? 1 : -1;
    batch.add('metal_vc', res.geoUnitBox, localToBatchMat(null, p.x + armSide * 0.22, armY1, p.z, 1.35, 0.08, 0.08), {
      mat: res.matMetalVC,
      vertexColors: true,
      color: 0x222529,
      castShadow: false,
      receiveShadow: false,
    });
    batch.add('metal_vc', res.geoUnitBox, localToBatchMat(null, p.x + armSide * 0.16, armY2, p.z, 1.05, 0.07, 0.07), {
      mat: res.matMetalVC,
      vertexColors: true,
      color: 0x222529,
      castShadow: false,
      receiveShadow: false,
    });

    if (!isLow) {
      for (const ix of [-0.45, 0.0, 0.45]) {
        batch.add('metal_vc', res.geoUnitBox, localToBatchMat(null, p.x + armSide * 0.22 + ix, armY1 + 0.1, p.z, 0.08, 0.13, 0.08), {
          mat: res.matMetalVC,
          vertexColors: true,
          color: 0xe8edf0,
          castShadow: false,
          receiveShadow: false,
        });
      }
      if (isHigh && rng() > 0.3) {
        batch.add('matte_vc', res.geoUnitBox, localToBatchMat(null, p.x + armSide * 0.14, 3.6, p.z, 0.26, 0.42, 0.22), {
          mat: res.matMatteVC,
          vertexColors: true,
          color: 0x6f685f,
          castShadow: false,
          receiveShadow: true,
        });
      }
    }
  }

  const tubSegs = isLow ? 8 : isHigh ? 12 : 10;
  const radSegs = isLow ? 4 : 5;

  // Longitudinal sagging wires along sides WITHOUT a shortcut lane (never bisect shortcut camera sightline!)
  const longLevels = isLow ? [7.6, 8.2] : isHigh ? [6.9, 7.4, 7.9, 8.4, 8.75] : [7.25, 7.85, 8.45];
  for (const s of [-1, 1]) {
    if ((s < 0 && leftCut) || (s > 0 && rightCut)) continue;
    const xBase = s * POLE_X;
    for (let li = 0; li < longLevels.length; li += 1) {
      const y = longLevels[li];
      const xOff = (li % 2 === 0 ? -0.3 : 0.28) * s;
      const pStart = new THREE.Vector3(xBase + xOff, y, 0);
      const pMid = new THREE.Vector3(xBase + xOff, y - 0.15 + rng() * 0.25, -CHUNK_LENGTH * 0.5);
      const pEnd = new THREE.Vector3(xBase + xOff, y, -CHUNK_LENGTH);
      addCatenaryWire(batch, 'wire', res.matWire, pStart, pMid, 0.55 + rng() * 0.35, isLow ? 0.028 : 0.024, tubSegs, radSegs);
      addCatenaryWire(batch, 'wire', res.matWire, pMid, pEnd, 0.55 + rng() * 0.35, isLow ? 0.028 : 0.024, tubSegs, radSegs);
    }
  }

  // Crisscrossed diagonal street-spanning bijli taar arcs (high-anchored over shortcut sides)
  const crossCount = isLow ? 3 : isHigh ? 9 : 6;
  for (let i = 0; i < crossCount; i += 1) {
    const z1 = -4 - rng() * (CHUNK_LENGTH - 8);
    const z2 = Math.max(-CHUNK_LENGTH + 2, Math.min(-2, z1 + (rng() - 0.5) * 20));
    const y1 = leftCut ? 8.1 + rng() * 1.4 : 6.9 + rng() * 2.2;
    const y2 = rightCut ? 8.1 + rng() * 1.4 : 6.9 + rng() * 2.2;
    const leftX = leftCut ? -(FRONT_X + 0.45) : -(POLE_X + (rng() > 0.4 ? 1.5 : 0));
    const rightX = rightCut ? FRONT_X + 0.45 : POLE_X + (rng() > 0.4 ? 1.5 : 0);
    const sag = 0.65 + rng() * 0.8;
    const radius = 0.02 + rng() * 0.012;
    addCatenaryWire(
      batch,
      'wire',
      res.matWire,
      new THREE.Vector3(leftX, y1, z1),
      new THREE.Vector3(rightX, y2, z2),
      sag,
      radius,
      tubSegs,
      radSegs,
    );
  }

  // Colorful triangular jhandiyan bunting garlands strung across the main road
  // Skip arch bay ± 8m on start_depot / drop_gate so garlands never pierce DELIVERY START / डिलीवरी पॉइंट titles
  let buntingZs;
  if (chunkType === 'start_depot') {
    buntingZs = (isLow ? [-30, -50] : [-28, -42, -54]).filter((z) => !isNearArch(z));
  } else if (chunkType === 'drop_gate') {
    buntingZs = (isLow ? [-18] : [-12, -26]).filter((z) => !isNearArch(z));
  } else if (chunkType === 'chauraha_busy') {
    buntingZs = isLow ? [-16, -42] : [-10, -24, -38, -50];
  } else {
    buntingZs = isLow ? [-28] : isHigh ? [-12, -30, -48] : [-18, -42];
  }

  const flagTransforms = [];
  const flagColors = [];
  const dummy = new THREE.Object3D();
  const colorObj = new THREE.Color();

  for (let sIdx = 0; sIdx < buntingZs.length; sIdx += 1) {
    const zBase = buntingZs[sIdx];
    const zShift = (rng() - 0.5) * 5.0;
    const yAnchor = 6.55 + rng() * 0.85;
    const sag = 0.68 + rng() * 0.38;
    const pLeft = new THREE.Vector3(-(FRONT_X - 0.2), yAnchor, zBase - zShift * 0.5);
    const pRight = new THREE.Vector3(FRONT_X - 0.2, yAnchor + (rng() - 0.5) * 0.28, zBase + zShift * 0.5);

    const curve = addCatenaryWire(batch, 'matte_vc', res.matMatteVC, pLeft, pRight, sag, 0.02, isLow ? 10 : 12, 4, {
      vertexColors: true,
      color: 0x4b433a,
    });

    const flagCount = isLow ? 18 : isHigh ? 28 : 22;
    const angleY = Math.atan2(pRight.z - pLeft.z, pRight.x - pLeft.x);
    for (let f = 1; f < flagCount; f += 1) {
      const t = f / flagCount;
      const pos = curve.getPoint(t);
      dummy.position.set(pos.x, pos.y - 0.01, pos.z);
      dummy.rotation.set(0.06 * Math.sin(f * 1.7 + sIdx), -angleY, 0.04 * Math.cos(f * 2.1));
      const sc = 0.92 + (f % 3) * 0.1;
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      flagTransforms.push(dummy.matrix.clone());
      flagColors.push(BUNTING_COLORS[(f + sIdx * 2) % BUNTING_COLORS.length]);
    }
  }

  if (flagTransforms.length > 0) {
    const flagMat = tracker.mat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.72,
        metalness: 0.0,
        side: THREE.DoubleSide,
      }),
    );
    const instFlags = tracker.inst(new THREE.InstancedMesh(res.geoFlag, flagMat, flagTransforms.length));
    for (let i = 0; i < flagTransforms.length; i += 1) {
      instFlags.setMatrixAt(i, flagTransforms[i]);
      colorObj.setHex(flagColors[i]);
      instFlags.setColorAt(i, colorObj);
    }
    instFlags.instanceMatrix.needsUpdate = true;
    if (instFlags.instanceColor) instFlags.instanceColor.needsUpdate = true;
    return instFlags;
  }
  return null;
}

/**
 * Adds distant mid-rise/high-rise Kanpur city skyline blocks far behind the main street canyon
 * (batched into 1 single draw call).
 */
function buildDistantSkyline(side, batch, res, rng, tier) {
  if (tier === 'low') return;
  const count = tier === 'high' ? 4 : 2;
  for (let i = 0; i < count; i += 1) {
    const w = 10 + rng() * 10;
    const d = 10 + rng() * 8;
    const h = 16 + rng() * 18;
    const x = side * (FRONT_X + 26 + rng() * 14);
    const z = -6 - (i + 0.5) * (CHUNK_LENGTH / count) + (rng() - 0.5) * 6;
    batch.add('distant_skyline', res.geoUnitBox, localToBatchMat(null, x, h * 0.5, z, w, h, d), {
      mat: res.matDistantTower,
      castShadow: false,
      receiveShadow: false,
    });
  }
}

/**
 * Renders bridge_span riverfront vista: concrete pylon towers, overhead arch lights,
 * portal arch ribs (on side === 1), and distant Ganga ghat & temple shikhara silhouettes.
 */
function buildBridgeSpanBlock(side, res, tracker, rng, tier) {
  const isLow = tier === 'low';
  const isHigh = tier === 'high';
  const group = new THREE.Group();
  group.name = `bridge_span_${side < 0 ? 'left' : 'right'}`;
  const batch = createBatchCollector();

  const towerX = side * (ROAD_HALF_WIDTH + 3.1);
  const matWater = tracker.mat(
    new THREE.MeshStandardMaterial({
      color: 0x4f7889,
      roughness: isHigh ? 0.18 : 0.34,
      metalness: isHigh ? 0.45 : 0.2,
    }),
  );

  const towerZs = [-15, -45];
  const geoDome = tracker.geo(new THREE.SphereGeometry(0.68, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55));
  const geoSpireCache = [];

  for (const tz of towerZs) {
    // Primary concrete pylon shafts (only shadow casters on med/high)
    batch.add(isLow ? 'matte_vc' : 'wall_cast_vc', res.geoUnitBox, localToBatchMat(null, towerX, 3.6, tz, 2.2, 7.2, 2.4), {
      mat: isLow ? res.matMatteVC : res.matWallCastVC,
      vertexColors: true,
      color: 0xc2b29c,
      castShadow: !isLow,
      receiveShadow: true,
    });
    batch.add(isLow ? 'matte_vc' : 'wall_cast_vc', res.geoUnitBox, localToBatchMat(null, towerX, 9.2, tz, 1.55, 4.4, 1.7), {
      mat: isLow ? res.matMatteVC : res.matWallCastVC,
      vertexColors: true,
      color: 0xc2b29c,
      castShadow: !isLow,
      receiveShadow: true,
    });
    batch.add('matte_vc', res.geoUnitBox, localToBatchMat(null, towerX, 7.35, tz, 2.4, 0.55, 2.6), {
      mat: res.matMatteVC,
      vertexColors: true,
      color: 0xb95f3c,
      castShadow: false,
      receiveShadow: true,
    });
    batch.add('matte_vc', res.geoUnitBox, localToBatchMat(null, towerX, 11.65, tz, 1.9, 0.45, 2.05), {
      mat: res.matMatteVC,
      vertexColors: true,
      color: 0xb95f3c,
      castShadow: false,
      receiveShadow: true,
    });
    if (!isLow) {
      batch.add('matte_vc', geoDome, localToBatchMat(null, towerX, 11.88, tz, 1, 1, 1), {
        mat: res.matMatteVC,
        vertexColors: true,
        color: 0xb95f3c,
        castShadow: false,
        receiveShadow: true,
      });
    }

    const armX = towerX - side * 1.15;
    batch.add('metal_vc', res.geoUnitBox, localToBatchMat(null, towerX - side * 0.65, 6.2, tz, 1.35, 0.12, 0.12), {
      mat: res.matMetalVC,
      vertexColors: true,
      color: 0x4b5563,
      castShadow: false,
      receiveShadow: false,
    });
    batch.add('lantern', res.geoLantern, localToBatchMat(null, armX, 6.02, tz, 1.6, 1.6, 1.6), {
      mat: res.matLantern,
      castShadow: false,
      receiveShadow: false,
    });
  }

  batch.add('metal_vc', res.geoUnitBox, localToBatchMat(null, side * (ROAD_HALF_WIDTH + 2.15), 2.15, -CHUNK_LENGTH * 0.5, 0.18, 0.18, CHUNK_LENGTH), {
    mat: res.matMetalVC,
    vertexColors: true,
    color: 0x4b5563,
    castShadow: false,
    receiveShadow: false,
  });

  // Distant Ganga river plane below deck
  const geoRiver = tracker.geo(new THREE.PlaneGeometry(58, CHUNK_LENGTH + 4));
  batch.add('river', geoRiver, localToBatchMat(null, side * (ROAD_HALF_WIDTH + 34), -3.6, -CHUNK_LENGTH * 0.5, 1, 1, 1, -Math.PI / 2, 0, 0), {
    mat: matWater,
    castShadow: false,
    receiveShadow: false,
  });

  // Distant riverfront ghat silhouettes + temple spires
  const ghatBaseX = side * (ROAD_HALF_WIDTH + 48 + rng() * 6);
  const ghatZ = -CHUNK_LENGTH * (0.28 + rng() * 0.44);
  for (let step = 0; step < 3; step += 1) {
    batch.add('matte_vc', res.geoUnitBox, localToBatchMat(null, ghatBaseX + side * step * 2.2, -2.5 + step * 1.4, ghatZ, 3.8, 2.2, 22 + rng() * 14), {
      mat: res.matMatteVC,
      vertexColors: true,
      color: 0xa48e74,
      castShadow: false,
      receiveShadow: false,
    });
  }
  const spireCount = isLow ? 1 : 2;
  for (let s = 0; s < spireCount; s += 1) {
    const sx = ghatBaseX + side * (5 + rng() * 4);
    const sz = ghatZ + (s === 0 ? -5.5 : 6.0) + (rng() - 0.5) * 3;
    const baseH = 5.5 + rng() * 3.5;
    batch.add('matte_vc', res.geoUnitBox, localToBatchMat(null, sx, baseH * 0.5 - 1.0, sz, 4.6, baseH, 4.6), {
      mat: res.matMatteVC,
      vertexColors: true,
      color: 0xa48e74,
      castShadow: false,
      receiveShadow: false,
    });
    const spireGeo = new THREE.ConeGeometry(2.5, 8.5 + rng() * 4.5, 6);
    geoSpireCache.push(spireGeo);
    batch.add('matte_vc', spireGeo, localToBatchMat(null, sx, baseH + 3.2, sz, 1, 1, 1), {
      mat: res.matMatteVC,
      vertexColors: true,
      color: 0xb95f3c,
      castShadow: false,
      receiveShadow: false,
    });
  }

  if (side === 1) {
    for (const tz of towerZs) {
      const pL = new THREE.Vector3(-(ROAD_HALF_WIDTH + 3.1), 10.2, tz);
      const pR = new THREE.Vector3(ROAD_HALF_WIDTH + 3.1, 10.2, tz);
      addCatenaryWire(batch, 'metal_vc', res.matMetalVC, pL, pR, -2.3, 0.24, isLow ? 10 : 14, 6, {
        vertexColors: true,
        color: 0x4b5563,
      });
      addCatenaryWire(batch, 'metal_vc', res.matMetalVC, new THREE.Vector3(pL.x, 9.1, tz), new THREE.Vector3(pR.x, 9.1, tz), -1.5, 0.12, isLow ? 8 : 12, 5, {
        vertexColors: true,
        color: 0x4b5563,
      });
      batch.add('lantern', res.geoLantern, localToBatchMat(null, 0, 12.15, tz, 1.8, 1.8, 1.8), {
        mat: res.matLantern,
        castShadow: false,
        receiveShadow: false,
      });
    }
    for (const s of [-1, 1]) {
      const cx = s * (ROAD_HALF_WIDTH + 3.1);
      addCatenaryWire(batch, 'wire', res.matWire, new THREE.Vector3(cx, 11.2, 0), new THREE.Vector3(cx, 11.2, -15), 1.1, 0.06, isLow ? 6 : 10, 4);
      addCatenaryWire(batch, 'wire', res.matWire, new THREE.Vector3(cx, 11.2, -15), new THREE.Vector3(cx, 11.2, -45), 2.4, 0.06, isLow ? 8 : 12, 4);
      addCatenaryWire(batch, 'wire', res.matWire, new THREE.Vector3(cx, 11.2, -45), new THREE.Vector3(cx, 11.2, -CHUNK_LENGTH), 1.1, 0.06, isLow ? 6 : 10, 4);
    }
  }

  batch.flush(group, tracker);
  for (const g of geoSpireCache) g.dispose();

  return { group, dispose: () => tracker.dispose() };
}

/**
 * Main exported builder matching PROJECT.md § 6 contract.
 *
 * @param {object} chunk - Chunk descriptor from map_gen (`type`, `index`, `shortcut`, `mood`, `facadeStyles`)
 * @param {number} side - `-1` (left, faces +X) or `+1` (right, faces -X)
 * @param {object} assets - Asset helper (`createShopBoardTexture`, `createBuildingFacadeTexture`)
 * @param {function} [rng] - Deterministic PRNG returning [0, 1)
 * @param {'low'|'medium'|'high'} [tier='medium'] - Graphics quality tier
 * @returns {{ group: THREE.Group, dispose: () => void }}
 */
export function createBuildingBlock(chunk = {}, side = 1, assets = null, rng = null, tier = 'medium') {
  const normSide = side < 0 ? -1 : 1;
  const normTier = tier === 'low' || tier === 'high' ? tier : 'medium';
  const rand = typeof rng === 'function' ? rng : createFallbackRng((chunk?.index ?? 0) * 7919 + (normSide < 0 ? 17 : 53));

  const tracker = createTracker();
  const chunkMood = chunk?.mood?.id || chunk?.mood || '';
  const res = createSharedResources(tracker, normTier, assets, chunkMood);

  if (chunk?.type === 'bridge_span') {
    return buildBridgeSpanBlock(normSide, res, tracker, rand, normTier);
  }

  const group = new THREE.Group();
  group.name = `buildings_${chunk?.type || 'street'}_${normSide < 0 ? 'left' : 'right'}_${chunk?.index ?? 0}`;

  const batch = createBatchCollector();
  const shortcutLane = resolveShortcutLane(chunk, normSide);
  const opening = resolveGaliOpening(chunk, normSide);
  const solidSpans = getSolidSpans(opening);
  const preferredList =
    normSide < 0
      ? chunk?.leftFacades || chunk?.facadeStyles || null
      : chunk?.rightFacades || chunk?.facadeStyles || null;

  let bIdx = 0;
  let prevStyleKey = '';
  let shopCursor = Math.floor(rand() * KANPUR_SHOPS.length);

  const houseMat = new THREE.Matrix4();
  const housePos = new THREE.Vector3();
  const houseQuat = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(0, normSide < 0 ? Math.PI / 2 : -Math.PI / 2, 0),
  );
  const houseScale = new THREE.Vector3(1, 1, 1);

  // With the Blender kit the houses come from world/kanpur/street.js; wires, bunting and skyline stay here
  for (const span of chunk?.modelKit ? [] : solidSpans) {
    const segments = subdivideSpan(span, rand);
    for (let si = 0; si < segments.length; si += 1) {
      const seg = segments[si];
      const touchesGali =
        opening !== null &&
        (Math.abs(seg.zEnd - opening.zStart) < 0.25 || Math.abs(seg.zStart - opening.zEnd) < 0.25);
      const inShortcutCorridor =
        shortcutLane !== null && seg.zEnd > shortcutLane.zMin + 0.2 && seg.zStart < shortcutLane.zMax - 0.2;

      const preferred = Array.isArray(preferredList) ? preferredList[bIdx % preferredList.length] : null;
      let style = pickFacadeStyle((chunk?.index ?? 0) * 3 + bIdx + (normSide > 0 ? 2 : 0), preferred, rand);
      if (style.key === prevStyleKey && !preferred) {
        style = FACADE_STYLES[(FACADE_STYLES.indexOf(style) + 1) % FACADE_STYLES.length];
      }
      prevStyleKey = style.key;

      const stories = chunk?.type === 'chauraha_busy' ? 2 + Math.floor(rand() * 3) : 1 + Math.floor(rand() * 3);
      const depth = 9.0 + rand() * 5.0;
      const setback = touchesGali || inShortcutCorridor ? 0.0 : rand() * 0.6;

      // Push facades back on shortcut corridor so the carved brick alley is cleanly recessed!
      const houseX = inShortcutCorridor ? normSide * (FRONT_X + GALI_RECESS_X) : normSide * FRONT_X;
      housePos.set(houseX, 0, (seg.zStart + seg.zEnd) * 0.5);
      houseMat.compose(housePos, houseQuat, houseScale);

      buildKanpurHouse(
        {
          width: seg.width,
          depth,
          stories,
          style,
          setback,
          shopStartIndex: shopCursor,
          tier: normTier,
          chunkMood,
          trimEdges: touchesGali || inShortcutCorridor,
          inShortcutCorridor,
        },
        houseMat,
        batch,
        res,
        assets,
        tracker,
        rand,
      );

      shopCursor = (shopCursor + (seg.width >= 9.4 ? 2 : 1)) % KANPUR_SHOPS.length;
      bIdx += 1;
    }
  }

  // Frame longitudinal tang gali shortcut lane with clean brick jambs, arch signs & overhead bunting
  let alleyFlags = null;
  if (shortcutLane) {
    alleyFlags = buildTangGaliCorridorFrame(shortcutLane, normSide, batch, res, tracker, rand, normTier);
  } else if (opening) {
    buildTangGaliPortal(opening, normSide, batch, res, tracker, rand, normTier);
  }

  // Subtle distant skyline silhouettes behind the main street canyon (1 draw call)
  buildDistantSkyline(normSide, batch, res, rand, normTier);

  // Overhead wires, utility poles, and jhandiyan bunting emitted ONCE on side === 1
  let streetFlags = null;
  if (normSide === 1) {
    streetFlags = buildOverheadAtmosphere(chunk, batch, res, tracker, rand, normTier, opening);
  }

  // Merge all static chunk geometries into minimal draw calls
  batch.flush(group, tracker);
  if (alleyFlags) group.add(alleyFlags);
  if (streetFlags) group.add(streetFlags);

  return {
    group,
    dispose: () => {
      tracker.dispose();
    },
  };
}

