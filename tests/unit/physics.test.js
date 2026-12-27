import { describe, it, expect, beforeAll } from 'vitest';
import {
  COLLISION_GROUPS,
  initPhysics,
  createPhysicsWorld,
  syncMeshToBody,
} from '../../src/core/physics.js';

describe('physics.js (real Rapier3D WASM)', () => {
  beforeAll(async () => {
    await initPhysics();
    // Repeated init must resolve cleanly
    await initPhysics();
  });

  it('drops a dynamic body onto a static floor and emits collision events via EventQueue', () => {
    const physics = createPhysicsWorld({ x: 0, y: -9.81, z: 0 });
    expect(COLLISION_GROUPS.PLAYER).toBeGreaterThan(0);

    const floor = physics.addStaticBox({
      x: 0,
      y: -0.5,
      z: 0,
      hx: 10,
      hy: 0.5,
      hz: 10,
      userData: { kind: 'floor' },
    });
    const crate = physics.addDynamicBox({
      x: 0,
      y: 2.0,
      z: 0,
      hx: 0.5,
      hy: 0.5,
      hz: 0.5,
      restitution: 0.1,
      userData: { kind: 'crate' },
    });

    const startY = crate.body.translation().y;
    const collisionEvents = [];

    for (let i = 0; i < 90; i += 1) {
      physics.step(1 / 60);
      physics.drainCollisions((ev) => {
        collisionEvents.push(ev);
      });
    }

    const endY = crate.body.translation().y;
    expect(endY).toBeLessThan(startY);
    expect(endY).toBeGreaterThan(0.35);
    expect(endY).toBeLessThan(0.75);
    expect(collisionEvents.length).toBeGreaterThan(0);
    expect(collisionEvents.some((e) => e.started === true)).toBe(true);

    // Test syncMeshToBody
    const fakeMesh = {
      position: { set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
      quaternion: { set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; } },
    };
    syncMeshToBody(fakeMesh, crate);
    expect(fakeMesh.position.y).toBeCloseTo(endY, 4);

    // Kinematic target + sensor + cleanup
    const sensor = physics.addSensorBox({
      x: 0,
      y: 1,
      z: 5,
      hx: 1,
      hy: 1,
      hz: 1,
      userData: { kind: 'sensor' },
    });
    const mover = physics.addKinematicBox({ x: 0, y: 1, z: 0, hx: 0.5, hy: 0.5, hz: 0.5 });
    expect(physics.setKinematicTarget(mover, { x: 2, y: 1, z: 3 }, { x: 0, y: 0.5, z: 0 })).toBe(true);
    physics.step(1 / 60);
    expect(mover.body.translation().x).toBeCloseTo(2, 2);

    expect(physics.removeBody(crate)).toBe(true);
    expect(physics.removeBody(crate)).toBe(false);
    expect(physics.removeBody(sensor)).toBe(true);
    expect(physics.removeBody(floor)).toBe(true);
    expect(physics.removeBody(mover)).toBe(true);

    physics.dispose();
    // Double dispose is safe
    expect(() => physics.dispose()).not.toThrow();
  });
});
