/**
 * GET /api/entitlements
 * Authenticated endpoint returning the signed-in buyer's own orders and digital download entitlements.
 * Never exposes private storagePath values.
 */

import {
  ensureOrdersNotificationColumns,
  getOrderCorsHeaders,
  normalizeOrderRecord,
} from '../_helpers/ordersDb';
import {
  ensureEntitlementsTable,
  sanitizeEntitlementForClient,
  verifyAuthenticatedCaller,
} from '../_helpers/digitalDownloads';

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
      'Cache-Control': 'private, no-store, max-age=0',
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

  if (request.method !== 'GET') {
    return jsonResponse({ success: false, error: 'Method Not Allowed' }, 405, corsHeaders);
  }

  if (!env?.DB || typeof env.DB.prepare !== 'function') {
    return jsonResponse({ success: false, error: 'Database connection unavailable' }, 500, corsHeaders);
  }

  const caller = await verifyAuthenticatedCaller(request, env);
  if (!caller) {
    return jsonResponse({ success: false, error: 'Authentication required' }, 401, corsHeaders);
  }

  try {
    const emailLower = caller.email.toLowerCase();
    const userId = caller.userId;

    // 1. Fetch caller's own orders (admins see all if ?scope=all)
    const url = new URL(request.url);
    const includeAll = caller.isAdmin && url.searchParams.get('scope') === 'all';
    const orderMap = new Map<string, any>();

    const cols = await ensureOrdersNotificationColumns(env.DB);
    if (cols.size > 0) {
      const ordersRes = await env.DB.prepare('SELECT * FROM orders ORDER BY created_at DESC')
        .all()
        .catch(() => ({ results: [] }));
      const rows = Array.isArray(ordersRes?.results) ? ordersRes.results : [];
      for (const r of rows) {
        const normalized = normalizeOrderRecord(r);
        if (!normalized) continue;
        const ownerEmail = String(normalized.email || '').trim().toLowerCase();
        const ownerId = String(normalized.userId || '').trim();
        if (includeAll || ownerEmail === emailLower || (ownerId && ownerId === userId)) {
          orderMap.set(String(normalized.id), normalized);
        }
      }
    }

    // Merge store_kv fallback orders
    try {
      const kvRow: any = await env.DB.prepare("SELECT value FROM store_kv WHERE key = 'orders'")
        .first()
        .catch(() => null);
      if (kvRow?.value) {
        const parsed = JSON.parse(kvRow.value);
        if (Array.isArray(parsed)) {
          for (const raw of parsed) {
            const normalized = normalizeOrderRecord(raw);
            if (!normalized || orderMap.has(String(normalized.id))) continue;
            const ownerEmail = String(normalized.email || '').trim().toLowerCase();
            const ownerId = String(normalized.userId || '').trim();
            if (includeAll || ownerEmail === emailLower || (ownerId && ownerId === userId)) {
              orderMap.set(String(normalized.id), normalized);
            }
          }
        }
      }
    } catch {}

    // 2. Fetch sanitized entitlements (never exposing storagePath)
    const tableReady = await ensureEntitlementsTable(env.DB);
    let entitlements: any[] = [];
    if (tableReady) {
      const entRes = includeAll
        ? await env.DB.prepare('SELECT * FROM entitlements ORDER BY updated_at DESC').all().catch(() => ({ results: [] }))
        : await env.DB.prepare(
            'SELECT * FROM entitlements WHERE lower(buyer_email) = ? OR user_id = ? ORDER BY updated_at DESC'
          )
            .bind(emailLower, userId)
            .all()
            .catch(() => ({ results: [] }));
      const rows = Array.isArray(entRes?.results) ? entRes.results : [];
      entitlements = rows.map(sanitizeEntitlementForClient).filter(Boolean);
    }

    const orders = Array.from(orderMap.values()).sort(
      (a, b) => new Date(b.createdAt || b.date || 0).getTime() - new Date(a.createdAt || a.date || 0).getTime()
    );

    return jsonResponse({ success: true, orders, entitlements }, 200, corsHeaders);
  } catch (err: any) {
    console.error('[GET /api/entitlements] Error:', err);
    return jsonResponse({ success: false, error: err?.message || 'Failed to load entitlements' }, 500, corsHeaders);
  }
};

export const onRequestGet = onRequest;
export const onRequestOptions = onRequest;
