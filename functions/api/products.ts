import { verifyAdminRequestDetailed, getOrderCorsHeaders } from '../_helpers/ordersDb';

export interface EventContext<Env = any> {
  request: Request;
  env: Env;
  params?: Record<string, string>;
  data?: Record<string, any>;
}

export type PagesFunction<Env = any> = (context: EventContext<Env>) => Promise<Response> | Response;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Slug, x-admin-key, X-Requested-With',
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
};

function jsonResponse(
  data: any,
  status = 200,
  _isGet = false,
  extraHeaders: Record<string, string> = {}
) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      'Pragma': 'no-cache',
      'Expires': '0',
      'Vary': 'Authorization, Cookie, Origin',
      ...extraHeaders,
    },
  });
}

/**
 * Retrieves the set of column names currently present in the products table.
 * Uses PRAGMA table_info(products) so queries dynamically adapt to the live schema.
 */
async function getProductsTableColumns(db: any): Promise<Set<string>> {
  const cols = new Set<string>();
  try {
    const info = await db.prepare('PRAGMA table_info(products)').all();
    if (Array.isArray(info?.results)) {
      for (const row of info.results) {
        if (row && typeof row.name === 'string') {
          cols.add(row.name.toLowerCase());
        }
      }
    }
  } catch (err) {
    console.warn('[D1 PRAGMA table_info Warning]:', err);
  }
  return cols;
}

async function ensureIndexes(db: any) {
  try {
    await db.exec(`
      CREATE INDEX IF NOT EXISTS idx_products_slug ON products(slug);
      CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
      CREATE INDEX IF NOT EXISTS idx_products_created_at ON products(created_at);
      CREATE INDEX IF NOT EXISTS idx_products_status ON products(status);
    `);
  } catch (e) {
    // Non-blocking index creation
  }
}

const ALIBABA_TITLE_SUFFIX_REGEX = /\s*[-|–—]?\s*Buy Product on Alibaba\.com(?:\s*\(Copy\))?\s*$/i;

function stripAlibabaSuffix(title: string): string {
  if (!title || typeof title !== 'string') return '';
  return title
    .replace(ALIBABA_TITLE_SUFFIX_REGEX, '')
    .replace(/\s*[-|–—]?\s*Alibaba\.com\s*$/i, '')
    .replace(/[\s\-|–—]+$/, '')
    .trim();
}

export const onRequest: PagesFunction<any> = async (context) => {
  const { request, env } = context;
  const authCorsHeaders = getOrderCorsHeaders(request);

  if (request.method === 'OPTIONS') {
    const origin = request.headers.get('Origin');
    return new Response(null, { status: 204, headers: origin ? authCorsHeaders : CORS_HEADERS });
  }

  if (!env || !env.DB || typeof env.DB.prepare !== 'function') {
    return jsonResponse({
      success: false,
      error: 'Cloudflare D1 database connection unavailable',
      products: [],
    }, 500, false);
  }

  try {
    // 1. GET: Fetch products safely with optional limit/pagination and restored real view counts
    if (request.method === 'GET') {
      const adminAuth = await verifyAdminRequestDetailed(request, env).catch(() => ({ authorized: false }));
      const isAdminCaller = Boolean(adminAuth?.authorized);
      const url = new URL(request.url);
      const limitParam = url.searchParams.get('limit');
      const offsetParam = url.searchParams.get('offset');
      const limit = (limitParam && limitParam !== 'all' && limitParam !== '0' && limitParam !== '-1') ? parseInt(limitParam, 10) : null;
      const offset = offsetParam ? parseInt(offsetParam, 10) : 0;

      // Aggregate views from store_events and analytics_visits
      const viewsMap: Record<string, number> = {};
      try {
        const evRes = await env.DB.prepare(`
          SELECT 
            COALESCE(
              NULLIF(TRIM(item_id), ''),
              CASE 
                WHEN LOWER(page_path) LIKE '/product/%' THEN 
                  RTRIM(
                    CASE 
                      WHEN instr(substr(page_path, 10), '?') > 0 
                        THEN substr(substr(page_path, 10), 1, instr(substr(page_path, 10), '?') - 1)
                      ELSE substr(page_path, 10)
                    END,
                    '/'
                  )
                ELSE ''
              END
            ) AS product_key,
            COUNT(*) AS views_count
          FROM store_events
          WHERE LOWER(TRIM(COALESCE(event_type, ''))) IN ('page_view', '$pageview')
          GROUP BY product_key
        `).all();
        if (Array.isArray(evRes?.results)) {
          for (const row of evRes.results) {
            if (row && row.product_key) {
              const k = String(row.product_key).trim();
              const c = Number(row.views_count) || 0;
              if (k && c > 0) viewsMap[k] = (viewsMap[k] || 0) + c;
            }
          }
        }
      } catch (e) {}

      try {
        const visRes = await env.DB.prepare(`
          SELECT 
            RTRIM(
              CASE 
                WHEN instr(substr(path, 10), '?') > 0 
                  THEN substr(substr(path, 10), 1, instr(substr(path, 10), '?') - 1)
                ELSE substr(path, 10)
              END,
              '/'
            ) AS product_key,
            COUNT(*) AS views_count
          FROM analytics_visits
          WHERE LOWER(path) LIKE '/product/%'
          GROUP BY product_key
        `).all();
        if (Array.isArray(visRes?.results)) {
          for (const row of visRes.results) {
            if (row && row.product_key) {
              const k = String(row.product_key).trim();
              const c = Number(row.views_count) || 0;
              if (k && c > 0) viewsMap[k] = (viewsMap[k] || 0) + c;
            }
          }
        }
      } catch (e) {}

      let results: any[] = [];
      try {
        // Attempt LEFT JOIN with store_events for single-query aggregated views
        if (limit !== null && !isNaN(limit) && limit > 0) {
          try {
            const joinRes = await env.DB.prepare(`
              SELECT 
                p.*,
                COALESCE(p.views, p.view_count, 0) AS direct_views,
                COALESCE(ev.event_views, 0) AS event_views
              FROM products p
              LEFT JOIN (
                SELECT 
                  COALESCE(
                    NULLIF(TRIM(item_id), ''),
                    CASE 
                      WHEN LOWER(page_path) LIKE '/product/%' THEN 
                        RTRIM(
                          CASE 
                            WHEN instr(substr(page_path, 10), '?') > 0 
                              THEN substr(substr(page_path, 10), 1, instr(substr(page_path, 10), '?') - 1)
                            ELSE substr(page_path, 10)
                          END,
                          '/'
                        )
                      ELSE ''
                    END
                  ) AS matched_id,
                  COUNT(*) AS event_views
                FROM store_events
                WHERE LOWER(TRIM(COALESCE(event_type, ''))) IN ('page_view', '$pageview')
                GROUP BY matched_id
              ) ev ON (ev.matched_id = p.id OR (p.slug IS NOT NULL AND ev.matched_id = p.slug))
              ORDER BY p.created_at DESC
              LIMIT ? OFFSET ?
            `).bind(limit, offset).all();
            results = Array.isArray(joinRes?.results) ? joinRes.results : [];
          } catch (joinErr) {
            const queryRes = await env.DB.prepare('SELECT * FROM products ORDER BY created_at DESC LIMIT ? OFFSET ?').bind(limit, offset).all();
            results = Array.isArray(queryRes?.results) ? queryRes.results : [];
          }
        } else {
          try {
            const joinRes = await env.DB.prepare(`
              SELECT 
                p.*,
                COALESCE(p.views, p.view_count, 0) AS direct_views,
                COALESCE(ev.event_views, 0) AS event_views
              FROM products p
              LEFT JOIN (
                SELECT 
                  COALESCE(
                    NULLIF(TRIM(item_id), ''),
                    CASE 
                      WHEN LOWER(page_path) LIKE '/product/%' THEN 
                        RTRIM(
                          CASE 
                            WHEN instr(substr(page_path, 10), '?') > 0 
                              THEN substr(substr(page_path, 10), 1, instr(substr(page_path, 10), '?') - 1)
                            ELSE substr(page_path, 10)
                          END,
                          '/'
                        )
                      ELSE ''
                    END
                  ) AS matched_id,
                  COUNT(*) AS event_views
                FROM store_events
                WHERE LOWER(TRIM(COALESCE(event_type, ''))) IN ('page_view', '$pageview')
                GROUP BY matched_id
              ) ev ON (ev.matched_id = p.id OR (p.slug IS NOT NULL AND ev.matched_id = p.slug))
              ORDER BY p.created_at DESC
            `).all();
            results = Array.isArray(joinRes?.results) ? joinRes.results : [];
          } catch (joinErr) {
            const queryRes = await env.DB.prepare('SELECT * FROM products ORDER BY created_at DESC').all();
            results = Array.isArray(queryRes?.results) ? queryRes.results : [];
          }
        }
      } catch (err) {
        console.error('[D1 GET Error]:', err);
      }

      let total = 0;
      try {
        const countRes = await env.DB.prepare('SELECT COUNT(*) as total FROM products').first();
        total = typeof countRes?.total === 'number' ? countRes.total : (countRes?.total ? Number(countRes.total) : results.length);
      } catch {
        total = results.length;
      }

      // Load store_kv['products'] fallback map so digital metadata (type, digitalFile, weightKg)
      // survives even when the relational D1 products table omits optional columns.
      const kvProductMetaMap = new Map<string, any>();
      try {
        const kvRes = await env.DB.prepare("SELECT value FROM store_kv WHERE key = 'products'").first();
        if (kvRes && kvRes.value) {
          const parsed = typeof kvRes.value === 'string' ? JSON.parse(kvRes.value) : kvRes.value;
          if (Array.isArray(parsed) && parsed.length > 0) {
            for (const item of parsed) {
              if (item && item.id !== undefined && item.id !== null) {
                kvProductMetaMap.set(String(item.id), item);
              }
            }
            if (results.length === 0) {
              results = parsed;
              total = results.length;
              if (limit !== null && !isNaN(limit)) {
                results = results.slice(offset, offset + limit);
              }
            }
          }
        }
      } catch (e) {}

      const products = results.map((p: any) => {
        const kvFallback = kvProductMetaMap.get(String(p.id)) || null;
        let imagesArr: string[] = [];
        if (p.images_json || p.images) {
          try {
            imagesArr = typeof p.images_json === 'string'
              ? JSON.parse(p.images_json)
              : (typeof p.images === 'string' ? JSON.parse(p.images) : p.images);
          } catch (e) {}
        }
        if (!Array.isArray(imagesArr) || imagesArr.length === 0) {
          const fallbackImg = p.imageUrl || p.image || p.image_path || '';
          imagesArr = fallbackImg ? [fallbackImg] : [];
        }

        const primaryImg = p.imageUrl || p.image || p.image_path || imagesArr[0] || '';
        const titleFallback = stripAlibabaSuffix(p.title || p.name || 'Product');
        const nameFallback = stripAlibabaSuffix(p.name || p.title || 'Product');

        let variantsArr: any[] = [];
        if (p.variants) {
          try {
            variantsArr = typeof p.variants === 'string' ? JSON.parse(p.variants) : p.variants;
          } catch {
            variantsArr = [];
          }
        }
        if (!Array.isArray(variantsArr)) variantsArr = [];

        // Accurate real view count calculation:
        // Checks direct table columns (views, view_count, visits), SQL event_views, and aggregated viewsMap
        const directViews = Number(p.direct_views ?? p.views ?? p.view_count ?? p.viewCount ?? p.visits) || 0;
        const sqlEventViews = Number(p.event_views) || 0;
        const mappedViews = (viewsMap[String(p.id)] || 0) + (p.slug ? (viewsMap[String(p.slug)] || 0) : 0);
        const resolvedViews = Math.max(directViews, sqlEventViews, mappedViews);

        // Keep viewsMap populated with known views for every product
        if (resolvedViews > 0) {
          viewsMap[String(p.id)] = resolvedViews;
          if (p.slug) viewsMap[String(p.slug)] = resolvedViews;
        }

        let parsedMeta: Record<string, any> | undefined = undefined;
        if (p.metadata && typeof p.metadata === 'string') {
          try { parsedMeta = JSON.parse(p.metadata); } catch {}
        } else if (p.metadata && typeof p.metadata === 'object') {
          parsedMeta = { ...p.metadata };
        }
        if (kvFallback?.metadata) {
          let kvMeta: Record<string, any> | null = null;
          if (typeof kvFallback.metadata === 'string') {
            try { kvMeta = JSON.parse(kvFallback.metadata); } catch {}
          } else if (typeof kvFallback.metadata === 'object') {
            kvMeta = kvFallback.metadata;
          }
          if (kvMeta) {
            parsedMeta = { ...kvMeta, ...(parsedMeta || {}) };
          }
        }

        const savedAmazonRatingRaw = Number(
          p.amazonRating ?? p.amazon_rating ?? parsedMeta?.amazonRating ?? parsedMeta?.amazon_rating ?? 0
        );
        const savedAmazonCountRaw = Number(
          p.amazonReviewsCount ?? p.amazon_reviews_count ?? parsedMeta?.amazonReviewsCount ?? parsedMeta?.amazon_reviews_count ?? 0
        );
        const storedRatingRaw = Number(p.rating ?? 0);
        const storedReviewsCountRaw = Number(p.reviewsCount ?? p.reviews_count ?? p.review_count ?? 0);

        const rawTypeVal = String(
          p.type ??
            p.product_type ??
            p.productType ??
            parsedMeta?.type ??
            kvFallback?.type ??
            kvFallback?.product_type ??
            kvFallback?.productType ??
            kvFallback?.metadata?.type ??
            'physical'
        )
          .trim()
          .toLowerCase();
        const productType: 'physical' | 'digital' = rawTypeVal === 'digital' ? 'digital' : 'physical';

        let rawDigitalFile =
          p.digitalFile ??
          p.digital_file ??
          parsedMeta?.digitalFile ??
          kvFallback?.digitalFile ??
          kvFallback?.digital_file ??
          kvFallback?.metadata?.digitalFile ??
          null;
        if (typeof rawDigitalFile === 'string') {
          try { rawDigitalFile = JSON.parse(rawDigitalFile); } catch { rawDigitalFile = null; }
        }
        const safeDigitalFile =
          rawDigitalFile && typeof rawDigitalFile === 'object'
            ? {
                ...(isAdminCaller && rawDigitalFile.storagePath
                  ? { storagePath: String(rawDigitalFile.storagePath) }
                  : {}),
                fileName: String(rawDigitalFile.fileName || 'download.zip'),
                sizeBytes: Math.max(0, Number(rawDigitalFile.sizeBytes) || 0),
                mimeType: String(rawDigitalFile.mimeType || 'application/zip'),
                maxDownloads: Math.max(1, Number(rawDigitalFile.maxDownloads) || 5),
                version: String(rawDigitalFile.version || '1.0'),
              }
            : undefined;

        const safeParsedMeta = (() => {
          const clone: Record<string, any> = parsedMeta ? { ...parsedMeta } : {};
          clone.type = productType;
          if (productType === 'digital') {
            delete clone.weightKg;
            if (safeDigitalFile) {
              clone.digitalFile = safeDigitalFile;
            } else {
              delete clone.digitalFile;
            }
          } else {
            delete clone.digitalFile;
          }
          if (!isAdminCaller && clone.digitalFile && typeof clone.digitalFile === 'object') {
            const { storagePath: _hidden, ...pubFile } = clone.digitalFile;
            clone.digitalFile = pubFile;
          }
          return clone;
        })();

        const weightRaw = Number(p.weightKg ?? p.weight_kg ?? parsedMeta?.weightKg ?? 0);
        const weightKg =
          productType === 'physical' && Number.isFinite(weightRaw) && weightRaw > 0
            ? weightRaw
            : undefined;

        return {
          ...p,
          id: String(p.id),
          type: productType,
          ...(productType === 'digital' && safeDigitalFile ? { digitalFile: safeDigitalFile } : {}),
          ...(weightKg !== undefined ? { weightKg } : {}),
          name: nameFallback,
          title: titleFallback,
          titleKa: stripAlibabaSuffix(p.title_ka || p.name_ka || titleFallback),
          customSlug: (p.custom_slug && p.custom_slug !== String(p.id))
            ? String(p.custom_slug)
            : ((p.customSlug && p.customSlug !== String(p.id))
                ? String(p.customSlug)
                : ((p.slug && p.slug !== String(p.id)) ? String(p.slug) : '')),
          description: p.description || p.description_en || '',
          descriptionKa: p.description_ka || '',
          price: Number(p.price) || 0,
          origPrice: Number(p.orig_price ?? p.original_price ?? 0),
          category: p.category || 'general',
          stock: p.stock !== undefined ? Number(p.stock) : 0,
          views: resolvedViews,
          view_count: resolvedViews,
          viewCount: resolvedViews,
          badge: p.badge || '',
          image: primaryImg,
          imageUrl: primaryImg,
          image_path: primaryImg,
          images: imagesArr,
          variants: variantsArr,
          ...(safeParsedMeta ? { metadata: safeParsedMeta } : {}),
          rating: Number.isFinite(storedRatingRaw) ? storedRatingRaw : 0,
          reviewsCount: Number.isFinite(storedReviewsCountRaw) ? storedReviewsCountRaw : 0,
          ...(Number.isFinite(savedAmazonRatingRaw) && savedAmazonRatingRaw > 0 && savedAmazonRatingRaw <= 5
            ? { amazonRating: Math.round(savedAmazonRatingRaw * 10) / 10 }
            : {}),
          ...(Number.isFinite(savedAmazonCountRaw) && savedAmazonCountRaw > 0
            ? { amazonReviewsCount: Math.round(savedAmazonCountRaw) }
            : {}),
          createdAt: p.createdAt || p.created_at || new Date().toISOString(),
        };
      });

      // Read-only aggregation of product_reviews counts & average ratings
      const reviewSummariesMap: Record<string, { count: number; averageRating: number }> = {};
      try {
        const revAgg = await env.DB.prepare(
          'SELECT product_id, COUNT(*) AS review_count, AVG(rating) AS avg_rating FROM product_reviews GROUP BY product_id'
        ).all();
        if (Array.isArray(revAgg?.results)) {
          for (const row of revAgg.results) {
            const pid = String(row?.product_id || '').trim();
            const cnt = Number(row?.review_count) || 0;
            const avg = Number(row?.avg_rating) || 0;
            if (pid && cnt > 0 && avg > 0) {
              reviewSummariesMap[pid] = {
                count: cnt,
                averageRating: Math.round(avg * 10) / 10,
              };
            }
          }
        }
      } catch {}

      // Read-only merge of saved Amazon rating metadata from store_kv (if present)
      try {
        const ratingsKv = await env.DB.prepare("SELECT value FROM store_kv WHERE key = 'product_ratings'").first();
        if (ratingsKv?.value) {
          const ratingsMap = typeof ratingsKv.value === 'string' ? JSON.parse(ratingsKv.value) : ratingsKv.value;
          if (ratingsMap && typeof ratingsMap === 'object') {
            for (const prod of products) {
              const savedMeta = ratingsMap[String(prod.id)];
              if (savedMeta && typeof savedMeta === 'object') {
                if (!prod.amazonRating && Number(savedMeta.amazonRating) > 0 && Number(savedMeta.amazonRating) <= 5) {
                  prod.amazonRating = Math.round(Number(savedMeta.amazonRating) * 10) / 10;
                }
                if (!prod.amazonReviewsCount && Number(savedMeta.amazonReviewsCount) > 0) {
                  prod.amazonReviewsCount = Math.round(Number(savedMeta.amazonReviewsCount));
                }
              }
            }
          }
        }
      } catch {}

      // Read-only merge of Google Merchant Center sync status for authenticated admins only
      if (isAdminCaller) {
        try {
          const merchantKv = await env.DB.prepare("SELECT value FROM store_kv WHERE key = 'merchant_sync_state'").first();
          if (merchantKv?.value) {
            const merchantMap = typeof merchantKv.value === 'string' ? JSON.parse(merchantKv.value) : merchantKv.value;
            if (merchantMap && typeof merchantMap === 'object' && !Array.isArray(merchantMap)) {
              for (const prod of products) {
                const syncEntry = merchantMap[String(prod.id)];
                if (syncEntry && typeof syncEntry === 'object') {
                  prod.merchant_sync_status =
                    syncEntry.merchant_sync_status === 'synced' || syncEntry.merchant_sync_status === 'error'
                      ? syncEntry.merchant_sync_status
                      : 'idle';
                  prod.merchant_last_synced_at = syncEntry.merchant_last_synced_at || null;
                  prod.merchant_last_error = syncEntry.merchant_last_error || null;
                }
              }
            }
          }
        } catch {}
      }

      // Sort newest first
      products.sort((a: any, b: any) => {
        const tA = new Date(a.createdAt || 0).getTime();
        const tB = new Date(b.createdAt || 0).getTime();
        return tB - tA;
      });

      return jsonResponse({
        success: true,
        count: products.length,
        total,
        products,
        results: products,
        product_views: viewsMap,
        review_summaries: reviewSummariesMap,
      }, 200, !isAdminCaller);
    }

    // 2. POST / PUT: Add or Update a product safely without data destruction (Admin Only)
    if (request.method === 'POST' || request.method === 'PUT') {
      const auth = await verifyAdminRequestDetailed(request, env);
      if (!auth.authorized) {
        return jsonResponse(
          { success: false, error: auth.reason || 'Unauthorized: Admin access required' },
          auth.status,
          false,
          authCorsHeaders
        );
      }

      await ensureIndexes(env.DB);

      const body = await request.json<any>().catch(() => null);
      if (!body) {
        return jsonResponse({ success: false, error: 'Invalid JSON payload' }, 400, false, authCorsHeaders);
      }

      const rawList = Array.isArray(body) ? body : (body.products || [body]);
      const savedProducts: any[] = [];

      // Discover which columns exist in the table so queries never fail on missing columns
      const tableColumns = await getProductsTableColumns(env.DB);

      for (const product of rawList) {
        if (!product || typeof product !== 'object') continue;

        const id = String(product.id || `prod_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`);

        // Critical Fix for NOT NULL constraint on products.name:
        // Always provide a fallback for name from title, titleKa, or 'Product'
        const titleVal = stripAlibabaSuffix(String(product.title || product.name || product.titleKa || 'Product').trim());
        const nameVal = stripAlibabaSuffix(String(product.name || product.title || product.titleKa || 'Product').trim());
        const titleKaVal = stripAlibabaSuffix(String(product.titleKa || product.title_ka || titleVal).trim());

        const descriptionVal = String(product.description || product.description_en || '').trim();
        const descriptionKaVal = String(product.descriptionKa || product.description_ka || '').trim();

        const priceVal = Number(product.price) || 0;
        const origPriceVal = Number(
          product.origPrice ?? product.orig_price ?? product.original_price ?? product.originalPrice ?? 0
        );

        const categoryVal = String(product.category || 'general').trim();
        const stockVal = product.stock !== undefined ? Number(product.stock) : 10;
        const viewsVal = Number(product.views) || 0;
        const badgeVal = String(product.badge || '').trim();
        const slugVal = String(product.customSlug || product.slug || id).trim();

        // Safe image resolution:
        let imagesArr: string[] = [];
        if (Array.isArray(product.images) && product.images.length > 0) {
          imagesArr = product.images;
        } else if (typeof product.images === 'string') {
          try { imagesArr = JSON.parse(product.images); } catch {}
        } else if (typeof product.images_json === 'string') {
          try { imagesArr = JSON.parse(product.images_json); } catch {}
        }

        const primaryImg = String(product.imageUrl || product.image || product.image_path || imagesArr[0] || '').trim();
        if (imagesArr.length === 0 && primaryImg) {
          imagesArr = [primaryImg];
        }
        const imagesJsonVal = JSON.stringify(imagesArr);
        let variantsArr: any[] = [];
        if (Array.isArray(product.variants)) {
          variantsArr = product.variants;
        } else if (typeof product.variants === 'string') {
          try {
            const parsed = JSON.parse(product.variants);
            if (Array.isArray(parsed)) variantsArr = parsed;
          } catch {}
        }
        const variantsJsonVal = JSON.stringify(variantsArr);
        const nowIso = new Date().toISOString();

        const ratingValRaw = Number(product.rating ?? 0);
        const ratingVal = Number.isFinite(ratingValRaw) && ratingValRaw > 0 && ratingValRaw <= 5
          ? Math.round(ratingValRaw * 10) / 10
          : 0;
        const reviewsCountValRaw = Number(product.reviewsCount ?? product.reviews_count ?? product.review_count ?? 0);
        const reviewsCountVal = Number.isFinite(reviewsCountValRaw) && reviewsCountValRaw > 0
          ? Math.round(reviewsCountValRaw)
          : 0;
        const amazonRatingValRaw = Number(
          product.amazonRating ?? product.amazon_rating ?? product.metadata?.amazonRating ?? 0
        );
        const amazonRatingVal = Number.isFinite(amazonRatingValRaw) && amazonRatingValRaw > 0 && amazonRatingValRaw <= 5
          ? Math.round(amazonRatingValRaw * 10) / 10
          : 0;
        const amazonCountValRaw = Number(
          product.amazonReviewsCount ?? product.amazon_reviews_count ?? product.metadata?.amazonReviewsCount ?? 0
        );
        const amazonCountVal = Number.isFinite(amazonCountValRaw) && amazonCountValRaw > 0
          ? Math.round(amazonCountValRaw)
          : 0;

        // Preserve existing type/digitalFile on partial updates when omitted by caller
        let existingRowForMerge: any = null;
        try {
          existingRowForMerge = await env.DB.prepare('SELECT * FROM products WHERE id = ?').bind(id).first();
        } catch {}

        // Also inspect store_kv['products'] so optional digital metadata is never lost when table lacks columns
        let existingKvForMerge: any = null;
        try {
          const kvRow: any = await env.DB.prepare("SELECT value FROM store_kv WHERE key = 'products'").first().catch(() => null);
          if (kvRow?.value) {
            const parsedKv = typeof kvRow.value === 'string' ? JSON.parse(kvRow.value) : kvRow.value;
            if (Array.isArray(parsedKv)) {
              existingKvForMerge = parsedKv.find((item: any) => String(item?.id) === String(id)) || null;
            }
          }
        } catch {}

        let existingMeta: Record<string, any> = {};
        if (existingKvForMerge?.metadata) {
          if (typeof existingKvForMerge.metadata === 'string' && existingKvForMerge.metadata.trim()) {
            try { existingMeta = { ...JSON.parse(existingKvForMerge.metadata) }; } catch {}
          } else if (typeof existingKvForMerge.metadata === 'object') {
            existingMeta = { ...existingKvForMerge.metadata };
          }
        }
        if (existingRowForMerge?.metadata) {
          if (typeof existingRowForMerge.metadata === 'string' && existingRowForMerge.metadata.trim()) {
            try { existingMeta = { ...existingMeta, ...JSON.parse(existingRowForMerge.metadata) }; } catch {}
          } else if (typeof existingRowForMerge.metadata === 'object') {
            existingMeta = { ...existingMeta, ...existingRowForMerge.metadata };
          }
        }

        let mergedMeta: Record<string, any> = { ...existingMeta };
        if (product.metadata && typeof product.metadata === 'object') {
          mergedMeta = { ...existingMeta, ...product.metadata };
        } else if (typeof product.metadata === 'string' && product.metadata.trim()) {
          try { mergedMeta = { ...existingMeta, ...JSON.parse(product.metadata) }; } catch {}
        }

        const incomingRawType =
          product.type ??
          product.productType ??
          product.product_type ??
          (product.metadata && typeof product.metadata === 'object' ? product.metadata.type : undefined);
        const existingRawType =
          existingRowForMerge?.type ??
          existingRowForMerge?.product_type ??
          existingRowForMerge?.productType ??
          existingMeta?.type ??
          existingKvForMerge?.type ??
          existingKvForMerge?.product_type ??
          existingKvForMerge?.productType;
        const resolvedRawType = String(incomingRawType ?? existingRawType ?? 'physical')
          .trim()
          .toLowerCase();
        const productTypeVal: 'physical' | 'digital' = resolvedRawType === 'digital' ? 'digital' : 'physical';

        const weightKgRaw = Number(product.weightKg ?? product.weight_kg ?? mergedMeta.weightKg ?? 0);
        const weightKgVal =
          productTypeVal === 'physical' && Number.isFinite(weightKgRaw) && weightKgRaw > 0
            ? weightKgRaw
            : undefined;

        mergedMeta.type = productTypeVal;
        if (weightKgVal !== undefined) {
          mergedMeta.weightKg = weightKgVal;
        } else if (productTypeVal === 'digital') {
          delete mergedMeta.weightKg;
        }

        if (productTypeVal === 'digital') {
          let existingDigitalFile: any =
            existingRowForMerge?.digitalFile ??
            existingRowForMerge?.digital_file ??
            existingMeta?.digitalFile ??
            existingKvForMerge?.digitalFile ??
            existingKvForMerge?.digital_file ??
            null;
          if (typeof existingDigitalFile === 'string') {
            try { existingDigitalFile = JSON.parse(existingDigitalFile); } catch { existingDigitalFile = null; }
          }
          const incomingDigitalExplicitNull =
            Object.prototype.hasOwnProperty.call(product, 'digitalFile') && product.digitalFile === null;
          const rawIncomingFile =
            product.digitalFile && typeof product.digitalFile === 'object'
              ? product.digitalFile
              : (!incomingDigitalExplicitNull ? existingDigitalFile : null);
          if (rawIncomingFile && typeof rawIncomingFile === 'object') {
            const rawPath = String(rawIncomingFile.storagePath || existingDigitalFile?.storagePath || '').trim();
            mergedMeta.digitalFile = {
              ...(rawPath.startsWith('digital/') && !rawPath.includes('..') ? { storagePath: rawPath } : {}),
              fileName: String(rawIncomingFile.fileName || 'download.zip'),
              sizeBytes: Math.max(0, Number(rawIncomingFile.sizeBytes) || 0),
              mimeType: String(rawIncomingFile.mimeType || 'application/zip'),
              maxDownloads: Math.max(1, Math.round(Number(rawIncomingFile.maxDownloads) || 5)),
              version: String(rawIncomingFile.version || '1.0'),
            };
          } else {
            delete mergedMeta.digitalFile;
          }
        } else {
          delete mergedMeta.digitalFile;
        }
        const metadataJsonVal = JSON.stringify(mergedMeta);

        // Dictionary of all possible candidate values mapped to standard SQLite column names
        const candidateMap: Record<string, any> = {
          id: id,
          name: nameVal,
          title: titleVal,
          title_ka: titleKaVal,
          name_ka: titleKaVal,
          description: descriptionVal,
          description_en: descriptionVal,
          description_ka: descriptionKaVal,
          price: priceVal,
          orig_price: origPriceVal,
          original_price: origPriceVal,
          category: categoryVal,
          stock: stockVal,
          views: viewsVal,
          badge: badgeVal,
          type: productTypeVal,
          product_type: productTypeVal,
          weight_kg: weightKgVal ?? null,
          digital_file: mergedMeta.digitalFile ? JSON.stringify(mergedMeta.digitalFile) : null,
          rating: ratingVal,
          reviews_count: reviewsCountVal,
          review_count: reviewsCountVal,
          reviewscount: reviewsCountVal,
          amazon_rating: amazonRatingVal,
          amazonrating: amazonRatingVal,
          amazon_reviews_count: amazonCountVal,
          amazonreviewscount: amazonCountVal,
          metadata: metadataJsonVal,
          specs: Array.isArray(product.specs)
            ? JSON.stringify(product.specs)
            : (typeof product.specs === 'string' ? product.specs : '[]'),
          features: Array.isArray(product.features)
            ? JSON.stringify(product.features)
            : (typeof product.features === 'string' ? product.features : '[]'),
          features_en: Array.isArray(product.features_en)
            ? JSON.stringify(product.features_en)
            : (typeof product.features_en === 'string' ? product.features_en : '[]'),
          features_ka: Array.isArray(product.features_ka)
            ? JSON.stringify(product.features_ka)
            : (typeof product.features_ka === 'string' ? product.features_ka : '[]'),
          videos: Array.isArray(product.videos)
            ? JSON.stringify(product.videos)
            : (typeof product.videos === 'string' ? product.videos : '[]'),
          image: primaryImg,
          imageurl: primaryImg,
          image_url: primaryImg,
          image_path: primaryImg,
          images: imagesJsonVal,
          images_json: imagesJsonVal,
          variants: variantsJsonVal,
          slug: slugVal,
          customslug: slugVal,
          custom_slug: slugVal,
          createdat: product.createdAt || product.created_at || nowIso,
          created_at: product.createdAt || product.created_at || nowIso,
          updatedat: nowIso,
          updated_at: nowIso,
        };

        // Determine which columns will actually be used:
        let activeCols: string[] = [];
        let activeVals: any[] = [];

        if (tableColumns.size > 0) {
          // Dynamically filter ONLY columns that exist in the live database schema
          for (const [colName, val] of Object.entries(candidateMap)) {
            if (tableColumns.has(colName.toLowerCase())) {
              activeCols.push(colName);
              activeVals.push(val);
            }
          }

          // Safety guard: Ensure 'id' and 'name' are present if table has them
          if (tableColumns.has('id') && !activeCols.includes('id')) {
            activeCols.unshift('id');
            activeVals.unshift(id);
          }
          if (tableColumns.has('name') && !activeCols.includes('name')) {
            activeCols.push('name');
            activeVals.push(nameVal);
          }
        } else {
          // Fallback if PRAGMA table_info is unavailable
          activeCols = ['id', 'name', 'title', 'price', 'description', 'category', 'image', 'stock'];
          activeVals = [id, nameVal, titleVal, priceVal, descriptionVal, categoryVal, primaryImg, stockVal];
        }

        // Generate non-destructive INSERT ... ON CONFLICT(id) DO UPDATE SET ...
        const placeholders = activeCols.map(() => '?').join(', ');
        const updateClauses = activeCols
          .filter(col => col.toLowerCase() !== 'id')
          .map(col => `${col} = excluded.${col}`)
          .join(', ');

        const insertSql = `
          INSERT INTO products (${activeCols.join(', ')})
          VALUES (${placeholders})
          ON CONFLICT(id) DO UPDATE SET
            ${updateClauses}
        `;

        try {
          await env.DB.prepare(insertSql).bind(...activeVals).run();
        } catch (dbErr: any) {
          console.warn('[D1 ON CONFLICT insert attempt failed, trying fallback]:', dbErr);

          // Secondary Fallback: If ON CONFLICT target syntax or constraint behaves differently,
          // check if row exists, then execute safe UPDATE or INSERT
          const existingRow = await env.DB.prepare('SELECT id FROM products WHERE id = ?').bind(id).first().catch(() => null);

          if (existingRow) {
            const updateCols = activeCols.filter(col => col.toLowerCase() !== 'id');
            const updateSetClauses = updateCols.map(col => `${col} = ?`).join(', ');
            const updateVals = updateCols.map(c => candidateMap[c]);
            updateVals.push(id);

            await env.DB.prepare(`UPDATE products SET ${updateSetClauses} WHERE id = ?`)
              .bind(...updateVals)
              .run();
          } else {
            await env.DB.prepare(`INSERT INTO products (${activeCols.join(', ')}) VALUES (${placeholders})`)
              .bind(...activeVals)
              .run();
          }
        }

        savedProducts.push({
          id,
          type: productTypeVal,
          ...(weightKgVal !== undefined ? { weightKg: weightKgVal } : {}),
          ...(mergedMeta.digitalFile ? { digitalFile: mergedMeta.digitalFile } : {}),
          name: nameVal,
          title: titleVal,
          titleKa: titleKaVal,
          price: priceVal,
          origPrice: origPriceVal,
          description: descriptionVal,
          descriptionKa: descriptionKaVal,
          category: categoryVal,
          stock: stockVal,
          badge: badgeVal,
          rating: ratingVal,
          reviewsCount: reviewsCountVal,
          ...(amazonRatingVal > 0 ? { amazonRating: amazonRatingVal } : {}),
          ...(amazonCountVal > 0 ? { amazonReviewsCount: amazonCountVal } : {}),
          imageUrl: primaryImg,
          image: primaryImg,
          images: imagesArr,
          variants: variantsArr,
          ...(Array.isArray(product.features) ? { features: product.features } : {}),
          ...(Array.isArray(product.features_en) ? { features_en: product.features_en } : {}),
          ...(Array.isArray(product.features_ka) ? { features_ka: product.features_ka } : {}),
          ...(Array.isArray(product.videos) ? { videos: product.videos } : {}),
          ...(product.sourcePlatform ? { sourcePlatform: product.sourcePlatform } : {}),
          ...(product.productOrigin ? { productOrigin: product.productOrigin } : {}),
          ...(product.sourceUrl ? { sourceUrl: product.sourceUrl } : {}),
          ...(Array.isArray(product.specs) ? { specs: product.specs } : {}),
          metadata: mergedMeta,
          createdAt: nowIso,
        });
      }

      // Persist authentic Amazon rating metadata for saved products into store_kv (if table exists)
      // without touching any unrelated products
      try {
        const amazonRatedEntries = savedProducts.filter(
          (sp: any) => (Number(sp.amazonRating) > 0) || (Number(sp.amazonReviewsCount) > 0)
        );
        if (amazonRatedEntries.length > 0) {
          let existingRatingsMap: Record<string, any> = {};
          const kvRow = await env.DB.prepare("SELECT value FROM store_kv WHERE key = 'product_ratings'").first().catch(() => null);
          if (kvRow?.value) {
            try {
              const parsedKv = typeof kvRow.value === 'string' ? JSON.parse(kvRow.value) : kvRow.value;
              if (parsedKv && typeof parsedKv === 'object') existingRatingsMap = parsedKv;
            } catch {}
          }
          for (const sp of amazonRatedEntries) {
            existingRatingsMap[String(sp.id)] = {
              ...(Number(sp.amazonRating) > 0 ? { amazonRating: sp.amazonRating } : {}),
              ...(Number(sp.amazonReviewsCount) > 0 ? { amazonReviewsCount: sp.amazonReviewsCount } : {}),
            };
          }
          await env.DB.prepare(`
            INSERT INTO store_kv (key, value) VALUES ('product_ratings', ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value
          `).bind(JSON.stringify(existingRatingsMap)).run().catch(() => {});
        }
      } catch {}

      // Keep store_kv['products'] synced WITHOUT dropping type/digitalFile/metadata,
      // and bump store_kv['last_updated'] so /api/store/sync?since=... invalidates immediately.
      try {
        const existingKvMap = new Map<string, any>();
        const prevKvRow: any = await env.DB.prepare("SELECT value FROM store_kv WHERE key = 'products'").first().catch(() => null);
        if (prevKvRow?.value) {
          const parsedPrev = typeof prevKvRow.value === 'string' ? JSON.parse(prevKvRow.value) : prevKvRow.value;
          if (Array.isArray(parsedPrev)) {
            for (const item of parsedPrev) {
              if (item && item.id !== undefined && item.id !== null) {
                existingKvMap.set(String(item.id), item);
              }
            }
          }
        }
        const savedById = new Map<string, any>(savedProducts.map((sp: any) => [String(sp.id), sp]));

        const allQuery = await env.DB.prepare('SELECT * FROM products').all().catch(() => ({ results: [] }));
        const mergedKvProducts: any[] = [];
        const seenIds = new Set<string>();

        if (Array.isArray(allQuery?.results) && allQuery.results.length > 0) {
          for (const row of allQuery.results) {
            const rid = String(row.id);
            seenIds.add(rid);
            const saved = savedById.get(rid);
            const prevKv = existingKvMap.get(rid);
            if (saved) {
              mergedKvProducts.push({ ...row, ...saved });
            } else if (prevKv) {
              const prevType = prevKv.type ?? prevKv.metadata?.type;
              mergedKvProducts.push({
                ...row,
                ...(row.type == null && prevType ? { type: prevType } : {}),
                ...(row.digitalFile == null && row.digital_file == null && prevKv.digitalFile ? { digitalFile: prevKv.digitalFile } : {}),
                ...(row.weightKg == null && row.weight_kg == null && prevKv.weightKg !== undefined ? { weightKg: prevKv.weightKg } : {}),
                ...(row.metadata == null && prevKv.metadata ? { metadata: prevKv.metadata } : {}),
              });
            } else {
              mergedKvProducts.push(row);
            }
          }
        }
        for (const sp of savedProducts) {
          const sid = String(sp.id);
          if (!seenIds.has(sid)) {
            mergedKvProducts.unshift(sp);
          }
        }

        if (mergedKvProducts.length > 0) {
          await env.DB.prepare(`
            INSERT INTO store_kv (key, value) VALUES ('products', ?)
            ON CONFLICT(key) DO UPDATE SET value = excluded.value
          `).bind(JSON.stringify(mergedKvProducts)).run().catch(() => {});
        }
        await env.DB.prepare(`
          INSERT INTO store_kv (key, value) VALUES ('last_updated', ?)
          ON CONFLICT(key) DO UPDATE SET value = excluded.value
        `).bind(new Date().toISOString()).run().catch(() => {});
      } catch (kvErr) {
        // Optional store_kv table
      }

      return jsonResponse({
        success: true,
        product: savedProducts[0],
        products: savedProducts,
        count: savedProducts.length,
      }, request.method === 'POST' ? 201 : 200, false, authCorsHeaders);
    }

    // 3. DELETE: Remove single product by ID safely (Admin Only)
    if (request.method === 'DELETE') {
      const auth = await verifyAdminRequestDetailed(request, env);
      if (!auth.authorized) {
        return jsonResponse(
          { success: false, error: auth.reason || 'Unauthorized: Admin access required' },
          auth.status,
          false,
          authCorsHeaders
        );
      }

      const url = new URL(request.url);
      let id = url.searchParams.get('id') || url.searchParams.get('productId') || '';

      if (!id) {
        const body = await request.json<any>().catch(() => null);
        if (body) id = body.id || body.productId || '';
      }

      if (!id) {
        return jsonResponse({ success: false, error: 'Product ID is required for deletion' }, 400, false, authCorsHeaders);
      }

      await env.DB.prepare('DELETE FROM products WHERE id = ?').bind(id).run();
      try {
        const prevKvRow: any = await env.DB.prepare("SELECT value FROM store_kv WHERE key = 'products'").first().catch(() => null);
        if (prevKvRow?.value) {
          const parsedPrev = typeof prevKvRow.value === 'string' ? JSON.parse(prevKvRow.value) : prevKvRow.value;
          if (Array.isArray(parsedPrev)) {
            const filtered = parsedPrev.filter((p: any) => String(p?.id) !== String(id));
            await env.DB.prepare(`
              INSERT INTO store_kv (key, value) VALUES ('products', ?)
              ON CONFLICT(key) DO UPDATE SET value = excluded.value
            `).bind(JSON.stringify(filtered)).run().catch(() => {});
          }
        }
        await env.DB.prepare(`
          INSERT INTO store_kv (key, value) VALUES ('last_updated', ?)
          ON CONFLICT(key) DO UPDATE SET value = excluded.value
        `).bind(new Date().toISOString()).run().catch(() => {});
      } catch {}
      return jsonResponse({ success: true, deletedId: id }, 200, false, authCorsHeaders);
    }

    return jsonResponse({ success: false, error: `Method ${request.method} Not Allowed` }, 405);
  } catch (err: any) {
    console.error('[D1 /api/products Error]:', err);
    return jsonResponse({
      success: false,
      error: err?.message || 'Database operation error',
    }, 500);
  }
};

export const onRequestGet = onRequest;
export const onRequestPost = onRequest;
export const onRequestPut = onRequest;
export const onRequestDelete = onRequest;
export const onRequestOptions = onRequest;
