import React, { useState, useEffect, useMemo } from 'react';
import { useStore } from '../context/StoreContext';
import { ArrowRight, Tag, Sparkles, Timer, Truck, Flame, Check } from 'lucide-react';
import {
  HomepageCollage,
  getCampaignProductHref,
  normalizeCampaignRecord,
  resolveCampaignProduct,
  safeFetchJson,
} from '../utils/collageTypes';
import { CollageCompositionCanvas } from './CollageCompositionCanvas';

export const MegaDealsCollage: React.FC = () => {
  const { products, setCurrentPage, navigateToProduct } = useStore();
  const [timeLeft, setTimeLeft] = useState({ hours: 14, minutes: 42, seconds: 18 });
  const [activeCampaigns, setActiveCampaigns] = useState<HomepageCollage[]>([]);
  const [copiedCode, setCopiedCode] = useState(false);

  // Countdown timer effect for default fallback promo bar
  useEffect(() => {
    const timer = setInterval(() => {
      setTimeLeft(prev => {
        if (prev.seconds > 0) {
          return { ...prev, seconds: prev.seconds - 1 };
        } else if (prev.minutes > 0) {
          return { ...prev, minutes: prev.minutes - 1, seconds: 59 };
        } else if (prev.hours > 0) {
          return { hours: prev.hours - 1, minutes: 59, seconds: 59 };
        }
        return { hours: 24, minutes: 0, seconds: 0 };
      });
    }, 1000);
    return () => clearInterval(timer);
  }, []);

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

  // Helper that ensures native middle-click / Ctrl+click new-tab works and passes string ID (never Product object)
  const handleProductAnchorClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    productId: string
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    navigateToProduct(String(productId));
  };

  // Render ALL published active campaigns stacked cleanly in display_order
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

  const gridProducts1 = activeProducts.slice(0, 4);
  const gridProducts2 = activeProducts.slice(4, 8);

  const formatCountdown = `${String(timeLeft.hours).padStart(2, '0')} : ${String(timeLeft.minutes).padStart(2, '0')} : ${String(timeLeft.seconds).padStart(2, '0')}`;

  return (
    <section className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <div className="bg-[#090d16] rounded-3xl border border-red-950/60 p-5 sm:p-7 shadow-2xl relative overflow-hidden">
        {/* Subtle background glow effects */}
        <div className="absolute top-0 right-1/4 w-96 h-96 bg-red-600/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-1/4 w-96 h-96 bg-cyan-600/10 rounded-full blur-3xl pointer-events-none" />

        {/* Header Bar: Free Shipping Pill & Countdown Timer */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pb-4 border-b border-white/10 relative z-10">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-red-600/20 border border-red-500/40 text-red-400 text-xs font-bold uppercase tracking-wider">
              <Flame className="w-3.5 h-3.5 text-red-400 animate-pulse" />
              Mega Deals & Special Offers
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-800/80 border border-slate-700/80 text-slate-300 text-xs font-medium">
              <Truck className="w-3.5 h-3.5 text-cyan-400" />
              Free Shipping on Orders Over $50
            </span>
          </div>

          <div className="flex items-center gap-2 px-4 py-1.5 rounded-xl bg-[#0f172a] border border-slate-700/80 text-xs font-semibold text-white shadow-inner">
            <Timer className="w-4 h-4 text-amber-400" />
            <span className="text-slate-400">Ends in:</span>
            <span className="font-mono font-bold text-amber-400 tracking-wider">{formatCountdown}</span>
          </div>
        </div>

        {/* 5-Column Amazon-Style Promo Collage Layout */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 relative z-10">
          
          {/* Card 1: Hero Promo (Vibrant Crimson Red Gradient #8B0D1F → #C81E2B) */}
          <div className="lg:col-span-1 bg-gradient-to-br from-[#8B0D1F] via-[#A21226] to-[#C81E2B] rounded-2xl p-5 flex flex-col justify-between text-white shadow-xl relative overflow-hidden group">
            <div className="pointer-events-none absolute -right-8 -bottom-8 w-36 h-36 bg-white/10 rounded-full blur-2xl group-hover:scale-125 transition-transform" />
            
            <div className="space-y-3 relative z-10">
              <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-black/30 backdrop-blur-md text-amber-300 text-[11px] font-bold tracking-wide">
                <Sparkles className="w-3 h-3" /> LIMITED TIME SALE
              </div>
              <h3 className="text-xl sm:text-2xl font-extrabold tracking-tight leading-snug">
                Mega Sale is live! Score up to 45% off on trending tech
              </h3>
              <p className="text-red-100/90 text-xs font-medium">
                Fast Global Delivery • Verified Top Quality • Lowest Prices
              </p>
            </div>

            <div className="pt-6 relative z-10">
              <button
                type="button"
                onClick={() => setCurrentPage('category')}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 bg-white text-red-900 rounded-xl text-xs font-bold uppercase tracking-wider hover:bg-slate-100 transition-all shadow-lg group-hover:shadow-white/20 cursor-pointer"
              >
                <span>Shop All Deals</span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </button>
            </div>
          </div>

          {/* Card 2: 2x2 Spotlight Grid (Deep Teal/Navy Accent #0F2D3E) */}
          <div className="lg:col-span-1 bg-[#0f2d3e] border border-cyan-900/50 rounded-2xl p-4 flex flex-col justify-between shadow-xl">
            <div>
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-cyan-300">Lowest Prices of Year</h4>
                <span className="text-[10px] bg-cyan-500/20 text-cyan-300 px-2 py-0.5 rounded-full font-semibold">Top Pick</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {gridProducts1.map((p, idx) => {
                  const href = getCampaignProductHref(p);
                  const productId = String(p.id);
                  const img = p.image || (p.images && p.images[0]) || '';
                  return (
                    <a
                      key={productId || idx}
                      href={href}
                      onClick={(e) => handleProductAnchorClick(e, productId)}
                      data-product-id={productId}
                      className="bg-[#0b2230] hover:bg-[#13354a] border border-cyan-800/40 rounded-xl p-2.5 flex flex-col items-center text-center cursor-pointer transition-all group no-underline"
                    >
                      <div className="relative w-full h-16 rounded-lg bg-slate-900/80 mb-2 overflow-hidden">
                        {img ? (
                          <img
                            src={img}
                            alt={p.title || p.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-300"
                            loading="lazy"
                          />
                        ) : null}
                        <span className="absolute top-1 left-1 bg-red-600 text-white text-[9px] font-extrabold px-1.5 py-0.5 rounded shadow">
                          -{15 + idx * 7}%
                        </span>
                      </div>
                      <span className="text-[11px] font-medium text-slate-200 line-clamp-1 w-full">
                        {p.title || p.name}
                      </span>
                      <span className="text-xs font-bold text-cyan-300 mt-0.5">
                        ${Number(p.price || 49).toFixed(2)}
                      </span>
                    </a>
                  );
                })}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCurrentPage('category')}
              className="mt-3 text-[11px] font-semibold text-cyan-400 hover:text-cyan-300 flex items-center gap-1 justify-end cursor-pointer"
            >
              <span>Explore Spotlight</span> <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {/* Card 3: 2x2 Spotlight Grid (Deep Teal/Navy Accent #0F2D3E) */}
          <div className="lg:col-span-1 bg-[#0f2d3e] border border-cyan-900/50 rounded-2xl p-4 flex flex-col justify-between shadow-xl">
            <div>
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-amber-300">Save $100+ On Tech</h4>
                <span className="text-[10px] bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded-full font-semibold">Premium</span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {gridProducts2.map((p, idx) => {
                  const href = getCampaignProductHref(p);
                  const productId = String(p.id);
                  const img = p.image || (p.images && p.images[0]) || '';
                  return (
                    <a
                      key={productId || idx}
                      href={href}
                      onClick={(e) => handleProductAnchorClick(e, productId)}
                      data-product-id={productId}
                      className="bg-[#0b2230] hover:bg-[#13354a] border border-cyan-800/40 rounded-xl p-2.5 flex flex-col items-center text-center cursor-pointer transition-all group no-underline"
                    >
                      <div className="relative w-full h-16 rounded-lg bg-slate-900/80 mb-2 overflow-hidden">
                        {img ? (
                          <img
                            src={img}
                            alt={p.title || p.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-300"
                            loading="lazy"
                          />
                        ) : null}
                        <span className="absolute top-1 left-1 bg-amber-600 text-white text-[9px] font-extrabold px-1.5 py-0.5 rounded shadow">
                          Save $100
                        </span>
                      </div>
                      <span className="text-[11px] font-medium text-slate-200 line-clamp-1 w-full">
                        {p.title || p.name}
                      </span>
                      <span className="text-xs font-bold text-amber-300 mt-0.5">
                        ${Number(p.price || 129).toFixed(2)}
                      </span>
                    </a>
                  );
                })}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCurrentPage('category')}
              className="mt-3 text-[11px] font-semibold text-amber-400 hover:text-amber-300 flex items-center gap-1 justify-end cursor-pointer"
            >
              <span>View Premium Deals</span> <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {/* Card 4: Promo / Code Card (Crimson Accent) */}
          <div className="lg:col-span-1 bg-gradient-to-br from-[#740a18] to-[#9c1326] border border-red-900/50 rounded-2xl p-5 flex flex-col justify-between text-white shadow-xl">
            <div className="space-y-3">
              <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center text-red-300">
                <Tag className="w-5 h-5" />
              </div>
              <h4 className="text-base font-bold tracking-tight">
                Get $10 off your first order
              </h4>
              <p className="text-xs text-red-100/80">
                Use code at checkout for instant savings on any order store-wide.
              </p>
            </div>

            <div className="pt-4 space-y-3">
              <div className="bg-black/40 border border-red-500/40 rounded-xl p-3 text-center">
                <span className="text-[10px] uppercase tracking-widest text-red-300 block mb-1">Promo Code</span>
                <span className="font-mono font-bold text-lg text-amber-300 tracking-wider select-all">DBUY10</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText('DBUY10');
                  setCopiedCode(true);
                  setTimeout(() => setCopiedCode(false), 1800);
                }}
                className="w-full py-2.5 bg-white/10 hover:bg-white/20 border border-white/20 rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                {copiedCode ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-300" />
                    <span>Code Copied</span>
                  </>
                ) : (
                  <span>Copy Code</span>
                )}
              </button>
            </div>
          </div>

          {/* Card 5: Stacked Quick Links (Navy) */}
          <div className="lg:col-span-1 bg-[#0f172a] border border-slate-800 rounded-2xl p-4 flex flex-col justify-between shadow-xl">
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">Fast Global Delivery</h4>
              <div className="space-y-2">
                {[
                  { label: 'Deals Under $50', cat: 'audio' },
                  { label: 'Smart Tech Finds', cat: 'gadgets' },
                  { label: 'Audio & Wearables', cat: 'smartwatches' },
                  { label: 'Tech Essentials', cat: 'accessories' },
                ].map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setCurrentPage('category')}
                    className="w-full text-left px-3 py-2 rounded-xl bg-[#141d33] hover:bg-[#1e293b] border border-slate-700/60 text-xs font-semibold text-slate-200 hover:text-white flex items-center justify-between transition-all cursor-pointer group"
                  >
                    <span>{item.label}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:translate-x-1 group-hover:text-cyan-400 transition-all" />
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400 font-medium">
              <span>Secure Checkout</span>
              <span className="text-emerald-400 font-bold">100% Verified</span>
            </div>
          </div>

        </div>
      </div>
    </section>
  );
};
