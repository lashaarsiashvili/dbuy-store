// Cloudflare Pages Function: /api/auth/session
// Verifies an active user session token against D1 `user_sessions` and `users`
// so signed-in Google and email users are recognized as registered accounts on reload.

import {
  getOrderCorsHeaders,
  ensureUsersRegistrationColumns,
  extractSessionTokenCookie,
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
        `SELECT u.*
         FROM user_sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.session_token = ?
           AND (s.expires_at IS NULL OR s.expires_at > CURRENT_TIMESTAMP)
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
      return new Response(JSON.stringify({ success: false, authenticated: false }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      });
    }

    const email = String(userRow.email).trim().toLowerCase();
    const provider = userRow.provider || (userRow.google_id ? 'google' : 'email');

    return new Response(
      JSON.stringify({
        success: true,
        authenticated: true,
        user: {
          id: userRow.id,
          userId: userRow.id,
          googleId: userRow.google_id || undefined,
          email,
          name: userRow.name || 'Customer',
          picture: userRow.picture || undefined,
          role: email === 'lashaarsiashvili@gmail.com' || userRow.role === 'admin' ? 'admin' : 'customer',
          provider,
          authProvider: provider,
          isRegistered: userRow.is_registered !== 0,
          country: userRow.country || 'Georgia',
          city: userRow.city || 'Tbilisi',
          zip: userRow.zip || '',
          address: userRow.address || '',
          phone: userRow.phone || '',
          createdAt: userRow.created_at || undefined,
          lastLoginAt: userRow.last_login_at || undefined,
          updatedAt: userRow.updated_at || undefined,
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
