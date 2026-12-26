// Shared Google Merchant API v1 helper for Cloudflare Pages Functions and Express server.ts
// Uses Web Crypto API (RSASSA-PKCS1-v1_5) so it works in both Cloudflare Workers and Node.js 20+.
// STRICT SAFETY: Never alters the production `products` table. Sync state is stored separately
// in `store_kv['merchant_sync_state']` (D1) or local JSON in dev.

export type MerchantSyncStatus = 'idle' | 'synced' | 'error';

export interface MerchantSyncRecord {
  productId: string;
  merchant_sync_status: MerchantSyncStatus;
  merchant_last_synced_at: string | null;
  merchant_last_error: string | null;
  offer_id?: string;
  amount_micros?: string;
  currency_code?: 'USD';
}

export interface MerchantProductInput {
  id?: string | number;
  title?: string;
  title_en?: string;
  titleEn?: string;
  name?: string;
  description?: string;
  description_en?: string;
  descriptionEn?: string;
  descriptionKa?: string;
  description_ka?: string;
  link?: string;
  customSlug?: string;
  custom_slug?: string;
  slug?: string;
  image_link?: string;
  imageLink?: string;
  image?: string;
  imageUrl?: string;
  image_path?: string;
  images?: string[] | string;
  stock?: number | string;
  availability?: string;
  inStock?: boolean;
  brand?: string;
  specs?: string[];
  metadata?: Record<string, any>;
  price?: number | string;
  priceUsd?: number | string;
  price_usd?: number | string;
  currencyCode?: string;
}

export interface MerchantProductPayload {
  offerId: string;
  contentLanguage: 'en';
  feedLabel: 'US';
  productAttributes: {
    title: string;
    description: string;
    link: string;
    imageLink: string;
    availability: 'in_stock' | 'out_of_stock';
    condition: 'new';
    brand: string;
    identifierExists: false;
    price: {
      amountMicros: string;
      currencyCode: 'USD';
    };
  };
}

export interface MerchantEnvConfig {
  accountId: string;
  dataSource: string;
  authMode: 'service_account' | 'oauth2_refresh' | 'none';
  serviceAccountEmail?: string;
  serviceAccountPrivateKey?: string;
  oauthClientId?: string;
  oauthClientSecret?: string;
  oauthRefreshToken?: string;
  missingEnvVars: string[];
  configured: boolean;
}

export interface MerchantPushResult {
  success: boolean;
  status: number;
  productId: string;
  offerId?: string;
  code?: string;
  error?: string;
  details?: any;
  merchant_sync_status: MerchantSyncStatus;
  merchant_last_synced_at: string | null;
  merchant_last_error: string | null;
  merchantProductName?: string;
  payload?: MerchantProductPayload;
}

export const MERCHANT_API_SCOPE = 'https://www.googleapis.com/auth/content';
export const MERCHANT_SYNC_KV_KEY = 'merchant_sync_state';
export const CANONICAL_STORE_ORIGIN = 'https://www.dbuystore.com';

const DISALLOWED_IMAGE_HOSTS = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|.*\.local)$/i;
const CONTAINER_HOST_PATTERN = /^ais-(dev|pre)-/i;

function isPrivateIpHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().trim();
  if (h === '169.254.169.254' || h === 'metadata.google.internal') return true;
  if (/^10\./.test(h)) return true;
  if (/^192\.168\./.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(h)) return true;
  return false;
}

export function cleanSingleLineText(raw: unknown, maxLength?: number): string {
  if (raw === null || raw === undefined) return '';
  let text = String(raw)
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, ' ')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_m, code) => {
      const n = Number(code);
      return Number.isFinite(n) && n >= 32 && n <= 0x10ffff ? String.fromCodePoint(n) : ' ';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const n = parseInt(hex, 16);
      return Number.isFinite(n) && n >= 32 && n <= 0x10ffff ? String.fromCodePoint(n) : ' ';
    })
    .replace(/[\u0000-\u001F\u007F\u2028\u2029\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (maxLength && maxLength > 0 && text.length > maxLength) {
    const sliced = text.slice(0, maxLength);
    const lastSpace = sliced.lastIndexOf(' ');
    text = (lastSpace > Math.floor(maxLength * 0.7) ? sliced.slice(0, lastSpace) : sliced)
      .replace(/[.,;:\s-]+$/, '')
      .trim();
  }
  return text;
}

function generateLegacySlug(text: string): string {
  if (!text) return '';
  return String(text)
    .toLowerCase()
    .trim()
    .replace(/[^\w\s\u10A0-\u10FF-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function parseImagesList(raw: unknown): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item || '').trim()).filter(Boolean);
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((item) => String(item || '').trim()).filter(Boolean);
        }
      } catch {
        // fallback below
      }
    }
    return [trimmed];
  }
  return [];
}

export function resolveMerchantProductLink(product: MerchantProductInput): string {
  const explicitLink = String(product.link || '').trim();
  if (explicitLink) {
    try {
      const parsed = new URL(explicitLink);
      if (
        parsed.protocol === 'https:' &&
        (parsed.hostname === 'www.dbuystore.com' || parsed.hostname === 'dbuystore.com')
      ) {
        parsed.hostname = 'www.dbuystore.com';
        return parsed.toString();
      }
    } catch {
      // fall through to canonical generation
    }
  }

  const id = String(product.id || '').trim();
  if (!id) return '';
  const storedSlugCandidates = [product.custom_slug, product.customSlug, product.slug];
  let slug = '';
  for (const cand of storedSlugCandidates) {
    const val = String(cand || '').trim();
    if (val && val !== id) {
      slug = val;
      break;
    }
  }
  if (!slug) {
    const rawTitle = cleanSingleLineText(product.title_en || product.titleEn || product.title || product.name || '');
    slug = generateLegacySlug(rawTitle);
  }
  if (slug) {
    return `${CANONICAL_STORE_ORIGIN}/product/${encodeURIComponent(id)}/${encodeURIComponent(slug)}`;
  }
  return `${CANONICAL_STORE_ORIGIN}/product/${encodeURIComponent(id)}`;
}

export function resolveMerchantImageLink(product: MerchantProductInput): string {
  const candidates = [
    product.image_link,
    product.imageLink,
    product.image,
    product.imageUrl,
    product.image_path,
    ...parseImagesList(product.images),
  ];

  for (const raw of candidates) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (
      lower.startsWith('data:') ||
      lower.startsWith('blob:') ||
      lower.startsWith('file:') ||
      lower.startsWith('javascript:')
    ) {
      continue;
    }

    let absolute = '';
    if (trimmed.startsWith('https://')) {
      absolute = trimmed;
    } else if (trimmed.startsWith('http://')) {
      absolute = trimmed.replace(/^http:\/\//i, 'https://');
    } else {
      const cleanPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
      absolute = `${CANONICAL_STORE_ORIGIN}${cleanPath}`;
    }

    try {
      const parsed = new URL(absolute);
      if (parsed.protocol !== 'https:') continue;
      if (DISALLOWED_IMAGE_HOSTS.test(parsed.hostname)) continue;
      if (CONTAINER_HOST_PATTERN.test(parsed.hostname)) continue;
      if (isPrivateIpHostname(parsed.hostname)) continue;
      return parsed.toString();
    } catch {
      continue;
    }
  }

  return '';
}

export function resolveMerchantBrand(product: MerchantProductInput): string {
  const explicit = cleanSingleLineText(product.brand || product.metadata?.brand || '', 70);
  if (explicit) return explicit;
  if (Array.isArray(product.specs)) {
    for (const s of product.specs) {
      const match = String(s || '').match(/^brand\s*:\s*(.+)$/i);
      if (match && match[1].trim()) {
        return cleanSingleLineText(match[1], 70) || 'DBUY Store';
      }
    }
  }
  return 'DBUY Store';
}

export function toUsdAmountMicros(priceUsd: unknown): string | null {
  const num = Number(priceUsd);
  if (!Number.isFinite(num) || num <= 0) return null;
  const micros = Math.round(num * 1_000_000);
  if (!Number.isFinite(micros) || micros <= 0) return null;
  return String(micros);
}

export function buildMerchantProductInputPayload(
  product: MerchantProductInput
):
  | { ok: true; payload: MerchantProductPayload; priceUsd: number }
  | { ok: false; code: string; error: string; field?: string } {
  if (!product || typeof product !== 'object') {
    return {
      ok: false,
      code: 'INVALID_PRODUCT',
      error: 'Product payload is missing or invalid.',
    };
  }

  const offerId = String(product.id ?? '').trim();
  if (!offerId) {
    return {
      ok: false,
      code: 'MISSING_PRODUCT_ID',
      field: 'id',
      error: 'Product id (offerId) is required.',
    };
  }

  const title = cleanSingleLineText(
    product.title_en || product.titleEn || product.title || product.name || '',
    150
  );
  if (!title) {
    return {
      ok: false,
      code: 'MISSING_TITLE',
      field: 'title',
      error: 'Product title is required for Google Merchant Center.',
    };
  }

  const rawDesc =
    product.description_en ||
    product.descriptionEn ||
    product.description ||
    product.descriptionKa ||
    product.description_ka ||
    title;
  const description = cleanSingleLineText(rawDesc, 5000) || title;

  const link = resolveMerchantProductLink(product);
  if (!link) {
    return {
      ok: false,
      code: 'INVALID_LINK',
      field: 'link',
      error: 'A valid https://www.dbuystore.com/... product link is required.',
    };
  }

  const imageLink = resolveMerchantImageLink(product);
  if (!imageLink) {
    return {
      ok: false,
      code: 'INVALID_IMAGE_LINK',
      field: 'image_link',
      error:
        'A public HTTPS product image URL is required (data:, blob:, localhost, and preview URLs are rejected).',
    };
  }

  const priceCandidates = [product.priceUsd, product.price_usd, product.price];
  let priceUsd = NaN;
  for (const candidate of priceCandidates) {
    if (candidate === null || candidate === undefined || String(candidate).trim() === '') continue;
    const parsed = Number(candidate);
    if (Number.isFinite(parsed) && parsed > 0) {
      priceUsd = parsed;
      break;
    }
  }
  const amountMicros = toUsdAmountMicros(priceUsd);
  if (!amountMicros || !Number.isFinite(priceUsd) || priceUsd <= 0) {
    return {
      ok: false,
      code: 'INVALID_PRICE',
      field: 'price',
      error: 'A valid positive USD price is required to sync to Google Merchant Center.',
    };
  }

  const stockNum = Number(product.stock);
  const availability: 'in_stock' | 'out_of_stock' =
    Number.isFinite(stockNum) && stockNum > 0 ? 'in_stock' : 'out_of_stock';

  const brand = resolveMerchantBrand(product) || 'DBUY Store';

  return {
    ok: true,
    priceUsd,
    payload: {
      offerId,
      contentLanguage: 'en',
      feedLabel: 'US',
      productAttributes: {
        title,
        description,
        link,
        imageLink,
        availability,
        condition: 'new',
        brand,
        identifierExists: false,
        price: {
          amountMicros,
          currencyCode: 'USD',
        },
      },
    },
  };
}

function normalizeDataSourceName(accountId: string, rawDataSource: string): string {
  const clean = rawDataSource.trim();
  if (!clean) return '';
  if (/^accounts\/[^/]+\/dataSources\/[^/]+$/i.test(clean)) {
    return clean;
  }
  const stripped = clean.replace(/^dataSources\//i, '').replace(/^\/+/, '');
  if (accountId && stripped) {
    return `accounts/${accountId}/dataSources/${stripped}`;
  }
  return '';
}

function parseServiceAccountCredentials(env: Record<string, any>): {
  clientEmail?: string;
  privateKey?: string;
} {
  const rawJson = String(env?.GOOGLE_MERCHANT_SERVICE_ACCOUNT_JSON || '').trim();
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson);
      if (parsed && typeof parsed.client_email === 'string' && typeof parsed.private_key === 'string') {
        return {
          clientEmail: parsed.client_email.trim(),
          privateKey: parsed.private_key.replace(/\\n/g, '\n').trim(),
        };
      }
    } catch {
      // Allow fallback to split env vars
    }
  }

  const email = String(env?.GOOGLE_MERCHANT_SERVICE_ACCOUNT_EMAIL || '').trim();
  const key = String(env?.GOOGLE_MERCHANT_SERVICE_ACCOUNT_PRIVATE_KEY || '')
    .replace(/\\n/g, '\n')
    .trim();
  if (email && key) {
    return { clientEmail: email, privateKey: key };
  }
  return {};
}

export function getMerchantConfig(env: Record<string, any> = {}): MerchantEnvConfig {
  const accountId = String(env?.GOOGLE_MERCHANT_ACCOUNT_ID || '').trim().replace(/^accounts\//i, '');
  const rawDataSource = String(env?.GOOGLE_MERCHANT_DATA_SOURCE || '').trim();
  const dataSource = normalizeDataSourceName(accountId, rawDataSource);

  const sa = parseServiceAccountCredentials(env);
  const oauthClientId = String(env?.GOOGLE_MERCHANT_CLIENT_ID || '').trim();
  const oauthClientSecret = String(env?.GOOGLE_MERCHANT_CLIENT_SECRET || '').trim();
  const oauthRefreshToken = String(env?.GOOGLE_MERCHANT_REFRESH_TOKEN || '').trim();

  let authMode: 'service_account' | 'oauth2_refresh' | 'none' = 'none';
  if (sa.clientEmail && sa.privateKey) {
    authMode = 'service_account';
  } else if (oauthClientId && oauthClientSecret && oauthRefreshToken) {
    authMode = 'oauth2_refresh';
  }

  const missingEnvVars: string[] = [];
  if (!accountId) missingEnvVars.push('GOOGLE_MERCHANT_ACCOUNT_ID');
  if (!dataSource) missingEnvVars.push('GOOGLE_MERCHANT_DATA_SOURCE');
  if (authMode === 'none') {
    missingEnvVars.push(
      'GOOGLE_MERCHANT_SERVICE_ACCOUNT_JSON (or GOOGLE_MERCHANT_CLIENT_ID + GOOGLE_MERCHANT_CLIENT_SECRET + GOOGLE_MERCHANT_REFRESH_TOKEN)'
    );
  }

  return {
    accountId,
    dataSource,
    authMode,
    serviceAccountEmail: sa.clientEmail,
    serviceAccountPrivateKey: sa.privateKey,
    oauthClientId,
    oauthClientSecret,
    oauthRefreshToken,
    missingEnvVars,
    configured: Boolean(accountId && dataSource && authMode !== 'none'),
  };
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function stringToBase64Url(input: string): string {
  return bytesToBase64Url(new TextEncoder().encode(input));
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const clean = pem
    .replace(/-----BEGIN [A-Z ]+-----/g, '')
    .replace(/-----END [A-Z ]+-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

let cachedAccessToken: {
  token: string;
  expiresAt: number;
  fingerprint: string;
} | null = null;

function sanitizeErrorMessage(raw: unknown): string {
  return String(raw || 'Unknown Google Merchant Center error')
    .replace(/ya29\.[A-Za-z0-9._-]+/g, '[redacted-token]')
    .replace(/1\/\/[A-Za-z0-9._-]+/g, '[redacted-refresh-token]')
    .replace(/-----BEGIN[^-]+-----[\s\S]*?-----END[^-]+-----/g, '[redacted-key]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 600);
}

async function fetchServiceAccountAccessToken(
  clientEmail: string,
  privateKeyPem: string
): Promise<{ token: string; expiresIn: number }> {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', typ: 'JWT' };
  const claim = {
    iss: clientEmail,
    scope: MERCHANT_API_SCOPE,
    aud: 'https://oauth2.googleapis.com/token',
    iat: nowSec,
    exp: nowSec + 3600,
  };

  const signingInput = `${stringToBase64Url(JSON.stringify(header))}.${stringToBase64Url(
    JSON.stringify(claim)
  )}`;

  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(privateKeyPem),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signatureBuffer = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    new TextEncoder().encode(signingInput)
  );
  const assertion = `${signingInput}.${bytesToBase64Url(new Uint8Array(signatureBuffer))}`;

  const body = new URLSearchParams();
  body.set('grant_type', 'urn:ietf:params:oauth:grant-type:jwt-bearer');
  body.set('assertion', assertion);

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data?.access_token) {
    throw new Error(
      sanitizeErrorMessage(
        data?.error_description || data?.error || `Service account token exchange failed (HTTP ${res.status})`
      )
    );
  }
  return {
    token: String(data.access_token),
    expiresIn: Math.max(60, Number(data.expires_in) || 3600),
  };
}

async function fetchOAuth2RefreshAccessToken(
  clientId: string,
  clientSecret: string,
  refreshToken: string
): Promise<{ token: string; expiresIn: number }> {
  const body = new URLSearchParams();
  body.set('client_id', clientId);
  body.set('client_secret', clientSecret);
  body.set('refresh_token', refreshToken);
  body.set('grant_type', 'refresh_token');

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || !data?.access_token) {
    throw new Error(
      sanitizeErrorMessage(
        data?.error_description || data?.error || `OAuth2 token refresh failed (HTTP ${res.status})`
      )
    );
  }
  return {
    token: String(data.access_token),
    expiresIn: Math.max(60, Number(data.expires_in) || 3600),
  };
}

export async function getGoogleMerchantAccessToken(
  config: MerchantEnvConfig,
  forceRefresh = false
): Promise<string> {
  const fingerprint = `${config.authMode}:${config.accountId}:${config.serviceAccountEmail || config.oauthClientId || ''}`;
  if (
    !forceRefresh &&
    cachedAccessToken &&
    cachedAccessToken.fingerprint === fingerprint &&
    cachedAccessToken.expiresAt - Date.now() > 60_000
  ) {
    return cachedAccessToken.token;
  }

  let result: { token: string; expiresIn: number };
  if (config.authMode === 'service_account' && config.serviceAccountEmail && config.serviceAccountPrivateKey) {
    result = await fetchServiceAccountAccessToken(
      config.serviceAccountEmail,
      config.serviceAccountPrivateKey
    );
  } else if (
    config.authMode === 'oauth2_refresh' &&
    config.oauthClientId &&
    config.oauthClientSecret &&
    config.oauthRefreshToken
  ) {
    result = await fetchOAuth2RefreshAccessToken(
      config.oauthClientId,
      config.oauthClientSecret,
      config.oauthRefreshToken
    );
  } else {
    throw new Error('Google Merchant API credentials are not configured on the server.');
  }

  cachedAccessToken = {
    token: result.token,
    expiresAt: Date.now() + result.expiresIn * 1000,
    fingerprint,
  };
  return result.token;
}

export async function pushProductToGoogleMerchant(
  product: MerchantProductInput,
  env: Record<string, any> = {}
): Promise<MerchantPushResult> {
  const built = buildMerchantProductInputPayload(product);
  const fallbackProductId = String(product?.id ?? '').trim();

  if (!built.ok || !('payload' in built)) {
    const errBranch = built as { ok: false; code: string; error: string; field?: string };
    return {
      success: false,
      status: 400,
      productId: fallbackProductId,
      code: errBranch.code,
      error: errBranch.error,
      details: errBranch.field ? { field: errBranch.field } : undefined,
      merchant_sync_status: 'error',
      merchant_last_synced_at: null,
      merchant_last_error: errBranch.error,
    };
  }

  const { payload } = built;
  const config = getMerchantConfig(env);
  if (!config.configured) {
    const msg = `Google Merchant API is not configured on the server. Missing: ${config.missingEnvVars.join(', ')}.`;
    return {
      success: false,
      status: 503,
      productId: payload.offerId,
      offerId: payload.offerId,
      code: 'MERCHANT_NOT_CONFIGURED',
      error: msg,
      details: { missingEnvVars: config.missingEnvVars },
      merchant_sync_status: 'error',
      merchant_last_synced_at: null,
      merchant_last_error: msg,
      payload,
    };
  }

  const endpoint = `https://merchantapi.googleapis.com/products/v1/accounts/${encodeURIComponent(
    config.accountId
  )}/productInputs:insert?dataSource=${encodeURIComponent(config.dataSource)}`;

  let accessToken: string;
  try {
    accessToken = await getGoogleMerchantAccessToken(config, false);
  } catch (authErr: any) {
    const msg = sanitizeErrorMessage(
      authErr?.message || 'Failed to obtain Google Merchant API access token.'
    );
    return {
      success: false,
      status: 502,
      productId: payload.offerId,
      offerId: payload.offerId,
      code: 'MERCHANT_AUTH_FAILED',
      error: `Google OAuth token error: ${msg}`,
      merchant_sync_status: 'error',
      merchant_last_synced_at: null,
      merchant_last_error: `Google OAuth token error: ${msg}`,
      payload,
    };
  }

  const sendInsert = async (token: string) =>
    fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });

  try {
    let response = await sendInsert(accessToken);
    if (response.status === 401) {
      // Force one token refresh on 401 expired/revoked cached token
      accessToken = await getGoogleMerchantAccessToken(config, true);
      response = await sendInsert(accessToken);
    }

    const responseText = await response.text();
    let responseJson: any = null;
    try {
      responseJson = responseText ? JSON.parse(responseText) : null;
    } catch {
      responseJson = null;
    }

    if (!response.ok) {
      const apiErrMsg = sanitizeErrorMessage(
        responseJson?.error?.message ||
          responseJson?.message ||
          responseText ||
          `Google Merchant API returned HTTP ${response.status}`
      );
      const apiCode = String(responseJson?.error?.status || responseJson?.error?.code || 'MERCHANT_API_ERROR');
      return {
        success: false,
        status: response.status >= 400 && response.status < 600 ? response.status : 502,
        productId: payload.offerId,
        offerId: payload.offerId,
        code: apiCode,
        error: apiErrMsg,
        details: responseJson?.error?.details || undefined,
        merchant_sync_status: 'error',
        merchant_last_synced_at: null,
        merchant_last_error: apiErrMsg,
        payload,
      };
    }

    const syncedAt = new Date().toISOString();
    return {
      success: true,
      status: 200,
      productId: payload.offerId,
      offerId: payload.offerId,
      merchantProductName: typeof responseJson?.name === 'string' ? responseJson.name : undefined,
      merchant_sync_status: 'synced',
      merchant_last_synced_at: syncedAt,
      merchant_last_error: null,
      payload,
    };
  } catch (err: any) {
    const msg = sanitizeErrorMessage(
      err?.message || 'Network error communicating with Google Merchant API.'
    );
    return {
      success: false,
      status: 502,
      productId: payload.offerId,
      offerId: payload.offerId,
      code: 'MERCHANT_NETWORK_ERROR',
      error: msg,
      merchant_sync_status: 'error',
      merchant_last_synced_at: null,
      merchant_last_error: msg,
      payload,
    };
  }
}

export async function loadMerchantSyncStateMapFromD1(
  db: any
): Promise<Record<string, MerchantSyncRecord>> {
  if (!db || typeof db.prepare !== 'function') return {};
  try {
    const row = await db
      .prepare('SELECT value FROM store_kv WHERE key = ? LIMIT 1')
      .bind(MERCHANT_SYNC_KV_KEY)
      .first();
    if (!row?.value) return {};
    const parsed = typeof row.value === 'string' ? JSON.parse(row.value) : row.value;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, MerchantSyncRecord>;
    }
  } catch {
    // Non-blocking: store_kv might not exist in empty local setups
  }
  return {};
}

export async function saveMerchantSyncStateEntryToD1(
  db: any,
  entry: MerchantSyncRecord
): Promise<void> {
  if (!db || typeof db.prepare !== 'function' || !entry.productId) return;
  try {
    await db.exec(
      `CREATE TABLE IF NOT EXISTS store_kv (
        key TEXT PRIMARY KEY,
        value TEXT,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`
    );
    const existing = await loadMerchantSyncStateMapFromD1(db);
    existing[entry.productId] = {
      ...existing[entry.productId],
      ...entry,
    };
    await db
      .prepare(
        `INSERT INTO store_kv (key, value, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
      )
      .bind(MERCHANT_SYNC_KV_KEY, JSON.stringify(existing), new Date().toISOString())
      .run();
  } catch {
    // Non-blocking — never fail admin flows if KV write encounters an error
  }
}
