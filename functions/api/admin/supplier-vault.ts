// Cloudflare Pages Function: /api/admin/supplier-vault
// Provides secure, authenticated Cloudflare D1 persistence for Supplier Vault costs
// (`supplier_vault_costs` + backward-compatible additive sync to `supplier_vault`) and
// global tax/fee settings (`store_kv['supplier_vault_settings']`).
// Computes `net_profit` and `margin_percent` server-side using read-only `products.price`.
// STRICT SAFETY: Never modifies, deletes, or alters `products`, `orders`, `billboards`,
// `product_reviews`, analytics tables, or R2 buckets.

import { verifyAdminRequestDetailed, getOrderCorsHeaders } from '../../_helpers/ordersDb';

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
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    },
  });
}

function extractD1ErrorDetails(err: any): { message: string; code?: string } {
  const raw = String(err?.message || err || 'Unknown database error').trim();
  const cause = err?.cause ? String(err.cause?.message || err.cause).trim() : '';
  const message = cause && !raw.includes(cause) ? `${raw} (${cause})` : raw;
  const codeMatch = message.match(/\b(D1_[A-Z_]+|SQLITE_[A-Z_]+)\b/);
  return {
    message,
    code: codeMatch ? codeMatch[1] : undefined,
  };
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

const SUPPLIER_VAULT_COSTS_TABLE = 'supplier_vault_costs';
const MISSING_COSTS_TABLE_CODE = 'MISSING_SUPPLIER_VAULT_COSTS_TABLE';
const MISSING_COSTS_TABLE_MESSAGE =
  'Supplier Vault table (supplier_vault_costs) is missing in Cloudflare D1. Run migrations/0009_add_supplier_vault_costs_table.sql in the D1 Console to create it safely (strictly additive — no existing tables, products, users, analytics, or R2 objects are modified).';
const MISSING_STORE_KV_TABLE_MESSAGE =
  'Settings table (store_kv) is missing in Cloudflare D1. Create it safely in the D1 Console before updating global tax settings.';

interface VaultTableStatus {
  hasCostsTable: boolean;
  hasLegacyTable: boolean;
  hasStoreKvTable: boolean;
}

function isMissingTableError(err: any, tableName?: string): boolean {
  const msg = String(err?.message || err || '');
  if (!/no such table/i.test(msg)) return false;
  if (!tableName) return true;
  return new RegExp(`no such table:\\s*${tableName}\\b`, 'i').test(msg);
}

function sanitizeSourceUrl(raw: any): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^(javascript|vbscript|data):/i.test(trimmed)) return '';
  return trimmed.slice(0, 2048);
}

function sanitizePlatform(raw: any): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, 64);
}

const REQUIRED_COSTS_COLUMNS = [
  'product_id',
  'source_cost',
  'shipping_cost',
  'tax_percent',
  'source_platform',
  'source_url',
  'net_profit',
  'margin_percent',
  'updated_at',
] as const;

async function inspectCostsTableMissingColumns(db: any): Promise<string[]> {
  try {
    const info = await db.prepare('PRAGMA table_info(supplier_vault_costs)').all();
    const existing = new Set<string>();
    if (Array.isArray(info?.results)) {
      for (const row of info.results) {
        if (row && typeof row.name === 'string') {
          existing.add(row.name.toLowerCase());
        }
      }
    }
    if (existing.size === 0) return [];
    return REQUIRED_COSTS_COLUMNS.filter((col) => !existing.has(col));
  } catch {
    return [];
  }
}

function missingCostsTableResponse(corsHeaders: Record<string, string>) {
  return jsonResponse(
    {
      success: false,
      status: 503,
      code: MISSING_COSTS_TABLE_CODE,
      tableMissing: true,
      migration: 'migrations/0009_add_supplier_vault_costs_table.sql',
      error: MISSING_COSTS_TABLE_MESSAGE,
    },
    corsHeaders,
    503
  );
}

async function inspectSupplierVaultTables(db: any): Promise<VaultTableStatus> {
  try {
    const res = await db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('supplier_vault_costs', 'supplier_vault', 'store_kv')"
      )
      .all();
    const names = new Set<string>();
    if (Array.isArray(res?.results)) {
      for (const row of res.results) {
        if (row && typeof row.name === 'string') {
          names.add(row.name);
        }
      }
    }
    return {
      hasCostsTable: names.has(SUPPLIER_VAULT_COSTS_TABLE),
      hasLegacyTable: names.has('supplier_vault'),
      hasStoreKvTable: names.has('store_kv'),
    };
  } catch {
    let hasCostsTable = false;
    let hasLegacyTable = false;
    let hasStoreKvTable = false;
    try {
      await db.prepare('SELECT 1 FROM supplier_vault_costs LIMIT 1').first();
      hasCostsTable = true;
    } catch {}
    try {
      await db.prepare('SELECT 1 FROM supplier_vault LIMIT 1').first();
      hasLegacyTable = true;
    } catch {}
    try {
      await db.prepare('SELECT 1 FROM store_kv LIMIT 1').first();
      hasStoreKvTable = true;
    } catch {}
    return { hasCostsTable, hasLegacyTable, hasStoreKvTable };
  }
}

async function ensureSupplierVaultCostsTable(db: any): Promise<boolean> {
  if (!db || typeof db.prepare !== 'function') return false;
  try {
    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS supplier_vault_costs (
          product_id TEXT PRIMARY KEY,
          source_cost REAL,
          shipping_cost REAL,
          tax_percent REAL,
          source_platform TEXT DEFAULT '',
          source_url TEXT DEFAULT '',
          net_profit REAL,
          margin_percent REAL,
          updated_at TEXT DEFAULT ''
        )`
      )
      .run();
    await db
      .prepare(
        'CREATE INDEX IF NOT EXISTS idx_supplier_vault_costs_updated_at ON supplier_vault_costs(updated_at)'
      )
      .run()
      .catch(() => {});
    return true;
  } catch (err) {
    console.warn('[supplier-vault] additive supplier_vault_costs ensure warning:', err);
    return false;
  }
}

async function ensureStoreKvTable(db: any): Promise<boolean> {
  if (!db || typeof db.prepare !== 'function') return false;
  try {
    await db
      .prepare('CREATE TABLE IF NOT EXISTS store_kv (key TEXT PRIMARY KEY, value TEXT)')
      .run();
    return true;
  } catch (err) {
    console.warn('[supplier-vault] additive store_kv ensure warning:', err);
    return false;
  }
}

async function readGlobalTaxSetting(
  db: any,
  hasStoreKvTable = true
): Promise<{ globalTaxFeePercent: number }> {
  if (!hasStoreKvTable) {
    return { globalTaxFeePercent: DEFAULT_GLOBAL_TAX_FEE_PERCENT };
  }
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

async function readProductPricesMap(
  db: any,
  hasStoreKvTable = true
): Promise<{ prices: Map<string, number>; warning?: string }> {
  const prices = new Map<string, number>();
  let warning: string | undefined;
  try {
    // Strictly read-only SELECT against the live catalog products table (same env.DB binding as /api/products)
    const { results } = await db.prepare('SELECT id, price FROM products').all();
    if (Array.isArray(results)) {
      for (const row of results) {
        if (row && row.id !== undefined && row.id !== null) {
          const p = Number(row.price);
          prices.set(String(row.id), Number.isFinite(p) ? Math.max(0, p) : 0);
        }
      }
    }
  } catch (err) {
    const details = extractD1ErrorDetails(err);
    warning = `Catalog price lookup warning: ${details.message}`;
    console.warn('[supplier-vault] read-only product price lookup warning:', details.message);
  }
  if (prices.size === 0 && hasStoreKvTable) {
    try {
      const kvRow: any = await db
        .prepare("SELECT value FROM store_kv WHERE key = 'products' LIMIT 1")
        .first();
      if (kvRow?.value) {
        const parsed = typeof kvRow.value === 'string' ? JSON.parse(kvRow.value) : kvRow.value;
        if (Array.isArray(parsed)) {
          for (const row of parsed) {
            if (row && row.id !== undefined && row.id !== null) {
              const p = Number(row.price);
              prices.set(String(row.id), Number.isFinite(p) ? Math.max(0, p) : 0);
            }
          }
        }
      }
    } catch (err) {
      if (!warning) {
        const details = extractD1ErrorDetails(err);
        warning = `Catalog KV fallback warning: ${details.message}`;
      }
    }
  }
  return { prices, warning };
}

async function readMergedVaultRows(
  db: any,
  tables: VaultTableStatus
): Promise<Map<string, {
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
  if (tables.hasLegacyTable) {
    try {
      const legacyRes = await db.prepare('SELECT * FROM supplier_vault').all();
      if (Array.isArray(legacyRes?.results)) {
        for (const row of legacyRes.results) {
          if (!row?.product_id) continue;
          const pid = String(row.product_id);
          merged.set(pid, {
            product_id: pid,
            source_url: sanitizeSourceUrl(row.source_url),
            source_cost: toFiniteNonNegative(row.supplier_price),
            shipping_cost: toFiniteNonNegative(row.extra_shipping_cost),
            tax_percent: toFinitePercent(row.tax_fee_override_percent),
            source_platform: sanitizePlatform(row.source_platform),
            updated_at: typeof row.updated_at === 'string' ? row.updated_at : '',
          });
        }
      }
    } catch (err) {
      if (!isMissingTableError(err, 'supplier_vault')) {
        console.warn('[supplier-vault] legacy table read warning:', err);
      }
    }
  }

  // 2. Overlay authoritative `supplier_vault_costs` rows
  const costsRes = await db.prepare('SELECT * FROM supplier_vault_costs').all();
  if (Array.isArray(costsRes?.results)) {
    for (const row of costsRes.results) {
      if (!row?.product_id) continue;
      const pid = String(row.product_id);
      const prev = merged.get(pid) || {};
      merged.set(pid, {
        product_id: pid,
        source_url:
          typeof row.source_url === 'string'
            ? sanitizeSourceUrl(row.source_url)
            : (prev.source_url || ''),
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
            ? sanitizePlatform(row.source_platform)
            : (prev.source_platform || ''),
        updated_at:
          typeof row.updated_at === 'string' && row.updated_at
            ? row.updated_at
            : (prev.updated_at || ''),
      });
    }
  }

  return merged;
}

function buildVaultSummary(vault: Record<string, any>) {
  let sourceLinked = 0;
  let costedCount = 0;
  let netProfitSum = 0;
  let marginSum = 0;
  let marginCount = 0;

  for (const entry of Object.values(vault)) {
    if (entry?.source_url) sourceLinked++;
    if (entry?.net_profit !== null && entry?.net_profit !== undefined && Number.isFinite(Number(entry.net_profit))) {
      costedCount++;
      netProfitSum += Number(entry.net_profit);
      if (
        entry.margin_percent !== null &&
        entry.margin_percent !== undefined &&
        Number.isFinite(Number(entry.margin_percent))
      ) {
        marginSum += Number(entry.margin_percent);
        marginCount++;
      }
    }
  }

  return {
    source_linked: sourceLinked,
    costed_count: costedCount,
    net_profit_sum: Math.round(netProfitSum * 100) / 100,
    avg_margin_percent: marginCount > 0 ? Math.round((marginSum / marginCount) * 10) / 10 : null,
  };
}

export const onRequestGet = async (context: { request: Request; env: any }) => {
  const { request, env } = context;
  const corsHeaders = getOrderCorsHeaders(request);

  const auth = await verifyAdminRequestDetailed(request, env);
  if (!auth.authorized) {
    return jsonResponse(
      {
        success: false,
        status: auth.status,
        code: auth.status === 401 ? 'ADMIN_AUTH_REQUIRED' : 'ADMIN_FORBIDDEN',
        error: auth.reason || 'Unauthorized: Admin access required',
      },
      corsHeaders,
      auth.status
    );
  }

  const db = env?.DB;
  if (!db || typeof db.prepare !== 'function') {
    return jsonResponse(
      {
        success: false,
        status: 503,
        code: 'D1_BINDING_MISSING',
        error: 'Cloudflare D1 database binding (env.DB) is unavailable. Check wrangler.toml and Pages D1 bindings.',
      },
      corsHeaders,
      503
    );
  }

  try {
    const tables = await inspectSupplierVaultTables(db);
    if (!tables.hasCostsTable) {
      const created = await ensureSupplierVaultCostsTable(db);
      if (!created) {
        return missingCostsTableResponse(corsHeaders);
      }
      tables.hasCostsTable = true;
    }

    const missingCols = await inspectCostsTableMissingColumns(db);
    if (missingCols.length > 0) {
      return jsonResponse(
        {
          success: false,
          status: 503,
          code: 'SUPPLIER_VAULT_SCHEMA_MISMATCH',
          tableMissing: true,
          missingColumns: missingCols,
          migration: 'migrations/0009_add_supplier_vault_costs_table.sql',
          error: `supplier_vault_costs table is missing expected column(s): ${missingCols.join(', ')}. Verify schema against migrations/0009_add_supplier_vault_costs_table.sql.`,
        },
        corsHeaders,
        503
      );
    }

    const [settings, priceLookup, mergedRows] = await Promise.all([
      readGlobalTaxSetting(db, tables.hasStoreKvTable),
      readProductPricesMap(db, tables.hasStoreKvTable),
      readMergedVaultRows(db, tables),
    ]);

    const vault: Record<string, any> = {};
    for (const [pid, row] of mergedRows.entries()) {
      const sellingPrice = priceLookup.prices.get(pid) ?? 0;
      vault[pid] = formatVaultEntry(row, sellingPrice, settings.globalTaxFeePercent);
    }

    return jsonResponse(
      {
        success: true,
        vault,
        settings,
        summary: buildVaultSummary(vault),
        count: Object.keys(vault).length,
        catalog_count: priceLookup.prices.size,
        db_binding: 'DB',
        ...(priceLookup.warning ? { warning: priceLookup.warning } : {}),
        source: 'd1',
      },
      corsHeaders,
      200
    );
  } catch (err: any) {
    if (isMissingTableError(err, SUPPLIER_VAULT_COSTS_TABLE)) {
      return missingCostsTableResponse(corsHeaders);
    }
    const details = extractD1ErrorDetails(err);
    return jsonResponse(
      {
        success: false,
        status: 500,
        code: details.code,
        error: `Failed to load Supplier Vault from D1: ${details.message}`,
      },
      corsHeaders,
      500
    );
  }
};

async function handleUpsert(context: { request: Request; env: any }) {
  const { request, env } = context;
  const corsHeaders = getOrderCorsHeaders(request);

  const auth = await verifyAdminRequestDetailed(request, env);
  if (!auth.authorized) {
    return jsonResponse(
      {
        success: false,
        status: auth.status,
        code: auth.status === 401 ? 'ADMIN_AUTH_REQUIRED' : 'ADMIN_FORBIDDEN',
        error: auth.reason || 'Unauthorized: Admin access required',
      },
      corsHeaders,
      auth.status
    );
  }

  const db = env?.DB;
  if (!db || typeof db.prepare !== 'function') {
    return jsonResponse(
      {
        success: false,
        status: 503,
        code: 'D1_BINDING_MISSING',
        error: 'Cloudflare D1 database binding (env.DB) is unavailable.',
      },
      corsHeaders,
      503
    );
  }

  try {
    const tables = await inspectSupplierVaultTables(db);
    if (!tables.hasCostsTable) {
      const created = await ensureSupplierVaultCostsTable(db);
      if (!created) {
        return missingCostsTableResponse(corsHeaders);
      }
      tables.hasCostsTable = true;
    }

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

    if (hasSettings && !tables.hasStoreKvTable) {
      const createdKv = await ensureStoreKvTable(db);
      if (!createdKv) {
        return jsonResponse(
          {
            success: false,
            tableMissing: true,
            error: MISSING_STORE_KV_TABLE_MESSAGE,
          },
          corsHeaders,
          503
        );
      }
      tables.hasStoreKvTable = true;
    }

    let settings = await readGlobalTaxSetting(db, tables.hasStoreKvTable);
    if (hasSettings) {
      const pct = Math.min(100, Math.max(0, Number(body.settings.globalTaxFeePercent)));
      settings = { globalTaxFeePercent: pct };
      await db
        .prepare("INSERT OR REPLACE INTO store_kv (key, value) VALUES ('supplier_vault_settings', ?)")
        .bind(JSON.stringify({ globalTaxFeePercent: pct, updatedAt: nowIso }))
        .run();
    }

    const missingCols = await inspectCostsTableMissingColumns(db);
    if (missingCols.length > 0) {
      return jsonResponse(
        {
          success: false,
          status: 503,
          code: 'SUPPLIER_VAULT_SCHEMA_MISMATCH',
          tableMissing: true,
          missingColumns: missingCols,
          migration: 'migrations/0009_add_supplier_vault_costs_table.sql',
          error: `supplier_vault_costs table is missing expected column(s): ${missingCols.join(', ')}. Verify schema against migrations/0009_add_supplier_vault_costs_table.sql.`,
        },
        corsHeaders,
        503
      );
    }

    const [priceLookup, existingRows] = await Promise.all([
      readProductPricesMap(db, tables.hasStoreKvTable),
      readMergedVaultRows(db, tables),
    ]);
    const pricesMap = priceLookup.prices;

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

    const upsertLegacyStmt = tables.hasLegacyTable
      ? db.prepare(`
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
        `)
      : null;

    const hasOwn = (obj: any, key: string) =>
      Object.prototype.hasOwnProperty.call(obj, key) && obj[key] !== undefined;

    const costStatements: any[] = [];
    const legacyStatements: any[] = [];
    const savedEntries: Record<string, any> = {};
    const touchedIds = new Set<string>();

    for (const item of rawEntries) {
      if (!item || typeof item !== 'object' || !item.product_id) continue;
      const pid = String(item.product_id).trim();
      if (!pid || pid.length > 256) continue;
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

      const hasSourceCost = hasOwn(item, 'source_cost') || hasOwn(item, 'supplier_price');
      const nextSourceCost = hasSourceCost
        ? toFiniteNonNegative(hasOwn(item, 'source_cost') ? item.source_cost : item.supplier_price)
        : prev.source_cost;

      const hasShippingCost = hasOwn(item, 'shipping_cost') || hasOwn(item, 'extra_shipping_cost');
      const nextShippingCost = hasShippingCost
        ? toFiniteNonNegative(hasOwn(item, 'shipping_cost') ? item.shipping_cost : item.extra_shipping_cost)
        : prev.shipping_cost;

      const hasTaxPercent = hasOwn(item, 'tax_percent') || hasOwn(item, 'tax_fee_override_percent');
      const nextTaxPercent = hasTaxPercent
        ? toFinitePercent(hasOwn(item, 'tax_percent') ? item.tax_percent : item.tax_fee_override_percent)
        : prev.tax_percent;

      const hasSourceUrl = hasOwn(item, 'source_url');
      const nextSourceUrl = hasSourceUrl ? sanitizeSourceUrl(item.source_url) : prev.source_url;

      const hasSourcePlatform = hasOwn(item, 'source_platform');
      const nextSourcePlatform = hasSourcePlatform
        ? sanitizePlatform(item.source_platform)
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

      costStatements.push(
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

      if (upsertLegacyStmt) {
        legacyStatements.push(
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
    }

    // If global tax % changed and no explicit entries were passed, recompute stored net_profit for existing rows
    if (hasSettings && rawEntries.length === 0 && existingRows.size > 0) {
      for (const [pid, prev] of existingRows.entries()) {
        const sellingPrice = pricesMap.get(pid) ?? 0;
        const formatted = formatVaultEntry(prev, sellingPrice, settings.globalTaxFeePercent);
        savedEntries[pid] = formatted;
        costStatements.push(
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

    // 1. Authoritative write to supplier_vault_costs (never coupled to legacy table batch)
    if (costStatements.length > 0) {
      if (typeof db.batch === 'function') {
        const CHUNK_SIZE = 60;
        for (let i = 0; i < costStatements.length; i += CHUNK_SIZE) {
          await db.batch(costStatements.slice(i, i + CHUNK_SIZE));
        }
      } else {
        for (const s of costStatements) {
          await s.run();
        }
      }
    }

    // 2. Best-effort backward-compatible mirror to legacy supplier_vault table
    // Isolated so any legacy schema difference can never block or roll back supplier_vault_costs persistence.
    if (legacyStatements.length > 0) {
      try {
        if (typeof db.batch === 'function') {
          const CHUNK_SIZE = 60;
          for (let i = 0; i < legacyStatements.length; i += CHUNK_SIZE) {
            await db.batch(legacyStatements.slice(i, i + CHUNK_SIZE));
          }
        } else {
          for (const s of legacyStatements) {
            await s.run();
          }
        }
      } catch (legacyErr) {
        console.warn('[supplier-vault] legacy table mirror skipped:', extractD1ErrorDetails(legacyErr).message);
      }
    }

    return jsonResponse(
      {
        success: true,
        count: touchedIds.size || Object.keys(savedEntries).length,
        catalog_count: pricesMap.size,
        db_binding: 'DB',
        updatedAt: nowIso,
        entries: savedEntries,
        settings,
      },
      corsHeaders,
      200
    );
  } catch (err: any) {
    if (isMissingTableError(err, SUPPLIER_VAULT_COSTS_TABLE)) {
      return missingCostsTableResponse(corsHeaders);
    }
    if (isMissingTableError(err, 'store_kv')) {
      return jsonResponse(
        {
          success: false,
          status: 503,
          tableMissing: true,
          error: MISSING_STORE_KV_TABLE_MESSAGE,
        },
        corsHeaders,
        503
      );
    }
    const details = extractD1ErrorDetails(err);
    return jsonResponse(
      {
        success: false,
        status: 500,
        code: details.code,
        error: `Failed to save Supplier Vault entries to D1: ${details.message}`,
      },
      corsHeaders,
      500
    );
  }
}

export const onRequestPost = handleUpsert;
export const onRequestPut = handleUpsert;
export const onRequestPatch = handleUpsert;
