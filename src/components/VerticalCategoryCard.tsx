import React, { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { sanitizeSafeImageUrl } from '../utils/collageTypes';

export interface VerticalCategoryCardProps {
  id: string;
  categoryLabel: string;
  headlineLine1: string;
  headlineLine2?: string;
  subtitle: string;
  topBadge: string;
  copyPromoCode?: string;
  photoBadge: string;
  themeBgHex: string;
  themeBgBottomHex: string;
  themeSurfaceHex: string;
  photoBadgeBgHex: string;
  photoBadgeTextHex: string;
  imageUrl?: string;
  imageAlt?: string;
  imagePosition?: string;
  isSelected?: boolean;
  emptyPhotoHint?: string;
  interactive?: boolean;
  className?: string;
  onClick?: () => void;
  onCopyPromoCode?: (code: string) => void;
}

/**
 * Pure rounded vertical category campaign card matching the reference format:
 * - Color-coded top header with category label, bold 2-line headline, short promo line, 1 pill badge
 * - Bottom natural-light lifestyle photo inside a rounded inner frame with 1 top-left corner badge
 * - Strictly NO browser chrome, NO floating "Edit/..." overlays, NO placeholder/fallback graphics
 */
export const VerticalCategoryCard: React.FC<VerticalCategoryCardProps> = ({
  id,
  categoryLabel,
  headlineLine1,
  headlineLine2,
  subtitle,
  topBadge,
  copyPromoCode,
  photoBadge,
  themeBgHex,
  themeBgBottomHex,
  themeSurfaceHex,
  photoBadgeBgHex,
  photoBadgeTextHex,
  imageUrl,
  imageAlt,
  imagePosition = 'object-center',
  isSelected = false,
  emptyPhotoHint = 'Photo not set yet',
  interactive = true,
  className = '',
  onClick,
  onCopyPromoCode,
}) => {
  const safeUrl = sanitizeSafeImageUrl(imageUrl);
  const [imgFailed, setImgFailed] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [safeUrl]);

  const handleCopyClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!copyPromoCode) return;
    const code = copyPromoCode.trim().toUpperCase();
    try {
      await navigator.clipboard?.writeText(code);
      setCopied(true);
      onCopyPromoCode?.(code);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onCopyPromoCode?.(code);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!interactive || !onClick) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onClick();
    }
  };

  return (
    <article
      role={interactive && onClick ? 'button' : undefined}
      tabIndex={interactive && onClick ? 0 : undefined}
      aria-expanded={interactive && onClick ? isSelected : undefined}
      aria-label={`${categoryLabel}: ${headlineLine1}${headlineLine2 ? ` ${headlineLine2}` : ''}`}
      data-card-id={id}
      onClick={interactive && onClick ? onClick : undefined}
      onKeyDown={handleKeyDown}
      style={{
        fontFamily: "'Plus Jakarta Sans', 'Noto Sans Georgian', sans-serif",
        background: `linear-gradient(180deg, ${themeBgHex} 0%, ${themeBgBottomHex} 100%)`,
      }}
      className={`group relative rounded-[22px] overflow-hidden flex flex-col h-full select-none ${
        interactive && onClick
          ? 'cursor-pointer transition-transform duration-200 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#111317]'
          : ''
      } ${
        isSelected ? 'ring-2 ring-white/95' : 'ring-1 ring-white/10'
      } ${className}`}
    >
      {/* Top Color-Coded Header Block */}
      <div className="flex flex-col justify-between px-5 pt-5 pb-3.5 shrink-0 min-h-[196px]">
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-white/88 leading-none">
            {categoryLabel}
          </p>

          <h3
            className="text-[24px] xl:text-[26px] font-extrabold tracking-[-0.03em] leading-[1.08] text-white"
            style={{ textWrap: 'balance' }}
          >
            <span className="block">{headlineLine1}</span>
            {headlineLine2 && <span className="block">{headlineLine2}</span>}
          </h3>

          <p className="text-[13px] leading-[1.38] text-white/86 line-clamp-2 pt-0.5">
            {subtitle}
          </p>
        </div>

        {/* Single Frosted Pill Badge */}
        {topBadge && (
          <div className="pt-3.5 flex items-center">
            {copyPromoCode ? (
              <button
                type="button"
                onClick={handleCopyClick}
                className="inline-flex items-center gap-1.5 rounded-[8px] bg-white/22 hover:bg-white/30 px-2.5 py-1 text-[11px] font-semibold tracking-[0.01em] text-white whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-100" />
                    <span>Copied {copyPromoCode.toUpperCase()}</span>
                  </>
                ) : (
                  <>
                    <span>{topBadge}</span>
                    <Copy className="w-2.5 h-2.5 text-white/80" />
                  </>
                )}
              </button>
            ) : (
              <span className="inline-flex items-center rounded-[8px] bg-white/20 px-2.5 py-1 text-[11px] font-semibold tracking-[0.01em] text-white whitespace-nowrap shrink-0">
                {topBadge}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Bottom Rounded Natural-Light Lifestyle Photo Frame */}
      <div className="px-2.5 pb-2.5 pt-0.5 flex-1 min-h-[250px] flex">
        <div
          className="relative w-full h-full rounded-[16px] overflow-hidden"
          style={{ backgroundColor: themeSurfaceHex }}
        >
          {safeUrl && !imgFailed ? (
            <img
              key={safeUrl}
              src={safeUrl}
              alt={imageAlt || `${categoryLabel} lifestyle photo`}
              referrerPolicy="no-referrer"
              draggable={false}
              onError={() => setImgFailed(true)}
              className={`w-full h-full object-cover transition-transform duration-300 ease-out ${
                interactive ? 'group-hover:scale-[1.03]' : ''
              } ${imagePosition}`}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center p-5 text-center">
              {emptyPhotoHint ? (
                <p className="text-xs font-medium text-white/70 max-w-[180px] leading-relaxed">
                  {emptyPhotoHint}
                </p>
              ) : null}
            </div>
          )}

          {/* Single Top-Left Corner Badge */}
          {photoBadge && (
            <span
              style={{
                backgroundColor: photoBadgeBgHex,
                color: photoBadgeTextHex,
              }}
              className="absolute top-3 left-3 inline-flex items-center rounded-[7px] px-2.5 py-1 text-[11px] font-semibold tracking-[-0.01em] whitespace-nowrap shadow-sm"
            >
              {photoBadge}
            </span>
          )}
        </div>
      </div>
    </article>
  );
};
