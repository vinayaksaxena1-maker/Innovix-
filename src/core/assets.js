/**
 * Asset pipeline: Devanagari font preload, cached Kenney GLB loader with fallback,
 * rich procedural SRGB CanvasTextures (road, Kanpur Hindi dukaan boards, Indian truck art,
 * weathered building facades), shared PBR material cache, and clean disposal.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const FONT_FAMILY = 'Noto Sans Devanagari';
const gltfLoader = new GLTFLoader();

const glbCache = new Map(); // normalizedPath -> THREE.Group (template)
const glbPending = new Map(); // normalizedPath -> Promise<THREE.Group>
const warnedPaths = new Set();
const textureCache = new Map(); // cacheKey -> THREE.Texture
const realPBRCache = new Map(); // kind ('asphalt'|'plaster'|'brick') -> { map?, normalMap, roughnessMap }
const materialCaches = new Map(); // tier -> cacheObj

const POLYHAVEN_PBR_MANIFEST = Object.freeze({
  asphalt: Object.freeze({
    diff: './textures/polyhaven/asphalt_02/diff_1k.jpg',
    normal: './textures/polyhaven/asphalt_02/nor_gl_1k.jpg',
    rough: './textures/polyhaven/asphalt_02/rough_1k.jpg',
    repeatX: 3,
    repeatY: 12,
  }),
  plaster: Object.freeze({
    normal: './textures/polyhaven/plastered_wall_02/nor_gl_1k.jpg',
    rough: './textures/polyhaven/plastered_wall_02/rough_1k.jpg',
    repeatX: 2,
    repeatY: 2,
  }),
  brick: Object.freeze({
    diff: './textures/polyhaven/red_brick_pavers/diff_1k.jpg',
    normal: './textures/polyhaven/red_brick_pavers/nor_gl_1k.jpg',
    rough: './textures/polyhaven/red_brick_pavers/rough_1k.jpg',
    repeatX: 2,
    repeatY: 2,
  }),
});

function loadPBRImage(loader, url, { isColor = false, repeatX = 1, repeatY = 1 } = {}) {
  return new Promise((resolve) => {
    loader.load(
      url,
      (tex) => {
        tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(repeatX, repeatY);
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.generateMipmaps = true;
        tex.anisotropy = 8;
        tex.needsUpdate = true;
        resolve(tex);
      },
      undefined,
      () => resolve(null),
    );
  });
}

/**
 * Preloads vendored CC0 Polyhaven 1K photo-scanned PBR maps in parallel.
 * Safe in headless Node/Vitest (resolves immediately with empty cache).
 */
export async function preloadPBRTextures() {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return realPBRCache;
  }
  const loader = new THREE.TextureLoader();
  const entries = Object.entries(POLYHAVEN_PBR_MANIFEST);
  await Promise.allSettled(
    entries.map(async ([kind, spec]) => {
      if (realPBRCache.has(kind)) return;
      const [map, normalMap, roughnessMap] = await Promise.all([
        spec.diff
          ? loadPBRImage(loader, spec.diff, { isColor: true, repeatX: spec.repeatX, repeatY: spec.repeatY })
          : Promise.resolve(null),
        loadPBRImage(loader, spec.normal, { isColor: false, repeatX: spec.repeatX, repeatY: spec.repeatY }),
        loadPBRImage(loader, spec.rough, { isColor: false, repeatX: spec.repeatX, repeatY: spec.repeatY }),
      ]);
      if (normalMap && roughnessMap) {
        const entry = { ...(map ? { map } : {}), normalMap, roughnessMap };
        realPBRCache.set(kind, entry);
      }
    }),
  );
  return realPBRCache;
}

export function getRealPBRSet(kind) {
  return realPBRCache.get(kind) ?? null;
}

function seededNoise(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function makeCanvas(width, height) {
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  return null;
}

function finalizeColorTexture(canvas, { repeatX = 1, repeatY = 1, anisotropy = 8 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = repeatX > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeatY > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export async function preloadFonts() {
  if (typeof document === 'undefined' || !document.fonts) {
    return;
  }
  const loads = [
    document.fonts.load(`700 48px "${FONT_FAMILY}"`),
    document.fonts.load(`600 32px "${FONT_FAMILY}"`),
    document.fonts.load(`400 24px "${FONT_FAMILY}"`),
  ];
  await Promise.allSettled(loads);
  try {
    await document.fonts.ready;
  } catch {
    // Continue safely if browser fonts.ready rejects
  }
}

function normalizeModelPath(rawPath) {
  if (!rawPath || typeof rawPath !== 'string') return '';
  if (rawPath.startsWith('http://') || rawPath.startsWith('https://') || rawPath.startsWith('./')) {
    return rawPath;
  }
  if (rawPath.startsWith('/')) {
    return `.${rawPath}`;
  }
  return `./${rawPath}`;
}

function createProceduralFallback(path) {
  const group = new THREE.Group();
  group.name = `fallback:${path}`;
  const lower = String(path).toLowerCase();

  let geo;
  let color = 0xd97706;
  let yOffset = 0.4;

  if (lower.includes('cone')) {
    geo = new THREE.ConeGeometry(0.28, 0.72, 10);
    color = 0xf97316;
    yOffset = 0.36;
  } else if (lower.includes('coin')) {
    geo = new THREE.CylinderGeometry(0.32, 0.32, 0.08, 16);
    geo.rotateX(Math.PI / 2);
    color = 0xfacc15;
    yOffset = 0.45;
  } else if (lower.includes('barrier')) {
    geo = new THREE.BoxGeometry(1.5, 0.85, 0.35);
    color = lower.includes('white') ? 0xe5e7eb : 0xdc2626;
    yOffset = 0.425;
  } else if (lower.includes('light')) {
    geo = new THREE.CylinderGeometry(0.08, 0.12, 4.2, 8);
    color = 0x6b7280;
    yOffset = 2.1;
  } else if (lower.includes('tree')) {
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.25, 2.2, 7),
      new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.9 }),
    );
    trunk.position.y = 1.1;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    const crown = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.6, 1),
      new THREE.MeshStandardMaterial({ color: 0x3b7a3d, roughness: 0.82 }),
    );
    crown.position.y = 3.1;
    crown.castShadow = true;
    crown.receiveShadow = true;
    group.add(trunk, crown);
    return group;
  } else {
    geo = new THREE.BoxGeometry(0.75, 0.75, 0.75);
    color = 0xb45309;
    yOffset = 0.375;
  }

  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0.08 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = yOffset;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return group;
}

function enableShadows(obj) {
  obj.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
}

function cloneGLBScene(template) {
  const clone = template.clone(true);
  clone.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
      if (child.material) {
        if (Array.isArray(child.material)) {
          child.material = child.material.map((m) => m.clone());
        } else {
          child.material = child.material.clone();
        }
      }
    }
  });
  return clone;
}

export async function loadGLB(rawPath) {
  const path = normalizeModelPath(rawPath);
  if (!path) {
    return createProceduralFallback('empty');
  }

  if (glbCache.has(path)) {
    return cloneGLBScene(glbCache.get(path));
  }

  if (!glbPending.has(path)) {
    const p = new Promise((resolve) => {
      try {
        gltfLoader.load(
          path,
          (gltf) => {
            const scene = gltf?.scene ?? createProceduralFallback(path);
            enableShadows(scene);
            glbCache.set(path, scene);
            resolve(scene);
          },
          undefined,
          (err) => {
            if (!warnedPaths.has(path)) {
              warnedPaths.add(path);
              console.warn(`[Assets] GLB load failed for "${path}", using procedural fallback.`, err?.message ?? err);
            }
            const fallback = createProceduralFallback(path);
            glbCache.set(path, fallback);
            resolve(fallback);
          },
        );
      } catch (err) {
        if (!warnedPaths.has(path)) {
          warnedPaths.add(path);
          console.warn(`[Assets] GLB loader threw for "${path}", using procedural fallback.`, err?.message ?? err);
        }
        const fallback = createProceduralFallback(path);
        glbCache.set(path, fallback);
        resolve(fallback);
      }
    }).finally(() => {
      glbPending.delete(path);
    });
    glbPending.set(path, p);
  }

  const template = await glbPending.get(path);
  return cloneGLBScene(template);
}

/**
 * Procedural cracked dusty Indian asphalt texture (`'main' | 'gali' | 'bridge'`).
 */
export function createRoadTexture(variant = 'main') {
  const key = `road:${variant}`;
  if (textureCache.has(key)) return textureCache.get(key);

  const canvas = makeCanvas(512, 512);
  if (!canvas) {
    const dummyBytes =
      variant === 'gali'
        ? [124, 103, 86, 255]
        : variant === 'bridge'
          ? [131, 124, 114, 255]
          : [116, 107, 96, 255];
    const dummy = new THREE.DataTexture(new Uint8Array(dummyBytes), 1, 1);
    dummy.colorSpace = THREE.SRGBColorSpace;
    dummy.needsUpdate = true;
    textureCache.set(key, dummy);
    return dummy;
  }

  const ctx = canvas.getContext('2d');
  const rng = seededNoise(variant === 'gali' ? 9123 : variant === 'bridge' ? 7741 : 4209);

  if (variant === 'gali') {
    // Dusty brick/cobble narrow Indian alley
    ctx.fillStyle = '#7c6756';
    ctx.fillRect(0, 0, 512, 512);
    const brickH = 24;
    const brickW = 48;
    for (let y = 0; y < 512; y += brickH) {
      const rowOffset = (Math.floor(y / brickH) % 2) * (brickW * 0.5);
      for (let x = -brickW; x < 512 + brickW; x += brickW) {
        const shade = Math.floor(105 + (rng() - 0.5) * 34);
        const warm = Math.floor(shade * 0.84);
        const cool = Math.floor(shade * 0.7);
        ctx.fillStyle = `rgb(${shade}, ${warm}, ${cool})`;
        ctx.fillRect(x + rowOffset + 1, y + 1, brickW - 2, brickH - 2);
      }
    }
    // Ochre dust drift along both edges
    const leftDust = ctx.createLinearGradient(0, 0, 110, 0);
    leftDust.addColorStop(0, 'rgba(196, 152, 98, 0.72)');
    leftDust.addColorStop(1, 'rgba(196, 152, 98, 0)');
    ctx.fillStyle = leftDust;
    ctx.fillRect(0, 0, 110, 512);

    const rightDust = ctx.createLinearGradient(512, 0, 402, 0);
    rightDust.addColorStop(0, 'rgba(196, 152, 98, 0.72)');
    rightDust.addColorStop(1, 'rgba(196, 152, 98, 0)');
    ctx.fillStyle = rightDust;
    ctx.fillRect(402, 0, 110, 512);
  } else {
    // Weathered dark-charcoal Indian tar asphalt base (concrete-grey for bridge)
    const isBridge = variant === 'bridge';
    ctx.fillStyle = isBridge ? '#5c5954' : '#4a4845';
    ctx.fillRect(0, 0, 512, 512);

    // Soft broad sun-baked mineral variation patches (prevents flat tiling)
    for (let i = 0; i < 16; i += 1) {
      const mx = rng() * 512;
      const my = rng() * 512;
      const mr = 55 + rng() * 95;
      const light = rng() > 0.48;
      const mg = ctx.createRadialGradient(mx, my, 4, mx, my, mr);
      mg.addColorStop(0, light ? 'rgba(130, 122, 110, 0.16)' : 'rgba(34, 32, 30, 0.22)');
      mg.addColorStop(1, 'rgba(74, 72, 69, 0)');
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(mx, my, mr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Tactile stone aggregate grit speckle (dark basalt + warm quartz/sand flecks)
    const gritBase = isBridge ? 92 : 76;
    for (let i = 0; i < 14000; i += 1) {
      const x = rng() * 512;
      const y = rng() * 512;
      const delta = (rng() - 0.48) * 86;
      const v = Math.max(26, Math.min(185, Math.floor(gritBase + delta)));
      const sz = rng() > 0.8 ? 2.1 : 1.25;
      const alpha = 0.20 + rng() * 0.26;
      ctx.fillStyle = `rgba(${v + 5}, ${v + 2}, ${v - 2}, ${alpha.toFixed(2)})`;
      ctx.fillRect(x, y, sz, sz);
    }

    // Slightly coarser foreground stone micro-chips so close sunlit road feels gritty, not airbrushed
    for (let i = 0; i < 950; i += 1) {
      const x = rng() * 512;
      const y = rng() * 512;
      const isDark = rng() < 0.56;
      const sz = 2.0 + rng() * 1.4;
      if (isDark) {
        const dv = Math.floor(54 + rng() * 28);
        ctx.fillStyle = `rgba(${dv + 4}, ${dv + 1}, ${dv - 3}, ${(0.14 + rng() * 0.12).toFixed(2)})`;
      } else {
        const lv = Math.floor(156 + rng() * 42);
        ctx.fillStyle = `rgba(${lv + 8}, ${lv + 2}, ${lv - 10}, ${(0.13 + rng() * 0.11).toFixed(2)})`;
      }
      ctx.fillRect(x, y, sz, sz * (0.7 + rng() * 0.5));
    }

    // Subtle radial grit clusters so close-up road reads organically weathered
    for (let i = 0; i < 28; i += 1) {
      const cx = rng() * 512;
      const cy = rng() * 512;
      const cr = 18 + rng() * 38;
      const rg = ctx.createRadialGradient(cx, cy, 2, cx, cy, cr);
      rg.addColorStop(0, rng() > 0.45 ? 'rgba(196, 176, 146, 0.15)' : 'rgba(84, 74, 64, 0.14)');
      rg.addColorStop(1, 'rgba(116, 107, 96, 0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(cx, cy, cr, 0, Math.PI * 2);
      ctx.fill();
    }

    // Faint feathered tire-track darkening bands (natural worn traffic lanes)
    const tireCenters = [132, 224, 322, 400];
    for (const tc of tireCenters) {
      const half = 28 + rng() * 10;
      const tg = ctx.createLinearGradient(tc - half, 0, tc + half, 0);
      tg.addColorStop(0, 'rgba(66, 60, 54, 0)');
      tg.addColorStop(0.32, isBridge ? 'rgba(86, 80, 74, 0.08)' : 'rgba(60, 54, 48, 0.10)');
      tg.addColorStop(0.5, isBridge ? 'rgba(82, 76, 70, 0.14)' : 'rgba(56, 50, 44, 0.17)');
      tg.addColorStop(0.68, isBridge ? 'rgba(86, 80, 74, 0.08)' : 'rgba(60, 54, 48, 0.10)');
      tg.addColorStop(1, 'rgba(66, 60, 54, 0)');
      ctx.fillStyle = tg;
      ctx.fillRect(tc - half, 0, half * 2, 512);

      // Faint longitudinal rubber/dust polish streaks inside each tire lane
      for (let s = 0; s < 5; s += 1) {
        const sx = tc + (rng() - 0.5) * half * 1.1;
        const sy = rng() * 512;
        const sh = 65 + rng() * 110;
        const sg = ctx.createLinearGradient(sx, sy, sx, sy + sh);
        sg.addColorStop(0, 'rgba(58, 52, 46, 0)');
        sg.addColorStop(0.5, 'rgba(58, 52, 46, 0.08)');
        sg.addColorStop(1, 'rgba(58, 52, 46, 0)');
        ctx.fillStyle = sg;
        ctx.fillRect(sx - 2, sy, 4, sh);
      }
    }

    // Subtle gutter oil/dust darkening near yellow edge lines (x=26..34 and x=478..486)
    const drawGutterGrime = (edgeX, dir) => {
      const gg = ctx.createLinearGradient(edgeX, 0, edgeX + dir * 56, 0);
      gg.addColorStop(0, isBridge ? 'rgba(72, 65, 58, 0.22)' : 'rgba(58, 50, 42, 0.26)');
      gg.addColorStop(0.45, isBridge ? 'rgba(78, 70, 62, 0.10)' : 'rgba(66, 57, 48, 0.12)');
      gg.addColorStop(1, 'rgba(66, 57, 48, 0)');
      ctx.fillStyle = gg;
      const startX = dir > 0 ? edgeX : edgeX - 56;
      ctx.fillRect(startX, 0, 56, 512);

      // Subtle mottled gutter oil/soot smudges
      for (let i = 0; i < 16; i += 1) {
        const gx = edgeX + dir * (6 + rng() * 32);
        const gy = rng() * 512;
        const gr = 8 + rng() * 16;
        const og = ctx.createRadialGradient(gx, gy, 1, gx, gy, gr);
        og.addColorStop(0, 'rgba(48, 42, 36, 0.14)');
        og.addColorStop(1, 'rgba(48, 42, 36, 0)');
        ctx.fillStyle = og;
        ctx.beginPath();
        ctx.arc(gx, gy, gr, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    drawGutterGrime(30, 1);
    drawGutterGrime(482, -1);

    // Organic curved & feathered tar repair patches (replaces sharp dark fillRects)
    const patchCount = isBridge ? 3 : 6;
    for (let i = 0; i < patchCount; i += 1) {
      const px = 78 + rng() * 356;
      const py = 36 + rng() * 440;
      const rx = 20 + rng() * 36;
      const ry = 14 + rng() * 28;
      const verts = 7 + Math.floor(rng() * 4);
      const pts = [];
      for (let v = 0; v < verts; v += 1) {
        const ang = (Math.PI * 2 * v) / verts;
        const wob = 0.72 + rng() * 0.48;
        pts.push({
          x: px + Math.cos(ang) * rx * wob,
          y: py + Math.sin(ang) * ry * wob,
        });
      }

      const traceOrganicPoly = () => {
        ctx.beginPath();
        const firstMidX = (pts[pts.length - 1].x + pts[0].x) * 0.5;
        const firstMidY = (pts[pts.length - 1].y + pts[0].y) * 0.5;
        ctx.moveTo(firstMidX, firstMidY);
        for (let v = 0; v < pts.length; v += 1) {
          const cur = pts[v];
          const nxt = pts[(v + 1) % pts.length];
          const mx = (cur.x + nxt.x) * 0.5;
          const my = (cur.y + nxt.y) * 0.5;
          ctx.quadraticCurveTo(cur.x, cur.y, mx, my);
        }
        ctx.closePath();
      };

      const maxR = Math.max(rx, ry) * 1.18;
      const pg = ctx.createRadialGradient(px, py, maxR * 0.15, px, py, maxR);
      const alpha = 0.14 + rng() * 0.11;
      pg.addColorStop(0, `rgba(76, 68, 60, ${alpha.toFixed(3)})`);
      pg.addColorStop(0.68, `rgba(84, 75, 66, ${(alpha * 0.65).toFixed(3)})`);
      pg.addColorStop(1, 'rgba(98, 88, 78, 0)');

      ctx.save();
      traceOrganicPoly();
      ctx.fillStyle = pg;
      ctx.fill();
      // Subtle feathered halo edge
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(102, 92, 80, 0.08)';
      ctx.stroke();
      ctx.restore();
    }

    // Fragmented, feathered, dusty hairline fissures (no continuous black marker doodles)
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const fissureCount = isBridge ? 5 : 10;
    for (let c = 0; c < fissureCount; c += 1) {
      let cx = 56 + rng() * 400;
      let cy = rng() * 512;
      // Mostly gentle longitudinal stress fissures with slight organic drift
      const baseAngle = rng() < 0.72 ? Math.PI * 0.5 + (rng() - 0.5) * 0.55 : (rng() - 0.5) * 0.6;
      const segs = 3 + Math.floor(rng() * 3);
      for (let s = 0; s < segs; s += 1) {
        const segLen = 10 + rng() * 20;
        const ang = baseAngle + (rng() - 0.5) * 0.7;
        const nx = cx + Math.cos(ang) * segLen;
        const ny = cy + Math.sin(ang) * segLen;
        const mx = (cx + nx) * 0.5 + (rng() - 0.5) * 3.5;
        const my = (cy + ny) * 0.5 + (rng() - 0.5) * 3.5;

        // Break cracks randomly with dust-filled gaps so lines never read continuous
        if (rng() > 0.28) {
          // 1. Pale dusty worn lip halo
          ctx.strokeStyle = `rgba(150, 136, 118, ${(0.07 + rng() * 0.05).toFixed(2)})`;
          ctx.lineWidth = 3.2 + rng() * 1.4;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.quadraticCurveTo(mx, my, nx, ny);
          ctx.stroke();

          // 2. Soft feathered dark-brown seam
          ctx.strokeStyle = `rgba(62, 55, 48, ${(0.10 + rng() * 0.07).toFixed(2)})`;
          ctx.lineWidth = 1.3 + rng() * 0.6;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.quadraticCurveTo(mx, my, nx, ny);
          ctx.stroke();

          // 3. Occasional subtle inner hairline fracture
          if (rng() > 0.42) {
            ctx.strokeStyle = `rgba(48, 42, 37, ${(0.11 + rng() * 0.05).toFixed(2)})`;
            ctx.lineWidth = 0.7;
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.quadraticCurveTo(mx, my, nx, ny);
            ctx.stroke();
          }

          // Occasional short feathered micro-branch
          if (rng() > 0.78) {
            const bAng = ang + (rng() > 0.5 ? 1 : -1) * (0.55 + rng() * 0.45);
            const bLen = 6 + rng() * 10;
            ctx.strokeStyle = 'rgba(64, 56, 49, 0.10)';
            ctx.lineWidth = 0.9;
            ctx.beginPath();
            ctx.moveTo(mx, my);
            ctx.lineTo(mx + Math.cos(bAng) * bLen, my + Math.sin(bAng) * bLen);
            ctx.stroke();
          }
        }

        // Advance with a natural small gap
        const gap = rng() < 0.35 ? 6 + rng() * 12 : 0;
        cx = nx + Math.cos(baseAngle) * gap;
        cy = ny + Math.sin(baseAngle) * gap;
      }
    }

    if (isBridge) {
      // Expansion joints across concrete bridge span
      for (let y = 0; y < 512; y += 128) {
        ctx.fillStyle = 'rgba(52, 48, 44, 0.5)';
        ctx.fillRect(0, y, 512, 5);
        ctx.fillStyle = 'rgba(218, 210, 198, 0.34)';
        ctx.fillRect(0, y + 5, 512, 3);
      }
    }

    // Dual warm sandy Kanpur dust drifts along both road edges
    const lGradBase = ctx.createLinearGradient(0, 0, 102, 0);
    lGradBase.addColorStop(0, 'rgba(218, 182, 134, 0.68)');
    lGradBase.addColorStop(0.45, 'rgba(208, 170, 122, 0.34)');
    lGradBase.addColorStop(1, 'rgba(208, 170, 122, 0)');
    ctx.fillStyle = lGradBase;
    ctx.fillRect(0, 0, 102, 512);

    const rGradBase = ctx.createLinearGradient(512, 0, 410, 0);
    rGradBase.addColorStop(0, 'rgba(218, 182, 134, 0.68)');
    rGradBase.addColorStop(0.45, 'rgba(208, 170, 122, 0.34)');
    rGradBase.addColorStop(1, 'rgba(208, 170, 122, 0)');
    ctx.fillStyle = rGradBase;
    ctx.fillRect(410, 0, 102, 512);

    // Secondary organic billowing sandy drift lobes inward from curbs
    const drawDustDrift = (side) => {
      const startX = side === 'left' ? 0 : 512;
      const dir = side === 'left' ? 1 : -1;
      const grad = ctx.createLinearGradient(startX, 0, startX + dir * 72, 0);
      grad.addColorStop(0, 'rgba(228, 194, 146, 0.48)');
      grad.addColorStop(0.6, 'rgba(214, 176, 128, 0.18)');
      grad.addColorStop(1, 'rgba(214, 176, 128, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(startX, 0);
      const steps = 10;
      for (let i = 0; i <= steps; i += 1) {
        const y = (512 * i) / steps;
        const reach = 34 + Math.sin(i * 1.3 + (side === 'left' ? 0 : 2.1)) * 18 + rng() * 14;
        ctx.lineTo(startX + dir * reach, y);
      }
      ctx.lineTo(startX, 512);
      ctx.closePath();
      ctx.fill();

      // Fine warm sand grain along shoulders
      for (let i = 0; i < 420; i += 1) {
        const dist = rng() * rng() * 88;
        const sx = startX + dir * dist;
        const sy = rng() * 512;
        ctx.fillStyle = `rgba(226, 196, 152, ${(0.18 + rng() * 0.24).toFixed(2)})`;
        ctx.fillRect(sx, sy, 1.5, 1.5);
      }
    };
    drawDustDrift('left');
    drawDustDrift('right');

    // Warm sun-bleached center dashed lane marking
    ctx.fillStyle = 'rgba(248, 240, 220, 0.78)';
    for (let y = 24; y < 512; y += 128) {
      ctx.fillRect(250, y, 12, 72);
    }
    // Gentle sandy scuffing across painted dashes
    for (let y = 24; y < 512; y += 128) {
      const wg = ctx.createRadialGradient(256, y + 34, 2, 256, y + 34, 22);
      wg.addColorStop(0, 'rgba(136, 122, 102, 0.24)');
      wg.addColorStop(1, 'rgba(136, 122, 102, 0)');
      ctx.fillStyle = wg;
      ctx.fillRect(246, y + 10, 20, 48);
    }

    // Dusty yellow shoulder stripes
    ctx.fillStyle = 'rgba(240, 198, 92, 0.62)';
    ctx.fillRect(26, 0, 8, 512);
    ctx.fillRect(478, 0, 8, 512);
  }

  const tex = finalizeColorTexture(canvas, { repeatX: 1, repeatY: 4, anisotropy: 8 });
  textureCache.set(key, tex);
  return tex;
}

/**
 * Hand-painted Kanpur dukaan signboard with Devanagari Hindi title + English subtitle.
 */
export function createShopBoardTexture({
  titleHi = 'गुप्ता चाय',
  subtitleEn = 'GUPTA CHAI STALL',
  bg = '#b91c1c',
  accent = '#ffd166',
  style = 'classic',
} = {}) {
  const key = `board:${titleHi}|${subtitleEn}|${bg}|${accent}|${style}`;
  if (textureCache.has(key)) return textureCache.get(key);

  const canvas = makeCanvas(512, 192);
  if (!canvas) {
    const dummy = new THREE.DataTexture(new Uint8Array([185, 28, 28, 255]), 1, 1);
    dummy.colorSpace = THREE.SRGBColorSpace;
    dummy.needsUpdate = true;
    textureCache.set(key, dummy);
    return dummy;
  }

  const ctx = canvas.getContext('2d');
  const rng = seededNoise(titleHi.length * 131 + subtitleEn.length * 37);

  // Main painted metal/tin board background
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 192);

  // Sun-bleached top-to-bottom subtle gradient
  const grad = ctx.createLinearGradient(0, 0, 0, 192);
  grad.addColorStop(0, 'rgba(255,255,255,0.14)');
  grad.addColorStop(0.5, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(25,14,8,0.28)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 192);

  // Ornate border frame
  ctx.strokeStyle = accent;
  ctx.lineWidth = style === 'ornate' ? 8 : 6;
  ctx.strokeRect(10, 10, 492, 172);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255, 250, 235, 0.72)';
  ctx.strokeRect(20, 20, 472, 152);

  // Decorative corner accents
  const corners = [
    [20, 20],
    [492, 20],
    [20, 172],
    [492, 172],
  ];
  ctx.fillStyle = accent;
  for (const [cx, cy] of corners) {
    ctx.beginPath();
    ctx.arc(cx, cy, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle top banner motif
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fillRect(28, 28, 456, 12);

  // Hindi Devanagari main title with crisp dark drop shadow
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 62px "${FONT_FAMILY}", "Noto Sans Devanagari", sans-serif`;
  ctx.fillStyle = 'rgba(20, 8, 4, 0.55)';
  ctx.fillText(titleHi, 259, 86);
  ctx.fillStyle = accent;
  ctx.fillText(titleHi, 256, 82);

  // English subtitle strip
  ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
  ctx.fillRect(58, 124, 396, 36);
  ctx.font = `600 22px "${FONT_FAMILY}", sans-serif`;
  ctx.fillStyle = '#fff8ea';
  ctx.fillText(subtitleEn.toUpperCase(), 256, 143);

  // Weathered paint flecks & corner rust rivets
  for (let i = 0; i < 90; i += 1) {
    const x = rng() * 512;
    const y = rng() * 192;
    const r = 1 + rng() * 3;
    ctx.fillStyle =
      rng() > 0.5 ? `rgba(255, 240, 210, ${0.06 + rng() * 0.08})` : `rgba(38, 24, 16, ${0.08 + rng() * 0.1})`;
    ctx.fillRect(x, y, r, r);
  }

  // Bottom dust smear
  const dust = ctx.createLinearGradient(0, 152, 0, 192);
  dust.addColorStop(0, 'rgba(182, 142, 92, 0)');
  dust.addColorStop(1, 'rgba(182, 142, 92, 0.28)');
  ctx.fillStyle = dust;
  ctx.fillRect(0, 152, 512, 40);

  const tex = finalizeColorTexture(canvas, { repeatX: 1, repeatY: 1, anisotropy: 8 });
  textureCache.set(key, tex);
  return tex;
}

/**
 * Ornate Indian truck art side panel texture.
 */
export function createTruckArtTexture(palette = 'saffron') {
  const palettes = {
    saffron: { base: '#d97706', band: '#991b1b', trim: '#fde047', motif: '#10b981', ink: '#fff7ed' },
    teal: { base: '#0f766e', band: '#be123c', trim: '#fbbf24', motif: '#38bdf8', ink: '#fffbeb' },
    royal: { base: '#1d4ed8', band: '#c2410c', trim: '#facc15', motif: '#22c55e', ink: '#ffffff' },
  };
  const pal = typeof palette === 'string' ? palettes[palette] ?? palettes.saffron : { ...palettes.saffron, ...palette };
  const key = `truck:${pal.base}|${pal.band}|${pal.trim}|${pal.motif}`;
  if (textureCache.has(key)) return textureCache.get(key);

  const canvas = makeCanvas(512, 256);
  if (!canvas) {
    const dummy = new THREE.DataTexture(new Uint8Array([217, 119, 6, 255]), 1, 1);
    dummy.colorSpace = THREE.SRGBColorSpace;
    dummy.needsUpdate = true;
    textureCache.set(key, dummy);
    return dummy;
  }

  const ctx = canvas.getContext('2d');
  ctx.fillStyle = pal.base;
  ctx.fillRect(0, 0, 512, 256);

  // Horizontal decorative bands
  ctx.fillStyle = pal.band;
  ctx.fillRect(0, 0, 512, 34);
  ctx.fillRect(0, 206, 512, 50);

  // Outer trim lines
  ctx.strokeStyle = pal.trim;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 240);

  // Triangular bunting / scalloped border along top
  ctx.fillStyle = pal.trim;
  for (let x = 16; x < 496; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, 34);
    ctx.lineTo(x + 14, 54);
    ctx.lineTo(x + 28, 34);
    ctx.closePath();
    ctx.fill();
  }

  // Three geometric diamond medallions with lotus petals
  const centers = [102, 256, 410];
  for (const cx of centers) {
    ctx.save();
    ctx.translate(cx, 124);

    // Diamond frame
    ctx.fillStyle = pal.band;
    ctx.beginPath();
    ctx.moveTo(0, -56);
    ctx.lineTo(56, 0);
    ctx.lineTo(0, 56);
    ctx.lineTo(-56, 0);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = pal.trim;
    ctx.stroke();

    // Lotus/marigold rosette
    ctx.fillStyle = pal.motif;
    for (let i = 0; i < 8; i += 1) {
      ctx.save();
      ctx.rotate((Math.PI * 2 * i) / 8);
      ctx.beginPath();
      ctx.ellipse(0, -20, 8, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = pal.trim;
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = pal.band;
    ctx.beginPath();
    ctx.arc(0, 0, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Slogan banner across bottom
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 26px "${FONT_FAMILY}", sans-serif`;
  ctx.fillStyle = pal.trim;
  ctx.fillText('HORN  OK  PLEASE', 256, 232);

  // Small शुभ / लाभ corner accents
  ctx.font = `700 20px "${FONT_FAMILY}", sans-serif`;
  ctx.fillStyle = pal.ink;
  ctx.fillText('शुभ', 54, 18);
  ctx.fillText('लाभ', 458, 18);

  const tex = finalizeColorTexture(canvas, { repeatX: 1, repeatY: 1, anisotropy: 8 });
  textureCache.set(key, tex);
  return tex;
}

/**
 * Weathered plastered Indian building facade with windows, grills, ledges & rain stains.
 */
export function createBuildingFacadeTexture(style = 'terracotta') {
  const styles = {
    terracotta: { wall: '#c76d4a', trim: '#f2dfd0', shutter: '#2e5945', stain: 'rgba(65,38,24,0.22)' },
    ochre: { wall: '#d6a44e', trim: '#faf0d7', shutter: '#1e4d6b', stain: 'rgba(84,58,20,0.22)' },
    mint: { wall: '#6fa695', trim: '#f3f7f4', shutter: '#5c3b28', stain: 'rgba(30,54,46,0.22)' },
    rose: { wall: '#c97b84', trim: '#fceff0', shutter: '#2c4c5c', stain: 'rgba(72,30,38,0.22)' },
    skyblue: { wall: '#5e96ba', trim: '#edf6fc', shutter: '#7a4b2b', stain: 'rgba(26,50,70,0.22)' },
    cream: { wall: '#dfd0b8', trim: '#fffaf0', shutter: '#355c4b', stain: 'rgba(86,68,42,0.20)' },
  };
  const aliases = {
    mustard: 'ochre',
    sky: 'skyblue',
    brick: 'terracotta',
  };
  const resolvedStyle = typeof style === 'string' ? (aliases[style] ?? style) : style;
  const pal = typeof resolvedStyle === 'string' ? styles[resolvedStyle] ?? styles.terracotta : { ...styles.terracotta, ...resolvedStyle };
  const key = `facade:${pal.wall}|${pal.shutter}`;
  if (textureCache.has(key)) return textureCache.get(key);

  const canvas = makeCanvas(256, 512);
  if (!canvas) {
    const dummy = new THREE.DataTexture(new Uint8Array([199, 109, 74, 255]), 1, 1);
    dummy.colorSpace = THREE.SRGBColorSpace;
    dummy.needsUpdate = true;
    textureCache.set(key, dummy);
    return dummy;
  }

  const ctx = canvas.getContext('2d');
  const rng = seededNoise(pal.wall.charCodeAt(1) * 997 + pal.shutter.charCodeAt(2) * 31);

  ctx.fillStyle = pal.wall;
  ctx.fillRect(0, 0, 256, 512);

  // Subtle plaster mottling & peeling tone shifts
  for (let i = 0; i < 420; i += 1) {
    const x = rng() * 256;
    const y = rng() * 512;
    const w = 6 + rng() * 24;
    const h = 4 + rng() * 16;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,245,230,0.06)' : 'rgba(40,28,18,0.07)';
    ctx.fillRect(x, y, w, h);
  }

  // Water-stain streaks descending from cornice
  for (let i = 0; i < 24; i += 1) {
    const sx = rng() * 256;
    const len = 70 + rng() * 240;
    const g = ctx.createLinearGradient(sx, 0, sx, len);
    g.addColorStop(0, pal.stain);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(sx, 0, 3 + rng() * 9, len);
  }

  // Subtle parapet dampness & ground-splash dust gradient
  const topDamp = ctx.createLinearGradient(0, 0, 0, 48);
  topDamp.addColorStop(0, 'rgba(34, 38, 28, 0.28)');
  topDamp.addColorStop(1, 'rgba(34, 38, 28, 0)');
  ctx.fillStyle = topDamp;
  ctx.fillRect(0, 0, 256, 48);

  const botDust = ctx.createLinearGradient(0, 430, 0, 512);
  botDust.addColorStop(0, 'rgba(62, 46, 32, 0)');
  botDust.addColorStop(1, 'rgba(62, 46, 32, 0.34)');
  ctx.fillStyle = botDust;
  ctx.fillRect(0, 430, 256, 82);

  // Chipped plaster patches exposing weathered grey lime-cement beneath
  for (let i = 0; i < 10; i += 1) {
    const px = rng() * 230 + 10;
    const py = rng() * 440 + 36;
    const pw = 10 + rng() * 22;
    const ph = 7 + rng() * 16;
    ctx.fillStyle = 'rgba(130, 122, 110, 0.30)';
    ctx.beginPath();
    ctx.ellipse(px, py, pw * 0.5, ph * 0.5, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(176, 168, 152, 0.22)';
    ctx.beginPath();
    ctx.ellipse(px + 2, py + 1, pw * 0.32, ph * 0.28, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Hairline masonry cracks
  ctx.strokeStyle = 'rgba(36, 26, 18, 0.24)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 9; i += 1) {
    let cx = rng() * 256;
    let cy = 30 + rng() * 430;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 5; s += 1) {
      cx += (rng() - 0.5) * 16;
      cy += 6 + rng() * 12;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }

  // Floor ledges (3 upper stories + ground fascia)
  const floors = [24, 152, 280, 408];
  for (const fy of floors) {
    ctx.fillStyle = pal.trim;
    ctx.fillRect(0, fy, 256, 12);
    ctx.fillStyle = 'rgba(20, 14, 10, 0.28)';
    ctx.fillRect(0, fy + 12, 256, 7);
  }

  // Shuttered windows with iron grill bars, subtle sky reflection & sill drip stains
  const winRows = [62, 190, 318];
  const winCols = [34, 106, 178];
  for (const wy of winRows) {
    for (const wx of winCols) {
      // Rain drip stain directly below sill corners
      for (const dx of [-2, 42]) {
        const dg = ctx.createLinearGradient(wx + dx, wy + 64, wx + dx, wy + 92);
        dg.addColorStop(0, 'rgba(36, 26, 18, 0.28)');
        dg.addColorStop(1, 'rgba(36, 26, 18, 0)');
        ctx.fillStyle = dg;
        ctx.fillRect(wx + dx, wy + 64, 5, 28);
      }
      // Frame
      ctx.fillStyle = pal.trim;
      ctx.fillRect(wx - 4, wy - 4, 52, 68);
      // Interior recess with subtle sky-bounce gradient instead of flat black
      const wg = ctx.createLinearGradient(wx, wy, wx, wy + 60);
      wg.addColorStop(0, '#364452');
      wg.addColorStop(0.45, '#262320');
      wg.addColorStop(1, '#1a1715');
      ctx.fillStyle = wg;
      ctx.fillRect(wx, wy, 44, 60);
      // Subtle diagonal glass highlight reflection
      ctx.fillStyle = 'rgba(220, 234, 246, 0.12)';
      ctx.beginPath();
      ctx.moveTo(wx + 4, wy + 28);
      ctx.lineTo(wx + 24, wy + 2);
      ctx.lineTo(wx + 34, wy + 2);
      ctx.lineTo(wx + 4, wy + 40);
      ctx.closePath();
      ctx.fill();
      // Side shutters
      ctx.fillStyle = pal.shutter;
      ctx.fillRect(wx - 12, wy, 12, 60);
      ctx.fillRect(wx + 44, wy, 12, 60);
      // Subtle iron grill bars
      ctx.strokeStyle = 'rgba(200, 195, 185, 0.52)';
      ctx.lineWidth = 2;
      for (let gx = wx + 11; gx < wx + 44; gx += 11) {
        ctx.beginPath();
        ctx.moveTo(gx, wy);
        ctx.lineTo(gx, wy + 60);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(wx, wy + 30);
      ctx.lineTo(wx + 44, wy + 30);
      ctx.stroke();
      // Sill
      ctx.fillStyle = pal.trim;
      ctx.fillRect(wx - 8, wy + 58, 60, 8);
    }
  }

  // Ground-floor shop shutter plinth dirt
  const baseDust = ctx.createLinearGradient(0, 420, 0, 512);
  baseDust.addColorStop(0, 'rgba(90, 66, 40, 0)');
  baseDust.addColorStop(1, 'rgba(72, 48, 28, 0.45)');
  ctx.fillStyle = baseDust;
  ctx.fillRect(0, 420, 256, 92);

  const tex = finalizeColorTexture(canvas, { repeatX: 1, repeatY: 1, anisotropy: 4 });
  textureCache.set(key, tex);
  return tex;
}

/**
 * Cached linear (NoColorSpace) procedural roughnessMap + bumpMap + Sobel tangent-space normalMap triplets.
 * Supported kinds: 'asphalt', 'plaster', 'water'.
 * Used on medium/high tiers to eliminate flat plastic shading with zero extra draw calls.
 */
export function createSurfaceDetailMaps(kind = 'asphalt') {
  const normKind = kind === 'plaster' ? 'plaster' : kind === 'water' ? 'water' : kind === 'brick' ? 'brick' : 'asphalt';
  const realSet = realPBRCache.get(normKind);
  if (realSet) {
    return realSet;
  }
  const isPlaster = normKind === 'plaster';
  const isWater = normKind === 'water';
  const rKey = `detail:rough:${normKind}`;
  const bKey = `detail:bump:${normKind}`;
  const nKey = `detail:norm:${normKind}`;
  if (textureCache.has(rKey) && textureCache.has(bKey) && textureCache.has(nKey)) {
    return {
      roughnessMap: textureCache.get(rKey),
      bumpMap: textureCache.get(bKey),
      normalMap: textureCache.get(nKey),
    };
  }

  const size = 256;
  const roughData = new Uint8Array(size * size * 4);
  const bumpData = new Uint8Array(size * size * 4);
  const normData = new Uint8Array(size * size * 4);
  const heightField = new Float32Array(size * size);
  const rng = seededNoise(isPlaster ? 918273 : isWater ? 612397 : 482713);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const dampWave = isPlaster ? Math.sin(v * Math.PI * 2) * 0.5 + 0.5 : 0;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n = rng();
      let roughVal;
      let h;

      if (isWater) {
        // Multi-directional tileable sinusoidal ripple field for animated river water
        const w1 = Math.sin((u * 6 + v * 3) * Math.PI * 2);
        const w2 = Math.sin((u * 4 - v * 7) * Math.PI * 2 + 1.3) * 0.65;
        const w3 = Math.cos((u * 11 + v * 9) * Math.PI * 2 + 2.4) * 0.35;
        const w4 = Math.sin((u * 15 - v * 13) * Math.PI * 2 + 0.7) * 0.22;
        h = Math.min(1, Math.max(0, 0.5 + (w1 + w2 + w3 + w4) * 0.20));
        const r = Math.min(0.18, Math.max(0.05, 0.10 + (1 - h) * 0.05 + (n - 0.5) * 0.02));
        roughVal = Math.round(r * 255);
      } else if (isPlaster) {
        // Subtle weathered lime-plaster grain + gentle vertical rain streaks
        const streak = Math.sin(u * Math.PI * 14 + dampWave * 1.4) * 0.04;
        const patch = Math.sin(u * Math.PI * 4) * Math.cos(v * Math.PI * 4) * 0.03;
        const r = Math.min(0.97, Math.max(0.76, 0.86 + (n - 0.5) * 0.14 + streak + patch));
        h = Math.min(1, Math.max(0, 0.5 + (n - 0.5) * 0.52 + patch * 2.2));
        roughVal = Math.round(r * 255);
      } else {
        // Tire-polished tracks along x ~ 0.27 & 0.73 (smoother roughness) + coarse aggregate grit
        const leftTrack = Math.exp(-Math.pow((u - 0.27) / 0.12, 2));
        const rightTrack = Math.exp(-Math.pow((u - 0.73) / 0.12, 2));
        const polish = Math.max(leftTrack, rightTrack) * 0.18;
        const r = Math.min(0.98, Math.max(0.66, 0.90 - polish + (n - 0.5) * 0.16));
        h = Math.min(1, Math.max(0, 0.5 + (n - 0.5) * 0.85 - polish * 0.4));
        roughVal = Math.round(r * 255);
      }

      const p = y * size + x;
      heightField[p] = h;
      const bumpVal = Math.round(h * 255);

      const idx = p * 4;
      roughData[idx] = roughVal;
      roughData[idx + 1] = roughVal;
      roughData[idx + 2] = roughVal;
      roughData[idx + 3] = 255;

      bumpData[idx] = bumpVal;
      bumpData[idx + 1] = bumpVal;
      bumpData[idx + 2] = bumpVal;
      bumpData[idx + 3] = 255;
    }
  }

  // Sobel tangent-space normal map derived from tileable heightField
  const strength = isWater ? 2.6 : isPlaster ? 1.85 : 2.35;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const tl = heightField[ym * size + xm];
      const t = heightField[ym * size + x];
      const tr = heightField[ym * size + xp];
      const l = heightField[y * size + xm];
      const r = heightField[y * size + xp];
      const bl = heightField[yp * size + xm];
      const b = heightField[yp * size + x];
      const br = heightField[yp * size + xp];

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.hypot(dx, dy, dz);

      const idx = (y * size + x) * 4;
      normData[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      normData[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      normData[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      normData[idx + 3] = 255;
    }
  }

  const repeatX = isWater ? 6 : 1;
  const repeatY = isWater ? 3 : isPlaster ? 1 : 4;

  const makeLinearTex = (data) => {
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    tex.colorSpace = THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  };

  const roughnessMap = makeLinearTex(roughData);
  const bumpMap = makeLinearTex(bumpData);
  const normalMap = makeLinearTex(normData);
  textureCache.set(rKey, roughnessMap);
  textureCache.set(bKey, bumpMap);
  textureCache.set(nKey, normalMap);
  return { roughnessMap, bumpMap, normalMap };
}

export function createMaterialCache(tier = 'medium') {
  const normTier = tier === 'low' || tier === 'high' ? tier : 'medium';
  if (materialCaches.has(normTier)) {
    return materialCaches.get(normTier);
  }

  const isLow = normTier === 'low';
  const envIntensity = normTier === 'high' ? 1.15 : normTier === 'medium' ? 0.9 : 0.6;
  const asphaltDetail = isLow ? null : createSurfaceDetailMaps('asphalt');

  const mats = {
    tier: normTier,
    asphalt: new THREE.MeshStandardMaterial({
      map: asphaltDetail?.map ?? createRoadTexture('main'),
      ...(asphaltDetail
        ? {
            roughnessMap: asphaltDetail.roughnessMap,
            normalMap: asphaltDetail.normalMap,
            normalScale: new THREE.Vector2(asphaltDetail.map ? 1.15 : 0.82, asphaltDetail.map ? 1.15 : 0.82),
          }
        : {}),
      roughness: asphaltDetail ? 1.0 : 0.92,
      metalness: 0.04,
      envMapIntensity: envIntensity,
    }),
    galiRoad: new THREE.MeshStandardMaterial({
      map: createRoadTexture('gali'),
      ...(asphaltDetail
        ? {
            roughnessMap: asphaltDetail.roughnessMap,
            normalMap: asphaltDetail.normalMap,
            normalScale: new THREE.Vector2(0.68, 0.68),
          }
        : {}),
      roughness: asphaltDetail ? 1.0 : 0.95,
      metalness: 0.02,
      envMapIntensity: envIntensity,
    }),
    bridgeRoad: new THREE.MeshStandardMaterial({
      map: createRoadTexture('bridge'),
      ...(asphaltDetail
        ? {
            roughnessMap: asphaltDetail.roughnessMap,
            normalMap: asphaltDetail.normalMap,
            normalScale: new THREE.Vector2(0.66, 0.66),
          }
        : {}),
      roughness: asphaltDetail ? 1.0 : 0.88,
      metalness: 0.06,
      envMapIntensity: envIntensity,
    }),
    curbYellow: new THREE.MeshStandardMaterial({ color: 0xf0b429, roughness: 0.8, metalness: 0.05 }),
    curbBlack: new THREE.MeshStandardMaterial({ color: 0x262626, roughness: 0.86, metalness: 0.05 }),
    concrete: new THREE.MeshStandardMaterial({ color: 0xa89f91, roughness: 0.9, metalness: 0.04 }),
    dust: new THREE.MeshStandardMaterial({ color: 0xc29a6c, roughness: 0.98, metalness: 0.0 }),
    terracotta: new THREE.MeshStandardMaterial({ color: 0xb95f3c, roughness: 0.85, metalness: 0.03 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x7c5333, roughness: 0.86, metalness: 0.04 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x1f2022, roughness: 0.92, metalness: 0.04 }),
    chrome: new THREE.MeshStandardMaterial({
      color: 0xd9dde2,
      roughness: isLow ? 0.4 : 0.2,
      metalness: isLow ? 0.5 : 0.88,
      envMapIntensity: envIntensity,
    }),
    brass: new THREE.MeshStandardMaterial({
      color: 0xd4a238,
      roughness: isLow ? 0.45 : 0.28,
      metalness: 0.78,
      envMapIntensity: envIntensity,
    }),
    saffronPaint: new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.48, metalness: 0.16 }),
    emeraldPaint: new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.52, metalness: 0.14 }),
    crimsonPaint: new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.48, metalness: 0.18 }),
  };

  materialCaches.set(normTier, mats);
  return mats;
}

function disposeObjectResources(root) {
  if (!root || typeof root.traverse !== 'function') return;
  root.traverse((obj) => {
    if (obj.geometry && typeof obj.geometry.dispose === 'function') {
      obj.geometry.dispose();
    }
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m && typeof m.dispose === 'function') m.dispose();
      }
    }
  });
}

export function disposeAssetCache() {
  for (const tex of textureCache.values()) {
    try {
      tex.dispose();
    } catch {
      // Ignore already disposed
    }
  }
  textureCache.clear();

  for (const cache of materialCaches.values()) {
    for (const [k, m] of Object.entries(cache)) {
      if (k === 'tier') continue;
      try {
        m.dispose();
      } catch {
        // Ignore already disposed
      }
    }
  }
  materialCaches.clear();

  for (const scene of glbCache.values()) {
    disposeObjectResources(scene);
  }
  glbCache.clear();
  glbPending.clear();
  warnedPaths.clear();
}
