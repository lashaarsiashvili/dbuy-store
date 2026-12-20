import { Product } from '../types';
import { getProductImage } from '../utils/imageResolver';
import { isFakeStudioProduct } from './initialProducts';

export type FeaturedPromoCardId =
  | 'promo-gaming'
  | 'promo-smart-bottles'
  | 'promo-beauty-health'
  | 'promo-smart-tech';

export interface FeaturedPromoCardConfig {
  id: FeaturedPromoCardId;
  label: string;
  headline: string;
  subtitle: string;
  pillBadge: string;
  copyPromoCode?: string;
  imageBadge: string;
  /** Suggested catalog category slug for quick filtering in Admin Panel only */
  suggestedCategory: string;
  /** Hex palette matching the exact 4-column promo banner colors */
  themeBgTop: string;
  themeBgBottom: string;
  /** Neutral empty-slot surface matching card tone when no product/image is chosen */
  emptySlotBg: string;
  imageBadgeBg: string;
  imageBadgeText: string;
  /** Manually selected real catalog Product IDs ONLY (never copies product rows or image URLs) */
  selectedProductIds: string[];
  updatedAt?: string;
}

export const FEATURED_PROMO_CARDS_KV_KEY = 'featured_promo_cards_v1';
export const FEATURED_PROMO_CARDS_STORAGE_KEY = 'dbuy_featured_promo_cards_v1';
export const FEATURED_PROMO_CARDS_UPDATED_EVENT = 'dbuy-featured-promo-cards-updated';
export const FEATURED_PROMO_FOOTER_TEXT =
  'dbuystore.com · Global tracked shipping · 24/7 support · Click any card to shop its featured items';

export const DEFAULT_FEATURED_PROMO_CARDS: FeaturedPromoCardConfig[] = [
  {
    id: 'promo-gaming',
    label: 'GAMING',
    headline: 'Level up your gaming setup',
    subtitle: 'Pro gear & broadcast audio · Up to 20% off worldwide',
    pillBadge: 'Code: DBUY10',
    copyPromoCode: 'DBUY10',
    imageBadge: 'Delivered fast',
    suggestedCategory: 'gaming',
    themeBgTop: '#80101B',
    themeBgBottom: '#5A0811',
    emptySlotBg: '#46060D',
    imageBadgeBg: '#FBE4E6',
    imageBadgeText: '#1D1214',
    selectedProductIds: [],
  },
  {
    id: 'promo-smart-bottles',
    label: 'SMART BOTTLES',
    headline: 'Daily hydration essentials',
    subtitle: 'Insulated & LED bottles up to 37% off · Ships worldwide',
    pillBadge: 'Save on favorites',
    copyPromoCode: '',
    imageBadge: 'Best Sellers',
    suggestedCategory: 'smart-bottles',
    themeBgTop: '#CF3822',
    themeBgBottom: '#A62715',
    emptySlotBg: '#841E10',
    imageBadgeBg: '#FDE6DE',
    imageBadgeText: '#241410',
    selectedProductIds: [],
  },
  {
    id: 'promo-beauty-health',
    label: 'BEAUTY & HEALTH',
    headline: 'Everyday glow & recovery',
    subtitle: 'Serums, collagen & wellness · Save 25% · 24/7 support',
    pillBadge: 'Ready to ship',
    copyPromoCode: '',
    imageBadge: 'Top Rated',
    suggestedCategory: 'beauty-health',
    themeBgTop: '#182D47',
    themeBgBottom: '#101E30',
    emptySlotBg: '#0B1522',
    imageBadgeBg: '#E3ECF5',
    imageBadgeText: '#101D2C',
    selectedProductIds: [],
  },
  {
    id: 'promo-smart-tech',
    label: 'SMART TECH & AUDIO',
    headline: 'Smart tech & daily picks',
    subtitle: 'Smart mugs, 4K dash cams & trackers · Worldwide shipping',
    pillBadge: 'Limited time',
    copyPromoCode: '',
    imageBadge: 'Free Shipping',
    suggestedCategory: 'electronics',
    themeBgTop: '#094F30',
    themeBgBottom: '#053620',
    emptySlotBg: '#032415',
    imageBadgeBg: '#DCF5E7',
    imageBadgeText: '#0C2318',
    selectedProductIds: [],
  },
];

export function isSandboxPreviewHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = String(window.location.hostname || '').toLowerCase();
  if (!host) return false;
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host.endsWith('.run.app') ||
    host.includes('ais-dev-') ||
    host.includes('ais-pre-')
  );
}

function clampString(val: unknown, fallback: string, maxLen: number): string {
  if (typeof val !== 'string') return fallback;
  return val.trim().slice(0, maxLen);
}

function sanitizeHex(val: unknown, fallback: string): string {
  const s = typeof val === 'string' ? val.trim() : '';
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s : fallback;
}

function sanitizeProductIdList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const id = String(item || '').trim();
    if (!id || id.length > 160 || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= 12) break;
  }
  return out;
}

/**
 * Normalizes any partial/remote card payload against the 4 canonical default cards.
 * Guarantees exact 4-card structure and safe string/color/ID bounds.
 */
export function normalizeFeaturedPromoCards(raw: unknown): FeaturedPromoCardConfig[] {
  const incomingList = Array.isArray(raw) ? raw : [];
  const byId = new Map<string, any>();
  for (const item of incomingList) {
    if (item && typeof item === 'object' && typeof (item as any).id === 'string') {
      byId.set((item as any).id, item);
    }
  }

  return DEFAULT_FEATURED_PROMO_CARDS.map((def) => {
    const entry = byId.get(def.id);
    if (!entry) return { ...def, selectedProductIds: [] };
    return {
      id: def.id,
      label: clampString(entry.label, def.label, 48),
      headline: clampString(entry.headline, def.headline, 80),
      subtitle: clampString(entry.subtitle, def.subtitle, 160),
      pillBadge: clampString(entry.pillBadge, def.pillBadge, 40),
      copyPromoCode: clampString(entry.copyPromoCode, def.copyPromoCode || '', 32).toUpperCase(),
      imageBadge: clampString(entry.imageBadge, def.imageBadge, 32),
      suggestedCategory: def.suggestedCategory,
      themeBgTop: sanitizeHex(entry.themeBgTop, def.themeBgTop),
      themeBgBottom: sanitizeHex(entry.themeBgBottom, def.themeBgBottom),
      emptySlotBg: sanitizeHex(entry.emptySlotBg, def.emptySlotBg),
      imageBadgeBg: sanitizeHex(entry.imageBadgeBg, def.imageBadgeBg),
      imageBadgeText: sanitizeHex(entry.imageBadgeText, def.imageBadgeText),
      selectedProductIds: sanitizeProductIdList(entry.selectedProductIds),
      updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt : undefined,
    };
  });
}

/**
 * Resolves a real product image URL directly from the catalog product record.
 * Never returns placeholder, stock, or AI-generated fallback images.
 */
export function getCatalogProductRealImage(product: Product | null | undefined): string {
  if (!product) return '';
  if (isFakeStudioProduct(product)) return '';

  const candidates: string[] = [];
  if (typeof product.image === 'string' && product.image.trim()) {
    candidates.push(product.image.trim());
  }
  if (Array.isArray(product.images)) {
    for (const img of product.images) {
      if (typeof img === 'string' && img.trim()) {
        candidates.push(img.trim());
      }
    }
  }

  for (const raw of candidates) {
    // Reject ephemeral container preview URLs or placeholder domains
    if (
      raw.includes('ais-dev-') ||
      raw.includes('ais-pre-') ||
      raw.includes('unsplash.com') ||
      raw.includes('picsum.photos') ||
      raw.includes('via.placeholder.com')
    ) {
      continue;
    }
    if (raw.startsWith('/uploads/')) {
      return raw;
    }
    if (raw.startsWith('https://') || raw.startsWith('http://')) {
      return raw;
    }
    if (raw.startsWith('/')) {
      return raw;
    }
    const resolved = getProductImage(raw);
    if (resolved) return resolved;
  }

  return '';
}

export function getRealCatalogProducts(products: Product[]): Product[] {
  if (!Array.isArray(products)) return [];
  const seen = new Set<string>();
  const out: Product[] = [];
  for (const p of products) {
    if (!p || !p.id) continue;
    if ((p as any).isActive === false) continue;
    if (isFakeStudioProduct(p)) continue;
    const id = String(p.id);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(p);
  }
  return out;
}

export function loadLocalFeaturedPromoCards(): FeaturedPromoCardConfig[] | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(FEATURED_PROMO_CARDS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : parsed?.cards;
    if (!Array.isArray(list)) return null;
    return normalizeFeaturedPromoCards(list);
  } catch {
    return null;
  }
}

export function saveLocalFeaturedPromoCards(cards: FeaturedPromoCardConfig[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      FEATURED_PROMO_CARDS_STORAGE_KEY,
      JSON.stringify({
        cards: normalizeFeaturedPromoCards(cards),
        updatedAt: new Date().toISOString(),
      })
    );
  } catch {
    // Ignore storage quota errors in restricted preview sessions
  }
}

export function notifyFeaturedPromoCardsUpdated(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(FEATURED_PROMO_CARDS_UPDATED_EVENT));
}
