import gamingAudioLifestyleImg from '../assets/images/strip_gaming_audio_lifestyle_1797759377671.jpg';
import smartBottlesLifestyleImg from '../assets/images/strip_smart_bottles_lifestyle_1797759376562.jpg';
import beautyHealthLifestyleImg from '../assets/images/strip_beauty_health_lifestyle_1797759378292.jpg';
import smartTechLifestyleImg from '../assets/images/strip_smart_tech_lifestyle_1797759378863.jpg';

export type StripMediaSourceMode = 'AI_GENERATED' | 'USER_UPLOADED_OVERRIDE';

export interface CategoryCampaignCardConfig {
  id: string;
  /** Small uppercase category label shown in the top color block */
  categoryLabel: string;
  /** Store category slug used when routing to the category collection */
  categorySlug: string;
  /** Bold 2-line hook headline */
  headlineLine1: string;
  headlineLine2: string;
  /** Short 1–2 line benefit/promo subtitle (worldwide shipping, zero physical address) */
  subtitle: string;
  /** Single compact pill badge on the top color block */
  topBadge: string;
  /** If true, clicking the top pill copies this promo code */
  copyPromoCode?: string;
  /** Single small corner pill badge on the lifestyle photo frame */
  photoBadge: string;
  /** Solid rich category-matched color block top hex */
  themeBgHex: string;
  /** Subtle deeper vertical gradient bottom hex */
  themeBgBottomHex: string;
  /** Subtle deeper divider/border tint matching the card theme */
  themeSurfaceHex: string;
  /** Pastel pill background hex for the top-left corner badge on the photo */
  photoBadgeBgHex: string;
  /** High-contrast dark ink hex for the top-left corner badge on the photo */
  photoBadgeTextHex: string;
  /** Exact 4–6 real read-only product IDs from the DBUY Store catalog */
  productIds: string[];
  /** Default generated candid natural-light lifestyle image (bundled by Vite) */
  generatedImage: string;
  /** Accessible alt description of the candid editorial photo */
  generatedAlt: string;
  /** CSS object-position hint for optimal subject framing */
  imagePosition: string;
  /** Default media source mode */
  mediaSourceMode: StripMediaSourceMode;
  /** Slot-override note indicating this card image can be swapped with a user-uploaded photo */
  slotOverrideNote: string;
}

export interface CategoryCampaignStripMeta {
  id: string;
  brand: string;
  domain: string;
  aspectRatio: '16:9';
  supportLabel: string;
  shippingScope: string;
  physicalAddressShown: false;
  promoCode: string;
  readOnlyCatalogGuard: true;
  storageKey: string;
  /** App metadata note documenting per-card image slot overrides */
  slotOverrideNote: string;
}

export const CATEGORY_CAMPAIGN_STRIP_STORAGE_KEY =
  'dbuy_category_strip_slot_overrides_v1';

export const CATEGORY_CAMPAIGN_STRIP_META: CategoryCampaignStripMeta = {
  id: 'dbuy-four-category-strip-v1',
  brand: 'DBUY Store',
  domain: 'dbuystore.com',
  aspectRatio: '16:9',
  supportLabel: '24/7 support',
  shippingScope: 'Worldwide tracked shipping',
  physicalAddressShown: false,
  promoCode: 'DBUY10',
  readOnlyCatalogGuard: true,
  storageKey: CATEGORY_CAMPAIGN_STRIP_STORAGE_KEY,
  slotOverrideNote:
    'Each generated card lifestyle image is a swappable preview slot stored locally in browser state (localStorage). Users can replace any card image with an uploaded photo or custom URL—and reset anytime—without altering live products, descriptions, images, or Cloudflare D1/R2 databases.',
};

/**
 * Four side-by-side vertical rounded category campaign cards for DBUY Store.
 * Read-only reference: stores real catalog Product IDs ONLY and NEVER mutates
 * products, descriptions, images, or Cloudflare D1/R2 databases.
 */
export const CATEGORY_CAMPAIGN_STRIP_CARDS: CategoryCampaignCardConfig[] = [
  {
    id: 'strip-card-gaming-audio',
    categoryLabel: 'GAMING',
    categorySlug: 'gaming',
    headlineLine1: 'Level up your',
    headlineLine2: 'gaming setup',
    subtitle: 'Pro gear & broadcast audio · Up to 20% off worldwide',
    topBadge: 'Code: DBUY10',
    copyPromoCode: 'DBUY10',
    photoBadge: 'Delivered fast',
    themeBgHex: '#80101B',
    themeBgBottomHex: '#5E0912',
    themeSurfaceHex: '#43060C',
    photoBadgeBgHex: '#FBE4E6',
    photoBadgeTextHex: '#1D1214',
    productIds: [
      'prod-1788785750636',
      'prod-1788787675363',
      'prod-1788876872896',
      'prod-1788722508271',
    ],
    generatedImage: gamingAudioLifestyleImg,
    generatedAlt:
      'Creator in natural window daylight wearing a matte black wireless gaming headset while using a matte white ultra-lightweight wireless mouse beside a dark-teal gaming mouse and a matte black broadcast microphone on a boom arm',
    imagePosition: 'object-[50%_20%]',
    mediaSourceMode: 'AI_GENERATED',
    slotOverrideNote:
      'Swappable slot (gaming-audio): upload a local photo or paste a URL to replace this generated lifestyle image in preview state only.',
  },
  {
    id: 'strip-card-smart-bottles',
    categoryLabel: 'SMART BOTTLES',
    categorySlug: 'smart-bottles',
    headlineLine1: 'Daily hydration',
    headlineLine2: 'essentials',
    subtitle: 'Insulated & LED bottles up to 37% off · Ships worldwide',
    topBadge: 'Save on favorites',
    photoBadge: 'Best Sellers',
    themeBgHex: '#D43B24',
    themeBgBottomHex: '#B52B19',
    themeSurfaceHex: '#8C1F12',
    photoBadgeBgHex: '#FDE6DE',
    photoBadgeTextHex: '#241410',
    productIds: [
      'prod-1789138699002-hmxeg6s',
      'prod-1789138614222-4evc5wn',
      'prod-1789156058368-ilikcwu',
      'prod-1788877024412',
      'prod-1788775639253',
      'prod-1788724519740',
    ],
    generatedImage: smartBottlesLifestyleImg,
    generatedAlt:
      'Candid morning kitchen photo of hands picking up a pastel blush-pink insulated water bottle alongside color-blocked blue-terracotta, lavender-plum, matte white smart ring, brushed charcoal LED-lid, and seafoam reminder bottles',
    imagePosition: 'object-[50%_38%]',
    mediaSourceMode: 'AI_GENERATED',
    slotOverrideNote:
      'Swappable slot (smart-bottles): upload a local photo or paste a URL to replace this generated lifestyle image in preview state only.',
  },
  {
    id: 'strip-card-beauty-health',
    categoryLabel: 'BEAUTY & HEALTH',
    categorySlug: 'beauty-health',
    headlineLine1: 'Everyday glow',
    headlineLine2: '& recovery',
    subtitle: 'Serums, collagen & wellness · Save 25% · 24/7 support',
    topBadge: 'Ready to ship',
    photoBadge: 'Top Rated',
    themeBgHex: '#182D47',
    themeBgBottomHex: '#101E30',
    themeSurfaceHex: '#0B1522',
    photoBadgeBgHex: '#E3ECF5',
    photoBadgeTextHex: '#101D2C',
    productIds: [
      'prod-1789153418419-mz6ptx2',
      'prod-1788777272471',
      'prod-1788777425106',
      'prod-1789155168687-cjhtzu4',
      'prod-1789154824924-h5n6wq0',
    ],
    generatedImage: beautyHealthLifestyleImg,
    generatedAlt:
      'Candid sunlit bathroom portrait of a woman in a cream linen robe applying hydrating serum beside minimalist serum, omega-3 softgel jar, collagen canisters, and magnesium powder jar on a travertine vanity',
    imagePosition: 'object-[50%_20%]',
    mediaSourceMode: 'AI_GENERATED',
    slotOverrideNote:
      'Swappable slot (beauty-health): upload a local photo or paste a URL to replace this generated lifestyle image in preview state only.',
  },
  {
    id: 'strip-card-smart-tech',
    categoryLabel: 'SMART TECH & AUDIO',
    categorySlug: 'electronics',
    headlineLine1: 'Smart tech &',
    headlineLine2: 'daily picks',
    subtitle: 'Smart mugs, 4K dash cams & trackers · Worldwide shipping',
    topBadge: 'Limited time',
    photoBadge: 'Free Shipping',
    themeBgHex: '#094F30',
    themeBgBottomHex: '#053620',
    themeSurfaceHex: '#032415',
    photoBadgeBgHex: '#DCF5E7',
    photoBadgeTextHex: '#0C2318',
    productIds: [
      'prod-1789138804362-0ilsgso',
      'prod-1789155706235-izasbyx',
      'prod-1788722697137',
      'prod-1788722861679',
      'prod-1788724361112',
    ],
    generatedImage: smartTechLifestyleImg,
    generatedAlt:
      'Candid daylight desk scene of a person holding a matte black smart ceramic mug on its coaster beside a matching white smart mug, woven charcoal biometric band, matte black sport band, and dual-lens dash cam on a stone tray',
    imagePosition: 'object-[50%_45%]',
    mediaSourceMode: 'AI_GENERATED',
    slotOverrideNote:
      'Swappable slot (smart-tech): upload a local photo or paste a URL to replace this generated lifestyle image in preview state only.',
  },
];

export interface StripSlotOverrideRecord {
  mode: StripMediaSourceMode;
  customUrl: string;
  fileName?: string;
  updatedAt: string;
}

export type StripSlotOverrideMap = Record<string, StripSlotOverrideRecord>;

export function loadStripSlotOverrides(): StripSlotOverrideMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(CATEGORY_CAMPAIGN_STRIP_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as StripSlotOverrideMap;
  } catch {
    return {};
  }
}

export function saveStripSlotOverrides(map: StripSlotOverrideMap): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      CATEGORY_CAMPAIGN_STRIP_STORAGE_KEY,
      JSON.stringify(map)
    );
  } catch {
    // Ignore storage quota errors in restricted preview sessions
  }
}
