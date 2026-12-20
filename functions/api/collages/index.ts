// Cloudflare Pages Function: /api/collages
// GET: Public read-only list of homepage campaigns (supports ?status=active).
// POST: Authenticated admin create/update in additive `homepage_collages` table.
// MULTI-CAMPAIGN: Saving or publishing one campaign NEVER deactivates other active campaigns.
// STRICT SAFETY: Never modifies `products`, `orders`, `billboards`, `users`, analytics, or existing R2 product media.

import { verifyAdminRequestDetailed, getOrderCorsHeaders } from '../../_helpers/ordersDb';
import {
  ensureHomepageCollagesTable,
  jsonCollageResponse,
  listCollagesFromD1,
  parseRequestJsonSafely,
  sanitizeCollagePayload,
  upsertCollageToD1,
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
    const url = new URL(request.url);
    const statusParam = (url.searchParams.get('status') || '').trim().toLowerCase();
    const activeOnly = statusParam === 'active';
    const collages = await listCollagesFromD1(env.DB, { activeOnly });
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
        error: err?.message || 'Failed to load homepage campaigns from D1.',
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
        { success: false, error: 'Invalid campaign payload.' },
        400
      );
    }

    if (collage.layoutType === 'vertical-category-card') {
      if (collage.status === 'active' && (collage.selectedProductIds.length < 4 || collage.selectedProductIds.length > 6)) {
        return jsonCollageResponse(
          request,
          {
            success: false,
            error: 'Select 4–6 real catalog products before publishing an active vertical category card.',
          },
          400
        );
      }
    } else if (collage.selectedProductIds.length < 2) {
      return jsonCollageResponse(
        request,
        {
          success: false,
          error: 'Please select at least 2 real catalog products before saving a campaign.',
        },
        400
      );
    }

    await ensureHomepageCollagesTable(env.DB);
    // Preserve other active campaigns — multi-campaign support never resets siblings to 0.
    await upsertCollageToD1(env.DB, collage);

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
        error: err?.message || 'Failed to save campaign to D1.',
      },
      500
    );
  }
};
