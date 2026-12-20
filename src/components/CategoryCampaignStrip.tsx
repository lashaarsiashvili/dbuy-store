import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Image as ImageIcon,
  RotateCcw,
  ShoppingBag,
  SlidersHorizontal,
  Upload,
  X,
} from 'lucide-react';
import { Product } from '../types';
import {
  CATEGORY_CAMPAIGN_STRIP_CARDS,
  CATEGORY_CAMPAIGN_STRIP_META,
  CategoryCampaignCardConfig,
  StripSlotOverrideMap,
  loadStripSlotOverrides,
  saveStripSlotOverrides,
} from '../data/categoryCampaignStrip';
import {
  getProductPricing,
  getProductTitle,
  getRealProductImage,
  resolveCampaignProduct,
  sanitizeSafeImageUrl,
} from '../utils/collageTypes';

interface CategoryCampaignStripProps {
  /** Read-only catalog products from StoreContext */
  products: Product[];
  /** Navigate to a specific product detail page */
  onProductClick: (productId: string) => void;
  /** Add an item to cart */
  onAddToCart: (product: Product, quantity?: number) => void;
  /** Optional navigation to category listing */
  onBrowseCategory?: (categorySlug: string) => void;
  /** Optional toast callback */
  onNotify?: (message: string, type?: 'success' | 'info' | 'error') => void;
}

interface RealProductThumbProps {
  primarySrc: string;
  alt: string;
}

/**
 * Displays ONLY the original product photo from the catalog.
 * If a remote R2 URL cannot load inside an isolated preview, tries the identical
 * filename under `/uploads/` before showing a clean typographic text fallback.
 * Never replaces missing images with stock photos or invented graphics.
 */
const RealProductThumb: React.FC<RealProductThumbProps> = ({ primarySrc, alt }) => {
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
  onProductClick,
  onAddToCart,
  onBrowseCategory,
  onNotify,
}) => {
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [showSlotManager, setShowSlotManager] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [addedProductId, setAddedProductId] = useState<string | null>(null);
  const [slotOverrides, setSlotOverrides] = useState<StripSlotOverrideMap>(() =>
    loadStripSlotOverrides()
  );
  const [urlDrafts, setUrlDrafts] = useState<Record<string, string>>({});
  const [imageErrors, setImageErrors] = useState<Record<string, boolean>>({});
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  // Resolve real catalog products for each of the 4 cards (read-only lookup)
  const resolvedCards = useMemo(() => {
    const activeCatalog = products.filter((p) => p && (p as any).isActive !== false);
    return CATEGORY_CAMPAIGN_STRIP_CARDS.map((card) => {
      const matchedItems = card.productIds
        .map((id) => resolveCampaignProduct(id, activeCatalog))
        .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry))
        .slice(0, 6);
      return { card, matchedItems };
    });
  }, [products]);

  const activeSelection = useMemo(
    () => resolvedCards.find((entry) => entry.card.id === selectedCardId) || null,
    [resolvedCards, selectedCardId]
  );

  const getEffectiveImage = (card: CategoryCampaignCardConfig) => {
    const override = slotOverrides[card.id];
    const customUrl = override?.customUrl ? sanitizeSafeImageUrl(override.customUrl) : '';
    const hasOverride =
      override?.mode === 'USER_UPLOADED_OVERRIDE' && Boolean(customUrl);
    return {
      mode: hasOverride ? ('USER_UPLOADED_OVERRIDE' as const) : ('AI_GENERATED' as const),
      src: hasOverride ? customUrl : card.generatedImage,
      fileName: hasOverride ? override?.fileName : undefined,
      hasError: Boolean(imageErrors[card.id]),
    };
  };

  const handleCopyCode = async (e: React.MouseEvent, code: string) => {
    e.stopPropagation();
    const normalized = code.trim().toUpperCase();
    try {
      await navigator.clipboard?.writeText(normalized);
      setCopiedCode(true);
      onNotify?.(`Promo code ${normalized} copied to clipboard.`, 'success');
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      onNotify?.(`Use code ${normalized} at checkout.`, 'info');
    }
  };

  const handleCardToggle = (cardId: string) => {
    setSelectedCardId((prev) => (prev === cardId ? null : cardId));
  };

  const handleCardKeyDown = (e: React.KeyboardEvent, cardId: string) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleCardToggle(cardId);
    }
  };

  const handleUploadSlotPhoto = (
    cardId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      const next: StripSlotOverrideMap = {
        ...slotOverrides,
        [cardId]: {
          mode: 'USER_UPLOADED_OVERRIDE',
          customUrl: dataUrl,
          fileName: file.name,
          updatedAt: new Date().toISOString(),
        },
      };
      setSlotOverrides(next);
      saveStripSlotOverrides(next);
      setImageErrors((prev) => ({ ...prev, [cardId]: false }));
      onNotify?.(`Replaced card image slot with "${file.name}" (local preview only).`, 'success');
    };
    reader.readAsDataURL(file);
  };

  const handleApplySlotUrl = (cardId: string, e: React.FormEvent) => {
    e.preventDefault();
    const clean = sanitizeSafeImageUrl(urlDrafts[cardId] || '');
    if (!clean) {
      onNotify?.('Enter a valid https://, /uploads/..., or image URL.', 'error');
      return;
    }
    const next: StripSlotOverrideMap = {
      ...slotOverrides,
      [cardId]: {
        mode: 'USER_UPLOADED_OVERRIDE',
        customUrl: clean,
        updatedAt: new Date().toISOString(),
      },
    };
    setSlotOverrides(next);
    saveStripSlotOverrides(next);
    setImageErrors((prev) => ({ ...prev, [cardId]: false }));
    onNotify?.('Custom image URL applied to local preview slot.', 'success');
  };

  const handleResetSlot = (cardId: string) => {
    const next = { ...slotOverrides };
    delete next[cardId];
    setSlotOverrides(next);
    saveStripSlotOverrides(next);
    setUrlDrafts((prev) => ({ ...prev, [cardId]: '' }));
    setImageErrors((prev) => ({ ...prev, [cardId]: false }));
    const input = fileInputRefs.current[cardId];
    if (input) input.value = '';
    onNotify?.('Card image reset to generated editorial photo.', 'info');
  };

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

  return (
    <section
      aria-label="DBUY Store Category Campaigns"
      data-campaign-strip-id={CATEGORY_CAMPAIGN_STRIP_META.id}
      data-slot-override-note={CATEGORY_CAMPAIGN_STRIP_META.slotOverrideNote}
      className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8"
    >
      {/* 16:9 Horizontal Strip of 4 Side-by-Side Rounded Vertical Category Campaign Cards */}
      <div
        className="w-full rounded-[24px] sm:rounded-[28px] p-3.5 sm:p-4 lg:p-5 shadow-2xl lg:aspect-[16/9] flex flex-col"
        style={{
          fontFamily: "'Plus Jakarta Sans', 'Noto Sans Georgian', sans-serif",
          background:
            'linear-gradient(90deg, #3D070C 0%, #4A140E 30%, #0E1726 66%, #052216 100%)',
        }}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 lg:gap-4 flex-1 min-h-0 h-full">
          {resolvedCards.map(({ card, matchedItems }) => {
            const media = getEffectiveImage(card);
            const isSelected = selectedCardId === card.id;
            const isPromoBadge = Boolean(card.copyPromoCode);

            return (
              <article
                key={card.id}
                role="button"
                tabIndex={0}
                aria-expanded={isSelected}
                aria-label={`${card.categoryLabel}: ${card.headlineLine1} ${card.headlineLine2}. Click to inspect ${matchedItems.length} featured products.`}
                data-card-id={card.id}
                data-media-source-mode={media.mode}
                data-slot-override-note={card.slotOverrideNote}
                onClick={() => handleCardToggle(card.id)}
                onKeyDown={(e) => handleCardKeyDown(e, card.id)}
                style={{
                  background: `linear-gradient(180deg, ${card.themeBgHex} 0%, ${card.themeBgBottomHex} 100%)`,
                }}
                className={`group relative rounded-[20px] overflow-hidden flex flex-col h-full cursor-pointer transition-transform duration-200 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F7F8F9] focus-visible:ring-offset-2 focus-visible:ring-offset-[#111317] ${
                  isSelected ? 'ring-2 ring-[#F7F8F9]/90' : 'ring-1 ring-[#FFFFFF]/10'
                }`}
              >
                {/* Top Half: Rich category-matched color block with crisp white typography */}
                <div className="flex flex-col justify-between px-5 pt-5 pb-3.5 sm:px-5 sm:pt-5 sm:pb-4 lg:h-[42%] shrink-0">
                  <div className="space-y-2">
                    {/* Small uppercase category label */}
                    <p className="text-[11px] font-medium uppercase tracking-[0.06em] text-[#FFFFFF]/88 leading-none">
                      {card.categoryLabel}
                    </p>

                    {/* Bold 2-line hook headline */}
                    <h2
                      className="text-[24px] sm:text-[25px] lg:text-[22px] xl:text-[27px] font-extrabold tracking-[-0.03em] leading-[1.08] text-[#FFFFFF]"
                      style={{ textWrap: 'balance' }}
                    >
                      <span className="block">{card.headlineLine1}</span>
                      <span className="block">{card.headlineLine2}</span>
                    </h2>

                    {/* Short 1–2 line benefit/promo subtitle (worldwide shipping, zero physical address) */}
                    <p className="text-[13px] lg:text-[12px] xl:text-[13.5px] leading-[1.38] text-[#FFFFFF]/86 line-clamp-2 pt-0.5">
                      {card.subtitle}
                    </p>
                  </div>

                  {/* Single compact frosted pill badge matching reference */}
                  <div className="pt-3 flex items-center">
                    {isPromoBadge ? (
                      <button
                        type="button"
                        onClick={(e) => handleCopyCode(e, card.copyPromoCode!)}
                        className="inline-flex items-center gap-1.5 rounded-[8px] bg-[#FFFFFF]/22 hover:bg-[#FFFFFF]/30 px-2.5 py-1 text-[11px] font-medium tracking-[0.01em] text-[#FFFFFF] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                      >
                        {copiedCode ? (
                          <>
                            <Check className="w-3 h-3 text-[#DCF5E7]" />
                            <span>Copied {card.copyPromoCode}</span>
                          </>
                        ) : (
                          <>
                            <span>{card.topBadge}</span>
                            <Copy className="w-2.5 h-2.5 text-[#FFFFFF]/75" />
                          </>
                        )}
                      </button>
                    ) : (
                      <span className="inline-flex items-center rounded-[8px] bg-[#FFFFFF]/20 px-2.5 py-1 text-[11px] font-medium tracking-[0.01em] text-[#FFFFFF] whitespace-nowrap shrink-0">
                        {card.topBadge}
                      </span>
                    )}
                  </div>
                </div>

                {/* Bottom Half: Single inset rounded-frame candid lifestyle photograph + top-left pastel corner pill */}
                <div className="px-2.5 pb-2.5 pt-0.5 flex-1 min-h-[265px] sm:min-h-[285px] lg:min-h-0 flex">
                  <div
                    className="relative w-full h-full rounded-[16px] overflow-hidden"
                    style={{ backgroundColor: card.themeSurfaceHex }}
                  >
                    {!media.hasError ? (
                      <img
                        key={media.src}
                        src={media.src}
                        alt={
                          media.mode === 'USER_UPLOADED_OVERRIDE'
                            ? `${card.categoryLabel} user-uploaded campaign image`
                            : card.generatedAlt
                        }
                        referrerPolicy="no-referrer"
                        draggable={false}
                        onError={() =>
                          setImageErrors((prev) => ({ ...prev, [card.id]: true }))
                        }
                        className={`w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03] ${
                          media.mode === 'USER_UPLOADED_OVERRIDE'
                            ? 'object-center'
                            : card.imagePosition
                        }`}
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center text-[#FFFFFF]/80">
                        <ImageIcon className="w-7 h-7 mb-2 opacity-70" />
                        <p className="text-xs font-medium">
                          Image unavailable — use Edit Image Slots to swap or reset.
                        </p>
                      </div>
                    )}

                    {/* Exactly ONE small top-left corner pill badge tinted to the card theme */}
                    <span
                      style={{
                        backgroundColor: card.photoBadgeBgHex,
                        color: card.photoBadgeTextHex,
                      }}
                      className="absolute top-3 left-3 inline-flex items-center rounded-[7px] px-2.5 py-1 text-[11px] font-semibold tracking-[-0.01em] whitespace-nowrap shadow-sm"
                    >
                      {card.photoBadge}
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {/* Subtle utility bar placed cleanly OUTSIDE the 16:9 strip frame */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 px-1 text-[12px] text-slate-500 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold text-slate-700 dark:text-slate-200">
            {CATEGORY_CAMPAIGN_STRIP_META.domain}
          </span>
          <span aria-hidden="true">·</span>
          <span>{CATEGORY_CAMPAIGN_STRIP_META.shippingScope}</span>
          <span aria-hidden="true">·</span>
          <span>{CATEGORY_CAMPAIGN_STRIP_META.supportLabel}</span>
          <span aria-hidden="true">·</span>
          <span>Click any card to shop its featured items</span>
        </div>

        <button
          type="button"
          onClick={() => setShowSlotManager((prev) => !prev)}
          className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200 hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>{showSlotManager ? 'Hide Image Slots' : 'Edit Image Slots'}</span>
        </button>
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
                  Live read-only catalog items · Code {CATEGORY_CAMPAIGN_STRIP_META.promoCode} active at checkout
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {onBrowseCategory && (
                <button
                  type="button"
                  onClick={() => onBrowseCategory(activeSelection.card.categorySlug)}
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
                      <span className="absolute top-2 left-2 rounded-md bg-[#991B1B] px-1.5 py-0.5 text-[10px] font-bold text-[#FFFFFF] tabular-nums">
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
                            ? 'bg-[#15803D] border-[#15803D] text-[#FFFFFF]'
                            : 'bg-slate-50 dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-[#14171D] hover:border-[#14171D] hover:text-[#FFFFFF]'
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

      {/* Local Image Slot Override Panel (strictly localStorage preview state — never touches D1/R2) */}
      {showSlotManager && (
        <div className="mt-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Campaign Card Image Slot Overrides
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-3xl leading-relaxed">
                {CATEGORY_CAMPAIGN_STRIP_META.slotOverrideNote}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowSlotManager(false)}
              className="self-end sm:self-start p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Close slot override panel"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {CATEGORY_CAMPAIGN_STRIP_CARDS.map((card) => {
              const media = getEffectiveImage(card);
              const isOverridden = media.mode === 'USER_UPLOADED_OVERRIDE';
              return (
                <div
                  key={card.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: card.themeBgHex }}
                        aria-hidden="true"
                      />
                      <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {card.categoryLabel}
                      </span>
                    </div>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {isOverridden ? 'User Upload Override' : 'Generated Editorial'}
                    </span>
                  </div>

                  <form
                    onSubmit={(e) => handleApplySlotUrl(card.id, e)}
                    className="flex items-center gap-2"
                  >
                    <input
                      type="text"
                      value={urlDrafts[card.id] ?? ''}
                      onChange={(e) =>
                        setUrlDrafts((prev) => ({ ...prev, [card.id]: e.target.value }))
                      }
                      placeholder="Paste custom image URL (https:// or /uploads/...)"
                      className="flex-1 min-w-0 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-500"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-lg bg-[#14171D] text-[#FFFFFF] text-xs font-semibold hover:opacity-90 cursor-pointer whitespace-nowrap"
                    >
                      Apply
                    </button>
                  </form>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <input
                        ref={(el) => {
                          fileInputRefs.current[card.id] = el;
                        }}
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleUploadSlotPhoto(card.id, e)}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRefs.current[card.id]?.click()}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>Upload Photo</span>
                      </button>

                      {isOverridden && (
                        <button
                          type="button"
                          onClick={() => handleResetSlot(card.id)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Reset</span>
                        </button>
                      )}
                    </div>

                    {media.fileName && (
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[140px]">
                        {media.fileName}
                      </span>
                    )}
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
