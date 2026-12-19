// Cloudflare Pages Function: /api/collages/activate
// Marks one collage in the additive `homepage_collages` table as active.
// STRICT SAFETY: Never touches `products`, `orders`, `billboards`, `users`, analytics, or R2.

import { verifyAdminRequestDetailed, getOrderCorsHeaders } from '../../_helpers/ordersDb';
import {
  ensureHomepageCollagesTable,
  jsonCollageResponse,
  listCollagesFromD1,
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
    if (!id) {
      return jsonCollageResponse(request, { success: false, error: 'Collage ID is required.' }, 400);
    }

    await ensureHomepageCollagesTable(env.DB);
    const existing = await env.DB.prepare('SELECT id FROM homepage_collages WHERE id = ? LIMIT 1')
      .bind(id)
      .first();
    if (!existing) {
      return jsonCollageResponse(request, { success: false, error: 'Collage not found.' }, 404);
    }

    const nowIso = new Date().toISOString();
    await env.DB.prepare('UPDATE homepage_collages SET is_active = 0 WHERE is_active = 1').run();
    await env.DB.prepare('UPDATE homepage_collages SET is_active = 1, updated_at = ? WHERE id = ?')
      .bind(nowIso, id)
      .run();

    const collages = await listCollagesFromD1(env.DB);
    return jsonCollageResponse(request, { success: true, activeId: id, collages });
  } catch (err: any) {
    console.error('[CF-COLLAGES-ACTIVATE]', err);
    return jsonCollageResponse(
      request,
      { success: false, error: err?.message || 'Failed to activate collage.' },
      500
    );
  }
};
