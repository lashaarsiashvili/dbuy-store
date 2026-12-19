import { Product } from '../types';
import {
  generateCleanSlug,
  generateLegacySlug,
  getCanonicalProductPath,
  getStoredCustomSlug,
} from './seo';

export type CollageLayoutStyle =
  | 'hero-pedestal'
  | 'diagonal-action'
  | 'split-bundle'
  | 'spotlight-grid';

export type CampaignStatus = 'active' | 'draft' | 'paused';
export type CoverAspectRatio = '16:9' | '4:3' | '9:16';
export type CoverPaletteId =
  | 'crimson-navy'
  | 'frosted-ice'
  | 'midnight-luxury'
  | 'electric-slate';

export interface CollageCardLayout {
  productId: string;
  role: 'hero' | 'companion' | 'tile';
  cardTitle: string;
  cardSubtitle: string;
  badgeText: string;
  ctaText: string;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  zIndex: number;
}

export interface HomepageCollage {
  id: string;
  title: string;
  status: CampaignStatus;
  displayOrder: number;
  display_order?: number;
  layoutType?: CollageLayoutStyle;
  layout_type?: CollageLayoutStyle;
  layoutStyle: CollageLayoutStyle;
  coverImageUrl: string;
  cover_image_url?: string;
  coverAspectRatio: CoverAspectRatio;
  cover_aspect_ratio?: CoverAspectRatio;
  coverPalette: CoverPaletteId;
  cover_palette?: CoverPaletteId;
  headline: string;
  heroTitle: string;
  subheadline: string;
  heroSubtitle: string;
  badgeText: string;
  promoBadge: string;
  promoTitle: string;
  promoCode: string;
  ctaText: string;
  spotlightTitle: string;
  cards: CollageCardLayout[];
  selectedProductIds: string[];
  selected_product_ids?: string[];
  themeAccent?: string;
  endsAt: string;
  ends_at?: string;
  isActive?: boolean;
  is_active?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CompositionStyleOption {
  id: CollageLayoutStyle;
  label: string;
  shortLabel: string;
  description: string;
  recommendedCount: string;
}

export const COMPOSITION_STYLES: CompositionStyleOption[] = [
  {
    id: 'hero-pedestal',
    label: 'Hero Pedestal Showcase',
    shortLabel: 'Hero Pedestal',
    description:
      'Featured product large in the foreground with companion items elevated on studio podiums behind it.',
    recommendedCount: '3–5 items',
  },
  {
    id: 'diagonal-action',
    label: 'Diagonal Action Collage',
    shortLabel: 'Diagonal Action',
    description:
      'Overlapping tilted product cards with crisp white and cyan outlines, discount badges, and kinetic accent lines.',
    recommendedCount: '2–5 items',
  },
  {
    id: 'split-bundle',
    label: 'Split Bundle Comparison',
    shortLabel: 'Split Bundle',
    description:
      'Balanced side-by-side Complete Setup layout with individual pricing and combined bundle savings callout.',
    recommendedCount: '2–4 items',
  },
  {
    id: 'spotlight-grid',
    label: '2x2 / 3x2 Spotlight Grid',
    shortLabel: 'Spotlight Grid',
    description:
      'Clean promotional mega-deals tile composition with crisp borders, product titles, and individual tags.',
    recommendedCount: '4–6 items',
  },
];

export interface CoverPaletteOption {
  id: CoverPaletteId;
  label: string;
  swatches: [string, string, string];
  panelBgClass: string;
  accentTextClass: string;
  ctaBgClass: string;
  borderClass: string;
  glowClass: string;
  pedestalClass: string;
  splitCardBgClass: string;
  badgeBgClass: string;
  promptDescription: string;
}

export const COVER_PALETTES: CoverPaletteOption[] = [
  {
    id: 'crimson-navy',
    label: 'Crimson Red & Dark Navy',
    swatches: ['#090d16', '#8B0D1F', '#C81E2B'],
    panelBgClass: 'bg-[#090d16]',
    accentTextClass: 'text-red-300',
    ctaBgClass: 'bg-[#C81E2B] hover:bg-[#A21226] text-white',
    borderClass: 'border-red-900/50',
    glowClass: 'bg-red-600/20',
    pedestalClass:
      'from-[#3a0910] via-[#C81E2B] to-[#3a0910] border-red-300/60 shadow-[0_12px_30px_rgba(200,30,43,0.65)]',
    splitCardBgClass: 'from-[#8B0D1F] via-[#7A0B1B] to-[#3B0812]',
    badgeBgClass: 'bg-[#C81E2B] text-white',
    promptDescription:
      'deep obsidian navy (#090d16) and rich crimson red (#8B0D1F to #C81E2B) architectural studio lighting with subtle cool rim highlights',
  },
  {
    id: 'frosted-ice',
    label: 'Frosted Ice Cyan',
    swatches: ['#07131f', '#0e7490', '#22d3ee'],
    panelBgClass: 'bg-[#07131f]',
    accentTextClass: 'text-cyan-300',
    ctaBgClass: 'bg-cyan-500 hover:bg-cyan-400 text-slate-950',
    borderClass: 'border-cyan-800/50',
    glowClass: 'bg-cyan-500/20',
    pedestalClass:
      'from-[#082f49] via-[#06b6d4] to-[#082f49] border-cyan-300/60 shadow-[0_12px_30px_rgba(6,182,212,0.5)]',
    splitCardBgClass: 'from-[#0e7490] via-[#0c4a6e] to-[#07131f]',
    badgeBgClass: 'bg-cyan-500 text-slate-950',
    promptDescription:
      'frosted glass slate navy (#07131f), crisp electric cyan (#22d3ee), and diffused translucent studio light beams (strictly modern tech minimalism — zero snow, zero snowflakes, zero winter/holiday themes)',
  },
  {
    id: 'midnight-luxury',
    label: 'Midnight Luxury',
    swatches: ['#0b0b0f', '#27272a', '#d4a843'],
    panelBgClass: 'bg-[#0b0b0f]',
    accentTextClass: 'text-amber-300',
    ctaBgClass: 'bg-amber-400 hover:bg-amber-300 text-zinc-950',
    borderClass: 'border-amber-500/30',
    glowClass: 'bg-amber-500/15',
    pedestalClass:
      'from-[#1c1917] via-[#b45309] to-[#1c1917] border-amber-300/50 shadow-[0_12px_30px_rgba(217,119,6,0.45)]',
    splitCardBgClass: 'from-[#292524] via-[#1c1917] to-[#0b0b0f]',
    badgeBgClass: 'bg-amber-400 text-zinc-950',
    promptDescription:
      'matte charcoal black (#0b0b0f), brushed champagne gold (#d4a843) metallic reflections, and dramatic luxury studio chiaroscuro lighting',
  },
  {
    id: 'electric-slate',
    label: 'Electric Blue & Slate',
    swatches: ['#0a1020', '#1d4ed8', '#38bdf8'],
    panelBgClass: 'bg-[#0a1020]',
    accentTextClass: 'text-sky-300',
    ctaBgClass: 'bg-blue-600 hover:bg-blue-500 text-white',
    borderClass: 'border-blue-800/50',
    glowClass: 'bg-blue-600/20',
    pedestalClass:
      'from-[#172554] via-[#2563eb] to-[#172554] border-sky-300/60 shadow-[0_12px_30px_rgba(37,99,235,0.55)]',
    splitCardBgClass: 'from-[#1e3a8a] via-[#172554] to-[#0a1020]',
    badgeBgClass: 'bg-blue-600 text-white',
    promptDescription:
      'deep graphite slate (#0a1020), electric cobalt blue (#2563eb), and sleek aerodynamic sky-blue horizon highlights',
  },
];

export const COVER_ASPECT_RATIOS: {
  id: CoverAspectRatio;
  label: string;
  description: string;
}[] = [
  { id: '16:9', label: '16:9 Hero Banner', description: 'Wide homepage banner backdrop' },
  { id: '4:3', label: '4:3 Card Cover', description: 'Balanced promotional card cover' },
  { id: '9:16', label: '9:16 Vertical Promo', description: 'Tall mobile / vertical feature cover' },
];

export function getPaletteOption(raw: unknown): CoverPaletteOption {
  const val = String(raw || '').trim().toLowerCase();
  const found = COVER_PALETTES.find((p) => p.id === val);
  if (found) return found;
  if (val.includes('ice') || val.includes('cyan') || val.includes('frost')) {
    return COVER_PALETTES[1];
  }
  if (val.includes('luxury') || val.includes('gold') || val.includes('midnight')) {
    return COVER_PALETTES[2];
  }
  if (val.includes('blue') || val.includes('slate') || val.includes('electric')) {
    return COVER_PALETTES[3];
  }
  return COVER_PALETTES[0];
}

export function normalizeCoverAspectRatio(raw: unknown): CoverAspectRatio {
  const val = String(raw || '').trim();
  if (val === '4:3' || val === '9:16' || val === '16:9') return val;
  return '16:9';
}

export function normalizeCampaignStatus(
  raw: unknown,
  legacyIsActive?: unknown
): CampaignStatus {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'active' || val === 'live' || val === 'published') return 'active';
  if (val === 'paused' || val === 'inactive') return 'paused';
  if (val === 'draft') return 'draft';
  if (legacyIsActive === true || legacyIsActive === 1 || legacyIsActive === '1') {
    return 'active';
  }
  return 'draft';
}

export function normalizeCollageStyle(raw: unknown): CollageLayoutStyle {
  const value = String(raw || '').trim().toLowerCase();
  if (value === 'hero-pedestal' || value.includes('pedestal') || value.includes('podium')) {
    return 'hero-pedestal';
  }
  if (value === 'diagonal-action' || value.includes('diagonal') || value.includes('action')) {
    return 'diagonal-action';
  }
  if (value === 'split-bundle' || value.includes('split') || value.includes('bundle')) {
    return 'split-bundle';
  }
  if (
    value === 'spotlight-grid' ||
    value.includes('spotlight') ||
    value.includes('grid') ||
    value.includes('2x2') ||
    value.includes('3x2') ||
    value.includes('5-column')
  ) {
    return 'spotlight-grid';
  }
  return 'hero-pedestal';
}

export function getStyleLabel(style: unknown): string {
  const normalized = normalizeCollageStyle(style);
  return COMPOSITION_STYLES.find((s) => s.id === normalized)?.label || 'Hero Pedestal Showcase';
}

export function sanitizeSafeImageUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^javascript:/i.test(trimmed) || /^vbscript:/i.test(trimmed)) return '';
  if (trimmed.startsWith('/')) {
    return trimmed.startsWith('//') ? '' : trimmed;
  }
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed)) return trimmed;
  return '';
}

/**
 * Resolves ONLY real stored product image URLs. Never injects placeholders or fallback images.
 */
export function getRealProductImage(product: Product | null | undefined): string {
  if (!product) return '';
  const direct = typeof product.image === 'string' ? product.image.trim() : '';
  if (direct && !/placeholder|no-image|dummy/i.test(direct)) return direct;
  if (Array.isArray(product.images)) {
    for (const img of product.images) {
      if (typeof img === 'string' && img.trim() && !/placeholder|no-image|dummy/i.test(img)) {
        return img.trim();
      }
    }
  }
  return '';
}

export function getProductTitle(product: Product | null | undefined): string {
  if (!product) return '';
  return String(product.title || product.title_en || product.name || '').trim();
}

/**
 * Matches a product ID (or slug fallback) strictly against the live catalog
 * and returns its exact canonical store URL (`/product/<id>/<slug>` or `/b/<custom_slug>`).
 */
export function resolveCampaignProduct(
  idOrSlug: string | null | undefined,
  catalog: Product[]
): { product: Product; id: string; href: string } | null {
  const raw = String(idOrSlug || '').trim();
  if (!raw || !Array.isArray(catalog) || catalog.length === 0) return null;

  // 1. Exact ID match
  const exact = catalog.find((p) => p && String(p.id) === raw);
  if (exact) {
    return {
      product: exact,
      id: String(exact.id),
      href: getCanonicalProductPath(exact),
    };
  }

  // 2. Safe case-insensitive ID / custom slug / generated slug fallback
  const lower = raw.toLowerCase();
  const bySlug = catalog.find((p) => {
    if (!p) return false;
    if (String(p.id || '').toLowerCase() === lower) return true;
    const customSlug = getStoredCustomSlug(p);
    if (customSlug && customSlug.toLowerCase() === lower) return true;
    const title = getProductTitle(p);
    if (!title) return false;
    return (
      generateLegacySlug(title).toLowerCase() === lower ||
      generateCleanSlug(title).toLowerCase() === lower
    );
  });

  if (bySlug) {
    return {
      product: bySlug,
      id: String(bySlug.id),
      href: getCanonicalProductPath(bySlug),
    };
  }

  return null;
}

export function getCampaignProductHref(product: Product | null | undefined): string {
  if (!product || !product.id) return '';
  return getCanonicalProductPath(product);
}

export function getProductPricing(product: Product | null | undefined): {
  price: number;
  originalPrice: number | null;
  savings: number;
  discountPercent: number;
} {
  const price = Math.max(0, Number(product?.price) || 0);
  const candidateOrig = Number(
    product?.originalPrice ?? product?.origPrice ?? product?.original_price ?? 0
  );
  const originalPrice =
    Number.isFinite(candidateOrig) && candidateOrig > price + 0.01 ? candidateOrig : null;
  const savings = originalPrice ? Math.round((originalPrice - price) * 100) / 100 : 0;
  const discountPercent =
    originalPrice && originalPrice > 0
      ? Math.round(((originalPrice - price) / originalPrice) * 100)
      : 0;
  return { price, originalPrice, savings, discountPercent };
}

export function computeBundlePricing(products: Product[]): {
  totalPrice: number;
  totalOriginalPrice: number;
  totalSavings: number;
  combinedDiscountPercent: number;
} {
  let totalPrice = 0;
  let totalOriginalPrice = 0;
  for (const p of products) {
    const { price, originalPrice } = getProductPricing(p);
    totalPrice += price;
    totalOriginalPrice += originalPrice ?? price;
  }
  const totalSavings = Math.max(0, Math.round((totalOriginalPrice - totalPrice) * 100) / 100);
  const combinedDiscountPercent =
    totalSavings > 0 && totalOriginalPrice > 0
      ? Math.round((totalSavings / totalOriginalPrice) * 100)
      : 0;
  return {
    totalPrice: Math.round(totalPrice * 100) / 100,
    totalOriginalPrice: Math.round(totalOriginalPrice * 100) / 100,
    totalSavings,
    combinedDiscountPercent,
  };
}

export function normalizeCampaignRecord(raw: any): HomepageCollage {
  const status = normalizeCampaignStatus(raw?.status, raw?.isActive ?? raw?.is_active);
  const layoutStyle = normalizeCollageStyle(
    raw?.layoutType ?? raw?.layout_type ?? raw?.layoutStyle ?? raw?.layout_style
  );
  const headline = String(
    raw?.headline ?? raw?.heroTitle ?? raw?.hero_title ?? ''
  ).trim();
  const subheadline = String(
    raw?.subheadline ?? raw?.heroSubtitle ?? raw?.hero_subtitle ?? ''
  ).trim();
  const badgeText = String(
    raw?.badgeText ?? raw?.badge_text ?? raw?.promoBadge ?? raw?.promo_badge ?? ''
  ).trim();
  const selectedIds = Array.isArray(raw?.selectedProductIds)
    ? raw.selectedProductIds
    : Array.isArray(raw?.selected_product_ids)
    ? raw.selected_product_ids
    : [];
  const displayOrder = Number.isFinite(Number(raw?.displayOrder ?? raw?.display_order))
    ? Number(raw?.displayOrder ?? raw?.display_order)
    : 0;
  const coverImageUrl = sanitizeSafeImageUrl(raw?.coverImageUrl ?? raw?.cover_image_url);
  const coverPalette = getPaletteOption(
    raw?.coverPalette ?? raw?.cover_palette ?? raw?.themeAccent ?? raw?.theme_accent
  ).id;

  return {
    id: String(raw?.id || ''),
    title: String(raw?.title || headline || 'Untitled Campaign').trim(),
    status,
    displayOrder,
    display_order: displayOrder,
    layoutType: layoutStyle,
    layout_type: layoutStyle,
    layoutStyle,
    coverImageUrl,
    cover_image_url: coverImageUrl,
    coverAspectRatio: normalizeCoverAspectRatio(
      raw?.coverAspectRatio ?? raw?.cover_aspect_ratio
    ),
    cover_aspect_ratio: normalizeCoverAspectRatio(
      raw?.coverAspectRatio ?? raw?.cover_aspect_ratio
    ),
    coverPalette,
    cover_palette: coverPalette,
    headline,
    heroTitle: headline,
    subheadline,
    heroSubtitle: subheadline,
    badgeText,
    promoBadge: badgeText,
    promoTitle: String(raw?.promoTitle ?? raw?.promo_title ?? '').trim(),
    promoCode: String(raw?.promoCode ?? raw?.promo_code ?? 'DBUY10').trim().toUpperCase() || 'DBUY10',
    ctaText: String(raw?.ctaText ?? raw?.cta_text ?? 'Shop All Deals').trim() || 'Shop All Deals',
    spotlightTitle: String(raw?.spotlightTitle ?? raw?.spotlight_title ?? '').trim(),
    cards: Array.isArray(raw?.cards) ? raw.cards : [],
    selectedProductIds: selectedIds.map((x: unknown) => String(x || '').trim()).filter(Boolean),
    selected_product_ids: selectedIds.map((x: unknown) => String(x || '').trim()).filter(Boolean),
    themeAccent: coverPalette,
    endsAt: String(raw?.endsAt ?? raw?.ends_at ?? '').trim(),
    ends_at: String(raw?.endsAt ?? raw?.ends_at ?? '').trim(),
    isActive: status === 'active',
    is_active: status === 'active',
    createdAt: String(raw?.createdAt ?? raw?.created_at ?? ''),
    updatedAt: String(raw?.updatedAt ?? raw?.updated_at ?? ''),
  };
}

export interface SafeJsonResult<T = any> {
  ok: boolean;
  status: number;
  data: T | null;
  raw: string;
  error: string | null;
}

/**
 * Safely fetches an endpoint by reading `await res.text()` first, checking `res.ok`,
 * and parsing JSON only when `raw` is non-empty and valid JSON.
 * Never throws `Unexpected end of JSON input`.
 */
export async function safeFetchJson<T = any>(
  url: string,
  init: RequestInit = {}
): Promise<SafeJsonResult<T>> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      credentials: init.credentials ?? 'include',
    });
  } catch (networkErr: any) {
    return {
      ok: false,
      status: 0,
      data: null,
      raw: '',
      error: networkErr?.message || 'Network request failed. Check your connection and try again.',
    };
  }

  let raw = '';
  try {
    raw = await res.text();
  } catch {
    return {
      ok: false,
      status: res.status,
      data: null,
      raw: '',
      error: `HTTP ${res.status}: Unable to read response body.`,
    };
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      ok: false,
      status: res.status,
      data: null,
      raw: '',
      error: `HTTP ${res.status}${res.statusText ? ` ${res.statusText}` : ''}: Server returned an empty response body.`,
    };
  }

  let parsed: any = null;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    const snippet = trimmed.replace(/\s+/g, ' ').slice(0, 180);
    const isHtml = /^<!doctype html|^<html/i.test(trimmed);
    return {
      ok: false,
      status: res.status,
      data: null,
      raw: trimmed,
      error: isHtml
        ? `HTTP ${res.status}: Endpoint returned HTML instead of JSON. Verify the Cloudflare Pages Function route is deployed.`
        : `HTTP ${res.status}: Server returned non-JSON response (${snippet}).`,
    };
  }

  if (!res.ok) {
    const serverMsg =
      (parsed && typeof parsed === 'object' && (parsed.error || parsed.message)) ||
      res.statusText ||
      'Request failed';
    return {
      ok: false,
      status: res.status,
      data: parsed,
      raw: trimmed,
      error: `HTTP ${res.status}: ${String(serverMsg)}`,
    };
  }

  return {
    ok: true,
    status: res.status,
    data: parsed as T,
    raw: trimmed,
    error: null,
  };
}
