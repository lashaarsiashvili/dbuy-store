// Cloudflare Pages Function: /api/collages/duplicate
// Duplicates an existing campaign inside `homepage_collages` as a new 'draft' row.

import { verifyAdminRequestDetailed, getOrderCorsHeaders } from '../../_helpers/ordersDb';
import {
  ensureHomepageCollagesTable,
  jsonCollageResponse,
  listCollagesFromD1,
  mapCollageRow,
  parseRequestJsonSafely,
  sanitizeSafeId,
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
      return jsonCollageResponse(request, { success: false, error: 'Campaign ID is required.' }, 400);
    }

    await ensureHomepageCollagesTable(env.DB);
    const existingRow = await env.DB.prepare('SELECT * FROM homepage_collages WHERE id = ? LIMIT 1')
      .bind(id)
      .first();
    if (!existingRow) {
      return jsonCollageResponse(request, { success: false, error: 'Campaign not found.' }, 404);
    }

    const original = mapCollageRow(existingRow);
    const allCurrent = await listCollagesFromD1(env.DB);
    const nextOrder = allCurrent.reduce((max, c) => Math.max(max, c.displayOrder + 1), 0);
    const nowIso = new Date().toISOString();
    const newId = sanitizeSafeId('', 'campaign');
    const copyTitle = `${original.title || original.headline || 'Campaign'} (Copy)`.slice(0, 160);

    const duplicated = {
      ...original,
      id: newId,
      title: copyTitle,
      status: 'draft' as const,
      isActive: false,
      is_active: false,
      displayOrder: nextOrder,
      display_order: nextOrder,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    await upsertCollageToD1(env.DB, duplicated);
    const collages = await listCollagesFromD1(env.DB);
    return jsonCollageResponse(request, { success: true, campaign: duplicated, collages });
  } catch (err: any) {
    console.error('[CF-COLLAGES-DUPLICATE]', err);
    return jsonCollageResponse(
      request,
      { success: false, error: err?.message || 'Failed to duplicate campaign.' },
      500
    );
  }
};
