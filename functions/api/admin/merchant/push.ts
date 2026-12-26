// Cloudflare Pages Function: POST /api/admin/merchant/push
// Manually pushes a single product to Google Merchant Center via Merchant API v1 (USD pricing).
// Protected by server-side admin verification. Never alters the production `products` table.

import {
  verifyAdminRequestDetailed,
  getOrderCorsHeaders,
  isTrustedMutationOrigin,
} from '../../../_helpers/ordersDb';
import {
  loadMerchantSyncStateMapFromD1,
  pushProductToGoogleMerchant,
  saveMerchantSyncStateEntryToD1,
  type MerchantProductInput,
  type MerchantSyncRecord,
} from '../../../_helpers/googleMerchant';

function jsonResponse(
  data: any,
  corsHeaders: Record<string, string>,
  status = 200
) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    },
  });
}

async function readProductFromD1ReadOnly(
  db: any,
  productId: string
): Promise<MerchantProductInput | null> {
  if (!db || typeof db.prepare !== 'function' || !productId) return null;
  try {
    const row: any = await db
      .prepare('SELECT * FROM products WHERE id = ? LIMIT 1')
      .bind(productId)
      .first();
    if (row && typeof row === 'object') {
      let parsedMeta: Record<string, any> | undefined;
      if (typeof row.metadata === 'string') {
        try {
          parsedMeta = JSON.parse(row.metadata);
        } catch {
          parsedMeta = undefined;
        }
      } else if (row.metadata && typeof row.metadata === 'object') {
        parsedMeta = row.metadata;
      }
      return {
        ...row,
        metadata: parsedMeta,
        image_link: row.image_link || row.imageUrl || row.image || row.image_path || '',
        customSlug: row.custom_slug || row.customSlug || row.slug || '',
      };
    }
  } catch {
    // Non-blocking read-only fallback
  }
  try {
    const kvRes: any = await db
      .prepare("SELECT value FROM store_kv WHERE key = 'products' LIMIT 1")
      .first();
    if (kvRes?.value) {
      const parsed = typeof kvRes.value === 'string' ? JSON.parse(kvRes.value) : kvRes.value;
      if (Array.isArray(parsed)) {
        const match = parsed.find((p: any) => String(p?.id || '') === productId);
        if (match) return match;
      }
    }
  } catch {
    // Ignore KV lookup errors
  }
  return null;
}

export const onRequestOptions = async (context: { request: Request }) => {
  return new Response(null, {
    status: 204,
    headers: getOrderCorsHeaders(context.request),
  });
};

export const onRequestPost = async (context: { request: Request; env: any }) => {
  const { request, env } = context;
  const corsHeaders = getOrderCorsHeaders(request);

  if (!isTrustedMutationOrigin(request)) {
    return jsonResponse(
      {
        success: false,
        code: 'INVALID_ORIGIN',
        error: 'Untrusted request origin.',
        merchant_sync_status: 'error',
        merchant_last_error: 'Untrusted request origin.',
      },
      corsHeaders,
      403
    );
  }

  const adminAuth = await verifyAdminRequestDetailed(request, env).catch(() => ({
    authorized: false,
    reason: 'Admin verification failed',
  }));
  if (!adminAuth?.authorized) {
    return jsonResponse(
      {
        success: false,
        code: 'UNAUTHORIZED',
        error: 'Access Denied: Administrative authority required.',
        merchant_sync_status: 'error',
        merchant_last_error: 'Administrative authority required.',
      },
      corsHeaders,
      403
    );
  }

  let body: any = {};
  try {
    body = await request.json();
  } catch {
    return jsonResponse(
      {
        success: false,
        code: 'INVALID_JSON',
        error: 'Request body must be valid JSON.',
        merchant_sync_status: 'error',
        merchant_last_error: 'Request body must be valid JSON.',
      },
      corsHeaders,
      400
    );
  }

  const incomingProduct: MerchantProductInput | null =
    body?.product && typeof body.product === 'object' ? body.product : null;
  const requestedId = String(body?.productId ?? incomingProduct?.id ?? '').trim();

  if (!requestedId && !incomingProduct) {
    return jsonResponse(
      {
        success: false,
        code: 'MISSING_PRODUCT',
        error: 'Provide a product object or productId to sync.',
        merchant_sync_status: 'error',
        merchant_last_error: 'Provide a product object or productId to sync.',
      },
      corsHeaders,
      400
    );
  }

  // Read-only enrichment from D1 if available (never writes to `products` table)
  const dbProduct = requestedId ? await readProductFromD1ReadOnly(env?.DB, requestedId) : null;
  const mergedProduct: MerchantProductInput = {
    ...(dbProduct || {}),
    ...(incomingProduct || {}),
    id: requestedId || dbProduct?.id || incomingProduct?.id,
  };

  const result = await pushProductToGoogleMerchant(mergedProduct, env);

  const productId = result.productId || requestedId;
  let lastSyncedAt = result.merchant_last_synced_at;

  // Persist sync state safely in store_kv (never modifying the `products` table)
  if (productId) {
    const existingMap = await loadMerchantSyncStateMapFromD1(env?.DB);
    const prev = existingMap[productId];
    if (!result.success && prev?.merchant_last_synced_at) {
      lastSyncedAt = prev.merchant_last_synced_at;
    }

    const record: MerchantSyncRecord = {
      productId,
      merchant_sync_status: result.merchant_sync_status,
      merchant_last_synced_at: lastSyncedAt,
      merchant_last_error: result.merchant_last_error,
      offer_id: result.offerId || productId,
      ...(result.payload?.productAttributes?.price
        ? {
            amount_micros: result.payload.productAttributes.price.amountMicros,
            currency_code: 'USD' as const,
          }
        : {}),
    };
    await saveMerchantSyncStateEntryToD1(env?.DB, record);
  }

  return jsonResponse(
    {
      success: result.success,
      productId,
      offerId: result.offerId || productId,
      ...(result.code ? { code: result.code } : {}),
      ...(result.error ? { error: result.error } : {}),
      ...(result.details ? { details: result.details } : {}),
      ...(result.merchantProductName ? { merchantProductName: result.merchantProductName } : {}),
      merchant_sync_status: result.merchant_sync_status,
      merchant_last_synced_at: lastSyncedAt,
      merchant_last_error: result.merchant_last_error,
      ...(result.payload
        ? {
            syncedPayloadSummary: {
              offerId: result.payload.offerId,
              contentLanguage: result.payload.contentLanguage,
              feedLabel: result.payload.feedLabel,
              availability: result.payload.productAttributes.availability,
              brand: result.payload.productAttributes.brand,
              price: result.payload.productAttributes.price,
            },
          }
        : {}),
    },
    corsHeaders,
    result.success ? 200 : result.status
  );
};
