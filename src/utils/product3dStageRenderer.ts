import { Product } from '../types';
import {
  drawIntroTypographyOverlay,
  type Product3dStudioSession,
  type ShowcaseFocusMode,
} from './product3dWebglStudio';
import {
  DBUY_SHORTS_ENGINE_CONFIG,
  sanitizeCommercialCopy,
} from './videoPromptOptimizer';

// Zero blocking dark pre-intro in 9:16 Shorts -> opens directly on the 3D spotlight podium Hook.
// Final 3.0s is dedicated strictly to the DBUY STORE brand outro + subscribe CTA.
export const DBUY_INTRO_DURATION_SEC = DBUY_SHORTS_ENGINE_CONFIG.brand.introDurationSec;
export const DBUY_OUTRO_DURATION_SEC = DBUY_SHORTS_ENGINE_CONFIG.brand.outroDurationSec;

export const STAGE_WIDTH = 1080;
export const STAGE_HEIGHT = 1920;

export type RawProductImageSource = HTMLImageElement | HTMLCanvasElement | ImageBitmap;

export interface StageRenderOptions {
  progress?: number;
  globalTimeSec?: number;
  totalDurationSec?: number;
  isStaticCover?: boolean;
  customHeadline?: string;
  customSubheadline?: string;
  customBadge?: string;
  categoryPill?: string;
  tagline?: string;
  subtitleText?: string;
  calloutBadge?: string;
  nextCutout?: RawProductImageSource | null;
  cutoutTransition?: number;
  accentColorHex?: string;
  rawProductImage?: RawProductImageSource | null;
  webglSession?: Product3dStudioSession | null;
  webglAngleIndex?: number;
  webglNextAngleIndex?: number;
  webglAngleBlend?: number;
  webglFocusMode?: ShowcaseFocusMode;
  webglZoomBoost?: number;
}

export interface ProductCutoutOptions {
  subjectBox?: [number, number, number, number];
  /** Set false only when source photo must bypass text/background stripping */
  stripBackgroundAndText?: boolean;
}

export interface RankedImageAuditHint {
  index: number;
  hasPersonOrModel?: boolean;
  hasInfographicTextOrCollage?: boolean;
  cleanScore?: number;
  subjectBox?: [number, number, number, number];
}

/**
 * Strict placeholder / invalid image detector.
 * Never allows dummy/SVG fallback placeholder assets inside 9:16 promo videos or covers.
 */
export function isPlaceholderOrInvalidImageUrl(url?: string | null): boolean {
  const s = (url || '').trim();
  if (!s) return true;
  const lower = s.toLowerCase();
  if (lower.startsWith('data:image/svg+xml')) return true;
  if (
    /placeholder|no[-_]?image|default[-_]?product|dummyimage|via\.placeholder|blank\.png|empty\.png/i.test(
      lower
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Validates and prioritizes original product image URLs using AI audit scores,
 * filtering out missing/placeholder URLs and de-prioritizing photos with people or collage text.
 */
export function filterAndRankCleanProductUrls(
  urls: string[],
  imageAudit?: RankedImageAuditHint[]
): string[] {
  const validEntries = urls
    .map((url, origIdx) => ({ url: (url || '').trim(), origIdx }))
    .filter((entry) => !isPlaceholderOrInvalidImageUrl(entry.url));

  if (validEntries.length === 0) return [];
  if (!imageAudit || imageAudit.length === 0) {
    return Array.from(new Set(validEntries.map((e) => e.url)));
  }

  const auditMap = new Map<number, RankedImageAuditHint>();
  for (const item of imageAudit) {
    if (typeof item?.index === 'number') {
      auditMap.set(item.index, item);
    }
  }

  const scored = validEntries.map((entry) => {
    const audit = auditMap.get(entry.origIdx);
    const hasPerson = Boolean(audit?.hasPersonOrModel);
    const hasClutter = Boolean(audit?.hasInfographicTextOrCollage);
    const baseScore = typeof audit?.cleanScore === 'number' ? audit.cleanScore : 75;
    const effectiveScore =
      baseScore - (hasPerson ? 60 : 0) - (hasClutter ? 30 : 0) - entry.origIdx * 0.1;
    return { ...entry, hasPerson, hasClutter, baseScore, effectiveScore };
  });

  const cleanOnly = scored.filter((s) => !s.hasPerson && s.baseScore >= 45);
  const pool = cleanOnly.length > 0 ? cleanOnly : scored;

  pool.sort((a, b) => b.effectiveScore - a.effectiveScore);
  return Array.from(new Set(pool.map((p) => p.url)));
}

export function buildDynamicStoreTagline(): string {
  return DBUY_SHORTS_ENGINE_CONFIG.brand.tagline;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function getSourceDimensions(src: RawProductImageSource): { w: number; h: number } {
  if ('naturalWidth' in src && src.naturalWidth > 0) {
    return { w: src.naturalWidth, h: src.naturalHeight };
  }
  return { w: src.width || 620, h: src.height || 620 };
}

/**
 * Prepares the full, uncropped product image on a high-resolution canvas without
 * pixel background-removal or silhouette cutouts (eliminating jagged white edges).
 * Keeps the exported signature compatible with all Shorts/Thumbnail/Veo callers.
 */
export async function extractProductCutout(
  img: HTMLImageElement | HTMLCanvasElement | ImageBitmap,
  _options?: ProductCutoutOptions
): Promise<HTMLCanvasElement> {
  if (img instanceof HTMLCanvasElement && (img as any).__isCleanCutout) {
    return img;
  }

  const { w: origW, h: origH } = getSourceDimensions(img);
  const maxDim = 1080;
  const scale = Math.min(1, maxDim / Math.max(1, Math.max(origW, origH)));
  const sw = Math.max(64, Math.round(origW * scale));
  const sh = Math.max(64, Math.round(origH * scale));

  const workCanvas = document.createElement('canvas');
  workCanvas.width = sw;
  workCanvas.height = sh;
  const wCtx = workCanvas.getContext('2d');
  if (!wCtx) return workCanvas;

  wCtx.imageSmoothingEnabled = true;
  wCtx.imageSmoothingQuality = 'high';
  wCtx.drawImage(img, 0, 0, origW, origH, 0, 0, sw, sh);

  (workCanvas as any).__isCleanCutout = true;
  return workCanvas;
}

/**
 * Cleanly wraps text into up to maxLines balanced uppercase lines using exact canvas measurement.
 */
function wrapTextIntoLines(
  ctx: CanvasRenderingContext2D,
  rawText: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const words = rawText.trim().toUpperCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return ['PREMIUM TECH GEAR'];
  if (words.length === 1) {
    let single = words[0];
    while (ctx.measureText(single).width > maxWidth && single.length > 4) {
      single = single.slice(0, -2) + '…';
    }
    return [single];
  }

  const full = words.join(' ');
  if (ctx.measureText(full).width <= maxWidth) {
    return [full];
  }

  if (maxLines >= 2) {
    let bestSplit = -1;
    let bestDiff = Infinity;
    for (let i = 1; i < words.length; i++) {
      const l1 = words.slice(0, i).join(' ');
      const l2 = words.slice(i).join(' ');
      const w1 = ctx.measureText(l1).width;
      const w2 = ctx.measureText(l2).width;
      if (w1 <= maxWidth && w2 <= maxWidth) {
        const diff = Math.abs(w1 - w2);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestSplit = i;
        }
      }
    }
    if (bestSplit !== -1) {
      return [words.slice(0, bestSplit).join(' '), words.slice(bestSplit).join(' ')];
    }
  }

  const lines: string[] = [];
  let idx = 0;
  while (idx < words.length && lines.length < maxLines) {
    if (lines.length === maxLines - 1) {
      let rest = words.slice(idx).join(' ');
      while (ctx.measureText(rest).width > maxWidth && rest.length > 4) {
        rest = rest.slice(0, -2).trimEnd() + '…';
      }
      lines.push(rest);
      idx = words.length;
      break;
    }

    let current = '';
    while (idx < words.length) {
      const candidate = current ? `${current} ${words[idx]}` : words[idx];
      if (ctx.measureText(candidate).width <= maxWidth || !current) {
        current = candidate;
        idx++;
      } else {
        break;
      }
    }
    if (current) lines.push(current);
  }

  return lines.length > 0 ? lines : ['PREMIUM TECH GEAR'];
}

/**
 * Generates a clean 2-line uppercase headline from the product title or custom headline.
 */
export function buildTwoLineHookHeadline(
  product: Product,
  customHeadline?: string
): [string, string] {
  const rawCustom = (customHeadline || '').trim();
  if (rawCustom) {
    if (rawCustom.includes('\n')) {
      const parts = rawCustom
        .split('\n')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      return [parts[0] || 'ELEVATE YOUR ROUTINE', parts[1] || ''];
    }
    if (rawCustom.includes('/')) {
      const parts = rawCustom
        .split('/')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      return [parts[0] || 'ELEVATE YOUR ROUTINE', parts[1] || ''];
    }
    const words = rawCustom.toUpperCase().split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      const mid = Math.ceil(words.length / 2);
      return [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
    }
    return [words[0] || 'SHOP NOW', ''];
  }

  const cleaned = sanitizeCommercialCopy(product.title || 'PREMIUM TECH ESSENTIALS')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[-–—|,]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();

  const words = cleaned.split(/\s+/).filter(Boolean).slice(0, 6);
  if (words.length <= 1) {
    return [words[0] || 'DBUY FEATURED', 'TECH FOR A BETTER YOU'];
  }
  if (words.length <= 4) {
    const mid = Math.ceil(words.length / 2);
    return [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
  }

  let bestSplit = Math.ceil(words.length / 2);
  let bestDiff = Infinity;
  for (let i = 2; i <= words.length - 2; i++) {
    const l1 = words.slice(0, i).join(' ');
    const l2 = words.slice(i).join(' ');
    const diff = Math.abs(l1.length - l2.length);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestSplit = i;
    }
  }
  return [words.slice(0, bestSplit).join(' '), words.slice(bestSplit).join(' ')];
}

/**
 * Draws clean vector social platform badges for outro screens.
 */
export function drawVectorSocialIcon(
  ctx: CanvasRenderingContext2D,
  platform: 'youtube' | 'tiktok' | 'instagram' | 'facebook',
  cx: number,
  cy: number,
  size: number
) {
  ctx.save();
  ctx.translate(cx, cy);
  const r = size * 0.5;

  if (platform === 'youtube') {
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.roundRect(-r, -r * 0.72, size, size * 0.72, r * 0.36);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(-r * 0.24, -r * 0.34);
    ctx.lineTo(r * 0.4, 0);
    ctx.lineTo(-r * 0.24, r * 0.34);
    ctx.closePath();
    ctx.fill();
  } else if (platform === 'tiktok') {
    ctx.fillStyle = '#090D16';
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    const drawNote = (ox: number, oy: number, color: string) => {
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = size * 0.11;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ox + r * 0.08, oy - r * 0.42);
      ctx.lineTo(ox + r * 0.08, oy + r * 0.25);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(ox - r * 0.12, oy + r * 0.26, r * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ox + r * 0.34, oy - r * 0.42, r * 0.26, Math.PI * 0.65, Math.PI * 1.05, false);
      ctx.stroke();
    };
    drawNote(-2, -1, '#25F4EE');
    drawNote(2, 1, '#FE2C55');
    drawNote(0, 0, '#FFFFFF');
  } else if (platform === 'instagram') {
    const igGrad = ctx.createLinearGradient(-r, r, r, -r);
    igGrad.addColorStop(0, '#F58529');
    igGrad.addColorStop(0.5, '#DD2A7B');
    igGrad.addColorStop(1, '#515BD4');
    ctx.fillStyle = igGrad;
    ctx.beginPath();
    ctx.roundRect(-r * 0.88, -r * 0.88, size * 0.88, size * 0.88, r * 0.45);
    ctx.fill();

    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = size * 0.085;
    ctx.beginPath();
    ctx.roundRect(-r * 0.56, -r * 0.56, size * 0.56, size * 0.56, r * 0.26);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.23, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(r * 0.32, -r * 0.32, r * 0.07, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = '#1877F2';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 ${Math.round(size * 0.74)}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('f', r * 0.05, r * 0.1);
  }
  ctx.restore();
}

/**
 * Draws the official crisp white DBuy shopping bag icon with checkmark cutout.
 */
function drawWhiteCheckShoppingBag(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  size: number
) {
  const s = size / 48;
  ctx.save();
  ctx.translate(centerX - size / 2, centerY - size / 2);
  ctx.scale(s, s);

  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(24, 15, 8.2, Math.PI, 0, false);
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.moveTo(9, 15);
  ctx.lineTo(39, 15);
  ctx.lineTo(42, 41);
  ctx.quadraticCurveTo(42.2, 44.5, 38.5, 44.5);
  ctx.lineTo(9.5, 44.5);
  ctx.quadraticCurveTo(5.8, 44.5, 6, 41);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#3B0764';
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(15.5, 29.5);
  ctx.lineTo(21.5, 35.5);
  ctx.lineTo(33, 23);
  ctx.stroke();

  ctx.restore();
}

/**
 * Optional pre-intro helper (kept exported for legacy compatibility; bypassed when DBUY_INTRO_DURATION_SEC = 0).
 */
export function renderWebsiteIntro(
  ctx: CanvasRenderingContext2D,
  introProgress: number,
  width: number,
  height: number
) {
  const p = clamp(introProgress, 0, 1);
  ctx.save();
  ctx.scale(width / STAGE_WIDTH, height / STAGE_HEIGHT);

  const W = STAGE_WIDTH;
  const H = STAGE_HEIGHT;
  const pal = DBUY_SHORTS_ENGINE_CONFIG.purpleStudioPalette;

  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, pal.bgTop);
  bg.addColorStop(0.5, pal.bgMid);
  bg.addColorStop(1, pal.bgFloor);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const ambient = ctx.createRadialGradient(W / 2, H * 0.48, 30, W / 2, H * 0.48, 620);
  ambient.addColorStop(0, 'rgba(196, 181, 253, 0.24)');
  ambient.addColorStop(1, 'rgba(15, 5, 36, 0)');
  ctx.fillStyle = ambient;
  ctx.fillRect(0, 0, W, H);

  ctx.restore();
  drawIntroTypographyOverlay(ctx, width, height, p);
}

/**
 * Draws a centered, cleanly padded red YouTube-style CTA button whose text never overflows.
 */
export function drawCenteredSubscribeCtaButton(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  label: string,
  baseFontPx: number,
  maxWidth: number,
  btnHeight: number,
  pulseScale = 1,
  glowBoost = false
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(pulseScale, pulseScale);

  const horizontalPad = Math.max(28, Math.round(btnHeight * 0.52));
  const iconSize = Math.round(baseFontPx * 0.62);
  const iconGap = Math.round(baseFontPx * 0.48);

  let fontSize = baseFontPx;
  ctx.font = `800 ${fontSize}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
  while (
    fontSize > 16 &&
    ctx.measureText(label).width + iconSize + iconGap + horizontalPad * 2 > maxWidth
  ) {
    fontSize -= 1;
    ctx.font = `800 ${fontSize}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
  }

  const textW = ctx.measureText(label).width;
  const contentW = iconSize + iconGap + textW;
  const btnW = Math.min(maxWidth, contentW + horizontalPad * 2);

  const grad = ctx.createLinearGradient(-btnW / 2, -btnHeight / 2, btnW / 2, btnHeight / 2);
  grad.addColorStop(0, '#EF4444');
  grad.addColorStop(1, '#DC2626');

  ctx.shadowColor = glowBoost ? 'rgba(239, 68, 68, 0.62)' : 'rgba(15, 5, 36, 0.52)';
  ctx.shadowBlur = glowBoost ? 28 : 18;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(-btnW / 2, -btnHeight / 2, btnW, btnHeight, btnHeight / 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(-btnW / 2 + 8, -btnHeight / 2 + 2, btnW - 16, btnHeight - 4, btnHeight / 2);
  ctx.clip();

  const contentStartX = -Math.min(contentW, btnW - horizontalPad * 1.4) / 2;
  const iconCx = contentStartX + iconSize * 0.45;
  const halfIcon = iconSize * 0.46;

  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.moveTo(iconCx - halfIcon * 0.7, -halfIcon);
  ctx.lineTo(iconCx + halfIcon, 0);
  ctx.lineTo(iconCx - halfIcon * 0.7, halfIcon);
  ctx.closePath();
  ctx.fill();

  const textStartX = contentStartX + iconSize + iconGap;
  const availTextW = btnW / 2 - horizontalPad * 0.6 - textStartX;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, textStartX, 1, Math.max(120, availTextW));

  ctx.restore();
  ctx.restore();
}

/**
 * Draws twin overhead spotlight beams + floating purple-white bokeh particles.
 */
function drawPurpleSpotlightAtmosphere(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  timeSec: number,
  isStaticCover: boolean
) {
  const sway = isStaticCover ? 0 : Math.sin(timeSec * 0.9) * 28;

  // Dual overhead volumetric spotlight cones
  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  const drawBeam = (topX: number, bottomCx: number, halfSpread: number, alphaPeak: number) => {
    const beamGrad = ctx.createLinearGradient(topX, 0, bottomCx, H * 0.78);
    beamGrad.addColorStop(0, `rgba(243, 232, 255, ${alphaPeak})`);
    beamGrad.addColorStop(0.55, `rgba(196, 181, 253, ${(alphaPeak * 0.48).toFixed(3)})`);
    beamGrad.addColorStop(1, 'rgba(139, 92, 246, 0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(topX - 110, 0);
    ctx.lineTo(topX + 110, 0);
    ctx.lineTo(bottomCx + halfSpread, H * 0.78);
    ctx.lineTo(bottomCx - halfSpread, H * 0.78);
    ctx.closePath();
    ctx.fill();
  };

  drawBeam(W * 0.22 + sway * 0.4, W * 0.5 + sway, 460, 0.22);
  drawBeam(W * 0.78 - sway * 0.4, W * 0.5 - sway, 460, 0.20);

  // Subtle floating studio bokeh dust motes
  const particleCount = 26;
  for (let i = 0; i < particleCount; i++) {
    const seedX = ((i * 197 + 43) % 100) / 100;
    const seedY = ((i * 313 + 71) % 100) / 100;
    const radius = 2.2 + (i % 4) * 1.4;
    const floatY = isStaticCover
      ? seedY * (H * 0.75) + 120
      : ((seedY - timeSec * (0.018 + (i % 3) * 0.008) + 10) % 1) * (H * 0.78) + 110;
    const floatX =
      seedX * (W - 120) +
      60 +
      (isStaticCover ? 0 : Math.sin(timeSec * 0.8 + i * 1.3) * 14);
    const pAlpha = 0.16 + ((i % 5) / 5) * 0.26;
    ctx.fillStyle = i % 3 === 0 ? `rgba(254, 240, 138, ${pAlpha})` : `rgba(243, 232, 255, ${pAlpha})`;
    ctx.beginPath();
    ctx.arc(floatX, floatY, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Branded Social CTA Outro Screen (Final 3.0 seconds in cohesive Vibrant Purple Studio Aesthetic).
 * Clear Subscribe callout (@DbuyStore) + www.dbuystore.com CTA honoring 9:16 safe zones.
 */
export function renderWebsiteOutro(
  ctx: CanvasRenderingContext2D,
  outroProgress: number,
  width: number,
  height: number
) {
  const p = clamp(outroProgress, 0, 1);
  const pal = DBUY_SHORTS_ENGINE_CONFIG.purpleStudioPalette;
  const brand = DBUY_SHORTS_ENGINE_CONFIG.brand;

  ctx.save();
  ctx.scale(width / STAGE_WIDTH, height / STAGE_HEIGHT);
  const W = STAGE_WIDTH;
  const H = STAGE_HEIGHT;

  const alpha = Math.min(1, p * 4.2);
  ctx.globalAlpha = alpha;

  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, pal.bgTop);
  bgGrad.addColorStop(0.45, pal.bgMid);
  bgGrad.addColorStop(1, pal.bgFloor);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Center violet radial spotlight aura + volumetric beams
  const ambient = ctx.createRadialGradient(W / 2, H * 0.42, 40, W / 2, H * 0.45, 720);
  ambient.addColorStop(0, 'rgba(167, 139, 250, 0.34)');
  ambient.addColorStop(0.55, 'rgba(91, 33, 182, 0.18)');
  ambient.addColorStop(1, 'rgba(15, 5, 36, 0)');
  ctx.fillStyle = ambient;
  ctx.fillRect(0, 0, W, H);

  drawPurpleSpotlightAtmosphere(ctx, W, H, p * DBUY_OUTRO_DURATION_SEC, false);

  // Soft glowing circular podium floor rings behind lower outro anchor
  ctx.save();
  const ringY = H * 0.72;
  ctx.strokeStyle = 'rgba(216, 180, 254, 0.22)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(W / 2, ringY, 440, 96, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(233, 213, 255, 0.14)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(W / 2, ringY, 540, 122, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  const easeOut = 1 - Math.pow(1 - Math.min(1, p * 2.4), 3);
  const zoom = 0.94 + easeOut * 0.06;
  ctx.translate(W / 2, H / 2);
  ctx.scale(zoom, zoom);

  drawWhiteCheckShoppingBag(ctx, 0, -475, 106);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 88px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  const dStr = 'D';
  const buyStr = 'BUY ';
  const storeStr = 'STORE';
  const dW = ctx.measureText(dStr).width;
  const buyW = ctx.measureText(buyStr).width;
  const storeW = ctx.measureText(storeStr).width;
  const titleStart = -(dW + buyW + storeW) / 2;

  ctx.textAlign = 'left';
  ctx.shadowColor = 'rgba(15, 5, 36, 0.65)';
  ctx.shadowBlur = 20;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(dStr, titleStart, -352);
  ctx.fillStyle = pal.accentGold;
  ctx.fillText(buyStr, titleStart + dW, -352);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(storeStr, titleStart + dW + buyW, -352);
  ctx.shadowBlur = 0;

  // Glowing Domain Capsule
  const domW = 680;
  const domH = 94;
  const domY = -224;
  ctx.shadowColor = 'rgba(167, 139, 250, 0.45)';
  ctx.shadowBlur = 28;
  ctx.fillStyle = 'rgba(22, 10, 48, 0.88)';
  ctx.beginPath();
  ctx.roundRect(-domW / 2, domY - domH / 2, domW, domH, 47);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.strokeStyle = 'rgba(233, 213, 255, 0.55)';
  ctx.lineWidth = 2.2;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 42px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(brand.websiteUrl, 0, domY + 2);

  // Pulsing Red "SUBSCRIBE FOR MORE DEALS" CTA Button
  const ctaPulse = 1 + Math.sin(p * Math.PI * 3.0) * 0.03;
  drawCenteredSubscribeCtaButton(
    ctx,
    0,
    -96,
    brand.subscribeCtaLabel,
    27,
    840,
    74,
    ctaPulse,
    true
  );

  const channels: Array<{
    platform: 'youtube' | 'tiktok' | 'instagram' | 'facebook';
    label: string;
    handle: string;
    borderColor: string;
  }> = [
    { platform: 'youtube', label: 'YouTube', handle: brand.youtubeHandle, borderColor: 'rgba(239, 68, 68, 0.65)' },
    { platform: 'tiktok', label: 'TikTok', handle: brand.socialHandles.tiktok, borderColor: 'rgba(216, 180, 254, 0.36)' },
    { platform: 'instagram', label: 'Instagram', handle: brand.socialHandles.instagram, borderColor: 'rgba(216, 180, 254, 0.36)' },
    { platform: 'facebook', label: 'Facebook', handle: brand.socialHandles.facebook, borderColor: 'rgba(216, 180, 254, 0.36)' },
  ];

  const cardW = 420;
  const cardH = 122;
  const colGap = 32;
  const rowGap = 24;
  const gridTopY = -6;

  channels.forEach((ch, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const cardCx = col === 0 ? -(cardW / 2 + colGap / 2) : cardW / 2 + colGap / 2;
    const cardCy = gridTopY + row * (cardH + rowGap) + cardH / 2;
    const cardLeft = cardCx - cardW / 2;
    const cardTop = cardCy - cardH / 2;

    const cardAlpha = clamp((p - idx * 0.07) * 4.5, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha * cardAlpha;
    ctx.fillStyle = 'rgba(20, 9, 44, 0.86)';
    ctx.beginPath();
    ctx.roundRect(cardLeft, cardTop, cardW, cardH, 24);
    ctx.fill();
    ctx.strokeStyle = ch.borderColor;
    ctx.lineWidth = 2;
    ctx.stroke();

    drawVectorSocialIcon(ctx, ch.platform, cardLeft + 54, cardCy, 54);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#DDD6FE';
    ctx.font = '700 20px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(ch.label.toUpperCase(), cardLeft + 102, cardCy - 19);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 30px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(ch.handle, cardLeft + 102, cardCy + 17);
    ctx.restore();
  });

  // Safe-zone bottom reminder well above 15% UI overlay
  ctx.textAlign = 'center';
  ctx.fillStyle = pal.accentGold;
  ctx.font = '800 28px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(`SUBSCRIBE & SHOP NOW AT ${brand.websiteUrl.toUpperCase()}`, 0, 345);

  ctx.restore();
}

// ============================================================================
// LAYER 1: Vibrant Purple & Violet Studio Cyclorama Backdrop (1080x1920)
// ============================================================================
let cachedBackdropCanvas: HTMLCanvasElement | null = null;

function getCleanStageBackdrop(): HTMLCanvasElement {
  if (cachedBackdropCanvas) return cachedBackdropCanvas;

  const W = STAGE_WIDTH;
  const H = STAGE_HEIGHT;
  const pal = DBUY_SHORTS_ENGINE_CONFIG.purpleStudioPalette;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  // Rich deep purple -> electric royal violet -> dark plum studio gradient
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, pal.bgTop);
  bgGrad.addColorStop(0.32, '#4C1D95');
  bgGrad.addColorStop(0.62, '#6D28D9');
  bgGrad.addColorStop(0.84, '#2E1065');
  bgGrad.addColorStop(1, pal.bgFloor);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Luminous violet radial halo behind product showcase center
  const heroHalo = ctx.createRadialGradient(W / 2, 780, 40, W / 2, 780, 680);
  heroHalo.addColorStop(0, 'rgba(216, 180, 254, 0.44)');
  heroHalo.addColorStop(0.45, 'rgba(139, 92, 246, 0.24)');
  heroHalo.addColorStop(1, 'rgba(15, 5, 36, 0)');
  ctx.fillStyle = heroHalo;
  ctx.fillRect(0, 0, W, H);

  // Subtle floor stage vignette
  const floorShadow = ctx.createLinearGradient(0, H * 0.74, 0, H);
  floorShadow.addColorStop(0, 'rgba(15, 5, 36, 0)');
  floorShadow.addColorStop(1, 'rgba(9, 2, 22, 0.85)');
  ctx.fillStyle = floorShadow;
  ctx.fillRect(0, H * 0.74, W, H * 0.26);

  cachedBackdropCanvas = canvas;
  return canvas;
}

// ============================================================================
// LAYER 2: Glowing 3D Circular Pedestal & Floating 3D-Styled Product Showcase
// ============================================================================
function drawGlowingCircularPodium(
  ctx: CanvasRenderingContext2D,
  cx: number,
  podiumY: number,
  rx: number,
  ry: number,
  timeSec: number,
  isStaticCover: boolean
) {
  const pal = DBUY_SHORTS_ENGINE_CONFIG.purpleStudioPalette;
  const pulse = isStaticCover ? 0 : Math.sin(timeSec * 2.2) * 0.08;

  ctx.save();

  // Concentric neon lavender floor rings radiating on the stage floor
  const rings = [
    { scale: 1.48, alpha: 0.24 + pulse * 0.5, width: 3 },
    { scale: 1.28, alpha: 0.46 + pulse, width: 4 },
    { scale: 1.12, alpha: 0.68 + pulse, width: 5 },
  ];
  for (const r of rings) {
    ctx.strokeStyle = `rgba(216, 180, 254, ${clamp(r.alpha, 0.1, 0.9)})`;
    ctx.lineWidth = r.width;
    ctx.beginPath();
    ctx.ellipse(cx, podiumY + 46, rx * r.scale, ry * r.scale * 1.08, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Soft floor ambient glow under podium
  const underGlow = ctx.createRadialGradient(cx, podiumY + 34, 40, cx, podiumY + 34, rx * 1.38);
  underGlow.addColorStop(0, 'rgba(233, 213, 255, 0.52)');
  underGlow.addColorStop(0.55, 'rgba(139, 92, 246, 0.25)');
  underGlow.addColorStop(1, 'rgba(15, 5, 36, 0)');
  ctx.fillStyle = underGlow;
  ctx.beginPath();
  ctx.ellipse(cx, podiumY + 34, rx * 1.38, ry * 1.5, 0, 0, Math.PI * 2);
  ctx.fill();

  // 3D cylindrical pedestal skirt / rim wall
  const skirtH = 62;
  const skirtGrad = ctx.createLinearGradient(cx - rx, podiumY, cx + rx, podiumY);
  skirtGrad.addColorStop(0, '#3B0764');
  skirtGrad.addColorStop(0.18, '#A78BFA');
  skirtGrad.addColorStop(0.5, '#F3E8FF');
  skirtGrad.addColorStop(0.82, '#8B5CF6');
  skirtGrad.addColorStop(1, '#2E1065');

  ctx.fillStyle = skirtGrad;
  ctx.beginPath();
  ctx.ellipse(cx, podiumY, rx, ry, 0, 0, Math.PI, false);
  ctx.lineTo(cx - rx, podiumY + skirtH);
  ctx.ellipse(cx, podiumY + skirtH, rx, ry, 0, Math.PI, 0, true);
  ctx.closePath();
  ctx.fill();

  // Metallic silver/violet bevel lip highlight along upper skirt edge
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.72)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(cx, podiumY + 4, rx, ry, 0, 0, Math.PI, false);
  ctx.stroke();

  // Luminous glowing white-and-silver top circular deck
  const topGrad = ctx.createRadialGradient(cx, podiumY - 6, 18, cx, podiumY, rx);
  topGrad.addColorStop(0, '#FFFFFF');
  topGrad.addColorStop(0.58, '#F5F3FF');
  topGrad.addColorStop(0.86, '#DDD6FE');
  topGrad.addColorStop(1, pal.podiumRimMid);
  ctx.fillStyle = topGrad;
  ctx.beginPath();
  ctx.ellipse(cx, podiumY, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();

  // Crisp bright rim outline on podium top
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.restore();
}

export interface Framed3dCardOptions {
  cx: number;
  areaTopY: number;
  podiumY: number;
  maxBoxW: number;
  maxBoxH: number;
  bodyTimeSec: number;
  isStaticCover: boolean;
  alpha?: number;
  scaleBoost?: number;
  drawPodiumShadow?: boolean;
}

/**
 * Renders a full, uncropped product photo inside a sleek, rounded rectangular 3D card frame
 * resting above the glowing circular podium, with a clean bevel/glass border, subtle
 * purple-gold rim glow, soft drop shadow onto the podium, and gentle 3D tilt/float motion.
 */
export function draw3dRectangularProductCard(
  ctx: CanvasRenderingContext2D,
  img: RawProductImageSource,
  options: Framed3dCardOptions
) {
  const alpha = clamp(options.alpha ?? 1, 0, 1);
  if (alpha <= 0.005) return;

  const { cx, areaTopY, podiumY, maxBoxW, maxBoxH, bodyTimeSec, isStaticCover } = options;
  const { w: sw, h: sh } = getSourceDimensions(img);

  // Subtle floating levitation + gentle 3D perspective yaw/tilt animation
  const hoverY = isStaticCover ? -3 : Math.sin(bodyTimeSec * 1.55) * 10;
  const yawRad = isStaticCover ? -0.14 : Math.sin(bodyTimeSec * 0.92) * 0.21;
  const rollRad = isStaticCover ? -0.012 : Math.sin(bodyTimeSec * 0.68) * 0.018;
  const breatheScale = (isStaticCover ? 1.0 : 1.0 + Math.sin(bodyTimeSec * 1.15) * 0.016) * (options.scaleBoost ?? 1.0);

  // Fit full, uncropped product image inside sleek glass card bevel
  const framePad = Math.max(8, Math.round(Math.min(maxBoxW, maxBoxH) * 0.016));
  const availImgW = Math.max(80, maxBoxW - framePad * 2);
  const availImgH = Math.max(80, maxBoxH - framePad * 2);
  const containScale = Math.min(availImgW / Math.max(1, sw), availImgH / Math.max(1, sh)) * breatheScale;

  const imgW = Math.round(sw * containScale);
  const imgH = Math.round(sh * containScale);
  const cardW = imgW + framePad * 2;
  const cardH = imgH + framePad * 2;
  const outerR = clamp(Math.round(Math.min(cardW, cardH) * 0.065), 18, 32);
  const innerR = Math.max(10, outerR - Math.round(framePad * 0.75));

  // Position card cleanly above the glowing circular podium with natural resting clearance
  const safeBottomY = podiumY - 24;
  const headroom = Math.max(0, maxBoxH - cardH);
  const baseCenterY =
    headroom > 20
      ? safeBottomY - cardH / 2 - Math.min(46, headroom * 0.34)
      : areaTopY + (safeBottomY - areaTopY) * 0.50;
  const cardCenterY = Math.round(baseCenterY + hoverY);

  // 3D perspective foreshortening, skew, and extruded bevel offset
  const perspScaleX = Math.cos(yawRad * 0.85);
  const perspSkewY = Math.sin(yawRad) * 0.055;
  const extrudeX = -Math.sin(yawRad) * 16;
  const extrudeY = 9;

  // 1. Soft elliptical drop shadow projected onto the glowing circular podium
  if (options.drawPodiumShadow !== false) {
    ctx.save();
    ctx.globalAlpha = alpha;
    const shadowScale = 1 - hoverY * 0.008;
    const shW = clamp(cardW * 0.44 * shadowScale, 130, 330);
    const shH = clamp(34 * shadowScale, 18, 44);
    const shX = cx + extrudeX * 0.45;
    const shY = podiumY - 4;
    const shadowGrad = ctx.createRadialGradient(shX, shY, 10, shX, shY, shW);
    shadowGrad.addColorStop(0, 'rgba(15, 5, 36, 0.60)');
    shadowGrad.addColorStop(0.55, 'rgba(46, 16, 101, 0.28)');
    shadowGrad.addColorStop(1, 'rgba(46, 16, 101, 0)');
    ctx.fillStyle = shadowGrad;
    ctx.beginPath();
    ctx.ellipse(shX, shY, shW, shH, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cardCenterY);
  ctx.rotate(rollRad);
  ctx.transform(perspScaleX, perspSkewY, 0, 1, 0, 0);

  // 2. Subtle purple-gold ambient rim aura behind the 3D card frame
  ctx.save();
  const auraPad = 26;
  const auraGrad = ctx.createLinearGradient(-cardW / 2, -cardH / 2, cardW / 2, cardH / 2);
  auraGrad.addColorStop(0, 'rgba(192, 132, 252, 0.34)');
  auraGrad.addColorStop(0.5, 'rgba(250, 204, 21, 0.20)');
  auraGrad.addColorStop(1, 'rgba(139, 92, 246, 0.34)');
  ctx.shadowColor = 'rgba(168, 85, 247, 0.56)';
  ctx.shadowBlur = 42;
  ctx.fillStyle = auraGrad;
  ctx.beginPath();
  ctx.roundRect(
    -cardW / 2 - auraPad * 0.25,
    -cardH / 2 - auraPad * 0.25,
    cardW + auraPad * 0.5,
    cardH + auraPad * 0.5,
    outerR + 6
  );
  ctx.fill();
  ctx.restore();

  // 3. 3D Extruded Bevel Edge (adds tangible physical card thickness when tilted)
  ctx.save();
  const bevelSlabGrad = ctx.createLinearGradient(
    -cardW / 2 + extrudeX,
    -cardH / 2 + extrudeY,
    cardW / 2 + extrudeX,
    cardH / 2 + extrudeY
  );
  bevelSlabGrad.addColorStop(0, '#4C1D95');
  bevelSlabGrad.addColorStop(0.45, '#7C3AED');
  bevelSlabGrad.addColorStop(0.75, '#D97706');
  bevelSlabGrad.addColorStop(1, '#2E1065');
  ctx.shadowColor = 'rgba(10, 3, 28, 0.72)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 18;
  ctx.fillStyle = bevelSlabGrad;
  ctx.beginPath();
  ctx.roundRect(-cardW / 2 + extrudeX, -cardH / 2 + extrudeY, cardW, cardH, outerR);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.38)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();

  // 4. Main Rounded Glass Card Frame Chassis
  ctx.save();
  const cardBgGrad = ctx.createLinearGradient(-cardW / 2, -cardH / 2, cardW / 2, cardH / 2);
  cardBgGrad.addColorStop(0, '#22104A');
  cardBgGrad.addColorStop(0.5, '#150833');
  cardBgGrad.addColorStop(1, '#271252');
  ctx.fillStyle = cardBgGrad;
  ctx.beginPath();
  ctx.roundRect(-cardW / 2, -cardH / 2, cardW, cardH, outerR);
  ctx.fill();
  ctx.restore();

  // 5. Full, Uncropped Product Photo clipped cleanly inside inner rounded glass well
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(-imgW / 2, -imgH / 2, imgW, imgH, innerR);
  ctx.clip();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, -imgW / 2, -imgH / 2, imgW, imgH);

  // Subtle top glass bevel gloss + animated specular light sweep across card surface
  const topGloss = ctx.createLinearGradient(0, -imgH / 2, 0, -imgH / 2 + imgH * 0.20);
  topGloss.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
  topGloss.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = topGloss;
  ctx.fillRect(-imgW / 2, -imgH / 2, imgW, imgH * 0.20);

  if (!isStaticCover) {
    const sweepPos = ((bodyTimeSec * 0.38) % 2.6) - 0.8;
    const sheenX = sweepPos * cardW;
    ctx.globalCompositeOperation = 'screen';
    const sheenGrad = ctx.createLinearGradient(sheenX - 110, -imgH / 2, sheenX + 110, imgH / 2);
    sheenGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
    sheenGrad.addColorStop(0.5, 'rgba(243, 232, 255, 0.16)');
    sheenGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sheenGrad;
    ctx.fillRect(-imgW / 2, -imgH / 2, imgW, imgH);
  }
  ctx.restore();

  // 6. Clean Bevel / Glass Border & Purple-Gold Rim Glow Stroke
  ctx.save();
  // Inner crisp glass well edge
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(-imgW / 2, -imgH / 2, imgW, imgH, innerR);
  ctx.stroke();

  // Outer purple-gold luminous rim border
  const rimGrad = ctx.createLinearGradient(-cardW / 2, -cardH / 2, cardW / 2, cardH / 2);
  rimGrad.addColorStop(0, 'rgba(243, 232, 255, 0.92)');
  rimGrad.addColorStop(0.28, 'rgba(192, 132, 252, 0.88)');
  rimGrad.addColorStop(0.65, 'rgba(250, 204, 21, 0.86)');
  rimGrad.addColorStop(1, 'rgba(168, 85, 247, 0.90)');
  ctx.shadowColor = 'rgba(250, 204, 21, 0.34)';
  ctx.shadowBlur = 14;
  ctx.strokeStyle = rimGrad;
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.roundRect(-cardW / 2, -cardH / 2, cardW, cardH, outerR);
  ctx.stroke();

  // Inner specular glass bevel highlight line inset by 2.5px
  ctx.shadowBlur = 0;
  const bevelSpecGrad = ctx.createLinearGradient(-cardW / 2, -cardH / 2, cardW / 2, cardH / 2);
  bevelSpecGrad.addColorStop(0, 'rgba(255, 255, 255, 0.55)');
  bevelSpecGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.12)');
  bevelSpecGrad.addColorStop(1, 'rgba(253, 224, 71, 0.38)');
  ctx.strokeStyle = bevelSpecGrad;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.roundRect(-cardW / 2 + 2.5, -cardH / 2 + 2.5, cardW - 5, cardH - 5, Math.max(12, outerR - 2.5));
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

function drawFloating3dProductShowcase(
  ctx: CanvasRenderingContext2D,
  primaryImg: RawProductImageSource,
  nextImg: RawProductImageSource | null | undefined,
  transition: number,
  areaTopY: number,
  podiumY: number,
  bodyTimeSec: number,
  isStaticCover: boolean
) {
  const cx = 540;
  const maxBoxW = 720;
  const maxBoxH = Math.max(440, podiumY - areaTopY - 36);

  const t = clamp(transition, 0, 1);
  if (nextImg && t > 0.005) {
    draw3dRectangularProductCard(ctx, primaryImg, {
      cx,
      areaTopY,
      podiumY,
      maxBoxW,
      maxBoxH,
      bodyTimeSec,
      isStaticCover,
      alpha: 1 - t,
      scaleBoost: 1 - t * 0.035,
      drawPodiumShadow: true,
    });
    draw3dRectangularProductCard(ctx, nextImg, {
      cx,
      areaTopY,
      podiumY,
      maxBoxW,
      maxBoxH,
      bodyTimeSec,
      isStaticCover,
      alpha: t,
      scaleBoost: 0.965 + t * 0.035,
      drawPodiumShadow: false,
    });
  } else {
    draw3dRectangularProductCard(ctx, primaryImg, {
      cx,
      areaTopY,
      podiumY,
      maxBoxW,
      maxBoxH,
      bodyTimeSec,
      isStaticCover,
      alpha: 1.0,
      drawPodiumShadow: true,
    });
  }
}

// ============================================================================
// LAYER 3: Bold Commercial Typography, Podium-Front Glass Offer Bar & Footer
//   Top Safe Zone >= 11% | Bottom Safe Zone >= 15.5% clear for Shorts UI
// ============================================================================
function measureAndLayoutHeaderAndTitle(
  ctx: CanvasRenderingContext2D,
  product: Product,
  opts: StageRenderOptions
): {
  titleLines: string[];
  subLine: string;
  headFontSize: number;
  lineStep: number;
  startHeadlineY: number;
  titleBottomY: number;
} {
  const maxHeadW = 920;
  const rawHeadline = (opts.customHeadline || '').trim()
    ? sanitizeCommercialCopy(opts.customHeadline!.trim())
    : sanitizeCommercialCopy(product.title || 'DBUY FEATURED PRODUCT')
        .replace(/\([^)]*\)/g, ' ')
        .replace(/[-–—|,]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

  // Keep title sharp and scannable (up to 5 words on static/first screen if very long marketplace title)
  const conciseWords = rawHeadline.split(/\s+/).filter(Boolean);
  const displayHeadline =
    opts.customHeadline?.trim() || conciseWords.length <= 5
      ? rawHeadline
      : conciseWords.slice(0, 5).join(' ');

  let headFontSize = 72;
  const setHeadFont = (sz: number) => {
    ctx.font = `900 ${sz}px "Barlow Condensed", "Oswald", Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
  };
  setHeadFont(headFontSize);

  let titleLines: string[];
  if (opts.customHeadline?.includes('\n') || opts.customHeadline?.includes('/')) {
    const [l1, l2] = buildTwoLineHookHeadline(product, opts.customHeadline);
    titleLines = [l1, l2].filter(Boolean);
  } else {
    titleLines = wrapTextIntoLines(ctx, displayHeadline, maxHeadW, 2);
    while (headFontSize > 44) {
      const anyOver = titleLines.some((l) => ctx.measureText(l).width > maxHeadW);
      if (!anyOver) break;
      headFontSize -= 2;
      setHeadFont(headFontSize);
      titleLines = wrapTextIntoLines(ctx, displayHeadline, maxHeadW, 2);
    }
  }

  const lineStep = Math.round(headFontSize * 1.12);
  const startHeadlineY = titleLines.length === 1 ? 264 : 244;

  // Crisp gold subheadline summarizing key benefit/feature (matching reference gold subheadline)
  const cleanFeatures = (product.features || [])
    .map((f) => sanitizeCommercialCopy(String(f || '')))
    .filter(Boolean);
  const fallbackSub =
    cleanFeatures.length >= 2
      ? `${cleanFeatures[0].split(/\s+/).slice(0, 3).join(' ')} // ${cleanFeatures[1].split(/\s+/).slice(0, 3).join(' ')}`
      : cleanFeatures[0] || DBUY_SHORTS_ENGINE_CONFIG.brand.tagline;

  const subLine = sanitizeCommercialCopy(
    opts.customSubheadline || opts.calloutBadge || fallbackSub
  )
    .toUpperCase()
    .slice(0, 48);

  const subGap = subLine ? 44 : 10;
  const titleBottomY = startHeadlineY + titleLines.length * lineStep + subGap;

  return { titleLines, subLine, headFontSize, lineStep, startHeadlineY, titleBottomY };
}

function drawCleanTypographyAndPricing(
  ctx: CanvasRenderingContext2D,
  product: Product,
  opts: StageRenderOptions,
  isCtaScene: boolean,
  headerLayout: {
    titleLines: string[];
    subLine: string;
    headFontSize: number;
    lineStep: number;
    startHeadlineY: number;
    titleBottomY: number;
  },
  podiumY: number
) {
  const W = STAGE_WIDTH;
  const pal = DBUY_SHORTS_ENGINE_CONFIG.purpleStudioPalette;
  const brand = DBUY_SHORTS_ENGINE_CONFIG.brand;
  const isStaticCover = Boolean(opts.isStaticCover);
  const t = opts.globalTimeSec ?? 0;
  const totalDur = opts.totalDurationSec ?? 0;

  // 3a. Top Compact Brand Lockup cleanly inside top safe band (Y = 204)
  ctx.save();
  const headerY = 204;
  const bagSize = 30;
  const bagGap = 8;
  ctx.font = '900 30px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  const dW = ctx.measureText('D').width;
  const buyW = ctx.measureText('BUY ').width;
  const storeW = ctx.measureText('STORE').width;

  const pillLabel = (opts.categoryPill || 'SHOP NOW').trim().toUpperCase();
  ctx.font = '800 16px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  const pillW = Math.min(250, Math.max(128, ctx.measureText(pillLabel).width + 34));
  const pillH = 34;
  const headerGap = 16;

  const lockupW = bagSize + bagGap + dW + buyW + storeW;
  const totalHeaderW = lockupW + headerGap + pillW;
  const startX = W / 2 - totalHeaderW / 2;

  drawWhiteCheckShoppingBag(ctx, startX + bagSize / 2, headerY - 1, bagSize);

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = '900 30px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('D', startX + bagSize + bagGap, headerY);
  ctx.fillStyle = pal.accentGold;
  ctx.fillText('BUY ', startX + bagSize + bagGap + dW, headerY);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('STORE', startX + bagSize + bagGap + dW + buyW, headerY);

  const pillX = startX + lockupW + headerGap;
  ctx.fillStyle = 'rgba(22, 10, 48, 0.65)';
  ctx.beginPath();
  ctx.roundRect(pillX, headerY - pillH / 2, pillW, pillH, pillH / 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = pal.accentGold;
  ctx.font = '800 16px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(pillLabel, pillX + pillW / 2, headerY + 1, pillW - 18);
  ctx.restore();

  // 3b. Bold Crisp White Uppercase Headline + Luminous Gold Subheadline
  ctx.save();
  const maxHeadW = 920;
  ctx.font = `900 ${headerLayout.headFontSize}px "Barlow Condensed", "Oswald", Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.shadowColor = 'rgba(15, 5, 36, 0.75)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = pal.headlineWhite;

  headerLayout.titleLines.forEach((line, idx) => {
    ctx.fillText(line, W / 2, headerLayout.startHeadlineY + idx * headerLayout.lineStep, maxHeadW);
  });

  if (headerLayout.subLine) {
    const subY = headerLayout.startHeadlineY + headerLayout.titleLines.length * headerLayout.lineStep + 8;
    ctx.font = '800 28px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.shadowColor = 'rgba(15, 5, 36, 0.85)';
    ctx.shadowBlur = 12;
    ctx.fillStyle = pal.accentGold;
    ctx.fillText(headerLayout.subLine, W / 2, subY, 920);
  }
  ctx.restore();

  // 3c. Glassmorphic Podium-Front Offer & Discount Bar (Positioned cleanly across front rim of podium)
  const priceNum = Number(product.price || 0);
  const origNum = Number(product.origPrice || 0);
  const hasDiscount = origNum > priceNum && priceNum > 0;
  const discountText = hasDiscount
    ? opts.customBadge?.trim() || `-${Math.round(((origNum - priceNum) / origNum) * 100)}% OFF`
    : '';
  const origPriceText = hasDiscount ? `$${origNum.toFixed(2)}` : '';
  const salePriceText =
    priceNum > 0 ? `$${priceNum.toFixed(Number.isInteger(priceNum) && priceNum >= 100 ? 0 : 2)}` : '$0.00';

  const priceY = Math.round(podiumY + 34);
  ctx.save();

  let badgeFont = 22;
  let origFont = 28;
  let saleFont = 52;
  const innerPadX = 34;
  const itemGap = 20;

  const measurePriceCapsule = () => {
    ctx.font = `900 ${badgeFont}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
    const discW = hasDiscount ? Math.max(132, ctx.measureText(discountText).width + 32) : 0;
    ctx.font = `600 ${origFont}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
    const origW = hasDiscount ? ctx.measureText(origPriceText).width : 0;
    ctx.font = `900 ${saleFont}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
    const saleW = ctx.measureText(salePriceText).width;

    const tagLabel = !hasDiscount ? 'SPECIAL OFFER' : '';
    ctx.font = `800 19px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
    const nowW = !hasDiscount ? ctx.measureText(tagLabel).width : 0;

    const totalContentW = hasDiscount
      ? discW + itemGap + origW + itemGap + saleW
      : nowW + itemGap + saleW;
    return { discW, origW, saleW, nowW, totalContentW };
  };

  let metrics = measurePriceCapsule();
  while (saleFont > 32 && metrics.totalContentW + innerPadX * 2 > 840) {
    saleFont -= 2;
    origFont = Math.max(20, origFont - 1);
    badgeFont = Math.max(16, badgeFont - 1);
    metrics = measurePriceCapsule();
  }

  const capsuleW = Math.max(360, Math.min(860, metrics.totalContentW + innerPadX * 2));
  const capsuleH = 88;

  ctx.shadowColor = 'rgba(15, 5, 36, 0.7)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = pal.glassCardBg;
  ctx.beginPath();
  ctx.roundRect(W / 2 - capsuleW / 2, priceY - capsuleH / 2, capsuleW, capsuleH, 24);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  ctx.strokeStyle = pal.glassCardBorder;
  ctx.lineWidth = 2;
  ctx.stroke();

  let cursorX = W / 2 - metrics.totalContentW / 2;

  if (hasDiscount) {
    const tagH = 44;
    const redGrad = ctx.createLinearGradient(cursorX, priceY - tagH / 2, cursorX, priceY + tagH / 2);
    redGrad.addColorStop(0, pal.badgeRedTop);
    redGrad.addColorStop(1, pal.badgeRedBottom);
    ctx.fillStyle = redGrad;
    ctx.beginPath();
    ctx.roundRect(cursorX, priceY - tagH / 2, metrics.discW, tagH, 12);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 ${badgeFont}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(discountText, cursorX + metrics.discW / 2, priceY + 1);
    cursorX += metrics.discW + itemGap;

    ctx.fillStyle = '#CBD5E1';
    ctx.font = `600 ${origFont}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText(origPriceText, cursorX, priceY + 1);

    ctx.strokeStyle = '#EF4444';
    ctx.lineWidth = 2.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cursorX - 4, priceY + 2);
    ctx.lineTo(cursorX + metrics.origW + 4, priceY + 2);
    ctx.stroke();
    cursorX += metrics.origW + itemGap;
  } else {
    ctx.fillStyle = pal.accentGold;
    ctx.font = '800 19px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('SPECIAL OFFER', cursorX, priceY + 1);
    cursorX += metrics.nowW + itemGap;
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 ${saleFont}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(salePriceText, cursorX, priceY + 1);
  ctx.restore();

  // 3d. Compact Feature / Spec Capsule directly below the podium bar (e.g. "Power Supply: USB Charging")
  const fallbackFeature = sanitizeCommercialCopy(
    Array.isArray(product.features) && product.features[0] ? product.features[0] : ''
  );
  const specLabel = sanitizeCommercialCopy(opts.subtitleText || fallbackFeature || '');
  if (specLabel) {
    ctx.save();
    const capY = Math.round(priceY + 86);
    ctx.font = '700 24px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    const maxCapW = 820;
    const capW = Math.min(880, Math.max(320, ctx.measureText(specLabel).width + 58));
    const capH = 52;
    ctx.fillStyle = 'rgba(28, 12, 58, 0.85)';
    ctx.beginPath();
    ctx.roundRect(W / 2 - capW / 2, capY - capH / 2, capW, capH, 26);
    ctx.fill();
    ctx.strokeStyle = 'rgba(196, 181, 253, 0.42)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#F3E8FF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(specLabel, W / 2, capY + 1, maxCapW);
    ctx.restore();
  }

  // 3e. Bottom Safe Zone (>= 15.6% clear from bottom = ends <= Y = 1600px)
  ctx.save();
  const footerY = 1495;
  const prefix = 'Shop Online at ';
  const domain = brand.websiteUrl;

  ctx.font = '500 30px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  const prefixW = ctx.measureText(prefix).width;
  ctx.font = '800 30px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  const domainW = ctx.measureText(domain).width;

  const totalFooterW = prefixW + domainW;
  const footerStartX = W / 2 - totalFooterW / 2;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#DDD6FE';
  ctx.font = '500 30px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(prefix, footerStartX, footerY);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 30px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(domain, footerStartX + prefixW, footerY);
  ctx.restore();

  const subY = 1564;
  const inFinalSection =
    !isStaticCover &&
    ((totalDur > 0 && t >= Math.max(0, totalDur - 4.5)) || (totalDur === 0 && isCtaScene));
  const finalPhase = totalDur > 0 ? Math.max(0, t - Math.max(0, totalDur - 4.5)) : t;
  const pulseScale = inFinalSection ? 1 + Math.abs(Math.sin(finalPhase * Math.PI * 2.2)) * 0.04 : 1;

  drawCenteredSubscribeCtaButton(
    ctx,
    W / 2,
    subY,
    `Subscribe ${brand.youtubeHandle}`,
    24,
    620,
    48,
    pulseScale,
    inFinalSection
  );
}

/**
 * Master 1080x1920 Purple Spotlight 3D Stage Renderer for both static High-CTR Covers and 9:16 Videos.
 * Renders: Vibrant Purple Studio -> Volumetric Spotlights -> Glowing Circular Podium -> 3D Framed Product Card -> Final 3.0s Outro.
 */
export function render1080x19203dStageScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  product: Product,
  productImage: RawProductImageSource | null,
  progressOrOptions: number | StageRenderOptions = 0,
  isCtaScene: boolean = false
) {
  const opts: StageRenderOptions =
    typeof progressOrOptions === 'number'
      ? { progress: progressOrOptions }
      : progressOrOptions || {};

  const W = STAGE_WIDTH;
  const H = STAGE_HEIGHT;

  ctx.save();
  if (width !== W || height !== H) {
    ctx.scale(width / W, height / H);
  }

  const progress = clamp(opts.progress ?? 0, 0, 1);
  const isStaticCover = Boolean(opts.isStaticCover);
  const t = opts.globalTimeSec ?? progress * 4.0;
  const totalDur = opts.totalDurationSec ?? 0;

  const introDuration = DBUY_INTRO_DURATION_SEC;
  const outroDuration = DBUY_OUTRO_DURATION_SEC;
  const outroStart =
    totalDur > 0 ? Math.max(introDuration + 1.0, totalDur - outroDuration) : Number.POSITIVE_INFINITY;

  if (!isStaticCover && totalDur > 0 && introDuration > 0 && t < introDuration) {
    renderWebsiteIntro(ctx, t / introDuration, W, H);
    ctx.restore();
    return;
  }

  if (!isStaticCover && totalDur > 0 && t >= outroStart) {
    renderWebsiteOutro(ctx, (t - outroStart) / outroDuration, W, H);
    ctx.restore();
    return;
  }

  // Layer 1: Vibrant Purple & Violet Studio Cyclorama + Volumetric Overhead Spotlights
  const backdrop = getCleanStageBackdrop();
  ctx.drawImage(backdrop, 0, 0, W, H);
  drawPurpleSpotlightAtmosphere(ctx, W, H, t, isStaticCover);

  // Compute safe-zone header & bold uppercase headline + gold benefit subheadline
  const headerLayout = measureAndLayoutHeaderAndTitle(ctx, product, opts);
  const productAreaTopY = Math.max(418, headerLayout.titleBottomY + 12);
  const podiumY = 1208;

  // Layer 2: Glowing 3D Circular Pedestal + Floating 3D-Styled Isolated Product
  drawGlowingCircularPodium(ctx, 540, podiumY, 390, 88, t, isStaticCover);

  const activePhoto = productImage || opts.rawProductImage;
  if (activePhoto) {
    const bodyT = isStaticCover ? 0 : Math.max(0, t - introDuration);
    drawFloating3dProductShowcase(
      ctx,
      activePhoto,
      opts.nextCutout,
      opts.cutoutTransition ?? 0,
      productAreaTopY,
      podiumY,
      bodyT,
      isStaticCover
    );
  }

  // Layer 3: High-CTR Headline, Gold Subheadline, Podium-Front Glass Price Bar & CTA Footer
  drawCleanTypographyAndPricing(ctx, product, opts, isCtaScene, headerLayout, podiumY);

  ctx.restore();
}

/**
 * Legacy helper entrypoint routed directly to the 1080x1920 Purple Spotlight 3D Stage renderer.
 */
export function drawPromoVideoFrame(
  ctx: CanvasRenderingContext2D,
  rawProductImg: RawProductImageSource,
  currentTime: number,
  totalDuration: number,
  product?: Product
) {
  const placeholderProduct: Product = product || {
    id: 'promo',
    title: 'DBUY Featured Product',
    description: '',
    price: 0,
    category: 'Tech',
    image: '',
    rating: 4.9,
    reviewsCount: 120,
    stock: 1,
  };
  render1080x19203dStageScene(ctx, STAGE_WIDTH, STAGE_HEIGHT, placeholderProduct, rawProductImg, {
    globalTimeSec: currentTime,
    totalDurationSec: totalDuration,
    isStaticCover: false,
  });
}
