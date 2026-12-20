import { Product } from '../types';
import { matchesCategory } from './categoryNavigationData';
import {
  HomepageCollage,
  getRealProductImage,
  sanitizeSafeImageUrl,
} from '../utils/collageTypes';

import gamingAudioLifestyleImg from '../assets/images/strip_gaming_audio_lifestyle_1797759377671.jpg';
import smartBottlesLifestyleImg from '../assets/images/strip_smart_bottles_lifestyle_1797759376562.jpg';
import beautyHealthLifestyleImg from '../assets/images/strip_beauty_health_lifestyle_1797759378292.jpg';
import smartTechLifestyleImg from '../assets/images/strip_smart_tech_lifestyle_1797759378863.jpg';
import electronicsOfficeLifestyleImg from '../assets/images/campaign_electronics_office_lifestyle_1797757676539.jpg';
import smartBottlesDiptychImg from '../assets/images/campaign_smart_bottles_lifestyle_1797757674240.jpg';
import smartHomeLifestyleImg from '../assets/images/hero_smart_home_bg_1794139842143.jpg';
import audioHeadphonesImg from '../assets/images/hero_everyday_bg_1794141872300.jpg';
import promoSmartLivingImg from '../assets/images/promo_smart_living_clean_1794140914199.jpg';
import promoDrinkwareImg from '../assets/images/promo_drinkware_clean_1794140916671.jpg';

export type VerticalCardCategoryKey =
  | 'electronics'
  | 'gaming'
  | 'smart-home'
  | 'audio'
  | 'wearables'
  | 'smart-bottles'
  | 'office'
  | 'beauty-health'
  | 'pets'
  | 'sales'
  | 'custom';

export type VerticalCardMediaSource =
  | 'BUNDLED_EDITORIAL'
  | 'AI_GENERATED'
  | 'UPLOADED'
  | 'CUSTOM_URL'
  | 'NONE';

export interface VerticalCardThemePreset {
  id: string;
  label: string;
  themeBgHex: string;
  themeBgBottomHex: string;
  themeSurfaceHex: string;
  photoBadgeBgHex: string;
  photoBadgeTextHex: string;
}

export const VERTICAL_CARD_THEME_PRESETS: VerticalCardThemePreset[] = [
  {
    id: 'crimson',
    label: 'Crimson',
    themeBgHex: '#8C101C',
    themeBgBottomHex: '#620812',
    themeSurfaceHex: '#43050B',
    photoBadgeBgHex: '#FBE4E6',
    photoBadgeTextHex: '#1D1214',
  },
  {
    id: 'coral',
    label: 'Coral',
    themeBgHex: '#D8412A',
    themeBgBottomHex: '#B62D1A',
    themeSurfaceHex: '#8A1F11',
    photoBadgeBgHex: '#FDE6DE',
    photoBadgeTextHex: '#241410',
  },
  {
    id: 'navy',
    label: 'Deep Navy',
    themeBgHex: '#1A304B',
    themeBgBottomHex: '#101F33',
    themeSurfaceHex: '#0A1524',
    photoBadgeBgHex: '#E3ECF5',
    photoBadgeTextHex: '#101D2C',
  },
  {
    id: 'emerald',
    label: 'Forest Green',
    themeBgHex: '#0A5233',
    themeBgBottomHex: '#063822',
    themeSurfaceHex: '#042516',
    photoBadgeBgHex: '#DCF5E7',
    photoBadgeTextHex: '#0C2318',
  },
  {
    id: 'indigo',
    label: 'Indigo',
    themeBgHex: '#27345E',
    themeBgBottomHex: '#182140',
    themeSurfaceHex: '#10162B',
    photoBadgeBgHex: '#E5E9F7',
    photoBadgeTextHex: '#131A30',
  },
  {
    id: 'plum',
    label: 'Plum',
    themeBgHex: '#521834',
    themeBgBottomHex: '#360D21',
    themeSurfaceHex: '#240816',
    photoBadgeBgHex: '#F6E3EC',
    photoBadgeTextHex: '#240D19',
  },
  {
    id: 'teal',
    label: 'Midnight Teal',
    themeBgHex: '#0F444C',
    themeBgBottomHex: '#092B31',
    themeSurfaceHex: '#051C20',
    photoBadgeBgHex: '#DCF1F4',
    photoBadgeTextHex: '#0B2428',
  },
  {
    id: 'espresso',
    label: 'Warm Espresso',
    themeBgHex: '#4A3126',
    themeBgBottomHex: '#2F1E17',
    themeSurfaceHex: '#1F130E',
    photoBadgeBgHex: '#F3EAE4',
    photoBadgeTextHex: '#231610',
  },
  {
    id: 'olive',
    label: 'Olive Sage',
    themeBgHex: '#314B2B',
    themeBgBottomHex: '#1F311B',
    themeSurfaceHex: '#142011',
    photoBadgeBgHex: '#E5F0E2',
    photoBadgeTextHex: '#162413',
  },
  {
    id: 'graphite',
    label: 'Graphite',
    themeBgHex: '#252B36',
    themeBgBottomHex: '#151921',
    themeSurfaceHex: '#0D1016',
    photoBadgeBgHex: '#EAECEF',
    photoBadgeTextHex: '#15181E',
  },
];

export interface VerticalCategoryCardTemplate {
  /** Deterministic campaign ID (e.g. `vcard-gaming`, `vcard-custom`) */
  id: string;
  key: VerticalCardCategoryKey;
  /** True ONLY for the mixed-category Custom Card mode */
  isCustom: boolean;
  /** Full store category name */
  categoryName: string;
  /** Store category slug matched via `matchesCategory` */
  categorySlug: string;
  /** Small uppercase label rendered on the top color header */
  categoryLabel: string;
  /** Bold headline split into 2 balanced lines */
  headlineLine1: string;
  headlineLine2: string;
  /** Short promo line (global shipping & 24/7 support, zero physical address) */
  subtitle: string;
  /** Single frosted pill badge on the top color header */
  topBadge: string;
  /** Optional copyable promo code when top pill is clicked */
  copyPromoCode?: string;
  /** Single small corner badge on the bottom photo */
  photoBadge: string;
  themeBgHex: string;
  themeBgBottomHex: string;
  themeSurfaceHex: string;
  photoBadgeBgHex: string;
  photoBadgeTextHex: string;
  /** Real bundled lifestyle photo from `src/assets/images/` (empty string if none yet — never a fake placeholder) */
  defaultImage: string;
  defaultImageAlt: string;
  imagePosition: string;
  /** Default display order in the strip */
  displayOrder: number;
  /** Default active visibility on storefront when no saved cards exist */
  defaultActive: boolean;
  /** Tailored prompt recipe for regenerating a natural-light vertical lifestyle photo */
  aiPhotoPrompt: string;
}

export const VERTICAL_MIN_PRODUCTS = 4;
export const VERTICAL_MAX_PRODUCTS = 6;
export const VERTICAL_CARD_MEDIA_STORAGE_KEY =
  'dbuy_vertical_card_media_overrides_v2';
export const VERTICAL_CARD_STATE_STORAGE_KEY =
  'dbuy_vertical_card_sandbox_state_v2';

export const STORE_MESSAGING_DEFAULTS = {
  brand: 'DBUY Store',
  domain: 'dbuystore.com',
  shippingLine: 'Global tracked shipping',
  supportLine: '24/7 support',
  promoCode: 'DBUY10',
  physicalAddressShown: false as const,
};

/**
 * Exact 10 DBUY Store Category card templates + 1 Custom Card (mixed categories).
 * Strictly read-only catalog references — never alters existing products, descriptions,
 * images, or live Cloudflare D1/R2 databases.
 */
export const VERTICAL_CATEGORY_CARD_TEMPLATES: VerticalCategoryCardTemplate[] = [
  {
    id: 'vcard-gaming',
    key: 'gaming',
    isCustom: false,
    categoryName: 'Gaming',
    categorySlug: 'gaming',
    categoryLabel: 'GAMING',
    headlineLine1: 'Level up your',
    headlineLine2: 'gaming setup',
    subtitle: 'Pro wireless gear & headsets · Ships worldwide',
    topBadge: 'Code: DBUY10',
    copyPromoCode: 'DBUY10',
    photoBadge: 'Delivered fast',
    themeBgHex: '#8C101C',
    themeBgBottomHex: '#620812',
    themeSurfaceHex: '#43050B',
    photoBadgeBgHex: '#FBE4E6',
    photoBadgeTextHex: '#1D1214',
    defaultImage: gamingAudioLifestyleImg,
    defaultImageAlt: 'Natural-light gaming desk setup with wireless headset and gaming mice',
    imagePosition: 'object-[50%_22%]',
    displayOrder: 0,
    defaultActive: true,
    aiPhotoPrompt:
      'Candid natural-light vertical lifestyle photo of a modern wooden gaming desk setup near a bright window, showcasing wireless gaming mice and headset in everyday use, crisp shallow depth of field, warm daylight shadows, editorial retail photography, zero text or badges',
  },
  {
    id: 'vcard-smart-bottles',
    key: 'smart-bottles',
    isCustom: false,
    categoryName: 'Smart Bottles',
    categorySlug: 'smart-bottles',
    categoryLabel: 'SMART BOTTLES',
    headlineLine1: 'Daily hydration',
    headlineLine2: 'essentials',
    subtitle: 'Insulated & LED bottles · Global shipping',
    topBadge: 'Save on favorites',
    photoBadge: 'Best Sellers',
    themeBgHex: '#D8412A',
    themeBgBottomHex: '#B62D1A',
    themeSurfaceHex: '#8A1F11',
    photoBadgeBgHex: '#FDE6DE',
    photoBadgeTextHex: '#241410',
    defaultImage: smartBottlesLifestyleImg,
    defaultImageAlt: 'Sunlit kitchen counter with insulated smart water bottles',
    imagePosition: 'object-[50%_38%]',
    displayOrder: 1,
    defaultActive: true,
    aiPhotoPrompt:
      'Candid sunlit morning kitchen counter photo of insulated stainless steel and LED reminder water bottles arranged naturally on warm oak wood beside a woven towel, bright natural window light, crisp lifestyle photography, zero text or badges',
  },
  {
    id: 'vcard-beauty-health',
    key: 'beauty-health',
    isCustom: false,
    categoryName: 'Beauty & Health',
    categorySlug: 'beauty-health',
    categoryLabel: 'BEAUTY & HEALTH',
    headlineLine1: 'Everyday glow',
    headlineLine2: '& recovery',
    subtitle: 'Serums, collagen & wellness · 24/7 support',
    topBadge: 'Ready to ship',
    photoBadge: 'Top Rated',
    themeBgHex: '#1A304B',
    themeBgBottomHex: '#101F33',
    themeSurfaceHex: '#0A1524',
    photoBadgeBgHex: '#E3ECF5',
    photoBadgeTextHex: '#101D2C',
    defaultImage: beautyHealthLifestyleImg,
    defaultImageAlt: 'Natural-light vanity scene with skincare serum and wellness bottles',
    imagePosition: 'object-[50%_20%]',
    displayOrder: 2,
    defaultActive: true,
    aiPhotoPrompt:
      'Candid sunlit bathroom vanity scene in warm morning light featuring skincare serum dropper and wellness supplement jars arranged on natural travertine stone with fresh greenery, authentic editorial photography, zero text or badges',
  },
  {
    id: 'vcard-electronics',
    key: 'electronics',
    isCustom: false,
    categoryName: 'Electronics',
    categorySlug: 'electronics',
    categoryLabel: 'ELECTRONICS',
    headlineLine1: 'Smart tech &',
    headlineLine2: 'daily picks',
    subtitle: 'Curated gadgets & upgrades · Global shipping',
    topBadge: 'Limited time',
    photoBadge: 'Free Shipping',
    themeBgHex: '#0A5233',
    themeBgBottomHex: '#063822',
    themeSurfaceHex: '#042516',
    photoBadgeBgHex: '#DCF5E7',
    photoBadgeTextHex: '#0C2318',
    defaultImage: smartTechLifestyleImg,
    defaultImageAlt: 'Daylight desk scene with everyday smart tech accessories',
    imagePosition: 'object-[50%_42%]',
    displayOrder: 3,
    defaultActive: true,
    aiPhotoPrompt:
      'Clean natural-light editorial photo of modern everyday electronics and smart tech accessories arranged neatly on a warm walnut credenza beside a bright window and small potted fern, realistic soft shadows, zero text or badges',
  },
  {
    id: 'vcard-smart-home',
    key: 'smart-home',
    isCustom: false,
    categoryName: 'Smart Home',
    categorySlug: 'smart-home',
    categoryLabel: 'SMART HOME',
    headlineLine1: 'Connected home',
    headlineLine2: 'made simple',
    subtitle: 'Smart cams & living upgrades · 24/7 support',
    topBadge: 'Worldwide delivery',
    photoBadge: 'Smart Living',
    themeBgHex: '#27345E',
    themeBgBottomHex: '#182140',
    themeSurfaceHex: '#10162B',
    photoBadgeBgHex: '#E5E9F7',
    photoBadgeTextHex: '#131A30',
    defaultImage: smartHomeLifestyleImg,
    defaultImageAlt: 'Warm modern living space with connected smart home devices',
    imagePosition: 'object-[68%_50%]',
    displayOrder: 4,
    defaultActive: false,
    aiPhotoPrompt:
      'Candid bright daylight living room shelf featuring modern smart home security cameras and connected home devices with warm oak textures and soft indoor plants, natural window illumination, crisp editorial photo, zero text or badges',
  },
  {
    id: 'vcard-audio',
    key: 'audio',
    isCustom: false,
    categoryName: 'Audio',
    categorySlug: 'audio',
    categoryLabel: 'AUDIO',
    headlineLine1: 'Crisp studio',
    headlineLine2: 'sound anywhere',
    subtitle: 'Broadcast mics & hi-fi audio · Ships worldwide',
    topBadge: 'Code: DBUY10',
    copyPromoCode: 'DBUY10',
    photoBadge: 'Studio Grade',
    themeBgHex: '#521834',
    themeBgBottomHex: '#360D21',
    themeSurfaceHex: '#240816',
    photoBadgeBgHex: '#F6E3EC',
    photoBadgeTextHex: '#240D19',
    defaultImage: audioHeadphonesImg,
    defaultImageAlt: 'Minimalist studio audio headphones on natural stone plinth',
    imagePosition: 'object-[55%_45%]',
    displayOrder: 5,
    defaultActive: false,
    aiPhotoPrompt:
      'Editorial natural-light lifestyle photo of a matte black broadcast microphone and studio headphones arranged on a solid oak desk near a tall sunlit window, shallow depth of field, authentic textures, zero text or badges',
  },
  {
    id: 'vcard-wearables',
    key: 'wearables',
    isCustom: false,
    categoryName: 'Wearables',
    categorySlug: 'wearables',
    categoryLabel: 'WEARABLES',
    headlineLine1: 'Track recovery',
    headlineLine2: 'every day',
    subtitle: 'Biometric bands & fitness tech · 24/7 support',
    topBadge: 'Global shipping',
    photoBadge: 'Top Rated',
    themeBgHex: '#0F444C',
    themeBgBottomHex: '#092B31',
    themeSurfaceHex: '#051C20',
    photoBadgeBgHex: '#DCF1F4',
    photoBadgeTextHex: '#0B2428',
    defaultImage: promoSmartLivingImg,
    defaultImageAlt: 'Clean minimalist daylight shelf with everyday smart device',
    imagePosition: 'object-[60%_50%]',
    displayOrder: 6,
    defaultActive: false,
    aiPhotoPrompt:
      'Candid natural daylight lifestyle photo of biometric fitness tracker bands and smart wearable straps laid neatly on a smooth stone tray beside linen fabric and a sunlit window, editorial retail quality, zero text or badges',
  },
  {
    id: 'vcard-office',
    key: 'office',
    isCustom: false,
    categoryName: 'Office',
    categorySlug: 'office',
    categoryLabel: 'OFFICE',
    headlineLine1: 'Upgrade your',
    headlineLine2: 'workday desk',
    subtitle: 'Smart mugs & desk essentials · Ships worldwide',
    topBadge: 'Ready to ship',
    photoBadge: 'Desk Favorites',
    themeBgHex: '#4A3126',
    themeBgBottomHex: '#2F1E17',
    themeSurfaceHex: '#1F130E',
    photoBadgeBgHex: '#F3EAE4',
    photoBadgeTextHex: '#231610',
    defaultImage: electronicsOfficeLifestyleImg,
    defaultImageAlt: 'Sunlit oak workspace with matte black smart mug and microphone',
    imagePosition: 'object-[50%_20%]',
    displayOrder: 7,
    defaultActive: false,
    aiPhotoPrompt:
      'Bright natural window-lit oak desk workspace with matte black and white temperature-control smart coffee mugs on coasters beside a laptop and subtle plant, calm editorial photography, zero text or badges',
  },
  {
    id: 'vcard-pets',
    key: 'pets',
    isCustom: false,
    categoryName: 'Pets',
    categorySlug: 'pets',
    categoryLabel: 'PETS',
    headlineLine1: 'Everyday gear',
    headlineLine2: 'for your pets',
    subtitle: 'Travel & care essentials · 24/7 global support',
    topBadge: 'Save on favorites',
    photoBadge: 'Pet Picks',
    themeBgHex: '#314B2B',
    themeBgBottomHex: '#1F311B',
    themeSurfaceHex: '#142011',
    photoBadgeBgHex: '#E5F0E2',
    photoBadgeTextHex: '#162413',
    defaultImage: '',
    defaultImageAlt: 'Pets lifestyle photo slot',
    imagePosition: 'object-center',
    displayOrder: 8,
    defaultActive: false,
    aiPhotoPrompt:
      'Warm candid natural daylight lifestyle photo of modern pet travel and hydration essentials arranged on a wooden patio bench beside soft greenery, authentic outdoor lighting, editorial retail photography, zero text or badges',
  },
  {
    id: 'vcard-sales',
    key: 'sales',
    isCustom: false,
    categoryName: 'Sales',
    categorySlug: 'daily-deals',
    categoryLabel: 'SALES',
    headlineLine1: 'Biggest savings',
    headlineLine2: 'on top picks',
    subtitle: 'Limited-time offers · Global tracked shipping',
    topBadge: 'Code: DBUY10',
    copyPromoCode: 'DBUY10',
    photoBadge: 'Hot Deals',
    themeBgHex: '#A61322',
    themeBgBottomHex: '#780A15',
    themeSurfaceHex: '#52060E',
    photoBadgeBgHex: '#FCE4E6',
    photoBadgeTextHex: '#250D10',
    defaultImage: smartBottlesDiptychImg,
    defaultImageAlt: 'Curated best-selling products in bright natural daylight',
    imagePosition: 'object-center',
    displayOrder: 9,
    defaultActive: false,
    aiPhotoPrompt:
      'High-key natural daylight retail merchandising photo of a curated group of best-selling modern gadgets and lifestyle accessories arranged on a clean warm oak table, soft morning shadows, inviting editorial aesthetic, zero text or badges',
  },
  {
    id: 'vcard-custom',
    key: 'custom',
    isCustom: true,
    categoryName: 'Custom Card',
    categorySlug: 'all',
    categoryLabel: 'CURATED MIX',
    headlineLine1: 'Mix & match',
    headlineLine2: 'store favorites',
    subtitle: 'Handpicked across categories · 24/7 support',
    topBadge: 'Code: DBUY10',
    copyPromoCode: 'DBUY10',
    photoBadge: 'Editor Pick',
    themeBgHex: '#252B36',
    themeBgBottomHex: '#151921',
    themeSurfaceHex: '#0D1016',
    photoBadgeBgHex: '#EAECEF',
    photoBadgeTextHex: '#15181E',
    defaultImage: promoDrinkwareImg,
    defaultImageAlt: 'Bright daylight lifestyle vignette for mixed custom collection',
    imagePosition: 'object-[68%_45%]',
    displayOrder: 10,
    defaultActive: false,
    aiPhotoPrompt:
      'Candid natural-light editorial tabletop vignette featuring a curated mix of modern lifestyle essentials from selected DBUY Store product photos on a warm wood surface near a sunlit window, crisp authentic retail photography, zero text or badges',
  },
];

export function getVerticalCardTemplateByKey(
  key: string | null | undefined
): VerticalCategoryCardTemplate {
  const norm = String(key || '').trim().toLowerCase();
  const found = VERTICAL_CATEGORY_CARD_TEMPLATES.find(
    (t) =>
      t.key === norm ||
      t.id === norm ||
      t.categorySlug === norm ||
      t.categoryName.toLowerCase() === norm ||
      (norm === 'deals' && t.key === 'sales')
  );
  return found || VERTICAL_CATEGORY_CARD_TEMPLATES[VERTICAL_CATEGORY_CARD_TEMPLATES.length - 1];
}

export function getVerticalCardTemplateById(
  id: string | null | undefined
): VerticalCategoryCardTemplate | null {
  const raw = String(id || '').trim().toLowerCase();
  return VERTICAL_CATEGORY_CARD_TEMPLATES.find((t) => t.id === raw || t.key === raw) || null;
}

/**
 * Strictly returns ONLY eligible real products from the catalog for a template:
 * - For the 10 category cards: locked to THAT SINGLE category via `matchesCategory`.
 * - For Custom Card (`isCustom: true`): returns all active catalog items across ANY category.
 */
export function getEligibleProductsForTemplate(
  template: VerticalCategoryCardTemplate,
  catalog: Product[]
): Product[] {
  const active = catalog.filter((p) => p && p.id && (p as any).isActive !== false);
  if (template.isCustom) return active;
  return active.filter((p) => matchesCategory(p, template.categorySlug));
}

/**
 * Picks up to 6 real eligible products (prioritizing items with real images and discounts).
 * Strictly never crosses categories for single-category cards.
 */
export function getDefaultProductIdsForTemplate(
  template: VerticalCategoryCardTemplate,
  catalog: Product[]
): string[] {
  const eligible = getEligibleProductsForTemplate(template, catalog);
  const scored = [...eligible].sort((a, b) => {
    const aImg = getRealProductImage(a) ? 1 : 0;
    const bImg = getRealProductImage(b) ? 1 : 0;
    if (aImg !== bImg) return bImg - aImg;
    const aDisc = Number(a.origPrice || a.originalPrice || 0) > Number(a.price || 0) ? 1 : 0;
    const bDisc = Number(b.origPrice || b.originalPrice || 0) > Number(b.price || 0) ? 1 : 0;
    return bDisc - aDisc;
  });

  if (template.isCustom) {
    // Pick a nice diverse mix across categories for Custom Card default
    const picked: Product[] = [];
    const seenCats = new Set<string>();
    for (const p of scored) {
      const cat = String(p.category || '').toLowerCase();
      if (!seenCats.has(cat)) {
        seenCats.add(cat);
        picked.push(p);
        if (picked.length >= 4) break;
      }
    }
    if (picked.length < 4) {
      for (const p of scored) {
        if (!picked.some((x) => String(x.id) === String(p.id))) {
          picked.push(p);
          if (picked.length >= 4) break;
        }
      }
    }
    return picked.map((p) => String(p.id));
  }

  return scored.slice(0, Math.min(VERTICAL_MAX_PRODUCTS, scored.length)).map((p) => String(p.id));
}

/**
 * Strictly validates that selection contains 4–6 real items and (for category cards)
 * that every selected item belongs to the card's single category.
 */
export function validateVerticalCardSelection(
  template: VerticalCategoryCardTemplate,
  selectedIds: string[],
  catalog: Product[]
): {
  validForPublish: boolean;
  count: number;
  eligibleCount: number;
  invalidIds: string[];
  message: string | null;
} {
  const eligible = getEligibleProductsForTemplate(template, catalog);
  const eligibleIdSet = new Set(eligible.map((p) => String(p.id)));
  const uniqueIds = Array.from(new Set(selectedIds.map((id) => String(id).trim()).filter(Boolean)));
  const invalidIds = uniqueIds.filter((id) => !eligibleIdSet.has(id));
  const validIds = uniqueIds.filter((id) => eligibleIdSet.has(id));

  if (invalidIds.length > 0 && !template.isCustom) {
    return {
      validForPublish: false,
      count: validIds.length,
      eligibleCount: eligible.length,
      invalidIds,
      message: `${invalidIds.length} item(s) do not belong to ${template.categoryName}. Remove them to keep this card locked to ${template.categoryName}.`,
    };
  }

  if (validIds.length < VERTICAL_MIN_PRODUCTS) {
    const needed = VERTICAL_MIN_PRODUCTS - validIds.length;
    if (!template.isCustom && eligible.length < VERTICAL_MIN_PRODUCTS) {
      return {
        validForPublish: false,
        count: validIds.length,
        eligibleCount: eligible.length,
        invalidIds,
        message: `Only ${eligible.length} real item${eligible.length === 1 ? '' : 's'} currently in ${template.categoryName} (${VERTICAL_MIN_PRODUCTS}–${VERTICAL_MAX_PRODUCTS} required to publish active). You can still edit media & save as Draft.`,
      };
    }
    return {
      validForPublish: false,
      count: validIds.length,
      eligibleCount: eligible.length,
      invalidIds,
      message: `Select ${needed} more real item${needed === 1 ? '' : 's'} (${VERTICAL_MIN_PRODUCTS}–${VERTICAL_MAX_PRODUCTS} required).`,
    };
  }

  if (validIds.length > VERTICAL_MAX_PRODUCTS) {
    return {
      validForPublish: false,
      count: validIds.length,
      eligibleCount: eligible.length,
      invalidIds,
      message: `Maximum ${VERTICAL_MAX_PRODUCTS} items per card.`,
    };
  }

  return {
    validForPublish: true,
    count: validIds.length,
    eligibleCount: eligible.length,
    invalidIds: [],
    message: null,
  };
}

export const VERTICAL_CARD_STRIP_VISIBILITY_KEY =
  'dbuy_vertical_card_strip_hidden_v1';

export function isKnownVerticalTemplateId(id: string | null | undefined): boolean {
  const raw = String(id || '').trim().toLowerCase();
  return VERTICAL_CATEGORY_CARD_TEMPLATES.some((t) => t.id === raw);
}

export function isLegacyOrCustomCampaign(
  campaign: Partial<HomepageCollage> | null | undefined
): boolean {
  const id = String(campaign?.id || '').trim().toLowerCase();
  if (!id) return true;
  return !isKnownVerticalTemplateId(id);
}

/**
 * Encodes vertical card theme/category metadata safely inside `spotlightTitle`
 * so existing D1 `homepage_collages` rows work with ZERO schema migrations.
 */
export interface EncodedVerticalCardMeta {
  key: VerticalCardCategoryKey;
  categoryLabel: string;
  themeBgHex: string;
  themeBgBottomHex: string;
  themeSurfaceHex: string;
  photoBadgeBgHex: string;
  photoBadgeTextHex: string;
  imagePosition: string;
}

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

function safeHex(val: string | undefined, fallback: string): string {
  return val && HEX_RE.test(val.trim()) ? val.trim().toUpperCase() : fallback;
}

export function encodeVerticalCardMeta(meta: EncodedVerticalCardMeta): string {
  const cleanLabel = meta.categoryLabel.replace(/\|/g, ' ').trim().slice(0, 32);
  return [
    'vc1',
    meta.key,
    cleanLabel,
    safeHex(meta.themeBgHex, '#252B36'),
    safeHex(meta.themeBgBottomHex, '#151921'),
    safeHex(meta.themeSurfaceHex, '#0D1016'),
    safeHex(meta.photoBadgeBgHex, '#EAECEF'),
    safeHex(meta.photoBadgeTextHex, '#15181E'),
  ].join('|');
}

export function decodeVerticalCardMeta(
  campaign: Partial<HomepageCollage> | null | undefined
): EncodedVerticalCardMeta {
  const raw = String(campaign?.spotlightTitle || '').trim();
  const idHint = String(campaign?.id || '').trim();
  const exactTemplate = getVerticalCardTemplateById(idHint);
  const customFallback =
    VERTICAL_CATEGORY_CARD_TEMPLATES.find((t) => t.key === 'custom') ||
    VERTICAL_CATEGORY_CARD_TEMPLATES[VERTICAL_CATEGORY_CARD_TEMPLATES.length - 1];

  if (raw.startsWith('vc1|')) {
    const parts = raw.split('|');
    const keyTpl = getVerticalCardTemplateByKey(parts[1]);
    return {
      key: keyTpl.key,
      categoryLabel: (parts[2] || keyTpl.categoryLabel).trim() || keyTpl.categoryLabel,
      themeBgHex: safeHex(parts[3], keyTpl.themeBgHex),
      themeBgBottomHex: safeHex(parts[4], keyTpl.themeBgBottomHex),
      themeSurfaceHex: safeHex(parts[5], keyTpl.themeSurfaceHex),
      photoBadgeBgHex: safeHex(parts[6], keyTpl.photoBadgeBgHex),
      photoBadgeTextHex: safeHex(parts[7], keyTpl.photoBadgeTextHex),
      imagePosition: keyTpl.imagePosition,
    };
  }

  if (exactTemplate) {
    return {
      key: exactTemplate.key,
      categoryLabel: exactTemplate.categoryLabel,
      themeBgHex: exactTemplate.themeBgHex,
      themeBgBottomHex: exactTemplate.themeBgBottomHex,
      themeSurfaceHex: exactTemplate.themeSurfaceHex,
      photoBadgeBgHex: exactTemplate.photoBadgeBgHex,
      photoBadgeTextHex: exactTemplate.photoBadgeTextHex,
      imagePosition: exactTemplate.imagePosition,
    };
  }

  // Legacy / custom campaigns created outside the 11 vcard-* templates:
  // Preserve their own spotlightTitle as the label when present and keep them under 'custom'
  // without leaking another category's bundled photo or hardcoded label.
  const readableLabel = raw && raw.length <= 32 ? raw.toUpperCase() : 'CAMPAIGN';
  return {
    key: 'custom',
    categoryLabel: readableLabel,
    themeBgHex: customFallback.themeBgHex,
    themeBgBottomHex: customFallback.themeBgBottomHex,
    themeSurfaceHex: customFallback.themeSurfaceHex,
    photoBadgeBgHex: customFallback.photoBadgeBgHex,
    photoBadgeTextHex: customFallback.photoBadgeTextHex,
    imagePosition: 'object-center',
  };
}

export function splitHeadlineTwoLines(
  headline: string | undefined,
  fallback1: string,
  fallback2: string
): [string, string] {
  const raw = String(headline || '').trim();
  if (!raw) return [fallback1, fallback2];
  if (raw.includes('\n')) {
    const [a, ...rest] = raw.split('\n');
    return [a.trim() || fallback1, rest.join(' ').trim() || ''];
  }
  if (raw.includes('|')) {
    const [a, ...rest] = raw.split('|');
    return [a.trim() || fallback1, rest.join(' ').trim() || ''];
  }
  const words = raw.split(/\s+/).filter(Boolean);
  if (words.length <= 2) return [raw, ''];
  const mid = Math.ceil(words.length / 2);
  return [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
}

export interface VerticalCardMediaOverrideRecord {
  source: VerticalCardMediaSource;
  url: string;
  fileName?: string;
  updatedAt: string;
}

export type VerticalCardMediaOverrideMap = Record<string, VerticalCardMediaOverrideRecord>;

export function loadVerticalCardMediaOverrides(): VerticalCardMediaOverrideMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(VERTICAL_CARD_MEDIA_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as VerticalCardMediaOverrideMap) : {};
  } catch {
    return {};
  }
}

export function saveVerticalCardMediaOverrides(map: VerticalCardMediaOverrideMap): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(VERTICAL_CARD_MEDIA_STORAGE_KEY, JSON.stringify(map));
    window.dispatchEvent(new CustomEvent('dbuy-collages-updated'));
    return true;
  } catch {
    return false;
  }
}

export function isVerticalCardStripHiddenLocal(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(VERTICAL_CARD_STRIP_VISIBILITY_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setVerticalCardStripHiddenLocal(hidden: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (hidden) {
      window.localStorage.setItem(VERTICAL_CARD_STRIP_VISIBILITY_KEY, 'true');
    } else {
      window.localStorage.removeItem(VERTICAL_CARD_STRIP_VISIBILITY_KEY);
    }
    window.dispatchEvent(new CustomEvent('dbuy-collages-updated'));
  } catch {
    // Ignore storage errors
  }
}

export function isLocalSandboxHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = String(window.location.hostname || '').toLowerCase();
  if (!host) return false;
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host.endsWith('.run.app') ||
    host.includes('ais-dev-') ||
    host.includes('ais-pre-')
  ) {
    return true;
  }
  return false;
}

export function loadVerticalCardSandboxState(): HomepageCollage[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(VERTICAL_CARD_STATE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as HomepageCollage[]) : [];
  } catch {
    return [];
  }
}

export function saveVerticalCardSandboxState(campaigns: HomepageCollage[]): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(
      VERTICAL_CARD_STATE_STORAGE_KEY,
      JSON.stringify(campaigns)
    );
    window.dispatchEvent(new CustomEvent('dbuy-collages-updated'));
    return true;
  } catch {
    return false;
  }
}

export function mergeCampaignLists(
  remote: HomepageCollage[],
  localSandbox: HomepageCollage[]
): HomepageCollage[] {
  const byId = new Map<string, HomepageCollage>();
  for (const item of remote) {
    if (item && item.id) byId.set(item.id, item);
  }
  for (const item of localSandbox) {
    if (!item || !item.id) continue;
    const existing = byId.get(item.id);
    if (!existing) {
      byId.set(item.id, item);
      continue;
    }
    const existingTs = Date.parse(existing.updatedAt || '') || 0;
    const localTs = Date.parse(item.updatedAt || '') || 0;
    if (localTs >= existingTs) {
      byId.set(item.id, item);
    }
  }
  return Array.from(byId.values()).sort(
    (a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0)
  );
}

export interface ResolvedVerticalCardView {
  id: string;
  template: VerticalCategoryCardTemplate;
  categoryLabel: string;
  headlineLine1: string;
  headlineLine2: string;
  subtitle: string;
  topBadge: string;
  copyPromoCode?: string;
  photoBadge: string;
  themeBgHex: string;
  themeBgBottomHex: string;
  themeSurfaceHex: string;
  photoBadgeBgHex: string;
  photoBadgeTextHex: string;
  imageUrl: string;
  imageAlt: string;
  imagePosition: string;
  mediaSource: VerticalCardMediaSource;
  productIds: string[];
  displayOrder: number;
  status: 'active' | 'paused' | 'draft';
  isLegacyOrCustom?: boolean;
}

/**
 * Converts a saved `HomepageCollage` record (from `/api/collages`) into the unified
 * rounded vertical category card view model.
 */
export function campaignToVerticalCardView(
  campaign: HomepageCollage,
  mediaOverrides?: VerticalCardMediaOverrideMap
): ResolvedVerticalCardView {
  const meta = decodeVerticalCardMeta(campaign);
  const template = getVerticalCardTemplateByKey(meta.key);
  const isTemplateRecord = isKnownVerticalTemplateId(campaign.id);
  const [line1, line2] = splitHeadlineTwoLines(
    campaign.headline || campaign.heroTitle,
    isTemplateRecord ? template.headlineLine1 : campaign.title || 'Featured',
    isTemplateRecord ? template.headlineLine2 : ''
  );

  // Only match media overrides by exact campaign.id.
  // Never leak vcard-custom's override onto an unrelated custom/legacy campaign!
  const override = mediaOverrides?.[campaign.id];
  const overrideUrl = override?.url ? sanitizeSafeImageUrl(override.url) : '';
  const serverUrl = sanitizeSafeImageUrl(campaign.coverImageUrl);

  let imageUrl = '';
  let mediaSource: VerticalCardMediaSource = 'NONE';
  if (override?.source === 'NONE') {
    imageUrl = '';
    mediaSource = 'NONE';
  } else if (overrideUrl) {
    imageUrl = overrideUrl;
    mediaSource = override?.source || 'CUSTOM_URL';
  } else if (serverUrl) {
    imageUrl = serverUrl;
    mediaSource = 'CUSTOM_URL';
  } else if (isTemplateRecord && template.defaultImage) {
    // Only use bundled editorial fallback photo for explicit vcard-* template records —
    // never force the pink Nextmug onto legacy/custom campaigns that have no image set!
    imageUrl = template.defaultImage;
    mediaSource = 'BUNDLED_EDITORIAL';
  }

  const topBadge = (campaign.badgeText || campaign.promoBadge || (isTemplateRecord ? template.topBadge : '')).trim();
  const promoCode = (campaign.promoCode || template.copyPromoCode || 'DBUY10')
    .trim()
    .toUpperCase();
  const shouldCopyCode =
    Boolean(campaign.promoCode && topBadge.toLowerCase().includes('code:')) ||
    (isTemplateRecord && Boolean(template.copyPromoCode));

  return {
    id: campaign.id || template.id,
    template,
    categoryLabel: meta.categoryLabel || template.categoryLabel,
    headlineLine1: line1,
    headlineLine2: line2,
    subtitle: (campaign.subheadline || campaign.heroSubtitle || (isTemplateRecord ? template.subtitle : '')).trim(),
    topBadge,
    copyPromoCode: shouldCopyCode ? promoCode : undefined,
    photoBadge: (campaign.promoTitle || (isTemplateRecord ? template.photoBadge : '')).trim(),
    themeBgHex: meta.themeBgHex,
    themeBgBottomHex: meta.themeBgBottomHex,
    themeSurfaceHex: meta.themeSurfaceHex,
    photoBadgeBgHex: meta.photoBadgeBgHex,
    photoBadgeTextHex: meta.photoBadgeTextHex,
    imageUrl,
    imageAlt: `${meta.categoryLabel || campaign.title || template.categoryName} campaign image`,
    imagePosition: mediaSource === 'BUNDLED_EDITORIAL' ? template.imagePosition : 'object-center',
    mediaSource,
    productIds: Array.isArray(campaign.selectedProductIds) ? campaign.selectedProductIds : [],
    displayOrder: Number.isFinite(Number(campaign.displayOrder)) ? Number(campaign.displayOrder) : template.displayOrder,
    status: campaign.status || 'draft',
    isLegacyOrCustom: !isTemplateRecord,
  };
}
