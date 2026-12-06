import { Product } from '../types';
import {
  drawIntroTypographyOverlay,
  type Product3dStudioSession,
  type ShowcaseFocusMode,
} from './product3dWebglStudio';

export const DBUY_INTRO_DURATION_SEC = 2.0;
export const DBUY_OUTRO_DURATION_SEC = 2.8;

export const STAGE_WIDTH = 1080;
export const STAGE_HEIGHT = 1920;

export type RawProductImageSource = HTMLImageElement | HTMLCanvasElement | ImageBitmap;

export interface StageRenderOptions {
  progress?: number;
  globalTimeSec?: number;
  totalDurationSec?: number;
  isStaticCover?: boolean;
  customHeadline?: string;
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
  return 'Tech for a Better You';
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
 * Non-destructive product image passthrough.
 * NEVER alters pixel alpha or erases light colors on the product photo.
 */
export async function extractProductCutout(
  img: HTMLImageElement | ImageBitmap,
  options?: ProductCutoutOptions
): Promise<HTMLCanvasElement> {
  const { w: origW, h: origH } = getSourceDimensions(img);

  let srcX = 0;
  let srcY = 0;
  let srcW = origW;
  let srcH = origH;

  if (options?.subjectBox && options.subjectBox.length === 4) {
    const [ymin, xmin, ymax, xmax] = options.subjectBox;
    const boxW = xmax - xmin;
    const boxH = ymax - ymin;
    if (boxW >= 200 && boxH >= 200 && boxW <= 980 && boxH <= 980) {
      const pad = 32;
      const ny0 = clamp(ymin - pad, 0, 1000) / 1000;
      const nx0 = clamp(xmin - pad, 0, 1000) / 1000;
      const ny1 = clamp(ymax + pad, 0, 1000) / 1000;
      const nx1 = clamp(xmax + pad, 0, 1000) / 1000;
      srcX = Math.floor(nx0 * origW);
      srcY = Math.floor(ny0 * origH);
      srcW = Math.max(64, Math.ceil((nx1 - nx0) * origW));
      srcH = Math.max(64, Math.ceil((ny1 - ny0) * origH));
    }
  }

  const maxDim = 1080;
  const scale = Math.min(1, maxDim / Math.max(1, Math.max(srcW, srcH)));
  const sw = Math.max(64, Math.round(srcW * scale));
  const sh = Math.max(64, Math.round(srcH * scale));

  const outCanvas = document.createElement('canvas');
  outCanvas.width = sw;
  outCanvas.height = sh;
  const oCtx = outCanvas.getContext('2d');
  if (oCtx) {
    oCtx.imageSmoothingEnabled = true;
    oCtx.imageSmoothingQuality = 'high';
    oCtx.globalAlpha = 1.0;
    oCtx.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, sw, sh);
  }
  return outCanvas;
}

/**
 * Cleanly wraps text into up to maxLines (default 3) balanced uppercase lines using exact canvas text measurement.
 */
function wrapTextIntoLines(
  ctx: CanvasRenderingContext2D,
  rawText: string,
  maxWidth: number,
  maxLines = 3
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

  // If the whole text fits on a single line cleanly, keep it single-line
  const full = words.join(' ');
  if (ctx.measureText(full).width <= maxWidth) {
    return [full];
  }

  // Try balanced 2-line split first when all words fit cleanly within 2 lines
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

  // Greedy multi-line wrap up to maxLines without dropping words unless overflowing maxLines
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

  const cleaned = (product.title || 'PREMIUM TECH ESSENTIALS')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[-–—|,]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();

  const words = cleaned.split(/\s+/).filter(Boolean).slice(0, 8);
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

  ctx.strokeStyle = '#0b172a';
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
 * 2-second minimalist brand intro screen ("www.dbuystore.com").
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

  // Sleek subtle deep-charcoal / midnight-navy gradient (no neon rings)
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0F172A');
  bg.addColorStop(0.5, '#0B1120');
  bg.addColorStop(1, '#060911');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Soft understated ambient radial light behind center lockup
  const glowAlpha = 0.14 + Math.sin(p * Math.PI) * 0.06;
  const ambient = ctx.createRadialGradient(W / 2, H * 0.48, 30, W / 2, H * 0.48, 620);
  ambient.addColorStop(0, `rgba(148, 163, 184, ${glowAlpha})`);
  ambient.addColorStop(0.55, 'rgba(30, 41, 59, 0.08)');
  ambient.addColorStop(1, 'rgba(6, 9, 17, 0)');
  ctx.fillStyle = ambient;
  ctx.fillRect(0, 0, W, H);

  // Minimalist editorial hairline framing arc (clean 2D geometric accent)
  const frameAlpha = Math.sin(Math.min(1, p * 1.4) * (Math.PI / 2)) * 0.16;
  ctx.strokeStyle = `rgba(255, 255, 255, ${frameAlpha})`;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(96, 260, W - 192, H - 520, 48);
  ctx.stroke();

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

  ctx.shadowColor = glowBoost ? 'rgba(239, 68, 68, 0.55)' : 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = glowBoost ? 24 : 18;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(-btnW / 2, -btnHeight / 2, btnW, btnHeight, btnHeight / 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Clip content inside inner safe padding so text can never breach button borders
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
 * Branded Social CTA Outro Screen (Final 2.8 seconds).
 * Strictly honors >=12% top safe zone and >=15% bottom safe zone.
 */
export function renderWebsiteOutro(
  ctx: CanvasRenderingContext2D,
  outroProgress: number,
  width: number,
  height: number
) {
  const p = clamp(outroProgress, 0, 1);
  ctx.save();
  ctx.scale(width / STAGE_WIDTH, height / STAGE_HEIGHT);
  const W = STAGE_WIDTH;
  const H = STAGE_HEIGHT;

  const alpha = Math.min(1, p * 3.8);
  ctx.globalAlpha = alpha;

  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, '#101827');
  bgGrad.addColorStop(0.55, '#0B1120');
  bgGrad.addColorStop(1, '#060911');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Soft ambient studio light behind outro lockup
  const ambient = ctx.createRadialGradient(W / 2, H * 0.42, 40, W / 2, H * 0.45, 700);
  ambient.addColorStop(0, 'rgba(148, 163, 184, 0.12)');
  ambient.addColorStop(1, 'rgba(6, 9, 17, 0)');
  ctx.fillStyle = ambient;
  ctx.fillRect(0, 0, W, H);

  const easeOut = 1 - Math.pow(1 - Math.min(1, p * 2.2), 3);
  const zoom = 0.95 + easeOut * 0.05;
  ctx.translate(W / 2, H / 2);
  ctx.scale(zoom, zoom);

  drawWhiteCheckShoppingBag(ctx, 0, -470, 104);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 88px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  const dStr = 'D';
  const buyStr = 'BUY ';
  const storeStr = 'Store';
  const dW = ctx.measureText(dStr).width;
  const buyW = ctx.measureText(buyStr).width;
  const storeW = ctx.measureText(storeStr).width;
  const titleStart = -(dW + buyW + storeW) / 2;

  ctx.textAlign = 'left';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 18;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(dStr, titleStart, -352);
  ctx.fillStyle = '#F59E0B';
  ctx.fillText(buyStr, titleStart + dW, -352);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(storeStr, titleStart + dW + buyW, -352);
  ctx.shadowBlur = 0;

  // Domain Pill
  const domW = 640;
  const domH = 92;
  const domY = -228;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 24;
  ctx.fillStyle = 'rgba(17, 24, 39, 0.92)';
  ctx.beginPath();
  ctx.roundRect(-domW / 2, domY - domH / 2, domW, domH, 46);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 42px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText('www.dbuystore.com', 0, domY + 2);

  // Red "SUBSCRIBE FOR MORE DEALS" CTA Button with guaranteed internal padding & non-overflowing text
  const ctaPulse = 1 + Math.sin(p * Math.PI * 2.5) * 0.025;
  drawCenteredSubscribeCtaButton(
    ctx,
    0,
    -100,
    'SUBSCRIBE FOR MORE DEALS',
    27,
    840,
    72,
    ctaPulse,
    true
  );

  const channels: Array<{
    platform: 'youtube' | 'tiktok' | 'instagram' | 'facebook';
    label: string;
    handle: string;
    borderColor: string;
  }> = [
    { platform: 'youtube', label: 'YouTube', handle: '@DbuyStore', borderColor: 'rgba(239, 68, 68, 0.52)' },
    { platform: 'tiktok', label: 'TikTok', handle: '@dbuy.store', borderColor: 'rgba(255, 255, 255, 0.22)' },
    { platform: 'instagram', label: 'Instagram', handle: '@dbuy.store', borderColor: 'rgba(255, 255, 255, 0.22)' },
    { platform: 'facebook', label: 'Facebook', handle: 'DbuyStore', borderColor: 'rgba(255, 255, 255, 0.22)' },
  ];

  const cardW = 420;
  const cardH = 122;
  const colGap = 32;
  const rowGap = 24;
  const gridTopY = -10;

  channels.forEach((ch, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const cardCx = col === 0 ? -(cardW / 2 + colGap / 2) : cardW / 2 + colGap / 2;
    const cardCy = gridTopY + row * (cardH + rowGap) + cardH / 2;
    const cardLeft = cardCx - cardW / 2;
    const cardTop = cardCy - cardH / 2;

    const cardAlpha = clamp((p - idx * 0.08) * 4.5, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha * cardAlpha;
    ctx.fillStyle = 'rgba(17, 24, 39, 0.88)';
    ctx.beginPath();
    ctx.roundRect(cardLeft, cardTop, cardW, cardH, 24);
    ctx.fill();
    ctx.strokeStyle = ch.borderColor;
    ctx.lineWidth = 2;
    ctx.stroke();

    drawVectorSocialIcon(ctx, ch.platform, cardLeft + 54, cardCy, 54);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#94A3B8';
    ctx.font = '700 20px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(ch.label.toUpperCase(), cardLeft + 102, cardCy - 19);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 30px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(ch.handle, cardLeft + 102, cardCy + 17);
    ctx.restore();
  });

  // Footer positioned at H/2 + 345 = 1305px (>32% bottom padding, safely clear of bottom 15% UI)
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(226, 232, 240, 0.9)';
  ctx.font = '600 28px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText('Shop Official Collection at www.dbuystore.com', 0, 345);

  ctx.restore();
}

// ============================================================================
// LAYER 1: Sleek Minimalist Charcoal/Navy Studio Backdrop (1080x1920, Zero Fake 3D)
// ============================================================================
let cachedBackdropCanvas: HTMLCanvasElement | null = null;

function getCleanStageBackdrop(): HTMLCanvasElement {
  if (cachedBackdropCanvas) return cachedBackdropCanvas;

  const W = STAGE_WIDTH;
  const H = STAGE_HEIGHT;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  // 1a. Sleek deep-charcoal to midnight-navy linear gradient (no spotlights, no neon rings, no grid)
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, '#111827');
  bgGrad.addColorStop(0.46, '#0B1221');
  bgGrad.addColorStop(1, '#060911');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // 1b. Soft understated ambient lighting behind the central product frame
  const softLight = ctx.createRadialGradient(W / 2, 840, 60, W / 2, 840, 680);
  softLight.addColorStop(0, 'rgba(148, 163, 184, 0.11)');
  softLight.addColorStop(0.55, 'rgba(30, 41, 59, 0.06)');
  softLight.addColorStop(1, 'rgba(6, 9, 17, 0)');
  ctx.fillStyle = softLight;
  ctx.fillRect(0, 140, W, 1400);

  cachedBackdropCanvas = canvas;
  return canvas;
}

// ============================================================================
// LAYER 2: Minimalist Rounded Studio Card + Smooth Ken Burns Motion
// ============================================================================
function drawStudioProductCard(
  ctx: CanvasRenderingContext2D,
  primaryImg: RawProductImageSource,
  nextImg: RawProductImageSource | null | undefined,
  transition: number,
  cardCenterY: number,
  bodyTimeSec: number,
  isStaticCover: boolean
) {
  const cardCenterX = 540;
  const { w: pW, h: pH } = getSourceDimensions(primaryImg);
  const rawAspect = pW / Math.max(1, pH);
  // Match card aspect smoothly to the photo (clamped cleanly) so square/portrait/landscape photos fit without harsh edges
  const clampedAspect = clamp(rawAspect, 0.78, 1.32);
  const maxBoxW = 640;
  const maxBoxH = 560;
  let cardW = maxBoxW;
  let cardH = Math.round(cardW / clampedAspect);
  if (cardH > maxBoxH) {
    cardH = maxBoxH;
    cardW = Math.round(cardH * clampedAspect);
  }
  cardW = Math.max(440, cardW);
  cardH = Math.max(440, cardH);

  const radius = 36;
  const floatOffsetY = isStaticCover ? 0 : Math.sin(bodyTimeSec * 1.4) * 4;
  const activeCenterY = cardCenterY + floatOffsetY;

  ctx.save();
  ctx.translate(cardCenterX, activeCenterY);

  const left = -cardW / 2;
  const top = -cardH / 2;

  // Soft natural layered drop shadow (no fake neon floor glow)
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.56)';
  ctx.shadowBlur = 54;
  ctx.shadowOffsetY = 24;
  ctx.fillStyle = '#0F172A';
  ctx.beginPath();
  ctx.roundRect(left, top, cardW, cardH, radius);
  ctx.fill();
  ctx.restore();

  // Clip card contents cleanly to rounded corners
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(left, top, cardW, cardH, radius);
  ctx.closePath();
  ctx.clip();

  // Neutral dark-slate backing behind photo
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(left, top, cardW, cardH);

  // Smooth slow Ken Burns zoom + pan animation inside rounded card
  const kbEase = isStaticCover ? 0 : 0.5 - 0.5 * Math.cos(bodyTimeSec * 0.75);
  const kbZoom = isStaticCover ? 1.0 : 1.03 + kbEase * 0.085;
  const kbPanX = isStaticCover ? 0 : Math.sin(bodyTimeSec * 0.5) * (cardW * 0.018);
  const kbPanY = isStaticCover ? 0 : Math.cos(bodyTimeSec * 0.42) * (cardH * 0.016);

  const drawKenBurnsPhoto = (img: RawProductImageSource, alpha: number) => {
    if (alpha <= 0.005) return;
    const { w: sw, h: sh } = getSourceDimensions(img);
    const imgAspect = sw / Math.max(1, sh);
    const cardAspect = cardW / Math.max(1, cardH);

    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // If image closely matches card aspect, cover-fill cleanly so corners clip without any square inner edge.
    // If ultra-wide/tall beyond bounds, render soft blurred fill underneath + full contained photo so zero subject clips.
    const ratioDiff = Math.max(imgAspect / cardAspect, cardAspect / imgAspect);
    if (ratioDiff <= 1.24) {
      const coverScale = Math.max(cardW / Math.max(1, sw), cardH / Math.max(1, sh)) * kbZoom;
      const dw = sw * coverScale;
      const dh = sh * coverScale;
      ctx.drawImage(img, -dw / 2 + kbPanX, -dh / 2 + kbPanY, dw, dh);
    } else {
      const bgScale = Math.max(cardW / Math.max(1, sw), cardH / Math.max(1, sh)) * 1.15;
      const bw = sw * bgScale;
      const bh = sh * bgScale;
      ctx.save();
      ctx.globalAlpha = clamp(alpha * 0.36, 0, 1);
      try {
        ctx.filter = 'blur(18px)';
      } catch {
        // Ignore if canvas filter unavailable
      }
      ctx.drawImage(img, -bw / 2, -bh / 2, bw, bh);
      ctx.restore();

      const containScale = Math.min(cardW / Math.max(1, sw), cardH / Math.max(1, sh)) * (isStaticCover ? 0.96 : 0.96 * kbZoom);
      const dw = sw * containScale;
      const dh = sh * containScale;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(-dw / 2 + kbPanX * 0.5, -dh / 2 + kbPanY * 0.5, dw, dh, 20);
      ctx.clip();
      ctx.drawImage(img, -dw / 2 + kbPanX * 0.5, -dh / 2 + kbPanY * 0.5, dw, dh);
      ctx.restore();
    }

    // Subtle soft inner vignette so bright photo edges blend seamlessly into the dark frame
    const edgeVignette = ctx.createRadialGradient(0, 0, Math.min(cardW, cardH) * 0.36, 0, 0, Math.max(cardW, cardH) * 0.72);
    edgeVignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
    edgeVignette.addColorStop(1, 'rgba(6, 9, 17, 0.14)');
    ctx.fillStyle = edgeVignette;
    ctx.fillRect(left, top, cardW, cardH);

    ctx.restore();
  };

  const t = clamp(transition, 0, 1);
  if (nextImg && t > 0.005) {
    drawKenBurnsPhoto(primaryImg, 1 - t);
    drawKenBurnsPhoto(nextImg, t);
  } else {
    drawKenBurnsPhoto(primaryImg, 1.0);
  }
  ctx.restore();

  // Clean subtle minimalist hairline frame (no neon cyan border)
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(left, top, cardW, cardH, radius);
  ctx.stroke();
  ctx.restore();

  ctx.restore();

  return { cardTopY: activeCenterY - cardH / 2, cardBottomY: activeCenterY + cardH / 2 };
}

// ============================================================================
// LAYER 3: Safe-Zone Compliant Typography, Sleek Price Badge & Footer
//   Top Safe Zone >= 12% (all top UI starts >= Y = 236px on 1920px height)
//   Bottom Safe Zone >= 15% (all bottom UI ends <= Y = 1620px on 1920px height)
// ============================================================================
function measureAndLayoutHeaderAndTitle(
  ctx: CanvasRenderingContext2D,
  product: Product,
  opts: StageRenderOptions
): { titleLines: string[]; headFontSize: number; lineStep: number; startHeadlineY: number; titleBottomY: number } {
  const maxHeadW = 900;
  const rawHeadline = (opts.customHeadline || '').trim()
    ? opts.customHeadline!.trim()
    : (product.title || 'DBUY FEATURED PRODUCT')
        .replace(/\([^)]*\)/g, ' ')
        .replace(/[-–—|,]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

  let headFontSize = 58;
  const setHeadFont = (sz: number) => {
    ctx.font = `800 ${sz}px "Barlow Condensed", "Oswald", Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
  };
  setHeadFont(headFontSize);

  let titleLines: string[];
  if (opts.customHeadline?.includes('\n') || opts.customHeadline?.includes('/')) {
    const [l1, l2] = buildTwoLineHookHeadline(product, opts.customHeadline);
    titleLines = [l1, l2].filter(Boolean);
  } else {
    titleLines = wrapTextIntoLines(ctx, rawHeadline, maxHeadW, 3);
    // Step down font size smoothly if wrapped lines still exceed width or need 3 lines cleanly
    while (headFontSize > 40) {
      const anyOver = titleLines.some((l) => ctx.measureText(l).width > maxHeadW);
      const needsMoreRoom = titleLines.length === 3 && headFontSize > 48;
      if (!anyOver && !needsMoreRoom) break;
      headFontSize -= 2;
      setHeadFont(headFontSize);
      titleLines = wrapTextIntoLines(ctx, rawHeadline, maxHeadW, 3);
    }
  }

  const lineStep = Math.round(headFontSize * 1.18);
  // Start title cleanly below the compact top header bar (which sits at Y=258, strictly >=12% = 230.4px from top)
  const startHeadlineY = titleLines.length === 1 ? 330 : titleLines.length === 2 ? 316 : 308;
  const titleBottomY = startHeadlineY + titleLines.length * lineStep;

  return { titleLines, headFontSize, lineStep, startHeadlineY, titleBottomY };
}

function drawCleanTypographyAndPricing(
  ctx: CanvasRenderingContext2D,
  product: Product,
  opts: StageRenderOptions,
  isCtaScene: boolean,
  headerLayout: { titleLines: string[]; headFontSize: number; lineStep: number; startHeadlineY: number; titleBottomY: number },
  cardBottomY: number
) {
  const W = STAGE_WIDTH;
  const isStaticCover = Boolean(opts.isStaticCover);
  const t = opts.globalTimeSec ?? 0;
  const totalDur = opts.totalDurationSec ?? 0;

  // 3a. Top Safe Zone (>= 12% = 230.4px): Compact centered DBuy Store + SHOP NOW header bar at Y = 260 (top edge = 238px!)
  ctx.save();
  const headerY = 260;
  const bagSize = 36;
  const bagGap = 10;
  ctx.font = '900 36px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  const dW = ctx.measureText('D').width;
  const buyW = ctx.measureText('Buy').width;

  const pillLabel = (opts.categoryPill || 'SHOP NOW').trim().toUpperCase();
  ctx.font = '800 18px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  const pillW = Math.min(280, Math.max(144, ctx.measureText(pillLabel).width + 40));
  const pillH = 38;
  const headerGap = 20;

  const lockupW = bagSize + bagGap + dW + buyW;
  const totalHeaderW = lockupW + headerGap + pillW;
  const startX = W / 2 - totalHeaderW / 2;

  drawWhiteCheckShoppingBag(ctx, startX + bagSize / 2, headerY - 1, bagSize);

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = '900 36px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('D', startX + bagSize + bagGap, headerY);
  ctx.fillStyle = '#F59E0B';
  ctx.fillText('Buy', startX + bagSize + bagGap + dW, headerY);

  const pillX = startX + lockupW + headerGap;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.beginPath();
  ctx.roundRect(pillX, headerY - pillH / 2, pillW, pillH, pillH / 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#FBBF24';
  ctx.font = '800 18px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(pillLabel, pillX + pillW / 2, headerY + 1, pillW - 20);
  ctx.restore();

  // 3b. Bold Multi-Line Product Headline (wrapped up to 3 lines inside >=12% top safe zone)
  ctx.save();
  const maxHeadW = 900;
  ctx.font = `800 ${headerLayout.headFontSize}px "Barlow Condensed", "Oswald", Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 3;
  ctx.fillStyle = '#FFFFFF';

  headerLayout.titleLines.forEach((line, idx) => {
    ctx.fillText(line, W / 2, headerLayout.startHeadlineY + idx * headerLayout.lineStep, maxHeadW);
  });
  ctx.restore();

  // 3c. Sleeker, Compact, Modern Price & Discount Badge (positioned cleanly below card)
  const priceNum = Number(product.price || 0);
  const origNum = Number(product.origPrice || 0);
  const hasDiscount = origNum > priceNum && priceNum > 0;
  const discountText = hasDiscount
    ? opts.customBadge?.trim() || `-${Math.round(((origNum - priceNum) / origNum) * 100)}% OFF`
    : '';
  const origPriceText = hasDiscount ? `$${origNum.toFixed(2)}` : '';
  const salePriceText =
    priceNum > 0 ? `$${priceNum.toFixed(Number.isInteger(priceNum) && priceNum >= 100 ? 0 : 2)}` : '$0.00';

  const priceY = Math.max(1225, Math.min(1265, Math.round(cardBottomY + 86)));
  ctx.save();

  let badgeFont = 20;
  let origFont = 26;
  let saleFont = 44;
  const innerPadX = 30;
  const itemGap = 16;

  const measurePriceCapsule = () => {
    ctx.font = `800 ${badgeFont}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
    const discW = hasDiscount ? Math.max(118, ctx.measureText(discountText).width + 26) : 0;
    ctx.font = `600 ${origFont}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
    const origW = hasDiscount ? ctx.measureText(origPriceText).width : 0;
    ctx.font = `900 ${saleFont}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
    const saleW = ctx.measureText(salePriceText).width;

    const tagLabel = !hasDiscount ? 'NOW' : '';
    ctx.font = `700 18px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
    const nowW = !hasDiscount ? ctx.measureText(tagLabel).width : 0;

    const totalContentW = hasDiscount
      ? discW + itemGap + origW + itemGap + saleW
      : nowW + itemGap + saleW;
    return { discW, origW, saleW, nowW, totalContentW };
  };

  let metrics = measurePriceCapsule();
  while (saleFont > 30 && metrics.totalContentW + innerPadX * 2 > 840) {
    saleFont -= 2;
    origFont = Math.max(20, origFont - 1);
    badgeFont = Math.max(16, badgeFont - 1);
    metrics = measurePriceCapsule();
  }

  const capsuleW = Math.max(280, Math.min(860, metrics.totalContentW + innerPadX * 2));
  const capsuleH = 78;

  ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
  ctx.beginPath();
  ctx.roundRect(W / 2 - capsuleW / 2, priceY - capsuleH / 2, capsuleW, capsuleH, 22);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  let cursorX = W / 2 - metrics.totalContentW / 2;

  if (hasDiscount) {
    // Sleek compact red discount tag
    const tagH = 38;
    const redGrad = ctx.createLinearGradient(cursorX, priceY - tagH / 2, cursorX, priceY + tagH / 2);
    redGrad.addColorStop(0, '#EF4444');
    redGrad.addColorStop(1, '#DC2626');
    ctx.fillStyle = redGrad;
    ctx.beginPath();
    ctx.roundRect(cursorX, priceY - tagH / 2, metrics.discW, tagH, 11);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${badgeFont}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(discountText, cursorX + metrics.discW / 2, priceY + 1);
    cursorX += metrics.discW + itemGap;

    // Muted strikethrough original price
    ctx.fillStyle = '#94A3B8';
    ctx.font = `600 ${origFont}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText(origPriceText, cursorX, priceY + 1);

    ctx.strokeStyle = '#EF4444';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cursorX - 4, priceY + 2);
    ctx.lineTo(cursorX + metrics.origW + 4, priceY + 2);
    ctx.stroke();
    cursorX += metrics.origW + itemGap;
  } else {
    ctx.fillStyle = '#94A3B8';
    ctx.font = '700 18px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('NOW', cursorX, priceY + 1);
    cursorX += metrics.nowW + itemGap;
  }

  // Crisp current price
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 ${saleFont}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(salePriceText, cursorX, priceY + 1);
  ctx.restore();

  // Optional video-only callout/caption pill cleanly above bottom footer (Y = 1385)
  if (!isStaticCover && (opts.subtitleText || opts.calloutBadge)) {
    const caption = (opts.subtitleText || opts.calloutBadge || '').trim();
    if (caption) {
      ctx.save();
      const capY = 1380;
      ctx.font = '700 26px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
      const maxCapW = 840;
      const capW = Math.min(900, Math.max(320, ctx.measureText(caption).width + 60));
      const capH = 54;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
      ctx.beginPath();
      ctx.roundRect(W / 2 - capW / 2, capY - capH / 2, capW, capH, 18);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#F8FAFC';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(caption, W / 2, capY + 1, maxCapW);
      ctx.restore();
    }
  }

  // 3d. Bottom Safe Zone (>= 15% from bottom = above Y = 1632px):
  //     footerY = 1500 ("Shop Worldwide at www.dbuystore.com")
  //     subY = 1568 ("Subscribe @DbuyStore", height 48 -> bottom = 1592px, ~17.1% clear from bottom!)
  ctx.save();
  const footerY = 1500;
  const prefix = 'Shop Worldwide at ';
  const domain = 'www.dbuystore.com';

  ctx.font = '400 31px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  const prefixW = ctx.measureText(prefix).width;
  ctx.font = '800 31px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  const domainW = ctx.measureText(domain).width;

  const totalFooterW = prefixW + domainW;
  const footerStartX = W / 2 - totalFooterW / 2;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#CBD5E1';
  ctx.font = '400 31px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(prefix, footerStartX, footerY);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 31px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(domain, footerStartX + prefixW, footerY);
  ctx.restore();

  const subY = 1568;
  const inFinal25s =
    !isStaticCover &&
    ((totalDur > 0 && t >= Math.max(0, totalDur - 2.5)) || (totalDur === 0 && isCtaScene));
  const finalPhase = totalDur > 0 ? Math.max(0, t - Math.max(0, totalDur - 2.5)) : t;
  const pulseScale = inFinal25s ? 1 + Math.abs(Math.sin(finalPhase * Math.PI * 2.2)) * 0.045 : 1;

  drawCenteredSubscribeCtaButton(
    ctx,
    W / 2,
    subY,
    'Subscribe @DbuyStore',
    24,
    620,
    48,
    pulseScale,
    inFinal25s
  );
}

/**
 * Master 1080x1920 Stage Renderer for both static High-CTR Covers and 9:16 Videos.
 * Minimalist 2D commercial studio layout with >=12% top and >=15% bottom Shorts safe zones.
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

  if (!isStaticCover && totalDur > 0 && t < introDuration) {
    renderWebsiteIntro(ctx, t / introDuration, W, H);
    ctx.restore();
    return;
  }

  if (!isStaticCover && totalDur > 0 && t >= outroStart) {
    renderWebsiteOutro(ctx, (t - outroStart) / outroDuration, W, H);
    ctx.restore();
    return;
  }

  // Layer 1: Clean Charcoal / Midnight Navy Gradient Backdrop
  const backdrop = getCleanStageBackdrop();
  ctx.drawImage(backdrop, 0, 0, W, H);

  // Compute header & wrapped multi-line title height first so card never overlaps title
  const headerLayout = measureAndLayoutHeaderAndTitle(ctx, product, opts);
  const minCardTop = Math.max(496, headerLayout.titleBottomY + 26);
  const maxCardBottom = 1138;
  const cardCenterY = Math.round((minCardTop + maxCardBottom) / 2);

  // Layer 2: Product Showcase Card with Rounded Corners, Soft Drop Shadow & Slow Ken Burns Motion
  const activePhoto = productImage || opts.rawProductImage;
  let cardBottomY = cardCenterY + 260;
  if (activePhoto) {
    const bodyT = isStaticCover ? 0 : Math.max(0, t - introDuration);
    const bounds = drawStudioProductCard(
      ctx,
      activePhoto,
      opts.nextCutout,
      opts.cutoutTransition ?? 0,
      cardCenterY,
      bodyT,
      isStaticCover
    );
    cardBottomY = bounds.cardBottomY;
  }

  // Layer 3: Safe-Zone Typography, Sleek Compact Price Capsule & Footer
  drawCleanTypographyAndPricing(ctx, product, opts, isCtaScene, headerLayout, cardBottomY);

  ctx.restore();
}

/**
 * Legacy helper entrypoint routed directly to the clean 1080x1920 layered renderer.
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
