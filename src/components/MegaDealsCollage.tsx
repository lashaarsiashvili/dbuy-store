import React, { useState, useEffect, useMemo } from 'react';
import { useStore } from '../context/StoreContext';
import {
  HomepageCollage,
  normalizeCampaignRecord,
  resolveCampaignProduct,
  safeFetchJson,
} from '../utils/collageTypes';
import { CollageCompositionCanvas } from './CollageCompositionCanvas';
import { CampaignSpotlightSection } from './CampaignSpotlightSection';

export const MegaDealsCollage: React.FC = () => {
  const {
    products,
    setCurrentPage,
    setSelectedCategory,
    navigateToProduct,
    addToCart,
    setIsCartOpen,
    addToast,
  } = useStore();
  const [activeCampaigns, setActiveCampaigns] = useState<HomepageCollage[]>([]);

  // Safely fetch ALL active custom campaigns ordered by display_order
  useEffect(() => {
    let cancelled = false;
    safeFetchJson<{ success: boolean; collages?: HomepageCollage[] }>(
      '/api/collages?status=active',
      {
        method: 'GET',
        credentials: 'include',
      }
    ).then((result) => {
      if (cancelled || !result.ok || !result.data?.success || !Array.isArray(result.data.collages)) {
        return;
      }
      const actives = result.data.collages
        .map(normalizeCampaignRecord)
        .filter((c) => c.status === 'active' || c.isActive || c.is_active)
        .sort((a, b) => {
          const orderDiff = (a.displayOrder ?? 0) - (b.displayOrder ?? 0);
          if (orderDiff !== 0) return orderDiff;
          return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
        });
      setActiveCampaigns(actives);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Filter real active catalog products
  const activeProducts = useMemo(
    () => products.filter(p => p && (p as any).isActive !== false),
    [products]
  );

  // Resolve each active campaign's product links against the live catalog
  const renderableCampaigns = useMemo(() => {
    return activeCampaigns
      .map((campaign) => {
        const ids = Array.isArray(campaign.selectedProductIds)
          ? campaign.selectedProductIds
          : [];
        const matchedProducts = ids
          .map((id) => resolveCampaignProduct(id, activeProducts)?.product)
          .filter((p): p is (typeof activeProducts)[number] => Boolean(p));
        return { campaign, matchedProducts };
      })
      .filter((entry) => entry.matchedProducts.length >= 2);
  }, [activeCampaigns, activeProducts]);

  // Render ALL published active remote campaigns stacked cleanly in display_order
  if (renderableCampaigns.length > 0) {
    return (
      <section className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {renderableCampaigns.map(({ campaign, matchedProducts }) => (
          <CollageCompositionCanvas
            key={campaign.id}
            layoutStyle={campaign.layoutType || campaign.layoutStyle}
            heroTitle={campaign.headline || campaign.heroTitle || campaign.title}
            heroSubtitle={campaign.subheadline || campaign.heroSubtitle}
            promoBadge={campaign.badgeText || campaign.promoBadge}
            promoTitle={campaign.promoTitle}
            promoCode={campaign.promoCode || 'DBUY10'}
            ctaText={campaign.ctaText || 'Shop All Deals'}
            spotlightTitle={campaign.spotlightTitle}
            coverImageUrl={campaign.coverImageUrl}
            coverPalette={campaign.coverPalette}
            endsAt={campaign.endsAt}
            cards={campaign.cards}
            products={matchedProducts}
            onProductClick={(productId) => navigateToProduct(String(productId))}
            onCtaClick={() => setCurrentPage('category')}
          />
        ))}
      </section>
    );
  }

  return (
    <CampaignSpotlightSection
      products={activeProducts}
      onProductClick={(productId) => navigateToProduct(String(productId))}
      onAddToCart={(product, qty) => addToCart(product, qty ?? 1)}
      onOpenCart={() => setIsCartOpen(true)}
      onBrowseCategory={(categorySlug) => {
        setSelectedCategory(categorySlug);
        setCurrentPage('category');
      }}
      onNotify={(message, type) => {
        addToast(message, type === 'error' ? 'error' : type === 'info' ? 'info' : 'success');
      }}
    />
  );
};

