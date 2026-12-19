import React, { useState, useEffect, useMemo } from 'react';
import { useStore } from '../context/StoreContext';
import { ArrowRight, Tag, Sparkles, Timer, Truck, Flame, Check } from 'lucide-react';
import { HomepageCollage, safeFetchJson } from '../utils/collageTypes';
import { CollageCompositionCanvas } from './CollageCompositionCanvas';

export const MegaDealsCollage: React.FC = () => {
  const { products, setCurrentPage, navigateToProduct } = useStore();
  const [timeLeft, setTimeLeft] = useState({ hours: 14, minutes: 42, seconds: 18 });
  const [activeCollageConfig, setActiveCollageConfig] = useState<HomepageCollage | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Countdown timer effect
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

  // Safely fetch active custom collage if configured via Admin Banner / Collage Generator
  useEffect(() => {
    let cancelled = false;
    safeFetchJson<{ success: boolean; collages?: HomepageCollage[] }>('/api/collages', {
      method: 'GET',
      credentials: 'include',
    }).then((result) => {
      if (cancelled || !result.ok || !result.data?.success || !Array.isArray(result.data.collages)) {
        return;
      }
      const active = result.data.collages.find((c) => c.is_active || c.isActive);
      if (active) setActiveCollageConfig(active);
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

  const customCollageProducts = useMemo(() => {
    if (!activeCollageConfig) return [];
    const byId = new Map(activeProducts.map((p) => [String(p.id), p]));
    const ids = Array.isArray(activeCollageConfig.selectedProductIds)
      ? activeCollageConfig.selectedProductIds
      : [];
    return ids.map((id) => byId.get(String(id))).filter(Boolean) as typeof activeProducts;
  }, [activeCollageConfig, activeProducts]);

  // Render published multi-product composition when active and matched to real catalog items
  if (activeCollageConfig && customCollageProducts.length >= 2) {
    return (
      <section className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <CollageCompositionCanvas
          layoutStyle={activeCollageConfig.layoutStyle}
          heroTitle={activeCollageConfig.heroTitle}
          heroSubtitle={activeCollageConfig.heroSubtitle}
          promoBadge={activeCollageConfig.promoBadge}
          promoTitle={activeCollageConfig.promoTitle}
          promoCode={activeCollageConfig.promoCode || 'DBUY10'}
          ctaText={activeCollageConfig.ctaText || 'Shop All Deals'}
          spotlightTitle={activeCollageConfig.spotlightTitle}
          cards={activeCollageConfig.cards}
          products={customCollageProducts}
          onProductClick={(product) => navigateToProduct(product)}
          onCtaClick={() => setCurrentPage('category')}
        />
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
            <Timer className="w-4 h-4 text-amber-400 animate-spin" />
            <span className="text-slate-400">Ends in:</span>
            <span className="font-mono font-bold text-amber-400 tracking-wider">{formatCountdown}</span>
          </div>
        </div>

        {/* 5-Column Amazon-Style Promo Collage Layout */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4 relative z-10">
          
          {/* Card 1: Hero Promo (Vibrant Crimson Red Gradient #8B0D1F → #C81E2B) */}
          <div className="lg:col-span-1 bg-gradient-to-br from-[#8B0D1F] via-[#A21226] to-[#C81E2B] rounded-2xl p-5 flex flex-col justify-between text-white shadow-xl relative overflow-hidden group">
            <div className="absolute -right-8 -bottom-8 w-36 h-36 bg-white/10 rounded-full blur-2xl group-hover:scale-125 transition-transform" />
            
            <div className="space-y-3 relative z-10">
              <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-black/30 backdrop-blur-md text-amber-300 text-[11px] font-bold tracking-wide">
                <Sparkles className="w-3 h-3" /> LIMITED TIME SALE
              </div>
              <h3 className="text-xl sm:text-2xl font-extrabold tracking-tight leading-snug">
                {activeCollageConfig?.heroTitle || 'Mega Sale is live! Score up to 45% off on trending tech'}
              </h3>
              <p className="text-red-100/90 text-xs font-medium">
                {activeCollageConfig?.heroSubtitle || 'Fast Global Delivery • Verified Top Quality • Lowest Prices'}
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
                {gridProducts1.map((p, idx) => (
                  <div
                    key={p.id || idx}
                    onClick={() => navigateToProduct(p)}
                    className="bg-[#0b2230] hover:bg-[#13354a] border border-cyan-800/40 rounded-xl p-2.5 flex flex-col items-center text-center cursor-pointer transition-all group"
                  >
                    <div className="relative w-full h-16 rounded-lg bg-slate-900/80 mb-2 overflow-hidden">
                      <img
                        src={p.image || (p.images && p.images[0]) || ''}
                        alt={p.title || p.name}
                        className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-300"
                        loading="lazy"
                      />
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
                  </div>
                ))}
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
                {gridProducts2.map((p, idx) => (
                  <div
                    key={p.id || idx}
                    onClick={() => navigateToProduct(p)}
                    className="bg-[#0b2230] hover:bg-[#13354a] border border-cyan-800/40 rounded-xl p-2.5 flex flex-col items-center text-center cursor-pointer transition-all group"
                  >
                    <div className="relative w-full h-16 rounded-lg bg-slate-900/80 mb-2 overflow-hidden">
                      <img
                        src={p.image || (p.images && p.images[0]) || ''}
                        alt={p.title || p.name}
                        className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-300"
                        loading="lazy"
                      />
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
                  </div>
                ))}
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
                {activeCollageConfig?.promoTitle || 'Get $10 off your first order'}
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
