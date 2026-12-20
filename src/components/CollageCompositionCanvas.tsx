import React, { useEffect, useState } from 'react';
import { ArrowRight, Check, Copy, Layers, Tag, Timer } from 'lucide-react';
import { Product } from '../types';
import {
  CollageCardLayout,
  CollageLayoutStyle,
  CoverPaletteId,
  computeBundlePricing,
  getPaletteOption,
  getProductPricing,
  getProductTitle,
  getRealProductImage,
  normalizeCollageStyle,
  resolveCampaignProduct,
  sanitizeSafeImageUrl,
} from '../utils/collageTypes';

interface CollageCompositionCanvasProps {
  layoutStyle: CollageLayoutStyle | string;
  heroTitle: string;
  heroSubtitle: string;
  promoBadge?: string;
  promoTitle?: string;
  promoCode?: string;
  ctaText?: string;
  spotlightTitle?: string;
  coverImageUrl?: string;
  coverPalette?: CoverPaletteId | string;
  endsAt?: string;
  cards?: CollageCardLayout[];
  products: Product[];
  previewMode?: 'desktop' | 'mobile';
  openLinksInNewTab?: boolean;
  onProductClick?: (productId: string, href: string, product: Product) => void;
  onCtaClick?: () => void;
}

interface ResolvedSlot {
  product: Product;
  productId: string;
  href: string;
  card: CollageCardLayout | null;
  imageUrl: string;
  title: string;
  pricing: ReturnType<typeof getProductPricing>;
  badgeLabel: string;
}

function resolveSlots(
  products: Product[],
  cards: CollageCardLayout[] | undefined
): ResolvedSlot[] {
  const safeCards = Array.isArray(cards) ? cards : [];
  const slots: ResolvedSlot[] = [];
  const used = new Set<string>();

  for (const c of safeCards) {
    const resolved = resolveCampaignProduct(c.productId, products);
    if (!resolved || used.has(resolved.id)) continue;
    used.add(resolved.id);
    const pricing = getProductPricing(resolved.product);
    const badgeLabel =
      c.badgeText?.trim() ||
      (pricing.discountPercent > 0 ? `-${pricing.discountPercent}%` : '');
    slots.push({
      product: resolved.product,
      productId: resolved.id,
      href: resolved.href,
      card: c,
      imageUrl: getRealProductImage(resolved.product),
      title: c.cardTitle?.trim() || getProductTitle(resolved.product),
      pricing,
      badgeLabel,
    });
  }

  for (const prod of products) {
    const resolved = resolveCampaignProduct(prod?.id, [prod]);
    if (!resolved || used.has(resolved.id)) continue;
    used.add(resolved.id);
    const pricing = getProductPricing(resolved.product);
    slots.push({
      product: resolved.product,
      productId: resolved.id,
      href: resolved.href,
      card: null,
      imageUrl: getRealProductImage(resolved.product),
      title: getProductTitle(resolved.product),
      pricing,
      badgeLabel: pricing.discountPercent > 0 ? `-${pricing.discountPercent}%` : '',
    });
  }

  return slots.slice(0, 6);
}

const ProductThumb: React.FC<{
  src: string;
  alt: string;
  className?: string;
}> = ({ src, alt, className = '' }) => {
  if (!src) {
    return (
      <div
        className={`flex items-center justify-center bg-slate-900 text-slate-300 text-[11px] font-medium px-2 text-center ${className}`}
      >
        <span className="line-clamp-2">{alt}</span>
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      className={className}
      loading="lazy"
      draggable={false}
    />
  );
};

function formatCountdown(targetIso: string): string | null {
  const ts = Date.parse(targetIso);
  if (!Number.isFinite(ts)) return null;
  const diff = ts - Date.now();
  if (diff <= 0) return null;
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return days > 0
    ? `${days}d ${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
    : `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

export const CollageCompositionCanvas: React.FC<CollageCompositionCanvasProps> = ({
  layoutStyle,
  heroTitle,
  heroSubtitle,
  promoBadge,
  promoTitle,
  promoCode = 'DBUY10',
  ctaText = 'Shop All Deals',
  spotlightTitle,
  coverImageUrl,
  coverPalette = 'crimson-navy',
  endsAt,
  cards,
  products,
  previewMode = 'desktop',
  openLinksInNewTab = false,
  onProductClick,
  onCtaClick,
}) => {
  const [copied, setCopied] = useState(false);
  const [countdownLabel, setCountdownLabel] = useState<string | null>(() =>
    endsAt ? formatCountdown(endsAt) : null
  );

  useEffect(() => {
    if (!endsAt) {
      setCountdownLabel(null);
      return;
    }
    const tick = () => setCountdownLabel(formatCountdown(endsAt));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [endsAt]);

  const style = normalizeCollageStyle(layoutStyle);
  const palette = getPaletteOption(coverPalette);
  const safeCoverUrl = sanitizeSafeImageUrl(coverImageUrl);
  const slots = resolveSlots(products, cards);
  const bundle = computeBundlePricing(slots.map((s) => s.product));
  const isMobile = previewMode === 'mobile';

  const handleCopyCode = async () => {
    const code = (promoCode || 'DBUY10').trim().toUpperCase();
    try {
      await navigator.clipboard?.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  /**
   * Standard SPA link click handler:
   * - Preserves native browser behavior for middle-click, Ctrl/Cmd+click, Shift+click, Alt+click,
   *   and when `openLinksInNewTab` is true (Admin Preview verification).
   * - Otherwise triggers SPA navigation using exact `slot.productId` (string).
   */
  const handleProductAnchorClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    slot: ResolvedSlot
  ) => {
    if (openLinksInNewTab) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    if (onProductClick) {
      e.preventDefault();
      onProductClick(slot.productId, slot.href, slot.product);
    }
  };

  if (slots.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-700 bg-[#0b101d] px-6 py-12 text-center">
        <Layers className="w-7 h-7 text-slate-500 mx-auto mb-3" />
        <p className="text-sm font-medium text-slate-300">
          Select 2–6 real products from the catalog to preview this campaign.
        </p>
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border ${palette.borderClass} ${palette.panelBgClass} text-white shadow-2xl ${
        isMobile ? 'max-w-[390px] mx-auto' : 'w-full'
      }`}
    >
      {/* Optional Campaign Cover Backdrop (always pointer-events-none so links stay 100% clickable) */}
      {safeCoverUrl && (
        <>
          <img
            src={safeCoverUrl}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="pointer-events-none select-none absolute inset-0 h-full w-full object-cover opacity-55"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#060913]/92 via-[#060913]/72 to-[#060913]/50"
          />
        </>
      )}

      {/* Ambient studio lighting — strictly pointer-events-none */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute -top-24 -right-20 h-72 w-72 rounded-full ${palette.glowClass} blur-3xl`}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-cyan-500/10 blur-3xl"
      />

      {/* Shared Top Promo Meta Strip */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-black/25 backdrop-blur-sm px-4 sm:px-6 py-3 text-xs">
        <div className="flex flex-wrap items-center gap-2 min-w-0 text-slate-200">
          <span className={`font-semibold ${palette.accentTextClass} whitespace-nowrap`}>
            {promoBadge || 'Featured Selection'}
          </span>
          <span aria-hidden="true" className="text-slate-500">·</span>
          <span className="truncate text-slate-200">
            {spotlightTitle || `${slots.length} Curated Items`}
          </span>
          {countdownLabel && (
            <>
              <span aria-hidden="true" className="text-slate-500 hidden sm:inline">·</span>
              <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-amber-300 tabular-nums whitespace-nowrap">
                <Timer className="w-3 h-3" />
                {countdownLabel}
              </span>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={handleCopyCode}
          className="relative z-20 pointer-events-auto inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-black/35 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/15 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Tag className={`w-3 h-3 ${palette.accentTextClass}`} />
          <span className="font-mono tracking-wide">{(promoCode || 'DBUY10').toUpperCase()}</span>
          {copied ? (
            <Check className="w-3 h-3 text-emerald-400" />
          ) : (
            <Copy className="w-3 h-3 text-slate-300" />
          )}
        </button>
      </div>

      {/* Style 1: Hero Pedestal Showcase */}
      {style === 'hero-pedestal' && (
        <div
          className={`relative z-10 grid gap-6 p-5 sm:p-7 items-center ${
            isMobile ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12'
          }`}
        >
          {/* Copy Column */}
          <div className={`${isMobile ? '' : 'lg:col-span-5'} relative z-20 space-y-4`}>
            <h3
              className="font-bold tracking-tight text-white leading-[1.12] drop-shadow-sm"
              style={{
                fontSize: isMobile ? '1.5rem' : 'clamp(1.65rem, 2.6vw, 2.35rem)',
                textWrap: 'balance',
              }}
            >
              {heroTitle}
            </h3>
            <p className="text-sm text-slate-200 leading-relaxed max-w-md">
              {heroSubtitle}
            </p>

            {bundle.totalSavings > 0 && (
              <div className="flex flex-wrap items-baseline gap-2.5 text-sm pt-1">
                <span className="text-slate-300">Combined set</span>
                <span className="font-mono font-bold text-white tabular-nums">
                  ${bundle.totalPrice.toFixed(2)}
                </span>
                <span className="font-mono text-xs text-slate-400 line-through tabular-nums">
                  ${bundle.totalOriginalPrice.toFixed(2)}
                </span>
                <span className={`text-xs font-semibold ${palette.accentTextClass} tabular-nums`}>
                  Save ${bundle.totalSavings.toFixed(2)}
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={onCtaClick}
                className={`pointer-events-auto inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap shadow-lg ${palette.ctaBgClass}`}
              >
                <span>{ctaText}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              {promoTitle && (
                <span className="text-xs text-slate-200 max-w-[240px] leading-snug">
                  {promoTitle}
                </span>
              )}
            </div>
          </div>

          {/* Elevated Pedestal Stage */}
          <div
            className={`${
              isMobile ? 'min-h-[290px]' : 'lg:col-span-7 min-h-[340px] sm:min-h-[370px]'
            } relative z-10 flex items-end justify-center pt-6 pb-4`}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-4 bottom-3 h-24 rounded-full bg-gradient-to-t from-black/50 via-white/5 to-transparent blur-xl"
            />

            <div className="relative flex w-full items-end justify-center gap-2 sm:gap-4 px-1">
              {(() => {
                const hero = slots[0];
                const companions = slots.slice(1, 5);
                const leftCompanions = companions.filter((_, i) => i % 2 === 0);
                const rightCompanions = companions.filter((_, i) => i % 2 === 1);

                const renderCompanion = (slot: ResolvedSlot, key: string, offsetClass: string) => (
                  <a
                    key={key}
                    href={slot.href}
                    target={openLinksInNewTab ? '_blank' : undefined}
                    rel={openLinksInNewTab ? 'noopener noreferrer' : undefined}
                    onClick={(e) => handleProductAnchorClick(e, slot)}
                    data-product-id={slot.productId}
                    aria-label={`View ${slot.title}`}
                    className={`group relative z-10 hover:z-30 pointer-events-auto flex flex-col items-center cursor-pointer transition-transform duration-200 hover:-translate-y-1.5 no-underline ${offsetClass}`}
                  >
                    <div className="relative w-20 sm:w-28 aspect-square rounded-2xl overflow-hidden border border-white/25 bg-white shadow-xl">
                      <ProductThumb
                        src={slot.imageUrl}
                        alt={slot.title}
                        className="w-full h-full object-contain p-1.5 group-hover:scale-105 transition-transform duration-200"
                      />
                      {slot.badgeLabel && (
                        <span
                          className={`absolute top-1.5 left-1.5 rounded px-1.5 py-0.5 text-[10px] font-bold shadow ${palette.badgeBgClass}`}
                        >
                          {slot.badgeLabel}
                        </span>
                      )}
                    </div>
                    <div
                      className={`mt-2 h-3 w-20 sm:w-28 rounded-[100%] bg-gradient-to-r border opacity-90 ${palette.pedestalClass}`}
                    />
                    <span className="mt-1.5 max-w-[96px] truncate text-[11px] font-medium text-slate-100 group-hover:text-white">
                      {slot.title}
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-white tabular-nums">
                      ${slot.pricing.price.toFixed(2)}
                    </span>
                  </a>
                );

                return (
                  <>
                    <div className="flex items-end gap-2 sm:gap-3 pb-4 opacity-95">
                      {leftCompanions.map((slot, i) =>
                        renderCompanion(
                          slot,
                          `l-${slot.productId}-${i}`,
                          i === 0 ? 'translate-y-0' : '-translate-y-3'
                        )
                      )}
                    </div>

                    {/* Foreground Hero Pedestal */}
                    <a
                      href={hero.href}
                      target={openLinksInNewTab ? '_blank' : undefined}
                      rel={openLinksInNewTab ? 'noopener noreferrer' : undefined}
                      onClick={(e) => handleProductAnchorClick(e, hero)}
                      data-product-id={hero.productId}
                      aria-label={`View ${hero.title}`}
                      className="group relative z-20 hover:z-30 pointer-events-auto flex flex-col items-center shrink-0 cursor-pointer transition-transform duration-200 hover:-translate-y-1.5 no-underline"
                    >
                      <div className="relative w-36 sm:w-48 aspect-square rounded-2xl overflow-hidden border-2 border-white/85 bg-white shadow-[0_24px_55px_rgba(0,0,0,0.65)]">
                        <ProductThumb
                          src={hero.imageUrl}
                          alt={hero.title}
                          className="w-full h-full object-contain p-2.5 group-hover:scale-105 transition-transform duration-200"
                        />
                        {hero.badgeLabel && (
                          <span
                            className={`absolute top-2 left-2 rounded-md px-2 py-0.5 text-[11px] font-bold shadow ${palette.badgeBgClass}`}
                          >
                            {hero.badgeLabel}
                          </span>
                        )}
                      </div>
                      <div
                        className={`mt-2.5 h-5 w-40 sm:w-52 rounded-[100%] bg-gradient-to-r border ${palette.pedestalClass}`}
                      />
                      <span className="mt-2 max-w-[180px] truncate text-xs font-bold text-white">
                        {hero.title}
                      </span>
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono text-sm font-bold text-white tabular-nums">
                          ${hero.pricing.price.toFixed(2)}
                        </span>
                        {hero.pricing.originalPrice && (
                          <span className="font-mono text-xs text-slate-300 line-through tabular-nums">
                            ${hero.pricing.originalPrice.toFixed(2)}
                          </span>
                        )}
                      </div>
                    </a>

                    <div className="flex items-end gap-2 sm:gap-3 pb-4 opacity-95">
                      {rightCompanions.map((slot, i) =>
                        renderCompanion(
                          slot,
                          `r-${slot.productId}-${i}`,
                          i === 0 ? 'translate-y-0' : '-translate-y-3'
                        )
                      )}
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Style 2: Diagonal Action Collage */}
      {style === 'diagonal-action' && (
        <div
          className={`relative z-10 grid gap-6 p-5 sm:p-7 items-center overflow-hidden ${
            isMobile ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12'
          }`}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 top-0 h-full w-2/3 -skew-x-12 bg-gradient-to-br from-white/10 via-transparent to-cyan-500/15"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-24 top-0 h-full w-px -skew-x-12 bg-cyan-400/25"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-40 top-0 h-full w-px -skew-x-12 bg-white/15"
          />

          <div className={`${isMobile ? '' : 'lg:col-span-5'} relative z-20 space-y-4`}>
            <h3
              className="font-bold tracking-tight text-white leading-[1.12]"
              style={{
                fontSize: isMobile ? '1.5rem' : 'clamp(1.65rem, 2.6vw, 2.3rem)',
                textWrap: 'balance',
              }}
            >
              {heroTitle}
            </h3>
            <p className="text-sm text-slate-200 leading-relaxed">{heroSubtitle}</p>

            <div className="pt-1 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onCtaClick}
                className="pointer-events-auto inline-flex items-center gap-2 rounded-xl bg-white hover:bg-slate-100 px-5 py-2.5 text-xs sm:text-sm font-bold text-[#090d16] transition-colors cursor-pointer whitespace-nowrap shadow-lg"
              >
                <span>{ctaText}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              {bundle.totalSavings > 0 && (
                <span className="text-xs font-semibold text-cyan-300 tabular-nums">
                  Up to ${bundle.totalSavings.toFixed(2)} combined savings
                </span>
              )}
            </div>
          </div>

          <div
            className={`${
              isMobile ? 'min-h-[250px]' : 'lg:col-span-7 min-h-[300px]'
            } relative z-10 flex items-center justify-center py-4`}
          >
            <div className="flex flex-wrap sm:flex-nowrap items-center justify-center gap-2 sm:gap-0 sm:-space-x-5 px-2">
              {slots.slice(0, isMobile ? 3 : 5).map((slot, idx) => {
                const defaultTilt = [-7, -2, 3, -4, 6][idx % 5];
                const rotation = slot.card?.rotation
                  ? Math.max(-10, Math.min(10, slot.card.rotation))
                  : defaultTilt;
                const yShift = idx % 2 === 0 ? '-6px' : '10px';
                const outlineClass =
                  idx % 2 === 0
                    ? 'border-2 border-white shadow-[0_18px_40px_rgba(0,0,0,0.65)]'
                    : 'border-2 border-cyan-300 shadow-[0_18px_40px_rgba(6,182,212,0.28)]';
                return (
                  <a
                    key={slot.productId}
                    href={slot.href}
                    target={openLinksInNewTab ? '_blank' : undefined}
                    rel={openLinksInNewTab ? 'noopener noreferrer' : undefined}
                    onClick={(e) => handleProductAnchorClick(e, slot)}
                    data-product-id={slot.productId}
                    aria-label={`View ${slot.title}`}
                    style={{
                      transform: `translateY(${yShift}) rotate(${rotation}deg)`,
                      zIndex: slot.card?.zIndex || idx + 1,
                    }}
                    className={`group relative pointer-events-auto w-28 sm:w-36 rounded-2xl bg-white overflow-hidden cursor-pointer transition-transform duration-200 hover:scale-105 hover:!z-30 no-underline ${outlineClass}`}
                  >
                    <div className="relative aspect-square bg-white p-2">
                      <ProductThumb
                        src={slot.imageUrl}
                        alt={slot.title}
                        className="w-full h-full object-contain"
                      />
                      {slot.badgeLabel && (
                        <span
                          className={`absolute top-1.5 left-1.5 rounded px-1.5 py-0.5 text-[10px] font-bold ${palette.badgeBgClass}`}
                        >
                          {slot.badgeLabel}
                        </span>
                      )}
                    </div>
                    <div className="bg-[#0f172a] px-2.5 py-2 text-left">
                      <p className="truncate text-[11px] font-semibold text-white">{slot.title}</p>
                      <p className="font-mono text-xs font-bold text-cyan-300 tabular-nums">
                        ${slot.pricing.price.toFixed(2)}
                      </p>
                    </div>
                  </a>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Style 3: Split Bundle Comparison */}
      {style === 'split-bundle' && (
        <div
          className={`relative z-10 grid gap-0 ${
            isMobile ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12'
          }`}
        >
          <div
            className={`${
              isMobile ? '' : 'lg:col-span-5'
            } relative z-20 flex flex-col justify-between gap-5 bg-gradient-to-br ${palette.splitCardBgClass} ${
              safeCoverUrl ? 'bg-opacity-90 backdrop-blur-sm' : ''
            } p-5 sm:p-7`}
          >
            <div className="space-y-3">
              <p className="text-xs font-semibold text-white/85">
                Complete Setup · Best Value Bundle
              </p>
              <h3
                className="font-bold tracking-tight text-white leading-[1.12]"
                style={{
                  fontSize: isMobile ? '1.45rem' : 'clamp(1.55rem, 2.3vw, 2.15rem)',
                  textWrap: 'balance',
                }}
              >
                {heroTitle}
              </h3>
              <p className="text-sm text-white/85 leading-relaxed">{heroSubtitle}</p>
            </div>

            <div className="space-y-3 border-t border-white/20 pt-4">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <span className="block text-[11px] text-white/75">Bundle Total</span>
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-2xl font-bold text-white tabular-nums">
                      ${bundle.totalPrice.toFixed(2)}
                    </span>
                    {bundle.totalSavings > 0 && (
                      <span className="font-mono text-xs text-white/70 line-through tabular-nums">
                        ${bundle.totalOriginalPrice.toFixed(2)}
                      </span>
                    )}
                  </div>
                </div>
                {bundle.totalSavings > 0 && (
                  <div className="text-right">
                    <span className="block text-[11px] text-white/75">You Save</span>
                    <span className="font-mono text-base font-bold text-white tabular-nums">
                      ${bundle.totalSavings.toFixed(2)}
                    </span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={onCtaClick}
                className="pointer-events-auto w-full inline-flex items-center justify-center gap-2 rounded-xl bg-white hover:bg-slate-100 px-5 py-3 text-xs sm:text-sm font-bold text-slate-950 transition-colors cursor-pointer"
              >
                <span>{ctaText}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div
            className={`${
              isMobile ? '' : 'lg:col-span-7'
            } relative z-10 p-5 sm:p-6 bg-[#0d1424]/85 backdrop-blur-sm flex flex-col justify-center`}
          >
            <div className="flex items-center justify-between text-xs text-slate-300 mb-3">
              <span>Included in this lineup</span>
              <span className="tabular-nums">{slots.slice(0, 4).length} items</span>
            </div>
            <div
              className={`grid gap-3 ${
                slots.length <= 2 || isMobile ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'
              }`}
            >
              {slots.slice(0, 4).map((slot, idx) => (
                <a
                  key={slot.productId}
                  href={slot.href}
                  target={openLinksInNewTab ? '_blank' : undefined}
                  rel={openLinksInNewTab ? 'noopener noreferrer' : undefined}
                  onClick={(e) => handleProductAnchorClick(e, slot)}
                  data-product-id={slot.productId}
                  aria-label={`View ${slot.title}`}
                  className="group pointer-events-auto flex flex-col rounded-xl border border-slate-700/80 bg-[#131d33] hover:border-cyan-400/70 overflow-hidden text-left transition-colors cursor-pointer no-underline"
                >
                  <div className="relative aspect-square w-full bg-white p-2.5">
                    <ProductThumb
                      src={slot.imageUrl}
                      alt={slot.title}
                      className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-200"
                    />
                    {slot.badgeLabel && (
                      <span
                        className={`absolute top-2 left-2 rounded px-1.5 py-0.5 text-[10px] font-bold ${palette.badgeBgClass}`}
                      >
                        {slot.badgeLabel}
                      </span>
                    )}
                  </div>
                  <div className="p-2.5 flex-1 flex flex-col justify-between gap-1.5">
                    <div>
                      <p className="text-[11px] text-slate-400">
                        {idx === 0 ? 'Primary Pick' : 'Companion'}
                      </p>
                      <p className="text-xs font-semibold text-white line-clamp-2 leading-snug group-hover:text-cyan-200">
                        {slot.title}
                      </p>
                    </div>
                    <div className="flex items-baseline gap-1.5">
                      <span className="font-mono text-xs font-bold text-white tabular-nums">
                        ${slot.pricing.price.toFixed(2)}
                      </span>
                      {slot.pricing.originalPrice && (
                        <span className="font-mono text-[10px] text-slate-400 line-through tabular-nums">
                          ${slot.pricing.originalPrice.toFixed(2)}
                        </span>
                      )}
                    </div>
                  </div>
                </a>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Style 4: 2x2 / 3x2 Spotlight Grid */}
      {style === 'spotlight-grid' && (
        <div
          className={`relative z-10 grid gap-5 p-5 sm:p-7 items-stretch ${
            isMobile ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-12'
          }`}
        >
          <div
            className={`${
              isMobile ? '' : 'lg:col-span-4'
            } relative z-20 flex flex-col justify-between rounded-2xl bg-gradient-to-br ${palette.splitCardBgClass} p-5 sm:p-6 text-white shadow-xl`}
          >
            <div className="space-y-3">
              <p className="text-xs font-semibold text-white/90">
                {promoBadge || 'Mega Deals Spotlight'}
              </p>
              <h3
                className="font-bold tracking-tight leading-[1.15]"
                style={{
                  fontSize: isMobile ? '1.4rem' : 'clamp(1.45rem, 2.2vw, 1.95rem)',
                  textWrap: 'balance',
                }}
              >
                {heroTitle}
              </h3>
              <p className="text-sm text-white/85 leading-relaxed">{heroSubtitle}</p>
            </div>

            <div className="pt-5 space-y-3">
              {promoTitle && (
                <p className="text-xs font-medium text-white/90 border-t border-white/20 pt-3">
                  {promoTitle}
                </p>
              )}
              <button
                type="button"
                onClick={onCtaClick}
                className="pointer-events-auto w-full inline-flex items-center justify-center gap-2 rounded-xl bg-white hover:bg-slate-100 px-4 py-2.5 text-xs sm:text-sm font-bold text-slate-950 transition-colors cursor-pointer"
              >
                <span>{ctaText}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div
            className={`${isMobile ? '' : 'lg:col-span-8'} relative z-10 grid gap-3 ${
              isMobile
                ? 'grid-cols-2'
                : slots.length > 4
                ? 'grid-cols-2 sm:grid-cols-3'
                : 'grid-cols-2'
            }`}
          >
            {slots.slice(0, 6).map((slot) => (
              <a
                key={slot.productId}
                href={slot.href}
                target={openLinksInNewTab ? '_blank' : undefined}
                rel={openLinksInNewTab ? 'noopener noreferrer' : undefined}
                onClick={(e) => handleProductAnchorClick(e, slot)}
                data-product-id={slot.productId}
                aria-label={`View ${slot.title}`}
                className={`group pointer-events-auto flex flex-col rounded-xl border ${palette.borderClass} bg-[#12192a]/90 backdrop-blur-sm hover:border-white/50 overflow-hidden text-left transition-colors cursor-pointer no-underline`}
              >
                <div className="relative aspect-[4/3] w-full bg-white p-2.5">
                  <ProductThumb
                    src={slot.imageUrl}
                    alt={slot.title}
                    className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-200"
                  />
                  {slot.badgeLabel && (
                    <span
                      className={`absolute top-2 left-2 rounded-full px-2 py-0.5 text-[10px] font-bold shadow ${palette.badgeBgClass}`}
                    >
                      {slot.badgeLabel}
                    </span>
                  )}
                </div>
                <div className="p-3 flex flex-col justify-between gap-1.5 flex-1">
                  <p className="text-xs font-semibold text-white line-clamp-1 group-hover:text-cyan-200">
                    {slot.title}
                  </p>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-baseline gap-1.5">
                      <span className="font-mono text-sm font-bold text-white tabular-nums">
                        ${slot.pricing.price.toFixed(2)}
                      </span>
                      {slot.pricing.originalPrice && (
                        <span className="font-mono text-[11px] text-slate-400 line-through tabular-nums">
                          ${slot.pricing.originalPrice.toFixed(2)}
                        </span>
                      )}
                    </div>
                    <span
                      className={`text-[11px] font-semibold ${palette.accentTextClass} group-hover:text-white transition-colors whitespace-nowrap`}
                    >
                      {slot.card?.ctaText || 'View'}
                    </span>
                  </div>
                </div>
              </a>
            ))}
          </div>
        </div>
      )}

      {/* Style 5: Lifestyle Split Grid (Bento / 2x2 Collage) */}
      {style === 'lifestyle-bento' && (
        <div
          className={`relative z-10 grid gap-5 p-5 sm:p-7 items-center ${
            isMobile ? 'grid-cols-1' : 'grid-cols-1 lg:grid-cols-[38%_1fr]'
          }`}
        >
          {/* Left Copy Column (~38% width) */}
          <div className="relative z-20 space-y-4">
            <h3
              className="font-bold tracking-tight text-white leading-[1.12] drop-shadow-sm"
              style={{
                fontSize: isMobile ? '1.5rem' : 'clamp(1.6rem, 2.5vw, 2.25rem)',
                textWrap: 'balance',
              }}
            >
              {heroTitle}
            </h3>
            <p className="text-sm text-slate-200 leading-relaxed max-w-md">
              {heroSubtitle}
            </p>

            {bundle.totalSavings > 0 && (
              <div className="flex flex-wrap items-baseline gap-2.5 text-sm pt-1">
                <span className="text-slate-300">Complete lineup</span>
                <span className="font-mono font-bold text-white tabular-nums">
                  ${bundle.totalPrice.toFixed(2)}
                </span>
                <span className="font-mono text-xs text-slate-400 line-through tabular-nums">
                  ${bundle.totalOriginalPrice.toFixed(2)}
                </span>
                <span className={`text-xs font-semibold ${palette.accentTextClass} tabular-nums`}>
                  Save ${bundle.totalSavings.toFixed(2)}
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={onCtaClick}
                className={`pointer-events-auto inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap shadow-lg ${palette.ctaBgClass}`}
              >
                <span>{ctaText}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              {promoTitle && (
                <span className="text-xs text-slate-200/90 max-w-[240px] leading-snug">
                  {promoTitle}
                </span>
              )}
            </div>
          </div>

          {/* Right Asymmetrical Bento Grid (~62% width, 16:9 desktop framing) */}
          <div className={`relative z-10 w-full ${isMobile ? '' : 'aspect-[16/9]'}`}>
            <div
              className={`grid gap-2.5 w-full h-full ${
                isMobile ? 'grid-cols-2' : 'grid-cols-12 grid-rows-2'
              }`}
            >
              {slots.slice(0, 4).map((slot, idx) => {
                const isHeroTile = idx === 0;
                const gridSpanClass = isMobile
                  ? isHeroTile
                    ? 'col-span-2 aspect-[16/10]'
                    : 'col-span-1 aspect-square'
                  : isHeroTile
                  ? 'col-span-7 row-span-2'
                  : idx === 1
                  ? slots.length === 2
                    ? 'col-span-5 row-span-2'
                    : 'col-span-5 row-span-1'
                  : 'col-span-5 row-span-1';

                if (!isMobile && idx === 2 && slots.length >= 4) {
                  return null; // Rendered together inside the bottom-right split cell below
                }
                if (!isMobile && idx === 3 && slots.length >= 4) {
                  const pair = [slots[2], slots[3]];
                  return (
                    <div key="bento-pair" className="col-span-5 row-span-1 grid grid-cols-2 gap-2.5 h-full">
                      {pair.map((pSlot) => (
                        <a
                          key={pSlot.productId}
                          href={pSlot.href}
                          target={openLinksInNewTab ? '_blank' : undefined}
                          rel={openLinksInNewTab ? 'noopener noreferrer' : undefined}
                          onClick={(e) => handleProductAnchorClick(e, pSlot)}
                          data-product-id={pSlot.productId}
                          aria-label={`View ${pSlot.title}`}
                          className="group relative pointer-events-auto h-full w-full overflow-hidden rounded-[12px] border border-white/15 bg-slate-950/70 transition-all duration-200 hover:border-white/40 no-underline"
                        >
                          <div className="absolute inset-0 bg-white/95">
                            <ProductThumb
                              src={pSlot.imageUrl}
                              alt={pSlot.title}
                              className="w-full h-full object-contain p-2 group-hover:scale-105 transition-transform duration-300"
                            />
                          </div>
                          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#060913]/90 via-[#060913]/15 to-transparent" />
                          {pSlot.badgeLabel && (
                            <span
                              className={`absolute top-2 left-2 rounded-md px-1.5 py-0.5 text-[10px] font-bold shadow ${palette.badgeBgClass}`}
                            >
                              {pSlot.badgeLabel}
                            </span>
                          )}
                          <div className="absolute inset-x-0 bottom-0 p-2">
                            <p className="text-[11px] font-semibold text-white line-clamp-1 leading-tight">
                              {pSlot.title}
                            </p>
                            <span className="font-mono text-[11px] font-bold text-white/95 tabular-nums">
                              ${pSlot.pricing.price.toFixed(2)}
                            </span>
                          </div>
                        </a>
                      ))}
                    </div>
                  );
                }

                return (
                  <a
                    key={slot.productId}
                    href={slot.href}
                    target={openLinksInNewTab ? '_blank' : undefined}
                    rel={openLinksInNewTab ? 'noopener noreferrer' : undefined}
                    onClick={(e) => handleProductAnchorClick(e, slot)}
                    data-product-id={slot.productId}
                    aria-label={`View ${slot.title}`}
                    className={`group relative pointer-events-auto overflow-hidden rounded-[12px] border border-white/15 bg-slate-950/70 transition-all duration-200 hover:border-white/40 no-underline ${gridSpanClass}`}
                  >
                    <div className="absolute inset-0 bg-white/95">
                      <ProductThumb
                        src={slot.imageUrl}
                        alt={slot.title}
                        className={`w-full h-full object-contain group-hover:scale-105 transition-transform duration-300 ${
                          isHeroTile ? 'p-4' : 'p-2.5'
                        }`}
                      />
                    </div>
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#060913]/92 via-[#060913]/18 to-transparent" />
                    {slot.badgeLabel && (
                      <span
                        className={`absolute top-2.5 left-2.5 rounded-md px-2 py-0.5 font-bold shadow ${
                          isHeroTile ? 'text-[11px]' : 'text-[10px]'
                        } ${palette.badgeBgClass}`}
                      >
                        {slot.badgeLabel}
                      </span>
                    )}
                    <div className={`absolute inset-x-0 bottom-0 ${isHeroTile ? 'p-3.5' : 'p-2.5'}`}>
                      <p
                        className={`font-semibold text-white line-clamp-1 leading-snug ${
                          isHeroTile ? 'text-sm' : 'text-xs'
                        }`}
                      >
                        {slot.title}
                      </p>
                      <div className="flex items-baseline gap-2 mt-0.5">
                        <span
                          className={`font-mono font-bold text-white tabular-nums ${
                            isHeroTile ? 'text-base' : 'text-xs'
                          }`}
                        >
                          ${slot.pricing.price.toFixed(2)}
                        </span>
                        {slot.pricing.originalPrice && (
                          <span className="font-mono text-[11px] text-slate-300 line-through tabular-nums">
                            ${slot.pricing.originalPrice.toFixed(2)}
                          </span>
                        )}
                      </div>
                    </div>
                  </a>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Style 6: Before / After Setup Transformation */}
      {style === 'before-after' && (
        <div
          className={`relative z-10 grid overflow-hidden ${
            isMobile ? 'grid-cols-1' : 'grid-cols-[38%_1fr]'
          }`}
        >
          {/* Left Side: "Before" (Dimmer, cooler, slightly desaturated everyday tone) */}
          <div className="relative z-20 flex flex-col justify-between gap-5 bg-gradient-to-br from-[#1b2230]/95 via-[#131824]/95 to-[#0b0e16]/98 p-5 sm:p-7 saturate-[0.75]">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-400">
                <span className="h-1.5 w-1.5 rounded-full bg-slate-500" />
                <span>Before · Everyday Setup</span>
              </div>
              <h3
                className="font-bold tracking-tight text-white leading-[1.12]"
                style={{
                  fontSize: isMobile ? '1.45rem' : 'clamp(1.55rem, 2.3vw, 2.15rem)',
                  textWrap: 'balance',
                }}
              >
                {heroTitle}
              </h3>
              <p className="text-sm text-slate-300 leading-relaxed">{heroSubtitle}</p>
            </div>

            <div className="space-y-3 border-t border-white/10 pt-4">
              {bundle.totalSavings > 0 && (
                <div className="flex flex-wrap items-baseline gap-2 text-xs text-slate-300">
                  <span>Full upgrade</span>
                  <span className="font-mono text-base font-bold text-white tabular-nums">
                    ${bundle.totalPrice.toFixed(2)}
                  </span>
                  <span className={`font-semibold ${palette.accentTextClass} tabular-nums`}>
                    Save ${bundle.totalSavings.toFixed(2)}
                  </span>
                </div>
              )}
              <button
                type="button"
                onClick={onCtaClick}
                className={`pointer-events-auto w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs sm:text-sm font-bold transition-colors cursor-pointer shadow-lg ${palette.ctaBgClass}`}
              >
                <span>{ctaText}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            {/* Sleek Glowing Vertical Divider Line on Desktop */}
            {!isMobile && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute right-0 top-0 bottom-0 w-[2px] z-30"
                style={{
                  background: `linear-gradient(180deg, transparent 0%, ${palette.swatches[2]} 25%, #ffffff 50%, ${palette.swatches[2]} 75%, transparent 100%)`,
                  boxShadow: `0 0 18px ${palette.swatches[2]}, 0 0 6px rgba(255,255,255,0.8)`,
                }}
              />
            )}
          </div>

          {/* Right Side: "After — Upgraded Setup" (Vibrant, high-contrast editorial showcase) */}
          <div className="relative z-10 flex flex-col justify-between gap-4 p-5 sm:p-7 bg-gradient-to-br from-black/35 via-transparent to-black/55">
            <div className="flex items-center justify-between gap-2">
              <div className={`inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.16em] ${palette.accentTextClass}`}>
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: palette.swatches[2], boxShadow: `0 0 8px ${palette.swatches[2]}` }}
                />
                <span>After · Upgraded Setup</span>
              </div>
              <span className="text-[11px] font-medium text-slate-300 tabular-nums">
                {slots.slice(0, 4).length} featured picks
              </span>
            </div>

            <div
              className={`grid gap-3 ${
                isMobile
                  ? 'grid-cols-2'
                  : slots.length <= 2
                  ? 'grid-cols-2'
                  : slots.length === 3
                  ? 'grid-cols-3'
                  : 'grid-cols-2 sm:grid-cols-4'
              }`}
            >
              {slots.slice(0, 4).map((slot, idx) => (
                <a
                  key={slot.productId}
                  href={slot.href}
                  target={openLinksInNewTab ? '_blank' : undefined}
                  rel={openLinksInNewTab ? 'noopener noreferrer' : undefined}
                  onClick={(e) => handleProductAnchorClick(e, slot)}
                  data-product-id={slot.productId}
                  aria-label={`View ${slot.title}`}
                  className="group relative pointer-events-auto flex flex-col rounded-[12px] border border-white/15 bg-[#0e1424]/88 backdrop-blur-md hover:border-white/45 overflow-hidden transition-all duration-200 hover:-translate-y-1 shadow-[0_18px_36px_rgba(0,0,0,0.5)] no-underline"
                >
                  <div className="relative aspect-square w-full bg-white p-2.5">
                    <ProductThumb
                      src={slot.imageUrl}
                      alt={slot.title}
                      className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-300"
                    />
                    {slot.badgeLabel && (
                      <span
                        className={`absolute top-2 left-2 rounded-md px-1.5 py-0.5 text-[10px] font-bold shadow ${palette.badgeBgClass}`}
                      >
                        {slot.badgeLabel}
                      </span>
                    )}
                  </div>
                  <div className="p-2.5 flex-1 flex flex-col justify-between gap-1">
                    <div>
                      <span className="block text-[10px] uppercase tracking-wider text-slate-400">
                        {idx === 0 ? 'Centerpiece' : 'Upgrade'}
                      </span>
                      <p className="text-xs font-semibold text-white line-clamp-2 leading-snug">
                        {slot.title}
                      </p>
                    </div>
                    <div className="flex items-baseline gap-1.5 pt-0.5">
                      <span className="font-mono text-xs font-bold text-white tabular-nums">
                        ${slot.pricing.price.toFixed(2)}
                      </span>
                      {slot.pricing.originalPrice && (
                        <span className="font-mono text-[10px] text-slate-400 line-through tabular-nums">
                          ${slot.pricing.originalPrice.toFixed(2)}
                        </span>
                      )}
                    </div>
                  </div>
                </a>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Style 7: Occasion & Price Strip (Amazon-Style 4-Card Grid) */}
      {style === 'occasion-strip' && (
        <div className="relative z-10 p-5 sm:p-7 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div className="space-y-1 max-w-2xl">
              <h3
                className="font-bold tracking-tight text-white leading-[1.15]"
                style={{
                  fontSize: isMobile ? '1.35rem' : 'clamp(1.45rem, 2.2vw, 1.9rem)',
                  textWrap: 'balance',
                }}
              >
                {heroTitle}
              </h3>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                {heroSubtitle}
              </p>
            </div>
            <button
              type="button"
              onClick={onCtaClick}
              className={`pointer-events-auto inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow ${palette.ctaBgClass}`}
            >
              <span>{ctaText}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div
            className={`grid gap-3.5 ${
              isMobile ? 'grid-cols-2' : 'grid-cols-2 lg:grid-cols-4'
            }`}
          >
            {slots.slice(0, 4).map((slot, idx) => {
              const fallbackLabels = [
                slot.pricing.price > 0 && slot.pricing.price < 25 ? 'Under $25' : 'Top Value',
                'Best Sellers',
                'Gift Picks',
                'Tech Deals',
              ];
              const occasionLabel =
                slot.card?.cardSubtitle?.trim() &&
                slot.card.cardSubtitle.trim().length <= 24
                  ? slot.card.cardSubtitle.trim()
                  : fallbackLabels[idx % fallbackLabels.length];

              return (
                <a
                  key={slot.productId}
                  href={slot.href}
                  target={openLinksInNewTab ? '_blank' : undefined}
                  rel={openLinksInNewTab ? 'noopener noreferrer' : undefined}
                  onClick={(e) => handleProductAnchorClick(e, slot)}
                  data-product-id={slot.productId}
                  aria-label={`View ${slot.title}`}
                  className="group relative pointer-events-auto flex flex-col aspect-[3/4] rounded-[12px] border border-white/15 bg-[#0f1626]/90 overflow-hidden hover:border-white/45 transition-all duration-200 hover:-translate-y-1 shadow-xl no-underline"
                >
                  {/* Clean Top 18% Zone */}
                  <div className="relative z-10 h-[18%] min-h-[48px] px-3 flex items-center justify-between gap-2 bg-gradient-to-b from-black/55 to-black/15">
                    <span className="text-xs font-bold tracking-tight text-white truncate">
                      {occasionLabel}
                    </span>
                    {slot.badgeLabel && (
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold shrink-0 ${palette.badgeBgClass}`}
                      >
                        {slot.badgeLabel}
                      </span>
                    )}
                  </div>

                  {/* Center Curated Product Vignette */}
                  <div className="relative flex-1 bg-white p-3.5 flex items-center justify-center overflow-hidden">
                    <ProductThumb
                      src={slot.imageUrl}
                      alt={slot.title}
                      className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>

                  {/* Clean Bottom 18% Zone */}
                  <div className="relative z-10 h-[20%] min-h-[58px] px-3 py-2 flex flex-col justify-center gap-0.5 bg-gradient-to-t from-black/75 via-black/45 to-black/20">
                    <p className="text-xs font-semibold text-white line-clamp-1">
                      {slot.title}
                    </p>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-baseline gap-1.5">
                        <span className="font-mono text-xs sm:text-sm font-bold text-white tabular-nums">
                          ${slot.pricing.price.toFixed(2)}
                        </span>
                        {slot.pricing.originalPrice && (
                          <span className="font-mono text-[10px] text-slate-300 line-through tabular-nums">
                            ${slot.pricing.originalPrice.toFixed(2)}
                          </span>
                        )}
                      </div>
                      <span className={`text-[10px] font-semibold ${palette.accentTextClass} group-hover:text-white`}>
                        {slot.card?.ctaText || 'Shop'}
                      </span>
                    </div>
                  </div>
                </a>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
