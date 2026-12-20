// Cloudflare Pages Function: POST /api/ai/generate-campaign-cover
// Generates a custom high-resolution promotional cover image using Gemini (`gemini-3.1-flash-lite-image`).
// STRICT SAFETY:
//   - Stores generated covers strictly under R2 prefix `campaigns/covers/` (never touches `products/` or `billboards/`).
//   - Never modifies D1 products, orders, users, analytics, or R2 product media.
//   - Never returns fake/placeholder images on failure — always returns explicit JSON + HTTP status.
//   - Zero holiday, Christmas, snowflake, gift-box, ornament, or religious imagery.

import { GoogleGenAI } from '@google/genai';
import { verifyAdminRequestDetailed, getOrderCorsHeaders } from '../../_helpers/ordersDb';
import {
  jsonCollageResponse,
  normalizeCoverAspectRatio,
  normalizeCoverPalette,
  parseRequestJsonSafely,
  sanitizeSafeId,
} from '../../_helpers/collagesDb';

interface Env {
  DB?: D1Database;
  R2?: R2Bucket;
  R2_BUCKET?: R2Bucket;
  MEDIA_BUCKET?: R2Bucket;
  BUCKET?: R2Bucket;
  GEMINI_API_KEY?: string;
  ADMIN_SECRET_SLUG?: string;
  ADMIN_EMAIL?: string;
  ADMIN_EMAILS?: string;
}

const GEMINI_IMAGE_TIMEOUT_MS = 55000;
const MAX_REFERENCE_IMAGES = 4;
const MAX_REF_IMAGE_BYTES = 4 * 1024 * 1024;

const PALETTE_PROMPTS: Record<string, string> = {
  'crimson-navy':
    'deep obsidian navy (#090d16) and rich crimson red (#8B0D1F to #C81E2B) architectural studio lighting with subtle cool rim highlights',
  'frosted-ice':
    'sleek frosted glass slate navy (#07131f), crisp electric cyan (#22d3ee), and diffused translucent studio light beams (modern minimalist tech aesthetic — zero snow, zero snowflakes, zero winter themes)',
  'midnight-luxury':
    'matte charcoal black (#0b0b0f), brushed champagne gold (#d4a843) metallic reflections, and dramatic luxury studio chiaroscuro lighting',
  'electric-slate':
    'deep graphite slate (#0a1020), electric cobalt blue (#2563eb), and sleek aerodynamic sky-blue horizon highlights',
};

const PALETTE_THEME_LABELS: Record<string, string> = {
  'crimson-navy': 'Crimson Red (#7A0C18 / #C81E2B) & Dark Navy (#0B0F19)',
  'frosted-ice': 'Frosted Ice Cyan (#22D3EE) & Slate Navy (#07131F)',
  'midnight-luxury': 'Champagne Gold (#D4A843) & Matte Charcoal (#0B0B0F)',
  'electric-slate': 'Electric Cobalt Blue (#2563EB) & Graphite Slate (#0A1020)',
};

function resolveEffectivePromptMode(promptMode: string, layoutType: string): string {
  const mode = String(promptMode || 'auto').trim().toLowerCase();
  if (
    mode === 'vertical-category-card' ||
    mode === 'lifestyle-bento' ||
    mode === 'before-after' ||
    mode === 'occasion-strip' ||
    mode === 'master-unified' ||
    mode === 'studio-backdrop'
  ) {
    return mode;
  }
  const layout = String(layoutType || '').trim().toLowerCase();
  if (layout === 'vertical-category-card' || layout.includes('vertical')) {
    return 'vertical-category-card';
  }
  if (layout === 'lifestyle-bento' || layout.includes('bento')) return 'lifestyle-bento';
  if (layout === 'before-after' || layout.includes('before')) return 'before-after';
  if (layout === 'occasion-strip' || layout.includes('occasion') || layout.includes('strip')) {
    return 'occasion-strip';
  }
  return 'vertical-category-card';
}

function buildCampaignCoverPrompt(params: {
  effectiveMode: string;
  layoutType: string;
  palette: string;
  aspectRatio: string;
  title: string;
  headline: string;
  subheadline: string;
  customPrompt: string;
  selectedProducts: { title: string; category: string }[];
}): string {
  const themeLabel = PALETTE_THEME_LABELS[params.palette] || PALETTE_THEME_LABELS['crimson-navy'];
  const paletteDesc = PALETTE_PROMPTS[params.palette] || PALETTE_PROMPTS['crimson-navy'];
  const productsListText =
    params.selectedProducts.length > 0
      ? params.selectedProducts
          .map((p, idx) => `${idx + 1}. ${p.title}${p.category ? ` (${p.category})` : ''}`)
          .join('; ')
      : 'Selected DBUY Store reference products (use exact provided reference photos only)';
  const titleContext = [params.title, params.headline, params.subheadline]
    .map((s) => s.trim())
    .filter(Boolean)
    .join(' — ');
  const templateModeName =
    params.effectiveMode === 'before-after' || params.layoutType === 'before-after'
      ? 'Before/After Setup Transformation'
      : params.effectiveMode === 'occasion-strip' || params.layoutType === 'occasion-strip'
      ? 'Occasion & Price 4-Card Strip'
      : 'Lifestyle Split Grid (Bento/2x2)';

  if (params.effectiveMode === 'vertical-category-card') {
    return [
      'Create a candid, natural-light lifestyle editorial photograph sized for the bottom half of a rounded vertical e-commerce category card on dbuystore.com.',
      'COMPOSITION & LIGHTING:',
      '- Natural morning window daylight on authentic real-world surfaces (warm oak wood, travertine stone, linen, or bright modern room).',
      '- Authentic shallow depth of field, subtle film grain, true-to-life shadows, ZERO AI plastic sheen, ZERO studio neon voids.',
      '- Leave the top-left corner calm and clean so a single small HTML corner badge stays crisp and readable.',
      'REAL PRODUCT FIDELITY:',
      `- Feature ONLY the exact product appearances, shapes, logos, and colors from the provided reference images: ${productsListText}.`,
      '- Do NOT invent extra products, do NOT use fake placeholders, and keep original product colors/packaging faithful.',
      'STRICT CLEAN SURFACE RULES:',
      '- ZERO text, ZERO promo codes, ZERO badges, ZERO prices, ZERO buttons baked into the image.',
      '- ZERO holiday, Christmas, snowflake, ornament, or religious imagery.',
      '- ZERO physical store addresses or signage.',
      titleContext ? `CATEGORY CONTEXT: ${titleContext}.` : '',
      params.customPrompt ? `SCENE DIRECTION: ${params.customPrompt}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  if (params.effectiveMode === 'lifestyle-bento') {
    return [
      'Create a high-converting e-commerce lifestyle collage for the right side of a split campaign banner (62% width, 16:9 desktop framing).',
      'COMPOSITION (Bento / 2x2 Editorial Grid):',
      '- Divide the frame into a clean, modern asymmetrical Bento grid (1 large hero lifestyle photo + 3 smaller supporting detail shots).',
      '- Use subtle rounded inner frames (12px radius), thin crisp borders (1px solid rgba(255,255,255,0.15)), and tight, uniform spacing between tiles.',
      '- Every tile must show the selected products actively in real human use (e.g., worn, held in hand, or arranged on a realistic desk/room surface). Never show floating cutouts on empty solid backgrounds.',
      'REAL PRODUCT FIDELITY:',
      `- Use ONLY the exact product appearances, shapes, logos, and colors from the provided reference images: ${productsListText}.`,
      '- Do NOT invent extra products, do NOT replace missing images with placeholders, and keep original textures faithful.',
      'LIGHTING & AESTHETIC:',
      '- Flagship retail editorial photography with natural skin tones, authentic fabric weave, and crisp specular highlights on hardware.',
      '- Soft directional studio lighting blended with warm ambient room light. Zero AI plastic sheen.',
      `- Color harmony tailored to theme: ${themeLabel} (${paletteDesc}).`,
      '- Clean image surface: Leave corners visually clear for HTML overlay badges (-20%, -36%, etc.). Do NOT bake promotional text or buttons into the image.',
      titleContext ? `CAMPAIGN CONTEXT: ${titleContext}.` : '',
      params.customPrompt ? `ADDITIONAL ART DIRECTION: ${params.customPrompt}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  if (params.effectiveMode === 'before-after') {
    return [
      'Create a dramatic split-screen "Before vs. After" lifestyle transformation visual for an e-commerce tech/setup campaign banner.',
      'COMPOSITION:',
      `- Vertical or slightly angled diagonal split down the center with a sleek, glowing thin divider line matching ${themeLabel}.`,
      '- Left side (35%–40% width, "Before"): Slightly desaturated, cooler, dimmer lighting showing a cluttered, ordinary, uninspiring everyday desk or setup.',
      `- Right side (60%–65% width, "After - Upgraded Setup"): Vibrant, crisp, razor-sharp editorial photography showcasing a dream modern setup featuring ONLY the exact selected products: ${productsListText}.`,
      'PRODUCT INTEGRATION & DEPTH:',
      '- Arrange the companion products naturally on realistic surfaces (wooden/matte-black desk, soft fabric, or clean shelf) with natural contact shadows and subtle rim lighting.',
      '- Keep all logos, button layouts, and color accents faithful to the provided reference photos. Do NOT add fake brands or unrequested gadgets.',
      'LIGHTING & AESTHETIC:',
      `- High-contrast commercial hardware photography inspired by flagship tech launches. Harmonize accents with ${paletteDesc}.`,
      '- Authentic reflections on glossy plastics/metals, subtle atmospheric backlight behind the upgraded setup, zero wireframe voids or floating question marks.',
      '- No baked-in text, prices, or promo codes so UI HTML overlays remain crisp and editable.',
      titleContext ? `CAMPAIGN CONTEXT: ${titleContext}.` : '',
      params.customPrompt ? `ADDITIONAL ART DIRECTION: ${params.customPrompt}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  if (params.effectiveMode === 'occasion-strip') {
    return [
      'Create a set of 4 cohesive vertical mini-lifestyle campaign backgrounds designed for an Amazon-style 4-card deal strip ("Under $25", "Best Sellers", "Gift Picks", "Tech Deals").',
      'COMPOSITION & LAYOUT:',
      '- 4 evenly spaced vertical card scenes arranged side-by-side with consistent horizon lines and balanced visual weight.',
      `- Each card features a single curated lifestyle vignette showing the assigned product(s) from ${productsListText} placed naturally in a bright, inviting lifestyle setting (clean studio backdrop with subtle tactile texture or soft matte gradient matching ${themeLabel}).`,
      '- Keep the top 18% and bottom 18% of each vertical card clean and low-contrast so HTML category titles, price tags, and discount badges remain 100% readable.',
      'REAL PRODUCT FIDELITY:',
      '- Maintain 100% accurate colors, proportions, and packaging of the provided reference product images.',
      '- Zero hallucinated items, zero distorted text on packaging, zero generic stock placeholders.',
      'LIGHTING & AESTHETIC:',
      `- Crisp, high-key commercial retail merchandising photography harmonized with ${paletteDesc}.`,
      '- Clean soft shadows underneath products, subtle sparkling or matte-paper backdrop accents without cluttering the product silhouette.',
      '- No baked-in UI text, prices, or "Shop Now" buttons.',
      titleContext ? `CAMPAIGN CONTEXT: ${titleContext}.` : '',
      params.customPrompt ? `ADDITIONAL ART DIRECTION: ${params.customPrompt}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  if (params.effectiveMode === 'master-unified') {
    return [
      'Generate a flagship, high-converting e-commerce campaign visual for DBUY Store (global online store).',
      'MODE SELECTION:',
      `- Apply layout mode: ${templateModeName}.`,
      'CORE RULES (NON-NEGOTIABLE):',
      `1. REAL PRODUCTS ONLY: Use strictly the exact product appearances, shapes, logos, and colors from the provided reference images: ${productsListText}. Never invent extra products, never distort packaging, and never use generic placeholders.`,
      '2. REALISTIC CONTEXT: Show products in authentic human use or curated studio lifestyle scenes with realistic shadows, natural skin tones, accurate fabric/material textures, and crisp highlights. Avoid floating cutouts on flat empty red backgrounds and avoid AI plastic sheen.',
      `3. COLOR & THEME: Harmonize ambient lighting, backdrops, and subtle accent glows with ${themeLabel} (${paletteDesc}).`,
      '4. HTML-SAFE COMPOSITION: Keep corners and overlay zones clean and uncluttered. Do NOT render promotional text, promo codes (like DBUY10), prices, discount badges, or CTA buttons inside the generated image—those will be layered cleanly via HTML/CSS.',
      titleContext ? `CAMPAIGN CONTEXT: ${titleContext}.` : '',
      params.customPrompt ? `ADDITIONAL ART DIRECTION: ${params.customPrompt}` : '',
    ]
      .filter(Boolean)
      .join('\n');
  }

  return [
    `Design a high-resolution, ultra-clean e-commerce promotional campaign cover backdrop for a premium online storefront.`,
    `Campaign theme: "${params.title}"${params.headline ? ` — "${params.headline}"` : ''}${params.subheadline ? `. Mood: ${params.subheadline}` : ''}.`,
    `Layout style: ${params.layoutType}. Leave balanced dark negative space so overlaid UI headlines and product cards remain sharply legible.`,
    `Color palette & lighting: ${paletteDesc}.`,
    `Featured product categories/themes to harmonize visually with: ${productsListText}.`,
    params.customPrompt ? `Additional art direction: ${params.customPrompt}.` : '',
    `Composition: architectural studio stage, brushed glass and anodized metal surfaces, soft volumetric depth, subtle specular light streaks, modern flagship commercial photography aesthetic, ${params.aspectRatio} framing.`,
    `STRICT RULES: NO text, NO words, NO letters, NO numbers, NO watermarks, NO logos, NO prices, NO Christmas or holiday imagery, NO snowflakes, NO gift boxes, NO ribbons, NO ornaments, NO religious or seasonal references.`,
  ]
    .filter(Boolean)
    .join(' ');
}

export const onRequestOptions: PagesFunction<Env> = async ({ request }) => {
  return new Response(null, { status: 204, headers: getOrderCorsHeaders(request) });
};

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s.`));
    }, ms);
    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function inferImageMimeType(urlOrKey: string, fallback = 'image/jpeg'): string {
  const lower = urlOrKey.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return fallback;
}

async function resolveReferenceImageBlocks(
  products: { title: string; imageUrl: string }[],
  bucket: R2Bucket | undefined,
  requestOrigin: string
): Promise<{ type: 'image'; mime_type: string; data: string }[]> {
  const blocks: { type: 'image'; mime_type: string; data: string }[] = [];
  for (const prod of products) {
    if (blocks.length >= MAX_REFERENCE_IMAGES) break;
    const rawUrl = String(prod.imageUrl || '').trim();
    if (!rawUrl) continue;

    try {
      // 1. Inline data URL
      const dataMatch = rawUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp));base64,(.+)$/i);
      if (dataMatch) {
        const mime = dataMatch[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : dataMatch[1].toLowerCase();
        const b64 = dataMatch[2].trim();
        if (b64.length * 0.75 <= MAX_REF_IMAGE_BYTES) {
          blocks.push({ type: 'image', mime_type: mime, data: b64 });
        }
        continue;
      }

      // 2. Read-only R2 object lookup for `/api/images/...` or `/uploads/...`
      if (bucket && typeof bucket.get === 'function') {
        let r2Key = '';
        if (rawUrl.startsWith('/api/images/')) {
          r2Key = decodeURIComponent(rawUrl.slice('/api/images/'.length).split('?')[0]);
        } else if (rawUrl.startsWith('/uploads/')) {
          r2Key = decodeURIComponent(rawUrl.slice('/uploads/'.length).split('?')[0]);
        }
        if (r2Key && !r2Key.includes('..') && !r2Key.startsWith('/')) {
          const obj = await bucket.get(r2Key);
          if (obj) {
            const buf = await obj.arrayBuffer();
            if (buf.byteLength > 0 && buf.byteLength <= MAX_REF_IMAGE_BYTES) {
              const mime = String(obj.httpMetadata?.contentType || inferImageMimeType(r2Key));
              if (/^image\/(png|jpeg|webp)$/i.test(mime)) {
                blocks.push({ type: 'image', mime_type: mime.toLowerCase(), data: arrayBufferToBase64(buf) });
                continue;
              }
            }
          }
        }
      }

      // 3. Same-origin static asset fetch fallback (strictly relative `/uploads/...` or `/api/images/...`, never external SSRF)
      if (
        (rawUrl.startsWith('/uploads/') || rawUrl.startsWith('/api/images/')) &&
        !rawUrl.startsWith('//') &&
        requestOrigin
      ) {
        const assetUrl = `${requestOrigin}${rawUrl}`;
        const res = await fetch(assetUrl);
        if (res.ok) {
          const ct = String(res.headers.get('content-type') || inferImageMimeType(rawUrl)).split(';')[0].trim().toLowerCase();
          if (ct === 'image/png' || ct === 'image/jpeg' || ct === 'image/webp') {
            const buf = await res.arrayBuffer();
            if (buf.byteLength > 0 && buf.byteLength <= MAX_REF_IMAGE_BYTES) {
              blocks.push({ type: 'image', mime_type: ct, data: arrayBufferToBase64(buf) });
            }
          }
        }
      }
    } catch {
      // Never block generation if a single reference image cannot be read
    }
  }
  return blocks;
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  try {
    const auth = await verifyAdminRequestDetailed(request, env);
    if (!auth.authorized) {
      return jsonCollageResponse(
        request,
        { success: false, error: auth.reason || 'Unauthorized: Admin access required.' },
        auth.status || 401
      );
    }

    const parsedBody = await parseRequestJsonSafely(request);
    if (!parsedBody.ok) {
      return jsonCollageResponse(request, { success: false, error: parsedBody.error }, 400);
    }

    const apiKey = (env?.GEMINI_API_KEY || '').trim();
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return jsonCollageResponse(
        request,
        {
          success: false,
          error: 'GEMINI_API_KEY is not configured in Cloudflare Pages environment secrets.',
        },
        503
      );
    }

    const body = parsedBody.data || {};
    const campaignId = sanitizeSafeId(body.campaignId, 'campaign').slice(0, 40);
    const title = String(body.title || body.headline || 'Featured Tech Campaign').trim().slice(0, 140);
    const headline = String(body.headline || '').trim().slice(0, 120);
    const subheadline = String(body.subheadline || '').trim().slice(0, 180);
    const layoutType = String(body.layoutType || 'hero-pedestal').trim().slice(0, 40);
    const palette = normalizeCoverPalette(body.palette);
    const aspectRatio = normalizeCoverAspectRatio(body.aspectRatio);
    const customPrompt = String(body.customPrompt || '').trim().slice(0, 500);
    const masterPromptOverride = String(body.masterPromptOverride || '').trim().slice(0, 4000);
    const selectedProducts = Array.isArray(body.selectedProducts)
      ? body.selectedProducts
          .slice(0, 6)
          .map((p: any) => ({
            title: String(p?.title || '').trim().slice(0, 80),
            category: String(p?.category || '').trim().slice(0, 40),
            imageUrl: String(p?.imageUrl || p?.image || '').trim().slice(0, 4000),
          }))
          .filter((p: { title: string }) => Boolean(p.title))
      : [];

    const effectiveMode = resolveEffectivePromptMode(String(body.promptMode || 'auto'), layoutType);
    const prompt =
      masterPromptOverride ||
      buildCampaignCoverPrompt({
        effectiveMode,
        layoutType,
        palette,
        aspectRatio,
        title,
        headline,
        subheadline,
        customPrompt,
        selectedProducts,
      });

    const bucket = env?.R2 || env?.R2_BUCKET || env?.MEDIA_BUCKET || env?.BUCKET;
    let requestOrigin = '';
    try {
      requestOrigin = new URL(request.url).origin;
    } catch {}

    const refImageBlocks =
      effectiveMode === 'studio-backdrop'
        ? []
        : await resolveReferenceImageBlocks(selectedProducts, bucket, requestOrigin);

    const inputPayload: any =
      refImageBlocks.length > 0
        ? [
            ...refImageBlocks,
            {
              type: 'text',
              text: `${prompt}\n\nIMPORTANT: The ${refImageBlocks.length} attached image(s) above are the EXACT real product reference photos. Preserve their authentic shapes, colors, logos, textures, and proportions.`,
            },
          ]
        : prompt;

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const interaction = await withTimeout(
      ai.interactions.create({
        model: 'gemini-3.1-flash-lite-image',
        input: inputPayload,
        response_format: {
          type: 'image',
          aspect_ratio: aspectRatio,
        },
        store: false,
      }),
      GEMINI_IMAGE_TIMEOUT_MS,
      'Gemini campaign cover generation'
    );

    const img = interaction?.output_image;
    if (!img?.data) {
      return jsonCollageResponse(
        request,
        {
          success: false,
          error: 'Image generator returned no image data. Please refine your prompt and try again.',
        },
        502
      );
    }

    const mimeType = String(img.mime_type || 'image/png').toLowerCase();
    const ext = mimeType.includes('jpeg') || mimeType.includes('jpg')
      ? 'jpg'
      : mimeType.includes('webp')
      ? 'webp'
      : 'png';

    if (bucket && typeof bucket.put === 'function') {
      const fileName = `cover-${campaignId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`;
      const objectKey = `campaigns/covers/${fileName}`;
      const bytes = base64ToUint8Array(img.data);

      await bucket.put(objectKey, bytes, {
        httpMetadata: {
          contentType: mimeType,
          cacheControl: 'public, max-age=31536000, immutable',
        },
      });

      return jsonCollageResponse(request, {
        success: true,
        url: `/api/images/campaigns/covers/${fileName}`,
        key: objectKey,
        mimeType,
        aspectRatio,
        palette,
        promptMode: effectiveMode,
        referenceImagesUsed: refImageBlocks.length,
        storage: 'r2',
      });
    }

    // No R2 binding in this environment: return the real generated data URL (never a fake placeholder)
    return jsonCollageResponse(request, {
      success: true,
      url: `data:${mimeType};base64,${img.data}`,
      mimeType,
      aspectRatio,
      palette,
      promptMode: effectiveMode,
      referenceImagesUsed: refImageBlocks.length,
      storage: 'inline-data-url',
    });
  } catch (err: any) {
    const msg = String(err?.message || err || 'AI cover image generation failed.');
    const lower = msg.toLowerCase();
    const status = lower.includes('timed out')
      ? 504
      : lower.includes('429') || lower.includes('resource_exhausted')
      ? 429
      : lower.includes('403') || lower.includes('permission_denied') || lower.includes('api_key_invalid')
      ? 403
      : 500;
    console.error('[CF-AI-CAMPAIGN-COVER]', status, msg);
    return jsonCollageResponse(
      request,
      {
        success: false,
        error: msg,
      },
      status
    );
  }
};
