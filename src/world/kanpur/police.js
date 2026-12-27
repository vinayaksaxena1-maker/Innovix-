/** Kanpur police: Inspector Tiwari on the pursuit bike, and the jeep that stands at a checkpoint. */
import * as THREE from 'three';
import { contactShadow } from './library.js';
import { createFigure, farVehicle, FAR_VEHICLE, viewerDistance } from './movers.js';

const FLASH_HZ = 2.4;
const WHEEL_RADIUS = 0.32;

/** Red and blue lamps of a cloned model. Their looks are copies, so each vehicle flashes on its own. */
function createSiren(model) {
  const lamps = [];
  model.traverse((o) => {
    if (!o.isMesh) return;
    const name = o.name.startsWith('siren_') ? o.name : o.parent.name;
    if (!name.startsWith('siren_')) return;
    o.material = o.material.clone();
    lamps.push({ material: o.material, red: name.startsWith('siren_red') });
  });
  let on = false;
  let t = 0;
  const show = () => {
    const redTurn = Math.floor(t * FLASH_HZ * 2) % 2 === 0;
    for (const { material, red } of lamps) material.emissiveIntensity = !on ? 0.12 : red === redTurn ? 2.6 : 0.1;
  };
  show();
  return {
    set(active) {
      if (Boolean(active) === on) return;
      on = Boolean(active);
      show();
    },
    step(dt) {
      if (!on) return;
      t += dt;
      show();
    },
    dispose: () => lamps.forEach((l) => l.material.dispose()),
  };
}

const clampStep = (dt) => Math.min(Math.max(dt || 0, 0), 0.1);

/** Bounds are those of the police bike in vehicles.js, so the chase plays the same. */
const BIKE_BOUNDS = { width: 0.88, height: 1.72, length: 2.08 };

export function createPursuitBike(kit) {
  const group = new THREE.Group();
  group.name = 'vehicle:police';
  const chassis = new THREE.Group();
  chassis.rotation.order = 'YXZ';
  chassis.rotation.y = Math.PI; // built facing +Z; vehicles drive towards -Z
  const bike = kit.models.get('veh_police_bike').clone(true);
  const far = farVehicle(kit, 'veh_police_bike');
  // Modelled in the bike's own space, so he sits right without an offset
  const tiwari = createFigure(kit, 'npc_tiwari_ride', 0, 1.9);
  chassis.add(bike, far, tiwari.model);
  group.add(chassis, contactShadow(BIKE_BOUNDS.width * 1.3, BIKE_BOUNDS.length * 1.15));
  const wheels = ['front', 'rear'].map((w) => bike.getObjectByName(`motorcycle_wheel_${w}`));
  const siren = createSiren(bike);
  let lastX = null;
  let lean = 0;
  let t = 0;

  function update(dt = 0, { speed = 0 } = {}) {
    const step = clampStep(dt);
    t += step;
    far.visible = viewerDistance(group) > FAR_VEHICLE;
    bike.visible = !far.visible;
    tiwari.pickDetail(group);
    siren.step(step);
    for (const w of wheels) w.rotation.x += (speed * step) / WHEEL_RADIUS;
    // He leans towards the side he is moving to
    const drift = lastX === null || !step ? 0 : (group.position.x - lastX) / step;
    lastX = group.position.x;
    lean += (Math.max(-0.3, Math.min(0.3, drift * 0.07)) - lean) * Math.min(1, step * 6);
    chassis.rotation.z = lean; // the chassis is turned round, so this tips the top to +X
    chassis.position.y = Math.sin(t * 11) * 0.006 * Math.min(1, speed / 12);
    tiwari.pose('spine_02', Math.sin(t * 1.7) * 0.6);
    tiwari.pose('Head', Math.sin(t * 1.1) * 1.5, Math.sin(t * 0.6) * 9);
  }
  update(0);

  return {
    group,
    update,
    setSirenActive: siren.set,
    getBounds: () => ({ ...BIKE_BOUNDS }),
    dispose() {
      siren.dispose();
      tiwari.dispose();
    },
  };
}

/** Jeep parked with its lamps flashing. Scenery on the footpath: it has no collider. */
export function createParkedJeep(kit) {
  const group = new THREE.Group();
  group.name = 'police_jeep';
  const jeep = kit.models.get('veh_police_jeep').clone(true);
  const far = farVehicle(kit, 'veh_police_jeep');
  group.add(jeep, far, contactShadow(2.4, 5));
  const siren = createSiren(jeep);
  siren.set(true);
  function update(dt = 0) {
    far.visible = viewerDistance(group) > FAR_VEHICLE;
    jeep.visible = !far.visible;
    siren.step(clampStep(dt));
  }
  update(0);
  return { group, update, dispose: siren.dispose };
}

/** Where the jeep and the constable stand: on the footpath beside the first barricade of each checkpoint. */
export function policePosts(layout) {
  const posts = [];
  for (const cp of layout.checkpoints ?? []) {
    const bar = (layout.obstacles ?? []).find((o) => o.id === cp.barricadeIds?.[0]);
    if (bar) posts.push({ chunkIndex: cp.chunkIndex, side: bar.x < 0 ? -1 : 1, z: bar.z });
  }
  return posts;
}
