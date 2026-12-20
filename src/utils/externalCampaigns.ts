import { Product } from '../types';
import { isFakeStudioProduct } from '../data/initialProducts';
import { getProductPricing, getProductTitle, getRealProductImage } from './collageTypes';
import { CANONICAL_ORIGIN, getCanonicalProductPath } from './seo';

export type ExternalPlatform = 'facebook' | 'instagram' | 'tiktok' | 'youtube';

export type ExternalCampaignStatus = 'draft' | 'scheduled' | 'published' | 'paused';

export type CompositionTemplateId =
  | 'single-hero'
  | 'split-2'
  | 'grid-2x2'
  | 'collage-3'
  | 'strip-carousel';

export type CompositionAspectRatio = '1:1' | '4:5' | '9:16' | '16:9';

export type CompositionBackgroundId =
  | 'dark-obsidian'
  | 'light-gallery'
  | 'brand-crimson-navy'
  | 'brand-electric-slate'
  | 'brand-midnight-gold';

export type CompositionFrameId =
  | 'none'
  | 'hairline'
  | 'white-frame'
  | 'brand-accent'
  | 'polaroid';

export type ImageFitMode = 'contain' | 'cover';

export interface PlatformMeta {
  id: ExternalPlatform;
  name: string;
  handle: string;
  displayLabel: string;
  defaultAspectRatio: CompositionAspectRatio;
  maxCaptionLength: number;
  profileUrl: string;
  composerUrl: string;
  accentHex: string;
  aspectHint: string;
}

export const EXTERNAL_PLATFORMS: PlatformMeta[] = [
  {
    id: 'facebook',
    name: 'Facebook',
    handle: 'DbuyStore',
    displayLabel: 'Facebook (DbuyStore)',
    defaultAspectRatio: '1:1',
    maxCaptionLength: 2200,
    profileUrl: 'https://www.facebook.com/DbuyStore',
    composerUrl: 'https://www.facebook.com/sharer/sharer.php',
    accentHex: '#1877F2',
    aspectHint: '1:1 Feed Post',
  },
  {
    id: 'instagram',
    name: 'Instagram',
    handle: '@dbuy.store',
    displayLabel: 'Instagram (@dbuy.store)',
    defaultAspectRatio: '4:5',
    maxCaptionLength: 2200,
    profileUrl: 'https://www.instagram.com/dbuy.store/',
    composerUrl: 'https://www.instagram.com/dbuy.store/',
    accentHex: '#E1306C',
    aspectHint: '4:5 Feed / 1:1 Post',
  },
  {
    id: 'tiktok',
    name: 'TikTok',
    handle: '@dbuy.store',
    displayLabel: 'TikTok (@dbuy.store)',
    defaultAspectRatio: '9:16',
    maxCaptionLength: 2200,
    profileUrl: 'https://www.tiktok.com/@dbuy.store',
    composerUrl: 'https://www.tiktok.com/upload',
    accentHex: '#111827',
    aspectHint: '9:16 Vertical',
  },
  {
    id: 'youtube',
    name: 'YouTube',
    handle: '@DbuyStore',
    displayLabel: 'YouTube (@DbuyStore)',
    defaultAspectRatio: '16:9',
    maxCaptionLength: 5000,
    profileUrl: 'https://www.youtube.com/@DbuyStore',
    composerUrl: 'https://studio.youtube.com/',
    accentHex: '#FF0000',
    aspectHint: '16:9 Thumbnail / 9:16 Shorts',
  },
];

export const PLATFORM_MAP: Record<ExternalPlatform, PlatformMeta> = EXTERNAL_PLATFORMS.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<ExternalPlatform, PlatformMeta>
);

export interface AspectRatioSpec {
  id: CompositionAspectRatio;
  label: string;
  useCase: string;
  width: number;
  height: number;
}

export const ASPECT_RATIO_SPECS: AspectRatioSpec[] = [
  {
    id: '1:1',
    label: '1:1',
    useCase: 'Facebook / Instagram Post',
    width: 1080,
    height: 1080,
  },
  {
    id: '4:5',
    label: '4:5',
    useCase: 'Instagram Feed',
    width: 1080,
    height: 1350,
  },
  {
    id: '9:16',
    label: '9:16',
    useCase: 'TikTok / Reels / Shorts',
    width: 1080,
    height: 1920,
  },
  {
    id: '16:9',
    label: '16:9',
    useCase: 'YouTube Thumbnail',
    width: 1920,
    height: 1080,
  },
];

export const ASPECT_RATIO_MAP: Record<CompositionAspectRatio, AspectRatioSpec> =
  ASPECT_RATIO_SPECS.reduce((acc, item) => {
    acc[item.id] = item;
    return acc;
  }, {} as Record<CompositionAspectRatio, AspectRatioSpec>);

export interface LayoutTemplateSpec {
  id: CompositionTemplateId;
  label: string;
  shortLabel: string;
  description: string;
  minProducts: number;
  maxProducts: number;
  recommendedCount: number;
}

export const COMPOSITION_TEMPLATES: LayoutTemplateSpec[] = [
  {
    id: 'single-hero',
    label: 'Single Hero',
    shortLabel: 'Single',
    description: '1 focal product centered at full scale.',
    minProducts: 1,
    maxProducts: 1,
    recommendedCount: 1,
  },
  {
    id: 'split-2',
    label: 'Split 2',
    shortLabel: 'Split 2',
    description: '2 products side by side or stacked cleanly.',
    minProducts: 2,
    maxProducts: 2,
    recommendedCount: 2,
  },
  {
    id: 'collage-3',
    label: 'Collage 3',
    shortLabel: 'Collage 3',
    description: '1 large feature tile + 2 supporting tiles.',
    minProducts: 3,
    maxProducts: 3,
    recommendedCount: 3,
  },
  {
    id: 'grid-2x2',
    label: 'Grid 2×2',
    shortLabel: '2×2',
    description: '4 balanced product tiles in a sharp grid.',
    minProducts: 4,
    maxProducts: 4,
    recommendedCount: 4,
  },
  {
    id: 'strip-carousel',
    label: 'Strip / Carousel',
    shortLabel: 'Strip',
    description: 'Up to 6 products in a horizontal showcase strip.',
    minProducts: 2,
    maxProducts: 6,
    recommendedCount: 5,
  },
];

export interface BackgroundSpec {
  id: CompositionBackgroundId;
  label: string;
  isLight: boolean;
  swatchCss: string;
  baseColor: string;
  gradientStops: [string, string, string];
  accentColor: string;
  textColor: string;
  mutedTextColor: string;
  brandPillBg: string;
  brandPillText: string;
}

export const COMPOSITION_BACKGROUNDS: BackgroundSpec[] = [
  {
    id: 'dark-obsidian',
    label: 'Dark Obsidian',
    isLight: false,
    swatchCss: 'linear-gradient(135deg, #090D16 0%, #111827 55%, #1E293B 100%)',
    baseColor: '#090D16',
    gradientStops: ['#070A12', '#0F172A', '#1E293B'],
    accentColor: '#38BDF8',
    textColor: '#F8FAFC',
    mutedTextColor: '#CBD5E1',
    brandPillBg: 'rgba(15, 23, 42, 0.88)',
    brandPillText: '#F8FAFC',
  },
  {
    id: 'light-gallery',
    label: 'Light Gallery',
    isLight: true,
    swatchCss: 'linear-gradient(135deg, #FFFFFF 0%, #F1F5F9 55%, #E2E8F0 100%)',
    baseColor: '#F8FAFC',
    gradientStops: ['#FFFFFF', '#F1F5F9', '#E2E8F0'],
    accentColor: '#0F172A',
    textColor: '#0F172A',
    mutedTextColor: '#475569',
    brandPillBg: 'rgba(15, 23, 42, 0.92)',
    brandPillText: '#FFFFFF',
  },
  {
    id: 'brand-crimson-navy',
    label: 'Brand Crimson',
    isLight: false,
    swatchCss: 'linear-gradient(135deg, #090D16 0%, #580C18 52%, #B91C1C 100%)',
    baseColor: '#090D16',
    gradientStops: ['#090D16', '#580C18', '#B91C1C'],
    accentColor: '#F87171',
    textColor: '#FFFFFF',
    mutedTextColor: '#FECACA',
    brandPillBg: 'rgba(9, 13, 22, 0.86)',
    brandPillText: '#FFFFFF',
  },
  {
    id: 'brand-electric-slate',
    label: 'Brand Cobalt',
    isLight: false,
    swatchCss: 'linear-gradient(135deg, #0A1020 0%, #1E3A8A 55%, #2563EB 100%)',
    baseColor: '#0A1020',
    gradientStops: ['#0A1020', '#1E3A8A', '#2563EB'],
    accentColor: '#60A5FA',
    textColor: '#FFFFFF',
    mutedTextColor: '#DBEAFE',
    brandPillBg: 'rgba(10, 16, 32, 0.86)',
    brandPillText: '#FFFFFF',
  },
  {
    id: 'brand-midnight-gold',
    label: 'Midnight Gold',
    isLight: false,
    swatchCss: 'linear-gradient(135deg, #0B0B0F 0%, #27221A 60%, #785A28 100%)',
    baseColor: '#0B0B0F',
    gradientStops: ['#0B0B0F', '#27221A', '#785A28'],
    accentColor: '#F5C451',
    textColor: '#FFFFFF',
    mutedTextColor: '#FDE68A',
    brandPillBg: 'rgba(11, 11, 15, 0.88)',
    brandPillText: '#FDE68A',
  },
];

export const BACKGROUND_MAP: Record<CompositionBackgroundId, BackgroundSpec> =
  COMPOSITION_BACKGROUNDS.reduce((acc, item) => {
    acc[item.id] = item;
    return acc;
  }, {} as Record<CompositionBackgroundId, BackgroundSpec>);

export interface FrameSpec {
  id: CompositionFrameId;
  label: string;
  description: string;
}

export const COMPOSITION_FRAMES: FrameSpec[] = [
  { id: 'none', label: 'Borderless', description: 'Edge-to-edge clean cut' },
  { id: 'hairline', label: 'Hairline', description: 'Subtle crisp 2px outline' },
  { id: 'white-frame', label: 'White Frame', description: 'Bold editorial white border' },
  { id: 'brand-accent', label: 'Accent Frame', description: 'Theme-matched rim border' },
  { id: 'polaroid', label: 'Polaroid', description: 'White studio card base' },
];

export const CAMPAIGN_STATUSES: { id: ExternalCampaignStatus; label: string }[] = [
  { id: 'draft', label: 'Draft' },
  { id: 'scheduled', label: 'Scheduled' },
  { id: 'published', label: 'Published' },
  { id: 'paused', label: 'Paused' },
];

export interface CompositionSlotTransform {
  productId: string;
  imageUrl: string; // Always a real product image URL from product.image or product.images
  offsetX: number; // -100 to 100 (% relative to slot width)
  offsetY: number; // -100 to 100 (% relative to slot height)
  scale: number; // 0.5 to 2.5
  fit: ImageFitMode;
}

export interface CompositionOverlayOptions {
  showPrice: boolean;
  showOriginalPrice: boolean;
  showDiscountBadge: boolean;
  showShortTitle: boolean;
  showBrandDomain: boolean;
  showWorldwideShipping: boolean;
  showHeadline: boolean;
  headlineText: string;
}

export interface CompositionConfig {
  templateId: CompositionTemplateId;
  aspectRatio: CompositionAspectRatio;
  backgroundId: CompositionBackgroundId;
  frameId: CompositionFrameId;
  padding: number; // 0 to 80 (scaled proportionally to 1080px base)
  gap: number; // 0 to 48
  cornerRadius: number; // 0 to 44
  slots: CompositionSlotTransform[];
  overlays: CompositionOverlayOptions;
}

export interface ExternalCampaign {
  id: string;
  title: string;
  platform: ExternalPlatform;
  status: ExternalCampaignStatus;
  caption: string;
  hashtags: string;
  ctaLink: string;
  scheduledAt: string; // Local datetime ISO string YYYY-MM-DDTHH:mm or empty
  productIds: string[];
  composition: CompositionConfig;
  previewDataUrl?: string; // Lightweight JPEG thumbnail stored locally (never uploaded to R2)
  createdAt: string;
  updatedAt: string;
}

export const EXTERNAL_CAMPAIGNS_STORAGE_KEY = 'dbuy_external_campaigns_v1';

/**
 * Strictly returns ONLY genuine catalog products that have their own real image.
 * Fake/studio reference products and items missing real photos are excluded.
 */
export function getEligibleRealProducts(products: Product[]): Product[] {
  if (!Array.isArray(products)) return [];
  const seen = new Set<string>();
  const eligible: Product[] = [];
  for (const prod of products) {
    if (!prod || !prod.id) continue;
    if (isFakeStudioProduct(prod)) continue;
    const id = String(prod.id).trim();
    if (!id || seen.has(id)) continue;
    const realImg = getRealProductImage(prod);
    if (!realImg) continue;
    seen.add(id);
    eligible.push(prod);
  }
  return eligible;
}

/**
 * Returns all unique real image URLs belonging to a product (never placeholders).
 */
export function getProductRealGallery(product: Product | null | undefined): string[] {
  if (!product) return [];
  const urls: string[] = [];
  const pushIfReal = (candidate: unknown) => {
    if (typeof candidate !== 'string') return;
    const clean = candidate.trim();
    if (!clean) return;
    if (/placeholder|no-image|dummy|\/uploads\/ref-/i.test(clean)) return;
    if (/^javascript:/i.test(clean) || /^vbscript:/i.test(clean)) return;
    if (!urls.includes(clean)) urls.push(clean);
  };
  pushIfReal(product.image);
  if (Array.isArray(product.images)) {
    for (const img of product.images) {
      pushIfReal(img);
    }
  }
  return urls;
}

export function getShortProductTitle(product: Product | null | undefined, maxLen = 34): string {
  const full = getProductTitle(product);
  if (!full) return '';
  if (full.length <= maxLen) return full;
  const trimmed = full.slice(0, maxLen).replace(/\s+\S*$/, '').trim();
  return `${trimmed || full.slice(0, maxLen).trim()}…`;
}

export function getCanonicalProductUrl(product: Product | null | undefined): string {
  if (!product || !product.id) return CANONICAL_ORIGIN;
  return `${CANONICAL_ORIGIN}${getCanonicalProductPath(product)}`;
}

export function createDefaultSlotTransform(
  product: Product,
  preferredImageUrl?: string
): CompositionSlotTransform {
  const gallery = getProductRealGallery(product);
  const imageUrl =
    preferredImageUrl && gallery.includes(preferredImageUrl)
      ? preferredImageUrl
      : gallery[0] || getRealProductImage(product);
  return {
    productId: String(product.id),
    imageUrl,
    offsetX: 0,
    offsetY: 0,
    scale: 1,
    fit: 'contain',
  };
}

export function createDefaultComposition(
  platform: ExternalPlatform = 'instagram'
): CompositionConfig {
  const meta = PLATFORM_MAP[platform];
  return {
    templateId: 'single-hero',
    aspectRatio: meta.defaultAspectRatio,
    backgroundId: 'dark-obsidian',
    frameId: 'white-frame',
    padding: 36,
    gap: 18,
    cornerRadius: 20,
    slots: [],
    overlays: {
      showPrice: true,
      showOriginalPrice: true,
      showDiscountBadge: true,
      showShortTitle: true,
      showBrandDomain: true,
      showWorldwideShipping: true,
      showHeadline: false,
      headlineText: '',
    },
  };
}

export function createEmptyCampaign(platform: ExternalPlatform = 'instagram'): ExternalCampaign {
  const now = new Date().toISOString();
  return {
    id: `ext-camp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: '',
    platform,
    status: 'draft',
    caption: '',
    hashtags: '#dbuystore #worldwideshipping #techdeals',
    ctaLink: CANONICAL_ORIGIN,
    scheduledAt: '',
    productIds: [],
    composition: createDefaultComposition(platform),
    createdAt: now,
    updatedAt: now,
  };
}

export function loadExternalCampaigns(): ExternalCampaign[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(EXTERNAL_CAMPAIGNS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item === 'object' && typeof item.id === 'string')
      .map((item) => normalizeExternalCampaign(item));
  } catch {
    return [];
  }
}

export function saveExternalCampaigns(campaigns: ExternalCampaign[]): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(EXTERNAL_CAMPAIGNS_STORAGE_KEY, JSON.stringify(campaigns));
    return true;
  } catch {
    // Retry without base64 thumbnails if localStorage quota is tight
    try {
      const stripped = campaigns.map(({ previewDataUrl: _drop, ...rest }) => rest);
      window.localStorage.setItem(EXTERNAL_CAMPAIGNS_STORAGE_KEY, JSON.stringify(stripped));
      return true;
    } catch {
      return false;
    }
  }
}

export function normalizeExternalCampaign(raw: any): ExternalCampaign {
  const platform: ExternalPlatform = ['facebook', 'instagram', 'tiktok', 'youtube'].includes(
    raw?.platform
  )
    ? raw.platform
    : 'instagram';
  const status: ExternalCampaignStatus = ['draft', 'scheduled', 'published', 'paused'].includes(
    raw?.status
  )
    ? raw.status
    : 'draft';
  const defaultComp = createDefaultComposition(platform);
  const rawComp = raw?.composition || {};
  const templateId: CompositionTemplateId = [
    'single-hero',
    'split-2',
    'grid-2x2',
    'collage-3',
    'strip-carousel',
  ].includes(rawComp.templateId)
    ? rawComp.templateId
    : defaultComp.templateId;
  const aspectRatio: CompositionAspectRatio = ['1:1', '4:5', '9:16', '16:9'].includes(
    rawComp.aspectRatio
  )
    ? rawComp.aspectRatio
    : defaultComp.aspectRatio;
  const backgroundId: CompositionBackgroundId = BACKGROUND_MAP[rawComp.backgroundId as CompositionBackgroundId]
    ? rawComp.backgroundId
    : defaultComp.backgroundId;
  const frameId: CompositionFrameId = [
    'none',
    'hairline',
    'white-frame',
    'brand-accent',
    'polaroid',
  ].includes(rawComp.frameId)
    ? rawComp.frameId
    : defaultComp.frameId;

  const slots: CompositionSlotTransform[] = Array.isArray(rawComp.slots)
    ? rawComp.slots
        .filter((s: any) => s && typeof s.productId === 'string' && typeof s.imageUrl === 'string' && s.imageUrl.trim())
        .slice(0, 6)
        .map((s: any) => ({
          productId: String(s.productId),
          imageUrl: String(s.imageUrl).trim(),
          offsetX: Number.isFinite(Number(s.offsetX)) ? Math.max(-100, Math.min(100, Number(s.offsetX))) : 0,
          offsetY: Number.isFinite(Number(s.offsetY)) ? Math.max(-100, Math.min(100, Number(s.offsetY))) : 0,
          scale: Number.isFinite(Number(s.scale)) ? Math.max(0.5, Math.min(2.5, Number(s.scale))) : 1,
          fit: s.fit === 'cover' ? 'cover' : 'contain',
        }))
    : [];

  const productIds: string[] = Array.isArray(raw?.productIds)
    ? raw.productIds.map((id: unknown) => String(id)).filter(Boolean).slice(0, 6)
    : slots.map((s) => s.productId);

  const rawOverlays = rawComp.overlays || {};

  return {
    id: String(raw?.id || `ext-camp-${Date.now()}`),
    title: String(raw?.title || '').trim(),
    platform,
    status,
    caption: String(raw?.caption || ''),
    hashtags: String(raw?.hashtags || ''),
    ctaLink: String(raw?.ctaLink || CANONICAL_ORIGIN).trim() || CANONICAL_ORIGIN,
    scheduledAt: String(raw?.scheduledAt || '').trim(),
    productIds,
    composition: {
      templateId,
      aspectRatio,
      backgroundId,
      frameId,
      padding: Number.isFinite(Number(rawComp.padding)) ? Math.max(0, Math.min(80, Number(rawComp.padding))) : defaultComp.padding,
      gap: Number.isFinite(Number(rawComp.gap)) ? Math.max(0, Math.min(48, Number(rawComp.gap))) : defaultComp.gap,
      cornerRadius: Number.isFinite(Number(rawComp.cornerRadius)) ? Math.max(0, Math.min(44, Number(rawComp.cornerRadius))) : defaultComp.cornerRadius,
      slots,
      overlays: {
        showPrice: typeof rawOverlays.showPrice === 'boolean' ? rawOverlays.showPrice : true,
        showOriginalPrice: typeof rawOverlays.showOriginalPrice === 'boolean' ? rawOverlays.showOriginalPrice : true,
        showDiscountBadge: typeof rawOverlays.showDiscountBadge === 'boolean' ? rawOverlays.showDiscountBadge : true,
        showShortTitle: typeof rawOverlays.showShortTitle === 'boolean' ? rawOverlays.showShortTitle : true,
        showBrandDomain: typeof rawOverlays.showBrandDomain === 'boolean' ? rawOverlays.showBrandDomain : true,
        showWorldwideShipping: typeof rawOverlays.showWorldwideShipping === 'boolean' ? rawOverlays.showWorldwideShipping : true,
        showHeadline: typeof rawOverlays.showHeadline === 'boolean' ? rawOverlays.showHeadline : false,
        headlineText: String(rawOverlays.headlineText || ''),
      },
    },
    previewDataUrl: typeof raw?.previewDataUrl === 'string' && raw.previewDataUrl.startsWith('data:image/')
      ? raw.previewDataUrl
      : undefined,
    createdAt: String(raw?.createdAt || new Date().toISOString()),
    updatedAt: String(raw?.updatedAt || new Date().toISOString()),
  };
}

export function suggestTemplateForCount(count: number): CompositionTemplateId {
  if (count <= 1) return 'single-hero';
  if (count === 2) return 'split-2';
  if (count === 3) return 'collage-3';
  if (count === 4) return 'grid-2x2';
  return 'strip-carousel';
}

export interface SlotRect {
  index: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Computes exact pixel rectangles for each slot given template, count, canvas dimensions, and overlays.
 */
export function computeTemplateSlotRects(
  templateId: CompositionTemplateId,
  slotCount: number,
  area: { x: number; y: number; w: number; h: number },
  gap: number
): SlotRect[] {
  const count = Math.max(0, Math.min(6, slotCount));
  if (count === 0) return [];

  const { x, y, w, h } = area;

  if (templateId === 'single-hero' || count === 1) {
    return [{ index: 0, x, y, w, h }];
  }

  if (templateId === 'split-2' || count === 2) {
    const isTall = h > w * 1.15;
    if (isTall) {
      const tileH = (h - gap) / 2;
      return [
        { index: 0, x, y, w, h: tileH },
        { index: 1, x, y: y + tileH + gap, w, h: tileH },
      ];
    }
    const tileW = (w - gap) / 2;
    return [
      { index: 0, x, y, w: tileW, h },
      { index: 1, x: x + tileW + gap, y, w: tileW, h },
    ];
  }

  if (templateId === 'collage-3' || count === 3) {
    const isTall = h > w * 1.15;
    if (isTall) {
      const heroH = (h - gap) * 0.58;
      const smallH = h - gap - heroH;
      const smallW = (w - gap) / 2;
      return [
        { index: 0, x, y, w, h: heroH },
        { index: 1, x, y: y + heroH + gap, w: smallW, h: smallH },
        { index: 2, x: x + smallW + gap, y: y + heroH + gap, w: smallW, h: smallH },
      ];
    }
    const heroW = (w - gap) * 0.6;
    const smallW = w - gap - heroW;
    const smallH = (h - gap) / 2;
    return [
      { index: 0, x, y, w: heroW, h },
      { index: 1, x: x + heroW + gap, y, w: smallW, h: smallH },
      { index: 2, x: x + heroW + gap, y: y + smallH + gap, w: smallW, h: smallH },
    ];
  }

  if (templateId === 'grid-2x2' || count === 4) {
    const tileW = (w - gap) / 2;
    const tileH = (h - gap) / 2;
    return [
      { index: 0, x, y, w: tileW, h: tileH },
      { index: 1, x: x + tileW + gap, y, w: tileW, h: tileH },
      { index: 2, x, y: y + tileH + gap, w: tileW, h: tileH },
      { index: 3, x: x + tileW + gap, y: y + tileH + gap, w: tileW, h: tileH },
    ];
  }

  // Strip / Carousel (up to 6 products)
  const isVeryTall = h > w * 1.4;
  if (isVeryTall && count >= 4) {
    // 2-column vertical lookbook strip for 9:16 Reels/TikTok
    const cols = 2;
    const rows = Math.ceil(count / cols);
    const tileW = (w - gap * (cols - 1)) / cols;
    const tileH = (h - gap * (rows - 1)) / rows;
    return Array.from({ length: count }, (_, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      return {
        index: i,
        x: x + col * (tileW + gap),
        y: y + row * (tileH + gap),
        w: tileW,
        h: tileH,
      };
    });
  }

  if (count <= 4 || w >= h * 1.35) {
    const tileW = (w - gap * (count - 1)) / count;
    return Array.from({ length: count }, (_, i) => ({
      index: i,
      x: x + i * (tileW + gap),
      y,
      w: tileW,
      h,
    }));
  }

  // Balanced 3-column strip rows for 1:1 / 4:5 with 5-6 items
  const cols = 3;
  const rows = Math.ceil(count / cols);
  const tileW = (w - gap * (cols - 1)) / cols;
  const tileH = (h - gap * (rows - 1)) / rows;
  return Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / cols);
    const col = i % cols;
    const isLastIncompleteRow = row === rows - 1 && count % cols !== 0;
    const itemsInRow = isLastIncompleteRow ? count % cols : cols;
    const rowW = isLastIncompleteRow ? (w - gap * (itemsInRow - 1)) / itemsInRow : tileW;
    return {
      index: i,
      x: x + col * (rowW + gap),
      y: y + row * (tileH + gap),
      w: rowW,
      h: tileH,
    };
  });
}

export function buildFullPostText(campaign: ExternalCampaign): string {
  const parts: string[] = [];
  if (campaign.caption.trim()) parts.push(campaign.caption.trim());
  if (campaign.ctaLink.trim()) parts.push(campaign.ctaLink.trim());
  if (campaign.hashtags.trim()) parts.push(campaign.hashtags.trim());
  return parts.join('\n\n');
}

export function buildPlatformShareUrl(campaign: ExternalCampaign): string {
  const meta = PLATFORM_MAP[campaign.platform];
  const url = campaign.ctaLink.trim() || CANONICAL_ORIGIN;
  const quote = buildFullPostText(campaign);
  if (campaign.platform === 'facebook') {
    return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}&quote=${encodeURIComponent(quote)}`;
  }
  return meta.composerUrl;
}

export function formatScheduledDateLabel(scheduledAt: string): string {
  if (!scheduledAt) return 'Unscheduled';
  const parsed = new Date(scheduledAt);
  if (Number.isNaN(parsed.getTime())) return scheduledAt;
  return parsed.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function buildQuickCaptionFromProducts(
  selectedProducts: Product[],
  platform: ExternalPlatform
): string {
  if (selectedProducts.length === 0) return '';
  if (selectedProducts.length === 1) {
    const prod = selectedProducts[0];
    const title = getProductTitle(prod);
    const pricing = getProductPricing(prod);
    const priceLine =
      pricing.discountPercent > 0 && pricing.originalPrice
        ? `$${pricing.price.toFixed(2)} (was $${pricing.originalPrice.toFixed(2)} — ${pricing.discountPercent}% off)`
        : `$${pricing.price.toFixed(2)}`;
    if (platform === 'youtube') {
      return `${title}\n\nPrice: ${priceLine}\nWorldwide tracked shipping from DBUY Store.`;
    }
    return `${title}\n${priceLine} · Worldwide shipping available at dbuystore.com.`;
  }

  const lines = selectedProducts.slice(0, 6).map((prod) => {
    const pricing = getProductPricing(prod);
    const discount = pricing.discountPercent > 0 ? ` (-${pricing.discountPercent}%)` : '';
    return `• ${getShortProductTitle(prod, 42)} — $${pricing.price.toFixed(2)}${discount}`;
  });
  return `Featured picks from DBUY Store:\n\n${lines.join('\n')}\n\nWorldwide shipping available at dbuystore.com.`;
}

export function getExportFilename(campaign: ExternalCampaign): string {
  const ratioSlug = campaign.composition.aspectRatio.replace(':', 'x');
  const titleSlug = (campaign.title || campaign.composition.templateId)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return `dbuy-${campaign.platform}-${titleSlug || 'campaign'}-${ratioSlug}.png`;
}

export function exportCampaignsAsJsonFile(campaigns: ExternalCampaign[]): void {
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    campaigns: campaigns.map(({ previewDataUrl: _drop, ...rest }) => rest),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `dbuy-external-campaigns-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
