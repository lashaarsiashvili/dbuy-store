import { initialProducts, isFakeStudioProduct } from '../../src/data/initialProducts';
import {
  CANONICAL_ORIGIN,
  buildProductJsonLd,
  buildProductMetaDescription,
  buildProductMetaTitle,
  generateCleanSlug,
  generateLegacySlug,
  getCanonicalProductPath,
  getCanonicalProductUrl,
  getCategorySeoMeta,
  getStoredCustomSlug,
  STATIC_PAGE_SEO,
  toAbsoluteImageUrl,
  type SeoReviewItem,
  type SeoReviewSummary,
} from '../../src/utils/seo';
import { categoryIdToSlug, slugToCategoryId } from '../../src/data/categoryNavigationData';

export interface SeoProduct {
  id: string;
  title: string;
  titleKa?: string;
  titleEn?: string;
  customSlug?: string;
  slug?: string;
  category?: string;
  brand?: string;
  specs?: string[];
  metadata?: Record<string, any>;
  description: string;
  descriptionKa?: string;
  descriptionEn?: string;
  image: string;
  images?: string[];
  price?: number;
  origPrice?: number;
  stock?: number;
  rating?: number;
  reviewsCount?: number;
  reviews?: SeoReviewItem[];
  reviewSummary?: SeoReviewSummary | null;
}

function escapeHtml(str: string): string {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/<\/script/gi, '<\\/script');
}

function matchesProductIdentifier(row: any, decodedLower: string): boolean {
  if (!row || typeof row !== 'object') return false;
  const rId = String(row.id || '').toLowerCase().trim();
  const rSlug = String(row.slug || row.customSlug || row.custom_slug || '').toLowerCase().trim();
  const rTitle = String(row.title || row.name || '').toLowerCase().trim();
  const rTitleEn = String(row.title_en || row.titleEn || '').toLowerCase().trim();
  const rTitleKa = String(row.title_ka || row.titleKa || row.name_ka || '').toLowerCase().trim();
  const rLegacySlug = generateLegacySlug(rTitleEn || rTitle);
  const rCleanSlug = generateCleanSlug(rTitleEn || rTitle);

  return (
    rId === decodedLower ||
    (rSlug !== '' && rSlug === decodedLower) ||
    rTitle === decodedLower ||
    rTitleEn === decodedLower ||
    rTitleKa === decodedLower ||
    (rLegacySlug !== '' && rLegacySlug === decodedLower) ||
    (rCleanSlug !== '' && rCleanSlug === decodedLower)
  );
}

/**
 * Searches Cloudflare D1 (with fallbacks to store_kv and initialProducts)
 * in strict READ-ONLY mode. Also loads real stored/imported reviews for JSON-LD.
 */
export async function findProductForSeo(db: any, rawIdentifier: string): Promise<SeoProduct | null> {
  if (!rawIdentifier) return null;

  const decodedId = decodeURIComponent(rawIdentifier).trim();
  const decodedLower = decodedId.toLowerCase();
  let row: any = null;

  if (db && typeof db.prepare === 'function') {
    // 1. Direct ID match first
    try {
      row = await db.prepare('SELECT * FROM products WHERE id = ? LIMIT 1').bind(decodedId).first();
    } catch (err) {
      console.warn('[SEO] Direct ID lookup error:', err);
    }

    // 2. Scan products table safely in JS (strict READ-ONLY, avoids missing-column SQL errors)
    if (!row) {
      try {
        const queryRes = await db.prepare('SELECT * FROM products').all();
        const results = Array.isArray(queryRes?.results) ? queryRes.results : [];
        row = results.find((r: any) => matchesProductIdentifier(r, decodedLower));
      } catch (err) {
        console.warn('[SEO] Relational products scan error:', err);
      }
    }

    // 3. Fallback to store_kv 'products' cache (strict READ-ONLY)
    if (!row) {
      try {
        const kvRes: any = await db.prepare("SELECT value FROM store_kv WHERE key = 'products' LIMIT 1").first();
        if (kvRes?.value) {
          const kvProds = JSON.parse(kvRes.value);
          if (Array.isArray(kvProds)) {
            row = kvProds.find((r: any) => matchesProductIdentifier(r, decodedLower));
          }
        }
      } catch (err) {
        console.warn('[SEO] store_kv products lookup notice:', err);
      }
    }
  }

  // 4. Fallback to initialProducts static catalog
  if (!row) {
    row = initialProducts.find((p) => matchesProductIdentifier(p, decodedLower));
  }

  if (!row || isFakeStudioProduct(row)) return null;

  const productId = String(row.id || rawIdentifier).trim();

  // Resolve titles & descriptions cleanly
  const titleEn = String(row.title_en || row.titleEn || row.title || row.name || 'Product').trim();
  const titleKa = String(row.title_ka || row.titleKa || row.title || row.name || titleEn).trim();

  const rawDescEn = String(row.description_en || row.descriptionEn || row.description || '').trim();
  const rawDescKa = String(row.description_ka || row.descriptionKa || row.description || rawDescEn).trim();

  // Resolve images without ever inserting placeholders
  let image = String(row.imageUrl || row.image || row.image_url || row.image_path || '').trim();
  let images: string[] = image ? [image] : [];
  if (row.images || row.images_json) {
    try {
      const parsed = typeof row.images === 'string'
        ? JSON.parse(row.images)
        : (typeof row.images_json === 'string' ? JSON.parse(row.images_json) : row.images);
      if (Array.isArray(parsed) && parsed.length > 0) {
        images = parsed.map((img: any) => String(img || '').trim()).filter(Boolean);
        if (!image && images.length > 0) image = images[0];
      }
    } catch {}
  }

  let parsedMeta: Record<string, any> | undefined;
  if (row.metadata && typeof row.metadata === 'string') {
    try { parsedMeta = JSON.parse(row.metadata); } catch {}
  } else if (row.metadata && typeof row.metadata === 'object') {
    parsedMeta = row.metadata;
  }

  let parsedSpecs: string[] | undefined;
  if (Array.isArray(row.specs)) {
    parsedSpecs = row.specs.map(String);
  } else if (typeof row.specs === 'string') {
    try {
      const s = JSON.parse(row.specs);
      if (Array.isArray(s)) parsedSpecs = s.map(String);
    } catch {}
  }

  // Read-only lookup of real stored/imported reviews in product_reviews
  let realReviews: SeoReviewItem[] = [];
  let reviewSummary: SeoReviewSummary | null = null;

  if (db && typeof db.prepare === 'function') {
    try {
      const revRows = await db.prepare(
        'SELECT author_name, rating, title, comment, review_date, created_at FROM product_reviews WHERE product_id = ? ORDER BY created_at DESC LIMIT 20'
      ).bind(productId).all();
      const rawList = Array.isArray(revRows?.results) ? revRows.results : [];
      realReviews = rawList
        .filter((r: any) => r && Number(r.rating) >= 1 && Number(r.rating) <= 5 && String(r.comment || '').trim().length > 0)
        .map((r: any) => ({
          authorName: String(r.author_name || 'Verified Buyer').trim() || 'Verified Buyer',
          rating: Math.min(5, Math.max(1, Math.round(Number(r.rating)))),
          title: r.title ? String(r.title).trim() : undefined,
          comment: String(r.comment || '').trim(),
          datePublished: r.created_at || r.review_date || undefined,
        }));

      const countRes = await db.prepare(
        'SELECT COUNT(*) AS cnt, AVG(rating) AS avg_rating FROM product_reviews WHERE product_id = ?'
      ).bind(productId).first();
      const totalCnt = Number(countRes?.cnt) || realReviews.length;
      const avgRating = Number(countRes?.avg_rating) || 0;
      if (totalCnt >= 1 && avgRating > 0) {
        reviewSummary = {
          count: totalCnt,
          averageRating: Math.round(avgRating * 10) / 10,
        };
      }
    } catch {
      // product_reviews table may not exist in minimal environments
    }
  }

  const price = Number(row.price) || 0;
  const origPrice = Number(row.origPrice ?? row.orig_price ?? row.original_price ?? row.originalPrice ?? 0);
  const storedSlug = getStoredCustomSlug(row);
  const stockNum = row.stock !== undefined && row.stock !== null ? Number(row.stock) : 1;

  return {
    id: productId,
    title: titleEn,
    titleKa,
    titleEn,
    ...(storedSlug ? { customSlug: storedSlug, slug: storedSlug } : {}),
    category: row.category ? String(row.category).trim() : undefined,
    brand: row.brand ? String(row.brand).trim() : undefined,
    specs: parsedSpecs,
    metadata: parsedMeta,
    description: rawDescEn,
    descriptionKa: rawDescKa,
    descriptionEn: rawDescEn,
    image,
    images,
    price,
    origPrice: origPrice > price ? origPrice : undefined,
    stock: Number.isFinite(stockNum) ? stockNum : 1,
    rating: Number(row.rating) || 0,
    reviewsCount: Number(row.reviewsCount ?? row.reviews_count ?? row.review_count ?? 0) || 0,
    reviews: realReviews,
    reviewSummary,
  };
}

/**
 * Injects canonical link, clean product meta tags, OpenGraph/Twitter tags,
 * and valid Product JSON-LD via HTMLRewriter.
 */
export function injectProductOpenGraphResponse(
  response: Response,
  product: SeoProduct,
  requestUrl: string
): Response {
  const url = new URL(requestUrl);
  const langParam = (url.searchParams.get('lang') || '').toLowerCase() === 'ka' ? 'ka' : 'en';
  const canonicalUrl = getCanonicalProductUrl(product);
  const seoTitle = buildProductMetaTitle(product, langParam);
  const seoDesc = buildProductMetaDescription(product, langParam);
  const displayName = langParam === 'ka' ? (product.titleKa || product.title) : (product.titleEn || product.title);

  const absImages = Array.from(
    new Set(
      [product.image, ...(product.images || [])]
        .map(toAbsoluteImageUrl)
        .filter(Boolean)
    )
  );
  const primaryImage = absImages[0] || '';

  const productJsonLd = buildProductJsonLd(product, {
    language: langParam,
    reviews: product.reviews,
    reviewSummary: product.reviewSummary,
  });

  const ogImageTags = absImages
    .slice(0, 4)
    .map((img) => `<meta property="og:image" content="${escapeHtml(img)}" />`)
    .join('\n    ');

  const dynamicTags = `
    <title>${escapeHtml(seoTitle)}</title>
    <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
    <meta name="robots" content="index, follow" />
    <meta name="googlebot" content="index, follow" />
    <meta name="description" content="${escapeHtml(seoDesc)}" />
    <meta property="og:type" content="product" />
    <meta property="og:site_name" content="DBUY Store" />
    <meta property="og:title" content="${escapeHtml(seoTitle)}" id="og-title" />
    <meta property="og:description" content="${escapeHtml(seoDesc)}" id="og-description" />
    <meta property="og:url" content="${escapeHtml(canonicalUrl)}" id="og-url" />
    ${ogImageTags}
    ${primaryImage ? `<meta property="og:image:secure_url" content="${escapeHtml(primaryImage)}" id="og-image-secure" />` : ''}
    ${primaryImage ? `<meta property="og:image:alt" content="${escapeHtml(displayName)}" id="og-image-alt" />` : ''}
    <meta property="product:price:currency" content="USD" id="og-price-currency" />
    ${product.price && product.price > 0 ? `<meta property="product:price:amount" content="${Number(product.price).toFixed(2)}" id="og-price-amount" />` : ''}
    <meta name="twitter:card" content="${primaryImage ? 'summary_large_image' : 'summary'}" />
    <meta name="twitter:title" content="${escapeHtml(seoTitle)}" id="twitter-title" />
    <meta name="twitter:description" content="${escapeHtml(seoDesc)}" id="twitter-description" />
    ${primaryImage ? `<meta name="twitter:image" content="${escapeHtml(primaryImage)}" id="twitter-image" />` : ''}
    ${primaryImage ? `<meta name="twitter:image:alt" content="${escapeHtml(displayName)}" id="twitter-image-alt" />` : ''}
    <script type="application/ld+json" id="seo-jsonld">${serializeJsonLd(productJsonLd)}</script>
  `;

  if (typeof HTMLRewriter !== 'undefined') {
    return new HTMLRewriter()
      .on(
        'title, link[rel="canonical"], meta[name="description"], meta[name="robots"], meta[name="googlebot"], meta[property^="og:"], meta[name^="twitter:"], meta[property^="twitter:"], meta[property^="product:"], script#seo-jsonld',
        {
          element(element) {
            element.remove();
          },
        }
      )
      .on('head', {
        element(element) {
          element.append(dynamicTags, { html: true });
        },
      })
      .transform(response);
  }

  return response;
}

/**
 * Marks missing product routes with noindex + HTTP 404 to avoid Search Console Soft 404 errors.
 */
export function injectProductNotFoundResponse(response: Response): Response {
  const tags = `
    <title>Product Not Found | DBUY Store</title>
    <meta name="robots" content="noindex, nofollow" />
    <meta name="googlebot" content="noindex, nofollow" />
    <meta name="description" content="The requested product could not be found in the DBUY Store catalog." />
  `;

  if (typeof HTMLRewriter !== 'undefined') {
    const rewritten = new HTMLRewriter()
      .on('title, link[rel="canonical"], meta[name="description"], meta[name="robots"], meta[name="googlebot"], script#seo-jsonld', {
        element(element) {
          element.remove();
        },
      })
      .on('head', {
        element(element) {
          element.append(tags, { html: true });
        },
      })
      .transform(response);

    return new Response(rewritten.body, {
      status: 404,
      headers: rewritten.headers,
    });
  }

  return new Response(response.body, {
    status: 404,
    headers: response.headers,
  });
}

/**
 * Injects clean canonical, meta title/description, OpenGraph, and structured data
 * for Home, Category, and Informational pages on the Cloudflare edge.
 */
export function injectNonProductPageSeoResponse(response: Response, requestUrl: string): Response {
  const url = new URL(requestUrl);
  const cleanPath = url.pathname.replace(/^\/+|\/+$/g, '');
  const lower = cleanPath.toLowerCase();
  const lang = (url.searchParams.get('lang') || '').toLowerCase() === 'ka' ? 'ka' : 'en';

  let title = STATIC_PAGE_SEO.home.titleEn;
  let description = STATIC_PAGE_SEO.home.descEn;
  let canonicalUrl = `${CANONICAL_ORIGIN}/`;
  let robots = 'index, follow';
  let jsonLd: Record<string, any> | null = null;

  if (!cleanPath || lower === 'home') {
    const catQuery = url.searchParams.get('category');
    if (catQuery) {
      const catSeo = getCategorySeoMeta(slugToCategoryId(catQuery), lang);
      title = catSeo.title;
      description = catSeo.description;
      canonicalUrl = catSeo.canonicalUrl;
      jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: title,
        description,
        url: canonicalUrl,
      };
    } else {
      const homeSpec = STATIC_PAGE_SEO.home;
      title = lang === 'ka' ? homeSpec.titleKa : homeSpec.titleEn;
      description = lang === 'ka' ? homeSpec.descKa : homeSpec.descEn;
      canonicalUrl = `${CANONICAL_ORIGIN}/`;
      jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        '@id': `${CANONICAL_ORIGIN}/#website`,
        name: 'DBUY Store',
        url: canonicalUrl,
        publisher: {
          '@id': `${CANONICAL_ORIGIN}/#store`,
        },
      };
    }
  } else if (lower.startsWith('category/') || lower.startsWith('categories/') || lower === 'category' || lower === 'categories') {
    const segments = cleanPath.split('/');
    const rawCat = segments[1] ? decodeURIComponent(segments[1]) : 'all';
    const catId = slugToCategoryId(rawCat);
    const catSeo = getCategorySeoMeta(catId, lang);
    title = catSeo.title;
    description = catSeo.description;
    canonicalUrl = catSeo.canonicalUrl;
    jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: title,
      description,
      url: canonicalUrl,
    };
  } else if (
    lower === 'admin' ||
    lower === 'administrator' ||
    lower.startsWith('admin/') ||
    lower.startsWith('portal-sec-') ||
    lower.startsWith('portal/')
  ) {
    const adminSpec = STATIC_PAGE_SEO.admin;
    title = adminSpec.titleEn;
    description = adminSpec.descEn;
    canonicalUrl = `${CANONICAL_ORIGIN}/admin`;
    robots = 'noindex, nofollow';
  } else if (lower.startsWith('auth/callback') || lower.startsWith('callback')) {
    const authSpec = STATIC_PAGE_SEO['auth-callback'];
    title = authSpec.titleEn;
    description = authSpec.descEn;
    canonicalUrl = `${CANONICAL_ORIGIN}/auth/callback`;
    robots = 'noindex, nofollow';
  } else if (lower === 'my-orders' || lower === 'orders') {
    const spec = STATIC_PAGE_SEO['my-orders'];
    title = lang === 'ka' ? spec.titleKa : spec.titleEn;
    description = lang === 'ka' ? spec.descKa : spec.descEn;
    canonicalUrl = `${CANONICAL_ORIGIN}${spec.canonicalPath}`;
    robots = 'noindex, nofollow';
  } else if (lower === 'checkout') {
    const spec = STATIC_PAGE_SEO.checkout;
    title = lang === 'ka' ? spec.titleKa : spec.titleEn;
    description = lang === 'ka' ? spec.descKa : spec.descEn;
    canonicalUrl = `${CANONICAL_ORIGIN}${spec.canonicalPath}`;
    robots = 'noindex, nofollow';
  } else {
    const pageKey = lower.split('/')[0];
    const spec = STATIC_PAGE_SEO[pageKey] || (pageKey === 'instagram' || pageKey === 'ig' ? STATIC_PAGE_SEO.bio : undefined);
    if (spec) {
      title = lang === 'ka' ? spec.titleKa : spec.titleEn;
      description = lang === 'ka' ? spec.descKa : spec.descEn;
      canonicalUrl = `${CANONICAL_ORIGIN}${spec.canonicalPath}`;
      robots = spec.indexable ? 'index, follow' : 'noindex, nofollow';
      if (spec.indexable) {
        jsonLd = {
          '@context': 'https://schema.org',
          '@type': 'WebPage',
          name: title,
          description,
          url: canonicalUrl,
        };
      }
    } else {
      // Unknown SPA route: canonicalize cleanly without fabricating spammy copy
      canonicalUrl = `${CANONICAL_ORIGIN}/${cleanPath}`;
      robots = 'noindex, nofollow';
    }
  }

  const tags = `
    <title>${escapeHtml(title)}</title>
    <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
    <meta name="robots" content="${robots}" />
    <meta name="googlebot" content="${robots}" />
    <meta name="description" content="${escapeHtml(description)}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="DBUY Store" />
    <meta property="og:title" content="${escapeHtml(title)}" id="og-title" />
    <meta property="og:description" content="${escapeHtml(description)}" id="og-description" />
    <meta property="og:url" content="${escapeHtml(canonicalUrl)}" id="og-url" />
    <meta property="og:image" content="${CANONICAL_ORIGIN}/icon.png" id="og-image" />
    <meta property="og:image:secure_url" content="${CANONICAL_ORIGIN}/icon.png" id="og-image-secure" />
    <meta property="og:image:type" content="image/png" />
    <meta property="og:image:width" content="512" id="og-image-width" />
    <meta property="og:image:height" content="512" id="og-image-height" />
    <meta property="og:image:alt" content="${escapeHtml(title)}" id="og-image-alt" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(title)}" id="twitter-title" />
    <meta name="twitter:description" content="${escapeHtml(description)}" id="twitter-description" />
    <meta name="twitter:image" content="${CANONICAL_ORIGIN}/icon.png" id="twitter-image" />
    <meta name="twitter:image:alt" content="${escapeHtml(title)}" id="twitter-image-alt" />
    ${jsonLd ? `<script type="application/ld+json" id="seo-jsonld">${serializeJsonLd(jsonLd)}</script>` : ''}
  `;

  if (typeof HTMLRewriter !== 'undefined') {
    return new HTMLRewriter()
      .on(
        'title, link[rel="canonical"], meta[name="description"], meta[name="robots"], meta[name="googlebot"], meta[property^="og:"], meta[name^="twitter:"], meta[property^="twitter:"], meta[property^="product:"], script#seo-jsonld',
        {
          element(element) {
            element.remove();
          },
        }
      )
      .on('head', {
        element(element) {
          element.append(tags, { html: true });
        },
      })
      .transform(response);
  }

  return response;
}

export { getCanonicalProductPath, getCanonicalProductUrl, categoryIdToSlug };
