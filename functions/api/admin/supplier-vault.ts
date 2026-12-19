// Cloudflare Pages Function: /api/admin/supplier-vault
// Provides secure, authenticated Cloudflare D1 persistence for Supplier Vault costs
// (`supplier_vault_costs` + backward-compatible additive sync to `supplier_vault`) and
// global tax/fee settings (`store_kv['supplier_vault_settings']`).
// Computes `net_profit` and `margin_percent` server-side using read-only `products.price`.
// STRICT SAFETY: Never modifies, deletes, or alters `products`, `orders`, `billboards`,
// `product_reviews`, analytics tables, or R2 buckets.

import { verifyAdminRequest, getOrderCorsHeaders } from '../../_helpers/ordersDb';

const DEFAULT_GLOBAL_TAX_FEE_PERCENT = 10;

export const onRequestOptions = async (context: { request: Request }) => {
  const corsHeaders = getOrderCorsHeaders(context.request);
  return new Response(null, { status: 204, headers: corsHeaders });
};

function jsonResponse(data: any, corsHeaders: Record<string, string>, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

function toFiniteNonNegative(val: any): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, n);
}

function toFinitePercent(val: any): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  return Math.min(100, Math.max(0, n));
}

function computeServerProfit(params: {
  sellingPrice: number;
  sourceCost: number | null;
  shippingCost: number | null;
  taxPercent: number | null;
  globalTaxFeePercent: number;
}) {
  const sellingPrice = Math.max(0, Number(params.sellingPrice) || 0);
  const effectiveTaxPct =
    params.taxPercent !== null && Number.isFinite(params.taxPercent)
      ? Math.min(100, Math.max(0, params.taxPercent))
      : Math.min(100, Math.max(0, Number(params.globalTaxFeePercent) || 0));
  const taxAmount = Math.round(sellingPrice * (effectiveTaxPct / 100) * 100) / 100;
  const extraShipping =
    params.shippingCost !== null && Number.isFinite(params.shippingCost)
      ? Math.max(0, params.shippingCost)
      : 0;
  const totalTaxAndFees = Math.round((taxAmount + extraShipping) * 100) / 100;

  if (params.sourceCost === null || !Number.isFinite(params.sourceCost)) {
    return {
      selling_price: sellingPrice,
      effective_tax_pct: effectiveTaxPct,
      tax_amount: taxAmount,
      total_fees: totalTaxAndFees,
      net_profit: null,
      margin_percent: null,
    };
  }

  const netProfit = Math.round((sellingPrice - params.sourceCost - totalTaxAndFees) * 100) / 100;
  const marginPercent =
    sellingPrice > 0 ? Math.round((netProfit / sellingPrice) * 1000) / 10 : null;

  return {
    selling_price: sellingPrice,
    effective_tax_pct: effectiveTaxPct,
    tax_amount: taxAmount,
    total_fees: totalTaxAndFees,
    net_profit: netProfit,
    margin_percent: marginPercent,
  };
}

function formatVaultEntry(
  row: {
    product_id: string;
    source_url?: string;
    source_cost?: number | null;
    shipping_cost?: number | null;
    tax_percent?: number | null;
    source_platform?: string;
    updated_at?: string;
  },
  sellingPrice: number,
  globalTaxFeePercent: number
) {
  const sourceCost = toFiniteNonNegative(row.source_cost);
  const shippingCost = toFiniteNonNegative(row.shipping_cost);
  const taxPercent = toFinitePercent(row.tax_percent);
  const calc = computeServerProfit({
    sellingPrice,
    sourceCost,
    shippingCost,
    taxPercent,
    globalTaxFeePercent,
  });

  return {
    product_id: row.product_id,
    source_url: typeof row.source_url === 'string' ? row.source_url : '',
    source_platform: typeof row.source_platform === 'string' && row.source_platform ? row.source_platform : undefined,
    // Canonical supplier_vault_costs fields
    source_cost: sourceCost,
    shipping_cost: shippingCost,
    tax_percent: taxPercent,
    // Backward-compatible aliases used by existing UI code
    supplier_price: sourceCost,
    extra_shipping_cost: shippingCost,
    tax_fee_override_percent: taxPercent,
    // Server-computed profit fields
    selling_price: calc.selling_price,
    effective_tax_pct: calc.effective_tax_pct,
    tax_amount: calc.tax_amount,
    total_fees: calc.total_fees,
    net_profit: calc.net_profit,
    margin_percent: calc.margin_percent,
    updated_at: row.updated_at || new Date().toISOString(),
  };
}

async function ensureSupplierVaultTables(db: any): Promise<void> {
  try {
    await db.exec(`
      CREATE TABLE IF NOT EXISTS supplier_vault_costs (
        product_id TEXT PRIMARY KEY,
        source_cost REAL,
        shipping_cost REAL,
        tax_percent REAL,
        source_platform TEXT DEFAULT '',
        source_url TEXT DEFAULT '',
        net_profit REAL,
        margin_percent REAL,
        updated_at TEXT DEFAULT ''
      );
    `);
    await db.exec(`
      CREATE INDEX IF NOT EXISTS idx_supplier_vault_costs_updated_at
      ON supplier_vault_costs(updated_at);
    `);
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
    console.warn('[ensureSupplierVaultTables warning]:', err);
  }
}

async function readGlobalTaxSetting(db: any): Promise<{ globalTaxFeePercent: number }> {
  try {
    const kvRow: any = await db
      .prepare("SELECT value FROM store_kv WHERE key = 'supplier_vault_settings'")
      .first()
      .catch(() => null);
    if (kvRow?.value) {
      const parsed = JSON.parse(kvRow.value);
      const pct = Number(parsed?.globalTaxFeePercent);
      if (Number.isFinite(pct) && pct >= 0 && pct <= 100) {
        return { globalTaxFeePercent: pct };
      }
    }
  } catch {}
  return { globalTaxFeePercent: DEFAULT_GLOBAL_TAX_FEE_PERCENT };
}

async function readProductPricesMap(db: any): Promise<Map<string, number>> {
  const prices = new Map<string, number>();
  try {
    // Strictly read-only SELECT against existing products table
    const { results } = await db
      .prepare('SELECT id, price FROM products')
      .all()
      .catch(() => ({ results: [] }));
    if (Array.isArray(results)) {
      for (const row of results) {
        if (row && row.id !== undefined && row.id !== null) {
          const p = Number(row.price);
          prices.set(String(row.id), Number.isFinite(p) ? Math.max(0, p) : 0);
        }
      }
    }
  } catch (err) {
    console.warn('[supplier-vault] read-only product price lookup warning:', err);
  }
  return prices;
}

async function readMergedVaultRows(db: any): Promise<Map<string, {
  product_id: string;
  source_url: string;
  source_cost: number | null;
  shipping_cost: number | null;
  tax_percent: number | null;
  source_platform: string;
  updated_at: string;
}>> {
  const merged = new Map<string, any>();

  // 1. Load legacy `supplier_vault` rows first (read-only) so existing records are preserved
  try {
    const legacyRes = await db.prepare('SELECT * FROM supplier_vault').all().catch(() => ({ results: [] }));
    if (Array.isArray(legacyRes?.results)) {
      for (const row of legacyRes.results) {
        if (!row?.product_id) continue;
        const pid = String(row.product_id);
        merged.set(pid, {
          product_id: pid,
          source_url: typeof row.source_url === 'string' ? row.source_url : '',
          source_cost: toFiniteNonNegative(row.supplier_price),
          shipping_cost: toFiniteNonNegative(row.extra_shipping_cost),
          tax_percent: toFinitePercent(row.tax_fee_override_percent),
          source_platform: typeof row.source_platform === 'string' ? row.source_platform : '',
          updated_at: typeof row.updated_at === 'string' ? row.updated_at : '',
        });
      }
    }
  } catch (err) {
    console.warn('[supplier-vault] legacy table read warning:', err);
  }

  // 2. Overlay authoritative `supplier_vault_costs` rows
  try {
    const costsRes = await db.prepare('SELECT * FROM supplier_vault_costs').all().catch(() => ({ results: [] }));
    if (Array.isArray(costsRes?.results)) {
      for (const row of costsRes.results) {
        if (!row?.product_id) continue;
        const pid = String(row.product_id);
        const prev = merged.get(pid) || {};
        merged.set(pid, {
          product_id: pid,
          source_url: typeof row.source_url === 'string' ? row.source_url : (prev.source_url || ''),
          source_cost:
            row.source_cost !== undefined && row.source_cost !== null
              ? toFiniteNonNegative(row.source_cost)
              : (row.source_cost === null ? null : prev.source_cost ?? null),
          shipping_cost:
            row.shipping_cost !== undefined && row.shipping_cost !== null
              ? toFiniteNonNegative(row.shipping_cost)
              : (row.shipping_cost === null ? null : prev.shipping_cost ?? null),
          tax_percent:
            row.tax_percent !== undefined && row.tax_percent !== null
              ? toFinitePercent(row.tax_percent)
              : (row.tax_percent === null ? null : prev.tax_percent ?? null),
          source_platform:
            typeof row.source_platform === 'string' && row.source_platform
              ? row.source_platform
              : (prev.source_platform || ''),
          updated_at: typeof row.updated_at === 'string' && row.updated_at ? row.updated_at : (prev.updated_at || ''),
        });
      }
    }
  } catch (err) {
    console.warn('[supplier-vault] supplier_vault_costs read warning:', err);
  }

  return merged;
}

export const onRequestGet = async (context: { request: Request; env: any }) => {
  const { request, env } = context;
  const corsHeaders = getOrderCorsHeaders(request);

  const isAdmin = await verifyAdminRequest(request, env);
  if (!isAdmin) {
    return jsonResponse({ success: false, error: 'Unauthorized: Admin access required' }, corsHeaders, 403);
  }

  const db = env?.DB;
  if (!db || typeof db.prepare !== 'function') {
    return jsonResponse(
      {
        success: true,
        vault: {},
        settings: { globalTaxFeePercent: DEFAULT_GLOBAL_TAX_FEE_PERCENT },
        count: 0,
        source: 'empty',
      },
      corsHeaders,
      200
    );
  }

  try {
    await ensureSupplierVaultTables(db);
    const [settings, pricesMap, mergedRows] = await Promise.all([
      readGlobalTaxSetting(db),
      readProductPricesMap(db),
      readMergedVaultRows(db),
    ]);

    const vault: Record<string, any> = {};
    for (const [pid, row] of mergedRows.entries()) {
      const sellingPrice = pricesMap.get(pid) ?? 0;
      vault[pid] = formatVaultEntry(row, sellingPrice, settings.globalTaxFeePercent);
    }

    return jsonResponse(
      {
        success: true,
        vault,
        settings,
        count: Object.keys(vault).length,
        source: 'd1',
      },
      corsHeaders,
      200
    );
  } catch (err: any) {
    return jsonResponse(
      { success: false, error: err?.message || 'Failed to load supplier vault' },
      corsHeaders,
      500
    );
  }
};

async function handleUpsert(context: { request: Request; env: any }) {
  const { request, env } = context;
  const corsHeaders = getOrderCorsHeaders(request);

  const isAdmin = await verifyAdminRequest(request, env);
  if (!isAdmin) {
    return jsonResponse({ success: false, error: 'Unauthorized: Admin access required' }, corsHeaders, 403);
  }

  const db = env?.DB;
  if (!db || typeof db.prepare !== 'function') {
    return jsonResponse({ success: false, error: 'Database unavailable' }, corsHeaders, 500);
  }

  try {
    await ensureSupplierVaultTables(db);
    const body = await request.json<any>().catch(() => null);
    if (!body || typeof body !== 'object') {
      return jsonResponse({ success: false, error: 'Invalid request body' }, corsHeaders, 400);
    }

    const nowIso = new Date().toISOString();
    const rawEntries = Array.isArray(body.entries)
      ? body.entries
      : Array.isArray(body.vaultEntries)
      ? body.vaultEntries
      : body.product_id
      ? [body]
      : body.vault && typeof body.vault === 'object'
      ? Object.values(body.vault)
      : [];

    const hasSettings =
      body.settings &&
      typeof body.settings === 'object' &&
      body.settings.globalTaxFeePercent !== undefined &&
      body.settings.globalTaxFeePercent !== null &&
      Number.isFinite(Number(body.settings.globalTaxFeePercent));

    if (rawEntries.length === 0 && !hasSettings) {
      return jsonResponse({ success: false, error: 'No valid supplier vault entries provided' }, corsHeaders, 400);
    }

    let settings = await readGlobalTaxSetting(db);
    if (hasSettings) {
      const pct = Math.min(100, Math.max(0, Number(body.settings.globalTaxFeePercent)));
      settings = { globalTaxFeePercent: pct };
      await db
        .prepare("INSERT OR REPLACE INTO store_kv (key, value) VALUES ('supplier_vault_settings', ?)")
        .bind(JSON.stringify({ globalTaxFeePercent: pct, updatedAt: nowIso }))
        .run();
    }

    const [pricesMap, existingRows] = await Promise.all([
      readProductPricesMap(db),
      readMergedVaultRows(db),
    ]);

    const upsertCostsStmt = db.prepare(`
      INSERT INTO supplier_vault_costs (
        product_id, source_cost, shipping_cost, tax_percent,
        source_platform, source_url, net_profit, margin_percent, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(product_id) DO UPDATE SET
        source_cost = excluded.source_cost,
        shipping_cost = excluded.shipping_cost,
        tax_percent = excluded.tax_percent,
        source_platform = excluded.source_platform,
        source_url = excluded.source_url,
        net_profit = excluded.net_profit,
        margin_percent = excluded.margin_percent,
        updated_at = excluded.updated_at
    `);

    const upsertLegacyStmt = db.prepare(`
      INSERT INTO supplier_vault (
        product_id, source_url, supplier_price, tax_fee_override_percent,
        extra_shipping_cost, source_platform, updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(product_id) DO UPDATE SET
        source_url = excluded.source_url,
        supplier_price = excluded.supplier_price,
        tax_fee_override_percent = excluded.tax_fee_override_percent,
        extra_shipping_cost = excluded.extra_shipping_cost,
        source_platform = excluded.source_platform,
        updated_at = excluded.updated_at
    `);

    const statements: any[] = [];
    const savedEntries: Record<string, any> = {};
    const touchedIds = new Set<string>();

    for (const item of rawEntries) {
      if (!item || typeof item !== 'object' || !item.product_id) continue;
      const pid = String(item.product_id).trim();
      if (!pid) continue;
      touchedIds.add(pid);

      const prev = existingRows.get(pid) || {
        product_id: pid,
        source_url: '',
        source_cost: null,
        shipping_cost: null,
        tax_percent: null,
        source_platform: '',
        updated_at: nowIso,
      };

      const hasSourceCost = 'source_cost' in item || 'supplier_price' in item;
      const nextSourceCost = hasSourceCost
        ? toFiniteNonNegative('source_cost' in item ? item.source_cost : item.supplier_price)
        : prev.source_cost;

      const hasShippingCost = 'shipping_cost' in item || 'extra_shipping_cost' in item;
      const nextShippingCost = hasShippingCost
        ? toFiniteNonNegative('shipping_cost' in item ? item.shipping_cost : item.extra_shipping_cost)
        : prev.shipping_cost;

      const hasTaxPercent = 'tax_percent' in item || 'tax_fee_override_percent' in item;
      const nextTaxPercent = hasTaxPercent
        ? toFinitePercent('tax_percent' in item ? item.tax_percent : item.tax_fee_override_percent)
        : prev.tax_percent;

      const hasSourceUrl = 'source_url' in item;
      const nextSourceUrl = hasSourceUrl
        ? (typeof item.source_url === 'string' ? item.source_url.trim() : '')
        : prev.source_url;

      const hasSourcePlatform = 'source_platform' in item;
      const nextSourcePlatform = hasSourcePlatform
        ? (typeof item.source_platform === 'string' ? item.source_platform.trim() : '')
        : prev.source_platform;

      const updatedAt = nowIso;
      const sellingPrice =
        pricesMap.has(pid)
          ? (pricesMap.get(pid) ?? 0)
          : (Number.isFinite(Number(item.selling_price)) ? Math.max(0, Number(item.selling_price)) : 0);

      const formatted = formatVaultEntry(
        {
          product_id: pid,
          source_url: nextSourceUrl,
          source_cost: nextSourceCost,
          shipping_cost: nextShippingCost,
          tax_percent: nextTaxPercent,
          source_platform: nextSourcePlatform,
          updated_at: updatedAt,
        },
        sellingPrice,
        settings.globalTaxFeePercent
      );

      savedEntries[pid] = formatted;

      statements.push(
        upsertCostsStmt.bind(
          pid,
          formatted.source_cost,
          formatted.shipping_cost,
          formatted.tax_percent,
          formatted.source_platform || '',
          formatted.source_url || '',
          formatted.net_profit,
          formatted.margin_percent,
          updatedAt
        )
      );

      statements.push(
        upsertLegacyStmt.bind(
          pid,
          formatted.source_url || '',
          formatted.source_cost,
          formatted.tax_percent,
          formatted.shipping_cost,
          formatted.source_platform || '',
          updatedAt
        )
      );
    }

    // If global tax % changed and no explicit entries were passed, recompute stored net_profit for existing rows
    if (hasSettings && rawEntries.length === 0 && existingRows.size > 0) {
      for (const [pid, prev] of existingRows.entries()) {
        const sellingPrice = pricesMap.get(pid) ?? 0;
        const formatted = formatVaultEntry(prev, sellingPrice, settings.globalTaxFeePercent);
        savedEntries[pid] = formatted;
        statements.push(
          upsertCostsStmt.bind(
            pid,
            formatted.source_cost,
            formatted.shipping_cost,
            formatted.tax_percent,
            formatted.source_platform || '',
            formatted.source_url || '',
            formatted.net_profit,
            formatted.margin_percent,
            prev.updated_at || nowIso
          )
        );
      }
    }

    if (statements.length > 0) {
      if (typeof db.batch === 'function') {
        const CHUNK_SIZE = 60;
        for (let i = 0; i < statements.length; i += CHUNK_SIZE) {
          await db.batch(statements.slice(i, i + CHUNK_SIZE));
        }
      } else {
        for (const s of statements) {
          await s.run();
        }
      }
    }

    return jsonResponse(
      {
        success: true,
        count: touchedIds.size || Object.keys(savedEntries).length,
        updatedAt: nowIso,
        entries: savedEntries,
        settings,
      },
      corsHeaders,
      200
    );
  } catch (err: any) {
    return jsonResponse(
      { success: false, error: err?.message || 'Failed to save supplier vault entries' },
      corsHeaders,
      500
    );
  }
}

export const onRequestPost = handleUpsert;
export const onRequestPut = handleUpsert;
export const onRequestPatch = handleUpsert;
