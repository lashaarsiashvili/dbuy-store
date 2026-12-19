import posthog from '../lib/posthog';

export type CookieConsentChoice = 'accepted' | 'rejected';

export const COOKIE_CONSENT_COOKIE_NAME = 'dbuy_cookie_consent';
export const COOKIE_CONSENT_STORAGE_KEY = 'dbuy_cookie_consent';
export const COOKIE_CONSENT_EVENT_NAME = 'dbuy-cookie-consent-changed';
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365; // 1 year

function isValidChoice(value: string | null | undefined): value is CookieConsentChoice {
  return value === 'accepted' || value === 'rejected';
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  try {
    const encodedName = `${encodeURIComponent(name)}=`;
    const parts = document.cookie ? document.cookie.split(';') : [];
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i].trim();
      if (part.indexOf(encodedName) === 0) {
        return decodeURIComponent(part.slice(encodedName.length));
      }
    }
  } catch {
    // Ignore cookie access errors in restricted contexts
  }
  return null;
}

function writeCookie(name: string, value: string, maxAgeSeconds: number): void {
  if (typeof document === 'undefined') return;
  try {
    const secureFlag =
      typeof window !== 'undefined' && window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${encodeURIComponent(name)}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAgeSeconds}; SameSite=Lax${secureFlag}`;
  } catch {
    // Ignore cookie write errors in restricted contexts
  }
}

/**
 * Reads the user's saved optional-cookie preference from first-party cookie
 * (primary) with localStorage fallback.
 */
export function getCookieConsent(): CookieConsentChoice | null {
  if (typeof window === 'undefined') return null;

  const fromCookie = readCookie(COOKIE_CONSENT_COOKIE_NAME);
  if (isValidChoice(fromCookie)) return fromCookie;

  try {
    const fromStorage = window.localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY);
    if (isValidChoice(fromStorage)) return fromStorage;
  } catch {
    // Ignore storage access errors
  }

  return null;
}

/**
 * Applies the user's runtime optional-analytics consent choice cleanly without
 * affecting essential cart, session, PayPal, Google Pay, or Apple Pay cookies,
 * and without altering any existing historical analytics data.
 */
export function applyCookieConsent(choice: CookieConsentChoice): void {
  if (typeof window === 'undefined') return;
  const granted = choice === 'accepted';

  try {
    const win = window as Window & {
      gtag?: (...args: unknown[]) => void;
      clarity?: (...args: unknown[]) => void;
    };

    if (typeof win.gtag === 'function') {
      win.gtag('consent', 'update', {
        analytics_storage: granted ? 'granted' : 'denied',
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
      });
    }

    if (typeof win.clarity === 'function') {
      win.clarity('consent', granted);
    }
  } catch {
    // Non-fatal: never interrupt storefront interactions
  }

  try {
    if (granted) {
      if (typeof posthog.opt_in_capturing === 'function') {
        posthog.opt_in_capturing();
      }
    } else {
      if (typeof posthog.opt_out_capturing === 'function') {
        posthog.opt_out_capturing();
      }
    }
  } catch {
    // Non-fatal: never interrupt storefront interactions
  }
}

/**
 * Persists the user's choice in a first-party cookie (and localStorage mirror)
 * and updates runtime consent signals immediately.
 */
export function saveCookieConsent(choice: CookieConsentChoice): void {
  if (typeof window === 'undefined') return;

  writeCookie(COOKIE_CONSENT_COOKIE_NAME, choice, COOKIE_MAX_AGE_SECONDS);

  try {
    window.localStorage.setItem(COOKIE_CONSENT_STORAGE_KEY, choice);
  } catch {
    // Ignore storage write errors
  }

  applyCookieConsent(choice);

  try {
    window.dispatchEvent(
      new CustomEvent(COOKIE_CONSENT_EVENT_NAME, { detail: { choice } })
    );
  } catch {
    // Ignore event dispatch errors
  }
}
