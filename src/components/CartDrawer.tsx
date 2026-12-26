import React, { useState } from 'react';
import { useStore } from '../context/StoreContext';
import { CachedImage } from './CachedImage';
import { parseImages } from '../utils/productParsing';
import { getEstimateForProduct, getLocalizedCountryName } from '../utils/deliveryEstimate';
import { 
  X, 
  Trash2, 
  Plus, 
  Minus, 
  ShoppingBag, 
  ArrowRight, 
  Tag, 
  Check, 
  Truck,
  FileArchive,
} from 'lucide-react';
import { analytics } from './AdminAnalyticsDashboard';
import { ApplePayLogo, GooglePayVector, PayPalLogo, VisaLogo, MastercardLogo } from './PaymentLogos';
import { calculateCartTotals } from '../utils/promotions';
import { isDigitalOnlyCart, isDigitalProduct } from '../utils/productType';

export const CartDrawer: React.FC = () => {
  const {
    t,
    language,
    isCartOpen,
    setIsCartOpen,
    cart,
    updateCartQuantity,
    removeFromCart,
    clearCart,
    promoCode,
    promoDiscountPercent,
    applyPromoCode,
    clearPromoCode,
    formatPrice,
    setCurrentPage,
    user,
    isAdmin,
    visitorCountryCode,
    visitorCountryFlag,
    promotionConfig,
  } = useStore();

  const [inputCode, setInputCode] = useState('');

  if (!isCartOpen) return null;

  const localizedVisitorCountry = getLocalizedCountryName(visitorCountryCode, language);

  const cartTotals = calculateCartTotals(cart, promoCode, promoDiscountPercent, promotionConfig);
  const discountAmountUSD = cartTotals.discount;
  const shippingAmountUSD = cartTotals.shipping;
  const taxAmountUSD = cartTotals.tax;
  const totalAmountUSD = cartTotals.total;
  const cartSubtotalUSD = cartTotals.subtotal;
  const isFreeShipping = shippingAmountUSD === 0;
  const digitalOnlyCart = isDigitalOnlyCart(cart);

  const freeShippingThreshold = 50;
  const freeShippingRemaining = Math.max(0, freeShippingThreshold - cartSubtotalUSD);
  const freeShippingProgress = Math.min(100, (cartSubtotalUSD / freeShippingThreshold) * 100);

  const handleApplyPromo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputCode.trim()) return;
    const ok = applyPromoCode(inputCode);
    if (ok) setInputCode('');
  };

  const handleProceedCheckout = () => {
    const isCurrentAdmin = Boolean(
      isAdmin ||
      user?.role === 'admin' ||
      user?.email?.toLowerCase().trim() === 'lashaarsiashvili@gmail.com' ||
      user?.email?.toLowerCase().trim() === 'admin@dbuy.com'
    );
    analytics.trackCheckoutAttempt(isCurrentAdmin);
    setIsCartOpen(false);
    setCurrentPage('checkout');
  };

  return (
    <div className="fixed inset-0 z-[200] overflow-hidden">
      {/* Dark Backdrop */}
      <div
        className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity animate-in fade-in duration-200"
        onClick={() => setIsCartOpen(false)}
      />

      <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
        <aside className="w-[calc(100vw-2.5rem)] sm:w-full max-w-md bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-2xl flex flex-col justify-between animate-in slide-in-from-right duration-300">
          
          {/* Header */}
          <div className="p-4 sm:p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <ShoppingBag className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {t('cart.title')}
              </h2>
              <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
                {cart.reduce((a, b) => a + b.quantity, 0)}
              </span>
            </div>
            <button
              onClick={() => setIsCartOpen(false)}
              className="p-2 rounded-full text-slate-400 hover:text-slate-700 dark:text-slate-200 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label="Close cart"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Free Shipping Progress Indicator (Physical / Mixed carts only) */}
          {cart.length > 0 && digitalOnlyCart && (
            <div className="px-6 py-3 bg-indigo-50/70 dark:bg-indigo-950/40 border-b border-indigo-100 dark:border-indigo-900/60 text-xs">
              <div className="flex items-center gap-2 font-semibold text-indigo-800 dark:text-indigo-300">
                <FileArchive className="w-4 h-4 shrink-0" />
                <span>
                  {language === 'ka'
                    ? 'ციფრული შეკვეთა (.ZIP) — მიწოდება უფასოა და მისამართი არ სჭირდება.'
                    : 'Digital order (.ZIP) — no shipping fee or address required.'}
                </span>
              </div>
            </div>
          )}
          {cart.length > 0 && !digitalOnlyCart && (
            <div className="px-6 py-3 bg-blue-50/70 dark:bg-blue-950/40 border-b border-blue-100 dark:border-blue-900/60 text-xs">
              <div className="flex items-center justify-between font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                <span className="flex items-center space-x-1.5 text-blue-800 dark:text-blue-300">
                  <Truck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  {isFreeShipping ? (
                    <span>{t('cart.freeShippingReached')}</span>
                  ) : (
                    <span>
                      {t('cart.freeShippingProgress', { amount: formatPrice(freeShippingRemaining) })}
                    </span>
                  )}
                </span>
                <span className="text-[11px] font-bold text-blue-700 dark:text-blue-400">
                  {Math.round(freeShippingProgress)}%
                </span>
              </div>
              <div className="w-full h-1.5 bg-blue-200/60 dark:bg-blue-900/60 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-600 dark:bg-blue-500 rounded-full transition-all duration-300"
                  style={{ width: `${freeShippingProgress}%` }}
                />
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-slate-300">
                <span>
                  {t('delivery.deliveringTo')}: <strong className="text-slate-900 dark:text-white">{visitorCountryFlag} {localizedVisitorCountry}</strong>
                </span>
                <span className="text-emerald-700 dark:text-emerald-400 font-semibold">{t('delivery.worldwideShipping')}</span>
              </div>
            </div>
          )}

          {/* Items List */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 divide-y divide-slate-100 dark:divide-slate-800">
            {cart.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center space-y-4 py-12">
                <div className="p-5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-400">
                  <ShoppingBag className="w-10 h-10" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-800 dark:text-slate-200">
                    {t('cart.empty')}
                  </h3>
                  <p className="text-xs text-slate-400 mt-1 max-w-[200px] mx-auto">
                    {t('cart.emptyDesc')}
                  </p>
                </div>
                <button
                  onClick={() => setIsCartOpen(false)}
                  className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer"
                >
                  {t('cart.startShopping')}
                </button>
              </div>
            ) : (
              cart.map(item => {
                const title = (language === 'ka' && item.product.titleKa)
                  ? item.product.titleKa
                  : item.product.title;

                const parsedImages = parseImages(item.product.images);
                const imageSrc = item.variantImage || item.product.image || parsedImages[0] || '';
                const itemEstimate = getEstimateForProduct(item.product, visitorCountryCode);
                const variantParts = [
                  item.selectedColor ? (language === 'ka' ? `ფერი: ${item.selectedColor}` : `Color: ${item.selectedColor}`) : '',
                  item.selectedSize ? (language === 'ka' ? `ზომა: ${item.selectedSize}` : `Size: ${item.selectedSize}`) : '',
                ].filter(Boolean);
                const variantDisplayLabel = variantParts.length > 0 ? variantParts.join(' · ') : item.selectedOption;

                return (
                  <div key={`${item.product.id}-${item.selectedOption || 'default'}-${item.selectedColor || ''}-${item.selectedSize || ''}`} className="py-4 flex space-x-3 items-center">
                    {/* Thumbnail */}
                    <div className="w-16 h-16 rounded-xl bg-slate-100 dark:bg-slate-800 overflow-hidden shrink-0">
                      <CachedImage
                        src={imageSrc}
                        alt={title}
                        className="w-full h-full object-cover"
                      />
                    </div>

                    {/* Details */}
                    <div className="flex-1 min-w-0">
                      <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                        {title}
                      </h4>
                      {variantDisplayLabel && (
                        <div className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 truncate mt-0.5">
                          {variantDisplayLabel}
                        </div>
                      )}
                      <div className="text-xs font-black text-slate-800 dark:text-slate-200 mt-0.5">
                        {formatPrice(item.product.price)}
                      </div>
                      {isDigitalProduct(item.product) ? (
                        <div className="flex items-center gap-1 text-[11px] font-medium text-indigo-700 dark:text-indigo-300 mt-1">
                          <FileArchive className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            {language === 'ka'
                              ? 'მყისიერი .ZIP ჩამოტვირთვა'
                              : 'Instant ZIP Download'}
                          </span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 mt-1">
                          <Truck className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            {t('delivery.estimatedToCountry', {
                              country: `${visitorCountryFlag} ${localizedVisitorCountry}`,
                              range: itemEstimate.rangeLabel,
                            })}
                          </span>
                        </div>
                      )}

                      {/* Quantity Controls */}
                      <div className="flex items-center space-x-2 mt-2">
                        <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden bg-slate-50 dark:bg-slate-800">
                          <button
                            onClick={() => updateCartQuantity(item.product.id, item.quantity - 1, item.selectedOption)}
                            className="p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                            aria-label="Decrease quantity"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="px-2.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                            {item.quantity}
                          </span>
                          <button
                            onClick={() => updateCartQuantity(item.product.id, item.quantity + 1, item.selectedOption)}
                            className="p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                            aria-label="Increase quantity"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Remove button & item total */}
                    <div className="flex flex-col items-end justify-between space-y-3">
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        {formatPrice(item.product.price * item.quantity)}
                      </span>
                      <button
                        onClick={() => removeFromCart(item.product.id, item.selectedOption)}
                        className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded-md hover:bg-red-50 dark:hover:bg-red-950/50 transition-colors"
                        aria-label="Remove item"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Footer & Checkout Summary */}
          {cart.length > 0 && (
            <div className="p-4 sm:p-6 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 space-y-4">
              {/* Promo Code Banner */}
              <div className="p-3 bg-blue-50/80 dark:bg-blue-950/50 border border-blue-100 dark:border-blue-900/60 rounded-xl space-y-1">
                <p className="text-xs font-bold text-blue-900 dark:text-blue-200">
                  Get $10 off your first order • Use code DBUY10
                </p>
                <p className="text-[10px] text-blue-600 dark:text-blue-400 italic">
                  *Excludes already discounted items.
                </p>
              </div>

              {/* Promo Code input */}
              <form onSubmit={handleApplyPromo} className="flex space-x-2">
                <div className="relative flex-1">
                  <Tag className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                  <input type="text"
                    value={inputCode ?? ''}
                    onChange={e => setInputCode(e.target.value)}
                    placeholder={t('cart.promoPlaceholder')}
                    className="w-full pl-9 pr-3 py-2 text-xs uppercase font-medium bg-white dark:bg-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 bg-slate-800 dark:bg-blue-600 hover:bg-slate-900 dark:hover:bg-blue-500 text-white font-bold text-xs rounded-xl transition-colors cursor-pointer"
                >
                  {t('cart.apply')}
                </button>
              </form>

              {/* Active Promo Tag & Notice */}
              {promoCode && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between px-3 py-1.5 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                    <span className="flex items-center space-x-1.5">
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>{t('cart.codeApplied', { code: promoCode, percent: String(promoDiscountPercent) })}</span>
                    </span>
                    <button
                      onClick={clearPromoCode}
                      className="text-slate-400 hover:text-red-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  {cartTotals.promoNotice && (
                    <p className="text-[11px] text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/50 p-2 rounded-lg border border-amber-200 dark:border-amber-900/50">
                      {cartTotals.promoNotice}
                    </p>
                  )}
                </div>
              )}

              {/* Price Breakdown */}
              <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400 pt-1">
                <div className="flex justify-between">
                  <span>{t('cart.subtotal')}</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {formatPrice(cartSubtotalUSD)}
                  </span>
                </div>

                {promoDiscountPercent > 0 && (
                  <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-semibold">
                    <span>{t('cart.discount')}</span>
                    <span>-{formatPrice(discountAmountUSD)}</span>
                  </div>
                )}

                <div className="flex justify-between">
                  <span>
                    {digitalOnlyCart
                      ? (language === 'ka' ? 'ციფრული მიწოდება' : 'Digital Delivery')
                      : t('cart.shipping')}
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {digitalOnlyCart ? (
                      <span className="text-indigo-600 dark:text-indigo-400 font-bold">
                        {language === 'ka' ? 'უფასო (მყისიერი)' : 'FREE (Instant)'}
                      </span>
                    ) : shippingAmountUSD === 0 ? (
                      <span className="text-emerald-600 dark:text-emerald-400 font-bold">{t('cart.free')}</span>
                    ) : (
                      formatPrice(shippingAmountUSD)
                    )}
                  </span>
                </div>

                <div className="flex justify-between">
                  <span>{t('cart.tax')}</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {formatPrice(taxAmountUSD)}
                  </span>
                </div>

                <div className="flex justify-between text-sm font-black text-slate-900 dark:text-slate-100 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <span>{t('cart.total')}</span>
                  <span className="text-base text-blue-600 dark:text-blue-400 font-black">
                    {formatPrice(totalAmountUSD)}
                  </span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="space-y-2.5">
                <button
                  onClick={handleProceedCheckout}
                  className="w-full py-3.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm shadow-md hover:shadow-lg transition-all flex items-center justify-center space-x-2 cursor-pointer"
                >
                  <span>{t('cart.checkout')}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                {/* Instant Express Badges with Authentic Official Brand Logos */}
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-center space-y-2">
                  <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                    {language === 'ka' ? 'მყისიერი ექსპრეს გადახდა' : 'Express Checkout Supported'}
                  </p>
                  <div className="flex items-center justify-center gap-1.5 flex-wrap">
                    {/* Official Apple Pay Badge */}
                    <div className="h-6 px-2.5 bg-black rounded-md flex items-center justify-center shadow-2xs border border-black select-none" title="Apple Pay">
                      <ApplePayLogo className="h-3 w-auto" fill="#FFFFFF" />
                    </div>
                    {/* Official Google Pay Badge */}
                    <div
                      className="gpay-official-pill gpay-capsule-badge payment-badge-light h-6 px-3 py-1 bg-[#ffffff] dark:bg-[#ffffff] rounded-full flex items-center justify-center shadow-2xs border-[1.5px] border-[#3C4043] select-none"
                      style={{ backgroundColor: '#ffffff', borderColor: '#3C4043' }}
                      title="Google Pay"
                    >
                      <GooglePayVector className="h-3.5 w-auto" isDark={false} />
                    </div>
                    {/* Official PayPal Badge */}
                    <div
                      className="payment-badge-light h-6 px-2 bg-[#ffffff] dark:bg-[#ffffff] rounded-md flex items-center justify-center shadow-2xs border border-slate-200 select-none"
                      style={{ backgroundColor: '#ffffff', borderColor: '#e2e8f0' }}
                      title="PayPal"
                    >
                      <PayPalLogo className="h-3 w-auto" />
                    </div>
                    {/* Official Visa Badge */}
                    <div
                      className="payment-badge-light h-6 px-2 bg-[#ffffff] dark:bg-[#ffffff] rounded-md flex items-center justify-center shadow-2xs border border-slate-200 select-none"
                      style={{ backgroundColor: '#ffffff', borderColor: '#e2e8f0' }}
                      title="Visa"
                    >
                      <VisaLogo className="h-2.5 w-auto" />
                    </div>
                    {/* Official Mastercard Badge */}
                    <div
                      className="payment-badge-light h-6 px-1.5 bg-[#ffffff] dark:bg-[#ffffff] rounded-md flex items-center justify-center shadow-2xs border border-slate-200 select-none"
                      style={{ backgroundColor: '#ffffff', borderColor: '#e2e8f0' }}
                      title="Mastercard"
                    >
                      <MastercardLogo className="h-3.5 w-auto" />
                    </div>
                  </div>
                </div>

                <div className="text-center">
                  <button
                    onClick={() => clearCart(true)}
                    className="text-[11px] text-slate-400 hover:text-red-600 transition-colors cursor-pointer"
                  >
                    {t('cart.clear')}
                  </button>
                </div>
              </div>
            </div>
          )}

        </aside>
      </div>
    </div>
  );
};
