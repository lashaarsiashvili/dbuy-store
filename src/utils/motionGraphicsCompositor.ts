import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import { Product } from '../types';
import {
  buildDirectorFallbackScenes,
  CommercialAspectRatio,
  CommercialMotionStyle,
  CommercialMusicMood,
  CommercialResolutionPreset,
  CommercialScenePlan,
  CommercialVisualTheme,
  normalizeMotionStyle,
  sanitizeCommercialCopy,
  sanitizeSpokenVoiceoverScript,
  countWords,
  CommercialVoiceTone,
  CommercialVoiceAccent,
} from './videoPromptOptimizer';
import {
  PromoVideoGenerationProgress,
  PromoVideoGenerationResult,
  renderCommercialAudioMix,
  pickBestEnglishVoice,
  isBrowserSpeechSynthesisSupported,
  stopBrowserSpeechSynthesis,
} from './tiktokVideoGenerator';

export const DBUY_OUTRO_DURATION_SEC = 2.5;
const TARGET_FPS = 60;
const SAMPLE_RATE = 44100;
const CHANNELS = 2;
const SCENE_TRANSITION_SEC = 0.28;

// ============================================================================
// Cubic-Bezier & Spring Easing Math (Zero Boring Linear Zoom!)
// ============================================================================
function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Exact 1D Cubic-Bezier solver (Newton-Raphson) matching CSS cubic-bezier(x1, y1, x2, y2).
 */
function cubicBezier(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  tInput: number
): number {
  const x = clamp(tInput, 0, 1);
  if (x <= 0) return 0;
  if (x >= 1) return 1;

  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;

  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;

  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sampleDerivX = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t;

  let t = x;
  for (let i = 0; i < 6; i++) {
    const err = sampleX(t) - x;
    if (Math.abs(err) < 1e-5) break;
    const d = sampleDerivX(t);
    if (Math.abs(d) < 1e-6) break;
    t = clamp(t - err / d, 0, 1);
  }
  return sampleY(t);
}

const easeWhipOut = (t: number) => cubicBezier(0.16, 1, 0.3, 1, t);
const easeWhipIn = (t: number) => cubicBezier(0.7, 0, 0.84, 0, t);
const easeInOutExpo = (t: number) => cubicBezier(0.65, 0, 0.35, 1, t);
const easeSpringOvershoot = (t: number) => cubicBezier(0.22, 1.32, 0.36, 1, t);
const easeOutQuart = (t: number) => 1 - Math.pow(1 - clamp(t, 0, 1), 4);

function hexToRgb(hex?: string): [number, number, number] | null {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex.trim())) return null;
  const clean = hex.trim().slice(1);
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function rgbStr(rgb: [number, number, number], alpha = 1): string {
  return `rgba(${Math.round(rgb[0])}, ${Math.round(rgb[1])}, ${Math.round(rgb[2])}, ${alpha})`;
}

function mixRgb(
  a: [number, number, number],
  b: [number, number, number],
  t: number
): [number, number, number] {
  const k = clamp(t, 0, 1);
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
}

// ============================================================================
// Safe Cross-Origin Image Loading, Color Extraction & Pre-Blurred Cache
// ============================================================================
interface PreparedMotionPhoto {
  img: HTMLImageElement;
  url: string;
  aspect: number;
  isBrightStudioBg: boolean;
  accentRgb: [number, number, number];
  secondaryRgb: [number, number, number];
  blurredBackdrop: HTMLCanvasElement;
  cutoutCanvas?: HTMLCanvasElement;
  rimSilhouetteCanvas?: HTMLCanvasElement;
}

function resolveCanvasSafeUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:') || trimmed.startsWith('/')) {
    return trimmed;
  }
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    try {
      const u = new URL(trimmed);
      if (typeof window !== 'undefined' && u.origin === window.location.origin) {
        return trimmed;
      }
    } catch {
      // Proxy cross-origin
    }
    return `/api/image-proxy?url=${encodeURIComponent(trimmed)}`;
  }
  return trimmed;
}

async function loadImageElement(url: string): Promise<HTMLImageElement | null> {
  const safeUrl = resolveCanvasSafeUrl(url);
  if (!safeUrl) return null;

  const tryLoad = (src: string, withCrossOrigin = true): Promise<HTMLImageElement | null> =>
    new Promise((resolve) => {
      const img = new Image();
      if (withCrossOrigin) {
        img.crossOrigin = 'anonymous';
      }
      const timer = window.setTimeout(() => resolve(null), 10000);
      img.onload = () => {
        window.clearTimeout(timer);
        resolve(img.naturalWidth > 0 && img.naturalHeight > 0 ? img : null);
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        resolve(null);
      };
      img.src = src;
    });

  // CORS-safe fetch -> Blob -> DataURL primary loader (prevents tainted canvas on R2 CDN)
  if (!safeUrl.startsWith('data:') && !safeUrl.startsWith('blob:')) {
    try {
      const res = await fetch(safeUrl, { mode: 'cors' });
      if (res.ok) {
        const blob = await res.blob();
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('FileReader error'));
          reader.readAsDataURL(blob);
        });
        if (dataUrl) {
          const loadedFromBlob = await tryLoad(dataUrl, false);
          if (loadedFromBlob) return loadedFromBlob;
        }
      }
    } catch {
      // Fall through to Image fallback
    }
  }

  const primary = await tryLoad(safeUrl, true);
  if (primary) return primary;
  if (safeUrl.startsWith('/')) {
    const localFallback = await tryLoad(safeUrl, false);
    if (localFallback) return localFallback;
  }
  if (safeUrl !== url && /^https?:\/\//i.test(url)) {
    return tryLoad(url, true);
  }
  return null;
}

export interface InlineAiImagePayload {
  base64: string;
  mimeType: string;
}

/**
 * Converts selected product photo URLs into compact base64 JPEG payloads
 * for multimodal Gemini AI Director analysis (100% Free-Tier).
 */
export async function prepareProductImagesForAi(
  urls: string[],
  options?: {
    maxDim?: number;
    maxCount?: number;
    quality?: number;
  }
): Promise<InlineAiImagePayload[]> {
  const maxDim = options?.maxDim ?? 512;
  const maxCount = options?.maxCount ?? 4;
  const quality = options?.quality ?? 0.8;
  const uniqueUrls = Array.from(new Set(urls.filter(Boolean))).slice(0, maxCount);

  const loaded = await Promise.all(uniqueUrls.map((u) => loadImageElement(u)));
  const payloads: InlineAiImagePayload[] = [];

  for (const img of loaded) {
    if (!img) continue;
    try {
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
      const targetW = Math.max(64, Math.round(img.naturalWidth * scale));
      const targetH = Math.max(64, Math.round(img.naturalHeight * scale));
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, targetW, targetH);

      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : '';
      if (base64) {
        payloads.push({ base64, mimeType: 'image/jpeg' });
      }
    } catch {
      // Skip tainted/unreadable images cleanly
    }
  }

  return payloads;
}

function createPreblurredBackdrop(img: HTMLImageElement): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 240;
  c.height = 240;
  const ctx = c.getContext('2d');
  if (ctx) {
    try {
      ctx.filter = 'blur(18px) saturate(1.35)';
    } catch {
      // Ignore if filter unsupported
    }
    const scale = Math.max(c.width / img.naturalWidth, c.height / img.naturalHeight) * 1.15;
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    ctx.drawImage(img, (c.width - dw) / 2, (c.height - dh) / 2, dw, dh);
  }
  return c;
}

function createCutoutProductCanvas(
  img: HTMLImageElement,
  accentRgb: [number, number, number]
): {
  cutoutCanvas: HTMLCanvasElement;
  rimSilhouetteCanvas: HTMLCanvasElement;
  hasRemovedBg: boolean;
} {
  const w = img.naturalWidth || img.width || 400;
  const h = img.naturalHeight || img.height || 400;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.drawImage(img, 0, 0, w, h);
  }

  // Generate rim silhouette canvas using pure GPU-safe globalCompositeOperation without getImageData
  const rimCanvas = document.createElement('canvas');
  rimCanvas.width = Math.min(640, w);
  rimCanvas.height = Math.min(640, h);
  const rimCtx = rimCanvas.getContext('2d');
  if (rimCtx) {
    rimCtx.drawImage(c, 0, 0, rimCanvas.width, rimCanvas.height);
    rimCtx.globalCompositeOperation = 'source-in';
    rimCtx.fillStyle = rgbStr(accentRgb, 1);
    rimCtx.fillRect(0, 0, rimCanvas.width, rimCanvas.height);
  }

  return {
    cutoutCanvas: c,
    rimSilhouetteCanvas: rimCanvas,
    hasRemovedBg: false,
  };
}

function analyzePhotoForMotion(
  img: HTMLImageElement,
  url: string,
  directorAccentRgb: [number, number, number] | null
): PreparedMotionPhoto {
  const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
  const accentRgb: [number, number, number] = directorAccentRgb || [13, 146, 255];
  const secondaryRgb: [number, number, number] = [56, 189, 248];

  const cutout = createCutoutProductCanvas(img, accentRgb);

  return {
    img,
    url,
    aspect,
    isBrightStudioBg: false,
    accentRgb,
    secondaryRgb,
    blurredBackdrop: createPreblurredBackdrop(img),
    cutoutCanvas: cutout.cutoutCanvas,
    rimSilhouetteCanvas: cutout.rimSilhouetteCanvas,
  };
}

// ============================================================================
// Procedural Transition Whoosh SFX & DBuy Outro Brand Chime Injection
// ============================================================================
function overlayTransitionSfxIntoAudioBuffer(
  audioBuffer: AudioBuffer,
  cutTimesSec: number[],
  outroStartSec: number
): void {
  const sr = audioBuffer.sampleRate;
  const totalSamples = audioBuffer.length;
  const left = audioBuffer.getChannelData(0);
  const right = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : null;

  // 1. Crisp filtered air-whoosh / whip-snap SFX at each scene cut
  for (const cutTime of cutTimesSec) {
    const startSec = Math.max(0, cutTime - 0.12);
    const durSec = 0.24;
    const startIdx = Math.floor(startSec * sr);
    const len = Math.min(Math.floor(durSec * sr), totalSamples - startIdx);
    if (len <= 0) continue;

    let lp = 0;
    let seed = Math.floor(cutTime * 9973) + 1337;
    for (let i = 0; i < len; i++) {
      const p = i / len;
      // Fast bell envelope peaking right at the cut point
      const env = Math.sin(p * Math.PI) * Math.pow(1 - Math.abs(p - 0.5) * 1.4, 1.2);
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const white = (seed / 0xffffffff) * 2 - 1;
      const cutoff = 0.04 + Math.sin(p * Math.PI) * 0.22;
      lp += cutoff * (white - lp);
      const subHit = p > 0.42 && p < 0.72
        ? Math.sin((p - 0.42) * Math.PI * 14) * Math.exp(-(p - 0.42) * 12) * 0.16
        : 0;
      const s = clamp((lp * 0.22 * Math.max(0, env) + subHit) * 0.75, -0.35, 0.35);
      const idx = startIdx + i;
      left[idx] = clamp(left[idx] + s, -0.98, 0.98);
      if (right) {
        right[idx] = clamp(right[idx] + s * 0.96, -0.98, 0.98);
      }
    }
  }

  // 2. Uplifting crystalline brand shimmer chord at the 2.5s DBuy Outro reveal
  const chimeNotes = [523.25, 659.25, 783.99, 1046.5]; // C5 - E5 - G5 - C6
  chimeNotes.forEach((freq, nIdx) => {
    const noteStart = outroStartSec + nIdx * 0.075;
    const noteDur = 1.15;
    const startIdx = Math.floor(noteStart * sr);
    const len = Math.min(Math.floor(noteDur * sr), totalSamples - startIdx);
    if (len <= 0 || startIdx < 0) return;

    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const attack = Math.min(1, t / 0.018);
      const decay = Math.exp(-t * 3.4);
      const tone =
        (Math.sin(2 * Math.PI * freq * t) + 0.28 * Math.sin(2 * Math.PI * freq * 2 * t)) *
        0.048 *
        attack *
        decay;
      const idx = startIdx + i;
      left[idx] = clamp(left[idx] + tone, -0.98, 0.98);
      if (right) {
        right[idx] = clamp(right[idx] + tone, -0.98, 0.98);
      }
    }
  });
}

// ============================================================================
// Canvas Drawing Primitives & Official DBuy Brand Mark
// ============================================================================
function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * Draws the official DBuy 3D Blue Shopping Bag Logo with White Checkmark
 * matching src/components/BrandLogo.tsx (bag-cart) vector geometry.
 */
function drawOfficialDBuyBagLogo(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  sizePx: number
) {
  const scale = sizePx / 48;
  ctx.save();
  ctx.translate(centerX - sizePx / 2, centerY - sizePx / 2);
  ctx.scale(scale, scale);

  const backHandle = new Path2D(
    'M19.5 14.5V10.5C19.5 6.8 22.4 4.2 26 4.2C29.6 4.2 32.5 6.8 32.5 10.5V14.5'
  );
  ctx.strokeStyle = '#0037B3';
  ctx.lineWidth = 3.1;
  ctx.lineCap = 'round';
  ctx.stroke(backHandle);

  const innerRim = new Path2D('M10 13.5L31 12.2L39.5 14.8L29.5 16Z');
  ctx.fillStyle = '#002B94';
  ctx.fill(innerRim);

  const sideGrad = ctx.createLinearGradient(29, 13, 41, 41);
  sideGrad.addColorStop(0, '#0052E8');
  sideGrad.addColorStop(1, '#0035B5');
  const sidePath = new Path2D(
    'M29.5 13.2L39.5 14.8L41.5 36.5C41.7 38.7 40.2 40.6 38 41L29.5 42.5V13.2Z'
  );
  ctx.fillStyle = sideGrad;
  ctx.fill(sidePath);

  const frontGrad = ctx.createLinearGradient(6, 42, 30, 12);
  frontGrad.addColorStop(0, '#19B5FE');
  frontGrad.addColorStop(0.55, '#0D92FF');
  frontGrad.addColorStop(1, '#0066FF');
  const frontPath = new Path2D(
    'M8.5 16.5C8.7 14.5 10.3 13 12.3 13H28.5C30.5 13 32.1 14.5 32.3 16.5L34 38.2C34.2 40.7 32.2 42.8 29.7 42.8H10.5C8 42.8 6 40.7 6.2 38.2L8.5 16.5Z'
  );
  ctx.fillStyle = frontGrad;
  ctx.fill(frontPath);

  const handleGrad = ctx.createLinearGradient(12, 4, 26, 16);
  handleGrad.addColorStop(0, '#1D63F0');
  handleGrad.addColorStop(1, '#003EC2');
  const frontHandle = new Path2D(
    'M13 16V11.2C13 7.2 15.9 4.5 19.6 4.5C23.3 4.5 26.2 7.2 26.2 11.2V16'
  );
  ctx.strokeStyle = handleGrad;
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.stroke(frontHandle);

  const checkPath = new Path2D('M15.2 27.5L19.2 31.8L25.8 23.8');
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 3.3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(checkPath);

  ctx.restore();
}

// ============================================================================
// Multi-Layer Studio Backdrop (Ambient Color Glow + Perspective Grid + Particles)
// ============================================================================
interface StudioParticle {
  x: number;
  y: number;
  radius: number;
  speedY: number;
  driftX: number;
  phase: number;
  alpha: number;
}

function generateStudioParticles(count: number): StudioParticle[] {
  const particles: StudioParticle[] = [];
  let seed = 42019;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };
  for (let i = 0; i < count; i++) {
    particles.push({
      x: rand(),
      y: rand(),
      radius: 1.5 + rand() * 4.5,
      speedY: 0.025 + rand() * 0.06,
      driftX: (rand() - 0.5) * 0.035,
      phase: rand() * Math.PI * 2,
      alpha: 0.16 + rand() * 0.36,
    });
  }
  return particles;
}

function renderDynamicStudioBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  t: number,
  accentRgb: [number, number, number],
  secondaryRgb: [number, number, number],
  blurredBackdrop: HTMLCanvasElement | null,
  visualTheme: CommercialVisualTheme,
  particles: StudioParticle[],
  bpm: number
) {
  const scaleFactor = Math.min(width, height) / 720;
  const beatPhase = (t * (bpm / 60)) % 1;
  const beatPulse = Math.pow(1 - beatPhase, 3);

  // Layer 1: Rich Base Studio Gradient matched to visual theme
  const baseGrad = ctx.createLinearGradient(0, 0, width * 0.35, height);
  if (visualTheme === 'lifestyle_home') {
    baseGrad.addColorStop(0, '#17141F');
    baseGrad.addColorStop(0.5, '#1F1B2C');
    baseGrad.addColorStop(1, '#0D0C14');
  } else if (visualTheme === 'minimalist_studio') {
    baseGrad.addColorStop(0, '#0B1325');
    baseGrad.addColorStop(0.5, '#13203A');
    baseGrad.addColorStop(1, '#070C17');
  } else {
    baseGrad.addColorStop(0, '#040814');
    baseGrad.addColorStop(0.5, '#091224');
    baseGrad.addColorStop(1, '#03060E');
  }
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, width, height);

  // Layer 2: Blurred Ambient Product Echo (2.5D Counter-Parallax)
  if (blurredBackdrop) {
    ctx.save();
    ctx.globalAlpha = visualTheme === 'tech_modern' ? 0.24 : 0.3;
    const parallaxX = Math.sin(t * 0.7) * width * 0.035;
    const parallaxY = Math.cos(t * 0.55) * height * 0.025;
    const drawScale = 1.18 + beatPulse * 0.03;
    const dw = width * drawScale;
    const dh = height * drawScale;
    ctx.drawImage(
      blurredBackdrop,
      (width - dw) / 2 + parallaxX,
      (height - dh) / 2 + parallaxY,
      dw,
      dh
    );
    ctx.restore();
  }

  // Layer 3: Dynamic 4-Node Animated Dark Gradient Mesh & Ambient Aura
  const mesh1X = width * (0.24 + Math.sin(t * 0.75) * 0.14);
  const mesh1Y = height * (0.26 + Math.cos(t * 0.6) * 0.09);
  const mesh1R = Math.max(width, height) * (0.48 + beatPulse * 0.08);
  const mesh1 = ctx.createRadialGradient(mesh1X, mesh1Y, 12, mesh1X, mesh1Y, mesh1R);
  mesh1.addColorStop(0, rgbStr(accentRgb, 0.38 + beatPulse * 0.1));
  mesh1.addColorStop(0.5, rgbStr(accentRgb, 0.09));
  mesh1.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = mesh1;
  ctx.fillRect(0, 0, width, height);

  const mesh2X = width * (0.76 - Math.cos(t * 0.68) * 0.13);
  const mesh2Y = height * (0.34 + Math.sin(t * 0.72) * 0.09);
  const mesh2R = Math.max(width, height) * 0.44;
  const mesh2 = ctx.createRadialGradient(mesh2X, mesh2Y, 12, mesh2X, mesh2Y, mesh2R);
  mesh2.addColorStop(0, rgbStr(secondaryRgb, 0.28));
  mesh2.addColorStop(0.55, rgbStr(secondaryRgb, 0.06));
  mesh2.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = mesh2;
  ctx.fillRect(0, 0, width, height);

  const mesh3X = width * (0.3 + Math.cos(t * 0.8) * 0.12);
  const mesh3Y = height * (0.78 - Math.sin(t * 0.65) * 0.07);
  const mesh3R = Math.max(width, height) * 0.4;
  const mesh3 = ctx.createRadialGradient(mesh3X, mesh3Y, 10, mesh3X, mesh3Y, mesh3R);
  mesh3.addColorStop(0, 'rgba(14, 165, 233, 0.2)');
  mesh3.addColorStop(0.6, 'rgba(14, 165, 233, 0.03)');
  mesh3.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = mesh3;
  ctx.fillRect(0, 0, width, height);

  const mesh4X = width * (0.72 + Math.sin(t * 0.62) * 0.1);
  const mesh4Y = height * (0.74 + Math.cos(t * 0.68) * 0.08);
  const mesh4R = Math.max(width, height) * 0.42;
  const mesh4 = ctx.createRadialGradient(mesh4X, mesh4Y, 10, mesh4X, mesh4Y, mesh4R);
  mesh4.addColorStop(0, 'rgba(99, 102, 241, 0.18)');
  mesh4.addColorStop(0.55, 'rgba(99, 102, 241, 0.03)');
  mesh4.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = mesh4;
  ctx.fillRect(0, 0, width, height);

  // Layer 4: Animated 3D Perspective Studio Grid (lower floor + subtle upper tech grid)
  ctx.save();
  const horizonY = height * 0.64;
  ctx.strokeStyle = rgbStr(accentRgb, 0.14 + beatPulse * 0.04);
  ctx.lineWidth = Math.max(1, 1.2 * scaleFactor);

  // Perspective radiating lines
  const gridCols = 10;
  for (let i = -gridCols; i <= gridCols; i++) {
    const topX = width / 2 + i * (width * 0.085);
    const botX = width / 2 + i * (width * 0.26);
    ctx.beginPath();
    ctx.moveTo(topX, horizonY);
    ctx.lineTo(botX, height);
    ctx.stroke();
  }

  // Forward-gliding perspective horizontal rings
  const gridRows = 8;
  const scrollOffset = (t * 0.55) % 1;
  for (let r = 0; r < gridRows; r++) {
    const depth = (r + scrollOffset) / gridRows;
    const easedDepth = depth * depth;
    const y = horizonY + easedDepth * (height - horizonY);
    ctx.globalAlpha = clamp(depth * 0.75, 0, 0.65);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  ctx.restore();

  // Layer 5: Floating Luminous Studio Dust / Bokeh Particles
  ctx.save();
  for (const p of particles) {
    const px = ((p.x + t * p.driftX + Math.sin(t * 1.1 + p.phase) * 0.012) % 1 + 1) % 1;
    const py = ((p.y - t * p.speedY) % 1 + 1) % 1;
    const twinkle = 0.55 + 0.45 * Math.sin(t * 3.2 + p.phase);
    const x = px * width;
    const y = py * height;
    const rad = p.radius * scaleFactor * (0.9 + beatPulse * 0.25);

    ctx.globalAlpha = p.alpha * twinkle;
    ctx.fillStyle = p.phase > Math.PI ? '#FFFFFF' : rgbStr(accentRgb, 1);
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// ============================================================================
// Glowing Studio Pedestal & Ground Reflection Beneath 3D Product
// ============================================================================
function renderGlowingStudioPedestal(
  ctx: CanvasRenderingContext2D,
  stageCenterX: number,
  pedestalCenterY: number,
  pedestalRadiusX: number,
  pedestalRadiusY: number,
  accentRgb: [number, number, number],
  pedestalRgb: [number, number, number],
  beatPulse: number,
  productHoverOffsetY: number,
  scaleFactor: number
) {
  ctx.save();
  // 1. Ambient Floor Spotlight Glow
  const floorGlow = ctx.createRadialGradient(
    stageCenterX,
    pedestalCenterY,
    pedestalRadiusX * 0.1,
    stageCenterX,
    pedestalCenterY,
    pedestalRadiusX * 1.55
  );
  floorGlow.addColorStop(0, rgbStr(accentRgb, 0.32 + beatPulse * 0.12));
  floorGlow.addColorStop(0.48, rgbStr(accentRgb, 0.08));
  floorGlow.addColorStop(1, 'rgba(4, 8, 20, 0)');
  ctx.fillStyle = floorGlow;
  ctx.beginPath();
  ctx.ellipse(stageCenterX, pedestalCenterY, pedestalRadiusX * 1.55, pedestalRadiusY * 1.6, 0, 0, Math.PI * 2);
  ctx.fill();

  // 2. Multi-tier Sleek Pedestal Disc Base (cylinder depth)
  const discDepth = Math.max(10, 16 * scaleFactor);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
  ctx.beginPath();
  ctx.ellipse(stageCenterX, pedestalCenterY + discDepth, pedestalRadiusX, pedestalRadiusY, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cylinder rim extrusion gradient
  const cylGrad = ctx.createLinearGradient(stageCenterX - pedestalRadiusX, 0, stageCenterX + pedestalRadiusX, 0);
  cylGrad.addColorStop(0, rgbStr(pedestalRgb, 0.9));
  cylGrad.addColorStop(0.5, 'rgba(40, 58, 88, 0.95)');
  cylGrad.addColorStop(1, rgbStr(pedestalRgb, 0.9));
  ctx.fillStyle = cylGrad;
  ctx.fillRect(stageCenterX - pedestalRadiusX, pedestalCenterY, pedestalRadiusX * 2, discDepth);
  ctx.beginPath();
  ctx.ellipse(stageCenterX, pedestalCenterY + discDepth, pedestalRadiusX, pedestalRadiusY, 0, 0, Math.PI);
  ctx.fill();

  // 3. Top Illuminated Platform Surface
  const topGrad = ctx.createRadialGradient(
    stageCenterX,
    pedestalCenterY - pedestalRadiusY * 0.2,
    pedestalRadiusX * 0.05,
    stageCenterX,
    pedestalCenterY,
    pedestalRadiusX
  );
  topGrad.addColorStop(0, '#FFFFFF');
  topGrad.addColorStop(0.25, rgbStr(accentRgb, 0.5));
  topGrad.addColorStop(0.65, 'rgba(15, 23, 42, 0.96)');
  topGrad.addColorStop(1, 'rgba(8, 14, 28, 0.98)');
  ctx.fillStyle = topGrad;
  ctx.beginPath();
  ctx.ellipse(stageCenterX, pedestalCenterY, pedestalRadiusX, pedestalRadiusY, 0, 0, Math.PI * 2);
  ctx.fill();

  // 4. Concentric Glowing Neon Rings on Pedestal Top
  ctx.strokeStyle = rgbStr(accentRgb, 0.88 + beatPulse * 0.12);
  ctx.lineWidth = Math.max(1.8, 2.5 * scaleFactor);
  ctx.beginPath();
  ctx.ellipse(stageCenterX, pedestalCenterY, pedestalRadiusX, pedestalRadiusY, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
  ctx.lineWidth = Math.max(1, 1.4 * scaleFactor);
  ctx.beginPath();
  ctx.ellipse(stageCenterX, pedestalCenterY, pedestalRadiusX * 0.72, pedestalRadiusY * 0.72, 0, 0, Math.PI * 2);
  ctx.stroke();

  // 5. Dynamic Hover Cast Shadow of Product onto Pedestal
  const shadowDist = Math.max(0.6, 1 - productHoverOffsetY / (30 * scaleFactor));
  const shadowScale = lerp(0.85, 1.05, shadowDist);
  const shadowAlpha = lerp(0.42, 0.78, shadowDist);
  ctx.fillStyle = `rgba(0, 0, 0, ${shadowAlpha})`;
  ctx.beginPath();
  ctx.ellipse(
    stageCenterX,
    pedestalCenterY + 2 * scaleFactor,
    pedestalRadiusX * 0.54 * shadowScale,
    pedestalRadiusY * 0.46 * shadowScale,
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();

  ctx.restore();
}

// ============================================================================
// 5-Star Customer Rating Pop-Up Badge (Social Proof Animation)
// ============================================================================
function render5StarRatingBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  score: number,
  reviewCount: number,
  alpha: number,
  scale: number,
  scaleFactor: number
) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  const starFont = `900 ${Math.round(16 * scaleFactor)}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
  const textFont = `900 ${Math.round(14 * scaleFactor)}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
  const subFont = `700 ${Math.round(11 * scaleFactor)}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;

  const stars = '★★★★★';
  const scoreText = `${score.toFixed(1)} / 5.0`;
  const reviewText = `${reviewCount.toLocaleString()}+ Reviews`;

  const badgeW = 240 * scaleFactor;
  const badgeH = 54 * scaleFactor;

  // Frosted glassmorphism backing
  ctx.shadowColor = 'rgba(250, 204, 21, 0.42)';
  ctx.shadowBlur = 22 * scaleFactor;
  ctx.fillStyle = 'rgba(8, 14, 28, 0.9)';
  drawRoundedRect(ctx, -badgeW / 2, -badgeH / 2, badgeW, badgeH, 16 * scaleFactor);
  ctx.fill();
  ctx.shadowBlur = 0;

  // Golden glow border
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.75)';
  ctx.lineWidth = 1.8 * scaleFactor;
  drawRoundedRect(ctx, -badgeW / 2, -badgeH / 2, badgeW, badgeH, 16 * scaleFactor);
  ctx.stroke();

  // Golden stars
  ctx.fillStyle = '#FBBF24';
  ctx.font = starFont;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(stars, -badgeW / 2 + 16 * scaleFactor, -badgeH / 2 + 18 * scaleFactor);

  // Score
  ctx.fillStyle = '#FFFFFF';
  ctx.font = textFont;
  ctx.fillText(scoreText, -badgeW / 2 + 92 * scaleFactor, -badgeH / 2 + 18 * scaleFactor);

  // Verified reviews line
  ctx.fillStyle = '#94A3B8';
  ctx.font = subFont;
  ctx.fillText(`Official Customer Rating · ${reviewText}`, -badgeW / 2 + 16 * scaleFactor, -badgeH / 2 + 38 * scaleFactor);

  ctx.restore();
}

// ============================================================================
// Animated Kinetic Discount & Big Price Tag Badge
// ============================================================================
function renderKineticDiscountAndPriceBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  discountTag: string,
  priceText: string,
  alpha: number,
  scale: number,
  scaleFactor: number,
  accentRgb: [number, number, number]
) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  ctx.font = `900 ${Math.round(18 * scaleFactor)}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
  const discW = discountTag ? ctx.measureText(discountTag).width + 28 * scaleFactor : 0;
  ctx.font = `900 ${Math.round(22 * scaleFactor)}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
  const priceW = ctx.measureText(priceText).width + 30 * scaleFactor;
  const totalW = (discW > 0 ? discW + 12 * scaleFactor : 0) + priceW;
  const badgeH = 50 * scaleFactor;

  let startX = -totalW / 2;

  if (discountTag && discW > 0) {
    // Glowing discount pill (e.g. -28% OFF)
    ctx.shadowColor = 'rgba(239, 68, 68, 0.55)';
    ctx.shadowBlur = 20 * scaleFactor;
    const discGrad = ctx.createLinearGradient(startX, 0, startX + discW, 0);
    discGrad.addColorStop(0, '#DC2626');
    discGrad.addColorStop(1, '#EF4444');
    ctx.fillStyle = discGrad;
    drawRoundedRect(ctx, startX, -badgeH / 2, discW, badgeH, 15 * scaleFactor);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 1.6 * scaleFactor;
    drawRoundedRect(ctx, startX, -badgeH / 2, discW, badgeH, 15 * scaleFactor);
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 ${Math.round(17 * scaleFactor)}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(discountTag, startX + discW / 2, 1 * scaleFactor);

    startX += discW + 12 * scaleFactor;
  }

  // Price Card
  ctx.shadowColor = rgbStr(accentRgb, 0.45);
  ctx.shadowBlur = 24 * scaleFactor;
  ctx.fillStyle = 'rgba(8, 15, 32, 0.92)';
  drawRoundedRect(ctx, startX, -badgeH / 2, priceW, badgeH, 15 * scaleFactor);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.strokeStyle = rgbStr(accentRgb, 0.75);
  ctx.lineWidth = 2 * scaleFactor;
  drawRoundedRect(ctx, startX, -badgeH / 2, priceW, badgeH, 15 * scaleFactor);
  ctx.stroke();

  ctx.fillStyle = '#38BDF8';
  ctx.font = `900 ${Math.round(22 * scaleFactor)}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(priceText, startX + priceW / 2, 1 * scaleFactor);

  ctx.restore();
}

// ============================================================================
// Glassmorphism Spec Callout Card (Feature Specification Badge)
// ============================================================================
function renderGlassmorphismSpecCard(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  badge: string,
  detail: string,
  alpha: number,
  scale: number,
  scaleFactor: number,
  accentRgb: [number, number, number]
) {
  if (alpha <= 0 || (!badge && !detail)) return;
  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  const titleFont = `900 ${Math.round(15 * scaleFactor)}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
  const detailFont = `600 ${Math.round(12 * scaleFactor)}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;

  ctx.font = titleFont;
  const w1 = ctx.measureText(badge).width;
  ctx.font = detailFont;
  const w2 = ctx.measureText(detail).width;
  const cardW = Math.max(190 * scaleFactor, Math.max(w1, w2) + 56 * scaleFactor);
  const cardH = 54 * scaleFactor;

  // Frosted dark glass
  ctx.shadowColor = rgbStr(accentRgb, 0.38);
  ctx.shadowBlur = 22 * scaleFactor;
  ctx.fillStyle = 'rgba(7, 13, 26, 0.88)';
  drawRoundedRect(ctx, -cardW / 2, -cardH / 2, cardW, cardH, 16 * scaleFactor);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.strokeStyle = rgbStr(accentRgb, 0.6);
  ctx.lineWidth = 1.6 * scaleFactor;
  drawRoundedRect(ctx, -cardW / 2, -cardH / 2, cardW, cardH, 16 * scaleFactor);
  ctx.stroke();

  // Glowing pulse dot
  const dotX = -cardW / 2 + 20 * scaleFactor;
  ctx.fillStyle = rgbStr(accentRgb, 1);
  ctx.beginPath();
  ctx.arc(dotX, 0, 5.2 * scaleFactor, 0, Math.PI * 2);
  ctx.fill();

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  if (detail) {
    ctx.fillStyle = '#FFFFFF';
    ctx.font = titleFont;
    ctx.fillText(badge, dotX + 14 * scaleFactor, -cardH / 2 + 18 * scaleFactor);

    ctx.fillStyle = '#94A3B8';
    ctx.font = detailFont;
    ctx.fillText(detail, dotX + 14 * scaleFactor, -cardH / 2 + 37 * scaleFactor);
  } else {
    ctx.fillStyle = '#FFFFFF';
    ctx.font = titleFont;
    ctx.fillText(badge, dotX + 14 * scaleFactor, 1 * scaleFactor);
  }

  ctx.restore();
}

// ============================================================================
// 2.5D / 3D Product Stage Renderer with 4 Dynamic Motion Choreography Styles
// ============================================================================
function renderAnimatedProductStage(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  photo: PreparedMotionPhoto,
  motionStyle: CommercialMotionStyle,
  sceneProgress: number,
  sceneTimeSec: number,
  accentRgb: [number, number, number],
  transitionAlpha: number,
  isOutgoing: boolean,
  outgoingProgress: number,
  bpm: number
) {
  const isLandscape = width > height;
  const scaleFactor = Math.min(width, height) / 720;
  const beatPhase = (sceneTimeSec * (bpm / 60)) % 1;
  const beatHit = Math.pow(1 - beatPhase, 4);

  // Stage container geometry (zoomed-out framing in 9:16 + clears right 18% & bottom 25% Safe Zones)
  const stageCenterX = isLandscape ? width / 2 : width * 0.45;
  const stageCenterY = isLandscape ? height * 0.48 : height * 0.39;
  const maxStageW = isLandscape ? width * 0.46 : width * 0.64;
  const maxStageH = isLandscape ? height * 0.62 : height * 0.36;

  const photoAspect = photo.aspect;
  let cardW = maxStageW;
  let cardH = cardW / Math.max(0.55, Math.min(1.85, photoAspect));
  if (cardH > maxStageH) {
    cardH = maxStageH;
    cardW = cardH * Math.max(0.55, Math.min(1.85, photoAspect));
  }
  // Keep a sleek balanced minimum aspect ratio so cards feel sculptural
  cardW = Math.max(cardW, maxStageW * 0.72);
  cardH = Math.max(cardH, maxStageH * 0.68);

  const cornerR = 32 * scaleFactor;

  // Compute dynamic 2.5D / 3D transform parameters per motionStyle
  let tx = 0;
  let ty = Math.sin(sceneTimeSec * 2.6) * 8 * scaleFactor;
  let scaleX = 1;
  let scaleY = 1;
  let rotRad = 0;
  let skewX = 0;
  let skewY = 0;
  let shadowOffsetX = 0;
  let shadowOffsetY = 26 * scaleFactor;
  let ghostStrength = 0;
  let shockwaveProgress = -1;
  let lightSweepProgress = -1;

  const enterT = clamp(sceneTimeSec / 0.44, 0, 1);

  if (motionStyle === 'zoom_punch') {
    const punch = easeSpringOvershoot(enterT);
    const punchScale = lerp(0.58, 1.0, punch) + sceneProgress * 0.045 + beatHit * 0.022;
    scaleX = punchScale;
    scaleY = punchScale;
    ty += (1 - easeWhipOut(enterT)) * 45 * scaleFactor;
    rotRad = lerp(-0.045, 0.012, easeWhipOut(enterT)) + Math.sin(sceneTimeSec * 1.9) * 0.01;
    shockwaveProgress = clamp(sceneTimeSec / 0.65, 0, 1);
  } else if (motionStyle === 'whip_pan') {
    const whip = easeWhipOut(enterT);
    const direction = 1;
    tx = (1 - whip) * width * 0.85 * direction + lerp(-12, 16, sceneProgress) * scaleFactor;
    const velocity = Math.max(0, 1 - enterT * 1.65);
    skewX = -velocity * 0.22 * direction;
    scaleX = 1 + velocity * 0.08 + sceneProgress * 0.035;
    scaleY = 1 - velocity * 0.03 + sceneProgress * 0.035;
    ghostStrength = velocity;
  } else if (motionStyle === 'tilt_3d') {
    const enter = easeWhipOut(enterT);
    const tiltWave = Math.sin(sceneProgress * Math.PI * 1.4 - 0.55);
    const tiltAngle = tiltWave * 0.36; // simulated ~20 deg Y-axis 3D rotation
    scaleX = lerp(0.82, 1.02, enter) * (1 - Math.abs(tiltAngle) * 0.16);
    scaleY = lerp(0.84, 1.02, enter) * (1 + Math.abs(tiltAngle) * 0.02);
    skewY = tiltAngle * 0.14;
    rotRad = tiltAngle * 0.07;
    tx = tiltWave * 18 * scaleFactor;
    ty += (1 - enter) * 60 * scaleFactor;
    shadowOffsetX = -tiltWave * 36 * scaleFactor;
    shadowOffsetY = 30 * scaleFactor;
    lightSweepProgress = clamp((sceneProgress - 0.1) / 0.8, 0, 1);
  } else if (motionStyle === 'parallax_float') {
    const enter = easeWhipOut(enterT);
    const floatWave = Math.sin(sceneTimeSec * 1.8);
    const floatCos = Math.cos(sceneTimeSec * 1.4);
    scaleX = lerp(0.88, 1.0, enter) + Math.sin(sceneProgress * Math.PI) * 0.04;
    scaleY = scaleX;
    tx = floatCos * 22 * scaleFactor;
    ty += (1 - enter) * 45 * scaleFactor + floatWave * 14 * scaleFactor;
    rotRad = floatCos * 0.028;
    skewY = floatCos * 0.04;
    shadowOffsetX = -floatCos * 20 * scaleFactor;
    shadowOffsetY = (26 + floatWave * 8) * scaleFactor;
    lightSweepProgress = clamp((sceneProgress - 0.15) / 0.75, 0, 1);
  } else if (motionStyle === 'dof_blur_whip') {
    const whip = easeWhipOut(enterT);
    const velocity = Math.max(0, 1 - enterT * 1.8);
    tx = (1 - whip) * width * 0.78 + lerp(-10, 14, sceneProgress) * scaleFactor;
    ty += (1 - whip) * 22 * scaleFactor;
    skewX = -velocity * 0.28;
    scaleX = 1 + velocity * 0.12 + sceneProgress * 0.035;
    scaleY = 1 - velocity * 0.04 + sceneProgress * 0.035;
    ghostStrength = velocity * 1.35;
    lightSweepProgress = clamp((sceneTimeSec - 0.1) / 1.0, 0, 1);
  } else {
    // light_sweep
    const enter = easeWhipOut(enterT);
    const baseS = lerp(0.92, 1.04, enter) + Math.sin(sceneProgress * Math.PI) * 0.03;
    scaleX = baseS;
    scaleY = baseS;
    tx = Math.sin(sceneProgress * Math.PI * 1.2) * 14 * scaleFactor;
    rotRad = lerp(0.025, -0.02, sceneProgress);
    lightSweepProgress = clamp((sceneTimeSec - 0.15) / 1.4, 0, 1);
  }

  // Outgoing whip-cut exit animation
  if (isOutgoing) {
    const outEase = easeWhipIn(outgoingProgress);
    tx -= outEase * width * 0.72;
    skewX += outEase * 0.18;
    scaleX *= lerp(1, 0.88, outEase);
    scaleY *= lerp(1, 0.88, outEase);
  }

  // Expanding beat shockwave ring behind hero product (Zoom-Punch / Cut Hit)
  if (!isOutgoing && shockwaveProgress >= 0 && shockwaveProgress < 1) {
    ctx.save();
    const ringRadius = lerp(cardW * 0.35, Math.max(cardW, cardH) * 0.88, easeOutQuart(shockwaveProgress));
    ctx.globalAlpha = (1 - shockwaveProgress) * 0.55 * transitionAlpha;
    ctx.strokeStyle = rgbStr(accentRgb, 1);
    ctx.lineWidth = (1 - shockwaveProgress) * 10 * scaleFactor;
    ctx.beginPath();
    ctx.arc(stageCenterX, stageCenterY, ringRadius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Helper to draw the 2.5D product card at current transform
  const drawCardGeometry = (alphaOverride?: number, extraTx = 0) => {
    ctx.save();
    ctx.globalAlpha = clamp((alphaOverride ?? 1) * transitionAlpha, 0, 1);
    ctx.translate(stageCenterX + tx + extraTx, stageCenterY + ty);
    ctx.rotate(rotRad);
    ctx.transform(scaleX, skewY, skewX, scaleY, 0, 0);

    const x = -cardW / 2;
    const y = -cardH / 2;

    // 1. Floating 3D Cast Shadow + Ambient Accent Glow behind card
    if (alphaOverride === undefined) {
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.62)';
      ctx.shadowBlur = 48 * scaleFactor;
      ctx.shadowOffsetX = shadowOffsetX;
      ctx.shadowOffsetY = shadowOffsetY;
      ctx.fillStyle = photo.isBrightStudioBg ? '#F8FAFC' : '#0B1221';
      drawRoundedRect(ctx, x, y, cardW, cardH, cornerR);
      ctx.fill();
      ctx.restore();

      // Subtle glowing aura rim around the card
      ctx.save();
      ctx.shadowColor = rgbStr(accentRgb, 0.55);
      ctx.shadowBlur = 34 * scaleFactor;
      ctx.strokeStyle = rgbStr(accentRgb, 0.45);
      ctx.lineWidth = 2.5 * scaleFactor;
      drawRoundedRect(ctx, x, y, cardW, cardH, cornerR);
      ctx.stroke();
      ctx.restore();
    }

    // 2. Clipped Card Surface + Product Image
    ctx.save();
    drawRoundedRect(ctx, x, y, cardW, cardH, cornerR);
    ctx.clip();

    if (photo.isBrightStudioBg) {
      // Premium soft ceramic-studio backing for crisp white-bg product photos
      const ceramic = ctx.createRadialGradient(0, -cardH * 0.1, cardW * 0.08, 0, 0, cardW * 0.85);
      ceramic.addColorStop(0, '#FFFFFF');
      ceramic.addColorStop(0.75, '#F8FAFC');
      ceramic.addColorStop(1, '#E2E8F0');
      ctx.fillStyle = ceramic;
      ctx.fillRect(x, y, cardW, cardH);

      const pad = 22 * scaleFactor;
      const availW = cardW - pad * 2;
      const availH = cardH - pad * 2;
      const containScale = Math.min(availW / photo.img.naturalWidth, availH / photo.img.naturalHeight);
      const dw = photo.img.naturalWidth * containScale;
      const dh = photo.img.naturalHeight * containScale;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(photo.img, -dw / 2, -dh / 2, dw, dh);
    } else {
      // Full-bleed cover with gentle internal parallax zoom
      const coverScale =
        Math.max(cardW / photo.img.naturalWidth, cardH / photo.img.naturalHeight) *
        (1.04 + sceneProgress * 0.05);
      const dw = photo.img.naturalWidth * coverScale;
      const dh = photo.img.naturalHeight * coverScale;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(photo.img, -dw / 2, -dh / 2, dw, dh);
    }

    // 3. Dynamic Volumetric Studio Light Sweep Sheen across surface
    if (alphaOverride === undefined && lightSweepProgress >= 0 && lightSweepProgress <= 1) {
      const sweepX = lerp(-cardW * 0.95, cardW * 0.95, easeInOutExpo(lightSweepProgress));
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const sheenGrad = ctx.createLinearGradient(
        sweepX - cardW * 0.28,
        -cardH * 0.6,
        sweepX + cardW * 0.28,
        cardH * 0.6
      );
      sheenGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
      sheenGrad.addColorStop(0.45, 'rgba(255, 255, 255, 0.16)');
      sheenGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.42)');
      sheenGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.14)');
      sheenGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = sheenGrad;
      ctx.fillRect(x, y, cardW, cardH);
      ctx.restore();
    }

    // Subtle glass top bevel highlight
    const bevel = ctx.createLinearGradient(0, y, 0, y + cardH * 0.28);
    bevel.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
    bevel.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = bevel;
    ctx.fillRect(x, y, cardW, cardH * 0.28);

    ctx.restore();

    // 4. Crisp Glass Border Stroke
    if (alphaOverride === undefined) {
      const borderGrad = ctx.createLinearGradient(x, y, x + cardW, y + cardH);
      borderGrad.addColorStop(0, 'rgba(255, 255, 255, 0.68)');
      borderGrad.addColorStop(0.5, rgbStr(accentRgb, 0.55));
      borderGrad.addColorStop(1, 'rgba(255, 255, 255, 0.24)');
      ctx.strokeStyle = borderGrad;
      ctx.lineWidth = 2.4 * scaleFactor;
      drawRoundedRect(ctx, x, y, cardW, cardH, cornerR);
      ctx.stroke();
    }

    ctx.restore();
  };

  // Directional motion-blur ghost streaks during high-velocity Whip-Pan
  if (ghostStrength > 0.08) {
    drawCardGeometry(ghostStrength * 0.16, 46 * scaleFactor * ghostStrength);
    drawCardGeometry(ghostStrength * 0.26, 22 * scaleFactor * ghostStrength);
  }

  // Primary sharp hero card
  drawCardGeometry();
}

// ============================================================================
// Kinetic Feature Callout Badges + Bold TikTok/Shorts Word-by-Word Subtitles
// ============================================================================
function renderKineticCalloutsAndHud(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  scene: CommercialScenePlan,
  sceneTimeSec: number,
  sceneDurationSec: number,
  globalTimeSec: number,
  mainDurationSec: number,
  accentRgb: [number, number, number],
  priceBannerText: string,
  includeWebLink: boolean
) {
  const isLandscape = width > height;
  const scaleFactor = Math.min(width, height) / 720;
  const padX = (isLandscape ? 54 : 36) * scaleFactor;
  // In 9:16 Shorts Safe Zones: keep bottom 25% (y >= 0.75*h) & right 18% (x >= 0.82*w) free of critical HUD
  const safeRightX = isLandscape ? width - padX : width * 0.80;
  const safeCenterX = isLandscape ? width / 2 : (padX + safeRightX) / 2;
  const safeMaxW = safeRightX - padX;

  // Top & subtle bottom readability scrims
  const topScrimH = height * (isLandscape ? 0.18 : 0.22);
  const topScrim = ctx.createLinearGradient(0, 0, 0, topScrimH);
  topScrim.addColorStop(0, 'rgba(4, 8, 18, 0.72)');
  topScrim.addColorStop(1, 'rgba(4, 8, 18, 0)');
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, width, topScrimH);

  const botScrimH = height * (isLandscape ? 0.26 : 0.34);
  const botScrim = ctx.createLinearGradient(0, height - botScrimH, 0, height);
  botScrim.addColorStop(0, 'rgba(4, 8, 18, 0)');
  botScrim.addColorStop(0.45, 'rgba(4, 8, 18, 0.58)');
  botScrim.addColorStop(1, 'rgba(4, 8, 18, 0.88)');
  ctx.fillStyle = botScrim;
  ctx.fillRect(0, height - botScrimH, width, botScrimH);

  // Top-Left Official DBuy Brand Pill
  const topY = (isLandscape ? 42 : 56) * scaleFactor;
  ctx.save();
  drawOfficialDBuyBagLogo(ctx, padX + 18 * scaleFactor, topY, 36 * scaleFactor);
  ctx.font = `900 ${Math.round(21 * scaleFactor)}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('DBuy', padX + 42 * scaleFactor, topY + 1 * scaleFactor);
  ctx.restore();

  // Top-Right Optional Price Offer Badge (strictly left of right 18% Safe Zone on 9:16)
  if (priceBannerText) {
    ctx.save();
    ctx.font = `800 ${Math.round(17 * scaleFactor)}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    const priceW = Math.min(safeMaxW * 0.58, ctx.measureText(priceBannerText).width + 32 * scaleFactor);
    const priceH = 38 * scaleFactor;
    const px = safeRightX - priceW;
    const py = topY - priceH / 2;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    drawRoundedRect(ctx, px, py, priceW, priceH, priceH / 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.65)';
    ctx.lineWidth = 1.6 * scaleFactor;
    ctx.stroke();

    ctx.fillStyle = '#FDE047';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(priceBannerText, px + priceW / 2, topY + 1 * scaleFactor, priceW - 16 * scaleFactor);
    ctx.restore();
  }

  // Animated Scene Feature Callout Badge + Kinetic Headline (Upper Safe Zone)
  const badgeEnter = easeSpringOvershoot(clamp(sceneTimeSec / 0.36, 0, 1));
  const headEnter = easeWhipOut(clamp((sceneTimeSec - 0.08) / 0.38, 0, 1));
  const exitAlpha = clamp((sceneDurationSec - sceneTimeSec) / 0.18, 0, 1);

  const badgeText = sanitizeCommercialCopy(scene.calloutBadge || scene.roleLabel || '').toUpperCase();
  const headlineText = sanitizeCommercialCopy(scene.headline || '').toUpperCase();

  const headerAnchorY = isLandscape ? height * 0.13 : height * 0.125;

  if (badgeText) {
    ctx.save();
    ctx.globalAlpha = clamp(badgeEnter * exitAlpha, 0, 1);
    const badgeFontPx = Math.round((isLandscape ? 16 : 18) * scaleFactor);
    ctx.font = `900 ${badgeFontPx}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    const textW = ctx.measureText(badgeText).width;
    const dotSpace = 22 * scaleFactor;
    const pillW = Math.min(safeMaxW, textW + dotSpace + 38 * scaleFactor);
    const pillH = (isLandscape ? 38 : 42) * scaleFactor;

    ctx.translate(safeCenterX, headerAnchorY);
    const popScale = lerp(0.72, 1.0, badgeEnter);
    ctx.scale(popScale, popScale);

    // Glowing glassmorphic callout pill
    ctx.shadowColor = rgbStr(accentRgb, 0.55);
    ctx.shadowBlur = 22 * scaleFactor;
    ctx.fillStyle = 'rgba(8, 15, 32, 0.84)';
    drawRoundedRect(ctx, -pillW / 2, -pillH / 2, pillW, pillH, pillH / 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.strokeStyle = rgbStr(accentRgb, 0.92);
    ctx.lineWidth = 2 * scaleFactor;
    ctx.stroke();

    // Glowing live accent dot inside badge
    const dotX = -pillW / 2 + 20 * scaleFactor;
    ctx.fillStyle = rgbStr(accentRgb, 1);
    ctx.beginPath();
    ctx.arc(dotX, 0, 5.2 * scaleFactor, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, dotX + 14 * scaleFactor, 1 * scaleFactor, pillW - 44 * scaleFactor);
    ctx.restore();
  }

  // Bold Kinetic Scene Headline with Highlight Keyword Pop
  if (headlineText) {
    ctx.save();
    ctx.globalAlpha = clamp(headEnter * exitAlpha, 0, 1);
    const headFontPx = Math.round((isLandscape ? 34 : 38) * scaleFactor);
    ctx.font = `900 ${headFontPx}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;

    const slideY = (1 - headEnter) * 20 * scaleFactor;
    const headY = headerAnchorY + (isLandscape ? 48 : 54) * scaleFactor + slideY;
    const maxHeadW = safeMaxW;
    const words = headlineText.split(/\s+/).filter(Boolean).slice(0, 6);
    const highlightTarget = (scene.highlightWord || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

    let activeFontPx = headFontPx;
    while (
      ctx.measureText(words.join(' ')).width > maxHeadW &&
      activeFontPx > Math.round(20 * scaleFactor)
    ) {
      activeFontPx -= 2;
      ctx.font = `900 ${activeFontPx}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    }

    const totalW = ctx.measureText(words.join(' ')).width;
    let cursorX = safeCenterX - totalW / 2;
    const spaceW = ctx.measureText(' ').width;

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    for (const w of words) {
      const cleanW = w.replace(/[^A-Z0-9]/g, '');
      const isHighlight = Boolean(highlightTarget) && cleanW === highlightTarget;
      ctx.lineWidth = 6 * scaleFactor;
      ctx.strokeStyle = 'rgba(4, 8, 18, 0.85)';
      ctx.lineJoin = 'round';
      ctx.strokeText(w, cursorX, headY);

      ctx.fillStyle = isHighlight ? '#38BDF8' : '#FFFFFF';
      ctx.fillText(w, cursorX, headY);
      cursorX += ctx.measureText(w).width + spaceW;
    }
    ctx.restore();
  }

  // Subtle URL Watermark & Progress Bar placed ABOVE the 25% bottom Safe Zone & LEFT of 18% right zone on 9:16
  if (includeWebLink) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `800 ${Math.round((isLandscape ? 14 : 16) * scaleFactor)}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.fillStyle = 'rgba(226, 232, 240, 0.9)';
    const urlY = isLandscape ? height - 32 * scaleFactor : height * 0.722;
    ctx.fillText('www.dbuystore.com', safeCenterX, urlY);
    ctx.restore();
  }

  const barY = isLandscape ? height - 14 * scaleFactor : height * 0.738;
  const barW = safeMaxW;
  const barH = 4.5 * scaleFactor;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
  drawRoundedRect(ctx, padX, barY, barW, barH, barH / 2);
  ctx.fill();

  const fillW = Math.max(barH, barW * clamp(globalTimeSec / Math.max(0.1, mainDurationSec), 0, 1));
  const barGrad = ctx.createLinearGradient(padX, barY, padX + barW, barY);
  barGrad.addColorStop(0, '#0D92FF');
  barGrad.addColorStop(1, '#38BDF8');
  ctx.fillStyle = barGrad;
  drawRoundedRect(ctx, padX, barY, fillW, barH, barH / 2);
  ctx.fill();
}

/**
 * Bold TikTok / YouTube Shorts-style Word-by-Word Highlighted Subtitles.
 * Displays punchy 3-4 word phrases where the actively spoken word dynamically pops
 * inside a glowing accent pill!
 */
// ============================================================================
// Zero-Lag Pre-Calculated Subtitle Metrics (No ctx.measureText in 60 FPS loop!)
// ============================================================================
export interface PrecalcWordMetric {
  word: string;
  charStart: number;
  charEnd: number;
  width: number;
  xOffsetInRow: number;
  rowIdx: number;
  chunkIdx: number;
  localIdxInChunk: number;
}

export interface PrecalcRowMetric {
  words: PrecalcWordMetric[];
  rowWidth: number;
  spaceW: number;
}

export interface PrecalcChunkMetric {
  chunkIndex: number;
  startWordIdx: number;
  endWordIdx: number;
  rows: PrecalcRowMetric[];
  lineH: number;
  totalBlockH: number;
  anchorY: number;
}

export interface PrecalcSceneSubtitleLayout {
  sceneIndex: number;
  cleanText: string;
  words: PrecalcWordMetric[];
  chunks: PrecalcChunkMetric[];
  fontSize: number;
  scaleFactor: number;
  isLandscape: boolean;
}

/**
 * Pre-calculates text wrapping and subtitle box metrics before recording starts
 * so the 60 FPS Canvas loop draws captions immediately without frame drops or stuttering.
 */
export function precalculateSceneSubtitleLayout(
  measureCtx: CanvasRenderingContext2D,
  width: number,
  height: number,
  text: string,
  sceneIndex: number
): PrecalcSceneSubtitleLayout {
  const clean = sanitizeCommercialCopy(text || '');
  const isLandscape = width > height;
  const scaleFactor = Math.min(width, height) / 720;
  const fontSize = Math.round((isLandscape ? 30 : 32) * scaleFactor);

  measureCtx.save();
  measureCtx.font = `900 ${fontSize}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  const spaceW = measureCtx.measureText(' ').width * 1.22;
  const padX = (isLandscape ? 56 : 36) * scaleFactor;
  // Strictly respect Shorts Safe Zones: keep subtitles within [padX .. 0.80 * width] on 9:16
  const maxRowW = isLandscape ? width - padX * 2 - 24 * scaleFactor : width * 0.72;

  const regex = /\S+/g;
  let match: RegExpExecArray | null;
  const rawWords: Array<{ word: string; charStart: number; charEnd: number; width: number }> = [];

  while ((match = regex.exec(clean)) !== null) {
    const word = match[0];
    const w = measureCtx.measureText(word).width;
    rawWords.push({
      word,
      charStart: match.index,
      charEnd: match.index + word.length,
      width: w,
    });
  }
  measureCtx.restore();

  const chunkSize = isLandscape ? 6 : 4;
  const chunks: PrecalcChunkMetric[] = [];
  const allWordMetrics: PrecalcWordMetric[] = [];

  const totalChunks = Math.max(1, Math.ceil(rawWords.length / chunkSize));
  const lineH = fontSize * 1.42;

  for (let cIdx = 0; cIdx < totalChunks; cIdx++) {
    const chunkStart = cIdx * chunkSize;
    const chunkRawWords = rawWords.slice(chunkStart, chunkStart + chunkSize);

    const rows: PrecalcRowMetric[] = [];
    let currentRowWords: PrecalcWordMetric[] = [];
    let currentRowWidth = 0;

    chunkRawWords.forEach((item, localIdx) => {
      if (
        currentRowWords.length > 0 &&
        currentRowWidth + spaceW + item.width > maxRowW &&
        rows.length < 1
      ) {
        rows.push({
          words: currentRowWords,
          rowWidth: currentRowWidth,
          spaceW,
        });
        currentRowWords = [];
        currentRowWidth = 0;
      }

      const xOffset = currentRowWords.length > 0 ? currentRowWidth + spaceW : 0;
      currentRowWidth = xOffset + item.width;

      const wordMetric: PrecalcWordMetric = {
        word: item.word,
        charStart: item.charStart,
        charEnd: item.charEnd,
        width: item.width,
        xOffsetInRow: xOffset,
        rowIdx: rows.length,
        chunkIdx: cIdx,
        localIdxInChunk: localIdx,
      };

      currentRowWords.push(wordMetric);
      allWordMetrics.push(wordMetric);
    });

    if (currentRowWords.length > 0) {
      rows.push({
        words: currentRowWords,
        rowWidth: currentRowWidth,
        spaceW,
      });
    }

    const totalBlockH = Math.max(1, rows.length) * lineH;
    // Place subtitles strictly ABOVE the bottom 25% Shorts Safe Zone (y < 0.75 * height)
    const anchorY = isLandscape
      ? height - 110 * scaleFactor - totalBlockH / 2
      : height * 0.675 - totalBlockH;

    chunks.push({
      chunkIndex: cIdx,
      startWordIdx: chunkStart,
      endWordIdx: chunkStart + chunkRawWords.length - 1,
      rows,
      lineH,
      totalBlockH,
      anchorY,
    });
  }

  return {
    sceneIndex,
    cleanText: clean,
    words: allWordMetrics,
    chunks,
    fontSize,
    scaleFactor,
    isLandscape,
  };
}

/**
 * Ultra-Fast Zero-Lag Subtitle Renderer.
 * Consumes pre-calculated layout data with ZERO measuring, string allocations, or regex matching.
 */
export function renderZeroLagWordByWordSubtitles(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  layout: PrecalcSceneSubtitleLayout | undefined,
  activeWordIdx: number,
  activeWordLocalProgress: number,
  exitAlpha: number,
  accentRgb: [number, number, number]
) {
  if (!layout || layout.words.length === 0 || layout.chunks.length === 0) return;

  const boundedWordIdx = clamp(activeWordIdx, 0, layout.words.length - 1);
  const activeWord = layout.words[boundedWordIdx];
  const chunk = layout.chunks[activeWord.chunkIdx] || layout.chunks[0];
  const localActiveIdx = activeWord.localIdxInChunk;

  ctx.save();
  ctx.font = `900 ${layout.fontSize}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.globalAlpha = clamp(exitAlpha, 0, 1);

  const scaleFactor = layout.scaleFactor;
  const fontSize = layout.fontSize;
  const lineH = chunk.lineH;
  const safeCenterX = layout.isLandscape ? width / 2 : width * 0.44;

  chunk.rows.forEach((row, rIdx) => {
    const rowStartX = Math.max(24 * scaleFactor, safeCenterX - row.rowWidth / 2);
    const y = chunk.anchorY + rIdx * lineH + lineH / 2;

    for (const item of row.words) {
      const isSpoken = item.localIdxInChunk === localActiveIdx;
      const isAlreadySpoken = item.localIdxInChunk < localActiveIdx;
      const wordCenterX = rowStartX + item.xOffsetInRow + item.width / 2;

      ctx.save();
      ctx.translate(wordCenterX, y);

      if (isSpoken) {
        const pop = 1 + Math.sin(Math.min(1, activeWordLocalProgress * 3.5) * Math.PI) * 0.11;
        ctx.scale(pop, pop);

        const pillPadX = 14 * scaleFactor;
        const pillH = fontSize * 1.22;
        const pillW = item.width + pillPadX * 2;
        const pillGrad = ctx.createLinearGradient(-pillW / 2, -pillH / 2, pillW / 2, pillH / 2);
        pillGrad.addColorStop(0, '#0066FF');
        pillGrad.addColorStop(0.6, '#0D92FF');
        pillGrad.addColorStop(1, rgbStr(accentRgb, 1));

        ctx.shadowColor = 'rgba(13, 146, 255, 0.72)';
        ctx.shadowBlur = 18 * scaleFactor;
        ctx.fillStyle = pillGrad;
        drawRoundedRect(ctx, -pillW / 2, -pillH / 2, pillW, pillH, 12 * scaleFactor);
        ctx.fill();
        ctx.shadowBlur = 0;

        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.fillText(item.word, 0, 1 * scaleFactor);
      } else {
        ctx.textAlign = 'center';
        ctx.lineWidth = 8 * scaleFactor;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(4, 8, 18, 0.92)';
        ctx.strokeText(item.word, 0, 1 * scaleFactor);

        ctx.fillStyle = isAlreadySpoken ? '#F8FAFC' : 'rgba(226, 232, 240, 0.88)';
        ctx.fillText(item.word, 0, 1 * scaleFactor);
      }

      ctx.restore();
    }
  });

  ctx.restore();
}

// Global LRU metric cache for zero-lag fallback in legacy calls
const subtitleLayoutCache = new Map<string, PrecalcSceneSubtitleLayout>();

function getOrCreateSubtitleLayout(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  text: string
): PrecalcSceneSubtitleLayout {
  const cacheKey = `${width}x${height}:${text}`;
  let layout = subtitleLayoutCache.get(cacheKey);
  if (!layout) {
    layout = precalculateSceneSubtitleLayout(ctx, width, height, text, 0);
    if (subtitleLayoutCache.size > 80) subtitleLayoutCache.clear();
    subtitleLayoutCache.set(cacheKey, layout);
  }
  return layout;
}

/**
 * Backward-compatible helper utilizing zero-lag pre-calculated metrics.
 */
function renderWordByWordSubtitles(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  text: string,
  sceneTimeSec: number,
  sceneDurationSec: number,
  accentRgb: [number, number, number]
) {
  const clean = sanitizeCommercialCopy(text);
  if (!clean) return;

  const layout = getOrCreateSubtitleLayout(ctx, width, height, clean);
  if (!layout || layout.words.length === 0) return;

  const weights = layout.words.map((w) => Math.max(2.5, w.word.length + 1));
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const speakStart = 0.08;
  const speakEnd = Math.max(speakStart + 0.5, sceneDurationSec - 0.1);
  const progress = clamp((sceneTimeSec - speakStart) / (speakEnd - speakStart), 0, 0.9999);

  let activeWordIdx = 0;
  let accum = 0;
  let activeWordLocalProgress = 0;
  for (let i = 0; i < layout.words.length; i++) {
    const segStart = accum / totalWeight;
    accum += weights[i];
    const segEnd = accum / totalWeight;
    if (progress >= segStart && progress <= segEnd) {
      activeWordIdx = i;
      activeWordLocalProgress = clamp((progress - segStart) / Math.max(0.01, segEnd - segStart), 0, 1);
      break;
    }
  }

  const exitFade = clamp((sceneDurationSec - sceneTimeSec) / 0.16, 0, 1);
  renderZeroLagWordByWordSubtitles(
    ctx,
    width,
    height,
    layout,
    activeWordIdx,
    activeWordLocalProgress,
    exitFade,
    accentRgb
  );
}

// ============================================================================
// Branded 2.5-Second DBuy Outro Card (Official Bag Logo + Slogan + Glowing CTA)
// ============================================================================
function renderDBuyBrandedOutroCard(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  outroTimeSec: number,
  outroDurationSec: number,
  priceBannerText: string,
  alpha: number,
  particles: StudioParticle[],
  ctaText?: string
) {
  const isLandscape = width > height;
  const scaleFactor = Math.min(width, height) / 720;

  const bagEnter = easeSpringOvershoot(clamp(outroTimeSec / 0.52, 0, 1));
  const textEnter = easeWhipOut(clamp((outroTimeSec - 0.14) / 0.48, 0, 1));
  const ctaEnter = easeSpringOvershoot(clamp((outroTimeSec - 0.34) / 0.52, 0, 1));
  const pulse = 0.5 + 0.5 * Math.sin(outroTimeSec * 4.8);

  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);

  // Obsidian-navy flagship studio backdrop
  const bgGrad = ctx.createLinearGradient(0, 0, width * 0.45, height);
  bgGrad.addColorStop(0, '#040917');
  bgGrad.addColorStop(0.5, '#0B1730');
  bgGrad.addColorStop(1, '#030711');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Cobalt DBuy radial studio aura
  const auraR = Math.max(width, height) * 0.56;
  const auraGrad = ctx.createRadialGradient(width / 2, height * 0.4, 16, width / 2, height * 0.4, auraR);
  auraGrad.addColorStop(0, `rgba(13, 146, 255, ${0.32 + pulse * 0.08})`);
  auraGrad.addColorStop(0.45, 'rgba(0, 102, 255, 0.12)');
  auraGrad.addColorStop(1, 'rgba(4, 9, 23, 0)');
  ctx.fillStyle = auraGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle floating outro sparkles
  ctx.save();
  for (let i = 0; i < Math.min(18, particles.length); i++) {
    const p = particles[i];
    const px = ((p.x + outroTimeSec * p.driftX) % 1 + 1) % 1;
    const py = ((p.y - outroTimeSec * p.speedY * 1.4) % 1 + 1) % 1;
    ctx.globalAlpha = alpha * p.alpha * 0.7;
    ctx.fillStyle = i % 2 === 0 ? '#38BDF8' : '#FFFFFF';
    ctx.beginPath();
    ctx.arc(px * width, py * height, p.radius * scaleFactor, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  const cx = width / 2;
  const cy = height * (isLandscape ? 0.42 : 0.43);

  // 1. Official DBuy Blue Shopping Bag with White Checkmark
  const bagSize = (isLandscape ? 124 : 152) * scaleFactor;
  const bagSlideY = (1 - bagEnter) * 36 * scaleFactor;
  const bagScale = lerp(0.55, 1.0, bagEnter);

  ctx.save();
  ctx.translate(cx, cy - (isLandscape ? 66 : 118) * scaleFactor + bagSlideY);
  ctx.scale(bagScale, bagScale);

  // Radiant halo ring behind shopping bag
  const bagGlow = ctx.createRadialGradient(0, 0, 12 * scaleFactor, 0, 0, bagSize * 0.98);
  bagGlow.addColorStop(0, 'rgba(25, 181, 254, 0.44)');
  bagGlow.addColorStop(0.6, 'rgba(0, 102, 255, 0.14)');
  bagGlow.addColorStop(1, 'rgba(25, 181, 254, 0)');
  ctx.fillStyle = bagGlow;
  ctx.beginPath();
  ctx.arc(0, 0, bagSize * 0.98, 0, Math.PI * 2);
  ctx.fill();

  drawOfficialDBuyBagLogo(ctx, 0, 0, bagSize);
  ctx.restore();

  // 2. "DBuy" Wordmark & "Tech for a Better You" Slogan
  ctx.save();
  ctx.globalAlpha = clamp(alpha * textEnter, 0, 1);
  const titleY = cy + (isLandscape ? 28 : 10) * scaleFactor + (1 - textEnter) * 24 * scaleFactor;
  ctx.font = `900 ${Math.round((isLandscape ? 72 : 84) * scaleFactor)}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('DBuy', cx, titleY);

  const sloganY = titleY + (isLandscape ? 56 : 66) * scaleFactor + (1 - textEnter) * 14 * scaleFactor;
  ctx.font = `600 ${Math.round((isLandscape ? 24 : 28) * scaleFactor)}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.fillStyle = '#CBD5E1';
  ctx.fillText('Tech for a Better You', cx, sloganY);

  // Expanding cyan light divider
  const divW = (isLandscape ? 148 : 168) * scaleFactor * textEnter;
  const divY = sloganY + (isLandscape ? 34 : 40) * scaleFactor;
  const divGrad = ctx.createLinearGradient(cx - divW / 2, divY, cx + divW / 2, divY);
  divGrad.addColorStop(0, 'rgba(25, 181, 254, 0)');
  divGrad.addColorStop(0.5, '#38BDF8');
  divGrad.addColorStop(1, 'rgba(25, 181, 254, 0)');
  ctx.fillStyle = divGrad;
  ctx.fillRect(cx - divW / 2, divY, divW, 3.5 * scaleFactor);
  ctx.restore();

  // 3. Optional Price Offer Pill
  const cleanPrice = sanitizeCommercialCopy(priceBannerText);
  let nextY = cy + (isLandscape ? 148 : 168) * scaleFactor;
  if (cleanPrice) {
    ctx.save();
    ctx.globalAlpha = clamp(alpha * ctaEnter, 0, 1);
    ctx.font = `800 ${Math.round((isLandscape ? 23 : 27) * scaleFactor)}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    const priceW = ctx.measureText(cleanPrice).width + 48 * scaleFactor;
    const priceH = (isLandscape ? 48 : 54) * scaleFactor;
    const py = nextY + (1 - ctaEnter) * 18 * scaleFactor;

    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    drawRoundedRect(ctx, cx - priceW / 2, py, priceW, priceH, 16 * scaleFactor);
    ctx.fill();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
    ctx.lineWidth = 1.8 * scaleFactor;
    ctx.stroke();

    ctx.fillStyle = '#FDE047';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(cleanPrice, cx, py + priceH / 2 + 1 * scaleFactor);
    ctx.restore();

    nextY += priceH + (isLandscape ? 22 : 30) * scaleFactor;
  }

  // 4. Glowing Animated CTA Pill: www.dbuystore.com (with continuous specular shimmer!)
  ctx.save();
  ctx.globalAlpha = clamp(alpha * ctaEnter, 0, 1);
  const urlText = ctaText || 'Shop Now at DBUYStore.com';
  const urlFontSize = Math.round((isLandscape ? 26 : 30) * scaleFactor);
  ctx.font = `900 ${urlFontSize}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  const urlW = ctx.measureText(urlText).width + 78 * scaleFactor;
  const urlH = (isLandscape ? 66 : 76) * scaleFactor;
  const urlX = cx - urlW / 2;
  const urlY = nextY + (1 - ctaEnter) * 20 * scaleFactor;

  const pillGrad = ctx.createLinearGradient(urlX, urlY, urlX + urlW, urlY + urlH);
  pillGrad.addColorStop(0, '#0055FF');
  pillGrad.addColorStop(0.5, '#0D92FF');
  pillGrad.addColorStop(1, '#19B5FE');

  ctx.shadowColor = `rgba(13, 146, 255, ${0.52 + pulse * 0.25})`;
  ctx.shadowBlur = (28 + pulse * 14) * scaleFactor;
  ctx.fillStyle = pillGrad;
  drawRoundedRect(ctx, urlX, urlY, urlW, urlH, urlH / 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  // Glossy shimmer sweep across the CTA pill
  ctx.save();
  drawRoundedRect(ctx, urlX, urlY, urlW, urlH, urlH / 2);
  ctx.clip();
  const shimmerPhase = ((outroTimeSec - 0.5) / 1.1) % 1;
  if (outroTimeSec > 0.5) {
    const sx = urlX - urlW * 0.3 + shimmerPhase * urlW * 1.6;
    const shimGrad = ctx.createLinearGradient(sx - 50 * scaleFactor, urlY, sx + 50 * scaleFactor, urlY + urlH);
    shimGrad.addColorStop(0, 'rgba(255,255,255,0)');
    shimGrad.addColorStop(0.5, 'rgba(255,255,255,0.45)');
    shimGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = shimGrad;
    ctx.fillRect(urlX, urlY, urlW, urlH);
  }
  ctx.restore();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 2 * scaleFactor;
  drawRoundedRect(ctx, urlX, urlY, urlW, urlH, urlH / 2);
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(urlText, cx, urlY + urlH / 2 + 1 * scaleFactor);

  // Subtle SHOP NOW eyebrow below CTA pill
  ctx.font = `800 ${Math.round((isLandscape ? 14 : 16) * scaleFactor)}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.fillStyle = 'rgba(148, 163, 184, 0.95)';
  ctx.fillText('SHOP NOW · OFFICIAL STORE', cx, urlY + urlH + (isLandscape ? 24 : 32) * scaleFactor);
  ctx.restore();

  // Subtle fade-to-dark polish on final 0.2s
  const fadeOut = clamp((outroDurationSec - outroTimeSec) / 0.2, 0, 1);
  if (fadeOut < 1) {
    ctx.fillStyle = `rgba(3, 7, 17, ${(1 - fadeOut) * 0.45})`;
    ctx.fillRect(0, 0, width, height);
  }

  ctx.restore();
}

// ============================================================================
// Mode 2: Full-Bleed 3D Volumetric Studio Commercial Scene
// ============================================================================
function renderCinematicStudioScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  activeIdx: number,
  sceneTimeSec: number,
  sceneDurationSec: number,
  masterElapsedSec: number,
  activeWordIdx: number,
  localWordProgress: number,
  current: ScheduledScene,
  prev: ScheduledScene | null,
  inTransition: boolean,
  transProgress: number,
  dominantColors: { primaryAccent: string; secondaryGlow: string; pedestalColor: string } | undefined,
  activeAccent: [number, number, number],
  activeSecondary: [number, number, number],
  particles: StudioParticle[],
  ratingScore: number,
  ratingReviewCount: number,
  priceBannerText: string,
  layout: PrecalcSceneSubtitleLayout | undefined
) {
  const isLandscape = width > height;
  const scaleFactor = Math.min(width, height) / 720;
  const sceneProgress = clamp(sceneTimeSec / Math.max(0.1, sceneDurationSec), 0, 1);

  // 1. Dark Volumetric Studio Backdrop (Deep obsidian-navy, volumetric lighting cone)
  const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
  bgGrad.addColorStop(0, '#040711');
  bgGrad.addColorStop(0.42, '#091325');
  bgGrad.addColorStop(0.70, '#060B18');
  bgGrad.addColorStop(1, '#020408');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Overhead Volumetric Softbox Spotlight Cone
  const coneOriginX = width / 2;
  const coneOriginY = -height * 0.08;
  const coneRadius = Math.max(width, height) * 0.72;
  const coneGrad = ctx.createRadialGradient(coneOriginX, coneOriginY, 20, coneOriginX, coneOriginY, coneRadius);
  coneGrad.addColorStop(0, rgbStr(activeAccent, 0.28));
  coneGrad.addColorStop(0.35, rgbStr(activeSecondary, 0.12));
  coneGrad.addColorStop(0.7, 'rgba(9, 19, 37, 0.05)');
  coneGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = coneGrad;
  ctx.fillRect(0, 0, width, height);

  // Volumetric angled light shafts descending across studio
  ctx.save();
  ctx.globalAlpha = 0.08;
  const beamAngle = Math.sin(sceneTimeSec * 0.6) * 0.08;
  ctx.translate(width / 2, 0);
  ctx.rotate(beamAngle);
  const beamGrad = ctx.createLinearGradient(-width * 0.3, 0, width * 0.3, height);
  beamGrad.addColorStop(0, '#FFFFFF');
  beamGrad.addColorStop(0.5, rgbStr(activeAccent, 0.6));
  beamGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = beamGrad;
  ctx.beginPath();
  ctx.moveTo(-width * 0.15, 0);
  ctx.lineTo(width * 0.15, 0);
  ctx.lineTo(width * 0.45, height);
  ctx.lineTo(-width * 0.45, height);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Floating volumetric dust particles
  ctx.save();
  for (let i = 0; i < Math.min(24, particles.length); i++) {
    const p = particles[i];
    const px = ((p.x + masterElapsedSec * p.driftX * 0.6) % 1 + 1) % 1;
    const py = ((p.y - masterElapsedSec * p.speedY * 0.8) % 1 + 1) % 1;
    ctx.globalAlpha = p.alpha * 0.45;
    ctx.fillStyle = i % 2 === 0 ? rgbStr(activeAccent, 0.8) : '#E2E8F0';
    ctx.beginPath();
    ctx.arc(px * width, py * height, p.radius * scaleFactor * 0.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  const safeCenterX = isLandscape ? width / 2 : width * 0.45;
  // 2. Glossy Reflective Dark Studio Floor Plane (Safe zone above bottom 25%)
  const floorY = height * (isLandscape ? 0.72 : 0.60);
  const floorH = height - floorY;

  const floorGrad = ctx.createLinearGradient(0, floorY, 0, height);
  floorGrad.addColorStop(0, 'rgba(12, 22, 42, 0.85)');
  floorGrad.addColorStop(0.2, 'rgba(6, 11, 22, 0.96)');
  floorGrad.addColorStop(1, '#020306');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, floorY, width, floorH);

  // Horizon line neon sheen
  const horizGrad = ctx.createLinearGradient(0, floorY - 1, width, floorY - 1);
  horizGrad.addColorStop(0, 'rgba(13, 146, 255, 0)');
  horizGrad.addColorStop(0.3, rgbStr(activeAccent, 0.25));
  horizGrad.addColorStop(0.5, rgbStr(activeSecondary, 0.5));
  horizGrad.addColorStop(0.7, rgbStr(activeAccent, 0.25));
  horizGrad.addColorStop(1, 'rgba(13, 146, 255, 0)');
  ctx.fillStyle = horizGrad;
  ctx.fillRect(0, floorY - 1, width, 2);

  // 3. 3D Glowing Elliptical Studio Pedestal Disc
  const pedCenterX = safeCenterX;
  const pedCenterY = floorY + 12 * scaleFactor;
  const pedRadiusX = isLandscape ? width * 0.24 : width * 0.30;
  const pedRadiusY = pedRadiusX * 0.28;

  // Outer ambient glow of pedestal
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(pedCenterX, pedCenterY, pedRadiusX * 1.25, pedRadiusY * 1.25, 0, 0, Math.PI * 2);
  const pedAura = ctx.createRadialGradient(pedCenterX, pedCenterY, pedRadiusX * 0.1, pedCenterX, pedCenterY, pedRadiusX * 1.25);
  pedAura.addColorStop(0, rgbStr(activeAccent, 0.32));
  pedAura.addColorStop(0.6, rgbStr(activeSecondary, 0.1));
  pedAura.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = pedAura;
  ctx.fill();

  // Sleek metallic disc
  ctx.beginPath();
  ctx.ellipse(pedCenterX, pedCenterY, pedRadiusX, pedRadiusY, 0, 0, Math.PI * 2);
  const discGrad = ctx.createLinearGradient(pedCenterX - pedRadiusX, pedCenterY, pedCenterX + pedRadiusX, pedCenterY);
  discGrad.addColorStop(0, '#0F172A');
  discGrad.addColorStop(0.5, '#1E293B');
  discGrad.addColorStop(1, '#0A0F1D');
  ctx.fillStyle = discGrad;
  ctx.fill();

  // Neon glowing rim ring
  ctx.beginPath();
  ctx.ellipse(pedCenterX, pedCenterY, pedRadiusX, pedRadiusY, 0, 0, Math.PI * 2);
  ctx.strokeStyle = rgbStr(activeAccent, 0.9);
  ctx.lineWidth = 2.5 * scaleFactor;
  ctx.shadowColor = rgbStr(activeAccent, 1);
  ctx.shadowBlur = 18 * scaleFactor;
  ctx.stroke();
  ctx.restore();

  // 4. Floating 3D Product Choreography & Camera Push-In (Zoomed-out 9:16 Safe Zone framing)
  const photo = current.photo;
  const cutoutCanvas = photo.cutoutCanvas || photo.img;
  const rimCanvas = photo.rimSilhouetteCanvas || cutoutCanvas;
  const imgW = cutoutCanvas.width || 400;
  const imgH = cutoutCanvas.height || 400;

  const pushIn = lerp(0.94, 1.07, easeOutQuart(sceneProgress));
  const maxW = isLandscape ? width * 0.44 : width * 0.62;
  const maxH = isLandscape ? height * 0.52 : height * 0.35;
  const fitScale = Math.min(maxW / imgW, maxH / imgH);
  const targetScale = fitScale * pushIn;

  // Floating harmonic levitation (smooth bobbing)
  const levitationY = Math.sin(sceneTimeSec * 1.8 + activeIdx) * (8 * scaleFactor);
  const stageCenterY = isLandscape ? height * 0.44 : height * 0.38;
  const prodCenterY = stageCenterY + levitationY;

  // 3D Perspective Tilt & Camera Motion
  let rotRad = 0;
  let skewX = 0;
  let skewY = 0;
  let driftX = 0;
  const motionStyle = current.motionStyle || 'tilt_3d';

  if (motionStyle === 'tilt_3d') {
    const tiltWave = Math.sin(sceneProgress * Math.PI * 1.3 - 0.4);
    rotRad = tiltWave * 0.04;
    skewY = tiltWave * 0.05;
    driftX = tiltWave * 10 * scaleFactor;
  } else if (motionStyle === 'light_sweep') {
    rotRad = Math.sin(sceneProgress * Math.PI) * 0.02;
  } else if (motionStyle === 'parallax_float') {
    driftX = Math.sin(sceneTimeSec * 1.4) * 12 * scaleFactor;
    rotRad = Math.cos(sceneTimeSec * 1.2) * 0.025;
  } else if (motionStyle === 'zoom_punch') {
    const punchT = clamp(sceneTimeSec / 0.45, 0, 1);
    rotRad = lerp(-0.04, 0.01, easeSpringOvershoot(punchT));
  }

  // 5. Real Inverted Mirror Reflection on Glossy Floor
  ctx.save();
  ctx.translate(pedCenterX + driftX, pedCenterY);
  ctx.scale(targetScale, -targetScale * 0.42);
  ctx.globalAlpha = 0.24;
  ctx.drawImage(cutoutCanvas, -imgW / 2, -(pedCenterY - prodCenterY));

  ctx.globalCompositeOperation = 'destination-out';
  const reflFade = ctx.createLinearGradient(0, 0, 0, imgH);
  reflFade.addColorStop(0, 'rgba(0,0,0,0)');
  reflFade.addColorStop(0.5, 'rgba(0,0,0,0.6)');
  reflFade.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.fillStyle = reflFade;
  ctx.fillRect(-imgW, 0, imgW * 2, imgH * 2);
  ctx.restore();

  // 6. The Floating 3D Product with Dramatic Rim Lighting & Specular Light Sweep
  ctx.save();
  ctx.translate(pedCenterX + driftX, prodCenterY);
  ctx.rotate(rotRad);
  ctx.transform(1, skewY, skewX, 1, 0, 0);
  ctx.scale(targetScale, targetScale);

  ctx.save();
  ctx.shadowColor = rgbStr(activeAccent, 0.95);
  ctx.shadowBlur = 36 * scaleFactor;
  ctx.globalAlpha = 0.85;
  ctx.drawImage(rimCanvas, -imgW / 2, -imgH / 2, imgW, imgH);
  ctx.restore();

  ctx.drawImage(cutoutCanvas, -imgW / 2, -imgH / 2, imgW, imgH);

  const sweepProg = clamp((sceneTimeSec / sceneDurationSec) * 2.2 - 0.4, -0.4, 1.4);
  if (sweepProg >= 0 && sweepProg <= 1) {
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    const sweepX = lerp(-imgW * 0.8, imgW * 0.8, sweepProg);
    const sweepGrad = ctx.createLinearGradient(sweepX - 70, -imgH, sweepX + 70, imgH);
    sweepGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    sweepGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.48)');
    sweepGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sweepGrad;
    ctx.fillRect(-imgW / 2, -imgH / 2, imgW, imgH);
    ctx.restore();
  }

  ctx.restore();

  // 7. Cinematic Commercial Badges & Typography (strictly within 9:16 Safe Zones)
  const transAlpha = inTransition ? clamp(transProgress * 1.5, 0, 1) : 1;
  const exitAlpha = clamp((sceneDurationSec - sceneTimeSec) / 0.22, 0, 1);
  const uiAlpha = clamp(transAlpha * exitAlpha, 0, 1);

  ctx.save();
  ctx.globalAlpha = uiAlpha;

  const topTagY = isLandscape ? 38 * scaleFactor : 54 * scaleFactor;
  ctx.font = `800 ${Math.round(11 * scaleFactor)}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.fillStyle = rgbStr(activeAccent, 0.9);
  ctx.textAlign = 'center';
  ctx.fillText('DBUY OFFICIAL COMMERCIAL', safeCenterX, topTagY);

  const badgeText = current.scene.calloutBadge || 'PRO SPEC';
  const badgeY = topTagY + (isLandscape ? 26 : 26) * scaleFactor;
  ctx.font = `900 ${Math.round(12 * scaleFactor)}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  const badgeW = Math.min(width * 0.72, ctx.measureText(badgeText).width + 32 * scaleFactor);
  const badgeH = 26 * scaleFactor;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.75)';
  drawRoundedRect(ctx, safeCenterX - badgeW / 2, badgeY, badgeW, badgeH, 13 * scaleFactor);
  ctx.fill();
  ctx.strokeStyle = rgbStr(activeAccent, 0.8);
  ctx.lineWidth = 1.4 * scaleFactor;
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, safeCenterX, badgeY + badgeH / 2, badgeW - 18 * scaleFactor);

  const headY = badgeY + badgeH + (isLandscape ? 22 : 26) * scaleFactor;
  ctx.font = `900 ${Math.round((isLandscape ? 32 : 34) * scaleFactor)}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
  ctx.shadowBlur = 14 * scaleFactor;
  ctx.fillText(current.scene.headline, safeCenterX, headY, isLandscape ? width * 0.86 : width * 0.72);
  ctx.shadowBlur = 0;

  if (current.scene.subheadline) {
    const subY = headY + (isLandscape ? 24 : 26) * scaleFactor;
    ctx.font = `600 ${Math.round((isLandscape ? 14 : 15) * scaleFactor)}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.fillStyle = '#94A3B8';
    ctx.fillText(current.scene.subheadline, safeCenterX, subY, isLandscape ? width * 0.82 : width * 0.72);
  }

  // Scene 3: 5-Star Social Proof Rating Badge
  if (current.scene.role === 'benefit' || current.index === 2) {
    const starY = floorY - 26 * scaleFactor;
    render5StarRatingBadge(
      ctx,
      safeCenterX,
      starY,
      ratingScore || 4.9,
      ratingReviewCount || 1280,
      uiAlpha,
      1,
      scaleFactor
    );
  }

  // Scene 4: Closing Urgent Offer / Price Tag Pill
  if (current.scene.role === 'cta' || current.index === 3) {
    const offerY = floorY - 32 * scaleFactor;
    const cleanOffer = sanitizeCommercialCopy(priceBannerText);
    if (cleanOffer) {
      ctx.font = `900 ${Math.round(18 * scaleFactor)}px Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
      const oW = Math.min(width * 0.7, ctx.measureText(cleanOffer).width + 36 * scaleFactor);
      const oH = 34 * scaleFactor;
      ctx.fillStyle = 'rgba(239, 68, 68, 0.25)';
      drawRoundedRect(ctx, safeCenterX - oW / 2, offerY, oW, oH, 10 * scaleFactor);
      ctx.fill();
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 1.5 * scaleFactor;
      ctx.stroke();

      ctx.fillStyle = '#FEE2E2';
      ctx.textBaseline = 'middle';
      ctx.fillText(cleanOffer, safeCenterX, offerY + oH / 2, oW - 14 * scaleFactor);
    }
  }

  ctx.restore();

  // 8. Zero-Lag Word-by-Word Highlighted Subtitles
  if (layout) {
    renderZeroLagWordByWordSubtitles(
      ctx,
      width,
      height,
      layout,
      activeWordIdx,
      localWordProgress,
      exitAlpha,
      activeAccent
    );
  }
}

// ============================================================================
// High-FPS 60fps Video Encoders (WebCodecs H.264/AAC MP4 + MediaRecorder 60fps Fallback)
// ============================================================================
async function encode60fpsWithWebCodecs(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  fps: number,
  totalDurationSec: number,
  audioBuffer: AudioBuffer,
  drawFrameAt: (timeSec: number) => void,
  onProgress?: (pct: number, detail: string) => void
): Promise<Blob> {
  const VideoEncoderCtor = (window as any).VideoEncoder;
  const VideoFrameCtor = (window as any).VideoFrame;
  const AudioEncoderCtor = (window as any).AudioEncoder;
  const AudioDataCtor = (window as any).AudioData;

  if (!VideoEncoderCtor || !VideoFrameCtor) {
    throw new Error('WebCodecs VideoEncoder unavailable.');
  }

  const bitrate = width >= 1080 || height >= 1920 ? 8_500_000 : 5_500_000;
  // Level 4.2 / 5.0 profiles support 1080p @ 60fps cleanly
  const videoCodecs = [
    'avc1.64002a',
    'avc1.640032',
    'avc1.4d002a',
    'avc1.640028',
    'avc1.4d0028',
    'avc1.420028',
  ];

  let chosenCodec: string | null = null;
  for (const codec of videoCodecs) {
    try {
      const support = await VideoEncoderCtor.isConfigSupported({
        codec,
        width,
        height,
        bitrate,
        framerate: fps,
      });
      if (support?.supported) {
        chosenCodec = codec;
        break;
      }
    } catch {
      // Try next profile
    }
  }

  if (!chosenCodec) {
    throw new Error(`No supported H.264 profile for ${width}x${height} @ ${fps}fps.`);
  }

  let canEncodeAac = false;
  if (AudioEncoderCtor && AudioDataCtor) {
    try {
      const aacSupport = await AudioEncoderCtor.isConfigSupported({
        codec: 'mp4a.40.2',
        sampleRate: SAMPLE_RATE,
        numberOfChannels: CHANNELS,
        bitrate: 128_000,
      });
      canEncodeAac = Boolean(aacSupport?.supported);
    } catch {
      canEncodeAac = false;
    }
  }

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: 'avc', width, height },
    ...(canEncodeAac
      ? { audio: { codec: 'aac', sampleRate: SAMPLE_RATE, numberOfChannels: CHANNELS } }
      : {}),
    fastStart: 'in-memory',
  });

  let videoError: Error | null = null;
  const videoEncoder = new VideoEncoderCtor({
    output: (chunk: any, meta: any) => muxer.addVideoChunk(chunk, meta),
    error: (err: any) => {
      videoError = err instanceof Error ? err : new Error(String(err));
    },
  });

  videoEncoder.configure({
    codec: chosenCodec,
    width,
    height,
    bitrate,
    framerate: fps,
    avc: { format: 'avc' },
  });

  const totalFrames = Math.ceil(totalDurationSec * fps);
  const frameDurationUs = Math.round(1_000_000 / fps);

  for (let i = 0; i < totalFrames; i++) {
    if (videoError) throw videoError;
    const t = i / fps;
    drawFrameAt(t);

    const frame = new VideoFrameCtor(canvas, {
      timestamp: i * frameDurationUs,
      duration: frameDurationUs,
    });
    videoEncoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
    frame.close();

    if (i % 12 === 0) {
      while (videoEncoder.encodeQueueSize > 12) {
        await new Promise((r) => setTimeout(r, 6));
      }
      const pct = Math.round(35 + (i / totalFrames) * 54);
      onProgress?.(
        pct,
        `Rendering ${fps}fps Motion Graphics · Frame ${i + 1} / ${totalFrames} (${width}×${height})`
      );
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  await videoEncoder.flush();
  videoEncoder.close();
  if (videoError) throw videoError;

  if (canEncodeAac) {
    onProgress?.(92, 'Encoding Voiceover & 17% Auto-Ducked Studio Beat (AAC)...');
    let audioError: Error | null = null;
    const audioEncoder = new AudioEncoderCtor({
      output: (chunk: any, meta: any) => muxer.addAudioChunk(chunk, meta),
      error: (err: any) => {
        audioError = err instanceof Error ? err : new Error(String(err));
      },
    });

    audioEncoder.configure({
      codec: 'mp4a.40.2',
      sampleRate: SAMPLE_RATE,
      numberOfChannels: CHANNELS,
      bitrate: 128_000,
    });

    const left = audioBuffer.getChannelData(0);
    const right = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : left;
    const chunkFrames = 1024;
    const totalSamples = audioBuffer.length;

    for (let offset = 0; offset < totalSamples; offset += chunkFrames) {
      if (audioError) throw audioError;
      const count = Math.min(chunkFrames, totalSamples - offset);
      const planar = new Float32Array(count * CHANNELS);
      planar.set(left.subarray(offset, offset + count), 0);
      planar.set(right.subarray(offset, offset + count), count);

      const audioData = new AudioDataCtor({
        format: 'f32-planar',
        sampleRate: SAMPLE_RATE,
        numberOfFrames: count,
        numberOfChannels: CHANNELS,
        timestamp: Math.round((offset / SAMPLE_RATE) * 1_000_000),
        data: planar,
      });
      audioEncoder.encode(audioData);
      audioData.close();
    }

    await audioEncoder.flush();
    audioEncoder.close();
    if (audioError) throw audioError;
  }

  onProgress?.(97, 'Finalizing 60fps H.264 / AAC Commercial MP4...');
  muxer.finalize();
  return new Blob([target.buffer], { type: 'video/mp4' });
}

async function encode60fpsWithMediaRecorder(
  canvas: HTMLCanvasElement,
  fps: number,
  totalDurationSec: number,
  audioBuffer: AudioBuffer,
  drawFrameAt: (timeSec: number) => void,
  onProgress?: (pct: number, detail: string) => void
): Promise<Blob> {
  const stream = canvas.captureStream(fps);
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  let audioCtx: AudioContext | null = null;

  try {
    if (AudioCtx) {
      audioCtx = new AudioCtx({ sampleRate: SAMPLE_RATE });
      const dest = audioCtx.createMediaStreamDestination();
      const src = audioCtx.createBufferSource();
      src.buffer = audioBuffer;
      src.connect(dest);
      dest.stream.getAudioTracks().forEach((track) => stream.addTrack(track));
      src.start();
    }
  } catch {
    // Continue if live audio context unavailable
  }

  const mimeCandidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  const chosenMime =
    mimeCandidates.find(
      (m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)
    ) || 'video/webm';

  const recorder = new MediaRecorder(stream, {
    mimeType: chosenMime,
    videoBitsPerSecond: 6_500_000,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const stopped = new Promise<Blob>((resolve) => {
    recorder.onstop = () => {
      resolve(
        new Blob(chunks, {
          type: chosenMime.startsWith('video/mp4') ? 'video/mp4' : 'video/webm',
        })
      );
    };
  });

  recorder.start(200);
  const startMs = performance.now();

  await new Promise<void>((resolve) => {
    const tick = () => {
      const elapsedSec = (performance.now() - startMs) / 1000;
      if (elapsedSec >= totalDurationSec) {
        drawFrameAt(totalDurationSec);
        resolve();
        return;
      }
      drawFrameAt(elapsedSec);
      const pct = Math.round(35 + (elapsedSec / totalDurationSec) * 60);
      onProgress?.(
        pct,
        `Recording ${fps}fps Commercial (${elapsedSec.toFixed(1)}s / ${totalDurationSec.toFixed(1)}s)`
      );
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  recorder.stop();
  const blob = await stopped;
  if (audioCtx) {
    audioCtx.close().catch(() => {});
  }
  return blob;
}

/**
 * Single Master Clock Audio-Synced 60fps MediaRecorder Video Capturer.
 * 
 * REQUIRED TECHNICAL FIXES:
 * 1. Single Master Clock: Anchored strictly to utterance.onstart (or AudioContext start).
 * 2. Real-Time Word/Phrase Boundary Tracking: Hooked into utterance.onboundary with
 *    character-progress fallback based on actual elapsed speech duration.
 * 3. Dynamic Scene Duration: Advances scene and subtitle block only when utterance.onend
 *    fires plus a brief 300ms visual buffer.
 * 4. Zero-Lag Canvas Subtitle Rendering: Directly consumes pre-calculated metrics without
 *    any ctx.measureText or layout thrashing during the 60 FPS recording loop.
 */
async function encodeAudioSynced60fpsWithMediaRecorder(
  canvas: HTMLCanvasElement,
  fps: number,
  scheduledScenes: ScheduledScene[],
  precalculatedSubtitles: PrecalcSceneSubtitleLayout[],
  audioBuffer: AudioBuffer,
  drawSceneAt: (
    activeIdx: number,
    sceneTimeSec: number,
    sceneDurationSec: number,
    masterElapsedSec: number,
    activeWordIdx: number,
    localWordProgress: number
  ) => void,
  drawOutroAt: (outroTimeSec: number) => void,
  enableVoiceover: boolean,
  voiceTone: CommercialVoiceTone,
  voiceAccent: CommercialVoiceAccent,
  onProgress?: (pct: number, detail: string) => void
): Promise<{ blob: Blob; finalDurationSec: number }> {
  const stream = canvas.captureStream(fps);
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  let audioCtx: AudioContext | null = null;
  let bufferSrcNode: AudioBufferSourceNode | null = null;

  try {
    if (AudioCtx) {
      audioCtx = new AudioCtx({ sampleRate: SAMPLE_RATE });
      const dest = audioCtx.createMediaStreamDestination();
      bufferSrcNode = audioCtx.createBufferSource();
      bufferSrcNode.buffer = audioBuffer;
      bufferSrcNode.connect(dest);
      dest.stream.getAudioTracks().forEach((track) => stream.addTrack(track));
    }
  } catch (e) {
    console.warn('[AUDIO-SYNC] Live AudioContext setup failed:', e);
  }

  const mimeCandidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  const chosenMime =
    mimeCandidates.find(
      (m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)
    ) || 'video/webm';

  const recorder = new MediaRecorder(stream, {
    mimeType: chosenMime,
    videoBitsPerSecond: 6_500_000,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const stopped = new Promise<Blob>((resolve) => {
    recorder.onstop = () => {
      resolve(
        new Blob(chunks, {
          type: chosenMime.startsWith('video/mp4') ? 'video/mp4' : 'video/webm',
        })
      );
    };
  });

  let masterAnchorMs: number | null = null;
  let isAudioSourceStarted = false;
  let currentSceneIdx = 0;
  let sceneSpeechStartMs = 0;
  let isSceneSpeaking = false;
  let isSceneSpeechEnded = false;
  let sceneVisualBufferUntilMs = 0;
  let latestBoundaryChar = 0;
  let isOutro = false;
  let outroStartMs = 0;
  let fallbackTimerId: number | null = null;

  const startMusicIfAnchored = (now: number) => {
    if (masterAnchorMs === null) {
      masterAnchorMs = now;
      if (audioCtx && bufferSrcNode && !isAudioSourceStarted) {
        try {
          bufferSrcNode.start();
          isAudioSourceStarted = true;
        } catch {}
      }
    }
  };

  const startSceneSpeech = (idx: number) => {
    if (fallbackTimerId) {
      clearTimeout(fallbackTimerId);
      fallbackTimerId = null;
    }

    if (idx >= scheduledScenes.length) {
      isOutro = true;
      outroStartMs = performance.now();
      return;
    }

    const sc = scheduledScenes[idx];
    const text = sc.scene.voiceoverLine ? sanitizeSpokenVoiceoverScript(sc.scene.voiceoverLine) : '';

    isSceneSpeaking = false;
    isSceneSpeechEnded = false;
    sceneSpeechStartMs = 0;
    latestBoundaryChar = 0;
    let hasReceivedBoundary = false;

    if (enableVoiceover && text && isBrowserSpeechSynthesisSupported()) {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = voiceAccent === 'uk' ? 'en-GB' : 'en-US';
      const v = pickBestEnglishVoice(voiceAccent);
      if (v) utterance.voice = v;
      if (voiceTone === 'energetic') {
        utterance.rate = 1.07;
        utterance.pitch = 1.04;
      } else if (voiceTone === 'calm_luxury') {
        utterance.rate = 0.93;
        utterance.pitch = 0.96;
      } else {
        utterance.rate = 1.0;
        utterance.pitch = 1.01;
      }

      // 1. Single Master Clock: Anchored strictly to the exact moment voiceover starts speaking
      utterance.onstart = () => {
        const now = performance.now();
        sceneSpeechStartMs = now;
        isSceneSpeaking = true;
        startMusicIfAnchored(now);
      };

      // 2. Real-Time Word/Phrase Boundary Tracking
      utterance.onboundary = (evt) => {
        if (evt.name === 'word' || typeof evt.charIndex === 'number') {
          latestBoundaryChar = evt.charIndex;
          hasReceivedBoundary = true;
        }
      };

      // 2b. Dynamic Scene Duration: Scene-by-Scene Audio Lock (utterance.onend + 250ms visual pause)
      utterance.onend = () => {
        const now = performance.now();
        isSceneSpeaking = false;
        isSceneSpeechEnded = true;
        sceneVisualBufferUntilMs = now + 250; // Exact 250ms pause lock
      };

      utterance.onerror = () => {
        const now = performance.now();
        isSceneSpeaking = false;
        isSceneSpeechEnded = true;
        sceneVisualBufferUntilMs = now + 250;
      };

      window.speechSynthesis.speak(utterance);
    } else {
      const estimatedDurMs = Math.max(2200, countWords(text || sc.scene.headline) * 380);
      const now = performance.now();
      sceneSpeechStartMs = now;
      startMusicIfAnchored(now);
      isSceneSpeaking = true;

      fallbackTimerId = window.setTimeout(() => {
        isSceneSpeaking = false;
        isSceneSpeechEnded = true;
        sceneVisualBufferUntilMs = performance.now() + 250;
      }, estimatedDurMs);
    }
  };

  recorder.start(200);
  startSceneSpeech(0);

  const watchdogId = window.setTimeout(() => {
    if (masterAnchorMs === null) {
      const now = performance.now();
      startMusicIfAnchored(now);
    }
  }, 700);

  await new Promise<void>((resolve) => {
    const tick = () => {
      const now = performance.now();
      if (masterAnchorMs === null) {
        drawSceneAt(0, 0, 4.0, 0, 0, 0);
        requestAnimationFrame(tick);
        return;
      }

      const masterElapsedSec = (now - masterAnchorMs) / 1000;

      if (isOutro) {
        const outroElapsedSec = (now - outroStartMs) / 1000;
        drawOutroAt(outroElapsedSec);
        const pct = Math.round(90 + (outroElapsedSec / DBUY_OUTRO_DURATION_SEC) * 9);
        onProgress?.(pct, `Rendering DBuy Branded Outro (${outroElapsedSec.toFixed(1)}s)...`);

        if (outroElapsedSec >= DBUY_OUTRO_DURATION_SEC) {
          resolve();
          return;
        }
      } else {
        if (isSceneSpeechEnded && now >= sceneVisualBufferUntilMs) {
          currentSceneIdx++;
          if (currentSceneIdx >= scheduledScenes.length) {
            isOutro = true;
            outroStartMs = now;
          } else {
            startSceneSpeech(currentSceneIdx);
          }
        }

        const activeIdx = Math.min(currentSceneIdx, scheduledScenes.length - 1);
        const sc = scheduledScenes[activeIdx];
        const layout = precalculatedSubtitles[activeIdx];

        const sceneTimeSec = sceneSpeechStartMs > 0 ? Math.max(0, (now - sceneSpeechStartMs) / 1000) : 0;
        const sceneDurationSec = sceneVisualBufferUntilMs > 0 && sceneSpeechStartMs > 0
          ? Math.max(0.5, (sceneVisualBufferUntilMs - sceneSpeechStartMs) / 1000)
          : Math.max(3.0, sc.durationSec || 4.0);

        let activeWordIdx = 0;
        let localWordProgress = 0;
        if (layout && layout.words.length > 0) {
          if (!isSceneSpeaking && sceneSpeechStartMs === 0) {
            activeWordIdx = 0;
            localWordProgress = 0;
          } else if (isSceneSpeechEnded) {
            activeWordIdx = layout.words.length - 1;
            localWordProgress = 1;
          } else if (latestBoundaryChar > 0) {
            for (let w = 0; w < layout.words.length; w++) {
              if (latestBoundaryChar >= layout.words[w].charStart && latestBoundaryChar <= layout.words[w].charEnd) {
                activeWordIdx = w;
                const wordLen = Math.max(1, layout.words[w].charEnd - layout.words[w].charStart);
                localWordProgress = clamp((latestBoundaryChar - layout.words[w].charStart) / wordLen, 0, 1);
                break;
              }
              if (latestBoundaryChar > layout.words[w].charEnd) {
                activeWordIdx = w;
                localWordProgress = 1;
              }
            }
          } else {
            const rateMultiplier = voiceTone === 'energetic' ? 1.07 : voiceTone === 'calm_luxury' ? 0.93 : 1.0;
            const charsPerSec = 15 * rateMultiplier;
            const elapsedSec = Math.max(0, (now - sceneSpeechStartMs) / 1000);
            const estChar = Math.min(layout.cleanText.length - 1, Math.floor(elapsedSec * charsPerSec));

            for (let w = 0; w < layout.words.length; w++) {
              if (estChar >= layout.words[w].charStart && estChar <= layout.words[w].charEnd) {
                activeWordIdx = w;
                const wordLen = Math.max(1, layout.words[w].charEnd - layout.words[w].charStart);
                localWordProgress = clamp((estChar - layout.words[w].charStart) / wordLen, 0, 1);
                break;
              }
              if (estChar > layout.words[w].charEnd) {
                activeWordIdx = w;
                localWordProgress = 1;
              }
            }
          }
        }

        drawSceneAt(activeIdx, sceneTimeSec, sceneDurationSec, masterElapsedSec, activeWordIdx, localWordProgress);

        const approxTotalSec = scheduledScenes.length * 3.8 + DBUY_OUTRO_DURATION_SEC;
        const pct = Math.min(89, Math.round(35 + (masterElapsedSec / approxTotalSec) * 54));
        onProgress?.(pct, `Rendering scene ${activeIdx + 1}/${scheduledScenes.length}... (${masterElapsedSec.toFixed(1)}s)`);
      }

      requestAnimationFrame(tick);
    };

    requestAnimationFrame(tick);
  });

  window.clearTimeout(watchdogId);
  if (fallbackTimerId) clearTimeout(fallbackTimerId);
  recorder.stop();
  const blob = await stopped;
  stopBrowserSpeechSynthesis();
  if (audioCtx) {
    audioCtx.close().catch(() => {});
  }

  const finalDurationSec = masterAnchorMs
    ? (performance.now() - masterAnchorMs) / 1000
    : scheduledScenes.reduce((a, s) => a + s.durationSec, 0) + DBUY_OUTRO_DURATION_SEC;

  return { blob, finalDurationSec };
}

// ============================================================================
// Main Exported 60fps Pro Motion Graphics Commercial Video Compositor
// ============================================================================
interface ScheduledScene {
  index: number;
  scene: CommercialScenePlan;
  photo: PreparedMotionPhoto;
  motionStyle: CommercialMotionStyle;
  startSec: number;
  endSec: number;
  durationSec: number;
  precalculatedSubtitles?: PrecalcSceneSubtitleLayout;
}

export async function renderProMotionCommercialVideo(
  params: {
    product: Product;
    selectedImages: string[];
    aspectRatio: CommercialAspectRatio;
    generationMode?: 'mode1_card' | 'mode2_cinematic';
    resolution?: CommercialResolutionPreset;
    visualTheme: CommercialVisualTheme;
    musicMood: CommercialMusicMood;
    scenes: CommercialScenePlan[];
    voiceoverScript: string;
    voiceoverAudioBase64?: string;
    enableVoiceover?: boolean;
    voiceTone?: CommercialVoiceTone;
    voiceAccent?: CommercialVoiceAccent;
    priceBanner?: string;
    includeWebLinkOverlay?: boolean;
    accentColorHex?: string;
    dominantColors?: { primaryAccent: string; secondaryGlow: string; pedestalColor: string };
    discountTag?: string;
    ratingScore?: number;
    ratingReviewCount?: number;
    ctaText?: string;
    modelUsed?: string;
  },
  onProgress?: (progress: PromoVideoGenerationProgress) => void
): Promise<PromoVideoGenerationResult> {
  const aspectRatio: CommercialAspectRatio = params.aspectRatio === '16:9' ? '16:9' : '9:16';
  const resolution: CommercialResolutionPreset = params.resolution === '720p' ? '720p' : '1080p';
  const targetWidth =
    aspectRatio === '16:9'
      ? resolution === '1080p' ? 1920 : 1280
      : resolution === '1080p' ? 1080 : 720;
  const targetHeight =
    aspectRatio === '16:9'
      ? resolution === '1080p' ? 1080 : 720
      : resolution === '1080p' ? 1920 : 1280;

  const bpmMap: Record<CommercialMusicMood, number> = {
    upbeat_tech: 118,
    modern_corporate: 108,
    chill_lofi: 86,
    luxury_ambient: 76,
  };
  const bpm = bpmMap[params.musicMood] || 118;

  onProgress?.({
    stage: 'visuals',
    progressPct: 16,
    message: 'Loading & Analyzing Product Photos for 2.5D Motion Stage...',
    detail: 'Extracting accent colors & building pre-blurred ambient glow layers',
  });

  const directorAccentRgb = hexToRgb(params.dominantColors?.primaryAccent || params.accentColorHex);
  const uniqueUrls = Array.from(new Set(params.selectedImages.filter(Boolean))).slice(0, 6);
  const loadedImgs = await Promise.all(uniqueUrls.map((u) => loadImageElement(u)));
  const preparedPhotos: PreparedMotionPhoto[] = [];

  for (let i = 0; i < loadedImgs.length; i++) {
    const img = loadedImgs[i];
    if (img) {
      preparedPhotos.push(analyzePhotoForMotion(img, uniqueUrls[i], directorAccentRgb));
    }
  }

  if (preparedPhotos.length === 0) {
    throw new Error('Could not load any selected product photos for video rendering.');
  }

  const activeScenes =
    params.scenes && params.scenes.length > 0
      ? params.scenes
      : buildDirectorFallbackScenes(params.product, params.visualTheme);

  const rawSceneDuration = activeScenes.reduce((sum, s) => sum + Math.max(1.8, Number(s.durationSec) || 2.4), 0);

  onProgress?.({
    stage: 'audio',
    progressPct: 24,
    message: 'Mixing Voiceover & 17% Auto-Ducked Beat + Transition SFX...',
    detail: params.voiceoverAudioBase64
      ? 'Layering English Studio Voiceover + Beat + Whoosh Cuts + DBuy Outro Chime'
      : 'Synthesizing Studio Beat + Whoosh Cuts + 2.5s DBuy Outro Chime',
  });

  // Decode voiceover WAV separately for exact AudioBuffer RMS speech-envelope word timing (0ms subtitle drift!)
  let decodedVoiceBuffer: AudioBuffer | null = null;
  if (params.voiceoverAudioBase64) {
    try {
      const OfflineCtx = window.OfflineAudioContext || (window as any).webkitOfflineAudioContext;
      if (OfflineCtx) {
        const cleanB64 = params.voiceoverAudioBase64.includes(',')
          ? params.voiceoverAudioBase64.split(',')[1]
          : params.voiceoverAudioBase64;
        const bin = atob(cleanB64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const decCtx = new OfflineCtx(1, SAMPLE_RATE, SAMPLE_RATE);
        decodedVoiceBuffer = await decCtx.decodeAudioData(bytes.buffer.slice(0));
      }
    } catch {
      decodedVoiceBuffer = null;
    }
  }

  const initialAudio = await renderCommercialAudioMix({
    musicMood: params.musicMood,
    requestedDurationSec: rawSceneDuration + DBUY_OUTRO_DURATION_SEC,
    voiceoverAudioBase64: params.voiceoverAudioBase64,
    outroDurationSec: DBUY_OUTRO_DURATION_SEC,
  });

  // Keep tight high-converting ~12s pacing (~9.5s main + 2.5s DBuy Outro) or expand smoothly up to 15s total
  const targetMainDurationSec = initialAudio.hasVoiceover
    ? Math.max(
        8.5,
        Math.min(12.5, Math.ceil((0.45 + initialAudio.voiceDurationSec + 0.3) * 10) / 10)
      )
    : Math.max(9.2, Math.min(11.0, Math.round(rawSceneDuration * 10) / 10));

  const totalDurationSec =
    Math.round((targetMainDurationSec + DBUY_OUTRO_DURATION_SEC) * 10) / 10;

  const finalAudio =
    Math.abs(initialAudio.finalDurationSec - totalDurationSec) > 0.15
      ? await renderCommercialAudioMix({
          musicMood: params.musicMood,
          requestedDurationSec: totalDurationSec,
          exactDurationSec: totalDurationSec,
          voiceoverAudioBase64: params.voiceoverAudioBase64,
          outroDurationSec: DBUY_OUTRO_DURATION_SEC,
        })
      : initialAudio;

  // Build exact scheduled scenes timeline scaled to targetMainDurationSec & anchored to AudioBuffer speech energy
  const scheduledScenes: ScheduledScene[] = [];
  const cleanFullScript = sanitizeSpokenVoiceoverScript(params.voiceoverScript || '');
  const fallbackSentences = cleanFullScript
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  // Measure active speech window in decoded Gemini TTS AudioBuffer (starts at 0.4s in mix)
  let speechStartInMix = 0.4;
  let speechEndInMix = targetMainDurationSec - 0.25;
  const wordWeightsPerScene: number[][] = [];
  let speechEnergyCdf: number[] = [];

  const sceneSyncedLines = activeScenes.map((s, i) => {
    return (
      sanitizeCommercialCopy(s.voiceoverLine || '') ||
      fallbackSentences[i] ||
      (i === activeScenes.length - 1 ? fallbackSentences[fallbackSentences.length - 1] || cleanFullScript : '')
    );
  });

  if (decodedVoiceBuffer && finalAudio.hasVoiceover) {
    const ch = decodedVoiceBuffer.getChannelData(0);
    const sr = decodedVoiceBuffer.sampleRate;
    const stepSamples = Math.max(1, Math.floor(sr * 0.02)); // 20ms analysis frames
    const rmsFrames: number[] = [];
    let maxRms = 0;

    for (let i = 0; i < ch.length; i += stepSamples) {
      let sum = 0;
      const end = Math.min(ch.length, i + stepSamples);
      for (let k = i; k < end; k++) {
        sum += ch[k] * ch[k];
      }
      const rms = Math.sqrt(sum / Math.max(1, end - i));
      rmsFrames.push(rms);
      if (rms > maxRms) maxRms = rms;
    }

    const speechThreshold = Math.max(0.012, maxRms * 0.09);
    let firstFrame = 0;
    let lastFrame = Math.max(0, rmsFrames.length - 1);
    while (firstFrame < rmsFrames.length - 1 && rmsFrames[firstFrame] < speechThreshold) firstFrame++;
    while (lastFrame > firstFrame && rmsFrames[lastFrame] < speechThreshold) lastFrame--;

    speechStartInMix = 0.4 + firstFrame * 0.02;
    speechEndInMix = Math.min(targetMainDurationSec - 0.1, 0.4 + (lastFrame + 1) * 0.02);

    // Build cumulative voiced weight between firstFrame..lastFrame so silent pauses don't advance words prematurely
    const activeSlice = rmsFrames.slice(firstFrame, lastFrame + 1);
    let accum = 0;
    speechEnergyCdf = activeSlice.map((r) => {
      const voicedWeight = r >= speechThreshold ? 1.0 : 0.08;
      accum += voicedWeight;
      return accum;
    });
    if (accum > 0) {
      speechEnergyCdf = speechEnergyCdf.map((v) => v / accum);
    }
  }

  // Allocate scene durations proportionally to word speaking weight when voiceover exists, so scenes switch smoothly between spoken lines
  const sceneTextWeights = sceneSyncedLines.map((line, idx) => {
    const words = line.split(/\s+/).filter(Boolean);
    const charWeight = words.reduce((sum, w) => sum + Math.max(3, w.length + 1.5), 0);
    wordWeightsPerScene.push(words.map((w) => Math.max(3, w.length + 1.5)));
    return charWeight || Math.max(12, Number(activeScenes[idx].durationSec || 2.4) * 10);
  });
  const totalWordWeight = sceneTextWeights.reduce((a, b) => a + b, 0);

  let cursor = 0;
  for (let i = 0; i < activeScenes.length; i++) {
    const s = activeScenes[i];
    const ratioDur = (sceneTextWeights[i] / Math.max(1, totalWordWeight)) * targetMainDurationSec;
    const dur =
      i === activeScenes.length - 1
        ? Math.max(1.2, targetMainDurationSec - cursor)
        : Math.max(1.35, ratioDur);
    const photo = preparedPhotos[i % preparedPhotos.length];
    const motionStyle = normalizeMotionStyle(s.motionStyle || s.cameraMotion, i);

    scheduledScenes.push({
      index: i,
      scene: { ...s, voiceoverLine: sceneSyncedLines[i], motionStyle, cameraMotion: motionStyle },
      photo,
      motionStyle,
      startSec: cursor,
      endSec: cursor + dur,
      durationSec: dur,
    });
    cursor += dur;
  }

  // Pre-calculate exact [startSec, endSec] timeline for every spoken word anchored to AudioBuffer speech energy (0ms drift!)
  interface WordAudioSlot {
    sceneIdx: number;
    wordIdxInScene: number;
    startSec: number;
    endSec: number;
  }
  const audioAnchoredWordSlots: WordAudioSlot[] = [];
  if (finalAudio.hasVoiceover && totalWordWeight > 0) {
    const mapNormProgressToAudioSec = (normP: number): number => {
      const clampedP = clamp(normP, 0, 1);
      if (speechEnergyCdf.length > 2) {
        let frameIdx = 0;
        while (frameIdx < speechEnergyCdf.length - 1 && speechEnergyCdf[frameIdx] < clampedP) {
          frameIdx++;
        }
        const frac = frameIdx / Math.max(1, speechEnergyCdf.length - 1);
        return lerp(speechStartInMix, speechEndInMix, frac);
      }
      return lerp(speechStartInMix, speechEndInMix, clampedP);
    };

    let runningWeight = 0;
    for (let sIdx = 0; sIdx < scheduledScenes.length; sIdx++) {
      const weights = wordWeightsPerScene[sIdx] || [];
      for (let wIdx = 0; wIdx < weights.length; wIdx++) {
        const wStartP = runningWeight / totalWordWeight;
        runningWeight += weights[wIdx];
        const wEndP = runningWeight / totalWordWeight;
        const startSec = mapNormProgressToAudioSec(wStartP);
        const endSec = Math.max(startSec + 0.04, mapNormProgressToAudioSec(wEndP));
        audioAnchoredWordSlots.push({
          sceneIdx: sIdx,
          wordIdxInScene: wIdx,
          startSec,
          endSec,
        });
      }
    }

    // Align scene boundaries cleanly to first spoken word of each subsequent scene (while keeping scene 0 at t=0)
    for (let sIdx = 1; sIdx < scheduledScenes.length; sIdx++) {
      const firstWordOfScene = audioAnchoredWordSlots.find((slot) => slot.sceneIdx === sIdx);
      if (firstWordOfScene) {
        const cutSec = clamp(
          firstWordOfScene.startSec - 0.06,
          scheduledScenes[sIdx - 1].startSec + 1.0,
          targetMainDurationSec - (scheduledScenes.length - sIdx) * 0.9
        );
        scheduledScenes[sIdx - 1].endSec = cutSec;
        scheduledScenes[sIdx - 1].durationSec = Math.max(0.9, cutSec - scheduledScenes[sIdx - 1].startSec);
        scheduledScenes[sIdx].startSec = cutSec;
        const nextEnd =
          sIdx === scheduledScenes.length - 1 ? targetMainDurationSec : scheduledScenes[sIdx].endSec;
        scheduledScenes[sIdx].endSec = nextEnd;
        scheduledScenes[sIdx].durationSec = Math.max(0.9, nextEnd - cutSec);
      }
    }
  }

  // Inject crisp whoosh SFX on scene cuts & uplifting shimmer chime on 2.5s DBuy Outro
  const cutTimes = scheduledScenes.slice(1).map((s) => s.startSec);
  overlayTransitionSfxIntoAudioBuffer(finalAudio.audioBuffer, cutTimes, targetMainDurationSec);

  const formattedDefaultPrice =
    Number(params.product.price) > 0
      ? `Only $${(Math.round(Number(params.product.price) * 100) / 100).toFixed(
          Number.isInteger(Number(params.product.price)) ? 0 : 2
        )}`
      : '';
  const priceBannerText = sanitizeCommercialCopy(params.priceBanner ?? formattedDefaultPrice);
  const includeWebLink = params.includeWebLinkOverlay !== false;
  const particles = generateStudioParticles(30);

  const createFrameRenderer = (w: number, h: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Failed to initialize 2D motion graphics canvas.');

    // Pre-calculate subtitle metrics once for all scenes at this exact canvas resolution (0 ctx.measureText in 60fps loop!)
    const precalculatedSubtitles: PrecalcSceneSubtitleLayout[] = scheduledScenes.map((sc, idx) => {
      return precalculateSceneSubtitleLayout(
        ctx,
        w,
        h,
        sc.scene.voiceoverLine || sc.scene.headline,
        idx
      );
    });

    const drawOutroAt = (outroT: number, outroBlend: number = 1) => {
      renderDBuyBrandedOutroCard(
        ctx,
        w,
        h,
        outroT,
        DBUY_OUTRO_DURATION_SEC,
        priceBannerText,
        outroBlend,
        particles,
        params.ctaText
      );
    };

    const drawSceneAt = (
      activeIdx: number,
      sceneTimeSec: number,
      sceneDurationSec: number,
      masterElapsedSec: number,
      activeWordIdx: number,
      localWordProgress: number
    ) => {
      const current = scheduledScenes[activeIdx] || scheduledScenes[0];
      const prev = current.index > 0 ? scheduledScenes[current.index - 1] : null;
      const sceneProgress = clamp(sceneTimeSec / Math.max(0.1, sceneDurationSec), 0, 1);

      const inTransition = Boolean(prev && sceneTimeSec < SCENE_TRANSITION_SEC);
      const transProgress = inTransition ? clamp(sceneTimeSec / SCENE_TRANSITION_SEC, 0, 1) : 1;

      const activeAccent =
        inTransition && prev
          ? mixRgb(prev.photo.accentRgb, current.photo.accentRgb, easeWhipOut(transProgress))
          : current.photo.accentRgb;
      const activeSecondary =
        inTransition && prev
          ? mixRgb(prev.photo.secondaryRgb, current.photo.secondaryRgb, easeWhipOut(transProgress))
          : current.photo.secondaryRgb;

      // Mode 2: Full-Bleed 3D Volumetric Studio Commercial Scene (Auto White BG Removal + Rim Light + Reflection)
      if (params.generationMode === 'mode2_cinematic') {
        renderCinematicStudioScene(
          ctx,
          w,
          h,
          activeIdx,
          sceneTimeSec,
          sceneDurationSec,
          masterElapsedSec,
          activeWordIdx,
          localWordProgress,
          current,
          prev,
          inTransition,
          transProgress,
          params.dominantColors,
          activeAccent,
          activeSecondary,
          particles,
          params.ratingScore || 4.9,
          params.ratingReviewCount || 1280,
          priceBannerText,
          precalculatedSubtitles[activeIdx]
        );
        return;
      }

      // 1. Dynamic Multi-Layer Studio Background (Ambient Glow + Grid + Particles)
      renderDynamicStudioBackground(
        ctx,
        w,
        h,
        masterElapsedSec,
        activeAccent,
        activeSecondary,
        current.photo.blurredBackdrop,
        params.visualTheme,
        particles,
        bpm
      );

      // 1b. Glowing 3D Studio Pedestal & Floor Reflection beneath Product
      const isLandscape = w > h;
      const scaleFactor = Math.min(w, h) / 720;
      const beatPhase = (sceneTimeSec * (bpm / 60)) % 1;
      const beatPulse = Math.pow(1 - beatPhase, 3);
      const stageCenterX = isLandscape ? w / 2 : w * 0.45;
      const stageCenterY = isLandscape ? h * 0.48 : h * 0.39;
      const maxStageW = isLandscape ? w * 0.46 : w * 0.64;
      const maxStageH = isLandscape ? h * 0.62 : h * 0.36;
      let cardW = maxStageW;
      let cardH = cardW / Math.max(0.55, Math.min(1.85, current.photo.aspect));
      if (cardH > maxStageH) {
        cardH = maxStageH;
        cardW = cardH * Math.max(0.55, Math.min(1.85, current.photo.aspect));
      }
      cardW = Math.max(cardW, maxStageW * 0.72);
      cardH = Math.max(cardH, maxStageH * 0.68);

      const pedestalRgb: [number, number, number] =
        hexToRgb(params.dominantColors?.pedestalColor) || [30, 41, 59];
      const pedestalCenterY = stageCenterY + cardH * 0.46;
      const pedestalRadiusX = cardW * 0.64;
      const pedestalRadiusY = pedestalRadiusX * 0.28;
      const hoverOffsetY = Math.sin(sceneTimeSec * 2.6) * 8 * scaleFactor;

      renderGlowingStudioPedestal(
        ctx,
        stageCenterX,
        pedestalCenterY,
        pedestalRadiusX,
        pedestalRadiusY,
        activeAccent,
        pedestalRgb,
        beatPulse,
        hoverOffsetY,
        scaleFactor
      );

      // 2. Outgoing Whip-Cut Product Card during crisp 0.28s transition
      if (inTransition && prev) {
        renderAnimatedProductStage(
          ctx,
          w,
          h,
          prev.photo,
          prev.motionStyle,
          1,
          prev.durationSec + sceneTimeSec,
          prev.photo.accentRgb,
          1 - transProgress,
          true,
          transProgress,
          bpm
        );
      }

      // 3. Incoming / Active 2.5D/3D Animated Product Stage
      renderAnimatedProductStage(
        ctx,
        w,
        h,
        current.photo,
        current.motionStyle,
        sceneProgress,
        sceneTimeSec,
        activeAccent,
        inTransition ? clamp(transProgress * 1.4, 0, 1) : 1,
        false,
        0,
        bpm
      );

      // Brief crisp optical flash bloom on scene cut
      if (inTransition && transProgress < 0.45) {
        const flashAlpha = Math.sin((transProgress / 0.45) * Math.PI) * 0.18;
        ctx.fillStyle = `rgba(255, 255, 255, ${flashAlpha})`;
        ctx.fillRect(0, 0, w, h);
      }

      // 4. Animated Feature Callout Badge, Kinetic Headline & DBuy HUD
      renderKineticCalloutsAndHud(
        ctx,
        w,
        h,
        current.scene,
        sceneTimeSec,
        sceneDurationSec,
        masterElapsedSec,
        targetMainDurationSec,
        activeAccent,
        priceBannerText,
        includeWebLink
      );

      // 4b. Kinetic Typography & Animated UI Badges (strictly above bottom 25% & left of right 18% in 9:16)
      const safeBadgeX = isLandscape ? w / 2 : w * 0.45;
      const safeBadgeY = isLandscape ? h * 0.78 : Math.min(h * 0.575, stageCenterY + cardH * 0.56);

      const discountTag =
        params.discountTag ||
        (Number(params.product.origPrice) > Number(params.product.price)
          ? `-${Math.round((1 - Number(params.product.price) / Number(params.product.origPrice)) * 100)}% OFF`
          : '');
      const formattedPrice =
        Number(params.product.price) > 0 ? `$${Number(params.product.price).toFixed(2)}` : '';

      // Scene 1 Hook & Scene 4 CTA: Kinetic Discount & Price Pill
      if ((current.scene.role === 'hook' || current.scene.role === 'cta') && formattedPrice) {
        const badgeEnter = easeSpringOvershoot(clamp((sceneTimeSec - 0.15) / 0.4, 0, 1));
        const badgeExit = clamp((sceneDurationSec - sceneTimeSec) / 0.2, 0, 1);
        renderKineticDiscountAndPriceBadge(
          ctx,
          safeBadgeX,
          safeBadgeY,
          discountTag,
          formattedPrice,
          badgeEnter * badgeExit,
          lerp(0.75, 1, badgeEnter),
          scaleFactor,
          activeAccent
        );
      }

      // Scene 2 Feature Showcase: Sleek Glassmorphism Spec Card
      const specBadge = (current.scene.calloutBadge || current.scene.roleLabel || '').toUpperCase();
      const specDetail = current.scene.specDetail || (params.product.features && params.product.features[0]) || '';
      if (current.scene.role === 'showcase' && (specBadge || specDetail)) {
        const specEnter = easeSpringOvershoot(clamp((sceneTimeSec - 0.12) / 0.4, 0, 1));
        const specExit = clamp((sceneDurationSec - sceneTimeSec) / 0.2, 0, 1);
        renderGlassmorphismSpecCard(
          ctx,
          safeBadgeX,
          safeBadgeY,
          specBadge,
          specDetail,
          specEnter * specExit,
          lerp(0.75, 1, specEnter),
          scaleFactor,
          activeAccent
        );
      }

      // Scene 3 Benefit / Social Proof: 5-Star Customer Rating Pop-up
      if (current.scene.role === 'benefit') {
        const ratingEnter = easeSpringOvershoot(clamp((sceneTimeSec - 0.1) / 0.42, 0, 1));
        const ratingExit = clamp((sceneDurationSec - sceneTimeSec) / 0.2, 0, 1);
        const score = params.ratingScore || 4.9;
        const reviews = params.ratingReviewCount || 1280;
        render5StarRatingBadge(
          ctx,
          safeBadgeX,
          safeBadgeY,
          score,
          reviews,
          ratingEnter * ratingExit,
          lerp(0.75, 1, ratingEnter),
          scaleFactor
        );
      }

      // 5. Zero-Lag Pre-Calculated Word-by-Word Highlighted Subtitles
      const layout = precalculatedSubtitles[activeIdx];
      const exitAlpha = clamp((sceneDurationSec - sceneTimeSec) / 0.18, 0, 1);
      renderZeroLagWordByWordSubtitles(
        ctx,
        w,
        h,
        layout,
        activeWordIdx,
        localWordProgress,
        exitAlpha,
        activeAccent
      );
    };

    const outroCrossfadeSec = 0.38;

    const drawFrameAt = (t: number) => {
      if (t >= targetMainDurationSec) {
        const outroT = clamp(t - targetMainDurationSec, 0, DBUY_OUTRO_DURATION_SEC);
        drawOutroAt(outroT, 1);
        return;
      }

      // Find active scene
      let current = scheduledScenes[scheduledScenes.length - 1];
      for (const s of scheduledScenes) {
        if (t >= s.startSec && t < s.endSec) {
          current = s;
          break;
        }
      }

      const sceneTimeSec = Math.max(0, t - current.startSec);
      const layout = precalculatedSubtitles[current.index];
      let wordIdx = 0;
      let wordProgress = 0;

      // Exact AudioBuffer speech-envelope lock when voiceoverAudioBase64 is present (0ms subtitle drift!)
      const sceneSlots = audioAnchoredWordSlots.filter((slot) => slot.sceneIdx === current.index);
      if (sceneSlots.length > 0 && layout && layout.words.length > 0) {
        let matched = sceneSlots[0];
        if (t >= sceneSlots[sceneSlots.length - 1].endSec) {
          matched = sceneSlots[sceneSlots.length - 1];
          wordIdx = Math.min(layout.words.length - 1, matched.wordIdxInScene);
          wordProgress = 1;
        } else {
          for (const slot of sceneSlots) {
            if (t >= slot.startSec && t <= slot.endSec) {
              matched = slot;
              break;
            }
            if (t > slot.endSec) {
              matched = slot;
            }
          }
          wordIdx = Math.min(layout.words.length - 1, matched.wordIdxInScene);
          wordProgress = clamp(
            (t - matched.startSec) / Math.max(0.03, matched.endSec - matched.startSec),
            0,
            1
          );
        }
      } else if (layout && layout.words.length > 0) {
        const prog = clamp(sceneTimeSec / Math.max(0.1, current.durationSec), 0, 1);
        const rawIdx = prog * layout.words.length;
        wordIdx = Math.min(layout.words.length - 1, Math.floor(rawIdx));
        wordProgress = rawIdx - wordIdx;
      }

      drawSceneAt(
        current.index,
        sceneTimeSec,
        current.durationSec,
        t,
        wordIdx,
        wordProgress
      );

      // Smooth Crossfade into Branded 2.5-Second DBuy Outro
      const timeBeforeOutro = targetMainDurationSec - t;
      if (timeBeforeOutro < outroCrossfadeSec) {
        const outroBlend = easeInOutExpo(1 - timeBeforeOutro / outroCrossfadeSec);
        drawOutroAt(outroBlend * 0.22, outroBlend);
      }
    };

    return { canvas, drawFrameAt, drawSceneAt, drawOutroAt, precalculatedSubtitles };
  };

  onProgress?.({
    stage: 'rendering',
    progressPct: 33,
    message: `Rendering ${aspectRatio} 60fps Pro Motion Graphics...`,
    detail: `${targetWidth}×${targetHeight} @ ${TARGET_FPS}fps · ${totalDurationSec.toFixed(1)}s Commercial + 2.5s DBuy Outro`,
  });

  let finalWidth = targetWidth;
  let finalHeight = targetHeight;
  let blob: Blob | null = null;
  let encoderUsed: 'webcodecs-mp4' | 'mediarecorder-fallback' = 'webcodecs-mp4';
  let recordedDurationSec = totalDurationSec;

  const enableVoiceover = params.enableVoiceover !== false;
  const voiceTone: CommercialVoiceTone = params.voiceTone || 'energetic';
  const voiceAccent: CommercialVoiceAccent = params.voiceAccent || 'us';

  // When Gemini TTS voiceover AudioBuffer is already pre-mixed into finalAudio.audioBuffer, use WebCodecs 1080p @ 60fps
  // directly (with our exact AudioBuffer RMS speech-envelope word timeline) so subtitles have 0ms drift!
  // Only fall back to live SpeechSynthesis MediaRecorder when there is NO pre-decoded TTS audio buffer.
  const shouldUseAudioSyncedRecorder =
    !finalAudio.hasVoiceover &&
    ((enableVoiceover && isBrowserSpeechSynthesisSupported()) ||
      typeof (window as any).VideoEncoder === 'undefined');

  if (shouldUseAudioSyncedRecorder && typeof MediaRecorder !== 'undefined') {
    try {
      encoderUsed = 'mediarecorder-fallback';
      finalWidth = aspectRatio === '16:9' ? 1280 : 720;
      finalHeight = aspectRatio === '16:9' ? 720 : 1280;
      const syncedRenderer = createFrameRenderer(finalWidth, finalHeight);

      const syncResult = await encodeAudioSynced60fpsWithMediaRecorder(
        syncedRenderer.canvas,
        TARGET_FPS,
        scheduledScenes,
        syncedRenderer.precalculatedSubtitles,
        finalAudio.audioBuffer,
        syncedRenderer.drawSceneAt,
        syncedRenderer.drawOutroAt,
        enableVoiceover,
        voiceTone,
        voiceAccent,
        (pct, detail) => {
          onProgress?.({
            stage: pct >= 90 ? 'encoding' : 'rendering',
            progressPct: pct,
            message:
              pct >= 90
                ? 'Finalizing Audio-Synced 60fps Commercial...'
                : `Recording ${aspectRatio} 60fps Commercial...`,
            detail,
          });
        }
      );
      blob = syncResult.blob;
      recordedDurationSec = Math.round(syncResult.finalDurationSec * 10) / 10;
    } catch (errSync) {
      console.warn('[AUDIO-SYNC] Audio-synced MediaRecorder threw, trying offline WebCodecs:', errSync);
    }
  }

  // Secondary Path: WebCodecs 60fps H.264/AAC MP4 (used when pre-mixed audio is available or offline rendering)
  if (!blob) {
    try {
      const primaryRenderer = createFrameRenderer(finalWidth, finalHeight);
      blob = await encode60fpsWithWebCodecs(
        primaryRenderer.canvas,
        finalWidth,
        finalHeight,
        TARGET_FPS,
        totalDurationSec,
        finalAudio.audioBuffer,
        primaryRenderer.drawFrameAt,
        (pct, detail) => {
          onProgress?.({
            stage: pct >= 90 ? 'encoding' : 'rendering',
            progressPct: pct,
            message:
              pct >= 90
                ? 'Finalizing 60fps H.264 / AAC Commercial MP4...'
                : `Rendering ${aspectRatio} 60fps Commercial...`,
            detail,
          });
        }
      );
      encoderUsed = 'webcodecs-mp4';
    } catch (err1080) {
      if (resolution === '1080p') {
        try {
          finalWidth = aspectRatio === '16:9' ? 1280 : 720;
          finalHeight = aspectRatio === '16:9' ? 720 : 1280;
          const hdRenderer = createFrameRenderer(finalWidth, finalHeight);
          blob = await encode60fpsWithWebCodecs(
            hdRenderer.canvas,
            finalWidth,
            finalHeight,
            TARGET_FPS,
            totalDurationSec,
            finalAudio.audioBuffer,
            hdRenderer.drawFrameAt,
            (pct, detail) => {
              onProgress?.({
                stage: pct >= 90 ? 'encoding' : 'rendering',
                progressPct: pct,
                message:
                  pct >= 90
                    ? 'Finalizing 60fps H.264 / AAC Commercial MP4...'
                    : `Rendering ${aspectRatio} 60fps HD Commercial...`,
                detail,
              });
            }
          );
          encoderUsed = 'webcodecs-mp4';
        } catch (err720) {
          console.warn('[MOTION-COMPOSITOR] WebCodecs unavailable, using MediaRecorder 60fps:', err1080, err720);
        }
      } else {
        console.warn('[MOTION-COMPOSITOR] WebCodecs unavailable, using MediaRecorder 60fps:', err1080);
      }
    }
  }

  // Seamless MediaRecorder 60fps fallback if offline WebCodecs also failed
  if (!blob) {
    encoderUsed = 'mediarecorder-fallback';
    finalWidth = aspectRatio === '16:9' ? 1280 : 720;
    finalHeight = aspectRatio === '16:9' ? 720 : 1280;
    const mrRenderer = createFrameRenderer(finalWidth, finalHeight);
    blob = await encode60fpsWithMediaRecorder(
      mrRenderer.canvas,
      TARGET_FPS,
      totalDurationSec,
      finalAudio.audioBuffer,
      mrRenderer.drawFrameAt,
      (pct, detail) => {
        onProgress?.({
          stage: 'rendering',
          progressPct: pct,
          message: `Recording ${aspectRatio} 60fps Commercial...`,
          detail,
        });
      }
    );
  }

  const finalVideoDuration = recordedDurationSec || totalDurationSec;

  const safeSlug =
    sanitizeCommercialCopy(params.product.title || 'product')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'commercial';
  const ext = blob.type.includes('webm') ? 'webm' : 'mp4';

  const file = new File(
    [blob],
    `dbuy-ad-${safeSlug}-${aspectRatio.replace(':', 'x')}-60fps.${ext}`,
    { type: blob.type || 'video/mp4' }
  );

  onProgress?.({
    stage: 'done',
    progressPct: 100,
    message: `60fps AI Commercial Ready (${finalVideoDuration.toFixed(1)}s ${aspectRatio})`,
    detail: `${(file.size / (1024 * 1024)).toFixed(2)} MB · ${finalWidth}×${finalHeight} @ ${TARGET_FPS}fps · ${
      finalAudio.hasVoiceover ? 'Voiceover (17% Duck)' : 'Studio Beat'
    } + 2.5s DBuy Outro`,
  });

  return {
    file,
    durationSec: finalVideoDuration,
    width: finalWidth,
    height: finalHeight,
    aspectRatio,
    encoderUsed,
    hasVoiceover: finalAudio.hasVoiceover,
    autoDucked: finalAudio.autoDucked,
    engineUsed: 'gemini-director-motion',
    modelUsed: params.modelUsed || 'gemini-2.5-flash',
    fps: TARGET_FPS,
    hasBrandedOutro: true,
  };
}
