// Verified payment webhook handler: POST /api/webhooks/payment
// Never trusts unsigned payloads or client redirects.
// When verified payment confirmation arrives (status === 'paid' or PayPal capture completed),
// marks order as paid and idempotently activates download entitlements for every digital item.

import {
  fetchOrderWithItems,
  getOrderCorsHeaders,
  persistOrderUpdate,
} from '../../_helpers/ordersDb';
import {
  grantEntitlementsForPaidOrder,
  verifyPaymentWebhookRequest,
} from '../../_helpers/digitalDownloads';
import { recordPaidOrderEventDriven } from '../../_helpers/analyticsAggregator';

export const onRequest = async (context: { request: Request; env: any }) => {
  const { request, env } = context;
  const corsHeaders = getOrderCorsHeaders(request);

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== 'POST') {
    return new Response(JSON.stringify({ success: false, error: 'Method Not Allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const rawBody = await request.text();
    let payload: any = null;
    try {
      payload = rawBody ? JSON.parse(rawBody) : null;
    } catch {
      return new Response(JSON.stringify({ success: false, error: 'Invalid JSON payload' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const verification = await verifyPaymentWebhookRequest(request, rawBody, payload, env);
    if (!verification.verified) {
      return new Response(
        JSON.stringify({
          success: false,
          error: verification.reason || 'Webhook signature verification failed',
        }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const db = env?.DB;
    if (!db) {
      return new Response(JSON.stringify({ success: false, error: 'Database unavailable' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Normalize both generic webhook payloads and PayPal webhook events
    const eventType = String(payload?.event_type || payload?.event || '').trim().toUpperCase();
    const isPayPalPaidEvent =
      eventType === 'PAYMENT.CAPTURE.COMPLETED' || eventType === 'CHECKOUT.ORDER.COMPLETED';
    const rawStatus = String(payload?.status || payload?.paymentStatus || payload?.resource?.status || '')
      .trim()
      .toLowerCase();
    const isPaid = isPayPalPaidEvent || rawStatus === 'paid' || rawStatus === 'completed';

    const orderId = String(
      payload?.orderId ||
        payload?.order_id ||
        payload?.resource?.custom_id ||
        payload?.resource?.invoice_id ||
        payload?.resource?.supplementary_data?.related_ids?.order_id ||
        ''
    ).trim();

    if (!orderId) {
      return new Response(
        JSON.stringify({ success: false, error: 'Missing orderId reference in verified webhook' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (!isPaid) {
      return new Response(
        JSON.stringify({ success: true, ignored: true, reason: `Non-paid status: ${rawStatus || eventType}` }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const { order } = await fetchOrderWithItems(db, orderId);
    if (!order) {
      return new Response(
        JSON.stringify({ success: false, error: `Order ${orderId} not found` }),
        { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const prevStatuses = [order.status, order.paymentStatus]
      .map((s) => String(s || '').trim().toLowerCase())
      .filter(Boolean);
    const wasAlreadyPaid = prevStatuses.some((s) =>
      ['paid', 'completed', 'processing', 'shipped', 'delivered', 'captured', 'confirmed', 'succeeded'].includes(s)
    );

    const paidAt = new Date().toISOString();
    await persistOrderUpdate(db, orderId, {
      status: 'paid',
      paymentStatus: 'paid',
      paidAt,
      fulfillmentStatus: order.isDigitalOnly ? 'paid' : order.fulfillmentStatus || 'Processing',
    });

    if (!wasAlreadyPaid) {
      await recordPaidOrderEventDriven(db, {
        id: orderId,
        total: Number(order.total ?? order.total_amount ?? 0),
        paidAt,
        items: Array.isArray(order.items) ? order.items : [],
      });
    }

    const entitlements = await grantEntitlementsForPaidOrder(
      db,
      { ...order, status: 'paid', paymentStatus: 'paid', paidAt },
      env
    );

    return new Response(
      JSON.stringify({
        success: true,
        orderId,
        status: 'paid',
        provider: verification.provider,
        entitlementsActivated: entitlements.length,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err: any) {
    console.error('[payment webhook] Error:', err);
    return new Response(
      JSON.stringify({ success: false, error: 'Webhook processing failed' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
};
