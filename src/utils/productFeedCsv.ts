import type { Product } from '../types';
import {
  CANONICAL_ORIGIN,
  getCanonicalProductUrl,
  resolveProductBrand,
  stripHtmlAndCollapse,
  toAbsoluteImageUrl,
} from './seo';
import { parseImages } from './productParsing';

export const PRODUCT_FEED_HEADERS = [
  'id',
  'title',
  'description',
  'link',
  'image_link',
  'availability',
  'price',
  'condition',
  'brand',
] as const;

export const DEFAULT_FEED_CURRENCY = 'USD';
export const DEFAULT_FEED_GEL_RATE = 2.73;

export interface ProductFeedOptions {
  /** Exchange rate used only if currency is explicitly set to 'GEL' (unused for USD exports). */
  gelRate?: number;
  /** Currency code appended to decimal price (defaults to 'USD'). */
  currency?: string;
  /** Whether to filter out inactive/draft/fake products (defaults to true). */
  onlyActive?: boolean;
  /** Optional predicate to filter fake studio products without creating circular imports. */
  isFakeProduct?: (p: Partial<Product> | Record<string, any>) => boolean;
}

export interface ProductFeedResult {
  csv: string;
  exportedCount: number;
  skippedCount: number;
}

function defaultIsFakeProduct(product: Partial<Product> | Record<string, any> | null | undefined): boolean {
  if (!product || !product.id) return true;
  const id = String(product.id).trim().toLowerCase();
  if (id.startsWith('prod-ref-') || id.startsWith('ref-')) return true;
  const img = String(product.image || '').trim().toLowerCase();
  if (img.includes('/uploads/ref-')) return true;
  return false;
}

export function isProductFeedEligible(
  p: any,
  isFakeProduct: (p: any) => boolean = defaultIsFakeProduct
): boolean {
  if (!p || !p.id || isFakeProduct(p)) return false;
  const status = String(p.status || '').toLowerCase().trim();
  if (
    status === 'draft' ||
    status === 'inactive' ||
    status === 'archived' ||
    status === 'deleted' ||
    status === 'hidden'
  ) {
    return false;
  }
  if (
    p.is_active === 0 ||
    p.is_active === false ||
    p.isActive === false ||
    p.is_published === 0 ||
    p.is_published === false ||
    p.published === 0 ||
    p.published === false
  ) {
    return false;
  }
  return true;
}

/**
 * Escapes a single CSV field per RFC 4180 (UTF-8 safe).
 * Wraps the value in double quotes when it contains commas, quotes, or newlines.
 */
export function escapeCsvField(value: unknown): string {
  const str = value === undefined || value === null ? '' : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

const DISALLOWED_IMAGE_HOSTS = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|.*\.local)$/i;
const CONTAINER_HOST_PATTERN = /^ais-(dev|pre)-/i;

/**
 * Resolves a product's primary image to a full, public HTTPS URL.
 * Rejects local, blob, data, file, and preview-container URLs.
 */
export function resolvePublicImageLink(product: Partial<Product> | Record<string, any>): string {
  const p = product as Record<string, any>;
  const candidates = [
    ...(p.image ? [String(p.image)] : []),
    ...parseImages(p.images),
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

    const absolute = toAbsoluteImageUrl(trimmed);
    if (!absolute || !/^https:\/\//i.test(absolute)) continue;

    try {
      const parsed = new URL(absolute);
      if (parsed.protocol !== 'https:') continue;
      if (DISALLOWED_IMAGE_HOSTS.test(parsed.hostname)) continue;
      if (CONTAINER_HOST_PATTERN.test(parsed.hostname)) continue;
      return parsed.toString();
    } catch {
      continue;
    }
  }

  return '';
}

/**
 * Resolves stock status strictly to 'in_stock' or 'out_of_stock'.
 */
export function resolveAvailability(product: Partial<Product> | Record<string, any>): 'in_stock' | 'out_of_stock' {
  const p = product as Record<string, any>;
  const explicitAvailability = String(p.availability || '').toLowerCase().trim();
  if (explicitAvailability === 'out_of_stock' || p.inStock === false) {
    return 'out_of_stock';
  }
  if (p.stock !== undefined && p.stock !== null && String(p.stock).trim() !== '') {
    const stockNum = Number(p.stock);
    if (Number.isFinite(stockNum) && stockNum <= 0) {
      return 'out_of_stock';
    }
  }
  return 'in_stock';
}

/**
 * Resolves the canonical USD price from a product record.
 * Picks the first positive finite numeric value among priceUsd, price_usd, and price.
 */
export function resolveCanonicalUsdPrice(
  product: Partial<Product> | Record<string, any> | null | undefined
): number | null {
  if (!product || typeof product !== 'object') return null;
  const p = product as Record<string, any>;
  for (const candidate of [p.priceUsd, p.price_usd, p.price]) {
    if (candidate === null || candidate === undefined || String(candidate).trim() === '') {
      continue;
    }
    const parsed = Number(candidate);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return null;
}

/**
 * Produces clean, single-line UTF-8 text suitable for Google Merchant Center CSV feeds.
 */
export function cleanFeedText(raw: unknown): string {
  const collapsed = stripHtmlAndCollapse(raw === null || raw === undefined ? '' : String(raw));
  return collapsed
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
}

/**
 * Formats product price as a decimal number with currency code (e.g., "48.00 USD").
 * Defaults strictly to USD using the product's canonical USD price (no GEL conversion).
 * Only converts to GEL if a caller explicitly passes currency = 'GEL'.
 */
export function formatFeedPrice(
  rawPrice: unknown,
  gelRate: number = DEFAULT_FEED_GEL_RATE,
  currency: string = DEFAULT_FEED_CURRENCY
): string {
  const priceNum = Number(rawPrice);
  if (!Number.isFinite(priceNum) || priceNum <= 0) return '';
  const code = String(currency || DEFAULT_FEED_CURRENCY).trim().toUpperCase() || DEFAULT_FEED_CURRENCY;
  if (code === 'GEL') {
    const rate = Number.isFinite(gelRate) && gelRate > 0 ? gelRate : DEFAULT_FEED_GEL_RATE;
    const converted = Math.round(priceNum * rate * 100) / 100;
    return `${converted.toFixed(2)} GEL`;
  }
  return `${priceNum.toFixed(2)} ${code}`;
}

/**
 * Builds the public product URL on https://www.dbuystore.com.
 */
export function resolveFeedProductLink(product: Partial<Product> | Record<string, any>): string {
  const canonicalUrl = getCanonicalProductUrl(product);
  if (canonicalUrl && canonicalUrl.startsWith(`${CANONICAL_ORIGIN}/product/`)) {
    return canonicalUrl;
  }
  const id = String((product as any)?.id || '').trim();
  if (!id) return '';
  return `${CANONICAL_ORIGIN}/product/${encodeURIComponent(id)}`;
}

/**
 * Generates the UTF-8 product feed CSV string and row counts.
 * Defaults to canonical USD pricing (e.g. "48.00 USD") matching Google Merchant Center format.
 */
export function buildProductsFeedCsv(
  products: Array<Partial<Product> | Record<string, any>>,
  options: ProductFeedOptions = {}
): ProductFeedResult {
  const {
    gelRate = DEFAULT_FEED_GEL_RATE,
    currency = DEFAULT_FEED_CURRENCY,
    onlyActive = true,
    isFakeProduct = defaultIsFakeProduct,
  } = options;

  const normalizedCurrency =
    String(currency || DEFAULT_FEED_CURRENCY).trim().toUpperCase() || DEFAULT_FEED_CURRENCY;

  const lines: string[] = [PRODUCT_FEED_HEADERS.join(',')];
  let exportedCount = 0;
  let skippedCount = 0;
  const seenIds = new Set<string>();

  for (const rawProduct of Array.isArray(products) ? products : []) {
    const p = rawProduct as Record<string, any>;
    if (onlyActive && !isProductFeedEligible(p, isFakeProduct)) {
      skippedCount++;
      continue;
    }

    const id = String(p?.id || '').trim();
    if (!id || seenIds.has(id)) {
      skippedCount++;
      continue;
    }

    const title = cleanFeedText(p.title_en || p.titleEn || p.title || p.name || '');
    const description = cleanFeedText(
      p.description_en || p.descriptionEn || p.description || p.descriptionKa || p.description_ka || title
    );
    const link = resolveFeedProductLink(p);
    const imageLink = resolvePublicImageLink(p);
    const availability = resolveAvailability(p);
    const canonicalUsdPrice = resolveCanonicalUsdPrice(p);
    const price = formatFeedPrice(canonicalUsdPrice, gelRate, normalizedCurrency);
    const condition = 'new';
    const brand = cleanFeedText(resolveProductBrand(p)) || 'DBUY Store';

    if (!title || !link || !imageLink || !price) {
      skippedCount++;
      continue;
    }

    seenIds.add(id);
    const row = [
      id,
      title,
      description,
      link,
      imageLink,
      availability,
      price,
      condition,
      brand,
    ].map(escapeCsvField);

    lines.push(row.join(','));
    exportedCount++;
  }

  return {
    csv: lines.join('\n') + '\n',
    exportedCount,
    skippedCount,
  };
}
