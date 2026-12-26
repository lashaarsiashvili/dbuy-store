import type { Product } from '../types';
import { CATEGORIES_NAV_ITEMS, categoryIdToSlug } from '../data/categoryNavigationData';
import { parseImages } from './productParsing';

export const CANONICAL_ORIGIN = 'https://www.dbuystore.com';

export interface SeoReviewItem {
  authorName: string;
  rating: number;
  comment: string;
  title?: string;
  datePublished?: string;
}

export interface SeoReviewSummary {
  count: number;
  averageRating: number;
}

/**
 * Clean, decimal-preserving slug generator for newly imported/created products.
 * Preserves decimal dimensions cleanly (e.g. "15.6 inch" -> "15-6-inch", "2.0" -> "2-0")
 * rather than stripping dots into broken tokens like "156-inch".
 */
export function generateCleanSlug(text: string): string {
  if (!text) return '';
  return String(text)
    .toLowerCase()
    .trim()
    .replace(/(\d)\.(\d)/g, '$1-$2')
    .replace(/(\d)\.(\d)/g, '$1-$2')
    .replace(/[&/+]+/g, ' ')
    .replace(/[^a-z0-9\u10A0-\u10FF\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Legacy slug generator matching historical product URLs so existing indexed links stay intact.
 */
export function generateLegacySlug(text: string): string {
  if (!text) return '';
  return String(text)
    .toLowerCase()
    .trim()
    .replace(/[^\w\s\u10A0-\u10FF-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Resolves a product's stored custom slug only if it is an authentic custom slug
 * (not empty and not merely equal to the product ID fallback).
 */
export function getStoredCustomSlug(product: Partial<Product> | Record<string, any> | null | undefined): string {
  if (!product) return '';
  const p = product as Record<string, any>;
  const id = String(p.id || '').trim();
  const candidates = [p.custom_slug, p.customSlug, p.slug];
  for (const cand of candidates) {
    const val = String(cand || '').trim();
    if (val && val !== id) {
      return val;
    }
  }
  return '';
}

/**
 * Returns the canonical path (without domain) for a product.
 * Always emits canonical /product/:id/:slug (or /product/:id) paths so legacy /b/:slug
 * URLs can permanently 301-redirect here without looping.
 */
export function getCanonicalProductPath(product: Partial<Product> | Record<string, any>): string {
  const p = product as Record<string, any>;
  const id = String(p.id || '').trim();
  if (!id) return '/';

  const customSlug = getStoredCustomSlug(p);
  const rawTitle = String(p.title_en || p.titleEn || p.title || p.name || '').trim();
  const slug = customSlug || generateLegacySlug(rawTitle);
  if (slug) {
    return `/product/${encodeURIComponent(id)}/${encodeURIComponent(slug)}`;
  }
  return `/product/${encodeURIComponent(id)}`;
}

export function getCanonicalProductUrl(product: Partial<Product> | Record<string, any>): string {
  return `${CANONICAL_ORIGIN}${getCanonicalProductPath(product)}`;
}

/**
 * Resolves an absolute image URL on the canonical domain without inserting fake placeholders.
 */
export function toAbsoluteImageUrl(rawUrl: string | undefined | null): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('data:')) return '';
  if (trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('http://')) {
    return trimmed.replace(/^http:\/\//i, 'https://');
  }
  const cleanPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return `${CANONICAL_ORIGIN}${cleanPath}`;
}

export function stripHtmlAndCollapse(text: string | undefined | null): string {
  if (!text) return '';
  return String(text)
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, ' ')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

export function truncateMetaText(text: string, maxLength = 158): string {
  const clean = stripHtmlAndCollapse(text);
  if (!clean) return '';
  if (clean.length <= maxLength) return clean;
  const sliced = clean.slice(0, maxLength - 3);
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace > Math.floor(maxLength * 0.6) ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.replace(/[.,;:\s-]+$/, '')}...`;
}

const KNOWN_BRANDS: Array<[RegExp, string]> = [
  [/\blogitech\b|\bg309\b|\bpro x2\b|\bpro x superlight\b/i, 'Logitech G'],
  [/\bember\b/i, 'Ember'],
  [/\bswanson\b/i, 'Swanson'],
  [/\bav[eè]ne\b/i, 'Avene'],
  [/\bowala\b/i, 'Owala'],
  [/\bcamelbak\b/i, 'CamelBak'],
  [/\br[oø]de\b|\bpodmic\b/i, 'Rode'],
  [/\bancient nutrition\b/i, 'Ancient Nutrition'],
  [/\bnutricost\b/i, 'Nutricost'],
  [/\baquaminder\b/i, 'Aquaminder'],
  [/\bhume\b/i, 'Hume'],
  [/\bwhoop\b/i, 'WHOOP'],
  [/\bapple\b/i, 'Apple'],
  [/\bsamsung\b/i, 'Samsung'],
  [/\bsony\b/i, 'Sony'],
  [/\banker\b/i, 'Anker'],
  [/\bkeychron\b/i, 'Keychron'],
  [/\brazer\b/i, 'Razer'],
  [/\bbose\b/i, 'Bose'],
  [/\bjbl\b/i, 'JBL'],
  [/\bgarmin\b/i, 'Garmin'],
  [/\bfitbit\b/i, 'Fitbit'],
  [/\bdji\b/i, 'DJI'],
  [/\bblink\b/i, 'Blink'],
  [/\bshure\b/i, 'Shure'],
  [/\bhyperx\b/i, 'HyperX'],
  [/\bsteelseries\b/i, 'SteelSeries'],
  [/\bcorsair\b/i, 'Corsair'],
  [/\basus\b/i, 'ASUS'],
  [/\bnintendo\b/i, 'Nintendo'],
];

export function resolveProductBrand(product: Partial<Product> | Record<string, any>): string {
  const p = product as Record<string, any>;
  const explicit = String(p.brand || p.metadata?.brand || '').trim();
  if (explicit) return explicit;

  if (Array.isArray(p.specs)) {
    for (const s of p.specs) {
      const m = String(s || '').match(/^brand\s*:\s*(.+)$/i);
      if (m && m[1].trim()) return m[1].trim();
    }
  }

  const title = String(p.title_en || p.title || p.name || '').trim();
  for (const [pattern, brandName] of KNOWN_BRANDS) {
    if (pattern.test(title)) return brandName;
  }

  return 'DBUY Store';
}

export function buildProductMetaTitle(product: Partial<Product> | Record<string, any>, language: string = 'en'): string {
  const p = product as Record<string, any>;
  const rawTitle =
    language === 'ka'
      ? stripHtmlAndCollapse(p.titleKa || p.title_ka || p.title || p.name || 'Product')
      : stripHtmlAndCollapse(p.title_en || p.titleEn || p.title || p.name || 'Product');

  if (!rawTitle) return 'DBUY Store';
  return `${rawTitle} | DBUY Store`;
}

export function buildProductMetaDescription(product: Partial<Product> | Record<string, any>, language: string = 'en'): string {
  const p = product as Record<string, any>;
  const isKa = language === 'ka';
  const title = isKa
    ? stripHtmlAndCollapse(p.titleKa || p.title_ka || p.title || p.name || '')
    : stripHtmlAndCollapse(p.title_en || p.titleEn || p.title || p.name || '');

  const rawDesc = isKa
    ? stripHtmlAndCollapse(p.descriptionKa || p.description_ka || p.description || p.description_en || '')
    : stripHtmlAndCollapse(p.description_en || p.descriptionEn || p.description || '');

  if (rawDesc.length >= 60) {
    return truncateMetaText(rawDesc, 158);
  }

  const price = Number(p.price) || 0;
  const parts: string[] = [];
  if (title) parts.push(title);
  if (rawDesc) parts.push(rawDesc);
  if (price > 0) {
    parts.push(isKa ? `ფასი: $${price.toFixed(2)} USD.` : `Available at DBUY Store for $${price.toFixed(2)}.`);
  } else {
    parts.push(isKa ? 'შეუკვეთეთ ონლაინ DBUY Store-ში.' : 'Available at DBUY Store.');
  }

  return truncateMetaText(parts.join(' '), 158);
}

function toIsoDate(value: unknown): string | undefined {
  if (!value) return undefined;
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) return undefined;
  return d.toISOString().split('T')[0];
}

/**
 * Builds valid Schema.org Product JSON-LD.
 * Strictly includes aggregateRating and review ONLY when >= 1 real review is stored/imported.
 */
export function buildProductJsonLd(
  product: Partial<Product> | Record<string, any>,
  options?: {
    language?: string;
    reviews?: SeoReviewItem[] | null;
    reviewSummary?: SeoReviewSummary | null;
  }
): Record<string, any> {
  const p = product as Record<string, any>;
  const language = options?.language || 'en';
  const canonicalUrl = getCanonicalProductUrl(p);

  const name =
    language === 'ka'
      ? stripHtmlAndCollapse(p.titleKa || p.title_ka || p.title || p.name || 'Product')
      : stripHtmlAndCollapse(p.title_en || p.titleEn || p.title || p.name || 'Product');

  const description =
    stripHtmlAndCollapse(
      language === 'ka'
        ? p.descriptionKa || p.description_ka || p.description || p.description_en || name
        : p.description_en || p.descriptionEn || p.description || name
    ) || name;

  const rawImages = [
    ...(p.image ? [String(p.image)] : []),
    ...parseImages(p.images),
  ];
  const uniqueImages = Array.from(
    new Set(rawImages.map(toAbsoluteImageUrl).filter(Boolean))
  );

  const priceNum = Number(p.price);
  const hasValidPrice = Number.isFinite(priceNum) && priceNum > 0;
  const stockNum = p.stock !== undefined && p.stock !== null ? Number(p.stock) : 1;
  const inStock = Number.isFinite(stockNum) ? stockNum > 0 : true;

  const schema: Record<string, any> = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    '@id': `${canonicalUrl}#product`,
    name,
    description,
    sku: String(p.id || ''),
    url: canonicalUrl,
    brand: {
      '@type': 'Brand',
      name: resolveProductBrand(p),
    },
  };

  if (uniqueImages.length > 0) {
    schema.image = uniqueImages;
  }

  if (p.category) {
    schema.category = String(p.category);
  }

  if (hasValidPrice) {
    const shippingDetails: Record<string, any> = {
      '@type': 'OfferShippingDetails',
      deliveryTime: {
        '@type': 'ShippingDeliveryTime',
        handlingTime: {
          '@type': 'QuantitativeValue',
          minValue: 1,
          maxValue: 3,
          unitCode: 'DAY',
        },
        transitTime: {
          '@type': 'QuantitativeValue',
          minValue: 7,
          maxValue: 15,
          unitCode: 'DAY',
        },
      },
    };
    if (priceNum > 50) {
      shippingDetails.shippingRate = {
        '@type': 'MonetaryAmount',
        value: '0.00',
        currency: 'USD',
      };
    }

    schema.offers = {
      '@type': 'Offer',
      url: canonicalUrl,
      priceCurrency: 'USD',
      price: priceNum.toFixed(2),
      itemCondition: 'https://schema.org/NewCondition',
      availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      seller: {
        '@type': 'Organization',
        '@id': `${CANONICAL_ORIGIN}/#store`,
        name: 'DBUY Store',
      },
      shippingDetails,
    };
  }

  // Strictly emit aggregateRating / review ONLY when >= 1 real review is stored or imported
  const realReviews = Array.isArray(options?.reviews)
    ? options!.reviews.filter((r) => r && Number(r.rating) >= 1 && Number(r.rating) <= 5 && String(r.comment || '').trim().length > 0)
    : [];

  if (realReviews.length >= 1) {
    const avg = Math.round((realReviews.reduce((sum, r) => sum + Number(r.rating), 0) / realReviews.length) * 10) / 10;
    schema.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: avg,
      reviewCount: realReviews.length,
      bestRating: 5,
      worstRating: 1,
    };
    schema.review = realReviews.slice(0, 10).map((r) => {
      const datePublished = toIsoDate(r.datePublished);
      return {
        '@type': 'Review',
        author: {
          '@type': 'Person',
          name: String(r.authorName || 'Verified Buyer').trim() || 'Verified Buyer',
        },
        reviewRating: {
          '@type': 'Rating',
          ratingValue: Math.min(5, Math.max(1, Math.round(Number(r.rating)))),
          bestRating: 5,
          worstRating: 1,
        },
        reviewBody: stripHtmlAndCollapse(r.comment),
        ...(r.title ? { name: stripHtmlAndCollapse(r.title) } : {}),
        ...(datePublished ? { datePublished } : {}),
      };
    });
  } else if (
    options?.reviewSummary &&
    Number(options.reviewSummary.count) >= 1 &&
    Number(options.reviewSummary.averageRating) > 0 &&
    Number(options.reviewSummary.averageRating) <= 5
  ) {
    schema.aggregateRating = {
      '@type': 'AggregateRating',
      ratingValue: Math.round(Number(options.reviewSummary.averageRating) * 10) / 10,
      reviewCount: Math.round(Number(options.reviewSummary.count)),
      bestRating: 5,
      worstRating: 1,
    };
  } else {
    const storedCount = Number(p.reviewsCount ?? p.reviews_count ?? p.review_count ?? 0);
    const storedRating = Number(p.rating ?? 0);
    if (
      Number.isFinite(storedCount) &&
      storedCount >= 1 &&
      Number.isFinite(storedRating) &&
      storedRating > 0 &&
      storedRating <= 5
    ) {
      schema.aggregateRating = {
        '@type': 'AggregateRating',
        ratingValue: Math.round(storedRating * 10) / 10,
        reviewCount: Math.round(storedCount),
        bestRating: 5,
        worstRating: 1,
      };
    }
  }

  return schema;
}

export interface PageMetaSpec {
  title: string;
  description: string;
  canonicalUrl: string;
  robots: string;
  ogType: 'website' | 'product';
  image?: string;
}

export const STATIC_PAGE_SEO: Record<string, {
  canonicalPath: string;
  titleEn: string;
  titleKa: string;
  descEn: string;
  descKa: string;
  indexable: boolean;
}> = {
  home: {
    canonicalPath: '/',
    titleEn: 'DBUY Store – Curated Tech, Gaming, Audio & Everyday Essentials',
    titleKa: 'DBUY Store – ტექნიკა, გეიმინგი, აუდიო და ყოველდღიური ნივთები',
    descEn: 'Shop curated electronics, gaming gear, smart home devices, studio audio, and wellness essentials at DBUY Store with tracked worldwide shipping.',
    descKa: 'შეიძინეთ რჩეული ელექტრონიკა, გეიმინგ პერიფერია, სმარტ სახლის მოწყობილობები და ველნეს პროდუქტები DBUY Store-ში თრექინგით მიწოდებით.',
    indexable: true,
  },
  about: {
    canonicalPath: '/about',
    titleEn: 'About Us | DBUY Store',
    titleKa: 'ჩვენ შესახებ | DBUY Store',
    descEn: 'Learn about DBUY Store, our global fulfillment network, verified product quality standards, and dedicated customer support.',
    descKa: 'გაიგეთ მეტი DBUY Store-ის, ჩვენი გლობალური ლოგისტიკის, ხარისხის კონტროლისა და მომხმარებელთა მხარდაჭერის შესახებ.',
    indexable: true,
  },
  contact: {
    canonicalPath: '/contact',
    titleEn: 'Contact Support | DBUY Store',
    titleKa: 'დაგვიკავშირდით | DBUY Store',
    descEn: 'Get in touch with DBUY Store customer support for order tracking, product questions, returns, and assistance.',
    descKa: 'დაუკავშირდით DBUY Store-ის მხარდაჭერის გუნდს შეკვეთების თრექინგის, პროდუქტებისა და დაბრუნების საკითხებზე.',
    indexable: true,
  },
  terms: {
    canonicalPath: '/terms',
    titleEn: 'Terms and Conditions | DBUY Store',
    titleKa: 'წესები და პირობები | DBUY Store',
    descEn: 'Read the Terms and Conditions governing purchases, payments, shipping, and use of DBUY Store.',
    descKa: 'გაეცანით DBUY Store-ის გამოყენების წესებს, შეძენის, გადახდისა და მიწოდების პირობებს.',
    indexable: true,
  },
  'terms-and-conditions': {
    canonicalPath: '/terms',
    titleEn: 'Terms and Conditions | DBUY Store',
    titleKa: 'წესები და პირობები | DBUY Store',
    descEn: 'Read the Terms and Conditions governing purchases, payments, shipping, and use of DBUY Store.',
    descKa: 'გაეცანით DBUY Store-ის გამოყენების წესებს, შეძენის, გადახდისა და მიწოდების პირობებს.',
    indexable: true,
  },
  'refund-policy': {
    canonicalPath: '/refund-policy',
    titleEn: 'Refund & Return Policy | DBUY Store',
    titleKa: 'დაბრუნების და ანაზღაურების პოლიტიკა | DBUY Store',
    descEn: 'Review DBUY Store return eligibility, 7-day replacement coverage, and refund processing timelines.',
    descKa: 'გაეცანით DBUY Store-ში პროდუქტის დაბრუნების, 7-დღიანი ჩანაცვლებისა და თანხის ანაზღაურების პირობებს.',
    indexable: true,
  },
  returns: {
    canonicalPath: '/refund-policy',
    titleEn: 'Refund & Return Policy | DBUY Store',
    titleKa: 'დაბრუნების და ანაზღაურების პოლიტიკა | DBUY Store',
    descEn: 'Review DBUY Store return eligibility, 7-day replacement coverage, and refund processing timelines.',
    descKa: 'გაეცანით DBUY Store-ში პროდუქტის დაბრუნების, 7-დღიანი ჩანაცვლებისა და თანხის ანაზღაურების პირობებს.',
    indexable: true,
  },
  'shipping-policy': {
    canonicalPath: '/shipping-policy',
    titleEn: 'Shipping Policy & Delivery Times | DBUY Store',
    titleKa: 'მიწოდების პოლიტიკა და ვადები | DBUY Store',
    descEn: 'Check worldwide shipping times, order dispatch windows, tracking availability, and free shipping thresholds at DBUY Store.',
    descKa: 'იხილეთ საერთაშორისო მიწოდების ვადები, შეკვეთის გაგზავნის წესები და თრექინგის დეტალები DBUY Store-ში.',
    indexable: true,
  },
  shipping: {
    canonicalPath: '/shipping-policy',
    titleEn: 'Shipping Policy & Delivery Times | DBUY Store',
    titleKa: 'მიწოდების პოლიტიკა და ვადები | DBUY Store',
    descEn: 'Check worldwide shipping times, order dispatch windows, tracking availability, and free shipping thresholds at DBUY Store.',
    descKa: 'იხილეთ საერთაშორისო მიწოდების ვადები, შეკვეთის გაგზავნის წესები და თრექინგის დეტალები DBUY Store-ში.',
    indexable: true,
  },
  'privacy-policy': {
    canonicalPath: '/privacy-policy',
    titleEn: 'Privacy Policy | DBUY Store',
    titleKa: 'კონფიდენციალურობის პოლიტიკა | DBUY Store',
    descEn: 'Understand how DBUY Store collects, secures, and uses your personal and order information.',
    descKa: 'გაეცანით როგორ იცავს და ამუშავებს DBUY Store თქვენს პერსონალურ და შეკვეთის მონაცემებს.',
    indexable: true,
  },
  privacy: {
    canonicalPath: '/privacy-policy',
    titleEn: 'Privacy Policy | DBUY Store',
    titleKa: 'კონფიდენციალურობის პოლიტიკა | DBUY Store',
    descEn: 'Understand how DBUY Store collects, secures, and uses your personal and order information.',
    descKa: 'გაეცანით როგორ იცავს და ამუშავებს DBUY Store თქვენს პერსონალურ და შეკვეთის მონაცემებს.',
    indexable: true,
  },
  guarantee: {
    canonicalPath: '/guarantee',
    titleEn: '7-Day Replacement Guarantee | DBUY Store',
    titleKa: '7-დღიანი ჩანაცვლების გარანტია | DBUY Store',
    descEn: 'Every order at DBUY Store is covered by our 7-day replacement or refund guarantee for damaged, defective, or incorrect items.',
    descKa: 'DBUY Store-ის ყველა შეკვეთა დაცულია 7-დღიანი ჩანაცვლების ან თანხის დაბრუნების გარანტიით.',
    indexable: true,
  },
  deliveries: {
    canonicalPath: '/deliveries',
    titleEn: 'Verified Customer Deliveries | DBUY Store',
    titleKa: 'ვერიფიცირებული მიწოდებები | DBUY Store',
    descEn: 'Browse real verified deliveries and fulfilled orders shipped by DBUY Store worldwide.',
    descKa: 'იხილეთ DBUY Store-ის მიერ მსოფლიოს მასშტაბით წარმატებით ჩაბარებული ვერიფიცირებული შეკვეთები.',
    indexable: true,
  },
  bio: {
    canonicalPath: '/bio',
    titleEn: 'Shop Featured Picks | DBUY Store',
    titleKa: 'რჩეული პროდუქტები | DBUY Store',
    descEn: 'Quick links to DBUY Store featured tech, audio, gaming, and everyday essentials.',
    descKa: 'სწრაფი წვდომა DBUY Store-ის რჩეულ ტექნიკასა და ყოველდღიურ აქსესუარებზე.',
    indexable: true,
  },
  'my-orders': {
    canonicalPath: '/my-orders',
    titleEn: 'My Orders | DBUY Store',
    titleKa: 'ჩემი შეკვეთები | DBUY Store',
    descEn: 'Track and review your placed orders at DBUY Store.',
    descKa: 'თვალყური ადევნეთ თქვენს შეკვეთებს DBUY Store-ში.',
    indexable: false,
  },
  checkout: {
    canonicalPath: '/checkout',
    titleEn: 'Checkout | DBUY Store',
    titleKa: 'შეკვეთის გაფორმება | DBUY Store',
    descEn: 'Complete your order securely at DBUY Store.',
    descKa: 'უსაფრთხო გადახდა და შეკვეთის გაფორმება DBUY Store-ში.',
    indexable: false,
  },
  admin: {
    canonicalPath: '/admin',
    titleEn: 'Admin Portal | DBUY Store',
    titleKa: 'ადმინ პანელი | DBUY Store',
    descEn: 'DBUY Store administration.',
    descKa: 'DBUY Store ადმინისტრირება.',
    indexable: false,
  },
  'auth-callback': {
    canonicalPath: '/auth/callback',
    titleEn: 'Account Sign-In | DBUY Store',
    titleKa: 'ავტორიზაცია | DBUY Store',
    descEn: 'Completing sign-in for DBUY Store.',
    descKa: 'ავტორიზაციის დასრულება DBUY Store-ში.',
    indexable: false,
  },
  campaigns: {
    canonicalPath: '/campaigns',
    titleEn: 'Ad Campaigns | DBUY Store',
    titleKa: 'სარეკლამო კამპანიები | DBUY Store',
    descEn: 'Campaign gallery for DBUY Store.',
    descKa: 'DBUY Store კამპანიები.',
    indexable: false,
  },
};

export function getCategorySeoMeta(
  categoryIdOrSlug: string,
  language: string = 'en'
): {
  title: string;
  description: string;
  canonicalUrl: string;
  categoryName: string;
  categorySlug: string;
} {
  const isKa = language === 'ka';
  const slug = categoryIdToSlug(categoryIdOrSlug || 'all');
  const item = CATEGORIES_NAV_ITEMS.find(
    (c) =>
      c.slug.toLowerCase() === slug.toLowerCase() ||
      c.id.toLowerCase() === String(categoryIdOrSlug || '').toLowerCase()
  );

  const categoryName = item
    ? (isKa ? item.nameKa : item.name)
    : String(categoryIdOrSlug || 'All Categories');
  const catDesc = item
    ? (isKa ? item.descriptionKa : item.description)
    : (isKa
        ? 'დაათვალიერეთ რჩეული პროდუქტები DBUY Store-ში.'
        : 'Browse curated products at DBUY Store.');

  const canonicalPath =
    !slug || slug === 'all' || slug === 'explore-all'
      ? '/category/all'
      : `/category/${encodeURIComponent(slug)}`;

  const title = `${categoryName} | DBUY Store`;
  const description = truncateMetaText(
    isKa
      ? `${categoryName} — ${catDesc} DBUY Store.`
      : `Shop ${categoryName} at DBUY Store. ${catDesc}`,
    158
  );

  return {
    title,
    description,
    canonicalUrl: `${CANONICAL_ORIGIN}${canonicalPath}`,
    categoryName,
    categorySlug: slug,
  };
}
