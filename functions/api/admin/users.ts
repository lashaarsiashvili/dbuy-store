// Cloudflare Pages Function: /api/admin/users
// Authenticated D1 CRUD for Admin-managed users.
// Merges authoritative D1 `users` table with legacy `store_kv['registered_users']`
// so Google Sign-In, email accounts, and admin-managed users persist across incognito sessions.
// Never exposes password hashes, salts, or session tokens.

import {
  verifyAdminRequest,
  verifyAdminRequestDetailed,
  getOrderCorsHeaders,
  ensureUsersRegistrationColumns,
} from '../../_helpers/ordersDb';

const PRIMARY_ADMIN_EMAIL = 'lashaarsiashvili@gmail.com';

export const onRequestOptions = async (context: { request: Request }) => {
  const corsHeaders = getOrderCorsHeaders(context.request);
  return new Response(null, { status: 204, headers: corsHeaders });
};

function jsonResponse(data: any, corsHeaders: Record<string, string>, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
      'Cache-Control': 'private, no-store, no-cache, must-revalidate, max-age=0',
      Pragma: 'no-cache',
      Expires: '0',
      Vary: 'Authorization, Cookie, Origin',
    },
  });
}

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
    role: email === PRIMARY_ADMIN_EMAIL || raw.role === 'admin' ? 'admin' : 'customer',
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

async function fetchMergedUsers(db: any): Promise<any[]> {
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

  return Array.from(mergedByEmail.values()).sort((a, b) => {
    const tA = new Date(a.lastLoginAt || a.createdAt || 0).getTime();
    const tB = new Date(b.lastLoginAt || b.createdAt || 0).getTime();
    return tB - tA;
  });
}

export const onRequestGet = async (context: { request: Request; env: any }) => {
  const { request, env } = context;
  const corsHeaders = getOrderCorsHeaders(request);

  const auth = await verifyAdminRequestDetailed(request, env);
  if (!auth.authorized) {
    return jsonResponse({ success: false, error: auth.reason || 'Unauthorized: Admin access required' }, corsHeaders, auth.status);
  }

  const db = env?.DB;
  if (!db || typeof db.prepare !== 'function') {
    return jsonResponse({ success: true, users: [], total: 0, source: 'empty' }, corsHeaders, 200);
  }

  try {
    await ensureUsersRegistrationColumns(db);
    const users = await fetchMergedUsers(db);
    return jsonResponse({ success: true, users, total: users.length, source: 'd1' }, corsHeaders, 200);
  } catch (err: any) {
    return jsonResponse({ success: false, error: err?.message || 'Failed to load users' }, corsHeaders, 500);
  }
};

async function handleUpsertUser(context: { request: Request; env: any }) {
  const { request, env } = context;
  const corsHeaders = getOrderCorsHeaders(request);

  const isAdmin = await verifyAdminRequest(request, env);
  if (!isAdmin) {
    return jsonResponse({ success: false, error: 'Unauthorized: Admin access required' }, corsHeaders, 403);
  }

  const db = env?.DB;
  if (!db || typeof db.prepare !== 'function') {
    return jsonResponse({ success: false, error: 'Database unavailable' }, corsHeaders, 500);
  }

  try {
    await ensureUsersRegistrationColumns(db);
    await db.exec('CREATE TABLE IF NOT EXISTS store_kv (key TEXT PRIMARY KEY, value TEXT);').catch(() => {});

    const body = await request.json<any>().catch(() => null);
    if (!body || typeof body !== 'object') {
      return jsonResponse({ success: false, error: 'Invalid request body' }, corsHeaders, 400);
    }

    const email = String(body.email || '').trim().toLowerCase();
    if (!email || !email.includes('@')) {
      return jsonResponse({ success: false, error: 'Valid email address is required' }, corsHeaders, 400);
    }

    const nowIso = new Date().toISOString();
    const existingRow: any = await db
      .prepare('SELECT * FROM users WHERE lower(email) = ? LIMIT 1')
      .bind(email)
      .first()
      .catch(() => null);

    let kvUsers: Record<string, any> = {};
    try {
      const kvRow: any = await db
        .prepare("SELECT value FROM store_kv WHERE key = 'registered_users'")
        .first()
        .catch(() => null);
      if (kvRow?.value) {
        const parsed = JSON.parse(kvRow.value);
        if (parsed && typeof parsed === 'object') kvUsers = parsed;
      }
    } catch {}

    const prevKv = kvUsers[email] || {};
    const userId = existingRow?.id || prevKv.id || `usr_${email.replace(/[^a-z0-9]/gi, '_')}`;
    const name =
      typeof body.name === 'string' && body.name.trim()
        ? body.name.trim()
        : (existingRow?.name || prevKv.name || 'Customer');
    const role =
      email === PRIMARY_ADMIN_EMAIL
        ? 'admin'
        : body.role === 'admin'
        ? 'admin'
        : body.role === 'customer'
        ? 'customer'
        : (existingRow?.role || prevKv.role || 'customer');
    const provider =
      typeof body.provider === 'string' && body.provider.trim()
        ? body.provider.trim()
        : typeof body.authProvider === 'string' && body.authProvider.trim()
        ? body.authProvider.trim()
        : (existingRow?.provider || prevKv.provider || 'email');
    const country = 'country' in body ? String(body.country || '').trim() : (existingRow?.country || prevKv.country || 'Georgia');
    const city = 'city' in body ? String(body.city || '').trim() : (existingRow?.city || prevKv.city || 'Tbilisi');
    const zip = 'zip' in body ? String(body.zip || '').trim() : (existingRow?.zip || prevKv.zip || '');
    const address = 'address' in body ? String(body.address || '').trim() : (existingRow?.address || prevKv.address || '');
    const phone = 'phone' in body ? String(body.phone || '').trim() : (existingRow?.phone || prevKv.phone || '');
    const createdAt = existingRow?.created_at || prevKv.createdAt || nowIso;

    if (existingRow) {
      await db
        .prepare(`
          UPDATE users SET
            name = ?,
            role = ?,
            provider = ?,
            country = ?,
            city = ?,
            zip = ?,
            address = ?,
            phone = ?,
            is_registered = 1,
            updated_at = ?
          WHERE id = ?
        `)
        .bind(name, role, provider, country, city, zip, address, phone, nowIso, userId)
        .run();
    } else {
      await db
        .prepare(`
          INSERT INTO users (
            id, google_id, email, name, picture, role, provider,
            country, city, zip, address, phone, is_registered,
            created_at, last_login_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
        `)
        .bind(
          userId,
          prevKv.googleId || null,
          email,
          name,
          prevKv.picture || null,
          role,
          provider,
          country,
          city,
          zip,
          address,
          phone,
          createdAt,
          prevKv.lastLoginAt || nowIso,
          nowIso
        )
        .run();
    }

    kvUsers[email] = {
      ...prevKv,
      id: userId,
      userId,
      email,
      name,
      role,
      provider,
      authProvider: provider,
      isRegistered: true,
      country,
      city,
      zip,
      address,
      phone,
      createdAt,
      updatedAt: nowIso,
    };

    await db
      .prepare("INSERT OR REPLACE INTO store_kv (key, value) VALUES ('registered_users', ?)")
      .bind(JSON.stringify(kvUsers))
      .run();

    const users = await fetchMergedUsers(db);
    return jsonResponse(
      {
        success: true,
        user: sanitizeUserRecord(kvUsers[email]),
        users,
        total: users.length,
        updatedAt: nowIso,
      },
      corsHeaders,
      200
    );
  } catch (err: any) {
    return jsonResponse({ success: false, error: err?.message || 'Failed to save user' }, corsHeaders, 500);
  }
}

export const onRequestPost = handleUpsertUser;
export const onRequestPut = handleUpsertUser;
export const onRequestPatch = handleUpsertUser;

export const onRequestDelete = async (context: { request: Request; env: any }) => {
  const { request, env } = context;
  const corsHeaders = getOrderCorsHeaders(request);

  const isAdmin = await verifyAdminRequest(request, env);
  if (!isAdmin) {
    return jsonResponse({ success: false, error: 'Unauthorized: Admin access required' }, corsHeaders, 403);
  }

  const db = env?.DB;
  if (!db || typeof db.prepare !== 'function') {
    return jsonResponse({ success: false, error: 'Database unavailable' }, corsHeaders, 500);
  }

  try {
    await ensureUsersRegistrationColumns(db);
    const url = new URL(request.url);
    const body = await request.json<any>().catch(() => ({}));
    const email = String(body?.email || url.searchParams.get('email') || '').trim().toLowerCase();

    if (!email || !email.includes('@')) {
      return jsonResponse({ success: false, error: 'Valid email is required' }, corsHeaders, 400);
    }

    if (email === PRIMARY_ADMIN_EMAIL) {
      return jsonResponse({ success: false, error: 'Cannot delete primary admin account' }, corsHeaders, 403);
    }

    await db.prepare('DELETE FROM users WHERE lower(email) = ?').bind(email).run().catch(() => {});
    await db.prepare('DELETE FROM user_sessions WHERE lower(email) = ?').bind(email).run().catch(() => {});

    try {
      const kvRow: any = await db
        .prepare("SELECT value FROM store_kv WHERE key = 'registered_users'")
        .first()
        .catch(() => null);
      if (kvRow?.value) {
        const kvUsers = JSON.parse(kvRow.value);
        if (kvUsers && typeof kvUsers === 'object' && email in kvUsers) {
          delete kvUsers[email];
          await db
            .prepare("INSERT OR REPLACE INTO store_kv (key, value) VALUES ('registered_users', ?)")
            .bind(JSON.stringify(kvUsers))
            .run();
        }
      }
    } catch {}

    const users = await fetchMergedUsers(db);
    return jsonResponse(
      { success: true, deletedEmail: email, users, total: users.length },
      corsHeaders,
      200
    );
  } catch (err: any) {
    return jsonResponse({ success: false, error: err?.message || 'Failed to delete user' }, corsHeaders, 500);
  }
};
