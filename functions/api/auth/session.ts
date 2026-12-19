// Cloudflare Pages Function: /api/auth/session
// Verifies an active user session token against D1 `user_sessions` and `users`
// so signed-in Google and email users are recognized as registered accounts on reload.

import {
  getOrderCorsHeaders,
  ensureUsersRegistrationColumns,
  extractSessionTokenCookie,
  isAdminEmail,
} from '../../_helpers/ordersDb';

export const onRequestOptions = async (context: { request: Request }) => {
  const corsHeaders = getOrderCorsHeaders(context.request);
  return new Response(null, { status: 204, headers: corsHeaders });
};

export const onRequestGet = async (context: { request: Request; env: any }) => {
  const { request, env } = context;
  const corsHeaders = getOrderCorsHeaders(request);

  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim() || extractSessionTokenCookie(request);

  if (!token) {
    return new Response(JSON.stringify({ success: false, authenticated: false }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }

  const db = env?.DB;
  if (!db || typeof db.prepare !== 'function') {
    return new Response(JSON.stringify({ success: false, authenticated: false }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }

  try {
    await ensureUsersRegistrationColumns(db);

    let userRow: any = await db
      .prepare(
        `SELECT u.*, s.email AS session_email, s.user_id AS session_user_id
         FROM user_sessions s
         LEFT JOIN users u ON u.id = s.user_id OR lower(u.email) = lower(s.email)
         WHERE s.session_token = ?
           AND (s.expires_at IS NULL OR datetime(s.expires_at) > datetime('now'))
         LIMIT 1`
      )
      .bind(token)
      .first()
      .catch(() => null);

    if (!userRow) {
      userRow = await db
        .prepare('SELECT * FROM users WHERE session_token = ? LIMIT 1')
        .bind(token)
        .first()
        .catch(() => null);
    }

    if (!userRow) {
      const kvUsersRow: any = await db
        .prepare("SELECT value FROM store_kv WHERE key = 'registered_users'")
        .first()
        .catch(() => null);
      if (kvUsersRow?.value) {
        try {
          const parsedUsers = JSON.parse(kvUsersRow.value);
          if (parsedUsers && typeof parsedUsers === 'object') {
            for (const u of Object.values(parsedUsers) as any[]) {
              if (u && u.sessionToken && String(u.sessionToken) === token) {
                userRow = u;
                break;
              }
            }
          }
        } catch {}
      }
    }

    const rawEmail = userRow?.email || userRow?.session_email;
    if (!userRow || !rawEmail) {
      return new Response(JSON.stringify({ success: false, authenticated: false }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      });
    }

    const email = String(rawEmail).trim().toLowerCase();
    const provider = userRow.provider || userRow.authProvider || (userRow.google_id || userRow.googleId ? 'google' : 'email');
    const isAdmin = isAdminEmail(email, env) || String(userRow.role || '').toLowerCase() === 'admin';
    const resolvedId = userRow.id || userRow.userId || userRow.session_user_id || `usr_${email.replace(/[^a-z0-9]/gi, '_')}`;

    return new Response(
      JSON.stringify({
        success: true,
        authenticated: true,
        isAdmin,
        sessionToken: token,
        user: {
          id: resolvedId,
          userId: resolvedId,
          googleId: userRow.google_id || userRow.googleId || undefined,
          email,
          name: userRow.name || 'Customer',
          picture: userRow.picture || undefined,
          role: isAdmin ? 'admin' : 'customer',
          provider,
          authProvider: provider,
          isRegistered: userRow.is_registered !== 0 && userRow.isRegistered !== false,
          sessionToken: token,
          country: userRow.country || 'Georgia',
          city: userRow.city || 'Tbilisi',
          zip: userRow.zip || '',
          address: userRow.address || '',
          phone: userRow.phone || '',
          createdAt: userRow.created_at || userRow.createdAt || undefined,
          lastLoginAt: userRow.last_login_at || userRow.lastLoginAt || undefined,
          updatedAt: userRow.updated_at || userRow.updatedAt || undefined,
        },
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      }
    );
  } catch (err: any) {
    return new Response(JSON.stringify({ success: false, error: err?.message || 'Session check failed' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }
};
