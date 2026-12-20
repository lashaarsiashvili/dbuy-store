import {
  ensureOrdersNotificationColumns,
  getOrderCorsHeaders,
  normalizeOrderRecord,
  persistOrderUpdate,
  verifyAdminRequestDetailed,
} from '../_helpers/ordersDb';

export interface EventContext<Env = any> {
  request: Request;
  env: Env;
  params?: Record<string, string>;
  data?: Record<string, any>;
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

  if (!env || !env.DB || typeof env.DB.prepare !== 'function') {
    return jsonResponse({ success: false, error: 'Database connection unavailable' }, 500, corsHeaders);
  }

  try {
    // GET: Fetch all orders with their items (Admin Only — protects customer PII)
    if (request.method === 'GET') {
      const auth = await verifyAdminRequestDetailed(request, env);
      if (!auth.authorized) {
        return jsonResponse(
          { success: false, error: auth.reason || 'Unauthorized: Admin access required' },
          auth.status,
          corsHeaders
        );
      }

      const cols = await ensureOrdersNotificationColumns(env.DB);
      let result: any[] = [];

      if (cols.size > 0) {
        const ordersRes = await env.DB.prepare('SELECT * FROM orders ORDER BY created_at DESC')
          .all()
          .catch(() => ({ results: [] }));
        const orders = Array.isArray(ordersRes?.results) ? ordersRes.results : [];

        let orderItems: any[] = [];
        try {
          const orderItemsRes = await env.DB.prepare('SELECT * FROM order_items').all();
          orderItems = Array.isArray(orderItemsRes?.results) ? orderItemsRes.results : [];
        } catch {
          orderItems = [];
        }

        result = orders.map((order: any) =>
          normalizeOrderRecord(
            order,
            orderItems.filter((item: any) => String(item.order_id) === String(order.id))
          )
        );
      }

      if (result.length === 0) {
        try {
          const kvRow: any = await env.DB.prepare("SELECT value FROM store_kv WHERE key = 'orders'")
            .first()
            .catch(() => null);
          if (kvRow?.value) {
            const parsed = JSON.parse(kvRow.value);
            if (Array.isArray(parsed)) {
              result = parsed.map((o: any) => normalizeOrderRecord(o));
            }
          }
        } catch {}
      }

      return jsonResponse({ success: true, orders: result }, 200, corsHeaders);
    }

    // UPDATE: Update order status or tracking (when called directly on /api/orders/:id fallback)
    if (request.method === 'PUT' || request.method === 'POST') {
      const auth = await verifyAdminRequestDetailed(request, env);
      if (!auth.authorized) {
        return jsonResponse(
          { success: false, error: auth.reason || 'Unauthorized: Admin access required' },
          auth.status,
          corsHeaders
        );
      }

      const url = new URL(request.url);
      const id = url.pathname.split('/').pop();
      const body = await request.json<any>().catch(() => null);

      if (!id || id === 'orders' || !body) {
        return jsonResponse({ success: false, error: 'Invalid request' }, 400, corsHeaders);
      }

      await persistOrderUpdate(env.DB, id, {
        status: body.status,
        fulfillmentStatus: body.fulfillmentStatus ?? body.status,
        trackingNumber: body.trackingNumber,
        carrier: body.carrier,
        trackingUrl: body.trackingUrl,
      });

      return jsonResponse({ success: true }, 200, corsHeaders);
    }

    return jsonResponse({ success: false, error: 'Method Not Allowed' }, 405, corsHeaders);
  } catch (err: any) {
    return jsonResponse({ success: false, error: err.message }, 500, corsHeaders);
  }
};

export const onRequestGet = onRequest;
export const onRequestPost = onRequest;
export const onRequestPut = onRequest;
export const onRequestOptions = onRequest;
