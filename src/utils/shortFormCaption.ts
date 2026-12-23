import { Product } from '../types';

export type ShortFormPlatform = 'fb_reels' | 'yt_shorts' | 'tiktok';
export type CaptionVibe = 'bold' | 'playful' | 'luxury' | 'tech-drop';

export const UNIVERSAL_REELS_HASHTAGS = [
  '#ReelsDeals',
  '#ViralFinds',
  '#TrendingNow',
  '#FYP',
] as const;

export const MAX_SHORT_FORM_HASHTAGS = 6;
export const MIN_UNIVERSAL_TAG_SLOTS = UNIVERSAL_REELS_HASHTAGS.length;

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'for', 'with', 'without', 'in', 'on', 'of', 'to', 'by', 'at', 'from', 'into',
  'is', 'are', 'your', 'our', 'new', 'hot', 'best', 'top', 'all', 'one', 'fits', 'size', 'sizes', 'free', 'sale',
  'deal', 'deals', 'off', 'pcs', 'pc', 'pack', 'set', 'kit', 'pro', 'max', 'plus', 'mini', 'ultra', 'super',
  'large', 'small', 'medium', 'xl', 'xxl', 'xs', 's', 'm', 'l', 'men', 'mens', 'women', 'womens', 'unisex',
  'kids', 'baby', 'adult', 'gift', 'gifts', 'shipping', 'fast', 'winter', 'summer', 'spring', 'autumn', 'fall',
  'black', 'white', 'blue', 'red', 'pink', 'green', 'gray', 'grey', 'beige', 'brown', 'navy', 'gold', 'silver',
  'purple', 'yellow', 'orange', 'cream', 'khaki', 'dark', 'light', 'soft', 'warm', 'cold', 'cool', 'cute',
  'classic', 'modern', 'vintage', 'luxury', 'premium', 'high', 'quality', 'grade', 'style', 'stylish',
  'portable', 'adjustable', 'foldable', 'reusable', 'washable', 'durable', 'outdoor', 'indoor', 'home',
  'office', 'travel', 'car', 'usb', 'led', 'hd', '4k', '2024', '2025', '2026', 'item', 'product', 'essential',
  'essentials', 'featured', 'fashion', 'accessories', 'accessory', 'buy', 'shop', 'now', 'today', 'edition',
]);

const SPAMMY_OR_GENERIC_TAGS = new Set([
  'fyp', 'foryou', 'foryoupage', 'viral', 'viralfinds', 'viralpost', 'viralvideos', 'viralreels',
  'reels', 'reel', 'reelsdeals', 'reelsvideo', 'reelsinstagram', 'trending', 'trendingnow', 'trendingreels',
  'shorts', 'ytshorts', 'youtubeshorts', 'tiktok', 'tiktokmademebuyit', 'instagood', 'explore', 'explorepage',
  'follow', 'followme', 'followforfollow', 'f4f', 'like', 'likeforlike', 'like4like', 'l4l', 'love', 'photooftheday',
  'sale', 'deal', 'deals', 'discount', 'promo', 'shopping', 'shop', 'shopnow', 'buynow', 'musthave', 'musthaves',
  'dbuystore', 'dbuy', 'store', 'online', 'onlineshopping', 'gadgets', 'techfinds', 'luxuryessentials',
  'curatedliving', 'trackedshipping', 'everydayupgrade',
]);

function normalizeTagKey(tag: string): string {
  return tag.replace(/^#+/, '').replace(/[^a-z0-9]/gi, '').toLowerCase();
}

function toCamelTag(words: string[]): string {
  const joined = words
    .map((w) => w.replace(/[^a-z0-9]/gi, ''))
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join('');
  if (!joined || joined.length < 3 || joined.length > 28) return '';
  return `#${joined}`;
}

export function deriveProductSpecificHashtags(
  productTitle?: string,
  category?: string,
  maxTags = 2
): string[] {
  if (maxTags <= 0) return [];
  const results: string[] = [];
  const seen = new Set<string>();

  const pushTag = (raw: string) => {
    const clean = raw.trim();
    if (!clean.startsWith('#')) return;
    const key = normalizeTagKey(clean);
    if (!key || key.length < 3 || seen.has(key) || SPAMMY_OR_GENERIC_TAGS.has(key)) return;
    seen.add(key);
    results.push(clean);
  };

  // Extract clean alphanumeric descriptor words from title
  const rawWords = String(productTitle || '')
    .replace(/['’]/g, '')
    .split(/[^A-Za-z0-9]+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2 && !/^\d+$/.test(w));

  const meaningful = rawWords.filter((w) => !STOP_WORDS.has(w.toLowerCase()));

  if (meaningful.length >= 2) {
    // Prefer up to 3 core product words (e.g. "Satin Lined Beanie" -> #SatinLinedBeanie)
    const slice = meaningful.length <= 3 ? meaningful : meaningful.slice(0, 3);
    const primary = toCamelTag(slice);
    if (primary) {
      pushTag(primary);
    } else if (slice.length > 2) {
      pushTag(toCamelTag(slice.slice(-2)));
    }
  } else if (meaningful.length === 1) {
    pushTag(toCamelTag(meaningful));
  }

  // Optional 2nd tag from category if room remains and it's specific enough
  if (results.length < maxTags && category) {
    const catWords = String(category)
      .split(/[^A-Za-z0-9]+/)
      .filter((w) => w.length >= 3 && !/^\d+$/.test(w));
    if (catWords.length > 0 && catWords.length <= 2) {
      const catTag = toCamelTag(catWords);
      const catKey = normalizeTagKey(catTag);
      const primaryKey = results[0] ? normalizeTagKey(results[0]) : '';
      if (catTag && (!primaryKey || (!primaryKey.includes(catKey) && !catKey.includes(primaryKey)))) {
        pushTag(catTag);
      }
    }
  }

  return results.slice(0, maxTags);
}

function isRelevantExistingTag(tag: string, productTitle?: string): boolean {
  const key = normalizeTagKey(tag);
  if (!key || key.length < 4 || key.length > 28) return false;
  if (SPAMMY_OR_GENERIC_TAGS.has(key)) return false;

  const titleWords = String(productTitle || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));

  if (titleWords.length === 0) return false;
  return titleWords.some((w) => key.includes(w) || (w.length >= 5 && key.includes(w.slice(0, 5))));
}

/**
 * Builds a deduplicated, spam-free hashtag line for Reels / Shorts / Vertical Video.
 * Always includes the universal discovery tags (#ReelsDeals #ViralFinds #TrendingNow #FYP),
 * includes #Shorts for YouTube Shorts, and appends up to 1-2 relevant product-specific tags
 * while strictly capping total count to 4-6 hashtags.
 */
export function buildShortFormHashtags(options: {
  platform?: ShortFormPlatform;
  productTitle?: string;
  category?: string;
  existingTags?: string[];
  maxTotal?: number;
}): string[] {
  const platform = options.platform || 'fb_reels';
  const maxTotal = Math.max(
    4,
    Math.min(MAX_SHORT_FORM_HASHTAGS, options.maxTotal ?? MAX_SHORT_FORM_HASHTAGS)
  );

  const universalTags: string[] =
    platform === 'yt_shorts'
      ? ['#Shorts', ...UNIVERSAL_REELS_HASHTAGS]
      : [...UNIVERSAL_REELS_HASHTAGS];

  const remainingSlots = Math.max(0, maxTotal - universalTags.length);
  const productTags: string[] = [];
  const seen = new Set<string>(universalTags.map(normalizeTagKey));

  const tryAddProductTag = (raw: string) => {
    if (productTags.length >= remainingSlots) return;
    const clean = raw.trim().replace(/[.,;:!?]+$/g, '');
    if (!clean.startsWith('#')) return;
    const key = normalizeTagKey(clean);
    if (!key || seen.has(key) || SPAMMY_OR_GENERIC_TAGS.has(key)) return;
    seen.add(key);
    productTags.push(clean);
  };

  if (remainingSlots > 0 && Array.isArray(options.existingTags)) {
    for (const tag of options.existingTags) {
      if (isRelevantExistingTag(tag, options.productTitle)) {
        tryAddProductTag(tag);
      }
      if (productTags.length >= remainingSlots) break;
    }
  }

  if (productTags.length < remainingSlots) {
    const derived = deriveProductSpecificHashtags(
      options.productTitle,
      options.category,
      remainingSlots
    );
    for (const tag of derived) {
      tryAddProductTag(tag);
      if (productTags.length >= remainingSlots) break;
    }
  }

  // Place relevant product-specific tags first (up to 1-2), then universal discovery tags.
  return [...productTags, ...universalTags].slice(0, maxTotal);
}

/**
 * Strips any bloated hashtag blocks from an AI-generated or existing short-form caption
 * and appends a clean, deduplicated universal discovery hashtag line (4-6 tags max).
 */
export function normalizeShortFormCaption(
  rawCaption: string,
  options: {
    platform?: ShortFormPlatform;
    productTitle?: string;
    category?: string;
  }
): string {
  const input = String(rawCaption || '')
    .replace(/\r\n/g, '\n')
    .trim();
  if (!input) return '';

  const foundTags: string[] = [];
  const tagRegex = /#[A-Za-z][A-Za-z0-9_]{1,30}/g;

  const lines = input
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const bodyLines: string[] = [];
  for (const line of lines) {
    const matches = line.match(tagRegex) || [];
    if (matches.length > 0) {
      foundTags.push(...matches);
      // Drop pure hashtag lines; strip inline hashtag clusters from content lines
      const withoutTags = line.replace(tagRegex, '').replace(/\s{2,}/g, ' ').trim();
      if (withoutTags && !/^[,;|•·\-–—]+$/.test(withoutTags)) {
        bodyLines.push(withoutTags);
      }
    } else {
      bodyLines.push(line);
    }
  }

  const finalTags = buildShortFormHashtags({
    platform: options.platform,
    productTitle: options.productTitle,
    category: options.category,
    existingTags: foundTags,
  });

  const cleanBody = bodyLines.slice(0, 2).join('\n').trim();
  if (!cleanBody) {
    return finalTags.join(' ');
  }
  return `${cleanBody}\n${finalTags.join(' ')}`;
}

function formatCompactUsd(value: number): string {
  const rounded = Math.round((Number(value) || 0) * 100) / 100;
  return Number.isInteger(rounded) ? `$${rounded}` : `$${rounded.toFixed(2)}`;
}

export function buildShortFormPriceSnippet(
  product: Product,
  offerOrNotes?: string,
  isKa = false
): string {
  const price = Math.max(0, Number(product.price) || 0);
  const orig = Number(
    product.origPrice ??
      product.originalPrice ??
      (product as any).original_price ??
      0
  );
  const note = String(offerOrNotes || '').trim();

  let base = '';
  if (price > 0) {
    const priceStr = formatCompactUsd(price);
    if (orig > price) {
      const pct = Math.max(1, Math.round(((orig - price) / orig) * 100));
      base = pct >= 5
        ? (isKa ? `${priceStr} (-${pct}%)` : `${priceStr} (${pct}% OFF)`)
        : `${priceStr}`;
    } else {
      base = priceStr;
    }
  }

  if (note && base) {
    const cleanNote = note.length > 48 ? `${note.slice(0, 45).trim()}…` : note;
    return `${base} • ${cleanNote}`;
  }
  if (note) {
    return note.length > 56 ? `${note.slice(0, 53).trim()}…` : note;
  }
  return base;
}

function shortenTitleForReel(rawTitle?: string, maxLen = 46): string {
  const clean = String(rawTitle || 'Featured Find')
    .replace(/\s+/g, ' ')
    .trim();
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(' ');
  return (lastSpace > 22 ? sliced.slice(0, lastSpace) : sliced).replace(/[,;\-–—|]+$/, '').trim();
}

export interface CompactReelsCaptionOptions {
  platform?: ShortFormPlatform;
  offerOrNotes?: string;
  vibe?: CaptionVibe;
  variantIndex?: number;
  isKa?: boolean;
  includeDirectLink?: boolean;
}

/**
 * Generates a compact, ready-to-post 3-line caption for Reels / Shorts / Vertical Video:
 * - Line 1: Hook + emoji + short product title + price/offer
 * - Line 2: Clean CTA + clean link (or bio cue for TikTok unless direct link enabled)
 * - Line 3: Deduplicated universal discovery hashtags + 1-2 relevant product-specific tags (4-6 max)
 */
export function buildCompactReelsCaption(
  product: Product,
  options: CompactReelsCaptionOptions = {}
): string {
  const platform: ShortFormPlatform = options.platform || 'fb_reels';
  const vibe: CaptionVibe = options.vibe || 'bold';
  const variant = Math.abs(Math.floor(options.variantIndex || 0));
  const isKa = Boolean(options.isKa);

  const rawTitle = (isKa ? product.titleKa || product.title : product.title) || 'Featured Find';
  const shortTitle = shortenTitleForReel(rawTitle);
  const priceSnippet = buildShortFormPriceSnippet(product, options.offerOrNotes, isKa);
  const suffix = priceSnippet ? ` • ${priceSnippet}` : '';

  const hooksEn: Record<CaptionVibe, string[]> = {
    bold: [
      `Stop scrolling — ${shortTitle} 🔥${suffix}`,
      `You need to see this ${shortTitle} 🔥${suffix}`,
      `This ${shortTitle} is flying off the shelf 🔥${suffix}`,
    ],
    playful: [
      `Wait till you try this ${shortTitle} ✨${suffix}`,
      `Found my new obsession: ${shortTitle} 😍${suffix}`,
      `Little upgrade, huge win: ${shortTitle} ✨${suffix}`,
    ],
    luxury: [
      `Effortless pick: ${shortTitle} ✦${suffix}`,
      `Quietly elevated — ${shortTitle} ✦${suffix}`,
      `Your daily staple, upgraded: ${shortTitle} ✦${suffix}`,
    ],
    'tech-drop': [
      `Just dropped: ${shortTitle} ⚡${suffix}`,
      `Fresh drop alert — ${shortTitle} ⚡${suffix}`,
      `Upgrade unlocked: ${shortTitle} ⚡${suffix}`,
    ],
  };

  const hooksKa: Record<CaptionVibe, string[]> = {
    bold: [
      `არ გამოტოვოთ — ${shortTitle} 🔥${suffix}`,
      `ნახეთ ეს ${shortTitle} 🔥${suffix}`,
    ],
    playful: [
      `ახალი ფავორიტი: ${shortTitle} ✨${suffix}`,
      `ეს ${shortTitle} ნამდვილად გაგაოცებთ ✨${suffix}`,
    ],
    luxury: [
      `დახვეწილი არჩევანი: ${shortTitle} ✦${suffix}`,
      `პრემიუმ სტილი — ${shortTitle} ✦${suffix}`,
    ],
    'tech-drop': [
      `ახალი დროპი: ${shortTitle} ⚡${suffix}`,
      `განახლება: ${shortTitle} ⚡${suffix}`,
    ],
  };

  const pool = isKa ? hooksKa[vibe] : hooksEn[vibe];
  const line1 = pool[variant % pool.length];

  const productUrl =
    platform === 'yt_shorts'
      ? `https://www.dbuystore.com/product/${product.id}`
      : `https://www.dbuystore.com/b/${product.id}`;

  let line2: string;
  if (platform === 'tiktok' && !options.includeDirectLink) {
    line2 = isKa
      ? `👉 ლინკი ბიოშია — მოასწარით შეკვეთა`
      : `👉 Link in bio — grab yours before it's gone`;
  } else if (platform === 'yt_shorts') {
    line2 = isKa ? `👉 შეიძინეთ: ${productUrl}` : `👉 Get yours: ${productUrl}`;
  } else {
    line2 = isKa ? `👉 შეუკვეთეთ: ${productUrl}` : `👉 Shop now: ${productUrl}`;
  }

  const hashtags = buildShortFormHashtags({
    platform,
    productTitle: product.title || rawTitle,
    category: product.category,
  });
  const line3 = hashtags.join(' ');

  return `${line1}\n${line2}\n${line3}`;
}
