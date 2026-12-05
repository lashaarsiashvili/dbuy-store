import { Product } from '../types';
import {
  drawIntroTypographyOverlay,
  type Product3dStudioSession,
  type ShowcaseFocusMode,
} from './product3dWebglStudio';

export const DBUY_INTRO_DURATION_SEC = 2.0;
export const DBUY_OUTRO_DURATION_SEC = 2.8;

export type RawProductImageSource = (HTMLImageElement | HTMLCanvasElement | ImageBitmap) & {
  _cleanCanvas?: HTMLCanvasElement;
};

export interface StageRenderOptions {
  progress?: number;
  globalTimeSec?: number;
  totalDurationSec?: number;
  isStaticCover?: boolean;
  customHeadline?: string;
  customBadge?: string;
  categoryPill?: string;
  tagline?: string;
  nextCutout?: HTMLCanvasElement | HTMLImageElement | ImageBitmap | null;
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
  /** Normalized [ymin, xmin, ymax, xmax] in 0..1000 pointing at isolated product alone */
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
 * Never allows dummy/SVG fallback placeholder assets inside 9:16 promo videos.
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
 * filtering out missing/placeholder URLs and de-prioritizing or dropping photos with people or collage text.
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

  // Drop person/model or heavily cluttered collage images whenever clean studio shots exist
  const cleanOnly = scored.filter((s) => !s.hasPerson && s.baseScore >= 45);
  const pool = cleanOnly.length > 0 ? cleanOnly : scored;

  pool.sort((a, b) => b.effectiveScore - a.effectiveScore);
  return Array.from(new Set(pool.map((p) => p.url)));
}

export function buildDynamicStoreTagline(category?: string, title?: string): string {
  const cat = `${category || ''} ${title || ''}`.toLowerCase();
  if (/bag|tote|purse|handbag|clutch|backpack|wallet|leather|fashion|apparel/.test(cat)) {
    return 'CRAFTED STYLE · WWW.DBUYSTORE.COM';
  }
  if (/beauty|skin|hair|cosmetic|wellness|massage/.test(cat)) {
    return 'ELEVATED CARE · WWW.DBUYSTORE.COM';
  }
  if (/kitchen|home|decor|lamp|mug|bottle|tumbler/.test(cat)) {
    return 'MODERN LIVING · WWW.DBUYSTORE.COM';
  }
  if (/tech|smart|audio|earbud|watch|gaming|charge/.test(cat)) {
    return 'SMART DESIGN · WWW.DBUYSTORE.COM';
  }
  return 'OFFICIAL STORE · WWW.DBUYSTORE.COM';
}

interface RimLayerCache {
  cyanRim: HTMLCanvasElement;
  warmRim: HTMLCanvasElement;
}

const rimCache = new WeakMap<object, RimLayerCache>();
const staticStageCache = new Map<string, HTMLCanvasElement>();

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function getSourceDimensions(
  src: HTMLCanvasElement | HTMLImageElement | ImageBitmap
): { w: number; h: number } {
  if ('naturalWidth' in src && src.naturalWidth > 0) {
    return { w: src.naturalWidth, h: src.naturalHeight };
  }
  return { w: src.width || 400, h: src.height || 400 };
}

// ============================================================================
// Unified 9:16 Promotional Video Engine for www.dbuystore.com
// ============================================================================

// Step A: Strip solid white/near-white background from product image before 3D rendering
export function createTransparentProductCanvas(
  img: HTMLImageElement | HTMLCanvasElement | ImageBitmap
): HTMLCanvasElement {
  const offscreen = document.createElement("canvas");
  offscreen.width = ("naturalWidth" in img ? img.naturalWidth : 0) || img.width;
  offscreen.height = ("naturalHeight" in img ? img.naturalHeight : 0) || img.height;
  const oCtx = offscreen.getContext("2d")!;
  oCtx.drawImage(img, 0, 0);

  try {
    const imgData = oCtx.getImageData(0, 0, offscreen.width, offscreen.height);
    const data = imgData.data;
    // Sample top-left corner to check if image has a light/white studio background
    const isLightBg = data[0] > 230 && data[1] > 230 && data[2] > 230;

    if (isLightBg) {
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        // Smooth alpha feathering for near-white pixels
        if (r > 240 && g > 240 && b > 240) {
          data[i + 3] = 0;
        } else if (r > 222 && g > 222 && b > 222) {
          const avg = (r + g + b) / 3;
          data[i + 3] = Math.max(0, Math.min(255, (245 - avg) * 11));
        }
      }
      oCtx.putImageData(imgData, 0, 0);
    }
  } catch (e) {
    // Fallback cleanly if CORS restricts pixel read
  }
  return offscreen;
}

// Step B: Render 3D Rotating Perspective Podium
export function render3DRotatingPodium(
  ctx: CanvasRenderingContext2D,
  time: number,
  centerX: number,
  podiumY: number,
  width: number
) {
  ctx.save();
  ctx.translate(centerX, podiumY);

  // Outer rotating neon ring (3D foreshortened ellipse)
  ctx.save();
  ctx.scale(1, 0.28);
  ctx.rotate(time * 0.9);
  ctx.strokeStyle = "rgba(245, 158, 11, 0.75)";
  ctx.lineWidth = 5;
  ctx.setLineDash([42, 18, 12, 18]);
  ctx.beginPath();
  ctx.arc(0, 0, width * 0.36, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Middle counter-rotating cyan energy ring
  ctx.save();
  ctx.scale(1, 0.26);
  ctx.rotate(-time * 1.3);
  ctx.strokeStyle = "rgba(56, 189, 248, 0.9)";
  ctx.lineWidth = 6;
  ctx.setLineDash([65, 22]);
  ctx.beginPath();
  ctx.arc(0, 0, width * 0.29, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Solid 3D glowing podium disc
  ctx.save();
  ctx.scale(1, 0.25);
  const discGrad = ctx.createRadialGradient(0, 0, 10, 0, 0, width * 0.26);
  discGrad.addColorStop(0, "rgba(30, 58, 138, 0.95)");
  discGrad.addColorStop(0.75, "rgba(15, 23, 42, 0.98)");
  discGrad.addColorStop(1, "rgba(56, 189, 248, 0.85)");
  ctx.fillStyle = discGrad;
  ctx.beginPath();
  ctx.arc(0, 0, width * 0.26, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

// Step C: Render 3D Floating Product with Smooth Yaw Sweep, Shadow & Specular Rim
export function render3DProductShowcase(
  ctx: CanvasRenderingContext2D,
  cleanProductCanvas: HTMLCanvasElement,
  time: number,
  width: number,
  height: number
) {
  ctx.save();

  const floatY = Math.sin(time * 2.2) * 16;
  const yawAngle = time * 1.1;
  const yawCos = Math.cos(yawAngle);
  // Subtle perspective squash while keeping natural sculptural presence without flat vanishing
  const yawScaleX = 0.72 + Math.abs(yawCos) * 0.28;
  const tiltAngle = Math.sin(time * 1.4) * 0.032;
  const skewY = Math.sin(yawAngle) * 0.04;
  const scalePulse = 1 + Math.sin(time * 1.9) * 0.024;

  const centerX = width * 0.5;
  const podiumY = height * 0.72;
  const centerY = height * 0.53 + floatY;

  render3DRotatingPodium(ctx, time, centerX, podiumY, width);

  const maxDim = width * 0.58;
  const aspect = cleanProductCanvas.width / Math.max(1, cleanProductCanvas.height);
  const drawW = aspect >= 1 ? maxDim : maxDim * aspect;
  const drawH = aspect >= 1 ? maxDim / Math.max(0.1, aspect) : maxDim;

  // Dynamic Contact Shadow on Podium
  const shadowScale = 1 - (floatY + 16) / 96;
  ctx.save();
  ctx.translate(centerX, podiumY);
  ctx.scale(shadowScale, shadowScale * 0.26);
  const shadowGrad = ctx.createRadialGradient(0, 0, 10, 0, 0, drawW * 0.52);
  shadowGrad.addColorStop(0, "rgba(0, 0, 0, 0.85)");
  shadowGrad.addColorStop(0.65, "rgba(56, 189, 248, 0.2)");
  shadowGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = shadowGrad;
  ctx.beginPath();
  ctx.arc(0, 0, drawW * 0.52, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 3D Volumetric Transform
  ctx.translate(centerX, centerY);
  ctx.rotate(tiltAngle);
  ctx.transform(yawScaleX, skewY, 0, 1, 0, 0);
  ctx.scale(scalePulse, scalePulse);

  // Subtle multi-slice 3D depth edge extrusion
  const extrudeDir = Math.sin(yawAngle) >= 0 ? 1 : -1;
  ctx.save();
  ctx.globalAlpha = 0.42;
  ctx.filter = "brightness(0.45) blur(1.5px)";
  for (let slice = 3; slice >= 1; slice--) {
    ctx.drawImage(
      cleanProductCanvas,
      -drawW / 2 + extrudeDir * slice * 3.5,
      -drawH / 2 + slice * 2.8,
      drawW,
      drawH
    );
  }
  ctx.restore();

  // Main Crisp Cutout Product + Studio Rim Glow
  ctx.shadowColor = "rgba(56, 189, 248, 0.45)";
  ctx.shadowBlur = 28;
  ctx.drawImage(cleanProductCanvas, -drawW / 2, -drawH / 2, drawW, drawH);

  // Specular Light Sweep across Product
  ctx.globalCompositeOperation = "source-atop";
  const sweepX = ((time * 260) % (drawW * 2.4)) - drawW * 1.2;
  const glossGrad = ctx.createLinearGradient(sweepX - 80, -drawH / 2, sweepX + 80, drawH / 2);
  glossGrad.addColorStop(0, "rgba(255, 255, 255, 0)");
  glossGrad.addColorStop(0.5, "rgba(255, 255, 255, 0.22)");
  glossGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = glossGrad;
  ctx.fillRect(-drawW / 2, -drawH / 2, drawW, drawH);

  ctx.restore();
}

/**
 * Helper to draw clean vector social platform badges inside outro & CTA screens (cross-platform consistent).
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
    // White play triangle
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
    // Facebook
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

// Step C2: Mandatory First-2-Seconds Kinetic 3D Intro Screen ("www.dbuystore.com")
export function renderWebsiteIntro(
  ctx: CanvasRenderingContext2D,
  introProgress: number,
  width: number,
  height: number
) {
  const p = clamp(introProgress, 0, 1);
  ctx.save();
  const sx = width / 1080;
  const sy = height / 1920;
  ctx.scale(sx, sy);

  const W = 1080;
  const H = 1920;

  // Sleek 3D studio radial dark backdrop
  const bg = ctx.createRadialGradient(W / 2, H * 0.45, 30, W / 2, H * 0.5, H * 0.72);
  bg.addColorStop(0, '#0f2344');
  bg.addColorStop(0.45, '#071124');
  bg.addColorStop(1, '#02060e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Perspective 3D studio floor grid
  ctx.save();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
  ctx.lineWidth = 2;
  const horizonY = H * 0.58;
  for (let i = -8; i <= 8; i++) {
    ctx.beginPath();
    ctx.moveTo(W / 2 + i * 54, horizonY);
    ctx.lineTo(W / 2 + i * 210, H);
    ctx.stroke();
  }
  for (let row = 0; row < 8; row++) {
    const ry = horizonY + Math.pow(row / 7, 1.8) * (H - horizonY);
    ctx.beginPath();
    ctx.moveTo(0, ry);
    ctx.lineTo(W, ry);
    ctx.stroke();
  }
  ctx.restore();

  // Volumetric orbital 3D rings animating behind typography
  ctx.save();
  ctx.translate(W / 2, H * 0.5);
  const ringExpand = 0.65 + Math.sin(Math.min(1, p * 1.4) * (Math.PI / 2)) * 0.35;
  ctx.scale(ringExpand, ringExpand);

  for (let idx = 0; idx < 3; idx++) {
    ctx.save();
    const rotSpeed = (idx % 2 === 0 ? 1 : -1) * (1.8 + idx * 0.7);
    ctx.rotate(p * Math.PI * rotSpeed + idx * 0.6);
    ctx.scale(1, 0.42 + idx * 0.16);
    ctx.strokeStyle = idx === 1 ? 'rgba(245, 158, 11, 0.75)' : 'rgba(56, 189, 248, 0.78)';
    ctx.shadowColor = idx === 1 ? 'rgba(245, 158, 11, 0.55)' : 'rgba(56, 189, 248, 0.65)';
    ctx.shadowBlur = 22;
    ctx.lineWidth = 5 - idx;
    ctx.setLineDash([120 - idx * 24, 34]);
    ctx.beginPath();
    ctx.arc(0, 0, 290 + idx * 95, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();

  ctx.restore();

  drawIntroTypographyOverlay(ctx, width, height, p);
}

// Step D: Mandatory Branded Social CTA Outro Screen (Final 2.8–3.0 Seconds)
export function renderWebsiteOutro(
  ctx: CanvasRenderingContext2D,
  outroProgress: number,
  width: number,
  height: number
) {
  const p = clamp(outroProgress, 0, 1);
  ctx.save();
  ctx.scale(width / 1080, height / 1920);
  const W = 1080;
  const H = 1920;

  ctx.textBaseline = 'alphabetic';
  const alpha = Math.min(1, p * 3.8);
  ctx.globalAlpha = alpha;

  // Deep studio radial spotlight background
  const bgGrad = ctx.createRadialGradient(W / 2, H * 0.38, 40, W / 2, H * 0.48, H * 0.76);
  bgGrad.addColorStop(0, '#122647');
  bgGrad.addColorStop(0.5, '#070f20');
  bgGrad.addColorStop(1, '#03060c');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle ambient rim glow behind centerpiece
  const orb = ctx.createRadialGradient(W / 2, H * 0.44, 10, W / 2, H * 0.44, 480);
  orb.addColorStop(0, 'rgba(56, 189, 248, 0.16)');
  orb.addColorStop(0.55, 'rgba(245, 158, 11, 0.08)');
  orb.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = orb;
  ctx.fillRect(0, 0, W, H);

  const easeOut = 1 - Math.pow(1 - Math.min(1, p * 2.2), 3);
  const zoom = 0.92 + easeOut * 0.08;
  ctx.translate(W / 2, H / 2);
  ctx.scale(zoom, zoom);

  // 1. Official DBuy Store Bag Logo + Title
  drawWhiteCheckShoppingBag(ctx, 0, -490, 112);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 92px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  const dStr = 'D';
  const buyStr = 'BUY ';
  const storeStr = 'Store';
  const dW = ctx.measureText(dStr).width;
  const buyW = ctx.measureText(buyStr).width;
  const storeW = ctx.measureText(storeStr).width;
  const titleStart = -(dW + buyW + storeW) / 2;

  ctx.textAlign = 'left';
  ctx.shadowColor = 'rgba(245, 158, 11, 0.45)';
  ctx.shadowBlur = 24;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(dStr, titleStart, -365);
  ctx.fillStyle = '#F59E0B';
  ctx.fillText(buyStr, titleStart + dW, -365);
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(storeStr, titleStart + dW + buyW, -365);
  ctx.shadowBlur = 0;

  // 2. Prominent Glowing Website URL Pill: "www.dbuystore.com"
  const domW = 680;
  const domH = 104;
  const domY = -225;
  const pillGrad = ctx.createLinearGradient(-domW / 2, domY - domH / 2, domW / 2, domY + domH / 2);
  pillGrad.addColorStop(0, 'rgba(14, 165, 233, 0.22)');
  pillGrad.addColorStop(1, 'rgba(30, 58, 138, 0.42)');
  ctx.shadowColor = 'rgba(56, 189, 248, 0.65)';
  ctx.shadowBlur = 28;
  ctx.fillStyle = pillGrad;
  ctx.beginPath();
  ctx.roundRect(-domW / 2, domY - domH / 2, domW, domH, 52);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 46px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText('www.dbuystore.com', 0, domY + 2);

  // 3. Call-To-Action Header: "Subscribe & Follow for More!"
  const pulse = 1 + Math.sin(p * Math.PI * 5) * 0.03;
  ctx.save();
  ctx.translate(0, -68);
  ctx.scale(pulse, pulse);
  ctx.fillStyle = '#FBBF24';
  ctx.shadowColor = 'rgba(251, 191, 36, 0.45)';
  ctx.shadowBlur = 18;
  ctx.font = '900 46px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText('Subscribe & Follow for More!', 0, 0);
  ctx.restore();

  // 4. Official 4-Channel Social Handle Grid (YouTube, TikTok, Instagram, Facebook)
  const channels: Array<{
    platform: 'youtube' | 'tiktok' | 'instagram' | 'facebook';
    label: string;
    handle: string;
    borderColor: string;
  }> = [
    { platform: 'youtube', label: 'YouTube', handle: '@DbuyStore', borderColor: 'rgba(239, 68, 68, 0.72)' },
    { platform: 'tiktok', label: 'TikTok', handle: '@dbuy.store', borderColor: 'rgba(45, 212, 191, 0.72)' },
    { platform: 'instagram', label: 'Instagram', handle: '@dbuy.store', borderColor: 'rgba(236, 72, 153, 0.72)' },
    { platform: 'facebook', label: 'Facebook', handle: 'DbuyStore', borderColor: 'rgba(59, 130, 246, 0.78)' },
  ];

  const cardW = 420;
  const cardH = 128;
  const colGap = 32;
  const rowGap = 28;
  const gridTopY = 58;

  channels.forEach((ch, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const cardCx = col === 0 ? -(cardW / 2 + colGap / 2) : cardW / 2 + colGap / 2;
    const cardCy = gridTopY + row * (cardH + rowGap) + cardH / 2;
    const cardLeft = cardCx - cardW / 2;
    const cardTop = cardCy - cardH / 2;

    const slideDelay = idx * 0.08;
    const cardAlpha = clamp((p - slideDelay) * 4.5, 0, 1);

    ctx.save();
    ctx.globalAlpha = alpha * cardAlpha;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.shadowColor = 'rgba(2, 6, 18, 0.65)';
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.roundRect(cardLeft, cardTop, cardW, cardH, 24);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.strokeStyle = ch.borderColor;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    drawVectorSocialIcon(ctx, ch.platform, cardLeft + 56, cardCy, 58);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#94A3B8';
    ctx.font = '700 21px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(ch.label.toUpperCase(), cardLeft + 106, cardCy - 20);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 32px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(ch.handle, cardLeft + 106, cardCy + 18);

    ctx.restore();
  });

  // 5. Crisp Worldwide Shipping & Store Link Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(203, 213, 225, 0.88)';
  ctx.font = '600 28px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText('Shop Official Collection at www.dbuystore.com', 0, 415);

  ctx.restore();
}

// Step E: Master Frame Draw Loop (Full 9:16 1080x1920 Frame)
export function drawPromoVideoFrame(
  ctx: CanvasRenderingContext2D,
  rawProductImg: RawProductImageSource,
  currentTime: number,
  totalDuration: number
) {
  const width = 1080;
  const height = 1920;
  const introDuration = DBUY_INTRO_DURATION_SEC;
  const outroDuration = DBUY_OUTRO_DURATION_SEC;
  const outroStart = Math.max(introDuration + 1.0, totalDuration - outroDuration);

  if (currentTime < introDuration) {
    renderWebsiteIntro(ctx, currentTime / introDuration, width, height);
    return;
  }

  if (currentTime >= outroStart) {
    const outroProgress = (currentTime - outroStart) / outroDuration;
    renderWebsiteOutro(ctx, outroProgress, width, height);
    return;
  }

  // Only invoke transparent threshold cleanup if caller didn't already supply an isolated cutout canvas
  let cleanProduct: HTMLCanvasElement;
  if (rawProductImg instanceof HTMLCanvasElement) {
    cleanProduct = rawProductImg;
  } else {
    if (!rawProductImg._cleanCanvas) {
      rawProductImg._cleanCanvas = createTransparentProductCanvas(rawProductImg);
    }
    cleanProduct = rawProductImg._cleanCanvas;
  }

  render3DProductShowcase(ctx, cleanProduct, currentTime - introDuration, width, height);
}

/**
 * Smart Edge-Connected Background Removal (Make Product Standalone 3D Cutout Without Fading It)
 *
 * - Never uses global luminance keying (so white/light products remain 100% solid).
 * - Runs edge-connected BFS flood-fill starting strictly from the outer 4 corners/edges.
 * - Applies soft 2px anti-aliased edge feathering + subtle color de-fringing on boundary pixels only.
 * - Auto-crops tightly to the non-transparent product bounding box so its base sits cleanly on the 3D stage.
 */
export async function extractProductCutout(
  img: HTMLImageElement | ImageBitmap,
  options?: ProductCutoutOptions
): Promise<HTMLCanvasElement> {
  const { w: origW, h: origH } = getSourceDimensions(img);

  // Optional subjectBox [ymin, xmin, ymax, xmax] in 0..1000 to isolate product away from models/banners first
  let srcX = 0;
  let srcY = 0;
  let srcW = origW;
  let srcH = origH;

  if (options?.subjectBox && options.subjectBox.length === 4) {
    const [ymin, xmin, ymax, xmax] = options.subjectBox;
    const boxW = xmax - xmin;
    const boxH = ymax - ymin;
    if (boxW >= 180 && boxH >= 180 && boxW <= 980 && boxH <= 980) {
      const pad = 28; // ~2.8% safety margin around AI box
      const ny0 = clamp(ymin - pad, 0, 1000) / 1000;
      const nx0 = clamp(xmin - pad, 0, 1000) / 1000;
      const ny1 = clamp(ymax + pad, 0, 1000) / 1000;
      const nx1 = clamp(xmax + pad, 0, 1000) / 1000;
      srcX = Math.floor(nx0 * origW);
      srcY = Math.floor(ny0 * origH);
      srcW = Math.max(48, Math.ceil((nx1 - nx0) * origW));
      srcH = Math.max(48, Math.ceil((ny1 - ny0) * origH));
    }
  }

  const maxDim = 1080;
  const scale = Math.min(1, maxDim / Math.max(1, Math.max(srcW, srcH)));
  const sw = Math.max(64, Math.round(srcW * scale));
  const sh = Math.max(64, Math.round(srcH * scale));

  const workCanvas = document.createElement('canvas');
  workCanvas.width = sw;
  workCanvas.height = sh;
  const ctx = workCanvas.getContext('2d', { willReadFrequently: true });

  if (!ctx) {
    const fallback = document.createElement('canvas');
    fallback.width = sw;
    fallback.height = sh;
    fallback.getContext('2d')?.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, sw, sh);
    return fallback;
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, srcX, srcY, srcW, srcH, 0, 0, sw, sh);

  let imgData: ImageData;
  try {
    imgData = ctx.getImageData(0, 0, sw, sh);
  } catch {
    // Graceful fallback if browser blocks pixel read on an unproxied image
    return workCanvas;
  }

  const data = imgData.data;
  const totalPixels = sw * sh;

  // 1. Sample outer perimeter pixels to determine background color and existing transparency
  const borderSamples: Array<[number, number, number]> = [];
  let transparentBorderCount = 0;
  let totalBorderSamples = 0;

  const sampleBorderPixel = (x: number, y: number) => {
    const idx = (y * sw + x) * 4;
    totalBorderSamples++;
    if (data[idx + 3] < 24) {
      transparentBorderCount++;
    } else {
      borderSamples.push([data[idx], data[idx + 1], data[idx + 2]]);
    }
  };

  const stepX = Math.max(1, Math.floor(sw / 40));
  const stepY = Math.max(1, Math.floor(sh / 40));
  for (let x = 0; x < sw; x += stepX) {
    sampleBorderPixel(x, 0);
    sampleBorderPixel(x, sh - 1);
  }
  for (let y = 0; y < sh; y += stepY) {
    sampleBorderPixel(0, y);
    sampleBorderPixel(sw - 1, y);
  }

  const alreadyHasAlphaBg = transparentBorderCount / Math.max(1, totalBorderSamples) > 0.18;

  // Compute median RGB from outer corner patches (more resilient than mean if product touches one edge)
  const cornerPatches = [
    [0, 0],
    [sw - 1, 0],
    [0, sh - 1],
    [sw - 1, sh - 1],
    [Math.floor(sw * 0.02), Math.floor(sh * 0.02)],
    [Math.floor(sw * 0.98), Math.floor(sh * 0.02)],
    [Math.floor(sw * 0.02), Math.floor(sh * 0.98)],
    [Math.floor(sw * 0.98), Math.floor(sh * 0.98)],
  ];
  const cornerRs: number[] = [];
  const cornerGs: number[] = [];
  const cornerBs: number[] = [];
  for (const [cx, cy] of cornerPatches) {
    const idx = (clamp(cy, 0, sh - 1) * sw + clamp(cx, 0, sw - 1)) * 4;
    if (data[idx + 3] >= 24) {
      cornerRs.push(data[idx]);
      cornerGs.push(data[idx + 1]);
      cornerBs.push(data[idx + 2]);
    }
  }

  const median = (arr: number[], fallback: number) => {
    if (arr.length === 0) return fallback;
    const sorted = [...arr].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  };

  const bgR = median(cornerRs, borderSamples[0]?.[0] ?? 255);
  const bgG = median(cornerGs, borderSamples[0]?.[1] ?? 255);
  const bgB = median(cornerBs, borderSamples[0]?.[2] ?? 255);
  const bgChroma = Math.max(bgR, bgG, bgB) - Math.min(bgR, bgG, bgB);

  // Check if outer corners actually resemble a removable studio backdrop
  let matchingCorners = 0;
  for (let i = 0; i < cornerRs.length; i++) {
    const dr = cornerRs[i] - bgR;
    const dg = cornerGs[i] - bgG;
    const db = cornerBs[i] - bgB;
    if (Math.sqrt(dr * dr + dg * dg + db * db) <= 55) {
      matchingCorners++;
    }
  }

  const shouldFloodFill = !alreadyHasAlphaBg && (cornerRs.length === 0 || matchingCorners >= 4);

  const bgMask = new Uint8Array(totalPixels);
  const visited = new Uint8Array(totalPixels);

  if (alreadyHasAlphaBg) {
    for (let i = 0; i < totalPixels; i++) {
      if (data[i * 4 + 3] < 24) {
        bgMask[i] = 1;
      }
    }
  } else if (shouldFloodFill) {
    const queue = new Int32Array(totalPixels);
    let head = 0;
    let tail = 0;

    const trySeed = (x: number, y: number) => {
      const idx = y * sw + x;
      if (visited[idx]) return;
      const pIdx = idx * 4;
      const a = data[pIdx + 3];
      const r = data[pIdx];
      const g = data[pIdx + 1];
      const b = data[pIdx + 2];
      const dr = r - bgR;
      const dg = g - bgG;
      const db = b - bgB;
      const dist = Math.sqrt(dr * dr + dg * dg + db * db);
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);

      if (a < 24 || (dist <= 52 && Math.abs(chroma - bgChroma) <= 34)) {
        visited[idx] = 1;
        bgMask[idx] = 1;
        queue[tail++] = idx;
      }
    };

    for (let x = 0; x < sw; x++) {
      trySeed(x, 0);
      trySeed(x, sh - 1);
    }
    for (let y = 0; y < sh; y++) {
      trySeed(0, y);
      trySeed(sw - 1, y);
    }

    while (head < tail) {
      const curr = queue[head++];
      const cx = curr % sw;
      const cy = (curr - cx) / sw;
      const cp = curr * 4;
      const pr = data[cp];
      const pg = data[cp + 1];
      const pb = data[cp + 2];

      const checkNeighbor = (nx: number, ny: number) => {
        if (nx < 0 || nx >= sw || ny < 0 || ny >= sh) return;
        const nIdx = ny * sw + nx;
        if (visited[nIdx]) return;
        visited[nIdx] = 1;

        const np = nIdx * 4;
        const a = data[np + 3];
        if (a < 24) {
          bgMask[nIdx] = 1;
          queue[tail++] = nIdx;
          return;
        }

        const r = data[np];
        const g = data[np + 1];
        const b = data[np + 2];

        const dr = r - bgR;
        const dg = g - bgG;
        const db = b - bgB;
        const distGlobal = Math.sqrt(dr * dr + dg * dg + db * db);

        const ldr = r - pr;
        const ldg = g - pg;
        const ldb = b - pb;
        const distLocal = Math.sqrt(ldr * ldr + ldg * ldg + ldb * ldb);

        const chroma = Math.max(r, g, b) - Math.min(r, g, b);
        const chromaDiff = Math.abs(chroma - bgChroma);

        // Strict enough to never breach white product edges, flexible enough to sweep soft studio floor vignette
        const isBackground =
          (distGlobal <= 34 && chromaDiff <= 30) ||
          (distGlobal <= 60 && distLocal <= 13 && chromaDiff <= 24);

        if (isBackground) {
          bgMask[nIdx] = 1;
          queue[tail++] = nIdx;
        }
      };

      checkNeighbor(cx + 1, cy);
      checkNeighbor(cx - 1, cy);
      checkNeighbor(cx, cy + 1);
      checkNeighbor(cx, cy - 1);
    }
  }

  // 1b. Sweep enclosed interior background holes (e.g., white studio wall trapped inside tote bag handles)
  if (shouldFloodFill) {
    const bgLuma = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
    const holeVisited = new Uint8Array(totalPixels);
    const holeQueue = new Int32Array(totalPixels);

    for (let i = 0; i < totalPixels; i++) {
      if (bgMask[i] === 1 || holeVisited[i]) continue;
      const pIdx = i * 4;
      const r = data[pIdx];
      const g = data[pIdx + 1];
      const b = data[pIdx + 2];
      const distGlobal = Math.sqrt((r - bgR) ** 2 + (g - bgG) ** 2 + (b - bgB) ** 2);
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;

      // Only seed enclosed interior hole if pixel matches outer backdrop color closely
      const closelyMatchesBg =
        distGlobal <= 22 &&
        Math.abs(chroma - bgChroma) <= 14 &&
        (bgLuma < 200 || luma >= 220);
      if (!closelyMatchesBg) continue;

      let hHead = 0;
      let hTail = 0;
      holeVisited[i] = 1;
      holeQueue[hTail++] = i;

      while (hHead < hTail) {
        const curr = holeQueue[hHead++];
        const cx = curr % sw;
        const cy = (curr - cx) / sw;
        const neighbors = [
          cx + 1 < sw ? curr + 1 : -1,
          cx - 1 >= 0 ? curr - 1 : -1,
          cy + 1 < sh ? curr + sw : -1,
          cy - 1 >= 0 ? curr - sw : -1,
        ];
        for (let k = 0; k < 4; k++) {
          const nIdx = neighbors[k];
          if (nIdx < 0 || bgMask[nIdx] === 1 || holeVisited[nIdx]) continue;
          const np = nIdx * 4;
          const nr = data[np];
          const ng = data[np + 1];
          const nb = data[np + 2];
          const nd = Math.sqrt((nr - bgR) ** 2 + (ng - bgG) ** 2 + (nb - bgB) ** 2);
          const nc = Math.max(nr, ng, nb) - Math.min(nr, ng, nb);
          if (nd <= 28 && Math.abs(nc - bgChroma) <= 18) {
            holeVisited[nIdx] = 1;
            holeQueue[hTail++] = nIdx;
          }
        }
      }

      // Only mark as transparent backdrop hole if enclosed pocket isn't a huge solid white product body
      if (hTail >= 12 && hTail <= totalPixels * 0.12) {
        for (let k = 0; k < hTail; k++) {
          bgMask[holeQueue[k]] = 1;
        }
      }
    }
  }

  // 1c. Connected-component pruning: keep main hero object & remove floating disconnected infographic text/icons
  {
    const compId = new Int32Array(totalPixels);
    const compSizes: number[] = [0]; // 1-indexed
    const compBoxes: Array<[number, number, number, number]> = [[0, 0, 0, 0]];
    const cQueue = new Int32Array(totalPixels);
    let currentComp = 0;

    for (let i = 0; i < totalPixels; i++) {
      if (bgMask[i] === 1 || compId[i] !== 0) continue;
      currentComp++;
      compId[i] = currentComp;
      let qh = 0;
      let qt = 0;
      cQueue[qt++] = i;
      let minX = sw;
      let maxX = 0;
      let minY = sh;
      let maxY = 0;

      while (qh < qt) {
        const curr = cQueue[qh++];
        const cx = curr % sw;
        const cy = (curr - cx) / sw;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        const nbs = [
          cx + 1 < sw ? curr + 1 : -1,
          cx - 1 >= 0 ? curr - 1 : -1,
          cy + 1 < sh ? curr + sw : -1,
          cy - 1 >= 0 ? curr - sw : -1,
        ];
        for (let k = 0; k < 4; k++) {
          const nIdx = nbs[k];
          if (nIdx >= 0 && bgMask[nIdx] === 0 && compId[nIdx] === 0) {
            compId[nIdx] = currentComp;
            cQueue[qt++] = nIdx;
          }
        }
      }
      compSizes.push(qt);
      compBoxes.push([minX, minY, maxX, maxY]);
    }

    if (currentComp > 1) {
      let heroComp = 1;
      let heroSize = compSizes[1];
      for (let c = 2; c <= currentComp; c++) {
        if (compSizes[c] > heroSize) {
          heroSize = compSizes[c];
          heroComp = c;
        }
      }
      const [hMinX, hMinY, hMaxX, hMaxY] = compBoxes[heroComp];
      const padMargin = Math.round(Math.max(sw, sh) * 0.035);
      const keepComp = new Uint8Array(currentComp + 1);
      keepComp[heroComp] = 1;

      for (let c = 1; c <= currentComp; c++) {
        if (c === heroComp) continue;
        const sz = compSizes[c];
        const [bx0, by0, bx1, by1] = compBoxes[c];
        const overlapsHeroBox =
          bx1 >= hMinX - padMargin &&
          bx0 <= hMaxX + padMargin &&
          by1 >= hMinY - padMargin &&
          by0 <= hMaxY + padMargin;
        // Keep substantial multi-part pieces (like matching pouch/strap) inside or near hero, discard small detached text/badges
        if (sz >= heroSize * 0.08 || (overlapsHeroBox && sz >= heroSize * 0.015)) {
          keepComp[c] = 1;
        }
      }

      for (let i = 0; i < totalPixels; i++) {
        const cid = compId[i];
        if (cid > 0 && keepComp[cid] === 0) {
          bgMask[i] = 1;
        }
      }
    }
  }

  // 2. Apply background transparency + soft 2px anti-aliased edge feathering ONLY on boundary pixels
  for (let i = 0; i < totalPixels; i++) {
    if (bgMask[i] === 1) {
      data[i * 4 + 3] = 0;
    }
  }

  const edgeDist = new Uint8Array(totalPixels); // 1 = 1px from bg, 2 = 2px from bg
  for (let y = 0; y < sh; y++) {
    const rowOff = y * sw;
    for (let x = 0; x < sw; x++) {
      const idx = rowOff + x;
      if (bgMask[idx] === 1) continue;
      const touchesBg =
        (x > 0 && bgMask[idx - 1] === 1) ||
        (x < sw - 1 && bgMask[idx + 1] === 1) ||
        (y > 0 && bgMask[idx - sw] === 1) ||
        (y < sh - 1 && bgMask[idx + sw] === 1);
      if (touchesBg) {
        edgeDist[idx] = 1;
      }
    }
  }

  for (let y = 0; y < sh; y++) {
    const rowOff = y * sw;
    for (let x = 0; x < sw; x++) {
      const idx = rowOff + x;
      if (bgMask[idx] === 1 || edgeDist[idx] === 1) continue;
      const touchesEdge1 =
        (x > 0 && edgeDist[idx - 1] === 1) ||
        (x < sw - 1 && edgeDist[idx + 1] === 1) ||
        (y > 0 && edgeDist[idx - sw] === 1) ||
        (y < sh - 1 && edgeDist[idx + sw] === 1);
      if (touchesEdge1) {
        edgeDist[idx] = 2;
      }
    }
  }

  for (let i = 0; i < totalPixels; i++) {
    const ed = edgeDist[i];
    if (ed === 0) continue; // Interior stays 100% solid (alpha = 255)

    const pIdx = i * 4;
    const origA = data[pIdx + 3];
    if (origA === 0) continue;

    const r = data[pIdx];
    const g = data[pIdx + 1];
    const b = data[pIdx + 2];
    const distToBg = Math.sqrt((r - bgR) ** 2 + (g - bgG) ** 2 + (b - bgB) ** 2);

    if (ed === 1) {
      // 1px boundary: anti-aliased alpha + gentle color de-fringe to remove bright studio halo
      const alphaFactor =
        distToBg < 72 ? clamp(0.28 + (distToBg / 72) * 0.56, 0.28, 0.84) : 0.88;
      data[pIdx + 3] = Math.round(origA * alphaFactor);

      if (distToBg < 85 && distToBg > 1) {
        const pull = clamp((85 - distToBg) / 140, 0, 0.35);
        data[pIdx] = clamp(Math.round(r - (bgR - r) * pull), 0, 255);
        data[pIdx + 1] = clamp(Math.round(g - (bgG - g) * pull), 0, 255);
        data[pIdx + 2] = clamp(Math.round(b - (bgB - b) * pull), 0, 255);
      }
    } else if (ed === 2 && distToBg < 62) {
      // 2px boundary: gentle smooth transition
      const alphaFactor = clamp(0.84 + (distToBg / 62) * 0.14, 0.84, 0.98);
      data[pIdx + 3] = Math.round(origA * alphaFactor);
    }
  }

  ctx.putImageData(imgData, 0, 0);

  // 3. Tight Bounding-Box Crop so product base aligns accurately with stage top (Y ≈ 1240)
  let minX = sw;
  let minY = sh;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < sh; y++) {
    const rowOff = y * sw;
    for (let x = 0; x < sw; x++) {
      if (data[(rowOff + x) * 4 + 3] > 24) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX <= minX || maxY <= minY) {
    return workCanvas;
  }

  const pad = 2;
  const cropX = Math.max(0, minX - pad);
  const cropY = Math.max(0, minY - pad);
  const cropW = Math.min(sw - cropX, maxX - minX + 1 + pad * 2);
  const cropH = Math.min(sh - cropY, maxY - minY + 1 + pad * 2);

  const cropped = document.createElement('canvas');
  cropped.width = cropW;
  cropped.height = cropH;
  const cCtx = cropped.getContext('2d');
  if (cCtx) {
    cCtx.drawImage(workCanvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
  }

  return cropped;
}

function getRimLayers(
  cutout: HTMLCanvasElement | HTMLImageElement | ImageBitmap
): RimLayerCache | null {
  const cached = rimCache.get(cutout as object);
  if (cached) return cached;

  const { w, h } = getSourceDimensions(cutout);
  const rw = Math.min(540, Math.max(64, w));
  const rh = Math.min(540, Math.max(64, Math.round((rw / Math.max(1, w)) * h)));

  const cyanRim = document.createElement('canvas');
  cyanRim.width = rw;
  cyanRim.height = rh;
  const cCtx = cyanRim.getContext('2d');
  if (!cCtx) return null;
  cCtx.drawImage(cutout, 0, 0, rw, rh);
  cCtx.globalCompositeOperation = 'source-in';
  cCtx.fillStyle = 'rgba(56, 189, 248, 0.9)';
  cCtx.fillRect(0, 0, rw, rh);

  const warmRim = document.createElement('canvas');
  warmRim.width = rw;
  warmRim.height = rh;
  const wCtx = warmRim.getContext('2d');
  if (!wCtx) return null;
  wCtx.drawImage(cutout, 0, 0, rw, rh);
  wCtx.globalCompositeOperation = 'source-in';
  wCtx.fillStyle = 'rgba(253, 186, 116, 0.85)';
  wCtx.fillRect(0, 0, rw, rh);

  const layers = { cyanRim, warmRim };
  rimCache.set(cutout as object, layers);
  return layers;
}

/**
 * Generates a punchy 2-line uppercase condensed hook headline from product title/category.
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
      return [parts[0] || 'ELEVATE YOUR ROUTINE', parts[1] || 'UPGRADE EVERY DAY'];
    }
    if (rawCustom.includes('/')) {
      const parts = rawCustom
        .split('/')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      return [parts[0] || 'ELEVATE YOUR ROUTINE', parts[1] || 'UPGRADE EVERY DAY'];
    }
    const words = rawCustom.toUpperCase().split(/\s+/).filter(Boolean);
    if (words.length >= 2) {
      const mid = Math.ceil(words.length / 2);
      return [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
    }
    return [words[0] || 'GAME CHANGER', 'AVAILABLE AT DBUY'];
  }

  // Clean product title into a crisp high-converting 2-line hook
  let cleaned = (product.title || 'PREMIUM TECH ESSENTIALS')
    .replace(/\([^)]*\)/g, ' ') // strip parenthetical counts/sizes
    .replace(/\b\d+\s*(oz|ml|mg|mcg|sgels|softgels|capsules|pcs|pack|count)\b/gi, ' ')
    .replace(/[-–—|,]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();

  const words = cleaned.split(/\s+/).filter(Boolean).slice(0, 8);

  const categoryFallbackSecondLine = (cat?: string): string => {
    const c = (cat || '').toLowerCase();
    if (c.includes('tech') || c.includes('gadget')) return 'NEXT-GEN SMART TECH';
    if (c.includes('fitness') || c.includes('health')) return 'PEAK DAILY PERFORMANCE';
    if (c.includes('drink')) return 'PRECISION DAILY HYDRATION';
    if (c.includes('gaming')) return 'PRO-LEVEL PRECISION GEAR';
    if (c.includes('audio')) return 'IMMERSIVE STUDIO SOUND';
    if (c.includes('wear')) return 'SMART EVERYDAY STYLE';
    return 'SHOP NOW AT DBUY STORE';
  };

  if (words.length <= 2) {
    return [
      words.join(' ') || 'ELEVATE YOUR EVERYDAY',
      categoryFallbackSecondLine(product.category),
    ];
  }

  if (words.length <= 4) {
    const mid = Math.ceil(words.length / 2);
    return [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
  }

  // Balance character length evenly across 2 lines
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
 * Draws a crisp vector white shopping-bag with curved handle and dark-navy checkmark cutout.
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

  // Curved top bag handle
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(24, 15, 8.2, Math.PI, 0, false);
  ctx.stroke();

  // Solid white rounded trapezoid shopping bag body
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

  // Dark navy checkmark cutout inside bag
  ctx.strokeStyle = '#0b1628';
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
 * Pre-renders the static 1080x1920 background, perspective floor grid,
 * 2 volumetric spotlight cones, and multi-tiered 3D circular stage pedestal onto an offscreen canvas.
 */
function getOrBuildStaticStageBackdrop(
  W = 1080,
  H = 1920,
  includePedestal = true
): HTMLCanvasElement {
  const key = `${W}x${H}:${includePedestal ? 'ped' : 'noped'}`;
  const cached = staticStageCache.get(key);
  if (cached) return cached;

  const off = document.createElement('canvas');
  off.width = W;
  off.height = H;
  const ctx = off.getContext('2d');
  if (!ctx) return off;

  // 1. Deep Navy-Slate Gradient Background (Y = 0 to 1920)
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, '#0b1628');
  bgGrad.addColorStop(0.45, '#0a1425');
  bgGrad.addColorStop(0.75, '#08101e');
  bgGrad.addColorStop(1, '#060d18');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Radial studio ambient glow behind product center
  const centerGlow = ctx.createRadialGradient(W / 2, 920, 40, W / 2, 920, 560);
  centerGlow.addColorStop(0, 'rgba(56, 189, 248, 0.14)');
  centerGlow.addColorStop(0.5, 'rgba(30, 64, 175, 0.08)');
  centerGlow.addColorStop(1, 'rgba(6, 13, 24, 0)');
  ctx.fillStyle = centerGlow;
  ctx.fillRect(0, 0, W, H);

  // 2. Two Angled Volumetric Spotlight Cones (top-left and top-right corners -> Y = 550 to 1300)
  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  const drawVolumetricCone = (
    originX: number,
    originY: number,
    targetX: number,
    targetY: number,
    halfWidthTop: number,
    halfWidthBottom: number,
    coreAlpha: number
  ) => {
    // Wide outer soft cone
    const angle = Math.atan2(targetY - originY, targetX - originX);
    const len = Math.hypot(targetX - originX, targetY - originY);

    ctx.save();
    ctx.translate(originX, originY);
    ctx.rotate(angle);

    // Three layered soft cones for natural Gaussian volumetric falloff (zero hard triangle lines)
    const layers = [
      { spread: 1.45, alpha: coreAlpha * 0.28 },
      { spread: 1.0, alpha: coreAlpha * 0.45 },
      { spread: 0.56, alpha: coreAlpha * 0.72 },
    ];

    for (const layer of layers) {
      const wTop = halfWidthTop * layer.spread;
      const wBot = halfWidthBottom * layer.spread;

      const beamGrad = ctx.createLinearGradient(0, 0, len, 0);
      beamGrad.addColorStop(0, `rgba(224, 242, 254, ${layer.alpha})`);
      beamGrad.addColorStop(0.28, `rgba(186, 230, 253, ${layer.alpha * 0.65})`);
      beamGrad.addColorStop(0.68, `rgba(125, 211, 252, ${layer.alpha * 0.24})`);
      beamGrad.addColorStop(1, 'rgba(56, 189, 248, 0)');

      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(0, -wTop);
      ctx.lineTo(len, -wBot);
      ctx.lineTo(len, wBot);
      ctx.lineTo(0, wTop);
      ctx.closePath();
      ctx.fill();
    }

    // Bright corner spotlight source flare
    const flare = ctx.createRadialGradient(0, 0, 4, 0, 0, 220);
    flare.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
    flare.addColorStop(0.25, 'rgba(224, 242, 254, 0.55)');
    flare.addColorStop(0.6, 'rgba(125, 211, 252, 0.14)');
    flare.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = flare;
    ctx.beginPath();
    ctx.arc(0, 0, 220, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  };

  drawVolumetricCone(0, 0, W * 0.52, 1280, 95, 420, 0.44);
  drawVolumetricCone(W, 0, W * 0.48, 1280, 95, 420, 0.44);
  ctx.restore();

  // 3. Subtle Perspective Floor Grid Lines at Bottom (Y = 1580 to 1920)
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 1580, W, H - 1580);
  ctx.clip();

  const horizonY = 1140;
  const vanishX = W / 2;

  // Radial converging perspective lines
  for (let i = -8; i <= 8; i++) {
    const bottomX = vanishX + i * 195;
    const topX = vanishX + (bottomX - vanishX) * ((1580 - horizonY) / (H - horizonY));
    const lineGrad = ctx.createLinearGradient(topX, 1580, bottomX, H);
    lineGrad.addColorStop(0, 'rgba(148, 197, 255, 0)');
    lineGrad.addColorStop(0.35, 'rgba(148, 197, 255, 0.14)');
    lineGrad.addColorStop(1, 'rgba(148, 197, 255, 0.22)');
    ctx.strokeStyle = lineGrad;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(topX, 1580);
    ctx.lineTo(bottomX, H);
    ctx.stroke();
  }

  // Horizontal perspective rows (progressively spaced toward bottom)
  const hRows = [1595, 1625, 1662, 1708, 1764, 1832, 1908];
  hRows.forEach((y, idx) => {
    const alpha = 0.06 + (idx / hRows.length) * 0.14;
    ctx.strokeStyle = `rgba(148, 197, 255, ${alpha})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  });
  ctx.restore();

  // 4. Exact Multi-Tiered Dark-Navy 3D Circular Stage Pedestal (Y = 1180 to 1450)
  if (includePedestal) {
    ctx.save();
    const cx = W / 2;

  // Soft wide stage floor backdrop halo/shadow
  const floorHalo = ctx.createRadialGradient(cx, 1340, 80, cx, 1340, 560);
  floorHalo.addColorStop(0, 'rgba(56, 189, 248, 0.18)');
  floorHalo.addColorStop(0.55, 'rgba(15, 23, 42, 0.55)');
  floorHalo.addColorStop(1, 'rgba(6, 13, 24, 0)');
  ctx.fillStyle = floorHalo;
  ctx.beginPath();
  ctx.ellipse(cx, 1340, 560, 175, 0, 0, Math.PI * 2);
  ctx.fill();

  // --- Tier 3 (Wide Outer Platform Disc: Y ~ 1348, rx=472, ry=118) ---
  const t3Y = 1352;
  const t3Rx = 472;
  const t3Ry = 116;
  const t3Depth = 16;

  // Extruded dark-navy cylinder edge of Tier 3
  const t3SideGrad = ctx.createLinearGradient(cx - t3Rx, t3Y, cx + t3Rx, t3Y);
  t3SideGrad.addColorStop(0, '#040a14');
  t3SideGrad.addColorStop(0.25, '#0e1d36');
  t3SideGrad.addColorStop(0.5, '#162b4d');
  t3SideGrad.addColorStop(0.75, '#0e1d36');
  t3SideGrad.addColorStop(1, '#040a14');
  ctx.fillStyle = t3SideGrad;
  ctx.beginPath();
  ctx.ellipse(cx, t3Y + t3Depth, t3Rx, t3Ry, 0, 0, Math.PI);
  ctx.lineTo(cx - t3Rx, t3Y);
  ctx.ellipse(cx, t3Y, t3Rx, t3Ry, 0, Math.PI, 0, true);
  ctx.closePath();
  ctx.fill();

  // Top face of Tier 3
  const t3TopGrad = ctx.createRadialGradient(cx, t3Y - 12, 40, cx, t3Y, t3Rx);
  t3TopGrad.addColorStop(0, '#12223d');
  t3TopGrad.addColorStop(0.7, '#0a1426');
  t3TopGrad.addColorStop(1, '#060d19');
  ctx.fillStyle = t3TopGrad;
  ctx.beginPath();
  ctx.ellipse(cx, t3Y, t3Rx, t3Ry, 0, 0, Math.PI * 2);
  ctx.fill();

  // Warm amber-orange outer glowing ring on Tier 3
  ctx.save();
  ctx.shadowColor = 'rgba(249, 115, 22, 0.9)';
  ctx.shadowBlur = 16;
  ctx.strokeStyle = '#fb923c';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(cx, t3Y, t3Rx, t3Ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // --- Tier 2 (Middle Stepped Disc: Y ~ 1304, rx=388, ry=96) ---
  const t2Y = 1304;
  const t2Rx = 388;
  const t2Ry = 96;
  const t2Depth = 20;

  const t2SideGrad = ctx.createLinearGradient(cx - t2Rx, t2Y, cx + t2Rx, t2Y);
  t2SideGrad.addColorStop(0, '#050c18');
  t2SideGrad.addColorStop(0.3, '#102240');
  t2SideGrad.addColorStop(0.5, '#19325c');
  t2SideGrad.addColorStop(0.7, '#102240');
  t2SideGrad.addColorStop(1, '#050c18');
  ctx.fillStyle = t2SideGrad;
  ctx.beginPath();
  ctx.ellipse(cx, t2Y + t2Depth, t2Rx, t2Ry, 0, 0, Math.PI);
  ctx.lineTo(cx - t2Rx, t2Y);
  ctx.ellipse(cx, t2Y, t2Rx, t2Ry, 0, Math.PI, 0, true);
  ctx.closePath();
  ctx.fill();

  // Top face of Tier 2
  const t2TopGrad = ctx.createRadialGradient(cx, t2Y - 10, 30, cx, t2Y, t2Rx);
  t2TopGrad.addColorStop(0, '#132645');
  t2TopGrad.addColorStop(0.75, '#0c182d');
  t2TopGrad.addColorStop(1, '#081020');
  ctx.fillStyle = t2TopGrad;
  ctx.beginPath();
  ctx.ellipse(cx, t2Y, t2Rx, t2Ry, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle glowing cyan step ring on Tier 2
  ctx.save();
  ctx.shadowColor = 'rgba(56, 189, 248, 0.85)';
  ctx.shadowBlur = 14;
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(cx, t2Y, t2Rx, t2Ry, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // --- Tier 1 (Upper Hero Pedestal Cylinder: top at Y = 1244, rx=336, ry=84) ---
  const t1Y = 1244;
  const t1Rx = 336;
  const t1Ry = 84;
  const t1Depth = 48;

  // 3D cylindrical side wall of Upper Pedestal
  const t1SideGrad = ctx.createLinearGradient(cx - t1Rx, t1Y, cx + t1Rx, t1Y);
  t1SideGrad.addColorStop(0, '#040914');
  t1SideGrad.addColorStop(0.22, '#0e1e38');
  t1SideGrad.addColorStop(0.42, '#1a3663');
  t1SideGrad.addColorStop(0.62, '#112545');
  t1SideGrad.addColorStop(0.84, '#091529');
  t1SideGrad.addColorStop(1, '#040914');
  ctx.fillStyle = t1SideGrad;
  ctx.beginPath();
  ctx.ellipse(cx, t1Y + t1Depth, t1Rx, t1Ry, 0, 0, Math.PI);
  ctx.lineTo(cx - t1Rx, t1Y);
  ctx.ellipse(cx, t1Y, t1Rx, t1Ry, 0, Math.PI, 0, true);
  ctx.closePath();
  ctx.fill();

  // Double warm amber-orange glowing elliptical rings wrapping around upper tier wall
  const drawAmberWallArc = (yOff: number, lineW: number, alpha: number) => {
    ctx.save();
    ctx.shadowColor = `rgba(249, 115, 22, ${alpha})`;
    ctx.shadowBlur = 18;
    ctx.strokeStyle = `rgba(251, 146, 60, ${alpha})`;
    ctx.lineWidth = lineW;
    ctx.beginPath();
    ctx.ellipse(cx, t1Y + yOff, t1Rx + 1.5, t1Ry + 1, 0, 0.04 * Math.PI, 0.96 * Math.PI);
    ctx.stroke();
    ctx.restore();
  };
  drawAmberWallArc(24, 4.2, 0.95);
  drawAmberWallArc(37, 3.0, 0.82);

  // Glossy dark-navy top surface of Upper Tier (product stands directly on this at Y ≈ 1240)
  const t1TopGrad = ctx.createRadialGradient(cx, t1Y - 12, 20, cx, t1Y, t1Rx);
  t1TopGrad.addColorStop(0, '#132746');
  t1TopGrad.addColorStop(0.65, '#0b172c');
  t1TopGrad.addColorStop(1, '#07101f');
  ctx.fillStyle = t1TopGrad;
  ctx.beginPath();
  ctx.ellipse(cx, t1Y, t1Rx, t1Ry, 0, 0, Math.PI * 2);
  ctx.fill();

  // Glowing Cyan Inner Ring framing the upper stage tier
  ctx.save();
  ctx.shadowColor = 'rgba(56, 189, 248, 0.95)';
  ctx.shadowBlur = 22;
  ctx.strokeStyle = '#7dd3fc';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.ellipse(cx, t1Y, t1Rx - 3, t1Ry - 1.5, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Subtle secondary inner reflection ring
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.24)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.ellipse(cx, t1Y, t1Rx * 0.88, t1Ry * 0.88, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

    ctx.restore();
  }

  staticStageCache.set(key, off);
  return off;
}

/**
 * Renders a single solid 3D cutout hero object standing directly on the upper pedestal (Y ≈ 1240)
 * with contact shadow, cool/warm rim lighting, and gentle 3D perspective float/parallax.
 */
function drawProductHeroOnPedestal(
  ctx: CanvasRenderingContext2D,
  cutout: HTMLCanvasElement | HTMLImageElement | ImageBitmap,
  stageCenterX: number,
  pedestalRestY: number,
  floatOffsetY: number,
  parallaxX: number,
  yawScaleX: number,
  skewY: number,
  alpha: number
) {
  if (alpha <= 0.01) return;

  const { w: srcW, h: srcH } = getSourceDimensions(cutout);
  const maxW = 580;
  const maxH = 690;
  const fitScale = Math.min(maxW / Math.max(1, srcW), maxH / Math.max(1, srcH));
  const drawW = srcW * fitScale;
  const drawH = srcH * fitScale;

  // Bottom of the trimmed cutout rests directly on pedestalRestY (Y ≈ 1240..1260)
  const baseCenterX = stageCenterX + parallaxX;
  const bottomY = pedestalRestY + floatOffsetY;
  const centerY = bottomY - drawH / 2;

  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);

  // 1. Soft dark ambient contact shadow hugging the product base on the pedestal
  const shadowRx = clamp(drawW * 0.42, 120, 260);
  const shadowRy = clamp(shadowRx * 0.23, 28, 60);
  const shadowAlpha = clamp(0.84 - Math.abs(floatOffsetY) * 0.02, 0.55, 0.88);
  const contactGrad = ctx.createRadialGradient(
    baseCenterX,
    pedestalRestY + 2,
    12,
    baseCenterX,
    pedestalRestY + 2,
    shadowRx
  );
  contactGrad.addColorStop(0, `rgba(2, 6, 14, ${shadowAlpha})`);
  contactGrad.addColorStop(0.55, `rgba(4, 9, 20, ${shadowAlpha * 0.55})`);
  contactGrad.addColorStop(1, 'rgba(4, 9, 20, 0)');
  ctx.fillStyle = contactGrad;
  ctx.beginPath();
  ctx.ellipse(baseCenterX, pedestalRestY + 2, shadowRx, shadowRy, 0, 0, Math.PI * 2);
  ctx.fill();

  // 2. Transform for gentle 3D perspective parallax/float motion
  ctx.translate(baseCenterX, centerY);
  ctx.transform(yawScaleX, skewY, 0, 1, 0, 0);

  // 3. Subtle cool (left) and warm (right) rim lighting along outer edges
  const rims = getRimLayers(cutout);
  if (rims) {
    ctx.save();
    ctx.globalAlpha = alpha * 0.48;
    ctx.shadowColor = 'rgba(56, 189, 248, 0.85)';
    ctx.shadowBlur = 16;
    ctx.drawImage(rims.cyanRim, -drawW / 2 - 4, -drawH / 2 - 2, drawW, drawH);

    ctx.shadowColor = 'rgba(253, 186, 116, 0.65)';
    ctx.shadowBlur = 14;
    ctx.drawImage(rims.warmRim, -drawW / 2 + 4, -drawH / 2 - 1, drawW, drawH);
    ctx.restore();
  }

  // 4. Crisp 100% solid product cutout (globalAlpha = 1.0 relative to transition alpha)
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.drawImage(cutout, -drawW / 2, -drawH / 2, drawW, drawH);

  ctx.restore();
}

/**
 * Draws the exact 1080x1920 3D Stage, Volumetric Spotlights, Pedestal, Extracted 3D Product,
 * and Exact Safe-Zone Typography & Pricing Block.
 */
export function render1080x19203dStageScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  product: Product,
  productCutout: HTMLCanvasElement | HTMLImageElement | ImageBitmap | null,
  progressOrOptions: number | StageRenderOptions = 0,
  isCtaScene: boolean = false
) {
  const opts: StageRenderOptions =
    typeof progressOrOptions === 'number'
      ? { progress: progressOrOptions }
      : progressOrOptions || {};

  const W = 1080;
  const H = 1920;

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
  const outroStart = totalDur > 0 ? Math.max(introDuration + 1.0, totalDur - outroDuration) : Number.POSITIVE_INFINITY;
  const hasWebgl = Boolean(opts.webglSession && opts.webglSession.isWebglActive);

  // Mandatory First 2.0 Seconds: 3D Kinetic "www.dbuystore.com" Brand Intro
  if (!isStaticCover && totalDur > 0 && t < introDuration) {
    if (hasWebgl) {
      opts.webglSession!.renderIntroFrame(ctx, W, H, t, t / introDuration);
    } else {
      renderWebsiteIntro(ctx, t / introDuration, W, H);
    }
    ctx.restore();
    return;
  }

  // Mandatory Final 2.8–3.0 Seconds: Branded Social CTA Outro (YouTube/TikTok/Instagram/Facebook + www.dbuystore.com)
  if (!isStaticCover && totalDur > 0 && t >= outroStart) {
    renderWebsiteOutro(ctx, (t - outroStart) / outroDuration, W, H);
    ctx.restore();
    return;
  }

  // 1 & 2 & 3. True Three.js WebGL 3D Stage Showcase OR Isolated Cutout Pedestal Showcase
  if (!isStaticCover && hasWebgl) {
    const bodyDuration = Math.max(1.0, (totalDur > 0 ? outroStart : t + 4.0) - introDuration);
    const bodyElapsed = Math.max(0, t - introDuration);
    const showcaseProgress = clamp(bodyElapsed / bodyDuration, 0, 1);

    opts.webglSession!.renderProductFrame(ctx, W, H, {
      timeSec: bodyElapsed,
      showcaseProgress,
      angleIndex: opts.webglAngleIndex ?? 0,
      nextAngleIndex: opts.webglNextAngleIndex,
      angleBlend: opts.webglAngleBlend,
      focusMode: opts.webglFocusMode || 'orbit_360',
      zoomBoost: opts.webglZoomBoost ?? 0,
    });
  } else {
    // 1. Static Stage Backdrop (Navy gradient, Floor grid, 2 Volumetric Spotlights)
    const staticBackdrop = getOrBuildStaticStageBackdrop(W, H, isStaticCover);
    ctx.drawImage(staticBackdrop, 0, 0, W, H);

    // Subtle animated spotlight beam shimmer during video playback
    if (!isStaticCover) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const breath = 0.04 + Math.sin(t * 1.4) * 0.025;
      const beamShimmer = ctx.createRadialGradient(W / 2, 760, 40, W / 2, 860, 520);
      beamShimmer.addColorStop(0, `rgba(186, 230, 253, ${breath})`);
      beamShimmer.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = beamShimmer;
      ctx.fillRect(0, 0, W, 1360);
      ctx.restore();
    }

    // 2. Soft Floating Dust Particles (animated smoothly during video)
    ctx.save();
    for (let i = 0; i < 42; i++) {
      const seedX = ((i * 197 + 53) % 1000) / 1000;
      const seedY = ((i * 313 + 91) % 1000) / 1000;
      const speed = 14 + (i % 5) * 6;
      const px = ((seedX * W + Math.sin(t * 0.55 + i) * 28 + W) % W);
      const py = 360 + ((seedY * 1240 - (isStaticCover ? 0 : t * speed) + 1240) % 1240);
      const r = i % 7 === 0 ? 4.5 + (i % 3) : 1.5 + (i % 3) * 0.9;
      const pAlpha = i % 7 === 0 ? 0.18 : 0.22 + (i % 4) * 0.08;

      ctx.fillStyle =
        i % 9 === 0
          ? `rgba(253, 186, 116, ${pAlpha})`
          : `rgba(226, 240, 255, ${pAlpha})`;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 3. Isolated 3D Cutout Product Showcase (NEVER flat raw framed image)
    const stageCenterX = W / 2;
    const pedestalRestY = 1258;
    const bodyT = isStaticCover ? 0 : Math.max(0, t - introDuration);
    const floatOffsetY = isStaticCover ? 0 : Math.sin(bodyT * 2.1) * 14;
    const parallaxX = isStaticCover ? 0 : Math.sin(bodyT * 1.1) * 12;
    const yawScaleX = isStaticCover ? 1 : 0.78 + Math.abs(Math.cos(bodyT * 0.9)) * 0.22;
    const skewY = isStaticCover ? 0 : Math.sin(bodyT * 0.9) * 0.032;

    const heroSource = productCutout || opts.rawProductImage;
    const trans = clamp(opts.cutoutTransition ?? 0, 0, 1);
    if (opts.nextCutout && trans > 0.01) {
      drawProductHeroOnPedestal(
        ctx,
        opts.nextCutout,
        stageCenterX,
        pedestalRestY,
        floatOffsetY,
        parallaxX + (1 - trans) * 36,
        yawScaleX,
        skewY,
        trans
      );
      if (heroSource) {
        drawProductHeroOnPedestal(
          ctx,
          heroSource,
          stageCenterX,
          pedestalRestY,
          floatOffsetY,
          parallaxX - trans * 36,
          yawScaleX,
          skewY,
          1 - trans
        );
      }
    } else if (heroSource) {
      drawProductHeroOnPedestal(
        ctx,
        heroSource,
        stageCenterX,
        pedestalRestY,
        floatOffsetY,
        parallaxX,
        yawScaleX,
        skewY,
        1.0
      );
    }
  }

  // 4. Exact Typography & Safe-Zone Coordinates (1080x1920)
  // Top Brand Header (Y = 95): White shopping-bag checkmark icon + bold white "D" + amber-gold "Buy"
  const headerY = 95;
  ctx.save();
  ctx.font = '800 58px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  const dWidth = ctx.measureText('D').width;
  const buyWidth = ctx.measureText('Buy').width;
  const bagSize = 54;
  const bagGap = 14;
  const totalBrandW = bagSize + bagGap + dWidth + buyWidth;
  const brandStartX = W / 2 - totalBrandW / 2;

  drawWhiteCheckShoppingBag(ctx, brandStartX + bagSize / 2, headerY - 3, bagSize);

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('D', brandStartX + bagSize + bagGap, headerY);

  ctx.fillStyle = '#F59E0B';
  ctx.fillText('Buy', brandStartX + bagSize + bagGap + dWidth, headerY);

  // Dynamic category/store tagline directly beneath (Y = 155) — never hardcodes wrong-category slogans
  const dynamicTagline =
    opts.tagline?.trim() || buildDynamicStoreTagline(product.category, product.title);
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(241, 245, 249, 0.92)';
  ctx.font = '600 24px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(dynamicTagline, W / 2, 155);
  ctx.restore();

  // Category Pill (Y = 225): Rounded dark pill with thin amber-gold border
  ctx.save();
  const catText = (opts.categoryPill || 'SHOP NOW').trim().toUpperCase();
  ctx.font = '700 22px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  const catPadX = 34;
  const catW = Math.min(480, ctx.measureText(catText).width + catPadX * 2);
  const catH = 44;
  const catY = 225 - catH / 2;

  ctx.shadowColor = 'rgba(245, 158, 11, 0.35)';
  ctx.shadowBlur = 14;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.beginPath();
  ctx.roundRect(W / 2 - catW / 2, catY, catW, catH, catH / 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.strokeStyle = 'rgba(245, 158, 11, 0.85)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#FBBF24';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(catText, W / 2, 226, catW - 24);
  ctx.restore();

  // Main 2-Line Hook Headline (Y = 310 to 440): Ultra-bold uppercase white condensed sans-serif
  ctx.save();
  const [line1, line2] = buildTwoLineHookHeadline(product, opts.customHeadline);
  const maxHeadW = 940;
  let headFontSize = 84;
  const setHeadFont = (sz: number) => {
    ctx.font = `800 ${sz}px "Barlow Condensed", "Oswald", "Arial Narrow", Impact, Inter, sans-serif`;
  };
  setHeadFont(headFontSize);
  while (
    headFontSize > 56 &&
    (ctx.measureText(line1).width > maxHeadW || ctx.measureText(line2).width > maxHeadW)
  ) {
    headFontSize -= 2;
    setHeadFont(headFontSize);
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(2, 6, 16, 0.85)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(line1, W / 2, 342, maxHeadW);
  if (line2) {
    ctx.fillText(line2, W / 2, 422, maxHeadW);
  }
  ctx.restore();

  // High-Conversion Pricing Block (Y = 1320 to 1560, overlapping front edge of 3D pedestal)
  const priceNum = Number(product.price || 0);
  const origNum = Number(product.origPrice || 0);
  const hasDiscount = origNum > priceNum && priceNum > 0;
  const discountPct = hasDiscount
    ? opts.customBadge?.trim() || `-${Math.round(((origNum - priceNum) / origNum) * 100)}% OFF`
    : '';
  const origPriceStr = hasDiscount ? `$${origNum.toFixed(2)}` : '';
  const salePriceStr = priceNum > 0 ? `$${priceNum.toFixed(2)}` : '$0.00';

  if (hasDiscount) {
    // Row 1 (Y = 1338): Left red rounded badge + Right dark glass original price with sharp diagonal red strikethrough
    const row1Y = 1338;
    const badgeH = 56;
    const gap = 16;

    ctx.save();
    ctx.font = '800 28px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    const discW = Math.max(176, ctx.measureText(discountPct).width + 44);

    ctx.font = '700 30px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    const origW = Math.max(176, ctx.measureText(origPriceStr).width + 48);

    const rowTotalW = discW + gap + origW;
    const leftX = W / 2 - rowTotalW / 2;
    const rightX = leftX + discW + gap;

    // Left red discount badge
    const redGrad = ctx.createLinearGradient(leftX, row1Y - badgeH / 2, leftX, row1Y + badgeH / 2);
    redGrad.addColorStop(0, '#FF5A5F');
    redGrad.addColorStop(1, '#EF4444');
    ctx.shadowColor = 'rgba(239, 68, 68, 0.5)';
    ctx.shadowBlur = 16;
    ctx.fillStyle = redGrad;
    ctx.beginPath();
    ctx.roundRect(leftX, row1Y - badgeH / 2, discW, badgeH, 16);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 28px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(discountPct, leftX + discW / 2, row1Y + 1);

    // Right dark glass badge with original price
    ctx.fillStyle = 'rgba(22, 34, 56, 0.78)';
    ctx.beginPath();
    ctx.roundRect(rightX, row1Y - badgeH / 2, origW, badgeH, 16);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.fillStyle = '#F1F5F9';
    ctx.font = '700 30px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(origPriceStr, rightX + origW / 2, row1Y + 1);

    // Sharp diagonal red strikethrough line across original price
    const textW = ctx.measureText(origPriceStr).width;
    ctx.strokeStyle = '#FF3B30';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(rightX + origW / 2 - textW / 2 - 12, row1Y + 18);
    ctx.lineTo(rightX + origW / 2 + textW / 2 + 12, row1Y - 18);
    ctx.stroke();

    ctx.restore();
  }

  // Row 2 (Y = 1430..1460 inside 1320..1560 block): Massive 96px sale price inside glowing amber-gold glassmorphic pill
  ctx.save();
  const row2Y = hasDiscount ? 1456 : 1430;
  let saleFontSize = 96;
  ctx.font = `900 ${saleFontSize}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
  while (saleFontSize > 64 && ctx.measureText(salePriceStr).width > 680) {
    saleFontSize -= 4;
    ctx.font = `900 ${saleFontSize}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
  }
  const pillW = Math.max(430, ctx.measureText(salePriceStr).width + 110);
  const pillH = 128;

  ctx.shadowColor = 'rgba(251, 191, 36, 0.55)';
  ctx.shadowBlur = 24;
  ctx.fillStyle = 'rgba(15, 24, 42, 0.84)';
  ctx.beginPath();
  ctx.roundRect(W / 2 - pillW / 2, row2Y - pillH / 2, pillW, pillH, 38);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.strokeStyle = '#FBBF24';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(255, 255, 255, 0.25)';
  ctx.shadowBlur = 12;
  ctx.fillText(salePriceStr, W / 2, row2Y + 3);
  ctx.restore();

  // 5. Bottom Footer & YouTube CTA (Y = 1750 to 1860)
  // "Shop Worldwide at www.dbuystore.com" in crisp 36px white text (www.dbuystore.com in bold)
  ctx.save();
  const footerY = 1765;
  const prefixText = 'Shop Worldwide at ';
  const domainText = 'www.dbuystore.com';

  ctx.font = '400 36px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  const prefixW = ctx.measureText(prefixText).width;
  ctx.font = '800 36px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  const domainW = ctx.measureText(domainText).width;

  const totalFooterW = prefixW + domainW;
  const footerStartX = W / 2 - totalFooterW / 2;

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#F1F5F9';
  ctx.font = '400 36px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(prefixText, footerStartX, footerY);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 36px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText(domainText, footerStartX + prefixW, footerY);
  ctx.restore();

  // Directly below (Y = 1815..1825): Red "Subscribe" pill next to "@DbuyStore"
  // Animated pulse strictly in the final 2.5 seconds of the video (or subtle pulse if isCtaScene && !isStaticCover)
  const subY = 1822;
  const inFinal25s =
    !isStaticCover &&
    ((totalDur > 0 && t >= Math.max(0, totalDur - 2.5)) || (totalDur === 0 && isCtaScene));
  const finalPhase =
    totalDur > 0 ? Math.max(0, t - Math.max(0, totalDur - 2.5)) : t;
  const pulseScale = inFinal25s ? 1 + Math.abs(Math.sin(finalPhase * Math.PI * 2.2)) * 0.09 : 1;

  ctx.save();
  ctx.translate(W / 2, subY);
  ctx.scale(pulseScale, pulseScale);

  const subPillW = 152;
  const subPillH = 44;
  ctx.font = '700 24px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  const handleText = '@DbuyStore';
  const handleW = ctx.measureText(handleText).width;
  const ctaGap = 14;
  const ctaTotalW = subPillW + ctaGap + handleW;
  const ctaStartX = -ctaTotalW / 2;

  if (inFinal25s) {
    ctx.shadowColor = 'rgba(239, 68, 68, 0.85)';
    ctx.shadowBlur = 22;
  }
  ctx.fillStyle = '#EF4444';
  ctx.beginPath();
  ctx.roundRect(ctaStartX, -subPillH / 2, subPillW, subPillH, 12);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 24px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Subscribe', ctaStartX + subPillW / 2, 1);

  ctx.fillStyle = '#E2E8F0';
  ctx.font = '600 24px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(handleText, ctaStartX + subPillW + ctaGap, 1);

  ctx.restore();
  ctx.restore();
}
