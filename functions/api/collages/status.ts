// Cloudflare Pages Function: /api/collages/status
// Sets a single campaign's status ('active' | 'draft' | 'paused') independently.
// STRICT SAFETY: Only updates the additive `homepage_collages` table.

import { verifyAdminRequestDetailed, getOrderCorsHeaders } from '../../_helpers/ordersDb';
import {
  ensureHomepageCollagesTable,
  jsonCollageResponse,
  listCollagesFromD1,
  normalizeCampaignStatus,
  parseRequestJsonSafely,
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

    if (!env?.DB) {
      return jsonCollageResponse(
        request,
        { success: false, error: 'Cloudflare D1 binding (DB) is not configured.' },
        503
      );
    }

    const parsedBody = await parseRequestJsonSafely(request);
    if (!parsedBody.ok) {
      return jsonCollageResponse(request, { success: false, error: parsedBody.error }, 400);
    }

    const id = String(parsedBody.data?.id || '').trim();
    const rawStatus = String(parsedBody.data?.status || '').trim().toLowerCase();
    if (!id) {
      return jsonCollageResponse(request, { success: false, error: 'Campaign ID is required.' }, 400);
    }
    if (!['active', 'draft', 'paused'].includes(rawStatus)) {
      return jsonCollageResponse(
        request,
        { success: false, error: "Status must be 'active', 'draft', or 'paused'." },
        400
      );
    }

    const status = normalizeCampaignStatus(rawStatus);
    const isActive = status === 'active' ? 1 : 0;

    await ensureHomepageCollagesTable(env.DB);
    const existing = await env.DB.prepare('SELECT id FROM homepage_collages WHERE id = ? LIMIT 1')
      .bind(id)
      .first();
    if (!existing) {
      return jsonCollageResponse(request, { success: false, error: 'Campaign not found.' }, 404);
    }

    await env.DB.prepare(
      'UPDATE homepage_collages SET status = ?, is_active = ?, updated_at = ? WHERE id = ?'
    )
      .bind(status, isActive, new Date().toISOString(), id)
      .run();

    const collages = await listCollagesFromD1(env.DB);
    return jsonCollageResponse(request, { success: true, id, status, collages });
  } catch (err: any) {
    console.error('[CF-COLLAGES-STATUS]', err);
    return jsonCollageResponse(
      request,
      { success: false, error: err?.message || 'Failed to update campaign status.' },
      500
    );
  }
};
