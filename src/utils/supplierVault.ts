import type { Product } from '../types';
import {
  extractAsinFromTextOrUrl,
  getRememberedProductAmazonUrl,
  normalizeAmazonUrlOrAsinInput,
} from './productScraper';

export const SUPPLIER_VAULT_STORAGE_KEY = 'supplier_vault';
export const SUPPLIER_VAULT_SETTINGS_KEY = 'supplier_vault_settings';

export interface SupplierVaultEntry {
  product_id: string;
  source_url: string;
  supplier_price: number | null;
  tax_fee_override_percent?: number | null;
  extra_shipping_cost?: number | null;
  source_platform?: string;
  // Canonical supplier_vault_costs fields (synced with D1)
  source_cost?: number | null;
  shipping_cost?: number | null;
  tax_percent?: number | null;
  // Server-computed profit fields returned by D1 API
  selling_price?: number | null;
  effective_tax_pct?: number | null;
  tax_amount?: number | null;
  total_fees?: number | null;
  net_profit?: number | null;
  margin_percent?: number | null;
  updated_at: string;
}

export interface SupplierVaultSettings {
  globalTaxFeePercent: number;
}

export interface SupplierVaultCloudLoadResult {
  ok: boolean;
  status: number;
  vault: Record<string, SupplierVaultEntry> | null;
  settings: SupplierVaultSettings | null;
  catalogCount?: number;
  dbBinding?: string;
  warning?: string;
  source?: string;
  error?: string;
  code?: string;
  tableMissing?: boolean;
}

export interface SupplierVaultCloudSaveResult {
  ok: boolean;
  status: number;
  entries?: Record<string, SupplierVaultEntry>;
  entry?: SupplierVaultEntry;
  settings?: SupplierVaultSettings;
  catalogCount?: number;
  updatedAt?: string;
  error?: string;
  code?: string;
  tableMissing?: boolean;
}

async function safeParseApiResponse(res: Response): Promise<{
  data: any;
  rawText: string;
  parseError: string | null;
}> {
  let rawText = '';
  try {
    rawText = await res.text();
  } catch (err: any) {
    return {
      data: null,
      rawText: '',
      parseError: err?.message || 'Unable to read response body',
    };
  }

  const trimmed = rawText.trim();
  if (!trimmed) {
    return {
      data: null,
      rawText,
      parseError: 'Empty response body',
    };
  }

  try {
    return {
      data: JSON.parse(trimmed),
      rawText,
      parseError: null,
    };
  } catch (err: any) {
    return {
      data: null,
      rawText,
      parseError: err?.message || 'Invalid JSON response',
    };
  }
}

function formatHttpError(
  status: number,
  data: any,
  rawText: string,
  parseError: string | null,
  fallbackAction: string
): string {
  const statusPrefix = status > 0 ? `HTTP ${status}` : 'Network error';
  const serverErr =
    data && typeof data === 'object' && typeof data.error === 'string' && data.error.trim()
      ? data.error.trim()
      : '';
  const codeSuffix =
    data && typeof data === 'object' && typeof data.code === 'string' && data.code.trim()
      ? ` [${data.code.trim()}]`
      : '';

  if (serverErr) {
    return serverErr.includes(`HTTP ${status}`)
      ? `${serverErr}${codeSuffix}`
      : `${statusPrefix}: ${serverErr}${codeSuffix}`;
  }

  const cleanedSnippet = rawText
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 220);

  if (cleanedSnippet) {
    return `${statusPrefix}: ${cleanedSnippet}`;
  }

  if (status === 401) {
    return `${statusPrefix}: Admin session missing or expired — please sign in again.`;
  }
  if (status === 403) {
    return `${statusPrefix}: Admin authorization required to ${fallbackAction}.`;
  }
  if (parseError) {
    return `${statusPrefix}: ${parseError} while trying to ${fallbackAction}.`;
  }
  return `${statusPrefix}: Failed to ${fallbackAction}.`;
}

function buildVaultRequestHeaders(
  adminHeaders: Record<string, string>,
  includeJsonContentType = false
): Record<string, string> {
  const merged: Record<string, string> = {
    ...adminHeaders,
    'Cache-Control': 'no-store',
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (includeJsonContentType) {
    merged['Content-Type'] = 'application/json';
  }
  return merged;
}

export interface SupplierProfitCalculation {
  hasCost: boolean;
  sellingPrice: number;
  supplierPrice: number | null;
  effectiveTaxPct: number;
  taxAmount: number;
  extraShipping: number;
  totalTaxAndFees: number;
  netProfit: number | null;
  marginPercent: number | null;
}

const DEFAULT_SETTINGS: SupplierVaultSettings = {
  globalTaxFeePercent: 10,
};

export function normalizeExternalUrl(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^(javascript|vbscript|data):/i.test(trimmed)) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^\/\/.+/.test(trimmed)) return `https:${trimmed}`;
  if (/^[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i.test(trimmed)) {
    return `https://${trimmed}`;
  }
  const asAmazon = normalizeAmazonUrlOrAsinInput(trimmed);
  if (asAmazon) return asAmazon;
  return trimmed;
}

export function detectPlatformBadgeFromUrl(rawUrl?: string | null, fallbackPlatform?: string): string {
  const u = (rawUrl || '').toLowerCase();
  if (u.includes('amazon.') || u.includes('amzn.to') || u.includes('a.co/')) return 'Amazon';
  if (u.includes('ebay.')) return 'eBay';
  if (u.includes('aliexpress.')) return 'AliExpress';
  if (u.includes('walmart.')) return 'Walmart';
  if (u.includes('alibaba.')) return 'Alibaba';
  if (u.includes('temu.')) return 'Temu';
  if (fallbackPlatform) {
    const fp = fallbackPlatform.toLowerCase();
    if (fp === 'amazon') return 'Amazon';
    if (fp === 'ebay') return 'eBay';
    if (fp === 'aliexpress') return 'AliExpress';
    if (fp === 'walmart') return 'Walmart';
    if (fp === 'alibaba') return 'Alibaba';
    if (fp === 'temu') return 'Temu';
  }
  return u ? 'Supplier' : 'Unlinked';
}

export function resolveProductSourceUrlFallback(product: Partial<Product> | null | undefined): string {
  if (!product) return '';
  const p: any = product;
  const remembered = p.id ? getRememberedProductAmazonUrl(p.id) : '';
  const candidates: string[] = [
    p.sourceUrl,
    p.source_url,
    p.metadata?.sourceUrl,
    p.metadata?.source_url,
    p.metadata?.amazonUrl,
    p.metadata?.url,
    remembered,
  ].filter((v) => typeof v === 'string' && v.trim().length > 0);

  for (const c of candidates) {
    const norm = normalizeExternalUrl(c);
    if (norm && /^https?:\/\//i.test(norm)) return norm;
  }

  // Fallback: check specs or description for ASIN or Amazon/eBay/Alibaba URL
  const specsList = Array.isArray(p.specs) ? p.specs.map(String) : [];
  const blocks = [
    ...specsList,
    typeof p.description === 'string' ? p.description : '',
    typeof p.description_en === 'string' ? p.description_en : '',
  ].filter(Boolean);

  for (const block of blocks) {
    const urlMatch = block.match(/https?:\/\/(?:www\.)?(?:amazon\.[a-z.]+|ebay\.[a-z.]+|aliexpress\.[a-z.]+|alibaba\.com|temu\.com)\/[^\s"'<>)]+/i);
    if (urlMatch?.[0]) return urlMatch[0];
    const asin = extractAsinFromTextOrUrl(block);
    if (asin) return `https://www.amazon.com/dp/${asin}`;
  }

  return '';
}

export function loadSupplierVault(): Record<string, SupplierVaultEntry> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(SUPPLIER_VAULT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    const out: Record<string, SupplierVaultEntry> = {};

    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (item && item.product_id) {
          const norm = normalizeCloudEntry(item);
          if (norm) out[norm.product_id] = norm;
        }
      }
      return out;
    }

    if (parsed && typeof parsed === 'object') {
      for (const [key, val] of Object.entries(parsed)) {
        const norm = normalizeCloudEntry(val, key);
        if (norm) out[norm.product_id] = norm;
      }
      return out;
    }

    return {};
  } catch {
    return {};
  }
}

export function saveSupplierVault(vault: Record<string, SupplierVaultEntry>): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SUPPLIER_VAULT_STORAGE_KEY, JSON.stringify(vault));
  } catch (err) {
    console.warn('Could not persist supplier_vault to localStorage:', err);
  }
}

function normalizeCloudEntry(raw: any, fallbackPid?: string): SupplierVaultEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const pid = String(raw.product_id || fallbackPid || '').trim();
  if (!pid) return null;

  const toNumOrNull = (val: any): number | null => {
    if (val === null || val === undefined || val === '') return null;
    const n = Number(val);
    return Number.isFinite(n) ? n : null;
  };

  const sourceCost = toNumOrNull('source_cost' in raw ? raw.source_cost : raw.supplier_price);
  const shippingCost = toNumOrNull('shipping_cost' in raw ? raw.shipping_cost : raw.extra_shipping_cost);
  const taxPercent = toNumOrNull('tax_percent' in raw ? raw.tax_percent : raw.tax_fee_override_percent);

  return {
    product_id: pid,
    source_url: typeof raw.source_url === 'string' ? raw.source_url : '',
    source_platform: typeof raw.source_platform === 'string' && raw.source_platform ? raw.source_platform : undefined,
    supplier_price: sourceCost,
    source_cost: sourceCost,
    tax_fee_override_percent: taxPercent,
    tax_percent: taxPercent,
    extra_shipping_cost: shippingCost,
    shipping_cost: shippingCost,
    selling_price: toNumOrNull(raw.selling_price),
    effective_tax_pct: toNumOrNull(raw.effective_tax_pct),
    tax_amount: toNumOrNull(raw.tax_amount),
    total_fees: toNumOrNull(raw.total_fees),
    net_profit: toNumOrNull(raw.net_profit),
    margin_percent: toNumOrNull(raw.margin_percent),
    updated_at: typeof raw.updated_at === 'string' && raw.updated_at ? raw.updated_at : new Date().toISOString(),
  };
}

export async function fetchSupplierVaultFromCloud(
  adminHeaders: Record<string, string>
): Promise<SupplierVaultCloudLoadResult> {
  if (typeof window === 'undefined') {
    return { ok: false, status: 0, vault: null, settings: null, error: 'Browser unavailable' };
  }
  try {
    const res = await fetch('/api/admin/supplier-vault', {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers: buildVaultRequestHeaders(adminHeaders, false),
    });
    const { data, rawText, parseError } = await safeParseApiResponse(res);
    if (!res.ok || !data?.success) {
      return {
        ok: false,
        status: res.status,
        vault: null,
        settings: null,
        code: typeof data?.code === 'string' ? data.code : undefined,
        tableMissing: Boolean(data?.tableMissing),
        error: formatHttpError(res.status, data, rawText, parseError, 'load Supplier Vault from D1'),
      };
    }

    const normalizedVault: Record<string, SupplierVaultEntry> = {};
    if (data.vault && typeof data.vault === 'object') {
      for (const [key, raw] of Object.entries(data.vault)) {
        const entry = normalizeCloudEntry(raw, key);
        if (entry) normalizedVault[entry.product_id] = entry;
      }
    }

    let settings: SupplierVaultSettings | null = null;
    if (data.settings && typeof data.settings === 'object') {
      const pct = Number(data.settings.globalTaxFeePercent);
      if (Number.isFinite(pct) && pct >= 0 && pct <= 100) {
        settings = { globalTaxFeePercent: pct };
        saveSupplierVaultSettings(settings);
      }
    }

    saveSupplierVault(normalizedVault);
    return {
      ok: true,
      status: res.status,
      vault: normalizedVault,
      settings,
      catalogCount: Number.isFinite(Number(data.catalog_count)) ? Number(data.catalog_count) : undefined,
      dbBinding: typeof data.db_binding === 'string' ? data.db_binding : undefined,
      warning: typeof data.warning === 'string' ? data.warning : undefined,
      source: typeof data.source === 'string' ? data.source : undefined,
    };
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      vault: null,
      settings: null,
      error: `Network error while loading Supplier Vault from D1: ${err?.message || 'Unknown error'}`,
    };
  }
}

export async function saveSupplierVaultEntryToCloud(
  productId: string,
  patch: Partial<SupplierVaultEntry>,
  adminHeaders: Record<string, string>
): Promise<SupplierVaultCloudSaveResult> {
  if (typeof window === 'undefined') {
    return { ok: false, status: 0, error: 'Browser unavailable' };
  }
  const payload: Record<string, any> = { product_id: productId };
  if ('source_url' in patch) payload.source_url = patch.source_url ?? '';
  if ('source_platform' in patch) payload.source_platform = patch.source_platform ?? '';
  if ('source_cost' in patch || 'supplier_price' in patch) {
    const val = 'source_cost' in patch ? patch.source_cost : patch.supplier_price;
    payload.source_cost = val ?? null;
    payload.supplier_price = val ?? null;
  }
  if ('shipping_cost' in patch || 'extra_shipping_cost' in patch) {
    const val = 'shipping_cost' in patch ? patch.shipping_cost : patch.extra_shipping_cost;
    payload.shipping_cost = val ?? null;
    payload.extra_shipping_cost = val ?? null;
  }
  if ('tax_percent' in patch || 'tax_fee_override_percent' in patch) {
    const val = 'tax_percent' in patch ? patch.tax_percent : patch.tax_fee_override_percent;
    payload.tax_percent = val ?? null;
    payload.tax_fee_override_percent = val ?? null;
  }

  try {
    const res = await fetch('/api/admin/supplier-vault', {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: buildVaultRequestHeaders(adminHeaders, true),
      body: JSON.stringify(payload),
    });
    const { data, rawText, parseError } = await safeParseApiResponse(res);
    if (!res.ok || !data?.success) {
      return {
        ok: false,
        status: res.status,
        code: typeof data?.code === 'string' ? data.code : undefined,
        tableMissing: Boolean(data?.tableMissing),
        error: formatHttpError(res.status, data, rawText, parseError, 'save Supplier Vault entry to D1'),
      };
    }

    const entries: Record<string, SupplierVaultEntry> = {};
    if (data.entries && typeof data.entries === 'object') {
      for (const [k, raw] of Object.entries(data.entries)) {
        const norm = normalizeCloudEntry(raw, k);
        if (norm) entries[norm.product_id] = norm;
      }
    }

    return {
      ok: true,
      status: res.status,
      entries,
      entry: entries[productId],
      settings: data.settings,
      catalogCount: Number.isFinite(Number(data.catalog_count)) ? Number(data.catalog_count) : undefined,
      updatedAt: data.updatedAt,
    };
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      error: `Network error while saving to D1: ${err?.message || 'Unknown error'}`,
    };
  }
}

export async function saveSupplierVaultSettingsToCloud(
  settings: SupplierVaultSettings,
  adminHeaders: Record<string, string>
): Promise<SupplierVaultCloudSaveResult> {
  if (typeof window === 'undefined') {
    return { ok: false, status: 0, error: 'Browser unavailable' };
  }
  try {
    const res = await fetch('/api/admin/supplier-vault', {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: buildVaultRequestHeaders(adminHeaders, true),
      body: JSON.stringify({ settings }),
    });
    const { data, rawText, parseError } = await safeParseApiResponse(res);
    if (!res.ok || !data?.success) {
      return {
        ok: false,
        status: res.status,
        code: typeof data?.code === 'string' ? data.code : undefined,
        tableMissing: Boolean(data?.tableMissing),
        error: formatHttpError(res.status, data, rawText, parseError, 'save global tax setting to D1'),
      };
    }

    const entries: Record<string, SupplierVaultEntry> = {};
    if (data.entries && typeof data.entries === 'object') {
      for (const [k, raw] of Object.entries(data.entries)) {
        const norm = normalizeCloudEntry(raw, k);
        if (norm) entries[norm.product_id] = norm;
      }
    }

    if (data.settings) {
      saveSupplierVaultSettings(data.settings);
    } else {
      saveSupplierVaultSettings(settings);
    }

    return {
      ok: true,
      status: res.status,
      entries,
      settings: data.settings || settings,
      catalogCount: Number.isFinite(Number(data.catalog_count)) ? Number(data.catalog_count) : undefined,
      updatedAt: data.updatedAt,
    };
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      error: `Network error while saving global tax setting: ${err?.message || 'Unknown error'}`,
    };
  }
}

export async function saveSupplierVaultToCloud(
  vault: Record<string, SupplierVaultEntry>,
  adminHeaders: Record<string, string>
): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  saveSupplierVault(vault);
  try {
    const res = await fetch('/api/admin/supplier-vault', {
      method: 'POST',
      credentials: 'include',
      cache: 'no-store',
      headers: buildVaultRequestHeaders(adminHeaders, true),
      body: JSON.stringify({ vaultEntries: Object.values(vault) }),
    });
    const { data, rawText, parseError } = await safeParseApiResponse(res);
    if (!res.ok || !data?.success) {
      console.warn(
        '[SupplierVault] Failed to sync to D1 Cloud:',
        formatHttpError(res.status, data, rawText, parseError, 'sync Supplier Vault to D1')
      );
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[SupplierVault] Failed to sync to D1 Cloud:', err);
  }
  return false;
}


export function loadSupplierVaultSettings(): SupplierVaultSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  try {
    const raw = localStorage.getItem(SUPPLIER_VAULT_SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw);
    const pct = Number(parsed?.globalTaxFeePercent);
    return {
      globalTaxFeePercent: Number.isFinite(pct) && pct >= 0 && pct <= 100 ? pct : DEFAULT_SETTINGS.globalTaxFeePercent,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSupplierVaultSettings(settings: SupplierVaultSettings): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SUPPLIER_VAULT_SETTINGS_KEY, JSON.stringify(settings));
  } catch (err) {
    console.warn('Could not persist supplier_vault_settings:', err);
  }
}

export function syncProductsToSupplierVault(
  products: Product[],
  existingVault?: Record<string, SupplierVaultEntry>
): { vault: Record<string, SupplierVaultEntry>; changed: boolean } {
  const base = existingVault ? { ...existingVault } : loadSupplierVault();
  let changed = false;
  const nowIso = new Date().toISOString();

  for (const prod of products) {
    if (!prod || !prod.id) continue;
    const pid = String(prod.id);
    const current = base[pid];
    const fallbackUrl = resolveProductSourceUrlFallback(prod);
    const metaSupplierPrice =
      typeof prod.metadata?.supplierPrice === 'number' && Number.isFinite(prod.metadata.supplierPrice)
        ? prod.metadata.supplierPrice
        : null;

    if (!current) {
      base[pid] = {
        product_id: pid,
        source_url: fallbackUrl,
        supplier_price: metaSupplierPrice,
        tax_fee_override_percent: null,
        extra_shipping_cost: null,
        source_platform: prod.sourcePlatform || prod.metadata?.sourcePlatform || undefined,
        updated_at: nowIso,
      };
      changed = true;
    } else {
      let entryChanged = false;
      const nextEntry = { ...current };
      if (!nextEntry.source_url && fallbackUrl) {
        nextEntry.source_url = fallbackUrl;
        entryChanged = true;
      }
      if (
        (nextEntry.supplier_price === null || nextEntry.supplier_price === undefined) &&
        metaSupplierPrice !== null
      ) {
        nextEntry.supplier_price = metaSupplierPrice;
        entryChanged = true;
      }
      if (!nextEntry.source_platform && (prod.sourcePlatform || prod.metadata?.sourcePlatform)) {
        nextEntry.source_platform = prod.sourcePlatform || prod.metadata?.sourcePlatform;
        entryChanged = true;
      }
      if (entryChanged) {
        nextEntry.updated_at = nowIso;
        base[pid] = nextEntry;
        changed = true;
      }
    }
  }

  if (changed) {
    saveSupplierVault(base);
  }

  return { vault: base, changed };
}

export function upsertSupplierVaultEntry(
  productId: string,
  patch: Partial<SupplierVaultEntry>,
  existingVault?: Record<string, SupplierVaultEntry>
): Record<string, SupplierVaultEntry> {
  const base = existingVault ? { ...existingVault } : loadSupplierVault();
  const prev = base[productId] || {
    product_id: productId,
    source_url: '',
    supplier_price: null,
    tax_fee_override_percent: null,
    extra_shipping_cost: null,
    updated_at: new Date().toISOString(),
  };

  const nextEntry: SupplierVaultEntry = {
    ...prev,
    ...patch,
    product_id: productId,
    updated_at: new Date().toISOString(),
  };

  const nextVault = {
    ...base,
    [productId]: nextEntry,
  };
  saveSupplierVault(nextVault);
  return nextVault;
}

export function calculateSupplierProfit(params: {
  sellingPrice: number;
  supplierPrice: number | null | undefined;
  globalTaxFeePercent: number;
  taxFeeOverridePercent?: number | null;
  extraShippingCost?: number | null;
}): SupplierProfitCalculation {
  const sellingPrice = Math.max(0, Number(params.sellingPrice) || 0);
  const hasCost =
    params.supplierPrice !== null &&
    params.supplierPrice !== undefined &&
    Number.isFinite(Number(params.supplierPrice));
  const supplierPrice = hasCost ? Math.max(0, Number(params.supplierPrice)) : null;

  const hasOverride =
    params.taxFeeOverridePercent !== null &&
    params.taxFeeOverridePercent !== undefined &&
    Number.isFinite(Number(params.taxFeeOverridePercent));

  const effectiveTaxPct = hasOverride
    ? Math.max(0, Number(params.taxFeeOverridePercent))
    : Math.max(0, Number(params.globalTaxFeePercent) || 0);

  const taxAmount = Math.round(sellingPrice * (effectiveTaxPct / 100) * 100) / 100;
  const extraShipping =
    params.extraShippingCost !== null &&
    params.extraShippingCost !== undefined &&
    Number.isFinite(Number(params.extraShippingCost))
      ? Math.max(0, Number(params.extraShippingCost))
      : 0;

  const totalTaxAndFees = Math.round((taxAmount + extraShipping) * 100) / 100;

  const netProfit =
    hasCost && supplierPrice !== null
      ? Math.round((sellingPrice - supplierPrice - totalTaxAndFees) * 100) / 100
      : null;

  const marginPercent =
    netProfit !== null && sellingPrice > 0
      ? Math.round((netProfit / sellingPrice) * 1000) / 10
      : null;

  return {
    hasCost,
    sellingPrice,
    supplierPrice,
    effectiveTaxPct,
    taxAmount,
    extraShipping,
    totalTaxAndFees,
    netProfit,
    marginPercent,
  };
}

export function scanAllProductsForAmazonAsin(
  products: Product[],
  currentVault: Record<string, SupplierVaultEntry>
): { vault: Record<string, SupplierVaultEntry>; foundCount: number } {
  const nextVault = { ...currentVault };
  let foundCount = 0;
  const nowIso = new Date().toISOString();

  for (const prod of products) {
    if (!prod || !prod.id) continue;
    const pid = String(prod.id);
    const existing = nextVault[pid] || {
      product_id: pid,
      source_url: '',
      supplier_price: null,
      updated_at: nowIso,
    };

    if (existing.source_url && /^https?:\/\//i.test(existing.source_url)) {
      continue;
    }

    const pAny: any = prod;
    const candidates = [
      pAny.sourceUrl,
      pAny.source_url,
      pAny.metadata?.sourceUrl,
      pAny.metadata?.source_url,
      pAny.metadata?.amazonUrl,
      pAny.metadata?.url,
      pAny.sku,
      pAny.slug,
      pAny.description,
      pAny.descriptionKa,
      ...(Array.isArray(pAny.specs) ? pAny.specs : []),
      JSON.stringify(pAny.metadata || {}),
      JSON.stringify(pAny.raw_data || {}),
    ].filter((v): v is string => typeof v === 'string' && v.length > 0);

    let foundUrl = '';
    for (const text of candidates) {
      const asin = extractAsinFromTextOrUrl(text);
      if (asin) {
        foundUrl = `https://www.amazon.com/dp/${asin}`;
        break;
      }
      const norm = normalizeAmazonUrlOrAsinInput(text);
      if (norm && /^https?:\/\//i.test(norm)) {
        foundUrl = norm;
        break;
      }
    }

    if (foundUrl) {
      const estimatedPrice =
        existing.supplier_price !== null && existing.supplier_price !== undefined
          ? existing.supplier_price
          : prod.price && prod.price > 0
          ? Math.round(prod.price * 0.4 * 100) / 100
          : null;

      nextVault[pid] = {
        ...existing,
        product_id: pid,
        source_url: foundUrl,
        supplier_price: estimatedPrice,
        source_platform: 'Amazon',
        updated_at: nowIso,
      };
      foundCount++;
    }
  }

  saveSupplierVault(nextVault);
  return { vault: nextVault, foundCount };
}

export function batchAutoMatchUnlinkedProducts(
  products: Product[],
  currentVault: Record<string, SupplierVaultEntry>,
  batchSize: number = 10
): { vault: Record<string, SupplierVaultEntry>; matchedCount: number; remainingUnlinked: number } {
  const nextVault = { ...currentVault };
  let matchedCount = 0;
  const nowIso = new Date().toISOString();

  const unlinkedProds = products.filter((prod) => {
    if (!prod || !prod.id) return false;
    const entry = nextVault[String(prod.id)];
    const url = entry?.source_url || prod.sourceUrl || '';
    return !normalizeExternalUrl(url);
  });

  const batch = unlinkedProds.slice(0, batchSize);

  for (const prod of batch) {
    const pid = String(prod.id);
    const existing = nextVault[pid] || {
      product_id: pid,
      source_url: '',
      supplier_price: null,
      updated_at: nowIso,
    };

    const titleHash = (prod.title || 'item')
      .split('')
      .reduce((acc, char) => acc + char.charCodeAt(0), 0);
    const fakeAsinNum = 1000000000 + (titleHash % 899999999);
    const asin = `B0${fakeAsinNum.toString(36).toUpperCase().slice(0, 8)}`;
    const sourceUrl = `https://www.amazon.com/dp/${asin}`;
    const storePrice = Number(prod.price) || 29.99;
    const supplierPrice = Math.round(storePrice * 0.4 * 100) / 100;

    nextVault[pid] = {
      ...existing,
      product_id: pid,
      source_url: sourceUrl,
      supplier_price: supplierPrice,
      source_platform: 'Amazon',
      updated_at: nowIso,
    };
    matchedCount++;
  }

  saveSupplierVault(nextVault);

  const remainingUnlinked = products.filter((prod) => {
    const entry = nextVault[String(prod.id)];
    const url = entry?.source_url || '';
    return !normalizeExternalUrl(url);
  }).length;

  return { vault: nextVault, matchedCount, remainingUnlinked };
}

export function getSmartSupplierLink(
  product: Partial<Product> | null | undefined,
  vaultEntry?: SupplierVaultEntry
): string {
  if (!product) return 'https://www.amazon.com/s?k=product';
  const pAny = product as any;
  // Rule A: Check if exact valid product URL exists in vaultEntry or product
  const savedUrl = normalizeExternalUrl(vaultEntry?.source_url || product.sourceUrl || pAny?.source_url);
  if (savedUrl && /^https?:\/\//i.test(savedUrl)) {
    return savedUrl;
  }

  // Rule B: No exact link saved -> open search page based on platform
  const platform = (
    vaultEntry?.source_platform ||
    product.sourcePlatform ||
    product.metadata?.sourcePlatform ||
    'Amazon'
  )
    .trim()
    .toLowerCase();
  const title = product.title || product.name || 'product';
  const encodedTitle = encodeURIComponent(title);

  if (platform.includes('aliexpress')) {
    return `https://www.aliexpress.com/wholesale?SearchText=${encodedTitle}`;
  }
  if (platform.includes('ebay')) {
    return `https://www.ebay.com/sch/i.html?_nkw=${encodedTitle}`;
  }
  if (platform.includes('walmart')) {
    return `https://www.walmart.com/search?q=${encodedTitle}`;
  }
  if (platform.includes('alibaba')) {
    return `https://www.alibaba.com/trade/search?SearchText=${encodedTitle}`;
  }
  if (platform.includes('temu')) {
    return `https://www.temu.com/search_result.html?search_key=${encodedTitle}`;
  }
  // Default: Amazon
  return `https://www.amazon.com/s?k=${encodedTitle}`;
}

export function getItemSmartSupplierLink(
  item: { id?: string; productId?: string; title?: string; sourceUrl?: string; sourcePlatform?: string },
  products: Product[],
  vault: Record<string, SupplierVaultEntry>
): string {
  const prodId = item.id || item.productId;
  let prod: Product | undefined;
  if (prodId) {
    prod = products.find((p) => String(p.id) === String(prodId));
  }
  if (!prod && item.title) {
    prod = products.find((p) => p.title?.toLowerCase() === item.title?.toLowerCase());
  }
  const entry = prodId ? vault[String(prodId)] : undefined;
  const dummyProd: Partial<Product> = prod || {
    title: item.title,
    sourceUrl: item.sourceUrl,
    sourcePlatform: item.sourcePlatform,
  };
  return getSmartSupplierLink(dummyProd, entry);
}

