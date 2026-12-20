// Cloudflare Pages Function: /api/ai/generate-promo-card-copy
// Generates accurate, product-specific copy for a Homepage Featured Promo Card using Gemini AI.
// STRICT SAFETY: Strictly read-only — never modifies D1 products, descriptions, images, or R2 media.

import { GoogleGenAI } from '@google/genai';
import { verifyAdminRequestDetailed, getOrderCorsHeaders } from '../../_helpers/ordersDb';

interface Env {
  DB?: D1Database;
  GEMINI_API_KEY?: string;
  GOOGLE_API_KEY?: string;
  ADMIN_SECRET_SLUG?: string;
  ADMIN_EMAIL?: string;
  ADMIN_EMAILS?: string;
}

type PromoTone = 'high-converting' | 'minimal' | 'urgent' | 'luxury';

interface NormalizedProductInput {
  id: string;
  title: string;
  category: string;
  price: number;
  originalPrice: number | null;
  discountPercent: number;
  badge: string;
}

const GEMINI_TIMEOUT_MS = 22000;

function jsonResponse(
  request: Request,
  payload: Record<string, unknown>,
  status = 200
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...getOrderCorsHeaders(request),
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
    },
  });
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

function containsNonEnglishScript(text: string): boolean {
  return /[\u10A0-\u10FF\u1C90-\u1CBF\u2D00-\u2D2F\u0400-\u04FF\u0530-\u058F\u0590-\u05FF\u0600-\u06FF\u0370-\u03FF\u0900-\u097F\u0E00-\u0E7F\u1100-\u11FF\u3040-\u30FF\u4E00-\u9FFF\uAC00-\uD7AF]/.test(
    text
  );
}

function extractJsonObject(raw: string): Record<string, any> | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fenced?.[1]) {
      try {
        return JSON.parse(fenced[1].trim());
      } catch {}
    }
    const objMatch = trimmed.match(/\{[\s\S]*\}/);
    if (objMatch?.[0]) {
      try {
        return JSON.parse(objMatch[0]);
      } catch {}
    }
    return null;
  }
}

function clampText(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/\s+/g, ' ').trim().slice(0, maxLen).trim();
}

function sanitizeCopyOutput(
  parsed: Record<string, any>,
  opts: {
    maxDiscountPercent: number;
    realPromoCode: string;
    fallbackCategory: string;
  }
): {
  label: string;
  headline: string;
  subtitle: string;
  pillBadge: string;
  imageBadge: string;
} | null {
  let label = clampText(parsed.label, 48).toUpperCase();
  let headline = clampText(parsed.headline, 80);
  let subtitle = clampText(parsed.subtitle, 160);
  let pillBadge = clampText(parsed.pillBadge, 40);
  let imageBadge = clampText(parsed.imageBadge, 32);

  if (!label) {
    label = (opts.fallbackCategory || 'FEATURED PICKS').toUpperCase().slice(0, 48);
  }
  if (!headline || !subtitle || !pillBadge || !imageBadge) {
    return null;
  }

  const combined = `${label} ${headline} ${subtitle} ${pillBadge} ${imageBadge}`;
  if (containsNonEnglishScript(combined)) {
    return null;
  }

  // Strictly prevent hallucinated percentage discounts when no selected item is discounted
  if (opts.maxDiscountPercent <= 0) {
    const stripFakeDiscount = (text: string) =>
      text
        .replace(/\b(?:up to\s*)?\d{1,3}\s*%\s*(?:off|discount|savings?)?\b/gi, '')
        .replace(/\bsave\s+\d{1,3}\s*%\b/gi, '')
        .replace(/\s*[·•|-]\s*(?=[·•|-]|$)/g, '')
        .replace(/\s{2,}/g, ' ')
        .trim();

    headline = stripFakeDiscount(headline) || headline;
    subtitle = stripFakeDiscount(subtitle) || 'Curated essentials · Ships worldwide · 24/7 support';
    if (/\d+\s*%/.test(pillBadge)) {
      pillBadge = opts.realPromoCode ? `Code: ${opts.realPromoCode}` : 'Shop Picks';
    }
    if (/\d+\s*%/.test(imageBadge)) {
      imageBadge = 'Top Picks';
    }
  }

  // Strictly prevent inventing a promo code when none was entered in "Copy Promo Code"
  if (!opts.realPromoCode) {
    if (/\b(?:code|promo|coupon)\b/i.test(pillBadge)) {
      pillBadge =
        opts.maxDiscountPercent > 0 ? `Save up to ${opts.maxDiscountPercent}%` : 'Shop Picks';
    }
    if (/\b(?:code|promo|coupon)\s*:\s*[A-Z0-9_-]{3,}/i.test(subtitle)) {
      subtitle = subtitle
        .replace(/\b(?:use\s+)?(?:promo\s+|coupon\s+)?code\s*[:#]?\s*[A-Z0-9_-]{3,}\b/gi, '')
        .replace(/\s{2,}/g, ' ')
        .trim();
    }
  }

  return {
    label: label.slice(0, 48),
    headline: headline.slice(0, 80),
    subtitle: subtitle.slice(0, 160),
    pillBadge: pillBadge.slice(0, 40),
    imageBadge: imageBadge.slice(0, 32),
  };
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  try {
    const auth = await verifyAdminRequestDetailed(request, env);
    if (!auth.authorized) {
      return jsonResponse(
        request,
        { success: false, error: auth.reason || 'Unauthorized: Admin access required.' },
        auth.status || 401
      );
    }

    const body: any = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return jsonResponse(request, { success: false, error: 'Invalid JSON request body.' }, 400);
    }

    const rawProducts = Array.isArray(body.selectedProducts) ? body.selectedProducts.slice(0, 12) : [];
    if (rawProducts.length === 0) {
      return jsonResponse(
        request,
        {
          success: false,
          error: 'Select at least 1 product for this card before generating copy with AI.',
        },
        400
      );
    }

    const rawKey = env?.GEMINI_API_KEY || env?.GOOGLE_API_KEY || '';
    const apiKey = rawKey && rawKey !== 'MY_GEMINI_API_KEY' ? String(rawKey).trim() : '';
    if (!apiKey) {
      return jsonResponse(
        request,
        {
          success: false,
          error: 'GEMINI_API_KEY is not configured in Cloudflare Pages environment secrets.',
        },
        503
      );
    }

    const toneRaw = String(body.tone || 'high-converting').trim().toLowerCase();
    const tone: PromoTone =
      toneRaw === 'minimal' || toneRaw === 'urgent' || toneRaw === 'luxury'
        ? toneRaw
        : 'high-converting';

    const realPromoCode = String(body.copyPromoCode || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 32);

    const normalizedProducts: NormalizedProductInput[] = rawProducts.map((p: any, idx: number) => {
      const price = Math.max(0, Number(p?.price) || 0);
      const rawOrig = Number(p?.originalPrice ?? p?.origPrice ?? p?.original_price ?? 0);
      const originalPrice =
        Number.isFinite(rawOrig) && rawOrig > price + 0.01 ? Math.round(rawOrig * 100) / 100 : null;
      const discountPercent =
        originalPrice && originalPrice > 0
          ? Math.max(1, Math.min(95, Math.round(((originalPrice - price) / originalPrice) * 100)))
          : 0;
      return {
        id: String(p?.id || `item-${idx + 1}`).trim().slice(0, 120),
        title: String(p?.title || p?.name || `Product ${idx + 1}`).trim().slice(0, 140),
        category: String(p?.category || '').trim().slice(0, 60),
        price: Math.round(price * 100) / 100,
        originalPrice,
        discountPercent,
        badge: String(p?.badge || '').trim().slice(0, 40),
      };
    });

    const maxDiscountPercent = normalizedProducts.reduce(
      (max, item) => (item.discountPercent > max ? item.discountPercent : max),
      0
    );

    const distinctCategories = Array.from(
      new Set(normalizedProducts.map((p) => p.category).filter(Boolean))
    );

    const toneGuidance: Record<PromoTone, string> = {
      'high-converting': 'Concise, high-converting e-commerce English — crisp benefits, clear value, punchy phrasing.',
      minimal: 'Ultra-clean, modern minimal storefront English — tight phrasing, zero fluff.',
      urgent: 'Action-oriented deal energy grounded strictly in the real products and real savings (if any).',
      luxury: 'Refined, editorial boutique English — elevated hardware/lifestyle tone, concise and confident.',
    };

    const prompt = `Generate accurate, high-converting copy for 1 vertical homepage promo card on dbuystore.com based ONLY on the real selected products below.

Tone: ${toneGuidance[tone]}
Existing Promo Code Entered by Admin: ${realPromoCode ? `"${realPromoCode}"` : 'NONE (do NOT invent any promo code)'}
Maximum Real Discount Across Selected Products: ${maxDiscountPercent > 0 ? `${maxDiscountPercent}%` : '0% (NONE on sale — do NOT mention any % off or discount)'}
Real Categories Present: ${distinctCategories.length > 0 ? distinctCategories.join(', ') : 'General'}

Selected Real Products (ONLY source of truth):
${JSON.stringify(normalizedProducts, null, 2)}

Strict Requirements:
1. ENGLISH ONLY.
2. STRICT PRODUCT ACCURACY: Mention ONLY product types, features, categories, and prices actually present in the Selected Real Products above. Never invent unrelated categories (e.g., never mention audio/microphones/bottles/serums unless actually in the selected products).
3. NO FAKE DISCOUNTS: Only mention a discount percentage if Maximum Real Discount > 0%, and never exceed ${maxDiscountPercent}%. If 0%, do NOT mention "% off" or percentage savings anywhere.
4. NO FAKE PROMO CODES: Only include a promo code if Existing Promo Code Entered by Admin is non-empty (${realPromoCode || 'none'}). Otherwise use a clean non-code pill like "Shop Picks", "Top Picks", "Ready to ship", or real savings if > 0%.
5. FIT THE CARD WITHOUT OVERFLOWING:
   - label (Top Label): 1–3 words, ALL UPPERCASE, matching the real category/product type of these items (max 28 chars).
   - headline (Headline): 3–5 words, catchy & specific to these exact products (max 48 chars).
   - subtitle (Subtitle): short 1–2 line summary (55–115 chars) accurately summarizing these specific products, real discount if any, and mentioning worldwide shipping or 24/7 support when fitting.
   - pillBadge (Pill Badge): 2–4 words (max 26 chars). ${realPromoCode ? `Include "Code: ${realPromoCode}" or highlight the code.` : 'NO promo code.'}
   - imageBadge (Image Area Badge): 2–3 words (max 22 chars, e.g., "Top Rated", "Best Sellers", "New Arrivals", "Free Shipping", "Fast Delivery").
6. ZERO seasonal/holiday/Christmas/winter references and ZERO physical store addresses.

Return strict JSON matching the schema.`;

    const responseSchema = {
      type: 'object',
      properties: {
        label: { type: 'string' },
        headline: { type: 'string' },
        subtitle: { type: 'string' },
        pillBadge: { type: 'string' },
        imageBadge: { type: 'string' },
      },
      required: ['label', 'headline', 'subtitle', 'pillBadge', 'imageBadge'],
    };

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const models = ['gemini-4-hydrogen', 'gemini-helium'];
    let lastError = 'AI promo copy generation failed.';
    let lastStatus = 502;

    for (const model of models) {
      try {
        const interaction: any = await withTimeout(
          ai.interactions.create({
            model,
            input: prompt,
            system_instruction:
              'You are a precision e-commerce copywriter for dbuystore.com. Output valid JSON strictly grounded in the provided selected products with zero invented categories, zero fake discounts, and zero fake promo codes.',
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: responseSchema,
            },
            generation_config: {
              thinking_level: 'low',
            },
            store: false,
          }),
          GEMINI_TIMEOUT_MS,
          'Gemini promo card copy generation'
        );

        const rawText = interaction?.output_text?.trim() || '';
        const parsed = extractJsonObject(rawText);
        if (!parsed) {
          lastStatus = 502;
          lastError = `Empty or invalid JSON returned by ${model}.`;
          continue;
        }

        const sanitized = sanitizeCopyOutput(parsed, {
          maxDiscountPercent,
          realPromoCode,
          fallbackCategory: distinctCategories[0] || 'FEATURED',
        });

        if (!sanitized) {
          lastStatus = 422;
          lastError = 'Generated copy did not pass validation; please try again.';
          continue;
        }

        return jsonResponse(request, {
          success: true,
          cardId: typeof body.cardId === 'string' ? body.cardId : undefined,
          modelUsed: model,
          data: sanitized,
        });
      } catch (err: any) {
        const msg = String(err?.message || err || 'AI generation failed.');
        const lower = msg.toLowerCase();
        lastStatus = lower.includes('timed out')
          ? 504
          : lower.includes('429') || lower.includes('resource_exhausted')
          ? 429
          : lower.includes('403') || lower.includes('permission_denied') || lower.includes('api_key_invalid')
          ? 403
          : 500;
        lastError = msg;
      }
    }

    return jsonResponse(
      request,
      { success: false, error: lastError },
      lastStatus >= 400 ? lastStatus : 502
    );
  } catch (err: any) {
    return jsonResponse(
      request,
      { success: false, error: err?.message || 'Unexpected error generating promo card copy.' },
      500
    );
  }
};
