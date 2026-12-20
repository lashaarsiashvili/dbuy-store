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
  isLocalSandboxHost,
  loadVerticalCardMediaOverrides,
  loadVerticalCardSandboxState,
  mergeCampaignLists,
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

  // Safely fetch active vertical category campaigns ordered by display_order.
  // On local/AI Studio preview hosts, merge local sandbox edits without touching live D1/R2.
  useEffect(() => {
    let cancelled = false;
    const isSandbox = isLocalSandboxHost();

    const syncCampaigns = () => {
      const localSandbox = isSandbox
        ? loadVerticalCardSandboxState().map(normalizeCampaignRecord)
        : [];

      if (localSandbox.length > 0 && !cancelled) {
        const localActives = localSandbox
          .filter((c) => c.status === 'active' || c.isActive || c.is_active)
          .sort((a, b) => {
            const orderDiff = (a.displayOrder ?? 0) - (b.displayOrder ?? 0);
            if (orderDiff !== 0) return orderDiff;
            return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
          });
        setActiveCampaigns(localActives);
      }

      safeFetchJson<{ success: boolean; collages?: HomepageCollage[] }>(
        '/api/collages?status=active',
        {
          method: 'GET',
          credentials: 'include',
        }
      ).then((result) => {
        if (cancelled) return;
        const remote =
          result.ok && result.data?.success && Array.isArray(result.data.collages)
            ? result.data.collages.map(normalizeCampaignRecord)
            : [];
        const combined = isSandbox ? mergeCampaignLists(remote, localSandbox) : remote;
        if (combined.length === 0) return;

        const actives = combined
          .filter((c) => c.status === 'active' || c.isActive || c.is_active)
          .sort((a, b) => {
            const orderDiff = (a.displayOrder ?? 0) - (b.displayOrder ?? 0);
            if (orderDiff !== 0) return orderDiff;
            return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
          });
        setActiveCampaigns(actives);
      });
    };

    syncCampaigns();
    if (isSandbox) {
      window.addEventListener('dbuy-collages-updated', syncCampaigns);
    }
    return () => {
      cancelled = true;
      if (isSandbox) {
        window.removeEventListener('dbuy-collages-updated', syncCampaigns);
      }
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
