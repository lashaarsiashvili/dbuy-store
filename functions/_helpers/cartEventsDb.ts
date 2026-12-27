// Safe additive D1 helper for append-only `cart_events` activity log.
// STRICT SAFETY: Only creates/upgrades/reads/appends to the `cart_events` table.
// Never modifies, deletes, or drops existing products, orders, billboards, users, analytics, or R2 media.

import { extractSessionTokenCookie, isAdminEmail } from './ordersDb';

export type CartEventType = 'add_to_cart' | 'remove_from_cart';
export type CartActorType = 'google' | 'guest';
export type CartDeviceType = 'mobile' | 'desktop';
export type CartActivityRange = 'today' | '7d' | '30d' | 'all';
export type CartActivityFilter = 'all' | 'google' | 'guest' | 'removed';

export interface CartEventRow {
  id: string;
  event_type: CartEventType;
  actor_type: CartActorType;
  user_id: string | null;
  user_email: string | null;
  anon_id: string;
  country: string;
  city: string | null;
  device: CartDeviceType;
  product_id: string;
  product_title: string;
  product_image: string | null;
  quantity: number;
  price_usd: number;
  created_at: string;
  removed_later?: boolean;
}

export interface CartActivitySummary {
  totalAddEvents: number;
  uniquePeopleCount: number;
  googleUsersCount: number;
  guestUsersCount: number;
  removedCount: number;
}

const DAY_MS = 86_400_000;
const TBILISI_OFFSET_MS = 4 * 60 * 60_000; // UTC+4 (Asia/Tbilisi)

const readyDbInstances = new WeakSet<object>();

const CREATE_CART_EVENTS_TABLE_SQL =
  "CREATE TABLE IF NOT EXISTS cart_events (id TEXT PRIMARY KEY, event_type TEXT NOT NULL CHECK (event_type IN ('add_to_cart', 'remove_from_cart')), actor_type TEXT NOT NULL CHECK (actor_type IN ('google', 'guest')), user_id TEXT NULL, user_email TEXT NULL, anon_id TEXT NOT NULL, country TEXT NULL, city TEXT NULL, device TEXT NULL, product_id TEXT NOT NULL, product_title TEXT NOT NULL, product_image TEXT NULL, quantity INTEGER DEFAULT 1, price_usd REAL NOT NULL, created_at TEXT NOT NULL)";

const CART_EVENTS_INDEX_SQLS: ReadonlyArray<{ name: string; sql: string }> = [
  {
    name: 'idx_cart_events_created_at',
    sql: 'CREATE INDEX IF NOT EXISTS idx_cart_events_created_at ON cart_events(created_at DESC)',
  },
  {
    name: 'idx_cart_events_type_created',
    sql: 'CREATE INDEX IF NOT EXISTS idx_cart_events_type_created ON cart_events(event_type, created_at DESC)',
  },
  {
    name: 'idx_cart_events_actor_created',
    sql: 'CREATE INDEX IF NOT EXISTS idx_cart_events_actor_created ON cart_events(actor_type, created_at DESC)',
  },
  {
    name: 'idx_cart_events_product_id',
    sql: 'CREATE INDEX IF NOT EXISTS idx_cart_events_product_id ON cart_events(product_id)',
  },
  {
    name: 'idx_cart_events_country',
    sql: 'CREATE INDEX IF NOT EXISTS idx_cart_events_country ON cart_events(country)',
  },
];

const ADDITIVE_CART_EVENTS_COLUMNS: ReadonlyArray<readonly [string, string]> = [
  ['country', 'TEXT NULL'],
  ['city', 'TEXT NULL'],
  ['device', 'TEXT NULL'],
];

/**
 * Resolves the project's canonical Cloudflare D1 binding (`env.DB`, matching `wrangler.toml`).
 */
export function resolveCartEventsDb(env: any): any {
  const db = env?.DB;
  if (!db || typeof db.prepare !== 'function') {
    return null;
  }
  return db;
}

/**
 * Extracts the real underlying database error message (including nested `cause.message` when present).
 */
export function formatD1Error(err: unknown, fallback = 'Unknown database error'): string {
  if (!err) return fallback;
  if (typeof err === 'string') return err.trim() || fallback;
  const anyErr = err as any;
  const parts: string[] = [];
  if (typeof anyErr?.message === 'string' && anyErr.message.trim()) {
    parts.push(anyErr.message.trim());
  }
  const causeMsg = anyErr?.cause?.message;
  if (typeof causeMsg === 'string' && causeMsg.trim() && !parts.includes(causeMsg.trim())) {
    parts.push(`cause: ${causeMsg.trim()}`);
  }
  if (parts.length > 0) return parts.join(' | ');
  const coerced = String(err);
  return coerced && coerced !== '[object Object]' ? coerced : fallback;
}

/**
 * Ensures `cart_events` table, additive geo/device columns, and indexes exist using individual
 * Cloudflare D1 `.prepare(...).run()` calls (never multi-statement `db.exec()`).
 * Throws the real underlying D1 error on failure instead of swallowing it.
 */
export async function ensureCartEventsTable(db: any): Promise<true> {
  if (!db || typeof db.prepare !== 'function') {
    throw new Error('Cloudflare D1 binding env.DB is missing or invalid');
  }
  if (readyDbInstances.has(db)) {
    return true;
  }

  try {
    await db.prepare(CREATE_CART_EVENTS_TABLE_SQL).run();
  } catch (err) {
    throw new Error(`create cart_events table failed: ${formatD1Error(err)}`);
  }

  // Safe additive column migration for tables created under Migration 0012
  let existingCols = new Set<string>();
  try {
    const info = await db.prepare('PRAGMA table_info(cart_events)').all();
    if (Array.isArray(info?.results)) {
      for (const row of info.results) {
        if (row && typeof row.name === 'string') {
          existingCols.add(row.name.toLowerCase());
        }
      }
    }
  } catch (err) {
    throw new Error(`PRAGMA table_info(cart_events) failed: ${formatD1Error(err)}`);
  }

  for (const [colName, colDef] of ADDITIVE_CART_EVENTS_COLUMNS) {
    if (existingCols.size > 0 && !existingCols.has(colName)) {
      try {
        await db.prepare(`ALTER TABLE cart_events ADD COLUMN ${colName} ${colDef}`).run();
        existingCols.add(colName);
      } catch (err) {
        const msg = formatD1Error(err);
        if (!/duplicate column name/i.test(msg)) {
          throw new Error(`alter cart_events add column ${colName} failed: ${msg}`);
        }
        existingCols.add(colName);
      }
    }
  }

  // Run each index statement as its own separate prepare().run() call
  for (const idx of CART_EVENTS_INDEX_SQLS) {
    try {
      await db.prepare(idx.sql).run();
    } catch (err) {
      throw new Error(`create index ${idx.name} failed: ${formatD1Error(err)}`);
    }
  }

  readyDbInstances.add(db);
  return true;
}

export function extractCookieValue(request: Request, cookieName: string): string {
  const cookieHeader = request.headers.get('Cookie') || '';
  if (!cookieHeader) return '';
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === cookieName) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return '';
      }
    }
  }
  return '';
}

export function detectRequestGeoAndDevice(request: Request): {
  country: string;
  city: string | null;
  device: CartDeviceType;
} {
  const cf = (request as any)?.cf;
  const rawCountry = String(
    request.headers.get('CF-IPCountry') ||
      request.headers.get('cf-ipcountry') ||
      cf?.country ||
      ''
  )
    .trim()
    .toUpperCase();

  const country =
    /^[A-Z]{2}$/.test(rawCountry) && rawCountry !== 'XX' && rawCountry !== 'T1'
      ? rawCountry
      : 'Unknown';

  const rawCity = String(
    cf?.city || request.headers.get('CF-IPCity') || request.headers.get('cf-ipcity') || ''
  ).trim();
  const city = rawCity ? rawCity.slice(0, 100) : null;

  const ua = String(request.headers.get('User-Agent') || request.headers.get('user-agent') || '');
  const isMobile = /android|webos|iphone|ipad|ipod|blackberry|iemobile|opera mini|mobile|tablet/i.test(ua);
  const device: CartDeviceType = isMobile ? 'mobile' : 'desktop';

  return { country, city, device };
}

export function sanitizeOptionalEmail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned || cleaned.length > 254) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleaned)) return null;
  return cleaned;
}

export function sanitizeCartImageUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let url = raw.trim();
  if (!url) return null;
  const lower = url.toLowerCase();
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('data:')
  ) {
    return null;
  }
  // Keep image URLs relative to /uploads/... so preview origins never leak into D1
  url = url.replace(/^https?:\/\/ais-(?:dev|pre)-[^/]+(\/uploads\/)/i, '$1');
  if (url.startsWith('/') || url.startsWith('https://') || url.startsWith('http://')) {
    return url.slice(0, 500);
  }
  return null;
}

export function sanitizeAnonId(raw: unknown): string {
  const cleaned = String(raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleaned) return '';
  return cleaned.slice(0, 128);
}

export function normalizeCartActivityRange(raw: unknown): CartActivityRange {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'today' || val === '1d') return 'today';
  if (val === '7d' || val === 'last7d') return '7d';
  if (val === '30d' || val === 'last30d') return '30d';
  return 'all';
}

export function normalizeCartActivityFilter(raw: unknown): CartActivityFilter {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'google' || val === 'google_users') return 'google';
  if (val === 'guest' || val === 'guests') return 'guest';
  if (val === 'removed' || val === 'removed_later') return 'removed';
  return 'all';
}

/**
 * Computes UTC ISO bounds aligned to Asia/Tbilisi (UTC+4) calendar days.
 */
export function resolveCartRangeBounds(range: CartActivityRange): {
  startIso: string | null;
  endIso: string | null;
} {
  if (range === 'all') {
    return { startIso: null, endIso: null };
  }
  const nowLocal = new Date(Date.now() + TBILISI_OFFSET_MS);
  const startOfTodayMs =
    Date.UTC(
      nowLocal.getUTCFullYear(),
      nowLocal.getUTCMonth(),
      nowLocal.getUTCDate(),
      0,
      0,
      0,
      0
    ) - TBILISI_OFFSET_MS;

  const endMs = startOfTodayMs + DAY_MS;
  let startMs = startOfTodayMs;
  if (range === '7d') {
    startMs = startOfTodayMs - 6 * DAY_MS;
  } else if (range === '30d') {
    startMs = startOfTodayMs - 29 * DAY_MS;
  }
  return {
    startIso: new Date(startMs).toISOString(),
    endIso: new Date(endMs).toISOString(),
  };
}

export async function resolveCartSessionActor(
  request: Request,
  db: any
): Promise<{
  actorType: CartActorType;
  userId: string | null;
  userEmail: string | null;
  isAdmin: boolean;
}> {
  const authHeader = request.headers.get('Authorization') || '';
  const headerToken = authHeader.replace(/^Bearer\s+/i, '').trim();
  const cookieToken = extractSessionTokenCookie(request);
  const candidateTokens = Array.from(new Set([headerToken, cookieToken].filter(Boolean)));

  if (!db || typeof db.prepare !== 'function' || candidateTokens.length === 0) {
    return { actorType: 'guest', userId: null, userEmail: null, isAdmin: false };
  }

  for (const token of candidateTokens) {
    try {
      const sessionRow: any = await db
        .prepare(
          `SELECT s.user_id AS session_user_id, s.email AS session_email,
                  u.id AS user_id, u.email AS user_email, u.role AS user_role, u.google_id AS google_id
           FROM user_sessions s
           LEFT JOIN users u ON u.id = s.user_id OR lower(u.email) = lower(s.email)
           WHERE s.session_token = ?
             AND (s.expires_at IS NULL OR datetime(s.expires_at) > datetime('now'))
           LIMIT 1`
        )
        .bind(token)
        .first()
        .catch(() => null);

      const resolvedEmail = String(
        sessionRow?.user_email || sessionRow?.session_email || ''
      )
        .trim()
        .toLowerCase();
      if (sessionRow && resolvedEmail) {
        const resolvedId = String(
          sessionRow.user_id ||
            sessionRow.session_user_id ||
            sessionRow.google_id ||
            `usr_${resolvedEmail.replace(/[^a-z0-9]/gi, '_')}`
        ).trim();
        return {
          actorType: 'google',
          userId: resolvedId,
          userEmail: resolvedEmail,
          isAdmin: String(sessionRow.user_role || '').toLowerCase() === 'admin' || isAdminEmail(resolvedEmail, {}),
        };
      }

      const directUser: any = await db
        .prepare('SELECT id, email, role, google_id FROM users WHERE session_token = ? LIMIT 1')
        .bind(token)
        .first()
        .catch(() => null);
      if (directUser?.email) {
        const email = String(directUser.email).trim().toLowerCase();
        return {
          actorType: 'google',
          userId: String(directUser.id || directUser.google_id || `usr_${email.replace(/[^a-z0-9]/gi, '_')}`),
          userEmail: email,
          isAdmin: String(directUser.role || '').toLowerCase() === 'admin' || isAdminEmail(email, {}),
        };
      }

      const kvUsersRow: any = await db
        .prepare("SELECT value FROM store_kv WHERE key = 'registered_users'")
        .first()
        .catch(() => null);
      if (kvUsersRow?.value) {
        try {
          const parsedUsers = JSON.parse(kvUsersRow.value);
          if (parsedUsers && typeof parsedUsers === 'object') {
            for (const u of Object.values(parsedUsers) as any[]) {
              if (u && u.sessionToken && String(u.sessionToken) === token && u.email) {
                const email = String(u.email).trim().toLowerCase();
                return {
                  actorType: 'google',
                  userId: String(u.id || u.userId || u.googleId || `usr_${email.replace(/[^a-z0-9]/gi, '_')}`),
                  userEmail: email,
                  isAdmin: String(u.role || '').toLowerCase() === 'admin' || isAdminEmail(email, {}),
                };
              }
            }
          }
        } catch {}
      }
    } catch {
      // Fall through to next token or guest
    }
  }

  return { actorType: 'guest', userId: null, userEmail: null, isAdmin: false };
}

export async function countCartAddEventsInWindow(
  db: any,
  startIso: string | null,
  endIso: string | null
): Promise<{ exists: boolean; count: number }> {
  if (!db || typeof db.prepare !== 'function') {
    return { exists: false, count: 0 };
  }
  try {
    const ready = await ensureCartEventsTable(db);
    if (!ready) return { exists: false, count: 0 };

    if (startIso && endIso) {
      const row: any = await db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM cart_events
           WHERE event_type = 'add_to_cart'
             AND created_at >= ?
             AND created_at < ?`
        )
        .bind(startIso, endIso)
        .first();
      return { exists: true, count: Number(row?.cnt) || 0 };
    }

    const row: any = await db
      .prepare(`SELECT COUNT(*) AS cnt FROM cart_events WHERE event_type = 'add_to_cart'`)
      .first();
    return { exists: true, count: Number(row?.cnt) || 0 };
  } catch {
    return { exists: false, count: 0 };
  }
}

export async function queryCartActivityFromD1(
  db: any,
  range: CartActivityRange,
  filter: CartActivityFilter,
  limit = 250
): Promise<{ summary: CartActivitySummary; events: CartEventRow[] }> {
  if (!db || typeof db.prepare !== 'function') {
    throw new Error('Cloudflare D1 binding env.DB is missing or invalid');
  }

  await ensureCartEventsTable(db);
  const { startIso, endIso } = resolveCartRangeBounds(range);
  const safeLimit = Math.max(1, Math.min(500, Math.round(Number(limit) || 250)));

  const rangeClauses: string[] = [];
  const rangeBinds: string[] = [];
  if (startIso && endIso) {
    rangeClauses.push('created_at >= ?', 'created_at < ?');
    rangeBinds.push(startIso, endIso);
  }
  const rangeWhere = rangeClauses.length > 0 ? `WHERE ${rangeClauses.join(' AND ')}` : '';

  const summaryStmt = db.prepare(
    `SELECT
       COUNT(CASE WHEN event_type = 'add_to_cart' THEN 1 END) AS total_add_events,
       COUNT(DISTINCT COALESCE(NULLIF(TRIM(user_id), ''), NULLIF(TRIM(user_email), ''), anon_id)) AS unique_people_count,
       COUNT(DISTINCT CASE WHEN actor_type = 'google' THEN COALESCE(NULLIF(TRIM(user_id), ''), NULLIF(TRIM(user_email), '')) END) AS google_users_count,
       COUNT(DISTINCT CASE WHEN actor_type = 'guest' THEN anon_id END) AS guest_users_count,
       COUNT(CASE WHEN event_type = 'remove_from_cart' THEN 1 END) AS removed_count
     FROM cart_events
     ${rangeWhere}`
  );
  let summaryRow: any = null;
  try {
    summaryRow = rangeBinds.length > 0 ? await summaryStmt.bind(...rangeBinds).first() : await summaryStmt.first();
  } catch (err) {
    throw new Error(`cart_events summary query failed: ${formatD1Error(err)}`);
  }

  let totalAddEvents = Number(summaryRow?.total_add_events) || 0;
  let removedCount = Number(summaryRow?.removed_count) || 0;

  // Prefer precomputed daily summary totals when available for `all` range so KPIs remain accurate and fast
  if (range === 'all') {
    try {
      const preRow: any = await db
        .prepare('SELECT COALESCE(SUM(cart_adds), 0) AS adds, COALESCE(SUM(cart_removes), 0) AS removes FROM analytics_daily_summary')
        .first();
      if (preRow && (Number(preRow.adds) > 0 || Number(preRow.removes) > 0)) {
        totalAddEvents = Math.max(totalAddEvents, Number(preRow.adds) || 0);
        removedCount = Math.max(removedCount, Number(preRow.removes) || 0);
      }
    } catch {}
  }

  const summary: CartActivitySummary = {
    totalAddEvents,
    uniquePeopleCount: Number(summaryRow?.unique_people_count) || 0,
    googleUsersCount: Number(summaryRow?.google_users_count) || 0,
    guestUsersCount: Number(summaryRow?.guest_users_count) || 0,
    removedCount,
  };

  const eventClauses = [...rangeClauses];
  const eventBinds: (string | number)[] = [...rangeBinds];
  if (filter === 'google') {
    eventClauses.push("actor_type = 'google'");
  } else if (filter === 'guest') {
    eventClauses.push("actor_type = 'guest'");
  } else if (filter === 'removed') {
    eventClauses.push("event_type = 'remove_from_cart'");
  }
  const eventWhere = eventClauses.length > 0 ? `WHERE ${eventClauses.join(' AND ')}` : '';

  let listRes: any;
  try {
    listRes = await db
      .prepare(
        `SELECT id, event_type, actor_type, user_id, user_email, anon_id,
                country, city, device,
                product_id, product_title, product_image, quantity, price_usd, created_at
         FROM cart_events
         ${eventWhere}
         ORDER BY created_at DESC
         LIMIT ?`
      )
      .bind(...eventBinds, safeLimit)
      .all();
  } catch (err) {
    throw new Error(`cart_events list query failed: ${formatD1Error(err)}`);
  }

  const rawRows: CartEventRow[] = Array.isArray(listRes?.results)
    ? listRes.results.map((r: any) => ({
        id: String(r.id || ''),
        event_type: r.event_type === 'remove_from_cart' ? 'remove_from_cart' : 'add_to_cart',
        actor_type: r.actor_type === 'google' ? 'google' : 'guest',
        user_id: r.user_id ? String(r.user_id) : null,
        user_email: r.user_email ? String(r.user_email) : null,
        anon_id: String(r.anon_id || ''),
        country: r.country && String(r.country).trim() ? String(r.country).trim().toUpperCase() : 'Unknown',
        city: r.city && String(r.city).trim() ? String(r.city).trim() : null,
        device: r.device === 'mobile' ? 'mobile' : 'desktop',
        product_id: String(r.product_id || ''),
        product_title: String(r.product_title || 'Product'),
        product_image: sanitizeCartImageUrl(r.product_image),
        quantity: Math.max(1, Number(r.quantity) || 1),
        price_usd: Math.max(0, Number(r.price_usd) || 0),
        created_at: String(r.created_at || ''),
      }))
    : [];

  // Annotate add_to_cart rows if the same person later removed the same product
  const latestRemovalByKey = new Map<string, string>();
  for (const row of rawRows) {
    if (row.event_type === 'remove_from_cart') {
      const key = `${row.user_id || row.user_email || row.anon_id}::${row.product_id}`;
      const existing = latestRemovalByKey.get(key);
      if (!existing || row.created_at > existing) {
        latestRemovalByKey.set(key, row.created_at);
      }
    }
  }

  const events = rawRows.map((row) => {
    if (row.event_type === 'add_to_cart') {
      const key = `${row.user_id || row.user_email || row.anon_id}::${row.product_id}`;
      const removedAt = latestRemovalByKey.get(key);
      if (removedAt && removedAt >= row.created_at) {
        return { ...row, removed_later: true };
      }
    }
    return row;
  });

  return { summary, events };
}
