import { Product } from '../types';

export type PromotionCampaignId =
  | 'Black Friday'
  | 'Cyber Monday'
  | 'Grand Sale'
  | 'Flash Sale'
  | 'Hot Deal'
  | 'Holiday Sale';

export interface PromotionCampaignPreset {
  id: PromotionCampaignId;
  name: string;
  nameKa: string;
  headerText: string;
  subText: string;
  fallbackMainText: string;
  fallbackOffText: string;
  description: string;
  descriptionKa: string;
  headerBg: string;
  bodyBg: string;
  borderColor: string;
  glowColor: string;
  innerGlowColor: string;
  badgeTextColor: string;
  swatchClass: string;
}

export const PROMOTION_CAMPAIGNS: PromotionCampaignPreset[] = [
  {
    id: 'Black Friday',
    name: 'Black Friday',
    nameKa: 'შავი პარასკევი (Black Friday)',
    headerText: 'BLACK FRIDAY',
    subText: 'MEGA DEAL',
    fallbackMainText: 'MEGA',
    fallbackOffText: 'DEAL',
    description: 'High-contrast crimson & black badge with warm gold trim.',
    descriptionKa: 'წითელი და შავი კონტრასტული ბეიჯი ოქროსფერი კანტით.',
    headerBg: 'linear-gradient(180deg, #dc2626 0%, #b91c1c 100%)',
    bodyBg: 'linear-gradient(180deg, #0f172a 0%, #09090b 100%)',
    borderColor: 'rgba(245, 158, 11, 0.9)',
    glowColor: 'rgba(245, 158, 11, 0.25)',
    innerGlowColor: 'rgba(245, 158, 11, 0.28)',
    badgeTextColor: '#ffffff',
    swatchClass: 'from-red-600 to-zinc-950',
  },
  {
    id: 'Cyber Monday',
    name: 'Cyber Monday',
    nameKa: 'კიბერ ორშაბათი (Cyber Monday)',
    headerText: 'CYBER MONDAY',
    subText: 'TECH DEAL',
    fallbackMainText: 'CYBER',
    fallbackOffText: 'DEAL',
    description: 'Electric blue & dark obsidian badge built for tech drops.',
    descriptionKa: 'ელექტრო-ლურჯი და მუქი ბეიჯი ტექ-შეთავაზებებისთვის.',
    headerBg: 'linear-gradient(180deg, #2563eb 0%, #1d4ed8 100%)',
    bodyBg: 'linear-gradient(180deg, #090d16 0%, #0f172a 100%)',
    borderColor: 'rgba(56, 189, 248, 0.9)',
    glowColor: 'rgba(37, 99, 235, 0.32)',
    innerGlowColor: 'rgba(56, 189, 248, 0.26)',
    badgeTextColor: '#ffffff',
    swatchClass: 'from-blue-600 to-slate-950',
  },
  {
    id: 'Grand Sale',
    name: 'Grand Sale',
    nameKa: 'გრანდიოზული ფასდაკლება (Grand Sale)',
    headerText: 'GRAND SALE',
    subText: 'SPECIAL OFFER',
    fallbackMainText: 'GRAND',
    fallbackOffText: 'SALE',
    description: 'Vibrant crimson red campaign badge with bold white figures.',
    descriptionKa: 'მკვეთრი კარმინისფერი წითელი ფასდაკლების ბეიჯი.',
    headerBg: 'linear-gradient(180deg, #e11d48 0%, #be123c 100%)',
    bodyBg: 'linear-gradient(180deg, #881337 0%, #4c0519 100%)',
    borderColor: 'rgba(253, 164, 175, 0.85)',
    glowColor: 'rgba(225, 29, 72, 0.28)',
    innerGlowColor: 'rgba(251, 113, 133, 0.25)',
    badgeTextColor: '#ffffff',
    swatchClass: 'from-rose-600 to-rose-950',
  },
  {
    id: 'Flash Sale',
    name: 'Flash Sale',
    nameKa: 'ფლეშ ფასდაკლება (Flash Sale)',
    headerText: 'FLASH SALE',
    subText: 'HURRY UP',
    fallbackMainText: 'FLASH',
    fallbackOffText: 'SALE',
    description: 'High-urgency amber-orange & dark charcoal flash badge.',
    descriptionKa: 'ნარინჯისფერ-ქარვისფერი სწრაფი ფასდაკლების ბეიჯი.',
    headerBg: 'linear-gradient(180deg, #f97316 0%, #ea580c 100%)',
    bodyBg: 'linear-gradient(180deg, #18181b 0%, #09090b 100%)',
    borderColor: 'rgba(251, 191, 36, 0.9)',
    glowColor: 'rgba(249, 115, 22, 0.3)',
    innerGlowColor: 'rgba(251, 191, 36, 0.24)',
    badgeTextColor: '#ffffff',
    swatchClass: 'from-orange-500 to-zinc-950',
  },
  {
    id: 'Hot Deal',
    name: 'Hot Deal',
    nameKa: 'ცხელი შეთავაზება (Hot Deal)',
    headerText: 'HOT DEAL',
    subText: 'TOP PICK',
    fallbackMainText: 'HOT',
    fallbackOffText: 'DEAL',
    description: 'Fiery red-to-obsidian promo badge for top-converting picks.',
    descriptionKa: 'ცეცხლოვანი წითელი ბეიჯი საუკეთესო შეთავაზებებისთვის.',
    headerBg: 'linear-gradient(180deg, #ef4444 0%, #dc2626 100%)',
    bodyBg: 'linear-gradient(180deg, #1f1215 0%, #111827 100%)',
    borderColor: 'rgba(252, 165, 165, 0.85)',
    glowColor: 'rgba(239, 68, 68, 0.28)',
    innerGlowColor: 'rgba(248, 113, 113, 0.22)',
    badgeTextColor: '#ffffff',
    swatchClass: 'from-red-500 to-slate-900',
  },
  {
    id: 'Holiday Sale',
    name: 'Holiday Sale',
    nameKa: 'სადღესასწაულო ფასდაკლება',
    headerText: 'HOLIDAY SALE',
    subText: 'GIFT EVENT',
    fallbackMainText: 'HOLIDAY',
    fallbackOffText: 'SALE',
    description: 'Festive emerald green & deep slate badge with warm gold trim.',
    descriptionKa: 'სადღესასწაულო ზურმუხტისფერი ბეიჯი ოქროსფერი კანტით.',
    headerBg: 'linear-gradient(180deg, #059669 0%, #047857 100%)',
    bodyBg: 'linear-gradient(180deg, #06281e 0%, #041510 100%)',
    borderColor: 'rgba(251, 191, 36, 0.9)',
    glowColor: 'rgba(16, 185, 129, 0.26)',
    innerGlowColor: 'rgba(251, 191, 36, 0.22)',
    badgeTextColor: '#ffffff',
    swatchClass: 'from-emerald-600 to-emerald-950',
  },
];

export const EDIT_PRODUCT_BADGE_OPTIONS: { value: string; labelEn: string; labelKa: string }[] = [
  { value: '', labelEn: 'None (Off)', labelKa: 'არცერთი (გამორთული)' },
  { value: 'Black Friday', labelEn: 'Black Friday', labelKa: 'Black Friday (შავი პარასკევი)' },
  { value: 'Cyber Monday', labelEn: 'Cyber Monday', labelKa: 'Cyber Monday (კიბერ ორშაბათი)' },
  { value: 'Grand Sale', labelEn: 'Grand Sale', labelKa: 'Grand Sale (გრანდიოზული ფასდაკლება)' },
  { value: 'Hot Deal', labelEn: 'Hot Deal', labelKa: 'Hot Deal (ცხელი შეთავაზება)' },
  { value: 'Flash Sale', labelEn: 'Flash Sale', labelKa: 'Flash Sale (ფლეშ ფასდაკლება)' },
  { value: 'Holiday Sale', labelEn: 'Holiday Sale', labelKa: 'Holiday Sale (სადღესასწაულო)' },
  { value: 'New Arrival', labelEn: 'New Arrival', labelKa: 'New Arrival (ახალი დამატებული)' },
  { value: 'Best Seller', labelEn: 'Best Seller', labelKa: 'Best Seller (ბესტსელერი)' },
  { value: 'Trending', labelEn: 'Trending', labelKa: 'Trending (პოპულარული)' },
  { value: 'Sale', labelEn: 'Sale', labelKa: 'Sale (ფასდაკლება)' },
];

export interface PromotionConfig {
  globalEnabled: boolean;
  activeCampaign: PromotionCampaignId;
  productOverrides: Record<string, string>;
  updatedAt: string;
}

export const PROMOTION_STORAGE_KEY = 'dbuy_promotions_config';

export const DEFAULT_PROMOTION_CONFIG: PromotionConfig = {
  globalEnabled: true,
  activeCampaign: 'Black Friday',
  productOverrides: {},
  updatedAt: new Date().toISOString(),
};

export const isValidCampaignId = (val: unknown): val is PromotionCampaignId => {
  return PROMOTION_CAMPAIGNS.some((c) => c.id === val);
};

export const getCampaignPreset = (badgeLabel?: string | null): PromotionCampaignPreset | null => {
  if (!badgeLabel) return null;
  const normalized = badgeLabel.trim().toLowerCase();
  if (normalized === 'sale') {
    return PROMOTION_CAMPAIGNS.find((c) => c.id === 'Grand Sale') || null;
  }
  return (
    PROMOTION_CAMPAIGNS.find(
      (c) => c.id.toLowerCase() === normalized || c.headerText.toLowerCase() === normalized
    ) || null
  );
};

export const isPromotionalSaleBadge = (badgeLabel?: string | null): boolean => {
  if (!badgeLabel) return false;
  const normalized = badgeLabel.trim().toLowerCase();
  if (!normalized) return false;
  if (getCampaignPreset(badgeLabel)) return true;
  return (
    normalized === 'sale' ||
    normalized.includes('sale') ||
    normalized.includes('deal') ||
    normalized.includes('friday') ||
    normalized.includes('monday')
  );
};

export const loadPromotionConfig = (): PromotionConfig => {
  if (typeof window === 'undefined') return { ...DEFAULT_PROMOTION_CONFIG };
  try {
    const raw = localStorage.getItem(PROMOTION_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PROMOTION_CONFIG };
    const parsed = JSON.parse(raw);
    return {
      globalEnabled:
        typeof parsed?.globalEnabled === 'boolean'
          ? parsed.globalEnabled
          : DEFAULT_PROMOTION_CONFIG.globalEnabled,
      activeCampaign: isValidCampaignId(parsed?.activeCampaign)
        ? parsed.activeCampaign
        : DEFAULT_PROMOTION_CONFIG.activeCampaign,
      productOverrides:
        parsed?.productOverrides && typeof parsed.productOverrides === 'object'
          ? parsed.productOverrides
          : {},
      updatedAt:
        typeof parsed?.updatedAt === 'string'
          ? parsed.updatedAt
          : new Date().toISOString(),
    };
  } catch {
    return { ...DEFAULT_PROMOTION_CONFIG };
  }
};

export const savePromotionConfigToStorage = (config: PromotionConfig): void => {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PROMOTION_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
};

export const getProductDiscountPercent = (product: {
  price?: number;
  origPrice?: number;
  originalPrice?: number;
  original_price?: number | null;
}): number => {
  const price = Number(product.price) || 0;
  const orig = Number(product.origPrice ?? product.originalPrice ?? product.original_price ?? 0);
  if (orig > 0 && price > 0 && orig > price) {
    return Math.round(((orig - price) / orig) * 100);
  }
  return 0;
};

/**
 * Resolves the active badge label for a product, respecting:
 * 1. Explicit per-product override in `promotionConfig.productOverrides` (including '' = None/Off)
 * 2. Global Master Toggle (`promotionConfig.globalEnabled` -> `promotionConfig.activeCampaign`)
 * 3. Clean hidden state (`''`) when Master Toggle is OFF and no individual override is set
 */
export const resolveEffectiveProductBadge = (
  product: Pick<Product, 'id' | 'badge'>,
  promotionConfig?: PromotionConfig | null
): string => {
  const config = promotionConfig || DEFAULT_PROMOTION_CONFIG;
  const prodId = String(product?.id || '');

  if (prodId && Object.prototype.hasOwnProperty.call(config.productOverrides || {}, prodId)) {
    return config.productOverrides[prodId] || '';
  }

  if (config.globalEnabled) {
    return config.activeCampaign;
  }

  return '';
};

/**
 * Determines whether a product belongs in the "Sales" storefront view:
 * True if it has an active promotional/sale badge enabled OR if it is a discounted item.
 */
export const isProductOnSale = (
  product: Product,
  promotionConfig?: PromotionConfig | null
): boolean => {
  const effectiveBadge = resolveEffectiveProductBadge(product, promotionConfig);
  if (isPromotionalSaleBadge(effectiveBadge)) {
    return true;
  }
  const discount = getProductDiscountPercent(product);
  return Boolean(product.isDeal || product.hasDiscount || discount > 0);
};

export const isItemDiscounted = (
  product: {
    price?: number;
    origPrice?: number;
    originalPrice?: number;
    original_price?: number | null;
    isDeal?: boolean;
    hasDiscount?: boolean;
  },
  promotionConfig?: PromotionConfig | null
): boolean => {
  if (!product) return false;
  if (product.isDeal || product.hasDiscount) return true;
  const price = Number(product.price) || 0;
  const orig = Number(product.origPrice ?? product.originalPrice ?? product.original_price ?? 0);
  if (orig > price && price > 0) return true;
  if (isProductOnSale(product as Product, promotionConfig) && orig > price) return true;
  return false;
};

export const calculateCartTotals = (
  cart: Array<{ product: any; quantity: number }>,
  promoCode: string,
  promoDiscountPercent: number,
  promotionConfig?: PromotionConfig | null
) => {
  let subtotal = 0;
  let fullPriceSubtotal = 0;
  let discountedSubtotal = 0;

  const safeCart = Array.isArray(cart) ? cart : [];

  for (const item of safeCart) {
    const unitPrice = Number(item.product?.price) || 0;
    const qty = Number(item.quantity) || 1;
    const itemTotal = unitPrice * qty;
    subtotal += itemTotal;

    if (isItemDiscounted(item.product, promotionConfig)) {
      discountedSubtotal += itemTotal;
    } else {
      fullPriceSubtotal += itemTotal;
    }
  }

  let discount = 0;
  let promoValidOnCart = true;
  let promoNotice = '';

  const cleanCode = (promoCode || '').trim().toUpperCase();

  if (cleanCode && (promoDiscountPercent > 0 || cleanCode === 'SAVE20' || cleanCode === 'DBUY10')) {
    const effectivePercent = cleanCode === 'SAVE20' ? 20 : cleanCode === 'DBUY10' ? 10 : promoDiscountPercent;

    if (fullPriceSubtotal === 0 && safeCart.length > 0) {
      promoValidOnCart = false;
      discount = 0;
      promoNotice = 'This promo code is not valid on already discounted items.';
    } else if (discountedSubtotal > 0 && fullPriceSubtotal > 0) {
      discount = (fullPriceSubtotal * effectivePercent) / 100;
      promoNotice = 'Promo code applied to full-price items only. Additional discounts do not apply to sale items.';
    } else {
      discount = (fullPriceSubtotal * effectivePercent) / 100;
    }
  }

  const isFreeShipping = subtotal >= 50 || cleanCode === 'FREESHIP';
  const shipping = safeCart.length === 0 ? 0 : isFreeShipping ? 0 : 5.99;
  const tax = subtotal > 0 ? Math.max(0, (subtotal - discount) * 0.05) : 0;
  const total = Math.max(0, subtotal - discount + shipping + tax);

  return {
    subtotal: Math.round(subtotal * 100) / 100,
    fullPriceSubtotal: Math.round(fullPriceSubtotal * 100) / 100,
    discountedSubtotal: Math.round(discountedSubtotal * 100) / 100,
    discount: Math.round(discount * 100) / 100,
    shipping,
    tax: Math.round(tax * 100) / 100,
    total: Math.round(total * 100) / 100,
    promoValidOnCart,
    promoNotice,
  };
};

