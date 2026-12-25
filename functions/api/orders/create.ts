/**
 * POST /api/orders/create
 * Creates a server-side order in status='pending' and paymentStatus='pending'.
 * - Looks up canonical product type and safe digital metadata from the server catalog.
 * - Never trusts client-supplied `paid` status or `storagePath`.
 * - Allows missing shipping address when the order is digital-only.
 */

import {
  ensureOrdersNotificationColumns,
  getOrderCorsHeaders,
  normalizeOrderRecord,
} from '../../_helpers/ordersDb';
import {
  extractProductDigitalConfig,
  lookupServerProductById,
  verifyAuthenticatedCaller,
} from '../../_helpers/digitalDownloads';

export interface EventContext<Env = any> {
  request: Request;
  env: Env;
}

export type PagesFunction<Env = any> = (context: EventContext<Env>) => Promise<Response> | Response;

function jsonResponse(data: any, status = 200, corsHeaders: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders,
    },
  });
}

export const onRequest: PagesFunction<any> = async (context) => {
  const { request, env } = context;
  const corsHeaders = getOrderCorsHeaders(request);

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== 'POST') {
    return jsonResponse({ success: false, error: 'Method Not Allowed' }, 405, corsHeaders);
  }

  if (!env?.DB || typeof env.DB.prepare !== 'function') {
    return jsonResponse({ success: false, error: 'Database connection unavailable' }, 500, corsHeaders);
  }

  try {
    const body = await request.json<any>().catch(() => null);
    if (!body || typeof body !== 'object') {
      return jsonResponse({ success: false, error: 'Invalid JSON payload' }, 400, corsHeaders);
    }

    const caller = await verifyAuthenticatedCaller(request, env);
    const customerName = String(body.customerName || body.name || '').trim();
    const email = String(caller?.email || body.email || '').trim().toLowerCase();
    const rawItems = Array.isArray(body.items) ? body.items : [];

    if (!email || !email.includes('@')) {
      return jsonResponse({ success: false, error: 'Valid buyer email is required' }, 400, corsHeaders);
    }
    if (rawItems.length === 0) {
      return jsonResponse({ success: false, error: 'Order must contain at least one item' }, 400, corsHeaders);
    }

    // Build canonical item snapshots without exposing private storagePath
    const snapshotItems: any[] = [];
    for (const raw of rawItems) {
      const productId = String(raw?.productId || raw?.product_id || raw?.id || '').trim();
      if (!productId) continue;

      const quantity = Math.max(1, Math.min(99, Math.round(Number(raw?.quantity) || 1)));
      const serverProduct = await lookupServerProductById(env.DB, productId);
      const { type: serverType, digitalFile } = extractProductDigitalConfig(serverProduct);
      const fallbackClientType = String(raw?.type || '').trim().toLowerCase() === 'digital' ? 'digital' : 'physical';
      const itemType: 'physical' | 'digital' = serverProduct ? serverType : fallbackClientType;

      const unitPrice = serverProduct
        ? Math.max(0, Number(serverProduct.price ?? raw?.price ?? 0))
        : Math.max(0, Number(raw?.price ?? 0));

      const safeDigitalMeta =
        itemType === 'digital' && (digitalFile || raw?.digitalMeta)
          ? {
              fileName: String(digitalFile?.fileName || raw?.digitalMeta?.fileName || 'download.zip'),
              sizeBytes: Math.max(0, Number(digitalFile?.sizeBytes ?? raw?.digitalMeta?.sizeBytes ?? 0)),
              version: String(digitalFile?.version || raw?.digitalMeta?.version || '1.0'),
              maxDownloads: Math.max(1, Number(digitalFile?.maxDownloads ?? raw?.digitalMeta?.maxDownloads ?? 5)),
            }
          : undefined;

      snapshotItems.push({
        productId,
        title: String(serverProduct?.title || serverProduct?.name || raw?.title || 'Product'),
        price: unitPrice,
        quantity,
        image: String(raw?.image || serverProduct?.image || ''),
        type: itemType,
        ...(safeDigitalMeta ? { digitalMeta: safeDigitalMeta } : {}),
        ...(raw?.selectedColor ? { selectedColor: String(raw.selectedColor) } : {}),
        ...(raw?.selectedSize ? { selectedSize: String(raw.selectedSize) } : {}),
      });
    }

    if (snapshotItems.length === 0) {
      return jsonResponse({ success: false, error: 'No valid products found in order' }, 400, corsHeaders);
    }

    const hasDigitalItems = snapshotItems.some((it) => it.type === 'digital');
    const isDigitalOnly = snapshotItems.every((it) => it.type === 'digital');

    const address = String(body.address || '').trim();
    const city = String(body.city || '').trim();
    const zip = String(body.zip || '').trim();
    const country = String(body.country || '').trim();

    if (!isDigitalOnly && (!address || !city || !country)) {
      return jsonResponse(
        { success: false, error: 'Shipping address, city, and country are required for physical items.' },
        400,
        corsHeaders
      );
    }

    const subtotal = snapshotItems.reduce((sum, it) => sum + it.price * it.quantity, 0);
    const discount = Math.max(0, Math.min(subtotal, Number(body.discount) || 0));
    const shipping = isDigitalOnly ? 0 : Math.max(0, Number(body.shipping) || 0);
    const tax = Math.max(0, Number(body.tax) || 0);
    const total = Math.max(0, Math.round((subtotal - discount + shipping + tax) * 100) / 100);

    const nowIso = new Date().toISOString();
    const orderId =
      typeof body.id === 'string' && /^ORD-[A-Za-z0-9_-]{3,40}$/.test(body.id.trim())
        ? body.id.trim()
        : `ORD-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;

    // ALWAYS start as pending until server-verified payment confirmation arrives.
    const orderRecord: any = {
      id: orderId,
      userId: caller?.userId || undefined,
      date: nowIso.split('T')[0],
      createdAt: nowIso,
      customerName: customerName || email.split('@')[0] || 'Customer',
      email,
      address: isDigitalOnly ? '' : address,
      city: isDigitalOnly ? '' : city,
      zip: isDigitalOnly ? '' : zip,
      country: isDigitalOnly ? '' : country,
      items: snapshotItems,
      isDigitalOnly,
      hasDigitalItems,
      subtotal: Math.round(subtotal * 100) / 100,
      discount: Math.round(discount * 100) / 100,
      tax: Math.round(tax * 100) / 100,
      shipping: Math.round(shipping * 100) / 100,
      total,
      currency: String(body.currency || 'USD').toUpperCase(),
      status: 'pending',
      fulfillmentStatus: 'pending',
      paymentStatus: 'pending',
      paymentMethod: String(body.paymentMethod || 'paypal'),
      ...(body.paypalTransactionId ? { paypalTransactionId: String(body.paypalTransactionId) } : {}),
      ...(body.applePayTransactionId ? { applePayTransactionId: String(body.applePayTransactionId) } : {}),
      ...(body.googlePayTransactionId ? { googlePayTransactionId: String(body.googlePayTransactionId) } : {}),
    };

    const cols = await ensureOrdersNotificationColumns(env.DB);
    if (cols.size > 0) {
      const shippingJson = JSON.stringify({
        name: orderRecord.customerName,
        email: orderRecord.email,
        address: orderRecord.address,
        city: orderRecord.city,
        zip: orderRecord.zip,
        country: orderRecord.country,
      });

      const candidateMap: Record<string, any> = {
        id: orderId,
        user_id: orderRecord.userId || null,
        customer_name: orderRecord.customerName,
        customer_email: orderRecord.email,
        email: orderRecord.email,
        shipping_address: shippingJson,
        shipping_street: orderRecord.address,
        shipping_city: orderRecord.city,
        postal_code: orderRecord.zip,
        shipping_country: orderRecord.country,
        address: orderRecord.address,
        city: orderRecord.city,
        zip: orderRecord.zip,
        country: orderRecord.country,
        items: JSON.stringify(snapshotItems),
        is_digital_only: isDigitalOnly ? 1 : 0,
        has_digital_items: hasDigitalItems ? 1 : 0,
        subtotal: orderRecord.subtotal,
        discount: orderRecord.discount,
        tax: orderRecord.tax,
        shipping: orderRecord.shipping,
        total: orderRecord.total,
        total_amount: orderRecord.total,
        currency: orderRecord.currency,
        status: 'pending',
        fulfillment_status: 'pending',
        payment_status: 'pending',
        payment_method: orderRecord.paymentMethod,
        paypal_transaction_id: orderRecord.paypalTransactionId || null,
        apple_pay_transaction_id: orderRecord.applePayTransactionId || null,
        google_pay_transaction_id: orderRecord.googlePayTransactionId || null,
        created_at: nowIso,
        updated_at: nowIso,
      };

      const activeCols: string[] = [];
      const activeVals: any[] = [];
      for (const [col, val] of Object.entries(candidateMap)) {
        if (cols.has(col.toLowerCase())) {
          activeCols.push(col);
          activeVals.push(val);
        }
      }

      if (activeCols.length > 0) {
        const placeholders = activeCols.map(() => '?').join(', ');
        await env.DB.prepare(
          `INSERT INTO orders (${activeCols.join(', ')}) VALUES (${placeholders})`
        )
          .bind(...activeVals)
          .run()
          .catch((err: any) => {
            console.warn('[orders/create] D1 insert warning:', err?.message || err);
          });
      }
    }

    // Also sync store_kv 'orders' fallback so environments with minimal schemas keep the order
    try {
      const kvRow: any = await env.DB.prepare("SELECT value FROM store_kv WHERE key = 'orders'")
        .first()
        .catch(() => null);
      const existingList = kvRow?.value ? JSON.parse(kvRow.value) : [];
      const list = Array.isArray(existingList) ? existingList : [];
      const idx = list.findIndex((o: any) => String(o?.id) === orderId);
      if (idx >= 0) {
        list[idx] = { ...list[idx], ...orderRecord };
      } else {
        list.unshift(orderRecord);
      }
      await env.DB.prepare("INSERT OR REPLACE INTO store_kv (key, value) VALUES ('orders', ?)")
        .bind(JSON.stringify(list))
        .run();
    } catch {}

    return jsonResponse(
      {
        success: true,
        order: normalizeOrderRecord(orderRecord),
      },
      201,
      corsHeaders
    );
  } catch (err: any) {
    console.error('[orders/create] Error:', err);
    return jsonResponse({ success: false, error: err?.message || 'Failed to create order' }, 500, corsHeaders);
  }
};

export const onRequestPost = onRequest;
export const onRequestOptions = onRequest;
