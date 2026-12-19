import React, { useState } from 'react';
import { ArrowRight, Check, Copy, Layers, Tag } from 'lucide-react';
import { Product } from '../types';
import {
  CollageCardLayout,
  CollageLayoutStyle,
  computeBundlePricing,
  getProductPricing,
  getProductTitle,
  getRealProductImage,
  normalizeCollageStyle,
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
  cards?: CollageCardLayout[];
  products: Product[];
  previewMode?: 'desktop' | 'mobile';
  onProductClick?: (product: Product) => void;
  onCtaClick?: () => void;
}

interface ResolvedSlot {
  product: Product;
  card: CollageCardLayout | null;
  imageUrl: string;
  title: string;
  pricing: ReturnType<typeof getProductPricing>;
  badgeLabel: string;
}

function resolveSlots(products: Product[], cards: CollageCardLayout[] | undefined): ResolvedSlot[] {
  const safeCards = Array.isArray(cards) ? cards : [];
  const productById = new Map<string, Product>();
  for (const p of products) {
    if (p?.id) productById.set(String(p.id), p);
  }

  const slots: ResolvedSlot[] = [];
  const used = new Set<string>();

  for (const c of safeCards) {
    const prod = productById.get(String(c.productId));
    if (!prod || used.has(String(prod.id))) continue;
    used.add(String(prod.id));
    const pricing = getProductPricing(prod);
    const badgeLabel =
      c.badgeText?.trim() ||
      (pricing.discountPercent > 0 ? `-${pricing.discountPercent}%` : '');
    slots.push({
      product: prod,
      card: c,
      imageUrl: getRealProductImage(prod),
      title: c.cardTitle?.trim() || getProductTitle(prod),
      pricing,
      badgeLabel,
    });
  }

  for (const prod of products) {
    if (!prod?.id || used.has(String(prod.id))) continue;
    used.add(String(prod.id));
    const pricing = getProductPricing(prod);
    slots.push({
      product: prod,
      card: null,
      imageUrl: getRealProductImage(prod),
      title: getProductTitle(prod),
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
        className={`flex items-center justify-center bg-slate-900 text-slate-400 text-[11px] font-medium px-2 text-center ${className}`}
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
    />
  );
};

export const CollageCompositionCanvas: React.FC<CollageCompositionCanvasProps> = ({
  layoutStyle,
  heroTitle,
  heroSubtitle,
  promoBadge,
  promoTitle,
  promoCode = 'DBUY10',
  ctaText = 'Shop All Deals',
  spotlightTitle,
  cards,
  products,
  previewMode = 'desktop',
  onProductClick,
  onCtaClick,
}) => {
  const [copied, setCopied] = useState(false);
  const style = normalizeCollageStyle(layoutStyle);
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

  if (slots.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-700 bg-[#0b101d] px-6 py-12 text-center">
        <Layers className="w-7 h-7 text-slate-500 mx-auto mb-3" />
        <p className="text-sm font-medium text-slate-300">
          Select 2–6 real products from the catalog to preview your composition.
        </p>
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border border-red-900/50 bg-[#090d16] text-white shadow-2xl ${
        isMobile ? 'max-w-[390px] mx-auto' : 'w-full'
      }`}
    >
      {/* Ambient studio lighting — strictly deep obsidian + crimson + subtle cool rim */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -right-20 h-72 w-72 rounded-full bg-red-600/20 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-cyan-500/10 blur-3xl"
      />

      {/* Shared Top Promo Meta Strip */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 sm:px-6 py-3 text-xs">
        <div className="flex items-center gap-2 min-w-0 text-slate-300">
          <span className="font-semibold text-red-300 whitespace-nowrap">
            {promoBadge || 'Featured Selection'}
          </span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span className="truncate text-slate-300">
            {spotlightTitle || `${slots.length} Curated Items`}
          </span>
        </div>

        <button
          type="button"
          onClick={handleCopyCode}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Tag className="w-3 h-3 text-red-300" />
          <span className="font-mono tracking-wide">{(promoCode || 'DBUY10').toUpperCase()}</span>
          {copied ? (
            <Check className="w-3 h-3 text-emerald-400" />
          ) : (
            <Copy className="w-3 h-3 text-slate-400" />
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
          <div className={`${isMobile ? '' : 'lg:col-span-5'} space-y-4`}>
            <h3
              className="font-bold tracking-tight text-white leading-[1.12]"
              style={{
                fontSize: isMobile ? '1.5rem' : 'clamp(1.65rem, 2.6vw, 2.35rem)',
                textWrap: 'balance',
              }}
            >
              {heroTitle}
            </h3>
            <p className="text-sm text-slate-300 leading-relaxed max-w-md">
              {heroSubtitle}
            </p>

            {bundle.totalSavings > 0 && (
              <div className="flex items-baseline gap-2.5 text-sm pt-1">
                <span className="text-slate-400">Combined set</span>
                <span className="font-mono font-bold text-white tabular-nums">
                  ${bundle.totalPrice.toFixed(2)}
                </span>
                <span className="font-mono text-xs text-slate-400 line-through tabular-nums">
                  ${bundle.totalOriginalPrice.toFixed(2)}
                </span>
                <span className="text-xs font-semibold text-red-300 tabular-nums">
                  Save ${bundle.totalSavings.toFixed(2)}
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={onCtaClick}
                className="inline-flex items-center gap-2 rounded-xl bg-[#C81E2B] hover:bg-[#A21226] px-5 py-2.5 text-xs sm:text-sm font-bold text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>{ctaText}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              {promoTitle && (
                <span className="text-xs text-slate-300 max-w-[220px] leading-snug">
                  {promoTitle}
                </span>
              )}
            </div>
          </div>

          {/* Elevated Pedestal Stage */}
          <div className={`${isMobile ? 'min-h-[290px]' : 'lg:col-span-7 min-h-[340px] sm:min-h-[370px]'} relative flex items-end justify-center pt-6 pb-4`}>
            {/* Subtle horizontal studio stage glow */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-4 bottom-3 h-24 rounded-full bg-gradient-to-t from-red-700/35 via-red-600/15 to-transparent blur-xl"
            />

            {/* Rear Companion Podiums */}
            <div className="relative flex w-full items-end justify-center gap-2 sm:gap-4 px-1">
              {(() => {
                const hero = slots[0];
                const companions = slots.slice(1, 5);
                const leftCompanions = companions.filter((_, i) => i % 2 === 0);
                const rightCompanions = companions.filter((_, i) => i % 2 === 1);

                const renderCompanion = (slot: ResolvedSlot, key: string, offsetClass: string) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => onProductClick?.(slot.product)}
                    className={`group relative flex flex-col items-center cursor-pointer transition-transform duration-200 hover:-translate-y-1.5 ${offsetClass}`}
                  >
                    <div className="relative w-20 sm:w-28 aspect-square rounded-2xl overflow-hidden border border-white/20 bg-white shadow-xl">
                      <ProductThumb
                        src={slot.imageUrl}
                        alt={slot.title}
                        className="w-full h-full object-contain p-1.5 group-hover:scale-105 transition-transform duration-200"
                      />
                      {slot.badgeLabel && (
                        <span className="absolute top-1.5 left-1.5 rounded bg-[#C81E2B] px-1.5 py-0.5 text-[10px] font-bold text-white shadow">
                          {slot.badgeLabel}
                        </span>
                      )}
                    </div>
                    {/* Glowing dark/crimson podium disc */}
                    <div className="mt-2 h-3 w-20 sm:w-28 rounded-[100%] bg-gradient-to-r from-[#2c0b12] via-[#8B0D1F] to-[#2c0b12] border border-red-400/30 shadow-[0_6px_18px_rgba(200,30,43,0.45)]" />
                    <span className="mt-1.5 max-w-[96px] truncate text-[11px] font-medium text-slate-200">
                      {slot.title}
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-white tabular-nums">
                      ${slot.pricing.price.toFixed(2)}
                    </span>
                  </button>
                );

                return (
                  <>
                    <div className="flex items-end gap-2 sm:gap-3 -mr-2 sm:-mr-3 pb-4 opacity-95">
                      {leftCompanions.map((slot, i) =>
                        renderCompanion(slot, `l-${slot.product.id}-${i}`, i === 0 ? 'translate-y-0' : '-translate-y-3')
                      )}
                    </div>

                    {/* Foreground Hero Pedestal */}
                    <button
                      type="button"
                      onClick={() => onProductClick?.(hero.product)}
                      className="group relative z-20 flex flex-col items-center shrink-0 cursor-pointer transition-transform duration-200 hover:-translate-y-1.5"
                    >
                      <div className="relative w-36 sm:w-48 aspect-square rounded-2xl overflow-hidden border-2 border-white/80 bg-white shadow-[0_24px_55px_rgba(0,0,0,0.65)]">
                        <ProductThumb
                          src={hero.imageUrl}
                          alt={hero.title}
                          className="w-full h-full object-contain p-2.5 group-hover:scale-105 transition-transform duration-200"
                        />
                        {hero.badgeLabel && (
                          <span className="absolute top-2 left-2 rounded-md bg-[#C81E2B] px-2 py-0.5 text-[11px] font-bold text-white shadow">
                            {hero.badgeLabel}
                          </span>
                        )}
                      </div>
                      {/* Main crimson rim pedestal */}
                      <div className="mt-2.5 h-5 w-40 sm:w-52 rounded-[100%] bg-gradient-to-r from-[#3a0910] via-[#C81E2B] to-[#3a0910] border border-red-300/60 shadow-[0_12px_30px_rgba(200,30,43,0.65)]" />
                      <span className="mt-2 max-w-[180px] truncate text-xs font-bold text-white">
                        {hero.title}
                      </span>
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono text-sm font-bold text-white tabular-nums">
                          ${hero.pricing.price.toFixed(2)}
                        </span>
                        {hero.pricing.originalPrice && (
                          <span className="font-mono text-xs text-slate-400 line-through tabular-nums">
                            ${hero.pricing.originalPrice.toFixed(2)}
                          </span>
                        )}
                      </div>
                    </button>

                    <div className="flex items-end gap-2 sm:gap-3 -ml-2 sm:-ml-3 pb-4 opacity-95">
                      {rightCompanions.map((slot, i) =>
                        renderCompanion(slot, `r-${slot.product.id}-${i}`, i === 0 ? 'translate-y-0' : '-translate-y-3')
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
          {/* Crisp diagonal motion stripes */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 top-0 h-full w-2/3 -skew-x-12 bg-gradient-to-br from-[#8B0D1F]/35 via-transparent to-cyan-500/15"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-24 top-0 h-full w-px -skew-x-12 bg-cyan-400/25"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-40 top-0 h-full w-px -skew-x-12 bg-white/15"
          />

          <div className={`${isMobile ? '' : 'lg:col-span-5'} relative z-10 space-y-4`}>
            <h3
              className="font-bold tracking-tight text-white leading-[1.12]"
              style={{
                fontSize: isMobile ? '1.5rem' : 'clamp(1.65rem, 2.6vw, 2.3rem)',
                textWrap: 'balance',
              }}
            >
              {heroTitle}
            </h3>
            <p className="text-sm text-slate-300 leading-relaxed">{heroSubtitle}</p>

            <div className="pt-1 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onCtaClick}
                className="inline-flex items-center gap-2 rounded-xl bg-white hover:bg-slate-100 px-5 py-2.5 text-xs sm:text-sm font-bold text-[#090d16] transition-colors cursor-pointer whitespace-nowrap"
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

          {/* Overlapping tilted card deck */}
          <div
            className={`${
              isMobile ? 'min-h-[250px]' : 'lg:col-span-7 min-h-[300px]'
            } relative z-10 flex items-center justify-center py-4`}
          >
            <div className="flex items-center justify-center -space-x-5 sm:-space-x-7 px-2">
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
                  <button
                    key={slot.product.id}
                    type="button"
                    onClick={() => onProductClick?.(slot.product)}
                    style={{
                      transform: `translateY(${yShift}) rotate(${rotation}deg)`,
                      zIndex: slot.card?.zIndex || idx + 1,
                    }}
                    className={`group relative w-28 sm:w-36 rounded-2xl bg-white overflow-hidden cursor-pointer transition-transform duration-200 hover:scale-105 hover:!z-30 ${outlineClass}`}
                  >
                    <div className="relative aspect-square bg-white p-2">
                      <ProductThumb
                        src={slot.imageUrl}
                        alt={slot.title}
                        className="w-full h-full object-contain"
                      />
                      {slot.badgeLabel && (
                        <span className="absolute top-1.5 left-1.5 rounded bg-[#C81E2B] px-1.5 py-0.5 text-[10px] font-bold text-white">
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
                  </button>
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
          {/* Left Side: Value Summary & CTA */}
          <div
            className={`${
              isMobile ? '' : 'lg:col-span-5'
            } flex flex-col justify-between gap-5 bg-gradient-to-br from-[#8B0D1F] via-[#7A0B1B] to-[#3B0812] p-5 sm:p-7`}
          >
            <div className="space-y-3">
              <p className="text-xs font-semibold text-red-100/90">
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
              <p className="text-sm text-red-100/90 leading-relaxed">{heroSubtitle}</p>
            </div>

            <div className="space-y-3 border-t border-white/20 pt-4">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <span className="block text-[11px] text-red-100/80">Bundle Total</span>
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-2xl font-bold text-white tabular-nums">
                      ${bundle.totalPrice.toFixed(2)}
                    </span>
                    {bundle.totalSavings > 0 && (
                      <span className="font-mono text-xs text-red-200 line-through tabular-nums">
                        ${bundle.totalOriginalPrice.toFixed(2)}
                      </span>
                    )}
                  </div>
                </div>
                {bundle.totalSavings > 0 && (
                  <div className="text-right">
                    <span className="block text-[11px] text-red-100/80">You Save</span>
                    <span className="font-mono text-base font-bold text-white tabular-nums">
                      ${bundle.totalSavings.toFixed(2)}
                    </span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={onCtaClick}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-white hover:bg-slate-100 px-5 py-3 text-xs sm:text-sm font-bold text-[#7A0B1B] transition-colors cursor-pointer"
              >
                <span>{ctaText}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Right Side: Balanced Side-by-Side Products */}
          <div
            className={`${
              isMobile ? '' : 'lg:col-span-7'
            } p-5 sm:p-6 bg-[#0d1424] flex flex-col justify-center`}
          >
            <div className="flex items-center justify-between text-xs text-slate-400 mb-3">
              <span>Included in this lineup</span>
              <span className="tabular-nums">{slots.slice(0, 4).length} items</span>
            </div>
            <div
              className={`grid gap-3 ${
                slots.length <= 2 || isMobile ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4'
              }`}
            >
              {slots.slice(0, 4).map((slot, idx) => (
                <button
                  key={slot.product.id}
                  type="button"
                  onClick={() => onProductClick?.(slot.product)}
                  className="group flex flex-col rounded-xl border border-slate-700/80 bg-[#131d33] hover:border-cyan-400/60 overflow-hidden text-left transition-colors cursor-pointer"
                >
                  <div className="relative aspect-square w-full bg-white p-2.5">
                    <ProductThumb
                      src={slot.imageUrl}
                      alt={slot.title}
                      className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-200"
                    />
                    {slot.badgeLabel && (
                      <span className="absolute top-2 left-2 rounded bg-[#C81E2B] px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {slot.badgeLabel}
                      </span>
                    )}
                  </div>
                  <div className="p-2.5 flex-1 flex flex-col justify-between gap-1.5">
                    <div>
                      <p className="text-[11px] text-slate-400">
                        {idx === 0 ? 'Primary Pick' : 'Companion'}
                      </p>
                      <p className="text-xs font-semibold text-white line-clamp-2 leading-snug">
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
                </button>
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
          {/* Crimson Hero Promo Tile */}
          <div
            className={`${
              isMobile ? '' : 'lg:col-span-4'
            } flex flex-col justify-between rounded-2xl bg-gradient-to-br from-[#8B0D1F] via-[#A21226] to-[#C81E2B] p-5 sm:p-6 text-white shadow-xl`}
          >
            <div className="space-y-3">
              <p className="text-xs font-semibold text-red-100">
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
              <p className="text-sm text-red-100/90 leading-relaxed">{heroSubtitle}</p>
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
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-white hover:bg-slate-100 px-4 py-2.5 text-xs sm:text-sm font-bold text-[#8B0D1F] transition-colors cursor-pointer"
              >
                <span>{ctaText}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* 2x2 or 3x2 Real Product Spotlight Tiles */}
          <div
            className={`${isMobile ? '' : 'lg:col-span-8'} grid gap-3 ${
              isMobile
                ? 'grid-cols-2'
                : slots.length > 4
                ? 'grid-cols-2 sm:grid-cols-3'
                : 'grid-cols-2'
            }`}
          >
            {slots.slice(0, 6).map((slot) => (
              <button
                key={slot.product.id}
                type="button"
                onClick={() => onProductClick?.(slot.product)}
                className="group flex flex-col rounded-xl border border-red-900/50 bg-[#12192a] hover:border-red-500/80 overflow-hidden text-left transition-colors cursor-pointer"
              >
                <div className="relative aspect-[4/3] w-full bg-white p-2.5">
                  <ProductThumb
                    src={slot.imageUrl}
                    alt={slot.title}
                    className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-200"
                  />
                  {slot.badgeLabel && (
                    <span className="absolute top-2 left-2 rounded-full bg-[#C81E2B] px-2 py-0.5 text-[10px] font-bold text-white shadow">
                      {slot.badgeLabel}
                    </span>
                  )}
                </div>
                <div className="p-3 flex flex-col justify-between gap-1.5 flex-1">
                  <p className="text-xs font-semibold text-white line-clamp-1">{slot.title}</p>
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
                    <span className="text-[11px] font-semibold text-red-300 group-hover:text-white transition-colors whitespace-nowrap">
                      {slot.card?.ctaText || 'View'}
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
