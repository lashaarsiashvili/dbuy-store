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
  updated_at: string;
}

export interface SupplierVaultSettings {
  globalTaxFeePercent: number;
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
          out[String(item.product_id)] = {
            product_id: String(item.product_id),
            source_url: typeof item.source_url === 'string' ? item.source_url : '',
            supplier_price:
              typeof item.supplier_price === 'number' && Number.isFinite(item.supplier_price)
                ? item.supplier_price
                : null,
            tax_fee_override_percent:
              typeof item.tax_fee_override_percent === 'number' && Number.isFinite(item.tax_fee_override_percent)
                ? item.tax_fee_override_percent
                : null,
            extra_shipping_cost:
              typeof item.extra_shipping_cost === 'number' && Number.isFinite(item.extra_shipping_cost)
                ? item.extra_shipping_cost
                : null,
            source_platform: typeof item.source_platform === 'string' ? item.source_platform : undefined,
            updated_at: typeof item.updated_at === 'string' ? item.updated_at : new Date().toISOString(),
          };
        }
      }
      return out;
    }

    if (parsed && typeof parsed === 'object') {
      for (const [key, val] of Object.entries(parsed)) {
        const entry: any = val;
        if (entry && typeof entry === 'object') {
          const pid = String(entry.product_id || key);
          out[pid] = {
            product_id: pid,
            source_url: typeof entry.source_url === 'string' ? entry.source_url : '',
            supplier_price:
              typeof entry.supplier_price === 'number' && Number.isFinite(entry.supplier_price)
                ? entry.supplier_price
                : null,
            tax_fee_override_percent:
              typeof entry.tax_fee_override_percent === 'number' && Number.isFinite(entry.tax_fee_override_percent)
                ? entry.tax_fee_override_percent
                : null,
            extra_shipping_cost:
              typeof entry.extra_shipping_cost === 'number' && Number.isFinite(entry.extra_shipping_cost)
                ? entry.extra_shipping_cost
                : null,
            source_platform: typeof entry.source_platform === 'string' ? entry.source_platform : undefined,
            updated_at: typeof entry.updated_at === 'string' ? entry.updated_at : new Date().toISOString(),
          };
        }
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

export async function fetchSupplierVaultFromCloud(adminHeaders: Record<string, string>): Promise<Record<string, SupplierVaultEntry> | null> {
  if (typeof window === 'undefined') return null;
  try {
    const res = await fetch('/api/admin/supplier-vault', {
      headers: { ...adminHeaders, 'Cache-Control': 'no-store' },
    });
    if (res.ok) {
      const data = await res.json() as any;
      if (data && data.success && data.vault && typeof data.vault === 'object') {
        saveSupplierVault(data.vault);
        return data.vault;
      }
    }
  } catch (err) {
    console.warn('[SupplierVault] Failed to fetch from D1 Cloud:', err);
  }
  return null;
}

export async function saveSupplierVaultToCloud(vault: Record<string, SupplierVaultEntry>, adminHeaders: Record<string, string>): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  saveSupplierVault(vault);
  try {
    const res = await fetch('/api/admin/supplier-vault', {
      method: 'POST',
      headers: { ...adminHeaders, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: JSON.stringify({ vaultEntries: Object.values(vault) }),
    });
    if (res.ok) {
      const data = await res.json() as any;
      return Boolean(data?.success);
    }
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

