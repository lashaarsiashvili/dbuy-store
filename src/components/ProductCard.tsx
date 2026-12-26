import React, { useState } from 'react';
import { Product } from '../types';
import { useStore } from '../context/StoreContext';
import { Star, ShoppingCart, Check, Heart, Truck, FileArchive } from 'lucide-react';
import { getProductImage } from '../utils/imageResolver';
import { CachedImage } from './CachedImage';
import { getProductTitle } from '../utils/productLanguage';
import { getEstimateForProduct } from '../utils/deliveryEstimate';
import { isDigitalProduct } from '../utils/productType';
import { resolveProductRating, formatReviewCountExact } from '../utils/productRating';
import {
  getCampaignPreset,
  getProductDiscountPercent,
  resolveEffectiveProductBadge,
} from '../utils/promotions';

interface ProductCardProps {
  product: Product;
  index?: number;
}

export const ProductCard: React.FC<ProductCardProps> = ({ product }) => {
  const {
    t,
    language,
    formatPrice,
    addToCart,
    navigateToProduct,
    isInWishlist,
    toggleWishlist,
    visitorCountryCode,
    visitorCountryFlag,
    reviewSummaries,
    promotionConfig,
  } = useStore();

  const [justAdded, setJustAdded] = useState(false);

  const isFavorite = isInWishlist(product.id);
  const displayTitle = getProductTitle(product, language);
  const imgSrc = getProductImage(product);
  const isDigital = isDigitalProduct(product);
  const deliveryEstimate = isDigital ? null : getEstimateForProduct(product, visitorCountryCode);

  const handleAddToCart = (e: React.MouseEvent) => {
    e.stopPropagation();
    addToCart(product, 1);
    setJustAdded(true);
    setTimeout(() => setJustAdded(false), 1400);
  };

  const handleWishlistToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    toggleWishlist(product);
  };

  const handleCardClick = () => {
    navigateToProduct(product.id);
  };

  const resolvedOrigPrice =
    product.origPrice ?? product.originalPrice ?? product.original_price ?? 0;
  const discountPercent = getProductDiscountPercent(product);
  const effectiveBadge = resolveEffectiveProductBadge(product, promotionConfig);

  const renderBadge = () => {
    if (!effectiveBadge) {
      return null;
    }

    const preset = getCampaignPreset(effectiveBadge);
    if (preset) {
      return (
        <div
          className="black-friday-badge"
          style={{
            borderColor: preset.borderColor,
            boxShadow: `0 6px 14px rgba(0, 0, 0, 0.32), 0 2px 5px rgba(0, 0, 0, 0.22), 0 0 8px ${preset.glowColor}`,
          }}
          aria-label={
            discountPercent > 0
              ? `${preset.name} -${discountPercent}% OFF ${preset.subText}`
              : `${preset.name} ${preset.subText}`
          }
        >
          <div
            className="black-friday-badge-header"
            style={{ background: preset.headerBg, color: preset.badgeTextColor }}
          >
            {preset.headerText}
          </div>
          <div
            className="black-friday-badge-body"
            style={{
              background: preset.bodyBg,
              boxShadow: `inset 0 0 10px ${preset.innerGlowColor}`,
            }}
          >
            {discountPercent > 0 ? (
              <>
                <span className="black-friday-badge-percent">-{discountPercent}%</span>
                <span className="black-friday-badge-off">OFF</span>
              </>
            ) : (
              <>
                <span className="black-friday-badge-percent !text-[13px] !leading-tight">
                  {preset.fallbackMainText}
                </span>
                <span className="black-friday-badge-off !text-[13px] !leading-tight">
                  {preset.fallbackOffText}
                </span>
              </>
            )}
            <span className="black-friday-badge-sub">{preset.subText}</span>
          </div>
        </div>
      );
    }

    if (effectiveBadge === 'Best Seller') {
      return (
        <span className="product-card-badge inline-flex items-center justify-center px-3 py-0.5 rounded-full text-[11px] font-bold bg-[#2563EB] text-white tracking-tight shadow-2xs">
          Best Seller
        </span>
      );
    }
    if (effectiveBadge === 'New Arrival' || effectiveBadge === 'New') {
      return (
        <span className="product-card-badge inline-flex items-center justify-center px-3 py-0.5 rounded-full text-[11px] font-bold bg-[#10B981] text-white tracking-tight shadow-2xs">
          New Arrival
        </span>
      );
    }
    if (effectiveBadge === 'Trending') {
      return (
        <span className="product-card-badge inline-flex items-center justify-center px-3 py-0.5 rounded-full text-[11px] font-bold bg-indigo-600 text-white tracking-tight shadow-2xs">
          Trending
        </span>
      );
    }
    return (
      <span className="product-card-badge inline-flex items-center justify-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-900 text-white tracking-tight shadow-2xs">
        {effectiveBadge}
      </span>
    );
  };

  const resolvedRating = resolveProductRating(product, {
    reviewSummary: reviewSummaries[String(product.id)],
  });

  return (
    <div
      onClick={handleCardClick}
      className="product-card-root group relative flex flex-col justify-between bg-white dark:bg-slate-900 rounded-[20px] overflow-hidden cursor-pointer select-none transition-all duration-300 ease-out hover:-translate-y-2 w-full h-[400px] sm:h-[415px]"
      style={{
        border: '1px solid rgba(15, 23, 42, 0.06)',
        boxShadow: '0 8px 24px rgba(15, 23, 42, 0.08)',
      }}
    >
      {/* Product Image Wrapper - Showcase Area (Top portion of the card) */}
      <div 
        className="product-card-image-wrapper relative w-full aspect-square sm:aspect-auto sm:h-[205px] flex items-center justify-center overflow-hidden bg-[#ffffff] dark:bg-[#ffffff] opacity-100 dark:opacity-100 brightness-100 dark:brightness-100 rounded-t-[20px] p-0 shrink-0"
        style={{
          backgroundColor: '#ffffff',
          borderTopLeftRadius: '20px',
          borderTopRightRadius: '20px',
        }}
      >
        {/* Top-Left Badge (Black Friday Discount Badge or Fallback Status Badge) */}
        <div className="product-card-badge-slot absolute top-[10px] left-[10px] z-10 pointer-events-none">
          {renderBadge()}
        </div>

        {/* Top-Right Wishlist Heart Button */}
        <button
          type="button"
          onClick={handleWishlistToggle}
          aria-label={isFavorite ? t('wishlist.remove') : t('wishlist.add')}
          className="product-card-wishlist-btn absolute top-[10px] right-[10px] z-10 pointer-events-auto w-7 h-7 rounded-full flex items-center justify-center text-[#64748B] dark:text-slate-200 hover:text-red-500 dark:hover:text-red-400 transition-colors cursor-pointer bg-white/90 dark:bg-slate-900/85 backdrop-blur-xs shadow-2xs"
        >
          <Heart
            className={`w-[18px] h-[18px] transition-transform duration-200 group-hover:scale-110 ${
              isFavorite ? 'fill-red-500 text-red-500' : 'stroke-[1.8]'
            }`}
          />
        </button>

        {imgSrc ? (
          <CachedImage
            src={imgSrc}
            alt={displayTitle}
            width={400}
            height={400}
            className="product-card-img w-full h-full aspect-square object-contain object-center scale-105 group-hover:scale-110 transition-transform duration-300 ease-out opacity-100 dark:opacity-100 brightness-100 dark:brightness-100 contrast-100 dark:contrast-100 mix-blend-normal dark:mix-blend-normal"
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'contain',
              objectPosition: 'center',
              transform: 'scale(1.05)',
              mixBlendMode: 'normal',
              opacity: 1,
              filter: 'brightness(1) contrast(1)',
            }}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-slate-400 text-xs">
            No image
          </div>
        )}
      </div>

      {/* Product Details & CTA Bottom Block */}
      <div className="product-card-body flex flex-col justify-between flex-1 p-3.5 pt-2">
        <div>
          {/* Product Name (2 lines) */}
          <h3 className="product-card-title text-[13px] sm:text-[13.5px] font-bold text-[#0F172A] dark:text-slate-100 leading-[1.32] line-clamp-2 min-h-[35px] group-hover:text-[#2563EB] transition-colors">
            {displayTitle}
          </h3>

          {/* Star Rating & Review Count */}
          <div className="product-card-rating flex items-center gap-1.5 mt-1.5 min-h-[18px]">
            {resolvedRating.hasRating ? (
              <>
                <div className="flex items-center gap-0.5">
                  {[1, 2, 3, 4, 5].map((starIdx) => (
                    <Star
                      key={starIdx}
                      className={`w-3.5 h-3.5 ${
                        starIdx <= Math.round(resolvedRating.rating)
                          ? 'fill-[#FBBF24] text-[#FBBF24]'
                          : 'fill-slate-200 dark:fill-slate-700 text-slate-200 dark:text-slate-700'
                      }`}
                    />
                  ))}
                </div>
                <span className="text-[11.5px] font-medium text-[#64748B] dark:text-slate-400 tabular-nums">
                  {resolvedRating.rating.toFixed(1)}
                  {resolvedRating.count > 0 ? ` (${formatReviewCountExact(resolvedRating.count)})` : ''}
                </span>
              </>
            ) : isDigital ? (
              <span className="text-[11px] font-semibold text-indigo-600/80 dark:text-indigo-400/90 tracking-tight">
                {language === 'ka' ? 'ციფრული შაბლონი' : 'Digital Template'}
              </span>
            ) : (
              <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
                {language === 'ka' ? 'ჯერ შეფასებები არ არის' : 'No reviews yet'}
              </span>
            )}
          </div>

          {/* Price Row */}
          <div className="product-card-price-row flex items-center gap-2 whitespace-nowrap mt-1.5">
            <span className="product-card-price text-[17px] sm:text-[18px] font-extrabold text-[#0F172A] dark:text-white tracking-tight tabular-nums">
              {formatPrice(product.price)}
            </span>
            {resolvedOrigPrice > product.price && (
              <span className="product-card-orig-price text-[12px] font-medium text-[#94A3B8] line-through tabular-nums">
                {formatPrice(resolvedOrigPrice)}
              </span>
            )}
          </div>

          {/* Delivery Estimate or Digital Badge Row */}
          <div className="product-card-delivery-row flex items-center mt-1 mb-2.5">
            {isDigital ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/70 max-w-full whitespace-nowrap">
                <FileArchive className="w-3 h-3 shrink-0" />
                <span>{language === 'ka' ? 'მყისიერი .ZIP ჩამოტვირთვა' : 'Instant ZIP Download'}</span>
              </span>
            ) : deliveryEstimate ? (
              <span
                title={t('delivery.estimatedToCountry', {
                  country: deliveryEstimate.visitorCountryName,
                  range: deliveryEstimate.rangeLabel,
                })}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/70 max-w-full whitespace-nowrap"
              >
                <Truck className="w-3 h-3 shrink-0" />
                <span>{t('delivery.compactDays', { range: deliveryEstimate.rangeLabel })}</span>
                <span className="text-[10px] leading-none shrink-0">{visitorCountryFlag}</span>
              </span>
            ) : null}
          </div>
        </div>

        {/* Blue Add to Cart Button */}
        <button
          type="button"
          onClick={handleAddToCart}
          disabled={!isDigital && product.stock <= 0}
          className={`product-card-btn w-full h-[38px] rounded-[10px] font-semibold text-[12.5px] flex items-center justify-center gap-1.5 transition-all duration-200 cursor-pointer active:scale-95 ${
            justAdded
              ? 'bg-emerald-600 text-white shadow-sm'
              : isDigital || product.stock > 0
              ? 'bg-[#1D63FF] hover:bg-[#1550DB] text-white shadow-[0_4px_12px_rgba(29,99,255,0.25)]'
              : 'bg-slate-100 text-slate-400 cursor-not-allowed'
          }`}
        >
          {justAdded ? (
            <>
              <Check className="w-4 h-4 stroke-[2.5]" />
              <span>{t('products.added')}</span>
            </>
          ) : (
            <>
              <ShoppingCart className="w-3.5 h-3.5 stroke-[2.2]" />
              <span>{t('products.addToCart')}</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
