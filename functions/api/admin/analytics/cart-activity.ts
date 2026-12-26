// Cloudflare Pages Function: GET /api/admin/analytics/cart-activity
// Admin-protected endpoint returning summary KPIs and chronological append-only cart events from D1.

import { verifyAdminRequestDetailed, getOrderCorsHeaders } from '../../../_helpers/ordersDb';
import {
  formatD1Error,
  normalizeCartActivityFilter,
  normalizeCartActivityRange,
  queryCartActivityFromD1,
  resolveCartEventsDb,
} from '../../../_helpers/cartEventsDb';

export const onRequestOptions = async (context: { request: Request }) => {
  const corsHeaders = getOrderCorsHeaders(context.request);
  return new Response(null, { status: 204, headers: corsHeaders });
};

export const onRequestGet = async (context: { request: Request; env: any }) => {
  const { request, env } = context;
  const corsHeaders = getOrderCorsHeaders(request);

  const auth = await verifyAdminRequestDetailed(request, env);
  if (!auth.authorized) {
    return new Response(
      JSON.stringify({
        success: false,
        error: auth.reason || 'Unauthorized: Admin access required',
      }),
      {
        status: auth.status,
        headers: {
          ...corsHeaders,
          'Content-Type': 'application/json',
          'Cache-Control': 'private, no-store, no-cache, must-revalidate, max-age=0',
          Vary: 'Authorization, Cookie, Origin',
        },
      }
    );
  }

  const url = new URL(request.url);
  const range = normalizeCartActivityRange(url.searchParams.get('range'));
  const filter = normalizeCartActivityFilter(url.searchParams.get('filter'));
  const limitRaw = Number(url.searchParams.get('limit') || 250);
  const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(500, Math.round(limitRaw))) : 250;

  try {
    const db = resolveCartEventsDb(env);
    if (!db) {
      return new Response(
        JSON.stringify({
          ok: false,
          success: false,
          error: 'Database unavailable: Cloudflare D1 binding env.DB is missing or invalid',
        }),
        {
          status: 500,
          headers: {
            ...corsHeaders,
            'Content-Type': 'application/json',
            'Cache-Control': 'private, no-store',
          },
        }
      );
    }

    const { summary, events } = await queryCartActivityFromD1(db, range, filter, limit);

    return new Response(
      JSON.stringify({
        success: true,
        range,
        filter,
        summary,
        events,
        timestamp: new Date().toISOString(),
      }),
      {
        status: 200,
        headers: {
          ...corsHeaders,
          'Content-Type': 'application/json',
          'Cache-Control': 'private, no-store, no-cache, must-revalidate, max-age=0',
          Pragma: 'no-cache',
          Expires: '0',
          Vary: 'Authorization, Cookie, Origin',
        },
      }
    );
  } catch (err: any) {
    const message = formatD1Error(err, 'Failed to load cart activity');
    console.error('[GET /api/admin/analytics/cart-activity] error:', message);
    return new Response(
      JSON.stringify({ ok: false, success: false, error: message }),
      {
        status: 500,
        headers: {
          ...corsHeaders,
          'Content-Type': 'application/json',
          'Cache-Control': 'private, no-store',
        },
      }
    );
  }
};
