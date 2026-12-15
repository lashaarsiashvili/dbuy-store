import type { GoogleGenAI } from '@google/genai';
import {
  ScrapedProductData,
  ImporterPlatform,
  stripAlibabaSuffix,
  isEbayNoiseText,
  polishEbayFeatures,
  finalizeExtractedReviews,
  normalizeAmazonReviewImageUrl,
  normalizeEbayImageUrl,
} from './productScraper';
import type { ExtractedProductReview } from '../types';

type InlineImagePart = {
  type: 'image';
  mime_type: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';
  data: string;
};

type TextPart = {
  type: 'text';
  text: string;
};

const ALLOWED_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

async function fetchImageAsInlinePart(url: string): Promise<InlineImagePart | null> {
  if (!url || !/^https?:\/\//i.test(url)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        Accept: 'image/webp,image/png,image/jpeg,image/gif,*/*;q=0.8',
      },
      redirect: 'follow',
    });
    if (!res.ok) return null;

    const rawCt = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const mimeType =
      rawCt === 'image/jpg'
        ? 'image/jpeg'
        : ALLOWED_IMAGE_MIMES.has(rawCt)
        ? (rawCt as InlineImagePart['mime_type'])
        : null;
    if (!mimeType) return null;

    const buffer = await res.arrayBuffer();
    if (!buffer || buffer.byteLength < 512 || buffer.byteLength > 2_500_000) {
      return null;
    }

    return {
      type: 'image',
      mime_type: mimeType,
      data: uint8ArrayToBase64(new Uint8Array(buffer)),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchProductImagesAsInlineParts(
  imageUrls: string[] | undefined,
  maxImages: number = 3
): Promise<InlineImagePart[]> {
  if (!Array.isArray(imageUrls) || imageUrls.length === 0) return [];
  const candidates = Array.from(
    new Set(imageUrls.map((u) => String(u || '').trim()).filter((u) => /^https?:\/\//i.test(u)))
  ).slice(0, maxImages);

  if (candidates.length === 0) return [];
  const settled = await Promise.all(candidates.map((u) => fetchImageAsInlinePart(u)));
  return settled.filter((item): item is InlineImagePart => Boolean(item));
}

function sourceExplicitlyMentionsFsaHsa(sourceCorpus: string): boolean {
  return /\b(?:fsa|hsa)(?:\s*[/&-]\s*(?:fsa|hsa))?\s*(?:eligible|approved|qualified|card|account|reimbursable)?\b/i.test(
    sourceCorpus
  );
}

function sanitizeFsaHsaIfUnsupported(text: string, allowFsaHsa: boolean): string {
  if (!text || allowFsaHsa) return text;
  if (!/\b(?:fsa|hsa)\b/i.test(text)) return text;
  return text
    .replace(/\b(?:fsa|hsa)(?:\s*[/&,]\s*(?:fsa|hsa))?\s*(?:eligible|approved|qualified|compatible|accepted)?\b[.,;:\s-]*/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export async function enrichImportedProductWithGemini(
  ai: GoogleGenAI,
  params: {
    platform: ImporterPlatform | 'unknown';
    data: ScrapedProductData;
    compactContext?: string;
    normalizePriceAndTitle?: boolean;
  }
): Promise<ScrapedProductData> {
  const { platform, data, compactContext = '', normalizePriceAndTitle = false } = params;

  const sourceCorpus = [
    data.title || '',
    data.description || '',
    Array.isArray(data.features) ? data.features.join('\n') : '',
    Array.isArray(data.specs) ? data.specs.join('\n') : '',
    JSON.stringify(data.rawAttributes || {}),
    compactContext || data.compactContext || '',
  ]
    .join('\n')
    .trim();

  if (!data.title || (data.title === 'Imported Product' && sourceCorpus.length < 40)) {
    return data;
  }

  const allowFsaHsa = sourceExplicitlyMentionsFsaHsa(sourceCorpus);
  const imageParts = await fetchProductImagesAsInlineParts(data.images, 3);

  const ebayExtraRule =
    platform === 'ebay'
      ? `\n- EBAY CLEANLINESS: NEVER include pricing, discounts, currency amounts, "Was:", "Item price:", "Estimated total:", "Shipping:", "Delivery:", "Returns:", "Condition:", "Item number", "Seller", "Quantity", or "Payments" anywhere in description or features.`
      : '';

  const translationRule = normalizePriceAndTitle
    ? `- Translate any non-English title, specs, or attributes into natural English.\n- Normalize pricing to USD ($). Extracted price is ${data.price} (${data.currency || 'USD'}). Compute USD only if extracted price is 0 or non-USD; otherwise keep exact USD price.`
    : `- Keep the product title concise and accurate in English (do NOT alter brand or model names; return it cleanly in "title").\n- Preserve extracted USD price (${data.price || 0}) as "priceUsd".`;

  const systemInstruction = `You are a product copywriter and catalog specialist for DBUY Store.
Analyze the provided product title, extracted source HTML specifications/content, AND attached product image(s) carefully.
Produce strictly factual, individualized English product copy grounded ONLY in what this specific item actually is and shows.

STRICT RULES:
1. Examine the product photo(s) alongside the source text so your description and features accurately reflect the actual item type, materials, design, closures, compartments, colors, ports, controls, or included accessories visibly shown or explicitly stated.
2. NEVER use generic e-commerce filler phrases (such as "Premium Quality Build", "Full Official Warranty", "Global Fast Shipping", "Certified Original", "High-performance crafted for exceptional reliability", or "Designed for maximum daily comfort and convenience").
3. NEVER invent mismatched specs or compartments (for instance, never claim electronics, cable, charger, or gadget compartments on a handbag, purse, tote, apparel item, or home accessory).
4. NEVER claim FSA or HSA eligibility, FDA clearance, IP waterproof ratings, battery life, or certifications unless explicitly stated in the provided source text.
5. "description": Write 2-4 crisp, specific, natural English sentences tailored exclusively to this product. If concrete verified specs exist in the source text, append a short "Key Specifications:" line using only verified specs. No Georgian text.
6. "features": Provide up to 4 concise, individualized English key feature bullet points (no emojis, no generic filler, only factual highlights supported by the title, HTML specs, or visible product photos).
7. "category": Choose the best matching category from: Electronics, Gaming, Smart Home, Audio, Wearables, Smart Bottles, Office, Beauty & Health, Pets, Everyday, Accessories, Fitness.
${translationRule}${ebayExtraRule}`;

  const promptText = `Marketplace: ${String(platform || 'unknown').toUpperCase()}
Attached product photos: ${imageParts.length}
Title: ${data.title}
Current Price: ${data.price} ${data.currency || 'USD'}
OrigPrice: ${data.origPrice || ''}
Extracted Bullet Features: ${JSON.stringify(data.features || [])}
Specs: ${JSON.stringify((data.specs || []).slice(0, 20))}
Raw Attributes: ${JSON.stringify(data.rawAttributes || {})}
Extracted Description: ${(data.description || '').slice(0, 2000)}
Source Context: ${(compactContext || data.compactContext || '').slice(0, 4500)}`;

  const inputParts: Array<TextPart | InlineImagePart> = [
    { type: 'text', text: promptText },
    ...imageParts,
  ];

  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      store: false,
      system_instruction: systemInstruction,
      input: inputParts,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            category: { type: 'string' },
            priceUsd: { type: 'number' },
            origPriceUsd: { type: 'number' },
            description: { type: 'string' },
            features: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: ['title', 'category', 'priceUsd', 'description', 'features'],
        },
      },
    });

    const rawOutput = (interaction.output_text || '{}').trim();
    const parsedAi = JSON.parse(rawOutput);

    if (normalizePriceAndTitle && parsedAi.title && typeof parsedAi.title === 'string') {
      data.title = stripAlibabaSuffix(parsedAi.title.trim());
    }
    if (parsedAi.category && typeof parsedAi.category === 'string') {
      data.category = parsedAi.category.trim();
    }
    if (
      normalizePriceAndTitle &&
      data.price <= 0 &&
      typeof parsedAi.priceUsd === 'number' &&
      parsedAi.priceUsd > 0
    ) {
      data.price = Math.round(parsedAi.priceUsd * 100) / 100;
      if (!data.supplierPrice) {
        data.supplierPrice = data.price;
      }
    }
    if (
      normalizePriceAndTitle &&
      !data.origPrice &&
      typeof parsedAi.origPriceUsd === 'number' &&
      parsedAi.origPriceUsd > data.price
    ) {
      data.origPrice = Math.round(parsedAi.origPriceUsd * 100) / 100;
    }

    if (parsedAi.description && typeof parsedAi.description === 'string') {
      let cleanDesc = sanitizeFsaHsaIfUnsupported(parsedAi.description.trim(), allowFsaHsa);
      if (platform === 'ebay' && isEbayNoiseText(cleanDesc)) {
        cleanDesc = cleanDesc
          .split(/\n+/)
          .filter((line) => !isEbayNoiseText(line))
          .join('\n')
          .trim();
      }
      if (cleanDesc) {
        data.description = cleanDesc;
      }
    }

    if (Array.isArray(parsedAi.features) && parsedAi.features.length > 0) {
      let cleanFeatures = parsedAi.features
        .map((f: unknown) => sanitizeFsaHsaIfUnsupported(String(f || '').trim(), allowFsaHsa))
        .filter((f: string) => f.length >= 6);

      if (platform === 'ebay') {
        cleanFeatures = cleanFeatures.filter((f: string) => !isEbayNoiseText(f));
        if (cleanFeatures.length === 0) {
          cleanFeatures = polishEbayFeatures({
            title: data.title,
            rawAttributes: data.rawAttributes || {},
            itemSpecifics: data.specs || [],
            description: data.description,
            category: data.category,
          });
        }
      }

      if (cleanFeatures.length > 0) {
        data.features = cleanFeatures.slice(0, 4);
      }
    }
  } catch (err: any) {
    console.warn(`[IMPORT-AI-${String(platform).toUpperCase()}] Multimodal enrichment skipped:`, err?.message || err);
  }

  return data;
}

export async function extractReviewsWithGeminiInteractions(
  ai: GoogleGenAI,
  platform: 'amazon' | 'ebay',
  reviewSectionHtml: string
): Promise<ExtractedProductReview[]> {
  const snippet = (reviewSectionHtml || '').trim();
  if (!snippet || snippet.length < 60) return [];

  try {
    const prompt = `You are a strict customer review parser for ${platform.toUpperCase()} product pages.
Below is an HTML section from an ${platform.toUpperCase()} product page containing "Customer reviews", "Top reviews", or "Feedback".
Extract ONLY real customer reviews or buyer feedback comments that actually appear in this HTML snippet (maximum 10 reviews).

CRITICAL RULES:
- NEVER invent, fabricate, or hallucinate reviews. If no real customer reviews or feedback comments exist in the snippet, return an empty array [].
- Import at most 10 reviews.
- For each real review found, extract:
  - author: Reviewer or buyer name (default to "Verified Buyer" if masked or missing)
  - rating: Numeric star rating 1 to 5 (for eBay positive feedback, use 5)
  - title: Review headline/title if present (empty string if none)
  - comment: Full customer review or feedback comment text
  - date: Review date string if present (empty string if none)
  - verified: true if Verified Purchase / verified buyer, otherwise false
  - images: Array of customer-uploaded review image URLs if present (empty array if none)

HTML Snippet:
${snippet.slice(0, 13000)}`;

    const interaction = await ai.interactions.create({
      model: 'gemini-4-hydrogen',
      store: false,
      input: prompt,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              author: { type: 'string' },
              rating: { type: 'number' },
              title: { type: 'string' },
              comment: { type: 'string' },
              date: { type: 'string' },
              verified: { type: 'boolean' },
              images: {
                type: 'array',
                items: { type: 'string' },
              },
            },
            required: ['author', 'rating', 'comment', 'verified'],
          },
        },
      },
    });

    const parsed = JSON.parse((interaction.output_text || '[]').trim());
    if (!Array.isArray(parsed) || parsed.length === 0) return [];

    const mapped: ExtractedProductReview[] = parsed.map((item: any) => {
      const rawImgs = Array.isArray(item?.images) ? item.images : [];
      const normImgs = rawImgs
        .map((u: any) =>
          platform === 'amazon'
            ? normalizeAmazonReviewImageUrl(String(u || ''))
            : normalizeEbayImageUrl(String(u || ''))
        )
        .filter(Boolean);

      return {
        author_name: String(item?.author || 'Verified Buyer'),
        rating: Number(item?.rating) || 5,
        title: item?.title ? String(item.title) : undefined,
        comment: String(item?.comment || ''),
        verified: Boolean(item?.verified ?? true),
        review_date: item?.date ? String(item.date) : '',
        ...(normImgs.length > 0 ? { review_images: normImgs } : {}),
      };
    });

    return finalizeExtractedReviews(mapped);
  } catch (err: any) {
    console.warn(`[GEMINI-REVIEW-FALLBACK-${platform.toUpperCase()}] Skipped:`, err?.message || err);
    return [];
  }
}
