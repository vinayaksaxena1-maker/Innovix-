/**
 * Hero third-person Indian delivery motorcycle + articulated rider for KANPUR RUSH.
 *
 * Conventions:
 * - Forward along -Z, rear along +Z, up along +Y.
 * - Ground contact strictly at y = 0 (bottom of both tires tangent to y = 0).
 * - Only world import: the Blender-built rider (kanpur/rider.js).
 * - Distinct multi-part PBR silhouettes for:
 *     1. `splendor_desi` — orange delivery commuter w/ teal & cream stripes (hero bike)
 *     2. `pulsing_150`   — sporty crimson & gunmetal streetfighter fairing
 *     3. `ganga_cruiser` — chunky saffron-copper cruiser w/ chrome exhaust & windshield
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { loadRider } from './kanpur/rider.js';

const FONT_FAMILY = 'Noto Sans Devanagari';
const UP_AXIS = new THREE.Vector3(0, 1, 0);

// Shared cached procedural PBR micro-detail maps for bike metal, leatherette, rubber & rider fabric
let _sharedBikeDetailMaps = null;

function getSharedBikeDetailMaps() {
  if (_sharedBikeDetailMaps) return _sharedBikeDetailMaps;
  const makeTile = (size, drawFn, { repeatX = 2, repeatY = 2 } = {}) => {
    const data = new Uint8Array(size * size * 4);
    drawFn(data, size);
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  };
  let s = 4207801 >>> 0;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
  // 1) Fabric cross-hatch weave (rider jacket & denim jeans)
  const fabricBump = makeTile(128, (data, size) => {
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const warp = Math.sin(x * 1.55) * 0.5 + 0.5;
        const weft = Math.sin(y * 1.55 + (x % 4 < 2 ? 0.8 : 0)) * 0.5 + 0.5;
        const fold = Math.sin(y * 0.14) * 0.18;
        const v = Math.round(clamp(0.45 + (warp * 0.25 + weft * 0.25 - 0.25) + fold + (rand() - 0.5) * 0.12, 0, 1) * 255);
        const idx = (y * size + x) * 4;
        data[idx] = v; data[idx + 1] = v; data[idx + 2] = v; data[idx + 3] = 255;
      }
    }
  }, { repeatX: 3, repeatY: 3 });

  // 2) Brushed cast-metal micro-grain (engine block, forks, exhaust, chrome)
  const metalRough = makeTile(128, (data, size) => {
    for (let y = 0; y < size; y += 1) {
      const streak = (rand() - 0.5) * 0.08;
      for (let x = 0; x < size; x += 1) {
        const v = Math.round(clamp(0.32 + streak + (rand() - 0.5) * 0.16, 0.12, 0.62) * 255);
        const idx = (y * size + x) * 4;
        data[idx] = v; data[idx + 1] = v; data[idx + 2] = v; data[idx + 3] = 255;
      }
    }
  }, { repeatX: 2, repeatY: 2 });

  // 3) Pebbled rexine/leatherette grain (bike seat)
  const leatherBump = makeTile(128, (data, size) => {
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const cell = Math.sin(x * 0.95) * Math.cos(y * 0.95) * 0.25;
        const v = Math.round(clamp(0.5 + cell + (rand() - 0.5) * 0.35, 0, 1) * 255);
        const idx = (y * size + x) * 4;
        data[idx] = v; data[idx + 1] = v; data[idx + 2] = v; data[idx + 3] = 255;
      }
    }
  }, { repeatX: 4, repeatY: 6 });

  _sharedBikeDetailMaps = { fabricBump, metalRough, leatherBump };
  return _sharedBikeDetailMaps;
}

// ---------------------------------------------------------------------------
// Utility & CanvasTexture helpers (safe in headless Node without DOM)
// ---------------------------------------------------------------------------

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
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

function createSRGBTexture(canvas, fallbackRgba, { repeatX = 1, repeatY = 1, anisotropy = 4 } = {}) {
  if (!canvas) {
    const data = new Uint8Array(fallbackRgba);
    const tex = new THREE.DataTexture(data, 1, 1);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = repeatX > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeatY > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createLinearDataFallback(r, g, b, a = 255) {
  const tex = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1);
  tex.needsUpdate = true;
  return tex;
}

function createLicensePlateTexture(plateText = 'UP 78 KR 4201') {
  const canvas = makeCanvas(256, 112);
  if (!canvas) {
    return createSRGBTexture(null, [242, 240, 232, 255]);
  }
  const ctx = canvas.getContext('2d');

  // Reflective HSRP off-white base
  ctx.fillStyle = '#f3f1e8';
  ctx.fillRect(0, 0, 256, 112);

  // Subtle metallic sheen
  const sheen = ctx.createLinearGradient(0, 0, 0, 112);
  sheen.addColorStop(0, 'rgba(255,255,255,0.4)');
  sheen.addColorStop(1, 'rgba(180,175,160,0.22)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, 256, 112);

  // Stamped dark border
  ctx.strokeStyle = '#181a1f';
  ctx.lineWidth = 6;
  ctx.strokeRect(4, 4, 248, 104);

  // Left blue IND strip
  ctx.fillStyle = '#164e9e';
  ctx.fillRect(8, 8, 36, 96);

  // Ashoka chakra dot
  ctx.strokeStyle = '#e6eefb';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(26, 36, 8, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 13px sans-serif';
  ctx.fillText('IND', 26, 76);

  // Registration number (two clean rows authentic to Indian 2-wheeler plates)
  const parts = String(plateText).trim().split(/\s+/);
  const topLine = parts.length >= 2 ? `${parts[0]} ${parts[1]}` : 'UP 78';
  const botLine = parts.length >= 4 ? `${parts[2]} ${parts[3]}` : parts.slice(2).join(' ') || 'KR 4201';

  ctx.fillStyle = '#111318';
  ctx.font = '800 38px sans-serif';
  ctx.fillText(topLine, 148, 37);
  ctx.font = '800 36px sans-serif';
  ctx.fillText(botLine, 148, 79);

  // Corner rivets + light road grime
  ctx.fillStyle = '#737882';
  for (const [rx, ry] of [
    [54, 18],
    [238, 18],
    [54, 94],
    [238, 94],
  ]) {
    ctx.beginPath();
    ctx.arc(rx, ry, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  return createSRGBTexture(canvas, [242, 240, 232, 255], { anisotropy: 8 });
}

function createDeliveryBoxTexture({ baseColor = '#ff7a00', face = 'side' } = {}) {
  const canvas = makeCanvas(512, 512);
  if (!canvas) {
    return createSRGBTexture(null, [255, 122, 0, 255]);
  }
  const ctx = canvas.getContext('2d');

  // Rich bright orange base
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 512, 512);

  // Ripstop insulated nylon cross-hatch weave
  ctx.strokeStyle = 'rgba(0,0,0,0.06)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 512; i += 16) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  // Deep crimson-red angled lower band
  ctx.fillStyle = '#c81e1e';
  if (face === 'top') {
    ctx.fillRect(0, 0, 512, 74);
    ctx.fillRect(0, 438, 512, 74);
    // Zipper seam outline
    ctx.strokeStyle = '#1f2329';
    ctx.lineWidth = 12;
    ctx.strokeRect(20, 20, 472, 472);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 4;
    ctx.setLineDash([14, 10]);
    ctx.strokeRect(20, 20, 472, 472);
    ctx.setLineDash([]);
  } else {
    ctx.beginPath();
    ctx.moveTo(0, 342);
    ctx.lineTo(512, 312);
    ctx.lineTo(512, 512);
    ctx.lineTo(0, 512);
    ctx.closePath();
    ctx.fill();

    // Subtle glossy panel shading
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, 'rgba(255,255,255,0.22)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.0)');
    grad.addColorStop(1, 'rgba(40,8,0,0.26)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);
  }

  // Corner reinforced dark nylon piping
  ctx.strokeStyle = '#1f242b';
  ctx.lineWidth = 22;
  ctx.strokeRect(11, 11, 490, 490);

  // Reflective safety chevron stripe (bright yellow-lime + silver)
  if (face !== 'top') {
    const stripeY = 426;
    ctx.fillStyle = '#fde047';
    ctx.fillRect(22, stripeY, 468, 38);
    ctx.fillStyle = '#f8fafc';
    for (let x = -16; x < 512; x += 56) {
      ctx.beginPath();
      ctx.moveTo(x, stripeY + 38);
      ctx.lineTo(x + 22, stripeY);
      ctx.lineTo(x + 42, stripeY);
      ctx.lineTo(x + 20, stripeY + 38);
      ctx.closePath();
      ctx.fill();
    }
    // Trim edges around stripe
    ctx.fillStyle = '#1e2228';
    ctx.fillRect(22, stripeY - 4, 468, 4);
    ctx.fillRect(22, stripeY + 38, 468, 4);
  }

  // Brand emblem & typography
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (face === 'top') {
    ctx.fillStyle = '#1f242b';
    ctx.font = '900 58px sans-serif';
    ctx.fillText('KANPUR RUSH', 256, 224);
    ctx.fillStyle = '#fef08a';
    ctx.font = '900 56px sans-serif';
    ctx.fillText('KANPUR RUSH', 256, 219);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 44px "${FONT_FAMILY}", "Noto Sans Devanagari", sans-serif`;
    ctx.fillText('गरम डिलीवरी', 256, 300);
  } else {
    // Upper yellow lightning badge pill
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.roundRect(78, 56, 356, 62, 16);
    ctx.fill();
    ctx.strokeStyle = '#991b1b';
    ctx.lineWidth = 5;
    ctx.stroke();

    ctx.fillStyle = '#991b1b';
    ctx.font = '900 32px sans-serif';
    ctx.fillText('EXPRESS • 10 MIN', 256, 88);

    // Main bold English mark with hard drop shadow
    ctx.font = '900 66px sans-serif';
    ctx.fillStyle = 'rgba(20, 8, 2, 0.55)';
    ctx.fillText('KANPUR', 260, 184);
    ctx.fillText('RUSH', 260, 248);
    ctx.fillStyle = '#fff9ec';
    ctx.fillText('KANPUR', 256, 179);
    ctx.fillStyle = '#fde047';
    ctx.fillText('RUSH', 256, 243);

    // Hindi tagline banner
    ctx.font = `700 54px "${FONT_FAMILY}", "Noto Sans Devanagari", sans-serif`;
    ctx.fillStyle = 'rgba(18, 6, 2, 0.65)';
    ctx.fillText('गरम डिलीवरी', 259, 376);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('गरम डिलीवरी', 256, 372);

    // Stylized hot steam/flame icon dots above Hindi band
    ctx.fillStyle = '#fef08a';
    for (const sx of [64, 448]) {
      ctx.beginPath();
      ctx.arc(sx, 368, 12, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return createSRGBTexture(canvas, [255, 122, 0, 255], { anisotropy: 8 });
}

function createTankDecalTexture(profile) {
  const canvas = makeCanvas(512, 256);
  if (!canvas) {
    return createSRGBTexture(null, [32, 34, 38, 255]);
  }
  const ctx = canvas.getContext('2d');

  // Base metallic coat
  ctx.fillStyle = profile.tankColor;
  ctx.fillRect(0, 0, 512, 256);

  // Subtle top highlight / lower curvature shadow
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, 'rgba(255,255,255,0.22)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.0)');
  g.addColorStop(1, 'rgba(0,0,0,0.34)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (profile.id === 'splendor_desi') {
    // Classic red + gold sweeping commuter pin-stripes
    ctx.fillStyle = profile.stripePrimary;
    ctx.beginPath();
    ctx.moveTo(0, 140);
    ctx.lineTo(512, 92);
    ctx.lineTo(512, 134);
    ctx.lineTo(0, 176);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = profile.stripeAccent;
    ctx.beginPath();
    ctx.moveTo(0, 182);
    ctx.lineTo(512, 140);
    ctx.lineTo(512, 152);
    ctx.lineTo(0, 194);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#e5e7eb';
    ctx.font = '800 32px sans-serif';
    ctx.fillText('DESI SPLENDOR', 256, 76);
  } else if (profile.id === 'pulsing_150') {
    // Sharp aggressive streetfighter graphics
    ctx.fillStyle = profile.stripePrimary;
    ctx.beginPath();
    ctx.moveTo(30, 230);
    ctx.lineTo(290, 28);
    ctx.lineTo(440, 28);
    ctx.lineTo(200, 230);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = profile.stripeAccent;
    ctx.beginPath();
    ctx.moveTo(190, 230);
    ctx.lineTo(430, 28);
    ctx.lineTo(465, 28);
    ctx.lineTo(228, 230);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'italic 900 44px sans-serif';
    ctx.fillText('PULSING', 256, 118);
    ctx.fillStyle = '#fde047';
    ctx.font = 'italic 900 30px sans-serif';
    ctx.fillText('150R', 370, 156);
  } else if (profile.id === 'ganga_cruiser') {
    // Heritage cruiser twin gold bands + circular brass emblem
    ctx.fillStyle = profile.stripeAccent;
    ctx.fillRect(0, 48, 512, 8);
    ctx.fillRect(0, 200, 512, 8);

    ctx.fillStyle = '#2d1a0f';
    ctx.beginPath();
    ctx.arc(256, 128, 56, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = profile.stripeAccent;
    ctx.lineWidth = 6;
    ctx.stroke();

    ctx.fillStyle = profile.stripeAccent;
    ctx.font = '800 22px sans-serif';
    ctx.fillText('GANGA', 256, 118);
    ctx.fillText('CRUISER', 256, 144);
  } else {
    ctx.fillStyle = profile.stripeAccent;
    ctx.fillRect(0, 112, 512, 24);
  }

  return createSRGBTexture(canvas, [32, 34, 38, 255], { anisotropy: 4 });
}

function createTireTreadTexture() {
  const canvas = makeCanvas(256, 64);
  if (!canvas) {
    return createLinearDataFallback(32, 32, 34);
  }
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#1c1d20';
  ctx.fillRect(0, 0, 256, 64);

  // Diagonal rubber tread grooves so wheel rotation reads clearly in motion
  ctx.strokeStyle = '#0d0e10';
  ctx.lineWidth = 5;
  for (let x = -32; x < 288; x += 24) {
    ctx.beginPath();
    ctx.moveTo(x, 32);
    ctx.lineTo(x + 14, 4);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, 32);
    ctx.lineTo(x + 14, 60);
    ctx.stroke();
  }
  // Center water channel
  ctx.fillStyle = '#111214';
  ctx.fillRect(0, 30, 256, 4);
  // Subtle road dust on outer shoulders
  ctx.fillStyle = 'rgba(130, 108, 84, 0.2)';
  ctx.fillRect(0, 0, 256, 12);
  ctx.fillRect(0, 52, 256, 12);

  return createSRGBTexture(canvas, [28, 29, 32, 255], { repeatX: 4, repeatY: 1, anisotropy: 4 });
}

function createSoftRadialTexture(stops) {
  const canvas = makeCanvas(128, 128);
  if (!canvas) {
    return createSRGBTexture(null, [255, 255, 255, 180]);
  }
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  for (const [offset, color] of stops) {
    grad.addColorStop(offset, color);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return createSRGBTexture(canvas, [255, 255, 255, 180], { anisotropy: 1 });
}

function createBeamFadeTexture() {
  const canvas = makeCanvas(64, 128);
  if (!canvas) {
    // Soft fallback (single-pixel dim transparent tex; cone stays hidden by default in daytime anyway)
    return createSRGBTexture(null, [255, 232, 173, 0]);
  }
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 64, 128);
  // In Three.js ConeGeometry, uv.y = 1 (canvas top, y=0) is the apex and uv.y = 0 (canvas bottom, y=128) is the open rim.
  // Fade smoothly from 0.55 at apex to 0.0 well before the open lip so zero hard circular rim ever shows.
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0.0, 'rgba(255, 236, 184, 0.55)');
  grad.addColorStop(0.18, 'rgba(255, 228, 158, 0.34)');
  grad.addColorStop(0.45, 'rgba(255, 218, 134, 0.12)');
  grad.addColorStop(0.72, 'rgba(255, 210, 120, 0.0)');
  grad.addColorStop(1.0, 'rgba(255, 210, 120, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 128);
  return createSRGBTexture(canvas, [255, 232, 173, 0], { anisotropy: 1 });
}

function isDuskOrNightMood(spec, assets) {
  if (spec?.night === true || spec?.dusk === true) return true;
  if (assets?.night === true || assets?.dusk === true) return true;
  const moodCandidates = [spec?.mood, assets?.mood];
  for (const mood of moodCandidates) {
    if (!mood) continue;
    if (typeof mood === 'string') {
      const m = mood.toLowerCase();
      if (m.includes('dusk') || m.includes('night') || m.includes('sunset')) return true;
    } else if (typeof mood === 'object') {
      if (mood.night === true || mood.dusk === true) return true;
      const id = String(mood.id ?? mood.name ?? '').toLowerCase();
      if (id.includes('dusk') || id.includes('night') || id.includes('sunset')) return true;
    }
  }
  return false;
}

/**
 * Safely merges static single-material meshes inside `targetGroup` (stopping at any
 * object in `stopGroups` and skipping objects in `skipObjects`) grouped by
 * (material.uuid, castShadow, receiveShadow). Preserves exact transforms, materials,
 * and silhouettes while slashing draw calls dramatically.
 */
function mergeStaticSubtree(
  targetGroup,
  trackGeo,
  { stopGroups = new Set(), skipObjects = new Set(), mergeAcrossShadows = false } = {},
) {
  targetGroup.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(targetGroup.matrixWorld).invert();
  const relMat = new THREE.Matrix4();

  const buckets = new Map();
  const toRemove = [];

  function visit(node, isRoot) {
    if (!isRoot && (stopGroups.has(node) || skipObjects.has(node))) return;
    if (node.isMesh && !node.isInstancedMesh && !skipObjects.has(node)) {
      const mat = node.material;
      if (mat && !Array.isArray(mat) && node.geometry?.attributes?.position) {
        const key = mergeAcrossShadows
          ? mat.uuid
          : `${mat.uuid}|${node.castShadow ? 1 : 0}|${node.receiveShadow ? 1 : 0}`;
        let bucket = buckets.get(key);
        if (!bucket) {
          bucket = {
            mat,
            castShadow: Boolean(node.castShadow),
            receiveShadow: Boolean(node.receiveShadow),
            meshes: [],
          };
          buckets.set(key, bucket);
        } else if (mergeAcrossShadows) {
          bucket.castShadow = bucket.castShadow || Boolean(node.castShadow);
          bucket.receiveShadow = bucket.receiveShadow || Boolean(node.receiveShadow);
        }
        bucket.meshes.push(node);
      }
      return;
    }
    const children = node.children.slice();
    for (const child of children) {
      visit(child, false);
    }
  }

  visit(targetGroup, true);

  for (const bucket of buckets.values()) {
    if (bucket.meshes.length < 2) continue;

    const prepared = [];
    const usesUv = Boolean(
      bucket.mat.map ||
        bucket.mat.normalMap ||
        bucket.mat.roughnessMap ||
        bucket.mat.metalnessMap ||
        bucket.mat.emissiveMap ||
        bucket.mat.alphaMap,
    );
    let allHaveUv = true;
    for (const m of bucket.meshes) {
      if (!m.geometry.attributes.uv) allHaveUv = false;
    }
    const keepUv = usesUv || allHaveUv;

    let ok = true;
    for (const m of bucket.meshes) {
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      relMat.multiplyMatrices(invRoot, m.matrixWorld);
      g.applyMatrix4(relMat);
      if (!g.attributes.normal) {
        g.computeVertexNormals();
      }
      // Keep only standard position/normal/(optional uv) attributes so mergeGeometries never fails
      for (const attrName of Object.keys(g.attributes)) {
        if (attrName !== 'position' && attrName !== 'normal' && !(keepUv && attrName === 'uv')) {
          g.deleteAttribute(attrName);
        }
      }
      if (keepUv && !g.attributes.uv) {
        const count = g.attributes.position.count;
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
      }
      prepared.push(g);
    }

    let merged = null;
    try {
      merged = mergeGeometries(prepared, false);
    } catch {
      merged = null;
    }
    for (const g of prepared) g.dispose();

    if (!merged || !ok) continue;

    trackGeo(merged);
    const mergedMesh = new THREE.Mesh(merged, bucket.mat);
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    mergedMesh.name = `merged_${bucket.mat.uuid.slice(0, 6)}`;
    targetGroup.add(mergedMesh);

    for (const m of bucket.meshes) {
      toRemove.push(m);
    }
  }

  for (const m of toRemove) {
    if (m.parent) m.parent.remove(m);
  }
}

// ---------------------------------------------------------------------------
// Per-spec bike visual profiles
// ---------------------------------------------------------------------------

function getBikeProfile(spec) {
  const id = spec?.id ?? 'splendor_desi';
  const specBody = spec?.colors?.body;
  const specAccent = spec?.colors?.accent;
  const specBox = spec?.colors?.box;

  if (id === 'pulsing_150') {
    return {
      id: 'pulsing_150',
      tankColor: '#b91c24', // sporty crimson streetfighter
      frameColor: '#262c34', // gunmetal chassis & fairing
      fenderColor: '#b91c24',
      sidePanelColor: '#2e3540',
      stripePrimary: '#1f242c',
      stripeAccent: '#f1f5f9',
      wheelStyle: 'alloy',
      rimColor: '#2c323b',
      rimTapeColor: '#e11d48',
      frontRadius: 0.305,
      rearRadius: 0.305,
      frontTube: 0.056,
      rearTube: 0.068,
      wheelbase: 1.34,
      steerOffsetZ: 0.16,
      steerPivotY: 0.80,
      seatY: 0.785,
      handleWidth: 0.70,
      handleY: 0.99,
      handleZOffset: 0.06,
      pegX: 0.24,
      pegY: 0.33,
      pegZ: 0.12,
      riderLeanForward: 0.34,
      jacketColor: '#0e7490', // crisp teal sport windbreaker
      jacketAccent: '#ef4444',
      jeansColor: '#233247',
      helmetColor: '#991b1b',
      helmetStripe: '#f8fafc',
      boxColor: specBox ?? '#f97316',
      exhaustAngle: 0.36,
      exhaustScale: 0.88,
      hasFairing: true,
      hasBellyPan: true,
      hasWindshield: false,
      hasFogLamps: false,
      hasCrashGuard: true,
      headlightStyle: 'split',
    };
  }

  if (id === 'ganga_cruiser') {
    return {
      id: 'ganga_cruiser',
      tankColor: '#c2571a', // chunky saffron-copper metallic
      frameColor: '#2a221e',
      fenderColor: '#a64412',
      sidePanelColor: '#362b25',
      stripePrimary: '#9a3412',
      stripeAccent: '#f5c158',
      wheelStyle: 'chrome_spoked',
      rimColor: '#e2e6eb',
      rimTapeColor: null,
      frontRadius: 0.315,
      rearRadius: 0.295,
      frontTube: 0.060,
      rearTube: 0.078,
      wheelbase: 1.44,
      steerOffsetZ: 0.21,
      steerPivotY: 0.80,
      seatY: 0.72,
      handleWidth: 0.82,
      handleY: 1.07,
      handleZOffset: 0.16,
      pegX: 0.29,
      pegY: 0.28,
      pegZ: -0.22,
      riderLeanForward: 0.06,
      jacketColor: '#b45309', // saffron touring windbreaker
      jacketAccent: '#fef08a',
      jeansColor: '#263a54',
      helmetColor: '#3f2e21',
      helmetStripe: '#f5c158',
      boxColor: specBox ?? '#ea580c',
      exhaustAngle: 0.04,
      exhaustScale: 1.24,
      hasFairing: false,
      hasBellyPan: false,
      hasWindshield: true,
      hasFogLamps: true,
      hasCrashGuard: true,
      headlightStyle: 'cruiser',
    };
  }

  if (id !== 'splendor_desi') {
    // Graceful fallback for custom unknown bike specs
    return {
      id,
      tankColor: specBody ?? '#181a1f',
      frameColor: '#2b2f36',
      fenderColor: specBody ?? '#1d2026',
      sidePanelColor: '#22262c',
      stripePrimary: specAccent ?? '#b91c1c',
      stripeAccent: specAccent ?? '#facc15',
      wheelStyle: 'spoked',
      rimColor: '#cfd5dc',
      rimTapeColor: null,
      frontRadius: 0.295,
      rearRadius: 0.295,
      frontTube: 0.048,
      rearTube: 0.054,
      wheelbase: 1.28,
      steerOffsetZ: 0.15,
      steerPivotY: 0.78,
      seatY: 0.77,
      handleWidth: 0.72,
      handleY: 1.02,
      handleZOffset: 0.09,
      pegX: 0.24,
      pegY: 0.30,
      pegZ: 0.04,
      riderLeanForward: 0.18,
      jacketColor: '#d49b28',
      jacketAccent: '#0f766e',
      jeansColor: '#2c4361',
      helmetColor: '#242830',
      helmetStripe: specAccent ?? '#ef4444',
      boxColor: specBox ?? '#ff7a00',
      exhaustAngle: 0.10,
      exhaustScale: 1.0,
      hasFairing: false,
      hasBellyPan: false,
      hasWindshield: false,
      hasFogLamps: false,
      hasCrashGuard: true,
      headlightStyle: 'round',
    };
  }

  // Splendor Desi hero bike: orange with teal/cream stripes (these colours show only until the GLB loads)
  return {
    id: 'splendor_desi',
    tankColor: '#f26a12',
    frameColor: '#262a31',
    fenderColor: '#f26a12',
    sidePanelColor: '#f26a12',
    stripePrimary: specBody ?? '#b91c1c',
    stripeAccent: specAccent ?? '#facc15',
    wheelStyle: 'spoked',
    rimColor: '#d5dbe2',
    rimTapeColor: null,
    frontRadius: 0.295,
    rearRadius: 0.295,
    frontTube: 0.048,
    rearTube: 0.054,
    wheelbase: 1.28,
    steerOffsetZ: 0.15,
    steerPivotY: 0.78,
    seatY: 0.77,
    handleWidth: 0.72,
    handleY: 1.02,
    handleZOffset: 0.09,
    pegX: 0.20,
    pegY: 0.30,
    pegZ: 0.13,
    riderLeanForward: 0.18,
    jacketColor: '#d49b28', // authentic mustard Indian commuter windbreaker
    jacketAccent: '#0f766e',
    jeansColor: '#2c4361',
    helmetColor: '#22262e',
    helmetStripe: '#dc2626',
    boxColor: specBox ?? '#ff7a00',
    exhaustAngle: 0.11,
    exhaustScale: 1.0,
    hasFairing: false,
    hasBellyPan: false,
    hasWindshield: false,
    hasFogLamps: false,
    hasCrashGuard: true,
    headlightStyle: 'round',
  };
}

/**
 * GLB bike models. `grip` is relative to the `motorcycle_steering` node and `tip` (exhaust) to the
 * model root, both in model space (+X left, +Z forward) before scaling.
 */
const BIKE_MODELS = Object.freeze({
  // Built in Blender from tools/blender/hero_bike.py; carries its own delivery box and paint.
  splendor_desi: Object.freeze({
    url: './models/kanpur/hero_bike.glb',
    grip: [0.30, 0.169, -0.108],
    tip: [-0.1725, 0.412, -0.995],
    tail: [0, 0.795, -1.036],
    plate: [0, 0.625, -1.075],
    hasBox: true,
    rider: true, // Bablu, modelled on this bike
  }),
  default: Object.freeze({
    url: './models/grab3d/motorcycle.glb',
    grip: [0.35, 0.195, -0.18],
    tip: [-0.20, 0.34, -0.96],
    hasBox: false,
  }),
});

export function getBikeModelUrl(bikeId) {
  return (BIKE_MODELS[bikeId] ?? BIKE_MODELS.default).url;
}

// ---------------------------------------------------------------------------
// Main exported factory
// ---------------------------------------------------------------------------

export function createBike(spec = {}, assets = null) {
  const profile = getBikeProfile(spec);
  const frontAxleZ = -profile.wheelbase * 0.5;
  const rearAxleZ = profile.wheelbase * 0.5;
  const steerPivotZ = frontAxleZ + profile.steerOffsetZ;

  // Resource tracking so dispose() cleanly frees ONLY resources created here
  const trackedGeos = new Set();
  const trackedMats = new Set();
  const trackedTexs = new Set();

  function trackGeo(geo) {
    trackedGeos.add(geo);
    return geo;
  }
  function trackMat(mat) {
    trackedMats.add(mat);
    return mat;
  }
  function trackTex(tex) {
    trackedTexs.add(tex);
    return tex;
  }

  function makeMesh(geo, mat, { cast = true, receive = true, name = '' } = {}) {
    const mesh = new THREE.Mesh(trackGeo(geo), mat);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    if (name) mesh.name = name;
    return mesh;
  }

  const _tmpDir = new THREE.Vector3();

  // Optional unit-cylinder geometry shared by frame tubes & limbs (scaled per segment)
  const unitCylGeo = trackGeo(new THREE.CylinderGeometry(1, 1, 1, 10));
  function addTube(parent, a, b, radius, mat, { cast = true } = {}) {
    const m = new THREE.Mesh(unitCylGeo, mat);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    m.position.set((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, (a.z + b.z) * 0.5);
    _tmpDir.set(dx / Math.max(len, 1e-5), dy / Math.max(len, 1e-5), dz / Math.max(len, 1e-5));
    m.quaternion.setFromUnitVectors(UP_AXIS, _tmpDir);
    m.scale.set(radius, Math.max(len, 0.001), radius);
    m.castShadow = cast;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  // Textures (all SRGB color textures via CanvasTexture with safe Node fallback)
  const tireTex = trackTex(createTireTreadTexture());
  const plateTex = trackTex(createLicensePlateTexture('UP 78 KR 4201'));
  const boxSideTex = trackTex(createDeliveryBoxTexture({ baseColor: profile.boxColor, face: 'side' }));
  const boxTopTex = trackTex(createDeliveryBoxTexture({ baseColor: profile.boxColor, face: 'top' }));
  const tankTex = trackTex(createTankDecalTexture(profile));
  const smokeTex = trackTex(
    createSoftRadialTexture([
      [0, 'rgba(220,214,205,0.68)'],
      [0.45, 'rgba(182,174,162,0.34)'],
      [1, 'rgba(150,142,132,0)'],
    ]),
  );
  const brakeFlareTex = trackTex(
    createSoftRadialTexture([
      [0, 'rgba(255,140,120,1)'],
      [0.25, 'rgba(255,32,20,0.82)'],
      [0.65, 'rgba(220,0,0,0.22)'],
      [1, 'rgba(180,0,0,0)'],
    ]),
  );
  const headFlareTex = trackTex(
    createSoftRadialTexture([
      [0, 'rgba(255,252,235,1)'],
      [0.3, 'rgba(255,234,175,0.72)'],
      [0.7, 'rgba(255,212,130,0.18)'],
      [1, 'rgba(255,200,100,0)'],
    ]),
  );
  const headBeamFadeTex = trackTex(createBeamFadeTexture());
  const nitroSpriteTex = trackTex(
    createSoftRadialTexture([
      [0, 'rgba(220,248,255,1)'],
      [0.35, 'rgba(56,189,248,0.85)'],
      [0.72, 'rgba(249,115,22,0.45)'],
      [1, 'rgba(249,115,22,0)'],
    ]),
  );

  // Materials (PBR calibrated for golden-hour ACESFilmicToneMapping + surface imperfection maps)
  const detailMaps = getSharedBikeDetailMaps();
  const rubberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x26282c,
      map: tireTex,
      bumpMap: tireTex,
      bumpScale: 0.018,
      roughness: 0.92,
      metalness: 0.03,
      envMapIntensity: 0.55,
    }),
  );
  const gripRubberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1a1b1d,
      bumpMap: detailMaps.leatherBump,
      bumpScale: 0.008,
      roughness: 0.92,
      metalness: 0.02,
      envMapIntensity: 0.5,
    }),
  );
  const chromeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xebeff4,
      roughness: 0.14,
      metalness: 0.95,
      envMapIntensity: 1.65,
    }),
  );
  const steelMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x828b96,
      roughnessMap: detailMaps.metalRough,
      roughness: 0.92,
      metalness: 0.84,
      envMapIntensity: 1.25,
    }),
  );
  const engineMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: profile.id === 'pulsing_150' ? 0x3b414a : 0x9fa8b2,
      roughnessMap: detailMaps.metalRough,
      bumpMap: detailMaps.metalRough,
      bumpScale: 0.008,
      roughness: 1.0,
      metalness: 0.78,
      envMapIntensity: 1.18,
    }),
  );
  const darkMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: profile.frameColor,
      roughness: 0.42,
      metalness: 0.65,
      envMapIntensity: 1.05,
    }),
  );
  const brakeDiscMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc2cad3,
      roughnessMap: detailMaps.metalRough,
      roughness: 0.82,
      metalness: 0.90,
      envMapIntensity: 1.38,
    }),
  );
  const caliperMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: profile.id === 'pulsing_150' ? 0xc81e1e : 0xb48a2c,
      roughness: 0.30,
      metalness: 0.62,
      envMapIntensity: 1.18,
    }),
  );
  const paintBodyMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: profile.tankColor,
      roughness: 0.31,
      metalness: 0.04,
      clearcoat: 0.62,
      clearcoatRoughness: 0.22,
      envMapIntensity: 1.0,
    }),
  );
  const tankDecalMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: tankTex,
      roughness: 0.34,
      metalness: 0.03,
      clearcoat: 0.58,
      clearcoatRoughness: 0.22,
      envMapIntensity: 0.95,
    }),
  );
  const fenderMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: profile.fenderColor,
      roughness: 0.33,
      metalness: 0.03,
      clearcoat: 0.58,
      clearcoatRoughness: 0.22,
      envMapIntensity: 0.95,
    }),
  );
  const sidePanelMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: profile.sidePanelColor,
      roughness: 0.38,
      metalness: 0.03,
      clearcoat: 0.46,
      clearcoatRoughness: 0.24,
      envMapIntensity: 0.85,
    }),
  );
  const stripeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: profile.stripePrimary,
      roughness: 0.42,
      metalness: 0.02,
    }),
  );
  const accentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: profile.stripeAccent,
      roughness: 0.4,
      metalness: 0.02,
    }),
  );
  const seatMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: profile.id === 'ganga_cruiser' ? 0x3f2719 : 0x1d1f23,
      bumpMap: detailMaps.leatherBump,
      bumpScale: 0.012,
      roughness: 0.82,
      metalness: 0.0,
      envMapIntensity: 0.78,
    }),
  );
  const rimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: profile.rimColor,
      roughness: profile.wheelStyle === 'alloy' ? 0.28 : 0.15,
      metalness: 0.90,
      envMapIntensity: 1.45,
    }),
  );
  const exhaustHeatMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: profile.id === 'pulsing_150' ? 0x262b33 : 0xdde2e8,
      roughness: profile.id === 'pulsing_150' ? 0.42 : 0.16,
      metalness: 0.88,
    }),
  );
  const amberIndicatorMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.1,
    }),
  );
  const headlightLensMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfff8e2,
      emissive: 0xffe4a0,
      emissiveIntensity: 2.6,
      roughness: 0.12,
      metalness: 0.1,
    }),
  );
  const tailLightMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xff2a2a,
      emissive: 0xef1a1a,
      emissiveIntensity: 2.1,
      roughness: 0.20,
      metalness: 0.08,
    }),
  );
  const headBeamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      map: headBeamFadeTex,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
  const mirrorGlassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xdbeafe,
      roughness: 0.1,
      metalness: 0.96,
    }),
  );
  const windshieldMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xddeeff,
      transparent: true,
      opacity: 0.32,
      roughness: 0.1,
      metalness: 0.05,
      clearcoat: 1.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const plateMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: plateTex,
      roughness: 0.42,
      metalness: 0.35,
    }),
  );
  const boxSideMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: boxSideTex,
      roughness: 0.54,
      metalness: 0.04,
    }),
  );
  const boxTopMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: boxTopTex,
      roughness: 0.52,
      metalness: 0.04,
    }),
  );
  const boxBottomMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x22262b,
      roughness: 0.78,
      metalness: 0.06,
    }),
  );
  const strapMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1e2024,
      roughness: 0.85,
      metalness: 0.04,
    }),
  );
  const reflectiveStripeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      emissive: 0xeab308,
      emissiveIntensity: 0.25,
      roughness: 0.28,
      metalness: 0.35,
    }),
  );

  // Rider materials
  const jacketMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: profile.jacketColor,
      bumpMap: detailMaps.fabricBump,
      bumpScale: 0.014,
      roughness: 0.88,
      metalness: 0.02,
      envMapIntensity: 0.55,
    }),
  );
  const jacketAccentMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: profile.jacketAccent,
      roughness: 0.78,
      metalness: 0.03,
    }),
  );
  const jeansMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: profile.jeansColor,
      bumpMap: detailMaps.fabricBump,
      bumpScale: 0.016,
      roughness: 0.94,
      metalness: 0.02,
      envMapIntensity: 0.48,
    }),
  );
  const bootMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x261d17,
      roughness: 0.68,
      metalness: 0.08,
    }),
  );
  const gloveMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1b1e23,
      roughness: 0.76,
      metalness: 0.05,
    }),
  );
  const skinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xa06d4a,
      roughness: 0.72,
      metalness: 0.02,
    }),
  );
  const helmetMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: profile.helmetColor,
      roughness: 0.16,
      metalness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.55,
    }),
  );
  const helmetStripeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: profile.helmetStripe,
      roughness: 0.28,
      metalness: 0.25,
    }),
  );
  const visorMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x141b26,
      roughness: 0.06,
      metalness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.4,
    }),
  );

  // Subtle shared reference check (we intentionally do not dispose caller assets)
  void assets;

  // -------------------------------------------------------------------------
  // Root hierarchy
  // -------------------------------------------------------------------------
  const group = new THREE.Group();
  group.name = `bike:${profile.id}`;

  const leanPivot = new THREE.Group();
  leanPivot.name = 'bike_lean_pivot';
  group.add(leanPivot);

  const chassisPivot = new THREE.Group();
  chassisPivot.name = 'bike_chassis_pivot';
  leanPivot.add(chassisPivot);

  // -------------------------------------------------------------------------
  // Helper: Build detailed wheel (exact outer radius === outerR!)
  // -------------------------------------------------------------------------
  function buildWheel(outerR, tubeR, { isFront = false } = {}) {
    const wheelGroup = new THREE.Group();
    wheelGroup.name = isFront ? 'wheel_front_spin' : 'wheel_rear_spin';

    const majorR = outerR - tubeR;
    const tireGeo = new THREE.TorusGeometry(majorR, tubeR, 14, 30);
    tireGeo.rotateY(Math.PI / 2);
    const tire = makeMesh(tireGeo, rubberMat, { name: isFront ? 'front_tire' : 'rear_tire' });
    wheelGroup.add(tire);

    // Metallic rim band inside tire bead
    const rimOuterR = majorR - tubeR * 0.56;
    const rimGeo = new THREE.TorusGeometry(rimOuterR, 0.015, 8, 28);
    rimGeo.rotateY(Math.PI / 2);
    wheelGroup.add(makeMesh(rimGeo, profile.wheelStyle === 'alloy' ? rimMat : chromeMat, { cast: false }));

    // Sport rim tape ring on alloy wheels
    if (profile.rimTapeColor) {
      const tapeMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: profile.rimTapeColor,
          roughness: 0.35,
          metalness: 0.25,
        }),
      );
      for (const side of [-1, 1]) {
        const tapeGeo = new THREE.TorusGeometry(rimOuterR + 0.008, 0.004, 6, 28);
        tapeGeo.rotateY(Math.PI / 2);
        const tape = makeMesh(tapeGeo, tapeMat, { cast: false });
        tape.position.x = side * 0.016;
        wheelGroup.add(tape);
      }
    }

    // Central axle hub
    const hubWidth = isFront ? 0.11 : 0.14;
    const hubGeo = new THREE.CylinderGeometry(0.052, 0.052, hubWidth, 14);
    hubGeo.rotateZ(Math.PI / 2);
    wheelGroup.add(makeMesh(hubGeo, profile.wheelStyle === 'alloy' ? darkMetalMat : chromeMat, { cast: false }));

    // Spokes or sculpted 5-spoke split alloy
    if (profile.wheelStyle === 'alloy') {
      const spokeLen = rimOuterR - 0.04;
      for (let i = 0; i < 5; i += 1) {
        const baseAngle = (Math.PI * 2 * i) / 5;
        for (const split of [-0.11, 0.11]) {
          const a = baseAngle + split;
          const spokeGeo = new THREE.BoxGeometry(0.018, spokeLen, 0.022);
          const spoke = makeMesh(spokeGeo, rimMat, { cast: false });
          const rMid = 0.042 + spokeLen * 0.5;
          spoke.position.set(0, Math.cos(a) * rMid, Math.sin(a) * rMid);
          spoke.rotation.x = -a;
          wheelGroup.add(spoke);
        }
      }
    } else {
      const spokeCount = profile.wheelStyle === 'chrome_spoked' ? 18 : 16;
      const spokeGeo = new THREE.CylinderGeometry(0.0032, 0.0032, rimOuterR * 0.96, 4);
      for (let i = 0; i < spokeCount; i += 1) {
        const a = (Math.PI * 2 * i) / spokeCount;
        const spoke = makeMesh(spokeGeo, chromeMat, { cast: false });
        const flangeX = (i % 2 === 0 ? 1 : -1) * 0.028;
        const rMid = rimOuterR * 0.5;
        spoke.position.set(flangeX * 0.5, Math.cos(a) * rMid, Math.sin(a) * rMid);
        spoke.rotation.x = -a;
        spoke.rotation.z = flangeX > 0 ? -0.09 : 0.09;
        wheelGroup.add(spoke);
      }
    }

    // Brake disc (front disc always, rear disc on pulsing/cruiser, drum on classic splendor)
    if (isFront || profile.id !== 'splendor_desi') {
      const discR = isFront ? (profile.id === 'pulsing_150' ? 0.155 : 0.135) : 0.115;
      const discGeo = new THREE.CylinderGeometry(discR, discR, 0.008, 22);
      discGeo.rotateZ(Math.PI / 2);
      const disc = makeMesh(discGeo, brakeDiscMat, { cast: false });
      disc.position.x = isFront ? 0.064 : -0.072;
      wheelGroup.add(disc);
      // Inner carrier spider
      const carrierGeo = new THREE.CylinderGeometry(discR * 0.55, discR * 0.55, 0.011, 10);
      carrierGeo.rotateZ(Math.PI / 2);
      const carrier = makeMesh(carrierGeo, darkMetalMat, { cast: false });
      carrier.position.x = isFront ? 0.064 : -0.072;
      wheelGroup.add(carrier);
    } else {
      // Classic rear drum brake plate
      const drumGeo = new THREE.CylinderGeometry(0.088, 0.088, 0.042, 16);
      drumGeo.rotateZ(Math.PI / 2);
      const drum = makeMesh(drumGeo, engineMat, { cast: false });
      drum.position.x = -0.068;
      wheelGroup.add(drum);
    }

    // Rear sprocket on left side
    if (!isFront) {
      const sprGeo = new THREE.CylinderGeometry(0.115, 0.115, 0.010, 18);
      sprGeo.rotateZ(Math.PI / 2);
      const spr = makeMesh(sprGeo, steelMat, { cast: false });
      spr.position.x = -0.086;
      wheelGroup.add(spr);
    }

    return wheelGroup;
  }

  // -------------------------------------------------------------------------
  // Rear wheel (unsprung under leanPivot so bottom stays strictly at y = 0!)
  // -------------------------------------------------------------------------
  const rearWheelMount = new THREE.Group();
  rearWheelMount.name = 'rear_wheel_mount';
  rearWheelMount.position.set(0, profile.rearRadius, rearAxleZ);
  leanPivot.add(rearWheelMount);

  const rearWheelSpin = buildWheel(profile.rearRadius, profile.rearTube, { isFront: false });
  rearWheelMount.add(rearWheelSpin);

  // Swingarm arms connecting frame pivot to rear axle
  const swingPivot = new THREE.Vector3(0, 0.34, 0.12);
  for (const side of [-1, 1]) {
    const start = new THREE.Vector3(side * 0.105, swingPivot.y, swingPivot.z);
    const end = new THREE.Vector3(side * 0.11, profile.rearRadius, rearAxleZ);
    addTube(chassisPivot, start, end, 0.020, darkMetalMat);
    // Axle nut
    const nutGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.025, 6);
    nutGeo.rotateZ(Math.PI / 2);
    const nut = makeMesh(nutGeo, chromeMat, { cast: false });
    nut.position.set(side * 0.125, profile.rearRadius, rearAxleZ);
    chassisPivot.add(nut);

    // Dual rear coiled shock absorbers
    const shockTop = new THREE.Vector3(side * 0.122, 0.68, rearAxleZ - 0.14);
    const shockBot = new THREE.Vector3(side * 0.122, profile.rearRadius + 0.03, rearAxleZ - 0.02);
    addTube(chassisPivot, shockBot, shockTop, 0.014, chromeMat);
    // Spring coils
    for (let c = 0; c < 6; c += 1) {
      const t = 0.25 + (c / 6) * 0.56;
      const coilGeo = new THREE.TorusGeometry(0.024, 0.0055, 6, 12);
      const coil = makeMesh(coilGeo, profile.id === 'pulsing_150' ? caliperMat : chromeMat, { cast: false });
      coil.position.lerpVectors(shockBot, shockTop, t);
      coil.rotation.x = Math.PI / 2 - 0.22;
      chassisPivot.add(coil);
    }
  }

  // Chain guard on left side
  const chainGeo = new THREE.BoxGeometry(0.036, 0.095, rearAxleZ - 0.12);
  const chainGuard = makeMesh(chainGeo, darkMetalMat);
  chainGuard.position.set(-0.105, 0.34, (rearAxleZ + 0.12) * 0.5);
  chainGuard.rotation.x = -0.05;
  chassisPivot.add(chainGuard);

  // Rear curved mudguard / fender
  const rearFenderGeo = new THREE.CylinderGeometry(
    profile.rearRadius + 0.036,
    profile.rearRadius + 0.036,
    profile.rearTube * 2.15,
    18,
    1,
    true,
    Math.PI * 0.06,
    Math.PI * 0.72,
  );
  rearFenderGeo.rotateZ(Math.PI / 2);
  rearFenderGeo.rotateY(Math.PI);
  const rearFender = makeMesh(rearFenderGeo, fenderMat);
  rearFender.position.set(0, profile.rearRadius, rearAxleZ);
  chassisPivot.add(rearFender);
  // Subtle underside thickness strip (tail flap)
  const flapGeo = new THREE.BoxGeometry(profile.rearTube * 2.0, 0.18, 0.022);
  const rearFlap = makeMesh(flapGeo, gripRubberMat);
  rearFlap.position.set(0, profile.rearRadius + 0.04, rearAxleZ + profile.rearRadius + 0.045);
  rearFlap.rotation.x = -0.35;
  chassisPivot.add(rearFlap);

  // -------------------------------------------------------------------------
  // Tubular steel chassis frame & sculpted engine block
  // -------------------------------------------------------------------------
  const headstockTop = new THREE.Vector3(0, profile.steerPivotY - 0.02, steerPivotZ);
  const headstockBot = new THREE.Vector3(0, profile.steerPivotY - 0.16, steerPivotZ + 0.04);
  addTube(chassisPivot, headstockBot, headstockTop, 0.028, darkMetalMat);

  // Main spine tube & twin cradle downtubes
  addTube(chassisPivot, headstockTop, new THREE.Vector3(0, profile.seatY - 0.09, 0.18), 0.022, darkMetalMat);
  for (const side of [-1, 1]) {
    addTube(
      chassisPivot,
      headstockBot,
      new THREE.Vector3(side * 0.075, 0.27, frontAxleZ + 0.34),
      0.018,
      darkMetalMat,
    );
    addTube(
      chassisPivot,
      new THREE.Vector3(side * 0.075, 0.27, frontAxleZ + 0.34),
      new THREE.Vector3(side * 0.095, 0.27, 0.12),
      0.018,
      darkMetalMat,
    );
    // Rear subframe rail supporting seat + carrier rack
    addTube(
      chassisPivot,
      new THREE.Vector3(side * 0.10, profile.seatY - 0.08, 0.10),
      new THREE.Vector3(side * 0.11, profile.seatY - 0.06, rearAxleZ + 0.18),
      0.016,
      darkMetalMat,
    );
  }

  // Engine crankcase + cylinder + cooling fins
  const crankGeo = new THREE.BoxGeometry(0.24, 0.20, 0.32);
  const crank = makeMesh(crankGeo, engineMat);
  crank.position.set(0, 0.32, -0.05);
  chassisPivot.add(crank);

  // Rounded clutch / stator side covers
  for (const side of [-1, 1]) {
    const coverGeo = new THREE.CylinderGeometry(0.088, 0.092, 0.048, 16);
    coverGeo.rotateZ(Math.PI / 2);
    const cover = makeMesh(coverGeo, side === 1 ? engineMat : darkMetalMat);
    cover.position.set(side * 0.125, 0.30, -0.04);
    chassisPivot.add(cover);
  }

  // Finned engine cylinder tilted forward
  const cylGroup = new THREE.Group();
  cylGroup.position.set(0, 0.44, -0.14);
  cylGroup.rotation.x = profile.id === 'ganga_cruiser' ? 0.08 : 0.24;
  chassisPivot.add(cylGroup);

  const cylCore = makeMesh(new THREE.BoxGeometry(0.16, 0.20, 0.15), darkMetalMat);
  cylGroup.add(cylCore);
  for (let f = 0; f < 6; f += 1) {
    const fin = makeMesh(new THREE.BoxGeometry(0.21, 0.012, 0.18), engineMat, { cast: false });
    fin.position.y = -0.065 + f * 0.028;
    cylGroup.add(fin);
  }
  const headCap = makeMesh(new THREE.BoxGeometry(0.18, 0.055, 0.16), chromeMat);
  headCap.position.y = 0.12;
  cylGroup.add(headCap);

  // Footpegs (rider)
  for (const side of [-1, 1]) {
    addTube(
      chassisPivot,
      new THREE.Vector3(side * 0.11, profile.pegY, profile.pegZ),
      new THREE.Vector3(side * profile.pegX, profile.pegY, profile.pegZ),
      0.014,
      gripRubberMat,
    );
  }

  // Steel crash guard / leg guard (iconic Indian commuter & cruiser detail)
  if (profile.hasCrashGuard) {
    const guardW = profile.id === 'ganga_cruiser' ? 0.34 : 0.28;
    const guardZ = frontAxleZ + 0.30;
    for (const side of [-1, 1]) {
      const barTop = new THREE.Vector3(side * guardW, 0.56, guardZ);
      const barBot = new THREE.Vector3(side * (guardW - 0.04), 0.33, guardZ + 0.04);
      addTube(chassisPivot, new THREE.Vector3(0, 0.54, guardZ + 0.02), barTop, 0.015, chromeMat);
      addTube(chassisPivot, barTop, barBot, 0.015, chromeMat);
      addTube(chassisPivot, barBot, new THREE.Vector3(0, 0.33, guardZ + 0.05), 0.015, chromeMat);
      if (profile.hasFogLamps) {
        const pod = makeMesh(new THREE.CylinderGeometry(0.036, 0.028, 0.055, 12), chromeMat);
        pod.rotation.x = Math.PI / 2;
        pod.position.set(side * (guardW - 0.06), 0.51, guardZ - 0.02);
        chassisPivot.add(pod);
        const fogLens = makeMesh(new THREE.CircleGeometry(0.030, 12), headlightLensMat, { cast: false });
        fogLens.rotation.y = Math.PI;
        fogLens.position.set(side * (guardW - 0.06), 0.51, guardZ - 0.049);
        chassisPivot.add(fogLens);
      }
    }
  }

  // Sporty belly pan on streetfighter
  if (profile.hasBellyPan) {
    const pan = makeMesh(new THREE.BoxGeometry(0.24, 0.09, 0.36), paintBodyMat);
    pan.position.set(0, 0.22, -0.10);
    pan.rotation.x = -0.14;
    chassisPivot.add(pan);
    const panTrim = makeMesh(new THREE.BoxGeometry(0.25, 0.024, 0.26), accentMat, { cast: false });
    panTrim.position.set(0, 0.20, -0.10);
    panTrim.rotation.x = -0.14;
    chassisPivot.add(panTrim);
  }

  // -------------------------------------------------------------------------
  // Chrome Exhaust Header + Muffler + Exhaust Tip Anchor
  // -------------------------------------------------------------------------
  const exhaustStart = new THREE.Vector3(0.09, 0.42, -0.20);
  const exhaustElbow = new THREE.Vector3(0.16, 0.24, -0.10);
  const exhaustMid = new THREE.Vector3(0.19, 0.24, 0.22);
  addTube(chassisPivot, exhaustStart, exhaustElbow, 0.020, chromeMat);
  addTube(chassisPivot, exhaustElbow, exhaustMid, 0.020, chromeMat);

  const mufflerLen = 0.60 * profile.exhaustScale;
  const mufflerGroup = new THREE.Group();
  mufflerGroup.position.copy(exhaustMid);
  mufflerGroup.rotation.x = -profile.exhaustAngle;
  chassisPivot.add(mufflerGroup);

  const mufflerGeo = new THREE.CylinderGeometry(
    profile.id === 'ganga_cruiser' ? 0.048 : 0.044,
    0.030,
    mufflerLen,
    14,
  );
  mufflerGeo.rotateX(Math.PI / 2);
  const muffler = makeMesh(mufflerGeo, exhaustHeatMat);
  muffler.position.set(0, 0, mufflerLen * 0.5);
  mufflerGroup.add(muffler);

  // Gleaming chrome heat-shield on side of muffler
  const shieldGeo = new THREE.BoxGeometry(0.016, 0.056, mufflerLen * 0.62);
  const shield = makeMesh(shieldGeo, chromeMat, { cast: false });
  shield.position.set(0.044, 0.008, mufflerLen * 0.48);
  mufflerGroup.add(shield);

  // Dark exhaust tip hole
  const tipRingGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.04, 12);
  tipRingGeo.rotateX(Math.PI / 2);
  const tipRing = makeMesh(tipRingGeo, gripRubberMat, { cast: false });
  tipRing.position.set(0, 0, mufflerLen + 0.01);
  mufflerGroup.add(tipRing);

  const exhaustTipAnchor = new THREE.Object3D();
  exhaustTipAnchor.position.set(0, 0, mufflerLen + 0.03);
  mufflerGroup.add(exhaustTipAnchor);

  // -------------------------------------------------------------------------
  // Sculpted Fuel Tank (clearcoat PBR + CanvasTexture side badge) & Side Panels
  // -------------------------------------------------------------------------
  const tankGroup = new THREE.Group();
  const tankY = profile.id === 'ganga_cruiser' ? 0.78 : 0.80;
  const tankZ = -0.17;
  tankGroup.position.set(0, tankY, tankZ);
  chassisPivot.add(tankGroup);

  const tankW = profile.id === 'ganga_cruiser' ? 0.36 : profile.id === 'pulsing_150' ? 0.34 : 0.27;
  const tankH = profile.id === 'ganga_cruiser' ? 0.23 : 0.22;
  const tankL = profile.id === 'ganga_cruiser' ? 0.58 : 0.54;

  // Main sculpted teardrop tank shell
  const tankBodyGeo = new THREE.SphereGeometry(0.5, 22, 16);
  tankBodyGeo.scale(tankW, tankH, tankL);
  const tankMesh = makeMesh(tankBodyGeo, paintBodyMat, { name: 'fuel_tank' });
  tankMesh.rotation.x = profile.id === 'ganga_cruiser' ? 0.14 : 0.08;
  tankGroup.add(tankMesh);

  // Flat-ish top ridge/fuel cap
  const capGeo = new THREE.CylinderGeometry(0.036, 0.040, 0.018, 12);
  const fuelCap = makeMesh(capGeo, chromeMat, { cast: false });
  fuelCap.position.set(0, tankH * 0.48, -0.02);
  tankGroup.add(fuelCap);

  // Side decal graphic plates curved slightly along tank flanks
  for (const side of [-1, 1]) {
    const decalGeo = new THREE.PlaneGeometry(tankL * 0.76, tankH * 0.68);
    const decal = makeMesh(decalGeo, tankDecalMat, { cast: false });
    decal.position.set(side * (tankW * 0.49), 0.01, 0.0);
    decal.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    tankGroup.add(decal);
  }

  // Aggressive forward tank air shrouds for sporty pulsing_150
  if (profile.hasFairing) {
    for (const side of [-1, 1]) {
      const shroudGeo = new THREE.BoxGeometry(0.042, 0.19, 0.30);
      const shroud = makeMesh(shroudGeo, paintBodyMat);
      shroud.position.set(side * 0.185, -0.03, -0.18);
      shroud.rotation.y = side * -0.16;
      shroud.rotation.x = 0.24;
      tankGroup.add(shroud);

      const scoopTrim = makeMesh(new THREE.BoxGeometry(0.012, 0.04, 0.24), accentMat, { cast: false });
      scoopTrim.position.set(side * 0.205, 0.01, -0.19);
      scoopTrim.rotation.y = side * -0.16;
      scoopTrim.rotation.x = 0.24;
      tankGroup.add(scoopTrim);
    }
  } else {
    // Classic side pinstripe accents on commuter / cruiser tank
    for (const side of [-1, 1]) {
      const pinGeo = new THREE.BoxGeometry(0.012, 0.022, tankL * 0.62);
      const pin = makeMesh(pinGeo, accentMat, { cast: false });
      pin.position.set(side * (tankW * 0.50), -0.02, 0.01);
      tankGroup.add(pin);
    }
  }

  // Side utility battery panels below seat
  for (const side of [-1, 1]) {
    const panelGeo = new THREE.BoxGeometry(0.045, 0.17, 0.28);
    const panel = makeMesh(panelGeo, sidePanelMat);
    panel.position.set(side * 0.125, 0.58, 0.14);
    panel.rotation.z = side * 0.08;
    chassisPivot.add(panel);
    const pAccent = makeMesh(new THREE.BoxGeometry(0.012, 0.022, 0.20), stripeMat, { cast: false });
    pAccent.position.set(side * 0.148, 0.59, 0.14);
    chassisPivot.add(pAccent);
  }

  // Stepped rider + pillion seat
  const riderSeatW = profile.id === 'ganga_cruiser' ? 0.30 : 0.24;
  const riderSeatGeo = new THREE.CapsuleGeometry(riderSeatW * 0.34, 0.34, 6, 12);
  riderSeatGeo.rotateX(Math.PI / 2);
  riderSeatGeo.scale(1.38, 0.62, 1.0);
  const riderSeat = makeMesh(riderSeatGeo, seatMat);
  riderSeat.position.set(0, profile.seatY - 0.02, 0.24);
  chassisPivot.add(riderSeat);

  // Rear pillion seat pad slightly raised
  const pillionGeo = new THREE.BoxGeometry(riderSeatW * 0.90, 0.085, 0.30);
  const pillion = makeMesh(pillionGeo, seatMat);
  pillion.position.set(0, profile.seatY + 0.015, 0.50);
  pillion.rotation.x = profile.id === 'pulsing_150' ? -0.14 : -0.04;
  chassisPivot.add(pillion);

  // -------------------------------------------------------------------------
  // Rear Carrier Rack + Iconic Square Thermal Delivery Box (KANPUR RUSH)
  // -------------------------------------------------------------------------
  const rackZ = rearAxleZ + 0.06;
  const rackY = profile.seatY + 0.065;
  const rackFrameGeo = new THREE.BoxGeometry(0.46, 0.025, 0.44);
  const rackFrame = makeMesh(rackFrameGeo, darkMetalMat);
  rackFrame.position.set(0, rackY, rackZ);
  chassisPivot.add(rackFrame);

  // Support stays down to subframe
  for (const side of [-1, 1]) {
    addTube(
      chassisPivot,
      new THREE.Vector3(side * 0.12, profile.seatY - 0.05, rearAxleZ + 0.08),
      new THREE.Vector3(side * 0.20, rackY, rackZ + 0.12),
      0.011,
      chromeMat,
    );
  }

  const boxSizeW = 0.48;
  const boxSizeH = 0.44;
  const boxSizeD = 0.44;
  const deliveryBoxGroup = new THREE.Group();
  deliveryBoxGroup.name = 'delivery_thermal_box';
  deliveryBoxGroup.position.set(0, rackY + boxSizeH * 0.5 + 0.012, rackZ + 0.03);
  chassisPivot.add(deliveryBoxGroup);

  const boxMats = [
    boxSideMat, // +X right
    boxSideMat, // -X left
    boxTopMat, // +Y top flap
    boxBottomMat, // -Y base
    boxSideMat, // +Z back (facing chase camera!)
    boxSideMat, // -Z front
  ];
  const boxGeo = new THREE.BoxGeometry(boxSizeW, boxSizeH, boxSizeD);
  const boxMesh = makeMesh(boxGeo, boxMats, { name: 'delivery_box_mesh' });
  deliveryBoxGroup.add(boxMesh);

  // Overhanging padded top lid rim
  const lidGeo = new THREE.BoxGeometry(boxSizeW + 0.026, 0.045, boxSizeD + 0.026);
  const lidMat =
    profile.id === 'splendor_desi'
      ? stripeMat
      : trackMat(new THREE.MeshStandardMaterial({ color: 0xc81e1e, roughness: 0.52, metalness: 0.05 }));
  const lid = makeMesh(lidGeo, lidMat);
  lid.position.y = boxSizeH * 0.5 - 0.008;
  deliveryBoxGroup.add(lid);

  // Bright reflective safety corner strips on rear face
  for (const sy of [-0.14, 0.11]) {
    const refBar = makeMesh(new THREE.BoxGeometry(boxSizeW - 0.06, 0.018, 0.010), reflectiveStripeMat, {
      cast: false,
    });
    refBar.position.set(0, sy, boxSizeD * 0.5 + 0.006);
    deliveryBoxGroup.add(refBar);
  }

  // Crossed bungee/nylon mounting straps securing box to carrier rack
  for (const sx of [-0.16, 0.16]) {
    const strap = makeMesh(new THREE.BoxGeometry(0.028, boxSizeH + 0.05, boxSizeD + 0.03), gripRubberMat, {
      cast: false,
    });
    strap.position.set(sx, 0, 0);
    deliveryBoxGroup.add(strap);
  }

  // -------------------------------------------------------------------------
  // Tail-Light, Brake-Light Flare, Rear Indicators & UP-78 License Plate
  // -------------------------------------------------------------------------
  const tailZ = rearAxleZ + 0.25;
  const tailY = profile.seatY - 0.05;
  const tailHousing = makeMesh(new THREE.BoxGeometry(0.18, 0.075, 0.065), darkMetalMat);
  tailHousing.position.set(0, tailY, tailZ);
  chassisPivot.add(tailHousing);

  const tailLens = makeMesh(new THREE.BoxGeometry(0.15, 0.052, 0.022), tailLightMat, { cast: false });
  tailLens.position.set(0, tailY, tailZ + 0.036);
  chassisPivot.add(tailLens);

  const brakeFlareMat = trackMat(
    new THREE.SpriteMaterial({
      map: brakeFlareTex,
      color: 0xff3b30,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const brakeFlare = new THREE.Sprite(brakeFlareMat);
  brakeFlare.position.set(0, tailY, tailZ + 0.09);
  brakeFlare.scale.set(0.32, 0.22, 1);
  chassisPivot.add(brakeFlare);

  // Rear turn indicators
  for (const side of [-1, 1]) {
    addTube(
      chassisPivot,
      new THREE.Vector3(side * 0.085, tailY - 0.01, tailZ - 0.01),
      new THREE.Vector3(side * 0.145, tailY - 0.01, tailZ - 0.01),
      0.008,
      gripRubberMat,
      { cast: false },
    );
    const ind = makeMesh(new THREE.BoxGeometry(0.038, 0.030, 0.030), amberIndicatorMat, { cast: false });
    ind.position.set(side * 0.16, tailY - 0.01, tailZ - 0.01);
    chassisPivot.add(ind);
  }

  // UP-78 KR 4201 Kanpur License Plate directly under tail-light
  const plateGeo = new THREE.BoxGeometry(0.24, 0.105, 0.012);
  const plateMesh = makeMesh(
    plateGeo,
    [
      darkMetalMat,
      darkMetalMat,
      darkMetalMat,
      darkMetalMat,
      plateMat, // +Z rear facing camera!
      darkMetalMat,
    ],
    { cast: false },
  );
  plateMesh.position.set(0, tailY - 0.125, tailZ + 0.045);
  plateMesh.rotation.x = -0.22;
  chassisPivot.add(plateMesh);

  // -------------------------------------------------------------------------
  // Front Steering Assembly (forks, front wheel, fender, headlight, bars, mirrors)
  // -------------------------------------------------------------------------
  const steeringPivot = new THREE.Group();
  steeringPivot.name = 'steering_pivot';
  steeringPivot.position.set(0, profile.steerPivotY, steerPivotZ);
  chassisPivot.add(steeringPivot);

  const steeringYaw = new THREE.Group();
  steeringYaw.name = 'steering_yaw';
  steeringPivot.add(steeringYaw);

  // Exact local coordinates of front axle relative to steeringPivot so bottom touches y = 0!
  const localAxleY = profile.frontRadius - profile.steerPivotY;
  const localAxleZ = -profile.steerOffsetZ;

  // Triple clamps
  const clampGeo = new THREE.BoxGeometry(0.24, 0.030, 0.085);
  const upperClamp = makeMesh(clampGeo, darkMetalMat);
  upperClamp.position.set(0, 0.06, -0.01);
  steeringYaw.add(upperClamp);
  const lowerClamp = makeMesh(clampGeo, darkMetalMat);
  lowerClamp.position.set(0, -0.10, 0.02);
  steeringYaw.add(lowerClamp);

  // Twin telescopic front forks (upper chrome stanchion + lower dark/silver slider)
  for (const side of [-1, 1]) {
    const topFork = new THREE.Vector3(side * 0.095, 0.06, -0.01);
    const midFork = new THREE.Vector3(
      side * 0.095,
      THREE.MathUtils.lerp(0.06, localAxleY, 0.56),
      THREE.MathUtils.lerp(-0.01, localAxleZ, 0.56),
    );
    const botFork = new THREE.Vector3(side * 0.095, localAxleY, localAxleZ);
    addTube(steeringYaw, midFork, topFork, 0.018, chromeMat);
    addTube(steeringYaw, botFork, midFork, 0.024, profile.id === 'ganga_cruiser' ? chromeMat : engineMat);
  }

  // Front caliper mounted behind front right fork leg
  const caliper = makeMesh(new THREE.BoxGeometry(0.034, 0.065, 0.052), caliperMat, { cast: false });
  caliper.position.set(0.072, localAxleY + 0.06, localAxleZ + 0.11);
  steeringYaw.add(caliper);

  // Front wheel spin group (unsprung under leanPivot so bottom stays strictly at y = 0!)
  const frontWheelYaw = new THREE.Group();
  frontWheelYaw.name = 'front_wheel_yaw';
  frontWheelYaw.position.set(0, profile.frontRadius, frontAxleZ);
  leanPivot.add(frontWheelYaw);

  const frontWheelSpin = buildWheel(profile.frontRadius, profile.frontTube, { isFront: true });
  frontWheelYaw.add(frontWheelSpin);

  // Front sculpted mudguard / fender
  const frontFenderGeo = new THREE.CylinderGeometry(
    profile.frontRadius + 0.032,
    profile.frontRadius + 0.032,
    profile.frontTube * 2.1,
    18,
    1,
    true,
    Math.PI * 0.14,
    Math.PI * 0.68,
  );
  frontFenderGeo.rotateZ(Math.PI / 2);
  frontFenderGeo.rotateY(Math.PI * 0.96);
  const frontFender = makeMesh(frontFenderGeo, fenderMat);
  frontFender.position.set(0, localAxleY, localAxleZ);
  steeringYaw.add(frontFender);

  // Headlight Cowl / Nacelle + Lens + Glow + Beam Cone
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.05, -0.14);
  steeringYaw.add(headGroup);

  if (profile.headlightStyle === 'split') {
    // Aggressive streetfighter bikini fairing & split-DRL headlight cowl
    const cowl = makeMesh(new THREE.BoxGeometry(0.24, 0.18, 0.18), paintBodyMat);
    cowl.rotation.x = 0.22;
    headGroup.add(cowl);
    const visorCap = makeMesh(new THREE.BoxGeometry(0.21, 0.12, 0.06), visorMat, { cast: false });
    visorCap.position.set(0, 0.11, 0.02);
    visorCap.rotation.x = -0.35;
    headGroup.add(visorCap);
    // Main lens + twin LED brows
    const lens = makeMesh(new THREE.BoxGeometry(0.17, 0.085, 0.025), headlightLensMat, { cast: false });
    lens.position.set(0, -0.01, -0.095);
    headGroup.add(lens);
    for (const side of [-1, 1]) {
      const drl = makeMesh(new THREE.BoxGeometry(0.065, 0.014, 0.02), headlightLensMat, { cast: false });
      drl.position.set(side * 0.065, 0.052, -0.095);
      drl.rotation.z = side * -0.25;
      headGroup.add(drl);
    }
  } else {
    // Classic round chrome-ringed headlight (Splendor / larger nacelle for Ganga Cruiser)
    const r = profile.headlightStyle === 'cruiser' ? 0.11 : 0.092;
    const housingGeo = new THREE.CylinderGeometry(r * 0.92, r * 0.65, 0.14, 18);
    housingGeo.rotateX(Math.PI / 2);
    const housing = makeMesh(housingGeo, profile.headlightStyle === 'cruiser' ? chromeMat : paintBodyMat);
    headGroup.add(housing);

    const bezelGeo = new THREE.TorusGeometry(r * 0.94, 0.014, 8, 22);
    const bezel = makeMesh(bezelGeo, chromeMat, { cast: false });
    bezel.position.z = -0.072;
    headGroup.add(bezel);

    const lensGeo = new THREE.CircleGeometry(r * 0.88, 20);
    lensGeo.rotateY(Math.PI);
    const lens = makeMesh(lensGeo, headlightLensMat, { cast: false });
    lens.position.z = -0.075;
    headGroup.add(lens);

    if (profile.id === 'splendor_desi') {
      // Iconic small black Splendor visor brow above round headlight
      const brow = makeMesh(new THREE.BoxGeometry(0.20, 0.10, 0.08), paintBodyMat);
      brow.position.set(0, 0.09, 0.01);
      brow.rotation.x = -0.4;
      headGroup.add(brow);
    }
  }

  // Tall clear touring windshield for Ganga Cruiser
  if (profile.hasWindshield) {
    const wsGeo = new THREE.CylinderGeometry(0.24, 0.27, 0.42, 16, 1, true, Math.PI * 0.68, Math.PI * 0.64);
    const ws = makeMesh(wsGeo, windshieldMat, { cast: false });
    ws.position.set(0, 0.28, 0.16);
    ws.rotation.x = -0.22;
    headGroup.add(ws);
    // Chrome windshield mounting stays
    for (const side of [-1, 1]) {
      addTube(
        headGroup,
        new THREE.Vector3(side * 0.12, 0.05, 0.0),
        new THREE.Vector3(side * 0.16, 0.20, -0.04),
        0.008,
        chromeMat,
        { cast: false },
      );
    }
  }

  // Front turn indicators
  for (const side of [-1, 1]) {
    const ind = makeMesh(new THREE.BoxGeometry(0.040, 0.030, 0.032), amberIndicatorMat, { cast: false });
    ind.position.set(side * 0.165, -0.02, -0.01);
    headGroup.add(ind);
  }

  // Headlight flare sprite + subtle volumetric additive beam cone facing -Z
  const headFlareMat = trackMat(
    new THREE.SpriteMaterial({
      map: headFlareTex,
      color: 0xffe6a3,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const headFlare = new THREE.Sprite(headFlareMat);
  headFlare.position.set(0, 0, -0.14);
  headFlare.scale.set(0.42, 0.42, 1);
  headGroup.add(headFlare);

  const beamLen = 4.6;
  const beamGeo = new THREE.ConeGeometry(0.92, beamLen, 16, 1, true);
  beamGeo.translate(0, -beamLen * 0.5, 0);
  beamGeo.rotateX(Math.PI * 0.5 - 0.14); // projects forward down -Z and angled downward onto road
  const headBeam = makeMesh(beamGeo, headBeamMat, { cast: false, receive: false, name: 'headlight_beam' });
  headBeam.position.set(0, -0.02, -0.10);
  headGroup.add(headBeam);

  // Instrument cluster / speedometer pods
  const meter = makeMesh(new THREE.BoxGeometry(0.16, 0.055, 0.085), darkMetalMat);
  meter.position.set(0, 0.125, -0.04);
  meter.rotation.x = 0.55;
  steeringYaw.add(meter);

  // Handlebars, grips, levers & mirrors
  const barLocalY = profile.handleY - profile.steerPivotY;
  const barLocalZ = profile.handleZOffset;
  const halfBar = profile.handleWidth * 0.5;

  // Risers
  for (const side of [-1, 1]) {
    addTube(
      steeringYaw,
      new THREE.Vector3(side * 0.055, 0.06, -0.005),
      new THREE.Vector3(side * 0.075, barLocalY - 0.03, barLocalZ * 0.35),
      0.012,
      chromeMat,
    );
  }
  // Center crossbar
  addTube(
    steeringYaw,
    new THREE.Vector3(-halfBar * 0.42, barLocalY - 0.02, barLocalZ * 0.45),
    new THREE.Vector3(halfBar * 0.42, barLocalY - 0.02, barLocalZ * 0.45),
    0.011,
    chromeMat,
  );

  // Left/right swept handlebar ends & grip anchors
  const gripAnchors = { left: new THREE.Object3D(), right: new THREE.Object3D() };
  for (const side of [-1, 1]) {
    const elbow = new THREE.Vector3(side * halfBar * 0.42, barLocalY - 0.02, barLocalZ * 0.45);
    const tip = new THREE.Vector3(side * halfBar, barLocalY, barLocalZ);
    addTube(steeringYaw, elbow, tip, 0.011, chromeMat);

    // Rubber grip sleeve
    const gripStart = new THREE.Vector3().lerpVectors(elbow, tip, 0.46);
    addTube(steeringYaw, gripStart, tip, 0.017, gripRubberMat);

    // Lever (clutch left / front brake right)
    const leverEnd = new THREE.Vector3(side * (halfBar - 0.03), barLocalY - 0.01, barLocalZ - 0.06);
    addTube(steeringYaw, new THREE.Vector3(side * (halfBar * 0.65), barLocalY - 0.01, barLocalZ - 0.03), leverEnd, 0.005, chromeMat, {
      cast: false,
    });

    // Rear-view mirror stalk + oval mirror housing
    const stalkBase = new THREE.Vector3(side * halfBar * 0.66, barLocalY + 0.01, barLocalZ * 0.55);
    const stalkTop = new THREE.Vector3(side * (halfBar + 0.06), barLocalY + 0.16, barLocalZ * 0.42);
    addTube(steeringYaw, stalkBase, stalkTop, 0.006, chromeMat, { cast: false });
    const mirrorHead = makeMesh(new THREE.BoxGeometry(0.11, 0.068, 0.022), darkMetalMat, { cast: false });
    mirrorHead.position.copy(stalkTop);
    mirrorHead.rotation.y = side * 0.25;
    steeringYaw.add(mirrorHead);
    const glass = makeMesh(new THREE.PlaneGeometry(0.092, 0.052), mirrorGlassMat, { cast: false });
    glass.position.set(0, 0, 0.013);
    mirrorHead.add(glass);

    const anchor = side < 0 ? gripAnchors.left : gripAnchors.right;
    anchor.position.lerpVectors(gripStart, tip, 0.52);
    steeringYaw.add(anchor);
  }

  // -------------------------------------------------------------------------
  // Articulated Indian Delivery Rider (hands connected to handlebars!)
  // -------------------------------------------------------------------------
  const riderRoot = new THREE.Group();
  riderRoot.name = 'rider_root';
  chassisPivot.add(riderRoot);

  const pelvisY = profile.seatY + 0.075;
  const pelvisZ = 0.18;

  // Pelvis / hips
  const pelvis = makeMesh(new THREE.CapsuleGeometry(0.115, 0.12, 6, 10), jeansMat);
  pelvis.rotation.z = Math.PI / 2;
  pelvis.position.set(0, pelvisY, pelvisZ);
  riderRoot.add(pelvis);

  // Legs (fixed neatly to seat hips → tank-hugging knees → boots on footpegs)
  for (const side of [-1, 1]) {
    const hip = new THREE.Vector3(side * 0.105, pelvisY - 0.01, pelvisZ - 0.02);
    const knee = new THREE.Vector3(
      side * (tankW * 0.56 + 0.055),
      profile.seatY - 0.14,
      profile.id === 'ganga_cruiser' ? -0.14 : -0.10,
    );
    const ankle = new THREE.Vector3(side * profile.pegX, profile.pegY + 0.05, profile.pegZ - 0.02);

    // Thigh
    addTube(riderRoot, hip, knee, 0.068, jeansMat);
    // Knee cap sphere
    const kneeBall = makeMesh(new THREE.SphereGeometry(0.064, 10, 8), jeansMat);
    kneeBall.position.copy(knee);
    riderRoot.add(kneeBall);
    // Shin / calf
    addTube(riderRoot, knee, ankle, 0.054, jeansMat);
    // Delivery boot resting squarely on footpeg
    const boot = makeMesh(new THREE.BoxGeometry(0.095, 0.078, 0.21), bootMat);
    boot.position.set(side * profile.pegX, profile.pegY + 0.028, profile.pegZ - 0.05);
    riderRoot.add(boot);
  }

  // Torso pivot (bobs subtly on speed/bumps & leans slightly into corners!)
  const torsoPivot = new THREE.Group();
  torsoPivot.name = 'rider_torso_pivot';
  torsoPivot.position.set(0, pelvisY + 0.03, pelvisZ);
  torsoPivot.rotation.x = -profile.riderLeanForward;
  riderRoot.add(torsoPivot);

  // Main windbreaker jacket torso
  const torsoGeo = new THREE.CapsuleGeometry(0.155, 0.28, 8, 12);
  torsoGeo.scale(1.12, 1.0, 0.78);
  const torsoMesh = makeMesh(torsoGeo, jacketMat);
  torsoMesh.position.set(0, 0.26, 0);
  torsoPivot.add(torsoMesh);

  // Windbreaker shoulder yoke & teal/red chest accent strip
  const yokeGeo = new THREE.BoxGeometry(0.36, 0.11, 0.21);
  const yoke = makeMesh(yokeGeo, jacketAccentMat);
  yoke.position.set(0, 0.40, 0);
  torsoPivot.add(yoke);

  // Subtle vertical back reflective stripe on windbreaker (visible from chase cam!)
  const backReflector = makeMesh(new THREE.BoxGeometry(0.036, 0.28, 0.015), reflectiveStripeMat, { cast: false });
  backReflector.position.set(0, 0.27, 0.125);
  torsoPivot.add(backReflector);

  // Crossed backpack/delivery harness straps on rider shoulders
  for (const side of [-1, 1]) {
    const strapBack = makeMesh(new THREE.BoxGeometry(0.036, 0.34, 0.018), strapMat, { cast: false });
    strapBack.position.set(side * 0.105, 0.28, 0.116);
    strapBack.rotation.z = side * 0.08;
    torsoPivot.add(strapBack);
    const strapFront = makeMesh(new THREE.BoxGeometry(0.036, 0.34, 0.018), strapMat, { cast: false });
    strapFront.position.set(side * 0.105, 0.28, -0.116);
    strapFront.rotation.z = side * -0.08;
    torsoPivot.add(strapFront);
  }

  // Collar
  const collar = makeMesh(new THREE.CylinderGeometry(0.072, 0.085, 0.06, 10), jacketAccentMat);
  collar.position.set(0, 0.47, 0);
  torsoPivot.add(collar);

  // Neck & articulated helmet head pivot
  const headPivot = new THREE.Group();
  headPivot.name = 'rider_head_pivot';
  headPivot.position.set(0, 0.51, 0);
  torsoPivot.add(headPivot);

  const neck = makeMesh(new THREE.CylinderGeometry(0.052, 0.058, 0.08, 10), skinMat);
  neck.position.y = 0.01;
  headPivot.add(neck);

  // Helmet shell
  const helmetShellGeo = new THREE.SphereGeometry(0.145, 18, 14);
  helmetShellGeo.scale(0.95, 1.02, 1.10);
  const helmetShell = makeMesh(helmetShellGeo, helmetMat);
  helmetShell.position.set(0, 0.12, -0.01);
  headPivot.add(helmetShell);

  // Sport racing stripe on helmet top (clearly readable from third-person chase cam!)
  const stripeArc = makeMesh(new THREE.BoxGeometry(0.042, 0.21, 0.29), helmetStripeMat, { cast: false });
  stripeArc.position.set(0, 0.165, 0.00);
  stripeArc.rotation.x = 0.12;
  headPivot.add(stripeArc);

  // Rear lower chin/neck reflector on helmet
  const helmReflector = makeMesh(new THREE.BoxGeometry(0.085, 0.018, 0.016), reflectiveStripeMat, { cast: false });
  helmReflector.position.set(0, 0.055, 0.138);
  headPivot.add(helmReflector);

  // Glossy dark curved visor
  const visorGeo = new THREE.CylinderGeometry(0.138, 0.132, 0.095, 14, 1, true, Math.PI * 0.64, Math.PI * 0.72);
  const visor = makeMesh(visorGeo, visorMat, { cast: false });
  visor.position.set(0, 0.115, -0.045);
  headPivot.add(visor);

  // Dynamic articulated arms (shoulder → flared elbow → gloved hand gripping live bar!)
  // Batched into 3 InstancedMeshes (4 cylinder segments, 2 elbows, 2 hands) for minimal draws.
  const armSegGeo = trackGeo(new THREE.CylinderGeometry(1, 1, 1, 8));
  const elbowGeo = trackGeo(new THREE.SphereGeometry(0.050, 8, 8));
  const handGeo = trackGeo(new THREE.SphereGeometry(0.044, 8, 8));

  const armSegIM = new THREE.InstancedMesh(armSegGeo, jacketMat, 4);
  armSegIM.name = 'rider_arm_segments';
  armSegIM.castShadow = true;
  armSegIM.receiveShadow = true;
  armSegIM.frustumCulled = false;
  chassisPivot.add(armSegIM);

  const elbowIM = new THREE.InstancedMesh(elbowGeo, jacketMat, 2);
  elbowIM.name = 'rider_elbows';
  elbowIM.castShadow = true;
  elbowIM.receiveShadow = true;
  elbowIM.frustumCulled = false;
  chassisPivot.add(elbowIM);

  const handIM = new THREE.InstancedMesh(handGeo, gloveMat, 2);
  handIM.name = 'rider_hands';
  handIM.castShadow = false;
  handIM.receiveShadow = true;
  handIM.frustumCulled = false;
  chassisPivot.add(handIM);

  const arms = [];
  for (let i = 0; i < 2; i += 1) {
    const side = i === 0 ? -1 : 1;
    const shoulderOffset = new THREE.Vector3(side * 0.195, 0.40, 0.0);
    const shoulderBall = makeMesh(new THREE.SphereGeometry(0.062, 8, 8), jacketAccentMat);
    shoulderBall.position.copy(shoulderOffset);
    torsoPivot.add(shoulderBall);

    arms.push({
      index: i,
      side,
      shoulderOffset,
      gripAnchor: side < 0 ? gripAnchors.left : gripAnchors.right,
    });
  }

  // Temp vectors/matrices for zero-allocation arm IK every frame
  const _shoulderPos = new THREE.Vector3();
  const _handPos = new THREE.Vector3();
  const _elbowPos = new THREE.Vector3();
  const _tmpMid = new THREE.Vector3();
  const _tmpScale = new THREE.Vector3();
  const _tmpQuat = new THREE.Quaternion();
  const _tmpMat4 = new THREE.Matrix4();
  const _identityQuat = new THREE.Quaternion();
  const _unitScale = new THREE.Vector3(1, 1, 1);
  const _armChassisInvMat = new THREE.Matrix4();

  function updateArmIK() {
    chassisPivot.updateMatrixWorld(true);
    _armChassisInvMat.copy(chassisPivot.matrixWorld).invert();
    for (const arm of arms) {
      const i = arm.index;
      // Shoulder position in chassisPivot local space
      _shoulderPos.copy(arm.shoulderOffset).applyMatrix4(torsoPivot.matrixWorld).applyMatrix4(_armChassisInvMat);
      // Live grip position in chassisPivot local space
      _handPos.set(0, 0, 0).applyMatrix4(arm.gripAnchor.matrixWorld).applyMatrix4(_armChassisInvMat);

      // Authentic wide-elbow Indian commuter/rider posture
      _elbowPos.lerpVectors(_shoulderPos, _handPos, 0.50);
      _elbowPos.x += arm.side * (profile.id === 'ganga_cruiser' ? 0.115 : 0.095);
      _elbowPos.y -= 0.065;
      _elbowPos.z += 0.04;

      // Upper arm
      const uLen = _shoulderPos.distanceTo(_elbowPos);
      _tmpMid.lerpVectors(_shoulderPos, _elbowPos, 0.5);
      _tmpDir.subVectors(_elbowPos, _shoulderPos).normalize();
      _tmpQuat.setFromUnitVectors(UP_AXIS, _tmpDir);
      _tmpScale.set(0.052, Math.max(uLen, 0.01), 0.052);
      _tmpMat4.compose(_tmpMid, _tmpQuat, _tmpScale);
      armSegIM.setMatrixAt(i * 2, _tmpMat4);

      // Elbow joint
      _tmpMat4.compose(_elbowPos, _identityQuat, _unitScale);
      elbowIM.setMatrixAt(i, _tmpMat4);

      // Forearm
      const fLen = _elbowPos.distanceTo(_handPos);
      _tmpMid.lerpVectors(_elbowPos, _handPos, 0.5);
      _tmpDir.subVectors(_handPos, _elbowPos).normalize();
      _tmpQuat.setFromUnitVectors(UP_AXIS, _tmpDir);
      _tmpScale.set(0.042, Math.max(fLen, 0.01), 0.042);
      _tmpMat4.compose(_tmpMid, _tmpQuat, _tmpScale);
      armSegIM.setMatrixAt(i * 2 + 1, _tmpMat4);

      // Gloved hand
      _tmpMat4.compose(_handPos, _identityQuat, _unitScale);
      handIM.setMatrixAt(i, _tmpMat4);
    }
    armSegIM.instanceMatrix.needsUpdate = true;
    elbowIM.instanceMatrix.needsUpdate = true;
    handIM.instanceMatrix.needsUpdate = true;
  }

  // Initial IK pass so arms are attached cleanly even before first update()
  updateArmIK();

  // -------------------------------------------------------------------------
  // Horn Sound-Wave Pulse Rings (front of headlight/horn)
  // -------------------------------------------------------------------------
  const hornWaveGroup = new THREE.Group();
  hornWaveGroup.name = 'horn_wave_group';
  hornWaveGroup.position.set(0, 0.86, frontAxleZ - 0.18);
  chassisPivot.add(hornWaveGroup);

  const hornRings = [];
  for (let i = 0; i < 3; i += 1) {
    const rMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: i === 1 ? 0xfff59d : 0xfbbf24,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const ringGeo = new THREE.TorusGeometry(0.45, 0.028, 8, 28);
    const ring = makeMesh(ringGeo, rMat, { cast: false, receive: false });
    hornWaveGroup.add(ring);
    hornRings.push({ mesh: ring, mat: rMat, delay: i * 0.11 });
  }

  // -------------------------------------------------------------------------
  // Nitro Exhaust Flame Cone + Sprite (when state.boosting is true)
  // -------------------------------------------------------------------------
  const nitroFlameGroup = new THREE.Group();
  nitroFlameGroup.name = 'nitro_flame_group';
  exhaustTipAnchor.add(nitroFlameGroup);
  nitroFlameGroup.visible = false;

  const outerFlameGeo = new THREE.ConeGeometry(0.075, 0.65, 12, 1, true);
  outerFlameGeo.translate(0, 0.325, 0);
  outerFlameGeo.rotateX(Math.PI / 2); // points along +Z behind exhaust!
  const outerFlameMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const outerFlame = makeMesh(outerFlameGeo, outerFlameMat, { cast: false, receive: false });
  nitroFlameGroup.add(outerFlame);

  const innerFlameGeo = new THREE.ConeGeometry(0.044, 0.44, 10, 1, true);
  innerFlameGeo.translate(0, 0.22, 0);
  innerFlameGeo.rotateX(Math.PI / 2);
  const innerFlameMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const innerFlame = makeMesh(innerFlameGeo, innerFlameMat, { cast: false, receive: false });
  nitroFlameGroup.add(innerFlame);

  const nitroGlowMat = trackMat(
    new THREE.SpriteMaterial({
      map: nitroSpriteTex,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const nitroGlow = new THREE.Sprite(nitroGlowMat);
  nitroGlow.position.set(0, 0, 0.14);
  nitroGlow.scale.set(0.36, 0.36, 1);
  nitroFlameGroup.add(nitroGlow);

  // -------------------------------------------------------------------------
  // Exhaust Puff Particle Pool (drifts backward cleanly with throttle/boost)
  // -------------------------------------------------------------------------
  const PUFF_COUNT = 12;
  const puffGroup = new THREE.Group();
  puffGroup.name = 'exhaust_puffs';
  chassisPivot.add(puffGroup);

  const puffs = [];
  for (let i = 0; i < PUFF_COUNT; i += 1) {
    const pMat = trackMat(
      new THREE.SpriteMaterial({
        map: smokeTex,
        color: 0xd9d2c5,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    const sprite = new THREE.Sprite(pMat);
    sprite.visible = false;
    puffGroup.add(sprite);
    puffs.push({
      sprite,
      mat: pMat,
      life: 0,
      maxLife: 0.5,
      vx: 0,
      vy: 0,
      vz: 0,
      baseScale: 0.16,
    });
  }
  let puffIndex = 0;
  let puffTimer = 0;
  const _tipLocalToChassis = new THREE.Vector3();
  const _chassisInvMat = new THREE.Matrix4();

  function spawnExhaustPuff(boosting, speed) {
    const p = puffs[puffIndex];
    puffIndex = (puffIndex + 1) % PUFF_COUNT;

    chassisPivot.updateMatrixWorld(true);
    _chassisInvMat.copy(chassisPivot.matrixWorld).invert();
    _tipLocalToChassis.set(0, 0, 0).applyMatrix4(exhaustTipAnchor.matrixWorld).applyMatrix4(_chassisInvMat);

    p.sprite.position.copy(_tipLocalToChassis);
    p.sprite.visible = true;
    p.life = 0;
    p.maxLife = boosting ? 0.38 : 0.56;
    p.baseScale = boosting ? 0.24 : 0.13 + Math.min(speed / 30, 1) * 0.08;
    p.vx = (Math.random() - 0.5) * 0.35;
    p.vy = 0.25 + Math.random() * 0.35;
    p.vz = 1.4 + Math.max(0, speed) * 0.12 + (boosting ? 2.4 : 0);
    p.mat.color.setHex(boosting ? 0xfdba74 : 0xd9d2c5);
    p.mat.opacity = boosting ? 0.55 : 0.36;
  }

  // -------------------------------------------------------------------------
  // Draw-Call Batching (merge static same-material meshes inside rigid pivots)
  // -------------------------------------------------------------------------
  // Arms move every frame; tail lens and plate are re-seated on the GLB bike
  const unmergedMeshes = new Set([armSegIM, elbowIM, handIM, tailLens, plateMesh]);
  mergeStaticSubtree(rearWheelSpin, trackGeo);
  mergeStaticSubtree(frontWheelSpin, trackGeo);
  mergeStaticSubtree(riderRoot, trackGeo, { stopGroups: new Set([torsoPivot]) });
  mergeStaticSubtree(torsoPivot, trackGeo, { stopGroups: new Set([headPivot]) });
  mergeStaticSubtree(headPivot, trackGeo);
  mergeStaticSubtree(steeringYaw, trackGeo, {
    stopGroups: new Set([gripAnchors.left, gripAnchors.right]),
    skipObjects: new Set([headBeam, headFlare]),
    mergeAcrossShadows: true,
  });
  mergeStaticSubtree(chassisPivot, trackGeo, {
    stopGroups: new Set([steeringPivot, riderRoot, hornWaveGroup, puffGroup, exhaustTipAnchor]),
    skipObjects: unmergedMeshes,
    mergeAcrossShadows: true,
  });

  // Grounded soft contact shadow blob (stays flat on road outside leanPivot)
  const contactShadowTex = trackTex(
    createSoftRadialTexture([
      [0, 'rgba(12,10,8,0.68)'],
      [0.45, 'rgba(16,13,10,0.42)'],
      [0.78, 'rgba(20,16,12,0.14)'],
      [1, 'rgba(20,16,12,0.0)'],
    ]),
  );
  const contactShadowMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  const contactShadowGeo = trackGeo(new THREE.PlaneGeometry(1.18, 2.38));
  contactShadowGeo.rotateX(-Math.PI / 2);
  const contactShadow = new THREE.Mesh(contactShadowGeo, contactShadowMat);
  contactShadow.name = 'bike_contact_shadow';
  contactShadow.position.set(0, 0.012, 0.02);
  contactShadow.renderOrder = 1;
  contactShadow.castShadow = false;
  contactShadow.receiveShadow = false;
  group.add(contactShadow);

  // -------------------------------------------------------------------------
  // Runtime Animation State
  // -------------------------------------------------------------------------
  let wheelAngle = 0;
  let currentLean = 0;
  let targetLean = 0;
  let currentSteer = 0;
  let brakeLightOn = false;
  let headlightOn = true;
  let beamEnabledInMood = isDuskOrNightMood(spec, assets);
  let hornTimer = 0;
  const HORN_DURATION = 0.62;
  let bumpOffset = 0;
  let bumpVelocity = 0;
  let elapsed = 0;
  let lastSteerRatio = 0;
  let disposed = false;

  // Exact dimensions measured from core bike + rider silhouette (excluding transient VFX cones/rings)
  group.updateMatrixWorld(true);
  const _restBox = new THREE.Box3();
  group.traverse((obj) => {
    if (
      obj.isMesh &&
      obj.name !== 'headlight_beam' &&
      obj.parent?.name !== 'horn_wave_group' &&
      obj.parent?.name !== 'nitro_flame_group'
    ) {
      _restBox.expandByObject(obj);
    }
  });
  const _restSize = new THREE.Vector3();
  _restBox.getSize(_restSize);
  const dimensions = Object.freeze({
    width: Number(_restSize.x.toFixed(3)),
    height: Number(_restSize.y.toFixed(3)),
    length: Number(_restSize.z.toFixed(3)),
  });

  function applyBrakeVisuals() {
    tailLightMat.emissiveIntensity = brakeLightOn ? 5.2 : 2.1;
    tailLightMat.color.setHex(brakeLightOn ? 0xff453a : 0xff2a2a);
    brakeFlareMat.opacity = brakeLightOn ? 0.96 : 0.42;
    brakeFlare.scale.set(brakeLightOn ? 0.72 : 0.42, brakeLightOn ? 0.48 : 0.26, 1);
  }

  function applyHeadlightVisuals() {
    headlightLensMat.emissiveIntensity = headlightOn ? 1.85 : 0.08;
    headFlareMat.opacity = headlightOn ? (beamEnabledInMood ? 0.72 : 0.34) : 0.0;
    // Keep soft feathered volumetric beam hidden in daytime/morning so zero translucent disc ever appears behind rider
    headBeam.visible = Boolean(headlightOn && beamEnabledInMood);
  }

  // Initialize default lighting state
  applyBrakeVisuals();
  applyHeadlightVisuals();

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------
  function setLean(rad) {
    if (!Number.isFinite(rad)) return;
    targetLean = clamp(rad, -0.58, 0.58);
    // Apply immediately so static poses / camera previews respond without waiting a tick
    currentLean = targetLean;
    leanPivot.rotation.z = currentLean;
  }

  function setBrakeLight(on) {
    brakeLightOn = Boolean(on);
    applyBrakeVisuals();
  }

  function setHeadlight(on, opts) {
    headlightOn = Boolean(on);
    if (opts && typeof opts === 'object') {
      if (typeof opts.dusk === 'boolean' || typeof opts.night === 'boolean') {
        beamEnabledInMood = Boolean(opts.dusk || opts.night);
      } else if (opts.mood !== undefined) {
        beamEnabledInMood = isDuskOrNightMood({ mood: opts.mood }, null);
      }
    }
    applyHeadlightVisuals();
  }

  function setHornFlash(on) {
    if (on) {
      hornTimer = HORN_DURATION;
    } else if (hornTimer > HORN_DURATION * 0.5) {
      hornTimer = HORN_DURATION * 0.35;
    }
  }

  // -------------------------------------------------------------------------
  // GLB Motorcycle Upgrade (see BIKE_MODELS; procedural bike is the safe fallback)
  // Keeps rider, arms, exhaust/horn effects, tail light & HSRP plate; the box too unless the GLB has one.
  // -------------------------------------------------------------------------
  let glbFrontWheel = null;
  let glbRearWheel = null;
  let glbSteering = null;
  let glbLoaded = false;
  let glbRider = null;

  if (assets && typeof assets.loadGLB === 'function') {
    const bikeModel = BIKE_MODELS[profile.id] ?? BIKE_MODELS.default;
    const keepOnGLB = new Set([
      riderRoot,
      armSegIM,
      elbowIM,
      handIM,
      hornWaveGroup,
      puffGroup,
      tailLens,
      brakeFlare,
      plateMesh,
    ]);
    if (!bikeModel.hasBox) {
      keepOnGLB.add(deliveryBoxGroup);
      keepOnGLB.add(tailHousing);
    }
    Promise.resolve(assets.loadGLB(getBikeModelUrl(profile.id)))
      .then((raw) => {
        if (disposed || !raw || raw.name?.startsWith('fallback:')) return;
        const model = raw;
        const targetScale = profile.wheelbase / 1.42;
        model.name = 'sculpted_motorcycle_glb';
        model.scale.setScalar(targetScale);
        model.rotation.y = Math.PI; // GLB faces +Z; game forward is -Z
        model.position.set(0, 0, -0.02 * targetScale);

        // Upgrade GLB materials to realistic automotive clearcoat + chrome + pebbled leatherette
        model.traverse((obj) => {
          if (obj.name === 'motorcycle_wheel_front') glbFrontWheel = obj;
          else if (obj.name === 'motorcycle_wheel_rear') glbRearWheel = obj;
          else if (obj.name === 'motorcycle_steering') glbSteering = obj;

          if (!obj.isMesh) return;
          obj.castShadow = true;
          obj.receiveShadow = true;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          const upgraded = mats.map((m) => {
            if (!m) return m;
            const n = String(m.name || '').toLowerCase();
            let nextMat = m;
            if (n.includes('paint_mint') || n.includes('body_pbr')) {
              nextMat = new THREE.MeshPhysicalMaterial({
                color: profile.tankColor,
                roughness: 0.34,
                metalness: 0.04,
                clearcoat: 0.62,
                clearcoatRoughness: 0.22,
                envMapIntensity: 1.0,
              });
            } else if (n.includes('metal_white')) {
              nextMat = chromeMat;
            } else if (n.includes('engine_cream')) {
              nextMat = engineMat;
            } else if (n.includes('seat_walnut')) {
              nextMat = seatMat;
            } else if (n.includes('frame_charcoal')) {
              nextMat = darkMetalMat;
            } else if (n.includes('lamp_butter')) {
              nextMat = headlightLensMat;
            } else if (n.includes('mirror_glass')) {
              nextMat = new THREE.MeshPhysicalMaterial({
                color: 0xdce4ee,
                roughness: 0.05,
                metalness: 0.98,
                clearcoat: 1.0,
                envMapIntensity: 1.8,
              });
            } else if (n.includes('tire')) {
              nextMat = rubberMat;
            }
            if (nextMat !== m && nextMat !== chromeMat && nextMat !== engineMat && nextMat !== seatMat && nextMat !== darkMetalMat && nextMat !== headlightLensMat && nextMat !== rubberMat) {
              trackMat(nextMat);
            }
            return nextMat;
          });
          obj.material = Array.isArray(obj.material) ? upgraded : upgraded[0];
        });

        // Hide procedural bike body/wheels/forks while keeping rider, box, lights & plate
        for (const child of chassisPivot.children) {
          if (!keepOnGLB.has(child)) {
            child.visible = false;
          }
        }
        rearWheelMount.visible = false;
        frontWheelYaw.visible = false;
        chassisPivot.add(model);

        // Hands follow the GLB handlebar; flame and smoke leave from the GLB exhaust
        const toChassis = ([x, y, z]) =>
          new THREE.Vector3(-x * targetScale, y * targetScale, -z * targetScale + model.position.z);
        if (glbSteering) {
          const [gx, gy, gz] = bikeModel.grip;
          // Model is turned 180 degrees, so its +X is the rider's left (-X in game space)
          glbSteering.add(gripAnchors.left, gripAnchors.right);
          gripAnchors.left.position.set(gx, gy, gz);
          gripAnchors.right.position.set(-gx, gy, gz);
        }
        chassisPivot.add(exhaustTipAnchor);
        exhaustTipAnchor.position.copy(toChassis(bikeModel.tip));
        if (bikeModel.tail) {
          tailLens.position.copy(toChassis(bikeModel.tail));
          brakeFlare.position.copy(tailLens.position);
          brakeFlare.position.z += 0.06;
        }
        if (bikeModel.plate) {
          plateMesh.position.copy(toChassis(bikeModel.plate));
          plateMesh.scale.setScalar(0.8);
        }
        updateArmIK();
        glbLoaded = true;
        if (!bikeModel.rider) return undefined;
        return loadRider().then((rider) => {
          if (disposed) return;
          model.add(rider.model);
          for (const part of [riderRoot, armSegIM, elbowIM, handIM]) part.visible = false;
          glbRider = rider;
          glbRider.update({ pivot: glbSteering.position });
        });
      })
      .catch(() => {
        // Keep procedural bike safely on any load error
      });
  }

  function update(dtRaw, state = {}) {
    if (disposed) return;
    const dt = Number.isFinite(dtRaw) ? clamp(dtRaw, 0, 0.08) : 0.016;
    elapsed += dt;

    const speed = Number.isFinite(state.speed) ? state.speed : 0;
    const speedAbs = Math.abs(speed);
    const speedNorm = clamp(speedAbs / 32, 0, 1.3);
    const grounded = state.grounded !== false;
    const boosting = Boolean(state.boosting);
    const throttle = Number.isFinite(state.throttle) ? clamp(state.throttle, 0, 1) : speedAbs > 0.5 ? 0.5 : 0;

    if (typeof state.braking === 'boolean' && state.braking !== brakeLightOn) {
      brakeLightOn = state.braking;
      applyBrakeVisuals();
    }

    // 1. Rotate wheels proportionally to ground speed (-X rolls forward along -Z)
    wheelAngle -= (speed * dt) / profile.rearRadius;
    rearWheelSpin.rotation.x = wheelAngle;
    frontWheelSpin.rotation.x = (wheelAngle * profile.rearRadius) / profile.frontRadius;
    if (glbLoaded) {
      // GLB root is rotated PI around Y, so +wheelAngle rolls forward visually
      if (glbRearWheel) glbRearWheel.rotation.x = -wheelAngle;
      if (glbFrontWheel) glbFrontWheel.rotation.x = -(wheelAngle * profile.rearRadius) / profile.frontRadius;
    }

    // 2. Smooth steering angle on front fork/bars/headlight
    const rawSteer = Number.isFinite(state.steer) ? state.steer : 0;
    lastSteerRatio = clamp(rawSteer, -1, 1);
    const targetSteerAngle = lastSteerRatio * 0.34;
    const steerAlpha = 1 - Math.exp(-14 * dt);
    currentSteer += (targetSteerAngle - currentSteer) * steerAlpha;
    steeringYaw.rotation.y = currentSteer;
    frontWheelYaw.rotation.y = currentSteer;
    if (glbLoaded && glbSteering) {
      glbSteering.rotation.y = currentSteer;
    }

    // 3. Lean smoothing if state.lean is passed directly
    if (Number.isFinite(state.lean)) {
      targetLean = clamp(state.lean, -0.58, 0.58);
      const leanAlpha = 1 - Math.exp(-11 * dt);
      currentLean += (targetLean - currentLean) * leanAlpha;
      leanPivot.rotation.z = currentLean;
    }
    contactShadow.position.x = -currentLean * 0.16;
    contactShadowMat.opacity = grounded ? 0.72 : 0.36;

    // 4. Suspension spring-damper bump bobbing + airborne droop + engine micro-vib
    if (typeof state.bump === 'number' && state.bump > 0) {
      bumpVelocity += clamp(state.bump, 0, 2) * 1.15;
    } else if (state.bump === true) {
      bumpVelocity += 0.85;
    }
    const targetSusp = grounded ? 0 : -0.045;
    const springK = 140;
    const damping = 16;
    const accel = (targetSusp - bumpOffset) * springK - bumpVelocity * damping;
    bumpVelocity += accel * dt;
    bumpOffset = clamp(bumpOffset + bumpVelocity * dt, -0.08, 0.12);

    const engineVib = Math.sin(elapsed * (28 + speedNorm * 36)) * (0.002 + throttle * 0.0025);
    const roadRipple = grounded && speedAbs > 0.5 ? Math.sin(elapsed * (9 + speedNorm * 14)) * 0.007 * speedNorm : 0;
    chassisPivot.position.y = bumpOffset + roadRipple + engineVib;
    chassisPivot.rotation.x = clamp(
      -bumpVelocity * 0.045 + (brakeLightOn && speedAbs > 1 ? -0.045 : 0) + (boosting ? 0.04 : 0),
      -0.08,
      0.08,
    );

    // 5. Rider subtle posture shift (tuck on speed/boost, bob on bumps, head looks into turn)
    const tuck = clamp(speedNorm * 0.16 + (boosting ? 0.14 : 0), 0, 0.30);
    torsoPivot.rotation.x = -(profile.riderLeanForward + tuck) - bumpOffset * 0.6;
    torsoPivot.rotation.z = currentLean * 0.28 + Math.sin(elapsed * 6.2) * 0.008 * speedNorm;
    torsoPivot.position.y = pelvisY + 0.03 - bumpOffset * 0.25 + roadRipple * 0.5;
    headPivot.rotation.y = currentSteer * 0.55;
    headPivot.rotation.x = tuck * 0.45;

    // Keep rider hands locked cleanly onto live steered handlebar grips
    if (glbRider) glbRider.update({ steer: currentSteer, pivot: glbSteering.position, tuck: tuck - bumpOffset * 0.6, lean: currentLean });
    else updateArmIK();

    // 6. Horn expanding sound-wave ring pulse
    if (hornTimer > 0) {
      hornTimer = Math.max(0, hornTimer - dt);
      const progress = 1 - hornTimer / HORN_DURATION;
      hornWaveGroup.visible = true;
      for (const hr of hornRings) {
        const localP = (progress - hr.delay) / (1 - hr.delay);
        if (localP > 0 && localP < 1) {
          hr.mesh.visible = true;
          const scale = 0.35 + localP * 2.4;
          hr.mesh.scale.set(scale, scale, 1);
          hr.mesh.position.z = -localP * 1.45;
          hr.mat.opacity = (1 - localP) * (1 - localP) * 0.92;
        } else {
          hr.mesh.visible = false;
          hr.mat.opacity = 0;
        }
      }
    } else {
      hornWaveGroup.visible = false;
    }

    // 7. Nitro exhaust flame animation
    if (boosting) {
      nitroFlameGroup.visible = true;
      const flicker = 0.85 + Math.sin(elapsed * 62) * 0.22 + Math.cos(elapsed * 37) * 0.12;
      outerFlame.scale.set(1, 1, flicker * 1.15);
      innerFlame.scale.set(1, 1, flicker * 0.95);
      nitroGlow.scale.set(0.32 * flicker, 0.32 * flicker, 1);
      nitroGlowMat.opacity = 0.72 + Math.sin(elapsed * 48) * 0.2;
    } else {
      nitroFlameGroup.visible = false;
    }

    // 8. Exhaust puff particles
    const emitRate = boosting ? 0.045 : throttle > 0.25 || speedAbs > 2 ? 0.11 : 0.24;
    puffTimer += dt;
    if (puffTimer >= emitRate && (speedAbs > 0.3 || throttle > 0.15 || boosting)) {
      puffTimer = 0;
      spawnExhaustPuff(boosting, speedAbs);
    }

    for (const p of puffs) {
      if (!p.sprite.visible) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.sprite.visible = false;
        p.mat.opacity = 0;
        continue;
      }
      const t = p.life / p.maxLife;
      p.sprite.position.x += p.vx * dt;
      p.sprite.position.y += p.vy * dt;
      p.sprite.position.z += p.vz * dt;
      const s = p.baseScale * (0.7 + t * 2.1);
      p.sprite.scale.set(s, s, 1);
      p.mat.opacity = (1 - t) * (boosting ? 0.48 : 0.32);
    }
  }

  function getDimensions() {
    return { ...dimensions };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    glbRider?.dispose();
    for (const im of [armSegIM, elbowIM, handIM]) {
      try {
        im.dispose();
      } catch {
        // Ignore already disposed
      }
    }
    for (const geo of trackedGeos) {
      try {
        geo.dispose();
      } catch {
        // Ignore already disposed
      }
    }
    trackedGeos.clear();
    for (const mat of trackedMats) {
      try {
        mat.dispose();
      } catch {
        // Ignore already disposed
      }
    }
    trackedMats.clear();
    for (const tex of trackedTexs) {
      try {
        tex.dispose();
      } catch {
        // Ignore already disposed
      }
    }
    trackedTexs.clear();
  }

  return {
    group,
    update,
    setLean,
    setBrakeLight,
    setHeadlight,
    setHornFlash,
    getDimensions,
    dispose,
  };
}
