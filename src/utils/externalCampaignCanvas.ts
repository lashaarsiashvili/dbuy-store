import { Product } from '../types';
import { getProductPricing } from './collageTypes';
import {
  ASPECT_RATIO_MAP,
  BACKGROUND_MAP,
  CompositionConfig,
  CompositionSlotTransform,
  ExternalCampaign,
  SlotRect,
  computeTemplateSlotRects,
  getExportFilename,
  getShortProductTitle,
} from './externalCampaigns';

export interface LoadedRealImage {
  url: string;
  img: HTMLImageElement;
  exportSafe: boolean; // false if loaded without CORS headers (canvas tainted)
}

const imagePromiseCache = new Map<string, Promise<LoadedRealImage | null>>();
const loadedImageCache = new Map<string, LoadedRealImage>();

function isSameOriginUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith('/') && !url.startsWith('//')) return true;
  if (url.startsWith('data:image/')) return true;
  if (typeof window === 'undefined') return false;
  try {
    const parsed = new URL(url, window.location.origin);
    return parsed.origin === window.location.origin;
  } catch {
    return false;
  }
}

function loadSingleImage(src: string, useCors: boolean): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (useCors) {
      img.crossOrigin = 'anonymous';
    }
    img.referrerPolicy = 'no-referrer';
    img.decoding = 'async';
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        resolve(img);
      } else {
        reject(new Error('Empty image dimensions'));
      }
    };
    img.onerror = () => reject(new Error(`Failed to load ${src}`));
    img.src = src;
  });
}

/**
 * Loads a genuine product image for Canvas drawing.
 * Prioritizes CORS-clean loading so high-resolution PNG export works reliably:
 * 1. Same-origin URLs load directly.
 * 2. External HTTPS URLs try direct CORS, then `/api/image-proxy?url=...`.
 * 3. Falls back to preview-only load if CORS proxy is unreachable.
 */
export function loadRealImageForCanvas(rawUrl: string): Promise<LoadedRealImage | null> {
  const url = String(rawUrl || '').trim();
  if (!url) return Promise.resolve(null);

  const cached = loadedImageCache.get(url);
  if (cached) return Promise.resolve(cached);

  const inflight = imagePromiseCache.get(url);
  if (inflight) return inflight;

  const promise = (async (): Promise<LoadedRealImage | null> => {
    // 1. Same-origin or data URI
    if (isSameOriginUrl(url)) {
      try {
        const img = await loadSingleImage(url, false);
        const result: LoadedRealImage = { url, img, exportSafe: true };
        loadedImageCache.set(url, result);
        return result;
      } catch {
        return null;
      }
    }

    // 2. External URL direct CORS attempt (works if R2/CDN returns ACAO header)
    try {
      const img = await loadSingleImage(url, true);
      const result: LoadedRealImage = { url, img, exportSafe: true };
      loadedImageCache.set(url, result);
      return result;
    } catch {
      // Continue to proxy fallback
    }

    // 3. Existing Cloudflare / Express image proxy endpoint (returns ACAO: *)
    if (/^https:\/\//i.test(url)) {
      const proxyUrl = `/api/image-proxy?url=${encodeURIComponent(url)}`;
      try {
        const img = await loadSingleImage(proxyUrl, true);
        const result: LoadedRealImage = { url, img, exportSafe: true };
        loadedImageCache.set(url, result);
        return result;
      } catch {
        // Continue to non-CORS preview fallback
      }
    }

    // 4. Preview-only fallback (keeps UI showing the real product image)
    try {
      const img = await loadSingleImage(url, false);
      const result: LoadedRealImage = { url, img, exportSafe: false };
      loadedImageCache.set(url, result);
      return result;
    } catch {
      return null;
    }
  })().finally(() => {
    imagePromiseCache.delete(url);
  });

  imagePromiseCache.set(url, promise);
  return promise;
}

export function getCachedCanvasImage(url: string): LoadedRealImage | undefined {
  return loadedImageCache.get(String(url || '').trim());
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncateTextToWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (!text) return '';
  if (ctx.measureText(text).width <= maxWidth) return text;
  let result = text;
  while (result.length > 2 && ctx.measureText(`${result}…`).width > maxWidth) {
    result = result.slice(0, -1).trimEnd();
  }
  return `${result}…`;
}

function formatUsdPrice(amount: number): string {
  const n = Number(amount);
  if (!Number.isFinite(n) || n < 0) return '$0.00';
  return `$${n.toFixed(2)}`;
}

export interface RenderCompositionOptions {
  canvas: HTMLCanvasElement;
  composition: CompositionConfig;
  productsById: Map<string, Product>;
  imagesByUrl: Map<string, LoadedRealImage>;
  selectedSlotIndex?: number | null;
  showSelectionOutline?: boolean;
  /** Scales output resolution (1 = full export size e.g. 1080px, 0.5 = fast preview) */
  pixelScale?: number;
}

export interface RenderCompositionResult {
  width: number;
  height: number;
  slotRects: SlotRect[];
  exportSafe: boolean;
}

/**
 * Renders the full composition onto a Canvas element and returns exact slot rects
 * for accurate drag-and-drop hit testing.
 */
export function renderCompositionToCanvas({
  canvas,
  composition,
  productsById,
  imagesByUrl,
  selectedSlotIndex = null,
  showSelectionOutline = false,
  pixelScale = 1,
}: RenderCompositionOptions): RenderCompositionResult {
  const spec = ASPECT_RATIO_MAP[composition.aspectRatio] || ASPECT_RATIO_MAP['1:1'];
  const W = spec.width;
  const H = spec.height;
  const targetW = Math.max(1, Math.round(W * pixelScale));
  const targetH = Math.max(1, Math.round(H * pixelScale));

  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { width: W, height: H, slotRects: [], exportSafe: true };
  }

  ctx.save();
  ctx.scale(pixelScale, pixelScale);

  const bg = BACKGROUND_MAP[composition.backgroundId] || BACKGROUND_MAP['dark-obsidian'];
  const overlays = composition.overlays;
  const slots: CompositionSlotTransform[] = composition.slots.slice(0, 6);

  // 1. Background fill & studio gradient
  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, bg.gradientStops[0]);
  grad.addColorStop(0.55, bg.gradientStops[1]);
  grad.addColorStop(1, bg.gradientStops[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Subtle radial studio illumination (non-distracting, preserves clean luxury aesthetic)
  const glow = ctx.createRadialGradient(W * 0.5, H * 0.38, Math.min(W, H) * 0.05, W * 0.5, H * 0.42, Math.max(W, H) * 0.72);
  if (bg.isLight) {
    glow.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
    glow.addColorStop(1, 'rgba(203, 213, 225, 0.25)');
  } else {
    glow.addColorStop(0, 'rgba(255, 255, 255, 0.11)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0.32)');
  }
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Fine hairline decorative border inside canvas edge when frameId === 'brand-accent'
  if (composition.frameId === 'brand-accent') {
    ctx.save();
    ctx.strokeStyle = bg.isLight ? 'rgba(15, 23, 42, 0.12)' : 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 2;
    drawRoundedRectPath(ctx, 18, 18, W - 36, H - 36, 18);
    ctx.stroke();
    ctx.restore();
  }

  // 2. Compute safe layout zones (top bar for brand/headline, bottom bar for shipping/domain)
  const scaleFactor = Math.min(W, H) / 1080;
  const pad = Math.round(composition.padding * scaleFactor);
  const gap = Math.round(composition.gap * scaleFactor);
  const cornerRadius = Math.round(composition.cornerRadius * scaleFactor);

  const hasTopHeadline = Boolean(overlays.showHeadline && overlays.headlineText.trim());
  const hasTopMeta = overlays.showBrandDomain || overlays.showWorldwideShipping;

  const topHeaderReserve = hasTopHeadline
    ? Math.round(138 * scaleFactor)
    : hasTopMeta
      ? Math.round(68 * scaleFactor)
      : 0;

  const bottomFooterReserve = hasTopMeta && hasTopHeadline
    ? Math.round(64 * scaleFactor)
    : 0;

  const gridArea = {
    x: pad,
    y: pad + topHeaderReserve,
    w: Math.max(100, W - pad * 2),
    h: Math.max(100, H - pad * 2 - topHeaderReserve - bottomFooterReserve),
  };

  // Top Header Row (Brand Domain + Worldwide Shipping or Headline)
  const fontFamily = '"Plus Jakarta Sans", "Inter", system-ui, -apple-system, sans-serif';

  if (hasTopMeta && !hasTopHeadline) {
    const barY = pad + Math.round(28 * scaleFactor);
    if (overlays.showBrandDomain) {
      ctx.save();
      ctx.font = `800 ${Math.round(28 * scaleFactor)}px ${fontFamily}`;
      ctx.fillStyle = bg.textColor;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText('dbuystore.com', pad, barY);
      ctx.restore();
    }
    if (overlays.showWorldwideShipping) {
      const label = 'Worldwide Shipping';
      ctx.save();
      ctx.font = `600 ${Math.round(20 * scaleFactor)}px ${fontFamily}`;
      const metrics = ctx.measureText(label);
      const pillPadX = Math.round(20 * scaleFactor);
      const pillH = Math.round(40 * scaleFactor);
      const pillW = metrics.width + pillPadX * 2;
      const pillX = W - pad - pillW;
      const pillY = barY - pillH / 2;

      drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, pillH / 2);
      ctx.fillStyle = bg.isLight ? 'rgba(15, 23, 42, 0.08)' : 'rgba(255, 255, 255, 0.14)';
      ctx.fill();
      ctx.strokeStyle = bg.isLight ? 'rgba(15, 23, 42, 0.15)' : 'rgba(255, 255, 255, 0.24)';
      ctx.lineWidth = Math.max(1, 1.5 * scaleFactor);
      ctx.stroke();

      ctx.fillStyle = bg.textColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, pillX + pillW / 2, barY + 0.5);
      ctx.restore();
    }
  } else if (hasTopHeadline) {
    // Centered or crisp left headline with compact brand eyebrow
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `700 ${Math.round(19 * scaleFactor)}px ${fontFamily}`;
    ctx.fillStyle = bg.accentColor;
    ctx.fillText(
      overlays.showBrandDomain ? 'DBUY STORE · FEATURED PICKS' : 'FEATURED PICKS',
      pad,
      pad + Math.round(6 * scaleFactor)
    );

    ctx.font = `800 ${Math.round(48 * scaleFactor)}px ${fontFamily}`;
    ctx.fillStyle = bg.textColor;
    const headlineLine = truncateTextToWidth(ctx, overlays.headlineText.trim(), W - pad * 2);
    ctx.fillText(headlineLine, pad, pad + Math.round(42 * scaleFactor));
    ctx.restore();
  }

  // 3. Draw Product Slots
  const slotRects = computeTemplateSlotRects(composition.templateId, slots.length, gridArea, gap);
  let allExportSafe = true;

  if (slots.length === 0) {
    ctx.save();
    drawRoundedRectPath(ctx, gridArea.x, gridArea.y, gridArea.w, gridArea.h, Math.max(16, cornerRadius));
    ctx.strokeStyle = bg.isLight ? 'rgba(15, 23, 42, 0.2)' : 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 2;
    ctx.setLineDash([12, 10]);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.font = `600 ${Math.round(28 * scaleFactor)}px ${fontFamily}`;
    ctx.fillStyle = bg.mutedTextColor;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Select 1 to 6 real catalog products', W / 2, gridArea.y + gridArea.h / 2 - Math.round(16 * scaleFactor));
    ctx.font = `400 ${Math.round(20 * scaleFactor)}px ${fontFamily}`;
    ctx.globalAlpha = 0.8;
    ctx.fillText('Products without real images are automatically excluded', W / 2, gridArea.y + gridArea.h / 2 + Math.round(22 * scaleFactor));
    ctx.restore();
  } else {
    slotRects.forEach((rect, i) => {
      const slot = slots[i];
      if (!slot) return;
      const product = productsById.get(slot.productId);
      const loaded = imagesByUrl.get(slot.imageUrl);
      if (loaded && !loaded.exportSafe) {
        allExportSafe = false;
      }

      const isPolaroid = composition.frameId === 'polaroid';
      const isWhiteFrame = composition.frameId === 'white-frame';
      const isHairline = composition.frameId === 'hairline';
      const isAccentFrame = composition.frameId === 'brand-accent';

      const tileOuterRadius = isPolaroid ? Math.max(6, Math.round(cornerRadius * 0.45)) : cornerRadius;
      const isCompact = rect.w < 340 * scaleFactor || rect.h < 340 * scaleFactor;
      const isMini = rect.w < 230 * scaleFactor || rect.h < 230 * scaleFactor;

      // Subtle card shadow
      if (composition.frameId !== 'none') {
        ctx.save();
        ctx.shadowColor = bg.isLight ? 'rgba(15, 23, 42, 0.14)' : 'rgba(0, 0, 0, 0.42)';
        ctx.shadowBlur = Math.round(24 * scaleFactor);
        ctx.shadowOffsetY = Math.round(10 * scaleFactor);
        drawRoundedRectPath(ctx, rect.x, rect.y, rect.w, rect.h, tileOuterRadius);
        ctx.fillStyle = isPolaroid ? '#FFFFFF' : '#FFFFFF';
        ctx.fill();
        ctx.restore();
      }

      // Inner image viewport (polaroid reserves bottom strip for title/price)
      const frameInset = isPolaroid
        ? Math.round((isCompact ? 10 : 16) * scaleFactor)
        : isWhiteFrame
          ? Math.round((isCompact ? 6 : 10) * scaleFactor)
          : 0;
      const polaroidFooterH = isPolaroid && (overlays.showShortTitle || overlays.showPrice)
        ? Math.round((isMini ? 52 : isCompact ? 68 : 88) * scaleFactor)
        : 0;

      const innerX = rect.x + frameInset;
      const innerY = rect.y + frameInset;
      const innerW = Math.max(20, rect.w - frameInset * 2);
      const innerH = Math.max(20, rect.h - frameInset * 2 - polaroidFooterH);
      const innerRadius = Math.max(0, tileOuterRadius - Math.round(frameInset * 0.4));

      // Clip image container
      ctx.save();
      drawRoundedRectPath(ctx, innerX, innerY, innerW, innerH, innerRadius);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.clip();

      if (loaded?.img) {
        const img = loaded.img;
        const imgAspect = img.naturalWidth / img.naturalHeight;
        const boxAspect = innerW / innerH;
        const imgPadRatio = slot.fit === 'contain' ? (slots.length === 1 ? 0.08 : 0.06) : 0;
        const availW = innerW * (1 - imgPadRatio * 2);
        const availH = innerH * (1 - imgPadRatio * 2);

        let baseDrawW = availW;
        let baseDrawH = availH;
        if (slot.fit === 'cover') {
          if (imgAspect > boxAspect) {
            baseDrawH = innerH;
            baseDrawW = innerH * imgAspect;
          } else {
            baseDrawW = innerW;
            baseDrawH = innerW / imgAspect;
          }
        } else {
          if (imgAspect > availW / availH) {
            baseDrawW = availW;
            baseDrawH = availW / imgAspect;
          } else {
            baseDrawH = availH;
            baseDrawW = availH * imgAspect;
          }
        }

        const drawW = baseDrawW * slot.scale;
        const drawH = baseDrawH * slot.scale;
        const centerX = innerX + innerW / 2 + (slot.offsetX / 100) * (innerW * 0.55);
        const centerY = innerY + innerH / 2 + (slot.offsetY / 100) * (innerH * 0.55);

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, centerX - drawW / 2, centerY - drawH / 2, drawW, drawH);
      } else {
        // Real image loading / missing indicator (never a fake photo)
        ctx.fillStyle = '#F1F5F9';
        ctx.fillRect(innerX, innerY, innerW, innerH);
        ctx.font = `600 ${Math.round(18 * scaleFactor)}px ${fontFamily}`;
        ctx.fillStyle = '#64748B';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Loading image…', innerX + innerW / 2, innerY + innerH / 2);
      }

      // Contrast scrim over image bottom when non-polaroid overlays are active
      const hasBottomOverlay = !isPolaroid && (overlays.showShortTitle || overlays.showPrice);
      if (hasBottomOverlay) {
        const scrimH = Math.min(innerH * 0.48, Math.round((isMini ? 88 : isCompact ? 112 : 148) * scaleFactor));
        const scrim = ctx.createLinearGradient(0, innerY + innerH - scrimH, 0, innerY + innerH);
        scrim.addColorStop(0, 'rgba(2, 6, 23, 0)');
        scrim.addColorStop(0.5, 'rgba(2, 6, 23, 0.58)');
        scrim.addColorStop(1, 'rgba(2, 6, 23, 0.90)');
        ctx.fillStyle = scrim;
        ctx.fillRect(innerX, innerY + innerH - scrimH, innerW, scrimH);
      }

      ctx.restore();

      // Draw border frames
      if (isHairline) {
        ctx.save();
        drawRoundedRectPath(ctx, rect.x, rect.y, rect.w, rect.h, tileOuterRadius);
        ctx.strokeStyle = bg.isLight ? 'rgba(15, 23, 42, 0.16)' : 'rgba(255, 255, 255, 0.25)';
        ctx.lineWidth = Math.max(1.5, 2.5 * scaleFactor);
        ctx.stroke();
        ctx.restore();
      } else if (isAccentFrame) {
        ctx.save();
        drawRoundedRectPath(ctx, rect.x, rect.y, rect.w, rect.h, tileOuterRadius);
        ctx.strokeStyle = bg.accentColor;
        ctx.lineWidth = Math.max(2, 4 * scaleFactor);
        ctx.stroke();
        ctx.restore();
      } else if (isWhiteFrame) {
        ctx.save();
        drawRoundedRectPath(ctx, rect.x, rect.y, rect.w, rect.h, tileOuterRadius);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
        ctx.lineWidth = Math.max(2, 3 * scaleFactor);
        ctx.stroke();
        ctx.restore();
      } else if (isPolaroid) {
        ctx.save();
        drawRoundedRectPath(ctx, rect.x, rect.y, rect.w, rect.h, tileOuterRadius);
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.08)';
        ctx.lineWidth = Math.max(1, 1.5 * scaleFactor);
        ctx.stroke();
        ctx.restore();
      }

      // Real Product Data Overlays
      if (product) {
        const pricing = getProductPricing(product);

        // Discount badge (real % calculated from originalPrice vs price)
        if (overlays.showDiscountBadge && pricing.discountPercent > 0) {
          const badgeText = `-${pricing.discountPercent}%`;
          const badgeFontSize = Math.round((isMini ? 16 : isCompact ? 20 : 26) * scaleFactor);
          ctx.save();
          ctx.font = `800 ${badgeFontSize}px ${fontFamily}`;
          const tw = ctx.measureText(badgeText).width;
          const bPadX = Math.round((isMini ? 10 : 14) * scaleFactor);
          const bH = Math.round((isMini ? 28 : isCompact ? 34 : 44) * scaleFactor);
          const bW = tw + bPadX * 2;
          const bX = innerX + Math.round((isMini ? 10 : 16) * scaleFactor);
          const bY = innerY + Math.round((isMini ? 10 : 16) * scaleFactor);

          drawRoundedRectPath(ctx, bX, bY, bW, bH, Math.round(10 * scaleFactor));
          ctx.fillStyle = '#DC2626';
          ctx.fill();

          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(badgeText, bX + bW / 2, bY + bH / 2 + 0.5);
          ctx.restore();
        }

        // Title & Price block
        const textPadX = Math.round((isMini ? 12 : isCompact ? 16 : 24) * scaleFactor);
        const textMaxW = (isPolaroid ? rect.w : innerW) - textPadX * 2;
        const blockBaseX = (isPolaroid ? rect.x : innerX) + textPadX;

        if (isPolaroid && polaroidFooterH > 0) {
          const footerTop = innerY + innerH;
          const centerLineY = footerTop + polaroidFooterH / 2;
          if (overlays.showShortTitle && overlays.showPrice) {
            const titleFont = Math.round((isMini ? 14 : isCompact ? 17 : 22) * scaleFactor);
            ctx.save();
            ctx.font = `700 ${titleFont}px ${fontFamily}`;
            ctx.fillStyle = '#0F172A';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'top';
            ctx.fillText(
              truncateTextToWidth(ctx, getShortProductTitle(product, isMini ? 20 : 38), textMaxW),
              blockBaseX,
              footerTop + Math.round((isMini ? 8 : 14) * scaleFactor)
            );

            const priceFont = Math.round((isMini ? 18 : isCompact ? 22 : 28) * scaleFactor);
            ctx.font = `800 ${priceFont}px ${fontFamily}`;
            ctx.fillStyle = '#0F172A';
            const priceStr = formatUsdPrice(pricing.price);
            ctx.fillText(priceStr, blockBaseX, footerTop + Math.round((isMini ? 28 : 42) * scaleFactor));

            if (overlays.showOriginalPrice && pricing.originalPrice) {
              const pW = ctx.measureText(priceStr).width;
              const origFont = Math.round((isMini ? 13 : isCompact ? 16 : 20) * scaleFactor);
              ctx.font = `500 ${origFont}px ${fontFamily}`;
              ctx.fillStyle = '#64748B';
              const origStr = formatUsdPrice(pricing.originalPrice);
              const ox = blockBaseX + pW + Math.round(10 * scaleFactor);
              const oy = footerTop + Math.round((isMini ? 32 : 47) * scaleFactor);
              ctx.fillText(origStr, ox, oy);
              const oW = ctx.measureText(origStr).width;
              ctx.strokeStyle = '#64748B';
              ctx.lineWidth = Math.max(1, 1.8 * scaleFactor);
              ctx.beginPath();
              ctx.moveTo(ox, oy + origFont * 0.52);
              ctx.lineTo(ox + oW, oy + origFont * 0.52);
              ctx.stroke();
            }
            ctx.restore();
          } else if (overlays.showPrice) {
            ctx.save();
            ctx.font = `800 ${Math.round((isMini ? 20 : 28) * scaleFactor)}px ${fontFamily}`;
            ctx.fillStyle = '#0F172A';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(formatUsdPrice(pricing.price), blockBaseX, centerLineY);
            ctx.restore();
          } else if (overlays.showShortTitle) {
            ctx.save();
            ctx.font = `700 ${Math.round((isMini ? 15 : 22) * scaleFactor)}px ${fontFamily}`;
            ctx.fillStyle = '#0F172A';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            ctx.fillText(
              truncateTextToWidth(ctx, getShortProductTitle(product, 40), textMaxW),
              blockBaseX,
              centerLineY
            );
            ctx.restore();
          }
        } else if (!isPolaroid && (overlays.showShortTitle || overlays.showPrice)) {
          const bottomMargin = Math.round((isMini ? 12 : isCompact ? 16 : 22) * scaleFactor);
          let cursorY = innerY + innerH - bottomMargin;

          if (overlays.showPrice) {
            const priceFont = Math.round((isMini ? 20 : isCompact ? 26 : 36) * scaleFactor);
            ctx.save();
            ctx.font = `800 ${priceFont}px ${fontFamily}`;
            ctx.fillStyle = '#FFFFFF';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'bottom';
            const priceStr = formatUsdPrice(pricing.price);
            ctx.fillText(priceStr, blockBaseX, cursorY);

            if (overlays.showOriginalPrice && pricing.originalPrice) {
              const pW = ctx.measureText(priceStr).width;
              const origFont = Math.round((isMini ? 14 : isCompact ? 18 : 24) * scaleFactor);
              ctx.font = `500 ${origFont}px ${fontFamily}`;
              ctx.fillStyle = 'rgba(226, 232, 240, 0.85)';
              const origStr = formatUsdPrice(pricing.originalPrice);
              const ox = blockBaseX + pW + Math.round(12 * scaleFactor);
              const oy = cursorY - Math.round(2 * scaleFactor);
              ctx.fillText(origStr, ox, oy);
              const oW = ctx.measureText(origStr).width;
              ctx.strokeStyle = 'rgba(226, 232, 240, 0.85)';
              ctx.lineWidth = Math.max(1, 2 * scaleFactor);
              ctx.beginPath();
              ctx.moveTo(ox, oy - origFont * 0.42);
              ctx.lineTo(ox + oW, oy - origFont * 0.42);
              ctx.stroke();
            }
            ctx.restore();
            cursorY -= Math.round((isMini ? 25 : isCompact ? 32 : 42) * scaleFactor);
          }

          if (overlays.showShortTitle) {
            const titleFont = Math.round((isMini ? 14 : isCompact ? 18 : 24) * scaleFactor);
            ctx.save();
            ctx.font = `600 ${titleFont}px ${fontFamily}`;
            ctx.fillStyle = 'rgba(248, 250, 252, 0.96)';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'bottom';
            const maxChars = isMini ? 20 : isCompact ? 28 : 42;
            ctx.fillText(
              truncateTextToWidth(ctx, getShortProductTitle(product, maxChars), textMaxW),
              blockBaseX,
              cursorY
            );
            ctx.restore();
          }
        }
      }

      // Interactive editor selection ring (never included during PNG export)
      if (showSelectionOutline && selectedSlotIndex === i) {
        ctx.save();
        drawRoundedRectPath(ctx, rect.x, rect.y, rect.w, rect.h, tileOuterRadius);
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = Math.max(3, 5 * scaleFactor);
        ctx.stroke();

        // Corner pill indicator
        const tag = `${i + 1}`;
        const tSize = Math.round(30 * scaleFactor);
        ctx.fillStyle = '#0EA5E9';
        drawRoundedRectPath(
          ctx,
          rect.x + rect.w - tSize - Math.round(10 * scaleFactor),
          rect.y + Math.round(10 * scaleFactor),
          tSize,
          tSize,
          Math.round(8 * scaleFactor)
        );
        ctx.fill();
        ctx.font = `800 ${Math.round(16 * scaleFactor)}px ${fontFamily}`;
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          tag,
          rect.x + rect.w - tSize / 2 - Math.round(10 * scaleFactor),
          rect.y + Math.round(10 * scaleFactor) + tSize / 2 + 0.5
        );
        ctx.restore();
      }
    });
  }

  // 4. Bottom Footer Bar (when headline takes the top zone)
  if (hasTopMeta && hasTopHeadline) {
    const footY = H - pad - Math.round(24 * scaleFactor);
    if (overlays.showBrandDomain) {
      ctx.save();
      ctx.font = `800 ${Math.round(24 * scaleFactor)}px ${fontFamily}`;
      ctx.fillStyle = bg.textColor;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText('dbuystore.com', pad, footY);
      ctx.restore();
    }
    if (overlays.showWorldwideShipping) {
      ctx.save();
      ctx.font = `600 ${Math.round(20 * scaleFactor)}px ${fontFamily}`;
      ctx.fillStyle = bg.mutedTextColor;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'right';
      ctx.fillText('Worldwide Shipping', W - pad, footY);
      ctx.restore();
    }
  }

  ctx.restore();

  return { width: W, height: H, slotRects, exportSafe: allExportSafe };
}

/**
 * Ensures all real product images in a composition are loaded before export/thumbnailing.
 */
export async function preloadCompositionImages(
  composition: CompositionConfig
): Promise<Map<string, LoadedRealImage>> {
  const map = new Map<string, LoadedRealImage>();
  const uniqueUrls = Array.from(
    new Set(composition.slots.map((s) => s.imageUrl.trim()).filter(Boolean))
  );
  await Promise.all(
    uniqueUrls.map(async (url) => {
      const loaded = await loadRealImageForCanvas(url);
      if (loaded) {
        map.set(url, loaded);
      }
    })
  );
  return map;
}

/**
 * Renders the composition at full target social media resolution and triggers PNG download.
 */
export async function exportCampaignCompositionPng(
  campaign: ExternalCampaign,
  products: Product[]
): Promise<{ ok: true; filename: string } | { ok: false; error: string }> {
  const productsById = new Map(products.map((p) => [String(p.id), p]));
  const imagesByUrl = await preloadCompositionImages(campaign.composition);
  const offscreen = document.createElement('canvas');

  const result = renderCompositionToCanvas({
    canvas: offscreen,
    composition: campaign.composition,
    productsById,
    imagesByUrl,
    showSelectionOutline: false,
    pixelScale: 1,
  });

  if (!result.exportSafe) {
    return {
      ok: false,
      error:
        'Browser security blocked exporting a cross-origin product image. Run on Cloudflare Pages with /api/image-proxy active, or use same-origin R2 CORS images.',
    };
  }

  const filename = getExportFilename(campaign);

  return new Promise((resolve) => {
    try {
      offscreen.toBlob((blob) => {
        if (!blob) {
          resolve({ ok: false, error: 'Failed to generate PNG file.' });
          return;
        }
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        resolve({ ok: true, filename });
      }, 'image/png');
    } catch {
      resolve({
        ok: false,
        error: 'PNG export was blocked by cross-origin image headers.',
      });
    }
  });
}

/**
 * Generates a lightweight JPEG preview data URL for storing inside the campaign list card.
 * Never uploaded to R2 or written to D1.
 */
export async function generateCampaignPreviewDataUrl(
  composition: CompositionConfig,
  products: Product[]
): Promise<string | undefined> {
  if (composition.slots.length === 0) return undefined;
  try {
    const productsById = new Map(products.map((p) => [String(p.id), p]));
    const imagesByUrl = await preloadCompositionImages(composition);
    const offscreen = document.createElement('canvas');
    const result = renderCompositionToCanvas({
      canvas: offscreen,
      composition,
      productsById,
      imagesByUrl,
      showSelectionOutline: false,
      pixelScale: 0.36,
    });
    if (!result.exportSafe) return undefined;
    return offscreen.toDataURL('image/jpeg', 0.78);
  } catch {
    return undefined;
  }
}
