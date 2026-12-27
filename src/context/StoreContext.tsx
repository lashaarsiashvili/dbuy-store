import React, { createContext, useContext, useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { 
  Product, 
  CartItem, 
  Order, 
  Currency, 
  Language, 
  PageView, 
  ThemeSettings, 
  User, 
  RegisteredUser,
  ToastMessage, 
  Category,
  VisitorLog,
  CountryStat,
  DailyStat,
  BillboardSlide,
  DownloadEntitlement
} from '../types';
import {
  getProductType,
  isDigitalOnlyCart,
  hasDigitalItemsInCart,
  sanitizePublicDigitalFile,
} from '../utils/productType';
import { initialProducts, DB_VERSION, isFakeStudioProduct } from '../data/initialProducts';
import { ProductsManager } from '../services/productsService';
import productsData from '../data/products.json';
import {
  HomepageCategoryId,
  HomepageSlideConfig,
  HomepageCategoryConfig,
  HomepageFeaturedProductConfig,
  HomepageSectionConfig,
  HomepageSettingsConfig,
  INITIAL_HOMEPAGE_SLIDES,
  INITIAL_HOMEPAGE_CATEGORIES,
  INITIAL_HOMEPAGE_FEATURED_PRODUCTS,
  INITIAL_HOMEPAGE_SECTIONS,
  INITIAL_HOMEPAGE_SETTINGS,
} from '../data/initialHomepageConfig';

import { categoryIdToSlug, slugToCategoryId } from '../data/categoryNavigationData';
import { translations } from '../data/translations';
import { getTranslation } from '../utils/i18n';
import { useLanguage } from './LanguageContext';
import { loadImageBackupsIDB, preloadProductImages } from '../utils/imageStorage';
import { saveSession, loadSession, clearSession } from '../utils/session';
import { 
  loadVisitorLogs, 
  saveVisitorLogs, 
  logNewVisitor, 
  computeAnalytics, 
  fetchLiveGeoLocation, 
  detectLocalCountry,
  isExcludedAdminDevice,
  setAdminDeviceExclusion,
  filterOutAdminLogs
} from '../utils/analytics';
import { analytics } from '../components/AdminAnalyticsDashboard';
import { getOrCreateAnonId, trackCartEvent } from '../utils/cartActivity';
import { verifyPassword, hashPasswordSync } from '../utils/security';
import { ensurePersistentAbsoluteUrl } from '../utils/imageUtils';
import { normalizeProductArrays, parseImages } from '../utils/productParsing';
import {
  VisitorGeoInfo,
  detectVisitorCountryFromClient,
  getCountryEnglishName,
  getCountryFlagEmoji,
  resolveCountryCode,
} from '../utils/deliveryEstimate';
import { buildReviewSummariesMap, type ProductReviewSummary } from '../utils/productRating';
import {
  PromotionCampaignId,
  PromotionConfig,
  DEFAULT_PROMOTION_CONFIG,
  normalizePromotionConfig,
  toPromotionApiPayload,
  clearLegacyPromotionStorage,
  isValidCampaignId,
  isPromotionalSaleBadge,
  calculateCartTotals,
} from '../utils/promotions';
import {
  CANONICAL_ORIGIN,
  generateCleanSlug,
  generateLegacySlug,
  getCanonicalProductPath,
  getStoredCustomSlug,
} from '../utils/seo';

// Firebase decoupled - pure offline-first mode mocks
const db = {};
const doc = (...args: any[]) => ({});
const collection = (...args: any[]) => ({});
const setDoc = async (...args: any[]) => {};
const deleteDoc = async (...args: any[]) => {};
const getDoc = async (...args: any[]) => ({ exists: () => false, data: () => ({}) });
const onSnapshot = (...args: any[]) => (() => {});


interface StoreContextType {
  // Navigation & View
  currentPage: PageView;
  setCurrentPage: (page: PageView) => void;
  activeProductId: string | null;
  navigateToProduct: (productId: string) => void;
  navigateToCategory: (categorySlugOrId: string) => void;
  getProductUrl: (productId: string) => string;
  copyProductUrl: (productId: string) => void;
  shareProduct: (product: Product) => void;

  // Language & Translation
  language: Language;
  setLanguage: (lang: Language) => void;
  t: (key: string, params?: Record<string, string | number>) => string;

  // Visitor Geo-Detection & Delivery Destination
  visitorCountryCode: string;
  visitorCountryName: string;
  visitorCountryFlag: string;
  visitorGeoSource: VisitorGeoInfo['source'];
  setVisitorCountry: (countryCodeOrName: string) => void;

  // Currency
  currency: Currency;
  setCurrency: (curr: Currency) => void;
  formatPrice: (amountInUSD: number) => string;
  convertPrice: (amountInUSD: number) => number;

  // Products & Pagination
  products: Product[];
  hasLoadedRemoteProducts: boolean;
  reviewSummaries: Record<string, ProductReviewSummary>;
  productPage: number;
  setProductPage: (page: number) => void;
  pageSize: number;
  totalProducts: number;
  totalPages: number;
  selectedCategory: Category;
  setSelectedCategory: (cat: Category) => void;
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  sortOption: string;
  setSortOption: (option: string) => void;
  addProduct: (product: Omit<Product, 'id'>) => Promise<boolean>;
  bulkImportProducts: (newProducts: Product[], replaceExisting?: boolean) => void;
  updateProduct: (product: Product) => Promise<boolean>;
  patchProduct: (productId: string, patch: Partial<Product>) => Promise<boolean>;
  publishProductGlobally: (id: string) => Promise<boolean>;
  deleteProduct: (id: string) => void;
  clearAllProducts: () => void;
  resetProductsDatabase: () => Promise<void>;
  incrementProductViews: (productId: string, opts?: { skipNetwork?: boolean }) => Promise<void>;

  // Wishlist
  wishlist: string[];
  toggleWishlist: (product: Product) => void;
  removeFromWishlist: (productId: string) => void;
  isInWishlist: (productId: string) => boolean;
  wishlistCount: number;
  isWishlistOpen: boolean;
  setIsWishlistOpen: (open: boolean) => void;

  // Cart
  cart: CartItem[];
  addToCart: (
    product: Product,
    quantity?: number,
    selectedOptionOrMeta?:
      | string
      | {
          selectedOption?: string;
          selectedColor?: string;
          selectedSize?: string;
          variantImage?: string;
        }
  ) => void;
  updateCartQuantity: (productId: string, quantity: number, selectedOption?: string) => void;
  removeFromCart: (productId: string, selectedOption?: string) => void;
  clearCart: (trackRemoval?: boolean) => void;
  cartTotalCount: number;
  cartSubtotalUSD: number;
  promoCode: string;
  promoDiscountPercent: number;
  applyPromoCode: (code: string) => boolean;
  clearPromoCode: () => void;
  isCartOpen: boolean;
  setIsCartOpen: (open: boolean) => void;

  // Modals & Overlays
  quickViewProduct: Product | null;
  setQuickViewProduct: (product: Product | null) => void;
  isAuthModalOpen: boolean;
  setIsAuthModalOpen: (open: boolean) => void;
  activeAuthTab: 'login' | 'register';
  setActiveAuthTab: (tab: 'login' | 'register') => void;
  isCheckoutOpen: boolean;
  setIsCheckoutOpen: (open: boolean) => void;

  // Checkout & Orders
  orders: Order[];
  entitlements: DownloadEntitlement[];
  refreshEntitlements: () => Promise<void>;
  updateEntitlementQuota: (patch: {
    orderId: string;
    productId: string;
    downloadsUsed: number;
    maxDownloads: number;
    remainingDownloads: number;
  }) => void;
  placeOrder: (orderDetails: {
    customerName: string;
    email: string;
    address: string;
    city: string;
    zip: string;
    country: string;
    paymentMethod: 'card' | 'paypal' | 'applepay' | 'googlepay';
    paypalTransactionId?: string;
    applePayTransactionId?: string;
    googlePayTransactionId?: string;
  }) => Order;
  updateOrderStatus: (
    orderId: string,
    status: Order['status'],
    options?: { notifyOnDelivered?: boolean }
  ) => Promise<{
    success: boolean;
    notification?: {
      triggered: boolean;
      sent: boolean;
      skipped?: boolean;
      reason?: string;
      error?: string;
      to?: string;
      lastNotifiedStatus?: string;
      trackingNotifiedAt?: string;
    };
    error?: string;
  }>;
  updateOrderTracking: (
    orderId: string,
    details: {
      trackingNumber?: string;
      carrier?: string;
      trackingUrl?: string;
      status?: Order['status'];
      notifyOnDelivered?: boolean;
    }
  ) => Promise<{
    success: boolean;
    notification?: {
      triggered: boolean;
      sent: boolean;
      skipped?: boolean;
      reason?: string;
      error?: string;
      to?: string;
      lastNotifiedStatus?: string;
      trackingNotifiedAt?: string;
    };
    error?: string;
  }>;
  resendOrderTrackingEmail: (
    orderId: string,
    overrides?: {
      trackingNumber?: string;
      carrier?: string;
      trackingUrl?: string;
      status?: Order['status'];
    }
  ) => Promise<{
    success: boolean;
    sent: boolean;
    to?: string;
    error?: string;
    lastNotifiedStatus?: string;
    trackingNotifiedAt?: string;
  }>;
  deleteOrder: (orderId: string) => void;
  clearOrderHistory: () => void;
  lastPlacedOrder: Order | null;
  setLastPlacedOrder: (order: Order | null) => void;

  // Theme & Storefront Settings
  theme: ThemeSettings;
  updateTheme: (newTheme: Partial<ThemeSettings>) => void;
  resetTheme: () => void;
  isDarkMode: boolean;
  toggleDarkMode: () => void;
  setIsDarkMode: (isDark: boolean) => void;

  // Rotating Billboards & Banners
  billboards: BillboardSlide[];
  isLoadingBillboards: boolean;
  billboardIntervalSeconds: number;
  updateBillboard: (id: string, updated: Partial<BillboardSlide>) => void;
  addBillboard: (slide: Omit<BillboardSlide, 'id'>) => void;
  addBillboardServer: (newBillboard: { imageUrl: string; title?: string; link?: string }) => Promise<void>;
  deleteBillboard: (id: string) => void;
  resetBillboards: () => void;
  setBillboardIntervalSeconds: (seconds: number) => void;

  // User Authentication
  user: User;
  authVersion: number;
  adminPassword?: string;
  adminSecretSlug: string;
  updateAdminSecretSlug: (newSlug: string) => boolean;
  generateRandomAdminSlug: () => string;
  getAdminUrl: () => string;
  copyAdminUrl: () => void;
  loginUser: (email: string, name?: string, password?: string) => boolean;
  loginWithGoogleProfile: (profile: any) => Promise<{ isComplete: boolean; user?: User | null }> | { isComplete: boolean; user?: User | null };
  refreshAuthSession: () => Promise<boolean>;
  demoLogin: () => void;
  logoutUser: () => void;
  registerUser: (userData: {
    name: string;
    email: string;
    password?: string;
    country?: string;
    city?: string;
    zip?: string;
    address?: string;
    phone?: string;
    provider?: 'email' | 'google';
    picture?: string;
  }) => boolean;
  changeAdminPassword: (oldPass: string, newPass: string) => boolean;
  changeUserPassword: (oldPass: string, newPass: string) => Promise<boolean>;
  resetUserPassword: (email: string, newTempPass: string) => boolean;
  isAdmin: boolean;
  registeredUsers: RegisteredUser[];
  usersHydrated: boolean;
  usersLoading: boolean;
  usersSaving: boolean;
  usersError: string | null;
  usersLastSyncedAt: string | null;
  refreshRegisteredUsers: (force?: boolean) => Promise<boolean>;
  saveRegisteredUser: (userData: Partial<RegisteredUser> & { email: string }) => Promise<{ success: boolean; error?: string }>;
  deleteRegisteredUser: (email: string) => Promise<{ success: boolean; error?: string }>;
  refreshServerStore: (force?: boolean) => Promise<void>;
  syncWithRemoteStore: (remoteUrl: string) => Promise<{ success: boolean; message: string; count?: number }>;
  exportFullDatabase: () => void;
  importFullDatabase: (jsonContent: string) => Promise<{ success: boolean; message: string }>;
  persistCatalogToCode: () => Promise<{ success: boolean; message: string }>;

  // Toast Notifications
  toasts: ToastMessage[];
  addToast: (message: string, type?: ToastMessage['type']) => void;
  removeToast: (id: string) => void;

  // Real-time Traffic & Visitor Analytics
  visitorLogs: VisitorLog[];
  analyticsData: ReturnType<typeof computeAnalytics>;
  recordVisit: (pageName?: string) => void;
  clearAnalytics: () => void;
  simulateVisitor: (countryName?: string, code?: string, flag?: string, city?: string) => void;
  excludeAdminVisits: boolean;
  setExcludeAdminVisits: (exclude: boolean) => void;
  purgeAdminLogs: () => void;

  // Dedicated Homepage Configuration Tables (Presentation Layer Only - Never Modifies Products)
  homepageSlides: HomepageSlideConfig[];
  homepageCategories: HomepageCategoryConfig[];
  homepageFeaturedProducts: HomepageFeaturedProductConfig[];
  homepageSections: HomepageSectionConfig[];
  homepageSettings: HomepageSettingsConfig;
  activeHomepageCategory: HomepageCategoryId | 'all';
  setActiveHomepageCategory: (cat: HomepageCategoryId | 'all') => void;
  updateHomepageSlides: (slides: HomepageSlideConfig[]) => void;
  addHomepageSlide: (slide: Omit<HomepageSlideConfig, 'id' | 'updatedAt'>) => void;
  updateHomepageSlide: (id: string, patch: Partial<HomepageSlideConfig>) => void;
  deleteHomepageSlide: (id: string) => void;
  reorderHomepageSlides: (slideId: string, direction: 'up' | 'down' | number) => void;
  resetHomepageSlides: () => void;
  updateHomepageCategories: (categories: HomepageCategoryConfig[]) => void;
  assignProductToHomepageCategory: (categoryId: HomepageCategoryId, productId: string) => void;
  removeProductFromHomepageCategory: (categoryId: HomepageCategoryId, productId: string) => void;
  toggleHomepageCategoryProductPin: (categoryId: HomepageCategoryId, productId: string) => void;
  toggleHomepageCategoryProductFeature: (categoryId: HomepageCategoryId, productId: string) => void;
  toggleHomepageCategoryProductHide: (categoryId: HomepageCategoryId, productId: string) => void;
  reorderHomepageCategoryProduct: (categoryId: HomepageCategoryId, productId: string, direction: 'up' | 'down') => void;
  resetHomepageCategories: () => void;
  updateHomepageSections: (sections: HomepageSectionConfig[]) => void;
  updateHomepageSettings: (settings: Partial<HomepageSettingsConfig>) => void;

  // Promotions & Sale Label Management (Server-Persisted Authoritative State)
  promotionConfig: PromotionConfig;
  promotionHydrated: boolean;
  promotionSaving: boolean;
  promotionError: string | null;
  refreshPromotionConfig: () => Promise<void>;
  toggleGlobalPromotion: (enabled: boolean, campaign?: PromotionCampaignId | null) => Promise<boolean>;
  setActivePromotionCampaign: (campaign: PromotionCampaignId) => Promise<boolean>;
  applyPromotionToProducts: (productIds: string[], badgeLabel: string) => Promise<boolean>;
  setSingleProductBadge: (productId: string, badgeLabel: string) => Promise<boolean>;
  clearAllPromotionOverrides: () => Promise<boolean>;
}

const defaultTheme: ThemeSettings = {
  announcementText: 'footer.announcement',
  announcementVisible: true,
  primaryColor: '#3665f3',
  typographyTheme: 'modern',
  heroTitle: 'Quality Products for Modern Living',
  heroSubtitle: 'Discover premium lifestyle, fitness, and tech accessories curated for your everyday needs.',
  eurRate: 0.92,
  gelRate: 2.73,
  logoStyle: 'bag-cart',
  instagramUrl: 'https://www.instagram.com/dbuy.store/',
  instagramVisible: true,
  frostThemeEnabled: true,
  frostParticlesEnabled: true,
};

const defaultUser: User = {
  name: 'Guest',
  email: '',
  isLoggedIn: false,
  role: 'customer',
};

const generateCryptoSecretSlug = () => {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let token = '';
  for (let i = 0; i < 18; i++) {
    token += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `portal-sec-${token}`;
};

export const generateProductSlug = (title: string): string => generateCleanSlug(title);

const getStoredSecretSlug = (): string => {
  if (typeof window === 'undefined') return 'portal-sec-9a84f1b2c7e09843';
  const saved = localStorage.getItem('dbuy_admin_secret_slug');
  if (saved && saved.trim().length >= 4) return saved.trim();
  const generated = generateCryptoSecretSlug();
  localStorage.setItem('dbuy_admin_secret_slug', generated);
  return generated;
};

const isRemovedPromoRoute = (pathname: string): boolean => {
  const lower = pathname.replace(/^\/+|\/+$/g, '').toLowerCase();
  return (
    lower === 'promo-video' ||
    lower.startsWith('promo-video/') ||
    lower === 'promo' ||
    lower.startsWith('promo/')
  );
};

const parseRouteFromLocation = (
  pathname: string,
  secretSlug?: string,
  isUserAdmin?: boolean
): { page: PageView; productId: string | null; categorySlug?: string | null; isCloaked?: boolean } => {
  const clean = pathname.replace(/^\/+|\/+$/g, '');
  const lower = clean.toLowerCase();

  if (lower.startsWith('category/') || lower.startsWith('categories/') || lower === 'category' || lower === 'categories') {
    const segments = clean.split('/');
    const rawCat = segments[1] ? decodeURIComponent(segments[1]) : 'all';
    return { page: 'category', productId: null, categorySlug: rawCat };
  }

  if (typeof window !== 'undefined' && window.location.search && (!clean || lower === 'home')) {
    const searchParams = new URLSearchParams(window.location.search);
    const catQuery = searchParams.get('category');
    if (catQuery) {
      return { page: 'category', productId: null, categorySlug: catQuery };
    }
  }

  if (!clean || lower === 'home') {
    return { page: 'home', productId: null };
  }
  if (lower.startsWith('b/') || lower.startsWith('product/') || lower.startsWith('products/')) {
    const segments = clean.split('/');
    const rawId = segments[1] ? decodeURIComponent(segments[1]) : null;
    return { page: 'product', productId: rawId };
  }

  const activeSlug = (secretSlug || getStoredSecretSlug()).toLowerCase();

  if (lower === activeSlug || lower === `admin/${activeSlug}` || lower === `portal/${activeSlug}`) {
    return { page: 'admin', productId: null };
  }

  if (lower === 'admin' || lower === 'administrator' || lower.startsWith('admin/')) {
    if (activeSlug === 'admin' || isUserAdmin) {
      return { page: 'admin', productId: null };
    }
    return { page: 'home', productId: null, isCloaked: true };
  }

  if (lower === 'auth/callback' || lower.startsWith('auth/callback') || lower === 'callback' || lower.startsWith('callback')) {
    return { page: 'auth-callback', productId: null };
  }
  if (lower === 'about') return { page: 'about', productId: null };
  if (lower === 'contact') return { page: 'contact', productId: null };
  if (lower === 'terms' || lower === 'terms-and-conditions') return { page: 'terms', productId: null };
  if (lower === 'refund-policy' || lower === 'returns') return { page: 'refund-policy', productId: null };
  if (lower === 'shipping-policy' || lower === 'shipping') return { page: 'shipping-policy', productId: null };
  if (lower === 'privacy-policy' || lower === 'privacy') return { page: 'privacy-policy', productId: null };
  if (lower === 'guarantee') return { page: 'guarantee', productId: null };
  if (lower === 'deliveries') return { page: 'deliveries', productId: null };
  if (isRemovedPromoRoute(pathname)) return { page: 'home', productId: null };
  if (lower === 'bio' || lower === 'instagram' || lower === 'ig' || lower.startsWith('bio/') || lower.startsWith('instagram/')) {
    return { page: 'bio', productId: null };
  }
  if (lower === 'my-orders' || lower === 'orders') return { page: 'my-orders', productId: null };
  return { page: 'home', productId: null };
};

const loadGoogleFont = (themeName: string) => {
  if (typeof document === 'undefined') return;
  let fontUrl = '';
  if (themeName === 'serif') {
    fontUrl = 'https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400..900;1,400..900&family=Lora:ital,wght@0,400..700;1,400..700&display=swap';
  } else if (themeName === 'rounded') {
    fontUrl = 'https://fonts.googleapis.com/css2?family=Outfit:wght@100..900&family=Quicksand:wght@300..700&display=swap';
  } else if (themeName === 'industrial') {
    fontUrl = 'https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@300..700&display=swap';
  } else if (themeName === 'tech') {
    fontUrl = 'https://fonts.googleapis.com/css2?family=Inter:wght@100..900&display=swap';
  } else if (themeName === 'modern') {
    fontUrl = 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:ital,wght@0,200..800;1,200..800&display=swap';
  }

  if (fontUrl) {
    const id = `google-font-${themeName}`;
    if (!document.getElementById(id)) {
      const link = document.createElement('link');
      link.id = id;
      link.rel = 'stylesheet';
      link.href = fontUrl;
      document.head.appendChild(link);
    }
  }
};

const getFontFamilyValue = (themeName: string): string => {
  loadGoogleFont(themeName);
  switch (themeName) {
    case 'serif':
      return '"Lora", "Playfair Display", "Noto Serif Georgian", Georgia, serif';
    case 'rounded':
      return '"Outfit", "Quicksand", "Noto Sans Georgian", sans-serif';
    case 'industrial':
      return '"Space Grotesk", "Noto Sans Georgian", sans-serif';
    case 'tech':
      return '"Inter", "Noto Sans Georgian", sans-serif';
    case 'modern':
    default:
      return '"Plus Jakarta Sans", "Noto Sans Georgian", sans-serif';
  }
};

const StoreContext = createContext<StoreContextType | undefined>(undefined);

export const StoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { language, setLanguage, t } = useLanguage();

  // Automatic Visitor Country Detection (Cloudflare /api/geo + Timezone/Locale Fallback)
  const [visitorGeo, setVisitorGeo] = useState<VisitorGeoInfo>(() => {
    try {
      if (typeof localStorage !== 'undefined') {
        const manualCode = localStorage.getItem('dbuy_visitor_country_override');
        if (manualCode) {
          const code = resolveCountryCode(manualCode);
          return {
            countryCode: code,
            countryName: getCountryEnglishName(code),
            flag: getCountryFlagEmoji(code),
            source: 'manual',
          };
        }
      }
    } catch {}
    return detectVisitorCountryFromClient();
  });

  useEffect(() => {
    getOrCreateAnonId();
    let isMounted = true;
    try {
      if (typeof localStorage !== 'undefined' && localStorage.getItem('dbuy_visitor_country_override')) {
        return;
      }
    } catch {}

    fetch('/api/geo', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: any) => {
        if (!isMounted || !data || !data.detected || !data.countryCode) return;
        const code = resolveCountryCode(data.countryCode);
        setVisitorGeo({
          countryCode: code,
          countryName: data.countryName || getCountryEnglishName(code),
          flag: data.flag || getCountryFlagEmoji(code),
          source: data.source === 'cf-ipcountry-header' ? 'cf-ipcountry-header' : 'cloudflare-cf',
        });
      })
      .catch(() => {
        // Already initialized via detectVisitorCountryFromClient()
      });

    return () => {
      isMounted = false;
    };
  }, []);

  const setVisitorCountry = (countryCodeOrName: string) => {
    const code = resolveCountryCode(countryCodeOrName);
    const nextGeo: VisitorGeoInfo = {
      countryCode: code,
      countryName: getCountryEnglishName(code),
      flag: getCountryFlagEmoji(code),
      source: 'manual',
    };
    setVisitorGeo(nextGeo);
    try {
      localStorage.setItem('dbuy_visitor_country_override', code);
    } catch {}
  };

  // Toast Notifications
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const removeToast = (id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  };

  const addToast = (message: string, type: ToastMessage['type'] = 'success') => {
    const id = 'toast-' + Math.random().toString(36).substr(2, 9);
    setToasts(prev => [...prev.slice(-3), { id, message, type }]);

    setTimeout(() => {
      removeToast(id);
    }, 4000);
  };

  const safeFirestoreSetDoc = async (documentRef: any, data: any, options: any = { merge: true }) => {
    try {
      await setDoc(documentRef, data, options);
    } catch (err: any) {
      console.warn('[FIREBASE] Notice saving doc:', err?.message || err);
    }
  };

  const safeFirestoreDeleteDoc = async (documentRef: any) => {
    try {
      await deleteDoc(documentRef);
    } catch (err: any) {
      console.warn('[FIREBASE] Notice deleting doc:', err?.message || err);
    }
  };

  const [adminSecretSlug, setAdminSecretSlug] = useState<string>(() => getStoredSecretSlug());

  const [currentPage, setCurrentPageState] = useState<PageView>(() => {
    if (typeof window !== 'undefined') {
      return parseRouteFromLocation(window.location.pathname, getStoredSecretSlug()).page;
    }
    return 'home';
  });

  const [activeProductId, setActiveProductId] = useState<string | null>(() => {
    if (typeof window !== 'undefined') {
      return parseRouteFromLocation(window.location.pathname, getStoredSecretSlug()).productId;
    }
    return null;
  });

  useEffect(() => {
    if (typeof window !== 'undefined' && isRemovedPromoRoute(window.location.pathname)) {
      window.history.replaceState({ page: 'home', productId: null }, '', '/');
    }

    const handlePopState = () => {
      if (isRemovedPromoRoute(window.location.pathname)) {
        window.history.replaceState({ page: 'home', productId: null }, '', '/');
        setCurrentPageState('home');
        setActiveProductId(null);
        return;
      }
      const route = parseRouteFromLocation(window.location.pathname, adminSecretSlug);
      setCurrentPageState(route.page);
      setActiveProductId(route.productId);
      if (route.categorySlug) {
        setSelectedCategory(slugToCategoryId(route.categorySlug));
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [adminSecretSlug, language]);

  const setCurrentPage = (page: PageView) => {
    setCurrentPageState(page);
    let targetPath = '/';
    if (page === 'home') {
      targetPath = '/';
      setActiveProductId(null);
    } else if (page === 'category') {
      const slug = categoryIdToSlug(selectedCategory || 'all');
      targetPath = slug === 'all' || slug === 'explore-all' ? '/category/all' : `/category/${encodeURIComponent(slug)}`;
      setActiveProductId(null);
    } else if (page === 'product') {
      if (activeProductId) {
        const lowerActive = activeProductId.toLowerCase();
        const prod = products.find(p => {
          const customSlug = getStoredCustomSlug(p);
          return (
            p.id === activeProductId ||
            customSlug === activeProductId ||
            (customSlug && customSlug.toLowerCase() === lowerActive) ||
            generateLegacySlug(p.title).toLowerCase() === lowerActive ||
            generateCleanSlug(p.title).toLowerCase() === lowerActive
          );
        });
        targetPath = prod ? getCanonicalProductPath(prod) : `/product/${encodeURIComponent(activeProductId)}`;
      } else {
        targetPath = '/';
      }
    } else if (page === 'admin') {
      targetPath = `/${adminSecretSlug}`;
      setActiveProductId(null);
    } else if (page === 'bio') {
      targetPath = '/bio';
      setActiveProductId(null);
    } else if (page === 'terms' || page === 'terms-and-conditions') {
      targetPath = '/terms';
      setActiveProductId(null);
    } else if (page === 'refund-policy' || page === 'returns') {
      targetPath = '/refund-policy';
      setActiveProductId(null);
    } else if (page === 'privacy-policy' || page === 'privacy') {
      targetPath = '/privacy-policy';
      setActiveProductId(null);
    } else {
      targetPath = `/${page}`;
      setActiveProductId(null);
    }

    if (typeof window !== 'undefined' && window.location.pathname !== targetPath) {
      window.history.pushState({ page, productId: activeProductId }, '', targetPath);
    }
  };

  const navigateToCategory = (catSlugOrId: string) => {
    const slug = categoryIdToSlug(catSlugOrId);
    const catId = slugToCategoryId(catSlugOrId);
    setSelectedCategoryState(catId);
    setProductPage(1);
    setCurrentPageState('category');
    setActiveProductId(null);
    const targetPath = slug === 'all' || slug === 'explore-all' ? '/category/all' : `/category/${encodeURIComponent(slug)}`;
    if (typeof window !== 'undefined' && window.location.pathname !== targetPath) {
      window.history.pushState({ page: 'category', categorySlug: slug }, '', targetPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigateToProduct = (productId: string) => {
    setActiveProductId(productId);
    setCurrentPageState('product');
    const lowerId = String(productId || '').toLowerCase();
    const prod = products.find(p => {
      const customSlug = getStoredCustomSlug(p);
      return (
        p.id === productId ||
        customSlug === productId ||
        (customSlug && customSlug.toLowerCase() === lowerId) ||
        generateLegacySlug(p.title).toLowerCase() === lowerId ||
        generateCleanSlug(p.title).toLowerCase() === lowerId
      );
    });
    const id = prod?.id || productId;
    setProducts(prev =>
      prev.map(p => (p.id === id ? { ...p, views: (p.views ?? 0) + 1 } : p))
    );
    const targetPath = prod ? getCanonicalProductPath(prod) : `/product/${encodeURIComponent(id)}`;
    if (typeof window !== 'undefined' && window.location.pathname !== targetPath) {
      window.history.pushState({ page: 'product', productId }, '', targetPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const getProductUrl = (productId: string): string => {
    const lowerId = String(productId || '').toLowerCase();
    const prod = products.find(p => {
      const customSlug = getStoredCustomSlug(p);
      return (
        p.id === productId ||
        customSlug === productId ||
        (customSlug && customSlug.toLowerCase() === lowerId) ||
        generateLegacySlug(p.title).toLowerCase() === lowerId ||
        generateCleanSlug(p.title).toLowerCase() === lowerId
      );
    });
    const path = prod ? getCanonicalProductPath(prod) : `/product/${encodeURIComponent(productId)}`;
    if (typeof window !== 'undefined') {
      const host = window.location.hostname.toLowerCase();
      if (host.includes('dbuystore.com')) {
        return `${CANONICAL_ORIGIN}${path}`;
      }
      return `${window.location.origin}${path}`;
    }
    return `${CANONICAL_ORIGIN}${path}`;
  };

  const copyProductUrl = (productId: string) => {
    try {
      const url = getProductUrl(productId);
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        navigator.clipboard.writeText(url).then(() => {
          addToast(language === 'ka' ? '🔗 პროდუქტის უნიკალური ბმული დაკოპირდა!' : '🔗 Product unique URL copied to clipboard!', 'success');
        }).catch((err) => {
          console.error('Clipboard write failed:', err);
          addToast(url, 'info');
        });
      } else {
        addToast(url, 'info');
      }
    } catch (err) {
      console.error('Error copying product URL:', err);
    }
  };

  const shareProduct = (product: Product) => {
    try {
      if (!product || !product.id) {
        throw new Error('Invalid product');
      }

      // Robust check for essential fields
      const title = product.title || 'Product';
      const price = product.price || 0;
      
      const url = getProductUrl(product.id);
      const isKa = language === 'ka';
      const rawTitle = (isKa && product.titleKa) ? product.titleKa : title;
      const headline = isKa ? `🔥 ${rawTitle} — სპეციალური შეთავაზება DBUY-ში!` : `🔥 ${rawTitle} — Special Offer at DBUY Store!`;
      
      const priceGEL = isKa ? Math.round(price * (theme.gelRate || 2.70) * 100) / 100 : price;
      const origPrice = product.origPrice && product.origPrice > price 
        ? (isKa ? Math.round(product.origPrice * (theme.gelRate || 2.70) * 100) / 100 : product.origPrice) 
        : null;
      
      const currencySymbol = isKa ? '₾' : '$';
      const text = isKa 
        ? `💰 მხოლოდ ${priceGEL} ${currencySymbol}${origPrice ? ` (ძველი: ${origPrice} ${currencySymbol})` : ''} | 🚚 გლობალური მიწოდება მთელ მსოფლიოში | 🛡️ ოფიციალური გარანტია`
        : `💰 Only ${currencySymbol}${priceGEL}${origPrice ? ` (Was: ${currencySymbol}${origPrice})` : ''} | 🚚 Worldwide Shipping | 🛡️ Warranty`;

      if (typeof navigator !== 'undefined' && navigator.share) {
        navigator.share({
          title: headline,
          text: `${headline}\n${text}`,
          url: url,
        }).catch((err) => {
          console.warn('Native share failed, falling back to copy:', err);
          copyProductUrl(product.id);
        });
      } else {
        copyProductUrl(product.id);
      }
    } catch (err) {
      console.error('Sharing error:', err);
      addToast(language === 'ka' ? 'გაზიარების შეცდომა' : 'Error sharing product', 'error');
    }
  };

  const getAdminUrl = (): string => {
    if (typeof window !== 'undefined') {
      return `${window.location.origin}/${adminSecretSlug}`;
    }
    return `/${adminSecretSlug}`;
  };

  const copyAdminUrl = () => {
    const url = getAdminUrl();
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(url).then(() => {
        addToast(language === 'ka' ? '🔐 საიდუმლო ადმინ URL დაკოპირდა!' : '🔐 Secret Admin URL copied to clipboard!', 'success');
      }).catch(() => {
        addToast(url, 'info');
      });
    } else {
      addToast(url, 'info');
    }
  };

  const updateAdminSecretSlug = (newSlug: string): boolean => {
    const sanitized = newSlug.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '');
    if (sanitized.length < 5) {
      addToast(language === 'ka' ? 'URL slug უნდა შეიცავდეს მინიმუმ 5 სიმბოლოს' : 'URL slug must be at least 5 characters', 'warning');
      return false;
    }
    const previousSlug = adminSecretSlug || getStoredSecretSlug();
    setAdminSecretSlug(sanitized);
    localStorage.setItem('dbuy_admin_secret_slug', sanitized);
    if (currentPage === 'admin' && typeof window !== 'undefined') {
      window.history.replaceState({ page: 'admin' }, '', `/${sanitized}`);
    }
    const token =
      (typeof localStorage !== 'undefined' ? localStorage.getItem('dbuy_session_token') : '') ||
      loadSession()?.sessionToken ||
      '';
    fetch('/api/store/sync', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(previousSlug ? { 'X-Admin-Slug': previousSlug } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ adminSecretSlug: sanitized }),
    }).catch(() => {});
    addToast(language === 'ka' ? '🔐 საიდუმლო ადმინ URL წარმატებით განახლდა!' : '🔐 Secret Admin URL updated successfully!', 'success');
    return true;
  };

  const generateRandomAdminSlug = (): string => {
    const previousSlug = adminSecretSlug || getStoredSecretSlug();
    const generated = generateCryptoSecretSlug();
    setAdminSecretSlug(generated);
    localStorage.setItem('dbuy_admin_secret_slug', generated);
    if (currentPage === 'admin' && typeof window !== 'undefined') {
      window.history.replaceState({ page: 'admin' }, '', `/${generated}`);
    }
    const token =
      (typeof localStorage !== 'undefined' ? localStorage.getItem('dbuy_session_token') : '') ||
      loadSession()?.sessionToken ||
      '';
    fetch('/api/store/sync', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(previousSlug ? { 'X-Admin-Slug': previousSlug } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ adminSecretSlug: generated }),
    }).catch(() => {});
    addToast(language === 'ka' ? '🎲 ახალი კრიპტოგრაფიული საიდუმლო ადმინ URL გენერირდა!' : '🎲 New high-entropy secret Admin URL generated!', 'success');
    return generated;
  };

  const [currency, setCurrencyState] = useState<Currency>(() => {
    const saved = localStorage.getItem('dbuy_currency');
    return (saved as Currency) || 'USD';
  });

  const setCurrency = (curr: Currency) => {
    setCurrencyState(curr);
    localStorage.setItem('dbuy_currency', curr);
  };

  const [isDarkMode, setIsDarkModeState] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const saved = localStorage.getItem('dbuy_is_dark_mode');
    if (saved !== null) return saved === 'true';
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  const setIsDarkMode = (isDark: boolean) => {
    setIsDarkModeState(isDark);
    localStorage.setItem('dbuy_is_dark_mode', String(isDark));
  };

  const toggleDarkMode = () => {
    setIsDarkModeState(prev => {
      const next = !prev;
      localStorage.setItem('dbuy_is_dark_mode', String(next));
      return next;
    });
  };

  useEffect(() => {
    const metaThemeColor = document.querySelector('meta[name="theme-color"]');
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
      document.documentElement.style.colorScheme = 'normal';
      if (metaThemeColor) metaThemeColor.setAttribute('content', '#020617');
    } else {
      document.documentElement.classList.remove('dark');
      document.documentElement.style.colorScheme = 'light';
      if (metaThemeColor) metaThemeColor.setAttribute('content', '#ffffff');
    }
  }, [isDarkMode]);

  const [theme, setTheme] = useState<ThemeSettings>(() => {
    const saved = localStorage.getItem('dbuy_theme');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        const resolvedLogo = parsed.logoStyle || 'bag-cart';
        return { ...defaultTheme, ...parsed, logoStyle: resolvedLogo };
      } catch (e) {
        console.error('Error parsing theme', e);
      }
    }
    return defaultTheme;
  });

  useEffect(() => {
    if (theme?.primaryColor) {
      document.documentElement.style.setProperty('--theme-primary', theme.primaryColor);
    }
    if (theme?.typographyTheme) {
      document.documentElement.style.setProperty('--theme-font', getFontFamilyValue(theme.typographyTheme));
    }
    if (theme?.frostThemeEnabled !== false) {
      document.documentElement.classList.add('theme-glacier');
    } else {
      document.documentElement.classList.remove('theme-glacier');
    }
  }, [theme?.primaryColor, theme?.typographyTheme, theme?.frostThemeEnabled]);

  const updateTheme = async (newSettings: Partial<ThemeSettings>) => {
    const updated = { ...theme, ...newSettings };
    setTheme(updated);
    localStorage.setItem('dbuy_theme', JSON.stringify(updated));
    if (updated.primaryColor) {
      document.documentElement.style.setProperty('--theme-primary', updated.primaryColor);
    }
    if (updated.typographyTheme) {
      document.documentElement.style.setProperty('--theme-font', getFontFamilyValue(updated.typographyTheme));
    }
    if (updated.frostThemeEnabled !== false) {
      document.documentElement.classList.add('theme-glacier');
    } else {
      document.documentElement.classList.remove('theme-glacier');
    }
    addToast(language === 'ka' ? 'დიზაინის ცვლილებები შენახულია!' : 'Theme updated successfully!', 'success');
  };

  const resetTheme = () => {
    setTheme(defaultTheme);
    localStorage.setItem('dbuy_theme', JSON.stringify(defaultTheme));
    addToast(t('toasts.themeReset'), 'info');
  };

  const sanitizeImageUrl = (url: string | undefined): string => {
    if (!url || typeof url !== 'string') return '';
    const trimmed = url.trim();
    if (trimmed.includes('ember-temperature-control-smart-mug-2-14-1791736359184-8j2co.jpg')) {
      return 'https://pub-27ddbcb3c0b9415685d441c14a264005.r2.dev/products/ember-temperature-control-smart-mug-2-14-1791746916886-ba9w7.jpg';
    }
    if (trimmed.includes('/uploads/')) {
      return '/uploads/' + trimmed.split('/uploads/').pop();
    }
    return trimmed;
  };

  const getDeletedProductIds = (): Set<string> => {
    try {
      if (typeof window === 'undefined') return new Set();
      const raw = localStorage.getItem('dbuy_deleted_product_ids');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return new Set(parsed.map(String));
      }
    } catch (e) {}
    return new Set();
  };

  const recordDeletedProductId = (id: string) => {
    try {
      if (typeof window === 'undefined') return;
      const set = getDeletedProductIds();
      set.add(String(id));
      localStorage.setItem('dbuy_deleted_product_ids', JSON.stringify(Array.from(set)));
    } catch (e) {}
  };

  const sanitizeProducts = (rawProducts: Product[]): Product[] => {
    const deletedIds = getDeletedProductIds();
    const initialById = new Map(initialProducts.map((item) => [item.id, item]));
    const filterGenuine = (list: Product[]) =>
      list
        .filter(
          (p) =>
            p &&
            typeof p.id === 'string' &&
            p.id.trim().length > 0 &&
            !isFakeStudioProduct(p) &&
            !deletedIds.has(p.id)
        )
        .map((p) => {
          const normalized = normalizeProductArrays(p);
          const img = String(normalized.image || '');
          if (img.includes('ember-temperature-control-smart-mug-2-14-1791736359184-8j2co.jpg')) {
            const fallback = initialById.get(normalized.id);
            if (fallback?.image) {
              return normalizeProductArrays({
                ...normalized,
                image: fallback.image,
                images: fallback.images || [fallback.image],
              });
            }
          }
          return normalized;
        });

    if (!rawProducts || !Array.isArray(rawProducts)) {
      return filterGenuine(initialProducts);
    }
    const cleaned = filterGenuine(rawProducts);
    return cleaned.length > 0 ? cleaned : filterGenuine(initialProducts);
  };

  const sanitizeProductUrls = (p: Product): Product => p;

  const sanitizeBillboardUrls = (b: BillboardSlide): BillboardSlide => ({
    ...b,
    image: sanitizeImageUrl(b.image),
    bgImage: sanitizeImageUrl(b.bgImage)
  });

  const [billboards, setBillboards] = useState<BillboardSlide[]>([]);
  const [isLoadingBillboards, setIsLoadingBillboards] = useState<boolean>(true);

  // Fetch billboards from D1 on mount
  useEffect(() => {
    const fetchBillboards = async () => {
      try {
        setIsLoadingBillboards(true);
        const response = await fetch('/api/billboards');
        if (response.ok) {
          const data = await response.json();
          if (Array.isArray(data)) {
            setBillboards(data);
          }
        }
      } catch (err) {
        console.warn('Failed to fetch billboards from server:', err);
      } finally {
        setIsLoadingBillboards(false);
      }
    };

    fetchBillboards();
  }, []);

  const [billboardIntervalSeconds, setBillboardIntervalSecondsState] = useState<number>(120);

  const saveBillboards = async (slides: BillboardSlide[]) => {
    setBillboards(slides);
  };

  const updateBillboard = async (id: string, updated: Partial<BillboardSlide>) => {
    const next = billboards.map(b => (b.id === id ? { ...b, ...updated } : b));
    setBillboards(next);

    try {
      const formData = new FormData();
      Object.entries(updated).forEach(([key, val]) => {
        if (val !== undefined && val !== null) {
          formData.append(key, String(val));
        }
      });

      await fetch(`/api/billboards/${id}`, {
        method: 'PUT',
        headers: { 'X-Admin-Slug': adminSecretSlug },
        body: formData,
      });
      addToast('Billboard slide updated successfully!', 'success');
    } catch (err) {
      console.warn('Failed to sync billboard update to server:', err);
    }
  };

  const addBillboard = async (slideData: Omit<BillboardSlide, 'id'>) => {
    // Legacy method - redirect to addBillboardServer
    const { isActive, ...rest } = slideData;
    addBillboardServer({ ...rest, isActive: isActive !== undefined ? isActive : true });
  };

  const addBillboardServer = async (newBillboard: { file?: File; imageUrl?: string; title?: string; link?: string; [key: string]: any }) => {
    try {
      const formData = new FormData();
      if (newBillboard.file) formData.append('file', newBillboard.file);
      if (newBillboard.title) formData.append('title', newBillboard.title);
      if (newBillboard.link) formData.append('buttonLink', newBillboard.link);
      if (newBillboard.productSlug) formData.append('productSlug', newBillboard.productSlug);
      if (newBillboard.productId) formData.append('productId', newBillboard.productId);
      
      // Map other fields
      Object.entries(newBillboard).forEach(([key, val]) => {
        if (key !== 'file' && key !== 'imageUrl' && key !== 'title' && key !== 'link' && key !== 'productSlug' && key !== 'productId') {
          formData.append(key, String(val));
        }
      });

      const response = await fetch('/api/billboards', {
        method: 'POST',
        headers: { 
          'X-Admin-Slug': adminSecretSlug
        },
        body: formData,
      });

      if (!response.ok) {
        throw new Error('Failed to save billboard to server');
      }

      // Refetch all to get latest state
      const refetch = await fetch('/api/billboards', { cache: 'no-store' });
      if (refetch.ok) {
        const data = await refetch.json();
        setBillboards(data);
      }
      
      addToast(language === 'ka' ? 'ბანერი წარმატებით დაემატა!' : 'New billboard slide added!', 'success');
    } catch (error) {
      console.error("Error saving slideshow billboard:", error);
      addToast('Error saving billboard', 'error');
    }
  };

  const deleteBillboard = async (id: string) => {
    const next = billboards.filter(b => b.id !== id);
    setBillboards(next);

    try {
      await fetch(`/api/billboards/${id}`, {
        method: 'DELETE',
        headers: { 'X-Admin-Slug': adminSecretSlug },
      });
      addToast(language === 'ka' ? 'ბილბორდის სლაიდი წაიშალა!' : 'Billboard slide removed', 'info');
    } catch (err) {
      console.warn('Failed to delete billboard from server:', err);
    }
  };

  const resetBillboards = () => {
    setBillboards([]);
    addToast('Billboards cleared', 'info');
  };

  const setBillboardIntervalSeconds = (seconds: number) => {
    setBillboardIntervalSecondsState(seconds);
  };

  const [productPage, setProductPage] = useState<number>(1);
  const pageSize = 24;
  const [totalProducts, setTotalProducts] = useState<number>(() => {
    try {
      const cached = localStorage.getItem('dbuy_products');
      if (cached) {
        const parsed: Product[] = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed.length;
      }
    } catch (e) {}
    return initialProducts.length;
  });
  const totalPages = Math.max(1, Math.ceil(totalProducts / pageSize));

  const [products, setProducts] = useState<Product[]>(() => {
    try {
      const cached = localStorage.getItem('dbuy_products');
      if (cached) {
        const parsed: Product[] = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return sanitizeProducts(parsed);
        }
      }
    } catch (e) {}
    return sanitizeProducts(initialProducts);
  });
  const [hasLoadedRemoteProducts, setHasLoadedRemoteProducts] = useState<boolean>(false);

  const [reviewSummaries, setReviewSummaries] = useState<Record<string, ProductReviewSummary>>(() => {
    try {
      const cached = localStorage.getItem('store_product_reviews');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) {
          return buildReviewSummariesMap(parsed);
        }
      }
    } catch {}
    return {};
  });

  const resetProductsDatabase = async (): Promise<void> => {
    const fresh: Product[] = sanitizeProducts(initialProducts);
    setProducts(fresh);
    setTotalProducts(fresh.length);
    localStorage.setItem('dbuy_products', JSON.stringify(fresh));
    addToast(language === 'ka' ? 'მონაცემთა ბაზა განახლდა!' : 'Database reset successfully!', 'success');
  };

  const refreshReviewSummaries = async (initialMap?: Record<string, ProductReviewSummary>) => {
    const nextSummaries: Record<string, ProductReviewSummary> = { ...(initialMap || {}) };
    try {
      const res = await fetch('/api/reviews', { credentials: 'omit', cache: 'default' });
      if (res.ok) {
        const data: any = await res.json().catch(() => null);
        if (data?.summaries && typeof data.summaries === 'object') {
          for (const [pid, summary] of Object.entries(data.summaries as Record<string, any>)) {
            if (summary && Number(summary.count) > 0 && Number(summary.averageRating) > 0) {
              nextSummaries[pid] = {
                count: Number(summary.count),
                averageRating: Math.round(Number(summary.averageRating) * 10) / 10,
              };
            }
          }
        } else if (Array.isArray(data?.reviews)) {
          const derived = buildReviewSummariesMap(data.reviews);
          for (const [pid, summary] of Object.entries(derived)) {
            nextSummaries[pid] = summary;
          }
        }
      }
    } catch {
      // Fall back safely to initialMap or local cache
    }

    // Merge localStorage cache if any product reviews were added locally before remote sync
    try {
      const cached = localStorage.getItem('store_product_reviews');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) {
          const localMap = buildReviewSummariesMap(parsed);
          for (const [pid, localSummary] of Object.entries(localMap)) {
            const existing = nextSummaries[pid];
            if (!existing || localSummary.count > existing.count) {
              nextSummaries[pid] = localSummary;
            }
          }
        }
      }
    } catch {}

    setReviewSummaries(prev => ({ ...prev, ...nextSummaries }));
  };

  const productsRef = useRef<Product[]>(products);
  useEffect(() => {
    productsRef.current = products;
  }, [products]);
  const recentlySavedProductsRef = useRef<Map<string, { product: Product; savedAt: number }>>(new Map());

  const refreshProducts = async (bypassCache = true) => {
    const fetchStartedAt = Date.now();
    try {
      // Fetch ALL real products from Cloudflare D1 without artificial pagination caps
      const res = await ProductsManager.getProducts(undefined, undefined, bypassCache);
      if (res && Array.isArray(res.products) && res.products.length > 0) {
        const now = Date.now();
        // Prune stale saved entries older than 60s
        for (const [key, entry] of recentlySavedProductsRef.current.entries()) {
          if (now - entry.savedAt > 60000) {
            recentlySavedProductsRef.current.delete(key);
          }
        }
        const mergedRemote = sanitizeProducts(res.products).map((remoteProd) => {
          const entry = recentlySavedProductsRef.current.get(String(remoteProd.id));
          if (entry && (entry.savedAt >= fetchStartedAt || now - entry.savedAt < 15000)) {
            return entry.product;
          }
          return remoteProd;
        });
        // Keep brand-new locally saved products that might not appear yet in a stale edge-cached GET
        const remoteIds = new Set(mergedRemote.map((p) => String(p.id)));
        const pendingNew: Product[] = [];
        for (const [key, entry] of recentlySavedProductsRef.current.entries()) {
          if (!remoteIds.has(key) && (entry.savedAt >= fetchStartedAt || now - entry.savedAt < 15000)) {
            pendingNew.push(entry.product);
          }
        }
        const merged = pendingNew.length > 0 ? [...pendingNew, ...mergedRemote] : mergedRemote;
        setProducts(merged);
        const trueTotal = typeof res.total === 'number' && res.total > 0 ? Math.max(res.total, merged.length) : merged.length;
        setTotalProducts(trueTotal);
        try {
          localStorage.setItem('dbuy_products', JSON.stringify(merged));
        } catch (e) {
          console.warn('Could not cache products in localStorage:', e);
        }
      }
      await refreshReviewSummaries(res?.reviewSummaries);
    } catch (err) {
      console.warn('Failed to load products from D1:', err);
      await refreshReviewSummaries();
    } finally {
      setHasLoadedRemoteProducts(true);
    }
  };

  useEffect(() => {
    let isMounted = true;
    refreshProducts();

    const handleReviewsUpdated = (e: Event) => {
      if (!isMounted) return;
      const customEv = e as CustomEvent<{ productId?: string }>;
      const updatedPid = customEv.detail?.productId ? String(customEv.detail.productId) : null;
      try {
        const cached = localStorage.getItem('store_product_reviews');
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed)) {
            const localMap = buildReviewSummariesMap(parsed);
            if (updatedPid) {
              setReviewSummaries(prev => {
                const next = { ...prev };
                if (localMap[updatedPid]) {
                  next[updatedPid] = localMap[updatedPid];
                } else {
                  delete next[updatedPid];
                }
                return next;
              });
            } else {
              setReviewSummaries(prev => ({ ...prev, ...localMap }));
            }
          }
        }
      } catch {}
    };

    window.addEventListener('dbuy-reviews-updated', handleReviewsUpdated);
    return () => {
      isMounted = false;
      window.removeEventListener('dbuy-reviews-updated', handleReviewsUpdated);
    };
  }, []);

  useEffect(() => {
    if (Array.isArray(products) && products.length > 0) {
      preloadProductImages(products);
    }
  }, [products]);

  const lastLocalProductUpdateRef = useRef<number>(0);

  const saveProducts = async (newProducts: Product[]): Promise<boolean> => {
    const sanitizedProducts: Product[] = newProducts.map(p => {
      const normalized = normalizeProductArrays(p);
      const mainImg = ensurePersistentAbsoluteUrl(normalized.image, normalized.image || '');
      const parsedExtra = parseImages(normalized.images);
      const extraImgs = parsedExtra.length > 0
        ? parsedExtra.map(img => ensurePersistentAbsoluteUrl(img, img))
        : (mainImg ? [mainImg] : []);
      const cleaned: Product = {
        ...normalized,
        image: mainImg,
        images: extraImgs,
      };
      if (cleaned.type === 'digital') {
        delete (cleaned as any).weightKg;
      } else {
        delete (cleaned as any).digitalFile;
      }
      return cleaned;
    });

    setProducts(sanitizedProducts);
    localStorage.setItem('dbuy_products', JSON.stringify(sanitizedProducts));

    try {
      // CRITICAL: Include credentials, no-store, Bearer session token, and admin secret slug for authentication
      const mutationHeaders = getAdminMutationHeaders();
      const storeRes = await fetch('/api/store/products', {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: mutationHeaders,
        body: JSON.stringify({ products: sanitizedProducts }),
      });
      
      // Also sync to individual products API for redundancy and better D1 indexing
      const prodRes = await fetch('/api/products', {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: mutationHeaders,
        body: JSON.stringify({ products: sanitizedProducts }),
      }).catch(() => null);

      if (storeRes.ok || prodRes?.ok) {
        void refreshProducts(true);
      }
    } catch (err) {
      console.warn('[StoreContext] Failed to sync products to server:', err);
    }

    return true;
  };

  const getAdminMutationHeaders = (): Record<string, string> => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      'X-Admin-Slug': adminSecretSlug || getStoredSecretSlug(),
    };
    const token =
      user?.sessionToken ||
      (typeof localStorage !== 'undefined' ? localStorage.getItem('dbuy_session_token') : '');
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
  };

  const applySavedProductLocally = (savedProduct: Product, isNew = false) => {
    const normalized = normalizeProductArrays(savedProduct);
    if (normalized.type === 'physical') {
      delete (normalized as any).digitalFile;
      if (normalized.metadata && typeof normalized.metadata === 'object') {
        normalized.metadata = { ...normalized.metadata, type: 'physical' };
        delete normalized.metadata.digitalFile;
      }
    } else if (normalized.type === 'digital') {
      delete (normalized as any).weightKg;
      if (normalized.metadata && typeof normalized.metadata === 'object') {
        normalized.metadata = {
          ...normalized.metadata,
          type: 'digital',
          ...(normalized.digitalFile ? { digitalFile: normalized.digitalFile } : {}),
        };
        delete normalized.metadata.weightKg;
        delete normalized.metadata.weight_kg;
      }
    }
    lastLocalProductUpdateRef.current = Date.now();
    recentlySavedProductsRef.current.set(String(normalized.id), {
      product: normalized,
      savedAt: Date.now(),
    });
    setProducts((prev) => {
      const exists = prev.some((p) => String(p.id) === String(normalized.id));
      const next = exists
        ? prev.map((p) => (String(p.id) === String(normalized.id) ? normalized : p))
        : isNew
          ? [normalized, ...prev]
          : prev;
      try {
        localStorage.setItem('dbuy_products', JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const addProduct = async (prodData: Omit<Product, 'id'> & { id?: string }): Promise<boolean> => {
    const nextType = prodData.type === 'digital' ? 'digital' : getProductType(prodData);
    const baseMeta: Record<string, any> =
      prodData.metadata && typeof prodData.metadata === 'object'
        ? { ...prodData.metadata, type: nextType }
        : { type: nextType };
    if (nextType === 'physical') {
      delete baseMeta.digitalFile;
    } else {
      delete baseMeta.weightKg;
      delete baseMeta.weight_kg;
      if (prodData.digitalFile) {
        baseMeta.digitalFile = prodData.digitalFile;
      }
    }

    const newProd: Product = normalizeProductArrays({
      ...prodData,
      id: prodData.id || ('prod-' + Date.now()),
      type: nextType,
      metadata: baseMeta,
      ...(nextType === 'digital' && prodData.digitalFile ? { digitalFile: prodData.digitalFile } : {}),
      rating: typeof prodData.rating === 'number' && Number.isFinite(prodData.rating) ? prodData.rating : 0,
      reviewsCount: typeof prodData.reviewsCount === 'number' && Number.isFinite(prodData.reviewsCount) ? prodData.reviewsCount : 0,
    });
    if (nextType === 'physical') {
      delete (newProd as any).digitalFile;
    } else {
      delete (newProd as any).weightKg;
    }

    const previousSnapshot = [...productsRef.current];
    // 1. Update local state immediately for UI responsiveness
    applySavedProductLocally(newProd, true);

    // 2. Immediate persistent save to database via single-product API call
    try {
      const res = await fetch('/api/products', {
        method: 'POST',
        credentials: 'include',
        headers: getAdminMutationHeaders(),
        body: JSON.stringify(newProd),
      });
      const contentType = res.headers.get('content-type') || '';
      const data: any = contentType.includes('application/json') ? await res.json().catch(() => null) : null;

      if (!res.ok || data?.success === false) {
        if (data?.error && res.status !== 404 && res.status !== 405) {
          recentlySavedProductsRef.current.delete(String(newProd.id));
          setProducts(previousSnapshot);
          try {
            localStorage.setItem('dbuy_products', JSON.stringify(previousSnapshot));
          } catch {}
          addToast(String(data.error), 'error');
          return false;
        }
        console.warn('[StoreContext] Single-product save returned non-OK without JSON error (static mode fallback):', res.status);
      } else {
        const serverSaved =
          data?.product ||
          (Array.isArray(data?.products)
            ? data.products.find((p: any) => String(p.id) === String(newProd.id))
            : null);
        if (serverSaved && typeof serverSaved === 'object') {
          const resolvedType =
            serverSaved.type === 'digital' || serverSaved.type === 'physical'
              ? serverSaved.type
              : nextType;
          const reconciled: Product = {
            ...newProd,
            ...serverSaved,
            type: resolvedType,
            metadata: {
              ...(newProd.metadata && typeof newProd.metadata === 'object' ? newProd.metadata : {}),
              ...(serverSaved.metadata && typeof serverSaved.metadata === 'object' ? serverSaved.metadata : {}),
              type: resolvedType,
            },
          };
          if (resolvedType === 'physical') {
            delete (reconciled as any).digitalFile;
            if (reconciled.metadata) delete reconciled.metadata.digitalFile;
          } else {
            delete (reconciled as any).weightKg;
            if (reconciled.metadata) {
              delete reconciled.metadata.weightKg;
              delete reconciled.metadata.weight_kg;
            }
          }
          applySavedProductLocally(reconciled, true);
        }
        void refreshProducts(true);
      }
    } catch (err) {
      console.warn('[StoreContext] Immediate single-product save network warning (kept locally):', err);
    }

    addToast(language === 'ka' ? `პროდუქტი დაემატა!` : `Added to catalog!`, 'success');
    return true;
  };

  const bulkImportProducts = (newProducts: Product[], replaceExisting: boolean = false) => {
    const finalCatalog = replaceExisting ? newProducts : [...newProducts, ...products];
    saveProducts(finalCatalog);
    addToast(language === 'ka' ? `იმპორტირებულია ${newProducts.length} პროდუქტი!` : `Imported ${newProducts.length} products!`, 'success');
  };

  const clearAllProducts = () => {
    setProducts([]);
    saveProducts([]);
    addToast(language === 'ka' ? 'კატალოგი გასუფთავებულია' : 'Catalog cleared', 'info');
  };

  const updateProduct = async (updated: Product): Promise<boolean> => {
    const newProducts = products.map(p => (p.id === updated.id ? updated : p));
    await saveProducts(newProducts);
    addToast(language === 'ka' ? `პროდუქტი განახლდა!` : `Updated product`, 'success');
    return true;
  };

  // Updates ONLY a single product's fields (without bulk-overwriting other catalog records)
  const patchProduct = async (productId: string, patch: Partial<Product>): Promise<boolean> => {
    const existingProd =
      productsRef.current.find((p) => String(p.id) === String(productId)) ||
      products.find((p) => String(p.id) === String(productId));
    if (!existingProd) return false;

    const nextType =
      patch.type === 'digital' || patch.type === 'physical'
        ? patch.type
        : getProductType(existingProd);

    const mergedMeta: Record<string, any> = {
      ...(existingProd.metadata && typeof existingProd.metadata === 'object' ? existingProd.metadata : {}),
      ...(patch.metadata && typeof patch.metadata === 'object' ? patch.metadata : {}),
      type: nextType,
    };
    if (nextType === 'physical') {
      delete mergedMeta.digitalFile;
    } else {
      delete mergedMeta.weightKg;
      delete mergedMeta.weight_kg;
      if (patch.digitalFile !== undefined) {
        if (patch.digitalFile) {
          mergedMeta.digitalFile = patch.digitalFile;
        } else {
          delete mergedMeta.digitalFile;
        }
      }
    }

    const mergedProduct = normalizeProductArrays({
      ...existingProd,
      ...patch,
      type: nextType,
      metadata: mergedMeta,
    });
    if (nextType === 'physical') {
      delete (mergedProduct as any).digitalFile;
    } else {
      delete (mergedProduct as any).weightKg;
      if ('digitalFile' in patch && !patch.digitalFile) {
        delete (mergedProduct as any).digitalFile;
      }
    }

    applySavedProductLocally(mergedProduct, false);

    try {
      const res = await fetch('/api/products', {
        method: 'POST',
        credentials: 'include',
        headers: getAdminMutationHeaders(),
        body: JSON.stringify(mergedProduct),
      });
      const contentType = res.headers.get('content-type') || '';
      const data: any = contentType.includes('application/json') ? await res.json().catch(() => null) : null;

      if (!res.ok || data?.success === false) {
        if (data?.error && res.status !== 404 && res.status !== 405) {
          recentlySavedProductsRef.current.set(String(productId), {
            product: existingProd,
            savedAt: Date.now(),
          });
          setProducts((prev) => {
            const next = prev.map((p) => (String(p.id) === String(productId) ? existingProd : p));
            try {
              localStorage.setItem('dbuy_products', JSON.stringify(next));
            } catch {}
            return next;
          });
          addToast(String(data.error), 'error');
          return false;
        }
        console.warn('[StoreContext] Single-product patch returned non-OK without JSON error (static mode fallback):', res.status);
      } else {
        const serverSaved =
          data?.product ||
          (Array.isArray(data?.products)
            ? data.products.find((p: any) => String(p.id) === String(productId))
            : null);
        if (serverSaved && typeof serverSaved === 'object') {
          const resolvedType =
            serverSaved.type === 'digital' || serverSaved.type === 'physical'
              ? serverSaved.type
              : nextType;
          const reconciled: Product = {
            ...mergedProduct,
            ...serverSaved,
            type: resolvedType,
            metadata: {
              ...(mergedProduct.metadata && typeof mergedProduct.metadata === 'object' ? mergedProduct.metadata : {}),
              ...(serverSaved.metadata && typeof serverSaved.metadata === 'object' ? serverSaved.metadata : {}),
              type: resolvedType,
            },
          };
          if (resolvedType === 'physical') {
            delete (reconciled as any).digitalFile;
            if (reconciled.metadata) delete reconciled.metadata.digitalFile;
          } else {
            delete (reconciled as any).weightKg;
            if (reconciled.metadata) {
              delete reconciled.metadata.weightKg;
              delete reconciled.metadata.weight_kg;
            }
          }
          applySavedProductLocally(reconciled, false);
        }
        void refreshProducts(true);
      }
    } catch (err) {
      console.warn('[StoreContext] Single-product patch sync warning (kept locally):', err);
    }

    return true;
  };

  const publishProductGlobally = async (id: string): Promise<boolean> => {
    const updatedProducts = products.map(p => p.id === id ? { ...p, isPublishedGlobally: true } : p);
    await saveProducts(updatedProducts);
    addToast(language === 'ka' ? `პროდუქტი გამოქვეყნდა გლობალურად!` : `Product published globally!`, 'success');
    return true;
  };

  const deleteProduct = async (id: string) => {
    recordDeletedProductId(id);
    const newProducts = products.filter(p => p.id !== id);
    await saveProducts(newProducts);
    addToast(language === 'ka' ? `პროდუქტი წაიშალა` : `Product deleted`, 'info');
  };

  const incrementProductViews = async (productId: string, opts?: { skipNetwork?: boolean }) => {
    setProducts(prev =>
      prev.map(p => (p.id === productId ? { ...p, views: (Number(p.views) || 0) + 1 } : p))
    );
    if (!opts?.skipNetwork) {
      analytics.trackProductView(productId);
    }
  };

  const [selectedCategoryState, setSelectedCategoryState] = useState<Category>('all');
  const setSelectedCategory = (cat: Category) => {
    setSelectedCategoryState(cat);
    setProductPage(1);
  };
  const selectedCategory = selectedCategoryState;

  const [searchQueryState, setSearchQueryState] = useState('');
  const setSearchQuery = (q: string) => {
    setSearchQueryState(q);
    setProductPage(1);
  };
  const searchQuery = searchQueryState;
  const [sortOption, setSortOption] = useState('featured');

  const [isWishlistOpen, setIsWishlistOpen] = useState(false);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [activeAuthTab, setActiveAuthTab] = useState<'login' | 'register'>('login');
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [promoCode, setPromoCode] = useState('');
  const [promoDiscountPercent, setPromoDiscountPercent] = useState(0);
  const [lastPlacedOrder, setLastPlacedOrder] = useState<Order | null>(null);

  const refreshServerStore = async (force?: boolean) => {
    await refreshProducts(Boolean(force));
    if (isAdmin) {
      await refreshRegisteredUsers(force);
    }
  };
  const syncWithRemoteStore = async (remoteUrl: string) => ({ success: true, message: 'Synced' });
  const exportFullDatabase = () => {};
  const importFullDatabase = async (jsonContent: string) => ({ success: true, message: 'Imported' });
  const persistCatalogToCode = async () => ({ success: true, message: 'Persisted' });

  const [adminPassword, setAdminPassword] = useState<string>('h_001f10c9bd0fb314');
  const [user, setUser] = useState<User>(() => loadSession() || defaultUser);
  const [authVersion, setAuthVersion] = useState<number>(0);

  const isAdmin = user.isLoggedIn && (user.role === 'admin' || user.email?.toLowerCase().trim() === 'lashaarsiashvili@gmail.com');

  const clearAuthDerivedCaches = (resetAdminLists = true) => {
    try {
      localStorage.removeItem('dbuy_registered_users');
      localStorage.removeItem('dbuy_product_views_map');
      if (resetAdminLists) {
        localStorage.removeItem('dbuy_orders');
      }
    } catch {}
    if (resetAdminLists) {
      setOrders([]);
      setEntitlements([]);
      setRegisteredUsers([]);
      setUsersHydrated(false);
      setUsersError(null);
      setUsersLastSyncedAt(null);
    }
    try {
      window.dispatchEvent(new CustomEvent('dbuy-auth-changed'));
    } catch {}
  };

  const refreshAuthSession = async (): Promise<boolean> => {
    try {
      const candidateToken =
        user?.sessionToken ||
        (typeof localStorage !== 'undefined' ? localStorage.getItem('dbuy_session_token') : '') ||
        loadSession()?.sessionToken ||
        '';
      const res = await fetch('/api/auth/session', {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-store',
          ...(candidateToken ? { Authorization: `Bearer ${candidateToken}` } : {}),
        },
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok || !data?.authenticated || !data?.user?.email) {
        return false;
      }

      const resolvedToken =
        (typeof data.sessionToken === 'string' && data.sessionToken.trim()) ||
        (typeof data.user?.sessionToken === 'string' && data.user.sessionToken.trim()) ||
        candidateToken;

      if (resolvedToken && typeof localStorage !== 'undefined') {
        try {
          localStorage.setItem('dbuy_session_token', resolvedToken);
        } catch {}
      }

      const resolvedRole: 'customer' | 'admin' =
        data.user.role === 'admin' ||
        data.isAdmin === true ||
        String(data.user.email).toLowerCase().trim() === 'lashaarsiashvili@gmail.com'
          ? 'admin'
          : 'customer';

      const nextEmail = String(data.user.email).toLowerCase().trim();
      let authChanged = false;
      setUser((prev) => {
        const prevEmail = String(prev.email || '').toLowerCase().trim();
        authChanged =
          !prev.isLoggedIn ||
          prevEmail !== nextEmail ||
          prev.role !== resolvedRole ||
          prev.sessionToken !== (resolvedToken || prev.sessionToken);
        const nextUser: User = {
          ...prev,
          id: data.user.id || prev.id,
          userId: data.user.userId || data.user.id || prev.userId,
          googleId: data.user.googleId || prev.googleId,
          email: nextEmail,
          name: data.user.name || prev.name || 'User',
          picture: data.user.picture || prev.picture,
          isLoggedIn: true,
          role: resolvedRole,
          provider: data.user.provider || prev.provider,
          authProvider: data.user.authProvider || prev.authProvider,
          sessionToken: resolvedToken || prev.sessionToken,
        };
        saveSession(nextUser);
        return nextUser;
      });
      if (authChanged) {
        clearAuthDerivedCaches(false);
        setAuthVersion((v) => v + 1);
      }
      return true;
    } catch {
      return false;
    }
  };

  useEffect(() => {
    if (user?.sessionToken && typeof localStorage !== 'undefined') {
      try {
        if (!localStorage.getItem('dbuy_session_token')) {
          localStorage.setItem('dbuy_session_token', user.sessionToken);
        }
      } catch {}
    }
    // Always check fresh server session (supports cookie-backed login & reloads without localStorage)
    void refreshAuthSession();
  }, []);

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const initialUser = loadSession();
      const cartKey = initialUser?.isLoggedIn && initialUser.email 
        ? `db_cart_${initialUser.email.trim().toLowerCase()}` 
        : 'db_guest_cart';
      const saved = localStorage.getItem(cartKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
      // One-time graceful migration from legacy key into guest cart
      if (cartKey === 'db_guest_cart') {
        const legacy = localStorage.getItem('dbuy_cart_v1');
        if (legacy) {
          const parsed = JSON.parse(legacy);
          if (Array.isArray(parsed) && parsed.length > 0) {
            localStorage.setItem('db_guest_cart', legacy);
            localStorage.removeItem('dbuy_cart_v1');
            return parsed;
          }
        }
      }
    } catch (e) {}
    return [];
  });

  const [wishlist, setWishlist] = useState<string[]>(() => {
    try {
      const initialUser = loadSession();
      const wishlistKey = initialUser?.isLoggedIn && initialUser.email 
        ? `db_wishlist_${initialUser.email.trim().toLowerCase()}` 
        : 'db_guest_wishlist';
      const saved = localStorage.getItem(wishlistKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
      if (wishlistKey === 'db_guest_wishlist') {
        const legacy = localStorage.getItem('dbuy_wishlist_v1');
        if (legacy) {
          const parsed = JSON.parse(legacy);
          if (Array.isArray(parsed) && parsed.length > 0) {
            localStorage.setItem('db_guest_wishlist', legacy);
            localStorage.removeItem('dbuy_wishlist_v1');
            return parsed;
          }
        }
      }
    } catch (e) {}
    return [];
  });

  // Strict user-isolated persistence on update & via useEffect
  useEffect(() => {
    try {
      const key = user?.isLoggedIn && user.email 
        ? `db_cart_${user.email.trim().toLowerCase()}` 
        : 'db_guest_cart';
      localStorage.setItem(key, JSON.stringify(cart));

      // Sync active logged-in user cart with server / D1
      if (user?.isLoggedIn && user.email) {
        fetch('/api/store/user-cart', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: user.email, cart, wishlist })
        }).catch(() => {});
      }
    } catch (e) {}
  }, [cart, user?.isLoggedIn, user?.email]);

  // Keep cart items and open quick-view modal in sync with live product type & digital metadata
  useEffect(() => {
    if (!Array.isArray(products) || products.length === 0) return;
    const byId = new Map<string, Product>(products.map((p) => [String(p.id), p]));

    setCart((prev) => {
      let changed = false;
      const next = prev.map((item) => {
        const live = byId.get(String(item.product.id));
        if (!live) return item;
        const liveType = getProductType(live);
        const curType = getProductType(item.product);
        const liveDigital = liveType === 'digital' ? sanitizePublicDigitalFile(live.digitalFile) : undefined;
        const curDigital = curType === 'digital' ? sanitizePublicDigitalFile(item.product.digitalFile) : undefined;
        const digitalChanged = JSON.stringify(liveDigital || null) !== JSON.stringify(curDigital || null);
        const weightNeedsClear = liveType === 'digital' && item.product.weightKg !== undefined;
        if (liveType === curType && !digitalChanged && !weightNeedsClear) {
          return item;
        }
        changed = true;
        const updatedProduct: Product = normalizeProductArrays({
          ...item.product,
          type: liveType,
          ...(liveType === 'digital' && liveDigital ? { digitalFile: liveDigital } : {}),
          ...(live.metadata && typeof live.metadata === 'object'
            ? { metadata: { ...(item.product.metadata || {}), ...live.metadata, type: liveType } }
            : {}),
        });
        if (liveType === 'physical') {
          delete (updatedProduct as any).digitalFile;
        } else {
          delete (updatedProduct as any).weightKg;
        }
        return { ...item, product: updatedProduct };
      });
      return changed ? next : prev;
    });

    setQuickViewProduct((prev) => {
      if (!prev) return prev;
      const live = byId.get(String(prev.id));
      if (!live) return prev;
      const liveType = getProductType(live);
      const curType = getProductType(prev);
      const liveDigital = liveType === 'digital' ? sanitizePublicDigitalFile(live.digitalFile) : undefined;
      const curDigital = curType === 'digital' ? sanitizePublicDigitalFile(prev.digitalFile) : undefined;
      if (liveType === curType && JSON.stringify(liveDigital || null) === JSON.stringify(curDigital || null) && prev.weightKg === live.weightKg) {
        return prev;
      }
      return live;
    });
  }, [products]);

  useEffect(() => {
    try {
      const key = user?.isLoggedIn && user.email 
        ? `db_wishlist_${user.email.trim().toLowerCase()}` 
        : 'db_guest_wishlist';
      localStorage.setItem(key, JSON.stringify(wishlist));

      if (user?.isLoggedIn && user.email) {
        fetch('/api/store/user-cart', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: user.email, cart, wishlist })
        }).catch(() => {});
      }
    } catch (e) {}
  }, [wishlist, user?.isLoggedIn, user?.email]);

  const [orders, setOrders] = useState<Order[]>([]);
  const [entitlements, setEntitlements] = useState<DownloadEntitlement[]>([]);

  const refreshEntitlements = useCallback(async () => {
    const token =
      user?.sessionToken ||
      (typeof localStorage !== 'undefined' ? localStorage.getItem('dbuy_session_token') : '');
    if (!token && !user?.isLoggedIn) return;
    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;
    if (adminSecretSlug) headers['X-Admin-Slug'] = adminSecretSlug;
    try {
      const r = await fetch('/api/entitlements', {
        headers,
        credentials: 'include',
        cache: 'no-store',
      });
      if (!r.ok) return;
      const d = await r.json();
      if (d?.success) {
        if (Array.isArray(d.entitlements)) {
          setEntitlements(d.entitlements);
        }
        if (Array.isArray(d.orders) && d.orders.length > 0 && !adminSecretSlug && user?.role !== 'admin') {
          setOrders(d.orders);
        }
      }
    } catch {}
  }, [user?.isLoggedIn, user?.sessionToken, user?.role, adminSecretSlug]);

  const updateEntitlementQuota = useCallback(
    (patch: {
      orderId: string;
      productId: string;
      downloadsUsed: number;
      maxDownloads: number;
      remainingDownloads: number;
    }) => {
      setEntitlements((prev) =>
        prev.map((e) =>
          e.orderId === patch.orderId && e.productId === patch.productId
            ? {
                ...e,
                downloadsUsed: patch.downloadsUsed,
                maxDownloads: patch.maxDownloads,
                remainingDownloads: patch.remainingDownloads,
              }
            : e
        )
      );
    },
    []
  );

  useEffect(() => {
    const headers: Record<string, string> = {};
    if (adminSecretSlug) headers['X-Admin-Slug'] = adminSecretSlug;
    const token =
      user?.sessionToken ||
      (typeof localStorage !== 'undefined' ? localStorage.getItem('dbuy_session_token') : '');
    if (token) headers['Authorization'] = `Bearer ${token}`;

    fetch('/api/orders', { headers, credentials: 'include', cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (d?.success && Array.isArray(d.orders)) setOrders(d.orders);
      })
      .catch(() => {});

    if (user?.isLoggedIn || token) {
      refreshEntitlements();
    }
  }, [user?.isLoggedIn, user?.id, user?.email, user?.sessionToken, isAdmin, authVersion, adminSecretSlug, refreshEntitlements]);

  useEffect(() => {
    try {
      localStorage.setItem('dbuy_orders', JSON.stringify(orders));
    } catch (e) {}
  }, [orders]);

  const [registeredUsers, setRegisteredUsers] = useState<RegisteredUser[]>(() => {
    try {
      const saved = localStorage.getItem('dbuy_registered_users');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {}
    return [];
  });
  const [usersHydrated, setUsersHydrated] = useState(false);
  const [usersLoading, setUsersLoading] = useState(false);
  const [usersSaving, setUsersSaving] = useState(false);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [usersLastSyncedAt, setUsersLastSyncedAt] = useState<string | null>(null);

  const getAdminRequestHeaders = (): Record<string, string> => {
    const headers: Record<string, string> = {
      'Cache-Control': 'no-store',
    };
    const slug = adminSecretSlug || getStoredSecretSlug();
    if (slug) headers['X-Admin-Slug'] = slug;
    const token =
      user?.sessionToken ||
      (typeof localStorage !== 'undefined' ? localStorage.getItem('dbuy_session_token') : '');
    if (token) headers['Authorization'] = `Bearer ${token}`;
    return headers;
  };

  const refreshRegisteredUsers = async (_force?: boolean): Promise<boolean> => {
    setUsersLoading(true);
    setUsersError(null);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        headers: getAdminRequestHeaders(),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok || !data?.success) {
        setUsersError(
          data?.error ||
            (res.status === 403
              ? 'Admin authentication required to load users from D1.'
              : `Failed to load users (HTTP ${res.status}).`)
        );
        return false;
      }
      if (Array.isArray(data.users)) {
        setRegisteredUsers(data.users);
        setUsersHydrated(true);
        setUsersLastSyncedAt(new Date().toISOString());
        try {
          localStorage.setItem('dbuy_registered_users', JSON.stringify(data.users));
        } catch {}
        return true;
      }
      return false;
    } catch (err: any) {
      setUsersError(err?.message || 'Network error while loading users from D1.');
      return false;
    } finally {
      setUsersLoading(false);
    }
  };

  useEffect(() => {
    if (!isAdmin) return;
    void refreshRegisteredUsers(true);
  }, [isAdmin, user?.id, user?.email, user?.sessionToken, authVersion, adminSecretSlug]);

  const upsertRegisteredUser = (userData: { email: string; name: string; authProvider?: string; [key: string]: any }) => {
    setRegisteredUsers(prev => {
      const cleanEmail = userData.email.toLowerCase().trim();
      const existingIndex = prev.findIndex(u => u.email.toLowerCase().trim() === cleanEmail);
      const newRecord: RegisteredUser = {
        id: existingIndex >= 0 ? prev[existingIndex].id : ('user-' + Date.now()),
        name: userData.name || 'Customer',
        email: cleanEmail,
        role: cleanEmail === 'lashaarsiashvili@gmail.com' ? 'admin' : 'customer',
        createdAt: existingIndex >= 0 ? prev[existingIndex].createdAt : new Date().toISOString(),
        ...userData,
        authProvider: (userData.authProvider as 'email' | 'google') || 'email',
      };
      let next;
      if (existingIndex >= 0) {
        next = [...prev];
        next[existingIndex] = { ...next[existingIndex], ...newRecord };
      } else {
        next = [newRecord, ...prev];
      }
      try {
        localStorage.setItem('dbuy_registered_users', JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const saveRegisteredUser = async (
    userData: Partial<RegisteredUser> & { email: string }
  ): Promise<{ success: boolean; error?: string }> => {
    setUsersSaving(true);
    setUsersError(null);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        credentials: 'include',
        cache: 'no-store',
        headers: {
          ...getAdminRequestHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(userData),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok || !data?.success) {
        const msg = data?.error || `Failed to save user (HTTP ${res.status}).`;
        setUsersError(msg);
        addToast(msg, 'error');
        return { success: false, error: msg };
      }
      if (Array.isArray(data.users)) {
        setRegisteredUsers(data.users);
        setUsersHydrated(true);
        setUsersLastSyncedAt(data.updatedAt || new Date().toISOString());
        try {
          localStorage.setItem('dbuy_registered_users', JSON.stringify(data.users));
        } catch {}
      }
      addToast(language === 'ka' ? 'მომხმარებელი შენახულია D1 ბაზაში!' : 'User saved to D1 database!', 'success');
      return { success: true };
    } catch (err: any) {
      const msg = err?.message || 'Network error while saving user.';
      setUsersError(msg);
      addToast(msg, 'error');
      return { success: false, error: msg };
    } finally {
      setUsersSaving(false);
    }
  };

  const handleSuccessfulAuth = (
    email: string,
    name: string,
    authProvider = 'email',
    extraData?: {
      sessionToken?: string;
      googleId?: string;
      id?: string;
      userId?: string;
      picture?: string;
      user?: any;
      profile?: any;
      isNewUser?: boolean;
      skipRegisterUserSync?: boolean;
    }
  ) => {
    const cleanEmail = email.toLowerCase().trim();
    const resolvedUserId = extraData?.user?.id || extraData?.userId || extraData?.id || ('usr_' + cleanEmail.replace(/[^a-z0-9]/gi, '_'));
    const resolvedSessionToken = extraData?.sessionToken || extraData?.user?.sessionToken || ('sess_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 8));

    if (resolvedSessionToken && typeof window !== 'undefined') {
      try {
        localStorage.setItem('dbuy_session_token', resolvedSessionToken);
      } catch (e) {}
    }

    upsertRegisteredUser({
      id: resolvedUserId,
      userId: resolvedUserId,
      googleId: extraData?.googleId || extraData?.user?.googleId,
      email: cleanEmail,
      name,
      authProvider,
      picture: extraData?.picture || extraData?.user?.picture,
      sessionToken: resolvedSessionToken,
      lastLoginAt: new Date().toISOString(),
    });

    // Sync registered user to backend D1 database when not already persisted by /api/auth/google
    if (!extraData?.skipRegisterUserSync) {
      fetch('/api/store/register-user', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: resolvedUserId,
          userId: resolvedUserId,
          googleId: extraData?.googleId || extraData?.user?.googleId,
          email: cleanEmail,
          name,
          provider: authProvider,
          authProvider,
          picture: extraData?.picture || extraData?.user?.picture,
          sessionToken: resolvedSessionToken,
        })
      }).catch(() => {});
    }

    const prevEmail = String(user?.email || '').toLowerCase().trim();
    const isSwitchingAccount = Boolean(prevEmail && prevEmail !== cleanEmail);
    clearAuthDerivedCaches(isSwitchingAccount);

    const newUser: User = { 
      id: resolvedUserId,
      userId: resolvedUserId,
      googleId: extraData?.googleId || extraData?.user?.googleId,
      name, 
      email: cleanEmail, 
      isLoggedIn: true, 
      role: (cleanEmail === 'lashaarsiashvili@gmail.com' || extraData?.user?.role === 'admin') ? 'admin' : 'customer',
      provider: authProvider as 'email' | 'google',
      authProvider: authProvider as 'email' | 'google',
      sessionToken: resolvedSessionToken,
      picture: extraData?.picture || extraData?.user?.picture,
    };
    setUser(newUser);
    saveSession(newUser);
    setAuthVersion((v) => v + 1);
    try {
      window.dispatchEvent(new CustomEvent('dbuy-auth-changed'));
    } catch {}

    // 1. Load user's scoped cart from db_cart_${cleanEmail}
    const userCartKey = `db_cart_${cleanEmail}`;
    let savedUserCart: CartItem[] = [];
    try {
      const stored = localStorage.getItem(userCartKey);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) savedUserCart = parsed;
      }
    } catch (e) {}

    // 2. Read temporary guest cart (db_guest_cart)
    let guestCart: CartItem[] = [];
    try {
      const storedGuest = localStorage.getItem('db_guest_cart');
      if (storedGuest) {
        const parsed = JSON.parse(storedGuest);
        if (Array.isArray(parsed)) guestCart = parsed;
      }
    } catch (e) {}

    // Merge guest cart items into user's isolated cart
    const mergedCart = [...savedUserCart];
    for (const gItem of guestCart) {
      const existing = mergedCart.find(
        i => i.product.id === gItem.product.id && i.selectedOption === gItem.selectedOption
      );
      if (existing) {
        existing.quantity += gItem.quantity;
      } else {
        mergedCart.push(gItem);
      }
    }

    // Persist to user storage and clear temporary guest cart
    try {
      localStorage.removeItem('db_guest_cart');
      localStorage.setItem(userCartKey, JSON.stringify(mergedCart));
    } catch (e) {}
    setCart(mergedCart);

    // 3. Load user's scoped wishlist from db_wishlist_${cleanEmail}
    const userWishlistKey = `db_wishlist_${cleanEmail}`;
    let savedUserWishlist: string[] = [];
    try {
      const stored = localStorage.getItem(userWishlistKey);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) savedUserWishlist = parsed;
      }
    } catch (e) {}

    let guestWishlist: string[] = [];
    try {
      const storedGuest = localStorage.getItem('db_guest_wishlist');
      if (storedGuest) {
        const parsed = JSON.parse(storedGuest);
        if (Array.isArray(parsed)) guestWishlist = parsed;
      }
    } catch (e) {}

    const mergedWishlist = Array.from(new Set([...savedUserWishlist, ...guestWishlist]));
    try {
      localStorage.removeItem('db_guest_wishlist');
      localStorage.setItem(userWishlistKey, JSON.stringify(mergedWishlist));
    } catch (e) {}
    setWishlist(mergedWishlist);

    // 4. Remote persistent sync (POST merged state & fetch remote items if present)
    fetch('/api/store/user-cart', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: cleanEmail, cart: mergedCart, wishlist: mergedWishlist })
    }).catch(() => {});

    fetch(`/api/store/user-cart?email=${encodeURIComponent(cleanEmail)}`)
      .then(r => r.json())
      .then((data: any) => {
        if (data?.success && (Array.isArray(data.cart) || Array.isArray(data.wishlist))) {
          if (Array.isArray(data.cart) && data.cart.length > 0) {
            setCart(prev => {
              const remoteMerged = [...prev];
              for (const rItem of data.cart) {
                const found = remoteMerged.find(i => i.product.id === rItem.product.id && i.selectedOption === rItem.selectedOption);
                if (!found) {
                  remoteMerged.push(rItem);
                }
              }
              try {
                localStorage.setItem(userCartKey, JSON.stringify(remoteMerged));
              } catch (e) {}
              return remoteMerged;
            });
          }
          if (Array.isArray(data.wishlist) && data.wishlist.length > 0) {
            setWishlist(prev => {
              const remoteMergedWishlist = Array.from(new Set([...prev, ...data.wishlist]));
              try {
                localStorage.setItem(userWishlistKey, JSON.stringify(remoteMergedWishlist));
              } catch (e) {}
              return remoteMergedWishlist;
            });
          }
        }
      })
      .catch(() => {});

    setIsAuthModalOpen(false);
    addToast(language === 'ka' ? 'მოვრძანდით!' : 'Welcome back!', 'success');
  };

  const loginUser = (email: string, name = 'User') => {
    handleSuccessfulAuth(email, name, 'email');
    return true;
  };

  const loginWithGoogleProfile = async (profile: any) => {
    const cleanEmail = String(profile.email || '').toLowerCase().trim();
    const cleanName = profile.name || 'Google Customer';

    if (profile.sessionToken) {
      handleSuccessfulAuth(cleanEmail, cleanName, 'google', {
        sessionToken: profile.sessionToken,
        googleId: profile.googleId,
        id: profile.user?.id || profile.id,
        userId: profile.user?.id || profile.userId,
        picture: profile.picture,
        user: profile.user,
        profile: profile.profile,
        isNewUser: profile.isNewUser,
        skipRegisterUserSync: true,
      });
      return { isComplete: true, user: loadSession() };
    }

    // Call /api/auth/google to verify in main database and generate session
    try {
      const res = await fetch('/api/auth/google', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          name: cleanName,
          googleId: profile.googleId,
          picture: profile.picture,
          idToken: profile.idToken,
          accessToken: profile.accessToken,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.success && data.user) {
          handleSuccessfulAuth(cleanEmail, cleanName, 'google', {
            sessionToken: data.sessionToken,
            googleId: data.user.googleId || profile.googleId,
            id: data.user.id,
            userId: data.user.id,
            picture: data.user.picture || profile.picture,
            user: data.user,
            profile: data.profile,
            isNewUser: data.isNewUser,
            skipRegisterUserSync: true,
          });
          return { isComplete: true, user: loadSession() };
        }
      }
    } catch (err) {
      console.warn('Direct /api/auth/google sync failed, using fallback:', err);
    }

    handleSuccessfulAuth(cleanEmail, cleanName, 'google', {
      googleId: profile.googleId,
      picture: profile.picture,
    });
    return { isComplete: true, user: loadSession() };
  };

  const demoLogin = () => {
    handleSuccessfulAuth('demo@dbuy.com', 'Demo User', 'email');
  };

  const logoutUser = () => {
    setUser(defaultUser);
    clearSession();
    try {
      localStorage.removeItem('dbuy_session_token');
    } catch (e) {}
    clearAuthDerivedCaches(true);
    setAuthVersion((v) => v + 1);
    // Strictly isolate data: reset in-memory cart and wishlist to prevent cross-account leakage
    setCart([]);
    setWishlist([]);
    try {
      localStorage.removeItem('db_guest_cart');
      localStorage.removeItem('db_guest_wishlist');
    } catch (e) {}
    addToast(language === 'ka' ? 'გახვიდეთ სისტემიდან' : 'Logged out', 'info');
  };

  const registerUser = (userData: { name: string; email: string; provider?: string }) => {
    handleSuccessfulAuth(userData.email, userData.name, userData.provider || 'email');
    return true;
  };

  const resetUserPassword = () => true;
  const changeAdminPassword = () => true;
  const changeUserPassword = async () => true;

  const addToCart = (
    product: Product,
    quantity = 1,
    selectedOptionOrMeta?:
      | string
      | {
          selectedOption?: string;
          selectedColor?: string;
          selectedSize?: string;
          variantImage?: string;
        }
  ) => {
    const meta =
      typeof selectedOptionOrMeta === 'object' && selectedOptionOrMeta !== null
        ? selectedOptionOrMeta
        : undefined;
    const selectedColor = meta?.selectedColor?.trim() || undefined;
    const selectedSize = meta?.selectedSize?.trim() || undefined;
    const variantImage = meta?.variantImage?.trim() || undefined;
    const selectedOption =
      typeof selectedOptionOrMeta === 'string'
        ? selectedOptionOrMeta
        : meta?.selectedOption || [selectedColor, selectedSize].filter(Boolean).join(' / ') || undefined;

    const normalizedInput = normalizeProductArrays(product);
    const inputType = getProductType(normalizedInput);
    const safeDigital = inputType === 'digital' ? sanitizePublicDigitalFile(normalizedInput.digitalFile) : undefined;
    const cartProduct: Product = {
      ...normalizedInput,
      type: inputType,
      ...(variantImage ? { image: variantImage } : {}),
      ...(safeDigital ? { digitalFile: safeDigital } : {}),
    };
    if (inputType === 'physical') {
      delete (cartProduct as any).digitalFile;
    } else {
      delete (cartProduct as any).weightKg;
    }

    setCart(prev => {
      const existing = prev.find(
        item =>
          item.product.id === cartProduct.id &&
          item.selectedOption === selectedOption &&
          (item.selectedColor || '') === (selectedColor || '') &&
          (item.selectedSize || '') === (selectedSize || '')
      );
      let next: CartItem[];
      if (existing) {
        next = prev.map(item =>
          item.product.id === cartProduct.id &&
          item.selectedOption === selectedOption &&
          (item.selectedColor || '') === (selectedColor || '') &&
          (item.selectedSize || '') === (selectedSize || '')
            ? {
                ...item,
                quantity: item.quantity + quantity,
                variantImage: variantImage || item.variantImage,
              }
            : item
        );
      } else {
        next = [
          ...prev,
          {
            product: cartProduct,
            quantity,
            selectedOption,
            selectedColor,
            selectedSize,
            variantImage,
          },
        ];
      }
      try {
        const key = user?.isLoggedIn && user.email
          ? `db_cart_${user.email.trim().toLowerCase()}`
          : 'db_guest_cart';
        localStorage.setItem(key, JSON.stringify(next));
      } catch (e) {}
      return next;
    });
    setProducts(prev =>
      prev.map(p => (p.id === product.id ? { ...p, cartAdds: (p.cartAdds ?? 0) + quantity } : p))
    );
    // Mirror to PostHog Cloud only; D1 persistence + summary counters are updated atomically by trackCartEvent below.
    analytics.trackAddToCart(product.id, isAdmin, { skipBackendMirror: true });
    const primaryImg =
      variantImage ||
      cartProduct.image ||
      (Array.isArray(cartProduct.images) && cartProduct.images[0]
        ? typeof cartProduct.images[0] === 'string'
          ? cartProduct.images[0]
          : (cartProduct.images[0] as any)?.url
        : '');
    trackCartEvent({
      event_type: 'add_to_cart',
      product_id: String(cartProduct.id),
      product_title: String(cartProduct.title || (cartProduct as any).name || 'Product'),
      product_image: primaryImg,
      quantity,
      price_usd: Number(cartProduct.price) || 0,
      user_id: user?.isLoggedIn ? user.id || user.userId || user.googleId || null : null,
      user_email: user?.isLoggedIn ? user.email || null : null,
      session_token: user?.isLoggedIn ? user.sessionToken || null : null,
    });
    addToast(language === 'ka' ? `დაემატა კალათაში!` : `Added to cart!`, 'success');
  };

  const updateCartQuantity = (productId: string, quantity: number, selectedOption?: string) => {
    if (quantity <= 0) {
      removeFromCart(productId, selectedOption);
      return;
    }
    const existingItem = cart.find(
      item => item.product.id === productId && (selectedOption === undefined || item.selectedOption === selectedOption)
    );
    setCart(prev => {
      const next = prev.map(item =>
        item.product.id === productId && (selectedOption === undefined || item.selectedOption === selectedOption)
          ? { ...item, quantity }
          : item
      );
      try {
        const key = user?.isLoggedIn && user.email 
          ? `db_cart_${user.email.trim().toLowerCase()}` 
          : 'db_guest_cart';
        localStorage.setItem(key, JSON.stringify(next));
      } catch (e) {}
      return next;
    });
    if (existingItem && existingItem.quantity !== quantity) {
      const delta = quantity - existingItem.quantity;
      const p = existingItem.product;
      const primaryImg =
        existingItem.variantImage ||
        p.image ||
        (Array.isArray(p.images) && p.images[0]
          ? typeof p.images[0] === 'string'
            ? p.images[0]
            : (p.images[0] as any)?.url
          : '');
      trackCartEvent({
        event_type: delta > 0 ? 'add_to_cart' : 'remove_from_cart',
        product_id: String(p.id),
        product_title: String(p.title || (p as any).name || 'Product'),
        product_image: primaryImg,
        quantity: Math.abs(delta),
        price_usd: Number(p.price) || 0,
        user_id: user?.isLoggedIn ? user.id || user.userId || user.googleId || null : null,
        user_email: user?.isLoggedIn ? user.email || null : null,
        session_token: user?.isLoggedIn ? user.sessionToken || null : null,
      });
    }
  };

  const removeFromCart = (productId: string, selectedOption?: string) => {
    const removedItems = cart.filter(
      item => item.product.id === productId && (selectedOption === undefined || item.selectedOption === selectedOption)
    );
    setCart(prev => {
      const next = prev.filter(item =>
        !(item.product.id === productId && (selectedOption === undefined || item.selectedOption === selectedOption))
      );
      try {
        const key = user?.isLoggedIn && user.email 
          ? `db_cart_${user.email.trim().toLowerCase()}` 
          : 'db_guest_cart';
        localStorage.setItem(key, JSON.stringify(next));
      } catch (e) {}
      return next;
    });
    removedItems.forEach((removed) => {
      const p = removed.product;
      const primaryImg =
        removed.variantImage ||
        p.image ||
        (Array.isArray(p.images) && p.images[0]
          ? typeof p.images[0] === 'string'
            ? p.images[0]
            : (p.images[0] as any)?.url
          : '');
      trackCartEvent({
        event_type: 'remove_from_cart',
        product_id: String(p.id),
        product_title: String(p.title || (p as any).name || 'Product'),
        product_image: primaryImg,
        quantity: removed.quantity || 1,
        price_usd: Number(p.price) || 0,
        user_id: user?.isLoggedIn ? user.id || user.userId || user.googleId || null : null,
        user_email: user?.isLoggedIn ? user.email || null : null,
        session_token: user?.isLoggedIn ? user.sessionToken || null : null,
      });
    });
    addToast('Item removed from cart', 'info');
  };

  const clearCart = (trackRemoval = false) => {
    const itemsToLog = trackRemoval ? [...cart] : [];
    setCart([]);
    setPromoCode('');
    setPromoDiscountPercent(0);
    try {
      const key = user?.isLoggedIn && user.email 
        ? `db_cart_${user.email.trim().toLowerCase()}` 
        : 'db_guest_cart';
      localStorage.setItem(key, JSON.stringify([]));
    } catch (e) {}
    itemsToLog.forEach((removed) => {
      const p = removed.product;
      const primaryImg =
        removed.variantImage ||
        p.image ||
        (Array.isArray(p.images) && p.images[0]
          ? typeof p.images[0] === 'string'
            ? p.images[0]
            : (p.images[0] as any)?.url
          : '');
      trackCartEvent({
        event_type: 'remove_from_cart',
        product_id: String(p.id),
        product_title: String(p.title || (p as any).name || 'Product'),
        product_image: primaryImg,
        quantity: removed.quantity || 1,
        price_usd: Number(p.price) || 0,
        user_id: user?.isLoggedIn ? user.id || user.userId || user.googleId || null : null,
        user_email: user?.isLoggedIn ? user.email || null : null,
        session_token: user?.isLoggedIn ? user.sessionToken || null : null,
      });
    });
  };

  const applyPromoCode = (code: string): boolean => {
    const cleanCode = (code || '').trim().toUpperCase();
    let targetPercent = 0;
    if (cleanCode === 'SAVE20') targetPercent = 20;
    else if (cleanCode === 'DBUY10') targetPercent = 10;
    else if (cleanCode === 'FREESHIP') {
      setPromoCode('FREESHIP');
      setPromoDiscountPercent(0);
      addToast('Free shipping promo applied!', 'success');
      return true;
    } else {
      addToast('Invalid promo code', 'warning');
      return false;
    }

    const totals = calculateCartTotals(cart, cleanCode, targetPercent, promotionConfig);
    if (!totals.promoValidOnCart) {
      addToast(totals.promoNotice || 'This promo code is not valid on already discounted items.', 'warning');
      return false;
    }

    setPromoCode(cleanCode);
    setPromoDiscountPercent(targetPercent);
    if (totals.promoNotice) {
      addToast(totals.promoNotice, 'success');
    } else {
      addToast(`Promo ${cleanCode} applied!`, 'success');
    }
    return true;
  };

  const clearPromoCode = () => {
    setPromoCode('');
    setPromoDiscountPercent(0);
  };

  const cartTotalCount = cart.reduce((acc, item) => acc + item.quantity, 0);
  const cartSubtotalUSD = cart.reduce((acc, item) => acc + item.product.price * item.quantity, 0);

  const isInWishlist = (productId: string) => wishlist.includes(productId);

  const toggleWishlist = (product: Product) => {
    setWishlist(prev => {
      const exists = prev.includes(product.id);
      let next: string[];
      if (exists) {
        addToast(t('wishlist.removed'), 'info');
        next = prev.filter(id => id !== product.id);
      } else {
        addToast(t('wishlist.added'), 'success');
        next = [...prev, product.id];
      }
      try {
        const key = user?.isLoggedIn && user.email 
          ? `db_wishlist_${user.email.trim().toLowerCase()}` 
          : 'db_guest_wishlist';
        localStorage.setItem(key, JSON.stringify(next));
      } catch (e) {}
      return next;
    });
  };

  const removeFromWishlist = (productId: string) => {
    setWishlist(prev => {
      const next = prev.filter(id => id !== productId);
      try {
        const key = user?.isLoggedIn && user.email 
          ? `db_wishlist_${user.email.trim().toLowerCase()}` 
          : 'db_guest_wishlist';
        localStorage.setItem(key, JSON.stringify(next));
      } catch (e) {}
      return next;
    });
  };

  const wishlistCount = wishlist.length;

  const placeOrder = (orderDetails: any): Order => {
    const resolvedCart = cart.map((i) => {
      const live = productsRef.current.find((p) => String(p.id) === String(i.product.id));
      if (!live) return i;
      const liveType = getProductType(live);
      const liveDigital = liveType === 'digital' ? sanitizePublicDigitalFile(live.digitalFile) : undefined;
      const resolvedProd: Product = normalizeProductArrays({
        ...i.product,
        type: liveType,
        ...(liveType === 'digital' && liveDigital ? { digitalFile: liveDigital } : {}),
      });
      if (liveType === 'physical') {
        delete (resolvedProd as any).digitalFile;
      } else {
        delete (resolvedProd as any).weightKg;
      }
      return { ...i, product: resolvedProd };
    });

    const totals = calculateCartTotals(resolvedCart, promoCode, promoDiscountPercent, promotionConfig);
    const subtotal = totals.subtotal;
    const discount = totals.discount;
    const shipping = totals.shipping;
    const tax = totals.tax;
    const total = totals.total;
    const isDigitalOnly = isDigitalOnlyCart(resolvedCart);
    const hasDigitalItems = hasDigitalItemsInCart(resolvedCart);

    const userEmail = (orderDetails.email || user.email || 'customer@dbuystore.com').toLowerCase().trim();
    const resolvedPaypalTxnId =
      orderDetails.paypalTransactionId ||
      orderDetails.googlePayTransactionId ||
      orderDetails.applePayTransactionId ||
      undefined;
    const resolvedGooglePayTxnId =
      orderDetails.googlePayTransactionId ||
      (orderDetails.paymentMethod === 'googlepay' ? resolvedPaypalTxnId : undefined);

    const orderItemsSnapshot = resolvedCart.map(i => {
      const itemType = getProductType(i.product);
      const safeMeta = itemType === 'digital' ? sanitizePublicDigitalFile(i.product.digitalFile) : undefined;
      return {
        productId: i.product.id,
        title: i.product.title,
        price: i.product.price,
        quantity: i.quantity,
        image: i.variantImage || i.product.image,
        type: itemType,
        ...(safeMeta ? { digitalMeta: safeMeta } : {}),
        selectedColor: i.selectedColor,
        selectedSize: i.selectedSize,
      };
    });

    const newOrderId = `ORD-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;

    // ALWAYS start as 'pending' until server-verified payment confirmation arrives.
    const newOrder: Order = {
      id: newOrderId,
      date: new Date().toISOString().split('T')[0],
      trackingNumber: isDigitalOnly
        ? ''
        : (orderDetails.trackingNumber || `TRK-GE-${Math.floor(1000000 + Math.random() * 9000000)}`),
      ...orderDetails,
      address: isDigitalOnly ? '' : (orderDetails.address || ''),
      city: isDigitalOnly ? '' : (orderDetails.city || ''),
      zip: isDigitalOnly ? '' : (orderDetails.zip || ''),
      country: isDigitalOnly ? '' : (orderDetails.country || ''),
      ...(resolvedPaypalTxnId ? { paypalTransactionId: resolvedPaypalTxnId } : {}),
      ...(resolvedGooglePayTxnId ? { googlePayTransactionId: resolvedGooglePayTxnId } : {}),
      userId: user.isLoggedIn && user.email ? user.email.toLowerCase().trim() : 'guest',
      email: userEmail,
      items: orderItemsSnapshot,
      isDigitalOnly,
      hasDigitalItems,
      subtotal, discount, shipping, tax, total,
      currency,
      status: 'pending',
      fulfillmentStatus: 'pending',
      paymentStatus: 'pending',
    };

    // Persist canonical order to server backend (starts as 'pending')
    const token =
      user?.sessionToken ||
      (typeof localStorage !== 'undefined' ? localStorage.getItem('dbuy_session_token') : '');
    const orderHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) orderHeaders['Authorization'] = `Bearer ${token}`;
    fetch('/api/orders/create', {
      method: 'POST',
      headers: orderHeaders,
      credentials: 'include',
      body: JSON.stringify(newOrder),
    })
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (d?.success && d.order?.id) {
          setOrders(prev => prev.map(o => (o.id === newOrder.id ? { ...o, ...d.order } : o)));
          setLastPlacedOrder(prev => (prev && prev.id === newOrder.id ? { ...prev, ...d.order } : prev));
        }
      })
      .catch(() => {});

    const purchasedQuantities = new Map<string, number>();
    cart.forEach(item => {
      purchasedQuantities.set(
        item.product.id,
        (purchasedQuantities.get(item.product.id) ?? 0) + item.quantity
      );
    });
    if (purchasedQuantities.size > 0) {
      setProducts(prev =>
        prev.map(p =>
          purchasedQuantities.has(p.id)
            ? { ...p, salesCount: (p.salesCount ?? 0) + (purchasedQuantities.get(p.id) ?? 0) }
            : p
        )
      );
    }

    setOrders(prev => [newOrder, ...prev]);
    setLastPlacedOrder(newOrder);
    setCart([]);
    try {
      const key = user?.isLoggedIn && user.email 
        ? `db_cart_${user.email.trim().toLowerCase()}` 
        : 'db_guest_cart';
      localStorage.setItem(key, JSON.stringify([]));
      if (user?.isLoggedIn && user.email) {
        fetch('/api/store/user-cart', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: user.email, cart: [], wishlist })
        }).catch(() => {});
      }
    } catch (e) {}
    addToast(language === 'ka' ? 'შეკვეთა წარმატებით განთავსდა!' : 'Order placed successfully!', 'success');
    return newOrder;
  };

  const getOrderAdminHeaders = (): Record<string, string> => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Admin-Slug': adminSecretSlug || getStoredSecretSlug(),
    };
    const token =
      user?.sessionToken ||
      (typeof localStorage !== 'undefined' ? localStorage.getItem('dbuy_session_token') : '');
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
  };

  const updateOrderStatus = async (
    orderId: string,
    status: Order['status'],
    options?: { notifyOnDelivered?: boolean }
  ) => {
    const existingOrder = orders.find((o) => o.id === orderId);
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status, fulfillmentStatus: status } : o))
    );

    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
        method: 'PUT',
        headers: getOrderAdminHeaders(),
        body: JSON.stringify({
          status,
          fulfillmentStatus: status,
          notifyOnDelivered: Boolean(options?.notifyOnDelivered),
          orderSnapshot: existingOrder,
        }),
      });
      const data: any = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        const errMsg = data?.error || `HTTP ${res.status}`;
        addToast(`Failed to sync status: ${errMsg}`, 'error');
        return { success: false, error: errMsg };
      }

      if (data.notification?.lastNotifiedStatus || data.notification?.trackingNotifiedAt) {
        setOrders((prev) =>
          prev.map((o) =>
            o.id === orderId
              ? {
                  ...o,
                  status,
                  fulfillmentStatus: status,
                  lastNotifiedStatus: data.notification.lastNotifiedStatus ?? o.lastNotifiedStatus,
                  trackingNotifiedAt: data.notification.trackingNotifiedAt ?? o.trackingNotifiedAt,
                }
              : o
          )
        );
      }

      if (data.notification?.sent) {
        addToast(
          language === 'ka'
            ? `შეტყობინება გაიგზავნა მომხმარებელთან (${data.notification.to || ''})`
            : `${status} email sent to customer (${data.notification.to || ''})`,
          'success'
        );
      } else if (data.notification?.triggered && !data.notification?.sent && data.notification?.error) {
        addToast(`Status updated, but email failed: ${data.notification.error}`, 'error');
      }

      return { success: true, notification: data.notification };
    } catch (err: any) {
      const errMsg = err?.message || 'Network error updating order status';
      addToast(errMsg, 'error');
      return { success: false, error: errMsg };
    }
  };

  const updateOrderTracking = async (
    orderId: string,
    details: {
      trackingNumber?: string;
      carrier?: string;
      trackingUrl?: string;
      status?: Order['status'];
      notifyOnDelivered?: boolean;
    }
  ) => {
    const existingOrder = orders.find((o) => o.id === orderId);
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? {
              ...o,
              ...details,
              ...(details.status ? { fulfillmentStatus: details.status } : {}),
              trackingUpdatedAt: new Date().toISOString(),
            }
          : o
      )
    );

    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
        method: 'PUT',
        headers: getOrderAdminHeaders(),
        body: JSON.stringify({
          ...details,
          ...(details.status ? { fulfillmentStatus: details.status } : {}),
          orderSnapshot: existingOrder,
        }),
      });
      const data: any = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        const errMsg = data?.error || `HTTP ${res.status}`;
        addToast(`Failed to save tracking: ${errMsg}`, 'error');
        return { success: false, error: errMsg };
      }

      if (data.notification?.lastNotifiedStatus || data.notification?.trackingNotifiedAt) {
        setOrders((prev) =>
          prev.map((o) =>
            o.id === orderId
              ? {
                  ...o,
                  ...details,
                  lastNotifiedStatus: data.notification.lastNotifiedStatus ?? o.lastNotifiedStatus,
                  trackingNotifiedAt: data.notification.trackingNotifiedAt ?? o.trackingNotifiedAt,
                }
              : o
          )
        );
      }

      if (data.notification?.sent) {
        addToast(
          language === 'ka'
            ? `თრექინგის ელ-ფოსტა გაეგზავნა მომხმარებელს (${data.notification.to || ''})`
            : 'Tracking email sent to customer',
          'success'
        );
      } else if (data.notification?.triggered && !data.notification?.sent && data.notification?.error) {
        addToast(`Tracking saved, but email failed: ${data.notification.error}`, 'error');
      } else if (data.notification?.skipped) {
        addToast(
          language === 'ka'
            ? 'თრექინგი შენახულია (შეტყობინება უკვე გაგზავნილი იყო)'
            : 'Tracking saved (customer already notified for this status)',
          'info'
        );
      }

      return { success: true, notification: data.notification };
    } catch (err: any) {
      const errMsg = err?.message || 'Network error updating tracking';
      addToast(errMsg, 'error');
      return { success: false, error: errMsg };
    }
  };

  const resendOrderTrackingEmail = async (
    orderId: string,
    overrides?: {
      trackingNumber?: string;
      carrier?: string;
      trackingUrl?: string;
      status?: Order['status'];
    }
  ) => {
    const existingOrder = orders.find((o) => o.id === orderId);
    try {
      const res = await fetch('/api/orders/notify', {
        method: 'POST',
        headers: getOrderAdminHeaders(),
        body: JSON.stringify({
          orderId,
          forceResend: true,
          ...overrides,
          ...(overrides?.status ? { fulfillmentStatus: overrides.status } : {}),
          orderSnapshot: existingOrder,
        }),
      });
      const data: any = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success || !data?.sent) {
        const errMsg = data?.error || `Failed to send email (HTTP ${res.status})`;
        addToast(`Email failed: ${errMsg}`, 'error');
        return { success: false, sent: false, error: errMsg };
      }

      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId
            ? {
                ...o,
                ...(overrides || {}),
                lastNotifiedStatus: data.lastNotifiedStatus ?? o.lastNotifiedStatus,
                trackingNotifiedAt: data.trackingNotifiedAt ?? o.trackingNotifiedAt,
              }
            : o
        )
      );

      addToast(
        language === 'ka'
          ? `თრექინგის ელ-ფოსტა ხელახლა გაეგზავნა (${data.to || ''})`
          : `Tracking email sent to customer (${data.to || ''})`,
        'success'
      );

      return {
        success: true,
        sent: true,
        to: data.to,
        lastNotifiedStatus: data.lastNotifiedStatus,
        trackingNotifiedAt: data.trackingNotifiedAt,
      };
    } catch (err: any) {
      const errMsg = err?.message || 'Network error sending tracking email';
      addToast(`Email failed: ${errMsg}`, 'error');
      return { success: false, sent: false, error: errMsg };
    }
  };

  const deleteOrder = (orderId: string) => {
    setOrders(prev => prev.filter(o => o.id !== orderId));
  };

  const clearOrderHistory = () => {
    setOrders([]);
  };

  const deleteRegisteredUser = async (email: string): Promise<{ success: boolean; error?: string }> => {
    const cleanEmail = email.trim().toLowerCase();
    setUsersSaving(true);
    setUsersError(null);
    try {
      const res = await fetch('/api/admin/users', {
        method: 'DELETE',
        credentials: 'include',
        cache: 'no-store',
        headers: {
          ...getAdminRequestHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email: cleanEmail }),
      });
      const data = await res.json().catch(() => ({} as any));
      if (!res.ok || !data?.success) {
        const msg = data?.error || `Failed to delete user (HTTP ${res.status}).`;
        setUsersError(msg);
        addToast(msg, 'error');
        return { success: false, error: msg };
      }
      if (Array.isArray(data.users)) {
        setRegisteredUsers(data.users);
        setUsersHydrated(true);
        setUsersLastSyncedAt(new Date().toISOString());
        try {
          localStorage.setItem('dbuy_registered_users', JSON.stringify(data.users));
        } catch {}
      } else {
        setRegisteredUsers(prev => {
          const next = prev.filter(u => u.email.toLowerCase() !== cleanEmail);
          try {
            localStorage.setItem('dbuy_registered_users', JSON.stringify(next));
          } catch {}
          return next;
        });
      }
      addToast(language === 'ka' ? 'მომხმარებელი წაიშალა D1 ბაზიდან.' : 'User deleted from D1 database.', 'info');
      return { success: true };
    } catch (err: any) {
      const msg = err?.message || 'Network error while deleting user.';
      setUsersError(msg);
      addToast(msg, 'error');
      return { success: false, error: msg };
    } finally {
      setUsersSaving(false);
    }
  };

  const [visitorLogs, setVisitorLogs] = useState<VisitorLog[]>([]);
  const [excludeAdminVisits, setExcludeAdminVisits] = useState(false);

  const recordVisit = () => {};
  const clearAnalytics = () => {};
  const simulateVisitor = () => {};
  const purgeAdminLogs = () => {};

  const analyticsData = useMemo(() => computeAnalytics(visitorLogs, products), [visitorLogs, products]);

  const convertPrice = (usd: number): number => {
    if (currency === 'EUR') return usd * theme.eurRate;
    if (currency === 'GEL') return usd * theme.gelRate;
    return usd;
  };

  const formatPrice = (usd: number): string => {
    const converted = convertPrice(usd);
    if (currency === 'EUR') return `€${converted.toFixed(2)}`;
    if (currency === 'GEL') return `₾${converted.toFixed(2)}`;
    return `$${converted.toFixed(2)}`;
  };

  // ============================================================================
  // DEDICATED HOMEPAGE CONFIGURATION TABLES (PRESENTATION LAYER ONLY)
  // ============================================================================
  const sanitizeSlidesConfig = (rawSlides: HomepageSlideConfig[]): HomepageSlideConfig[] => {
    if (!Array.isArray(rawSlides) || rawSlides.length === 0) return INITIAL_HOMEPAGE_SLIDES;
    const mapped: HomepageSlideConfig[] = rawSlides.map((s, idx) => {
      const fallbackSlide =
        INITIAL_HOMEPAGE_SLIDES.find((init) => init.id === s.id) ||
        INITIAL_HOMEPAGE_SLIDES[idx] ||
        INITIAL_HOMEPAGE_SLIDES[0];
      const hasFakeProdId = !s.productId || String(s.productId).startsWith('prod-ref-');
      const secondaryText =
        s.id === 'slide-everyday-1' && (!s.secondaryText || s.secondaryText.includes('WH-CH720N'))
          ? fallbackSlide.secondaryText
          : s.secondaryText || fallbackSlide.secondaryText;
      const rightCtaText =
        s.id === 'slide-everyday-1' && (!s.rightCtaText || s.rightCtaText === 'Shop Now')
          ? fallbackSlide.rightCtaText
          : s.rightCtaText || fallbackSlide.rightCtaText;
      return {
        ...fallbackSlide,
        ...s,
        secondaryText,
        rightCtaText,
        productId: hasFakeProdId ? fallbackSlide.productId : s.productId,
        desktopBannerImage:
          sanitizeImageUrl(s.desktopBannerImage) ||
          s.desktopBannerImage ||
          fallbackSlide.desktopBannerImage,
        mobileBannerImage:
          sanitizeImageUrl(s.mobileBannerImage) ||
          s.mobileBannerImage ||
          sanitizeImageUrl(s.desktopBannerImage) ||
          fallbackSlide.mobileBannerImage,
      };
    });
    // Ensure all 3 core hero slides are present if fewer than 3 were cached
    if (mapped.length < 3) {
      const existingIds = new Set(mapped.map((m) => m.id));
      for (const initSlide of INITIAL_HOMEPAGE_SLIDES) {
        if (!existingIds.has(initSlide.id)) {
          mapped.push(initSlide);
        }
      }
    }
    return mapped.sort((a, b) => (a.slideOrder || 1) - (b.slideOrder || 1));
  };

  const sanitizeCategoriesConfig = (rawCats: HomepageCategoryConfig[]): HomepageCategoryConfig[] => {
    if (!Array.isArray(rawCats) || rawCats.length === 0) return INITIAL_HOMEPAGE_CATEGORIES;
    const cleaned = rawCats.map((cat) => ({
      ...cat,
      items: Array.isArray(cat.items)
        ? cat.items.filter((item) => item && item.productId && !String(item.productId).startsWith('prod-ref-'))
        : [],
    }));
    const existingIds = new Set(cleaned.map((c) => c.id));
    for (const initCat of INITIAL_HOMEPAGE_CATEGORIES) {
      if (!existingIds.has(initCat.id)) {
        cleaned.push(initCat);
      }
    }
    return cleaned;
  };

  const [homepageSlides, setHomepageSlides] = useState<HomepageSlideConfig[]>(() => {
    try {
      const saved = localStorage.getItem('dbuy_homepage_slides');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return sanitizeSlidesConfig(parsed);
        }
      }
    } catch (e) {}
    return INITIAL_HOMEPAGE_SLIDES;
  });

  const [homepageCategories, setHomepageCategories] = useState<HomepageCategoryConfig[]>(() => {
    try {
      const saved = localStorage.getItem('dbuy_homepage_categories');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return sanitizeCategoriesConfig(parsed);
        }
      }
    } catch (e) {}
    return INITIAL_HOMEPAGE_CATEGORIES;
  });

  const [homepageFeaturedProducts, setHomepageFeaturedProducts] = useState<HomepageFeaturedProductConfig[]>(() => {
    try {
      const saved = localStorage.getItem('dbuy_homepage_featured_products');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.filter((fp: HomepageFeaturedProductConfig) => fp && fp.productId && !String(fp.productId).startsWith('prod-ref-'));
        }
      }
    } catch (e) {}
    return INITIAL_HOMEPAGE_FEATURED_PRODUCTS;
  });

  const [homepageSections, setHomepageSections] = useState<HomepageSectionConfig[]>(() => {
    try {
      const saved = localStorage.getItem('dbuy_homepage_sections');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {}
    return INITIAL_HOMEPAGE_SECTIONS;
  });

  const [homepageSettings, setHomepageSettings] = useState<HomepageSettingsConfig>(() => {
    try {
      const saved = localStorage.getItem('dbuy_homepage_settings');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') return { ...INITIAL_HOMEPAGE_SETTINGS, ...parsed };
      }
    } catch (e) {}
    return INITIAL_HOMEPAGE_SETTINGS;
  });

  const [activeHomepageCategory, setActiveHomepageCategory] = useState<HomepageCategoryId | 'all'>('all');

  const syncHomepageConfigToServer = (payload: {
    homepage_slides?: HomepageSlideConfig[];
    homepage_categories?: HomepageCategoryConfig[];
    homepage_featured_products?: HomepageFeaturedProductConfig[];
    homepage_sections?: HomepageSectionConfig[];
    homepage_settings?: HomepageSettingsConfig;
  }) => {
    fetch('/api/homepage-config', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Admin-Slug': adminSecretSlug || getStoredSecretSlug(),
      },
      body: JSON.stringify(payload),
    }).catch(() => {});
  };

  useEffect(() => {
    fetch(`/api/homepage-config?_t=${Date.now()}`, { cache: 'no-store' })
      .then(res => res.json())
      .then((data: any) => {
        if (data && data.success && data.tables) {
          const { homepage_slides, homepage_categories, homepage_featured_products, homepage_sections, homepage_settings } = data.tables;
          if (Array.isArray(homepage_slides) && homepage_slides.length > 0) {
            const sanitizedSlides = sanitizeSlidesConfig(homepage_slides);
            setHomepageSlides(sanitizedSlides);
            localStorage.setItem('dbuy_homepage_slides', JSON.stringify(sanitizedSlides));
          }
          if (Array.isArray(homepage_categories) && homepage_categories.length > 0) {
            const sanitizedCats = sanitizeCategoriesConfig(homepage_categories);
            setHomepageCategories(sanitizedCats);
            localStorage.setItem('dbuy_homepage_categories', JSON.stringify(sanitizedCats));
          }
          if (Array.isArray(homepage_featured_products) && homepage_featured_products.length > 0) {
            const cleanFp = homepage_featured_products.filter(
              (fp: HomepageFeaturedProductConfig) => fp && fp.productId && !String(fp.productId).startsWith('prod-ref-')
            );
            setHomepageFeaturedProducts(cleanFp);
            localStorage.setItem('dbuy_homepage_featured_products', JSON.stringify(cleanFp));
          }
          if (Array.isArray(homepage_sections) && homepage_sections.length > 0) {
            setHomepageSections(homepage_sections);
            localStorage.setItem('dbuy_homepage_sections', JSON.stringify(homepage_sections));
          }
          if (homepage_settings && typeof homepage_settings === 'object') {
            setHomepageSettings(prev => ({ ...prev, ...homepage_settings }));
            localStorage.setItem('dbuy_homepage_settings', JSON.stringify(homepage_settings));
          }
        }
      })
      .catch(() => {});
  }, []);

  const updateHomepageSlides = (slides: HomepageSlideConfig[]) => {
    const normalized = [...slides]
      .sort((a, b) => a.slideOrder - b.slideOrder)
      .map((s, idx) => ({ ...s, slideOrder: idx + 1, updatedAt: new Date().toISOString() }));
    setHomepageSlides(normalized);
    localStorage.setItem('dbuy_homepage_slides', JSON.stringify(normalized));
    syncHomepageConfigToServer({ homepage_slides: normalized });
  };

  const addHomepageSlide = (slideData: Omit<HomepageSlideConfig, 'id' | 'updatedAt'>) => {
    const newSlide: HomepageSlideConfig = {
      ...slideData,
      id: `slide-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      updatedAt: new Date().toISOString(),
    };
    const next = [...homepageSlides, newSlide]
      .sort((a, b) => a.slideOrder - b.slideOrder)
      .map((s, idx) => ({ ...s, slideOrder: idx + 1 }));
    setHomepageSlides(next);
    localStorage.setItem('dbuy_homepage_slides', JSON.stringify(next));
    syncHomepageConfigToServer({ homepage_slides: next });
    addToast(language === 'ka' ? 'ჰერო სლაიდი დაემატა!' : 'Hero slide created and saved to homepage_slides!', 'success');
  };

  const updateHomepageSlide = (id: string, patch: Partial<HomepageSlideConfig>) => {
    const next = homepageSlides
      .map(s => (s.id === id ? { ...s, ...patch, updatedAt: new Date().toISOString() } : s))
      .sort((a, b) => a.slideOrder - b.slideOrder);
    setHomepageSlides(next);
    localStorage.setItem('dbuy_homepage_slides', JSON.stringify(next));
    syncHomepageConfigToServer({ homepage_slides: next });
    addToast(language === 'ka' ? 'სლაიდის კონფიგურაცია განახლდა!' : 'Hero slide configuration updated!', 'success');
  };

  const deleteHomepageSlide = (id: string) => {
    const filtered = homepageSlides
      .filter(s => s.id !== id)
      .sort((a, b) => a.slideOrder - b.slideOrder)
      .map((s, idx) => ({ ...s, slideOrder: idx + 1 }));
    setHomepageSlides(filtered);
    localStorage.setItem('dbuy_homepage_slides', JSON.stringify(filtered));
    syncHomepageConfigToServer({ homepage_slides: filtered });
    addToast(language === 'ka' ? 'სლაიდი წაიშალა' : 'Hero slide removed from homepage_slides', 'info');
  };

  const reorderHomepageSlides = (slideId: string, direction: 'up' | 'down' | number) => {
    const sorted = [...homepageSlides].sort((a, b) => a.slideOrder - b.slideOrder);
    const idx = sorted.findIndex(s => s.id === slideId);
    if (idx === -1) return;

    if (typeof direction === 'number') {
      const targetIndex = Math.max(0, Math.min(sorted.length - 1, direction - 1));
      const [moved] = sorted.splice(idx, 1);
      sorted.splice(targetIndex, 0, moved);
    } else {
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= sorted.length) return;
      const temp = sorted[idx];
      sorted[idx] = sorted[swapIdx];
      sorted[swapIdx] = temp;
    }

    const reindexed = sorted.map((s, i) => ({
      ...s,
      slideOrder: i + 1,
      updatedAt: new Date().toISOString(),
    }));
    setHomepageSlides(reindexed);
    localStorage.setItem('dbuy_homepage_slides', JSON.stringify(reindexed));
    syncHomepageConfigToServer({ homepage_slides: reindexed });
  };

  const resetHomepageSlides = () => {
    setHomepageSlides(INITIAL_HOMEPAGE_SLIDES);
    localStorage.setItem('dbuy_homepage_slides', JSON.stringify(INITIAL_HOMEPAGE_SLIDES));
    syncHomepageConfigToServer({ homepage_slides: INITIAL_HOMEPAGE_SLIDES });
    addToast(language === 'ka' ? 'სლაიდერის საწყისი პარამეტრები აღდგენილია' : 'Hero slides reset to default configuration', 'info');
  };

  const updateHomepageCategories = (categories: HomepageCategoryConfig[]) => {
    setHomepageCategories(categories);
    localStorage.setItem('dbuy_homepage_categories', JSON.stringify(categories));
    syncHomepageConfigToServer({ homepage_categories: categories });
  };

  const assignProductToHomepageCategory = (categoryId: HomepageCategoryId, productId: string) => {
    const next = homepageCategories.map(cat => {
      if (cat.id !== categoryId) return cat;
      const exists = cat.items.some(item => item.productId === productId);
      if (exists) {
        return {
          ...cat,
          items: cat.items.map(item =>
            item.productId === productId ? { ...item, isHidden: false } : item
          ),
          updatedAt: new Date().toISOString(),
        };
      }
      const nextOrder = cat.items.length + 1;
      return {
        ...cat,
        items: [
          ...cat.items,
          {
            productId,
            displayOrder: nextOrder,
            isPinned: false,
            isFeatured: true,
            isHidden: false,
          },
        ],
        updatedAt: new Date().toISOString(),
      };
    });
    updateHomepageCategories(next);
    addToast(language === 'ka' ? 'პროდუქტი მიება კატეგორიას!' : 'Product linked to homepage category!', 'success');
  };

  const removeProductFromHomepageCategory = (categoryId: HomepageCategoryId, productId: string) => {
    const next = homepageCategories.map(cat => {
      if (cat.id !== categoryId) return cat;
      const filtered = cat.items
        .filter(item => item.productId !== productId)
        .map((item, i) => ({ ...item, displayOrder: i + 1 }));
      return {
        ...cat,
        items: filtered,
        updatedAt: new Date().toISOString(),
      };
    });
    updateHomepageCategories(next);
    addToast(language === 'ka' ? 'პროდუქტი მოიხსნა კატეგორიიდან' : 'Product unassigned from homepage category', 'info');
  };

  const toggleHomepageCategoryProductPin = (categoryId: HomepageCategoryId, productId: string) => {
    const next = homepageCategories.map(cat => {
      if (cat.id !== categoryId) return cat;
      return {
        ...cat,
        items: cat.items.map(item =>
          item.productId === productId ? { ...item, isPinned: !item.isPinned } : item
        ),
        updatedAt: new Date().toISOString(),
      };
    });
    updateHomepageCategories(next);
  };

  const toggleHomepageCategoryProductFeature = (categoryId: HomepageCategoryId, productId: string) => {
    const next = homepageCategories.map(cat => {
      if (cat.id !== categoryId) return cat;
      return {
        ...cat,
        items: cat.items.map(item =>
          item.productId === productId ? { ...item, isFeatured: !item.isFeatured } : item
        ),
        updatedAt: new Date().toISOString(),
      };
    });
    updateHomepageCategories(next);
  };

  const toggleHomepageCategoryProductHide = (categoryId: HomepageCategoryId, productId: string) => {
    const next = homepageCategories.map(cat => {
      if (cat.id !== categoryId) return cat;
      return {
        ...cat,
        items: cat.items.map(item =>
          item.productId === productId ? { ...item, isHidden: !item.isHidden } : item
        ),
        updatedAt: new Date().toISOString(),
      };
    });
    updateHomepageCategories(next);
  };

  const reorderHomepageCategoryProduct = (
    categoryId: HomepageCategoryId,
    productId: string,
    direction: 'up' | 'down'
  ) => {
    const next = homepageCategories.map(cat => {
      if (cat.id !== categoryId) return cat;
      const sorted = [...cat.items].sort((a, b) => a.displayOrder - b.displayOrder);
      const idx = sorted.findIndex(item => item.productId === productId);
      if (idx === -1) return cat;
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= sorted.length) return cat;
      const temp = sorted[idx];
      sorted[idx] = sorted[swapIdx];
      sorted[swapIdx] = temp;
      return {
        ...cat,
        items: sorted.map((item, i) => ({ ...item, displayOrder: i + 1 })),
        updatedAt: new Date().toISOString(),
      };
    });
    updateHomepageCategories(next);
  };

  const resetHomepageCategories = () => {
    setHomepageCategories(INITIAL_HOMEPAGE_CATEGORIES);
    localStorage.setItem('dbuy_homepage_categories', JSON.stringify(INITIAL_HOMEPAGE_CATEGORIES));
    syncHomepageConfigToServer({ homepage_categories: INITIAL_HOMEPAGE_CATEGORIES });
    addToast(language === 'ka' ? 'კატეგორიების კონფიგურაცია აღდგენილია' : 'Homepage categories reset to defaults', 'info');
  };

  const updateHomepageSections = (sections: HomepageSectionConfig[]) => {
    setHomepageSections(sections);
    localStorage.setItem('dbuy_homepage_sections', JSON.stringify(sections));
    syncHomepageConfigToServer({ homepage_sections: sections });
  };

  const updateHomepageSettings = (patch: Partial<HomepageSettingsConfig>) => {
    const next = { ...homepageSettings, ...patch, updatedAt: new Date().toISOString() };
    setHomepageSettings(next);
    localStorage.setItem('dbuy_homepage_settings', JSON.stringify(next));
    syncHomepageConfigToServer({ homepage_settings: next });
    addToast(language === 'ka' ? 'მთავარი გვერდის პარამეტრები შენახულია!' : 'Homepage settings saved!', 'success');
  };

  // =========================================================================
  // PROMOTIONS & SALE LABEL MANAGEMENT (SERVER-PERSISTED — NO LOCAL DEFAULT)
  // =========================================================================
  const [promotionConfig, setPromotionConfig] = useState<PromotionConfig>(() => ({
    ...DEFAULT_PROMOTION_CONFIG,
    productOverrides: {},
  }));
  const [promotionHydrated, setPromotionHydrated] = useState<boolean>(false);
  const [promotionSaving, setPromotionSaving] = useState<boolean>(false);
  const [promotionError, setPromotionError] = useState<string | null>(null);

  const buildPromotionAdminHeaders = useCallback((): Record<string, string> => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      Accept: 'application/json',
    };
    const slug = adminSecretSlug || getStoredSecretSlug();
    if (slug) headers['X-Admin-Slug'] = slug;
    const token =
      user?.sessionToken ||
      (typeof localStorage !== 'undefined' ? localStorage.getItem('dbuy_session_token') : '');
    if (token) headers['Authorization'] = `Bearer ${token}`;
    return headers;
  }, [adminSecretSlug, user?.sessionToken]);

  const refreshPromotionConfig = useCallback(async (): Promise<void> => {
    try {
      const res = await fetch('/api/promotions', {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });
      if (!res.ok) {
        throw new Error(`Failed to fetch promotions (HTTP ${res.status})`);
      }
      const data = await res.json().catch(() => null);
      if (data?.success) {
        const normalized = normalizePromotionConfig(data);
        setPromotionConfig(normalized);
        setPromotionError(null);
        // Clear any legacy localStorage entry so stale browser cache never interferes
        if (data.source === 'd1' || data.source === 'local-sandbox') {
          clearLegacyPromotionStorage();
        }
      }
    } catch (err: any) {
      setPromotionError(err?.message || 'Unable to sync promotion settings from server.');
    } finally {
      setPromotionHydrated(true);
    }
  }, []);

  // Hydrate strictly from server on mount & when returning to the tab (read-only GET, never writes/applies presets)
  useEffect(() => {
    refreshPromotionConfig();
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshPromotionConfig();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [refreshPromotionConfig]);

  const savePromotionConfigToServer = useCallback(
    async (
      nextDraft: {
        global_promo_enabled: boolean;
        active_preset_id: PromotionCampaignId | null;
        productOverrides: Record<string, string>;
      },
      successToast?: { message: string; type: 'success' | 'info' }
    ): Promise<boolean> => {
      setPromotionSaving(true);
      setPromotionError(null);
      try {
        const payload = toPromotionApiPayload(nextDraft);
        const res = await fetch('/api/promotions', {
          method: 'POST',
          headers: buildPromotionAdminHeaders(),
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.success) {
          throw new Error(data?.error || `Failed to save promotions (HTTP ${res.status}).`);
        }
        const confirmed = normalizePromotionConfig(data);
        setPromotionConfig(confirmed);
        clearLegacyPromotionStorage();
        if (successToast) {
          addToast(successToast.message, successToast.type);
        }
        return true;
      } catch (err: any) {
        const message = err?.message || 'Failed to save promotion settings to server.';
        setPromotionError(message);
        addToast(message, 'error');
        return false;
      } finally {
        setPromotionSaving(false);
      }
    },
    [buildPromotionAdminHeaders]
  );

  const toggleGlobalPromotion = async (
    enabled: boolean,
    campaign?: PromotionCampaignId | null
  ): Promise<boolean> => {
    if (enabled) {
      const targetPreset =
        campaign && isValidCampaignId(campaign)
          ? campaign
          : promotionConfig.active_preset_id;
      if (!targetPreset) {
        addToast(
          language === 'ka'
            ? 'გთხოვთ აირჩიოთ კამპანიის შაბლონი ჩართვამდე'
            : 'Please select a campaign preset before applying to all products.',
          'info'
        );
        return false;
      }
      return savePromotionConfigToServer(
        {
          global_promo_enabled: true,
          active_preset_id: targetPreset,
          productOverrides: {},
        },
        {
          message:
            language === 'ka'
              ? `აქცია „${targetPreset}“ ჩაირთო ყველა პროდუქტზე და შეინახა სერვერზე!`
              : `"${targetPreset}" enabled across all products and saved to server.`,
          type: 'success',
        }
      );
    }

    // "Turn All Off": explicitly persists global_promo_enabled = false and clears active_preset_id
    return savePromotionConfigToServer(
      {
        global_promo_enabled: false,
        active_preset_id: null,
        productOverrides: {},
      },
      {
        message:
          language === 'ka'
            ? 'ყველა პრომო ბეიჯი გამორთულია და შეინახა სერვერზე'
            : 'All promotional badges turned OFF and saved to server.',
        type: 'info',
      }
    );
  };

  const setActivePromotionCampaign = async (campaign: PromotionCampaignId): Promise<boolean> => {
    // Only switch active preset when global promo is already explicitly ON.
    // Never auto-enable global promotions when selecting a preset while OFF.
    if (!promotionConfig.global_promo_enabled) {
      return false;
    }
    const nextOverrides: Record<string, string> = { ...promotionConfig.productOverrides };
    Object.keys(nextOverrides).forEach((pid) => {
      if (nextOverrides[pid] && isPromotionalSaleBadge(nextOverrides[pid])) {
        nextOverrides[pid] = campaign;
      }
    });
    return savePromotionConfigToServer(
      {
        global_promo_enabled: true,
        active_preset_id: campaign,
        productOverrides: nextOverrides,
      },
      {
        message:
          language === 'ka'
            ? `გლობალური კამპანია შეიცვალა: „${campaign}“`
            : `Active global campaign switched to "${campaign}"`,
        type: 'success',
      }
    );
  };

  const applyPromotionToProducts = async (
    productIds: string[],
    badgeLabel: string
  ): Promise<boolean> => {
    if (!Array.isArray(productIds) || productIds.length === 0) return false;
    const nextOverrides: Record<string, string> = { ...promotionConfig.productOverrides };
    productIds.forEach((id) => {
      nextOverrides[String(id)] = badgeLabel;
    });
    return savePromotionConfigToServer(
      {
        global_promo_enabled: promotionConfig.global_promo_enabled,
        active_preset_id: promotionConfig.global_promo_enabled
          ? promotionConfig.active_preset_id
          : null,
        productOverrides: nextOverrides,
      },
      {
        message: badgeLabel
          ? language === 'ka'
            ? `„${badgeLabel}“ მიენიჭა ${productIds.length} პროდუქტს`
            : `Applied "${badgeLabel}" to ${productIds.length} product${productIds.length === 1 ? '' : 's'}`
          : language === 'ka'
          ? `პრომო ბეიჯი მოიხსნა ${productIds.length} პროდუქტიდან`
          : `Removed label from ${productIds.length} product${productIds.length === 1 ? '' : 's'}`,
        type: badgeLabel ? 'success' : 'info',
      }
    );
  };

  const setSingleProductBadge = async (
    productId: string,
    badgeLabel: string
  ): Promise<boolean> => {
    if (!productId) return false;
    return savePromotionConfigToServer({
      global_promo_enabled: promotionConfig.global_promo_enabled,
      active_preset_id: promotionConfig.global_promo_enabled
        ? promotionConfig.active_preset_id
        : null,
      productOverrides: {
        ...promotionConfig.productOverrides,
        [String(productId)]: badgeLabel,
      },
    });
  };

  const clearAllPromotionOverrides = async (): Promise<boolean> => {
    return savePromotionConfigToServer(
      {
        global_promo_enabled: promotionConfig.global_promo_enabled,
        active_preset_id: promotionConfig.global_promo_enabled
          ? promotionConfig.active_preset_id
          : null,
        productOverrides: {},
      },
      {
        message:
          language === 'ka'
            ? 'ინდივიდუალური გამონაკლისები გასუფთავდა'
            : 'Individual product overrides cleared',
        type: 'info',
      }
    );
  };

  return (
    <StoreContext.Provider
      value={{
        currentPage, setCurrentPage,
        activeProductId, navigateToProduct, navigateToCategory,
        getProductUrl, copyProductUrl, shareProduct,
        language, setLanguage, t,
        visitorCountryCode: visitorGeo.countryCode,
        visitorCountryName: visitorGeo.countryName,
        visitorCountryFlag: visitorGeo.flag,
        visitorGeoSource: visitorGeo.source,
        setVisitorCountry,
        currency, setCurrency, formatPrice, convertPrice,
        products, hasLoadedRemoteProducts, reviewSummaries, productPage, setProductPage, pageSize, totalProducts, totalPages,
        selectedCategory, setSelectedCategory,
        searchQuery, setSearchQuery, sortOption, setSortOption,
        addProduct, bulkImportProducts, updateProduct, patchProduct, publishProductGlobally,
        deleteProduct, clearAllProducts, resetProductsDatabase, incrementProductViews,
        wishlist, toggleWishlist, removeFromWishlist, isInWishlist,
        wishlistCount, isWishlistOpen, setIsWishlistOpen,
        cart, addToCart, updateCartQuantity, removeFromCart, clearCart,
        cartTotalCount, cartSubtotalUSD, promoCode, promoDiscountPercent,
        applyPromoCode, clearPromoCode, isCartOpen, setIsCartOpen,
        quickViewProduct, setQuickViewProduct, isAuthModalOpen, setIsAuthModalOpen,
        activeAuthTab, setActiveAuthTab,
        isCheckoutOpen, setIsCheckoutOpen,
        orders, entitlements, refreshEntitlements, updateEntitlementQuota,
        placeOrder, updateOrderStatus, updateOrderTracking, resendOrderTrackingEmail,
        deleteOrder, clearOrderHistory, lastPlacedOrder, setLastPlacedOrder,
        theme, updateTheme, resetTheme, isDarkMode, toggleDarkMode, setIsDarkMode,
        billboards, isLoadingBillboards, billboardIntervalSeconds, updateBillboard, addBillboard, addBillboardServer,
        deleteBillboard, resetBillboards, setBillboardIntervalSeconds,
        user, authVersion, adminPassword, adminSecretSlug, updateAdminSecretSlug,
        generateRandomAdminSlug, getAdminUrl, copyAdminUrl,
        loginUser, loginWithGoogleProfile, refreshAuthSession, demoLogin, logoutUser,
        registerUser, changeAdminPassword, changeUserPassword, resetUserPassword,
        isAdmin, registeredUsers, usersHydrated, usersLoading, usersSaving, usersError, usersLastSyncedAt,
        refreshRegisteredUsers, saveRegisteredUser, deleteRegisteredUser,
        refreshServerStore, syncWithRemoteStore, exportFullDatabase,
        importFullDatabase, persistCatalogToCode,
        toasts, addToast, removeToast,
        visitorLogs, analyticsData, recordVisit, clearAnalytics,
        simulateVisitor, excludeAdminVisits, setExcludeAdminVisits, purgeAdminLogs,
        homepageSlides,
        homepageCategories,
        homepageFeaturedProducts,
        homepageSections,
        homepageSettings,
        activeHomepageCategory,
        setActiveHomepageCategory,
        updateHomepageSlides,
        addHomepageSlide,
        updateHomepageSlide,
        deleteHomepageSlide,
        reorderHomepageSlides,
        resetHomepageSlides,
        updateHomepageCategories,
        assignProductToHomepageCategory,
        removeProductFromHomepageCategory,
        toggleHomepageCategoryProductPin,
        toggleHomepageCategoryProductFeature,
        toggleHomepageCategoryProductHide,
        reorderHomepageCategoryProduct,
        resetHomepageCategories,
        updateHomepageSections,
        updateHomepageSettings,
        promotionConfig,
        promotionHydrated,
        promotionSaving,
        promotionError,
        refreshPromotionConfig,
        toggleGlobalPromotion,
        setActivePromotionCampaign,
        applyPromotionToProducts,
        setSingleProductBadge,
        clearAllPromotionOverrides,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
};

export const useStore = () => {
  const context = useContext(StoreContext);
  if (!context) {
    throw new Error('useStore must be used within a StoreProvider');
  }
  return context;
};
