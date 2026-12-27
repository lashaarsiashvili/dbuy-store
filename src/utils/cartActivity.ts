// Guest & Google Identity tracking utility for the append-only Cart Activity Log.
// Non-blocking: never breaks or slows down the cart UI if analytics calls fail.

const ANON_ID_STORAGE_KEY = 'dbuy_anon_id';
const ANON_ID_COOKIE_NAME = 'dbuy_anon_id';
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365; // 1 year

function generateAnonId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `g_${crypto.randomUUID().replace(/-/g, '')}`;
    }
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(12);
      crypto.getRandomValues(bytes);
      const hex = Array.from(bytes)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      return `g_${hex}`;
    }
  } catch {}
  return `g_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function createAnalyticsEventId(prefix = 'ev'): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}_${crypto.randomUUID()}`;
    }
  } catch {}
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function readCookie(name: string): string {
  if (typeof document === 'undefined' || !document.cookie) return '';
  for (const part of document.cookie.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return '';
      }
    }
  }
  return '';
}

function writeAnonCookie(anonId: string): void {
  if (typeof document === 'undefined') return;
  try {
    const isHttps = typeof window !== 'undefined' && window.location?.protocol === 'https:';
    const secureFlag = isHttps ? '; Secure' : '';
    document.cookie = `${ANON_ID_COOKIE_NAME}=${encodeURIComponent(anonId)}; Path=/; Max-Age=${COOKIE_MAX_AGE_SECONDS}; SameSite=Lax${secureFlag}`;
  } catch {}
}

/**
 * Returns a persistent anonymous visitor ID stored in both localStorage and a cookie.
 */
export function getOrCreateAnonId(): string {
  if (typeof window === 'undefined') return 'server';
  try {
    const fromStorage = (localStorage.getItem(ANON_ID_STORAGE_KEY) || '').trim();
    const fromCookie = readCookie(ANON_ID_COOKIE_NAME).trim();
    const existing = fromStorage || fromCookie;
    if (existing) {
      const cleaned = existing.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
      if (cleaned) {
        if (!fromStorage) {
          try {
            localStorage.setItem(ANON_ID_STORAGE_KEY, cleaned);
          } catch {}
        }
        if (!fromCookie) {
          writeAnonCookie(cleaned);
        }
        return cleaned;
      }
    }
    const created = generateAnonId();
    try {
      localStorage.setItem(ANON_ID_STORAGE_KEY, created);
    } catch {}
    writeAnonCookie(created);
    return created;
  } catch {
    return generateAnonId();
  }
}

/**
 * Resolves the active session token across localStorage keys so iOS Safari / Android Chrome
 * reliably transmit Bearer auth even when partitioned cookies are delayed or blocked.
 */
export function readClientSessionToken(explicitToken?: string | null): string {
  if (typeof explicitToken === 'string' && explicitToken.trim()) {
    return explicitToken.trim();
  }
  if (typeof window === 'undefined') return '';
  try {
    const direct = (localStorage.getItem('dbuy_session_token') || '').trim();
    if (direct) return direct;
    const rawAuth = localStorage.getItem('dbuy_auth_session_v1');
    if (rawAuth) {
      const parsed = JSON.parse(rawAuth);
      const nested = parsed?.user?.sessionToken || parsed?.sessionToken;
      if (typeof nested === 'string' && nested.trim()) return nested.trim();
    }
  } catch {}
  return '';
}

export function sanitizeCartProductImage(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let url = raw.trim();
  if (!url) return '';
  const lower = url.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('vbscript:') || lower.startsWith('data:')) {
    return '';
  }
  url = url.replace(/^https?:\/\/ais-(?:dev|pre)-[^/]+(\/uploads\/)/i, '$1');
  if (url.startsWith('/') || url.startsWith('https://') || url.startsWith('http://')) {
    return url.slice(0, 500);
  }
  return '';
}

export interface TrackCartEventPayload {
  event_type: 'add_to_cart' | 'remove_from_cart';
  product_id: string;
  product_title: string;
  product_image?: string;
  quantity?: number;
  price_usd: number;
  user_id?: string | null;
  user_email?: string | null;
  session_token?: string | null;
}

/**
 * Fires a non-blocking cart event to `/api/analytics/cart-event` with `keepalive: true`.
 * Keeps payload small (<1KB) so iOS Safari / Android Chrome never abort keepalive requests.
 */
export function trackCartEvent(payload: TrackCartEventPayload): void {
  if (typeof window === 'undefined') return;
  try {
    const anon_id = getOrCreateAnonId();
    const product_id = String(payload.product_id || '').trim().slice(0, 160);
    const product_title = String(payload.product_title || 'Product').trim().slice(0, 200);
    if (!product_id) return;

    const quantity = Math.max(1, Math.min(999, Math.round(Number(payload.quantity) || 1)));
    const price_usd = Math.max(0, Number(payload.price_usd) || 0);
    const product_image = sanitizeCartProductImage(payload.product_image);

    const sessionToken = readClientSessionToken(payload.session_token);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    };
    if (sessionToken) {
      headers['Authorization'] = `Bearer ${sessionToken}`;
    }

    const event_id = createAnalyticsEventId('ce');
    const body = JSON.stringify({
      event_id,
      event_type: payload.event_type,
      product_id,
      product_title,
      product_image: product_image || null,
      quantity,
      price_usd,
      anon_id,
      ...(payload.user_id ? { user_id: String(payload.user_id).slice(0, 160) } : {}),
      ...(payload.user_email ? { user_email: String(payload.user_email).trim().toLowerCase().slice(0, 254) } : {}),
    });

    fetch('/api/analytics/cart-event', {
      method: 'POST',
      credentials: 'include',
      keepalive: true,
      headers,
      body,
    })
      .then((res) => {
        if (res.ok) {
          try {
            window.dispatchEvent(new CustomEvent('dbuy-cart-activity-updated'));
          } catch {}
        }
      })
      .catch(() => {
        // Silently ignore analytics errors so cart UX is never affected
      });
  } catch {
    // Never disrupt the cart UI
  }
}

export interface TestCartEventResult {
  httpStatus: number;
  ok: boolean;
  responseJson: any;
  rawText: string;
}

/**
 * Sends a live diagnostic event to `POST /api/analytics/cart-event` and returns the raw HTTP status & JSON.
 */
export async function sendDiagnosticCartEvent(opts: {
  product_id?: string;
  product_title?: string;
  product_image?: string;
  price_usd?: number;
  user_id?: string | null;
  user_email?: string | null;
  session_token?: string | null;
}): Promise<TestCartEventResult> {
  const anon_id = getOrCreateAnonId();
  const sessionToken = readClientSessionToken(opts.session_token);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (sessionToken) {
    headers['Authorization'] = `Bearer ${sessionToken}`;
  }

  const res = await fetch('/api/analytics/cart-event', {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify({
      event_type: 'add_to_cart',
      product_id: String(opts.product_id || 'test-d1-check').slice(0, 160),
      product_title: String(opts.product_title || 'Test Cart Event (D1 Check)').slice(0, 200),
      product_image: sanitizeCartProductImage(opts.product_image) || null,
      quantity: 1,
      price_usd: Math.max(0, Number(opts.price_usd ?? 9.99) || 9.99),
      anon_id,
      ...(opts.user_id ? { user_id: opts.user_id } : {}),
      ...(opts.user_email ? { user_email: opts.user_email } : {}),
    }),
  });

  const rawText = await res.text();
  let responseJson: any = null;
  try {
    responseJson = JSON.parse(rawText);
  } catch {
    responseJson = null;
  }
  return {
    httpStatus: res.status,
    ok: res.ok,
    responseJson,
    rawText,
  };
}

/**
 * Formats an ISO UTC timestamp into Asia/Tbilisi (UTC+4), e.g. `26 Dec 2026, 16:20`.
 */
export function formatTbilisiDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const normalized =
    /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(String(iso).trim())
      ? String(iso).trim().replace(' ', 'T') + 'Z'
      : String(iso).trim();
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return '—';

  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const shifted = new Date(date.getTime() + 4 * 60 * 60_000);
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  const month = months[shifted.getUTCMonth()] || 'Jan';
  const year = shifted.getUTCFullYear();
  const hour = String(shifted.getUTCHours()).padStart(2, '0');
  const minute = String(shifted.getUTCMinutes()).padStart(2, '0');
  return `${day} ${month} ${year}, ${hour}:${minute}`;
}

export function formatShortGuestLabel(anonId: string | null | undefined): string {
  const clean = String(anonId || '').replace(/[^a-zA-Z0-9]/g, '');
  if (!clean) return 'Guest #0000';
  const tail = clean.slice(-4).toLowerCase();
  return `Guest #${tail}`;
}

export function getCountryFlagFromCode(code: string | null | undefined): string {
  const upper = String(code || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(upper) || upper === 'XX' || upper === 'T1') return '🌐';
  const base = 0x1f1e6;
  return String.fromCodePoint(
    base + (upper.charCodeAt(0) - 65),
    base + (upper.charCodeAt(1) - 65)
  );
}

export function getCountryNameFromCode(code: string | null | undefined): string {
  const upper = String(code || '').trim().toUpperCase();
  if (!upper || upper === 'UNKNOWN' || upper === 'XX' || upper === 'T1') return 'Unknown';
  try {
    if (/^[A-Z]{2}$/.test(upper) && typeof Intl !== 'undefined' && (Intl as any).DisplayNames) {
      const label = new (Intl as any).DisplayNames(['en'], { type: 'region' }).of(upper);
      if (label) return label;
    }
  } catch {}
  return upper;
}
