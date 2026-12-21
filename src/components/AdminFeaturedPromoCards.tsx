import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { Product } from '../types';
import {
  DEFAULT_FEATURED_PROMO_CARDS,
  FeaturedPromoCardConfig,
  FeaturedPromoCardId,
  getCatalogProductRealImage,
  getRealCatalogProducts,
  isSandboxPreviewHost,
  loadLocalFeaturedPromoCards,
  normalizeFeaturedPromoCards,
  notifyFeaturedPromoCardsUpdated,
  saveLocalFeaturedPromoCards,
} from '../data/featuredPromoCards';
import { FeaturedPromoCard } from './FeaturedPromoCard';
import { matchesCategory } from '../data/categoryNavigationData';
import { getProductPricing, getProductTitle } from '../utils/collageTypes';

interface AdminFeaturedPromoCardsProps {
  adminHeaders: Record<string, string>;
}

const ProductThumb: React.FC<{ src: string; alt: string }> = ({ src, alt }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    // Strictly blank neutral square — never show placeholder icons or fake images
    return (
      <div
        className="w-full h-full bg-slate-100 dark:bg-slate-800"
        aria-hidden="true"
      />
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      draggable={false}
      onError={() => setFailed(true)}
      className="w-full h-full object-contain p-1 bg-white"
    />
  );
};

export const AdminFeaturedPromoCards: React.FC<AdminFeaturedPromoCardsProps> = ({
  adminHeaders,
}) => {
  const { products, addToast } = useStore();
  const isSandbox = useMemo(() => isSandboxPreviewHost(), []);

  const [cards, setCards] = useState<FeaturedPromoCardConfig[]>(() => {
    if (isSandboxPreviewHost()) {
      return loadLocalFeaturedPromoCards() || DEFAULT_FEATURED_PROMO_CARDS;
    }
    return DEFAULT_FEATURED_PROMO_CARDS;
  });
  const [activeCardId, setActiveCardId] = useState<FeaturedPromoCardId>('promo-gaming');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'suggested'>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [aiTone, setAiTone] = useState<'high-converting' | 'minimal' | 'urgent' | 'luxury'>('high-converting');
  const [generatingCardId, setGeneratingCardId] = useState<FeaturedPromoCardId | null>(null);
  const [isGeneratingAll, setIsGeneratingAll] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  // Load saved promo card configuration from API (D1 in prod, isolated sandbox in preview)
  useEffect(() => {
    let cancelled = false;

    const loadCards = async () => {
      setIsLoading(true);
      try {
        const res = await fetch('/api/featured-promo-cards', {
          method: 'GET',
          headers: { Accept: 'application/json' },
          cache: 'no-store',
        });
        if (res.ok && !cancelled) {
          const data = await res.json().catch(() => null);
          if (data?.success && Array.isArray(data.cards)) {
            setCards(normalizeFeaturedPromoCards(data.cards));
          } else if (data?.source === 'd1') {
            setCards(DEFAULT_FEATURED_PROMO_CARDS);
          }
        }
      } catch {
        // Keep current defaults / local sandbox cache
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    loadCards();
    return () => {
      cancelled = true;
    };
  }, []);

  const realCatalog = useMemo(() => getRealCatalogProducts(products), [products]);

  const catalogById = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of realCatalog) {
      map.set(String(p.id), p);
    }
    return map;
  }, [realCatalog]);

  const activeCard = useMemo(
    () => cards.find((c) => c.id === activeCardId) || cards[0],
    [cards, activeCardId]
  );

  const selectedProducts = useMemo(() => {
    return activeCard.selectedProductIds
      .map((id) => catalogById.get(String(id)))
      .filter((p): p is Product => Boolean(p));
  }, [activeCard.selectedProductIds, catalogById]);

  const missingIds = useMemo(() => {
    return activeCard.selectedProductIds.filter((id) => !catalogById.has(String(id)));
  }, [activeCard.selectedProductIds, catalogById]);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return realCatalog.filter((p) => {
      if (categoryFilter === 'suggested' && !matchesCategory(p, activeCard.suggestedCategory)) {
        return false;
      }
      if (!q) return true;
      const title = String(p.title || p.name || '').toLowerCase();
      const id = String(p.id || '').toLowerCase();
      const cat = String(p.category || '').toLowerCase();
      return title.includes(q) || id.includes(q) || cat.includes(q);
    });
  }, [realCatalog, searchQuery, categoryFilter, activeCard.suggestedCategory]);

  const updateActiveCard = (patch: Partial<FeaturedPromoCardConfig>) => {
    setCards((prev) =>
      prev.map((card) => (card.id === activeCard.id ? { ...card, ...patch } : card))
    );
    setHasUnsavedChanges(true);
  };

  const handleToggleProduct = (productId: string) => {
    const id = String(productId);
    const exists = activeCard.selectedProductIds.includes(id);
    if (exists) {
      updateActiveCard({
        selectedProductIds: activeCard.selectedProductIds.filter((x) => x !== id),
      });
    } else {
      if (activeCard.selectedProductIds.length >= 12) {
        addToast('Maximum 12 products per featured promo card.', 'warning');
        return;
      }
      updateActiveCard({
        selectedProductIds: [...activeCard.selectedProductIds, id],
      });
    }
  };

  const handleMoveSelectedProduct = (index: number, direction: -1 | 1) => {
    const nextIdx = index + direction;
    if (nextIdx < 0 || nextIdx >= activeCard.selectedProductIds.length) return;
    const nextIds = [...activeCard.selectedProductIds];
    const [item] = nextIds.splice(index, 1);
    nextIds.splice(nextIdx, 0, item);
    updateActiveCard({ selectedProductIds: nextIds });
  };

  const isGeneratingAny = Boolean(generatingCardId) || isGeneratingAll;

  const cardsWithProductsCount = useMemo(
    () =>
      cards.filter((c) => c.selectedProductIds.some((id) => catalogById.has(String(id)))).length,
    [cards, catalogById]
  );

  const requestCardAiCopy = async (
    card: FeaturedPromoCardConfig,
    cardProducts: Product[]
  ): Promise<{
    label: string;
    headline: string;
    subtitle: string;
    pillBadge: string;
    imageBadge: string;
  }> => {
    const productPayload = cardProducts.map((product) => {
      const pricing = getProductPricing(product);
      return {
        id: String(product.id),
        title: getProductTitle(product),
        category: String(product.category || '').trim(),
        price: pricing.price,
        originalPrice: pricing.originalPrice,
        discountPercent: pricing.discountPercent,
        badge: typeof product.badge === 'string' ? product.badge.trim() : '',
      };
    });

    const res = await fetch('/api/ai/generate-promo-card-copy', {
      method: 'POST',
      headers: adminHeaders,
      credentials: 'include',
      body: JSON.stringify({
        cardId: card.id,
        tone: aiTone,
        copyPromoCode: card.copyPromoCode || '',
        selectedProducts: productPayload,
      }),
    });

    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.success || !data?.data) {
      throw new Error(data?.error || `AI generation failed (HTTP ${res.status}).`);
    }

    return {
      label: String(data.data.label || card.label).trim().slice(0, 48).toUpperCase(),
      headline: String(data.data.headline || card.headline).trim().slice(0, 80),
      subtitle: String(data.data.subtitle || card.subtitle).trim().slice(0, 160),
      pillBadge: String(data.data.pillBadge || card.pillBadge).trim().slice(0, 40),
      imageBadge: String(data.data.imageBadge || card.imageBadge).trim().slice(0, 32),
    };
  };

  const handleGenerateActiveCardCopy = async () => {
    setAiError(null);
    if (selectedProducts.length === 0) {
      const msg = 'Select at least 1 product for this card before generating AI copy.';
      setAiError(msg);
      addToast(msg, 'warning');
      return;
    }

    const targetCard = activeCard;
    setGeneratingCardId(targetCard.id);
    try {
      const generated = await requestCardAiCopy(targetCard, selectedProducts);
      setCards((prev) =>
        prev.map((c) => (c.id === targetCard.id ? { ...c, ...generated } : c))
      );
      setHasUnsavedChanges(true);
      addToast(
        `Generated copy from ${selectedProducts.length} selected product${selectedProducts.length === 1 ? '' : 's'}. Review and click Save Promo Cards when ready.`,
        'success'
      );
    } catch (err: any) {
      const msg = err?.message || 'Failed to generate AI copy for this card.';
      setAiError(msg);
      addToast(msg, 'error');
    } finally {
      setGeneratingCardId(null);
    }
  };

  const handleGenerateAllCardsCopy = async () => {
    setAiError(null);
    const eligible = cards
      .map((card) => ({
        card,
        products: card.selectedProductIds
          .map((id) => catalogById.get(String(id)))
          .filter((p): p is Product => Boolean(p)),
      }))
      .filter((entry) => entry.products.length > 0);

    if (eligible.length === 0) {
      const msg = 'Select at least 1 product in one or more cards before generating copy.';
      setAiError(msg);
      addToast(msg, 'warning');
      return;
    }

    setIsGeneratingAll(true);
    try {
      const results = await Promise.allSettled(
        eligible.map(async ({ card, products: cardProducts }) => ({
          cardId: card.id,
          generated: await requestCardAiCopy(card, cardProducts),
        }))
      );

      const updatesById = new Map<
        FeaturedPromoCardId,
        {
          label: string;
          headline: string;
          subtitle: string;
          pillBadge: string;
          imageBadge: string;
        }
      >();
      let firstError = '';

      for (const result of results) {
        if (result.status === 'fulfilled') {
          updatesById.set(result.value.cardId, result.value.generated);
        } else if (!firstError) {
          firstError = result.reason?.message || 'Failed to generate one or more cards.';
        }
      }

      if (updatesById.size > 0) {
        setCards((prev) =>
          prev.map((c) => {
            const patch = updatesById.get(c.id);
            return patch ? { ...c, ...patch } : c;
          })
        );
        setHasUnsavedChanges(true);
      }

      const skippedCount = cards.length - eligible.length;
      if (updatesById.size === eligible.length) {
        addToast(
          skippedCount > 0
            ? `Generated AI copy for ${updatesById.size} card${updatesById.size === 1 ? '' : 's'} (${skippedCount} skipped with 0 products).`
            : `Generated AI copy for all 4 promo cards. Review and click Save Promo Cards when ready.`,
          'success'
        );
      } else if (updatesById.size > 0) {
        const msg = `Generated ${updatesById.size} card${updatesById.size === 1 ? '' : 's'}, but some failed: ${firstError}`;
        setAiError(msg);
        addToast(msg, 'warning');
      } else {
        setAiError(firstError || 'Failed to generate promo card copy.');
        addToast(firstError || 'Failed to generate promo card copy.', 'error');
      }
    } finally {
      setIsGeneratingAll(false);
    }
  };

  const handleResetActiveCardText = () => {
    const def = DEFAULT_FEATURED_PROMO_CARDS.find((c) => c.id === activeCard.id);
    if (!def) return;
    setAiError(null);
    updateActiveCard({
      label: def.label,
      headline: def.headline,
      subtitle: def.subtitle,
      pillBadge: def.pillBadge,
      copyPromoCode: def.copyPromoCode || '',
      imageBadge: def.imageBadge,
    });
    addToast(`Reset text defaults for ${def.label}.`, 'info');
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const payload = { cards: normalizeFeaturedPromoCards(cards) };

      const res = await fetch('/api/featured-promo-cards', {
        method: 'POST',
        headers: adminHeaders,
        credentials: 'include',
        cache: 'no-store',
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.success) {
        // In sandbox preview without active session, still persist to localStorage cleanly
        if (isSandbox) {
          saveLocalFeaturedPromoCards(payload.cards);
          notifyFeaturedPromoCardsUpdated();
          setHasUnsavedChanges(false);
          addToast(
            'Saved to local preview storage only (isolated from live dbuystore.com).',
            'success'
          );
          return;
        }
        throw new Error(data?.error || `Save failed (HTTP ${res.status}).`);
      }

      const savedCards = normalizeFeaturedPromoCards(data.cards || payload.cards);
      setCards(savedCards);
      if (isSandbox) {
        saveLocalFeaturedPromoCards(savedCards);
      }
      notifyFeaturedPromoCardsUpdated();
      setHasUnsavedChanges(false);
      addToast(
        data.source === 'local-sandbox'
          ? 'Featured Promo Cards saved to local sandbox only (live dbuystore.com untouched).'
          : 'Featured Promo Cards saved safely to Cloudflare D1.',
        'success'
      );
    } catch (err: any) {
      addToast(err?.message || 'Failed to save Featured Promo Cards.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Save Bar */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-2xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-black text-slate-900 dark:text-white">
              Featured Promo Cards
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
              Manually choose which real products from your catalog appear inside each of the 4 homepage promo cards. No placeholder or AI-generated images are used — empty slots remain blank until you select a product.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={isGeneratingAny || isSaving || isLoading || cardsWithProductsCount === 0}
              onClick={handleGenerateAllCardsCopy}
              title={
                cardsWithProductsCount === 0
                  ? 'Select at least 1 product in any card first'
                  : `Generate AI copy for ${cardsWithProductsCount} card${cardsWithProductsCount === 1 ? '' : 's'} with selected products`
              }
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/90 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-200 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 disabled:opacity-45 disabled:cursor-not-allowed text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              {isGeneratingAll ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Generating All...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Generate All 4</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={isSaving || isLoading || isGeneratingAny}
              onClick={handleSave}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-50 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-opacity"
            >
              {isSaving ? (
                <span>Saving...</span>
              ) : (
                <>
                  <Save className="w-4 h-4" />
                  <span>{hasUnsavedChanges ? 'Save Changes' : 'Save Promo Cards'}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Read-only Safety Notice */}
        <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-700 dark:text-emerald-400">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>
              <strong>Safe Read-Only Catalog Mode:</strong> Only card text and selected Product IDs are stored under{' '}
              <code className="font-mono text-[11px] bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded text-slate-800 dark:text-slate-200">
                featured_promo_cards_v1
              </code>
              . Existing products, descriptions, images, and R2 files are never modified.
            </span>
          </div>
          {isSandbox && (
            <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
              Preview sandbox mode — isolated from live dbuystore.com
            </span>
          )}
        </div>
      </div>

      {/* 4 Card Selector Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {cards.map((card, idx) => {
          const isActive = card.id === activeCard.id;
          const validCount = card.selectedProductIds.filter((id) => catalogById.has(String(id))).length;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => {
                setActiveCardId(card.id);
                setCategoryFilter('all');
                setAiError(null);
              }}
              className={`text-left rounded-xl border p-3.5 transition-all cursor-pointer ${
                isActive
                  ? 'border-slate-900 dark:border-white bg-white dark:bg-slate-900 shadow-sm ring-1 ring-slate-900 dark:ring-white'
                  : 'border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/60 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-3 h-3 rounded-sm shrink-0"
                    style={{ backgroundColor: card.themeBgTop }}
                    aria-hidden="true"
                  />
                  <span className="text-[11px] font-bold uppercase tracking-wide text-slate-600 dark:text-slate-300 truncate">
                    Card {idx + 1} · {card.label || 'Untitled'}
                  </span>
                </div>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap shrink-0">
                  {validCount} {validCount === 1 ? 'item' : 'items'}
                </span>
              </div>
              <p className="mt-1.5 text-xs font-semibold text-slate-900 dark:text-white truncate">
                {card.headline}
              </p>
            </button>
          );
        })}
      </div>

      {/* Editor Split: Live Preview + Selected Order (Left) | Text & Product Picker (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT (4 cols): Live Storefront Card Preview + Selected Products Order */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Live Card Preview
              </h3>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {selectedProducts.length === 0
                  ? 'Blank image slot'
                  : selectedProducts.length === 1
                  ? 'Clicks to product page'
                  : `Shows ${selectedProducts.length} items`}
              </span>
            </div>

            <div className="max-w-[340px] mx-auto min-h-[456px] flex flex-col">
              <FeaturedPromoCard
                card={activeCard}
                selectedProducts={selectedProducts}
                interactive={false}
              />
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
              {selectedProducts.length === 0
                ? 'Select one or more catalog products on the right to display their real photos here.'
                : 'Up to the first 4 selected products appear inside the rounded image frame.'}
            </p>
          </div>

          {/* Selected Products List (Reorder / Remove) */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700 dark:text-slate-200">
                Selected Products ({selectedProducts.length})
              </h3>
              {activeCard.selectedProductIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => updateActiveCard({ selectedProductIds: [] })}
                  className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                >
                  Clear all
                </button>
              )}
            </div>

            {activeCard.selectedProductIds.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                No products selected yet.
              </p>
            ) : (
              <div className="space-y-2">
                {selectedProducts.map((product, index) => {
                  const id = String(product.id);
                  const imgSrc = getCatalogProductRealImage(product);
                  const title = getProductTitle(product);
                  const pricing = getProductPricing(product);

                  return (
                    <div
                      key={id}
                      className="flex items-center gap-2.5 p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60"
                    >
                      <div className="w-10 h-10 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 shrink-0">
                        <ProductThumb src={imgSrc} alt={title} />
                      </div>

                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                          {title}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          ${pricing.price.toFixed(2)}
                          {!imgSrc && ' · No image'}
                        </p>
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          disabled={index === 0}
                          onClick={() => handleMoveSelectedProduct(index, -1)}
                          aria-label="Move up"
                          className="p-1 rounded text-slate-500 hover:text-slate-900 dark:hover:text-white disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={index === selectedProducts.length - 1}
                          onClick={() => handleMoveSelectedProduct(index, 1)}
                          aria-label="Move down"
                          className="p-1 rounded text-slate-500 hover:text-slate-900 dark:hover:text-white disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleProduct(id)}
                          aria-label={`Remove ${title}`}
                          className="p-1 rounded text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}

                {missingIds.length > 0 && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300 pt-1">
                    {missingIds.length} saved product ID{missingIds.length > 1 ? 's' : ''} not found in current catalog.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {/* RIGHT (8 cols): Editable Card Copy + Searchable Real Catalog Picker */}
        <div className="lg:col-span-8 space-y-6">
          {/* Card Copy Editor */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <span
                  className="w-3.5 h-3.5 rounded-sm shrink-0"
                  style={{ backgroundColor: activeCard.themeBgTop }}
                  aria-hidden="true"
                />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Card Text Settings
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="AI Copywriting Tone"
                  value={aiTone}
                  disabled={isGeneratingAny}
                  onChange={(e) =>
                    setAiTone(
                      e.target.value as 'high-converting' | 'minimal' | 'urgent' | 'luxury'
                    )
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px] font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-white disabled:opacity-50"
                >
                  <option value="high-converting">High-Converting</option>
                  <option value="minimal">Minimal &amp; Clean</option>
                  <option value="urgent">Urgent Deal</option>
                  <option value="luxury">Luxury Editorial</option>
                </select>

                <button
                  type="button"
                  disabled={selectedProducts.length === 0 || isGeneratingAny || isSaving || isLoading}
                  onClick={handleGenerateActiveCardCopy}
                  title={
                    selectedProducts.length === 0
                      ? 'Select at least 1 product below to generate AI copy'
                      : 'Generate accurate card copy based only on selected products'
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-bold shadow-xs disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-all whitespace-nowrap"
                >
                  {generatingCardId === activeCard.id || isGeneratingAll ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Generating...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Generate Copy with AI</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={isGeneratingAny}
                  onClick={handleResetActiveCardText}
                  className="inline-flex items-center gap-1.5 px-2 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset defaults</span>
                </button>
              </div>
            </div>

            {selectedProducts.length === 0 && (
              <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30 px-3.5 py-2 text-xs text-amber-800 dark:text-amber-200">
                Select at least <strong>1 real product</strong> below to enable AI copy generation for this card.
              </div>
            )}

            {aiError && (
              <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/90 dark:bg-rose-950/40 px-3.5 py-2 text-xs text-rose-700 dark:text-rose-200 flex items-center justify-between gap-2">
                <span>{aiError}</span>
                <button
                  type="button"
                  onClick={() => setAiError(null)}
                  aria-label="Dismiss error"
                  className="p-0.5 text-rose-500 hover:text-rose-700 dark:hover:text-rose-100 cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Top Label
                </label>
                <input
                  type="text"
                  maxLength={48}
                  disabled={isGeneratingAny}
                  value={activeCard.label}
                  onChange={(e) => updateActiveCard({ label: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-white disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Image Area Badge
                </label>
                <input
                  type="text"
                  maxLength={32}
                  disabled={isGeneratingAny}
                  value={activeCard.imageBadge}
                  onChange={(e) => updateActiveCard({ imageBadge: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-white disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Headline
                </label>
                <input
                  type="text"
                  maxLength={80}
                  disabled={isGeneratingAny}
                  value={activeCard.headline}
                  onChange={(e) => updateActiveCard({ headline: e.target.value })}
                  className="w-full px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-white disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Subtitle
                </label>
                <input
                  type="text"
                  maxLength={160}
                  disabled={isGeneratingAny}
                  value={activeCard.subtitle}
                  onChange={(e) => updateActiveCard({ subtitle: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-white disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Pill Badge
                </label>
                <input
                  type="text"
                  maxLength={40}
                  disabled={isGeneratingAny}
                  value={activeCard.pillBadge}
                  onChange={(e) => updateActiveCard({ pillBadge: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-white disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Copy Promo Code (Optional)
                </label>
                <input
                  type="text"
                  maxLength={32}
                  disabled={isGeneratingAny}
                  value={activeCard.copyPromoCode || ''}
                  onChange={(e) =>
                    updateActiveCard({ copyPromoCode: e.target.value.toUpperCase() })
                  }
                  placeholder="e.g. DBUY10"
                  className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-white disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>
            </div>
          </div>

          {/* Search & Select Real Products from Catalog */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Choose Products from Store Catalog
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {realCatalog.length} real products available · Select 1 or more products to display in this card
                </p>
              </div>

              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setCategoryFilter('all')}
                  className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                    categoryFilter === 'all'
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  All Products
                </button>
                <button
                  type="button"
                  onClick={() => setCategoryFilter('suggested')}
                  className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                    categoryFilter === 'suggested'
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {activeCard.label}
                </button>
              </div>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search products by title, ID, or category..."
                className="w-full pl-9 pr-9 py-2.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-white"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setSearchQuery('')}
                  className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="max-h-[420px] overflow-y-auto pr-1 space-y-2">
              {filteredCatalog.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  No matching products found.
                </div>
              ) : (
                filteredCatalog.map((product) => {
                  const id = String(product.id);
                  const isSelected = activeCard.selectedProductIds.includes(id);
                  const title = getProductTitle(product);
                  const imgSrc = getCatalogProductRealImage(product);
                  const pricing = getProductPricing(product);

                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleToggleProduct(id)}
                      className={`w-full flex items-center gap-3 p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        isSelected
                          ? 'border-slate-900 dark:border-white bg-slate-50 dark:bg-slate-800/70'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-white dark:bg-slate-950/60'
                      }`}
                    >
                      <div className="w-12 h-12 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 shrink-0">
                        <ProductThumb src={imgSrc} alt={title} />
                      </div>

                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-white line-clamp-1">
                          {title}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
                          <span>{product.category || 'Uncategorized'}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                            ${pricing.price.toFixed(2)}
                          </span>
                          {!imgSrc && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-amber-700 dark:text-amber-400">No image</span>
                            </>
                          )}
                        </p>
                      </div>

                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 ${
                          isSelected
                            ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {isSelected ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Selected</span>
                          </>
                        ) : (
                          <>
                            <Plus className="w-3.5 h-3.5" />
                            <span>Select</span>
                          </>
                        )}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
