// Cloudflare Pages Function: /api/ai/generate-collage
// Generates cohesive multi-product promotional copy & composition coordinates using Gemini AI.
// STRICT SAFETY: Read-only against existing D1 products (if queried). Never modifies products or R2.
// Always returns a valid JSON body with explicit HTTP status codes (never empty).

import { GoogleGenAI } from '@google/genai';
import { verifyAdminRequestDetailed, getOrderCorsHeaders } from '../../_helpers/ordersDb';
import {
  jsonCollageResponse,
  normalizeLayoutStyle,
  parseRequestJsonSafely,
  sanitizeCards,
} from '../../_helpers/collagesDb';

interface Env {
  DB?: D1Database;
  GEMINI_API_KEY?: string;
  ADMIN_SECRET_SLUG?: string;
  ADMIN_EMAIL?: string;
  ADMIN_EMAILS?: string;
}

const GEMINI_TIMEOUT_MS = 25000;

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

    const body = parsedBody.data || {};
    const layoutStyle = normalizeLayoutStyle(body.layoutStyle);
    const campaignGoal = String(body.campaignGoal || 'Featured multi-product value showcase').trim().slice(0, 240);
    const promoCode = String(body.promoCode || 'DBUY10').trim().toUpperCase().slice(0, 32) || 'DBUY10';
    const rawProducts = Array.isArray(body.selectedProducts) ? body.selectedProducts.slice(0, 6) : [];

    if (rawProducts.length < 2) {
      return jsonCollageResponse(
        request,
        {
          success: false,
          error: 'Select at least 2 real catalog products (2–6 recommended) to generate a multi-product composition.',
        },
        400
      );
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

    const normalizedProducts = rawProducts.map((p: any, idx: number) => ({
      id: String(p?.id || '').trim(),
      title: String(p?.title || p?.name || `Product ${idx + 1}`).trim().slice(0, 120),
      category: String(p?.category || '').trim().slice(0, 60),
      price: Number.isFinite(Number(p?.price)) ? Number(p.price) : 0,
      originalPrice:
        Number.isFinite(Number(p?.originalPrice ?? p?.origPrice)) && Number(p?.originalPrice ?? p?.origPrice) > Number(p?.price || 0)
          ? Number(p?.originalPrice ?? p?.origPrice)
          : null,
      isHero: idx === 0,
    }));

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const styleGuidance: Record<string, string> = {
      'vertical-category-card':
        'Rounded Vertical Category Card: Return a crisp 2-line heroTitle (4–5 words total, split naturally on 2 short lines), a short heroSubtitle (6–10 words referencing global shipping or 24/7 support with ZERO physical address), and a concise promoBadge (2–3 words, e.g. "Code: DBUY10", "Save on favorites", "Ready to ship"). Keep ZERO holiday or seasonal references.',
      'lifestyle-bento':
        'Lifestyle Split Grid (Bento / 2x2): Left column has flagship campaign headline and CTA; right 62% width is an asymmetrical Bento grid with item 0 as the large hero lifestyle tile (role="hero") and items 1-3 as crisp supporting detail tiles (role="tile"). Keep badgeText concise like "-20%", "Top Pick", or "Best Seller" only when backed by real pricing.',
      'before-after':
        'Before / After Setup Transformation: Dramatic split transformation banner contrasting an ordinary cluttered everyday setup (left) with an upgraded modern setup featuring the selected products (right). Emphasize upgrade/transformation benefit in heroTitle and concise product highlights.',
      'occasion-strip':
        'Occasion & Price 4-Card Strip: Amazon-style 4-card vertical deal strip with clean top and bottom overlay zones. Use concise category/occasion cardSubtitle labels (e.g. "Under $25" ONLY if price < 25, "Best Sellers", "Value Pick", "Tech Deals") and short punchy cardTitle.',
      'hero-pedestal':
        'Hero Pedestal Showcase: item 0 is the dominant foreground hero product (role="hero", x=50, y=54, scale=1.08-1.16, zIndex=6). Companion items sit symmetrically behind it on glowing podiums (x staggered 16-84, y=38-50, scale=0.76-0.92, zIndex=2-4).',
      'diagonal-action':
        'Diagonal Action Collage: overlapping tilted product cards cascading diagonally across the stage with subtle rotation (-8 to +8 degrees), crisp outlines, and layered zIndex (2-6).',
      'split-bundle':
        'Split Bundle Comparison: balanced side-by-side layout highlighting Complete Setup / Best Value Bundle with combined savings callout. Arrange cards cleanly across x=18-82, rotation=0.',
      'spotlight-grid':
        '2x2 / 3x2 Spotlight Grid: crisp Amazon-style crimson mega-deals tile composition with punchy short card titles and individual discount or highlight badges.',
    };

    const prompt = `You are a senior e-commerce art director and copywriter for www.dbuystore.com.
Design a cohesive, high-converting promotional banner composition for this exact set of real catalog products.

Composition Style: ${layoutStyle}
Layout Guidance: ${styleGuidance[layoutStyle]}
Campaign Goal: ${campaignGoal}
Promo Code: ${promoCode}

Selected Real Products (preserve exact productId values):
${JSON.stringify(normalizedProducts, null, 2)}

Strict Rules:
- Strictly English only.
- ZERO seasonal, holiday, Christmas, winter, snowflake, gift-box, ornament, or religious references.
- Do NOT invent fake prices or fake discounts. Only reference a percentage off if originalPrice > price is actually provided above.
- Keep heroTitle punchy (4-9 words), heroSubtitle crisp (10-18 words), promoBadge short (2-4 words), ctaText direct (2-4 words).
- Return one entry in "cards" for every selected product, using its exact "productId". Keep product 0 as role "hero" unless another item clearly fits better.

Return JSON matching the schema.`;

    const responseSchema = {
      type: 'object',
      properties: {
        heroTitle: { type: 'string' },
        heroSubtitle: { type: 'string' },
        promoBadge: { type: 'string' },
        promoTitle: { type: 'string' },
        spotlightTitle: { type: 'string' },
        ctaText: { type: 'string' },
        cards: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              productId: { type: 'string' },
              role: { type: 'string', enum: ['hero', 'companion', 'tile'] },
              cardTitle: { type: 'string' },
              cardSubtitle: { type: 'string' },
              badgeText: { type: 'string' },
              ctaText: { type: 'string' },
              x: { type: 'number' },
              y: { type: 'number' },
              scale: { type: 'number' },
              rotation: { type: 'number' },
              zIndex: { type: 'integer' },
            },
            required: ['productId', 'role', 'cardTitle', 'cardSubtitle', 'badgeText', 'ctaText', 'x', 'y', 'scale', 'rotation', 'zIndex'],
          },
        },
      },
      required: ['heroTitle', 'heroSubtitle', 'promoBadge', 'promoTitle', 'spotlightTitle', 'ctaText', 'cards'],
    };

    const interaction = await withTimeout(
      ai.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction:
          'You are a conversion-focused e-commerce art director. Always output valid JSON strictly in English with zero holiday or seasonal references.',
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
      'Gemini collage generation'
    );

    const rawText = interaction?.output_text?.trim() || '';
    const parsed = extractJsonObject(rawText);
    if (!parsed) {
      return jsonCollageResponse(
        request,
        {
          success: false,
          error: 'Gemini returned an empty or unreadable JSON response. Please try generating again.',
        },
        502
      );
    }

    const sanitizedCards = sanitizeCards(parsed.cards);
    const validIds = new Set(normalizedProducts.map((p: { id: string }) => p.id));
    const alignedCards = sanitizedCards.filter((c) => validIds.has(c.productId));
    const usedIds = new Set(alignedCards.map((c) => c.productId));

    // Ensure every selected product appears in the composition output
    normalizedProducts.forEach((p: { id: string; title: string; category: string; price: number; originalPrice: number | null }, idx: number) => {
      if (!usedIds.has(p.id)) {
        const discountPct =
          p.originalPrice && p.originalPrice > p.price
            ? Math.round(((p.originalPrice - p.price) / p.originalPrice) * 100)
            : 0;
        alignedCards.push({
          productId: p.id,
          role: idx === 0 ? 'hero' : layoutStyle === 'spotlight-grid' ? 'tile' : 'companion',
          cardTitle: p.title.slice(0, 48),
          cardSubtitle: p.category || 'Featured Selection',
          badgeText: discountPct > 0 ? `Save ${discountPct}%` : idx === 0 ? 'Hero Pick' : 'Featured',
          ctaText: 'View Deal',
          x: idx === 0 ? 50 : Math.min(84, 18 + idx * 16),
          y: idx === 0 ? 52 : 44,
          scale: idx === 0 ? 1.1 : 0.86,
          rotation: layoutStyle === 'diagonal-action' ? (idx % 2 === 0 ? -4 : 4) : 0,
          zIndex: idx === 0 ? 6 : 3,
        });
      }
    });

    return jsonCollageResponse(request, {
      success: true,
      layoutStyle,
      generated: {
        heroTitle: String(parsed.heroTitle || '').trim() || 'Featured Tech Lineup',
        heroSubtitle: String(parsed.heroSubtitle || '').trim() || 'Handpicked catalog essentials ready to ship worldwide.',
        promoBadge: String(parsed.promoBadge || '').trim() || 'Curated Bundle',
        promoTitle: String(parsed.promoTitle || '').trim() || `Apply ${promoCode} at checkout for instant savings`,
        spotlightTitle: String(parsed.spotlightTitle || '').trim() || 'Selected Highlights',
        ctaText: String(parsed.ctaText || '').trim() || 'Shop All Deals',
        promoCode,
        layoutStyle,
        cards: alignedCards,
      },
    });
  } catch (err: any) {
    const msg = String(err?.message || err || 'AI collage generation failed.');
    const lower = msg.toLowerCase();
    const status = lower.includes('timed out')
      ? 504
      : lower.includes('429') || lower.includes('resource_exhausted')
      ? 429
      : lower.includes('403') || lower.includes('permission_denied') || lower.includes('api_key_invalid')
      ? 403
      : 500;
    console.error('[CF-AI-COLLAGE-GEN]', status, msg);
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
