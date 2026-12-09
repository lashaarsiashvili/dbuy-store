import React, { useEffect } from 'react';
import { initPostHog } from './lib/posthog';
import { PayPalScriptProvider } from '@paypal/react-paypal-js';
import { StoreProvider, useStore } from './context/StoreContext';
import { LanguageProvider } from './context/LanguageContext';
import { Header } from './components/Header';
import { Hero } from './components/Hero';
import { CategoryBrowse } from './components/CategoryBrowse';
import { ProductGrid } from './components/ProductGrid';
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
import { PromoVideoStudioPage } from './components/PromoVideoStudioPage';
import { AuthCallbackPage } from './components/AuthCallbackPage';
import { InstagramBioPage } from './components/InstagramBioPage';
import { ToastContainer } from './components/ToastContainer';
import { getPayPalV6Instance } from './utils/paypalV6';
import { analytics, isUserAdmin } from './components/AdminAnalyticsDashboard';
import { useAnalytics } from './hooks/useAnalytics';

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
    activeProductId, 
    language, 
    recordVisit, 
    user, 
    isAdmin 
  } = useStore();

  // Lightweight React storefront tracking hook (automatically skips admins)
  useAnalytics(typeof window !== 'undefined' ? window.location.pathname : '/', activeProductId);

  // Site Visit Analytics Tracking (strictly excluding admin users and admin panel reloads)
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

    analytics.trackVisit(false);

    // Active session heartbeat every 25 seconds for real-time live visitor tracking
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && !document.hidden && !isUserAdmin()) {
        analytics.trackHeartbeat(window.location.pathname);
      }
    }, 25000);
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

  // Dynamic SEO Injection for Search Engines, Category Browse views, and Products (Schema.org JSON-LD / OpenGraph / Twitter Cards)
  useEffect(() => {
    if (typeof document === 'undefined') return;

    let title = 'DBUY Store – Premium Lifestyle, Tech & Fitness Essentials';
    let description = 'Discover top-tier curated smart tech, fitness wear, hydration bottles, and everyday carry gear designed to elevate your daily routine.';
    let canonicalUrl = window.location.origin + window.location.pathname;
    let schemaData: any = null;

    // Helper functions for updating tags
    const updateMeta = (attr: string, value: string, content: string) => {
      let el = document.querySelector(`meta[${attr}="${value}"]`);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, value);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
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

    const updateJsonLd = (data: any) => {
      let el = document.getElementById('seo-jsonld') as HTMLScriptElement;
      if (!el) {
        el = document.createElement('script');
        el.id = 'seo-jsonld';
        el.type = 'application/ld+json';
        document.head.appendChild(el);
      }
      el.textContent = JSON.stringify(data, null, 2);
    };

    // Determine values based on current page and selected category
    if (currentPage === 'home' || currentPage === 'category') {
      if (selectedCategory && selectedCategory !== 'all') {
        const categoryLabelsEn: Record<string, string> = {
          tech: 'Smart Tech Accessories',
          fitness: 'Fitness & Active Hydration',
          everyday: 'Everyday Carry Essentials',
          accessories: 'Premium Accessories',
          deals: 'Sales & Special Offers',
          sales: 'Sales & Special Offers',
          drinkware: 'Smart Hydration & Bottles',
          gaming: 'Pro Gaming & Gear',
          wearables: 'Smart Wearables & Health Trackers',
          supplements: 'Health & Wellness Supplements',
          security: 'Dash Cams & Road Security',
          audio: 'Studio & Premium Audio Equipment',
        };

        const categoryLabelsKa: Record<string, string> = {
          tech: 'სმარტ ტექნიკა და აქსესუარები',
          fitness: 'ფიტნესი და აქტიური ჰიდრატაცია',
          everyday: 'ყოველდღიური აქსესუარები',
          accessories: 'პრემიუმ აქსესუარები',
          deals: 'სპეციალური შეთავაზებები',
          drinkware: 'ჭკვიანი ჰიდრატაცია და ბოთლები',
          gaming: 'გეიმინგ აღჭურვილობა',
          wearables: 'ჭკვიანი სამაჯურები და ტრეკერები',
          supplements: 'ჯანმრთელობა, კოლაგენი და ველნესი',
          security: 'ავტო კამერები და უსაფრთხოება',
          audio: 'სტუდიური და პრემიუმ აუდიო',
        };

        const label = language === 'ka' 
          ? (categoryLabelsKa[selectedCategory] || selectedCategory) 
          : (categoryLabelsEn[selectedCategory] || selectedCategory);

        title = `${label} – DBUY Store Category Browse`;
        description = language === 'ka'
          ? `შეიძინეთ საუკეთესო ${label} კატეგორიის პროდუქტები ონლაინ DBUY Store-ში. უფასო მიწოდება 50$-ზე მეტ შეკვეთაზე!`
          : `Shop premium ${label} products online at DBUY Store. Handpicked selection, verified global suppliers, and free shipping over $50.`;
        
        canonicalUrl = `${window.location.origin}/category/${selectedCategory}`;

        // Collection Page Schema
        const categoryProducts = products.filter(p => p.category === selectedCategory);
        schemaData = {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          'name': title,
          'description': description,
          'url': canonicalUrl,
          'about': {
            '@type': 'Thing',
            'name': label
          },
          'mainEntity': {
            '@type': 'ItemList',
            'numberOfItems': categoryProducts.length,
            'itemListElement': categoryProducts.map((p, idx) => ({
              '@type': 'ListItem',
              'position': idx + 1,
              'url': `${window.location.origin}/product/${p.id}`,
              'name': p.title
            }))
          }
        };
      } else {
        // Base home schema (Online-Only Storefront without physical street address)
        schemaData = {
          '@context': 'https://schema.org',
          '@type': 'OnlineStore',
          'name': 'DBUY Store',
          'description': description,
          'url': window.location.origin,
          'telephone': '+1-302-609-5594',
          'email': 'support@dbuystore.com',
          'priceRange': '$$',
          'contactPoint': {
            '@type': 'ContactPoint',
            'telephone': '+1-302-609-5594',
            'email': 'support@dbuystore.com',
            'contactType': 'customer support',
            'areaServed': 'Worldwide',
            'hoursAvailable': {
              '@type': 'OpeningHoursSpecification',
              'dayOfWeek': [
                'Monday',
                'Tuesday',
                'Wednesday',
                'Thursday',
                'Friday',
                'Saturday',
                'Sunday'
              ],
              'opens': '00:00',
              'closes': '23:59'
            }
          }
        };
      }
    } else if (currentPage === 'product') {
      const prod = products.find(p => p.id === activeProductId);
      if (prod) {
        const prodTitle = language === 'ka' ? prod.titleKa || prod.title : prod.title;
        const prodDesc = language === 'ka' ? prod.descriptionKa || prod.description : prod.description;
        title = `${prodTitle} – DBUY Store`;
        description = `${prodDesc.substring(0, 150)}... Buy for $${prod.price} USD with worldwide shipping.`;
        canonicalUrl = `${window.location.origin}/product/${prod.id}`;

        // Product Schema
        schemaData = {
          '@context': 'https://schema.org',
          '@type': 'Product',
          'name': prodTitle,
          'image': window.location.origin + prod.image,
          'description': prodDesc,
          'sku': prod.id,
          'offers': {
            '@type': 'Offer',
            'url': canonicalUrl,
            'priceCurrency': 'USD',
            'price': prod.price,
            'itemCondition': 'https://schema.org/NewCondition',
            'availability': prod.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
            'seller': {
              '@type': 'Organization',
              'name': 'DBUY Store'
            }
          }
        };
      }
    } else {
      const pageTitlesEn: Record<string, string> = {
        about: 'About Us',
        contact: 'Contact Support',
        terms: 'Terms and Conditions',
        'terms-and-conditions': 'Terms and Conditions',
        'refund-policy': 'Refund & Return Policy',
        'shipping-policy': 'Shipping Policy',
        shipping: 'Shipping Policy',
        'privacy-policy': 'Privacy Policy',
        guarantee: '7-Day Replacement Guarantee',
        returns: 'Refund & Return Policy',
        privacy: 'Privacy Policy',
        'my-orders': 'My Placed Orders',
        deliveries: 'Verified Live Customer Deliveries',
        campaigns: 'Tbilisi Ad Campaigns',
        'promo-video': '9:16 Promo Video',
        'auth-callback': 'Google Authentication',
        bio: 'Instagram Shop · @dbuy.store',
      };

      const pageTitlesKa: Record<string, string> = {
        about: 'ჩვენ შესახებ',
        contact: 'დაგვიკავშირდით',
        terms: 'წესები და პირობები',
        'terms-and-conditions': 'წესები და პირობები',
        'refund-policy': 'დაბრუნების და თანხის უკან გაცემის პოლიტიკა',
        'shipping-policy': 'მიწოდების პოლიტიკა',
        shipping: 'მიწოდების პოლიტიკა',
        'privacy-policy': 'კონფიდენციალურობის პოლიტიკა',
        guarantee: '7-დღიანი ჩანაცვლების გარანტია',
        returns: 'დაბრუნების წესები',
        privacy: 'კონფიდენციალურობის პოლიტიკა',
        'my-orders': 'ჩემი შეკვეთები',
        deliveries: 'ვერიფიცირებული მიწოდებები',
        campaigns: 'თბილისის სარეკლამო კამპანიები',
        'promo-video': '9:16 სარეკლამო ვიდეო',
        'auth-callback': 'Google ავტორიზაცია',
        bio: 'Instagram მაღაზია · @dbuy.store',
      };

      const pageTitle = language === 'ka' 
        ? (pageTitlesKa[currentPage] || currentPage) 
        : (pageTitlesEn[currentPage] || currentPage);

      title = `${pageTitle} – DBUY Store`;
      canonicalUrl = `${window.location.origin}/${currentPage}`;
    }

    // Apply values to elements
    document.title = title;
    updateMeta('name', 'description', description);
    updateCanonical(canonicalUrl);

    // OpenGraph Social Share Card Elements
    updateMeta('property', 'og:title', title);
    updateMeta('property', 'og:description', description);
    updateMeta('property', 'og:url', canonicalUrl);
    updateMeta('property', 'og:type', currentPage === 'product' ? 'product' : 'website');
    updateMeta('property', 'og:site_name', 'DBUY Store');

    // Twitter Card Elements
    updateMeta('name', 'twitter:card', 'summary_large_image');
    updateMeta('name', 'twitter:title', title);
    updateMeta('name', 'twitter:description', description);

    // Schema.org structured JSON-LD Injection
    if (schemaData) {
      updateJsonLd(schemaData);
    }
  }, [currentPage, selectedCategory, products, activeProductId, language]);

  return (
    <div className="min-h-dvh w-full max-w-full overflow-x-hidden flex flex-col bg-[#F7F8FA] dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-sans selection:bg-blue-600 selection:text-white antialiased">
      {/* Universal Header */}
      <Header />

      {/* Main Dynamic View */}
      <main className="flex-1 w-full max-w-full overflow-x-hidden">
        {currentPage === 'home' && (
          <>
            <Hero />
            <CategoryBrowse />
            <ProductGrid />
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
        {currentPage === 'promo-video' && <PromoVideoStudioPage />}
        {currentPage === 'admin' && <AdminDashboard />}
        {currentPage === 'checkout' && <CheckoutPage />}
        {currentPage === 'auth-callback' && <AuthCallbackPage />}
        {currentPage === 'bio' && <InstagramBioPage />}
      </main>

      {/* Universal Footer */}
      <Footer />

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
