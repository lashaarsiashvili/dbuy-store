// Cloudflare Pages Function: /api/promotions
// GET: Public read-only fetch of global promotion & badge state from `store_kv['promotions_config_v1']`.
// POST / PUT: Authenticated admin save to `store_kv['promotions_config_v1']`.
// STRICT SAFETY: Additive single-key write to `store_kv` only.
// NEVER touches, modifies, or deletes `products`, `orders`, `billboards`, `users`, `product_reviews`, analytics, or R2 media.

import { verifyAdminRequestDetailed, getOrderCorsHeaders } from '../_helpers/ordersDb';

interface Env {
  DB?: D1Database;
  ADMIN_SECRET_SLUG?: string;
  ADMIN_EMAIL?: string;
  ADMIN_EMAILS?: string;
}

const KV_KEY = 'promotions_config_v1';

const ALLOWED_PRESET_IDS = new Set([
  'Black Friday',
  'Cyber Monday',
  'Grand Sale',
  'Flash Sale',
  'Hot Deal',
  'Holiday Sale',
]);

const ALLOWED_OVERRIDE_LABELS = new Set([
  '',
  'Black Friday',
  'Cyber Monday',
  'Grand Sale',
  'Hot Deal',
  'Flash Sale',
  'Holiday Sale',
  'New Arrival',
  'Best Seller',
  'Trending',
  'Sale',
]);

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const NO_CACHE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  Pragma: 'no-cache',
  Expires: '0',
};

interface PersistedPromotionState {
  global_promo_enabled: boolean;
  active_preset_id: string | null;
  product_overrides: Record<string, string>;
  updated_at: string | null;
}

const EMPTY_PROMOTION_STATE: PersistedPromotionState = {
  global_promo_enabled: false,
  active_preset_id: null,
  product_overrides: {},
  updated_at: null,
};

function jsonResponse(
  request: Request,
  payload: Record<string, unknown>,
  status = 200
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...getOrderCorsHeaders(request),
      ...NO_CACHE_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

function sanitizeOverrides(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const clean: Record<string, string> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= 2000) break;
    const key = String(k || '').trim();
    if (!key || key.length > 160 || FORBIDDEN_KEYS.has(key)) continue;
    if (typeof v !== 'string') continue;
    const val = v.trim();
    if (!ALLOWED_OVERRIDE_LABELS.has(val)) continue;
    clean[key] = val;
    count += 1;
  }
  return clean;
}

function parseStoredRecord(rawJson: unknown): PersistedPromotionState {
  if (!rawJson || typeof rawJson !== 'string') return { ...EMPTY_PROMOTION_STATE, product_overrides: {} };
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object') {
      return { ...EMPTY_PROMOTION_STATE, product_overrides: {} };
    }
    const rawEnabled =
      typeof parsed.global_promo_enabled === 'boolean'
        ? parsed.global_promo_enabled
        : typeof parsed.globalEnabled === 'boolean'
        ? parsed.globalEnabled
        : false;
    const rawPresetCandidate =
      parsed.active_preset_id !== undefined
        ? parsed.active_preset_id
        : parsed.activeCampaign;
    const activePresetId =
      typeof rawPresetCandidate === 'string' && ALLOWED_PRESET_IDS.has(rawPresetCandidate.trim())
        ? rawPresetCandidate.trim()
        : null;
    const productOverrides = sanitizeOverrides(
      parsed.product_overrides ?? parsed.productOverrides
    );
    const updatedAt =
      typeof parsed.updated_at === 'string'
        ? parsed.updated_at
        : typeof parsed.updatedAt === 'string'
        ? parsed.updatedAt
        : null;

    return {
      global_promo_enabled: rawEnabled && activePresetId !== null,
      active_preset_id: rawEnabled && activePresetId !== null ? activePresetId : null,
      product_overrides: productOverrides,
      updated_at: updatedAt,
    };
  } catch {
    return { ...EMPTY_PROMOTION_STATE, product_overrides: {} };
  }
}

export const onRequestOptions: PagesFunction<Env> = async ({ request }) => {
  return new Response(null, {
    status: 204,
    headers: {
      ...getOrderCorsHeaders(request),
      ...NO_CACHE_HEADERS,
    },
  });
};

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  try {
    if (!env?.DB) {
      return jsonResponse(request, {
        success: true,
        promotions: { ...EMPTY_PROMOTION_STATE, product_overrides: {} },
        ...EMPTY_PROMOTION_STATE,
        source: 'no-d1-binding',
      });
    }

    const row: any = await env.DB.prepare('SELECT value FROM store_kv WHERE key = ? LIMIT 1')
      .bind(KV_KEY)
      .first()
      .catch(() => null);

    const state = row?.value
      ? parseStoredRecord(String(row.value))
      : { ...EMPTY_PROMOTION_STATE, product_overrides: {} };

    return jsonResponse(request, {
      success: true,
      promotions: state,
      ...state,
      source: 'd1',
    });
  } catch (err: any) {
    console.error('[CF-PROMOTIONS-GET]', err);
    return jsonResponse(
      request,
      {
        success: false,
        error: err?.message || 'Failed to load promotions configuration.',
      },
      500
    );
  }
};

async function handleSave({ request, env }: { request: Request; env: Env }): Promise<Response> {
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

    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return jsonResponse(request, { success: false, error: 'Invalid payload.' }, 400);
    }

    const rawEnabled =
      typeof body.global_promo_enabled === 'boolean'
        ? body.global_promo_enabled
        : typeof body.globalEnabled === 'boolean'
        ? body.globalEnabled
        : null;

    if (rawEnabled === null) {
      return jsonResponse(
        request,
        { success: false, error: 'Payload must include boolean "global_promo_enabled".' },
        400
      );
    }

    const rawPreset =
      body.active_preset_id !== undefined ? body.active_preset_id : body.activeCampaign;

    let activePresetId: string | null = null;
    if (rawPreset === null || rawPreset === undefined || rawPreset === '') {
      activePresetId = null;
    } else if (typeof rawPreset === 'string' && ALLOWED_PRESET_IDS.has(rawPreset.trim())) {
      activePresetId = rawPreset.trim();
    } else {
      return jsonResponse(
        request,
        { success: false, error: 'Invalid "active_preset_id" value.' },
        400
      );
    }

    if (rawEnabled && !activePresetId) {
      return jsonResponse(
        request,
        {
          success: false,
          error: 'A valid "active_preset_id" is required when enabling global promotions.',
        },
        400
      );
    }

    const hasOverridesInput =
      Object.prototype.hasOwnProperty.call(body, 'product_overrides') ||
      Object.prototype.hasOwnProperty.call(body, 'productOverrides');
    if (hasOverridesInput) {
      const candidate = body.product_overrides ?? body.productOverrides;
      if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
        return jsonResponse(
          request,
          { success: false, error: '"product_overrides" must be a plain object.' },
          400
        );
      }
    }

    const overrides = hasOverridesInput
      ? sanitizeOverrides(body.product_overrides ?? body.productOverrides)
      : {};

    const updatedAt = new Date().toISOString();
    const record: PersistedPromotionState = {
      global_promo_enabled: rawEnabled,
      active_preset_id: rawEnabled ? activePresetId : null,
      product_overrides: overrides,
      updated_at: updatedAt,
    };

    // Strictly additive single-key write to store_kv — never touches products, orders, users, reviews, analytics, or R2.
    await env.DB.prepare('CREATE TABLE IF NOT EXISTS store_kv (key TEXT PRIMARY KEY, value TEXT)').run();
    await env.DB.prepare('INSERT OR REPLACE INTO store_kv (key, value) VALUES (?, ?)')
      .bind(KV_KEY, JSON.stringify(record))
      .run();

    return jsonResponse(request, {
      success: true,
      promotions: record,
      ...record,
      source: 'd1',
    });
  } catch (err: any) {
    console.error('[CF-PROMOTIONS-SAVE]', err);
    return jsonResponse(
      request,
      {
        success: false,
        error: err?.message || 'Failed to save promotions configuration.',
      },
      500
    );
  }
}

export const onRequestPost: PagesFunction<Env> = handleSave;
export const onRequestPut: PagesFunction<Env> = handleSave;
