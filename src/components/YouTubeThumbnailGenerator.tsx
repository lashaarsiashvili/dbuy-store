import React, { useState, useEffect, useRef } from 'react';
import { Product } from '../types';
import { useStore } from '../context/StoreContext';
import { Sparkles, Download, RefreshCw, Check, Image as ImageIcon } from 'lucide-react';
import { CachedImage } from './CachedImage';
import {
  buildTwoLineHookHeadline,
  extractProductCutout,
  isPlaceholderOrInvalidImageUrl,
  render1080x19203dStageScene,
} from '../utils/product3dStageRenderer';
import { DBUY_SHORTS_ENGINE_CONFIG } from '../utils/videoPromptOptimizer';


export interface GeneratedCoverResult {
  dataUrl: string;
  headline: string;
  subheadline: string;
  badge: string;
  modelUsed: string;
  aspectRatio: '9:16' | '16:9';
}

interface YouTubeThumbnailGeneratorProps {
  initialProduct?: Product | null;
  embeddedProduct?: Product | null;
  onCoverGenerated?: (result: GeneratedCoverResult) => void;
}

function resolveProxySafeUrl(rawUrl: string): string {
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

async function loadCorsSafeProductBitmap(imageUrl?: string): Promise<ImageBitmap | HTMLImageElement | null> {
  const safeUrl = resolveProxySafeUrl(imageUrl || '');
  if (!safeUrl) return null;

  try {
    const imgRes = await fetch(safeUrl, { mode: 'cors' });
    if (imgRes.ok) {
      const blob = await imgRes.blob();
      if (typeof createImageBitmap === 'function') {
        return await createImageBitmap(blob);
      }
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('FileReader error'));
        reader.readAsDataURL(blob);
      });
      if (dataUrl) {
        return await new Promise<HTMLImageElement | null>((resolve) => {
          const img = new Image();
          img.onload = () => resolve(img.naturalWidth > 0 ? img : null);
          img.onerror = () => resolve(null);
          img.src = dataUrl;
        });
      }
    }
  } catch {
    // Fall through to direct Image
  }

  return await new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 9000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img.naturalWidth > 0 ? img : null);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = safeUrl;
  });
}

function drawOutlinedHeadlineLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  fillColor: string,
  strokeWidth: number
) {
  ctx.save();
  ctx.strokeStyle = '#020617';
  ctx.lineWidth = strokeWidth;
  ctx.lineJoin = 'round';
  ctx.strokeText(text, x, y);

  ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
  ctx.shadowBlur = 18;
  ctx.fillStyle = fillColor;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawCyanGlobeIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number
) {
  ctx.save();
  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = Math.max(2.5, radius * 0.14);
  ctx.shadowColor = 'rgba(56, 189, 248, 0.65)';
  ctx.shadowBlur = 14;

  // Outer circle
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();

  // Meridian ellipse
  ctx.beginPath();
  ctx.ellipse(cx, cy, radius * 0.48, radius, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Equator & latitude arcs
  ctx.beginPath();
  ctx.moveTo(cx - radius, cy);
  ctx.lineTo(cx + radius, cy);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx - radius * 0.86, cy - radius * 0.45);
  ctx.lineTo(cx + radius * 0.86, cy - radius * 0.45);
  ctx.moveTo(cx - radius * 0.86, cy + radius * 0.45);
  ctx.lineTo(cx + radius * 0.86, cy + radius * 0.45);
  ctx.stroke();

  ctx.restore();
}

export async function renderHighCtrProductCover(params: {
  product: Product;
  aspectRatio: '9:16' | '16:9';
  customHeadline?: string;
  customBadge?: string;
  skipAiPlan?: boolean;
  canvas?: HTMLCanvasElement | null;
}): Promise<GeneratedCoverResult> {
  const { product, aspectRatio } = params;
  const p = Number(product.price || 0);
  const op = Number(product.origPrice || 0);
  const defaultBadge =
    op > p && p > 0 ? `-${Math.round(((op - p) / op) * 100)}% OFF` : '-30% OFF';

  let geminiHeadline = (params.customHeadline || '').trim();
  let geminiSub = product.title.slice(0, 36);
  let geminiBadge = (params.customBadge || defaultBadge).trim();
  let modelUsed = 'Gemini 2.5 Pro';

  if (!params.skipAiPlan) {
    try {
      const res = await fetch('/api/youtube-video/thumbnail-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ product }),
      });
      const data = await res.json().catch(() => ({}));
      if (data?.success) {
        if (data.headline && !params.customHeadline) geminiHeadline = String(data.headline).toUpperCase();
        if (data.subheadline) geminiSub = String(data.subheadline).toUpperCase();
        if (data.badge && !params.customBadge) geminiBadge = String(data.badge).toUpperCase();
        if (data.modelUsed) {
          modelUsed =
            data.modelUsed === 'gemini-2.5-pro'
              ? 'Gemini 2.5 Pro'
              : data.modelUsed === 'gemini-2.5-flash'
              ? 'Gemini 2.5 Flash'
              : 'Gemini 2.5 Pro';
        }
      }
    } catch (err) {
      console.warn('Gemini thumbnail plan fallback used:', err);
    }
  }

  if (!geminiHeadline) {
    geminiHeadline = 'GAME CHANGER!';
  }

  const canvas = params.canvas || document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize high-res Cover Canvas context.');
  }

  const isLandscape = aspectRatio === '16:9';
  const width = isLandscape ? 1280 : 1080;
  const height = isLandscape ? 720 : 1920;
  canvas.width = width;
  canvas.height = height;

  if (typeof document !== 'undefined' && (document as any).fonts?.ready) {
    await Promise.race([
      (document as any).fonts.ready,
      new Promise((r) => setTimeout(r, 800)),
    ]);
  }

  const imageUrl = [product.image, ...(product.images || [])].find(
    (u) => Boolean(u) && !isPlaceholderOrInvalidImageUrl(u)
  );
  if (!imageUrl) {
    throw new Error('Original product image is missing. Cannot render cover without a product photo.');
  }
  const productImg = await loadCorsSafeProductBitmap(imageUrl);
  if (!productImg) {
    throw new Error('Could not load the original product image. No placeholder image was inserted.');
  }

  const cleanCutout = await extractProductCutout(productImg, {
    stripBackgroundAndText: DBUY_SHORTS_ENGINE_CONFIG.visualRules.stripSourceTextAndWatermarks,
  });

  if (!isLandscape) {
    const resolvedInputHeadline =
      params.customHeadline || (!params.skipAiPlan && geminiHeadline !== 'GAME CHANGER!' ? geminiHeadline : undefined);
    const [h1, h2] = buildTwoLineHookHeadline(product, resolvedInputHeadline);
    const resolvedHeadline = h2 ? `${h1} / ${h2}` : h1;
    const hasDiscount = op > p && p > 0;
    const resolvedBadge = hasDiscount
      ? (params.customBadge || `-${Math.round(((op - p) / op) * 100)}% OFF`).trim()
      : '';

    render1080x19203dStageScene(
      ctx,
      width,
      height,
      product,
      cleanCutout || productImg,
      {
        progress: 0.5,
        isStaticCover: true,
        customHeadline: resolvedInputHeadline,
        customSubheadline: !params.skipAiPlan ? geminiSub : undefined,
        customBadge: params.customBadge,
        subtitleText: product.features?.[0] || '',
        rawProductImage: productImg,
      },
      true
    );
    const dataUrl = canvas.toDataURL('image/png', 1.0);
    return {
      dataUrl,
      headline: resolvedHeadline,
      subheadline: geminiSub,
      badge: resolvedBadge,
      modelUsed: 'DBuy Purple 3D Studio Engine',
      aspectRatio,
    };
  }

  // 1. Cohesive Vibrant Purple & Violet Studio Cyclorama (for 16:9 landscape)
  const pal = DBUY_SHORTS_ENGINE_CONFIG.purpleStudioPalette;
  const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
  bgGrad.addColorStop(0, pal.bgTop);
  bgGrad.addColorStop(0.56, pal.bgMid);
  bgGrad.addColorStop(1, pal.bgFloor);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  const heroCenterX = width * 0.72;
  const heroCenterY = height * 0.45;
  const podiumY = height * 0.76;

  // Volumetric overhead purple spotlight beam behind hero product
  ctx.save();
  const beamGrad = ctx.createLinearGradient(heroCenterX, 0, heroCenterX, height * 0.85);
  beamGrad.addColorStop(0, 'rgba(233, 213, 255, 0.30)');
  beamGrad.addColorStop(0.65, 'rgba(167, 139, 250, 0.14)');
  beamGrad.addColorStop(1, 'rgba(15, 5, 36, 0)');
  ctx.fillStyle = beamGrad;
  ctx.beginPath();
  ctx.moveTo(heroCenterX - 110, 0);
  ctx.lineTo(heroCenterX + 110, 0);
  ctx.lineTo(heroCenterX + 340, height * 0.85);
  ctx.lineTo(heroCenterX - 340, height * 0.85);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Soft studio bokeh particles
  ctx.save();
  for (let i = 0; i < 24; i++) {
    const px = ((i * 197 + 41) % (width - 80)) + 40;
    const py = ((i * 131 + 29) % (height - 80)) + 40;
    const pr = 2 + (i % 4) * 1.4;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(243, 232, 255, 0.25)' : 'rgba(250, 204, 21, 0.18)';
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Concentric neon-violet floor rings + glowing silver-and-white circular 3D pedestal
  ctx.save();
  [275, 225].forEach((ringR, idx) => {
    ctx.strokeStyle = idx === 0 ? 'rgba(167, 139, 250, 0.35)' : 'rgba(216, 180, 254, 0.68)';
    ctx.lineWidth = idx === 0 ? 2 : 3;
    ctx.beginPath();
    ctx.ellipse(heroCenterX, podiumY + 26, ringR, ringR * 0.22, 0, 0, Math.PI * 2);
    ctx.stroke();
  });

  const pedRX = 205;
  const pedRY = 42;
  const pedH = 38;
  const sideGrad = ctx.createLinearGradient(heroCenterX - pedRX, podiumY, heroCenterX + pedRX, podiumY);
  sideGrad.addColorStop(0, '#4C1D95');
  sideGrad.addColorStop(0.3, '#E2E8F0');
  sideGrad.addColorStop(0.55, '#FFFFFF');
  sideGrad.addColorStop(0.85, '#94A3B8');
  sideGrad.addColorStop(1, '#3B0764');
  ctx.fillStyle = sideGrad;
  ctx.beginPath();
  ctx.ellipse(heroCenterX, podiumY + pedH, pedRX, pedRY, 0, 0, Math.PI);
  ctx.lineTo(heroCenterX - pedRX, podiumY);
  ctx.ellipse(heroCenterX, podiumY, pedRX, pedRY, 0, Math.PI, 0, true);
  ctx.closePath();
  ctx.fill();

  const topGrad = ctx.createRadialGradient(heroCenterX, podiumY - 4, 12, heroCenterX, podiumY, pedRX);
  topGrad.addColorStop(0, '#FFFFFF');
  topGrad.addColorStop(0.65, '#F5F3FF');
  topGrad.addColorStop(1, '#C4B5FD');
  ctx.fillStyle = topGrad;
  ctx.beginPath();
  ctx.ellipse(heroCenterX, podiumY, pedRX, pedRY, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();


  // 3. Draw Cleanly Extracted Floating 3D Product over Glowing Circular Podium
  const renderSource = cleanCutout || productImg;
  const natW = 'naturalWidth' in renderSource ? renderSource.naturalWidth : renderSource.width;
  const natH = 'naturalHeight' in renderSource ? renderSource.naturalHeight : renderSource.height;
  const targetBoxW = width * 0.36;
  const targetBoxH = height * 0.56;
  const scale = Math.min(targetBoxW / Math.max(1, natW), targetBoxH / Math.max(1, natH));
  const drawW = natW * scale;
  const drawH = natH * scale;
  const drawX = heroCenterX - drawW / 2;
  const drawY = podiumY - 22 - drawH;

  // Grounding contact shadow on pedestal top
  ctx.save();
  const shadowGrad = ctx.createRadialGradient(heroCenterX, podiumY - 6, 8, heroCenterX, podiumY - 6, drawW * 0.42);
  shadowGrad.addColorStop(0, 'rgba(15, 5, 36, 0.55)');
  shadowGrad.addColorStop(1, 'rgba(15, 5, 36, 0)');
  ctx.fillStyle = shadowGrad;
  ctx.beginPath();
  ctx.ellipse(heroCenterX, podiumY - 6, drawW * 0.42, 18, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.shadowColor = 'rgba(167, 139, 250, 0.58)';
  ctx.shadowBlur = 34;
  ctx.shadowOffsetY = 12;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(renderSource, drawX, drawY, drawW, drawH);
  ctx.restore();

  // 4. Top Center Sleek DBuy Badge (Strictly outside right 18% overlay)
  ctx.save();
  const badgeW = isLandscape ? 164 : 186;
  const badgeH = isLandscape ? 44 : 52;
  const badgeX = isLandscape ? 64 : Math.min((width - badgeW) / 2, width * 0.80 - badgeW);
  const badgeY = isLandscape ? 40 : 48;

  const dbuyGrad = ctx.createLinearGradient(badgeX, badgeY, badgeX + badgeW, badgeY + badgeH);
  dbuyGrad.addColorStop(0, '#0066FF');
  dbuyGrad.addColorStop(1, '#0D92FF');
  ctx.shadowColor = 'rgba(13, 146, 255, 0.55)';
  ctx.shadowBlur = 18;
  ctx.fillStyle = dbuyGrad;
  ctx.beginPath();
  ctx.roundRect(badgeX, badgeY, badgeW, badgeH, 16);
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.font = `900 ${isLandscape ? 22 : 26}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('DBuy', badgeX + badgeW / 2, badgeY + badgeH / 2 + 1);
  ctx.restore();

  // 5. Upper-Third Massive Bold White-and-Yellow Uppercase Hook Headline (Strict Safe Zones)
  ctx.save();
  const textX = isLandscape ? 64 : 56;
  let textY = isLandscape ? 128 : 142;
  const maxTextW = isLandscape ? 580 : 790; // Keeps right edge <= 846 (< 885 right 18% margin)
  const headFontSize = isLandscape ? 64 : 84;
  ctx.font = `900 ${headFontSize}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  const words = geminiHeadline.toUpperCase().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let currentLine = '';
  for (const word of words) {
    const testLine = currentLine ? `${currentLine} ${word}` : word;
    if (ctx.measureText(testLine).width > maxTextW && currentLine) {
      lines.push(currentLine);
      currentLine = word;
    } else {
      currentLine = testLine;
    }
  }
  if (currentLine) lines.push(currentLine);

  const lineStep = isLandscape ? 72 : 94;
  lines.slice(0, 3).forEach((line, idx) => {
    const isAccent = idx === lines.slice(0, 3).length - 1;
    drawOutlinedHeadlineLine(
      ctx,
      line,
      textX,
      textY + idx * lineStep,
      isAccent ? '#FACC15' : '#FFFFFF',
      isLandscape ? 10 : 14
    );
  });
  ctx.restore();

  // 6. Lower-Middle Safe Zone: Glassmorphic Price Pill + DBUYSTORE.COM Branding
  // Strictly ABOVE bottom 25% (y < 1440 on 9:16) and LEFT of right 18% (x < 885 on 9:16)
  ctx.save();
  const pillX = isLandscape ? 64 : 48;
  const pillW = isLandscape ? 630 : 806; // Right edge = 854 < 885!
  const pillH = isLandscape ? 78 : 106;
  const pillY = isLandscape ? 430 : 1068; // Bottom = 1174

  ctx.fillStyle = 'rgba(10, 15, 28, 0.92)';
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
  ctx.lineWidth = isLandscape ? 2.5 : 3.5;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = 28;
  ctx.beginPath();
  ctx.roundRect(pillX, pillY, pillW, pillH, pillH / 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.stroke();

  const hasOrigDiscount = op > p && p > 0;
  const origPriceStr = hasOrigDiscount ? `$${op.toFixed(0)}` : '';
  const salePriceStr = p > 0 ? `$${p.toFixed(Number.isInteger(p) ? 0 : 2)}` : '$99';

  const midY = pillY + pillH / 2;
  let cursorX = pillX + (isLandscape ? 24 : 32);

  // Struck-through gray original price ONLY (NO "WAS" or "NOW" words!)
  if (origPriceStr) {
    ctx.font = `700 ${isLandscape ? 26 : 34}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.fillStyle = '#94A3B8';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(origPriceStr, cursorX, midY);

    const origW = ctx.measureText(origPriceStr).width;
    ctx.strokeStyle = '#EF4444';
    ctx.lineWidth = isLandscape ? 3 : 4;
    ctx.beginPath();
    ctx.moveTo(cursorX - 4, midY);
    ctx.lineTo(cursorX + origW + 4, midY);
    ctx.stroke();

    cursorX += origW + (isLandscape ? 16 : 22);
  }

  // Larger bold neon-green sale price (NO "WAS" or "NOW" words!)
  ctx.font = `900 ${isLandscape ? 38 : 50}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
  ctx.fillStyle = '#4ADE80';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(salePriceStr, cursorX, midY);
  const saleW = ctx.measureText(salePriceStr).width;
  cursorX += saleW + (isLandscape ? 16 : 22);

  // Red discount badge (auto-sized inside remaining pill space)
  ctx.font = `900 ${isLandscape ? 18 : 23}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
  const discTextW = ctx.measureText(geminiBadge).width;
  const discBoxW = Math.min(isLandscape ? 140 : 185, discTextW + (isLandscape ? 26 : 36));
  const discBoxH = isLandscape ? 46 : 64;

  ctx.fillStyle = '#EF4444';
  ctx.beginPath();
  ctx.roundRect(cursorX, midY - discBoxH / 2, discBoxW, discBoxH, 16);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.fillText(geminiBadge, cursorX + discBoxW / 2, midY + 1, discBoxW - 12);
  cursorX += discBoxW + (isLandscape ? 12 : 16);

  // Gold 5.0 ★ Rating Pill (fits cleanly inside pill right edge)
  const remainingW = pillX + pillW - 18 - cursorX;
  const ratingW = Math.min(isLandscape ? 105 : 130, Math.max(82, remainingW));
  if (remainingW >= 78) {
    ctx.fillStyle = 'rgba(250, 204, 21, 0.16)';
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(cursorX, midY - discBoxH / 2, ratingW, discBoxH, 16);
    ctx.fill();
    ctx.stroke();

    ctx.font = `900 ${isLandscape ? 18 : 23}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
    ctx.fillStyle = '#FACC15';
    ctx.textAlign = 'center';
    ctx.fillText('5.0 ★', cursorX + ratingW / 2, midY + 1);
  }
  ctx.restore();

  // 7. Directly below Price Pill: Yellow "SHOP NOW 👉" + Cyan Globe Icon + Glowing "DBUYSTORE.COM"
  // (All y <= 1400 on 9:16 so bottom 25% [y >= 1440] is completely clear!)
  ctx.save();
  const ctaX = isLandscape ? 64 : 56;
  const shopTagY = isLandscape ? 548 : 1212;
  ctx.font = `900 ${isLandscape ? 24 : 30}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
  ctx.fillStyle = '#FACC15';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('SHOP NOW 👉', ctaX, shopTagY);

  const globeRadius = isLandscape ? 18 : 24;
  const siteY = isLandscape ? 604 : 1292;
  drawCyanGlobeIcon(ctx, ctaX + globeRadius, siteY, globeRadius);

  const domainX = ctaX + globeRadius * 2 + (isLandscape ? 14 : 18);
  const brandGrad = ctx.createLinearGradient(domainX, siteY - 24, domainX + 520, siteY + 24);
  brandGrad.addColorStop(0, '#FFFFFF');
  brandGrad.addColorStop(0.55, '#E0F2FE');
  brandGrad.addColorStop(1, '#38BDF8');

  ctx.shadowColor = 'rgba(56, 189, 248, 0.55)';
  ctx.shadowBlur = 18;
  ctx.fillStyle = brandGrad;
  ctx.font = `900 ${isLandscape ? 42 : 54}px Inter, -apple-system, BlinkMacSystemFont, sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.fillText('DBUYSTORE.COM', domainX, siteY + 2, isLandscape ? 560 : 730);
  ctx.restore();

  const dataUrl = canvas.toDataURL('image/png', 1.0);
  return {
    dataUrl,
    headline: geminiHeadline,
    subheadline: geminiSub,
    badge: geminiBadge,
    modelUsed,
    aspectRatio,
  };
}

export const YouTubeThumbnailGenerator: React.FC<YouTubeThumbnailGeneratorProps> = ({
  initialProduct,
  embeddedProduct,
  onCoverGenerated,
}) => {
  const { products, addToast } = useStore();
  const activeFixedProduct = embeddedProduct ?? initialProduct ?? null;
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(
    activeFixedProduct || products[0] || null
  );
  const [aspectRatio, setAspectRatio] = useState<'9:16' | '16:9'>('9:16');
  const [isGenerating, setIsGenerating] = useState(false);
  const [headline, setHeadline] = useState('GAME CHANGER!');
  const [discountBadge, setDiscountBadge] = useState('-30% OFF');
  const [modelUsed, setModelUsed] = useState('Gemini 2.5 Pro');
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (embeddedProduct) {
      setSelectedProduct(embeddedProduct);
    } else if (!selectedProduct && products.length > 0) {
      setSelectedProduct(products[0]);
    }
  }, [embeddedProduct?.id, products]);

  useEffect(() => {
    if (selectedProduct) {
      const p = Number(selectedProduct.price || 0);
      const op = Number(selectedProduct.origPrice || 0);
      if (op > p && p > 0) {
        setDiscountBadge(`-${Math.round(((op - p) / op) * 100)}% OFF`);
      } else {
        setDiscountBadge('');
      }
      const [h1, h2] = buildTwoLineHookHeadline(selectedProduct);
      setHeadline(h2 ? `${h1} / ${h2}` : h1);
    }
  }, [selectedProduct?.id]);

  const generateCoverCanvas = async (options?: {
    useCustomHeadline?: boolean;
    skipAiPlan?: boolean;
  }) => {
    if (!selectedProduct) return;
    setIsGenerating(true);

    try {
      const res = await renderHighCtrProductCover({
        product: selectedProduct,
        aspectRatio,
        customHeadline: options?.useCustomHeadline ? headline : undefined,
        customBadge: options?.useCustomHeadline ? discountBadge : undefined,
        skipAiPlan: options?.skipAiPlan,
        canvas: canvasRef.current,
      });

      setHeadline(res.headline);
      setDiscountBadge(res.badge);
      setModelUsed(res.modelUsed);
      setPreviewImageUrl(res.dataUrl);
      onCoverGenerated?.(res);
    } catch (err: any) {
      console.error('Thumbnail generation error:', err);
      addToast(err?.message || 'Failed to generate cover', 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  useEffect(() => {
    if (selectedProduct) {
      generateCoverCanvas({ skipAiPlan: aspectRatio === '9:16' });
    }
  }, [selectedProduct?.id, aspectRatio]);

  return (
    <div className="space-y-4 text-slate-100">
      {/* Header Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-slate-950 p-4 sm:p-5 border border-slate-800 shadow-xl">
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start space-x-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600/20 border border-blue-500/30 flex items-center justify-center shrink-0">
              <ImageIcon className="w-5 h-5 text-blue-400" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-white tracking-tight flex items-center gap-2 flex-wrap">
                <span>High-CTR Cover / Thumbnail Generator</span>
                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/30">
                  {modelUsed}
                </span>
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                1080×1920 Purple 3D Spotlight Studio Cover or 16:9 YouTube (1280×720).
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800 shrink-0">
            <button
              type="button"
              onClick={() => setAspectRatio('9:16')}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-black transition cursor-pointer ${
                aspectRatio === '9:16' ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              9:16 Shorts (1080×1920)
            </button>
            <button
              type="button"
              onClick={() => setAspectRatio('16:9')}
              className={`px-3 py-1.5 rounded-lg text-[11px] font-black transition cursor-pointer ${
                aspectRatio === '16:9' ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              16:9 YouTube (1280×720)
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Column: Controls */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 shadow-lg space-y-4">
            {!embeddedProduct && (
              <>
                <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center justify-between">
                  <span>Select Product</span>
                  <span className="text-[11px] text-slate-400">{products.length} available</span>
                </h3>
                <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1 border border-slate-800/80 rounded-xl p-1.5 bg-slate-950/60">
                  {products.map((p) => {
                    const isSelected = selectedProduct?.id === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setSelectedProduct(p)}
                        className={`w-full text-left p-2 rounded-xl transition flex items-center space-x-2.5 cursor-pointer ${
                          isSelected
                            ? 'bg-blue-600/20 border border-blue-500/50 text-white'
                            : 'hover:bg-slate-800/60 border border-transparent text-slate-300'
                        }`}
                      >
                        <div className="w-9 h-9 rounded-lg bg-slate-800 overflow-hidden shrink-0 border border-slate-700/60 flex items-center justify-center">
                          {p.image ? (
                            <CachedImage src={p.image} alt={p.title} className="w-full h-full object-cover" />
                          ) : (
                            <ImageIcon className="w-4 h-4 text-slate-500" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="text-xs font-bold truncate">{p.title}</div>
                          <div className="text-[10px] text-emerald-400 font-bold">${Number(p.price).toFixed(2)}</div>
                        </div>
                        {isSelected && (
                          <div className="w-5 h-5 rounded-full bg-blue-500 flex items-center justify-center shrink-0">
                            <Check className="w-3 h-3 text-slate-950" />
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  Curiosity-Gap Hook Headline (2–3 words)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={headline}
                    onChange={(e) => setHeadline(e.target.value)}
                    className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white uppercase font-bold focus:outline-none focus:border-blue-500"
                  />
                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() => generateCoverCanvas({ useCustomHeadline: true, skipAiPlan: true })}
                    className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 cursor-pointer shrink-0"
                  >
                    Apply
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">Discount Badge</label>
                  <input
                    type="text"
                    value={discountBadge}
                    onChange={(e) => setDiscountBadge(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white font-bold focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1">Sale Price ($)</label>
                  <input
                    type="text"
                    value={selectedProduct?.price ?? ''}
                    readOnly
                    className="w-full bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2 text-xs text-emerald-400 font-mono font-bold"
                  />
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={() => generateCoverCanvas()}
                  disabled={isGenerating || !selectedProduct}
                  className="w-full py-3 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-black text-xs flex items-center justify-center space-x-2 transition shadow-lg shadow-blue-950/40 cursor-pointer disabled:opacity-60"
                >
                  {isGenerating ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Generating Hook & Cover...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4 text-yellow-300" />
                      <span>Regenerate Hook</span>
                    </>
                  )}
                </button>

                {previewImageUrl && (
                  <a
                    href={previewImageUrl}
                    download={`dbuy-cover-${selectedProduct?.id || 'thumbnail'}-${aspectRatio.replace(':', 'x')}.png`}
                    className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center justify-center space-x-2 transition shadow-lg shadow-emerald-950/40 text-center cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download Cover (HD PNG)</span>
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Live Safe-Zone Preview */}
        <div className="lg:col-span-7">
          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 shadow-lg space-y-3">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center justify-between">
              <span>Cover Preview</span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                {aspectRatio === '9:16' ? '1080×1920 Studio Stage' : '1280×720 HD'}
              </span>
            </h3>

            <canvas
              ref={canvasRef}
              width={aspectRatio === '16:9' ? 1280 : 1080}
              height={aspectRatio === '16:9' ? 720 : 1920}
              className="hidden"
            />

            <div
              className={`relative mx-auto rounded-2xl overflow-hidden border border-slate-800 shadow-2xl flex items-center justify-center ${
                aspectRatio === '16:9'
                  ? 'w-full aspect-video bg-slate-950'
                  : 'aspect-[9/16] w-full max-w-[360px] mx-auto bg-black'
              }`}
            >
              {previewImageUrl ? (
                <img
                  src={previewImageUrl}
                  alt="Cover Preview"
                  className={aspectRatio === '16:9' ? 'w-full h-full object-contain' : 'w-full h-full object-cover'}
                />
              ) : (
                <div className="p-8 text-center space-y-2">
                  <Sparkles className="w-8 h-8 text-blue-400 animate-pulse mx-auto" />
                  <div className="text-xs font-bold text-slate-300">Rendering High-CTR Cover...</div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
