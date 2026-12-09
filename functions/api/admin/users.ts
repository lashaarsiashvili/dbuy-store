// Cloudflare Pages Function: /api/admin/users
// Returns the authoritative, sanitized list of registered users merged from D1 `users` table
// and `store_kv['registered_users']` so Google Sign-In and email accounts always appear in Admin Users.

import {
  verifyAdminRequest,
  getOrderCorsHeaders,
  ensureUsersRegistrationColumns,
} from '../../_helpers/ordersDb';

export const onRequestOptions = async (context: { request: Request }) => {
  const corsHeaders = getOrderCorsHeaders(context.request);
  return new Response(null, { status: 204, headers: corsHeaders });
};

function sanitizeUserRecord(raw: any): any | null {
  if (!raw || typeof raw !== 'object' || !raw.email) return null;
  const email = String(raw.email).trim().toLowerCase();
  if (!email) return null;
  const provider = raw.provider || raw.authProvider || (raw.google_id || raw.googleId ? 'google' : 'email');
  return {
    id: raw.id || raw.userId || `usr_${email.replace(/[^a-z0-9]/gi, '_')}`,
    userId: raw.userId || raw.id || `usr_${email.replace(/[^a-z0-9]/gi, '_')}`,
    googleId: raw.googleId || raw.google_id || undefined,
    email,
    name: raw.name || 'Customer',
    picture: raw.picture || undefined,
    role: email === 'lashaarsiashvili@gmail.com' || raw.role === 'admin' ? 'admin' : 'customer',
    provider,
    authProvider: provider,
    isRegistered: raw.isRegistered !== false && raw.is_registered !== 0,
    country: raw.country || 'Georgia',
    city: raw.city || 'Tbilisi',
    zip: raw.zip || '',
    address: raw.address || '',
    phone: raw.phone || '',
    createdAt: raw.createdAt || raw.created_at || new Date().toISOString(),
    lastLoginAt: raw.lastLoginAt || raw.last_login_at || raw.createdAt || raw.created_at || undefined,
    updatedAt: raw.updatedAt || raw.updated_at || undefined,
  };
}

export const onRequestGet = async (context: { request: Request; env: any }) => {
  const { request, env } = context;
  const corsHeaders = getOrderCorsHeaders(request);

  const isAdmin = await verifyAdminRequest(request, env);
  if (!isAdmin) {
    return new Response(JSON.stringify({ success: false, error: 'Unauthorized: Admin access required' }), {
      status: 403,
      headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }

  const db = env?.DB;
  if (!db || typeof db.prepare !== 'function') {
    return new Response(JSON.stringify({ success: true, users: [] }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }

  try {
    await ensureUsersRegistrationColumns(db);
    const mergedByEmail = new Map<string, any>();

    // 1. Read legacy/backup store_kv registered_users first
    try {
      const kvRow: any = await db
        .prepare("SELECT value FROM store_kv WHERE key = 'registered_users'")
        .first()
        .catch(() => null);
      if (kvRow?.value) {
        const parsed = JSON.parse(kvRow.value);
        if (parsed && typeof parsed === 'object') {
          for (const raw of Object.values(parsed)) {
            const clean = sanitizeUserRecord(raw);
            if (clean) mergedByEmail.set(clean.email, clean);
          }
        }
      }
    } catch {}

    // 2. Merge authoritative relational `users` table rows on top
    try {
      const { results } = await db
        .prepare('SELECT * FROM users ORDER BY COALESCE(last_login_at, created_at) DESC')
        .all();
      if (Array.isArray(results)) {
        for (const row of results) {
          const clean = sanitizeUserRecord(row);
          if (clean) {
            const prev = mergedByEmail.get(clean.email) || {};
            mergedByEmail.set(clean.email, {
              ...prev,
              ...clean,
              googleId: clean.googleId || prev.googleId,
              picture: clean.picture || prev.picture,
              createdAt: clean.createdAt || prev.createdAt,
            });
          }
        }
      }
    } catch (err) {
      console.warn('[/api/admin/users] D1 users table query warning:', err);
    }

    const users = Array.from(mergedByEmail.values()).sort((a, b) => {
      const tA = new Date(a.lastLoginAt || a.createdAt || 0).getTime();
      const tB = new Date(b.lastLoginAt || b.createdAt || 0).getTime();
      return tB - tA;
    });

    return new Response(JSON.stringify({ success: true, users }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ success: false, error: err?.message || 'Failed to load users' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }
};
