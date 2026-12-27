import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// createBike() finds these nodes by name to spin the wheels and turn the handlebar.
function readGLB(path) {
  const buf = readFileSync(new URL(path, import.meta.url));
  return JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'));
}

describe('hero bike GLB', () => {
  const gltf = readGLB('../../public/models/kanpur/hero_bike.glb');

  it('has the nodes the game animates', () => {
    const names = gltf.nodes.map((n) => n.name);
    for (const name of ['motorcycle_body', 'motorcycle_steering', 'motorcycle_wheel_front', 'motorcycle_wheel_rear', 'delivery_box']) {
      expect(names).toContain(name);
    }
  });

  it('stays inside the phone budget', () => {
    const prims = gltf.meshes.flatMap((m) => m.primitives);
    const tris = prims.reduce((sum, p) => sum + gltf.accessors[p.indices].count / 3, 0);
    expect(tris).toBeLessThanOrEqual(25000);
    expect(prims.length).toBeLessThanOrEqual(8);
  });
});
