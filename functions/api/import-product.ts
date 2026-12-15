import { GoogleGenAI } from '@google/genai';
import {
  parseProductHtml,
  parsePlatformHtml,
  convertToUsd,
  isEbayNoiseSpec,
  isEbayNoiseText,
  polishEbayFeatures,
  ScrapedProductData,
  ImporterPlatform,
  stripAlibabaSuffix,
  extractReviewSectionHtmlForAi,
  finalizeExtractedReviews,
} from '../../src/utils/productScraper';
import {
  enrichImportedProductWithGemini,
  extractReviewsWithGeminiInteractions,
} from '../../src/utils/importAiEnrichment';

const DESKTOP_HEADERS: Record<string, string> = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'none',
  'Sec-Fetch-User': '?1',
  'Upgrade-Insecure-Requests': '1',
  'Cache-Control': 'max-age=0',
  'Cookie': 'i18n-prefs=USD; lc-main=en_US;',
};

async function fetchWithTimeout(url: string, options: any, timeoutMs: number = 7000): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    clearTimeout(id);
    return res;
  } catch (err) {
    clearTimeout(id);
    throw err;
  }
}

async function fetchProductHtmlFromWeb(targetUrl: string): Promise<{ html: string; error?: string }> {
  // Strategy 1: Direct fetch with realistic desktop browser headers
  try {
    const res = await fetchWithTimeout(targetUrl, {
      method: 'GET',
      headers: DESKTOP_HEADERS,
      redirect: 'follow',
    }, 6000);

    if (res.ok) {
      const text = await res.text();
      const isRobotBlock = text.includes('To discuss automated access to Amazon data') ||
                           text.includes('Enter the characters you see below') ||
                           (text.includes('Something went wrong on our end') && text.includes('reference-id'));
      if (!isRobotBlock && text.length > 3000) {
        return { html: text };
      }
    }
  } catch (err: any) {
    console.warn('[IMPORT-SCRAPER] Direct fetch failed or timed out:', err?.message || err);
  }

  // Strategy 2: Fallback proxies for public extraction
  const fallbackUrls = [
    `https://corsproxy.io/?url=${encodeURIComponent(targetUrl)}`,
    `https://api.allorigins.win/raw?url=${encodeURIComponent(targetUrl)}`,
    `https://r.jina.ai/${targetUrl}`,
  ];

  for (const proxyUrl of fallbackUrls) {
    try {
      const res = await fetchWithTimeout(proxyUrl, {
        headers: {
          'Accept': 'text/html,application/xhtml+xml,text/plain,*/*',
          'User-Agent': DESKTOP_HEADERS['User-Agent'],
        },
      }, 5000);

      if (res.ok) {
        const text = await res.text();
        if (
          text.length > 2000 &&
          !text.includes('Target URL returned error') &&
          !text.includes('Enter the characters you see below')
        ) {
          return { html: text };
        }
      }
    } catch {}
  }

  return {
    html: '',
    error: 'Marketplace automated verification active. Paste page HTML for instant 100% extraction.',
  };
}

function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export async function onRequestOptions() {
  return new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Slug',
    },
  });
}

export async function onRequestPost(context: any) {
  try {
    const req = context.request;
    const env = context.env || {};
    const body = await req.json().catch(() => ({}));
    const {
      url,
      html: directHtml,
      marketplace,
      preParsed,
      compactContext,
      reviewSectionHtml,
      reviewsOnly,
    } = body || {};

    let targetUrl = (url || '').trim();
    let htmlContent = (directHtml || '').trim();
    const apiKey = env.GEMINI_API_KEY || env.VITE_GEMINI_API_KEY;

    // Dedicated pre-parsed / Ctrl+U flow for eBay, Alibaba, AliExpress, and Temu
    const isDedicatedPlatform =
      marketplace === 'ebay' ||
      marketplace === 'alibaba' ||
      marketplace === 'aliexpress' ||
      marketplace === 'temu';

    if (isDedicatedPlatform && (preParsed || htmlContent)) {
      const platform = marketplace as ImporterPlatform;
      let baseData: ScrapedProductData = preParsed && typeof preParsed === 'object'
        ? {
            title: stripAlibabaSuffix(String(preParsed.title || 'Imported Product')),
            category: String(preParsed.category || 'Electronics'),
            price: Number(preParsed.price) || 0,
            supplierPrice:
              typeof preParsed.supplierPrice === 'number' && preParsed.supplierPrice > 0
                ? Number(preParsed.supplierPrice)
                : Number(preParsed.price) > 0
                ? Number(preParsed.price)
                : undefined,
            origPrice: preParsed.origPrice ? Number(preParsed.origPrice) : undefined,
            currency: String(preParsed.currency || 'USD'),
            description: String(preParsed.description || ''),
            features: Array.isArray(preParsed.features) ? preParsed.features.map(String) : [],
            images: Array.isArray(preParsed.images)
              ? Array.from(new Set(preParsed.images.filter((u: any) => typeof u === 'string' && u.startsWith('http'))))
              : [],
            specs: Array.isArray(preParsed.specs) ? preParsed.specs.map(String) : [],
            rawAttributes: preParsed.rawAttributes && typeof preParsed.rawAttributes === 'object' ? preParsed.rawAttributes : {},
            sourceUrl: targetUrl || preParsed.sourceUrl || '',
            marketplace: platform,
            reviews: Array.isArray(preParsed.reviews) ? finalizeExtractedReviews(preParsed.reviews) : [],
            reviewSectionHtml: typeof preParsed.reviewSectionHtml === 'string' ? preParsed.reviewSectionHtml : undefined,
          }
        : parsePlatformHtml(platform, htmlContent, targetUrl);

      baseData.title = stripAlibabaSuffix(baseData.title);

      if (baseData.currency && baseData.currency.toUpperCase() !== 'USD' && baseData.price > 0) {
        baseData.price = convertToUsd(baseData.price, baseData.currency);
        if (baseData.origPrice && baseData.origPrice > 0) {
          baseData.origPrice = convertToUsd(baseData.origPrice, baseData.currency);
        }
        baseData.supplierPrice = baseData.price;
        baseData.currency = 'USD';
      } else if (!baseData.supplierPrice && baseData.price > 0) {
        baseData.supplierPrice = baseData.price;
      }

      if (platform === 'ebay') {
        const cleanAttrs: Record<string, string> = {};
        for (const [k, v] of Object.entries(baseData.rawAttributes || {})) {
          if (!isEbayNoiseSpec(k, String(v))) {
            cleanAttrs[k] = String(v);
          }
        }
        const cleanSpecs = (baseData.specs || []).filter((s) => {
          const idx = s.indexOf(':');
          if (idx > 0) {
            return !isEbayNoiseSpec(s.slice(0, idx), s.slice(idx + 1));
          }
          return !isEbayNoiseText(s);
        });
        baseData.rawAttributes = cleanAttrs;
        baseData.specs = cleanSpecs;
        baseData.features = polishEbayFeatures({
          title: baseData.title,
          rawAttributes: cleanAttrs,
          itemSpecifics: cleanSpecs,
          description: baseData.description,
          category: baseData.category,
        });
      }

      const contextText = String(compactContext || baseData.compactContext || '').slice(0, 8000);

      if (apiKey && (baseData.title !== 'Imported Product' || contextText.length > 40)) {
        const ai = createGeminiClient(apiKey);
        if (!reviewsOnly) {
          baseData = await enrichImportedProductWithGemini(ai, {
            platform,
            data: baseData,
            compactContext: contextText,
            normalizePriceAndTitle: true,
          });
        }

        // AI Fallback for eBay Reviews when standard CSS selectors find 0 reviews
        if (platform === 'ebay' && (!Array.isArray(baseData.reviews) || baseData.reviews.length === 0)) {
          const sectionHtml =
            String(reviewSectionHtml || baseData.reviewSectionHtml || '') ||
            (htmlContent ? extractReviewSectionHtmlForAi(htmlContent) : '');
          if (sectionHtml.length > 60) {
            const aiReviews = await extractReviewsWithGeminiInteractions(ai, 'ebay', sectionHtml);
            if (aiReviews.length > 0) {
              baseData.reviews = aiReviews;
            }
          }
        }
      }

      if (Array.isArray(baseData.reviews)) {
        baseData.reviews = baseData.reviews.slice(0, 10);
      }

      if (!baseData.title || (baseData.title === 'Imported Product' && baseData.images.length === 0)) {
        return new Response(
          JSON.stringify({
            success: false,
            error: `Could not extract ${platform} product details from pasted HTML. Make sure you copied the full Ctrl+U page source.`,
          }),
          {
            status: 422,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
          }
        );
      }

      return new Response(
        JSON.stringify({
          success: true,
          data: baseData,
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
        }
      );
    }

    if (!targetUrl && !htmlContent) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Please provide an Amazon or eBay product URL or paste page HTML',
        }),
        {
          status: 400,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
        }
      );
    }

    // Expand shortlinks e.g. amzn.to if URL provided
    if (targetUrl && !htmlContent) {
      const isAmazon = /amazon\.|amzn\.to/i.test(targetUrl);
      const isEbay = /ebay\./i.test(targetUrl);

      if (!isAmazon && !isEbay) {
        return new Response(
          JSON.stringify({
            success: false,
            error: 'Unsupported URL. Please enter a valid Amazon (amazon.com, amzn.to) or eBay (ebay.com/itm) product link.',
          }),
          {
            status: 400,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
          }
        );
      }

      const fetchResult = await fetchProductHtmlFromWeb(targetUrl);
      if (fetchResult.html) {
        htmlContent = fetchResult.html;
      } else {
        return new Response(
          JSON.stringify({
            success: false,
            isBotBlocked: true,
            error: fetchResult.error || 'Marketplace bot protection challenge detected.',
            suggestedAction: 'paste_html',
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
          }
        );
      }
    }

    let scraped = parseProductHtml(htmlContent, targetUrl);
    scraped.title = stripAlibabaSuffix(scraped.title);

    if (apiKey) {
      const ai = createGeminiClient(apiKey);

      // Generate individualized description & key features from title, HTML content, and product images
      if (
        !reviewsOnly &&
        scraped.title &&
        scraped.title !== 'Imported Product'
      ) {
        scraped = await enrichImportedProductWithGemini(ai, {
          platform: scraped.marketplace,
          data: scraped,
          compactContext: scraped.compactContext || '',
          normalizePriceAndTitle: false,
        });
      }

      // AI Fallback for Amazon & eBay when standard CSS selectors find 0 reviews
      if (
        (scraped.marketplace === 'amazon' || scraped.marketplace === 'ebay') &&
        (!Array.isArray(scraped.reviews) || scraped.reviews.length === 0)
      ) {
        const sectionHtml =
          scraped.reviewSectionHtml ||
          (htmlContent ? extractReviewSectionHtmlForAi(htmlContent) : '');
        if (sectionHtml && sectionHtml.length > 60) {
          const aiReviews = await extractReviewsWithGeminiInteractions(
            ai,
            scraped.marketplace,
            sectionHtml
          );
          if (aiReviews.length > 0) {
            scraped.reviews = aiReviews;
          }
        }
      }
    }

    if (Array.isArray(scraped.reviews)) {
      scraped.reviews = scraped.reviews.slice(0, 10);
    }

    if (!scraped.title || scraped.title === 'Imported Product') {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Could not extract product details. Please ensure the link is a valid Amazon or eBay product page.',
        }),
        {
          status: 422,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
        }
      );
    }

    return new Response(
      JSON.stringify({
        success: true,
        data: scraped,
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({
        success: false,
        error: err?.message || 'Failed to process product extraction',
      }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      }
    );
  }
}
