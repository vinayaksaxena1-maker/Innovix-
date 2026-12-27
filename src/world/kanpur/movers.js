/** Kanpur people, animals and vehicles. Each factory returns the same handle as people.js / vehicles.js. */
import * as THREE from 'three';
import { clone as cloneRig } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { computeOrientedBounds, createAnimalStateMachine } from '../people.js';
import { contactShadow, createStreetBatch } from './library.js';

const DEG = Math.PI / 180;
const HIP = 0.86; // metres; turns leg swing into ground covered, so feet do not slide

const eye = new THREE.Vector3();
let nearDistance = 14;

/** Called once per frame: figures closer than `distance` use the detailed mesh. */
export function setViewer(position, distance) {
  eye.copy(position);
  nearDistance = distance;
}

/** Metres between the camera and a figure or vehicle, along the ground. */
export const viewerDistance = (group) => Math.hypot(group.position.x - eye.x, group.position.z - eye.z);

const restCache = new Map(); // model name -> bone name -> rest pose and model axes in the parent's frame

function restPose(name, root) {
  if (restCache.has(name)) return restCache.get(name);
  const rest = {};
  root.updateMatrixWorld(true);
  root.traverse((b) => {
    if (!b.isBone) return;
    const toParent = b.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
    rest[b.name] = {
      q: b.quaternion.clone(),
      axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((a) => new THREE.Vector3(...a).applyQuaternion(toParent)),
    };
  });
  restCache.set(name, rest);
  return rest;
}

export function createFigure(kit, name, look, height) {
  const rest = restPose(name, kit.models.get(name));
  const model = cloneRig(kit.models.get(name));
  const bones = {};
  const level = {};
  model.traverse((o) => {
    if (o.isBone) bones[o.name] = o;
    if (!o.isSkinnedMesh) return;
    level[o.name] = o;
    if (look) o.material = kit.lookMaterial(name, look);
    // Fixed bounds: working them out from the skin costs a pass over every vertex
    o.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, height * 0.5, 0), height * 0.95);
  });
  level.near.visible = false;

  const turn = new THREE.Quaternion();
  return {
    model,
    /** Turn a bone from its rest pose about the model's own axes, in degrees. */
    pose(bone, x, y = 0, z = 0) {
      const { q, axes } = rest[bone];
      const b = bones[bone];
      b.quaternion.copy(q);
      if (z) b.quaternion.premultiply(turn.setFromAxisAngle(axes[2], z * DEG));
      if (y) b.quaternion.premultiply(turn.setFromAxisAngle(axes[1], y * DEG));
      if (x) b.quaternion.premultiply(turn.setFromAxisAngle(axes[0], x * DEG));
    },
    pickDetail(group) {
      const near = viewerDistance(group) < nearDistance;
      level.near.visible = near;
      level.far.visible = !near;
    },
    /** Geometry and looks are shared; only the skeletons (one small texture each) are this figure's own. */
    dispose() {
      level.near.skeleton.dispose();
      level.far.skeleton.dispose();
    },
  };
}

const PEOPLE = {
  gupta: { model: 'npc_gupta', looks: 1, stride: 0, height: 1.72 },
  kurta: { model: 'npc_man_kurta', looks: 4, stride: 18, height: 1.75 },
  casual: { model: 'npc_man_shirt', looks: 4, stride: 20, height: 1.75 },
  vendor: { model: 'npc_man_kurta', looks: 4, stride: 18, height: 1.75 },
  saree: { model: 'npc_woman_saree', looks: 4, stride: 10, height: 1.61 },
  salwar: { model: 'npc_woman_salwar', looks: 4, stride: 17, height: 1.61 },
  cop: { model: 'npc_traffic_cop', looks: 1, stride: 0, height: 1.83 }, // right palm held up
};

/** walk: metres to go up and down the footpath either side of the start; 0 stands still. */
export function createPerson(kit, variant, { look = 0, x = 0, y = 0.22, z = 0, yaw = 0, walk = 0, dir = 1, speed = 0.85 } = {}) {
  const spec = PEOPLE[variant] ?? PEOPLE.casual;
  const group = new THREE.Group();
  group.name = `person_${variant}`;
  const fig = createFigure(kit, spec.model, look % spec.looks, spec.height);
  group.add(fig.model, contactShadow(0.75, 0.75));
  group.position.set(x, y, z);
  group.rotation.y = walk ? (dir > 0 ? 0 : Math.PI) : yaw;

  const pace = spec.stride < 12 ? speed * 0.62 : speed;
  // One full cycle covers two steps of 2 * HIP * sin(stride) each
  const rate = spec.stride ? (Math.PI * 2 * pace) / (4 * HIP * Math.sin(spec.stride * DEG)) : 0;
  let heading = dir;
  let t = (Math.abs(x * 7.3 + z * 3.1) % 6.28) + look;

  function update(dt = 0) {
    const step = Math.min(Math.max(dt || 0, 0), 0.1);
    fig.pickDetail(group);
    if (!walk || !spec.stride) {
      t += step;
      const breath = Math.sin(t * 1.7);
      fig.pose('spine_02', breath * 0.7, Math.sin(t * 0.4) * 3);
      fig.pose('Head', breath * -0.6 + 2, Math.sin(t * 0.55) * 22);
      if (variant === 'cop') fig.pose('lowerarm_r', 0, 0, Math.sin(t * 2.4) * 8);
      if (spec.stride) {
        fig.pose('upperarm_l', breath * 1.2);
        fig.pose('upperarm_r', -breath * 1.2);
      }
      return;
    }
    t += step * rate;
    group.position.z += heading * pace * step;
    if (Math.abs(group.position.z - z) > walk) {
      group.position.z = z + Math.sign(group.position.z - z) * walk;
      heading = -Math.sign(group.position.z - z);
    }
    const target = heading > 0 ? 0 : Math.PI;
    group.rotation.y += (target - group.rotation.y) * Math.min(1, step * 4);

    const s = Math.sin(t);
    const c = Math.cos(t);
    const a = spec.stride;
    fig.pose('thigh_l', -a * s);
    fig.pose('thigh_r', a * s);
    // The knee bends while its leg swings forward
    fig.pose('calf_l', 4 + a * 1.5 * Math.max(0, c));
    fig.pose('calf_r', 4 + a * 1.5 * Math.max(0, -c));
    fig.pose('foot_l', a * 0.5 * s);
    fig.pose('foot_r', -a * 0.5 * s);
    fig.pose('upperarm_l', a * 0.8 * s);
    fig.pose('upperarm_r', -a * 0.8 * s);
    fig.pose('lowerarm_l', -8 - a * 0.5 * Math.max(0, -s));
    fig.pose('lowerarm_r', -8 - a * 0.5 * Math.max(0, s));
    fig.pose('spine_02', 1.5, a * 0.22 * s);
    fig.pose('Head', 0, -a * 0.2 * s);
    fig.model.position.y = -HIP * (1 - Math.cos(a * s * DEG)) * 0.8;
  }
  update(0);

  return {
    group,
    animated: true,
    update,
    reactToHorn: () => false,
    getBounds: () => computeOrientedBounds(0.56, spec.height, 0.42, group.rotation.y),
    getState: () => ({ state: walk ? 'WALKING' : 'IDLE', startled: false, cleared: false, x: group.position.x, z: group.position.z, type: 'pedestrian' }),
    dispose: fig.dispose,
  };
}

// Movement settings and collision sizes are those of the animals in people.js, so the game plays the same
const ANIMALS = {
  gaay: {
    model: 'animal_gaay', height: 1.79, size: [0.86, 1.56, 2.3], hop: 0.2, legs: 21, lift: 24, wag: 1.1,
    fsm: { escapeSpeed: 3.9, crossSpeed: 1.05, escapeGaitFreq: 7.5, crossGaitFreq: 3.2, hopDuration: 0.36, alertDuration: 1.35, turnSpeed: 7.5 },
  },
  kutta: {
    model: 'animal_kutta', height: 0.77, size: [0.34, 0.68, 1.02], hop: 0.16, legs: 32, lift: 30, wag: 5,
    fsm: { escapeSpeed: 6.4, crossSpeed: 1.75, escapeGaitFreq: 16, crossGaitFreq: 7.5, hopDuration: 0.26, alertDuration: 1.0, turnSpeed: 11.5 },
  },
};
const LEGS = [['fl', 0], ['br', 0.15], ['fr', Math.PI], ['bl', Math.PI + 0.15]]; // diagonal pairs move together

export function createAnimal(kit, type, def = {}) {
  const spec = ANIMALS[type];
  const group = new THREE.Group();
  group.name = `entity_${type}`;
  group.position.set(def.x ?? 0, def.y ?? 0, def.z ?? 0);
  const fig = createFigure(kit, spec.model, def.look ?? 0, spec.height);
  group.add(fig.model, contactShadow(spec.size[0] * 1.5, spec.size[2] * 1.15));
  const fsm = createAnimalStateMachine(group, def, spec.fsm);
  let swing = 0;
  let alert = 0;

  function update(dt = 0) {
    const step = Math.min(Math.max(dt || 0, 0), 0.1);
    fsm.step(step);
    fig.pickDetail(group);
    const ease = Math.min(1, step * 8);
    swing += ((fsm.movingSpeedNorm ? 0.7 + 0.5 * fsm.movingSpeedNorm : 0) - swing) * ease;
    alert += ((fsm.startleAlert ? 1 : 0) - alert) * ease;
    const t = fsm.idleTime;
    for (const [leg, offset] of LEGS) {
      const p = fsm.gaitPhase + offset;
      fig.pose(`up_${leg}`, -Math.sin(p) * spec.legs * swing);
      fig.pose(`lo_${leg}`, Math.max(0, Math.cos(p)) * spec.lift * swing);
    }
    const hop = fsm.hopActive ? Math.sin(fsm.hopProgress * Math.PI) : 0;
    fig.model.position.y = hop * spec.hop + Math.abs(Math.sin(fsm.gaitPhase)) * 0.03 * swing;
    fig.pose('neck', Math.sin(t * 0.95) * 3 - alert * 14, Math.sin(t * 0.62) * (12 - alert * 6));
    fig.pose('head', Math.sin(t * 1.35) * 2 - alert * 5, Math.sin(t * 0.62) * (8 - alert * 4));
    fig.pose('tail_1', alert * 18, 0, Math.sin(t * 2.2 * spec.wag) * 12);
    fig.pose('tail_2', 0, 0, Math.sin(t * 2.2 * spec.wag - 0.8) * 14);
  }
  update(0);

  return {
    group,
    update,
    reactToHorn: (pos, radius) => fsm.reactToHorn(pos, radius),
    getBounds: () => computeOrientedBounds(...spec.size, group.rotation.y),
    getState: () => ({ state: fsm.state, startled: fsm.startled, cleared: fsm.cleared, x: group.position.x, z: group.position.z, type }),
    dispose: fig.dispose,
  };
}

// Bounds are those of the vehicles in vehicles.js
const VEHICLES = {
  auto: { model: 'veh_auto', bounds: { width: 1.66, height: 1.89, length: 2.74 }, wheel: 0.24 },
  erickshaw: { model: 'veh_erickshaw', bounds: { width: 1.34, height: 2.02, length: 2.86 }, wheel: 0.26 },
};

export const FAR_VEHICLE = 30; // metres
const farVehicles = new Map(); // model name -> the whole vehicle as one light mesh per material

export function farVehicle(kit, name) {
  if (!farVehicles.has(name)) {
    const batch = createStreetBatch(kit);
    const holder = new THREE.Group();
    batch.add(name, new THREE.Matrix4());
    batch.flush(holder, { castShadow: false, lite: true });
    farVehicles.set(name, holder);
  }
  return farVehicles.get(name).clone();
}

export function createKitVehicle(kit, type, paint = 0) {
  const spec = VEHICLES[type];
  const group = new THREE.Group();
  group.name = `vehicle:${type}`;
  const model = kit.models.get(spec.model).clone(true);
  model.rotation.y = Math.PI; // built facing +Z; vehicles drive towards -Z
  const chassis = new THREE.Group();
  const far = farVehicle(kit, spec.model);
  far.rotation.y = Math.PI;
  far.visible = false;
  chassis.add(model, far);
  group.add(chassis, contactShadow(spec.bounds.width * 1.25, spec.bounds.length * 1.15));
  const wheels = [];
  model.traverse((o) => {
    if (o.name.startsWith('wheel_')) wheels.push(o);
  });
  if (type === 'erickshaw') {
    chassis.traverse((o) => {
      if (o.isMesh) o.material = kit.rickshawMaterial(paint);
    });
  }
  let bob = paint * 1.7;

  return {
    group,
    update(dt = 0, { speed = 0 } = {}) {
      const step = Math.min(Math.max(dt || 0, 0), 0.1);
      far.visible = viewerDistance(group) > FAR_VEHICLE;
      model.visible = !far.visible;
      const pace = Math.min(1.35, Math.max(0.15, Math.abs(speed) / 12));
      for (const w of wheels) w.rotation.x += (speed * step) / spec.wheel;
      bob += step * 8 * (0.45 + pace * 0.75);
      chassis.position.y = Math.sin(bob) * 0.012 * pace;
      chassis.rotation.z = Math.sin(bob * 0.5) * 0.012 * pace;
    },
    getBounds: () => ({ ...spec.bounds }),
    dispose() {},
  };
}
