import React, { useEffect, useState } from 'react';
import { initPostHog } from './lib/posthog';
import { PayPalScriptProvider } from '@paypal/react-paypal-js';
import { StoreProvider, useStore } from './context/StoreContext';
import { LanguageProvider } from './context/LanguageContext';
import { Header } from './components/Header';
import { Hero } from './components/Hero';
import { CategoryBrowse } from './components/CategoryBrowse';
import { ProductGrid } from './components/ProductGrid';
import { FeaturedPromoCardsSection } from './components/FeaturedPromoCardsSection';
import { SecurityTrustCard } from './components/SecurityTrustCard';
import { Footer } from './components/Footer';
import { QuickViewModal } from './components/QuickViewModal';
import { CartDrawer } from './components/CartDrawer';
import { WishlistDrawer } from './components/WishlistDrawer';
import { CheckoutModal } from './components/CheckoutModal';
import { CheckoutPage } from './components/CheckoutPage';
import { AuthModal } from './components/AuthModal';
import { AdminDashboard } from './components/AdminDashboard';
import { AboutPage } from './components/AboutPage';
import { ContactPage } from './components/ContactPage';
import { PolicyPages } from './components/PolicyPages';
import { TermsPage } from './components/TermsPage';
import { RefundPolicyPage } from './components/RefundPolicyPage';
import { ShippingPolicyPage } from './components/ShippingPolicyPage';
import { PrivacyPolicyPage } from './components/PrivacyPolicyPage';
import { MyOrdersPage } from './components/MyOrdersPage';
import { ProductDetailPage } from './components/ProductDetailPage';
import { CategoryPage } from './components/CategoryPage';
import { VerifiedDeliveriesPage } from './components/VerifiedDeliveriesPage';
import { AdsGallery } from './components/AdsGallery';
import { AuthCallbackPage } from './components/AuthCallbackPage';
import { InstagramBioPage } from './components/InstagramBioPage';
import { ToastContainer } from './components/ToastContainer';
import { FrostAtmosphere } from './components/FrostAtmosphere';
import { CookieConsentBanner } from './components/CookieConsentBanner';
import { applyCookieConsent, getCookieConsent } from './utils/cookieConsent';
import { getPayPalV6Instance } from './utils/paypalV6';
import { analytics, isUserAdmin } from './components/AdminAnalyticsDashboard';
import { useAnalytics } from './hooks/useAnalytics';
import { reviewService } from './components/ProductReviewsSection';
import { matchesCategory } from './data/categoryNavigationData';
import { isFakeStudioProduct } from './data/initialProducts';
import { parseImages } from './utils/productParsing';
import {
  CANONICAL_ORIGIN,
  STATIC_PAGE_SEO,
  buildProductJsonLd,
  buildProductMetaDescription,
  buildProductMetaTitle,
  generateCleanSlug,
  generateLegacySlug,
  getCanonicalProductUrl,
  getCategorySeoMeta,
  getStoredCustomSlug,
  toAbsoluteImageUrl,
} from './utils/seo';

// =========================================================================
// PAYPAL PRODUCTION CONFIGURATION
// Paste your live PayPal production Client ID here to connect to live checkout:
// =========================================================================
export const PAYPAL_PRODUCTION_CLIENT_ID = "BAA8MiLS64FD2RN3VjViRR43H3eppqJislMbK5xa0E-u-qiZf-eVRr3FZYQjSsRysNGRj-usScKAwtYPg8";

const paypalClientId =
  (typeof window !== 'undefined' && (window as any).VITE_PAYPAL_CLIENT_ID) ||
  import.meta.env.VITE_PAYPAL_CLIENT_ID ||
  PAYPAL_PRODUCTION_CLIENT_ID;

const MainLayout: React.FC = () => {
  const { 
    currentPage, 
    selectedCategory, 
    products, 
    hasLoadedRemoteProducts,
    reviewSummaries,
    activeProductId, 
    language, 
    recordVisit, 
    user, 
    isAdmin 
  } = useStore();

  const [seoReviewsRevision, setSeoReviewsRevision] = useState(0);

  useEffect(() => {
    const bump = () => setSeoReviewsRevision(prev => prev + 1);
    window.addEventListener('dbuy-reviews-updated', bump);
    window.addEventListener('dbuy-seo-reviews-loaded', bump);
    return () => {
      window.removeEventListener('dbuy-reviews-updated', bump);
      window.removeEventListener('dbuy-seo-reviews-loaded', bump);
    };
  }, []);

  // Lightweight React storefront tracking hook (automatically skips admins)
  useAnalytics(typeof window !== 'undefined' ? window.location.pathname : '/', activeProductId);

  // Active session heartbeat (strictly excluding admin users and admin panel reloads).
  // Page views are already tracked once per route/product by useAnalytics above.
  useEffect(() => {
    const isCurrentAdmin = Boolean(
      isAdmin ||
      user?.role === 'admin' ||
      user?.email?.toLowerCase().trim() === 'lashaarsiashvili@gmail.com' ||
      user?.email?.toLowerCase().trim() === 'admin@dbuy.com' ||
      currentPage === 'admin' ||
      isUserAdmin()
    );

    if (isCurrentAdmin) return;

    // Throttled 60-second heartbeat matching server debounce to keep live visitors accurate without excess writes
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && !document.hidden && !isUserAdmin()) {
        analytics.trackHeartbeat(window.location.pathname);
      }
    }, 60000);
    return () => clearInterval(interval);
  }, [user, isAdmin, currentPage]);

  // Scroll to top on page change and log view
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    const isCurrentAdmin = Boolean(
      isAdmin ||
      user?.role === 'admin' ||
      user?.email?.toLowerCase().trim() === 'lashaarsiashvili@gmail.com' ||
      user?.email?.toLowerCase().trim() === 'admin@dbuy.com' ||
      currentPage === 'admin' ||
      isUserAdmin()
    );

    if (!isCurrentAdmin && currentPage !== 'admin') {
      const pageNames: Record<string, string> = {
        home: 'Storefront (Home)',
        category: 'Category Browse Page',
        product: 'Product Detail Page',
        about: 'About Us Page',
        contact: 'Contact Us Page',
        terms: 'Terms and Conditions',
        'terms-and-conditions': 'Terms and Conditions',
        'refund-policy': 'Refund & Return Policy',
        'shipping-policy': 'Shipping Policy',
        shipping: 'Shipping Policy',
        'privacy-policy': 'Privacy Policy',
        guarantee: '7-Day Replacement Guarantee',
        returns: 'Refund & Return Policy',
        privacy: 'Privacy Policy',
        'my-orders': 'My Orders Page',
        deliveries: 'Verified Deliveries Page',
        campaigns: 'Tbilisi Ad Campaigns',
      };
      recordVisit(pageNames[currentPage] || currentPage);
    }
  }, [currentPage, user, isAdmin]);

  // Dynamic SEO Injection (Canonical URLs, Robots, Meta Titles/Descriptions, OpenGraph, Twitter Cards & Schema.org JSON-LD)
  useEffect(() => {
    if (typeof document === 'undefined') return;

    const isKa = language === 'ka';
    const homeSpec = STATIC_PAGE_SEO.home;
    let title = isKa ? homeSpec.titleKa : homeSpec.titleEn;
    let description = isKa ? homeSpec.descKa : homeSpec.descEn;
    let canonicalUrl = `${CANONICAL_ORIGIN}/`;
    let robots = 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1';
    let ogType: 'website' | 'product' = 'website';
    let ogImage: string | null = `${CANONICAL_ORIGIN}/icon.png`;
    let ogImageAlt = 'DBUY Store';
    let ogPriceAmount: string | null = null;
    let schemaData: Record<string, any> | null = null;

    const updateMeta = (attr: 'name' | 'property', value: string, content: string) => {
      let el = document.querySelector(`meta[${attr}="${value}"]`);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, value);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    const removeMeta = (attr: 'name' | 'property', value: string) => {
      const el = document.querySelector(`meta[${attr}="${value}"]`);
      if (el) el.remove();
    };

    const updateCanonical = (href: string) => {
      let el = document.querySelector('link[rel="canonical"]');
      if (!el) {
        el = document.createElement('link');
        el.setAttribute('rel', 'canonical');
        document.head.appendChild(el);
      }
      el.setAttribute('href', href);
    };

    const updateJsonLd = (data: Record<string, any> | null) => {
      const existing = document.getElementById('seo-jsonld') as HTMLScriptElement | null;
      if (!data) {
        if (existing) existing.remove();
        return;
      }
      const el = existing || document.createElement('script');
      el.id = 'seo-jsonld';
      el.type = 'application/ld+json';
      el.textContent = JSON.stringify(data);
      if (!existing) {
        document.head.appendChild(el);
      }
    };

    if (currentPage === 'product') {
      const lowerActive = String(activeProductId || '').toLowerCase();
      const prod = activeProductId
        ? products.find((p) => {
            const customSlug = getStoredCustomSlug(p);
            return (
              p.id === activeProductId ||
              customSlug === activeProductId ||
              (customSlug && customSlug.toLowerCase() === lowerActive) ||
              generateLegacySlug(p.title).toLowerCase() === lowerActive ||
              generateCleanSlug(p.title).toLowerCase() === lowerActive
            );
          })
        : undefined;

      if (prod) {
        title = buildProductMetaTitle(prod, language);
        description = buildProductMetaDescription(prod, language);
        canonicalUrl = getCanonicalProductUrl(prod);
        ogType = 'product';

        const rawImages = [prod.image, ...parseImages(prod.images)].filter(Boolean);
        const resolvedImg = rawImages.map((img) => toAbsoluteImageUrl(img)).find(Boolean) || '';
        ogImage = resolvedImg || null;
        ogImageAlt = isKa ? (prod.titleKa || prod.title) : (prod.titleEn || prod.title);
        const numPrice = Number(prod.price);
        ogPriceAmount = Number.isFinite(numPrice) && numPrice > 0 ? numPrice.toFixed(2) : null;

        let localReviews: Array<{
          authorName: string;
          rating: number;
          comment: string;
          title?: string;
          datePublished?: string;
        }> = [];
        try {
          const revs = reviewService.getProductReviews(prod.id, prod);
          if (Array.isArray(revs) && revs.length > 0) {
            localReviews = revs.map((r) => ({
              authorName: r.userName || 'Verified Buyer',
              rating: r.rating,
              comment: r.comment,
              title: r.title,
              datePublished: r.reviewDate || r.createdAt,
            }));
          }
        } catch {}

        schemaData = buildProductJsonLd(prod, {
          language,
          reviews: localReviews,
          reviewSummary: reviewSummaries[String(prod.id)] || null,
        });
      } else {
        title = isKa ? 'პროდუქტი ვერ მოიძებნა | DBUY Store' : 'Product Not Found | DBUY Store';
        description = isKa
          ? 'მოთხოვნილი პროდუქტი ვერ მოიძებნა DBUY Store-ში.'
          : 'The requested product could not be found at DBUY Store.';
        canonicalUrl = `${CANONICAL_ORIGIN}${typeof window !== 'undefined' ? window.location.pathname : '/'}`;
        ogImage = null;
        if (hasLoadedRemoteProducts) {
          robots = 'noindex, nofollow';
        }
        schemaData = null;
      }
    } else if (currentPage === 'category' || (currentPage === 'home' && selectedCategory && selectedCategory !== 'all')) {
      const catMeta = getCategorySeoMeta(selectedCategory || 'all', language);
      title = catMeta.title;
      description = catMeta.description;
      canonicalUrl = catMeta.canonicalUrl;

      const activeCatalog = products.filter((p) => p && p.isActive !== false && !isFakeStudioProduct(p));
      const categoryProducts =
        !selectedCategory || selectedCategory === 'all'
          ? activeCatalog
          : activeCatalog.filter((p) => matchesCategory(p, selectedCategory));

      schemaData = {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: title,
        description,
        url: canonicalUrl,
        about: {
          '@type': 'Thing',
          name: catMeta.categoryName,
        },
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: categoryProducts.length,
          itemListElement: categoryProducts.slice(0, 50).map((p, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            url: getCanonicalProductUrl(p),
            name: isKa ? (p.titleKa || p.title) : p.title,
          })),
        },
      };
    } else if (currentPage === 'home') {
      canonicalUrl = `${CANONICAL_ORIGIN}/`;
      schemaData = {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        '@id': `${CANONICAL_ORIGIN}/#website`,
        name: 'DBUY Store',
        url: `${CANONICAL_ORIGIN}/`,
        publisher: {
          '@id': `${CANONICAL_ORIGIN}/#store`,
        },
        potentialAction: {
          '@type': 'SearchAction',
          target: `${CANONICAL_ORIGIN}/category/all?q={search_term_string}`,
          'query-input': 'required name=search_term_string',
        },
      };
    } else {
      const spec = STATIC_PAGE_SEO[currentPage];
      if (spec) {
        title = isKa ? spec.titleKa : spec.titleEn;
        description = isKa ? spec.descKa : spec.descEn;
        canonicalUrl = `${CANONICAL_ORIGIN}${spec.canonicalPath}`;
        robots = spec.indexable
          ? 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
          : 'noindex, nofollow';
        schemaData = spec.indexable
          ? {
              '@context': 'https://schema.org',
              '@type': 'WebPage',
              name: title,
              description,
              url: canonicalUrl,
            }
          : null;
      } else {
        canonicalUrl = `${CANONICAL_ORIGIN}${typeof window !== 'undefined' ? window.location.pathname : '/'}`;
        robots = 'noindex, nofollow';
        schemaData = null;
      }
    }

    document.title = title;
    updateMeta('name', 'description', description);
    updateMeta('name', 'robots', robots);
    updateMeta('name', 'googlebot', robots);
    updateCanonical(canonicalUrl);

    updateMeta('property', 'og:title', title);
    updateMeta('property', 'og:description', description);
    updateMeta('property', 'og:url', canonicalUrl);
    updateMeta('property', 'og:type', ogType);
    updateMeta('property', 'og:site_name', 'DBUY Store');

    updateMeta('name', 'twitter:card', ogImage ? 'summary_large_image' : 'summary');
    updateMeta('name', 'twitter:title', title);
    updateMeta('name', 'twitter:description', description);

    if (ogImage) {
      updateMeta('property', 'og:image', ogImage);
      updateMeta('property', 'og:image:secure_url', ogImage);
      updateMeta('property', 'og:image:alt', ogImageAlt);
      updateMeta('name', 'twitter:image', ogImage);
      updateMeta('name', 'twitter:image:alt', ogImageAlt);
    } else {
      removeMeta('property', 'og:image');
      removeMeta('property', 'og:image:secure_url');
      removeMeta('property', 'og:image:alt');
      removeMeta('name', 'twitter:image');
      removeMeta('name', 'twitter:image:alt');
    }

    if (ogType === 'product' && ogPriceAmount) {
      updateMeta('property', 'product:price:currency', 'USD');
      updateMeta('property', 'product:price:amount', ogPriceAmount);
    } else {
      removeMeta('property', 'product:price:amount');
      removeMeta('property', 'product:price:currency');
    }

    updateJsonLd(schemaData);
  }, [currentPage, selectedCategory, products, hasLoadedRemoteProducts, activeProductId, language, reviewSummaries, seoReviewsRevision]);

  return (
    <div className="min-h-dvh w-full max-w-full overflow-x-clip flex flex-col bg-[#F7F8FA] dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-sans selection:bg-blue-600 selection:text-white antialiased">
      {/* Universal Header */}
      <Header />

      {/* Main Dynamic View */}
      <main className="flex-1 w-full max-w-full overflow-x-clip">
        {currentPage === 'home' && (
          <>
            <Hero />
            <CategoryBrowse />
            <FeaturedPromoCardsSection />
            <ProductGrid />
            <div className="w-full bg-[#060B17] py-12 sm:py-16 px-4 sm:px-6 lg:px-8 border-t border-[#162238]">
              <div className="max-w-4xl mx-auto">
                <SecurityTrustCard />
              </div>
            </div>
          </>
        )}

        {currentPage === 'category' && <CategoryPage />}
        {currentPage === 'product' && <ProductDetailPage />}
        {currentPage === 'about' && <AboutPage />}
        {currentPage === 'contact' && <ContactPage />}
        {(currentPage === 'terms' || currentPage === 'terms-and-conditions') && <TermsPage />}
        {(currentPage === 'refund-policy' || currentPage === 'returns') && <RefundPolicyPage />}
        {(currentPage === 'shipping-policy' || currentPage === 'shipping') && <ShippingPolicyPage />}
        {(currentPage === 'privacy-policy' || currentPage === 'privacy') && <PrivacyPolicyPage />}
        {currentPage === 'guarantee' && <PolicyPages policyType="guarantee" />}
        {currentPage === 'my-orders' && <MyOrdersPage />}
        {currentPage === 'deliveries' && <PolicyPages policyType="deliveries" />}
        {currentPage === 'campaigns' && <AdsGallery />}
        {currentPage === 'admin' && <AdminDashboard />}
        {currentPage === 'checkout' && <CheckoutPage />}
        {currentPage === 'auth-callback' && <AuthCallbackPage />}
        {currentPage === 'bio' && <InstagramBioPage />}
      </main>

      {/* Universal Footer */}
      <Footer />

      {/* Ambient Frosted Ice / Winter Glacier Overlay (pointer-events-none) */}
      <FrostAtmosphere />

      {/* Slim Non-Blocking Frosted Ice Cookie Notice */}
      <CookieConsentBanner />

      {/* Global Modals & Overlays */}
      <QuickViewModal />
      <CartDrawer />
      <WishlistDrawer />
      <CheckoutModal />
      <AuthModal />
      <ToastContainer />
    </div>
  );
};

export function App() {
  useEffect(() => {
    initPostHog();
    const savedConsent = getCookieConsent();
    if (savedConsent) {
      applyCookieConsent(savedConsent);
    }
  }, []);

  return (
    <LanguageProvider>
      <StoreProvider>
        <PayPalScriptProvider
          options={{
            // Production PayPal Client ID placeholder (paste your live Client ID here or in PAYPAL_PRODUCTION_CLIENT_ID above)
            clientId: paypalClientId || "BAA8MiLS64FD2RN3VjViRR43H3eppqJislMbK5xa0E-u-qiZf-eVRr3FZYQjSsRysNGRj-usScKAwtYPg8",
            currency: 'USD',
            intent: 'capture',
            components: 'buttons,googlepay,applepay',
            enableFunding: 'card,paylater,venmo',
          }}
        >
          <MainLayout />
        </PayPalScriptProvider>
      </StoreProvider>
    </LanguageProvider>
  );
}

export default App;
