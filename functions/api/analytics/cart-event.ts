// Cloudflare Pages Function: POST /api/analytics/cart-event
// Append-only logger for Add to Cart & Remove from Cart actions (both Google users and Guests).
// Automatically detects country (CF-IPCountry / cf.country), city, and device (User-Agent).
// Prioritizes verified server session for user_email/actor_type='google'; returns clear HTTP 200/400/500 JSON.

import { getOrderCorsHeaders, isTrustedMutationOrigin } from '../../_helpers/ordersDb';
import {
  detectRequestGeoAndDevice,
  ensureCartEventsTable,
  extractCookieValue,
  resolveCartSessionActor,
  sanitizeAnonId,
  sanitizeCartImageUrl,
  sanitizeOptionalEmail,
  type CartEventType,
} from '../../_helpers/cartEventsDb';

function generateEventId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `ce_${crypto.randomUUID()}`;
    }
  } catch {}
  return `ce_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export const onRequestOptions = async (context: { request: Request }) => {
  const corsHeaders = getOrderCorsHeaders(context.request);
  return new Response(null, { status: 204, headers: corsHeaders });
};

export const onRequestPost = async (context: { request: Request; env: any }) => {
  const { request, env } = context;
  const corsHeaders = getOrderCorsHeaders(request);

  const json = (payload: Record<string, unknown>, status = 200) =>
    new Response(JSON.stringify(payload), {
      status,
      headers: {
        ...corsHeaders,
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      },
    });

  if (!isTrustedMutationOrigin(request)) {
    return json({ ok: false, success: false, error: 'Untrusted origin' }, 403);
  }

  let body: any = null;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, success: false, error: 'Invalid JSON body' }, 400);
  }

  if (!body || typeof body !== 'object') {
    return json({ ok: false, success: false, error: 'Request body must be a JSON object' }, 400);
  }

  const rawEventType = String(body.event_type || '').trim().toLowerCase();
  if (rawEventType !== 'add_to_cart' && rawEventType !== 'remove_from_cart') {
    return json(
      { ok: false, success: false, error: "Invalid event_type: expected 'add_to_cart' or 'remove_from_cart'" },
      400
    );
  }
  const eventType: CartEventType = rawEventType;

  const productId = String(body.product_id || '').trim().slice(0, 160);
  if (!productId) {
    return json({ ok: false, success: false, error: 'product_id is required' }, 400);
  }

  const productTitle = String(body.product_title || 'Product').trim().slice(0, 240) || 'Product';
  const productImage = sanitizeCartImageUrl(body.product_image);

  const rawQty = Number(body.quantity ?? 1);
  const quantity = Number.isFinite(rawQty) ? Math.max(1, Math.min(999, Math.round(rawQty))) : 1;

  const rawPrice = Number(body.price_usd);
  if (!Number.isFinite(rawPrice) || rawPrice < 0 || rawPrice > 1_000_000) {
    return json({ ok: false, success: false, error: 'Valid price_usd (>= 0) is required' }, 400);
  }
  const priceUsd = Number(rawPrice.toFixed(2));

  // Accept anon_id from request body, falling back to first-party dbuy_anon_id cookie for mobile resilience
  const anonId =
    sanitizeAnonId(body.anon_id) || sanitizeAnonId(extractCookieValue(request, 'dbuy_anon_id'));
  if (!anonId) {
    return json({ ok: false, success: false, error: 'anon_id is required' }, 400);
  }

  const db = env?.DB;
  if (!db || typeof db.prepare !== 'function') {
    return json({ ok: false, success: false, error: 'Database unavailable' }, 500);
  }

  try {
    const schemaOk = await ensureCartEventsTable(db);
    if (!schemaOk) {
      return json({ ok: false, success: false, error: 'Failed to initialize cart_events table' }, 500);
    }

    // Automatically detect country, city, and device server-side from Cloudflare headers / UA
    const { country, city, device } = detectRequestGeoAndDevice(request);

    // Prioritize verified server session for actor_type='google' & user_email.
    // If no session token matched, allow a validated fallback user_email for contact visibility
    // while keeping actor_type strictly 'guest' (never promoting unverified callers to 'google').
    const sessionActor = await resolveCartSessionActor(request, db);
    const fallbackEmail = sessionActor.userEmail ? null : sanitizeOptionalEmail(body.user_email);
    const actorType = sessionActor.actorType;
    const userId = sessionActor.userId;
    const userEmail = sessionActor.userEmail || fallbackEmail;

    const id = generateEventId();
    const createdAt = new Date().toISOString();

    await db
      .prepare(
        `INSERT INTO cart_events (
           id, event_type, actor_type, user_id, user_email, anon_id,
           country, city, device,
           product_id, product_title, product_image, quantity, price_usd, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        id,
        eventType,
        actorType,
        userId,
        userEmail,
        anonId,
        country,
        city,
        device,
        productId,
        productTitle,
        productImage,
        quantity,
        priceUsd,
        createdAt
      )
      .run();

    return json(
      {
        ok: true,
        success: true,
        id,
        event_type: eventType,
        actor_type: actorType,
        user_email: userEmail,
        country,
        city,
        device,
        created_at: createdAt,
      },
      200
    );
  } catch (err: any) {
    const message = err?.message || 'Failed to record cart event';
    console.error('[POST /api/analytics/cart-event] D1 error:', message);
    return json({ ok: false, success: false, error: message }, 500);
  }
};
