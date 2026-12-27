import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Link2,
  Loader2,
  Move,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Save,
  Search,
  Share2,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { Product } from '../types';
import { ADMIN_PRODUCT_CATEGORIES, matchesCategory } from '../data/categoryNavigationData';
import { getProductPricing, getProductTitle, getRealProductImage } from '../utils/collageTypes';
import { InstagramOriginalLogo } from './InstagramLogo';
import { TikTokOriginalLogo } from './TikTokLogo';
import { YouTubeShortsLogo } from './YouTubeLogo';
import {
  ASPECT_RATIO_MAP,
  ASPECT_RATIO_SPECS,
  CAMPAIGN_STATUSES,
  COMPOSITION_BACKGROUNDS,
  COMPOSITION_FRAMES,
  COMPOSITION_TEMPLATES,
  CompositionAspectRatio,
  CompositionBackgroundId,
  CompositionFrameId,
  CompositionSlotTransform,
  CompositionTemplateId,
  EXTERNAL_PLATFORMS,
  ExternalCampaign,
  ExternalCampaignStatus,
  ExternalPlatform,
  PLATFORM_MAP,
  SlotRect,
  buildFullPostText,
  buildPlatformShareUrl,
  buildQuickCaptionFromProducts,
  createDefaultSlotTransform,
  createEmptyCampaign,
  exportCampaignsAsJsonFile,
  formatScheduledDateLabel,
  getCanonicalProductUrl,
  getEligibleRealProducts,
  getProductRealGallery,
  getShortProductTitle,
  loadExternalCampaigns,
  normalizeExternalCampaign,
  saveExternalCampaigns,
  suggestTemplateForCount,
} from '../utils/externalCampaigns';
import {
  LoadedRealImage,
  exportCampaignCompositionPng,
  generateCampaignPreviewDataUrl,
  loadRealImageForCanvas,
  renderCompositionToCanvas,
} from '../utils/externalCampaignCanvas';

type StudioView = 'builder' | 'campaigns' | 'calendar';
type InspectorTab = 'design' | 'post';

const FacebookBrandBadge: React.FC<{ size?: 'xs' | 'sm' | 'md' }> = ({ size = 'sm' }) => {
  const dims =
    size === 'xs'
      ? 'w-5 h-5 rounded-[6px]'
      : size === 'md'
        ? 'w-10 h-10 rounded-[12px]'
        : 'w-7 h-7 rounded-[8px]';
  const iconDims = size === 'xs' ? 'w-3 h-3' : size === 'md' ? 'w-5 h-5' : 'w-4 h-4';
  return (
    <div
      className={`${dims} bg-[#1877F2] text-white flex items-center justify-center shrink-0 shadow-xs`}
      aria-label="Facebook Logo"
    >
      <svg viewBox="0 0 24 24" fill="currentColor" className={iconDims} aria-hidden="true">
        <path d="M13.5 21v-7.5H16l.4-3h-2.9V8.6c0-.9.3-1.5 1.5-1.5h1.5V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.8 1.4-3.8 3.9v2.3H8v3h2.4V21h3.1Z" />
      </svg>
    </div>
  );
};

const PlatformBadgeIcon: React.FC<{ platform: ExternalPlatform; size?: 'xs' | 'sm' | 'md' }> = ({
  platform,
  size = 'sm',
}) => {
  if (platform === 'facebook') return <FacebookBrandBadge size={size} />;
  if (platform === 'instagram') return <InstagramOriginalLogo size={size} showHoverEffect={false} />;
  if (platform === 'tiktok') return <TikTokOriginalLogo size={size} showHoverEffect={false} />;
  return <YouTubeShortsLogo size={size} showHoverEffect={false} />;
};

const STATUS_STYLE_MAP: Record<ExternalCampaignStatus, { text: string; bg: string; dot: string; label: string }> = {
  draft: {
    text: 'text-slate-700 dark:text-slate-300',
    bg: 'bg-slate-100 dark:bg-slate-800',
    dot: 'bg-slate-400',
    label: 'Draft',
  },
  scheduled: {
    text: 'text-amber-700 dark:text-amber-300',
    bg: 'bg-amber-50 dark:bg-amber-950/60',
    dot: 'bg-amber-500',
    label: 'Scheduled',
  },
  published: {
    text: 'text-emerald-700 dark:text-emerald-300',
    bg: 'bg-emerald-50 dark:bg-emerald-950/60',
    dot: 'bg-emerald-500',
    label: 'Published',
  },
  paused: {
    text: 'text-rose-700 dark:text-rose-300',
    bg: 'bg-rose-50 dark:bg-rose-950/60',
    dot: 'bg-rose-500',
    label: 'Paused',
  },
};

function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDateKeyFromScheduled(scheduledAt: string): string {
  if (!scheduledAt) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(scheduledAt)) {
    return scheduledAt.slice(0, 10);
  }
  const parsed = new Date(scheduledAt);
  if (Number.isNaN(parsed.getTime())) return '';
  return toDateKey(parsed);
}

function getTimeFromScheduled(scheduledAt: string): string {
  if (!scheduledAt) return '12:00';
  const match = scheduledAt.match(/T(\d{2}:\d{2})/);
  return match ? match[1] : '12:00';
}

export const ExternalCampaignsStudio: React.FC<{ isKa?: boolean }> = ({ isKa = false }) => {
  const { products, addToast } = useStore();

  // Strictly read-only eligible real catalog products with real images only
  const eligibleProducts = useMemo(() => getEligibleRealProducts(products), [products]);
  const excludedProductsCount = Math.max(0, products.length - eligibleProducts.length);
  const productsById = useMemo(
    () => new Map<string, Product>(eligibleProducts.map((p) => [String(p.id), p])),
    [eligibleProducts]
  );

  // Local campaign state (strictly isolated from D1/R2 products and Firebase)
  const [campaigns, setCampaigns] = useState<ExternalCampaign[]>(() => loadExternalCampaigns());
  const [draft, setDraft] = useState<ExternalCampaign>(() => createEmptyCampaign('instagram'));
  const [isEditingExisting, setIsEditingExisting] = useState(false);

  // Workspace navigation
  const [activeView, setActiveView] = useState<StudioView>('builder');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('design');

  // Product picker filters
  const [productSearch, setProductSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');

  // Campaign list filters
  const [campaignSearch, setCampaignSearch] = useState('');
  const [platformFilter, setPlatformFilter] = useState<'all' | ExternalPlatform>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ExternalCampaignStatus>('all');

  // Calendar state
  const [calendarMonth, setCalendarMonth] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedCalendarCampaignId, setSelectedCalendarCampaignId] = useState<string | null>(null);

  // Interactive Canvas state
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const slotRectsRef = useRef<SlotRect[]>([]);
  const dragStateRef = useRef<{
    slotIndex: number;
    startClientX: number;
    startClientY: number;
    startOffsetX: number;
    startOffsetY: number;
  } | null>(null);
  const [selectedSlotIndex, setSelectedSlotIndex] = useState<number | null>(0);
  const [imagesByUrl, setImagesByUrl] = useState<Map<string, LoadedRealImage>>(() => new Map());
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [exportWarning, setExportWarning] = useState<string | null>(null);

  // Copy feedback & delete confirmation modal
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExternalCampaign | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  // Persist campaigns whenever modified
  useEffect(() => {
    saveExternalCampaigns(campaigns);
  }, [campaigns]);

  // Filtered eligible real products for picker
  const filteredProducts = useMemo(() => {
    const query = productSearch.trim().toLowerCase();
    return eligibleProducts.filter((prod) => {
      if (categoryFilter !== 'All' && !matchesCategory(prod, categoryFilter)) {
        return false;
      }
      if (!query) return true;
      const title = getProductTitle(prod).toLowerCase();
      const id = String(prod.id).toLowerCase();
      const category = String(prod.category || '').toLowerCase();
      return title.includes(query) || id.includes(query) || category.includes(query);
    });
  }, [eligibleProducts, productSearch, categoryFilter]);

  // Load real product images for active composition slots
  const activeImageUrlsKey = useMemo(
    () => draft.composition.slots.map((s) => s.imageUrl).join('|'),
    [draft.composition.slots]
  );

  useEffect(() => {
    let cancelled = false;
    const urls: string[] = Array.from(
      new Set<string>(draft.composition.slots.map((s) => s.imageUrl.trim()).filter(Boolean))
    );
    if (urls.length === 0) return;

    urls.forEach((url: string) => {
      if (imagesByUrl.has(url)) return;
      loadRealImageForCanvas(url).then((loaded) => {
        if (cancelled || !loaded) return;
        setImagesByUrl((prev) => {
          if (prev.has(url)) return prev;
          const next = new Map(prev);
          next.set(url, loaded);
          return next;
        });
      });
    });

    return () => {
      cancelled = true;
    };
  }, [activeImageUrlsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Re-render live interactive Canvas whenever composition or images change
  useEffect(() => {
    if (activeView !== 'builder') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const result = renderCompositionToCanvas({
      canvas,
      composition: draft.composition,
      productsById,
      imagesByUrl,
      selectedSlotIndex,
      showSelectionOutline: draft.composition.slots.length > 0,
      pixelScale: 0.72,
    });
    slotRectsRef.current = result.slotRects;
    setExportWarning(
      !result.exportSafe && draft.composition.slots.length > 0
        ? 'One or more external images loaded without CORS headers. PNG export requires /api/image-proxy on Cloudflare Pages or R2 CORS.'
        : null
    );
  }, [activeView, draft.composition, productsById, imagesByUrl, selectedSlotIndex]);

  // Keep selectedSlotIndex valid
  useEffect(() => {
    if (draft.composition.slots.length === 0) {
      setSelectedSlotIndex(null);
    } else if (selectedSlotIndex === null || selectedSlotIndex >= draft.composition.slots.length) {
      setSelectedSlotIndex(0);
    }
  }, [draft.composition.slots.length, selectedSlotIndex]);

  const selectedSlot =
    selectedSlotIndex !== null ? draft.composition.slots[selectedSlotIndex] ?? null : null;
  const selectedSlotProduct = selectedSlot ? productsById.get(selectedSlot.productId) ?? null : null;
  const selectedSlotGallery = useMemo(
    () => getProductRealGallery(selectedSlotProduct),
    [selectedSlotProduct]
  );

  // Selected product list in order
  const selectedProductsOrdered = useMemo(
    () =>
      draft.composition.slots
        .map((s) => productsById.get(s.productId))
        .filter((p): p is Product => Boolean(p)),
    [draft.composition.slots, productsById]
  );

  // --- Copy helper ---
  const copyText = useCallback(
    async (text: string, key: string, label: string) => {
      try {
        await navigator.clipboard.writeText(text);
        setCopiedKey(key);
        addToast(isKa ? `${label} დაკოპირდა` : `${label} copied`, 'success');
        setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
      } catch {
        addToast(isKa ? 'კოპირება ვერ მოხერხდა' : 'Copy failed — select text manually', 'error');
      }
    },
    [addToast, isKa]
  );

  // --- Composition slot management ---
  const handleToggleProduct = (product: Product) => {
    const id = String(product.id);
    const existingIndex = draft.composition.slots.findIndex((s) => s.productId === id);

    if (existingIndex !== -1) {
      const nextSlots = draft.composition.slots.filter((_, i) => i !== existingIndex);
      setDraft((prev) => ({
        ...prev,
        productIds: nextSlots.map((s) => s.productId),
        composition: {
          ...prev.composition,
          slots: nextSlots,
        },
        updatedAt: new Date().toISOString(),
      }));
      setSelectedSlotIndex(nextSlots.length > 0 ? Math.min(existingIndex, nextSlots.length - 1) : null);
      return;
    }

    if (draft.composition.slots.length >= 6) {
      addToast(
        isKa ? 'შეგიძლიათ აირჩიოთ მაქსიმუმ 6 პროდუქტი' : 'Maximum 6 products per composition',
        'warning'
      );
      return;
    }

    const newSlot = createDefaultSlotTransform(product);
    const nextSlots = [...draft.composition.slots, newSlot];
    const shouldAutoTemplate =
      nextSlots.length === 1 ||
      (draft.composition.templateId === 'single-hero' && nextSlots.length === 2) ||
      (draft.composition.templateId === 'split-2' && nextSlots.length === 3) ||
      (draft.composition.templateId === 'collage-3' && nextSlots.length === 4) ||
      (draft.composition.templateId === 'grid-2x2' && nextSlots.length === 5);

    const nextTemplate = shouldAutoTemplate
      ? suggestTemplateForCount(nextSlots.length)
      : draft.composition.templateId;

    setDraft((prev) => {
      const nextCta =
        prev.composition.slots.length === 0 ? getCanonicalProductUrl(product) : prev.ctaLink;
      return {
        ...prev,
        productIds: nextSlots.map((s) => s.productId),
        ctaLink: nextCta,
        composition: {
          ...prev.composition,
          templateId: nextTemplate,
          slots: nextSlots,
        },
        updatedAt: new Date().toISOString(),
      };
    });
    setSelectedSlotIndex(nextSlots.length - 1);
  };

  const handleMoveSlot = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= draft.composition.slots.length) return;
    const nextSlots = [...draft.composition.slots];
    const [item] = nextSlots.splice(index, 1);
    nextSlots.splice(target, 0, item);
    setDraft((prev) => ({
      ...prev,
      productIds: nextSlots.map((s) => s.productId),
      composition: { ...prev.composition, slots: nextSlots },
      updatedAt: new Date().toISOString(),
    }));
    setSelectedSlotIndex(target);
  };

  const handleRemoveSlot = (index: number) => {
    const nextSlots = draft.composition.slots.filter((_, i) => i !== index);
    setDraft((prev) => ({
      ...prev,
      productIds: nextSlots.map((s) => s.productId),
      composition: { ...prev.composition, slots: nextSlots },
      updatedAt: new Date().toISOString(),
    }));
    setSelectedSlotIndex(nextSlots.length > 0 ? Math.min(index, nextSlots.length - 1) : null);
  };

  const updateSelectedSlot = (patch: Partial<CompositionSlotTransform>) => {
    if (selectedSlotIndex === null) return;
    setDraft((prev) => {
      const nextSlots = prev.composition.slots.map((s, i) =>
        i === selectedSlotIndex ? { ...s, ...patch } : s
      );
      return {
        ...prev,
        composition: { ...prev.composition, slots: nextSlots },
        updatedAt: new Date().toISOString(),
      };
    });
  };

  const handleResetSlotTransform = () => {
    updateSelectedSlot({ offsetX: 0, offsetY: 0, scale: 1 });
  };

  // --- Pointer drag & drop directly on Canvas ---
  const mapPointerToCanvasCoords = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const spec = ASPECT_RATIO_MAP[draft.composition.aspectRatio];
    const x = ((clientX - rect.left) / rect.width) * spec.width;
    const y = ((clientY - rect.top) / rect.height) * spec.height;
    return { x, y, rect };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = mapPointerToCanvasCoords(e.clientX, e.clientY);
    if (!pt) return;
    const rects = slotRectsRef.current;
    const hitIndex = rects.findIndex(
      (r) => pt.x >= r.x && pt.x <= r.x + r.w && pt.y >= r.y && pt.y <= r.y + r.h
    );
    if (hitIndex === -1) return;

    const slot = draft.composition.slots[hitIndex];
    if (!slot) return;

    setSelectedSlotIndex(hitIndex);
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      slotIndex: hitIndex,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startOffsetX: slot.offsetX,
      startOffsetY: slot.offsetY,
    };
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragStateRef.current;
    const canvas = canvasRef.current;
    if (!drag || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const spec = ASPECT_RATIO_MAP[draft.composition.aspectRatio];
    const slotRect = slotRectsRef.current[drag.slotIndex];
    if (!slotRect) return;

    const dxCanvas = ((e.clientX - drag.startClientX) / rect.width) * spec.width;
    const dyCanvas = ((e.clientY - drag.startClientY) / rect.height) * spec.height;

    const nextOffsetX = Math.max(
      -100,
      Math.min(100, Math.round(drag.startOffsetX + (dxCanvas / Math.max(1, slotRect.w * 0.55)) * 100))
    );
    const nextOffsetY = Math.max(
      -100,
      Math.min(100, Math.round(drag.startOffsetY + (dyCanvas / Math.max(1, slotRect.h * 0.55)) * 100))
    );

    setDraft((prev) => ({
      ...prev,
      composition: {
        ...prev.composition,
        slots: prev.composition.slots.map((s, i) =>
          i === drag.slotIndex ? { ...s, offsetX: nextOffsetX, offsetY: nextOffsetY } : s
        ),
      },
      updatedAt: new Date().toISOString(),
    }));
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragStateRef.current) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if not captured
      }
      dragStateRef.current = null;
    }
  };

  // --- Platform switching ---
  const handleSelectPlatform = (platform: ExternalPlatform, syncAspectRatio = false) => {
    const meta = PLATFORM_MAP[platform];
    setDraft((prev) => ({
      ...prev,
      platform,
      composition: syncAspectRatio
        ? { ...prev.composition, aspectRatio: meta.defaultAspectRatio }
        : prev.composition,
      updatedAt: new Date().toISOString(),
    }));
  };

  // --- Save / New / Duplicate / Status / Delete campaign ---
  const handleStartNewCampaign = () => {
    setDraft(createEmptyCampaign(draft.platform));
    setIsEditingExisting(false);
    setSelectedSlotIndex(null);
    setActiveView('builder');
  };

  const handleSaveCampaign = async () => {
    if (draft.composition.slots.length === 0) {
      addToast(
        isKa ? 'ჯერ აირჩიეთ მინიმუმ 1 რეალური პროდუქტი' : 'Select at least 1 real product first',
        'warning'
      );
      return;
    }

    setIsSaving(true);
    try {
      const previewDataUrl = await generateCampaignPreviewDataUrl(
        draft.composition,
        eligibleProducts
      );
      const fallbackTitle =
        draft.title.trim() ||
        getShortProductTitle(productsById.get(draft.composition.slots[0].productId), 40) ||
        `${PLATFORM_MAP[draft.platform].name} Campaign`;

      const record: ExternalCampaign = {
        ...draft,
        title: fallbackTitle,
        productIds: draft.composition.slots.map((s) => s.productId),
        previewDataUrl: previewDataUrl || draft.previewDataUrl,
        updatedAt: new Date().toISOString(),
        status:
          draft.scheduledAt && draft.status === 'draft' ? 'scheduled' : draft.status,
      };

      setCampaigns((prev) => {
        const exists = prev.some((c) => c.id === record.id);
        if (exists) {
          return prev.map((c) => (c.id === record.id ? record : c));
        }
        return [record, ...prev];
      });
      setDraft(record);
      setIsEditingExisting(true);
      addToast(
        isKa
          ? 'კამპანია შენახულია (კატალოგი და D1/R2 ხელუხლებელია)'
          : 'Campaign saved locally (live D1/R2 products untouched)',
        'success'
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleEditCampaign = (campaign: ExternalCampaign) => {
    setDraft(normalizeExternalCampaign(campaign));
    setIsEditingExisting(true);
    setSelectedSlotIndex(campaign.composition.slots.length > 0 ? 0 : null);
    setActiveView('builder');
  };

  const handleDuplicateCampaign = (campaign: ExternalCampaign) => {
    const now = new Date().toISOString();
    const copy: ExternalCampaign = {
      ...normalizeExternalCampaign(campaign),
      id: `ext-camp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: `${campaign.title || 'Campaign'} (Copy)`,
      status: 'draft',
      scheduledAt: '',
      createdAt: now,
      updatedAt: now,
    };
    setCampaigns((prev) => [copy, ...prev]);
    addToast(isKa ? 'კამპანია დაკოპირდა (Draft)' : 'Campaign duplicated as Draft', 'success');
  };

  const handleUpdateCampaignStatus = (campaignId: string, status: ExternalCampaignStatus) => {
    const now = new Date().toISOString();
    setCampaigns((prev) =>
      prev.map((c) => (c.id === campaignId ? { ...c, status, updatedAt: now } : c))
    );
    if (draft.id === campaignId) {
      setDraft((prev) => ({ ...prev, status, updatedAt: now }));
    }
    addToast(`Status updated to ${STATUS_STYLE_MAP[status].label}`, 'info');
  };

  const handleTogglePauseResume = (campaign: ExternalCampaign) => {
    const nextStatus: ExternalCampaignStatus =
      campaign.status === 'paused'
        ? campaign.scheduledAt
          ? 'scheduled'
          : 'published'
        : 'paused';
    handleUpdateCampaignStatus(campaign.id, nextStatus);
  };

  const handleRescheduleCampaign = (campaignId: string, scheduledAt: string) => {
    const now = new Date().toISOString();
    setCampaigns((prev) =>
      prev.map((c) =>
        c.id === campaignId
          ? {
              ...c,
              scheduledAt,
              status: scheduledAt && c.status === 'draft' ? 'scheduled' : c.status,
              updatedAt: now,
            }
          : c
      )
    );
    if (draft.id === campaignId) {
      setDraft((prev) => ({
        ...prev,
        scheduledAt,
        status: scheduledAt && prev.status === 'draft' ? 'scheduled' : prev.status,
        updatedAt: now,
      }));
    }
    addToast(scheduledAt ? 'Schedule updated' : 'Schedule cleared', 'success');
  };

  const confirmDeleteCampaign = () => {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    setCampaigns((prev) => prev.filter((c) => c.id !== id));
    if (selectedCalendarCampaignId === id) {
      setSelectedCalendarCampaignId(null);
    }
    if (draft.id === id) {
      setDraft(createEmptyCampaign(draft.platform));
      setIsEditingExisting(false);
    }
    setDeleteTarget(null);
    addToast(
      isKa
        ? 'კამპანია წაიშალა (პროდუქტები ხელუხლებელია)'
        : 'Campaign deleted (catalog products untouched)',
      'info'
    );
  };

  const handleDownloadPng = async (campaign: ExternalCampaign) => {
    if (campaign.composition.slots.length === 0) {
      addToast('Select at least 1 real product before exporting PNG', 'warning');
      return;
    }
    setIsExportingPng(true);
    try {
      const result = await exportCampaignCompositionPng(campaign, eligibleProducts);
      if (result.ok) {
        addToast(`Downloaded ${result.filename}`, 'success');
      } else {
        addToast((result as { ok: false; error: string }).error, 'error');
      }
    } finally {
      setIsExportingPng(false);
    }
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const rows = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.campaigns) ? parsed.campaigns : [];
      if (rows.length === 0) {
        addToast('No campaigns found in JSON file', 'warning');
        return;
      }
      const normalized: ExternalCampaign[] = rows.map((row: unknown) =>
        normalizeExternalCampaign(row)
      );
      setCampaigns((prev) => {
        const byId = new Map<string, ExternalCampaign>(prev.map((c) => [c.id, c]));
        for (const item of normalized) {
          byId.set(item.id, item);
        }
        return Array.from(byId.values()).sort(
          (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)
        );
      });
      addToast(`Imported ${normalized.length} campaign(s)`, 'success');
    } catch {
      addToast('Invalid campaign backup JSON file', 'error');
    }
  };

  // --- Filtered Campaigns ---
  const filteredCampaigns = useMemo(() => {
    const q = campaignSearch.trim().toLowerCase();
    return campaigns.filter((c) => {
      if (platformFilter !== 'all' && c.platform !== platformFilter) return false;
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.caption.toLowerCase().includes(q) ||
        c.hashtags.toLowerCase().includes(q) ||
        PLATFORM_MAP[c.platform].handle.toLowerCase().includes(q)
      );
    });
  }, [campaigns, campaignSearch, platformFilter, statusFilter]);

  // --- Calendar matrix ---
  const calendarDays = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const startWeekday = firstDay.getDay(); // 0=Sun
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: { date: Date; key: string; inMonth: boolean }[] = [];

    for (let i = startWeekday - 1; i >= 0; i--) {
      const d = new Date(year, month, -i);
      cells.push({ date: d, key: toDateKey(d), inMonth: false });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const date = new Date(year, month, d);
      cells.push({ date, key: toDateKey(date), inMonth: true });
    }
    while (cells.length % 7 !== 0) {
      const last = cells[cells.length - 1].date;
      const next = new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1);
      cells.push({ date: next, key: toDateKey(next), inMonth: false });
    }
    return cells;
  }, [calendarMonth]);

  const campaignsByDateKey = useMemo(() => {
    const map = new Map<string, ExternalCampaign[]>();
    for (const camp of campaigns) {
      const key = getDateKeyFromScheduled(camp.scheduledAt);
      if (!key) continue;
      const arr = map.get(key) || [];
      arr.push(camp);
      map.set(key, arr);
    }
    map.forEach((arr) => {
      arr.sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));
    });
    return map;
  }, [campaigns]);

  const unscheduledCampaigns = useMemo(
    () => campaigns.filter((c) => !getDateKeyFromScheduled(c.scheduledAt)),
    [campaigns]
  );

  const selectedCalendarCampaign = useMemo(
    () => campaigns.find((c) => c.id === selectedCalendarCampaignId) || null,
    [campaigns, selectedCalendarCampaignId]
  );

  const statusCounts = useMemo(() => {
    const counts = { all: campaigns.length, draft: 0, scheduled: 0, published: 0, paused: 0 };
    for (const c of campaigns) {
      counts[c.status] += 1;
    }
    return counts;
  }, [campaigns]);

  const activePlatformMeta = PLATFORM_MAP[draft.platform];
  const activeAspectSpec = ASPECT_RATIO_MAP[draft.composition.aspectRatio];
  const todayKey = toDateKey(new Date());

  // Dynamic preview container sizing so 9:16, 4:5, 1:1, and 16:9 all look balanced without overflow
  const canvasWrapperStyle = useMemo<React.CSSProperties>(() => {
    const ratio = activeAspectSpec.width / activeAspectSpec.height;
    if (ratio < 0.7) return { aspectRatio: `${activeAspectSpec.width} / ${activeAspectSpec.height}`, maxWidth: '340px' };
    if (ratio < 0.95) return { aspectRatio: `${activeAspectSpec.width} / ${activeAspectSpec.height}`, maxWidth: '420px' };
    if (ratio > 1.3) return { aspectRatio: `${activeAspectSpec.width} / ${activeAspectSpec.height}`, maxWidth: '100%' };
    return { aspectRatio: `${activeAspectSpec.width} / ${activeAspectSpec.height}`, maxWidth: '480px' };
  }, [activeAspectSpec]);

  return (
    <div className="space-y-5">
      {/* Studio Top Bar */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {isKa ? 'გარე კამპანიების სტუდია' : 'External Campaigns Studio'}
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>Facebook (DbuyStore)</span>
              <span aria-hidden="true">·</span>
              <span>Instagram (@dbuy.store)</span>
              <span aria-hidden="true">·</span>
              <span>TikTok (@dbuy.store)</span>
              <span aria-hidden="true">·</span>
              <span>YouTube (@DbuyStore)</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Primary View Switcher */}
            <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setActiveView('builder')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
                  activeView === 'builder'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>{isKa ? 'კომპოზიტორი' : 'Builder'}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveView('campaigns')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
                  activeView === 'campaigns'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>{isKa ? 'კამპანიები' : 'Campaigns'}</span>
                <span className="font-mono tabular-nums text-[11px] opacity-75">{campaigns.length}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveView('calendar')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 ${
                  activeView === 'calendar'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <CalendarIcon className="w-3.5 h-3.5" />
                <span>{isKa ? 'კალენდარი' : 'Calendar'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => exportCampaignsAsJsonFile(campaigns)}
              disabled={campaigns.length === 0}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0"
              title="Export local campaigns backup JSON"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Backup</span>
            </button>

            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0"
              title="Import campaigns backup JSON"
            >
              <Upload className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Import</span>
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={handleImportJson}
            />

            <button
              type="button"
              onClick={handleStartNewCampaign}
              className="px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isKa ? 'ახალი კამპანია' : 'New Campaign'}</span>
            </button>
          </div>
        </div>

        {/* Quiet read-only catalog note */}
        <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="tabular-nums font-medium text-slate-700 dark:text-slate-300">
              {eligibleProducts.length} real products with images available
            </span>
            {excludedProductsCount > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {excludedProductsCount} excluded (no real image)
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>Read-only catalog (D1 & R2 untouched)</span>
          </div>
          <div className="flex items-center gap-2 tabular-nums">
            <span>{statusCounts.draft} Draft</span>
            <span aria-hidden="true">·</span>
            <span>{statusCounts.scheduled} Scheduled</span>
            <span aria-hidden="true">·</span>
            <span>{statusCounts.published} Published</span>
            <span aria-hidden="true">·</span>
            <span>{statusCounts.paused} Paused</span>
          </div>
        </div>
      </div>

      {/* ========================= VIEW 1: BUILDER ========================= */}
      {activeView === 'builder' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* LEFT: Real Product Picker (3 cols) */}
          <div className="xl:col-span-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {isKa ? 'რეალური პროდუქტები' : 'Real Products'}
              </h3>
              <span className="font-mono text-xs font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                {draft.composition.slots.length}/6
              </span>
            </div>

            {/* Selected Order List */}
            {draft.composition.slots.length > 0 && (
              <div className="space-y-1.5 pb-3 border-b border-slate-100 dark:border-slate-800">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Selected slots (click to focus)
                </p>
                {draft.composition.slots.map((slot, idx) => {
                  const prod = productsById.get(slot.productId);
                  if (!prod) return null;
                  const isActive = selectedSlotIndex === idx;
                  return (
                    <div
                      key={`${slot.productId}-${idx}`}
                      onClick={() => setSelectedSlotIndex(idx)}
                      className={`flex items-center gap-2 p-2 rounded-xl border transition-colors cursor-pointer ${
                        isActive
                          ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <span className="w-5 h-5 rounded-md bg-slate-900 dark:bg-slate-700 text-white text-[10px] font-mono font-bold flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      {slot.imageUrl?.trim() ? (
                        <img
                          src={slot.imageUrl.trim()}
                          alt={getProductTitle(prod)}
                          referrerPolicy="no-referrer"
                          className="w-8 h-8 rounded-md object-contain bg-white border border-slate-200 dark:border-slate-700 shrink-0"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-md bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0" aria-hidden="true" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {getShortProductTitle(prod, 24)}
                        </p>
                        <p className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          ${getProductPricing(prod).price.toFixed(2)}
                        </p>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleMoveSlot(idx, -1);
                          }}
                          disabled={idx === 0}
                          className="p-1 rounded text-slate-500 hover:text-slate-900 dark:hover:text-white disabled:opacity-30 cursor-pointer"
                          title="Move up"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleMoveSlot(idx, 1);
                          }}
                          disabled={idx === draft.composition.slots.length - 1}
                          className="p-1 rounded text-slate-500 hover:text-slate-900 dark:hover:text-white disabled:opacity-30 cursor-pointer"
                          title="Move down"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemoveSlot(idx);
                          }}
                          className="p-1 rounded text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/60 cursor-pointer"
                          title="Remove from composition"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Search & Category Filter */}
            <div className="space-y-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder={isKa ? 'პროდუქტის ძებნა...' : 'Search real products...'}
                  className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="All">All Categories ({eligibleProducts.length})</option>
                {ADMIN_PRODUCT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            {/* Eligible Product Grid */}
            <div className="max-h-[460px] overflow-y-auto pr-1 space-y-1.5">
              {filteredProducts.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  No real products with images match this filter.
                </p>
              ) : (
                filteredProducts.map((prod) => {
                  const id = String(prod.id);
                  const slotIdx = draft.composition.slots.findIndex((s) => s.productId === id);
                  const isSelected = slotIdx !== -1;
                  const imgUrl = getRealProductImage(prod);
                  const pricing = getProductPricing(prod);

                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => handleToggleProduct(prod)}
                      className={`w-full text-left flex items-center gap-2.5 p-2 rounded-xl border transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <div className="relative w-11 h-11 rounded-lg bg-white border border-slate-200 dark:border-slate-700 overflow-hidden shrink-0">
                        {imgUrl?.trim() && (
                          <img
                            src={imgUrl.trim()}
                            alt={getProductTitle(prod)}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            className="w-full h-full object-contain p-0.5"
                          />
                        )}
                        {isSelected && (
                          <div className="absolute inset-0 bg-blue-600/20 flex items-center justify-center">
                            <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] font-mono font-bold flex items-center justify-center">
                              {slotIdx + 1}
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 line-clamp-1">
                          {getProductTitle(prod)}
                        </p>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-mono tabular-nums">
                          <span className="font-bold text-slate-800 dark:text-slate-200">
                            ${pricing.price.toFixed(2)}
                          </span>
                          {pricing.discountPercent > 0 && (
                            <span className="text-rose-600 dark:text-rose-400 font-semibold">
                              -{pricing.discountPercent}%
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* CENTER: Live Interactive Canvas Stage (5 cols) */}
          <div className="xl:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
            {/* Aspect Ratio & Template Controls */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  {ASPECT_RATIO_SPECS.map((spec) => (
                    <button
                      key={spec.id}
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          composition: { ...prev.composition, aspectRatio: spec.id },
                          updatedAt: new Date().toISOString(),
                        }))
                      }
                      title={`${spec.label} — ${spec.useCase} (${spec.width}×${spec.height})`}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                        draft.composition.aspectRatio === spec.id
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                      }`}
                    >
                      {spec.label}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {activeAspectSpec.width}×{activeAspectSpec.height} · {activeAspectSpec.useCase}
                </span>
              </div>

              {/* Layout Template Selector */}
              <div className="grid grid-cols-5 gap-1.5">
                {COMPOSITION_TEMPLATES.map((tpl) => {
                  const active = draft.composition.templateId === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          composition: { ...prev.composition, templateId: tpl.id },
                          updatedAt: new Date().toISOString(),
                        }))
                      }
                      title={`${tpl.label} — ${tpl.description}`}
                      className={`px-2 py-2 rounded-xl border text-center transition-colors cursor-pointer ${
                        active
                          ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                          : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <span className="block text-[11px] font-bold leading-tight truncate">
                        {tpl.shortLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Canvas Viewport */}
            <div className="rounded-2xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 flex flex-col items-center justify-center min-h-[380px]">
              <div className="w-full mx-auto transition-all" style={canvasWrapperStyle}>
                <canvas
                  ref={canvasRef}
                  onPointerDown={handleCanvasPointerDown}
                  onPointerMove={handleCanvasPointerMove}
                  onPointerUp={handleCanvasPointerUp}
                  onPointerCancel={handleCanvasPointerUp}
                  className="w-full h-full block rounded-xl shadow-md cursor-grab active:cursor-grabbing touch-none select-none"
                />
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-center gap-3 text-[11px] text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <Move className="w-3 h-3" />
                  Drag products directly on canvas to reposition
                </span>
                {selectedSlot && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      Slot {(selectedSlotIndex ?? 0) + 1}: Zoom {Math.round(selectedSlot.scale * 100)}%
                    </span>
                  </>
                )}
              </div>

              {exportWarning && (
                <p className="mt-2 text-center text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800/60 rounded-lg px-3 py-1.5 max-w-md">
                  {exportWarning}
                </p>
              )}
            </div>

            {/* Primary Canvas Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleSaveCampaign}
                disabled={isSaving || draft.composition.slots.length === 0}
                className="flex-1 min-w-[140px] px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 text-xs font-bold cursor-pointer disabled:opacity-45 flex items-center justify-center gap-2"
              >
                {isSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>{isEditingExisting ? 'Update Campaign' : 'Save Campaign'}</span>
              </button>

              <button
                type="button"
                onClick={() => handleDownloadPng(draft)}
                disabled={isExportingPng || draft.composition.slots.length === 0}
                className="flex-1 min-w-[180px] px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer disabled:opacity-45 flex items-center justify-center gap-2 shadow-sm"
              >
                {isExportingPng ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>Download Image (PNG)</span>
              </button>
            </div>
          </div>

          {/* RIGHT: Design & Post Inspector (4 cols) */}
          <div className="xl:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
            {/* Inspector Tabs */}
            <div className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setInspectorTab('design')}
                className={`py-2 px-3 rounded-lg text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5 transition-colors ${
                  inspectorTab === 'design'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Design & Overlays</span>
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab('post')}
                className={`py-2 px-3 rounded-lg text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5 transition-colors ${
                  inspectorTab === 'post'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Post & Schedule</span>
              </button>
            </div>

            {inspectorTab === 'design' ? (
              <div className="space-y-5">
                {/* Selected Element Transform Controls */}
                {selectedSlot && selectedSlotProduct && (
                  <div className="space-y-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                        Slot {(selectedSlotIndex ?? 0) + 1}: {getShortProductTitle(selectedSlotProduct, 26)}
                      </span>
                      <button
                        type="button"
                        onClick={handleResetSlotTransform}
                        className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <RotateCcw className="w-3 h-3" />
                        Reset
                      </button>
                    </div>

                    {/* Swap Real Product Gallery Photo */}
                    {selectedSlotGallery.length > 1 && (
                      <div className="space-y-1.5">
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          Real product photo ({selectedSlotGallery.length})
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {selectedSlotGallery.filter((u) => typeof u === 'string' && u.trim()).map((url, idx) => (
                            <button
                              key={url}
                              type="button"
                              onClick={() => updateSelectedSlot({ imageUrl: url })}
                              className={`w-10 h-10 rounded-lg border-2 bg-white overflow-hidden cursor-pointer ${
                                selectedSlot.imageUrl === url
                                  ? 'border-blue-500'
                                  : 'border-slate-200 dark:border-slate-700'
                              }`}
                              title={`Use real image #${idx + 1}`}
                            >
                              <img
                                src={url.trim()}
                                alt={`Photo ${idx + 1}`}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-contain"
                              />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Fit Mode */}
                    <div className="grid grid-cols-2 gap-1.5">
                      {(['contain', 'cover'] as const).map((fit) => (
                        <button
                          key={fit}
                          type="button"
                          onClick={() => updateSelectedSlot({ fit })}
                          className={`py-1.5 rounded-lg border text-xs font-semibold cursor-pointer capitalize ${
                            selectedSlot.fit === fit
                              ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {fit === 'contain' ? 'Fit Full Product' : 'Fill Frame'}
                        </button>
                      ))}
                    </div>

                    {/* Zoom / X / Y Sliders */}
                    <div className="space-y-2.5 text-xs">
                      <label className="block">
                        <div className="flex justify-between mb-1">
                          <span className="text-slate-600 dark:text-slate-400">Zoom / Scale</span>
                          <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                            {Math.round(selectedSlot.scale * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.5}
                          max={2.4}
                          step={0.02}
                          value={selectedSlot.scale}
                          onChange={(e) => updateSelectedSlot({ scale: Number(e.target.value) })}
                          className="w-full accent-blue-600"
                        />
                      </label>
                      <div className="grid grid-cols-2 gap-3">
                        <label className="block">
                          <div className="flex justify-between mb-1">
                            <span className="text-slate-600 dark:text-slate-400">X Offset</span>
                            <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                              {selectedSlot.offsetX}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-100}
                            max={100}
                            value={selectedSlot.offsetX}
                            onChange={(e) => updateSelectedSlot({ offsetX: Number(e.target.value) })}
                            className="w-full accent-blue-600"
                          />
                        </label>
                        <label className="block">
                          <div className="flex justify-between mb-1">
                            <span className="text-slate-600 dark:text-slate-400">Y Offset</span>
                            <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                              {selectedSlot.offsetY}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={-100}
                            max={100}
                            value={selectedSlot.offsetY}
                            onChange={(e) => updateSelectedSlot({ offsetY: Number(e.target.value) })}
                            className="w-full accent-blue-600"
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                )}

                {/* Background Selection */}
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100">Background</h4>
                  <div className="grid grid-cols-5 gap-2">
                    {COMPOSITION_BACKGROUNDS.map((bg) => {
                      const active = draft.composition.backgroundId === bg.id;
                      return (
                        <button
                          key={bg.id}
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              composition: {
                                ...prev.composition,
                                backgroundId: bg.id as CompositionBackgroundId,
                              },
                              updatedAt: new Date().toISOString(),
                            }))
                          }
                          title={bg.label}
                          className={`group flex flex-col items-center gap-1 cursor-pointer`}
                        >
                          <span
                            className={`w-full h-9 rounded-lg border-2 transition-transform ${
                              active
                                ? 'border-blue-500 scale-105'
                                : 'border-slate-300 dark:border-slate-700 hover:scale-105'
                            }`}
                            style={{ background: bg.swatchCss }}
                          />
                          <span className="text-[10px] font-medium text-slate-600 dark:text-slate-400 truncate max-w-full">
                            {bg.label.replace('Brand ', '')}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Border / Frame Selector */}
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100">Borders & Frames</h4>
                  <div className="flex flex-wrap gap-1.5">
                    {COMPOSITION_FRAMES.map((frame) => {
                      const active = draft.composition.frameId === frame.id;
                      return (
                        <button
                          key={frame.id}
                          type="button"
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              composition: {
                                ...prev.composition,
                                frameId: frame.id as CompositionFrameId,
                              },
                              updatedAt: new Date().toISOString(),
                            }))
                          }
                          title={frame.description}
                          className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                            active
                              ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          {frame.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Spacing Sliders */}
                <div className="grid grid-cols-3 gap-2.5 text-[11px]">
                  <label className="block">
                    <span className="flex justify-between text-slate-600 dark:text-slate-400 mb-1">
                      <span>Padding</span>
                      <span className="font-mono tabular-nums">{draft.composition.padding}</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={72}
                      value={draft.composition.padding}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          composition: { ...prev.composition, padding: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-blue-600"
                    />
                  </label>
                  <label className="block">
                    <span className="flex justify-between text-slate-600 dark:text-slate-400 mb-1">
                      <span>Gap</span>
                      <span className="font-mono tabular-nums">{draft.composition.gap}</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={44}
                      value={draft.composition.gap}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          composition: { ...prev.composition, gap: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-blue-600"
                    />
                  </label>
                  <label className="block">
                    <span className="flex justify-between text-slate-600 dark:text-slate-400 mb-1">
                      <span>Radius</span>
                      <span className="font-mono tabular-nums">{draft.composition.cornerRadius}</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={40}
                      value={draft.composition.cornerRadius}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          composition: { ...prev.composition, cornerRadius: Number(e.target.value) },
                        }))
                      }
                      className="w-full accent-blue-600"
                    />
                  </label>
                </div>

                {/* Toggleable Real Data Overlays */}
                <div className="space-y-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    Real Data Overlays
                  </h4>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    {[
                      { key: 'showPrice', label: 'Product Price' },
                      { key: 'showOriginalPrice', label: 'Was Price' },
                      { key: 'showDiscountBadge', label: 'Discount Badge' },
                      { key: 'showShortTitle', label: 'Short Title' },
                      { key: 'showBrandDomain', label: 'dbuystore.com' },
                      { key: 'showWorldwideShipping', label: 'Worldwide Shipping' },
                    ].map(({ key, label }) => {
                      const k = key as keyof typeof draft.composition.overlays;
                      const checked = Boolean(draft.composition.overlays[k]);
                      return (
                        <label
                          key={key}
                          className="flex items-center gap-2 px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                composition: {
                                  ...prev.composition,
                                  overlays: {
                                    ...prev.composition.overlays,
                                    [k]: e.target.checked,
                                  },
                                },
                              }))
                            }
                            className="rounded accent-blue-600"
                          />
                          <span className="text-[11px] font-medium text-slate-800 dark:text-slate-200 truncate">
                            {label}
                          </span>
                        </label>
                      );
                    })}
                  </div>

                  {/* Optional Headline Overlay */}
                  <div className="pt-2 space-y-2">
                    <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.composition.overlays.showHeadline}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            composition: {
                              ...prev.composition,
                              overlays: {
                                ...prev.composition.overlays,
                                showHeadline: e.target.checked,
                              },
                            },
                          }))
                        }
                        className="rounded accent-blue-600"
                      />
                      <span>Custom Headline Banner</span>
                    </label>
                    {draft.composition.overlays.showHeadline && (
                      <input
                        type="text"
                        value={draft.composition.overlays.headlineText}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            composition: {
                              ...prev.composition,
                              overlays: {
                                ...prev.composition.overlays,
                                headlineText: e.target.value,
                              },
                            },
                          }))
                        }
                        placeholder="e.g. Weekend Tech Lineup"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    )}
                  </div>
                </div>
              </div>
            ) : (
              /* POST & SCHEDULE TAB */
              <div className="space-y-4">
                {/* Platform Selector */}
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100">Platform</h4>
                  <div className="grid grid-cols-2 gap-2">
                    {EXTERNAL_PLATFORMS.map((p) => {
                      const active = draft.platform === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => handleSelectPlatform(p.id)}
                          className={`p-2 rounded-xl border text-left flex items-center gap-2 transition-colors cursor-pointer ${
                            active
                              ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40'
                              : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <PlatformBadgeIcon platform={p.id} size="sm" />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                              {p.name}
                            </p>
                            <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                              {p.handle}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        composition: {
                          ...prev.composition,
                          aspectRatio: activePlatformMeta.defaultAspectRatio,
                        },
                      }))
                    }
                    className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Match canvas to {activePlatformMeta.name} default ({activePlatformMeta.defaultAspectRatio})
                  </button>
                </div>

                {/* Campaign Title & Status */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <label className="sm:col-span-2 block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      Campaign Title
                    </span>
                    <input
                      type="text"
                      value={draft.title}
                      onChange={(e) => setDraft((prev) => ({ ...prev, title: e.target.value }))}
                      placeholder="e.g. Smart Mug Drop"
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      Status
                    </span>
                    <select
                      value={draft.status}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          status: e.target.value as ExternalCampaignStatus,
                        }))
                      }
                      className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {CAMPAIGN_STATUSES.map((st) => (
                        <option key={st.id} value={st.id}>
                          {st.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {/* Caption / Description */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      Caption / Description
                    </span>
                    <button
                      type="button"
                      disabled={selectedProductsOrdered.length === 0}
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          caption: buildQuickCaptionFromProducts(
                            selectedProductsOrdered,
                            prev.platform
                          ),
                        }))
                      }
                      className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-40 cursor-pointer"
                    >
                      Insert product summary
                    </button>
                  </div>
                  <textarea
                    rows={5}
                    value={draft.caption}
                    onChange={(e) => setDraft((prev) => ({ ...prev, caption: e.target.value }))}
                    placeholder="Write your campaign caption manually..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
                  />
                  <div className="flex justify-end text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {draft.caption.length} / {activePlatformMeta.maxCaptionLength}
                  </div>
                </div>

                {/* Hashtags */}
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                    Hashtags
                  </span>
                  <input
                    type="text"
                    value={draft.hashtags}
                    onChange={(e) => setDraft((prev) => ({ ...prev, hashtags: e.target.value }))}
                    placeholder="#dbuystore #worldwideshipping #tech"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </label>

                {/* CTA Link */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      CTA Link
                    </span>
                    {selectedProductsOrdered.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            ctaLink: getCanonicalProductUrl(selectedProductsOrdered[0]),
                          }))
                        }
                        className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        Use primary product link
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Link2 className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="url"
                      value={draft.ctaLink}
                      onChange={(e) => setDraft((prev) => ({ ...prev, ctaLink: e.target.value }))}
                      placeholder="https://www.dbuystore.com/..."
                      className="w-full pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

                {/* Publish Date & Time Scheduler */}
                <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                      Schedule Publish Date & Time
                    </span>
                    {draft.scheduledAt && (
                      <button
                        type="button"
                        onClick={() => setDraft((prev) => ({ ...prev, scheduledAt: '' }))}
                        className="text-[11px] text-slate-500 hover:text-rose-600 cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <input
                    type="datetime-local"
                    value={draft.scheduledAt}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        scheduledAt: e.target.value,
                        status:
                          e.target.value && prev.status === 'draft' ? 'scheduled' : prev.status,
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                {/* Quick Share & Copy Buttons */}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => copyText(buildFullPostText(draft), 'draft-post', 'Full post')}
                    className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {copiedKey === 'draft-post' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>Copy Full Post</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => copyText(draft.hashtags, 'draft-tags', 'Hashtags')}
                    className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {copiedKey === 'draft-tags' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>Copy Hashtags</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => copyText(draft.ctaLink, 'draft-link', 'CTA Link')}
                    className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {copiedKey === 'draft-link' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-500" />
                    ) : (
                      <Link2 className="w-3.5 h-3.5" />
                    )}
                    <span>Copy Link</span>
                  </button>
                  <a
                    href={buildPlatformShareUrl(draft)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-2 rounded-xl bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 dark:hover:bg-slate-600 text-white text-xs font-semibold flex items-center justify-center gap-1.5 no-underline"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open {activePlatformMeta.name}</span>
                  </a>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================= VIEW 2: CAMPAIGNS MANAGER ========================= */}
      {activeView === 'campaigns' && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={campaignSearch}
                onChange={(e) => setCampaignSearch(e.target.value)}
                placeholder="Search campaigns by title, caption, hashtag..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={platformFilter}
                onChange={(e) => setPlatformFilter(e.target.value as 'all' | ExternalPlatform)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100"
              >
                <option value="all">All Platforms</option>
                {EXTERNAL_PLATFORMS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.displayLabel}
                  </option>
                ))}
              </select>

              <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                {(['all', 'draft', 'scheduled', 'published', 'paused'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold capitalize cursor-pointer whitespace-nowrap ${
                      statusFilter === st
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {st} <span className="font-mono tabular-nums opacity-70">{statusCounts[st]}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filteredCampaigns.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 py-14 px-6 text-center space-y-3">
              <ImageIcon className="w-8 h-8 text-slate-400 mx-auto" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {campaigns.length === 0
                  ? 'No external campaigns yet'
                  : 'No campaigns match your filters'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Build a visual composition with real product images from your catalog, set platform copy, and schedule it here.
              </p>
              <button
                type="button"
                onClick={handleStartNewCampaign}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 dark:bg-blue-600 text-white text-xs font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Create First Campaign</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4">
              {filteredCampaigns.map((camp) => {
                const pMeta = PLATFORM_MAP[camp.platform];
                const stMeta = STATUS_STYLE_MAP[camp.status];
                const firstRealImage = camp.composition.slots[0]?.imageUrl || '';

                return (
                  <div
                    key={camp.id}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col"
                  >
                    {/* Preview Header */}
                    <div className="flex gap-3 p-4 border-b border-slate-100 dark:border-slate-800">
                      <div className="w-24 h-24 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 overflow-hidden shrink-0 flex items-center justify-center">
                        {camp.previewDataUrl ? (
                          <img
                            src={camp.previewDataUrl}
                            alt={camp.title}
                            className="w-full h-full object-contain"
                          />
                        ) : firstRealImage ? (
                          <img
                            src={firstRealImage}
                            alt={camp.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-contain bg-white p-1"
                          />
                        ) : (
                          <ImageIcon className="w-6 h-6 text-slate-400" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1 flex flex-col justify-between gap-2">
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <PlatformBadgeIcon platform={camp.platform} size="xs" />
                              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400 truncate">
                                {pMeta.handle}
                              </span>
                            </div>
                            <select
                              value={camp.status}
                              onChange={(e) =>
                                handleUpdateCampaignStatus(
                                  camp.id,
                                  e.target.value as ExternalCampaignStatus
                                )
                              }
                              className={`px-2 py-0.5 rounded-md text-[11px] font-bold border-0 cursor-pointer ${stMeta.bg} ${stMeta.text}`}
                              aria-label="Campaign status"
                            >
                              {CAMPAIGN_STATUSES.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          <h3 className="mt-1.5 text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                            {camp.title || 'Untitled Campaign'}
                          </h3>
                          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {camp.composition.aspectRatio} · {camp.composition.slots.length} item(s) ·{' '}
                            {formatScheduledDateLabel(camp.scheduledAt)}
                          </p>
                        </div>

                        {camp.caption && (
                          <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                            {camp.caption}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Quick Actions Footer */}
                    <div className="p-3 flex flex-wrap items-center justify-between gap-1.5 bg-slate-50/70 dark:bg-slate-950/40 mt-auto">
                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleEditCampaign(camp)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-[11px] font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadPng(camp)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-[11px] font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1 cursor-pointer"
                          title="Download high-res PNG"
                        >
                          <Download className="w-3 h-3" />
                          PNG
                        </button>
                        <button
                          type="button"
                          onClick={() => copyText(buildFullPostText(camp), `copy-${camp.id}`, 'Post text')}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-[11px] font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1 cursor-pointer"
                          title="Copy caption, link, and hashtags"
                        >
                          {copiedKey === `copy-${camp.id}` ? (
                            <Check className="w-3 h-3 text-emerald-500" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          Copy
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        <a
                          href={buildPlatformShareUrl(camp)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
                          title={`Open ${pMeta.name}`}
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => handleDuplicateCampaign(camp)}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                          title="Duplicate campaign"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTogglePauseResume(camp)}
                          className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                          title={camp.status === 'paused' ? 'Resume campaign' : 'Pause campaign'}
                        >
                          {camp.status === 'paused' ? (
                            <Play className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Pause className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(camp)}
                          className="p-1.5 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-600 dark:text-rose-400 cursor-pointer"
                          title="Delete campaign only (never deletes products)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========================= VIEW 3: SCHEDULE CALENDAR ========================= */}
      {activeView === 'calendar' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Calendar Grid */}
          <div className="xl:col-span-9 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {calendarMonth.toLocaleString(undefined, { month: 'long', year: 'numeric' })}
              </h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    setCalendarMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCalendarMonth(
                      (prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1)
                    )
                  }
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  aria-label="Previous month"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCalendarMonth(
                      (prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1)
                    )
                  }
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  aria-label="Next month"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div
                  key={d}
                  className="py-2 text-center text-[11px] font-bold text-slate-500 dark:text-slate-400"
                >
                  {d}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 divide-x divide-y divide-slate-100 dark:divide-slate-800">
              {calendarDays.map((cell) => {
                const items = campaignsByDateKey.get(cell.key) || [];
                const isToday = cell.key === todayKey;
                return (
                  <div
                    key={cell.key}
                    className={`min-h-[104px] p-1.5 flex flex-col gap-1 ${
                      cell.inMonth
                        ? 'bg-white dark:bg-slate-900'
                        : 'bg-slate-50/60 dark:bg-slate-950/50 opacity-60'
                    }`}
                  >
                    <div className="flex items-center justify-between px-1">
                      <span
                        className={`text-[11px] font-mono tabular-nums font-bold ${
                          isToday
                            ? 'w-5 h-5 rounded-full bg-blue-600 text-white flex items-center justify-center'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {cell.date.getDate()}
                      </span>
                    </div>

                    <div className="space-y-1">
                      {items.slice(0, 3).map((item) => {
                        const isSelected = selectedCalendarCampaignId === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setSelectedCalendarCampaignId(item.id)}
                            className={`w-full text-left px-1.5 py-1 rounded-md border flex items-center gap-1 cursor-pointer transition-colors ${
                              isSelected
                                ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/60'
                                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700'
                            }`}
                          >
                            <PlatformBadgeIcon platform={item.platform} size="xs" />
                            <span className="text-[10px] font-semibold text-slate-800 dark:text-slate-200 truncate flex-1">
                              {item.title || 'Campaign'}
                            </span>
                            <span className="text-[9px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                              {getTimeFromScheduled(item.scheduledAt)}
                            </span>
                          </button>
                        );
                      })}
                      {items.length > 3 && (
                        <p className="text-[10px] text-slate-500 dark:text-slate-400 px-1 tabular-nums">
                          +{items.length - 3} more
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Sidebar: Selected Campaign Detail or Unscheduled Drafts */}
          <div className="xl:col-span-3 space-y-4">
            {selectedCalendarCampaign && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <PlatformBadgeIcon platform={selectedCalendarCampaign.platform} size="sm" />
                    <div className="min-w-0">
                      <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {selectedCalendarCampaign.title || 'Untitled Campaign'}
                      </h4>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {PLATFORM_MAP[selectedCalendarCampaign.platform].handle}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedCalendarCampaignId(null)}
                    className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    Publish Date & Time
                  </span>
                  <input
                    type="datetime-local"
                    value={selectedCalendarCampaign.scheduledAt}
                    onChange={(e) =>
                      handleRescheduleCampaign(selectedCalendarCampaign.id, e.target.value)
                    }
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono text-slate-900 dark:text-slate-100"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                    Status
                  </span>
                  <select
                    value={selectedCalendarCampaign.status}
                    onChange={(e) =>
                      handleUpdateCampaignStatus(
                        selectedCalendarCampaign.id,
                        e.target.value as ExternalCampaignStatus
                      )
                    }
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-slate-900 dark:text-slate-100"
                  >
                    {CAMPAIGN_STATUSES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleEditCampaign(selectedCalendarCampaign)}
                    className="px-3 py-2 rounded-xl bg-slate-900 dark:bg-blue-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    Edit in Studio
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadPng(selectedCalendarCampaign)}
                    className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer"
                  >
                    Download PNG
                  </button>
                </div>
              </div>
            )}

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  Unscheduled Campaigns
                </h4>
                <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                  {unscheduledCampaigns.length}
                </span>
              </div>

              {unscheduledCampaigns.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  All saved campaigns have a scheduled date.
                </p>
              ) : (
                <div className="space-y-2 max-h-[420px] overflow-y-auto">
                  {unscheduledCampaigns.map((camp) => (
                    <div
                      key={camp.id}
                      className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <PlatformBadgeIcon platform={camp.platform} size="xs" />
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate flex-1">
                          {camp.title || 'Untitled Campaign'}
                        </span>
                      </div>
                      <input
                        type="datetime-local"
                        value={camp.scheduledAt}
                        onChange={(e) => handleRescheduleCampaign(camp.id, e.target.value)}
                        className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] font-mono text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Inline Delete Campaign Confirmation Modal (never deletes products) */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-campaign-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-2xl">
            <h3
              id="delete-campaign-title"
              className="text-base font-bold text-slate-900 dark:text-slate-100"
            >
              Delete campaign only?
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              This will permanently remove{' '}
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {deleteTarget.title || 'this campaign'}
              </span>{' '}
              from your External Campaigns list. Your catalog products, descriptions, prices, and
              R2 images will remain completely untouched.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteCampaign}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
              >
                Delete Campaign
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
