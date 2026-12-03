import type { Product } from '../types';

export interface ProductReviewSummary {
  count: number;
  averageRating: number;
}

export interface ResolvedProductRating {
  hasRating: boolean;
  rating: number;
  count: number;
  source: 'amazon' | 'reviews' | 'stored' | 'none';
}

function parseValidRating(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0 || num > 5) return 0;
  return Math.round(num * 10) / 10;
}

function parseValidCount(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.round(num);
}

/**
 * Single source of truth for resolving a product's displayed star rating and review count
 * across ProductCard, ProductDetailPage, ProductReviewsSection, QuickViewModal, CategoryPage, and ProductGrid.
 *
 * Strictly ignores fake placeholders (e.g. rating: 5.0 when reviewsCount === 0 and no actual reviews or saved Amazon rating exist).
 */
export function resolveProductRating(
  product: Partial<Product> | Record<string, any> | null | undefined,
  options?: {
    reviewSummary?: ProductReviewSummary | null;
    reviews?: Array<{ rating: number }> | null;
  }
): ResolvedProductRating {
  if (!product || typeof product !== 'object') {
    return { hasRating: false, rating: 0, count: 0, source: 'none' };
  }

  const p = product as Record<string, any>;
  const meta = p.metadata && typeof p.metadata === 'object' ? p.metadata : undefined;

  // 1. Live / fetched reviews in product_reviews database
  let actualCount = 0;
  let actualAvg = 0;

  if (Array.isArray(options?.reviews) && options.reviews.length > 0) {
    actualCount = options.reviews.length;
    const sum = options.reviews.reduce((acc, r) => acc + (Number(r?.rating) || 0), 0);
    actualAvg = actualCount > 0 ? Math.round((sum / actualCount) * 10) / 10 : 0;
  } else if (options?.reviewSummary && options.reviewSummary.count > 0) {
    actualCount = parseValidCount(options.reviewSummary.count);
    actualAvg = parseValidRating(options.reviewSummary.averageRating);
  }

  // 2. Saved authentic Amazon overall rating & total ratings count
  const savedAmazonRating = parseValidRating(
    p.amazonRating ?? p.amazon_rating ?? meta?.amazonRating ?? meta?.amazon_rating
  );
  const savedAmazonCount = parseValidCount(
    p.amazonReviewsCount ?? p.amazon_reviews_count ?? meta?.amazonReviewsCount ?? meta?.amazon_reviews_count
  );

  // 3. Stored product-level rating & count (only meaningful when count > 0)
  const storedRating = parseValidRating(p.rating);
  const storedCount = parseValidCount(p.reviewsCount ?? p.reviews_count ?? p.review_count);

  if (savedAmazonRating > 0) {
    const count =
      savedAmazonCount > 0
        ? Math.max(savedAmazonCount, actualCount)
        : actualCount > 0
        ? actualCount
        : storedCount;
    return {
      hasRating: true,
      rating: savedAmazonRating,
      count,
      source: 'amazon',
    };
  }

  if (actualCount > 0 && actualAvg > 0) {
    const count = savedAmazonCount > 0 ? Math.max(savedAmazonCount, actualCount) : actualCount;
    return {
      hasRating: true,
      rating: actualAvg,
      count,
      source: 'reviews',
    };
  }

  if (savedAmazonCount > 0 && storedRating > 0) {
    return {
      hasRating: true,
      rating: storedRating,
      count: savedAmazonCount,
      source: 'amazon',
    };
  }

  if (storedCount > 0 && storedRating > 0) {
    return {
      hasRating: true,
      rating: storedRating,
      count: storedCount,
      source: 'stored',
    };
  }

  return {
    hasRating: false,
    rating: 0,
    count: 0,
    source: 'none',
  };
}

/**
 * Formats review count consistently across outer product cards and inner product detail views.
 */
export function formatReviewCountExact(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return '0';
  return Math.round(count).toLocaleString('en-US');
}

/**
 * Builds per-product review summaries map from a flat list of reviews.
 */
export function buildReviewSummariesMap(
  reviews: Array<{ productId?: string | number; product_id?: string | number; rating: number }>
): Record<string, ProductReviewSummary> {
  const buckets: Record<string, { sum: number; count: number }> = {};
  if (!Array.isArray(reviews)) return {};

  for (const r of reviews) {
    if (!r) continue;
    const pid = String(r.productId ?? r.product_id ?? '').trim();
    const rating = Number(r.rating);
    if (!pid || !Number.isFinite(rating) || rating <= 0) continue;
    if (!buckets[pid]) {
      buckets[pid] = { sum: 0, count: 0 };
    }
    buckets[pid].sum += rating;
    buckets[pid].count += 1;
  }

  const summaries: Record<string, ProductReviewSummary> = {};
  for (const [pid, { sum, count }] of Object.entries(buckets)) {
    if (count > 0) {
      summaries[pid] = {
        count,
        averageRating: Math.round((sum / count) * 10) / 10,
      };
    }
  }
  return summaries;
}
