import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Product } from '../types';
import {
  FeaturedPromoCardConfig,
  getCatalogProductRealImage,
} from '../data/featuredPromoCards';

interface RealSlotImageProps {
  src: string;
  alt: string;
  neutralBg: string;
  interactive: boolean;
  singleMode?: boolean;
}

/**
 * Renders ONLY the real product image from the store database.
 * If missing or failed to load, renders a strictly blank/neutral surface —
 * NEVER substitutes a placeholder, icon, fallback, or AI-generated image.
 */
const RealSlotImage: React.FC<RealSlotImageProps> = ({
  src,
  alt,
  neutralBg,
  interactive,
  singleMode = false,
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src?.trim() || failed) {
    return (
      <div
        className="w-full h-full"
        style={{ backgroundColor: neutralBg }}
        aria-hidden="true"
      />
    );
  }

  return (
    <div className="w-full h-full bg-white flex items-center justify-center overflow-hidden">
      <img
        src={src}
        alt={alt}
        width={400}
        height={400}
        referrerPolicy="no-referrer"
        loading="lazy"
        decoding="async"
        draggable={false}
        onError={() => setFailed(true)}
        className={`w-full h-full aspect-square object-contain transition-transform duration-300 ease-out ${
          singleMode ? 'p-3' : 'p-2'
        } ${interactive ? 'group-hover:scale-[1.04]' : ''}`}
      />
    </div>
  );
};

export interface FeaturedPromoCardProps {
  card: FeaturedPromoCardConfig;
  selectedProducts: Product[];
  isSelected?: boolean;
  interactive?: boolean;
  onCardClick?: () => void;
  onCopyPromoCode?: (code: string) => void;
  className?: string;
}

export const FeaturedPromoCard: React.FC<FeaturedPromoCardProps> = ({
  card,
  selectedProducts,
  isSelected = false,
  interactive = true,
  onCardClick,
  onCopyPromoCode,
  className = '',
}) => {
  const [copied, setCopied] = useState(false);

  // Extract real image slots only (up to 4 displayed inside the rounded bottom frame)
  const visibleSlots = useMemo(() => {
    return selectedProducts.slice(0, 4).map((product) => ({
      id: String(product.id),
      title: product.title || product.name || '',
      src: getCatalogProductRealImage(product),
    }));
  }, [selectedProducts]);

  const hasAnyRealImage = useMemo(
    () => visibleSlots.some((slot) => Boolean(slot.src)),
    [visibleSlots]
  );

  const canClickCard = Boolean(interactive && onCardClick && selectedProducts.length > 0);

  const handleCopyClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const code = String(card.copyPromoCode || '').trim().toUpperCase();
    if (!code) return;
    try {
      await navigator.clipboard?.writeText(code);
    } catch {
      // Clipboard may be restricted in sandboxed iframes
    }
    setCopied(true);
    onCopyPromoCode?.(code);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!canClickCard || !onCardClick) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onCardClick();
    }
  };

  const promoCode = String(card.copyPromoCode || '').trim().toUpperCase();

  return (
    <article
      role={canClickCard ? 'button' : undefined}
      tabIndex={canClickCard ? 0 : undefined}
      aria-expanded={canClickCard && selectedProducts.length > 1 ? isSelected : undefined}
      aria-label={`${card.label}: ${card.headline}`}
      data-promo-card-id={card.id}
      onClick={canClickCard ? onCardClick : undefined}
      onKeyDown={handleKeyDown}
      style={{
        fontFamily: "'Plus Jakarta Sans', 'Noto Sans Georgian', sans-serif",
        background: `linear-gradient(180deg, ${card.themeBgTop} 0%, ${card.themeBgBottom} 100%)`,
      }}
      className={`group relative rounded-[22px] overflow-hidden flex flex-col h-full select-none ${
        canClickCard
          ? 'cursor-pointer transition-transform duration-200 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 dark:focus-visible:ring-white focus-visible:ring-offset-2'
          : ''
      } ${
        isSelected ? 'ring-2 ring-slate-900 dark:ring-white' : 'ring-1 ring-black/10'
      } ${className}`}
    >
      {/* Top Color-Coded Content Area */}
      <div className="flex flex-col justify-between px-5 pt-5 pb-4 shrink-0 min-h-[196px]">
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-white/90 leading-none">
            {card.label}
          </p>

          <h3
            className="text-[24px] xl:text-[26px] font-extrabold tracking-[-0.03em] leading-[1.09] text-white"
            style={{ textWrap: 'balance' }}
          >
            {card.headline}
          </h3>

          <p className="text-[13px] leading-[1.4] text-white/88 line-clamp-2 pt-0.5">
            {card.subtitle}
          </p>
        </div>

        {/* Pill Badge */}
        {card.pillBadge && (
          <div className="pt-3.5 flex items-center">
            {promoCode ? (
              <button
                type="button"
                onClick={handleCopyClick}
                className="inline-flex items-center gap-1.5 rounded-[8px] bg-white/22 hover:bg-white/30 px-2.5 py-1 text-[11px] font-semibold tracking-[0.01em] text-white whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-100" />
                    <span>Copied {promoCode}</span>
                  </>
                ) : (
                  <>
                    <span>{card.pillBadge}</span>
                    <Copy className="w-2.5 h-2.5 text-white/85" />
                  </>
                )}
              </button>
            ) : (
              <span className="inline-flex items-center rounded-[8px] bg-white/20 px-2.5 py-1 text-[11px] font-semibold tracking-[0.01em] text-white whitespace-nowrap shrink-0">
                {card.pillBadge}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Bottom Rounded Image Area (Real Database Product Images ONLY — Blank/Neutral when Empty) */}
      <div className="px-2.5 pb-2.5 pt-0.5 flex-1 min-h-[250px] flex">
        <div
          className="relative w-full h-full rounded-[14px] overflow-hidden"
          style={{ backgroundColor: card.emptySlotBg }}
        >
          {!hasAnyRealImage || visibleSlots.length === 0 ? (
            /* Strictly blank neutral surface — no placeholder, no fallback image */
            <div
              className="w-full h-full"
              style={{ backgroundColor: card.emptySlotBg }}
              aria-hidden="true"
            />
          ) : visibleSlots.length === 1 ? (
            <RealSlotImage
              src={visibleSlots[0].src}
              alt={visibleSlots[0].title}
              neutralBg={card.emptySlotBg}
              interactive={canClickCard}
              singleMode
            />
          ) : visibleSlots.length === 2 ? (
            <div
              className="w-full h-full grid grid-cols-1 grid-rows-2 gap-[2px]"
              style={{ backgroundColor: card.emptySlotBg }}
            >
              {visibleSlots.map((slot) => (
                <div key={slot.id} className="w-full h-full overflow-hidden">
                  <RealSlotImage
                    src={slot.src}
                    alt={slot.title}
                    neutralBg={card.emptySlotBg}
                    interactive={canClickCard}
                  />
                </div>
              ))}
            </div>
          ) : visibleSlots.length === 3 ? (
            <div
              className="w-full h-full grid grid-cols-2 grid-rows-2 gap-[2px]"
              style={{ backgroundColor: card.emptySlotBg }}
            >
              <div className="col-span-2 w-full h-full overflow-hidden">
                <RealSlotImage
                  src={visibleSlots[0].src}
                  alt={visibleSlots[0].title}
                  neutralBg={card.emptySlotBg}
                  interactive={canClickCard}
                />
              </div>
              {visibleSlots.slice(1, 3).map((slot) => (
                <div key={slot.id} className="w-full h-full overflow-hidden">
                  <RealSlotImage
                    src={slot.src}
                    alt={slot.title}
                    neutralBg={card.emptySlotBg}
                    interactive={canClickCard}
                  />
                </div>
              ))}
            </div>
          ) : (
            <div
              className="w-full h-full grid grid-cols-2 grid-rows-2 gap-[2px]"
              style={{ backgroundColor: card.emptySlotBg }}
            >
              {visibleSlots.slice(0, 4).map((slot) => (
                <div key={slot.id} className="w-full h-full overflow-hidden">
                  <RealSlotImage
                    src={slot.src}
                    alt={slot.title}
                    neutralBg={card.emptySlotBg}
                    interactive={canClickCard}
                  />
                </div>
              ))}
            </div>
          )}

          {/* Corner Image Area Badge */}
          {card.imageBadge && (
            <span
              style={{
                backgroundColor: card.imageBadgeBg,
                color: card.imageBadgeText,
              }}
              className="absolute top-3 left-3 z-10 inline-flex items-center rounded-[7px] px-2.5 py-1 text-[11px] font-semibold tracking-[-0.01em] whitespace-nowrap shadow-sm"
            >
              {card.imageBadge}
            </span>
          )}
        </div>
      </div>
    </article>
  );
};
