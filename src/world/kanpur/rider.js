/** Bablu on the hero bike. He is modelled in the bike's own space, so he sits right when added to the bike model. */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneRig } from 'three/examples/jsm/utils/SkeletonUtils.js';

const URL = './models/kanpur/npc_bablu.glb';
let template = null;

export async function loadRider() {
  template ??= new GLTFLoader().loadAsync(URL).then((g) => g.scene);
  try {
    return createRider(cloneRig(await template));
  } catch (err) {
    template = null;
    throw err;
  }
}

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();
const shoulder = new THREE.Vector3();
const elbow = new THREE.Vector3();
const hand = new THREE.Vector3();
const goal = new THREE.Vector3();
const along = new THREE.Vector3();
const out = new THREE.Vector3();

function createRider(model) {
  const bones = {};
  const skeletons = new Set();
  model.updateMatrixWorld(true);
  model.traverse((o) => {
    if (o.isBone) bones[o.name] = o;
    if (!o.isSkinnedMesh) return;
    skeletons.add(o.skeleton);
    o.castShadow = true;
    o.receiveShadow = true;
    o.frustumCulled = false; // always in front of the camera
  });
  const rest = Object.fromEntries(Object.entries(bones).map(([name, b]) => [name, b.quaternion.clone()]));
  // Where his hands hold the bar when it points straight ahead
  const grips = { l: bones.hand_l.getWorldPosition(new THREE.Vector3()), r: bones.hand_r.getWorldPosition(new THREE.Vector3()) };

  /** Rotate a bone by a rotation given in the rider's own frame. */
  function turn(bone, q) {
    // All angles are measured inside the model, so the bike's own lean and heading drop out
    model.getWorldQuaternion(qb);
    const parent = bone.parent.getWorldQuaternion(new THREE.Quaternion()).premultiply(qb.invert());
    bone.quaternion.premultiply(parent.clone().invert().multiply(q).multiply(parent));
    bone.updateMatrixWorld(true);
  }
  const place = (bone, target) => model.worldToLocal(bone.getWorldPosition(target));

  /** Swing a limb bone so that `from` (a joint further down) points at `to`. */
  function aim(bone, joint, to) {
    place(bone, shoulder);
    place(joint, elbow).sub(shoulder).normalize();
    out.copy(to).sub(shoulder).normalize();
    turn(bone, new THREE.Quaternion().setFromUnitVectors(elbow, out));
  }

  function reach(side, target) {
    const upper = bones[`upperarm_${side}`];
    const lower = bones[`lowerarm_${side}`];
    const palm = bones[`hand_${side}`];
    place(upper, shoulder);
    place(lower, elbow);
    place(palm, hand);
    const a = shoulder.distanceTo(elbow);
    const b = elbow.distanceTo(hand);
    along.copy(target).sub(shoulder);
    const d = Math.min(along.length(), (a + b) * 0.999);
    along.normalize();
    // Keep the elbow on the side it is on now
    out.copy(elbow).sub(shoulder);
    out.addScaledVector(along, -out.dot(along)).normalize();
    const f = (a * a - b * b + d * d) / (2 * d);
    const bend = new THREE.Vector3().copy(shoulder).addScaledVector(along, f).addScaledVector(out, Math.sqrt(Math.max(0, a * a - f * f)));
    aim(upper, lower, bend);
    aim(lower, palm, target);
  }

  return {
    model,
    dispose: () => skeletons.forEach((s) => s.dispose()),
    /** steer: angle of the handlebar; pivot: its axis, in the bike model's space. */
    update({ steer = 0, pivot, tuck = 0, lean = 0 }) {
      for (const name of ['spine_01', 'spine_03', 'Head', 'upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r']) {
        bones[name].quaternion.copy(rest[name]);
      }
      model.updateWorldMatrix(true, true);
      turn(bones.spine_01, qa.setFromAxisAngle(X, tuck * 0.5).clone());
      turn(bones.spine_03, qa.setFromAxisAngle(X, tuck * 0.4).clone());
      turn(bones.spine_01, qa.setFromAxisAngle(Z, lean * 0.25).clone());
      turn(bones.Head, qa.setFromAxisAngle(X, -tuck * 0.7).clone());
      turn(bones.Head, qa.setFromAxisAngle(Y, steer * 0.6).clone());
      for (const side of ['l', 'r']) {
        goal.copy(grips[side]).sub(pivot).applyAxisAngle(Y, steer).add(pivot);
        reach(side, goal.clone());
        turn(bones[`hand_${side}`], qa.setFromAxisAngle(Y, steer).clone());
      }
    },
  };
}
