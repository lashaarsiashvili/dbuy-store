import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import { renderCommercialAudioMix } from './tiktokVideoGenerator';

export const DBUY_PROMO_DURATION_SEC = 20;
export const DBUY_PROMO_WIDTH = 1080;
export const DBUY_PROMO_HEIGHT = 1920;
export const DBUY_PROMO_FPS = 30;

export const DBUY_REF_PRODUCT_IMAGE_URL =
  '/assets/aistudio/Gemini_Generated_Image_93y2yk93y2yk93y2_d75488a5.jpg';
export const DBUY_REF_ENDCARD_IMAGE_URL =
  '/assets/aistudio/Gemini_Generated_Image_93y2yk93y2yk93y2__1__fe758371.jpg';

export interface DbuyPromoSceneSpec {
  id: string;
  number: string;
  title: string;
  startSec: number;
  endSec: number;
  timeRange: string;
  description: string;
}

export const DBUY_PROMO_SCENES: DbuyPromoSceneSpec[] = [
  {
    id: 'hook',
    number: '01',
    title: 'Bright Hook & Product Reveal',
    startSec: 0,
    endSec: 5,
    timeRange: '00:00–00:05',
    description:
      'Immediate bright royal-blue studio reveal anchored on the floating wireless charging case with smooth camera push-in, cyan rim sweep, and crisp top hook caption.',
  },
  {
    id: 'features',
    number: '02',
    title: 'Key Value & Feature Highlights',
    startSec: 5,
    endSec: 12,
    timeRange: '00:05–00:12',
    description:
      'Three bright, clean visual cuts highlighting the alloy lid & cyan LED indicator, USB-C port & tactile pairing button, and illuminated pedestal stance without dark fades.',
  },
  {
    id: 'offer',
    number: '03',
    title: 'Offer & Store Transition',
    startSec: 12,
    endSec: 16,
    timeRange: '00:12–00:16',
    description:
      'Smooth transition into the official DBuy brand blue palette highlighting the Only $24 value and global online store DBUYStore.com.',
  },
  {
    id: 'endcard',
    number: '04',
    title: 'Final Official End Card',
    startSec: 16,
    endSec: 20,
    timeRange: '00:16–00:20',
    description:
      'Clean hold on the official DBuy end-card layout with subtle breathing glow and crisp legibility for all brand text and call to action.',
  },
];

export interface DbuyPromoAssets {
  productImage: HTMLImageElement;
  endCardImage: HTMLImageElement;
}

export interface DbuyPromoExportProgress {
  stage: 'loading' | 'audio' | 'rendering' | 'encoding' | 'done';
  progressPct: number;
  message: string;
  detail?: string;
}

export interface DbuyPromoExportResult {
  file: File;
  blobUrl: string;
  durationSec: number;
  width: number;
  height: number;
  encoderUsed: 'webcodecs-mp4' | 'mediarecorder-fallback';
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeOutCubic(tInput: number): number {
  const t = clamp(tInput, 0, 1);
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutCubic(tInput: number): number {
  const t = clamp(tInput, 0, 1);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function easeOutQuart(tInput: number): number {
  const t = clamp(tInput, 0, 1);
  return 1 - Math.pow(1 - t, 4);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        resolve(img);
      } else {
        reject(new Error(`Image loaded with zero dimensions: ${src}`));
      }
    };
    img.onerror = () => reject(new Error(`Failed to load reference image: ${src}`));
    img.src = src;
  });
}

export async function loadDbuyPromoAssets(): Promise<DbuyPromoAssets> {
  const [productImage, endCardImage] = await Promise.all([
    loadImage(DBUY_REF_PRODUCT_IMAGE_URL),
    loadImage(DBUY_REF_ENDCARD_IMAGE_URL),
  ]);
  return { productImage, endCardImage };
}

/**
 * Draws an image cover-fitted to a 1080x1920 stage with focal zoom & pan offset.
 */
function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  stageW: number,
  stageH: number,
  zoom: number,
  focusX = 0.5,
  focusY = 0.5,
  offsetX = 0,
  offsetY = 0,
  alpha = 1
) {
  if (alpha <= 0.002) return;
  const imgW = img.naturalWidth || 1080;
  const imgH = img.naturalHeight || 1920;
  const baseScale = Math.max(stageW / imgW, stageH / imgH);
  const scale = baseScale * zoom;
  const drawW = imgW * scale;
  const drawH = imgH * scale;

  const dx = stageW * 0.5 - drawW * focusX + offsetX;
  const dy = stageH * 0.5 - drawH * focusY + offsetY;

  ctx.save();
  ctx.globalAlpha = clamp(alpha, 0, 1);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, dx, dy, drawW, drawH);
  ctx.restore();
}

/**
 * Bright cobalt-blue studio ambient glow & floating cyan light motes.
 * Guarantees every middle scene stays crisp, bright, and high-contrast.
 */
function drawBrightBlueRimParticles(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  t: number,
  intensity = 1
) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  const topGlow = ctx.createRadialGradient(W * 0.5, H * 0.34, 20, W * 0.5, H * 0.42, 680);
  topGlow.addColorStop(0, `rgba(56, 189, 248, ${0.18 * intensity})`);
  topGlow.addColorStop(0.5, `rgba(37, 99, 235, ${0.10 * intensity})`);
  topGlow.addColorStop(1, 'rgba(37, 99, 235, 0)');
  ctx.fillStyle = topGlow;
  ctx.fillRect(0, 0, W, H);

  for (let i = 0; i < 18; i++) {
    const seed = i * 1.731;
    const xBase = ((Math.sin(seed * 12.7) * 0.5 + 0.5) * 0.8 + 0.1) * W;
    const speed = 28 + (i % 5) * 11;
    const yBase = ((H * 0.82 - ((t * speed + i * 95) % (H * 0.56))) + H * 0.56) % (H * 0.56) + H * 0.24;
    const driftX = Math.sin(t * 1.4 + seed) * 18;
    const radius = 2.2 + (i % 4) * 1.3;
    const alpha = (0.32 + 0.28 * Math.sin(t * 2.6 + seed * 3)) * intensity;

    const grad = ctx.createRadialGradient(xBase + driftX, yBase, 0, xBase + driftX, yBase, radius * 3.4);
    grad.addColorStop(0, `rgba(224, 242, 254, ${alpha})`);
    grad.addColorStop(0.5, `rgba(56, 189, 248, ${alpha * 0.55})`);
    grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(xBase + driftX, yBase, radius * 3.4, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

/**
 * Diagonal luminous specular sweep across the product showcase (bright additive light, never dark).
 */
function drawBrightLightSweep(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  sweepProgress: number,
  strength = 0.26
) {
  const p = clamp(sweepProgress, 0, 1);
  if (p <= 0.001 || p >= 0.999) return;

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const cx = lerp(-W * 0.4, W * 1.4, easeInOutCubic(p));
  const cy = H * 0.52;

  ctx.translate(cx, cy);
  ctx.rotate(-Math.PI / 5);
  const grad = ctx.createLinearGradient(-220, 0, 220, 0);
  grad.addColorStop(0, 'rgba(56, 189, 248, 0)');
  grad.addColorStop(0.45, `rgba(186, 230, 253, ${strength * 0.65})`);
  grad.addColorStop(0.5, `rgba(255, 255, 255, ${strength})`);
  grad.addColorStop(0.55, `rgba(186, 230, 253, ${strength * 0.65})`);
  grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(-220, -H, 440, H * 2);
  ctx.restore();
}

/**
 * Bright light-flash transition band between cuts (never dips to dark/black).
 */
function drawBrightCutFlash(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  cutElapsedSec: number
) {
  if (cutElapsedSec < 0 || cutElapsedSec > 0.28) return;
  const p = cutElapsedSec / 0.28;
  const alpha = (1 - p) * (1 - p) * 0.42;
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const flash = ctx.createRadialGradient(W * 0.5, H * 0.5, 40, W * 0.5, H * 0.5, 900);
  flash.addColorStop(0, `rgba(224, 242, 254, ${alpha})`);
  flash.addColorStop(0.55, `rgba(56, 189, 248, ${alpha * 0.6})`);
  flash.addColorStop(1, 'rgba(37, 99, 235, 0)');
  ctx.fillStyle = flash;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

/**
 * Clean high-contrast top caption placed strictly in the bright open top blue zone.
 */
function drawTopHookCaption(
  ctx: CanvasRenderingContext2D,
  W: number,
  kicker: string,
  line1: string,
  line2: string,
  enterProgress: number,
  exitAlpha = 1
) {
  const ease = easeOutQuart(enterProgress);
  const alpha = clamp(ease * exitAlpha, 0, 1);
  if (alpha <= 0.01) return;

  const slideY = (1 - ease) * 24;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';

  // Subtle unboxed kicker text
  ctx.fillStyle = 'rgba(186, 230, 253, 0.96)';
  ctx.font = '700 24px "Plus Jakarta Sans", "Outfit", sans-serif';
  ctx.shadowColor = 'rgba(3, 25, 78, 0.55)';
  ctx.shadowBlur = 12;
  ctx.fillText(kicker.toUpperCase(), W / 2, 215 + slideY);

  // Crisp 2-line display headline
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 78px "Outfit", "Plus Jakarta Sans", sans-serif';
  ctx.shadowColor = 'rgba(2, 20, 66, 0.52)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 6;
  ctx.fillText(line1, W / 2, 266 + slideY);
  if (line2) {
    ctx.fillStyle = '#E0F2FE';
    ctx.fillText(line2, W / 2, 356 + slideY);
  }
  ctx.restore();
}

/**
 * Clean bottom feature bar sitting comfortably above the 15% mobile bottom safe zone (y <= 1560).
 */
function drawFeatureCalloutFooter(
  ctx: CanvasRenderingContext2D,
  W: number,
  label: string,
  sublabel: string,
  enterProgress: number,
  exitAlpha = 1
) {
  const ease = easeOutCubic(enterProgress);
  const alpha = clamp(ease * exitAlpha, 0, 1);
  if (alpha <= 0.01) return;

  const yOffset = (1 - ease) * 20;
  const cy = 1480 + yOffset;
  const boxW = 790;
  const boxH = 124;

  ctx.save();
  ctx.globalAlpha = alpha;

  // Bright glassmorphic cobalt card
  const bg = ctx.createLinearGradient(W / 2 - boxW / 2, cy - boxH / 2, W / 2 + boxW / 2, cy + boxH / 2);
  bg.addColorStop(0, 'rgba(14, 72, 185, 0.72)');
  bg.addColorStop(1, 'rgba(6, 44, 130, 0.80)');
  ctx.fillStyle = bg;
  ctx.shadowColor = 'rgba(2, 18, 60, 0.45)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  ctx.beginPath();
  ctx.roundRect(W / 2 - boxW / 2, cy - boxH / 2, boxW, boxH, 28);
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.strokeStyle = 'rgba(125, 211, 252, 0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 36px "Outfit", "Plus Jakarta Sans", sans-serif';
  ctx.fillText(label, W / 2, cy - 18);

  ctx.fillStyle = '#BAE6FD';
  ctx.font = '600 25px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(sublabel, W / 2, cy + 24);

  ctx.restore();
}

/**
 * Renders a single 1080x1920 frame at exact timestamp timeSec (0.00 to 20.00).
 * Guaranteed bright at t=0.00s, clean blue studio atmosphere throughout,
 * and ends cleanly on the exact second reference end-card layout.
 */
export function renderDbuyPromoFrame(
  ctx: CanvasRenderingContext2D,
  assets: DbuyPromoAssets,
  timeSec: number,
  width = DBUY_PROMO_WIDTH,
  height = DBUY_PROMO_HEIGHT
) {
  const t = clamp(timeSec, 0, DBUY_PROMO_DURATION_SEC);
  const W = DBUY_PROMO_WIDTH;
  const H = DBUY_PROMO_HEIGHT;

  ctx.save();
  if (width !== W || height !== H) {
    ctx.scale(width / W, height / H);
  }

  // Always start with bright royal-blue base fill so zero dark edge artifacts can ever appear
  const baseBlue = ctx.createLinearGradient(0, 0, 0, H);
  baseBlue.addColorStop(0, '#073B9E');
  baseBlue.addColorStop(0.5, '#0B53C8');
  baseBlue.addColorStop(1, '#062F86');
  ctx.fillStyle = baseBlue;
  ctx.fillRect(0, 0, W, H);

  // ==========================================================================
  // SCENE 1: 00:00 – 00:05 (Bright Hook & Product Reveal)
  // Immediate 100% illuminated reveal — ZERO dark/black frames!
  // ==========================================================================
  if (t < 5.0) {
    const p = t / 5.0;
    const zoom = lerp(1.03, 1.16, easeInOutCubic(p));
    const floatY = Math.sin(t * 1.9) * 10;

    drawCoverImage(ctx, assets.productImage, W, H, zoom, 0.5, 0.54, 0, floatY, 1);
    drawBrightBlueRimParticles(ctx, W, H, t, 1.0);

    // Dual diagonal bright specular sweeps
    if (t >= 0.4 && t <= 2.3) {
      drawBrightLightSweep(ctx, W, H, (t - 0.4) / 1.9, 0.25);
    } else if (t >= 2.8 && t <= 4.6) {
      drawBrightLightSweep(ctx, W, H, (t - 2.8) / 1.8, 0.22);
    }

    // Immediate visible hook caption right at 00:00 (bright & sharp from frame 0)
    const captionEnter = clamp(0.45 + t * 1.1, 0, 1);
    const captionExit = t > 4.55 ? 1 - (t - 4.55) / 0.45 : 1;
    drawTopHookCaption(
      ctx,
      W,
      'DBUY STORE · EVERYDAY TECH',
      'SLEEK SOUND.',
      'BUILT FOR YOU.',
      captionEnter,
      captionExit
    );

    ctx.restore();
    return;
  }

  // ==========================================================================
  // SCENE 2: 00:05 – 00:12 (Key Value & Feature Highlights — 3 Bright Cuts)
  // Consistent bright rim lighting & clean blue studio atmosphere, NO dark fades.
  // ==========================================================================
  if (t >= 5.0 && t < 12.0) {
    if (t < 7.3) {
      // Cut 2A (5.0s – 7.3s): Macro close-up on metallic lid & cyan LED strip
      const localT = t - 5.0;
      const p = localT / 2.3;
      const zoom = lerp(1.62, 1.78, easeOutCubic(p));
      const panX = lerp(-24, 18, easeInOutCubic(p));
      const panY = lerp(30, -10, easeInOutCubic(p));

      drawCoverImage(ctx, assets.productImage, W, H, zoom, 0.51, 0.48, panX, panY, 1);
      drawBrightBlueRimParticles(ctx, W, H, t, 1.05);
      drawBrightLightSweep(ctx, W, H, p, 0.26);
      drawBrightCutFlash(ctx, W, H, localT);

      const exitAlpha = localT > 2.0 ? 1 - (localT - 2.0) / 0.3 : 1;
      drawTopHookCaption(
        ctx,
        W,
        '01 · STUDIO CRAFTSMANSHIP',
        'METALLIC ALLOY.',
        'CYAN LED GLOW.',
        clamp(localT * 3.2, 0, 1),
        exitAlpha
      );
      drawFeatureCalloutFooter(
        ctx,
        W,
        'Precision Contour & Light Bar',
        'High-visibility battery & pairing status at a glance',
        clamp(localT * 3.2, 0, 1),
        exitAlpha
      );
    } else if (t < 9.6) {
      // Cut 2B (7.3s – 9.6s): Angled USB-C port & side pairing button detail
      const localT = t - 7.3;
      const p = localT / 2.3;
      const zoom = lerp(1.58, 1.72, easeOutCubic(p));
      const panX = lerp(36, -22, easeInOutCubic(p));
      const panY = lerp(-18, 22, easeInOutCubic(p));

      drawCoverImage(ctx, assets.productImage, W, H, zoom, 0.56, 0.59, panX, panY, 1);
      drawBrightBlueRimParticles(ctx, W, H, t, 1.05);
      drawBrightLightSweep(ctx, W, H, p, 0.24);
      drawBrightCutFlash(ctx, W, H, localT);

      const exitAlpha = localT > 2.0 ? 1 - (localT - 2.0) / 0.3 : 1;
      drawTopHookCaption(
        ctx,
        W,
        '02 · EVERYDAY PRACTICALITY',
        'USB-C FAST POWER.',
        'ONE-TAP SYNC.',
        clamp(localT * 3.2, 0, 1),
        exitAlpha
      );
      drawFeatureCalloutFooter(
        ctx,
        W,
        'Pocket-Ready Everyday Carry',
        'Tactile side control & universal USB-C charging',
        clamp(localT * 3.2, 0, 1),
        exitAlpha
      );
    } else {
      // Cut 2C (9.6s – 12.0s): Bright studio pedestal hero pull-back
      const localT = t - 9.6;
      const p = localT / 2.4;
      const zoom = lerp(1.36, 1.06, easeOutCubic(p));
      const floatY = Math.sin(t * 2.2) * 8;

      drawCoverImage(ctx, assets.productImage, W, H, zoom, 0.5, 0.54, 0, floatY, 1);
      drawBrightBlueRimParticles(ctx, W, H, t, 1.1);
      drawBrightLightSweep(ctx, W, H, p, 0.24);
      drawBrightCutFlash(ctx, W, H, localT);

      const exitAlpha = localT > 2.05 ? 1 - (localT - 2.05) / 0.35 : 1;
      drawTopHookCaption(
        ctx,
        W,
        '03 · DESIGNED TO MOVE',
        'BRIGHT CLARITY.',
        'ZERO BULK.',
        clamp(localT * 3.2, 0, 1),
        exitAlpha
      );
      drawFeatureCalloutFooter(
        ctx,
        W,
        'Sleek Studio Silhouette',
        'Built for commutes, workouts, and focused work',
        clamp(localT * 3.2, 0, 1),
        exitAlpha
      );
    }

    ctx.restore();
    return;
  }

  // ==========================================================================
  // SCENE 3: 00:12 – 00:16 (Offer & Store Transition)
  // Smooth bright transition toward brand blue palette highlighting $24 & DBUYStore.com
  // ==========================================================================
  if (t >= 12.0 && t < 16.0) {
    const localT = t - 12.0;
    const p = localT / 4.0;

    // Cross-blend cleanly from bright product showcase into deep brand blue palette (no dark dip)
    const endCardBlend = localT > 2.4 ? easeInOutCubic((localT - 2.4) / 1.6) : 0;

    const prodZoom = lerp(1.06, 0.94, easeOutCubic(p));
    const prodOffsetY = lerp(0, -140, easeInOutCubic(clamp(localT / 2.8, 0, 1)));
    drawCoverImage(ctx, assets.productImage, W, H, prodZoom, 0.5, 0.52, 0, prodOffsetY, 1 - endCardBlend);

    // Subtle rich brand blue overlay gradient rising gently during offer reveal
    ctx.save();
    const offerGrad = ctx.createLinearGradient(0, H * 0.45, 0, H);
    offerGrad.addColorStop(0, 'rgba(6, 36, 102, 0)');
    offerGrad.addColorStop(0.45, `rgba(6, 30, 88, ${0.58 * (1 - endCardBlend)})`);
    offerGrad.addColorStop(1, `rgba(4, 18, 56, ${0.88 * (1 - endCardBlend)})`);
    ctx.fillStyle = offerGrad;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    drawBrightBlueRimParticles(ctx, W, H, t, 0.85 * (1 - endCardBlend));

    // Blend in the second reference end-card cleanly from 14.4s to 16.0s
    if (endCardBlend > 0.002) {
      const endZoom = lerp(1.05, 1.0, endCardBlend);
      drawCoverImage(ctx, assets.endCardImage, W, H, endZoom, 0.5, 0.5, 0, 0, endCardBlend);
    }

    // Scene 3 Offer Overlay (fades out cleanly as the actual end card takes over)
    const overlayAlpha =
      clamp(localT / 0.45, 0, 1) * (localT > 2.35 ? 1 - clamp((localT - 2.35) / 0.85, 0, 1) : 1);

    if (overlayAlpha > 0.01) {
      ctx.save();
      ctx.globalAlpha = overlayAlpha;
      const rise = (1 - easeOutCubic(clamp(localT / 0.65, 0, 1))) * 28;

      // Top clean brand header
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = '#BAE6FD';
      ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('OFFICIAL ONLINE STORE', W / 2, 220 + rise);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 66px "Outfit", "Plus Jakarta Sans", sans-serif';
      ctx.shadowColor = 'rgba(2, 18, 60, 0.5)';
      ctx.shadowBlur = 20;
      ctx.fillText('Tech for a Better You', W / 2, 265 + rise);
      ctx.shadowBlur = 0;

      // Only $24 capsule matching exact end-card yellow-on-navy aesthetic
      const pillW = 356;
      const pillH = 92;
      const pillY = 1235 + rise;
      ctx.fillStyle = 'rgba(13, 35, 84, 0.88)';
      ctx.beginPath();
      ctx.roundRect(W / 2 - pillW / 2, pillY - pillH / 2, pillW, pillH, 22);
      ctx.fill();
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FACC15';
      ctx.font = '800 48px "Outfit", "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Only $24', W / 2, pillY + 2);

      // Glowing DBUYStore.com CTA bar matching end-card cyan-blue gradient
      const ctaW = 810;
      const ctaH = 114;
      const ctaY = 1388 + rise;
      const ctaGrad = ctx.createLinearGradient(W / 2 - ctaW / 2, ctaY, W / 2 + ctaW / 2, ctaY);
      ctaGrad.addColorStop(0, '#1D4ED8');
      ctaGrad.addColorStop(0.5, '#38BDF8');
      ctaGrad.addColorStop(1, '#0EA5E9');

      ctx.shadowColor = 'rgba(56, 189, 248, 0.45)';
      ctx.shadowBlur = 32;
      ctx.fillStyle = ctaGrad;
      ctx.beginPath();
      ctx.roundRect(W / 2 - ctaW / 2, ctaY - ctaH / 2, ctaW, ctaH, ctaH / 2);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.strokeStyle = 'rgba(224, 242, 254, 0.55)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 38px "Outfit", "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Shop Now at DBUYStore.com', W / 2, ctaY + 2);

      ctx.fillStyle = '#CBD5E1';
      ctx.font = '700 22px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('GLOBAL ONLINE STORE · FAST DISPATCH', W / 2, ctaY + 94);

      ctx.restore();
    }

    ctx.restore();
    return;
  }

  // ==========================================================================
  // SCENE 4: 00:16 – 00:20 (Final Official End Card)
  // Holds cleanly on the second attached reference image layout with subtle glow.
  // ==========================================================================
  const endT = t - 16.0;
  const endP = endT / 4.0;

  // Draw the second attached end-card image pixel-sharp at 1080x1920
  drawCoverImage(ctx, assets.endCardImage, W, H, 1.0, 0.5, 0.5, 0, 0, 1);

  // Subtle breathing radial light glow behind the shopping bag checkmark icon (y = 33.5%)
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  const breath = 0.5 + 0.5 * Math.sin(endT * Math.PI * 0.9);
  const bagGlow = ctx.createRadialGradient(W * 0.5, H * 0.34, 24, W * 0.5, H * 0.34, 420);
  bagGlow.addColorStop(0, `rgba(56, 189, 248, ${0.14 + breath * 0.1})`);
  bagGlow.addColorStop(0.55, `rgba(37, 99, 235, ${0.07 + breath * 0.05})`);
  bagGlow.addColorStop(1, 'rgba(37, 99, 235, 0)');
  ctx.fillStyle = bagGlow;
  ctx.fillRect(0, 0, W, H);

  // Gentle single specular shimmer passing across the CTA button area (16.8s–18.4s)
  if (endT >= 0.8 && endT <= 2.4) {
    const sheenP = (endT - 0.8) / 1.6;
    const sx = lerp(120, 960, easeInOutCubic(sheenP));
    const btnY = H * 0.661;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(128, btnY - 62, W - 256, 124, 62);
    ctx.clip();
    const sheen = ctx.createLinearGradient(sx - 120, btnY - 60, sx + 120, btnY + 60);
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0)');
    sheen.addColorStop(0.5, 'rgba(255, 255, 255, 0.24)');
    sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(128, btnY - 62, W - 256, 124);
    ctx.restore();
  }

  // Subtle ambient sparkle halo around button at end hold
  const ctaGlow = ctx.createRadialGradient(
    W * 0.5,
    H * 0.66,
    40,
    W * 0.5,
    H * 0.66,
    460
  );
  ctaGlow.addColorStop(0, `rgba(56, 189, 248, ${0.06 + 0.06 * Math.sin(endP * Math.PI)})`);
  ctaGlow.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = ctaGlow;
  ctx.fillRect(0, H * 0.5, W, H * 0.35);
  ctx.restore();

  ctx.restore();
}

async function encodeDbuyPromoWithWebCodecsMp4(
  canvas: HTMLCanvasElement,
  audioBuffer: AudioBuffer,
  drawFrameAt: (timeSec: number) => void,
  onProgress?: (progress: DbuyPromoExportProgress) => void
): Promise<Blob> {
  const VideoEncoderCtor = (window as any).VideoEncoder;
  const VideoFrameCtor = (window as any).VideoFrame;
  const AudioEncoderCtor = (window as any).AudioEncoder;
  const AudioDataCtor = (window as any).AudioData;

  if (!VideoEncoderCtor || !VideoFrameCtor) {
    throw new Error('WebCodecs VideoEncoder unavailable');
  }

  const codecs = ['avc1.640028', 'avc1.4d0028', 'avc1.420028', 'avc1.42001f'];
  let chosenCodec: string | null = null;
  for (const codec of codecs) {
    try {
      const support = await VideoEncoderCtor.isConfigSupported({
        codec,
        width: DBUY_PROMO_WIDTH,
        height: DBUY_PROMO_HEIGHT,
        bitrate: 6_000_000,
        framerate: DBUY_PROMO_FPS,
      });
      if (support?.supported) {
        chosenCodec = codec;
        break;
      }
    } catch {
      // Try next codec profile
    }
  }

  if (!chosenCodec) {
    throw new Error('No supported H.264 codec found for WebCodecs');
  }

  const sampleRate = audioBuffer.sampleRate;
  const channels = Math.min(2, audioBuffer.numberOfChannels || 2);
  let canEncodeAac = false;
  if (AudioEncoderCtor && AudioDataCtor) {
    try {
      const aacSupport = await AudioEncoderCtor.isConfigSupported({
        codec: 'mp4a.40.2',
        sampleRate,
        numberOfChannels: channels,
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
    video: { codec: 'avc', width: DBUY_PROMO_WIDTH, height: DBUY_PROMO_HEIGHT },
    ...(canEncodeAac
      ? { audio: { codec: 'aac', sampleRate, numberOfChannels: channels } }
      : {}),
    fastStart: 'in-memory',
  });

  let videoErr: Error | null = null;
  const videoEncoder = new VideoEncoderCtor({
    output: (chunk: any, meta: any) => muxer.addVideoChunk(chunk, meta),
    error: (err: any) => {
      videoErr = err instanceof Error ? err : new Error(String(err));
    },
  });

  videoEncoder.configure({
    codec: chosenCodec,
    width: DBUY_PROMO_WIDTH,
    height: DBUY_PROMO_HEIGHT,
    bitrate: 6_000_000,
    framerate: DBUY_PROMO_FPS,
    avc: { format: 'avc' },
  });

  const totalFrames = Math.round(DBUY_PROMO_DURATION_SEC * DBUY_PROMO_FPS);
  const frameDurationUs = Math.round(1_000_000 / DBUY_PROMO_FPS);

  for (let i = 0; i < totalFrames; i++) {
    if (videoErr) throw videoErr;
    const t = i / DBUY_PROMO_FPS;
    drawFrameAt(t);

    const frame = new VideoFrameCtor(canvas, {
      timestamp: i * frameDurationUs,
      duration: frameDurationUs,
    });
    videoEncoder.encode(frame, { keyFrame: i % (DBUY_PROMO_FPS * 2) === 0 });
    frame.close();

    if (i % 10 === 0) {
      while (videoEncoder.encodeQueueSize > 10) {
        await new Promise((r) => setTimeout(r, 8));
      }
      const pct = Math.round(25 + (i / totalFrames) * 60);
      onProgress?.({
        stage: 'rendering',
        progressPct: pct,
        message: 'Rendering 1080×1920 vertical frames...',
        detail: `Frame ${i + 1} of ${totalFrames} (${t.toFixed(1)}s / ${DBUY_PROMO_DURATION_SEC}s)`,
      });
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  await videoEncoder.flush();
  videoEncoder.close();
  if (videoErr) throw videoErr;

  if (canEncodeAac) {
    onProgress?.({
      stage: 'encoding',
      progressPct: 90,
      message: 'Encoding studio audio track...',
    });

    let audioErr: Error | null = null;
    const audioEncoder = new AudioEncoderCtor({
      output: (chunk: any, meta: any) => muxer.addAudioChunk(chunk, meta),
      error: (err: any) => {
        audioErr = err instanceof Error ? err : new Error(String(err));
      },
    });

    audioEncoder.configure({
      codec: 'mp4a.40.2',
      sampleRate,
      numberOfChannels: channels,
      bitrate: 128_000,
    });

    const left = audioBuffer.getChannelData(0);
    const right = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : left;
    const chunkFrames = 1024;
    const totalSamples = audioBuffer.length;

    for (let offset = 0; offset < totalSamples; offset += chunkFrames) {
      if (audioErr) throw audioErr;
      const count = Math.min(chunkFrames, totalSamples - offset);
      const planar = new Float32Array(count * channels);
      planar.set(left.subarray(offset, offset + count), 0);
      if (channels > 1) {
        planar.set(right.subarray(offset, offset + count), count);
      }

      const audioData = new AudioDataCtor({
        format: 'f32-planar',
        sampleRate,
        numberOfFrames: count,
        numberOfChannels: channels,
        timestamp: Math.round((offset / sampleRate) * 1_000_000),
        data: planar,
      });
      audioEncoder.encode(audioData);
      audioData.close();
    }

    await audioEncoder.flush();
    audioEncoder.close();
    if (audioErr) throw audioErr;
  }

  onProgress?.({
    stage: 'encoding',
    progressPct: 96,
    message: 'Finalizing MP4 container...',
  });
  muxer.finalize();
  return new Blob([target.buffer], { type: 'video/mp4' });
}

async function encodeDbuyPromoWithMediaRecorder(
  canvas: HTMLCanvasElement,
  audioBuffer: AudioBuffer,
  drawFrameAt: (timeSec: number) => void,
  onProgress?: (progress: DbuyPromoExportProgress) => void
): Promise<Blob> {
  const stream = canvas.captureStream(DBUY_PROMO_FPS);
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  let audioCtx: AudioContext | null = null;

  try {
    if (AudioCtx) {
      audioCtx = new AudioCtx({ sampleRate: audioBuffer.sampleRate });
      const dest = audioCtx.createMediaStreamDestination();
      const src = audioCtx.createBufferSource();
      src.buffer = audioBuffer;
      src.connect(dest);
      dest.stream.getAudioTracks().forEach((track) => stream.addTrack(track));
      src.start();
    }
  } catch {
    // Proceed silently if audio stream attach fails
  }

  const mimeCandidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm',
  ];
  const chosenMime =
    mimeCandidates.find(
      (m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)
    ) || 'video/webm';

  const recorder = new MediaRecorder(stream, {
    mimeType: chosenMime,
    videoBitsPerSecond: 5_500_000,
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

  recorder.start(250);

  const startMs = performance.now();
  await new Promise<void>((resolve) => {
    const tick = () => {
      const elapsedSec = (performance.now() - startMs) / 1000;
      if (elapsedSec >= DBUY_PROMO_DURATION_SEC) {
        drawFrameAt(DBUY_PROMO_DURATION_SEC);
        resolve();
        return;
      }
      drawFrameAt(elapsedSec);
      const pct = Math.round(25 + (elapsedSec / DBUY_PROMO_DURATION_SEC) * 70);
      onProgress?.({
        stage: 'rendering',
        progressPct: pct,
        message: 'Recording 9:16 promo video...',
        detail: `${elapsedSec.toFixed(1)}s / ${DBUY_PROMO_DURATION_SEC.toFixed(1)}s`,
      });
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
 * Generates and packages the full 20-second 9:16 (1080x1920) DBuy Store promo video MP4.
 */
export async function exportDbuyReferencePromoMp4(
  onProgress?: (progress: DbuyPromoExportProgress) => void
): Promise<DbuyPromoExportResult> {
  onProgress?.({
    stage: 'loading',
    progressPct: 8,
    message: 'Loading reference visual anchors...',
  });

  const assets = await loadDbuyPromoAssets();

  onProgress?.({
    stage: 'audio',
    progressPct: 18,
    message: 'Synthesizing upbeat tech studio soundtrack...',
  });

  const { audioBuffer } = await renderCommercialAudioMix({
    musicMood: 'upbeat_tech',
    requestedDurationSec: DBUY_PROMO_DURATION_SEC,
    exactDurationSec: DBUY_PROMO_DURATION_SEC,
    voiceStartOffsetSec: 0,
  });

  const canvas = document.createElement('canvas');
  canvas.width = DBUY_PROMO_WIDTH;
  canvas.height = DBUY_PROMO_HEIGHT;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context for promo export.');
  }

  const drawFrameAt = (timeSec: number) => {
    renderDbuyPromoFrame(ctx, assets, timeSec, DBUY_PROMO_WIDTH, DBUY_PROMO_HEIGHT);
  };

  let blob: Blob;
  let encoderUsed: 'webcodecs-mp4' | 'mediarecorder-fallback' = 'webcodecs-mp4';

  try {
    blob = await encodeDbuyPromoWithWebCodecsMp4(canvas, audioBuffer, drawFrameAt, onProgress);
  } catch {
    encoderUsed = 'mediarecorder-fallback';
    blob = await encodeDbuyPromoWithMediaRecorder(canvas, audioBuffer, drawFrameAt, onProgress);
  }

  const ext = blob.type.includes('webm') ? 'webm' : 'mp4';
  const file = new File([blob], `dbuy-store-promo-9x16.${ext}`, {
    type: blob.type || 'video/mp4',
  });
  const blobUrl = URL.createObjectURL(blob);

  onProgress?.({
    stage: 'done',
    progressPct: 100,
    message: '9:16 Promo Video ready for download',
    detail: `${(file.size / (1024 * 1024)).toFixed(2)} MB · 1080×1920`,
  });

  return {
    file,
    blobUrl,
    durationSec: DBUY_PROMO_DURATION_SEC,
    width: DBUY_PROMO_WIDTH,
    height: DBUY_PROMO_HEIGHT,
    encoderUsed,
  };
}
