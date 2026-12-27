/**
 * KANPUR RUSH — Modular street people & horn-reactive animals (`src/world/people.js`).
 * Exclusive domain module: zero imports from other `src/world/*` files.
 *
 * Supported entity types:
 *  - `gaay`        : Desi Indian Zebu street cow (shoulder hump / kuhad, dewlap, horns,
 *                    braided bell cord, articulated legs & tail, horn-reactive sidestep AI)
 *  - `kutta`       : Indian pariah street dog (sleek chest, upright ears, curled wagging tail,
 *                    articulated trotting legs, fast horn-reactive dart AI)
 *  - `traffic_cop` : Kanpur Traffic Police constable (white/khaki uniform, peaked cap,
 *                    sunglasses, neon reflective harness, waving red/white stop baton)
 *  - `pedestrian`  : Colorful Indian street pedestrians (kurta-pajama, saree with pallu,
 *                    shirt-trousers, salwar-dupatta) with smooth walking arm/leg swing
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const DEFAULT_HORN_RADIUS = 18;
const DEFAULT_EDGE_X = 6.5;

const TYPE_ALIASES = Object.freeze({
  gaay: 'gaay',
  cow: 'gaay',
  kutta: 'kutta',
  dog: 'kutta',
  traffic_cop: 'traffic_cop',
  cop: 'traffic_cop',
  police_cop: 'traffic_cop',
  pedestrian: 'pedestrian',
  person: 'pedestrian',
});

// ---------------------------------------------------------------------------
// Deterministic RNG & math helpers
// ---------------------------------------------------------------------------

function hashSeed(input) {
  const str = String(input ?? 'kanpur-people-1');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function createRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function normalizeAngle(rad) {
  let a = rad % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(current, target, alpha) {
  const diff = normalizeAngle(target - current);
  return current + diff * clamp(alpha, 0, 1);
}

// ---------------------------------------------------------------------------
// Resource tracking, grounding & canvas helpers
// ---------------------------------------------------------------------------

function makeCanvas(width, height) {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  return null;
}

function createResourceTracker() {
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  const instancedMeshes = new Set();
  let disposed = false;

  return {
    geo(geometry) {
      geometries.add(geometry);
      return geometry;
    },
    mat(params) {
      const m = new THREE.MeshStandardMaterial(params);
      materials.add(m);
      return m;
    },
    trackMat(m) {
      if (m) materials.add(m);
      return m;
    },
    instanced(im) {
      if (im) instancedMeshes.add(im);
      return im;
    },
    tex(canvas, { repeatX = 1, repeatY = 1, anisotropy = 4 } = {}) {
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
    mesh(geometry, material, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, name } = {}) {
      geometries.add(geometry);
      materials.add(material);
      const m = new THREE.Mesh(geometry, material);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      m.scale.set(sx, sy, sz);
      m.castShadow = true;
      m.receiveShadow = true;
      if (name) m.name = name;
      return m;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const im of instancedMeshes) {
        try {
          im.dispose();
        } catch {
          // Ignore already disposed instanced mesh
        }
      }
      instancedMeshes.clear();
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

/**
 * Merges static single-material meshes under `root` (skipping nodes in `excludeSet`
 * and stopping recursion into excluded groups so animated pivots remain intact).
 * Plain opaque untextured non-emissive solid materials are bucketed by PBR finish
 * (`matte` / `metal`) with exact linear vertex colors baked in.
 */
function mergeGroupByMaterial(root, excludeSet = new Set(), tracker = null) {
  if (!root) return;
  root.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const relMat = new THREE.Matrix4();
  const buckets = new Map();
  const toRemove = [];

  function visit(node, isRoot) {
    if (!isRoot && excludeSet.has(node)) return;
    if (node.isMesh && !node.isInstancedMesh) {
      const mat = node.material;
      if (mat && !Array.isArray(mat) && node.geometry?.attributes?.position) {
        const plainFinish = isPlainSolidMergeable(mat)
          ? mat.metalness >= 0.5
            ? 'metal'
            : 'matte'
          : null;
        const key = plainFinish ? `vc_${plainFinish}` : mat.uuid;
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
        } else {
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

  visit(root, true);

  for (const bucket of buckets.values()) {
    if (bucket.meshes.length < 2) continue;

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

    if (tracker) tracker.geo(merged);
    let finalMat = bucket.mat;
    if (useVertexColors) {
      const avgRough =
        bucket.meshes.reduce((acc, m) => acc + (m.material.roughness ?? 0.8), 0) /
        bucket.meshes.length;
      const avgMetal =
        bucket.meshes.reduce((acc, m) => acc + (m.material.metalness ?? 0.04), 0) /
        bucket.meshes.length;
      const matParams = {
        color: 0xffffff,
        vertexColors: true,
        roughness: bucket.plainFinish === 'metal' ? Math.max(0.2, Math.min(0.55, avgRough)) : avgRough,
        metalness: bucket.plainFinish === 'metal' ? Math.max(0.65, avgMetal) : Math.min(0.2, avgMetal),
      };
      finalMat = tracker ? tracker.mat(matParams) : new THREE.MeshStandardMaterial(matParams);
    }

    const mergedMesh = new THREE.Mesh(merged, finalMat);
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    mergedMesh.name = useVertexColors
      ? `merged_vc_${bucket.plainFinish}`
      : `merged_${bucket.mat.uuid.slice(0, 6)}`;
    root.add(mergedMesh);

    for (const m of bucket.meshes) {
      toRemove.push(m);
    }
  }

  for (const m of toRemove) {
    if (m.parent) m.parent.remove(m);
  }
}

function enableShadows(obj) {
  obj.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
}

function groundVisualRoot(rootGroup, visualRoot) {
  rootGroup.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(visualRoot);
  if (Number.isFinite(box.min.y)) {
    const localMinY = box.min.y - rootGroup.position.y;
    visualRoot.position.y -= localMinY;
    rootGroup.updateMatrixWorld(true);
  }
}

export function computeOrientedBounds(localW, localH, localL, rotY) {
  const c = Math.abs(Math.cos(rotY));
  const s = Math.abs(Math.sin(rotY));
  return {
    width: +(c * localW + s * localL).toFixed(3),
    height: +localH.toFixed(3),
    length: +(s * localW + c * localL).toFixed(3),
  };
}

// ---------------------------------------------------------------------------
// Procedural SRGB textures (safe fallback when running headless in Node)
// ---------------------------------------------------------------------------

function createAnimalCoatTexture({ base, secondary, patchCount = 0, shadeTop, dustBottom, seed, tracker }) {
  const canvas = makeCanvas(256, 256);
  if (!canvas) return null;

  const ctx = canvas.getContext('2d');
  const rng = createRng(seed);

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle dorsal-to-belly natural tonal gradient
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, shadeTop || 'rgba(48, 34, 24, 0.14)');
  grad.addColorStop(0.45, 'rgba(255, 250, 240, 0.06)');
  grad.addColorStop(1, dustBottom || 'rgba(138, 108, 76, 0.28)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Organic spotted/piebald hide patches
  if (patchCount > 0 && secondary) {
    ctx.fillStyle = secondary;
    for (let i = 0; i < patchCount; i += 1) {
      const px = rng() * 256;
      const py = 18 + rng() * 190;
      const rx = 18 + rng() * 42;
      const ry = 14 + rng() * 34;
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rng() * Math.PI);
      ctx.beginPath();
      const lobes = 7;
      for (let j = 0; j <= lobes; j += 1) {
        const a = (j / lobes) * Math.PI * 2;
        const wobble = 0.78 + rng() * 0.38;
        const x = Math.cos(a) * rx * wobble;
        const y = Math.sin(a) * ry * wobble;
        if (j === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // Fine directional hair grain strokes
  for (let i = 0; i < 900; i += 1) {
    const x = rng() * 256;
    const y = rng() * 256;
    const len = 3 + rng() * 5;
    ctx.fillStyle =
      rng() > 0.45 ? 'rgba(255, 248, 232, 0.07)' : 'rgba(42, 30, 20, 0.075)';
    ctx.fillRect(x, y, len, 1.3);
  }

  return tracker.tex(canvas, { repeatX: 1, repeatY: 1, anisotropy: 4 });
}

function createFabricTexture({ base, accent, pattern = 'solid', seed, tracker }) {
  const canvas = makeCanvas(128, 128);
  if (!canvas) return null;

  const ctx = canvas.getContext('2d');
  const rng = createRng(seed);

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 128, 128);

  if (pattern === 'saree') {
    // Rich golden zari border along bottom hem and diagonal weave glints
    ctx.fillStyle = accent;
    ctx.fillRect(0, 96, 128, 22);
    ctx.fillStyle = '#fff3c4';
    ctx.fillRect(0, 98, 128, 3);
    ctx.fillRect(0, 113, 128, 3);
    ctx.fillStyle = accent;
    for (let x = 8; x < 128; x += 20) {
      ctx.beginPath();
      ctx.moveTo(x, 86);
      ctx.lineTo(x + 6, 94);
      ctx.lineTo(x - 6, 94);
      ctx.closePath();
      ctx.fill();
    }
    // Delicate gold dots across body
    ctx.fillStyle = 'rgba(255, 224, 120, 0.35)';
    for (let y = 12; y < 86; y += 18) {
      for (let x = (y % 36 === 12 ? 10 : 22); x < 128; x += 24) {
        ctx.beginPath();
        ctx.arc(x, y, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (pattern === 'kurta') {
    // Subtle handloom weave lines + trim hem
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    for (let x = 0; x < 128; x += 6) {
      ctx.fillRect(x, 0, 1, 128);
    }
    ctx.fillStyle = accent;
    ctx.fillRect(0, 114, 128, 8);
  } else if (pattern === 'checks') {
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.25;
    for (let x = 0; x < 128; x += 16) ctx.fillRect(x, 0, 4, 128);
    for (let y = 0; y < 128; y += 16) ctx.fillRect(0, y, 128, 4);
    ctx.globalAlpha = 1;
  } else if (pattern === 'stripes') {
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.32;
    for (let x = 0; x < 128; x += 14) ctx.fillRect(x, 0, 5, 128);
    ctx.globalAlpha = 1;
  }

  // Subtle cotton thread grain
  for (let i = 0; i < 240; i += 1) {
    const x = rng() * 128;
    const y = rng() * 128;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(x, y, 2, 2);
  }

  return tracker.tex(canvas, { repeatX: 1, repeatY: 1, anisotropy: 4 });
}

// ---------------------------------------------------------------------------
// Dust puffs for startled sidestep movement
// ---------------------------------------------------------------------------

function createDustPuffs(tracker, count = 4) {
  const dustMat = tracker.mat({
    color: 0xd0b084,
    roughness: 0.98,
    metalness: 0.0,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  const dustGeo = tracker.geo(new THREE.SphereGeometry(0.14, 7, 6));
  const instanced = tracker.instanced(new THREE.InstancedMesh(dustGeo, dustMat, count));
  instanced.name = 'dust_puffs_instanced';
  instanced.castShadow = false;
  instanced.receiveShadow = false;
  instanced.visible = false;

  const group = new THREE.Group();
  group.name = 'dust_puffs';
  group.add(instanced);

  const puffs = [];
  const _pos = new THREE.Vector3();
  const _quat = new THREE.Quaternion();
  const _scl = new THREE.Vector3();
  const _mat = new THREE.Matrix4();

  for (let i = 0; i < count; i += 1) {
    puffs.push({ x: 0, y: 0.14, z: 0, age: i * 0.14, life: 0.52, vx: 0, vy: 0, vz: 0 });
    _pos.set(0, 0.14, 0);
    _scl.setScalar(0.001);
    _mat.compose(_pos, _quat, _scl);
    instanced.setMatrixAt(i, _mat);
  }
  instanced.instanceMatrix.needsUpdate = true;

  return {
    group,
    update(dt, active) {
      if (!active) {
        if (instanced.visible) instanced.visible = false;
        return;
      }
      instanced.visible = true;
      for (let i = 0; i < puffs.length; i += 1) {
        const p = puffs[i];
        p.age += dt;
        if (p.age >= p.life) {
          p.age = 0;
          p.x = (Math.random() - 0.5) * 0.35;
          p.y = 0.06;
          p.z = -0.35 + (Math.random() - 0.5) * 0.55;
          p.vx = (Math.random() - 0.5) * 0.4;
          p.vy = 0.55 + Math.random() * 0.35;
          p.vz = -0.8 - Math.random() * 0.4;
        }
        const t = p.age / p.life;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        // Expand then softly shrink out at end of life so opacity stays uniform in 1 draw
        const s = (0.65 + t * 1.45) * (t > 0.65 ? Math.max(0.05, 1 - (t - 0.65) / 0.35) : 1);
        _pos.set(p.x, p.y, p.z);
        _scl.set(s, s * 0.65, s);
        _mat.compose(_pos, _quat, _scl);
        instanced.setMatrixAt(i, _mat);
      }
      instanced.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      // Geometry, material, and InstancedMesh are disposed via tracker.
    },
  };
}

// ---------------------------------------------------------------------------
// Horn-reactive quadruped state machine (shared by gaay & kutta)
// ---------------------------------------------------------------------------

export function createAnimalStateMachine(rootGroup, def, cfg) {
  const initialState = def.initialState === 'CROSSING' ? 'CROSSING' : 'IDLE';
  const defaultFacing =
    Number.isFinite(def.rotationY)
      ? def.rotationY
      : (def.dir === 1 || (def.x ?? 0) < 0 ? Math.PI / 2 : -Math.PI / 2);

  rootGroup.rotation.y = defaultFacing;

  let state = initialState;
  let startled = false;
  let cleared = false;
  let targetX = rootGroup.position.x;
  let targetHeading = defaultFacing;
  let escapeDirX = rootGroup.position.x >= 0 ? 1 : -1;
  let hopTimer = 0;
  let startleBoostTimer = 0;
  let crossDir = Math.sin(defaultFacing) >= 0 ? 1 : -1;
  let gaitPhase = def.phase ?? Math.random() * Math.PI * 2;
  let idleTime = def.phase ?? Math.random() * 10;

  const speedMult = Number.isFinite(def.sidestepSpeed) ? def.sidestepSpeed : 1.0;
  const edgeAbs = clamp(Math.abs(def.edgeX ?? DEFAULT_EDGE_X), 5.0, 7.3);
  const crossLimit = clamp(def.crossLimit ?? 4.6, 2.0, 6.0);

  return {
    get state() {
      return state;
    },
    get startled() {
      return startled;
    },
    get cleared() {
      return cleared;
    },
    get hopProgress() {
      if (hopTimer <= 0) return 0;
      return 1 - hopTimer / cfg.hopDuration;
    },
    get hopActive() {
      return hopTimer > 0;
    },
    get startleAlert() {
      return startleBoostTimer > 0;
    },
    get gaitPhase() {
      return gaitPhase;
    },
    get idleTime() {
      return idleTime;
    },
    get movingSpeedNorm() {
      if (state === 'STARTLED_SIDESTEP') return 1.0;
      if (state === 'CROSSING') return 0.42;
      return 0.0;
    },
    reactToHorn(bikePos, radius = DEFAULT_HORN_RADIUS) {
      if (!bikePos || typeof bikePos.x !== 'number' || typeof bikePos.z !== 'number') {
        return false;
      }
      if (state === 'CLEAR') {
        return false;
      }

      const effRadius = Number.isFinite(radius) && radius > 0 ? radius : DEFAULT_HORN_RADIUS;
      const dx = rootGroup.position.x - bikePos.x;
      const dz = rootGroup.position.z - bikePos.z;
      const dist = Math.hypot(dx, dz);

      if (dist > effRadius) {
        return false;
      }

      if (state === 'STARTLED_SIDESTEP') {
        // Keep steady escape direction unless bike jumped clearly between animal & target
        startleBoostTimer = Math.max(startleBoostTimer, 0.45);
        return true;
      }

      // Step laterally AWAY from bikePos.x toward nearest/away road edge (±6.5m)
      if (Math.abs(dx) > 0.2) {
        escapeDirX = dx > 0 ? 1 : -1;
      } else {
        escapeDirX = rootGroup.position.x >= 0 ? 1 : -1;
      }

      targetX = escapeDirX * edgeAbs;
      // If animal is already past the chosen edge, keep it clamped on that side
      if (escapeDirX > 0 && rootGroup.position.x > targetX) {
        targetX = rootGroup.position.x;
      } else if (escapeDirX < 0 && rootGroup.position.x < targetX) {
        targetX = rootGroup.position.x;
      }

      targetHeading = escapeDirX > 0 ? Math.PI / 2 : -Math.PI / 2;
      state = 'STARTLED_SIDESTEP';
      startled = true;
      hopTimer = cfg.hopDuration;
      startleBoostTimer = cfg.alertDuration;
      return true;
    },
    step(dt) {
      idleTime += dt;
      if (hopTimer > 0) hopTimer = Math.max(0, hopTimer - dt);
      if (startleBoostTimer > 0) startleBoostTimer = Math.max(0, startleBoostTimer - dt);

      if (state === 'STARTLED_SIDESTEP') {
        const diffX = targetX - rootGroup.position.x;
        const speed = cfg.escapeSpeed * speedMult * (startleBoostTimer > 0 ? 1.15 : 1.0);
        const stepX = speed * dt;

        // Smoothly pivot animal toward escape direction
        rootGroup.rotation.y = lerpAngle(rootGroup.rotation.y, targetHeading, dt * cfg.turnSpeed);
        gaitPhase += dt * cfg.escapeGaitFreq;

        if (Math.abs(diffX) <= Math.max(0.08, stepX)) {
          rootGroup.position.x = targetX;
          state = 'CLEAR';
          cleared = true;
          // Angle calmly alongside the road curb so hindquarters don't poke into traffic
          targetHeading = escapeDirX > 0 ? Math.PI * 0.84 : -Math.PI * 0.84;
        } else {
          rootGroup.position.x += Math.sign(diffX) * stepX;
        }
      } else if (state === 'CROSSING') {
        const speed = cfg.crossSpeed;
        rootGroup.position.x += crossDir * speed * dt;
        gaitPhase += dt * cfg.crossGaitFreq;
        targetHeading = crossDir > 0 ? Math.PI / 2 : -Math.PI / 2;
        rootGroup.rotation.y = lerpAngle(rootGroup.rotation.y, targetHeading, dt * 4.0);
        if (rootGroup.position.x >= crossLimit) {
          rootGroup.position.x = crossLimit;
          crossDir = -1;
        } else if (rootGroup.position.x <= -crossLimit) {
          rootGroup.position.x = -crossLimit;
          crossDir = 1;
        }
      } else if (state === 'CLEAR') {
        rootGroup.rotation.y = lerpAngle(rootGroup.rotation.y, targetHeading, dt * 3.0);
        gaitPhase = lerp(gaitPhase % (Math.PI * 2), 0, dt * 4.0);
      } else {
        // IDLE
        gaitPhase = lerp(gaitPhase % (Math.PI * 2), 0, dt * 4.0);
      }
    },
  };
}

// ---------------------------------------------------------------------------
// 1. GAAY — Desi Indian Zebu Street Cow
// ---------------------------------------------------------------------------

const GAAY_VARIANTS = {
  white: {
    base: '#ece2d0',
    secondary: '#d4c3aa',
    patchCount: 2,
    shadeTop: 'rgba(138, 118, 96, 0.22)',
    dustBottom: 'rgba(156, 124, 86, 0.34)',
    muzzle: 0x3b3532,
    hoof: 0x2a2320,
    horn: 0x4b4036,
    earInner: 0xb78b7e,
    tailTuft: 0x322822,
    bellRope: 0xc22b22,
  },
  spotted: {
    base: '#f1e7d5',
    secondary: '#8a5230',
    patchCount: 7,
    shadeTop: 'rgba(92, 62, 38, 0.14)',
    dustBottom: 'rgba(148, 112, 74, 0.30)',
    muzzle: 0x42352f,
    hoof: 0x29211d,
    horn: 0x52453a,
    earInner: 0xbb8c7e,
    tailTuft: 0x3b281c,
    bellRope: 0xe69500,
  },
  brown: {
    base: '#a8693e',
    secondary: '#7d4623',
    patchCount: 4,
    shadeTop: 'rgba(54, 28, 12, 0.26)',
    dustBottom: 'rgba(166, 128, 86, 0.28)',
    muzzle: 0x2d2420,
    hoof: 0x221b17,
    horn: 0x3f352c,
    earInner: 0x8f6255,
    tailTuft: 0x261c16,
    bellRope: 0x1e6b52,
  },
  grey: {
    base: '#c9c4bc',
    secondary: '#8d877e',
    patchCount: 3,
    shadeTop: 'rgba(66, 62, 58, 0.28)',
    dustBottom: 'rgba(154, 126, 92, 0.30)',
    muzzle: 0x2c2a2a,
    hoof: 0x201e1d,
    horn: 0x383430,
    earInner: 0x9b7e76,
    tailTuft: 0x242120,
    bellRope: 0xb91c1c,
  },
};

function buildGaay(rootGroup, def, rng, tracker) {
  const variantNames = ['white', 'spotted', 'brown', 'grey'];
  const variantKey =
    def.variant && GAAY_VARIANTS[def.variant]
      ? def.variant
      : variantNames[Math.floor(rng() * variantNames.length)];
  const pal = GAAY_VARIANTS[variantKey];

  const coatTex = createAnimalCoatTexture({
    base: pal.base,
    secondary: pal.secondary,
    patchCount: pal.patchCount,
    shadeTop: pal.shadeTop,
    dustBottom: pal.dustBottom,
    seed: hashSeed(`gaay-${variantKey}-${Math.floor(rng() * 10000)}`),
    tracker,
  });

  const coatMat = tracker.mat({
    color: coatTex ? 0xffffff : new THREE.Color(pal.base).getHex(),
    map: coatTex || null,
    roughness: 0.88,
    metalness: 0.02,
  });
  const solidCoatMat = tracker.mat({
    color: new THREE.Color(pal.base).getHex(),
    roughness: 0.88,
    metalness: 0.02,
  });
  const darkerCoatMat = tracker.mat({
    color: new THREE.Color(pal.base).multiplyScalar(0.84).getHex(),
    roughness: 0.9,
    metalness: 0.02,
  });
  const muzzleMat = tracker.mat({ color: pal.muzzle, roughness: 0.62, metalness: 0.05 });
  const lipMat = tracker.mat({ color: 0x8f6660, roughness: 0.72, metalness: 0.02 });
  const hoofMat = tracker.mat({ color: pal.hoof, roughness: 0.85, metalness: 0.06 });
  const hornMat = tracker.mat({ color: pal.horn, roughness: 0.56, metalness: 0.08 });
  const earInnerMat = tracker.mat({ color: pal.earInner, roughness: 0.82, metalness: 0.0 });
  const eyeMat = tracker.mat({ color: 0x111010, roughness: 0.16, metalness: 0.12 });
  const tuftMat = tracker.mat({ color: pal.tailTuft, roughness: 0.95, metalness: 0.0 });
  const ropeMat = tracker.mat({ color: pal.bellRope, roughness: 0.85, metalness: 0.0 });
  const bellMat = tracker.mat({ color: 0xe6b43c, roughness: 0.36, metalness: 0.35 });
  const tikaMat = tracker.mat({ color: 0xdc2626, roughness: 0.7, metalness: 0.0 });

  const visualRoot = new THREE.Group();
  visualRoot.name = 'gaay_visual';
  rootGroup.add(visualRoot);

  // Body pivot centered near torso height (~0.96m above hooves)
  const bodyPivot = new THREE.Group();
  bodyPivot.position.set(0, 0.96, 0);
  visualRoot.add(bodyPivot);

  // Seamless sculpted Desi cow barrel torso (LatheGeometry along Z: rump -> belly -> brisket)
  const cowProfile = [
    new THREE.Vector2(0.001, -0.79),
    new THREE.Vector2(0.18, -0.74),
    new THREE.Vector2(0.32, -0.62),
    new THREE.Vector2(0.37, -0.44),
    new THREE.Vector2(0.38, -0.18),
    new THREE.Vector2(0.39, 0.08),
    new THREE.Vector2(0.37, 0.34),
    new THREE.Vector2(0.34, 0.54),
    new THREE.Vector2(0.24, 0.68),
    new THREE.Vector2(0.001, 0.74),
  ];
  const barrelGeo = tracker.geo(new THREE.LatheGeometry(cowProfile, 22));
  barrelGeo.rotateX(Math.PI / 2);
  const barrel = tracker.mesh(barrelGeo, coatMat, {
    sx: 0.94,
    sy: 1.02,
    sz: 1.0,
    y: 0.02,
    name: 'gaay_barrel',
  });
  bodyPivot.add(barrel);

  // Smooth dorsal hump (kuhad) blended flush into the withers/shoulders
  const humpProfile = [
    new THREE.Vector2(0.001, 0.0),
    new THREE.Vector2(0.24, 0.04),
    new THREE.Vector2(0.23, 0.14),
    new THREE.Vector2(0.18, 0.25),
    new THREE.Vector2(0.1, 0.33),
    new THREE.Vector2(0.001, 0.36),
  ];
  const humpGeo = tracker.geo(new THREE.LatheGeometry(humpProfile, 16));
  const hump = tracker.mesh(humpGeo, darkerCoatMat, {
    sx: 0.76,
    sy: 1.08,
    sz: 1.24,
    y: 0.25,
    z: 0.4,
    rx: -0.16,
    name: 'gaay_hump',
  });
  bodyPivot.add(hump);

  // Hanging thin folded dewlap (galakambal) tucked seamlessly under throat & brisket
  const dewlapShape = new THREE.Shape();
  dewlapShape.moveTo(-0.08, 0.24);
  dewlapShape.quadraticCurveTo(0.24, 0.14, 0.26, -0.06);
  dewlapShape.quadraticCurveTo(0.22, -0.26, 0.04, -0.24);
  dewlapShape.quadraticCurveTo(-0.14, -0.2, -0.22, -0.02);
  dewlapShape.quadraticCurveTo(-0.22, 0.16, -0.08, 0.24);
  const dewlapGeo = tracker.geo(
    new THREE.ExtrudeGeometry(dewlapShape, {
      depth: 0.028,
      bevelEnabled: true,
      bevelThickness: 0.016,
      bevelSize: 0.014,
      bevelSegments: 2,
    }),
  );
  dewlapGeo.center();
  const dewlap = tracker.mesh(dewlapGeo, darkerCoatMat, {
    x: 0,
    y: -0.07,
    z: 0.66,
    ry: Math.PI / 2,
    rz: 0.22,
    name: 'gaay_dewlap',
  });
  bodyPivot.add(dewlap);

  // Modest belly/udder contour under rear
  const udder = tracker.mesh(new THREE.SphereGeometry(0.13, 10, 8), earInnerMat, {
    sx: 0.85,
    sy: 0.62,
    sz: 0.92,
    y: -0.32,
    z: -0.34,
  });
  bodyPivot.add(udder);

  // Neck + head pivot (neck tapers seamlessly from broad chest to head)
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.14, 0.56);
  bodyPivot.add(neckPivot);

  const neckGeo = tracker.geo(new THREE.CylinderGeometry(0.165, 0.275, 0.52, 16));
  const neck = tracker.mesh(neckGeo, solidCoatMat, {
    y: 0.1,
    z: 0.2,
    rx: Math.PI / 2 - 0.42,
    sx: 0.88,
    sz: 1.0,
  });
  neckPivot.add(neck);

  // Braided Indian neck rope + brass bell (ghanti) wrapped snugly around neck axis
  const collarGroup = new THREE.Group();
  collarGroup.position.set(0, 0.1, 0.21);
  collarGroup.rotation.x = Math.PI / 2 - 0.42;
  neckPivot.add(collarGroup);

  const collar = tracker.mesh(new THREE.TorusGeometry(0.215, 0.02, 8, 22), ropeMat, {
    rx: Math.PI / 2,
    sx: 0.92,
    sy: 1.04,
  });
  collarGroup.add(collar);

  const bellPivot = new THREE.Group();
  bellPivot.position.set(0, -0.02, 0.235);
  bellPivot.rotation.x = -(Math.PI / 2 - 0.42);
  collarGroup.add(bellPivot);
  bellPivot.add(
    tracker.mesh(new THREE.CylinderGeometry(0.02, 0.044, 0.072, 10), bellMat, {
      y: -0.042,
    }),
  );

  // Head pivot
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.22, 0.41);
  neckPivot.add(headPivot);

  // Smooth rounded cow skull (NO sharp boxy corners)
  const skull = tracker.mesh(new THREE.SphereGeometry(0.16, 14, 12), solidCoatMat, {
    sx: 0.88,
    sy: 0.96,
    sz: 1.08,
    y: 0.03,
    z: 0.04,
  });
  headPivot.add(skull);

  // Subtle rounded cheeks blending into muzzle
  const cheek = tracker.mesh(new THREE.SphereGeometry(0.135, 12, 10), solidCoatMat, {
    sx: 0.92,
    sy: 0.86,
    sz: 0.98,
    y: -0.025,
    z: 0.11,
  });
  headPivot.add(cheek);

  // Subtle forehead kumkum/tikka dot
  headPivot.add(
    tracker.mesh(new THREE.SphereGeometry(0.023, 8, 6), tikaMat, {
      x: 0,
      y: 0.1,
      z: 0.185,
      sz: 0.45,
    }),
  );

  // Smooth tapered bridge of nose (thick at skull -> narrower toward muzzle)
  const bridge = tracker.mesh(new THREE.CylinderGeometry(0.088, 0.128, 0.26, 12), solidCoatMat, {
    x: 0,
    y: -0.085,
    z: 0.21,
    rx: Math.PI / 2 + 0.42,
    sx: 0.92,
    sz: 0.88,
  });
  headPivot.add(bridge);

  // Broad dark moist muzzle
  const muzzle = tracker.mesh(new THREE.SphereGeometry(0.098, 12, 10), muzzleMat, {
    sx: 1.12,
    sy: 0.86,
    sz: 0.84,
    y: -0.15,
    z: 0.325,
  });
  headPivot.add(muzzle);

  // Lower pinkish lip hint
  headPivot.add(
    tracker.mesh(new THREE.SphereGeometry(0.056, 8, 6), lipMat, {
      sx: 1.1,
      sy: 0.45,
      sz: 0.68,
      y: -0.205,
      z: 0.315,
    }),
  );

  // Nostrils
  const nostrilGeo = tracker.geo(new THREE.SphereGeometry(0.017, 6, 6));
  const darkNostrilMat = tracker.mat({ color: 0x151110, roughness: 0.5 });
  headPivot.add(
    tracker.mesh(nostrilGeo, darkNostrilMat, { x: -0.046, y: -0.132, z: 0.39 }),
    tracker.mesh(nostrilGeo, darkNostrilMat, { x: 0.046, y: -0.132, z: 0.39 }),
  );

  // Dark expressive eyes
  const eyeGeo = tracker.geo(new THREE.SphereGeometry(0.025, 8, 8));
  headPivot.add(
    tracker.mesh(eyeGeo, eyeMat, { x: -0.12, y: 0.048, z: 0.135 }),
    tracker.mesh(eyeGeo, eyeMat, { x: 0.12, y: 0.048, z: 0.135 }),
  );

  // Curved Zebu horns (sweeping out, up, and slightly back from brow bosses)
  for (const side of [-1, 1]) {
    headPivot.add(
      tracker.mesh(new THREE.SphereGeometry(0.04, 8, 6), hornMat, {
        x: side * 0.085,
        y: 0.14,
        z: 0.02,
      }),
    );
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.085, 0.14, 0.02),
      new THREE.Vector3(side * 0.21, 0.21, -0.01),
      new THREE.Vector3(side * 0.24, 0.33, -0.06),
      new THREE.Vector3(side * 0.19, 0.43, -0.11),
    ]);
    const hornGeo = tracker.geo(new THREE.TubeGeometry(curve, 14, 0.028, 8, false));
    headPivot.add(tracker.mesh(hornGeo, hornMat, { name: `gaay_horn_${side > 0 ? 'r' : 'l'}` }));
    headPivot.add(
      tracker.mesh(new THREE.ConeGeometry(0.026, 0.095, 8), hornMat, {
        x: side * 0.175,
        y: 0.46,
        z: -0.124,
        rx: -0.45,
        rz: side * 0.42,
      }),
    );
  }

  // Drooping floppy lateral ears (static on headPivot so head merges to 1 mesh)
  for (const side of [-1, 1]) {
    const ep = new THREE.Group();
    ep.position.set(side * 0.125, 0.078, 0.01);
    ep.rotation.z = side * -0.54;
    const earOuter = tracker.mesh(new THREE.SphereGeometry(0.095, 10, 8), darkerCoatMat, {
      x: side * 0.088,
      y: -0.025,
      z: -0.01,
      sx: 1.38,
      sy: 0.46,
      sz: 0.56,
    });
    const earInner = tracker.mesh(new THREE.SphereGeometry(0.072, 8, 6), earInnerMat, {
      x: side * 0.092,
      y: -0.032,
      z: 0.018,
      sx: 1.2,
      sy: 0.34,
      sz: 0.38,
    });
    ep.add(earOuter, earInner);
    headPivot.add(ep);
  }

  // Four articulated legs (THICK at shoulder/hip -> tapered down to slender cannon bone -> hoof!)
  function createCowLeg(x, z, isHind) {
    const hip = new THREE.Group();
    hip.position.set(x, -0.04, z);
    bodyPivot.add(hip);

    // Rounded upper thigh / shoulder cap embedded smoothly in torso
    hip.add(
      tracker.mesh(new THREE.SphereGeometry(isHind ? 0.135 : 0.118, 12, 10), solidCoatMat, {
        y: -0.02,
        sx: 0.9,
        sy: 1.1,
        sz: 1.15,
      }),
    );

    // Upper thigh/shoulder muscle (wider TOP, narrower KNEE/HOCK)
    const upper = tracker.mesh(
      new THREE.CylinderGeometry(isHind ? 0.122 : 0.106, 0.068, 0.42, 12),
      solidCoatMat,
      {
        y: -0.21,
        z: isHind ? -0.04 : 0.0,
        rx: isHind ? 0.22 : 0.04,
      },
    );
    hip.add(upper);

    // Lower cannon bone pivot (knee/hock)
    const knee = new THREE.Group();
    knee.position.set(0, -0.4, isHind ? -0.08 : 0.01);
    hip.add(knee);

    // Smooth knee/hock joint ball
    knee.add(tracker.mesh(new THREE.SphereGeometry(0.068, 10, 8), darkerCoatMat, { y: 0 }));

    // Slender lower leg (slightly wider at knee, narrower near pastern)
    const lower = tracker.mesh(new THREE.CylinderGeometry(0.056, 0.044, 0.44, 10), darkerCoatMat, {
      y: -0.21,
      z: isHind ? 0.04 : 0.0,
      rx: isHind ? -0.18 : -0.03,
    });
    knee.add(lower);

    // Fetlock knob above hoof
    knee.add(
      tracker.mesh(new THREE.SphereGeometry(0.046, 8, 6), darkerCoatMat, {
        y: -0.415,
        z: isHind ? 0.075 : 0.016,
      }),
    );

    // Dark cloven hoof flared cleanly onto y = 0
    const hoof = tracker.mesh(new THREE.CylinderGeometry(0.046, 0.066, 0.085, 10), hoofMat, {
      y: -0.46,
      z: isHind ? 0.085 : 0.02,
      sx: 1.0,
      sz: 1.18,
    });
    knee.add(hoof);

    return { hip, isHind };
  }

  const legs = {
    fl: createCowLeg(-0.2, 0.44, false),
    fr: createCowLeg(0.2, 0.44, false),
    bl: createCowLeg(-0.21, -0.46, true),
    br: createCowLeg(0.21, -0.46, true),
  };

  // Swinging curved tail with dark bushy switch tuft
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.22, -0.78);
  bodyPivot.add(tailPivot);

  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, -0.14, -0.12),
    new THREE.Vector3(0, -0.42, -0.15),
    new THREE.Vector3(0, -0.68, -0.11),
  ]);
  tailPivot.add(tracker.mesh(new THREE.TubeGeometry(tailCurve, 12, 0.024, 6, false), darkerCoatMat));
  tailPivot.add(
    tracker.mesh(new THREE.ConeGeometry(0.055, 0.22, 8), tuftMat, {
      x: 0,
      y: -0.76,
      z: -0.11,
      rx: Math.PI,
    }),
  );

  // Merge static parts inside each animated pivot (~57 -> ~10-11 meshes, ~9-10 visible idle)
  mergeGroupByMaterial(
    bodyPivot,
    new Set([barrel, neckPivot, tailPivot, legs.fl.hip, legs.fr.hip, legs.bl.hip, legs.br.hip]),
    tracker,
  );
  mergeGroupByMaterial(neckPivot, new Set([headPivot]), tracker);
  mergeGroupByMaterial(headPivot, new Set(), tracker);
  mergeGroupByMaterial(tailPivot, new Set(), tracker);
  for (const leg of Object.values(legs)) {
    mergeGroupByMaterial(leg.hip, new Set(), tracker);
  }

  // Subtle dust puffs for startled sidestep
  const dust = createDustPuffs(tracker, 4);
  rootGroup.add(dust.group);

  // Ground strictly at y = 0 (ignore dust puffs in bbox)
  groundVisualRoot(rootGroup, visualRoot);
  const baseBodyY = bodyPivot.position.y;
  enableShadows(visualRoot);

  const fsm = createAnimalStateMachine(rootGroup, def, {
    escapeSpeed: 3.9,
    crossSpeed: 1.05,
    escapeGaitFreq: 10.5,
    crossGaitFreq: 4.2,
    hopDuration: 0.36,
    alertDuration: 1.35,
    turnSpeed: 7.5,
  });

  const localW = 0.86;
  const localH = 1.56;
  const localL = 2.3;

  return {
    type: 'gaay',
    getState() {
      return {
        state: fsm.state,
        startled: fsm.startled,
        cleared: fsm.cleared,
        x: rootGroup.position.x,
        z: rootGroup.position.z,
        type: 'gaay',
      };
    },
    getBounds() {
      return computeOrientedBounds(localW, localH, localL, rootGroup.rotation.y);
    },
    reactToHorn(bikePos, radius) {
      return fsm.reactToHorn(bikePos, radius);
    },
    update(dt) {
      const clampedDt = clamp(dt || 0, 0, 0.1);
      fsm.step(clampedDt);

      const moveNorm = fsm.movingSpeedNorm;
      const t = fsm.idleTime;
      const phase = fsm.gaitPhase;

      // Breathing + startled hop + walk bob
      const breath = Math.sin(t * 2.1) * 0.012;
      const hopArc = fsm.hopActive ? Math.sin(fsm.hopProgress * Math.PI) * 0.24 : 0;
      const walkBob = moveNorm > 0 ? Math.abs(Math.sin(phase)) * 0.055 * moveNorm : 0;
      bodyPivot.position.y = baseBodyY + breath + hopArc + walkBob;
      barrel.scale.set(0.94 + breath * 0.8, 1.02 + breath * 0.6, 1.0);

      // Slight torso tilt during startled hop
      bodyPivot.rotation.x = fsm.hopActive ? -Math.sin(fsm.hopProgress * Math.PI) * 0.16 : 0;

      // Head posture: lifts alertly on horn startle, gentle sway on idle
      const headLift = fsm.startleAlert ? 0.34 : fsm.state === 'CLEAR' ? 0.12 : 0.0;
      neckPivot.rotation.x = lerp(
        neckPivot.rotation.x,
        -headLift + Math.sin(t * 0.95) * 0.05,
        clampedDt * 8,
      );
      headPivot.rotation.y = Math.sin(t * 0.62) * (fsm.startleAlert ? 0.1 : 0.24);
      headPivot.rotation.x = Math.sin(t * 1.35) * 0.04 - (fsm.startleAlert ? 0.14 : 0);

      // Tail fly-swish (lifts higher when startled)
      const tailLift = fsm.startleAlert ? -0.58 : -0.05;
      tailPivot.rotation.x = lerp(tailPivot.rotation.x, tailLift, clampedDt * 6);
      tailPivot.rotation.z = Math.sin(t * 2.8) * (0.16 + moveNorm * 0.25);

      // Articulated quadruped gait (diagonal pairs: fl+br, fr+bl)
      const swingAmp = moveNorm > 0 ? 0.46 * moveNorm : 0;
      const pA = Math.sin(phase);
      const pB = Math.sin(phase + Math.PI);

      legs.fl.hip.rotation.x = pA * swingAmp;
      legs.br.hip.rotation.x = pA * swingAmp;
      legs.fr.hip.rotation.x = pB * swingAmp;
      legs.bl.hip.rotation.x = pB * swingAmp;

      dust.update(clampedDt, fsm.state === 'STARTLED_SIDESTEP');
    },
    dispose() {
      dust.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
// 2. KUTTA — Indian Street Pariah / Indie Dog
// ---------------------------------------------------------------------------

const KUTTA_VARIANTS = {
  golden: {
    base: '#c98a4b',
    secondary: '#e9d3b0',
    patchCount: 2,
    shadeTop: 'rgba(98, 52, 18, 0.26)',
    dustBottom: 'rgba(232, 208, 174, 0.38)',
    muzzle: 0x3b2a1e,
    nose: 0x1a1412,
    earTip: 0x734424,
    collar: 0xc22b22,
  },
  piebald: {
    base: '#ebe1d0',
    secondary: '#5c3b24',
    patchCount: 6,
    shadeTop: 'rgba(72, 48, 30, 0.12)',
    dustBottom: 'rgba(154, 122, 86, 0.28)',
    muzzle: 0x3a2a1e,
    nose: 0x181312,
    earTip: 0x4d301d,
    collar: 0x1d4ed8,
  },
  tan_black: {
    base: '#a86734',
    secondary: '#2f2926',
    patchCount: 3,
    shadeTop: 'rgba(32, 26, 22, 0.35)',
    dustBottom: 'rgba(168, 122, 76, 0.24)',
    muzzle: 0x26201e,
    nose: 0x141212,
    earTip: 0x26201e,
    collar: null,
  },
  brown: {
    base: '#8c5a34',
    secondary: '#d1a87e',
    patchCount: 2,
    shadeTop: 'rgba(46, 26, 14, 0.24)',
    dustBottom: 'rgba(196, 156, 114, 0.30)',
    muzzle: 0x302218,
    nose: 0x171210,
    earTip: 0x4e311d,
    collar: 0x15803d,
  },
};

function buildKutta(rootGroup, def, rng, tracker) {
  const variantNames = ['golden', 'piebald', 'tan_black', 'brown'];
  const variantKey =
    def.variant && KUTTA_VARIANTS[def.variant]
      ? def.variant
      : variantNames[Math.floor(rng() * variantNames.length)];
  const pal = KUTTA_VARIANTS[variantKey];

  const coatTex = createAnimalCoatTexture({
    base: pal.base,
    secondary: pal.secondary,
    patchCount: pal.patchCount,
    shadeTop: pal.shadeTop,
    dustBottom: pal.dustBottom,
    seed: hashSeed(`kutta-${variantKey}-${Math.floor(rng() * 10000)}`),
    tracker,
  });

  const coatMat = tracker.mat({
    color: coatTex ? 0xffffff : new THREE.Color(pal.base).getHex(),
    map: coatTex || null,
    roughness: 0.85,
    metalness: 0.02,
  });
  const solidCoatMat = tracker.mat({
    color: new THREE.Color(pal.base).getHex(),
    roughness: 0.86,
    metalness: 0.02,
  });
  const legMat = tracker.mat({
    color: new THREE.Color(pal.base).lerp(new THREE.Color(pal.secondary), 0.35).getHex(),
    roughness: 0.88,
    metalness: 0.02,
  });
  const muzzleMat = tracker.mat({ color: pal.muzzle, roughness: 0.72 });
  const noseMat = tracker.mat({ color: pal.nose, roughness: 0.25, metalness: 0.12 });
  const earTipMat = tracker.mat({ color: pal.earTip, roughness: 0.86 });
  const eyeMat = tracker.mat({ color: 0x12100e, roughness: 0.18, metalness: 0.15 });
  const tongueMat = tracker.mat({ color: 0xd96b78, roughness: 0.55 });

  const visualRoot = new THREE.Group();
  visualRoot.name = 'kutta_visual';
  rootGroup.add(visualRoot);

  const bodyPivot = new THREE.Group();
  bodyPivot.position.set(0, 0.36, 0);
  visualRoot.add(bodyPivot);

  // Seamless sculpted athletic Indie pariah dog torso (deep chest -> tucked waist -> haunches)
  const dogProfile = [
    new THREE.Vector2(0.001, -0.34),
    new THREE.Vector2(0.095, -0.31),
    new THREE.Vector2(0.115, -0.22),
    new THREE.Vector2(0.098, -0.09),
    new THREE.Vector2(0.125, 0.08),
    new THREE.Vector2(0.136, 0.2),
    new THREE.Vector2(0.105, 0.29),
    new THREE.Vector2(0.001, 0.33),
  ];
  const dogTorsoGeo = tracker.geo(new THREE.LatheGeometry(dogProfile, 18));
  dogTorsoGeo.rotateX(Math.PI / 2);
  const ribcage = tracker.mesh(dogTorsoGeo, coatMat, {
    sx: 0.88,
    sy: 1.04,
    sz: 1.0,
    y: 0.025,
    name: 'kutta_chest',
  });
  bodyPivot.add(ribcage);

  // Neck & head pivot
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.09, 0.23);
  bodyPivot.add(neckPivot);

  const neck = tracker.mesh(new THREE.CylinderGeometry(0.068, 0.098, 0.22, 12), solidCoatMat, {
    y: 0.06,
    z: 0.055,
    rx: Math.PI / 2 - 0.95,
  });
  neckPivot.add(neck);

  // Optional colorful street collar wrapped snugly perpendicular to neck axis
  if (pal.collar) {
    const collarMat = tracker.mat({ color: pal.collar, roughness: 0.65 });
    const collarHolder = new THREE.Group();
    collarHolder.position.set(0, 0.06, 0.055);
    collarHolder.rotation.x = Math.PI / 2 - 0.95;
    neckPivot.add(collarHolder);
    collarHolder.add(
      tracker.mesh(new THREE.TorusGeometry(0.084, 0.014, 7, 16), collarMat, {
        rx: Math.PI / 2,
      }),
    );
  }

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.145, 0.11);
  neckPivot.add(headPivot);

  const skull = tracker.mesh(new THREE.SphereGeometry(0.092, 12, 10), solidCoatMat, {
    sx: 0.94,
    sy: 0.88,
    sz: 1.08,
    y: 0.02,
    z: 0.025,
  });
  headPivot.add(skull);

  // Rounded cheeks blending smoothly into snout
  headPivot.add(
    tracker.mesh(new THREE.SphereGeometry(0.068, 10, 8), solidCoatMat, {
      sx: 0.95,
      sy: 0.72,
      sz: 1.1,
      y: -0.008,
      z: 0.075,
    }),
  );

  // Pointed snout (thicker at skull, narrower at nose)
  const snout = tracker.mesh(new THREE.CylinderGeometry(0.032, 0.058, 0.145, 10), muzzleMat, {
    y: -0.008,
    z: 0.14,
    rx: Math.PI / 2 + 0.08,
    sx: 0.92,
    sz: 0.82,
  });
  headPivot.add(snout);

  // Glossy dark nose button
  headPivot.add(
    tracker.mesh(new THREE.SphereGeometry(0.024, 8, 6), noseMat, {
      y: 0.004,
      z: 0.212,
    }),
  );

  // Tiny pink panting tongue
  const tongue = tracker.mesh(new THREE.BoxGeometry(0.026, 0.009, 0.052), tongueMat, {
    y: -0.036,
    z: 0.17,
    rx: 0.36,
  });
  headPivot.add(tongue);

  // Expressive eyes
  const eyeGeo = tracker.geo(new THREE.SphereGeometry(0.016, 7, 7));
  headPivot.add(
    tracker.mesh(eyeGeo, eyeMat, { x: -0.05, y: 0.042, z: 0.092 }),
    tracker.mesh(eyeGeo, eyeMat, { x: 0.05, y: 0.042, z: 0.092 }),
  );

  // Upright pointed triangular Indie ears (static on headPivot so head merges to 1 mesh)
  for (const side of [-1, 1]) {
    const ep = new THREE.Group();
    ep.position.set(side * 0.056, 0.082, 0.008);
    ep.rotation.set(0.18, 0, side * -0.2);
    const ear = tracker.mesh(new THREE.ConeGeometry(0.036, 0.11, 6), earTipMat, {
      y: 0.05,
      sx: 0.72,
      sz: 0.45,
    });
    ep.add(ear);
    headPivot.add(ep);
  }

  // Signature curled bushy pariah tail with sleek tapered tip
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.095, -0.28);
  bodyPivot.add(tailPivot);

  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.09, -0.1),
    new THREE.Vector3(0, 0.21, -0.08),
    new THREE.Vector3(0, 0.265, 0.025),
    new THREE.Vector3(0, 0.21, 0.095),
  ]);
  tailPivot.add(tracker.mesh(new THREE.TubeGeometry(tailCurve, 16, 0.023, 7, false), solidCoatMat));
  tailPivot.add(
    tracker.mesh(new THREE.ConeGeometry(0.024, 0.085, 7), earTipMat, {
      x: 0,
      y: 0.185,
      z: 0.118,
      rx: 2.35,
    }),
  );

  // Four slender articulated legs (THICK at shoulder/hip -> tapered to paw!)
  function createDogLeg(x, z, isHind) {
    const hip = new THREE.Group();
    hip.position.set(x, -0.015, z);
    bodyPivot.add(hip);

    // Smooth rounded shoulder / thigh cap blended into torso
    hip.add(
      tracker.mesh(new THREE.SphereGeometry(isHind ? 0.058 : 0.048, 9, 8), solidCoatMat, {
        y: -0.01,
        sx: 0.85,
        sy: 1.15,
        sz: 1.25,
      }),
    );

    const upper = tracker.mesh(
      new THREE.CylinderGeometry(isHind ? 0.052 : 0.04, 0.027, 0.18, 9),
      solidCoatMat,
      {
        y: -0.09,
        z: isHind ? -0.02 : 0,
        rx: isHind ? 0.26 : 0.06,
      },
    );
    hip.add(upper);

    const knee = new THREE.Group();
    knee.position.set(0, -0.17, isHind ? -0.044 : 0.005);
    hip.add(knee);

    // Smooth knee/hock joint sphere
    knee.add(tracker.mesh(new THREE.SphereGeometry(0.028, 8, 6), legMat, { y: 0 }));

    const lower = tracker.mesh(new THREE.CylinderGeometry(0.025, 0.02, 0.175, 8), legMat, {
      y: -0.085,
      z: isHind ? 0.025 : 0.0,
      rx: isHind ? -0.22 : -0.05,
    });
    knee.add(lower);

    const paw = tracker.mesh(new THREE.SphereGeometry(0.029, 7, 6), legMat, {
      y: -0.175,
      z: isHind ? 0.05 : 0.02,
      sx: 0.9,
      sy: 0.56,
      sz: 1.28,
    });
    knee.add(paw);

    return { hip };
  }

  const legs = {
    fl: createDogLeg(-0.078, 0.19, false),
    fr: createDogLeg(0.078, 0.19, false),
    bl: createDogLeg(-0.082, -0.2, true),
    br: createDogLeg(0.082, -0.2, true),
  };

  // Merge static sub-parts inside each animated pivot (~37 -> ~9 meshes, 8 visible idle)
  mergeGroupByMaterial(neckPivot, new Set([headPivot]), tracker);
  mergeGroupByMaterial(headPivot, new Set(), tracker);
  mergeGroupByMaterial(tailPivot, new Set(), tracker);
  for (const leg of Object.values(legs)) {
    mergeGroupByMaterial(leg.hip, new Set(), tracker);
  }

  const dust = createDustPuffs(tracker, 3);
  rootGroup.add(dust.group);

  groundVisualRoot(rootGroup, visualRoot);
  const baseBodyY = bodyPivot.position.y;
  enableShadows(visualRoot);

  const fsm = createAnimalStateMachine(rootGroup, def, {
    escapeSpeed: 6.4,
    crossSpeed: 1.75,
    escapeGaitFreq: 18.0,
    crossGaitFreq: 8.5,
    hopDuration: 0.26,
    alertDuration: 1.0,
    turnSpeed: 11.5,
  });

  const localW = 0.34;
  const localH = 0.68;
  const localL = 1.02;

  return {
    type: 'kutta',
    getState() {
      return {
        state: fsm.state,
        startled: fsm.startled,
        cleared: fsm.cleared,
        x: rootGroup.position.x,
        z: rootGroup.position.z,
        type: 'kutta',
      };
    },
    getBounds() {
      return computeOrientedBounds(localW, localH, localL, rootGroup.rotation.y);
    },
    reactToHorn(bikePos, radius) {
      return fsm.reactToHorn(bikePos, radius);
    },
    update(dt) {
      const clampedDt = clamp(dt || 0, 0, 0.1);
      fsm.step(clampedDt);

      const moveNorm = fsm.movingSpeedNorm;
      const t = fsm.idleTime;
      const phase = fsm.gaitPhase;

      const hopArc = fsm.hopActive ? Math.sin(fsm.hopProgress * Math.PI) * 0.2 : 0;
      const trotBob = moveNorm > 0 ? Math.abs(Math.sin(phase)) * 0.048 * moveNorm : Math.sin(t * 4.0) * 0.006;
      bodyPivot.position.y = baseBodyY + hopArc + trotBob;
      bodyPivot.rotation.x = fsm.hopActive ? -Math.sin(fsm.hopProgress * Math.PI) * 0.2 : 0;

      // Tail wags briskly at rest/clear, drops briefly on initial startle
      const wagFreq = fsm.startleAlert ? 14 : 7.5;
      const wagAmp = fsm.startleAlert ? 0.18 : 0.36;
      tailPivot.rotation.z = Math.sin(t * wagFreq) * wagAmp;
      tailPivot.rotation.x = lerp(tailPivot.rotation.x, fsm.hopActive ? -0.45 : 0.0, clampedDt * 8);

      // Alert neck lift & head scan
      neckPivot.rotation.x = lerp(neckPivot.rotation.x, fsm.startleAlert ? -0.22 : 0.0, clampedDt * 9);
      headPivot.rotation.y = Math.sin(t * 1.1) * (fsm.startleAlert ? 0.08 : 0.22);

      // Snappy trot gait (diagonal pairs: fl+br, fr+bl)
      const swingAmp = moveNorm > 0 ? 0.62 * moveNorm : 0;
      const pA = Math.sin(phase);
      const pB = Math.sin(phase + Math.PI);

      legs.fl.hip.rotation.x = pA * swingAmp;
      legs.br.hip.rotation.x = pA * swingAmp;
      legs.fr.hip.rotation.x = pB * swingAmp;
      legs.bl.hip.rotation.x = pB * swingAmp;

      dust.update(clampedDt, fsm.state === 'STARTLED_SIDESTEP');
    },
    dispose() {
      dust.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
// 3. TRAFFIC_COP — Kanpur Traffic Police Constable
// ---------------------------------------------------------------------------

function buildTrafficCop(rootGroup, def, rng, tracker) {
  const isKhaki = def.variant === 'khaki';
  const shirtHex = isKhaki ? 0xc2a26b : 0xf4f6f9;
  const trouserHex = isKhaki ? 0xa38552 : 0x1b2740;
  const capHex = isKhaki ? 0xb5955d : 0xf4f6f9;
  const capBandHex = isKhaki ? 0x1e2a45 : 0x1a263f;

  const skinHex = [0x9c6b48, 0x8a5b3c, 0xaa7854][Math.floor(rng() * 3)];

  const shirtMat = tracker.mat({ color: shirtHex, roughness: 0.78, metalness: 0.02 });
  const trouserMat = tracker.mat({ color: trouserHex, roughness: 0.84, metalness: 0.02 });
  const skinMat = tracker.mat({ color: skinHex, roughness: 0.68, metalness: 0.02 });
  const shoeMat = tracker.mat({ color: 0x1a1a1c, roughness: 0.35, metalness: 0.15 });
  const beltMat = tracker.mat({ color: isKhaki ? 0x4b2e1a : 0xf1f3f5, roughness: 0.42, metalness: 0.1 });
  const brassMat = tracker.mat({ color: 0xe6b43c, roughness: 0.28, metalness: 0.85 });
  const capMat = tracker.mat({ color: capHex, roughness: 0.72 });
  const capBandMat = tracker.mat({ color: capBandHex, roughness: 0.68 });
  const redPipingMat = tracker.mat({ color: 0xdc2626, roughness: 0.6 });
  const hairMat = tracker.mat({ color: 0x1c1816, roughness: 0.88 });
  const shadesMat = tracker.mat({ color: 0x11151d, roughness: 0.12, metalness: 0.82 });
  const vestMat = tracker.mat({
    color: 0xd9f91c,
    emissive: 0x6c8a00,
    emissiveIntensity: 0.32,
    roughness: 0.45,
    metalness: 0.12,
  });
  const silverStripeMat = tracker.mat({
    color: 0xf1f5f9,
    roughness: 0.22,
    metalness: 0.78,
  });
  const batonWhiteMat = tracker.mat({ color: 0xf8fafc, roughness: 0.45 });
  const batonRedMat = tracker.mat({
    color: 0xef4444,
    roughness: 0.34,
  });
  const lanyardMat = tracker.mat({ color: 0x1d4ed8, roughness: 0.75 });

  rootGroup.rotation.y = Number.isFinite(def.rotationY) ? def.rotationY : 0;

  const visualRoot = new THREE.Group();
  visualRoot.name = 'traffic_cop_visual';
  rootGroup.add(visualRoot);

  // Pelvis / legs rooted cleanly at y = 0
  for (const side of [-1, 1]) {
    const legX = side * 0.105;
    // Trousers leg
    visualRoot.add(
      tracker.mesh(new THREE.CylinderGeometry(0.088, 0.072, 0.82, 10), trouserMat, {
        x: legX,
        y: 0.47,
        z: 0,
      }),
    );
    // Polished leather police shoe
    visualRoot.add(
      tracker.mesh(new THREE.BoxGeometry(0.11, 0.075, 0.22), shoeMat, {
        x: legX,
        y: 0.038,
        z: 0.04,
      }),
    );
  }

  // Solid rounded pelvis/hip base bridging trousers & shirt seamlessly
  visualRoot.add(
    tracker.mesh(new THREE.CylinderGeometry(0.185, 0.19, 0.14, 14), trouserMat, {
      y: 0.87,
      sx: 1.06,
      sz: 0.74,
    }),
  );

  // Torso pivot for subtle breathing & turning
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 0.88, 0);
  visualRoot.add(torsoPivot);

  // Belt & brass buckle snug around waist (slightly outside shirt radius to prevent Z-fighting)
  torsoPivot.add(
    tracker.mesh(new THREE.CylinderGeometry(0.196, 0.196, 0.064, 16), beltMat, {
      y: 0.04,
      sx: 1.11,
      sz: 0.79,
    }),
  );
  torsoPivot.add(
    tracker.mesh(new THREE.BoxGeometry(0.068, 0.056, 0.028), brassMat, {
      x: 0,
      y: 0.04,
      z: 0.158,
    }),
  );

  // Crisp uniform shirt torso
  torsoPivot.add(
    tracker.mesh(new THREE.CylinderGeometry(0.22, 0.185, 0.56, 16), shirtMat, {
      y: 0.34,
      sx: 1.05,
      sz: 0.72,
    }),
  );

  // Rounded chest / shoulder slope cap
  torsoPivot.add(
    tracker.mesh(new THREE.SphereGeometry(0.22, 14, 10), shirtMat, {
      y: 0.58,
      sx: 1.08,
      sy: 0.36,
      sz: 0.72,
    }),
  );

  // Snug contoured high-visibility neon-yellow reflective harness (wraps flush to torso!)
  torsoPivot.add(
    // Waist horizontal reflective band (cylinder wrapping torso tightly)
    tracker.mesh(new THREE.CylinderGeometry(0.205, 0.2, 0.072, 16), vestMat, {
      y: 0.2,
      sx: 1.08,
      sz: 0.76,
    }),
    tracker.mesh(new THREE.CylinderGeometry(0.209, 0.204, 0.032, 16), silverStripeMat, {
      y: 0.2,
      sx: 1.08,
      sz: 0.76,
    }),
    // Front & back vertical shoulder straps hugging torso contour
    tracker.mesh(new THREE.BoxGeometry(0.065, 0.42, 0.315), vestMat, { x: -0.105, y: 0.41 }),
    tracker.mesh(new THREE.BoxGeometry(0.065, 0.42, 0.315), vestMat, { x: 0.105, y: 0.41 }),
    tracker.mesh(new THREE.BoxGeometry(0.026, 0.42, 0.323), silverStripeMat, { x: -0.105, y: 0.41 }),
    tracker.mesh(new THREE.BoxGeometry(0.026, 0.42, 0.323), silverStripeMat, { x: 0.105, y: 0.41 }),
  );

  // Whistle lanyard cord on left shoulder
  torsoPivot.add(
    tracker.mesh(new THREE.TorusGeometry(0.065, 0.009, 6, 12), lanyardMat, {
      x: -0.11,
      y: 0.56,
      z: 0.055,
      rx: 0.85,
      ry: 0.4,
    }),
  );

  // Brass chest pocket badge & shoulder epaulets
  torsoPivot.add(
    tracker.mesh(new THREE.BoxGeometry(0.04, 0.04, 0.018), brassMat, { x: -0.075, y: 0.45, z: 0.165 }),
    tracker.mesh(new THREE.BoxGeometry(0.1, 0.024, 0.058), capBandMat, { x: -0.195, y: 0.625, z: 0 }),
    tracker.mesh(new THREE.BoxGeometry(0.1, 0.024, 0.058), capBandMat, { x: 0.195, y: 0.625, z: 0 }),
  );

  // Collar + seamless neck + head pivot
  torsoPivot.add(
    tracker.mesh(new THREE.CylinderGeometry(0.086, 0.095, 0.09, 12), shirtMat, { y: 0.62 }),
  );

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.68, 0);
  torsoPivot.add(headPivot);

  headPivot.add(
    tracker.mesh(new THREE.CylinderGeometry(0.06, 0.068, 0.15, 10), skinMat, { y: -0.02 }),
    tracker.mesh(new THREE.SphereGeometry(0.125, 14, 12), skinMat, {
      sx: 0.92,
      sy: 1.06,
      sz: 0.96,
      y: 0.095,
    }),
  );

  // Full dark hair around sides/back under cap + iconic Indian constable mustache
  headPivot.add(
    tracker.mesh(new THREE.SphereGeometry(0.126, 12, 10), hairMat, {
      sx: 0.96,
      sy: 0.78,
      sz: 0.98,
      y: 0.125,
      z: -0.02,
    }),
    tracker.mesh(new THREE.BoxGeometry(0.095, 0.02, 0.024), hairMat, { y: 0.045, z: 0.112 }),
  );

  // Sleek connected dark aviator sunglasses
  headPivot.add(
    tracker.mesh(new THREE.SphereGeometry(0.036, 10, 8), shadesMat, {
      x: -0.044,
      y: 0.112,
      z: 0.112,
      sx: 1.15,
      sy: 0.72,
      sz: 0.42,
    }),
    tracker.mesh(new THREE.SphereGeometry(0.036, 10, 8), shadesMat, {
      x: 0.044,
      y: 0.112,
      z: 0.112,
      sx: 1.15,
      sy: 0.72,
      sz: 0.42,
    }),
    tracker.mesh(new THREE.BoxGeometry(0.135, 0.011, 0.014), brassMat, { x: 0, y: 0.128, z: 0.116 }),
    tracker.mesh(new THREE.BoxGeometry(0.03, 0.01, 0.015), brassMat, { x: 0, y: 0.115, z: 0.118 }),
  );

  // Peaked traffic police cap with visor & emblem badge
  headPivot.add(
    tracker.mesh(new THREE.CylinderGeometry(0.15, 0.132, 0.075, 16), capMat, { y: 0.215 }),
    tracker.mesh(new THREE.CylinderGeometry(0.134, 0.128, 0.042, 16), capBandMat, { y: 0.185 }),
    tracker.mesh(new THREE.TorusGeometry(0.15, 0.008, 6, 18), redPipingMat, {
      y: 0.246,
      rx: Math.PI / 2,
    }),
    tracker.mesh(new THREE.BoxGeometry(0.18, 0.018, 0.11), shoeMat, {
      y: 0.168,
      z: 0.115,
      rx: 0.14,
    }),
    tracker.mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 8), brassMat, {
      y: 0.218,
      z: 0.138,
      rx: Math.PI / 2,
    }),
  );

  // Left arm (seamless rounded shoulder cap + elbow)
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-0.245, 0.56, 0);
  leftArmPivot.rotation.set(0.24, 0, -0.14);
  torsoPivot.add(leftArmPivot);
  leftArmPivot.add(
    tracker.mesh(new THREE.SphereGeometry(0.062, 10, 8), shirtMat, { y: 0 }),
    tracker.mesh(new THREE.CylinderGeometry(0.056, 0.048, 0.23, 10), shirtMat, { y: -0.11 }),
    tracker.mesh(new THREE.SphereGeometry(0.045, 8, 6), skinMat, { y: -0.22 }),
    tracker.mesh(new THREE.CylinderGeometry(0.042, 0.036, 0.24, 9), skinMat, { y: -0.33, z: 0.04, rx: -0.34 }),
    tracker.mesh(new THREE.SphereGeometry(0.04, 8, 6), skinMat, { y: -0.44, z: 0.08 }),
  );

  // Right arm (animated waving "STOP / धीमे चलो" with red/white baton!)
  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(0.245, 0.56, 0);
  torsoPivot.add(rightArmPivot);

  rightArmPivot.add(
    tracker.mesh(new THREE.SphereGeometry(0.062, 10, 8), shirtMat, { y: 0 }),
    tracker.mesh(new THREE.CylinderGeometry(0.056, 0.048, 0.23, 10), shirtMat, { y: -0.11 }),
    tracker.mesh(new THREE.SphereGeometry(0.046, 8, 6), skinMat, { y: -0.22 }),
  );

  const rightForearmPivot = new THREE.Group();
  rightForearmPivot.position.set(0, -0.22, 0);
  rightArmPivot.add(rightForearmPivot);

  rightForearmPivot.add(
    tracker.mesh(new THREE.CylinderGeometry(0.044, 0.036, 0.25, 9), skinMat, { y: -0.12 }),
    tracker.mesh(new THREE.SphereGeometry(0.042, 8, 6), skinMat, { y: -0.25 }),
  );

  // Red & white striped traffic baton
  const batonGroup = new THREE.Group();
  batonGroup.position.set(0, -0.25, 0.025);
  batonGroup.rotation.x = Math.PI / 2 - 0.15;
  rightForearmPivot.add(batonGroup);
  batonGroup.add(
    tracker.mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.14, 8), shoeMat, { y: 0.04 }),
    tracker.mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.12, 8), batonWhiteMat, { y: 0.17 }),
    tracker.mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.12, 8), batonRedMat, { y: 0.29 }),
    tracker.mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.1, 8), batonWhiteMat, { y: 0.4 }),
    tracker.mesh(new THREE.SphereGeometry(0.025, 8, 6), batonRedMat, { y: 0.46 }),
  );

  // Merge static parts inside each animated pivot (~48 -> ~10 meshes)
  mergeGroupByMaterial(visualRoot, new Set([torsoPivot]), tracker);
  mergeGroupByMaterial(torsoPivot, new Set([headPivot, leftArmPivot, rightArmPivot]), tracker);
  mergeGroupByMaterial(headPivot, new Set(), tracker);
  mergeGroupByMaterial(leftArmPivot, new Set(), tracker);
  mergeGroupByMaterial(rightArmPivot, new Set([rightForearmPivot]), tracker);
  mergeGroupByMaterial(rightForearmPivot, new Set(), tracker);

  groundVisualRoot(rootGroup, visualRoot);
  enableShadows(rootGroup);

  let animTime = def.phase ?? Math.random() * 10;
  let hornSternTimer = 0;

  return {
    type: 'traffic_cop',
    getState() {
      return {
        state: 'WAVING',
        startled: false,
        cleared: false,
        x: rootGroup.position.x,
        z: rootGroup.position.z,
        type: 'traffic_cop',
      };
    },
    getBounds() {
      return computeOrientedBounds(0.64, 1.88, 0.48, rootGroup.rotation.y);
    },
    reactToHorn(bikePos, radius = DEFAULT_HORN_RADIUS) {
      if (!bikePos || typeof bikePos.x !== 'number' || typeof bikePos.z !== 'number') return false;
      const dist = Math.hypot(rootGroup.position.x - bikePos.x, rootGroup.position.z - bikePos.z);
      if (dist <= (Number.isFinite(radius) ? radius : DEFAULT_HORN_RADIUS)) {
        // Cop doesn't flee — raises baton higher in a stern "slow down!" gesture
        hornSternTimer = 1.4;
      }
      return false;
    },
    update(dt) {
      const clampedDt = clamp(dt || 0, 0, 0.1);
      animTime += clampedDt;
      if (hornSternTimer > 0) hornSternTimer = Math.max(0, hornSternTimer - clampedDt);

      const waveSpeed = hornSternTimer > 0 ? 7.0 : 3.8;
      // Raise right arm overhead/forward and sweep baton smoothly ("STOP / धीमे चलो")
      rightArmPivot.rotation.x = lerp(rightArmPivot.rotation.x, hornSternTimer > 0 ? -2.35 : -2.05, clampedDt * 8);
      rightArmPivot.rotation.z = 0.25 + Math.sin(animTime * waveSpeed) * (hornSternTimer > 0 ? 0.36 : 0.28);
      rightForearmPivot.rotation.x = -0.32 + Math.cos(animTime * waveSpeed) * 0.22;

      // Subtle whistle hand lift & head scan
      leftArmPivot.rotation.x = 0.25 + Math.sin(animTime * 1.6) * 0.06;
      headPivot.rotation.y = Math.sin(animTime * 0.85) * 0.26;
      torsoPivot.rotation.y = Math.sin(animTime * 0.85) * 0.08;
      torsoPivot.position.y = 0.86 + Math.sin(animTime * 2.2) * 0.008;
    },
    dispose() {},
  };
}

// ---------------------------------------------------------------------------
// 4. PEDESTRIAN — Colorful Indian Street Outfits
// ---------------------------------------------------------------------------

const KURTA_PALETTES = [
  { top: '#e07a16', accent: '#ffd166', bottom: '#f3efe6', scarf: '#991b1b' },
  { top: '#1d4ed8', accent: '#bfdbfe', bottom: '#f5f2eb', scarf: '#facc15' },
  { top: '#15803d', accent: '#fde047', bottom: '#f3efe6', scarf: null },
  { top: '#9f1239', accent: '#fcd34d', bottom: '#ede8dc', scarf: '#f97316' },
  { top: '#0f766e', accent: '#fde68a', bottom: '#f4efe4', scarf: null },
];

const SAREE_PALETTES = [
  { base: '#be123c', accent: '#facc15', blouse: '#7f1d1d' },
  { base: '#0e7490', accent: '#fbbf24', blouse: '#164e63' },
  { base: '#d97706', accent: '#991b1b', blouse: '#78350f' },
  { base: '#6d28d9', accent: '#fcd34d', blouse: '#4c1d95' },
  { base: '#15803d', accent: '#f59e0b', blouse: '#14532d' },
];

const SHIRT_PALETTES = [
  { top: '#38bdf8', accent: '#1e3a8a', bottom: '#334155', pattern: 'stripes' },
  { top: '#fb7185', accent: '#881337', bottom: '#44403c', pattern: 'checks' },
  { top: '#e2e8f0', accent: '#475569', bottom: '#57534e', pattern: 'solid' },
  { top: '#facc15', accent: '#92400e', bottom: '#1f2937', pattern: 'checks' },
  { top: '#86efac', accent: '#166534', bottom: '#3f3f46', pattern: 'stripes' },
];

const DUPATTA_PALETTES = [
  { top: '#db2777', accent: '#fef08a', bottom: '#fef3c7', dupatta: '#f59e0b' },
  { top: '#059669', accent: '#fde68a', bottom: '#f0fdf4', dupatta: '#f43f5e' },
  { top: '#4f46e5', accent: '#fde047', bottom: '#eef2ff', dupatta: '#ec4899' },
  { top: '#ea580c', accent: '#fef3c7', bottom: '#fff7ed', dupatta: '#0d9488' },
];

function buildPedestrian(rootGroup, def, rng, tracker) {
  const outfits = ['kurta', 'saree', 'shirt', 'salwar_dupatta'];
  const outfit =
    def.outfit && outfits.includes(def.outfit)
      ? def.outfit
      : outfits[Math.floor(rng() * outfits.length)];

  const skinHex = [0xa87551, 0x936241, 0xb88460, 0x7f5236][Math.floor(rng() * 4)];
  const hairHex = [0x1b1614, 0x241d19, 0x161312][Math.floor(rng() * 3)];
  const skinMat = tracker.mat({ color: skinHex, roughness: 0.72, metalness: 0.02 });
  const hairMat = tracker.mat({ color: hairHex, roughness: 0.88 });
  const sandalMat = tracker.mat({ color: 0x452d1e, roughness: 0.8 });

  const isFemale = outfit === 'saree' || outfit === 'salwar_dupatta';
  const heightScale = lerp(isFemale ? 0.92 : 0.97, isFemale ? 0.99 : 1.05, rng());

  const visualRoot = new THREE.Group();
  visualRoot.name = `pedestrian_${outfit}`;
  visualRoot.scale.setScalar(heightScale);
  rootGroup.add(visualRoot);

  const bodyPivot = new THREE.Group();
  bodyPivot.position.set(0, 0.84, 0);
  visualRoot.add(bodyPivot);

  let topMat;
  let bottomMat;
  let topColorHex = null;
  let sashPivot = null;
  const legs = [];
  const arms = [];

  if (outfit === 'saree') {
    const pal = SAREE_PALETTES[Math.floor(rng() * SAREE_PALETTES.length)];
    const sareeTex = createFabricTexture({
      base: pal.base,
      accent: pal.accent,
      pattern: 'saree',
      seed: hashSeed(`saree-${Math.floor(rng() * 9999)}`),
      tracker,
    });
    bottomMat = tracker.mat({
      color: sareeTex ? 0xffffff : new THREE.Color(pal.base).getHex(),
      map: sareeTex || null,
      roughness: 0.68,
      metalness: 0.08,
    });
    const sareeSolidMat = tracker.mat({
      color: new THREE.Color(pal.base).getHex(),
      roughness: 0.68,
      metalness: 0.08,
    });
    topMat = tracker.mat({ color: pal.blouse, roughness: 0.74 });
    topColorHex = new THREE.Color(pal.blouse).getHex();
    const accentMat = tracker.mat({ color: pal.accent, roughness: 0.45, metalness: 0.35 });

    // Draped pleated saree skirt (sways subtly with hidden stepping feet)
    bodyPivot.add(
      tracker.mesh(new THREE.CylinderGeometry(0.148, 0.24, 0.78, 16), bottomMat, {
        y: -0.39,
        sx: 1.04,
        sz: 0.86,
      }),
    );

    // Upper blouse torso + rounded shoulder slope
    bodyPivot.add(
      tracker.mesh(new THREE.CylinderGeometry(0.165, 0.14, 0.48, 14), topMat, {
        y: 0.23,
        sx: 1.04,
        sz: 0.74,
      }),
      tracker.mesh(new THREE.SphereGeometry(0.165, 12, 10), topMat, {
        y: 0.45,
        sx: 1.06,
        sy: 0.36,
        sz: 0.74,
      }),
    );

    // Snug diagonal pallu sash draped organically across chest & left shoulder
    sashPivot = new THREE.Group();
    sashPivot.position.set(-0.08, 0.34, 0.0);
    bodyPivot.add(sashPivot);
    sashPivot.add(
      tracker.mesh(new THREE.BoxGeometry(0.125, 0.5, 0.26), sareeSolidMat, {
        x: 0.06,
        y: -0.1,
        rz: 0.44,
      }),
      tracker.mesh(new THREE.BoxGeometry(0.115, 0.38, 0.032), accentMat, {
        x: -0.075,
        y: -0.18,
        z: -0.135,
        rx: 0.16,
      }),
    );

    // Peeking sandals under saree hem
    for (const side of [-1, 1]) {
      const lp = new THREE.Group();
      lp.position.set(side * 0.085, -0.04, 0);
      bodyPivot.add(lp);
      lp.add(
        tracker.mesh(new THREE.BoxGeometry(0.085, 0.045, 0.19), sandalMat, {
          y: -0.77,
          z: 0.03,
        }),
      );
      legs.push({ pivot: lp, side });
    }
  } else if (outfit === 'kurta') {
    const pal = KURTA_PALETTES[Math.floor(rng() * KURTA_PALETTES.length)];
    const kurtaTex = createFabricTexture({
      base: pal.top,
      accent: pal.accent,
      pattern: 'kurta',
      seed: hashSeed(`kurta-${Math.floor(rng() * 9999)}`),
      tracker,
    });
    topColorHex = new THREE.Color(pal.top).getHex();
    topMat = tracker.mat({
      color: kurtaTex ? 0xffffff : topColorHex,
      map: kurtaTex || null,
      roughness: 0.82,
    });
    bottomMat = tracker.mat({ color: pal.bottom, roughness: 0.88 });

    // Torso + rounded shoulder slope + knee-length kurta tunic flap
    bodyPivot.add(
      tracker.mesh(new THREE.CylinderGeometry(0.195, 0.165, 0.52, 14), topMat, {
        y: 0.25,
        sx: 1.05,
        sz: 0.74,
      }),
      tracker.mesh(new THREE.SphereGeometry(0.195, 12, 10), topMat, {
        y: 0.49,
        sx: 1.07,
        sy: 0.34,
        sz: 0.74,
      }),
      tracker.mesh(new THREE.CylinderGeometry(0.175, 0.22, 0.38, 14), topMat, {
        y: -0.14,
        sx: 1.06,
        sz: 0.8,
      }),
      // Solid hip bridge overlapping pajama tops
      tracker.mesh(new THREE.CylinderGeometry(0.165, 0.17, 0.16, 12), bottomMat, {
        y: -0.05,
        sx: 1.02,
        sz: 0.76,
      }),
    );

    // Optional folded shoulder gamcha / scarf hugging shoulder
    if (pal.scarf) {
      const scarfMat = tracker.mat({ color: pal.scarf, roughness: 0.85 });
      bodyPivot.add(
        tracker.mesh(new THREE.BoxGeometry(0.068, 0.42, 0.28), scarfMat, {
          x: -0.135,
          y: 0.32,
          z: 0.0,
        }),
      );
    }

    for (const side of [-1, 1]) {
      const lp = new THREE.Group();
      lp.position.set(side * 0.095, -0.02, 0);
      bodyPivot.add(lp);
      lp.add(
        tracker.mesh(new THREE.CylinderGeometry(0.076, 0.06, 0.78, 10), bottomMat, { y: -0.39 }),
        tracker.mesh(new THREE.BoxGeometry(0.095, 0.05, 0.2), sandalMat, { y: -0.79, z: 0.03 }),
      );
      legs.push({ pivot: lp, side });
    }
  } else if (outfit === 'salwar_dupatta') {
    const pal = DUPATTA_PALETTES[Math.floor(rng() * DUPATTA_PALETTES.length)];
    const topTex = createFabricTexture({
      base: pal.top,
      accent: pal.accent,
      pattern: 'kurta',
      seed: hashSeed(`salwar-${Math.floor(rng() * 9999)}`),
      tracker,
    });
    topColorHex = new THREE.Color(pal.top).getHex();
    topMat = tracker.mat({
      color: topTex ? 0xffffff : topColorHex,
      map: topTex || null,
      roughness: 0.78,
    });
    bottomMat = tracker.mat({ color: pal.bottom, roughness: 0.85 });
    const dupMat = tracker.mat({ color: pal.dupatta, roughness: 0.74 });

    bodyPivot.add(
      tracker.mesh(new THREE.CylinderGeometry(0.165, 0.145, 0.48, 14), topMat, {
        y: 0.24,
        sx: 1.02,
        sz: 0.74,
      }),
      tracker.mesh(new THREE.SphereGeometry(0.168, 12, 10), topMat, {
        y: 0.46,
        sx: 1.05,
        sy: 0.34,
        sz: 0.74,
      }),
      tracker.mesh(new THREE.CylinderGeometry(0.15, 0.21, 0.36, 14), topMat, {
        y: -0.14,
        sx: 1.04,
        sz: 0.8,
      }),
      tracker.mesh(new THREE.CylinderGeometry(0.148, 0.155, 0.14, 12), bottomMat, {
        y: -0.05,
        sx: 1.02,
        sz: 0.76,
      }),
    );

    // Draped dupatta scarf hugging shoulders & curved gently forward/back
    sashPivot = new THREE.Group();
    sashPivot.position.set(0, 0.41, 0);
    bodyPivot.add(sashPivot);
    sashPivot.add(
      tracker.mesh(new THREE.TorusGeometry(0.16, 0.032, 7, 16), dupMat, {
        y: -0.01,
        rx: Math.PI / 2 + 0.22,
        sx: 1.15,
        sz: 0.85,
      }),
      tracker.mesh(new THREE.BoxGeometry(0.068, 0.4, 0.03), dupMat, {
        x: -0.135,
        y: -0.22,
        z: -0.115,
        rx: 0.14,
      }),
      tracker.mesh(new THREE.BoxGeometry(0.068, 0.38, 0.03), dupMat, {
        x: 0.135,
        y: -0.21,
        z: -0.115,
        rx: 0.14,
      }),
    );

    for (const side of [-1, 1]) {
      const lp = new THREE.Group();
      lp.position.set(side * 0.088, -0.04, 0);
      bodyPivot.add(lp);
      lp.add(
        tracker.mesh(new THREE.CylinderGeometry(0.072, 0.052, 0.76, 10), bottomMat, { y: -0.38 }),
        tracker.mesh(new THREE.BoxGeometry(0.086, 0.045, 0.185), sandalMat, { y: -0.77, z: 0.03 }),
      );
      legs.push({ pivot: lp, side });
    }
  } else {
    // Classic shirt + trousers (zero waist gap!)
    const pal = SHIRT_PALETTES[Math.floor(rng() * SHIRT_PALETTES.length)];
    const shirtTex = createFabricTexture({
      base: pal.top,
      accent: pal.accent,
      pattern: pal.pattern,
      seed: hashSeed(`shirt-${Math.floor(rng() * 9999)}`),
      tracker,
    });
    topColorHex = new THREE.Color(pal.top).getHex();
    topMat = tracker.mat({
      color: shirtTex ? 0xffffff : topColorHex,
      map: shirtTex || null,
      roughness: 0.82,
    });
    bottomMat = tracker.mat({ color: pal.bottom, roughness: 0.86 });

    bodyPivot.add(
      tracker.mesh(new THREE.CylinderGeometry(0.198, 0.178, 0.56, 14), topMat, {
        y: 0.27,
        sx: 1.07,
        sz: 0.72,
      }),
      tracker.mesh(new THREE.SphereGeometry(0.198, 12, 10), topMat, {
        y: 0.52,
        sx: 1.08,
        sy: 0.34,
        sz: 0.72,
      }),
      // Solid pelvis / waist hip block joining shirt & trousers cleanly inside hem
      tracker.mesh(new THREE.CylinderGeometry(0.168, 0.172, 0.14, 14), bottomMat, {
        y: -0.05,
        sx: 1.02,
        sz: 0.7,
      }),
    );

    // Optional cloth jhola / sling bag
    if (rng() > 0.55) {
      const bagMat = tracker.mat({ color: 0xb45309, roughness: 0.9 });
      bodyPivot.add(
        tracker.mesh(new THREE.BoxGeometry(0.08, 0.26, 0.22), bagMat, {
          x: 0.21,
          y: -0.02,
          z: -0.02,
        }),
      );
    }

    for (const side of [-1, 1]) {
      const lp = new THREE.Group();
      lp.position.set(side * 0.095, -0.02, 0);
      bodyPivot.add(lp);
      lp.add(
        tracker.mesh(new THREE.CylinderGeometry(0.084, 0.068, 0.78, 10), bottomMat, { y: -0.39 }),
        tracker.mesh(new THREE.BoxGeometry(0.1, 0.055, 0.21), sandalMat, { y: -0.78, z: 0.03 }),
      );
      legs.push({ pivot: lp, side });
    }
  }

  // Head + seamless neck + FULL hair dome (zero floating heads, zero bald crowns!)
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.55, 0);
  bodyPivot.add(headPivot);

  headPivot.add(
    // Neck embedded solidly down into torso shoulders
    tracker.mesh(new THREE.CylinderGeometry(0.056, 0.068, 0.17, 10), skinMat, { y: -0.035 }),
    tracker.mesh(new THREE.SphereGeometry(0.115, 14, 12), skinMat, {
      sx: 0.92,
      sy: 1.05,
      sz: 0.95,
      y: 0.09,
    }),
    // Full dark hair dome covering top, crown & back of skull cleanly
    tracker.mesh(new THREE.SphereGeometry(0.122, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), hairMat, {
      sx: 0.95,
      sy: 1.06,
      sz: 1.0,
      y: 0.1,
      z: -0.015,
      rx: -0.38,
    }),
    tracker.mesh(new THREE.SphereGeometry(0.116, 12, 8), hairMat, {
      sx: 0.92,
      sy: 0.75,
      sz: 0.72,
      y: 0.095,
      z: -0.045,
    }),
  );

  // Subtle expressive eyes
  const pedEyeMat = tracker.mat({ color: 0x181412, roughness: 0.25 });
  headPivot.add(
    tracker.mesh(new THREE.SphereGeometry(0.013, 6, 6), pedEyeMat, { x: -0.038, y: 0.1, z: 0.102 }),
    tracker.mesh(new THREE.SphereGeometry(0.013, 6, 6), pedEyeMat, { x: 0.038, y: 0.1, z: 0.102 }),
  );

  if (isFemale) {
    // Hair bun at back with tiny marigold flower accent
    headPivot.add(tracker.mesh(new THREE.SphereGeometry(0.06, 9, 8), hairMat, { y: 0.08, z: -0.118 }));
    const flowerMat = tracker.mat({ color: 0xf59e0b, roughness: 0.75 });
    headPivot.add(tracker.mesh(new THREE.SphereGeometry(0.025, 7, 6), flowerMat, { y: 0.115, z: -0.112 }));
  } else if (rng() > 0.35) {
    // Subtle mustache
    headPivot.add(tracker.mesh(new THREE.BoxGeometry(0.076, 0.018, 0.02), hairMat, { y: 0.046, z: 0.105 }));
  }

  // Arms with natural rounded shoulder caps & elbow spheres (use solid sleeve color so each arm merges to 1 mesh)
  const sleeveMat =
    topMat && !topMat.map
      ? topMat
      : tracker.mat({
          color: typeof topColorHex === 'number' ? topColorHex : 0xffffff,
          roughness: topMat?.roughness ?? 0.8,
        });
  const armOffsetX = isFemale ? 0.182 : 0.21;
  const shoulderCapR = isFemale ? 0.046 : 0.052;
  for (const side of [-1, 1]) {
    const ap = new THREE.Group();
    ap.position.set(side * armOffsetX, 0.45, 0);
    bodyPivot.add(ap);
    ap.add(
      tracker.mesh(new THREE.SphereGeometry(shoulderCapR, 9, 8), sleeveMat, { y: 0 }),
      tracker.mesh(new THREE.CylinderGeometry(shoulderCapR * 0.92, 0.042, 0.22, 9), sleeveMat, { y: -0.1 }),
      tracker.mesh(new THREE.SphereGeometry(0.039, 8, 6), skinMat, { y: -0.21 }),
      tracker.mesh(new THREE.CylinderGeometry(0.037, 0.031, 0.23, 8), skinMat, { y: -0.32 }),
      tracker.mesh(new THREE.SphereGeometry(0.035, 7, 6), skinMat, { y: -0.44 }),
    );
    arms.push({ pivot: ap, side });
  }

  // Merge static parts inside each animated pivot to cut draw calls (~29 -> ~7-8 meshes)
  const pedExcludes = new Set([headPivot, ...legs.map((l) => l.pivot), ...arms.map((a) => a.pivot)]);
  if (sashPivot) pedExcludes.add(sashPivot);
  mergeGroupByMaterial(bodyPivot, pedExcludes, tracker);
  if (sashPivot) mergeGroupByMaterial(sashPivot, new Set(), tracker);
  mergeGroupByMaterial(headPivot, new Set(), tracker);
  for (const leg of legs) mergeGroupByMaterial(leg.pivot, new Set(), tracker);
  for (const arm of arms) mergeGroupByMaterial(arm.pivot, new Set(), tracker);

  groundVisualRoot(rootGroup, visualRoot);
  const baseBodyY = bodyPivot.position.y;
  enableShadows(rootGroup);

  const baseZ = rootGroup.position.z;
  const walkSpeed = Number.isFinite(def.walkSpeed) ? def.walkSpeed : 0;
  const walkRange = Number.isFinite(def.walkRange) ? Math.max(0, def.walkRange) : 0;
  const stationary = def.stationary === true;
  let patrolDir = Math.cos(def.rotationY ?? 0) >= 0 ? 1 : -1;
  rootGroup.rotation.y = Number.isFinite(def.rotationY) ? def.rotationY : patrolDir > 0 ? 0 : Math.PI;

  let phase = def.phase ?? rng() * Math.PI * 2;

  return {
    type: 'pedestrian',
    getState() {
      return {
        state: stationary ? 'IDLE' : walkSpeed > 0 && walkRange > 0 ? 'WALKING' : 'IDLE',
        startled: false,
        cleared: false,
        x: rootGroup.position.x,
        z: rootGroup.position.z,
        type: 'pedestrian',
      };
    },
    getBounds() {
      return computeOrientedBounds(0.56 * heightScale, 1.78 * heightScale, 0.42 * heightScale, rootGroup.rotation.y);
    },
    reactToHorn() {
      return false;
    },
    update(dt) {
      const clampedDt = clamp(dt || 0, 0, 0.1);
      if (stationary) {
        phase += clampedDt * 1.4;
        bodyPivot.position.y = baseBodyY + Math.sin(phase) * 0.007;
        headPivot.rotation.y = Math.sin(phase * 0.6) * 0.16;
        return;
      }

      const rate = walkSpeed > 0 ? 3.2 + walkSpeed * 1.6 : 4.2;
      phase += clampedDt * rate;

      // Optional sidewalk patrol when caller opts in with walkSpeed & walkRange
      if (walkSpeed > 0 && walkRange > 0) {
        rootGroup.position.z += patrolDir * walkSpeed * clampedDt;
        if (rootGroup.position.z > baseZ + walkRange) {
          rootGroup.position.z = baseZ + walkRange;
          patrolDir = -1;
        } else if (rootGroup.position.z < baseZ - walkRange) {
          rootGroup.position.z = baseZ - walkRange;
          patrolDir = 1;
        }
        const targetYaw = patrolDir > 0 ? 0 : Math.PI;
        rootGroup.rotation.y = lerpAngle(rootGroup.rotation.y, targetYaw, clampedDt * 5);
      }

      const swing = Math.sin(phase);
      const legAmp = outfit === 'saree' ? 0.22 : 0.36;
      const armAmp = 0.28;

      for (const leg of legs) {
        leg.pivot.rotation.x = swing * legAmp * leg.side;
      }
      for (const arm of arms) {
        arm.pivot.rotation.x = -swing * armAmp * arm.side;
      }

      bodyPivot.position.y = baseBodyY + Math.abs(Math.cos(phase)) * 0.025;
      headPivot.rotation.y = Math.sin(phase * 0.45) * 0.1;
      if (sashPivot) {
        sashPivot.rotation.x = Math.sin(phase * 1.2) * 0.06 + 0.04;
      }
    },
    dispose() {},
  };
}

// ---------------------------------------------------------------------------
// Public Factory Contract
// ---------------------------------------------------------------------------

export function createEntity(type, def = {}, assets = null) {
  const rawType = String(type ?? 'pedestrian').toLowerCase();
  const canonicalType = TYPE_ALIASES[rawType] ?? 'pedestrian';
  if (!TYPE_ALIASES[rawType]) {
    console.warn(`[people.js] Unknown entity type "${type}", defaulting to "pedestrian".`);
  }

  const group = new THREE.Group();
  group.name = `entity_${canonicalType}`;
  group.position.set(def.x ?? 0, def.y ?? 0, def.z ?? 0);

  const seed = hashSeed(def.seed ?? `${canonicalType}:${def.x ?? 0}:${def.z ?? 0}:${def.variant ?? ''}:${def.outfit ?? ''}`);
  const rng = createRng(seed);
  const tracker = createResourceTracker();

  let impl;
  switch (canonicalType) {
    case 'gaay':
      impl = buildGaay(group, def, rng, tracker, assets);
      break;
    case 'kutta':
      impl = buildKutta(group, def, rng, tracker, assets);
      break;
    case 'traffic_cop':
      impl = buildTrafficCop(group, def, rng, tracker, assets);
      break;
    case 'pedestrian':
    default:
      impl = buildPedestrian(group, def, rng, tracker, assets);
      break;
  }

  let disposed = false;

  return {
    group,
    reactToHorn(bikePos, radius = DEFAULT_HORN_RADIUS) {
      if (disposed) return false;
      return impl.reactToHorn(bikePos, radius);
    },
    update(dt, ctx) {
      if (disposed) return;
      impl.update(dt, ctx);
    },
    getBounds() {
      return impl.getBounds();
    },
    getState() {
      return impl.getState();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (typeof impl.dispose === 'function') {
        impl.dispose();
      }
      tracker.dispose();
    },
  };
}
