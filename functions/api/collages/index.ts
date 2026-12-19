// Cloudflare Pages Function: /api/collages
// GET: Public read-only list of saved homepage collages from additive `homepage_collages` table.
// POST: Authenticated admin save/publish to additive `homepage_collages` table.
// STRICT SAFETY: Never modifies `products`, `orders`, `billboards`, `users`, analytics, or R2.

import { verifyAdminRequestDetailed, getOrderCorsHeaders } from '../../_helpers/ordersDb';
import {
  ensureHomepageCollagesTable,
  jsonCollageResponse,
  listCollagesFromD1,
  parseRequestJsonSafely,
  sanitizeCollagePayload,
} from '../../_helpers/collagesDb';

interface Env {
  DB?: D1Database;
  ADMIN_SECRET_SLUG?: string;
  ADMIN_EMAIL?: string;
  ADMIN_EMAILS?: string;
}

export const onRequestOptions: PagesFunction<Env> = async ({ request }) => {
  return new Response(null, { status: 204, headers: getOrderCorsHeaders(request) });
};

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  try {
    if (!env?.DB) {
      return jsonCollageResponse(request, {
        success: true,
        collages: [],
        source: 'no-d1-binding',
      });
    }
    const collages = await listCollagesFromD1(env.DB);
    return jsonCollageResponse(request, {
      success: true,
      collages,
      source: 'd1',
    });
  } catch (err: any) {
    console.error('[CF-COLLAGES-GET]', err);
    return jsonCollageResponse(
      request,
      {
        success: false,
        collages: [],
        error: err?.message || 'Failed to load homepage collages from D1.',
      },
      500
    );
  }
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  try {
    const auth = await verifyAdminRequestDetailed(request, env);
    if (!auth.authorized) {
      return jsonCollageResponse(
        request,
        {
          success: false,
          error: auth.reason || 'Unauthorized: Admin access required.',
        },
        auth.status || 401
      );
    }

    if (!env?.DB) {
      return jsonCollageResponse(
        request,
        {
          success: false,
          error: 'Cloudflare D1 binding (DB) is not configured in this environment.',
        },
        503
      );
    }

    const parsedBody = await parseRequestJsonSafely(request);
    if (!parsedBody.ok) {
      return jsonCollageResponse(request, { success: false, error: parsedBody.error }, 400);
    }

    const collage = sanitizeCollagePayload(parsedBody.data);
    if (!collage) {
      return jsonCollageResponse(
        request,
        { success: false, error: 'Invalid collage payload.' },
        400
      );
    }

    if (collage.selectedProductIds.length < 2) {
      return jsonCollageResponse(
        request,
        {
          success: false,
          error: 'Please select at least 2 real catalog products before saving a collage.',
        },
        400
      );
    }

    await ensureHomepageCollagesTable(env.DB);

    if (collage.isActive) {
      await env.DB.prepare('UPDATE homepage_collages SET is_active = 0 WHERE is_active = 1').run();
    }

    await env.DB.prepare(
      `INSERT INTO homepage_collages (
        id, title, hero_title, hero_subtitle, promo_badge, promo_title,
        promo_code, cta_text, spotlight_title, layout_style,
        cards_json, selected_product_ids_json, theme_accent,
        is_active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        title = excluded.title,
        hero_title = excluded.hero_title,
        hero_subtitle = excluded.hero_subtitle,
        promo_badge = excluded.promo_badge,
        promo_title = excluded.promo_title,
        promo_code = excluded.promo_code,
        cta_text = excluded.cta_text,
        spotlight_title = excluded.spotlight_title,
        layout_style = excluded.layout_style,
        cards_json = excluded.cards_json,
        selected_product_ids_json = excluded.selected_product_ids_json,
        theme_accent = excluded.theme_accent,
        is_active = excluded.is_active,
        updated_at = excluded.updated_at`
    )
      .bind(
        collage.id,
        collage.title,
        collage.heroTitle,
        collage.heroSubtitle,
        collage.promoBadge,
        collage.promoTitle,
        collage.promoCode,
        collage.ctaText,
        collage.spotlightTitle,
        collage.layoutStyle,
        JSON.stringify(collage.cards),
        JSON.stringify(collage.selectedProductIds),
        collage.themeAccent,
        collage.isActive ? 1 : 0,
        collage.createdAt,
        collage.updatedAt
      )
      .run();

    const collages = await listCollagesFromD1(env.DB);
    return jsonCollageResponse(request, {
      success: true,
      collage,
      collages,
    });
  } catch (err: any) {
    console.error('[CF-COLLAGES-POST]', err);
    return jsonCollageResponse(
      request,
      {
        success: false,
        error: err?.message || 'Failed to save collage to D1.',
      },
      500
    );
  }
};
