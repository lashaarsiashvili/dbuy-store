import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Calendar,
  Check,
  Copy,
  Crown,
  ExternalLink,
  Eye,
  Image as ImageIcon,
  Layout,
  Link2,
  Loader2,
  Monitor,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Save,
  Search,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { Product } from '../types';
import {
  CAMPAIGN_PROMPT_MODES,
  COMPOSITION_STYLES,
  COVER_ASPECT_RATIOS,
  COVER_PALETTES,
  CampaignPromptMode,
  CampaignStatus,
  CollageCardLayout,
  CollageLayoutStyle,
  CoverAspectRatio,
  CoverPaletteId,
  HomepageCollage,
  buildCampaignCoverPrompt,
  computeBundlePricing,
  getCampaignProductHref,
  getPaletteOption,
  getProductPricing,
  getProductTitle,
  getRealProductImage,
  getStyleLabel,
  normalizeCampaignRecord,
  normalizeCollageStyle,
  resolveCampaignProduct,
  resolveEffectivePromptMode,
  safeFetchJson,
  sanitizeSafeImageUrl,
} from '../utils/collageTypes';
import { CollageCompositionCanvas } from './CollageCompositionCanvas';

const MAX_SELECTED_PRODUCTS = 6;
const MIN_SELECTED_PRODUCTS = 2;

function toLocalDatetimeInput(isoString: string): string {
  if (!isoString) return '';
  const ts = Date.parse(isoString);
  if (!Number.isFinite(ts)) return '';
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export const AdminCollageGenerator: React.FC = () => {
  const { products, addToast, adminSecretSlug, user } = useStore();
  const editorRef = useRef<HTMLDivElement | null>(null);
  const coverFileInputRef = useRef<HTMLInputElement | null>(null);

  // Campaign list state
  const [campaigns, setCampaigns] = useState<HomepageCollage[]>([]);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [busyCampaignId, setBusyCampaignId] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  // Active editor fields
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [status, setStatus] = useState<CampaignStatus>('active');
  const [displayOrder, setDisplayOrder] = useState<number>(0);
  const [layoutStyle, setLayoutStyle] = useState<CollageLayoutStyle>('hero-pedestal');
  const [coverPalette, setCoverPalette] = useState<CoverPaletteId>('crimson-navy');
  const [promoCode, setPromoCode] = useState('DBUY10');
  const [endsAtInput, setEndsAtInput] = useState('');
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [productSearch, setProductSearch] = useState('');
  const [previewMode, setPreviewMode] = useState<'desktop' | 'mobile'>('desktop');

  // Editable copy & cards
  const [heroTitle, setHeroTitle] = useState('');
  const [heroSubtitle, setHeroSubtitle] = useState('');
  const [promoBadge, setPromoBadge] = useState('');
  const [promoTitle, setPromoTitle] = useState('');
  const [spotlightTitle, setSpotlightTitle] = useState('');
  const [ctaText, setCtaText] = useState('Shop All Deals');
  const [cards, setCards] = useState<CollageCardLayout[]>([]);
  const [hasAiDraft, setHasAiDraft] = useState(false);

  // Cover Image Generator state (per campaign)
  const [coverImageUrl, setCoverImageUrl] = useState('');
  const [coverUrlDraft, setCoverUrlDraft] = useState('');
  const [coverAspectRatio, setCoverAspectRatio] = useState<CoverAspectRatio>('16:9');
  const [coverPromptMode, setCoverPromptMode] = useState<CampaignPromptMode>('auto');
  const [coverCustomPrompt, setCoverCustomPrompt] = useState('');
  const [masterPromptOverride, setMasterPromptOverride] = useState('');
  const [showCompiledPrompt, setShowCompiledPrompt] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [lastRefImagesUsed, setLastRefImagesUsed] = useState<number | null>(null);
  const [generatedCoverPreview, setGeneratedCoverPreview] = useState('');
  const [isGeneratingCover, setIsGeneratingCover] = useState(false);
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const [coverError, setCoverError] = useState<string | null>(null);

  // Global editor status
  const [isGeneratingCopy, setIsGeneratingCopy] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const buildAuthHeaders = useCallback(
    (includeJsonContentType = true): Record<string, string> => {
      const headers: Record<string, string> = {
        'X-Requested-With': 'XMLHttpRequest',
      };
      if (includeJsonContentType) {
        headers['Content-Type'] = 'application/json';
      }
      const storedSlug =
        typeof localStorage !== 'undefined'
          ? localStorage.getItem('dbuy_admin_secret_slug') || ''
          : '';
      const slug = (adminSecretSlug || storedSlug).trim();
      if (slug) {
        headers['X-Admin-Slug'] = slug;
      }
      const token =
        user?.sessionToken ||
        (typeof localStorage !== 'undefined'
          ? localStorage.getItem('dbuy_session_token') || ''
          : '');
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
      return headers;
    },
    [adminSecretSlug, user?.sessionToken]
  );

  const syncCampaignList = useCallback((rawList: unknown): HomepageCollage[] => {
    const normalized = Array.isArray(rawList)
      ? rawList.map(normalizeCampaignRecord).sort((a, b) => {
          const orderDiff = (a.displayOrder ?? 0) - (b.displayOrder ?? 0);
          if (orderDiff !== 0) return orderDiff;
          return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
        })
      : [];
    setCampaigns(normalized);
    return normalized;
  }, []);

  const loadCampaigns = useCallback(async () => {
    setIsLoadingList(true);
    const result = await safeFetchJson<{
      success: boolean;
      collages?: HomepageCollage[];
      error?: string;
    }>('/api/collages', {
      method: 'GET',
      credentials: 'include',
      headers: buildAuthHeaders(false),
    });

    if (!result.ok) {
      setErrorBanner(result.error || 'Could not load saved campaigns.');
      setIsLoadingList(false);
      return;
    }

    syncCampaignList(result.data?.collages);
    setIsLoadingList(false);
  }, [buildAuthHeaders, syncCampaignList]);

  useEffect(() => {
    loadCampaigns();
  }, [loadCampaigns]);

  // Seed default selection once for a brand-new draft if catalog is available
  useEffect(() => {
    if (!editingId && selectedProductIds.length === 0 && products.length >= 2) {
      const defaults = products
        .filter((p) => p && p.id && getRealProductImage(p))
        .slice(0, 4)
        .map((p) => String(p.id));
      if (defaults.length >= 2) {
        setSelectedProductIds(defaults);
      }
    }
  }, [editingId, products, selectedProductIds.length]);

  const selectedProducts = useMemo(
    () =>
      selectedProductIds
        .map((id) => resolveCampaignProduct(id, products)?.product)
        .filter((p): p is Product => Boolean(p)),
    [selectedProductIds, products]
  );

  const filteredCatalog = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (!p?.id) return false;
      if (!q) return true;
      const t = getProductTitle(p).toLowerCase();
      const cat = String(p.category || '').toLowerCase();
      return t.includes(q) || cat.includes(q);
    });
  }, [products, productSearch]);

  const bundleStats = useMemo(
    () => computeBundlePricing(selectedProducts),
    [selectedProducts]
  );

  const activeCount = useMemo(
    () => campaigns.filter((c) => c.status === 'active').length,
    [campaigns]
  );
  const pausedCount = useMemo(
    () => campaigns.filter((c) => c.status === 'paused').length,
    [campaigns]
  );
  const draftCount = useMemo(
    () => campaigns.filter((c) => c.status === 'draft').length,
    [campaigns]
  );

  const handleStartNewCampaign = () => {
    const nextOrder = campaigns.reduce(
      (max, c) => Math.max(max, (c.displayOrder ?? 0) + 1),
      0
    );
    setEditingId(null);
    setTitle('');
    setStatus('active');
    setDisplayOrder(nextOrder);
    setLayoutStyle('hero-pedestal');
    setCoverPalette('crimson-navy');
    setPromoCode('DBUY10');
    setEndsAtInput('');
    setHeroTitle('');
    setHeroSubtitle('');
    setPromoBadge('');
    setPromoTitle('');
    setSpotlightTitle('');
    setCtaText('Shop All Deals');
    setCards([]);
    setCoverImageUrl('');
    setCoverUrlDraft('');
    setCoverAspectRatio('16:9');
    setCoverPromptMode('auto');
    setCoverCustomPrompt('');
    setMasterPromptOverride('');
    setLastRefImagesUsed(null);
    setGeneratedCoverPreview('');
    setCoverError(null);
    setHasAiDraft(false);
    setErrorBanner(null);

    const defaults = products
      .filter((p) => p && p.id && getRealProductImage(p))
      .slice(0, 4)
      .map((p) => String(p.id));
    setSelectedProductIds(defaults.length >= 2 ? defaults : []);
    editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    addToast('Ready to create a new independent campaign.', 'info');
  };

  const handleLoadIntoEditor = (campaign: HomepageCollage) => {
    const c = normalizeCampaignRecord(campaign);
    setEditingId(c.id);
    setTitle(c.title || '');
    setStatus(c.status);
    setDisplayOrder(c.displayOrder ?? 0);
    setLayoutStyle(normalizeCollageStyle(c.layoutType || c.layoutStyle));
    setCoverPalette(c.coverPalette);
    setPromoCode(c.promoCode || 'DBUY10');
    setEndsAtInput(toLocalDatetimeInput(c.endsAt));
    setHeroTitle(c.headline || c.heroTitle || '');
    setHeroSubtitle(c.subheadline || c.heroSubtitle || '');
    setPromoBadge(c.badgeText || c.promoBadge || '');
    setPromoTitle(c.promoTitle || '');
    setSpotlightTitle(c.spotlightTitle || '');
    setCtaText(c.ctaText || 'Shop All Deals');
    setCards(Array.isArray(c.cards) ? c.cards : []);
    setCoverImageUrl(c.coverImageUrl || '');
    setCoverUrlDraft(c.coverImageUrl || '');
    setCoverAspectRatio(c.coverAspectRatio);
    setCoverPromptMode('auto');
    setMasterPromptOverride('');
    setLastRefImagesUsed(null);
    setGeneratedCoverPreview('');
    setCoverError(null);
    if (Array.isArray(c.selectedProductIds) && c.selectedProductIds.length > 0) {
      const matched = c.selectedProductIds
        .map((id) => resolveCampaignProduct(id, products)?.id)
        .filter((id): id is string => Boolean(id));
      setSelectedProductIds(matched);
    }
    setHasAiDraft(true);
    setErrorBanner(null);
    editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    addToast(`Editing "${c.title || c.headline}"`, 'info');
  };

  const handleToggleProduct = (id: string) => {
    setErrorBanner(null);
    setSelectedProductIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((item) => item !== id);
      }
      if (prev.length >= MAX_SELECTED_PRODUCTS) {
        addToast(`Maximum ${MAX_SELECTED_PRODUCTS} products per campaign.`, 'info');
        return prev;
      }
      return [...prev, id];
    });
  };

  const handlePromoteHero = (id: string) => {
    setSelectedProductIds((prev) => {
      if (!prev.includes(id)) return prev;
      return [id, ...prev.filter((item) => item !== id)];
    });
    setCards((prev) => {
      if (!prev.length) return prev;
      const target = prev.find((c) => c.productId === id);
      if (!target) return prev;
      const rest = prev
        .filter((c) => c.productId !== id)
        .map((c) => ({ ...c, role: 'companion' as const }));
      return [{ ...target, role: 'hero' as const }, ...rest];
    });
  };

  const handleGenerateCopy = async () => {
    setErrorBanner(null);
    if (selectedProducts.length < MIN_SELECTED_PRODUCTS) {
      const msg = `Select at least ${MIN_SELECTED_PRODUCTS} real catalog products before generating copy.`;
      setErrorBanner(msg);
      addToast(msg, 'error');
      return;
    }

    setIsGeneratingCopy(true);
    const result = await safeFetchJson<{
      success: boolean;
      generated?: {
        heroTitle?: string;
        heroSubtitle?: string;
        promoBadge?: string;
        promoTitle?: string;
        spotlightTitle?: string;
        ctaText?: string;
        promoCode?: string;
        layoutStyle?: CollageLayoutStyle;
        cards?: CollageCardLayout[];
      };
      error?: string;
    }>('/api/ai/generate-collage', {
      method: 'POST',
      credentials: 'include',
      headers: buildAuthHeaders(),
      body: JSON.stringify({
        layoutStyle,
        campaignGoal: title.trim() || heroTitle.trim() || 'Featured multi-product value showcase',
        promoCode: promoCode.trim().toUpperCase() || 'DBUY10',
        selectedProducts: selectedProducts.map((p) => {
          const pricing = getProductPricing(p);
          return {
            id: String(p.id),
            title: getProductTitle(p),
            category: p.category || '',
            price: pricing.price,
            originalPrice: pricing.originalPrice,
          };
        }),
      }),
    });

    setIsGeneratingCopy(false);

    if (!result.ok || !result.data?.success || !result.data.generated) {
      const msg =
        result.error ||
        result.data?.error ||
        `HTTP ${result.status || 0}: AI copy generation failed.`;
      setErrorBanner(msg);
      addToast(msg, 'error');
      return;
    }

    const gen = result.data.generated;
    setHeroTitle(gen.heroTitle || '');
    setHeroSubtitle(gen.heroSubtitle || '');
    setPromoBadge(gen.promoBadge || 'Featured Selection');
    setPromoTitle(gen.promoTitle || '');
    setSpotlightTitle(gen.spotlightTitle || 'Featured Lineup');
    setCtaText(gen.ctaText || 'Shop All Deals');
    setCards(Array.isArray(gen.cards) ? gen.cards : []);
    if (gen.layoutStyle) setLayoutStyle(normalizeCollageStyle(gen.layoutStyle));
    setHasAiDraft(true);
    addToast('Campaign copy and product layout generated.', 'success');
  };

  const compiledPromptInfo = useMemo(
    () =>
      buildCampaignCoverPrompt({
        promptMode: coverPromptMode,
        layoutStyle,
        palette: coverPalette,
        aspectRatio: coverAspectRatio,
        title: title.trim() || heroTitle.trim() || 'Featured Tech Campaign',
        headline: heroTitle.trim(),
        subheadline: heroSubtitle.trim(),
        customPrompt: coverCustomPrompt.trim(),
        selectedProducts: selectedProducts.map((p) => ({
          title: getProductTitle(p),
          category: p.category || '',
        })),
      }),
    [
      coverPromptMode,
      layoutStyle,
      coverPalette,
      coverAspectRatio,
      title,
      heroTitle,
      heroSubtitle,
      coverCustomPrompt,
      selectedProducts,
    ]
  );

  const effectivePromptMode = resolveEffectivePromptMode(coverPromptMode, layoutStyle);
  const attachedRefProducts = useMemo(
    () => selectedProducts.filter((p) => Boolean(getRealProductImage(p))).slice(0, 4),
    [selectedProducts]
  );

  const handleCopyCompiledPrompt = async () => {
    const textToCopy = masterPromptOverride.trim() || compiledPromptInfo.prompt;
    try {
      await navigator.clipboard?.writeText(textToCopy);
      setCopiedPrompt(true);
      addToast('Campaign prompt copied to clipboard.', 'success');
      setTimeout(() => setCopiedPrompt(false), 1800);
    } catch {
      setCopiedPrompt(false);
    }
  };

  const handleGenerateCoverImage = async () => {
    setCoverError(null);
    setIsGeneratingCover(true);

    const result = await safeFetchJson<{
      success: boolean;
      url?: string;
      key?: string;
      referenceImagesUsed?: number;
      promptMode?: string;
      error?: string;
    }>('/api/ai/generate-campaign-cover', {
      method: 'POST',
      credentials: 'include',
      headers: buildAuthHeaders(),
      body: JSON.stringify({
        campaignId: editingId || `campaign_${Date.now()}`,
        title: title.trim() || heroTitle.trim() || 'Featured Tech Campaign',
        headline: heroTitle.trim(),
        subheadline: heroSubtitle.trim(),
        layoutType: layoutStyle,
        promptMode: coverPromptMode,
        palette: coverPalette,
        aspectRatio: coverAspectRatio,
        customPrompt: coverCustomPrompt.trim(),
        masterPromptOverride: masterPromptOverride.trim(),
        selectedProducts: selectedProducts.map((p) => ({
          title: getProductTitle(p),
          category: p.category || '',
          imageUrl: getRealProductImage(p),
        })),
      }),
    });

    setIsGeneratingCover(false);

    if (!result.ok || !result.data?.success || !result.data.url) {
      const msg =
        result.error ||
        result.data?.error ||
        `HTTP ${result.status || 0}: Cover image generation failed.`;
      setCoverError(msg);
      addToast(msg, 'error');
      return;
    }

    const safeUrl = sanitizeSafeImageUrl(result.data.url);
    if (!safeUrl) {
      const msg = 'Server returned an invalid cover image URL.';
      setCoverError(msg);
      addToast(msg, 'error');
      return;
    }

    const refCount =
      typeof result.data.referenceImagesUsed === 'number'
        ? result.data.referenceImagesUsed
        : null;
    setLastRefImagesUsed(refCount);
    setGeneratedCoverPreview(safeUrl);
    addToast(
      refCount && refCount > 0
        ? `Cover image generated using ${refCount} real product reference photo(s). Click "Use as Campaign Cover" to apply.`
        : 'Cover image generated. Preview it and click "Use as Campaign Cover".',
      'success'
    );
  };

  const handleApplyGeneratedCover = () => {
    if (!generatedCoverPreview) return;
    setCoverImageUrl(generatedCoverPreview);
    setCoverUrlDraft(generatedCoverPreview);
    setCoverError(null);
    addToast('Applied cover image to this campaign. Save the campaign to persist it.', 'success');
  };

  const handleApplyCoverUrl = () => {
    const trimmed = coverUrlDraft.trim();
    if (!trimmed) {
      setCoverImageUrl('');
      setCoverError(null);
      return;
    }
    const safe = sanitizeSafeImageUrl(trimmed);
    if (!safe) {
      setCoverError('Enter a valid https:// URL or relative /uploads/ or /api/images/ path.');
      return;
    }
    setCoverImageUrl(safe);
    setCoverError(null);
    addToast('Custom cover image URL applied.', 'success');
  };

  const handleUploadCoverFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCoverError(null);

    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type.toLowerCase())) {
      setCoverError('Only PNG, JPG, and WebP images are supported.');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setCoverError('Cover image must be 8 MB or smaller.');
      return;
    }

    setIsUploadingCover(true);
    let base64Data = '';
    try {
      base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read image file.'));
        reader.readAsDataURL(file);
      });
    } catch (readErr: any) {
      setIsUploadingCover(false);
      setCoverError(readErr?.message || 'Could not read image file.');
      return;
    }

    const result = await safeFetchJson<{
      success: boolean;
      url?: string;
      error?: string;
    }>('/api/collages/upload-cover', {
      method: 'POST',
      credentials: 'include',
      headers: buildAuthHeaders(),
      body: JSON.stringify({
        campaignId: editingId || `campaign_${Date.now()}`,
        mimeType: file.type,
        base64Data,
      }),
    });

    setIsUploadingCover(false);

    if (!result.ok || !result.data?.success || !result.data.url) {
      const msg = result.error || result.data?.error || 'Failed to upload cover image.';
      setCoverError(msg);
      addToast(msg, 'error');
      return;
    }

    const safeUrl = sanitizeSafeImageUrl(result.data.url);
    if (safeUrl) {
      setCoverImageUrl(safeUrl);
      setCoverUrlDraft(safeUrl);
      setGeneratedCoverPreview(safeUrl);
      addToast('Cover image uploaded under campaigns/covers/.', 'success');
    }
  };

  const handleSaveCampaign = async (overrideStatus?: CampaignStatus) => {
    setErrorBanner(null);
    if (selectedProducts.length < MIN_SELECTED_PRODUCTS) {
      const msg = `Select at least ${MIN_SELECTED_PRODUCTS} real catalog products before saving.`;
      setErrorBanner(msg);
      addToast(msg, 'error');
      return;
    }

    const finalStatus = overrideStatus || status;
    const resolvedHeadline =
      heroTitle.trim() ||
      (selectedProducts.length > 0
        ? `Featured ${selectedProducts.length}-Piece Tech Lineup`
        : 'Featured Selection');
    const resolvedSubheadline =
      heroSubtitle.trim() ||
      'Curated directly from our catalog with tracked global shipping.';
    const resolvedTitle = title.trim() || resolvedHeadline;
    const newId =
      editingId ||
      `campaign_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    const parsedEndsAt = endsAtInput
      ? (() => {
          const ts = Date.parse(endsAtInput);
          return Number.isFinite(ts) ? new Date(ts).toISOString() : '';
        })()
      : '';

    const payload: Partial<HomepageCollage> = {
      id: newId,
      title: resolvedTitle,
      status: finalStatus,
      displayOrder,
      display_order: displayOrder,
      layoutType: layoutStyle,
      layout_type: layoutStyle,
      layoutStyle,
      coverImageUrl: sanitizeSafeImageUrl(coverImageUrl),
      cover_image_url: sanitizeSafeImageUrl(coverImageUrl),
      coverAspectRatio,
      cover_aspect_ratio: coverAspectRatio,
      coverPalette,
      cover_palette: coverPalette,
      headline: resolvedHeadline,
      heroTitle: resolvedHeadline,
      subheadline: resolvedSubheadline,
      heroSubtitle: resolvedSubheadline,
      badgeText: promoBadge.trim() || 'Featured Selection',
      promoBadge: promoBadge.trim() || 'Featured Selection',
      promoTitle:
        promoTitle.trim() ||
        `Apply ${(promoCode || 'DBUY10').toUpperCase()} at checkout for instant savings`,
      promoCode: (promoCode || 'DBUY10').trim().toUpperCase(),
      ctaText: ctaText.trim() || 'Shop All Deals',
      spotlightTitle: spotlightTitle.trim() || 'Curated Highlights',
      cards:
        cards.length > 0
          ? cards.filter((c) => selectedProductIds.includes(c.productId))
          : selectedProducts.map((p, idx) => {
              const pricing = getProductPricing(p);
              return {
                productId: String(p.id),
                role:
                  idx === 0
                    ? 'hero'
                    : layoutStyle === 'spotlight-grid'
                    ? 'tile'
                    : 'companion',
                cardTitle: getProductTitle(p).slice(0, 60),
                cardSubtitle: String(p.category || ''),
                badgeText:
                  pricing.discountPercent > 0 ? `-${pricing.discountPercent}%` : '',
                ctaText: 'View Deal',
                x: idx === 0 ? 50 : Math.min(84, 18 + idx * 16),
                y: idx === 0 ? 52 : 44,
                scale: idx === 0 ? 1.08 : 0.86,
                rotation: 0,
                zIndex: idx === 0 ? 6 : 3,
              };
            }),
      selectedProductIds,
      selected_product_ids: selectedProductIds,
      themeAccent: coverPalette,
      endsAt: parsedEndsAt,
      ends_at: parsedEndsAt,
      isActive: finalStatus === 'active',
      is_active: finalStatus === 'active',
    };

    setIsSaving(true);
    const result = await safeFetchJson<{
      success: boolean;
      collages?: HomepageCollage[];
      error?: string;
    }>('/api/collages', {
      method: 'POST',
      credentials: 'include',
      headers: buildAuthHeaders(),
      body: JSON.stringify(payload),
    });
    setIsSaving(false);

    if (!result.ok || !result.data?.success) {
      const msg = result.error || result.data?.error || 'Failed to save campaign.';
      setErrorBanner(msg);
      addToast(msg, 'error');
      return;
    }

    syncCampaignList(result.data.collages);
    setEditingId(newId);
    setStatus(finalStatus);
    addToast(
      finalStatus === 'active'
        ? `Campaign "${resolvedTitle}" saved and live alongside other active campaigns.`
        : `Campaign "${resolvedTitle}" saved as ${finalStatus}.`,
      'success'
    );
  };

  const handleSetCampaignStatus = async (id: string, nextStatus: CampaignStatus) => {
    setErrorBanner(null);
    setBusyCampaignId(id);
    const result = await safeFetchJson<{
      success: boolean;
      collages?: HomepageCollage[];
      error?: string;
    }>('/api/collages/status', {
      method: 'POST',
      credentials: 'include',
      headers: buildAuthHeaders(),
      body: JSON.stringify({ id, status: nextStatus }),
    });
    setBusyCampaignId(null);

    if (!result.ok || !result.data?.success) {
      const msg = result.error || result.data?.error || 'Failed to update campaign status.';
      setErrorBanner(msg);
      addToast(msg, 'error');
      return;
    }

    syncCampaignList(result.data.collages);
    if (editingId === id) setStatus(nextStatus);
    addToast(
      nextStatus === 'active'
        ? 'Campaign activated on homepage.'
        : nextStatus === 'paused'
        ? 'Campaign paused.'
        : 'Campaign moved to draft.',
      'success'
    );
  };

  const handleDuplicateCampaign = async (id: string) => {
    setErrorBanner(null);
    setBusyCampaignId(id);
    const result = await safeFetchJson<{
      success: boolean;
      campaign?: HomepageCollage;
      collages?: HomepageCollage[];
      error?: string;
    }>('/api/collages/duplicate', {
      method: 'POST',
      credentials: 'include',
      headers: buildAuthHeaders(),
      body: JSON.stringify({ id }),
    });
    setBusyCampaignId(null);

    if (!result.ok || !result.data?.success) {
      const msg = result.error || result.data?.error || 'Failed to duplicate campaign.';
      setErrorBanner(msg);
      addToast(msg, 'error');
      return;
    }

    syncCampaignList(result.data.collages);
    addToast('Campaign duplicated as a new draft.', 'success');
  };

  const handleMoveOrder = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= campaigns.length) return;
    const reordered = [...campaigns];
    const [item] = reordered.splice(index, 1);
    reordered.splice(target, 0, item);
    const orderedIds = reordered.map((c) => c.id);

    setCampaigns(reordered.map((c, idx) => ({ ...c, displayOrder: idx, display_order: idx })));

    const result = await safeFetchJson<{
      success: boolean;
      collages?: HomepageCollage[];
      error?: string;
    }>('/api/collages/reorder', {
      method: 'POST',
      credentials: 'include',
      headers: buildAuthHeaders(),
      body: JSON.stringify({ orderedIds }),
    });

    if (!result.ok || !result.data?.success) {
      setErrorBanner(result.error || result.data?.error || 'Failed to reorder campaigns.');
      await loadCampaigns();
      return;
    }

    syncCampaignList(result.data.collages);
    if (editingId) {
      const updated = orderedIds.indexOf(editingId);
      if (updated >= 0) setDisplayOrder(updated);
    }
    addToast('Campaign display order updated.', 'success');
  };

  const handleDeleteCampaign = async (id: string) => {
    setErrorBanner(null);
    setBusyCampaignId(id);
    const result = await safeFetchJson<{
      success: boolean;
      collages?: HomepageCollage[];
      error?: string;
    }>('/api/collages/delete', {
      method: 'POST',
      credentials: 'include',
      headers: buildAuthHeaders(),
      body: JSON.stringify({ id }),
    });
    setBusyCampaignId(null);
    setPendingDeleteId(null);

    if (!result.ok || !result.data?.success) {
      const msg = result.error || result.data?.error || 'Failed to delete campaign.';
      setErrorBanner(msg);
      addToast(msg, 'error');
      return;
    }

    syncCampaignList(result.data.collages);
    if (editingId === id) {
      setEditingId(null);
    }
    addToast('Campaign deleted.', 'info');
  };

  const effectiveHeroTitle =
    heroTitle.trim() ||
    (selectedProducts.length > 0
      ? `Featured ${selectedProducts.length}-Item Setup`
      : 'Curated Product Showcase');
  const effectiveHeroSubtitle =
    heroSubtitle.trim() ||
    'Selected directly from our catalog with tracked global shipping.';

  const endsAtIsoForPreview = useMemo(() => {
    if (!endsAtInput) return '';
    const ts = Date.parse(endsAtInput);
    return Number.isFinite(ts) ? new Date(ts).toISOString() : '';
  }, [endsAtInput]);

  return (
    <div className="space-y-6">
      {/* Studio Header */}
      <div className="bg-[#0e131f] border border-slate-800 p-6 rounded-2xl flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              Multi-Campaign Banner & Collage Manager
            </h2>
            <span className="text-xs text-slate-400">
              {activeCount} active · {pausedCount} paused · {draftCount} draft · Read-only catalog
            </span>
          </div>
          <p className="text-sm text-slate-400">
            Run multiple promotional campaigns simultaneously on the homepage with verified product links and AI-generated cover art.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleStartNewCampaign}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-xs sm:text-sm font-bold text-cyan-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Create New Campaign</span>
          </button>
          <button
            type="button"
            onClick={() => handleSaveCampaign()}
            disabled={isSaving || selectedProducts.length < MIN_SELECTED_PRODUCTS}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-700 bg-[#131926] hover:bg-slate-800 disabled:opacity-50 text-xs sm:text-sm font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{editingId ? 'Save Changes' : 'Save Campaign'}</span>
          </button>
          <button
            type="button"
            onClick={() => handleSaveCampaign('active')}
            disabled={isSaving || selectedProducts.length < MIN_SELECTED_PRODUCTS}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#C81E2B] hover:bg-[#A21226] disabled:opacity-50 text-white rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer whitespace-nowrap"
          >
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            <span>Save & Publish Active</span>
          </button>
        </div>
      </div>

      {/* Explicit Error Surface */}
      {errorBanner && (
        <div
          role="alert"
          className="flex items-start justify-between gap-3 rounded-xl border border-red-500/40 bg-red-950/50 px-4 py-3 text-sm text-red-200"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span className="break-words">{errorBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            aria-label="Dismiss error"
            className="text-red-300 hover:text-white shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Multi-Campaign List / Manager */}
      <div className="bg-[#0e131f] border border-slate-800 p-5 sm:p-6 rounded-2xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-white">All Campaigns</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Every campaign marked <strong className="text-emerald-300">Active</strong> renders on the homepage in display order.
            </p>
          </div>
          <button
            type="button"
            onClick={loadCampaigns}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 text-xs font-semibold text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingList ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {isLoadingList ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="h-20 rounded-xl bg-slate-800/60 animate-pulse" />
            <div className="h-20 rounded-xl bg-slate-800/60 animate-pulse" />
          </div>
        ) : campaigns.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-700 bg-[#0b101d] px-6 py-8 text-center">
            <p className="text-sm text-slate-300 font-medium">No campaigns saved yet.</p>
            <p className="text-xs text-slate-500 mt-1">
              Build your first campaign below and click &ldquo;Save &amp; Publish Active&rdquo;. You can add as many independent campaigns as you need.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {campaigns.map((c, idx) => {
              const firstProd = c.selectedProductIds
                .map((id) => resolveCampaignProduct(id, products)?.product)
                .find(Boolean);
              const thumb = c.coverImageUrl || getRealProductImage(firstProd);
              const isBusy = busyCampaignId === c.id;
              const isEditing = editingId === c.id;
              const statusBadgeClass =
                c.status === 'active'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : c.status === 'paused'
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                  : 'bg-slate-700/50 border-slate-600 text-slate-300';

              return (
                <div
                  key={c.id}
                  className={`rounded-xl border p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 transition-colors ${
                    isEditing
                      ? 'border-cyan-500/60 bg-cyan-950/20'
                      : 'border-slate-800 bg-[#131926]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-xs font-bold text-slate-400 w-6 text-center shrink-0 tabular-nums">
                      #{idx + 1}
                    </span>

                    <div className="w-16 h-11 rounded-lg overflow-hidden border border-slate-700 bg-slate-900 shrink-0 flex items-center justify-center">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={c.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <ImageIcon className="w-4 h-4 text-slate-600" />
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleLoadIntoEditor(c)}
                      className="min-w-0 text-left cursor-pointer"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-white truncate max-w-[280px]">
                          {c.title || c.headline}
                        </p>
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${statusBadgeClass}`}
                        >
                          {c.status}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 truncate mt-0.5">
                        {getStyleLabel(c.layoutType || c.layoutStyle)} ·{' '}
                        {c.selectedProductIds.length} items · Code:{' '}
                        <span className="font-mono text-slate-300">{c.promoCode}</span>
                        {c.coverImageUrl ? ' · Custom Cover' : ''}
                      </p>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleMoveOrder(idx, -1)}
                      disabled={idx === 0 || isBusy}
                      aria-label="Move campaign up"
                      title="Move up"
                      className="p-2 rounded-lg border border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveOrder(idx, 1)}
                      disabled={idx === campaigns.length - 1 || isBusy}
                      aria-label="Move campaign down"
                      title="Move down"
                      className="p-2 rounded-lg border border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-35 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleLoadIntoEditor(c)}
                      className="px-3 py-1.5 rounded-lg border border-slate-700 hover:bg-slate-800 text-xs font-semibold text-white cursor-pointer"
                    >
                      Edit
                    </button>

                    {c.status === 'active' ? (
                      <button
                        type="button"
                        onClick={() => handleSetCampaignStatus(c.id, 'paused')}
                        disabled={isBusy}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-xs font-semibold text-amber-200 cursor-pointer"
                      >
                        <Pause className="w-3 h-3" />
                        <span>Pause</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleSetCampaignStatus(c.id, 'active')}
                        disabled={isBusy}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-xs font-semibold text-emerald-200 cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                        <span>Activate</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleDuplicateCampaign(c.id)}
                      disabled={isBusy}
                      title="Duplicate campaign"
                      className="p-2 rounded-lg border border-slate-700 text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>

                    {pendingDeleteId === c.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDeleteCampaign(c.id)}
                          disabled={isBusy}
                          className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-bold text-white cursor-pointer"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteId(null)}
                          className="px-2 py-1.5 rounded-lg border border-slate-700 text-xs text-slate-300 hover:text-white cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setPendingDeleteId(c.id)}
                        disabled={isBusy}
                        aria-label="Delete campaign"
                        title="Delete campaign"
                        className="p-2 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-950/40 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Main Two-Column Campaign Editor */}
      <div ref={editorRef} className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Settings, Products & AI Cover Generator */}
        <div className="xl:col-span-5 space-y-6">
          {/* 01. Settings & Composition Style */}
          <div className="bg-[#0e131f] border border-slate-800 p-5 sm:p-6 rounded-2xl space-y-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Layout className="w-4 h-4 text-cyan-400" />
                <h3 className="text-base font-bold text-white">
                  {editingId ? '01. Edit Campaign Setup' : '01. New Campaign Setup'}
                </h3>
              </div>
              <span className="text-[11px] font-mono text-slate-400">
                {editingId ? editingId.slice(0, 16) : 'unsaved'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Campaign Title / Goal
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Precision Audio & Desk Tech Lineup"
                  className="w-full bg-[#131926] border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as CampaignStatus)}
                  className="w-full bg-[#131926] border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-cyan-500"
                >
                  <option value="active">Active (Live on Homepage)</option>
                  <option value="paused">Paused (Hidden)</option>
                  <option value="draft">Draft</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Promo Code
                </label>
                <input
                  type="text"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                  placeholder="DBUY10"
                  maxLength={24}
                  className="w-full bg-[#131926] border border-slate-700 rounded-xl px-3.5 py-2.5 text-sm font-mono uppercase text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-300 mb-1.5 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-slate-400" />
                  <span>Optional End Date & Time (Countdown)</span>
                </label>
                <div className="flex gap-2">
                  <input
                    type="datetime-local"
                    value={endsAtInput}
                    onChange={(e) => setEndsAtInput(e.target.value)}
                    className="flex-1 bg-[#131926] border border-slate-700 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                  />
                  {endsAtInput && (
                    <button
                      type="button"
                      onClick={() => setEndsAtInput('')}
                      className="px-3 rounded-xl border border-slate-700 text-xs text-slate-300 hover:text-white cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Color Palette Theme */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-300">
                Color Palette Theme
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {COVER_PALETTES.map((pal) => {
                  const selected = coverPalette === pal.id;
                  return (
                    <button
                      key={pal.id}
                      type="button"
                      onClick={() => setCoverPalette(pal.id)}
                      className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition-colors cursor-pointer ${
                        selected
                          ? 'border-cyan-400 bg-cyan-500/10 text-white'
                          : 'border-slate-700/80 bg-[#131926] text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <span className="flex items-center -space-x-1 shrink-0">
                        {pal.swatches.map((hex, i) => (
                          <span
                            key={i}
                            className="w-4 h-4 rounded-full border border-white/25"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </span>
                      <span className="text-xs font-semibold truncate">{pal.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Layout Style */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {COMPOSITION_STYLES.map((option) => {
                const isActive = layoutStyle === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => setLayoutStyle(option.id)}
                    className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                      isActive
                        ? 'border-cyan-400 bg-cyan-500/10 text-white'
                        : 'border-slate-700/80 bg-[#131926] text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">{option.label}</span>
                      {isActive && <Check className="w-3.5 h-3.5 text-cyan-400 shrink-0" />}
                    </div>
                    <p className="mt-1 text-[11px] leading-snug text-slate-400">
                      {option.description}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* 02. Product Picker */}
            <div className="space-y-3 pt-1 border-t border-slate-800">
              <div className="flex items-center justify-between gap-2 pt-3">
                <h4 className="text-sm font-bold text-white">02. Select Real Products</h4>
                <span className="text-xs font-mono text-cyan-300 tabular-nums">
                  {selectedProducts.length}/{MAX_SELECTED_PRODUCTS} selected
                </span>
              </div>

              {selectedProducts.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {selectedProducts.map((p, idx) => {
                    const img = getRealProductImage(p);
                    const pTitle = getProductTitle(p);
                    return (
                      <div
                        key={p.id}
                        className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#131926] pl-1.5 pr-2 py-1 text-xs text-slate-200 max-w-full"
                      >
                        {img ? (
                          <img
                            src={img}
                            alt={pTitle}
                            referrerPolicy="no-referrer"
                            className="w-6 h-6 rounded object-contain bg-white shrink-0"
                          />
                        ) : null}
                        <span className="truncate max-w-[120px]">{pTitle}</span>
                        <button
                          type="button"
                          onClick={() => handlePromoteHero(String(p.id))}
                          title={idx === 0 ? 'Primary Hero Product' : 'Set as Hero Product'}
                          className={`cursor-pointer shrink-0 ${
                            idx === 0 ? 'text-amber-400' : 'text-slate-500 hover:text-amber-300'
                          }`}
                        >
                          <Crown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleProduct(String(p.id))}
                          title="Remove from campaign"
                          className="text-slate-500 hover:text-red-400 cursor-pointer shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="relative">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder="Search catalog products..."
                  className="w-full bg-[#131926] border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="max-h-56 overflow-y-auto space-y-1.5 border border-slate-800 rounded-xl p-2 bg-[#0b101d]">
                {filteredCatalog.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-6">
                    No products match your search.
                  </p>
                ) : (
                  filteredCatalog.map((p) => {
                    const id = String(p.id);
                    const isSelected = selectedProductIds.includes(id);
                    const img = getRealProductImage(p);
                    const pTitle = getProductTitle(p);
                    const pricing = getProductPricing(p);
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => handleToggleProduct(id)}
                        className={`w-full flex items-center justify-between gap-3 p-2 rounded-lg text-left transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-cyan-500/15 border border-cyan-500/50 text-white'
                            : 'border border-transparent hover:bg-slate-800/70 text-slate-300'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {img ? (
                            <img
                              src={img}
                              alt={pTitle}
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 rounded-lg object-contain bg-white p-0.5 shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-lg bg-slate-800 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-semibold truncate">{pTitle}</p>
                            <p className="text-[11px] text-slate-400 truncate">
                              {String(p.category || 'Catalog')}
                              {pricing.discountPercent > 0 ? ` · -${pricing.discountPercent}%` : ''}
                            </p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="font-mono text-xs font-bold text-white tabular-nums">
                            ${pricing.price.toFixed(2)}
                          </span>
                          {pricing.originalPrice && (
                            <span className="block font-mono text-[10px] text-slate-500 line-through tabular-nums">
                              ${pricing.originalPrice.toFixed(2)}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              {selectedProducts.length >= 2 && (
                <div className="flex items-center justify-between text-xs text-slate-400 px-1">
                  <span>
                    Combined value:{' '}
                    <strong className="font-mono text-white tabular-nums">
                      ${bundleStats.totalPrice.toFixed(2)}
                    </strong>
                  </span>
                  {bundleStats.totalSavings > 0 ? (
                    <span className="font-mono text-red-300 tabular-nums">
                      Real savings: ${bundleStats.totalSavings.toFixed(2)}
                    </span>
                  ) : (
                    <span>No list-price discount recorded</span>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={handleGenerateCopy}
                disabled={isGeneratingCopy || selectedProducts.length < MIN_SELECTED_PRODUCTS}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-50 text-white rounded-xl text-sm font-bold transition-colors cursor-pointer"
              >
                {isGeneratingCopy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Wand2 className="w-4 h-4" />
                )}
                <span>
                  {isGeneratingCopy ? 'Generating Copy & Layout...' : 'Generate Copy & Layout'}
                </span>
              </button>
            </div>
          </div>

          {/* 03. Dedicated AI Cover Image Generator (Per Campaign) */}
          <div className="bg-[#0e131f] border border-slate-800 p-5 sm:p-6 rounded-2xl space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-300" />
                <h3 className="text-base font-bold text-white">03. Cover Image Generator</h3>
              </div>
              <span className="text-[11px] text-slate-400">
                Isolated: <span className="font-mono">campaigns/covers/</span>
              </span>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              Generate a bespoke backdrop tailored to this campaign&rsquo;s title, palette, and selected products. Existing product R2 images are never touched.
            </p>

            {/* Template Prompt Mode Selector */}
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">
                Visual Prompt Template Mode
              </label>
              <select
                value={coverPromptMode}
                onChange={(e) => {
                  setCoverPromptMode(e.target.value as CampaignPromptMode);
                  setMasterPromptOverride('');
                }}
                className="w-full bg-[#131926] border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
              >
                {CAMPAIGN_PROMPT_MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-400">
                {
                  CAMPAIGN_PROMPT_MODES.find((m) => m.id === coverPromptMode)
                    ?.description
                }
              </p>
            </div>

            {/* Real Product Reference Photos Strip */}
            {effectivePromptMode !== 'studio-backdrop' && (
              <div className="rounded-xl border border-slate-700/80 bg-[#131926]/80 p-3 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-emerald-300">
                    Real Product Reference Photos ({attachedRefProducts.length}/4)
                  </span>
                  <span className="text-slate-400">Grounded in AI image</span>
                </div>
                {attachedRefProducts.length > 0 ? (
                  <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                    {attachedRefProducts.map((p) => (
                      <div
                        key={p.id}
                        className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0b101d] pr-2 p-1 shrink-0 max-w-[165px]"
                      >
                        <img
                          src={getRealProductImage(p)}
                          alt={getProductTitle(p)}
                          referrerPolicy="no-referrer"
                          className="w-7 h-7 rounded bg-white object-contain p-0.5 shrink-0"
                        />
                        <span className="text-[10px] text-slate-200 truncate">
                          {getProductTitle(p)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400">
                    Select products with stored catalog images above to ground exact product fidelity.
                  </p>
                )}
              </div>
            )}

            {/* Aspect Ratio Selector */}
            <div className="grid grid-cols-3 gap-2">
              {COVER_ASPECT_RATIOS.map((opt) => {
                const active = coverAspectRatio === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setCoverAspectRatio(opt.id)}
                    className={`rounded-xl border p-2.5 text-center transition-colors cursor-pointer ${
                      active
                        ? 'border-amber-400/70 bg-amber-500/10 text-white'
                        : 'border-slate-700/80 bg-[#131926] text-slate-300 hover:border-slate-600'
                    }`}
                  >
                    <span className="block text-xs font-bold">{opt.id}</span>
                    <span className="block text-[10px] text-slate-400 mt-0.5 truncate">
                      {opt.label.replace(`${opt.id} `, '')}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Optional Custom Art Direction */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Custom Art Direction (Optional)
              </label>
              <textarea
                rows={2}
                value={coverCustomPrompt}
                onChange={(e) => setCoverCustomPrompt(e.target.value)}
                placeholder="e.g. Warm natural window side light on matte walnut desk, shallow depth of field, authentic everyday room mood..."
                maxLength={500}
                className="w-full bg-[#131926] border border-slate-700 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-amber-400 resize-none"
              />
            </div>

            {/* Collapsible Compiled Master Prompt Viewer / Editor */}
            <div className="rounded-xl border border-slate-800 bg-[#0b101d] overflow-hidden">
              <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-slate-800/80">
                <button
                  type="button"
                  onClick={() => setShowCompiledPrompt((prev) => !prev)}
                  className="text-left text-xs font-semibold text-cyan-300 hover:text-cyan-200 cursor-pointer flex items-center gap-1.5"
                >
                  <span>
                    {showCompiledPrompt
                      ? 'Hide Compiled Master Prompt'
                      : 'View / Edit Compiled Master Prompt'}
                  </span>
                  {masterPromptOverride.trim() && (
                    <span className="text-[10px] text-amber-300 font-normal">
                      (Customized)
                    </span>
                  )}
                </button>
                <div className="flex items-center gap-1.5 shrink-0">
                  {masterPromptOverride.trim() && (
                    <button
                      type="button"
                      onClick={() => setMasterPromptOverride('')}
                      className="text-[10px] font-semibold text-slate-400 hover:text-white px-2 py-1 rounded border border-slate-700 cursor-pointer"
                    >
                      Reset
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleCopyCompiledPrompt}
                    className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-200 hover:text-white px-2 py-1 rounded border border-slate-700 bg-[#131926] cursor-pointer"
                  >
                    {copiedPrompt ? (
                      <Check className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedPrompt ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
              {showCompiledPrompt && (
                <div className="p-2.5 space-y-1.5">
                  <textarea
                    rows={8}
                    value={masterPromptOverride || compiledPromptInfo.prompt}
                    onChange={(e) => setMasterPromptOverride(e.target.value)}
                    maxLength={4000}
                    className="w-full bg-[#131926] border border-slate-700/80 rounded-lg px-3 py-2 text-[11px] leading-relaxed font-mono text-slate-200 focus:outline-none focus:border-cyan-500 resize-y"
                  />
                  <p className="text-[10px] text-slate-400">
                    Auto-filled with live products and palette. Editing here overrides the prompt for this generation only.
                  </p>
                </div>
              )}
            </div>

            {/* Generate & Regenerate Buttons */}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleGenerateCoverImage}
                disabled={isGeneratingCover}
                className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-gradient-to-r from-[#C81E2B] to-[#8B0D1F] hover:from-[#b91c1c] hover:to-[#7f1d1d] disabled:opacity-50 text-white rounded-xl text-xs sm:text-sm font-bold transition-colors cursor-pointer"
              >
                {isGeneratingCover ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : generatedCoverPreview ? (
                  <RefreshCw className="w-4 h-4" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>
                  {isGeneratingCover
                    ? 'Generating Cover...'
                    : generatedCoverPreview
                    ? 'Regenerate Cover'
                    : 'Generate Cover Image'}
                </span>
              </button>

              <input
                ref={coverFileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleUploadCoverFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => coverFileInputRef.current?.click()}
                disabled={isUploadingCover}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-700 bg-[#131926] hover:bg-slate-800 disabled:opacity-50 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                {isUploadingCover ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                <span>Upload</span>
              </button>
            </div>

            {coverError && (
              <div
                role="alert"
                className="rounded-xl border border-red-500/40 bg-red-950/50 px-3 py-2.5 text-xs text-red-200 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span className="break-words">{coverError}</span>
              </div>
            )}

            {/* Generated Preview & Apply Action */}
            {generatedCoverPreview && (
              <div className="space-y-2.5 rounded-xl border border-amber-500/40 bg-[#131926] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-200 font-semibold">
                  <span>
                    Generated Preview ({coverAspectRatio})
                    {lastRefImagesUsed !== null && lastRefImagesUsed > 0
                      ? ` · ${lastRefImagesUsed} ref photo${lastRefImagesUsed === 1 ? '' : 's'} grounded`
                      : ''}
                  </span>
                  <span>{getPaletteOption(coverPalette).label}</span>
                </div>
                <div className="overflow-hidden rounded-lg border border-slate-700 bg-black">
                  <img
                    src={generatedCoverPreview}
                    alt="Generated campaign cover preview"
                    referrerPolicy="no-referrer"
                    className="w-full max-h-56 object-cover"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleApplyGeneratedCover}
                  className="w-full inline-flex items-center justify-center gap-2 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>
                    {coverImageUrl === generatedCoverPreview
                      ? 'Applied as Campaign Cover'
                      : 'Use as Campaign Cover'}
                  </span>
                </button>
              </div>
            )}

            {/* Existing Cover URL Link */}
            <div className="pt-2 border-t border-slate-800 space-y-2">
              <label className="block text-xs font-semibold text-slate-300">
                Active Cover Image URL (or paste existing link)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={coverUrlDraft}
                  onChange={(e) => setCoverUrlDraft(e.target.value)}
                  placeholder="/uploads/campaigns/covers/... or https://..."
                  className="flex-1 bg-[#131926] border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-cyan-500"
                />
                <button
                  type="button"
                  onClick={handleApplyCoverUrl}
                  className="px-3 py-2 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white cursor-pointer"
                >
                  Apply
                </button>
                {coverImageUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      setCoverImageUrl('');
                      setCoverUrlDraft('');
                    }}
                    aria-label="Remove cover image"
                    className="px-2.5 py-2 rounded-xl border border-red-900/50 text-red-300 hover:bg-red-950/40 text-xs cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Right: Live Preview, Verified Product Links & Copy */}
        <div className="xl:col-span-7 space-y-6">
          <div className="bg-[#0e131f] border border-slate-800 p-5 sm:p-6 rounded-2xl space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-emerald-400" />
                <h3 className="text-base font-bold text-white">04. Live Preview</h3>
                <span className="text-xs text-slate-400">
                  · {getStyleLabel(layoutStyle)} · {getPaletteOption(coverPalette).label}
                </span>
              </div>

              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#131926] border border-slate-800">
                <button
                  type="button"
                  onClick={() => setPreviewMode('desktop')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    previewMode === 'desktop'
                      ? 'bg-slate-700 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span>Desktop</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode('mobile')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    previewMode === 'mobile'
                      ? 'bg-slate-700 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Mobile</span>
                </button>
              </div>
            </div>

            <CollageCompositionCanvas
              layoutStyle={layoutStyle}
              heroTitle={effectiveHeroTitle}
              heroSubtitle={effectiveHeroSubtitle}
              promoBadge={promoBadge || 'Featured Selection'}
              promoTitle={promoTitle}
              promoCode={promoCode || 'DBUY10'}
              ctaText={ctaText || 'Shop All Deals'}
              spotlightTitle={spotlightTitle || `${selectedProducts.length} Selected Items`}
              coverImageUrl={coverImageUrl}
              coverPalette={coverPalette}
              endsAt={endsAtIsoForPreview}
              cards={cards}
              products={selectedProducts}
              previewMode={previewMode}
              openLinksInNewTab
            />

            {/* Verified Product Links Strip */}
            {selectedProducts.length > 0 && (
              <div className="rounded-xl border border-slate-800 bg-[#0b101d] p-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-bold text-emerald-300">
                    <Link2 className="w-3.5 h-3.5" />
                    Verified Product Routes ({selectedProducts.length})
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Clicks open live route in new tab from preview
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {selectedProducts.map((p) => {
                    const href = getCampaignProductHref(p);
                    const pTitle = getProductTitle(p);
                    return (
                      <a
                        key={p.id}
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#131926] hover:border-cyan-500/50 px-2.5 py-1.5 text-[11px] text-slate-200 hover:text-white transition-colors no-underline"
                      >
                        <span className="truncate font-medium">{pTitle}</span>
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] text-cyan-300 shrink-0 max-w-[160px]">
                          <span className="truncate">{href}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </span>
                      </a>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Editable Copy Controls */}
            <div className="border-t border-slate-800 pt-5 space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-white">Campaign Copy</h4>
                {hasAiDraft && (
                  <span className="text-xs text-slate-400">Generated copy is editable</span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Headline
                  </label>
                  <input
                    type="text"
                    value={heroTitle}
                    onChange={(e) => setHeroTitle(e.target.value)}
                    placeholder="Generate with AI or type a headline"
                    className="w-full bg-[#131926] border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Subheadline
                  </label>
                  <input
                    type="text"
                    value={heroSubtitle}
                    onChange={(e) => setHeroSubtitle(e.target.value)}
                    placeholder="Concise value summary for the selected products"
                    className="w-full bg-[#131926] border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Badge Text
                  </label>
                  <input
                    type="text"
                    value={promoBadge}
                    onChange={(e) => setPromoBadge(e.target.value)}
                    placeholder="e.g. Best Value Setup"
                    className="w-full bg-[#131926] border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    CTA Button Text
                  </label>
                  <input
                    type="text"
                    value={ctaText}
                    onChange={(e) => setCtaText(e.target.value)}
                    placeholder="Shop All Deals"
                    className="w-full bg-[#131926] border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Spotlight Header
                  </label>
                  <input
                    type="text"
                    value={spotlightTitle}
                    onChange={(e) => setSpotlightTitle(e.target.value)}
                    placeholder="Featured Lineup"
                    className="w-full bg-[#131926] border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-400 mb-1">
                    Promo Note
                  </label>
                  <input
                    type="text"
                    value={promoTitle}
                    onChange={(e) => setPromoTitle(e.target.value)}
                    placeholder="Use DBUY10 at checkout"
                    className="w-full bg-[#131926] border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
