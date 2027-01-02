// Shared Event-Driven Analytics Aggregator for Cloudflare D1.
// STRICT SAFETY:
//   - Only writes to additive Migration 0014 summary/session tables, plus atomic
//     `products.views` increment on product views.
//   - Uses single `db.batch()` atomic operations with `analytics_event_dedup` idempotency keys
//     so network retries, double-clicks, and webhook replays never double-count.
//   - Never runs full-table scans on `store_events`, `analytics_visits`, or `product_reviews`.
//   - Canonical day/hour bucketing uses Asia/Tbilisi (+04:00) matching the admin dashboard.

export const TBILISI_TZ_OFFSET_MINUTES = 240;
export const TBILISI_OFFSET_MS = TBILISI_TZ_OFFSET_MINUTES * 60_000;
export const ACTIVE_WINDOW_MS = 5 * 60_000;
export const HEARTBEAT_DEBOUNCE_SECONDS = 60;

export function normalizeIsoUtc(input?: string | number | Date | null): string {
  if (input instanceof Date && Number.isFinite(input.getTime())) {
    return input.toISOString();
  }
  if (typeof input === 'number' && Number.isFinite(input)) {
    return new Date(input > 1e12 ? input : input * 1000).toISOString();
  }
  if (typeof input === 'string' && input.trim()) {
    const trimmed = input.trim();
    const sqlNormalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(trimmed)
      ? `${trimmed.replace(' ', 'T')}Z`
      : trimmed;
    const ms = Date.parse(sqlNormalized);
    if (Number.isFinite(ms)) {
      return new Date(ms).toISOString();
    }
  }
  return new Date().toISOString();
}

export function getTbilisiDayAndHour(isoUtc: string, tzOffsetMinutes = TBILISI_TZ_OFFSET_MINUTES): {
  day: string;
  hourKey: string;
  hourLabel: string;
} {
  const ms = Date.parse(normalizeIsoUtc(isoUtc));
  const shifted = new Date((Number.isFinite(ms) ? ms : Date.now()) + tzOffsetMinutes * 60_000);
  const iso = shifted.toISOString();
  const day = iso.slice(0, 10);
  const hh = iso.slice(11, 13);
  return {
    day,
    hourKey: `${day}T${hh}`,
    hourLabel: `${hh}:00`,
  };
}

export function sanitizeEventId(raw: unknown, prefix = 'ev'): string {
  if (typeof raw === 'string') {
    const cleaned = raw.trim().replace(/[^a-zA-Z0-9_:.-]/g, '').slice(0, 128);
    if (cleaned.length >= 4) return cleaned;
  }
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}_${crypto.randomUUID()}`;
    }
  } catch {}
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function normalizeCountryCode(raw?: string | null): string {
  const upper = String(raw || '').trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(upper) && upper !== 'XX' && upper !== 'T1') {
    return upper;
  }
  return 'Unknown';
}

export function normalizeTrafficSource(raw?: string | null): string {
  const lower = String(raw || '').trim().toLowerCase();
  if (lower.includes('tiktok') || lower.includes('vm.tiktok.com') || lower.includes('ttclid')) return 'TikTok';
  if (lower.includes('youtube') || lower.includes('youtu.be')) return 'YouTube';
  if (lower.includes('google') || lower.includes('gclid')) return 'Google';
  if (
    lower.includes('facebook') ||
    lower.includes('fbclid') ||
    lower === 'fb' ||
    lower.includes('fb.com') ||
    lower.includes('l.facebook.com') ||
    lower.includes('m.facebook.com')
  ) {
    return 'Facebook';
  }
  if (lower.includes('instagram') || lower === 'ig' || lower.includes('l.instagram.com')) return 'Instagram';
  return 'Direct';
}

export function extractProductKeyFromPath(pagePath?: string | null): string {
  const p = String(pagePath || '').trim();
  if (!p.toLowerCase().startsWith('/product/')) return '';
  const tail = p.slice(9).split('?')[0].split('#')[0].replace(/\/+$/, '').trim();
  if (!tail) return '';
  try {
    return decodeURIComponent(tail);
  } catch {
    return tail;
  }
}

export function sanitizeSessionId(raw: unknown, fallbackAnonId?: unknown): string {
  const candidate = String(raw || fallbackAnonId || '').trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  if (candidate && candidate.toLowerCase() !== 'anonymous') return candidate;
  return 'anonymous';
}

/**
 * Checks whether an `event_id` has already been processed using a single PK insert.
 * Returns `true` if this is a NEW event (safe to process), `false` if it is a duplicate.
 */
export async function claimEventId(db: any, eventId: string, createdAtIso: string): Promise<boolean> {
  if (!db || typeof db.prepare !== 'function') return true;
  try {
    const res = await db
      .prepare('INSERT OR IGNORE INTO analytics_event_dedup (event_id, created_at) VALUES (?, ?)')
      .bind(eventId, createdAtIso)
      .run();
    return Number(res?.meta?.changes ?? 1) > 0;
  } catch {
    // If Migration 0014 has not been applied yet, fail open so raw event ingestion still works.
    return true;
  }
}

/**
 * Updates `analytics_sessions.last_seen_at` for heartbeats ONLY when older than 60s
 * to prevent needless D1 writes from idle tabs while keeping active visitor counts accurate.
 */
export async function upsertHeartbeatSession(
  db: any,
  input: {
    sessionId: string;
    anonId?: string | null;
    country?: string | null;
    source?: string | null;
    deviceType?: string | null;
    pagePath?: string | null;
    nowIso?: string;
  }
): Promise<{ updated: boolean }> {
  if (!db || typeof db.prepare !== 'function') return { updated: false };
  const sid = sanitizeSessionId(input.sessionId, input.anonId);
  if (sid === 'anonymous') return { updated: false };

  const nowIso = normalizeIsoUtc(input.nowIso);
  const cutoffIso = new Date(Date.parse(nowIso) - HEARTBEAT_DEBOUNCE_SECONDS * 1000).toISOString();
  const country = normalizeCountryCode(input.country);
  const source = normalizeTrafficSource(input.source);
  const deviceType = input.deviceType === 'mobile' ? 'mobile' : 'desktop';
  const pagePath = String(input.pagePath || '/').slice(0, 300);
  const anonId = input.anonId ? String(input.anonId).trim().slice(0, 128) : null;

  try {
    const res = await db
      .prepare(
        `INSERT INTO analytics_sessions (
           session_id, anon_id, first_seen_at, last_seen_at, country, source, device_type, last_page_path
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(session_id) DO UPDATE SET
           last_seen_at = excluded.last_seen_at,
           last_page_path = excluded.last_page_path,
           anon_id = COALESCE(analytics_sessions.anon_id, excluded.anon_id)
         WHERE analytics_sessions.last_seen_at < ?`
      )
      .bind(sid, anonId, nowIso, nowIso, country, source, deviceType, pagePath, cutoffIso)
      .run();
    return { updated: Number(res?.meta?.changes ?? 0) > 0 };
  } catch {
    return { updated: false };
  }
}

export interface IngestStoreEventInput {
  eventId?: string | null;
  eventType: string;
  sessionId?: string | null;
  anonId?: string | null;
  pagePath?: string | null;
  itemId?: string | null;
  referrer?: string | null;
  country?: string | null;
  deviceType?: string | null;
  createdAtIso?: string;
}

/**
 * Records a single storefront event (`page_view`, `product_view`, `begin_checkout`, `add_to_cart`)
 * with idempotency, raw `store_events` append, and atomic summary/session counter upserts.
 */
export async function recordStoreEventDriven(
  db: any,
  input: IngestStoreEventInput
): Promise<{ success: boolean; deduplicated: boolean; eventId: string }> {
  const nowIso = normalizeIsoUtc(input.createdAtIso);
  const eventId = sanitizeEventId(input.eventId, 'ev');
  const eventType = String(input.eventType || 'page_view').trim().toLowerCase();
  const sid = sanitizeSessionId(input.sessionId, input.anonId);
  const anonId = input.anonId ? String(input.anonId).trim().slice(0, 128) : null;
  const pagePath = String(input.pagePath || '/').slice(0, 500);
  const explicitItemId = input.itemId ? String(input.itemId).trim().slice(0, 160) : '';
  const productId = explicitItemId || extractProductKeyFromPath(pagePath);
  const country = normalizeCountryCode(input.country);
  const source = normalizeTrafficSource(input.referrer);
  const deviceType = input.deviceType === 'mobile' ? 'mobile' : 'desktop';
  const { day, hourKey } = getTbilisiDayAndHour(nowIso);

  const isPageView = eventType === 'page_view' || eventType === '$pageview';
  const isProductView = eventType === 'product_view' || (isPageView && Boolean(productId));
  const isCheckout = eventType === 'begin_checkout';
  const isAddToCart = eventType === 'add_to_cart';

  // 1. Atomic idempotency claim (prevents duplicate counters on retries / double-fires)
  const claimed = await claimEventId(db, eventId, nowIso);
  if (!claimed) {
    return { success: true, deduplicated: true, eventId };
  }

  // 2. Append raw event row to `store_events` (preserving full historical audit log)
  await db
    .prepare(
      `INSERT INTO store_events (event_type, session_id, page_path, item_id, referrer, country, device_type, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(eventType, sid, pagePath, productId || null, source, country, deviceType, nowIso)
    .run();

  // 3. Check if this session is visiting for the first time today (for exact unique_visitors counters)
  let isNewSessionToday = false;
  if (sid !== 'anonymous') {
    try {
      const sdRes = await db
        .prepare(
          `INSERT OR IGNORE INTO analytics_session_days (day, session_id, country, source, first_event_at)
           VALUES (?, ?, ?, ?, ?)`
        )
        .bind(day, sid, country, source, nowIso)
        .run();
      isNewSessionToday = Number(sdRes?.meta?.changes ?? 0) > 0;
    } catch {
      // Migration 0014 not yet applied; raw insert already succeeded.
      return { success: true, deduplicated: false, eventId };
    }
  }

  // 4. Atomic O(1) counter/session batch (no table scans)
  const batchStatements: any[] = [];
  const pvInc = isPageView ? 1 : 0;
  const prodViewInc = isProductView ? 1 : 0;
  const checkoutInc = isCheckout ? 1 : 0;
  const cartAddInc = isAddToCart ? 1 : 0;
  const uniqInc = isNewSessionToday ? 1 : 0;

  if (sid !== 'anonymous') {
    batchStatements.push(
      db
        .prepare(
          `INSERT INTO analytics_sessions (
             session_id, anon_id, first_seen_at, last_seen_at, country, source, device_type, last_page_path
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(session_id) DO UPDATE SET
             last_seen_at = excluded.last_seen_at,
             last_page_path = excluded.last_page_path,
             anon_id = COALESCE(analytics_sessions.anon_id, excluded.anon_id)`
        )
        .bind(sid, anonId, nowIso, nowIso, country, source, deviceType, pagePath.slice(0, 300))
    );
  }

  batchStatements.push(
    db
      .prepare(
        `INSERT INTO analytics_daily_summary (
           day, page_views, product_views, cart_adds, checkouts_initiated, unique_visitors, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(day) DO UPDATE SET
           page_views = analytics_daily_summary.page_views + excluded.page_views,
           product_views = analytics_daily_summary.product_views + excluded.product_views,
           cart_adds = analytics_daily_summary.cart_adds + excluded.cart_adds,
           checkouts_initiated = analytics_daily_summary.checkouts_initiated + excluded.checkouts_initiated,
           unique_visitors = analytics_daily_summary.unique_visitors + excluded.unique_visitors,
           updated_at = excluded.updated_at`
      )
      .bind(day, pvInc, prodViewInc, cartAddInc, checkoutInc, uniqInc, nowIso)
  );

  if (pvInc > 0 || prodViewInc > 0 || cartAddInc > 0) {
    batchStatements.push(
      db
        .prepare(
          `INSERT INTO analytics_hourly_summary (
             hour_key, day, page_views, product_views, cart_adds, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(hour_key) DO UPDATE SET
             page_views = analytics_hourly_summary.page_views + excluded.page_views,
             product_views = analytics_hourly_summary.product_views + excluded.product_views,
             cart_adds = analytics_hourly_summary.cart_adds + excluded.cart_adds,
             updated_at = excluded.updated_at`
        )
        .bind(hourKey, day, pvInc, prodViewInc, cartAddInc, nowIso)
    );
  }

  if (pvInc > 0 || uniqInc > 0) {
    batchStatements.push(
      db
        .prepare(
          `INSERT INTO analytics_daily_breakdowns (day, dimension, key, unique_visitors, page_views, updated_at)
           VALUES (?, 'country', ?, ?, ?, ?)
           ON CONFLICT(day, dimension, key) DO UPDATE SET
             unique_visitors = analytics_daily_breakdowns.unique_visitors + excluded.unique_visitors,
             page_views = analytics_daily_breakdowns.page_views + excluded.page_views,
             updated_at = excluded.updated_at`
        )
        .bind(day, country, uniqInc, pvInc, nowIso)
    );
    batchStatements.push(
      db
        .prepare(
          `INSERT INTO analytics_daily_breakdowns (day, dimension, key, unique_visitors, page_views, updated_at)
           VALUES (?, 'source', ?, ?, ?, ?)
           ON CONFLICT(day, dimension, key) DO UPDATE SET
             unique_visitors = analytics_daily_breakdowns.unique_visitors + excluded.unique_visitors,
             page_views = analytics_daily_breakdowns.page_views + excluded.page_views,
             updated_at = excluded.updated_at`
        )
        .bind(day, source, uniqInc, pvInc, nowIso)
    );
  }

  if (productId && (prodViewInc > 0 || cartAddInc > 0)) {
    batchStatements.push(
      db
        .prepare(
          `INSERT INTO analytics_product_daily (day, product_id, views, cart_adds, updated_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(day, product_id) DO UPDATE SET
             views = analytics_product_daily.views + excluded.views,
             cart_adds = analytics_product_daily.cart_adds + excluded.cart_adds,
             updated_at = excluded.updated_at`
        )
        .bind(day, productId, prodViewInc, cartAddInc, nowIso)
    );
  }

  if (productId && prodViewInc > 0) {
    batchStatements.push(
      db
        .prepare('UPDATE products SET views = COALESCE(views, 0) + 1 WHERE id = ? OR slug = ?')
        .bind(productId, productId)
    );
  }

  try {
    if (typeof db.batch === 'function' && batchStatements.length > 0) {
      await db.batch(batchStatements);
    } else {
      for (const stmt of batchStatements) {
        await stmt.run().catch(() => {});
      }
    }
  } catch {
    // Non-fatal if summary tables are not migrated yet; raw store_events row is preserved.
  }

  return { success: true, deduplicated: false, eventId };
}

/**
 * Returns prepared D1 statements to atomically update summary tables for a cart event
 * inside the caller's single `db.batch()`.
 */
export function buildCartSummaryStatements(
  db: any,
  input: {
    eventType: 'add_to_cart' | 'remove_from_cart';
    productId: string;
    quantity: number;
    createdAtIso: string;
  }
): any[] {
  const { day, hourKey } = getTbilisiDayAndHour(input.createdAtIso);
  const qty = Math.max(1, Math.min(999, Math.round(Number(input.quantity) || 1)));
  const isAdd = input.eventType === 'add_to_cart';
  const addCountInc = isAdd ? 1 : 0;
  const remCountInc = isAdd ? 0 : 1;
  const addQtyInc = isAdd ? qty : 0;
  const remQtyInc = isAdd ? 0 : qty;

  return [
    db
      .prepare(
        `INSERT INTO analytics_daily_summary (day, cart_adds, cart_removes, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(day) DO UPDATE SET
           cart_adds = analytics_daily_summary.cart_adds + excluded.cart_adds,
           cart_removes = analytics_daily_summary.cart_removes + excluded.cart_removes,
           updated_at = excluded.updated_at`
      )
      .bind(day, addCountInc, remCountInc, input.createdAtIso),
    db
      .prepare(
        `INSERT INTO analytics_hourly_summary (hour_key, day, cart_adds, cart_removes, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(hour_key) DO UPDATE SET
           cart_adds = analytics_hourly_summary.cart_adds + excluded.cart_adds,
           cart_removes = analytics_hourly_summary.cart_removes + excluded.cart_removes,
           updated_at = excluded.updated_at`
      )
      .bind(hourKey, day, addCountInc, remCountInc, input.createdAtIso),
    db
      .prepare(
        `INSERT INTO analytics_product_daily (day, product_id, cart_adds, cart_removes, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(day, product_id) DO UPDATE SET
           cart_adds = analytics_product_daily.cart_adds + excluded.cart_adds,
           cart_removes = analytics_product_daily.cart_removes + excluded.cart_removes,
           updated_at = excluded.updated_at`
      )
      .bind(day, input.productId, addQtyInc, remQtyInc, input.createdAtIso),
  ];
}

/**
 * Records a verified paid order EXACTLY ONCE (idempotency key = `purchase:<orderId>`).
 * Safe against webhook retries and duplicate payment captures.
 */
export async function recordPaidOrderEventDriven(
  db: any,
  order: {
    id: string;
    total?: number;
    total_amount?: number;
    paidAt?: string;
    items?: Array<{ productId?: string; product_id?: string; id?: string; quantity?: number; price?: number }>;
  }
): Promise<{ recorded: boolean }> {
  const orderId = String(order?.id || '').trim();
  if (!db || !orderId) return { recorded: false };
  if (/^TEST[-_]/i.test(orderId)) return { recorded: false };

  const amount = Number(order.total ?? order.total_amount ?? 0);
  if (!Number.isFinite(amount) || amount <= 0) return { recorded: false };

  const paidAtIso = normalizeIsoUtc(order.paidAt);
  const claimed = await claimEventId(db, `purchase:${orderId}`, paidAtIso);
  if (!claimed) return { recorded: false };

  const { day, hourKey } = getTbilisiDayAndHour(paidAtIso);
  const stmts: any[] = [
    db
      .prepare(
        `INSERT INTO analytics_daily_summary (day, orders_paid, revenue_usd, updated_at)
         VALUES (?, 1, ?, ?)
         ON CONFLICT(day) DO UPDATE SET
           orders_paid = analytics_daily_summary.orders_paid + 1,
           revenue_usd = ROUND(analytics_daily_summary.revenue_usd + excluded.revenue_usd, 2),
           updated_at = excluded.updated_at`
      )
      .bind(day, Number(amount.toFixed(2)), paidAtIso),
    db
      .prepare(
        `INSERT INTO analytics_hourly_summary (hour_key, day, orders_paid, revenue_usd, updated_at)
         VALUES (?, ?, 1, ?, ?)
         ON CONFLICT(hour_key) DO UPDATE SET
           orders_paid = analytics_hourly_summary.orders_paid + 1,
           revenue_usd = ROUND(analytics_hourly_summary.revenue_usd + excluded.revenue_usd, 2),
           updated_at = excluded.updated_at`
      )
      .bind(hourKey, day, Number(amount.toFixed(2)), paidAtIso),
  ];

  const items = Array.isArray(order.items) ? order.items : [];
  for (const item of items) {
    const pid = String(item?.productId || item?.product_id || item?.id || '').trim();
    if (!pid) continue;
    const qty = Math.max(1, Math.round(Number(item?.quantity) || 1));
    const lineRevenue = Number((Math.max(0, Number(item?.price) || 0) * qty).toFixed(2));
    stmts.push(
      db
        .prepare(
          `INSERT INTO analytics_product_daily (day, product_id, purchases, revenue_usd, updated_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(day, product_id) DO UPDATE SET
             purchases = analytics_product_daily.purchases + excluded.purchases,
             revenue_usd = ROUND(analytics_product_daily.revenue_usd + excluded.revenue_usd, 2),
             updated_at = excluded.updated_at`
        )
        .bind(day, pid, qty, lineRevenue, paidAtIso)
    );
  }

  try {
    if (typeof db.batch === 'function') {
      await db.batch(stmts);
    } else {
      for (const s of stmts) await s.run().catch(() => {});
    }
    return { recorded: true };
  } catch {
    return { recorded: false };
  }
}

/**
 * Recomputes the summary row ONLY for the single affected `product_id` (indexed lookup on `product_reviews.product_id`).
 */
export async function syncSingleProductReviewSummary(db: any, productId: string): Promise<void> {
  const pid = String(productId || '').trim();
  if (!db || !pid) return;
  try {
    const row: any = await db
      .prepare(
        `SELECT COUNT(*) AS cnt, COALESCE(SUM(MIN(5, MAX(1, CAST(rating AS INTEGER)))), 0) AS rsum
         FROM product_reviews
         WHERE product_id = ?`
      )
      .bind(pid)
      .first();
    const count = Number(row?.cnt) || 0;
    const ratingSum = Number(row?.rsum) || 0;
    const avgRating = count > 0 ? Math.round((ratingSum / count) * 10) / 10 : 0;
    const nowIso = new Date().toISOString();

    await db
      .prepare(
        `INSERT INTO product_review_summaries (product_id, review_count, rating_sum, avg_rating, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(product_id) DO UPDATE SET
           review_count = excluded.review_count,
           rating_sum = excluded.rating_sum,
           avg_rating = excluded.avg_rating,
           updated_at = excluded.updated_at`
      )
      .bind(pid, count, ratingSum, avgRating, nowIso)
      .run();
  } catch {
    // Non-fatal if Migration 0014 has not been applied yet.
  }
}

/**
 * Counts currently active distinct visitor sessions (last 5 minutes).
 * Uses a date-only floor to keep `idx_as_last_seen` effective across mixed
 * ISO ('T') and SQLite (' ') timestamp formats, then applies exact UTC
 * `datetime()` lower/upper bounds to prevent lexicographic mismatches.
 * Performs ZERO writes.
 */
export async function countActiveSessions(db: any): Promise<number | null> {
  if (!db || typeof db.prepare !== 'function') return null;
  const nowMs = Date.now();
  const indexFloorDay = new Date(nowMs - ACTIVE_WINDOW_MS - 86_400_000)
    .toISOString()
    .slice(0, 10);
  // Yesterday in Asia/Tbilisi covers sessions that started shortly before midnight
  // while excluding heartbeat-only bots/crawlers that never recorded a real page_view.
  const recentSessionDayFloor = new Date(nowMs + TBILISI_OFFSET_MS - 86_400_000)
    .toISOString()
    .slice(0, 10);
  const distinctVisitorExpr = `COUNT(DISTINCT CASE
    WHEN NULLIF(TRIM(COALESCE(anon_id, '')), '') IS NOT NULL
      AND LOWER(TRIM(anon_id)) NOT IN ('anonymous', 'server')
    THEN TRIM(anon_id)
    ELSE TRIM(session_id)
  END)`;
  const baseWhere = `last_seen_at >= ?
    AND datetime(last_seen_at) >= datetime('now', '-5 minutes')
    AND datetime(last_seen_at) <= datetime('now', '+1 minute')
    AND NULLIF(TRIM(COALESCE(session_id, '')), '') IS NOT NULL
    AND LOWER(TRIM(session_id)) != 'anonymous'
    AND LOWER(TRIM(session_id)) NOT LIKE 'anon_%'
    AND LOWER(COALESCE(last_page_path, '')) NOT LIKE '%/admin%'
    AND LOWER(COALESCE(last_page_path, '')) NOT LIKE '%/portal-sec%'
    AND LOWER(COALESCE(last_page_path, '')) NOT LIKE '%/lasha-admin%'`;

  try {
    const verifiedRow: any = await db
      .prepare(
        `SELECT ${distinctVisitorExpr} AS cnt
         FROM analytics_sessions
         WHERE ${baseWhere}
           AND session_id IN (
             SELECT session_id FROM analytics_session_days WHERE day >= ?
           )`
      )
      .bind(indexFloorDay, recentSessionDayFloor)
      .first();
    return Number(verifiedRow?.cnt) || 0;
  } catch {
    try {
      const row: any = await db
        .prepare(
          `SELECT ${distinctVisitorExpr} AS cnt
           FROM analytics_sessions
           WHERE ${baseWhere}`
        )
        .bind(indexFloorDay)
        .first();
      return Number(row?.cnt) || 0;
    } catch {
      return null;
    }
  }
}

/**
 * Counts distinct valid visitor sessions in `analytics_sessions` within an optional
 * UTC ISO window `[startIso, endIso)`. Uses the exact same visitor identity expression
 * and exclusions as `countActiveSessions` (Active Now) so Total Visitors is always
 * consistent with Active Now. Performs ZERO writes.
 */
export async function countUniqueSessionsInWindow(
  db: any,
  opts?: { startIso?: string | null; endIso?: string | null }
): Promise<number | null> {
  if (!db || typeof db.prepare !== 'function') return null;
  const startIso = opts?.startIso ? normalizeIsoUtc(opts.startIso) : null;
  const endIso = opts?.endIso ? normalizeIsoUtc(opts.endIso) : null;
  const hasBounds = Boolean(startIso && endIso);
  try {
    const sql = hasBounds
      ? `SELECT COUNT(DISTINCT CASE
           WHEN NULLIF(TRIM(COALESCE(anon_id, '')), '') IS NOT NULL
             AND LOWER(TRIM(anon_id)) NOT IN ('anonymous', 'server')
           THEN TRIM(anon_id)
           ELSE TRIM(session_id)
         END) AS cnt
         FROM analytics_sessions
         WHERE last_seen_at >= ?
           AND datetime(last_seen_at) >= datetime(?)
           AND datetime(last_seen_at) < datetime(?)
           AND NULLIF(TRIM(COALESCE(session_id, '')), '') IS NOT NULL
           AND LOWER(TRIM(session_id)) != 'anonymous'
           AND LOWER(TRIM(session_id)) NOT LIKE 'anon_%'
           AND LOWER(COALESCE(last_page_path, '')) NOT LIKE '%/admin%'
           AND LOWER(COALESCE(last_page_path, '')) NOT LIKE '%/portal-sec%'
           AND LOWER(COALESCE(last_page_path, '')) NOT LIKE '%/lasha-admin%'`
      : `SELECT COUNT(DISTINCT CASE
           WHEN NULLIF(TRIM(COALESCE(anon_id, '')), '') IS NOT NULL
             AND LOWER(TRIM(anon_id)) NOT IN ('anonymous', 'server')
           THEN TRIM(anon_id)
           ELSE TRIM(session_id)
         END) AS cnt
         FROM analytics_sessions
         WHERE NULLIF(TRIM(COALESCE(session_id, '')), '') IS NOT NULL
           AND LOWER(TRIM(session_id)) != 'anonymous'
           AND LOWER(TRIM(session_id)) NOT LIKE 'anon_%'
           AND LOWER(COALESCE(last_page_path, '')) NOT LIKE '%/admin%'
           AND LOWER(COALESCE(last_page_path, '')) NOT LIKE '%/portal-sec%'
           AND LOWER(COALESCE(last_page_path, '')) NOT LIKE '%/lasha-admin%'`;
    const stmt = db.prepare(sql);
    const row: any = hasBounds
      ? await stmt
          .bind(
            new Date(Date.parse(startIso!) - 86_400_000).toISOString().slice(0, 10),
            startIso,
            endIso
          )
          .first()
      : await stmt.first();
    return Number(row?.cnt) || 0;
  } catch {
    return null;
  }
}

export interface SummaryAnalyticsResult {
  total_views: number;
  total_visitors: number;
  total_add_to_cart: number;
  total_cart_removes: number;
  total_orders_paid: number;
  total_revenue: number;
  chartRows: Array<{ time: string; views: number; carts: number; purchases: number }>;
  productRows: Array<{ rawId: string; views: number; carts: number; purchases: number }>;
  countryRows: Array<{ code: string; users: number }>;
  sourceRows: Array<{ name: string; visits: number }>;
}

/**
 * Reads precomputed dashboard KPIs, charts, top products, countries, and sources
 * strictly from Migration 0014 summary tables (returns `null` if tables aren't populated/migrated yet).
 */
export async function readEventDrivenDashboardSummaries(
  db: any,
  opts: {
    startDay: string;
    endDay: string; // inclusive YYYY-MM-DD in Asia/Tbilisi
    isSingleDay: boolean;
    isAllTime: boolean;
    startIso?: string;
    endIso?: string;
    includesToday?: boolean;
  }
): Promise<SummaryAnalyticsResult | null> {
  if (!db || typeof db.prepare !== 'function') return null;
  try {
    const whereDay = opts.isAllTime ? '' : 'WHERE day >= ? AND day <= ?';
    const dayBinds = opts.isAllTime ? [] : [opts.startDay, opts.endDay];

    // Quick existence & data probe on summary table (1-row/small range index read)
    const totalsStmt = db.prepare(
      `SELECT
         COUNT(*) AS row_count,
         COALESCE(SUM(page_views), 0) AS total_views,
         COALESCE(SUM(unique_visitors), 0) AS sum_daily_visitors,
         COALESCE(SUM(cart_adds), 0) AS total_add_to_cart,
         COALESCE(SUM(cart_removes), 0) AS total_cart_removes,
         COALESCE(SUM(orders_paid), 0) AS total_orders_paid,
         COALESCE(ROUND(SUM(revenue_usd), 2), 0) AS total_revenue
       FROM analytics_daily_summary
       ${whereDay}`
    );

    const totalsRow: any = dayBinds.length
      ? await totalsStmt.bind(...dayBinds).first()
      : await totalsStmt.first();

    // If Migration 0014 exists but hasn't been backfilled yet, return null so caller can fall back safely.
    if (!totalsRow || (Number(totalsRow.row_count) === 0 && opts.isAllTime)) {
      return null;
    }

    // Exact unique visitors from `analytics_session_days` (never inflated by heartbeat-only rows)
    let totalVisitors = Number(totalsRow.sum_daily_visitors) || 0;
    let totalViews = Number(totalsRow.total_views) || 0;

    const uniqStmt = db.prepare(
      `SELECT COUNT(DISTINCT session_id) AS cnt
       FROM analytics_session_days
       ${opts.isAllTime ? "WHERE NULLIF(TRIM(COALESCE(session_id, '')), '') IS NOT NULL AND LOWER(TRIM(session_id)) != 'anonymous' AND LOWER(TRIM(session_id)) NOT LIKE 'anon_%'" : `${whereDay} AND NULLIF(TRIM(COALESCE(session_id, '')), '') IS NOT NULL AND LOWER(TRIM(session_id)) != 'anonymous' AND LOWER(TRIM(session_id)) NOT LIKE 'anon_%'`}`
    );
    const uniqRow: any = dayBinds.length
      ? await uniqStmt.bind(...dayBinds).first().catch(() => null)
      : await uniqStmt.first().catch(() => null);
    if (uniqRow && uniqRow.cnt !== undefined) {
      totalVisitors = opts.isSingleDay
        ? Math.max(totalVisitors, Number(uniqRow.cnt) || 0)
        : Number(uniqRow.cnt) || 0;
    }

    // For live single-day "Today", reconcile Unique Visitors and Page Views directly
    // against non-heartbeat `store_events` using UTC-normalized datetime() bounds so
    // stale/failed summary table updates can never pin Today at an old number.
    if (opts.isSingleDay && opts.includesToday && opts.startIso && opts.endIso) {
      const normStart = normalizeIsoUtc(opts.startIso);
      const normEnd = normalizeIsoUtc(opts.endIso);
      const floorDay = new Date(Date.parse(normStart) - 86_400_000).toISOString().slice(0, 10);
      const liveEventsRow: any = await db
        .prepare(
          `SELECT
             COUNT(CASE WHEN LOWER(TRIM(COALESCE(event_type, ''))) IN ('page_view', '$pageview') THEN 1 END) AS live_page_views,
             COUNT(DISTINCT CASE
               WHEN NULLIF(TRIM(COALESCE(session_id, '')), '') IS NOT NULL
                 AND LOWER(TRIM(session_id)) != 'anonymous'
                 AND LOWER(TRIM(session_id)) NOT LIKE 'anon_%'
               THEN TRIM(session_id)
             END) AS live_visitors
           FROM store_events
           WHERE created_at >= ?
             AND datetime(created_at) >= datetime(?)
             AND datetime(created_at) < datetime(?)
             AND LOWER(TRIM(COALESCE(event_type, ''))) != 'heartbeat'
             AND LOWER(TRIM(COALESCE(referrer, ''))) != 'test'
             AND COALESCE(LOWER(page_path), '') NOT LIKE '%/admin%'
             AND COALESCE(LOWER(page_path), '') NOT LIKE '%/portal-sec%'
             AND COALESCE(LOWER(page_path), '') NOT LIKE '%/lasha-admin%'`
        )
        .bind(floorDay, normStart, normEnd)
        .first()
        .catch(() => null);
      if (liveEventsRow) {
        totalVisitors = Math.max(totalVisitors, Number(liveEventsRow.live_visitors) || 0);
        totalViews = Math.max(totalViews, Number(liveEventsRow.live_page_views) || 0);
      }
    }

    // Chart rows
    const chartStmt = opts.isSingleDay
      ? db
          .prepare(
            `SELECT substr(hour_key, 12, 2) || ':00' AS time, page_views AS views, cart_adds AS carts, orders_paid AS purchases
             FROM analytics_hourly_summary
             WHERE day = ?
             ORDER BY hour_key ASC`
          )
          .bind(opts.startDay)
      : (() => {
          const s = db.prepare(
            `SELECT day AS time, page_views AS views, cart_adds AS carts, orders_paid AS purchases
             FROM analytics_daily_summary
             ${whereDay}
             ORDER BY day ASC`
          );
          return dayBinds.length ? s.bind(...dayBinds) : s;
        })();

    // Top products
    const prodStmt = (() => {
      const s = db.prepare(
        `SELECT
           product_id AS raw_id,
           SUM(views) AS views,
           SUM(cart_adds) AS carts,
           SUM(purchases) AS purchases
         FROM analytics_product_daily
         ${whereDay}
         GROUP BY product_id
         ORDER BY (SUM(purchases) * 5 + SUM(cart_adds) * 2 + SUM(views)) DESC
         LIMIT 25`
      );
      return dayBinds.length ? s.bind(...dayBinds) : s;
    })();

    // Exact unique visitors per country & source
    const countryStmt = opts.isSingleDay
      ? db
          .prepare(
            `SELECT key AS code, unique_visitors AS users
             FROM analytics_daily_breakdowns
             WHERE day = ? AND dimension = 'country' AND unique_visitors > 0
             ORDER BY unique_visitors DESC
             LIMIT 20`
          )
          .bind(opts.startDay)
      : (() => {
          const s = db.prepare(
            `SELECT country AS code, COUNT(DISTINCT session_id) AS users
             FROM analytics_session_days
             ${whereDay}
             GROUP BY country
             ORDER BY users DESC
             LIMIT 20`
          );
          return dayBinds.length ? s.bind(...dayBinds) : s;
        })();

    const sourceStmt = opts.isSingleDay
      ? db
          .prepare(
            `SELECT key AS name, unique_visitors AS visits
             FROM analytics_daily_breakdowns
             WHERE day = ? AND dimension = 'source' AND unique_visitors > 0
             ORDER BY unique_visitors DESC
             LIMIT 10`
          )
          .bind(opts.startDay)
      : (() => {
          const s = db.prepare(
            `SELECT source AS name, COUNT(DISTINCT session_id) AS visits
             FROM analytics_session_days
             ${whereDay}
             GROUP BY source
             ORDER BY visits DESC
             LIMIT 10`
          );
          return dayBinds.length ? s.bind(...dayBinds) : s;
        })();

    const [chartRes, prodRes, countryRes, sourceRes] = await Promise.all([
      chartStmt.all().catch(() => ({ results: [] })),
      prodStmt.all().catch(() => ({ results: [] })),
      countryStmt.all().catch(() => ({ results: [] })),
      sourceStmt.all().catch(() => ({ results: [] })),
    ]);

    return {
      total_views: totalViews,
      total_visitors: totalVisitors,
      total_add_to_cart: Number(totalsRow.total_add_to_cart) || 0,
      total_cart_removes: Number(totalsRow.total_cart_removes) || 0,
      total_orders_paid: Number(totalsRow.total_orders_paid) || 0,
      total_revenue: Number(totalsRow.total_revenue) || 0,
      chartRows: (Array.isArray(chartRes?.results) ? chartRes.results : []).map((r: any) => ({
        time: String(r.time || ''),
        views: Number(r.views) || 0,
        carts: Number(r.carts) || 0,
        purchases: Number(r.purchases) || 0,
      })),
      productRows: (Array.isArray(prodRes?.results) ? prodRes.results : [])
        .map((r: any) => ({
          rawId: String(r.raw_id || '').trim(),
          views: Number(r.views) || 0,
          carts: Number(r.carts) || 0,
          purchases: Number(r.purchases) || 0,
        }))
        .filter((r: any) => r.rawId),
      countryRows: (Array.isArray(countryRes?.results) ? countryRes.results : [])
        .map((r: any) => ({
          code: String(r.code || 'Unknown').trim() || 'Unknown',
          users: Number(r.users) || 0,
        }))
        .filter((r: any) => r.users > 0),
      sourceRows: (Array.isArray(sourceRes?.results) ? sourceRes.results : [])
        .map((r: any) => ({
          name: String(r.name || 'Direct').trim() || 'Direct',
          visits: Number(r.visits) || 0,
        }))
        .filter((r: any) => r.visits > 0),
    };
  } catch {
    return null;
  }
}
