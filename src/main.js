/**
 * KANPUR RUSH — Composition Root & Engine Loop (src/main.js)
 *
 * Integrates Three.js golden-hour rendering, Rapier3D WASM physics,
 * procedural/WFC Kanpur map generation, all 6 modular world builders,
 * gameplay rules, Web Audio synthesis, responsive DOM HUD, unified input,
 * IndexedDB/localStorage save persistence, Play Games on PC lifecycle,
 * deterministic `?shot=` framing, and the `window.__KANPUR_RUSH__` API.
 */

import './styles.css';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import {
  BIKE_SPECS,
  CHALLAN_FINE,
  CHUNK_LENGTH,
  GALI_WIDTH,
  LEVELS,
  ROAD_HALF_WIDTH,
  UPGRADE_SPECS,
  getLevelById,
  getUpgradeCost,
} from './core/levels.js';
import { STATES, createGameFSM } from './core/fsm.js';
import { COLLISION_GROUPS, createPhysicsWorld, initPhysics, makeInteractionGroups } from './core/physics.js';
import { loadSave, recordLevelResult, writeSave } from './core/save.js';
import { createInputManager } from './core/input.js';
import * as assets from './core/assets.js';
import { createSeededRng, generateLevelLayout, validateLevelLayout } from './core/map_gen.js';

import { createBike, getBikeModelUrl } from './world/bike.js';
import { createRoadSegment } from './world/road.js';
import { createBuildingBlock } from './world/buildings.js';
import { createProp } from './world/props.js';
import { createVehicle } from './world/vehicles.js';
import { createEntity } from './world/people.js';
import { createRouteLandmark } from './world/landmarks.js';
import { getKanpurKit, loadKanpurKit } from './world/kanpur/library.js';
import { createAnimal, createKitVehicle, createPerson, setViewer } from './world/kanpur/movers.js';
import { createParkedJeep, createPursuitBike, policePosts } from './world/kanpur/police.js';
import { createKitProp, createKitStreet } from './world/kanpur/street.js';

import { createGameplaySystem, getPursuitSlot } from './systems/gameplay.js';
import { createAudioSystem } from './systems/audio.js';
import { createHUD } from './ui/hud.js';

// ---------------------------------------------------------------------------
// Constants & Quality Tiers
// ---------------------------------------------------------------------------

const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.05;
const MAX_SUBSTEPS = 4;
const PLAYER_HALF_W = 0.42;
const PLAYER_HALF_H = 0.72;
const PLAYER_HALF_L = 0.96;
const GRAVITY = -22.0;

const QUALITY_TIERS = Object.freeze({
  low: Object.freeze({
    id: 'low',
    dprCap: 1.0,
    shadows: false,
    shadowMapSize: 0,
    exposure: 1.04,
    envIntensity: 0.28,
    fogScale: 1.35,
    cameraFar: 320,
    cullAhead: 115,
    cullBehind: 25,
    pedestrianStride: 3,
    kitDetailM: 5,
    kitStreetM: 10,
    maxTraffic: 10,
  }),
  medium: Object.freeze({
    id: 'medium',
    dprCap: 1.5,
    shadows: true,
    shadowMapSize: 1024,
    exposure: 1.08,
    envIntensity: 0.48,
    fogScale: 1.0,
    cameraFar: 340,
    cullAhead: 102,
    cullBehind: 20,
    pedestrianStride: 3,
    kitDetailM: 11,
    kitStreetM: 25,
    maxTraffic: 14,
  }),
  high: Object.freeze({
    id: 'high',
    dprCap: 2.0,
    shadows: true,
    shadowMapSize: 2048,
    exposure: 1.12,
    envIntensity: 0.62,
    fogScale: 0.88,
    cameraFar: 360,
    cullAhead: 210,
    cullBehind: 45,
    pedestrianStride: 1,
    kitDetailM: 18,
    kitStreetM: 70,
    maxTraffic: 28,
  }),
});

const FACADE_ALIASES = Object.freeze({
  mustard: 'ochre',
  sky: 'skyblue',
  brick: 'terracotta',
});

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function isValidTier(tier) {
  return tier === 'low' || tier === 'medium' || tier === 'high';
}

function normalizeFacadeStyle(style) {
  if (typeof style !== 'string') return 'terracotta';
  return FACADE_ALIASES[style] ?? style;
}

function isPlayGamesPCEnv() {
  return Boolean(
    window.__KANPUR_RUSH_IS_PC__ === true || window.__KANPUR_IS_PLAY_GAMES_PC__ === true,
  );
}

// ---------------------------------------------------------------------------
// Global Error Capture (surfaced in getState().activeErrors)
// ---------------------------------------------------------------------------

const activeErrors = [];
window.addEventListener('error', (ev) => {
  activeErrors.push(ev?.message || String(ev?.error || 'window error'));
  if (activeErrors.length > 25) activeErrors.shift();
});
window.addEventListener('unhandledrejection', (ev) => {
  const reason = ev?.reason;
  activeErrors.push(reason?.message || String(reason || 'unhandledrejection'));
  if (activeErrors.length > 25) activeErrors.shift();
});

function isDuskMood(mood) {
  if (!mood) return false;
  if (typeof mood === 'string') return /dusk|night|sunset/i.test(mood);
  if (mood.dusk === true || mood.night === true) return true;
  return /dusk|night|sunset/i.test(String(mood.id ?? mood.label ?? ''));
}

// ---------------------------------------------------------------------------
// Procedural Sky Dome (Clean 3-Stop Atmospheric Gradient + Golden Sun Flare)
// ---------------------------------------------------------------------------

function createSkyDome() {
  const geo = new THREE.SphereGeometry(280, 24, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTopColor: { value: new THREE.Color('#4a93cc') },
      uMidColor: { value: new THREE.Color('#9ec6dc') },
      uHorizonColor: { value: new THREE.Color('#ffdca8') },
      uSunColor: { value: new THREE.Color('#ffe8b8') },
      uSunDir: { value: new THREE.Vector3(-0.62, 0.36, -0.7).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      varying vec3 vWorldDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          v += a * vnoise(p);
          p *= 2.04;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, 0.0, 1.0);
        // Clean 3-stop vertical ramp so warm horizon meets clear sky blue
        // without blending orange + dark blue directly into muddy brown-grey.
        float lowToMid = smoothstep(0.0, 0.24, h);
        float midToTop = smoothstep(0.18, 0.72, h);
        vec3 sky = mix(uHorizonColor, uMidColor, lowToMid);
        sky = mix(sky, uTopColor, midToTop);
        // Subtle warm golden sun glow flare near horizon azimuth
        float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
        float horizonBoost = 1.0 - smoothstep(0.05, 0.55, h);
        sky += uSunColor * pow(sunAmt, 5.0) * (0.14 + 0.12 * horizonBoost);
        sky += uSunColor * pow(sunAmt, 20.0) * 0.32;
        sky += uSunColor * smoothstep(0.9968, 0.9993, sunAmt) * 1.15;

        // Soft volumetric cumulus clouds with sunward warm rim lighting
        if (dir.y > 0.03) {
          vec2 cloudUv = dir.xz / (dir.y + 0.24) * 1.35 + vec2(1.7, -0.8);
          float c1 = fbm(cloudUv);
          float c2 = fbm(cloudUv * 2.1 + vec2(3.1, 1.4));
          float density = smoothstep(0.49, 0.78, c1 * 0.78 + c2 * 0.22);
          float horizonFade = smoothstep(0.03, 0.20, dir.y) * (1.0 - smoothstep(0.75, 0.98, dir.y) * 0.35);
          float alpha = density * horizonFade * 0.62;
          vec3 cloudShadow = mix(uMidColor * 0.72, vec3(0.56, 0.58, 0.64), 0.35);
          vec3 cloudLit = mix(vec3(0.98, 0.95, 0.90), uSunColor, 0.35 + 0.35 * pow(sunAmt, 3.0));
          float shade = smoothstep(0.46, 0.80, c1 + 0.12 * sunAmt);
          vec3 cloudCol = mix(cloudShadow, cloudLit, shade);
          sky = mix(sky, cloudCol, alpha);
        }

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'sky_dome';
  mesh.frustumCulled = false;
  return {
    mesh,
    applyMood(mood) {
      if (!mood) return;
      const top = new THREE.Color(mood.skyTop || '#4a93cc');
      const horizon = new THREE.Color(mood.skyHorizon || '#ffdca8');
      const dusk = isDuskMood(mood);
      const mid = new THREE.Color(dusk ? '#df9c7a' : '#9ec6dc');
      if (!dusk) {
        // Gently harmonize daytime mid-band with level's own skyTop
        mid.lerp(top, 0.14);
      } else {
        // Keep sunset/dusk evenings warm golden-saffron through the mid sky
        mid.lerp(horizon, 0.35);
      }
      mat.uniforms.uTopColor.value.copy(top);
      mat.uniforms.uMidColor.value.copy(mid);
      mat.uniforms.uHorizonColor.value.copy(horizon);
      mat.uniforms.uSunColor.value.set(mood.sunColor || '#ffe8b8');
      computeMoodSunDir(mood, mat.uniforms.uSunDir.value);
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
// Outdoor Sky-Matched PMREM Environment (Sky Dome + Sun Disc + Ground Bounce)
// ---------------------------------------------------------------------------

function computeMoodSunDir(mood, out = new THREE.Vector3()) {
  const elevRad = THREE.MathUtils.degToRad(clamp(mood?.sunElevation ?? 26, 8, 72));
  const azimRad = THREE.MathUtils.degToRad(-56);
  return out
    .set(
      Math.cos(elevRad) * Math.sin(azimRad),
      Math.sin(elevRad),
      -Math.cos(elevRad) * Math.cos(azimRad),
    )
    .normalize();
}

function createOutdoorEnvScene(mood) {
  const envScene = new THREE.Scene();
  const top = new THREE.Color(mood?.skyTop || '#4a93cc');
  const horizon = new THREE.Color(mood?.skyHorizon || '#ffdca8');
  const ground = new THREE.Color(mood?.hemiGround || '#b58d63');
  const dusk = isDuskMood(mood);
  const mid = new THREE.Color(dusk ? '#df9c7a' : '#9ec6dc');
  if (!dusk) {
    mid.lerp(top, 0.14);
  } else {
    mid.lerp(horizon, 0.35);
  }
  const sunColor = new THREE.Color(mood?.sunColor || '#ffe8b8');
  const sunDir = computeMoodSunDir(mood);

  const geo = new THREE.SphereGeometry(24, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTopColor: { value: top },
      uMidColor: { value: mid },
      uHorizonColor: { value: horizon },
      uGroundColor: { value: ground.multiplyScalar(0.68) },
      uSunColor: { value: sunColor },
      uSunDir: { value: sunDir },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGroundColor;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      varying vec3 vDir;
      void main() {
        vec3 dir = normalize(vDir);
        vec3 col;
        if (dir.y >= 0.0) {
          float h = clamp(dir.y, 0.0, 1.0);
          float lowToMid = smoothstep(0.0, 0.24, h);
          float midToTop = smoothstep(0.18, 0.72, h);
          col = mix(uHorizonColor, uMidColor, lowToMid);
          col = mix(col, uTopColor, midToTop);
          float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
          col += uSunColor * pow(sunAmt, 10.0) * 0.65;
          col += uSunColor * smoothstep(0.992, 0.9985, sunAmt) * 2.8;
        } else {
          float g = clamp(-dir.y, 0.0, 1.0);
          col = mix(uHorizonColor * 0.72, uGroundColor, smoothstep(0.0, 0.45, g));
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const sphere = new THREE.Mesh(geo, mat);
  envScene.add(sphere);

  return {
    scene: envScene,
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
// Distant Hazy Kanpur City Skyline (2 Atmospheric Parallax Rings)
// ---------------------------------------------------------------------------

function createSkylineFacadeTexture({ cols = 6, rows = 14, windowAlpha = 0.22, seed = 101 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const rng = createSeededRng(seed);

  // Neutral vertical luminance ramp (multiplied by mood-tinted material color):
  // slightly grounded base, airy hazy mid/top fading cleanly toward sky horizon.
  const baseGrad = ctx.createLinearGradient(0, 0, 0, 512);
  baseGrad.addColorStop(0.0, '#eef0f2');
  baseGrad.addColorStop(0.12, '#dfe3e7');
  baseGrad.addColorStop(0.55, '#c9cfd5');
  baseGrad.addColorStop(0.88, '#bcc3ca');
  baseGrad.addColorStop(1.0, '#d5d8dc');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, 256, 512);

  // Subtle vertical structural piers for soft architectural rhythm
  const cellW = 256 / cols;
  for (let c = 0; c < cols; c += 1) {
    if (c % 2 === 0) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
      ctx.fillRect(c * cellW, 18, cellW * 0.22, 476);
    }
    ctx.fillStyle = 'rgba(32, 38, 48, 0.05)';
    ctx.fillRect(c * cellW, 16, 2, 484);
  }

  // Rooftop parapet & cornice shadow band
  ctx.fillStyle = 'rgba(28, 34, 44, 0.14)';
  ctx.fillRect(0, 0, 256, 12);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.fillRect(0, 12, 256, 4);

  // Subtle horizontal architectural floor banding so towers read softly layered
  // instead of a stark uniform dot matrix down the vanishing point.
  const cellH = (512 - 36) / rows;
  for (let r = 0; r < rows; r += 1) {
    const yTop = 22 + r * cellH;
    // Fade window contrast gently near the bottom haze and top parapet
    const vertFade = r > rows - 3 ? 0.42 : r < 1 ? 0.58 : 1.0;
    if (r % 3 === 0) {
      ctx.fillStyle = `rgba(255, 255, 255, ${(0.045 * vertFade).toFixed(3)})`;
      ctx.fillRect(0, yTop, 256, cellH);
    } else if (r % 3 === 1) {
      ctx.fillStyle = `rgba(38, 44, 54, ${(0.052 * vertFade).toFixed(3)})`;
      ctx.fillRect(0, yTop, 256, cellH * 0.92);
    }
    ctx.fillStyle = `rgba(30, 36, 46, ${(0.085 * vertFade).toFixed(3)})`;
    ctx.fillRect(0, yTop + cellH - 3, 256, 2.5);

    const winH = Math.max(8, cellH * 0.52);
    const winW = Math.max(10, cellW * 0.56);
    const bandSkip = rng() > 0.86;
    for (let c = 0; c < cols; c += 1) {
      // Occasional blank stair-core or spandrel bay to break rigid grid symmetry
      if (bandSkip && c === Math.floor(cols * 0.5)) continue;
      const x = c * cellW + (cellW - winW) * 0.5;
      const y = yTop + (cellH - winH) * 0.44;
      const litRoll = rng();
      if (litRoll > 0.86) {
        // Subtle warm reflected/lit window
        ctx.fillStyle = `rgba(255, 224, 168, ${(windowAlpha * 0.92 * vertFade).toFixed(3)})`;
      } else if (litRoll < 0.16) {
        // Softer shuttered/curtained recess to vary cadence
        ctx.fillStyle = `rgba(52, 58, 68, ${(windowAlpha * 0.45 * vertFade).toFixed(3)})`;
      } else {
        // Soft recessed slate window pane
        const darkVar = 0.68 + rng() * 0.48;
        ctx.fillStyle = `rgba(38, 46, 58, ${(windowAlpha * darkVar * vertFade).toFixed(3)})`;
      }
      ctx.fillRect(x, y, winW, winH);
    }
    // Subtle spandrel strip below window row tying floor horizontally
    ctx.fillStyle = `rgba(255, 250, 240, ${(0.032 * vertFade).toFixed(3)})`;
    ctx.fillRect(0, yTop + cellH - 6.5, 256, 2);
  }

  // Gentle vertical horizon mist wash near bottom so buildings seat softly in haze
  const hazeGrad = ctx.createLinearGradient(0, 390, 0, 512);
  hazeGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0)');
  hazeGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.34)');
  ctx.fillStyle = hazeGrad;
  ctx.fillRect(0, 390, 256, 122);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 2;
  tex.needsUpdate = true;
  return tex;
}

function createSkylineRing() {
  const group = new THREE.Group();
  group.name = 'distant_skyline_ring';
  // Gently offset entire ring so no single rigid tower sits dead-center down -Z
  group.rotation.y = 0.08;

  const nearCount = 52;
  const farCount = 44;
  const rooftopCount = 56;
  const domeCount = 14;

  const nearTex = createSkylineFacadeTexture({ cols: 6, rows: 13, windowAlpha: 0.16, seed: 7811 });
  const farTex = createSkylineFacadeTexture({ cols: 8, rows: 16, windowAlpha: 0.15, seed: 7829 });

  const towerGeo = new THREE.BoxGeometry(1, 1, 1);
  towerGeo.translate(0, 0.5, 0);

  const nearMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#8e8b8a'),
    map: nearTex || null,
    fog: true,
    depthWrite: true,
  });
  const farMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#adb2b8'),
    map: farTex || null,
    fog: true,
    depthWrite: true,
  });

  const roofGeo = new THREE.BoxGeometry(1, 1, 1);
  roofGeo.translate(0, 0.5, 0);
  const roofMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#858282'),
    fog: true,
    depthWrite: true,
  });

  const domeGeo = new THREE.SphereGeometry(0.5, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const domeMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#8a8584'),
    fog: true,
    depthWrite: true,
  });

  const nearTowers = new THREE.InstancedMesh(towerGeo, nearMat, nearCount);
  nearTowers.name = 'skyline_near_towers';
  nearTowers.castShadow = false;
  nearTowers.receiveShadow = false;
  nearTowers.frustumCulled = false;

  const farTowers = new THREE.InstancedMesh(towerGeo, farMat, farCount);
  farTowers.name = 'skyline_far_towers';
  farTowers.castShadow = false;
  farTowers.receiveShadow = false;
  farTowers.frustumCulled = false;

  const rooftops = new THREE.InstancedMesh(roofGeo, roofMat, rooftopCount);
  rooftops.name = 'skyline_near_rooftops';
  rooftops.castShadow = false;
  rooftops.receiveShadow = false;
  rooftops.frustumCulled = false;

  const domes = new THREE.InstancedMesh(domeGeo, domeMat, domeCount);
  domes.name = 'skyline_domes';
  domes.castShadow = false;
  domes.receiveShadow = false;
  domes.frustumCulled = false;

  const rng = createSeededRng(78042);
  const dummy = new THREE.Object3D();
  const baseCol = new THREE.Color();
  let rIdx = 0;
  let dIdx = 0;

  // Ring 1 — mid-distance textured Kanpur apartment/office silhouettes with rooftops & domes
  for (let i = 0; i < nearCount; i += 1) {
    const angle = (i / nearCount) * Math.PI * 2 + rng.range(-0.04, 0.04);
    const radius = rng.range(138, 162);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const w = rng.range(10, 21);
    const d = rng.range(8, 14);
    const cluster = Math.sin(angle * 3.0 + 0.8) * 0.5 + 0.5;
    const h = rng.range(11, 22) + cluster * rng.range(5, 11);

    dummy.position.set(x, -1.6, z);
    dummy.rotation.set(0, -angle + Math.PI * 0.5, 0);
    dummy.scale.set(w, h, d);
    dummy.updateMatrix();
    nearTowers.setMatrixAt(i, dummy.matrix);

    const shade = rng.range(0.84, 1.04);
    baseCol.setRGB(shade, shade * rng.range(0.95, 1.0), shade * rng.range(0.92, 0.99));
    nearTowers.setColorAt(i, baseCol);

    if (rIdx < rooftopCount && rng.chance(0.78)) {
      const rw = w * rng.range(0.32, 0.62);
      const rd = d * rng.range(0.36, 0.72);
      const rh = rng.range(1.6, 4.4);
      const off = rng.range(-w * 0.22, w * 0.22);
      dummy.position.set(x + Math.sin(angle) * off, h - 1.7, z - Math.cos(angle) * off);
      dummy.scale.set(rw, rh, rd);
      dummy.updateMatrix();
      rooftops.setMatrixAt(rIdx, dummy.matrix);
      rooftops.setColorAt(rIdx, baseCol);
      rIdx += 1;

      // Occasional stepped secondary penthouse/tank block for asymmetric silhouettes
      if (rIdx < rooftopCount && h > 19 && rng.chance(0.42)) {
        const sw = rw * rng.range(0.42, 0.65);
        const sd = rd * rng.range(0.45, 0.7);
        const sh = rng.range(1.4, 2.8);
        const soff = off + rng.range(-rw * 0.24, rw * 0.24);
        dummy.position.set(x + Math.sin(angle) * soff, h + rh - 1.8, z - Math.cos(angle) * soff);
        dummy.scale.set(sw, sh, sd);
        dummy.updateMatrix();
        rooftops.setMatrixAt(rIdx, dummy.matrix);
        rooftops.setColorAt(rIdx, baseCol);
        rIdx += 1;
      }
    }

    if (dIdx < domeCount && (i % 4 === 1 || rng.chance(0.16))) {
      const domeSize = Math.min(w, d) * rng.range(0.48, 0.72);
      dummy.position.set(x, h - 1.7, z);
      dummy.scale.set(domeSize, domeSize * rng.range(0.75, 1.05), domeSize);
      dummy.updateMatrix();
      domes.setMatrixAt(dIdx, dummy.matrix);
      domes.setColorAt(dIdx, baseCol);
      dIdx += 1;
    }
  }
  rooftops.count = rIdx;
  domes.count = dIdx;

  // Ring 2 — distant misty high-rise parallax silhouette band
  for (let i = 0; i < farCount; i += 1) {
    const angle = (i / farCount) * Math.PI * 2 + 0.07 + rng.range(-0.045, 0.045);
    const radius = rng.range(192, 228);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const w = rng.range(16, 30);
    const d = rng.range(10, 16);
    const cluster = Math.cos(angle * 2.5 - 0.5) * 0.5 + 0.5;
    const h = rng.range(18, 34) + cluster * rng.range(8, 16);

    dummy.position.set(x, -2.0, z);
    dummy.rotation.set(0, -angle + Math.PI * 0.5, 0);
    dummy.scale.set(w, h, d);
    dummy.updateMatrix();
    farTowers.setMatrixAt(i, dummy.matrix);

    const shade = rng.range(0.90, 1.04);
    baseCol.setRGB(shade, shade * 0.99, shade * 0.98);
    farTowers.setColorAt(i, baseCol);
  }

  nearTowers.instanceMatrix.needsUpdate = true;
  if (nearTowers.instanceColor) nearTowers.instanceColor.needsUpdate = true;
  farTowers.instanceMatrix.needsUpdate = true;
  if (farTowers.instanceColor) farTowers.instanceColor.needsUpdate = true;
  rooftops.instanceMatrix.needsUpdate = true;
  if (rooftops.instanceColor) rooftops.instanceColor.needsUpdate = true;
  domes.instanceMatrix.needsUpdate = true;
  if (domes.instanceColor) domes.instanceColor.needsUpdate = true;

  const groundGeo = new THREE.PlaneGeometry(920, 920);
  groundGeo.rotateX(-Math.PI / 2);
  const groundMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#b69e82'),
    fog: true,
    depthWrite: true,
  });
  const groundPlane = new THREE.Mesh(groundGeo, groundMat);
  groundPlane.name = 'distant_horizon_ground';
  groundPlane.position.y = -0.45;
  groundPlane.frustumCulled = false;

  group.add(groundPlane);
  group.add(farTowers);
  group.add(nearTowers);
  group.add(rooftops);
  group.add(domes);

  return {
    group,
    setGroundVisible(vis) {
      groundPlane.visible = Boolean(vis);
    },
    applyMood(mood) {
      if (!mood) return;
      const dusk = isDuskMood(mood);
      const haze = new THREE.Color(mood.fogColor || '#c9bca8');
      const nearCool = new THREE.Color(dusk ? '#654b5b' : '#667a91');
      const farCool = new THREE.Color(dusk ? '#846575' : '#8598ad');
      const earth = new THREE.Color(mood.hemiGround || '#b5936d');
      nearMat.color.copy(haze).lerp(nearCool, dusk ? 0.50 : 0.46);
      roofMat.color.copy(haze).lerp(nearCool, dusk ? 0.54 : 0.50);
      domeMat.color.copy(haze).lerp(nearCool, dusk ? 0.52 : 0.48);
      farMat.color.copy(haze).lerp(farCool, dusk ? 0.24 : 0.22);
      groundMat.color.copy(earth).lerp(haze, 0.35);
    },
    dispose() {
      groundGeo.dispose();
      groundMat.dispose();
      towerGeo.dispose();
      nearMat.dispose();
      farMat.dispose();
      roofGeo.dispose();
      roofMat.dispose();
      domeGeo.dispose();
      domeMat.dispose();
      nearTex?.dispose?.();
      farTex?.dispose?.();
    },
  };
}

// ---------------------------------------------------------------------------
// Non-Collidable Visual Continuation Road & Park Backdrop Past Drop Gate
// ---------------------------------------------------------------------------

let cachedBackdropNeemTex = null;

function getSharedBackdropNeemTexture() {
  if (cachedBackdropNeemTex) return cachedBackdropNeemTex;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);
  const rng = createSeededRng(42071);
  const cx = size * 0.5;
  const cy = size * 0.5;

  const drawLeaflet = (x, y, ang, len, wid, color) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-len * 0.12, 0);
    ctx.quadraticCurveTo(len * 0.36, -wid * 0.62, len * 0.92, -wid * 0.08);
    ctx.quadraticCurveTo(len * 1.0, 0, len * 0.92, wid * 0.08);
    ctx.quadraticCurveTo(len * 0.36, wid * 0.62, -len * 0.12, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  // Pass 1: plump interior leaf cushion for cohesive matte crown mass
  const innerColors = ['#92a685', '#9fb392', '#aabfa0'];
  for (let i = 0; i < 18; i += 1) {
    const a = (i / 18) * Math.PI * 2 + rng.range(-0.2, 0.2);
    const r = rng.range(10, 56);
    drawLeaflet(
      cx + Math.cos(a) * r,
      cy + Math.sin(a) * r * 0.94,
      a + rng.range(-0.55, 0.55),
      rng.range(38, 52),
      rng.range(24, 34),
      innerColors[i % innerColors.length],
    );
  }

  // Pass 2: 10 short curved feathery sprays with rounded terminal clusters (no spikes)
  const midColors = ['#b8cba9', '#c4d5b6', '#cdddc0'];
  const sprayCount = 10;
  for (let s = 0; s < sprayCount; s += 1) {
    const baseAngle = (s / sprayCount) * Math.PI * 2 + rng.range(-0.16, 0.16);
    const len = rng.range(72, 88);
    const curve = rng.range(-18, 18);
    const tipX = cx + Math.cos(baseAngle) * len;
    const tipY = cy + Math.sin(baseAngle) * len * 0.95;
    const ctrlX = (cx + tipX) * 0.5 - Math.sin(baseAngle) * curve;
    const ctrlY = (cy + tipY) * 0.5 + Math.cos(baseAngle) * curve;

    ctx.strokeStyle = '#877966';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
    ctx.stroke();

    const pairs = 4;
    for (let p = 1; p <= pairs; p += 1) {
      const t = 0.22 + (p / (pairs + 0.35)) * 0.72;
      const omt = 1 - t;
      const sx = omt * omt * cx + 2 * omt * t * ctrlX + t * t * tipX;
      const sy = omt * omt * cy + 2 * omt * t * ctrlY + t * t * tipY;
      const dx = 2 * omt * (ctrlX - cx) + 2 * t * (tipX - ctrlX);
      const dy = 2 * omt * (ctrlY - cy) + 2 * t * (tipY - ctrlY);
      const stemAng = Math.atan2(dy, dx);
      const boost = Math.sin(t * Math.PI * 0.88 + 0.3);
      const lLen = (26 + boost * 14) * rng.range(0.92, 1.08);
      const lWid = (17 + boost * 9) * rng.range(0.92, 1.08);
      for (const side of [-1, 1]) {
        drawLeaflet(
          sx,
          sy,
          stemAng + side * rng.range(0.55, 0.92),
          lLen,
          lWid,
          midColors[(s + p + (side > 0 ? 1 : 0)) % midColors.length],
        );
      }
    }

    // Soft rounded cluster capping the spray tip
    for (const dtAng of [-0.42, 0, 0.42]) {
      drawLeaflet(
        tipX - Math.cos(baseAngle) * 10,
        tipY - Math.sin(baseAngle) * 10,
        baseAngle + dtAng + rng.range(-0.1, 0.1),
        rng.range(24, 30),
        rng.range(16, 21),
        midColors[(s + 2) % midColors.length],
      );
    }
  }

  // Pass 3: sunlit dappled crown leaflets for natural top breakup
  const sunColors = ['#d6e3cb', '#e0ebd6', '#ebf2e4'];
  for (let k = 0; k < 14; k += 1) {
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(4, 56);
    drawLeaflet(
      cx + Math.cos(a) * r,
      cy + Math.sin(a) * r * 0.9,
      a + rng.range(-0.7, 0.7),
      rng.range(26, 38),
      rng.range(16, 23),
      sunColors[k % sunColors.length],
    );
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 2;
  tex.needsUpdate = true;
  cachedBackdropNeemTex = tex;
  return tex;
}

function createEndBackdrop(layout, assetsRef) {
  const group = new THREE.Group();
  group.name = 'end_road_continuation_backdrop';

  const zStart = -layout.lengthM;
  const contLen = 85;
  const zMid = zStart - contLen * 0.5;
  const isBridgeEnd = Boolean(layout.chunks?.[layout.chunks.length - 1]?.isBridge);

  const disposables = [];
  const trackGeo = (g) => {
    disposables.push(g);
    return g;
  };
  const trackMat = (m) => {
    disposables.push(m);
    return m;
  };
  const trackTex = (t) => {
    if (t) disposables.push(t);
    return t;
  };

  // 1. Continuation road plane (reuses cached main asphalt texture via UV scaling)
  const roadTex = assetsRef.createRoadTexture(isBridgeEnd ? 'bridge' : 'main');
  const roadGeo = trackGeo(new THREE.PlaneGeometry(ROAD_HALF_WIDTH * 2, contLen, 1, 1));
  roadGeo.rotateX(-Math.PI / 2);
  const uv = roadGeo.attributes.uv;
  if (uv) {
    const repY = contLen / 15;
    for (let i = 0; i < uv.count; i += 1) {
      uv.setY(i, uv.getY(i) * repY);
    }
    uv.needsUpdate = true;
  }
  const roadMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: roadTex,
      roughness: 0.9,
      metalness: 0.02,
      color: 0xd8d3cc,
      fog: true,
    }),
  );
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.name = 'end_continuation_road';
  roadMesh.position.set(0, -0.006, zMid - 0.02);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // Subtle dashed center line & double edge stripes matching road.js
  const laneGeo = trackGeo(new THREE.PlaneGeometry(0.18, 3.2));
  laneGeo.rotateX(-Math.PI / 2);
  const laneMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xe6e0d2, fog: true }));
  const dashCount = Math.floor(contLen / 7.5);
  const dashes = new THREE.InstancedMesh(laneGeo, laneMat, dashCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < dashCount; i += 1) {
    dummy.position.set(0, 0.008, zStart - 3.5 - i * 7.5);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    dashes.setMatrixAt(i, dummy.matrix);
  }
  dashes.instanceMatrix.needsUpdate = true;
  group.add(dashes);

  // 2. Curb stripe texture (yellow-black Kanpur curb vanishing into haze)
  const curbCanvas = document.createElement('canvas');
  curbCanvas.width = 64;
  curbCanvas.height = 16;
  const curbCtx = curbCanvas.getContext('2d');
  if (curbCtx) {
    curbCtx.fillStyle = '#d4a32c';
    curbCtx.fillRect(0, 0, 32, 16);
    curbCtx.fillStyle = '#2a2623';
    curbCtx.fillRect(32, 0, 32, 16);
  }
  const curbTex = trackTex(new THREE.CanvasTexture(curbCanvas));
  curbTex.colorSpace = THREE.SRGBColorSpace;
  curbTex.wrapS = THREE.RepeatWrapping;
  curbTex.wrapT = THREE.ClampToEdgeWrapping;
  curbTex.repeat.set(Math.round(contLen / 2.2), 1);

  const curbGeo = trackGeo(new THREE.BoxGeometry(0.36, 0.22, contLen));
  const curbMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: curbTex,
      roughness: 0.85,
      metalness: 0.04,
      fog: true,
    }),
  );
  const curbInst = new THREE.InstancedMesh(curbGeo, curbMat, 2);
  for (let s = 0; s < 2; s += 1) {
    const side = s === 0 ? -1 : 1;
    dummy.position.set(side * (ROAD_HALF_WIDTH + 0.18), 0.09, zMid);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    curbInst.setMatrixAt(s, dummy.matrix);
  }
  curbInst.instanceMatrix.needsUpdate = true;
  group.add(curbInst);

  if (isBridgeEnd) {
    // Bridge continuation side railings vanishing into river haze
    const railGeo = trackGeo(new THREE.BoxGeometry(0.28, 1.05, contLen));
    const railMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x8b8176, roughness: 0.82, fog: true }),
    );
    const rails = new THREE.InstancedMesh(railGeo, railMat, 2);
    for (let s = 0; s < 2; s += 1) {
      const side = s === 0 ? -1 : 1;
      dummy.position.set(side * (ROAD_HALF_WIDTH + 0.65), 0.65, zMid);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      rails.setMatrixAt(s, dummy.matrix);
    }
    rails.instanceMatrix.needsUpdate = true;
    group.add(rails);
  } else {
    // 3. Soft sidewalk/verge aprons + low park compound walls flanking both sides
    const vergeGeo = trackGeo(new THREE.BoxGeometry(10, 0.16, contLen + 8));
    const vergeMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x7b755f, roughness: 0.94, fog: true }),
    );
    const verges = new THREE.InstancedMesh(vergeGeo, vergeMat, 2);
    for (let s = 0; s < 2; s += 1) {
      const side = s === 0 ? -1 : 1;
      dummy.position.set(side * (ROAD_HALF_WIDTH + 5.25), 0.04, zMid - 2);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      verges.setMatrixAt(s, dummy.matrix);
    }
    verges.instanceMatrix.needsUpdate = true;
    group.add(verges);

    const wallGeo = trackGeo(new THREE.BoxGeometry(0.45, 1.45, contLen + 4));
    const wallMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xaa8f76, roughness: 0.88, fog: true }),
    );
    const walls = new THREE.InstancedMesh(wallGeo, wallMat, 2);
    for (let s = 0; s < 2; s += 1) {
      const side = s === 0 ? -1 : 1;
      dummy.position.set(side * (ROAD_HALF_WIDTH + 4.4), 0.82, zMid);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      walls.setMatrixAt(s, dummy.matrix);
    }
    walls.instanceMatrix.needsUpdate = true;
    group.add(walls);

    // 4. Lush avenue trees framing continuing road + gentle closing park vista at far end
    const rng = createSeededRng(layout.levelId * 919 + 44);
    const treePlacements = [];
    for (let z = zStart - 6; z >= zStart - contLen + 6; z -= 11) {
      for (const side of [-1, 1]) {
        treePlacements.push({
          x: side * (ROAD_HALF_WIDTH + rng.range(1.9, 3.8)),
          z: z + rng.range(-1.8, 1.8),
          h: rng.range(5.2, 7.6),
          r: rng.range(2.6, 3.9),
        });
        treePlacements.push({
          x: side * (ROAD_HALF_WIDTH + rng.range(6.4, 9.8)),
          z: z + rng.range(-3.0, 3.0),
          h: rng.range(5.8, 8.6),
          r: rng.range(3.0, 4.4),
        });
      }
    }
    // Gentle park canopy closing horizon beyond zEnd - 72
    for (let px = -14; px <= 14; px += 4.6) {
      treePlacements.push({
        x: px + rng.range(-1.2, 1.2),
        z: zStart - contLen + rng.range(-5, 6),
        h: rng.range(5.4, 8.2),
        r: rng.range(3.2, 4.6),
      });
    }

    const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.12, 0.25, 1, 7));
    trunkGeo.translate(0, 0.5, 0);
    const trunkMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x8e806e, roughness: 0.96, metalness: 0.0, fog: true }),
    );
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treePlacements.length);
    trunks.castShadow = false;
    trunks.receiveShadow = false;

    // Cupped neem leaf-cluster card geometry (gentle dome arch so oblique & straight-on views read lush)
    const leafCardGeo = trackGeo(new THREE.PlaneGeometry(1, 1, 2, 2));
    const cardPos = leafCardGeo.attributes.position;
    for (let vi = 0; vi < cardPos.count; vi += 1) {
      const vx = cardPos.getX(vi);
      const vy = cardPos.getY(vi);
      cardPos.setZ(vi, -(vx * vx + vy * vy) * 0.36);
    }
    cardPos.needsUpdate = true;
    leafCardGeo.computeVertexNormals();

    const neemTex = getSharedBackdropNeemTexture();
    const makeLeafLayer = (name, colorHex, count) => {
      const mat = trackMat(
        new THREE.MeshStandardMaterial({
          map: neemTex || null,
          color: colorHex,
          alphaTest: 0.42,
          side: THREE.DoubleSide,
          roughness: 0.96,
          metalness: 0.0,
          depthWrite: true,
          fog: true,
        }),
      );
      const mesh = new THREE.InstancedMesh(leafCardGeo, mat, count);
      mesh.name = name;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      return mesh;
    };

    const deepPerTree = 5;
    const midPerTree = 6;
    const sunPerTree = 4;
    const deepCards = makeLeafLayer('backdrop_neem_deep', 0x5c7546, treePlacements.length * deepPerTree);
    const midCards = makeLeafLayer('backdrop_neem_mid', 0x749052, treePlacements.length * midPerTree);
    const sunCards = makeLeafLayer('backdrop_neem_sun', 0x8ea660, treePlacements.length * sunPerTree);

    const tmpCol = new THREE.Color();
    const white = new THREE.Color(0xffffff);
    let deepIdx = 0;
    let midIdx = 0;
    let sunIdx = 0;

    const placeCard = (mesh, idx, px, py, pz, rx, ry, rz, sx, sy, shadeJitter) => {
      dummy.position.set(px, py, pz);
      dummy.rotation.set(rx, ry, rz);
      dummy.scale.set(sx, sy, Math.max(sx, sy) * 0.65);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
      tmpCol.copy(white).offsetHSL(rng.range(-0.015, 0.015), rng.range(-0.04, 0.04), shadeJitter);
      mesh.setColorAt(idx, tmpCol);
    };

    for (let i = 0; i < treePlacements.length; i += 1) {
      const tp = treePlacements[i];
      dummy.position.set(tp.x, 0, tp.z);
      dummy.rotation.set(rng.range(-0.04, 0.04), rng.range(0, Math.PI * 2), rng.range(-0.05, 0.05));
      dummy.scale.set(1, tp.h * 0.54, 1);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      const crownBaseY = tp.h * 0.56;
      const crownSpanY = tp.r * 0.85;

      // Layer 1: deep shaded lower/interior neem skirt cards (cupped horizontal-to-angled dome)
      for (let c = 0; c < deepPerTree; c += 1) {
        const ang = (c / deepPerTree) * Math.PI * 2 + rng.range(-0.28, 0.28);
        const rad = tp.r * rng.range(0.18, 0.54);
        const py = crownBaseY + rng.range(-0.18, 0.28) * crownSpanY;
        const size = tp.r * rng.range(0.95, 1.32);
        placeCard(
          deepCards,
          deepIdx,
          tp.x + Math.cos(ang) * rad,
          py,
          tp.z + Math.sin(ang) * rad,
          -Math.PI * 0.44 + rng.range(-0.32, 0.24),
          rng.range(0, Math.PI * 2),
          rng.range(-0.24, 0.24),
          size,
          size * rng.range(0.86, 1.08),
          rng.range(-0.06, 0.03),
        );
        deepIdx += 1;
      }

      // Layer 2: mid-tone lush dome cards wrapping the rounded canopy body
      for (let c = 0; c < midPerTree; c += 1) {
        const ang = (c / midPerTree) * Math.PI * 2 + rng.range(-0.3, 0.3);
        const rad = c === 0 ? tp.r * rng.range(0, 0.14) : tp.r * rng.range(0.24, 0.62);
        const py = crownBaseY + (c === 0 ? 0.42 : rng.range(0.12, 0.56)) * crownSpanY;
        const size = tp.r * rng.range(1.02, 1.38);
        placeCard(
          midCards,
          midIdx,
          tp.x + Math.cos(ang) * rad,
          py,
          tp.z + Math.sin(ang) * rad,
          -Math.PI * 0.48 + rng.range(-0.38, 0.34),
          rng.range(0, Math.PI * 2),
          rng.range(-0.22, 0.22),
          size,
          size * rng.range(0.88, 1.1),
          rng.range(-0.05, 0.06),
        );
        midIdx += 1;
      }

      // Layer 3: sunlit upper crown cards catching warm golden-hour key light
      for (let c = 0; c < sunPerTree; c += 1) {
        const ang = (c / sunPerTree) * Math.PI * 2 + rng.range(-0.35, 0.35);
        const rad = c === 0 ? rng.range(0, 0.22) * tp.r : tp.r * rng.range(0.18, 0.48);
        const py = crownBaseY + (c === 0 ? 0.86 : rng.range(0.54, 0.82)) * crownSpanY;
        const size = tp.r * rng.range(0.88, 1.24);
        placeCard(
          sunCards,
          sunIdx,
          tp.x + Math.cos(ang) * rad,
          py,
          tp.z + Math.sin(ang) * rad,
          -Math.PI * 0.5 + rng.range(-0.34, 0.34),
          rng.range(0, Math.PI * 2),
          rng.range(-0.2, 0.2),
          size,
          size * rng.range(0.88, 1.08),
          rng.range(-0.03, 0.07),
        );
        sunIdx += 1;
      }
    }

    trunks.instanceMatrix.needsUpdate = true;
    for (const layer of [deepCards, midCards, sunCards]) {
      layer.instanceMatrix.needsUpdate = true;
      if (layer.instanceColor) layer.instanceColor.needsUpdate = true;
    }
    group.add(trunks);
    group.add(deepCards);
    group.add(midCards);
    group.add(sunCards);

    // 5. Low muted flanking buildings behind the park wall fading into horizon haze
    const blockTex = trackTex(createSkylineFacadeTexture({ cols: 5, rows: 4, windowAlpha: 0.2, seed: 5501 }));
    const blockGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
    blockGeo.translate(0, 0.5, 0);
    const blockMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: blockTex || null,
        color: 0xc2aa91,
        roughness: 0.88,
        fog: true,
      }),
    );
    const blockCount = 10;
    const blocks = new THREE.InstancedMesh(blockGeo, blockMat, blockCount);
    const wallColors = [
      new THREE.Color('#c6a488'),
      new THREE.Color('#c9b595'),
      new THREE.Color('#b4a090'),
      new THREE.Color('#9ea9ab'),
    ];
    for (let i = 0; i < blockCount; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const row = Math.floor(i / 2);
      const bz = zStart - 10 - row * 16;
      const bw = rng.range(8, 12);
      const bh = rng.range(7.5, 13.5);
      const bd = rng.range(11, 14);
      dummy.position.set(side * (ROAD_HALF_WIDTH + 11.5 + bw * 0.5), 0, bz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(bw, bh, bd);
      dummy.updateMatrix();
      blocks.setMatrixAt(i, dummy.matrix);
      blocks.setColorAt(i, wallColors[i % wallColors.length]);
    }
    blocks.instanceMatrix.needsUpdate = true;
    if (blocks.instanceColor) blocks.instanceColor.needsUpdate = true;
    group.add(blocks);
  }

  return {
    group,
    dispose() {
      for (const d of disposables) d.dispose?.();
    },
  };
}

// ---------------------------------------------------------------------------
// Floating 3D Guide Chevron (points to upcoming tang gali or drop gate)
// ---------------------------------------------------------------------------

function createGuideChevron() {
  const group = new THREE.Group();
  group.name = 'guide_chevron';

  const shape = new THREE.Shape();
  shape.moveTo(0, 0.58);
  shape.lineTo(0.46, -0.18);
  shape.lineTo(0.18, -0.18);
  shape.lineTo(0.18, -0.52);
  shape.lineTo(-0.18, -0.52);
  shape.lineTo(-0.18, -0.18);
  shape.lineTo(-0.46, -0.18);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 2,
  });
  geo.center();
  geo.rotateX(-Math.PI / 2);

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffb703,
    emissive: 0xff8800,
    emissiveIntensity: 0.85,
    roughness: 0.25,
    metalness: 0.2,
    transparent: true,
    opacity: 0.92,
  });

  const arrowMesh = new THREE.Mesh(geo, mat);
  group.add(arrowMesh);

  return {
    group,
    update(timeSec, bikePos, targetPos, isShortcut) {
      const dx = targetPos.x - bikePos.x;
      const dz = targetPos.z - bikePos.z;
      const yaw = Math.atan2(-dx, -dz);
      group.position.set(
        bikePos.x,
        2.55 + Math.sin(timeSec * 5.2) * 0.12,
        bikePos.z - 2.35,
      );
      group.rotation.set(0, yaw, 0);
      if (isShortcut) {
        mat.color.setHex(0x22d3ee);
        mat.emissive.setHex(0x06b6d4);
      } else {
        mat.color.setHex(0xffb703);
        mat.emissive.setHex(0xff8800);
      }
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
// Garage Showroom Turntable Pedestal (hidden outside GARAGE state)
// ---------------------------------------------------------------------------

const GARAGE_PEDESTAL_TOP_Y = 0.09;

function createGaragePedestal() {
  const group = new THREE.Group();
  group.name = 'garage_pedestal';
  group.visible = false;

  // Height 0.22 centered at y = -0.02 puts top face at y = 0.09 (cleanly above road.js lane/bay decals at 0.014–0.018)
  const discGeo = new THREE.CylinderGeometry(2.35, 2.55, 0.22, 32);
  const discMat = new THREE.MeshStandardMaterial({
    color: 0x26211e,
    roughness: 0.36,
    metalness: 0.55,
  });
  const disc = new THREE.Mesh(discGeo, discMat);
  disc.position.y = -0.02;
  disc.receiveShadow = true;
  group.add(disc);

  const ringGeo = new THREE.TorusGeometry(2.42, 0.045, 10, 48);
  ringGeo.rotateX(Math.PI / 2);
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xd97706,
    emissiveIntensity: 0.85,
    roughness: 0.25,
    metalness: 0.6,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.095;
  group.add(ring);

  return {
    group,
    dispose() {
      discGeo.dispose();
      discMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
    },
  };
}

// ---------------------------------------------------------------------------
// Main Application Bootstrap
// ---------------------------------------------------------------------------

async function bootstrap() {
  const params = new URLSearchParams(window.location.search);
  const queryShot = params.get('shot');
  const queryTier = params.get('tier');
  const queryInput = params.get('input');
  const queryLevel = params.get('level');
  const isCapture = params.has('capture');
  const kitAllowed = params.get('kit') !== '0'; // ?kit=0 shows the built-in shapes, to compare speed

  const canvas = document.getElementById('game-canvas');
  const hudRoot = document.getElementById('hud-root');
  if (!canvas || !hudRoot) {
    throw new Error('Missing required #game-canvas or #hud-root element.');
  }

  // Load save + Devanagari fonts + CC0 Polyhaven PBR maps + Rapier WASM in parallel
  const savePromise = loadSave();
  const [loadedSave] = await Promise.all([
    savePromise,
    // Have the player's bike ready so the stand-in never shows; on a slow network start without it
    Promise.race([
      savePromise.then((s) => assets.loadGLB(getBikeModelUrl(s.selectedBike))),
      new Promise((resolve) => setTimeout(resolve, 5000)),
    ]),
    Promise.race([
      savePromise.then((s) => {
        const first = getLevelById(queryLevel ? Number(queryLevel) : s.selectedLevel) ?? LEVELS[0];
        return kitAllowed && first.streetProfile?.modelKit ? loadKanpurKit() : null;
      }),
      new Promise((resolve) => setTimeout(resolve, 8000)),
    ]),
    assets.preloadFonts(),
    assets.preloadPBRTextures(),
    initPhysics(),
  ]);

  let save = loadedSave;
  let qualityTier = isValidTier(queryTier)
    ? queryTier
    : isValidTier(save.graphicsTier)
      ? save.graphicsTier
      : 'medium';
  if (isValidTier(queryTier) && save.graphicsTier !== queryTier) {
    save = { ...save, graphicsTier: queryTier };
  }
  let currentLevelId = (() => {
    const req = queryLevel ? Number(queryLevel) : save.selectedLevel;
    const lvl = getLevelById(req);
    return lvl ? lvl.id : 1;
  })();

  // Core systems
  const fsm = createGameFSM(STATES.MENU);
  const audio = createAudioSystem({ enabled: save.soundEnabled !== false });
  const input = createInputManager({ canvas, touchControlsRoot: hudRoot });
  const gameplay = createGameplaySystem({
    fsm,
    level: getLevelById(currentLevelId) || LEVELS[0],
    save,
    onEvent: handleGameplayEvent,
  });

  // Respect explicit input query param or Play Games on PC flag
  if (queryInput === 'touch') {
    input.setInputMode('touch');
  } else if (queryInput === 'pc' || isPlayGamesPCEnv()) {
    input.setInputMode('pc');
  }

  // Three.js Renderer
  const initialQuality = QUALITY_TIERS[qualityTier];
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: qualityTier !== 'low',
    powerPreference: 'high-performance',
    preserveDrawingBuffer: isCapture,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = initialQuality.exposure;
  renderer.shadowMap.enabled = initialQuality.shadows;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();

  // Sky-matched Outdoor PMREM IBL (sun + horizon + ground bounce) with RoomEnvironment fallback
  let envRT = null;
  let lastEnvKey = '';
  const pmremGenerator = (() => {
    try {
      const p = new THREE.PMREMGenerator(renderer);
      p.compileEquirectangularShader();
      return p;
    } catch {
      return null;
    }
  })();

  function bakeEnvironmentForMood(mood) {
    if (!pmremGenerator) return;
    const key = [
      mood?.id ?? 'default',
      mood?.skyTop ?? '#4a93cc',
      mood?.skyHorizon ?? '#ffdca8',
      mood?.sunColor ?? '#ffe8b8',
      mood?.sunElevation ?? 26,
      mood?.hemiGround ?? '#b58d63',
    ].join('|');
    if (key === lastEnvKey && envRT) return;
    lastEnvKey = key;

    const prevRT = envRT;
    try {
      const outdoor = createOutdoorEnvScene(mood);
      envRT = pmremGenerator.fromScene(outdoor.scene, 0.03);
      outdoor.dispose();
    } catch {
      try {
        const roomEnv = new RoomEnvironment();
        envRT = pmremGenerator.fromScene(roomEnv, 0.04);
        roomEnv.dispose();
      } catch {
        envRT = null;
      }
    }
    if (prevRT && prevRT !== envRT) {
      prevRT.dispose();
    }
    scene.environment = envRT ? envRT.texture : null;
    scene.environmentIntensity = QUALITY_TIERS[qualityTier].envIntensity;
  }

  const sunDirVec = computeMoodSunDir(null);
  bakeEnvironmentForMood(null);

  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.25, initialQuality.cameraFar);
  camera.position.set(0, 4.2, 8);

  // High-tier HDR selective bloom + speed-scaled radial motion blur (RenderPass -> Bloom -> MotionBlur -> OutputPass)
  const SpeedMotionBlurShader = {
    uniforms: {
      tDiffuse: { value: null },
      uStrength: { value: 0.0 },
      uCenter: { value: new THREE.Vector2(0.5, 0.56) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform float uStrength;
      uniform vec2 uCenter;
      varying vec2 vUv;
      void main() {
        if (uStrength < 0.0008) {
          gl_FragColor = texture2D(tDiffuse, vUv);
          return;
        }
        vec2 dir = vUv - uCenter;
        float dist = length(dir);
        float mask = smoothstep(0.16, 0.78, dist);
        vec2 stepUv = dir * (uStrength * mask);
        vec4 col = texture2D(tDiffuse, vUv) * 0.28;
        col += texture2D(tDiffuse, vUv - stepUv * 0.4) * 0.22;
        col += texture2D(tDiffuse, vUv - stepUv * 0.8) * 0.18;
        col += texture2D(tDiffuse, vUv - stepUv * 1.2) * 0.14;
        col += texture2D(tDiffuse, vUv - stepUv * 1.6) * 0.10;
        col += texture2D(tDiffuse, vUv - stepUv * 2.0) * 0.08;
        gl_FragColor = col;
      }
    `,
  };
  let composer = null;
  let bloomPass = null;
  let motionBlurPass = null;
  function ensurePostProcessing() {
    if (composer || qualityTier !== 'high') return;
    try {
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      const rt = new THREE.WebGLRenderTarget(w, h, {
        type: THREE.HalfFloatType,
        samples: 0,
      });
      composer = new EffectComposer(renderer, rt);
      composer.addPass(new RenderPass(scene, camera));
      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5))),
        0.28, // strength (tuned per mood in applyMood)
        0.36, // radius
        0.94, // high threshold so daylight sky/walls stay crisp
      );
      composer.addPass(bloomPass);
      motionBlurPass = new ShaderPass(SpeedMotionBlurShader);
      composer.addPass(motionBlurPass);
      composer.addPass(new OutputPass());
    } catch {
      composer = null;
      bloomPass = null;
      motionBlurPass = null;
    }
  }
  ensurePostProcessing();

  // Sky & Golden-Hour Lighting Rig
  const skyDome = createSkyDome();
  scene.add(skyDome.mesh);

  const skylineRing = createSkylineRing();
  scene.add(skylineRing.group);

  const hemiLight = new THREE.HemisphereLight('#9abfe8', '#c99c6e', 1.05);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight('#ffe8b8', 2.05);
  sunLight.position.copy(sunDirVec).multiplyScalar(52);
  sunLight.castShadow = initialQuality.shadows;
  sunLight.shadow.mapSize.set(
    initialQuality.shadowMapSize || 512,
    initialQuality.shadowMapSize || 512,
  );
  sunLight.shadow.radius = qualityTier === 'high' ? 3.5 : qualityTier === 'medium' ? 2.2 : 1.0;
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 110;
  sunLight.shadow.camera.left = -16;
  sunLight.shadow.camera.right = 16;
  sunLight.shadow.camera.top = 20;
  sunLight.shadow.camera.bottom = -20;
  sunLight.shadow.bias = -0.00035;
  sunLight.shadow.normalBias = 0.025;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const garageFillLight = new THREE.PointLight('#ffe0a8', 0, 16, 1.5);
  garageFillLight.position.set(2.8, 2.2, 3.6);
  scene.add(garageFillLight);

  // Persistent world helpers
  const guideChevron = createGuideChevron();
  scene.add(guideChevron.group);

  const garagePedestal = createGaragePedestal();
  scene.add(garagePedestal.group);

  // Fog + lightweight volumetric golden-hour dust/haze motes (zero raymarching cost)
  const fog = new THREE.FogExp2('#f5d8b2', 0.0040);
  scene.fog = fog;

  const hazeMotes = (() => {
    const count = 160;
    const positions = new Float32Array(count * 3);
    const rng = createSeededRng(772299);
    for (let i = 0; i < count; i += 1) {
      positions[i * 3] = (rng() - 0.5) * 24;
      positions[i * 3 + 1] = 0.6 + rng() * 8.5;
      positions[i * 3 + 2] = -rng() * 58 + 6;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
      g.addColorStop(0, 'rgba(255, 240, 200, 0.95)');
      g.addColorStop(0.45, 'rgba(255, 224, 168, 0.35)');
      g.addColorStop(1, 'rgba(255, 210, 140, 0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.PointsMaterial({
      map: tex,
      size: 0.42,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      color: new THREE.Color('#ffe2b0'),
    });
    const points = new THREE.Points(geo, mat);
    points.name = 'volumetric_haze_motes';
    points.frustumCulled = false;
    points.visible = initialQuality.id !== 'low';
    scene.add(points);
    return { points, geo, mat, tex };
  })();

  // Dynamic level state containers
  let physics = null;
  let worldGroup = null;
  let chunkRecords = []; // { chunk, group, zStart, zEnd }
  let animatedWaterMats = []; // River water MeshStandardMaterials (UV scroll on med/high)
  let propRecords = []; // { id, type, handle, knockable, body }
  let coinRecords = []; // { id, handle, group, collected, baseY }
  let trafficRecords = []; // { id, type, vehicle, handle, baseX, speed, direction, lane }
  let policeRecords = []; // { id, vehicle, handle, x, z, active }
  let animalRecords = []; // { id, type, entity, handle, baseY }
  let pedestrianRecords = []; // { entity, z }
  let staticDecorHandles = []; // { dispose }
  let modelKit = null; // Blender models of the level on screen; null = built-in shapes
  let activeLayout = null;
  let activeLevel = getLevelById(currentLevelId) || LEVELS[0];
  let materialCache = assets.createMaterialCache(qualityTier);

  // Hero bike state
  let playerBike = null;
  let playerBikeSpecId = null;
  let playerBody = null;
  const bikeState = {
    x: 0,
    y: 0,
    z: -4,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw: 0,
    speed: 0,
    lean: 0,
    steer: 0,
    grounded: true,
    boosting: false,
    braking: false,
    bump: 0,
    nitroCharge: 1.0,
    hornFlashTimer: 0,
  };

  // Camera smoothing & FX
  const camPosCurrent = new THREE.Vector3(0, 4.0, 5.5);
  const camLookCurrent = new THREE.Vector3(0, 1.4, -14);
  let camRollCurrent = 0;
  let camShake = 0;
  let elapsedClock = 0;
  let accumulator = 0;
  let lastFrameMs = performance.now();
  let lastFpsSampleMs = lastFrameMs;
  let fpsFrames = 0;
  let currentFps = 60;
  let lowFpsStreak = 0;
  let adaptiveCooldownSec = 3.0;
  let prevCountdownInt = 4;
  let exitConfirmOpen = false;
  let shotCameraOverride = null; // When non-null, freezes drift for deterministic ?shot= captures
  let shotStateLocked = false;
  let scenePristine = false;
  let disposed = false;
  let firstFrameRendered = false;
  let hudSyncTimer = 0;
  let lastTouchMode = input.isTouchMode();

  // -------------------------------------------------------------------------
  // Sizing & Quality Helpers
  // -------------------------------------------------------------------------

  function applyRendererSize() {
    const q = QUALITY_TIERS[qualityTier];
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, q.dprCap);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.far = q.cameraFar;
    camera.updateProjectionMatrix();
    if (composer && qualityTier === 'high') {
      composer.setPixelRatio(dpr);
      composer.setSize(w, h);
      if (bloomPass) {
        bloomPass.resolution.set(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
      }
    }
  }

  function applyMood(mood) {
    if (!mood) return;
    const q = QUALITY_TIERS[qualityTier];
    const dusk = isDuskMood(mood);
    computeMoodSunDir(mood, sunDirVec);
    skyDome.applyMood(mood);
    skylineRing.applyMood(mood);
    bakeEnvironmentForMood(mood);
    if (bloomPass) {
      // Step 10: Emissive headlights, taillights, police sirens & dusk lamps bloom crisply without sky washout
      bloomPass.threshold = dusk ? 0.86 : 0.94;
      bloomPass.strength = dusk ? 0.42 : 0.28;
      bloomPass.radius = dusk ? 0.42 : 0.36;
    }
    if (hazeMotes) {
      hazeMotes.points.visible = qualityTier !== 'low';
      hazeMotes.mat.color.set(mood.sunColor || '#ffe2b0');
      hazeMotes.mat.opacity = dusk ? 0.26 : qualityTier === 'high' ? 0.38 : 0.24;
    }
    const hasBridge = Boolean(activeLevel?.chunkSequence?.some((c) => String(c).includes('bridge')));
    skylineRing.setGroundVisible(!hasBridge);
    const fogColor = mood.fogColor || '#f5d8b2';
    fog.color.set(fogColor);
    fog.density = (mood.fogDensity ?? 0.0040) * q.fogScale;
    scene.background = new THREE.Color(mood.skyHorizon || fogColor);

    sunLight.color.set(mood.sunColor || '#ffe8b8');
    sunLight.intensity = mood.sunIntensity ?? 2.05;
    sunLight.position.copy(sunLight.target.position).addScaledVector(sunDirVec, 52);
    hemiLight.color.set(mood.ambientColor || '#9abfe8');
    hemiLight.groundColor.set(mood.hemiGround || '#c99c6e');
    hemiLight.intensity = mood.ambientIntensity ?? 1.05;
    renderer.toneMappingExposure = q.exposure;

    if (playerBike) {
      playerBike.setHeadlight(true, { dusk: isDuskMood(mood) });
    }
  }

  function applyQuality(tier, { persist = true, rebuild = true } = {}) {
    if (!isValidTier(tier)) return;
    qualityTier = tier;
    const q = QUALITY_TIERS[tier];
    renderer.shadowMap.enabled = q.shadows;
    renderer.toneMappingExposure = q.exposure;
    if (scene.environment) {
      scene.environmentIntensity = q.envIntensity;
    }
    sunLight.castShadow = q.shadows;
    sunLight.shadow.radius = tier === 'high' ? 3.5 : tier === 'medium' ? 2.2 : 1.0;
    if (q.shadows && sunLight.shadow.mapSize.x !== q.shadowMapSize) {
      sunLight.shadow.mapSize.set(q.shadowMapSize, q.shadowMapSize);
      if (sunLight.shadow.map) {
        sunLight.shadow.map.dispose();
        sunLight.shadow.map = null;
      }
    }
    renderer.shadowMap.needsUpdate = true;
    materialCache = assets.createMaterialCache(qualityTier);
    if (tier === 'high') ensurePostProcessing();
    applyRendererSize();
    applyMood(activeLevel.mood);

    if (save.graphicsTier !== tier) {
      save = { ...save, graphicsTier: tier };
      hud.setSave(save);
      if (persist) {
        void writeSave({ graphicsTier: tier }).then((s) => {
          save = s;
        });
      }
    }

    if (rebuild && activeLayout) {
      const keepState = { x: bikeState.x, y: bikeState.y, z: bikeState.z, yaw: bikeState.yaw };
      loadLevelScene(activeLevel.id, { preservePose: keepState });
    }
  }

  // -------------------------------------------------------------------------
  // Player Bike Specs with Garage Upgrades
  // -------------------------------------------------------------------------

  function getEffectiveBikeStats() {
    const spec = BIKE_SPECS[save.selectedBike] ?? BIKE_SPECS.splendor_desi;
    const up = save.upgrades ?? { engine: 0, nitro: 0, brakes: 0, horn: 0 };
    return {
      spec,
      maxSpeed: spec.maxSpeed + up.engine * UPGRADE_SPECS.engine.perLevelBonus.maxSpeed,
      accel: spec.accel + up.engine * UPGRADE_SPECS.engine.perLevelBonus.accel,
      brakePower: spec.brakePower + up.brakes * UPGRADE_SPECS.brakes.perLevelBonus.brakePower,
      handling: spec.handling + up.brakes * UPGRADE_SPECS.brakes.perLevelBonus.handling,
      boostMultiplier: spec.boostMultiplier,
      boostDuration: spec.boostDuration + up.nitro * UPGRADE_SPECS.nitro.perLevelBonus.boostDuration,
      rechargeRate: 0.24 + up.nitro * UPGRADE_SPECS.nitro.perLevelBonus.rechargeRate,
      hornRadius: 18 + up.horn * UPGRADE_SPECS.horn.perLevelBonus.hornRadius,
    };
  }

  function ensurePlayerBikeMesh(bikeId) {
    const targetId = BIKE_SPECS[bikeId] ? bikeId : 'splendor_desi';
    const dusk = isDuskMood(activeLevel.mood);
    if (playerBike && playerBikeSpecId === targetId) {
      playerBike.setHeadlight(true, { dusk });
      return;
    }
    if (playerBike) {
      scene.remove(playerBike.group);
      playerBike.dispose();
      playerBike = null;
    }
    const spec = BIKE_SPECS[targetId];
    playerBike = createBike({ ...spec, mood: activeLevel.mood?.id }, assets);
    playerBike.setHeadlight(true, { dusk });
    playerBike.group.position.set(bikeState.x, bikeState.y, bikeState.z);
    playerBike.group.rotation.y = bikeState.yaw;
    scene.add(playerBike.group);
    playerBikeSpecId = targetId;
  }

  // -------------------------------------------------------------------------
  // Physics World & Scene Construction / Clean Disposal
  // -------------------------------------------------------------------------

  function clearLevelScene() {
    for (const rec of chunkRecords) {
      for (const h of rec.disposables) h.dispose();
    }
    chunkRecords = [];
    animatedWaterMats = [];

    for (const rec of propRecords) {
      if (rec.handle && physics) physics.removeBody(rec.handle);
      rec.prop?.dispose?.();
    }
    propRecords = [];

    for (const rec of coinRecords) {
      if (rec.handle && physics) physics.removeBody(rec.handle);
      rec.prop?.dispose?.();
    }
    coinRecords = [];

    for (const rec of trafficRecords) {
      if (rec.handle && physics) physics.removeBody(rec.handle);
      rec.vehicle?.dispose?.();
    }
    trafficRecords = [];

    for (const rec of policeRecords) {
      if (rec.handle && physics) physics.removeBody(rec.handle);
      rec.vehicle?.dispose?.();
    }
    policeRecords = [];

    for (const rec of animalRecords) {
      if (rec.handle && physics) physics.removeBody(rec.handle);
      rec.entity?.dispose?.();
    }
    animalRecords = [];

    pedestrianRecords = [];
    for (const h of staticDecorHandles) {
      h?.dispose?.();
    }
    staticDecorHandles = [];

    if (worldGroup) {
      scene.remove(worldGroup);
      worldGroup = null;
    }

    if (physics) {
      physics.dispose();
      physics = null;
    }
    playerBody = null;
    scenePristine = false;
  }

  function createPlayerBody() {
    if (!physics) return null;
    return physics.addDynamicBox({
      x: bikeState.x,
      y: bikeState.y + PLAYER_HALF_H,
      z: bikeState.z,
      hx: PLAYER_HALF_W,
      hy: PLAYER_HALF_H,
      hz: PLAYER_HALF_L,
      mass: 165,
      friction: 0.05,
      restitution: 0.12,
      linearDamping: 0.25,
      lockRotations: true,
      ccd: true,
      collisionGroups: COLLISION_GROUPS.PLAYER_GROUP,
      userData: { type: 'player' },
    });
  }

  function buildBoundaryWalls(layout) {
    const lengthM = layout.lengthM;
    const totalHalfLen = lengthM * 0.5 + 30;
    const floorCenterZ = -lengthM * 0.5;

    // Solid road floor slab (top strictly at y = 0)
    physics.addStaticBox({
      x: 0,
      y: -0.5,
      z: floorCenterZ,
      hx: ROAD_HALF_WIDTH + GALI_WIDTH + 10,
      hy: 0.5,
      hz: totalHalfLen,
      friction: 0.18,
      restitution: 0.02,
      collisionGroups: COLLISION_GROUPS.GROUND_GROUP,
      userData: { type: 'ground' },
    });

    // Build side walls with openings for active tang_gali_split shortcuts
    const shortcuts = layout.shortcuts ?? [];
    for (const side of [-1, 1]) {
      const sideCuts = shortcuts
        .filter((s) => s.side === side)
        .map((s) => ({
          zMin: Math.min(s.zExit, s.zEntry) - 2,
          zMax: Math.max(s.zExit, s.zEntry) + 2,
          width: s.width ?? GALI_WIDTH,
        }))
        .sort((a, b) => b.zMax - a.zMax); // descending Z from 0 toward -lengthM

      let cursorZ = 16;
      const wallX = side * (ROAD_HALF_WIDTH + 0.55);

      for (const cut of sideCuts) {
        if (cursorZ > cut.zMax) {
          const segLen = cursorZ - cut.zMax;
          physics.addStaticBox({
            x: wallX,
            y: 1.5,
            z: cut.zMax + segLen * 0.5,
            hx: 0.5,
            hy: 1.5,
            hz: segLen * 0.5,
            friction: 0.05,
            collisionGroups: COLLISION_GROUPS.GROUND_GROUP,
            userData: { type: 'wall' },
          });
        }
        // Outer alley wall keeping bike inside the tang gali
        const alleyLen = cut.zMax - cut.zMin;
        physics.addStaticBox({
          x: side * (ROAD_HALF_WIDTH + cut.width + 0.55),
          y: 1.5,
          z: cut.zMin + alleyLen * 0.5,
          hx: 0.5,
          hy: 1.5,
          hz: alleyLen * 0.5,
          friction: 0.05,
          collisionGroups: COLLISION_GROUPS.GROUND_GROUP,
          userData: { type: 'alley_wall' },
        });
        cursorZ = cut.zMin;
      }

      const endZ = -lengthM - 16;
      if (cursorZ > endZ) {
        const segLen = cursorZ - endZ;
        physics.addStaticBox({
          x: wallX,
          y: 1.5,
          z: endZ + segLen * 0.5,
          hx: 0.5,
          hy: 1.5,
          hz: segLen * 0.5,
          friction: 0.05,
          collisionGroups: COLLISION_GROUPS.GROUND_GROUP,
          userData: { type: 'wall' },
        });
      }
    }

    // Back wall behind spawn
    physics.addStaticBox({
      x: 0,
      y: 1.5,
      z: 10,
      hx: ROAD_HALF_WIDTH + 6,
      hy: 1.5,
      hz: 0.5,
      collisionGroups: COLLISION_GROUPS.GROUND_GROUP,
      userData: { type: 'wall' },
    });
  }

  function adaptChunkForWorld(chunk, layout, side) {
    const sc = chunk.shortcutSide
      ? (layout.shortcuts ?? []).find((s) => s.chunkIndex === chunk.index)
      : null;

    const shortcutObj = chunk.shortcutSide
      ? {
          id: chunk.shortcutId ?? sc?.id,
          side: chunk.shortcutSide,
          localZ: -chunk.length * 0.5,
          width: sc?.width ?? GALI_WIDTH,
          labelHi: sc?.labelHi,
        }
      : null;

    const potholes = (layout.obstacles ?? [])
      .filter((o) => o.type === 'pothole' && o.chunkIndex === chunk.index)
      .map((o) => ({
        ...o,
        localZ: o.z - chunk.zStart,
      }));

    const speedBreakers = (layout.obstacles ?? [])
      .filter((o) => o.type === 'speed_breaker' && o.chunkIndex === chunk.index)
      .map((o) => ({
        ...o,
        localZ: o.z - chunk.zStart,
      }));

    const sideSlots = (layout.facadeSlots ?? []).filter(
      (f) => f.chunkIndex === chunk.index && (side === undefined || f.side === side),
    );
    const facadeStyles = sideSlots.map((f) => normalizeFacadeStyle(f.style)).filter(Boolean);

    return {
      ...chunk,
      shortcut: shortcutObj,
      potholes,
      speedBreakers,
      facadeStyles: facadeStyles.length > 0 ? facadeStyles : undefined,
      modelKit: Boolean(modelKit),
      mood: activeLevel.mood?.id,
    };
  }

  function spawnPoliceBike(index, zPos, xPos) {
    const vehicle = modelKit
      ? createPursuitBike(modelKit)
      : createVehicle('police', { tier: qualityTier, x: xPos, z: zPos }, assets);
    vehicle.group.position.set(xPos, 0, zPos);
    vehicle.group.rotation.y = 0; // faces -Z chasing player
    vehicle.setSirenActive?.(false);
    worldGroup.add(vehicle.group);

    const b = vehicle.getBounds();
    const handle = physics.addKinematicBox({
      x: xPos,
      y: b.height * 0.5,
      z: zPos,
      hx: b.width * 0.5,
      hy: b.height * 0.5,
      hz: b.length * 0.5,
      collisionGroups: makeInteractionGroups(COLLISION_GROUPS.POLICE, COLLISION_GROUPS.PLAYER),
      userData: { type: 'police', id: `pursuit_police_${index}` },
    });

    policeRecords.push({
      id: `pursuit_police_${index}`,
      vehicle,
      handle,
      x: xPos,
      z: zPos,
      active: false,
    });
  }

  // Blender model when the level has the kit and the kit has the type, else the built-in shape
  function makeProp(type, def) {
    return (modelKit && createKitProp(modelKit, type)) || createProp(type, def, assets);
  }

  function makeVehicle(type, def, paint) {
    return modelKit && (type === 'auto' || type === 'erickshaw')
      ? createKitVehicle(modelKit, type, paint)
      : createVehicle(type, def, assets);
  }

  /** Kit of a level; when it is still on its way the level is rebuilt on arrival, unless a ride has begun. */
  function kitForLevel(lvl) {
    if (!kitAllowed || !lvl.streetProfile?.modelKit) return null;
    const ready = getKanpurKit();
    if (!ready) {
      loadKanpurKit().then((k) => {
        if (k && !disposed && !modelKit && activeLevel.id === lvl.id && fsm.getState() === STATES.MENU) {
          loadLevelScene(lvl.id);
        }
      });
    }
    return ready;
  }

  function loadLevelScene(levelId, { preservePose = null } = {}) {
    const lvl = getLevelById(levelId) || LEVELS[0];
    activeLevel = lvl;
    currentLevelId = lvl.id;

    clearLevelScene();
    modelKit = kitForLevel(lvl);

    const q = QUALITY_TIERS[qualityTier];
    worldGroup = new THREE.Group();
    worldGroup.name = `level_${lvl.id}_${lvl.slug}`;
    scene.add(worldGroup);

    physics = createPhysicsWorld({ x: 0, y: GRAVITY, z: 0 });
    activeLayout = generateLevelLayout(lvl);
    const validation = validateLevelLayout(activeLayout);
    if (!validation.valid) {
      console.warn(`[KanpurRush] Level ${lvl.id} validation issues:`, validation.issues);
    }

    gameplay.setActiveLayout(activeLayout);
    applyMood(lvl.mood);
    buildBoundaryWalls(activeLayout);

    // 1. Road segments & buildings per chunk
    const rng = createSeededRng(lvl.routeSeed + 71);
    const posts = modelKit ? policePosts(activeLayout) : [];
    for (const chunk of activeLayout.chunks) {
      const cGroup = new THREE.Group();
      cGroup.position.set(0, 0, chunk.zStart);
      const disposables = [];
      let street = null;

      const roadChunk = adaptChunkForWorld(chunk, activeLayout);
      const roadSeg = createRoadSegment(roadChunk, assets, qualityTier);
      cGroup.add(roadSeg.group);
      disposables.push(roadSeg);
      if (Array.isArray(roadSeg.group?.userData?.animatedWaterMats)) {
        animatedWaterMats.push(...roadSeg.group.userData.animatedWaterMats);
      }

      for (const side of [-1, 1]) {
        const bChunk = adaptChunkForWorld(chunk, activeLayout, side);
        const bldg = createBuildingBlock(bChunk, side, assets, rng, qualityTier);
        cGroup.add(bldg.group);
        disposables.push(bldg);
      }

      if (modelKit) {
        const clear = posts
          .filter((p) => p.chunkIndex === chunk.index)
          .map((p) => ({ side: p.side, from: p.z - chunk.zStart - 11, to: p.z - chunk.zStart + 3 }));
        street = createKitStreet(modelKit, chunk, qualityTier, clear);
        cGroup.add(street.group);
        disposables.push(street);
      }

      if (chunk.index === 2 && activeLevel.streetProfile?.landmark) {
        const landmark = createRouteLandmark(activeLevel.streetProfile.landmark, -1);
        if (landmark) {
          landmark.group.position.set(-(ROAD_HALF_WIDTH + 1.85), 0, -8);
          cGroup.add(landmark.group);
          disposables.push(landmark);
        }
      }

      // Sidewalk ambient chai tapris & streetlamps on bazaar chunks
      if (!chunk.isBridge && !chunk.isSpawnChunk && !chunk.isDropChunk) {
        const lampCount = modelKit ? 0 : qualityTier === 'low' ? 1 : 2; // the kit street has its own
        const moodId = activeLevel.mood?.id;
        for (let i = 0; i < lampCount; i += 1) {
          const side = (chunk.index + i) % 2 === 0 ? -1 : 1;
          const lz = -16 - i * 28;
          const lamp = createProp('streetlight', { tier: qualityTier, mood: moodId }, assets);
          lamp.group.position.set(side * (ROAD_HALF_WIDTH + 1.15), 0, lz);
          lamp.group.rotation.y = side === -1 ? -Math.PI / 2 : Math.PI / 2;
          cGroup.add(lamp.group);
          disposables.push(lamp);
        }
        if (chunk.index % 3 === 1 && !chunk.isGaliSplit) {
          const tapriSide = chunk.index % 2 === 0 ? 1 : -1;
          const tapri = makeProp('chai_tapri', { tier: qualityTier, mood: moodId });
          tapri.group.position.set(tapriSide * (ROAD_HALF_WIDTH + 1.85), modelKit ? 0.22 : 0, -30);
          tapri.group.rotation.y = tapriSide === -1 ? Math.PI / 2 : -Math.PI / 2;
          cGroup.add(tapri.group);
          disposables.push(tapri);
        }
      }

      worldGroup.add(cGroup);
      chunkRecords.push({
        chunk,
        group: cGroup,
        zStart: chunk.zStart,
        zEnd: chunk.zEnd,
        disposables,
        street,
      });
    }

    // 1b. Non-collidable visual continuation road & park backdrop past drop gate (zero physics!)
    const endBackdrop = createEndBackdrop(activeLayout, assets);
    worldGroup.add(endBackdrop.group);
    chunkRecords.push({
      chunk: { index: activeLayout.chunks.length, isEndBackdrop: true },
      group: endBackdrop.group,
      zStart: -activeLayout.lengthM,
      zEnd: -(activeLayout.lengthM + 85),
      disposables: [endBackdrop],
    });

    // 2. Obstacles & Surface Hazards
    const activeMoodId = activeLevel.mood?.id;
    for (const obs of activeLayout.obstacles ?? []) {
      if (obs.type === 'pothole' || obs.type === 'speed_breaker') {
        const handle = physics.addSensorBox({
          x: obs.x,
          y: 0.25,
          z: obs.z,
          hx: (obs.width ?? 1.8) * 0.5,
          hy: 0.35,
          hz: (obs.length ?? 1.4) * 0.5,
          collisionGroups: COLLISION_GROUPS.SENSOR_GROUP,
          userData: { type: obs.type, id: obs.id, kind: obs.type },
        });
        propRecords.push({ id: obs.id, type: obs.type, handle, knockable: false, prop: null });
        continue;
      }

      const prop = makeProp(obs.type, { tier: qualityTier, mood: activeMoodId });
      prop.group.position.set(obs.x, 0, obs.z);
      prop.group.rotation.y = obs.rotation ?? 0;
      worldGroup.add(prop.group);

      const cs = prop.colliderSize ?? { x: obs.width ?? 1.2, y: obs.height ?? 1.0, z: obs.length ?? 1.2 };
      const isBarricade = obs.type === 'barricade';
      const isKnock = Boolean(prop.knockable && (obs.type === 'cone' || obs.type === 'crate'));
      const groupBits = isBarricade
        ? makeInteractionGroups(COLLISION_GROUPS.BARRICADE, COLLISION_GROUPS.ALL)
        : makeInteractionGroups(COLLISION_GROUPS.PROP, COLLISION_GROUPS.ALL);

      const colliderDef = {
        x: obs.x,
        y: cs.y * 0.5,
        z: obs.z,
        hx: cs.x * 0.46,
        hy: cs.y * 0.5,
        hz: cs.z * 0.46,
        ry: obs.rotation ?? 0,
        collisionGroups: groupBits,
        userData: { type: isBarricade ? 'barricade' : 'obstacle', id: obs.id, kind: obs.type },
      };

      const handle = isKnock
        ? physics.addDynamicBox({ ...colliderDef, mass: 12, linearDamping: 1.5, angularDamping: 1.5 })
        : physics.addStaticBox(colliderDef);

      propRecords.push({ id: obs.id, type: obs.type, handle, knockable: isKnock, prop });
    }

    // 3. Coin Pickups (along main road + rewarding every tang gali shortcut!)
    const coinPlacements = [];
    for (let z = -34; z > -(activeLayout.lengthM - 30); z -= 42) {
      const laneX = rng.pick([-3.0, 0, 2.8]);
      coinPlacements.push({ id: `coin_main_${Math.abs(z)}`, x: laneX, z });
    }
    for (const sc of activeLayout.shortcuts ?? []) {
      const midZ = (sc.zEntry + sc.zExit) * 0.5;
      coinPlacements.push({ id: `coin_${sc.id}_1`, x: sc.x, z: sc.zEntry - 6 });
      coinPlacements.push({ id: `coin_${sc.id}_2`, x: sc.x, z: midZ });
      coinPlacements.push({ id: `coin_${sc.id}_3`, x: sc.x, z: sc.zExit + 6 });
    }
    for (const cp of coinPlacements) {
      const prop = makeProp('coin_pickup', { tier: qualityTier, mood: activeMoodId });
      prop.group.position.set(cp.x, 0.32, cp.z);
      worldGroup.add(prop.group);
      const handle = physics.addSensorBox({
        x: cp.x,
        y: 0.7,
        z: cp.z,
        hx: 0.9,
        hy: 0.9,
        hz: 0.9,
        collisionGroups: COLLISION_GROUPS.SENSOR_GROUP,
        userData: { type: 'coin_pickup', id: cp.id },
      });
      coinRecords.push({ id: cp.id, prop, handle, collected: false, baseY: 0.32 });
    }

    // 4. Moving Indian Traffic & Ambient Police Spawns
    let trafficCount = 0;
    for (const sp of activeLayout.trafficSpawns ?? []) {
      if (sp.type === 'police') continue; // managed separately by pursuit controller
      if (trafficCount >= q.maxTraffic) break;
      trafficCount += 1;

      const vehicle = makeVehicle(
        sp.type,
        {
          tier: qualityTier,
          baseX: sp.x,
          roadHalfWidth: ROAD_HALF_WIDTH,
          palette: rng.pick(['saffron', 'teal', 'royal']),
        },
        trafficCount,
      );
      const yaw = sp.direction === -1 ? 0 : Math.PI; // forward is -Z; oncoming faces +Z
      vehicle.group.position.set(sp.x, 0, sp.z);
      vehicle.group.rotation.y = yaw;
      worldGroup.add(vehicle.group);

      const b = vehicle.getBounds();
      const handle = physics.addKinematicBox({
        x: sp.x,
        y: b.height * 0.5,
        z: sp.z,
        hx: b.width * 0.46,
        hy: b.height * 0.5,
        hz: b.length * 0.46,
        ry: yaw,
        collisionGroups: makeInteractionGroups(COLLISION_GROUPS.TRAFFIC, COLLISION_GROUPS.PLAYER),
        userData: { type: 'vehicle', id: sp.id, kind: sp.type },
      });

      trafficRecords.push({
        id: sp.id,
        type: sp.type,
        vehicle,
        handle,
        baseX: sp.x,
        speed: sp.speed ?? 9,
        direction: sp.direction ?? 1,
        lane: sp.lane,
        width: b.width,
        length: b.length,
      });
    }

    // 5. Pursuit Police Patrol Bike(s) (always >= 1 ready so chases are visible!)
    const patrolCount = Math.max(1, lvl.policeProfile?.patrolBikes ?? 1);
    for (let i = 0; i < patrolCount; i += 1) {
      const startZ = Math.min(-35 - i * 45, -(activeLayout.lengthM * 0.25) - i * 60);
      spawnPoliceBike(i, startZ, i % 2 === 0 ? 4.2 : -4.2);
    }

    // 6. Horn-Reactive Animals (gaay/kutta) & Traffic Cops
    for (const an of activeLayout.animals ?? []) {
      const makeAnimal = modelKit && (an.type === 'gaay' || an.type === 'kutta')
        ? (def) => createAnimal(modelKit, an.type, { ...def, look: animalRecords.length % 4 })
        : (def) => createEntity(an.type, def, assets);
      const entity = makeAnimal(
        {
          x: an.x,
          y: 0,
          z: an.z,
          facing: an.facing,
          sidestepDir: an.sidestepDir,
          edgeX: 6.4,
          tier: qualityTier,
        },
      );
      entity.group.position.set(an.x, 0, an.z);
      worldGroup.add(entity.group);

      const b = entity.getBounds();
      const handle = physics.addKinematicBox({
        x: an.x,
        y: b.height * 0.5,
        z: an.z,
        hx: b.width * 0.44,
        hy: b.height * 0.5,
        hz: b.length * 0.44,
        collisionGroups: makeInteractionGroups(COLLISION_GROUPS.ANIMAL, COLLISION_GROUPS.PLAYER),
        userData: { type: 'animal', id: an.id, kind: an.type },
      });

      animalRecords.push({ id: an.id, type: an.type, entity, handle, width: b.width, length: b.length });
    }

    // 7. Ambient Sidewalk Pedestrians (scaled by quality tier)
    const pedVariants = ['kurta', 'saree', 'casual', 'vendor'];
    let pedIdx = 0;
    for (const chunk of activeLayout.chunks) {
      if (chunk.isBridge || chunk.isGaliSplit) continue;
      if (pedIdx % q.pedestrianStride === 0) {
        const side = pedIdx % 2 === 0 ? -1 : 1;
        const ped = modelKit ? null : createEntity(
          'pedestrian',
          {
            x: side * (ROAD_HALF_WIDTH + 1.5),
            z: chunk.zStart - 22,
            variant: pedVariants[pedIdx % pedVariants.length],
            tier: qualityTier,
          },
          assets,
        );
        if (ped) {
          ped.group.position.set(side * (ROAD_HALF_WIDTH + 1.5), 0, chunk.zStart - 22);
          ped.group.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;
          worldGroup.add(ped.group);
          pedestrianRecords.push({ entity: ped, z: chunk.zStart - 22 });
          staticDecorHandles.push(ped);
        }
      }
      pedIdx += 1;
    }

    if (modelKit) addKitPeople(posts);

    // 7b. Ambient Kanpur Sightline Life (non-duplicating, clear center lane)
    // Populates the opening bazaar & main-road views so L1 feels genuinely alive
    // with painted trucks, autos, curb sabzi_thelas, and shoppers without duplicating map_gen spawns.
    if (qualityTier !== 'low') {
      const isClear = (x, z, minDist = 7.5) => {
        if (z > -20 || z < -(activeLayout.lengthM - 28)) return false;
        for (const sc of activeLayout.shortcuts ?? []) {
          if (z <= sc.zEntry + 6 && z >= sc.zExit - 6 && Math.abs(x - sc.x) < 5.5) return false;
        }
        for (const tr of trafficRecords) {
          const p = tr.vehicle.group.position;
          if (Math.hypot(p.x - x, p.z - z) < minDist) return false;
        }
        for (const ob of activeLayout.obstacles ?? []) {
          if (ob.type === 'pothole' || ob.type === 'speed_breaker') continue;
          if (Math.hypot(ob.x - x, ob.z - z) < minDist) return false;
        }
        for (const an of animalRecords) {
          const p = an.entity.group.position;
          if (Math.hypot(p.x - x, p.z - z) < minDist) return false;
        }
        return true;
      };

      const hasTypeInBand = (records, type, zMin, zMax) =>
        records.some((r) => {
          const zPos = r.vehicle
            ? r.vehicle.group.position.z
            : r.entity
              ? r.entity.group.position.z
              : r.prop
                ? r.prop.group.position.z
                : 9999;
          return r.type === type && zPos >= zMin && zPos <= zMax;
        });

      const addAmbientVehicle = (id, type, x, z, direction, speed, palette) => {
        if (!isClear(x, z, 8.5)) return;
        const vehicle = makeVehicle(
          type,
          { tier: qualityTier, baseX: x, roadHalfWidth: ROAD_HALF_WIDTH, palette },
          trafficRecords.length,
        );
        const yaw = direction === -1 ? 0 : Math.PI;
        vehicle.group.position.set(x, 0, z);
        vehicle.group.rotation.y = yaw;
        worldGroup.add(vehicle.group);

        const b = vehicle.getBounds();
        const handle = physics.addKinematicBox({
          x,
          y: b.height * 0.5,
          z,
          hx: b.width * 0.46,
          hy: b.height * 0.5,
          hz: b.length * 0.46,
          ry: yaw,
          collisionGroups: makeInteractionGroups(COLLISION_GROUPS.TRAFFIC, COLLISION_GROUPS.PLAYER),
          userData: { type: 'vehicle', id, kind: type },
        });
        trafficRecords.push({
          id,
          type,
          vehicle,
          handle,
          baseX: x,
          speed,
          direction,
          lane: x < 0 ? 'left' : 'right',
          width: b.width,
          length: b.length,
        });
      };

      const addAmbientCurbThela = (id, x, z, rotY) => {
        if (!isClear(x, z, 6.0)) return;
        const prop = makeProp('sabzi_thela', { tier: qualityTier, mood: activeMoodId });
        prop.group.position.set(x, 0, z);
        prop.group.rotation.y = rotY;
        worldGroup.add(prop.group);
        const cs = prop.colliderSize ?? { x: 1.9, y: 1.65, z: 2.5 };
        const handle = physics.addStaticBox({
          x,
          y: cs.y * 0.5,
          z,
          hx: cs.x * 0.44,
          hy: cs.y * 0.5,
          hz: cs.z * 0.44,
          ry: rotY,
          collisionGroups: makeInteractionGroups(COLLISION_GROUPS.PROP, COLLISION_GROUPS.ALL),
          userData: { type: 'obstacle', id, kind: 'sabzi_thela' },
        });
        propRecords.push({ id, type: 'sabzi_thela', handle, knockable: false, prop });
      };

      const addAmbientPedestrian = (x, z, variant, rotY) => {
        if (modelKit || z > -16 || z < -(activeLayout.lengthM - 24)) return;
        const ped = createEntity('pedestrian', { x, z, variant, tier: qualityTier }, assets);
        ped.group.position.set(x, 0, z);
        ped.group.rotation.y = rotY;
        worldGroup.add(ped.group);
        pedestrianRecords.push({ entity: ped, z });
        staticDecorHandles.push(ped);
      };

      // Opening menu sightline (beyond 18m spawn apron, keeping center lane open)
      if (!hasTypeInBand(trafficRecords, 'truck', -75, -24)) {
        addAmbientVehicle('amb_menu_truck', 'truck', -4.0, -56, 1, 7.5, 'saffron');
      }
      if (!hasTypeInBand(trafficRecords, 'auto', -50, -20)) {
        addAmbientVehicle('amb_menu_auto', 'auto', 4.3, -32, -1, 6.2, 'teal');
      }
      if (!hasTypeInBand(propRecords, 'sabzi_thela', -45, -18)) {
        addAmbientCurbThela('amb_menu_thela', -5.95, -24, Math.PI * 0.46);
      }
      addAmbientPedestrian(-8.7, -20, 'kurta', Math.PI * 0.4);
      addAmbientPedestrian(8.7, -24, 'saree', -Math.PI * 0.45);

      // Mid-bazaar / main_road & market_showcase sightline
      const midZ = -Math.min(100, activeLayout.lengthM * 0.25);
      if (!hasTypeInBand(trafficRecords, 'truck', midZ - 65, midZ - 10) &&
          !hasTypeInBand(trafficRecords, 'bus', midZ - 65, midZ - 10)) {
        addAmbientVehicle('amb_mid_truck', 'truck', -3.8, midZ - 32, 1, 8.2, 'royal');
      }
      const midAutos = trafficRecords.filter(
        (r) => r.type === 'auto' && r.vehicle.group.position.z <= midZ + 8 && r.vehicle.group.position.z >= midZ - 65,
      ).length;
      if (midAutos < 1) {
        addAmbientVehicle('amb_mid_auto_1', 'auto', 4.1, midZ - 18, -1, 7.4, 'saffron');
      }
      if (midAutos < 2) {
        addAmbientVehicle('amb_mid_auto_2', 'auto', 4.0, midZ - 46, -1, 6.8, 'teal');
      }
      if (!hasTypeInBand(propRecords, 'sabzi_thela', midZ - 40, midZ - 4)) {
        addAmbientCurbThela('amb_mid_thela_l', -5.95, midZ - 15, Math.PI * 0.48);
        addAmbientCurbThela('amb_mid_thela_r', 5.95, midZ - 26, -Math.PI * 0.46);
      }
      addAmbientPedestrian(-8.7, midZ - 17, 'vendor', Math.PI * 0.5);
      addAmbientPedestrian(8.7, midZ - 22, 'casual', -Math.PI * 0.42);
    }

    // 8. Reset player bike pose + Rapier dynamic body
    if (preservePose) {
      bikeState.x = preservePose.x;
      bikeState.y = preservePose.y;
      bikeState.z = preservePose.z;
      bikeState.yaw = preservePose.yaw;
    } else {
      bikeState.x = activeLayout.pickupPos?.x ?? 0;
      bikeState.y = 0;
      bikeState.z = activeLayout.pickupPos?.z ?? -4;
      bikeState.yaw = 0;
    }
    bikeState.vx = 0;
    bikeState.vy = 0;
    bikeState.vz = 0;
    bikeState.speed = 0;
    bikeState.lean = 0;
    bikeState.steer = 0;
    bikeState.grounded = true;
    bikeState.boosting = false;
    bikeState.braking = false;
    bikeState.bump = 0;
    bikeState.nitroCharge = 1.0;

    ensurePlayerBikeMesh(save.selectedBike);
    playerBike.group.position.set(bikeState.x, bikeState.y, bikeState.z);
    playerBike.group.rotation.y = bikeState.yaw;

    playerBody = createPlayerBody();
    scenePristine = !preservePose;
    updateChunkCulling(bikeState.z);
  }

  /** Gupta ji at his tea cart by the start, a constable and jeep at each police post, then people along both footpaths. */
  function addKitPeople(posts) {
    const place = (variant, opts) => {
      const ped = createPerson(modelKit, variant, opts);
      worldGroup.add(ped.group);
      pedestrianRecords.push({ entity: ped, z: opts.z });
      staticDecorHandles.push(ped);
    };
    const cart = makeProp('chai_tapri', {});
    cart.group.position.set(8.75, 0.22, -21);
    cart.group.rotation.y = -Math.PI / 2;
    worldGroup.add(cart.group);
    place('gupta', { x: 8.75, z: -18.7, yaw: -Math.PI * 0.4 });

    for (const { side, z } of posts) {
      place('cop', { x: side * 8.05, z: z + 1.5, yaw: side * -0.35 });
      const jeep = createParkedJeep(modelKit);
      jeep.group.position.set(side * 9.05, 0.22, z - 6);
      worldGroup.add(jeep.group);
      pedestrianRecords.push({ entity: jeep, z: z - 6 });
      staticDecorHandles.push(jeep);
    }

    const cast = ['casual', 'saree', 'kurta', 'salwar'];
    const perSide = qualityTier === 'high' ? 3 : qualityTier === 'medium' ? 2 : 1;
    let n = 0;
    for (const chunk of activeLayout.chunks) {
      for (const side of [-1, 1]) {
        for (let i = 0; i < perSide; i += 1) {
          const z = chunk.zStart - 11 - (i * 36) / perSide - ((n * 7) % 5);
          n += 1;
          const inGali = chunk.shortcutSide === side;
          const byStall = chunk.index % 3 === 1 && Math.abs(z - chunk.zStart + 30) < 9;
          const byCart = chunk.index === 0 && side > 0 && z > -30;
          const byPost = posts.some((p) => p.side === side && Math.abs(z - p.z + 4) < 16);
          if (inGali || byCart || byPost) continue;
          const walks = n % 3 !== 0 && !byStall && chunk.type !== 'chauraha_busy';
          place(cast[(n + (side > 0 ? 1 : 0)) % 4], {
            x: side * (walks ? 9.15 : 9.35),
            z: byStall ? z + 7 : z,
            look: (n * 3 + chunk.index) % 4,
            yaw: (side * (n % 2 ? 1 : -1) * Math.PI) / 2,
            walk: walks ? 7 : 0,
            dir: n % 2 ? 1 : -1,
            speed: 0.8 + (n % 4) * 0.12,
          });
        }
      }
    }
  }

  function updateChunkCulling(focusZ) {
    const q = QUALITY_TIERS[qualityTier];
    const minZ = focusZ - q.cullAhead;
    const maxZ = focusZ + q.cullBehind;

    for (const rec of chunkRecords) {
      rec.group.visible = rec.zStart >= minZ && rec.zEnd <= maxZ;
      if (rec.group.visible) rec.street?.setDetail(camera.position.z - rec.zStart, q.kitStreetM);
    }
    for (const rec of trafficRecords) {
      const gz = rec.vehicle.group.position.z;
      rec.vehicle.group.visible = gz >= minZ && gz <= maxZ;
    }
    for (const rec of propRecords) {
      if (!rec.prop) continue;
      const gz = rec.prop.group.position.z;
      rec.prop.group.visible = gz >= minZ && gz <= maxZ;
    }
    for (const rec of coinRecords) {
      if (!rec.prop) continue;
      const gz = rec.prop.group.position.z;
      rec.prop.group.visible = !rec.collected && gz >= minZ && gz <= maxZ;
    }
    for (const rec of animalRecords) {
      const gz = rec.entity.group.position.z;
      rec.entity.group.visible = gz >= minZ && gz <= maxZ;
    }
    for (const rec of policeRecords) {
      const gz = rec.vehicle.group.position.z;
      rec.vehicle.group.visible = rec.active || (gz >= minZ && gz <= maxZ);
    }
    for (const rec of pedestrianRecords) {
      rec.entity.group.visible = rec.z >= minZ && rec.z <= maxZ;
    }
  }

  // -------------------------------------------------------------------------
  // Gameplay Events → Audio, Save, Toasts, VFX
  // -------------------------------------------------------------------------

  function handleGameplayEvent(type, payload) {
    switch (type) {
      case 'coin_pickup':
        audio.playChime('coin');
        hud.showToast(`+₹${payload?.value ?? 50}`, 'bonus');
        break;
      case 'near_miss':
        audio.playChime('near_miss');
        if (payload?.streak >= 2) {
          hud.showToast(`Near Miss x${payload.streak}! +₹${payload.bonus}`, 'bonus');
        }
        break;
      case 'shortcut':
        audio.playChime('shortcut');
        hud.showToast(`Shortcut ${payload?.labelHi ?? 'तंग गली'}! +₹${payload?.bonus ?? 100}`, 'success');
        break;
      case 'police_chase':
        audio.playChime('warning');
        hud.showToast('UP Police pursuing! Dive into a Tang Gali!', 'danger');
        break;
      case 'police_escaped':
        audio.playChime('level_up');
        hud.showToast('Police lost! Clean escape!', 'success');
        break;
      case 'crash':
        audio.playCrash(payload?.impactSpeed ?? 12);
        camShake = Math.min(1, camShake + (payload?.hard ? 0.55 : 0.25));
        bikeState.bump = Math.max(bikeState.bump, payload?.hard ? 1.15 : 0.55);
        break;
      case 'challan':
        audio.playChallan();
        // Persist cash & challan counter immediately
        save = {
          ...save,
          coins: Math.max(0, Math.floor(payload.cash ?? save.coins)),
          totalChallans: (save.totalChallans ?? 0) + 1,
        };
        hud.setSave(save);
        void writeSave(save).then((s) => {
          save = s;
        });
        break;
      case 'delivery_done': {
        audio.playChime('delivery');
        // IMPORTANT: result.totalCash ALREADY includes live coins, near-misses,
        // delivery payout, and deducted challans. Do NOT double-add rewardCash!
        const updated = {
          ...save,
          coins: Math.max(0, Math.floor(payload.totalCash ?? save.coins)),
        };
        save = recordLevelResult(updated, payload.levelId, {
          completed: true,
          stars: payload.stars,
          timeSec: payload.elapsedSec,
          score: payload.score,
          challans: payload.challans,
          bestStreak: payload.bestStreak,
          rewardCoins: 0,
        });
        hud.setSave(save);
        void writeSave(save).then((s) => {
          save = s;
        });
        break;
      }
      case 'shift_over': {
        audio.playChime('shift_over');
        save = {
          ...save,
          coins: Math.max(0, Math.floor(payload.totalCash ?? save.coins)),
          totalChallans: (save.totalChallans ?? 0) + (payload.challans ?? 0),
        };
        hud.setSave(save);
        void writeSave(save).then((s) => {
          save = s;
        });
        break;
      }
      default:
        break;
    }
  }

  // -------------------------------------------------------------------------
  // HUD Formatting Helpers
  // -------------------------------------------------------------------------

  function buildHudSnapshot() {
    const snap = gameplay.getHudSnapshot();
    const totalLen = Math.max(1, activeLayout?.lengthM ?? activeLevel.lengthM ?? 600);
    const distanceM = Math.max(0, Math.round(snap.progressRatio * totalLen));
    return {
      ...snap,
      missionId: snap.levelId,
      countdown: Math.max(0, Math.ceil(snap.countdownSec)),
      nitro: bikeState.nitroCharge,
      boostCharge: bikeState.nitroCharge,
      immunitySec: snap.immunityTimer,
      challanImmunitySec: snap.immunityTimer,
      progress: snap.progressRatio,
      distanceM,
      lengthM: totalLen,
      speed: bikeState.speed,
      soundEnabled: audio.isEnabled(),
      graphicsTier: qualityTier,
    };
  }

  function syncHudForState(state, payload = {}) {
    if (state === STATES.CHALLAN_CAUGHT) {
      hud.setState(state, {
        ...payload,
        fine: payload.fine ?? CHALLAN_FINE,
        remainingCash: payload.cash ?? gameplay.getState().cash,
        cash: payload.cash ?? gameplay.getState().cash,
        challanCount: payload.challansThisRun ?? gameplay.getState().challansThisRun,
        totalChallans: save.totalChallans ?? 0,
        immunitySec: payload.immunityTimer ?? 4,
      });
    } else if (state === STATES.DELIVERY_DONE) {
      const end = payload.levelId ? payload : gameplay.getEndResult();
      hud.setState(state, {
        ...end,
        levelId: end.levelId ?? activeLevel.id,
        timeSec: end.elapsedSec,
        timeBonus: end.timeBonusEarned ?? 0,
        shortcutBonus: end.shortcutBonusEarned ?? 0,
        totalReward: end.rewardCash ?? 0,
        rewardCoins: end.rewardCash ?? 0,
      });
    } else if (state === STATES.SHIFT_OVER) {
      const snap = gameplay.getHudSnapshot();
      const totalLen = activeLayout?.lengthM ?? activeLevel.lengthM ?? 600;
      hud.setState(state, {
        ...payload,
        levelId: activeLevel.id,
        progress: snap.progressRatio,
        distanceM: Math.round(snap.progressRatio * totalLen),
        lengthM: totalLen,
      });
    } else if (state === STATES.COUNTDOWN) {
      hud.setState(state, {
        ...payload,
        levelId: activeLevel.id,
        countdown: Math.max(0, Math.ceil(gameplay.getHudSnapshot().countdownSec)),
      });
    } else if (state === STATES.PLAYING) {
      hud.setState(state, buildHudSnapshot());
    } else {
      hud.setState(state, { ...payload, levelId: activeLevel.id });
    }
  }

  // FSM listeners
  fsm.onChange((to, _from, payload) => {
    if (to === STATES.PLAYING) {
      audio.setPaused(false);
    } else if (
      to === STATES.PAUSED
      || to === STATES.MENU
      || to === STATES.GARAGE
      || to === STATES.DELIVERY_DONE
      || to === STATES.SHIFT_OVER
    ) {
      audio.setSiren(1, false);
      audio.updateEngine(0, false);
      if (to === STATES.PAUSED) audio.setPaused(true);
      if (to !== STATES.PAUSED) {
        for (let i = 0; i < policeRecords.length; i += 1) {
          policeRecords[i].active = false;
          policeRecords[i].vehicle.setSirenActive?.(false);
        }
      }
    }
    garagePedestal.group.visible = to === STATES.GARAGE;
    guideChevron.group.visible = to === STATES.PLAYING || to === STATES.COUNTDOWN;
    garageFillLight.intensity = to === STATES.GARAGE ? 3.2 : 0;

    if (to === STATES.GARAGE) {
      ensurePlayerBikeMesh(save.selectedBike);
      playerBike.group.position.set(0, GARAGE_PEDESTAL_TOP_Y, 0);
      playerBike.group.rotation.set(0, Math.PI + 0.05, 0);
    } else if (to === STATES.MENU || _from === STATES.GARAGE) {
      if (playerBike) {
        playerBike.group.position.set(bikeState.x, bikeState.y, bikeState.z);
        playerBike.group.rotation.y = bikeState.yaw;
      }
    }

    syncHudForState(to, payload);
  });

  // -------------------------------------------------------------------------
  // Mission Actions & Garage Actions
  // -------------------------------------------------------------------------

  function startMission(levelId = currentLevelId) {
    audio.unlock();
    audio.setPaused(false);
    shotCameraOverride = null;
    shotStateLocked = false;
    exitConfirmOpen = false;
    hud.showExitConfirm(false);

    const lvl = getLevelById(levelId) || LEVELS[0];
    currentLevelId = lvl.id;
    save = { ...save, selectedLevel: lvl.id };
    hud.setSave(save);

    gameplay.reset(lvl, save);
    const canReuseScene = scenePristine && activeLayout && activeLevel.id === lvl.id;
    if (!canReuseScene) {
      loadLevelScene(lvl.id);
    } else {
      ensurePlayerBikeMesh(save.selectedBike);
      playerBike.group.position.set(bikeState.x, bikeState.y, bikeState.z);
      playerBike.group.rotation.y = bikeState.yaw;
      updateChunkCulling(bikeState.z);
    }
    prevCountdownInt = 4;

    if (fsm.getState() === STATES.COUNTDOWN) {
      syncHudForState(STATES.COUNTDOWN);
    } else {
      fsm.transition(STATES.COUNTDOWN, { levelId: lvl.id });
    }
  }

  function backToMenu() {
    shotCameraOverride = null;
    shotStateLocked = false;
    exitConfirmOpen = false;
    hud.showExitConfirm(false);
    audio.setSiren(1, false);
    audio.updateEngine(0, false);
    audio.setPaused(false);
    gameplay.reset(activeLevel, save);
    loadLevelScene(activeLevel.id);
    fsm.transition(STATES.MENU, { levelId: activeLevel.id });
  }

  function openGarage() {
    audio.unlock();
    audio.playChime('button');
    shotCameraOverride = null;
    ensurePlayerBikeMesh(save.selectedBike);
    fsm.transition(STATES.GARAGE);
  }

  function buyBike(bikeId) {
    const spec = BIKE_SPECS[bikeId];
    if (!spec) return;
    if (save.unlockedBikes.includes(bikeId)) {
      selectBike(bikeId);
      return;
    }
    const discounted =
      spec.discountAfterLevel &&
      save.levelResults?.[String(spec.discountAfterLevel)]?.completed;
    const price = discounted ? spec.discountPrice : spec.price;
    if (save.coins < price) {
      hud.showToast('Not enough coins!', 'warning');
      return;
    }
    save = {
      ...save,
      coins: save.coins - price,
      unlockedBikes: [...save.unlockedBikes, bikeId],
      selectedBike: bikeId,
    };
    audio.playChime('level_up');
    hud.setSave(save);
    ensurePlayerBikeMesh(bikeId);
    if (fsm.getState() === STATES.GARAGE) {
      playerBike.group.position.set(0, GARAGE_PEDESTAL_TOP_Y, 0);
    }
    hud.showToast(`Unlocked ${spec.nameEn}!`, 'success');
    void writeSave(save).then((s) => {
      save = s;
    });
  }

  function selectBike(bikeId) {
    if (!BIKE_SPECS[bikeId] || !save.unlockedBikes.includes(bikeId)) return;
    save = { ...save, selectedBike: bikeId };
    audio.playChime('button');
    hud.setSave(save);
    ensurePlayerBikeMesh(bikeId);
    if (fsm.getState() === STATES.GARAGE) {
      playerBike.group.position.set(0, GARAGE_PEDESTAL_TOP_Y, 0);
    }
    void writeSave({ selectedBike: bikeId }).then((s) => {
      save = s;
    });
  }

  function buyUpgrade(upgradeId) {
    const spec = UPGRADE_SPECS[upgradeId];
    if (!spec) return;
    const curLv = save.upgrades?.[upgradeId] ?? 0;
    const cost = getUpgradeCost(curLv);
    if (cost === null) return;
    if (save.coins < cost) {
      hud.showToast('Not enough coins!', 'warning');
      return;
    }
    save = {
      ...save,
      coins: save.coins - cost,
      upgrades: {
        ...save.upgrades,
        [upgradeId]: curLv + 1,
      },
    };
    audio.playChime('level_up');
    hud.setSave(save);
    hud.showToast(`${spec.labelEn} Lv.${curLv + 1}!`, 'success');
    void writeSave(save).then((s) => {
      save = s;
    });
  }

  function toggleSound() {
    const next = !audio.isEnabled();
    audio.unlock();
    audio.setEnabled(next);
    save = { ...save, soundEnabled: next };
    hud.setSave(save);
    void writeSave({ soundEnabled: next }).then((s) => {
      save = s;
    });
  }

  // -------------------------------------------------------------------------
  // HUD Mount
  // -------------------------------------------------------------------------

  const hud = createHUD(hudRoot, {
    onPlay: (lvlId) => startMission(lvlId ?? currentLevelId),
    onSelectLevel: (lvlId) => {
      audio.unlock();
      audio.playChime('button');
      if (lvlId <= save.unlockedLevel) {
        currentLevelId = lvlId;
        save = { ...save, selectedLevel: lvlId };
        hud.setSave(save);
        loadLevelScene(lvlId);
      }
    },
    onOpenGarage: openGarage,
    onCloseGarage: () => {
      audio.playChime('button');
      if (playerBike) {
        playerBike.group.position.set(bikeState.x, bikeState.y, bikeState.z);
        playerBike.group.rotation.y = bikeState.yaw;
      }
      fsm.transition(STATES.MENU);
    },
    onSelectBike: selectBike,
    onBuyBike: buyBike,
    onBuyUpgrade: buyUpgrade,
    onPause: () => {
      if (fsm.getState() === STATES.PLAYING || fsm.getState() === STATES.COUNTDOWN) {
        input.reset();
        fsm.transition(STATES.PAUSED);
      }
    },
    onResume: () => {
      if (fsm.getState() === STATES.PAUSED) {
        audio.unlock();
        audio.setPaused(false);
        fsm.transition(STATES.PLAYING);
      }
    },
    onRestart: () => startMission(activeLevel.id),
    onNextLevel: () => {
      const nextId = Math.min(LEVELS.length, activeLevel.id + 1);
      startMission(nextId);
    },
    onBackToMenu: backToMenu,
    onDismissChallan: () => {
      if (fsm.getState() === STATES.CHALLAN_CAUGHT) {
        audio.unlock();
        audio.setPaused(false);
        fsm.transition(STATES.PLAYING);
      }
    },
    onSetQuality: (tier) => {
      audio.unlock();
      audio.playChime('button');
      applyQuality(tier, { persist: true, rebuild: false });
    },
    onToggleSound: toggleSound,
    onConfirmExit: () => {
      exitConfirmOpen = false;
      hud.showExitConfirm(false);
      if (window.Capacitor?.Plugins?.App?.exitApp) {
        window.Capacitor.Plugins.App.exitApp();
      } else {
        hud.showToast('Safe exit — thanks for riding Kanpur Rush!', 'info');
      }
    },
    onCancelExit: () => {
      exitConfirmOpen = false;
      hud.showExitConfirm(false);
    },
    onTouchAction: (action, active) => {
      audio.unlock();
      input.setTouchAction(action, active);
    },
  });

  hud.setSave(save);
  hud.setMode(input.isTouchMode());
  hud.setState(STATES.MENU, { levelId: currentLevelId });

  // -------------------------------------------------------------------------
  // Horn Pulse & Animal Reaction Helper
  // -------------------------------------------------------------------------

  function fireHornPulse() {
    audio.unlock();
    audio.playHorn();
    bikeState.hornFlashTimer = 0.5;
    playerBike?.setHornFlash(true);

    const pos = { x: bikeState.x, y: bikeState.y, z: bikeState.z };
    const info = gameplay.handleHorn(pos);
    const radius = info.radius ?? getEffectiveBikeStats().hornRadius;

    for (const rec of animalRecords) {
      rec.entity?.reactToHorn?.(pos, radius);
    }
    hud.showToast('PEEN-PEEN! हॉर्न', 'info');
  }

  // -------------------------------------------------------------------------
  // Fixed-Timestep Physics & Gameplay Tick
  // -------------------------------------------------------------------------

  function stepSimulation(dt) {
    const state = fsm.getState();

    // Update horn flash timeout
    if (bikeState.hornFlashTimer > 0) {
      bikeState.hornFlashTimer -= dt;
      if (bikeState.hornFlashTimer <= 0) {
        playerBike?.setHornFlash(false);
      }
    }

    // Consume global discrete actions (Esc/P, Enter)
    if (input.consumePause()) {
      if (exitConfirmOpen) {
        exitConfirmOpen = false;
        hud.showExitConfirm(false);
      } else if (state === STATES.GARAGE) {
        if (playerBike) {
          playerBike.group.position.set(bikeState.x, bikeState.y, bikeState.z);
          playerBike.group.rotation.y = bikeState.yaw;
        }
        fsm.transition(STATES.MENU);
      } else if (state === STATES.PLAYING || state === STATES.COUNTDOWN) {
        input.reset();
        fsm.transition(STATES.PAUSED);
      } else if (state === STATES.PAUSED) {
        audio.unlock();
        audio.setPaused(false);
        fsm.transition(STATES.PLAYING);
      } else if (state === STATES.MENU) {
        exitConfirmOpen = true;
        hud.showExitConfirm(true);
      }
      return;
    }

    if (input.consumeConfirm()) {
      if (state === STATES.MENU && !exitConfirmOpen) {
        startMission(currentLevelId);
        return;
      } else if (state === STATES.CHALLAN_CAUGHT) {
        fsm.transition(STATES.PLAYING);
        return;
      }
    }

    // People of the model kit walk in every state; those out of sight wait
    if (modelKit) {
      for (const r of pedestrianRecords) if (r.entity.group.visible) r.entity.update(dt);
    }

    // Animate coin spinners regardless of menu/playing
    for (const c of coinRecords) {
      if (!c.collected && c.prop?.group?.userData?.spinner) {
        c.prop.group.userData.spinner.rotation.y += dt * 3.1;
      } else if (!c.collected && c.prop?.group) {
        c.prop.group.rotation.y += dt * 2.4;
      }
    }

    if (state === STATES.GARAGE) {
      playerBike?.update(dt, { speed: 0, throttle: 0.1, grounded: true });
      return;
    }

    if (state === STATES.MENU) {
      playerBike?.update(dt, { speed: 0, throttle: 0.18, grounded: true });
      for (const t of trafficRecords) {
        t.vehicle.update(dt, { speed: 0, roadHalfWidth: ROAD_HALF_WIDTH, disableAI: true });
      }
      for (const a of animalRecords) {
        a.entity.update(dt, { time: elapsedClock });
      }
      return;
    }

    if (state === STATES.COUNTDOWN) {
      gameplay.step(dt, bikeState, null);
      const cdInt = Math.max(0, Math.ceil(gameplay.getHudSnapshot().countdownSec));
      if (cdInt !== prevCountdownInt && cdInt <= 3) {
        prevCountdownInt = cdInt;
        audio.playChime(cdInt === 0 ? 'go' : 'countdown');
      }
      playerBike?.update(dt, { speed: 0, throttle: 0.3, grounded: true });
      return;
    }

    if (state !== STATES.PLAYING) {
      return;
    }

    scenePristine = false;

    // Read continuous input
    const inp = input.getState();
    const stats = getEffectiveBikeStats();

    if (input.consumeHorn()) {
      fireHornPulse();
    }

    // Nitro charge / boost logic
    const wantsBoost = Boolean(inp.boost && inp.throttle > 0 && bikeState.nitroCharge > 0.04);
    bikeState.boosting = wantsBoost;
    if (wantsBoost) {
      bikeState.nitroCharge = Math.max(0, bikeState.nitroCharge - dt / stats.boostDuration);
    } else {
      bikeState.nitroCharge = Math.min(1, bikeState.nitroCharge + dt * stats.rechargeRate);
    }

    // Arcade speed & acceleration
    const topSpeed = wantsBoost ? stats.maxSpeed * stats.boostMultiplier : stats.maxSpeed;
    const isBraking = inp.brake > 0;
    bikeState.braking = isBraking;

    if (isBraking) {
      bikeState.speed = Math.max(0, bikeState.speed - stats.brakePower * dt);
    } else if (inp.throttle > 0) {
      const accelRate = wantsBoost ? stats.accel * 1.45 : stats.accel;
      bikeState.speed = Math.min(topSpeed, bikeState.speed + accelRate * dt);
    } else {
      // Gentle engine coast drag
      bikeState.speed = Math.max(0, bikeState.speed - 9.5 * dt);
    }

    // Crisp lean-into-turn motorcycle steering
    const steerInput = clamp(inp.steer, -1, 1);
    bikeState.steer = steerInput;
    const speedFactor = clamp(0.45 + (bikeState.speed / Math.max(1, stats.maxSpeed)) * 0.75, 0.45, 1.1);
    const turnRate = 1.95 * stats.handling * speedFactor;

    if (Math.abs(steerInput) > 0.02) {
      // A/Left (steer=-1) turns +yaw (left toward -X); D/Right (steer=+1) turns -yaw (right toward +X)
      bikeState.yaw = clamp(bikeState.yaw - steerInput * turnRate * dt, -0.78, 0.78);
    } else {
      // Gentle self-centering along the bazaar road (-Z)
      bikeState.yaw *= Math.exp(-5.0 * dt);
    }

    // Move along forward direction (-sin(yaw), -cos(yaw)) + subtle lateral agility
    const sinY = Math.sin(bikeState.yaw);
    const cosY = Math.cos(bikeState.yaw);
    const targetVx = -sinY * bikeState.speed + steerInput * (bikeState.speed > 1.5 ? 2.1 : 0.6);
    const targetVz = -cosY * bikeState.speed;

    // Drive real Rapier3D dynamic player body
    if (playerBody) {
      const curVel = playerBody.body.linvel();
      const t = playerBody.body.translation();
      bikeState.vy = curVel.y;
      playerBody.body.setLinvel({ x: targetVx, y: curVel.y, z: targetVz }, true);

      // Update traffic vehicles & kinematic Rapier bodies
      for (const rec of trafficRecords) {
        if (Math.abs(rec.vehicle.group.position.z - t.z) > 190) continue;
        rec.vehicle.group.position.z += rec.direction * rec.speed * dt;
        // Loop vehicle gently inside road corridor
        if (rec.vehicle.group.position.z > -16) {
          rec.vehicle.group.position.z = -(activeLayout.lengthM - 24);
        } else if (rec.vehicle.group.position.z < -(activeLayout.lengthM - 16)) {
          rec.vehicle.group.position.z = -24;
        }
        rec.vehicle.update(dt, {
          speed: rec.speed,
          baseX: rec.baseX,
          roadHalfWidth: ROAD_HALF_WIDTH,
        });
        physics.setKinematicTarget(
          rec.handle,
          { x: rec.vehicle.group.position.x, y: 0.9, z: rec.vehicle.group.position.z },
          { x: 0, y: rec.direction === -1 ? 0 : Math.PI, z: 0 },
        );
      }

      // Update animals & cops
      for (const rec of animalRecords) {
        rec.entity.update(dt, { time: elapsedClock, playerPos: bikeState });
        physics.setKinematicTarget(rec.handle, {
          x: rec.entity.group.position.x,
          y: 0.7,
          z: rec.entity.group.position.z,
        });
      }

      // Update police pursuit bike(s)
      const gpState = gameplay.getState();
      let closestPoliceDist = Infinity;
      for (let i = 0; i < policeRecords.length; i += 1) {
        const pRec = policeRecords[i];
        pRec.active = Boolean(gpState.policeChase && !gpState.inShortcut && gpState.immunityTimer <= 0);
        pRec.vehicle.setSirenActive?.(pRec.active || gpState.policeChase);

        if (pRec.active) {
          const slot = getPursuitSlot(i, bikeState.speed);
          const targetZ = t.z + slot.z;
          const targetX = clamp(t.x + slot.x, -ROAD_HALF_WIDTH + 1.1, ROAD_HALF_WIDTH - 1.1);
          // Catch up faster when behind player
          const chaseSpeed = pRec.z > targetZ ? 14 : 6;
          pRec.z = lerp(pRec.z, targetZ, Math.min(1, dt * chaseSpeed * 0.45));
          pRec.x = lerp(pRec.x, targetX, Math.min(1, dt * 4.5));
          // Pull out if too far behind when chase starts
          if (pRec.z - t.z > 32) {
            pRec.z = t.z + 24;
          }
          const dist = Math.hypot(pRec.x - t.x, pRec.z - t.z);
          if (dist < closestPoliceDist) closestPoliceDist = dist;
          pRec.vehicle.group.position.set(pRec.x, 0, pRec.z);
          pRec.vehicle.group.rotation.y = 0;
          pRec.vehicle.update(dt, {
            speed: Math.max(bikeState.speed, 10),
            targetPos: bikeState,
            roadHalfWidth: ROAD_HALF_WIDTH,
          });
        } else if (gpState.inShortcut || gpState.immunityTimer > 0) {
          // Back off respectfully when player slips into a tang gali or has immunity
          pRec.z += dt * 4.0;
          pRec.vehicle.group.position.set(pRec.x, 0, pRec.z);
          pRec.vehicle.update(dt, { speed: 6, disableAI: true });
        } else {
          // Passive cruise patrol ahead
          pRec.vehicle.group.position.set(pRec.x, 0, pRec.z);
          pRec.vehicle.update(dt, { speed: 0, disableAI: true });
        }
        physics.setKinematicTarget(pRec.handle, { x: pRec.x, y: 0.85, z: pRec.z });
      }

      // Step Rapier3D physics world
      physics.step(dt);

      // Drain real Rapier collision events
      physics.drainCollisions(({ started, userData1, userData2 }) => {
        if (!started) return;
        const a = userData1;
        const b = userData2;
        if (!a || !b) return;
        const other = a.type === 'player' ? b : b.type === 'player' ? a : null;
        if (!other || other.type === 'ground' || other.type === 'wall' || other.type === 'alley_wall') {
          return;
        }
        if (other.type === 'coin_pickup') {
          const coin = coinRecords.find((c) => c.id === other.id);
          if (coin && !coin.collected) {
            coin.collected = true;
            coin.prop.group.visible = false;
            gameplay.handleCollision({ type: 'coin_pickup', id: coin.id });
          }
          return;
        }
        if (other.type === 'speed_breaker') {
          const cur = playerBody.body.linvel();
          if (bikeState.speed > 6 && playerBody.body.translation().y < PLAYER_HALF_H + 0.15) {
            playerBody.body.setLinvel({ x: cur.x, y: 4.8, z: cur.z }, true);
            bikeState.bump = 0.85;
          }
          gameplay.handleCollision({
            type: 'speed_breaker',
            id: other.id,
            impactSpeed: bikeState.speed * 0.4,
          });
          return;
        }
        if (other.type === 'pothole') {
          bikeState.bump = 1.0;
          bikeState.speed = Math.max(4, bikeState.speed * 0.82);
          gameplay.handleCollision({
            type: 'pothole',
            id: other.id,
            impactSpeed: bikeState.speed * 0.65,
          });
          return;
        }
        if (other.type === 'barricade' || other.type === 'obstacle' || other.type === 'vehicle' || other.type === 'animal') {
          const impactSpeed = bikeState.speed;
          if (other.kind !== 'cone' && other.kind !== 'crate') {
            bikeState.speed = Math.max(2, bikeState.speed * 0.58);
          }
          gameplay.handleCollision({
            type: other.type,
            kind: other.kind,
            id: other.id,
            impactSpeed,
          });
        }
      });

      // Read resolved position back from Rapier
      const resolved = playerBody.body.translation();
      // A blocked bike must lose speed, or the speedometer and arrest check treat it as still racing.
      // The 2 m/s floor matches the crash floor and leaves enough speed to steer off the obstacle.
      const movedSpeed = Math.hypot(resolved.x - t.x, resolved.z - t.z) / dt;
      if (movedSpeed < bikeState.speed * 0.5) {
        bikeState.speed = Math.min(bikeState.speed, Math.max(2, movedSpeed));
      }
      bikeState.x = resolved.x;
      bikeState.y = Math.max(0, resolved.y - PLAYER_HALF_H);
      bikeState.z = resolved.z;
      bikeState.grounded = bikeState.y < 0.08;

      // Keep knockable dynamic props synced to Rapier bodies
      for (const pRec of propRecords) {
        if (!pRec.knockable || !pRec.handle || !pRec.prop) continue;
        const pt = pRec.handle.body.translation();
        const pr = pRec.handle.body.rotation();
        const cs = pRec.prop.colliderSize ?? { y: 0.75 };
        pRec.prop.group.position.set(pt.x, Math.max(0, pt.y - cs.y * 0.5), pt.z);
        pRec.prop.group.quaternion.set(pr.x, pr.y, pr.z, pr.w);
      }

      // Build nearby entities array for real near-miss detection
      const nearbyEntities = [];
      for (const rec of trafficRecords) {
        if (Math.abs(rec.vehicle.group.position.z - bikeState.z) < 4.5) {
          nearbyEntities.push({
            id: rec.id,
            type: rec.type,
            x: rec.vehicle.group.position.x,
            z: rec.vehicle.group.position.z,
            minHitDist: (rec.width ?? 1.4) * 0.5 + PLAYER_HALF_W,
          });
        }
      }
      for (const rec of animalRecords) {
        if (Math.abs(rec.entity.group.position.z - bikeState.z) < 4.5) {
          nearbyEntities.push({
            id: rec.id,
            type: rec.type,
            x: rec.entity.group.position.x,
            z: rec.entity.group.position.z,
            minHitDist: (rec.width ?? 0.9) * 0.5 + PLAYER_HALF_W,
          });
        }
      }

      gameplay.step(
        dt,
        {
          x: bikeState.x,
          y: bikeState.y,
          z: bikeState.z,
          speed: bikeState.speed,
          policeDistance: closestPoliceDist,
          nearbyEntities,
        },
        null,
      );

      // Update Web Audio engine & siren
      audio.updateEngine(clamp(bikeState.speed / Math.max(1, stats.maxSpeed), 0, 1), wantsBoost);
      if (gameplay.getState().policeChase) {
        const distNorm = clamp(closestPoliceDist / 45, 0, 1);
        audio.setSiren(distNorm, true);
      } else {
        audio.setSiren(1, false);
      }
    }

    // Visual bike update (lean, wheel spin, suspension, lights, exhaust)
    const targetLean = clamp(-steerInput * clamp(bikeState.speed / 18, 0.2, 1.0) * 0.38, -0.44, 0.44);
    bikeState.lean = lerp(bikeState.lean, targetLean, Math.min(1, dt * 10));
    playerBike?.group.position.set(bikeState.x, bikeState.y, bikeState.z);
    playerBike?.group.rotation.set(0, bikeState.yaw, 0);
    playerBike?.setLean(bikeState.lean);
    playerBike?.update(dt, {
      speed: bikeState.speed,
      steer: steerInput,
      lean: bikeState.lean,
      braking: isBraking,
      boosting: wantsBoost,
      throttle: inp.throttle,
      grounded: bikeState.grounded,
      bump: bikeState.bump > 0 ? bikeState.bump : 0,
    });
    bikeState.bump = 0;
  }

  // -------------------------------------------------------------------------
  // Dynamic Camera, Sun Tracking & Guide Arrow Update
  // -------------------------------------------------------------------------

  function updateCamerasAndLights(dt) {
    const state = fsm.getState();
    setViewer(camera.position, QUALITY_TIERS[qualityTier].kitDetailM);

    // Update sky dome & distant skyline silhouette ring centered on camera
    skyDome.mesh.position.set(camera.position.x, 0, camera.position.z);
    skylineRing.group.position.set(camera.position.x, 0, camera.position.z);

    if (shotCameraOverride) {
      camera.position.set(shotCameraOverride.pos[0], shotCameraOverride.pos[1], shotCameraOverride.pos[2]);
      camera.lookAt(shotCameraOverride.look[0], shotCameraOverride.look[1], shotCameraOverride.look[2]);
      camera.fov = shotCameraOverride.fov ?? 60;
      camera.rotation.z = 0;
      camera.updateProjectionMatrix();
      sunLight.target.position.set(shotCameraOverride.look[0], 0, shotCameraOverride.look[2]);
      sunLight.position.copy(sunLight.target.position).addScaledVector(sunDirVec, 52);
      updateChunkCulling(shotCameraOverride.look[2]);
      return;
    }

    if (state === STATES.GARAGE) {
      const ang = elapsedClock * 0.42 + 0.77;
      const dist = 4.9;
      // Shift look target along camera-right so rotating bike sits centered in open left ~55-59% viewport
      const shiftRight = 1.18;
      const rightX = Math.cos(ang);
      const rightZ = -Math.sin(ang);
      camera.position.set(Math.sin(ang) * dist, 1.42, Math.cos(ang) * dist);
      camera.lookAt(rightX * shiftRight, 0.72, rightZ * shiftRight);
      camera.fov = 45;
      camera.updateProjectionMatrix();
      sunLight.position.set(-14, 22, 16);
      sunLight.target.position.set(0, 0.5, 0);
      updateChunkCulling(0);
      return;
    }

    if (state === STATES.MENU) {
      // Hero 3/4 golden-hour street angle framing bike prominently clear of left CTAs & bottom rail
      const sway = Math.sin(elapsedClock * 0.35) * 0.5;
      const desiredPos = new THREE.Vector3(-1.55 + sway, 1.92, 1.45);
      const desiredLook = new THREE.Vector3(-0.45, 1.25, -18);
      camPosCurrent.lerp(desiredPos, 1 - Math.exp(-3 * dt));
      camLookCurrent.lerp(desiredLook, 1 - Math.exp(-3 * dt));
      camera.position.copy(camPosCurrent);
      camera.lookAt(camLookCurrent);
      camera.fov = 58;
      camera.updateProjectionMatrix();
      sunLight.target.position.set(0, 0, -24);
      sunLight.position.copy(sunLight.target.position).addScaledVector(sunDirVec, 52);
      updateChunkCulling(-10);
      return;
    }

    // Dynamic third-person chase cam (+Z behind bike looking down -Z)
    const speedRatio = clamp(bikeState.speed / 30, 0, 1.3);
    const maxFov = bikeState.boosting ? 71 : 67.5;
    const desiredFov = lerp(58, maxFov, clamp(speedRatio * (bikeState.boosting ? 1.15 : 0.9), 0, 1));
    camera.fov = lerp(camera.fov, desiredFov, 1 - Math.exp(-6 * dt));
    camera.updateProjectionMatrix();

    const shakeMag = camShake * 0.22;
    const shakeX = shakeMag > 0.002 ? Math.sin(elapsedClock * 55) * shakeMag : 0;
    const shakeY = shakeMag > 0.002 ? Math.cos(elapsedClock * 47) * shakeMag : 0;
    camShake = Math.max(0, camShake - dt * 2.2);

    const chaseBack = lerp(6.8, 7.6, clamp(speedRatio, 0, 1));
    const chaseHeight = lerp(3.45, 3.15, clamp(speedRatio, 0, 1));
    const desiredPos = new THREE.Vector3(
      bikeState.x * 0.88 + shakeX,
      bikeState.y + chaseHeight + shakeY,
      bikeState.z + chaseBack,
    );
    const desiredLook = new THREE.Vector3(
      bikeState.x - bikeState.steer * 1.15,
      bikeState.y + 1.45,
      bikeState.z - 16,
    );

    const posAlpha = 1 - Math.exp(-8.5 * dt);
    camPosCurrent.lerp(desiredPos, posAlpha);
    camLookCurrent.lerp(desiredLook, 1 - Math.exp(-10 * dt));
    camera.position.copy(camPosCurrent);
    camera.lookAt(camLookCurrent);

    // Subtle banking roll into turns
    camRollCurrent = lerp(camRollCurrent, -bikeState.steer * 0.045 * clamp(speedRatio, 0.2, 1), 1 - Math.exp(-7 * dt));
    camera.rotation.z = camRollCurrent;

    // Texel-snapped directional shadow box ahead of bike (prevents shadow edge shimmering)
    const focusZ = bikeState.z - 16;
    const snap = 48 / Math.max(512, QUALITY_TIERS[qualityTier].shadowMapSize || 1024);
    const sx = Math.round(bikeState.x / snap) * snap;
    const sz = Math.round(focusZ / snap) * snap;
    sunLight.target.position.set(sx, 0, sz);
    sunLight.position.copy(sunLight.target.position).addScaledVector(sunDirVec, 52);
    updateChunkCulling(bikeState.z);

    // Guide chevron targets nearest upcoming shortcut within 55m, else drop gate beacon
    if (activeLayout) {
      let target = activeLayout.dropPos ?? { x: 0, z: -(activeLayout.lengthM - 8) };
      let isShortcut = false;
      for (const sc of activeLayout.shortcuts ?? []) {
        const distAhead = bikeState.z - sc.zEntry;
        if (distAhead > -12 && distAhead < 58) {
          target = { x: sc.x, z: sc.zEntry };
          isShortcut = true;
          break;
        }
      }
      guideChevron.update(elapsedClock, bikeState, target, isShortcut);
    }
  }

  // -------------------------------------------------------------------------
  // Main Render Loop
  // -------------------------------------------------------------------------

  function renderFrame() {
    if (animatedWaterMats.length > 0 && qualityTier !== 'low') {
      const flowX = (elapsedClock * 0.045) % 1;
      const flowY = (elapsedClock * 0.018) % 1;
      const ripplePulse = 0.20 + Math.sin(elapsedClock * 2.2) * 0.05;
      let normUpdated = false;
      for (const wm of animatedWaterMats) {
        if (wm.map) {
          wm.map.offset.set(flowX, flowY);
        }
        if (wm.isMeshPhysicalMaterial && wm.normalScale) {
          wm.normalScale.set(ripplePulse, ripplePulse);
        }
        if (!normUpdated && wm.normalMap) {
          wm.normalMap.offset.set((elapsedClock * 0.068) % 1, -(elapsedClock * 0.024) % 1);
          normUpdated = true;
        }
      }
    }
    if (hazeMotes && hazeMotes.points.visible) {
      hazeMotes.points.position.set(
        bikeState.x * 0.65 + Math.sin(elapsedClock * 0.35) * 0.8,
        Math.sin(elapsedClock * 0.55) * 0.18,
        bikeState.z,
      );
    }
    if (motionBlurPass) {
      const isPlaying = fsm.getState() === STATES.PLAYING && !shotCameraOverride;
      const spdNorm = clamp((bikeState.speed - 8) / 26, 0, 1);
      const targetBlur = isPlaying
        ? spdNorm * (bikeState.boosting ? 0.026 : 0.015)
        : 0.0;
      motionBlurPass.uniforms.uStrength.value = lerp(
        motionBlurPass.uniforms.uStrength.value,
        targetBlur,
        0.16,
      );
    }
    if (qualityTier === 'high' && composer) {
      try {
        composer.render();
      } catch {
        composer = null;
        bloomPass = null;
        motionBlurPass = null;
        renderer.render(scene, camera);
      }
    } else {
      renderer.render(scene, camera);
    }
    if (!firstFrameRendered) {
      firstFrameRendered = true;
      window.__KANPUR_RUSH__.ready = true;
    }
  }

  function tick(nowMs) {
    if (disposed) return;
    requestAnimationFrame(tick);

    const rawDt = Math.max(0, (nowMs - lastFrameMs) * 0.001);
    lastFrameMs = nowMs;
    const clampedDt = Math.min(rawDt, MAX_FRAME_DT);
    elapsedClock += clampedDt;

    // FPS tracker + non-destructive adaptive quality downshift guard
    fpsFrames += 1;
    if (adaptiveCooldownSec > 0) adaptiveCooldownSec -= clampedDt;
    if (nowMs - lastFpsSampleMs >= 400) {
      currentFps = Math.round((fpsFrames * 1000) / Math.max(1, nowMs - lastFpsSampleMs));
      fpsFrames = 0;
      lastFpsSampleMs = nowMs;
      if (
        fsm.getState() === STATES.PLAYING &&
        !shotCameraOverride &&
        !isCapture &&
        !document.hidden &&
        adaptiveCooldownSec <= 0
      ) {
        if (currentFps > 0 && currentFps < 24 && qualityTier !== 'low') {
          lowFpsStreak += 1;
          if (lowFpsStreak >= 8) {
            const nextTier = qualityTier === 'high' ? 'medium' : 'low';
            lowFpsStreak = 0;
            adaptiveCooldownSec = 6.0;
            applyQuality(nextTier, { persist: false, rebuild: false });
          }
        } else {
          lowFpsStreak = Math.max(0, lowFpsStreak - 1);
        }
      }
    }

    // Sync touch/PC mode changes dynamically
    const touchNow = input.isTouchMode();
    if (touchNow !== lastTouchMode) {
      lastTouchMode = touchNow;
      hud.setMode(touchNow);
    }

    if (!shotStateLocked) {
      if (fsm.getState() === STATES.COUNTDOWN) {
        // Countdown is non-physics UI timing: use wall-clock dt (capped at 0.5s)
        // so 3..2..1..GO takes ~3s even under slow software rendering.
        const cdDt = Math.min(rawDt, 0.5);
        accumulator = 0;
        stepSimulation(cdDt);
      } else {
        accumulator += clampedDt;
        let substeps = 0;
        while (accumulator >= FIXED_DT && substeps < MAX_SUBSTEPS) {
          stepSimulation(FIXED_DT);
          accumulator -= FIXED_DT;
          substeps += 1;
        }
      }
    }

    updateCamerasAndLights(clampedDt);

    // Throttled HUD updates during gameplay/countdown
    hudSyncTimer += clampedDt;
    const st = fsm.getState();
    if ((st === STATES.PLAYING || st === STATES.COUNTDOWN) && hudSyncTimer >= 0.05) {
      hudSyncTimer = 0;
      hud.render(buildHudSnapshot());
    }

    renderFrame();
  }

  // -------------------------------------------------------------------------
  // Lifecycle Listeners (blur, visibilitychange, resize, Capacitor App)
  // -------------------------------------------------------------------------

  function pauseForLifecycle() {
    if (shotStateLocked) return;
    input.reset();
    audio.setPaused(true);
    if (fsm.getState() === STATES.PLAYING) {
      fsm.transition(STATES.PAUSED);
    }
  }

  window.addEventListener('resize', applyRendererSize);
  window.addEventListener('blur', pauseForLifecycle);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      pauseForLifecycle();
    }
  });
  try {
    const capApp = window.Capacitor?.Plugins?.App;
    if (capApp && typeof capApp.addListener === 'function') {
      capApp.addListener('appStateChange', ({ isActive }) => {
        if (!isActive) pauseForLifecycle();
      });
    }
  } catch {
    // Web browser environment without Capacitor
  }

  // -------------------------------------------------------------------------
  // Deterministic `?shot=` & `window.__KANPUR_RUSH__` API
  // -------------------------------------------------------------------------

  function setShot(name, opts = {}) {
    const lvlId = opts.level ? Number(opts.level) : currentLevelId;
    if (lvlId && lvlId !== activeLevel.id) {
      loadLevelScene(lvlId);
    }

    shotStateLocked = true;
    shotCameraOverride = null;
    scenePristine = false;
    let shotHudPayload = undefined;

    const placeBike = (x, z, yaw = 0, speed = 0) => {
      bikeState.x = x;
      bikeState.y = 0;
      bikeState.z = z;
      bikeState.yaw = yaw;
      bikeState.speed = speed;
      playerBody?.body?.setTranslation?.({ x, y: PLAYER_HALF_H, z }, true);
      playerBike?.group.position.set(x, 0, z);
      playerBike?.group.rotation.set(0, yaw, 0);
      playerBike?.setHeadlight(true, { dusk: isDuskMood(activeLevel.mood) });
      playerBike?.update(0.016, { speed, throttle: speed > 0 ? 0.8 : 0.1, grounded: true });
    };

    switch (name) {
      case 'custom': // free camera for checking models: { pos, look, fov, bike: [x, z] }
        fsm.reset(STATES.PLAYING);
        if (opts.bike) placeBike(opts.bike[0], opts.bike[1]);
        shotCameraOverride = { pos: opts.pos, look: opts.look, fov: opts.fov };
        break;

      case 'menu':
        fsm.reset(STATES.MENU);
        placeBike(0, -4, 0, 0);
        shotCameraOverride = { pos: [-1.55, 1.92, 1.45], look: [-0.45, 1.25, -18], fov: 58 };
        break;

      case 'main_road':
      case 'widescreen': {
        gameplay.reset(activeLevel, save);
        fsm.reset(STATES.PLAYING);
        const z = -Math.min(100, activeLayout.lengthM * 0.25);
        placeBike(1.2, z, 0, 18);
        gameplay.step(0.016, { x: 1.2, y: 0, z, speed: 18 }, null);
        shotCameraOverride = {
          pos: [1.5, 3.5, z + 7.2],
          look: [0.2, 1.5, z - 22],
          fov: name === 'widescreen' ? 66 : 60,
        };
        break;
      }

      case 'market_showcase': {
        gameplay.reset(activeLevel, save);
        fsm.reset(STATES.PLAYING);
        const midZ = -Math.min(100, activeLayout.lengthM * 0.25);
        // Anchor close 3/4 bazaar framing on real spawned sabzi_thela / truck / auto around midZ
        const bandMinZ = midZ - 42;
        const bandMaxZ = midZ - 6;
        const leftThela = propRecords.find((r) => {
          if (r.type !== 'sabzi_thela' || !r.prop) return false;
          const p = r.prop.group.position;
          return p.x < 0 && p.z >= bandMinZ && p.z <= bandMaxZ;
        });
        const oncomingTruck = trafficRecords.find((r) => {
          if (r.type !== 'truck' && r.type !== 'bus') return false;
          const p = r.vehicle.group.position;
          return p.z >= bandMinZ - 8 && p.z <= bandMaxZ;
        });
        const anchorZ = leftThela?.prop?.group.position.z ?? (midZ - 15);
        const focusX = leftThela
          ? clamp((leftThela.prop.group.position.x + (oncomingTruck?.vehicle?.group.position.x ?? -3.8)) * 0.35, -3.2, -1.6)
          : -2.35;
        const bikeZ = anchorZ + 1.0;
        placeBike(-0.35, bikeZ, -0.06, 14);
        gameplay.step(0.016, { x: -0.35, y: 0, z: bikeZ, speed: 14 }, null);
        // Distinct low close 3/4 street angle across the open bazaar toward sabzi_thela, truck, auto & shopfronts
        shotCameraOverride = {
          pos: [2.65, 2.08, anchorZ + 11.5],
          look: [focusX, 1.48, anchorZ - 6.5],
          fov: 56,
        };
        break;
      }

      case 'material_showcase': {
        gameplay.reset(activeLevel, save);
        fsm.reset(STATES.PLAYING);
        const z = -Math.min(100, activeLayout.lengthM * 0.25);
        const auto = trafficRecords.find((r) => r.type === 'auto');
        placeBike(-1.75, z + 0.7, Math.PI * 0.92, 0);
        if (auto) {
          auto.vehicle.group.position.set(1.55, 0, z - 0.55);
          auto.vehicle.group.rotation.y = 0.18;
          for (const record of trafficRecords) {
            if (record !== auto) record.vehicle.group.visible = false;
          }
        }
        shotCameraOverride = {
          pos: [0.15, 2.4, z + 6.2],
          look: [-0.1, 1.0, z - 0.2],
          fov: 48,
        };
        break;
      }

      case 'reflection_showcase': {
        gameplay.reset(activeLevel, save);
        fsm.reset(STATES.PLAYING);
        const bridge = activeLayout.chunks.find((chunk) => chunk.type === 'bridge_span');
        const z = bridge?.zMid ?? -500;
        placeBike(0, z + 8, 0, 0);
        shotCameraOverride = {
          pos: [22, -2, z + 18],
          look: [0, -11.2, z - 6],
          fov: 64,
        };
        break;
      }

      case 'drop_gate': {
        gameplay.reset(activeLevel, save);
        fsm.reset(STATES.PLAYING);
        const archZ = -(activeLayout.lengthM - 14);
        placeBike(0, archZ + 6.5, 0, 18);
        gameplay.step(0.016, { x: 0, y: 0, z: archZ + 6.5, speed: 18 }, null);
        shotCameraOverride = {
          pos: [1.8, 3.2, archZ + 16.5],
          look: [0, 3.6, archZ],
          fov: 66,
        };
        break;
      }

      case 'shortcut_gali': {
        gameplay.reset(activeLevel, save);
        fsm.reset(STATES.PLAYING);
        const sc = activeLayout.shortcuts?.[0];
        if (sc) {
          // Center bike and chase camera cleanly on the carved brick alley centerline (sc.x)
          const z = sc.zEntry - 16;
          const alleyX = sc.x;
          placeBike(alleyX, z, 0, 16);
          gameplay.step(0.016, { x: alleyX, y: 0, z, speed: 16, inShortcut: true, shortcutId: sc.id }, null);
          shotCameraOverride = {
            pos: [alleyX, 2.45, z + 5.2],
            look: [alleyX, 1.35, z - 22],
            fov: 62,
          };
        } else {
          placeBike(-9.1, -203, 0, 16);
          shotCameraOverride = { pos: [-9.1, 2.45, -197.8], look: [-9.1, 1.35, -225], fov: 62 };
        }
        break;
      }

      case 'road_detail': {
        gameplay.reset(activeLevel, save);
        fsm.reset(STATES.PLAYING);
        const pit = activeLayout.obstacles?.find((o) => o.type === 'pothole');
        const x = pit?.x ?? 0;
        const z = pit?.z ?? -132;
        // Keep the rider behind the inspection camera so asphalt and puddle fill the frame.
        placeBike(0, 4, 0, 0);
        shotCameraOverride = {
          pos: [x, 1.65, z + 3.8],
          look: [x, 0.03, z - 0.25],
          fov: 48,
        };
        break;
      }

      case 'police_chase': {
        gameplay.reset(activeLevel, save);
        fsm.reset(STATES.PLAYING);
        const z = -120;
        placeBike(1.0, z, 0, 22);
        gameplay.handleCollision({ type: 'barricade', id: 'shot_barricade', impactSpeed: 12 });
        if (policeRecords[0]) {
          policeRecords[0].active = true;
          policeRecords[0].x = -1.2;
          policeRecords[0].z = z + 5.8;
          policeRecords[0].vehicle.group.position.set(-1.2, 0, z + 5.8);
          policeRecords[0].vehicle.setSirenActive?.(true);
        }
        gameplay.step(0.1, { x: 1.0, y: 0, z, speed: 22, policeDistance: 6.2 }, null);
        shotCameraOverride = { pos: [-1.8, 3.4, z + 11.2], look: [0.4, 1.4, z - 10], fov: 62 };
        break;
      }

      case 'challan':
        gameplay.reset(activeLevel, save);
        fsm.reset(STATES.PLAYING);
        placeBike(0.5, -135, 0, 0);
        if (policeRecords[0]) {
          policeRecords[0].vehicle.group.position.set(-1.5, 0, -131);
          policeRecords[0].vehicle.setSirenActive?.(true);
        }
        gameplay.triggerChallan();
        shotCameraOverride = { pos: [-2.2, 2.9, -126], look: [0, 1.3, -138], fov: 56 };
        break;

      case 'delivery_done': {
        gameplay.reset(activeLevel, save);
        fsm.reset(STATES.PLAYING);
        const dropZ = activeLayout.dropPos?.z ?? -(activeLayout.lengthM - 8);
        placeBike(0, dropZ, 0, 0);
        gameplay.triggerDelivery();
        // Realistic preview payload ONLY for deterministic screenshot display (never alters real gameplay)
        const previewTime = 38.4;
        const parTime = Math.max(1, activeLevel.parTimeSec ?? 75);
        const previewBase = activeLevel.baseReward ?? 250;
        const previewShortcutBonus = activeLevel.shortcutBonus ?? 100;
        const previewTimeBonus = Math.round(
          (activeLevel.timeBonus ?? 150) * clamp((parTime - previewTime) / parTime, 0, 1),
        );
        const previewTotal = previewBase + previewTimeBonus + previewShortcutBonus;
        shotHudPayload = {
          levelId: activeLevel.id,
          completed: true,
          stars: 3,
          elapsedSec: previewTime,
          timeSec: previewTime,
          bestStreak: 4,
          streak: 4,
          shortcutsTaken: 1,
          shortcutsUsed: 1,
          shortcutBonusEarned: previewShortcutBonus,
          shortcutBonus: previewShortcutBonus,
          baseReward: previewBase,
          timeBonusEarned: previewTimeBonus,
          timeBonus: previewTimeBonus,
          rewardCash: previewTotal,
          totalReward: previewTotal,
          rewardCoins: previewTotal,
          challans: 0,
        };
        shotCameraOverride = { pos: [4.2, 3.6, dropZ + 9.5], look: [0, 1.8, dropZ - 4], fov: 56 };
        break;
      }

      case 'garage':
        fsm.reset(STATES.GARAGE);
        garagePedestal.group.visible = true;
        garageFillLight.intensity = 3.2;
        ensurePlayerBikeMesh(save.selectedBike);
        playerBike.group.position.set(0, GARAGE_PEDESTAL_TOP_Y, 0);
        playerBike.group.rotation.set(0, Math.PI + 0.05, 0);
        // Shift look target right so bike sits centered in open left ~55-59% viewport, clear of right panel
        shotCameraOverride = { pos: [3.4, 1.42, 3.5], look: [1.18, 0.72, -0.65], fov: 45 };
        break;

      default:
        shotStateLocked = false;
        break;
    }

    syncHudForState(fsm.getState(), shotHudPayload);
    updateCamerasAndLights(0.016);
    renderFrame();
    return true;
  }

  function triggerEvent(type, payload = {}) {
    scenePristine = false;
    switch (type) {
      case 'spawnAnimalAhead': {
        const z = bikeState.z - (payload?.distance ?? 10);
        const x = payload?.x ?? bikeState.x;
        const kind = payload?.type === 'kutta' ? 'kutta' : 'gaay';
        const def = { x, y: 0, z, facing: 1, edgeX: 6.4, tier: qualityTier };
        const entity = modelKit && (kind === 'gaay' || kind === 'kutta')
          ? createAnimal(modelKit, kind, def)
          : createEntity(kind, def, assets);
        entity.group.position.set(x, 0, z);
        worldGroup.add(entity.group);
        const b = entity.getBounds();
        const handle = physics.addKinematicBox({
          x,
          y: b.height * 0.5,
          z,
          hx: b.width * 0.44,
          hy: b.height * 0.5,
          hz: b.length * 0.44,
          collisionGroups: makeInteractionGroups(COLLISION_GROUPS.ANIMAL, COLLISION_GROUPS.PLAYER),
          userData: { type: 'animal', id: `spawned_${kind}_${Date.now()}`, kind },
        });
        animalRecords.push({ id: `spawned_${kind}_${Date.now()}`, type: kind, entity, handle, width: b.width, length: b.length });
        return true;
      }
      case 'triggerPoliceChase': {
        if (fsm.getState() === STATES.MENU) startMission(activeLevel.id);
        gameplay.handleCollision({ type: 'barricade', id: `event_barricade_${Date.now()}`, impactSpeed: 14 });
        if (policeRecords[0]) {
          policeRecords[0].active = true;
          policeRecords[0].x = bikeState.x - 1.5;
          policeRecords[0].z = bikeState.z + 5.5;
          policeRecords[0].vehicle.setSirenActive?.(true);
        }
        return true;
      }
      case 'fillArrest': {
        if (fsm.getState() !== STATES.PLAYING) {
          fsm.reset(STATES.PLAYING);
        }
        gameplay.triggerChallan();
        return true;
      }
      case 'completeDelivery': {
        if (fsm.getState() !== STATES.PLAYING) {
          fsm.reset(STATES.PLAYING);
        }
        gameplay.triggerDelivery();
        return true;
      }
      case 'hitBarricade': {
        gameplay.handleCollision({ type: 'barricade', id: `hit_bar_${Date.now()}`, impactSpeed: payload?.impactSpeed ?? 16 });
        return true;
      }
      case 'enterShortcut': {
        const sc = activeLayout?.shortcuts?.[0];
        if (sc) {
          bikeState.x = sc.x;
          bikeState.z = sc.zEntry - 5;
          playerBody?.body?.setTranslation?.({ x: bikeState.x, y: PLAYER_HALF_H, z: bikeState.z }, true);
          gameplay.step(0.05, { x: bikeState.x, y: 0, z: bikeState.z, speed: 16, inShortcut: true, shortcutId: sc.id }, null);
          return true;
        }
        return false;
      }
      case 'expireTimer': {
        gameplay.expireTimer();
        return true;
      }
      default:
        return false;
    }
  }

  function getApiState() {
    const gp = gameplay.getState();
    const curState = fsm.getState();
    const authoritativeCash =
      curState === STATES.MENU || curState === STATES.GARAGE ? save.coins : gp.cash;
    return {
      fsmState: curState,
      missionId: activeLevel.id,
      levelId: activeLevel.id,
      timerSec: gp.timerSec,
      elapsedSec: gp.elapsedSec,
      cash: authoritativeCash,
      score: gp.score,
      streak: gp.streak,
      bestStreak: gp.bestStreak,
      inShortcut: gp.inShortcut,
      shortcutTaken: gp.shortcutsTaken > 0,
      shortcutsTaken: gp.shortcutsTaken,
      policeChase: gp.policeChase,
      wantedLevel: gp.policeChase ? Math.max(1, activeLevel.policeProfile?.level ?? 1) : 0,
      wantedTimer: gp.wantedTimer,
      arrestProgress: gp.arrestProgress,
      challanCount: save.totalChallans ?? 0,
      challansThisRun: gp.challansThisRun,
      immunityTimer: gp.immunityTimer,
      hornPulseCount: gp.hornPulseCount,
      bike: {
        x: bikeState.x,
        y: bikeState.y,
        z: bikeState.z,
        yaw: bikeState.yaw,
        speed: bikeState.speed,
        grounded: bikeState.grounded,
      },
      nearbyAnimals: animalRecords
        .filter((a) => Math.abs(a.entity.group.position.z - bikeState.z) < 40)
        .map((a) => {
          const s = a.entity.getState();
          return { id: a.id, type: a.type, x: s.x, z: s.z, state: s.state, startled: s.startled, cleared: s.cleared };
        }),
      qualityTier,
      inputMode: input.isTouchMode() ? 'touch' : 'pc',
      soundEnabled: audio.isEnabled(),
      unlockedLevel: save.unlockedLevel,
      selectedBike: save.selectedBike,
      upgrades: { ...save.upgrades },
      activeErrors: [...activeErrors],
    };
  }

  function getPerf() {
    const info = renderer.info;
    return {
      fps: currentFps,
      drawCalls: info.render?.calls ?? 0,
      triangles: info.render?.triangles ?? 0,
      geometries: info.memory?.geometries ?? 0,
      textures: info.memory?.textures ?? 0,
      dpr: renderer.getPixelRatio(),
      viewport: { width: window.innerWidth, height: window.innerHeight },
    };
  }

  window.__KANPUR_RUSH__ = {
    ready: false,
    setShot,
    setQuality: (tier) => {
      applyQuality(tier, { persist: true, rebuild: false });
      return qualityTier;
    },
    setInputMode: (mode) => {
      input.setInputMode(mode);
      const t = input.isTouchMode();
      lastTouchMode = t;
      hud.setMode(t);
      return t ? 'touch' : 'pc';
    },
    getState: getApiState,
    getPerf,
    triggerEvent,
  };

  // Build initial scene, apply sizing, handle optional `?shot=`, render frame 1!
  applyRendererSize();
  loadLevelScene(currentLevelId);

  if (queryShot) {
    setShot(queryShot, { level: currentLevelId });
  } else {
    updateCamerasAndLights(0.016);
    renderFrame();
  }

  requestAnimationFrame(tick);
}

bootstrap().catch((err) => {
  console.error('[KanpurRush] Fatal boot error:', err);
  activeErrors.push(err?.message || String(err));
  const root = document.getElementById('hud-root');
  if (root) {
    const msg = document.createElement('div');
    msg.className = 'm1-status-card';
    msg.textContent = `KANPUR RUSH failed to start: ${err?.message || err}`;
    root.appendChild(msg);
  }
});
