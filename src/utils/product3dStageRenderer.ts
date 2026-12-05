import { Product } from '../types';

/**
 * Smart Edge-Connected Background Removal (Make Product Standalone 3D Cutout Without Fading It)
 * Flood-fills background starting strictly from the outer 4 corners/edges with color tolerance,
 * setting background pixels transparent while keeping the product 100% solid and crisp.
 */
export async function extractProductCutout(
  img: HTMLImageElement | ImageBitmap
): Promise<HTMLCanvasElement> {
  const w = 'naturalWidth' in img ? img.naturalWidth : img.width;
  const h = 'naturalHeight' in img ? img.naturalHeight : img.height;
  const maxDim = 800;
  const scale = Math.min(1, maxDim / Math.max(w, h));
  const sw = Math.max(100, Math.round(w * scale));
  const sh = Math.max(100, Math.round(h * scale));

  const canvas = document.createElement('canvas');
  canvas.width = sw;
  canvas.height = sh;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    const fallback = document.createElement('canvas');
    fallback.width = w;
    fallback.height = h;
    const fCtx = fallback.getContext('2d');
    fCtx?.drawImage(img, 0, 0);
    return fallback;
  }

  ctx.drawImage(img, 0, 0, sw, sh);
  const imgData = ctx.getImageData(0, 0, sw, sh);
  const data = imgData.data;

  // Sample corner background color
  const sampleColor = (x: number, y: number) => {
    const idx = (y * sw + x) * 4;
    return [data[idx], data[idx + 1], data[idx + 2]];
  };

  const c1 = sampleColor(0, 0);
  const c2 = sampleColor(sw - 1, 0);
  const c3 = sampleColor(0, sh - 1);
  const c4 = sampleColor(sw - 1, sh - 1);
  const bgR = Math.round((c1[0] + c2[0] + c3[0] + c4[0]) / 4);
  const bgG = Math.round((c1[1] + c2[1] + c3[1] + c4[1]) / 4);
  const bgB = Math.round((c1[2] + c2[2] + c3[2] + c4[2]) / 4);

  // Flood fill from outer borders
  const visited = new Uint8Array(sw * sh);
  const queue: number[] = [];

  const addEdge = (x: number, y: number) => {
    const idx = y * sw + x;
    if (!visited[idx]) {
      visited[idx] = 1;
      queue.push(idx);
    }
  };

  for (let x = 0; x < sw; x++) {
    addEdge(x, 0);
    addEdge(x, sh - 1);
  }
  for (let y = 0; y < sh; y++) {
    addEdge(0, y);
    addEdge(sw - 1, y);
  }

  const tolerance = 38;
  let head = 0;
  while (head < queue.length) {
    const curr = queue[head++];
    const cx = curr % sw;
    const cy = Math.floor(curr / sw);
    const pIdx = curr * 4;

    const r = data[pIdx];
    const g = data[pIdx + 1];
    const b = data[pIdx + 2];

    const diff = Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB);
    if (diff <= tolerance) {
      data[pIdx + 3] = 0; // Transparent

      const neighbors = [
        { nx: cx + 1, ny: cy },
        { nx: cx - 1, ny: cy },
        { nx: cx, ny: cy + 1 },
        { nx: cx, ny: cy - 1 },
      ];

      for (const { nx, ny } of neighbors) {
        if (nx >= 0 && nx < sw && ny >= 0 && ny < sh) {
          const nIdx = ny * sw + nx;
          if (!visited[nIdx]) {
            visited[nIdx] = 1;
            queue.push(nIdx);
          }
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

/**
 * Draws the exact 1080x1920 3D Stage, Volumetric Spotlights, Pedestal, and Typography
 */
export function render1080x19203dStageScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  product: Product,
  productCutout: HTMLCanvasElement | HTMLImageElement | ImageBitmap | null,
  progress: number,
  isCtaScene: boolean = false
) {
  const is1080p = width === 1080 && height === 1920;

  // 1. Deep Navy-Slate Gradient Background (Y = 0 to 1920)
  const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
  bgGrad.addColorStop(0, '#0b1628');
  bgGrad.addColorStop(0.5, '#080f1d');
  bgGrad.addColorStop(1, '#040810');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle perspective floor grid lines at the bottom (Y = 1580 to 1920)
  ctx.save();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.12)';
  ctx.lineWidth = 1.5;
  for (let y = 1580; y <= 1920; y += 32) {
    const alpha = (y - 1580) / 340;
    ctx.strokeStyle = `rgba(56, 189, 248, ${alpha * 0.2})`;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  for (let x = -200; x <= width + 200; x += 120) {
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
    ctx.beginPath();
    ctx.moveTo(x, 1580);
    ctx.lineTo(x + (x - width / 2) * 0.8, 1920);
    ctx.stroke();
  }
  ctx.restore();

  // Floating dust particles
  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
  const seed = Math.sin(progress * Math.PI * 2);
  for (let i = 0; i < 28; i++) {
    const px = (Math.sin(i * 13.3 + progress * 2) * 0.5 + 0.5) * width;
    const py = ((Math.cos(i * 9.1 + progress * 1.5) * 0.5 + 0.5) * 1200) + 400;
    const pSize = (i % 3) + 1.5;
    ctx.beginPath();
    ctx.arc(px, py, pSize, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 2. Two Angled Volumetric Spotlight Cones from top-left and top-right (Y = 550 to 1300)
  ctx.save();
  const spotlightGrad1 = ctx.createLinearGradient(0, 0, width * 0.5, 1300);
  spotlightGrad1.addColorStop(0, 'rgba(56, 189, 248, 0.35)');
  spotlightGrad1.addColorStop(0.6, 'rgba(56, 189, 248, 0.08)');
  spotlightGrad1.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = spotlightGrad1;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(width * 0.3, 0);
  ctx.lineTo(width * 0.55, 1320);
  ctx.lineTo(width * 0.1, 1320);
  ctx.closePath();
  ctx.fill();

  const spotlightGrad2 = ctx.createLinearGradient(width, 0, width * 0.5, 1300);
  spotlightGrad2.addColorStop(0, 'rgba(250, 204, 21, 0.28)');
  spotlightGrad2.addColorStop(0.6, 'rgba(249, 115, 22, 0.06)');
  spotlightGrad2.addColorStop(1, 'rgba(249, 115, 22, 0)');
  ctx.fillStyle = spotlightGrad2;
  ctx.beginPath();
  ctx.moveTo(width, 0);
  ctx.lineTo(width * 0.7, 0);
  ctx.lineTo(width * 0.45, 1320);
  ctx.lineTo(width * 0.9, 1320);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 3. Exact Multi-Tiered Dark-Navy 3D Circular Stage Pedestal (Y = 1180 to 1450)
  ctx.save();
  const stageCenterX = width / 2;
  const stageCenterY = 1330;
  const stageRx = 380;
  const stageRy = 110;

  // Outer ambient warm amber glow under pedestal
  const baseGlow = ctx.createRadialGradient(stageCenterX, stageCenterY + 20, 20, stageCenterX, stageCenterY + 40, 420);
  baseGlow.addColorStop(0, 'rgba(249, 115, 22, 0.35)');
  baseGlow.addColorStop(0.5, 'rgba(56, 189, 248, 0.15)');
  baseGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = baseGlow;
  ctx.beginPath();
  ctx.ellipse(stageCenterX, stageCenterY + 30, stageRx * 1.2, stageRy * 1.3, 0, 0, Math.PI * 2);
  ctx.fill();

  // Tier 3 (Bottom Disc)
  ctx.fillStyle = '#0f1d36';
  ctx.strokeStyle = '#1e3a8a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(stageCenterX, stageCenterY + 40, stageRx, stageRy, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Tier 2 (Middle Disc)
  ctx.fillStyle = '#13223f';
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.ellipse(stageCenterX, stageCenterY + 15, stageRx * 0.88, stageRy * 0.88, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Tier 1 (Upper Top Disc with Glowing Cyan Inner Ring & Double Warm Amber Outer Elliptical Rings)
  ctx.fillStyle = '#0a1324';
  ctx.beginPath();
  ctx.ellipse(stageCenterX, stageCenterY, stageRx * 0.76, stageRy * 0.76, 0, 0, Math.PI * 2);
  ctx.fill();

  // Double warm amber-orange outer elliptical rings
  ctx.strokeStyle = 'rgba(249, 115, 22, 0.85)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(stageCenterX, stageCenterY, stageRx * 0.77, stageRy * 0.77, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(250, 204, 21, 0.65)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(stageCenterX, stageCenterY, stageRx * 0.81, stageRy * 0.81, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Glowing Cyan Inner Ring
  ctx.shadowColor = 'rgba(56, 189, 248, 0.95)';
  ctx.shadowBlur = 24;
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.ellipse(stageCenterX, stageCenterY, stageRx * 0.68, stageRy * 0.68, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.shadowBlur = 0;

  ctx.restore();

  // 4. Extracted Product Standalone 3D Cutout Hero Object on Pedestal (Y ≈ 1240 base)
  if (productCutout) {
    ctx.save();
    const floatOffset = Math.sin(progress * Math.PI * 2) * 8;
    const heroW = 540;
    const heroH = 540;
    const heroX = stageCenterX - heroW / 2;
    const heroY = 680 + floatOffset;

    // Contact shadow directly underneath product base on pedestal
    const contactGrad = ctx.createRadialGradient(stageCenterX, stageCenterY - 5, 10, stageCenterX, stageCenterY - 5, 180);
    contactGrad.addColorStop(0, 'rgba(4, 8, 16, 0.75)');
    contactGrad.addColorStop(1, 'rgba(4, 8, 16, 0)');
    ctx.fillStyle = contactGrad;
    ctx.beginPath();
    ctx.ellipse(stageCenterX, stageCenterY - 5, 190, 50, 0, 0, Math.PI * 2);
    ctx.fill();

    // Outer Rim Lighting along product edges
    ctx.shadowColor = 'rgba(56, 189, 248, 0.75)';
    ctx.shadowBlur = 28;
    ctx.drawImage(productCutout, heroX, heroY, heroW, heroH);
    ctx.shadowBlur = 0;
    ctx.restore();
  }

  // 5. Exact Typography & Safe-Zone Coordinates (1080x1920)
  ctx.save();

  // Top Brand Header (Y = 95): Centered white shopping-bag checkmark icon + bold white "D" + amber-gold "Buy", with "Tech for a Better You" directly beneath (Y = 155)
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  
  // Shopping bag checkmark icon + "DBUY"
  const headerY = 95;
  ctx.font = '800 32px Inter, sans-serif';
  const dWidth = ctx.measureText('D').width;
  const buyWidth = ctx.measureText('Buy').width;
  const totalW = 40 + dWidth + buyWidth;
  const startX = width / 2 - totalW / 2;

  // Shopping bag icon box
  ctx.fillStyle = '#38bdf8';
  ctx.beginPath();
  ctx.roundRect(startX, headerY - 18, 32, 32, 8);
  ctx.fill();
  ctx.fillStyle = '#060d18';
  ctx.font = '900 18px Inter, sans-serif';
  ctx.fillText('✓', startX + 16, headerY - 2);

  // "D" in bold white
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 36px Inter, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('D', startX + 44, headerY);

  // "Buy" in amber-gold
  ctx.fillStyle = '#facc15';
  ctx.fillText('Buy', startX + 44 + dWidth, headerY);

  // "Tech for a Better You" directly beneath (Y = 155)
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(241, 245, 249, 0.85)';
  ctx.font = '600 20px Inter, sans-serif';
  ctx.fillText('Tech for a Better You', width / 2, 155);

  // Category Pill (Y = 225): Rounded dark pill with thin amber-gold border
  const catText = (product.category || 'SHOP NOW').toUpperCase();
  ctx.font = '800 16px Inter, sans-serif';
  const catW = ctx.measureText(catText).width + 48;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(width / 2 - catW / 2, 210, catW, 36, 18);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#facc15';
  ctx.fillText(catText, width / 2, 228);

  // Main 2-Line Hook Headline (Y = 310 to 440): Ultra-bold uppercase white condensed headline
  const titleText = (product.title || 'ELEVATE YOUR MORNING').toUpperCase();
  ctx.font = '900 48px Inter, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
  ctx.shadowBlur = 16;
  
  // Wrap or split into 2 lines
  const words = titleText.split(' ');
  const mid = Math.ceil(words.length / 2);
  const line1 = words.slice(0, mid).join(' ');
  const line2 = words.slice(mid).join(' ') || (words.length === 1 ? 'PREMIUM COLLECTION' : '');
  
  ctx.fillText(line1, width / 2, 345);
  if (line2) {
    ctx.fillStyle = '#facc15';
    ctx.fillText(line2, width / 2, 405);
  }
  ctx.shadowBlur = 0;

  // High-Conversion Pricing Block (Y = 1320 to 1560, overlapping front edge of 3D pedestal)
  const p = Number(product.price || 0);
  const op = Number(product.origPrice || 0);
  const hasDiscount = op > p && p > 0;
  const discountPct = hasDiscount ? `-${Math.round(((op - p) / op) * 100)}% OFF` : '';
  const origPriceStr = hasDiscount ? `$${op.toFixed(2)}` : '';
  const salePriceStr = `$${p.toFixed(2)}`;

  if (hasDiscount) {
    // Row 1 (Y = 1330): Left red rounded badge ("-28% OFF") next to right dark glass badge showing original price with diagonal red strikethrough
    const row1Y = 1330;
    
    // Left red badge
    ctx.fillStyle = '#ef4444';
    ctx.font = '900 18px Inter, sans-serif';
    const badgeW = ctx.measureText(discountPct).width + 28;
    ctx.beginPath();
    ctx.roundRect(width / 2 - 210, row1Y - 18, badgeW, 36, 18);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText(discountPct, width / 2 - 210 + badgeW / 2, row1Y);

    // Right dark glass badge showing original price crossed out
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 1.5;
    const origW = ctx.measureText(origPriceStr).width + 36;
    ctx.beginPath();
    ctx.roundRect(width / 2 - 30, row1Y - 18, origW, 36, 18);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 20px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(origPriceStr, width / 2 - 30 + origW / 2, row1Y);

    // Sharp diagonal red strikethrough line
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(width / 2 - 15, row1Y + 6);
    ctx.lineTo(width / 2 - 30 + origW - 5, row1Y - 10);
    ctx.stroke();
  }

  // Row 2 (Y = 1430): Large centered dark glassmorphic pill with glowing amber-gold border displaying sale price in massive 96px ultra-bold white font
  const row2Y = 1430;
  ctx.font = '900 76px Inter, sans-serif';
  const priceW = ctx.measureText(salePriceStr).width + 90;
  
  ctx.shadowColor = 'rgba(250, 204, 21, 0.6)';
  ctx.shadowBlur = 24;
  ctx.fillStyle = 'rgba(10, 15, 28, 0.94)';
  ctx.strokeStyle = '#facc15';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(width / 2 - priceW / 2, row2Y - 50, priceW, 100, 50);
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(salePriceStr, width / 2, row2Y + 2);

  // Bottom Footer & YouTube CTA (Y = 1750 to 1860)
  // "Shop Worldwide at www.dbuystore.com" in crisp 36px white text (www.dbuystore.com in bold)
  ctx.font = '600 26px Inter, sans-serif';
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText('Shop Worldwide at www.dbuystore.com', width / 2, 1765);

  // Directly below (Y = 1815): Red "Subscribe" pill next to "@DbuyStore" (animated pulse)
  const subY = 1820;
  const pulseScale = 1 + Math.sin(progress * Math.PI * 6) * 0.05;
  ctx.save();
  ctx.translate(width / 2, subY);
  ctx.scale(pulseScale, pulseScale);

  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.roundRect(-140, -24, 130, 48, 24);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 20px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Subscribe', -75, 0);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 22px Inter, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('@DbuyStore', 10, 0);

  ctx.restore();

  ctx.restore();
}
