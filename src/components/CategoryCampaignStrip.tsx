import React, { useMemo, useState } from 'react';
import { ArrowRight, Check, ShoppingBag, X } from 'lucide-react';
import { Product } from '../types';
import {
  CATEGORY_CAMPAIGN_STRIP_CARDS,
  CATEGORY_CAMPAIGN_STRIP_META,
  loadStripSlotOverrides,
} from '../data/categoryCampaignStrip';
import {
  ResolvedVerticalCardView,
  STORE_MESSAGING_DEFAULTS,
  getVerticalCardTemplateByKey,
  loadVerticalCardMediaOverrides,
} from '../data/verticalCategoryCards';
import {
  getProductPricing,
  getProductTitle,
  getRealProductImage,
  resolveCampaignProduct,
  sanitizeSafeImageUrl,
} from '../utils/collageTypes';
import { VerticalCategoryCard } from './VerticalCategoryCard';

interface CategoryCampaignStripProps {
  /** Read-only catalog products from StoreContext */
  products: Product[];
  /** Optional published active cards from Multi-Campaign Banner & Collage Manager */
  customCards?: ResolvedVerticalCardView[];
  /** Navigate to a specific product detail page */
  onProductClick: (productId: string) => void;
  /** Add an item to cart */
  onAddToCart: (product: Product, quantity?: number) => void;
  /** Optional navigation to category listing */
  onBrowseCategory?: (categorySlug: string) => void;
  /** Optional toast callback */
  onNotify?: (message: string, type?: 'success' | 'info' | 'error') => void;
}

const RealProductThumb: React.FC<{ primarySrc: string; alt: string }> = ({
  primarySrc,
  alt,
}) => {
  const [attempt, setAttempt] = useState<'primary' | 'local' | 'failed'>(
    primarySrc ? 'primary' : 'failed'
  );

  const localFallbackUrl = useMemo(() => {
    if (!primarySrc || primarySrc.startsWith('/uploads/')) return '';
    const fileName = primarySrc.split('?')[0].split('/').pop() || '';
    return fileName ? `/uploads/${fileName}` : '';
  }, [primarySrc]);

  if (attempt === 'failed' || !primarySrc) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-[#F3F4F6] px-2.5 text-center">
        <span className="text-[11px] font-medium text-[#374151] line-clamp-3 leading-snug">
          {alt}
        </span>
      </div>
    );
  }

  const src = attempt === 'local' && localFallbackUrl ? localFallbackUrl : primarySrc;

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      draggable={false}
      onError={() => {
        if (attempt === 'primary' && localFallbackUrl) {
          setAttempt('local');
        } else {
          setAttempt('failed');
        }
      }}
      className="product-card-img w-full h-full object-contain p-2 transition-transform duration-200 ease-out group-hover/item:scale-105"
    />
  );
};

export const CategoryCampaignStrip: React.FC<CategoryCampaignStripProps> = ({
  products,
  customCards,
  onProductClick,
  onAddToCart,
  onBrowseCategory,
  onNotify,
}) => {
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [addedProductId, setAddedProductId] = useState<string | null>(null);

  const cardViews = useMemo<ResolvedVerticalCardView[]>(() => {
    if (customCards !== undefined) {
      return customCards;
    }
    const legacyOverrides = loadStripSlotOverrides();
    const v2Overrides = loadVerticalCardMediaOverrides();

    return CATEGORY_CAMPAIGN_STRIP_CARDS.map((card, idx) => {
      const template = getVerticalCardTemplateByKey(card.categorySlug);
      const v2Override = v2Overrides[template.id];
      const legacyOverride = legacyOverrides[card.id];
      const customUrl = sanitizeSafeImageUrl(v2Override?.url || legacyOverride?.customUrl);

      return {
        id: card.id,
        template,
        categoryLabel: card.categoryLabel,
        headlineLine1: card.headlineLine1,
        headlineLine2: card.headlineLine2,
        subtitle: card.subtitle,
        topBadge: card.topBadge,
        copyPromoCode: card.copyPromoCode,
        photoBadge: card.photoBadge,
        themeBgHex: card.themeBgHex,
        themeBgBottomHex: card.themeBgBottomHex,
        themeSurfaceHex: card.themeSurfaceHex,
        photoBadgeBgHex: card.photoBadgeBgHex,
        photoBadgeTextHex: card.photoBadgeTextHex,
        imageUrl: customUrl || card.generatedImage,
        imageAlt: card.generatedAlt,
        imagePosition: customUrl ? 'object-center' : card.imagePosition,
        mediaSource: customUrl ? 'CUSTOM_URL' : 'BUNDLED_EDITORIAL',
        productIds: card.productIds,
        displayOrder: idx,
        status: 'active',
      };
    });
  }, [customCards]);

  const resolvedCards = useMemo(() => {
    const activeCatalog = products.filter((p) => p && (p as any).isActive !== false);
    return cardViews.map((card) => {
      const matchedItems = card.productIds
        .map((id) => resolveCampaignProduct(id, activeCatalog))
        .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry))
        .slice(0, 6);
      return { card, matchedItems };
    });
  }, [cardViews, products]);

  const activeSelection = useMemo(
    () => resolvedCards.find((entry) => entry.card.id === selectedCardId) || null,
    [resolvedCards, selectedCardId]
  );

  const handleQuickAdd = (e: React.MouseEvent, product: Product) => {
    e.preventDefault();
    e.stopPropagation();
    const id = String(product.id);
    onAddToCart(product, 1);
    setAddedProductId(id);
    window.setTimeout(() => {
      setAddedProductId((prev) => (prev === id ? null : prev));
    }, 1500);
  };

  if (resolvedCards.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="DBUY Store Category Campaigns"
      data-campaign-strip-id={CATEGORY_CAMPAIGN_STRIP_META.id}
      className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8"
    >
      {/* Clean rounded vertical category cards — zero browser chrome, zero floating overlays */}
      <div className="overflow-x-auto pb-1 -mx-1 px-1">
        <div
          className={`grid gap-3.5 lg:gap-4 ${
            resolvedCards.length <= 4
              ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
              : 'grid-flow-col auto-cols-[minmax(260px,295px)]'
          }`}
        >
          {resolvedCards.map(({ card }) => (
            <div key={card.id} className="min-h-[450px] sm:min-h-[480px] flex flex-col">
              <VerticalCategoryCard
                id={card.id}
                categoryLabel={card.categoryLabel}
                headlineLine1={card.headlineLine1}
                headlineLine2={card.headlineLine2}
                subtitle={card.subtitle}
                topBadge={card.topBadge}
                copyPromoCode={card.copyPromoCode}
                photoBadge={card.photoBadge}
                themeBgHex={card.themeBgHex}
                themeBgBottomHex={card.themeBgBottomHex}
                themeSurfaceHex={card.themeSurfaceHex}
                photoBadgeBgHex={card.photoBadgeBgHex}
                photoBadgeTextHex={card.photoBadgeTextHex}
                imageUrl={card.imageUrl}
                imageAlt={card.imageAlt}
                imagePosition={card.imagePosition}
                isSelected={selectedCardId === card.id}
                emptyPhotoHint=""
                onClick={() =>
                  setSelectedCardId((prev) => (prev === card.id ? null : card.id))
                }
                onCopyPromoCode={(code) =>
                  onNotify?.(`Promo code ${code} copied to clipboard.`, 'success')
                }
              />
            </div>
          ))}
        </div>
      </div>

      {/* Quiet Store Messaging Line (global shipping & 24/7 support, zero physical address) */}
      <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 px-1 text-[12px] text-slate-500 dark:text-slate-400">
        <span className="font-semibold text-slate-700 dark:text-slate-200">
          {STORE_MESSAGING_DEFAULTS.domain}
        </span>
        <span aria-hidden="true">·</span>
        <span>{STORE_MESSAGING_DEFAULTS.shippingLine}</span>
        <span aria-hidden="true">·</span>
        <span>{STORE_MESSAGING_DEFAULTS.supportLine}</span>
        <span aria-hidden="true">·</span>
        <span>Click any card to shop its featured items</span>
      </div>

      {/* Expanded Inline Panel: Real 4–6 Catalog Products for the Selected Card */}
      {activeSelection && (
        <div className="mt-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <span
                className="w-3 h-3 rounded-full shrink-0"
                style={{ backgroundColor: activeSelection.card.themeBgHex }}
                aria-hidden="true"
              />
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  {activeSelection.card.categoryLabel} — {activeSelection.matchedItems.length} Featured Products
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {STORE_MESSAGING_DEFAULTS.shippingLine} · {STORE_MESSAGING_DEFAULTS.supportLine}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {onBrowseCategory && !activeSelection.card.template.isCustom && (
                <button
                  type="button"
                  onClick={() => onBrowseCategory(activeSelection.card.template.categorySlug)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white cursor-pointer whitespace-nowrap"
                >
                  <span>View Category</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                aria-label="Close featured products tray"
                onClick={() => setSelectedCardId(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div
            className={`mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3 ${
              activeSelection.matchedItems.length <= 4
                ? 'lg:grid-cols-4'
                : activeSelection.matchedItems.length === 5
                ? 'lg:grid-cols-5'
                : 'lg:grid-cols-6'
            }`}
          >
            {activeSelection.matchedItems.map(({ product, id, href }) => {
              const title = getProductTitle(product);
              const imgUrl = getRealProductImage(product);
              const pricing = getProductPricing(product);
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
                      onProductClick(id);
                    }}
                    className="product-card-image-wrapper relative block w-full aspect-[4/3] bg-white border-b border-slate-100 overflow-hidden"
                  >
                    <RealProductThumb primarySrc={imgUrl} alt={title} />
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
                        onProductClick(id);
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
                            : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-[#14171D] hover:border-[#14171D] hover:text-white'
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
