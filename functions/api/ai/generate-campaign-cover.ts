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

const GEMINI_IMAGE_TIMEOUT_MS = 45000;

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
    const selectedProducts = Array.isArray(body.selectedProducts)
      ? body.selectedProducts
          .slice(0, 6)
          .map((p: any) => ({
            title: String(p?.title || '').trim().slice(0, 80),
            category: String(p?.category || '').trim().slice(0, 40),
          }))
          .filter((p: { title: string }) => Boolean(p.title))
      : [];

    const productContext =
      selectedProducts.length > 0
        ? `Featured product categories/themes to harmonize visually with: ${selectedProducts
            .map((p: { title: string; category: string }) =>
              p.category ? `${p.title} (${p.category})` : p.title
            )
            .join(', ')}.`
        : 'Modern consumer electronics, wellness gear, and everyday carry lifestyle aesthetic.';

    const prompt = [
      `Design a high-resolution, ultra-clean e-commerce promotional campaign cover backdrop for a premium online storefront.`,
      `Campaign theme: "${title}"${headline ? ` — "${headline}"` : ''}${subheadline ? `. Mood: ${subheadline}` : ''}.`,
      `Layout style: ${layoutType}. Leave balanced dark negative space so overlaid UI headlines and product cards remain sharply legible.`,
      `Color palette & lighting: ${PALETTE_PROMPTS[palette]}.`,
      productContext,
      customPrompt ? `Additional art direction: ${customPrompt}.` : '',
      `Composition: architectural studio stage, brushed glass and anodized metal surfaces, soft volumetric depth, subtle specular light streaks, modern flagship commercial photography aesthetic, ${aspectRatio} framing.`,
      `STRICT RULES: NO text, NO words, NO letters, NO numbers, NO watermarks, NO logos, NO prices, NO Christmas or holiday imagery, NO snowflakes, NO gift boxes, NO ribbons, NO ornaments, NO religious or seasonal references.`,
    ]
      .filter(Boolean)
      .join(' ');

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const interaction = await withTimeout(
      ai.interactions.create({
        model: 'gemini-3.1-flash-lite-image',
        input: prompt,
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

    const bucket = env?.R2 || env?.R2_BUCKET || env?.MEDIA_BUCKET || env?.BUCKET;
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
