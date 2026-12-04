// Cloudflare Pages Function: POST /api/orders/notify
// Secure server-side transactional email sender for Order Shipped / Tracking Added / Delivered

import { buildOrderFulfillmentEmail } from '../../../src/utils/orderEmailTemplates';
import { sendZohoTransactionalEmail, ZohoSmtpEnv } from '../../_helpers/zohoMailer';
import {
  fetchOrderWithItems,
  getOrderCorsHeaders,
  normalizeOrderRecord,
  normalizeStatusLabel,
  persistOrderUpdate,
  shouldTriggerOrderEmail,
  verifyAdminRequest,
} from '../../_helpers/ordersDb';

interface Env extends ZohoSmtpEnv {
  DB?: any;
  ADMIN_SECRET_SLUG?: string;
}

function jsonResponse(data: any, status: number, corsHeaders: Record<string, string>) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...corsHeaders,
    },
  });
}

export const onRequestOptions = async (context: { request: Request }) => {
  return new Response(null, {
    status: 204,
    headers: getOrderCorsHeaders(context.request),
  });
};

export const onRequestPost = async (context: { request: Request; env: Env }) => {
  const { request, env } = context;
  const corsHeaders = getOrderCorsHeaders(request);

  try {
    const isAdmin = await verifyAdminRequest(request, env);
    if (!isAdmin) {
      return jsonResponse(
        { success: false, sent: false, error: 'Unauthorized: Admin authentication required' },
        403,
        corsHeaders
      );
    }

    const body: any = await request.json().catch(() => null);
    if (!body || !body.orderId) {
      return jsonResponse(
        { success: false, sent: false, error: 'orderId is required' },
        400,
        corsHeaders
      );
    }

    const orderId = String(body.orderId).trim();
    const forceResend = Boolean(body.forceResend);
    const notifyOnDelivered = Boolean(body.notifyOnDelivered);

    let dbOrder: any = null;
    if (env?.DB) {
      const lookup = await fetchOrderWithItems(env.DB, orderId);
      dbOrder = lookup.order;
    }

    const fallbackOrder = body.orderSnapshot ? normalizeOrderRecord(body.orderSnapshot) : null;
    const baseOrder = dbOrder || fallbackOrder;

    if (!baseOrder) {
      return jsonResponse(
        { success: false, sent: false, error: `Order #${orderId} not found` },
        404,
        corsHeaders
      );
    }

    const prevTracking = String(baseOrder.trackingNumber || '').trim();
    const prevStatus = normalizeStatusLabel(baseOrder.fulfillmentStatus || baseOrder.status || 'Processing');
    const nextTracking =
      body.trackingNumber !== undefined ? String(body.trackingNumber).trim() : prevTracking;
    const nextCarrier =
      body.carrier !== undefined ? String(body.carrier).trim() : String(baseOrder.carrier || '').trim();
    const nextTrackingUrl =
      body.trackingUrl !== undefined
        ? String(body.trackingUrl).trim()
        : String(baseOrder.trackingUrl || '').trim();
    const nextStatus = body.status
      ? normalizeStatusLabel(body.status)
      : body.fulfillmentStatus
        ? normalizeStatusLabel(body.fulfillmentStatus)
        : prevStatus;

    const triggerCheck = shouldTriggerOrderEmail({
      prevTracking: body.previousTrackingNumber !== undefined ? String(body.previousTrackingNumber) : prevTracking,
      nextTracking,
      prevStatus,
      nextStatus,
      lastNotifiedStatus: String(baseOrder.lastNotifiedStatus || ''),
      trackingNotifiedAt: String(baseOrder.trackingNotifiedAt || ''),
      notifyOnDelivered,
      forceResend,
    });

    if (!triggerCheck.shouldSend) {
      return jsonResponse(
        {
          success: true,
          sent: false,
          skipped: true,
          reason: triggerCheck.reason,
          lastNotifiedStatus: baseOrder.lastNotifiedStatus || null,
          trackingNotifiedAt: baseOrder.trackingNotifiedAt || null,
        },
        200,
        corsHeaders
      );
    }

    const customerEmail = String(body.customerEmail || baseOrder.email || '').trim();
    if (!customerEmail || !customerEmail.includes('@')) {
      return jsonResponse(
        {
          success: false,
          sent: false,
          error: 'Valid customer_email is missing on this order',
        },
        400,
        corsHeaders
      );
    }

    const emailPayload = buildOrderFulfillmentEmail({
      ...baseOrder,
      id: orderId,
      email: customerEmail,
      status: nextStatus,
      fulfillmentStatus: nextStatus,
      trackingNumber: nextTracking,
      carrier: nextCarrier || 'Express Courier',
      trackingUrl: nextTrackingUrl,
    });

    const sendInfo = await sendZohoTransactionalEmail(env, {
      to: customerEmail,
      subject: emailPayload.subject,
      html: emailPayload.html,
      text: emailPayload.text,
    });

    const notifiedAt = new Date().toISOString();
    const notifiedStatus = nextStatus === 'Delivered' ? 'Delivered' : 'Shipped';

    if (env?.DB) {
      await persistOrderUpdate(env.DB, orderId, {
        status: nextStatus,
        fulfillmentStatus: nextStatus,
        trackingNumber: nextTracking,
        carrier: nextCarrier,
        trackingUrl: nextTrackingUrl,
        lastNotifiedStatus: notifiedStatus,
        trackingNotifiedAt: notifiedAt,
      }).catch((err) => console.warn('[orders/notify] D1 notification log warning:', err));
    }

    return jsonResponse(
      {
        success: true,
        sent: true,
        to: customerEmail,
        orderId,
        status: nextStatus,
        trackingNumber: nextTracking,
        lastNotifiedStatus: notifiedStatus,
        trackingNotifiedAt: notifiedAt,
        method: sendInfo.method,
      },
      200,
      corsHeaders
    );
  } catch (err: any) {
    console.error('[Cloudflare Pages /api/orders/notify] Error:', err);
    return jsonResponse(
      {
        success: false,
        sent: false,
        error: err?.message || 'Failed to dispatch tracking notification email',
      },
      500,
      corsHeaders
    );
  }
};
