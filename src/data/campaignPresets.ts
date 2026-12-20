import beautyLifestyleImg from '../assets/images/campaign_beauty_health_lifestyle_1797757674237.jpg';
import smartBottlesLifestyleImg from '../assets/images/campaign_smart_bottles_lifestyle_1797757674240.jpg';
import deskTechLifestyleImg from '../assets/images/campaign_electronics_office_lifestyle_1797757676539.jpg';

export type CampaignMediaSourceMode =
  | 'AI_GENERATED'
  | 'USER_REPLACED_IMAGE'
  | 'STATIC_OVERRIDE';

export interface CampaignPresetConfig {
  id: string;
  /** Displayed inside top micro-pill & category switcher */
  selectedCategory: string;
  /** Homepage category slug used for "Browse Category" routing */
  categorySlug: string;
  /** Exact 4–6 real product IDs from the live catalog (strictly same category edit) */
  productIds: string[];
  /** Punchy benefit-driven headline (max 6–8 words) */
  categoryHookHeadline: string;
  /** Crisp 2-line persuasion copy (real-world payoff + savings + global shipping) */
  persuasionCopy: string;
  /** Promo code label */
  promoCode: string;
  /** Primary CTA label */
  ctaLabel: string;
  /** Default media source mode */
  mediaSourceMode: CampaignMediaSourceMode;
  /** Candid 35mm/50mm natural-light editorial image (bundled by Vite) */
  aiEditorialImage: string;
  /** Accessible alt text describing the candid editorial photograph */
  aiEditorialAlt: string;
  /** Object-position hint so faces stay centered cleanly across viewports */
  aiImagePosition?: string;
  /** Optional custom replacement URL when USER_REPLACED_IMAGE or STATIC_OVERRIDE is active */
  customReplacementImageUrl?: string;
}

/**
 * Isolated local-preview campaign edits for DBUY Store.
 * Read-only reference: stores Product IDs ONLY and NEVER mutates products,
 * descriptions, images, or Cloudflare D1/R2 databases.
 */
export const CAMPAIGN_PRESETS: CampaignPresetConfig[] = [
  {
    id: 'smart-bottles-edit',
    selectedCategory: 'Smart Bottles',
    categorySlug: 'smart-bottles',
    productIds: [
      'prod-1789138699002-hmxeg6s',
      'prod-1789138614222-4evc5wn',
      'prod-1789156058368-ilikcwu',
      'prod-1788877024412',
      'prod-1788775639253',
      'prod-1788724519740',
    ],
    categoryHookHeadline: 'Hydration That Keeps Pace All Day',
    persuasionCopy:
      'Insulated stainless flasks and smart reminder bottles built for busy mornings and training. Lock in bundle savings today with tracked global shipping.',
    promoCode: 'DBUY10',
    ctaLabel: 'Shop the Bundle',
    mediaSourceMode: 'AI_GENERATED',
    aiEditorialImage: smartBottlesLifestyleImg,
    aiEditorialAlt:
      'Candid morning diptych of a woman holding a matte pink insulated stainless bottle at a sunlit kitchen counter and a man reaching for a dark smart hydration bottle at the gym',
    aiImagePosition: 'object-center',
  },
  {
    id: 'beauty-health-edit',
    selectedCategory: 'Beauty & Health',
    categorySlug: 'beauty-health',
    productIds: [
      'prod-1789153418419-mz6ptx2',
      'prod-1788777272471',
      'prod-1789155168687-cjhtzu4',
      'prod-1789154824924-h5n6wq0',
    ],
    categoryHookHeadline: 'Daily Glow, Recovery & Energy — Upgraded',
    persuasionCopy:
      'Concentrated hyaluronic skincare, collagen peptides, and targeted daily supplements curated in one routine. Save on the set with tracked global shipping.',
    promoCode: 'DBUY10',
    ctaLabel: 'Shop the Bundle',
    mediaSourceMode: 'AI_GENERATED',
    aiEditorialImage: beautyLifestyleImg,
    aiEditorialAlt:
      'Candid sunlit portrait of a woman applying hyaluronic plumping serum beside collagen protein and daily supplement bottles on a warm travertine shelf',
    aiImagePosition: 'object-[50%_22%]',
  },
  {
    id: 'office-tech-edit',
    selectedCategory: 'Office & Desk Tech',
    categorySlug: 'office',
    productIds: [
      'prod-1789155706235-izasbyx',
      'prod-1789138804362-0ilsgso',
      'prod-1788722508271',
      'prod-1788877024412',
    ],
    categoryHookHeadline: 'Hot Coffee, Studio Voice, Zero Clutter',
    persuasionCopy:
      'Dual temperature-control smart mugs, a broadcast USB mic, and sleek hydration made for deep focus. Save more as a set with tracked global shipping.',
    promoCode: 'DBUY10',
    ctaLabel: 'Shop the Bundle',
    mediaSourceMode: 'AI_GENERATED',
    aiEditorialImage: deskTechLifestyleImg,
    aiEditorialAlt:
      'Candid morning photo of a remote worker at an oak desk holding a matte black smart coffee mug beside a white smart mug on its coaster and a black broadcast microphone',
    aiImagePosition: 'object-[50%_20%]',
  },
];

export const CAMPAIGN_MEDIA_STORAGE_KEY = 'dbuy_campaign_media_overrides_v1';

export interface CampaignMediaOverride {
  mode: CampaignMediaSourceMode;
  customUrl: string;
}

export type CampaignMediaOverrideMap = Record<string, CampaignMediaOverride>;

export function loadCampaignMediaOverrides(): CampaignMediaOverrideMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(CAMPAIGN_MEDIA_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as CampaignMediaOverrideMap;
  } catch {
    return {};
  }
}

export function saveCampaignMediaOverrides(map: CampaignMediaOverrideMap): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CAMPAIGN_MEDIA_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors in restricted preview sessions
  }
}
