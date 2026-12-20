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
  isVerticalCardStripHiddenLocal,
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
  const [hasControlledState, setHasControlledState] = useState(false);
  const [isStripHidden, setIsStripHidden] = useState<boolean>(() =>
    isVerticalCardStripHiddenLocal()
  );

  // Safely fetch all storefront campaign records ordered by display_order so we can tell
  // when the admin explicitly paused/hid or deleted ALL cards (never resurrect ghost fallbacks).
  useEffect(() => {
    let cancelled = false;
    const isSandbox = isLocalSandboxHost();

    const applyCampaignList = (
      list: HomepageCollage[],
      sourceIsAuthoritative: boolean
    ) => {
      if (cancelled) return;
      if (sourceIsAuthoritative || list.length > 0) {
        setHasControlledState(true);
      }
      const actives = list
        .filter((c) => c.status === 'active' || c.isActive || c.is_active)
        .sort((a, b) => {
          const orderDiff = (a.displayOrder ?? 0) - (b.displayOrder ?? 0);
          if (orderDiff !== 0) return orderDiff;
          return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
        });
      setActiveCampaigns(actives);
    };

    const syncCampaigns = () => {
      setIsStripHidden(isVerticalCardStripHiddenLocal());

      const localSandbox = isSandbox
        ? loadVerticalCardSandboxState().map(normalizeCampaignRecord)
        : [];

      if (localSandbox.length > 0) {
        applyCampaignList(localSandbox, true);
      }

      safeFetchJson<{
        success: boolean;
        collages?: HomepageCollage[];
        source?: string;
      }>('/api/collages', {
        method: 'GET',
        credentials: 'include',
      }).then((result) => {
        if (cancelled) return;
        const remote =
          result.ok && result.data?.success && Array.isArray(result.data.collages)
            ? result.data.collages.map(normalizeCampaignRecord)
            : [];
        const remoteSource = String(result.data?.source || '');
        const combined = isSandbox ? mergeCampaignLists(remote, localSandbox) : remote;

        if (remoteSource === 'd1') {
          // On production D1, the database list is authoritative even if empty (0 rows or all paused).
          applyCampaignList(combined, true);
          return;
        }

        if (combined.length > 0) {
          applyCampaignList(combined, true);
        }
      });
    };

    syncCampaigns();
    window.addEventListener('dbuy-collages-updated', syncCampaigns);
    return () => {
      cancelled = true;
      window.removeEventListener('dbuy-collages-updated', syncCampaigns);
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

  // Completely hide the section if the user explicitly hid it OR if controlled state has 0 active cards
  if (isStripHidden || (hasControlledState && publishedCardViews.length === 0)) {
    return null;
  }

  return (
    <CategoryCampaignStrip
      products={activeProducts}
      customCards={hasControlledState ? publishedCardViews : undefined}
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
