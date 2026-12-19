// Cloudflare Pages Function: /api/auth/google
// Handles Google Sign-In with Database Verification, Automatic User Registration,
// Personal Data Space Isolation (user_profiles), and Active Session Token Generation.

import {
  ensureUsersRegistrationColumns,
  getOrderCorsHeaders,
  buildSessionCookieHeader,
  isAdminEmail,
} from '../../_helpers/ordersDb';

interface D1Database {
  prepare(query: string): {
    bind(...values: any[]): {
      first<T = any>(colName?: string): Promise<T | null>;
      run(): Promise<any>;
      all<T = any>(): Promise<{ results: T[] }>;
    };
    all<T = any>(): Promise<{ results: T[] }>;
    first<T = any>(colName?: string): Promise<T | null>;
    run(): Promise<any>;
  };
  exec(query: string): Promise<any>;
}

export interface Env {
  DB?: D1Database;
  STORE_KV?: any;
  ADMIN_EMAIL?: string;
  ADMIN_EMAILS?: string;
}

function generateSecureSessionToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('');
  return `sess_${Date.now().toString(36)}_${hex}`;
}

function jsonResponse(
  data: any,
  corsHeaders: Record<string, string>,
  status = 200,
  extraHeaders?: Record<string, string>
) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...corsHeaders,
      ...(extraHeaders || {}),
    },
  });
}

export const onRequestOptions = async (context: { request: Request }) => {
  const corsHeaders = getOrderCorsHeaders(context.request);
  return new Response(null, { status: 204, headers: corsHeaders });
};

async function verifyGoogleToken(params: {
  expectedEmail: string;
  accessToken?: string;
  idToken?: string;
}): Promise<{ ok: boolean; email?: string; sub?: string; name?: string; picture?: string; error?: string }> {
  const { expectedEmail, accessToken, idToken } = params;

  if (accessToken) {
    try {
      const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) {
        return { ok: false, error: `Google userinfo verification failed (HTTP ${res.status})` };
      }
      const info: any = await res.json().catch(() => null);
      const verifiedEmail = typeof info?.email === 'string' ? info.email.trim().toLowerCase() : '';
      if (!verifiedEmail || verifiedEmail !== expectedEmail) {
        return { ok: false, error: 'Google token email mismatch' };
      }
      return {
        ok: true,
        email: verifiedEmail,
        sub: typeof info?.sub === 'string' ? info.sub : undefined,
        name: typeof info?.name === 'string' ? info.name : undefined,
        picture: typeof info?.picture === 'string' ? info.picture : undefined,
      };
    } catch {
      return { ok: false, error: 'Failed to reach Google OAuth verification service' };
    }
  }

  if (idToken) {
    try {
      const res = await fetch(
        `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`
      );
      if (!res.ok) {
        return { ok: false, error: `Google ID token verification failed (HTTP ${res.status})` };
      }
      const info: any = await res.json().catch(() => null);
      const verifiedEmail = typeof info?.email === 'string' ? info.email.trim().toLowerCase() : '';
      const isVerifiedFlag = info?.email_verified === true || info?.email_verified === 'true';
      if (!verifiedEmail || !isVerifiedFlag || verifiedEmail !== expectedEmail) {
        return { ok: false, error: 'Google ID token email verification failed' };
      }
      return {
        ok: true,
        email: verifiedEmail,
        sub: typeof info?.sub === 'string' ? info.sub : undefined,
        name: typeof info?.name === 'string' ? info.name : undefined,
        picture: typeof info?.picture === 'string' ? info.picture : undefined,
      };
    } catch {
      return { ok: false, error: 'Failed to verify Google ID token' };
    }
  }

  return { ok: false, error: 'Missing Google OAuth token' };
}

async function ensureAuthTables(db: D1Database): Promise<void> {
  try {
    // 1. Main Users & Sessions Tables (plus safe additive migrations)
    await ensureUsersRegistrationColumns(db);

    // 2. Isolated Personal Profile & Data Space Table
    await db.exec(`
      CREATE TABLE IF NOT EXISTS user_profiles (
        user_id TEXT PRIMARY KEY,
        email TEXT NOT NULL,
        cart TEXT DEFAULT '[]',
        wishlist TEXT DEFAULT '[]',
        preferences TEXT DEFAULT '{}',
        shipping_address TEXT DEFAULT '{}',
        orders_history TEXT DEFAULT '[]',
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);

    // 3. Ensure store_kv exists for backward compatibility
    await db.exec(`
      CREATE TABLE IF NOT EXISTS store_kv (
        key TEXT PRIMARY KEY,
        value TEXT
      );
    `);
  } catch (err) {
    console.warn('[ensureAuthTables warning]:', err);
  }
}

export const onRequestPost = async (context: { request: Request; env: Env }) => {
  const { request, env } = context;
  const corsHeaders = getOrderCorsHeaders(request);
  try {
    const body: any = await request.json().catch(() => ({}));
    const { email, name, googleId, picture, accessToken, idToken } = body;

    if (!email || typeof email !== 'string' || !email.includes('@')) {
      return jsonResponse({ success: false, error: 'Valid email is required' }, corsHeaders, 400);
    }

    const cleanEmail = email.trim().toLowerCase();
    const cleanAccessToken = typeof accessToken === 'string' ? accessToken.trim() : '';
    const cleanIdToken = typeof idToken === 'string' ? idToken.trim() : '';

    // Verify Google OAuth token whenever provided, and strictly require it for admin accounts
    let verifiedGoogle: { sub?: string; name?: string; picture?: string } | null = null;
    if (cleanAccessToken || cleanIdToken) {
      const check = await verifyGoogleToken({
        expectedEmail: cleanEmail,
        accessToken: cleanAccessToken || undefined,
        idToken: cleanIdToken || undefined,
      });
      if (!check.ok) {
        return jsonResponse({ success: false, error: check.error || 'Google verification failed' }, corsHeaders, 401);
      }
      verifiedGoogle = check;
    } else if (isAdminEmail(cleanEmail, env)) {
      return jsonResponse(
        { success: false, error: 'Google OAuth token verification required for admin sign-in' },
        corsHeaders,
        401
      );
    }

    const cleanName =
      (verifiedGoogle?.name && verifiedGoogle.name.trim()) ||
      (name && typeof name === 'string' ? name.trim() : '') ||
      'Google User';
    const cleanGoogleId =
      (verifiedGoogle?.sub && verifiedGoogle.sub.trim()) ||
      (googleId && typeof googleId === 'string' ? googleId.trim() : '') ||
      '';
    const cleanPicture =
      (verifiedGoogle?.picture && verifiedGoogle.picture.trim()) ||
      (picture && typeof picture === 'string' ? picture.trim() : '') ||
      '';

    const db = env.DB;
    let isNewUser = false;
    let resolvedUser: any = null;
    let profileData: any = { cart: [], wishlist: [], preferences: {}, shipping_address: {} };
    const nowIso = new Date().toISOString();

    const sessionToken = generateSecureSessionToken();

    if (db) {
      await ensureAuthTables(db);

      // Check if user exists by google_id or lower(email)
      let existingUser: any = null;
      if (cleanGoogleId) {
        existingUser = await db.prepare('SELECT * FROM users WHERE google_id = ? OR lower(email) = ? LIMIT 1')
          .bind(cleanGoogleId, cleanEmail)
          .first()
          .catch(() => null);
      } else {
        existingUser = await db.prepare('SELECT * FROM users WHERE lower(email) = ? LIMIT 1')
          .bind(cleanEmail)
          .first()
          .catch(() => null);
      }

      if (!existingUser) {
        // --- NEW USER: Automatically insert into main admin database as registered Google user ---
        isNewUser = true;
        const newUserId = `usr_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 8)}`;
        const role = isAdminEmail(cleanEmail, env) ? 'admin' : 'customer';

        await db.prepare(`
          INSERT INTO users (
            id, google_id, email, name, picture, role, provider, session_token,
            country, city, zip, address, phone, is_registered, created_at, last_login_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, 'google', ?, 'Georgia', 'Tbilisi', '', '', '', 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        `).bind(
          newUserId,
          cleanGoogleId || null,
          cleanEmail,
          cleanName,
          cleanPicture || null,
          role,
          sessionToken
        ).run().catch((err: any) => console.error('Error inserting new user:', err));

        // Create isolated personal data space in user_profiles
        await db.prepare(`
          INSERT OR REPLACE INTO user_profiles (
            user_id, email, cart, wishlist, preferences, shipping_address, orders_history, created_at, updated_at
          ) VALUES (?, ?, '[]', '[]', '{}', '{}', '[]', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        `).bind(newUserId, cleanEmail).run().catch((err: any) => console.error('Error inserting user_profile:', err));

        resolvedUser = {
          id: newUserId,
          userId: newUserId,
          googleId: cleanGoogleId,
          email: cleanEmail,
          name: cleanName,
          picture: cleanPicture,
          role,
          provider: 'google',
          authProvider: 'google',
          isRegistered: true,
          sessionToken,
          country: 'Georgia',
          city: 'Tbilisi',
          zip: '',
          address: '',
          phone: '',
          createdAt: nowIso,
          lastLoginAt: nowIso,
          updatedAt: nowIso,
        };
      } else {
        // --- EXISTING USER: Upsert Google details, mark registered, update login time & session token ---
        isNewUser = false;
        const userId = existingUser.id;
        const role = isAdminEmail(cleanEmail, env) || String(existingUser.role || '').toLowerCase() === 'admin' ? 'admin' : 'customer';

        await db.prepare(`
          UPDATE users SET
            last_login_at = CURRENT_TIMESTAMP,
            updated_at = CURRENT_TIMESTAMP,
            session_token = ?,
            provider = 'google',
            is_registered = 1,
            role = ?,
            picture = COALESCE(?, picture),
            name = COALESCE(?, name),
            google_id = COALESCE(?, google_id)
          WHERE id = ?
        `).bind(
          sessionToken,
          role,
          cleanPicture || null,
          cleanName || null,
          cleanGoogleId || null,
          userId
        ).run().catch((err: any) => console.error('Error updating existing user:', err));

        // Ensure isolated personal space exists
        await db.prepare(`
          INSERT OR IGNORE INTO user_profiles (
            user_id, email, cart, wishlist, preferences, shipping_address, orders_history, created_at, updated_at
          ) VALUES (?, ?, '[]', '[]', '{}', '{}', '[]', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        `).bind(userId, cleanEmail).run().catch(() => {});

        // Fetch their isolated data space
        const profileRow: any = await db.prepare('SELECT * FROM user_profiles WHERE user_id = ?')
          .bind(userId)
          .first()
          .catch(() => null);

        if (profileRow) {
          try { profileData.cart = JSON.parse(profileRow.cart || '[]'); } catch {}
          try { profileData.wishlist = JSON.parse(profileRow.wishlist || '[]'); } catch {}
          try { profileData.preferences = JSON.parse(profileRow.preferences || '{}'); } catch {}
          try { profileData.shipping_address = JSON.parse(profileRow.shipping_address || '{}'); } catch {}
        }

        resolvedUser = {
          id: userId,
          userId,
          googleId: cleanGoogleId || existingUser.google_id,
          email: cleanEmail,
          name: cleanName || existingUser.name,
          picture: cleanPicture || existingUser.picture,
          role,
          provider: 'google',
          authProvider: 'google',
          isRegistered: true,
          sessionToken,
          country: existingUser.country || 'Georgia',
          city: existingUser.city || 'Tbilisi',
          zip: existingUser.zip || '',
          address: existingUser.address || '',
          phone: existingUser.phone || '',
          createdAt: existingUser.created_at || nowIso,
          lastLoginAt: nowIso,
          updatedAt: nowIso,
        };
      }

      // Record active session
      await db.prepare(`
        INSERT OR REPLACE INTO user_sessions (session_token, user_id, email, expires_at, created_at)
        VALUES (?, ?, ?, datetime('now', '+30 days'), CURRENT_TIMESTAMP)
      `).bind(sessionToken, resolvedUser.id, cleanEmail).run().catch(() => {});

      // Synchronize with KV registered_users for admin panel view backward compatibility
      try {
        const kvRes = await db.prepare("SELECT value FROM store_kv WHERE key = 'registered_users'").first();
        const registeredUsers = kvRes ? JSON.parse((kvRes as any).value || '{}') : {};
        registeredUsers[cleanEmail] = {
          ...(registeredUsers[cleanEmail] || {}),
          id: resolvedUser.id,
          userId: resolvedUser.id,
          googleId: resolvedUser.googleId,
          email: cleanEmail,
          name: resolvedUser.name,
          picture: resolvedUser.picture,
          role: resolvedUser.role,
          provider: 'google',
          authProvider: 'google',
          isRegistered: true,
          country: resolvedUser.country,
          city: resolvedUser.city,
          zip: resolvedUser.zip,
          address: resolvedUser.address,
          phone: resolvedUser.phone,
          createdAt: resolvedUser.createdAt,
          lastLoginAt: resolvedUser.lastLoginAt,
          updatedAt: nowIso,
          sessionToken,
        };
        await db.prepare("INSERT OR REPLACE INTO store_kv (key, value) VALUES ('registered_users', ?)")
          .bind(JSON.stringify(registeredUsers))
          .run();
      } catch (kvErr) {
        console.warn('KV sync error:', kvErr);
      }
    } else {
      // Fallback if D1 is not attached
      const fallbackUserId = `usr_${cleanEmail.replace(/[^a-z0-9]/gi, '_')}`;
      resolvedUser = {
        id: fallbackUserId,
        userId: fallbackUserId,
        googleId: cleanGoogleId,
        email: cleanEmail,
        name: cleanName,
        picture: cleanPicture,
        role: isAdminEmail(cleanEmail, env) ? 'admin' : 'customer',
        provider: 'google',
        authProvider: 'google',
        isRegistered: true,
        sessionToken,
        createdAt: nowIso,
        lastLoginAt: nowIso,
        updatedAt: nowIso,
      };
    }

    return jsonResponse(
      {
        success: true,
        isNewUser,
        sessionToken,
        user: resolvedUser,
        profile: profileData,
      },
      corsHeaders,
      200,
      { 'Set-Cookie': buildSessionCookieHeader(sessionToken) }
    );
  } catch (err: any) {
    console.error('[/api/auth/google error]:', err);
    return jsonResponse({ success: false, error: err?.message || 'Authentication error' }, corsHeaders, 500);
  }
};
