import React, { useState, useEffect } from 'react';
import { useStore } from '../context/StoreContext';
import { Sparkles, Wand2, Loader2, Save, CheckCircle2, Eye, Layout, Tag, Trash2, ArrowRight } from 'lucide-react';

export const AdminCollageGenerator: React.FC = () => {
  const { products, addToast } = useStore();
  const [layoutStyle, setLayoutStyle] = useState('5-Column Mega Deals');
  const [campaignGoal, setCampaignGoal] = useState('Mega Sale & lowest prices of the year on premium tech');
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [collages, setCollages] = useState<any[]>([]);
  const [generatedData, setGeneratedData] = useState<any>(null);
  const [activeCollageId, setActiveCollageId] = useState<string | null>(null);

  // Fetch saved collages on mount
  useEffect(() => {
    fetch('/api/collages')
      .then(res => res.json())
      .then(data => {
        if (data?.success && Array.isArray(data.collages)) {
          setCollages(data.collages);
          const active = data.collages.find((c: any) => c.is_active || c.isActive);
          if (active) setActiveCollageId(active.id);
        }
      })
      .catch(() => {});
  }, []);

  const handleProductToggle = (id: string) => {
    setSelectedProductIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleGenerateAi = async () => {
    setIsGenerating(true);
    try {
      const selectedProducts = products.filter(p => selectedProductIds.includes(String(p.id)));
      const res = await fetch('/api/ai/generate-collage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          layoutStyle,
          campaignGoal,
          selectedProducts: selectedProducts.map(p => ({ id: p.id, title: p.title || p.name, price: p.price })),
        }),
      });
      const data = await res.json();
      if (data.success && data.generated) {
        setGeneratedData(data.generated);
        addToast('Gemini AI successfully generated promotional collage copy!', 'success');
      } else {
        addToast(data.error || 'AI generation failed', 'error');
      }
    } catch (err: any) {
      addToast(err?.message || 'Error communicating with AI endpoint', 'error');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSaveAndPublish = async () => {
    if (!generatedData) {
      addToast('Please generate or configure collage content first', 'error');
      return;
    }
    setIsSaving(true);
    try {
      const payload = {
        id: `collage_${Date.now()}`,
        title: campaignGoal || 'Custom Promotional Collage',
        heroTitle: generatedData.heroTitle || 'Mega Sale is live! Score up to 45% off on trending tech',
        heroSubtitle: generatedData.heroSubtitle || 'Fast Global Delivery • Lowest Prices',
        promoTitle: generatedData.promoTitle || 'Get $10 off your first order • Use code DBUY10',
        layoutStyle,
        cards: generatedData.cards || [],
        selectedProductIds,
        isActive: true,
      };

      const res = await fetch('/api/collages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.success) {
        setCollages(data.collages || []);
        setActiveCollageId(payload.id);
        addToast('Collage saved and activated on the homepage successfully!', 'success');
      } else {
        addToast(data.error || 'Failed to save collage', 'error');
      }
    } catch {
      addToast('Network error saving collage', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleActivateCollage = async (id: string) => {
    try {
      const res = await fetch('/api/collages/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      const data = await res.json();
      if (data.success) {
        setCollages(data.collages || []);
        setActiveCollageId(id);
        addToast('Active homepage collage updated!', 'success');
      }
    } catch {
      addToast('Failed to activate collage', 'error');
    }
  };

  const handleDeleteCollage = async (id: string) => {
    try {
      const res = await fetch('/api/collages/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      const data = await res.json();
      if (data.success) {
        setCollages(data.collages || []);
        addToast('Collage removed', 'info');
      }
    } catch {
      addToast('Failed to delete collage', 'error');
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="bg-[#0e131f] border border-slate-800/90 p-6 md:p-8 rounded-3xl shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h2 className="text-2xl font-bold text-white tracking-tight">AI Collage Generator</h2>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-purple-500/10 border border-purple-500/30 text-purple-400 text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5" /> Powered by Gemini AI
            </span>
          </div>
          <p className="text-slate-400 text-sm mt-1">
            Build, preview, and publish high-converting promotional collages for the www.dbuystore.com homepage.
          </p>
        </div>

        <button
          type="button"
          onClick={handleSaveAndPublish}
          disabled={isSaving || !generatedData}
          className="flex items-center gap-2 px-6 py-3 bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white rounded-2xl text-sm font-bold shadow-lg shadow-red-600/20 transition-all cursor-pointer"
        >
          {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          <span>Save & Publish Live</span>
        </button>
      </div>

      {/* Main Generator Studio Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* Left Column: Controls & AI Inputs */}
        <div className="lg:col-span-6 space-y-6">
          <div className="bg-[#0e131f] border border-slate-800/95 p-6 rounded-3xl shadow-xl space-y-5">
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <Layout className="w-5 h-5 text-cyan-400" />
              <span>1. Layout & Campaign Goal</span>
            </h3>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                Layout Style
              </label>
              <select
                value={layoutStyle}
                onChange={(e) => setLayoutStyle(e.target.value)}
                className="w-full bg-[#131926] border border-slate-700/80 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-500"
              >
                <option value="5-Column Mega Deals">5-Column Mega Deals (Default Amazon-Style)</option>
                <option value="2x2 Spotlight Grid">2x2 Spotlight Grid</option>
                <option value="Split Hero Banner">Split Hero Banner</option>
                <option value="Flash Deals Strip">Flash Deals Strip</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-400 mb-2">
                Campaign Theme / Goal
              </label>
              <input
                type="text"
                value={campaignGoal}
                onChange={(e) => setCampaignGoal(e.target.value)}
                placeholder="e.g. Lowest prices of the year on trending tech"
                className="w-full bg-[#131926] border border-slate-700/80 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Select Catalog Products (Strictly Read-Only)
                </label>
                <span className="text-xs text-cyan-400">{selectedProductIds.length} selected</span>
              </div>
              <div className="max-h-56 overflow-y-auto space-y-2 bg-[#131926] border border-slate-700/80 rounded-xl p-3 custom-scrollbar">
                {products.map(p => {
                  const isSelected = selectedProductIds.includes(String(p.id));
                  return (
                    <div
                      key={p.id}
                      onClick={() => handleProductToggle(String(p.id))}
                      className={`flex items-center justify-between p-2 rounded-xl cursor-pointer transition-all ${
                        isSelected ? 'bg-cyan-600/20 border border-cyan-500/50 text-white' : 'hover:bg-white/5 text-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={p.image || (p.images && p.images[0]) || ''}
                          alt={p.title || p.name}
                          className="w-9 h-9 rounded-lg object-cover bg-slate-900 shrink-0"
                        />
                        <span className="text-xs font-medium truncate">{p.title || p.name}</span>
                      </div>
                      <span className="text-xs font-bold text-cyan-300 shrink-0">${Number(p.price || 0).toFixed(2)}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={handleGenerateAi}
              disabled={isGenerating}
              className="w-full flex items-center justify-center gap-2 py-3.5 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 disabled:opacity-50 text-white rounded-xl text-sm font-bold shadow-lg shadow-cyan-600/20 transition-all cursor-pointer"
            >
              {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
              <span>Generate Collage with Gemini AI</span>
            </button>
          </div>

          {/* Saved Collages List */}
          <div className="bg-[#0e131f] border border-slate-800/95 p-6 rounded-3xl shadow-xl space-y-4">
            <h3 className="text-lg font-bold text-white">Saved Collages</h3>
            {collages.length === 0 ? (
              <p className="text-slate-400 text-xs">No custom collages saved yet. Generate one above!</p>
            ) : (
              <div className="space-y-3">
                {collages.map(c => (
                  <div key={c.id} className="bg-[#131926] border border-slate-700/80 rounded-2xl p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-white truncate">{c.title || c.heroTitle}</span>
                        {c.id === activeCollageId && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 text-[10px] font-bold">Active</span>
                        )}
                      </div>
                      <span className="text-xs text-slate-400">{c.layoutStyle}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {c.id !== activeCollageId && (
                        <button
                          type="button"
                          onClick={() => handleActivateCollage(c.id)}
                          className="px-3 py-1.5 bg-cyan-600/20 hover:bg-cyan-600/30 text-cyan-400 rounded-xl text-xs font-semibold transition-all cursor-pointer"
                        >
                          Activate
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDeleteCollage(c.id)}
                        className="p-2 text-slate-400 hover:text-red-400 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Live Visual Preview */}
        <div className="lg:col-span-6 space-y-6">
          <div className="bg-[#0e131f] border border-slate-800/95 p-6 rounded-3xl shadow-xl space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-white flex items-center gap-2">
                <Eye className="w-5 h-5 text-emerald-400" />
                <span>2. Live Visual Preview</span>
              </h3>
              <span className="text-xs text-slate-400">Desktop & Mobile Responsive</span>
            </div>

            <div className="bg-[#090d16] border border-red-950/60 rounded-2xl p-5 shadow-inner">
              <div className="text-xs font-bold text-red-400 uppercase tracking-wider mb-3">Preview Banner</div>
              {generatedData ? (
                <div className="bg-gradient-to-br from-[#8B0D1F] to-[#C81E2B] rounded-xl p-4 text-white space-y-3">
                  <div className="inline-flex items-center gap-1 bg-black/30 px-2 py-0.5 rounded text-[10px] font-bold text-amber-300">
                    AI Generated
                  </div>
                  <h4 className="text-lg font-extrabold">{generatedData.heroTitle}</h4>
                  <p className="text-xs text-red-100">{generatedData.heroSubtitle}</p>
                  <div className="pt-2">
                    <span className="inline-block bg-white text-red-900 text-xs font-bold px-3 py-1.5 rounded-lg">
                      Shop All Deals →
                    </span>
                  </div>
                </div>
              ) : (
                <div className="text-center py-12 text-slate-500 text-xs border border-dashed border-slate-700 rounded-xl">
                  Click &quot;Generate Collage with Gemini AI&quot; to preview generated promotional cards and headlines.
                </div>
              )}
            </div>
          </div>
        </div>

      </div>
    </div>
  );
};
