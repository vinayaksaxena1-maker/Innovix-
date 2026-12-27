/** Kanpur street: rows of houses and shops, trees, lamps and landmarks for one 60 m chunk, plus loose props. */
import * as THREE from 'three';
import { CHUNK_LENGTH, ROAD_HALF_WIDTH } from '../../core/levels.js';
import { createStreetBatch } from './library.js';

const FRONT_X = ROAD_HALF_WIDTH + 3.08; // building line, just behind the footpath
const PATH_Y = 0.22;
const PLAZA_X = 21.5;

const PAINTS = ['#EAD9B8', '#D9A14A', '#C98078', '#7FB3A0', '#C4704E', '#8FB9D3'].map((c) => new THREE.Color(c));
const DEPOT_PAINT = new THREE.Color('#F1E2C2');
const EARTH = new THREE.Color('#8A7458');

const SHOPS = [
  ['sweets', 'शर्मा स्वीट्स', 'SHARMA SWEETS', '#9a3412', '#fde047'],
  ['kapda', 'बजाज क्लॉथ हाउस', 'BAJAJ CLOTH HOUSE', '#701a75', '#fde68a'],
  ['electronics', 'नवीन इलेक्ट्रॉनिक्स', 'NAVEEN ELECTRONICS', '#0f2a52', '#7dd3fc'],
  ['paan', 'पंडित जी पान भंडार', 'PANDIT PAAN BHANDAR', '#14532d', '#fed7aa'],
  ['chai_stall', 'मोहन टी स्टॉल', 'MOHAN TEA STALL', '#b91c1c', '#ffd166'],
  ['kirana', 'गुप्ता किराना', 'GUPTA KIRANA', '#1d4ed8', '#fef08a'],
  ['bakery', 'न्यू कानपुर बेकरी', 'NEW KANPUR BAKERY', '#7c2d12', '#ffedd5'],
  ['pharmacy', 'त्रिवेदी मेडिकल', 'TRIVEDI MEDICAL', '#065f46', '#ecfdf5'],
  ['cycle_repair', 'पप्पू साइकिल रिपेयर', 'PAPPU CYCLE REPAIR', '#334155', '#fde047'],
  ['stationery', 'शुक्ला बुक डिपो', 'SHUKLA BOOK DEPOT', '#1e40af', '#fde047'],
  ['dairy', 'केसर डेयरी', 'KESAR DAIRY', '#92400e', '#fef08a'],
  ['hardware', 'कानपुर हार्डवेयर', 'KANPUR HARDWARE', '#7f1d1d', '#fbbf24'],
];
// [height, depth] of each building's plain shadow block
const BLOCKS = { bld_house: [8.6, 6], bld_shop_1f: [4.9, 6], bld_shop_2f: [8.6, 6], bld_shop_3f: [12.6, 6], map_depot: [8, 6] };
const BOARD = { width: 3.3, height: 0.66, y: 3.51, z: 0.132 }; // the blank board on every bld_shop_*

// Draws nothing itself; it only lets the block below throw a shadow
const shadowOnly = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
shadowOnly.name = 'shadow_blocks';
const unitBox = new THREE.BoxGeometry(1, 1, 1);

let boardMaterial = null;
const boardPlanes = [];

/** All shop names on one texture, so every board in the street is one draw. */
function boards() {
  if (boardMaterial) return boardMaterial;
  const W = 512;
  const H = 102;
  const canvas = document.createElement('canvas');
  canvas.width = W * 2;
  canvas.height = H * 6;
  const ctx = canvas.getContext('2d');
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  SHOPS.forEach(([, hindi, english, bg, ink], i) => {
    const x = (i % 2) * W;
    const y = Math.floor(i / 2) * H;
    ctx.fillStyle = bg;
    ctx.fillRect(x, y, W, H);
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3;
    ctx.strokeRect(x + 7, y + 7, W - 14, H - 14);
    ctx.fillStyle = ink;
    ctx.font = '700 46px "Noto Sans Devanagari", sans-serif';
    ctx.fillText(hindi, x + W / 2, y + 42, W - 48);
    ctx.font = '600 19px "Noto Sans Devanagari", sans-serif';
    ctx.fillText(english, x + W / 2, y + 80, W - 48);

    const plane = new THREE.PlaneGeometry(BOARD.width, BOARD.height);
    const uv = plane.attributes.uv;
    for (let k = 0; k < 4; k += 1) {
      uv.setXY(k, (x + uv.getX(k) * W) / canvas.width, 1 - (y + (1 - uv.getY(k)) * H) / canvas.height);
    }
    boardPlanes[i] = plane;
  });
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  boardMaterial = new THREE.MeshStandardMaterial({ map, roughness: 0.6 });
  boardMaterial.name = 'boards';
  return boardMaterial;
}

function seeded(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

const at = (x, y, z, yaw = 0, scale = 1) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(scale, scale, scale));

/** Fill a length (even number of metres) with 6 m plots and as few 4 m ones as it takes. */
function plots(length, rand) {
  let narrow = 0;
  while ((length - narrow * 4) % 6) narrow += 1;
  if (length - narrow * 4 >= 24 && rand() < 0.5) narrow += 3;
  const out = [...Array(narrow).fill(4), ...Array((length - narrow * 4) / 6).fill(6)];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Plan one side from the start of the chunk (z = 0) to its end: [kind, width]. */
function planSide(chunk, side, rand) {
  const row = (length) => plots(length, rand).map((w) => ['plot', w]);
  if (chunk.isSpawnChunk && side < 0) return [['plot', 6], ['plot', 6], ['depot', 8], ...row(CHUNK_LENGTH - 20)];
  if (chunk.isDropChunk && side < 0) return [...row(CHUNK_LENGTH - 18), ['green_park', 18]];
  if (chunk.shortcutSide === side) return [['plot', 6], ...Array(8).fill(['gali_wall', 6]), ['plot', 6]];
  if (chunk.type === 'chauraha_busy') return [...row(24), ['plaza', 12], ...row(24)];
  return row(CHUNK_LENGTH);
}

/**
 * Buildings and street furniture of a chunk, in chunk space (z runs from 0 to -60).
 * tier only changes how many trees and lamps there are. clear: { side, from, to } stretches of footpath kept free of both.
 */
export function createKitStreet(kit, chunk, tier, clear = []) {
  const rand = seeded(chunk.index * 7919 + 71);
  const group = new THREE.Group();
  group.name = `kanpur_street_${chunk.index}`;
  // Two halves of 30 m, so the far one can be the lite version and the ones out of view are skipped
  const halves = [0, 1].map(() => ({
    houses: createStreetBatch(kit), // detailed, throw no shadow themselves
    blocks: createStreetBatch(kit), // plain boxes that throw it: a tenth of the shadow work
    decor: createStreetBatch(kit),
  }));
  const half = (matrix) => halves[matrix.elements[14] > -CHUNK_LENGTH / 2 ? 0 : 1];
  const batch = {
    add: (model, matrix, opts) => half(matrix).decor.add(model, matrix, opts),
    push: (material, geometry, matrix, tint) => half(matrix).decor.push(material, geometry, matrix, tint),
  };
  const boardMat = boards();
  let paint = Math.floor(rand() * PAINTS.length);
  let shop = Math.floor(rand() * SHOPS.length);

  const house = (model, width, matrix, tint) => {
    const { houses, blocks } = half(matrix);
    houses.add(model, matrix, { tint });
    const [h, d] = BLOCKS[model];
    const box = new THREE.Matrix4().makeScale(width, h, d - 0.3).setPosition(0, h / 2, -d / 2 - 0.15);
    blocks.push(shadowOnly, unitBox, box.premultiply(matrix));
  };

  const building = (x, z, yaw, width) => {
    const tint = PAINTS[paint % PAINTS.length];
    paint += 1 + Math.floor(rand() * 2);
    if (width === 6 && rand() < 0.16) {
      house('bld_house', width, at(x, 0, z, yaw), tint);
      return;
    }
    const model = width === 4 ? 'bld_shop_3f' : rand() < 0.42 ? 'bld_shop_1f' : 'bld_shop_2f';
    house(model, width, at(x, 0, z, yaw), tint);
    const i = shop % SHOPS.length;
    shop += 1;
    const { houses } = half(at(x, 0, z));
    houses.add('kit_shop_fronts', at(x, 0.32, z, yaw), { only: [`shop_${SHOPS[i][0]}`] });
    houses.push(boardMat, boardPlanes[i], at(x, 0, z, yaw).multiply(at(0, BOARD.y, BOARD.z)));
  };

  for (const side of [-1, 1]) {
    const yaw = (-side * Math.PI) / 2;
    const x = side * FRONT_X;
    const blocked = clear.filter((c) => c.side === side).map((c) => [c.from, c.to]); // [from, to] of the footpath that trees and lamps stay out of
    let z = 0;
    for (const [kind, width] of planSide(chunk, side, rand)) {
      const mid = z - width / 2;
      if (kind === 'plot') building(x, mid, yaw, width);
      if (kind === 'depot') house('map_depot', width, at(x, 0, mid, yaw), DEPOT_PAINT);
      if (kind === 'gali_wall') batch.add('kit_gali', at(side * (FRONT_X + 1.05), 0, mid, yaw), { only: ['gali_wall'] });
      if (kind === 'green_park') {
        batch.add('lm_green_park', at(x, 0, mid, yaw), { only: ['green_park', 'sign'] });
        for (const dz of [-15, 13]) batch.add('lm_green_park', at(side * 27, 0, mid + dz, yaw), { only: ['floodlight'] });
      }
      if (kind === 'plaza') {
        // Mouth of the cross street: earth, two houses closing the view, and a chhatri on the left
        batch.push(kit.materials.kr_plaster, new THREE.PlaneGeometry(14, width + 1).rotateX(-Math.PI / 2), at(side * (FRONT_X + 6.6), 0.02, mid), EARTH);
        building(side * PLAZA_X, mid + 3, yaw, 6);
        building(side * PLAZA_X, mid - 3, yaw, 6);
        if (side < 0) batch.add('map_chauraha', at(side * 14.6, 0, mid), { only: ['chhatri'] });
        else {
          batch.add('prop_tree_a', at(side * 14.2, 0, mid, 1.2));
          batch.add('map_chauraha', at(side * 7.95, PATH_Y, z + 0.6), { only: ['signal', 'lamp_green'] });
        }
      }
      if (kind !== 'plot' && kind !== 'depot') blocked.push([z - width, z]);
      z -= width;
    }

    const free = (pz) => !blocked.some(([from, to]) => pz > from - 1.5 && pz < to + 1.5);
    const trees = tier === 'high' ? 4 : tier === 'medium' ? 3 : 2;
    for (let i = 0; i < trees; i += 1) {
      const tz = -((i + 0.5) / trees) * CHUNK_LENGTH + (side > 0 ? 4 : -4) + rand() * 3;
      const nearArch = (chunk.isSpawnChunk && tz > -21) || (chunk.isDropChunk && tz < -36);
      if (free(tz) && !nearArch) batch.add(rand() < 0.5 ? 'prop_tree_a' : 'prop_tree_b', at(side * 8.2, PATH_Y, tz, rand() * 6.28, 0.9 + rand() * 0.15));
    }
    for (const lz of tier === 'low' ? [-27] : [-17, -46]) {
      if (free(lz) && !(chunk.isSpawnChunk && lz > -21) && !chunk.isDropChunk) batch.add('prop_lamp', at(side * 7.95, PATH_Y, lz, yaw));
    }
  }

  // Worn details on the road itself
  if (!chunk.isSpawnChunk && !chunk.isDropChunk) {
    batch.add('kit_road', at(-3.6 + rand() * 7, 0, -12 - rand() * 36, rand() * 3), { only: ['manhole'] });
    if (!chunk.shortcutSide) {
      for (const side of [-1, 1]) batch.add('kit_road', at(side * 7.5, 0, -8 - rand() * 44, side < 0 ? Math.PI : 0), { only: ['broken_edge'] });
    }
  }
  const disposers = [];
  const levels = halves.map(({ houses, blocks, decor }, i) => {
    const near = new THREE.Group();
    const far = new THREE.Group();
    group.add(near, far);
    disposers.push(houses.flush(near, { castShadow: false }), decor.flush(near, { castShadow: tier !== 'low' }));
    if (tier !== 'low') disposers.push(blocks.flush(near));
    disposers.push(houses.flush(far, { castShadow: false, lite: true }), decor.flush(far, { castShadow: false, lite: true }));
    return { near, far, z: (-(i + 0.5) * CHUNK_LENGTH) / 2 };
  });

  return {
    group,
    /** viewZ: camera position in chunk space. */
    setDetail(viewZ, distance) {
      for (const { near, far, z } of levels) {
        near.visible = Math.abs(z - viewZ) - CHUNK_LENGTH / 4 < distance;
        far.visible = !near.visible;
      }
    },
    dispose: () => disposers.forEach((d) => d()),
  };
}

/** Collider sizes are those of the props in props.js, so crashes feel the same. */
const PROPS = {
  sabzi_thela: { model: 'prop_sabzi_thela', yaw: Math.PI / 2, size: { x: 1.977, y: 2.589, z: 2.534 }, knockable: true },
  barricade: { model: 'prop_barricade', stretch: 1.2, size: { x: 2.687, y: 1.485, z: 0.72 }, knockable: true },
  cone: { model: 'prop_cone', size: { x: 0.38, y: 0.75, z: 0.38 }, knockable: true },
  crate: { model: 'prop_crate', size: { x: 0.82, y: 0.82, z: 0.82 }, knockable: true },
  chai_tapri: { model: 'prop_chai_cart', size: { x: 2.86, y: 2.563, z: 2.019 }, knockable: false },
  coin_pickup: { model: 'prop_coin', size: { x: 0.68, y: 0.832, z: 0.68 }, knockable: true },
};

/** Returns null for a type that has no Blender model. */
export function createKitProp(kit, type) {
  const spec = PROPS[type];
  if (!spec) return null;
  const group = new THREE.Group();
  group.name = `prop_${type}`;
  const model = kit.models.get(spec.model).clone(true);
  model.rotation.y = spec.yaw ?? 0;
  model.scale.x = spec.stretch ?? 1;
  group.add(model);
  return { group, colliderSize: { ...spec.size }, knockable: spec.knockable, dispose() {} };
}
