import React, { useEffect, useMemo, useState } from 'react';
import { Check, ShoppingBag, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { Product } from '../types';
import {
  DEFAULT_FEATURED_PROMO_CARDS,
  FEATURED_PROMO_CARDS_UPDATED_EVENT,
  FEATURED_PROMO_FOOTER_TEXT,
  FeaturedPromoCardConfig,
  getCatalogProductRealImage,
  getRealCatalogProducts,
  isSandboxPreviewHost,
  loadLocalFeaturedPromoCards,
  normalizeFeaturedPromoCards,
} from '../data/featuredPromoCards';
import { FeaturedPromoCard } from './FeaturedPromoCard';
import { getProductPricing, getProductTitle } from '../utils/collageTypes';

const TrayProductImage: React.FC<{ src: string; alt: string }> = ({ src, alt }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src?.trim() || failed) {
    return (
      <div className="w-full h-full bg-slate-100 dark:bg-slate-800" aria-hidden="true" />
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      width={400}
      height={300}
      referrerPolicy="no-referrer"
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={() => setFailed(true)}
      className="w-full h-full aspect-[4/3] object-contain p-2.5 transition-transform duration-200 ease-out group-hover/item:scale-105"
    />
  );
};

export const FeaturedPromoCardsSection: React.FC = () => {
  const {
    products,
    navigateToProduct,
    getProductUrl,
    addToCart,
    addToast,
  } = useStore();

  const [cards, setCards] = useState<FeaturedPromoCardConfig[]>(() => {
    if (isSandboxPreviewHost()) {
      return loadLocalFeaturedPromoCards() || DEFAULT_FEATURED_PROMO_CARDS;
    }
    return DEFAULT_FEATURED_PROMO_CARDS;
  });
  const [expandedCardId, setExpandedCardId] = useState<string | null>(null);
  const [addedProductId, setAddedProductId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const isSandbox = isSandboxPreviewHost();

    const syncCards = async () => {
      if (isSandbox) {
        const local = loadLocalFeaturedPromoCards();
        if (local && !cancelled) {
          setCards(local);
        }
      }

      try {
        const res = await fetch('/api/featured-promo-cards', {
          method: 'GET',
          headers: { Accept: 'application/json' },
          cache: 'no-store',
        });
        if (!res.ok || cancelled) return;
        const data = await res.json().catch(() => null);
        if (!data?.success || cancelled) return;

        // On production (Cloudflare D1), remote response is strictly authoritative
        if (data.source === 'd1') {
          setCards(
            Array.isArray(data.cards)
              ? normalizeFeaturedPromoCards(data.cards)
              : DEFAULT_FEATURED_PROMO_CARDS
          );
          return;
        }

        // On local sandbox, prefer server sandbox state if present, otherwise keep localStorage state
        if (Array.isArray(data.cards)) {
          setCards(normalizeFeaturedPromoCards(data.cards));
        }
      } catch {
        // Silently keep current state (never insert fake products or placeholder images)
      }
    };

    syncCards();
    window.addEventListener(FEATURED_PROMO_CARDS_UPDATED_EVENT, syncCards);
    return () => {
      cancelled = true;
      window.removeEventListener(FEATURED_PROMO_CARDS_UPDATED_EVENT, syncCards);
    };
  }, []);

  const catalogById = useMemo(() => {
    const map = new Map<string, Product>();
    const realProducts = getRealCatalogProducts(products);
    for (const p of realProducts) {
      map.set(String(p.id), p);
    }
    return map;
  }, [products]);

  const resolvedCards = useMemo(() => {
    return cards.map((card) => {
      const selectedProducts = card.selectedProductIds
        .map((id) => catalogById.get(String(id)))
        .filter((p): p is Product => Boolean(p));
      return { card, selectedProducts };
    });
  }, [cards, catalogById]);

  const expandedEntry = useMemo(
    () =>
      resolvedCards.find(
        (entry) => entry.card.id === expandedCardId && entry.selectedProducts.length > 1
      ) || null,
    [resolvedCards, expandedCardId]
  );

  const handleCardClick = (cardId: string, selectedProducts: Product[]) => {
    if (selectedProducts.length === 0) return;
    if (selectedProducts.length === 1) {
      navigateToProduct(String(selectedProducts[0].id));
      return;
    }
    setExpandedCardId((prev) => (prev === cardId ? null : cardId));
  };

  const handleQuickAdd = (e: React.MouseEvent, product: Product) => {
    e.preventDefault();
    e.stopPropagation();
    const id = String(product.id);
    addToCart(product, 1);
    setAddedProductId(id);
    window.setTimeout(() => {
      setAddedProductId((prev) => (prev === id ? null : prev));
    }, 1500);
  };

  return (
    <section
      aria-label="Featured Promo Cards"
      className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 lg:gap-4 items-stretch">
        {resolvedCards.map(({ card, selectedProducts }) => (
          <div key={card.id} className="min-h-[450px] sm:min-h-[476px] flex flex-col">
            <FeaturedPromoCard
              card={card}
              selectedProducts={selectedProducts}
              isSelected={expandedCardId === card.id}
              onCardClick={() => handleCardClick(card.id, selectedProducts)}
              onCopyPromoCode={(code) =>
                addToast(`Promo code ${code} copied to clipboard.`, 'success')
              }
            />
          </div>
        ))}
      </div>

      {/* Footer micro-text */}
      <p className="mt-3 px-1 text-[12px] leading-relaxed text-slate-500 dark:text-slate-400">
        {FEATURED_PROMO_FOOTER_TEXT}
      </p>

      {/* Expanded Featured Items Tray when a card has 2+ selected products */}
      {expandedEntry && (
        <div className="mt-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm">
          <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {expandedEntry.card.label} — {expandedEntry.selectedProducts.length} Featured{' '}
                {expandedEntry.selectedProducts.length === 1 ? 'Item' : 'Items'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {expandedEntry.card.subtitle}
              </p>
            </div>
            <button
              type="button"
              aria-label="Close featured items"
              onClick={() => setExpandedCardId(null)}
              className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div
            className={`mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3 ${
              expandedEntry.selectedProducts.length <= 4
                ? 'lg:grid-cols-4'
                : expandedEntry.selectedProducts.length === 5
                ? 'lg:grid-cols-5'
                : 'lg:grid-cols-6'
            }`}
          >
            {expandedEntry.selectedProducts.map((product) => {
              const id = String(product.id);
              const title = getProductTitle(product);
              const imgUrl = getCatalogProductRealImage(product);
              const pricing = getProductPricing(product);
              const href = getProductUrl(id);
              const isAdded = addedProductId === id;

              return (
                <div
                  key={id}
                  className="group/item flex flex-col justify-between rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 overflow-hidden transition-shadow hover:shadow-md"
                >
                  <a
                    href={href}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                        return;
                      }
                      e.preventDefault();
                      navigateToProduct(id);
                    }}
                    className="relative block w-full aspect-[4/3] bg-white border-b border-slate-100 overflow-hidden"
                  >
                    <TrayProductImage src={imgUrl} alt={title} />
                    {pricing.discountPercent > 0 && (
                      <span className="absolute top-2 left-2 rounded-md bg-[#991B1B] px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                        -{pricing.discountPercent}%
                      </span>
                    )}
                  </a>

                  <div className="p-2.5 flex flex-col justify-between flex-1 gap-2">
                    <a
                      href={href}
                      onClick={(e) => {
                        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                          return;
                        }
                        e.preventDefault();
                        navigateToProduct(id);
                      }}
                      className="text-xs font-semibold text-slate-900 dark:text-slate-100 line-clamp-2 leading-snug hover:underline"
                    >
                      {title}
                    </a>

                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-800 mt-auto">
                      <div className="flex items-baseline gap-1.5 min-w-0">
                        <span className="text-xs font-bold text-slate-900 dark:text-white tabular-nums">
                          ${pricing.price.toFixed(2)}
                        </span>
                        {pricing.originalPrice && (
                          <span className="text-[10px] text-slate-400 line-through tabular-nums hidden sm:inline">
                            ${pricing.originalPrice.toFixed(2)}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={(e) => handleQuickAdd(e, product)}
                        aria-label={`Add ${title} to cart`}
                        className={`inline-flex items-center justify-center w-7 h-7 rounded-lg border shrink-0 cursor-pointer transition-colors ${
                          isAdded
                            ? 'bg-[#15803D] border-[#15803D] text-white'
                            : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-900 hover:border-slate-900 hover:text-white'
                        }`}
                      >
                        {isAdded ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <ShoppingBag className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
