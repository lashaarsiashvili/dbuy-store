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
} from 'lucide-react';
import { Product } from '../types';
import {
  CAMPAIGN_PRESETS,
  CampaignMediaOverrideMap,
  CampaignMediaSourceMode,
  CampaignPresetConfig,
  loadCampaignMediaOverrides,
  saveCampaignMediaOverrides,
} from '../data/campaignPresets';
import {
  computeBundlePricing,
  getProductPricing,
  getProductTitle,
  getRealProductImage,
  resolveCampaignProduct,
  sanitizeSafeImageUrl,
} from '../utils/collageTypes';

interface CampaignSpotlightSectionProps {
  /** Live read-only catalog products from StoreContext */
  products: Product[];
  /** Optional explicit initial preset ID or category override */
  initialPresetId?: string;
  /** Optional direct prop override for MEDIA_SOURCE_MODE */
  mediaSourceModeOverride?: CampaignMediaSourceMode;
  /** Optional direct prop override for CUSTOM_REPLACEMENT_IMAGE_URL */
  customReplacementImageUrlOverride?: string;
  /** Navigate to a specific product detail page */
  onProductClick: (productId: string) => void;
  /** Add a single product or bundle item to cart */
  onAddToCart: (product: Product, quantity?: number) => void;
  /** Open the cart drawer after adding the bundle */
  onOpenCart?: () => void;
  /** Browse the category collection */
  onBrowseCategory?: (categorySlug: string) => void;
  /** Optional toast callback */
  onNotify?: (message: string, type?: 'success' | 'info' | 'error') => void;
}

interface CompactCardImageProps {
  primarySrc: string;
  alt: string;
}

/**
 * Renders the ORIGINAL product image only.
 * If a remote R2 URL cannot be loaded in an isolated environment, attempts the
 * identical original filename under `/uploads/` (bundled read-only asset).
 * Never substitutes missing images with placeholders or stock photos.
 */
const OriginalProductImage: React.FC<CompactCardImageProps> = ({ primarySrc, alt }) => {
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
      <div className="w-full h-full flex items-center justify-center bg-slate-100 px-3 text-center">
        <span className="text-[11px] font-medium text-slate-600 line-clamp-3 leading-snug">
          {alt}
        </span>
      </div>
    );
  }

  const resolvedSrc = attempt === 'local' && localFallbackUrl ? localFallbackUrl : primarySrc;

  return (
    <img
      src={resolvedSrc}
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
      className="product-card-img w-full h-full object-contain p-2.5 transition-transform duration-300 ease-out group-hover:scale-105"
    />
  );
};

export const CampaignSpotlightSection: React.FC<CampaignSpotlightSectionProps> = ({
  products,
  initialPresetId,
  mediaSourceModeOverride,
  customReplacementImageUrlOverride,
  onProductClick,
  onAddToCart,
  onOpenCart,
  onBrowseCategory,
  onNotify,
}) => {
  const [activePresetId, setActivePresetId] = useState<string>(
    initialPresetId && CAMPAIGN_PRESETS.some((p) => p.id === initialPresetId)
      ? initialPresetId
      : CAMPAIGN_PRESETS[0].id
  );
  const [copiedCode, setCopiedCode] = useState(false);
  const [addedProductId, setAddedProductId] = useState<string | null>(null);
  const [bundleAdded, setBundleAdded] = useState(false);
  const [showMediaControls, setShowMediaControls] = useState(false);
  const [mediaOverrides, setMediaOverrides] = useState<CampaignMediaOverrideMap>(() =>
    loadCampaignMediaOverrides()
  );
  const [draftCustomUrl, setDraftCustomUrl] = useState('');
  const [centerImageError, setCenterImageError] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const preset: CampaignPresetConfig = useMemo(() => {
    return (
      CAMPAIGN_PRESETS.find((item) => item.id === activePresetId) || CAMPAIGN_PRESETS[0]
    );
  }, [activePresetId]);

  // Resolve exact 4–6 real items strictly from live read-only catalog
  const resolvedItems = useMemo(() => {
    const activeCatalog = products.filter((p) => p && (p as any).isActive !== false);
    const items = preset.productIds
      .map((id) => resolveCampaignProduct(id, activeCatalog))
      .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
    return items.slice(0, 6);
  }, [preset, products]);

  const bundle = useMemo(
    () => computeBundlePricing(resolvedItems.map((entry) => entry.product)),
    [resolvedItems]
  );

  // Determine effective MEDIA_SOURCE_MODE & CUSTOM_REPLACEMENT_IMAGE_URL
  const savedOverride = mediaOverrides[preset.id];
  const effectiveMediaMode: CampaignMediaSourceMode =
    mediaSourceModeOverride || savedOverride?.mode || preset.mediaSourceMode;

  const effectiveCustomUrl = sanitizeSafeImageUrl(
    customReplacementImageUrlOverride ??
      savedOverride?.customUrl ??
      preset.customReplacementImageUrl ??
      ''
  );

  const isCustomMediaMode =
    effectiveMediaMode === 'USER_REPLACED_IMAGE' ||
    effectiveMediaMode === 'STATIC_OVERRIDE';

  const persistOverride = (mode: CampaignMediaSourceMode, customUrl: string) => {
    const next: CampaignMediaOverrideMap = {
      ...mediaOverrides,
      [preset.id]: { mode, customUrl },
    };
    setMediaOverrides(next);
    saveCampaignMediaOverrides(next);
    setCenterImageError(false);
  };

  const handleSelectPreset = (presetId: string) => {
    setActivePresetId(presetId);
    setCopiedCode(false);
    setBundleAdded(false);
    setCenterImageError(false);
    const existing = mediaOverrides[presetId];
    setDraftCustomUrl(existing?.customUrl || '');
  };

  const handleCopyCode = async () => {
    const code = preset.promoCode.trim().toUpperCase();
    try {
      await navigator.clipboard?.writeText(code);
      setCopiedCode(true);
      onNotify?.(`Promo code ${code} copied to clipboard.`, 'success');
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      onNotify?.(`Use code ${code} at checkout.`, 'info');
    }
  };

  const handleShopBundle = () => {
    if (resolvedItems.length === 0) {
      onBrowseCategory?.(preset.categorySlug);
      return;
    }
    resolvedItems.forEach(({ product }) => {
      onAddToCart(product, 1);
    });
    setBundleAdded(true);
    onNotify?.(
      `Added ${resolvedItems.length} ${preset.selectedCategory} items to cart. Use ${preset.promoCode} at checkout.`,
      'success'
    );
    window.setTimeout(() => setBundleAdded(false), 2000);
    onOpenCart?.();
  };

  const handleQuickAddItem = (e: React.MouseEvent, product: Product) => {
    e.preventDefault();
    e.stopPropagation();
    const id = String(product.id);
    onAddToCart(product, 1);
    setAddedProductId(id);
    window.setTimeout(() => {
      setAddedProductId((prev) => (prev === id ? null : prev));
    }, 1500);
  };

  const handleProductLinkClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    productId: string
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    onProductClick(productId);
  };

  const handleLocalFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (dataUrl) {
        setDraftCustomUrl(dataUrl);
        persistOverride('USER_REPLACED_IMAGE', dataUrl);
        onNotify?.('Local preview image applied to center slot only.', 'info');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleApplyCustomUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = sanitizeSafeImageUrl(draftCustomUrl);
    if (!clean) {
      onNotify?.('Enter a valid https://, /path, or image file URL.', 'error');
      return;
    }
    const targetMode =
      effectiveMediaMode === 'STATIC_OVERRIDE' ? 'STATIC_OVERRIDE' : 'USER_REPLACED_IMAGE';
    persistOverride(targetMode, clean);
  };

  const handleResetMedia = () => {
    const next = { ...mediaOverrides };
    delete next[preset.id];
    setMediaOverrides(next);
    saveCampaignMediaOverrides(next);
    setDraftCustomUrl('');
    setCenterImageError(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  if (resolvedItems.length === 0) {
    return null;
  }

  return (
    <section
      aria-label={`${preset.selectedCategory} Curated Campaign`}
      className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8"
    >
      {/* Clean Header & Category Edit Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-4">
        <div className="space-y-0.5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Curated Bundles · Global Tracked Shipping
          </p>
          <h2
            className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white"
            style={{ textWrap: 'balance' }}
          >
            {preset.selectedCategory} Edit
          </h2>
        </div>

        {/* Interactive segmented category selector */}
        <div
          role="tablist"
          aria-label="Campaign category edits"
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/75 dark:bg-slate-800/80 self-start sm:self-auto overflow-x-auto max-w-full no-scrollbar"
        >
          {CAMPAIGN_PRESETS.map((item) => {
            const isActive = item.id === preset.id;
            return (
              <button
                key={item.id}
                role="tab"
                type="button"
                aria-selected={isActive}
                onClick={() => handleSelectPreset(item.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {item.selectedCategory}
              </button>
            );
          })}
        </div>
      </div>

      {/* 3-Column Desktop Layout: Left Ad Panel | Center Lifestyle Collage | Right 4–6 Product Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(290px,31%)_minmax(280px,31%)_minmax(340px,38%)] gap-4 items-stretch">
        {/* LEFT COLUMN — High-Conversion Ad Panel (Deep Crimson → Obsidian) */}
        <div
          className="relative overflow-hidden rounded-2xl border border-red-950/60 p-6 sm:p-7 flex flex-col justify-between text-white shadow-xl"
          style={{
            background:
              'radial-gradient(circle at 18% 12%, rgba(185, 28, 45, 0.42) 0%, rgba(110, 12, 27, 0.16) 44%, transparent 72%), linear-gradient(158deg, #610a18 0%, #3a0711 36%, #14080d 72%, #090b12 100%)',
          }}
        >
          {/* Subtle top editorial hairline sheen */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-red-300/35 to-transparent"
          />

          <div className="relative z-10 space-y-5">
            {/* Top micro-pill */}
            <div className="inline-flex items-center rounded-full border border-white/15 bg-white/[0.09] px-3 py-1 text-[11px] font-semibold tracking-wide text-red-50 whitespace-nowrap max-w-full truncate">
              CODE: {preset.promoCode} &bull; {preset.selectedCategory.toUpperCase()} EDIT
            </div>

            {/* Benefit-driven headline (max 6–8 words) */}
            <h3
              className="font-bold tracking-tight text-white leading-[1.12]"
              style={{
                fontSize: 'clamp(1.65rem, 2.3vw, 2.25rem)',
                fontFamily: "'Plus Jakarta Sans', 'Noto Sans Georgian', sans-serif",
                textWrap: 'balance',
              }}
            >
              {preset.categoryHookHeadline}
            </h3>

            {/* Crisp 2-line persuasion copy */}
            <p className="text-[13.5px] sm:text-sm leading-relaxed text-red-50/85 max-w-[36ch]">
              {preset.persuasionCopy}
            </p>
          </div>

          {/* High-contrast Offer Callout Block + CTAs */}
          <div className="relative z-10 mt-7 space-y-4">
            <div className="rounded-xl border border-white/15 bg-black/40 p-4 space-y-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[11px] font-medium text-red-100/80">
                  Complete {resolvedItems.length}-piece set
                </span>
                {bundle.combinedDiscountPercent > 0 && (
                  <span className="text-[11px] font-bold text-amber-300 tabular-nums whitespace-nowrap">
                    Save ${bundle.totalSavings.toFixed(2)} ({bundle.combinedDiscountPercent}% off)
                  </span>
                )}
              </div>

              <div className="flex items-baseline gap-2.5">
                <span className="text-3xl font-extrabold tracking-tight text-white tabular-nums">
                  ${bundle.totalPrice.toFixed(2)}
                </span>
                {bundle.totalSavings > 0 && (
                  <span className="text-sm font-medium text-red-100/55 line-through tabular-nums">
                    ${bundle.totalOriginalPrice.toFixed(2)}
                  </span>
                )}
              </div>

              <p className="pt-2 border-t border-white/10 text-[11.5px] font-medium text-red-50/80">
                24/7 Support &bull; Tracked Global Shipping
              </p>
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={handleShopBundle}
                className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-white hover:bg-red-50 active:scale-[0.99] px-5 py-3 text-sm font-bold text-[#14070b] shadow-lg transition-all duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#14080d]"
              >
                {bundleAdded ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-700" />
                    <span>Bundle Added to Cart</span>
                  </>
                ) : (
                  <>
                    <span>{preset.ctaLabel}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleCopyCode}
                className="w-full py-1.5 inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-red-100/90 hover:text-white underline underline-offset-4 decoration-white/30 hover:decoration-white transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 rounded-lg"
              >
                {copiedCode ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-300" />
                    <span>Copied {preset.promoCode}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy {preset.promoCode}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* CENTER COLUMN — Swappable Human Lifestyle Collage */}
        <div className="relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 min-h-[420px] sm:min-h-[480px] lg:min-h-0 h-full shadow-lg">
          {isCustomMediaMode ? (
            effectiveCustomUrl && !centerImageError ? (
              /* USER_REPLACED_IMAGE or STATIC_OVERRIDE: Render verbatim with zero alterations or overlays */
              <img
                key={effectiveCustomUrl}
                src={effectiveCustomUrl}
                alt={`${preset.selectedCategory} campaign visual`}
                referrerPolicy="no-referrer"
                onError={() => setCenterImageError(true)}
                className="absolute inset-0 w-full h-full object-cover"
              />
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center bg-slate-100 dark:bg-slate-900">
                <ImageIcon className="w-8 h-8 text-slate-400 mb-3" />
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {centerImageError
                    ? 'Could not load replacement image'
                    : 'No replacement image set'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-[26ch]">
                  Use the media controls below to paste a URL or preview a local file.
                </p>
                <button
                  type="button"
                  onClick={() => setShowMediaControls(true)}
                  className="mt-4 px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold cursor-pointer hover:opacity-90 transition-opacity"
                >
                  Open Media Slot
                </button>
              </div>
            )
          ) : (
            /* AI_GENERATED: Candid 35mm/50mm natural-light editorial photography */
            <img
              key={preset.aiEditorialImage}
              src={preset.aiEditorialImage}
              alt={preset.aiEditorialAlt}
              referrerPolicy="no-referrer"
              className={`absolute inset-0 w-full h-full object-cover ${
                preset.aiImagePosition || 'object-center'
              }`}
            />
          )}
        </div>

        {/* RIGHT COLUMN — Exact 4–6 Real Selected Product Cards */}
        <div
          className={`grid gap-3 h-full ${
            resolvedItems.length <= 4
              ? 'grid-cols-2 grid-rows-2'
              : 'grid-cols-2 sm:grid-cols-2 grid-rows-3'
          }`}
        >
          {resolvedItems.map(({ product, id, href }) => {
            const title = getProductTitle(product);
            const imgUrl = getRealProductImage(product);
            const pricing = getProductPricing(product);
            const isAdded = addedProductId === id;

            return (
              <div
                key={id}
                className="group relative flex flex-col justify-between rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-sm hover:shadow-md transition-all duration-200 hover:-translate-y-0.5"
              >
                {/* Pure white illuminated showcase for original product image */}
                <a
                  href={href}
                  onClick={(e) => handleProductLinkClick(e, id)}
                  data-product-id={id}
                  aria-label={`View ${title}`}
                  className="product-card-image-wrapper relative block w-full aspect-[4/3] bg-white overflow-hidden border-b border-slate-100 shrink-0"
                >
                  <OriginalProductImage primarySrc={imgUrl} alt={title} />

                  {pricing.discountPercent > 0 && (
                    <span className="absolute top-2 left-2 rounded-md bg-[#b91c1c] px-1.5 py-0.5 text-[10px] font-bold text-white shadow-sm tabular-nums">
                      -{pricing.discountPercent}%
                    </span>
                  )}
                </a>

                {/* Card Copy & Quick Actions */}
                <div className="flex flex-col justify-between flex-1 p-3 gap-2">
                  <a
                    href={href}
                    onClick={(e) => handleProductLinkClick(e, id)}
                    className="text-xs font-semibold leading-snug text-slate-900 dark:text-slate-100 line-clamp-2 hover:text-[#9f1239] dark:hover:text-red-300 transition-colors no-underline"
                  >
                    {title}
                  </a>

                  <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100 dark:border-slate-800 mt-auto">
                    <div className="flex items-baseline gap-1.5 min-w-0">
                      <span className="text-[13px] font-bold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                        ${pricing.price.toFixed(2)}
                      </span>
                      {pricing.originalPrice && (
                        <span className="text-[10.5px] text-slate-400 dark:text-slate-400 line-through tabular-nums whitespace-nowrap hidden sm:inline">
                          ${pricing.originalPrice.toFixed(2)}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={(e) => handleQuickAddItem(e, product)}
                      aria-label={`Add ${title} to cart`}
                      className={`inline-flex items-center justify-center w-8 h-8 rounded-lg border text-xs font-semibold transition-all duration-150 shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b91c1c] ${
                        isAdded
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-[#8B0D1F] hover:border-[#8B0D1F] hover:text-white'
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

      {/* Subtle collapsible local-preview Media Slot control row */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-slate-500 dark:text-slate-400">
        <span>
          {resolvedItems.length} real {preset.selectedCategory} items &middot; Prices reflect live catalog
        </span>

        <div className="flex items-center gap-4">
          {onBrowseCategory && (
            <button
              type="button"
              onClick={() => onBrowseCategory(preset.categorySlug)}
              className="font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              Browse {preset.selectedCategory}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowMediaControls((prev) => !prev)}
            className="inline-flex items-center gap-1.5 font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{showMediaControls ? 'Hide Media Slot' : 'Swap Center Image'}</span>
          </button>
        </div>
      </div>

      {showMediaControls && (
        <div className="mt-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                Center Media Slot Mode
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Local preview override only — never modifies live catalog or production storage.
              </p>
            </div>

            <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 self-start sm:self-auto">
              {(
                [
                  { id: 'AI_GENERATED', label: 'AI Editorial' },
                  { id: 'USER_REPLACED_IMAGE', label: 'User Image' },
                  { id: 'STATIC_OVERRIDE', label: 'Static Override' },
                ] as { id: CampaignMediaSourceMode; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => persistOverride(opt.id, effectiveCustomUrl || draftCustomUrl)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    effectiveMediaMode === opt.id
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleApplyCustomUrl} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={draftCustomUrl}
              onChange={(e) => setDraftCustomUrl(e.target.value)}
              placeholder="Paste custom image URL (https://... or /uploads/...)"
              className="flex-1 min-w-0 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#8B0D1F]"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 transition-opacity whitespace-nowrap cursor-pointer"
            >
              Apply URL
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleLocalFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload File</span>
            </button>
            {savedOverride && (
              <button
                type="button"
                onClick={handleResetMedia}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            )}
          </form>
        </div>
      )}
    </section>
  );
};
