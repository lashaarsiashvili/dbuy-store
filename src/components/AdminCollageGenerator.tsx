import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  AlertCircle,
  Check,
  Crown,
  Eye,
  Layout,
  Loader2,
  Monitor,
  Save,
  Search,
  Smartphone,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { Product } from '../types';
import {
  COMPOSITION_STYLES,
  CollageCardLayout,
  CollageLayoutStyle,
  HomepageCollage,
  computeBundlePricing,
  getProductPricing,
  getProductTitle,
  getRealProductImage,
  getStyleLabel,
  normalizeCollageStyle,
  safeFetchJson,
} from '../utils/collageTypes';
import { CollageCompositionCanvas } from './CollageCompositionCanvas';

const MAX_SELECTED_PRODUCTS = 6;
const MIN_SELECTED_PRODUCTS = 2;

export const AdminCollageGenerator: React.FC = () => {
  const { products, addToast, adminSecretSlug, user } = useStore();

  const [layoutStyle, setLayoutStyle] = useState<CollageLayoutStyle>('hero-pedestal');
  const [campaignGoal, setCampaignGoal] = useState(
    'Best-value everyday tech lineup engineered for speed and reliability'
  );
  const [promoCode, setPromoCode] = useState('DBUY10');
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const [previewMode, setPreviewMode] = useState<'desktop' | 'mobile'>('desktop');

  const [isLoadingSaved, setIsLoadingSaved] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [collages, setCollages] = useState<HomepageCollage[]>([]);
  const [activeCollageId, setActiveCollageId] = useState<string | null>(null);
  const [editingCollageId, setEditingCollageId] = useState<string | null>(null);

  // Editable composition copy & AI layout cards
  const [heroTitle, setHeroTitle] = useState('');
  const [heroSubtitle, setHeroSubtitle] = useState('');
  const [promoBadge, setPromoBadge] = useState('');
  const [promoTitle, setPromoTitle] = useState('');
  const [spotlightTitle, setSpotlightTitle] = useState('');
  const [ctaText, setCtaText] = useState('Shop All Deals');
  const [cards, setCards] = useState<CollageCardLayout[]>([]);
  const [hasAiDraft, setHasAiDraft] = useState(false);

  const buildAuthHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    };
    const storedSlug =
      typeof localStorage !== 'undefined'
        ? localStorage.getItem('dbuy_admin_secret_slug') || ''
        : '';
    const slug = (adminSecretSlug || storedSlug).trim();
    if (slug) {
      headers['X-Admin-Slug'] = slug;
    }
    const token =
      user?.sessionToken ||
      (typeof localStorage !== 'undefined'
        ? localStorage.getItem('dbuy_session_token') || ''
        : '');
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
  }, [adminSecretSlug, user?.sessionToken]);

  const loadSavedCollages = useCallback(async () => {
    setIsLoadingSaved(true);
    const result = await safeFetchJson<{
      success: boolean;
      collages?: HomepageCollage[];
      error?: string;
    }>('/api/collages', {
      method: 'GET',
      credentials: 'include',
      headers: buildAuthHeaders(),
    });

    if (!result.ok) {
      setErrorBanner(result.error || 'Could not load saved collages.');
      setIsLoadingSaved(false);
      return;
    }

    const list = Array.isArray(result.data?.collages) ? result.data!.collages : [];
    setCollages(list);
    const active = list.find((c) => c.isActive || c.is_active);
    setActiveCollageId(active ? active.id : null);
    setIsLoadingSaved(false);
  }, [buildAuthHeaders]);

  useEffect(() => {
    loadSavedCollages();
  }, [loadSavedCollages]);

  // Seed default selection once from the first 4 real catalog items if empty
  useEffect(() => {
    if (selectedProductIds.length === 0 && products.length >= 2) {
      const defaults = products
        .filter((p) => p && p.id && getRealProductImage(p))
        .slice(0, 4)
        .map((p) => String(p.id));
      if (defaults.length >= 2) {
        setSelectedProductIds(defaults);
      }
    }
  }, [products, selectedProductIds.length]);

  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) {
      if (p?.id) map.set(String(p.id), p);
    }
    return map;
  }, [products]);

  const selectedProducts = useMemo(
    () =>
      selectedProductIds
        .map((id) => productMap.get(id))
        .filter((p): p is Product => Boolean(p)),
    [selectedProductIds, productMap]
  );

  const filteredCatalog = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (!p?.id) return false;
      if (!q) return true;
      const title = getProductTitle(p).toLowerCase();
      const cat = String(p.category || '').toLowerCase();
      return title.includes(q) || cat.includes(q);
    });
  }, [products, productSearch]);

  const bundleStats = useMemo(
    () => computeBundlePricing(selectedProducts),
    [selectedProducts]
  );

  const handleToggleProduct = (id: string) => {
    setErrorBanner(null);
    setSelectedProductIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((item) => item !== id);
      }
      if (prev.length >= MAX_SELECTED_PRODUCTS) {
        addToast(`You can include up to ${MAX_SELECTED_PRODUCTS} products in one composition.`, 'info');
        return prev;
      }
      return [...prev, id];
    });
  };

  const handlePromoteHero = (id: string) => {
    setSelectedProductIds((prev) => {
      if (!prev.includes(id)) return prev;
      return [id, ...prev.filter((item) => item !== id)];
    });
    setCards((prev) => {
      if (!prev.length) return prev;
      const target = prev.find((c) => c.productId === id);
      if (!target) return prev;
      const rest = prev.filter((c) => c.productId !== id).map((c) => ({ ...c, role: 'companion' as const }));
      return [{ ...target, role: 'hero' as const }, ...rest];
    });
  };

  const handleGenerateAi = async () => {
    setErrorBanner(null);
    if (selectedProducts.length < MIN_SELECTED_PRODUCTS) {
      const msg = `Select at least ${MIN_SELECTED_PRODUCTS} real catalog products before generating.`;
      setErrorBanner(msg);
      addToast(msg, 'error');
      return;
    }

    setIsGenerating(true);
    const result = await safeFetchJson<{
      success: boolean;
      generated?: {
        heroTitle?: string;
        heroSubtitle?: string;
        promoBadge?: string;
        promoTitle?: string;
        spotlightTitle?: string;
        ctaText?: string;
        promoCode?: string;
        layoutStyle?: CollageLayoutStyle;
        cards?: CollageCardLayout[];
      };
      error?: string;
    }>('/api/ai/generate-collage', {
      method: 'POST',
      credentials: 'include',
      headers: buildAuthHeaders(),
      body: JSON.stringify({
        layoutStyle,
        campaignGoal: campaignGoal.trim(),
        promoCode: promoCode.trim().toUpperCase() || 'DBUY10',
        selectedProducts: selectedProducts.map((p) => {
          const pricing = getProductPricing(p);
          return {
            id: String(p.id),
            title: getProductTitle(p),
            category: p.category || '',
            price: pricing.price,
            originalPrice: pricing.originalPrice,
          };
        }),
      }),
    });

    setIsGenerating(false);

    if (!result.ok || !result.data?.success || !result.data.generated) {
      const msg =
        result.error ||
        result.data?.error ||
        `HTTP ${result.status || 0}: AI generation failed.`;
      setErrorBanner(msg);
      addToast(msg, 'error');
      return;
    }

    const gen = result.data.generated;
    setHeroTitle(gen.heroTitle || '');
    setHeroSubtitle(gen.heroSubtitle || '');
    setPromoBadge(gen.promoBadge || 'Featured Selection');
    setPromoTitle(gen.promoTitle || '');
    setSpotlightTitle(gen.spotlightTitle || 'Featured Lineup');
    setCtaText(gen.ctaText || 'Shop All Deals');
    setCards(Array.isArray(gen.cards) ? gen.cards : []);
    if (gen.layoutStyle) setLayoutStyle(normalizeCollageStyle(gen.layoutStyle));
    setHasAiDraft(true);
    addToast('Multi-product banner copy and layout generated.', 'success');
  };

  const handleSaveAndPublish = async () => {
    setErrorBanner(null);
    if (selectedProducts.length < MIN_SELECTED_PRODUCTS) {
      const msg = `Select at least ${MIN_SELECTED_PRODUCTS} real catalog products before saving.`;
      setErrorBanner(msg);
      addToast(msg, 'error');
      return;
    }

    const resolvedHeroTitle =
      heroTitle.trim() ||
      (selectedProducts.length > 0
        ? `Featured ${selectedProducts.length}-Piece Tech Lineup`
        : 'Featured Selection');
    const resolvedHeroSubtitle =
      heroSubtitle.trim() ||
      'Curated directly from our catalog with tracked global shipping.';

    const payload: HomepageCollage = {
      id: editingCollageId || `collage_${Date.now()}`,
      title: campaignGoal.trim() || resolvedHeroTitle,
      heroTitle: resolvedHeroTitle,
      heroSubtitle: resolvedHeroSubtitle,
      promoBadge: promoBadge.trim() || 'Featured Selection',
      promoTitle:
        promoTitle.trim() ||
        `Apply ${(promoCode || 'DBUY10').toUpperCase()} at checkout for instant savings`,
      promoCode: (promoCode || 'DBUY10').trim().toUpperCase(),
      ctaText: ctaText.trim() || 'Shop All Deals',
      spotlightTitle: spotlightTitle.trim() || 'Curated Highlights',
      layoutStyle,
      cards:
        cards.length > 0
          ? cards.filter((c) => selectedProductIds.includes(c.productId))
          : selectedProducts.map((p, idx) => {
              const pricing = getProductPricing(p);
              return {
                productId: String(p.id),
                role: idx === 0 ? 'hero' : layoutStyle === 'spotlight-grid' ? 'tile' : 'companion',
                cardTitle: getProductTitle(p).slice(0, 60),
                cardSubtitle: String(p.category || ''),
                badgeText: pricing.discountPercent > 0 ? `-${pricing.discountPercent}%` : '',
                ctaText: 'View Deal',
                x: idx === 0 ? 50 : Math.min(84, 18 + idx * 16),
                y: idx === 0 ? 52 : 44,
                scale: idx === 0 ? 1.08 : 0.86,
                rotation: 0,
                zIndex: idx === 0 ? 6 : 3,
              };
            }),
      selectedProductIds,
      themeAccent: 'crimson',
      isActive: true,
    };

    setIsSaving(true);
    const result = await safeFetchJson<{
      success: boolean;
      collages?: HomepageCollage[];
      error?: string;
    }>('/api/collages', {
      method: 'POST',
      credentials: 'include',
      headers: buildAuthHeaders(),
      body: JSON.stringify(payload),
    });
    setIsSaving(false);

    if (!result.ok || !result.data?.success) {
      const msg = result.error || result.data?.error || 'Failed to save collage.';
      setErrorBanner(msg);
      addToast(msg, 'error');
      return;
    }

    const updated = Array.isArray(result.data.collages) ? result.data.collages : [];
    setCollages(updated);
    setActiveCollageId(payload.id);
    setEditingCollageId(payload.id);
    addToast('Banner collage saved and published live.', 'success');
  };

  const handleActivateCollage = async (id: string) => {
    setErrorBanner(null);
    const result = await safeFetchJson<{
      success: boolean;
      collages?: HomepageCollage[];
      error?: string;
    }>('/api/collages/activate', {
      method: 'POST',
      credentials: 'include',
      headers: buildAuthHeaders(),
      body: JSON.stringify({ id }),
    });

    if (!result.ok || !result.data?.success) {
      const msg = result.error || result.data?.error || 'Failed to activate collage.';
      setErrorBanner(msg);
      addToast(msg, 'error');
      return;
    }

    setCollages(Array.isArray(result.data.collages) ? result.data.collages : []);
    setActiveCollageId(id);
    addToast('Active homepage banner updated.', 'success');
  };

  const handleLoadIntoEditor = (collage: HomepageCollage) => {
    setEditingCollageId(collage.id);
    setLayoutStyle(normalizeCollageStyle(collage.layoutStyle));
    setCampaignGoal(collage.title || '');
    setHeroTitle(collage.heroTitle || '');
    setHeroSubtitle(collage.heroSubtitle || '');
    setPromoBadge(collage.promoBadge || '');
    setPromoTitle(collage.promoTitle || '');
    setPromoCode(collage.promoCode || 'DBUY10');
    setSpotlightTitle(collage.spotlightTitle || '');
    setCtaText(collage.ctaText || 'Shop All Deals');
    setCards(Array.isArray(collage.cards) ? collage.cards : []);
    if (Array.isArray(collage.selectedProductIds) && collage.selectedProductIds.length > 0) {
      setSelectedProductIds(collage.selectedProductIds.filter((id) => productMap.has(id)));
    }
    setHasAiDraft(true);
    setErrorBanner(null);
    addToast('Loaded saved banner into the editor.', 'info');
  };

  const handleDeleteCollage = async (id: string) => {
    setErrorBanner(null);
    const result = await safeFetchJson<{
      success: boolean;
      collages?: HomepageCollage[];
      error?: string;
    }>('/api/collages/delete', {
      method: 'POST',
      credentials: 'include',
      headers: buildAuthHeaders(),
      body: JSON.stringify({ id }),
    });

    if (!result.ok || !result.data?.success) {
      const msg = result.error || result.data?.error || 'Failed to delete collage.';
      setErrorBanner(msg);
      addToast(msg, 'error');
      return;
    }

    const updated = Array.isArray(result.data.collages) ? result.data.collages : [];
    setCollages(updated);
    if (activeCollageId === id) setActiveCollageId(null);
    if (editingCollageId === id) setEditingCollageId(null);
    addToast('Saved collage removed.', 'info');
  };

  const effectiveHeroTitle =
    heroTitle.trim() ||
    (selectedProducts.length > 0
      ? `Featured ${selectedProducts.length}-Item Setup`
      : 'Curated Product Showcase');
  const effectiveHeroSubtitle =
    heroSubtitle.trim() ||
    'Selected directly from our catalog with tracked global shipping.';

  return (
    <div className="space-y-6">
      {/* Studio Header */}
      <div className="bg-[#0e131f] border border-slate-800 p-6 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              Banner & Collage Generator
            </h2>
            <span className="text-xs text-slate-400">
              Multi-product compositions · Read-only catalog
            </span>
          </div>
          <p className="text-sm text-slate-400">
            Select 2–6 real products, choose a composition style, generate copy, and publish to the homepage.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setEditingCollageId(null);
              setHeroTitle('');
              setHeroSubtitle('');
              setPromoBadge('');
              setPromoTitle('');
              setSpotlightTitle('');
              setCtaText('Shop All Deals');
              setCards([]);
              setHasAiDraft(false);
              setErrorBanner(null);
            }}
            className="px-4 py-2.5 rounded-xl border border-slate-700 text-xs font-semibold text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            New Draft
          </button>
          <button
            type="button"
            onClick={handleSaveAndPublish}
            disabled={isSaving || selectedProducts.length < MIN_SELECTED_PRODUCTS}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#C81E2B] hover:bg-[#A21226] disabled:opacity-50 text-white rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap"
          >
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>Save & Publish Live</span>
          </button>
        </div>
      </div>

      {/* Explicit Error Surface (displays exact HTTP status and message) */}
      {errorBanner && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-red-500/40 bg-red-950/50 px-4 py-3 text-sm text-red-200"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span className="break-words">{errorBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            aria-label="Dismiss error"
            className="text-red-300 hover:text-white shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Two-Column Studio */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Controls */}
        <div className="xl:col-span-5 space-y-6">
          <div className="bg-[#0e131f] border border-slate-800 p-5 sm:p-6 rounded-2xl space-y-5">
            <div className="flex items-center gap-2">
              <Layout className="w-4 h-4 text-cyan-400" />
              <h3 className="text-base font-bold text-white">01. Composition Style</h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {COMPOSITION_STYLES.map((option) => {
                const isActive = layoutStyle === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setLayoutStyle(option.id)}
                    className={`rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                      isActive
                        ? 'border-cyan-400 bg-cyan-500/10 text-white'
                        : 'border-slate-700/80 bg-[#131926] text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">{option.label}</span>
                      {isActive && <Check className="w-3.5 h-3.5 text-cyan-400 shrink-0" />}
                    </div>
                    <p className="mt-1 text-[11px] leading-snug text-slate-400">
                      {option.description}
                    </p>
                    <p className="mt-1.5 text-[10px] font-medium text-slate-500">
                      Best with {option.recommendedCount}
                    </p>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Campaign Goal
                </label>
                <input
                  type="text"
                  value={campaignGoal}
                  onChange={(e) => setCampaignGoal(e.target.value)}
                  placeholder="e.g. Complete desk upgrade bundle with fast shipping"
                  className="w-full bg-[#131926] border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Promo Code
                </label>
                <input
                  type="text"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                  placeholder="DBUY10"
                  maxLength={24}
                  className="w-full bg-[#131926] border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm font-mono uppercase text-white focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>

            {/* Product Picker */}
            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-white">02. Select Real Products</h4>
                <span className="text-xs font-mono text-cyan-300 tabular-nums">
                  {selectedProducts.length}/{MAX_SELECTED_PRODUCTS} selected
                </span>
              </div>

              {/* Selected order strip with Hero pin */}
              {selectedProducts.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {selectedProducts.map((p, idx) => {
                    const img = getRealProductImage(p);
                    const title = getProductTitle(p);
                    return (
                      <div
                        key={p.id}
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#131926] pl-1.5 pr-2 py-1 text-xs text-slate-200 max-w-full"
                      >
                        {img ? (
                          <img
                            src={img}
                            alt={title}
                            referrerPolicy="no-referrer"
                            className="w-6 h-6 rounded object-contain bg-white shrink-0"
                          />
                        ) : null}
                        <span className="truncate max-w-[120px]">{title}</span>
                        <button
                          type="button"
                          onClick={() => handlePromoteHero(String(p.id))}
                          title={idx === 0 ? 'Primary Hero Product' : 'Set as Hero Product'}
                          className={`cursor-pointer shrink-0 ${
                            idx === 0 ? 'text-amber-400' : 'text-slate-500 hover:text-amber-300'
                          }`}
                        >
                          <Crown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleProduct(String(p.id))}
                          title="Remove from collage"
                          className="text-slate-500 hover:text-red-400 cursor-pointer shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Search */}
              <div className="relative">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="Search catalog products..."
                  className="w-full bg-[#131926] border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              {/* Scrollable catalog list */}
              <div className="max-h-60 overflow-y-auto space-y-1.5 border border-slate-800 rounded-xl p-2 bg-[#0b101d]">
                {filteredCatalog.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-6">
                    No products match your search.
                  </p>
                ) : (
                  filteredCatalog.map((p) => {
                    const id = String(p.id);
                    const isSelected = selectedProductIds.includes(id);
                    const img = getRealProductImage(p);
                    const title = getProductTitle(p);
                    const pricing = getProductPricing(p);
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => handleToggleProduct(id)}
                        className={`w-full flex items-center justify-between gap-3 p-2 rounded-lg text-left transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-cyan-500/15 border border-cyan-500/50 text-white'
                            : 'border border-transparent hover:bg-slate-800/70 text-slate-300'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {img ? (
                            <img
                              src={img}
                              alt={title}
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 rounded-lg object-contain bg-white p-0.5 shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-lg bg-slate-800 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-semibold truncate">{title}</p>
                            <p className="text-[11px] text-slate-400 truncate">
                              {String(p.category || 'Catalog')}
                              {pricing.discountPercent > 0 ? ` · -${pricing.discountPercent}%` : ''}
                            </p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="font-mono text-xs font-bold text-white tabular-nums">
                            ${pricing.price.toFixed(2)}
                          </span>
                          {pricing.originalPrice && (
                            <span className="block font-mono text-[10px] text-slate-500 line-through tabular-nums">
                              ${pricing.originalPrice.toFixed(2)}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              {selectedProducts.length >= 2 && (
                <div className="flex items-center justify-between text-xs text-slate-400 px-1">
                  <span>
                    Combined value:{' '}
                    <strong className="font-mono text-white tabular-nums">
                      ${bundleStats.totalPrice.toFixed(2)}
                    </strong>
                  </span>
                  {bundleStats.totalSavings > 0 ? (
                    <span className="font-mono text-red-300 tabular-nums">
                      Real savings: ${bundleStats.totalSavings.toFixed(2)}
                    </span>
                  ) : (
                    <span>No list-price discount recorded</span>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleGenerateAi}
              disabled={isGenerating || selectedProducts.length < MIN_SELECTED_PRODUCTS}
              className="w-full inline-flex items-center justify-center gap-2 py-3 bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-50 text-white rounded-xl text-sm font-bold transition-colors cursor-pointer"
            >
              {isGenerating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Wand2 className="w-4 h-4" />
              )}
              <span>{isGenerating ? 'Generating Composition...' : 'Generate Copy & Layout'}</span>
            </button>
          </div>

          {/* Saved Collages List */}
          <div className="bg-[#0e131f] border border-slate-800 p-5 sm:p-6 rounded-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white">Saved Banners</h3>
              <span className="text-xs font-mono text-slate-400 tabular-nums">
                {collages.length}
              </span>
            </div>

            {isLoadingSaved ? (
              <div className="space-y-2.5">
                <div className="h-14 rounded-xl bg-slate-800/60 animate-pulse" />
                <div className="h-14 rounded-xl bg-slate-800/60 animate-pulse" />
              </div>
            ) : collages.length === 0 ? (
              <p className="text-xs text-slate-400">
                No saved banners yet. Generate and publish your first multi-product composition above.
              </p>
            ) : (
              <div className="space-y-2.5">
                {collages.map((c) => {
                  const isLive = c.id === activeCollageId || c.isActive || c.is_active;
                  return (
                    <div
                      key={c.id}
                      className="border border-slate-800 bg-[#131926] rounded-xl p-3.5 flex items-center justify-between gap-3"
                    >
                      <button
                        type="button"
                        onClick={() => handleLoadIntoEditor(c)}
                        className="min-w-0 text-left cursor-pointer"
                      >
                        <p className="text-sm font-semibold text-white truncate">
                          {c.heroTitle || c.title}
                        </p>
                        <p className="text-xs text-slate-400 truncate mt-0.5">
                          {getStyleLabel(c.layoutStyle)}
                          {isLive ? ' · Live on homepage' : ' · Draft'}
                        </p>
                      </button>

                      <div className="flex items-center gap-2 shrink-0">
                        {!isLive && (
                          <button
                            type="button"
                            onClick={() => handleActivateCollage(c.id)}
                            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition-colors cursor-pointer"
                          >
                            Publish
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleDeleteCollage(c.id)}
                          aria-label="Delete saved banner"
                          className="p-2 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-950/40 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Live Preview & Editable Copy */}
        <div className="xl:col-span-7 space-y-6">
          <div className="bg-[#0e131f] border border-slate-800 p-5 sm:p-6 rounded-2xl space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-emerald-400" />
                <h3 className="text-base font-bold text-white">03. Live Preview</h3>
                <span className="text-xs text-slate-400">· {getStyleLabel(layoutStyle)}</span>
              </div>

              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#131926] border border-slate-800">
                <button
                  type="button"
                  onClick={() => setPreviewMode('desktop')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    previewMode === 'desktop'
                      ? 'bg-slate-700 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span>Desktop</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode('mobile')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    previewMode === 'mobile'
                      ? 'bg-slate-700 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Mobile</span>
                </button>
              </div>
            </div>

            <CollageCompositionCanvas
              layoutStyle={layoutStyle}
              heroTitle={effectiveHeroTitle}
              heroSubtitle={effectiveHeroSubtitle}
              promoBadge={promoBadge || 'Featured Selection'}
              promoTitle={promoTitle}
              promoCode={promoCode || 'DBUY10'}
              ctaText={ctaText || 'Shop All Deals'}
              spotlightTitle={spotlightTitle || `${selectedProducts.length} Selected Items`}
              cards={cards}
              products={selectedProducts}
              previewMode={previewMode}
            />

            {/* Editable Copy Controls */}
            <div className="border-t border-slate-800 pt-5 space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-white">Banner Copy</h4>
                {hasAiDraft && (
                  <span className="text-xs text-slate-400">Generated copy is editable</span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Headline
                  </label>
                  <input
                    type="text"
                    value={heroTitle}
                    onChange={(e) => setHeroTitle(e.target.value)}
                    placeholder="Generate with AI or type a headline"
                    className="w-full bg-[#131926] border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Subheading
                  </label>
                  <input
                    type="text"
                    value={heroSubtitle}
                    onChange={(e) => setHeroSubtitle(e.target.value)}
                    placeholder="Concise value summary for the selected products"
                    className="w-full bg-[#131926] border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Promo Label
                  </label>
                  <input
                    type="text"
                    value={promoBadge}
                    onChange={(e) => setPromoBadge(e.target.value)}
                    placeholder="e.g. Best Value Setup"
                    className="w-full bg-[#131926] border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Button Text
                  </label>
                  <input
                    type="text"
                    value={ctaText}
                    onChange={(e) => setCtaText(e.target.value)}
                    placeholder="Shop All Deals"
                    className="w-full bg-[#131926] border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Spotlight Header
                  </label>
                  <input
                    type="text"
                    value={spotlightTitle}
                    onChange={(e) => setSpotlightTitle(e.target.value)}
                    placeholder="Featured Lineup"
                    className="w-full bg-[#131926] border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Promo Note
                  </label>
                  <input
                    type="text"
                    value={promoTitle}
                    onChange={(e) => setPromoTitle(e.target.value)}
                    placeholder="Use DBUY10 at checkout"
                    className="w-full bg-[#131926] border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
