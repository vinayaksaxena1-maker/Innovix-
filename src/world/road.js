/**
 * Kanpur road, curbs, footpaths, storm drains, potholes, speed breakers,
 * tang gali shortcut branches, Ganga Barrage bridge spans, start/drop bays,
 * and overhanging neem/peepal shade trees.
 *
 * Exclusive contract:
 *   export function createRoadSegment(chunk, assets, tier = 'medium')
 *   -> { group, dispose() }
 *
 * Coordinate convention (local group space):
 *   - z in [-chunkLength, 0] (0 = entry/near edge, -chunkLength = exit/far edge)
 *   - x = 0 is road center; drivable road width = ROAD_HALF_WIDTH * 2 (15m)
 *   - Road asphalt surface strictly at y = 0
 *   - Footpath top surface at y = 0.22
 *
 * Decal layering (strict ascending y to guarantee zero Z-fighting):
 *   y = 0.008  curb contact AO, ochre shoulder dust, bridge joint beds
 *   y = 0.014  center dashed reinforcement, edge lines, crosswalks, shortcut chevrons
 *   y = 0.018  start/drop painted bay markings & checkered finish line
 *   y = 0.022  storm-drain grates, pothole outer crumbling rim, road dry leaves
 *   y = 0.026  pothole deep interior pit
 *   y = 0.030  pothole rainwater puddle glint (roughness 0.12)
 *   y = 0.036  start/drop translucent beacon ring
 */

import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { CHUNK_LENGTH, ROAD_HALF_WIDTH, GALI_WIDTH } from '../core/levels.js';

const CURB_HEIGHT = 0.22;
const CURB_WIDTH = 0.28;
const CURB_BLOCK_LEN = 1.5;
const FOOTPATH_WIDTH = 2.8;
const GALI_RAMP_MARGIN = 6.0; // matches buildings.js ramp margin; encloses map_gen.js 7m ramp
const BRIDGE_DECK_DEPTH = 0.95;
const BRIDGE_WALK_WIDTH = 1.15;
const BRIDGE_WATER_Y = -11.5;
const BRIDGE_PIER_BOTTOM_Y = -18.0;
const ROAD_WIDTH = ROAD_HALF_WIDTH * 2;
const TILE_SIZE_M = 15; // road texture represents ~15m x 15m world patch (repeatY = 4 on 60m)

const NEEM_LEAF_PALETTES = [
  // Sunlit yellow-green (upper/sunward outer canopy crown)
  {
    name: 'neem_sunlit',
    base: '#6b9138',
    tip: '#8cb34c',
    shadow: '#4a6925',
    vein: '#a2c962',
    twig: '#665038',
    peepalRatio: 0.22,
    cardCountWeight: 0.34,
  },
  // Mid olive (lush main canopy volume)
  {
    name: 'neem_mid',
    base: '#496f2c',
    tip: '#628d3d',
    shadow: '#314d1d',
    vein: '#75a04a',
    twig: '#56422c',
    peepalRatio: 0.3,
    cardCountWeight: 0.38,
  },
  // Deep shadow green (cool shaded lower/inner boughs)
  {
    name: 'neem_shadow',
    base: '#2e4e24',
    tip: '#416932',
    shadow: '#1e3618',
    vein: '#527d3d',
    twig: '#463625',
    peepalRatio: 0.26,
    cardCountWeight: 0.28,
  },
];
// High-key warm sunlit greyish-brown tints so multiplying with bark CanvasTexture stays natural (not charred black)
const BARK_COLORS = [0xd8cbb8, 0xc9ba9f, 0xbfae95];
const LEAF_DECAL_COLORS = ['#7f5e2c', '#9d7636', '#5f632b', '#b18b42'];

// Module-scope shared textures (never disposed per chunk so active chunks stay intact)
let _sharedLeafCardTextures = null;
let _sharedBeaconFadeTexture = null;
let _sharedDryLeafScatterTexture = null;
let _sharedPotholeTexture = null;
let _sharedBarkTexture = null;
let _sharedArchSteelTexture = null;
let _sharedGaliCobbleTexture = null;
let _sharedRoadDisplacementMap = null;
let _sharedGrassTuftTexture = null;

function getSharedGrassTuftTexture() {
  if (_sharedGrassTuftTexture) return _sharedGrassTuftTexture;
  const canvas = makeCanvas(128, 128);
  if (!canvas) return makeFallbackSolidTex(null, [92, 118, 52, 255]);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);
  let s = 99887766 >>> 0;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
  for (let i = 0; i < 22; i += 1) {
    const bx = 26 + rand() * 76;
    const h = 42 + rand() * 72;
    const lean = (rand() - 0.5) * 46;
    const w = 4 + rand() * 5;
    const grad = ctx.createLinearGradient(bx, 126, bx + lean, 126 - h);
    grad.addColorStop(0, '#3e4f23');
    grad.addColorStop(0.55, '#617a34');
    grad.addColorStop(1, '#8ca04e');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(bx - w * 0.5, 128);
    ctx.quadraticCurveTo(bx + lean * 0.45, 128 - h * 0.55, bx + lean, 128 - h);
    ctx.quadraticCurveTo(bx + lean * 0.5 + w * 0.25, 128 - h * 0.5, bx + w * 0.5, 128);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  _sharedGrassTuftTexture = tex;
  return tex;
}

function getSharedRoadDisplacementMap() {
  if (_sharedRoadDisplacementMap) return _sharedRoadDisplacementMap;
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  let s = 314159265 >>> 0;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
  for (let y = 0; y < size; y += 1) {
    const v = y / size;
    for (let x = 0; x < size; x += 1) {
      const u = x / size;
      // Subtle drainage crown (center slightly raised, shoulders gently sloped)
      const dx = (u - 0.5) * 2;
      const crown = (1 - dx * dx) * 0.22;
      // Realistic heavy-traffic wheel ruts at u ~ 0.27 and u ~ 0.73
      const rutL = Math.exp(-Math.pow((u - 0.27) / 0.11, 2)) * 0.26;
      const rutR = Math.exp(-Math.pow((u - 0.73) / 0.11, 2)) * 0.26;
      // Longitudinal asphalt waviness + fine aggregate micro-height
      const wave = Math.sin(v * Math.PI * 6) * Math.cos(u * Math.PI * 4) * 0.08;
      const micro = (rand() - 0.5) * 0.10;
      // Clamp cleanly so peak stays below lane decal height (y = 0.014)
      const h = THREE.MathUtils.clamp(0.48 + crown - rutL - rutR + wave + micro, 0.08, 0.76);
      const byte = Math.round(h * 255);
      const idx = (y * size + x) * 4;
      data[idx] = byte;
      data[idx + 1] = byte;
      data[idx + 2] = byte;
      data[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  _sharedRoadDisplacementMap = tex;
  return tex;
}

function normalizeTier(tier) {
  return tier === 'low' || tier === 'high' ? tier : 'medium';
}

function createRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function computeChunkSeed(chunk) {
  if (Number.isFinite(chunk?.seed)) return chunk.seed >>> 0;
  const idx = Number.isFinite(chunk?.index) ? chunk.index : 0;
  const typeStr = String(chunk?.type ?? 'bazaar_wide');
  let hash = 2166136261 >>> 0;
  for (let i = 0; i < typeStr.length; i += 1) {
    hash ^= typeStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return (hash + idx * 7919 + 42013) >>> 0;
}

function makeCanvas(width, height) {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  return null;
}

function createTrackedResources() {
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();

  return {
    trackGeo(g) {
      if (g) geometries.add(g);
      return g;
    },
    trackMat(m) {
      if (m) materials.add(m);
      return m;
    },
    trackTex(t) {
      if (t) textures.add(t);
      return t;
    },
    trackObject(root) {
      if (!root || typeof root.traverse !== 'function') return;
      root.traverse((child) => {
        if (child.geometry) geometries.add(child.geometry);
        if (child.material) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          for (const m of mats) {
            if (m) materials.add(m);
          }
        }
      });
    },
    dispose() {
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

function finalizeOwnedTexture(canvas, res, {
  repeatX = 1,
  repeatY = 1,
  colorSpace = THREE.SRGBColorSpace,
  anisotropy = 4,
  wrapS = null,
  wrapT = null,
} = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = colorSpace;
  tex.wrapS = wrapS ?? (repeatX > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping);
  tex.wrapT = wrapT ?? (repeatY > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping);
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return res ? res.trackTex(tex) : tex;
}

function makeFallbackSolidTex(res, rgba, colorSpace = THREE.SRGBColorSpace) {
  const tex = new THREE.DataTexture(new Uint8Array(rgba), 1, 1);
  tex.colorSpace = colorSpace;
  tex.needsUpdate = true;
  return res ? res.trackTex(tex) : tex;
}

function normalizeShortcutSide(side) {
  if (side === -1 || side === 'left' || side === 'L') return -1;
  if (side === 1 || side === 'right' || side === 'R') return 1;
  return -1;
}

function toLocalZ(rawZ, chunk, length, fallbackZ) {
  if (!Number.isFinite(rawZ)) return fallbackZ;
  if (rawZ <= 0.01 && rawZ >= -length - 0.01) {
    return rawZ;
  }
  if (Number.isFinite(chunk?.zStart)) {
    const rel = rawZ - chunk.zStart;
    if (rel <= 1 && rel >= -length - 1) {
      return THREE.MathUtils.clamp(rel, -length, 0);
    }
  }
  if (rawZ > 0 && rawZ <= length) {
    return -rawZ;
  }
  return THREE.MathUtils.clamp(rawZ, -length, 0);
}

/**
 * Resolves the full longitudinal shortcut corridor [zMin, zMax] in chunk-local Z
 * matching map_gen.js (zEntry ≈ -7, zExit ≈ -53) and buildings.js resolveShortcutLane().
 */
function resolveShortcutSpan(shortcut, chunk, length) {
  const side = normalizeShortcutSide(shortcut?.side ?? chunk?.shortcutSide);
  const width = Number.isFinite(shortcut?.width) ? Math.max(2.8, shortcut.width) : GALI_WIDTH;

  let zMin = null;
  let zMax = null;

  if (Number.isFinite(shortcut?.zEntry) && Number.isFinite(shortcut?.zExit)) {
    const lEntry = toLocalZ(shortcut.zEntry, chunk, length, -GALI_RAMP_MARGIN);
    const lExit = toLocalZ(shortcut.zExit, chunk, length, -length + GALI_RAMP_MARGIN);
    zMin = Math.min(lEntry, lExit);
    zMax = Math.max(lEntry, lExit);
  } else if (Number.isFinite(shortcut?.localZStart) && Number.isFinite(shortcut?.localZEnd)) {
    const span = Math.abs(shortcut.localZEnd - shortcut.localZStart);
    if (span > 12.0) {
      zMin = Math.min(shortcut.localZStart, shortcut.localZEnd);
      zMax = Math.max(shortcut.localZStart, shortcut.localZEnd);
    } else {
      zMin = Math.min(shortcut.localZStart, shortcut.localZEnd);
      zMax = Math.max(shortcut.localZStart, shortcut.localZEnd);
      return {
        side,
        width,
        zMin: Math.max(-length + 1, zMin),
        zMax: Math.min(-1, zMax),
        centerZ: (zMin + zMax) * 0.5,
        isFullCorridor: false,
      };
    }
  }

  if (zMin === null || zMax === null) {
    const margin = Math.min(GALI_RAMP_MARGIN, Math.max(2.0, length * 0.14));
    zMin = -length + margin;
    zMax = -margin;
  }

  zMin = Math.max(-length + 1.0, zMin);
  zMax = Math.min(-1.0, zMax);
  if (zMax - zMin < 4.0) {
    const center = (zMin + zMax) * 0.5;
    const half = Math.min(width * 0.5 + 1.5, length * 0.45);
    zMin = Math.max(-length + 1.0, center - half);
    zMax = Math.min(-1.0, center + half);
  }

  return {
    side,
    width,
    zMin,
    zMax,
    centerZ: (zMin + zMax) * 0.5,
    isFullCorridor: true,
  };
}

function applyUVRepeat(geometry, repeatX, repeatY) {
  const uv = geometry.attributes?.uv;
  if (!uv) return;
  for (let i = 0; i < uv.count; i += 1) {
    uv.setXY(i, uv.getX(i) * repeatX, uv.getY(i) * repeatY);
  }
  uv.needsUpdate = true;
}

/**
 * Merges multiple BufferGeometries (with optional transform & vertex color)
 * into one single non-indexed BufferGeometry and disposes the temporary inputs.
 */
function mergeGeometries(parts, res, { withColors = false, withUVs = true } = {}) {
  const prepared = [];
  let totalVerts = 0;
  const tmpColor = new THREE.Color();
  const v = new THREE.Vector3();
  const normalMat = new THREE.Matrix3();

  for (const part of parts) {
    if (!part?.geo) continue;
    const g = part.geo.index ? part.geo.toNonIndexed() : part.geo.clone();
    if (part.matrix) {
      g.applyMatrix4(part.matrix);
    }
    const pos = g.attributes.position;
    if (!pos || pos.count === 0) {
      g.dispose();
      continue;
    }
    if (!g.attributes.normal) {
      g.computeVertexNormals();
    } else if (part.matrix) {
      // Ensure normals remain normalized after non-uniform scale
      normalMat.getNormalMatrix(part.matrix);
      const nAttr = g.attributes.normal;
      for (let i = 0; i < nAttr.count; i += 1) {
        v.fromBufferAttribute(nAttr, i).normalize();
        nAttr.setXYZ(i, v.x, v.y, v.z);
      }
    }
    totalVerts += pos.count;
    prepared.push({ geo: g, count: pos.count, color: part.color ?? 0xffffff });
    if (part.disposeInput !== false) {
      part.geo.dispose();
    }
  }

  if (totalVerts === 0) return null;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = withUVs ? new Float32Array(totalVerts * 2) : null;
  const colors = withColors ? new Float32Array(totalVerts * 3) : null;

  let offset = 0;
  for (const item of prepared) {
    const { geo, count, color } = item;
    const posArr = geo.attributes.position.array;
    const normArr = geo.attributes.normal.array;
    positions.set(posArr, offset * 3);
    normals.set(normArr, offset * 3);
    if (uvs) {
      if (geo.attributes.uv) {
        uvs.set(geo.attributes.uv.array, offset * 2);
      }
    }
    if (colors) {
      tmpColor.set(color);
      for (let i = 0; i < count; i += 1) {
        const ci = (offset + i) * 3;
        colors[ci] = tmpColor.r;
        colors[ci + 1] = tmpColor.g;
        colors[ci + 2] = tmpColor.b;
      }
    }
    offset += count;
    geo.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  if (uvs) {
    merged.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  }
  if (colors) {
    merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  merged.computeBoundingSphere();
  return res ? res.trackGeo(merged) : merged;
}

/**
 * Procedural dusty Indian interlocking footpath paver texture.
 */
function buildFootpathPaverTexture(res, rng) {
  const canvas = makeCanvas(256, 256);
  if (!canvas) return makeFallbackSolidTex(res, [176, 154, 128, 255]);
  const ctx = canvas.getContext('2d');

  // Dusty grout base
  ctx.fillStyle = '#8b765f';
  ctx.fillRect(0, 0, 256, 256);

  const rowH = 32;
  const colW = 64;
  for (let y = 0; y < 256; y += rowH) {
    const row = Math.floor(y / rowH);
    const xOff = (row % 2) * (colW * 0.5);
    for (let x = -colW; x < 256 + colW; x += colW) {
      const tint = rng();
      let r = 176;
      let g = 152;
      let b = 124;
      if (tint > 0.72) {
        // Warm terracotta paver accent
        r = 166;
        g = 116;
        b = 88;
      } else if (tint < 0.22) {
        r = 154;
        g = 138;
        b = 118;
      }
      const jitter = (rng() - 0.5) * 18;
      ctx.fillStyle = `rgb(${Math.round(r + jitter)}, ${Math.round(g + jitter)}, ${Math.round(b + jitter)})`;
      ctx.fillRect(x + xOff + 2, y + 2, colW - 4, rowH - 4);
      // Slight sunlit top highlight edge
      ctx.fillStyle = 'rgba(255, 240, 215, 0.14)';
      ctx.fillRect(x + xOff + 2, y + 2, colW - 4, 3);
    }
  }

  // Fine Kanpur dust wash
  for (let i = 0; i < 600; i += 1) {
    ctx.fillStyle = `rgba(196, 158, 108, ${0.06 + rng() * 0.12})`;
    ctx.fillRect(rng() * 256, rng() * 256, 2 + rng() * 4, 2 + rng() * 3);
  }

  return finalizeOwnedTexture(canvas, res, {
    repeatX: 1,
    repeatY: 1,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    anisotropy: 4,
  });
}

/**
 * Procedural soft shoulder dust / curb contact AO gradient texture.
 */
function buildShoulderDustTexture(res, rng) {
  const canvas = makeCanvas(128, 256);
  if (!canvas) return makeFallbackSolidTex(res, [196, 156, 106, 180]);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 128, 256);

  // Curb-hugging dust drift (u=0 sits at curb, u=1 fades inward into road)
  const g = ctx.createLinearGradient(0, 0, 128, 0);
  g.addColorStop(0, 'rgba(62, 46, 30, 0.42)');
  g.addColorStop(0.16, 'rgba(192, 150, 96, 0.56)');
  g.addColorStop(0.55, 'rgba(198, 158, 108, 0.24)');
  g.addColorStop(1, 'rgba(198, 158, 108, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 256);

  // Grit flecks & streaks
  for (let i = 0; i < 360; i += 1) {
    const x = Math.pow(rng(), 1.6) * 112;
    const y = rng() * 256;
    ctx.fillStyle = rng() > 0.35
      ? `rgba(218, 180, 126, ${0.14 + rng() * 0.22})`
      : `rgba(82, 60, 38, ${0.12 + rng() * 0.16})`;
    ctx.fillRect(x, y, 2 + rng() * 4, 2 + rng() * 5);
  }

  return finalizeOwnedTexture(canvas, res, {
    repeatX: 1,
    repeatY: 1,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.RepeatWrapping,
    anisotropy: 4,
  });
}

/**
 * Procedural dust-blended cast-iron roadside gutter grate texture.
 */
function buildDrainGrateTexture(res) {
  const canvas = makeCanvas(128, 64);
  if (!canvas) return makeFallbackSolidTex(res, [78, 74, 68, 255]);
  const ctx = canvas.getContext('2d');

  // Muted dusty sump interior (avoids harsh pitch-black barcode contrast)
  ctx.fillStyle = '#3c3731';
  ctx.fillRect(0, 0, 128, 64);

  // Weathered sandstone/concrete curb collar
  ctx.fillStyle = '#8d8170';
  ctx.fillRect(0, 0, 128, 9);
  ctx.fillRect(0, 55, 128, 9);
  ctx.fillRect(0, 0, 8, 64);
  ctx.fillRect(120, 0, 8, 64);

  // Subtle weathered iron grate slats
  for (let x = 10; x < 118; x += 12) {
    ctx.fillStyle = '#5c5852';
    ctx.fillRect(x, 9, 6, 46);
    ctx.fillStyle = '#736e66';
    ctx.fillRect(x + 1, 9, 2, 46);
  }
  // Center stiffener rib
  ctx.fillStyle = '#504c47';
  ctx.fillRect(8, 30, 112, 5);
  // Warm Kanpur ochre dust wash so grate blends organically into asphalt shoulder
  ctx.fillStyle = 'rgba(164, 130, 90, 0.34)';
  ctx.fillRect(0, 0, 128, 64);

  return finalizeOwnedTexture(canvas, res, {
    repeatX: 1,
    repeatY: 1,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    anisotropy: 4,
  });
}

/**
 * Procedural jagged pothole outer rim + dark sunken center illusion.
 */
function buildPotholeTexture(res, seed) {
  const canvas = makeCanvas(256, 256);
  if (!canvas) return makeFallbackSolidTex(res, [34, 30, 26, 230]);
  const ctx = canvas.getContext('2d');
  const rng = createRng(seed);
  ctx.clearRect(0, 0, 256, 256);

  const cx = 128;
  const cy = 128;
  const pts = 40;

  const makePoly = (baseR, jitterR) => {
    const poly = [];
    for (let i = 0; i < pts; i += 1) {
      const a = (i / pts) * Math.PI * 2;
      const r = baseR + (rng() - 0.5) * jitterR;
      poly.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r * (0.82 + rng() * 0.26)]);
    }
    return poly;
  };

  const tracePoly = (poly) => {
    const last = poly[poly.length - 1];
    const first = poly[0];
    ctx.beginPath();
    ctx.moveTo((last[0] + first[0]) * 0.5, (last[1] + first[1]) * 0.5);
    for (let i = 0; i < poly.length; i += 1) {
      const cur = poly[i];
      const next = poly[(i + 1) % poly.length];
      ctx.quadraticCurveTo(cur[0], cur[1], (cur[0] + next[0]) * 0.5, (cur[1] + next[1]) * 0.5);
    }
    ctx.closePath();
  };

  // Outer crumbling dust/aggregate halo
  const outer = makePoly(106, 12);
  tracePoly(outer);
  ctx.fillStyle = 'rgba(146, 132, 112, 0.54)';
  ctx.fill();

  // Pale fractured asphalt bevel lip
  const lip = makePoly(92, 10);
  tracePoly(lip);
  ctx.fillStyle = 'rgba(91, 88, 82, 0.78)';
  ctx.fill();

  // Deep sunken inner edge
  const pit = makePoly(74, 8);
  tracePoly(pit);
  const grad = ctx.createRadialGradient(cx - 10, cy - 10, 6, cx, cy, 80);
  grad.addColorStop(0, 'rgba(14, 13, 12, 0.96)');
  grad.addColorStop(0.55, 'rgba(26, 24, 22, 0.94)');
  grad.addColorStop(1, 'rgba(48, 42, 36, 0.9)');
  ctx.fillStyle = grad;
  ctx.fill();

  // Subtle sunlit inner rim highlight on one side to fake depth
  ctx.strokeStyle = 'rgba(205, 184, 150, 0.42)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 74, Math.PI * 0.12, Math.PI * 0.85);
  ctx.stroke();

  // Loose gravel chunks around lip
  for (let i = 0; i < 48; i += 1) {
    const a = rng() * Math.PI * 2;
    const r = 74 + rng() * 38;
    const gx = cx + Math.cos(a) * r;
    const gy = cy + Math.sin(a) * r;
    const s = 2 + rng() * 4;
    ctx.fillStyle = rng() > 0.4 ? 'rgba(92, 82, 70, 0.82)' : 'rgba(190, 162, 124, 0.78)';
    ctx.fillRect(gx, gy, s, s * 0.8);
  }

  return finalizeOwnedTexture(canvas, res, { anisotropy: 4 });
}

/**
 * Procedural faded yellow/white diagonal zebra warning stripes for speed breakers.
 */
function buildSpeedBreakerTexture(res, rng) {
  const canvas = makeCanvas(512, 128);
  if (!canvas) return makeFallbackSolidTex(res, [235, 184, 52, 255]);
  const ctx = canvas.getContext('2d');

  // Asphalt base
  ctx.fillStyle = '#3b3733';
  ctx.fillRect(0, 0, 512, 128);

  // Diagonal alternating yellow & off-white zebra stripes
  const stripeW = 36;
  for (let x = -128; x < 640; x += stripeW * 2) {
    // Yellow stripe
    ctx.fillStyle = '#e7b334';
    ctx.beginPath();
    ctx.moveTo(x, 128);
    ctx.lineTo(x + stripeW, 128);
    ctx.lineTo(x + stripeW + 38, 0);
    ctx.lineTo(x + 38, 0);
    ctx.closePath();
    ctx.fill();

    // Off-white stripe (narrower gap contrast)
    ctx.fillStyle = '#dcd3be';
    ctx.beginPath();
    ctx.moveTo(x + stripeW + 6, 128);
    ctx.lineTo(x + stripeW * 2 - 6, 128);
    ctx.lineTo(x + stripeW * 2 + 32, 0);
    ctx.lineTo(x + stripeW + 44, 0);
    ctx.closePath();
    ctx.fill();
  }

  // Heavy tire wear tracks scuffing the center paint
  const tireCenters = [120, 210, 305, 392];
  for (const tc of tireCenters) {
    const wg = ctx.createLinearGradient(tc - 30, 0, tc + 30, 0);
    wg.addColorStop(0, 'rgba(38, 34, 30, 0)');
    wg.addColorStop(0.5, 'rgba(38, 34, 30, 0.56)');
    wg.addColorStop(1, 'rgba(38, 34, 30, 0)');
    ctx.fillStyle = wg;
    ctx.fillRect(tc - 30, 0, 60, 128);
  }

  // Dusty gravel specks
  for (let i = 0; i < 420; i += 1) {
    ctx.fillStyle = `rgba(180, 148, 108, ${0.12 + rng() * 0.16})`;
    ctx.fillRect(rng() * 512, rng() * 128, 2 + rng() * 3, 2 + rng() * 3);
  }

  return finalizeOwnedTexture(canvas, res, {
    repeatX: 2,
    repeatY: 1,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    anisotropy: 4,
  });
}

/**
 * Procedural scattered dry neem/peepal leaf patch decal.
 */
function buildLeafScatterTexture(res, rng) {
  const canvas = makeCanvas(128, 128);
  if (!canvas) return makeFallbackSolidTex(res, [145, 112, 56, 160]);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);

  const count = 14 + Math.floor(rng() * 10);
  for (let i = 0; i < count; i += 1) {
    const x = 18 + rng() * 92;
    const y = 18 + rng() * 92;
    const angle = rng() * Math.PI * 2;
    const rx = 4 + rng() * 6;
    const ry = 1.8 + rng() * 2.5;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = LEAF_DECAL_COLORS[Math.floor(rng() * LEAF_DECAL_COLORS.length)];
    ctx.globalAlpha = 0.72 + rng() * 0.24;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  return finalizeOwnedTexture(canvas, res, { anisotropy: 2 });
}

/**
 * Procedural rippling Ganga river water texture for bridge spans.
 */
function buildRiverWaterTexture(res, rng) {
  const canvas = makeCanvas(256, 256);
  if (!canvas) return makeFallbackSolidTex(res, [44, 96, 108, 255]);
  const ctx = canvas.getContext('2d');

  // Muddy-teal sacred Ganga base gradient
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#275966');
  grad.addColorStop(0.5, '#346d78');
  grad.addColorStop(1, '#234f5c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Soft sunlit wave ripples
  for (let i = 0; i < 120; i += 1) {
    const x = rng() * 256;
    const y = rng() * 256;
    const w = 18 + rng() * 44;
    const h = 2 + rng() * 3;
    ctx.fillStyle = rng() > 0.45
      ? `rgba(255, 224, 178, ${0.08 + rng() * 0.14})`
      : `rgba(18, 42, 52, ${0.14 + rng() * 0.16})`;
    ctx.beginPath();
    ctx.ellipse(x, y, w * 0.5, h * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  return finalizeOwnedTexture(canvas, res, {
    repeatX: 6,
    repeatY: 3,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    anisotropy: 4,
  });
}

/**
 * Procedural bay stencil decal for start_depot / drop_gate.
 * Tightened proportions sit cleanly inside the widened glowing beacon ring.
 */
function buildBayStencilTexture(res, { labelHi, labelEn, color, borderColor }) {
  const canvas = makeCanvas(512, 256);
  if (!canvas) return makeFallbackSolidTex(res, [245, 195, 70, 210]);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 512, 256);

  // Opaque-leaning asphalt backing wash so sunlit haze and dashed center lines never bleed through stencil paint
  ctx.fillStyle = 'rgba(26, 22, 18, 0.86)';
  ctx.fillRect(14, 14, 484, 228);
  ctx.fillStyle = `${color}2c`;
  ctx.fillRect(16, 16, 480, 224);

  // Crisp worn dashed rectangle border with dark under-stroke for high sunlight readability
  ctx.setLineDash([34, 16]);
  ctx.strokeStyle = 'rgba(16, 12, 8, 0.65)';
  ctx.lineWidth = 15;
  ctx.strokeRect(20, 20, 472, 216);
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 10;
  ctx.strokeRect(20, 20, 472, 216);
  ctx.setLineDash([]);

  // Corner L brackets
  const bracket = 36;
  const corners = [
    [20, 20, 1, 1],
    [492, 20, -1, 1],
    [20, 236, 1, -1],
    [492, 236, -1, -1],
  ];
  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx + dx * bracket, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + dy * bracket);
    ctx.strokeStyle = 'rgba(16, 12, 8, 0.72)';
    ctx.lineWidth = 13;
    ctx.stroke();
    ctx.strokeStyle = '#fff9e6';
    ctx.lineWidth = 9;
    ctx.stroke();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';

  // Primary Hindi/EN stencil with heavy dark outline + crisp drop shadow
  ctx.font = '800 54px "Noto Sans Devanagari", sans-serif';
  ctx.fillStyle = 'rgba(14, 10, 6, 0.72)';
  ctx.fillText(labelHi, 259, 105);
  ctx.strokeStyle = 'rgba(16, 12, 8, 0.88)';
  ctx.lineWidth = 10;
  ctx.strokeText(labelHi, 256, 100);
  ctx.fillStyle = borderColor;
  ctx.fillText(labelHi, 256, 100);

  // Secondary subtitle with crisp dark outline
  ctx.font = '800 28px "Noto Sans Devanagari", sans-serif';
  ctx.strokeStyle = 'rgba(16, 12, 8, 0.84)';
  ctx.lineWidth = 7;
  ctx.strokeText(labelEn, 256, 168);
  ctx.fillStyle = '#fffdf5';
  ctx.fillText(labelEn, 256, 168);

  return finalizeOwnedTexture(canvas, res, { anisotropy: 4 });
}

/**
 * Shared module-scope soft vertical alpha-fade texture for start/drop beacon halos.
 * In CylinderGeometry UVs with flipY=true: canvas bottom (y=H) maps to asphalt (v=0),
 * canvas top (y=0) maps to cylinder top (v=1 at 1.8m).
 * Alpha is 0.28 at asphalt and fades smoothly to 0.0 by y = 1.6m (v = 0.89).
 */
function getSharedBeaconFadeTexture() {
  if (_sharedBeaconFadeTexture) return _sharedBeaconFadeTexture;
  const canvas = makeCanvas(64, 256);
  if (!canvas) {
    _sharedBeaconFadeTexture = makeFallbackSolidTex(null, [255, 255, 255, 64]);
    return _sharedBeaconFadeTexture;
  }
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 64, 256);
  const grad = ctx.createLinearGradient(0, 256, 0, 0);
  // v = 0.0 (y = 0.0m, asphalt): peak alpha 0.28
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.28)');
  grad.addColorStop(0.18, 'rgba(255, 255, 255, 0.19)');
  grad.addColorStop(0.45, 'rgba(255, 255, 255, 0.08)');
  grad.addColorStop(0.72, 'rgba(255, 255, 255, 0.02)');
  // v = 0.89 (~y = 1.6m): completely transparent
  grad.addColorStop(0.88, 'rgba(255, 255, 255, 0.0)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 256);

  _sharedBeaconFadeTexture = finalizeOwnedTexture(canvas, null, {
    anisotropy: 2,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
  });
  return _sharedBeaconFadeTexture;
}

/**
 * Shared module-scope pothole rim + deep sunken center texture (used via InstancedMesh).
 */
function getSharedPotholeTexture() {
  if (_sharedPotholeTexture) return _sharedPotholeTexture;
  _sharedPotholeTexture = buildPotholeTexture(null, 91731);
  return _sharedPotholeTexture;
}

/**
 * Shared module-scope scattered dry neem/peepal leaf patch texture.
 */
function getSharedDryLeafScatterTexture() {
  if (_sharedDryLeafScatterTexture) return _sharedDryLeafScatterTexture;
  _sharedDryLeafScatterTexture = buildLeafScatterTexture(null, createRng(44107));
  return _sharedDryLeafScatterTexture;
}

/**
 * Shared module-scope fibrous neem bark texture for natural tree trunks & boughs.
 */
function getSharedBarkTexture() {
  if (_sharedBarkTexture) return _sharedBarkTexture;
  const canvas = makeCanvas(128, 256);
  if (!canvas) {
    _sharedBarkTexture = makeFallbackSolidTex(null, [232, 224, 214, 255]);
    return _sharedBarkTexture;
  }
  const ctx = canvas.getContext('2d');
  const rng = createRng(88213);
  // Bright neutral sunlit grey-tan base so vertex-color tinting never double-darkens to black
  ctx.fillStyle = '#e5ddd2';
  ctx.fillRect(0, 0, 128, 256);

  // Soft vertical weathered bark ridges and furrows
  for (let i = 0; i < 64; i += 1) {
    const x = rng() * 128;
    const w = 1.5 + rng() * 4.5;
    const isDark = rng() > 0.44;
    ctx.strokeStyle = isDark
      ? `rgba(128, 114, 98, ${0.28 + rng() * 0.28})`
      : `rgba(255, 250, 240, ${0.32 + rng() * 0.28})`;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + (rng() - 0.5) * 9, 85, x + (rng() - 0.5) * 9, 170, x + (rng() - 0.5) * 6, 256);
    ctx.lineWidth = w;
    ctx.stroke();
  }
  // Subtle horizontal bark-plate cracks and pale dust/lichen flecks
  for (let i = 0; i < 28; i += 1) {
    const y = rng() * 256;
    const x = rng() * 108;
    ctx.strokeStyle = `rgba(116, 102, 88, ${0.22 + rng() * 0.2})`;
    ctx.lineWidth = 1.2 + rng() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 8 + rng() * 16, y + (rng() - 0.5) * 5);
    ctx.stroke();
  }
  for (let i = 0; i < 80; i += 1) {
    ctx.fillStyle = rng() > 0.45 ? 'rgba(248, 242, 232, 0.26)' : 'rgba(148, 134, 116, 0.2)';
    ctx.fillRect(rng() * 128, rng() * 256, 2 + rng() * 4, 2 + rng() * 6);
  }
  _sharedBarkTexture = finalizeOwnedTexture(canvas, null, {
    repeatX: 1,
    repeatY: 2,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    anisotropy: 2,
  });
  return _sharedBarkTexture;
}

/**
 * Shared module-scope riveted painted-steel texture for start/drop arch frames.
 * Neutral light-grey key allows vertexColors to tint start terracotta-orange and drop emerald-green.
 */
function getSharedArchSteelTexture() {
  if (_sharedArchSteelTexture) return _sharedArchSteelTexture;
  const canvas = makeCanvas(128, 256);
  if (!canvas) {
    _sharedArchSteelTexture = makeFallbackSolidTex(null, [224, 224, 220, 255]);
    return _sharedArchSteelTexture;
  }
  const ctx = canvas.getContext('2d');
  const rng = createRng(63421);
  ctx.fillStyle = '#e4e2dc';
  ctx.fillRect(0, 0, 128, 256);

  // Subtle brushed metal / painted roller grain
  for (let i = 0; i < 160; i += 1) {
    const shade = rng() > 0.5 ? 'rgba(255, 255, 252, 0.16)' : 'rgba(110, 108, 104, 0.12)';
    ctx.fillStyle = shade;
    ctx.fillRect(rng() * 128, rng() * 256, 2 + rng() * 3, 18 + rng() * 46);
  }
  // Welded horizontal plate seams + twin rivet rows
  for (const sy of [64, 128, 192]) {
    ctx.fillStyle = 'rgba(72, 68, 62, 0.34)';
    ctx.fillRect(0, sy - 2, 128, 4);
    ctx.fillStyle = 'rgba(255, 252, 245, 0.28)';
    ctx.fillRect(0, sy + 2, 128, 2);
    for (let rx = 12; rx < 128; rx += 26) {
      ctx.fillStyle = 'rgba(65, 62, 58, 0.45)';
      ctx.beginPath();
      ctx.arc(rx, sy - 8, 2.5, 0, Math.PI * 2);
      ctx.arc(rx, sy + 10, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Vertical corner bevel highlights
  ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
  ctx.fillRect(0, 0, 8, 256);
  ctx.fillStyle = 'rgba(60, 56, 52, 0.22)';
  ctx.fillRect(120, 0, 8, 256);

  _sharedArchSteelTexture = finalizeOwnedTexture(canvas, null, {
    repeatX: 1,
    repeatY: 2,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    anisotropy: 2,
  });
  return _sharedArchSteelTexture;
}

/**
 * Shared module-scope warm terracotta-brick & cobblestone texture for carved tang gali alleys.
 */
function getSharedGaliCobbleTexture() {
  if (_sharedGaliCobbleTexture) return _sharedGaliCobbleTexture;
  const canvas = makeCanvas(256, 256);
  if (!canvas) {
    _sharedGaliCobbleTexture = makeFallbackSolidTex(null, [156, 114, 84, 255]);
    return _sharedGaliCobbleTexture;
  }
  const ctx = canvas.getContext('2d');
  const rng = createRng(73917);

  // Sandy dusty mortar bed
  ctx.fillStyle = '#b0916d';
  ctx.fillRect(0, 0, 256, 256);

  // Running-bond Kanpur red-brick / cobble blocks
  const rowH = 24;
  const colW = 48;
  for (let row = 0; row * rowH < 256 + rowH; row += 1) {
    const y = row * rowH;
    const xOff = (row % 2) * (colW * 0.5);
    for (let x = -colW; x < 256 + colW; x += colW) {
      const pick = rng();
      let r = 158;
      let g = 104;
      let b = 74;
      if (pick > 0.72) {
        r = 172;
        g = 122;
        b = 88;
      } else if (pick < 0.24) {
        r = 132;
        g = 90;
        b = 68;
      }
      const j = (rng() - 0.5) * 18;
      ctx.fillStyle = `rgb(${Math.round(r + j)}, ${Math.round(g + j * 0.85)}, ${Math.round(b + j * 0.75)})`;
      ctx.fillRect(x + xOff + 2, y + 2, colW - 4, rowH - 4);
      // Sunlit brick edge highlight
      ctx.fillStyle = 'rgba(255, 232, 198, 0.16)';
      ctx.fillRect(x + xOff + 2, y + 2, colW - 4, 3);
      // Subtle recessed bottom lip shadow
      ctx.fillStyle = 'rgba(54, 34, 22, 0.2)';
      ctx.fillRect(x + xOff + 2, y + rowH - 5, colW - 4, 3);
    }
  }

  // Twin subtle worn dark-rubber wheel tracks down the center of the narrow alley
  for (const wx of [96, 160]) {
    const wg = ctx.createLinearGradient(wx - 28, 0, wx + 28, 0);
    wg.addColorStop(0, 'rgba(60, 44, 32, 0)');
    wg.addColorStop(0.5, 'rgba(60, 44, 32, 0.22)');
    wg.addColorStop(1, 'rgba(60, 44, 32, 0)');
    ctx.fillStyle = wg;
    ctx.fillRect(wx - 28, 0, 56, 256);
  }

  // Warm ochre Kanpur dust accumulation along left & right curb/wall gutters
  const leftDust = ctx.createLinearGradient(0, 0, 54, 0);
  leftDust.addColorStop(0, 'rgba(198, 158, 106, 0.62)');
  leftDust.addColorStop(1, 'rgba(198, 158, 106, 0)');
  ctx.fillStyle = leftDust;
  ctx.fillRect(0, 0, 54, 256);

  const rightDust = ctx.createLinearGradient(256, 0, 202, 0);
  rightDust.addColorStop(0, 'rgba(198, 158, 106, 0.62)');
  rightDust.addColorStop(1, 'rgba(198, 158, 106, 0)');
  ctx.fillStyle = rightDust;
  ctx.fillRect(202, 0, 54, 256);

  // Fine stone grit flecks
  for (let i = 0; i < 480; i += 1) {
    ctx.fillStyle = rng() > 0.5
      ? `rgba(218, 184, 134, ${0.1 + rng() * 0.14})`
      : `rgba(74, 52, 36, ${0.1 + rng() * 0.14})`;
    ctx.fillRect(rng() * 256, rng() * 256, 2 + rng() * 3, 2 + rng() * 3);
  }

  _sharedGaliCobbleTexture = finalizeOwnedTexture(canvas, null, {
    repeatX: 1,
    repeatY: 1,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    anisotropy: 4,
  });
  return _sharedGaliCobbleTexture;
}

/**
 * Draws one serrated lanceolate neem leaflet with subtle midrib and tip highlight.
 */
function drawNeemLeaflet(ctx, x, y, angle, len, width, palette, rng) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  // Build organic curved serrated leaflet silhouette
  const curve = (rng() - 0.5) * width * 0.9;
  const grad = ctx.createLinearGradient(0, 0, len, 0);
  grad.addColorStop(0, palette.shadow);
  grad.addColorStop(0.45, palette.base);
  grad.addColorStop(1, palette.tip);
  ctx.fillStyle = grad;

  ctx.beginPath();
  ctx.moveTo(0, 0);
  const segs = 5;
  for (let i = 1; i <= segs; i += 1) {
    const t = i / segs;
    const envelope = Math.sin(t * Math.PI);
    const tooth = i < segs ? (i % 2 === 1 ? 1.18 : 0.84) : 1.0;
    const px = t * len;
    const py = -envelope * width * 0.55 * tooth + curve * t * (1 - t);
    ctx.lineTo(px, py);
  }
  ctx.lineTo(len, curve * 0.08);
  for (let i = segs - 1; i >= 1; i -= 1) {
    const t = i / segs;
    const envelope = Math.sin(t * Math.PI);
    const tooth = i % 2 === 1 ? 1.14 : 0.86;
    const px = t * len;
    const py = envelope * width * 0.55 * tooth + curve * t * (1 - t);
    ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();

  // Crisp sunlit central midrib
  ctx.strokeStyle = palette.vein;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = Math.max(0.9, width * 0.1);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(len * 0.5, curve * 0.25, len * 0.92, curve * 0.06);
  ctx.stroke();

  ctx.restore();
}

/**
 * Draws one heart-shaped peepal leaf with its characteristic elongated drip tip.
 */
function drawPeepalLeaf(ctx, x, y, angle, size, palette) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);

  const grad = ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0, palette.shadow);
  grad.addColorStop(0.55, palette.base);
  grad.addColorStop(1, palette.tip);
  ctx.fillStyle = grad;

  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(size * 0.06, -size * 0.58, size * 0.62, -size * 0.52, size * 0.78, -size * 0.08);
  ctx.quadraticCurveTo(size * 0.94, -size * 0.01, size * 1.12, 0); // drip tip
  ctx.quadraticCurveTo(size * 0.94, size * 0.01, size * 0.78, size * 0.08);
  ctx.bezierCurveTo(size * 0.62, size * 0.52, size * 0.06, size * 0.58, 0, 0);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = palette.vein;
  ctx.globalAlpha = 0.42;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(size * 0.95, 0);
  ctx.stroke();

  ctx.restore();
}

/**
 * Generates and caches 3 feathery alpha-cutout neem/peepal leaf branchlet CanvasTextures
 * at module scope (sunlit yellow-green, mid olive, deep shadow green).
 */
function getSharedLeafCardTextures() {
  if (_sharedLeafCardTextures) return _sharedLeafCardTextures;

  _sharedLeafCardTextures = NEEM_LEAF_PALETTES.map((palette, variantIdx) => {
    const canvas = makeCanvas(256, 256);
    if (!canvas) {
      return makeFallbackSolidTex(null, variantIdx === 0 ? [107, 145, 56, 255] : variantIdx === 1 ? [73, 111, 44, 255] : [46, 78, 36, 255]);
    }
    const ctx = canvas.getContext('2d');
    const rng = createRng(51901 + variantIdx * 13337);
    ctx.clearRect(0, 0, 256, 256);

    // Soft rounded botanical umbrella rosette centered inside the card (eliminates spiky radial stems & palm fan silhouette)
    const originX = 128;
    const originY = 128;
    const shadowPalette = {
      ...palette,
      base: palette.shadow,
      tip: palette.base,
      shadow: palette.shadow,
    };

    // Pass 1: plush shaded interior leaf cushion (wide soft oval, angled semi-tangentially)
    const innerCount = 24;
    for (let k = 0; k < innerCount; k += 1) {
      const a = (k / innerCount) * Math.PI * 2 + (rng() - 0.5) * 0.22;
      const r = 10 + Math.pow(rng(), 0.72) * 58;
      const lx = originX + Math.cos(a) * r * 1.04;
      const ly = originY + Math.sin(a) * r * 0.94;
      const tangDir = rng() > 0.5 ? 1 : -1;
      const leafAng = a + tangDir * (0.95 + rng() * 0.55);
      if (rng() < 0.5) {
        drawPeepalLeaf(ctx, lx, ly, leafAng, 36 + rng() * 14, shadowPalette);
      } else {
        drawNeemLeaflet(ctx, lx, ly, leafAng, 40 + rng() * 14, 22 + rng() * 7, shadowPalette, rng);
      }
    }

    // Pass 2: short softly curved interior twigs tucked strictly inside r <= 68px (zero poking spikes)
    const sprayCount = 10;
    for (let sIdx = 0; sIdx < sprayCount; sIdx += 1) {
      const baseAngle = (sIdx / sprayCount) * Math.PI * 2 + (rng() - 0.5) * 0.2;
      const len = 46 + rng() * 18;
      const curve = (rng() - 0.5) * 20;
      const tipX = originX + Math.cos(baseAngle) * len * 1.02;
      const tipY = originY + Math.sin(baseAngle) * len * 0.94;
      const ctrlX = (originX + tipX) * 0.5 - Math.sin(baseAngle) * curve;
      const ctrlY = (originY + tipY) * 0.5 + Math.cos(baseAngle) * curve;

      // Subtle interior woody twig hidden deep inside foliage
      ctx.strokeStyle = palette.twig;
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(originX, originY);
      ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
      ctx.stroke();

      // Plump overlapping mid-tone leaf pairs along each short twig
      const pairs = 3;
      for (let p = 1; p <= pairs; p += 1) {
        const t = 0.28 + (p / (pairs + 0.5)) * 0.68;
        const omt = 1 - t;
        const sx = omt * omt * originX + 2 * omt * t * ctrlX + t * t * tipX;
        const sy = omt * omt * originY + 2 * omt * t * ctrlY + t * t * tipY;
        const dx = 2 * omt * (ctrlX - originX) + 2 * t * (tipX - ctrlX);
        const dy = 2 * omt * (ctrlY - originY) + 2 * t * (tipY - ctrlY);
        const stemAng = Math.atan2(dy, dx);

        const leafLen = 29 + rng() * 14;
        const leafW = 18 + rng() * 8;

        for (const side of [-1, 1]) {
          if (rng() < palette.peepalRatio + 0.14) {
            drawPeepalLeaf(
              ctx,
              sx,
              sy,
              stemAng + side * (0.85 + rng() * 0.42),
              leafLen * 0.9,
              palette,
            );
          } else {
            drawNeemLeaflet(
              ctx,
              sx,
              sy,
              stemAng + side * (0.78 + rng() * 0.44),
              leafLen,
              leafW,
              palette,
              rng,
            );
          }
        }
      }
    }

    // Pass 3: scalloped tangential outer perimeter leaf ring (soft rounded crown silhouette, zero protruding tips)
    const rimCount = 16;
    for (let rIdx = 0; rIdx < rimCount; rIdx += 1) {
      const a = (rIdx / rimCount) * Math.PI * 2 + (rng() - 0.5) * 0.18;
      const dist = 56 + rng() * 14;
      const rx = originX + Math.cos(a) * dist * 1.04;
      const ry = originY + Math.sin(a) * dist * 0.94;
      // Tangent orientation hugs the circular silhouette smoothly instead of spiking outward
      const tangSign = rIdx % 2 === 0 ? 1 : -1;
      const tangAng = a + tangSign * (Math.PI * 0.46 + (rng() - 0.5) * 0.34);
      const sz = 28 + rng() * 12;
      if (rng() < 0.45) {
        drawPeepalLeaf(ctx, rx, ry, tangAng, sz * 0.95, rng() > 0.35 ? palette : shadowPalette);
      } else {
        drawNeemLeaflet(ctx, rx, ry, tangAng, sz * 1.08, 17 + rng() * 6, rng() > 0.35 ? palette : shadowPalette, rng);
      }
    }

    // Pass 4: sunlit dappled crown center highlight leaves (keeps airy natural shadow flecks)
    for (let k = 0; k < 12; k += 1) {
      const a = (k / 12) * Math.PI * 2 + rng() * 0.35;
      const r = 8 + rng() * 44;
      drawNeemLeaflet(
        ctx,
        originX + Math.cos(a) * r,
        originY + Math.sin(a) * r * 0.92,
        a + (rng() - 0.5) * 1.2,
        25 + rng() * 14,
        15 + rng() * 6,
        palette,
        rng,
      );
    }

    const tex = finalizeOwnedTexture(canvas, null, {
      anisotropy: 4,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
    });
    return tex;
  });

  return _sharedLeafCardTextures;
}

/**
 * Procedural checkered finish strip texture for drop_gate.
 */
function buildCheckeredTexture(res) {
  const canvas = makeCanvas(512, 64);
  if (!canvas) return makeFallbackSolidTex(res, [245, 245, 240, 255]);
  const ctx = canvas.getContext('2d');
  const sq = 32;
  for (let y = 0; y < 64; y += sq) {
    for (let x = 0; x < 512; x += sq) {
      const white = ((x / sq) + (y / sq)) % 2 === 0;
      ctx.fillStyle = white ? 'rgba(248, 244, 232, 0.92)' : 'rgba(28, 32, 34, 0.9)';
      ctx.fillRect(x, y, sq, sq);
    }
  }
  return finalizeOwnedTexture(canvas, res, {
    repeatX: 2,
    repeatY: 1,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    anisotropy: 4,
  });
}

/**
 * Procedural yellow asphalt entry chevron arrow pointing toward a shortcut side.
 */
function buildChevronTexture(res, side) {
  const canvas = makeCanvas(128, 128);
  if (!canvas) return makeFallbackSolidTex(res, [250, 204, 21, 240]);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);

  ctx.save();
  if (side < 0) {
    ctx.translate(128, 0);
    ctx.scale(-1, 1);
  }
  // Bold chevron arrow pointing right (+X)
  ctx.fillStyle = 'rgba(252, 204, 24, 0.92)';
  ctx.strokeStyle = 'rgba(30, 22, 10, 0.55)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(20, 16);
  ctx.lineTo(66, 16);
  ctx.lineTo(108, 64);
  ctx.lineTo(66, 112);
  ctx.lineTo(20, 112);
  ctx.lineTo(62, 64);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  return finalizeOwnedTexture(canvas, res, { anisotropy: 4 });
}

/**
 * Procedural fallback Hindi shortcut signboard if assets.createShopBoardTexture is absent.
 */
function buildFallbackSignTexture(res, titleHi, subtitleEn) {
  const canvas = makeCanvas(512, 192);
  if (!canvas) return makeFallbackSolidTex(res, [15, 118, 110, 255]);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0f766e';
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = '#fde047';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 172);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 56px "Noto Sans Devanagari", sans-serif';
  ctx.fillStyle = '#fde047';
  ctx.fillText(titleHi, 256, 82);
  ctx.font = '600 26px "Noto Sans Devanagari", sans-serif';
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(subtitleEn, 256, 140);
  return finalizeOwnedTexture(canvas, res, { anisotropy: 4 });
}

/**
 * Creates a smooth curved half-cylinder speed-breaker hump geometry
 * with exact flush ends at y = 0 and clean UV mapping across the arc.
 */
function createSpeedBreakerGeometry(width, depth, height, segs = 12) {
  const geo = new THREE.PlaneGeometry(width, depth, 1, segs);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const z = pos.getZ(i);
    const t = THREE.MathUtils.clamp((z / depth) + 0.5, 0, 1); // 0..1 across hump depth
    // Smooth cosine arch flush at y = 0 on both ends
    const y = Math.sin(t * Math.PI) * height;
    pos.setY(i, y);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a gently arched/cupped leaf-card geometry so foliage clusters
 * read soft and volumetric from every camera angle instead of flat planes.
 */
function createCurvedLeafCardGeometry() {
  const geo = new THREE.PlaneGeometry(1.0, 1.0, 2, 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    // Gentle dome bow toward viewer + natural rounded cup
    const bow = (0.20 - (x * x * 0.50 + y * y * 0.44));
    pos.setZ(i, bow);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Returns a list of solid [zMin, zMax] spans inside [-length, 0] after carving out
 * open gaps (e.g. tang gali shortcut mouth or chauraha side street cut).
 */
function subtractGaps(length, gaps) {
  let spans = [[-length, 0]];
  for (const [gMin, gMax] of gaps) {
    const next = [];
    for (const [sMin, sMax] of spans) {
      if (gMax <= sMin || gMin >= sMax) {
        next.push([sMin, sMax]);
      } else {
        if (gMin > sMin + 0.25) next.push([sMin, gMin]);
        if (gMax < sMax - 0.25) next.push([gMax, sMax]);
      }
    }
    spans = next;
  }
  return spans;
}

/**
 * Adds main asphalt surface, curb contact AO, dusty ochre shoulders,
 * aligned center/edge lane markings, crosswalks, and storm-drain grates.
 */
function addRoadSurface(group, chunk, assets, res, rng, opts) {
  const { length, isBridge, isChauraha, isDepot, isDrop, castShadows, tier } = opts;

  const roadVariant = isBridge ? 'bridge' : 'main';
  const sharedRoadTex = assets?.createRoadTexture?.(roadVariant) ?? null;

  const segX = tier === 'high' ? 24 : tier === 'medium' ? 16 : 1;
  const segZ = tier === 'high' ? 48 : tier === 'medium' ? 32 : 1;
  const roadGeo = res.trackGeo(new THREE.PlaneGeometry(ROAD_WIDTH, length, segX, segZ));
  roadGeo.rotateX(-Math.PI / 2);

  // Preserve shared texture object directly; adapt tiling via mesh UVs when length != 60m
  const repeatY = Math.max(1, length / TILE_SIZE_M);
  const uvScaleY = sharedRoadTex ? repeatY / (sharedRoadTex.repeat?.y || 1) : 1;
  if (Math.abs(uvScaleY - 1) > 0.01) {
    applyUVRepeat(roadGeo, 1, uvScaleY);
  }

  const realAsphalt = !isBridge ? assets?.getRealPBRSet?.('asphalt') ?? null : null;
  const roadDetail = tier !== 'low' ? (realAsphalt ?? assets?.createSurfaceDetailMaps?.('asphalt') ?? null) : null;
  const roadMap = realAsphalt?.map ?? sharedRoadTex;
  const roadDispMap = tier !== 'low' && !isBridge ? getSharedRoadDisplacementMap() : null;
  const roadMat = res.trackMat(new THREE.MeshStandardMaterial({
    ...(roadMap ? { map: roadMap } : {}),
    ...(roadDispMap
      ? {
          displacementMap: roadDispMap,
          displacementScale: 0.028,
          displacementBias: -0.018,
        }
      : {}),
    ...(roadDetail
      ? {
          roughnessMap: roadDetail.roughnessMap,
          ...(roadDetail.normalMap
            ? {
                normalMap: roadDetail.normalMap,
                normalScale: new THREE.Vector2(
                  realAsphalt ? 1.15 : isBridge ? 0.66 : 0.82,
                  realAsphalt ? 1.15 : isBridge ? 0.66 : 0.82,
                ),
              }
            : {
                bumpMap: roadDetail.bumpMap,
                bumpScale: isBridge ? 0.024 : 0.030,
              }),
        }
      : {}),
    color: roadMap ? (realAsphalt ? 0xd8d3cc : 0xffffff) : (isBridge ? 0x837c72 : 0x4a4845),
    roughness: roadDetail ? 1.0 : (isBridge ? 0.86 : 0.92),
    metalness: isBridge ? 0.06 : 0.04,
  }));

  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.name = isBridge ? 'bridge_asphalt' : 'main_asphalt';
  roadMesh.position.set(0, 0, -length * 0.5);
  roadMesh.receiveShadow = true;
  roadMesh.castShadow = false;
  group.add(roadMesh);

  // Subtle dusty shoulder & curb-base AO strips along both sides merged into 1 draw (y = 0.008)
  const shoulderTex = buildShoulderDustTexture(res, rng);
  const shoulderWidth = isBridge ? 0.9 : 1.55;
  const shoulderRepeatY = Math.max(2, Math.round(length / 10));
  const leftShGeo = new THREE.PlaneGeometry(shoulderWidth, length);
  leftShGeo.rotateX(-Math.PI / 2);
  applyUVRepeat(leftShGeo, 1, shoulderRepeatY);
  const rightShGeo = new THREE.PlaneGeometry(shoulderWidth, length);
  rightShGeo.rotateX(-Math.PI / 2);
  applyUVRepeat(rightShGeo, -1, shoulderRepeatY);
  const shMatrixL = new THREE.Matrix4().makeTranslation(-ROAD_HALF_WIDTH + shoulderWidth * 0.5, 0.008, -length * 0.5);
  const shMatrixR = new THREE.Matrix4().makeTranslation(ROAD_HALF_WIDTH - shoulderWidth * 0.5, 0.008, -length * 0.5);
  const shoulderGeo = mergeGeometries([
    { geo: leftShGeo, matrix: shMatrixL },
    { geo: rightShGeo, matrix: shMatrixR },
  ], res);
  const shoulderMat = res.trackMat(new THREE.MeshStandardMaterial({
    map: shoulderTex,
    transparent: true,
    opacity: isBridge ? 0.42 : 0.72,
    roughness: 0.98,
    metalness: 0.0,
    depthWrite: false,
  }));
  const shoulders = new THREE.Mesh(shoulderGeo, shoulderMat);
  shoulders.name = 'road_shoulders';
  shoulders.receiveShadow = true;
  shoulders.castShadow = false;
  group.add(shoulders);

  // Batch center dashes + edge lines + optional chauraha zebra stripes into 1 InstancedMesh
  const cycle = TILE_SIZE_M / 4; // 3.75m
  const dashLen = 2.15;
  const dashCount = Math.floor(length / cycle);
  const maxMarks = dashCount + 2 + (isChauraha ? 12 : 0);
  const markGeo = res.trackGeo(new THREE.PlaneGeometry(1, 1));
  markGeo.rotateX(-Math.PI / 2);
  const markMat = res.trackMat(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.89,
    metalness: 0.0,
    transparent: true,
    opacity: 0.78,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  }));
  const markInst = new THREE.InstancedMesh(markGeo, markMat, Math.max(1, maxMarks));
  markInst.name = 'center_dashes';
  markInst.receiveShadow = true;
  markInst.castShadow = false;

  const dummy = new THREE.Object3D();
  const cDash = new THREE.Color(0xf4ecd6);
  const cEdge = new THREE.Color(isBridge ? 0xf2c94c : 0xe9be56);
  const cZebra = new THREE.Color(0xf1ead8);
  let placed = 0;

  const bayZ = isDrop ? -Math.max(12, length - 14) : isDepot ? -Math.min(12, length * 0.25) : null;
  for (let i = 0; i < dashCount; i += 1) {
    const zCenter = -(i * cycle + cycle * 0.52);
    if (zCenter < -length + dashLen * 0.5) continue;
    if (isChauraha && Math.abs(zCenter + length * 0.5) < 4.5) continue;
    if (bayZ !== null && Math.abs(zCenter - bayZ) < 2.65) continue;
    if (isDrop && bayZ !== null && Math.abs(zCenter - (bayZ + 4.85)) < 1.8) continue;
    dummy.position.set(0, 0.014, zCenter);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(0.24, 1, dashLen);
    dummy.updateMatrix();
    markInst.setMatrixAt(placed, dummy.matrix);
    markInst.setColorAt(placed, cDash);
    placed += 1;
  }

  for (const s of [-1, 1]) {
    dummy.position.set(s * (ROAD_HALF_WIDTH - 0.72), 0.014, -length * 0.5);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(0.16, 1, length);
    dummy.updateMatrix();
    markInst.setMatrixAt(placed, dummy.matrix);
    markInst.setColorAt(placed, cEdge);
    placed += 1;
  }

  if (isChauraha) {
    const nStripes = 12;
    for (let i = 0; i < nStripes; i += 1) {
      const x = -ROAD_HALF_WIDTH + 1.4 + i * ((ROAD_WIDTH - 2.8) / (nStripes - 1));
      dummy.position.set(x, 0.015, -length * 0.5);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.55, 1, 3.6);
      dummy.updateMatrix();
      markInst.setMatrixAt(placed, dummy.matrix);
      markInst.setColorAt(placed, cZebra);
      placed += 1;
    }
  }

  markInst.count = placed;
  markInst.instanceMatrix.needsUpdate = true;
  if (markInst.instanceColor) markInst.instanceColor.needsUpdate = true;
  group.add(markInst);

  // Subtle roadside iron gutter grates hugging left/right curb edges (1 InstancedMesh, castShadow = false)
  if (!isBridge && tier !== 'low') {
    const drainTex = buildDrainGrateTexture(res);
    const grateW = 1.6;
    const grateD = 0.68;
    const drainGeo = res.trackGeo(new THREE.PlaneGeometry(grateW, grateD));
    drainGeo.rotateX(-Math.PI / 2);
    const drainMat = res.trackMat(new THREE.MeshStandardMaterial({
      map: drainTex,
      transparent: true,
      opacity: 0.78,
      roughness: 0.74,
      metalness: 0.32,
      depthWrite: false,
    }));
    const drainPositions = isChauraha ? [-length * 0.22] : [-length * 0.16, -length * 0.72];
    const drainInst = new THREE.InstancedMesh(drainGeo, drainMat, drainPositions.length * 2);
    drainInst.name = 'storm_drain_grate';
    drainInst.receiveShadow = true;
    drainInst.castShadow = false;
    let dIdx = 0;
    for (const dz of drainPositions) {
      for (const s of [-1, 1]) {
        dummy.position.set(s * (ROAD_HALF_WIDTH - grateW * 0.5 - 0.08), 0.022, dz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        drainInst.setMatrixAt(dIdx++, dummy.matrix);
      }
    }
    drainInst.count = dIdx;
    drainInst.instanceMatrix.needsUpdate = true;
    group.add(drainInst);
  } else if (!isBridge) {
    // Low tier: single subtle curb-hugging gully grate pair batched into 1 InstancedMesh
    const grateW = 1.6;
    const gullyGeo = res.trackGeo(new THREE.PlaneGeometry(grateW, 0.68));
    gullyGeo.rotateX(-Math.PI / 2);
    const gullyMat = res.trackMat(new THREE.MeshStandardMaterial({
      color: 0x524c44,
      transparent: true,
      opacity: 0.72,
      roughness: 0.78,
      metalness: 0.28,
      depthWrite: false,
    }));
    const gullyInst = new THREE.InstancedMesh(gullyGeo, gullyMat, 2);
    gullyInst.name = 'storm_drain_grate';
    gullyInst.receiveShadow = true;
    gullyInst.castShadow = false;
    [-1, 1].forEach((s, idx) => {
      dummy.position.set(s * (ROAD_HALF_WIDTH - grateW * 0.5 - 0.08), 0.022, -length * 0.25);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      gullyInst.setMatrixAt(idx, dummy.matrix);
    });
    gullyInst.instanceMatrix.needsUpdate = true;
    group.add(gullyInst);
  }

  // Scattered dry leaf decals across BOTH road gutters (y=0.022) and footpaths (y=0.229) in 1 InstancedMesh
  if (!isBridge) {
    const leftGaps = opts.leftGaps ?? [];
    const rightGaps = opts.rightGaps ?? [];
    const leafTex = getSharedDryLeafScatterTexture();
    const leafMat = res.trackMat(new THREE.MeshStandardMaterial({
      map: leafTex,
      transparent: true,
      opacity: 0.82,
      roughness: 0.96,
      metalness: 0.0,
      depthWrite: false,
    }));
    const gutterCount = tier === 'high' ? 10 : tier === 'medium' ? 6 : 3;
    const fpCount = tier === 'high' ? 12 : tier === 'medium' ? 6 : 0;
    const leafGeo = res.trackGeo(new THREE.PlaneGeometry(1.75, 1.75));
    leafGeo.rotateX(-Math.PI / 2);
    const leafInst = new THREE.InstancedMesh(leafGeo, leafMat, gutterCount + fpCount);
    leafInst.name = 'dry_leaf_scatter';
    leafInst.receiveShadow = true;
    leafInst.castShadow = false;

    let lIdx = 0;
    for (let i = 0; i < gutterCount; i += 1) {
      const s = i % 2 === 0 ? -1 : 1;
      const sc = 0.75 + rng() * 0.65;
      dummy.position.set(
        s * (ROAD_HALF_WIDTH - 0.85 - rng() * 0.9),
        0.022,
        -(2 + rng() * (length - 4)),
      );
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.set(sc, 1, sc);
      dummy.updateMatrix();
      leafInst.setMatrixAt(lIdx++, dummy.matrix);
    }
    for (let i = 0; i < fpCount; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = -(3 + rng() * (length - 6));
      const gaps = side < 0 ? leftGaps : rightGaps;
      if (gaps.some(([a, b]) => z > a - 0.8 && z < b + 0.8)) continue;
      dummy.position.set(
        side * (ROAD_HALF_WIDTH + CURB_WIDTH + 0.8 + rng() * (FOOTPATH_WIDTH - 1.5)),
        CURB_HEIGHT + 0.009,
        z,
      );
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.set(0.86, 1, 0.86);
      dummy.updateMatrix();
      leafInst.setMatrixAt(lIdx++, dummy.matrix);
    }
    leafInst.count = lIdx;
    leafInst.instanceMatrix.needsUpdate = true;
    group.add(leafInst);
  }
}

/**
 * Adds yellow-and-black painted concrete curbs (1 InstancedMesh via instanceColor),
 * dusty paver footpaths (1 merged mesh with square world UVs), and ground aprons (1 merged mesh),
 * carving clean openings for any tang gali shortcut or chauraha cross street.
 */
function addCurbsAndFootpaths(group, res, rng, opts) {
  const { length, leftGaps, rightGaps, tier = 'medium' } = opts;

  const curbMat = res.trackMat(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.84,
    metalness: 0.04,
  }));
  const curbGeo = res.trackGeo(new THREE.BoxGeometry(CURB_WIDTH, CURB_HEIGHT, CURB_BLOCK_LEN - 0.02));
  const curbMatrices = [];
  const curbIsYellow = [];
  const dummy = new THREE.Object3D();

  const buildSideCurb = (side, gaps) => {
    const spans = subtractGaps(length, gaps);
    const xPos = side * (ROAD_HALF_WIDTH + CURB_WIDTH * 0.5);
    for (const [zMin, zMax] of spans) {
      const spanLen = zMax - zMin;
      const count = Math.max(1, Math.round(spanLen / CURB_BLOCK_LEN));
      const actualLen = spanLen / count;
      for (let i = 0; i < count; i += 1) {
        const zCenter = zMin + (i + 0.5) * actualLen;
        dummy.position.set(xPos, CURB_HEIGHT * 0.5, zCenter);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, actualLen / CURB_BLOCK_LEN);
        dummy.updateMatrix();
        curbMatrices.push(dummy.matrix.clone());
        curbIsYellow.push(i % 2 === 0);
      }
    }
  };

  buildSideCurb(-1, leftGaps);
  buildSideCurb(1, rightGaps);

  if (curbMatrices.length > 0) {
    const curbInst = new THREE.InstancedMesh(curbGeo, curbMat, curbMatrices.length);
    curbInst.name = 'curb_yellow_black';
    curbInst.receiveShadow = true;
    curbInst.castShadow = false;
    const cYellow = new THREE.Color(0xf0b429);
    const cBlack = new THREE.Color(0x242322);
    for (let i = 0; i < curbMatrices.length; i += 1) {
      curbInst.setMatrixAt(i, curbMatrices[i]);
      curbInst.setColorAt(i, curbIsYellow[i] ? cYellow : cBlack);
    }
    curbInst.instanceMatrix.needsUpdate = true;
    if (curbInst.instanceColor) curbInst.instanceColor.needsUpdate = true;
    group.add(curbInst);
  }

  // GPU-instanced curb-edge grass/weed tufts (1 single draw call, skipped on low tier & shortcut gaps)
  if (tier !== 'low') {
    const tuftCount = tier === 'high' ? 36 : 20;
    const tuftTex = getSharedGrassTuftTexture();
    const p1 = new THREE.PlaneGeometry(0.46, 0.34);
    p1.translate(0, 0.16, 0);
    const p2 = p1.clone();
    p2.rotateY(Math.PI * 0.5);
    const tuftGeo = mergeGeometries([{ geo: p1 }, { geo: p2 }], res);
    if (tuftGeo) {
      const tuftMat = res.trackMat(new THREE.MeshStandardMaterial({
        map: tuftTex,
        alphaTest: 0.4,
        side: THREE.DoubleSide,
        roughness: 0.86,
        metalness: 0.0,
      }));
      const tuftMatrices = [];
      const tuftColors = [];
      const tmpDummy = new THREE.Object3D();
      const palette = [0xb9c47e, 0xa8b56b, 0xc9be79, 0x8ea15c];
      for (let i = 0; i < tuftCount * 2 && tuftMatrices.length < tuftCount; i += 1) {
        const s = i % 2 === 0 ? -1 : 1;
        const z = -(2 + rng() * (length - 4));
        const gaps = s === -1 ? leftGaps : rightGaps;
        if (gaps.some(([a, b]) => z >= a - 0.8 && z <= b + 0.8)) continue;
        const x = s * (ROAD_HALF_WIDTH + CURB_WIDTH + (rng() < 0.55 ? 0.08 : FOOTPATH_WIDTH - 0.12));
        const sc = 0.65 + rng() * 0.85;
        tmpDummy.position.set(x, CURB_HEIGHT - 0.01, z);
        tmpDummy.rotation.set(0, rng() * Math.PI * 2, (rng() - 0.5) * 0.14);
        tmpDummy.scale.set(sc, sc * (0.75 + rng() * 0.6), sc);
        tmpDummy.updateMatrix();
        tuftMatrices.push(tmpDummy.matrix.clone());
        tuftColors.push(new THREE.Color(palette[Math.floor(rng() * palette.length)]));
      }
      if (tuftMatrices.length > 0) {
        const tuftInst = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftMatrices.length);
        tuftInst.name = 'curb_grass_tufts';
        tuftInst.castShadow = false;
        tuftInst.receiveShadow = true;
        for (let i = 0; i < tuftMatrices.length; i += 1) {
          tuftInst.setMatrixAt(i, tuftMatrices[i]);
          tuftInst.setColorAt(i, tuftColors[i]);
        }
        tuftInst.instanceMatrix.needsUpdate = true;
        if (tuftInst.instanceColor) tuftInst.instanceColor.needsUpdate = true;
        group.add(tuftInst);
      }
    }
  }

  // Dusty paver footpaths on both sides merged into 1 draw with real Polyhaven CC0 brick pavers when loaded
  const realBrick = opts?.assets?.getRealPBRSet?.('brick') ?? null;
  const paverTex = realBrick?.map ?? buildFootpathPaverTexture(res, rng);
  const paverMat = res.trackMat(new THREE.MeshStandardMaterial({
    map: paverTex,
    ...(realBrick && tier !== 'low'
      ? {
          normalMap: realBrick.normalMap,
          normalScale: new THREE.Vector2(0.95, 0.95),
          roughnessMap: realBrick.roughnessMap,
          roughness: 1.0,
        }
      : { roughness: 0.94 }),
    metalness: 0.02,
  }));
  const fpParts = [];
  const apronParts = [];

  const collectSideFootpath = (side, gaps) => {
    const spans = subtractGaps(length, gaps);
    const xCenter = side * (ROAD_HALF_WIDTH + CURB_WIDTH + FOOTPATH_WIDTH * 0.5);
    for (const [zMin, zMax] of spans) {
      const spanLen = zMax - zMin;
      const geo = new THREE.BoxGeometry(FOOTPATH_WIDTH, CURB_HEIGHT, spanLen);
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i += 1) {
        uv.setXY(i, uv.getX(i) * (FOOTPATH_WIDTH / 2.6), uv.getY(i) * (spanLen / 2.6));
      }
      uv.needsUpdate = true;
      fpParts.push({
        geo,
        matrix: new THREE.Matrix4().makeTranslation(xCenter, CURB_HEIGHT * 0.5, (zMin + zMax) * 0.5),
      });
    }

    // Subtle ground apron extending beneath buildings so camera angles never see void gaps
    const apronWidth = 14;
    const apronGeo = new THREE.PlaneGeometry(apronWidth, length);
    apronGeo.rotateX(-Math.PI / 2);
    apronParts.push({
      geo: apronGeo,
      color: 0xa48c6e,
      matrix: new THREE.Matrix4().makeTranslation(
        side * (ROAD_HALF_WIDTH + CURB_WIDTH + FOOTPATH_WIDTH + apronWidth * 0.5),
        0.01,
        -length * 0.5,
      ),
    });
  };

  collectSideFootpath(-1, leftGaps);
  collectSideFootpath(1, rightGaps);

  if (fpParts.length > 0) {
    const mergedFpGeo = mergeGeometries(fpParts, res);
    if (mergedFpGeo) {
      const fpMesh = new THREE.Mesh(mergedFpGeo, paverMat);
      fpMesh.name = 'footpath_pavers';
      fpMesh.receiveShadow = true;
      fpMesh.castShadow = false;
      group.add(fpMesh);
    }
  }

  // Subtle cross-street apron slabs on chauraha_busy openings (merged with outer aprons)
  if (opts.isChauraha) {
    const addCrossAprons = (side, gaps) => {
      for (const [gMin, gMax] of gaps) {
        const gapW = gMax - gMin;
        const geo = new THREE.PlaneGeometry(CURB_WIDTH + FOOTPATH_WIDTH + 6.0, gapW);
        geo.rotateX(-Math.PI / 2);
        apronParts.push({
          geo,
          color: 0x524c45,
          matrix: new THREE.Matrix4().makeTranslation(
            side * (ROAD_HALF_WIDTH + (CURB_WIDTH + FOOTPATH_WIDTH + 6.0) * 0.5),
            0.005,
            (gMin + gMax) * 0.5,
          ),
        });
      }
    };
    addCrossAprons(-1, leftGaps);
    addCrossAprons(1, rightGaps);
  }

  if (apronParts.length > 0) {
    const apronGeo = mergeGeometries(apronParts, res, { withColors: true });
    if (apronGeo) {
      const apronMat = res.trackMat(new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.96,
        metalness: 0.01,
      }));
      const aprons = new THREE.Mesh(apronGeo, apronMat);
      aprons.name = 'ground_aprons';
      aprons.receiveShadow = true;
      aprons.castShadow = false;
      group.add(aprons);
    }
  }
}

/**
 * Adds a tang gali brick/cobble shortcut branch, corner bollards, glowing amber edge markers,
 * yellow entry chevron decals on main asphalt, and a crisp Hindi entry arrow signboard.
 * Batched into 5 draw calls total.
 */
function addTangGaliShortcut(group, shortcut, chunk, assets, res, opts) {
  const { length, tier = 'medium' } = opts;
  const scSpan = resolveShortcutSpan(shortcut, chunk, length);
  const { side, width, zMin, zMax } = scSpan;
  const corridorLen = Math.max(4.0, zMax - zMin);
  const midZ = (zMin + zMax) * 0.5;

  const galiTex = getSharedGaliCobbleTexture();
  const alleyGroup = new THREE.Group();
  alleyGroup.name = `tang_gali_${side < 0 ? 'left' : 'right'}`;

  // 1) Continuous recessed brick/cobblestone narrow-alley paving strip covering the real shortcut lane
  //    from main asphalt edge (x = side * ROAD_HALF_WIDTH) cleanly under the recessed building facades.
  const alleyStripW = CURB_WIDTH + width + 0.95; // ~4.43m (covers ±7.5m..±11.93m)
  const alleyCenterX = side * (ROAD_HALF_WIDTH + alleyStripW * 0.5);
  const mainStripGeo = new THREE.PlaneGeometry(alleyStripW, corridorLen);
  mainStripGeo.rotateX(-Math.PI / 2);
  applyUVRepeat(mainStripGeo, alleyStripW / 3.0, corridorLen / 3.2);

  // Subtle entry & exit flare aprons tying the brick lane smoothly into the main asphalt shoulder
  const flareLen = 2.6;
  const flareW = 1.15;
  const entryFlareGeo = new THREE.PlaneGeometry(flareW, flareLen);
  entryFlareGeo.rotateX(-Math.PI / 2);
  applyUVRepeat(entryFlareGeo, 0.42, 0.85);
  const exitFlareGeo = new THREE.PlaneGeometry(flareW, flareLen);
  exitFlareGeo.rotateX(-Math.PI / 2);
  applyUVRepeat(exitFlareGeo, 0.42, 0.85);

  const galiFloorGeo = mergeGeometries([
    {
      geo: mainStripGeo,
      matrix: new THREE.Matrix4().makeTranslation(alleyCenterX, 0.02, midZ),
    },
    {
      geo: entryFlareGeo,
      matrix: new THREE.Matrix4().makeTranslation(side * (ROAD_HALF_WIDTH - flareW * 0.4), 0.017, Math.min(-1.0, zMax - flareLen * 0.48)),
    },
    {
      geo: exitFlareGeo,
      matrix: new THREE.Matrix4().makeTranslation(side * (ROAD_HALF_WIDTH - flareW * 0.4), 0.017, Math.max(-length + 1.0, zMin + flareLen * 0.48)),
    },
  ], res);
  const realBrickGali = assets?.getRealPBRSet?.('brick') ?? null;
  const galiMat = res.trackMat(new THREE.MeshStandardMaterial({
    map: realBrickGali?.map ?? galiTex,
    ...(realBrickGali && tier !== 'low'
      ? {
          normalMap: realBrickGali.normalMap,
          normalScale: new THREE.Vector2(1.05, 1.05),
          roughnessMap: realBrickGali.roughnessMap,
          roughness: 1.0,
        }
      : { roughness: 0.94 }),
    color: 0xffffff,
    metalness: 0.02,
  }));
  const galiFloor = new THREE.Mesh(galiFloorGeo, galiMat);
  galiFloor.name = 'tang_gali_brick_floor';
  galiFloor.receiveShadow = true;
  galiFloor.castShadow = false;
  alleyGroup.add(galiFloor);

  // 2) Curb-ramp cuts at entry (zMax) & exit (zMin), outer brick curb lip, corner bollards (strictly off-lane),
  //    sign pole & backing merged into 1 vertex-colored draw
  const hwParts = [];
  const rampLen = 1.65;
  const rampWidth = CURB_WIDTH + FOOTPATH_WIDTH;
  const rampCenterX = side * (ROAD_HALF_WIDTH + rampWidth * 0.5);
  const slopeAngle = Math.atan2(CURB_HEIGHT - 0.02, rampLen);
  const slopeHyp = Math.hypot(rampLen, CURB_HEIGHT - 0.02);

  // Entry ramp slopes smoothly down from sidewalk top (z = zMax) into brick alley (z = zMax - rampLen)
  if (zMax < -1.8) {
    const rMatEntry = new THREE.Matrix4().compose(
      new THREE.Vector3(rampCenterX, (CURB_HEIGHT + 0.02) * 0.5, zMax - rampLen * 0.5),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(-slopeAngle, 0, 0)),
      new THREE.Vector3(1, 1, 1),
    );
    hwParts.push({
      geo: new THREE.BoxGeometry(rampWidth, 0.06, slopeHyp),
      color: 0xb59c80,
      matrix: rMatEntry,
    });
  }
  // Exit ramp rises smoothly from brick alley (z = zMin + rampLen) back up to sidewalk top (z = zMin)
  if (zMin > -length + 1.8) {
    const rMatExit = new THREE.Matrix4().compose(
      new THREE.Vector3(rampCenterX, (CURB_HEIGHT + 0.02) * 0.5, zMin + rampLen * 0.5),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(slopeAngle, 0, 0)),
      new THREE.Vector3(1, 1, 1),
    );
    hwParts.push({
      geo: new THREE.BoxGeometry(rampWidth, 0.06, slopeHyp),
      color: 0xb59c80,
      matrix: rMatExit,
    });
  }

  // Low outer brick/stone gutter edging along the building side of the carved corridor
  hwParts.push({
    geo: new THREE.BoxGeometry(0.24, 0.14, corridorLen),
    color: 0x9c6d4d,
    matrix: new THREE.Matrix4().makeTranslation(
      side * (ROAD_HALF_WIDTH + CURB_WIDTH + width + 0.48),
      0.09,
      midZ,
    ),
  });

  // Low stone edge marker curb strip tucked along main road shoulder ONLY outside the entry/exit ramps
  if (corridorLen > 18) {
    const dividerLen = Math.max(4.0, corridorLen - 15.0);
    hwParts.push({
      geo: new THREE.BoxGeometry(0.18, 0.06, dividerLen),
      color: 0x6b6258,
      matrix: new THREE.Matrix4().makeTranslation(
        side * (ROAD_HALF_WIDTH + 0.08),
        0.04,
        midZ,
      ),
    });
  }

  // Short yellow-black curb bollards strictly along the road/alley lip (x = ±7.55m, z in [zMin+6, zMax-6])
  // separating the tang gali visually without encroaching on the >=3.0m brick lane (+0 extra draw calls).
  if (corridorLen > 16) {
    const bMin = zMin + 6.5;
    const bMax = zMax - 6.5;
    if (bMax > bMin + 1.0) {
      const bCount = corridorLen >= 34 ? 4 : 3;
      const sepX = side * (ROAD_HALF_WIDTH + 0.05);
      for (let i = 0; i < bCount; i += 1) {
        const bz = bMin + ((bMax - bMin) * i) / (bCount - 1);
        hwParts.push({
          geo: new THREE.CylinderGeometry(0.088, 0.105, 0.50, 10),
          color: 0xfacc15,
          matrix: new THREE.Matrix4().makeTranslation(sepX, 0.25, bz),
        });
        hwParts.push({
          geo: new THREE.CylinderGeometry(0.095, 0.097, 0.12, 10),
          color: 0x1e1e1e,
          matrix: new THREE.Matrix4().makeTranslation(sepX, 0.34, bz),
        });
      }
    }
  }

  // Yellow/black corner bollards strictly on the curb lip outside the entry & exit mouths (never blocking bike path)
  const bollardZs = [Math.min(-0.8, zMax + 0.25), Math.max(-length + 0.8, zMin - 0.25)];
  for (const bz of bollardZs) {
    const bx = side * (ROAD_HALF_WIDTH + 0.14);
    hwParts.push({
      geo: new THREE.CylinderGeometry(0.11, 0.13, 0.68, 10),
      color: 0xfacc15,
      matrix: new THREE.Matrix4().makeTranslation(bx, 0.34, bz),
    });
    hwParts.push({
      geo: new THREE.CylinderGeometry(0.118, 0.12, 0.14, 10),
      color: 0x1e1e1e,
      matrix: new THREE.Matrix4().makeTranslation(bx, 0.46, bz),
    });
  }

  // Entry Hindi arrow sign planted clearly at the mouth edge (zMax + 0.85) facing oncoming traffic
  const signPostX = side * (ROAD_HALF_WIDTH + CURB_WIDTH + 0.32);
  const signPostZ = Math.min(-1.0, zMax + 0.85);
  const boardYaw = side > 0 ? -0.18 : 0.18;
  const boardCenter = new THREE.Vector3(signPostX - side * 0.58, CURB_HEIGHT + 3.45, signPostZ);
  const boardMatrix = new THREE.Matrix4().compose(
    boardCenter,
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, boardYaw, 0)),
    new THREE.Vector3(1, 1, 1),
  );
  hwParts.push({
    geo: new THREE.CylinderGeometry(0.065, 0.08, 3.85, 8),
    color: 0x6b7280,
    matrix: new THREE.Matrix4().makeTranslation(signPostX, CURB_HEIGHT + 1.925, signPostZ),
  });
  hwParts.push({
    geo: new THREE.BoxGeometry(2.55, 0.96, 0.08),
    color: 0x0f766e,
    matrix: boardMatrix.clone(),
  });

  const hwGeo = mergeGeometries(hwParts, res, { withColors: true });
  const hwMat = res.trackMat(new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.72,
    metalness: 0.18,
  }));
  const hwMesh = new THREE.Mesh(hwGeo, hwMat);
  hwMesh.receiveShadow = true;
  hwMesh.castShadow = false;
  alleyGroup.add(hwMesh);

  // 3) Flush warm amber guide strips at entry/exit mouths & dashed lane divider inside alley (1 draw)
  const guideParts = [];
  for (const gz of [zMax - 2.6, zMin + 2.6]) {
    const g = new THREE.PlaneGeometry(0.18, 5.2);
    g.rotateX(-Math.PI / 2);
    guideParts.push({
      geo: g,
      matrix: new THREE.Matrix4().makeTranslation(
        side * (ROAD_HALF_WIDTH + 0.08),
        0.028,
        gz,
      ),
    });
  }
  const innerStripCount = Math.max(1, Math.floor((corridorLen - 10) / 8));
  for (let i = 0; i < innerStripCount; i += 1) {
    const sz = zMax - 7 - i * 8;
    if (sz < zMin + 4) continue;
    const dg = new THREE.PlaneGeometry(0.16, 2.8);
    dg.rotateX(-Math.PI / 2);
    guideParts.push({
      geo: dg,
      matrix: new THREE.Matrix4().makeTranslation(
        side * (ROAD_HALF_WIDTH + 0.12),
        0.028,
        sz,
      ),
    });
  }
  const guideGeo = mergeGeometries(guideParts, res);
  const guideMat = res.trackMat(new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xd97706,
    emissiveIntensity: 0.35,
    roughness: 0.56,
  }));
  const guideMesh = new THREE.Mesh(guideGeo, guideMat);
  guideMesh.castShadow = false;
  alleyGroup.add(guideMesh);

  // 4) Yellow entry chevrons on main road leading into zMax + forward chevrons along brick alley (1 InstancedMesh)
  const chevTex = buildChevronTexture(res, side);
  const chevGeo = res.trackGeo(new THREE.PlaneGeometry(1.6, 1.6));
  chevGeo.rotateX(-Math.PI / 2);
  const chevMat = res.trackMat(new THREE.MeshStandardMaterial({
    map: chevTex,
    transparent: true,
    roughness: 0.72,
    metalness: 0.0,
    depthWrite: false,
  }));
  const chevInst = new THREE.InstancedMesh(chevGeo, chevMat, 6);
  chevInst.name = 'shortcut_chevrons';
  chevInst.receiveShadow = true;
  chevInst.castShadow = false;
  const dummy = new THREE.Object3D();
  let cIdx = 0;
  // 3 main-asphalt entry chevrons curving into shortcut mouth zMax
  for (let i = 0; i < 3; i += 1) {
    const cx = side * (ROAD_HALF_WIDTH - 4.2 + i * 1.7);
    const cz = zMax + 3.2 - i * 1.65;
    dummy.position.set(cx, 0.021, THREE.MathUtils.clamp(cz, -length + 1.5, -1.5));
    dummy.rotation.set(0, side > 0 ? Math.PI * 0.22 : -Math.PI * 0.22, 0);
    dummy.scale.set(1.0, 1, 1.0);
    dummy.updateMatrix();
    chevInst.setMatrixAt(cIdx++, dummy.matrix);
  }
  // 3 forward chevrons painted down the carved brick alley itself (rotate tip toward -Z)
  const alleyChevX = side * (ROAD_HALF_WIDTH + CURB_WIDTH + width * 0.52);
  for (let i = 0; i < 3; i += 1) {
    const t = (i + 1) / 4;
    const cz = zMax - t * corridorLen;
    dummy.position.set(alleyChevX, 0.026, THREE.MathUtils.clamp(cz, -length + 2.0, -2.0));
    dummy.rotation.set(0, side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5, 0);
    dummy.scale.set(0.85, 1, 0.85);
    dummy.updateMatrix();
    chevInst.setMatrixAt(cIdx++, dummy.matrix);
  }
  chevInst.count = cIdx;
  chevInst.instanceMatrix.needsUpdate = true;
  alleyGroup.add(chevInst);

  // 5) Crisp Hindi entry arrow sign faces (front + back merged, 1 draw)
  const titleHi = side > 0 ? 'शॉर्टकट गली →' : '← शॉर्टकट गली';
  const signTex =
    assets?.createShopBoardTexture?.({
      titleHi,
      subtitleEn: 'SHORTCUT LANE',
      bg: '#0d9488',
      accent: '#fde047',
      style: 'classic',
    }) ?? buildFallbackSignTexture(res, titleHi, 'SHORTCUT LANE');

  const frontM = boardMatrix.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.044));
  const backM = boardMatrix.clone()
    .multiply(new THREE.Matrix4().makeTranslation(0, 0, -0.044))
    .multiply(new THREE.Matrix4().makeRotationY(Math.PI));
  const faceGeo = mergeGeometries([
    { geo: new THREE.PlaneGeometry(2.48, 0.9), matrix: frontM },
    { geo: new THREE.PlaneGeometry(2.48, 0.9), matrix: backM },
  ], res);
  const faceMat = res.trackMat(new THREE.MeshStandardMaterial({
    map: signTex,
    emissive: 0x14b8a6,
    emissiveIntensity: 0.36,
    roughness: 0.46,
    metalness: 0.08,
  }));
  const signFaces = new THREE.Mesh(faceGeo, faceMat);
  signFaces.castShadow = false;
  alleyGroup.add(signFaces);

  group.add(alleyGroup);
}

/**
 * Adds authentic Ganga Barrage bridge infrastructure:
 * concrete deck slab, walkways, piers (1 merged mesh), toothed expansion joints + steel guardrails
 * (1 merged mesh), and shimmering river water plane far below.
 */
function addBridgeStructure(group, res, rng, opts, assets = null) {
  const { length, castShadows, tier } = opts;

  const bridgeGroup = new THREE.Group();
  bridgeGroup.name = 'ganga_barrage_bridge';

  const concreteParts = [];
  const steelParts = [];
  const deckWidth = ROAD_WIDTH + 2.9;

  // Concrete structural deck slab below y = 0
  concreteParts.push({
    geo: new THREE.BoxGeometry(deckWidth, BRIDGE_DECK_DEPTH, length),
    color: 0x8f877b,
    matrix: new THREE.Matrix4().makeTranslation(0, -BRIDGE_DECK_DEPTH * 0.5 - 0.008, -length * 0.5),
  });

  // Expansion joint concrete lips & steel plates across road (y = 0.009..0.013)
  for (let z = -0.35; z >= -length + 0.35; z -= 15) {
    const lipGeo = new THREE.PlaneGeometry(ROAD_WIDTH, 0.68);
    lipGeo.rotateX(-Math.PI / 2);
    concreteParts.push({
      geo: lipGeo,
      color: 0xb1a99d,
      matrix: new THREE.Matrix4().makeTranslation(0, 0.009, z),
    });

    const jointGeo = new THREE.PlaneGeometry(ROAD_WIDTH, 0.34);
    jointGeo.rotateX(-Math.PI / 2);
    steelParts.push({
      geo: jointGeo,
      color: 0x35373a,
      matrix: new THREE.Matrix4().makeTranslation(0, 0.013, z),
    });
  }

  // Narrow elevated walkways + yellow/black kerbs + heritage blue/yellow steel guardrails
  const postSpacing = tier === 'low' ? 6.0 : 3.0;
  const postCount = Math.floor(length / postSpacing) + 1;
  const kerbLen = 2.0;
  const kerbCount = Math.round(length / kerbLen);

  for (const side of [-1, 1]) {
    concreteParts.push({
      geo: new THREE.BoxGeometry(BRIDGE_WALK_WIDTH, 0.28, length),
      color: 0xa59d90,
      matrix: new THREE.Matrix4().makeTranslation(
        side * (ROAD_HALF_WIDTH + BRIDGE_WALK_WIDTH * 0.5 + 0.12),
        0.14,
        -length * 0.5,
      ),
    });

    for (let i = 0; i < kerbCount; i += 1) {
      steelParts.push({
        geo: new THREE.BoxGeometry(0.24, 0.28, kerbLen - 0.03),
        color: i % 2 === 0 ? 0xeab308 : 0x222326,
        matrix: new THREE.Matrix4().makeTranslation(
          side * (ROAD_HALF_WIDTH + 0.12),
          0.14,
          -(i + 0.5) * kerbLen,
        ),
      });
    }

    const railX = side * (ROAD_HALF_WIDTH + BRIDGE_WALK_WIDTH + 0.05);
    steelParts.push({
      geo: new THREE.BoxGeometry(0.12, 0.09, length),
      color: 0xeab308,
      matrix: new THREE.Matrix4().makeTranslation(railX, 1.42, -length * 0.5),
    });
    steelParts.push({
      geo: new THREE.BoxGeometry(0.08, 0.07, length),
      color: 0x1e5c8e,
      matrix: new THREE.Matrix4().makeTranslation(railX, 1.02, -length * 0.5),
    });
    steelParts.push({
      geo: new THREE.BoxGeometry(0.08, 0.07, length),
      color: 0x222326,
      matrix: new THREE.Matrix4().makeTranslation(railX, 0.62, -length * 0.5),
    });

    for (let i = 0; i < postCount; i += 1) {
      const z = -Math.min(length - 0.15, i * postSpacing + 0.15);
      steelParts.push({
        geo: new THREE.BoxGeometry(0.14, 1.18, 0.14),
        color: 0x1e5c8e,
        matrix: new THREE.Matrix4().makeTranslation(railX, 0.87, z),
      });
      if (tier !== 'low' && i < postCount - 1 && i % 2 === 0) {
        const diagM = new THREE.Matrix4().compose(
          new THREE.Vector3(railX, 0.92, z - postSpacing * 0.5),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0.25, 0, 0)),
          new THREE.Vector3(1, 1, 1),
        );
        steelParts.push({
          geo: new THREE.BoxGeometry(0.05, 0.05, 3.1),
          color: 0x1e5c8e,
          matrix: diagM,
        });
      }
    }
  }

  // Heavy concrete bridge piers descending into the Ganga river
  const pierHeight = Math.abs(BRIDGE_PIER_BOTTOM_Y - (-BRIDGE_DECK_DEPTH));
  const pierZs = [-length * 0.22, -length * 0.78];
  for (const pz of pierZs) {
    concreteParts.push({
      geo: new THREE.BoxGeometry(deckWidth + 0.8, 1.35, 2.8),
      color: 0x857c70,
      matrix: new THREE.Matrix4().makeTranslation(0, -BRIDGE_DECK_DEPTH - 0.65, pz),
    });
    for (const sx of [-5.2, 5.2]) {
      concreteParts.push({
        geo: new THREE.CylinderGeometry(1.15, 1.35, pierHeight, tier === 'low' ? 8 : 12),
        color: 0x857c70,
        matrix: new THREE.Matrix4().makeTranslation(sx, -BRIDGE_DECK_DEPTH - pierHeight * 0.5, pz),
      });
    }
  }

  const concreteGeo = mergeGeometries(concreteParts, res, { withColors: true });
  const concreteMat = res.trackMat(new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.03,
  }));
  const concreteMesh = new THREE.Mesh(concreteGeo, concreteMat);
  concreteMesh.receiveShadow = true;
  concreteMesh.castShadow = false;
  bridgeGroup.add(concreteMesh);

  const steelGeo = mergeGeometries(steelParts, res, { withColors: true });
  const steelMat = res.trackMat(new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.5,
    metalness: 0.56,
  }));
  const steelMesh = new THREE.Mesh(steelGeo, steelMat);
  steelMesh.receiveShadow = true;
  steelMesh.castShadow = castShadows;
  bridgeGroup.add(steelMesh);

  // Keep river reflections tiered: low has none; medium/high use small, paced targets.
  const reflectionConfig = tier === 'high'
    ? { width: 384, height: 192, nearIntervalMs: 100, farIntervalMs: 400 }
    : tier === 'medium'
      ? { width: 192, height: 96, nearIntervalMs: 150, farIntervalMs: 600 }
      : null;
  const usePlanarReflector = Boolean(reflectionConfig && typeof document !== 'undefined');
  if (usePlanarReflector) {
    try {
      const reflGeo = res.trackGeo(new THREE.PlaneGeometry(180, length + 4));
      const reflector = new Reflector(reflGeo, {
        clipBias: 0.005,
        textureWidth: reflectionConfig.width,
        textureHeight: reflectionConfig.height,
        multisample: 0,
        color: 0x6c8d98,
      });
      const renderReflection = reflector.onBeforeRender;
      let lastReflectionAt = -Infinity;
      reflector.onBeforeRender = function (renderer, scene, camera) {
        if (camera.position.y <= reflector.position.y) return;
        const now = globalThis.performance?.now?.() ?? Date.now();
        const distance = camera.position.distanceTo(reflector.position);
        const interval = distance > 120
          ? reflectionConfig.farIntervalMs
          : reflectionConfig.nearIntervalMs;
        if (now - lastReflectionAt < interval) return;
        lastReflectionAt = now;
        renderReflection.call(this, renderer, scene, camera);
      };
      reflector.name = 'ganga_planar_reflector';
      reflector.rotation.x = -Math.PI / 2;
      reflector.position.set(0, BRIDGE_WATER_Y - 0.06, -length * 0.5);
      res.trackMat(reflector.material);
      bridgeGroup.add(reflector);
    } catch {
      // Fallback silently to standard water plane if Reflector fails in headless mock
    }
  }

  // Shimmering Ganga river water plane far below (animated normalMap scroll on medium/high)
  const waterTex = buildRiverWaterTexture(res, rng);
  const waterDetail = tier !== 'low' ? assets?.createSurfaceDetailMaps?.('water') ?? null : null;
  const waterGeo = res.trackGeo(new THREE.PlaneGeometry(180, length + 4));
  waterGeo.rotateX(-Math.PI / 2);
  const waterMat = res.trackMat(new THREE.MeshStandardMaterial({
    map: waterTex,
    ...(waterDetail?.normalMap
      ? {
          normalMap: waterDetail.normalMap,
          normalScale: new THREE.Vector2(0.58, 0.58),
          roughnessMap: waterDetail.roughnessMap,
        }
      : {}),
    color: 0x3b7280,
    roughness: tier === 'low' ? 0.35 : waterDetail?.roughnessMap ? 1.0 : 0.14,
    metalness: tier === 'low' ? 0.18 : 0.44,
    envMapIntensity: tier === 'low' ? 0.6 : 1.28,
    ...(usePlanarReflector ? { transparent: true, opacity: 0.72 } : {}),
  }));
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.name = 'ganga_river_water';
  water.position.set(0, BRIDGE_WATER_Y, -length * 0.5);
  water.receiveShadow = true;
  water.castShadow = false;
  bridgeGroup.add(water);
  if (tier !== 'low') {
    if (!group.userData.animatedWaterMats) group.userData.animatedWaterMats = [];
    group.userData.animatedWaterMats.push(waterMat);
  }

  // Subtle misty golden horizon reflection sheen strip on medium/high
  if (tier !== 'low') {
    const sheenGeo = res.trackGeo(new THREE.PlaneGeometry(24, length + 2));
    sheenGeo.rotateX(-Math.PI / 2);
    const sheenMat = res.trackMat(new THREE.MeshBasicMaterial({
      color: 0xffcf96,
      transparent: true,
      opacity: 0.14,
      depthWrite: false,
    }));
    const sheen = new THREE.Mesh(sheenGeo, sheenMat);
    sheen.position.set(36, BRIDGE_WATER_Y + 0.08, -length * 0.5);
    bridgeGroup.add(sheen);
  }

  group.add(bridgeGroup);
}

/**
 * Adds start_depot pickup bay or drop_gate finish bay with glowing translucent beacon ring
 * and an overhead steel welcome/finish arch planted safely off-road on the footpaths.
 */
function addDepotOrDropGate(group, isDrop, assets, res, opts) {
  const { length, castShadows } = opts;
  const gateGroup = new THREE.Group();
  gateGroup.name = isDrop ? 'drop_gate_landmark' : 'start_depot_landmark';

  const zBay = isDrop ? -Math.max(12, length - 14) : -Math.min(12, length * 0.25);
  const accentHex = isDrop ? 0x10b981 : 0xf59e0b;
  const accentCss = isDrop ? '#10b981' : '#f59e0b';
  const borderCss = isDrop ? '#6ee7b7' : '#fde047';

  // Painted bay rectangle stencil tightened to 5.6m x 3.0m (corners at radius 3.18m)
  // so the widened glowing beacon ring (inner radius 3.65m) cleanly frames all text
  const bayTex = buildBayStencilTexture(res, {
    labelHi: isDrop ? 'डिलीवरी • DROP' : 'पिकअप • START',
    labelEn: isDrop ? 'FINISH GATE' : 'KANPUR RUSH DEPOT',
    color: accentCss,
    borderColor: borderCss,
  });
  const bayGeo = res.trackGeo(new THREE.PlaneGeometry(5.6, 3.0));
  bayGeo.rotateX(-Math.PI / 2);
  const bayMat = res.trackMat(new THREE.MeshStandardMaterial({
    map: bayTex,
    transparent: true,
    roughness: 0.82,
    metalness: 0.0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  }));
  const bayMesh = new THREE.Mesh(bayGeo, bayMat);
  bayMesh.name = isDrop ? 'drop_bay_stencil' : 'start_bay_stencil';
  bayMesh.position.set(0, 0.018, zBay);
  bayMesh.renderOrder = 2;
  bayMesh.receiveShadow = true;
  bayMesh.castShadow = false;
  gateGroup.add(bayMesh);

  // Checkered finish line across full road cleanly outside the widened beacon ring
  if (isDrop) {
    const checkTex = buildCheckeredTexture(res);
    const checkGeo = res.trackGeo(new THREE.PlaneGeometry(ROAD_WIDTH - 0.5, 1.35));
    checkGeo.rotateX(-Math.PI / 2);
    const checkMat = res.trackMat(new THREE.MeshStandardMaterial({
      map: checkTex,
      transparent: true,
      roughness: 0.84,
      depthWrite: false,
    }));
    const checkMesh = new THREE.Mesh(checkGeo, checkMat);
    checkMesh.name = 'finish_checkered_line';
    checkMesh.position.set(0, 0.018, zBay + 4.85);
    checkMesh.receiveShadow = true;
    checkMesh.castShadow = false;
    gateGroup.add(checkMesh);
  }

  // Widened glowing beacon ring cleanly framing the painted bay stencil (y = 0.036)
  const ringGeo = res.trackGeo(new THREE.RingGeometry(3.65, 4.05, 48));
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = res.trackMat(new THREE.MeshBasicMaterial({
    color: accentHex,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
  }));
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.name = isDrop ? 'drop_beacon_ring' : 'start_beacon_ring';
  ring.position.set(0, 0.036, zBay);
  gateGroup.add(ring);

  // Soft vertical alpha-fade ground beacon (alpha 0.28 at asphalt fading to 0.0 by y=1.6m, capped at 1.8m)
  const haloHeight = 1.8;
  const haloGeo = res.trackGeo(new THREE.CylinderGeometry(3.82, 3.9, haloHeight, 40, 1, true));
  const haloMat = res.trackMat(new THREE.MeshBasicMaterial({
    color: accentHex,
    map: getSharedBeaconFadeTexture(),
    transparent: true,
    opacity: 1.0,
    side: THREE.DoubleSide,
    depthWrite: false,
  }));
  const halo = new THREE.Mesh(haloGeo, haloMat);
  halo.name = isDrop ? 'drop_beacon_halo' : 'start_beacon_halo';
  halo.position.set(0, 0.02 + haloHeight * 0.5, zBay);
  gateGroup.add(halo);

  // Overhead painted steel truss welcome/finish arch structure + pennants merged into 1 vertex-colored draw
  const archX = ROAD_HALF_WIDTH + CURB_WIDTH + 0.72;
  const archHeight = 6.2;
  const postHex = isDrop ? 0x0a8f63 : 0xc25418;
  const flangeHex = isDrop ? 0x065f46 : 0x8f370e;
  const trimHex = 0xfef08a;
  const hazardYellow = 0xfacc15;
  const hazardDark = isDrop ? 0x134e4a : 0x7f1d1d;
  const backingHex = isDrop ? 0x064e3b : 0x7c2d12;
  const beamY = CURB_HEIGHT + archHeight - 0.22; // top face at CURB_HEIGHT + archHeight + 0.01
  const bannerY = CURB_HEIGHT + archHeight + 0.96; // +0.61m raised so bottom clears crossbar completely

  const archParts = [];
  for (const s of [-1, 1]) {
    const px = s * archX;
    // Heavy chamfered concrete/steel base plinth + anchor flange plate
    archParts.push({
      geo: new THREE.BoxGeometry(0.84, 0.44, 0.84),
      color: 0xb9b0a1,
      matrix: new THREE.Matrix4().makeTranslation(px, CURB_HEIGHT + 0.22, zBay),
    });
    archParts.push({
      geo: new THREE.BoxGeometry(0.68, 0.14, 0.68),
      color: 0x3b3e42,
      matrix: new THREE.Matrix4().makeTranslation(px, CURB_HEIGHT + 0.51, zBay),
    });
    // Main central steel box column
    archParts.push({
      geo: new THREE.BoxGeometry(0.4, archHeight - 0.48, 0.36),
      color: postHex,
      matrix: new THREE.Matrix4().makeTranslation(px, CURB_HEIGHT + 0.56 + (archHeight - 0.48) * 0.5, zBay),
    });
    // Vertical steel corner angle flanges (H-column silhouette catches sunlight)
    for (const fx of [-0.21, 0.21]) {
      archParts.push({
        geo: new THREE.BoxGeometry(0.08, archHeight - 0.48, 0.46),
        color: flangeHex,
        matrix: new THREE.Matrix4().makeTranslation(px + fx, CURB_HEIGHT + 0.56 + (archHeight - 0.48) * 0.5, zBay),
      });
    }
    // Painted yellow/red (or yellow/teal) hazard-stripe wraps near pedestrian/rider height
    const stripeCount = 5;
    const stripeH = 0.24;
    for (let st = 0; st < stripeCount; st += 1) {
      archParts.push({
        geo: new THREE.BoxGeometry(0.52, stripeH, 0.49),
        color: st % 2 === 0 ? hazardYellow : hazardDark,
        matrix: new THREE.Matrix4().makeTranslation(px, CURB_HEIGHT + 0.72 + st * stripeH, zBay),
      });
    }
    // Bolted steel horizontal collar bands along column shaft
    for (const cy of [2.5, 4.1, 5.55]) {
      archParts.push({
        geo: new THREE.BoxGeometry(0.54, 0.12, 0.52),
        color: trimHex,
        matrix: new THREE.Matrix4().makeTranslation(px, CURB_HEIGHT + cy, zBay),
      });
    }
  }

  // Laced steel overhead truss gantry (top & bottom chords + vertical stiffeners + diagonal X-lacing)
  const beamLen = archX * 2 + 0.56;
  const chordOffsetY = 0.23;
  // Upper & lower steel flange chords
  archParts.push({
    geo: new THREE.BoxGeometry(beamLen, 0.14, 0.4),
    color: flangeHex,
    matrix: new THREE.Matrix4().makeTranslation(0, beamY + chordOffsetY, zBay),
  });
  archParts.push({
    geo: new THREE.BoxGeometry(beamLen, 0.14, 0.4),
    color: flangeHex,
    matrix: new THREE.Matrix4().makeTranslation(0, beamY - chordOffsetY, zBay),
  });
  // Recessed inner truss spine (painted lighter accent strip visible behind diagonal struts)
  archParts.push({
    geo: new THREE.BoxGeometry(beamLen - 0.3, 0.36, 0.14),
    color: postHex,
    matrix: new THREE.Matrix4().makeTranslation(0, beamY, zBay - 0.04),
  });
  // Vertical bays + diagonal bracing bars across the full road span
  const baySpan = 1.48;
  const bayCount = Math.max(6, Math.round((beamLen - 0.8) / baySpan));
  const actualBayW = (beamLen - 0.8) / bayCount;
  const diagLen = Math.hypot(actualBayW, chordOffsetY * 2);
  const diagAng = Math.atan2(chordOffsetY * 2, actualBayW);
  for (let b = 0; b <= bayCount; b += 1) {
    const bx = -(beamLen - 0.8) * 0.5 + b * actualBayW;
    archParts.push({
      geo: new THREE.BoxGeometry(0.08, chordOffsetY * 2 + 0.06, 0.3),
      color: trimHex,
      matrix: new THREE.Matrix4().makeTranslation(bx, beamY, zBay),
    });
    if (b < bayCount) {
      const cx = bx + actualBayW * 0.5;
      const sign = b % 2 === 0 ? 1 : -1;
      const dMat = new THREE.Matrix4().compose(
        new THREE.Vector3(cx, beamY, zBay + 0.1),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, sign * diagAng)),
        new THREE.Vector3(1, 1, 1),
      );
      archParts.push({
        geo: new THREE.BoxGeometry(diagLen, 0.06, 0.08),
        color: hazardYellow,
        matrix: dMat,
      });
    }
  }
  // Gusset corner knee braces tying gantry cleanly into both side columns
  for (const s of [-1, 1]) {
    const kMat = new THREE.Matrix4().compose(
      new THREE.Vector3(s * (archX - 0.62), beamY - 0.62, zBay),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, s * Math.PI * 0.25)),
      new THREE.Vector3(1, 1, 1),
    );
    archParts.push({
      geo: new THREE.BoxGeometry(1.18, 0.11, 0.2),
      color: flangeHex,
      matrix: kMat,
    });
  }

  // Twin vertical mounting struts connecting crossbar top to raised banner box
  for (const sx of [-2.4, 2.4]) {
    archParts.push({
      geo: new THREE.BoxGeometry(0.18, 0.55, 0.18),
      color: trimHex,
      matrix: new THREE.Matrix4().makeTranslation(sx, CURB_HEIGHT + archHeight + 0.12, zBay),
    });
  }
  // Banner backing box (depth 0.42 so faces sit cleanly at zBay +/- 0.22 past beam +/- 0.20)
  archParts.push({
    geo: new THREE.BoxGeometry(6.8, 1.85, 0.42),
    color: backingHex,
    matrix: new THREE.Matrix4().makeTranslation(0, bannerY, zBay),
  });
  // Festive hanging triangular pennants folded into the arch vertex-colored batch
  const penColors = isDrop ? [0x34d399, 0xfacc15, 0xf97316] : [0xf97316, 0xfacc15, 0xef4444];
  for (let px = -archX + 1.0; px <= archX - 1.0; px += 0.95) {
    const pGeo = new THREE.ConeGeometry(0.22, 0.52, 3);
    pGeo.rotateX(Math.PI);
    archParts.push({
      geo: pGeo,
      color: penColors[Math.abs(Math.round(px)) % penColors.length],
      matrix: new THREE.Matrix4().makeTranslation(px, CURB_HEIGHT + archHeight - 0.72, zBay + 0.18),
    });
  }

  const archGeo = mergeGeometries(archParts, res, { withColors: true });
  const archMat = res.trackMat(new THREE.MeshStandardMaterial({
    map: getSharedArchSteelTexture(),
    vertexColors: true,
    roughness: 0.46,
    metalness: 0.44,
  }));
  const archMesh = new THREE.Mesh(archGeo, archMat);
  archMesh.name = isDrop ? 'drop_arch_frame' : 'start_arch_frame';
  archMesh.castShadow = castShadows;
  archMesh.receiveShadow = true;
  gateGroup.add(archMesh);

  // Banner faces (front + rear merged into 1 draw, raised above crossbar & pushed to zBay +/- 0.22)
  const titleHi = isDrop ? 'डिलीवरी पॉइंट' : 'कानपुर रश';
  const subtitleEn = isDrop ? 'DROP GATE • FINISH' : 'DELIVERY START';
  const bannerTex =
    assets?.createShopBoardTexture?.({
      titleHi,
      subtitleEn,
      bg: isDrop ? '#065f46' : '#9a3412',
      accent: '#fde047',
      style: 'ornate',
    }) ?? buildFallbackSignTexture(res, titleHi, subtitleEn);

  const bannerFacesGeo = mergeGeometries([
    {
      geo: new THREE.PlaneGeometry(6.6, 1.72),
      matrix: new THREE.Matrix4().makeTranslation(0, bannerY, zBay + 0.22),
    },
    {
      geo: new THREE.PlaneGeometry(6.6, 1.72),
      matrix: new THREE.Matrix4()
        .makeTranslation(0, bannerY, zBay - 0.22)
        .multiply(new THREE.Matrix4().makeRotationY(Math.PI)),
    },
  ], res);
  const faceMat = res.trackMat(new THREE.MeshStandardMaterial({
    map: bannerTex,
    emissive: isDrop ? 0x065f46 : 0x92400e,
    emissiveIntensity: 0.28,
    roughness: 0.48,
  }));
  const bannerFaces = new THREE.Mesh(bannerFacesGeo, faceMat);
  bannerFaces.name = isDrop ? 'drop_banner_faces' : 'start_banner_faces';
  bannerFaces.castShadow = false;
  gateGroup.add(bannerFaces);

  group.add(gateGroup);
}

/**
 * Adds organic sunken-illusion potholes with dusty crumbling rims and subdued
 * rainwater reflections (batched into 3 InstancedMeshes, castShadow = false).
 */
function addPotholes(group, potholes, chunk, res, rng, length, assets = null, tier = 'medium') {
  if (!Array.isArray(potholes) || potholes.length === 0) return;

  const valid = [];
  for (let i = 0; i < potholes.length; i += 1) {
    const p = potholes[i];
    if (!p) continue;
    const x = THREE.MathUtils.clamp(
      Number.isFinite(p.x) ? p.x : (rng() - 0.5) * (ROAD_WIDTH - 4.0),
      -ROAD_HALF_WIDTH + 1.2,
      ROAD_HALF_WIDTH - 1.2,
    );
    const z = toLocalZ(p.localZ ?? p.z, chunk, length, -(10 + rng() * (length - 20)));
    const radius = THREE.MathUtils.clamp(
      Number.isFinite(p.radius) ? p.radius
        : Number.isFinite(p.r) ? p.r
          : Number.isFinite(p.width) ? p.width * 0.5
            : 0.95 + rng() * 0.45,
      0.55,
      2.2,
    );
    valid.push({
      x,
      z,
      radius,
      rotY: rng() * Math.PI * 2,
      puddleDx: (rng() - 0.5) * radius * 0.18,
      puddleDz: (rng() - 0.5) * radius * 0.14,
    });
  }
  if (valid.length === 0) return;

  const potGeo = res.trackGeo(new THREE.PlaneGeometry(2.35, 2.05));
  potGeo.rotateX(-Math.PI / 2);
  const potMat = res.trackMat(new THREE.MeshStandardMaterial({
    map: getSharedPotholeTexture(),
    transparent: true,
    roughness: 0.96,
    metalness: 0.0,
    depthWrite: false,
  }));
  const potInst = new THREE.InstancedMesh(potGeo, potMat, valid.length);
  potInst.name = 'potholes';
  potInst.receiveShadow = true;
  potInst.castShadow = false;

  const makeIrregularPuddleGeo = (baseR, seedOffset = 0) => {
    const shape = new THREE.Shape();
    const pts = 28;
    for (let i = 0; i < pts; i += 1) {
      const ang = (i / pts) * Math.PI * 2;
      const wobble = 1.0
        + 0.14 * Math.sin(ang * 2 + seedOffset)
        + 0.08 * Math.cos(ang * 3 - seedOffset * 1.7)
        + 0.04 * Math.sin(ang * 5 + seedOffset * 0.6);
      const r = baseR * wobble;
      const x = Math.cos(ang) * r;
      const y = Math.sin(ang) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
    const g = new THREE.ShapeGeometry(shape, 8);
    g.rotateX(-Math.PI / 2);
    return res.trackGeo(g);
  };

  const wetRimGeo = makeIrregularPuddleGeo(0.66, 0.9);
  const wetRimMat = res.trackMat(new THREE.MeshStandardMaterial({
    color: 0x171a1b,
    roughness: 0.52,
    metalness: 0.02,
    transparent: true,
    opacity: 0.12,
    depthWrite: false,
  }));
  const wetRimInst = new THREE.InstancedMesh(wetRimGeo, wetRimMat, valid.length);
  wetRimInst.name = 'pothole_wet_rims';
  wetRimInst.receiveShadow = true;
  wetRimInst.castShadow = false;

  const pudGeo = makeIrregularPuddleGeo(0.54, 0.9);
  const puddleMat = res.trackMat(new THREE.MeshPhysicalMaterial({
    color: 0x192326,
    roughness: 0.16,
    metalness: 0.0,
    clearcoat: 0.62,
    clearcoatRoughness: 0.18,
    reflectivity: 0.62,
    envMapIntensity: 0.9,
    transparent: true,
    opacity: 0.78,
  }));
  const pudInst = new THREE.InstancedMesh(pudGeo, puddleMat, valid.length);
  pudInst.name = 'pothole_puddles';
  pudInst.receiveShadow = true;
  pudInst.castShadow = false;

  const dummy = new THREE.Object3D();
  valid.forEach((p, i) => {
    dummy.position.set(p.x, 0.022, p.z);
    dummy.rotation.set(0, p.rotY, 0);
    dummy.scale.set(p.radius, 1, p.radius);
    dummy.updateMatrix();
    potInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(p.x + p.puddleDx, 0.028, p.z + p.puddleDz);
    dummy.rotation.set(0, p.rotY, 0);
    dummy.scale.set(p.radius, 1, p.radius * 0.84);
    dummy.updateMatrix();
    wetRimInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(p.x + p.puddleDx, 0.03, p.z + p.puddleDz);
    dummy.rotation.set(0, p.rotY, 0);
    dummy.scale.set(p.radius * 1.1, 1, p.radius * 0.96);
    dummy.updateMatrix();
    pudInst.setMatrixAt(i, dummy.matrix);
  });
  potInst.instanceMatrix.needsUpdate = true;
  wetRimInst.instanceMatrix.needsUpdate = true;
  pudInst.instanceMatrix.needsUpdate = true;
  group.add(potInst, wetRimInst, pudInst);
}

/**
 * Adds curved half-cylinder asphalt speed breakers with faded yellow/white
 * diagonal zebra warning stripes (merged into 1 draw, castShadow = false).
 */
function addSpeedBreakers(group, speedBreakers, chunk, res, rng, length) {
  if (!Array.isArray(speedBreakers) || speedBreakers.length === 0) return;

  const parts = [];
  for (let i = 0; i < speedBreakers.length; i += 1) {
    const raw = speedBreakers[i];
    const sb = typeof raw === 'number' ? { z: raw } : (raw ?? {});
    const z = toLocalZ(sb.localZ ?? sb.z, chunk, length, -(length * 0.5));
    const width = THREE.MathUtils.clamp(sb.width ?? (ROAD_WIDTH - 0.6), 4.0, ROAD_WIDTH);
    const depth = THREE.MathUtils.clamp(sb.depth ?? 1.45, 0.8, 2.8);
    const height = THREE.MathUtils.clamp(sb.height ?? 0.2, 0.1, 0.36);

    parts.push({
      geo: createSpeedBreakerGeometry(width, depth, height, 12),
      matrix: new THREE.Matrix4().makeTranslation(0, 0.008, z),
    });
  }
  const merged = mergeGeometries(parts, res);
  if (!merged) return;

  const zebraTex = buildSpeedBreakerTexture(res, rng);
  const sbMat = res.trackMat(new THREE.MeshStandardMaterial({
    map: zebraTex,
    roughness: 0.88,
    metalness: 0.02,
  }));
  const humps = new THREE.Mesh(merged, sbMat);
  humps.name = 'speed_breakers';
  humps.receiveShadow = true;
  humps.castShadow = false;
  group.add(humps);
}

/**
 * Appends one leaning organic neem/peepal shade tree (curved TubeGeometry trunk & boughs
 * raised +0.8m for clean banner/shortcut sightlines) and collects feathery leaf-card
 * instance matrices per shade bucket (sunlit / mid olive / deep shadow).
 */
function collectShadeTreeData(rng, opts) {
  const { baseX, baseY, baseZ, side, tier, barkParts, leafBuckets, pitParts } = opts;

  const heightScale = 0.9 + rng() * 0.3;
  // Subtle organic lean toward road (0.08..0.22) with natural Z variation instead of uniform steep inward poles
  const leanTowardRoad = -side * (0.08 + rng() * 0.14);
  const leanZ = (rng() - 0.5) * 0.42;
  const barkHex = BARK_COLORS[Math.floor(rng() * BARK_COLORS.length)];

  // Brick tree-guard rim + dark soil pit (batched into 1 mesh)
  pitParts.push({
    geo: new THREE.BoxGeometry(1.48, 0.14, 1.48),
    color: 0x9c553b,
    matrix: new THREE.Matrix4().makeTranslation(baseX, CURB_HEIGHT + 0.04, baseZ),
  });
  const soilGeo = new THREE.PlaneGeometry(1.18, 1.18);
  soilGeo.rotateX(-Math.PI / 2);
  pitParts.push({
    geo: soilGeo,
    color: 0x523c29,
    matrix: new THREE.Matrix4().makeTranslation(baseX, CURB_HEIGHT + 0.115, baseZ),
  });

  // High fork height for clean banner & shortcut sightlines
  const origin = new THREE.Vector3(baseX, baseY, baseZ);
  const p1 = new THREE.Vector3(
    baseX + leanTowardRoad * 2.1 + (rng() - 0.5) * 0.2,
    baseY + 3.05 * heightScale,
    baseZ + leanZ * 1.45,
  );
  const fork = new THREE.Vector3(
    baseX + leanTowardRoad * 4.6,
    baseY + (6.05 + rng() * 0.55) * heightScale,
    baseZ + leanZ * 2.8,
  );
  const radialSegs = tier === 'low' ? 5 : 7;

  // Curved organic main trunk (TubeGeometry with tapered root flare)
  const trunkCurve = new THREE.CatmullRomCurve3([
    origin,
    new THREE.Vector3(
      baseX + leanTowardRoad * 0.7 + (rng() - 0.5) * 0.22,
      baseY + 1.55 * heightScale,
      baseZ + leanZ * 0.55,
    ),
    p1,
    fork,
  ]);
  const trunkSegs = tier === 'low' ? 5 : 8;
  const trunkGeo = new THREE.TubeGeometry(trunkCurve, trunkSegs, 0.31 + rng() * 0.09, radialSegs, false);
  {
    const pos = trunkGeo.attributes.position;
    const center = new THREE.Vector3();
    const v = new THREE.Vector3();
    const ringCount = trunkSegs + 1;
    const vertsPerRing = radialSegs + 1;
    for (let r = 0; r < ringCount; r += 1) {
      const t = r / trunkSegs;
      trunkCurve.getPointAt(t, center);
      const scale = THREE.MathUtils.lerp(1.26, 0.52, t);
      for (let j = 0; j < vertsPerRing; j += 1) {
        const idx = r * vertsPerRing + j;
        if (idx >= pos.count) break;
        v.fromBufferAttribute(pos, idx).sub(center).multiplyScalar(scale).add(center);
        pos.setXYZ(idx, v.x, v.y, v.z);
      }
    }
    trunkGeo.computeVertexNormals();
  }
  barkParts.push({ geo: trunkGeo, color: barkHex });

  // Broad umbrella primary curved boughs overhanging the footpath/road edge cleanly above banners
  const branchCount = tier === 'high' ? 5 : tier === 'medium' ? 4 : 3;
  const minCanopyY = baseY + 5.95; // keeps lowest overhanging branches clear of menu/drop/gali banners
  const limbTips = [];

  for (let b = 0; b < branchCount; b += 1) {
    const spreadAng = (b / branchCount) * Math.PI * 2 + (rng() - 0.5) * 0.35;
    // Bias horizontal spread slightly toward the road while spreading broadly in Z & outward
    const reachX = (-side * 0.9 + Math.cos(spreadAng) * (2.6 + rng() * 1.45)) * heightScale;
    const reachZ = Math.sin(spreadAng) * (2.8 + rng() * 1.65) * heightScale;
    const reachY = (1.15 + rng() * 1.15) * heightScale;

    const midPt = new THREE.Vector3(
      fork.x + reachX * 0.5,
      Math.max(minCanopyY, fork.y + reachY * 0.56),
      fork.z + reachZ * 0.5,
    );
    const tipPt = new THREE.Vector3(
      fork.x + reachX,
      Math.max(minCanopyY + 0.3, fork.y + reachY),
      fork.z + reachZ,
    );
    const bCurve = new THREE.CatmullRomCurve3([fork.clone().add(new THREE.Vector3(0, -0.08, 0)), midPt, tipPt]);
    const bGeo = new THREE.TubeGeometry(bCurve, tier === 'low' ? 3 : 5, 0.09 + rng() * 0.03, 5, false);
    barkParts.push({ geo: bGeo, color: barkHex });
    limbTips.push(tipPt);
    limbTips.push(midPt);
  }
  // Crown apex & mid-dome anchors for a classic shady neem umbrella silhouette
  limbTips.push(new THREE.Vector3(
    fork.x - side * 0.75,
    fork.y + (2.3 + rng() * 0.55) * heightScale,
    fork.z + (rng() - 0.5) * 0.7,
  ));
  limbTips.push(new THREE.Vector3(
    fork.x - side * 0.25,
    fork.y + (1.55 + rng() * 0.45) * heightScale,
    fork.z + (rng() - 0.5) * 0.9,
  ));

  // Distribute lush broad overlapping neem/peepal cluster cards into 2-3 InstancedMesh shade buckets (0 extra draws)
  const cardsPerTree = tier === 'high' ? 64 : tier === 'medium' ? 44 : 28;
  const dummy = new THREE.Object3D();
  // CRITICAL: apply Y after X ('YXZ') so horizontal/dome rx pitch is preserved at ALL yaw angles
  // (default 'XYZ' leaves cards with ry near ±PI/2 standing straight up like vertical knife blades!).
  dummy.rotation.order = 'YXZ';

  let sumY = 0;
  for (const pt of limbTips) sumY += pt.y;
  const avgY = sumY / limbTips.length;

  for (let c = 0; c < cardsPerTree; c += 1) {
    const anchor = limbTips[c % limbTips.length];
    const jitterR = 0.55 + rng() * 1.15;
    const phi = rng() * Math.PI * 2;
    const yOff = (rng() - 0.38) * 1.1;
    const px = anchor.x + Math.cos(phi) * jitterR * 1.15 - side * 0.18;
    const py = Math.max(minCanopyY + 0.12, anchor.y + yOff);
    const pz = anchor.z + Math.sin(phi) * jitterR * 1.12;

    const normH = THREE.MathUtils.clamp((py - (avgY - 1.25)) / 2.5, 0, 1);
    let bucketIdx;
    if (tier === 'low') {
      bucketIdx = normH > 0.46 ? 0 : 1;
    } else if (normH > 0.58 || (normH > 0.38 && rng() > 0.55)) {
      bucketIdx = 0; // sunlit yellow-green crown tops
    } else if (normH < 0.34 || rng() < 0.25) {
      bucketIdx = 2; // cool deep shadow underside
    } else {
      bucketIdx = 1; // lush mid olive volume
    }

    const cardScale = (tier === 'low' ? 2.35 : 2.15) + rng() * (tier === 'low' ? 0.7 : 0.85);
    dummy.position.set(px, py, pz);
    // Natural volumetric neem dome: mix gently cupped top clusters with steeper side boughs
    // so canopies read lush and rounded from street eye-level instead of flat horizontal slabs.
    if (c % 10 < 4) {
      dummy.rotation.set(
        -Math.PI * 0.5 + (rng() - 0.5) * 0.95,
        rng() * Math.PI * 2,
        (rng() - 0.5) * 0.55,
      );
    } else if (c % 10 < 8) {
      dummy.rotation.set(
        -0.78 + (rng() - 0.5) * 0.58,
        rng() * Math.PI * 2,
        (rng() - 0.5) * 0.48,
      );
    } else {
      dummy.rotation.set(
        -0.36 + (rng() - 0.5) * 0.42,
        rng() * Math.PI * 2,
        (rng() - 0.5) * 0.44,
      );
    }
    // Gently wider horizontally for broad shady neem canopy silhouettes
    dummy.scale.set(
      cardScale * (1.14 + rng() * 0.2),
      cardScale * (0.96 + rng() * 0.18),
      cardScale,
    );
    dummy.updateMatrix();
    leafBuckets[bucketIdx].push(dummy.matrix.clone());
  }
}

/**
 * Adds neem/peepal shade trees planted inside brick tree-guard soil pits along footpaths.
 * Uses 1 merged mesh for pits/soil, 1 merged textured mesh for curved trunks/boughs,
 * and 2-3 InstancedMeshes of broad overlapping alphaTest leaf cards (4-5 draw calls total per chunk).
 */
function addShadeTrees(group, res, rng, opts) {
  const {
    length,
    leftGaps,
    rightGaps,
    leftTreeSkipGaps = [],
    rightTreeSkipGaps = [],
    tier,
    castShadows,
    isDepot,
    isDrop,
    isChauraha,
  } = opts;

  const perSide = tier === 'high' ? 4 : tier === 'medium' ? 2 : 1;
  const pitParts = [];
  const barkParts = [];
  const leafBuckets = [[], [], []];
  let treeCount = 0;

  for (const side of [-1, 1]) {
    const gaps = side < 0 ? leftGaps : rightGaps;
    const treeSkips = side < 0 ? leftTreeSkipGaps : rightTreeSkipGaps;
    const step = length / (perSide + 0.4);
    for (let i = 0; i < perSide; i += 1) {
      const baseZ = -(i * step + step * (0.38 + rng() * 0.5));
      const z = THREE.MathUtils.clamp(baseZ, -length + 4.5, -4.5);

      // Keep clear of shortcut corridors (full [zMin - 2.5, zMax + 2.5]), chauraha cuts, and start/drop arches
      if (gaps.some(([a, b]) => z > a - 3.6 && z < b + 3.6)) continue;
      if (treeSkips.some(([a, b]) => z >= a && z <= b)) continue;
      if (isChauraha && Math.abs(z + length * 0.5) < 7.5) continue;
      if (isDepot && Math.abs(z + Math.min(12, length * 0.25)) < 6.0) continue;
      if (isDrop && Math.abs(z + Math.max(12, length - 14)) < 6.0) continue;

      const x = side * (ROAD_HALF_WIDTH + CURB_WIDTH + 1.18 + rng() * 0.55);
      collectShadeTreeData(rng, {
        baseX: x,
        baseY: CURB_HEIGHT + 0.02,
        baseZ: z,
        side,
        tier,
        barkParts,
        leafBuckets,
        pitParts,
      });
      treeCount += 1;
    }
  }

  if (treeCount === 0) return;

  // 1) Brick tree-guard rims + soil beds (1 draw, castShadow = false)
  if (pitParts.length > 0) {
    const pitGeo = mergeGeometries(pitParts, res, { withColors: true });
    if (pitGeo) {
      const pitMat = res.trackMat(new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.94,
        metalness: 0.0,
      }));
      const pitMesh = new THREE.Mesh(pitGeo, pitMat);
      pitMesh.name = 'tree_pits_soil';
      pitMesh.receiveShadow = true;
      pitMesh.castShadow = false;
      group.add(pitMesh);
    }
  }

  // 2) Organic curved trunks & boughs (1 draw, warm weathered fibrous bark texture)
  if (barkParts.length > 0) {
    const barkGeo = mergeGeometries(barkParts, res, { withColors: true });
    if (barkGeo) {
      const barkMat = res.trackMat(new THREE.MeshStandardMaterial({
        map: getSharedBarkTexture(),
        vertexColors: true,
        roughness: 0.92,
        metalness: 0.0,
      }));
      const barkMesh = new THREE.Mesh(barkGeo, barkMat);
      barkMesh.name = 'neem_peepal_tree';
      barkMesh.castShadow = castShadows;
      barkMesh.receiveShadow = true;
      group.add(barkMesh);
    }
  }

  // 3) Broad overlapping alpha-cutout neem/peepal leaf cards (1 InstancedMesh per shade: 2 on low, 3 on med/high)
  const leafTextures = getSharedLeafCardTextures();
  const cardGeo = res.trackGeo(createCurvedLeafCardGeometry());

  for (let i = 0; i < leafBuckets.length; i += 1) {
    const matrices = leafBuckets[i];
    if (matrices.length === 0) continue;
    const palette = NEEM_LEAF_PALETTES[i];
    const leafTex = leafTextures[i];
    if (leafTex) {
      leafTex.anisotropy = tier === 'high' ? 8 : 4;
      leafTex.needsUpdate = true;
    }
    const leafMat = res.trackMat(new THREE.MeshStandardMaterial({
      map: leafTex,
      alphaTest: 0.45,
      alphaToCoverage: tier === 'high',
      side: THREE.DoubleSide,
      roughness: 0.72,
      metalness: 0.0,
      envMapIntensity: 0.65,
    }));
    // Lightweight backlit foliage Subsurface Scattering (SSS) on medium/high tiers
    if (tier !== 'low') {
      leafMat.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          /* glsl */ `
          {
            // Backlit golden sunlight passing through thin neem/peepal leaves (linear HDR space)
            vec3 sssSunDir = normalize(vec3(-0.74, 0.44, -0.50));
            vec3 sssViewDir = normalize(vViewPosition);
            vec3 sssViewSun = normalize((viewMatrix * vec4(sssSunDir, 0.0)).xyz);
            float sssWrap = pow(clamp(dot(sssViewDir, -sssViewSun), 0.0, 1.0), 3.0);
            float sssEdge = 0.28 + 0.72 * abs(normal.y);
            outgoingLight += diffuseColor.rgb * vec3(1.25, 1.12, 0.46) * sssWrap * sssEdge * 0.48;
          }
          #include <opaque_fragment>
          `,
        );
      };
      leafMat.customProgramCacheKey = () => `neem_sss_v2_${tier}`;
    }
    const inst = new THREE.InstancedMesh(cardGeo, leafMat, matrices.length);
    inst.name = `neem_canopy_${palette.name}`;
    inst.castShadow = castShadows;
    inst.receiveShadow = tier !== 'low';
    const tmpCol = new THREE.Color();
    for (let m = 0; m < matrices.length; m += 1) {
      inst.setMatrixAt(m, matrices[m]);
      // Subtle per-cluster hue/value shift so foliage breaks repetition naturally
      const jitter = (rng() - 0.5) * 0.16;
      tmpCol.setRGB(
        THREE.MathUtils.clamp(1.0 + jitter * 0.9, 0.84, 1.14),
        THREE.MathUtils.clamp(1.0 + jitter, 0.86, 1.16),
        THREE.MathUtils.clamp(0.96 - jitter * 0.4, 0.80, 1.08),
      );
      inst.setColorAt(m, tmpCol);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    group.add(inst);
  }
}

/**
 * Main factory: builds one complete Kanpur road segment in local coordinates
 * z in [-length, 0], x = 0 center, surface strictly at y = 0.
 *
 * @param {object} chunk - Chunk definition ({ type, index, length, zStart, shortcut, potholes, speedBreakers, seed })
 * @param {object} assets - Asset helper module (createRoadTexture, createShopBoardTexture, loadGLB)
 * @param {'low'|'medium'|'high'} [tier='medium'] - Graphics quality preset
 * @returns {{ group: THREE.Group, dispose: () => void }}
 */
export function createRoadSegment(chunk = {}, assets = {}, tier = 'medium') {
  const normTier = normalizeTier(tier);
  const castShadows = normTier !== 'low';
  const length = Number.isFinite(chunk?.length) && chunk.length > 0 ? chunk.length : CHUNK_LENGTH;
  const type = String(chunk?.type ?? 'bazaar_wide');
  const isBridge = type === 'bridge_span' || Boolean(chunk?.isBridge);
  const isChauraha = type === 'chauraha_busy';
  const isDepot = type === 'start_depot' || Boolean(chunk?.isSpawnChunk);
  const isDrop = type === 'drop_gate' || Boolean(chunk?.isDropChunk);

  const rng = createRng(computeChunkSeed(chunk));
  const res = createTrackedResources();
  const group = new THREE.Group();
  group.name = `road_segment_${chunk?.index ?? 0}_${type}`;

  let disposed = false;

  const opts = {
    length,
    isBridge,
    isChauraha,
    isDepot,
    isDrop,
    castShadows,
    tier: normTier,
  };

  // Compute curb & footpath cutout intervals [zMin, zMax] and dedicated tree exclusion intervals
  const leftGaps = [];
  const rightGaps = [];
  const leftTreeSkipGaps = [];
  const rightTreeSkipGaps = [];
  if (isChauraha && !isBridge) {
    const cutHalf = 4.5;
    const cutZ = -length * 0.5;
    leftGaps.push([cutZ - cutHalf, cutZ + cutHalf]);
    rightGaps.push([cutZ - cutHalf, cutZ + cutHalf]);
  }
  const hasShortcutSide =
    chunk?.shortcutSide === -1
    || chunk?.shortcutSide === 1
    || chunk?.shortcutSide === 'left'
    || chunk?.shortcutSide === 'right';
  const shortcut = chunk?.shortcut
    ?? (hasShortcutSide
      ? { id: chunk.shortcutId, side: chunk.shortcutSide, width: GALI_WIDTH }
      : null);
  if (shortcut && !isBridge) {
    const scSpan = resolveShortcutSpan(shortcut, chunk, length);
    const gap = [scSpan.zMin, scSpan.zMax];
    const treeSkip = [Math.max(-length, scSpan.zMin - 2.5), Math.min(0, scSpan.zMax + 2.5)];
    if (scSpan.side < 0) {
      leftGaps.push(gap);
      leftTreeSkipGaps.push(treeSkip);
    } else {
      rightGaps.push(gap);
      rightTreeSkipGaps.push(treeSkip);
    }
  }

  // 1. Main dusty asphalt / concrete bridge surface, shoulders, lane marks, storm drains, dry leaves
  addRoadSurface(group, chunk, assets, res, rng, { ...opts, leftGaps, rightGaps });

  // 2. Curbs & footpaths OR Ganga Barrage bridge structure
  if (isBridge) {
    addBridgeStructure(group, res, rng, opts, assets);
  } else {
    addCurbsAndFootpaths(group, res, rng, { ...opts, leftGaps, rightGaps, assets });
  }

  // 3. Tang gali shortcut branch (full carved brick/cobble corridor, curb ramps, Hindi arrow board, chevrons)
  if (shortcut && !isBridge) {
    addTangGaliShortcut(group, shortcut, chunk, assets, res, opts);
  }

  // 4. Start depot / drop gate bay markings, glowing beacon ring & riveted steel truss arch
  if (isDepot) {
    addDepotOrDropGate(group, false, assets, res, opts);
  } else if (isDrop) {
    addDepotOrDropGate(group, true, assets, res, opts);
  }

  // 5. Potholes with jagged dusty rim lip & reflective rainwater puddle glint
  addPotholes(group, chunk?.potholes ?? [], chunk, res, rng, length, assets, tier);

  // 6. Curved half-cylinder speed breakers with diagonal yellow/white zebra stripes
  addSpeedBreakers(group, chunk?.speedBreakers ?? [], chunk, res, rng, length);

  // 7. Overhanging neem & peepal shade trees casting dappled shadows
  if (!isBridge && !chunk?.modelKit) {
    addShadeTrees(group, res, rng, {
      ...opts,
      leftGaps,
      rightGaps,
      leftTreeSkipGaps,
      rightTreeSkipGaps,
    });
  }

  return {
    group,
    dispose() {
      if (disposed) return;
      disposed = true;
      res.dispose();
    },
  };
}
