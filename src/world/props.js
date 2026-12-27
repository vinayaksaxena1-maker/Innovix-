/**
 * Kanpur Street Props & Kenney CC0 GLB wrappers.
 *
 * Exports:
 *   createProp(type, def = {}, assets) -> { group, colliderSize: { x, y, z }, knockable, dispose() }
 *
 * Supported types:
 *   - 'sabzi_thela'  (knockable: true)
 *   - 'barricade'    (knockable: true)
 *   - 'cone'         (knockable: true)  -- Kenney city-roads/construction-cone.glb
 *   - 'chai_tapri'   (knockable: false)
 *   - 'streetlight'  (knockable: false) -- Rich procedural Indian curved pole (optional Kenney GLB)
 *   - 'bollard'      (knockable: false)
 *   - 'crate'        (knockable: true)  -- Kenney prototype/crate.glb
 *   - 'coin_pickup'  (knockable: true)  -- Kenney prototype/coin.glb
 *
 * Strict rules:
 *   - No imports from other src/world/* modules.
 *   - Safe in headless Node tests (graceful fallback when `document` or `assets` is missing).
 *   - Grounded strictly at y = 0 with castShadow/receiveShadow enabled.
 *   - Clean idempotent dispose() that NEVER disposes cached GLB base assets.
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const FONT_FAMILY = 'Noto Sans Devanagari';

export const PROP_TYPES = Object.freeze([
  'sabzi_thela',
  'barricade',
  'cone',
  'chai_tapri',
  'streetlight',
  'bollard',
  'crate',
  'coin_pickup',
]);

const KENNEY_PATHS = Object.freeze({
  cone: './models/kenney/city-roads/construction-cone.glb',
  barrier: './models/kenney/city-roads/construction-barrier.glb',
  streetlight: './models/kenney/city-roads/light-curved.glb',
  crate: './models/kenney/prototype/crate.glb',
  coin: './models/kenney/prototype/coin.glb',
});

// ---------------------------------------------------------------------------
// Internal helpers: deterministic RNG, canvas safety, disposal tracking, GLB
// ---------------------------------------------------------------------------

function makeRng(seed = 1337) {
  let s = (Number(seed) || 1337) >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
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

function createTracker() {
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  const instancedMeshes = new Set();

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
    instanced(im) {
      if (im) instancedMeshes.add(im);
      return im;
    },
    mesh(geometry, material, { cast = true, receive = true } = {}) {
      if (geometry) geometries.add(geometry);
      if (material) materials.add(material);
      const m = new THREE.Mesh(geometry, material);
      m.castShadow = cast;
      m.receiveShadow = receive;
      return m;
    },
    stdMat(params) {
      let finalParams = params;
      if (params && params.envMapIntensity === undefined) {
        const rough = params.roughness ?? 0.6;
        const metal = params.metalness ?? 0.0;
        const envMapIntensity = metal >= 0.5 || rough <= 0.28
          ? 1.2
          : rough > 0.75
            ? 0.55
            : 0.85;
        finalParams = { ...params, envMapIntensity };
      }
      const m = new THREE.MeshStandardMaterial(finalParams);
      materials.add(m);
      return m;
    },
    canvasTex(canvas, { repeatX = 1, repeatY = 1, anisotropy = 4 } = {}) {
      if (!canvas) return null;
      const t = new THREE.CanvasTexture(canvas);
      t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = repeatX > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
      t.wrapT = repeatY > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
      t.repeat.set(repeatX, repeatY);
      t.anisotropy = anisotropy;
      t.needsUpdate = true;
      textures.add(t);
      return t;
    },
    dispose() {
      for (const im of instancedMeshes) {
        try {
          im.dispose();
        } catch {
          // Ignore already disposed
        }
      }
      instancedMeshes.clear();

      for (const g of geometries) {
        try {
          g.dispose();
        } catch {
          // Ignore already disposed
        }
      }
      geometries.clear();

      for (const m of materials) {
        try {
          m.dispose();
        } catch {
          // Ignore already disposed
        }
      }
      materials.clear();

      for (const t of textures) {
        try {
          t.dispose();
        } catch {
          // Ignore already disposed
        }
      }
      textures.clear();
    },
  };
}

function enableShadows(obj, cast = true, receive = true) {
  obj.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
}

function measureBounds(obj) {
  obj.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(obj);
  const size = new THREE.Vector3();
  if (!box.isEmpty()) {
    box.getSize(size);
  }
  return { box, size };
}

function groundObject(obj, targetY = 0) {
  const { box } = measureBounds(obj);
  if (!box.isEmpty() && Number.isFinite(box.min.y)) {
    obj.position.y += targetY - box.min.y;
    obj.updateMatrixWorld(true);
  }
}

function normalizeAndGroundGLB(glb, { targetHeight, targetWidth, centerXZ = true, groundY = 0 } = {}) {
  const wrapper = new THREE.Group();
  wrapper.name = 'glb_normalized';
  wrapper.add(glb);
  enableShadows(glb, true, true);

  const { box, size } = measureBounds(glb);
  if (!box.isEmpty()) {
    let scale = 1;
    if (targetHeight && size.y > 1e-4) {
      scale = targetHeight / size.y;
    } else if (targetWidth && Math.max(size.x, size.z) > 1e-4) {
      scale = targetWidth / Math.max(size.x, size.z);
    }
    glb.scale.multiplyScalar(scale);
    glb.updateMatrixWorld(true);

    const scaled = measureBounds(glb);
    const center = new THREE.Vector3();
    scaled.box.getCenter(center);
    if (centerXZ) {
      glb.position.x -= center.x;
      glb.position.z -= center.z;
    }
    if (Number.isFinite(scaled.box.min.y)) {
      glb.position.y += groundY - scaled.box.min.y;
    }
  }
  wrapper.updateMatrixWorld(true);
  return wrapper;
}

function loadOptionalGLB(assets, path, isDisposed, onReady) {
  if (!assets || typeof assets.loadGLB !== 'function') return;
  let promise;
  try {
    promise = Promise.resolve(assets.loadGLB(path));
  } catch {
    return;
  }
  promise
    .then((glb) => {
      if (isDisposed() || !glb || typeof glb !== 'object') return;
      // Preserve our detailed procedural meshes if assets.loadGLB fell back to a bare primitive.
      if (typeof glb.name === 'string' && glb.name.startsWith('fallback:')) return;
      onReady(glb);
    })
    .catch(() => {
      // Safe non-blocking fallback: keep procedural mesh.
    });
}

function isDuskOrNightMood(def, assets) {
  if (def?.night === true || def?.dusk === true) return true;
  if (assets?.night === true || assets?.dusk === true) return true;
  for (const mood of [def?.mood, assets?.mood]) {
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

function makeVerticalFadeConeTex(tracker) {
  const canvas = makeCanvas(64, 128);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 64, 128);
  // Three.js ConeGeometry: canvas top (y=0, uv.y=1) is apex, bottom (y=128, uv.y=0) is open rim.
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0.0, 'rgba(255, 224, 148, 0.42)');
  grad.addColorStop(0.28, 'rgba(255, 206, 118, 0.20)');
  grad.addColorStop(0.62, 'rgba(255, 192, 92, 0.05)');
  grad.addColorStop(0.84, 'rgba(255, 184, 78, 0.0)');
  grad.addColorStop(1.0, 'rgba(255, 184, 78, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 128);
  return tracker.canvasTex(canvas, { anisotropy: 1 });
}

/**
 * Safely merges static single-material meshes inside `targetGroup` grouped by material
 * (and for plain opaque untextured non-emissive solid materials, grouped by PBR finish
 * with vertex colors) using BufferGeometryUtils.mergeGeometries.
 */
function isPlainSolidMergeable(mat) {
  if (!mat || !mat.isMeshStandardMaterial) return false;
  if (
    mat.map ||
    mat.normalMap ||
    mat.roughnessMap ||
    mat.metalnessMap ||
    mat.emissiveMap ||
    mat.alphaMap
  ) {
    return false;
  }
  if (mat.transparent || mat.opacity < 0.99 || mat.side !== THREE.FrontSide) return false;
  if (mat.vertexColors) return false;
  if (
    mat.emissive &&
    mat.emissiveIntensity > 0 &&
    (mat.emissive.r > 0.01 || mat.emissive.g > 0.01 || mat.emissive.b > 0.01)
  ) {
    return false;
  }
  return true;
}

function mergeStaticChildren(
  targetGroup,
  tracker,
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
        const plainFinish = isPlainSolidMergeable(mat)
          ? mat.metalness >= 0.5
            ? 'metal'
            : 'matte'
          : null;
        const baseKey = plainFinish ? `vc_${plainFinish}` : mat.uuid;
        const key = mergeAcrossShadows
          ? baseKey
          : `${baseKey}|${node.castShadow ? 1 : 0}|${node.receiveShadow ? 1 : 0}`;
        let bucket = buckets.get(key);
        if (!bucket) {
          bucket = {
            mat,
            plainFinish,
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

    // If all meshes in a plain-finish bucket already share the exact same material, avoid vertexColors.
    const firstUuid = bucket.meshes[0].material.uuid;
    const allSameMat = bucket.meshes.every((m) => m.material.uuid === firstUuid);
    const useVertexColors = Boolean(bucket.plainFinish) && !allSameMat;

    const usesUv =
      !useVertexColors &&
      Boolean(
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
    const keepUv = !useVertexColors && (usesUv || allHaveUv);

    const prepared = [];
    for (const m of bucket.meshes) {
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      relMat.multiplyMatrices(invRoot, m.matrixWorld);
      g.applyMatrix4(relMat);
      if (!g.attributes.normal) {
        g.computeVertexNormals();
      }
      for (const attrName of Object.keys(g.attributes)) {
        if (attrName !== 'position' && attrName !== 'normal' && !(keepUv && attrName === 'uv')) {
          g.deleteAttribute(attrName);
        }
      }
      if (keepUv && !g.attributes.uv) {
        const count = g.attributes.position.count;
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
      }
      if (useVertexColors) {
        const count = g.attributes.position.count;
        const c = m.material.color;
        const colors = new Float32Array(count * 3);
        for (let i = 0; i < count; i += 1) {
          colors[i * 3] = c.r;
          colors[i * 3 + 1] = c.g;
          colors[i * 3 + 2] = c.b;
        }
        g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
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
    if (!merged) continue;

    tracker.geo(merged);
    let finalMat = bucket.mat;
    if (useVertexColors) {
      const avgRough =
        bucket.meshes.reduce((acc, m) => acc + (m.material.roughness ?? 0.78), 0) /
        bucket.meshes.length;
      const avgMetal =
        bucket.meshes.reduce((acc, m) => acc + (m.material.metalness ?? 0.06), 0) /
        bucket.meshes.length;
      finalMat = tracker.stdMat({
        color: 0xffffff,
        vertexColors: true,
        roughness: bucket.plainFinish === 'metal' ? Math.max(0.22, Math.min(0.55, avgRough)) : avgRough,
        metalness: bucket.plainFinish === 'metal' ? Math.max(0.62, avgMetal) : Math.min(0.25, avgMetal),
      });
    }

    const mergedMesh = new THREE.Mesh(merged, finalMat);
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    mergedMesh.name = useVertexColors
      ? `merged_vc_${bucket.plainFinish}`
      : `merged_${bucket.mat.uuid.slice(0, 6)}`;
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
// Procedural CanvasTexture generators (SRGB, safe null fallback in Node)
// ---------------------------------------------------------------------------

function makeWeatheredWoodTex(tracker, base = '#8a5a36', dark = '#5c3a20', seed = 101) {
  const canvas = makeCanvas(256, 256);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  const rng = makeRng(seed);

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);

  // Horizontal planks & grain streaks
  const plankH = 64;
  for (let p = 0; p < 4; p += 1) {
    const py = p * plankH;
    const shade = (rng() - 0.5) * 18;
    ctx.fillStyle = `rgba(${shade > 0 ? 255 : 30}, ${shade > 0 ? 220 : 18}, ${shade > 0 ? 180 : 10}, ${Math.abs(shade) / 140})`;
    ctx.fillRect(0, py, 256, plankH);

    // Grain lines
    for (let i = 0; i < 22; i += 1) {
      const gy = py + rng() * plankH;
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(42, 24, 12, 0.25)' : 'rgba(180, 128, 82, 0.16)';
      ctx.lineWidth = 1 + rng() * 2;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(85, gy + (rng() - 0.5) * 8, 170, gy + (rng() - 0.5) * 8, 256, gy);
      ctx.stroke();
    }

    // Plank seam
    ctx.fillStyle = dark;
    ctx.fillRect(0, py + plankH - 3, 256, 3);
  }

  return tracker.canvasTex(canvas, { repeatX: 1, repeatY: 1, anisotropy: 4 });
}

function makeStripedTarpTex(tracker, colorA = '#0f766e', colorB = '#fef3c7', stripes = 8) {
  const canvas = makeCanvas(256, 256);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  const w = 256 / stripes;

  for (let i = 0; i < stripes; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? colorA : colorB;
    ctx.fillRect(i * w, 0, w + 1, 256);
  }

  // Subtle woven tarpaulin cross-hatch & sun fade
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  for (let y = 0; y < 256; y += 8) {
    ctx.fillRect(0, y, 256, 2);
  }
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, 'rgba(255,255,255,0.16)');
  grad.addColorStop(0.75, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(30,20,10,0.28)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  return tracker.canvasTex(canvas, { repeatX: 1, repeatY: 1, anisotropy: 4 });
}

function makeHazardStripeTex(tracker, c1 = '#facc15', c2 = '#171717', stripeW = 28) {
  const canvas = makeCanvas(256, 64);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = c1;
  ctx.fillRect(0, 0, 256, 64);

  ctx.fillStyle = c2;
  for (let x = -64; x < 320; x += stripeW * 2) {
    ctx.beginPath();
    ctx.moveTo(x, 64);
    ctx.lineTo(x + stripeW, 64);
    ctx.lineTo(x + stripeW + 42, 0);
    ctx.lineTo(x + 42, 0);
    ctx.closePath();
    ctx.fill();
  }
  return tracker.canvasTex(canvas, { repeatX: 2, repeatY: 1, anisotropy: 4 });
}

function makeSabziPriceCardTex(tracker, titleHi = 'ताज़ी सब्ज़ी', priceText = '₹40/kg') {
  const canvas = makeCanvas(256, 128);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');

  // Bright cardboard card
  ctx.fillStyle = '#fef3c7';
  ctx.fillRect(0, 0, 256, 128);

  // Hand-painted red double border
  ctx.strokeStyle = '#b91c1c';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 244, 116);
  ctx.strokeStyle = '#15803d';
  ctx.lineWidth = 3;
  ctx.strokeRect(14, 14, 228, 100);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 34px "${FONT_FAMILY}", sans-serif`;
  ctx.fillStyle = '#14532d';
  ctx.fillText(titleHi, 128, 48);

  ctx.fillStyle = '#dc2626';
  ctx.fillRect(34, 72, 188, 36);
  ctx.font = `700 26px "${FONT_FAMILY}", sans-serif`;
  ctx.fillStyle = '#fef08a';
  ctx.fillText(priceText, 128, 91);

  return tracker.canvasTex(canvas);
}

function makePolicePlacardTex(tracker, line1 = 'कानपुर पुलिस', line2 = 'रुको • यातायात पुलिस') {
  const canvas = makeCanvas(512, 192);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');

  // UP Police navy + yellow/red band
  ctx.fillStyle = '#fef08a';
  ctx.fillRect(0, 0, 512, 192);

  // Diagonal red/white hazard trim along top & bottom edges
  const stripH = 22;
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 0, 512, stripH);
  ctx.fillRect(0, 192 - stripH, 512, stripH);
  ctx.fillStyle = '#ffffff';
  for (let x = -24; x < 536; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, stripH);
    ctx.lineTo(x + 24, stripH);
    ctx.lineTo(x + 40, 0);
    ctx.lineTo(x + 16, 0);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(x, 192);
    ctx.lineTo(x + 24, 192);
    ctx.lineTo(x + 40, 192 - stripH);
    ctx.lineTo(x + 16, 192 - stripH);
    ctx.closePath();
    ctx.fill();
  }

  // Central UP Police royal blue plate
  ctx.fillStyle = '#1e3a8a';
  ctx.fillRect(14, 30, 484, 132);
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 4;
  ctx.strokeRect(20, 36, 472, 120);

  // Left & right badge stripes (red + navy)
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(28, 44, 14, 104);
  ctx.fillRect(470, 44, 14, 104);

  // Main Devanagari header
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 54px "${FONT_FAMILY}", sans-serif`;
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillText(line1, 259, 83);
  ctx.fillStyle = '#fde047';
  ctx.fillText(line1, 256, 80);

  // Secondary Hindi label
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(72, 114, 368, 34);
  ctx.font = `700 22px "${FONT_FAMILY}", sans-serif`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(line2, 256, 132);

  return tracker.canvasTex(canvas, { anisotropy: 8 });
}

function makeChaiSignTex(tracker) {
  const canvas = makeCanvas(512, 160);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');

  // Rich masala-chai maroon/terracotta tin board
  ctx.fillStyle = '#7c2d12';
  ctx.fillRect(0, 0, 512, 160);

  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 496, 144);
  ctx.strokeStyle = '#fed7aa';
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, 476, 124);

  // Corner marigold dots
  ctx.fillStyle = '#fb923c';
  for (const [cx, cy] of [
    [28, 28],
    [484, 28],
    [28, 132],
    [484, 132],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 6, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 50px "${FONT_FAMILY}", sans-serif`;
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillText('शर्मा चाय', 259, 63);
  ctx.fillStyle = '#fde047';
  ctx.fillText('शर्मा चाय', 256, 60);

  ctx.fillStyle = '#14532d';
  ctx.fillRect(46, 98, 420, 38);
  ctx.font = `700 24px "${FONT_FAMILY}", sans-serif`;
  ctx.fillStyle = '#fffbeb';
  ctx.fillText('स्पेशल कुल्हड़ चाय • ₹10', 256, 118);

  return tracker.canvasTex(canvas, { anisotropy: 8 });
}

function makeCrateTex(tracker) {
  const canvas = makeCanvas(256, 256);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#b7824b';
  ctx.fillRect(0, 0, 256, 256);

  // Slats
  for (let y = 0; y < 256; y += 51) {
    ctx.fillStyle = y % 102 === 0 ? '#c38c52' : '#ab7742';
    ctx.fillRect(0, y, 256, 46);
    ctx.fillStyle = '#5c3c1e';
    ctx.fillRect(0, y + 46, 256, 5);
  }

  // Diagonal brace
  ctx.save();
  ctx.strokeStyle = '#9b6a38';
  ctx.lineWidth = 26;
  ctx.beginPath();
  ctx.moveTo(22, 234);
  ctx.lineTo(234, 22);
  ctx.stroke();
  ctx.restore();

  // Outer timber frame
  ctx.strokeStyle = '#8b5a2b';
  ctx.lineWidth = 24;
  ctx.strokeRect(12, 12, 232, 232);
  ctx.strokeStyle = '#5c3c1e';
  ctx.lineWidth = 3;
  ctx.strokeRect(24, 24, 208, 208);

  // Corner nail dots
  ctx.fillStyle = '#2c2520';
  for (const [nx, ny] of [
    [14, 14],
    [242, 14],
    [14, 242],
    [242, 242],
  ]) {
    ctx.beginPath();
    ctx.arc(nx, ny, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  return tracker.canvasTex(canvas);
}

function makeRupeeCoinTex(tracker) {
  const canvas = makeCanvas(256, 256);
  if (!canvas) return null;
  const ctx = canvas.getContext('2d');

  // Rich gleaming gold base
  ctx.fillStyle = '#eab308';
  ctx.fillRect(0, 0, 256, 256);

  // Anisotropic metallic radial sheen
  const grad = ctx.createRadialGradient(96, 88, 10, 128, 128, 128);
  grad.addColorStop(0.0, '#fff7cc');
  grad.addColorStop(0.32, '#fde047');
  grad.addColorStop(0.68, '#d97706');
  grad.addColorStop(1.0, '#92400e');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(128, 128, 128, 0, Math.PI * 2);
  ctx.fill();

  // Outer milled edge ring notches
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(128, 128, 114, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#fef9c3';
  ctx.lineWidth = 4;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.arc(128, 128, 110, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Inner stamped medallion border
  ctx.strokeStyle = '#fffbeb';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(128, 128, 96, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(128, 128, 88, 0, Math.PI * 2);
  ctx.stroke();

  // Crisp stamped ₹ symbol with dark bronze bevel shadow + bright highlight
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 134px "${FONT_FAMILY}", sans-serif`;
  ctx.fillStyle = '#713f12';
  ctx.fillText('₹', 132, 138);
  ctx.fillStyle = '#fef9c3';
  ctx.fillText('₹', 127, 131);
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 2.5;
  ctx.strokeText('₹', 127, 131);

  return tracker.canvasTex(canvas, { anisotropy: 8 });
}

// ---------------------------------------------------------------------------
// Prop Builders
// ---------------------------------------------------------------------------

/**
 * 1. Iconic Indian Sabzi Thela (wooden vegetable pushcart)
 */
function buildSabziThela(group, tracker, def = {}) {
  const rng = makeRng(def.seed ?? 501);
  const palettes = [
    ['#0f766e', '#fef3c7'], // teal / cream (matches reference tile)
    ['#c2410c', '#fef08a'], // saffron / yellow
    ['#b91c1c', '#ffffff'], // crimson / white
    ['#1d4ed8', '#fef3c7'], // cobalt / cream
  ];
  const palIdx = Number.isFinite(def.variant) ? Math.abs(Math.floor(def.variant)) % palettes.length : Math.floor(rng() * palettes.length);
  const [canopyA, canopyB] = palettes[palIdx];

  const woodTex = makeWeatheredWoodTex(tracker, '#8d5b34', '#50321a', 303);
  const woodMat = tracker.stdMat({
    color: woodTex ? 0xffffff : 0x8d5b34,
    map: woodTex,
    roughness: 0.88,
    metalness: 0.04,
  });
  const darkWoodMat = tracker.stdMat({ color: 0x5c381e, roughness: 0.9, metalness: 0.04 });
  const ironMat = tracker.stdMat({ color: 0x2c3035, roughness: 0.56, metalness: 0.72 });
  const brassMat = tracker.stdMat({ color: 0xd4a238, roughness: 0.3, metalness: 0.82 });
  const burlapMat = tracker.stdMat({ color: 0x9c7b52, roughness: 0.98, metalness: 0.0 });
  const crateMat = tracker.stdMat({ color: 0xb9864c, roughness: 0.88, metalness: 0.02 });

  const wheelRadius = 0.33;
  const deckY = 0.76;
  const cartLen = 1.98;
  const cartW = 1.06;

  // --- 4 Spoked wooden/iron wheels grounded at y = 0 ---
  const wheelRimGeo = tracker.geo(new THREE.TorusGeometry(wheelRadius - 0.022, 0.022, 8, 20));
  const tyreGeo = tracker.geo(new THREE.TorusGeometry(wheelRadius - 0.008, 0.012, 6, 20));
  const hubGeo = tracker.geo(new THREE.CylinderGeometry(0.055, 0.055, 0.09, 10));
  hubGeo.rotateZ(Math.PI / 2);
  const spokeGeo = tracker.geo(new THREE.CylinderGeometry(0.013, 0.013, (wheelRadius - 0.03) * 2, 6));

  function makeWheel(x, z) {
    const w = new THREE.Group();
    w.position.set(x, wheelRadius, z);

    const rim = tracker.mesh(wheelRimGeo, darkWoodMat);
    rim.rotation.y = Math.PI / 2;
    w.add(rim);

    const ironTyre = tracker.mesh(tyreGeo, ironMat);
    ironTyre.rotation.y = Math.PI / 2;
    w.add(ironTyre);

    w.add(tracker.mesh(hubGeo, ironMat));

    for (let i = 0; i < 4; i += 1) {
      const spoke = tracker.mesh(spokeGeo, woodMat);
      spoke.rotation.x = (i * Math.PI) / 4;
      w.add(spoke);
    }
    return w;
  }

  const wheelX = cartW * 0.5 + 0.04;
  const wheelZFront = -0.62;
  const wheelZBack = 0.62;
  group.add(
    makeWheel(-wheelX, wheelZFront),
    makeWheel(wheelX, wheelZFront),
    makeWheel(-wheelX, wheelZBack),
    makeWheel(wheelX, wheelZBack),
  );

  // Axles & undercarriage struts
  const axleGeo = tracker.geo(new THREE.CylinderGeometry(0.026, 0.026, cartW + 0.18, 8));
  axleGeo.rotateZ(Math.PI / 2);
  for (const az of [wheelZFront, wheelZBack]) {
    const axle = tracker.mesh(axleGeo, ironMat);
    axle.position.set(0, wheelRadius, az);
    group.add(axle);

    for (const sx of [-0.42, 0.42]) {
      const strut = tracker.mesh(tracker.geo(new THREE.BoxGeometry(0.055, deckY - wheelRadius, 0.065)), darkWoodMat);
      strut.position.set(sx, wheelRadius + (deckY - wheelRadius) * 0.5, az);
      group.add(strut);
    }
  }

  // Chassis longitudinal beams & main plank deck
  for (const sx of [-0.42, 0.42]) {
    const beam = tracker.mesh(tracker.geo(new THREE.BoxGeometry(0.075, 0.085, cartLen + 0.18)), darkWoodMat);
    beam.position.set(sx, deckY - 0.06, 0);
    group.add(beam);
  }

  const deck = tracker.mesh(tracker.geo(new THREE.BoxGeometry(cartW, 0.065, cartLen)), woodMat);
  deck.position.set(0, deckY, 0);
  group.add(deck);

  // Side railing frame & corner posts
  const railH = 0.14;
  for (const sx of [-cartW / 2 + 0.03, cartW / 2 - 0.03]) {
    const sideRail = tracker.mesh(tracker.geo(new THREE.BoxGeometry(0.05, railH, cartLen)), woodMat);
    sideRail.position.set(sx, deckY + railH * 0.5 + 0.02, 0);
    group.add(sideRail);
  }
  for (const sz of [-cartLen / 2 + 0.03, cartLen / 2 - 0.03]) {
    const endRail = tracker.mesh(tracker.geo(new THREE.BoxGeometry(cartW, railH, 0.05)), woodMat);
    endRail.position.set(0, deckY + railH * 0.5 + 0.02, sz);
    group.add(endRail);
  }

  // Iron-sleeved push handles at rear (+Z)
  for (const sx of [-0.42, 0.42]) {
    const handleBar = tracker.mesh(tracker.geo(new THREE.CylinderGeometry(0.026, 0.026, 0.46, 8)), darkWoodMat);
    handleBar.rotation.x = Math.PI / 2 - 0.16;
    handleBar.position.set(sx, deckY + 0.04, cartLen / 2 + 0.2);
    group.add(handleBar);

    const grip = tracker.mesh(tracker.geo(new THREE.CylinderGeometry(0.032, 0.032, 0.14, 8)), ironMat);
    grip.rotation.x = Math.PI / 2 - 0.16;
    grip.position.set(sx, deckY + 0.075, cartLen / 2 + 0.39);
    group.add(grip);
  }

  // Under-deck burlap sack (bora) & metal bucket for authentic clutter
  const sack = tracker.mesh(tracker.geo(new THREE.DodecahedronGeometry(0.22, 1)), burlapMat);
  sack.scale.set(1.25, 0.8, 0.95);
  sack.position.set(-0.18, wheelRadius + 0.14, 0.04);
  group.add(sack);

  const bucket = tracker.mesh(tracker.geo(new THREE.CylinderGeometry(0.11, 0.085, 0.24, 10)), ironMat);
  bucket.position.set(0.28, wheelRadius + 0.11, -0.08);
  group.add(bucket);

  // --- Tilted wooden vegetable trays & abundant colorful produce ---
  const trayGroup = new THREE.Group();
  trayGroup.position.set(0, deckY + 0.06, 0);
  group.add(trayGroup);

  const produceMats = {
    carrot: tracker.stdMat({ color: 0xf97316, roughness: 0.56, metalness: 0.02 }),
    cauli: tracker.stdMat({ color: 0xf5f5dc, roughness: 0.78, metalness: 0.0 }),
  };

  // Collect produce transforms per shared InstancedMesh so 120+ veggies cost only 4 draws
  // and castShadow stays disabled on tiny individual produce.
  const roundEntries = []; // { matrix, color }
  const cauliMatrices = [];
  const palakEntries = []; // { matrix, color }
  const carrotMatrices = [];
  const _pos = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _euler = new THREE.Euler();
  const _scl = new THREE.Vector3();
  const _c = new THREE.Color();

  // Base transform helper converts tray-local transform into trayGroup-local matrix
  const _trayMat = new THREE.Matrix4();
  const _localMat = new THREE.Matrix4();
  function pushMatrix(out, trayObj, px, py, pz, rx, ry, rz, sx, sy, sz, colorHex = null) {
    _trayMat.compose(trayObj.position, trayObj.quaternion, trayObj.scale);
    _pos.set(px, py, pz);
    _euler.set(rx, ry, rz);
    _quat.setFromEuler(_euler);
    _scl.set(sx, sy, sz);
    _localMat.compose(_pos, _quat, _scl);
    const mat = new THREE.Matrix4().multiplyMatrices(_trayMat, _localMat);
    if (colorHex !== null) {
      out.push({ matrix: mat, color: colorHex });
    } else {
      out.push(mat);
    }
  }

  function addTrayBox(x, z, w, d, h = 0.11, tiltX = 0) {
    const t = new THREE.Group();
    t.position.set(x, h * 0.5, z);
    t.rotation.x = tiltX;
    t.updateMatrix();
    const base = tracker.mesh(tracker.geo(new THREE.BoxGeometry(w, 0.025, d)), crateMat);
    base.position.y = -h * 0.5 + 0.015;
    t.add(base);
    // Low rim walls
    for (const side of [-1, 1]) {
      const wSide = tracker.mesh(tracker.geo(new THREE.BoxGeometry(0.022, h, d)), crateMat);
      wSide.position.set(side * (w / 2 - 0.011), 0, 0);
      t.add(wSide);
      const dSide = tracker.mesh(tracker.geo(new THREE.BoxGeometry(w, h, 0.022)), crateMat);
      dSide.position.set(0, 0, side * (d / 2 - 0.011));
      t.add(dSide);
    }
    trayGroup.add(t);
    return t;
  }

  function queueRoundPile(trayObj, colorHex, count, radius, areaW, areaD, baseY, flattenY = 1, maxH = 0.16) {
    for (let i = 0; i < count; i += 1) {
      const rx = (rng() - 0.5) * areaW;
      const rz = (rng() - 0.5) * areaD;
      const distNorm = Math.min(1, Math.hypot(rx / (areaW * 0.52), rz / (areaD * 0.52)));
      const ry = baseY + (1 - distNorm * 0.72) * maxH * (0.35 + rng() * 0.65);
      const sx = radius * (0.9 + rng() * 0.25);
      const sy = radius * flattenY * (0.85 + rng() * 0.25);
      const sz = radius * (0.9 + rng() * 0.25);
      pushMatrix(roundEntries, trayObj, rx, ry, rz, 0, 0, 0, sx, sy, sz, colorHex);
    }
  }

  // Row 1 (front): Tomatoes (left) & Cauliflowers (right)
  const tTomato = addTrayBox(-0.24, -0.66, 0.48, 0.52, 0.11, -0.09);
  queueRoundPile(tTomato, 0xdc2626, 22, 0.056, 0.36, 0.38, 0.01, 0.9, 0.18);

  const tCauli = addTrayBox(0.25, -0.66, 0.46, 0.52, 0.11, -0.09);
  for (const [cx, cy, cz] of [
    [-0.1, 0.07, -0.1],
    [0.11, 0.07, -0.09],
    [-0.08, 0.07, 0.11],
    [0.1, 0.07, 0.11],
    [0.0, 0.17, 0.0],
  ]) {
    pushMatrix(palakEntries, tCauli, cx, cy - 0.02, cz, 0, 0, 0, 1.25, 0.36, 1.25, 0x15803d);
    pushMatrix(cauliMatrices, tCauli, cx, cy + 0.03, cz, 0, 0, 0, 1.05, 0.85, 1.05);
  }

  // Row 2 (middle): Onions (left) & Potatoes (right)
  const tOnion = addTrayBox(-0.24, -0.08, 0.48, 0.54, 0.11, -0.06);
  queueRoundPile(tOnion, 0x9d174d, 20, 0.055, 0.36, 0.4, 0.01, 0.78, 0.17);

  const tPotato = addTrayBox(0.25, -0.08, 0.46, 0.54, 0.11, -0.06);
  queueRoundPile(tPotato, 0xb68652, 20, 0.058, 0.35, 0.4, 0.01, 0.72, 0.16);

  // Row 3 (rear): Leafy Palak (left), Orange Carrots (right-front), Green Chillies + Limes (right-back)
  const tPalak = addTrayBox(-0.24, 0.52, 0.48, 0.56, 0.11, 0.05);
  for (let i = 0; i < 14; i += 1) {
    pushMatrix(
      palakEntries,
      tPalak,
      (rng() - 0.5) * 0.32,
      0.05 + rng() * 0.13,
      (rng() - 0.5) * 0.38,
      rng() * 0.6,
      rng() * Math.PI,
      rng() * 0.6,
      1.15,
      0.65,
      1.35,
      i % 2 === 0 ? 0x15803d : 0x22c55e,
    );
  }

  const tCarrot = addTrayBox(0.25, 0.38, 0.46, 0.36, 0.1, 0.06);
  for (let i = 0; i < 14; i += 1) {
    pushMatrix(
      carrotMatrices,
      tCarrot,
      (rng() - 0.5) * 0.14,
      0.025 + Math.floor(i / 5) * 0.04,
      -0.1 + (i % 5) * 0.052,
      0,
      (rng() - 0.5) * 0.35,
      0,
      1,
      1,
      1,
    );
  }

  const tChilli = addTrayBox(0.25, 0.72, 0.46, 0.26, 0.1, 0.08);
  queueRoundPile(tChilli, 0x4d7c0f, 14, 0.026, 0.34, 0.16, 0.015, 0.65, 0.1);
  queueRoundPile(tChilli, 0xa3e635, 8, 0.032, 0.24, 0.14, 0.03, 0.9, 0.08);

  // Build the 4 instanced produce meshes (castShadow = false on tiny veggies)
  const baseRoundR = 0.05;
  const roundGeo = tracker.geo(new THREE.SphereGeometry(baseRoundR, 8, 6));
  const roundMat = tracker.stdMat({ color: 0xffffff, roughness: 0.56, metalness: 0.02 });
  const roundIM = tracker.instanced(new THREE.InstancedMesh(roundGeo, roundMat, roundEntries.length));
  roundIM.name = 'sabzi_produce_round';
  roundIM.castShadow = false;
  roundIM.receiveShadow = true;
  const _invScale = new THREE.Matrix4().makeScale(1 / baseRoundR, 1 / baseRoundR, 1 / baseRoundR);
  const _instMat = new THREE.Matrix4();
  for (let i = 0; i < roundEntries.length; i += 1) {
    _instMat.multiplyMatrices(roundEntries[i].matrix, _invScale);
    roundIM.setMatrixAt(i, _instMat);
    roundIM.setColorAt(i, _c.setHex(roundEntries[i].color));
  }
  roundIM.instanceMatrix.needsUpdate = true;
  if (roundIM.instanceColor) roundIM.instanceColor.needsUpdate = true;
  roundIM.computeBoundingBox();
  trayGroup.add(roundIM);

  const floretGeo = tracker.geo(new THREE.DodecahedronGeometry(0.088, 1));
  const cauliIM = tracker.instanced(new THREE.InstancedMesh(floretGeo, produceMats.cauli, cauliMatrices.length));
  cauliIM.name = 'sabzi_cauliflower';
  cauliIM.castShadow = false;
  cauliIM.receiveShadow = true;
  for (let i = 0; i < cauliMatrices.length; i += 1) {
    cauliIM.setMatrixAt(i, cauliMatrices[i]);
  }
  cauliIM.instanceMatrix.needsUpdate = true;
  trayGroup.add(cauliIM);

  const bunchGeo = tracker.geo(new THREE.DodecahedronGeometry(0.085, 0));
  const palakInstMat = tracker.stdMat({ color: 0xffffff, roughness: 0.76, metalness: 0.02 });
  const palakIM = tracker.instanced(new THREE.InstancedMesh(bunchGeo, palakInstMat, palakEntries.length));
  palakIM.name = 'sabzi_palak_collars';
  palakIM.castShadow = false;
  palakIM.receiveShadow = true;
  for (let i = 0; i < palakEntries.length; i += 1) {
    palakIM.setMatrixAt(i, palakEntries[i].matrix);
    palakIM.setColorAt(i, _c.setHex(palakEntries[i].color));
  }
  palakIM.instanceMatrix.needsUpdate = true;
  if (palakIM.instanceColor) palakIM.instanceColor.needsUpdate = true;
  trayGroup.add(palakIM);

  const carrotGeo = tracker.geo(new THREE.ConeGeometry(0.028, 0.24, 6));
  carrotGeo.rotateZ(Math.PI / 2);
  const carrotIM = tracker.instanced(new THREE.InstancedMesh(carrotGeo, produceMats.carrot, carrotMatrices.length));
  carrotIM.name = 'sabzi_carrots';
  carrotIM.castShadow = false;
  carrotIM.receiveShadow = true;
  for (let i = 0; i < carrotMatrices.length; i += 1) {
    carrotIM.setMatrixAt(i, carrotMatrices[i]);
  }
  carrotIM.instanceMatrix.needsUpdate = true;
  trayGroup.add(carrotIM);

  // --- Hanging brass/iron weighing scale (tarazu) ---
  const scalePost = tracker.mesh(tracker.geo(new THREE.CylinderGeometry(0.016, 0.018, 0.76, 6)), ironMat);
  scalePost.position.set(cartW / 2 - 0.05, deckY + 0.42, 0.28);
  group.add(scalePost);

  const scaleArm = tracker.mesh(tracker.geo(new THREE.CylinderGeometry(0.012, 0.012, 0.26, 6)), ironMat);
  scaleArm.rotation.z = Math.PI / 2;
  scaleArm.position.set(cartW / 2 + 0.06, deckY + 0.78, 0.28);
  group.add(scaleArm);

  const tarazuBeam = tracker.mesh(tracker.geo(new THREE.BoxGeometry(0.32, 0.018, 0.022)), ironMat);
  tarazuBeam.position.set(cartW / 2 + 0.16, deckY + 0.68, 0.28);
  tarazuBeam.rotation.z = 0.08;
  group.add(tarazuBeam);

  const panGeo = tracker.geo(new THREE.CylinderGeometry(0.078, 0.052, 0.026, 10));
  const chainGeo = tracker.geo(new THREE.CylinderGeometry(0.004, 0.004, 0.22, 4));
  for (const offset of [-0.14, 0.14]) {
    const chain = tracker.mesh(chainGeo, ironMat, { cast: false, receive: false });
    chain.position.set(cartW / 2 + 0.16 + offset, deckY + 0.56, 0.28);
    group.add(chain);
    const pan = tracker.mesh(panGeo, brassMat, { cast: false });
    pan.position.set(cartW / 2 + 0.16 + offset, deckY + 0.45, 0.28);
    group.add(pan);
  }

  // --- Colorful striped tarpaulin umbrella canopy overhead ---
  const poleY = 2.28;
  const canopyPole = tracker.mesh(tracker.geo(new THREE.CylinderGeometry(0.028, 0.034, poleY - deckY, 8)), darkWoodMat);
  canopyPole.position.set(0, deckY + (poleY - deckY) * 0.5, 0.05);
  group.add(canopyPole);

  const tarpTex = makeStripedTarpTex(tracker, canopyA, canopyB, 10);
  const tarpMat = tracker.stdMat({
    color: tarpTex ? 0xffffff : canopyA,
    map: tarpTex,
    roughness: 0.72,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  const umbrella = tracker.mesh(tracker.geo(new THREE.ConeGeometry(1.06, 0.42, 8, 1, false)), tarpMat);
  umbrella.position.set(0, poleY + 0.02, 0.05);
  umbrella.rotation.y = Math.PI / 8;
  umbrella.rotation.x = -0.06;
  group.add(umbrella);

  // Scalloped valence trim around canopy rim
  const trimMat = tracker.stdMat({ color: canopyA, roughness: 0.65, side: THREE.DoubleSide });
  const valence = tracker.mesh(tracker.geo(new THREE.CylinderGeometry(1.05, 1.07, 0.11, 8, 1, true)), trimMat);
  valence.position.set(0, poleY - 0.23, 0.05);
  valence.rotation.y = Math.PI / 8;
  valence.rotation.x = -0.06;
  group.add(valence);

  // Brass finial tip on top of umbrella
  const finial = tracker.mesh(tracker.geo(new THREE.SphereGeometry(0.055, 8, 6)), brassMat, { cast: false });
  finial.position.set(0, poleY + 0.25, 0.035);
  group.add(finial);

  // --- Hand-painted price placard card on front rim (solid board, no z-fighting) ---
  const cardTex = makeSabziPriceCardTex(tracker, 'ताज़ी सब्ज़ी', '₹40/kg');
  const cardMat = tracker.stdMat({
    color: cardTex ? 0xffffff : 0xfef3c7,
    map: cardTex,
    roughness: 0.65,
  });
  const cardEdgeMat = tracker.stdMat({ color: 0x991b1b, roughness: 0.72 });
  const card = tracker.mesh(
    tracker.geo(new THREE.BoxGeometry(0.56, 0.28, 0.024)),
    [cardEdgeMat, cardEdgeMat, cardEdgeMat, cardEdgeMat, cardMat, cardMat],
    { cast: false },
  );
  card.position.set(0, deckY + 0.22, -cartLen / 2 - 0.025);
  group.add(card);

  // Merge all static frame/wheel/tray/scale meshes per shared material (~216 -> ~13 total draws!)
  mergeStaticChildren(group, tracker, { mergeAcrossShadows: true });

  groundObject(group, 0);
  return { knockable: true };
}

/**
 * 2. UP Police / Kanpur Traffic Police rolling steel barricade
 */
function buildBarricade(group, tracker, def = {}, assets, isDisposed) {
  const yellowMat = tracker.stdMat({ color: 0xfacc15, roughness: 0.44, metalness: 0.28 });
  const blueMat = tracker.stdMat({ color: 0x1e3a8a, roughness: 0.48, metalness: 0.24 });
  const whiteMat = tracker.stdMat({ color: 0xf3f4f6, roughness: 0.45, metalness: 0.2 });
  const steelMat = tracker.stdMat({ color: 0x4b5563, roughness: 0.42, metalness: 0.72 });
  const rubberMat = tracker.stdMat({ color: 0x18181b, roughness: 0.9, metalness: 0.05 });
  const redReflectMat = tracker.stdMat({
    color: 0xef4444,
    emissive: 0x7f1d1d,
    emissiveIntensity: 0.65,
    roughness: 0.28,
    metalness: 0.25,
  });

  const width = 2.3;
  const height = 1.24;
  const wheelR = 0.068;
  const frameBottomY = wheelR * 2 + 0.05;

  // --- 4 steel caster wheels grounded at y = 0 ---
  const wheelGeo = tracker.geo(new THREE.CylinderGeometry(wheelR, wheelR, 0.048, 12));
  wheelGeo.rotateZ(Math.PI / 2);
  const footBarGeo = tracker.geo(new THREE.BoxGeometry(0.065, 0.055, 0.72));
  const forkGeo = tracker.geo(new THREE.BoxGeometry(0.072, 0.09, 0.06));

  for (const sx of [-width / 2 + 0.08, width / 2 - 0.08]) {
    // Splayed T-foot base resting over caster wheels
    const foot = tracker.mesh(footBarGeo, steelMat);
    foot.position.set(sx, frameBottomY, 0);
    group.add(foot);

    for (const sz of [-0.28, 0.28]) {
      const wheel = tracker.mesh(wheelGeo, rubberMat);
      wheel.position.set(sx, wheelR, sz);
      group.add(wheel);

      const fork = tracker.mesh(forkGeo, steelMat);
      fork.position.set(sx, wheelR + 0.045, sz);
      group.add(fork);

      // Diagonal leg brace to upright post
      const brace = tracker.mesh(tracker.geo(new THREE.CylinderGeometry(0.018, 0.018, 0.44, 6)), yellowMat);
      brace.position.set(sx, frameBottomY + 0.17, sz * 0.52);
      brace.rotation.x = sz > 0 ? -0.68 : 0.68;
      group.add(brace);
    }

    // Main outer vertical tubular posts
    const post = tracker.mesh(tracker.geo(new THREE.CylinderGeometry(0.036, 0.036, height - frameBottomY, 10)), blueMat);
    post.position.set(sx, frameBottomY + (height - frameBottomY) * 0.5, 0);
    group.add(post);

    // Painted white mid-band sleeve on upright
    const sleeve = tracker.mesh(tracker.geo(new THREE.CylinderGeometry(0.039, 0.039, 0.22, 10)), whiteMat);
    sleeve.position.set(sx, frameBottomY + 0.36, 0);
    group.add(sleeve);

    // Side red circular reflectors
    for (const faceZ of [-0.044, 0.044]) {
      const disc = tracker.mesh(tracker.geo(new THREE.CylinderGeometry(0.042, 0.042, 0.016, 12)), redReflectMat, {
        cast: false,
      });
      disc.rotation.x = Math.PI / 2;
      disc.position.set(sx, frameBottomY + 0.65, faceZ);
      group.add(disc);
    }
  }

  // --- Horizontal steel rails with diagonal reflective hazard stripes ---
  const stripeTex = makeHazardStripeTex(tracker, '#facc15', '#171717', 26);
  const redWhiteTex = makeHazardStripeTex(tracker, '#dc2626', '#f8fafc', 26);

  const bottomRailMat = tracker.stdMat({
    color: stripeTex ? 0xffffff : 0xfacc15,
    map: stripeTex,
    roughness: 0.4,
    metalness: 0.2,
  });
  const topRailMat = tracker.stdMat({
    color: redWhiteTex ? 0xffffff : 0xdc2626,
    map: redWhiteTex,
    roughness: 0.36,
    metalness: 0.2,
  });

  const bottomRail = tracker.mesh(tracker.geo(new THREE.BoxGeometry(width - 0.1, 0.11, 0.055)), bottomRailMat);
  bottomRail.position.set(0, frameBottomY + 0.08, 0);
  group.add(bottomRail);

  const topRail = tracker.mesh(tracker.geo(new THREE.BoxGeometry(width - 0.06, 0.12, 0.062)), topRailMat);
  topRail.position.set(0, height, 0);
  group.add(topRail);

  // Welded vertical inner bars
  const barGeo = tracker.geo(new THREE.CylinderGeometry(0.016, 0.016, height - frameBottomY - 0.14, 6));
  for (let i = -3; i <= 3; i += 1) {
    const bar = tracker.mesh(barGeo, yellowMat);
    bar.position.set(i * 0.28, frameBottomY + 0.08 + (height - frameBottomY - 0.14) * 0.5, 0);
    group.add(bar);
  }

  // --- Double-sided UP Police / Kanpur Traffic Police placard ---
  const placardTex = makePolicePlacardTex(tracker, 'कानपुर पुलिस', 'रुको • यातायात पुलिस');
  const placardMat = tracker.stdMat({
    color: placardTex ? 0xffffff : 0x1e3a8a,
    map: placardTex,
    roughness: 0.36,
    metalness: 0.18,
  });
  const placardBoxMat = [yellowMat, yellowMat, yellowMat, yellowMat, placardMat, placardMat];
  const placard = tracker.mesh(tracker.geo(new THREE.BoxGeometry(1.78, 0.62, 0.068)), placardBoxMat);
  placard.position.set(0, frameBottomY + 0.62, 0);
  group.add(placard);

  // --- Flashing amber/red top beacon lamp ---
  const beaconBase = tracker.mesh(tracker.geo(new THREE.CylinderGeometry(0.078, 0.09, 0.06, 12)), steelMat);
  beaconBase.position.set(0, height + 0.09, 0);
  group.add(beaconBase);

  const beaconMat = tracker.stdMat({
    color: 0xff3b30,
    emissive: 0xff4500,
    emissiveIntensity: 1.9,
    roughness: 0.18,
    metalness: 0.08,
  });
  const beaconDome = tracker.mesh(tracker.geo(new THREE.SphereGeometry(0.068, 12, 10)), beaconMat, { cast: false });
  beaconDome.scale.set(1, 1.25, 1);
  beaconDome.position.set(0, height + 0.16, 0);
  beaconDome.name = 'police_beacon';
  group.add(beaconDome);

  // Secondary amber side strobe pods
  const amberMat = tracker.stdMat({
    color: 0xfbbf24,
    emissive: 0xf59e0b,
    emissiveIntensity: 1.4,
    roughness: 0.22,
    metalness: 0.1,
  });
  for (const sx of [-width / 2 + 0.08, width / 2 - 0.08]) {
    const cap = tracker.mesh(tracker.geo(new THREE.CylinderGeometry(0.045, 0.048, 0.075, 10)), amberMat, {
      cast: false,
    });
    cap.position.set(sx, height + 0.095, 0);
    group.add(cap);
  }

  // Optional async Kenney cone accent tucked beside the barricade foot
  const skipSet = new Set([beaconDome]);
  if (def.includeCone !== false) {
    const coneSlot = new THREE.Group();
    coneSlot.position.set(width * 0.5 + 0.26, 0, 0.14);
    group.add(coneSlot);
    skipSet.add(coneSlot);

    const accentCone = buildProceduralCone(tracker, 0.62);
    coneSlot.add(accentCone);

    loadOptionalGLB(assets, KENNEY_PATHS.cone, isDisposed, (glb) => {
      const fitted = normalizeAndGroundGLB(glb, { targetHeight: 0.62, groundY: 0 });
      coneSlot.remove(accentCone);
      coneSlot.add(fitted);
    });
  }

  mergeStaticChildren(group, tracker, { stopGroups: skipSet, skipObjects: skipSet, mergeAcrossShadows: true });

  group.userData.beacon = beaconDome;
  groundObject(group, 0);
  return { knockable: true };
}

/**
 * Shared procedural safety cone builder (0.75m default, grounded at y = 0)
 */
function buildProceduralCone(tracker, height = 0.75) {
  const coneGroup = new THREE.Group();
  coneGroup.name = 'procedural_cone';

  const s = height / 0.75;
  const rubberMat = tracker.stdMat({ color: 0x1a1c1e, roughness: 0.9, metalness: 0.05 });
  const orangeMat = tracker.stdMat({ color: 0xf97316, roughness: 0.42, metalness: 0.08 });
  const whiteMat = tracker.stdMat({
    color: 0xf8fafc,
    emissive: 0x334155,
    emissiveIntensity: 0.18,
    roughness: 0.28,
    metalness: 0.12,
  });

  // Heavy rubber square base
  const baseH = 0.048 * s;
  const base = tracker.mesh(tracker.geo(new THREE.BoxGeometry(0.38 * s, baseH, 0.38 * s)), rubberMat);
  base.position.y = baseH * 0.5;
  coneGroup.add(base);

  // Tapered orange cone body
  const bodyH = height - baseH;
  const body = tracker.mesh(
    tracker.geo(new THREE.CylinderGeometry(0.036 * s, 0.145 * s, bodyH, 14)),
    orangeMat,
  );
  body.position.y = baseH + bodyH * 0.5;
  coneGroup.add(body);

  // Dual white reflective collar stripes
  const stripe1 = tracker.mesh(
    tracker.geo(new THREE.CylinderGeometry(0.068 * s, 0.088 * s, 0.1 * s, 14)),
    whiteMat,
    { cast: false },
  );
  stripe1.position.y = baseH + bodyH * 0.66;
  coneGroup.add(stripe1);

  const stripe2 = tracker.mesh(
    tracker.geo(new THREE.CylinderGeometry(0.104 * s, 0.122 * s, 0.095 * s, 14)),
    whiteMat,
    { cast: false },
  );
  stripe2.position.y = baseH + bodyH * 0.36;
  coneGroup.add(stripe2);

  mergeStaticChildren(coneGroup, tracker);
  groundObject(coneGroup, 0);
  return coneGroup;
}

/**
 * 3. Traffic Cone (Kenney CC0 city-roads/construction-cone.glb + procedural fallback)
 */
function buildCone(group, tracker, def = {}, assets, isDisposed) {
  const targetHeight = Number.isFinite(def.height) && def.height > 0.2 ? def.height : 0.75;
  const placeholder = buildProceduralCone(tracker, targetHeight);
  group.add(placeholder);

  loadOptionalGLB(assets, KENNEY_PATHS.cone, isDisposed, (glb) => {
    const fitted = normalizeAndGroundGLB(glb, { targetHeight, groundY: 0 });
    group.remove(placeholder);
    group.add(fitted);
  });

  groundObject(group, 0);
  return { knockable: true };
}

/**
 * 4. Roadside Kanpur Chai Tapri (tea stall)
 */
function buildChaiTapri(group, tracker) {
  const woodTex = makeWeatheredWoodTex(tracker, '#8b5e34', '#4e3118', 707);
  const woodMat = tracker.stdMat({
    color: woodTex ? 0xffffff : 0x8b5e34,
    map: woodTex,
    roughness: 0.86,
    metalness: 0.04,
  });
  const counterTopMat = tracker.stdMat({ color: 0xd6d3d1, roughness: 0.45, metalness: 0.25 });
  const bambooMat = tracker.stdMat({ color: 0xb79652, roughness: 0.78, metalness: 0.02 });
  const darkWoodMat = tracker.stdMat({ color: 0x5c381e, roughness: 0.9, metalness: 0.04 });
  const steelMat = tracker.stdMat({ color: 0xd4d8de, roughness: 0.22, metalness: 0.9 });
  const kulhadMat = tracker.stdMat({ color: 0xb95f3c, roughness: 0.88, metalness: 0.02 });
  const biscuitMat = tracker.stdMat({ color: 0xd9a05b, roughness: 0.72, metalness: 0.02 });
  const glassMat = tracker.stdMat({
    color: 0xe0f2fe,
    roughness: 0.14,
    metalness: 0.06,
    transparent: true,
    opacity: 0.65,
  });
  const blueTarpTex = makeStripedTarpTex(tracker, '#1d4ed8', '#2563eb', 8);
  const tarpMat = tracker.stdMat({
    color: blueTarpTex ? 0xffffff : 0x1d4ed8,
    map: blueTarpTex,
    roughness: 0.68,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });

  // --- Main wooden service counter ---
  const counterW = 2.05;
  const counterD = 0.72;
  const counterH = 0.92;
  const counterZ = -0.35;

  const counterBody = tracker.mesh(tracker.geo(new THREE.BoxGeometry(counterW, counterH - 0.06, counterD)), woodMat);
  counterBody.position.set(0, (counterH - 0.06) * 0.5, counterZ);
  group.add(counterBody);

  // Overhanging laminated / tin-clad countertop
  const counterTop = tracker.mesh(tracker.geo(new THREE.BoxGeometry(counterW + 0.14, 0.06, counterD + 0.16)), counterTopMat);
  counterTop.position.set(0, counterH - 0.03, counterZ);
  group.add(counterTop);

  // Front painted accent fascia band
  const fascia = tracker.mesh(
    tracker.geo(new THREE.BoxGeometry(counterW + 0.02, 0.18, 0.03)),
    tracker.stdMat({ color: 0x0f766e, roughness: 0.62 }),
  );
  fascia.position.set(0, 0.45, counterZ + counterD / 2 + 0.015);
  group.add(fascia);

  // --- Stainless-steel gas stove, simmering samovar/patila & kettle ---
  const stove = tracker.mesh(tracker.geo(new THREE.BoxGeometry(0.46, 0.08, 0.42)), tracker.stdMat({ color: 0x27272a, roughness: 0.5, metalness: 0.68 }));
  stove.position.set(-0.56, counterH + 0.04, counterZ);
  group.add(stove);

  // Samovar / big chai patila
  const patila = tracker.mesh(tracker.geo(new THREE.CylinderGeometry(0.16, 0.145, 0.24, 14)), steelMat);
  patila.position.set(-0.56, counterH + 0.2, counterZ);
  group.add(patila);
  const patilaRim = tracker.mesh(tracker.geo(new THREE.TorusGeometry(0.16, 0.014, 6, 14)), steelMat);
  patilaRim.rotation.x = Math.PI / 2;
  patilaRim.position.set(-0.56, counterH + 0.31, counterZ);
  group.add(patilaRim);

  // Classic spouted aluminium chai kettle
  const kettleBody = tracker.mesh(tracker.geo(new THREE.CylinderGeometry(0.085, 0.105, 0.21, 12)), steelMat);
  kettleBody.position.set(-0.18, counterH + 0.105, counterZ + 0.04);
  group.add(kettleBody);
  const kettleLid = tracker.mesh(tracker.geo(new THREE.SphereGeometry(0.082, 10, 8)), steelMat);
  kettleLid.scale.set(1, 0.45, 1);
  kettleLid.position.set(-0.18, counterH + 0.215, counterZ + 0.04);
  group.add(kettleLid);
  const kettleSpout = tracker.mesh(tracker.geo(new THREE.CylinderGeometry(0.014, 0.022, 0.14, 6)), steelMat, {
    cast: false,
  });
  kettleSpout.position.set(-0.07, counterH + 0.15, counterZ + 0.04);
  kettleSpout.rotation.z = -0.82;
  group.add(kettleSpout);
  const kettleHandle = tracker.mesh(tracker.geo(new THREE.TorusGeometry(0.068, 0.012, 6, 10, Math.PI)), darkWoodMat, {
    cast: false,
  });
  kettleHandle.position.set(-0.18, counterH + 0.22, counterZ + 0.04);
  group.add(kettleHandle);

  // --- Stacks of terracotta kulhad clay cups ---
  const kulhadGeo = tracker.geo(new THREE.CylinderGeometry(0.042, 0.028, 0.085, 9));
  function addKulhadStack(sx, sz, count) {
    for (let i = 0; i < count; i += 1) {
      const cup = tracker.mesh(kulhadGeo, kulhadMat, { cast: false });
      cup.position.set(sx, counterH + 0.042 + i * 0.064, sz);
      group.add(cup);
    }
  }
  addKulhadStack(0.18, counterZ + 0.1, 4);
  addKulhadStack(0.28, counterZ + 0.08, 3);
  addKulhadStack(0.23, counterZ - 0.02, 5);
  addKulhadStack(0.36, counterZ - 0.02, 2);

  // Glass biscuit jar & yellow sugar tin
  const jar = tracker.mesh(tracker.geo(new THREE.CylinderGeometry(0.078, 0.078, 0.24, 10)), glassMat, {
    cast: false,
  });
  jar.position.set(0.62, counterH + 0.12, counterZ + 0.02);
  group.add(jar);
  const jarContents = tracker.mesh(tracker.geo(new THREE.CylinderGeometry(0.064, 0.064, 0.17, 10)), biscuitMat, {
    cast: false,
  });
  jarContents.position.set(0.62, counterH + 0.09, counterZ + 0.02);
  group.add(jarContents);
  const jarLid = tracker.mesh(
    tracker.geo(new THREE.CylinderGeometry(0.082, 0.082, 0.036, 10)),
    tracker.stdMat({ color: 0xdc2626, roughness: 0.4 }),
    { cast: false },
  );
  jarLid.position.set(0.62, counterH + 0.255, counterZ + 0.02);
  group.add(jarLid);

  const sugarCan = tracker.mesh(
    tracker.geo(new THREE.BoxGeometry(0.16, 0.24, 0.16)),
    tracker.stdMat({ color: 0xfacc15, roughness: 0.48, metalness: 0.15 }),
  );
  sugarCan.position.set(0.84, counterH + 0.12, counterZ - 0.08);
  group.add(sugarCan);

  // Milk steel can beside counter
  const milkCan = tracker.mesh(tracker.geo(new THREE.CylinderGeometry(0.16, 0.16, 0.48, 12)), steelMat);
  milkCan.position.set(-1.18, 0.24, counterZ + 0.05);
  group.add(milkCan);

  // --- Bamboo support poles & blue tarp roof ---
  const poleHBack = 2.48;
  const poleHFront = 2.26;
  const polePositions = [
    [-1.24, poleHBack, -0.92],
    [1.24, poleHBack, -0.92],
    [-1.24, poleHFront, 0.64],
    [1.24, poleHFront, 0.64],
  ];
  for (const [px, ph, pz] of polePositions) {
    const pole = tracker.mesh(tracker.geo(new THREE.CylinderGeometry(0.038, 0.044, ph, 7)), bambooMat);
    pole.position.set(px, ph * 0.5, pz);
    group.add(pole);
  }

  // Cross purlins under roof
  for (const [pz, py] of [
    [-0.92, poleHBack - 0.04],
    [0.64, poleHFront - 0.04],
  ]) {
    const purlin = tracker.mesh(tracker.geo(new THREE.CylinderGeometry(0.026, 0.026, 2.7, 6)), bambooMat);
    purlin.rotation.z = Math.PI / 2;
    purlin.position.set(0, py, pz);
    group.add(purlin);
  }

  // Sloped blue tarp roof
  const tarpRoof = tracker.mesh(tracker.geo(new THREE.BoxGeometry(2.86, 0.045, 2.02)), tarpMat);
  tarpRoof.position.set(0, (poleHBack + poleHFront) * 0.5 + 0.03, -0.14);
  tarpRoof.rotation.x = Math.atan2(poleHBack - poleHFront, 1.56);
  group.add(tarpRoof);

  // Front drooping tarp eave flap
  const flap = tracker.mesh(tracker.geo(new THREE.PlaneGeometry(2.86, 0.24)), tarpMat);
  flap.position.set(0, poleHFront - 0.1, 0.85);
  flap.rotation.x = 0.22;
  group.add(flap);

  // Hanging warm tungsten bulb on cord
  const cord = tracker.mesh(tracker.geo(new THREE.CylinderGeometry(0.006, 0.006, 0.34, 4)), darkWoodMat, { cast: false });
  cord.position.set(0.0, poleHFront - 0.15, -0.05);
  group.add(cord);
  const bulbMat = tracker.stdMat({
    color: 0xfef08a,
    emissive: 0xffb703,
    emissiveIntensity: 1.85,
    roughness: 0.2,
  });
  const bulb = tracker.mesh(tracker.geo(new THREE.SphereGeometry(0.06, 10, 8)), bulbMat, { cast: false });
  bulb.position.set(0.0, poleHFront - 0.34, -0.05);
  group.add(bulb);

  // --- Hindi signboard ("शर्मा चाय • स्पेशल कुल्हड़ चाय") ---
  const signTex = makeChaiSignTex(tracker);
  const signMat = tracker.stdMat({
    color: signTex ? 0xffffff : 0x7c2d12,
    map: signTex,
    roughness: 0.45,
    metalness: 0.16,
  });
  const signBoxMat = [darkWoodMat, darkWoodMat, darkWoodMat, darkWoodMat, signMat, signMat];
  const signBoard = tracker.mesh(tracker.geo(new THREE.BoxGeometry(2.08, 0.54, 0.055)), signBoxMat);
  signBoard.position.set(0, poleHFront - 0.2, 0.68);
  group.add(signBoard);

  // --- Two wooden roadside benches grounded at y = 0 ---
  function addBench(bx, bz, rotY = 0) {
    const b = new THREE.Group();
    b.position.set(bx, 0, bz);
    b.rotation.y = rotY;
    const seatH = 0.46;
    const plank = tracker.mesh(tracker.geo(new THREE.BoxGeometry(1.18, 0.05, 0.32)), woodMat);
    plank.position.y = seatH;
    b.add(plank);
    for (const lx of [-0.46, 0.46]) {
      const leg = tracker.mesh(tracker.geo(new THREE.BoxGeometry(0.065, seatH, 0.28)), darkWoodMat);
      leg.position.set(lx, seatH * 0.5, 0);
      b.add(leg);
    }
    group.add(b);
  }
  addBench(-0.56, 0.48, 0.06);
  addBench(0.76, 0.52, -0.08);

  mergeStaticChildren(group, tracker, { mergeAcrossShadows: true });

  groundObject(group, 0);
  return { knockable: false };
}

/**
 * 5. Indian curved steel streetlamp (5.8m tall, concrete base, warm sodium-amber glowing bulb)
 */
function buildStreetlight(group, tracker, def = {}, assets, isDisposed) {
  const height = Number.isFinite(def.height) && def.height > 2 ? def.height : 5.8;
  const duskActive = isDuskOrNightMood(def, assets);

  const concreteMat = tracker.stdMat({ color: 0xa8a29e, roughness: 0.92, metalness: 0.02 });
  const yellowMat = tracker.stdMat({ color: 0xfacc15, roughness: 0.65, metalness: 0.08 });
  const blackMat = tracker.stdMat({ color: 0x262626, roughness: 0.72, metalness: 0.22 });
  const poleMat = tracker.stdMat({ color: 0x6b7280, roughness: 0.42, metalness: 0.76 });
  const housingMat = tracker.stdMat({ color: 0x374151, roughness: 0.46, metalness: 0.72 });
  const bulbMat = tracker.stdMat({
    color: 0xffd580,
    emissive: 0xffa726,
    emissiveIntensity: duskActive ? 2.25 : 0.45,
    roughness: 0.16,
    metalness: 0.05,
  });

  const proceduralPole = new THREE.Group();
  proceduralPole.name = 'procedural_streetlight';

  // Concrete plinth base with yellow/black warning bands
  const plinth = tracker.mesh(tracker.geo(new THREE.CylinderGeometry(0.24, 0.29, 0.48, 8)), concreteMat);
  plinth.position.y = 0.24;
  proceduralPole.add(plinth);

  const lowerBandY = 0.48;
  const bandYellow = tracker.mesh(tracker.geo(new THREE.CylinderGeometry(0.145, 0.16, 0.34, 10)), yellowMat);
  bandYellow.position.y = lowerBandY + 0.17;
  proceduralPole.add(bandYellow);

  const bandBlack = tracker.mesh(tracker.geo(new THREE.CylinderGeometry(0.132, 0.145, 0.28, 10)), blackMat);
  bandBlack.position.y = lowerBandY + 0.48;
  proceduralPole.add(bandBlack);

  const bandYellow2 = tracker.mesh(tracker.geo(new THREE.CylinderGeometry(0.12, 0.132, 0.22, 10)), yellowMat);
  bandYellow2.position.y = lowerBandY + 0.73;
  proceduralPole.add(bandYellow2);

  // Steel base flange collar
  const flange = tracker.mesh(tracker.geo(new THREE.CylinderGeometry(0.19, 0.21, 0.06, 8)), housingMat);
  flange.position.y = 0.51;
  proceduralPole.add(flange);

  // Main curved steel mast using TubeGeometry
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.5, 0),
    new THREE.Vector3(0, height * 0.55, 0),
    new THREE.Vector3(0, height * 0.82, 0.02),
    new THREE.Vector3(0, height * 0.94, 0.32),
    new THREE.Vector3(0, height * 0.99, 0.92),
    new THREE.Vector3(0, height * 0.96, 1.48),
  ]);
  const tubeGeo = tracker.geo(new THREE.TubeGeometry(curve, 22, 0.062, 10, false));
  proceduralPole.add(tracker.mesh(tubeGeo, poleMat));

  // Decorative collar ring midway & junction box near base
  const boxDoor = tracker.mesh(tracker.geo(new THREE.BoxGeometry(0.12, 0.32, 0.18)), housingMat, { cast: false });
  boxDoor.position.set(0, 1.38, -0.06);
  proceduralPole.add(boxDoor);

  const collar = tracker.mesh(tracker.geo(new THREE.TorusGeometry(0.085, 0.02, 6, 12)), housingMat, { cast: false });
  collar.rotation.x = Math.PI / 2;
  collar.position.y = height * 0.58;
  proceduralPole.add(collar);

  // Cobra-head luminaire housing
  const headX = 0;
  const headY = height * 0.955;
  const headZ = 1.62;
  const headGroup = new THREE.Group();
  headGroup.position.set(headX, headY, headZ);
  headGroup.rotation.x = -0.14;

  const cowl = tracker.mesh(tracker.geo(new THREE.BoxGeometry(0.36, 0.13, 0.62)), housingMat);
  cowl.position.y = 0.05;
  headGroup.add(cowl);

  const bulbLens = tracker.mesh(tracker.geo(new THREE.BoxGeometry(0.28, 0.06, 0.48)), bulbMat, { cast: false, receive: false });
  bulbLens.position.y = -0.02;
  bulbLens.name = 'sodium_bulb';
  headGroup.add(bulbLens);

  // Soft vertical alpha-faded sodium glow cone — hidden during bright daytime/morning/noon/afternoon moods!
  const glowFadeTex = makeVerticalFadeConeTex(tracker);
  const glowMat = tracker.mat(
    new THREE.MeshBasicMaterial({
      color: glowFadeTex ? 0xffffff : 0xffb74d,
      map: glowFadeTex,
      transparent: true,
      opacity: glowFadeTex ? 0.45 : 0.08,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
  const glowCone = tracker.mesh(tracker.geo(new THREE.ConeGeometry(1.15, 2.2, 12, 1, true)), glowMat, {
    cast: false,
    receive: false,
  });
  glowCone.position.y = -1.12;
  glowCone.userData.isFX = true;
  glowCone.name = 'streetlight_glow_cone';
  glowCone.visible = duskActive;
  headGroup.add(glowCone);

  proceduralPole.add(headGroup);
  mergeStaticChildren(proceduralPole, tracker, {
    skipObjects: new Set([bulbLens, glowCone]),
    mergeAcrossShadows: true,
  });
  group.add(proceduralPole);

  // Optional opt-in Kenney curved lamp GLB (keeps richer Indian sodium pole by default)
  if (def.useGLB === true) {
    loadOptionalGLB(assets, KENNEY_PATHS.streetlight, isDisposed, (glb) => {
      const fitted = normalizeAndGroundGLB(glb, { targetHeight: height, centerXZ: false, groundY: 0 });
      // Add warm glowing sodium head onto Kenney fixture
      const tipBulb = tracker.mesh(tracker.geo(new THREE.SphereGeometry(0.14, 10, 8)), bulbMat, { cast: false, receive: false });
      const { box } = measureBounds(fitted);
      tipBulb.position.set(0, Math.max(height - 0.35, box.max.y - 0.3), box.min.z + 0.18);
      fitted.add(tipBulb);
      group.remove(proceduralPole);
      group.add(fitted);
    });
  }

  group.userData.glowCone = glowCone;
  group.userData.poleRadius = 0.29;
  groundObject(group, 0);
  return { knockable: false };
}

/**
 * 6. Yellow-and-black street bollard with reflective red ring
 */
function buildBollard(group, tracker) {
  const concreteMat = tracker.stdMat({ color: 0x9ca3af, roughness: 0.9, metalness: 0.05 });
  const yellowMat = tracker.stdMat({ color: 0xfacc15, roughness: 0.48, metalness: 0.14 });
  const blackMat = tracker.stdMat({ color: 0x18181b, roughness: 0.62, metalness: 0.18 });
  const redRingMat = tracker.stdMat({
    color: 0xef4444,
    emissive: 0x991b1b,
    emissiveIntensity: 0.72,
    roughness: 0.24,
    metalness: 0.28,
  });

  // Heavy base collar grounded at y = 0
  const base = tracker.mesh(tracker.geo(new THREE.CylinderGeometry(0.145, 0.165, 0.11, 12)), concreteMat);
  base.position.y = 0.055;
  group.add(base);

  // Stacked yellow / black painted drum bands
  const bands = [
    { h: 0.18, y: 0.2, mat: blackMat, rTop: 0.115, rBot: 0.12 },
    { h: 0.18, y: 0.38, mat: yellowMat, rTop: 0.112, rBot: 0.115 },
    { h: 0.15, y: 0.545, mat: blackMat, rTop: 0.108, rBot: 0.112 },
    { h: 0.16, y: 0.7, mat: yellowMat, rTop: 0.104, rBot: 0.108 },
  ];
  for (const b of bands) {
    const seg = tracker.mesh(tracker.geo(new THREE.CylinderGeometry(b.rTop, b.rBot, b.h, 12)), b.mat);
    seg.position.y = b.y;
    group.add(seg);
  }

  // Raised reflective red ring collar
  const redRing = tracker.mesh(tracker.geo(new THREE.TorusGeometry(0.108, 0.019, 8, 16)), redRingMat, { cast: false });
  redRing.rotation.x = Math.PI / 2;
  redRing.position.y = 0.78;
  group.add(redRing);

  // Domed painted cap
  const cap = tracker.mesh(tracker.geo(new THREE.SphereGeometry(0.106, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2)), yellowMat);
  cap.position.y = 0.78;
  group.add(cap);

  mergeStaticChildren(group, tracker, { mergeAcrossShadows: true });

  groundObject(group, 0);
  return { knockable: false };
}

/**
 * 7. Wooden Market Crate (Kenney CC0 prototype/crate.glb + procedural wood crate fallback)
 */
function buildCrate(group, tracker, def = {}, assets, isDisposed) {
  const size = Number.isFinite(def.size) && def.size > 0.2 ? def.size : 0.82;

  const crateTex = makeCrateTex(tracker);
  const crateMat = tracker.stdMat({
    color: crateTex ? 0xffffff : 0xb7824b,
    map: crateTex,
    roughness: 0.86,
    metalness: 0.04,
  });

  const placeholder = new THREE.Group();
  placeholder.name = 'procedural_crate';
  const box = tracker.mesh(tracker.geo(new THREE.BoxGeometry(size, size, size)), crateMat);
  box.position.y = size * 0.5;
  placeholder.add(box);
  group.add(placeholder);

  loadOptionalGLB(assets, KENNEY_PATHS.crate, isDisposed, (glb) => {
    const fitted = normalizeAndGroundGLB(glb, { targetHeight: size, groundY: 0 });
    group.remove(placeholder);
    group.add(fitted);
  });

  groundObject(group, 0);
  return { knockable: true };
}

/**
 * 8. Golden spinning Coin / Rupee token pickup (Kenney CC0 prototype/coin.glb + procedural ₹ fallback)
 */
function buildCoinPickup(group, tracker, def = {}, assets, isDisposed) {
  const diameter = Number.isFinite(def.size) && def.size > 0.2 ? def.size : 0.68;
  const thickness = Number((0.09 * 0.38).toFixed(4)); // slim gleaming metallic rupee coin (0.0342m)

  const goldMat = tracker.stdMat({
    color: 0xfacc15,
    emissive: '#b45309',
    emissiveIntensity: 0.35,
    roughness: 0.18,
    metalness: 0.9,
  });

  // Ground contact shimmer ring keeps group grounded strictly at y = 0 while coin floats cleanly above
  const ringMat = tracker.mat(
    new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const baseRing = tracker.mesh(tracker.geo(new THREE.RingGeometry(0.24, 0.34, 20)), ringMat, {
    cast: false,
    receive: false,
  });
  baseRing.rotation.x = -Math.PI / 2;
  baseRing.position.y = 0.008;
  group.add(baseRing);

  const spinner = new THREE.Group();
  spinner.name = 'coin_spinner';
  spinner.position.y = 0.16;
  group.add(spinner);

  // Crisp stamped metallic ₹ rupee medallion (kept by default so generic orange donut GLB never replaces it)
  const coinTex = makeRupeeCoinTex(tracker);
  const faceMat = tracker.stdMat({
    color: coinTex ? 0xffffff : 0xfacc15,
    map: coinTex,
    emissive: '#b45309',
    emissiveIntensity: 0.35,
    roughness: 0.18,
    metalness: 0.9,
  });
  const coinPlaceholder = new THREE.Group();
  coinPlaceholder.name = 'rupee_coin_mesh';
  const discGeo = tracker.geo(new THREE.CylinderGeometry(diameter * 0.5, diameter * 0.5, thickness, 24));
  discGeo.rotateX(Math.PI / 2);
  const disc = tracker.mesh(discGeo, [goldMat, faceMat, faceMat], { cast: false });
  disc.position.y = diameter * 0.5;
  coinPlaceholder.add(disc);
  spinner.add(coinPlaceholder);

  // Optional opt-in Kenney coin GLB (slimmed ×0.38 along thinnest axis and given gleaming metal PBR)
  if (def.useGLB === true) {
    loadOptionalGLB(assets, KENNEY_PATHS.coin, isDisposed, (glb) => {
      const fitted = normalizeAndGroundGLB(glb, { targetHeight: diameter, groundY: 0 });
      const { size } = measureBounds(fitted);
      if (size.z <= size.x && size.z <= size.y) fitted.scale.z *= 0.38;
      else if (size.x <= size.z && size.x <= size.y) fitted.scale.x *= 0.38;
      fitted.traverse((child) => {
        if (child.isMesh && child.material && !Array.isArray(child.material)) {
          child.material = goldMat;
          child.castShadow = false;
        }
      });
      spinner.remove(coinPlaceholder);
      spinner.add(fitted);
    });
  }

  group.userData.spinner = spinner;
  group.userData.isCollectible = true;
  groundObject(group, 0);
  return { knockable: true };
}

// ---------------------------------------------------------------------------
// Public Factory
// ---------------------------------------------------------------------------

function measureSolidBounds(root) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const temp = new THREE.Box3();
  const v = new THREE.Vector3();
  root.traverse((child) => {
    if (!child.isMesh || child.userData?.isFX) return;
    if (child.isInstancedMesh) {
      temp.setFromObject(child);
      if (!temp.isEmpty()) box.union(temp);
      return;
    }
    const pos = child.geometry?.attributes?.position;
    if (pos && pos.count > 0 && pos.count <= 4096) {
      for (let i = 0; i < pos.count; i += 1) {
        v.fromBufferAttribute(pos, i).applyMatrix4(child.matrixWorld);
        box.expandByPoint(v);
      }
    } else {
      temp.setFromObject(child);
      if (!temp.isEmpty()) box.union(temp);
    }
  });
  const size = new THREE.Vector3();
  if (!box.isEmpty()) {
    box.getSize(size);
  }
  return { box, size };
}

export function createProp(type, def = {}, assets) {
  const safeDef = def && typeof def === 'object' ? def : {};
  const tracker = createTracker();
  const group = new THREE.Group();
  const content = new THREE.Group();
  content.name = 'prop_content';
  group.add(content);

  const normalizedType = typeof type === 'string' ? type.trim().toLowerCase() : 'crate';
  group.name = `prop_${normalizedType}`;
  group.userData.propType = normalizedType;

  let disposed = false;
  const isDisposed = () => disposed;

  let meta;
  switch (normalizedType) {
    case 'sabzi_thela':
      meta = buildSabziThela(content, tracker, safeDef);
      break;
    case 'barricade':
      meta = buildBarricade(content, tracker, safeDef, assets, isDisposed);
      break;
    case 'cone':
      meta = buildCone(content, tracker, safeDef, assets, isDisposed);
      break;
    case 'chai_tapri':
      meta = buildChaiTapri(content, tracker, safeDef);
      break;
    case 'streetlight':
      meta = buildStreetlight(content, tracker, safeDef, assets, isDisposed);
      break;
    case 'bollard':
      meta = buildBollard(content, tracker, safeDef);
      break;
    case 'crate':
      meta = buildCrate(content, tracker, safeDef, assets, isDisposed);
      break;
    case 'coin_pickup':
      meta = buildCoinPickup(content, tracker, safeDef, assets, isDisposed);
      break;
    default:
      console.warn(`[Props] Unknown prop type "${type}", falling back to crate.`);
      meta = buildCrate(content, tracker, safeDef, assets, isDisposed);
      break;
  }

  // Propagate helpful metadata refs onto outer group while keeping group.position at (0,0,0)
  if (content.userData.beacon) group.userData.beacon = content.userData.beacon;
  if (content.userData.glowCone) group.userData.glowCone = content.userData.glowCone;
  if (content.userData.spinner) group.userData.spinner = content.userData.spinner;
  if (content.userData.isCollectible) group.userData.isCollectible = true;
  if (content.userData.poleRadius) group.userData.poleRadius = content.userData.poleRadius;

  // Ground inner content strictly at y = 0 so caller calling group.position.set(x, 0, z) stays grounded
  groundObject(content, 0);
  const { size } = measureSolidBounds(group);
  const colliderSize = {
    x: Number(size.x.toFixed(3)),
    y: Number(size.y.toFixed(3)),
    z: Number(size.z.toFixed(3)),
  };

  return {
    group,
    colliderSize,
    knockable: Boolean(meta?.knockable),
    dispose() {
      if (disposed) return;
      disposed = true;
      tracker.dispose();
    },
  };
}
