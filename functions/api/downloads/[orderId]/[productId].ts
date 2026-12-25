// Secure Download Endpoint: GET /api/downloads/:orderId/:productId
// Verifies authentication, order ownership, order.status === 'paid', item type === 'digital',
// atomically checks & increments downloadsUsed < maxDownloads (and expiresAt) in SQL,
// and returns a short-lived signed download URL (120s) with Content-Disposition: attachment.

import { fetchOrderWithItems, getOrderCorsHeaders } from '../../../_helpers/ordersDb';
import {
  DEFAULT_DOWNLOAD_TTL_SECONDS,
  ensureEntitlementsTable,
  generateSignedDownloadUrl,
  sanitizeEntitlementForClient,
  validatePrivateStoragePath,
  verifyAuthenticatedCaller,
} from '../../../_helpers/digitalDownloads';

export const onRequest = async (context: {
  request: Request;
  env: any;
  params?: Record<string, string>;
}) => {
  const { request, env, params } = context;
  const corsHeaders = getOrderCorsHeaders(request);

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== 'GET') {
    return new Response(JSON.stringify({ success: false, error: 'Method Not Allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const db = env?.DB;
  if (!db) {
    return new Response(JSON.stringify({ success: false, error: 'Database unavailable' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const caller = await verifyAuthenticatedCaller(request, env);
    if (!caller) {
      return new Response(
        JSON.stringify({ success: false, error: 'Authentication required to download digital products.' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const orderId = decodeURIComponent(String(params?.orderId || '')).trim();
    const productId = decodeURIComponent(String(params?.productId || '')).trim();
    if (!orderId || !productId) {
      return new Response(
        JSON.stringify({ success: false, error: 'orderId and productId are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { order } = await fetchOrderWithItems(db, orderId);
    if (!order) {
      return new Response(JSON.stringify({ success: false, error: 'Order not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Ownership check (buyer email, buyer userId, or verified admin)
    const orderEmail = String(order.email || '').trim().toLowerCase();
    const orderUserId = String(order.userId || '').trim().toLowerCase();
    const isOwner =
      caller.isAdmin ||
      (orderEmail && caller.email === orderEmail) ||
      (orderUserId && caller.userId.toLowerCase() === orderUserId);
    if (!isOwner) {
      return new Response(
        JSON.stringify({ success: false, error: 'Forbidden: you do not own this order.' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Strict server-side payment verification check
    const orderStatus = String(order.status || '').trim().toLowerCase();
    const paymentStatus = String(order.paymentStatus || '').trim().toLowerCase();
    if (orderStatus !== 'paid' && paymentStatus !== 'paid') {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Payment has not been verified by the server yet.',
        }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Confirm item is inside order snapshot and type === 'digital'
    const orderItems = Array.isArray(order.items) ? order.items : [];
    const matchedItem = orderItems.find((it: any) => String(it?.productId) === productId);
    if (!matchedItem) {
      return new Response(
        JSON.stringify({ success: false, error: 'Product not found in this order' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }
    if (String(matchedItem.type || 'physical').toLowerCase() !== 'digital') {
      return new Response(
        JSON.stringify({ success: false, error: 'This item is not a digital product' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    await ensureEntitlementsTable(db);

    const existing: any = await db
      .prepare('SELECT * FROM entitlements WHERE order_id = ? AND product_id = ? LIMIT 1')
      .bind(orderId, productId)
      .first()
      .catch(() => null);

    if (!existing) {
      return new Response(
        JSON.stringify({ success: false, error: 'Download entitlement not found or not yet activated.' }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (!existing.active) {
      return new Response(
        JSON.stringify({ success: false, error: 'Download entitlement has been revoked.' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (existing.expires_at && new Date(existing.expires_at).getTime() <= Date.now()) {
      return new Response(
        JSON.stringify({ success: false, error: 'Download entitlement has expired.' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (!validatePrivateStoragePath(String(existing.storage_path || ''))) {
      return new Response(
        JSON.stringify({ success: false, error: 'Digital asset storage path is invalid or unavailable.' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Atomic conditional increment acts as a transactional quota check in SQLite / D1
    const nowIso = new Date().toISOString();
    const updateRes = await db
      .prepare(
        `UPDATE entitlements
         SET downloads_used = downloads_used + 1, updated_at = ?
         WHERE id = ?
           AND active = 1
           AND downloads_used < max_downloads
           AND (expires_at IS NULL OR expires_at = '' OR datetime(expires_at) > datetime('now'))`
      )
      .bind(nowIso, existing.id)
      .run();

    const changed = Number(updateRes?.meta?.changes ?? updateRes?.changes ?? 0);
    if (changed !== 1) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Download limit reached or entitlement expired.',
          code: 'DOWNLOAD_LIMIT_REACHED',
        }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const updatedRow: any = await db
      .prepare('SELECT * FROM entitlements WHERE id = ? LIMIT 1')
      .bind(existing.id)
      .first();

    const ttlSeconds = Number(env?.DIGITAL_DOWNLOAD_TTL_SECONDS || DEFAULT_DOWNLOAD_TTL_SECONDS) || DEFAULT_DOWNLOAD_TTL_SECONDS;
    const signed = await generateSignedDownloadUrl({
      request,
      env,
      orderId,
      productId,
      entitlementId: String(existing.id),
      storagePath: String(existing.storage_path),
      fileName: String(existing.file_name || 'download.zip'),
      ttlSeconds,
    });

    const sanitized = sanitizeEntitlementForClient(updatedRow || existing);
    return new Response(
      JSON.stringify({
        success: true,
        downloadUrl: signed.downloadUrl,
        expiresInSeconds: signed.expiresInSeconds,
        expiresAt: signed.expiresAt,
        fileName: sanitized?.fileName,
        version: sanitized?.version,
        sizeBytes: sanitized?.sizeBytes,
        maxDownloads: sanitized?.maxDownloads,
        downloadsUsed: sanitized?.downloadsUsed,
        remainingDownloads: sanitized?.remainingDownloads,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    console.error('[GET /api/downloads/:orderId/:productId] Error:', err);
    return new Response(
      JSON.stringify({ success: false, error: 'Failed to generate secure download link' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
};
