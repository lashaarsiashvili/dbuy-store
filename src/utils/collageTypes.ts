import { Product } from '../types';

export type CollageLayoutStyle =
  | 'hero-pedestal'
  | 'diagonal-action'
  | 'split-bundle'
  | 'spotlight-grid';

export interface CollageCardLayout {
  productId: string;
  role: 'hero' | 'companion' | 'tile';
  cardTitle: string;
  cardSubtitle: string;
  badgeText: string;
  ctaText: string;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  zIndex: number;
}

export interface HomepageCollage {
  id: string;
  title: string;
  heroTitle: string;
  heroSubtitle: string;
  promoBadge: string;
  promoTitle: string;
  promoCode: string;
  ctaText: string;
  spotlightTitle: string;
  layoutStyle: CollageLayoutStyle;
  cards: CollageCardLayout[];
  selectedProductIds: string[];
  themeAccent?: string;
  isActive?: boolean;
  is_active?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CompositionStyleOption {
  id: CollageLayoutStyle;
  label: string;
  shortLabel: string;
  description: string;
  recommendedCount: string;
}

export const COMPOSITION_STYLES: CompositionStyleOption[] = [
  {
    id: 'hero-pedestal',
    label: 'Hero Pedestal Showcase',
    shortLabel: 'Hero Pedestal',
    description: 'Featured product large in the foreground with companion items elevated on dark crimson podiums behind it.',
    recommendedCount: '3–5 items',
  },
  {
    id: 'diagonal-action',
    label: 'Diagonal Action Collage',
    shortLabel: 'Diagonal Action',
    description: 'Overlapping tilted product cards with crisp white and cyan outlines, discount badges, and kinetic accent lines.',
    recommendedCount: '2–5 items',
  },
  {
    id: 'split-bundle',
    label: 'Split Bundle Comparison',
    shortLabel: 'Split Bundle',
    description: 'Balanced side-by-side Complete Setup layout with individual pricing and combined bundle savings callout.',
    recommendedCount: '2–4 items',
  },
  {
    id: 'spotlight-grid',
    label: '2x2 / 3x2 Spotlight Grid',
    shortLabel: 'Spotlight Grid',
    description: 'Clean crimson mega-deals tile composition with crisp borders, product titles, and individual discount tags.',
    recommendedCount: '4–6 items',
  },
];

export function normalizeCollageStyle(raw: unknown): CollageLayoutStyle {
  const value = String(raw || '').trim().toLowerCase();
  if (value === 'hero-pedestal' || value.includes('pedestal') || value.includes('podium')) {
    return 'hero-pedestal';
  }
  if (value === 'diagonal-action' || value.includes('diagonal') || value.includes('action')) {
    return 'diagonal-action';
  }
  if (value === 'split-bundle' || value.includes('split') || value.includes('bundle')) {
    return 'split-bundle';
  }
  if (
    value === 'spotlight-grid' ||
    value.includes('spotlight') ||
    value.includes('grid') ||
    value.includes('2x2') ||
    value.includes('3x2') ||
    value.includes('5-column')
  ) {
    return 'spotlight-grid';
  }
  return 'hero-pedestal';
}

export function getStyleLabel(style: unknown): string {
  const normalized = normalizeCollageStyle(style);
  return COMPOSITION_STYLES.find((s) => s.id === normalized)?.label || 'Hero Pedestal Showcase';
}

/**
 * Resolves ONLY real stored product image URLs. Never injects placeholders or fallback images.
 */
export function getRealProductImage(product: Product | null | undefined): string {
  if (!product) return '';
  const direct = typeof product.image === 'string' ? product.image.trim() : '';
  if (direct && !/placeholder|no-image|dummy/i.test(direct)) return direct;
  if (Array.isArray(product.images)) {
    for (const img of product.images) {
      if (typeof img === 'string' && img.trim() && !/placeholder|no-image|dummy/i.test(img)) {
        return img.trim();
      }
    }
  }
  return '';
}

export function getProductTitle(product: Product | null | undefined): string {
  if (!product) return '';
  return String(product.title || product.title_en || product.name || '').trim();
}

export function getProductPricing(product: Product | null | undefined): {
  price: number;
  originalPrice: number | null;
  savings: number;
  discountPercent: number;
} {
  const price = Math.max(0, Number(product?.price) || 0);
  const candidateOrig = Number(
    product?.originalPrice ?? product?.origPrice ?? product?.original_price ?? 0
  );
  const originalPrice =
    Number.isFinite(candidateOrig) && candidateOrig > price + 0.01 ? candidateOrig : null;
  const savings = originalPrice ? Math.round((originalPrice - price) * 100) / 100 : 0;
  const discountPercent =
    originalPrice && originalPrice > 0
      ? Math.round(((originalPrice - price) / originalPrice) * 100)
      : 0;
  return { price, originalPrice, savings, discountPercent };
}

export function computeBundlePricing(products: Product[]): {
  totalPrice: number;
  totalOriginalPrice: number;
  totalSavings: number;
  combinedDiscountPercent: number;
} {
  let totalPrice = 0;
  let totalOriginalPrice = 0;
  for (const p of products) {
    const { price, originalPrice } = getProductPricing(p);
    totalPrice += price;
    totalOriginalPrice += originalPrice ?? price;
  }
  const totalSavings = Math.max(0, Math.round((totalOriginalPrice - totalPrice) * 100) / 100);
  const combinedDiscountPercent =
    totalSavings > 0 && totalOriginalPrice > 0
      ? Math.round((totalSavings / totalOriginalPrice) * 100)
      : 0;
  return {
    totalPrice: Math.round(totalPrice * 100) / 100,
    totalOriginalPrice: Math.round(totalOriginalPrice * 100) / 100,
    totalSavings,
    combinedDiscountPercent,
  };
}

export interface SafeJsonResult<T = any> {
  ok: boolean;
  status: number;
  data: T | null;
  raw: string;
  error: string | null;
}

/**
 * Safely fetches an endpoint by reading `await res.text()` first, checking `res.ok`,
 * and parsing JSON only when `raw` is non-empty and valid JSON.
 * Never throws `Unexpected end of JSON input`.
 */
export async function safeFetchJson<T = any>(
  url: string,
  init: RequestInit = {}
): Promise<SafeJsonResult<T>> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      credentials: init.credentials ?? 'include',
    });
  } catch (networkErr: any) {
    return {
      ok: false,
      status: 0,
      data: null,
      raw: '',
      error: networkErr?.message || 'Network request failed. Check your connection and try again.',
    };
  }

  let raw = '';
  try {
    raw = await res.text();
  } catch {
    return {
      ok: false,
      status: res.status,
      data: null,
      raw: '',
      error: `HTTP ${res.status}: Unable to read response body.`,
    };
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      ok: false,
      status: res.status,
      data: null,
      raw: '',
      error: `HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ''}: Server returned an empty response body.`,
    };
  }

  let parsed: any = null;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    const snippet = trimmed.replace(/\s+/g, ' ').slice(0, 180);
    const isHtml = /^<!doctype html|^<html/i.test(trimmed);
    return {
      ok: false,
      status: res.status,
      data: null,
      raw: trimmed,
      error: isHtml
        ? `HTTP ${res.status}: Endpoint returned HTML instead of JSON. Verify the Cloudflare Pages Function route is deployed.`
        : `HTTP ${res.status}: Server returned non-JSON response (${snippet}).`,
    };
  }

  if (!res.ok) {
    const serverMsg =
      (parsed && typeof parsed === 'object' && (parsed.error || parsed.message)) ||
      res.statusText ||
      'Request failed';
    return {
      ok: false,
      status: res.status,
      data: parsed,
      raw: trimmed,
      error: `HTTP ${res.status}: ${String(serverMsg)}`,
    };
  }

  return {
    ok: true,
    status: res.status,
    data: parsed as T,
    raw: trimmed,
    error: null,
  };
}
