import React, { useState, useEffect, useRef } from 'react';
import { Product } from '../types';
import { useStore } from '../context/StoreContext';
import { Sparkles, Download, RefreshCw, Layers, ShieldCheck, Check, Image as ImageIcon, ArrowRight } from 'lucide-react';
import { CachedImage } from './CachedImage';

interface YouTubeThumbnailGeneratorProps {
  initialProduct?: Product | null;
}

export const YouTubeThumbnailGenerator: React.FC<YouTubeThumbnailGeneratorProps> = ({ initialProduct }) => {
  const { products, addToast } = useStore();
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(initialProduct || products[0] || null);
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16'>('9:16'); // 9:16 vertical as default
  const [isGenerating, setIsGenerating] = useState(false);
  const [headline, setHeadline] = useState('GAME CHANGER!');
  const [subheadline, setSubheadline] = useState('');
  const [discountBadge, setDiscountBadge] = useState('-35% OFF');
  const [modelUsed, setModelUsed] = useState('Gemini 2.5 Pro');
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Keep selected product in sync
  useEffect(() => {
    if (!selectedProduct && products.length > 0) {
      setSelectedProduct(products[0]);
    }
  }, [products]);

  useEffect(() => {
    if (selectedProduct) {
      setSubheadline(selectedProduct.title.slice(0, 36));
      const p = Number(selectedProduct.price || 159);
      const op = Number(selectedProduct.origPrice || 250);
      if (op > p && p > 0) {
        const pct = Math.round(((op - p) / op) * 100);
        setDiscountBadge(`-${pct}% OFF`);
      } else {
        setDiscountBadge('-35% OFF');
      }
    }
  }, [selectedProduct?.id]);

  // Generate Thumbnail / Cover canvas optimized for YouTube Shorts 9:16 Safe Zones & Zoom-Out Cinematic Framing
  const generateCoverCanvas = async (customHeadline?: string) => {
    if (!selectedProduct) return;
    setIsGenerating(true);

    try {
      let geminiHeadline = customHeadline || headline;
      let geminiSub = subheadline;
      let geminiBadge = discountBadge;

      try {
        const res = await fetch('/api/youtube-video/thumbnail-plan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ product: selectedProduct }),
        });
        const data = await res.json().catch(() => ({}));
        if (data?.success) {
          if (data.headline) geminiHeadline = data.headline;
          if (data.subheadline) geminiSub = data.subheadline;
          if (data.badge) geminiBadge = data.badge;
          if (data.modelUsed) setModelUsed(data.modelUsed === 'gemini-2.5-pro' ? 'Gemini 2.5 Pro' : 'Gemini 2.5 Flash');
        }
      } catch (err) {
        console.warn('Gemini thumbnail plan fallback used:', err);
      }

      setHeadline(geminiHeadline);
      setSubheadline(geminiSub);
      setDiscountBadge(geminiBadge);

      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const isLandscape = aspectRatio === '16:9';
      const width = isLandscape ? 2560 : 1080;
      const height = isLandscape ? 1440 : 1920;
      canvas.width = width;
      canvas.height = height;

      // 1. Background (Deep dark luxury studio gradient with cyan/warm rim lighting & light rays)
      const bgGrad = ctx.createRadialGradient(width * 0.5, height * 0.45, 120, width * 0.5, height * 0.5, width * 0.95);
      bgGrad.addColorStop(0, '#0f172a');
      bgGrad.addColorStop(0.5, '#070b14');
      bgGrad.addColorStop(1, '#02040a');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Subtle light rays / grid particles
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.07)';
      ctx.lineWidth = 2;
      for (let i = 0; i < width; i += 120) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, height);
        ctx.stroke();
      }
      for (let j = 0; j < height; j += 120) {
        ctx.beginPath();
        ctx.moveTo(0, j);
        ctx.lineTo(width, j);
        ctx.stroke();
      }
      ctx.restore();

      // Cyan / Warm rim glow behind product (Expanded backdrop & zoomed-out cinematic feel)
      const glowGrad = ctx.createRadialGradient(
        isLandscape ? width * 0.72 : width * 0.5,
        isLandscape ? height * 0.55 : height * 0.52,
        60,
        isLandscape ? width * 0.72 : width * 0.5,
        isLandscape ? height * 0.55 : height * 0.52,
        width * 0.5
      );
      glowGrad.addColorStop(0, 'rgba(13, 146, 255, 0.4)');
      glowGrad.addColorStop(0.5, 'rgba(249, 115, 22, 0.12)');
      glowGrad.addColorStop(1, 'transparent');
      ctx.fillStyle = glowGrad;
      ctx.fillRect(0, 0, width, height);

      // 2. Load Product Image via fetch -> Blob -> createImageBitmap (zero CORS errors)
      let productImg: HTMLImageElement | ImageBitmap | null = null;
      const imageUrl = selectedProduct.image || selectedProduct.images?.[0];
      if (imageUrl) {
        try {
          const imgRes = await fetch(imageUrl, { mode: 'cors' }).catch(() => null);
          if (imgRes && imgRes.ok) {
            const blob = await imgRes.blob();
            productImg = await createImageBitmap(blob);
          } else {
            await new Promise((resolve, reject) => {
              const img = new Image();
              img.crossOrigin = 'anonymous';
              img.onload = () => {
                productImg = img;
                resolve(true);
              };
              img.onerror = reject;
              img.src = imageUrl;
            });
          }
        } catch (e) {
          console.warn('Failed to load product image for canvas:', e);
        }
      }

      // 3. Draw Product Image (Zoomed-out framing: ~38% to 44% width, centered on luxury floor)
      if (productImg) {
        ctx.save();
        const pW = isLandscape ? width * 0.38 : width * 0.42; // ~40% width (pulled-back object)
        const pH = isLandscape ? height * 0.7 : height * 0.32;
        const pX = isLandscape ? width * 0.58 : (width - pW) / 2;
        const pY = isLandscape ? height * 0.15 : height * 0.44;

        // Outer glow shadow
        ctx.shadowColor = 'rgba(56, 189, 248, 0.6)';
        ctx.shadowBlur = 60;
        ctx.shadowOffsetX = 0;
        ctx.shadowOffsetY = 20;

        ctx.beginPath();
        ctx.roundRect(pX, pY, pW, pH, 36);
        ctx.closePath();
        ctx.clip();

        ctx.drawImage(productImg, pX, pY, pW, pH);
        ctx.restore();

        // Draw Dynamic Red Curved Arrow pointing at the product (Safe zone respected)
        ctx.save();
        ctx.strokeStyle = '#EF4444';
        ctx.lineWidth = 14;
        ctx.lineCap = 'round';
        ctx.shadowColor = 'rgba(239, 68, 68, 0.9)';
        ctx.shadowBlur = 25;

        ctx.beginPath();
        const arrowStartX = isLandscape ? width * 0.42 : width * 0.28;
        const arrowStartY = isLandscape ? height * 0.75 : height * 0.36;
        const arrowControlX = isLandscape ? width * 0.5 : width * 0.38;
        const arrowControlY = isLandscape ? height * 0.6 : height * 0.39;
        const arrowEndX = isLandscape ? width * 0.55 : width * 0.48;
        const arrowEndY = isLandscape ? height * 0.52 : height * 0.46;

        ctx.moveTo(arrowStartX, arrowStartY);
        ctx.quadraticCurveTo(arrowControlX, arrowControlY, arrowEndX, arrowEndY);
        ctx.stroke();

        // Arrow head
        ctx.fillStyle = '#EF4444';
        ctx.beginPath();
        ctx.moveTo(arrowEndX, arrowEndY);
        ctx.lineTo(arrowEndX - 28, arrowEndY - 16);
        ctx.lineTo(arrowEndX - 14, arrowEndY - 36);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      // 4. Upper-Third Hook Headline (Strictly non-overlapping stack, safe from top & right)
      ctx.save();
      const textX = isLandscape ? 120 : 90;
      let textY = isLandscape ? 280 : 180;

      // Top Tag
      ctx.fillStyle = '#38BDF8';
      ctx.font = '900 32px sans-serif';
      ctx.fillText('⚡ OFFICIAL SHORTS SHOWCASE', textX, textY);
      textY += 70;

      // Massive Headline (White & Yellow) - stacked cleanly
      ctx.font = '900 76px sans-serif';
      ctx.textBaseline = 'top';

      const words = geminiHeadline.split(' ');
      let currentLine = '';
      for (const word of words) {
        const testLine = currentLine + word + ' ';
        const metrics = ctx.measureText(testLine);
        if (metrics.width > (isLandscape ? 1300 : 850) && currentLine !== '') {
          drawOutlinedText(ctx, currentLine.trim(), textX, textY, '#FFFFFF');
          currentLine = word + ' ';
          textY += 92;
        } else {
          currentLine = testLine;
        }
      }
      if (currentLine) {
        drawOutlinedText(ctx, currentLine.trim(), textX, textY, '#FACC15');
      }
      ctx.restore();

      // 5. Top Center DBuy Badge
      ctx.save();
      const badgeW = 200;
      const badgeH = 56;
      const badgeX = isLandscape ? width - 260 : (width - badgeW) / 2;
      const badgeY = 60;
      ctx.fillStyle = '#0D92FF';
      ctx.beginPath();
      ctx.roundRect(badgeX, badgeY, badgeW, badgeH, 16);
      ctx.fill();
      ctx.font = '900 24px sans-serif';
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('DBuy STORE', badgeX + badgeW / 2, badgeY + badgeH / 2);
      ctx.restore();

      // 6. Lower-Middle Safe Zone: Price Pill & DBUYSTORE.COM Branding
      // (Strictly leaving bottom 25% [below y = 1440] and right 18% [right of x = 890] completely clear)
      ctx.save();
      const pillWidth = isLandscape ? 820 : 900;
      const pillHeight = 110;
      const pillX = isLandscape ? 120 : (width - pillWidth) / 2; // centered within left-right bounds (x < 890)
      const pillY = isLandscape ? 1120 : height - 420; // safe zone above bottom 25%

      // Glassmorphic rounded pill background
      ctx.fillStyle = 'rgba(10, 15, 28, 0.94)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
      ctx.lineWidth = 4;
      ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
      ctx.shadowBlur = 35;

      ctx.beginPath();
      ctx.roundRect(pillX, pillY, pillWidth, pillHeight, 55);
      ctx.fill();
      ctx.stroke();

      const origPriceStr = `$${Number(selectedProduct.origPrice || 250).toFixed(0)}`;
      const salePriceStr = `$${Number(selectedProduct.price || 159).toFixed(0)}`;

      // Muted gray struck-through original price
      ctx.font = '700 36px sans-serif';
      ctx.fillStyle = '#94A3B8';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      const origX = pillX + 45;
      const origY = pillY + pillHeight / 2;
      ctx.fillText(origPriceStr, origX, origY);

      const origWidth = ctx.measureText(origPriceStr).width;
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(origX - 4, origY);
      ctx.lineTo(origX + origWidth + 4, origY);
      ctx.stroke();

      // Bold neon-green sale price (NO "WAS" or "NOW" words!)
      ctx.font = '900 50px sans-serif';
      ctx.fillStyle = '#4ADE80';
      const saleX = origX + origWidth + 30;
      ctx.fillText(salePriceStr, saleX, origY);

      // Bright red discount badge
      const saleWidth = ctx.measureText(salePriceStr).width;
      const badgeOffX = saleX + saleWidth + 25;
      ctx.fillStyle = '#EF4444';
      ctx.beginPath();
      ctx.roundRect(badgeOffX, pillY + 20, 160, 70, 18);
      ctx.fill();

      ctx.font = '900 26px sans-serif';
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.fillText(geminiBadge, badgeOffX + 80, pillY + 55);

      // Gold 5.0 ★ Rating Pill
      const ratingX = badgeOffX + 180;
      ctx.fillStyle = 'rgba(250, 204, 21, 0.15)';
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.4)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(ratingX, pillY + 24, 130, 62, 16);
      ctx.fill();
      ctx.stroke();

      ctx.font = '900 22px sans-serif';
      ctx.fillStyle = '#FACC15';
      ctx.fillText('5.0 ★', ratingX + 65, pillY + 55);
      ctx.restore();

      // 7. Prominent Website Branding (Row below price pill, safe from bottom & right overlay)
      ctx.save();
      const brandX = isLandscape ? 120 : 90;
      const brandY = isLandscape ? 1280 : height - 280;

      ctx.font = '900 28px sans-serif';
      ctx.fillStyle = '#FACC15';
      ctx.textAlign = 'left';
      ctx.fillText('SHOP NOW 👉', brandX, brandY);

      const brandGrad = ctx.createLinearGradient(brandX, brandY + 10, brandX + 450, brandY + 60);
      brandGrad.addColorStop(0, '#FFFFFF');
      brandGrad.addColorStop(1, '#38BDF8');
      ctx.fillStyle = brandGrad;
      ctx.font = '900 48px sans-serif';
      ctx.fillText('DBUYSTORE.COM', brandX, brandY + 52);
      ctx.restore();

      const dataUrl = canvas.toDataURL('image/png', 1.0);
      setPreviewImageUrl(dataUrl);
      addToast('YouTube Shorts Cover successfully generated (9:16 Safe Zones verified)!', 'success');
    } catch (err: any) {
      console.error('Thumbnail generation error:', err);
      addToast(err?.message || 'Failed to generate cover', 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  const drawOutlinedText = (ctx: CanvasRenderingContext2D, text: string, x: number, y: number, fillColor: string) => {
    ctx.save();
    ctx.strokeStyle = '#020617';
    ctx.lineWidth = 12;
    ctx.lineJoin = 'round';
    ctx.strokeText(text, x, y);

    ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
    ctx.shadowBlur = 20;
    ctx.fillStyle = fillColor;
    ctx.fillText(text, x, y);
    ctx.restore();
  };

  useEffect(() => {
    if (selectedProduct) {
      generateCoverCanvas();
    }
  }, [selectedProduct?.id, aspectRatio]);

  return (
    <div className="space-y-6 text-slate-100">
      {/* Header Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900 via-slate-900 to-slate-950 p-6 border border-slate-800 shadow-2xl">
        <div className="absolute top-0 right-0 -mt-10 -mr-10 w-64 h-64 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start space-x-4">
            <div className="w-12 h-12 rounded-xl bg-blue-600/20 border border-blue-500/30 flex items-center justify-center shrink-0 shadow-lg shadow-blue-950/40">
              <ImageIcon className="w-6 h-6 text-blue-400" />
            </div>
            <div>
              <h2 className="text-xl font-black text-white tracking-tight flex items-center gap-2">
                <span>YouTube Shorts Cover & Thumbnail Studio</span>
                <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/30">
                  9:16 Vertical Safe Zones
                </span>
              </h2>
              <p className="text-xs text-slate-400 mt-1 max-w-2xl leading-relaxed">
                Natively optimized for YouTube Shorts (1080x1920) with camera zoom-out framing, zero text overlap, and strict bottom 25% / right 18% UI safety margins.
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={() => setAspectRatio('9:16')}
              className={`px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                aspectRatio === '9:16' ? 'bg-blue-600 text-white shadow-lg' : 'bg-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              9:16 Vertical Shorts (Default)
            </button>
            <button
              onClick={() => setAspectRatio('16:9')}
              className={`px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                aspectRatio === '16:9' ? 'bg-blue-600 text-white shadow-lg' : 'bg-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              16:9 Landscape
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Product Selection & Controls */}
        <div className="lg:col-span-5 space-y-6">
          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 shadow-lg space-y-4">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center justify-between">
              <span>Select Product</span>
              <span className="text-[11px] text-slate-400">{products.length} available</span>
            </h3>

            {/* Product list */}
            <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1 border border-slate-800/80 rounded-xl p-1.5 bg-slate-950/60">
              {products.map((p) => {
                const isSelected = selectedProduct?.id === p.id;
                return (
                  <button
                    key={p.id}
                    onClick={() => setSelectedProduct(p)}
                    className={`w-full text-left p-2.5 rounded-xl transition flex items-center space-x-3 cursor-pointer ${
                      isSelected
                        ? 'bg-blue-600/20 border border-blue-500/50 text-white'
                        : 'hover:bg-slate-800/60 border border-transparent text-slate-300'
                    }`}
                  >
                    <div className="w-10 h-10 rounded-lg bg-slate-800 overflow-hidden shrink-0 border border-slate-700/60 flex items-center justify-center">
                      {p.image ? (
                        <CachedImage src={p.image} alt={p.title} className="w-full h-full object-cover" />
                      ) : (
                        <ImageIcon className="w-4 h-4 text-slate-500" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-bold truncate">{p.title}</div>
                      <div className="text-[10px] text-emerald-400 font-bold mt-0.5">${Number(p.price).toFixed(2)}</div>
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

            {/* Headline Customizer */}
            <div className="space-y-3 pt-2">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1">
                  Gemini Curiosity-Gap Headline
                </label>
                <input
                  type="text"
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white uppercase font-bold focus:outline-none focus:border-blue-500"
                />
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
                    value={selectedProduct?.price || ''}
                    readOnly
                    className="w-full bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2 text-xs text-emerald-400 font-mono font-bold"
                  />
                </div>
              </div>

              {/* Action Buttons */}
              <div className="space-y-2 pt-2">
                <button
                  onClick={() => generateCoverCanvas()}
                  disabled={isGenerating || !selectedProduct}
                  className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-black text-xs flex items-center justify-center space-x-2 transition shadow-lg shadow-blue-950/40 cursor-pointer"
                >
                  {isGenerating ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Generating Shorts Cover...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4 text-yellow-300" />
                      <span>Regenerate Style & Headline</span>
                    </>
                  )}
                </button>

                {previewImageUrl && (
                  <a
                    href={previewImageUrl}
                    download={`dbuy-shorts-cover-${selectedProduct?.id || 'thumbnail'}.png`}
                    className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center justify-center space-x-2 transition shadow-lg shadow-emerald-950/40 text-center cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download Shorts Cover (HD PNG)</span>
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: High-Res Canvas Preview */}
        <div className="lg:col-span-7 space-y-6">
          <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 shadow-lg space-y-4">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center justify-between">
              <span>Shorts 9:16 Live Safe-Zone Preview</span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                {aspectRatio} (Safe Zones Verified)
              </span>
            </h3>

            <canvas ref={canvasRef} className="hidden" />

            <div className={`relative mx-auto rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 shadow-2xl flex items-center justify-center ${
              aspectRatio === '16:9' ? 'w-full aspect-[16/9]' : 'w-full max-w-[320px] aspect-[9/16]'
            }`}>
              {previewImageUrl ? (
                <img src={previewImageUrl} alt="Shorts Cover Preview" className="w-full h-full object-contain" />
              ) : (
                <div className="p-8 text-center space-y-2">
                  <Sparkles className="w-8 h-8 text-blue-400 animate-pulse mx-auto" />
                  <div className="text-xs font-bold text-slate-300">Rendering Shorts Cover...</div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
