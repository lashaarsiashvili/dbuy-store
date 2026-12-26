/**
 * Cloudflare Pages Function: /api/product/[id].ts
 * Fetches a single product from Cloudflare D1 using prepared statements with parameter binding.
 * Implements slug normalization, null checks, 404 handling, and batch operations.
 */

import { verifyAdminRequestDetailed, getOrderCorsHeaders } from '../../_helpers/ordersDb';

export interface Env {
  DB: {
    prepare(query: string): {
      bind(...values: any[]): any;
      all<T = any>(): Promise<{ results: T[]; [key: string]: any }>;
      first<T = any>(colName?: string): Promise<T | null>;
      run(): Promise<any>;
    };
    batch(statements: any[]): Promise<any[]>;
  };
  [key: string]: any;
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Slug, x-admin-key, X-Requested-With',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-cache, no-store, must-revalidate, max-age=0',
  'Pragma': 'no-cache',
  'Expires': '0',
};

const ASSET_BASE_URL = "https://raw.githubusercontent.com/lashaarsiashvili/dbuy-store/main/public";

function normalizeSlug(text: string): string {
  if (!text) return '';
  return String(text)
    .toLowerCase()
    .trim()
    .replace(/[^\w\s\u10A0-\u10FF-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

export const onRequest = async (context: {
  request: Request;
  env: Env;
  params: Record<string, string | string[]>;
}): Promise<Response> => {
  const { request, env, params } = context;
  const authCorsHeaders = { ...getOrderCorsHeaders(request), 'Content-Type': 'application/json' };

  if (request.method === 'OPTIONS') {
    const origin = request.headers.get('Origin');
    return new Response(null, { status: 204, headers: origin ? authCorsHeaders : CORS_HEADERS });
  }

  if (request.method !== 'GET' && request.method !== 'DELETE') {
    return new Response(
      JSON.stringify({ success: false, error: `Method ${request.method} Not Allowed` }),
      { status: 405, headers: CORS_HEADERS }
    );
  }

  // Validate D1 connection
  if (!env || !env.DB || typeof env.DB.prepare !== 'function') {
    return new Response(
      JSON.stringify({ success: false, error: 'Cloudflare D1 database connection unavailable' }),
      { status: 500, headers: CORS_HEADERS }
    );
  }

  let rawId = '';
  if (params.id) {
    rawId = Array.isArray(params.id) ? params.id[0] : String(params.id);
  } else {
    const url = new URL(request.url);
    const segments = url.pathname.replace(/^\/+|\/+$/g, '').split('/');
    rawId = segments[2] || '';
  }

  if (!rawId) {
    return new Response(
      JSON.stringify({ success: false, error: 'Product ID or slug is required' }),
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const decodedId = decodeURIComponent(rawId).trim();
  const normalizedSlug = normalizeSlug(decodedId);

  if (request.method === 'DELETE') {
    const auth = await verifyAdminRequestDetailed(request, env);
    if (!auth.authorized) {
      return new Response(
        JSON.stringify({ success: false, error: auth.reason || 'Unauthorized: Admin access required' }),
        { status: auth.status, headers: authCorsHeaders }
      );
    }

    try {
      const res = await env.DB.prepare(
        "DELETE FROM products WHERE id = ? OR slug = ?"
      )
        .bind(decodedId, normalizedSlug)
        .run();

      // Keep store_kv['products'] and last_updated in sync on delete
      try {
        const kvRow: any = await env.DB.prepare("SELECT value FROM store_kv WHERE key = 'products'").first().catch(() => null);
        if (kvRow?.value) {
          const parsedKv = typeof kvRow.value === 'string' ? JSON.parse(kvRow.value) : kvRow.value;
          if (Array.isArray(parsedKv)) {
            const filtered = parsedKv.filter((p: any) => {
              if (!p) return false;
              const pid = String(p.id || '').trim();
              const pslug = normalizeSlug(String(p.slug || p.customSlug || ''));
              return pid !== decodedId && (!normalizedSlug || pslug !== normalizedSlug);
            });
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

      return new Response(
        JSON.stringify({ success: true, deleted: decodedId, result: res }),
        { status: 200, headers: authCorsHeaders }
      );
    } catch (err: any) {
      console.error('[Cloudflare D1 /api/product DELETE] Query error:', err);
      return new Response(
        JSON.stringify({ success: false, error: err?.message || 'Database deletion error' }),
        { status: 500, headers: authCorsHeaders }
      );
    }
  }

  try {
    // Strictly use prepared statement with parameter binding against SQL injection
    const product = await env.DB.prepare(
      "SELECT * FROM products WHERE id = ? OR slug = ? OR lower(name) LIKE ?"
    )
      .bind(decodedId, normalizedSlug, `%${normalizedSlug}%`)
      .first();

    if (!product) {
      return new Response(
        JSON.stringify({ success: false, error: `Product not found: ${decodedId}` }),
        { status: 404, headers: CORS_HEADERS }
      );
    }

    const adminAuth = await verifyAdminRequestDetailed(request, env).catch(() => ({ authorized: false }));
    const isAdminCaller = Boolean(adminAuth?.authorized);
    const p: any = product;

    let parsedMeta: Record<string, any> = {};
    if (p.metadata) {
      if (typeof p.metadata === 'string') {
        try { parsedMeta = JSON.parse(p.metadata); } catch { parsedMeta = {}; }
      } else if (typeof p.metadata === 'object') {
        parsedMeta = { ...p.metadata };
      }
    }

    // Fallback to store_kv['products'] metadata if D1 products row lacks type/digital_file/metadata columns
    let kvProductFallback: any = null;
    if (p.type == null && p.product_type == null && p.productType == null && parsedMeta?.type == null) {
      try {
        const kvRow: any = await env.DB.prepare("SELECT value FROM store_kv WHERE key = 'products'").first().catch(() => null);
        if (kvRow?.value) {
          const parsedKv = typeof kvRow.value === 'string' ? JSON.parse(kvRow.value) : kvRow.value;
          if (Array.isArray(parsedKv)) {
            kvProductFallback = parsedKv.find((item: any) => String(item?.id) === String(p.id)) || null;
            if (kvProductFallback?.metadata && typeof kvProductFallback.metadata === 'object') {
              parsedMeta = { ...kvProductFallback.metadata, ...parsedMeta };
            }
          }
        }
      } catch {}
    }

    const rawTypeVal = String(
      p.type ??
        p.product_type ??
        p.productType ??
        parsedMeta?.type ??
        kvProductFallback?.type ??
        kvProductFallback?.metadata?.type ??
        'physical'
    )
      .trim()
      .toLowerCase();
    const productType: 'physical' | 'digital' = rawTypeVal === 'digital' ? 'digital' : 'physical';

    let rawDigitalFile =
      p.digitalFile ??
      p.digital_file ??
      parsedMeta?.digitalFile ??
      kvProductFallback?.digitalFile ??
      kvProductFallback?.metadata?.digitalFile ??
      null;
    if (typeof rawDigitalFile === 'string') {
      try { rawDigitalFile = JSON.parse(rawDigitalFile); } catch { rawDigitalFile = null; }
    }
    const safeDigitalFile =
      productType === 'digital' && rawDigitalFile && typeof rawDigitalFile === 'object'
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

    parsedMeta.type = productType;
    if (productType === 'digital') {
      delete parsedMeta.weightKg;
      if (safeDigitalFile) parsedMeta.digitalFile = safeDigitalFile;
      else delete parsedMeta.digitalFile;
    } else {
      delete parsedMeta.digitalFile;
    }

    const weightRaw = Number(p.weightKg ?? p.weight_kg ?? parsedMeta?.weightKg ?? kvProductFallback?.weightKg ?? 0);
    const weightKg =
      productType === 'physical' && Number.isFinite(weightRaw) && weightRaw > 0
        ? weightRaw
        : undefined;

    let imageUrl = p.image || p.image_url || '';

    const enrichedProduct: Record<string, any> = {
      ...p,
      type: productType,
      ...(safeDigitalFile ? { digitalFile: safeDigitalFile } : {}),
      ...(weightKg !== undefined ? { weightKg } : {}),
      metadata: parsedMeta,
      image: imageUrl,
      image_url: imageUrl,
    };
    if (productType === 'physical') {
      delete enrichedProduct.digitalFile;
    } else {
      delete enrichedProduct.weightKg;
    }

    return new Response(
      JSON.stringify({ success: true, product: enrichedProduct }),
      {
        status: 200,
        headers: {
          ...CORS_HEADERS,
          'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
          'Pragma': 'no-cache',
          'Expires': '0',
          Vary: 'Authorization, Cookie, Origin',
        },
      }
    );
  } catch (error: any) {
    console.error('[Cloudflare D1 /api/product] Query error:', error);
    return new Response(
      JSON.stringify({ success: false, error: error?.message || 'Database query error' }),
      { status: 500, headers: CORS_HEADERS }
    );
  }
};
