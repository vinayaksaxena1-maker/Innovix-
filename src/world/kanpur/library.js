/**
 * Blender-built Kanpur models (tools/blender -> tools/pack_models.py -> public/models/kanpur).
 *
 * Every palette model shares one material, so a whole chunk of street merges into a few draw calls.
 * Geometry, materials and textures here live for the whole session: the placed copies never dispose them.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const BASE = './models/kanpur/';

const FILES = [
  'animal_gaay', 'animal_kutta',
  'npc_gupta', 'npc_man_kurta', 'npc_man_shirt', 'npc_woman_salwar', 'npc_woman_saree',
  'npc_traffic_cop', 'npc_tiwari_ride',
  'bld_house', 'bld_shop_1f', 'bld_shop_2f', 'bld_shop_3f',
  'kit_gali', 'kit_road', 'kit_shop_fronts', 'map_depot', 'map_chauraha', 'lm_green_park',
  'prop_barricade', 'prop_chai_cart', 'prop_coin', 'prop_cone', 'prop_crate',
  'prop_lamp', 'prop_sabzi_thela', 'prop_tree_a', 'prop_tree_b',
  'veh_auto', 'veh_erickshaw', 'veh_police_bike', 'veh_police_jeep',
];

/** Seats, body and roof colours of the e-rickshaw, painted into the palette cells kept free for tinting. */
const ERICKSHAW_PAINT = [
  ['#1E8580', '#F3E6CB', '#C5281E'],
  ['#2C62B0', '#F3E6CB', '#D9A21F'],
  ['#D8611C', '#F3E6CB', '#2F4A7A'],
];
const TINT_CELLS = [60, 61, 62];
const PALETTE_CELLS = 64;

let kit = null;
let pending = null;

export function getKanpurKit() {
  return kit;
}

/** Loads everything once. Resolves to null when any file fails, and the game keeps its built-in shapes. */
export function loadKanpurKit() {
  if (kit) return Promise.resolve(kit);
  pending ??= build().then(
    (k) => {
      kit = k;
      return k;
    },
    (err) => {
      pending = null;
      console.warn('[Kanpur kit] models not loaded, using built-in shapes.', err?.message ?? err);
      return null;
    },
  );
  return pending;
}

async function build() {
  const gltf = new GLTFLoader();
  const images = new THREE.TextureLoader();
  const loadTex = async (file, { color = true, pixel = false, repeat = false } = {}) => {
    const tex = await images.loadAsync(`${BASE}tex/${file}`);
    tex.flipY = false;
    if (color) tex.colorSpace = THREE.SRGBColorSpace;
    if (pixel) {
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
    }
    if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    if (!pixel) tex.anisotropy = 4;
    return tex;
  };

  const [paint, orm, emit, plaster, brick, leaves, ...scenes] = await Promise.all([
    loadTex('palette_color.png', { pixel: true }),
    loadTex('palette_orm.png', { color: false, pixel: true }),
    loadTex('palette_emit.png', { pixel: true }),
    loadTex('plaster.jpg', { repeat: true }),
    loadTex('brick.jpg', { repeat: true }),
    loadTex('neem_leaves.png'),
    ...FILES.map((name) => gltf.loadAsync(`${BASE}${name}.glb`).then((g) => g.scene)),
  ]);

  const paletteMaterial = (map) =>
    new THREE.MeshStandardMaterial({
      map,
      metalnessMap: orm,
      roughnessMap: orm,
      metalness: 1,
      roughness: 1,
      emissiveMap: emit,
      emissive: 0xffffff,
      side: THREE.DoubleSide,
    });
  const materials = {
    kr_palette: paletteMaterial(paint),
    // Vertex colour carries the paint of each house
    kr_plaster: new THREE.MeshStandardMaterial({ map: plaster, vertexColors: true, roughness: 0.92, side: THREE.DoubleSide }),
    kr_brick: new THREE.MeshStandardMaterial({ map: brick, roughness: 0.92, side: THREE.DoubleSide }),
    kr_leaves: new THREE.MeshStandardMaterial({ map: leaves, alphaTest: 0.45, roughness: 0.8, side: THREE.DoubleSide }),
  };

  const models = new Map();
  scenes.forEach((scene, i) => {
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true;
      o.receiveShadow = true;
      o.material = materials[o.material.name] ?? o.material;
      materials[o.material.name] ??= o.material;
    });
    models.set(FILES[i], scene);
  });

  const lookCache = new Map();
  return {
    materials,
    models,
    /** Paint job n of the e-rickshaw. */
    rickshawMaterial(n) {
      const i = n % ERICKSHAW_PAINT.length;
      const key = `rickshaw_${i}`;
      if (!lookCache.has(key)) lookCache.set(key, paletteMaterial(repaint(paint, ERICKSHAW_PAINT[i])));
      return lookCache.get(key);
    },
    /** Clothes / coat n of a person or animal; look 0 is the texture inside the GLB. */
    lookMaterial(name, n) {
      const base = materials[`kr_${name}`];
      if (!n) return base;
      const key = `${name}_${n}`;
      if (!lookCache.has(key)) {
        const mat = base.clone();
        lookCache.set(key, mat);
        loadTex(`${key}.webp`).then(
          (tex) => {
            mat.map = tex;
          },
          () => {}, // keeps the base look
        );
      }
      return lookCache.get(key);
    },
  };
}

function repaint(source, colors) {
  const img = source.image;
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const cell = img.width / PALETTE_CELLS;
  colors.forEach((c, i) => {
    ctx.fillStyle = c;
    ctx.fillRect(TINT_CELLS[i] * cell, 0, cell, img.height);
  });
  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  return tex;
}

/** Copies of model parts, merged into one mesh per material. */
export function createStreetBatch(k) {
  const buckets = new Map(); // material -> [{ geometry, matrix, tint }]
  const push = (material, geometry, matrix, tint = null) => {
    if (!buckets.has(material)) buckets.set(material, []);
    buckets.get(material).push({ geometry, matrix, tint });
  };

  return {
    push,
    /** only: names of the asset nodes to take; all when left out. */
    add(model, matrix, { only = null, tint = null } = {}) {
      k.models.get(model).traverse((o) => {
        if (!o.isMesh) return;
        // A mesh with two materials is loaded as a group that holds the node's name
        if (only && !only.includes(o.name) && !only.includes(o.parent.name)) return;
        push(o.material, o.geometry, new THREE.Matrix4().multiplyMatrices(matrix, o.matrixWorld), tint);
      });
    },
    /** lite: leave out parts too small to see from afar. The batch can be flushed again after either. */
    flush(group, { castShadow = true, lite = false } = {}) {
      const made = [];
      for (const [material, items] of buckets) {
        const parts = lite ? items.map((i) => ({ ...i, geometry: liteGeometry(i.geometry, material === k.materials.kr_leaves ? 2 : 1) })) : items;
        const geometry = mergeItems(parts, Boolean(material.vertexColors));
        const mesh = new THREE.Mesh(geometry, material);
        mesh.name = `kanpur_${material.name || 'street'}`;
        mesh.castShadow = castShadow;
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        group.add(mesh);
        made.push(geometry);
      }
      return () => made.forEach((g) => g.dispose());
    },
  };
}

const LITE_SIZE = 0.42; // metres: parts smaller than this in every direction go
const LITE_THICK = 0.07; // and so do rods and wires thinner than this
const liteCache = new WeakMap();

/** Only the parts that still show from afar; every: keep one part in so many, for thick foliage. */
function liteGeometry(geometry, every = 1) {
  if (liteCache.has(geometry)) return liteCache.get(geometry);
  const p = geometry.attributes.position;
  const index = geometry.index;
  const parent = new Uint32Array(p.count).map((_, i) => i);
  const find = (i) => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  // Vertices split for hard edges share a place, so join by place first
  const places = new Map();
  for (let i = 0; i < p.count; i += 1) {
    const key = `${Math.round(p.getX(i) * 1000)},${Math.round(p.getY(i) * 1000)},${Math.round(p.getZ(i) * 1000)}`;
    if (places.has(key)) parent[find(i)] = find(places.get(key));
    else places.set(key, i);
  }
  for (let i = 0; i < index.count; i += 3) {
    const root = find(index.getX(i));
    parent[find(index.getX(i + 1))] = root;
    parent[find(index.getX(i + 2))] = root;
  }
  const boxes = new Map();
  for (let i = 0; i < p.count; i += 1) {
    const root = find(i);
    if (!boxes.has(root)) boxes.set(root, new THREE.Box3());
    boxes.get(root).expandByPoint(v.fromBufferAttribute(p, i));
  }
  const keep = new Set();
  let n = 0;
  for (const [root, box] of boxes) {
    n += 1;
    if (n % every) continue;
    const [, middle, longest] = box.getSize(v).toArray().sort((a, b) => a - b);
    if (longest >= LITE_SIZE && middle >= LITE_THICK) keep.add(root);
  }
  // Compact to the vertices still in use
  const map = new Map();
  const order = [];
  const kept = [];
  for (let i = 0; i < index.count; i += 1) {
    const k = index.getX(i);
    if (!keep.has(find(k))) continue;
    if (!map.has(k)) {
      map.set(k, order.length);
      order.push(k);
    }
    kept.push(map.get(k));
  }
  const pick = (attribute, size) => {
    const out = new Float32Array(order.length * size);
    order.forEach((k, i) => {
      for (let c = 0; c < size; c += 1) out[i * size + c] = attribute.getComponent(k, c);
    });
    return new THREE.BufferAttribute(out, size);
  };
  const lite = new THREE.BufferGeometry();
  lite.setAttribute('position', pick(p, 3));
  lite.setAttribute('normal', pick(geometry.attributes.normal, 3));
  lite.setAttribute('uv', pick(geometry.attributes.uv, 2));
  lite.setIndex(kept);
  liteCache.set(geometry, lite);
  return lite;
}

const v = new THREE.Vector3();
const n3 = new THREE.Matrix3();
const WHITE = new THREE.Color(1, 1, 1);

function mergeItems(items, colors) {
  let verts = 0;
  let count = 0;
  for (const { geometry } of items) {
    verts += geometry.attributes.position.count;
    count += geometry.index.count;
  }
  const position = new Float32Array(verts * 3);
  const normal = new Int8Array(verts * 4);
  const uv = new Float32Array(verts * 2);
  const color = colors ? new Uint8Array(verts * 4) : null;
  const index = verts > 65535 ? new Uint32Array(count) : new Uint16Array(count);
  let at = 0;
  let ai = 0;
  for (const { geometry, matrix, tint } of items) {
    const { position: p, normal: n, uv: t } = geometry.attributes;
    n3.getNormalMatrix(matrix);
    const c = tint ?? WHITE;
    for (let i = 0; i < p.count; i += 1) {
      const o = at + i;
      v.fromBufferAttribute(p, i).applyMatrix4(matrix).toArray(position, o * 3);
      v.fromBufferAttribute(n, i).applyMatrix3(n3).normalize();
      normal[o * 4] = Math.round(v.x * 127);
      normal[o * 4 + 1] = Math.round(v.y * 127);
      normal[o * 4 + 2] = Math.round(v.z * 127);
      uv[o * 2] = t.getX(i);
      uv[o * 2 + 1] = t.getY(i);
      if (color) {
        color[o * 4] = c.r * 255;
        color[o * 4 + 1] = c.g * 255;
        color[o * 4 + 2] = c.b * 255;
        color[o * 4 + 3] = 255;
      }
    }
    const src = geometry.index;
    for (let i = 0; i < src.count; i += 1) index[ai + i] = src.getX(i) + at;
    at += p.count;
    ai += src.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  // The fourth byte only keeps each row aligned; the shader reads xyz
  const packed = new THREE.InterleavedBuffer(normal, 4);
  g.setAttribute('normal', new THREE.InterleavedBufferAttribute(packed, 3, 0, true));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (color) g.setAttribute('color', new THREE.BufferAttribute(color, 4, true));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

let shadowMaterial = null;
const shadowPlane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

/** Soft dark patch that keeps moving things on the ground, also on the low tier without shadows. */
export function contactShadow(width, length) {
  if (!shadowMaterial) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
    g.addColorStop(0, 'rgba(0,0,0,.62)');
    g.addColorStop(0.55, 'rgba(0,0,0,.34)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    shadowMaterial = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false });
  }
  const mesh = new THREE.Mesh(shadowPlane, shadowMaterial);
  mesh.scale.set(width, 1, length);
  mesh.position.y = 0.016;
  mesh.renderOrder = 1;
  return mesh;
}
