// Cloudflare Pages Function: /api/admin/supplier-vault
// Provides secure, authenticated Cloudflare D1 persistence for Supplier Vault entries
// and settings with Cache-Control: no-store and strict admin role authorization.
// STRICT SAFETY: Only reads/writes `supplier_vault` and `store_kv` ('supplier_vault_settings').
// Never touches `products`, `orders`, `billboards`, `product_reviews`, or R2.

import { verifyAdminRequest, getOrderCorsHeaders } from '../../_helpers/ordersDb';

export const onRequestOptions = async (context: { request: Request }) => {
  const corsHeaders = getOrderCorsHeaders(context.request);
  return new Response(null, { status: 204, headers: corsHeaders });
};

async function ensureSupplierVaultTable(db: any): Promise<void> {
  try {
    await db.exec(`
      CREATE TABLE IF NOT EXISTS supplier_vault (
        product_id TEXT PRIMARY KEY,
        source_url TEXT DEFAULT '',
        supplier_price REAL,
        tax_fee_override_percent REAL,
        extra_shipping_cost REAL,
        source_platform TEXT DEFAULT '',
        updated_at TEXT DEFAULT ''
      );
    `);
    await db.exec(`
      CREATE TABLE IF NOT EXISTS store_kv (
        key TEXT PRIMARY KEY,
        value TEXT
      );
    `);
  } catch (err) {
    console.warn('[ensureSupplierVaultTable warning]:', err);
  }
}

export const onRequestGet = async (context: { request: Request; env: any }) => {
  const { request, env } = context;
  const corsHeaders = getOrderCorsHeaders(request);

  const isAdmin = await verifyAdminRequest(request, env);
  if (!isAdmin) {
    return new Response(JSON.stringify({ success: false, error: 'Unauthorized: Admin access required' }), {
      status: 403,
      headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }

  const db = env?.DB;
  if (!db || typeof db.prepare !== 'function') {
    return new Response(JSON.stringify({ success: true, vault: {}, settings: null }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }

  try {
    await ensureSupplierVaultTable(db);
    const { results } = await db.prepare('SELECT * FROM supplier_vault').all<{
      product_id: string;
      source_url: string;
      supplier_price: number | null;
      tax_fee_override_percent: number | null;
      extra_shipping_cost: number | null;
      source_platform: string;
      updated_at: string;
    }>();

    const vault: Record<string, any> = {};
    if (Array.isArray(results)) {
      for (const row of results) {
        if (row && row.product_id) {
          vault[row.product_id] = {
            product_id: row.product_id,
            source_url: row.source_url || '',
            supplier_price: row.supplier_price !== null && Number.isFinite(Number(row.supplier_price)) ? Number(row.supplier_price) : null,
            tax_fee_override_percent: row.tax_fee_override_percent !== null && Number.isFinite(Number(row.tax_fee_override_percent)) ? Number(row.tax_fee_override_percent) : null,
            extra_shipping_cost: row.extra_shipping_cost !== null && Number.isFinite(Number(row.extra_shipping_cost)) ? Number(row.extra_shipping_cost) : null,
            source_platform: row.source_platform || undefined,
            updated_at: row.updated_at || new Date().toISOString(),
          };
        }
      }
    }

    let settings: { globalTaxFeePercent: number } | null = null;
    try {
      const kvRow: any = await db
        .prepare("SELECT value FROM store_kv WHERE key = 'supplier_vault_settings'")
        .first()
        .catch(() => null);
      if (kvRow?.value) {
        const parsed = JSON.parse(kvRow.value);
        const pct = Number(parsed?.globalTaxFeePercent);
        if (Number.isFinite(pct) && pct >= 0 && pct <= 100) {
          settings = { globalTaxFeePercent: pct };
        }
      }
    } catch {}

    return new Response(JSON.stringify({ success: true, vault, settings }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ success: false, error: err?.message || 'Failed to load supplier vault' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }
};

export const onRequestPost = async (context: { request: Request; env: any }) => {
  const { request, env } = context;
  const corsHeaders = getOrderCorsHeaders(request);

  const isAdmin = await verifyAdminRequest(request, env);
  if (!isAdmin) {
    return new Response(JSON.stringify({ success: false, error: 'Unauthorized: Admin access required' }), {
      status: 403,
      headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }

  const db = env?.DB;
  if (!db || typeof db.prepare !== 'function') {
    return new Response(JSON.stringify({ success: false, error: 'Database unavailable' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }

  try {
    await ensureSupplierVaultTable(db);
    const body = await request.json<any>().catch(() => null);
    if (!body) {
      return new Response(JSON.stringify({ success: false, error: 'Invalid request body' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      });
    }

    const nowIso = new Date().toISOString();
    const entries = Array.isArray(body.vaultEntries)
      ? body.vaultEntries
      : body.product_id
      ? [body]
      : body.vault && typeof body.vault === 'object'
      ? Object.values(body.vault)
      : [];

    const hasSettings =
      body.settings &&
      typeof body.settings === 'object' &&
      typeof body.settings.globalTaxFeePercent === 'number' &&
      Number.isFinite(body.settings.globalTaxFeePercent);

    if (entries.length === 0 && !hasSettings) {
      return new Response(JSON.stringify({ success: false, error: 'No valid supplier vault entries provided' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      });
    }

    const stmt = db.prepare(`
      INSERT INTO supplier_vault (product_id, source_url, supplier_price, tax_fee_override_percent, extra_shipping_cost, source_platform, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(product_id) DO UPDATE SET
        source_url = excluded.source_url,
        supplier_price = excluded.supplier_price,
        tax_fee_override_percent = excluded.tax_fee_override_percent,
        extra_shipping_cost = excluded.extra_shipping_cost,
        source_platform = excluded.source_platform,
        updated_at = excluded.updated_at
    `);

    const boundStatements: any[] = [];
    for (const item of entries) {
      if (!item || !item.product_id) continue;
      const pid = String(item.product_id).trim();
      if (!pid) continue;
      const srcUrl = typeof item.source_url === 'string' ? item.source_url.trim() : '';
      const rawSupPrice = item.supplier_price;
      const supPrice =
        rawSupPrice !== null && rawSupPrice !== undefined && rawSupPrice !== '' && Number.isFinite(Number(rawSupPrice))
          ? Math.max(0, Number(rawSupPrice))
          : null;
      const rawTaxOv = item.tax_fee_override_percent;
      const taxOv =
        rawTaxOv !== null && rawTaxOv !== undefined && rawTaxOv !== '' && Number.isFinite(Number(rawTaxOv))
          ? Math.min(100, Math.max(0, Number(rawTaxOv)))
          : null;
      const rawExtraShip = item.extra_shipping_cost;
      const extraShip =
        rawExtraShip !== null && rawExtraShip !== undefined && rawExtraShip !== '' && Number.isFinite(Number(rawExtraShip))
          ? Math.max(0, Number(rawExtraShip))
          : null;
      const srcPlat = typeof item.source_platform === 'string' ? item.source_platform.trim() : '';
      const updatedAt = typeof item.updated_at === 'string' && item.updated_at ? item.updated_at : nowIso;

      boundStatements.push(stmt.bind(pid, srcUrl, supPrice, taxOv, extraShip, srcPlat, updatedAt));
    }

    if (boundStatements.length > 0) {
      if (typeof db.batch === 'function') {
        const CHUNK_SIZE = 80;
        for (let i = 0; i < boundStatements.length; i += CHUNK_SIZE) {
          await db.batch(boundStatements.slice(i, i + CHUNK_SIZE));
        }
      } else {
        for (const s of boundStatements) {
          await s.run();
        }
      }
    }

    if (hasSettings) {
      const pct = Math.min(100, Math.max(0, Number(body.settings.globalTaxFeePercent)));
      await db
        .prepare("INSERT OR REPLACE INTO store_kv (key, value) VALUES ('supplier_vault_settings', ?)")
        .bind(JSON.stringify({ globalTaxFeePercent: pct, updatedAt: nowIso }))
        .run();
    }

    return new Response(
      JSON.stringify({ success: true, count: boundStatements.length, updatedAt: nowIso }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      }
    );
  } catch (err: any) {
    return new Response(JSON.stringify({ success: false, error: err?.message || 'Failed to save supplier vault entries' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }
};
