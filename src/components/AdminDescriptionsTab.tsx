import React, { useState, useMemo, useRef, useEffect } from 'react';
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
  Copy,
  Hash,
  Youtube,
  Share2,
  KeyRound,
  RefreshCw,
  LogIn,
  X,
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

interface ViralTagsData {
  youtubeTags: string;
  socialHashtags: string;
  updatedAt?: string;
}

const VIRAL_TAGS_STORAGE_KEY = 'dbuy_admin_viral_tags_v1';

function loadSavedViralTags(): Record<string, ViralTagsData> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(VIRAL_TAGS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, ViralTagsData>;
    }
  } catch {
    // Ignore storage read errors
  }
  return {};
}

function saveViralTagsToStorage(map: Record<string, ViralTagsData>) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(VIRAL_TAGS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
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
  const combined =
    titleText && stripped && !stripped.startsWith(titleText)
      ? `${titleText} — ${stripped}`
      : titleText || stripped;
  return combined ? combined.slice(0, 320) : '';
}

async function parseApiResponsePayload(
  response: Response
): Promise<{ httpStatus: number; parsed: any; message: string; attempts?: string[] }> {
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
    parsed,
    message: String(candidateMsg),
    attempts,
  };
}

function isTransientGatewayStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504;
}

export const AdminDescriptionsTab: React.FC<AdminDescriptionsTabProps> = ({ isKa }) => {
  const {
    products,
    user,
    adminSecretSlug,
    updateAdminSecretSlug,
    refreshAuthSession,
    setIsAuthModalOpen,
    setActiveAuthTab,
    refreshServerStore,
    addToast,
  } = useStore();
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
  const [expandedDescIds, setExpandedDescIds] = useState<Set<string>>(new Set());
  const [generatingTagsId, setGeneratingTagsId] = useState<string | null>(null);
  const [previewOverrides, setPreviewOverrides] = useState<Record<string, string>>({});
  const [tagsMap, setTagsMap] = useState<Record<string, ViralTagsData>>(() => loadSavedViralTags());
  const [copiedTagKey, setCopiedTagKey] = useState<string | null>(null);
  const [completedCount, setCompletedCount] = useState(0);
  const [batchTotalCount, setBatchTotalCount] = useState(0);
  const cancelRequestedRef = useRef(false);
  const authAbortRef = useRef(false);

  // Re-authentication state when HTTP 401/403 occurs (preserves selectedIds & previews)
  const [authIssue, setAuthIssue] = useState<{ status: number; message: string } | null>(null);
  const [isRefreshingAuth, setIsRefreshingAuth] = useState(false);
  const [showSlugVerify, setShowSlugVerify] = useState(false);
  const [slugVerifyInput, setSlugVerifyInput] = useState(() => adminSecretSlug || '');
  const prevAuthSigRef = useRef(`${user?.email || ''}|${user?.sessionToken || ''}|${user?.isLoggedIn ? '1' : '0'}`);

  useEffect(() => {
    const nextSig = `${user?.email || ''}|${user?.sessionToken || ''}|${user?.isLoggedIn ? '1' : '0'}`;
    if (nextSig !== prevAuthSigRef.current) {
      prevAuthSigRef.current = nextSig;
      if (authIssue && user?.isLoggedIn && user?.sessionToken) {
        setAuthIssue(null);
        addToast(
          isKa
            ? 'ავტორიზაცია განახლდა — შეგიძლიათ გაიმეოროთ შეცდომები ან დაიწყოთ თავიდან.'
            : 'Admin session updated — your selected items & previews are preserved and ready to retry.',
          'success'
        );
      }
    }
  }, [user?.email, user?.sessionToken, user?.isLoggedIn, authIssue, isKa, addToast]);

  const handleRefreshSession = async () => {
    if (isRefreshingAuth) return;
    setIsRefreshingAuth(true);
    try {
      const ok = await refreshAuthSession();
      if (ok) {
        setAuthIssue(null);
        addToast(
          isKa
            ? 'სესია წარმატებით განახლდა! დააჭირეთ Retry Failed ან Generate.'
            : 'Session verified & refreshed! You can now retry without losing selections or previews.',
          'success'
        );
      } else {
        addToast(
          isKa
            ? 'აქტიური სერვერის სესია ვერ მოიძებნა — გთხოვთ შეხვიდეთ ადმინის Google ანგარიშით ან დაადასტუროთ Admin Slug.'
            : 'No active server session found — sign in with your admin Google account or verify your admin slug.',
          'warning'
        );
      }
    } finally {
      setIsRefreshingAuth(false);
    }
  };

  const handleOpenGoogleReauth = () => {
    setActiveAuthTab('login');
    setIsAuthModalOpen(true);
  };

  const handleVerifySlugSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = slugVerifyInput.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '');
    if (!trimmed || trimmed.length < 5) {
      addToast(
        isKa ? 'Admin slug უნდა შეიცავდეს მინიმუმ 5 სიმბოლოს' : 'Admin slug must be at least 5 characters',
        'warning'
      );
      return;
    }
    const updated = updateAdminSecretSlug(trimmed);
    if (updated) {
      setSlugVerifyInput(trimmed);
      setShowSlugVerify(false);
      setAuthIssue(null);
    }
  };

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

  const toggleExpandedDesc = (id: string) => {
    setExpandedDescIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const copyToClipboard = async (text: string, copyKey: string, label: string) => {
    if (!text.trim()) return;
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopiedTagKey(copyKey);
      addToast(isKa ? `${label} დაკოპირდა` : `${label} copied to clipboard`, 'success');
      setTimeout(() => {
        setCopiedTagKey((prev) => (prev === copyKey ? null : prev));
      }, 2000);
    } catch {
      addToast(isKa ? 'კოპირება ვერ მოხერხდა' : 'Failed to copy tags', 'error');
    }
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
          if (cancelRequestedRef.current) return res;
          continue;
        }
        return res;
      } catch (err) {
        if (attempt === 0 && !cancelRequestedRef.current) {
          setProgressMap((prev) => ({
            ...prev,
            [id]: {
              status: stage === 'generate' ? 'generating' : 'saving',
              stage,
              message: isKa ? 'ქსელის შეფერხება — ხელახალი ცდა...' : 'Network blip — retrying...',
            },
          }));
          await new Promise((r) => setTimeout(r, 1400));
          if (cancelRequestedRef.current) throw err;
          continue;
        }
        throw err;
      }
    }

    return lastResponse!;
  };

  // Generate Viral YouTube & Social Media Tags ONLY for a single row (never modifies D1 title or description)
  const handleGenerateTagsOnly = async (id: string) => {
    if (isProcessing || generatingTagsId) return;
    setGeneratingTagsId(id);
    try {
      const genResponse = await fetchWithTransientRetry(
        { productIds: [id], mode: 'generate' },
        'generate',
        id
      );
      const { httpStatus, parsed: genData, message, attempts } = await parseApiResponsePayload(genResponse);

      if (!genResponse.ok || !genData?.success) {
        if (httpStatus === 401 || httpStatus === 403) {
          setAuthIssue({
            status: httpStatus,
            message: message || 'Admin authentication required (sign in with admin Google account or verify admin slug)',
          });
        }
        addToast(
          `[HTTP ${httpStatus}] ${message || 'Failed to generate viral tags'}`,
          'error'
        );
        setProgressMap((prev) => ({
          ...prev,
          [id]: {
            status: 'error',
            stage: 'generate',
            httpStatus,
            message,
            attempts,
          },
        }));
        return;
      }

      const firstResult = Array.isArray(genData?.results) ? genData.results[0] : null;
      const generatedYoutubeTags =
        typeof genData?.youtubeTags === 'string'
          ? genData.youtubeTags.trim()
          : typeof firstResult?.youtubeTags === 'string'
          ? firstResult.youtubeTags.trim()
          : '';
      const generatedSocialHashtags =
        typeof genData?.socialHashtags === 'string'
          ? genData.socialHashtags.trim()
          : typeof firstResult?.socialHashtags === 'string'
          ? firstResult.socialHashtags.trim()
          : '';

      if (generatedYoutubeTags || generatedSocialHashtags) {
        setTagsMap((prev) => {
          const next: Record<string, ViralTagsData> = {
            ...prev,
            [id]: {
              youtubeTags: generatedYoutubeTags,
              socialHashtags: generatedSocialHashtags,
              updatedAt: new Date().toISOString(),
            },
          };
          saveViralTagsToStorage(next);
          return next;
        });
        addToast(
          isKa ? 'Viral ტეგები გენერირდა (D1 უცვლელია)' : 'Viral YouTube & Social tags generated (D1 untouched)',
          'success'
        );
      }
    } catch (err: any) {
      addToast(err?.message || 'Network error generating tags', 'error');
    } finally {
      setGeneratingTagsId(null);
    }
  };

  const processSingleProduct = async (id: string): Promise<'success' | 'error'> => {
    // Stage 1: Generating English-only description + Viral YouTube & Social tags
    setProgressMap((prev) => ({
      ...prev,
      [id]: {
        status: 'generating',
        stage: 'generate',
        message: isKa
          ? 'გენერირდება ინგლისური აღწერა & Viral ტეგები...'
          : 'Generating English description & viral tags...',
      },
    }));

    try {
      const genResponse = await fetchWithTransientRetry(
        { productIds: [id], mode: 'generate' },
        'generate',
        id
      );

      const genPayload = await parseApiResponsePayload(genResponse);

      if (!genResponse.ok) {
        if (genPayload.httpStatus === 401 || genPayload.httpStatus === 403) {
          authAbortRef.current = true;
          cancelRequestedRef.current = true;
          setAuthIssue({
            status: genPayload.httpStatus,
            message: genPayload.message,
          });
        }
        setProgressMap((prev) => ({
          ...prev,
          [id]: {
            status: 'error',
            stage: 'generate',
            httpStatus: genPayload.httpStatus,
            message: genPayload.message,
            attempts: genPayload.attempts,
          },
        }));
        return 'error';
      }

      const genData = genPayload.parsed;
      const firstResult = Array.isArray(genData?.results) ? genData.results[0] : null;
      const generatedDescription =
        typeof genData?.description === 'string'
          ? genData.description.trim()
          : typeof firstResult?.description === 'string'
          ? firstResult.description.trim()
          : '';
      const generatedYoutubeTags =
        typeof genData?.youtubeTags === 'string'
          ? genData.youtubeTags.trim()
          : typeof firstResult?.youtubeTags === 'string'
          ? firstResult.youtubeTags.trim()
          : '';
      const generatedSocialHashtags =
        typeof genData?.socialHashtags === 'string'
          ? genData.socialHashtags.trim()
          : typeof firstResult?.socialHashtags === 'string'
          ? firstResult.socialHashtags.trim()
          : '';

      if (!genData?.success || generatedDescription.length < 15) {
        const errStatus = Number(genData?.status || firstResult?.status || genPayload.httpStatus || 502);
        const errMsg =
          genData?.error ||
          (Array.isArray(genData?.errors) && genData.errors[0]) ||
          firstResult?.error ||
          (genData === null ? genPayload.message : 'AI returned an empty description');
        const attempts = Array.isArray(genData?.attempts)
          ? genData.attempts.map(String)
          : Array.isArray(firstResult?.attempts)
          ? firstResult.attempts.map(String)
          : genPayload.attempts;
        if (errStatus === 401 || errStatus === 403) {
          authAbortRef.current = true;
          cancelRequestedRef.current = true;
          setAuthIssue({
            status: errStatus,
            message: String(errMsg),
          });
        }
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

      // Stage 2: Saving (strictly UPDATE products SET description = ? WHERE id = ? ONLY — never writes tags to D1)
      setProgressMap((prev) => ({
        ...prev,
        [id]: {
          status: 'saving',
          stage: 'save',
          message: isKa ? 'ინახება D1 ბაზაში...' : 'Saving English description to D1...',
          modelUsed: genData?.modelUsed || firstResult?.modelUsed,
          grounded: genData?.grounded ?? firstResult?.grounded,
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

      const savePayload = await parseApiResponsePayload(saveResponse);

      if (!saveResponse.ok) {
        if (savePayload.httpStatus === 401 || savePayload.httpStatus === 403) {
          authAbortRef.current = true;
          cancelRequestedRef.current = true;
          setAuthIssue({
            status: savePayload.httpStatus,
            message: savePayload.message,
          });
        }
        setProgressMap((prev) => ({
          ...prev,
          [id]: {
            status: 'error',
            stage: 'save',
            httpStatus: savePayload.httpStatus,
            message: savePayload.message,
          },
        }));
        return 'error';
      }

      const saveData = savePayload.parsed;
      if (!saveData?.success) {
        const errStatus = Number(saveData?.status || savePayload.httpStatus || 500);
        const errMsg =
          saveData?.error ||
          (saveData === null ? savePayload.message : 'Failed to persist description to D1');
        if (errStatus === 401 || errStatus === 403) {
          authAbortRef.current = true;
          cancelRequestedRef.current = true;
          setAuthIssue({
            status: errStatus,
            message: String(errMsg),
          });
        }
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

      if (generatedYoutubeTags || generatedSocialHashtags) {
        setTagsMap((prev) => {
          const next: Record<string, ViralTagsData> = {
            ...prev,
            [id]: {
              youtubeTags: generatedYoutubeTags,
              socialHashtags: generatedSocialHashtags,
              updatedAt: new Date().toISOString(),
            },
          };
          saveViralTagsToStorage(next);
          return next;
        });
      }

      setProgressMap((prev) => ({
        ...prev,
        [id]: {
          status: 'updated',
          httpStatus: 200,
          message: isKa ? 'ინგლისური აღწერა განახლდა D1-ში' : 'English description saved to D1',
          modelUsed: genData?.modelUsed || firstResult?.modelUsed,
          grounded: genData?.grounded ?? firstResult?.grounded,
        },
      }));
      return 'success';
    } catch (err: any) {
      const errDetail = err?.name && err?.message ? `${err.name}: ${err.message}` : err?.message || 'Network request failed';
      setProgressMap((prev) => ({
        ...prev,
        [id]: {
          status: 'error',
          stage: 'generate',
          httpStatus: 0,
          message: errDetail,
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
    authAbortRef.current = false;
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
    const stoppedForAuth = authAbortRef.current;
    setIsProcessing(false);

    // Clear unstarted 'pending' placeholders if cancelled/stopped early so selectedIds & previews remain cleanly intact
    if (wasCancelled) {
      setProgressMap((prev) => {
        const next = { ...prev };
        for (const id of idsList) {
          if (next[id]?.status === 'pending') {
            delete next[id];
          }
        }
        return next;
      });
    }

    if (successCount > 0) {
      if (!stoppedForAuth) {
        setAuthIssue(null);
      }
      await refreshServerStore(true);
    }

    addToast(
      stoppedForAuth
        ? isKa
          ? 'ავტორიზაციის განახლებაა საჭირო (HTTP 401/403) — მონიშნული პროდუქტები და აღწერების პრევიუ შენახულია.'
          : 'Re-authentication required (HTTP 401/403) — selected items and description previews are preserved.'
        : wasCancelled
        ? isKa
          ? `შეჩერდა! განახლდა: ${successCount}, შეცდომა: ${failCount}`
          : `Batch stopped. Updated: ${successCount}, Failed: ${failCount}`
        : isKa
        ? `დასრულდა! წარმატებული: ${successCount}, წარუმატებელი: ${failCount}`
        : `Description update complete! Updated: ${successCount}, Failed: ${failCount}`,
      stoppedForAuth
        ? 'warning'
        : failCount === 0 && successCount > 0
        ? 'success'
        : successCount > 0
        ? 'warning'
        : 'error'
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
                {isKa
                  ? 'პროდუქტების აღწერების სტუდია (English Only & Viral Tags)'
                  : 'Admin Descriptions Studio (English Only & Viral Tags)'}
              </h2>
            </div>
            <p className="text-sm text-slate-300 max-w-2xl leading-relaxed">
              {isKa
                ? 'განაახლეთ მხოლოდ description ველი Cloudflare D1-ში მკაცრად ინგლისურ ენაზე (Google Gemini + Web Research) და მიიღეთ YouTube SEO & TikTok/Reels/Facebook Viral ტეგები თითოეული პროდუქტისთვის — ID, slug, სათაური, ფასი, სურათები და R2 სრულიად ხელუხლებელი რჩება.'
                : 'Safely update ONLY the description column in Cloudflare D1 with strict English-only, conversion-focused copy powered by Gemini & Google Search grounding, while generating ready-to-copy YouTube SEO & Social Viral Tags per product. Product titles, IDs, slugs, prices, images, categories, and R2 media stay 100% untouched.'}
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
              <option value={2}>{isKa ? '2x პარალელური (მაქს. 2)' : '2x Parallel (Max 2)'}</option>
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

      {/* Re-Authentication Action Banner (HTTP 401 / 403 without losing selections or description previews) */}
      {authIssue && (
        <div className="p-5 rounded-2xl bg-amber-50 dark:bg-amber-950/35 border border-amber-300 dark:border-amber-800 shadow-sm space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-400/30 shrink-0 mt-0.5">
                <KeyRound className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded-md bg-amber-200/80 dark:bg-amber-900 text-amber-900 dark:text-amber-200 font-mono text-[11px] font-black">
                    HTTP {authIssue.status}
                  </span>
                  <h3 className="text-sm font-black text-amber-950 dark:text-amber-100">
                    {isKa
                      ? 'საჭიროა ადმინისტრატორის სესიის განახლება / დადასტურება'
                      : 'Admin Re-Authentication Required'}
                  </h3>
                </div>
                <p className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                  {authIssue.message}
                </p>
                <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                  {isKa
                    ? `თქვენი ${selectedIds.size} მონიშნული პროდუქტი და არსებული აღწერების პრევიუ უსაფრთხოდ შენახულია. განაახლეთ სესია და დააჭირეთ Retry Failed.`
                    : `Your ${selectedIds.size} selected item${selectedIds.size === 1 ? '' : 's'} and all existing description previews are safely preserved. Refresh or re-sign in, then click Retry Failed.`}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setAuthIssue(null)}
              aria-label="Dismiss auth notice"
              className="p-1.5 rounded-lg text-amber-700 dark:text-amber-300 hover:bg-amber-200/50 dark:hover:bg-amber-900/50 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pl-0 sm:pl-12">
            <button
              type="button"
              disabled={isRefreshingAuth}
              onClick={handleRefreshSession}
              className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer inline-flex items-center gap-1.5"
            >
              {isRefreshingAuth ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>{isKa ? 'სესიის განახლება' : 'Refresh Session'}</span>
            </button>

            <button
              type="button"
              onClick={handleOpenGoogleReauth}
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold shadow-sm transition-colors cursor-pointer inline-flex items-center gap-1.5"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>{isKa ? 'Google-ით ხელახლა შესვლა' : 'Sign In with Google'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSlugVerifyInput(adminSecretSlug || '');
                setShowSlugVerify((prev) => !prev);
              }}
              className="px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 hover:bg-amber-100/60 dark:hover:bg-amber-900/40 text-amber-900 dark:text-amber-200 text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{isKa ? 'Admin Slug-ის დადასტურება' : 'Verify Admin Slug'}</span>
            </button>
          </div>

          {showSlugVerify && (
            <form onSubmit={handleVerifySlugSubmit} className="flex flex-wrap items-center gap-2 pl-0 sm:pl-12 pt-1">
              <input
                type="text"
                value={slugVerifyInput}
                onChange={(e) => setSlugVerifyInput(e.target.value)}
                placeholder={isKa ? 'შეიყვანეთ საიდუმლო Admin Slug...' : 'Enter configured secret admin slug...'}
                className="flex-1 min-w-[220px] max-w-sm px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-xs font-mono text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer transition-colors"
              >
                {isKa ? 'გააქტიურება' : 'Apply Slug'}
              </button>
            </form>
          )}
        </div>
      )}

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
            {allFilteredSelected ? (
              <CheckSquare className="w-3.5 h-3.5 text-blue-600" />
            ) : (
              <Square className="w-3.5 h-3.5 text-slate-400" />
            )}
            <span>
              {allFilteredSelected
                ? isKa
                  ? 'მონიშვნის მოხსნა'
                  : 'Deselect All'
                : isKa
                ? 'ყველას მონიშვნა'
                : 'Select All Filtered'}
            </span>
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
                  : `Processing English descriptions & viral tags (${completedCount} / ${batchTotalCount}, ${concurrency}x)...`}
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
                <th className="p-3.5">{isKa ? 'პროდუქტი (სათაური უცვლელია)' : 'Product & Image (Verbatim Title)'}</th>
                <th className="p-3.5">{isKa ? 'კატეგორია' : 'Category'}</th>
                <th className="p-3.5 min-w-[380px]">
                  {isKa ? 'აღწერა & Social / YouTube Viral ტეგები' : 'Description Preview & Social / YouTube Viral Tags'}
                </th>
                <th className="p-3.5 text-center min-w-[250px]">{isKa ? 'სტატუსი & დიაგნოსტიკა' : 'Status & Diagnostics'}</th>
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
                  const rowTags = tagsMap[prod.id];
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

                  const combinedTagsClipboard = rowTags
                    ? `YouTube SEO & Shorts Tags:\n${rowTags.youtubeTags}\n\nTikTok / Instagram Reels / Facebook Hashtags:\n${rowTags.socialHashtags}`
                    : '';

                  return (
                    <tr
                      key={prod.id}
                      className={`align-top transition-colors ${
                        isChecked ? 'bg-blue-50/50 dark:bg-blue-950/20' : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="p-3.5 text-center pt-4">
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

                      <td className="p-3.5 max-w-xl space-y-2.5">
                        <div className="space-y-1">
                          <p
                            className={`text-slate-700 dark:text-slate-300 text-[11px] leading-relaxed whitespace-pre-line ${
                              expandedDescIds.has(prod.id) ? '' : 'line-clamp-3'
                            }`}
                            title={displayedDescription}
                          >
                            {displayedDescription || (isKa ? '(აღწერა ცარიელია)' : '(No description yet)')}
                          </p>
                          <div className="flex flex-wrap items-center gap-2">
                            {displayedDescription && displayedDescription.length > 180 && (
                              <button
                                type="button"
                                onClick={() => toggleExpandedDesc(prod.id)}
                                className="text-[10px] font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                              >
                                {expandedDescIds.has(prod.id)
                                  ? isKa
                                    ? 'შეკეცვა'
                                    : 'Collapse'
                                  : isKa
                                  ? 'სრული ტექსტი'
                                  : 'Show full English description'}
                              </button>
                            )}
                            {!rowTags && (
                              <button
                                type="button"
                                disabled={isProcessing || generatingTagsId !== null}
                                onClick={() => handleGenerateTagsOnly(prod.id)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800/80 text-[10px] font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 disabled:opacity-50 cursor-pointer transition-colors"
                              >
                                {generatingTagsId === prod.id ? (
                                  <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                ) : (
                                  <Hash className="w-2.5 h-2.5" />
                                )}
                                <span>{isKa ? 'Viral ტეგების გენერაცია' : 'Generate Viral Tags Only'}</span>
                              </button>
                            )}
                          </div>
                        </div>

                        {rowTags && (rowTags.youtubeTags || rowTags.socialHashtags) && (
                          <div className="rounded-2xl border border-indigo-200/80 dark:border-indigo-900/70 bg-indigo-50/60 dark:bg-indigo-950/25 p-3 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 text-[11px] font-black text-indigo-900 dark:text-indigo-200">
                                <Hash className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                                <span>{isKa ? 'Social & YouTube Viral ტეგები' : 'Social & YouTube Viral Tags'}</span>
                              </div>

                              <div className="flex items-center gap-1.5">
                                {rowTags.youtubeTags && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      copyToClipboard(rowTags.youtubeTags, `${prod.id}:yt`, 'YouTube SEO & Shorts Tags')
                                    }
                                    className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-red-300 text-[10px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer transition-colors inline-flex items-center gap-1"
                                  >
                                    {copiedTagKey === `${prod.id}:yt` ? (
                                      <Check className="w-3 h-3 text-emerald-600" />
                                    ) : (
                                      <Youtube className="w-3 h-3 text-red-500" />
                                    )}
                                    <span>{copiedTagKey === `${prod.id}:yt` ? 'Copied' : 'YT'}</span>
                                  </button>
                                )}
                                {rowTags.socialHashtags && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      copyToClipboard(
                                        rowTags.socialHashtags,
                                        `${prod.id}:social`,
                                        'TikTok / Reels / FB Hashtags'
                                      )
                                    }
                                    className="px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-blue-300 text-[10px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer transition-colors inline-flex items-center gap-1"
                                  >
                                    {copiedTagKey === `${prod.id}:social` ? (
                                      <Check className="w-3 h-3 text-emerald-600" />
                                    ) : (
                                      <Share2 className="w-3 h-3 text-blue-500" />
                                    )}
                                    <span>{copiedTagKey === `${prod.id}:social` ? 'Copied' : 'Social'}</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    copyToClipboard(combinedTagsClipboard, `${prod.id}:all`, 'Social & YouTube Viral Tags')
                                  }
                                  className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[10px] font-black cursor-pointer transition-colors inline-flex items-center gap-1 shadow-sm"
                                >
                                  {copiedTagKey === `${prod.id}:all` ? (
                                    <>
                                      <Check className="w-3 h-3" />
                                      <span>{isKa ? 'დაკოპირდა!' : 'Copied!'}</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy className="w-3 h-3" />
                                      <span>{isKa ? 'ტეგების კოპირება' : 'Copy Tags'}</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            </div>

                            {rowTags.youtubeTags && (
                              <div className="space-y-0.5">
                                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                  YouTube SEO &amp; Shorts Tags
                                </p>
                                <p className="text-[11px] text-slate-800 dark:text-slate-200 leading-relaxed select-all break-words">
                                  {rowTags.youtubeTags}
                                </p>
                              </div>
                            )}

                            {rowTags.socialHashtags && (
                              <div className="space-y-0.5">
                                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                                  TikTok / Instagram Reels / Facebook Hashtags
                                </p>
                                <p className="text-[11px] text-indigo-800 dark:text-indigo-300 font-medium leading-relaxed select-all break-words">
                                  {rowTags.socialHashtags}
                                </p>
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="p-3.5 text-center align-middle">
                        {statusInfo?.status === 'updated' ? (
                          <div className="inline-flex flex-col items-center gap-1">
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-bold text-[10px]">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>{isKa ? 'განახლდა (EN)' : 'Updated'}</span>
                            </span>
                            {statusInfo.modelUsed && (
                              <span className="text-[9px] text-slate-500 dark:text-slate-400 font-mono">
                                {statusInfo.modelUsed}
                                {statusInfo.grounded ? ' + Search' : ''}
                              </span>
                            )}
                          </div>
                        ) : statusInfo?.status === 'error' ? (
                          <div
                            className="inline-flex flex-col items-center gap-1.5 max-w-[300px]"
                            title={fullTooltip}
                          >
                            <button
                              type="button"
                              onClick={() => toggleExpandedError(prod.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-100 dark:bg-red-950 text-red-700 dark:text-red-300 hover:bg-red-200/80 dark:hover:bg-red-900/70 font-bold text-[10px] cursor-pointer transition-colors"
                            >
                              <AlertCircle className="w-3 h-3 shrink-0" />
                              <span>
                                {isKa ? 'შეცდომა' : 'Error'} ·{' '}
                                {statusInfo.httpStatus ? `HTTP ${statusInfo.httpStatus}` : 'Network Error'}
                              </span>
                              {isExpanded ? (
                                <ChevronUp className="w-3 h-3 shrink-0" />
                              ) : (
                                <ChevronDown className="w-3 h-3 shrink-0" />
                              )}
                            </button>
                            {statusInfo.message && (
                              <span className="text-[10px] leading-snug text-red-700 dark:text-red-300 break-words text-left bg-red-50/80 dark:bg-red-950/40 px-2 py-1 rounded-lg border border-red-200/70 dark:border-red-900/60 w-full">
                                <span className="font-mono font-bold uppercase">
                                  [{statusInfo.stage === 'save' ? 'Save' : 'Gemini'}
                                  {statusInfo.httpStatus ? ` · HTTP ${statusInfo.httpStatus}` : ''}]:
                                </span>{' '}
                                {statusInfo.message}
                              </span>
                            )}
                            {isExpanded && statusInfo.attempts && statusInfo.attempts.length > 0 && (
                              <div className="mt-0.5 w-full text-left p-2 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 text-[9px] font-mono text-red-800 dark:text-red-300 space-y-0.5 break-all">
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
                  {isKa ? 'დადასტურება: ინგლისური აღწერების განახლება' : 'Confirm English-Only Description Update'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isKa
                    ? `არჩეულია ${targetCount} პროდუქტი (${concurrency}x რეჟიმი). განახლდება მხოლოდ description ველი ინგლისურად.`
                    : `${targetCount} product${targetCount === 1 ? '' : 's'} queued (${concurrency}x mode). Generates English-only descriptions + Viral Tags.`}
                </p>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-800 dark:text-amber-300 space-y-1.5 leading-relaxed">
              <p className="font-bold flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>{isKa ? 'მკაცრი უსაფრთხოების გარანტია:' : 'Strict Database Safety Guaranteed:'}</span>
              </p>
              <ul className="list-disc list-inside space-y-1 pl-1 text-[11px]">
                <li>
                  {isKa
                    ? 'მხოლოდ ინგლისური description (UPDATE products SET description = ? WHERE id = ?).'
                    : 'Runs strictly scoped UPDATE products SET description = ? WHERE id = ? (English-only enforced).'}
                </li>
                <li>
                  {isKa
                    ? 'ID, slug, სათაური, ფასი, სურათები, კატეგორია და R2 სრულიად ხელუხლებელია.'
                    : 'ID, slug, verbatim title, price, images, category, users, analytics & R2 remain 100% untouched.'}
                </li>
                <li>
                  {isKa
                    ? 'YouTube და Social Viral ტეგები გამოჩნდება სტუდიაში კოპირებისთვის და არ ჩაიწერება სათაურში ან აღწერაში.'
                    : 'Viral YouTube & Social tags display per row for 1-click copy without altering title or description.'}
                </li>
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
