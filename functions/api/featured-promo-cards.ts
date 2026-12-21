// Cloudflare Pages Function: /api/featured-promo-cards
// GET: Public read-only fetch of the 4 homepage Featured Promo Cards settings from `store_kv['featured_promo_cards_v1']`.
// POST: Authenticated admin save to `store_kv['featured_promo_cards_v1']`.
// STRICT SAFETY: NEVER modifies, overwrites, or deletes `products`, `orders`, `billboards`, `users`, analytics, or R2 media.

import { verifyAdminRequestDetailed, getOrderCorsHeaders } from '../_helpers/ordersDb';

interface Env {
  DB?: D1Database;
  ADMIN_SECRET_SLUG?: string;
  ADMIN_EMAIL?: string;
  ADMIN_EMAILS?: string;
}

const KV_KEY = 'featured_promo_cards_v1';
const ALLOWED_CARD_IDS = [
  'promo-gaming',
  'promo-smart-bottles',
  'promo-beauty-health',
  'promo-smart-tech',
] as const;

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
      Pragma: 'no-cache',
      Expires: '0',
    },
  });
}

function clampString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function sanitizeHex(val: unknown, fallback: string): string {
  const s = typeof val === 'string' ? val.trim() : '';
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s : fallback;
}

function sanitizeCardsPayload(raw: unknown): Array<Record<string, unknown>> | null {
  if (!Array.isArray(raw)) return null;
  const byId = new Map<string, any>();
  for (const item of raw) {
    if (item && typeof item === 'object' && typeof (item as any).id === 'string') {
      byId.set((item as any).id, item);
    }
  }

  const defaults: Record<
    string,
    {
      label: string;
      headline: string;
      subtitle: string;
      pillBadge: string;
      copyPromoCode: string;
      imageBadge: string;
      themeBgTop: string;
      themeBgBottom: string;
      emptySlotBg: string;
      imageBadgeBg: string;
      imageBadgeText: string;
    }
  > = {
    'promo-gaming': {
      label: 'GAMING',
      headline: 'Level up your gaming setup',
      subtitle: 'Pro gear & broadcast audio · Up to 20% off worldwide',
      pillBadge: 'Code: DBUY10',
      copyPromoCode: 'DBUY10',
      imageBadge: 'Delivered fast',
      themeBgTop: '#80101B',
      themeBgBottom: '#5A0811',
      emptySlotBg: '#46060D',
      imageBadgeBg: '#FBE4E6',
      imageBadgeText: '#1D1214',
    },
    'promo-smart-bottles': {
      label: 'SMART BOTTLES',
      headline: 'Daily hydration essentials',
      subtitle: 'Insulated & LED bottles up to 37% off · Ships worldwide',
      pillBadge: 'Save on favorites',
      copyPromoCode: '',
      imageBadge: 'Best Sellers',
      themeBgTop: '#CF3822',
      themeBgBottom: '#A62715',
      emptySlotBg: '#841E10',
      imageBadgeBg: '#FDE6DE',
      imageBadgeText: '#241410',
    },
    'promo-beauty-health': {
      label: 'BEAUTY & HEALTH',
      headline: 'Everyday glow & recovery',
      subtitle: 'Serums, collagen & wellness · Save 25% · 24/7 support',
      pillBadge: 'Ready to ship',
      copyPromoCode: '',
      imageBadge: 'Top Rated',
      themeBgTop: '#182D47',
      themeBgBottom: '#101E30',
      emptySlotBg: '#0B1522',
      imageBadgeBg: '#E3ECF5',
      imageBadgeText: '#101D2C',
    },
    'promo-smart-tech': {
      label: 'SMART TECH & AUDIO',
      headline: 'Smart tech & daily picks',
      subtitle: 'Smart mugs, 4K dash cams & trackers · Worldwide shipping',
      pillBadge: 'Limited time',
      copyPromoCode: '',
      imageBadge: 'Free Shipping',
      themeBgTop: '#094F30',
      themeBgBottom: '#053620',
      emptySlotBg: '#032415',
      imageBadgeBg: '#DCF5E7',
      imageBadgeText: '#0C2318',
    },
  };

  const nowIso = new Date().toISOString();

  return ALLOWED_CARD_IDS.map((id) => {
    const def = defaults[id];
    const entry = byId.get(id) || {};
    const seen = new Set<string>();
    const selectedProductIds: string[] = [];
    if (Array.isArray(entry.selectedProductIds)) {
      for (const pid of entry.selectedProductIds) {
        const cleanId = String(pid || '').trim();
        if (!cleanId || cleanId.length > 160 || seen.has(cleanId)) continue;
        seen.add(cleanId);
        selectedProductIds.push(cleanId);
        if (selectedProductIds.length >= 12) break;
      }
    }

    return {
      id,
      label: clampString(entry.label, 48) || def.label,
      headline: clampString(entry.headline, 80) || def.headline,
      subtitle: clampString(entry.subtitle, 160) || def.subtitle,
      pillBadge: typeof entry.pillBadge === 'string' ? clampString(entry.pillBadge, 40) : def.pillBadge,
      copyPromoCode:
        typeof entry.copyPromoCode === 'string'
          ? clampString(entry.copyPromoCode, 32).toUpperCase()
          : def.copyPromoCode,
      imageBadge:
        typeof entry.imageBadge === 'string' ? clampString(entry.imageBadge, 32) : def.imageBadge,
      themeBgTop: sanitizeHex(entry.themeBgTop, def.themeBgTop),
      themeBgBottom: sanitizeHex(entry.themeBgBottom, def.themeBgBottom),
      emptySlotBg: sanitizeHex(entry.emptySlotBg, def.emptySlotBg),
      imageBadgeBg: sanitizeHex(entry.imageBadgeBg, def.imageBadgeBg),
      imageBadgeText: sanitizeHex(entry.imageBadgeText, def.imageBadgeText),
      selectedProductIds,
      updatedAt: nowIso,
    };
  });
}

export const onRequestOptions: PagesFunction<Env> = async ({ request }) => {
  return new Response(null, { status: 204, headers: getOrderCorsHeaders(request) });
};

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  try {
    if (!env?.DB) {
      return jsonResponse(request, {
        success: true,
        cards: null,
        source: 'no-d1-binding',
      });
    }

    const row: any = await env.DB.prepare('SELECT value FROM store_kv WHERE key = ? LIMIT 1')
      .bind(KV_KEY)
      .first()
      .catch(() => null);

    if (!row?.value) {
      return jsonResponse(request, {
        success: true,
        cards: null,
        source: 'd1',
      });
    }

    const parsed = JSON.parse(String(row.value));
    const cards = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.cards) ? parsed.cards : null;

    return jsonResponse(request, {
      success: true,
      cards,
      updatedAt: parsed?.updatedAt || null,
      source: 'd1',
    });
  } catch (err: any) {
    console.error('[CF-FEATURED-PROMO-CARDS-GET]', err);
    return jsonResponse(
      request,
      {
        success: false,
        cards: null,
        error: err?.message || 'Failed to load featured promo cards.',
      },
      500
    );
  }
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  try {
    const auth = await verifyAdminRequestDetailed(request, env);
    if (!auth.authorized) {
      return jsonResponse(
        request,
        {
          success: false,
          error: auth.reason || 'Unauthorized: Admin access required.',
        },
        auth.status || 401
      );
    }

    if (!env?.DB) {
      return jsonResponse(
        request,
        {
          success: false,
          error: 'Cloudflare D1 binding (DB) is not configured in this environment.',
        },
        503
      );
    }

    let body: any = null;
    try {
      body = await request.json();
    } catch {
      return jsonResponse(request, { success: false, error: 'Invalid JSON request body.' }, 400);
    }

    const sanitizedCards = sanitizeCardsPayload(body?.cards);
    if (!sanitizedCards) {
      return jsonResponse(
        request,
        { success: false, error: 'Payload must include a "cards" array.' },
        400
      );
    }

    const updatedAt = new Date().toISOString();
    const record = JSON.stringify({ cards: sanitizedCards, updatedAt });

    // Strictly additive single-key write to store_kv — never touches products, orders, users, or R2.
    await env.DB.prepare('CREATE TABLE IF NOT EXISTS store_kv (key TEXT PRIMARY KEY, value TEXT)').run();
    await env.DB.prepare('INSERT OR REPLACE INTO store_kv (key, value) VALUES (?, ?)')
      .bind(KV_KEY, record)
      .run();

    return jsonResponse(request, {
      success: true,
      cards: sanitizedCards,
      updatedAt,
      source: 'd1',
    });
  } catch (err: any) {
    console.error('[CF-FEATURED-PROMO-CARDS-POST]', err);
    return jsonResponse(
      request,
      {
        success: false,
        error: err?.message || 'Failed to save featured promo cards.',
      },
      500
    );
  }
};
