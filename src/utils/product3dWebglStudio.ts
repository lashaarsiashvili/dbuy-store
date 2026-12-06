/**
 * Three.js PBR 3D Studio Engine for 9:16 Product Promo Videos
 *
 * - Renders isolated product cutouts (front + optional alternate angle/interior cutouts)
 *   as a true lofted/sculpted 3D volumetric object floating and rotating 360° inside
 *   a sleek studio cyclorama with volumetric spotlights, RoomEnvironment IBL reflections,
 *   metallic rim highlights, dynamic contact shadows, and macro camera sweeps.
 * - Renders the 2-second 3D kinetic brand intro featuring "www.dbuystore.com" (DBUY Store).
 * - Zero 2D picture frames, cards, or collages. Never emits dummy placeholders.
 */

import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';

export type ShowcaseFocusMode =
  | 'orbit_360'
  | 'texture_macro'
  | 'hardware_zipper'
  | 'interior_angle';

export interface ProductDetailHotspot {
  mode: ShowcaseFocusMode;
  /** Normalized [-0.5 .. 0.5] X offset in object space */
  nx: number;
  /** Normalized [-0.5 .. 0.5] Y offset in object space */
  ny: number;
}

export interface Product3dStudioSession {
  readonly isWebglActive: boolean;
  readonly isSoftwareWebgl: boolean;
  renderIntroFrame: (
    targetCtx: CanvasRenderingContext2D,
    targetWidth: number,
    targetHeight: number,
    timeSec: number,
    introProgress: number
  ) => void;
  renderProductFrame: (
    targetCtx: CanvasRenderingContext2D,
    targetWidth: number,
    targetHeight: number,
    params: {
      timeSec: number;
      showcaseProgress: number;
      angleIndex: number;
      nextAngleIndex?: number;
      angleBlend?: number;
      focusMode?: ShowcaseFocusMode;
      zoomBoost?: number;
      orbitSpeedRad?: number;
    }
  ) => void;
  dispose: () => void;
}

let cachedSoftwareGlFlag: boolean | null = null;
let rectAreaLibInitialized = false;

function detectSoftwareWebgl(): boolean {
  if (cachedSoftwareGlFlag !== null) return cachedSoftwareGlFlag;
  if (typeof document === 'undefined') {
    cachedSoftwareGlFlag = true;
    return true;
  }
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) {
      cachedSoftwareGlFlag = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedSoftwareGlFlag = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    return cachedSoftwareGlFlag;
  } catch {
    cachedSoftwareGlFlag = true;
    return true;
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-5, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Inspects an isolated RGBA cutout canvas to locate natural macro inspection points:
 * - metallic/warm hardware/zipper/clasp concentrations
 * - central craft/leather grain center of mass
 */
function detectCutoutHotspots(cutout: HTMLCanvasElement): {
  hardware: { nx: number; ny: number };
  texture: { nx: number; ny: number };
} {
  const sampleW = 72;
  const sampleH = 72;
  const tmp = document.createElement('canvas');
  tmp.width = sampleW;
  tmp.height = sampleH;
  const tCtx = tmp.getContext('2d', { willReadFrequently: true });
  if (!tCtx) {
    return { hardware: { nx: 0, ny: 0.14 }, texture: { nx: 0, ny: -0.04 } };
  }
  tCtx.drawImage(cutout, 0, 0, sampleW, sampleH);
  const data = tCtx.getImageData(0, 0, sampleW, sampleH).data;

  let hwSumX = 0;
  let hwSumY = 0;
  let hwWeight = 0;

  let texSumX = 0;
  let texSumY = 0;
  let texWeight = 0;

  for (let y = 0; y < sampleH; y++) {
    for (let x = 0; x < sampleW; x++) {
      const idx = (y * sampleW + x) * 4;
      const a = data[idx + 3];
      if (a < 140) continue;

      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];

      const nx = x / (sampleW - 1) - 0.5;
      const ny = 0.5 - y / (sampleH - 1);

      // Weight center-body area more strongly for material texture zoom
      const centerProximity = Math.max(0, 1 - (Math.abs(nx) * 1.4 + Math.abs(ny) * 1.3));
      texSumX += nx * centerProximity;
      texSumY += ny * centerProximity;
      texWeight += centerProximity;

      // Detect warm brass/gold hardware, bright chrome specular zippers, or dark clasp hardware
      const isGoldOrWarmMetal =
        r > 135 && g > 95 && r - b > 38 && Math.abs(r - g) < 85 && ny > -0.25;
      const isBrightChromeHighlight = r > 225 && g > 225 && b > 225 && ny > -0.18 && ny < 0.35;
      if (isGoldOrWarmMetal || isBrightChromeHighlight) {
        const w = isGoldOrWarmMetal ? 2.2 : 1.0;
        hwSumX += nx * w;
        hwSumY += ny * w;
        hwWeight += w;
      }
    }
  }

  return {
    hardware:
      hwWeight > 4
        ? { nx: clamp(hwSumX / hwWeight, -0.24, 0.24), ny: clamp(hwSumY / hwWeight, -0.18, 0.28) }
        : { nx: 0.04, ny: 0.14 },
    texture:
      texWeight > 1
        ? { nx: clamp(texSumX / texWeight, -0.18, 0.18), ny: clamp(texSumY / texWeight, -0.22, 0.14) }
        : { nx: 0, ny: -0.05 },
  };
}

/**
 * Generates a subtle pebble-grain / woven micro-bump & roughness DataTexture
 * so vegan leather, fabric, coated metal, and matte plastic catch directional studio light naturally.
 */
function createMicroGrainBumpTexture(): THREE.DataTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n1 = Math.sin(x * 0.48) * Math.cos(y * 0.48) * 18;
      const n2 = (rand() - 0.5) * 34;
      const val = clamp(Math.round(128 + n1 + n2), 0, 255);
      const i = (y * size + x) * 4;
      data[i] = val;
      data[i + 1] = val;
      data[i + 2] = val;
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3.5, 3.5);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a soft radial contact shadow texture placed slightly above the 3D studio stage floor.
 */
function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(128, 128, 6, 128, 128, 122);
  grad.addColorStop(0, 'rgba(2, 6, 18, 0.88)');
  grad.addColorStop(0.45, 'rgba(6, 16, 36, 0.48)');
  grad.addColorStop(0.8, 'rgba(14, 48, 86, 0.14)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Computes a clean CanvasTexture guaranteed opaque around silhouette bleed
 * while preserving true product colors inside the cutout.
 */
function buildColorMapFromCutout(
  cutout: HTMLCanvasElement,
  maxAnisotropy: number
): { texture: THREE.CanvasTexture; sideTintHex: number } {
  const size = 768;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;

  const aspect = cutout.width / Math.max(1, cutout.height);
  const pad = 12;
  const avail = size - pad * 2;
  const drawW = aspect >= 1 ? avail : avail * aspect;
  const drawH = aspect >= 1 ? avail / aspect : avail;
  const dx = (size - drawW) / 2;
  const dy = (size - drawH) / 2;

  // Draw slightly dilated passes underneath to eliminate dark/white UV seam bleeding
  for (let pass = 0; pass < 3; pass++) {
    const spread = 3 - pass;
    ctx.drawImage(cutout, dx - spread, dy, drawW, drawH);
    ctx.drawImage(cutout, dx + spread, dy, drawW, drawH);
    ctx.drawImage(cutout, dx, dy - spread, drawW, drawH);
    ctx.drawImage(cutout, dx, dy + spread, drawW, drawH);
  }
  ctx.drawImage(cutout, dx, dy, drawW, drawH);

  // Sample average edge color of silhouette for natural extruded side gusset material
  const sampleData = ctx.getImageData(0, 0, size, size).data;
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let count = 0;
  for (let y = 0; y < size; y += 6) {
    for (let x = 0; x < size; x += 6) {
      const idx = (y * size + x) * 4;
      if (sampleData[idx + 3] > 200) {
        rSum += sampleData[idx];
        gSum += sampleData[idx + 1];
        bSum += sampleData[idx + 2];
        count++;
      }
    }
  }
  const avgR = count > 0 ? Math.round((rSum / count) * 0.72) : 64;
  const avgG = count > 0 ? Math.round((gSum / count) * 0.72) : 82;
  const avgB = count > 0 ? Math.round((bSum / count) * 0.72) : 102;
  const sideTintHex = (avgR << 16) | (avgG << 8) | avgB;

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return { texture: tex, sideTintHex };
}

/**
 * Builds a true lofted 3D sculpted mesh from a transparent product cutout canvas:
 * - Uses Euclidean distance transform inside the product mask to loft front (+Z) and back (-Z) surfaces smoothly
 *   with a beveled profile so handbags, totes, electronics, and containers appear genuinely 3D from every 360° orbit angle.
 * - Connects front and rear contours with a continuous extruded side-gusset shell so side profiles (90°/270°)
 *   have real depth and catch studio rim lighting instead of vanishing flat.
 */
function buildSculptedProductMeshGroup(params: {
  frontCutout: HTMLCanvasElement;
  backCutout?: HTMLCanvasElement | null;
  microBumpTex: THREE.DataTexture;
  maxAnisotropy: number;
}): {
  group: THREE.Group;
  width3d: number;
  height3d: number;
  hotspots: { hardware: { nx: number; ny: number }; texture: { nx: number; ny: number } };
  dispose: () => void;
} {
  const { frontCutout, backCutout, microBumpTex, maxAnisotropy } = params;
  const grid = 64;
  const alphaCanvas = document.createElement('canvas');
  alphaCanvas.width = grid;
  alphaCanvas.height = grid;
  const aCtx = alphaCanvas.getContext('2d', { willReadFrequently: true })!;

  const aspect = frontCutout.width / Math.max(1, frontCutout.height);
  const avail = grid - 4;
  const drawW = aspect >= 1 ? avail : avail * aspect;
  const drawH = aspect >= 1 ? avail / aspect : avail;
  const dx = (grid - drawW) / 2;
  const dy = (grid - drawH) / 2;
  aCtx.drawImage(frontCutout, dx, dy, drawW, drawH);

  const raw = aCtx.getImageData(0, 0, grid, grid).data;
  const solid = new Uint8Array(grid * grid);
  for (let i = 0; i < grid * grid; i++) {
    solid[i] = raw[i * 4 + 3] >= 90 ? 1 : 0;
  }

  // Distance-from-edge chamfer transform (two-pass O(N)) to loft authentic 3D thickness
  const dist = new Float32Array(grid * grid);
  const INF = 9999;
  for (let y = 0; y < grid; y++) {
    for (let x = 0; x < grid; x++) {
      const idx = y * grid + x;
      if (solid[idx] === 0) {
        dist[idx] = 0;
      } else {
        const up = y > 0 ? dist[(y - 1) * grid + x] + 1 : 1;
        const left = x > 0 ? dist[y * grid + (x - 1)] + 1 : 1;
        const diag = y > 0 && x > 0 ? dist[(y - 1) * grid + (x - 1)] + 1.414 : 1;
        dist[idx] = Math.min(INF, up, left, diag);
      }
    }
  }
  let maxDist = 1;
  for (let y = grid - 1; y >= 0; y--) {
    for (let x = grid - 1; x >= 0; x--) {
      const idx = y * grid + x;
      if (solid[idx] === 1) {
        const down = y < grid - 1 ? dist[(y + 1) * grid + x] + 1 : 1;
        const right = x < grid - 1 ? dist[y * grid + (x + 1)] + 1 : 1;
        const diag = y < grid - 1 && x < grid - 1 ? dist[(y + 1) * grid + (x + 1)] + 1.414 : 1;
        dist[idx] = Math.min(dist[idx], down, right, diag);
        if (dist[idx] > maxDist) maxDist = dist[idx];
      }
    }
  }

  // Smooth the depth field twice so convex curved surfaces shine under spotlights
  const smoothDepth = new Float32Array(grid * grid);
  for (let i = 0; i < grid * grid; i++) {
    const norm = clamp(dist[i] / Math.max(1.5, maxDist * 0.65), 0, 1);
    smoothDepth[i] = solid[i] ? Math.sqrt(norm) : 0;
  }
  for (let pass = 0; pass < 2; pass++) {
    const copy = smoothDepth.slice();
    for (let y = 1; y < grid - 1; y++) {
      for (let x = 1; x < grid - 1; x++) {
        const idx = y * grid + x;
        if (!solid[idx]) continue;
        smoothDepth[idx] =
          (copy[idx] * 2 +
            copy[idx - 1] +
            copy[idx + 1] +
            copy[idx - grid] +
            copy[idx + grid]) /
          6;
      }
    }
  }

  // World scale: ~2.1 units max span so product dominates the 9:16 portrait stage cleanly
  const worldSpan = 2.15;
  const halfBaseDepth = 0.14;
  const maxLoft = 0.24;

  const frontPositions: number[] = [];
  const frontUvs: number[] = [];
  const frontIndices: number[] = [];

  const backPositions: number[] = [];
  const backUvs: number[] = [];
  const backIndices: number[] = [];

  const sidePositions: number[] = [];
  const sideUvs: number[] = [];
  const sideIndices: number[] = [];

  // Build vertex index lookup for grid corners (grid+1 x grid+1) or cell centers
  const vertexZ = (gx: number, gy: number): number => {
    const cx = clamp(Math.round(gx), 0, grid - 1);
    const cy = clamp(Math.round(gy), 0, grid - 1);
    if (!solid[cy * grid + cx]) return halfBaseDepth * 0.25;
    return halfBaseDepth + smoothDepth[cy * grid + cx] * maxLoft;
  };

  let vFrontCount = 0;
  let vBackCount = 0;
  let vSideCount = 0;

  const cellSolid = (x: number, y: number) =>
    x >= 0 && y >= 0 && x < grid && y < grid && solid[y * grid + x] === 1;

  for (let y = 0; y < grid; y++) {
    for (let x = 0; x < grid; x++) {
      if (!cellSolid(x, y)) continue;

      const u0 = x / grid;
      const u1 = (x + 1) / grid;
      const v0 = 1 - y / grid;
      const v1 = 1 - (y + 1) / grid;

      const x0 = (u0 - 0.5) * worldSpan;
      const x1 = (u1 - 0.5) * worldSpan;
      const y0 = (v0 - 0.5) * worldSpan;
      const y1 = (v1 - 0.5) * worldSpan;

      const z00 = vertexZ(x, y);
      const z10 = vertexZ(x + 1, y);
      const z01 = vertexZ(x, y + 1);
      const z11 = vertexZ(x + 1, y + 1);

      // Front face (+Z)
      const fb = vFrontCount;
      frontPositions.push(x0, y0, z00, x1, y0, z10, x1, y1, z11, x0, y1, z01);
      frontUvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
      frontIndices.push(fb, fb + 2, fb + 1, fb, fb + 3, fb + 2);
      vFrontCount += 4;

      // Back face (-Z) — mirrored U so texture reads naturally when rotated 180°
      const bb = vBackCount;
      const bu0 = backCutout ? u0 : 1 - u0;
      const bu1 = backCutout ? u1 : 1 - u1;
      backPositions.push(x0, y0, -z00, x1, y0, -z10, x1, y1, -z11, x0, y1, -z01);
      backUvs.push(bu0, v0, bu1, v0, bu1, v1, bu0, v1);
      backIndices.push(bb, bb + 1, bb + 2, bb, bb + 2, bb + 3);
      vBackCount += 4;

      // Extruded side gusset strips along any boundary edge
      const addSideEdge = (
        ax: number,
        ay: number,
        az: number,
        bx: number,
        by: number,
        bz: number,
        ua: number,
        va: number,
        ub: number,
        vb: number
      ) => {
        const sb = vSideCount;
        sidePositions.push(ax, ay, az, bx, by, bz, bx, by, -bz, ax, ay, -az);
        sideUvs.push(ua, va, ub, vb, ub, vb, ua, va);
        sideIndices.push(sb, sb + 1, sb + 2, sb, sb + 2, sb + 3);
        vSideCount += 4;
      };

      if (!cellSolid(x, y - 1)) addSideEdge(x0, y0, z00, x1, y0, z10, u0, v0, u1, v0);
      if (!cellSolid(x, y + 1)) addSideEdge(x1, y1, z11, x0, y1, z01, u1, v1, u0, v1);
      if (!cellSolid(x - 1, y)) addSideEdge(x0, y1, z01, x0, y0, z00, u0, v1, u0, v0);
      if (!cellSolid(x + 1, y)) addSideEdge(x1, y0, z10, x1, y1, z11, u1, v0, u1, v1);
    }
  }

  const frontGeo = new THREE.BufferGeometry();
  frontGeo.setAttribute('position', new THREE.Float32BufferAttribute(frontPositions, 3));
  frontGeo.setAttribute('uv', new THREE.Float32BufferAttribute(frontUvs, 2));
  frontGeo.setIndex(frontIndices);
  frontGeo.computeVertexNormals();

  const backGeo = new THREE.BufferGeometry();
  backGeo.setAttribute('position', new THREE.Float32BufferAttribute(backPositions, 3));
  backGeo.setAttribute('uv', new THREE.Float32BufferAttribute(backUvs, 2));
  backGeo.setIndex(backIndices);
  backGeo.computeVertexNormals();

  const sideGeo = new THREE.BufferGeometry();
  sideGeo.setAttribute('position', new THREE.Float32BufferAttribute(sidePositions, 3));
  sideGeo.setAttribute('uv', new THREE.Float32BufferAttribute(sideUvs, 2));
  sideGeo.setIndex(sideIndices);
  sideGeo.computeVertexNormals();

  const frontColor = buildColorMapFromCutout(frontCutout, maxAnisotropy);
  const backColor = backCutout ? buildColorMapFromCutout(backCutout, maxAnisotropy) : null;

  const frontMat = new THREE.MeshPhysicalMaterial({
    map: frontColor.texture,
    bumpMap: microBumpTex,
    bumpScale: 0.014,
    roughness: 0.4,
    metalness: 0.06,
    clearcoat: 0.28,
    clearcoatRoughness: 0.34,
    sheen: 0.22,
    sheenColor: new THREE.Color(0xeef6ff),
    envMapIntensity: 1.05,
  });

  const backMat = backColor
    ? new THREE.MeshPhysicalMaterial({
        map: backColor.texture,
        bumpMap: microBumpTex,
        bumpScale: 0.014,
        roughness: 0.42,
        metalness: 0.06,
        clearcoat: 0.25,
        clearcoatRoughness: 0.36,
        envMapIntensity: 1.0,
      })
    : frontMat;

  const sideMat = new THREE.MeshPhysicalMaterial({
    color: frontColor.sideTintHex,
    bumpMap: microBumpTex,
    bumpScale: 0.02,
    roughness: 0.46,
    metalness: 0.14,
    clearcoat: 0.22,
    envMapIntensity: 0.95,
    side: THREE.DoubleSide,
  });

  const frontMesh = new THREE.Mesh(frontGeo, frontMat);
  const backMesh = new THREE.Mesh(backGeo, backMat);
  const sideMesh = new THREE.Mesh(sideGeo, sideMat);

  frontMesh.castShadow = true;
  frontMesh.receiveShadow = true;
  backMesh.castShadow = true;
  backMesh.receiveShadow = true;
  sideMesh.castShadow = true;
  sideMesh.receiveShadow = true;

  const group = new THREE.Group();
  group.add(frontMesh, backMesh, sideMesh);

  const width3d = (drawW / grid) * worldSpan;
  const height3d = (drawH / grid) * worldSpan;
  const hotspots = detectCutoutHotspots(frontCutout);

  return {
    group,
    width3d,
    height3d,
    hotspots,
    dispose: () => {
      frontGeo.dispose();
      backGeo.dispose();
      sideGeo.dispose();
      frontMat.dispose();
      if (backMat !== frontMat) backMat.dispose();
      sideMat.dispose();
      frontColor.texture.dispose();
      backColor?.texture.dispose();
    },
  };
}

/**
 * Draws the sleek typographic lockup for the mandatory first-2-seconds 3D Kinetic Brand Intro
 * centered on top of the Three.js WebGL metallic ring & core crystal scene.
 */
export function drawIntroTypographyOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  introProgress: number
) {
  const p = clamp(introProgress, 0, 1);
  // Crisp kinetic reveal during first 35%, steady hold, smooth zoom-clear exit on last 22%
  const enterAlpha = smoothstep(0.02, 0.26, p);
  const exitAlpha = p > 0.78 ? 1 - smoothstep(0.78, 1.0, p) : 1;
  const alpha = clamp(enterAlpha * exitAlpha, 0, 1);
  if (alpha <= 0.01) return;

  ctx.save();
  ctx.globalAlpha = alpha;
  const sx = width / 1080;
  const sy = height / 1920;
  ctx.scale(sx, sy);

  const W = 1080;
  const H = 1920;
  const revealScale = 0.88 + smoothstep(0, 0.45, p) * 0.12 + smoothstep(0.78, 1.0, p) * 0.08;

  ctx.translate(W / 2, H * 0.5);
  ctx.scale(revealScale, revealScale);

  // Subtle dark scrim behind center wordmark so domain pops over 3D metallic rings
  const scrim = ctx.createRadialGradient(0, 0, 20, 0, 0, 440);
  scrim.addColorStop(0, 'rgba(3, 8, 22, 0.72)');
  scrim.addColorStop(0.65, 'rgba(3, 8, 22, 0.35)');
  scrim.addColorStop(1, 'rgba(3, 8, 22, 0)');
  ctx.fillStyle = scrim;
  ctx.beginPath();
  ctx.arc(0, 0, 440, 0, Math.PI * 2);
  ctx.fill();

  // Bold Brand Lockup: "DBUY" (white) + "STORE" (amber gold)
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 22;

  ctx.font = '900 100px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  const leftWord = 'DBUY ';
  const rightWord = 'STORE';
  const leftW = ctx.measureText(leftWord).width;
  const rightW = ctx.measureText(rightWord).width;
  const startX = -(leftW + rightW) / 2;

  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(leftWord, startX, -58);
  ctx.fillStyle = '#F59E0B';
  ctx.fillText(rightWord, startX + leftW, -58);

  // Sleek Minimalist Domain Pill: "www.dbuystore.com"
  ctx.shadowBlur = 0;
  const domainText = 'www.dbuystore.com';
  ctx.font = '700 40px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  const domW = Math.max(540, ctx.measureText(domainText).width + 96);
  const pillH = 84;
  const pillY = 38;

  const pillGrad = ctx.createLinearGradient(-domW / 2, pillY - pillH / 2, domW / 2, pillY + pillH / 2);
  pillGrad.addColorStop(0, 'rgba(17, 24, 39, 0.92)');
  pillGrad.addColorStop(1, 'rgba(15, 23, 42, 0.96)');
  ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = pillGrad;
  ctx.beginPath();
  ctx.roundRect(-domW / 2, pillY - pillH / 2, domW, pillH, 42);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  // Subtle sweep sheen highlight across pill
  const sweepX = -domW / 2 + ((p * 1.45) % 1.45) * domW;
  ctx.save();
  ctx.clip();
  const shine = ctx.createLinearGradient(sweepX - 70, 0, sweepX + 70, 0);
  shine.addColorStop(0, 'rgba(255,255,255,0)');
  shine.addColorStop(0.5, 'rgba(255,255,255,0.14)');
  shine.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = shine;
  ctx.fillRect(-domW / 2, pillY - pillH / 2, domW, pillH);
  ctx.restore();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-domW / 2, pillY - pillH / 2, domW, pillH, 42);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#F8FAFC';
  ctx.fillText(domainText, 0, pillY + 2);

  // Subtle eyebrow subtitle above
  ctx.font = '700 22px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillStyle = 'rgba(203, 213, 225, 0.85)';
  ctx.fillText('OFFICIAL STORE COLLECTION', 0, -142);

  ctx.restore();
}

/**
 * Creates a self-contained Three.js PBR studio session capable of rendering both:
 * 1) 2-second kinetic "www.dbuystore.com" 3D brand intro
 * 2) True 360-degree floating 3D sculpted product showcase + macro detail camera zooms
 */
export function createProduct3dStudioSession(
  cutouts: HTMLCanvasElement[],
  targetWidth: number = 1080,
  targetHeight: number = 1920
): Product3dStudioSession | null {
  if (typeof document === 'undefined' || !cutouts || cutouts.length === 0) {
    return null;
  }

  const isSoftwareGl = detectSoftwareWebgl();
  // Use balanced internal WebGL buffer resolution for fast deterministic frame export (upsampled crisply onto 1080x1920)
  const scaleFactor = isSoftwareGl ? 0.42 : 0.62;
  const renderW = Math.max(360, Math.round(targetWidth * scaleFactor));
  const renderH = Math.max(640, Math.round(targetHeight * scaleFactor));

  let renderer: THREE.WebGLRenderer;
  try {
    const offscreen = document.createElement('canvas');
    offscreen.width = renderW;
    offscreen.height = renderH;
    renderer = new THREE.WebGLRenderer({
      canvas: offscreen,
      antialias: !isSoftwareGl,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
  } catch (err) {
    console.warn('[3D-WEBGL] WebGLRenderer unavailable, using Canvas3D fallback:', err);
    return null;
  }

  renderer.setPixelRatio(1);
  renderer.setSize(renderW, renderH, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.14;
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x060b16);
  scene.fog = new THREE.FogExp2(0x060b16, 0.045);

  const camera = new THREE.PerspectiveCamera(36, renderW / renderH, 0.1, 45);
  camera.position.set(0, 0.38, 4.4);
  camera.lookAt(0, 0.05, 0);

  // Studio IBL reflections via RoomEnvironment
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envScene = new RoomEnvironment();
  const envTarget = pmremGenerator.fromScene(envScene, 0.04);
  scene.environment = envTarget.texture;
  pmremGenerator.dispose();
  envScene.dispose();

  // Warm / Cool Balanced 3-Point Studio Lighting Rig
  const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x0f172a, 0.9);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfff4e0, 2.25);
  keyLight.position.set(3.2, 5.2, 4.0);
  if (!isSoftwareGl) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 16;
    const d = 2.8;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
  }
  scene.add(keyLight);

  const rimCyan = new THREE.DirectionalLight(0x38bdf8, 1.55);
  rimCyan.position.set(-4.2, 2.4, -3.2);
  scene.add(rimCyan);

  const rimGold = new THREE.DirectionalLight(0xfbbf24, 1.2);
  rimGold.position.set(4.0, 1.8, -3.0);
  scene.add(rimGold);

  if (!isSoftwareGl) {
    if (!rectAreaLibInitialized) {
      RectAreaLightUniformsLib.init();
      rectAreaLibInitialized = true;
    }
    const softboxL = new THREE.RectAreaLight(0xe0f2fe, 3.2, 3.4, 2.2);
    softboxL.position.set(-3.1, 2.2, 2.4);
    softboxL.lookAt(0, 0.2, 0);
    scene.add(softboxL);

    const softboxR = new THREE.RectAreaLight(0xffedd5, 2.5, 3.0, 2.0);
    softboxR.position.set(3.1, 1.9, 2.2);
    softboxR.lookAt(0, 0.2, 0);
    scene.add(softboxR);
  }

  // Modern 3D Circular Cyclorama Stage & Turntable Plinth
  const stageGroup = new THREE.Group();
  stageGroup.position.set(0, -1.24, 0);
  scene.add(stageGroup);

  const floorGeo = new THREE.CircleGeometry(14, 48);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0x070d1c,
    roughness: 0.42,
    metalness: 0.25,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.position.y = -0.14;
  floorMesh.receiveShadow = !isSoftwareGl;
  stageGroup.add(floorMesh);

  // Sculpted 3-part studio pedestal
  const baseRingGeo = new THREE.CylinderGeometry(1.42, 1.56, 0.14, 64);
  const baseRingMat = new THREE.MeshPhysicalMaterial({
    color: 0x0f172a,
    roughness: 0.26,
    metalness: 0.82,
    clearcoat: 0.55,
  });
  const baseRing = new THREE.Mesh(baseRingGeo, baseRingMat);
  baseRing.position.y = -0.07;
  baseRing.receiveShadow = !isSoftwareGl;
  stageGroup.add(baseRing);

  const neonTrimGeo = new THREE.TorusGeometry(1.42, 0.018, 16, 72);
  neonTrimGeo.rotateX(Math.PI / 2);
  const neonTrimMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.4,
    roughness: 0.2,
    metalness: 0.4,
  });
  const neonTrim = new THREE.Mesh(neonTrimGeo, neonTrimMat);
  neonTrim.position.y = 0.01;
  stageGroup.add(neonTrim);

  const topDiscGeo = new THREE.CylinderGeometry(1.36, 1.38, 0.04, 64);
  const topDiscMat = new THREE.MeshPhysicalMaterial({
    color: 0x162238,
    roughness: 0.22,
    metalness: 0.65,
    clearcoat: 0.7,
  });
  const topDisc = new THREE.Mesh(topDiscGeo, topDiscMat);
  topDisc.position.y = 0.015;
  topDisc.receiveShadow = !isSoftwareGl;
  stageGroup.add(topDisc);

  // Soft Radial Contact Shadow Plane
  const contactTex = createContactShadowTexture();
  const contactGeo = new THREE.PlaneGeometry(2.3, 2.3);
  contactGeo.rotateX(-Math.PI / 2);
  const contactMat = new THREE.MeshBasicMaterial({
    map: contactTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.68,
  });
  const contactShadowMesh = new THREE.Mesh(contactGeo, contactMat);
  contactShadowMesh.position.y = 0.045;
  stageGroup.add(contactShadowMesh);

  // Ambient Studio Dust Particles (Instanced / Points)
  const particleCount = 65;
  const pPos = new Float32Array(particleCount * 3);
  for (let i = 0; i < particleCount; i++) {
    const ang = (i * 137.5 * Math.PI) / 180;
    const rad = 1.1 + ((i * 29) % 24) * 0.14;
    pPos[i * 3] = Math.cos(ang) * rad;
    pPos[i * 3 + 1] = -0.9 + ((i * 37) % 100) * 0.032;
    pPos[i * 3 + 2] = Math.sin(ang) * rad * 0.7 - 0.6;
  }
  const particleGeo = new THREE.BufferGeometry();
  particleGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const particleMat = new THREE.PointsMaterial({
    color: 0xbae6fd,
    size: 0.032,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const particles = new THREE.Points(particleGeo, particleMat);
  scene.add(particles);

  // Kinetic 3D Intro Group (Orbital metallic rings + faceted emblem core)
  const introGroup = new THREE.Group();
  introGroup.position.set(0, 0.15, 0);
  scene.add(introGroup);

  const ringMatCyan = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    metalness: 0.92,
    roughness: 0.14,
    clearcoat: 0.8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.28,
  });
  const ringMatGold = new THREE.MeshPhysicalMaterial({
    color: 0xf59e0b,
    metalness: 0.94,
    roughness: 0.16,
    clearcoat: 0.8,
    emissive: 0xb45309,
    emissiveIntensity: 0.22,
  });
  const introOuterGeo = new THREE.TorusGeometry(1.18, 0.038, 20, 80);
  const introMidGeo = new THREE.TorusGeometry(0.92, 0.032, 18, 72);
  const introInnerGeo = new THREE.TorusGeometry(0.68, 0.028, 16, 64);

  const introOuterRing = new THREE.Mesh(introOuterGeo, ringMatCyan);
  const introMidRing = new THREE.Mesh(introMidGeo, ringMatGold);
  const introInnerRing = new THREE.Mesh(introInnerGeo, ringMatCyan);

  // Central faceted prism crystal (ExtrudeGeometry with bevels)
  const hexShape = new THREE.Shape();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const x = Math.cos(a) * 0.34;
    const y = Math.sin(a) * 0.34;
    if (i === 0) hexShape.moveTo(x, y);
    else hexShape.lineTo(x, y);
  }
  hexShape.closePath();
  const crystalGeo = new THREE.ExtrudeGeometry(hexShape, {
    depth: 0.18,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 1,
    bevelSize: 0.05,
    bevelThickness: 0.05,
  });
  crystalGeo.center();
  const crystalMat = new THREE.MeshPhysicalMaterial({
    color: 0x0ea5e9,
    metalness: 0.35,
    roughness: 0.1,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    emissive: 0x0369a1,
    emissiveIntensity: 0.32,
  });
  const crystalMesh = new THREE.Mesh(crystalGeo, crystalMat);

  introGroup.add(introOuterRing, introMidRing, introInnerRing, crystalMesh);
  introGroup.visible = false;

  // Build sculpted 3D groups for each isolated angle cutout
  const microBumpTex = createMicroGrainBumpTexture();
  const angleModels = cutouts.map((cutout, idx) => {
    const altCutout = cutouts.length > 1 ? cutouts[(idx + 1) % cutouts.length] : null;
    const built = buildSculptedProductMeshGroup({
      frontCutout: cutout,
      backCutout: altCutout,
      microBumpTex,
      maxAnisotropy: renderer.capabilities.getMaxAnisotropy(),
    });
    built.group.visible = false;
    scene.add(built.group);
    return built;
  });

  // Reusable lookAt vector to eliminate per-frame allocations
  const _lookTarget = new THREE.Vector3(0, 0.04, 0);

  return {
    isWebglActive: true,
    isSoftwareWebgl: isSoftwareGl,

    renderIntroFrame(targetCtx, targetWidth, targetHeight, timeSec, introProgress) {
      const p = clamp(introProgress, 0, 1);
      introGroup.visible = true;
      angleModels.forEach((m) => {
        m.group.visible = false;
      });
      contactShadowMesh.visible = true;

      // Dynamic camera dolly-in during 2-second kinetic intro
      const camZ = 4.9 - smoothstep(0, 0.65, p) * 1.15 - smoothstep(0.75, 1, p) * 0.45;
      camera.position.set(Math.sin(p * Math.PI) * 0.28, 0.34 - p * 0.08, camZ);
      _lookTarget.set(0, 0.12, 0);
      camera.lookAt(_lookTarget);

      // Sleek counter-rotating orbital gyro rings locking into plane
      const lock = smoothstep(0.15, 0.72, p);
      const explode = smoothstep(0.76, 1.0, p);
      const scaleVal = (0.65 + lock * 0.42) * (1 + explode * 0.65);
      introGroup.scale.setScalar(scaleVal);

      introOuterRing.rotation.set(
        (1 - lock) * 1.1 + p * 0.8,
        p * Math.PI * 1.4,
        p * 0.6
      );
      introMidRing.rotation.set(
        -0.5 + p * 1.6,
        -p * Math.PI * 1.8,
        (1 - lock) * 0.8
      );
      introInnerRing.rotation.set(
        p * Math.PI * 1.2,
        0.4 - p * 1.3,
        -p * 1.1
      );
      crystalMesh.rotation.set(0.35 + p * 1.1, p * Math.PI * 2.2, 0.15);

      particles.rotation.y = timeSec * 0.08;
      neonTrim.rotation.z = timeSec * 0.4;

      renderer.render(scene, camera);

      targetCtx.save();
      targetCtx.imageSmoothingEnabled = true;
      targetCtx.imageSmoothingQuality = 'high';
      targetCtx.drawImage(renderer.domElement, 0, 0, targetWidth, targetHeight);
      targetCtx.restore();

      drawIntroTypographyOverlay(targetCtx, targetWidth, targetHeight, p);
    },

    renderProductFrame(targetCtx, targetWidth, targetHeight, params) {
      introGroup.visible = false;
      contactShadowMesh.visible = true;

      const idx = clamp(Math.floor(params.angleIndex), 0, angleModels.length - 1);
      const activeModel = angleModels[idx];
      angleModels.forEach((m, i) => {
        m.group.visible = i === idx;
      });

      const t = params.timeSec;
      const focusMode: ShowcaseFocusMode = params.focusMode || 'orbit_360';
      const zoomBoost = clamp(params.zoomBoost ?? 0, 0, 1);
      const orbitSpeed = params.orbitSpeedRad ?? 0.95;

      // Smooth weightless studio levitation above pedestal
      const floatY = Math.sin(t * 2.0) * 0.075;
      const baseHeightY = -0.14 + floatY;
      activeModel.group.position.set(0, baseHeightY, 0);

      // Continuous 360-degree studio orbit + gentle tilt sway
      // Keep yaw sweeping smoothly 360 deg without awkward abrupt cuts
      let yaw = t * orbitSpeed;
      let pitch = Math.sin(t * 1.15) * 0.085;
      let camX = Math.sin(t * 0.55) * 0.18;
      let camY = 0.24 + Math.cos(t * 0.7) * 0.06;
      let camZ = 4.25;
      let lookX = 0;
      let lookY = -0.08;

      if (focusMode === 'texture_macro') {
        const hs = activeModel.hotspots.texture;
        // Angle slightly oblique so directional studio softboxes glaze over leather pebble / weave texture
        yaw = Math.sin(t * 1.1) * 0.42;
        pitch = -0.06;
        camZ = 4.25 - zoomBoost * 1.65;
        camX = hs.nx * 0.55 + Math.sin(t * 0.9) * 0.22;
        camY = baseHeightY + hs.ny * 1.1 + 0.15;
        lookX = hs.nx * 0.65;
        lookY = baseHeightY + hs.ny * 1.05;
      } else if (focusMode === 'hardware_zipper') {
        const hs = activeModel.hotspots.hardware;
        // Glide closely to clasp / zipper / rings while rim lights glint across metal
        yaw = Math.sin(t * 1.35) * 0.48;
        pitch = -0.12;
        camZ = 4.25 - zoomBoost * 1.72;
        camX = hs.nx * 0.7 + Math.cos(t * 1.2) * 0.18;
        camY = baseHeightY + hs.ny * 1.25 + 0.12;
        lookX = hs.nx * 0.85;
        lookY = baseHeightY + hs.ny * 1.25;
      } else if (focusMode === 'interior_angle') {
        // Slightly elevated studio angle to showcase bag opening / capacity / secondary angle cleanly
        yaw = Math.sin(t * 0.95) * 0.52;
        pitch = 0.12;
        camZ = 4.0 - zoomBoost * 1.15;
        camX = Math.sin(t * 0.8) * 0.28;
        camY = 0.68 + Math.sin(t * 0.9) * 0.08;
        lookX = 0;
        lookY = baseHeightY + 0.12;
      } else {
        // Full 360° Smooth Studio Orbit
        camZ = 4.25 - zoomBoost * 0.55;
      }

      activeModel.group.rotation.set(pitch, yaw, Math.sin(t * 0.9) * 0.025);

      // Modulate contact shadow scale & opacity subtly with float height
      const floatNorm = (floatY + 0.075) / 0.15;
      contactShadowMesh.scale.setScalar(1.06 - floatNorm * 0.16);
      contactMat.opacity = 0.74 - floatNorm * 0.22;

      // Subtle orbiting highlight intensity across rotation
      rimCyan.position.set(Math.cos(t * 0.7) * -4.2, 2.5, Math.sin(t * 0.7) * -3.4);
      rimGold.position.set(Math.cos(t * 0.5 + 1.2) * 4.0, 2.0, Math.sin(t * 0.5 + 1.2) * -3.0);

      camera.position.set(camX, camY, camZ);
      _lookTarget.set(lookX, lookY, 0);
      camera.lookAt(_lookTarget);

      particles.rotation.y = t * 0.07;

      renderer.render(scene, camera);

      targetCtx.save();
      targetCtx.imageSmoothingEnabled = true;
      targetCtx.imageSmoothingQuality = 'high';
      targetCtx.drawImage(renderer.domElement, 0, 0, targetWidth, targetHeight);
      targetCtx.restore();
    },

    dispose() {
      angleModels.forEach((m) => {
        scene.remove(m.group);
        m.dispose();
      });
      introOuterGeo.dispose();
      introMidGeo.dispose();
      introInnerGeo.dispose();
      crystalGeo.dispose();
      ringMatCyan.dispose();
      ringMatGold.dispose();
      crystalMat.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      baseRingGeo.dispose();
      baseRingMat.dispose();
      neonTrimGeo.dispose();
      neonTrimMat.dispose();
      topDiscGeo.dispose();
      topDiscMat.dispose();
      contactGeo.dispose();
      contactMat.dispose();
      contactTex.dispose();
      particleGeo.dispose();
      particleMat.dispose();
      microBumpTex.dispose();
      envTarget.dispose();
      renderer.dispose();
    },
  };
}
