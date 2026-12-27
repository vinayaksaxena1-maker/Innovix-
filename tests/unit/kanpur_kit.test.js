import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getLevelById } from '../../src/core/levels.js';
import { generateLevelLayout } from '../../src/core/map_gen.js';
import { policePosts } from '../../src/world/kanpur/police.js';

const DIR = new URL('../../public/models/kanpur/', import.meta.url);
const SRC = new URL('../../src/world/kanpur/', import.meta.url);
const file = (name) => new URL(name, DIR);
const code = (name) => readFileSync(new URL(name, SRC), 'utf8');

function readGLB(name) {
  const buf = readFileSync(file(`${name}.glb`));
  return JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
}
const nodes = (name) => readGLB(name).nodes.map((n) => n.name);
const PEOPLE = ['npc_gupta', 'npc_man_kurta', 'npc_man_shirt', 'npc_woman_salwar', 'npc_woman_saree'];
const ANIMALS = ['animal_gaay', 'animal_kutta'];

describe('Kanpur model kit', () => {
  it('has every model and look the code asks for', () => {
    const list = code('library.js').match(/const FILES = \[([\s\S]*?)\];/)[1];
    const names = [...list.matchAll(/'(\w+)'/g)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(25);
    for (const name of names) expect(existsSync(file(`${name}.glb`)), name).toBe(true);
    for (const name of [...PEOPLE.slice(1), ...ANIMALS]) {
      for (const look of [1, 2, 3]) expect(existsSync(file(`tex/${name}_${look}.webp`)), `${name}_${look}`).toBe(true);
    }
  });

  it('has the bones and detail levels the walk cycles move', () => {
    const human = ['spine_01', 'spine_02', 'spine_03', 'Head', ...['thigh', 'calf', 'foot', 'upperarm', 'lowerarm', 'hand'].flatMap((b) => [`${b}_l`, `${b}_r`])];
    for (const name of PEOPLE) expect(nodes(name)).toEqual(expect.arrayContaining([...human, 'near', 'far']));
    // Bablu sits still from the hips down, so only his upper body is moved
    expect(nodes('npc_bablu')).toEqual(expect.arrayContaining(human.filter((b) => !/^(calf|foot|thigh|spine_02)/.test(b))));
    const legs = ['fl', 'fr', 'bl', 'br'].flatMap((l) => [`up_${l}`, `lo_${l}`]);
    for (const name of ANIMALS) expect(nodes(name)).toEqual(expect.arrayContaining([...legs, 'neck', 'head', 'tail_1', 'tail_2', 'near', 'far']));
  });

  it('has the police parts the game moves', () => {
    expect(nodes('veh_police_bike')).toEqual(expect.arrayContaining(['motorcycle_wheel_front', 'motorcycle_wheel_rear', 'siren_red', 'siren_blue', 'siren_top']));
    expect(nodes('veh_police_jeep')).toEqual(expect.arrayContaining(['siren_red', 'siren_blue']));
    expect(nodes('npc_tiwari_ride')).toEqual(expect.arrayContaining(['spine_02', 'Head', 'near', 'far']));
    expect(nodes('npc_traffic_cop')).toEqual(expect.arrayContaining(['spine_02', 'Head', 'lowerarm_r', 'near', 'far']));
  });

  it('puts the Level 1 police post on the footpath beside the barricade', () => {
    const layout = generateLevelLayout(getLevelById(1));
    const posts = policePosts(layout);
    expect(posts).toHaveLength(1);
    const bar = layout.obstacles.find((o) => o.type === 'barricade');
    expect(posts[0]).toEqual({ chunkIndex: 7, side: Math.sign(bar.x), z: bar.z });
  });

  it('has a shop interior for every shop board', () => {
    const shops = [...code('street.js').match(/const SHOPS = \[([\s\S]*?)\n\];/)[1].matchAll(/^ {2}\['(\w+)'/gm)].map((m) => `shop_${m[1]}`);
    expect(shops).toHaveLength(12);
    expect(nodes('kit_shop_fronts')).toEqual(expect.arrayContaining(shops));
  });

  it('stays inside the phone download budget', () => {
    const size = (url) => readdirSync(url, { withFileTypes: true })
      .reduce((sum, e) => sum + (e.isFile() ? statSync(new URL(e.name, url)).size : 0), 0);
    expect((size(DIR) + size(file('tex/'))) / 1024 / 1024).toBeLessThan(10);
  });
});
