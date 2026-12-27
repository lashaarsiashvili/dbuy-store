import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  ImageOff,
  Images,
  Link2,
  Loader2,
  Lock,
  Monitor,
  Pause,
  Pencil,
  Play,
  Plus,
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
  isKnownVerticalTemplateId,
  isVerticalCardStripHiddenLocal,
  loadVerticalCardMediaOverrides,
  loadVerticalCardSandboxState,
  mergeCampaignLists,
  saveVerticalCardMediaOverrides,
  saveVerticalCardSandboxState,
  setVerticalCardStripHiddenLocal,
  splitHeadlineTwoLines,
  validateVerticalCardSelection,
} from '../data/verticalCategoryCards';
import {
  CampaignStatus,
  CollageLayoutStyle,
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
  title: string;
  layoutStyle: CollageLayoutStyle;
  isLegacyOrCustom: boolean;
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

interface MediaTarget {
  id: string;
  template: VerticalCategoryCardTemplate;
  label: string;
  saved?: HomepageCollage;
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
  const isTemplateRecord = !saved || isKnownVerticalTemplateId(saved.id);
  const effectiveCustom = template.isCustom || !isTemplateRecord;
  const eligible = effectiveCustom
    ? catalog
    : getEligibleProductsForTemplate(template, catalog);
  const eligibleIds = new Set(eligible.map((p) => String(p.id)));
  const overrideKey = saved?.id || template.id;
  const override = mediaOverrides[overrideKey];
  const overrideUrl = override?.url ? sanitizeSafeImageUrl(override.url) : '';

  if (saved) {
    const meta = decodeVerticalCardMeta(saved);
    const [line1, line2] = splitHeadlineTwoLines(
      saved.headline || saved.heroTitle,
      isTemplateRecord ? template.headlineLine1 : saved.title || 'Featured',
      isTemplateRecord ? template.headlineLine2 : ''
    );
    const savedIds = (Array.isArray(saved.selectedProductIds) ? saved.selectedProductIds : [])
      .map((id) => String(id).trim())
      .filter((id) =>
        effectiveCustom
          ? Boolean(id)
          : eligibleIds.has(id)
      )
      .slice(0, VERTICAL_MAX_PRODUCTS);

    const serverUrl = sanitizeSafeImageUrl(saved.coverImageUrl);
    let imageUrl = '';
    let mediaSource: VerticalCardMediaSource = 'NONE';
    if (override?.source === 'NONE') {
      imageUrl = '';
      mediaSource = 'NONE';
    } else if (overrideUrl) {
      imageUrl = overrideUrl;
      mediaSource = override.source;
    } else if (serverUrl) {
      imageUrl = serverUrl;
      mediaSource = 'CUSTOM_URL';
    } else if (isTemplateRecord && template.defaultImage) {
      imageUrl = template.defaultImage;
      mediaSource = 'BUNDLED_EDITORIAL';
    }

    const topBadge = (
      saved.badgeText ||
      saved.promoBadge ||
      (isTemplateRecord ? template.topBadge : '')
    ).trim();
    return {
      templateKey: isTemplateRecord ? template.key : 'custom',
      id: saved.id || template.id,
      title: saved.title || template.categoryName,
      layoutStyle: saved.layoutStyle || saved.layoutType || 'vertical-category-card',
      isLegacyOrCustom: !isTemplateRecord,
      status: saved.status || 'draft',
      displayOrder: Number.isFinite(Number(saved.displayOrder))
        ? Number(saved.displayOrder)
        : template.displayOrder,
      categoryLabel: meta.categoryLabel || template.categoryLabel,
      headlineLine1: line1,
      headlineLine2: line2,
      subtitle: (
        saved.subheadline ||
        saved.heroSubtitle ||
        (isTemplateRecord ? template.subtitle : '')
      ).trim(),
      topBadge,
      promoCode: (saved.promoCode || template.copyPromoCode || 'DBUY10').trim().toUpperCase(),
      copyPromoEnabled:
        Boolean(saved.promoCode && topBadge.toLowerCase().includes('code:')) ||
        (isTemplateRecord && Boolean(template.copyPromoCode)),
      photoBadge: (saved.promoTitle || (isTemplateRecord ? template.photoBadge : '')).trim(),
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
  if (override?.source === 'NONE') {
    imageUrl = '';
    mediaSource = 'NONE';
  } else if (overrideUrl) {
    imageUrl = overrideUrl;
    mediaSource = override.source;
  } else if (template.defaultImage) {
    imageUrl = template.defaultImage;
    mediaSource = 'BUNDLED_EDITORIAL';
  }

  return {
    templateKey: template.key,
    id: template.id,
    title: template.isCustom ? 'Custom Card' : `${template.categoryName} Card`,
    layoutStyle: 'vertical-category-card',
    isLegacyOrCustom: false,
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
  const { products, addToast, adminSecretSlug, user, language } = useStore();
  const isKa = language === 'ka';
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
  const [stripHiddenLocal, setStripHiddenLocal] = useState<boolean>(() =>
    isVerticalCardStripHiddenLocal()
  );
  const [remoteSource, setRemoteSource] = useState<string>('');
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
  const [isBulkHiding, setIsBulkHiding] = useState(false);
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
  const [pickerTarget, setPickerTarget] = useState<MediaTarget | null>(null);
  const [pickerSearch, setPickerSearch] = useState('');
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

  const catalogProductsWithImages = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return activeCatalog.filter((p) => {
      const img = getRealProductImage(p);
      if (!img) return false;
      if (!q) return true;
      return (
        getProductTitle(p).toLowerCase().includes(q) ||
        String(p.category || '').toLowerCase().includes(q)
      );
    });
  }, [activeCatalog, pickerSearch]);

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

  // Map saved remote/sandbox campaigns ONLY for the 11 known vcard-* template IDs
  // so legacy/custom campaigns (e.g. multiple rows from D1) are NEVER hidden or collided.
  const savedByTemplateKey = useMemo(() => {
    const map = new Map<VerticalCardCategoryKey, HomepageCollage>();
    for (const c of savedCampaigns) {
      if (!isKnownVerticalTemplateId(c.id)) continue;
      const meta = decodeVerticalCardMeta(c);
      if (!map.has(meta.key)) {
        map.set(meta.key, c);
      }
    }
    return map;
  }, [savedCampaigns]);

  const loadCampaigns = useCallback(async () => {
    setIsLoadingList(true);
    setStripHiddenLocal(isVerticalCardStripHiddenLocal());
    const localSandbox = loadVerticalCardSandboxState().map(normalizeCampaignRecord);
    const result = await safeFetchJson<{
      success: boolean;
      collages?: HomepageCollage[];
      source?: string;
      error?: string;
    }>('/api/collages', {
      method: 'GET',
      credentials: 'include',
      headers: buildAuthHeaders(false),
    });

    if (result.ok && Array.isArray(result.data?.collages)) {
      const src = String(result.data?.source || '');
      setRemoteSource(src);
      const remoteNormalized = result.data.collages.map(normalizeCampaignRecord);
      setSavedCampaigns(
        src === 'd1'
          ? [...remoteNormalized].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
          : mergeCampaignLists(remoteNormalized, localSandbox)
      );
    } else {
      setSavedCampaigns(
        [...localSandbox].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
      );
      if (!result.ok && result.status !== 0 && result.status !== 404) {
        setErrorBanner(result.error || 'Could not refresh remote campaign cards; showing local saved state.');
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

  // Hydrate editor from an explicit saved campaign record (by exact ID)
  const hydrateFromCampaign = useCallback(
    (campaign: HomepageCollage, overridesMap?: VerticalCardMediaOverrideMap) => {
      const meta = decodeVerticalCardMeta(campaign);
      const tpl = getVerticalCardTemplateByKey(meta.key);
      const next = buildInitialCardState(
        tpl,
        campaign,
        overridesMap || mediaOverrides,
        activeCatalog
      );
      setSelectedKey(next.templateKey);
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
    [mediaOverrides, activeCatalog]
  );

  // Re-hydrate editor when user switches category template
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

  const openCampaignEditor = useCallback(
    (campaign: HomepageCollage) => {
      hydrateFromCampaign(campaign);
      window.setTimeout(() => {
        editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 20);
    },
    [hydrateFromCampaign]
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

  const openNewCustomCampaign = useCallback(() => {
    const customTpl = getVerticalCardTemplateByKey('custom');
    const newId = `campaign_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const maxOrder = savedCampaigns.reduce(
      (max, c) => Math.max(max, (Number(c.displayOrder) || 0) + 1),
      0
    );
    setSelectedKey('custom');
    setCardState({
      templateKey: 'custom',
      id: newId,
      title: 'New Storefront Campaign',
      layoutStyle: 'vertical-category-card',
      isLegacyOrCustom: true,
      status: 'active',
      displayOrder: maxOrder,
      categoryLabel: 'FEATURED',
      headlineLine1: 'Curated picks',
      headlineLine2: 'for you',
      subtitle: 'Global tracked shipping · 24/7 support',
      topBadge: 'Code: DBUY10',
      promoCode: 'DBUY10',
      copyPromoEnabled: true,
      photoBadge: 'Limited Offer',
      themeBgHex: customTpl.themeBgHex,
      themeBgBottomHex: customTpl.themeBgBottomHex,
      themeSurfaceHex: customTpl.themeSurfaceHex,
      photoBadgeBgHex: customTpl.photoBadgeBgHex,
      photoBadgeTextHex: customTpl.photoBadgeTextHex,
      imageUrl: '',
      mediaSource: 'NONE',
      selectedProductIds: getDefaultProductIdsForTemplate(customTpl, activeCatalog),
      persisted: false,
    });
    setUrlDraft('');
    setProductSearch('');
    setCustomCategoryFilter('all');
    setMediaError(null);
    setErrorBanner(null);
    setLastSavedNotice(null);
    window.setTimeout(() => {
      editorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 20);
  }, [savedCampaigns, activeCatalog]);

  const hydratedOnceRef = useRef(false);
  useEffect(() => {
    if (!isLoadingList && !hydratedOnceRef.current) {
      hydratedOnceRef.current = true;
      if (savedCampaigns.length > 0) {
        hydrateFromCampaign(savedCampaigns[0]);
      } else {
        hydrateKey(selectedKey);
      }
    }
  }, [isLoadingList, savedCampaigns, hydrateFromCampaign, hydrateKey, selectedKey]);

  // EVERY individual saved storefront campaign row (never collapsed/hidden!)
  const allSavedCardEntries = useMemo(() => {
    return [...savedCampaigns]
      .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
      .map((campaign) => {
        const meta = decodeVerticalCardMeta(campaign);
        const template = getVerticalCardTemplateByKey(meta.key);
        const isEditing = cardState.id === campaign.id;
        const baseView = campaignToVerticalCardView(campaign, mediaOverrides);
        const view = isEditing
          ? {
              ...baseView,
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
            }
          : baseView;
        return { campaign, template, view };
      });
  }, [savedCampaigns, cardState, mediaOverrides]);

  const activeSavedCount = useMemo(
    () => allSavedCardEntries.filter((e) => e.view.status === 'active').length,
    [allSavedCardEntries]
  );

  // All 11 card summaries for the template selector
  const allCardSummaries = useMemo(() => {
    return VERTICAL_CATEGORY_CARD_TEMPLATES.map((template) => {
      const saved = savedByTemplateKey.get(template.key);
      const isEditing = saved ? cardState.id === saved.id : cardState.id === template.id;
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
  }, [savedByTemplateKey, cardState, mediaOverrides, activeCatalog]);

  const isCustomEditor = selectedTemplate.isCustom || cardState.isLegacyOrCustom;

  // Strict product eligibility (locked to single category for the 10 category cards; all categories for Custom/Legacy Cards)
  const eligibleProducts = useMemo(
    () =>
      isCustomEditor
        ? activeCatalog
        : getEligibleProductsForTemplate(selectedTemplate, activeCatalog),
    [isCustomEditor, selectedTemplate, activeCatalog]
  );

  const visiblePickerProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return eligibleProducts.filter((p) => {
      if (isCustomEditor && customCategoryFilter !== 'all') {
        if (!matchesCategory(p, customCategoryFilter)) return false;
      }
      if (!q) return true;
      return (
        getProductTitle(p).toLowerCase().includes(q) ||
        String(p.category || '').toLowerCase().includes(q)
      );
    });
  }, [eligibleProducts, isCustomEditor, customCategoryFilter, productSearch]);

  const selectedProducts = useMemo(
    () =>
      cardState.selectedProductIds
        .map((id) => activeCatalog.find((p) => String(p.id) === String(id)))
        .filter((p): p is Product => Boolean(p)),
    [cardState.selectedProductIds, activeCatalog]
  );

  const selectionValidation = useMemo(() => {
    if (cardState.isLegacyOrCustom && cardState.layoutStyle !== 'vertical-category-card') {
      const count = cardState.selectedProductIds.length;
      if (count < 2) {
        return {
          validForPublish: false,
          count,
          eligibleCount: eligibleProducts.length,
          invalidIds: [],
          message: `Select at least 2 real items to publish this campaign.`,
        };
      }
      return {
        validForPublish: true,
        count,
        eligibleCount: eligibleProducts.length,
        invalidIds: [],
        message: null,
      };
    }
    return validateVerticalCardSelection(
      isCustomEditor ? getVerticalCardTemplateByKey('custom') : selectedTemplate,
      cardState.selectedProductIds,
      activeCatalog
    );
  }, [cardState.isLegacyOrCustom, cardState.layoutStyle, cardState.selectedProductIds, isCustomEditor, selectedTemplate, eligibleProducts.length, activeCatalog]);

  const isEditorDirty = useMemo(() => {
    const savedById = savedCampaigns.find((c) => c.id === cardState.id);
    if (!savedById && cardState.isLegacyOrCustom) return true;
    const baseline = buildInitialCardState(
      selectedTemplate,
      savedById || savedByTemplateKey.get(selectedKey),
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
  }, [savedCampaigns, savedByTemplateKey, selectedKey, selectedTemplate, mediaOverrides, activeCatalog, cardState]);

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

  // Immediately persist a coverImageUrl change to BOTH local state AND /api/collages (D1 on live site!)
  const persistCoverChangeToCampaign = useCallback(
    async (
      target: MediaTarget,
      source: VerticalCardMediaSource,
      coverUrl: string,
      fileName?: string
    ): Promise<{ savedRemotely: boolean; localStored: boolean }> => {
      const safe = source === 'NONE' || source === 'BUNDLED_EDITORIAL' ? '' : sanitizeSafeImageUrl(coverUrl);
      const localStored =
        source === 'BUNDLED_EDITORIAL'
          ? (clearLocalMediaOverride(target.id), true)
          : persistLocalMediaOverride(target.id, source, source === 'NONE' ? '' : safe, fileName);

      const nowIso = new Date().toISOString();
      const existing =
        target.saved || savedCampaigns.find((c) => c.id === target.id);

      let updatedPayload: Partial<HomepageCollage> | null = null;
      if (existing) {
        updatedPayload = {
          ...existing,
          coverImageUrl: safe,
          cover_image_url: safe,
          updatedAt: nowIso,
        };
        const nextList = savedCampaigns.map((c) =>
          c.id === existing.id ? normalizeCampaignRecord(updatedPayload!) : c
        );
        setSavedCampaigns(nextList);
        saveVerticalCardSandboxState(nextList);
      }

      if (cardState.id === target.id) {
        setCardState((prev) => ({
          ...prev,
          imageUrl: source === 'NONE' ? '' : source === 'BUNDLED_EDITORIAL' ? target.template.defaultImage : safe,
          mediaSource: source,
        }));
        setUrlDraft(
          source === 'BUNDLED_EDITORIAL' || source === 'NONE' || safe.startsWith('data:')
            ? ''
            : safe
        );
      }

      let savedRemotely = false;
      if (updatedPayload) {
        const res = await safeFetchJson<{
          success: boolean;
          collages?: HomepageCollage[];
          error?: string;
        }>('/api/collages', {
          method: 'POST',
          credentials: 'include',
          headers: buildAuthHeaders(),
          body: JSON.stringify(updatedPayload),
        });
        if (res.ok && res.data?.success) {
          savedRemotely = true;
          if (Array.isArray(res.data.collages)) {
            const remoteNorm = res.data.collages.map(normalizeCampaignRecord);
            const nextSynced =
              remoteSource === 'd1'
                ? [...remoteNorm].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
                : mergeCampaignLists(remoteNorm, savedCampaigns.map((c) =>
                    c.id === updatedPayload!.id ? normalizeCampaignRecord(updatedPayload!) : c
                  ));
            setSavedCampaigns(nextSynced);
            saveVerticalCardSandboxState(nextSynced);
          }
        }
      }

      window.dispatchEvent(new CustomEvent('dbuy-collages-updated'));
      return { savedRemotely, localStored };
    },
    [
      buildAuthHeaders,
      cardState.id,
      clearLocalMediaOverride,
      persistLocalMediaOverride,
      remoteSource,
      savedCampaigns,
    ]
  );

  // Upload photo bound to exact campaign ID (works for saved legacy/custom cards AND templates)
  const handleUploadPhoto = async (
    target: MediaTarget,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMediaError(null);

    if (!['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(file.type.toLowerCase())) {
      const msg = isKa
        ? 'მხარდაჭერილია მხოლოდ PNG, JPG და WebP სურათები.'
        : 'Only PNG, JPG, and WebP images are supported.';
      setMediaError(msg);
      addToast(msg, 'error');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      const msg = isKa
        ? 'სურათი უნდა იყოს 8 MB ან ნაკლები.'
        : 'Image must be 8 MB or smaller.';
      setMediaError(msg);
      addToast(msg, 'error');
      return;
    }

    setUploadingCardId(target.id);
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

    let finalUrl = dataUrl;
    const uploadRes = await safeFetchJson<{ success: boolean; url?: string }>(
      '/api/collages/upload-cover',
      {
        method: 'POST',
        credentials: 'include',
        headers: buildAuthHeaders(),
        body: JSON.stringify({
          campaignId: target.id,
          mimeType: file.type,
          base64Data: dataUrl,
        }),
      }
    );

    if (uploadRes.ok && uploadRes.data?.success && uploadRes.data.url) {
      const safe = sanitizeSafeImageUrl(uploadRes.data.url);
      if (safe) finalUrl = safe;
    } else {
      finalUrl = await compactImageDataUrlIfLarge(dataUrl, file.type.toLowerCase());
    }

    const { savedRemotely, localStored } = await persistCoverChangeToCampaign(
      target,
      'UPLOADED',
      finalUrl,
      file.name
    );
    setUploadingCardId(null);

    if (savedRemotely) {
      addToast(
        isKa
          ? `„${target.label}“ ქარდის სურათი აიტვირთა და შეინახა საიტზე!`
          : `Image uploaded and saved live for ${target.label}.`,
        'success'
      );
      return;
    }
    if (!localStored) {
      addToast(
        isKa
          ? 'სურათი ჩანს პრევიუში, მაგრამ მეხსიერება სავსეა. სცადეთ URL ან მცირე სურათი.'
          : `Photo previewed for ${target.label}, but browser storage is full. Try a smaller image or Paste URL.`,
        'info'
      );
      return;
    }
    addToast(
      isKa
        ? `სურათი შეიცვალა „${target.label}“ ქარდისთვის (ლოკალურად).`
        : `Photo uploaded for ${target.label}.`,
      'success'
    );
  };

  const applyCustomUrlToTarget = async (
    target: MediaTarget,
    rawUrl: string
  ): Promise<string | null> => {
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      return isKa
        ? 'ჩასვით სწორი https://, /uploads/... ან /api/images/... ლინკი.'
        : 'Paste a valid https://, /uploads/..., or /api/images/... URL.';
    }
    const safe = sanitizeSafeImageUrl(trimmed);
    if (!safe) {
      return isKa
        ? 'დაშვებულია მხოლოდ https://, /uploads/..., /api/images/... ან base64 სურათები.'
        : 'Only https://, /uploads/..., /api/images/..., or base64 image URLs are allowed.';
    }
    setUploadingCardId(target.id);
    const { savedRemotely } = await persistCoverChangeToCampaign(target, 'CUSTOM_URL', safe);
    setUploadingCardId(null);
    setMediaError(null);
    addToast(
      savedRemotely
        ? isKa
          ? `სურათი განახლდა და შეინახა საიტზე (${target.label})!`
          : `Image URL saved live for ${target.label}.`
        : isKa
        ? `სურათის URL მიბმულია (${target.label}).`
        : `Custom URL applied to ${target.label}.`,
      'success'
    );
    return null;
  };

  const handleApplyUrl = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const target: MediaTarget = {
      id: cardState.id,
      template: selectedTemplate,
      label: cardState.categoryLabel || selectedTemplate.categoryName,
      saved: savedCampaigns.find((c) => c.id === cardState.id),
    };
    const err = await applyCustomUrlToTarget(target, urlDraft);
    setMediaError(err);
  };

  const handleApplyPerCardUrl = async (
    target: MediaTarget,
    e: React.FormEvent
  ) => {
    e.preventDefault();
    const err = await applyCustomUrlToTarget(target, perCardUrlDraft);
    if (err) {
      setPerCardUrlError(err);
      addToast(err, 'error');
      return;
    }
    setPerCardUrlError(null);
    setUrlPopoverCardId(null);
    setPerCardUrlDraft('');
  };

  const handlePickCatalogImage = async (product: Product) => {
    if (!pickerTarget) return;
    const imgUrl = sanitizeSafeImageUrl(getRealProductImage(product));
    if (!imgUrl) {
      addToast(isKa ? 'ამ პროდუქტს სურათი არ აქვს.' : 'This product has no valid image.', 'error');
      return;
    }
    const target = pickerTarget;
    setPickerTarget(null);
    setPickerSearch('');
    setUploadingCardId(target.id);
    const { savedRemotely } = await persistCoverChangeToCampaign(target, 'CUSTOM_URL', imgUrl);
    setUploadingCardId(null);
    addToast(
      savedRemotely
        ? isKa
          ? `პროდუქტის სურათი დაყენდა და შეინახა „${target.label}“ ქარდზე!`
          : `Catalog image saved live for ${target.label}.`
        : isKa
        ? `პროდუქტის სურათი დაყენდა „${target.label}“ ქარდზე.`
        : `Catalog image applied to ${target.label}.`,
      'success'
    );
  };

  const handleClearPhoto = async (target: MediaTarget) => {
    setUploadingCardId(target.id);
    const { savedRemotely } = await persistCoverChangeToCampaign(target, 'NONE', '');
    setUploadingCardId(null);
    if (urlPopoverCardId === target.id) {
      setUrlPopoverCardId(null);
      setPerCardUrlDraft('');
      setPerCardUrlError(null);
    }
    addToast(
      savedRemotely
        ? isKa
          ? `სურათი მოშორებულია და განახლებულია საიტზე (${target.label}).`
          : `Image cleared live for ${target.label}.`
        : isKa
        ? `სურათი მოშორებულია (${target.label}).`
        : `Image cleared for ${target.label}.`,
      'info'
    );
  };

  const handleResetPhoto = async (target: MediaTarget) => {
    const isTpl = isKnownVerticalTemplateId(target.id);
    const nextSource: VerticalCardMediaSource =
      isTpl && target.template.defaultImage ? 'BUNDLED_EDITORIAL' : 'NONE';
    setUploadingCardId(target.id);
    await persistCoverChangeToCampaign(
      target,
      nextSource,
      nextSource === 'BUNDLED_EDITORIAL' ? target.template.defaultImage : ''
    );
    setUploadingCardId(null);
    if (urlPopoverCardId === target.id) {
      setUrlPopoverCardId(null);
      setPerCardUrlDraft('');
      setPerCardUrlError(null);
    }
    addToast(
      nextSource === 'BUNDLED_EDITORIAL'
        ? isKa
          ? `${target.label} — დაბრუნდა საწყისი სურათი.`
          : `${target.label} reset to default photo.`
        : isKa
        ? `${target.label} — სურათი გასუფთავდა.`
        : `${target.label} photo cleared.`,
      'info'
    );
  };

  const handleRegeneratePhoto = async (target?: MediaTarget) => {
    const resolvedTarget: MediaTarget = target || {
      id: cardState.id,
      template: selectedTemplate,
      label: cardState.categoryLabel || selectedTemplate.categoryName,
      saved: savedCampaigns.find((c) => c.id === cardState.id),
    };
    const tpl = resolvedTarget.template;
    setMediaError(null);
    setGeneratingCardId(resolvedTarget.id);

    const isCurrent = resolvedTarget.id === cardState.id;
    const saved = resolvedTarget.saved;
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
        campaignId: resolvedTarget.id,
        title: resolvedTarget.label,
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

    if (!result.ok || !result.data?.success || !result.data.url) {
      setGeneratingCardId(null);
      const msg =
        result.error ||
        result.data?.error ||
        'Could not regenerate photo. Check GEMINI_API_KEY configuration or use Upload / Paste URL / Catalog Photo.';
      setMediaError(msg);
      addToast(msg, 'error');
      return;
    }

    const safeUrl = sanitizeSafeImageUrl(result.data.url);
    if (!safeUrl) {
      setGeneratingCardId(null);
      setMediaError('Server returned an invalid generated image URL.');
      return;
    }

    const { savedRemotely } = await persistCoverChangeToCampaign(
      resolvedTarget,
      'AI_GENERATED',
      safeUrl
    );
    setGeneratingCardId(null);

    const refs =
      typeof result.data.referenceImagesUsed === 'number'
        ? result.data.referenceImagesUsed
        : 0;
    addToast(
      savedRemotely
        ? `Generated & saved new photo for ${resolvedTarget.label} (${refs} product ref${refs === 1 ? '' : 's'}).`
        : `Generated new photo for ${resolvedTarget.label}.`,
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
        campaignGoal: `${cardState.categoryLabel || selectedTemplate.categoryName} rounded vertical category card (keep global shipping & 24/7 support messaging, zero physical address)`,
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

    // Strict guard: never save out-of-category items inside a locked single-category template card
    if (!isCustomEditor && selectionValidation.invalidIds.length > 0) {
      const msg = `Category lock violation: remove items outside ${selectedTemplate.categoryName} first.`;
      setErrorBanner(msg);
      addToast(msg, 'error');
      return;
    }

    const nowIso = new Date().toISOString();
    const encodedMeta = encodeVerticalCardMeta({
      key: isCustomEditor ? 'custom' : selectedTemplate.key,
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
      title:
        cardState.title.trim() ||
        headlineCombined.replace(/\n/g, ' ') ||
        selectedTemplate.categoryName,
      status: targetStatus,
      displayOrder: cardState.displayOrder,
      display_order: cardState.displayOrder,
      layoutType: cardState.layoutStyle || 'vertical-category-card',
      layout_type: cardState.layoutStyle || 'vertical-category-card',
      layoutStyle: cardState.layoutStyle || 'vertical-category-card',
      coverImageUrl: safeCoverUrl,
      cover_image_url: safeCoverUrl,
      coverAspectRatio: '4:3',
      cover_aspect_ratio: '4:3',
      coverPalette: 'crimson-navy',
      cover_palette: 'crimson-navy',
      headline: headlineCombined || `${selectedTemplate.headlineLine1}\n${selectedTemplate.headlineLine2}`,
      heroTitle: headlineCombined || `${selectedTemplate.headlineLine1}\n${selectedTemplate.headlineLine2}`,
      subheadline: cardState.subtitle.trim(),
      heroSubtitle: cardState.subtitle.trim(),
      badgeText: cardState.topBadge.trim(),
      promoBadge: cardState.topBadge.trim(),
      promoTitle: cardState.photoBadge.trim(),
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

    if (cardState.mediaSource === 'BUNDLED_EDITORIAL') {
      clearLocalMediaOverride(normalizedLocal.id);
    } else if (cardState.mediaSource === 'NONE') {
      persistLocalMediaOverride(normalizedLocal.id, 'NONE', '');
    } else if (safeCoverUrl) {
      persistLocalMediaOverride(normalizedLocal.id, cardState.mediaSource, safeCoverUrl);
    }

    // If publishing active, also unhide local strip visibility flag so it appears
    if (targetStatus === 'active' && stripHiddenLocal) {
      setStripHiddenLocal(false);
      setVerticalCardStripHiddenLocal(false);
    }

    const localMerged = mergeCampaignLists(savedCampaigns, [normalizedLocal]);
    const localSavedOk = saveVerticalCardSandboxState(localMerged);
    setSavedCampaigns(localMerged);
    setCardState((prev) => ({
      ...prev,
      status: targetStatus,
      persisted: true,
    }));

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
      const synced =
        remoteSource === 'd1'
          ? [...serverList].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
          : mergeCampaignLists(serverList, localMerged);
      setSavedCampaigns(synced);
      saveVerticalCardSandboxState(synced);
      const timeLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setLastSavedNotice(`Saved ${cardState.categoryLabel || normalizedLocal.id} at ${timeLabel}`);
      addToast(
        targetStatus === 'active'
          ? isKa
            ? 'ქარდი შენახულია და გამოქვეყნდა საიტზე!'
            : 'Campaign card saved & published live!'
          : isKa
          ? `ქარდი შენახულია (${targetStatus === 'paused' ? 'დამალული' : 'დრაფტი'}).`
          : `Campaign card saved as ${targetStatus}.`,
        'success'
      );
      window.dispatchEvent(new CustomEvent('dbuy-collages-updated'));
      return;
    }

    if (localSavedOk) {
      const timeLabel = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setLastSavedNotice(`Saved locally (${normalizedLocal.id}) at ${timeLabel}`);
      addToast(
        result.error
          ? `${result.error} (Saved locally for preview)`
          : `${cardState.categoryLabel || normalizedLocal.id} saved in local preview state.`,
        result.error ? 'warning' : 'success'
      );
      window.dispatchEvent(new CustomEvent('dbuy-collages-updated'));
    } else {
      const msg = result.error || result.data?.error || 'Could not save campaign card.';
      setErrorBanner(msg);
      addToast(msg, 'error');
    }
  };

  // Toggle status directly by exact campaign ID (Show / Hide on storefront!)
  const handleToggleCampaignStatus = async (
    campaign: HomepageCollage,
    nextStatus: CampaignStatus
  ) => {
    setIsBusyOrderId(campaign.id);
    const nowIso = new Date().toISOString();
    const updatedLocal = savedCampaigns.map((c) =>
      c.id === campaign.id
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
    if (cardState.id === campaign.id) {
      updateField('status', nextStatus);
    }
    if (nextStatus === 'active' && stripHiddenLocal) {
      setStripHiddenLocal(false);
      setVerticalCardStripHiddenLocal(false);
    }

    const result = await safeFetchJson<{
      success: boolean;
      collages?: HomepageCollage[];
      error?: string;
    }>('/api/collages/status', {
      method: 'POST',
      credentials: 'include',
      headers: buildAuthHeaders(),
      body: JSON.stringify({ id: campaign.id, status: nextStatus }),
    });
    setIsBusyOrderId(null);

    if (result.ok && result.data?.success && Array.isArray(result.data.collages)) {
      const remoteNorm = result.data.collages.map(normalizeCampaignRecord);
      const synced =
        remoteSource === 'd1'
          ? [...remoteNorm].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
          : mergeCampaignLists(remoteNorm, updatedLocal);
      setSavedCampaigns(synced);
      saveVerticalCardSandboxState(synced);
    }
    window.dispatchEvent(new CustomEvent('dbuy-collages-updated'));
    addToast(
      nextStatus === 'paused'
        ? isKa
          ? 'ქარდი დაიმალა საიტიდან!'
          : 'Campaign card hidden from storefront.'
        : isKa
        ? 'ქარდი გამოჩნდა საიტზე!'
        : 'Campaign card is now visible on storefront.',
      'success'
    );
  };

  // Hide or Show ALL cards on the storefront in 1 click
  const handleToggleHideAllCards = async () => {
    setIsBulkHiding(true);
    const shouldHide = !stripHiddenLocal && activeSavedCount > 0;

    if (savedCampaigns.length === 0) {
      // No rows in DB yet: toggle local strip visibility flag cleanly
      const nextHidden = !stripHiddenLocal;
      setStripHiddenLocal(nextHidden);
      setVerticalCardStripHiddenLocal(nextHidden);
      setIsBulkHiding(false);
      addToast(
        nextHidden
          ? isKa
            ? 'კამპანიის ქარდების სექცია დაიმალა საიტიდან.'
            : 'Campaign cards section hidden from storefront.'
          : isKa
          ? 'კამპანიის ქარდების სექცია ისევ ჩანს.'
          : 'Campaign cards section is visible again.',
        'info'
      );
      return;
    }

    if (shouldHide) {
      const activeIds = savedCampaigns
        .filter((c) => c.status === 'active' || c.isActive || c.is_active)
        .map((c) => c.id);
      const nowIso = new Date().toISOString();
      const pausedLocal = savedCampaigns.map((c) =>
        activeIds.includes(c.id)
          ? normalizeCampaignRecord({
              ...c,
              status: 'paused',
              isActive: false,
              is_active: false,
              updatedAt: nowIso,
            })
          : c
      );
      setSavedCampaigns(pausedLocal);
      saveVerticalCardSandboxState(pausedLocal);
      setStripHiddenLocal(true);
      setVerticalCardStripHiddenLocal(true);

      await Promise.all(
        activeIds.map((id) =>
          safeFetchJson('/api/collages/status', {
            method: 'POST',
            credentials: 'include',
            headers: buildAuthHeaders(),
            body: JSON.stringify({ id, status: 'paused' }),
          })
        )
      );
      if (activeIds.includes(cardState.id)) {
        updateField('status', 'paused');
      }
      window.dispatchEvent(new CustomEvent('dbuy-collages-updated'));
      addToast(
        isKa
          ? 'ყველა კამპანიის ქარდი გაქრა საიტიდან!'
          : 'All campaign cards hidden from storefront.',
        'success'
      );
    } else {
      setStripHiddenLocal(false);
      setVerticalCardStripHiddenLocal(false);
      const targetIds = savedCampaigns.map((c) => c.id);
      const nowIso = new Date().toISOString();
      const activeLocal = savedCampaigns.map((c) =>
        normalizeCampaignRecord({
          ...c,
          status: 'active',
          isActive: true,
          is_active: true,
          updatedAt: nowIso,
        })
      );
      setSavedCampaigns(activeLocal);
      saveVerticalCardSandboxState(activeLocal);
      await Promise.all(
        targetIds.map((id) =>
          safeFetchJson('/api/collages/status', {
            method: 'POST',
            credentials: 'include',
            headers: buildAuthHeaders(),
            body: JSON.stringify({ id, status: 'active' }),
          })
        )
      );
      if (targetIds.includes(cardState.id)) {
        updateField('status', 'active');
      }
      window.dispatchEvent(new CustomEvent('dbuy-collages-updated'));
      addToast(
        isKa
          ? 'კამპანიის ქარდები ისევ გამოჩნდა საიტზე!'
          : 'Campaign cards restored on storefront.',
        'success'
      );
    }
    setIsBulkHiding(false);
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
        openCampaignEditor(saved);
        return;
      }
    }

    await handleToggleCampaignStatus(saved, nextStatus);
  };

  const handleDeleteSavedCard = async (id: string, name: string) => {
    setIsBusyOrderId(id);
    const filteredLocal = savedCampaigns.filter((c) => c.id !== id);
    setSavedCampaigns(filteredLocal);
    saveVerticalCardSandboxState(filteredLocal);
    clearLocalMediaOverride(id);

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
      if (filteredLocal.length > 0) {
        hydrateFromCampaign(filteredLocal[0]);
      } else {
        hydrateKey(selectedKey);
      }
    }
    window.dispatchEvent(new CustomEvent('dbuy-collages-updated'));
    addToast(
      isKa
        ? `„${name}“ წაიშალა საიტიდან.`
        : `${name} deleted.`,
      'info'
    );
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

  const handleMoveCampaignOrder = async (campaignId: string, direction: -1 | 1) => {
    const orderedSaved = [...savedCampaigns].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
    const idx = orderedSaved.findIndex((c) => c.id === campaignId);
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
    if (cardState.id === campaignId) {
      updateField('displayOrder', targetIdx);
    }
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
      const remoteNorm = res.data.collages.map(normalizeCampaignRecord);
      const merged =
        remoteSource === 'd1'
          ? [...remoteNorm].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
          : mergeCampaignLists(remoteNorm, reindexed);
      setSavedCampaigns(merged);
      saveVerticalCardSandboxState(merged);
    }
    window.dispatchEvent(new CustomEvent('dbuy-collages-updated'));
    addToast(isKa ? 'რიგითობა განახლდა.' : 'Display order updated.', 'success');
  };

  const handleSwapOrder = async (direction: -1 | 1) => {
    if (!cardState.persisted) {
      updateField('displayOrder', Math.max(0, Math.min(20, cardState.displayOrder + direction)));
      return;
    }
    await handleMoveCampaignOrder(cardState.id, direction);
  };

  const eligibleBadgeTone =
    selectionValidation.validForPublish
      ? 'text-emerald-300'
      : 'text-amber-300';

  return (
    <div className="space-y-6">
      {/* Manager Header */}
      <div className="bg-[#0e131f] border border-slate-800 p-5 sm:p-6 rounded-2xl flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
            {isKa
              ? 'საიტის კამპანიის ქარდების მართვა'
              : 'Storefront Campaign Cards Manager'}
          </h2>
          <p className="text-sm text-slate-400">
            {isKa
              ? 'სრული კონტროლი მთავარ გვერდზე გამოტანილ ყველა კამპანიის ქარდზე: სურათის არჩევა, ტექსტი, დამალვა/ჩვენება და წაშლა.'
              : `Full control over every homepage campaign card: choose images, edit copy, show/hide, reorder, or delete.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isBulkHiding}
            onClick={handleToggleHideAllCards}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border text-xs font-bold cursor-pointer whitespace-nowrap disabled:opacity-50 transition-colors ${
              stripHiddenLocal || (savedCampaigns.length > 0 && activeSavedCount === 0)
                ? 'border-emerald-500/50 bg-emerald-950/40 text-emerald-200 hover:bg-emerald-900/50'
                : 'border-amber-500/50 bg-amber-950/40 text-amber-200 hover:bg-amber-900/50'
            }`}
          >
            {isBulkHiding ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : stripHiddenLocal || (savedCampaigns.length > 0 && activeSavedCount === 0) ? (
              <Eye className="w-3.5 h-3.5" />
            ) : (
              <EyeOff className="w-3.5 h-3.5" />
            )}
            <span>
              {stripHiddenLocal || (savedCampaigns.length > 0 && activeSavedCount === 0)
                ? isKa
                  ? 'ყველა ქარდის ჩვენება'
                  : 'Show Cards on Site'
                : isKa
                ? 'ყველა ქარდის გაქრობა'
                : 'Hide All Cards'}
            </span>
          </button>

          <button
            type="button"
            onClick={openNewCustomCampaign}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-xs font-semibold text-cyan-200 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isKa ? 'ახალი ქარდი' : 'New Card'}</span>
          </button>

          <button
            type="button"
            onClick={loadCampaigns}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-700 bg-[#131926] hover:bg-slate-800 text-xs font-semibold text-slate-200 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingList ? 'animate-spin' : ''}`} />
            <span>{isKa ? 'განახლება' : 'Refresh'}</span>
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

      {/* ALL Live & Saved Storefront Campaign Cards (every DB row individually controllable!) */}
      <div className="bg-[#0e131f] border border-slate-800 p-5 sm:p-6 rounded-2xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-white">
              {isKa
                ? `საიტზე შენახული კამპანიის ქარდები (${allSavedCardEntries.length})`
                : `Saved Storefront Campaign Cards (${allSavedCardEntries.length})`}
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              {isKa
                ? 'თითოეული ქარდი დამოუკიდებლად იმართება: შეცვალეთ სურათი (ატვირთვა / კატალოგიდან / URL / AI / გასუფთავება), დამალეთ ან წაშალეთ.'
                : 'Every saved campaign record is listed individually below. Change images, pause/hide, reorder, edit copy, or delete any card.'}
            </p>
          </div>
          <span className="text-xs text-slate-400 tabular-nums">
            {stripHiddenLocal
              ? isKa
                ? 'სექცია დამალულია საიტზე'
                : 'Section hidden on site'
              : `${activeSavedCount} ${isKa ? 'აქტიური' : 'visible'} · ${allSavedCardEntries.length} ${isKa ? 'სულ' : 'total'}`}
          </span>
        </div>

        {allSavedCardEntries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-700 bg-[#0b101d] p-8 text-center space-y-3">
            <p className="text-sm text-slate-300 font-medium">
              {isLoadingList
                ? isKa
                  ? 'იტვირთება კამპანიის ქარდები...'
                  : 'Loading campaign cards...'
                : isKa
                ? 'შენახული კამპანიის ქარდები ჯერ არ არის.'
                : 'No saved campaign cards in the database yet.'}
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {stripHiddenLocal
                ? isKa
                  ? 'სექცია ამჟამად გაქრობილია საიტიდან.'
                  : 'The campaign strip is currently hidden on the storefront.'
                : isKa
                ? 'აირჩიეთ ქვემოთ შაბლონი ან დააჭირეთ „ახალი ქარდი“, რომ შექმნათ და გამოაქვეყნოთ სასურველი ქარდი.'
                : 'Pick any category template below or click "New Card" to create and publish one.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto pb-2 -mx-1 px-1">
            <div
              className={`grid gap-3.5 ${
                allSavedCardEntries.length <= 4
                  ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
                  : 'grid-flow-col auto-cols-[minmax(270px,305px)]'
              }`}
            >
              {allSavedCardEntries.map(({ campaign, template, view }, idx) => {
                const isCardSelected = cardState.id === campaign.id;
                const isCardUploading = uploadingCardId === campaign.id;
                const isCardGenerating = generatingCardId === campaign.id;
                const isUrlOpen = urlPopoverCardId === campaign.id;
                const isVisible = view.status === 'active' && !stripHiddenLocal;
                const isBusy = isBusyOrderId === campaign.id;
                const hasAnyPhoto = Boolean(view.imageUrl);
                const target: MediaTarget = {
                  id: campaign.id,
                  template,
                  label: view.categoryLabel || campaign.title || template.categoryName,
                  saved: campaign,
                };

                return (
                  <div
                    key={campaign.id}
                    className={`flex flex-col rounded-[24px] p-1.5 border transition-colors ${
                      isCardSelected
                        ? 'border-cyan-400/90 bg-cyan-950/15'
                        : isVisible
                        ? 'border-slate-800 bg-[#111726]'
                        : 'border-amber-500/35 bg-[#12131a] opacity-90'
                    }`}
                  >
                    <div className="min-h-[400px] flex flex-col">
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
                        emptyPhotoHint={
                          isKa
                            ? 'სურათი არ არის არჩეული — გამოიყენეთ ქვემოთ ღილაკები'
                            : 'No photo set — use controls below'
                        }
                        onClick={() => openCampaignEditor(campaign)}
                        onCopyPromoCode={(code) =>
                          addToast(`Promo code ${code} copied.`, 'success')
                        }
                      />
                    </div>

                    {/* Per-Card Full Control Bar (outside card visual) */}
                    <div className="mt-2 px-1 pb-1 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span
                            className={`inline-block text-[10px] font-bold uppercase tracking-wide ${
                              isVisible
                                ? 'text-emerald-300'
                                : view.status === 'paused'
                                ? 'text-amber-300'
                                : 'text-slate-400'
                            }`}
                          >
                            {isVisible
                              ? isKa
                                ? '● ჩანს საიტზე'
                                : '● Visible'
                              : view.status === 'paused'
                              ? isKa
                                ? '○ დამალულია'
                                : '○ Hidden'
                              : isKa
                              ? '○ დრაფტი'
                              : '○ Draft'}
                          </span>
                          <span className="block text-[10px] font-mono text-slate-400 truncate">
                            {campaign.id}
                          </span>
                          <span className="text-[10px] text-slate-500 tabular-nums">
                            {view.productIds.length} {isKa ? 'პროდუქტი' : 'items'}
                            {isCardSelected && isEditorDirty ? ' · Unsaved' : ''}
                          </span>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveCampaignOrder(campaign.id, -1)}
                            title="Move left"
                            className="p-1.5 rounded-lg border border-slate-700 bg-[#0b101d] text-slate-300 hover:text-white disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowLeft className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === allSavedCardEntries.length - 1}
                            onClick={() => handleMoveCampaignOrder(campaign.id, 1)}
                            title="Move right"
                            className="p-1.5 rounded-lg border border-slate-700 bg-[#0b101d] text-slate-300 hover:text-white disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      {/* Primary Show/Hide + Edit + Delete Row */}
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openCampaignEditor(campaign)}
                          className={`flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                            isCardSelected
                              ? 'bg-cyan-500 text-slate-950'
                              : 'bg-slate-800 hover:bg-slate-700 text-white border border-slate-700'
                          }`}
                        >
                          <Pencil className="w-3 h-3" />
                          <span>{isCardSelected ? (isKa ? 'რედაქტირებაში' : 'Editing') : (isKa ? 'რედაქტირება' : 'Edit')}</span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            handleToggleCampaignStatus(
                              campaign,
                              view.status === 'active' ? 'paused' : 'active'
                            )
                          }
                          className={`inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                            view.status === 'active'
                              ? 'border-amber-500/40 bg-amber-950/30 text-amber-200 hover:bg-amber-900/40'
                              : 'border-emerald-500/40 bg-emerald-950/30 text-emerald-200 hover:bg-emerald-900/40'
                          }`}
                        >
                          {view.status === 'active' ? (
                            <>
                              <EyeOff className="w-3 h-3" />
                              <span>{isKa ? 'დამალვა' : 'Hide'}</span>
                            </>
                          ) : (
                            <>
                              <Eye className="w-3 h-3" />
                              <span>{isKa ? 'ჩვენება' : 'Show'}</span>
                            </>
                          )}
                        </button>

                        {pendingDeleteId === campaign.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDeleteSavedCard(campaign.id, target.label)}
                              className="px-2 py-1.5 rounded-lg bg-red-600 text-[10px] font-bold text-white cursor-pointer"
                            >
                              {isKa ? 'დიახ' : 'Del'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDeleteId(null)}
                              className="px-1.5 py-1.5 rounded-lg border border-slate-700 text-[10px] text-slate-300 cursor-pointer"
                            >
                              {isKa ? 'არა' : 'No'}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setPendingDeleteId(campaign.id)}
                            title={isKa ? 'ქარდის წაშლა' : 'Delete card'}
                            className="p-1.5 rounded-lg border border-slate-700/80 bg-[#0b101d] text-slate-400 hover:text-red-300 hover:border-red-500/40 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {/* Image Action Buttons: Upload / Catalog / URL / Regen / Clear */}
                      <input
                        ref={(el) => {
                          stripFileRefs.current[campaign.id] = el;
                        }}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => handleUploadPhoto(target, e)}
                        className="hidden"
                      />

                      <div className="grid grid-cols-5 gap-1">
                        <button
                          type="button"
                          disabled={isCardUploading}
                          onClick={() => stripFileRefs.current[campaign.id]?.click()}
                          title={isKa ? 'სურათის ატვირთვა' : 'Upload photo'}
                          className="inline-flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-lg border border-slate-700/80 bg-[#0b101d] hover:bg-slate-800 disabled:opacity-50 text-[9px] font-medium text-slate-200 cursor-pointer"
                        >
                          {isCardUploading ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Upload className="w-3 h-3" />
                          )}
                          <span>{isKa ? 'ატვირთვა' : 'Upload'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setPickerTarget(target);
                            setPickerSearch('');
                          }}
                          title={isKa ? 'კატალოგიდან არჩევა' : 'Pick from catalog'}
                          className="inline-flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-lg border border-slate-700/80 bg-[#0b101d] hover:bg-slate-800 text-[9px] font-medium text-slate-200 cursor-pointer"
                        >
                          <Images className="w-3 h-3" />
                          <span>{isKa ? 'კატალოგი' : 'Catalog'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            if (isUrlOpen) {
                              setUrlPopoverCardId(null);
                              setPerCardUrlError(null);
                            } else {
                              setUrlPopoverCardId(campaign.id);
                              setPerCardUrlDraft(
                                hasAnyPhoto && !view.imageUrl.startsWith('data:')
                                  ? view.imageUrl
                                  : ''
                              );
                              setPerCardUrlError(null);
                            }
                          }}
                          title={isKa ? 'სურათის URL' : 'Paste image URL'}
                          className={`inline-flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-lg border text-[9px] font-medium cursor-pointer ${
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
                          onClick={() => handleRegeneratePhoto(target)}
                          title={isKa ? 'AI სურათი' : 'Regenerate AI photo'}
                          className="inline-flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-lg border border-red-500/40 bg-red-950/30 hover:bg-red-900/40 disabled:opacity-50 text-[9px] font-medium text-red-100 cursor-pointer"
                        >
                          {isCardGenerating ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Sparkles className="w-3 h-3" />
                          )}
                          <span>AI</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleClearPhoto(target)}
                          title={isKa ? 'სურათის მოშორება' : 'Clear image'}
                          className={`inline-flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-lg border text-[9px] font-medium cursor-pointer ${
                            hasAnyPhoto
                              ? 'border-slate-600 bg-[#0b101d] hover:bg-slate-800 text-amber-200'
                              : 'border-slate-800 bg-[#0b101d] hover:bg-slate-800 text-slate-500'
                          }`}
                        >
                          <ImageOff className="w-3 h-3" />
                          <span>{isKa ? 'გასუფთ.' : 'Clear'}</span>
                        </button>
                      </div>

                      {isUrlOpen && (
                        <form
                          onSubmit={(e) => handleApplyPerCardUrl(target, e)}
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
                              {isKa ? 'შენახვა' : 'Apply URL'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setUrlPopoverCardId(null);
                                setPerCardUrlError(null);
                              }}
                              className="px-2.5 py-1 rounded-md border border-slate-700 text-[11px] text-slate-300 hover:text-white cursor-pointer"
                            >
                              {isKa ? 'გაუქმება' : 'Cancel'}
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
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
                      onChange={(e) =>
                        handleUploadPhoto(
                          {
                            id: saved?.id || template.id,
                            template,
                            label: template.categoryName,
                            saved,
                          },
                          e
                        )
                      }
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => (saved ? openCampaignEditor(saved) : openCardEditor(template.key))}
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
                    01. {cardState.isLegacyOrCustom ? (cardState.categoryLabel || cardState.title) : selectedTemplate.categoryName} Card Details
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
                  {isCustomEditor
                    ? 'Custom / Campaign Card mode — mix real items from any store categories.'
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

            {/* Primary Action Buttons: Upload / Catalog Photo / Regenerate / Clear / Reset */}
            <div className="flex flex-wrap gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) =>
                  handleUploadPhoto(
                    {
                      id: cardState.id,
                      template: selectedTemplate,
                      label: cardState.categoryLabel || selectedTemplate.categoryName,
                      saved: savedCampaigns.find((c) => c.id === cardState.id),
                    },
                    e
                  )
                }
                className="hidden"
              />
              <button
                type="button"
                disabled={isUploadingMedia}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-slate-700 bg-[#131926] hover:bg-slate-800 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
              >
                {isUploadingMedia ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                <span>{isKa ? 'სურათის ატვირთვა' : 'Upload Photo'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setPickerTarget({
                    id: cardState.id,
                    template: selectedTemplate,
                    label: cardState.categoryLabel || selectedTemplate.categoryName,
                    saved: savedCampaigns.find((c) => c.id === cardState.id),
                  });
                  setPickerSearch('');
                }}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-xs font-semibold text-cyan-200 cursor-pointer whitespace-nowrap"
              >
                <Images className="w-3.5 h-3.5" />
                <span>{isKa ? 'კატალოგიდან არჩევა' : 'Catalog Photo'}</span>
              </button>

              <button
                type="button"
                disabled={isGeneratingMedia}
                onClick={() => handleRegeneratePhoto()}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-[#C81E2B] to-[#8B0D1F] hover:from-[#b91c1c] hover:to-[#7f1d1d] disabled:opacity-50 text-xs font-bold text-white cursor-pointer whitespace-nowrap"
              >
                {isGeneratingMedia ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>{isGeneratingMedia ? 'Regenerating...' : isKa ? 'AI გენერაცია' : 'Regenerate Photo'}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  handleClearPhoto({
                    id: cardState.id,
                    template: selectedTemplate,
                    label: cardState.categoryLabel || selectedTemplate.categoryName,
                    saved: savedCampaigns.find((c) => c.id === cardState.id),
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-amber-500/40 bg-amber-950/20 hover:bg-amber-900/30 text-xs font-semibold text-amber-200 cursor-pointer whitespace-nowrap"
              >
                <ImageOff className="w-3.5 h-3.5" />
                <span>{isKa ? 'სურათის მოშორება' : 'Clear Image'}</span>
              </button>

              {isKnownVerticalTemplateId(cardState.id) && (
                <button
                  type="button"
                  onClick={() =>
                    handleResetPhoto({
                      id: cardState.id,
                      template: selectedTemplate,
                      label: cardState.categoryLabel || selectedTemplate.categoryName,
                      saved: savedCampaigns.find((c) => c.id === cardState.id),
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-700 text-xs font-semibold text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{isKa ? 'საწყისი' : 'Reset'}</span>
                </button>
              )}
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
                {isCustomEditor ? (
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
              {isCustomEditor ? (
                <span>
                  Custom Card mode: select real items across all store categories ({eligibleProducts.length} available).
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
                    isCustomEditor
                      ? 'Search products across all categories...'
                      : `Search ${selectedTemplate.categoryName} products...`
                  }
                  className="w-full bg-[#131926] border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500"
                />
              </div>

              {isCustomEditor && (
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
                  {isCustomEditor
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

      {/* Catalog Product Image Picker Modal */}
      {pickerTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={isKa ? 'კატალოგიდან სურათის არჩევა' : 'Choose catalog photo'}
          onClick={() => setPickerTarget(null)}
        >
          <div
            className="w-full max-w-3xl max-h-[85vh] rounded-2xl border border-slate-700 bg-[#0e131f] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h4 className="text-base font-bold text-white">
                  {isKa ? 'აირჩიეთ სურათი კატალოგიდან' : 'Choose Image from Catalog'}
                </h4>
                <p className="text-xs text-slate-400 mt-0.5">
                  {isKa
                    ? `ქარდი: ${pickerTarget.label} (${pickerTarget.id})`
                    : `Assigning image to: ${pickerTarget.label} (${pickerTarget.id})`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPickerTarget(null)}
                aria-label="Close"
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 border-b border-slate-800">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder={isKa ? 'მოძებნეთ პროდუქტი...' : 'Search products by name or category...'}
                  className="w-full rounded-xl border border-slate-700 bg-[#131926] pl-9 pr-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>

            <div className="p-4 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {catalogProductsWithImages.map((prod) => {
                const img = getRealProductImage(prod);
                const title = getProductTitle(prod);
                return (
                  <button
                    key={prod.id}
                    type="button"
                    onClick={() => handlePickCatalogImage(prod)}
                    className="group rounded-xl border border-slate-800 hover:border-cyan-400 bg-[#131926] overflow-hidden text-left transition-colors cursor-pointer flex flex-col"
                  >
                    <div className="aspect-square w-full bg-white p-2 flex items-center justify-center overflow-hidden">
                      {img?.trim() && (
                        <img
                          src={img.trim()}
                          alt={title}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-200"
                        />
                      )}
                    </div>
                    <div className="p-2 space-y-0.5">
                      <p className="text-[11px] font-semibold text-white line-clamp-2 leading-tight">
                        {title}
                      </p>
                      <p className="text-[10px] text-slate-400 truncate">
                        {String(prod.category || '')}
                      </p>
                    </div>
                  </button>
                );
              })}
              {catalogProductsWithImages.length === 0 && (
                <p className="col-span-full text-center text-xs text-slate-400 py-8">
                  {isKa ? 'სურათიანი პროდუქტი ვერ მოიძებნა.' : 'No products with images match your search.'}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
