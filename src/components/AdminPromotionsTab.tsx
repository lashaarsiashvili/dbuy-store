import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '../context/StoreContext';
import { CachedImage } from './CachedImage';
import { ADMIN_PRODUCT_CATEGORIES, normalizeProductCategory } from '../data/categoryNavigationData';
import {
  PROMOTION_CAMPAIGNS,
  EDIT_PRODUCT_BADGE_OPTIONS,
  PromotionCampaignId,
  PromotionCampaignPreset,
  getCampaignPreset,
  getProductDiscountPercent,
  resolveEffectiveProductBadge,
  isPromotionalSaleBadge,
} from '../utils/promotions';
import {
  Tag,
  Search,
  Check,
  X,
  RotateCcw,
  CheckSquare,
  Square,
  Power,
  Eye,
  EyeOff,
} from 'lucide-react';

interface AdminPromotionsTabProps {
  isKa: boolean;
}

export const PromoBadgePreview: React.FC<{
  preset: PromotionCampaignPreset;
  discountPercent?: number;
  compact?: boolean;
}> = ({ preset, discountPercent = 45, compact = false }) => {
  return (
    <div
      className={compact ? 'scale-90 origin-left' : ''}
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: '74px',
        borderRadius: '10px',
        overflow: 'hidden',
        border: `1.5px solid ${preset.borderColor}`,
        boxShadow: `0 6px 14px rgba(0, 0, 0, 0.28), 0 0 8px ${preset.glowColor}`,
        userSelect: 'none',
      }}
    >
      <div
        style={{
          background: preset.headerBg,
          color: preset.badgeTextColor,
          fontSize: '7.5px',
          fontWeight: 800,
          lineHeight: 1.15,
          letterSpacing: '0.03em',
          textTransform: 'uppercase',
          textAlign: 'center',
          whiteSpace: 'nowrap',
          padding: '3.5px 4px 3px',
          borderBottom: '1px solid rgba(0, 0, 0, 0.3)',
        }}
      >
        {preset.headerText}
      </div>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: preset.bodyBg,
          padding: '4px 4px 4.5px',
          boxShadow: `inset 0 0 10px ${preset.innerGlowColor}`,
        }}
      >
        {discountPercent > 0 ? (
          <>
            <span
              style={{
                color: '#ffffff',
                fontSize: '18px',
                fontWeight: 900,
                lineHeight: 0.96,
                letterSpacing: '-0.03em',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              -{discountPercent}%
            </span>
            <span
              style={{
                color: '#ffffff',
                fontSize: '15px',
                fontWeight: 900,
                lineHeight: 0.95,
                textTransform: 'uppercase',
                marginTop: '1px',
              }}
            >
              OFF
            </span>
          </>
        ) : (
          <>
            <span
              style={{
                color: '#ffffff',
                fontSize: '13px',
                fontWeight: 900,
                lineHeight: 1.05,
                textTransform: 'uppercase',
              }}
            >
              {preset.fallbackMainText}
            </span>
            <span
              style={{
                color: '#ffffff',
                fontSize: '13px',
                fontWeight: 900,
                lineHeight: 1.0,
                textTransform: 'uppercase',
              }}
            >
              {preset.fallbackOffText}
            </span>
          </>
        )}
        <span
          style={{
            color: 'rgba(255, 255, 255, 0.92)',
            fontSize: '7px',
            fontWeight: 700,
            lineHeight: 1.15,
            letterSpacing: '0.05em',
            textTransform: 'uppercase',
            whiteSpace: 'nowrap',
            marginTop: '3px',
          }}
        >
          {preset.subText}
        </span>
      </div>
    </div>
  );
};

export const AdminPromotionsTab: React.FC<AdminPromotionsTabProps> = ({ isKa }) => {
  const {
    products,
    formatPrice,
    promotionConfig,
    promotionHydrated,
    promotionSaving,
    promotionError,
    refreshPromotionConfig,
    toggleGlobalPromotion,
    applyPromotionToProducts,
    setSingleProductBadge,
    clearAllPromotionOverrides,
  } = useStore();

  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'hidden'>('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  // Local UI-only preset picker — NEVER auto-enables or applies globally on mount/hydration.
  const [selectedPresetId, setSelectedPresetId] = useState<PromotionCampaignId>(
    promotionConfig.active_preset_id || PROMOTION_CAMPAIGNS[0].id
  );
  const [bulkCampaignTarget, setBulkCampaignTarget] = useState<string>(
    promotionConfig.active_preset_id || PROMOTION_CAMPAIGNS[0].id
  );

  // Sync latest persisted server state when opening this tab (read-only GET with cache: 'no-store')
  useEffect(() => {
    refreshPromotionConfig();
  }, [refreshPromotionConfig]);

  // Keep picker aligned when server returns a live preset, without writing back to the server
  useEffect(() => {
    if (promotionConfig.global_promo_enabled && promotionConfig.active_preset_id) {
      setSelectedPresetId(promotionConfig.active_preset_id);
      setBulkCampaignTarget(promotionConfig.active_preset_id);
    }
  }, [promotionConfig.global_promo_enabled, promotionConfig.active_preset_id]);

  const isGlobalEnabled = Boolean(
    promotionConfig.global_promo_enabled && promotionConfig.active_preset_id
  );
  const livePreset = promotionConfig.active_preset_id
    ? PROMOTION_CAMPAIGNS.find((c) => c.id === promotionConfig.active_preset_id) || null
    : null;
  const previewPreset =
    PROMOTION_CAMPAIGNS.find((c) => c.id === selectedPresetId) || PROMOTION_CAMPAIGNS[0];

  const overrideCount = Object.keys(promotionConfig.productOverrides || {}).length;

  const productStats = useMemo(() => {
    let activeCount = 0;
    let promoSaleCount = 0;
    let hiddenCount = 0;

    products.forEach((p) => {
      const effective = resolveEffectiveProductBadge(p, promotionConfig);
      if (effective) {
        activeCount += 1;
        if (isPromotionalSaleBadge(effective)) {
          promoSaleCount += 1;
        }
      } else {
        hiddenCount += 1;
      }
    });

    return {
      total: products.length,
      activeCount,
      promoSaleCount,
      hiddenCount,
    };
  }, [products, promotionConfig]);

  const filteredProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return products.filter((prod) => {
      const effectiveBadge = resolveEffectiveProductBadge(prod, promotionConfig);

      if (statusFilter === 'active' && !effectiveBadge) return false;
      if (statusFilter === 'hidden' && effectiveBadge) return false;

      if (categoryFilter !== 'all') {
        const normalized = normalizeProductCategory(prod.category, prod.title);
        if (normalized !== categoryFilter) return false;
      }

      if (q) {
        const matchTitle = (prod.title || '').toLowerCase().includes(q);
        const matchTitleKa = (prod.titleKa || '').toLowerCase().includes(q);
        const matchId = (prod.id || '').toLowerCase().includes(q);
        const matchBadge = effectiveBadge.toLowerCase().includes(q);
        if (!matchTitle && !matchTitleKa && !matchId && !matchBadge) return false;
      }

      return true;
    });
  }, [products, promotionConfig, searchTerm, categoryFilter, statusFilter]);

  const allFilteredSelected =
    filteredProducts.length > 0 && filteredProducts.every((p) => selectedIds.has(p.id));

  const handleToggleSelectAll = () => {
    if (allFilteredSelected) {
      const next = new Set(selectedIds);
      filteredProducts.forEach((p) => next.delete(p.id));
      setSelectedIds(next);
    } else {
      const next = new Set(selectedIds);
      filteredProducts.forEach((p) => next.add(p.id));
      setSelectedIds(next);
    }
  };

  const handleToggleSelectRow = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setSelectedIds(next);
  };

  const handleSelectCampaignPreset = (campaignId: PromotionCampaignId) => {
    // Only selects the preset for preview & bulk/global buttons; never auto-applies or turns global promo ON.
    setSelectedPresetId(campaignId);
    setBulkCampaignTarget(campaignId);
  };

  const handleApplyToSelected = (badgeLabel: string) => {
    if (selectedIds.size === 0 || promotionSaving) return;
    void applyPromotionToProducts(Array.from(selectedIds), badgeLabel);
  };

  return (
    <div className="space-y-6">
      {/* 1. MASTER GLOBAL SWITCH & CAMPAIGN STATUS BAR */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-start gap-4">
            <div className="shrink-0 hidden sm:block">
              <PromoBadgePreview preset={livePreset || previewPreset} discountPercent={45} />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white tracking-tight">
                  {isKa ? 'აქციების და სეილ ბეიჯების მართვა' : 'Sales & Promotions Manager'}
                </h2>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                    isGlobalEnabled
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {!promotionHydrated
                    ? isKa
                      ? 'სერვერთან სინქრონიზაცია...'
                      : 'Syncing with server...'
                    : isGlobalEnabled && livePreset
                    ? isKa
                      ? `გლობალური ჩართვა: ON (${livePreset.name})`
                      : `Global Switch: ON (${livePreset.name})`
                    : isKa
                    ? 'გლობალური ჩართვა: OFF'
                    : 'Global Switch: OFF'}
                </span>
                {promotionSaving && (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
                    {isKa ? 'ინახება...' : 'Saving...'}
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-2xl leading-relaxed">
                {isKa
                  ? 'აირჩიეთ სეილ კამპანიის დიზაინი და ჩართეთ ან გამორთეთ ყველა პროდუქტზე ერთი დაწკაპუნებით, ან მონიშნეთ კონკრეტული პროდუქტები ქვემოთ.'
                  : 'Choose a campaign preset below and explicitly click Apply to All or Turn All Off. State is persisted on the server so normal and incognito tabs always match.'}
              </p>
              {promotionError && (
                <p className="text-xs font-semibold text-red-600 dark:text-red-400">
                  {promotionError}
                </p>
              )}
              <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400 pt-1 tabular-nums flex-wrap">
                <span>
                  <strong className="text-slate-900 dark:text-white">{productStats.activeCount}</strong> /{' '}
                  {productStats.total} {isKa ? 'აქტიური ბეიჯი' : 'products with active badge'}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong className="text-slate-900 dark:text-white">{productStats.hiddenCount}</strong>{' '}
                  {isKa ? 'გამორთული' : 'hidden'}
                </span>
                {overrideCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      disabled={promotionSaving}
                      onClick={() => void clearAllPromotionOverrides()}
                      className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 font-semibold hover:underline cursor-pointer disabled:opacity-50"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>
                        {isKa
                          ? `ინდივიდუალური გამონაკლისების გასუფთავება (${overrideCount})`
                          : `Reset ${overrideCount} individual override${overrideCount === 1 ? '' : 's'}`}
                      </span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Master Toggle / Global Switch */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0 bg-slate-50 dark:bg-slate-800/70 p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700/80">
            <div className="flex items-center justify-between sm:justify-start gap-3">
              <div>
                <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Power
                    className={`w-3.5 h-3.5 ${
                      isGlobalEnabled ? 'text-emerald-600' : 'text-slate-400'
                    }`}
                  />
                  <span>{isKa ? 'ყველა პროდუქტზე ჩართვა' : 'Master Global Switch'}</span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isGlobalEnabled && livePreset
                    ? isKa
                      ? `აქტიურია: ${livePreset.name}`
                      : `Live: "${livePreset.name}" on all items`
                    : isKa
                    ? 'ბეიჯები დამალულია'
                    : 'All global badges hidden'}
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={isGlobalEnabled}
                aria-label="Master Global Promotional Switch"
                disabled={promotionSaving || !promotionHydrated}
                onClick={() =>
                  void toggleGlobalPromotion(!isGlobalEnabled, isGlobalEnabled ? null : selectedPresetId)
                }
                className={`relative inline-flex h-8 w-14 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed ${
                  isGlobalEnabled
                    ? 'bg-emerald-600'
                    : 'bg-slate-300 dark:bg-slate-600'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-7 w-7 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ${
                    isGlobalEnabled ? 'translate-x-6' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={promotionSaving || !promotionHydrated}
                onClick={() => void toggleGlobalPromotion(true, selectedPresetId)}
                className="flex-1 sm:flex-none px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                {isKa ? 'ყველაზე ჩართვა' : `Apply "${previewPreset.name}" to All`}
              </button>
              <button
                type="button"
                disabled={promotionSaving || !promotionHydrated}
                onClick={() => void toggleGlobalPromotion(false, null)}
                className="flex-1 sm:flex-none px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap"
              >
                {isKa ? 'ყველაზე გამორთვა' : 'Turn All Off'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 2. CAMPAIGN PRESETS SELECTOR */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-black text-slate-900 dark:text-white">
              {isKa ? 'კამპანიის შაბლონები (Campaign Presets)' : 'Campaign Presets'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isKa
                ? 'აირჩიეთ ბეიჯის სტილი გლობალური კამპანიისთვის ან მონიშნული პროდუქტებისთვის'
                : 'Select a promotional badge preset to preview and deploy across your catalog'}
            </p>
          </div>
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {isKa ? 'არჩეული:' : 'Selected for apply:'}{' '}
            <strong className="text-slate-900 dark:text-white">{previewPreset.name}</strong>
            {isGlobalEnabled && livePreset && (
              <>
                {' · '}
                {isKa ? 'ლაივში:' : 'Live:'}{' '}
                <strong className="text-emerald-600 dark:text-emerald-400">{livePreset.name}</strong>
              </>
            )}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {PROMOTION_CAMPAIGNS.map((preset) => {
            const isSelected = selectedPresetId === preset.id;
            const isLive = isGlobalEnabled && promotionConfig.active_preset_id === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleSelectCampaignPreset(preset.id)}
                className={`group text-left p-4 rounded-2xl border transition-all cursor-pointer flex items-center gap-4 ${
                  isSelected
                    ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30 ring-2 ring-blue-500/20'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-white dark:hover:bg-slate-800'
                }`}
              >
                <div className="shrink-0">
                  <PromoBadgePreview preset={preset} discountPercent={45} />
                </div>
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                      {preset.name}
                    </span>
                    {isLive ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-600 text-white shrink-0">
                        <Check className="w-3 h-3" />
                        <span>{isKa ? 'აქტიური' : 'Live'}</span>
                      </span>
                    ) : isSelected ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-600 text-white shrink-0">
                        <Check className="w-3 h-3" />
                        <span>{isKa ? 'არჩეული' : 'Selected'}</span>
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-snug line-clamp-2">
                    {isKa ? preset.descriptionKa : preset.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. SEARCHABLE / SELECTABLE PRODUCT LIST (INDIVIDUAL & BULK CONTROL) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs overflow-hidden">
        {/* Toolbar */}
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 space-y-3.5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                {isKa ? 'პროდუქტების ინდივიდუალური მართვა' : 'Per-Product Promotion Control'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isKa
                  ? 'მონიშნეთ პროდუქტები ჩეკბოქსებით ან მართეთ თითოეული პროდუქტის ბეიჯი ცალ-ცალკე'
                  : 'Select products with checkboxes to apply or remove a campaign label, or toggle individual rows'}
              </p>
            </div>

            {/* Search & Filters */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px] sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={isKa ? 'ძებნა სახელით, ID-ით...' : 'Search product title, ID, badge...'}
                  className="w-full pl-8 pr-7 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                {searchTerm && (
                  <button
                    type="button"
                    onClick={() => setSearchTerm('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    aria-label="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100 font-semibold cursor-pointer focus:outline-none"
              >
                <option value="all">{isKa ? 'ყველა კატეგორია' : 'All Categories'}</option>
                {ADMIN_PRODUCT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'hidden')}
                className="px-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100 font-semibold cursor-pointer focus:outline-none"
              >
                <option value="all">{isKa ? 'ყველა სტატუსი' : 'All Statuses'}</option>
                <option value="active">{isKa ? 'ბეიჯი ჩართულია' : 'Badge Active'}</option>
                <option value="hidden">{isKa ? 'ბეიჯი გამორთულია' : 'Badge Hidden'}</option>
              </select>
            </div>
          </div>

          {/* Bulk Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/70">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleToggleSelectAll}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                {allFilteredSelected ? (
                  <CheckSquare className="w-3.5 h-3.5 text-blue-600" />
                ) : (
                  <Square className="w-3.5 h-3.5 text-slate-400" />
                )}
                <span>
                  {allFilteredSelected
                    ? isKa
                      ? 'მონიშვნის მოხსნა'
                      : 'Deselect Visible'
                    : isKa
                    ? `ყველას მონიშვნა (${filteredProducts.length})`
                    : `Select All (${filteredProducts.length})`}
                </span>
              </button>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 tabular-nums">
                {selectedIds.size} {isKa ? 'არჩეული' : 'selected'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={bulkCampaignTarget}
                onChange={(e) => setBulkCampaignTarget(e.target.value)}
                className="px-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 font-semibold cursor-pointer focus:outline-none"
                aria-label="Campaign label to apply to selected products"
              >
                {EDIT_PRODUCT_BADGE_OPTIONS.filter((opt) => opt.value !== '').map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {isKa ? opt.labelKa : opt.labelEn}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={selectedIds.size === 0 || promotionSaving}
                onClick={() => handleApplyToSelected(bulkCampaignTarget)}
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 text-white text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
              >
                {isKa
                  ? `მონიშნულებზე დადება (${selectedIds.size})`
                  : `Apply to Selected (${selectedIds.size})`}
              </button>

              <button
                type="button"
                disabled={selectedIds.size === 0 || promotionSaving}
                onClick={() => handleApplyToSelected('')}
                className="px-3.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 hover:border-red-200 disabled:opacity-40 text-slate-700 dark:text-slate-200 text-xs font-bold transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
              >
                {isKa
                  ? `მონიშნულებიდან მოხსნა (${selectedIds.size})`
                  : `Remove Label (${selectedIds.size})`}
              </button>
            </div>
          </div>
        </div>

        {/* Product Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/90 text-slate-500 dark:text-slate-300 font-semibold border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="p-3.5 w-10">
                  <input
                    type="checkbox"
                    checked={allFilteredSelected}
                    onChange={handleToggleSelectAll}
                    aria-label="Select all visible products"
                    className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                  />
                </th>
                <th className="p-3.5">{isKa ? 'პროდუქტი' : 'Product'}</th>
                <th className="p-3.5">{isKa ? 'კატეგორია' : 'Category'}</th>
                <th className="p-3.5 text-right">{isKa ? 'ფასი & ფასდაკლება' : 'Price & Discount'}</th>
                <th className="p-3.5">{isKa ? 'აქტიური ბეიჯი' : 'Live Card Badge'}</th>
                <th className="p-3.5">{isKa ? 'იარლიყის შეცვლა' : 'Assign Label'}</th>
                <th className="p-3.5 text-right">{isKa ? 'ჩართვა/გამორთვა' : 'Visibility'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-10 text-center text-slate-400">
                    <Tag className="w-7 h-7 mx-auto mb-2 opacity-40" />
                    <p className="font-semibold text-slate-600 dark:text-slate-300">
                      {isKa ? 'პროდუქტები ვერ მოიძებნა' : 'No matching products found'}
                    </p>
                  </td>
                </tr>
              ) : (
                filteredProducts.map((prod) => {
                  const isChecked = selectedIds.has(prod.id);
                  const effectiveBadge = resolveEffectiveProductBadge(prod, promotionConfig);
                  const discountPercent = getProductDiscountPercent(prod);
                  const campaignPreset = getCampaignPreset(effectiveBadge);
                  const isVisible = Boolean(effectiveBadge);

                  return (
                    <tr
                      key={prod.id}
                      className={`transition-colors ${
                        isChecked
                          ? 'bg-blue-50/40 dark:bg-blue-950/20'
                          : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <td className="p-3.5">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleToggleSelectRow(prod.id)}
                          aria-label={`Select ${prod.title}`}
                          className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                        />
                      </td>

                      <td className="p-3.5">
                        <div className="flex items-center gap-3 min-w-[200px] max-w-xs">
                          <div className="w-11 h-11 rounded-xl overflow-hidden bg-white border border-slate-200 dark:border-slate-700 shrink-0">
                            <CachedImage
                              src={prod.image}
                              alt={prod.title}
                              className="w-full h-full object-contain p-0.5"
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 dark:text-white truncate">
                              {prod.title}
                            </p>
                            <p className="text-[10px] font-mono text-slate-400 truncate">
                              {prod.id}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="p-3.5 whitespace-nowrap">
                        <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                          {normalizeProductCategory(prod.category, prod.title)}
                        </span>
                      </td>

                      <td className="p-3.5 text-right whitespace-nowrap tabular-nums">
                        <div className="font-extrabold text-slate-900 dark:text-white">
                          {formatPrice(prod.price)}
                        </div>
                        {discountPercent > 0 ? (
                          <div className="text-[11px] font-bold text-red-600 dark:text-red-400">
                            -{discountPercent}% OFF
                          </div>
                        ) : (
                          <div className="text-[10px] text-slate-400">
                            {isKa ? 'ფასდაკლების გარეშე' : 'No price cut'}
                          </div>
                        )}
                      </td>

                      <td className="p-3.5">
                        {campaignPreset ? (
                          <PromoBadgePreview
                            preset={campaignPreset}
                            discountPercent={discountPercent}
                            compact
                          />
                        ) : effectiveBadge ? (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-900 dark:bg-slate-700 text-white">
                            {effectiveBadge}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-400 dark:text-slate-500">
                            {isKa ? 'დამალულია' : 'Off / Hidden'}
                          </span>
                        )}
                      </td>

                      <td className="p-3.5">
                        <select
                          value={effectiveBadge}
                          disabled={promotionSaving}
                          onChange={(e) => void setSingleProductBadge(prod.id, e.target.value)}
                          className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 font-semibold cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed"
                          aria-label={`Badge label for ${prod.title}`}
                        >
                          {EDIT_PRODUCT_BADGE_OPTIONS.map((opt) => (
                            <option key={opt.value || 'none'} value={opt.value}>
                              {isKa ? opt.labelKa : opt.labelEn}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="p-3.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          disabled={promotionSaving}
                          onClick={() =>
                            void setSingleProductBadge(
                              prod.id,
                              isVisible ? '' : (promotionConfig.active_preset_id || selectedPresetId)
                            )
                          }
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                            isVisible
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
                          }`}
                        >
                          {isVisible ? (
                            <>
                              <Eye className="w-3.5 h-3.5" />
                              <span>{isKa ? 'ჩართულია' : 'On'}</span>
                            </>
                          ) : (
                            <>
                              <EyeOff className="w-3.5 h-3.5" />
                              <span>{isKa ? 'გამორთულია' : 'Off'}</span>
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
