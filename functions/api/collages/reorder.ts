// Cloudflare Pages Function: /api/collages/reorder
// Updates display_order for multiple campaigns in the additive `homepage_collages` table.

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

    const orderedIds = Array.isArray(parsedBody.data?.orderedIds)
      ? parsedBody.data.orderedIds.map((x: unknown) => String(x || '').trim()).filter(Boolean)
      : [];

    if (orderedIds.length === 0) {
      return jsonCollageResponse(
        request,
        { success: false, error: 'orderedIds array is required.' },
        400
      );
    }

    await ensureHomepageCollagesTable(env.DB);
    const nowIso = new Date().toISOString();
    const stmts = orderedIds.map((id: string, idx: number) =>
      env.DB!.prepare(
        'UPDATE homepage_collages SET display_order = ?, updated_at = ? WHERE id = ?'
      ).bind(idx, nowIso, id)
    );
    if (typeof env.DB.batch === 'function') {
      await env.DB.batch(stmts);
    } else {
      for (const stmt of stmts) {
        await stmt.run();
      }
    }

    const collages = await listCollagesFromD1(env.DB);
    return jsonCollageResponse(request, { success: true, collages });
  } catch (err: any) {
    console.error('[CF-COLLAGES-REORDER]', err);
    return jsonCollageResponse(
      request,
      { success: false, error: err?.message || 'Failed to reorder campaigns.' },
      500
    );
  }
};
