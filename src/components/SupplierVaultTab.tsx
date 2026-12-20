import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calculator,
  Check,
  CheckCircle2,
  Cloud,
  DollarSign,
  ExternalLink,
  Link as LinkIcon,
  Loader2,
  Package,
  Percent,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShoppingBag,
  TrendingDown,
  TrendingUp,
  Truck,
  X,
  UploadCloud,
} from 'lucide-react';
import type { Product } from '../types';
import { CachedImage } from './CachedImage';
import {
  SupplierVaultEntry,
  calculateSupplierProfit,
  detectPlatformBadgeFromUrl,
  normalizeExternalUrl,
  getSmartSupplierLink,
} from '../utils/supplierVault';
import { extractAsinFromTextOrUrl, normalizeAmazonUrlOrAsinInput } from '../utils/productScraper';

export type VaultRowSaveState = 'idle' | 'saving' | 'saved' | 'error';

interface SupplierVaultTabProps {
  products: Product[];
  vault: Record<string, SupplierVaultEntry>;
  globalTaxFeePercent: number;
  onGlobalTaxFeePercentChange: (pct: number) => Promise<boolean> | void;
  onUpdateEntry: (productId: string, patch: Partial<SupplierVaultEntry>) => Promise<boolean> | void;
  onBulkUpdateVault?: (vault: Record<string, SupplierVaultEntry>) => void;
  highlightedProductId: string | null;
  onClearHighlight: () => void;
  onJumpToCatalogProduct?: (productId: string) => void;
  isKa?: boolean;
  // D1 Hydration & Save status props
  isHydrating?: boolean;
  isHydrated?: boolean;
  loadError?: string | null;
  saveStatus?: 'idle' | 'saving' | 'saved' | 'error';
  saveError?: string | null;
  lastSavedAt?: string | null;
  rowStatuses?: Record<string, VaultRowSaveState>;
  rowErrors?: Record<string, string>;
  d1CatalogCount?: number | null;
  d1Warning?: string | null;
  onRetryHydrate?: () => Promise<boolean> | void;
}

type VaultFilterMode =
  | 'all'
  | 'linked'
  | 'unlinked'
  | 'costed'
  | 'uncosted'
  | 'profitable'
  | 'loss';

interface DraftFields {
  source_url: string;
  supplier_price: string;
  tax_fee_override_percent: string;
  extra_shipping_cost: string;
  source_platform: string;
}

function entryToDraft(entry: SupplierVaultEntry): DraftFields {
  return {
    source_url: entry.source_url || '',
    supplier_price:
      entry.supplier_price !== null && entry.supplier_price !== undefined
        ? String(entry.supplier_price)
        : '',
    tax_fee_override_percent:
      entry.tax_fee_override_percent !== null && entry.tax_fee_override_percent !== undefined
        ? String(entry.tax_fee_override_percent)
        : '',
    extra_shipping_cost:
      entry.extra_shipping_cost !== null && entry.extra_shipping_cost !== undefined
        ? String(entry.extra_shipping_cost)
        : '',
    source_platform: entry.source_platform || 'Amazon',
  };
}

function parseOptionalNumber(raw: string, max?: number): number | null {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  const num = parseFloat(trimmed);
  if (!Number.isFinite(num) || num < 0) return null;
  return max !== undefined ? Math.min(max, num) : num;
}

export const SupplierVaultTab: React.FC<SupplierVaultTabProps> = ({
  products = [],
  vault = {},
  globalTaxFeePercent = 10,
  onGlobalTaxFeePercentChange,
  onUpdateEntry,
  highlightedProductId = null,
  onClearHighlight,
  onJumpToCatalogProduct,
  isKa = false,
  isHydrating = false,
  isHydrated = false,
  loadError = null,
  saveStatus = 'idle',
  saveError = null,
  lastSavedAt = null,
  rowStatuses = {},
  rowErrors = {},
  d1CatalogCount = null,
  d1Warning = null,
  onRetryHydrate,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<VaultFilterMode>('all');

  // Pagination (25 items per page to display all products seamlessly)
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 25;

  const [pasteHtmlModalProduct, setPasteHtmlModalProduct] = useState<Product | null>(null);
  const [htmlPasteInput, setHtmlPasteInput] = useState('');

  // Local draft values so typing never spams D1 or overwrites stored values with 0.00 before blur/save
  const [drafts, setDrafts] = useState<Record<string, DraftFields>>({});
  const [globalTaxDraft, setGlobalTaxDraft] = useState<string>(String(globalTaxFeePercent));

  useEffect(() => {
    setGlobalTaxDraft(String(globalTaxFeePercent));
  }, [globalTaxFeePercent]);

  useEffect(() => {
    if (!highlightedProductId) return;
    setSearchQuery('');
    setFilterMode('all');

    const scrollTimer = window.setTimeout(() => {
      const el = document.getElementById(`vault-row-${highlightedProductId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 80);

    const clearTimer = window.setTimeout(() => {
      onClearHighlight();
    }, 4000);

    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [highlightedProductId, onClearHighlight]);

  const rows = useMemo(() => {
    return products.map((product) => {
      const entry = vault[product.id] || {
        product_id: product.id,
        source_url: product.sourceUrl || product.metadata?.sourceUrl || '',
        supplier_price:
          typeof product.metadata?.supplierPrice === 'number' ? product.metadata.supplierPrice : null,
        tax_fee_override_percent: null,
        extra_shipping_cost: null,
        source_platform: product.sourcePlatform || product.metadata?.sourcePlatform,
        updated_at: '',
      };

      const draft = drafts[product.id];
      const effectiveSourceUrl = draft ? draft.source_url : (entry.source_url || '');
      const effectiveSupplierPrice = draft
        ? parseOptionalNumber(draft.supplier_price)
        : entry.supplier_price;
      const effectiveTaxOverride = draft
        ? parseOptionalNumber(draft.tax_fee_override_percent, 100)
        : entry.tax_fee_override_percent;
      const effectiveExtraShipping = draft
        ? parseOptionalNumber(draft.extra_shipping_cost)
        : entry.extra_shipping_cost;

      const computedCalc = calculateSupplierProfit({
        sellingPrice: Number(product.price) || 0,
        supplierPrice: effectiveSupplierPrice,
        globalTaxFeePercent,
        taxFeeOverridePercent: effectiveTaxOverride,
        extraShippingCost: effectiveExtraShipping,
      });

      // Use authoritative server-computed net_profit / margin_percent when row has no unsaved draft
      const calc =
        !draft &&
        entry.net_profit !== undefined &&
        entry.net_profit !== null &&
        Number.isFinite(entry.net_profit)
          ? {
              ...computedCalc,
              hasCost: true,
              netProfit: entry.net_profit,
              marginPercent:
                entry.margin_percent !== undefined && entry.margin_percent !== null
                  ? entry.margin_percent
                  : computedCalc.marginPercent,
              totalTaxAndFees:
                entry.total_fees !== undefined && entry.total_fees !== null
                  ? entry.total_fees
                  : computedCalc.totalTaxAndFees,
              effectiveTaxPct:
                entry.effective_tax_pct !== undefined && entry.effective_tax_pct !== null
                  ? entry.effective_tax_pct
                  : computedCalc.effectiveTaxPct,
            }
          : computedCalc;

      const normalizedUrl = normalizeExternalUrl(effectiveSourceUrl);
      const platformBadge = detectPlatformBadgeFromUrl(
        normalizedUrl,
        draft?.source_platform || entry.source_platform || product.sourcePlatform
      );

      return {
        product,
        entry,
        draft,
        calc,
        normalizedUrl,
        platformBadge,
      };
    });
  }, [products, vault, globalTaxFeePercent, drafts]);

  const summary = useMemo(() => {
    let linkedCount = 0;
    let costedCount = 0;
    let totalNetProfit = 0;
    let marginSum = 0;
    let marginCount = 0;

    for (const row of rows) {
      if (row.normalizedUrl) linkedCount++;
      if (row.calc.hasCost && row.calc.netProfit !== null) {
        costedCount++;
        totalNetProfit += row.calc.netProfit;
        if (row.calc.marginPercent !== null) {
          marginSum += row.calc.marginPercent;
          marginCount++;
        }
      }
    }

    return {
      totalCount: rows.length,
      linkedCount,
      costedCount,
      totalNetProfit: Math.round(totalNetProfit * 100) / 100,
      avgMargin: marginCount > 0 ? Math.round((marginSum / marginCount) * 10) / 10 : null,
    };
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((row) => {
      if (q) {
        const titleMatch = (row.product.title || '').toLowerCase().includes(q);
        const titleKaMatch = (row.product.titleKa || '').toLowerCase().includes(q);
        const idMatch = (row.product.id || '').toLowerCase().includes(q);
        const urlMatch = (row.entry.source_url || '').toLowerCase().includes(q);
        if (!titleMatch && !titleKaMatch && !idMatch && !urlMatch) return false;
      }

      switch (filterMode) {
        case 'linked':
          return Boolean(row.normalizedUrl);
        case 'unlinked':
          return !row.normalizedUrl;
        case 'costed':
          return row.calc.hasCost;
        case 'uncosted':
          return !row.calc.hasCost;
        case 'profitable':
          return row.calc.hasCost && (row.calc.netProfit ?? 0) > 0;
        case 'loss':
          return row.calc.hasCost && (row.calc.netProfit ?? 0) < 0;
        default:
          return true;
      }
    });
  }, [rows, searchQuery, filterMode]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, filterMode]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const paginatedRows = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredRows.slice(start, start + pageSize);
  }, [filteredRows, currentPage, pageSize]);

  const setDraftField = (productId: string, entry: SupplierVaultEntry, field: keyof DraftFields, value: string) => {
    setDrafts((prev) => ({
      ...prev,
      [productId]: {
        ...(prev[productId] || entryToDraft(entry)),
        [field]: value,
      },
    }));
  };

  const clearDraft = (productId: string) => {
    setDrafts((prev) => {
      if (!(productId in prev)) return prev;
      const next = { ...prev };
      delete next[productId];
      return next;
    });
  };

  const clearDraftIfUnchanged = (productId: string, snapshot?: DraftFields) => {
    setDrafts((prev) => {
      if (!(productId in prev)) return prev;
      if (snapshot) {
        const cur = prev[productId];
        if (
          cur.source_url !== snapshot.source_url ||
          cur.supplier_price !== snapshot.supplier_price ||
          cur.tax_fee_override_percent !== snapshot.tax_fee_override_percent ||
          cur.extra_shipping_cost !== snapshot.extra_shipping_cost ||
          cur.source_platform !== snapshot.source_platform
        ) {
          return prev;
        }
      }
      const next = { ...prev };
      delete next[productId];
      return next;
    });
  };

  const handleRefreshFromD1 = async () => {
    if (!onRetryHydrate) return;
    const ok = await onRetryHydrate();
    if (ok !== false) {
      setDrafts({});
    }
  };

  const commitField = async (
    productId: string,
    _entry: SupplierVaultEntry,
    patch: Partial<SupplierVaultEntry>,
    clearRowDraft = false,
    snapshot?: DraftFields
  ) => {
    const ok = await onUpdateEntry(productId, patch);
    if (clearRowDraft && ok !== false) {
      clearDraftIfUnchanged(productId, snapshot);
    }
  };

  const commitFullRowDraft = async (productId: string, _entry: SupplierVaultEntry) => {
    const draft = drafts[productId];
    if (!draft) return;
    const patch: Partial<SupplierVaultEntry> = {
      source_url: draft.source_url.trim(),
      source_platform: draft.source_platform || 'Amazon',
      supplier_price: parseOptionalNumber(draft.supplier_price),
      tax_fee_override_percent: parseOptionalNumber(draft.tax_fee_override_percent, 100),
      extra_shipping_cost: parseOptionalNumber(draft.extra_shipping_cost),
    };
    const ok = await onUpdateEntry(productId, patch);
    if (ok !== false) {
      clearDraftIfUnchanged(productId, draft);
    }
  };

  const commitGlobalTaxDraft = async (nextVal?: number) => {
    const parsed = nextVal !== undefined ? nextVal : parseFloat(globalTaxDraft);
    if (!Number.isFinite(parsed)) {
      setGlobalTaxDraft(String(globalTaxFeePercent));
      return;
    }
    const clamped = Math.min(100, Math.max(0, parsed));
    setGlobalTaxDraft(String(clamped));
    if (clamped !== globalTaxFeePercent || nextVal !== undefined) {
      await onGlobalTaxFeePercentChange(clamped);
    }
  };

  const formatSignedUsd = (val: number): string => {
    const abs = Math.abs(val).toFixed(2);
    if (val > 0) return `+$${abs}`;
    if (val < 0) return `-$${abs}`;
    return `$${abs}`;
  };

  const getPlatformBadgeClass = (badge: string) => {
    switch (badge) {
      case 'Amazon':
        return 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800';
      case 'eBay':
        return 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800';
      case 'AliExpress':
        return 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800';
      case 'Walmart':
        return 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800';
      case 'Alibaba':
      case 'Temu':
        return 'bg-orange-50 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 border-orange-200 dark:border-orange-800';
      case 'Supplier':
        return 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800';
      default:
        return 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700';
    }
  };

  const renderRowSaveIndicator = (productId: string, hasUnsavedChanges: boolean) => {
    const status = rowStatuses[productId] || 'idle';
    const errText = rowErrors[productId];
    if (status === 'saving') {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-blue-600 dark:text-blue-400">
          <Loader2 className="w-3 h-3 animate-spin" />
          <span>{isKa ? 'ინახება...' : 'Saving...'}</span>
        </span>
      );
    }
    if (status === 'error') {
      return (
        <span
          className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-600 dark:text-rose-400 text-right max-w-[170px] truncate"
          title={errText || 'Failed to save to D1'}
        >
          <AlertTriangle className="w-3 h-3 shrink-0" />
          <span className="truncate">{errText || (isKa ? 'შეცდომა' : 'Save failed')}</span>
        </span>
      );
    }
    if (hasUnsavedChanges) {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-600 dark:text-amber-400">
          <span>{isKa ? 'შესანახია' : 'Unsaved'}</span>
        </span>
      );
    }
    if (status === 'saved') {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
          <Check className="w-3 h-3" />
          <span>{isKa ? 'შენახულია D1' : 'Saved'}</span>
        </span>
      );
    }
    return null;
  };

  return (
    <div className="space-y-5">
      {/* D1 Cloud Sync Status Banner */}
      <div
        className={`rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs ${
          loadError || saveStatus === 'error'
            ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
            : isHydrating || saveStatus === 'saving'
            ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200'
            : 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-200'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {loadError || saveStatus === 'error' ? (
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
          ) : isHydrating || saveStatus === 'saving' ? (
            <Loader2 className="w-4 h-4 shrink-0 animate-spin text-blue-600 dark:text-blue-400" />
          ) : (
            <Cloud className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          )}
          <div className="min-w-0">
            <span className="font-bold">
              {loadError
                ? loadError
                : saveStatus === 'error'
                ? saveError || (isKa ? 'D1 შენახვა ვერ მოხერხდა.' : 'Could not save changes to D1.')
                : isHydrating
                ? isKa
                  ? 'იტვირთება Supplier Vault მონაცემები D1-დან...'
                  : 'Loading Supplier Vault costs from D1...'
                : saveStatus === 'saving'
                ? isKa
                  ? 'ინახება D1 ბაზაში...'
                  : 'Saving changes to D1...'
                : saveStatus === 'saved'
                ? isKa
                  ? 'ყველა ცვლილება შენახულია Cloudflare D1-ში'
                  : 'All changes saved to Cloudflare D1'
                : isHydrated
                ? isKa
                  ? 'სინქრონიზებულია Cloudflare D1-თან (Incognito-შიც ინახება)'
                  : 'Synced with Cloudflare D1 (persists across incognito sessions)'
                : isKa
                ? 'მზადაა D1 სინქრონიზაციისთვის'
                : 'Ready for Cloudflare D1 sync'}
            </span>
            {lastSavedAt && !loadError && saveStatus !== 'error' && (
              <span className="ml-2 text-[10px] opacity-75 font-mono">
                {new Date(lastSavedAt).toLocaleTimeString()}
              </span>
            )}
            {d1CatalogCount !== null && !loadError && saveStatus !== 'error' && (
              <span className="ml-2 text-[10px] opacity-80 font-mono">
                ({isKa ? `D1 კატალოგი: ${d1CatalogCount}` : `D1 catalog: ${d1CatalogCount}`})
              </span>
            )}
            {d1Warning && !loadError && (
              <span className="block text-[10px] font-semibold text-amber-700 dark:text-amber-300 mt-0.5">
                {d1Warning}
              </span>
            )}
          </div>
        </div>

        {onRetryHydrate && (
          <button
            type="button"
            onClick={() => void handleRefreshFromD1()}
            disabled={isHydrating}
            className="px-3 py-1.5 rounded-xl text-[11px] font-bold bg-white/80 dark:bg-slate-900/70 border border-current/20 hover:bg-white dark:hover:bg-slate-900 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isHydrating ? 'animate-spin' : ''}`} />
            <span>{isKa ? 'D1 განახლება' : 'Refresh from D1'}</span>
          </button>
        )}
      </div>

      {/* Top Global Tax/Fee Setting + Profit Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Global Tax & Fee Setting Card */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
                <Calculator className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-black text-slate-900 dark:text-white">
                  {isKa ? 'გლობალური გადასახადი & საკომისიო (%)' : 'Global Tax & Gateway Fee Setting'}
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isKa
                    ? 'სუფთა მოგება = გასაყიდი ფასი − შესყიდვის ფასი − გადასახადი & საკომისიო'
                    : 'Net Profit = Store Price − Source Cost − Tax & Fees (computed server-side)'}
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <div className="relative w-28">
              <input
                type="number"
                step="0.5"
                min="0"
                max="100"
                value={globalTaxDraft}
                onChange={(e) => setGlobalTaxDraft(e.target.value)}
                onBlur={() => void commitGlobalTaxDraft()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.currentTarget.blur();
                  }
                }}
                aria-label="Global Tax and Fee Percentage"
                className="w-full pl-3 pr-7 py-2 text-sm font-black bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
              />
              <Percent className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {[10, 12, 15, 20].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => void commitGlobalTaxDraft(preset)}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    globalTaxFeePercent === preset
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-emerald-400'
                  }`}
                >
                  {preset}%
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
              <span className="text-[10px] font-bold uppercase tracking-wider">
                {isKa ? 'სინქრონიზებული' : 'Synced Catalog'}
              </span>
              <Package className="w-4 h-4 text-blue-500" />
            </div>
            <div className="mt-2">
              <p className="text-xl font-black text-slate-900 dark:text-white">{summary.totalCount}</p>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                {isKa ? 'ყველა პროდუქტი' : 'Auto-synced items'}
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
              <span className="text-[10px] font-bold uppercase tracking-wider">
                {isKa ? 'წყარო მიბმულია' : 'Source Linked'}
              </span>
              <LinkIcon className="w-4 h-4 text-indigo-500" />
            </div>
            <div className="mt-2">
              <p className="text-xl font-black text-indigo-600 dark:text-indigo-400">
                {summary.linkedCount}
                <span className="text-xs font-bold text-slate-400 ml-1">/ {summary.totalCount}</span>
              </p>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                {summary.costedCount} {isKa ? 'ფასით' : 'with source cost'}
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
              <span className="text-[10px] font-bold uppercase tracking-wider">
                {isKa ? 'სუფთა მოგება' : 'Net Profit Sum'}
              </span>
              {summary.totalNetProfit >= 0 ? (
                <TrendingUp className="w-4 h-4 text-emerald-500" />
              ) : (
                <TrendingDown className="w-4 h-4 text-rose-500" />
              )}
            </div>
            <div className="mt-2">
              <p
                className={`text-xl font-black ${
                  summary.costedCount === 0
                    ? 'text-slate-400 dark:text-slate-500'
                    : summary.totalNetProfit >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {summary.costedCount === 0 ? '—' : formatSignedUsd(summary.totalNetProfit)}
              </p>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                {summary.costedCount > 0
                  ? isKa
                    ? `${summary.costedCount} პროდუქტზე`
                    : `Across ${summary.costedCount} costed items`
                  : isKa
                  ? 'შეიყვანეთ შესყიდვის ფასი'
                  : 'Enter source costs below'}
              </p>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-xs flex flex-col justify-between">
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
              <span className="text-[10px] font-bold uppercase tracking-wider">
                {isKa ? 'საშ. მარჟა' : 'Avg Margin %'}
              </span>
              <DollarSign className="w-4 h-4 text-amber-500" />
            </div>
            <div className="mt-2">
              <p
                className={`text-xl font-black ${
                  summary.avgMargin === null
                    ? 'text-slate-400 dark:text-slate-500'
                    : summary.avgMargin >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {summary.avgMargin === null ? '—' : `${summary.avgMargin > 0 ? '+' : ''}${summary.avgMargin}%`}
              </p>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                {isKa ? `${globalTaxFeePercent}% გადასახადის შემდეგ` : `After ${globalTaxFeePercent}% tax/fees`}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Main Supplier Vault & Profit Table Card */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        {/* Toolbar */}
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>{isKa ? 'Supplier Vault & მოგების კალკულატორი' : 'Supplier Vault & Net Profit Calculator'}</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                {filteredRows.length} / {rows.length}
              </span>
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {isKa
                ? 'ცვლილებები ინახება D1 ბაზაში ველიდან გამოსვლისას (blur), Enter-ზე ან Save ღილაკით.'
                : 'Changes save to D1 on blur, Enter, or clicking Save — never overwriting untouched products.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Search */}
            <div className="relative min-w-[220px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isKa ? 'ძიება: პროდუქტი ან ბმული...' : 'Search product, ID, or URL...'}
                className="w-full pl-8 pr-8 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Filter */}
            <select
              value={filterMode}
              onChange={(e) => setFilterMode(e.target.value as VaultFilterMode)}
              className="px-3 py-2 text-xs font-semibold bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-hidden cursor-pointer"
            >
              <option value="all">{isKa ? 'ყველა პროდუქტი' : 'All Products'}</option>
              <option value="linked">{isKa ? 'მხოლოდ მიბმული ბმულით' : 'Has Source Link (Linked)'}</option>
              <option value="unlinked">{isKa ? 'ბმულის გარეშე' : 'Missing Source Link (Unlinked)'}</option>
              <option value="costed">{isKa ? 'შესყიდვის ფასით' : 'Has Source Cost'}</option>
              <option value="uncosted">{isKa ? 'ფასის გარეშე' : 'Missing Source Cost'}</option>
              <option value="profitable">{isKa ? 'მომგებიანი (> $0)' : 'Profitable (> $0)'}</option>
              <option value="loss">{isKa ? 'წამგებიანი (< $0)' : 'Negative Margin (< $0)'}</option>
            </select>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-900 dark:text-gray-100">
            <thead className="bg-slate-50 dark:bg-slate-800/90 text-slate-500 dark:text-gray-300 font-semibold border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="p-4 min-w-[240px]">
                  {isKa ? 'პროდუქტი & სურათი' : 'Product Name & Image'}
                </th>
                <th className="p-4 min-w-[290px]">
                  {isKa ? 'მომწოდებლის ბმული' : 'Source Link'}
                </th>
                <th className="p-4 min-w-[140px]">
                  {isKa ? 'შესყიდვის ფასი (Cost)' : 'Source Price (Cost)'}
                </th>
                <th className="p-4 min-w-[125px]">
                  {isKa ? 'მაღაზიის ფასი' : 'Store Selling Price'}
                </th>
                <th className="p-4 min-w-[215px]">
                  {isKa ? 'გადასახადი & საკომისიო' : 'Tax & Fees Deduction'}
                </th>
                <th className="p-4 min-w-[180px] text-right">
                  {isKa ? 'სუფთა მოგება' : 'Net Profit (სუფთა მოგება)'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {paginatedRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-12 text-center text-slate-400 dark:text-slate-500">
                    <Package className="w-8 h-8 mx-auto mb-2 opacity-40" />
                    <p className="font-semibold text-slate-700 dark:text-slate-300">
                      {isKa ? 'პროდუქტი ვერ მოიძებნა' : 'No matching items in Supplier Vault'}
                    </p>
                    {(searchQuery || filterMode !== 'all') && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setFilterMode('all');
                        }}
                        className="mt-2 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-bold cursor-pointer"
                      >
                        {isKa ? 'ფილტრების გასუფთავება' : 'Reset Filters'}
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                paginatedRows.map(({ product, entry, draft, calc, normalizedUrl, platformBadge }) => {
                  const isHighlighted = highlightedProductId === product.id;
                  const rowStatus = rowStatuses[product.id] || 'idle';
                  const hasOverride =
                    (entry.tax_fee_override_percent !== null &&
                      entry.tax_fee_override_percent !== undefined) ||
                    (entry.extra_shipping_cost !== null &&
                      entry.extra_shipping_cost !== undefined &&
                      entry.extra_shipping_cost > 0);
                  const currentSourceUrl = draft ? draft.source_url : (entry.source_url || '');
                  const currentSourcePlatform = draft
                    ? draft.source_platform
                    : (entry.source_platform || 'Amazon');
                  const currentSupplierPriceStr = draft
                    ? draft.supplier_price
                    : entry.supplier_price !== null && entry.supplier_price !== undefined
                    ? String(entry.supplier_price)
                    : '';
                  const currentTaxStr = draft
                    ? draft.tax_fee_override_percent
                    : entry.tax_fee_override_percent !== null && entry.tax_fee_override_percent !== undefined
                    ? String(entry.tax_fee_override_percent)
                    : '';
                  const currentShipStr = draft
                    ? draft.extra_shipping_cost
                    : entry.extra_shipping_cost !== null && entry.extra_shipping_cost !== undefined
                    ? String(entry.extra_shipping_cost)
                    : '';

                  return (
                    <tr
                      key={product.id}
                      id={`vault-row-${product.id}`}
                      className={`transition-all ${
                        isHighlighted
                          ? 'bg-emerald-50/90 dark:bg-emerald-950/50 ring-2 ring-inset ring-emerald-500'
                          : 'bg-white dark:bg-slate-900 odd:bg-white even:bg-slate-50/40 dark:odd:bg-slate-900 dark:even:bg-slate-800/50 hover:bg-slate-50/90 dark:hover:bg-slate-800/80'
                      }`}
                    >
                      {/* 1. Product Name & Image */}
                      <td className="p-4 align-top">
                        <div className="flex items-start gap-3">
                          <div className="w-12 h-12 rounded-xl overflow-hidden bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0">
                            <CachedImage
                              src={product.image}
                              alt={product.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <a
                                href={getSmartSupplierLink(product, entry)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-bold text-slate-900 dark:text-white line-clamp-2 hover:text-indigo-600 dark:hover:text-indigo-400 hover:underline transition-colors inline-flex items-center gap-1.5"
                                title={entry.source_url ? `Open supplier product page (${platformBadge})` : `Search ${platformBadge} for "${product.title}"`}
                              >
                                <span>{product.title}</span>
                                <ExternalLink className="w-3 h-3 text-slate-400 shrink-0" />
                              </a>
                              {isHighlighted && (
                                <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black bg-emerald-600 text-white">
                                  Selected
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 mt-1">
                              <span className="text-[10px] font-mono text-slate-400 truncate max-w-[145px]">
                                {product.id}
                              </span>
                              {onJumpToCatalogProduct && (
                                <button
                                  type="button"
                                  onClick={() => onJumpToCatalogProduct(product.id)}
                                  className="text-[10px] font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                                  title="Open in Products Catalog"
                                >
                                  Catalog →
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* 2. Source Link (editable URL + Find / Buy from Source + Paste HTML) */}
                      <td className="p-4 align-top">
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <select
                              value={currentSourcePlatform}
                              onChange={(e) => {
                                const nextPlatform = e.target.value;
                                void commitField(product.id, entry, { source_platform: nextPlatform });
                              }}
                              className="px-2 py-0.5 text-[10px] font-bold bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200 cursor-pointer"
                              title="Source platform selector for search fallback"
                            >
                              <option value="Amazon">Amazon</option>
                              <option value="AliExpress">AliExpress</option>
                              <option value="eBay">eBay</option>
                              <option value="Walmart">Walmart</option>
                              <option value="Alibaba">Alibaba</option>
                              <option value="Temu">Temu</option>
                            </select>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold border shrink-0 ${getPlatformBadgeClass(
                                platformBadge
                              )}`}
                            >
                              {platformBadge}
                            </span>
                            {normalizedUrl ? (
                              <a
                                href={normalizedUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-[11px] shadow-xs transition-colors whitespace-nowrap"
                              >
                                <span>{isKa ? 'იპოვე ↗' : 'Find ↗'}</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-400 text-[10px] font-semibold">
                                {isKa ? 'ლინკი არ არის' : 'No link'}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setPasteHtmlModalProduct(product);
                                setHtmlPasteInput('');
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-[10px] transition-colors cursor-pointer"
                              title="Paste Amazon HTML or URL to verify/fix"
                            >
                              <UploadCloud className="w-3 h-3 text-emerald-600" />
                              <span>{isKa ? 'HTML' : 'Paste HTML'}</span>
                            </button>
                          </div>
                          <input
                            type="url"
                            value={currentSourceUrl}
                            onChange={(e) => setDraftField(product.id, entry, 'source_url', e.target.value)}
                            onBlur={() => {
                              const nextUrl = currentSourceUrl.trim();
                              if (draft && nextUrl !== (entry.source_url || '').trim()) {
                                void commitField(product.id, entry, { source_url: nextUrl }, true, draft);
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.currentTarget.blur();
                              }
                            }}
                            placeholder="https://www.amazon.com/dp/..."
                            className="w-full px-2.5 py-1.5 text-[11px] font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                          />
                        </div>
                      </td>

                      {/* 3. Source Price (Cost) */}
                      <td className="p-4 align-top">
                        <div className="space-y-1">
                          <div className="relative">
                            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-xs pointer-events-none">
                              $
                            </span>
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={currentSupplierPriceStr}
                              onChange={(e) => setDraftField(product.id, entry, 'supplier_price', e.target.value)}
                              onBlur={() => {
                                if (!draft) return;
                                const nextVal = parseOptionalNumber(draft.supplier_price);
                                if (nextVal !== (entry.supplier_price ?? null)) {
                                  void commitField(product.id, entry, { supplier_price: nextVal }, true, draft);
                                }
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.currentTarget.blur();
                                }
                              }}
                              placeholder="0.00"
                              className="w-full pl-6 pr-2.5 py-1.5 text-xs font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                            />
                          </div>
                          <span className="block text-[10px] text-slate-400">
                            {calc.hasCost
                              ? isKa
                                ? 'შესყიდვის ფასი'
                                : 'Unit cost (USD)'
                              : isKa
                              ? 'შეიყვანეთ ფასი'
                              : 'Enter source cost'}
                          </span>
                        </div>
                      </td>

                      {/* 4. Store Selling Price */}
                      <td className="p-4 align-top">
                        <div className="font-black text-sm text-slate-900 dark:text-white">
                          ${calc.sellingPrice.toFixed(2)}
                        </div>
                        <span className="inline-flex items-center gap-1 text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold mt-0.5">
                          <CheckCircle2 className="w-2.5 h-2.5" />
                          <span>{isKa ? 'კატალოგიდან' : 'Catalog synced'}</span>
                        </span>
                      </td>

                      {/* 5. Tax & Fees Deduction (+ optional per-item override) */}
                      <td className="p-4 align-top">
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-amber-700 dark:text-amber-300">
                              -${calc.totalTaxAndFees.toFixed(2)}
                            </span>
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
                              {calc.effectiveTaxPct}%
                              {calc.extraShipping > 0 ? ` + $${calc.extraShipping.toFixed(2)}` : ''}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <div className="relative flex-1" title="Per-item Tax / Fee % override">
                              <input
                                type="number"
                                step="0.5"
                                min="0"
                                max="100"
                                value={currentTaxStr}
                                onChange={(e) =>
                                  setDraftField(product.id, entry, 'tax_fee_override_percent', e.target.value)
                                }
                                onBlur={() => {
                                  if (!draft) return;
                                  const nextVal = parseOptionalNumber(draft.tax_fee_override_percent, 100);
                                  if (nextVal !== (entry.tax_fee_override_percent ?? null)) {
                                    void commitField(product.id, entry, { tax_fee_override_percent: nextVal }, true, draft);
                                  }
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.currentTarget.blur();
                                  }
                                }}
                                placeholder={`${globalTaxFeePercent}%`}
                                className="w-full pl-2 pr-5 py-1 text-[11px] bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-hidden focus:ring-1 focus:ring-amber-500"
                              />
                              <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] text-slate-400 pointer-events-none">
                                %
                              </span>
                            </div>

                            <div className="relative flex-1" title="Optional per-item extra shipping/fee ($)">
                              <Truck className="w-2.5 h-2.5 text-slate-400 absolute left-1.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <input
                                type="number"
                                step="0.5"
                                min="0"
                                value={currentShipStr}
                                onChange={(e) =>
                                  setDraftField(product.id, entry, 'extra_shipping_cost', e.target.value)
                                }
                                onBlur={() => {
                                  if (!draft) return;
                                  const nextVal = parseOptionalNumber(draft.extra_shipping_cost);
                                  if (nextVal !== (entry.extra_shipping_cost ?? null)) {
                                    void commitField(product.id, entry, { extra_shipping_cost: nextVal }, true, draft);
                                  }
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.currentTarget.blur();
                                  }
                                }}
                                placeholder="+$ ship"
                                className="w-full pl-5 pr-1.5 py-1 text-[11px] bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-hidden focus:ring-1 focus:ring-amber-500"
                              />
                            </div>

                            {hasOverride && (
                              <button
                                type="button"
                                onClick={() => {
                                  clearDraft(product.id);
                                  void commitField(product.id, entry, {
                                    tax_fee_override_percent: null,
                                    extra_shipping_cost: null,
                                  });
                                }}
                                title="Reset per-item override to global %"
                                className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                              >
                                <RotateCcw className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* 6. Net Profit (სუფთა მოგება) + Save status/action */}
                      <td className="p-4 align-top text-right">
                        <div className="inline-flex flex-col items-end gap-1">
                          {!calc.hasCost || calc.netProfit === null ? (
                            <>
                              <span className="text-xs font-bold text-slate-400 dark:text-slate-500">
                                —
                              </span>
                              <span className="text-[10px] text-slate-400 dark:text-slate-500">
                                {isKa ? 'მიუთითეთ Cost' : 'Add cost to calc'}
                              </span>
                            </>
                          ) : (
                            <>
                              <span
                                className={`text-base font-black tracking-tight ${
                                  calc.netProfit > 0
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : calc.netProfit < 0
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : 'text-slate-700 dark:text-slate-300'
                                }`}
                              >
                                {formatSignedUsd(calc.netProfit)}
                              </span>
                              {calc.marginPercent !== null && (
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                                    calc.netProfit > 0
                                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                      : calc.netProfit < 0
                                      ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                                  }`}
                                >
                                  {calc.marginPercent > 0 ? `+${calc.marginPercent}%` : `${calc.marginPercent}%`}{' '}
                                  {isKa ? 'მარჟა' : 'margin'}
                                </span>
                              )}
                            </>
                          )}

                          <div className="flex items-center gap-1.5 mt-0.5">
                            {renderRowSaveIndicator(product.id, Boolean(draft))}
                            {draft && (
                              <button
                                type="button"
                                disabled={rowStatus === 'saving'}
                                onClick={() => void commitFullRowDraft(product.id, entry)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold cursor-pointer disabled:opacity-50"
                              >
                                <Save className="w-2.5 h-2.5" />
                                <span>{isKa ? 'შენახვა' : 'Save'}</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls */}
        {totalPages > 1 && (
          <div className="p-4 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between">
            <span className="text-xs text-slate-500 dark:text-slate-400 font-medium">
              {isKa
                ? `ნაჩვენებია ${(currentPage - 1) * pageSize + 1} - ${Math.min(currentPage * pageSize, filteredRows.length)} სულ ${filteredRows.length}-დან`
                : `Showing ${(currentPage - 1) * pageSize + 1} to ${Math.min(currentPage * pageSize, filteredRows.length)} of ${filteredRows.length} products`}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-xl text-xs font-bold border bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                {isKa ? 'წინა' : 'Previous'}
              </button>
              <span className="text-xs font-black px-3 py-1.5 text-slate-800 dark:text-white">
                {currentPage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1.5 rounded-xl text-xs font-bold border bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                {isKa ? 'შემდეგი' : 'Next'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Paste HTML / Verify Modal for Individual Item */}
      {pasteHtmlModalProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="absolute inset-0" onClick={() => setPasteHtmlModalProduct(null)} />
          <div className="relative w-full max-w-lg bg-white dark:bg-slate-900 rounded-3xl p-6 shadow-2xl border border-slate-200 dark:border-slate-800 z-10 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <h4 className="text-sm font-black text-slate-900 dark:text-white flex items-center gap-2">
                <UploadCloud className="w-4 h-4 text-emerald-600" />
                <span>{isKa ? 'Amazon HTML ან ბმულის ჩასმა' : 'Paste Amazon HTML / URL for Item'}</span>
              </h4>
              <button
                type="button"
                onClick={() => setPasteHtmlModalProduct(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isKa
                ? `პროდუქტი: "${pasteHtmlModalProduct.title}" — ჩასვით Amazon ბმული ან გვერდის HTML კოდი (Ctrl+U) შესყიდვის ფასისა და ლინკის ავტომატურად ამოსაცნობად.`
                : `Product: "${pasteHtmlModalProduct.title}" — Paste direct Amazon product URL or full page HTML (Ctrl+U) to auto-detect ASIN and link source.`}
            </p>
            <textarea
              value={htmlPasteInput}
              onChange={(e) => setHtmlPasteInput(e.target.value)}
              placeholder="https://www.amazon.com/dp/B0... or paste Ctrl+U HTML source"
              rows={6}
              className="w-full p-3 text-xs font-mono bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPasteHtmlModalProduct(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                {isKa ? 'გაუქმება' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={async () => {
                  const val = htmlPasteInput.trim();
                  if (!val) return;
                  const asin = extractAsinFromTextOrUrl(val) || normalizeAmazonUrlOrAsinInput(val);
                  const resolvedUrl = asin && !val.startsWith('http') ? `https://www.amazon.com/dp/${asin}` : val;
                  const finalUrl = normalizeExternalUrl(resolvedUrl) || resolvedUrl;

                  const existingCost = vault[pasteHtmlModalProduct.id]?.supplier_price;
                  const patch: Partial<SupplierVaultEntry> = {
                    source_url: finalUrl,
                    source_platform: 'Amazon',
                    ...(existingCost !== null && existingCost !== undefined
                      ? {}
                      : {}),
                  };

                  clearDraft(pasteHtmlModalProduct.id);
                  await onUpdateEntry(pasteHtmlModalProduct.id, patch);
                  setPasteHtmlModalProduct(null);
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-md cursor-pointer"
              >
                {isKa ? 'შენახვა & ბმულის მიბმა' : 'Save & Link Source'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
