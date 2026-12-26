// Cloudflare Pages Function: POST /api/analytics/cart-event
// Append-only logger for Add to Cart & Remove from Cart actions (both Google users and Guests).
// NEVER deletes or updates existing rows. Server derives authenticated user identity from session.

import { getOrderCorsHeaders, isTrustedMutationOrigin } from '../../_helpers/ordersDb';
import {
  ensureCartEventsTable,
  resolveCartSessionActor,
  sanitizeAnonId,
  sanitizeCartImageUrl,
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
    return json({ success: false, error: 'Untrusted origin' }, 403);
  }

  let body: any = null;
  try {
    body = await request.json();
  } catch {
    return json({ success: false, error: 'Invalid JSON body' }, 400);
  }

  if (!body || typeof body !== 'object') {
    return json({ success: false, error: 'Request body must be an object' }, 400);
  }

  const rawEventType = String(body.event_type || '').trim().toLowerCase();
  if (rawEventType !== 'add_to_cart' && rawEventType !== 'remove_from_cart') {
    return json({ success: false, error: 'Invalid event_type' }, 400);
  }
  const eventType: CartEventType = rawEventType;

  const productId = String(body.product_id || '').trim().slice(0, 160);
  if (!productId) {
    return json({ success: false, error: 'product_id is required' }, 400);
  }

  const productTitle = String(body.product_title || 'Product').trim().slice(0, 240) || 'Product';
  const productImage = sanitizeCartImageUrl(body.product_image);

  const rawQty = Number(body.quantity ?? 1);
  const quantity = Number.isFinite(rawQty) ? Math.max(1, Math.min(999, Math.round(rawQty))) : 1;

  const rawPrice = Number(body.price_usd);
  if (!Number.isFinite(rawPrice) || rawPrice < 0 || rawPrice > 1_000_000) {
    return json({ success: false, error: 'Valid price_usd is required' }, 400);
  }
  const priceUsd = Number(rawPrice.toFixed(2));

  const anonId = sanitizeAnonId(body.anon_id);
  if (!anonId) {
    return json({ success: false, error: 'anon_id is required' }, 400);
  }

  const db = env?.DB;
  if (!db || typeof db.prepare !== 'function') {
    return json({ success: false, error: 'Database unavailable' }, 503);
  }

  try {
    await ensureCartEventsTable(db);

    // Derive actor identity strictly from verified server session — never trust spoofed client email/user_id
    const sessionActor = await resolveCartSessionActor(request, db);
    const id = generateEventId();
    const createdAt = new Date().toISOString();

    await db
      .prepare(
        `INSERT INTO cart_events (
           id, event_type, actor_type, user_id, user_email, anon_id,
           product_id, product_title, product_image, quantity, price_usd, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        id,
        eventType,
        sessionActor.actorType,
        sessionActor.userId,
        sessionActor.userEmail,
        anonId,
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
        success: true,
        id,
        event_type: eventType,
        actor_type: sessionActor.actorType,
        created_at: createdAt,
      },
      201
    );
  } catch (err: any) {
    console.warn('[POST /api/analytics/cart-event] insert error:', err?.message || err);
    return json({ success: false, error: 'Failed to record cart event' }, 500);
  }
};
