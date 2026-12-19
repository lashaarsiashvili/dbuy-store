import React, { useState, useMemo, useRef } from 'react';
import { useStore } from '../context/StoreContext';
import { CachedImage } from './CachedImage';
import { smartApiFetch } from '../lib/api';
import {
  Sparkles,
  CheckSquare,
  Square,
  Search,
  CheckCircle2,
  AlertCircle,
  Loader2,
  FileText,
  ShieldCheck,
  Check,
  StopCircle,
  RotateCcw,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

interface AdminDescriptionsTabProps {
  isKa: boolean;
}

type RowStage = 'pending' | 'generating' | 'saving' | 'updated' | 'error';

interface RowProgress {
  status: RowStage;
  stage?: 'generate' | 'save';
  httpStatus?: number;
  message?: string;
  attempts?: string[];
  modelUsed?: string;
  grounded?: boolean;
}

function extractHtmlErrorSnippet(html: string): string {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const titleText = titleMatch?.[1]?.replace(/\s+/g, ' ').trim();
  const stripped = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const combined = titleText && stripped && !stripped.startsWith(titleText)
    ? `${titleText} — ${stripped}`
    : titleText || stripped;
  return combined ? combined.slice(0, 320) : '';
}

async function parseErrorResponse(
  response: Response
): Promise<{ httpStatus: number; message: string; attempts?: string[] }> {
  const httpStatus = response.status;
  const rawText = await response.text().catch(() => '');
  let parsed: any = null;
  try {
    parsed = rawText ? JSON.parse(rawText) : null;
  } catch {
    parsed = null;
  }

  const trimmedRaw = rawText.trim();
  const htmlSnippet = trimmedRaw.startsWith('<') ? extractHtmlErrorSnippet(trimmedRaw) : '';
  const plainSnippet = trimmedRaw && !trimmedRaw.startsWith('<') ? trimmedRaw.slice(0, 360) : '';

  const candidateMsg =
    parsed?.error ||
    (Array.isArray(parsed?.errors) && parsed.errors[0]) ||
    (Array.isArray(parsed?.results) && parsed.results.find((r: any) => !r?.ok)?.error) ||
    parsed?.message ||
    htmlSnippet ||
    plainSnippet ||
    response.statusText ||
    `HTTP ${httpStatus} request failed`;

  const effectiveStatus =
    Number(parsed?.status) >= 400
      ? Number(parsed.status)
      : Number(parsed?.results?.[0]?.status) >= 400
      ? Number(parsed.results[0].status)
      : httpStatus;

  const attempts = Array.isArray(parsed?.attempts)
    ? parsed.attempts.map(String)
    : Array.isArray(parsed?.results?.[0]?.attempts)
    ? parsed.results[0].attempts.map(String)
    : undefined;

  return {
    httpStatus: effectiveStatus || httpStatus,
    message: String(candidateMsg),
    attempts,
  };
}

function isTransientGatewayStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504;
}

export const AdminDescriptionsTab: React.FC<AdminDescriptionsTabProps> = ({ isKa }) => {
  const { products, user, adminSecretSlug, refreshServerStore, addToast } = useStore();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [concurrency, setConcurrency] = useState<1 | 2>(1);

  // Processing state
  const [isConfirming, setIsConfirming] = useState(false);
  const [pendingTargetIds, setPendingTargetIds] = useState<string[] | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progressMap, setProgressMap] = useState<Record<string, RowProgress>>({});
  const [expandedErrorIds, setExpandedErrorIds] = useState<Set<string>>(new Set());
  const [previewOverrides, setPreviewOverrides] = useState<Record<string, string>>({});
  const [completedCount, setCompletedCount] = useState(0);
  const [batchTotalCount, setBatchTotalCount] = useState(0);
  const cancelRequestedRef = useRef(false);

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

  const toggleExpandedError = (id: string) => {
    setExpandedErrorIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) {
      if (p.category) set.add(String(p.category));
    }
    return Array.from(set);
  }, [products]);

  const failedRows = useMemo(() => {
    return (Object.entries(progressMap) as Array<[string, RowProgress]>)
      .filter(([, info]) => info.status === 'error')
      .map(([id, info]) => {
        const prod = products.find((p) => p.id === id);
        return { id, title: prod?.title || id, ...info };
      });
  }, [progressMap, products]);

  const stageCounts = useMemo(() => {
    const vals = Object.values(progressMap) as RowProgress[];
    return {
      updated: vals.filter((v) => v.status === 'updated').length,
      error: vals.filter((v) => v.status === 'error').length,
      active: vals.filter((v) => v.status === 'generating' || v.status === 'saving').length,
      pending: vals.filter((v) => v.status === 'pending').length,
    };
  }, [progressMap]);

  const handleStartUpdate = () => {
    if (selectedIds.size === 0) {
      addToast(isKa ? 'გთხოვთ მონიშნოთ მინიმუმ ერთი პროდუქტი' : 'Please select at least one product', 'warning');
      return;
    }
    setPendingTargetIds(null);
    setIsConfirming(true);
  };

  const handleRetryFailed = () => {
    if (failedRows.length === 0) return;
    setPendingTargetIds(failedRows.map((r) => r.id));
    setIsConfirming(true);
  };

  const buildAuthHeaders = (): Record<string, string> => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    };
    const slug =
      adminSecretSlug ||
      (typeof localStorage !== 'undefined' ? localStorage.getItem('dbuy_admin_secret_slug') : '') ||
      '';
    if (slug) {
      headers['X-Admin-Slug'] = slug;
      headers['x-admin-key'] = slug;
    }
    const token =
      user?.sessionToken ||
      (typeof localStorage !== 'undefined' ? localStorage.getItem('dbuy_session_token') : '') ||
      '';
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    return headers;
  };

  const fetchWithTransientRetry = async (
    payload: Record<string, unknown>,
    stage: 'generate' | 'save',
    id: string
  ): Promise<Response> => {
    const headers = buildAuthHeaders();
    let lastResponse: Response | null = null;

    for (let attempt = 0; attempt <= 1; attempt++) {
      if (cancelRequestedRef.current && attempt > 0 && lastResponse) {
        return lastResponse;
      }
      try {
        const res = await smartApiFetch('/api/admin/update-descriptions', {
          method: 'POST',
          credentials: 'include',
          headers,
          body: JSON.stringify(payload),
        });
        if (attempt === 0 && isTransientGatewayStatus(res.status)) {
          lastResponse = res;
          res.body?.cancel().catch(() => {});
          setProgressMap((prev) => ({
            ...prev,
            [id]: {
              status: stage === 'generate' ? 'generating' : 'saving',
              stage,
              message: isKa
                ? `HTTP ${res.status} — ხელახალი ცდა...`
                : `HTTP ${res.status} gateway blip — retrying...`,
            },
          }));
          await new Promise((r) => setTimeout(r, 1400));
          continue;
        }
        return res;
      } catch (err) {
        if (attempt === 0) {
          setProgressMap((prev) => ({
            ...prev,
            [id]: {
              status: stage === 'generate' ? 'generating' : 'saving',
              stage,
              message: isKa ? 'ქსელის შეფერხება — ხელახალი ცდა...' : 'Network blip — retrying...',
            },
          }));
          await new Promise((r) => setTimeout(r, 1400));
          continue;
        }
        throw err;
      }
    }

    return lastResponse!;
  };

  const processSingleProduct = async (id: string): Promise<'success' | 'error'> => {
    // Stage 1: Generating
    setProgressMap((prev) => ({
      ...prev,
      [id]: {
        status: 'generating',
        stage: 'generate',
        message: isKa ? 'გენერირდება AI აღწერა...' : 'Generating AI description...',
      },
    }));

    try {
      const genResponse = await fetchWithTransientRetry(
        { productIds: [id], mode: 'generate' },
        'generate',
        id
      );

      if (!genResponse.ok) {
        const diag = await parseErrorResponse(genResponse);
        setProgressMap((prev) => ({
          ...prev,
          [id]: {
            status: 'error',
            stage: 'generate',
            httpStatus: diag.httpStatus,
            message: diag.message,
            attempts: diag.attempts,
          },
        }));
        return 'error';
      }

      const genData = await genResponse.json().catch(() => null);
      const generatedDescription =
        typeof genData?.description === 'string'
          ? genData.description.trim()
          : typeof genData?.results?.[0]?.description === 'string'
          ? genData.results[0].description.trim()
          : '';

      if (!genData?.success || generatedDescription.length < 15) {
        const errStatus = Number(genData?.status || genData?.results?.[0]?.status || 502);
        const errMsg =
          genData?.error ||
          (Array.isArray(genData?.errors) && genData.errors[0]) ||
          genData?.results?.[0]?.error ||
          'AI returned an empty description';
        const attempts = Array.isArray(genData?.attempts)
          ? genData.attempts.map(String)
          : Array.isArray(genData?.results?.[0]?.attempts)
          ? genData.results[0].attempts.map(String)
          : undefined;
        setProgressMap((prev) => ({
          ...prev,
          [id]: {
            status: 'error',
            stage: 'generate',
            httpStatus: errStatus,
            message: String(errMsg),
            attempts,
          },
        }));
        return 'error';
      }

      // Stage 2: Saving (strictly UPDATE products SET description = ? WHERE id = ? ONLY)
      setProgressMap((prev) => ({
        ...prev,
        [id]: {
          status: 'saving',
          stage: 'save',
          message: isKa ? 'ინახება D1 ბაზაში...' : 'Saving description to D1...',
          modelUsed: genData?.modelUsed,
          grounded: genData?.grounded,
        },
      }));

      const saveResponse = await fetchWithTransientRetry(
        {
          mode: 'save',
          productId: id,
          description: generatedDescription,
        },
        'save',
        id
      );

      if (!saveResponse.ok) {
        const diag = await parseErrorResponse(saveResponse);
        setProgressMap((prev) => ({
          ...prev,
          [id]: {
            status: 'error',
            stage: 'save',
            httpStatus: diag.httpStatus,
            message: diag.message,
          },
        }));
        return 'error';
      }

      const saveData = await saveResponse.json().catch(() => null);
      if (!saveData?.success) {
        const errStatus = Number(saveData?.status || 500);
        const errMsg = saveData?.error || 'Failed to persist description to D1';
        setProgressMap((prev) => ({
          ...prev,
          [id]: {
            status: 'error',
            stage: 'save',
            httpStatus: errStatus,
            message: String(errMsg),
          },
        }));
        return 'error';
      }

      setPreviewOverrides((prev) => ({
        ...prev,
        [id]: generatedDescription,
      }));
      setProgressMap((prev) => ({
        ...prev,
        [id]: {
          status: 'updated',
          httpStatus: 200,
          message: isKa ? 'აღწერა განახლდა D1-ში' : 'Description saved to D1',
          modelUsed: genData?.modelUsed,
          grounded: genData?.grounded,
        },
      }));
      return 'success';
    } catch (err: any) {
      setProgressMap((prev) => ({
        ...prev,
        [id]: {
          status: 'error',
          stage: 'generate',
          httpStatus: 0,
          message: err?.message || (isKa ? 'ქსელის შეცდომა' : 'Network error'),
        },
      }));
      return 'error';
    }
  };

  const handleExecuteBatchUpdate = async () => {
    const idsList = (pendingTargetIds && pendingTargetIds.length > 0
      ? pendingTargetIds
      : Array.from(selectedIds)
    ).map(String);

    setIsConfirming(false);
    setPendingTargetIds(null);
    setIsProcessing(true);
    cancelRequestedRef.current = false;
    setCompletedCount(0);
    setBatchTotalCount(idsList.length);

    setProgressMap((prev) => {
      const next = { ...prev };
      for (const id of idsList) {
        next[id] = { status: 'pending' };
      }
      return next;
    });

    let successCount = 0;
    let failCount = 0;
    let processed = 0;
    let cursor = 0;
    const workerCount = Math.min(concurrency, idsList.length);

    // Bounded worker pool (1 sequential or 2 concurrent) prevents 429 bursts and isolates every item
    const runWorker = async () => {
      while (true) {
        if (cancelRequestedRef.current) break;
        const idx = cursor++;
        if (idx >= idsList.length) break;

        const id = idsList[idx];
        const outcome = await processSingleProduct(id);
        if (outcome === 'success') {
          successCount++;
        } else {
          failCount++;
        }
        processed++;
        setCompletedCount(processed);

        if (cursor < idsList.length && !cancelRequestedRef.current) {
          await new Promise((r) => setTimeout(r, concurrency === 1 ? 350 : 500));
        }
      }
    };

    await Promise.all(Array.from({ length: workerCount }, () => runWorker()));

    const wasCancelled = cancelRequestedRef.current;
    setIsProcessing(false);
    if (successCount > 0) {
      await refreshServerStore(true);
    }

    addToast(
      wasCancelled
        ? isKa
          ? `შეჩერდა! განახლდა: ${successCount}, შეცდომა: ${failCount}`
          : `Batch stopped. Updated: ${successCount}, Failed: ${failCount}`
        : isKa
        ? `დასრულდა! წარმატებული: ${successCount}, წარუმატებელი: ${failCount}`
        : `Description update complete! Updated: ${successCount}, Failed: ${failCount}`,
      failCount === 0 && successCount > 0 ? 'success' : successCount > 0 ? 'warning' : 'error'
    );
  };

  const targetCount = pendingTargetIds ? pendingTargetIds.length : selectedIds.size;

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 p-6 rounded-3xl text-white shadow-xl border border-white/10 relative overflow-hidden">
        <div className="absolute right-0 top-0 bottom-0 w-1/3 bg-radial from-blue-500/20 to-transparent pointer-events-none" />
        <div className="relative z-10 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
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

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <select
              value={concurrency}
              disabled={isProcessing}
              onChange={(e) => setConcurrency(Number(e.target.value) === 2 ? 2 : 1)}
              aria-label={isKa ? 'პარტიის სიჩქარე' : 'Batch concurrency'}
              className="px-3 py-2.5 rounded-2xl bg-slate-800/90 border border-white/15 text-xs font-bold text-slate-100 cursor-pointer focus:outline-none disabled:opacity-50"
            >
              <option value={1}>{isKa ? '1x თანმიმდევრული (უსაფრთხო)' : '1x Sequential (Safest)'}</option>
              <option value={2}>{isKa ? '2x პარალელური (სწრაფი)' : '2x Parallel (Max 2)'}</option>
            </select>

            {failedRows.length > 0 && !isProcessing && (
              <button
                type="button"
                onClick={handleRetryFailed}
                className="px-4 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase tracking-wider shadow-lg transition-all cursor-pointer flex items-center space-x-2 border border-amber-300/40"
              >
                <RotateCcw className="w-4 h-4" />
                <span>
                  {isKa ? `შეცდომების გამეორება (${failedRows.length})` : `Retry Failed (${failedRows.length})`}
                </span>
              </button>
            )}

            {isProcessing ? (
              <button
                type="button"
                onClick={() => {
                  cancelRequestedRef.current = true;
                }}
                className="px-5 py-3 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs uppercase tracking-wider shadow-lg transition-all cursor-pointer flex items-center space-x-2 border border-rose-400/30"
              >
                <StopCircle className="w-4 h-4" />
                <span>{isKa ? 'პარტიის შეჩერება' : 'Stop Batch'}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={selectedIds.size === 0}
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
            )}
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
            disabled={isProcessing}
            onClick={handleToggleSelectAll}
            className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-50 transition-colors cursor-pointer text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center space-x-1.5"
          >
            {allFilteredSelected ? <CheckSquare className="w-3.5 h-3.5 text-blue-600" /> : <Square className="w-3.5 h-3.5 text-slate-400" />}
            <span>{allFilteredSelected ? (isKa ? 'მონიშვნის მოხსნა' : 'Deselect All') : (isKa ? 'ყველას მონიშვნა' : 'Select All Filtered')}</span>
          </button>
        </div>
      </div>

      {/* Progress Bar during batch update */}
      {isProcessing && (
        <div className="p-4 rounded-2xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 flex items-center justify-between gap-4">
          <div className="flex items-center space-x-3">
            <Loader2 className="w-5 h-5 text-blue-600 animate-spin shrink-0" />
            <div>
              <p className="text-xs font-bold text-blue-900 dark:text-blue-200">
                {isKa
                  ? `მიმდინარეობს აღწერების გენერაცია (${completedCount} / ${batchTotalCount})...`
                  : `Processing descriptions (${completedCount} / ${batchTotalCount}, ${concurrency}x)...`}
              </p>
              <p className="text-[11px] text-blue-700 dark:text-blue-400">
                {isKa
                  ? `თითოეული პროდუქტი მუშავდება ინდივიდუალურად (განახლდა: ${stageCounts.updated}, შეცდომა: ${stageCounts.error}).`
                  : `Each item runs independently (Generating -> Saving). Updated: ${stageCounts.updated}, Failed: ${stageCounts.error}, Pending: ${stageCounts.pending}.`}
              </p>
            </div>
          </div>
          <span className="text-xs font-mono font-bold text-blue-800 dark:text-blue-300">
            {Math.round((completedCount / Math.max(1, batchTotalCount)) * 100)}%
          </span>
        </div>
      )}

      {/* Diagnostic Failure Summary (when any items fail) */}
      {failedRows.length > 0 && (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/70 text-xs text-rose-900 dark:text-rose-200 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-black">
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
              <span>
                {isKa
                  ? `დიაგნოსტიკა (${failedRows.length} შეცდომა — დანარჩენი პროდუქტები იზოლირებულია):`
                  : `Diagnostics (${failedRows.length} failed item${failedRows.length === 1 ? '' : 's'} — other rows isolated):`}
              </span>
            </div>
            <span className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">
              {isKa ? `განახლდა: ${stageCounts.updated}` : `Updated: ${stageCounts.updated}`}
            </span>
          </div>
          <ul className="space-y-1.5 pl-6 list-disc text-[11px] max-h-48 overflow-y-auto pr-2">
            {failedRows.map((row) => (
              <li key={row.id} className="break-words">
                <span className="font-bold">{row.title}</span>{' '}
                <span className="font-mono font-semibold">
                  [{row.stage === 'save' ? 'Save' : 'Generate'} ·{' '}
                  {row.httpStatus ? `HTTP ${row.httpStatus}` : 'Network'}]
                </span>{' '}
                — {row.message || 'Unknown error'}
              </li>
            ))}
          </ul>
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
                    disabled={isProcessing}
                    onChange={handleToggleSelectAll}
                    aria-label="Select all"
                    className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-50"
                  />
                </th>
                <th className="p-3.5">{isKa ? 'პროდუქტი' : 'Product & Image'}</th>
                <th className="p-3.5">{isKa ? 'კატეგორია' : 'Category'}</th>
                <th className="p-3.5">{isKa ? 'მიმდინარე აღწერა (Preview)' : 'Current Description Preview'}</th>
                <th className="p-3.5 text-center min-w-[230px]">{isKa ? 'სტატუსი' : 'Status'}</th>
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
                  const displayedDescription = previewOverrides[prod.id] ?? prod.description;
                  const isExpanded = expandedErrorIds.has(prod.id);
                  const fullTooltip =
                    statusInfo?.status === 'error'
                      ? `[${statusInfo.stage === 'save' ? 'Save' : 'Generate'}] ${
                          statusInfo.httpStatus ? `HTTP ${statusInfo.httpStatus}: ` : 'Network: '
                        }${statusInfo.message || 'Unknown error'}${
                          statusInfo.attempts?.length
                            ? `\n\nAttempts:\n${statusInfo.attempts.join('\n')}`
                            : ''
                        }`
                      : undefined;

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
                          disabled={isProcessing}
                          onChange={() => handleToggleSelectRow(prod.id)}
                          aria-label={`Select ${prod.title}`}
                          className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-50"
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
                        <p className="text-slate-600 dark:text-slate-400 text-[11px] line-clamp-2 leading-relaxed" title={displayedDescription}>
                          {displayedDescription || (isKa ? '(აღწერა ცარიელია)' : '(No description yet)')}
                        </p>
                      </td>

                      <td className="p-3.5 text-center align-middle">
                        {statusInfo?.status === 'updated' ? (
                          <div className="inline-flex flex-col items-center gap-0.5">
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-bold text-[10px]">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>{isKa ? 'განახლდა' : 'Updated'}</span>
                            </span>
                            {statusInfo.modelUsed && (
                              <span className="text-[9px] text-slate-400 font-mono">
                                {statusInfo.modelUsed}{statusInfo.grounded ? ' + Search' : ''}
                              </span>
                            )}
                          </div>
                        ) : statusInfo?.status === 'error' ? (
                          <div
                            className="inline-flex flex-col items-center gap-1 max-w-[280px]"
                            title={fullTooltip}
                          >
                            <button
                              type="button"
                              onClick={() => toggleExpandedError(prod.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300 hover:bg-red-200/80 dark:hover:bg-red-900/70 font-bold text-[10px] cursor-pointer transition-colors"
                            >
                              <AlertCircle className="w-3 h-3 shrink-0" />
                              <span>
                                {isKa ? 'შეცდომა' : 'Error'}
                                {statusInfo.httpStatus ? ` (HTTP ${statusInfo.httpStatus})` : ' (Network)'}
                              </span>
                              {isExpanded ? (
                                <ChevronUp className="w-3 h-3 shrink-0" />
                              ) : (
                                <ChevronDown className="w-3 h-3 shrink-0" />
                              )}
                            </button>
                            {statusInfo.message && (
                              <span
                                className={`text-[10px] leading-tight text-red-600 dark:text-red-400 break-words ${
                                  isExpanded ? '' : 'line-clamp-2'
                                }`}
                              >
                                <span className="font-mono font-semibold uppercase">
                                  {statusInfo.stage === 'save' ? 'Save' : 'Gen'}:
                                </span>{' '}
                                {statusInfo.message}
                              </span>
                            )}
                            {isExpanded && statusInfo.attempts && statusInfo.attempts.length > 0 && (
                              <div className="mt-1 w-full text-left p-2 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 text-[9px] font-mono text-red-800 dark:text-red-300 space-y-0.5 break-all">
                                {statusInfo.attempts.map((a, idx) => (
                                  <div key={idx}>{a}</div>
                                ))}
                              </div>
                            )}
                          </div>
                        ) : statusInfo?.status === 'generating' ? (
                          <div className="inline-flex flex-col items-center gap-0.5">
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 font-bold text-[10px] animate-pulse">
                              <Loader2 className="w-3 h-3 animate-spin" />
                              <span>{isKa ? 'გენერირდება...' : 'Generating'}</span>
                            </span>
                            {statusInfo.message && (
                              <span className="text-[9px] text-blue-600 dark:text-blue-400">{statusInfo.message}</span>
                            )}
                          </div>
                        ) : statusInfo?.status === 'saving' ? (
                          <div className="inline-flex flex-col items-center gap-0.5">
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-bold text-[10px] animate-pulse">
                              <Loader2 className="w-3 h-3 animate-spin" />
                              <span>{isKa ? 'ინახება D1-ში...' : 'Saving'}</span>
                            </span>
                            {statusInfo.message && (
                              <span className="text-[9px] text-indigo-600 dark:text-indigo-400">{statusInfo.message}</span>
                            )}
                          </div>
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
                    ? `არჩეულია ${targetCount} პროდუქტი (${concurrency}x რეჟიმი). განახლდება მხოლოდ description ველი.`
                    : `${targetCount} product${targetCount === 1 ? '' : 's'} queued (${concurrency}x mode). Only the description column will be updated.`}
                </p>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-800 dark:text-amber-300 space-y-1.5 leading-relaxed">
              <p className="font-bold flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>{isKa ? 'მკაცრი უსაფრთხოების გარანტია:' : 'Strict Database Safety Guaranteed:'}</span>
              </p>
              <ul className="list-disc list-inside space-y-1 pl-1 text-[11px]">
                <li>{isKa ? 'არ შეიცვლება ID, სათაური, ფასი, სურათები და კატეგორია.' : 'ID, slug, title, price, images, category & stock remain untouched.'}</li>
                <li>{isKa ? 'არცერთი ფაილი Cloudflare R2-ში არ იხსნება ან იცვლება.' : 'No R2 assets or search-indexed links are ever modified.'}</li>
                <li>{isKa ? 'გამოიყენება ვებ ძიების დადასტურებული სპეციფიკაციები.' : 'Grounded web research with automatic model fallback and strict per-item isolation.'}</li>
              </ul>
            </div>

            <div className="flex items-center justify-end space-x-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setIsConfirming(false);
                  setPendingTargetIds(null);
                }}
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
