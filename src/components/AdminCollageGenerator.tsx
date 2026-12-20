import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  Lock,
  Monitor,
  Pause,
  Pencil,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Shuffle,
  Smartphone,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { Product } from '../types';
import { ADMIN_PRODUCT_CATEGORIES, matchesCategory } from '../data/categoryNavigationData';
import {
  STORE_MESSAGING_DEFAULTS,
  VERTICAL_CATEGORY_CARD_TEMPLATES,
  VERTICAL_CARD_THEME_PRESETS,
  VERTICAL_MAX_PRODUCTS,
  VERTICAL_MIN_PRODUCTS,
  VerticalCardCategoryKey,
  VerticalCardMediaOverrideMap,
  VerticalCardMediaSource,
  VerticalCategoryCardTemplate,
  campaignToVerticalCardView,
  decodeVerticalCardMeta,
  encodeVerticalCardMeta,
  getDefaultProductIdsForTemplate,
  getEligibleProductsForTemplate,
  getVerticalCardTemplateByKey,
  loadVerticalCardMediaOverrides,
  loadVerticalCardSandboxState,
  mergeCampaignLists,
  saveVerticalCardMediaOverrides,
  saveVerticalCardSandboxState,
  splitHeadlineTwoLines,
  validateVerticalCardSelection,
} from '../data/verticalCategoryCards';
import {
  CampaignStatus,
  HomepageCollage,
  buildCampaignCoverPrompt,
  getCampaignProductHref,
  getProductPricing,
  getProductTitle,
  getRealProductImage,
  normalizeCampaignRecord,
  safeFetchJson,
  sanitizeSafeImageUrl,
} from '../utils/collageTypes';
import { VerticalCategoryCard } from './VerticalCategoryCard';

interface EditableCardState {
  templateKey: VerticalCardCategoryKey;
  id: string;
  status: CampaignStatus;
  displayOrder: number;
  categoryLabel: string;
  headlineLine1: string;
  headlineLine2: string;
  subtitle: string;
  topBadge: string;
  promoCode: string;
  copyPromoEnabled: boolean;
  photoBadge: string;
  themeBgHex: string;
  themeBgBottomHex: string;
  themeSurfaceHex: string;
  photoBadgeBgHex: string;
  photoBadgeTextHex: string;
  imageUrl: string;
  mediaSource: VerticalCardMediaSource;
  selectedProductIds: string[];
  persisted: boolean;
}

const ProductMiniThumb: React.FC<{ src: string; alt: string }> = ({ src, alt }) => {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!src || failed) {
    return (
      <div className="w-9 h-9 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center px-1 text-center shrink-0">
        <span className="text-[8px] leading-tight text-slate-400 line-clamp-2">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="w-9 h-9 rounded-lg object-contain bg-white p-0.5 shrink-0"
    />
  );
};

function buildInitialCardState(
  template: VerticalCategoryCardTemplate,
  saved: HomepageCollage | undefined,
  mediaOverrides: VerticalCardMediaOverrideMap,
  catalog: Product[]
): EditableCardState {
  const eligible = getEligibleProductsForTemplate(template, catalog);
  const eligibleIds = new Set(eligible.map((p) => String(p.id)));
  const override = mediaOverrides[template.id];
  const overrideUrl = override?.url ? sanitizeSafeImageUrl(override.url) : '';

  if (saved) {
    const meta = decodeVerticalCardMeta(saved);
    const [line1, line2] = splitHeadlineTwoLines(
      saved.headline || saved.heroTitle,
      template.headlineLine1,
      template.headlineLine2
    );
    const savedIds = (Array.isArray(saved.selectedProductIds) ? saved.selectedProductIds : [])
      .map((id) => String(id).trim())
      .filter((id) => (template.isCustom ? catalog.some((p) => String(p.id) === id) : eligibleIds.has(id)))
      .slice(0, VERTICAL_MAX_PRODUCTS);

    const serverUrl = sanitizeSafeImageUrl(saved.coverImageUrl);
    let imageUrl = '';
    let mediaSource: VerticalCardMediaSource = 'NONE';
    if (overrideUrl) {
      imageUrl = overrideUrl;
      mediaSource = override.source;
    } else if (serverUrl) {
      imageUrl = serverUrl;
      mediaSource = 'CUSTOM_URL';
    } else if (template.defaultImage) {
      imageUrl = template.defaultImage;
      mediaSource = 'BUNDLED_EDITORIAL';
    }

    const topBadge = (saved.badgeText || saved.promoBadge || template.topBadge).trim();
    return {
      templateKey: template.key,
      id: saved.id || template.id,
      status: saved.status || 'draft',
      displayOrder: Number.isFinite(Number(saved.displayOrder))
        ? Number(saved.displayOrder)
        : template.displayOrder,
      categoryLabel: meta.categoryLabel || template.categoryLabel,
      headlineLine1: line1,
      headlineLine2: line2,
      subtitle: (saved.subheadline || saved.heroSubtitle || template.subtitle).trim(),
      topBadge,
      promoCode: (saved.promoCode || template.copyPromoCode || 'DBUY10').trim().toUpperCase(),
      copyPromoEnabled: Boolean(template.copyPromoCode) || topBadge.toLowerCase().includes('code:'),
      photoBadge: (saved.promoTitle || template.photoBadge).trim() || template.photoBadge,
      themeBgHex: meta.themeBgHex,
      themeBgBottomHex: meta.themeBgBottomHex,
      themeSurfaceHex: meta.themeSurfaceHex,
      photoBadgeBgHex: meta.photoBadgeBgHex,
      photoBadgeTextHex: meta.photoBadgeTextHex,
      imageUrl,
      mediaSource,
      selectedProductIds: savedIds,
      persisted: true,
    };
  }

  let imageUrl = '';
  let mediaSource: VerticalCardMediaSource = 'NONE';
  if (overrideUrl) {
    imageUrl = overrideUrl;
    mediaSource = override.source;
  } else if (template.defaultImage) {
    imageUrl = template.defaultImage;
    mediaSource = 'BUNDLED_EDITORIAL';
  }

  return {
    templateKey: template.key,
    id: template.id,
    status: template.defaultActive ? 'active' : 'draft',
    displayOrder: template.displayOrder,
    categoryLabel: template.categoryLabel,
    headlineLine1: template.headlineLine1,
    headlineLine2: template.headlineLine2,
    subtitle: template.subtitle,
    topBadge: template.topBadge,
    promoCode: template.copyPromoCode || STORE_MESSAGING_DEFAULTS.promoCode,
    copyPromoEnabled: Boolean(template.copyPromoCode),
    photoBadge: template.photoBadge,
    themeBgHex: template.themeBgHex,
    themeBgBottomHex: template.themeBgBottomHex,
    themeSurfaceHex: template.themeSurfaceHex,
    photoBadgeBgHex: template.photoBadgeBgHex,
    photoBadgeTextHex: template.photoBadgeTextHex,
    imageUrl,
    mediaSource,
    selectedProductIds: getDefaultProductIdsForTemplate(template, catalog),
    persisted: false,
  };
}

function formatMediaSourceLabel(source: VerticalCardMediaSource): string {
  switch (source) {
    case 'BUNDLED_EDITORIAL':
      return 'Default Editorial Photo';
    case 'AI_GENERATED':
      return 'AI Generated Photo';
    case 'UPLOADED':
      return 'Uploaded Photo';
    case 'CUSTOM_URL':
      return 'Custom URL';
    default:
      return 'No Photo Set';
  }
}

function compactImageDataUrlIfLarge(dataUrl: string, mimeType: string): Promise<string> {
  if (!dataUrl || dataUrl.length <= 650_000 || typeof document === 'undefined') {
    return Promise.resolve(dataUrl);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxW = 1000;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const targetMime = mimeType === 'image/png' ? 'image/webp' : 'image/jpeg';
        const compacted = canvas.toDataURL(targetMime, 0.82);
        resolve(compacted && compacted.length < dataUrl.length ? compacted : dataUrl);
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export const AdminCollageGenerator: React.FC = () => {
  const { products, addToast, adminSecretSlug, user } = useStore();
  const editorRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const stripFileRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const quickFileRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const [savedCampaigns, setSavedCampaigns] = useState<HomepageCollage[]>(() =>
    loadVerticalCardSandboxState()
      .map(normalizeCampaignRecord)
      .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
  );
  const [mediaOverrides, setMediaOverrides] = useState<VerticalCardMediaOverrideMap>(() =>
    loadVerticalCardMediaOverrides()
  );
  const [selectedKey, setSelectedKey] = useState<VerticalCardCategoryKey>('gaming');
  const [cardState, setCardState] = useState<EditableCardState>(() =>
    buildInitialCardState(
      VERTICAL_CATEGORY_CARD_TEMPLATES[0],
      undefined,
      loadVerticalCardMediaOverrides(),
      products
    )
  );

  const [isLoadingList, setIsLoadingList] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isBusyOrderId, setIsBusyOrderId] = useState<string | null>(null);
  const [uploadingCardId, setUploadingCardId] = useState<string | null>(null);
  const [generatingCardId, setGeneratingCardId] = useState<string | null>(null);
  const [isGeneratingCopy, setIsGeneratingCopy] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [lastSavedNotice, setLastSavedNotice] = useState<string | null>(null);

  const [productSearch, setProductSearch] = useState('');
  const [customCategoryFilter, setCustomCategoryFilter] = useState<string>('all');
  const [urlDraft, setUrlDraft] = useState('');
  const [urlPopoverCardId, setUrlPopoverCardId] = useState<string | null>(null);
  const [perCardUrlDraft, setPerCardUrlDraft] = useState('');
  const [perCardUrlError, setPerCardUrlError] = useState<string | null>(null);
  const [customPromptNote, setCustomPromptNote] = useState('');
  const [showPromptEditor, setShowPromptEditor] = useState(false);
  const [promptOverride, setPromptOverride] = useState('');
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [previewMode, setPreviewMode] = useState<'desktop' | 'mobile'>('desktop');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const isUploadingMedia = Boolean(uploadingCardId);
  const isGeneratingMedia = Boolean(generatingCardId);

  const activeCatalog = useMemo(
    () => products.filter((p) => p && p.id && (p as any).isActive !== false),
    [products]
  );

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
      if (slug) headers['X-Admin-Slug'] = slug;
      const token =
        user?.sessionToken ||
        (typeof localStorage !== 'undefined'
          ? localStorage.getItem('dbuy_session_token') || ''
          : '');
      if (token) headers['Authorization'] = `Bearer ${token}`;
      return headers;
    },
    [adminSecretSlug, user?.sessionToken]
  );

  // Map saved remote/sandbox campaigns to the 10 categories + 1 Custom Card template keys
  const savedByTemplateKey = useMemo(() => {
    const map = new Map<VerticalCardCategoryKey, HomepageCollage>();
    for (const c of savedCampaigns) {
      const meta = decodeVerticalCardMeta(c);
      if (!map.has(meta.key)) {
        map.set(meta.key, c);
      }
    }
    return map;
  }, [savedCampaigns]);

  const loadCampaigns = useCallback(async () => {
    setIsLoadingList(true);
    const localSandbox = loadVerticalCardSandboxState().map(normalizeCampaignRecord);
    const result = await safeFetchJson<{
      success: boolean;
      collages?: HomepageCollage[];
      error?: string;
    }>('/api/collages', {
      method: 'GET',
      credentials: 'include',
      headers: buildAuthHeaders(false),
    });

    if (result.ok && Array.isArray(result.data?.collages)) {
      const remoteNormalized = result.data.collages.map(normalizeCampaignRecord);
      setSavedCampaigns(mergeCampaignLists(remoteNormalized, localSandbox));
    } else {
      setSavedCampaigns(
        [...localSandbox].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
      );
      if (!result.ok && result.status !== 0 && result.status !== 404) {
        setErrorBanner(result.error || 'Could not refresh remote sandbox cards; showing local saved state.');
      }
    }
    setIsLoadingList(false);
  }, [buildAuthHeaders]);

  useEffect(() => {
    loadCampaigns();
  }, [loadCampaigns]);

  const selectedTemplate = useMemo(
    () => getVerticalCardTemplateByKey(selectedKey),
    [selectedKey]
  );

  // Re-hydrate editor when user switches category template or clicks Edit on a specific card
  const hydrateKey = useCallback(
    (key: VerticalCardCategoryKey, overridesMap?: VerticalCardMediaOverrideMap) => {
      const tpl = getVerticalCardTemplateByKey(key);
      const saved = savedByTemplateKey.get(key);
      const next = buildInitialCardState(
        tpl,
        saved,
        overridesMap || mediaOverrides,
        activeCatalog
      );
      setSelectedKey(key);
      setCardState(next);
      setUrlDraft(
        next.mediaSource === 'BUNDLED_EDITORIAL' || next.mediaSource === 'NONE'
          ? ''
          : next.imageUrl.startsWith('data:')
          ? ''
          : next.imageUrl
      );
      setProductSearch('');
      setCustomCategoryFilter('all');
      setCustomPromptNote('');
      setPromptOverride('');
      setMediaError(null);
      setErrorBanner(null);
      setLastSavedNotice(null);
    },
    [savedByTemplateKey, mediaOverrides, activeCatalog]
  );

  const openCardEditor = useCallback(
    (key: VerticalCardCategoryKey) => {
      hydrateKey(key);
      window.setTimeout(() => {
        editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 20);
    },
    [hydrateKey]
  );

  const hydratedOnceRef = useRef(false);
  useEffect(() => {
    if (!isLoadingList && !hydratedOnceRef.current) {
      hydratedOnceRef.current = true;
      hydrateKey(selectedKey);
    }
  }, [isLoadingList, hydrateKey, selectedKey]);

  // All 11 card summaries for the template selector & live strip preview
  const allCardSummaries = useMemo(() => {
    return VERTICAL_CATEGORY_CARD_TEMPLATES.map((template) => {
      const saved = savedByTemplateKey.get(template.key);
      const isEditing = template.key === selectedKey;
      const eligibleCount = getEligibleProductsForTemplate(template, activeCatalog).length;

      if (saved) {
        const view = campaignToVerticalCardView(saved, mediaOverrides);
        if (isEditing) {
          return {
            template,
            saved,
            eligibleCount,
            view: {
              ...view,
              categoryLabel: cardState.categoryLabel,
              headlineLine1: cardState.headlineLine1,
              headlineLine2: cardState.headlineLine2,
              subtitle: cardState.subtitle,
              topBadge: cardState.topBadge,
              copyPromoCode: cardState.copyPromoEnabled ? cardState.promoCode : undefined,
              photoBadge: cardState.photoBadge,
              themeBgHex: cardState.themeBgHex,
              themeBgBottomHex: cardState.themeBgBottomHex,
              themeSurfaceHex: cardState.themeSurfaceHex,
              photoBadgeBgHex: cardState.photoBadgeBgHex,
              photoBadgeTextHex: cardState.photoBadgeTextHex,
              imageUrl: cardState.imageUrl,
              imagePosition:
                cardState.mediaSource === 'BUNDLED_EDITORIAL'
                  ? template.imagePosition
                  : 'object-center',
              mediaSource: cardState.mediaSource,
              productIds: cardState.selectedProductIds,
              status: cardState.status,
              displayOrder: cardState.displayOrder,
            },
          };
        }
        return { template, saved, eligibleCount, view };
      }

      const defaultState = isEditing
        ? cardState
        : buildInitialCardState(template, undefined, mediaOverrides, activeCatalog);

      return {
        template,
        saved: undefined,
        eligibleCount,
        view: {
          id: defaultState.id,
          template,
          categoryLabel: defaultState.categoryLabel,
          headlineLine1: defaultState.headlineLine1,
          headlineLine2: defaultState.headlineLine2,
          subtitle: defaultState.subtitle,
          topBadge: defaultState.topBadge,
          copyPromoCode: defaultState.copyPromoEnabled ? defaultState.promoCode : undefined,
          photoBadge: defaultState.photoBadge,
          themeBgHex: defaultState.themeBgHex,
          themeBgBottomHex: defaultState.themeBgBottomHex,
          themeSurfaceHex: defaultState.themeSurfaceHex,
          photoBadgeBgHex: defaultState.photoBadgeBgHex,
          photoBadgeTextHex: defaultState.photoBadgeTextHex,
          imageUrl: defaultState.imageUrl,
          imageAlt: template.defaultImageAlt,
          imagePosition:
            defaultState.mediaSource === 'BUNDLED_EDITORIAL'
              ? template.imagePosition
              : 'object-center',
          mediaSource: defaultState.mediaSource,
          productIds: defaultState.selectedProductIds,
          displayOrder: defaultState.displayOrder,
          status: defaultState.status,
        },
      };
    }).sort((a, b) => a.view.displayOrder - b.view.displayOrder);
  }, [savedByTemplateKey, selectedKey, cardState, mediaOverrides, activeCatalog]);

  const activeStripViews = useMemo(
    () => allCardSummaries.filter((s) => s.view.status === 'active'),
    [allCardSummaries]
  );

  // Strict product eligibility (locked to single category for the 10 category cards; all categories for Custom Card)
  const eligibleProducts = useMemo(
    () => getEligibleProductsForTemplate(selectedTemplate, activeCatalog),
    [selectedTemplate, activeCatalog]
  );

  const visiblePickerProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return eligibleProducts.filter((p) => {
      if (selectedTemplate.isCustom && customCategoryFilter !== 'all') {
        if (!matchesCategory(p, customCategoryFilter)) return false;
      }
      if (!q) return true;
      return (
        getProductTitle(p).toLowerCase().includes(q) ||
        String(p.category || '').toLowerCase().includes(q)
      );
    });
  }, [eligibleProducts, selectedTemplate.isCustom, customCategoryFilter, productSearch]);

  const selectedProducts = useMemo(
    () =>
      cardState.selectedProductIds
        .map((id) => activeCatalog.find((p) => String(p.id) === String(id)))
        .filter((p): p is Product => Boolean(p)),
    [cardState.selectedProductIds, activeCatalog]
  );

  const selectionValidation = useMemo(
    () =>
      validateVerticalCardSelection(
        selectedTemplate,
        cardState.selectedProductIds,
        activeCatalog
      ),
    [selectedTemplate, cardState.selectedProductIds, activeCatalog]
  );

  const isEditorDirty = useMemo(() => {
    const saved = savedByTemplateKey.get(selectedKey);
    const baseline = buildInitialCardState(
      selectedTemplate,
      saved,
      mediaOverrides,
      activeCatalog
    );
    const sameIds =
      baseline.selectedProductIds.length === cardState.selectedProductIds.length &&
      baseline.selectedProductIds.every((id, idx) => id === cardState.selectedProductIds[idx]);
    return (
      !sameIds ||
      baseline.categoryLabel !== cardState.categoryLabel ||
      baseline.headlineLine1 !== cardState.headlineLine1 ||
      baseline.headlineLine2 !== cardState.headlineLine2 ||
      baseline.subtitle !== cardState.subtitle ||
      baseline.topBadge !== cardState.topBadge ||
      baseline.promoCode !== cardState.promoCode ||
      baseline.copyPromoEnabled !== cardState.copyPromoEnabled ||
      baseline.photoBadge !== cardState.photoBadge ||
      baseline.themeBgHex !== cardState.themeBgHex ||
      baseline.themeBgBottomHex !== cardState.themeBgBottomHex ||
      baseline.status !== cardState.status ||
      baseline.imageUrl !== cardState.imageUrl ||
      baseline.mediaSource !== cardState.mediaSource ||
      baseline.displayOrder !== cardState.displayOrder
    );
  }, [savedByTemplateKey, selectedKey, selectedTemplate, mediaOverrides, activeCatalog, cardState]);

  const compiledPrompt = useMemo(
    () =>
      buildCampaignCoverPrompt({
        promptMode: 'vertical-category-card',
        layoutStyle: 'vertical-category-card',
        palette: 'crimson-navy',
        aspectRatio: '4:3',
        title: selectedTemplate.categoryName,
        headline: `${cardState.headlineLine1} ${cardState.headlineLine2}`.trim(),
        subheadline: cardState.subtitle,
        customPrompt: customPromptNote.trim() || selectedTemplate.aiPhotoPrompt,
        selectedProducts: selectedProducts.map((p) => ({
          title: getProductTitle(p),
          category: p.category || '',
        })),
      }).prompt,
    [selectedTemplate, cardState.headlineLine1, cardState.headlineLine2, cardState.subtitle, customPromptNote, selectedProducts]
  );

  const updateField = <K extends keyof EditableCardState>(
    field: K,
    value: EditableCardState[K]
  ) => {
    setCardState((prev) => ({ ...prev, [field]: value }));
  };

  const applyThemePreset = (presetId: string) => {
    const preset = VERTICAL_CARD_THEME_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setCardState((prev) => ({
      ...prev,
      themeBgHex: preset.themeBgHex,
      themeBgBottomHex: preset.themeBgBottomHex,
      themeSurfaceHex: preset.themeSurfaceHex,
      photoBadgeBgHex: preset.photoBadgeBgHex,
      photoBadgeTextHex: preset.photoBadgeTextHex,
    }));
  };

  const handleToggleProduct = (productId: string) => {
    setErrorBanner(null);
    const id = String(productId);
    setCardState((prev) => {
      if (prev.selectedProductIds.includes(id)) {
        return {
          ...prev,
          selectedProductIds: prev.selectedProductIds.filter((item) => item !== id),
        };
      }
      if (prev.selectedProductIds.length >= VERTICAL_MAX_PRODUCTS) {
        addToast(
          `Maximum ${VERTICAL_MAX_PRODUCTS} real items per card.`,
          'info'
        );
        return prev;
      }
      return {
        ...prev,
        selectedProductIds: [...prev.selectedProductIds, id],
      };
    });
  };

  const handleAutoFillEligible = () => {
    const ids = getDefaultProductIdsForTemplate(selectedTemplate, activeCatalog);
    updateField('selectedProductIds', ids);
    if (ids.length === 0) {
      addToast(`No real items found in ${selectedTemplate.categoryName} yet.`, 'info');
    } else {
      addToast(
        `Selected ${ids.length} real item${ids.length === 1 ? '' : 's'} from ${
          selectedTemplate.isCustom ? 'across the catalog' : selectedTemplate.categoryName
        }.`,
        'success'
      );
    }
  };

  const persistLocalMediaOverride = useCallback(
    (cardId: string, source: VerticalCardMediaSource, url: string, fileName?: string): boolean => {
      const next: VerticalCardMediaOverrideMap = {
        ...mediaOverrides,
        [cardId]: {
          source,
          url,
          fileName,
          updatedAt: new Date().toISOString(),
        },
      };
      const ok = saveVerticalCardMediaOverrides(next);
      setMediaOverrides(next);
      return ok;
    },
    [mediaOverrides]
  );

  const clearLocalMediaOverride = useCallback((...cardIds: string[]) => {
    const ids = Array.from(new Set(cardIds.filter(Boolean)));
    setMediaOverrides((prev) => {
      const next = { ...prev };
      for (const id of ids) delete next[id];
      saveVerticalCardMediaOverrides(next);
      return next;
    });
  }, []);

  const syncCardCoverInSavedState = useCallback(
    (targetTemplate: VerticalCategoryCardTemplate, coverUrl: string) => {
      const safe = sanitizeSafeImageUrl(coverUrl);
      const nowIso = new Date().toISOString();
      setSavedCampaigns((prev) => {
        const idx = prev.findIndex(
          (c) =>
            c.id === targetTemplate.id ||
            decodeVerticalCardMeta(c).key === targetTemplate.key
        );
        if (idx < 0) return prev;
        const next = [...prev];
        next[idx] = normalizeCampaignRecord({
          ...next[idx],
          coverImageUrl: safe,
          cover_image_url: safe,
          updatedAt: nowIso,
        });
        saveVerticalCardSandboxState(next);
        return next;
      });
    },
    []
  );

  // Upload photo (supports strip card bar, template selector row, and main editor)
  const handleUploadPhoto = async (
    targetTemplate: VerticalCategoryCardTemplate,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMediaError(null);

    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type.toLowerCase())) {
      const msg = 'Only PNG, JPG, and WebP images are supported.';
      setMediaError(msg);
      addToast(msg, 'error');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      const msg = 'Image must be 8 MB or smaller.';
      setMediaError(msg);
      addToast(msg, 'error');
      return;
    }

    setUploadingCardId(targetTemplate.id);
    let dataUrl = '';
    try {
      dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Could not read image file.'));
        reader.readAsDataURL(file);
      });
    } catch (readErr: any) {
      setUploadingCardId(null);
      setMediaError(readErr?.message || 'Could not read image file.');
      return;
    }

    // Attempt isolated local campaign cover upload (`campaigns/covers/`), fall back cleanly to compacted localStorage preview
    let finalUrl = dataUrl;
    const uploadRes = await safeFetchJson<{ success: boolean; url?: string }>('/api/collages/upload-cover', {
      method: 'POST',
      credentials: 'include',
      headers: buildAuthHeaders(),
      body: JSON.stringify({
        campaignId: targetTemplate.id,
        mimeType: file.type,
        base64Data: dataUrl,
      }),
    });

    if (uploadRes.ok && uploadRes.data?.success && uploadRes.data.url) {
      const safe = sanitizeSafeImageUrl(uploadRes.data.url);
      if (safe) finalUrl = safe;
    } else {
      finalUrl = await compactImageDataUrlIfLarge(dataUrl, file.type.toLowerCase());
    }

    const stored = persistLocalMediaOverride(targetTemplate.id, 'UPLOADED', finalUrl, file.name);
    syncCardCoverInSavedState(targetTemplate, finalUrl);
    if (targetTemplate.key === selectedKey) {
      setCardState((prev) => ({
        ...prev,
        imageUrl: finalUrl,
        mediaSource: 'UPLOADED',
      }));
      setUrlDraft(finalUrl.startsWith('data:') ? '' : finalUrl);
    }
    setUploadingCardId(null);
    if (!stored) {
      addToast(
        `Photo previewed for ${targetTemplate.categoryName}, but browser storage is full. Try a smaller image or Paste URL.`,
        'info'
      );
      return;
    }
    addToast(
      `Photo uploaded for ${targetTemplate.categoryName} (${targetTemplate.id}).`,
      'success'
    );
  };

  const applyCustomUrlToTemplate = (
    targetTemplate: VerticalCategoryCardTemplate,
    rawUrl: string
  ): string | null => {
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      return 'Paste a valid https://, /uploads/..., or /api/images/... URL.';
    }
    const safe = sanitizeSafeImageUrl(trimmed);
    if (!safe) {
      return 'Only https://, /uploads/..., /api/images/..., or base64 image URLs are allowed.';
    }
    const stored = persistLocalMediaOverride(targetTemplate.id, 'CUSTOM_URL', safe);
    syncCardCoverInSavedState(targetTemplate, safe);
    if (targetTemplate.key === selectedKey) {
      setCardState((prev) => ({
        ...prev,
        imageUrl: safe,
        mediaSource: 'CUSTOM_URL',
      }));
      setUrlDraft(safe);
      setMediaError(null);
    }
    if (!stored) {
      addToast(
        `URL applied to ${targetTemplate.categoryName} (session only — browser storage full).`,
        'info'
      );
    } else {
      addToast(`Custom URL applied to ${targetTemplate.categoryName}.`, 'success');
    }
    return null;
  };

  const handleApplyUrl = (e?: React.FormEvent) => {
    e?.preventDefault();
    const err = applyCustomUrlToTemplate(selectedTemplate, urlDraft);
    setMediaError(err);
  };

  const handleApplyPerCardUrl = (
    targetTemplate: VerticalCategoryCardTemplate,
    e: React.FormEvent
  ) => {
    e.preventDefault();
    const err = applyCustomUrlToTemplate(targetTemplate, perCardUrlDraft);
    if (err) {
      setPerCardUrlError(err);
      addToast(err, 'error');
      return;
    }
    setPerCardUrlError(null);
    setUrlPopoverCardId(null);
    setPerCardUrlDraft('');
  };

  const handleResetPhoto = (targetTemplate?: VerticalCategoryCardTemplate) => {
    const tpl = targetTemplate || selectedTemplate;
    const saved = savedByTemplateKey.get(tpl.key);
    clearLocalMediaOverride(tpl.id, saved?.id || '');
    syncCardCoverInSavedState(tpl, '');

    if (urlPopoverCardId === tpl.id) {
      setUrlPopoverCardId(null);
      setPerCardUrlDraft('');
      setPerCardUrlError(null);
    }

    if (tpl.key === selectedKey) {
      setUrlDraft('');
      setMediaError(null);
      if (tpl.defaultImage) {
        setCardState((prev) => ({
          ...prev,
          imageUrl: tpl.defaultImage,
          mediaSource: 'BUNDLED_EDITORIAL',
        }));
      } else {
        setCardState((prev) => ({
          ...prev,
          imageUrl: '',
          mediaSource: 'NONE',
        }));
      }
    }

    addToast(
      tpl.defaultImage
        ? `${tpl.categoryName} photo reset to default.`
        : `${tpl.categoryName} custom photo cleared.`,
      'info'
    );
  };

  const handleRegeneratePhoto = async (targetTemplate?: VerticalCategoryCardTemplate) => {
    const tpl = targetTemplate || selectedTemplate;
    setMediaError(null);
    setGeneratingCardId(tpl.id);

    const isCurrent = tpl.key === selectedKey;
    const saved = savedByTemplateKey.get(tpl.key);
    const targetIds = isCurrent
      ? cardState.selectedProductIds
      : saved?.selectedProductIds?.length
      ? saved.selectedProductIds
      : getDefaultProductIdsForTemplate(tpl, activeCatalog);
    const targetProducts = targetIds
      .map((id) => activeCatalog.find((p) => String(p.id) === id))
      .filter((p): p is Product => Boolean(p));

    const result = await safeFetchJson<{
      success: boolean;
      url?: string;
      referenceImagesUsed?: number;
      error?: string;
    }>('/api/ai/generate-campaign-cover', {
      method: 'POST',
      credentials: 'include',
      headers: buildAuthHeaders(),
      body: JSON.stringify({
        campaignId: tpl.id,
        title: tpl.categoryName,
        headline: isCurrent
          ? `${cardState.headlineLine1} ${cardState.headlineLine2}`.trim()
          : saved?.headline || `${tpl.headlineLine1} ${tpl.headlineLine2}`.trim(),
        subheadline: isCurrent ? cardState.subtitle : saved?.subheadline || tpl.subtitle,
        layoutType: 'vertical-category-card',
        promptMode: 'vertical-category-card',
        palette: 'crimson-navy',
        aspectRatio: '4:3',
        customPrompt: isCurrent
          ? customPromptNote.trim() || tpl.aiPhotoPrompt
          : tpl.aiPhotoPrompt,
        masterPromptOverride: isCurrent ? promptOverride.trim() : '',
        selectedProducts: targetProducts.map((p) => ({
          title: getProductTitle(p),
          category: p.category || '',
          imageUrl: getRealProductImage(p),
        })),
      }),
    });

    setGeneratingCardId(null);

    if (!result.ok || !result.data?.success || !result.data.url) {
      const msg =
        result.error ||
        result.data?.error ||
        'Could not regenerate photo. Check GEMINI_API_KEY configuration or use Upload / Paste URL.';
      setMediaError(msg);
      addToast(msg, 'error');
      return;
    }

    const safeUrl = sanitizeSafeImageUrl(result.data.url);
    if (!safeUrl) {
      setMediaError('Server returned an invalid generated image URL.');
      return;
    }

    persistLocalMediaOverride(tpl.id, 'AI_GENERATED', safeUrl);
    syncCardCoverInSavedState(tpl, safeUrl);
    if (isCurrent) {
      setCardState((prev) => ({
        ...prev,
        imageUrl: safeUrl,
        mediaSource: 'AI_GENERATED',
      }));
      setUrlDraft(safeUrl.startsWith('data:') ? '' : safeUrl);
    }
    const refs =
      typeof result.data.referenceImagesUsed === 'number'
        ? result.data.referenceImagesUsed
        : 0;
    addToast(
      refs > 0
        ? `Generated new natural-light photo for ${tpl.categoryName} using ${refs} real product reference${refs === 1 ? '' : 's'}.`
        : `Generated new natural-light photo for ${tpl.categoryName}.`,
      'success'
    );
  };

  const handleGenerateCopy = async () => {
    if (selectedProducts.length < 2) {
      addToast('Select at least 2 real items before generating card copy.', 'error');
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
      };
      error?: string;
    }>('/api/ai/generate-collage', {
      method: 'POST',
      credentials: 'include',
      headers: buildAuthHeaders(),
      body: JSON.stringify({
        layoutStyle: 'vertical-category-card',
        campaignGoal: `${selectedTemplate.categoryName} rounded vertical category card (keep global shipping & 24/7 support messaging, zero physical address)`,
        promoCode: cardState.promoCode || STORE_MESSAGING_DEFAULTS.promoCode,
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
      addToast(result.error || result.data?.error || 'Copy generation failed.', 'error');
      return;
    }

    const gen = result.data.generated;
    const [l1, l2] = splitHeadlineTwoLines(
      gen.heroTitle,
      cardState.headlineLine1,
      cardState.headlineLine2
    );
    setCardState((prev) => ({
      ...prev,
      headlineLine1: l1,
      headlineLine2: l2,
      subtitle: (gen.heroSubtitle || prev.subtitle).slice(0, 90),
      topBadge: (gen.promoBadge || prev.topBadge).slice(0, 28),
    }));
    addToast('Updated headline and promo copy.', 'success');
  };

  const handleSaveCard = async (overrideStatus?: CampaignStatus) => {
    setErrorBanner(null);
    const targetStatus = overrideStatus || cardState.status;

    if (targetStatus === 'active' && !selectionValidation.validForPublish) {
      const msg =
        selectionValidation.message ||
        `Select ${VERTICAL_MIN_PRODUCTS}–${VERTICAL_MAX_PRODUCTS} real items before publishing active.`;
      setErrorBanner(msg);
      addToast(msg, 'error');
      return;
    }

    // Strict guard: never save out-of-category items inside a single-category card
    if (!selectedTemplate.isCustom && selectionValidation.invalidIds.length > 0) {
      const msg = `Category lock violation: remove items outside ${selectedTemplate.categoryName} first.`;
      setErrorBanner(msg);
      addToast(msg, 'error');
      return;
    }

    const nowIso = new Date().toISOString();
    const encodedMeta = encodeVerticalCardMeta({
      key: selectedTemplate.key,
      categoryLabel: cardState.categoryLabel.trim().toUpperCase() || selectedTemplate.categoryLabel,
      themeBgHex: cardState.themeBgHex,
      themeBgBottomHex: cardState.themeBgBottomHex,
      themeSurfaceHex: cardState.themeSurfaceHex,
      photoBadgeBgHex: cardState.photoBadgeBgHex,
      photoBadgeTextHex: cardState.photoBadgeTextHex,
      imagePosition: selectedTemplate.imagePosition,
    });

    const headlineCombined = [cardState.headlineLine1.trim(), cardState.headlineLine2.trim()]
      .filter(Boolean)
      .join('\n');

    const safeCoverUrl =
      cardState.mediaSource === 'BUNDLED_EDITORIAL' || cardState.mediaSource === 'NONE'
        ? ''
        : sanitizeSafeImageUrl(cardState.imageUrl);

    const payload: Partial<HomepageCollage> = {
      id: cardState.id || selectedTemplate.id,
      title: selectedTemplate.isCustom
        ? `Custom Card — ${cardState.categoryLabel || 'Curated Mix'}`
        : `${selectedTemplate.categoryName} Card`,
      status: targetStatus,
      displayOrder: cardState.displayOrder,
      display_order: cardState.displayOrder,
      layoutType: 'vertical-category-card',
      layout_type: 'vertical-category-card',
      layoutStyle: 'vertical-category-card',
      coverImageUrl: safeCoverUrl,
      cover_image_url: safeCoverUrl,
      coverAspectRatio: '4:3',
      cover_aspect_ratio: '4:3',
      coverPalette: 'crimson-navy',
      cover_palette: 'crimson-navy',
      headline: headlineCombined || `${selectedTemplate.headlineLine1}\n${selectedTemplate.headlineLine2}`,
      heroTitle: headlineCombined || `${selectedTemplate.headlineLine1}\n${selectedTemplate.headlineLine2}`,
      subheadline: cardState.subtitle.trim() || selectedTemplate.subtitle,
      heroSubtitle: cardState.subtitle.trim() || selectedTemplate.subtitle,
      badgeText: cardState.topBadge.trim() || selectedTemplate.topBadge,
      promoBadge: cardState.topBadge.trim() || selectedTemplate.topBadge,
      promoTitle: cardState.photoBadge.trim() || selectedTemplate.photoBadge,
      promoCode: (cardState.promoCode || 'DBUY10').trim().toUpperCase(),
      ctaText: 'Shop Category',
      spotlightTitle: encodedMeta,
      cards: selectedProducts.map((p, idx) => {
        const pricing = getProductPricing(p);
        return {
          productId: String(p.id),
          role: idx === 0 ? 'hero' : 'tile',
          cardTitle: getProductTitle(p).slice(0, 60),
          cardSubtitle: String(p.category || ''),
          badgeText: pricing.discountPercent > 0 ? `-${pricing.discountPercent}%` : '',
          ctaText: 'View Item',
          x: 50,
          y: 50,
          scale: 1,
          rotation: 0,
          zIndex: idx === 0 ? 6 : 3,
        };
      }),
      selectedProductIds: cardState.selectedProductIds,
      selected_product_ids: cardState.selectedProductIds,
      isActive: targetStatus === 'active',
      is_active: targetStatus === 'active',
      updatedAt: nowIso,
    };

    const normalizedLocal = normalizeCampaignRecord(payload);
    setIsSaving(true);

    // 1. Always persist immediately to isolated sandbox state (never modifies live D1/R2)
    if (cardState.mediaSource === 'BUNDLED_EDITORIAL' || cardState.mediaSource === 'NONE') {
      clearLocalMediaOverride(selectedTemplate.id, cardState.id);
    } else if (safeCoverUrl) {
      persistLocalMediaOverride(selectedTemplate.id, cardState.mediaSource, safeCoverUrl);
    }

    const localMerged = mergeCampaignLists(savedCampaigns, [normalizedLocal]);
    const localSavedOk = saveVerticalCardSandboxState(localMerged);
    setSavedCampaigns(localMerged);
    setCardState((prev) => ({
      ...prev,
      status: targetStatus,
      persisted: true,
    }));

    // 2. Also sync to local Express sandbox endpoint when available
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

    if (result.ok && result.data?.success) {
      const serverList = Array.isArray(result.data.collages)
        ? result.data.collages.map(normalizeCampaignRecord)
        : [];
      const synced = mergeCampaignLists(serverList, localMerged);
      setSavedCampaigns(synced);
      saveVerticalCardSandboxState(synced);
      const timeLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setLastSavedNotice(`Saved ${selectedTemplate.categoryName} (${normalizedLocal.id}) at ${timeLabel}`);
      addToast(
        targetStatus === 'active'
          ? `${selectedTemplate.categoryName} card saved & published to preview strip.`
          : `${selectedTemplate.categoryName} card saved as ${targetStatus}.`,
        'success'
      );
      return;
    }

    if (localSavedOk) {
      const timeLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setLastSavedNotice(`Saved locally (${normalizedLocal.id}) at ${timeLabel} · live D1/R2 untouched`);
      addToast(
        `${selectedTemplate.categoryName} card edits saved in local campaign state (live D1/R2 untouched).`,
        'success'
      );
    } else {
      const msg = result.error || result.data?.error || 'Could not save category card.';
      setErrorBanner(msg);
      addToast(msg, 'error');
    }
  };

  const handleQuickStatus = async (key: VerticalCardCategoryKey, nextStatus: CampaignStatus) => {
    const saved = savedByTemplateKey.get(key);
    const tpl = getVerticalCardTemplateByKey(key);
    if (!saved) {
      openCardEditor(key);
      if (nextStatus === 'active') {
        const defaults = getDefaultProductIdsForTemplate(tpl, activeCatalog);
        const check = validateVerticalCardSelection(tpl, defaults, activeCatalog);
        if (!check.validForPublish) {
          addToast(check.message || 'Select 4–6 real items first.', 'error');
          return;
        }
      }
      addToast(`Loaded ${tpl.categoryName} card — click "Save Card" to persist.`, 'info');
      return;
    }

    if (nextStatus === 'active') {
      const check = validateVerticalCardSelection(tpl, saved.selectedProductIds, activeCatalog);
      if (!check.validForPublish) {
        addToast(check.message || 'Select 4–6 real items before activating.', 'error');
        openCardEditor(key);
        return;
      }
    }

    setIsBusyOrderId(saved.id);
    const nowIso = new Date().toISOString();
    const updatedLocal = savedCampaigns.map((c) =>
      c.id === saved.id
        ? normalizeCampaignRecord({
            ...c,
            status: nextStatus,
            isActive: nextStatus === 'active',
            is_active: nextStatus === 'active',
            updatedAt: nowIso,
          })
        : c
    );
    setSavedCampaigns(updatedLocal);
    saveVerticalCardSandboxState(updatedLocal);
    if (key === selectedKey) updateField('status', nextStatus);

    const result = await safeFetchJson<{ success: boolean; collages?: HomepageCollage[]; error?: string }>(
      '/api/collages/status',
      {
        method: 'POST',
        credentials: 'include',
        headers: buildAuthHeaders(),
        body: JSON.stringify({ id: saved.id, status: nextStatus }),
      }
    );
    setIsBusyOrderId(null);

    if (result.ok && result.data?.success && Array.isArray(result.data.collages)) {
      const merged = mergeCampaignLists(
        result.data.collages.map(normalizeCampaignRecord),
        updatedLocal
      );
      setSavedCampaigns(merged);
      saveVerticalCardSandboxState(merged);
    }
    addToast(`${tpl.categoryName} card marked ${nextStatus}.`, 'success');
  };

  const handleDeleteSavedCard = async (id: string, name: string) => {
    setIsBusyOrderId(id);
    const filteredLocal = savedCampaigns.filter((c) => c.id !== id);
    setSavedCampaigns(filteredLocal);
    saveVerticalCardSandboxState(filteredLocal);
    clearLocalMediaOverride(id);

    const result = await safeFetchJson<{ success: boolean; collages?: HomepageCollage[]; error?: string }>(
      '/api/collages/delete',
      {
        method: 'POST',
        credentials: 'include',
        headers: buildAuthHeaders(),
        body: JSON.stringify({ id }),
      }
    );
    setIsBusyOrderId(null);
    setPendingDeleteId(null);

    if (result.ok && result.data?.success && Array.isArray(result.data.collages)) {
      const synced = result.data.collages
        .map(normalizeCampaignRecord)
        .filter((c) => c.id !== id)
        .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
      setSavedCampaigns(synced);
      saveVerticalCardSandboxState(synced);
    }

    if (cardState.id === id) {
      hydrateKey(selectedKey);
    }
    addToast(`${name} reset to template defaults.`, 'info');
  };

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard?.writeText(promptOverride.trim() || compiledPrompt);
      setCopiedPrompt(true);
      addToast('Photo prompt copied.', 'success');
      window.setTimeout(() => setCopiedPrompt(false), 1800);
    } catch {
      setCopiedPrompt(false);
    }
  };

  const handleSwapOrder = async (direction: -1 | 1) => {
    const nextOrder = Math.max(0, Math.min(20, cardState.displayOrder + direction));
    updateField('displayOrder', nextOrder);
    if (!cardState.persisted) return;

    const orderedSaved = [...savedCampaigns].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
    const idx = orderedSaved.findIndex((c) => c.id === cardState.id);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= orderedSaved.length) return;
    const [moved] = orderedSaved.splice(idx, 1);
    orderedSaved.splice(targetIdx, 0, moved);
    const nowIso = new Date().toISOString();
    const reindexed = orderedSaved.map((c, order) =>
      normalizeCampaignRecord({ ...c, displayOrder: order, display_order: order, updatedAt: nowIso })
    );
    setSavedCampaigns(reindexed);
    saveVerticalCardSandboxState(reindexed);
    const orderedIds = reindexed.map((c) => c.id);

    const res = await safeFetchJson<{ success: boolean; collages?: HomepageCollage[] }>(
      '/api/collages/reorder',
      {
        method: 'POST',
        credentials: 'include',
        headers: buildAuthHeaders(),
        body: JSON.stringify({ orderedIds }),
      }
    );
    if (res.ok && Array.isArray(res.data?.collages)) {
      const merged = mergeCampaignLists(
        res.data.collages.map(normalizeCampaignRecord),
        reindexed
      );
      setSavedCampaigns(merged);
      saveVerticalCardSandboxState(merged);
    }
    addToast('Display order updated.', 'success');
  };

  const eligibleBadgeTone =
    selectionValidation.validForPublish
      ? 'text-emerald-300'
      : selectedTemplate.isCustom
      ? 'text-amber-300'
      : 'text-amber-300';

  return (
    <div className="space-y-6">
      {/* Manager Header */}
      <div className="bg-[#0e131f] border border-slate-800 p-5 sm:p-6 rounded-2xl flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
            Multi-Campaign Banner &amp; Collage Manager
          </h2>
          <p className="text-sm text-slate-400">
            Rounded vertical category cards · {STORE_MESSAGING_DEFAULTS.shippingLine} · {STORE_MESSAGING_DEFAULTS.supportLine} · Read-only catalog (sandbox isolated from live D1/R2)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={loadCampaigns}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-700 bg-[#131926] hover:bg-slate-800 text-xs font-semibold text-slate-200 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingList ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => handleSaveCard('draft')}
            disabled={isSaving}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-700 bg-[#131926] hover:bg-slate-800 disabled:opacity-50 text-xs sm:text-sm font-semibold text-white cursor-pointer whitespace-nowrap"
          >
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>Save Draft</span>
          </button>
          <button
            type="button"
            onClick={() => handleSaveCard('active')}
            disabled={isSaving || !selectionValidation.validForPublish}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#C81E2B] hover:bg-[#A21226] disabled:opacity-50 text-white rounded-xl text-xs sm:text-sm font-bold cursor-pointer whitespace-nowrap"
          >
            {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            <span>Save &amp; Publish Active</span>
          </button>
        </div>
      </div>

      {/* Explicit Error Alert */}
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

      {/* Active Strip Preview with Per-Card Edit & Working Image Controls */}
      <div className="bg-[#0e131f] border border-slate-800 p-5 sm:p-6 rounded-2xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-white">
              Active Vertical Card Strip ({activeStripViews.length})
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Click any card or its Edit button to bind the editor to that card ID. Use the controls beneath each card to Upload, Paste URL, Regenerate, or Reset its photo.
            </p>
          </div>
          <span className="text-xs text-slate-400 tabular-nums">
            {activeStripViews.length} active · {savedCampaigns.length} saved
          </span>
        </div>

        <div className="overflow-x-auto pb-2 -mx-1 px-1">
          <div
            className={`grid gap-3.5 ${
              activeStripViews.length <= 4
                ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
                : 'grid-flow-col auto-cols-[minmax(265px,295px)]'
            }`}
          >
            {(activeStripViews.length > 0 ? activeStripViews : allCardSummaries.slice(0, 4)).map(
              ({ template, view }) => {
                const isCardSelected = selectedKey === template.key;
                const isCardUploading = uploadingCardId === template.id;
                const isCardGenerating = generatingCardId === template.id;
                const isUrlOpen = urlPopoverCardId === template.id;
                const hasCustomPhoto =
                  view.mediaSource !== 'BUNDLED_EDITORIAL' && view.mediaSource !== 'NONE';

                return (
                  <div
                    key={template.id}
                    className={`flex flex-col rounded-[24px] p-1.5 border transition-colors ${
                      isCardSelected
                        ? 'border-cyan-400/90 bg-cyan-950/15'
                        : 'border-slate-800 bg-[#111726]'
                    }`}
                  >
                    <div className="min-h-[420px] flex flex-col">
                      <VerticalCategoryCard
                        id={view.id}
                        categoryLabel={view.categoryLabel}
                        headlineLine1={view.headlineLine1}
                        headlineLine2={view.headlineLine2}
                        subtitle={view.subtitle}
                        topBadge={view.topBadge}
                        copyPromoCode={view.copyPromoCode}
                        photoBadge={view.photoBadge}
                        themeBgHex={view.themeBgHex}
                        themeBgBottomHex={view.themeBgBottomHex}
                        themeSurfaceHex={view.themeSurfaceHex}
                        photoBadgeBgHex={view.photoBadgeBgHex}
                        photoBadgeTextHex={view.photoBadgeTextHex}
                        imageUrl={view.imageUrl}
                        imageAlt={view.imageAlt}
                        imagePosition={view.imagePosition}
                        isSelected={isCardSelected}
                        emptyPhotoHint={`No photo yet — use Upload, Paste URL, or Regenerate below`}
                        onClick={() => openCardEditor(template.key)}
                        onCopyPromoCode={(code) =>
                          addToast(`Promo code ${code} copied.`, 'success')
                        }
                      />
                    </div>

                    {/* Per-Card Interactive Edit & Media Control Bar (outside card image surface) */}
                    <div className="mt-2 px-1 pb-1 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="block text-[10px] font-mono text-slate-400 truncate">
                            {view.id}
                          </span>
                          <span className="text-[10px] text-slate-500 tabular-nums">
                            {view.productIds.length}/6 items
                            {isCardSelected && isEditorDirty ? ' · Unsaved' : ''}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => openCardEditor(template.key)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                            isCardSelected
                              ? 'bg-cyan-500 text-slate-950'
                              : 'bg-slate-800 hover:bg-slate-700 text-white border border-slate-700'
                          }`}
                        >
                          <Pencil className="w-3 h-3" />
                          <span>{isCardSelected ? 'Editing' : 'Edit'}</span>
                        </button>
                      </div>

                      <input
                        ref={(el) => {
                          stripFileRefs.current[template.id] = el;
                        }}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => handleUploadPhoto(template, e)}
                        className="hidden"
                      />

                      <div className="grid grid-cols-4 gap-1">
                        <button
                          type="button"
                          disabled={isCardUploading}
                          onClick={() => stripFileRefs.current[template.id]?.click()}
                          title={`Upload photo for ${template.categoryName}`}
                          className="inline-flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-lg border border-slate-700/80 bg-[#0b101d] hover:bg-slate-800 disabled:opacity-50 text-[10px] font-medium text-slate-200 cursor-pointer"
                        >
                          {isCardUploading ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Upload className="w-3 h-3" />
                          )}
                          <span>Upload</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            if (isUrlOpen) {
                              setUrlPopoverCardId(null);
                              setPerCardUrlError(null);
                            } else {
                              setUrlPopoverCardId(template.id);
                              setPerCardUrlDraft(
                                hasCustomPhoto && !view.imageUrl.startsWith('data:')
                                  ? view.imageUrl
                                  : ''
                              );
                              setPerCardUrlError(null);
                            }
                          }}
                          title={`Paste image URL for ${template.categoryName}`}
                          className={`inline-flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-lg border text-[10px] font-medium cursor-pointer ${
                            isUrlOpen
                              ? 'border-cyan-400 bg-cyan-950/40 text-cyan-200'
                              : 'border-slate-700/80 bg-[#0b101d] hover:bg-slate-800 text-slate-200'
                          }`}
                        >
                          <Link2 className="w-3 h-3" />
                          <span>URL</span>
                        </button>

                        <button
                          type="button"
                          disabled={isCardGenerating}
                          onClick={() => handleRegeneratePhoto(template)}
                          title={`Regenerate photo for ${template.categoryName}`}
                          className="inline-flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-lg border border-red-500/40 bg-red-950/30 hover:bg-red-900/40 disabled:opacity-50 text-[10px] font-medium text-red-100 cursor-pointer"
                        >
                          {isCardGenerating ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Sparkles className="w-3 h-3" />
                          )}
                          <span>Regen</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleResetPhoto(template)}
                          title={`Reset ${template.categoryName} photo to default`}
                          className={`inline-flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-lg border text-[10px] font-medium cursor-pointer ${
                            hasCustomPhoto
                              ? 'border-slate-600 bg-[#0b101d] hover:bg-slate-800 text-amber-200'
                              : 'border-slate-800 bg-[#0b101d] hover:bg-slate-800 text-slate-400'
                          }`}
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Reset</span>
                        </button>
                      </div>

                      {isUrlOpen && (
                        <form
                          onSubmit={(e) => handleApplyPerCardUrl(template, e)}
                          className="space-y-1.5 pt-1"
                        >
                          <input
                            type="text"
                            value={perCardUrlDraft}
                            onChange={(e) => {
                              setPerCardUrlDraft(e.target.value);
                              if (perCardUrlError) setPerCardUrlError(null);
                            }}
                            placeholder="https://... or /uploads/..."
                            className="w-full rounded-lg border border-slate-700 bg-[#0b101d] px-2.5 py-1.5 text-[11px] font-mono text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
                          />
                          {perCardUrlError && (
                            <p className="text-[10px] text-red-300 leading-tight">
                              {perCardUrlError}
                            </p>
                          )}
                          <div className="flex items-center gap-1.5">
                            <button
                              type="submit"
                              className="flex-1 py-1 rounded-md bg-cyan-500 hover:bg-cyan-400 text-[11px] font-semibold text-slate-950 cursor-pointer"
                            >
                              Apply URL
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setUrlPopoverCardId(null);
                                setPerCardUrlError(null);
                              }}
                              className="px-2.5 py-1 rounded-md border border-slate-700 text-[11px] text-slate-300 hover:text-white cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  </div>
                );
              }
            )}
          </div>
        </div>
      </div>

      {/* All 10 Store Category Templates + 1 Custom Card Selector */}
      <div className="bg-[#0e131f] border border-slate-800 p-5 sm:p-6 rounded-2xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-white">
              All Category Templates (10) + Custom Card (1)
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Every category card locks selection to 4–6 real items from that single category. Custom Card allows mixing 4–6 real items across any categories.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {allCardSummaries.map(({ template, saved, eligibleCount, view }) => {
            const isSelected = template.key === selectedKey;
            const statusText = saved ? saved.status : template.defaultActive ? 'active (default)' : 'template';
            const statusTone =
              view.status === 'active'
                ? 'text-emerald-300'
                : view.status === 'paused'
                ? 'text-amber-300'
                : 'text-slate-400';

            return (
              <div
                key={template.id}
                className={`rounded-xl border p-3.5 flex flex-col justify-between gap-3 transition-colors ${
                  isSelected
                    ? 'border-cyan-400 bg-cyan-950/20'
                    : 'border-slate-800 bg-[#131926] hover:border-slate-700'
                }`}
              >
                <button
                  type="button"
                  onClick={() => openCardEditor(template.key)}
                  className="text-left space-y-2 cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: view.themeBgHex }}
                        aria-hidden="true"
                      />
                      <span className="text-sm font-bold text-white truncate">
                        {template.categoryName}
                      </span>
                    </div>
                    {template.isCustom ? (
                      <Shuffle className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    )}
                  </div>

                  <div className="text-[11px] text-slate-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums">
                    <span className={`font-semibold capitalize ${statusTone}`}>{statusText}</span>
                    <span aria-hidden="true">·</span>
                    <span>{view.productIds.length}/6 picked</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {template.isCustom ? `${eligibleCount} all` : `${eligibleCount} in cat`}
                    </span>
                  </div>
                </button>

                {/* Quick External Media & Status Row (outside card visual) */}
                <div className="flex items-center justify-between gap-1.5 pt-2.5 border-t border-slate-800/80">
                  <div className="flex items-center gap-1.5">
                    <input
                      ref={(el) => {
                        quickFileRefs.current[template.id] = el;
                      }}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => handleUploadPhoto(template, e)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => openCardEditor(template.key)}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-cyan-500/40 bg-cyan-500/10 text-[11px] font-medium text-cyan-200 hover:bg-cyan-500/20 cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => quickFileRefs.current[template.id]?.click()}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-700 text-[11px] font-medium text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
                    >
                      <Upload className="w-3 h-3" />
                      <span>Swap</span>
                    </button>
                    {view.status === 'active' ? (
                      <button
                        type="button"
                        disabled={isBusyOrderId === saved?.id}
                        onClick={() => handleQuickStatus(template.key, 'paused')}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-amber-500/30 bg-amber-500/10 text-[11px] font-medium text-amber-200 hover:bg-amber-500/20 cursor-pointer"
                      >
                        <Pause className="w-3 h-3" />
                        <span>Pause</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusyOrderId === saved?.id}
                        onClick={() => handleQuickStatus(template.key, 'active')}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/20 cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                        <span>Activate</span>
                      </button>
                    )}
                  </div>

                  {saved && (
                    pendingDeleteId === saved.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDeleteSavedCard(saved.id, template.categoryName)}
                          className="px-2 py-1 rounded-md bg-red-600 text-[10px] font-bold text-white cursor-pointer"
                        >
                          Reset
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteId(null)}
                          className="px-1.5 py-1 rounded-md border border-slate-700 text-[10px] text-slate-300 cursor-pointer"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        aria-label={`Reset ${template.categoryName} card`}
                        onClick={() => setPendingDeleteId(saved.id)}
                        className="p-1 rounded-md text-slate-500 hover:text-red-400 hover:bg-red-950/30 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Focused Card Editor + Live Single-Card Preview */}
      <div ref={editorRef} className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Copy, Theme, Swappable Media & Product Selection */}
        <div className="xl:col-span-7 space-y-6">
          {/* 01. Card Copy & Color Theme */}
          <div className="bg-[#0e131f] border border-slate-800 p-5 sm:p-6 rounded-2xl space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-white">
                    01. {selectedTemplate.categoryName} Card Details
                  </h3>
                  <span className="font-mono text-[11px] text-cyan-300 bg-cyan-950/50 border border-cyan-500/30 rounded-md px-2 py-0.5">
                    ID: {cardState.id}
                  </span>
                  {isEditorDirty ? (
                    <span className="text-[11px] font-semibold text-amber-300">
                      Unsaved edits
                    </span>
                  ) : lastSavedNotice ? (
                    <span className="text-[11px] font-semibold text-emerald-300">
                      {lastSavedNotice}
                    </span>
                  ) : null}
                </div>
                <p className="text-xs text-slate-400">
                  {selectedTemplate.isCustom
                    ? 'Custom Card mode — mix 4–6 real items from any store categories.'
                    : `Locked single-category card — only real items from ${selectedTemplate.categoryName}.`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleSaveCard()}
                  disabled={isSaving}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#C81E2B] hover:bg-[#A21226] disabled:opacity-50 text-xs font-bold text-white cursor-pointer whitespace-nowrap"
                >
                  {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Save Card</span>
                </button>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleSwapOrder(-1)}
                    aria-label="Move card earlier"
                    className="p-2 rounded-lg border border-slate-700 bg-[#131926] text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-xs font-mono text-slate-400 tabular-nums px-1">
                    #{cardState.displayOrder + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleSwapOrder(1)}
                    aria-label="Move card later"
                    className="p-2 rounded-lg border border-slate-700 bg-[#131926] text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
                  >
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Category Label (top micro text)
                </label>
                <input
                  type="text"
                  value={cardState.categoryLabel}
                  onChange={(e) => updateField('categoryLabel', e.target.value.toUpperCase())}
                  maxLength={28}
                  className="w-full bg-[#131926] border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white uppercase focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Status
                </label>
                <select
                  value={cardState.status}
                  onChange={(e) => updateField('status', e.target.value as CampaignStatus)}
                  className="w-full bg-[#131926] border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
                >
                  <option value="active">Active (Shown in Strip)</option>
                  <option value="paused">Paused (Hidden)</option>
                  <option value="draft">Draft</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Headline Line 1
                </label>
                <input
                  type="text"
                  value={cardState.headlineLine1}
                  onChange={(e) => updateField('headlineLine1', e.target.value)}
                  maxLength={36}
                  className="w-full bg-[#131926] border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Headline Line 2
                </label>
                <input
                  type="text"
                  value={cardState.headlineLine2}
                  onChange={(e) => updateField('headlineLine2', e.target.value)}
                  maxLength={36}
                  className="w-full bg-[#131926] border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Short Promo Line (global shipping / 24/7 support — no physical address)
                </label>
                <input
                  type="text"
                  value={cardState.subtitle}
                  onChange={(e) => updateField('subtitle', e.target.value)}
                  maxLength={90}
                  className="w-full bg-[#131926] border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Header Pill Badge
                </label>
                <input
                  type="text"
                  value={cardState.topBadge}
                  onChange={(e) => updateField('topBadge', e.target.value)}
                  maxLength={28}
                  placeholder="e.g. Code: DBUY10 or Ready to ship"
                  className="w-full bg-[#131926] border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Photo Corner Badge (single corner badge)
                </label>
                <input
                  type="text"
                  value={cardState.photoBadge}
                  onChange={(e) => updateField('photoBadge', e.target.value)}
                  maxLength={24}
                  placeholder="e.g. Delivered fast"
                  className="w-full bg-[#131926] border border-slate-700 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Promo Code
                </label>
                <input
                  type="text"
                  value={cardState.promoCode}
                  onChange={(e) => updateField('promoCode', e.target.value.toUpperCase())}
                  maxLength={20}
                  className="w-full bg-[#131926] border border-slate-700 rounded-xl px-3.5 py-2 text-sm font-mono uppercase text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="flex items-end pb-1.5">
                <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cardState.copyPromoEnabled}
                    onChange={(e) => updateField('copyPromoEnabled', e.target.checked)}
                    className="rounded border-slate-600 bg-[#131926] text-cyan-500"
                  />
                  <span>Clicking header pill copies promo code</span>
                </label>
              </div>
            </div>

            {/* Theme Color Swatches */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-300">
                Card Color Theme
              </label>
              <div className="flex flex-wrap gap-2">
                {VERTICAL_CARD_THEME_PRESETS.map((preset) => {
                  const active =
                    preset.themeBgHex.toLowerCase() === cardState.themeBgHex.toLowerCase();
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyThemePreset(preset.id)}
                      className={`inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                        active
                          ? 'border-white bg-white/10 text-white'
                          : 'border-slate-700 bg-[#131926] text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-white/25"
                        style={{ backgroundColor: preset.themeBgHex }}
                      />
                      <span>{preset.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={handleGenerateCopy}
              disabled={isGeneratingCopy || selectedProducts.length < 2}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 disabled:opacity-50 text-xs font-semibold text-cyan-200 cursor-pointer"
            >
              {isGeneratingCopy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Wand2 className="w-3.5 h-3.5" />
              )}
              <span>{isGeneratingCopy ? 'Writing Copy...' : 'Auto-Write Card Copy'}</span>
            </button>
          </div>

          {/* 02. Swappable Media Controls (Upload / Paste URL / Regenerate) */}
          <div className="bg-[#0e131f] border border-slate-800 p-5 sm:p-6 rounded-2xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-white">
                02. Swappable Card Photo
              </h3>
              <span className="text-xs text-slate-400">
                {formatMediaSourceLabel(cardState.mediaSource)}
              </span>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              Swap this card&rsquo;s natural-light lifestyle image anytime using Upload, Paste URL, or Regenerate. Existing product R2 images and D1 rows are never modified.
            </p>

            {/* Primary 3 Action Buttons: Upload / Regenerate / Reset */}
            <div className="flex flex-wrap gap-2.5">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => handleUploadPhoto(selectedTemplate, e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={isUploadingMedia}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-700 bg-[#131926] hover:bg-slate-800 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
              >
                {isUploadingMedia ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                <span>Upload Photo</span>
              </button>

              <button
                type="button"
                disabled={isGeneratingMedia}
                onClick={() => handleRegeneratePhoto()}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#C81E2B] to-[#8B0D1F] hover:from-[#b91c1c] hover:to-[#7f1d1d] disabled:opacity-50 text-xs font-bold text-white cursor-pointer whitespace-nowrap"
              >
                {isGeneratingMedia ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>{isGeneratingMedia ? 'Regenerating...' : 'Regenerate Photo'}</span>
              </button>

              <button
                type="button"
                onClick={() => handleResetPhoto(selectedTemplate)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-700 text-xs font-semibold text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset to Default</span>
              </button>
            </div>

            {/* Paste URL */}
            <form onSubmit={handleApplyUrl} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={urlDraft}
                onChange={(e) => setUrlDraft(e.target.value)}
                placeholder="Paste image URL (https://..., /uploads/..., or /api/images/...)"
                className="flex-1 min-w-0 bg-[#131926] border border-slate-700 rounded-xl px-3.5 py-2 text-xs font-mono text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
              >
                Apply URL
              </button>
            </form>

            {/* Optional Scene Direction & Prompt Viewer */}
            <div className="space-y-2 pt-2 border-t border-slate-800">
              <label className="block text-xs font-semibold text-slate-300">
                Optional Regenerate Scene Note
              </label>
              <input
                type="text"
                value={customPromptNote}
                onChange={(e) => setCustomPromptNote(e.target.value)}
                placeholder="e.g. Morning window light on walnut desk, natural plants, candid lifestyle framing"
                className="w-full bg-[#131926] border border-slate-700 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
              />

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowPromptEditor((prev) => !prev)}
                  className="text-xs font-semibold text-cyan-300 hover:text-cyan-200 cursor-pointer"
                >
                  {showPromptEditor ? 'Hide Photo Prompt' : 'View / Edit Photo Prompt'}
                </button>
                <button
                  type="button"
                  onClick={handleCopyPrompt}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-300 hover:text-white cursor-pointer"
                >
                  {copiedPrompt ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedPrompt ? 'Copied' : 'Copy Prompt'}</span>
                </button>
              </div>

              {showPromptEditor && (
                <textarea
                  rows={5}
                  value={promptOverride || compiledPrompt}
                  onChange={(e) => setPromptOverride(e.target.value)}
                  className="w-full bg-[#0b101d] border border-slate-700 rounded-xl px-3 py-2 text-[11px] font-mono text-slate-200 focus:outline-none focus:border-cyan-500"
                />
              )}
            </div>

            {mediaError && (
              <div
                role="alert"
                className="rounded-xl border border-red-500/40 bg-red-950/50 px-3 py-2.5 text-xs text-red-200 flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{mediaError}</span>
              </div>
            )}
          </div>

          {/* 03. Locked Real Product Selection (4–6 items) */}
          <div className="bg-[#0e131f] border border-slate-800 p-5 sm:p-6 rounded-2xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {selectedTemplate.isCustom ? (
                  <Shuffle className="w-4 h-4 text-cyan-400" />
                ) : (
                  <Lock className="w-4 h-4 text-amber-300" />
                )}
                <h3 className="text-base font-bold text-white">
                  03. Select Real Products ({VERTICAL_MIN_PRODUCTS}–{VERTICAL_MAX_PRODUCTS})
                </h3>
              </div>
              <div className="flex items-center gap-2.5">
                <span className={`text-xs font-mono tabular-nums ${eligibleBadgeTone}`}>
                  {cardState.selectedProductIds.length}/{VERTICAL_MAX_PRODUCTS} selected
                </span>
                <button
                  type="button"
                  onClick={handleAutoFillEligible}
                  className="text-xs font-semibold text-cyan-300 hover:text-cyan-200 cursor-pointer"
                >
                  Auto-Pick
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0b101d] px-3.5 py-2.5 text-xs text-slate-300">
              {selectedTemplate.isCustom ? (
                <span>
                  Custom Card mode: select any <strong>{VERTICAL_MIN_PRODUCTS}–{VERTICAL_MAX_PRODUCTS}</strong> real items across all store categories ({eligibleProducts.length} available).
                </span>
              ) : (
                <span>
                  Locked to <strong>{selectedTemplate.categoryName}</strong> only ({eligibleProducts.length} real item{eligibleProducts.length === 1 ? '' : 's'} currently in this category). Items from other categories cannot be mixed here.
                </span>
              )}
            </div>

            {selectionValidation.message && (
              <p className="text-xs text-amber-300">{selectionValidation.message}</p>
            )}

            {/* Selected Pills */}
            {selectedProducts.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {selectedProducts.map((p) => {
                  const pTitle = getProductTitle(p);
                  return (
                    <div
                      key={p.id}
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#131926] pl-2 pr-1.5 py-1 text-xs text-slate-200"
                    >
                      <span className="truncate max-w-[170px]">{pTitle}</span>
                      <button
                        type="button"
                        onClick={() => handleToggleProduct(String(p.id))}
                        aria-label={`Remove ${pTitle}`}
                        className="text-slate-500 hover:text-red-400 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Search & Custom Category Filter */}
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder={
                    selectedTemplate.isCustom
                      ? 'Search products across all categories...'
                      : `Search ${selectedTemplate.categoryName} products...`
                  }
                  className="w-full bg-[#131926] border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              {selectedTemplate.isCustom && (
                <select
                  value={customCategoryFilter}
                  onChange={(e) => setCustomCategoryFilter(e.target.value)}
                  className="bg-[#131926] border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                >
                  <option value="all">All Categories</option>
                  {ADMIN_PRODUCT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                  <option value="sales">Sales</option>
                </select>
              )}
            </div>

            {/* Product List */}
            <div className="max-h-64 overflow-y-auto space-y-1.5 border border-slate-800 rounded-xl p-2 bg-[#0b101d]">
              {visiblePickerProducts.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-6 px-3">
                  {selectedTemplate.isCustom
                    ? 'No products match your filter.'
                    : `No real catalog products currently found in ${selectedTemplate.categoryName}. You can still customize this card, upload/regenerate its photo, and save it as a Draft until more live ${selectedTemplate.categoryName} products are loaded.`}
                </p>
              ) : (
                visiblePickerProducts.map((p) => {
                  const id = String(p.id);
                  const isPicked = cardState.selectedProductIds.includes(id);
                  const img = getRealProductImage(p);
                  const pTitle = getProductTitle(p);
                  const pricing = getProductPricing(p);
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleToggleProduct(id)}
                      className={`w-full flex items-center justify-between gap-3 p-2 rounded-lg text-left transition-colors cursor-pointer ${
                        isPicked
                          ? 'bg-cyan-500/15 border border-cyan-500/50 text-white'
                          : 'border border-transparent hover:bg-slate-800/70 text-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <ProductMiniThumb src={img} alt={pTitle} />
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

            {/* Verified Canonical Links */}
            {selectedProducts.length > 0 && (
              <div className="pt-2 border-t border-slate-800 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Verified Product Links ({selectedProducts.length})</span>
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
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#131926] hover:border-cyan-500/40 px-2.5 py-1.5 text-[11px] text-slate-200 no-underline"
                      >
                        <span className="truncate">{pTitle}</span>
                        <ExternalLink className="w-3 h-3 text-cyan-300 shrink-0" />
                      </a>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Bottom Editor Save Bar */}
          <div className="bg-[#0e131f] border border-slate-800 p-4 sm:p-5 rounded-2xl flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <p className="text-xs font-semibold text-white truncate">
                Saving: {selectedTemplate.categoryName}{' '}
                <span className="font-mono text-cyan-300">({cardState.id})</span>
              </p>
              <p className="text-[11px] text-slate-400">
                {lastSavedNotice
                  ? lastSavedNotice
                  : isEditorDirty
                  ? 'Unsaved edits — click Save Card to persist in campaign state.'
                  : 'Persists to local campaign state (live D1/R2 untouched).'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleSaveCard('draft')}
                disabled={isSaving}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-700 bg-[#131926] hover:bg-slate-800 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
              >
                {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>Save Draft</span>
              </button>
              <button
                type="button"
                onClick={() => handleSaveCard('active')}
                disabled={isSaving || !selectionValidation.validForPublish}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#C81E2B] hover:bg-[#A21226] disabled:opacity-50 text-xs font-bold text-white cursor-pointer whitespace-nowrap"
              >
                {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
                <span>Save &amp; Publish Active</span>
              </button>
            </div>
          </div>
        </div>

        {/* Right: Single Rounded Vertical Card Live Preview (Sticky on Desktop) */}
        <div className="xl:col-span-5 xl:sticky xl:top-6 space-y-4">
          <div className="bg-[#0e131f] border border-slate-800 p-5 sm:p-6 rounded-2xl space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-white">Live Card Preview</h3>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#131926] border border-slate-800">
                <button
                  type="button"
                  onClick={() => setPreviewMode('desktop')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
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
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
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

            <div className={`mx-auto ${previewMode === 'mobile' ? 'max-w-[320px]' : 'max-w-[340px]'} min-h-[480px] flex flex-col`}>
              <VerticalCategoryCard
                id={cardState.id}
                categoryLabel={cardState.categoryLabel}
                headlineLine1={cardState.headlineLine1}
                headlineLine2={cardState.headlineLine2}
                subtitle={cardState.subtitle}
                topBadge={cardState.topBadge}
                copyPromoCode={cardState.copyPromoEnabled ? cardState.promoCode : undefined}
                photoBadge={cardState.photoBadge}
                themeBgHex={cardState.themeBgHex}
                themeBgBottomHex={cardState.themeBgBottomHex}
                themeSurfaceHex={cardState.themeSurfaceHex}
                photoBadgeBgHex={cardState.photoBadgeBgHex}
                photoBadgeTextHex={cardState.photoBadgeTextHex}
                imageUrl={cardState.imageUrl}
                imageAlt={`${cardState.categoryLabel} lifestyle preview`}
                imagePosition={
                  cardState.mediaSource === 'BUNDLED_EDITORIAL'
                    ? selectedTemplate.imagePosition
                    : 'object-center'
                }
                emptyPhotoHint="No photo assigned yet. Use Upload Photo, Paste URL, or Regenerate Photo."
                interactive={false}
                onCopyPromoCode={(code) => addToast(`Promo code ${code} copied.`, 'success')}
              />
            </div>

            <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
              <span>{STORE_MESSAGING_DEFAULTS.domain}</span>
              <span>
                {STORE_MESSAGING_DEFAULTS.shippingLine} · {STORE_MESSAGING_DEFAULTS.supportLine}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
