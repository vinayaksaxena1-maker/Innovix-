import * as THREE from 'three';

/** Small roadside silhouettes that identify a route without touching the drivable lanes. */
export function createRouteLandmark(type, side = 1) {
  if (type !== 'ghantaghar') return null;

  const group = new THREE.Group();
  group.name = 'route_landmark_ghantaghar';
  const geometries = [];
  const materials = [];
  const box = new THREE.BoxGeometry(1, 1, 1);
  const bodyMat = new THREE.MeshStandardMaterial({ color: '#d9bd8d', roughness: 0.9 });
  const trimMat = new THREE.MeshStandardMaterial({ color: '#8d4931', roughness: 0.86 });
  const faceMat = new THREE.MeshStandardMaterial({ color: '#f2e8cf', roughness: 0.78 });
  const handMat = new THREE.MeshStandardMaterial({ color: '#4b3428', roughness: 0.8 });
  const roofGeo = new THREE.ConeGeometry(1.22, 1.8, 4);
  geometries.push(box, roofGeo);
  materials.push(bodyMat, trimMat, faceMat, handMat);

  const addBox = (name, material, position, scale) => {
    const mesh = new THREE.Mesh(box, material);
    mesh.name = name;
    mesh.position.set(...position);
    mesh.scale.set(...scale);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  addBox('tower_base', trimMat, [0, 0.45, 0], [2.5, 0.9, 2.5]);
  addBox('tower_shaft', bodyMat, [0, 4.15, 0], [1.75, 6.5, 1.75]);
  addBox('clock_belfry', trimMat, [0, 7.75, 0], [2.4, 2.2, 2.4]);
  const roof = new THREE.Mesh(roofGeo, trimMat);
  roof.name = 'clocktower_roof';
  roof.position.y = 9.75;
  roof.rotation.y = Math.PI / 4;
  roof.castShadow = true;
  group.add(roof);

  const faceRoot = new THREE.Group();
  faceRoot.name = 'clock_face_roadside';
  faceRoot.position.set(side < 0 ? 1.22 : -1.22, 7.8, 0);
  faceRoot.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.72, 24), faceMat);
  face.position.z = 0.08;
  faceRoot.add(face);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.09, 6, 24), trimMat);
  rim.position.z = 0.06;
  faceRoot.add(rim);
  const hourHand = new THREE.Mesh(box, handMat);
  hourHand.position.set(-0.08, 0.02, 0.11);
  hourHand.scale.set(0.09, 0.36, 0.08);
  faceRoot.add(hourHand);
  const minuteHand = new THREE.Mesh(box, handMat);
  minuteHand.position.set(0.12, 0.12, 0.12);
  minuteHand.rotation.z = -0.7;
  minuteHand.scale.set(0.07, 0.48, 0.07);
  faceRoot.add(minuteHand);
  group.add(faceRoot);

  geometries.push(face.geometry, rim.geometry, hourHand.geometry, minuteHand.geometry);
  group.traverse((obj) => {
    if (obj.isMesh && !geometries.includes(obj.geometry)) geometries.push(obj.geometry);
  });
  group.scale.setScalar(1.25);
  return {
    group,
    dispose() {
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
    },
  };
}
