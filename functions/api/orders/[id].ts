// Cloudflare Pages Function: PUT / POST /api/orders/:id
// Updates order status/tracking in D1 and automatically dispatches Zoho SMTP notification when triggered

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

export const onRequest = async (context: {
  request: Request;
  env: Env;
  params?: Record<string, string>;
}) => {
  const { request, env, params } = context;
  const corsHeaders = getOrderCorsHeaders(request);

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  if (request.method !== 'PUT' && request.method !== 'POST') {
    return jsonResponse({ success: false, error: 'Method Not Allowed' }, 405, corsHeaders);
  }

  try {
    const isAdmin = await verifyAdminRequest(request, env);
    if (!isAdmin) {
      return jsonResponse(
        { success: false, error: 'Unauthorized: Admin authentication required' },
        403,
        corsHeaders
      );
    }

    const url = new URL(request.url);
    const id = decodeURIComponent(params?.id || url.pathname.split('/').pop() || '').trim();
    const body: any = await request.json().catch(() => null);

    if (!id || !body) {
      return jsonResponse({ success: false, error: 'Invalid order update request' }, 400, corsHeaders);
    }

    const db = env?.DB;
    const lookup = db ? await fetchOrderWithItems(db, id) : { order: null, source: null };
    const existingOrder = lookup.order || (body.orderSnapshot ? normalizeOrderRecord(body.orderSnapshot) : null);

    const prevTracking = String(existingOrder?.trackingNumber || '').trim();
    const prevStatus = normalizeStatusLabel(existingOrder?.fulfillmentStatus || existingOrder?.status || 'Processing');
    const lastNotifiedStatus = String(existingOrder?.lastNotifiedStatus || '');
    const trackingNotifiedAt = String(existingOrder?.trackingNotifiedAt || '');

    const nextStatus =
      body.status !== undefined || body.fulfillmentStatus !== undefined
        ? normalizeStatusLabel(body.fulfillmentStatus ?? body.status)
        : prevStatus;
    const nextTracking =
      body.trackingNumber !== undefined ? String(body.trackingNumber).trim() : prevTracking;
    const nextCarrier =
      body.carrier !== undefined
        ? String(body.carrier).trim()
        : String(existingOrder?.carrier || '').trim();
    const nextTrackingUrl =
      body.trackingUrl !== undefined
        ? String(body.trackingUrl).trim()
        : String(existingOrder?.trackingUrl || '').trim();

    if (db) {
      await persistOrderUpdate(db, id, {
        status: nextStatus,
        fulfillmentStatus: nextStatus,
        trackingNumber: nextTracking,
        carrier: nextCarrier,
        trackingUrl: nextTrackingUrl,
      });
    }

    const sendNotificationEnabled = body.sendNotification !== false;
    const notifyOnDelivered = Boolean(body.notifyOnDelivered);
    const forceResend = Boolean(body.forceResend);

    let notification: {
      triggered: boolean;
      sent: boolean;
      skipped?: boolean;
      reason?: string;
      error?: string;
      to?: string;
      lastNotifiedStatus?: string;
      trackingNotifiedAt?: string;
    } = {
      triggered: false,
      sent: false,
      skipped: true,
      reason: 'Notification disabled',
    };

    if (sendNotificationEnabled) {
      const triggerCheck = shouldTriggerOrderEmail({
        prevTracking,
        nextTracking,
        prevStatus,
        nextStatus,
        lastNotifiedStatus,
        trackingNotifiedAt,
        notifyOnDelivered,
        forceResend,
      });

      if (!triggerCheck.shouldSend) {
        notification = {
          triggered: false,
          sent: false,
          skipped: true,
          reason: triggerCheck.reason,
          lastNotifiedStatus: lastNotifiedStatus || undefined,
          trackingNotifiedAt: trackingNotifiedAt || undefined,
        };
      } else {
        const customerEmail = String(body.customerEmail || existingOrder?.email || '').trim();
        if (!customerEmail || !customerEmail.includes('@')) {
          notification = {
            triggered: true,
            sent: false,
            error: 'Valid customer email not found on order',
          };
        } else {
          try {
            const emailPayload = buildOrderFulfillmentEmail({
              ...(existingOrder || {}),
              id,
              email: customerEmail,
              status: nextStatus,
              fulfillmentStatus: nextStatus,
              trackingNumber: nextTracking,
              carrier: nextCarrier || 'Express Courier',
              trackingUrl: nextTrackingUrl,
            });

            await sendZohoTransactionalEmail(env, {
              to: customerEmail,
              subject: emailPayload.subject,
              html: emailPayload.html,
              text: emailPayload.text,
            });

            const notifiedAt = new Date().toISOString();
            const notifiedStatus = nextStatus === 'Delivered' ? 'Delivered' : 'Shipped';

            if (db) {
              await persistOrderUpdate(db, id, {
                lastNotifiedStatus: notifiedStatus,
                trackingNotifiedAt: notifiedAt,
              });
            }

            notification = {
              triggered: true,
              sent: true,
              to: customerEmail,
              lastNotifiedStatus: notifiedStatus,
              trackingNotifiedAt: notifiedAt,
            };
          } catch (mailErr: any) {
            console.error('[Cloudflare Pages /api/orders/:id] SMTP error:', mailErr);
            notification = {
              triggered: true,
              sent: false,
              to: customerEmail,
              error: mailErr?.message || 'SMTP send failed',
            };
          }
        }
      }
    }

    const updatedOrder = existingOrder
      ? {
          ...existingOrder,
          status: nextStatus,
          fulfillmentStatus: nextStatus,
          trackingNumber: nextTracking,
          carrier: nextCarrier,
          trackingUrl: nextTrackingUrl,
          lastNotifiedStatus: notification.lastNotifiedStatus ?? existingOrder.lastNotifiedStatus,
          trackingNotifiedAt: notification.trackingNotifiedAt ?? existingOrder.trackingNotifiedAt,
          trackingUpdatedAt: new Date().toISOString(),
        }
      : {
          id,
          status: nextStatus,
          fulfillmentStatus: nextStatus,
          trackingNumber: nextTracking,
          carrier: nextCarrier,
          trackingUrl: nextTrackingUrl,
          lastNotifiedStatus: notification.lastNotifiedStatus,
          trackingNotifiedAt: notification.trackingNotifiedAt,
        };

    return jsonResponse({ success: true, order: updatedOrder, notification }, 200, corsHeaders);
  } catch (err: any) {
    console.error('[Cloudflare Pages /api/orders/:id] Error:', err);
    return jsonResponse(
      { success: false, error: err?.message || 'Failed to update order' },
      500,
      corsHeaders
    );
  }
};
