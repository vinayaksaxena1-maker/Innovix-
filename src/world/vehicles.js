/**
 * Procedural Indian road vehicles for KANPUR RUSH.
 *
 * Coordinate convention:
 *   - Local forward is along -Z, rear along +Z, right along +X, up along +Y.
 *   - Wheels are strictly grounded so the bottom of every tire rests at y = 0.
 *
 * Exported factory:
 *   createVehicle(type, def = {}, assets = null)
 *     -> { group, update(dt, ctx), getBounds(), setSirenActive?(on), dispose() }
 *
 * Supported types:
 *   'truck' | 'auto' | 'erickshaw' | 'bus' | 'shohda' | 'police'
 *
 * Exclusive module: imports only 'three' (never other src/world/* modules).
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const FONT_FAMILY = '"Noto Sans Devanagari", sans-serif';
const TWO_PI = Math.PI * 2;

const VEHICLE_TYPES = new Set(['truck', 'auto', 'erickshaw', 'bus', 'shohda', 'police']);

// ---------------------------------------------------------------------------
// Utility & resource ownership tracking
// ---------------------------------------------------------------------------

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function createTracker() {
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  let disposed = false;

  return {
    geo(g) {
      if (g) geometries.add(g);
      return g;
    },
    mat(m) {
      if (m) materials.add(m);
      return m;
    },
    tex(t) {
      if (t) textures.add(t);
      return t;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const g of geometries) {
        try {
          g.dispose();
        } catch {
          // Safe cleanup on double/partial dispose
        }
      }
      geometries.clear();

      for (const m of materials) {
        try {
          m.dispose();
        } catch {
          // Safe cleanup
        }
      }
      materials.clear();

      for (const t of textures) {
        try {
          t.dispose();
        } catch {
          // Safe cleanup
        }
      }
      textures.clear();
    },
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

function makeSolidFallbackTexture(tracker, rgba = [210, 180, 120, 255]) {
  const tex = new THREE.DataTexture(new Uint8Array(rgba), 1, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tracker.tex(tex);
}

function finishCanvasTexture(tracker, canvas, { repeatX = 1, repeatY = 1, anisotropy = 4 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = repeatX > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeatY > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  if (repeatX > 1 || repeatY > 1) {
    tex.repeat.set(repeatX, repeatY);
  }
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tracker.tex(tex);
}

function setShadow(mesh, cast = true, receive = true) {
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

function stdMat(tracker, params) {
  let finalParams = params;
  if (params && params.envMapIntensity === undefined) {
    const rough = params.roughness ?? 0.5;
    const metal = params.metalness ?? 0.0;
    const envMapIntensity = metal >= 0.6 || rough <= 0.25
      ? 1.25
      : rough <= 0.55
        ? 1.05
        : rough > 0.72
          ? 0.55
          : 0.85;
    finalParams = { ...params, envMapIntensity };
  }
  return tracker.mat(new THREE.MeshStandardMaterial(finalParams));
}

function boxMesh(tracker, w, h, d, mat, x = 0, y = 0, z = 0, cast = true, receive = true) {
  const m = new THREE.Mesh(tracker.geo(new THREE.BoxGeometry(w, h, d)), mat);
  m.position.set(x, y, z);
  return setShadow(m, cast, receive);
}

function cylMesh(
  tracker,
  rt,
  rb,
  h,
  segs,
  mat,
  x = 0,
  y = 0,
  z = 0,
  cast = true,
  receive = true,
) {
  const m = new THREE.Mesh(tracker.geo(new THREE.CylinderGeometry(rt, rb, h, segs)), mat);
  m.position.set(x, y, z);
  return setShadow(m, cast, receive);
}

function seededPick(list, seed, fallback = 0) {
  if (!list.length) return undefined;
  const idx =
    typeof seed === 'number' && Number.isFinite(seed)
      ? Math.abs(Math.floor(seed)) % list.length
      : fallback % list.length;
  return list[idx];
}

// ---------------------------------------------------------------------------
// Local procedural CanvasTextures (all tracked & owned per vehicle instance)
// ---------------------------------------------------------------------------

function createLicensePlateTexture(tracker, text = 'UP 78 AT 4210', style = 'commercial') {
  const canvas = makeCanvas(256, 72);
  if (!canvas) {
    return makeSolidFallbackTexture(
      tracker,
      style === 'commercial' ? [242, 194, 48, 255] : [244, 246, 248, 255],
    );
  }
  const ctx = canvas.getContext('2d');
  const isCommercial = style === 'commercial';
  const isPolice = style === 'police';

  ctx.fillStyle = isCommercial ? '#f2c12e' : '#f4f6f8';
  ctx.fillRect(0, 0, 256, 72);

  // Subtle metallic wear gradient
  const grad = ctx.createLinearGradient(0, 0, 0, 72);
  grad.addColorStop(0, 'rgba(255,255,255,0.22)');
  grad.addColorStop(1, 'rgba(20,16,12,0.16)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 72);

  // Outer frame
  ctx.strokeStyle = '#18181b';
  ctx.lineWidth = 4;
  ctx.strokeRect(3, 3, 250, 66);

  // IND blue bar on left
  ctx.fillStyle = '#1e3a8a';
  ctx.fillRect(6, 6, 28, 60);
  ctx.fillStyle = '#f8fafc';
  ctx.font = `700 11px ${FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('IND', 20, 44);
  ctx.fillStyle = '#60a5fa';
  ctx.beginPath();
  ctx.arc(20, 22, 6, 0, TWO_PI);
  ctx.fill();

  if (isPolice) {
    // Red / blue top police header bar
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(36, 6, 108, 12);
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(144, 6, 106, 12);
  }

  ctx.fillStyle = '#111827';
  ctx.font = `700 ${text.length > 13 ? 25 : 29}px ${FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 144, isPolice ? 43 : 38);

  return finishCanvasTexture(tracker, canvas, { anisotropy: 4 });
}

function createBannerTexture(
  tracker,
  {
    width = 512,
    height = 128,
    bg = '#7c2d12',
    fg = '#fde047',
    accent = '#16a34a',
    border = '#facc15',
    topText = '',
    mainText = 'कानपुर',
    bottomText = '',
    fontSize = 52,
    bottomFontSize = null,
    ornate = false,
  } = {},
) {
  const canvas = makeCanvas(width, height);
  if (!canvas) return makeSolidFallbackTexture(tracker, [180, 90, 20, 255]);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  if (ornate) {
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, width, Math.round(height * 0.2));
    ctx.fillRect(0, Math.round(height * 0.8), width, Math.round(height * 0.2));
    // Side decorative rosettes tucked near frame edges so center text never overlaps
    for (const rx of [28, width - 28]) {
      ctx.save();
      ctx.translate(rx, height / 2);
      ctx.fillStyle = border;
      for (let i = 0; i < 8; i += 1) {
        ctx.rotate(TWO_PI / 8);
        ctx.beginPath();
        ctx.ellipse(0, -10, 4, 8, 0, 0, TWO_PI);
        ctx.fill();
      }
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, TWO_PI);
      ctx.fill();
      ctx.restore();
    }
  }

  ctx.strokeStyle = border;
  ctx.lineWidth = Math.max(3, Math.round(height * 0.045));
  ctx.strokeRect(4, 4, width - 8, height - 8);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (topText) {
    ctx.font = `700 ${Math.round(height * 0.145)}px ${FONT_FAMILY}`;
    ctx.fillStyle = '#fffbeb';
    ctx.fillText(topText, width / 2, height * 0.115, width - 36);
  }

  ctx.font = `700 ${fontSize}px ${FONT_FAMILY}`;
  ctx.fillStyle = 'rgba(15, 10, 6, 0.55)';
  ctx.fillText(mainText, width / 2 + 2, height * (bottomText ? 0.5 : 0.52) + 2, ornate ? width - 104 : width - 36);
  ctx.fillStyle = fg;
  ctx.fillText(mainText, width / 2, height * (bottomText ? 0.5 : 0.52), ornate ? width - 104 : width - 36);

  if (bottomText) {
    const bSize = bottomFontSize ?? Math.round(height * 0.13);
    ctx.font = `600 ${bSize}px ${FONT_FAMILY}`;
    ctx.fillStyle = '#fef3c7';
    ctx.fillText(bottomText, width / 2, height * 0.89, width - 40);
  }

  return finishCanvasTexture(tracker, canvas, { anisotropy: 8 });
}

function createTarpaulinTexture(tracker) {
  const canvas = makeCanvas(512, 256);
  if (!canvas) return makeSolidFallbackTexture(tracker, [56, 58, 48, 255]);
  const ctx = canvas.getContext('2d');

  // Weathered dark olive-charcoal canvas base
  ctx.fillStyle = '#3c3e35';
  ctx.fillRect(0, 0, 512, 256);

  // Subtle top sun-faded sheen gradient
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, 'rgba(128, 124, 104, 0.34)');
  grad.addColorStop(0.5, 'rgba(42, 44, 38, 0.08)');
  grad.addColorStop(1, 'rgba(20, 20, 18, 0.48)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Woven heavy tarp ribbing
  for (let x = 0; x < 512; x += 64) {
    const rib = ctx.createLinearGradient(x, 0, x + 64, 0);
    rib.addColorStop(0, 'rgba(10,10,10,0.35)');
    rib.addColorStop(0.25, 'rgba(210,205,180,0.12)');
    rib.addColorStop(0.5, 'rgba(220,215,190,0.18)');
    rib.addColorStop(0.8, 'rgba(20,20,18,0.18)');
    rib.addColorStop(1, 'rgba(10,10,10,0.38)');
    ctx.fillStyle = rib;
    ctx.fillRect(x, 0, 64, 256);
  }

  // Fine cross-hatch canvas weave
  ctx.strokeStyle = 'rgba(24, 24, 20, 0.16)';
  ctx.lineWidth = 1;
  for (let y = 0; y < 256; y += 6) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(180, 175, 150, 0.08)';
  for (let x = 0; x < 512; x += 8) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }

  // Crease shadows & folded bottom hem
  ctx.fillStyle = 'rgba(18, 18, 15, 0.42)';
  ctx.fillRect(0, 232, 512, 24);
  ctx.strokeStyle = 'rgba(218, 198, 150, 0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 232);
  ctx.lineTo(512, 232);
  ctx.stroke();

  return finishCanvasTexture(tracker, canvas, { anisotropy: 4 });
}

function createAutoRearBandTexture(tracker, label = 'कानपुर') {
  const canvas = makeCanvas(512, 128);
  if (!canvas) return makeSolidFallbackTexture(tracker, [218, 168, 28, 255]);
  const ctx = canvas.getContext('2d');

  // Golden mustard yellow base matching canopy
  ctx.fillStyle = '#d9a419';
  ctx.fillRect(0, 0, 512, 128);

  // Subtle grime & top shadow
  const g = ctx.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, 'rgba(30,20,5,0.18)');
  g.addColorStop(0.5, 'rgba(255,240,180,0.08)');
  g.addColorStop(1, 'rgba(35,24,8,0.22)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 128);

  // Green bottom pinstripe & red upper line
  ctx.fillStyle = '#14532d';
  ctx.fillRect(0, 102, 512, 26);
  ctx.fillStyle = '#991b1b';
  ctx.fillRect(0, 8, 512, 6);

  // Side marigold rosettes (seen in reference screenshot 3)
  for (const cx of [78, 434]) {
    ctx.save();
    ctx.translate(cx, 56);
    ctx.fillStyle = '#991b1b';
    for (let i = 0; i < 8; i += 1) {
      ctx.rotate(TWO_PI / 8);
      ctx.beginPath();
      ctx.ellipse(0, -16, 6, 11, 0, 0, TWO_PI);
      ctx.fill();
    }
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, TWO_PI);
    ctx.fill();
    ctx.restore();
  }

  // Hand-painted Hindi city label
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 54px ${FONT_FAMILY}`;
  ctx.fillStyle = '#7f1d1d';
  ctx.fillText(label, 256, 58);

  return finishCanvasTexture(tracker, canvas, { anisotropy: 8 });
}

function createPoliceDecalTexture(tracker) {
  const canvas = makeCanvas(256, 128);
  if (!canvas) return makeSolidFallbackTexture(tracker, [241, 245, 249, 255]);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(0, 0, 256, 128);

  // Diagonal UP Police navy & crimson reflective chevron stripes
  ctx.fillStyle = '#1e3a8a';
  ctx.fillRect(0, 10, 256, 28);
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 38, 256, 16);
  ctx.fillStyle = '#1e3a8a';
  ctx.fillRect(0, 106, 256, 22);

  ctx.save();
  ctx.fillStyle = '#f8fafc';
  ctx.font = `700 20px ${FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('कानपुर पुलिस', 128, 24);
  ctx.restore();

  ctx.fillStyle = '#0f172a';
  ctx.font = `700 38px ${FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('UP POLICE', 128, 80);

  return finishCanvasTexture(tracker, canvas, { anisotropy: 8 });
}

function createFallbackTruckArtTexture(tracker, paletteName = 'saffron') {
  const pals = {
    saffron: { base: '#d97706', band: '#991b1b', trim: '#fde047', motif: '#10b981' },
    teal: { base: '#0f766e', band: '#be123c', trim: '#fbbf24', motif: '#38bdf8' },
    royal: { base: '#1d4ed8', band: '#c2410c', trim: '#facc15', motif: '#22c55e' },
    crimson: { base: '#b91c1c', band: '#1e3a8a', trim: '#facc15', motif: '#22c55e' },
  };
  const pal = pals[paletteName] ?? pals.saffron;
  const canvas = makeCanvas(512, 256);
  if (!canvas) return makeSolidFallbackTexture(tracker, [217, 119, 6, 255]);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = pal.base;
  ctx.fillRect(0, 0, 512, 256);
  ctx.fillStyle = pal.band;
  ctx.fillRect(0, 0, 512, 34);
  ctx.fillRect(0, 206, 512, 50);
  ctx.strokeStyle = pal.trim;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 240);
  for (const cx of [102, 256, 410]) {
    ctx.fillStyle = pal.band;
    ctx.beginPath();
    ctx.moveTo(cx, 66);
    ctx.lineTo(cx + 52, 124);
    ctx.lineTo(cx, 182);
    ctx.lineTo(cx - 52, 124);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = pal.motif;
    ctx.beginPath();
    ctx.arc(cx, 124, 22, 0, TWO_PI);
    ctx.fill();
  }
  ctx.fillStyle = pal.trim;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 26px ${FONT_FAMILY}`;
  ctx.fillText('HORN OK PLEASE', 256, 232);
  return finishCanvasTexture(tracker, canvas, { anisotropy: 8 });
}

function createGlowSpriteTexture(tracker, innerColor = 'rgba(255,40,40,1)', outerColor = 'rgba(255,0,0,0)') {
  const canvas = makeCanvas(128, 128);
  if (!canvas) return makeSolidFallbackTexture(tracker, [255, 60, 60, 200]);
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, innerColor);
  grad.addColorStop(0.32, innerColor.replace(',1)', ',0.68)'));
  grad.addColorStop(0.68, innerColor.replace(',1)', ',0.18)'));
  grad.addColorStop(1, outerColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  return finishCanvasTexture(tracker, canvas, { anisotropy: 1 });
}

function createHazardStripeTexture(tracker, a = '#facc15', b = '#18181b') {
  const canvas = makeCanvas(256, 64);
  if (!canvas) return makeSolidFallbackTexture(tracker, [250, 204, 21, 255]);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = a;
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = b;
  for (let x = -64; x < 320; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 64);
    ctx.lineTo(x + 24, 64);
    ctx.lineTo(x + 56, 0);
    ctx.lineTo(x + 32, 0);
    ctx.closePath();
    ctx.fill();
  }
  return finishCanvasTexture(tracker, canvas, { anisotropy: 4 });
}

// ---------------------------------------------------------------------------
// Per-vehicle Decal / Signage Texture Atlas (collapses plates, banners, decals)
// ---------------------------------------------------------------------------

function drawPlateToCtx(ctx, x, y, w, h, text = 'UP 78 AT 4210', style = 'commercial') {
  ctx.save();
  ctx.translate(x, y);
  const isCommercial = style === 'commercial';
  const isPolice = style === 'police';
  ctx.fillStyle = isCommercial ? '#f2c12e' : '#f4f6f8';
  ctx.fillRect(0, 0, w, h);

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(255,255,255,0.22)');
  grad.addColorStop(1, 'rgba(20,16,12,0.16)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#18181b';
  ctx.lineWidth = Math.max(2, h * 0.055);
  ctx.strokeRect(2, 2, w - 4, h - 4);

  const indW = Math.round(w * 0.11);
  ctx.fillStyle = '#1e3a8a';
  ctx.fillRect(3, 3, indW, h - 6);
  ctx.fillStyle = '#f8fafc';
  ctx.font = `700 ${Math.max(8, Math.round(h * 0.155))}px ${FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('IND', 3 + indW / 2, h * 0.62);
  ctx.fillStyle = '#60a5fa';
  ctx.beginPath();
  ctx.arc(3 + indW / 2, h * 0.3, Math.max(3, h * 0.085), 0, TWO_PI);
  ctx.fill();

  if (isPolice) {
    const half = (w - indW - 8) / 2;
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(indW + 4, 4, half, h * 0.17);
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(indW + 4 + half, 4, half, h * 0.17);
  }

  ctx.fillStyle = '#111827';
  const fs = Math.round(h * (text.length > 13 ? 0.34 : 0.4));
  ctx.font = `700 ${fs}px ${FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, indW + 4 + (w - indW - 8) / 2, h * (isPolice ? 0.6 : 0.53), w - indW - 14);
  ctx.restore();
}

function drawBannerToCtx(ctx, x, y, w, h, opts = {}) {
  const {
    bg = '#7c2d12',
    fg = '#fde047',
    accent = '#16a34a',
    border = '#facc15',
    topText = '',
    mainText = 'कानपुर',
    bottomText = '',
    fontSize = 40,
    bottomFontSize = null,
    ornate = false,
  } = opts;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  if (ornate) {
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, w, Math.round(h * 0.2));
    ctx.fillRect(0, Math.round(h * 0.8), w, Math.round(h * 0.2));
    for (const rx of [Math.round(w * 0.055), Math.round(w * 0.945)]) {
      ctx.save();
      ctx.translate(rx, h / 2);
      ctx.fillStyle = border;
      const petR = Math.max(3, Math.round(h * 0.04));
      for (let i = 0; i < 8; i += 1) {
        ctx.rotate(TWO_PI / 8);
        ctx.beginPath();
        ctx.ellipse(0, -petR * 1.4, petR * 0.55, petR, 0, 0, TWO_PI);
        ctx.fill();
      }
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(2, petR * 0.65), 0, TWO_PI);
      ctx.fill();
      ctx.restore();
    }
  }

  ctx.strokeStyle = border;
  ctx.lineWidth = Math.max(2, Math.round(h * 0.045));
  ctx.strokeRect(3, 3, w - 6, h - 6);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (topText) {
    ctx.font = `700 ${Math.round(h * 0.145)}px ${FONT_FAMILY}`;
    ctx.fillStyle = '#fffbeb';
    ctx.fillText(topText, w / 2, h * 0.115, w - 24);
  }

  const maxTextW = ornate ? w - Math.max(40, Math.round(w * 0.2)) : w - 24;
  ctx.font = `700 ${fontSize}px ${FONT_FAMILY}`;
  ctx.fillStyle = 'rgba(15, 10, 6, 0.55)';
  ctx.fillText(mainText, w / 2 + 1.5, h * (bottomText ? 0.5 : 0.52) + 1.5, maxTextW);
  ctx.fillStyle = fg;
  ctx.fillText(mainText, w / 2, h * (bottomText ? 0.5 : 0.52), maxTextW);

  if (bottomText) {
    const bSize = bottomFontSize ?? Math.round(h * 0.13);
    ctx.font = `600 ${bSize}px ${FONT_FAMILY}`;
    ctx.fillStyle = '#fef3c7';
    ctx.fillText(bottomText, w / 2, h * 0.89, w - 28);
  }
  ctx.restore();
}

function drawPoliceDecalToCtx(ctx, x, y, w, h) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#e7ebf0';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#1e3a8a';
  ctx.fillRect(0, Math.round(h * 0.08), w, Math.round(h * 0.22));
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, Math.round(h * 0.3), w, Math.round(h * 0.12));
  ctx.fillStyle = '#1e3a8a';
  ctx.fillRect(0, Math.round(h * 0.82), w, Math.round(h * 0.18));

  ctx.fillStyle = '#f8fafc';
  ctx.font = `700 ${Math.round(h * 0.155)}px ${FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('कानपुर पुलिस', w / 2, h * 0.19, w - 16);

  ctx.fillStyle = '#0f172a';
  ctx.font = `700 ${Math.round(h * 0.29)}px ${FONT_FAMILY}`;
  ctx.fillText('UP POLICE', w / 2, h * 0.62, w - 16);
  ctx.restore();
}

function drawPoliceBackPatchToCtx(ctx, x, y, w, h) {
  ctx.save();
  ctx.translate(x, y);
  // Crisp dark navy stitched uniform patch
  ctx.fillStyle = '#0e1f3d';
  ctx.fillRect(0, 0, w, h);
  // Subtle woven fabric sheen
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(255,255,255,0.06)');
  g.addColorStop(1, 'rgba(0,0,0,0.22)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Subtle top crimson & blue UP Police shoulder strip
  ctx.fillStyle = '#b91c1c';
  ctx.fillRect(0, 0, w * 0.5, Math.max(4, h * 0.11));
  ctx.fillStyle = '#1d4ed8';
  ctx.fillRect(w * 0.5, 0, w * 0.5, Math.max(4, h * 0.11));

  // Double stitched perimeter thread
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.55)';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  ctx.strokeRect(5, Math.max(6, h * 0.14), w - 10, h - Math.max(10, h * 0.2));
  ctx.setLineDash([]);

  // Crisp high-contrast stenciled POLICE lettering
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${Math.round(h * 0.44)}px ${FONT_FAMILY}`;
  ctx.fillStyle = '#f1f5f9';
  ctx.fillText('POLICE', w / 2, h * 0.48, w - 22);

  // Subtle silver-gold lower bar + UP badge line
  ctx.font = `700 ${Math.round(h * 0.165)}px ${FONT_FAMILY}`;
  ctx.fillStyle = '#d4b46a';
  ctx.fillText('U.P. • KANPUR', w / 2, h * 0.8, w - 26);
  ctx.restore();
}

function drawPannierReflectorToCtx(ctx, x, y, w, h) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#14171c';
  ctx.fillRect(0, 0, w, h);
  // Alternating reflective crimson red & amber safety chevron segments
  const stripeW = Math.max(10, Math.round(w / 6));
  for (let i = -1; i < 8; i += 1) {
    ctx.fillStyle = i % 2 === 0 ? '#dc2626' : '#f59e0b';
    ctx.beginPath();
    ctx.moveTo(i * stripeW + 6, h - 4);
    ctx.lineTo((i + 1) * stripeW + 6, h - 4);
    ctx.lineTo((i + 1) * stripeW - 6, 4);
    ctx.lineTo(i * stripeW - 6, 4);
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, w - 4, h - 4);
  ctx.restore();
}

function drawAutoRearBandToCtx(ctx, x, y, w, h, label = 'कानपुर') {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#d9a419';
  ctx.fillRect(0, 0, w, h);
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(30,20,5,0.2)');
  g.addColorStop(0.5, 'rgba(255,240,180,0.08)');
  g.addColorStop(1, 'rgba(35,24,8,0.26)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#14532d';
  ctx.fillRect(0, Math.round(h * 0.8), w, Math.round(h * 0.2));
  ctx.fillStyle = '#991b1b';
  ctx.fillRect(0, Math.round(h * 0.06), w, Math.round(h * 0.05));

  for (const cx of [w * 0.15, w * 0.85]) {
    ctx.save();
    ctx.translate(cx, h * 0.44);
    ctx.fillStyle = '#991b1b';
    for (let i = 0; i < 8; i += 1) {
      ctx.rotate(TWO_PI / 8);
      ctx.beginPath();
      ctx.ellipse(0, -h * 0.125, h * 0.047, h * 0.086, 0, 0, TWO_PI);
      ctx.fill();
    }
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(0, 0, h * 0.062, 0, TWO_PI);
    ctx.fill();
    ctx.restore();
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(h * 0.42)}px ${FONT_FAMILY}`;
  ctx.fillStyle = '#7f1d1d';
  ctx.fillText(label, w / 2, h * 0.45, w * 0.56);
  ctx.restore();
}

function drawHazardStripeToCtx(ctx, x, y, w, h, a = '#facc15', b = '#18181b') {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = a;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = b;
  const step = Math.max(16, Math.round(w / 10));
  for (let sx = -step; sx < w + step * 2; sx += step) {
    ctx.beginPath();
    ctx.moveTo(sx, h);
    ctx.lineTo(sx + step * 0.5, h);
    ctx.lineTo(sx + step * 1.1, 0);
    ctx.lineTo(sx + step * 0.6, 0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Packs multiple 2D signage/decal regions into one single CanvasTexture + MeshStandardMaterial
 * so plates, banners, side decals, and reflective strips collapse into 1 draw call per vehicle.
 */
function createDecalAtlas(tracker, width, height, regions, { roughness = 0.45, metalness = 0.12 } = {}) {
  const canvas = makeCanvas(width, height);
  const uvRects = new Map();
  const pad = 2;
  for (const r of regions) {
    const u0 = (r.x + pad) / width;
    const u1 = (r.x + r.w - pad) / width;
    const v1 = 1 - (r.y + pad) / height;
    const v0 = 1 - (r.y + r.h - pad) / height;
    uvRects.set(r.key, { u0, u1, v0, v1 });
  }

  let tex;
  if (canvas) {
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#18181b';
    ctx.fillRect(0, 0, width, height);
    for (const r of regions) {
      r.draw(ctx, r.x, r.y, r.w, r.h);
    }
    tex = finishCanvasTexture(tracker, canvas, { anisotropy: 4 });
  } else {
    tex = makeSolidFallbackTexture(tracker, [215, 200, 170, 255]);
  }

  const mat = stdMat(tracker, { map: tex, roughness, metalness });

  function mapUV(geo, key) {
    const rect = uvRects.get(key);
    if (!rect || !geo.attributes.uv) return geo;
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i += 1) {
      const u = clamp(uv.getX(i), 0, 1);
      const v = clamp(uv.getY(i), 0, 1);
      uv.setXY(i, lerp(rect.u0, rect.u1, u), lerp(rect.v0, rect.v1, v));
    }
    uv.needsUpdate = true;
    return geo;
  }

  return { mat, mapUV };
}

// ---------------------------------------------------------------------------
// Module-scope cached procedural textures & materials (never disposed per-unit)
// ---------------------------------------------------------------------------

let _cachedContactShadowTex = null;
let _cachedContactShadowMat = null;
let _cachedAutoCanopyTex = null;
let _cachedPBRBandTex = null;
let _cachedLampEmissiveTex = null;

function getContactShadowMaterial() {
  if (_cachedContactShadowMat) return _cachedContactShadowMat;
  const canvas = makeCanvas(256, 256);
  if (canvas) {
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, 256, 256);
    const grad = ctx.createRadialGradient(128, 128, 18, 128, 128, 124);
    grad.addColorStop(0.0, 'rgba(8, 6, 4, 0.92)');
    grad.addColorStop(0.45, 'rgba(10, 8, 6, 0.68)');
    grad.addColorStop(0.75, 'rgba(12, 10, 8, 0.24)');
    grad.addColorStop(1.0, 'rgba(12, 10, 8, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    _cachedContactShadowTex = tex;
  } else {
    const tex = new THREE.DataTexture(new Uint8Array([10, 8, 6, 180]), 1, 1);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    _cachedContactShadowTex = tex;
  }

  _cachedContactShadowMat = new THREE.MeshBasicMaterial({
    map: _cachedContactShadowTex,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  return _cachedContactShadowMat;
}

function addContactShadow(tracker, parent, width, length, zOffset = 0) {
  const geo = tracker.geo(new THREE.PlaneGeometry(width * 1.24, length * 1.16));
  geo.rotateX(-Math.PI / 2);
  const quad = new THREE.Mesh(geo, getContactShadowMaterial());
  quad.name = 'contact_shadow';
  quad.position.set(0, 0.015, zOffset);
  quad.castShadow = false;
  quad.receiveShadow = false;
  quad.renderOrder = 1;
  parent.add(quad);
  return quad;
}

function getPBRBandTexture() {
  if (_cachedPBRBandTex) return _cachedPBRBandTex;
  // 1x4 RGBA DataTexture: G = roughness, B = metalness (NearestFilter, flipY=false)
  // Row 0 (v=0.125): matte / rubber / fabric / wood (r=0.86, m=0.04)
  // Row 1 (v=0.375): paint / body (r=0.44, m=0.18)
  // Row 2 (v=0.625): gloss / glass (r=0.14, m=0.58)
  // Row 3 (v=0.875): metal / chrome / brass (r=0.24, m=0.82)
  const data = new Uint8Array([
    0, Math.round(0.86 * 255), Math.round(0.04 * 255), 255,
    0, Math.round(0.44 * 255), Math.round(0.18 * 255), 255,
    0, Math.round(0.14 * 255), Math.round(0.58 * 255), 255,
    0, Math.round(0.24 * 255), Math.round(0.82 * 255), 255,
  ]);
  const tex = new THREE.DataTexture(data, 1, 4, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  _cachedPBRBandTex = tex;
  return _cachedPBRBandTex;
}

function getLampEmissiveAtlas() {
  if (_cachedLampEmissiveTex) return _cachedLampEmissiveTex;
  // 1x4 RGBA sRGB emissive lookup used to merge static headlights + amber markers + cool LEDs
  // Row 0 (v=0.125): warm incandescent headlight
  // Row 1 (v=0.375): amber marker / signal lamp
  // Row 2 (v=0.625): cool LED headlight (shohda / police)
  // Row 3 (v=0.875): crisp cream halogen (police)
  const data = new Uint8Array([
    255, 232, 168, 255,
    180, 108, 12, 255,
    186, 230, 253, 255,
    255, 243, 200, 255,
  ]);
  const tex = new THREE.DataTexture(data, 1, 4, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  _cachedLampEmissiveTex = tex;
  return _cachedLampEmissiveTex;
}

function getLampEmissiveMaterial(tracker) {
  if (!tracker._lampEmissiveMat) {
    tracker._lampEmissiveMat = stdMat(tracker, {
      color: 0x201d18,
      emissive: 0xffffff,
      emissiveMap: getLampEmissiveAtlas(),
      emissiveIntensity: 1.55,
      roughness: 0.2,
      metalness: 0.08,
    });
  }
  return tracker._lampEmissiveMat;
}

function makeLampMesh(tracker, geo, lampRow = 0, x = 0, y = 0, z = 0) {
  // Set all UVs to the chosen emissive palette row: 0=warm, 1=amber, 2=cool, 3=halogen
  const v = (lampRow + 0.5) / 4;
  if (geo.attributes.uv) {
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i += 1) {
      uv.setXY(i, 0.5, v);
    }
    uv.needsUpdate = true;
  } else if (geo.attributes.position) {
    const count = geo.attributes.position.count;
    const arr = new Float32Array(count * 2);
    for (let i = 0; i < count; i += 1) {
      arr[i * 2] = 0.5;
      arr[i * 2 + 1] = v;
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(arr, 2));
  }
  const m = new THREE.Mesh(geo, getLampEmissiveMaterial(tracker));
  m.position.set(x, y, z);
  return setShadow(m, false, false);
}

function getAutoCanopyTexture() {
  if (_cachedAutoCanopyTex) return _cachedAutoCanopyTex;
  const canvas = makeCanvas(512, 512);
  if (!canvas) {
    const tex = new THREE.DataTexture(new Uint8Array([210, 156, 28, 255]), 1, 1);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    _cachedAutoCanopyTex = tex;
    return _cachedAutoCanopyTex;
  }
  const ctx = canvas.getContext('2d');

  // Vertical gradient: warm sunlit mustard crown (top y=0) -> weathered ochre-brown lower hem (y=512)
  const baseGrad = ctx.createLinearGradient(0, 0, 0, 512);
  baseGrad.addColorStop(0.0, '#e2ad2a');
  baseGrad.addColorStop(0.24, '#d69c1c');
  baseGrad.addColorStop(0.56, '#c28816');
  baseGrad.addColorStop(0.76, '#ab7820');
  baseGrad.addColorStop(0.9, '#8a642c');
  baseGrad.addColorStop(1.0, '#5e4522');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, 512, 512);

  // Soft draped vinyl hollows between bow ribs (subtle organic tension highlights)
  const ribPositions = [84, 198, 314, 428];
  const bands = [0, ...ribPositions, 512];
  for (let i = 0; i < bands.length - 1; i += 1) {
    const x0 = bands[i];
    const x1 = bands[i + 1];
    const fold = ctx.createLinearGradient(x0, 0, x1, 0);
    fold.addColorStop(0.0, 'rgba(54, 34, 8, 0.16)');
    fold.addColorStop(0.2, 'rgba(255, 236, 168, 0.11)');
    fold.addColorStop(0.46, 'rgba(64, 42, 10, 0.06)');
    fold.addColorStop(0.58, 'rgba(255, 240, 186, 0.14)');
    fold.addColorStop(0.84, 'rgba(48, 30, 8, 0.09)');
    fold.addColorStop(1.0, 'rgba(54, 34, 8, 0.18)');
    ctx.fillStyle = fold;
    ctx.fillRect(x0, 0, x1 - x0, 512);
  }

  // Curved woven canvas grain following the arched bow camber between ribs
  ctx.lineWidth = 1;
  for (let y = 8; y < 504; y += 7) {
    ctx.strokeStyle = y % 14 === 0 ? 'rgba(52, 34, 10, 0.13)' : 'rgba(255, 238, 180, 0.08)';
    ctx.beginPath();
    for (let i = 0; i < bands.length - 1; i += 1) {
      const x0 = bands[i];
      const x1 = bands[i + 1];
      const mx = (x0 + x1) * 0.5;
      const dip = 4.5 + Math.sin(y * 0.018) * 1.5;
      ctx.moveTo(x0, y);
      ctx.quadraticCurveTo(mx, y + dip, x1, y);
    }
    ctx.stroke();
  }
  // Gentle curved warp threads sweeping diagonally across taut canopy weave
  for (let x = 6; x < 512; x += 12) {
    ctx.strokeStyle = x % 24 === 0 ? 'rgba(42, 28, 8, 0.09)' : 'rgba(255, 242, 194, 0.05)';
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + 6, 170, x - 6, 340, x + 2, 512);
    ctx.stroke();
  }

  // Fine vinyl weave / pebble grain speckles (deterministic pseudo-noise)
  let s = 1337;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  for (let i = 0; i < 4200; i += 1) {
    const px = Math.floor(rnd() * 512);
    const py = Math.floor(rnd() * 512);
    const light = rnd() > 0.5;
    ctx.fillStyle = light ? 'rgba(255,244,200,0.055)' : 'rgba(48,30,10,0.085)';
    ctx.fillRect(px, py, 2, 2);
  }

  // Subtle ochre-brown road-dust weathering along lower hem & rear corners
  const dustGrad = ctx.createLinearGradient(0, 340, 0, 512);
  dustGrad.addColorStop(0.0, 'rgba(130, 96, 48, 0.0)');
  dustGrad.addColorStop(0.5, 'rgba(130, 92, 42, 0.16)');
  dustGrad.addColorStop(0.82, 'rgba(104, 72, 34, 0.34)');
  dustGrad.addColorStop(1.0, 'rgba(74, 52, 26, 0.52)');
  ctx.fillStyle = dustGrad;
  ctx.fillRect(0, 340, 512, 172);
  for (const cx of [0, 512]) {
    const cornerGrime = ctx.createRadialGradient(cx, 490, 12, cx, 490, 150);
    cornerGrime.addColorStop(0, 'rgba(68, 46, 20, 0.44)');
    cornerGrime.addColorStop(0.55, 'rgba(106, 74, 34, 0.18)');
    cornerGrime.addColorStop(1, 'rgba(106, 74, 34, 0)');
    ctx.fillStyle = cornerGrime;
    ctx.fillRect(Math.max(0, cx - 160), 330, 160, 182);
  }
  for (let i = 0; i < 420; i += 1) {
    const dx = Math.floor(rnd() * 512);
    const dy = Math.floor(370 + rnd() * 135);
    const dr = 1 + rnd() * 2.8;
    ctx.fillStyle = rnd() > 0.45 ? 'rgba(98, 68, 32, 0.14)' : 'rgba(164, 126, 68, 0.12)';
    ctx.beginPath();
    ctx.arc(dx, dy, dr, 0, TWO_PI);
    ctx.fill();
  }

  // Soft curved stitched canvas seam ribs (feathered bow pockets + delicate double saddle stitching)
  ctx.lineCap = 'round';
  for (let i = 0; i < ribPositions.length; i += 1) {
    const rx = ribPositions[i];
    const bow = (i < 2 ? -1 : 1) * 3.5;
    const strokeCurvedRib = (offsetX, color, width) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(rx + offsetX, 0);
      ctx.quadraticCurveTo(rx + offsetX + bow, 128, rx + offsetX, 256);
      ctx.quadraticCurveTo(rx + offsetX - bow * 0.7, 384, rx + offsetX, 512);
      ctx.stroke();
    };
    strokeCurvedRib(0, 'rgba(72, 46, 12, 0.12)', 20);
    strokeCurvedRib(0, 'rgba(56, 36, 9, 0.18)', 9);
    strokeCurvedRib(0, 'rgba(44, 28, 8, 0.24)', 3.2);
    strokeCurvedRib(-2.2, 'rgba(255, 226, 142, 0.18)', 1.4);

    ctx.setLineDash([5, 6]);
    strokeCurvedRib(-6.5, 'rgba(42, 26, 8, 0.36)', 1.25);
    strokeCurvedRib(6.5, 'rgba(42, 26, 8, 0.36)', 1.25);
    ctx.setLineDash([]);
  }

  // Horizontal lower valance fold line & reinforcement stitching
  ctx.fillStyle = 'rgba(38, 24, 6, 0.28)';
  ctx.fillRect(0, 444, 512, 6);
  ctx.strokeStyle = 'rgba(244, 214, 134, 0.4)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.moveTo(0, 456);
  ctx.lineTo(512, 456);
  ctx.stroke();
  ctx.setLineDash([]);

  // Dark piped edge trim along bottom hem & side borders
  ctx.fillStyle = '#1b1814';
  ctx.fillRect(0, 492, 512, 20);
  ctx.fillStyle = 'rgba(220, 198, 138, 0.24)';
  ctx.fillRect(0, 492, 512, 3);
  ctx.fillStyle = '#221e18';
  ctx.fillRect(0, 0, 12, 512);
  ctx.fillRect(500, 0, 12, 512);
  ctx.fillStyle = 'rgba(30, 22, 12, 0.34)';
  ctx.fillRect(0, 0, 512, 8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  _cachedAutoCanopyTex = tex;
  return _cachedAutoCanopyTex;
}

function applyAutoHoodUVs(geo) {
  geo.computeBoundingBox();
  geo.computeVertexNormals();
  const bb = geo.boundingBox;
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const spanZ = Math.max(0.001, bb.max.z - bb.min.z);
  const spanY = Math.max(0.001, bb.max.y - bb.min.y);
  const halfX = Math.max(0.001, (bb.max.x - bb.min.x) * 0.5);
  const midX = (bb.min.x + bb.max.x) * 0.5;
  const uvs = new Float32Array(pos.count * 2);

  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ny = norm.getY(i);

    const u = clamp((z - bb.min.z) / spanZ, 0, 1);
    let v;
    if (ny > 0.42) {
      // Top arched roof panel: maps into sunlit mustard crown band with ribs/folds
      const lat = Math.min(1, Math.abs(x - midX) / halfX);
      v = 0.78 + (1 - lat) * 0.16;
    } else {
      // Side walls & front/rear brow: hem maps to v=0 (dark piping + dust)
      v = clamp((y - bb.min.y) / spanY, 0, 1) * 0.72;
    }
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = v;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

function addLimbSegment(tracker, parent, pA, pB, rA, rB, mat, segs = 8, cast = false) {
  const dir = new THREE.Vector3().subVectors(pB, pA);
  const len = Math.max(0.001, dir.length());
  const geo = tracker.geo(new THREE.CylinderGeometry(rB, rA, len, segs));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(pA).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return setShadow(mesh, cast, false);
}

// ---------------------------------------------------------------------------
// Geometry normalization & static same-material batching (Draw-call reduction)
// ---------------------------------------------------------------------------

function normalizeGeoForMerge(srcGeo, relMatrix, { keepUV = false, vertexColor = null, uvBandV = null } = {}) {
  let g = srcGeo.index ? srcGeo.toNonIndexed() : srcGeo.clone();
  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }
  g.applyMatrix4(relMatrix);

  const posCount = g.attributes.position.count;
  // Strip any extra/mismatched attributes so mergeGeometries never returns null
  for (const attrName of Object.keys(g.attributes)) {
    if (attrName === 'position' || attrName === 'normal') continue;
    if (keepUV && attrName === 'uv') continue;
    g.deleteAttribute(attrName);
  }
  if (uvBandV !== null) {
    const uvs = new Float32Array(posCount * 2);
    for (let i = 0; i < posCount; i += 1) {
      uvs[i * 2] = 0.5;
      uvs[i * 2 + 1] = uvBandV;
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  } else if (keepUV && !g.attributes.uv) {
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(posCount * 2), 2));
  }
  if (vertexColor) {
    const colors = new Float32Array(posCount * 3);
    const r = vertexColor.r;
    const gr = vertexColor.g;
    const b = vertexColor.b;
    for (let i = 0; i < posCount; i += 1) {
      colors[i * 3] = r;
      colors[i * 3 + 1] = gr;
      colors[i * 3 + 2] = b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  return g;
}

function getSolidMaterialBucketKey(mat) {
  if (!mat || !mat.isMeshStandardMaterial) return null;
  if (mat.map || mat.alphaMap || mat.normalMap || mat.roughnessMap || mat.metalnessMap || mat.emissiveMap) {
    return null;
  }
  if (mat.transparent || mat.opacity < 1) return null;
  const em = mat.emissive;
  const hasEmissive = em && (em.r > 0.01 || em.g > 0.01 || em.b > 0.01) && (mat.emissiveIntensity ?? 1) > 0.01;
  if (hasEmissive) return null; // Keep emissive lamps separate!
  const sideKey = mat.side === THREE.DoubleSide ? 'ds' : 'fs';

  // Map each material into the 1x4 PBR roughness/metalness lookup band texture:
  //   row 0 (v=0.125): matte / rubber / fabric / wood (r=0.86, m=0.04)
  //   row 1 (v=0.375): paint / body (r=0.44, m=0.18)
  //   row 2 (v=0.625): gloss / glass (r=0.14, m=0.58)
  //   row 3 (v=0.875): metal / chrome / brass (r=0.24, m=0.82)
  const m = mat.metalness ?? 0;
  const r = mat.roughness ?? 0.5;
  if (m >= 0.65) {
    return { key: `pbr_${sideKey}`, bandV: 0.875, side: mat.side };
  }
  if (r <= 0.22 && m >= 0.35) {
    return { key: `pbr_${sideKey}`, bandV: 0.625, side: mat.side };
  }
  if (r >= 0.8) {
    return { key: `pbr_${sideKey}`, bandV: 0.125, side: mat.side };
  }
  return { key: `pbr_${sideKey}`, bandV: 0.375, side: mat.side };
}

/**
 * Merges static meshes inside a root Group (or array of Object3Ds) by shared material.
 * - Solid opaque non-textured non-emissive MeshStandardMaterials collapse into a single
 *   vertex-colored + 1x4 PBR band-mapped draw call per winding side (preserving exact
 *   matte rubber, paint, gloss glass, and chrome metalness/roughness!).
 * - Textured, emissive, transparent, or preserved materials merge per identical material reference.
 * - Objects inside `skipSet` (animated wheels, scarf pivots, beacon halos, lights,
 *   contact shadows) and their descendants remain untouched.
 */
function mergeByMaterial(
  groupOrList,
  skipSet = new Set(),
  tracker = null,
  { excludeMaterials = new Set(), preserveExactMaterials = false } = {},
) {
  const isRootGroup = !Array.isArray(groupOrList) && Boolean(groupOrList?.isObject3D);
  const root = isRootGroup ? groupOrList : null;
  if (root) {
    root.updateMatrixWorld(true);
  }
  const invRoot = new THREE.Matrix4();
  if (root) invRoot.copy(root.matrixWorld).invert();
  const relMat = new THREE.Matrix4();

  const toRemove = [];
  const buckets = new Map();

  function isSkipped(obj) {
    let cur = obj;
    while (cur && cur !== root) {
      if (skipSet.has(cur)) return true;
      cur = cur.parent;
    }
    return false;
  }

  function visitMesh(obj) {
    if (!obj.isMesh || obj.isInstancedMesh || !obj.geometry || !obj.material) return;
    if (Array.isArray(obj.material)) return;
    if (isSkipped(obj)) return;
    if (excludeMaterials.has(obj.material)) return;

    const mat = obj.material;
    const solidInfo = !preserveExactMaterials ? getSolidMaterialBucketKey(mat) : null;
    const cast = Boolean(obj.castShadow);
    const recv = Boolean(obj.receiveShadow);

    if (root) {
      relMat.multiplyMatrices(invRoot, obj.matrixWorld);
    } else {
      obj.updateMatrixWorld(true);
      relMat.copy(obj.matrixWorld);
    }

    let bucketKey;
    let bucket;
    if (solidInfo) {
      bucketKey = `vc:${solidInfo.key}`;
      bucket = buckets.get(bucketKey);
      if (!bucket) {
        bucket = {
          kind: 'vc',
          side: solidInfo.side,
          castShadow: cast,
          receiveShadow: recv,
          geos: [],
        };
        buckets.set(bucketKey, bucket);
      }
      bucket.castShadow = bucket.castShadow || cast;
      bucket.receiveShadow = bucket.receiveShadow || recv;
      bucket.geos.push(
        normalizeGeoForMerge(obj.geometry, relMat, {
          keepUV: false,
          uvBandV: solidInfo.bandV,
          vertexColor: mat.color,
        }),
      );
    } else {
      bucketKey = `mat:${mat.uuid}`;
      bucket = buckets.get(bucketKey);
      if (!bucket) {
        bucket = {
          kind: 'mat',
          material: mat,
          castShadow: cast,
          receiveShadow: recv,
          keepUV: Boolean(mat.map || mat.alphaMap || mat.normalMap || mat.emissiveMap),
          geos: [],
        };
        buckets.set(bucketKey, bucket);
      }
      bucket.castShadow = bucket.castShadow || cast;
      bucket.receiveShadow = bucket.receiveShadow || recv;
      bucket.geos.push(
        normalizeGeoForMerge(obj.geometry, relMat, {
          keepUV: bucket.keepUV,
        }),
      );
    }
    toRemove.push(obj);
  }

  if (root) {
    root.traverse(visitMesh);
  } else if (Array.isArray(groupOrList)) {
    for (const item of groupOrList) {
      if (item && item.isObject3D) item.traverse(visitMesh);
    }
  }

  const created = [];
  if (toRemove.length === 0) return created;

  const disposedSrcGeos = new Set();
  for (const mesh of toRemove) {
    if (mesh.parent) mesh.parent.remove(mesh);
    if (mesh.geometry) disposedSrcGeos.add(mesh.geometry);
  }

  const pbrBandTex = getPBRBandTexture();

  for (const bucket of buckets.values()) {
    if (bucket.geos.length === 0) continue;
    const mergedGeo = bucket.geos.length === 1 ? bucket.geos[0] : mergeGeometries(bucket.geos, false);
    if (!mergedGeo) {
      for (const g of bucket.geos) g.dispose();
      continue;
    }
    if (bucket.geos.length > 1) {
      for (const g of bucket.geos) g.dispose();
    }
    if (tracker) tracker.geo(mergedGeo);

    let finalMat;
    if (bucket.kind === 'vc') {
      const mParams = {
        color: 0xffffff,
        vertexColors: true,
        roughness: 1.0,
        metalness: 1.0,
        roughnessMap: pbrBandTex,
        metalnessMap: pbrBandTex,
        side: bucket.side,
      };
      finalMat = tracker ? stdMat(tracker, mParams) : new THREE.MeshStandardMaterial(mParams);
    } else {
      finalMat = bucket.material;
    }

    const mergedMesh = new THREE.Mesh(mergedGeo, finalMat);
    mergedMesh.castShadow = bucket.castShadow;
    mergedMesh.receiveShadow = bucket.receiveShadow;
    if (root) root.add(mergedMesh);
    created.push(mergedMesh);
  }

  for (const g of disposedSrcGeos) {
    try {
      g.dispose();
    } catch {
      // ignore safe double-dispose
    }
  }

  if (root) {
    const pruneCandidates = [];
    root.traverse((obj) => {
      if (obj !== root && obj.isGroup && !skipSet.has(obj) && obj.children.length === 0) {
        pruneCandidates.push(obj);
      }
    });
    for (let i = pruneCandidates.length - 1; i >= 0; i -= 1) {
      const g = pruneCandidates[i];
      if (g.parent && g.children.length === 0) g.parent.remove(g);
    }
  }

  return created;
}

function batchStaticMeshes(root, tracker, { excludeObjects = new Set(), excludeMaterials = new Set(), preserveExactMaterials = false } = {}) {
  return mergeByMaterial(root, excludeObjects, tracker, { excludeMaterials, preserveExactMaterials });
}

// ---------------------------------------------------------------------------
// Shared reusable wheel builder (strictly centered at y = radius -> bottom y=0)
// ---------------------------------------------------------------------------

function buildWheel(
  tracker,
  wheels,
  {
    radius,
    width,
    x,
    z,
    dualOffsetX = 0, // >0 builds twin dual tires spinning together as 1 wheel group
    rimColor = 0xd6d3d1,
    hubColor = 0x52525b,
    segments = 24,
    spoked = false,
  },
) {
  const wheelGroup = new THREE.Group();
  wheelGroup.position.set(x, radius, z);

  const tireMat = stdMat(tracker, { color: 0x1e2022, roughness: 0.92, metalness: 0.05 });
  const rimMat = stdMat(tracker, { color: rimColor, roughness: 0.34, metalness: 0.72 });
  const hubMat = stdMat(tracker, { color: hubColor, roughness: 0.36, metalness: 0.68 });

  const offsets = dualOffsetX > 0 ? [-dualOffsetX * 0.5, dualOffsetX * 0.5] : [0];
  const tireGeo = tracker.geo(new THREE.CylinderGeometry(radius, radius, width, segments));
  tireGeo.rotateZ(Math.PI / 2);
  const sideGeo = tracker.geo(new THREE.TorusGeometry(radius * 0.78, Math.max(0.015, width * 0.1), 6, segments));
  sideGeo.rotateY(Math.PI / 2);
  const rimRadius = radius * (spoked ? 0.68 : 0.58);
  const rimGeo = tracker.geo(new THREE.CylinderGeometry(rimRadius, rimRadius, width + 0.016, Math.max(10, segments - 2)));
  rimGeo.rotateZ(Math.PI / 2);
  const hubGeo = tracker.geo(new THREE.CylinderGeometry(radius * 0.24, radius * 0.26, width + 0.04, 10));
  hubGeo.rotateZ(Math.PI / 2);
  const spokeGeo = spoked
    ? tracker.geo(new THREE.BoxGeometry(width + 0.024, rimRadius * 1.82, Math.max(0.02, radius * 0.085)))
    : null;
  const lugGeo = !spoked
    ? tracker.geo(new THREE.BoxGeometry(width + 0.032, radius * 0.11, radius * 0.11))
    : null;

  for (const ox of offsets) {
    const tire = setShadow(new THREE.Mesh(tireGeo, tireMat), true, true);
    tire.position.x = ox;
    wheelGroup.add(tire);

    const leftSide = setShadow(new THREE.Mesh(sideGeo, tireMat), true, true);
    leftSide.position.x = ox - width * 0.44;
    const rightSide = setShadow(new THREE.Mesh(sideGeo, tireMat), true, true);
    rightSide.position.x = ox + width * 0.44;
    wheelGroup.add(leftSide, rightSide);

    const rim = setShadow(new THREE.Mesh(rimGeo, rimMat), false, false);
    rim.position.x = ox;
    wheelGroup.add(rim);

    const hub = setShadow(new THREE.Mesh(hubGeo, hubMat), false, false);
    hub.position.x = ox;
    wheelGroup.add(hub);

    if (spoked && spokeGeo) {
      for (let i = 0; i < 3; i += 1) {
        const spoke = setShadow(new THREE.Mesh(spokeGeo, hubMat), false, false);
        spoke.position.x = ox;
        spoke.rotation.x = (i * Math.PI) / 3;
        wheelGroup.add(spoke);
      }
    } else if (lugGeo) {
      for (let i = 0; i < 5; i += 1) {
        const a = (TWO_PI * i) / 5;
        const lug = setShadow(new THREE.Mesh(lugGeo, hubMat), false, false);
        lug.position.set(ox, Math.sin(a) * radius * 0.39, Math.cos(a) * radius * 0.39);
        wheelGroup.add(lug);
      }
    }
  }

  // Merge wheel parts into 1 single draw call via 1x4 PBR band lookup (tire matte + rim metal)
  mergeByMaterial(wheelGroup, new Set(), tracker, { preserveExactMaterials: false });

  wheels.push({ mesh: wheelGroup, radius });
  return wheelGroup;
}

// ---------------------------------------------------------------------------
// Shared light cluster & license plate builders
// ---------------------------------------------------------------------------

function addTailLightCluster(tracker, parent, brakeMats, x, y, z, scale = 1) {
  if (!tracker._tailMats) {
    const casing = stdMat(tracker, { color: 0x18181b, roughness: 0.65, metalness: 0.2 });
    const redMat = stdMat(tracker, {
      color: 0xb91c1c,
      emissive: 0xdc2626,
      emissiveIntensity: 0.65,
      roughness: 0.25,
      metalness: 0.1,
    });
    const reverseMat = stdMat(tracker, { color: 0xe5e7eb, roughness: 0.3, metalness: 0.15 });
    brakeMats.push(redMat);
    tracker._tailMats = { casing, redMat, reverseMat };
  }
  const { casing, redMat, reverseMat } = tracker._tailMats;

  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.add(boxMesh(tracker, 0.16 * scale, 0.26 * scale, 0.05 * scale, casing, 0, 0, 0, false, false));
  g.add(boxMesh(tracker, 0.12 * scale, 0.095 * scale, 0.025 * scale, redMat, 0, 0.068 * scale, 0.022 * scale, false, false));
  g.add(makeLampMesh(tracker, tracker.geo(new THREE.BoxGeometry(0.12 * scale, 0.065 * scale, 0.025 * scale)), 1, 0, -0.02 * scale, 0.022 * scale));
  g.add(boxMesh(tracker, 0.12 * scale, 0.048 * scale, 0.025 * scale, reverseMat, 0, -0.088 * scale, 0.022 * scale, false, false));
  parent.add(g);
}

function addPlate(tracker, parent, plateText, style, w, h, x, y, z, rotY = 0, rotX = 0, atlasOpts = null) {
  if (!tracker._plateBackingMat) {
    tracker._plateBackingMat = stdMat(tracker, { color: 0x18181b, roughness: 0.7 });
  }
  const plateGroup = new THREE.Group();
  plateGroup.position.set(x, y, z);
  plateGroup.rotation.set(rotX, rotY, 0);
  plateGroup.add(boxMesh(tracker, w + 0.02, h + 0.02, 0.018, tracker._plateBackingMat, 0, 0, 0, false, false));

  let faceMat;
  const faceGeo = tracker.geo(new THREE.PlaneGeometry(w, h));
  if (atlasOpts && atlasOpts.atlas && atlasOpts.key) {
    atlasOpts.atlas.mapUV(faceGeo, atlasOpts.key);
    faceMat = atlasOpts.atlas.mat;
  } else {
    if (!tracker._plateMats) tracker._plateMats = new Map();
    const key = `${style}:${plateText}`;
    let cached = tracker._plateMats.get(key);
    if (!cached) {
      cached = stdMat(tracker, {
        map: createLicensePlateTexture(tracker, plateText, style),
        roughness: 0.45,
        metalness: 0.12,
      });
      tracker._plateMats.set(key, cached);
    }
    faceMat = cached;
  }
  const face = new THREE.Mesh(faceGeo, faceMat);
  face.position.z = 0.012;
  plateGroup.add(face);
  parent.add(plateGroup);
  return plateGroup;
}

// ---------------------------------------------------------------------------
// 1. Hand-Painted Indian Cargo Truck (TATA 1613 / Kanpur Highway style)
// ---------------------------------------------------------------------------

function buildTruck(tracker, def, assets, ctxOut) {
  const { group, chassis, wheels, brakeMats } = ctxOut;
  const palettes = [
    { name: 'saffron', cab: 0xc83e22, trim: 0xfacc15, accent: 0x1d4ed8, rim: 0xb91c1c, hub: 0xfacc15 },
    { name: 'teal', cab: 0x0f766e, trim: 0xfbbf24, accent: 0xbe123c, rim: 0x0f766e, hub: 0xfbbf24 },
    { name: 'royal', cab: 0x1d4ed8, trim: 0xfacc15, accent: 0xc2410c, rim: 0x1d4ed8, hub: 0xfacc15 },
  ];
  const chosenName = def.palette ?? def.variant;
  const pal =
    palettes.find((p) => p.name === chosenName) ??
    seededPick(palettes, def.seed ?? (chosenName === 'crimson' ? 0 : 0), 0);

  const plateText = def.plate ?? 'UP 78 BT 4821';
  const rWheel = 0.54;

  // Shared materials
  const cabMat = stdMat(tracker, { color: pal.cab, roughness: 0.44, metalness: 0.18 });
  const trimMat = stdMat(tracker, { color: pal.trim, roughness: 0.42, metalness: 0.2 });
  const accentMat = stdMat(tracker, { color: pal.accent, roughness: 0.46, metalness: 0.18 });
  const woodDarkMat = stdMat(tracker, { color: 0x5c361d, roughness: 0.86, metalness: 0.04 });
  const chassisDark = stdMat(tracker, { color: 0x1f2226, roughness: 0.82, metalness: 0.35 });
  const chromeMat = stdMat(tracker, { color: 0xd9dde2, roughness: 0.22, metalness: 0.86 });
  const brassMat = stdMat(tracker, { color: 0xd4a238, roughness: 0.28, metalness: 0.78 });
  const glassMat = stdMat(tracker, { color: 0x1a2833, roughness: 0.12, metalness: 0.65 });
  const rubberMat = stdMat(tracker, { color: 0x17181a, roughness: 0.94, metalness: 0.02 });
  const ropeMat = stdMat(tracker, { color: 0xc2a878, roughness: 0.92, metalness: 0.02 });

  // Single packed decal atlas for crown banner, hood banner, rear board, hazard bumper & plate
  const truckAtlas = createDecalAtlas(
    tracker,
    512,
    512,
    [
      {
        key: 'rear',
        x: 0,
        y: 0,
        w: 512,
        h: 256,
        draw: (c, x, y, w, h) =>
          drawBannerToCtx(c, x, y, w, h, {
            bg: '#991b1b',
            fg: '#fde047',
            accent: '#14532d',
            border: '#facc15',
            topText: 'शुभ   •   लाभ   •   UP 78',
            mainText: 'HORN OK PLEASE',
            bottomText: 'बुरी नज़र वाले तेरा मुँह काला',
            fontSize: 40,
            bottomFontSize: 28,
            ornate: true,
          }),
      },
      {
        key: 'crown',
        x: 0,
        y: 256,
        w: 512,
        h: 96,
        draw: (c, x, y, w, h) =>
          drawBannerToCtx(c, x, y, w, h, {
            bg: '#1e3a8a',
            fg: '#fde047',
            accent: '#b91c1c',
            border: '#facc15',
            mainText: 'ALL INDIA PERMIT',
            topText: 'शुभ • लाभ',
            fontSize: 36,
            ornate: true,
          }),
      },
      {
        key: 'hood',
        x: 0,
        y: 352,
        w: 512,
        h: 80,
        draw: (c, x, y, w, h) =>
          drawBannerToCtx(c, x, y, w, h, {
            bg: '#991b1b',
            fg: '#fde047',
            accent: '#0f766e',
            border: '#facc15',
            mainText: 'शुभ   •   कानपुर   •   लाभ',
            fontSize: 36,
          }),
      },
      {
        key: 'plate',
        x: 0,
        y: 432,
        w: 256,
        h: 80,
        draw: (c, x, y, w, h) => drawPlateToCtx(c, x, y, w, h, plateText, 'commercial'),
      },
      {
        key: 'hazard',
        x: 256,
        y: 432,
        w: 256,
        h: 80,
        draw: (c, x, y, w, h) => drawHazardStripeToCtx(c, x, y, w, h, '#facc15', '#18181b'),
      },
    ],
    { roughness: 0.48, metalness: 0.1 },
  );

  // Wheels: single front axle (-Z), twin rear dual tires (+Z) spinning together as 4 wheel groups
  group.add(buildWheel(tracker, wheels, { radius: rWheel, width: 0.3, x: -1.04, z: -2.25, rimColor: pal.rim, hubColor: pal.hub }));
  group.add(buildWheel(tracker, wheels, { radius: rWheel, width: 0.3, x: 1.04, z: -2.25, rimColor: pal.rim, hubColor: pal.hub }));
  group.add(buildWheel(tracker, wheels, { radius: rWheel, width: 0.26, x: -1.0, z: 1.9, dualOffsetX: 0.28, rimColor: pal.rim, hubColor: pal.hub }));
  group.add(buildWheel(tracker, wheels, { radius: rWheel, width: 0.26, x: 1.0, z: 1.9, dualOffsetX: 0.28, rimColor: pal.rim, hubColor: pal.hub }));

  // Axles (merged straight into chassis PBR bucket to save a draw call)
  const fAxle = cylMesh(tracker, 0.065, 0.065, 2.04, 8, chassisDark, 0, rWheel, -2.25, false, false);
  fAxle.rotation.z = Math.PI / 2;
  const rAxle = cylMesh(tracker, 0.085, 0.085, 2.1, 8, chassisDark, 0, rWheel, 1.9, false, false);
  rAxle.rotation.z = Math.PI / 2;
  chassis.add(fAxle, rAxle);
  chassis.add(cylMesh(tracker, 0.19, 0.19, 0.32, 10, chassisDark, 0, rWheel, 1.9, false, false)); // diff pumpkin

  // Chassis ladder rails, tanks & underrun guards (on chassis so it bobs smoothly)
  chassis.add(boxMesh(tracker, 0.16, 0.22, 6.8, chassisDark, -0.52, 0.86, 0.0, false, true));
  chassis.add(boxMesh(tracker, 0.16, 0.22, 6.8, chassisDark, 0.52, 0.86, 0.0, false, true));
  // Diesel tank (left side) & air brake cylinders (right side)
  const tank = cylMesh(tracker, 0.26, 0.26, 1.15, 12, chassisDark, -0.96, 0.84, 0.15, false, true);
  tank.rotation.x = Math.PI / 2;
  chassis.add(tank);
  const airTank = cylMesh(tracker, 0.14, 0.14, 0.72, 10, accentMat, 0.92, 0.84, 0.2, false, false);
  airTank.rotation.x = Math.PI / 2;
  chassis.add(airTank);
  // Side wooden underrun guard bars
  for (const side of [-1, 1]) {
    chassis.add(boxMesh(tracker, 0.05, 0.08, 1.65, trimMat, side * 1.18, 0.72, 0.1, false, false));
    chassis.add(boxMesh(tracker, 0.05, 0.08, 1.65, cabMat, side * 1.18, 0.92, 0.1, false, false));
    // Rear rubber mudflaps behind twin rear duals
    chassis.add(boxMesh(tracker, 0.56, 0.52, 0.04, rubberMat, side * 1.0, 0.48, 2.58, false, true));
    chassis.add(boxMesh(tracker, 0.48, 0.1, 0.045, trimMat, side * 1.0, 0.28, 2.585, false, false));
  }

  // --- Ornate Painted Cab (-Z front) ---
  chassis.add(boxMesh(tracker, 2.34, 1.08, 2.02, cabMat, 0, 1.48, -2.52)); // Lower engine nose & doors
  chassis.add(boxMesh(tracker, 2.24, 0.92, 1.64, cabMat, 0, 2.42, -2.32)); // Upper cabin greenhouse
  // Cab back spacer strip so gap between cab & cargo box reads cleanly (Screenshot 3)
  chassis.add(boxMesh(tracker, 2.1, 0.46, 0.18, accentMat, 0, 1.25, -1.42, false, true));

  // Painted hood fenders flaring over front wheels
  for (const side of [-1, 1]) {
    chassis.add(boxMesh(tracker, 0.3, 0.48, 1.28, cabMat, side * 1.12, 1.16, -2.26, false, true));
    chassis.add(boxMesh(tracker, 0.32, 0.07, 1.3, trimMat, side * 1.12, 1.41, -2.26, false, false));
    // Boarding step below doors
    chassis.add(boxMesh(tracker, 0.18, 0.06, 0.46, brassMat, side * 1.16, 0.72, -2.95, false, false));
  }

  // Sloped two-piece split windshield facing -Z
  const windFrame = boxMesh(tracker, 2.14, 0.76, 0.1, accentMat, 0, 2.42, -3.14, false, false);
  windFrame.rotation.x = 0.18;
  chassis.add(windFrame);
  const windGlass = boxMesh(tracker, 1.98, 0.62, 0.08, glassMat, 0, 2.42, -3.17, false, false);
  windGlass.rotation.x = 0.18;
  chassis.add(windGlass);
  // Central rubber divider & dual wipers
  const windMid = boxMesh(tracker, 0.06, 0.66, 0.1, rubberMat, 0, 2.42, -3.19, false, false);
  windMid.rotation.x = 0.18;
  chassis.add(windMid);
  for (const side of [-0.48, 0.48]) {
    const wiper = boxMesh(tracker, 0.03, 0.42, 0.04, rubberMat, side, 2.34, -3.22, false, false);
    wiper.rotation.set(0.18, 0, -0.35);
    chassis.add(wiper);
    // Side door window recess
    chassis.add(boxMesh(tracker, 0.05, 0.56, 0.88, glassMat, side > 0 ? 1.12 : -1.12, 2.42, -2.42, false, false));
    // Door chrome handle
    chassis.add(boxMesh(tracker, 0.05, 0.05, 0.16, chromeMat, side > 0 ? 1.19 : -1.19, 1.72, -1.96, false, false));
  }

  // Side mirrors on slender black tubular brackets
  for (const side of [-1, 1]) {
    chassis.add(boxMesh(tracker, 0.34, 0.035, 0.035, chassisDark, side * 1.24, 2.66, -2.86, false, false));
    chassis.add(boxMesh(tracker, 0.34, 0.035, 0.035, chassisDark, side * 1.24, 2.18, -2.86, false, false));
    chassis.add(boxMesh(tracker, 0.035, 0.52, 0.035, chassisDark, side * 1.38, 2.42, -2.86, false, false));
    chassis.add(boxMesh(tracker, 0.07, 0.34, 0.16, chassisDark, side * 1.4, 2.42, -2.86, false, false));
  }

  // Ornate painted sun-visor eyebrow above windshield
  const visor = boxMesh(tracker, 2.34, 0.14, 0.38, accentMat, 0, 2.86, -3.22, false, false);
  visor.rotation.x = 0.25;
  chassis.add(visor);
  chassis.add(boxMesh(tracker, 2.36, 0.04, 0.06, trimMat, 0, 2.79, -3.4, false, false));

  // Wooden Roof Crown ('Taj') over cab with banner (in truckAtlas)
  chassis.add(boxMesh(tracker, 2.26, 0.34, 1.56, cabMat, 0, 3.04, -2.32, true, true));
  chassis.add(boxMesh(tracker, 2.32, 0.08, 1.62, trimMat, 0, 3.22, -2.32, false, false));
  const crownGeo = tracker.geo(new THREE.PlaneGeometry(2.08, 0.34));
  truckAtlas.mapUV(crownGeo, 'crown');
  const crownFront = new THREE.Mesh(crownGeo, truckAtlas.mat);
  crownFront.position.set(0, 3.05, -3.11);
  crownFront.rotation.y = Math.PI;
  chassis.add(crownFront);
  // Roof marker amber lamps (shared lamp emissive atlas row 1)
  for (const sx of [-0.92, -0.32, 0.32, 0.92]) {
    chassis.add(makeLampMesh(tracker, tracker.geo(new THREE.BoxGeometry(0.12, 0.09, 0.08)), 1, sx, 3.29, -3.02));
  }

  // Front radiator grille, chrome slats, brass medallion & twin round headlights
  chassis.add(boxMesh(tracker, 1.88, 0.56, 0.08, accentMat, 0, 1.52, -3.54, false, false));
  for (let i = 0; i < 4; i += 1) {
    chassis.add(boxMesh(tracker, 1.68, 0.045, 0.09, chromeMat, 0, 1.33 + i * 0.125, -3.56, false, false));
  }
  const medallion = cylMesh(tracker, 0.12, 0.12, 0.06, 12, brassMat, 0, 1.52, -3.58, false, false);
  medallion.rotation.x = Math.PI / 2;
  chassis.add(medallion);

  for (const side of [-1, 1]) {
    const bezel = cylMesh(tracker, 0.155, 0.155, 0.09, 14, chromeMat, side * 0.84, 1.24, -3.55, false, false);
    bezel.rotation.x = Math.PI / 2;
    const lensGeo = tracker.geo(new THREE.CylinderGeometry(0.125, 0.125, 0.05, 14));
    lensGeo.rotateX(Math.PI / 2);
    const lens = makeLampMesh(tracker, lensGeo, 0, side * 0.84, 1.24, -3.59);
    chassis.add(bezel, lens);
    // Amber indicator pod above headlights
    chassis.add(makeLampMesh(tracker, tracker.geo(new THREE.BoxGeometry(0.16, 0.09, 0.06)), 1, side * 0.96, 1.66, -3.54));
    // Lower fog lamp hanging under bumper
    chassis.add(makeLampMesh(tracker, tracker.geo(new THREE.BoxGeometry(0.18, 0.1, 0.08)), 1, side * 0.72, 0.62, -3.62));
  }

  // Ornate heavy front steel bumper with chevron hazard ends & tassels
  const frontBumperGeo = tracker.geo(new THREE.BoxGeometry(2.46, 0.28, 0.24));
  truckAtlas.mapUV(frontBumperGeo, 'hazard');
  const frontBumper = setShadow(new THREE.Mesh(frontBumperGeo, truckAtlas.mat), false, true);
  frontBumper.position.set(0, 0.82, -3.62);
  chassis.add(frontBumper);
  chassis.add(boxMesh(tracker, 2.48, 0.06, 0.26, brassMat, 0, 0.96, -3.62, false, false));
  // Hanging paranda tassels under bumper corners
  const tasselMat = stdMat(tracker, { color: 0xdc2626, roughness: 0.9 });
  for (const side of [-1.14, 1.14]) {
    chassis.add(cylMesh(tracker, 0.035, 0.055, 0.28, 7, tasselMat, side, 0.56, -3.62, false, false));
  }
  addPlate(tracker, chassis, plateText, 'commercial', 0.62, 0.17, 0, 0.82, -3.75, Math.PI, 0, { atlas: truckAtlas, key: 'plate' });

  // Decorative folk paint band above grille ("शुभ / लाभ", in truckAtlas)
  const hoodGeo = tracker.geo(new THREE.PlaneGeometry(1.96, 0.2));
  truckAtlas.mapUV(hoodGeo, 'hood');
  const hoodBannerMesh = new THREE.Mesh(hoodGeo, truckAtlas.mat);
  hoodBannerMesh.position.set(0, 1.9, -3.555);
  hoodBannerMesh.rotation.y = Math.PI;
  chassis.add(hoodBannerMesh);

  // --- Tall Wooden Cargo Body with Truck-Art Panels & Raised 3D Battens ---
  const cargoZ = 1.15;
  const cargoLen = 4.82;
  const cargoW = 2.42;
  const cargoBottom = 1.02;
  const cargoH = 1.72;
  const cargoCenterY = cargoBottom + cargoH / 2;

  const sharedArtTex =
    assets && typeof assets.createTruckArtTexture === 'function'
      ? assets.createTruckArtTexture(pal.name)
      : null;
  const artTex = sharedArtTex || createFallbackTruckArtTexture(tracker, pal.name);
  const artMat = stdMat(tracker, { map: artTex, roughness: 0.56, metalness: 0.1 });

  // Solid wooden interior core box
  chassis.add(boxMesh(tracker, cargoW, cargoH, cargoLen, woodDarkMat, 0, cargoCenterY, cargoZ, true, true));

  // Painted truck-art panels on left & right sides (outer plane so texture isn't stretched on box caps)
  const sidePanelGeo = tracker.geo(new THREE.PlaneGeometry(cargoLen - 0.12, cargoH - 0.12));
  const leftPanel = new THREE.Mesh(sidePanelGeo, artMat);
  leftPanel.position.set(-cargoW / 2 - 0.01, cargoCenterY, cargoZ);
  leftPanel.rotation.y = -Math.PI / 2;
  const rightPanel = new THREE.Mesh(sidePanelGeo, artMat);
  rightPanel.position.set(cargoW / 2 + 0.01, cargoCenterY, cargoZ);
  rightPanel.rotation.y = Math.PI / 2;
  chassis.add(leftPanel, rightPanel);

  // 3D raised vertical wooden slats/battens & top/bottom painted rails (matches Screenshot 3!)
  for (const side of [-1, 1]) {
    chassis.add(boxMesh(tracker, 0.07, 0.14, cargoLen + 0.04, trimMat, side * (cargoW / 2 + 0.02), cargoBottom + 0.07, cargoZ, false, true));
    chassis.add(boxMesh(tracker, 0.07, 0.12, cargoLen + 0.04, cabMat, side * (cargoW / 2 + 0.02), cargoBottom + cargoH - 0.06, cargoZ, false, true));
    for (let i = 0; i <= 6; i += 1) {
      const bz = cargoZ - cargoLen / 2 + 0.08 + (i * (cargoLen - 0.16)) / 6;
      const battenMat = i % 2 === 0 ? cabMat : woodDarkMat;
      chassis.add(boxMesh(tracker, 0.075, cargoH + 0.02, 0.11, battenMat, side * (cargoW / 2 + 0.025), cargoCenterY, bz, false, true));
    }
  }

  // Iconic "HORN OK PLEASE" Rear Tailgate Board (in truckAtlas)
  const rearGeo = tracker.geo(new THREE.PlaneGeometry(cargoW - 0.12, cargoH - 0.12));
  truckAtlas.mapUV(rearGeo, 'rear');
  const rearBoard = new THREE.Mesh(rearGeo, truckAtlas.mat);
  rearBoard.position.set(0, cargoCenterY, cargoZ + cargoLen / 2 + 0.015);
  chassis.add(rearBoard);
  // Framing battens on tailgate
  chassis.add(boxMesh(tracker, cargoW + 0.04, 0.12, 0.06, trimMat, 0, cargoBottom + 0.06, cargoZ + cargoLen / 2 + 0.02, false, false));
  chassis.add(boxMesh(tracker, cargoW + 0.04, 0.12, 0.06, trimMat, 0, cargoBottom + cargoH - 0.06, cargoZ + cargoLen / 2 + 0.02, false, false));

  // Rear heavy bumper, hazard stripes, tail-lights & plate (in truckAtlas)
  const rearBumperGeo = tracker.geo(new THREE.BoxGeometry(2.38, 0.24, 0.16));
  truckAtlas.mapUV(rearBumperGeo, 'hazard');
  const rearBumper = setShadow(new THREE.Mesh(rearBumperGeo, truckAtlas.mat), false, true);
  rearBumper.position.set(0, 0.78, cargoZ + cargoLen / 2 + 0.02);
  chassis.add(rearBumper);
  addTailLightCluster(tracker, chassis, brakeMats, -0.94, 0.78, cargoZ + cargoLen / 2 + 0.12, 1.05);
  addTailLightCluster(tracker, chassis, brakeMats, 0.94, 0.78, cargoZ + cargoLen / 2 + 0.12, 1.05);
  addPlate(tracker, chassis, plateText, 'commercial', 0.62, 0.17, 0, 0.78, cargoZ + cargoLen / 2 + 0.12, 0, 0, { atlas: truckAtlas, key: 'plate' });

  // --- Arched Dark Canvas Tarpaulin Load Tied Over Top (Screenshot 3!) ---
  const tarpMat = stdMat(tracker, {
    map: createTarpaulinTexture(tracker),
    roughness: 0.92,
    metalness: 0.02,
  });
  const tarpShape = new THREE.Shape();
  tarpShape.moveTo(-1.24, 0);
  tarpShape.lineTo(-1.24, 0.22);
  tarpShape.quadraticCurveTo(-1.14, 0.98, 0, 1.04);
  tarpShape.quadraticCurveTo(1.14, 0.98, 1.24, 0.22);
  tarpShape.lineTo(1.24, 0);
  tarpShape.closePath();

  const tarpGeo = tracker.geo(
    new THREE.ExtrudeGeometry(tarpShape, {
      depth: cargoLen - 0.04,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.04,
      bevelSegments: 2,
      curveSegments: 14,
    }),
  );
  // Center extrude along Z
  tarpGeo.translate(0, 0, -(cargoLen - 0.04) / 2);
  const tarpMesh = setShadow(new THREE.Mesh(tarpGeo, tarpMat), true, true);
  tarpMesh.position.set(0, cargoBottom + cargoH - 0.12, cargoZ);
  chassis.add(tarpMesh);

  // Transverse arched rope tie-downs draping snugly over tarpaulin onto side cleats
  for (let i = 0; i < 6; i += 1) {
    const rz = cargoZ - cargoLen / 2 + 0.44 + (i * (cargoLen - 0.88)) / 5;
    const ropeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1.275, cargoBottom + cargoH - 0.56, rz),
      new THREE.Vector3(-1.29, cargoBottom + cargoH + 0.1, rz),
      new THREE.Vector3(-1.05, cargoBottom + cargoH + 0.56, rz),
      new THREE.Vector3(-0.56, cargoBottom + cargoH + 0.85, rz),
      new THREE.Vector3(0, cargoBottom + cargoH + 0.96, rz),
      new THREE.Vector3(0.56, cargoBottom + cargoH + 0.85, rz),
      new THREE.Vector3(1.05, cargoBottom + cargoH + 0.56, rz),
      new THREE.Vector3(1.29, cargoBottom + cargoH + 0.1, rz),
      new THREE.Vector3(1.275, cargoBottom + cargoH - 0.56, rz),
    ]);
    const rope = setShadow(new THREE.Mesh(tracker.geo(new THREE.TubeGeometry(ropeCurve, 22, 0.02, 6, false)), ropeMat), false, false);
    chassis.add(rope);
  }

  // Merge static same-material / PBR-band chassis meshes to slash draw calls
  mergeByMaterial(chassis, new Set(), tracker);

  ctxOut.bounds = { width: 2.52, height: 3.74, length: 7.45 };
  ctxOut.bobAmp = 0.014;
  ctxOut.bobFreq = 6.2;
  ctxOut.rollAmp = 0.012;
}

// ---------------------------------------------------------------------------
// 2. Classic Yellow-and-Green Kanpur Auto-Rickshaw (Bajaj RE style)
// ---------------------------------------------------------------------------

function buildAuto(tracker, def, _assets, ctxOut) {
  const { group, chassis, wheels, brakeMats } = ctxOut;
  const rWheel = 0.24;
  const plateText = def.plate ?? 'UP 78 AT 6142';

  // Iconic Kanpur colors (rich emerald green lower tub + warm textured golden mustard vinyl canopy!)
  const greenMat = stdMat(tracker, { color: 0x166534, roughness: 0.46, metalness: 0.14 });
  const yellowPaintMat = stdMat(tracker, { color: 0xe6ad17, roughness: 0.48, metalness: 0.12 });
  const pinstripeMat = stdMat(tracker, { color: 0xf5c542, roughness: 0.38, metalness: 0.18 });
  // Cached module-scope CanvasTexture — never tracked in per-vehicle tracker!
  const canopyMat = stdMat(tracker, { map: getAutoCanopyTexture(), roughness: 0.56, metalness: 0.03 });
  const valanceMat = stdMat(tracker, { color: 0xb58218, roughness: 0.58, metalness: 0.04 });
  const pipingMat = stdMat(tracker, { color: 0x1d1914, roughness: 0.76, metalness: 0.06 });
  const cabinShadowMat = stdMat(tracker, { color: 0x0d0c0b, roughness: 0.96, metalness: 0.02 });
  const blackMetal = stdMat(tracker, { color: 0x1e2022, roughness: 0.65, metalness: 0.42 });
  const chromeMat = stdMat(tracker, { color: 0xd4d8dc, roughness: 0.22, metalness: 0.84 });
  const glassMat = stdMat(tracker, { color: 0x1b2730, roughness: 0.14, metalness: 0.55 });
  const seatMat = stdMat(tracker, { color: 0x5c1919, roughness: 0.88, metalness: 0.04 });
  const skinMat = stdMat(tracker, { color: 0x7c4e33, roughness: 0.82 });
  const paxSkinMat = stdMat(tracker, { color: 0x4f3424, roughness: 0.88 });
  const driverShirtMat = stdMat(tracker, { color: 0x52422d, roughness: 0.88 });
  const passengerKurtaMat = stdMat(tracker, { color: 0x1e2228, roughness: 0.9 });
  const passengerShawlMat = stdMat(tracker, { color: 0x3a2b25, roughness: 0.92 });
  const passengerClothMat = stdMat(tracker, { color: 0x221f1c, roughness: 0.92 });
  const hairMat = stdMat(tracker, { color: 0x110f0d, roughness: 0.92 });

  // Single packed decal atlas for rear Kanpur banner + front/rear plates
  const autoAtlas = createDecalAtlas(
    tracker,
    512,
    256,
    [
      {
        key: 'rearBand',
        x: 0,
        y: 0,
        w: 512,
        h: 128,
        draw: (c, x, y, w, h) => drawAutoRearBandToCtx(c, x, y, w, h, def.cityLabel ?? 'कानपुर'),
      },
      {
        key: 'plate',
        x: 0,
        y: 128,
        w: 256,
        h: 80,
        draw: (c, x, y, w, h) => drawPlateToCtx(c, x, y, w, h, plateText, 'commercial'),
      },
    ],
    { roughness: 0.5, metalness: 0.08 },
  );

  // 3 grounded wheels (single front wheel, twin rear wheels)
  group.add(buildWheel(tracker, wheels, { radius: rWheel, width: 0.12, x: 0, z: -1.04, rimColor: 0x9ca3af, hubColor: 0x262626, segments: 14 }));
  group.add(buildWheel(tracker, wheels, { radius: rWheel, width: 0.13, x: -0.54, z: 0.86, rimColor: 0x9ca3af, hubColor: 0x262626, segments: 14 }));
  group.add(buildWheel(tracker, wheels, { radius: rWheel, width: 0.13, x: 0.54, z: 0.86, rimColor: 0x9ca3af, hubColor: 0x262626, segments: 14 }));

  // Front fork & rounded black front fender mudguard
  const fenderGeo = tracker.geo(new THREE.CylinderGeometry(0.28, 0.28, 0.17, 14, 1, true, 0, Math.PI));
  fenderGeo.rotateZ(Math.PI / 2);
  fenderGeo.rotateX(-Math.PI * 0.15);
  const frontFender = setShadow(new THREE.Mesh(fenderGeo, blackMetal), false, true);
  frontFender.position.set(0, rWheel + 0.03, -1.04);
  chassis.add(frontFender);
  chassis.add(cylMesh(tracker, 0.025, 0.025, 0.56, 8, blackMetal, -0.09, 0.5, -1.0, false, false));
  chassis.add(cylMesh(tracker, 0.025, 0.025, 0.56, 8, blackMetal, 0.09, 0.5, -1.0, false, false));

  // Floorboard pan
  chassis.add(boxMesh(tracker, 1.24, 0.12, 2.08, blackMetal, 0, 0.34, 0.14, false, true));

  // Rounded emerald-green front apron nose (-Z)
  const noseShape = new THREE.Shape();
  noseShape.moveTo(-0.56, 0);
  noseShape.lineTo(0.56, 0);
  noseShape.quadraticCurveTo(0.62, 0.48, 0.44, 0.72);
  noseShape.lineTo(-0.44, 0.72);
  noseShape.quadraticCurveTo(-0.62, 0.48, -0.56, 0);
  const noseGeo = tracker.geo(
    new THREE.ExtrudeGeometry(noseShape, { depth: 0.42, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.05, bevelSegments: 2, curveSegments: 10 }),
  );
  const nose = setShadow(new THREE.Mesh(noseGeo, greenMat), true, true);
  nose.position.set(0, 0.36, -1.16);
  chassis.add(nose);
  // Golden yellow waist band + crisp lower pinstripe across front nose
  chassis.add(boxMesh(tracker, 1.16, 0.13, 0.54, yellowPaintMat, 0, 0.94, -0.94, false, true));
  chassis.add(boxMesh(tracker, 1.24, 0.032, 0.05, pinstripeMat, 0, 0.52, -1.23, false, false));

  // Round chrome-bezel headlight + flanking amber indicators (shared lamp emissive atlas)
  const hlBezel = cylMesh(tracker, 0.125, 0.13, 0.08, 16, chromeMat, 0, 0.76, -1.24, false, false);
  hlBezel.rotation.x = Math.PI / 2;
  const hlLensGeo = tracker.geo(new THREE.CylinderGeometry(0.098, 0.098, 0.04, 16));
  hlLensGeo.rotateX(Math.PI / 2);
  const hlLens = makeLampMesh(tracker, hlLensGeo, 0, 0, 0.76, -1.27);
  chassis.add(hlBezel, hlLens);
  for (const sx of [-0.42, 0.42]) {
    chassis.add(makeLampMesh(tracker, tracker.geo(new THREE.BoxGeometry(0.12, 0.07, 0.06)), 1, sx, 0.78, -1.22));
  }

  // Front tubular black bull-bar bumper + plate
  chassis.add(boxMesh(tracker, 1.18, 0.06, 0.06, blackMetal, 0, 0.44, -1.32, false, false));
  chassis.add(boxMesh(tracker, 0.05, 0.24, 0.05, blackMetal, -0.36, 0.44, -1.25, false, false));
  chassis.add(boxMesh(tracker, 0.05, 0.24, 0.05, blackMetal, 0.36, 0.44, -1.25, false, false));
  addPlate(tracker, chassis, plateText, 'commercial', 0.46, 0.12, 0, 0.58, -1.26, Math.PI, 0, { atlas: autoAtlas, key: 'plate' });

  // Rear green lower passenger tub with smooth rounded yellow waist + crisp yellow pinstripe trim
  chassis.add(boxMesh(tracker, 1.32, 0.48, 1.12, greenMat, 0, 0.62, 0.66, true, true));
  chassis.add(boxMesh(tracker, 1.34, 0.24, 1.14, yellowPaintMat, 0, 0.98, 0.66, false, true));
  for (const side of [-1, 1]) {
    chassis.add(boxMesh(tracker, 0.018, 0.032, 1.14, pinstripeMat, side * 0.668, 0.5, 0.66, false, false));
    chassis.add(boxMesh(tracker, 0.018, 0.02, 1.14, pinstripeMat, side * 0.668, 0.84, 0.66, false, false));
  }
  chassis.add(boxMesh(tracker, 1.34, 0.032, 0.018, pinstripeMat, 0, 0.5, 1.225, false, false));
  chassis.add(boxMesh(tracker, 1.34, 0.02, 0.018, pinstripeMat, 0, 0.84, 1.225, false, false));
  // Lower rear skirt & black tubular guard bumper
  chassis.add(boxMesh(tracker, 1.28, 0.07, 0.07, blackMetal, 0, 0.38, 1.28, false, false));
  chassis.add(boxMesh(tracker, 0.05, 0.18, 0.16, blackMetal, -0.45, 0.4, 1.22, false, false));
  chassis.add(boxMesh(tracker, 0.05, 0.18, 0.16, blackMetal, 0.45, 0.4, 1.22, false, false));

  // Hand-painted "कानपुर" rear yellow band with marigold rosettes (in autoAtlas)
  const rearBandGeo = tracker.geo(new THREE.PlaneGeometry(1.26, 0.28));
  autoAtlas.mapUV(rearBandGeo, 'rearBand');
  const rearBand = new THREE.Mesh(rearBandGeo, autoAtlas.mat);
  rearBand.position.set(0, 0.98, 1.242);
  chassis.add(rearBand);

  // Rear stacked tail-light clusters & plate
  addTailLightCluster(tracker, chassis, brakeMats, -0.48, 0.64, 1.24, 0.88);
  addTailLightCluster(tracker, chassis, brakeMats, 0.48, 0.64, 1.24, 0.88);
  addPlate(tracker, chassis, plateText, 'commercial', 0.46, 0.12, 0, 0.54, 1.24, 0, 0, { atlas: autoAtlas, key: 'plate' });

  // Iconic rounded golden-yellow textured vinyl canopy hood (Extrude side silhouette -> smooth arch!)
  const hoodProfile = new THREE.Shape();
  hoodProfile.moveTo(1.22, 1.06);
  hoodProfile.lineTo(1.22, 1.56);
  hoodProfile.quadraticCurveTo(1.2, 1.84, 0.82, 1.84);
  hoodProfile.lineTo(-0.52, 1.82);
  hoodProfile.quadraticCurveTo(-0.88, 1.8, -0.94, 1.58);
  hoodProfile.lineTo(-0.9, 1.54);
  hoodProfile.quadraticCurveTo(-0.82, 1.72, -0.48, 1.74);
  hoodProfile.lineTo(0.76, 1.76);
  hoodProfile.quadraticCurveTo(1.06, 1.76, 1.08, 1.48);
  hoodProfile.lineTo(1.08, 1.06);
  hoodProfile.closePath();

  const hoodGeo = tracker.geo(
    new THREE.ExtrudeGeometry(hoodProfile, {
      depth: 1.26,
      bevelEnabled: true,
      bevelThickness: 0.05,
      bevelSize: 0.035,
      bevelSegments: 2,
      curveSegments: 12,
    }),
  );
  hoodGeo.translate(0, 0, -0.63);
  hoodGeo.rotateY(-Math.PI / 2); // now shape X -> +Z, extrude Z -> X
  applyAutoHoodUVs(hoodGeo);
  const canopyHood = setShadow(new THREE.Mesh(hoodGeo, canopyMat), true, true);
  chassis.add(canopyHood);

  // Lower rear canopy valance lip (#b58218) + subtle dark piped hem across rear & wraparound corners
  chassis.add(boxMesh(tracker, 1.35, 0.072, 0.068, valanceMat, 0, 1.09, 1.242, false, true));
  chassis.add(boxMesh(tracker, 1.36, 0.024, 0.074, pipingMat, 0, 1.048, 1.244, false, false));

  // Folded side vinyl curtains, dark piped edge trim & tubular arch frames along open sides
  const hoodZMin = -0.975;
  const hoodZSpan = 2.23;
  for (const side of [-1, 1]) {
    chassis.add(cylMesh(tracker, 0.022, 0.022, 0.72, 6, blackMetal, side * 0.62, 1.38, -0.78, false, false));
    chassis.add(cylMesh(tracker, 0.02, 0.02, 0.74, 6, blackMetal, side * 0.62, 1.4, 0.24, false, false));
    // Rolled vinyl side drape along upper rim
    const drape = cylMesh(tracker, 0.052, 0.052, 1.65, 8, valanceMat, side * 0.63, 1.7, 0.14, false, false);
    drape.rotation.x = Math.PI / 2;
    chassis.add(drape);
    // Dark piped edge molding & lower side valance lip running cleanly along canopy rim
    chassis.add(boxMesh(tracker, 0.035, 0.032, 1.98, pipingMat, side * 0.665, 1.69, 0.16, false, false));
    chassis.add(boxMesh(tracker, 0.045, 0.068, 0.6, valanceMat, side * 0.662, 1.09, 0.94, false, false));
    chassis.add(boxMesh(tracker, 0.048, 0.026, 0.61, pipingMat, side * 0.665, 1.048, 0.94, false, false));
    // Curved rear side panel closing the passenger bench sides slightly (UV-aligned to rear canopy bay)
    const sidePanelGeo = tracker.geo(new THREE.BoxGeometry(0.06, 0.66, 0.56));
    const spPos = sidePanelGeo.attributes.position;
    const spUvs = new Float32Array(spPos.count * 2);
    for (let i = 0; i < spPos.count; i += 1) {
      const worldZ = spPos.getZ(i) + 0.94;
      spUvs[i * 2] = clamp((worldZ - hoodZMin) / hoodZSpan, 0, 1);
      spUvs[i * 2 + 1] = clamp((spPos.getY(i) + 0.33) / 0.66, 0, 1) * 0.72;
    }
    sidePanelGeo.setAttribute('uv', new THREE.BufferAttribute(spUvs, 2));
    const sidePanel = setShadow(new THREE.Mesh(sidePanelGeo, canopyMat), false, true);
    sidePanel.position.set(side * 0.63, 1.39, 0.94);
    chassis.add(sidePanel);
    // Dark recessed interior side lining so passengers sit inside natural canopy shade
    chassis.add(boxMesh(tracker, 0.02, 0.62, 0.54, cabinShadowMat, side * 0.59, 1.38, 0.94, false, false));
    // Tiny black stalk side mirrors sticking out both front corners
    chassis.add(boxMesh(tracker, 0.22, 0.025, 0.025, blackMetal, side * 0.7, 1.48, -0.84, false, false));
    chassis.add(boxMesh(tracker, 0.04, 0.14, 0.09, blackMetal, side * 0.82, 1.5, -0.84, false, false));
  }

  // Curved front windshield frame + glass + single tiny wiper
  const wsFrame = boxMesh(tracker, 1.24, 0.62, 0.06, blackMetal, 0, 1.38, -0.94, false, false);
  wsFrame.rotation.x = 0.24;
  chassis.add(wsFrame);
  const wsGlass = boxMesh(tracker, 1.1, 0.48, 0.04, glassMat, 0, 1.38, -0.97, false, false);
  wsGlass.rotation.x = 0.24;
  chassis.add(wsGlass);
  const wiper = boxMesh(tracker, 0.022, 0.34, 0.025, blackMetal, 0.04, 1.32, -1.0, false, false);
  wiper.rotation.set(0.24, 0, 0.45);
  chassis.add(wiper);

  // Dark rectangular rear window inset with thick black rubber gasket
  chassis.add(boxMesh(tracker, 0.64, 0.38, 0.05, blackMetal, 0, 1.42, 1.24, false, false));
  chassis.add(boxMesh(tracker, 0.54, 0.28, 0.04, glassMat, 0, 1.42, 1.26, false, false));

  // Deep interior cabin shadow backing + inner ceiling shadow + red vinyl seats + handlebars
  chassis.add(boxMesh(tracker, 1.16, 0.72, 0.06, cabinShadowMat, 0, 1.28, 1.07, false, false));
  chassis.add(boxMesh(tracker, 1.14, 0.04, 1.78, cabinShadowMat, 0, 1.72, 0.16, false, false));
  chassis.add(boxMesh(tracker, 1.1, 0.14, 0.42, seatMat, 0, 0.72, 0.74, false, false));
  chassis.add(boxMesh(tracker, 1.1, 0.42, 0.12, seatMat, 0, 0.96, 0.96, false, false));
  chassis.add(boxMesh(tracker, 0.44, 0.1, 0.32, seatMat, 0, 0.66, -0.26, false, false));
  chassis.add(boxMesh(tracker, 0.62, 0.035, 0.035, blackMetal, 0, 1.06, -0.74, false, false));

  // Rounded driver silhouette up front
  const driver = new THREE.Group();
  driver.position.set(0, 0.74, -0.28);
  const dTorsoGeo = tracker.geo(new THREE.CapsuleGeometry(0.125, 0.22, 4, 10));
  dTorsoGeo.scale(1.12, 1.0, 0.76);
  const dTorso = setShadow(new THREE.Mesh(dTorsoGeo, driverShirtMat), false, false);
  dTorso.position.set(0, 0.28, 0);
  driver.add(dTorso);
  const dHead = setShadow(new THREE.Mesh(tracker.geo(new THREE.SphereGeometry(0.095, 10, 8)), skinMat), false, false);
  dHead.position.set(0, 0.6, -0.02);
  driver.add(dHead);
  const dHair = setShadow(new THREE.Mesh(tracker.geo(new THREE.SphereGeometry(0.101, 10, 6, 0, TWO_PI, 0, Math.PI * 0.56)), hairMat), false, false);
  dHair.position.set(0, 0.615, -0.01);
  driver.add(dHair);
  for (const sx of [-0.17, 0.17]) {
    const arm = addLimbSegment(
      tracker,
      driver,
      new THREE.Vector3(sx, 0.42, -0.02),
      new THREE.Vector3(sx * 1.15, 0.32, -0.44),
      0.044,
      0.034,
      driverShirtMat,
      6,
      false,
    );
    driver.add(arm);
  }
  chassis.add(driver);

  // Naturalized dark-shaded passenger silhouettes tucked inside cabin shadow (two curved shoulders/heads)
  if (def.hasPassenger !== false) {
    const pShouldersGeo = tracker.geo(new THREE.CapsuleGeometry(0.105, 0.18, 4, 10));
    pShouldersGeo.rotateZ(Math.PI / 2);
    pShouldersGeo.scale(1.0, 0.68, 0.78);

    const pax = new THREE.Group();
    pax.position.set(-0.23, 0.79, 0.66);
    const pTorsoGeo = tracker.geo(new THREE.CapsuleGeometry(0.118, 0.18, 4, 10));
    pTorsoGeo.scale(1.08, 1.0, 0.76);
    const pTorso = setShadow(new THREE.Mesh(pTorsoGeo, passengerKurtaMat), false, false);
    pTorso.position.set(0, 0.25, 0);
    pTorso.rotation.x = 0.08;
    pax.add(pTorso);
    const pShoulders = setShadow(new THREE.Mesh(pShouldersGeo, passengerKurtaMat), false, false);
    pShoulders.position.set(0, 0.39, 0.01);
    pax.add(pShoulders);
    pax.add(boxMesh(tracker, 0.26, 0.14, 0.3, passengerClothMat, 0, 0.04, -0.14, false, false));
    pax.add(cylMesh(tracker, 0.038, 0.046, 0.08, 8, paxSkinMat, 0, 0.46, 0, false, false));
    const pHead = setShadow(new THREE.Mesh(tracker.geo(new THREE.SphereGeometry(0.086, 10, 8)), paxSkinMat), false, false);
    pHead.position.set(0.01, 0.545, -0.01);
    pax.add(pHead);
    const pHair = setShadow(new THREE.Mesh(tracker.geo(new THREE.SphereGeometry(0.092, 10, 6, 0, TWO_PI, 0, Math.PI * 0.62)), hairMat), false, false);
    pHair.position.set(0.01, 0.56, 0);
    pax.add(pHair);
    chassis.add(pax);

    // Secondary muted shadowed passenger silhouette opposite side (warm dark shawl, no bright teal blob)
    const pax2 = new THREE.Group();
    pax2.position.set(0.24, 0.79, 0.72);
    const p2Torso = setShadow(new THREE.Mesh(pTorsoGeo, passengerShawlMat), false, false);
    p2Torso.position.set(0, 0.23, 0);
    p2Torso.rotation.x = 0.1;
    pax2.add(p2Torso);
    const p2Shoulders = setShadow(new THREE.Mesh(pShouldersGeo, passengerShawlMat), false, false);
    p2Shoulders.position.set(0, 0.36, 0.01);
    p2Shoulders.scale.set(0.92, 0.92, 0.92);
    pax2.add(p2Shoulders);
    pax2.add(cylMesh(tracker, 0.036, 0.044, 0.075, 8, paxSkinMat, -0.01, 0.43, 0, false, false));
    const p2Head = setShadow(new THREE.Mesh(tracker.geo(new THREE.SphereGeometry(0.082, 10, 8)), paxSkinMat), false, false);
    p2Head.position.set(-0.015, 0.515, 0);
    pax2.add(p2Head);
    const p2Hair = setShadow(new THREE.Mesh(tracker.geo(new THREE.SphereGeometry(0.088, 10, 6, 0, TWO_PI, 0, Math.PI * 0.66)), hairMat), false, false);
    p2Hair.position.set(-0.015, 0.528, 0.01);
    pax2.add(p2Hair);
    chassis.add(pax2);
  }

  // Merge static same-material / PBR-band chassis meshes
  mergeByMaterial(chassis, new Set(), tracker);

  ctxOut.bounds = { width: 1.66, height: 1.89, length: 2.74 };
  ctxOut.bobAmp = 0.022;
  ctxOut.bobFreq = 10.5;
  ctxOut.rollAmp = 0.02;
}

// ---------------------------------------------------------------------------
// 3. Kanpur Electric E-Rickshaw (Tuktuk)
// ---------------------------------------------------------------------------

function buildERickshaw(tracker, def, _assets, ctxOut) {
  const { group, chassis, wheels, brakeMats } = ctxOut;
  const rWheel = 0.26;
  const plateText = def.plate ?? 'UP 78 ER 3095';

  const colorways = {
    teal: { primary: 0x0d9488, bannerBg: '#0f766e', accent: '#fde047' },
    blue: { primary: 0x2563eb, bannerBg: '#1d4ed8', accent: '#facc15' },
    saffron: { primary: 0xea580c, bannerBg: '#c2410c', accent: '#fef08a' },
  };
  const cw = colorways[def.palette ?? def.variant] ?? colorways.teal;

  const bodyMat = stdMat(tracker, { color: cw.primary, roughness: 0.42, metalness: 0.22 });
  const whiteMat = stdMat(tracker, { color: 0xf1f5f9, roughness: 0.46, metalness: 0.1 });
  const railMat = stdMat(tracker, { color: 0xcbd5e1, roughness: 0.26, metalness: 0.78 });
  const darkMetal = stdMat(tracker, { color: 0x1e293b, roughness: 0.62, metalness: 0.4 });
  const glassMat = stdMat(tracker, { color: 0x263845, roughness: 0.14, metalness: 0.5 });
  const benchMat = stdMat(tracker, { color: 0x1e3a8a, roughness: 0.8 });

  const erikAtlas = createDecalAtlas(
    tracker,
    512,
    256,
    [
      {
        key: 'header',
        x: 0,
        y: 0,
        w: 512,
        h: 112,
        draw: (c, x, y, w, h) =>
          drawBannerToCtx(c, x, y, w, h, {
            bg: cw.bannerBg,
            fg: cw.accent,
            border: '#ffffff',
            mainText: 'कानपुर ई-रिक्शा',
            fontSize: 52,
          }),
      },
      {
        key: 'plate',
        x: 0,
        y: 128,
        w: 256,
        h: 80,
        draw: (c, x, y, w, h) => drawPlateToCtx(c, x, y, w, h, plateText, 'commercial'),
      },
    ],
    { roughness: 0.44, metalness: 0.08 },
  );

  // 3 thin spoked wheels grounded at y = 0.26
  group.add(buildWheel(tracker, wheels, { radius: rWheel, width: 0.09, x: 0, z: -1.12, rimColor: 0xe2e8f0, hubColor: 0x334155, segments: 16, spoked: true }));
  group.add(buildWheel(tracker, wheels, { radius: rWheel, width: 0.095, x: -0.56, z: 0.88, rimColor: 0xe2e8f0, hubColor: 0x334155, segments: 16, spoked: true }));
  group.add(buildWheel(tracker, wheels, { radius: rWheel, width: 0.095, x: 0.56, z: 0.88, rimColor: 0xe2e8f0, hubColor: 0x334155, segments: 16, spoked: true }));

  // Front fork + painted mudguard fender
  chassis.add(cylMesh(tracker, 0.022, 0.022, 0.58, 8, darkMetal, -0.075, 0.52, -1.08, false, false));
  chassis.add(cylMesh(tracker, 0.022, 0.022, 0.58, 8, darkMetal, 0.075, 0.52, -1.08, false, false));
  const fGuard = tracker.geo(new THREE.CylinderGeometry(0.295, 0.295, 0.13, 12, 1, true, 0, Math.PI));
  fGuard.rotateZ(Math.PI / 2);
  fGuard.rotateX(-0.2);
  const fGuardMesh = new THREE.Mesh(fGuard, bodyMat);
  fGuardMesh.position.set(0, rWheel + 0.02, -1.12);
  chassis.add(fGuardMesh);

  // Chassis base deck + rear battery box
  chassis.add(boxMesh(tracker, 1.24, 0.12, 2.24, darkMetal, 0, 0.4, 0.18, false, true));
  chassis.add(boxMesh(tracker, 1.04, 0.22, 0.72, darkMetal, 0, 0.54, 0.88, false, false));

  // Front apron cowl (teal/white open-frame look)
  chassis.add(boxMesh(tracker, 1.02, 0.62, 0.44, bodyMat, 0, 0.74, -0.94, true, true));
  chassis.add(boxMesh(tracker, 1.04, 0.18, 0.46, whiteMat, 0, 0.56, -0.94, false, true));
  // Front tubular guard bar
  chassis.add(boxMesh(tracker, 1.18, 0.055, 0.055, railMat, 0, 0.46, -1.24, false, false));
  addPlate(tracker, chassis, plateText, 'commercial', 0.44, 0.12, 0, 0.58, -1.18, Math.PI, 0, { atlas: erikAtlas, key: 'plate' });

  // Headlight + dual blinkers + handlebars (shared lamp emissive atlas)
  const hlGeo = tracker.geo(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 12));
  hlGeo.rotateX(Math.PI / 2);
  chassis.add(makeLampMesh(tracker, hlGeo, 2, 0, 0.82, -1.17));
  for (const sx of [-0.36, 0.36]) {
    chassis.add(makeLampMesh(tracker, tracker.geo(new THREE.BoxGeometry(0.1, 0.065, 0.05)), 1, sx, 0.84, -1.17));
  }
  chassis.add(boxMesh(tracker, 0.58, 0.03, 0.03, darkMetal, 0, 1.08, -0.68, false, false));

  // Open passenger lower side skirts & facing benches
  for (const side of [-1, 1]) {
    chassis.add(boxMesh(tracker, 0.08, 0.34, 1.24, bodyMat, side * 0.6, 0.62, 0.68, false, true));
    chassis.add(boxMesh(tracker, 0.09, 0.09, 1.24, whiteMat, side * 0.6, 0.48, 0.68, false, false));
    // Side-facing padded bench cushion + backrest
    chassis.add(boxMesh(tracker, 0.32, 0.1, 1.06, benchMat, side * 0.42, 0.72, 0.68, false, false));
    chassis.add(boxMesh(tracker, 0.08, 0.34, 1.06, benchMat, side * 0.55, 0.94, 0.68, false, false));
    // Outer metal safety rail
    chassis.add(boxMesh(tracker, 0.03, 0.03, 1.18, railMat, side * 0.64, 1.16, 0.68, false, false));
  }
  // Rear lower panel & step bumper
  chassis.add(boxMesh(tracker, 1.24, 0.42, 0.08, bodyMat, 0, 0.66, 1.28, false, true));
  chassis.add(boxMesh(tracker, 1.26, 0.08, 0.08, whiteMat, 0, 0.48, 1.28, false, false));
  chassis.add(boxMesh(tracker, 1.2, 0.055, 0.18, darkMetal, 0, 0.36, 1.38, false, false));
  addTailLightCluster(tracker, chassis, brakeMats, -0.48, 0.64, 1.33, 0.8);
  addTailLightCluster(tracker, chassis, brakeMats, 0.48, 0.64, 1.33, 0.8);
  addPlate(tracker, chassis, plateText, 'commercial', 0.44, 0.12, 0, 0.56, 1.33, 0, 0, { atlas: erikAtlas, key: 'plate' });

  // 6 tubular vertical roof stanchions (open airy silhouette!)
  const poleZ = [-0.88, 0.18, 1.22];
  for (const side of [-1, 1]) {
    for (const pz of poleZ) {
      const hPole = pz < -0.5 ? 0.9 : 1.06;
      const yMid = pz < -0.5 ? 1.44 : 1.34;
      chassis.add(cylMesh(tracker, 0.022, 0.022, hPole, 8, railMat, side * 0.58, yMid, pz, false, false));
    }
  }

  // Open rectangular windshield
  chassis.add(boxMesh(tracker, 1.14, 0.66, 0.05, darkMetal, 0, 1.42, -0.94, false, false));
  chassis.add(boxMesh(tracker, 1.04, 0.56, 0.04, glassMat, 0, 1.42, -0.96, false, false));

  // Flat-arched bright canopy roof
  chassis.add(boxMesh(tracker, 1.28, 0.1, 2.34, whiteMat, 0, 1.88, 0.18, true, true));
  chassis.add(boxMesh(tracker, 1.22, 0.06, 2.26, bodyMat, 0, 1.94, 0.18, false, true));

  // Tubular roof luggage rails around canopy perimeter
  for (const side of [-1, 1]) {
    const sideRail = cylMesh(tracker, 0.018, 0.018, 2.18, 6, railMat, side * 0.58, 2.0, 0.18, false, false);
    sideRail.rotation.x = Math.PI / 2;
    chassis.add(sideRail);
    chassis.add(cylMesh(tracker, 0.018, 0.018, 0.1, 6, railMat, side * 0.58, 1.96, -0.82, false, false));
    chassis.add(cylMesh(tracker, 0.018, 0.018, 0.1, 6, railMat, side * 0.58, 1.96, 1.18, false, false));
  }
  const frontRail = cylMesh(tracker, 0.018, 0.018, 1.16, 6, railMat, 0, 2.0, -0.88, false, false);
  frontRail.rotation.z = Math.PI / 2;
  const backRail = cylMesh(tracker, 0.018, 0.018, 1.16, 6, railMat, 0, 2.0, 1.24, false, false);
  backRail.rotation.z = Math.PI / 2;
  chassis.add(frontRail, backRail);

  // "कानपुर ई-रिक्शा" crisp header strip on BOTH front & rear brows (in erikAtlas)
  const frontHeaderGeo = tracker.geo(new THREE.PlaneGeometry(1.18, 0.24));
  erikAtlas.mapUV(frontHeaderGeo, 'header');
  const frontHeader = new THREE.Mesh(frontHeaderGeo, erikAtlas.mat);
  frontHeader.position.set(0, 1.84, -1.015);
  frontHeader.rotation.y = Math.PI;
  const rearHeaderGeo = tracker.geo(new THREE.PlaneGeometry(1.18, 0.24));
  erikAtlas.mapUV(rearHeaderGeo, 'header');
  const rearHeader = new THREE.Mesh(rearHeaderGeo, erikAtlas.mat);
  rearHeader.position.set(0, 1.84, 1.375);
  chassis.add(frontHeader, rearHeader);

  // Driver & side passenger silhouettes
  const skinMat = stdMat(tracker, { color: 0x8d5b3c, roughness: 0.78 });
  const hairMat = stdMat(tracker, { color: 0x1c1917, roughness: 0.9 });
  const driverMat = stdMat(tracker, { color: 0x3b82f6, roughness: 0.85 });
  const paxMatA = stdMat(tracker, { color: 0xf97316, roughness: 0.85 });
  const paxMatB = stdMat(tracker, { color: 0xec4899, roughness: 0.85 });

  // Driver
  chassis.add(boxMesh(tracker, 0.3, 0.42, 0.22, driverMat, 0, 1.0, -0.34, false, false));
  chassis.add(cylMesh(tracker, 0.095, 0.095, 0.19, 8, skinMat, 0, 1.32, -0.34, false, false));
  chassis.add(cylMesh(tracker, 0.102, 0.102, 0.08, 8, hairMat, 0, 1.4, -0.33, false, false));
  // Side bench passengers
  if (def.hasPassenger !== false) {
    chassis.add(boxMesh(tracker, 0.22, 0.4, 0.28, paxMatA, -0.36, 1.0, 0.56, false, false));
    chassis.add(cylMesh(tracker, 0.09, 0.09, 0.18, 8, skinMat, -0.36, 1.3, 0.56, false, false));
    chassis.add(boxMesh(tracker, 0.22, 0.4, 0.28, paxMatB, 0.36, 1.0, 0.82, false, false));
    chassis.add(cylMesh(tracker, 0.09, 0.09, 0.18, 8, skinMat, 0.36, 1.3, 0.82, false, false));
  }

  mergeByMaterial(chassis, new Set(), tracker);

  ctxOut.bounds = { width: 1.34, height: 2.02, length: 2.86 };
  ctxOut.bobAmp = 0.018;
  ctxOut.bobFreq = 9.4;
  ctxOut.rollAmp = 0.016;
}

// ---------------------------------------------------------------------------
// 4. Maroon-and-Cream UP Roadways / Kanpur City Bus
// ---------------------------------------------------------------------------

function buildBus(tracker, def, _assets, ctxOut) {
  const { group, chassis, wheels, brakeMats } = ctxOut;
  const rWheel = 0.52;
  const plateText = def.plate ?? 'UP 78 T 7704';
  const routeText = def.route ?? 'कानपुर • घंटा घर';

  const maroonMat = stdMat(tracker, { color: 0x7a1c22, roughness: 0.44, metalness: 0.16 });
  const creamMat = stdMat(tracker, { color: 0xf0e8d4, roughness: 0.52, metalness: 0.08 });
  const saffronStripe = stdMat(tracker, { color: 0xe69f28, roughness: 0.45, metalness: 0.15 });
  const darkMetal = stdMat(tracker, { color: 0x1e2024, roughness: 0.72, metalness: 0.36 });
  const silverMat = stdMat(tracker, { color: 0xc8cdd4, roughness: 0.28, metalness: 0.72 });
  const glassMat = stdMat(tracker, { color: 0x16222c, roughness: 0.12, metalness: 0.62 });
  const bundleMat = stdMat(tracker, { color: 0x785d3c, roughness: 0.92 });
  const bundleMat2 = stdMat(tracker, { color: 0x3b4d3e, roughness: 0.9 });

  // 6 heavy grounded wheels (single front, dual rear spinning as 4 wheel groups)
  group.add(buildWheel(tracker, wheels, { radius: rWheel, width: 0.3, x: -1.12, z: -3.1, rimColor: 0x7a1c22, hubColor: 0xf0e8d4 }));
  group.add(buildWheel(tracker, wheels, { radius: rWheel, width: 0.3, x: 1.12, z: -3.1, rimColor: 0x7a1c22, hubColor: 0xf0e8d4 }));
  group.add(buildWheel(tracker, wheels, { radius: rWheel, width: 0.26, x: -1.06, z: 2.8, dualOffsetX: 0.28, rimColor: 0x7a1c22, hubColor: 0xf0e8d4 }));
  group.add(buildWheel(tracker, wheels, { radius: rWheel, width: 0.26, x: 1.06, z: 2.8, dualOffsetX: 0.28, rimColor: 0x7a1c22, hubColor: 0xf0e8d4 }));

  // Axles (merged straight into chassis PBR bucket to save a draw call)
  const fAxle = cylMesh(tracker, 0.07, 0.07, 2.2, 8, darkMetal, 0, rWheel, -3.1, false, false);
  fAxle.rotation.z = Math.PI / 2;
  const rAxle = cylMesh(tracker, 0.085, 0.085, 2.3, 8, darkMetal, 0, rWheel, 2.8, false, false);
  rAxle.rotation.z = Math.PI / 2;
  chassis.add(fAxle, rAxle);

  // Main body hull: lower maroon skirt, cream waist, upper maroon roof cap
  const L = 9.6;
  const W = 2.54;
  chassis.add(boxMesh(tracker, W - 0.1, 0.26, L - 0.2, darkMetal, 0, 0.62, 0, false, true)); // underbody chassis
  chassis.add(boxMesh(tracker, W, 1.06, L, maroonMat, 0, 1.26, 0, true, true)); // lower maroon body
  chassis.add(boxMesh(tracker, W + 0.04, 0.1, L + 0.04, saffronStripe, 0, 1.72, 0, false, true)); // golden belt stripe
  chassis.add(boxMesh(tracker, W, 1.02, L, creamMat, 0, 2.28, 0, true, true)); // cream window belt
  chassis.add(boxMesh(tracker, W - 0.08, 0.34, L - 0.12, maroonMat, 0, 2.94, 0, true, true)); // upper maroon crown
  chassis.add(boxMesh(tracker, W - 0.28, 0.12, L - 0.36, creamMat, 0, 3.14, 0, false, true)); // cream roof deck

  // Gently rounded front brow bevel (kept above destination board so text stays crisp)
  const brow = cylMesh(tracker, 0.2, 0.2, W - 0.14, 12, maroonMat, 0, 2.98, -L / 2 + 0.22, false, true);
  brow.rotation.z = Math.PI / 2;
  chassis.add(brow);

  // Large continuous tinted side passenger windows with silver aluminum mullions
  const winLen = 7.75;
  for (const side of [-1, 1]) {
    chassis.add(boxMesh(tracker, 0.04, 0.84, winLen, glassMat, side * (W / 2 + 0.01), 2.28, 0.3, false, false));
    // Silver horizontal top & bottom frames + vertical mullions
    chassis.add(boxMesh(tracker, 0.055, 0.05, winLen + 0.06, silverMat, side * (W / 2 + 0.015), 2.7, 0.3, false, false));
    chassis.add(boxMesh(tracker, 0.055, 0.05, winLen + 0.06, silverMat, side * (W / 2 + 0.015), 1.86, 0.3, false, false));
    for (let i = 0; i <= 6; i += 1) {
      const mz = -3.55 + (i * winLen) / 6;
      chassis.add(boxMesh(tracker, 0.06, 0.88, 0.085, silverMat, side * (W / 2 + 0.016), 2.28, mz, false, false));
    }
    // Dark molded wheel arch fender flares
    chassis.add(boxMesh(tracker, 0.12, 0.56, 1.32, darkMetal, side * (W / 2 + 0.02), 0.78, -3.1, false, true));
    chassis.add(boxMesh(tracker, 0.12, 0.56, 1.38, darkMetal, side * (W / 2 + 0.02), 0.78, 2.8, false, true));
    // Passenger folding door recess on left (curb) side (-X)
    if (side === -1) {
      chassis.add(boxMesh(tracker, 0.06, 1.98, 0.92, darkMetal, -W / 2 - 0.015, 1.7, -4.08, false, false));
      chassis.add(boxMesh(tracker, 0.07, 1.24, 0.78, glassMat, -W / 2 - 0.02, 2.04, -4.08, false, false));
      chassis.add(boxMesh(tracker, 0.08, 1.98, 0.04, silverMat, -W / 2 - 0.022, 1.7, -4.08, false, false));
    }
  }

  // Front panoramic split windshield, wipers, mirrors, grille, dual headlights
  chassis.add(boxMesh(tracker, 2.26, 0.9, 0.06, glassMat, 0, 2.22, -L / 2 - 0.01, false, false));
  chassis.add(boxMesh(tracker, 0.07, 0.92, 0.08, silverMat, 0, 2.22, -L / 2 - 0.02, false, false));
  for (const sx of [-0.55, 0.55]) {
    const wiper = boxMesh(tracker, 0.03, 0.52, 0.03, darkMetal, sx, 2.02, -L / 2 - 0.04, false, false);
    wiper.rotation.z = -0.35;
    chassis.add(wiper);
  }
  // Wing mirrors
  for (const side of [-1, 1]) {
    chassis.add(boxMesh(tracker, 0.36, 0.035, 0.035, darkMetal, side * 1.4, 2.52, -L / 2 + 0.14, false, false));
    chassis.add(boxMesh(tracker, 0.08, 0.38, 0.18, darkMetal, side * 1.54, 2.34, -L / 2 + 0.14, false, false));
  }
  // Front radiator grille & dual headlights (shared lamp emissive atlas)
  chassis.add(boxMesh(tracker, 1.24, 0.42, 0.06, darkMetal, 0, 1.12, -L / 2 - 0.02, false, false));
  for (let i = 0; i < 4; i += 1) {
    chassis.add(boxMesh(tracker, 1.14, 0.035, 0.07, silverMat, 0, 0.98 + i * 0.095, -L / 2 - 0.025, false, false));
  }
  for (const sx of [-0.94, 0.94]) {
    chassis.add(boxMesh(tracker, 0.34, 0.18, 0.06, silverMat, sx, 1.14, -L / 2 - 0.02, false, false));
    chassis.add(makeLampMesh(tracker, tracker.geo(new THREE.BoxGeometry(0.26, 0.12, 0.05)), 0, sx, 1.14, -L / 2 - 0.035));
    chassis.add(makeLampMesh(tracker, tracker.geo(new THREE.BoxGeometry(0.18, 0.08, 0.05)), 1, sx, 1.36, -L / 2 - 0.03));
  }
  chassis.add(boxMesh(tracker, W + 0.08, 0.26, 0.2, darkMetal, 0, 0.72, -L / 2 - 0.04, false, true));
  addPlate(tracker, chassis, plateText, 'commercial', 0.6, 0.16, 0, 0.72, -L / 2 - 0.15, Math.PI);

  // Rear face: inset dark window, destination board, twin red tail-lights & bumper
  chassis.add(boxMesh(tracker, 1.94, 0.78, 0.06, glassMat, 0, 2.28, L / 2 + 0.01, false, false));
  chassis.add(boxMesh(tracker, W + 0.08, 0.26, 0.18, darkMetal, 0, 0.72, L / 2 + 0.04, false, true));
  addTailLightCluster(tracker, chassis, brakeMats, -1.0, 1.02, L / 2 + 0.03, 1.1);
  addTailLightCluster(tracker, chassis, brakeMats, 1.0, 1.02, L / 2 + 0.03, 1.1);
  addPlate(tracker, chassis, plateText, 'commercial', 0.6, 0.16, 0, 0.72, L / 2 + 0.14, 0);

  // Glowing destination boards on BOTH front & rear headers ("कानपुर • घंटा घर")
  const destTex = createBannerTexture(tracker, {
    width: 512,
    height: 96,
    bg: '#17171a',
    fg: '#fbbf24',
    border: '#7a1c22',
    mainText: routeText,
    fontSize: 48,
  });
  const destMat = stdMat(tracker, {
    map: destTex,
    emissive: 0xf59e0b,
    emissiveMap: destTex,
    emissiveIntensity: 0.45,
    roughness: 0.35,
  });
  const frontDest = new THREE.Mesh(tracker.geo(new THREE.PlaneGeometry(1.94, 0.28)), destMat);
  frontDest.position.set(0, 2.86, -L / 2 - 0.015);
  frontDest.rotation.y = Math.PI;
  const rearDest = new THREE.Mesh(tracker.geo(new THREE.PlaneGeometry(1.94, 0.28)), destMat);
  rearDest.position.set(0, 2.86, L / 2 + 0.015);
  chassis.add(frontDest, rearDest);

  // Roof luggage rack + optional tied canvas bundles
  const rackY = 3.28;
  for (const side of [-1, 1]) {
    chassis.add(boxMesh(tracker, 0.045, 0.18, 6.2, silverMat, side * 1.04, rackY, 0.7, false, false));
  }
  chassis.add(boxMesh(tracker, 2.12, 0.18, 0.045, silverMat, 0, rackY, -2.4, false, false));
  chassis.add(boxMesh(tracker, 2.12, 0.18, 0.045, silverMat, 0, rackY, 3.8, false, false));
  for (let i = 0; i < 6; i += 1) {
    chassis.add(boxMesh(tracker, 2.08, 0.035, 0.06, darkMetal, 0, 3.21, -2.0 + i * 1.08, false, false));
  }
  if (def.hasLuggage !== false) {
    chassis.add(boxMesh(tracker, 1.35, 0.28, 1.15, bundleMat, -0.22, 3.36, 1.65, false, true));
    chassis.add(boxMesh(tracker, 1.05, 0.24, 0.85, bundleMat2, 0.34, 3.34, -0.35, false, true));
    chassis.add(boxMesh(tracker, 0.88, 0.22, 0.9, bundleMat, -0.35, 3.33, 2.95, false, true));
  }

  mergeByMaterial(chassis, new Set(), tracker);

  ctxOut.bounds = { width: 2.66, height: 3.52, length: 9.9 };
  ctxOut.bobAmp = 0.012;
  ctxOut.bobFreq = 5.4;
  ctxOut.rollAmp = 0.009;
}

// ---------------------------------------------------------------------------
// 5. Shohda Bike — Tez Bike Wale Shohde + Built-in Zig-Zag Weaving AI
// ---------------------------------------------------------------------------

function buildShohda(tracker, def, _assets, ctxOut) {
  const { group, chassis, wheels, brakeMats } = ctxOut;
  const rWheel = 0.31;
  const plateText = def.plate ?? 'UP 78 SH 9901';

  const colorways = {
    neon_red: { body: 0xef4444, accent: 0xfacc15, jacket: 0x18181b, scarf: 0xfacc15, rim: 0xef4444 },
    lime: { body: 0x84cc16, accent: 0x111827, jacket: 0x1e293b, scarf: 0xf97316, rim: 0x84cc16 },
    purple: { body: 0xa855f7, accent: 0x22d3ee, jacket: 0x3b0764, scarf: 0x22d3ee, rim: 0x22d3ee },
  };
  const cw = colorways[def.colorway ?? def.variant] ?? seededPick(Object.values(colorways), def.seed ?? 0, 0);

  const bodyMat = stdMat(tracker, { color: cw.body, roughness: 0.28, metalness: 0.38 });
  const accentMat = stdMat(tracker, { color: cw.accent, roughness: 0.32, metalness: 0.32 });
  const darkMetal = stdMat(tracker, { color: 0x18181b, roughness: 0.62, metalness: 0.45 });
  const chromeMat = stdMat(tracker, { color: 0xd9dde2, roughness: 0.2, metalness: 0.88 });
  const seatMat = stdMat(tracker, { color: 0x27272a, roughness: 0.88 });
  const headlightMat = stdMat(tracker, {
    color: 0xf0f9ff,
    emissive: 0xbae6fd,
    emissiveIntensity: 1.9,
    roughness: 0.14,
  });
  const tailMat = stdMat(tracker, {
    color: 0xef4444,
    emissive: 0xff2222,
    emissiveIntensity: 1.35,
    roughness: 0.2,
  });
  brakeMats.push(tailMat);

  // Sporty alloy wheels grounded strictly at y = 0.31
  group.add(buildWheel(tracker, wheels, { radius: rWheel, width: 0.11, x: 0, z: -0.74, rimColor: cw.rim, hubColor: 0x18181b, segments: 18, spoked: true }));
  group.add(buildWheel(tracker, wheels, { radius: rWheel, width: 0.135, x: 0, z: 0.72, rimColor: cw.rim, hubColor: 0x18181b, segments: 18, spoked: true }));

  // Frame, forks, engine block & upswept exhaust muffler
  const fForkL = cylMesh(tracker, 0.02, 0.022, 0.62, 8, chromeMat, -0.095, 0.54, -0.62, false, false);
  fForkL.rotation.x = 0.34;
  const fForkR = cylMesh(tracker, 0.02, 0.022, 0.62, 8, chromeMat, 0.095, 0.54, -0.62, false, false);
  fForkR.rotation.x = 0.34;
  chassis.add(fForkL, fForkR);

  // Engine, tank, belly pan & cowl (cast shadow on primary bike mass only)
  chassis.add(boxMesh(tracker, 0.24, 0.34, 0.44, darkMetal, 0, 0.44, -0.02, true, true)); // engine
  chassis.add(boxMesh(tracker, 0.1, 0.12, 0.48, darkMetal, 0, 0.34, 0.42, false, true)); // swingarm
  // Aggressive sculpted tank & racing stripe
  const tank = boxMesh(tracker, 0.36, 0.28, 0.58, bodyMat, 0, 0.78, -0.18, true, true);
  tank.rotation.x = 0.16;
  chassis.add(tank);
  chassis.add(boxMesh(tracker, 0.14, 0.295, 0.54, accentMat, 0, 0.79, -0.18, false, false).rotateX(0.16));
  // Lower fairing belly pan
  chassis.add(boxMesh(tracker, 0.3, 0.18, 0.52, bodyMat, 0, 0.34, -0.14, false, true));
  // Sharp sporty headlight cowl (-Z)
  const cowl = boxMesh(tracker, 0.3, 0.28, 0.32, bodyMat, 0, 0.86, -0.58, false, true);
  cowl.rotation.x = 0.28;
  chassis.add(cowl);
  chassis.add(boxMesh(tracker, 0.22, 0.14, 0.05, headlightMat, 0, 0.85, -0.74, false, false));
  // Clip-on handlebars
  chassis.add(boxMesh(tracker, 0.66, 0.032, 0.032, darkMetal, 0, 0.94, -0.46, false, false));
  // Stepped sporty seat & sharp twin tail cowl (+Z)
  chassis.add(boxMesh(tracker, 0.26, 0.09, 0.46, seatMat, 0, 0.72, 0.28, false, true));
  const tailCowl = boxMesh(tracker, 0.26, 0.16, 0.48, bodyMat, 0, 0.84, 0.68, false, true);
  tailCowl.rotation.x = -0.22;
  chassis.add(tailCowl);
  // Glowing red LED tail-light
  chassis.add(boxMesh(tracker, 0.2, 0.085, 0.05, tailMat, 0, 0.89, 0.92, false, false));
  // Upswept sport exhaust muffler with silver shield
  const muffler = cylMesh(tracker, 0.05, 0.062, 0.68, 10, darkMetal, 0.21, 0.52, 0.48, false, true);
  muffler.rotation.x = Math.PI * 0.42;
  chassis.add(muffler);
  const heatShield = cylMesh(tracker, 0.058, 0.068, 0.42, 8, chromeMat, 0.22, 0.53, 0.46, false, false);
  heatShield.rotation.x = Math.PI * 0.42;
  chassis.add(heatShield);
  // Rear tilted UP-78 plate
  addPlate(tracker, chassis, plateText, 'private', 0.26, 0.095, 0, 0.68, 0.94, 0, -0.28);

  // --- Leaning Young Rider (No helmet, spiky hair, shades, flapping scarf!) ---
  const skinMat = stdMat(tracker, { color: 0x936243, roughness: 0.76 });
  const jacketMat = stdMat(tracker, { color: cw.jacket, roughness: 0.7 });
  const jeansMat = stdMat(tracker, { color: 0x1e3a8a, roughness: 0.9 });
  const hairMat = stdMat(tracker, { color: 0x141416, roughness: 0.88 });
  const shadesMat = stdMat(tracker, { color: 0x09090b, roughness: 0.1, metalness: 0.85 });
  const scarfMat = stdMat(tracker, { color: cw.scarf, roughness: 0.84, side: THREE.DoubleSide });

  const rider = new THREE.Group();
  rider.position.set(0, 0.74, 0.16);
  // Torso leaning forward over tank
  const torso = new THREE.Group();
  torso.rotation.x = -0.38; // leans toward -Z!
  torso.add(boxMesh(tracker, 0.34, 0.46, 0.22, jacketMat, 0, 0.24, 0, true, true));
  torso.add(boxMesh(tracker, 0.08, 0.46, 0.23, accentMat, 0, 0.24, 0, false, false)); // racing stripe
  // Head (NO HELMET — comedic shohda flair!)
  torso.add(cylMesh(tracker, 0.105, 0.105, 0.2, 10, skinMat, 0, 0.6, -0.02, false, false));
  // Spiky swept hair
  torso.add(boxMesh(tracker, 0.22, 0.11, 0.23, hairMat, 0, 0.71, 0.01, false, false));
  const spike = boxMesh(tracker, 0.14, 0.1, 0.2, hairMat, 0, 0.76, -0.04, false, false);
  spike.rotation.x = 0.45;
  torso.add(spike);
  // Cool dark wrap sunglasses facing -Z
  torso.add(boxMesh(tracker, 0.2, 0.055, 0.06, shadesMat, 0, 0.61, -0.115, false, false));

  // Arms reaching clip-on bars
  for (const side of [-1, 1]) {
    const arm = cylMesh(tracker, 0.044, 0.044, 0.46, 6, jacketMat, side * 0.22, 0.36, -0.18, false, false);
    arm.rotation.x = Math.PI * 0.46;
    arm.rotation.z = side * -0.14;
    torso.add(arm);
  }
  rider.add(torso);

  // Flapping scarf trailing behind neck (animated in update — excluded from batching!)
  const scarfPivot = new THREE.Group();
  scarfPivot.position.set(0, 1.18, 0.04);
  const scarfSeg1 = boxMesh(tracker, 0.14, 0.03, 0.34, scarfMat, 0, 0, 0.18, false, false);
  const scarfSeg2 = boxMesh(tracker, 0.12, 0.026, 0.32, scarfMat, 0, 0.01, 0.46, false, false);
  scarfPivot.add(scarfSeg1, scarfSeg2);
  chassis.add(scarfPivot);

  // Legs gripping tank
  for (const side of [-1, 1]) {
    rider.add(boxMesh(tracker, 0.12, 0.34, 0.16, jeansMat, side * 0.2, 0.04, -0.14, false, false).rotateX(-0.5));
    rider.add(boxMesh(tracker, 0.1, 0.3, 0.12, jeansMat, side * 0.21, -0.18, 0.02, false, false).rotateX(0.35));
  }
  chassis.add(rider);

  // Batch static chassis & rider meshes while preserving animated scarfPivot / scarfSeg2
  mergeByMaterial(chassis, new Set([scarfPivot]), tracker);

  // Built-in zig-zag wrong-side AI state
  ctxOut.bounds = { width: 0.78, height: 1.54, length: 2.04 };
  ctxOut.bobAmp = 0.016;
  ctxOut.bobFreq = 13.5;
  ctxOut.rollAmp = 0.012;
  ctxOut.shohda = {
    scarfPivot,
    scarfSeg2,
    phase: def.weavePhase ?? ((def.seed ?? 0) * 1.37) % TWO_PI,
    freq: def.weaveFreq ?? 2.3,
    amp: def.weaveAmp ?? 2.4,
    baseX: typeof def.baseX === 'number' ? def.baseX : null,
    defaultHalfWidth: typeof def.roadHalfWidth === 'number' ? def.roadHalfWidth : 7.5,
    zigZagEnabled: def.zigZag !== false,
    lastX: null,
  };
}

// ---------------------------------------------------------------------------
// 6. UP Police / Kanpur Patrol Bike (White & Navy + Blinking Red/Blue Siren)
// ---------------------------------------------------------------------------

function buildPolice(tracker, def, assets, ctxOut) {
  const { group, chassis, wheels, brakeMats } = ctxOut;
  const rWheel = 0.32;
  const plateText = def.plate ?? 'UP 78 P 112';

  const whiteMat = stdMat(tracker, { color: 0xe7ebf0, roughness: 0.34, metalness: 0.14 });
  const navyMat = stdMat(tracker, { color: 0x162c63, roughness: 0.38, metalness: 0.22 });
  const redStripeMat = stdMat(tracker, { color: 0xc81e1e, roughness: 0.36, metalness: 0.18 });
  const darkMetal = stdMat(tracker, { color: 0x18181b, roughness: 0.62, metalness: 0.45 });
  const rubberTrimMat = stdMat(tracker, { color: 0x16181c, roughness: 0.88, metalness: 0.04 });
  const chromeMat = stdMat(tracker, { color: 0xd9dde2, roughness: 0.2, metalness: 0.88 });
  const glassMat = stdMat(tracker, { color: 0xcbd5e1, roughness: 0.14, metalness: 0.3, transparent: true, opacity: 0.56 });
  const seatMat = stdMat(tracker, { color: 0x1f2937, roughness: 0.88 });
  const khakiMat = stdMat(tracker, { color: 0x947c50, roughness: 0.86, metalness: 0.03 });
  const khakiSeamMat = stdMat(tracker, { color: 0x625030, roughness: 0.9, metalness: 0.02 });
  const khakiFlapMat = stdMat(tracker, { color: 0x7e6840, roughness: 0.88, metalness: 0.03 });
  const beltMat = stdMat(tracker, { color: 0x3b2a1a, roughness: 0.72, metalness: 0.15 });
  const brassMat = stdMat(tracker, { color: 0xd4a238, roughness: 0.28, metalness: 0.8 });
  const skinMat = stdMat(tracker, { color: 0x8d5b3c, roughness: 0.78 });
  const tailMat = stdMat(tracker, {
    color: 0xb91c1c,
    emissive: 0xef4444,
    emissiveIntensity: 0.85,
    roughness: 0.22,
  });
  brakeMats.push(tailMat);

  // Single packed decal atlas: side UP POLICE decal, officer POLICE back patch, rear pannier reflector tape & plate
  const policeAtlas = createDecalAtlas(
    tracker,
    512,
    256,
    [
      {
        key: 'sideDecal',
        x: 0,
        y: 0,
        w: 256,
        h: 128,
        draw: (c, x, y, w, h) => drawPoliceDecalToCtx(c, x, y, w, h),
      },
      {
        key: 'backPatch',
        x: 256,
        y: 0,
        w: 256,
        h: 128,
        draw: (c, x, y, w, h) => drawPoliceBackPatchToCtx(c, x, y, w, h),
      },
      {
        key: 'plate',
        x: 0,
        y: 128,
        w: 256,
        h: 80,
        draw: (c, x, y, w, h) => drawPlateToCtx(c, x, y, w, h, plateText, 'police'),
      },
      {
        key: 'reflector',
        x: 256,
        y: 128,
        w: 256,
        h: 80,
        draw: (c, x, y, w, h) => drawPannierReflectorToCtx(c, x, y, w, h),
      },
    ],
    { roughness: 0.4, metalness: 0.14 },
  );

  // Two sturdy patrol wheels grounded at y = 0.32
  group.add(buildWheel(tracker, wheels, { radius: rWheel, width: 0.125, x: 0, z: -0.78, rimColor: 0xe2e8f0, hubColor: 0x1e3a8a, segments: 18, spoked: true }));
  group.add(buildWheel(tracker, wheels, { radius: rWheel, width: 0.145, x: 0, z: 0.78, rimColor: 0xe2e8f0, hubColor: 0x1e3a8a, segments: 18, spoked: true }));

  // Telescopic forks & front mudguard
  const fForkL = cylMesh(tracker, 0.024, 0.026, 0.64, 8, chromeMat, -0.105, 0.56, -0.66, false, false);
  fForkL.rotation.x = 0.3;
  const fForkR = cylMesh(tracker, 0.024, 0.026, 0.64, 8, chromeMat, 0.105, 0.56, -0.66, false, false);
  fForkR.rotation.x = 0.3;
  chassis.add(fForkL, fForkR);
  chassis.add(boxMesh(tracker, 0.18, 0.08, 0.48, whiteMat, 0, 0.66, -0.78, false, true));

  // Engine, tank, white fairing & red/navy reflective decals (cast shadow on primary bike mass)
  chassis.add(boxMesh(tracker, 0.26, 0.36, 0.48, darkMetal, 0, 0.44, -0.02, true, true));
  chassis.add(boxMesh(tracker, 0.38, 0.3, 0.62, whiteMat, 0, 0.8, -0.2, true, true));
  chassis.add(boxMesh(tracker, 0.4, 0.08, 0.56, navyMat, 0, 0.86, -0.2, false, false));
  chassis.add(boxMesh(tracker, 0.405, 0.045, 0.56, redStripeMat, 0, 0.8, -0.2, false, false));

  // Front touring fairing, headlight, chrome crash guard & clear tall windshield
  chassis.add(boxMesh(tracker, 0.44, 0.34, 0.34, whiteMat, 0, 0.9, -0.62, false, true));
  chassis.add(boxMesh(tracker, 0.46, 0.07, 0.22, navyMat, 0, 0.96, -0.64, false, false));
  const hlGeo = tracker.geo(new THREE.CylinderGeometry(0.11, 0.11, 0.06, 14));
  hlGeo.rotateX(Math.PI / 2);
  chassis.add(makeLampMesh(tracker, hlGeo, 3, 0, 0.88, -0.8));
  const screen = boxMesh(tracker, 0.4, 0.38, 0.03, glassMat, 0, 1.24, -0.64, false, false);
  screen.rotation.x = 0.28;
  chassis.add(screen);
  // Wide handlebars
  chassis.add(boxMesh(tracker, 0.72, 0.035, 0.035, chromeMat, 0, 1.0, -0.44, false, false));
  // Front chrome crash guard bar with lower red/blue aux strobe pods
  chassis.add(boxMesh(tracker, 0.66, 0.035, 0.035, chromeMat, 0, 0.52, -0.34, false, false));
  chassis.add(boxMesh(tracker, 0.035, 0.34, 0.035, chromeMat, -0.32, 0.52, -0.34, false, false));
  chassis.add(boxMesh(tracker, 0.035, 0.34, 0.035, chromeMat, 0.32, 0.52, -0.34, false, false));

  // Saddle, center tail cowl with dark anti-slip pad & recessed tail lamp
  chassis.add(boxMesh(tracker, 0.28, 0.1, 0.5, seatMat, 0, 0.74, 0.28, false, true));
  chassis.add(boxMesh(tracker, 0.31, 0.14, 0.46, whiteMat, 0, 0.84, 0.72, false, true));
  chassis.add(boxMesh(tracker, 0.26, 0.02, 0.36, rubberTrimMat, 0, 0.916, 0.7, false, false));
  chassis.add(boxMesh(tracker, 0.25, 0.105, 0.032, darkMetal, 0, 0.855, 0.946, false, false));
  chassis.add(boxMesh(tracker, 0.21, 0.072, 0.035, tailMat, 0, 0.858, 0.96, false, false));

  // Refined hard touring pannier saddleboxes (beveled trim lips, reflective red/amber tape, chrome clasps)
  for (const side of [-1, 1]) {
    const px = side * 0.3;
    const pz = 0.68;
    // Lower molded fiberglass tub
    chassis.add(boxMesh(tracker, 0.19, 0.24, 0.52, whiteMat, px, 0.66, pz, false, true));
    // Dark rubber bottom bumper rail & inner frame mount
    chassis.add(boxMesh(tracker, 0.202, 0.026, 0.535, rubberTrimMat, px, 0.545, pz, false, false));
    chassis.add(boxMesh(tracker, 0.022, 0.22, 0.022, darkMetal, side * 0.2, 0.66, pz + 0.16, false, false));
    // Beveled rubber gasket seam lip between tub and top lid
    chassis.add(boxMesh(tracker, 0.212, 0.024, 0.546, rubberTrimMat, px, 0.788, pz, false, false));
    // Stepped chamfered top clam-shell lid with navy/red trim rib
    chassis.add(boxMesh(tracker, 0.202, 0.052, 0.532, whiteMat, px, 0.822, pz, false, true));
    chassis.add(boxMesh(tracker, 0.206, 0.026, 0.538, navyMat, px, 0.818, pz, false, false));
    chassis.add(boxMesh(tracker, 0.198, 0.018, 0.526, redStripeMat, px, 0.842, pz, false, false));
    chassis.add(boxMesh(tracker, 0.172, 0.024, 0.488, whiteMat, px, 0.858, pz, false, true));
    // Outer side UP POLICE decal (in policeAtlas)
    const decalGeo = tracker.geo(new THREE.PlaneGeometry(0.48, 0.22));
    policeAtlas.mapUV(decalGeo, 'sideDecal');
    const decal = new THREE.Mesh(decalGeo, policeAtlas.mat);
    decal.position.set(side * 0.4, 0.665, pz);
    decal.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    chassis.add(decal);
    // Rear face reflective red/amber chevron safety tape strip (facing chase cam!)
    const rearReflGeo = tracker.geo(new THREE.PlaneGeometry(0.168, 0.046));
    policeAtlas.mapUV(rearReflGeo, 'reflector');
    const rearRefl = new THREE.Mesh(rearReflGeo, policeAtlas.mat);
    rearRefl.position.set(px, 0.642, pz + 0.264);
    chassis.add(rearRefl);
    // Rear face recessed dark trim frame & metallic chrome latch clasp + hinge knuckles
    chassis.add(boxMesh(tracker, 0.18, 0.016, 0.016, navyMat, px, 0.725, pz + 0.262, false, false));
    chassis.add(boxMesh(tracker, 0.056, 0.058, 0.026, chromeMat, px, 0.788, pz + 0.272, false, false));
    chassis.add(boxMesh(tracker, 0.026, 0.024, 0.018, darkMetal, px, 0.778, pz + 0.282, false, false));
    chassis.add(boxMesh(tracker, 0.024, 0.028, 0.02, chromeMat, px + side * 0.068, 0.788, pz + 0.266, false, false));
    // Rear outer corner protective bumper caps
    chassis.add(boxMesh(tracker, 0.032, 0.26, 0.032, rubberTrimMat, px + side * 0.088, 0.67, pz + 0.252, false, false));
  }
  addPlate(tracker, chassis, plateText, 'police', 0.3, 0.11, 0, 0.62, 0.98, 0, -0.18, { atlas: policeAtlas, key: 'plate' });

  // --- Compact Low-Profile Sleek Rounded Lightbar on Twin-Strut Tail Bracket ---
  const lightbarY = 1.24;
  const lightbarZ = 0.9;
  for (const side of [-1, 1]) {
    const strut = addLimbSegment(
      tracker,
      chassis,
      new THREE.Vector3(side * 0.115, 0.89, 0.82),
      new THREE.Vector3(side * 0.105, lightbarY - 0.015, lightbarZ),
      0.015,
      0.013,
      chromeMat,
      8,
      false,
    );
    chassis.add(strut);
  }
  // Rounded pill-shaped dark metallic lightbar housing (~0.38m x 0.06m x 0.11m)
  const barBaseGeo = tracker.geo(new THREE.CapsuleGeometry(0.032, 0.31, 6, 12));
  barBaseGeo.rotateZ(Math.PI / 2);
  barBaseGeo.scale(1.0, 0.88, 1.65);
  const barHousing = setShadow(new THREE.Mesh(barBaseGeo, darkMetal), false, false);
  barHousing.position.set(0, lightbarY, lightbarZ);
  chassis.add(barHousing);
  // Subtle chrome center divider trim collar
  chassis.add(boxMesh(tracker, 0.038, 0.066, 0.112, chromeMat, 0, lightbarY + 0.008, lightbarZ, false, false));

  const redBeaconMat = stdMat(tracker, {
    color: 0x991b1b,
    emissive: 0xff2222,
    emissiveIntensity: 0.12,
    roughness: 0.14,
    metalness: 0.08,
    transparent: true,
    opacity: 0.9,
  });
  const blueBeaconMat = stdMat(tracker, {
    color: 0x1e3a8a,
    emissive: 0x2577ff,
    emissiveIntensity: 0.12,
    roughness: 0.14,
    metalness: 0.08,
    transparent: true,
    opacity: 0.9,
  });

  // Rounded red & blue translucent dome lenses seated cleanly atop lightbar (merged by material!)
  const domeGeo = tracker.geo(new THREE.SphereGeometry(0.052, 12, 10, 0, TWO_PI, 0, Math.PI * 0.62));
  domeGeo.scale(1.48, 0.78, 0.96);
  const redPod = setShadow(new THREE.Mesh(domeGeo, redBeaconMat), false, false);
  redPod.position.set(-0.105, lightbarY + 0.018, lightbarZ);
  const bluePod = setShadow(new THREE.Mesh(domeGeo, blueBeaconMat), false, false);
  bluePod.position.set(0.105, lightbarY + 0.018, lightbarZ);
  chassis.add(redPod, bluePod);

  // Small crash-guard auxiliary strobe pods matching main lightbar (merged with domes!)
  const auxGeo = tracker.geo(new THREE.SphereGeometry(0.036, 10, 8));
  auxGeo.scale(1.15, 0.85, 0.85);
  const redAux = setShadow(new THREE.Mesh(auxGeo, redBeaconMat), false, false);
  redAux.position.set(-0.28, 0.56, -0.38);
  const blueAux = setShadow(new THREE.Mesh(auxGeo, blueBeaconMat), false, false);
  blueAux.position.set(0.28, 0.56, -0.38);
  chassis.add(redAux, blueAux);

  // Compact additive glow sprites for tasteful red/blue halo
  const redHaloMat = tracker.mat(
    new THREE.SpriteMaterial({
      map: createGlowSpriteTexture(tracker, 'rgba(255,48,48,1)', 'rgba(255,0,0,0)'),
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      opacity: 0,
    }),
  );
  const blueHaloMat = tracker.mat(
    new THREE.SpriteMaterial({
      map: createGlowSpriteTexture(tracker, 'rgba(56,146,255,1)', 'rgba(0,80,255,0)'),
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      opacity: 0,
    }),
  );
  const redHalo = new THREE.Sprite(redHaloMat);
  redHalo.position.set(-0.105, lightbarY + 0.04, lightbarZ);
  redHalo.scale.set(0.62, 0.62, 1);
  const blueHalo = new THREE.Sprite(blueHaloMat);
  blueHalo.position.set(0.105, lightbarY + 0.04, lightbarZ);
  blueHalo.scale.set(0.62, 0.62, 1);
  chassis.add(redHalo, blueHalo);

  // Dynamic point light shifted backward & lower with subtle falloff so asphalt tints without blasting officer's back
  const allowLight = def.enableDynamicLight !== false && def.tier !== 'low' && assets?.tier !== 'low';
  let sirenLight = null;
  if (allowLight) {
    sirenLight = new THREE.PointLight(0xff2828, 0, 3.4, 2);
    sirenLight.position.set(0, 0.95, 1.65);
    chassis.add(sirenLight);
  }

  // --- Articulated Rounded UP Police Officer Rider (olive-khaki + crisp POLICE back patch) ---
  const officer = new THREE.Group();
  officer.position.set(0, 0.78, 0.14);

  // Seated pelvis cushion
  const pelvisGeo = tracker.geo(new THREE.CapsuleGeometry(0.118, 0.11, 4, 10));
  pelvisGeo.rotateZ(Math.PI / 2);
  pelvisGeo.scale(1.0, 0.72, 0.92);
  const pelvis = setShadow(new THREE.Mesh(pelvisGeo, khakiMat), false, true);
  pelvis.position.set(0, 0.03, 0.02);
  officer.add(pelvis);

  // Slightly forward-leaning torso group
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.06, 0.02);
  torsoGroup.rotation.x = -0.18;

  // Rounded tapered olive-khaki shoulder/torso silhouette
  const torsoGeo = tracker.geo(new THREE.CapsuleGeometry(0.138, 0.24, 6, 12));
  torsoGeo.scale(1.12, 1.0, 0.78);
  const torsoMesh = setShadow(new THREE.Mesh(torsoGeo, khakiMat), true, true);
  torsoMesh.position.set(0, 0.24, 0);
  torsoGroup.add(torsoMesh);

  // Slightly broader tapered khaki shoulder yoke
  const yokeGeo = tracker.geo(new THREE.CylinderGeometry(0.155, 0.138, 0.16, 12));
  yokeGeo.scale(1.18, 1.0, 0.72);
  const yoke = setShadow(new THREE.Mesh(yokeGeo, khakiMat), false, true);
  yoke.position.set(0, 0.34, -0.01);
  torsoGroup.add(yoke);

  // Uniform shirt collar
  const collar = setShadow(new THREE.Mesh(tracker.geo(new THREE.CylinderGeometry(0.068, 0.082, 0.065, 10)), khakiMat), false, false);
  collar.position.set(0, 0.455, -0.005);
  torsoGroup.add(collar);

  // Tailored back center spine seam + shoulder yoke seam + shoulder flaps (chase cam uniform craft)
  torsoGroup.add(boxMesh(tracker, 0.016, 0.34, 0.014, khakiSeamMat, 0, 0.24, 0.106, false, false));
  torsoGroup.add(boxMesh(tracker, 0.28, 0.016, 0.016, khakiSeamMat, 0, 0.355, 0.106, false, false));
  for (const side of [-1, 1]) {
    const backFlap = boxMesh(tracker, 0.068, 0.08, 0.018, khakiFlapMat, side * 0.118, 0.365, 0.098, false, false);
    backFlap.rotation.y = side * 0.24;
    torsoGroup.add(backFlap);
  }

  // Crisp dark navy "POLICE" back stencil patch framed across upper-mid back
  torsoGroup.add(boxMesh(tracker, 0.238, 0.108, 0.014, navyMat, 0, 0.29, 0.114, false, false));
  const backPatchGeo = tracker.geo(new THREE.PlaneGeometry(0.228, 0.1));
  policeAtlas.mapUV(backPatchGeo, 'backPatch');
  const backPatch = new THREE.Mesh(backPatchGeo, policeAtlas.mat);
  backPatch.position.set(0, 0.29, 0.123);
  torsoGroup.add(backPatch);

  // Dark navy leather waist belt + brass buckle
  const waistBeltGeo = tracker.geo(new THREE.CylinderGeometry(0.146, 0.15, 0.056, 12));
  waistBeltGeo.scale(1.13, 1.0, 0.82);
  const waistBelt = setShadow(new THREE.Mesh(waistBeltGeo, navyMat), false, false);
  waistBelt.position.set(0, 0.065, 0);
  torsoGroup.add(waistBelt);
  torsoGroup.add(boxMesh(tracker, 0.072, 0.062, 0.036, brassMat, 0, 0.065, -0.125, false, false));

  // Dark navy Sam Browne cross-belt (front + back diagonal leather strap tucked neatly behind patch)
  const frontStrap = boxMesh(tracker, 0.044, 0.42, 0.024, navyMat, 0.005, 0.245, -0.114, false, false);
  frontStrap.rotation.z = -0.62;
  const backStrap = boxMesh(tracker, 0.038, 0.36, 0.016, beltMat, 0.005, 0.21, 0.106, false, false);
  backStrap.rotation.z = 0.62;
  const shoulderStrap = boxMesh(tracker, 0.046, 0.028, 0.21, navyMat, 0.125, 0.425, 0, false, false);
  torsoGroup.add(frontStrap, backStrap, shoulderStrap);

  // Dark navy shoulder epaulettes + brass pips + brass chest badge
  for (const side of [-1, 1]) {
    const ep = boxMesh(tracker, 0.092, 0.028, 0.078, navyMat, side * 0.152, 0.422, -0.005, false, false);
    ep.rotation.z = side * -0.18;
    torsoGroup.add(ep);
    torsoGroup.add(cylMesh(tracker, 0.012, 0.012, 0.016, 6, brassMat, side * 0.135, 0.438, -0.005, false, false));
  }
  torsoGroup.add(boxMesh(tracker, 0.048, 0.052, 0.022, brassMat, 0.095, 0.31, -0.116, false, false));
  // Belt back utility pouch with brass snap (reads crisply from rear chase cam!)
  torsoGroup.add(boxMesh(tracker, 0.095, 0.096, 0.056, beltMat, -0.09, 0.06, 0.132, false, false));
  torsoGroup.add(cylMesh(tracker, 0.012, 0.012, 0.014, 6, brassMat, -0.09, 0.072, 0.16, false, false).rotateX(Math.PI / 2));

  // Neck + rounded sphere head (matching hero rider proportions)
  torsoGroup.add(cylMesh(tracker, 0.054, 0.062, 0.1, 8, skinMat, 0, 0.495, -0.01, false, false));
  const head = setShadow(new THREE.Mesh(tracker.geo(new THREE.SphereGeometry(0.115, 14, 10)), skinMat), false, true);
  head.position.set(0, 0.59, -0.012);
  torsoGroup.add(head);

  // Curved white UP Police patrol helmet / peaked cap with dark visor + navy band + brass crest
  const helmetGeo = tracker.geo(new THREE.SphereGeometry(0.129, 14, 10, 0, TWO_PI, 0, Math.PI * 0.6));
  const helmet = setShadow(new THREE.Mesh(helmetGeo, whiteMat), true, true);
  helmet.position.set(0, 0.602, -0.012);
  helmet.rotation.x = -0.06;
  torsoGroup.add(helmet);

  const rimBandGeo = tracker.geo(new THREE.TorusGeometry(0.124, 0.015, 8, 18));
  rimBandGeo.rotateX(Math.PI / 2 - 0.06);
  const rimBand = setShadow(new THREE.Mesh(rimBandGeo, navyMat), false, false);
  rimBand.position.set(0, 0.578, -0.012);
  torsoGroup.add(rimBand);

  // Curved dark glossy peaked visor projecting cleanly forward (-Z)
  const visorGeo = tracker.geo(new THREE.SphereGeometry(0.105, 12, 8, Math.PI * 0.2, Math.PI * 0.6, Math.PI * 0.36, Math.PI * 0.18));
  visorGeo.scale(1.06, 0.35, 1.38);
  visorGeo.rotateY(Math.PI);
  const capVisor = setShadow(new THREE.Mesh(visorGeo, darkMetal), false, false);
  capVisor.position.set(0, 0.562, -0.055);
  torsoGroup.add(capVisor);

  // Front brass police crest badge on helmet
  torsoGroup.add(cylMesh(tracker, 0.022, 0.022, 0.018, 8, brassMat, 0, 0.642, -0.132, false, false).rotateX(Math.PI / 2 - 0.24));

  officer.add(torsoGroup);

  // Rounded upper/lower arms with elbows & gloves gripping handlebars cleanly
  const shoulderGeo = tracker.geo(new THREE.SphereGeometry(0.056, 8, 8));
  const elbowGeo = tracker.geo(new THREE.SphereGeometry(0.044, 8, 8));
  const gloveGeo = tracker.geo(new THREE.SphereGeometry(0.04, 8, 8));
  for (const side of [-1, 1]) {
    const pShoulder = new THREE.Vector3(side * 0.195, 0.44, -0.055);
    const pElbow = new THREE.Vector3(side * 0.275, 0.3, -0.29);
    const pHand = new THREE.Vector3(side * 0.295, 0.22, -0.57);

    const sBall = setShadow(new THREE.Mesh(shoulderGeo, khakiMat), false, false);
    sBall.position.copy(pShoulder);
    const eBall = setShadow(new THREE.Mesh(elbowGeo, khakiMat), false, false);
    eBall.position.copy(pElbow);
    const gBall = setShadow(new THREE.Mesh(gloveGeo, darkMetal), false, false);
    gBall.position.copy(pHand);

    officer.add(
      sBall,
      addLimbSegment(tracker, officer, pShoulder, pElbow, 0.048, 0.042, khakiMat, 8, false),
      eBall,
      addLimbSegment(tracker, officer, pElbow, pHand, 0.041, 0.033, khakiMat, 8, false),
      gBall,
    );

    // Bent legs: rounded thighs -> knee spheres -> calves -> dark patrol boots
    const pHip = new THREE.Vector3(side * 0.125, 0.03, 0.01);
    const pKnee = new THREE.Vector3(side * 0.21, -0.01, -0.23);
    const pAnkle = new THREE.Vector3(side * 0.215, -0.28, -0.02);

    const kBall = setShadow(new THREE.Mesh(tracker.geo(new THREE.SphereGeometry(0.058, 10, 8)), khakiMat), false, false);
    kBall.position.copy(pKnee);

    const bootGeo = tracker.geo(new THREE.CapsuleGeometry(0.048, 0.09, 4, 8));
    bootGeo.rotateX(Math.PI / 2);
    const boot = setShadow(new THREE.Mesh(bootGeo, darkMetal), false, false);
    boot.position.set(side * 0.215, -0.31, -0.06);

    officer.add(
      addLimbSegment(tracker, officer, pHip, pKnee, 0.068, 0.056, khakiMat, 8, false),
      kBall,
      addLimbSegment(tracker, officer, pKnee, pAnkle, 0.052, 0.042, khakiMat, 8, false),
      boot,
    );
  }
  chassis.add(officer);

  // Merge static bike, officer & paired beacon pods (redPod+redAux, bluePod+blueAux); keep halo sprites separate
  mergeByMaterial(chassis, new Set([redHalo, blueHalo]), tracker);

  ctxOut.bounds = { width: 0.88, height: 1.72, length: 2.08 };
  ctxOut.bobAmp = 0.014;
  ctxOut.bobFreq = 11.2;
  ctxOut.rollAmp = 0.01;
  ctxOut.police = {
    active: Boolean(def.sirenActive),
    phase: 0,
    redBeaconMat,
    blueBeaconMat,
    redHaloMat,
    blueHaloMat,
    sirenLight,
    defaultHalfWidth: typeof def.roadHalfWidth === 'number' ? def.roadHalfWidth : 7.5,
  };
}

// ---------------------------------------------------------------------------
// Public Factory: createVehicle(type, def = {}, assets = null)
// ---------------------------------------------------------------------------

export function createVehicle(type, def = {}, assets = null) {
  const safeType = VEHICLE_TYPES.has(type) ? type : 'auto';
  if (safeType !== type) {
    console.warn(`[vehicles] Unknown vehicle type "${type}", falling back to "auto".`);
  }

  const tracker = createTracker();
  const group = new THREE.Group();
  group.name = `vehicle:${safeType}`;

  const chassis = new THREE.Group();
  chassis.name = 'chassis';
  group.add(chassis);

  const ctxOut = {
    group,
    chassis,
    wheels: [],
    brakeMats: [],
    bounds: { width: 1.5, height: 1.8, length: 3.0 },
    bobAmp: 0.015,
    bobFreq: 8.0,
    rollAmp: 0.01,
    shohda: null,
    police: null,
  };

  switch (safeType) {
    case 'truck':
      buildTruck(tracker, def, assets, ctxOut);
      break;
    case 'auto':
      buildAuto(tracker, def, assets, ctxOut);
      break;
    case 'erickshaw':
      buildERickshaw(tracker, def, assets, ctxOut);
      break;
    case 'bus':
      buildBus(tracker, def, assets, ctxOut);
      break;
    case 'shohda':
      buildShohda(tracker, def, assets, ctxOut);
      break;
    case 'police':
      buildPolice(tracker, def, assets, ctxOut);
      break;
    default:
      buildAuto(tracker, def, assets, ctxOut);
  }

  // Soft radial-gradient contact shadow quad grounded beneath EVERY vehicle type (works on Low tier too!)
  addContactShadow(tracker, group, ctxOut.bounds.width, ctxOut.bounds.length, 0);

  let bobPhase = (def.seed ?? 0) * 0.73;
  let bumpImpulse = 0;
  let leanAngle = 0;
  let baseBrakeEmissive = safeType === 'shohda' ? 1.35 : safeType === 'police' ? 0.85 : 0.65;

  function applySirenVisuals() {
    const p = ctxOut.police;
    if (!p) return;
    if (!p.active) {
      p.redBeaconMat.emissiveIntensity = 0.1;
      p.blueBeaconMat.emissiveIntensity = 0.1;
      p.redHaloMat.opacity = 0;
      p.blueHaloMat.opacity = 0;
      if (p.sirenLight) p.sirenLight.intensity = 0;
      group.userData.sirenActive = false;
      return;
    }

    // Double-flash alternating red/blue strobe cadence (classic UP Police lightbar)
    const cycle = p.phase % 1.0;
    const redPulse =
      (cycle >= 0.0 && cycle < 0.12) || (cycle >= 0.18 && cycle < 0.3) ? 1.0 : 0.08;
    const bluePulse =
      (cycle >= 0.5 && cycle < 0.62) || (cycle >= 0.68 && cycle < 0.8) ? 1.0 : 0.08;

    p.redBeaconMat.emissiveIntensity = 0.15 + redPulse * 2.0;
    p.blueBeaconMat.emissiveIntensity = 0.15 + bluePulse * 2.0;
    p.redHaloMat.opacity = redPulse > 0.5 ? 0.58 : 0.03;
    p.blueHaloMat.opacity = bluePulse > 0.5 ? 0.58 : 0.03;

    if (p.sirenLight) {
      if (redPulse > bluePulse) {
        p.sirenLight.color.setHex(0xff2828);
        p.sirenLight.intensity = 0.28 * redPulse;
      } else if (bluePulse > redPulse) {
        p.sirenLight.color.setHex(0x287aff);
        p.sirenLight.intensity = 0.28 * bluePulse;
      } else {
        p.sirenLight.intensity = 0.03;
      }
    }
    group.userData.sirenActive = true;
    group.userData.sirenPhase = cycle;
  }

  // Initialize siren visuals immediately so initial state matches def.sirenActive
  applySirenVisuals();

  function setSirenActive(on) {
    if (!ctxOut.police) return;
    ctxOut.police.active = Boolean(on);
    applySirenVisuals();
  }

  function update(dt = 0, ctx = {}) {
    const safeDt = Math.min(Math.max(Number(dt) || 0, 0), 0.1);
    const speed =
      typeof ctx?.speed === 'number'
        ? ctx.speed
        : typeof def?.speed === 'number'
          ? def.speed
          : 0;
    const absSpeed = Math.abs(speed);

    // 1. Wheel spin (right-hand rule: forward along -Z => rotation.x -= distance / radius)
    if (safeDt > 0 && absSpeed > 0.001) {
      const dist = speed * safeDt;
      for (let i = 0; i < ctxOut.wheels.length; i += 1) {
        const w = ctxOut.wheels[i];
        w.mesh.rotation.x -= dist / w.radius;
      }
    }

    // 2. Suspension bob + road bump impulse + brake light boost
    if (typeof ctx?.bump === 'number' && ctx.bump > 0) {
      bumpImpulse = Math.max(bumpImpulse, clamp(ctx.bump, 0, 0.25));
    }
    bumpImpulse = Math.max(0, bumpImpulse - safeDt * 1.4);

    const speedFactor = clamp(absSpeed / 12, 0.15, 1.35);
    bobPhase += safeDt * ctxOut.bobFreq * (0.45 + speedFactor * 0.75);
    const bobY = Math.sin(bobPhase) * ctxOut.bobAmp * speedFactor + Math.sin(bumpImpulse * 28) * bumpImpulse * 0.25;
    let targetRoll = Math.sin(bobPhase * 0.5) * ctxOut.rollAmp * speedFactor;

    const brakeIntensity = ctx?.braking ? 2.4 : baseBrakeEmissive;
    for (let i = 0; i < ctxOut.brakeMats.length; i += 1) {
      ctxOut.brakeMats[i].emissiveIntensity = brakeIntensity;
    }

    // 3. Shohda built-in zig-zag wrong-side lane-weaving AI + scarf flutter
    if (ctxOut.shohda) {
      const sh = ctxOut.shohda;
      sh.phase += safeDt * sh.freq;

      // Flutter scarf dynamically with speed
      const windPhase = sh.phase * 3.8 + bobPhase;
      sh.scarfPivot.rotation.y = Math.sin(windPhase) * (0.14 + speedFactor * 0.14);
      sh.scarfPivot.rotation.x = 0.08 + Math.cos(windPhase * 1.3) * 0.09;
      sh.scarfSeg2.rotation.y = Math.sin(windPhase - 0.9) * 0.22;

      if (sh.zigZagEnabled && ctx?.disableAI !== true) {
        if (typeof ctx?.baseX === 'number') {
          sh.baseX = ctx.baseX;
        } else if (sh.baseX === null) {
          sh.baseX = group.position.x;
        }

        const roadHalf = typeof ctx?.roadHalfWidth === 'number' ? ctx.roadHalfWidth : sh.defaultHalfWidth;
        const margin = ctxOut.bounds.width * 0.5 + 0.55;
        const maxLat = Math.max(0.5, roadHalf - margin);
        const rawX = sh.baseX + Math.sin(sh.phase) * sh.amp;
        const nextX = clamp(rawX, -maxLat, maxLat);

        const latVel = safeDt > 0 ? (nextX - (sh.lastX ?? group.position.x)) / safeDt : 0;
        sh.lastX = nextX;
        group.position.x = nextX;

        if (ctx?.moveZ === true && safeDt > 0) {
          const dir = def.wrongSide === false ? -1 : 1; // default oncoming wrong-side along +Z
          group.position.z += dir * (absSpeed || 14) * safeDt;
        }

        // Dynamic banking lean into weave
        const desiredLean = clamp(-latVel * 0.055, -0.34, 0.34);
        targetRoll += desiredLean;
        group.userData.weaveOffset = nextX - sh.baseX;
        group.userData.lateralVel = latVel;
      }
    }

    // 4. Police siren alternation + pursuit AI hook
    if (ctxOut.police) {
      const pol = ctxOut.police;
      if (pol.active) {
        pol.phase += safeDt * 1.65;
        applySirenVisuals();

        // Pursuit steering & closing hook when targetPos / playerPos supplied
        const target = ctx?.targetPos ?? ctx?.playerPos;
        if (target && ctx?.disableAI !== true) {
          const roadHalf = typeof ctx?.roadHalfWidth === 'number' ? ctx.roadHalfWidth : pol.defaultHalfWidth;
          const margin = ctxOut.bounds.width * 0.5 + 0.5;
          const maxLat = Math.max(0.5, roadHalf - margin);
          const targetX = clamp(Number(target.x) || 0, -maxLat, maxLat);
          const dx = targetX - group.position.x;
          const steerSpeed = clamp(dx * 3.2, -5.5, 5.5);

          if (ctx?.allowPursuitMove !== false && safeDt > 0) {
            group.position.x = clamp(group.position.x + steerSpeed * safeDt, -maxLat, maxLat);
            if (ctx?.moveZ === true && typeof target.z === 'number') {
              const chaseOffsetZ = typeof ctx?.chaseOffsetZ === 'number' ? ctx.chaseOffsetZ : 6.0;
              const desiredZ = target.z + chaseOffsetZ;
              const dz = desiredZ - group.position.z;
              const maxZSpeed = typeof ctx?.maxPursuitSpeed === 'number' ? ctx.maxPursuitSpeed : 28;
              group.position.z += clamp(dz * 1.8, -maxZSpeed, maxZSpeed) * safeDt;
            }
          }

          targetRoll += clamp(-steerSpeed * 0.05, -0.28, 0.28);
          group.userData.pursuitSteer = steerSpeed;
        }
      }
    }

    // Smoothly blend chassis roll & vertical suspension bob
    leanAngle = lerp(leanAngle, targetRoll, Math.min(1, safeDt * 10 || 1));
    chassis.position.y = bobY;
    chassis.rotation.z = leanAngle;
  }

  function getBounds() {
    return {
      width: ctxOut.bounds.width,
      height: ctxOut.bounds.height,
      length: ctxOut.bounds.length,
    };
  }

  function dispose() {
    tracker.dispose();
  }

  const handle = {
    group,
    update,
    getBounds,
    dispose,
  };

  if (safeType === 'police') {
    handle.setSirenActive = setSirenActive;
  }

  return handle;
}
