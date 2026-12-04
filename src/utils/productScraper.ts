/**
 * Multi-Platform Product Scraper and Pre-Parser Engine
 * Supports Amazon (untouched), eBay, Alibaba, AliExpress, and Temu
 * with high-resolution original image normalization, USD price normalization,
 * HTML sanitization (stripping style/svg/base64/unrelated scripts),
 * and structured English attribute extraction.
 */

import type { ExtractedProductReview, ProductVariant } from '../types';
import { parseAmazonVariantsFromHtml } from './variantUtils';

export type ImporterPlatform = 'amazon' | 'ebay' | 'alibaba' | 'aliexpress' | 'temu';

export interface ScrapedProductData {
  title: string;
  category: string;
  price: number;
  origPrice?: number;
  currency?: string;
  description: string;
  features: string[];
  images: string[];
  specs?: string[];
  rawAttributes?: Record<string, string>;
  compactContext?: string;
  reviewSectionHtml?: string;
  sourceUrl?: string;
  supplierPrice?: number;
  marketplace: ImporterPlatform | 'unknown';
  reviews?: ExtractedProductReview[];
  amazonRating?: number;
  amazonReviewsCount?: number;
  variants?: ProductVariant[];
}

export function cleanHtmlText(str: string): string {
  if (!str) return '';
  return str
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, ' ')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Normalizes Amazon image URLs to full high-resolution (1500px+)
 * by stripping crop and sizing modifiers: \._[A-Z0-9_,]+_\.
 */
export function normalizeAmazonImageUrl(url: string): string {
  if (!url || typeof url !== 'string') return '';
  let clean = url.trim();
  // Strip size/crop modifiers e.g. ._AC_SL1500_.jpg -> .jpg
  clean = clean.replace(/\._[A-Z0-9_,]+_\./g, '.');
  clean = clean.replace(/\._[A-Z0-9_,]+_$/g, '');
  // Ignore transparent pixels or icons
  if (clean.includes('transparent-pixel') || clean.includes('icon') || clean.includes('pixel')) {
    return '';
  }
  return clean;
}

/**
 * Upgrades eBay image URLs to maximum resolution (/s-l1600.jpg or /s-l1200.jpg)
 * and normalizes size modifiers (e.g. /s-l64.jpg, /s-l300.jpg, /s-l500.jpg, $_57.JPG)
 * while filtering out placeholders, 1x2 GIFs, SVGs, and UI icons.
 */
export function normalizeEbayImageUrl(rawUrl: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  let url = rawUrl.trim();

  // Strip enclosing quotes, whitespace, or escape backslashes
  url = url.replace(/^["'\s\\]+|["'\s\\]+$/g, '');
  url = url.replace(/\\u002F/gi, '/');
  url = url.replace(/\\/g, '');
  url = url.replace(/&amp;/g, '&');
  url = url.replace(/&#x2F;/gi, '/');
  url = url.replace(/&#47;/g, '/');

  // Handle protocol-relative URLs
  if (url.startsWith('//')) {
    url = 'https:' + url;
  }

  // Must be a valid HTTP or HTTPS URL
  if (!/^https?:\/\//i.test(url)) {
    return '';
  }

  const lower = url.toLowerCase();

  // Filter out placeholder, tiny thumbnail, base64, SVG, and UI icons
  if (
    lower.startsWith('data:') ||
    lower.includes('blank.gif') ||
    lower.includes('s_1x2.gif') ||
    lower.includes('s_1x1.gif') ||
    lower.includes('transparent') ||
    lower.includes('placeholder') ||
    lower.includes('spinner') ||
    lower.includes('/icon') ||
    lower.includes('icon-') ||
    lower.includes('-icon') ||
    lower.includes('avatar') ||
    lower.includes('ebaystatic.com/cr/') || // internal eBay UI assets/sprites
    lower.includes('ebaystatic.com/pictures/') || // internal eBay UI assets
    lower.includes('badge') ||
    lower.includes('arrow') ||
    lower.includes('charity') ||
    lower.endsWith('.svg') ||
    lower.includes('.svg?')
  ) {
    return '';
  }

  // Upgrade eBay image assets (i.ebayimg.com, ir.ebaystatic.com)
  if (lower.includes('i.ebayimg.com') || lower.includes('ir.ebaystatic.com')) {
    // 1. Remove thumbnail subfolder if present: /thumbs/images/ -> /images/
    url = url.replace(/\/thumbs\/images\//i, '/images/');

    // 2. Preserve s-l1200.jpg if explicitly 1200, otherwise upgrade smaller sizing modifiers to /s-l1600.jpg
    if (/\/s-l1200\.(?:jpg|jpeg|png|webp)/i.test(url)) {
      url = url.replace(/\/s-l1200\.(?:jpg|jpeg|png|webp)/i, '/s-l1200.jpg');
    } else {
      url = url.replace(/\/s-l\d+\.(?:jpg|jpeg|png|webp)/i, '/s-l1600.jpg');
    }

    // 3. Upgrade legacy size modifiers like /$_57.JPG, /$_12.JPG, /$_1.JPG to /s-l1600.jpg
    url = url.replace(/\/\$_[0-9]+(?:\.[a-zA-Z]+)?(?:\?[^"'\s]*)?$/i, '/s-l1600.jpg');
    url = url.replace(/\/\$_[0-9]+(?:\.[a-zA-Z]+)?\b/i, '/s-l1600.jpg');

    // 4. Strip trailing query parameters if set_id is attached to s-l1600/s-l1200.jpg for clean URL
    if (url.includes('/s-l1600.jpg') || url.includes('/s-l1200.jpg')) {
      url = url.split('?')[0];
    }

    return url;
  }

  return url;
}

/**
 * Detects the most appropriate store category from title and specs
 */
export function inferStoreCategory(text: string): string {
  const lower = text.toLowerCase();
  if (/\b(headphone|earphone|earbuds|airpods|speaker|soundbar|audio|microphone|dac|amp)\b/.test(lower)) {
    return 'audio';
  }
  if (/\b(game|gaming|controller|playstation|ps5|xbox|nintendo|switch|arcade|joystick|rgb mouse|mechanical keyboard)\b/.test(lower)) {
    return 'gaming';
  }
  if (/\b(bottle|tumbler|mug|cup|flask|thermos|hydration|shaker|drinkware)\b/.test(lower)) {
    return 'drinkware';
  }
  if (/\b(watch|smartwatch|fitness tracker|band|wearable|garmin|fitbit|whoop)\b/.test(lower)) {
    return 'wearables';
  }
  if (/\b(fitness|dumbbell|weight|resistance band|yoga|gym|workout|exercise|massage gun|roller)\b/.test(lower)) {
    return 'fitness';
  }
  if (/\b(security|camera|doorbell|cctv|lock|alarm|surveillance|sensor)\b/.test(lower)) {
    return 'security';
  }
  if (/\b(wallet|bag|backpack|knife|multitool|flashlight|edc|keychain|organizer)\b/.test(lower)) {
    return 'everyday';
  }
  if (/\b(case|cover|strap|mount|holder|cable|charger|adapter|stand|dock)\b/.test(lower)) {
    return 'accessories';
  }
  return 'tech';
}

export function extractSourceUrlFromHtml(
  html: string,
  fallbackUrl: string = '',
  marketplace?: ImporterPlatform | 'unknown'
): string {
  const cleanFallback = (fallbackUrl || '').trim();
  if (cleanFallback && /^https?:\/\//i.test(cleanFallback)) {
    return cleanFallback;
  }

  if (!html || typeof html !== 'string') {
    return cleanFallback;
  }

  const normalizeCandidate = (raw: string): string => {
    if (!raw) return '';
    let u = raw
      .trim()
      .replace(/&amp;/g, '&')
      .replace(/\\u002F/gi, '/')
      .replace(/\\/g, '');
    if (u.startsWith('//')) u = `https:${u}`;
    if (!/^https?:\/\//i.test(u)) return '';
    return u;
  };

  // 1. <link rel="canonical" href="..."> (supports either attribute order)
  const canonicalMatch =
    html.match(/<link[^>]*rel=["']canonical["'][^>]*href=["']([^"']+)["']/i) ||
    html.match(/<link[^>]*href=["']([^"']+)["'][^>]*rel=["']canonical["']/i);
  if (canonicalMatch?.[1]) {
    const u = normalizeCandidate(canonicalMatch[1]);
    if (u) {
      if (marketplace === 'amazon' || /amazon\./i.test(u)) {
        const asinFromCanonical = u.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/i)?.[1];
        if (asinFromCanonical) {
          const hostMatch = u.match(/^(https?:\/\/[^/]+)/i);
          return `${hostMatch ? hostMatch[1] : 'https://www.amazon.com'}/dp/${asinFromCanonical.toUpperCase()}`;
        }
      }
      return u;
    }
  }

  // 2. <meta property="og:url" content="..."> (supports either attribute order)
  const ogUrlMatch =
    html.match(/<meta[^>]*property=["']og:url["'][^>]*content=["']([^"']+)["']/i) ||
    html.match(/<meta[^>]*content=["']([^"']+)["'][^>]*property=["']og:url["']/i);
  if (ogUrlMatch?.[1]) {
    const u = normalizeCandidate(ogUrlMatch[1]);
    if (u) return u;
  }

  // 3. JSON-LD Product "url"
  const ldUrlMatch = html.match(/"@type"\s*:\s*"Product"[\s\S]{0,1500}?"url"\s*:\s*"(https?:[^"]+)"/i);
  if (ldUrlMatch?.[1]) {
    const u = normalizeCandidate(ldUrlMatch[1]);
    if (u) return u;
  }

  // 4. Amazon ASIN fallback (from hidden inputs, JS state, data-asin, or /dp/ links)
  const isLikelyAmazon =
    marketplace === 'amazon' ||
    /amazon\.(com|co\.uk|de|fr|ca|it|es|co\.jp|in)/i.test(html) ||
    html.includes('id="productTitle"') ||
    html.includes('id="ASIN"');

  if (isLikelyAmazon) {
    const asinPatterns = [
      /<input[^>]*id=["']ASIN["'][^>]*value=["']([A-Z0-9]{10})["']/i,
      /<input[^>]*name=["']ASIN["'][^>]*value=["']([A-Z0-9]{10})["']/i,
      /"currentAsin"\s*:\s*"([A-Z0-9]{10})"/i,
      /"asin"\s*:\s*"([A-Z0-9]{10})"/i,
      /data-asin=["']([A-Z0-9]{10})["']/i,
      /https?:\/\/(?:www\.)?amazon\.[a-z.]+\/[^\s"'<>]*\/dp\/([A-Z0-9]{10})/i,
      /\/dp\/([A-Z0-9]{10})(?:[/?#"']|$)/i,
    ];
    for (const pat of asinPatterns) {
      const m = html.match(pat);
      if (m?.[1] && /^[A-Z0-9]{10}$/i.test(m[1])) {
        return `https://www.amazon.com/dp/${m[1].toUpperCase()}`;
      }
    }
  }

  return cleanFallback;
}

/**
 * Specialised Parser for Amazon Products
 */
export function parseAmazonProductHtml(html: string, sourceUrl: string = ''): ScrapedProductData {
  const resolvedSourceUrl = extractSourceUrlFromHtml(html, sourceUrl, 'amazon');
  // 1. Title Extraction
  let title = '';
  const titleMatch = html.match(/id=["']productTitle["'][^>]*>([\s\S]*?)<\/span>/i) ||
                     html.match(/<meta\s+name=["']title["']\s+content=["']([^"']*)["']/i) ||
                     html.match(/<meta\s+property=["']og:title["']\s+content=["']([^"']*)["']/i) ||
                     html.match(/<title>([\s\S]*?)<\/title>/i);
  if (titleMatch) {
    title = cleanHtmlText(titleMatch[1]);
    title = title
      .replace(/^Amazon\.com\s*:\s*/i, '')
      .replace(/^Amazon\.com\s*-\s*/i, '')
      .replace(/\s*:\s*Electronics$/i, '')
      .replace(/\s*:\s*Home & Kitchen$/i, '')
      .replace(/\s*:\s*Sports & Outdoors$/i, '')
      .trim();
  }

  // 2. Price Extraction
  let price = 0;
  let origPrice: number | undefined = undefined;

  // Primary price
  const pricePatterns = [
    /class=["'][^"']*priceToPay[^"']*["'][^>]*>[\s\S]*?class=["']a-offscreen["'][^>]*>([\s\S]*?)<\/span>/i,
    /id=["']corePrice_feature_div["'][^>]*>[\s\S]*?class=["']a-offscreen["'][^>]*>([\s\S]*?)<\/span>/i,
    /id=["']corePriceDisplay_desktop_feature_div["'][^>]*>[\s\S]*?class=["']a-offscreen["'][^>]*>([\s\S]*?)<\/span>/i,
    /id=["']priceblock_ourprice["'][^>]*>([\s\S]*?)<\/span>/i,
    /id=["']priceblock_dealprice["'][^>]*>([\s\S]*?)<\/span>/i,
    /class=["']a-price aok-align-center[^"']*["'][^>]*>[\s\S]*?class=["']a-offscreen["'][^>]*>([\s\S]*?)<\/span>/i,
    /class=["']a-offscreen["'][^>]*>\s*\$([0-9,.]+)/i,
  ];

  for (const pattern of pricePatterns) {
    const match = html.match(pattern);
    if (match) {
      const rawPrice = (match[1] || match[0]).replace(/[^0-9.]/g, '');
      const parsed = parseFloat(rawPrice);
      if (parsed > 0) {
        price = parsed;
        break;
      }
    }
  }

  // Strikethrough / List Price
  const listPricePatterns = [
    /class=["'][^"']*basisPrice[^"']*["'][^>]*>[\s\S]*?class=["']a-offscreen["'][^>]*>([\s\S]*?)<\/span>/i,
    /class=["'][^"']*a-text-price[^"']*["'][^>]*>[\s\S]*?class=["']a-offscreen["'][^>]*>([\s\S]*?)<\/span>/i,
    /id=["']listPrice["'][^>]*>([\s\S]*?)<\/span>/i,
  ];
  for (const pattern of listPricePatterns) {
    const match = html.match(pattern);
    if (match) {
      const rawPrice = (match[1] || match[0]).replace(/[^0-9.]/g, '');
      const parsed = parseFloat(rawPrice);
      if (parsed > price) {
        origPrice = parsed;
        break;
      }
    }
  }

  // 3. High-Res Images Extraction
  const imageMap = new Map<string, string>();

  // A) Inline script 'colorImages': { 'initial': [...] }
  const scriptRegexes = [
    /'colorImages'\s*:\s*\{\s*'initial'\s*:\s*(\[[^\]]+\])/,
    /"colorImages"\s*:\s*\{\s*"initial"\s*:\s*(\[[^\]]+\])/,
  ];
  for (const reg of scriptRegexes) {
    const m = html.match(reg);
    if (m && m[1]) {
      try {
        const parsed = JSON.parse(m[1].replace(/'/g, '"'));
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            const rawUrl = item.hiRes || item.large || item.main?.[Object.keys(item.main || {})[0]];
            const norm = normalizeAmazonImageUrl(rawUrl);
            if (norm) imageMap.set(norm, norm);
          }
        }
      } catch (err) {
        // Fallback to regex inside match
        const hiMatches = m[1].matchAll(/["'](hiRes|large)["']\s*:\s*["'](https:[^"']+)["']/gi);
        for (const hm of hiMatches) {
          const norm = normalizeAmazonImageUrl(hm[2]);
          if (norm) imageMap.set(norm, norm);
        }
      }
    }
  }

  // B) Regex match all hiRes and large image properties across scripts
  const hiResGlobal = html.matchAll(/["'](?:hiRes|large)["']\s*:\s*["'](https:[^"']+)["']/gi);
  for (const m of hiResGlobal) {
    const norm = normalizeAmazonImageUrl(m[1]);
    if (norm) imageMap.set(norm, norm);
  }

  // C) Parse data-a-dynamic-image on #landingImage or #imgTagWrapperId img
  const dynamicImageMatches = html.matchAll(/data-a-dynamic-image=["']([^"']+)["']/gi);
  for (const m of dynamicImageMatches) {
    try {
      const unescaped = m[1].replace(/&quot;/g, '"');
      const parsed = JSON.parse(unescaped);
      for (const url of Object.keys(parsed)) {
        const norm = normalizeAmazonImageUrl(url);
        if (norm) imageMap.set(norm, norm);
      }
    } catch {}
  }

  // D) Regex fallback for direct amazon media images
  const mediaMatches = html.matchAll(/https:\/\/m\.media-amazon\.com\/images\/I\/[A-Za-z0-9%_-]+\.(?:_AC_[^"'\s]+\.)?jpg/gi);
  for (const m of mediaMatches) {
    const norm = normalizeAmazonImageUrl(m[0]);
    if (norm) imageMap.set(norm, norm);
  }

  const images = Array.from(imageMap.values()).slice(0, 10);

  // 4. Features extraction (#feature-bullets ul li span.a-list-item)
  const features: string[] = [];
  const bulletSection = html.match(/id=["']feature-bullets["'][^>]*>([\s\S]*?)<\/div>/i);
  if (bulletSection) {
    const liMatches = bulletSection[1].matchAll(/<span class=["']a-list-item["'][^>]*>([\s\S]*?)<\/span>/gi);
    for (const m of liMatches) {
      const text = cleanHtmlText(m[1]);
      if (
        text &&
        text.length > 5 &&
        !text.toLowerCase().includes('make sure this fits') &&
        !text.toLowerCase().includes('click here') &&
        !features.includes(text)
      ) {
        features.push(text);
      }
    }
  }

  // 5. Description Extraction
  let rawDesc = '';
  const descMatch = html.match(/id=["']productDescription["'][^>]*>([\s\S]*?)<\/div>/i);
  if (descMatch) {
    rawDesc = cleanHtmlText(descMatch[1]);
  }

  // Technical Specs extraction (#productDetails_techSpec_section_1 or #detailBullets_feature_div)
  const techSpecs: string[] = [];
  const techSection = html.match(/id=["']productDetails_techSpec_section_1["'][^>]*>([\s\S]*?)<\/table>/i) ||
                      html.match(/id=["']detailBullets_feature_div["'][^>]*>([\s\S]*?)<\/div>/i);
  if (techSection) {
    const rowMatches = techSection[1].matchAll(/<th[^>]*>([\s\S]*?)<\/th>\s*<td[^>]*>([\s\S]*?)<\/td>/gi);
    for (const rm of rowMatches) {
      const label = cleanHtmlText(rm[1]);
      const val = cleanHtmlText(rm[2]);
      if (label && val && label.length < 30 && val.length < 50) {
        techSpecs.push(`${label}: ${val}`);
      }
    }
  }

  // Combine into a clean, structured English description
  let finalDescription = rawDesc;
  if (!finalDescription && features.length > 0) {
    finalDescription = features.slice(0, 3).join('. ') + '.';
  }
  if (techSpecs.length > 0) {
    finalDescription += (finalDescription ? '\n\nKey Specifications:\n' : 'Key Specifications:\n') + techSpecs.slice(0, 6).join(' • ');
  }
  if (!finalDescription) {
    finalDescription = title ? `High-performance ${title} crafted for exceptional reliability, premium comfort, and modern convenience.` : 'Premium product engineered for peak performance and everyday utility.';
  }

  // Category inference
  const category = inferStoreCategory(title + ' ' + features.join(' ') + ' ' + finalDescription);

  const amazonReviews = finalizeExtractedReviews([
    ...extractAmazonReviews(html),
    ...extractJsonLdReviews(html),
  ]);

  const reviewSectionHtml = amazonReviews.length === 0 ? extractReviewSectionHtmlForAi(html) : undefined;
  const variants = parseAmazonVariantsFromHtml(html);
  const { amazonRating, amazonReviewsCount } = extractAmazonRatingSummaryFromHtml(html);

  return {
    title,
    category,
    price,
    supplierPrice: price > 0 ? price : undefined,
    origPrice: origPrice && origPrice > price ? origPrice : (price > 0 ? Math.round(price * 1.25 * 100) / 100 : undefined),
    description: finalDescription,
    features: features.slice(0, 4),
    images,
    sourceUrl: resolvedSourceUrl,
    marketplace: 'amazon',
    reviews: amazonReviews,
    ...(typeof amazonRating === 'number' ? { amazonRating } : {}),
    ...(typeof amazonReviewsCount === 'number' ? { amazonReviewsCount } : {}),
    ...(reviewSectionHtml ? { reviewSectionHtml } : {}),
    variants,
  };
}

/**
 * ============================================================================
 * SHARED SANITIZATION, CURRENCY & JSON EXTRACTION UTILITIES
 * ============================================================================
 */

const PRODUCT_SCRIPT_MARKERS = [
  'ld+json',
  'detaildata',
  'globaldata',
  'runparams',
  '_dida_config_',
  '_init_data_',
  '__aer_data__',
  '__init_data__',
  'rawdata',
  '__next_data__',
  '__initial_state__',
  '__initial_data__',
  'imagepathlist',
  'imagelist',
  'productbasicproperties',
  'pricecomponent',
  'specscomponent',
  'productpropcomponent',
  'productinfocomponent',
  'goodsname',
  'goodsproperty',
  'msku',
  'zoomimgurl',
  'maximageurl',
  'displayimgurl',
  'picturepanel',
  'medialist',
  'skulist',
  'skupricelist',
  'evaviewlist',
  'feedbackcomponent',
  'reviewlist',
  'goodsreview',
  'ratelist',
  'reviewinfo',
  'customerreview',
  'feedbacklist',
  'evaluationlist',
  '"reviews"',
];

/**
 * Strips <style>, <svg>, base64 strings, HTML comments, and unrelated scripts
 * from pasted 2MB–5MB HTML before pre-parsing or sending compact context to backend.
 */
export function sanitizeMarketplaceHtml(rawHtml: string, _platform?: ImporterPlatform): string {
  if (!rawHtml) return '';

  let cleaned = rawHtml
    // Remove <style> blocks
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    // Remove <svg> blocks
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ')
    // Remove <noscript> blocks
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, ' ')
    // Remove HTML comments
    .replace(/<!--[\s\S]*?-->/g, ' ')
    // Remove base64 data URIs
    .replace(/data:[a-zA-Z0-9/+.-]+;base64,[A-Za-z0-9+/=\r\n]+/gi, '');

  // Strip unrelated <script> tags while keeping JSON-LD and product state scripts
  cleaned = cleaned.replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (full, attrs: string, body: string) => {
    const lowerAttrs = (attrs || '').toLowerCase();
    const trimmedBody = (body || '').trim();

    if (!trimmedBody) return ' ';
    if (lowerAttrs.includes('application/ld+json')) return full;
    if (lowerAttrs.includes('id="__next_data__') || lowerAttrs.includes("id='__next_data__")) return full;

    const lowerBody = trimmedBody.toLowerCase();
    // Drop obvious tracking/analytics scripts
    if (
      lowerBody.includes('googletagmanager') ||
      lowerBody.includes('google-analytics') ||
      lowerBody.includes('fbq(') ||
      lowerBody.includes('clarity.ms') ||
      lowerBody.includes('sentry') ||
      lowerBody.includes('hotjar')
    ) {
      if (!PRODUCT_SCRIPT_MARKERS.some((m) => lowerBody.includes(m))) {
        return ' ';
      }
    }

    if (PRODUCT_SCRIPT_MARKERS.some((m) => lowerBody.includes(m))) {
      return full;
    }

    return ' ';
  });

  return cleaned;
}

/**
 * Normalizes a numeric price from various currencies into USD ($).
 */
export function convertToUsd(amount: number, currency?: string): number {
  if (!amount || !Number.isFinite(amount) || amount <= 0) return 0;
  const cur = (currency || 'USD').trim().toUpperCase();

  let rate = 1;
  if (cur === 'USD' || cur === 'US$' || cur === 'US $' || cur === '$') {
    rate = 1;
  } else if (cur === 'CNY' || cur === 'RMB' || cur === 'CN¥' || cur === '¥' || cur === '元') {
    rate = 0.14;
  } else if (cur === 'EUR' || cur === '€') {
    rate = 1.08;
  } else if (cur === 'GBP' || cur === '£') {
    rate = 1.27;
  } else if (cur === 'CAD' || cur === 'CA$' || cur === 'C$') {
    rate = 0.73;
  } else if (cur === 'AUD' || cur === 'AU$' || cur === 'A$') {
    rate = 0.65;
  } else if (cur === 'GEL' || cur === '₾') {
    rate = 0.37;
  } else if (cur === 'JPY') {
    rate = 0.0067;
  } else if (cur === 'RUB' || cur === '₽') {
    rate = 0.011;
  } else if (cur === 'TRY' || cur === '₺') {
    rate = 0.029;
  } else if (cur === 'HKD' || cur === 'HK$') {
    rate = 0.128;
  }

  return Math.round(amount * rate * 100) / 100;
}

/**
 * Parses a formatted price string like "US $24.99", "RMB 128.00", "€19,50" into USD.
 */
export function parsePriceAndCurrency(rawText: string, defaultCurrency: string = 'USD'): { price: number; currency: string } {
  if (!rawText) return { price: 0, currency: defaultCurrency };
  const text = String(rawText).replace(/\s+/g, ' ').trim();

  let currency = defaultCurrency;
  if (/US\s*\$|USD/i.test(text)) currency = 'USD';
  else if (/CA\s*\$|C\s*\$|CAD/i.test(text)) currency = 'CAD';
  else if (/AU\s*\$|A\s*\$|AUD/i.test(text)) currency = 'AUD';
  else if (/HK\s*\$|HKD/i.test(text)) currency = 'HKD';
  else if (/CNY|RMB|CN¥|元/i.test(text)) currency = 'CNY';
  else if (/EUR|€/i.test(text)) currency = 'EUR';
  else if (/GBP|£/i.test(text)) currency = 'GBP';
  else if (/GEL|₾/i.test(text)) currency = 'GEL';
  else if (/JPY/i.test(text)) currency = 'JPY';
  else if (/¥/.test(text)) currency = 'CNY';
  else if (/\$/.test(text)) currency = 'USD';

  // Extract first price number (supporting comma thousands or comma decimals like 19,99)
  const numMatch = text.match(/(\d{1,3}(?:,\d{3})*(?:\.\d{1,2})?|\d+(?:[.,]\d{1,2})?)/);
  if (!numMatch) return { price: 0, currency };

  let numStr = numMatch[1];
  // Handle European decimal comma (e.g. "19,99" without dot)
  if (numStr.includes(',') && !numStr.includes('.')) {
    const parts = numStr.split(',');
    if (parts.length === 2 && parts[1].length <= 2) {
      numStr = parts[0] + '.' + parts[1];
    } else {
      numStr = numStr.replace(/,/g, '');
    }
  } else {
    numStr = numStr.replace(/,/g, '');
  }

  const parsed = parseFloat(numStr);
  if (!Number.isFinite(parsed) || parsed <= 0) return { price: 0, currency };
  return { price: convertToUsd(parsed, currency), currency };
}

/**
 * Balanced-bracket JSON extractor that safely walks strings & escape sequences.
 */
function extractBalancedJsonFromIndex(str: string, openIndex: number): string | null {
  if (openIndex < 0 || openIndex >= str.length) return null;
  const openChar = str[openIndex];
  if (openChar !== '{' && openChar !== '[') return null;

  let depth = 0;
  let inString: '"' | "'" | null = null;
  let escaped = false;
  const maxScan = Math.min(str.length, openIndex + 4_000_000);

  for (let i = openIndex; i < maxScan; i++) {
    const ch = str[i];

    if (escaped) {
      escaped = false;
      continue;
    }

    if (inString) {
      if (ch === '\\') {
        escaped = true;
      } else if (ch === inString) {
        inString = null;
      }
      continue;
    }

    if (ch === '"' || ch === "'") {
      inString = ch;
    } else if (ch === '{' || ch === '[') {
      depth++;
    } else if (ch === '}' || ch === ']') {
      depth--;
      if (depth === 0) {
        return str.slice(openIndex, i + 1);
      }
    }
  }

  return null;
}

function tryParseJsonSafe(raw: string): any | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    // Handle trailing commas in JS object literals
    try {
      const cleaned = trimmed.replace(/,\s*([}\]])/g, '$1');
      return JSON.parse(cleaned);
    } catch {
      return null;
    }
  }
}

function extractJsonAssignments(html: string, patterns: RegExp[]): any[] {
  const results: any[] = [];
  for (const pattern of patterns) {
    const flags = pattern.flags.includes('g') ? pattern.flags : pattern.flags + 'g';
    const re = new RegExp(pattern.source, flags);
    let m: RegExpExecArray | null;
    let count = 0;
    while ((m = re.exec(html)) !== null && count < 8) {
      count++;
      let idx = m.index + m[0].length;
      while (idx < html.length && /\s/.test(html[idx])) idx++;

      // Handle JSON.parse('...') or JSON.parse("...")
      if (html.slice(idx, idx + 11) === 'JSON.parse(') {
        idx += 11;
        while (idx < html.length && /\s/.test(html[idx])) idx++;
        const quote = html[idx];
        if (quote === '"' || quote === "'") {
          let end = idx + 1;
          let esc = false;
          while (end < html.length) {
            const c = html[end];
            if (esc) {
              esc = false;
            } else if (c === '\\') {
              esc = true;
            } else if (c === quote) {
              break;
            }
            end++;
          }
          const inner = html.slice(idx + 1, end);
          try {
            const unescaped = quote === "'"
              ? inner.replace(/\\'/g, "'").replace(/\\\\/g, '\\')
              : JSON.parse(`"${inner}"`);
            const parsedInner = tryParseJsonSafe(unescaped);
            if (parsedInner) results.push(parsedInner);
          } catch {}
        }
        continue;
      }

      if (html[idx] === '{' || html[idx] === '[') {
        const rawJson = extractBalancedJsonFromIndex(html, idx);
        if (rawJson) {
          const parsed = tryParseJsonSafe(rawJson);
          if (parsed) results.push(parsed);
        }
      }
    }
  }
  return results;
}

function extractJsonLdProducts(html: string): any[] {
  const products: any[] = [];
  const jsonLdMatches = html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const m of jsonLdMatches) {
    const rawText = (m[1] || '').trim();
    if (!rawText) continue;
    const parsed = tryParseJsonSafe(rawText);
    if (!parsed) continue;

    const candidates: any[] = [];
    if (Array.isArray(parsed)) {
      candidates.push(...parsed);
    } else if (parsed && typeof parsed === 'object') {
      if (Array.isArray(parsed['@graph'])) {
        candidates.push(...parsed['@graph']);
      } else {
        candidates.push(parsed);
      }
    }

    for (const item of candidates) {
      if (!item || typeof item !== 'object') continue;
      const type = item['@type'];
      const types = Array.isArray(type) ? type : [type];
      if (types.some((t) => t === 'Product' || t === 'IndividualProduct')) {
        products.push(item);
      }
    }
  }
  return products;
}

/**
 * Recursively collects objects/values matching a key predicate inside parsed state JSON.
 */
function deepFindByKey(root: any, targetKeys: Set<string>, maxDepth: number = 8): Array<{ key: string; value: any }> {
  const found: Array<{ key: string; value: any }> = [];
  const visited = new Set<any>();

  const walk = (node: any, depth: number) => {
    if (!node || typeof node !== 'object' || depth > maxDepth || visited.has(node)) return;
    visited.add(node);

    if (Array.isArray(node)) {
      for (let i = 0; i < Math.min(node.length, 80); i++) {
        walk(node[i], depth + 1);
      }
      return;
    }

    for (const key of Object.keys(node)) {
      const val = node[key];
      if (targetKeys.has(key) && val !== undefined && val !== null) {
        found.push({ key, value: val });
      }
      if (val && typeof val === 'object') {
        walk(val, depth + 1);
      }
    }
  };

  walk(root, 0);
  return found;
}

function buildCompactContext(
  platform: ImporterPlatform,
  title: string,
  priceText: string,
  specs: string[],
  rawDesc: string,
  sanitizedHtml: string
): string {
  const parts: string[] = [];
  parts.push(`Platform: ${platform.toUpperCase()}`);
  if (title) parts.push(`Raw Title: ${title}`);
  if (priceText) parts.push(`Raw Price Info: ${priceText}`);
  if (specs.length > 0) parts.push(`Extracted Attributes/Specs:\n${specs.slice(0, 25).join('\n')}`);
  if (rawDesc) parts.push(`Raw Description:\n${rawDesc.slice(0, 2500)}`);

  // If sparse, extract compact visible text excerpt from sanitized HTML (never exceeding 6000 chars total)
  // For eBay, skip raw full-page dump to avoid leaking checkout/shipping/pricing UI fragments into features.
  if (platform !== 'ebay' && parts.join('\n').length < 600 && sanitizedHtml) {
    const textOnly = cleanHtmlText(sanitizedHtml).slice(0, 3500);
    if (textOnly) parts.push(`Page Text Excerpt:\n${textOnly}`);
  }

  return parts.join('\n\n').slice(0, 8000);
}

/**
 * ============================================================================
 * EBAY NOISE FILTERING & PERSUASIVE FEATURE POLISHING HELPERS (eBay Only)
 * ============================================================================
 */
const EBAY_NOISE_LABEL_EXACT = new Set([
  'was',
  'item price',
  'price',
  'list price',
  'original price',
  'retail price',
  'unit price',
  'estimated total',
  'subtotal',
  'total',
  'discount',
  'savings',
  'you save',
  'best offer',
  'starting bid',
  'current bid',
  'winning bid',
  'bid',
  'bids',
  'payment',
  'payments',
  'financing',
  'credit',
  'installment',
  'installments',
  'tax',
  'taxes',
  'vat',
  'gst',
  'import charges',
  'customs',
  'duties',
  'shipping',
  'shipping and handling',
  'postage',
  'freight',
  'delivery',
  'est. delivery',
  'estimated delivery',
  'dispatch',
  'handling time',
  'returns',
  'return',
  'return policy',
  'refund',
  'money back',
  'condition',
  'item condition',
  'condition description',
  'item number',
  'ebay item number',
  'listing id',
  'seller',
  'seller notes',
  'seller information',
  'feedback',
  'quantity',
  'available',
  'sold',
  'watchers',
  'location',
  'item location',
  'located in',
  'ships from',
  'ships to',
  'international shipping',
  'pickup',
  'local pickup',
  'time left',
  'ended',
  'ebay money back guarantee',
  'authenticity guarantee',
  'upc',
  'ean',
  'isbn',
  'gtin',
  'mpn',
  'sku',
  'part number',
  'manufacturer part number',
  'custom bundle',
  'modified item',
  'non-domestic product',
  'california prop 65',
  'california prop 65 warning',
  'restocking fee',
]);

const EBAY_NOISE_LABEL_RE =
  /\b(?:was|item\s*price|estimated\s*total|subtotal|list\s*price|you\s*save|shipping|postage|delivery|returns?|refund|item\s*number|seller|condition|quantity|payments?|checkout|import\s*charges|customs|duties|watchers|located\s*in|ships\s*from|ships\s*to|pickup|handling\s*time|money\s*back|authenticity\s*guarantee|prop\s*65|feedback|bids?|time\s*left)\b/i;

const EBAY_NOISE_TEXT_RE =
  /(?:^|\b)(?:was\s*:|item\s*price\b|estimated\s*total\b|subtotal\b|you\s*save\b|list\s*price\b|buy\s*it\s*now\b|add\s*to\s*cart\b|place\s*bid\b|or\s*best\s*offer\b|shipping\s*:|free\s*shipping\b|free\s*delivery\b|shipping\s*(?:&|and)\s*handling\b|est\.?\s*delivery\b|estimated\s*delivery\b|ships\s*from\b|located\s*in\b|returns?\s*:|free\s*\d+\s*day\s*returns\b|does\s*not\s*accept\s*returns\b|delivery\s*:|condition\s*:|item\s*number\b|quantity\s*:|seller\s*:|payments?\s*:|import\s*charges\b|ebay\s*money\s*back|see\s*seller'?s\s*listing|opens\s*in\s*a\s*new\s*window|all\s*condition\s*definitions|read\s*more\s*about\s*the\s*condition|learn\s*more\s*about|per\s*month\b|interest[- ]free\b)/i;

const EBAY_CURRENCY_AMOUNT_RE =
  /(?:(?:US|CA|AU|HK|NZ|SG)\s*\$\s*\d|\$\s*\d+(?:[.,]\d+)?\s*\*?|\b(?:USD|EUR|GBP|CAD|AUD|GEL|RMB|CNY)\s*\d|\d+(?:[.,]\d{2})?\s*(?:USD|EUR|GBP|CAD|AUD)\b|[€£¥₾]\s*\d)/i;

const EBAY_GENERIC_VALUE_RE =
  /^(?:does\s*not\s*apply|n\/?a|not\s*applicable|unknown|none|unbranded|generic|see\s*(?:description|details|listing|photos)|varies|free|yes|no|check\s*description)$/i;

export function isEbayNoiseText(text: string): boolean {
  if (!text || typeof text !== 'string') return true;
  const trimmed = text.replace(/\s+/g, ' ').trim();
  if (trimmed.length < 3) return true;
  if (/^https?:\/\//i.test(trimmed)) return true;
  if (EBAY_NOISE_TEXT_RE.test(trimmed)) return true;
  if (EBAY_CURRENCY_AMOUNT_RE.test(trimmed)) return true;
  return false;
}

export function isEbayNoiseSpec(label: string, value: string): boolean {
  const lbl = (label || '').replace(/[:\s]+$/g, '').trim();
  const val = (value || '').trim();
  if (!lbl || !val) return true;
  if (lbl.length > 45 || val.length > 140) return true;

  const lowerLbl = lbl.toLowerCase();
  if (EBAY_NOISE_LABEL_EXACT.has(lowerLbl)) return true;
  if (EBAY_NOISE_LABEL_RE.test(lowerLbl)) return true;
  if (EBAY_GENERIC_VALUE_RE.test(val)) return true;
  if (isEbayNoiseText(`${lbl}: ${val}`) || isEbayNoiseText(val)) return true;

  return false;
}

function extractBalancedTagBlocks(html: string, openTagPattern: RegExp, maxBlocks: number = 25): string[] {
  const blocks: string[] = [];
  const flags = openTagPattern.flags.includes('g') ? openTagPattern.flags : openTagPattern.flags + 'g';
  const re = new RegExp(openTagPattern.source, flags);
  let m: RegExpExecArray | null;
  let guard = 0;

  while ((m = re.exec(html)) !== null && guard < maxBlocks) {
    guard++;
    const tagMatch = m[0].match(/^<([a-z0-9]+)/i);
    const tagName = (tagMatch?.[1] || 'div').toLowerCase();
    const contentStart = m.index + m[0].length;
    const tagScanRe = new RegExp(`<(\\/)?${tagName}\\b[^>]*>`, 'gi');
    tagScanRe.lastIndex = contentStart;

    let depth = 1;
    let tm: RegExpExecArray | null;
    let endIdx = -1;

    while ((tm = tagScanRe.exec(html)) !== null) {
      if (tm[1]) {
        depth--;
        if (depth === 0) {
          endIdx = tm.index;
          break;
        }
      } else if (!tm[0].endsWith('/>')) {
        depth++;
      }
      if (tm.index - contentStart > 450_000) break;
    }

    if (endIdx > contentStart) {
      blocks.push(html.slice(contentStart, endIdx));
    }
  }

  return blocks;
}

function decodeHtmlEntitiesOnce(str: string): string {
  return str
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&');
}

/**
 * ============================================================================
 * MULTI-PLATFORM CUSTOMER REVIEW EXTRACTION ENGINE
 * Runtime-agnostic (Node, Cloudflare Workers, Browser) — zero DOMParser usage.
 * Never fabricates or hallucinates reviews when HTML contains none.
 * ============================================================================
 */
const MONTH_NAMES_FULL = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function formatReviewDate(raw?: string | number | null): string {
  if (raw === undefined || raw === null) return '';
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
    const ms = raw < 1e11 ? raw * 1000 : raw;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime()) && d.getUTCFullYear() >= 2005 && d.getUTCFullYear() <= 2100) {
      return `${MONTH_NAMES_FULL[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
    }
    return '';
  }

  let text = cleanHtmlText(String(raw));
  if (!text) return '';

  // Strip Amazon prefix e.g. "Reviewed in the United States on October 14, 2026"
  text = text
    .replace(/^Reviewed\s+in\s+[^0-9]+?\s+on\s+/i, '')
    .replace(/^Verified\s+purchase\s*[-•|]?\s*/i, '')
    .trim();

  if (!text) return '';

  // Numeric timestamp string
  if (/^\d{10,13}$/.test(text)) {
    return formatReviewDate(Number(text));
  }

  // Relative phrases e.g. "Past month", "Past 6 months", "3 days ago"
  if (/^(?:past\s+(?:month|\d+\s+months?|year)|recent|\d+\s+(?:days?|weeks?|months?)\s+ago)$/i.test(text)) {
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  // Try parsing ISO or natural dates like "October 14, 2026", "14 Oct 2026", "2026-10-14", "10/14/2026"
  const isoMatch = text.match(/\b(\d{4})[-/](\d{1,2})(?:[-/]\d{1,2})?\b/);
  if (isoMatch) {
    const yr = Number(isoMatch[1]);
    const mo = Number(isoMatch[2]) - 1;
    if (mo >= 0 && mo <= 11 && yr >= 2005 && yr <= 2100) {
      return `${MONTH_NAMES_FULL[mo]} ${yr}`;
    }
  }

  const parsedDate = new Date(text);
  if (!Number.isNaN(parsedDate.getTime())) {
    const yr = parsedDate.getFullYear();
    const mo = parsedDate.getMonth();
    if (yr >= 2005 && yr <= 2100) {
      return `${MONTH_NAMES_FULL[mo]} ${yr}`;
    }
  }

  // Direct "Month [DD,] YYYY" fallback match
  const monthRegex = new RegExp(`\\b(${MONTH_NAMES_FULL.join('|')}|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z.]*\\s+(?:\\d{1,2},?\\s+)?(20\\d{2})\\b`, 'i');
  const mm = text.match(monthRegex);
  if (mm) {
    const rawMo = mm[1].toLowerCase().slice(0, 3);
    const fullMo = MONTH_NAMES_FULL.find((m) => m.toLowerCase().startsWith(rawMo)) || mm[1];
    return `${fullMo} ${mm[2]}`;
  }

  return text.length <= 32 ? text : text.slice(0, 32).trim();
}

function cleanReviewAuthor(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return 'Verified Buyer';
  let name = cleanHtmlText(raw)
    .replace(/\b(?:Verified\s+(?:Purchase|Buyer|Order)|Top\s+Contributor|Vine\s+Voice)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!name || name.length < 2) return 'Verified Buyer';
  const lower = name.toLowerCase();
  if (
    lower === 'anonymous' ||
    lower === 'amazon customer' ||
    lower === 'ebay buyer' ||
    lower === 'aliexpress shopper' ||
    lower === 'temu user' ||
    lower === 'customer' ||
    lower === 'buyer' ||
    /^[*\s._-]+$/.test(name) ||
    /^[a-z0-9]\*{2,}[a-z0-9]?$/i.test(name)
  ) {
    return 'Verified Buyer';
  }

  return name.slice(0, 48);
}

function parseStarRating(raw: unknown, defaultIfPositive: number = 5): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    if (raw > 5 && raw <= 100) {
      // AliExpress/Alibaba percentage scale e.g. 100 -> 5, 80 -> 4, 60 -> 3
      const scaled = Math.round(raw / 20);
      return Math.min(5, Math.max(1, scaled));
    }
    if (raw >= 1 && raw <= 5) {
      return Math.min(5, Math.max(1, Math.round(raw)));
    }
    return defaultIfPositive;
  }

  if (typeof raw === 'string') {
    const s = raw.trim();
    const starClassMatch = s.match(/a-star(?:-small)?-(\d)/i);
    if (starClassMatch) {
      return Math.min(5, Math.max(1, Number(starClassMatch[1])));
    }
    const outOfMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:out\s*of\s*5|\/\s*5|stars?)/i);
    if (outOfMatch) {
      const n = parseFloat(outOfMatch[1]);
      if (Number.isFinite(n) && n >= 1 && n <= 5) return Math.round(n);
    }
    const numMatch = s.match(/^\s*(\d+(?:\.\d+)?)\s*$/);
    if (numMatch) {
      return parseStarRating(parseFloat(numMatch[1]), defaultIfPositive);
    }
    if (/\bnegative\b/i.test(s)) return 1;
    if (/\bneutral\b/i.test(s)) return 3;
    if (/\bpositive\b/i.test(s)) return 5;
  }

  return defaultIfPositive;
}

function cleanReviewComment(raw: string): { comment: string; detectedVerified: boolean } {
  if (!raw || typeof raw !== 'string') return { comment: '', detectedVerified: false };
  const detectedVerified = /verified\s+(?:purchase|buyer|order)|avp-badge/i.test(raw);

  // Remove Amazon video player error boilerplate & helper action buttons before flattening text
  let pre = raw
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, ' ')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, ' ')
    .replace(/<span[^>]*class=["'][^"']*a-declarative[^"']*["'][^>]*>[\s\S]*?(?:Helpful|Report)[\s\S]*?<\/span>/gi, ' ')
    .replace(/The media could not be loaded\.?/gi, ' ');

  let text = cleanHtmlText(pre);

  // Strip UI noise tokens commonly appended inside review containers
  text = text
    .replace(/\b\d+\s+people\s+found\s+this\s+helpful\b\.?/gi, ' ')
    .replace(/\bOne\s+person\s+found\s+this\s+helpful\b\.?/gi, ' ')
    .replace(/\bWas\s+this\s+review\s+helpful\??\b/gi, ' ')
    .replace(/\bVerified\s+(?:Purchase|Buyer|Order)\b\.?/gi, ' ')
    .replace(/\bReport\s+abuse\b\.?/gi, ' ')
    .replace(/\bTranslate\s+review\s+to\s+\w+\b\.?/gi, ' ')
    .replace(/\bSee\s+translation\b\.?/gi, ' ')
    .replace(/\bHelpful\s*(?:\(\d+\))?\.?\s*(?:Report)?$/gi, ' ')
    .replace(/\b(?:Read\s+more|Show\s+less|Report)\s*$/gi, ' ')
    .replace(/^(?:Helpful|Report)\b[\s•|:-]*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (
    text.length < 8 ||
    /^(?:yes|no|ok|good|helpful|report abuse|verified purchase|verified buyer|\d+\s+stars?)$/i.test(text)
  ) {
    return { comment: '', detectedVerified };
  }

  return { comment: text.slice(0, 1200), detectedVerified };
}

export function finalizeExtractedReviews(candidates: ExtractedProductReview[]): ExtractedProductReview[] {
  const seen = new Set<string>();
  const cleanList: ExtractedProductReview[] = [];

  for (const item of candidates) {
    if (!item || !item.comment) continue;
    const { comment, detectedVerified } = cleanReviewComment(item.comment);
    if (!comment || comment.length < 8) continue;

    const dedupeKey = comment.toLowerCase().replace(/[^a-z0-9\u10A0-\u10FF]/g, '').slice(0, 90);
    if (!dedupeKey || seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const cleanTitle = item.title
      ? cleanHtmlText(item.title)
          .replace(/^\d+(?:\.\d+)?\s+out\s+of\s+5\s+stars\s*/i, '')
          .trim()
          .slice(0, 140)
      : '';

    const rawImgs = Array.isArray(item.review_images) ? item.review_images : [];
    const cleanReviewImages = Array.from(
      new Set(
        rawImgs
          .map((u) => (typeof u === 'string' ? u.trim() : ''))
          .filter((u) => /^https?:\/\//i.test(u))
      )
    ).slice(0, 6);

    cleanList.push({
      author_name: cleanReviewAuthor(item.author_name),
      rating: parseStarRating(item.rating, 5),
      title: cleanTitle && cleanTitle.toLowerCase() !== comment.toLowerCase() ? cleanTitle : undefined,
      comment,
      verified: Boolean(item.verified || detectedVerified),
      review_date: item.review_date ? formatReviewDate(item.review_date) : '',
      ...(cleanReviewImages.length > 0 ? { review_images: cleanReviewImages } : {}),
    });
  }

  // Prioritize reviews with customer photos, verified status, title, and detailed comments (up to top 15)
  cleanList.sort((a, b) => {
    const scoreA =
      ((a.review_images?.length || 0) > 0 ? 50 : 0) +
      (a.verified ? 40 : 0) +
      (a.title ? 20 : 0) +
      Math.min(a.comment.length, 320);
    const scoreB =
      ((b.review_images?.length || 0) > 0 ? 50 : 0) +
      (b.verified ? 40 : 0) +
      (b.title ? 20 : 0) +
      Math.min(b.comment.length, 320);
    return scoreB - scoreA;
  });

  return cleanList.slice(0, 15);
}

function extractJsonLdReviews(html: string): ExtractedProductReview[] {
  const extracted: ExtractedProductReview[] = [];
  const jsonLdMatches = html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);

  const pushReviewObj = (rev: any) => {
    if (!rev || typeof rev !== 'object') return;
    const rawBody = rev.reviewBody || rev.description || rev.text || rev.comment;
    if (!rawBody || typeof rawBody !== 'string') return;
    const { comment, detectedVerified } = cleanReviewComment(rawBody);
    if (!comment) return;

    const rawAuthor =
      typeof rev.author === 'string'
        ? rev.author
        : rev.author?.name || rev.author?.alternateName || '';

    const rawRating =
      rev.reviewRating?.ratingValue ??
      rev.ratingValue ??
      rev.rating ??
      5;

    extracted.push({
      author_name: cleanReviewAuthor(String(rawAuthor)),
      rating: parseStarRating(rawRating, 5),
      title: rev.headline || rev.name ? cleanHtmlText(String(rev.headline || rev.name)) : undefined,
      comment,
      verified: Boolean(detectedVerified || rev.verifiedPurchase || rev.author),
      review_date: formatReviewDate(rev.datePublished || rev.dateCreated || ''),
    });
  };

  for (const m of jsonLdMatches) {
    const rawText = (m[1] || '').trim();
    if (!rawText) continue;
    const parsed = tryParseJsonSafe(rawText);
    if (!parsed) continue;

    const nodes: any[] = [];
    if (Array.isArray(parsed)) {
      nodes.push(...parsed);
    } else if (parsed && typeof parsed === 'object') {
      if (Array.isArray(parsed['@graph'])) nodes.push(...parsed['@graph']);
      else nodes.push(parsed);
    }

    for (const node of nodes) {
      if (!node || typeof node !== 'object') continue;
      const types = Array.isArray(node['@type']) ? node['@type'] : [node['@type']];
      if (types.includes('Review')) {
        pushReviewObj(node);
      }
      if (node.review) {
        const revList = Array.isArray(node.review) ? node.review : [node.review];
        for (const r of revList) pushReviewObj(r);
      }
    }
  }

  return extracted;
}

/**
 * Normalizes Amazon customer-uploaded review photo thumbnails (e.g. ._SY88.jpg, ._SS40_.jpg, ._CR0,0,100,100_SX88_.jpg)
 * to full-resolution Amazon media URLs.
 */
export function normalizeAmazonReviewImageUrl(rawUrl: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  let clean = rawUrl.trim().replace(/&amp;/g, '&');
  if (clean.startsWith('//')) clean = 'https:' + clean;
  if (!/^https?:\/\//i.test(clean)) return '';
  const lower = clean.toLowerCase();
  if (
    lower.includes('transparent-pixel') ||
    lower.includes('grey-pixel') ||
    lower.includes('avatar') ||
    lower.includes('default-avatar') ||
    lower.includes('amazon-avatars') ||
    lower.includes('badge') ||
    lower.includes('sprite') ||
    lower.endsWith('.gif') ||
    lower.endsWith('.svg')
  ) {
    return '';
  }
  // Convert thumbnail modifiers like ._SY88.jpg, ._SY88_.jpg, ._UC100,100_.jpg, ._CR0,0,150,150_SY88_.jpg to full resolution
  clean = clean.replace(/\._[A-Z0-9_,]+_\.(jpg|jpeg|png|webp)/gi, '.$1');
  clean = clean.replace(/\._[A-Z0-9_,]+\.(jpg|jpeg|png|webp)/gi, '.$1');
  clean = clean.replace(/\._[A-Z0-9_,]+_$/gi, '');
  return clean;
}

export function extractAmazonReviews(html: string): ExtractedProductReview[] {
  const results: ExtractedProductReview[] = [];

  // Primary Amazon review containers: [data-hook="review"], customer_review-*, customer_review_foreign-*, and .review
  const blocks = [
    ...extractBalancedTagBlocks(
      html,
      /<(?:div|li)[^>]*(?:data-hook=["'](?:review|mobley-review-content)["']|id=["']customer_review(?:_foreign)?-[^"']+["'])[^>]*>/gi,
      30
    ),
    ...extractBalancedTagBlocks(
      html,
      /<(?:div|li)[^>]*class=["'][^"']*\breview\b[^"']*["'][^>]*>/gi,
      30
    ),
  ];

  for (const block of blocks) {
    // Review comment text ([data-hook="review-body"] span or [data-hook="review-body"] / collapsed-review-text)
    const bodyOuter =
      extractBalancedTagBlocks(block, /<(?:span|div)[^>]*data-hook=["'](?:review-body|collapsed-review-text)["'][^>]*>/gi, 1)[0] ||
      extractBalancedTagBlocks(block, /<div[^>]*class=["'][^"']*(?:review-text-content|review-text|a-expander-content)[^"']*["'][^>]*>/gi, 1)[0];
    if (!bodyOuter) continue;

    // Extract inner span inside [data-hook="review-body"] if present, otherwise use bodyOuter
    const innerSpans = extractBalancedTagBlocks(bodyOuter, /<span\b[^>]*>/gi, 5);
    const bodyTextCandidate =
      innerSpans.find((sp) => cleanHtmlText(sp).length >= 8 && !/The media could not be loaded/i.test(sp)) ||
      bodyOuter;

    const { comment, detectedVerified } = cleanReviewComment(bodyTextCandidate);
    if (!comment) continue;

    // Author name (.a-profile-name)
    const authorMatch =
      block.match(/class=["'][^"']*\ba-profile-name\b[^"']*["'][^>]*>([\s\S]*?)<\/(?:span|div|a)>/i) ||
      block.match(/data-hook=["']review-author["'][^>]*>([\s\S]*?)<\/(?:span|a|div)>/i);
    const authorName = cleanReviewAuthor(authorMatch?.[1]);

    // Star rating (numeric 1–5 from [data-hook="review-star-rating"], [data-hook="cmps-review-star-rating"], or .a-icon-alt)
    const starHookBlock =
      extractBalancedTagBlocks(
        block,
        /<(?:i|span)[^>]*data-hook=["'](?:cmps-)?review-star-rating["'][^>]*>/gi,
        1
      )[0] || '';
    const iconAltMatch =
      starHookBlock.match(/class=["'][^"']*\ba-icon-alt\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i) ||
      block.match(/data-hook=["'](?:cmps-)?review-star-rating["'][^>]*>[\s\S]*?class=["'][^"']*\ba-icon-alt\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i) ||
      block.match(/class=["'][^"']*\ba-icon-alt\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i) ||
      block.match(/<i[^>]*data-hook=["'](?:cmps-)?review-star-rating["'][^>]*class=["']([^"']+)["'][^>]*>([\s\S]*?)<\/i>/i) ||
      block.match(/<i[^>]*class=["']([^"']*a-star(?:-small)?-(\d)[^"']*)["'][^>]*>([\s\S]*?)<\/i>/i);

    let ratingSource = '5';
    if (iconAltMatch) {
      ratingSource = `${iconAltMatch[1] || ''} ${cleanHtmlText(iconAltMatch[2] || iconAltMatch[3] || '')}`.trim();
    } else if (starHookBlock) {
      ratingSource = cleanHtmlText(starHookBlock);
    }
    const rating = parseStarRating(ratingSource, 5);

    // Review title ([data-hook="review-title"] span:not(.a-icon-alt))
    let title = '';
    const titleBlock =
      extractBalancedTagBlocks(
        block,
        /<(?:a|span|h\d|div)[^>]*data-hook=["']review-title["'][^>]*>/gi,
        1
      )[0] ||
      extractBalancedTagBlocks(
        block,
        /<(?:a|span|h\d)[^>]*class=["'][^"']*\breview-title(?:-content)?\b[^"']*["'][^>]*>/gi,
        1
      )[0];
    if (titleBlock) {
      const withoutIconAlt = titleBlock
        .replace(/<span[^>]*class=["'][^"']*\ba-icon-alt\b[^"']*["'][^>]*>[\s\S]*?<\/span>/gi, ' ')
        .replace(/<i\b[^>]*>[\s\S]*?<\/i>/gi, ' ');

      const nonIconSpanMatches = Array.from(
        withoutIconAlt.matchAll(/<span(?![^>]*\ba-icon-alt\b)[^>]*>([\s\S]*?)<\/span>/gi)
      )
        .map((m) => cleanHtmlText(m[1]))
        .filter((t) => t.length > 0 && !/^\d+(?:\.\d+)?\s+out\s+of\s+5\s+stars$/i.test(t));

      const rawCleanedTitle =
        nonIconSpanMatches.length > 0
          ? nonIconSpanMatches[nonIconSpanMatches.length - 1]
          : cleanHtmlText(withoutIconAlt);

      title = rawCleanedTitle
        .replace(/^\d+(?:\.\d+)?\s+out\s+of\s+5\s+stars\s*/i, '')
        .trim();
    }

    // Review date ([data-hook="review-date"])
    const dateMatch =
      block.match(/<span[^>]*data-hook=["']review-date["'][^>]*>([\s\S]*?)<\/span>/i) ||
      block.match(/class=["'][^"']*\breview-date\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
    const reviewDate = formatReviewDate(dateMatch?.[1]);

    // Verified Purchase status ([data-hook="avp-badge"])
    const verified =
      detectedVerified ||
      /data-hook=["']avp-badge(?:-linkless)?["']/i.test(block) ||
      /Verified\s+Purchase/i.test(block);

    // Customer uploaded photos (.review-image-tile-section img or [data-hook="review-image-tile"] — convert thumbnail URLs like ._SY88 to full resolution)
    const reviewImagesSet = new Set<string>();
    const tileSections = [
      ...extractBalancedTagBlocks(
        block,
        /<(?:div|span|ul)[^>]*class=["'][^"']*\breview-image-tile-section\b[^"']*["'][^>]*>/gi,
        4
      ),
      ...extractBalancedTagBlocks(
        block,
        /<(?:div|span)[^>]*class=["'][^"']*\breview-image-container\b[^"']*["'][^>]*>/gi,
        4
      ),
    ];

    const imgSearchTarget = tileSections.length > 0 ? tileSections.join(' ') : block;
    for (const imgTagMatch of imgSearchTarget.matchAll(/<img\b[^>]+>/gi)) {
      const tag = imgTagMatch[0];
      const isReviewTile =
        tileSections.length > 0 ||
        /review-image-tile|cr-lightbox-image-thumbnail|linkless-review-image-tile/i.test(tag);
      if (!isReviewTile) continue;

      const rawSrc =
        tag.match(/data-src=["']([^"']+)["']/i)?.[1] ||
        tag.match(/\bsrc=["']([^"']+)["']/i)?.[1] ||
        '';
      const fullRes = normalizeAmazonReviewImageUrl(rawSrc);
      if (fullRes) reviewImagesSet.add(fullRes);
    }

    results.push({
      author_name: authorName,
      rating,
      title: title || undefined,
      comment,
      verified,
      review_date: reviewDate,
      ...(reviewImagesSet.size > 0 ? { review_images: Array.from(reviewImagesSet).slice(0, 6) } : {}),
    });
  }

  // Fallback if snippet only contains isolated [data-hook="review-body"] blocks
  if (results.length === 0) {
    const bodyBlocks = extractBalancedTagBlocks(
      html,
      /<(?:span|div)[^>]*data-hook=["']review-body["'][^>]*>/gi,
      15
    );
    for (const rawBody of bodyBlocks) {
      const { comment, detectedVerified } = cleanReviewComment(rawBody);
      if (!comment) continue;
      results.push({
        author_name: 'Verified Buyer',
        rating: 5,
        comment,
        verified: detectedVerified,
        review_date: '',
      });
    }
  }

  return results;
}

/**
 * Dedicated eBay Product Reviews & Seller/Item Feedback Extractor
 * Locates both product reviews and seller/item feedback blocks:
 * - .ebay-review-section
 * - .reviews .review-item / .ebay-review-section .review-item
 * - .fdbk-container__details__comment
 * - [data-testid="fdbk-item"]
 */
export function extractEbayReviews(html: string): ExtractedProductReview[] {
  const results: ExtractedProductReview[] = [];

  // 1. Gather review / feedback containers
  const ebaySectionBlocks = [
    ...extractBalancedTagBlocks(
      html,
      /<(?:div|section|ul)[^>]*class=["'][^"']*\bebay-review-section\b[^"']*["'][^>]*>/gi,
      10
    ),
    ...extractBalancedTagBlocks(
      html,
      /<(?:div|section|ul)[^>]*class=["'][^"']*\breviews\b[^"']*["'][^>]*>/gi,
      10
    ),
  ];

  const itemBlocks: string[] = [];
  for (const sec of ebaySectionBlocks) {
    const innerItems = extractBalancedTagBlocks(
      sec,
      /<(?:div|li|article)[^>]*class=["'][^"']*\b(?:review-item|ebay-review-item|fdbk-container)\b[^"']*["'][^>]*>/gi,
      25
    );
    if (innerItems.length > 0) {
      itemBlocks.push(...innerItems);
    } else {
      itemBlocks.push(sec);
    }
  }

  itemBlocks.push(
    ...extractBalancedTagBlocks(
      html,
      /<(?:div|li|article)[^>]*data-testid=["'](?:fdbk-item|ux-review-item|review-item|feedback-item|fdbk-detail-item)["'][^>]*>/gi,
      30
    ),
    ...extractBalancedTagBlocks(
      html,
      /<(?:div|li|article|section)[^>]*class=["'][^"']*(?:\breview-item\b|\bebay-review-section\b|\bfdbk-container\b|\bfdbk-detail-list__tabbed-btn\b|\bfeedback-item\b|\bd-stores-info-categories__container__info__section__item\b)[^"']*["'][^>]*>/gi,
      30
    )
  );

  for (const block of itemBlocks) {
    // Comment text (.fdbk-container__details__comment, .review-item-content, itemprop="reviewBody", etc.)
    const commentBlock =
      extractBalancedTagBlocks(
        block,
        /<(?:div|p|span)[^>]*class=["'][^"']*(?:fdbk-container__details__comment|review-item-content|review-content|review-text|comment-content|feedback-text|rvw-val)[^"']*["'][^>]*>/gi,
        1
      )[0] ||
      extractBalancedTagBlocks(
        block,
        /<(?:div|p|span)[^>]*itemprop=["']reviewBody["'][^>]*>/gi,
        1
      )[0] ||
      extractBalancedTagBlocks(
        block,
        /<(?:div|p|span)[^>]*data-testid=["'][^"']*(?:comment|review-body|fdbk-comment)[^"']*["'][^>]*>/gi,
        1
      )[0] ||
      block.match(/<p[^>]*class=["'][^"']*review[^"']*["'][^>]*>([\s\S]*?)<\/p>/i)?.[1] ||
      block.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i)?.[1];

    const rawCandidate = commentBlock || block;
    const { comment, detectedVerified } = cleanReviewComment(rawCandidate);
    if (!comment || isEbayNoiseText(comment)) continue;

    // Author / buyer name
    const authorMatch =
      block.match(
        /<[^>]*class=["'][^"']*(?:fdbk-container__details__info__username|review-item-author|author-name|user-name|reviewer-name|buyer-name|fdbk-author)[^"']*["'][^>]*>([\s\S]*?)<\/(?:span|div|a|p)>/i
      ) ||
      block.match(/<[^>]*itemprop=["']author["'][^>]*>([\s\S]*?)<\/(?:span|div|a)>/i) ||
      block.match(/<[^>]*data-testid=["'][^"']*(?:author|username|buyer)[^"']*["'][^>]*>([\s\S]*?)<\/(?:span|div|a)>/i);
    const authorName = cleanReviewAuthor(authorMatch?.[1]);

    // Star rating (1-5 stars, or 5 stars for positive item feedback)
    let rating = 5;
    const ratingAttrMatch =
      block.match(/aria-label=["']([^"']*(?:\d+(?:\.\d+)?\s*(?:out\s*of\s*5|stars?)|positive|neutral|negative)[^"']*)["']/i) ||
      block.match(/title=["']([^"']*(?:\d+(?:\.\d+)?\s*(?:out\s*of\s*5|stars?))[^"']*)["']/i) ||
      block.match(/itemprop=["']ratingValue["'][^>]*content=["']([^"']+)["']/i) ||
      block.match(/class=["'][^"']*(?:star-rating|ebay-star-rating|rating)[^"']*["'][^>]*>([\s\S]*?)<\/(?:span|div)>/i);
    if (ratingAttrMatch?.[1]) {
      rating = parseStarRating(cleanHtmlText(ratingAttrMatch[1]), 5);
    } else if (/data-testid=["']fdbk-rating-negative["']|icon--feedback-negative/i.test(block)) {
      rating = 1;
    } else if (/data-testid=["']fdbk-rating-neutral["']|icon--feedback-neutral/i.test(block)) {
      rating = 3;
    } else {
      const filledStars = (block.match(/class=["'][^"']*(?:star-full|icon--star-filled|fullStar)[^"']*["']/gi) || []).length;
      if (filledStars >= 1 && filledStars <= 5) {
        rating = filledStars;
      }
    }

    // Review title
    const titleMatch =
      block.match(
        /<[^>]*class=["'][^"']*(?:review-item-title|review-section-title|review-title|review-headline|feedback-title)[^"']*["'][^>]*>([\s\S]*?)<\/(?:h\d|span|div|p|a)>/i
      ) ||
      block.match(/<[^>]*itemprop=["'](?:name|headline)["'][^>]*>([\s\S]*?)<\/(?:h\d|span|div|p)>/i);
    const title = titleMatch?.[1] ? cleanHtmlText(titleMatch[1]) : undefined;

    // Review date
    const dateMatch =
      block.match(
        /<[^>]*class=["'][^"']*(?:fdbk-container__details__info__divide__time|review-item-date|review-date|comment-date|feedback-date|time)[^"']*["'][^>]*>([\s\S]*?)<\/(?:span|div|time)>/i
      ) ||
      block.match(/<[^>]*itemprop=["']datePublished["'][^>]*content=["']([^"']+)["']/i) ||
      block.match(/<[^>]*itemprop=["']datePublished["'][^>]*>([\s\S]*?)<\/(?:span|time|div)>/i) ||
      block.match(/<time\b[^>]*>([\s\S]*?)<\/time>/i);
    const reviewDate = formatReviewDate(dateMatch?.[1]);

    // Customer review images on eBay if present
    const reviewImagesSet = new Set<string>();
    for (const imgM of block.matchAll(/<img\b[^>]+>/gi)) {
      const rawSrc =
        imgM[0].match(/data-src=["']([^"']+)["']/i)?.[1] ||
        imgM[0].match(/\bsrc=["']([^"']+)["']/i)?.[1] ||
        '';
      if (rawSrc && /ebayimg\.com/i.test(rawSrc)) {
        const norm = normalizeEbayImageUrl(rawSrc);
        if (norm) reviewImagesSet.add(norm);
      }
    }

    const verified =
      detectedVerified ||
      /Verified\s+(?:Purchase|Buyer|Order)|fdbk-container__details__verified|verified-purchase/i.test(block) ||
      true;

    results.push({
      author_name: authorName,
      rating,
      title: title && title.toLowerCase() !== comment.toLowerCase() ? title : undefined,
      comment,
      verified,
      review_date: reviewDate,
      ...(reviewImagesSet.size > 0 ? { review_images: Array.from(reviewImagesSet).slice(0, 6) } : {}),
    });
  }

  // 2. Direct standalone .fdbk-container__details__comment scan if container wrapper varied
  if (results.length === 0) {
    const standaloneComments = extractBalancedTagBlocks(
      html,
      /<(?:div|p|span)[^>]*class=["'][^"']*fdbk-container__details__comment[^"']*["'][^>]*>/gi,
      25
    );
    for (const commentHtml of standaloneComments) {
      const { comment } = cleanReviewComment(commentHtml);
      if (!comment || isEbayNoiseText(comment)) continue;
      results.push({
        author_name: 'Verified Buyer',
        rating: 5,
        comment,
        verified: true,
        review_date: '',
      });
    }
  }

  return results;
}

/**
 * Extracts the HTML section containing "Customer reviews", "Top reviews", or "Feedback"
 * so that the Gemini API fallback can parse real customer reviews into structured JSON
 * when standard CSS selectors find 0 reviews.
 */
export function extractReviewSectionHtmlForAi(rawHtml: string): string {
  if (!rawHtml || typeof rawHtml !== 'string') return '';

  // 1. Look for dedicated Amazon & eBay review container elements first
  const containerBlocks = [
    ...extractBalancedTagBlocks(
      rawHtml,
      /<div[^>]*id=["'](?:cm-cr-dp-review-list|cm-cr-global-review-list|reviewsMedley|customerReviews|cr-medley-top-reviews-wrapper|fdbk-detail-list)["'][^>]*>/gi,
      3
    ),
    ...extractBalancedTagBlocks(
      rawHtml,
      /<(?:div|section)[^>]*class=["'][^"']*(?:ebay-review-section|fdbk-detail-list|x-fdbk-detail-list|reviews-medley)[^"']*["'][^>]*>/gi,
      3
    ),
  ];

  if (containerBlocks.length > 0) {
    const joined = containerBlocks
      .join('\n')
      .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
      .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (joined.length > 80) {
      return joined.slice(0, 14000);
    }
  }

  // 2. Locate heading / section marker for "Customer reviews", "Top reviews", or "Feedback"
  const cleaned = rawHtml
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, ' ');

  const markerRegex = /\b(?:Customer\s+reviews|Top\s+reviews(?:\s+from\s+[^<]+)?|Seller\s+feedback|Item\s+feedback|Product\s+reviews|Buyer\s+feedback|Feedback)\b/gi;
  const snippets: string[] = [];
  let match: RegExpExecArray | null;
  let count = 0;

  while ((match = markerRegex.exec(cleaned)) !== null && count < 4) {
    count++;
    const start = Math.max(0, match.index - 250);
    const end = Math.min(cleaned.length, match.index + 8000);
    snippets.push(cleaned.slice(start, end));
    markerRegex.lastIndex = end;
  }

  if (snippets.length === 0) return '';
  return snippets.join('\n---\n').replace(/\s+/g, ' ').trim().slice(0, 14000);
}

function extractStateAndDomReviews(
  html: string,
  stateObjects: any[],
  platform: ImporterPlatform
): ExtractedProductReview[] {
  const results: ExtractedProductReview[] = [];

  if (platform === 'ebay') {
    results.push(...extractEbayReviews(html));
  }

  // 1. Embedded JSON state arrays (AliExpress evaViewList/feedbackComponent, Temu reviewList/goodsReview, Alibaba evaluationList/rateList, eBay feedback)
  const reviewStateKeys = new Set([
    'evaViewList',
    'reviewList',
    'goodsReview',
    'rateList',
    'feedbackList',
    'feedbackComponent',
    'evaluationList',
    'commentList',
    'reviewInfo',
    'reviews',
  ]);

  const parsedStates = [...stateObjects];
  // Also attempt direct array extraction for key markers if outer JS literal failed JSON.parse
  if (parsedStates.length === 0) {
    for (const arrRe of [
      /["']?(?:evaViewList|reviewList|goodsReview|rateList|feedbackList|evaluationList|commentList)["']?\s*:\s*/gi,
    ]) {
      let m: RegExpExecArray | null;
      let count = 0;
      while ((m = arrRe.exec(html)) !== null && count < 4) {
        count++;
        const start = m.index + m[0].length;
        if (html[start] === '[') {
          const rawArr = extractBalancedJsonFromIndex(html, start);
          if (rawArr) {
            const parsedArr = tryParseJsonSafe(rawArr);
            if (Array.isArray(parsedArr)) {
              parsedStates.push({ reviewList: parsedArr });
            }
          }
        }
      }
    }
  }

  for (const state of parsedStates) {
    const hits = deepFindByKey(state, reviewStateKeys, 8);
    for (const hit of hits) {
      const arr = Array.isArray(hit.value)
        ? hit.value
        : Array.isArray(hit.value?.evaViewList)
        ? hit.value.evaViewList
        : Array.isArray(hit.value?.list)
        ? hit.value.list
        : Array.isArray(hit.value?.data)
        ? hit.value.data
        : Array.isArray(hit.value?.items)
        ? hit.value.items
        : null;

      if (!Array.isArray(arr)) continue;

      for (const item of arr) {
        if (!item || typeof item !== 'object') continue;
        const rawComment =
          item.buyerFeedback ||
          item.buyerTranslationFeedback ||
          item.comment ||
          item.content ||
          item.reviewContent ||
          item.reviewText ||
          item.feedbackContent ||
          item.text ||
          item.body ||
          item.desc ||
          '';
        if (typeof rawComment !== 'string' || !rawComment.trim()) continue;

        const { comment, detectedVerified } = cleanReviewComment(rawComment);
        if (!comment) continue;

        const rawAuthor =
          item.buyerName ||
          item.authorName ||
          item.userName ||
          item.nickName ||
          item.userNick ||
          item.reviewerName ||
          item.evalUserName ||
          item.author ||
          '';

        const rawRating =
          item.buyerEval ??
          item.starRating ??
          item.star ??
          item.score ??
          item.rating ??
          item.grade ??
          5;

        const rawDate =
          item.evalDate ||
          item.reviewDate ||
          item.gmtCreate ||
          item.createTime ||
          item.formattedTime ||
          item.date ||
          item.time ||
          '';

        const rawTitle = item.title || item.headline || item.subject || item.reviewTitle || '';
        const isVerified =
          detectedVerified ||
          item.verified === true ||
          item.verifiedPurchase === true ||
          item.isVerified === true ||
          platform === 'aliexpress' ||
          platform === 'temu' ||
          platform === 'alibaba' ||
          platform === 'ebay';

        results.push({
          author_name: cleanReviewAuthor(String(rawAuthor)),
          rating: parseStarRating(rawRating, 5),
          title: typeof rawTitle === 'string' && rawTitle.trim() ? cleanHtmlText(rawTitle) : undefined,
          comment,
          verified: Boolean(isVerified && item.verified !== false),
          review_date: formatReviewDate(rawDate),
        });
      }
    }
  }

  // 2. HTML DOM feedback / review containers (.fdbk-detail-list__tabbed-btn, .feedback-item, [class*="review-item"], [class*="comment-item"], eBay .fdbk-container__details)
  const domBlocks = [
    ...extractBalancedTagBlocks(
      html,
      /<(?:div|li|article|section|button)[^>]*class=["'][^"']*(?:fdbk-detail-list__tabbed-btn|feedback-item|fdbk-container__details|review-item|comment-item|rate-item|eval-item|list--item--)[^"']*["'][^>]*>/gi,
      25
    ),
    ...extractBalancedTagBlocks(
      html,
      /<(?:div|li|article)[^>]*data-testid=["'][^"']*(?:review|feedback|fdbk-item)[^"']*["'][^>]*>/gi,
      25
    ),
  ];

  for (const block of domBlocks) {
    // Prefer specific comment/body sub-elements first
    const bodyBlock =
      extractBalancedTagBlocks(
        block,
        /<(?:div|p|span)[^>]*class=["'][^"']*(?:fdbk-container__details__comment|review-content|review-text|comment-content|feedback-text|buyer-feedback|review-body|list--item-review)[^"']*["'][^>]*>/gi,
        1
      )[0] || block.match(/<p[^>]*>([\s\S]*?)<\/p>/i)?.[1];

    const rawCandidate = bodyBlock || block;
    const { comment, detectedVerified } = cleanReviewComment(rawCandidate);
    if (!comment) continue;

    const authorMatch =
      block.match(/<[^>]*class=["'][^"']*(?:fdbk-container__details__info__username|user-name|author-name|reviewer-name|buyer-name|nick-name)[^"']*["'][^>]*>([\s\S]*?)<\/(?:span|div|a)>/i);
    const authorName = cleanReviewAuthor(authorMatch?.[1]);

    const titleMatch =
      block.match(/<[^>]*class=["'][^"']*(?:review-title|review-headline|feedback-title)[^"']*["'][^>]*>([\s\S]*?)<\/(?:h3|h4|span|div)>/i);
    const title = titleMatch?.[1] ? cleanHtmlText(titleMatch[1]) : undefined;

    const dateMatch =
      block.match(/<[^>]*class=["'][^"']*(?:fdbk-container__details__info__divide__time|review-date|comment-date|feedback-date|eval-date|time)[^"']*["'][^>]*>([\s\S]*?)<\/(?:span|div|time)>/i) ||
      block.match(/<time[^>]*>([\s\S]*?)<\/time>/i);
    const reviewDate = formatReviewDate(dateMatch?.[1]);

    const ratingMatch =
      block.match(/aria-label=["']([^"']*(?:star|out of 5)[^"']*)["']/i) ||
      block.match(/class=["'][^"']*(?:star-rating|rating)[^"']*["'][^>]*>([\s\S]*?)<\/(?:span|div)>/i);
    const rating = parseStarRating(ratingMatch ? (ratingMatch[1] || '') : '', 5);

    const verified =
      detectedVerified ||
      /Verified\s+(?:Purchase|Buyer|Order)|fdbk-container__details__verified/i.test(block) ||
      (platform === 'ebay' && /fdbk-container__details/i.test(block));

    results.push({
      author_name: authorName,
      rating,
      title,
      comment,
      verified,
      review_date: reviewDate,
    });
  }

  return results;
}

function cleanEbayDescriptionText(raw: string): string {
  if (!raw) return '';
  let text = cleanHtmlText(raw);
  // Strip common eBay SEO / seller policy boilerplate
  text = text
    .replace(/Find many great new & used options and get the best deals for [^.]*\.\s*/gi, '')
    .replace(/Shop eBay for great deals on [^.]*\.\s*/gi, '')
    .replace(/Free shipping for many products!?\s*/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (
    /^(?:find many great|shop ebay|condition is|shipped with usps|see the seller'?s listing)/i.test(text) &&
    text.length < 180
  ) {
    return '';
  }
  return text;
}

function formatAttributeAsSellingPoint(label: string, value: string): string {
  const lbl = label.trim();
  const val = value.replace(/\s+/g, ' ').trim();
  const lower = lbl.toLowerCase();

  if (lower === 'brand' || lower === 'manufacturer') {
    return `Authentic ${val} craftsmanship engineered for dependable everyday performance`;
  }
  if (lower === 'model' || lower === 'series' || lower === 'product line') {
    return `Precision-built ${val} design delivering consistent, reliable results`;
  }
  if (lower === 'features' || lower === 'special features' || lower === 'special feature') {
    const cleanVal = val.replace(/;\s*/g, ', ');
    return `Equipped with ${cleanVal} for versatile functionality and convenience`;
  }
  if (lower === 'material' || lower === 'shell material' || lower === 'frame material' || lower === 'case material') {
    return `Constructed from durable ${val} for long-lasting strength and a refined feel`;
  }
  if (lower === 'connectivity' || lower === 'interface' || lower === 'wireless technology' || lower === 'connector type') {
    return `Seamless ${val} connectivity for effortless setup and stable performance`;
  }
  if (lower.includes('compatib')) {
    return `Designed for broad compatibility with ${val} for a precise, hassle-free fit`;
  }
  if (lower === 'color' || lower === 'colour' || lower === 'finish') {
    return `Sleek ${val} finish that pairs modern aesthetics with practical daily utility`;
  }
  if (lower === 'type' || lower === 'form factor' || lower === 'style' || lower === 'mount type' || lower === 'mounting type') {
    return `Purpose-built ${val} design tailored for ergonomic comfort and ease of use`;
  }
  if (lower.includes('power') || lower.includes('battery') || lower.includes('watt') || lower.includes('voltage')) {
    return `Reliable ${val} power architecture built for steady, energy-efficient operation`;
  }
  if (lower.includes('capacity') || lower.includes('volume') || lower.includes('storage') || lower.includes('memory')) {
    return `Generous ${val} capacity engineered to support demanding daily tasks`;
  }
  if (lower.includes('size') || lower.includes('dimension') || lower.includes('weight')) {
    return `Thoughtfully proportioned ${val} build for comfortable handling and portability`;
  }
  if (lower.includes('water') || lower.includes('ip rating') || lower.includes('protection')) {
    return `Enhanced ${val} protection built to withstand everyday wear and environments`;
  }
  return `Optimized ${val} ${lbl.toLowerCase()} engineered for reliable real-world performance`;
}

export function polishEbayFeatures(params: {
  title: string;
  rawAttributes: Record<string, string>;
  itemSpecifics: string[];
  description: string;
  category: string;
}): string[] {
  const { title, rawAttributes, itemSpecifics, description, category } = params;
  const bullets: string[] = [];
  const usedLower = new Set<string>();

  const pushBullet = (candidate: string) => {
    const clean = (candidate || '')
      .replace(/^[\s*•\-–—►✔✓⭐🚀🛡️✨💎⚡\d.)]+/, '')
      .replace(/\.+$/, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean || clean.length < 10 || clean.length > 140) return;
    if (isEbayNoiseText(clean)) return;
    const key = clean.toLowerCase();
    if (usedLower.has(key)) return;
    usedLower.add(key);
    bullets.push(clean.charAt(0).toUpperCase() + clean.slice(1));
  };

  // Combine Brand + Model if both exist so we produce one strong opener instead of two dry tags
  const brandKey = Object.keys(rawAttributes).find((k) => k.toLowerCase() === 'brand');
  const modelKey = Object.keys(rawAttributes).find((k) => k.toLowerCase() === 'model');
  const brandVal = brandKey ? rawAttributes[brandKey] : '';
  const modelVal = modelKey ? rawAttributes[modelKey] : '';

  if (brandVal && modelVal && !isEbayNoiseSpec('Brand', brandVal) && !isEbayNoiseSpec('Model', modelVal)) {
    const combinedName = modelVal.toLowerCase().includes(brandVal.toLowerCase())
      ? modelVal
      : `${brandVal} ${modelVal}`;
    pushBullet(`Authentic ${combinedName} built with quality craftsmanship for dependable daily performance`);
  }

  // Prioritize high-value technical & benefit attributes first
  const priorityOrder = [
    'features',
    'special features',
    'connectivity',
    'wireless technology',
    'material',
    'compatibility',
    'compatible brand',
    'compatible model',
    'capacity',
    'battery',
    'power source',
    'type',
    'form factor',
    'style',
    'color',
    'finish',
    'size',
  ];

  const entries = Object.entries(rawAttributes).filter(([lbl, val]) => !isEbayNoiseSpec(lbl, val));
  entries.sort(([a], [b]) => {
    const ia = priorityOrder.findIndex((p) => a.toLowerCase().includes(p));
    const ib = priorityOrder.findIndex((p) => b.toLowerCase().includes(p));
    const ra = ia === -1 ? 999 : ia;
    const rb = ib === -1 ? 999 : ib;
    return ra - rb;
  });

  for (const [lbl, val] of entries) {
    if (bullets.length >= 4) break;
    const lower = lbl.toLowerCase();
    if (brandVal && modelVal && (lower === 'brand' || lower === 'model')) continue;
    pushBullet(formatAttributeAsSellingPoint(lbl, val));
  }

  // Fallback to clean itemSpecifics list if rawAttributes was empty
  if (bullets.length < 4 && itemSpecifics.length > 0) {
    for (const spec of itemSpecifics) {
      if (bullets.length >= 4) break;
      const idx = spec.indexOf(':');
      if (idx > 0) {
        const lbl = spec.slice(0, idx).trim();
        const val = spec.slice(idx + 1).trim();
        if (!isEbayNoiseSpec(lbl, val)) {
          pushBullet(formatAttributeAsSellingPoint(lbl, val));
        }
      }
    }
  }

  // Extract persuasive non-noise product benefit sentences from the actual description
  if (bullets.length < 4 && description) {
    const cleanDescBody = description.split(/Item Specifics & Details:/i)[0] || description;
    const sentences = cleanDescBody
      .split(/(?<=[.!?])\s+|\s*[•\n]\s*/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 18 && s.length <= 125 && !isEbayNoiseText(s));
    for (const sentence of sentences) {
      if (bullets.length >= 4) break;
      pushBullet(sentence);
    }
  }

  // Final deterministic fill strictly from title, brand, category, and description
  // (never inventing unverified technical numbers and never falling back to price/shipping)
  if (bullets.length < 4) {
    const cleanTitle = title
      .replace(/\s*\|\s*eBay$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    const subject =
      cleanTitle && cleanTitle !== 'Imported Product'
        ? cleanTitle.split(/[-|,]/)[0].trim().slice(0, 65)
        : 'this product';
    const brandLabel = brandVal && !isEbayNoiseSpec('Brand', brandVal) ? brandVal : '';

    const categoryHighlights: Record<string, string[]> = {
      audio: [
        `Engineered for clear, balanced acoustic performance across music, calls, and media`,
        `Ergonomic comfort-focused build suited for extended daily listening sessions`,
        `Durable everyday construction designed for reliable portable use`,
      ],
      gaming: [
        `Responsive, precision-oriented design built to elevate everyday gaming sessions`,
        `Comfortable ergonomic form factor crafted for long hours of play`,
        `Durable, reliable build engineered for consistent competitive performance`,
      ],
      drinkware: [
        `Thoughtfully crafted for convenient daily hydration at home, work, or on the go`,
        `Durable, easy-to-clean construction designed for dependable everyday use`,
        `Practical spill-conscious design tailored for active modern lifestyles`,
      ],
      wearables: [
        `Lightweight, comfortable design tailored for all-day everyday wear`,
        `Built for reliable daily activity convenience and effortless usability`,
        `Durable modern construction suited for workouts and daily routines`,
      ],
      fitness: [
        `Designed to support active training routines with dependable durability`,
        `Practical, ergonomic construction built for consistent everyday workouts`,
        `Reliable performance-focused design suitable for home or gym use`,
      ],
      security: [
        `Dependable monitoring-oriented design built for everyday peace of mind`,
        `Practical, durable construction engineered for consistent daily operation`,
        `Streamlined setup and user-friendly operation for home or office spaces`,
      ],
      everyday: [
        `Versatile, practical design crafted for effortless everyday convenience`,
        `Durable construction built to stand up to regular daily handling`,
        `Clean, functional styling suited for home, travel, or daily carry`,
      ],
      accessories: [
        `Precision-minded design tailored for reliable everyday device convenience`,
        `Protective, durable build crafted to handle regular daily wear`,
        `Compact, practical form factor for effortless travel and desk organization`,
      ],
      tech: [
        `Engineered with dependable components for smooth everyday performance`,
        `User-friendly, practical design built for seamless daily integration`,
        `Durable modern construction crafted for long-lasting reliability`,
      ],
    };

    const hasBrandBullet = bullets.some((b) =>
      brandLabel ? b.toLowerCase().includes(brandLabel.toLowerCase()) : false
    );

    const safePool: string[] = [
      brandLabel && !hasBrandBullet
        ? `Authentic ${brandLabel} product crafted for reliable everyday quality and performance`
        : `Thoughtfully crafted ${subject} designed for dependable everyday performance`,
      ...(categoryHighlights[category] || categoryHighlights.tech),
    ];

    for (const item of safePool) {
      if (bullets.length >= 4) break;
      pushBullet(item);
    }
  }

  return bullets.slice(0, 4);
}

/**
 * ============================================================================
 * SPECIALISED PARSER 1: eBay Products
 * Extracts application/ld+json Product schema, MSKU / image zoom gallery arrays
 * (upgrading to s-l1600.jpg / s-l1200.jpg), ux-labels-values specifics, title & USD price.
 * ============================================================================
 */
export function parseEbayProductHtml(rawHtml: string, sourceUrl: string = ''): ScrapedProductData {
  const html = sanitizeMarketplaceHtml(rawHtml, 'ebay');
  let title = '';
  let price = 0;
  let origPrice: number | undefined = undefined;
  let currency = 'USD';
  let rawDesc = '';
  const imagesSet = new Set<string>();
  const features: string[] = [];

  const addImageUrl = (rawUrl: string | undefined | null) => {
    if (!rawUrl || typeof rawUrl !== 'string') return;
    const norm = normalizeEbayImageUrl(rawUrl);
    if (norm && !imagesSet.has(norm)) {
      imagesSet.add(norm);
    }
  };

  const extractUrlsFromImgTag = (imgTag: string) => {
    if (!imgTag) return;
    const zoomMatch = imgTag.match(/data-zoom-src=["']([^"']+)["']/i);
    if (zoomMatch?.[1]) addImageUrl(zoomMatch[1]);

    const dataImgMatch = imgTag.match(/data-img-url=["']([^"']+)["']/i);
    if (dataImgMatch?.[1]) addImageUrl(dataImgMatch[1]);

    const dataSrcMatch = imgTag.match(/data-src=["']([^"']+)["']/i);
    if (dataSrcMatch?.[1]) addImageUrl(dataSrcMatch[1]);

    const srcsetMatch = imgTag.match(/srcset=["']([^"']+)["']/i);
    if (srcsetMatch?.[1]) {
      for (const entry of srcsetMatch[1].split(',')) {
        const u = entry.trim().split(/\s+/)[0];
        if (u) addImageUrl(u);
      }
    }

    const srcMatch = imgTag.match(/\bsrc=["']([^"']+)["']/i);
    if (srcMatch?.[1]) addImageUrl(srcMatch[1]);
  };

  // SOURCE A: <script type="application/ld+json"> Product schema
  const jsonLdProducts = extractJsonLdProducts(html);
  for (const item of jsonLdProducts) {
    if (!title && item.name) {
      title = cleanHtmlText(String(item.name));
    }
    if (!rawDesc && item.description) {
      rawDesc = cleanHtmlText(String(item.description));
    }
    if (item.image) {
      const rawImages = Array.isArray(item.image) ? item.image : [item.image];
      for (const imgEntry of rawImages) {
        if (typeof imgEntry === 'string') {
          addImageUrl(imgEntry);
        } else if (imgEntry && typeof imgEntry === 'object') {
          addImageUrl(imgEntry.url || imgEntry.contentUrl);
        }
      }
    }
    if (item.offers) {
      const offersList = Array.isArray(item.offers) ? item.offers : [item.offers];
      for (const offers of offersList) {
        if (!offers) continue;
        const cur = String(offers.priceCurrency || 'USD').toUpperCase();
        const rawP = parseFloat(String(offers.price || offers.lowPrice || '0'));
        if (rawP > 0 && price === 0) {
          currency = cur;
          price = convertToUsd(rawP, cur);
        }
      }
    }
  }

  // SOURCE B: MSKU / Image Zoom Gallery Arrays in embedded script JSON
  const zoomUrlMatches = html.matchAll(
    /["'](?:maxImageUrl|zoomImgUrl|displayImgUrl|fullImageUrl|largeImageUrl|pictureUrl|imgUrl|imageUrl)["']\s*:\s*["']((?:https?:)?\\?\/\\?\/[^"']*ebayimg\.com[^"']+)["']/gi
  );
  for (const zm of zoomUrlMatches) {
    addImageUrl(zm[1]);
  }

  const mskuBlocks = extractJsonAssignments(html, [
    /["'](?:mediaList|picturePanel|imageTreatment|mskuData|MSKU|variationImages)["']\s*:/i,
    /\$rwidgets\s*\(/i,
  ]);
  const ebayImgKeys = new Set([
    'maxImageUrl',
    'zoomImgUrl',
    'displayImgUrl',
    'fullImageUrl',
    'imageUrl',
    'imgUrl',
    'pictureUrl',
    'originalUrl',
    'galleryUrls',
    'imageUrls',
    'mediaList',
    'url',
    'URL',
  ]);
  for (const block of mskuBlocks) {
    const matches = deepFindByKey(block, ebayImgKeys, 7);
    for (const m of matches) {
      if (typeof m.value === 'string' && m.value.includes('ebayimg')) {
        addImageUrl(m.value);
      } else if (Array.isArray(m.value)) {
        for (const el of m.value) {
          if (typeof el === 'string' && el.includes('ebayimg')) addImageUrl(el);
          else if (el && typeof el === 'object') {
            addImageUrl(el.maxImageUrl || el.zoomImgUrl || el.displayImgUrl || el.url || el.URL || el.imageUrl);
          }
        }
      }
    }
  }

  // SOURCE C: .ux-image-carousel-item / .image-treatment / #icImg / .vi-image-gallery
  const containerRegex = /<(?:div|li|span|button)[^>]*class=["'][^"']*(?:ux-image-carousel-item|image-treatment|ux-image-filmstrip-carousel-item|ux-image-grid-item)[^"']*["'][^>]*>([\s\S]*?)<\/(?:div|li|span|button)>/gi;
  let matchContainer: RegExpExecArray | null;
  while ((matchContainer = containerRegex.exec(html)) !== null) {
    const block = matchContainer[1];
    for (const imgMatch of block.matchAll(/<img[^>]+>/gi)) {
      extractUrlsFromImgTag(imgMatch[0]);
    }
  }

  for (const imgM of html.matchAll(/<img[^>]+(?:class=["'][^"']*(?:ux-image-carousel-item|image-treatment)[^"']*["']|data-zoom-src=|data-img-url=)[^>]*>/gi)) {
    extractUrlsFromImgTag(imgM[0]);
  }

  const icImgMatch = html.match(/<img[^>]*id=["']icImg["'][^>]*>/i);
  if (icImgMatch) extractUrlsFromImgTag(icImgMatch[0]);

  for (const gm of html.matchAll(/<(?:div|ul|table)[^>]*class=["'][^"']*(?:vi-image-gallery|vi_main_img_fs|gallery-content)[^"']*["'][^>]*>([\s\S]*?)<\/(?:div|ul|table)>/gi)) {
    for (const im of gm[1].matchAll(/<img[^>]+>/gi)) {
      extractUrlsFromImgTag(im[0]);
    }
  }

  // SOURCE D: Global scan for eBay product image URLs (/images/g/...)
  const globalEbayImgRegex = /(?:https?:)?(?:\\\/\\\/|\/\/)(?:i\.ebayimg\.com|ir\.ebaystatic\.com)\/images\/(?:g|i)\/[^\s"'<>\\{}|[\]^`]+/gi;
  for (const rawM of html.matchAll(globalEbayImgRegex)) {
    addImageUrl(rawM[0]);
  }

  // Title fallback
  if (!title) {
    const titleMatch = html.match(/class=["'][^"']*x-item-title__mainTitle[^"']*["'][^>]*>[\s\S]*?<span[^>]*>([\s\S]*?)<\/span>/i) ||
                       html.match(/id=["']itemTitle["'][^>]*>([\s\S]*?)<\/h1>/i) ||
                       html.match(/<meta\s+property=["']og:title["']\s+content=["']([^"']*)["']/i) ||
                       html.match(/<title>([\s\S]*?)<\/title>/i);
    if (titleMatch) {
      title = cleanHtmlText(titleMatch[1])
        .replace(/^Details about\s+/i, '')
        .replace(/\s*\|\s*eBay$/i, '')
        .trim();
    }
  }

  // Price fallback (USD normalized)
  if (price === 0) {
    const priceMatch = html.match(/class=["'][^"']*x-price-primary[^"']*["'][^>]*>[\s\S]*?class=["'][^"']*ux-textspans[^"']*["'][^>]*>([\s\S]*?)<\/span>/i) ||
                       html.match(/id=["']prcIsum["'][^>]*>([\s\S]*?)<\/span>/i) ||
                       html.match(/itemprop=["']price["']\s+content=["']([^"']+)["']/i) ||
                       html.match(/class=["']ux-textspans[^"']*["'][^>]*>\s*(?:US\s*)?\$[0-9,.]+/i);
    if (priceMatch) {
      const parsedP = parsePriceAndCurrency(cleanHtmlText(priceMatch[1] || priceMatch[0]));
      if (parsedP.price > 0) {
        price = parsedP.price;
        currency = parsedP.currency;
      }
    }
  }

  // Original / strikethrough price
  const origMatch = html.match(/class=["'][^"']*ux-textspans--STRIKETHROUGH[^"']*["'][^>]*>([\s\S]*?)<\/span>/i) ||
                    html.match(/["']strikethroughPrice["']\s*:\s*\{[^}]*["']value["']\s*:\s*([0-9.]+)/i);
  if (origMatch) {
    const parsedOrig = parsePriceAndCurrency(cleanHtmlText(origMatch[1]), currency);
    if (parsedOrig.price > price) origPrice = parsedOrig.price;
  }

  // Item specifics: prioritize eBay Item Specifics containers
  // (div[data-testid="ux-layout-section-evo__item--table-view"], .ux-labels-values-with-hints)
  // while strictly excluding all pricing, shipping, checkout, and seller/UI metadata.
  const itemSpecifics: string[] = [];
  const rawAttributes: Record<string, string> = {};
  const addSpec = (lblRaw: string, valRaw: string) => {
    const lbl = cleanHtmlText(lblRaw).replace(/:$/, '').trim();
    const val = cleanHtmlText(valRaw).trim();
    if (!lbl || !val) return;
    if (isEbayNoiseSpec(lbl, val)) return;
    if (!rawAttributes[lbl]) {
      rawAttributes[lbl] = val;
      itemSpecifics.push(`${lbl}: ${val}`);
    }
  };

  const extractSpecsFromSection = (sectionHtml: string) => {
    for (const lm of sectionHtml.matchAll(/<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd\b[^>]*>([\s\S]*?)<\/dd>/gi)) {
      addSpec(lm[1], lm[2]);
    }
    for (const lm of sectionHtml.matchAll(/<div class=["'][^"']*ux-labels-values__labels[^"']*["'][^>]*>([\s\S]*?)<\/div>\s*<div class=["'][^"']*ux-labels-values__values[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi)) {
      addSpec(lm[1], lm[2]);
    }
    for (const lm of sectionHtml.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>\s*<td\b[^>]*>([\s\S]*?)<\/td>/gi)) {
      addSpec(lm[1], lm[2]);
    }
  };

  // 1) Primary eBay Item Specifics containers
  const itemSpecBlocks = [
    ...extractBalancedTagBlocks(html, /<div[^>]*data-testid=["']ux-layout-section-evo__item--table-view["'][^>]*>/gi),
    ...extractBalancedTagBlocks(html, /<(?:div|dl|section)[^>]*class=["'][^"']*ux-labels-values-with-hints[^"']*["'][^>]*>/gi),
    ...extractBalancedTagBlocks(html, /<(?:div|section)[^>]*class=["'][^"']*(?:ux-layout-section--item-specifics|x-about-this-item)[^"']*["'][^>]*>/gi),
  ];

  for (const block of itemSpecBlocks) {
    extractSpecsFromSection(block);
  }

  // 2) Fallback for older eBay layouts or ungrouped .ux-labels-values blocks (still noise-filtered)
  if (itemSpecifics.length === 0) {
    for (const lm of html.matchAll(/<dt class=["'][^"']*ux-labels-values__labels[^"']*["'][^>]*>([\s\S]*?)<\/dt>\s*<dd class=["'][^"']*ux-labels-values__values[^"']*["'][^>]*>([\s\S]*?)<\/dd>/gi)) {
      addSpec(lm[1], lm[2]);
    }
    for (const lm of html.matchAll(/<div class=["'][^"']*ux-labels-values__labels[^"']*["'][^>]*>([\s\S]*?)<\/div>\s*<div class=["'][^"']*ux-labels-values__values[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi)) {
      addSpec(lm[1], lm[2]);
    }
  }
  if (itemSpecifics.length === 0) {
    for (const lm of html.matchAll(/<td class=["']attrLabels["'][^>]*>([\s\S]*?)<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>/gi)) {
      addSpec(lm[1], lm[2]);
    }
  }

  // Description extraction: #ds_div, description iframe srcdoc, x-item-description, JSON-LD, meta fallback
  const descCandidates: string[] = [];
  if (rawDesc) {
    const cleanedJsonLdDesc = cleanEbayDescriptionText(rawDesc);
    if (cleanedJsonLdDesc) descCandidates.push(cleanedJsonLdDesc);
  }

  for (const dsBlock of extractBalancedTagBlocks(html, /<div[^>]*id=["']ds_div["'][^>]*>/gi)) {
    const cleaned = cleanEbayDescriptionText(dsBlock);
    if (cleaned) descCandidates.push(cleaned);
  }

  const iframeSrcdocMatches = html.matchAll(
    /<iframe[^>]*(?:id=["']desc_ifr["']|title=["'][^"']*description[^"']*["'])[^>]*srcdoc=["']([^"']+)["'][^>]*>/gi
  );
  for (const im of iframeSrcdocMatches) {
    const decoded = decodeHtmlEntitiesOnce(im[1]);
    const dsInFrame = extractBalancedTagBlocks(decoded, /<div[^>]*id=["']ds_div["'][^>]*>/gi);
    const cleaned = cleanEbayDescriptionText(dsInFrame[0] || decoded);
    if (cleaned) descCandidates.push(cleaned);
  }

  for (const descDiv of extractBalancedTagBlocks(
    html,
    /<div[^>]*(?:data-testid=["']x-item-description["']|class=["'][^"']*(?:d-item-description|x-item-description)[^"']*["'])[^>]*>/gi
  )) {
    const cleaned = cleanEbayDescriptionText(descDiv);
    if (cleaned) descCandidates.push(cleaned);
  }

  // Pick the richest, clean product description
  rawDesc = descCandidates.sort((a, b) => b.length - a.length)[0] || '';

  if (!rawDesc) {
    const ogDesc = html.match(/<meta\s+(?:property=["']og:description["']|name=["']description["'])\s+content=["']([^"']*)["']/i);
    if (ogDesc?.[1]) rawDesc = cleanEbayDescriptionText(ogDesc[1]);
  }

  let finalDescription = rawDesc;
  if (!finalDescription) {
    finalDescription = title
      ? `Authentic ${title} featuring high-grade engineering, reliable functionality, and durable construction.`
      : 'Premium marketplace item featuring verified specifications and authentic build.';
  }
  if (itemSpecifics.length > 0) {
    finalDescription += '\n\nItem Specifics & Details:\n' + itemSpecifics.slice(0, 10).join(' • ');
  }

  const category = inferStoreCategory(title + ' ' + finalDescription);

  const polishedFeatures = polishEbayFeatures({
    title: title || 'Imported Product',
    rawAttributes,
    itemSpecifics,
    description: rawDesc || finalDescription,
    category,
  });

  const ebayReviews = finalizeExtractedReviews([
    ...extractStateAndDomReviews(html, mskuBlocks, 'ebay'),
    ...extractJsonLdReviews(html),
  ]);

  const reviewSectionHtml = ebayReviews.length === 0 ? extractReviewSectionHtmlForAi(rawHtml || html) : undefined;

  const resolvedSourceUrl = extractSourceUrlFromHtml(rawHtml, sourceUrl, 'ebay');

  return {
    title: title || 'Imported Product',
    category,
    price,
    supplierPrice: price > 0 ? price : undefined,
    origPrice: origPrice && origPrice > price ? origPrice : (price > 0 ? Math.round(price * 1.25 * 100) / 100 : undefined),
    currency: 'USD',
    description: finalDescription,
    features: polishedFeatures,
    images: Array.from(imagesSet).slice(0, 12),
    specs: itemSpecifics.slice(0, 20),
    rawAttributes,
    compactContext: buildCompactContext('ebay', title, `${currency} ${price}`, itemSpecifics, rawDesc, html),
    ...(reviewSectionHtml ? { reviewSectionHtml } : {}),
    sourceUrl: resolvedSourceUrl,
    marketplace: 'ebay',
    reviews: ebayReviews,
  };
}

/**
 * ============================================================================
 * SPECIALISED PARSER 2: Alibaba Products
 * Extracts window.detailData / globalData / JSON-LD, imageList (stripping
 * thumbnail suffixes like _50x50.jpg, _100x100.jpg, _.webp to get full-res),
 * productBasicProperties, and USD pricing.
 * ============================================================================
 */
export const ALIBABA_TITLE_SUFFIX_REGEX = /\s*[-|–—]?\s*Buy Product on Alibaba\.com(?:\s*\(Copy\))?\s*$/i;

/**
 * Automatically strips "\s*[-|–—]?\s*Buy Product on Alibaba\.com\s*$" (case-insensitive)
 * and trailing Alibaba markers from product titles before saving or displaying.
 */
export function stripAlibabaSuffix(title: string): string {
  if (!title || typeof title !== 'string') return '';
  return title
    .replace(ALIBABA_TITLE_SUFFIX_REGEX, '')
    .replace(/\s*[-|–—]?\s*Alibaba\.com\s*$/i, '')
    .trim();
}

export function normalizeAlibabaImageUrl(rawUrl: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  let url = rawUrl.trim();
  url = url.replace(/^["'\s\\]+|["'\s\\]+$/g, '');
  url = url.replace(/\\u002F/gi, '/');
  url = url.replace(/\\/g, '');
  url = url.replace(/&amp;/g, '&');

  if (url.startsWith('//')) {
    url = 'https:' + url;
  }
  if (!/^https?:\/\//i.test(url)) return '';

  const lower = url.toLowerCase();
  if (
    lower.startsWith('data:') ||
    lower.includes('/tps/') ||
    lower.includes('placeholder') ||
    lower.includes('avatar') ||
    lower.includes('logo') ||
    lower.includes('/icon') ||
    lower.includes('icon-') ||
    lower.includes('-icon') ||
    lower.includes('flag') ||
    lower.includes('qrcode') ||
    lower.includes('badge') ||
    lower.includes('1x1') ||
    lower.includes('transparent') ||
    lower.endsWith('.svg') ||
    lower.includes('.svg?')
  ) {
    return '';
  }

  // Strip OSS / CDN resize query parameters
  url = url.split('?')[0];

  // Strip Alibaba thumbnail suffixes: e.g. .jpg_50x50.jpg, .jpg_100x100.jpg_.webp, .png_300x300xz.png_.webp, .jpg_q50.jpg, .jpg_.webp
  url = url.replace(/(\.(?:jpg|jpeg|png|gif))(?:_\d+x\d+[^/]*|_q\d+[^/]*|_\.webp|_\.avif|_xz\.[^/]+)+$/i, '$1');
  url = url.replace(/_\d+x\d+(?:xz|q\d+)?\.(?:jpg|jpeg|png|webp)(?:_\.(?:webp|avif))?$/i, '.jpg');
  url = url.replace(/_\.(?:webp|avif)$/i, '');

  return url;
}

export function parseAlibabaProductHtml(rawHtml: string, sourceUrl: string = ''): ScrapedProductData {
  const html = sanitizeMarketplaceHtml(rawHtml, 'alibaba');
  let title = '';
  let price = 0;
  let origPrice: number | undefined = undefined;
  let currency = 'USD';
  let rawDesc = '';
  const imagesSet = new Set<string>();
  const specs: string[] = [];
  const rawAttributes: Record<string, string> = {};

  const addImage = (u: string | undefined | null) => {
    if (!u || typeof u !== 'string') return;
    const norm = normalizeAlibabaImageUrl(u);
    if (norm && !imagesSet.has(norm)) imagesSet.add(norm);
  };

  const addAttr = (nameRaw: string, valRaw: string) => {
    const name = cleanHtmlText(nameRaw).replace(/:$/, '');
    const val = cleanHtmlText(valRaw);
    if (name && val && name.length < 60 && val.length < 180 && !rawAttributes[name]) {
      rawAttributes[name] = val;
      specs.push(`${name}: ${val}`);
    }
  };

  // 1. Parse JSON-LD
  for (const ld of extractJsonLdProducts(html)) {
    if (!title && ld.name) title = stripAlibabaSuffix(cleanHtmlText(String(ld.name)));
    if (!rawDesc && ld.description) rawDesc = cleanHtmlText(String(ld.description));
    if (ld.image) {
      const imgs = Array.isArray(ld.image) ? ld.image : [ld.image];
      for (const im of imgs) {
        addImage(typeof im === 'string' ? im : im?.url || im?.contentUrl);
      }
    }
    if (ld.offers) {
      const offer = Array.isArray(ld.offers) ? ld.offers[0] : ld.offers;
      if (offer) {
        const cur = String(offer.priceCurrency || 'USD').toUpperCase();
        const p = parseFloat(String(offer.price || offer.lowPrice || '0'));
        if (p > 0 && price === 0) {
          currency = cur;
          price = convertToUsd(p, cur);
        }
      }
    }
  }

  // 2. Extract window.detailData / globalData / __INITIAL_DATA__
  const stateObjects = extractJsonAssignments(html, [
    /window\.detailData\s*=/i,
    /window\.__INITIAL_DATA__\s*=/i,
    /["']globalData["']\s*:/i,
    /globalData\s*=/i,
  ]);

  for (const state of stateObjects) {
    // Title
    if (!title) {
      const foundTitles = deepFindByKey(state, new Set(['subject', 'productTitle', 'title']), 6);
      for (const t of foundTitles) {
        if (typeof t.value === 'string' && t.value.trim().length > 5) {
          const stripped = stripAlibabaSuffix(cleanHtmlText(t.value));
          if (stripped.length > 5 && !stripped.includes('Alibaba.com')) {
            title = stripped;
            break;
          }
        }
      }
    }

    // Images (imageList, mediaItems, productImageList)
    const foundImgLists = deepFindByKey(
      state,
      new Set(['imageList', 'productImageList', 'mediaItems', 'mainImage', 'fullPathImageURI', 'originalImageURI']),
      7
    );
    for (const entry of foundImgLists) {
      if (typeof entry.value === 'string') {
        addImage(entry.value);
      } else if (Array.isArray(entry.value)) {
        for (const item of entry.value) {
          if (typeof item === 'string') {
            addImage(item);
          } else if (item && typeof item === 'object') {
            addImage(
              item.fullPathImageURI ||
                item.originalImageURI ||
                item.imageUrl ||
                item.url ||
                item.src ||
                item.big ||
                item.normal ||
                item.thumb
            );
          }
        }
      }
    }

    // productBasicProperties / productProperties / keyAttributes
    const foundProps = deepFindByKey(
      state,
      new Set(['productBasicProperties', 'productProperties', 'keyAttributes', 'basicProperties']),
      7
    );
    for (const entry of foundProps) {
      if (Array.isArray(entry.value)) {
        for (const prop of entry.value) {
          if (prop && typeof prop === 'object') {
            const k = prop.attrName || prop.name || prop.key || prop.label;
            const v = prop.attrValue || prop.value || prop.val;
            if (k && v) addAttr(String(k), String(v));
          }
        }
      }
    }

    // USD Pricing (ladderPrice, priceRange, formatPrice, minPrice, skuPrice)
    if (price === 0) {
      const foundPrices = deepFindByKey(
        state,
        new Set(['priceRange', 'ladderPrice', 'formatPrice', 'minPrice', 'price', 'skuPrice', 'unitPrice']),
        7
      );
      for (const pEntry of foundPrices) {
        if (typeof pEntry.value === 'string' && /\d/.test(pEntry.value)) {
          const parsedP = parsePriceAndCurrency(pEntry.value, currency);
          if (parsedP.price > 0) {
            price = parsedP.price;
            currency = parsedP.currency;
            break;
          }
        } else if (typeof pEntry.value === 'number' && pEntry.value > 0) {
          price = convertToUsd(pEntry.value, currency);
          break;
        } else if (Array.isArray(pEntry.value) && pEntry.value.length > 0) {
          const first = pEntry.value[0];
          const val = first?.price ?? first?.dollarPrice ?? first?.minPrice;
          if (val) {
            const parsedP = typeof val === 'number'
              ? { price: convertToUsd(val, currency), currency }
              : parsePriceAndCurrency(String(val), currency);
            if (parsedP.price > 0) {
              price = parsedP.price;
              currency = parsedP.currency;
              break;
            }
          }
        } else if (pEntry.value && typeof pEntry.value === 'object') {
          const val = pEntry.value.minPrice || pEntry.value.price || pEntry.value.dollarPrice;
          if (val) {
            const parsedP = typeof val === 'number'
              ? { price: convertToUsd(val, currency), currency }
              : parsePriceAndCurrency(String(val), currency);
            if (parsedP.price > 0) {
              price = parsedP.price;
              currency = parsedP.currency;
              break;
            }
          }
        }
      }
    }
  }

  // 3. Fallback DOM / regex extraction for imageList & alicdn /kf/ product images
  if (imagesSet.size === 0) {
    const imgListRegex = /["']imageList["']\s*:\s*(\[[\s\S]*?\])/gi;
    for (const m of html.matchAll(imgListRegex)) {
      for (const urlM of m[1].matchAll(/https?:\\?\/\\?\/[^"'\s]+alicdn\.com\/kf\/[^"'\s]+/gi)) {
        addImage(urlM[0]);
      }
    }
  }
  if (imagesSet.size === 0) {
    for (const urlM of html.matchAll(/(?:https?:)?(?:\\\/\\\/|\/\/)[a-z0-9.-]*alicdn\.com\/kf\/[A-Za-z0-9_.-]+\.(?:jpg|jpeg|png|webp)(?:[^"'\s<>\\]*)?/gi)) {
      addImage(urlM[0]);
    }
  }

  // 4. DOM Fallbacks for Title, Price, and Specs
  if (!title) {
    const tMatch = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) ||
                   html.match(/<meta\s+property=["']og:title["']\s+content=["']([^"']*)["']/i) ||
                   html.match(/<title>([\s\S]*?)<\/title>/i);
    if (tMatch) {
      title = stripAlibabaSuffix(cleanHtmlText(tMatch[1]));
    }
  }

  if (price === 0) {
    const pMatch = html.match(/(?:US\s*\$|RMB\s*|CNY\s*|¥)\s*\d+(?:[.,]\d{1,2})?/i);
    if (pMatch) {
      const parsedP = parsePriceAndCurrency(pMatch[0]);
      if (parsedP.price > 0) {
        price = parsedP.price;
        currency = parsedP.currency;
      }
    }
  }

  if (specs.length === 0) {
    for (const rowM of html.matchAll(/<div[^>]*class=["'][^"']*do-entry-item[^"']*["'][^>]*>[\s\S]*?<span[^>]*class=["'][^"']*attr-name[^"']*["'][^>]*>([\s\S]*?)<\/span>[\s\S]*?<span[^>]*class=["'][^"']*attr-value[^"']*["'][^>]*>([\s\S]*?)<\/span>/gi)) {
      addAttr(rowM[1], rowM[2]);
    }
  }

  if (!rawDesc) {
    const ogDesc = html.match(/<meta\s+(?:property=["']og:description["']|name=["']description["'])\s+content=["']([^"']*)["']/i);
    if (ogDesc?.[1]) rawDesc = cleanHtmlText(ogDesc[1]);
  }

  const features = specs.slice(0, 4);
  let finalDescription = rawDesc || (title ? `${title} — sourced with verified manufacturer specifications and direct quality assurance.` : '');
  if (specs.length > 0) {
    finalDescription += (finalDescription ? '\n\nProduct Specifications:\n' : 'Product Specifications:\n') + specs.slice(0, 10).join(' • ');
  }

  const alibabaReviews = finalizeExtractedReviews([
    ...extractStateAndDomReviews(html, stateObjects, 'alibaba'),
    ...extractJsonLdReviews(html),
  ]);

  const cleanTitle = stripAlibabaSuffix(title) || 'Imported Product';

  const resolvedSourceUrl = extractSourceUrlFromHtml(rawHtml, sourceUrl, 'alibaba');

  return {
    title: cleanTitle,
    category: inferStoreCategory(title + ' ' + finalDescription),
    price,
    supplierPrice: price > 0 ? price : undefined,
    origPrice: origPrice && origPrice > price ? origPrice : (price > 0 ? Math.round(price * 1.3 * 100) / 100 : undefined),
    currency: 'USD',
    description: finalDescription,
    features,
    images: Array.from(imagesSet).slice(0, 12),
    specs: specs.slice(0, 20),
    rawAttributes,
    compactContext: buildCompactContext('alibaba', title, `${currency} ${price}`, specs, rawDesc, html),
    sourceUrl: resolvedSourceUrl,
    marketplace: 'alibaba',
    reviews: alibabaReviews,
  };
}

/**
 * ============================================================================
 * SPECIALISED PARSER 3: AliExpress Products
 * Extracts runParams / window._dida_config_ / imageComponent.imagePathList /
 * priceComponent / specsComponent, normalizing image URLs to full resolution.
 * ============================================================================
 */
export function normalizeAliExpressImageUrl(rawUrl: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  let url = rawUrl.trim();
  url = url.replace(/^["'\s\\]+|["'\s\\]+$/g, '');
  url = url.replace(/\\u002F/gi, '/');
  url = url.replace(/\\/g, '');
  url = url.replace(/&amp;/g, '&');

  if (url.startsWith('//')) {
    url = 'https:' + url;
  }
  if (!/^https?:\/\//i.test(url)) return '';

  const lower = url.toLowerCase();
  if (
    lower.startsWith('data:') ||
    lower.includes('/tps/') ||
    lower.includes('placeholder') ||
    lower.includes('avatar') ||
    lower.includes('logo') ||
    lower.includes('/icon') ||
    lower.includes('icon-') ||
    lower.includes('-icon') ||
    lower.includes('badge') ||
    lower.includes('flag') ||
    lower.includes('1x1') ||
    lower.includes('promo') ||
    lower.endsWith('.svg') ||
    lower.includes('.svg?')
  ) {
    return '';
  }

  url = url.split('?')[0];

  // Strip AliExpress resize suffixes: _80x80.jpg, _220x220.jpg_.webp, _640x640q75.jpg_.avif, _960x960.jpg
  url = url.replace(/(\.(?:jpg|jpeg|png|gif))(?:_\d+x\d+[^/]*|_q\d+[^/]*|_Q\d+[^/]*|_\.webp|_\.avif)+$/i, '$1');
  url = url.replace(/_\d+x\d+(?:q\d+)?\.(?:jpg|jpeg|png|webp|avif)(?:_\.(?:webp|avif))?$/i, '.jpg');
  url = url.replace(/_\.(?:webp|avif)$/i, '');

  return url;
}

export function parseAliExpressProductHtml(rawHtml: string, sourceUrl: string = ''): ScrapedProductData {
  const html = sanitizeMarketplaceHtml(rawHtml, 'aliexpress');
  let title = '';
  let price = 0;
  let origPrice: number | undefined = undefined;
  let currency = 'USD';
  let rawDesc = '';
  const imagesSet = new Set<string>();
  const specs: string[] = [];
  const rawAttributes: Record<string, string> = {};

  const addImage = (u: string | undefined | null) => {
    if (!u || typeof u !== 'string') return;
    const norm = normalizeAliExpressImageUrl(u);
    if (norm && !imagesSet.has(norm)) imagesSet.add(norm);
  };

  const addSpec = (nameRaw: string, valRaw: string) => {
    const name = cleanHtmlText(nameRaw).replace(/:$/, '');
    const val = cleanHtmlText(valRaw);
    if (name && val && name.length < 60 && val.length < 180 && !rawAttributes[name]) {
      rawAttributes[name] = val;
      specs.push(`${name}: ${val}`);
    }
  };

  // 1. Parse runParams / window._dida_config_ / __AER_DATA__ / __INIT_DATA__
  const stateObjects = extractJsonAssignments(html, [
    /window\.runParams\s*=/i,
    /\brunParams\s*=/i,
    /window\._dida_config_\s*=/i,
    /_init_data_\s*[:=]/i,
    /window\.__AER_DATA__\s*=/i,
    /window\.__INIT_DATA__\s*=/i,
  ]);

  for (const state of stateObjects) {
    // imageComponent.imagePathList (primary full-res gallery)
    const imgComps = deepFindByKey(state, new Set(['imageComponent']), 8);
    for (const ic of imgComps) {
      const list = ic.value?.imagePathList || ic.value?.summImagePathList;
      if (Array.isArray(list)) {
        for (const u of list) addImage(u);
      }
    }

    // Fallback direct imagePathList
    if (imagesSet.size === 0) {
      const pathLists = deepFindByKey(state, new Set(['imagePathList', 'summImagePathList']), 8);
      for (const pl of pathLists) {
        if (Array.isArray(pl.value)) {
          for (const u of pl.value) addImage(u);
        }
      }
    }

    // productInfoComponent / metaDataComponent -> title
    if (!title) {
      const infoComps = deepFindByKey(state, new Set(['productInfoComponent', 'metaDataComponent']), 8);
      for (const info of infoComps) {
        const cand = info.value?.subject || info.value?.title;
        if (typeof cand === 'string' && cand.trim().length > 4) {
          title = cleanHtmlText(cand);
          break;
        }
      }
    }

    // priceComponent -> USD pricing
    if (price === 0) {
      const priceComps = deepFindByKey(state, new Set(['priceComponent', 'skuPriceList']), 8);
      for (const pc of priceComps) {
        const v = pc.value;
        if (!v) continue;
        if (pc.key === 'priceComponent' && typeof v === 'object') {
          const cur = String(v.currencyCode || v.discountPrice?.minActivityAmount?.currency || v.origPrice?.minAmount?.currency || 'USD').toUpperCase();
          const act =
            v.discountPrice?.minActivityAmount?.value ??
            v.discountPrice?.minAmount?.value ??
            v.discountPrice?.actMinPrice ??
            v.discountPrice?.minPrice;
          const orig = v.origPrice?.minAmount?.value ?? v.origPrice?.minPrice ?? v.origPrice?.maxAmount?.value;

          if (act && Number(act) > 0) {
            currency = cur;
            price = convertToUsd(Number(act), cur);
          } else if (v.discountPrice?.minActivityAmount?.formatedAmount) {
            const parsedP = parsePriceAndCurrency(v.discountPrice.minActivityAmount.formatedAmount, cur);
            if (parsedP.price > 0) {
              price = parsedP.price;
              currency = parsedP.currency;
            }
          }

          if (orig && Number(orig) > 0) {
            const origUsd = convertToUsd(Number(orig), cur);
            if (origUsd > price) origPrice = origUsd;
          }
          if (price > 0) break;
        } else if (pc.key === 'skuPriceList' && Array.isArray(v)) {
          for (const sku of v) {
            const val = sku?.skuVal?.skuActivityAmount?.value ?? sku?.skuVal?.skuAmount?.value;
            const cur = String(sku?.skuVal?.skuActivityAmount?.currency || sku?.skuVal?.skuAmount?.currency || 'USD').toUpperCase();
            if (val && Number(val) > 0) {
              currency = cur;
              price = convertToUsd(Number(val), cur);
              break;
            }
          }
          if (price > 0) break;
        }
      }
    }

    // specsComponent / productPropComponent -> specs
    const specComps = deepFindByKey(state, new Set(['specsComponent', 'productPropComponent']), 8);
    for (const sc of specComps) {
      const props = sc.value?.props || sc.value;
      if (Array.isArray(props)) {
        for (const p of props) {
          if (p && typeof p === 'object') {
            const k = p.attrName || p.name || p.key;
            const v = p.attrValue || p.value;
            if (k && v) addSpec(String(k), String(v));
          }
        }
      }
    }
  }

  // 2. JSON-LD fallback
  for (const ld of extractJsonLdProducts(html)) {
    if (!title && ld.name) title = cleanHtmlText(String(ld.name));
    if (!rawDesc && ld.description) rawDesc = cleanHtmlText(String(ld.description));
    if (imagesSet.size === 0 && ld.image) {
      const imgs = Array.isArray(ld.image) ? ld.image : [ld.image];
      for (const im of imgs) addImage(typeof im === 'string' ? im : im?.url);
    }
    if (price === 0 && ld.offers) {
      const offer = Array.isArray(ld.offers) ? ld.offers[0] : ld.offers;
      if (offer?.price) {
        const cur = String(offer.priceCurrency || 'USD').toUpperCase();
        price = convertToUsd(parseFloat(String(offer.price)), cur);
        currency = cur;
      }
    }
  }

  // 3. Regex fallback for imagePathList or alicdn/aliexpress-media /kf/ URLs
  if (imagesSet.size === 0) {
    const pathListRegex = /["']imagePathList["']\s*:\s*(\[[^\]]+\])/gi;
    for (const m of html.matchAll(pathListRegex)) {
      const parsedArr = tryParseJsonSafe(m[1]);
      if (Array.isArray(parsedArr)) {
        for (const u of parsedArr) addImage(u);
      }
    }
  }
  if (imagesSet.size === 0) {
    for (const m of html.matchAll(/(?:https?:)?(?:\\\/\\\/|\/\/)[a-z0-9.-]*(?:alicdn\.com|aliexpress-media\.com)\/kf\/[A-Za-z0-9_.-]+\.(?:jpg|jpeg|png|webp|avif)(?:[^"'\s<>\\]*)?/gi)) {
      addImage(m[0]);
    }
  }

  // 4. Title / Price / Desc DOM fallbacks
  if (!title) {
    const tMatch = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) ||
                   html.match(/<meta\s+property=["']og:title["']\s+content=["']([^"']*)["']/i) ||
                   html.match(/<title>([\s\S]*?)<\/title>/i);
    if (tMatch) {
      title = cleanHtmlText(tMatch[1]).replace(/\s*[-|]\s*AliExpress.*$/i, '').trim();
    }
  }

  if (price === 0) {
    const pMatch = html.match(/(?:US\s*\$|\$|EUR\s*|€|GBP\s*|£)\s*\d+(?:[.,]\d{1,2})?/i);
    if (pMatch) {
      const parsedP = parsePriceAndCurrency(pMatch[0]);
      if (parsedP.price > 0) {
        price = parsedP.price;
        currency = parsedP.currency;
      }
    }
  }

  if (!rawDesc) {
    const ogDesc = html.match(/<meta\s+(?:property=["']og:description["']|name=["']description["'])\s+content=["']([^"']*)["']/i);
    if (ogDesc?.[1]) rawDesc = cleanHtmlText(ogDesc[1]);
  }

  const features = specs.slice(0, 4);
  let finalDescription = rawDesc || (title ? `${title} — curated with complete technical specifications and verified product imagery.` : '');
  if (specs.length > 0) {
    finalDescription += (finalDescription ? '\n\nKey Specifications:\n' : 'Key Specifications:\n') + specs.slice(0, 10).join(' • ');
  }

  const aliexpressReviews = finalizeExtractedReviews([
    ...extractStateAndDomReviews(html, stateObjects, 'aliexpress'),
    ...extractJsonLdReviews(html),
  ]);

  const resolvedSourceUrl = extractSourceUrlFromHtml(rawHtml, sourceUrl, 'aliexpress');

  return {
    title: title || 'Imported Product',
    category: inferStoreCategory(title + ' ' + finalDescription),
    price,
    supplierPrice: price > 0 ? price : undefined,
    origPrice: origPrice && origPrice > price ? origPrice : (price > 0 ? Math.round(price * 1.3 * 100) / 100 : undefined),
    currency: 'USD',
    description: finalDescription,
    features,
    images: Array.from(imagesSet).slice(0, 12),
    specs: specs.slice(0, 20),
    rawAttributes,
    compactContext: buildCompactContext('aliexpress', title, `${currency} ${price}`, specs, rawDesc, html),
    sourceUrl: resolvedSourceUrl,
    marketplace: 'aliexpress',
    reviews: aliexpressReviews,
  };
}

/**
 * ============================================================================
 * SPECIALISED PARSER 4: Temu Products
 * Extracts window.rawData / __NEXT_DATA__ / goods high-res gallery arrays,
 * sku USD prices, and product attributes (supports Ctrl+U & F12 Copy outerHTML).
 * ============================================================================
 */
export function normalizeTemuImageUrl(rawUrl: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  let url = rawUrl.trim();
  url = url.replace(/^["'\s\\]+|["'\s\\]+$/g, '');
  url = url.replace(/\\u002F/gi, '/');
  url = url.replace(/\\/g, '');
  url = url.replace(/&amp;/g, '&');

  if (url.startsWith('//')) {
    url = 'https:' + url;
  }
  if (!/^https?:\/\//i.test(url)) return '';

  const lower = url.toLowerCase();
  if (
    lower.startsWith('data:') ||
    lower.includes('placeholder') ||
    lower.includes('avatar') ||
    lower.includes('logo') ||
    lower.includes('/icon') ||
    lower.includes('icon-') ||
    lower.includes('-icon') ||
    lower.includes('badge') ||
    lower.includes('flag') ||
    lower.includes('emoji') ||
    lower.includes('1x1') ||
    lower.includes('sprite') ||
    lower.endsWith('.svg') ||
    lower.includes('.svg?')
  ) {
    return '';
  }

  // Upgrade Temu kwcdn.com / temu.com resize query strings without breaking signed URLs
  if (lower.includes('?imageview2') || lower.includes('?imagemogr2')) {
    if (!lower.includes('signature=') && !lower.includes('expires=') && !lower.includes('ossaccesskeyid=')) {
      url = url.split('?')[0];
    } else {
      url = url.replace(/\/w\/\d+/i, '/w/1600');
    }
  }

  return url;
}

export function parseTemuProductHtml(rawHtml: string, sourceUrl: string = ''): ScrapedProductData {
  const html = sanitizeMarketplaceHtml(rawHtml, 'temu');
  let title = '';
  let price = 0;
  let origPrice: number | undefined = undefined;
  let currency = 'USD';
  let rawDesc = '';
  const imagesSet = new Set<string>();
  const specs: string[] = [];
  const rawAttributes: Record<string, string> = {};

  const addImage = (u: string | undefined | null) => {
    if (!u || typeof u !== 'string') return;
    const norm = normalizeTemuImageUrl(u);
    if (norm && !imagesSet.has(norm)) imagesSet.add(norm);
  };

  const addAttr = (nameRaw: string, valRaw: string) => {
    const name = cleanHtmlText(nameRaw).replace(/:$/, '');
    const val = cleanHtmlText(valRaw);
    if (name && val && name.length < 60 && val.length < 180 && !rawAttributes[name]) {
      rawAttributes[name] = val;
      specs.push(`${name}: ${val}`);
    }
  };

  // 1. Parse __NEXT_DATA__ script JSON
  const nextDataMatch = html.match(/<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
  const stateObjects: any[] = [];
  if (nextDataMatch?.[1]) {
    const parsedNext = tryParseJsonSafe(nextDataMatch[1]);
    if (parsedNext) stateObjects.push(parsedNext);
  }

  // 2. Parse window.rawData / window.__INITIAL_STATE__
  stateObjects.push(
    ...extractJsonAssignments(html, [
      /window\.rawData\s*=/i,
      /window\.__INITIAL_STATE__\s*=/i,
    ])
  );

  for (const state of stateObjects) {
    // Goods object
    const goodsHits = deepFindByKey(state, new Set(['goods', 'goodsInfo']), 7);
    for (const gh of goodsHits) {
      const g = gh.value;
      if (!g || typeof g !== 'object') continue;

      if (!title && (g.goodsName || g.title)) {
        title = cleanHtmlText(String(g.goodsName || g.title));
      }

      if (Array.isArray(g.gallery)) {
        for (const item of g.gallery) {
          addImage(typeof item === 'string' ? item : item?.url || item?.imageUrl || item?.hdThumbUrl);
        }
      }
      if (g.hdThumbUrl) addImage(g.hdThumbUrl);
      if (g.thumbUrl) addImage(g.thumbUrl);
      if (g.image) addImage(g.image);

      // Goods properties
      const propList = g.goodsProperty || g.goodsProperties || g.properties;
      if (Array.isArray(propList)) {
        for (const p of propList) {
          if (p && typeof p === 'object') {
            const k = p.key || p.name || p.attrName;
            const v = Array.isArray(p.values) ? p.values.join(', ') : (p.value || p.attrValue);
            if (k && v) addAttr(String(k), String(v));
          }
        }
      }
    }

    // Also search top-level gallery / goodsProperty / sku arrays in rawData.store
    const galleryHits = deepFindByKey(state, new Set(['gallery', 'galleryList', 'carouselImageList']), 7);
    for (const gl of galleryHits) {
      if (Array.isArray(gl.value)) {
        for (const item of gl.value) {
          addImage(typeof item === 'string' ? item : item?.url || item?.imageUrl);
        }
      }
    }

    const propHits = deepFindByKey(state, new Set(['goodsProperty', 'goodsProperties', 'productDetail']), 7);
    for (const ph of propHits) {
      const list = Array.isArray(ph.value) ? ph.value : ph.value?.properties;
      if (Array.isArray(list)) {
        for (const p of list) {
          if (p && typeof p === 'object') {
            const k = p.key || p.name || p.attrName;
            const v = Array.isArray(p.values) ? p.values.join(', ') : (p.value || p.attrValue);
            if (k && v) addAttr(String(k), String(v));
          }
        }
      }
    }

    // SKU USD prices
    if (price === 0) {
      const skuHits = deepFindByKey(state, new Set(['sku', 'skuList', 'skus']), 7);
      for (const sh of skuHits) {
        const list = Array.isArray(sh.value) ? sh.value : [sh.value];
        for (const sku of list) {
          if (!sku || typeof sku !== 'object') continue;
          const strPrice = sku.normalPriceStr || sku.priceStr || sku.minOnSalePriceStr || sku.salePriceStr;
          const strOrig = sku.marketPriceStr || sku.linePriceStr;
          if (strPrice) {
            const parsedP = parsePriceAndCurrency(String(strPrice));
            if (parsedP.price > 0) {
              price = parsedP.price;
              currency = parsedP.currency;
            }
          } else if (typeof sku.normalPrice === 'number' && sku.normalPrice > 0) {
            // Temu stores integer cents in normalPrice / price
            price = sku.normalPrice >= 100 && Number.isInteger(sku.normalPrice)
              ? Math.round((sku.normalPrice / 100) * 100) / 100
              : sku.normalPrice;
          }
          if (strOrig) {
            const parsedO = parsePriceAndCurrency(String(strOrig));
            if (parsedO.price > price) origPrice = parsedO.price;
          }
          if (sku.thumbUrl) addImage(sku.thumbUrl);
          if (price > 0) break;
        }
        if (price > 0) break;
      }
    }
  }

  // 3. JSON-LD fallback
  for (const ld of extractJsonLdProducts(html)) {
    if (!title && ld.name) title = cleanHtmlText(String(ld.name));
    if (!rawDesc && ld.description) rawDesc = cleanHtmlText(String(ld.description));
    if (imagesSet.size === 0 && ld.image) {
      const imgs = Array.isArray(ld.image) ? ld.image : [ld.image];
      for (const im of imgs) addImage(typeof im === 'string' ? im : im?.url);
    }
    if (price === 0 && ld.offers) {
      const offer = Array.isArray(ld.offers) ? ld.offers[0] : ld.offers;
      if (offer?.price) {
        const cur = String(offer.priceCurrency || 'USD').toUpperCase();
        price = convertToUsd(parseFloat(String(offer.price)), cur);
        currency = cur;
      }
    }
  }

  // 4. F12 outerHTML rendered DOM fallback (for kwcdn product gallery images, h1 title, $ price, attributes)
  if (imagesSet.size === 0) {
    for (const imgM of html.matchAll(/(?:https?:)?(?:\\\/\\\/|\/\/)[a-z0-9.-]*kwcdn\.com\/(?:product|goods|upload_aigc)\/[^\s"'<>\\]+/gi)) {
      addImage(imgM[0]);
    }
  }

  if (!title) {
    const tMatch = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) ||
                   html.match(/["']goodsName["']\s*:\s*["']([^"']+)["']/i) ||
                   html.match(/<meta\s+property=["']og:title["']\s+content=["']([^"']*)["']/i) ||
                   html.match(/<title>([\s\S]*?)<\/title>/i);
    if (tMatch) {
      title = cleanHtmlText(tMatch[1]).replace(/\s*[-|]\s*Temu.*$/i, '').trim();
    }
  }

  if (price === 0) {
    const pMatch = html.match(/["']normalPriceStr["']\s*:\s*["']([^"']+)["']/i) ||
                   html.match(/data-testid=["'][^"']*price[^"']*["'][^>]*>([\s\S]*?)<\/div>/i) ||
                   html.match(/(?:US\s*\$|\$)\s*\d+(?:\.\d{2})?/i);
    if (pMatch) {
      const parsedP = parsePriceAndCurrency(cleanHtmlText(pMatch[1] || pMatch[0]));
      if (parsedP.price > 0) {
        price = parsedP.price;
        currency = parsedP.currency;
      }
    }
  }

  if (!rawDesc) {
    const ogDesc = html.match(/<meta\s+(?:property=["']og:description["']|name=["']description["'])\s+content=["']([^"']*)["']/i);
    if (ogDesc?.[1]) rawDesc = cleanHtmlText(ogDesc[1]);
  }

  const features = specs.slice(0, 4);
  let finalDescription = rawDesc || (title ? `${title} — curated with verified product specifications and original gallery photos.` : '');
  if (specs.length > 0) {
    finalDescription += (finalDescription ? '\n\nProduct Attributes:\n' : 'Product Attributes:\n') + specs.slice(0, 10).join(' • ');
  }

  const temuReviews = finalizeExtractedReviews([
    ...extractStateAndDomReviews(html, stateObjects, 'temu'),
    ...extractJsonLdReviews(html),
  ]);

  const resolvedSourceUrl = extractSourceUrlFromHtml(rawHtml, sourceUrl, 'temu');

  return {
    title: title || 'Imported Product',
    category: inferStoreCategory(title + ' ' + finalDescription),
    price,
    supplierPrice: price > 0 ? price : undefined,
    origPrice: origPrice && origPrice > price ? origPrice : (price > 0 ? Math.round(price * 1.3 * 100) / 100 : undefined),
    currency: 'USD',
    description: finalDescription,
    features,
    images: Array.from(imagesSet).slice(0, 12),
    specs: specs.slice(0, 20),
    rawAttributes,
    compactContext: buildCompactContext('temu', title, `${currency} ${price}`, specs, rawDesc, html),
    sourceUrl: resolvedSourceUrl,
    marketplace: 'temu',
    reviews: temuReviews,
  };
}

/**
 * Explicit platform dispatcher for the 5-platform selector architecture.
 */
export function parsePlatformHtml(platform: ImporterPlatform, html: string, url: string = ''): ScrapedProductData {
  let scraped: ScrapedProductData;
  switch (platform) {
    case 'amazon':
      scraped = parseAmazonProductHtml(html, url);
      break;
    case 'ebay':
      scraped = parseEbayProductHtml(html, url);
      break;
    case 'alibaba':
      scraped = parseAlibabaProductHtml(html, url);
      break;
    case 'aliexpress':
      scraped = parseAliExpressProductHtml(html, url);
      break;
    case 'temu':
      scraped = parseTemuProductHtml(html, url);
      break;
  }
  if (scraped && scraped.title) {
    scraped.title = stripAlibabaSuffix(scraped.title);
  }
  return scraped;
}

/**
 * Main parser entry point that detects marketplace and applies appropriate parser.
 * Amazon detection and parseAmazonProductHtml remain 100% untouched.
 */
export function parseProductHtml(html: string, url: string = ''): ScrapedProductData {
  const isAmazon = /amazon\.(com|co\.uk|de|fr|ca|it|es|co\.jp|in)|amzn\.to/i.test(url) ||
                   html.includes('amazon.com') ||
                   html.includes('id="productTitle"') ||
                   html.includes('id="corePrice_feature_div"') ||
                   html.includes('data-hook="review') ||
                   html.includes('customer_review-');

  if (isAmazon) {
    return parseAmazonProductHtml(html, url);
  }

  const isEbay = /ebay\.(com|co\.uk|de|fr|ca|it|es|com\.au)/i.test(url) ||
                 html.includes('ebay.com') ||
                 html.includes('ux-image-carousel') ||
                 html.includes('x-item-title');

  if (isEbay) {
    return parseEbayProductHtml(html, url);
  }

  const isAlibaba = /alibaba\.com/i.test(url) ||
                    html.includes('window.detailData') ||
                    html.includes('alibaba.com');

  if (isAlibaba) {
    return parseAlibabaProductHtml(html, url);
  }

  const isAliExpress = /aliexpress\./i.test(url) ||
                       html.includes('window.runParams') ||
                       html.includes('window._dida_config_') ||
                       html.includes('aliexpress');

  if (isAliExpress) {
    return parseAliExpressProductHtml(html, url);
  }

  const isTemu = /temu\.com/i.test(url) ||
                 html.includes('window.rawData') ||
                 html.includes('temu.com') ||
                 html.includes('kwcdn.com');

  if (isTemu) {
    return parseTemuProductHtml(html, url);
  }

  // Fallback generic parser
  const titleMatch = html.match(/<meta property=["']og:title["'] content=["']([^"']*)["']/i) ||
                     html.match(/<title>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? stripAlibabaSuffix(cleanHtmlText(titleMatch[1])) : 'Imported Product';

  const descMatch = html.match(/<meta property=["']og:description["'] content=["']([^"']*)["']/i) ||
                    html.match(/<meta name=["']description["'] content=["']([^"']*)["']/i);
  const description = descMatch ? cleanHtmlText(descMatch[1]) : title;

  const fallbackReviews = finalizeExtractedReviews(extractJsonLdReviews(html));

  const resolvedSourceUrl = extractSourceUrlFromHtml(html, url, 'unknown');

  return {
    title: stripAlibabaSuffix(title),
    category: inferStoreCategory(title + ' ' + description),
    price: 49.99,
    description,
    features: ['🚀 Premium Quality Build', '🛡️ Full Official Warranty', '⚡ Global Fast Shipping', '💎 Certified Original'],
    images: [],
    sourceUrl: resolvedSourceUrl,
    marketplace: 'unknown',
    reviews: fallbackReviews,
  };
}

const PRODUCT_AMAZON_URL_STORAGE_KEY = 'dbuy_product_amazon_urls';

export function rememberProductAmazonUrl(productId: string | number, amazonUrlOrAsin: string): void {
  if (!productId || !amazonUrlOrAsin || typeof window === 'undefined') return;
  const normalized = normalizeAmazonUrlOrAsinInput(amazonUrlOrAsin);
  if (!normalized) return;
  try {
    const raw = localStorage.getItem(PRODUCT_AMAZON_URL_STORAGE_KEY);
    const map: Record<string, string> = raw ? JSON.parse(raw) : {};
    map[String(productId)] = normalized;
    localStorage.setItem(PRODUCT_AMAZON_URL_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function getRememberedProductAmazonUrl(productId: string | number): string {
  if (!productId || typeof window === 'undefined') return '';
  try {
    const raw = localStorage.getItem(PRODUCT_AMAZON_URL_STORAGE_KEY);
    if (!raw) return '';
    const map: Record<string, string> = JSON.parse(raw);
    return map[String(productId)] || '';
  } catch {
    return '';
  }
}

export function extractAsinFromTextOrUrl(input: string): string | null {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();

  // 1. Standalone 10-char Amazon ASIN (typically starts with B0, or 10 uppercase alphanumeric)
  if (/^B[0-9A-Z]{9}$/i.test(trimmed)) {
    return trimmed.toUpperCase();
  }

  // 2. ASIN inside an Amazon URL (/dp/B0..., /gp/product/B0..., /product-reviews/B0..., /ASIN/B0...)
  const urlAsinMatch = trimmed.match(
    /(?:\/dp\/|\/gp\/product\/|\/gp\/aw\/d\/|\/product-reviews\/|\/ASIN\/)([A-Z0-9]{10})(?:[/?&#]|$)/i
  );
  if (urlAsinMatch?.[1]) {
    return urlAsinMatch[1].toUpperCase();
  }

  // 3. Explicit ASIN label in specs or description (e.g. "ASIN: B08N5WRWNW")
  const labeledAsinMatch = trimmed.match(/\bASIN\s*[:=#-]\s*([A-Z0-9]{10})\b/i);
  if (labeledAsinMatch?.[1]) {
    return labeledAsinMatch[1].toUpperCase();
  }

  return null;
}

export function normalizeAmazonUrlOrAsinInput(input: string): string | null {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Direct Amazon URL
  const urlMatch = trimmed.match(
    /https?:\/\/(?:www\.)?(?:amazon\.[a-z.]+|amzn\.to|a\.co)\/[^\s"'<>)]+/i
  );
  if (urlMatch?.[0]) {
    return urlMatch[0];
  }

  // Bare amazon.com/... without protocol
  if (/^(?:www\.)?(?:amazon\.[a-z.]+|amzn\.to|a\.co)\/\S+/i.test(trimmed)) {
    return `https://${trimmed}`;
  }

  // Standalone 10-character ASIN (e.g., B08N5WRWNW or 10-char alphanumeric)
  if (/^[A-Z0-9]{10}$/i.test(trimmed) && /[0-9]/.test(trimmed)) {
    return `https://www.amazon.com/dp/${trimmed.toUpperCase()}`;
  }

  // Labeled ASIN in snippet
  const asin = extractAsinFromTextOrUrl(trimmed);
  if (asin) {
    return `https://www.amazon.com/dp/${asin}`;
  }

  return null;
}

/**
 * Checks if a product already has a saved Amazon URL or ASIN code across all product fields
 * (sourceUrl, metadata, asin/productCode fields, specs, description, or local mapping).
 */
export function resolveAmazonUrlOrAsinFromProduct(
  product: Record<string, any> | null | undefined,
  extraSourceUrl?: string
): { amazonUrl: string; asin?: string } | null {
  if (!product && !extraSourceUrl) return null;

  const p = product || {};
  const remembered = p.id ? getRememberedProductAmazonUrl(p.id) : '';

  // 1. Direct URL or ASIN candidate fields
  const directCandidates: string[] = [
    extraSourceUrl,
    p.sourceUrl,
    p.source_url,
    p.amazonUrl,
    p.amazon_url,
    p.url,
    p.asin,
    p.ASIN,
    p.amazonAsin,
    p.amazon_asin,
    p.metadata?.sourceUrl,
    p.metadata?.source_url,
    p.metadata?.amazonUrl,
    p.metadata?.url,
    p.metadata?.asin,
    p.metadata?.ASIN,
    remembered,
  ]
    .filter((v) => typeof v === 'string' && v.trim().length > 0)
    .map((v) => String(v).trim());

  for (const candidate of directCandidates) {
    const normalized = normalizeAmazonUrlOrAsinInput(candidate);
    if (normalized) {
      const asin = extractAsinFromTextOrUrl(candidate) || extractAsinFromTextOrUrl(normalized) || undefined;
      return { amazonUrl: normalized, asin };
    }
  }

  // 2. Inspect specs array and description for saved Amazon URLs or "ASIN: B0..."
  const specsList = Array.isArray(p.specs) ? p.specs.map(String) : [];
  const textBlocks = [
    ...specsList,
    typeof p.description === 'string' ? p.description : '',
    typeof p.description_en === 'string' ? p.description_en : '',
    p.metadata ? JSON.stringify(p.metadata) : '',
  ].filter(Boolean);

  for (const block of textBlocks) {
    const urlMatch = block.match(
      /https?:\/\/(?:www\.)?(?:amazon\.[a-z.]+|amzn\.to|a\.co)\/[^\s"'<>)]+/i
    );
    if (urlMatch?.[0]) {
      const asin = extractAsinFromTextOrUrl(urlMatch[0]) || undefined;
      return { amazonUrl: urlMatch[0], asin };
    }

    const asin = extractAsinFromTextOrUrl(block);
    if (asin) {
      return {
        amazonUrl: `https://www.amazon.com/dp/${asin}`,
        asin,
      };
    }
  }

  return null;
}

function parseOutOfFiveRatingText(raw?: string | number | null): number | undefined {
  if (typeof raw === 'number') {
    if (Number.isFinite(raw) && raw >= 1 && raw <= 5) {
      return Math.round(raw * 10) / 10;
    }
    return undefined;
  }
  if (!raw || typeof raw !== 'string') return undefined;
  const text = cleanHtmlText(raw).replace(/,/g, '.');
  if (!text) return undefined;

  const outOfMatch = text.match(
    /(\d(?:\.\d+)?)\s*(?:out\s*of\s*5|\/\s*5|von\s*5|sur\s*5|de\s*5|su\s*5|stars?|sternen?|étoiles?|estrellas?)/i
  );
  if (outOfMatch?.[1]) {
    const val = parseFloat(outOfMatch[1]);
    if (Number.isFinite(val) && val >= 1 && val <= 5) {
      return Math.round(val * 10) / 10;
    }
  }

  const exactMatch = text.match(/^\s*(\d(?:\.\d+)?)\s*$/);
  if (exactMatch?.[1]) {
    const val = parseFloat(exactMatch[1]);
    if (Number.isFinite(val) && val >= 1 && val <= 5) {
      return Math.round(val * 10) / 10;
    }
  }

  const starClassMatch = text.match(/\ba-star(?:-small)?-(\d)(?:-(\d))?\b/i);
  if (starClassMatch?.[1]) {
    const whole = Number(starClassMatch[1]);
    const half = starClassMatch[2] ? Number(starClassMatch[2]) / 10 : 0;
    const val = whole + half;
    if (Number.isFinite(val) && val >= 1 && val <= 5) {
      return Math.round(val * 10) / 10;
    }
  }

  return undefined;
}

function parseRatingCountText(raw?: string | number | null): number | undefined {
  if (typeof raw === 'number') {
    if (Number.isFinite(raw) && raw > 0 && raw <= 50_000_000) {
      return Math.round(raw);
    }
    return undefined;
  }
  if (!raw || typeof raw !== 'string') return undefined;
  const text = cleanHtmlText(raw);
  if (!text) return undefined;

  // Abbreviated counts like "1.4K ratings", "(1.4K)", "2.1M"
  const abbrMatch = text.match(/(\d+(?:[.,]\d+)?)\s*([kKmM])\b/);
  if (abbrMatch?.[1]) {
    const base = parseFloat(abbrMatch[1].replace(',', '.'));
    const unit = abbrMatch[2].toUpperCase();
    if (Number.isFinite(base) && base > 0) {
      const mult = unit === 'M' ? 1_000_000 : 1_000;
      const total = Math.round(base * mult);
      if (total > 0 && total <= 50_000_000) return total;
    }
  }

  // Grouped integers e.g. "1,420 ratings", "1 420", "1.420 Sternebewertungen", "1420"
  const groupedMatch = text.match(/(\d{1,3}(?:[,\s.\u00A0]\d{3})+|\d{1,8})/);
  if (groupedMatch?.[1]) {
    const digitsOnly = groupedMatch[1].replace(/[,\s.\u00A0]/g, '');
    const parsed = parseInt(digitsOnly, 10);
    if (Number.isFinite(parsed) && parsed > 0 && parsed <= 50_000_000) {
      return parsed;
    }
  }

  return undefined;
}

/**
 * Extracts overall product star rating (e.g., 4.7) and total rating count (e.g., 1420)
 * from Amazon product/reviews HTML without confusing individual review ratings for the product summary.
 */
export function extractAmazonRatingSummaryFromHtml(html: string): {
  amazonRating?: number;
  amazonReviewsCount?: number;
} {
  if (!html || typeof html !== 'string') return {};

  let amazonRating: number | undefined;
  let amazonReviewsCount: number | undefined;

  // 1. Overall rating from #acrPopover
  const acrPopoverBlocks = extractBalancedTagBlocks(
    html,
    /<[^>]*id=["']acrPopover["'][^>]*>/gi,
    2
  );
  const acrPopoverOpenTag = html.match(/<[^>]*id=["']acrPopover["'][^>]*>/i)?.[0] || '';
  if (acrPopoverOpenTag) {
    const titleVal = acrPopoverOpenTag.match(/\btitle=["']([^"']+)["']/i)?.[1];
    amazonRating = parseOutOfFiveRatingText(titleVal);
  }
  if (!amazonRating && acrPopoverBlocks[0]) {
    const block = acrPopoverBlocks[0];
    const altMatch = block.match(/class=["'][^"']*\ba-icon-alt\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
    amazonRating = parseOutOfFiveRatingText(altMatch?.[1]);
    if (!amazonRating) {
      const visibleNumMatch = block.match(/<span[^>]*class=["'][^"']*\ba-size-base\b[^"']*["'][^>]*>\s*([0-5](?:[.,]\d)?)\s*<\/span>/i);
      amazonRating = parseOutOfFiveRatingText(visibleNumMatch?.[1]);
    }
  }

  // 2. [data-hook="rating-out-of-text"] (Customer reviews summary widget)
  if (!amazonRating) {
    const ratingOutMatch = html.match(
      /<[^>]*data-hook=["']rating-out-of-text["'][^>]*>([\s\S]*?)<\/[a-z0-9]+>/i
    );
    if (ratingOutMatch?.[1]) {
      amazonRating = parseOutOfFiveRatingText(ratingOutMatch[1]);
    }
  }

  // 3. #averageCustomerReviews or #reviewsMedley histogram header
  if (!amazonRating) {
    const avgSection =
      extractBalancedTagBlocks(html, /<[^>]*id=["']averageCustomerReviews["'][^>]*>/gi, 1)[0] ||
      extractBalancedTagBlocks(html, /<[^>]*id=["'](?:reviewsMedley|cm_cr_dp_d_rating_histogram)["'][^>]*>/gi, 1)[0] ||
      '';
    if (avgSection) {
      const altMatch = avgSection.match(/class=["'][^"']*\ba-icon-alt\b[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
      amazonRating = parseOutOfFiveRatingText(altMatch?.[1]);
      if (!amazonRating) {
        const starClassMatch = avgSection.match(/\ba-star(?:-medium|-small)?-(\d(?:-5)?)\b/i);
        amazonRating = parseOutOfFiveRatingText(starClassMatch?.[0]);
      }
    }
  }

  // 4. Total rating count from #acrCustomerReviewText, [data-hook="total-review-count"], or cr-filter-info
  const acrTextTagMatch = html.match(/<[^>]*id=["']acrCustomerReviewText["'][^>]*>([\s\S]*?)<\/span>/i);
  if (acrTextTagMatch) {
    const ariaLabel = acrTextTagMatch[0].match(/\baria-label=["']([^"']+)["']/i)?.[1];
    amazonReviewsCount = parseRatingCountText(ariaLabel) ?? parseRatingCountText(acrTextTagMatch[1]);
  }

  if (!amazonReviewsCount) {
    const totalHookMatch = html.match(
      /<[^>]*data-hook=["']total-review-count["'][^>]*>([\s\S]*?)<\/[a-z0-9]+>/i
    );
    if (totalHookMatch?.[1]) {
      amazonReviewsCount = parseRatingCountText(totalHookMatch[1]);
    }
  }

  if (!amazonReviewsCount) {
    const filterInfoMatch = html.match(
      /<[^>]*data-hook=["']cr-filter-info-review-rating-count["'][^>]*>([\s\S]*?)<\/div>/i
    );
    if (filterInfoMatch?.[1]) {
      amazonReviewsCount = parseRatingCountText(filterInfoMatch[1]);
    }
  }

  if (!amazonReviewsCount) {
    const acrLinkMatch = html.match(/<a[^>]*id=["']acrCustomerReviewLink["'][^>]*>([\s\S]*?)<\/a>/i);
    if (acrLinkMatch) {
      const ariaLabel = acrLinkMatch[0].match(/\baria-label=["']([^"']+)["']/i)?.[1];
      amazonReviewsCount = parseRatingCountText(ariaLabel) ?? parseRatingCountText(acrLinkMatch[1]);
    }
  }

  // 5. JSON-LD aggregateRating fallback
  if (!amazonRating || !amazonReviewsCount) {
    for (const ld of extractJsonLdProducts(html)) {
      const agg = ld?.aggregateRating;
      if (!agg || typeof agg !== 'object') continue;
      if (!amazonRating && agg.ratingValue !== undefined) {
        amazonRating = parseOutOfFiveRatingText(
          typeof agg.ratingValue === 'number' ? agg.ratingValue : String(agg.ratingValue)
        );
      }
      if (!amazonReviewsCount) {
        const rawCount = agg.ratingCount ?? agg.reviewCount;
        if (rawCount !== undefined) {
          amazonReviewsCount = parseRatingCountText(
            typeof rawCount === 'number' ? rawCount : String(rawCount)
          );
        }
      }
    }
  }

  return {
    ...(typeof amazonRating === 'number' ? { amazonRating } : {}),
    ...(typeof amazonReviewsCount === 'number' ? { amazonReviewsCount } : {}),
  };
}

/**
 * Extracts ONLY customer reviews (ratings/stars, author names, dates, review text, verified status, images)
 * from pasted Amazon product page HTML source code (Ctrl+U) using the exact same parsing logic as product import.
 */
export function extractReviewsOnlyFromHtml(html: string, sourceUrl: string = ''): ExtractedProductReview[] {
  if (!html || typeof html !== 'string') return [];

  const amazonDirect = extractAmazonReviews(html);
  const jsonLd = extractJsonLdReviews(html);
  const mergedAmazon = finalizeExtractedReviews([...amazonDirect, ...jsonLd]);
  if (mergedAmazon.length > 0) {
    return mergedAmazon;
  }

  const parsed = parseProductHtml(html, sourceUrl);
  return Array.isArray(parsed.reviews) ? finalizeExtractedReviews(parsed.reviews) : [];
}

