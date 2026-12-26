import React, { useEffect, useState } from 'react';
import {
  X,
  Megaphone,
  Video,
  Star,
  Loader2,
  RefreshCw,
  Image as ImageIcon,
  Sparkles,
  Upload,
  Link as LinkIcon,
  UploadCloud,
  Plus,
  Trash2,
  ArrowLeft,
  ArrowRight,
  Wand2,
  RotateCcw,
  Copy,
  Check,
  Film,
  MessageSquare,
  ChevronDown,
  ChevronUp,
  GripVertical,
  Globe,
  FileCode2,
  Package,
  FileArchive,
  Lock,
} from 'lucide-react';
import type { DigitalFileMetadata, ExtractedProductReview, Product, ProductType, ProductVariant, ProductVideo } from '../types';
import { ADMIN_PRODUCT_CATEGORIES, normalizeProductCategory } from '../data/categoryNavigationData';
import { EDIT_PRODUCT_BADGE_OPTIONS } from '../utils/promotions';
import { generateCleanSlug } from '../utils/seo';
import { isGeorgianText } from '../utils/productFeatures';
import { parseVideos, parseVariants } from '../utils/productParsing';
import {
  DEFAULT_MAX_DOWNLOADS,
  formatFileSize,
  isValidZipFile,
  MAX_DIGITAL_ZIP_BYTES,
} from '../utils/productType';
import { CachedImage } from './CachedImage';
import { AdminVariantBuilder } from './ProductVariants';
import { YouTubeShortsLogo } from './YouTubeLogo';

export const MAX_PRODUCT_IMAGES = 10;

export interface HtmlImportCopySnapshot {
  description: string;
  featuresEn: string[];
  specs: string[];
  capturedAt?: string;
  sourcePlatform?: string;
  sourceUrl?: string;
}

export interface GeneratedLuxuryCopyCache {
  description: string;
  featuresEn: string[];
  youtubeTags: string;
  socialHashtags: string;
  modelUsed?: string;
  grounded?: boolean;
  photoCountUsed?: number;
  generatedAt?: string;
}

export interface ProductModalFormState {
  type: ProductType;
  weightKg: number | undefined;
  digitalFile: DigitalFileMetadata | null;
  title: string;
  titleKa: string;
  customSlug: string;
  category: Product['category'];
  price: number;
  origPrice: number | undefined;
  stock: number;
  badge: string;
  image: string;
  images: string[];
  videos: ProductVideo[];
  variants: ProductVariant[];
  description: string;
  descriptionKa: string;
  features: string[];
  featuresEn: string[];
  featuresKa: string[];
  sourcePlatform: string;
  productOrigin: '' | 'US' | 'CN';
  sourceUrl: string;
  supplierPrice: number | undefined;
  specs: string[];
  pendingReviews: ExtractedProductReview[];
  amazonRating: number | undefined;
  amazonReviewsCount: number | undefined;
}

interface AdminProductModalProps {
  isOpen: boolean;
  isKa: boolean;
  editingProduct: Product | null;
  prodForm: ProductModalFormState;
  setProdForm: React.Dispatch<React.SetStateAction<ProductModalFormState>>;
  onSelectProductType?: (type: ProductType) => void;
  imageInputMode: 'upload' | 'url';
  setImageInputMode: (mode: 'upload' | 'url') => void;
  newImageUrl: string;
  setNewImageUrl: (val: string) => void;
  isDragging: boolean;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  videoFileInputRef: React.RefObject<HTMLInputElement | null>;
  newVideoUrl: string;
  setNewVideoUrl: (val: string) => void;
  newVideoTitle: string;
  setNewVideoTitle: (val: string) => void;
  isVisionGenerating: boolean;
  isGeneratingCopy: boolean;
  isDetectingModalColors: boolean;
  isSavingProduct: boolean;
  isAutoFetchingProductReviews: boolean;
  activeCampaignBadge: string;

  // Snapshot & Copy Engine State
  copySourceMode: 'imported' | 'generated';
  htmlImportSnapshot: HtmlImportCopySnapshot | null;
  generatedCopyCache: GeneratedLuxuryCopyCache | null;
  youtubeTags: string;
  setYoutubeTags: (val: string) => void;
  socialHashtags: string;
  setSocialHashtags: (val: string) => void;

  // Handlers
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  onOpenSocialShare: (prod: Product) => void;
  onOpenYouTubeShorts: (prod: Product) => void;
  onOpenKlingStudio: (prod: Product) => void;
  onImportReviewsClick: (prod: Product) => void;
  onVisionAutoFill: () => void;
  onGenerateLuxuryCopy: () => void;
  onRestoreOrSwitchCopyMode: () => void;
  onHandleFileInputChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDragLeave: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent) => void;
  onAddImageUrl: () => void;
  onRemoveImage: (index: number) => void;
  onSetPrimaryImage: (index: number) => void;
  onMoveImage: (index: number, direction: 'left' | 'right') => void;
  onReorderImages: (fromIndex: number, toIndex: number) => void;
  onFeatureChange: (index: number, value: string, lang?: 'en' | 'ka') => void;
  onAddYouTubeVideo: () => void;
  onUploadVideoFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRemoveVideo: (index: number) => void;
  onAutoDetectColors: () => void;
  onUploadVariantImage: (file: File) => Promise<string>;
  onUploadDigitalZip?: (
    file: File,
    opts: { productId: string; version: string; maxDownloads: number }
  ) => Promise<DigitalFileMetadata>;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
}

export const AdminProductModal: React.FC<AdminProductModalProps> = ({
  isOpen,
  isKa,
  editingProduct,
  prodForm,
  setProdForm,
  onSelectProductType,
  imageInputMode,
  setImageInputMode,
  newImageUrl,
  setNewImageUrl,
  isDragging,
  fileInputRef,
  videoFileInputRef,
  newVideoUrl,
  setNewVideoUrl,
  newVideoTitle,
  setNewVideoTitle,
  isVisionGenerating,
  isGeneratingCopy,
  isDetectingModalColors,
  isSavingProduct,
  isAutoFetchingProductReviews,
  activeCampaignBadge,
  copySourceMode,
  htmlImportSnapshot,
  generatedCopyCache,
  youtubeTags,
  setYoutubeTags,
  socialHashtags,
  setSocialHashtags,
  onClose,
  onSubmit,
  onOpenSocialShare,
  onOpenYouTubeShorts,
  onOpenKlingStudio,
  onImportReviewsClick,
  onVisionAutoFill,
  onGenerateLuxuryCopy,
  onRestoreOrSwitchCopyMode,
  onHandleFileInputChange,
  onDragOver,
  onDragLeave,
  onDrop,
  onAddImageUrl,
  onRemoveImage,
  onSetPrimaryImage,
  onMoveImage,
  onReorderImages,
  onFeatureChange,
  onAddYouTubeVideo,
  onUploadVideoFile,
  onRemoveVideo,
  onAutoDetectColors,
  onUploadVariantImage,
  onUploadDigitalZip,
  onNotify,
}) => {
  const [draggedImgIdx, setDraggedImgIdx] = useState<number | null>(null);
  const [dragOverImgIdx, setDragOverImgIdx] = useState<number | null>(null);
  const [copiedField, setCopiedField] = useState<'yt' | 'social' | 'all' | null>(null);
  const [showKaTitle, setShowKaTitle] = useState(Boolean(prodForm.titleKa?.trim()));
  const [showImportedSpecs, setShowImportedSpecs] = useState(false);
  const [isUploadingDigitalZip, setIsUploadingDigitalZip] = useState(false);
  const [digitalVersionInput, setDigitalVersionInput] = useState(prodForm.digitalFile?.version || '1.0');
  const [digitalMaxDownloadsInput, setDigitalMaxDownloadsInput] = useState(
    String(prodForm.digitalFile?.maxDownloads || DEFAULT_MAX_DOWNLOADS)
  );
  const digitalFileInputRef = React.useRef<HTMLInputElement>(null);
  const initializedSessionKeyRef = React.useRef<string | null>(null);

  const isDigitalSelected = prodForm.type === 'digital';

  const handleSelectProductType = (nextType: ProductType) => {
    if (onSelectProductType) {
      onSelectProductType(nextType);
    } else {
      setProdForm((prev) => ({ ...prev, type: nextType }));
    }
  };

  useEffect(() => {
    if (!isOpen) {
      initializedSessionKeyRef.current = null;
      return;
    }
    const sessionKey = editingProduct?.id ? `edit:${editingProduct.id}` : 'new';
    if (initializedSessionKeyRef.current === sessionKey) {
      return;
    }
    initializedSessionKeyRef.current = sessionKey;
    setShowKaTitle(Boolean(prodForm.titleKa?.trim()));
    setShowImportedSpecs(false);
    setDigitalVersionInput(prodForm.digitalFile?.version || '1.0');
    setDigitalMaxDownloadsInput(String(prodForm.digitalFile?.maxDownloads || DEFAULT_MAX_DOWNLOADS));
  }, [isOpen, editingProduct?.id]);

  const handleDigitalZipSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const zipCheck = isValidZipFile(file);
    if (!zipCheck.valid) {
      onNotify(
        zipCheck.error ||
          (isKa
            ? 'მხოლოდ .zip ფორმატის ფაილებია დაშვებული.'
            : 'Only valid .zip archive files are allowed.'),
        'error'
      );
      return;
    }
    if (file.size > MAX_DIGITAL_ZIP_BYTES) {
      onNotify(
        isKa
          ? `ZIP ფაილის ზომა არ უნდა აღემატებოდეს ${formatFileSize(MAX_DIGITAL_ZIP_BYTES)}-ს.`
          : `ZIP file must be smaller than ${formatFileSize(MAX_DIGITAL_ZIP_BYTES)}.`,
        'error'
      );
      return;
    }
    if (!onUploadDigitalZip) {
      onNotify(isKa ? 'ZIP ატვირთვის სერვისი არ არის მიბმული.' : 'Digital upload handler unavailable.', 'error');
      return;
    }

    const version = (digitalVersionInput || '1.0').trim() || '1.0';
    const maxDownloads = Math.max(1, Math.min(100, Math.round(Number(digitalMaxDownloadsInput) || DEFAULT_MAX_DOWNLOADS)));

    setIsUploadingDigitalZip(true);
    try {
      const uploaded = await onUploadDigitalZip(file, {
        productId: editingProduct?.id || 'draft',
        version,
        maxDownloads,
      });
      setDigitalVersionInput(uploaded.version || version);
      setDigitalMaxDownloadsInput(String(uploaded.maxDownloads || maxDownloads));
      if (onSelectProductType) {
        onSelectProductType('digital');
      }
      setProdForm((prev) => ({
        ...prev,
        type: 'digital',
        digitalFile: uploaded,
      }));
      onNotify(
        isKa
          ? `ZIP ფაილი აიტვირთა დახურულ საცავში: ${uploaded.fileName}`
          : `ZIP uploaded to private storage: ${uploaded.fileName}`,
        'success'
      );
    } catch (err: any) {
      onNotify(err?.message || (isKa ? 'ZIP ატვირთვა ვერ მოხერხდა.' : 'ZIP upload failed.'), 'error');
    } finally {
      setIsUploadingDigitalZip(false);
    }
  };

  if (!isOpen) return null;

  const images = prodForm.images || [];
  const imageCount = images.length;
  const isAtImageLimit = imageCount >= MAX_PRODUCT_IMAGES;

  const descLines = (prodForm.description || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((line) => line.trim().length > 0);
  const descLineCount = descLines.length;
  const hasGeorgianDesc = isGeorgianText(prodForm.description || '');

  const importedSpecsList = (
    copySourceMode === 'imported' && htmlImportSnapshot?.specs?.length
      ? htmlImportSnapshot.specs
      : prodForm.specs || []
  ).filter((s) => typeof s === 'string' && s.trim() && !/^(?:source|origin):/i.test(s.trim()));

  const handleCopyText = async (text: string, which: 'yt' | 'social' | 'all') => {
    const clean = (text || '').trim();
    if (!clean) {
      onNotify('Nothing to copy yet — generate luxury copy first.', 'warning');
      return;
    }
    try {
      await navigator.clipboard.writeText(clean);
      setCopiedField(which);
      onNotify(
        which === 'yt'
          ? 'YouTube SEO tags copied!'
          : which === 'social'
          ? 'Social hashtags copied!'
          : 'All YouTube tags & social hashtags copied!',
        'success'
      );
      setTimeout(() => setCopiedField((prev) => (prev === which ? null : prev)), 2000);
    } catch {
      onNotify('Clipboard access denied by browser.', 'error');
    }
  };

  const canSwitchOrRestoreHtml = Boolean(
    htmlImportSnapshot && (copySourceMode === 'generated' || generatedCopyCache)
  );

  const toggleButtonLabel =
    copySourceMode === 'generated'
      ? 'Restore HTML Import'
      : generatedCopyCache
      ? 'Switch to Luxury Copy'
      : 'Restore HTML Import';

  return (
    <div className="glacier-product-modal fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-[#020b12]/80 backdrop-blur-md">
      <div className="absolute inset-0" onClick={onClose} />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-product-modal-title"
        className="relative z-10 w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl bg-[#061620] text-[#f8fcff] border border-[#94e0ff]/30 shadow-[0_24px_64px_-12px_rgba(2,10,18,0.88),0_0_28px_rgba(148,224,255,0.14)] overflow-hidden"
      >
        {/* Top Frosted Ice Header */}
        <div className="shrink-0 px-5 sm:px-7 py-4 bg-[#081d2b]/95 backdrop-blur-xl border-b border-[#94e0ff]/20 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h3
              id="admin-product-modal-title"
              className="text-base sm:text-lg font-bold tracking-tight text-[#f8fcff]"
            >
              {editingProduct
                ? isKa
                  ? 'პროდუქტის რედაქტირება'
                  : 'Edit Product'
                : isKa
                ? 'ახალი პროდუქტის დამატება'
                : 'Add New Product'}
            </h3>
            {editingProduct && (
              <p className="text-[11px] text-[#9ec5dc] truncate mt-0.5 font-mono">
                ID: {editingProduct.id}
                {prodForm.sourcePlatform ? ` · Source: ${prodForm.sourcePlatform.toUpperCase()}` : ''}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {editingProduct && (
              <>
                <button
                  type="button"
                  onClick={() => onOpenSocialShare(editingProduct)}
                  className="px-3 py-1.5 rounded-xl bg-[#103244] hover:bg-[#164257] border border-[#94e0ff]/30 text-[#e2f4ff] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title="Social Ad Post (FB & IG)"
                >
                  <Megaphone className="w-3.5 h-3.5 text-[#7dd3fc]" />
                  <span>Social Ad Post</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenYouTubeShorts(editingProduct)}
                  className="px-3 py-1.5 rounded-xl bg-[#103244] hover:bg-[#164257] border border-[#94e0ff]/30 text-[#e2f4ff] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title="YouTube Shorts Publisher"
                >
                  <YouTubeShortsLogo size="xs" showHoverEffect={false} />
                  <span>YouTube Shorts</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenKlingStudio(editingProduct)}
                  className="px-3 py-1.5 rounded-xl bg-[#103244] hover:bg-[#164257] border border-[#94e0ff]/30 text-[#e2f4ff] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title="Generate 9:16 Video with Kling AI"
                >
                  <Video className="w-3.5 h-3.5 text-[#7dd3fc]" />
                  <span>Kling AI Video</span>
                </button>
                <button
                  type="button"
                  onClick={() => onImportReviewsClick(editingProduct)}
                  disabled={isAutoFetchingProductReviews}
                  className="px-3 py-1.5 rounded-xl bg-[#103244] hover:bg-[#164257] disabled:opacity-50 border border-[#94e0ff]/30 text-[#e2f4ff] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title="Import Amazon Customer Reviews"
                >
                  {isAutoFetchingProductReviews ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#7dd3fc]" />
                  ) : (
                    <Star className="w-3.5 h-3.5 fill-amber-300 text-amber-300" />
                  )}
                  <span>Import Reviews</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="p-2 rounded-xl bg-[#0b2533] hover:bg-[#164257] border border-[#94e0ff]/25 text-[#bae6fd] hover:text-white transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <form id="admin-product-modal-form" onSubmit={onSubmit} className="flex-1 overflow-y-auto px-5 sm:px-7 py-5 space-y-5">
          {/* 1. Core Identity, Slug & Pricing */}
          <div className="p-4 sm:p-5 rounded-2xl bg-[#0b2533]/90 border border-[#94e0ff]/20 space-y-4">
            <div className="space-y-3">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-bold text-[#e2f4ff]">
                    Product Title (EN) <span className="text-[#7dd3fc]">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowKaTitle((v) => !v)}
                    className="text-[11px] font-semibold text-[#7dd3fc] hover:text-[#bae6fd] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {showKaTitle ? 'Hide Georgian Title' : '+ Georgian Title (KA)'}
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={prodForm.title ?? ''}
                  onChange={(e) => setProdForm((prev) => ({ ...prev, title: e.target.value }))}
                  placeholder="Enter exact product title..."
                  className="w-full px-3.5 py-2.5 text-xs sm:text-sm bg-[#071a25] border border-[#94e0ff]/25 rounded-xl text-[#f8fcff] placeholder-[#6e98b3] focus:border-[#7dd3fc] focus:ring-2 focus:ring-[#38bdf8]/25 focus:outline-hidden"
                />
              </div>

              {showKaTitle && (
                <div>
                  <label className="block text-xs font-bold text-[#cce9f8] mb-1.5">
                    Product Title in Georgian (KA)
                  </label>
                  <input
                    type="text"
                    value={prodForm.titleKa ?? ''}
                    onChange={(e) => setProdForm((prev) => ({ ...prev, titleKa: e.target.value }))}
                    placeholder="Optional Georgian title..."
                    className="w-full px-3.5 py-2 text-xs bg-[#071a25] border border-[#94e0ff]/20 rounded-xl text-[#f8fcff] placeholder-[#6e98b3] focus:border-[#7dd3fc] focus:ring-2 focus:ring-[#38bdf8]/25 focus:outline-hidden"
                  />
                </div>
              )}

              {/* Canonical URL Slug */}
              <div className="p-3 rounded-xl bg-[#071a25]/80 border border-[#94e0ff]/15 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#9ec5dc]">
                    Product URL Slug
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setProdForm((prev) => ({
                        ...prev,
                        customSlug: generateCleanSlug(prev.title || prev.titleKa || 'product'),
                      }));
                    }}
                    className="text-[11px] font-semibold text-[#7dd3fc] hover:text-[#bae6fd] flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Reset from Title</span>
                  </button>
                </div>
                <div className="flex items-center gap-1.5 bg-[#061620] px-3 py-2 rounded-xl border border-[#94e0ff]/20">
                  <span className="text-xs text-[#6e98b3] select-none font-mono whitespace-nowrap">
                    /product/{editingProduct ? editingProduct.id : 'prod-id'}/
                  </span>
                  <input
                    type="text"
                    value={prodForm.customSlug || ''}
                    onChange={(e) => {
                      const nextSlug = e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-');
                      setProdForm((prev) => ({
                        ...prev,
                        customSlug: nextSlug,
                      }));
                    }}
                    className="flex-1 min-w-0 text-xs font-mono bg-transparent text-[#f8fcff] focus:outline-hidden"
                  />
                </div>
              </div>
            </div>

            {/* Product Delivery Type Selector: Physical vs Digital (.ZIP) */}
            <div className="pt-2 border-t border-[#94e0ff]/15">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <label className="text-[11px] font-bold text-[#cce9f8]">
                  {isKa ? 'პროდუქტის ტიპი *' : 'Product Type *'}
                </label>
                <span className="text-[10px] text-[#9ec5dc]">
                  {isDigitalSelected
                    ? (isKa ? 'მყიდველს არ სჭირდება მიწოდების მისამართი' : 'No shipping address required at checkout')
                    : (isKa ? 'სტანდარტული მიწოდება და მარაგი' : 'Standard shipping & inventory')}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleSelectProductType('physical')}
                  className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                    !isDigitalSelected
                      ? 'bg-[#0284c7]/25 border-[#38bdf8] text-[#f8fcff] shadow-xs'
                      : 'bg-[#071a25] border-[#94e0ff]/20 text-[#9ec5dc] hover:border-[#94e0ff]/40'
                  }`}
                >
                  <Package className="w-4 h-4" />
                  <span>{isKa ? 'ფიზიკური პროდუქტი' : 'Physical Product'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectProductType('digital')}
                  className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                    isDigitalSelected
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-100 shadow-xs'
                      : 'bg-[#071a25] border-[#94e0ff]/20 text-[#9ec5dc] hover:border-emerald-400/40'
                  }`}
                >
                  <FileArchive className="w-4 h-4" />
                  <span>{isKa ? 'ციფრული (.ZIP)' : 'Digital Product (.ZIP)'}</span>
                </button>
              </div>
            </div>

            {/* Category, Badge, Price, Orig Price, Stock / Weight */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 pt-1">
              <div>
                <label className="block text-[11px] font-bold text-[#cce9f8] mb-1">Category *</label>
                <select
                  value={normalizeProductCategory(prodForm.category, prodForm.title)}
                  onChange={(e) => {
                    const nextCategory = e.target.value as Product['category'];
                    setProdForm((prev) => ({ ...prev, category: nextCategory }));
                  }}
                  className="w-full px-3 py-2 text-xs bg-[#071a25] text-[#f8fcff] border border-[#94e0ff]/25 rounded-xl focus:border-[#7dd3fc] focus:outline-hidden cursor-pointer"
                >
                  {ADMIN_PRODUCT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat} className="bg-[#061620] text-[#f8fcff]">
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-[11px] font-bold text-[#cce9f8]">Badge Label</label>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(prodForm.badge)}
                    onClick={() =>
                      setProdForm((prev) => ({
                        ...prev,
                        badge: prev.badge ? '' : activeCampaignBadge || 'Black Friday',
                      }))
                    }
                    className="inline-flex items-center gap-1.5 text-[11px] font-bold cursor-pointer whitespace-nowrap"
                  >
                    <span className={prodForm.badge ? 'text-[#7dd3fc]' : 'text-[#6e98b3]'}>
                      {prodForm.badge ? 'On' : 'Off'}
                    </span>
                    <span
                      className={`relative inline-flex h-4 w-7 shrink-0 rounded-full transition-colors ${
                        prodForm.badge ? 'bg-[#0284c7]' : 'bg-[#103244] border border-[#94e0ff]/25'
                      }`}
                    >
                      <span
                        className={`inline-block h-3 w-3 mt-0.5 rounded-full bg-white transition-transform ${
                          prodForm.badge ? 'translate-x-3.5' : 'translate-x-0.5'
                        }`}
                      />
                    </span>
                  </button>
                </div>
                <select
                  value={prodForm.badge ?? ''}
                  onChange={(e) => {
                    const nextBadge = e.target.value;
                    setProdForm((prev) => ({ ...prev, badge: nextBadge }));
                  }}
                  className="w-full px-3 py-2 text-xs bg-[#071a25] text-[#f8fcff] border border-[#94e0ff]/25 rounded-xl focus:border-[#7dd3fc] focus:outline-hidden cursor-pointer"
                >
                  {EDIT_PRODUCT_BADGE_OPTIONS.map((opt) => (
                    <option key={opt.value || 'none'} value={opt.value} className="bg-[#061620] text-[#f8fcff]">
                      {isKa ? opt.labelKa : opt.labelEn}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#cce9f8] mb-1">Price ($ USD) *</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={prodForm.price === ('' as any) || prodForm.price === 0 ? '' : prodForm.price}
                  onChange={(e) => {
                    const nextPrice = e.target.value === '' ? ('' as any) : Number(e.target.value);
                    setProdForm((prev) => ({ ...prev, price: nextPrice }));
                  }}
                  className="w-full px-3 py-2 text-xs font-semibold tabular-nums bg-[#071a25] text-[#f8fcff] border border-[#94e0ff]/25 rounded-xl focus:border-[#7dd3fc] focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#cce9f8] mb-1">Orig Price ($)</label>
                <input
                  type="number"
                  step="0.01"
                  value={
                    prodForm.origPrice === ('' as any) || prodForm.origPrice === undefined || prodForm.origPrice === 0
                      ? ''
                      : prodForm.origPrice
                  }
                  onChange={(e) => {
                    const nextOrigPrice = e.target.value === '' ? ('' as any) : Number(e.target.value);
                    setProdForm((prev) => ({
                      ...prev,
                      origPrice: nextOrigPrice,
                    }));
                  }}
                  className="w-full px-3 py-2 text-xs tabular-nums bg-[#071a25] text-[#cce9f8] border border-[#94e0ff]/25 rounded-xl focus:border-[#7dd3fc] focus:outline-hidden"
                />
              </div>

              {!isDigitalSelected ? (
                <div>
                  <label className="block text-[11px] font-bold text-[#cce9f8] mb-1">Stock Units</label>
                  <input
                    type="number"
                    value={prodForm.stock === ('' as any) || prodForm.stock === undefined ? '' : prodForm.stock}
                    onChange={(e) => {
                      const nextStock = e.target.value === '' ? ('' as any) : Number(e.target.value);
                      setProdForm((prev) => ({ ...prev, stock: nextStock }));
                    }}
                    className="w-full px-3 py-2 text-xs tabular-nums bg-[#071a25] text-[#f8fcff] border border-[#94e0ff]/25 rounded-xl focus:border-[#7dd3fc] focus:outline-hidden"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-[11px] font-bold text-[#cce9f8] mb-1">
                    {isKa ? 'მარაგი (არასავ.)' : 'Stock (Optional)'}
                  </label>
                  <input
                    type="number"
                    placeholder={isKa ? 'ულიმიტო' : 'Unlimited'}
                    value={prodForm.stock === ('' as any) || prodForm.stock === undefined ? '' : prodForm.stock}
                    onChange={(e) => {
                      const nextStock = e.target.value === '' ? ('' as any) : Number(e.target.value);
                      setProdForm((prev) => ({ ...prev, stock: nextStock }));
                    }}
                    className="w-full px-3 py-2 text-xs tabular-nums bg-[#071a25] text-[#f8fcff] border border-[#94e0ff]/25 rounded-xl focus:border-[#7dd3fc] focus:outline-hidden"
                  />
                </div>
              )}
            </div>

            {!isDigitalSelected ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div>
                  <label className="block text-[11px] font-bold text-[#cce9f8] mb-1">
                    {isKa ? 'წონა (კგ) — არასავალდებულო' : 'Weight (kg) — Optional'}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="e.g. 0.45"
                    value={prodForm.weightKg ?? ''}
                    onChange={(e) => {
                      const nextWeight = e.target.value === '' ? undefined : Number(e.target.value);
                      setProdForm((prev) => ({
                        ...prev,
                        weightKg: nextWeight,
                      }));
                    }}
                    className="w-full px-3 py-2 text-xs tabular-nums bg-[#071a25] text-[#f8fcff] border border-[#94e0ff]/25 rounded-xl focus:border-[#7dd3fc] focus:outline-hidden"
                  />
                </div>
              </div>
            ) : (
              <div className="mt-2 p-4 rounded-xl bg-emerald-950/35 border border-emerald-400/30 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Lock className="w-4 h-4 text-emerald-300 shrink-0" />
                    <span className="text-xs font-bold text-emerald-100">
                      {isKa ? 'დახურული ციფრული ფაილი (.ZIP)' : 'Private Digital Package (.ZIP)'}
                    </span>
                  </div>
                  <span className="text-[10px] font-semibold text-emerald-200/90">
                    {isKa
                      ? 'ინახება დახურულ საცავში — საჯარო URL არ იქმნება'
                      : 'Stored in private bucket — never publicly linked'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-emerald-100/90 mb-1">
                      {isKa ? 'ვერსია' : 'File Version'}
                    </label>
                    <input
                      type="text"
                      value={digitalVersionInput}
                      onChange={(e) => {
                        const v = e.target.value;
                        setDigitalVersionInput(v);
                        setProdForm((prev) =>
                          prev.digitalFile
                            ? { ...prev, digitalFile: { ...prev.digitalFile, version: v } }
                            : prev
                        );
                      }}
                      placeholder="1.0"
                      className="w-full px-3 py-2 text-xs bg-[#061820] text-[#f8fcff] border border-emerald-400/30 rounded-xl focus:border-emerald-300 focus:outline-hidden"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-emerald-100/90 mb-1">
                      {isKa ? 'მაქს. ჩამოტვირთვა' : 'Max Downloads'}
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="100"
                      value={digitalMaxDownloadsInput}
                      onChange={(e) => {
                        const v = e.target.value;
                        setDigitalMaxDownloadsInput(v);
                        const parsed = Math.max(1, Math.min(100, Math.round(Number(v) || DEFAULT_MAX_DOWNLOADS)));
                        setProdForm((prev) =>
                          prev.digitalFile
                            ? { ...prev, digitalFile: { ...prev.digitalFile, maxDownloads: parsed } }
                            : prev
                        );
                      }}
                      className="w-full px-3 py-2 text-xs tabular-nums bg-[#061820] text-[#f8fcff] border border-emerald-400/30 rounded-xl focus:border-emerald-300 focus:outline-hidden"
                    />
                  </div>
                  <div className="flex items-end">
                    <input
                      ref={digitalFileInputRef}
                      type="file"
                      accept=".zip,application/zip,application/x-zip-compressed"
                      onChange={handleDigitalZipSelected}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={isUploadingDigitalZip}
                      onClick={() => digitalFileInputRef.current?.click()}
                      className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-bold transition-colors cursor-pointer"
                    >
                      {isUploadingDigitalZip ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <UploadCloud className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {isUploadingDigitalZip
                          ? (isKa ? 'იტვირთება...' : 'Uploading...')
                          : prodForm.digitalFile
                            ? (isKa ? 'ZIP-ის შეცვლა' : 'Replace .ZIP')
                            : (isKa ? 'ZIP-ის ატვირთვა' : 'Upload .ZIP')}
                      </span>
                    </button>
                  </div>
                </div>

                {prodForm.digitalFile ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-[#061820]/90 border border-emerald-400/25">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileArchive className="w-4 h-4 text-emerald-300 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#f8fcff] truncate">
                          {prodForm.digitalFile.fileName}
                        </p>
                        <p className="text-[11px] text-emerald-200/80 tabular-nums">
                          {formatFileSize(prodForm.digitalFile.sizeBytes)} · v{prodForm.digitalFile.version} ·{' '}
                          {prodForm.digitalFile.maxDownloads} {isKa ? 'ჩამოტვირთვა' : 'downloads'}
                          {prodForm.digitalFile.storagePath
                            ? ` · ${isKa ? 'დაცული გზა შენახულია' : 'Private path saved'}`
                            : ''}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setProdForm((prev) => ({ ...prev, digitalFile: null }))}
                      className="text-[11px] font-bold text-rose-300 hover:text-rose-200 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {isKa ? 'წაშლა' : 'Remove'}
                    </button>
                  </div>
                ) : (
                  <p className="text-[11px] text-amber-200/90">
                    {isKa
                      ? 'გთხოვთ ატვირთოთ .zip ფაილი (მაქს. 200 MB), რათა გადახდის შემდეგ მყიდველმა შეძლოს ჩამოტვირთვა.'
                      : 'Upload a .zip file (max 200 MB) so verified buyers can download it after payment.'}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* 2. Product Images Gallery Manager (10/10 Limit, Drag Reorder, Cover, R2 Upload & URL, Zero Placeholders) */}
          <div className="p-4 sm:p-5 rounded-2xl bg-[#0b2533]/90 border border-[#94e0ff]/20 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5">
                <ImageIcon className="w-4 h-4 text-[#7dd3fc] shrink-0" />
                <span className="text-xs sm:text-sm font-bold text-[#f8fcff]">Product Images</span>
                <span className="text-xs font-mono font-bold tabular-nums text-[#7dd3fc]">
                  {imageCount}/{MAX_PRODUCT_IMAGES}
                </span>
                <span className="hidden sm:inline text-[11px] text-[#9ec5dc]">
                  · Drag thumbnails to reorder · First image is storefront cover
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isVisionGenerating || (imageCount === 0 && !prodForm.image)}
                  onClick={onVisionAutoFill}
                  className="px-3 py-1.5 rounded-xl bg-[#103244] hover:bg-[#164257] disabled:opacity-45 border border-[#94e0ff]/30 text-[#e2f4ff] text-[11px] font-bold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title="Analyze cover image with Vision AI to fill product details"
                >
                  {isVisionGenerating ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#7dd3fc]" />
                      <span>Analyzing Image...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5 text-[#7dd3fc]" />
                      <span>Auto-Fill from Image</span>
                    </>
                  )}
                </button>

                <div className="inline-flex p-0.5 rounded-xl bg-[#071a25] border border-[#94e0ff]/20 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setImageInputMode('upload')}
                    className={`px-2.5 py-1 rounded-lg font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                      imageInputMode === 'upload'
                        ? 'bg-[#0284c7] text-white'
                        : 'text-[#9ec5dc] hover:text-white'
                    }`}
                  >
                    <Upload className="w-3 h-3" />
                    <span>Upload</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setImageInputMode('url')}
                    className={`px-2.5 py-1 rounded-lg font-semibold flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                      imageInputMode === 'url'
                        ? 'bg-[#0284c7] text-white'
                        : 'text-[#9ec5dc] hover:text-white'
                    }`}
                  >
                    <LinkIcon className="w-3 h-3" />
                    <span>URL</span>
                  </button>
                </div>
              </div>
            </div>

            {imageInputMode === 'upload' ? (
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/png, image/jpeg, image/jpg, image/webp, image/gif"
                  onChange={onHandleFileInputChange}
                  className="hidden"
                />
                <div
                  onDragOver={onDragOver}
                  onDragLeave={onDragLeave}
                  onDrop={onDrop}
                  onClick={() => {
                    if (isAtImageLimit) {
                      onNotify(`Maximum ${MAX_PRODUCT_IMAGES} images allowed per product`, 'warning');
                    } else {
                      fileInputRef.current?.click();
                    }
                  }}
                  className={`border border-dashed rounded-xl px-4 py-3.5 text-center transition-all ${
                    isDragging
                      ? 'border-[#38bdf8] bg-[#103244] cursor-copy'
                      : isAtImageLimit
                      ? 'border-[#94e0ff]/15 bg-[#071a25]/60 opacity-60 cursor-not-allowed'
                      : 'border-[#94e0ff]/35 bg-[#071a25]/70 hover:border-[#7dd3fc] hover:bg-[#0d2b3c] cursor-pointer'
                  }`}
                >
                  <div className="flex items-center justify-center gap-2.5 text-xs">
                    <UploadCloud className="w-4 h-4 text-[#7dd3fc] shrink-0" />
                    <span className="font-semibold text-[#e2f4ff]">
                      {isAtImageLimit
                        ? `10/10 image gallery limit reached`
                        : `Click or drop images to upload to Cloudflare R2 (${MAX_PRODUCT_IMAGES - imageCount} slots left)`}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <input
                  type="url"
                  value={newImageUrl}
                  onChange={(e) => setNewImageUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      onAddImageUrl();
                    }
                  }}
                  placeholder="https://... (high-resolution product image URL)"
                  disabled={isAtImageLimit}
                  className="flex-1 px-3.5 py-2 text-xs font-mono bg-[#071a25] text-[#f8fcff] placeholder-[#6e98b3] border border-[#94e0ff]/25 rounded-xl focus:border-[#7dd3fc] focus:outline-hidden disabled:opacity-50"
                />
                <button
                  type="button"
                  onClick={onAddImageUrl}
                  disabled={isAtImageLimit || !newImageUrl.trim()}
                  className="px-3.5 py-2 rounded-xl bg-gradient-to-b from-[#38bdf8] to-[#0284c7] hover:brightness-110 disabled:opacity-45 text-white font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add URL</span>
                </button>
              </div>
            )}

            {/* 10-Image Compact Thumbnail Grid with Drag Reordering */}
            {imageCount > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-1">
                {images.map((imgUrl, idx) => {
                  const isCover = idx === 0;
                  const isDropTarget = dragOverImgIdx === idx && draggedImgIdx !== idx;
                  return (
                    <div
                      key={`${imgUrl}-${idx}`}
                      draggable
                      onDragStart={() => setDraggedImgIdx(idx)}
                      onDragEnd={() => {
                        setDraggedImgIdx(null);
                        setDragOverImgIdx(null);
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (draggedImgIdx !== null && draggedImgIdx !== idx) {
                          setDragOverImgIdx(idx);
                        }
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (draggedImgIdx !== null && draggedImgIdx !== idx) {
                          onReorderImages(draggedImgIdx, idx);
                        }
                        setDraggedImgIdx(null);
                        setDragOverImgIdx(null);
                      }}
                      className={`group rounded-xl p-2 bg-[#071a25] border transition-all flex flex-col gap-2 cursor-grab active:cursor-grabbing ${
                        isDropTarget
                          ? 'border-[#38bdf8] ring-2 ring-[#38bdf8]/40'
                          : isCover
                          ? 'border-[#7dd3fc] shadow-[0_0_16px_rgba(56,189,248,0.18)]'
                          : 'border-[#94e0ff]/20 hover:border-[#94e0ff]/45'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 text-[10px] font-bold">
                        <span className="inline-flex items-center gap-1 text-[#cce9f8] tabular-nums">
                          <GripVertical className="w-3 h-3 text-[#6e98b3]" />
                          {isCover ? <span className="text-[#7dd3fc]">Cover #1</span> : <span>#{idx + 1}</span>}
                        </span>
                        <button
                          type="button"
                          onClick={() => onRemoveImage(idx)}
                          className="p-1 rounded-lg text-[#9ec5dc] hover:text-rose-300 hover:bg-rose-500/15 transition-colors cursor-pointer"
                          title="Delete image"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>

                      <div className="product-image-showcase aspect-square w-full rounded-lg overflow-hidden border border-[#94e0ff]/25 flex items-center justify-center p-1">
                        <CachedImage
                          src={imgUrl}
                          alt={`Product photo ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain"
                        />
                      </div>

                      <div className="flex items-center justify-between gap-1">
                        {!isCover ? (
                          <button
                            type="button"
                            onClick={() => onSetPrimaryImage(idx)}
                            className="text-[10px] font-bold text-[#7dd3fc] hover:text-[#bae6fd] transition-colors cursor-pointer whitespace-nowrap"
                          >
                            Set Cover
                          </button>
                        ) : (
                          <span className="text-[10px] font-semibold text-[#7dd3fc]">Primary</span>
                        )}

                        <div className="flex items-center gap-0.5 ml-auto">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => onMoveImage(idx, 'left')}
                            className="p-1 rounded-md text-[#cce9f8] hover:bg-[#103244] disabled:opacity-25 cursor-pointer disabled:cursor-default"
                            title="Move left"
                          >
                            <ArrowLeft className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === imageCount - 1}
                            onClick={() => onMoveImage(idx, 'right')}
                            className="p-1 rounded-md text-[#cce9f8] hover:bg-[#103244] disabled:opacity-25 cursor-pointer disabled:cursor-default"
                            title="Move right"
                          >
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3. One-Click Grounded Luxury Copy Engine + Description + 4 Key Features + Viral Tags */}
          <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-[#0b2533] via-[#0e2d3f] to-[#081d2b] border border-[#94e0ff]/30 shadow-[inset_0_1px_0_rgba(226,244,255,0.16)] space-y-4">
            {/* Engine Control Bar */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3.5 border-b border-[#94e0ff]/20">
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#7dd3fc] shrink-0" />
                  <h4 className="text-xs sm:text-sm font-bold text-[#f8fcff]">
                    Luxury Copy &amp; Grounded Spec Engine
                  </h4>
                  <span className="text-[11px] font-medium text-[#9ec5dc]">
                    · Mode:{' '}
                    <strong className="text-[#7dd3fc]">
                      {copySourceMode === 'generated' ? 'AI Luxury Copy' : 'Original HTML Import'}
                    </strong>
                  </span>
                </div>
                <p className="text-[11px] text-[#b4d9ee] leading-relaxed">
                  Synthesizes strictly grounded EN editorial copy (max 10 lines), 4 single-line key features, and viral tags from exact title, live web search, and attached photos.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isGeneratingCopy || (!prodForm.title?.trim() && !prodForm.titleKa?.trim() && imageCount === 0)}
                  onClick={onGenerateLuxuryCopy}
                  className="px-4 py-2 rounded-xl bg-gradient-to-b from-[#38bdf8] to-[#0284c7] hover:brightness-110 disabled:opacity-45 text-white font-bold text-xs border border-[#e0f2fe]/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_4px_14px_rgba(2,132,199,0.35)] flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap shrink-0"
                >
                  {isGeneratingCopy ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                      <span>Researching &amp; Writing...</span>
                    </>
                  ) : (
                    <>
                      <Wand2 className="w-3.5 h-3.5 text-white" />
                      <span>Generate Luxury Copy (Title + Web + Photos)</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={isGeneratingCopy || !canSwitchOrRestoreHtml}
                  onClick={onRestoreOrSwitchCopyMode}
                  title="Switch in one click between Original HTML Import description/specs and Generated Luxury Copy"
                  className="px-3.5 py-2 rounded-xl bg-[#103244] hover:bg-[#164257] disabled:opacity-40 border border-[#94e0ff]/35 text-[#e2f4ff] font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-[#7dd3fc]" />
                  <span>{toggleButtonLabel}</span>
                </button>
              </div>
            </div>

            {generatedCopyCache && copySourceMode === 'generated' && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#9ec5dc]">
                <span className="inline-flex items-center gap-1 text-[#7dd3fc] font-semibold">
                  <Globe className="w-3.5 h-3.5" />
                  <span>
                    Grounded in Title{generatedCopyCache.grounded ? ' + Web Search' : ''} +{' '}
                    {generatedCopyCache.photoCountUsed ?? imageCount} Photos
                  </span>
                </span>
                {generatedCopyCache.modelUsed && <span>· Model: {generatedCopyCache.modelUsed}</span>}
                {htmlImportSnapshot && <span>· Original HTML import snapshot safely preserved</span>}
              </div>
            )}

            {/* Product Description (EN - Strictly English, Max 10 Lines) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-[#e2f4ff]">
                  Product Description (EN - Strictly English)
                </label>
                <span
                  className={`text-[11px] font-mono tabular-nums font-semibold ${
                    descLineCount > 10 ? 'text-amber-300' : 'text-[#7dd3fc]'
                  }`}
                >
                  {descLineCount} / 10 lines max
                </span>
              </div>
              <textarea
                rows={6}
                value={prodForm.description ?? ''}
                onChange={(e) => {
                  const nextDesc = e.target.value;
                  setProdForm((prev) => ({ ...prev, description: nextDesc }));
                }}
                placeholder="Refined editorial English product description (max 10 lines)..."
                className="w-full px-3.5 py-2.5 text-xs sm:text-[13px] bg-[#071a25] text-[#f8fcff] placeholder-[#6e98b3] border border-[#94e0ff]/25 rounded-xl focus:border-[#7dd3fc] focus:ring-2 focus:ring-[#38bdf8]/25 focus:outline-hidden leading-relaxed"
              />
              {hasGeorgianDesc && (
                <p className="text-[11px] text-amber-300 font-medium">
                  Non-English characters detected in EN description. Click Generate Luxury Copy to rewrite strictly in English.
                </p>
              )}
            </div>

            {/* 4 Numbered Single-Line Key Features (1–4) */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-[#e2f4ff]">
                  Key Features (1–4 · Concise Single-Line Specs)
                </label>
                <span className="text-[11px] text-[#9ec5dc]">
                  One crisp spec or hook per line — zero clipping
                </span>
              </div>

              <div className="space-y-2">
                {[0, 1, 2, 3].map((featIdx) => {
                  const currentVal = prodForm.featuresEn?.[featIdx] ?? '';
                  return (
                    <div
                      key={featIdx}
                      className="flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl bg-[#071a25] border border-[#94e0ff]/25 focus-within:border-[#7dd3fc]"
                    >
                      <span className="w-6 h-6 rounded-lg bg-[#103244] border border-[#94e0ff]/35 text-[#7dd3fc] flex items-center justify-center font-bold text-xs tabular-nums shrink-0">
                        {featIdx + 1}
                      </span>
                      <input
                        type="text"
                        value={currentVal}
                        onChange={(e) =>
                          onFeatureChange(featIdx, e.target.value.replace(/\r?\n+/g, ' '), 'en')
                        }
                        placeholder={`Single-line grounded feature #${featIdx + 1}`}
                        className="flex-1 min-w-0 bg-transparent text-xs sm:text-[13px] text-[#f8fcff] placeholder-[#6e98b3] focus:outline-hidden"
                      />
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Viral Social & YouTube Tags with One-Click Copy */}
            <div className="pt-2 border-t border-[#94e0ff]/15 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-[#e2f4ff]">
                  Viral Social &amp; YouTube Tags
                </label>
                <button
                  type="button"
                  onClick={() =>
                    handleCopyText(
                      [youtubeTags ? `YouTube Tags:\n${youtubeTags}` : '', socialHashtags ? `Social Hashtags:\n${socialHashtags}` : '']
                        .filter(Boolean)
                        .join('\n\n'),
                      'all'
                    )
                  }
                  disabled={!youtubeTags.trim() && !socialHashtags.trim()}
                  className="px-2.5 py-1 rounded-lg bg-[#103244] hover:bg-[#164257] disabled:opacity-40 border border-[#94e0ff]/25 text-[#e2f4ff] text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  {copiedField === 'all' ? <Check className="w-3 h-3 text-emerald-300" /> : <Copy className="w-3 h-3 text-[#7dd3fc]" />}
                  <span>Copy All Tags</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl bg-[#071a25] border border-[#94e0ff]/20 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[#cce9f8]">YouTube SEO &amp; Shorts Tags</span>
                    <button
                      type="button"
                      onClick={() => handleCopyText(youtubeTags, 'yt')}
                      disabled={!youtubeTags.trim()}
                      className="px-2 py-0.5 rounded-md bg-[#103244] hover:bg-[#164257] disabled:opacity-40 border border-[#94e0ff]/25 text-[10px] font-bold text-[#7dd3fc] flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      {copiedField === 'yt' ? <Check className="w-3 h-3 text-emerald-300" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedField === 'yt' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={youtubeTags}
                    onChange={(e) => setYoutubeTags(e.target.value)}
                    placeholder="Comma-separated YouTube SEO & #Shorts tags..."
                    className="w-full bg-transparent text-[11px] text-[#e2f4ff] placeholder-[#6e98b3] focus:outline-hidden resize-none leading-relaxed"
                  />
                </div>

                <div className="p-3 rounded-xl bg-[#071a25] border border-[#94e0ff]/20 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[#cce9f8]">TikTok / IG / FB Hashtags</span>
                    <button
                      type="button"
                      onClick={() => handleCopyText(socialHashtags, 'social')}
                      disabled={!socialHashtags.trim()}
                      className="px-2 py-0.5 rounded-md bg-[#103244] hover:bg-[#164257] disabled:opacity-40 border border-[#94e0ff]/25 text-[10px] font-bold text-[#7dd3fc] flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      {copiedField === 'social' ? <Check className="w-3 h-3 text-emerald-300" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedField === 'social' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={socialHashtags}
                    onChange={(e) => setSocialHashtags(e.target.value)}
                    placeholder="#ViralFinds #SmartTech ..."
                    className="w-full bg-transparent text-[11px] text-[#e2f4ff] placeholder-[#6e98b3] focus:outline-hidden resize-none leading-relaxed"
                  />
                </div>
              </div>
            </div>

            {/* Preserved Imported HTML Specs & Tabs Preview */}
            {importedSpecsList.length > 0 && (
              <div className="rounded-xl bg-[#071a25]/90 border border-[#94e0ff]/20 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowImportedSpecs((prev) => !prev)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between text-left hover:bg-[#0b2533] transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2 text-[11px] font-bold text-[#cce9f8]">
                    <FileCode2 className="w-3.5 h-3.5 text-[#7dd3fc]" />
                    <span>Preserved Imported HTML Specs &amp; Tabs ({importedSpecsList.length})</span>
                  </span>
                  {showImportedSpecs ? (
                    <ChevronUp className="w-3.5 h-3.5 text-[#9ec5dc]" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-[#9ec5dc]" />
                  )}
                </button>
                {showImportedSpecs && (
                  <div className="px-3.5 pb-3 pt-1 border-t border-[#94e0ff]/15 max-h-40 overflow-y-auto space-y-1">
                    {importedSpecsList.map((spec, sIdx) => (
                      <div key={sIdx} className="text-[11px] text-[#b4d9ee] leading-snug">
                        · {spec}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Queued Imported Customer Reviews (New Scraper Imports) */}
          {!editingProduct && Array.isArray(prodForm.pendingReviews) && prodForm.pendingReviews.length > 0 && (
            <div className="p-4 rounded-2xl bg-[#0b2533]/90 border border-[#94e0ff]/20 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold flex items-center gap-2 text-[#f8fcff]">
                  <MessageSquare className="w-4 h-4 text-[#7dd3fc]" />
                  <span>Imported Customer Reviews Queued ({prodForm.pendingReviews.length})</span>
                </span>
                <span className="text-[11px] text-[#9ec5dc]">Saved on publish</span>
              </div>
              <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                {prodForm.pendingReviews.map((rev, idx) => (
                  <div
                    key={`modal-rev-${idx}`}
                    className="p-2.5 rounded-xl bg-[#071a25] border border-[#94e0ff]/15 flex items-start justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-2 text-[11px]">
                        <span className="font-bold text-[#f8fcff]">{rev.author_name}</span>
                        <span className="text-amber-300">{'★'.repeat(rev.rating)}</span>
                        {rev.review_date && <span className="text-[#9ec5dc] text-[10px]">{rev.review_date}</span>}
                      </div>
                      {rev.title && <p className="font-semibold text-[#e2f4ff] text-[11px]">{rev.title}</p>}
                      <p className="text-[#9ec5dc] text-[11px] line-clamp-2">{rev.comment}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setProdForm((prev) => ({
                          ...prev,
                          pendingReviews: (prev.pendingReviews || []).filter((_, i) => i !== idx),
                        }))
                      }
                      className="p-1 rounded-lg text-[#9ec5dc] hover:text-rose-300 hover:bg-rose-500/15 cursor-pointer shrink-0"
                      title="Remove review"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 4. Global Product Videos */}
          <div className="p-4 sm:p-5 rounded-2xl bg-[#0b2533]/90 border border-[#94e0ff]/20 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs sm:text-sm font-bold flex items-center gap-2 text-[#f8fcff]">
                <Video className="w-4 h-4 text-[#7dd3fc]" />
                <span>Global Product Videos</span>
              </label>
              <span className="text-[11px] text-[#9ec5dc]">Appears in gallery for all variants</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 bg-[#071a25] p-3 rounded-xl border border-[#94e0ff]/20">
              <div className="sm:col-span-6">
                <input
                  type="text"
                  value={newVideoUrl}
                  onChange={(e) => setNewVideoUrl(e.target.value)}
                  placeholder="YouTube URL (https://youtube.com/...)"
                  className="w-full px-3 py-2 text-xs bg-[#061620] border border-[#94e0ff]/20 rounded-lg text-[#f8fcff] placeholder-[#6e98b3] focus:outline-hidden focus:border-[#7dd3fc]"
                />
              </div>
              <div className="sm:col-span-4">
                <input
                  type="text"
                  value={newVideoTitle}
                  onChange={(e) => setNewVideoTitle(e.target.value)}
                  placeholder="Video title (optional)"
                  className="w-full px-3 py-2 text-xs bg-[#061620] border border-[#94e0ff]/20 rounded-lg text-[#f8fcff] placeholder-[#6e98b3] focus:outline-hidden focus:border-[#7dd3fc]"
                />
              </div>
              <div className="sm:col-span-2">
                <button
                  type="button"
                  onClick={onAddYouTubeVideo}
                  className="w-full py-2 rounded-lg bg-[#103244] hover:bg-[#164257] border border-[#94e0ff]/30 text-[#e2f4ff] font-bold text-xs transition-colors cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5 text-[#7dd3fc]" />
                  <span>YouTube</span>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between pt-0.5">
              <input
                ref={videoFileInputRef}
                type="file"
                accept="video/mp4,video/webm,video/ogg"
                onChange={onUploadVideoFile}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => videoFileInputRef.current?.click()}
                className="px-3.5 py-1.5 rounded-xl bg-[#103244] hover:bg-[#164257] text-[#e2f4ff] text-xs font-semibold border border-[#94e0ff]/25 transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-[#7dd3fc]" />
                <span>Upload MP4/WebM Video to R2</span>
              </button>
              <span className="text-[11px] text-[#6e98b3]">Max 50MB</span>
            </div>

            {parseVideos(prodForm.videos).length > 0 && (
              <div className="space-y-2 pt-2 border-t border-[#94e0ff]/15">
                {parseVideos(prodForm.videos).map((vid, idx) => (
                  <div
                    key={vid.id || idx}
                    className="flex items-center justify-between p-2.5 rounded-xl bg-[#071a25] border border-[#94e0ff]/20 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="p-1.5 rounded-lg bg-[#103244] text-[#7dd3fc]">
                        <Film className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-bold text-[#f8fcff] truncate">{vid.title || 'Product Video'}</p>
                        <p className="text-[10px] text-[#9ec5dc] font-mono truncate">{vid.url}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemoveVideo(idx)}
                      className="p-1.5 text-[#9ec5dc] hover:text-rose-300 hover:bg-rose-500/15 rounded-lg transition-colors cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 5. Color & Size Variants Builder */}
          <div className="space-y-2">
            {imageCount > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <span className="text-[11px] font-semibold text-[#9ec5dc]">
                  AutoColorVision · Detect color swatches from gallery photos
                </span>
                <button
                  type="button"
                  disabled={isDetectingModalColors}
                  onClick={onAutoDetectColors}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#103244] hover:bg-[#164257] border border-[#94e0ff]/30 text-[#e2f4ff] text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isDetectingModalColors ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#7dd3fc]" />
                      <span>Detecting Colors...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5 text-[#7dd3fc]" />
                      <span>Auto-Detect Colors from Photos</span>
                    </>
                  )}
                </button>
              </div>
            )}

            <AdminVariantBuilder
              variants={parseVariants(prodForm.variants)}
              onChange={(nextVariants) => setProdForm((prev) => ({ ...prev, variants: nextVariants }))}
              availableImages={images}
              defaultPrice={Number(prodForm.price) || 0}
              theme="dark"
              onUploadImage={onUploadVariantImage}
              isKa={isKa}
            />
          </div>
        </form>

        {/* Sticky Frosted Footer */}
        <div className="shrink-0 px-5 sm:px-7 py-3.5 bg-[#081d2b]/95 backdrop-blur-xl border-t border-[#94e0ff]/20 flex items-center justify-between gap-3">
          <span className="text-[11px] text-[#9ec5dc] hidden sm:inline">
            Changes apply only to this product when you click Save Changes.
          </span>
          <div className="flex items-center gap-2.5 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-[#103244] hover:bg-[#164257] border border-[#94e0ff]/30 text-[#e2f4ff] font-bold text-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="admin-product-modal-form"
              disabled={isSavingProduct}
              className="px-5 py-2 rounded-xl bg-gradient-to-b from-[#38bdf8] to-[#0284c7] hover:brightness-110 disabled:opacity-55 text-white font-bold text-xs border border-[#e0f2fe]/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_4px_14px_rgba(2,132,199,0.35)] flex items-center gap-2 transition-all cursor-pointer whitespace-nowrap"
            >
              {isSavingProduct ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                  <span>Saving...</span>
                </>
              ) : (
                <span>{isKa ? 'ცვლილებების შენახვა' : 'Save Changes'}</span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
