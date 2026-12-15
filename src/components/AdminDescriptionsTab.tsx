import React, { useState, useMemo } from 'react';
import { useStore } from '../context/StoreContext';
import { CachedImage } from './CachedImage';
import { smartApiFetch } from '../lib/api';
import { Product } from '../types';
import {
  Sparkles,
  CheckSquare,
  Square,
  Search,
  CheckCircle2,
  AlertCircle,
  Loader2,
  FileText,
  RefreshCw,
  ArrowRight,
  ShieldCheck,
  Check
} from 'lucide-react';

interface AdminDescriptionsTabProps {
  isKa: boolean;
}

export const AdminDescriptionsTab: React.FC<AdminDescriptionsTabProps> = ({ isKa }) => {
  const { products, refreshServerStore, addToast } = useStore();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  
  // Processing state
  const [isConfirming, setIsConfirming] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progressMap, setProgressMap] = useState<Record<string, { status: 'pending' | 'processing' | 'success' | 'error'; message?: string }>>({});
  const [currentIndex, setCurrentIndex] = useState(0);

  // Filtered products
  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const matchesSearch =
        p.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        p.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
        String(p.category || '').toLowerCase().includes(searchQuery.toLowerCase());
      const matchesCat = selectedCategory === 'all' || p.category === selectedCategory;
      return matchesSearch && matchesCat;
    });
  }, [products, searchQuery, selectedCategory]);

  const allFilteredSelected = useMemo(() => {
    if (filteredProducts.length === 0) return false;
    return filteredProducts.every((p) => selectedIds.has(p.id));
  }, [filteredProducts, selectedIds]);

  const handleToggleSelectAll = () => {
    const next = new Set(selectedIds);
    if (allFilteredSelected) {
      for (const p of filteredProducts) {
        next.delete(p.id);
      }
    } else {
      for (const p of filteredProducts) {
        next.add(p.id);
      }
    }
    setSelectedIds(next);
  };

  const handleToggleSelectRow = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setSelectedIds(next);
  };

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (p.category) set.add(String(p.category));
    }
    return Array.from(set);
  }, [products]);

  const handleStartUpdate = () => {
    if (selectedIds.size === 0) {
      addToast(isKa ? 'გთხოვთ მონიშნოთ მინიმუმ ერთი პროდუქტი' : 'Please select at least one product', 'warning');
      return;
    }
    setIsConfirming(true);
  };

  const handleExecuteBatchUpdate = async () => {
    setIsConfirming(false);
    setIsProcessing(true);
    setCurrentIndex(0);

    const idsList = Array.from(selectedIds);
    const initialProgress: Record<string, { status: 'pending' | 'processing' | 'success' | 'error'; message?: string }> = {};
    for (const id of idsList) {
      initialProgress[String(id)] = { status: 'pending' };
    }
    setProgressMap(initialProgress);

    let successCount = 0;
    let failCount = 0;

    for (let i = 0; i < idsList.length; i++) {
      const id = String(idsList[i]);
      setCurrentIndex(i + 1);
      setProgressMap((prev) => ({
        ...prev,
        [String(id)]: { status: 'processing', message: isKa ? 'გენერირდება AI აღწერა...' : 'Generating AI description & researching specs...' },
      }));

      try {
        const response = await smartApiFetch('/api/admin/update-descriptions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ productIds: [id] }),
        });

        const data = await response.json().catch(() => null);
        if (response.ok && data?.success) {
          successCount++;
          setProgressMap((prev) => ({
            ...prev,
            [String(id)]: { status: 'success', message: isKa ? 'განახლდა წარმატებით' : 'Description updated successfully' },
          }));
        } else {
          failCount++;
          setProgressMap((prev) => ({
            ...prev,
            [String(id)]: { status: 'error', message: data?.error || (isKa ? 'შეცდომა განახლებისას' : 'Failed to update description') },
          }));
        }
      } catch (err: any) {
        failCount++;
        setProgressMap((prev) => ({
          ...prev,
          [String(id)]: { status: 'error', message: err?.message || (isKa ? 'ქსელის შეცდომა' : 'Network error') },
        }));
      }

      // Small pause between items for stability
      await new Promise((r) => setTimeout(r, 400));
    }

    setIsProcessing(false);
    await refreshServerStore(true);
    addToast(
      isKa
        ? `დასრულდა! წარმატებული: ${successCount}, წარუმატებელი: ${failCount}`
        : `Description update complete! Success: ${successCount}, Failed: ${failCount}`,
      successCount > 0 ? 'success' : 'error'
    );
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 p-6 rounded-3xl text-white shadow-xl border border-white/10 relative overflow-hidden">
        <div className="absolute right-0 top-0 bottom-0 w-1/3 bg-radial from-blue-500/20 to-transparent pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2.5 mb-2">
              <span className="p-2 rounded-2xl bg-blue-500/20 text-blue-400 border border-blue-400/30">
                <FileText className="w-6 h-6" />
              </span>
              <h2 className="text-xl sm:text-2xl font-black">
                {isKa ? 'პროდუქტების აღწერების ტაბი (AI & Web Grounding)' : 'Admin Descriptions Studio (AI & Web Research)'}
              </h2>
            </div>
            <p className="text-sm text-slate-300 max-w-2xl leading-relaxed">
              {isKa
                ? 'უსაფრთხოდ განაახლეთ მხოლოდ პროდუქტების description ველი (Cloudflare D1). გამოიყენეთ Google Gemini AI და ვებ ძიება (Web Grounding) ზუსტი სპეციფიკაციების, მასალებისა და ბრენდული აღწერებისთვის, სრულიად ხელუხლებლად დატოვეთ ID, სათაური, ფასი, სურათები და კატეგორიები.'
                : 'Safely update ONLY the description field in Cloudflare D1 for selected products. Leverages Google Gemini AI and web search grounding to look up verified specs and write brand-grade descriptions while leaving ID, slug, title, price, images, and category 100% intact.'}
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              disabled={selectedIds.size === 0 || isProcessing}
              onClick={handleStartUpdate}
              className="px-5 py-3 rounded-2xl bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-white font-black text-xs uppercase tracking-wider shadow-lg transition-all cursor-pointer disabled:cursor-not-allowed flex items-center space-x-2 border border-blue-400/30"
            >
              <Sparkles className="w-4 h-4 text-blue-200" />
              <span>
                {isKa
                  ? `არჩეულის გენერაცია & განახლება (${selectedIds.size})`
                  : `Generate & Update Selected (${selectedIds.size})`}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center space-x-3 flex-1 min-w-[280px]">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isKa ? 'ძებნა სათაურით, ID-ით...' : 'Search by product title, ID, or keyword...'}
              className="w-full pl-10 pr-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="px-3 py-2.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-800 dark:text-slate-100 font-semibold cursor-pointer focus:outline-none"
          >
            <option value="all">{isKa ? 'ყველა კატეგორია' : 'All Categories'}</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center space-x-3 text-xs font-bold text-slate-600 dark:text-slate-300">
          <span>
            {selectedIds.size} {isKa ? 'მონიშნული' : 'selected'} / {filteredProducts.length} {isKa ? 'ნაჩვენები' : 'visible'}
          </span>
          <button
            type="button"
            onClick={handleToggleSelectAll}
            className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center space-x-1.5"
          >
            {allFilteredSelected ? <CheckSquare className="w-3.5 h-3.5 text-blue-600" /> : <Square className="w-3.5 h-3.5 text-slate-400" />}
            <span>{allFilteredSelected ? (isKa ? 'მონიშვნის მოხსნა' : 'Deselect All') : (isKa ? 'ყველას მონიშვნა' : 'Select All Filtered')}</span>
          </button>
        </div>
      </div>

      {/* Progress Bar during batch update */}
      {isProcessing && (
        <div className="p-4 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 flex items-center justify-between gap-4 animate-pulse">
          <div className="flex items-center space-x-3">
            <Loader2 className="w-5 h-5 text-blue-600 animate-spin shrink-0" />
            <div>
              <p className="text-xs font-bold text-blue-900 dark:text-blue-200">
                {isKa ? `მიმდინარეობს აღწერების გენერაცია (${currentIndex} / ${selectedIds.size})...` : `Processing descriptions (${currentIndex} / ${selectedIds.size})...`}
              </p>
              <p className="text-[11px] text-blue-700 dark:text-blue-400">
                {isKa ? 'გთხოვთ არ დახუროთ ფანჯარა სანამ პროცესი არ დასრულდება.' : 'Please keep this tab open while Gemini AI researches and updates records.'}
              </p>
            </div>
          </div>
          <span className="text-xs font-mono font-bold text-blue-800 dark:text-blue-300">
            {Math.round((currentIndex / Math.max(1, selectedIds.size)) * 100)}%
          </span>
        </div>
      )}

      {/* Products Table */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="p-3.5 w-10 text-center">
                  <input
                    type="checkbox"
                    checked={allFilteredSelected}
                    onChange={handleToggleSelectAll}
                    aria-label="Select all"
                    className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                  />
                </th>
                <th className="p-3.5">{isKa ? 'პროდუქტი' : 'Product & Image'}</th>
                <th className="p-3.5">{isKa ? 'კატეგორია' : 'Category'}</th>
                <th className="p-3.5">{isKa ? 'მიმდინარე აღწერა (Preview)' : 'Current Description Preview'}</th>
                <th className="p-3.5 text-center">{isKa ? 'სტატუსი' : 'Status'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-12 text-center text-slate-400">
                    <FileText className="w-8 h-8 mx-auto mb-2 opacity-40 text-slate-400" />
                    <p className="font-semibold text-slate-600 dark:text-slate-300">
                      {isKa ? 'პროდუქტები ვერ მოიძებნა' : 'No products found'}
                    </p>
                  </td>
                </tr>
              ) : (
                filteredProducts.map((prod) => {
                  const isChecked = selectedIds.has(prod.id);
                  const statusInfo = progressMap[prod.id];

                  return (
                    <tr
                      key={prod.id}
                      className={`transition-colors ${
                        isChecked ? 'bg-blue-50/50 dark:bg-blue-950/20' : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="p-3.5 text-center">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleToggleSelectRow(prod.id)}
                          aria-label={`Select ${prod.title}`}
                          className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                        />
                      </td>

                      <td className="p-3.5">
                        <div className="flex items-center gap-3 min-w-[220px]">
                          <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 dark:border-slate-700 overflow-hidden shrink-0 flex items-center justify-center">
                            <CachedImage src={prod.image} alt={prod.title} className="w-full h-full object-contain p-0.5" />
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 dark:text-white truncate max-w-xs" title={prod.title}>
                              {prod.title}
                            </p>
                            <p className="text-[10px] font-mono text-slate-400 truncate">
                              ID: {prod.id}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="p-3.5 whitespace-nowrap">
                        <span className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold text-[11px]">
                          {prod.category}
                        </span>
                      </td>

                      <td className="p-3.5 max-w-md">
                        <p className="text-slate-600 dark:text-slate-400 text-[11px] line-clamp-2 leading-relaxed" title={prod.description}>
                          {prod.description || (isKa ? '(აღწერა ცარიელია)' : '(No description yet)')}
                        </p>
                      </td>

                      <td className="p-3.5 text-center whitespace-nowrap">
                        {statusInfo?.status === 'success' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-bold text-[10px]">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>{isKa ? 'განახლდა' : 'Updated'}</span>
                          </span>
                        ) : statusInfo?.status === 'error' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300 font-bold text-[10px]" title={statusInfo.message}>
                            <AlertCircle className="w-3 h-3" />
                            <span>{isKa ? 'შეცდომა' : 'Error'}</span>
                          </span>
                        ) : statusInfo?.status === 'processing' ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 font-bold text-[10px] animate-pulse">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            <span>{isKa ? 'მუშავდება...' : 'Updating...'}</span>
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-400 font-medium">
                            {isKa ? 'მოლოდინში' : 'Pending'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confirmation Modal */}
      {isConfirming && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4 animate-scaleUp">
            <div className="flex items-center space-x-3 text-blue-600">
              <div className="p-3 rounded-2xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-900">
                <Sparkles className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-black text-slate-900 dark:text-white">
                  {isKa ? 'დადასტურება: AI აღწერების განახლება' : 'Confirm AI Description Update'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isKa
                    ? `არჩეულია ${selectedIds.size} პროდუქტი. განახლდება მხოლოდ description ველი.`
                    : `${selectedIds.size} products selected. Only the description column will be updated.`}
                </p>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-800 dark:text-amber-300 space-y-1.5 leading-relaxed">
              <p className="font-bold flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>{isKa ? 'მკაცრი უსაფრთხოების გარანტია:' : 'Strict Database Safety Guaranteed:'}</span>
              </p>
              <ul className="list-disc list-inside space-y-1 pl-1 text-[11px]">
                <li>{isKa ? 'არ შეიცვლება ID, სათაური, ფასი, სურათები და კატეგორია.' : 'ID, title, price, images, category & stock remain untouched.'}</li>
                <li>{isKa ? 'არცერთი ფაილი Cloudflare R2-ში არ იხსნება ან იცვლება.' : 'No R2 assets or search-indexed links are ever modified.'}</li>
                <li>{isKa ? 'გამოიყენება ვებ ძიების დადასტურებული სპეციფიკაციები.' : 'Grounded web research ensures factual, brand-grade copy.'}</li>
              </ul>
            </div>

            <div className="flex items-center justify-end space-x-3 pt-2">
              <button
                type="button"
                onClick={() => setIsConfirming(false)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer transition-colors"
              >
                {isKa ? 'გაუქმება' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleExecuteBatchUpdate}
                className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black uppercase tracking-wider shadow-md cursor-pointer transition-colors flex items-center space-x-2"
              >
                <Check className="w-4 h-4" />
                <span>{isKa ? 'დაწყება' : 'Start Update'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
