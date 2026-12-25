/**
 * POST /api/admin/orders/:orderId/mark-paid
 * Admin-only action to mark an order as server-verified paid and activate digital download entitlements.
 */

import {
  fetchOrderWithItems,
  getOrderCorsHeaders,
  persistOrderUpdate,
  verifyAdminRequestDetailed,
} from '../../../../_helpers/ordersDb';
import { grantEntitlementsForPaidOrder } from '../../../../_helpers/digitalDownloads';

export interface EventContext<Env = any> {
  request: Request;
  env: Env;
  params?: Record<string, string>;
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
  const { request, env, params } = context;
  const corsHeaders = getOrderCorsHeaders(request);

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== 'POST') {
    return jsonResponse({ success: false, error: 'Method Not Allowed' }, 405, corsHeaders);
  }

  const auth = await verifyAdminRequestDetailed(request, env);
  if (!auth.authorized) {
    return jsonResponse({ success: false, error: auth.reason || 'Admin access required' }, auth.status, corsHeaders);
  }

  if (!env?.DB || typeof env.DB.prepare !== 'function') {
    return jsonResponse({ success: false, error: 'Database connection unavailable' }, 500, corsHeaders);
  }

  const orderId = String(params?.orderId || '').trim();
  if (!orderId) {
    return jsonResponse({ success: false, error: 'Order ID is required' }, 400, corsHeaders);
  }

  try {
    const { order } = await fetchOrderWithItems(env.DB, orderId);
    if (!order) {
      return jsonResponse({ success: false, error: 'Order not found' }, 404, corsHeaders);
    }

    const paidAt = new Date().toISOString();
    await persistOrderUpdate(env.DB, orderId, {
      status: 'paid',
      fulfillmentStatus: 'paid',
      paymentStatus: 'paid',
      paidAt,
    });

    const entitlements = await grantEntitlementsForPaidOrder(
      env.DB,
      { ...order, status: 'paid', paymentStatus: 'paid', paidAt },
      env
    );

    return jsonResponse(
      {
        success: true,
        orderId,
        status: 'paid',
        paymentStatus: 'paid',
        paidAt,
        entitlements,
      },
      200,
      corsHeaders
    );
  } catch (err: any) {
    console.error('[admin/orders/mark-paid] Error:', err);
    return jsonResponse({ success: false, error: err?.message || 'Failed to mark order paid' }, 500, corsHeaders);
  }
};

export const onRequestPost = onRequest;
export const onRequestOptions = onRequest;
