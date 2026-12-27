/**
 * Rapier3D WASM physics wrapper using @dimforge/rapier3d-compat (base64-embedded WASM).
 * Always call `await initPhysics()` before calling `createPhysicsWorld()`.
 */

import RAPIER from '@dimforge/rapier3d-compat';

const BIT_GROUND = 0x0001;
const BIT_PLAYER = 0x0002;
const BIT_TRAFFIC = 0x0004;
const BIT_PROP = 0x0008;
const BIT_BARRICADE = 0x0010;
const BIT_ANIMAL = 0x0020;
const BIT_SENSOR = 0x0040;
const BIT_POLICE = 0x0080;
const BIT_ALL = 0xffff;

export function makeInteractionGroups(membership, filter = BIT_ALL) {
  return ((membership & 0xffff) << 16) | (filter & 0xffff);
}

export const COLLISION_GROUPS = Object.freeze({
  GROUND: BIT_GROUND,
  PLAYER: BIT_PLAYER,
  TRAFFIC: BIT_TRAFFIC,
  PROP: BIT_PROP,
  BARRICADE: BIT_BARRICADE,
  ANIMAL: BIT_ANIMAL,
  SENSOR: BIT_SENSOR,
  POLICE: BIT_POLICE,
  ALL: BIT_ALL,
  DEFAULT_GROUP: makeInteractionGroups(BIT_ALL, BIT_ALL),
  GROUND_GROUP: makeInteractionGroups(BIT_GROUND, BIT_ALL),
  PLAYER_GROUP: makeInteractionGroups(BIT_PLAYER, BIT_ALL),
  SENSOR_GROUP: makeInteractionGroups(BIT_SENSOR, BIT_PLAYER | BIT_POLICE),
});

let initPromise = null;
let rapierReady = false;

export async function initPhysics() {
  if (rapierReady) {
    return RAPIER;
  }
  if (!initPromise) {
    initPromise = Promise.resolve(RAPIER.init())
      .then(() => {
        rapierReady = true;
        return RAPIER;
      })
      .catch((err) => {
        initPromise = null;
        throw err;
      });
  }
  return initPromise;
}

function assertReady() {
  if (!rapierReady) {
    throw new Error('Physics not initialized. Call `await initPhysics()` before createPhysicsWorld().');
  }
}

function toQuaternion(rot) {
  if (!rot) {
    return { x: 0, y: 0, z: 0, w: 1 };
  }
  if (typeof rot.w === 'number') {
    return { x: rot.x ?? 0, y: rot.y ?? 0, z: rot.z ?? 0, w: rot.w };
  }
  // Euler XYZ radians fallback for convenient box placement
  const rx = rot.x ?? 0;
  const ry = rot.y ?? 0;
  const rz = rot.z ?? 0;
  const cx = Math.cos(rx * 0.5);
  const sx = Math.sin(rx * 0.5);
  const cy = Math.cos(ry * 0.5);
  const sy = Math.sin(ry * 0.5);
  const cz = Math.cos(rz * 0.5);
  const sz = Math.sin(rz * 0.5);
  return {
    x: sx * cy * cz + cx * sy * sz,
    y: cx * sy * cz - sx * cy * sz,
    z: cx * cy * sz + sx * sy * cz,
    w: cx * cy * cz - sx * sy * sz,
  };
}

export function createPhysicsWorld(gravity = { x: 0, y: -9.81, z: 0 }) {
  assertReady();

  const world = new RAPIER.World(gravity);
  const eventQueue = new RAPIER.EventQueue(true);
  const bodyRecords = new Map();
  const colliderRecords = new Map();
  let disposed = false;

  function resolveRecord(handleOrRecord) {
    if (handleOrRecord == null) return null;
    if (typeof handleOrRecord === 'number') {
      return bodyRecords.get(handleOrRecord) ?? null;
    }
    if (typeof handleOrRecord === 'object' && typeof handleOrRecord.handle === 'number') {
      return bodyRecords.get(handleOrRecord.handle) ?? null;
    }
    return null;
  }

  function registerBody(body, collider, type, userData) {
    const record = {
      handle: body.handle,
      colliderHandle: collider.handle,
      body,
      collider,
      type,
      userData: userData ?? null,
    };
    bodyRecords.set(body.handle, record);
    colliderRecords.set(collider.handle, record);
    return record;
  }

  function createBoxColliderDesc(def, isSensor = false) {
    const hx = def.hx ?? (def.width ?? 1) * 0.5;
    const hy = def.hy ?? (def.height ?? 1) * 0.5;
    const hz = def.hz ?? (def.depth ?? 1) * 0.5;
    const colDesc = RAPIER.ColliderDesc.cuboid(hx, hy, hz);

    if (typeof def.friction === 'number') colDesc.setFriction(def.friction);
    if (typeof def.restitution === 'number') colDesc.setRestitution(def.restitution);
    if (typeof def.density === 'number') colDesc.setDensity(def.density);
    if (typeof def.mass === 'number' && def.mass > 0) colDesc.setMass(def.mass);

    if (isSensor || def.sensor) {
      colDesc.setSensor(true);
    }

    if (def.activeEvents !== false) {
      colDesc.setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    }

    if (typeof def.collisionGroups === 'number') {
      colDesc.setCollisionGroups(def.collisionGroups);
    } else if (typeof def.group === 'number') {
      colDesc.setCollisionGroups(def.group);
    }

    return colDesc;
  }

  function applyBodyTransform(bodyDesc, def) {
    bodyDesc.setTranslation(def.x ?? 0, def.y ?? 0, def.z ?? 0);
    if (def.rot || def.rx || def.ry || def.rz) {
      bodyDesc.setRotation(
        toQuaternion(def.rot ?? { x: def.rx ?? 0, y: def.ry ?? 0, z: def.rz ?? 0 }),
      );
    }
  }

  function addStaticBox(def = {}) {
    if (disposed) return null;
    const bodyDesc = RAPIER.RigidBodyDesc.fixed();
    applyBodyTransform(bodyDesc, def);
    const body = world.createRigidBody(bodyDesc);
    const colDesc = createBoxColliderDesc(def, false);
    const collider = world.createCollider(colDesc, body);
    return registerBody(body, collider, 'static', def.userData);
  }

  function addDynamicBox(def = {}) {
    if (disposed) return null;
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic();
    applyBodyTransform(bodyDesc, def);
    if (typeof def.linearDamping === 'number') bodyDesc.setLinearDamping(def.linearDamping);
    if (typeof def.angularDamping === 'number') bodyDesc.setAngularDamping(def.angularDamping);
    if (def.lockRotations) bodyDesc.lockRotations();
    if (def.ccd) bodyDesc.setCcdEnabled(true);
    const body = world.createRigidBody(bodyDesc);
    const colDesc = createBoxColliderDesc(def, false);
    const collider = world.createCollider(colDesc, body);
    return registerBody(body, collider, 'dynamic', def.userData);
  }

  function addKinematicBox(def = {}) {
    if (disposed) return null;
    const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased();
    applyBodyTransform(bodyDesc, def);
    const body = world.createRigidBody(bodyDesc);
    const colDesc = createBoxColliderDesc(def, false);
    const collider = world.createCollider(colDesc, body);
    return registerBody(body, collider, 'kinematic', def.userData);
  }

  function addSensorBox(def = {}) {
    if (disposed) return null;
    const bodyDesc = def.kinematic
      ? RAPIER.RigidBodyDesc.kinematicPositionBased()
      : RAPIER.RigidBodyDesc.fixed();
    applyBodyTransform(bodyDesc, def);
    const body = world.createRigidBody(bodyDesc);
    const colDesc = createBoxColliderDesc(def, true);
    const collider = world.createCollider(colDesc, body);
    return registerBody(body, collider, 'sensor', def.userData);
  }

  function setKinematicTarget(handle, pos, rot) {
    if (disposed) return false;
    const record = resolveRecord(handle);
    if (!record) return false;
    const { body } = record;
    const isKinematic = body.isKinematic();
    if (pos) {
      const targetPos = { x: pos.x ?? 0, y: pos.y ?? 0, z: pos.z ?? 0 };
      if (isKinematic) {
        body.setNextKinematicTranslation(targetPos);
      } else {
        body.setTranslation(targetPos, true);
      }
    }
    if (rot) {
      const q = toQuaternion(rot);
      if (isKinematic) {
        body.setNextKinematicRotation(q);
      } else {
        body.setRotation(q, true);
      }
    }
    return true;
  }

  function removeBody(handle) {
    if (disposed) return false;
    const record = resolveRecord(handle);
    if (!record) return false;
    colliderRecords.delete(record.colliderHandle);
    bodyRecords.delete(record.handle);
    try {
      world.removeRigidBody(record.body);
    } catch {
      // Body may already have been freed externally
    }
    return true;
  }

  function step(dt = 1 / 60) {
    if (disposed) return;
    const clampedDt = Math.min(Math.max(dt, 1 / 240), 0.05);
    world.timestep = clampedDt;
    world.step(eventQueue);
  }

  function drainCollisions(cb) {
    if (disposed || typeof cb !== 'function') return;
    eventQueue.drainCollisionEvents((handle1, handle2, started) => {
      const rec1 = colliderRecords.get(handle1) ?? null;
      const rec2 = colliderRecords.get(handle2) ?? null;
      cb({
        handle1,
        handle2,
        started,
        record1: rec1,
        record2: rec2,
        userData1: rec1?.userData ?? null,
        userData2: rec2?.userData ?? null,
      });
    });
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    bodyRecords.clear();
    colliderRecords.clear();
    try {
      eventQueue.free();
    } catch {
      // Ignore already freed queue
    }
    try {
      world.free();
    } catch {
      // Ignore already freed world
    }
  }

  return {
    world,
    eventQueue,
    step,
    addStaticBox,
    addDynamicBox,
    addKinematicBox,
    addSensorBox,
    setKinematicTarget,
    removeBody,
    drainCollisions,
    dispose,
  };
}

export function syncMeshToBody(mesh, bodyOrRecord) {
  if (!mesh || !bodyOrRecord) return;
  const body = bodyOrRecord.body ?? bodyOrRecord;
  if (typeof body.translation !== 'function' || typeof body.rotation !== 'function') return;
  const t = body.translation();
  const r = body.rotation();
  mesh.position.set(t.x, t.y, t.z);
  mesh.quaternion.set(r.x, r.y, r.z, r.w);
}
