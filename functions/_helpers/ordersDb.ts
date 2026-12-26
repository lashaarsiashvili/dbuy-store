// Safe D1 Orders Helper & Admin Auth for Cloudflare Pages Functions
// STRICT SAFETY: Only inspects/updates the `orders` table and `store_kv` orders fallback.
// Never touches `products`, `product_reviews`, `billboards`, `analytics_visits`, `store_events`, or R2.

export function getOrderCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get('Origin') || '';
  const isAllowed =
    origin &&
    (origin.startsWith('https://dbuystore.com') ||
      origin.startsWith('https://www.dbuystore.com') ||
      origin.endsWith('.pages.dev') ||
      origin.endsWith('.run.app') ||
      origin.startsWith('http://localhost') ||
      origin.startsWith('http://127.0.0.1'));
  const allowedOrigin = isAllowed ? origin : 'https://www.dbuystore.com';

  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Slug, X-Admin-Key, X-Requested-With',
    'Cache-Control': 'private, no-cache, no-store, must-revalidate, max-age=0',
    Pragma: 'no-cache',
    Vary: 'Origin, Authorization, Cookie',
  };
}

export function extractSessionTokenCookie(request: Request): string {
  const cookieHeader = request.headers.get('Cookie') || '';
  if (!cookieHeader) return '';
  const pairs = cookieHeader.split(';');
  for (const part of pairs) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === 'dbuy_session_token') {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return '';
}

export function buildSessionCookieHeader(token: string, maxAgeSeconds = 60 * 60 * 24 * 30): string {
  return `dbuy_session_token=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAgeSeconds}`;
}

export function isTrustedMutationOrigin(request: Request): boolean {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;
  // Non-cookie headers (custom header / Bearer / Admin slug) already defeat simple cross-site form CSRF
  if (
    request.headers.get('Authorization') ||
    request.headers.get('x-admin-slug') ||
    request.headers.get('x-admin-key') ||
    request.headers.get('X-Requested-With')
  ) {
    return true;
  }
  const origin = request.headers.get('Origin') || '';
  if (!origin) return true;
  const host = request.headers.get('X-Forwarded-Host') || request.headers.get('Host') || '';
  try {
    const originHost = new URL(origin).host.toLowerCase();
    if (host && originHost === host.toLowerCase()) return true;
  } catch {
    return false;
  }
  return (
    origin.startsWith('https://dbuystore.com') ||
    origin.startsWith('https://www.dbuystore.com') ||
    origin.endsWith('.pages.dev') ||
    origin.endsWith('.run.app') ||
    origin.startsWith('http://localhost') ||
    origin.startsWith('http://127.0.0.1')
  );
}

export const PRIMARY_ADMIN_EMAIL = 'lashaarsiashvili@gmail.com';

export function getAdminEmailAllowlist(env: any): Set<string> {
  const allowlist = new Set<string>([PRIMARY_ADMIN_EMAIL]);
  const rawSources = [env?.ADMIN_EMAIL, env?.ADMIN_EMAILS];
  for (const raw of rawSources) {
    if (typeof raw === 'string' && raw.trim()) {
      for (const entry of raw.split(/[,;\s]+/)) {
        const clean = entry.trim().toLowerCase();
        if (clean && clean.includes('@')) {
          allowlist.add(clean);
        }
      }
    }
  }
  return allowlist;
}

export function isAdminEmail(email: unknown, env: any): boolean {
  if (typeof email !== 'string') return false;
  const clean = email.trim().toLowerCase();
  if (!clean) return false;
  return getAdminEmailAllowlist(env).has(clean);
}

export async function ensureUsersRegistrationColumns(db: any): Promise<void> {
  if (!db || typeof db.prepare !== 'function') return;
  try {
    await db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        google_id TEXT,
        email TEXT UNIQUE NOT NULL,
        name TEXT,
        picture TEXT,
        role TEXT DEFAULT 'customer',
        provider TEXT DEFAULT 'google',
        session_token TEXT,
        country TEXT DEFAULT 'Georgia',
        city TEXT DEFAULT 'Tbilisi',
        zip TEXT DEFAULT '',
        address TEXT DEFAULT '',
        phone TEXT DEFAULT '',
        is_registered INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        last_login_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);
    await db.exec(`
      CREATE TABLE IF NOT EXISTS user_sessions (
        session_token TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        email TEXT NOT NULL,
        expires_at DATETIME,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
      );
    `);
    const info = await db.prepare('PRAGMA table_info(users)').all().catch(() => ({ results: [] }));
    const cols = new Set<string>();
    if (Array.isArray(info?.results)) {
      for (const row of info.results) {
        if (row && typeof row.name === 'string') {
          cols.add(row.name.toLowerCase());
        }
      }
    }
    if (cols.size > 0) {
      if (!cols.has('google_id')) {
        await db.exec('ALTER TABLE users ADD COLUMN google_id TEXT;').catch(() => {});
      }
      if (!cols.has('role')) {
        await db.exec("ALTER TABLE users ADD COLUMN role TEXT DEFAULT 'customer';").catch(() => {});
      }
      if (!cols.has('session_token')) {
        await db.exec('ALTER TABLE users ADD COLUMN session_token TEXT;').catch(() => {});
      }
      if (!cols.has('is_registered')) {
        await db.exec('ALTER TABLE users ADD COLUMN is_registered INTEGER DEFAULT 1;').catch(() => {});
      }
      if (!cols.has('updated_at')) {
        await db.exec('ALTER TABLE users ADD COLUMN updated_at DATETIME;').catch(() => {});
      }
    }

    const sessInfo = await db.prepare('PRAGMA table_info(user_sessions)').all().catch(() => ({ results: [] }));
    const sessCols = new Set<string>();
    if (Array.isArray(sessInfo?.results)) {
      for (const row of sessInfo.results) {
        if (row && typeof row.name === 'string') {
          sessCols.add(row.name.toLowerCase());
        }
      }
    }
    if (sessCols.size > 0) {
      if (!sessCols.has('email')) {
        await db.exec("ALTER TABLE user_sessions ADD COLUMN email TEXT DEFAULT '';").catch(() => {});
      }
      if (!sessCols.has('expires_at')) {
        await db.exec('ALTER TABLE user_sessions ADD COLUMN expires_at DATETIME;').catch(() => {});
      }
      if (!sessCols.has('created_at')) {
        await db.exec('ALTER TABLE user_sessions ADD COLUMN created_at DATETIME;').catch(() => {});
      }
    }
  } catch (err) {
    console.warn('[ensureUsersRegistrationColumns warning]:', err);
  }
}

export interface AdminAuthCheckResult {
  authorized: boolean;
  status: 200 | 401 | 403;
  reason: string;
  adminEmail?: string;
}

function isNonDefaultAdminSlug(slug: string): boolean {
  const lower = slug.trim().toLowerCase();
  return Boolean(lower && lower !== 'dashboard' && lower !== 'admin' && lower !== 'administrator');
}

export async function verifyAdminRequestDetailed(request: Request, env: any): Promise<AdminAuthCheckResult> {
  if (!isTrustedMutationOrigin(request)) {
    return { authorized: false, status: 403, reason: 'Untrusted request origin' };
  }

  const db = env?.DB;
  const headerSlug = (
    request.headers.get('x-admin-slug') ||
    request.headers.get('x-admin-key') ||
    ''
  ).trim();
  const authHeader = request.headers.get('Authorization') || '';
  const headerToken = authHeader.replace(/^Bearer\s+/i, '').trim();
  const cookieToken = extractSessionTokenCookie(request);
  const candidateTokens = Array.from(new Set([headerToken, cookieToken].filter(Boolean)));
  const candidateSlugs = Array.from(new Set([headerSlug, headerToken].filter(Boolean)));

  const validSlugsLower = new Set<string>();
  if (typeof env?.ADMIN_SECRET_SLUG === 'string' && env.ADMIN_SECRET_SLUG.trim()) {
    for (const part of env.ADMIN_SECRET_SLUG.split(',')) {
      const cleaned = part.trim();
      if (isNonDefaultAdminSlug(cleaned)) {
        validSlugsLower.add(cleaned.toLowerCase());
      }
    }
  }

  let sawNonAdminSession = false;

  if (db && typeof db.prepare === 'function') {
    try {
      const kvRow: any = await db
        .prepare("SELECT value FROM store_kv WHERE key = 'adminSecretSlug'")
        .first()
        .catch(() => null);
      const storedSlug = kvRow?.value ? String(kvRow.value).trim() : '';
      if (isNonDefaultAdminSlug(storedSlug)) {
        validSlugsLower.add(storedSlug.toLowerCase());
      }
    } catch {}
  }

  if (candidateSlugs.some((slug) => validSlugsLower.has(slug.toLowerCase()))) {
    return { authorized: true, status: 200, reason: 'Verified via admin secret slug' };
  }

  if (db && typeof db.prepare === 'function') {
    try {
      for (const bearerToken of candidateTokens) {
        const sessionRow: any = await db
          .prepare(
            `SELECT s.email AS session_email, u.role AS user_role, u.email AS user_email
             FROM user_sessions s
             LEFT JOIN users u ON u.id = s.user_id OR lower(u.email) = lower(s.email)
             WHERE s.session_token = ?
               AND (s.expires_at IS NULL OR datetime(s.expires_at) > datetime('now'))
             LIMIT 1`
          )
          .bind(bearerToken)
          .first()
          .catch(() => null);

        if (sessionRow) {
          const resolvedEmail = String(sessionRow.user_email || sessionRow.session_email || '').trim().toLowerCase();
          if (String(sessionRow.user_role || '').toLowerCase() === 'admin' || isAdminEmail(resolvedEmail, env)) {
            return { authorized: true, status: 200, reason: 'Verified via active session', adminEmail: resolvedEmail };
          }
          sawNonAdminSession = true;
        }

        const directUser: any = await db
          .prepare('SELECT role, email FROM users WHERE session_token = ? LIMIT 1')
          .bind(bearerToken)
          .first()
          .catch(() => null);
        if (directUser) {
          const resolvedEmail = String(directUser.email || '').trim().toLowerCase();
          if (String(directUser.role || '').toLowerCase() === 'admin' || isAdminEmail(resolvedEmail, env)) {
            return { authorized: true, status: 200, reason: 'Verified via user session token', adminEmail: resolvedEmail };
          }
          sawNonAdminSession = true;
        }

        // Fallback: check store_kv registered_users for matching admin sessionToken
        const kvUsersRow: any = await db
          .prepare("SELECT value FROM store_kv WHERE key = 'registered_users'")
          .first()
          .catch(() => null);
        if (kvUsersRow?.value) {
          try {
            const parsedUsers = JSON.parse(kvUsersRow.value);
            if (parsedUsers && typeof parsedUsers === 'object') {
              for (const u of Object.values(parsedUsers) as any[]) {
                if (u && u.sessionToken && String(u.sessionToken) === bearerToken) {
                  const resolvedEmail = String(u.email || '').trim().toLowerCase();
                  if (String(u.role || '').toLowerCase() === 'admin' || isAdminEmail(resolvedEmail, env)) {
                    return { authorized: true, status: 200, reason: 'Verified via registered admin session', adminEmail: resolvedEmail };
                  }
                  sawNonAdminSession = true;
                }
              }
            }
          } catch {}
        }
      }
    } catch (err) {
      console.warn('[verifyAdminRequest] Check warning:', err);
    }
  }

  if (sawNonAdminSession) {
    return {
      authorized: false,
      status: 403,
      reason: 'Signed-in account does not have admin privileges',
    };
  }

  if (candidateTokens.length === 0 && !headerSlug) {
    return {
      authorized: false,
      status: 401,
      reason: 'Admin session missing — please sign in with your admin Google account',
    };
  }

  return {
    authorized: false,
    status: 401,
    reason: 'Admin session expired or unrecognized — please refresh session or re-sign in',
  };
}

export async function verifyAdminRequest(request: Request, env: any): Promise<boolean> {
  const res = await verifyAdminRequestDetailed(request, env);
  return res.authorized;
}

export async function getOrdersTableColumns(db: any): Promise<Set<string>> {
  const cols = new Set<string>();
  if (!db || typeof db.prepare !== 'function') return cols;
  try {
    const info = await db.prepare('PRAGMA table_info(orders)').all();
    if (Array.isArray(info?.results)) {
      for (const row of info.results) {
        if (row && typeof row.name === 'string') {
          cols.add(row.name.toLowerCase());
        }
      }
    }
  } catch (err) {
    console.warn('[ordersDb] PRAGMA table_info(orders) warning:', err);
  }
  return cols;
}

/**
 * Safely adds tracking/notification columns to existing `orders` table if missing.
 * Never drops, modifies, or overwrites existing rows or other tables.
 */
export async function ensureOrdersNotificationColumns(db: any): Promise<Set<string>> {
  let cols = await getOrdersTableColumns(db);
  if (cols.size === 0) {
    return cols;
  }

  const additions: Array<[string, string]> = [
    ['fulfillment_status', 'TEXT'],
    ['tracking_number', 'TEXT'],
    ['carrier', 'TEXT'],
    ['tracking_url', 'TEXT'],
    ['last_notified_status', 'TEXT'],
    ['tracking_notified_at', 'TEXT'],
    ['user_id', 'TEXT'],
    ['payment_status', 'TEXT'],
    ['paid_at', 'TEXT'],
    ['is_digital_only', 'INTEGER DEFAULT 0'],
    ['has_digital_items', 'INTEGER DEFAULT 0'],
    ['updated_at', 'DATETIME'],
  ];

  for (const [colName, colDef] of additions) {
    if (!cols.has(colName)) {
      try {
        await db.exec(`ALTER TABLE orders ADD COLUMN ${colName} ${colDef};`);
        cols.add(colName);
      } catch {
        // Ignore if concurrently added
      }
    }
  }

  return cols;
}

export function normalizeOrderRecord(row: any, relationalItems: any[] = []): any {
  if (!row) return null;

  let parsedItems = relationalItems;
  if ((!parsedItems || parsedItems.length === 0) && row.items) {
    try {
      const raw = typeof row.items === 'string' ? JSON.parse(row.items) : row.items;
      if (Array.isArray(raw)) parsedItems = raw;
    } catch {}
  }

  const items = (Array.isArray(parsedItems) ? parsedItems : []).map((it: any) => {
    const rawType = String(it?.type || it?.productType || it?.product_type || '').trim().toLowerCase();
    const itemType: 'physical' | 'digital' = rawType === 'digital' ? 'digital' : 'physical';
    const rawMeta = it?.digitalMeta || it?.digital_meta || null;
    const safeDigitalMeta =
      rawMeta && typeof rawMeta === 'object'
        ? {
            fileName: String(rawMeta.fileName || 'download.zip'),
            sizeBytes: Math.max(0, Number(rawMeta.sizeBytes) || 0),
            version: String(rawMeta.version || '1.0'),
            maxDownloads: Math.max(1, Number(rawMeta.maxDownloads) || 5),
          }
        : undefined;

    return {
      productId: it.productId || it.product_id || it.id || '',
      title: it.title || it.product_title || it.name || 'Product',
      price: Number(it.price ?? it.unit_price ?? 0),
      quantity: Math.max(1, Number(it.quantity ?? 1)),
      image: it.image || it.image_url || '',
      type: itemType,
      ...(safeDigitalMeta ? { digitalMeta: safeDigitalMeta } : {}),
      selectedColor: it.selectedColor || it.selected_color || undefined,
      selectedSize: it.selectedSize || it.selected_size || undefined,
    };
  });

  let parsedShipping: any = {};
  if (row.shipping_address && typeof row.shipping_address === 'string') {
    try {
      parsedShipping = JSON.parse(row.shipping_address);
    } catch {
      parsedShipping = { address: row.shipping_address };
    }
  } else if (row.shipping_address && typeof row.shipping_address === 'object') {
    parsedShipping = row.shipping_address;
  }

  const rawPaymentStatus = String(row.payment_status || row.paymentStatus || '').trim().toLowerCase();
  const rawStatus =
    row.fulfillment_status || row.fulfillmentStatus || row.status || 'Processing';
  const normalizedStatus = normalizeStatusLabel(rawStatus);
  const resolvedPaymentStatus =
    rawPaymentStatus === 'paid' || normalizedStatus === 'paid'
      ? 'paid'
      : rawPaymentStatus === 'failed'
        ? 'failed'
        : rawPaymentStatus === 'refunded'
          ? 'refunded'
          : rawPaymentStatus === 'pending' || normalizedStatus === 'pending'
            ? 'pending'
            : undefined;

  const hasDigitalItems =
    Boolean(row.has_digital_items ?? row.hasDigitalItems) ||
    items.some((it: any) => it.type === 'digital');
  const isDigitalOnly =
    items.length > 0
      ? items.every((it: any) => it.type === 'digital')
      : Boolean(row.is_digital_only ?? row.isDigitalOnly);

  const createdRaw = row.created_at || row.createdAt || row.date || new Date().toISOString();
  const dateOnly =
    typeof createdRaw === 'string' && createdRaw.includes('T')
      ? createdRaw.split('T')[0]
      : typeof createdRaw === 'string' && createdRaw.includes(' ')
        ? createdRaw.split(' ')[0]
        : String(createdRaw);

  return {
    ...row,
    id: String(row.id),
    userId: row.userId || row.user_id || undefined,
    date: row.date || dateOnly,
    createdAt: row.created_at || row.createdAt || dateOnly,
    customerName:
      row.customerName ||
      row.customer_name ||
      parsedShipping.name ||
      parsedShipping.fullName ||
      'Customer',
    email: String(row.email || row.customer_email || parsedShipping.email || '').trim(),
    address: row.address || row.shipping_street || parsedShipping.address || '',
    city: row.city || row.shipping_city || parsedShipping.city || '',
    zip: row.zip || row.postal_code || parsedShipping.zip || parsedShipping.postalCode || '',
    country: row.country || row.shipping_country || parsedShipping.country || '',
    items,
    isDigitalOnly,
    hasDigitalItems,
    subtotal: Number(row.subtotal ?? row.total_amount ?? row.total ?? 0),
    discount: Number(row.discount ?? 0),
    tax: Number(row.tax ?? 0),
    shipping: Number(row.shipping ?? 0),
    total: Number(row.total ?? row.total_amount ?? row.subtotal ?? 0),
    currency: row.currency || 'USD',
    status: normalizedStatus,
    fulfillmentStatus: normalizedStatus,
    ...(resolvedPaymentStatus ? { paymentStatus: resolvedPaymentStatus } : {}),
    paidAt: row.paidAt || row.paid_at || undefined,
    trackingNumber: String(row.trackingNumber ?? row.tracking_number ?? '').trim(),
    carrier: String(row.carrier ?? '').trim(),
    trackingUrl: String(row.trackingUrl ?? row.tracking_url ?? '').trim(),
    trackingUpdatedAt: row.trackingUpdatedAt || row.updated_at || undefined,
    lastNotifiedStatus: row.lastNotifiedStatus ?? row.last_notified_status ?? undefined,
    trackingNotifiedAt: row.trackingNotifiedAt ?? row.tracking_notified_at ?? undefined,
    paymentMethod: row.paymentMethod || row.payment_method || 'card',
    paypalTransactionId: row.paypalTransactionId || row.paypal_transaction_id || undefined,
    applePayTransactionId: row.applePayTransactionId || row.apple_pay_transaction_id || undefined,
    googlePayTransactionId: row.googlePayTransactionId || row.google_pay_transaction_id || undefined,
  };
}

export function normalizeStatusLabel(
  raw: string
): 'pending' | 'paid' | 'Processing' | 'Shipped' | 'Delivered' | 'Cancelled' {
  const lower = String(raw || '').trim().toLowerCase();
  if (lower === 'pending') return 'pending';
  if (lower === 'paid') return 'paid';
  if (lower === 'shipped') return 'Shipped';
  if (lower === 'delivered') return 'Delivered';
  if (lower === 'cancelled' || lower === 'canceled') return 'Cancelled';
  return 'Processing';
}

export async function fetchOrderWithItems(db: any, orderId: string): Promise<{
  order: any | null;
  source: 'd1_orders' | 'store_kv' | null;
}> {
  if (!db || typeof db.prepare !== 'function') {
    return { order: null, source: null };
  }

  const cols = await ensureOrdersNotificationColumns(db);
  if (cols.size > 0) {
    try {
      const row = await db.prepare('SELECT * FROM orders WHERE id = ? LIMIT 1').bind(orderId).first();
      if (row) {
        let items: any[] = [];
        try {
          const itemsRes = await db
            .prepare('SELECT * FROM order_items WHERE order_id = ?')
            .bind(orderId)
            .all();
          items = Array.isArray(itemsRes?.results) ? itemsRes.results : [];
        } catch {
          // order_items table may not exist in minimal schemas
        }
        return { order: normalizeOrderRecord(row, items), source: 'd1_orders' };
      }
    } catch (err) {
      console.warn('[ordersDb] fetchOrderWithItems D1 error:', err);
    }
  }

  // Fallback: check store_kv 'orders' key
  try {
    const kvRow: any = await db
      .prepare("SELECT value FROM store_kv WHERE key = 'orders'")
      .first()
      .catch(() => null);
    if (kvRow?.value) {
      const parsed = JSON.parse(kvRow.value);
      if (Array.isArray(parsed)) {
        const match = parsed.find((o: any) => String(o.id) === String(orderId));
        if (match) {
          return { order: normalizeOrderRecord(match), source: 'store_kv' };
        }
      }
    }
  } catch {}

  return { order: null, source: null };
}

export async function persistOrderUpdate(
  db: any,
  orderId: string,
  patch: {
    status?: string;
    fulfillmentStatus?: string;
    paymentStatus?: string;
    paidAt?: string;
    isDigitalOnly?: boolean;
    hasDigitalItems?: boolean;
    trackingNumber?: string;
    carrier?: string;
    trackingUrl?: string;
    lastNotifiedStatus?: string;
    trackingNotifiedAt?: string;
  }
): Promise<boolean> {
  if (!db || typeof db.prepare !== 'function') return false;

  const cols = await ensureOrdersNotificationColumns(db);
  let updatedD1 = false;

  if (cols.size > 0) {
    const setClauses: string[] = [];
    const values: any[] = [];

    if (patch.status !== undefined && cols.has('status')) {
      setClauses.push('status = ?');
      values.push(patch.status);
    }
    if ((patch.fulfillmentStatus !== undefined || patch.status !== undefined) && cols.has('fulfillment_status')) {
      setClauses.push('fulfillment_status = ?');
      values.push(patch.fulfillmentStatus ?? patch.status);
    }
    if (patch.paymentStatus !== undefined && cols.has('payment_status')) {
      setClauses.push('payment_status = ?');
      values.push(patch.paymentStatus);
    }
    if (patch.paidAt !== undefined && cols.has('paid_at')) {
      setClauses.push('paid_at = ?');
      values.push(patch.paidAt);
    }
    if (patch.isDigitalOnly !== undefined && cols.has('is_digital_only')) {
      setClauses.push('is_digital_only = ?');
      values.push(patch.isDigitalOnly ? 1 : 0);
    }
    if (patch.hasDigitalItems !== undefined && cols.has('has_digital_items')) {
      setClauses.push('has_digital_items = ?');
      values.push(patch.hasDigitalItems ? 1 : 0);
    }
    if (patch.trackingNumber !== undefined && cols.has('tracking_number')) {
      setClauses.push('tracking_number = ?');
      values.push(patch.trackingNumber);
    }
    if (patch.carrier !== undefined && cols.has('carrier')) {
      setClauses.push('carrier = ?');
      values.push(patch.carrier);
    }
    if (patch.trackingUrl !== undefined && cols.has('tracking_url')) {
      setClauses.push('tracking_url = ?');
      values.push(patch.trackingUrl);
    }
    if (patch.lastNotifiedStatus !== undefined && cols.has('last_notified_status')) {
      setClauses.push('last_notified_status = ?');
      values.push(patch.lastNotifiedStatus);
    }
    if (patch.trackingNotifiedAt !== undefined && cols.has('tracking_notified_at')) {
      setClauses.push('tracking_notified_at = ?');
      values.push(patch.trackingNotifiedAt);
    }
    if (cols.has('updated_at')) {
      setClauses.push('updated_at = CURRENT_TIMESTAMP');
    }

    if (setClauses.length > 0) {
      values.push(orderId);
      const res = await db
        .prepare(`UPDATE orders SET ${setClauses.join(', ')} WHERE id = ?`)
        .bind(...values)
        .run();
      updatedD1 = Boolean(res?.meta?.changes && res.meta.changes > 0);
    }
  }

  // Also sync store_kv 'orders' if that order exists there
  try {
    const kvRow: any = await db
      .prepare("SELECT value FROM store_kv WHERE key = 'orders'")
      .first()
      .catch(() => null);
    if (kvRow?.value) {
      const list = JSON.parse(kvRow.value);
      if (Array.isArray(list)) {
        const idx = list.findIndex((o: any) => String(o.id) === String(orderId));
        if (idx >= 0) {
          list[idx] = {
            ...list[idx],
            ...(patch.status !== undefined ? { status: patch.status } : {}),
            ...(patch.fulfillmentStatus !== undefined ? { fulfillmentStatus: patch.fulfillmentStatus } : {}),
            ...(patch.paymentStatus !== undefined ? { paymentStatus: patch.paymentStatus } : {}),
            ...(patch.paidAt !== undefined ? { paidAt: patch.paidAt } : {}),
            ...(patch.isDigitalOnly !== undefined ? { isDigitalOnly: patch.isDigitalOnly } : {}),
            ...(patch.hasDigitalItems !== undefined ? { hasDigitalItems: patch.hasDigitalItems } : {}),
            ...(patch.trackingNumber !== undefined ? { trackingNumber: patch.trackingNumber } : {}),
            ...(patch.carrier !== undefined ? { carrier: patch.carrier } : {}),
            ...(patch.trackingUrl !== undefined ? { trackingUrl: patch.trackingUrl } : {}),
            ...(patch.lastNotifiedStatus !== undefined ? { lastNotifiedStatus: patch.lastNotifiedStatus } : {}),
            ...(patch.trackingNotifiedAt !== undefined ? { trackingNotifiedAt: patch.trackingNotifiedAt } : {}),
            trackingUpdatedAt: new Date().toISOString(),
          };
          await db
            .prepare("INSERT OR REPLACE INTO store_kv (key, value) VALUES ('orders', ?)")
            .bind(JSON.stringify(list))
            .run();
          updatedD1 = true;
        }
      }
    }
  } catch {}

  return updatedD1;
}

export function shouldTriggerOrderEmail(params: {
  prevTracking: string;
  nextTracking: string;
  prevStatus: string;
  nextStatus: string;
  lastNotifiedStatus: string;
  trackingNotifiedAt: string;
  notifyOnDelivered?: boolean;
  forceResend?: boolean;
}): { shouldSend: boolean; reason: string } {
  const {
    prevTracking,
    nextTracking,
    prevStatus,
    nextStatus,
    lastNotifiedStatus,
    trackingNotifiedAt,
    notifyOnDelivered = false,
    forceResend = false,
  } = params;

  if (forceResend) {
    return { shouldSend: true, reason: 'Manual resend requested by admin' };
  }

  const cleanPrevTrack = String(prevTracking || '').trim();
  const cleanNextTrack = String(nextTracking || '').trim();
  const targetStatus = normalizeStatusLabel(nextStatus || prevStatus);

  if (targetStatus === 'Cancelled') {
    return { shouldSend: false, reason: 'Order is Cancelled' };
  }

  // Trigger 1: Tracking number newly added or changed
  if (cleanNextTrack && cleanNextTrack !== cleanPrevTrack) {
    return { shouldSend: true, reason: 'Tracking number assigned or updated' };
  }

  // Trigger 2: Status transitions to Shipped for the first time
  if (targetStatus === 'Shipped' && String(lastNotifiedStatus || '').trim() !== 'Shipped') {
    return { shouldSend: true, reason: 'Order status transitioned to Shipped' };
  }

  // Trigger 3: Order has a tracking number and has never received a tracking email
  if (cleanNextTrack && !trackingNotifiedAt) {
    return { shouldSend: true, reason: 'Initial tracking notification' };
  }

  // Trigger 4 (Optional Toggle): Order transitions to Delivered
  if (
    notifyOnDelivered &&
    targetStatus === 'Delivered' &&
    String(lastNotifiedStatus || '').trim() !== 'Delivered'
  ) {
    return { shouldSend: true, reason: 'Order status transitioned to Delivered' };
  }

  return {
    shouldSend: false,
    reason: 'Duplicate prevented: customer was already notified for this status and tracking number',
  };
}
