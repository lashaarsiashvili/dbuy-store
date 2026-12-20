import React, { useEffect, useMemo, useState } from 'react';
import { useStore } from '../context/StoreContext';
import {
  HomepageCollage,
  normalizeCampaignRecord,
  resolveCampaignProduct,
  safeFetchJson,
} from '../utils/collageTypes';
import {
  ResolvedVerticalCardView,
  campaignToVerticalCardView,
  loadVerticalCardMediaOverrides,
} from '../data/verticalCategoryCards';
import { CategoryCampaignStrip } from './CategoryCampaignStrip';

export const MegaDealsCollage: React.FC = () => {
  const {
    products,
    setCurrentPage,
    setSelectedCategory,
    navigateToProduct,
    addToCart,
    addToast,
  } = useStore();
  const [activeCampaigns, setActiveCampaigns] = useState<HomepageCollage[]>([]);

  // Safely fetch ALL active vertical category campaigns ordered by display_order
  useEffect(() => {
    let cancelled = false;
    safeFetchJson<{ success: boolean; collages?: HomepageCollage[] }>(
      '/api/collages?status=active',
      {
        method: 'GET',
        credentials: 'include',
      }
    ).then((result) => {
      if (
        cancelled ||
        !result.ok ||
        !result.data?.success ||
        !Array.isArray(result.data.collages)
      ) {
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

  const activeProducts = useMemo(
    () => products.filter((p) => p && (p as any).isActive !== false),
    [products]
  );

  // Convert published active campaigns strictly into the rounded vertical category card format
  const publishedCardViews = useMemo<ResolvedVerticalCardView[]>(() => {
    const overrides = loadVerticalCardMediaOverrides();
    return activeCampaigns
      .map((campaign) => {
        const view = campaignToVerticalCardView(campaign, overrides);
        const validIds = view.productIds.filter((id) =>
          Boolean(resolveCampaignProduct(id, activeProducts))
        );
        return { ...view, productIds: validIds };
      })
      .filter((view) => view.productIds.length >= 2);
  }, [activeCampaigns, activeProducts]);

  return (
    <CategoryCampaignStrip
      products={activeProducts}
      customCards={publishedCardViews.length > 0 ? publishedCardViews : undefined}
      onProductClick={(productId) => navigateToProduct(String(productId))}
      onAddToCart={(product, qty) => addToCart(product, qty ?? 1)}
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
