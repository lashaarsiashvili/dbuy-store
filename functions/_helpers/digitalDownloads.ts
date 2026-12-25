// Helper utilities for Digital Products, Private Storage, Signed Download URLs, and Entitlements.
// Strictly uses Web Crypto API so it works natively in Cloudflare Pages Functions.

import {
  extractSessionTokenCookie,
  isAdminEmail,
  verifyAdminRequestDetailed,
} from './ordersDb';

export const DEFAULT_MAX_DOWNLOADS = 5;
export const DEFAULT_DOWNLOAD_TTL_SECONDS = 120;
export const MAX_DIGITAL_ZIP_BYTES = 200 * 1024 * 1024; // 200 MB
export const ALLOWED_ZIP_MIME_TYPES = new Set<string>([
  'application/zip',
  'application/x-zip-compressed',
  'application/x-zip',
  'multipart/x-zip',
  'application/octet-stream',
]);

export interface AuthenticatedCaller {
  userId: string;
  email: string;
  role: 'customer' | 'admin';
  isAdmin: boolean;
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function sanitizeDownloadFileName(raw: string): string {
  const base = String(raw || 'download.zip')
    .replace(/[/\\]/g, '_')
    .replace(/[\r\n\t\0"]/g, '')
    .trim();
  const safe = base.replace(/[^a-zA-Z0-9._-]/g, '-').replace(/-+/g, '-').slice(0, 120);
  if (!safe) return 'download.zip';
  return safe.toLowerCase().endsWith('.zip') ? safe : `${safe}.zip`;
}

export function isValidZipMagicBytes(bytes: Uint8Array): boolean {
  if (!bytes || bytes.length < 4) return false;
  // Standard PKZIP signatures: PK\x03\x04 (local file), PK\x05\x06 (empty archive), PK\x07\x08 (spanned)
  return (
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) ||
      (bytes[2] === 0x05 && bytes[3] === 0x06) ||
      (bytes[2] === 0x07 && bytes[3] === 0x08))
  );
}

export function validatePrivateStoragePath(storagePath: string): boolean {
  if (!storagePath || typeof storagePath !== 'string') return false;
  const trimmed = storagePath.trim();
  if (!trimmed.startsWith('digital/')) return false;
  if (trimmed.includes('..') || trimmed.includes('\\') || trimmed.includes('\0') || trimmed.includes('//')) {
    return false;
  }
  if (!trimmed.toLowerCase().endsWith('.zip')) return false;
  return /^digital\/[a-zA-Z0-9._/-]+\.zip$/i.test(trimmed);
}

export function resolvePrivateR2Bucket(env: any): any | null {
  // Strictly resolve a dedicated private R2 bucket binding; never fall back to public asset buckets.
  return env?.R2_PRIVATE || env?.PRIVATE_R2 || env?.DIGITAL_R2 || env?.PRIVATE_BUCKET || null;
}

export function hasR2S3PrivateConfig(env: any): boolean {
  return Boolean(
    env?.CLOUDFLARE_ACCOUNT_ID &&
      env?.R2_PRIVATE_BUCKET_NAME &&
      env?.R2_ACCESS_KEY_ID &&
      env?.R2_SECRET_ACCESS_KEY
  );
}

let cachedFallbackSecretHex: string | null = null;

function getDownloadSigningSecret(env: any): string {
  const configured = String(env?.DOWNLOAD_SIGNING_SECRET || '').trim();
  if (configured) return configured;
  if (!cachedFallbackSecretHex) {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    cachedFallbackSecretHex = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return cachedFallbackSecretHex;
}

function bytesToHex(buf: ArrayBuffer | Uint8Array): string {
  const arr = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let out = '';
  for (let i = 0; i < arr.length; i++) out += arr[i].toString(16).padStart(2, '0');
  return out;
}

function base64UrlEncode(input: string | Uint8Array): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(input: string): string {
  let b64 = input.replace(/-/g, '+').replace(/_/g, '/');
  while (b64.length % 4) b64 += '=';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

async function hmacSha256Raw(key: string | ArrayBuffer, data: string): Promise<ArrayBuffer> {
  const keyBytes = typeof key === 'string' ? new TextEncoder().encode(key) : key;
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return crypto.subtle.sign('HMAC', cryptoKey, new TextEncoder().encode(data));
}

async function sha256Hex(data: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data));
  return bytesToHex(digest);
}

export interface SignedDownloadTokenPayload {
  orderId: string;
  productId: string;
  entitlementId: string;
  storagePath: string;
  fileName: string;
  exp: number; // Unix seconds
}

export async function signDownloadToken(
  payload: SignedDownloadTokenPayload,
  env: any
): Promise<string> {
  const secret = getDownloadSigningSecret(env);
  const bodyB64 = base64UrlEncode(JSON.stringify(payload));
  const sigBuf = await hmacSha256Raw(secret, bodyB64);
  const sigB64 = base64UrlEncode(new Uint8Array(sigBuf));
  return `${bodyB64}.${sigB64}`;
}

export async function verifyDownloadToken(
  token: string,
  env: any
): Promise<SignedDownloadTokenPayload | null> {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [bodyB64, sigB64] = parts;
  if (!bodyB64 || !sigB64) return null;

  const secret = getDownloadSigningSecret(env);
  const expectedBuf = await hmacSha256Raw(secret, bodyB64);
  const expectedB64 = base64UrlEncode(new Uint8Array(expectedBuf));
  if (!timingSafeEqualStr(sigB64, expectedB64)) return null;

  try {
    const parsed = JSON.parse(base64UrlDecode(bodyB64)) as SignedDownloadTokenPayload;
    if (!parsed || typeof parsed !== 'object') return null;
    if (typeof parsed.exp !== 'number' || Math.floor(Date.now() / 1000) > parsed.exp) return null;
    if (!validatePrivateStoragePath(parsed.storagePath)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function rfc3986Encode(str: string): string {
  return encodeURIComponent(str).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
}

/**
 * Generates a short-lived AWS SigV4 presigned GET URL for a private Cloudflare R2 bucket.
 * Enforces Content-Disposition: attachment and application/zip content type.
 */
export async function createR2PresignedGetUrl(params: {
  accountId: string;
  bucketName: string;
  accessKeyId: string;
  secretAccessKey: string;
  objectKey: string;
  fileName: string;
  expiresInSeconds?: number;
}): Promise<string> {
  const {
    accountId,
    bucketName,
    accessKeyId,
    secretAccessKey,
    objectKey,
    fileName,
    expiresInSeconds = DEFAULT_DOWNLOAD_TTL_SECONDS,
  } = params;

  const ttl = Math.max(30, Math.min(600, Math.round(expiresInSeconds)));
  const region = 'auto';
  const service = 's3';
  const host = `${accountId}.r2.cloudflarestorage.com`;
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const safeFile = sanitizeDownloadFileName(fileName);

  const canonicalUri =
    '/' +
    [bucketName, ...objectKey.split('/').filter(Boolean)]
      .map((seg) => rfc3986Encode(seg))
      .join('/');

  const queryParams: Array<[string, string]> = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${accessKeyId}/${credentialScope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(ttl)],
    ['X-Amz-SignedHeaders', 'host'],
    ['response-content-disposition', `attachment; filename="${safeFile}"`],
    ['response-content-type', 'application/zip'],
  ];
  queryParams.sort((a, b) => (a[0] === b[0] ? a[1].localeCompare(b[1]) : a[0].localeCompare(b[0])));

  const canonicalQueryString = queryParams
    .map(([k, v]) => `${rfc3986Encode(k)}=${rfc3986Encode(v)}`)
    .join('&');

  const canonicalRequest = [
    'GET',
    canonicalUri,
    canonicalQueryString,
    `host:${host}\n`,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    await sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = await hmacSha256Raw(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = await hmacSha256Raw(kDate, region);
  const kService = await hmacSha256Raw(kRegion, service);
  const kSigning = await hmacSha256Raw(kService, 'aws4_request');
  const signature = bytesToHex(await hmacSha256Raw(kSigning, stringToSign));

  return `https://${host}${canonicalUri}?${canonicalQueryString}&X-Amz-Signature=${signature}`;
}

/**
 * Generates a short-lived signed download URL (default 120s).
 * Prefers private R2 SigV4 presigned GET URL when S3 credentials are configured;
 * otherwise returns a short-lived HMAC-signed streaming endpoint URL backed by env.R2_PRIVATE.
 */
export async function generateSignedDownloadUrl(params: {
  request: Request;
  env: any;
  orderId: string;
  productId: string;
  entitlementId: string;
  storagePath: string;
  fileName: string;
  ttlSeconds?: number;
}): Promise<{ downloadUrl: string; expiresInSeconds: number; expiresAt: string }> {
  const { request, env, orderId, productId, entitlementId, storagePath, fileName } = params;
  const ttlSeconds = Math.max(
    30,
    Math.min(600, Number(params.ttlSeconds ?? env?.DIGITAL_DOWNLOAD_TTL_SECONDS ?? DEFAULT_DOWNLOAD_TTL_SECONDS) || DEFAULT_DOWNLOAD_TTL_SECONDS)
  );
  const safeFile = sanitizeDownloadFileName(fileName);
  const expiresAtIso = new Date(Date.now() + ttlSeconds * 1000).toISOString();

  if (!validatePrivateStoragePath(storagePath)) {
    throw new Error('Invalid private storage path');
  }

  if (hasR2S3PrivateConfig(env)) {
    const signedUrl = await createR2PresignedGetUrl({
      accountId: String(env.CLOUDFLARE_ACCOUNT_ID).trim(),
      bucketName: String(env.R2_PRIVATE_BUCKET_NAME).trim(),
      accessKeyId: String(env.R2_ACCESS_KEY_ID).trim(),
      secretAccessKey: String(env.R2_SECRET_ACCESS_KEY).trim(),
      objectKey: storagePath,
      fileName: safeFile,
      expiresInSeconds: ttlSeconds,
    });
    return { downloadUrl: signedUrl, expiresInSeconds: ttlSeconds, expiresAt: expiresAtIso };
  }

  const token = await signDownloadToken(
    {
      orderId,
      productId,
      entitlementId,
      storagePath,
      fileName: safeFile,
      exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    },
    env
  );
  const origin = new URL(request.url).origin;
  return {
    downloadUrl: `${origin}/api/downloads/stream?token=${encodeURIComponent(token)}`,
    expiresInSeconds: ttlSeconds,
    expiresAt: expiresAtIso,
  };
}

/**
 * Verifies an authenticated customer or admin caller from Bearer token or HttpOnly session cookie.
 */
export async function verifyAuthenticatedCaller(
  request: Request,
  env: any
): Promise<AuthenticatedCaller | null> {
  const db = env?.DB;
  const authHeader = request.headers.get('Authorization') || '';
  const bearerToken = authHeader.replace(/^Bearer\s+/i, '').trim();
  const cookieToken = extractSessionTokenCookie(request);
  const tokens = Array.from(new Set([bearerToken, cookieToken].filter(Boolean)));

  if (db && typeof db.prepare === 'function' && tokens.length > 0) {
    for (const tok of tokens) {
      const sessRow: any = await db
        .prepare(
          `SELECT s.user_id AS session_user_id, s.email AS session_email,
                  u.id AS user_id, u.email AS user_email, u.role AS user_role
           FROM user_sessions s
           LEFT JOIN users u ON u.id = s.user_id OR lower(u.email) = lower(s.email)
           WHERE s.session_token = ?
             AND (s.expires_at IS NULL OR datetime(s.expires_at) > datetime('now'))
           LIMIT 1`
        )
        .bind(tok)
        .first()
        .catch(() => null);

      if (sessRow) {
        const email = String(sessRow.user_email || sessRow.session_email || '').trim().toLowerCase();
        const roleRaw = String(sessRow.user_role || '').trim().toLowerCase();
        const isAdmin = roleRaw === 'admin' || isAdminEmail(email, env);
        if (email) {
          return {
            userId: String(sessRow.user_id || sessRow.session_user_id || email),
            email,
            role: isAdmin ? 'admin' : 'customer',
            isAdmin,
          };
        }
      }

      const userRow: any = await db
        .prepare('SELECT id, email, role FROM users WHERE session_token = ? LIMIT 1')
        .bind(tok)
        .first()
        .catch(() => null);
      if (userRow && userRow.email) {
        const email = String(userRow.email).trim().toLowerCase();
        const isAdmin = String(userRow.role || '').toLowerCase() === 'admin' || isAdminEmail(email, env);
        return {
          userId: String(userRow.id || email),
          email,
          role: isAdmin ? 'admin' : 'customer',
          isAdmin,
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
              if (u && u.sessionToken && String(u.sessionToken) === tok && u.email) {
                const email = String(u.email).trim().toLowerCase();
                const isAdmin = String(u.role || '').toLowerCase() === 'admin' || isAdminEmail(email, env);
                return {
                  userId: String(u.id || u.userId || email),
                  email,
                  role: isAdmin ? 'admin' : 'customer',
                  isAdmin,
                };
              }
            }
          }
        } catch {}
      }
    }
  }

  // Also support verified admin slug callers
  const adminCheck = await verifyAdminRequestDetailed(request, env);
  if (adminCheck.authorized) {
    const email = (adminCheck.adminEmail || 'lashaarsiashvili@gmail.com').toLowerCase();
    return {
      userId: email,
      email,
      role: 'admin',
      isAdmin: true,
    };
  }

  return null;
}

/**
 * Safely creates the `entitlements` table if it does not yet exist.
 * Never alters, drops, or modifies existing production tables or rows.
 */
export async function ensureEntitlementsTable(db: any): Promise<boolean> {
  if (!db || typeof db.exec !== 'function') return false;
  try {
    await db.exec(`
      CREATE TABLE IF NOT EXISTS entitlements (
        id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL,
        user_id TEXT,
        buyer_email TEXT NOT NULL,
        product_id TEXT NOT NULL,
        product_title TEXT,
        storage_path TEXT NOT NULL,
        file_name TEXT NOT NULL,
        size_bytes INTEGER DEFAULT 0,
        mime_type TEXT DEFAULT 'application/zip',
        version TEXT DEFAULT '1.0',
        max_downloads INTEGER DEFAULT 5,
        downloads_used INTEGER DEFAULT 0,
        expires_at TEXT,
        active INTEGER DEFAULT 1,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
        UNIQUE(order_id, product_id)
      );
    `);
    await db
      .exec(`CREATE INDEX IF NOT EXISTS idx_entitlements_order_id ON entitlements(order_id);`)
      .catch(() => {});
    await db
      .exec(`CREATE INDEX IF NOT EXISTS idx_entitlements_buyer_email ON entitlements(buyer_email);`)
      .catch(() => {});
    return true;
  } catch (err) {
    console.warn('[ensureEntitlementsTable warning]:', err);
    return false;
  }
}

export function sanitizeEntitlementForClient(row: any) {
  if (!row) return null;
  const maxDownloads = Math.max(1, Number(row.maxDownloads ?? row.max_downloads ?? DEFAULT_MAX_DOWNLOADS));
  const downloadsUsed = Math.max(0, Number(row.downloadsUsed ?? row.downloads_used ?? 0));
  const remainingDownloads = Math.max(0, maxDownloads - downloadsUsed);
  return {
    id: String(row.id),
    orderId: String(row.orderId ?? row.order_id ?? ''),
    userId: row.userId ?? row.user_id ?? undefined,
    buyerEmail: String(row.buyerEmail ?? row.buyer_email ?? ''),
    productId: String(row.productId ?? row.product_id ?? ''),
    productTitle: String(row.productTitle ?? row.product_title ?? ''),
    fileName: String(row.fileName ?? row.file_name ?? 'download.zip'),
    sizeBytes: Number(row.sizeBytes ?? row.size_bytes ?? 0),
    mimeType: String(row.mimeType ?? row.mime_type ?? 'application/zip'),
    version: String(row.version ?? '1.0'),
    maxDownloads,
    downloadsUsed,
    remainingDownloads,
    expiresAt: row.expiresAt ?? row.expires_at ?? null,
    active: row.active !== undefined ? Boolean(row.active) : true,
    createdAt: row.createdAt ?? row.created_at ?? undefined,
    updatedAt: row.updatedAt ?? row.updated_at ?? new Date().toISOString(),
  };
}

export async function lookupServerProductById(db: any, productId: string): Promise<any | null> {
  if (!db || !productId) return null;
  try {
    const row = await db.prepare('SELECT * FROM products WHERE id = ? LIMIT 1').bind(productId).first().catch(() => null);
    if (row) return row;
  } catch {}
  try {
    const kvRow = await db.prepare("SELECT value FROM store_kv WHERE key = 'products'").first().catch(() => null);
    if (kvRow?.value) {
      const list = JSON.parse(kvRow.value);
      if (Array.isArray(list)) {
        return list.find((p: any) => String(p?.id) === String(productId)) || null;
      }
    }
  } catch {}
  return null;
}

export function extractProductDigitalConfig(prodRow: any): {
  type: 'physical' | 'digital';
  digitalFile: {
    storagePath: string;
    fileName: string;
    sizeBytes: number;
    mimeType: string;
    maxDownloads: number;
    version: string;
  } | null;
} {
  if (!prodRow) return { type: 'physical', digitalFile: null };
  let meta: any = {};
  if (prodRow.metadata) {
    if (typeof prodRow.metadata === 'string') {
      try {
        meta = JSON.parse(prodRow.metadata);
      } catch {
        meta = {};
      }
    } else if (typeof prodRow.metadata === 'object') {
      meta = prodRow.metadata;
    }
  }

  const rawType = String(
    prodRow.type ?? prodRow.product_type ?? prodRow.productType ?? meta?.type ?? 'physical'
  )
    .trim()
    .toLowerCase();
  const type: 'physical' | 'digital' = rawType === 'digital' ? 'digital' : 'physical';

  let rawFile = prodRow.digitalFile ?? prodRow.digital_file ?? meta?.digitalFile ?? null;
  if (typeof rawFile === 'string') {
    try {
      rawFile = JSON.parse(rawFile);
    } catch {
      rawFile = null;
    }
  }

  if (!rawFile || typeof rawFile !== 'object' || !rawFile.storagePath) {
    return { type, digitalFile: null };
  }

  return {
    type,
    digitalFile: {
      storagePath: String(rawFile.storagePath).trim(),
      fileName: sanitizeDownloadFileName(rawFile.fileName || 'download.zip'),
      sizeBytes: Math.max(0, Number(rawFile.sizeBytes) || 0),
      mimeType: String(rawFile.mimeType || 'application/zip').trim(),
      maxDownloads: Math.max(1, Math.round(Number(rawFile.maxDownloads) || DEFAULT_MAX_DOWNLOADS)),
      version: String(rawFile.version || '1.0').trim(),
    },
  };
}

/**
 * Idempotently creates/activates download entitlements for every digital item in a server-verified paid order.
 * Always resolves storagePath from the server product catalog (never trusting client input).
 */
export async function grantEntitlementsForPaidOrder(
  db: any,
  order: any,
  env: any
): Promise<Array<ReturnType<typeof sanitizeEntitlementForClient>>> {
  if (!db || !order || !order.id) return [];
  const tableReady = await ensureEntitlementsTable(db);
  if (!tableReady) return [];

  const orderId = String(order.id);
  const buyerEmail = String(order.email || order.customerEmail || '').trim().toLowerCase();
  const userId = String(order.userId || order.user_id || buyerEmail).trim();
  const items = Array.isArray(order.items) ? order.items : [];
  const created: Array<ReturnType<typeof sanitizeEntitlementForClient>> = [];
  const nowIso = new Date().toISOString();
  const defaultMax = Math.max(1, Number(env?.DIGITAL_DOWNLOAD_DEFAULT_MAX || DEFAULT_MAX_DOWNLOADS) || DEFAULT_MAX_DOWNLOADS);

  for (const item of items) {
    const productId = String(item?.productId || item?.product_id || '').trim();
    if (!productId) continue;

    const prodRow = await lookupServerProductById(db, productId);
    const { type: serverType, digitalFile } = extractProductDigitalConfig(prodRow);
    const itemType = String(item?.type || serverType).trim().toLowerCase();
    if (itemType !== 'digital') continue;
    if (!digitalFile || !validatePrivateStoragePath(digitalFile.storagePath)) {
      console.warn(`[entitlements] Skipping digital item ${productId} in order ${orderId}: missing valid private storagePath`);
      continue;
    }

    const entitlementId = `ent_${orderId}_${productId}`;
    const maxDownloads = digitalFile.maxDownloads || defaultMax;

    await db
      .prepare(
        `INSERT INTO entitlements (
           id, order_id, user_id, buyer_email, product_id, product_title,
           storage_path, file_name, size_bytes, mime_type, version,
           max_downloads, downloads_used, expires_at, active, created_at, updated_at
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, 1, ?, ?)
         ON CONFLICT(order_id, product_id) DO UPDATE SET
           active = 1,
           storage_path = excluded.storage_path,
           file_name = excluded.file_name,
           size_bytes = excluded.size_bytes,
           version = excluded.version,
           updated_at = excluded.updated_at`
      )
      .bind(
        entitlementId,
        orderId,
        userId,
        buyerEmail,
        productId,
        String(item?.title || prodRow?.title || prodRow?.name || 'Digital Product'),
        digitalFile.storagePath,
        digitalFile.fileName,
        digitalFile.sizeBytes,
        digitalFile.mimeType,
        digitalFile.version,
        maxDownloads,
        nowIso,
        nowIso
      )
      .run();

    const row = await db
      .prepare('SELECT * FROM entitlements WHERE order_id = ? AND product_id = ? LIMIT 1')
      .bind(orderId, productId)
      .first()
      .catch(() => null);
    if (row) {
      created.push(sanitizeEntitlementForClient(row));
    }
  }

  return created.filter(Boolean);
}

/**
 * Verifies payment webhook signature (fail-closed!).
 * Supports:
 * 1. HMAC-SHA256 signature via `x-webhook-signature` header using `env.PAYMENT_WEBHOOK_SECRET`
 * 2. Official PayPal webhook verification via `/v1/notifications/verify-webhook-signature` when `env.PAYPAL_WEBHOOK_ID` is set
 */
export async function verifyPaymentWebhookRequest(
  request: Request,
  rawBody: string,
  parsedBody: any,
  env: any
): Promise<{ verified: boolean; provider: string; reason?: string }> {
  const webhookSecret = String(env?.PAYMENT_WEBHOOK_SECRET || '').trim();
  const sigHeader = (request.headers.get('x-webhook-signature') || request.headers.get('x-hub-signature-256') || '').trim();

  if (webhookSecret && sigHeader) {
    const cleanSig = sigHeader.replace(/^sha256=/i, '').trim().toLowerCase();
    const expectedHex = bytesToHex(await hmacSha256Raw(webhookSecret, rawBody)).toLowerCase();
    if (timingSafeEqualStr(cleanSig, expectedHex)) {
      return { verified: true, provider: 'hmac' };
    }
  }

  const paypalWebhookId = String(env?.PAYPAL_WEBHOOK_ID || '').trim();
  const paypalClientId = String(env?.PAYPAL_LIVE_CLIENT_ID || env?.PAYPAL_CLIENT_ID || env?.PAYPAL_SANDBOX_CLIENT_ID || '').trim();
  const paypalClientSecret = String(env?.PAYPAL_LIVE_CLIENT_SECRET || env?.PAYPAL_CLIENT_SECRET || env?.PAYPAL_SANDBOX_CLIENT_SECRET || '').trim();
  const transmissionId = request.headers.get('paypal-transmission-id') || '';
  const transmissionTime = request.headers.get('paypal-transmission-time') || '';
  const transmissionSig = request.headers.get('paypal-transmission-sig') || '';
  const certUrl = request.headers.get('paypal-cert-url') || '';
  const authAlgo = request.headers.get('paypal-auth-algo') || '';

  if (
    paypalWebhookId &&
    paypalClientId &&
    paypalClientSecret &&
    transmissionId &&
    transmissionTime &&
    transmissionSig &&
    certUrl &&
    authAlgo
  ) {
    const envRaw = String(env?.PAYPAL_ENVIRONMENT || 'live').trim().toLowerCase();
    const baseUrl = envRaw === 'sandbox' || envRaw === 'test'
      ? 'https://api-m.sandbox.paypal.com'
      : 'https://api-m.paypal.com';

    const authResp = await fetch(`${baseUrl}/v1/oauth2/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${btoa(`${paypalClientId}:${paypalClientSecret}`)}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
    });
    if (!authResp.ok) {
      return { verified: false, provider: 'paypal', reason: 'PayPal OAuth token request failed' };
    }
    const authData: any = await authResp.json();
    const accessToken = authData?.access_token;
    if (!accessToken) {
      return { verified: false, provider: 'paypal', reason: 'Missing PayPal access token' };
    }

    const verifyResp = await fetch(`${baseUrl}/v1/notifications/verify-webhook-signature`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        auth_algo: authAlgo,
        cert_url: certUrl,
        transmission_id: transmissionId,
        transmission_sig: transmissionSig,
        transmission_time: transmissionTime,
        webhook_id: paypalWebhookId,
        webhook_event: parsedBody,
      }),
    });
    if (!verifyResp.ok) {
      return { verified: false, provider: 'paypal', reason: 'PayPal verify API error' };
    }
    const verifyData: any = await verifyResp.json();
    if (verifyData?.verification_status === 'SUCCESS') {
      return { verified: true, provider: 'paypal' };
    }
    return { verified: false, provider: 'paypal', reason: 'Invalid PayPal webhook signature' };
  }

  return {
    verified: false,
    provider: 'unknown',
    reason: 'Missing or invalid webhook signature. Configure PAYMENT_WEBHOOK_SECRET or PAYPAL_WEBHOOK_ID.',
  };
}
